import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Box,
  ChevronRight,
  Download,
  FileCode2,
  Folder,
  FolderOpen,
  FolderUp,
  Home,
  MoreHorizontal,
  Package,
  Play,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import {
  getFileExtension,
  sortExplorerEntries,
  type ExplorerSortField,
} from '../../utils/apkInspector';
import { computeSha256Hex, formatBytes } from '../../utils/cryptoAndApk';
import { triggerSafeBlobDownload } from '../../utils/launcherExport';
import {
  defaultAlternativesForBlockCode,
  defaultMessageForBlockCode,
  getNativeSafBridgeCapabilities,
  inspectWindowsPackageBytes,
  inspectWindowsPackageFile,
  isWindowsExecutableFileName,
  listPersistedSafUrisViaBridge,
  listSafFolderEntriesViaBridge,
  pickSafFolderViaBridge,
  pickWindowsDocumentViaBridge,
  probeWindowsRuntimeAvailability,
  stageWindowsPackageViaBridge,
  type NativeSafFolderEntry,
  type PersistedSafUriEntry,
  type WindowsBlockCode,
  type WindowsInstallMode,
  type WindowsPackageInspection,
} from '../../utils/windowsInstaller';
import { WindowsInstallerModal } from './WindowsInstallerModal';

export interface LocalSafNode {
  path: string; // normalized relative path with forward slashes or SAF URI label
  parentPath: string; // "" for root
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  lastModifiedMs: number;
  mimeType: string;
  extension: string;
  file?: File;
  /** Original Android SAF content:// URI when loaded via ACTION_OPEN_DOCUMENT / ACTION_OPEN_DOCUMENT_TREE. */
  uri?: string;
  /** Verified internal staged path copied by ContentResolver when ready. */
  stagedPath?: string;
}

interface SafExplorerTabProps {
  onInspectApkFile: (file: File) => void;
  onOpenRuntimeManager?: () => void;
}

interface DirectoryPickerHandle {
  name: string;
  values(): AsyncIterable<FileSystemHandleLike>;
}

interface FileSystemHandleLike {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterable<FileSystemHandleLike>;
}

const SORT_OPTIONS: Array<{ field: ExplorerSortField; label: string }> = [
  { field: 'name', label: 'Nama' },
  { field: 'size', label: 'Ukuran' },
  { field: 'date', label: 'Tanggal' },
  { field: 'type', label: 'Tipe' },
];

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'json',
  'xml',
  'kt',
  'kts',
  'java',
  'cpp',
  'h',
  'c',
  'gradle',
  'properties',
  'yml',
  'yaml',
  'toml',
  'log',
  'csv',
  'sh',
]);

async function walkDirectoryHandle(
  handle: DirectoryPickerHandle | FileSystemHandleLike,
  prefix: string,
  map: Map<string, LocalSafNode>,
  depth = 0
): Promise<void> {
  if (depth > 6 || !handle.values) return;
  for await (const entry of handle.values()) {
    const relPath = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === 'directory') {
      if (!map.has(relPath)) {
        map.set(relPath, {
          path: relPath,
          parentPath: prefix,
          name: entry.name,
          isDirectory: true,
          sizeBytes: 0,
          lastModifiedMs: 0,
          mimeType: 'inode/directory',
          extension: '',
        });
      }
      await walkDirectoryHandle(entry, relPath, map, depth + 1);
    } else if (entry.getFile) {
      const file = await entry.getFile();
      map.set(relPath, {
        path: relPath,
        parentPath: prefix,
        name: file.name,
        isDirectory: false,
        sizeBytes: file.size,
        lastModifiedMs: file.lastModified,
        mimeType: file.type || 'application/octet-stream',
        extension: getFileExtension(file.name),
        file,
      });
    }
  }
}

function buildNodesFromFileList(files: FileList): { rootName: string; nodes: LocalSafNode[] } {
  const map = new Map<string, LocalSafNode>();
  let detectedRoot = 'Folder Lokal';

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    const relRaw = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = relRaw.split('/').filter(Boolean);
    if (parts.length > 1 && i === 0) {
      detectedRoot = parts[0];
    }
    const cleanParts = parts.length > 1 ? parts.slice(1) : parts;
    const fullRel = cleanParts.join('/');

    // Ensure intermediate directory nodes exist
    let running = '';
    for (let j = 0; j < cleanParts.length - 1; j++) {
      const parent = running;
      running = running ? `${running}/${cleanParts[j]}` : cleanParts[j];
      if (!map.has(running)) {
        map.set(running, {
          path: running,
          parentPath: parent,
          name: cleanParts[j],
          isDirectory: true,
          sizeBytes: 0,
          lastModifiedMs: 0,
          mimeType: 'inode/directory',
          extension: '',
        });
      }
    }

    const parentPath = cleanParts.length > 1 ? cleanParts.slice(0, -1).join('/') : '';
    map.set(fullRel, {
      path: fullRel,
      parentPath,
      name: file.name,
      isDirectory: false,
      sizeBytes: file.size,
      lastModifiedMs: file.lastModified,
      mimeType: file.type || 'application/octet-stream',
      extension: getFileExtension(file.name),
      file,
    });
  }

  return { rootName: detectedRoot, nodes: Array.from(map.values()) };
}

export function SafExplorerTab({
  onInspectApkFile,
  onOpenRuntimeManager,
}: SafExplorerTabProps) {
  const [rootLabel, setRootLabel] = useState<string | null>(null);
  const [nodes, setNodes] = useState<LocalSafNode[]>([]);
  const [currentPath, setCurrentPath] = useState<string>('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [recursiveSearch, setRecursiveSearch] = useState(false);
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortAscending, setSortAscending] = useState(true);
  const [permissionState, setPermissionState] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [shaCache, setShaCache] = useState<Record<string, string>>({});
  const [hashingPath, setHashingPath] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<{ path: string; content: string } | null>(null);
  const [winInspection, setWinInspection] = useState<WindowsPackageInspection | null>(null);
  const [winCache, setWinCache] = useState<Record<string, WindowsPackageInspection>>({});
  const [winModalMode, setWinModalMode] = useState<WindowsInstallMode>('install');
  const [openWithPath, setOpenWithPath] = useState<string | null>(null);
  const [persistedSafUris, setPersistedSafUris] = useState<PersistedSafUriEntry[]>([]);
  const [lastRetryAction, setLastRetryAction] = useState<{
    kind: 'file' | 'folder' | 'uri';
    target?: string;
    name?: string;
  } | null>(null);
  const [stagingNotice, setStagingNotice] = useState<string | null>(null);

  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);

  const nativeSafCaps = useMemo(() => getNativeSafBridgeCapabilities(), []);

  const canUseNativePicker =
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window &&
    window.self === window.top;

  const refreshPersistedUris = useCallback(() => {
    if (!nativeSafCaps.canListPersisted) return;
    setPersistedSafUris(listPersistedSafUrisViaBridge());
  }, [nativeSafCaps.canListPersisted]);

  const buildInspectionFromNativeEvent = useCallback(
    (payload: {
      fileName: string;
      sourceUri: string;
      stagedPath: string;
      sizeBytes: number;
      inspection?: {
        kind?: string;
        installerFamily?: string;
        guestArch?: string;
        isInstaller?: boolean;
        isExecutable?: boolean;
        blockCode?: string;
        reasons?: string[];
      } | null;
    }): WindowsPackageInspection => {
      const rt = probeWindowsRuntimeAvailability();
      const base = inspectWindowsPackageBytes(
        payload.fileName,
        payload.sizeBytes,
        new Uint8Array(0),
        payload.stagedPath || payload.sourceUri,
        rt
      );
      const nativeInfo = payload.inspection;
      const mappedArch =
        nativeInfo?.guestArch === 'X86_64' ||
        nativeInfo?.guestArch === 'X86' ||
        nativeInfo?.guestArch === 'ARM64'
          ? nativeInfo.guestArch
          : base.architecture;
      const isNativeReady =
        nativeInfo?.isExecutable === true &&
        (!nativeInfo.blockCode || nativeInfo.blockCode === 'NONE') &&
        rt.environment === 'android_native' &&
        rt.wineReady;
      const nativeReasons = Array.isArray(nativeInfo?.reasons) ? nativeInfo.reasons : [];
      return {
        ...base,
        fileName: payload.fileName,
        filePath: payload.stagedPath || payload.sourceUri,
        sourceUri: payload.sourceUri,
        stagedPath: payload.stagedPath,
        sizeBytes: payload.sizeBytes,
        architecture: mappedArch,
        architectureLabel:
          mappedArch === 'X86_64'
            ? 'x86_64 (64-bit)'
            : mappedArch === 'X86'
              ? 'x86 (32-bit)'
              : mappedArch === 'ARM64'
                ? 'ARM64 (Native)'
                : base.architectureLabel,
        isInstaller: nativeInfo?.isInstaller ?? base.isInstaller,
        isExecutable: nativeInfo?.isExecutable ?? base.isExecutable,
        compatibilityVerdict: isNativeReady
          ? 'READY'
          : nativeInfo?.blockCode === 'MSIEXEC_UNAVAILABLE'
            ? 'MSIEXEC_UNAVAILABLE'
            : base.compatibilityVerdict,
        compatibilityLabel: isNativeReady ? 'Siap dijalankan melalui Wine/Box64' : base.compatibilityLabel,
        blockCode: (nativeInfo?.blockCode as WindowsBlockCode | undefined) ?? base.blockCode,
        blockers: nativeReasons.length > 0 ? nativeReasons : base.blockers,
      };
    },
    []
  );

  const applyNativeFolderEntries = useCallback(
    (label: string, entries: NativeSafFolderEntry[]) => {
      const mapped: LocalSafNode[] = entries.map((item) => ({
        path: item.uri,
        parentPath: '',
        name: item.name,
        isDirectory: item.isDirectory,
        sizeBytes: item.sizeBytes,
        lastModifiedMs: item.lastModifiedMs,
        mimeType: item.mimeType || 'application/octet-stream',
        extension: item.extension || getFileExtension(item.name),
        uri: item.uri,
      }));
      setRootLabel(label);
      setNodes(mapped);
      setCurrentPath('');
      setSelectedPath(null);
      setTextPreview(null);
      setSearchQuery('');
      setPermissionState('granted');
      setErrorBanner(null);
      setStatusNotice(`Folder "${label}" berhasil dibuka (${mapped.length} item).`);
    },
    []
  );

  const openNativeUriForWindows = useCallback(
    (uri: string, fallbackName: string, mode?: WindowsInstallMode) => {
      setErrorBanner(null);
      setLastRetryAction({ kind: 'uri', target: uri, name: fallbackName });
      setStatusNotice('Sedang membaca file.');
      setStagingNotice('Sedang menyalin file.');
      setLoading(true);
      try {
        const staged = stageWindowsPackageViaBridge(uri);
        if (!staged.ok || !staged.stagedPath) {
          const code = staged.blockCode ?? 'FILE_ACCESS_DENIED';
          const friendly = staged.message || defaultMessageForBlockCode(code);
          const detail = staged.reasons[0] || '';
          const alt = staged.alternatives[0] || defaultAlternativesForBlockCode(code)[0] || '';
          if (code === 'FILE_ACCESS_DENIED') setPermissionState('denied');
          setErrorBanner([friendly, detail, alt].filter(Boolean).join(' '));
          setStatusNotice(friendly);
          setStagingNotice(friendly);
          return;
        }
        const info = buildInspectionFromNativeEvent({
          fileName: staged.fileName || fallbackName,
          sourceUri: staged.sourceUri || uri,
          stagedPath: staged.stagedPath,
          sizeBytes: staged.sizeBytes ?? 0,
        });
        setWinCache((prev) => ({ ...prev, [uri]: info }));
        setWinModalMode(mode ?? (info.isInstaller ? 'install' : 'run'));
        setWinInspection(info);
        setPermissionState('granted');
        setStatusNotice('File siap dibuka.');
        setStagingNotice('File siap dibuka.');
        refreshPersistedUris();
      } finally {
        setLoading(false);
      }
    },
    [buildInspectionFromNativeEvent, refreshPersistedUris]
  );

  useEffect(() => {
    refreshPersistedUris();
    if (typeof window === 'undefined') return;

    const onSafFileEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const status = String(detail.status || '');
      const msg = typeof detail.message === 'string' ? detail.message : '';

      if (status === 'cancelled') {
        setLoading(false);
        setStagingNotice(null);
        setStatusNotice(msg || 'Pemilihan file dibatalkan.');
        return;
      }
      if (status === 'selected') {
        setLoading(true);
        setErrorBanner(null);
        setPermissionState('granted');
        setStatusNotice(msg || 'File berhasil dipilih.');
        setStagingNotice('File berhasil dipilih.');
        return;
      }
      if (status === 'staging') {
        setLoading(true);
        setStatusNotice(msg || 'Sedang menyalin file.');
        setStagingNotice(msg || 'Sedang menyalin file.');
        return;
      }
      if (status === 'error') {
        setLoading(false);
        const code = (detail.blockCode as WindowsBlockCode | undefined) ?? 'FILE_ACCESS_DENIED';
        const friendly = msg || defaultMessageForBlockCode(code);
        const reasons = Array.isArray(detail.reasons)
          ? detail.reasons.filter((r): r is string => typeof r === 'string')
          : [];
        if (code === 'FILE_ACCESS_DENIED') setPermissionState('denied');
        setErrorBanner([friendly, reasons[0]].filter(Boolean).join(' '));
        setStatusNotice(friendly);
        setStagingNotice(friendly);
        return;
      }
      if (status === 'ready' && typeof detail.stagedPath === 'string') {
        setLoading(false);
        const sourceUri = typeof detail.sourceUri === 'string' ? detail.sourceUri : detail.stagedPath;
        const fileName =
          typeof detail.fileName === 'string'
            ? detail.fileName
            : sourceUri.split('/').pop() || 'package.exe';
        const sizeBytes = typeof detail.sizeBytes === 'number' ? detail.sizeBytes : 0;
        const info = buildInspectionFromNativeEvent({
          fileName,
          sourceUri,
          stagedPath: detail.stagedPath,
          sizeBytes,
          inspection:
            detail.inspection && typeof detail.inspection === 'object'
              ? (detail.inspection as Record<string, unknown>)
              : null,
        });
        setWinCache((prev) => ({ ...prev, [sourceUri]: info }));
        setWinModalMode(info.isInstaller ? 'install' : 'run');
        setWinInspection(info);
        setPermissionState('granted');
        setErrorBanner(null);
        setStatusNotice('File siap dibuka.');
        setStagingNotice('File siap dibuka.');
        refreshPersistedUris();
      }
    };

    const onSafFolderEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const status = String(detail.status || '');
      const msg = typeof detail.message === 'string' ? detail.message : '';
      setLoading(false);

      if (status === 'cancelled') {
        setStatusNotice(msg || 'Pemilihan folder dibatalkan.');
        return;
      }
      if (status === 'granted' && detail.ok) {
        const entries = Array.isArray(detail.entries)
          ? (detail.entries as NativeSafFolderEntry[])
          : [];
        const label =
          typeof detail.treeLabel === 'string' && detail.treeLabel
            ? detail.treeLabel
            : 'Folder SAF';
        applyNativeFolderEntries(label, entries);
        refreshPersistedUris();
        return;
      }
      setPermissionState('denied');
      const reason = typeof detail.reason === 'string' ? detail.reason : '';
      setErrorBanner([msg || 'Akses file ditolak.', reason].filter(Boolean).join(' '));
    };

    window.addEventListener('nexora:saf-file-event', onSafFileEvent);
    window.addEventListener('nexora:saf-folder-event', onSafFolderEvent);
    return () => {
      window.removeEventListener('nexora:saf-file-event', onSafFileEvent);
      window.removeEventListener('nexora:saf-folder-event', onSafFolderEvent);
    };
  }, [applyNativeFolderEntries, buildInspectionFromNativeEvent, refreshPersistedUris]);

  const handlePickFile = () => {
    setErrorBanner(null);
    setLastRetryAction({ kind: 'file' });
    if (nativeSafCaps.canPickDocument) {
      setStatusNotice('Membuka pemilih file Android SAF...');
      const launched = pickWindowsDocumentViaBridge();
      if (launched) return;
      setErrorBanner(
        'Akses file ditolak. Pemilih dokumen Android tidak dapat dibuka saat ini.'
      );
      return;
    }
    filesInputRef.current?.click();
  };

  const handleOpenFolder = async () => {
    setErrorBanner(null);
    setLastRetryAction({ kind: 'folder' });
    if (nativeSafCaps.canPickFolder) {
      setStatusNotice('Membuka pemilih folder Android SAF...');
      const launched = pickSafFolderViaBridge();
      if (launched) return;
      setErrorBanner(
        'Akses file ditolak. Pemilih folder Android tidak dapat dibuka saat ini.'
      );
      return;
    }
    if (canUseNativePicker) {
      try {
        setLoading(true);
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: { mode?: 'read' }) => Promise<DirectoryPickerHandle>;
          }
        ).showDirectoryPicker;
        const handle = await picker({ mode: 'read' });
        const map = new Map<string, LocalSafNode>();
        await walkDirectoryHandle(handle, '', map, 0);
        setRootLabel(handle.name);
        setNodes(Array.from(map.values()));
        setCurrentPath('');
        setSelectedPath(null);
        setTextPreview(null);
        setSearchQuery('');
        setPermissionState('granted');
        setStatusNotice(`Folder "${handle.name}" berhasil dibuka.`);
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'AbortError') {
          setStatusNotice('Pemilihan folder dibatalkan.');
        } else if (name === 'NotAllowedError' || name === 'SecurityError') {
          setPermissionState('denied');
          setErrorBanner(
            'Akses file ditolak. Berikan izin baca folder melalui tombol Buka Folder atau Pilih File.'
          );
        } else {
          setErrorBanner(
            `File tidak ditemukan atau folder gagal dibuka: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
          );
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    dirInputRef.current?.click();
  };

  const handleReopenPersistedSaf = (entry: PersistedSafUriEntry) => {
    setErrorBanner(null);
    if (entry.isDirectory) {
      setLoading(true);
      setLastRetryAction({ kind: 'uri', target: entry.uri, name: entry.name });
      const result = listSafFolderEntriesViaBridge(entry.uri);
      setLoading(false);
      if (!result.ok) {
        setPermissionState('denied');
        setErrorBanner(
          [result.message || 'Akses file ditolak.', result.reason].filter(Boolean).join(' ')
        );
        refreshPersistedUris();
        return;
      }
      applyNativeFolderEntries(result.treeLabel || entry.name, result.entries);
      return;
    }
    openNativeUriForWindows(entry.uri, entry.name);
  };

  const handleRetryLastAction = () => {
    setErrorBanner(null);
    if (lastRetryAction?.kind === 'uri' && lastRetryAction.target) {
      const existing = persistedSafUris.find((p) => p.uri === lastRetryAction.target);
      if (existing) {
        handleReopenPersistedSaf(existing);
        return;
      }
      openNativeUriForWindows(lastRetryAction.target, lastRetryAction.name || 'package.exe');
      return;
    }
    if (lastRetryAction?.kind === 'file') {
      handlePickFile();
      return;
    }
    void handleOpenFolder();
  };

  const handleFallbackFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setLoading(true);
    setErrorBanner(null);
    setStatusNotice('File berhasil dipilih.');
    try {
      const { rootName, nodes: parsed } = buildNodesFromFileList(files);
      setRootLabel(rootName);
      setNodes(parsed);
      setCurrentPath('');
      setSelectedPath(null);
      setTextPreview(null);
      setSearchQuery('');
      setPermissionState('granted');
      setStatusNotice('File siap dibuka.');
    } catch (err) {
      setErrorBanner(
        `Akses file ditolak. Gagal membaca berkas lokal: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
      );
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  const breadcrumbs = useMemo(() => {
    if (!rootLabel) return [];
    const parts = currentPath ? currentPath.split('/') : [];
    const crumbs: Array<{ label: string; path: string }> = [{ label: rootLabel, path: '' }];
    let running = '';
    for (const part of parts) {
      running = running ? `${running}/${part}` : part;
      crumbs.push({ label: part, path: running });
    }
    return crumbs;
  }, [rootLabel, currentPath]);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? nodes.filter((n) => {
          const matchesQuery =
            n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (recursiveSearch) return true;
          return n.parentPath === currentPath;
        })
      : nodes.filter((n) => n.parentPath === currentPath);
    return sortExplorerEntries(filtered, sortField, sortAscending);
  }, [nodes, currentPath, searchQuery, recursiveSearch, sortField, sortAscending]);

  const selectedNode = useMemo(
    () => (selectedPath ? nodes.find((n) => n.path === selectedPath) ?? null : null),
    [nodes, selectedPath]
  );

  const handleSelectEntry = async (node: LocalSafNode) => {
    setOpenWithPath(null);
    if (node.isDirectory) {
      if (node.uri && nativeSafCaps.canListPersisted) {
        setLoading(true);
        const result = listSafFolderEntriesViaBridge(node.uri);
        setLoading(false);
        if (!result.ok) {
          setPermissionState('denied');
          setErrorBanner(
            [result.message || 'Akses file ditolak.', result.reason].filter(Boolean).join(' ')
          );
          return;
        }
        applyNativeFolderEntries(result.treeLabel || node.name, result.entries);
        return;
      }
      setCurrentPath(node.path);
      setSelectedPath(null);
      setTextPreview(null);
      setSearchQuery('');
      return;
    }
    setSelectedPath(node.path);
    setTextPreview(null);
    if (node.file && isWindowsExecutableFileName(node.name)) {
      try {
        setStatusNotice('Sedang membaca file.');
        const info = await inspectWindowsPackageFile(node.file, node.path);
        const enriched: WindowsPackageInspection = node.uri
          ? { ...info, sourceUri: node.uri, stagedPath: node.stagedPath }
          : info;
        setWinCache((prev) => ({ ...prev, [node.path]: enriched }));
        setStatusNotice('File siap dibuka.');
      } catch {
        setStatusNotice('File tidak ditemukan.');
      }
      return;
    }
    if (node.uri && isWindowsExecutableFileName(node.name)) {
      setStatusNotice('File berhasil dipilih.');
      return;
    }
    if (node.file && node.sizeBytes <= 128 * 1024 && TEXT_EXTENSIONS.has(node.extension)) {
      try {
        const text = await node.file.text();
        setTextPreview({ path: node.path, content: text.slice(0, 4000) });
      } catch {
        // Ignore unreadable preview
      }
    }
  };

  const handleOpenWindowsPackage = async (
    node: LocalSafNode,
    mode?: WindowsInstallMode
  ) => {
    setOpenWithPath(null);
    if (node.uri && nativeSafCaps.canStageDocument && !node.file) {
      openNativeUriForWindows(node.uri, node.name, mode);
      return;
    }
    if (!node.file) return;
    try {
      setStatusNotice('Sedang membaca file.');
      setStagingNotice('Sedang membaca file.');
      const info = winCache[node.path] ?? (await inspectWindowsPackageFile(node.file, node.path));
      const enriched: WindowsPackageInspection = node.uri
        ? { ...info, sourceUri: node.uri, stagedPath: node.stagedPath }
        : info;
      setWinCache((prev) => ({ ...prev, [node.path]: enriched }));
      setWinModalMode(mode ?? (enriched.isInstaller ? 'install' : 'run'));
      setWinInspection(enriched);
      setStatusNotice('File siap dibuka.');
      setStagingNotice(null);
    } catch (err) {
      setErrorBanner(
        `Akses file ditolak. Gagal membaca paket Windows: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
      );
      setStatusNotice('Akses file ditolak.');
      setStagingNotice('Akses file ditolak.');
    }
  };

  const handleComputeSha = async (node: LocalSafNode) => {
    if (!node.file || hashingPath) return;
    setHashingPath(node.path);
    try {
      const buf = await node.file.arrayBuffer();
      const digest = await computeSha256Hex(buf);
      setShaCache((prev) => ({ ...prev, [node.path]: digest }));
    } catch (err) {
      setErrorBanner(
        `Gagal menghitung SHA-256: ${err instanceof Error ? err.message : 'stream gagal dibaca'}.`
      );
    } finally {
      setHashingPath(null);
    }
  };

  const goUp = () => {
    if (!currentPath) return;
    const idx = currentPath.lastIndexOf('/');
    setCurrentPath(idx === -1 ? '' : currentPath.slice(0, idx));
    setSelectedPath(null);
    setTextPreview(null);
  };

  const toggleSort = (field: ExplorerSortField) => {
    if (sortField === field) setSortAscending((prev) => !prev);
    else {
      setSortField(field);
      setSortAscending(true);
    }
  };

  const hasLoaded = rootLabel !== null;

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-white dark:bg-slate-950">
      {/* Hidden inputs for cross-browser / iframe-safe folder & file selection */}
      <input
        ref={(el) => {
          dirInputRef.current = el;
          if (el) {
            el.setAttribute('webkitdirectory', '');
            el.setAttribute('directory', '');
          }
        }}
        type="file"
        multiple
        onChange={handleFallbackFiles}
        className="hidden"
        aria-label="Pilih folder lokal"
      />
      <input
        ref={filesInputRef}
        type="file"
        multiple
        onChange={handleFallbackFiles}
        className="hidden"
        aria-label="Pilih beberapa berkas lokal"
      />

      {/* Action & Navigation Bar */}
      <div className="px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center gap-2 bg-slate-50/70 dark:bg-slate-900/40">
        <button
          type="button"
          onClick={goUp}
          disabled={!currentPath}
          aria-label="Naik satu folder"
          className="h-7 w-7 rounded-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={() => {
            setCurrentPath('');
            setSelectedPath(null);
            setSearchQuery('');
          }}
          disabled={!hasLoaded}
          aria-label="Kembali ke root folder"
          className="h-7 w-7 rounded-md border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          onClick={handleOpenFolder}
          className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <FolderUp className="w-3.5 h-3.5" />
          {hasLoaded ? 'Ganti Folder SAF' : 'Pilih Folder SAF'}
        </button>

        <button
          type="button"
          onClick={handlePickFile}
          className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
        >
          <Upload className="w-3.5 h-3.5" />
          Pilih File
        </button>

        <div className="ml-auto flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          {permissionState === 'granted' ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>{statusNotice || 'Izin baca SAF aktif'}</span>
            </>
          ) : permissionState === 'denied' ? (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-red-600 dark:text-red-400" />
              <span>{statusNotice || 'Akses file ditolak.'}</span>
            </>
          ) : (
            <span>{statusNotice || 'Android SAF / ContentResolver (tanpa root)'}</span>
          )}
        </div>
      </div>

      {/* Persisted SAF URIs Quick Reopen (Android 10+ across restarts) */}
      {persistedSafUris.length > 0 && (
        <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/30 flex items-center gap-2 overflow-x-auto nexora-scrollbar">
          <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Akses Tersimpan:
          </span>
          {persistedSafUris.map((item) => (
            <button
              key={item.uri}
              type="button"
              onClick={() => handleReopenPersistedSaf(item)}
              className={`h-6 px-2 rounded border text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors ${
                item.accessible
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
              }`}
              title={item.accessible ? 'Izin SAF aktif — klik untuk membuka ulang' : 'Izin dicabut — klik untuk memilih ulang'}
            >
              {item.isDirectory ? <Folder className="w-3 h-3" /> : <Box className="w-3 h-3" />}
              <span className="max-w-[140px] truncate">{item.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Error Recovery Banner */}
      {errorBanner && (
        <div
          role="alert"
          className="mx-4 mt-3 p-3 rounded-lg border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 space-y-2 text-xs text-red-800 dark:text-red-200"
        >
          <div className="leading-relaxed">{errorBanner}</div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePickFile}
              className="h-7 px-2.5 rounded-md bg-blue-600 hover:bg-blue-700 text-white font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Upload className="w-3 h-3" />
              Pilih File
            </button>
            <button
              type="button"
              onClick={() => void handleOpenFolder()}
              className="h-7 px-2.5 rounded-md bg-slate-700 hover:bg-slate-600 text-white font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <FolderOpen className="w-3 h-3" />
              Buka Folder
            </button>
            <button
              type="button"
              onClick={handleRetryLastAction}
              className="h-7 px-2.5 rounded-md bg-red-600 hover:bg-red-700 text-white font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw className="w-3 h-3" />
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              className="h-7 px-2.5 rounded-md border border-red-300 dark:border-red-800 hover:bg-red-100 dark:hover:bg-red-900/40 font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <X className="w-3 h-3" />
              Tutup
            </button>
          </div>
        </div>
      )}

      {!hasLoaded ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-blue-600/12 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <FolderOpen className="w-6 h-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Explorer Berkas Lokal (Android Storage Access Framework)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Pilih folder atau berkas <span className="font-mono">.exe</span> /{' '}
              <span className="font-mono">.msi</span> / <span className="font-mono">.apk</span>{' '}
              melalui <span className="font-mono">ACTION_OPEN_DOCUMENT</span> dan{' '}
              <span className="font-mono">ACTION_OPEN_DOCUMENT_TREE</span>. Kompatibel Android 10+,
              tanpa root dan tanpa path hardcoded.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => void handleOpenFolder()}
              className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-2 transition-colors"
            >
              <FolderUp className="w-4 h-4" />
              Buka Folder
            </button>
            <button
              type="button"
              onClick={handlePickFile}
              className="h-9 px-4 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 inline-flex items-center gap-2 transition-colors"
            >
              <Upload className="w-4 h-4" />
              Pilih File
            </button>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Breadcrumbs + Search + Sort */}
          <div className="px-4 py-2 border-b border-slate-200 dark:border-slate-800 space-y-2">
            <div className="flex items-center gap-1 overflow-x-auto text-xs nexora-scrollbar">
              {breadcrumbs.map((crumb, idx) => (
                <div key={crumb.path || 'root'} className="flex items-center gap-1 shrink-0">
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentPath(crumb.path);
                      setSelectedPath(null);
                      setTextPreview(null);
                    }}
                    className={`px-1.5 py-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-slate-100'
                        : 'text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {crumb.label}
                  </button>
                </div>
              ))}
              <span className="ml-auto text-[11px] font-mono tabular-nums text-slate-500 pl-3 shrink-0">
                {visibleEntries.length} item
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px]">
                <Search
                  className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari nama file..."
                  aria-label="Cari file lokal"
                  className="w-full h-7 pl-8 pr-2.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={recursiveSearch}
                  onChange={(e) => setRecursiveSearch(e.target.checked)}
                  className="rounded border-slate-300 dark:border-slate-700"
                />
                Subfolder
              </label>

              <div className="flex items-center gap-1">
                {SORT_OPTIONS.map((opt) => {
                  const active = sortField === opt.field;
                  return (
                    <button
                      key={opt.field}
                      type="button"
                      onClick={() => toggleSort(opt.field)}
                      aria-pressed={active}
                      className={`h-7 px-2 rounded-md border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors ${
                        active
                          ? 'border-blue-500/60 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {opt.label}
                      {active && (
                        <ArrowUpDown className="w-3 h-3 opacity-80" aria-hidden="true" />
                      )}
                      {active && (
                        <span className="sr-only">
                          {sortAscending ? 'ascending' : 'descending'}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Listing + Metadata Inspector */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row">
            <div className="flex-1 min-w-0 overflow-y-auto nexora-scrollbar divide-y divide-slate-100 dark:divide-slate-900">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  Membaca isi direktori...
                </div>
              ) : visibleEntries.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500">
                  {searchQuery.trim()
                    ? 'Tidak ada berkas cocok dengan pencarian.'
                    : 'Folder ini kosong.'}
                </div>
              ) : (
                visibleEntries.map((entry) => {
                  const isApk = !entry.isDirectory && entry.extension === 'apk';
                  const isWinPkg = !entry.isDirectory && isWindowsExecutableFileName(entry.name);
                  const isScript = entry.extension === 'bat' || entry.extension === 'cmd';
                  const isSelected = selectedPath === entry.path;
                  const cachedWin = winCache[entry.path];
                  return (
                    <div
                      key={entry.path}
                      className={`relative px-4 py-2 flex items-center gap-3 text-xs transition-colors ${
                        isSelected
                          ? 'bg-blue-600/10'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSelectEntry(entry)}
                        onDoubleClick={() => {
                          if (isWinPkg && (entry.file || entry.uri)) {
                            void handleOpenWindowsPackage(entry);
                          }
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left"
                      >
                        {entry.isDirectory ? (
                          <Folder className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
                        ) : isApk ? (
                          <Package className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        ) : isWinPkg ? (
                          isScript ? (
                            <Terminal className="w-4 h-4 text-amber-500 shrink-0" />
                          ) : (
                            <Box className="w-4 h-4 text-sky-500 shrink-0" />
                          )
                        ) : (
                          <FileCode2 className="w-4 h-4 text-slate-400 shrink-0" />
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                            {entry.name}
                          </div>
                          {isWinPkg && (
                            <div className="text-[10px] text-sky-600 dark:text-sky-400 truncate">
                              {cachedWin
                                ? `${cachedWin.kindLabel} · ${cachedWin.architectureLabel} · ${cachedWin.compatibilityLabel}`
                                : `Paket Windows (.${entry.extension})`}
                            </div>
                          )}
                          {recursiveSearch && entry.parentPath && (
                            <div className="text-[10px] font-mono text-slate-500 truncate">
                              {entry.parentPath}/
                            </div>
                          )}
                        </div>
                      </button>

                      <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap w-20 text-right">
                        {entry.isDirectory ? 'Folder' : formatBytes(entry.sizeBytes)}
                      </span>
                      <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap w-28 text-right">
                        {entry.lastModifiedMs > 0
                          ? new Date(entry.lastModifiedMs).toLocaleDateString('id-ID')
                          : '–'}
                      </span>

                      {isApk && entry.file && (
                        <button
                          type="button"
                          onClick={() => onInspectApkFile(entry.file!)}
                          className="h-6 px-2 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors"
                        >
                          Inspeksi APK
                        </button>
                      )}

                      {isWinPkg && (entry.file || entry.uri) && (
                        <div className="flex items-center gap-1 shrink-0 relative">
                          <button
                            type="button"
                            onClick={() => void handleOpenWindowsPackage(entry)}
                            className="h-6 px-2.5 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Play className="w-3 h-3" />
                            {cachedWin?.isInstaller || entry.extension === 'msi'
                              ? 'Install'
                              : 'Run'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setOpenWithPath((prev) => (prev === entry.path ? null : entry.path))
                            }
                            aria-label={`Open With ${entry.name}`}
                            className="h-6 w-6 rounded border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 inline-flex items-center justify-center text-slate-600 dark:text-slate-300"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>

                          {openWithPath === entry.path && (
                            <div className="absolute right-0 top-7 z-30 w-56 rounded-lg bg-white dark:bg-[#141926] border border-slate-200 dark:border-slate-700 shadow-xl p-1 text-[11.5px] space-y-0.5">
                              <button
                                type="button"
                                onClick={() => void handleOpenWindowsPackage(entry, 'install')}
                                className="w-full px-2.5 py-1.5 rounded hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100"
                              >
                                <Box className="w-3.5 h-3.5 text-sky-500" />
                                Install dengan Wine Runtime
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenWindowsPackage(entry, 'run')}
                                className="w-full px-2.5 py-1.5 rounded hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100"
                              >
                                <Play className="w-3.5 h-3.5 text-sky-500" />
                                Jalankan di Wine Container
                              </button>
                              {onOpenRuntimeManager && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWithPath(null);
                                    onOpenRuntimeManager();
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100"
                                >
                                  <Settings className="w-3.5 h-3.5 text-slate-400" />
                                  Buka Runtime &amp; Components
                                </button>
                              )}
                              {entry.file && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenWithPath(null);
                                    triggerSafeBlobDownload(entry.file!, entry.name);
                                  }}
                                  className="w-full px-2.5 py-1.5 rounded hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100"
                                >
                                  <Download className="w-3.5 h-3.5 text-slate-400" />
                                  Simpan Salinan
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Metadata Details Sidebar */}
            <aside className="w-full md:w-72 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/30 p-3.5 overflow-y-auto nexora-scrollbar max-h-56 md:max-h-none">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                Metadata Berkas
              </h4>
              {selectedNode ? (
                <div className="space-y-3 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100 break-words">
                    {selectedNode.name}
                  </div>
                  <dl className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Path</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200 truncate text-right">
                        {selectedNode.path}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Ukuran</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {formatBytes(selectedNode.sizeBytes)} ({selectedNode.sizeBytes.toLocaleString('id-ID')} B)
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">MIME</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200 truncate text-right">
                        {selectedNode.mimeType}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Ekstensi</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200">
                        {selectedNode.extension ? `.${selectedNode.extension}` : '–'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500">Diubah</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {selectedNode.lastModifiedMs > 0
                          ? new Date(selectedNode.lastModifiedMs).toLocaleString('id-ID')
                          : '–'}
                      </dd>
                    </div>
                  </dl>

                  {(selectedNode.file || (selectedNode.uri && isWindowsExecutableFileName(selectedNode.name))) && (
                    <div className="space-y-2 pt-1">
                      {selectedNode.file && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleComputeSha(selectedNode)}
                            disabled={hashingPath === selectedNode.path}
                            className="w-full h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors"
                          >
                            {hashingPath === selectedNode.path
                              ? 'Menghitung SHA-256...'
                              : shaCache[selectedNode.path]
                                ? 'Hitung Ulang SHA-256'
                                : 'Hitung SHA-256'}
                          </button>

                          {shaCache[selectedNode.path] && (
                            <div className="p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 font-mono text-[10px] break-all text-slate-700 dark:text-slate-300">
                              {shaCache[selectedNode.path]}
                            </div>
                          )}

                          {selectedNode.extension === 'apk' && (
                            <button
                              type="button"
                              onClick={() => onInspectApkFile(selectedNode.file!)}
                              className="w-full h-8 px-3 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Package className="w-3.5 h-3.5" />
                              Inspeksi di APK Manager
                            </button>
                          )}
                        </>
                      )}

                      {isWindowsExecutableFileName(selectedNode.name) && (
                        <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                          {winCache[selectedNode.path] && (() => {
                            const info = winCache[selectedNode.path];
                            const isMsi = info.kind === 'MSI_INSTALLER';
                            const basePath =
                              info.architecture === 'X86'
                                ? 'Box86 + Wine 32-bit (ARMv7)'
                                : info.architecture === 'ARM64'
                                  ? 'Wine ARM64'
                                  : 'Box64 + Wine 64-bit (ARM64)';
                            return (
                              <div className="text-[11px] space-y-1 text-slate-600 dark:text-slate-300">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-sky-600 dark:text-sky-400">
                                    {info.kindLabel}
                                  </span>
                                  {info.architecture === 'X86' && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/35 text-[10px] font-mono text-amber-700 dark:text-amber-300">
                                      x86 32-bit
                                    </span>
                                  )}
                                </div>
                                <div>
                                  Arsitektur: {info.architectureLabel}
                                  {info.msi?.templateRaw ? ` (${info.msi.templateRaw})` : ''}
                                </div>
                                <div>
                                  Jalur Runtime: {isMsi ? `${basePath} + msiexec` : basePath}
                                </div>
                                {isMsi && info.runtime.msiexecReady !== undefined && (
                                  <div>
                                    msiexec:{' '}
                                    {info.runtime.msiexecReady
                                      ? 'Tersedia pada runtime Wine'
                                      : 'Belum tersedia pada runtime Wine'}
                                  </div>
                                )}
                                <div>Status: {info.compatibilityLabel}</div>
                                {info.extensionMismatchNote && (
                                  <div className="text-[10.5px] text-amber-600 dark:text-amber-300 leading-snug">
                                    {info.extensionMismatchNote}
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                          <button
                            type="button"
                            onClick={() => void handleOpenWindowsPackage(selectedNode)}
                            className="w-full h-8 px-3 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors"
                          >
                            <Box className="w-3.5 h-3.5" />
                            {selectedNode.extension === 'exe' ? 'Jalankan .EXE (Wine)' : 'Install / Run (Wine)'}
                          </button>
                          {onOpenRuntimeManager && (
                            <button
                              type="button"
                              onClick={onOpenRuntimeManager}
                              className="w-full h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center justify-center gap-1.5 transition-colors"
                            >
                              <Settings className="w-3 h-3" />
                              Buka Runtime Manager
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {textPreview && textPreview.path === selectedNode.path && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        Pratinjau Teks
                      </div>
                      <pre className="p-2 rounded bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[10px] font-mono leading-4 overflow-x-auto max-h-40 whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300">
                        {textPreview.content}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pilih salah satu berkas untuk melihat metadata lengkap, hash SHA-256,
                  memeriksa kompatibilitas APK ARM64, atau menjalankan paket Windows (.exe, .msi, .bat, .cmd).
                </p>
              )}
            </aside>
          </div>
        </div>
      )}

      <WindowsInstallerModal
        inspection={winInspection}
        initialMode={winModalMode}
        onClose={() => {
          setWinInspection(null);
          setStagingNotice(null);
        }}
        onOpenRuntimeManager={onOpenRuntimeManager}
        onPickFile={handlePickFile}
        onOpenFolder={() => void handleOpenFolder()}
        stagingNotice={stagingNotice}
        onDownloadCopy={(info) => {
          if (info.fileRef) {
            triggerSafeBlobDownload(info.fileRef, info.fileName);
          }
        }}
      />
    </div>
  );
}
