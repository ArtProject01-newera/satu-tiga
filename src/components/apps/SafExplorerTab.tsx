import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Box,
  Check,
  CheckSquare,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  FolderUp,
  Home,
  LayoutGrid,
  List,
  MoreHorizontal,
  Package,
  Play,
  RefreshCw,
  Scissors,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Square,
  Star,
  Terminal,
  Trash2,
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
  buildSafErrorGuidance,
  clearAppPrivateCacheViaBridge,
  copySafDocumentViaBridge,
  createSafDocumentViaBridge,
  createSafFolderViaBridge,
  deleteMediaUriViaBridge,
  deleteSafDocumentViaBridge,
  deriveOverallSafStatus,
  getAllGrantedSafFolders,
  getMediaPermissionStatusViaBridge,
  getSafFullCapabilities,
  getStorageLocationsReport,
  inferUniqueName,
  isFavoritePath,
  isLikelyDownloadsFolder,
  listAppPrivateStorageViaBridge,
  loadFavoritePaths,
  loadRecentFiles,
  loadSafOnboardingState,
  moveSafDocumentViaBridge,
  openSafDocumentExternalViaBridge,
  pickDownloadsFolderViaBridge,
  queryDownloadsViaBridge,
  queryMediaStoreViaBridge,
  readSafDocumentTextViaBridge,
  recordRecentFile,
  renameSafDocumentViaBridge,
  requestMediaPermissionViaBridge,
  resetAllSafPermissions,
  revokeSafPermission,
  sanitizeSafEntryName,
  saveSafOnboardingState,
  saveWebPersistedFolderRecord,
  shouldShowSafFirstLaunchScreen,
  toggleFavoritePath,
  getAllFilesAccessStatusViaBridge,
  openAllFilesAccessSettingsViaBridge,
  type AllFilesAccessStatus,
  type MediaPermissionStatus,
  type RecentFileRecord,
  type SafClipboardItem,
  type SafGrantedFolderRecord,
  type SafOnboardingState,
  type StorageMediaEntry,
} from '../../utils/safStorageManager';
import { AllFilesBrowserView } from './AllFilesBrowserView';
import {
  defaultAlternativesForBlockCode,
  defaultMessageForBlockCode,
  getNativeSafBridgeCapabilities,
  inspectWindowsPackageBytes,
  inspectWindowsPackageFile,
  isWindowsExecutableFileName,
  listSafFolderEntriesViaBridge,
  pickSafFolderViaBridge,
  pickWindowsDocumentViaBridge,
  probeWindowsRuntimeAvailability,
  stageWindowsPackageViaBridge,
  type NativeSafFolderEntry,
  type WindowsBlockCode,
  type WindowsInstallMode,
  type WindowsPackageInspection,
} from '../../utils/windowsInstaller';
import {
  SafFirstLaunchPermissionView,
  SafPermissionManagerPanel,
} from './SafPermissionPanels';
import {
  StorageLocationsHomePanel,
  StorageLocationsSidebar,
  type ExplorerSidebarSection,
} from './StorageLocationsSidebar';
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
  parentUri?: string;
  canRead?: boolean;
  canWrite?: boolean;
  /** Verified internal staged path copied by ContentResolver when ready. */
  stagedPath?: string;
}

interface SafExplorerTabProps {
  onInspectApkFile: (file: File) => void;
  onOpenRuntimeManager?: () => void;
  initialView?: 'explorer' | 'permissions';
  autoPromptDownloads?: boolean;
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

type InlineDialogState =
  | { kind: 'new_folder'; value: string }
  | { kind: 'new_file'; value: string }
  | { kind: 'rename'; target: LocalSafNode; value: string }
  | { kind: 'delete'; target: LocalSafNode }
  | null;

interface NativeCrumb {
  label: string;
  uri: string;
}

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
          canRead: true,
          canWrite: false,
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
        canRead: true,
        canWrite: false,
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
          canRead: true,
          canWrite: true,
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
      canRead: true,
      canWrite: true,
    });
  }

  return { rootName: detectedRoot, nodes: Array.from(map.values()) };
}

export function SafExplorerTab({
  onInspectApkFile,
  onOpenRuntimeManager,
  initialView = 'explorer',
}: SafExplorerTabProps) {
  const [view, setView] = useState<'explorer' | 'permissions'>(initialView);
  const [rootLabel, setRootLabel] = useState<string | null>(null);
  const [activeTreeUri, setActiveTreeUri] = useState<string | null>(null);
  const [activeTreeCanWrite, setActiveTreeCanWrite] = useState<boolean>(true);
  const [activeTreePersisted, setActiveTreePersisted] = useState<boolean>(false);
  const [nativeCrumbs, setNativeCrumbs] = useState<NativeCrumb[]>([]);
  const [nodes, setNodes] = useState<LocalSafNode[]>([]);
  const [currentPath, setCurrentPath] = useState<string>('');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [recursiveSearch, setRecursiveSearch] = useState(false);
  const [sortField, setSortField] = useState<ExplorerSortField>('name');
  const [sortAscending, setSortAscending] = useState(true);
  const [permissionState, setPermissionState] = useState<'idle' | 'granted' | 'denied'>('idle');
  const [errorBanner, setErrorBanner] = useState<{
    title: string;
    description: string;
    actionLabel: string;
    errorCode?: string;
  } | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [shaCache, setShaCache] = useState<Record<string, string>>({});
  const [hashingPath, setHashingPath] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<{ path: string; content: string } | null>(null);
  const [winInspection, setWinInspection] = useState<WindowsPackageInspection | null>(null);
  const [winCache, setWinCache] = useState<Record<string, WindowsPackageInspection>>({});
  const [winModalMode, setWinModalMode] = useState<WindowsInstallMode>('install');
  const [openWithPath, setOpenWithPath] = useState<string | null>(null);
  const [grantedRecords, setGrantedRecords] = useState<SafGrantedFolderRecord[]>(() =>
    getAllGrantedSafFolders()
  );
  const [onboarding, setOnboarding] = useState<SafOnboardingState>(() => loadSafOnboardingState());
  const [clipboard, setClipboard] = useState<SafClipboardItem | null>(null);
  const [inlineDialog, setInlineDialog] = useState<InlineDialogState>(null);
  const [lastRetryAction, setLastRetryAction] = useState<{
    kind: 'file' | 'folder' | 'downloads' | 'uri';
    target?: string;
    name?: string;
  } | null>(null);
  const [stagingNotice, setStagingNotice] = useState<string | null>(null);
  const [didAutoRestore, setDidAutoRestore] = useState(false);
  const [sidebarSection, setSidebarSection] = useState<ExplorerSidebarSection>(
    initialView === 'permissions' ? 'permissions' : 'home'
  );
  const [viewMode, setViewMode] = useState<'list' | 'grid'>('list');
  const [multiSelectMode, setMultiSelectMode] = useState(false);
  const [selectedSet, setSelectedSet] = useState<Set<string>>(() => new Set());
  const [confirmBatchDelete, setConfirmBatchDelete] = useState(false);
  const [favorites, setFavorites] = useState<string[]>(() => loadFavoritePaths());
  const [recentFiles, setRecentFiles] = useState<RecentFileRecord[]>(() => loadRecentFiles());
  const [mediaStatus, setMediaStatus] = useState<MediaPermissionStatus | null>(() =>
    getMediaPermissionStatusViaBridge()
  );
  const [allFilesStatus, setAllFilesStatus] = useState<AllFilesAccessStatus>(() =>
    getAllFilesAccessStatusViaBridge()
  );
  const [deviceBrowserPath, setDeviceBrowserPath] = useState<string | null>(null);

  useEffect(() => {
    const syncAllFiles = () => setAllFilesStatus(getAllFilesAccessStatusViaBridge());
    window.addEventListener('nexora:all-files-event', syncAllFiles as EventListener);
    return () => window.removeEventListener('nexora:all-files-event', syncAllFiles as EventListener);
  }, []);

  const dirInputRef = useRef<HTMLInputElement | null>(null);
  const filesInputRef = useRef<HTMLInputElement | null>(null);
  const pendingDownloadsFlagRef = useRef(false);

  const nativeSafCaps = useMemo(() => getNativeSafBridgeCapabilities(), []);
  const fullSafCaps = useMemo(() => getSafFullCapabilities(), []);

  const refreshPermissionRecords = useCallback(() => {
    const nextRecords = getAllGrantedSafFolders();
    const nextOnboarding = loadSafOnboardingState();
    setGrantedRecords(nextRecords);
    setOnboarding(nextOnboarding);
    setMediaStatus(getMediaPermissionStatusViaBridge());
    return { nextRecords, nextOnboarding };
  }, []);

  const storageReport = useMemo(
    () => getStorageLocationsReport(grantedRecords),
    [grantedRecords]
  );

  const showError = useCallback((errorCode?: string, rawReason?: string) => {
    setErrorBanner(buildSafErrorGuidance(errorCode, rawReason));
  }, []);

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
    (
      label: string,
      entries: NativeSafFolderEntry[],
      meta?: {
        treeUri?: string;
        persisted?: boolean;
        canWrite?: boolean;
        isDownloads?: boolean;
        resetCrumbs?: boolean;
        pushCrumb?: boolean;
      }
    ) => {
      const treeUri = meta?.treeUri || activeTreeUri || undefined;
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
        parentUri: item.parentUri || treeUri,
        canRead: item.canRead ?? true,
        canWrite: item.canWrite ?? meta?.canWrite ?? true,
      }));
      setRootLabel(label);
      setActiveTreeUri(treeUri ?? null);
      setActiveTreeCanWrite(Boolean(meta?.canWrite ?? true));
      setActiveTreePersisted(Boolean(meta?.persisted ?? false));
      if (treeUri) {
        if (meta?.resetCrumbs !== false && !meta?.pushCrumb) {
          setNativeCrumbs([{ label, uri: treeUri }]);
        } else if (meta?.pushCrumb) {
          setNativeCrumbs((prev) => {
            const existingIdx = prev.findIndex((c) => c.uri === treeUri);
            if (existingIdx >= 0) return prev.slice(0, existingIdx + 1);
            return [...prev, { label, uri: treeUri }];
          });
        }
      }
      setNodes(mapped);
      setCurrentPath('');
      setSelectedPath(null);
      setTextPreview(null);
      setSearchQuery('');
      setPermissionState('granted');
      setErrorBanner(null);
      setView('explorer');
      setStatusNotice(`Folder "${label}" aktif (${mapped.length} item).`);

      if (treeUri) {
        const isDl = meta?.isDownloads ?? isLikelyDownloadsFolder(label, treeUri);
        const saved = saveSafOnboardingState({
          completed: true,
          skipped: false,
          primaryFolderUri: treeUri,
          ...(isDl ? { downloadsFolderUri: treeUri } : {}),
        });
        setOnboarding(saved);
      }
    },
    [activeTreeUri]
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
          showError(code, [friendly, detail, alt].filter(Boolean).join(' '));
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
        refreshPermissionRecords();
      } finally {
        setLoading(false);
      }
    },
    [buildInspectionFromNativeEvent, refreshPermissionRecords, showError]
  );

  // Listen to native Android SAF ActivityResult events
  useEffect(() => {
    const { nextRecords, nextOnboarding } = refreshPermissionRecords();

    // Auto-open valid persisted Android SAF folder on first load (no repeated prompts!)
    if (!didAutoRestore && nativeSafCaps.canListPersisted) {
      setDidAutoRestore(true);
      const preferredUri =
        nextOnboarding.downloadsFolderUri ||
        nextOnboarding.primaryFolderUri ||
        nextRecords.find((r) => r.isDirectory && r.accessible)?.uri;
      if (preferredUri) {
        const match = nextRecords.find((r) => r.uri === preferredUri);
        if (!match || match.accessible) {
          const result = listSafFolderEntriesViaBridge(preferredUri);
          if (result.ok) {
            applyNativeFolderEntries(result.treeLabel || match?.name || 'Folder SAF', result.entries, {
              treeUri: result.treeUri || preferredUri,
              persisted: result.persisted ?? true,
              canWrite: result.canWrite ?? match?.canWrite ?? true,
              isDownloads: result.isDownloads ?? match?.isDownloads,
              resetCrumbs: true,
            });
          } else {
            setPermissionState('denied');
            refreshPermissionRecords();
          }
        }
      }
    }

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
      if (status === 'created') {
        setLoading(false);
        setErrorBanner(null);
        setStatusNotice(msg || 'File baru berhasil disimpan melalui Android SAF.');
        refreshPermissionRecords();
        return;
      }
      if (status === 'staging') {
        setLoading(true);
        const pct = typeof detail.percent === 'number' && detail.percent >= 0 ? ` (${detail.percent}%)` : '';
        const copied = typeof detail.bytesCopied === 'number' ? detail.bytesCopied : 0;
        const total = typeof detail.totalBytes === 'number' ? detail.totalBytes : 0;
        const sizeLabel =
          copied > 0
            ? ` · ${formatBytes(copied)}${total > 0 ? ` / ${formatBytes(total)}` : ''}`
            : '';
        const label = `${msg || 'Sedang menyalin file.'}${pct}${sizeLabel}`;
        setStatusNotice(label);
        setStagingNotice(label);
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
        showError(code, [friendly, reasons[0]].filter(Boolean).join(' '));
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
        refreshPermissionRecords();
      }
    };

    const onSafFolderEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const status = String(detail.status || '');
      const msg = typeof detail.message === 'string' ? detail.message : '';
      setLoading(false);

      if (status === 'cancelled') {
        pendingDownloadsFlagRef.current = false;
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
        const treeUri = typeof detail.treeUri === 'string' ? detail.treeUri : undefined;
        const isDl =
          Boolean(detail.isDownloads) ||
          pendingDownloadsFlagRef.current ||
          isLikelyDownloadsFolder(label, treeUri);
        pendingDownloadsFlagRef.current = false;
        applyNativeFolderEntries(label, entries, {
          treeUri,
          persisted: Boolean(detail.persisted),
          canWrite: typeof detail.canWrite === 'boolean' ? detail.canWrite : true,
          isDownloads: isDl,
          resetCrumbs: true,
        });
        refreshPermissionRecords();
        return;
      }
      pendingDownloadsFlagRef.current = false;
      setPermissionState('denied');
      const reason = typeof detail.reason === 'string' ? detail.reason : '';
      const errorCode = typeof detail.errorCode === 'string' ? detail.errorCode : 'PERMISSION_DENIED';
      showError(errorCode, [msg, reason].filter(Boolean).join(' '));
      refreshPermissionRecords();
    };

    window.addEventListener('nexora:saf-file-event', onSafFileEvent);
    window.addEventListener('nexora:saf-folder-event', onSafFolderEvent);
    return () => {
      window.removeEventListener('nexora:saf-file-event', onSafFileEvent);
      window.removeEventListener('nexora:saf-folder-event', onSafFolderEvent);
    };
  }, [
    applyNativeFolderEntries,
    buildInspectionFromNativeEvent,
    didAutoRestore,
    nativeSafCaps.canListPersisted,
    refreshPermissionRecords,
    showError,
  ]);

  const handlePickFile = () => {
    setErrorBanner(null);
    setLastRetryAction({ kind: 'file' });
    if (nativeSafCaps.canPickDocument) {
      setStatusNotice('Membuka pemilih file Android SAF...');
      const launched = pickWindowsDocumentViaBridge();
      if (launched) return;
      showError('PERMISSION_DENIED', 'Pemilih dokumen sistem Android tidak dapat dibuka saat ini.');
      return;
    }
    filesInputRef.current?.click();
  };

  const handleOpenFolder = async (hintDownloads = false) => {
    setErrorBanner(null);
    setLastRetryAction({ kind: hintDownloads ? 'downloads' : 'folder' });
    if (hintDownloads && fullSafCaps.canPickDownloads && nativeSafCaps.canPickFolder) {
      pendingDownloadsFlagRef.current = true;
      setStatusNotice('Membuka pemilih folder Downloads Android SAF...');
      const launched = pickDownloadsFolderViaBridge();
      if (launched) return;
      pendingDownloadsFlagRef.current = false;
      showError('PERMISSION_DENIED', 'Pemilih folder Downloads Android tidak dapat dibuka saat ini.');
      return;
    }
    if (nativeSafCaps.canPickFolder) {
      pendingDownloadsFlagRef.current = false;
      setStatusNotice('Membuka pemilih folder Android SAF...');
      const launched = pickSafFolderViaBridge();
      if (launched) return;
      showError('PERMISSION_DENIED', 'Pemilih folder Android tidak dapat dibuka saat ini.');
      return;
    }
    if (fullSafCaps.hasWebDirectoryPicker) {
      try {
        setLoading(true);
        const picker = (
          window as unknown as {
            showDirectoryPicker: (opts?: { mode?: 'read' | 'readwrite'; startIn?: string }) => Promise<DirectoryPickerHandle>;
          }
        ).showDirectoryPicker;
        const handle = await picker(hintDownloads ? { mode: 'read', startIn: 'downloads' } : { mode: 'read' });
        const map = new Map<string, LocalSafNode>();
        await walkDirectoryHandle(handle, '', map, 0);
        setRootLabel(handle.name);
        setActiveTreeUri(null);
        setActiveTreeCanWrite(true);
        setActiveTreePersisted(false);
        setNativeCrumbs([]);
        setNodes(Array.from(map.values()));
        setCurrentPath('');
        setSelectedPath(null);
        setTextPreview(null);
        setSearchQuery('');
        setPermissionState('granted');
        setView('explorer');
        setStatusNotice(`Folder "${handle.name}" berhasil dibuka (${map.size} item).`);

        const pseudoUri = `web-folder://${encodeURIComponent(handle.name)}`;
        const isDl = hintDownloads || isLikelyDownloadsFolder(handle.name);
        saveWebPersistedFolderRecord({
          uri: pseudoUri,
          name: handle.name,
          isDirectory: true,
          isDownloads: isDl,
          canRead: true,
          canWrite: true,
          persisted: false,
          accessible: true,
          sizeBytes: 0,
          grantedAtMs: Date.now(),
          source: 'web_fs_access',
        });
        const saved = saveSafOnboardingState({
          completed: true,
          skipped: false,
          primaryFolderUri: pseudoUri,
          ...(isDl ? { downloadsFolderUri: pseudoUri } : {}),
        });
        setOnboarding(saved);
        refreshPermissionRecords();
      } catch (err) {
        const name = err instanceof Error ? err.name : '';
        if (name === 'AbortError') {
          setStatusNotice('Pemilihan folder dibatalkan.');
        } else if (name === 'NotAllowedError' || name === 'SecurityError') {
          setPermissionState('denied');
          showError(
            'PERMISSION_DENIED',
            'Izin baca folder belum diberikan. Pilih folder melalui tombol Pilih Folder untuk mengaktifkan akses.'
          );
        } else {
          showError(
            'IO_ERROR',
            `Folder gagal dibuka: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
          );
        }
      } finally {
        setLoading(false);
      }
      return;
    }

    dirInputRef.current?.click();
  };

  const handleSkipOnboarding = () => {
    const saved = saveSafOnboardingState({ skipped: true });
    setOnboarding(saved);
    setStatusNotice('Izin dilewati sementara. Gunakan "Pilih Folder" atau "Izin Penyimpanan" kapan saja.');
  };

  const handleOpenFolderRecord = (entry: SafGrantedFolderRecord) => {
    setErrorBanner(null);
    if (entry.source === 'android_saf' && nativeSafCaps.canListPersisted) {
      if (entry.isDirectory) {
        setLoading(true);
        setLastRetryAction({ kind: 'uri', target: entry.uri, name: entry.name });
        const result = listSafFolderEntriesViaBridge(entry.uri);
        setLoading(false);
        if (!result.ok) {
          setPermissionState('denied');
          showError(result.errorCode || 'PERMISSION_DENIED', result.reason || result.message);
          refreshPermissionRecords();
          return;
        }
        applyNativeFolderEntries(result.treeLabel || entry.name, result.entries, {
          treeUri: result.treeUri || entry.uri,
          persisted: result.persisted ?? entry.persisted,
          canWrite: result.canWrite ?? entry.canWrite,
          isDownloads: result.isDownloads ?? entry.isDownloads,
          resetCrumbs: true,
        });
        return;
      }
      openNativeUriForWindows(entry.uri, entry.name);
      return;
    }

    // Web preview fallback record requires user re-selecting directory handle per browser security policy
    setView('explorer');
    void handleOpenFolder(entry.isDownloads);
  };

  const handleRefreshCurrentFolder = useCallback(() => {
    setErrorBanner(null);
    refreshPermissionRecords();
    if (activeTreeUri && nativeSafCaps.canListPersisted) {
      setLoading(true);
      const result = listSafFolderEntriesViaBridge(activeTreeUri);
      setLoading(false);
      if (!result.ok) {
        setPermissionState('denied');
        showError(result.errorCode || 'PERMISSION_DENIED', result.reason || result.message);
        refreshPermissionRecords();
        return;
      }
      applyNativeFolderEntries(result.treeLabel || rootLabel || 'Folder SAF', result.entries, {
        treeUri: result.treeUri || activeTreeUri,
        persisted: result.persisted ?? activeTreePersisted,
        canWrite: result.canWrite ?? activeTreeCanWrite,
        resetCrumbs: false,
      });
      setStatusNotice('Folder berhasil diperbarui.');
      return;
    }
    setStatusNotice('Daftar folder diperbarui.');
  }, [
    activeTreeCanWrite,
    activeTreePersisted,
    activeTreeUri,
    applyNativeFolderEntries,
    nativeSafCaps.canListPersisted,
    refreshPermissionRecords,
    rootLabel,
    showError,
  ]);

  const handleRetryLastAction = () => {
    setErrorBanner(null);
    if (lastRetryAction?.kind === 'uri' && lastRetryAction.target) {
      const existing = grantedRecords.find((p) => p.uri === lastRetryAction.target);
      if (existing) {
        handleOpenFolderRecord(existing);
        return;
      }
      openNativeUriForWindows(lastRetryAction.target, lastRetryAction.name || 'package.exe');
      return;
    }
    if (lastRetryAction?.kind === 'file') {
      handlePickFile();
      return;
    }
    if (lastRetryAction?.kind === 'downloads') {
      void handleOpenFolder(true);
      return;
    }
    void handleOpenFolder(false);
  };

  const handleFallbackFiles = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setLoading(true);
    setErrorBanner(null);
    try {
      const { rootName, nodes: parsed } = buildNodesFromFileList(files);
      setRootLabel(rootName);
      setActiveTreeUri(null);
      setActiveTreeCanWrite(true);
      setActiveTreePersisted(false);
      setNativeCrumbs([]);
      setNodes(parsed);
      setCurrentPath('');
      setSelectedPath(null);
      setTextPreview(null);
      setSearchQuery('');
      setPermissionState('granted');
      setView('explorer');
      setStatusNotice(`Folder "${rootName}" siap dikelola (${parsed.length} item).`);

      const pseudoUri = `web-input://${encodeURIComponent(rootName)}`;
      saveWebPersistedFolderRecord({
        uri: pseudoUri,
        name: rootName,
        isDirectory: true,
        isDownloads: isLikelyDownloadsFolder(rootName),
        canRead: true,
        canWrite: true,
        persisted: false,
        accessible: true,
        sizeBytes: 0,
        grantedAtMs: Date.now(),
        source: 'web_file_input',
      });
      const saved = saveSafOnboardingState({
        completed: true,
        skipped: false,
        primaryFolderUri: pseudoUri,
      });
      setOnboarding(saved);
      refreshPermissionRecords();
    } catch (err) {
      showError(
        'IO_ERROR',
        `Gagal membaca berkas lokal: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
      );
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  // --- File Operations (Create Folder, Create File, Rename, Delete, Copy, Move, Paste) ---
  const handleSubmitNewFolder = (rawName: string) => {
    const clean = sanitizeSafEntryName(rawName);
    if (!clean) {
      showError('INVALID_NAME', 'Nama folder tidak boleh kosong atau mengandung karakter / \\.');
      return;
    }

    if (activeTreeUri && fullSafCaps.canCreateFolder) {
      const res = createSafFolderViaBridge(activeTreeUri, clean);
      if (!res.ok) {
        showError(res.errorCode, res.reason || res.message);
        return;
      }
      setInlineDialog(null);
      setStatusNotice(res.message);
      handleRefreshCurrentFolder();
      return;
    }

    const relPath = currentPath ? `${currentPath}/${clean}` : clean;
    if (nodes.some((n) => n.path.toLowerCase() === relPath.toLowerCase())) {
      showError('ALREADY_EXISTS', `Folder "${clean}" sudah ada di lokasi ini.`);
      return;
    }
    setNodes((prev) => [
      ...prev,
      {
        path: relPath,
        parentPath: currentPath,
        name: clean,
        isDirectory: true,
        sizeBytes: 0,
        lastModifiedMs: Date.now(),
        mimeType: 'inode/directory',
        extension: '',
        canRead: true,
        canWrite: true,
      },
    ]);
    setInlineDialog(null);
    setSelectedPath(relPath);
    setErrorBanner(null);
    setStatusNotice(`Folder "${clean}" berhasil dibuat.`);
  };

  const handleSubmitNewFile = (rawName: string) => {
    const clean = sanitizeSafEntryName(rawName);
    if (!clean) {
      showError('INVALID_NAME', 'Nama file tidak boleh kosong atau mengandung karakter / \\.');
      return;
    }
    if (fullSafCaps.canCreateDocument) {
      const ext = getFileExtension(clean);
      const mime = ext === 'json' ? 'application/json' : ext === 'md' ? 'text/markdown' : 'text/plain';
      const launched = createSafDocumentViaBridge(clean, mime);
      setInlineDialog(null);
      if (launched) {
        setStatusNotice('Membuka pemilih penyimpanan Android (ACTION_CREATE_DOCUMENT)...');
      } else {
        showError('PERMISSION_DENIED', 'Tidak dapat membuka dialog penyimpanan dokumen Android.');
      }
      return;
    }

    const relPath = currentPath ? `${currentPath}/${clean}` : clean;
    if (nodes.some((n) => n.path.toLowerCase() === relPath.toLowerCase())) {
      showError('ALREADY_EXISTS', `File "${clean}" sudah ada di lokasi ini.`);
      return;
    }
    const ext = getFileExtension(clean);
    const fileObj = new File([''], clean, { type: 'text/plain;charset=utf-8' });
    setNodes((prev) => [
      ...prev,
      {
        path: relPath,
        parentPath: currentPath,
        name: clean,
        isDirectory: false,
        sizeBytes: 0,
        lastModifiedMs: Date.now(),
        mimeType: 'text/plain',
        extension: ext,
        file: fileObj,
        canRead: true,
        canWrite: true,
      },
    ]);
    setInlineDialog(null);
    setSelectedPath(relPath);
    setErrorBanner(null);
    setStatusNotice(`File "${clean}" berhasil dibuat.`);
  };

  const handleSubmitRename = (target: LocalSafNode, rawName: string) => {
    const clean = sanitizeSafEntryName(rawName);
    if (!clean) {
      showError('INVALID_NAME', 'Nama baru tidak boleh kosong atau mengandung karakter / \\.');
      return;
    }
    if (clean === target.name) {
      setInlineDialog(null);
      return;
    }

    if (target.uri && fullSafCaps.canRename) {
      const res = renameSafDocumentViaBridge(target.uri, clean);
      if (!res.ok) {
        showError(res.errorCode, res.reason || res.message);
        return;
      }
      setInlineDialog(null);
      setStatusNotice(res.message);
      handleRefreshCurrentFolder();
      return;
    }

    const newPath = target.parentPath ? `${target.parentPath}/${clean}` : clean;
    if (nodes.some((n) => n.path !== target.path && n.path.toLowerCase() === newPath.toLowerCase())) {
      showError('ALREADY_EXISTS', `Nama "${clean}" sudah digunakan di folder ini.`);
      return;
    }
    const oldPrefix = `${target.path}/`;
    setNodes((prev) =>
      prev.map((n) => {
        if (n.path === target.path) {
          return {
            ...n,
            path: newPath,
            name: clean,
            extension: n.isDirectory ? '' : getFileExtension(clean),
            lastModifiedMs: Date.now(),
          };
        }
        if (target.isDirectory && n.path.startsWith(oldPrefix)) {
          const suffix = n.path.slice(oldPrefix.length);
          const updatedPath = `${newPath}/${suffix}`;
          const updatedParent = updatedPath.includes('/')
            ? updatedPath.slice(0, updatedPath.lastIndexOf('/'))
            : '';
          return { ...n, path: updatedPath, parentPath: updatedParent };
        }
        return n;
      })
    );
    setSelectedPath(newPath);
    setInlineDialog(null);
    setErrorBanner(null);
    setStatusNotice(`Berhasil diubah namanya menjadi "${clean}".`);
  };

  const handleConfirmDelete = (target: LocalSafNode) => {
    if (target.uri && fullSafCaps.canDelete) {
      const res = deleteSafDocumentViaBridge(target.uri);
      if (!res.ok) {
        showError(res.errorCode, res.reason || res.message);
        setInlineDialog(null);
        return;
      }
      setInlineDialog(null);
      setSelectedPath(null);
      setTextPreview(null);
      setStatusNotice(res.message);
      handleRefreshCurrentFolder();
      return;
    }

    const prefix = `${target.path}/`;
    setNodes((prev) =>
      prev.filter((n) => n.path !== target.path && !(target.isDirectory && n.path.startsWith(prefix)))
    );
    if (selectedPath === target.path || selectedPath?.startsWith(prefix)) {
      setSelectedPath(null);
      setTextPreview(null);
    }
    if (clipboard && (clipboard.path === target.path || clipboard.path.startsWith(prefix))) {
      setClipboard(null);
    }
    setInlineDialog(null);
    setErrorBanner(null);
    setStatusNotice(`"${target.name}" berhasil dihapus.`);
  };

  const handleStageClipboard = (node: LocalSafNode, mode: 'copy' | 'move') => {
    setClipboard({
      mode,
      path: node.path,
      uri: node.uri,
      name: node.name,
      isDirectory: node.isDirectory,
      parentPath: node.parentPath,
      parentUri: node.parentUri || activeTreeUri || undefined,
    });
    setStatusNotice(
      mode === 'copy'
        ? `"${node.name}" disalin ke clipboard. Buka folder tujuan lalu klik Tempel.`
        : `"${node.name}" siap dipindahkan. Buka folder tujuan lalu klik Tempel.`
    );
  };

  const handlePaste = () => {
    if (!clipboard) return;
    setErrorBanner(null);

    if (clipboard.uri && activeTreeUri && fullSafCaps.canCopyMove) {
      if (clipboard.mode === 'copy') {
        const res = copySafDocumentViaBridge(clipboard.uri, activeTreeUri, clipboard.name);
        if (!res.ok) {
          showError(res.errorCode, res.reason || res.message);
          return;
        }
        setStatusNotice(res.message);
        handleRefreshCurrentFolder();
        return;
      }
      const res = moveSafDocumentViaBridge(
        clipboard.uri,
        clipboard.parentUri || '',
        activeTreeUri
      );
      if (!res.ok) {
        showError(res.errorCode, res.reason || res.message);
        return;
      }
      setClipboard(null);
      setStatusNotice(res.message);
      handleRefreshCurrentFolder();
      return;
    }

    const sourceNode = nodes.find((n) => n.path === clipboard.path);
    if (!sourceNode) {
      showError('NOT_FOUND', 'Item sumber di clipboard sudah tidak tersedia.');
      setClipboard(null);
      return;
    }
    if (
      sourceNode.isDirectory &&
      (currentPath === sourceNode.path || currentPath.startsWith(`${sourceNode.path}/`))
    ) {
      showError('IO_ERROR', 'Tidak dapat menempelkan folder ke dalam dirinya sendiri.');
      return;
    }

    const siblingNames = new Set(
      nodes
        .filter((n) => n.parentPath === currentPath)
        .map((n) => n.name.toLowerCase())
    );
    const targetName = inferUniqueName(siblingNames, sourceNode.name);
    const destPath = currentPath ? `${currentPath}/${targetName}` : targetName;
    const oldPrefix = `${sourceNode.path}/`;

    if (clipboard.mode === 'copy') {
      const copies: LocalSafNode[] = [
        {
          ...sourceNode,
          path: destPath,
          parentPath: currentPath,
          name: targetName,
          lastModifiedMs: Date.now(),
        },
      ];
      if (sourceNode.isDirectory) {
        for (const child of nodes) {
          if (child.path.startsWith(oldPrefix)) {
            const suffix = child.path.slice(oldPrefix.length);
            const newChildPath = `${destPath}/${suffix}`;
            const newChildParent = newChildPath.includes('/')
              ? newChildPath.slice(0, newChildPath.lastIndexOf('/'))
              : '';
            copies.push({
              ...child,
              path: newChildPath,
              parentPath: newChildParent,
              lastModifiedMs: Date.now(),
            });
          }
        }
      }
      setNodes((prev) => [...prev, ...copies]);
      setSelectedPath(destPath);
      setStatusNotice(`"${targetName}" berhasil disalin.`);
      return;
    }

    // Move
    setNodes((prev) =>
      prev.map((n) => {
        if (n.path === sourceNode.path) {
          return {
            ...n,
            path: destPath,
            parentPath: currentPath,
            name: targetName,
            lastModifiedMs: Date.now(),
          };
        }
        if (sourceNode.isDirectory && n.path.startsWith(oldPrefix)) {
          const suffix = n.path.slice(oldPrefix.length);
          const newChildPath = `${destPath}/${suffix}`;
          const newChildParent = newChildPath.includes('/')
            ? newChildPath.slice(0, newChildPath.lastIndexOf('/'))
            : '';
          return {
            ...n,
            path: newChildPath,
            parentPath: newChildParent,
          };
        }
        return n;
      })
    );
    setSelectedPath(destPath);
    setClipboard(null);
    setStatusNotice(`"${targetName}" berhasil dipindahkan.`);
  };

  const handleOpenFileNode = async (node: LocalSafNode) => {
    if (node.isDirectory) return;
    setRecentFiles(
      recordRecentFile({
        id: node.uri || node.path,
        name: node.name,
        uri: node.uri,
        path: node.path,
        sizeBytes: node.sizeBytes,
        mimeType: node.mimeType,
        source: node.uri ? 'saf' : 'web',
      })
    );
    if (node.extension === 'apk' && node.file) {
      onInspectApkFile(node.file);
      return;
    }
    if (isWindowsExecutableFileName(node.name)) {
      void handleOpenWindowsPackage(node);
      return;
    }
    if (node.uri && fullSafCaps.canOpenExternal) {
      const opened = openSafDocumentExternalViaBridge(node.uri, node.mimeType);
      if (opened) {
        setStatusNotice(`Membuka "${node.name}" dengan aplikasi sistem Android.`);
        return;
      }
    }
    if (node.uri && TEXT_EXTENSIONS.has(node.extension)) {
      const res = readSafDocumentTextViaBridge(node.uri);
      if (res.ok && res.data !== undefined) {
        setTextPreview({ path: node.path, content: res.data.slice(0, 6000) });
        setStatusNotice(`Menampilkan isi "${node.name}".`);
        return;
      }
      showError(res.errorCode, res.message);
      return;
    }
    if (node.file) {
      if (TEXT_EXTENSIONS.has(node.extension) && node.sizeBytes <= 256 * 1024) {
        const text = await node.file.text();
        setTextPreview({ path: node.path, content: text.slice(0, 6000) });
        setStatusNotice(`Menampilkan pratinjau "${node.name}".`);
      } else {
        triggerSafeBlobDownload(node.file, node.name);
        setStatusNotice(`Menyimpan/membuka salinan "${node.name}".`);
      }
    }
  };

  const breadcrumbs = useMemo(() => {
    if (activeTreeUri && nativeCrumbs.length > 0) {
      return nativeCrumbs.map((c) => ({ label: c.label, path: c.uri, isNative: true }));
    }
    if (!rootLabel) return [];
    const parts = currentPath ? currentPath.split('/') : [];
    const crumbs: Array<{ label: string; path: string; isNative: boolean }> = [
      { label: rootLabel, path: '', isNative: false },
    ];
    let running = '';
    for (const part of parts) {
      running = running ? `${running}/${part}` : part;
      crumbs.push({ label: part, path: running, isNative: false });
    }
    return crumbs;
  }, [activeTreeUri, nativeCrumbs, rootLabel, currentPath]);

  const visibleEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? nodes.filter((n) => {
          const matchesQuery =
            n.name.toLowerCase().includes(q) || n.path.toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (recursiveSearch || activeTreeUri) return true;
          return n.parentPath === currentPath;
        })
      : activeTreeUri
        ? nodes
        : nodes.filter((n) => n.parentPath === currentPath);
    return sortExplorerEntries(filtered, sortField, sortAscending);
  }, [activeTreeUri, nodes, currentPath, searchQuery, recursiveSearch, sortField, sortAscending]);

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
          showError(result.errorCode || 'PERMISSION_DENIED', result.reason || result.message);
          return;
        }
        applyNativeFolderEntries(result.treeLabel || node.name, result.entries, {
          treeUri: result.treeUri || node.uri,
          persisted: result.persisted ?? activeTreePersisted,
          canWrite: result.canWrite ?? node.canWrite ?? activeTreeCanWrite,
          pushCrumb: true,
        });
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
    if (node.uri && TEXT_EXTENSIONS.has(node.extension) && node.sizeBytes <= 128 * 1024) {
      const res = readSafDocumentTextViaBridge(node.uri);
      if (res.ok && res.data !== undefined) {
        setTextPreview({ path: node.path, content: res.data.slice(0, 4000) });
      }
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
      showError(
        'PERMISSION_DENIED',
        `Gagal membaca paket Windows: ${err instanceof Error ? err.message : 'kesalahan tidak dikenal'}.`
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
      showError(
        'IO_ERROR',
        `Gagal menghitung SHA-256: ${err instanceof Error ? err.message : 'stream gagal dibaca'}.`
      );
    } finally {
      setHashingPath(null);
    }
  };

  const goUp = () => {
    if (activeTreeUri && nativeCrumbs.length > 1) {
      const parent = nativeCrumbs[nativeCrumbs.length - 2];
      const result = listSafFolderEntriesViaBridge(parent.uri);
      if (result.ok) {
        applyNativeFolderEntries(parent.label, result.entries, {
          treeUri: parent.uri,
          persisted: result.persisted ?? activeTreePersisted,
          canWrite: result.canWrite ?? activeTreeCanWrite,
          pushCrumb: true,
        });
      } else {
        showError(result.errorCode || 'PERMISSION_DENIED', result.reason || result.message);
      }
      return;
    }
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
  const overallStatus = deriveOverallSafStatus(grantedRecords, onboarding);
  const showFirstLaunch =
    view === 'explorer' && shouldShowSafFirstLaunchScreen(grantedRecords, onboarding, hasLoaded);

  const applyMediaEntries = (label: string, entries: StorageMediaEntry[]) => {
    const mapped: LocalSafNode[] = entries.map((entry) => ({
      path: entry.uri || entry.relativePath || entry.name,
      parentPath: '',
      name: entry.name,
      isDirectory: entry.isDirectory,
      sizeBytes: entry.sizeBytes,
      lastModifiedMs: entry.lastModifiedMs,
      mimeType: entry.mimeType || 'application/octet-stream',
      extension: entry.isDirectory ? '' : getFileExtension(entry.name),
      uri: entry.uri,
      canRead: entry.canRead,
      canWrite: entry.canWrite,
    }));
    setRootLabel(label);
    setActiveTreeUri(null);
    setActiveTreeCanWrite(false);
    setActiveTreePersisted(false);
    setNativeCrumbs([]);
    setNodes(mapped);
    setCurrentPath('');
    setSelectedPath(null);
    setSelectedSet(new Set());
    setTextPreview(null);
    setPermissionState('granted');
  };

  const handleToggleFavorite = (key: string) => {
    setFavorites(toggleFavoritePath(key));
  };

  const handleToggleSelectItem = (pathKey: string) => {
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(pathKey)) next.delete(pathKey);
      else next.add(pathKey);
      return next;
    });
  };

  const handleConfirmBatchDelete = () => {
    if (selectedSet.size === 0) return;
    const targets = nodes.filter((n) => selectedSet.has(n.path));
    const succeededPaths = new Set<string>();
    let firstError: { code?: string; message?: string } | null = null;

    for (const target of targets) {
      if (target.uri && fullSafCaps.canDelete) {
        const res = target.uri.startsWith('content://media/')
          ? deleteMediaUriViaBridge(target.uri)
          : deleteSafDocumentViaBridge(target.uri);
        if (!res.ok) {
          firstError = firstError ?? { code: res.errorCode, message: res.message };
          continue;
        }
      }
      succeededPaths.add(target.path);
    }

    if (succeededPaths.size > 0) {
      setNodes((prev) => prev.filter((n) => !succeededPaths.has(n.path)));
    }

    setSelectedSet(new Set());
    setConfirmBatchDelete(false);
    setMultiSelectMode(false);
    if (firstError) {
      showError(firstError.code, firstError.message);
    } else {
      setStatusNotice(`${succeededPaths.size} item berhasil dihapus.`);
    }
  };

  const handleSelectSidebarSection = (section: ExplorerSidebarSection) => {
    setErrorBanner(null);
    setSidebarSection(section);
    setMultiSelectMode(false);
    setSelectedSet(new Set());
    setConfirmBatchDelete(false);

    if (section === 'permissions') {
      setDeviceBrowserPath(null);
      refreshPermissionRecords();
      setView('permissions');
      return;
    }

    setView('explorer');

    if (section === 'all_files') {
      setAllFilesStatus(getAllFilesAccessStatusViaBridge());
      setDeviceBrowserPath('');
      return;
    }

    if (
      allFilesStatus.granted &&
      (section === 'internal' ||
        section === 'downloads' ||
        section === 'documents' ||
        section === 'pictures' ||
        section === 'videos' ||
        section === 'music')
    ) {
      const map: Record<string, string> = {
        internal: '',
        downloads: 'Download',
        documents: 'Documents',
        pictures: 'Pictures',
        videos: 'Movies',
        music: 'Music',
      };
      setDeviceBrowserPath(map[section] ?? '');
      return;
    }

    setDeviceBrowserPath(null);

    if (section === 'home') {
      setRootLabel(null);
      setActiveTreeUri(null);
      setSelectedPath(null);
      return;
    }

    if (section === 'recent') {
      const mapped: LocalSafNode[] = recentFiles.map((r) => ({
        path: r.path || r.id,
        parentPath: '',
        name: r.name,
        isDirectory: false,
        sizeBytes: r.sizeBytes,
        lastModifiedMs: r.openedAtMs,
        mimeType: r.mimeType,
        extension: getFileExtension(r.name),
        uri: r.uri,
        canRead: true,
        canWrite: false,
      }));
      setRootLabel('Recent');
      setActiveTreeUri(null);
      setActiveTreeCanWrite(false);
      setNativeCrumbs([]);
      setNodes(mapped);
      setCurrentPath('');
      setSelectedPath(null);
      setStatusNotice(`${mapped.length} file terakhir dibuka.`);
      return;
    }

    if (section === 'favorites') {
      const favSet = new Set(favorites);
      const fromRecent: LocalSafNode[] = recentFiles
        .filter((r) => favSet.has(r.uri || r.path))
        .map((r) => ({
          path: r.path || r.id,
          parentPath: '',
          name: r.name,
          isDirectory: false,
          sizeBytes: r.sizeBytes,
          lastModifiedMs: r.openedAtMs,
          mimeType: r.mimeType,
          extension: getFileExtension(r.name),
          uri: r.uri,
          canRead: true,
          canWrite: false,
        }));
      const fromGranted: LocalSafNode[] = grantedRecords
        .filter((g) => favSet.has(g.uri))
        .map((g) => ({
          path: g.uri,
          parentPath: '',
          name: g.name,
          isDirectory: true,
          sizeBytes: 0,
          lastModifiedMs: g.grantedAtMs,
          mimeType: 'vnd.android.document/directory',
          extension: '',
          uri: g.uri,
          canRead: g.canRead,
          canWrite: g.canWrite,
        }));
      setRootLabel('Favorites');
      setActiveTreeUri(null);
      setActiveTreeCanWrite(false);
      setNativeCrumbs([]);
      setNodes([...fromGranted, ...fromRecent]);
      setCurrentPath('');
      setSelectedPath(null);
      setStatusNotice(`${fromGranted.length + fromRecent.length} item favorit.`);
      return;
    }

    if (section === 'downloads') {
      const dlRecord = grantedRecords.find((r) => r.isDownloads && r.accessible);
      if (dlRecord) {
        handleOpenFolderRecord(dlRecord);
        return;
      }
      const res = queryDownloadsViaBridge('', 'date', false);
      if (res.ok && res.data) {
        applyMediaEntries('Downloads (MediaStore)', res.data);
        setStatusNotice(`Menampilkan ${res.data.length} item dari MediaStore Downloads.`);
        return;
      }
      void handleOpenFolder(true);
      return;
    }

    if (section === 'internal') {
      const rootRec = grantedRecords.find(
        (r) => r.accessible && (r.uri.endsWith('primary%3A') || r.uri.endsWith('primary:'))
      );
      if (rootRec) {
        handleOpenFolderRecord(rootRec);
        return;
      }
      void handleOpenFolder(false);
      return;
    }

    if (section === 'documents') {
      const docRec = grantedRecords.find((r) => r.accessible && /documents/i.test(r.name));
      if (docRec) {
        handleOpenFolderRecord(docRec);
        return;
      }
      void handleOpenFolder(false);
      return;
    }

    if (section === 'pictures' || section === 'videos' || section === 'music') {
      const res = queryMediaStoreViaBridge(section, '', 'date', false, 200);
      if (res.ok && res.data) {
        const label =
          section === 'pictures' ? 'Pictures' : section === 'videos' ? 'Movies / Videos' : 'Music / Audio';
        applyMediaEntries(label, res.data);
        setStatusNotice(`Menampilkan ${res.data.length} file dari MediaStore.`);
      } else {
        showError(res.errorCode, res.reason || res.message);
      }
      return;
    }

    if (section === 'app_storage') {
      const res = listAppPrivateStorageViaBridge('files', '', '', 'name', true);
      if (res.ok && res.data) {
        applyMediaEntries('App Storage (filesDir)', res.data);
        setStatusNotice('Menampilkan ruang privat aplikasi NEXORA.');
      } else {
        showError(res.errorCode, res.reason || res.message);
      }
    }
  };

  const handleClearCache = () => {
    const res = clearAppPrivateCacheViaBridge();
    if (res.ok) {
      setStatusNotice(`Cache dibersihkan (${formatBytes(res.data?.freedBytes ?? 0)} dibebaskan).`);
    } else {
      showError(res.errorCode, res.message);
    }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50 dark:bg-[#060d24] text-slate-900 dark:text-slate-100">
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

      {/* Top Action & Navigation Bar */}
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/20 flex flex-wrap items-center gap-1.5 bg-white/80 dark:bg-[#091230]">
        {view === 'explorer' && !showFirstLaunch && (
          <>
            <button
              type="button"
              onClick={goUp}
              disabled={activeTreeUri ? nativeCrumbs.length <= 1 : !currentPath}
              aria-label="Naik satu folder"
              className="h-7 w-7 rounded-lg border border-slate-200 dark:border-blue-400/25 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-500/12 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (activeTreeUri && nativeCrumbs[0]) {
                  const root = nativeCrumbs[0];
                  const res = listSafFolderEntriesViaBridge(root.uri);
                  if (res.ok) {
                    applyNativeFolderEntries(root.label, res.entries, {
                      treeUri: root.uri,
                      persisted: res.persisted ?? activeTreePersisted,
                      canWrite: res.canWrite ?? activeTreeCanWrite,
                      resetCrumbs: true,
                    });
                  }
                } else {
                  setCurrentPath('');
                  setSelectedPath(null);
                  setSearchQuery('');
                }
              }}
              disabled={!hasLoaded}
              aria-label="Kembali ke root folder"
              className="h-7 w-7 rounded-lg border border-slate-200 dark:border-blue-400/25 flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-blue-500/12 disabled:opacity-35 transition-colors cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => void handleOpenFolder(false)}
          className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer"
        >
          <FolderUp className="w-3.5 h-3.5" />
          {hasLoaded ? 'Ganti Folder' : 'Buka Folder'}
        </button>

        <button
          type="button"
          onClick={() => void handleOpenFolder(true)}
          className="h-7 px-2.5 rounded-lg border border-indigo-400/40 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-sky-200 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          Downloads
        </button>

        <button
          type="button"
          onClick={handlePickFile}
          className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Pilih File
        </button>

        <button
          type="button"
          onClick={() => {
            refreshPermissionRecords();
            setView((prev) => (prev === 'permissions' ? 'explorer' : 'permissions'));
          }}
          className={`h-7 px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            view === 'permissions'
              ? 'border-purple-400/60 bg-purple-600/20 text-purple-700 dark:text-purple-200'
              : overallStatus === 'revoked'
                ? 'border-amber-400/50 bg-amber-500/15 text-amber-700 dark:text-amber-300'
                : 'border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 text-slate-700 dark:text-slate-200'
          }`}
        >
          {overallStatus === 'granted' || overallStatus === 'readonly' ? (
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
          ) : overallStatus === 'revoked' ? (
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-sky-400" />
          )}
          Izin Penyimpanan
        </button>

        <div className="ml-auto hidden lg:flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 max-w-[260px] truncate">
          {permissionState === 'granted' ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              <span className="truncate">{statusNotice || 'Izin SAF aktif'}</span>
            </>
          ) : permissionState === 'denied' ? (
            <>
              <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
              <span className="truncate">{statusNotice || 'Izin folder diperlukan'}</span>
            </>
          ) : (
            <span className="truncate">{statusNotice || 'Android SAF · Scoped Storage'}</span>
          )}
        </div>
      </div>

      {/* Persisted SAF Folders Quick Reopen Bar */}
      {grantedRecords.length > 0 && view === 'explorer' && !showFirstLaunch && (
        <div className="px-3.5 py-1.5 border-b border-slate-200 dark:border-blue-400/15 bg-white/50 dark:bg-[#070e28] flex items-center gap-1.5 overflow-x-auto nexora-scrollbar">
          <span className="text-[10.5px] font-semibold text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
            Folder Tersimpan:
          </span>
          {grantedRecords.map((item) => (
            <button
              key={item.uri}
              type="button"
              onClick={() => handleOpenFolderRecord(item)}
              className={`h-6 px-2 rounded-md border text-[10.5px] font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                item.accessible
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/20'
                  : 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20'
              }`}
              title={
                item.accessible
                  ? 'Izin SAF aktif — klik untuk membuka ulang'
                  : 'Izin dicabut — klik untuk memberikan izin ulang'
              }
            >
              {item.isDownloads ? (
                <Download className="w-3 h-3" />
              ) : item.isDirectory ? (
                <Folder className="w-3 h-3" />
              ) : (
                <Box className="w-3 h-3" />
              )}
              <span className="max-w-[140px] truncate">{item.name}</span>
            </button>
          ))}
        </div>
      )}

      {/* Single Actionable Recovery Banner (no repeating dialogs) */}
      {errorBanner && (
        <div
          role="alert"
          className="mx-3.5 mt-2.5 p-3 rounded-xl border border-amber-400/40 dark:border-amber-400/35 bg-amber-50 dark:bg-amber-950/35 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs text-amber-900 dark:text-amber-100"
        >
          <div className="space-y-0.5 min-w-0">
            <div className="font-semibold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0" />
              {errorBanner.title}
            </div>
            <p className="text-[11px] opacity-90 leading-relaxed">{errorBanner.description}</p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleRetryLastAction}
              className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              {errorBanner.actionLabel || 'Coba Lagi'}
            </button>
            <button
              type="button"
              onClick={() => setView('permissions')}
              className="h-7 px-2.5 rounded-lg border border-amber-400/40 hover:bg-amber-500/15 font-medium whitespace-nowrap cursor-pointer"
            >
              Izin Penyimpanan
            </button>
            <button
              type="button"
              onClick={() => setErrorBanner(null)}
              aria-label="Tutup pesan"
              className="h-7 w-7 rounded-lg border border-amber-400/30 hover:bg-amber-500/15 inline-flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Body Layout: Desktop Sidebar + Main Area */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
      <StorageLocationsSidebar
        activeSection={view === 'permissions' ? 'permissions' : sidebarSection}
        usage={storageReport.usage}
        favoritesCount={favorites.length}
        recentCount={recentFiles.length}
        overallStatusLabel={
          overallStatus === 'granted'
            ? 'SAF aktif (baca & tulis)'
            : overallStatus === 'readonly'
              ? 'SAF aktif (hanya baca)'
              : overallStatus === 'revoked'
                ? 'Perlu Reauthorize'
                : 'Belum ada folder SAF'
        }
        hasRevoked={overallStatus === 'revoked'}
        allFilesGranted={allFilesStatus.granted}
        onSelectSection={handleSelectSidebarSection}
      />

      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
      {/* Main Content Switch: Permission Manager | First-Launch Screen | Locations Home | File Explorer */}
      {view === 'permissions' ? (
        <SafPermissionManagerPanel
          records={grantedRecords}
          onboarding={onboarding}
          isNativeAndroid={fullSafCaps.hasNativeBridge}
          mediaStatus={mediaStatus}
          onRequestMediaPermission={() => {
            const ok = requestMediaPermissionViaBridge();
            setStatusNotice(
              ok
                ? 'Meminta izin MediaStore (Gambar, Video, Audio)...'
                : 'Permintaan izin MediaStore tidak tersedia pada perangkat ini.'
            );
          }}
          onBack={() => {
            setView('explorer');
            setSidebarSection(hasLoaded ? 'internal' : 'home');
          }}
          onGrantAccess={() => void handleOpenFolder(true)}
          onPickDownloads={() => void handleOpenFolder(true)}
          onChangeFolder={() => void handleOpenFolder(false)}
          onOpenFolderRecord={(rec) => {
            setSidebarSection(rec.isDownloads ? 'downloads' : 'internal');
            handleOpenFolderRecord(rec);
          }}
          onRevokeOne={(uri) => {
            revokeSafPermission(uri);
            if (activeTreeUri === uri) {
              setRootLabel(null);
              setActiveTreeUri(null);
              setNodes([]);
              setNativeCrumbs([]);
              setPermissionState('idle');
            }
            refreshPermissionRecords();
            setStatusNotice('Izin folder dicabut.');
          }}
          onResetAll={() => {
            resetAllSafPermissions();
            setRootLabel(null);
            setActiveTreeUri(null);
            setNodes([]);
            setNativeCrumbs([]);
            setSelectedPath(null);
            setPermissionState('idle');
            refreshPermissionRecords();
            setStatusNotice('Seluruh izin penyimpanan telah direset.');
          }}
          onRefresh={() => {
            refreshPermissionRecords();
            setStatusNotice('Status izin penyimpanan diperbarui.');
          }}
        />
      ) : deviceBrowserPath !== null ? (
        <AllFilesBrowserView
          initialPath={deviceBrowserPath}
          onBack={() => {
            setDeviceBrowserPath(null);
            setSidebarSection('home');
          }}
          onStatusChange={setAllFilesStatus}
        />
      ) : showFirstLaunch ? (
        <SafFirstLaunchPermissionView
          hasRevokedRecord={grantedRecords.some((r) => !r.accessible)}
          isNativeAndroid={fullSafCaps.hasNativeBridge}
          onPickFolder={() => void handleOpenFolder(false)}
          onGrantAccess={() => void handleOpenFolder(true)}
          onSkip={handleSkipOnboarding}
          onOpenPermissionManager={() => setView('permissions')}
        />
      ) : !hasLoaded ? (
        <StorageLocationsHomePanel
          report={storageReport}
          grantedFolders={grantedRecords}
          recentFiles={recentFiles}
          favorites={favorites}
          isNativeAndroid={fullSafCaps.hasNativeBridge}
          allFilesGranted={allFilesStatus.granted}
          onOpenAllFiles={() => {
            setAllFilesStatus(getAllFilesAccessStatusViaBridge());
            setSidebarSection('all_files');
            setDeviceBrowserPath('');
          }}
          onOpenAllFilesSettings={() => {
            const opened = openAllFilesAccessSettingsViaBridge();
            setStatusNotice(
              opened
                ? 'Membuka Pengaturan Android → Akses semua file. Aktifkan NEXORA lalu kembali.'
                : 'Buka di APK Android untuk mengakses Pengaturan Akses semua file.'
            );
          }}
          onOpenLocation={(locId) => {
            if (
              locId === 'internal' ||
              locId === 'downloads' ||
              locId === 'documents' ||
              locId === 'pictures' ||
              locId === 'movies' ||
              locId === 'music' ||
              locId === 'dcim' ||
              locId === 'app_storage' ||
              locId === 'recent' ||
              locId === 'favorites'
            ) {
              const mapped: ExplorerSidebarSection =
                locId === 'movies' ? 'videos' : locId === 'dcim' ? 'pictures' : locId;
              handleSelectSidebarSection(mapped);
            } else {
              void handleOpenFolder(false);
            }
          }}
          onOpenGrantedFolder={(folder) => {
            setSidebarSection(folder.isDownloads ? 'downloads' : 'internal');
            handleOpenFolderRecord(folder);
          }}
          onPickFolder={() => void handleOpenFolder(false)}
          onPickDownloads={() => void handleOpenFolder(true)}
          onClearAppCache={handleClearCache}
          onOpenPermissions={() => {
            refreshPermissionRecords();
            setView('permissions');
          }}
        />
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* File Operations Toolbar */}
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/15 bg-white/60 dark:bg-[#081029] flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setInlineDialog({ kind: 'new_folder', value: 'Folder Baru' })}
              disabled={!activeTreeCanWrite && Boolean(activeTreeUri)}
              className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 disabled:opacity-40 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-blue-500" />
              Folder Baru
            </button>
            <button
              type="button"
              onClick={() => setInlineDialog({ kind: 'new_file', value: 'catatan.txt' })}
              className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <FilePlus className="w-3.5 h-3.5 text-indigo-400" />
              File Baru
            </button>
            {selectedNode && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setInlineDialog({ kind: 'rename', target: selectedNode, value: selectedNode.name })
                  }
                  className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5 text-sky-400" />
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => handleStageClipboard(selectedNode, 'copy')}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5 text-emerald-400" />
                  Salin
                </button>
                <button
                  type="button"
                  onClick={() => handleStageClipboard(selectedNode, 'move')}
                  className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Scissors className="w-3.5 h-3.5 text-purple-400" />
                  Pindah
                </button>
                <button
                  type="button"
                  onClick={() => setInlineDialog({ kind: 'delete', target: selectedNode })}
                  className="h-7 px-2.5 rounded-lg border border-rose-400/35 text-rose-600 dark:text-rose-300 hover:bg-rose-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              </>
            )}
            {clipboard && (
              <button
                type="button"
                onClick={handlePaste}
                className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                Tempel ({clipboard.mode === 'copy' ? 'Salin' : 'Pindah'}: {clipboard.name})
              </button>
            )}
            <div className="ml-auto flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setMultiSelectMode((prev) => !prev);
                  setSelectedSet(new Set());
                  setConfirmBatchDelete(false);
                }}
                aria-pressed={multiSelectMode}
                className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                  multiSelectMode
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-700 dark:text-sky-200'
                    : 'border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12'
                }`}
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Multi Select
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List View"
                aria-pressed={viewMode === 'list'}
                className={`h-7 w-7 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'list'
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-700 dark:text-sky-200'
                    : 'border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="File Grid View"
                aria-pressed={viewMode === 'grid'}
                className={`h-7 w-7 rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                  viewMode === 'grid'
                    ? 'border-indigo-500/60 bg-indigo-500/20 text-indigo-700 dark:text-sky-200'
                    : 'border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={handleRefreshCurrentFolder}
                aria-label="Muat ulang folder"
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                Refresh
              </button>
            </div>
          </div>

          {/* Multi-Select Batch Action Bar */}
          {multiSelectMode && (
            <div className="px-3.5 py-1.5 border-b border-indigo-400/25 bg-indigo-500/10 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="font-semibold text-indigo-800 dark:text-sky-200">
                {selectedSet.size} dipilih
              </span>
              <button
                type="button"
                onClick={() => setSelectedSet(new Set(visibleEntries.map((e) => e.path)))}
                className="px-2 py-0.5 rounded border border-indigo-400/40 hover:bg-indigo-500/15 cursor-pointer"
              >
                Pilih Semua
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedSet(new Set());
                  setConfirmBatchDelete(false);
                }}
                className="px-2 py-0.5 rounded border border-slate-300 dark:border-blue-400/30 hover:bg-slate-200/50 dark:hover:bg-blue-500/15 cursor-pointer"
              >
                Batal Pilih
              </button>
              {selectedSet.size > 0 && !confirmBatchDelete && (
                <button
                  type="button"
                  onClick={() => setConfirmBatchDelete(true)}
                  className="ml-auto h-6 px-2.5 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  Hapus Terpilih ({selectedSet.size})
                </button>
              )}
              {confirmBatchDelete && (
                <div className="ml-auto flex items-center gap-1.5">
                  <span className="text-rose-700 dark:text-rose-300 font-medium">
                    Hapus {selectedSet.size} item?
                  </span>
                  <button
                    type="button"
                    onClick={handleConfirmBatchDelete}
                    className="h-6 px-2 rounded bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                  >
                    Ya
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmBatchDelete(false)}
                    className="h-6 px-2 rounded border border-slate-300 dark:border-blue-400/30 cursor-pointer"
                  >
                    Tidak
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Inline Dialog for Create Folder / Create File / Rename / Delete */}
          {inlineDialog && (
            <div className="px-3.5 py-2.5 border-b border-indigo-400/30 bg-indigo-50 dark:bg-indigo-950/40 flex flex-wrap items-center gap-2 text-xs">
              {inlineDialog.kind === 'delete' ? (
                <>
                  <span className="font-medium text-rose-700 dark:text-rose-200">
                    Hapus "{inlineDialog.target.name}" secara permanen?
                  </span>
                  <div className="flex items-center gap-1.5 ml-auto">
                    <button
                      type="button"
                      onClick={() => handleConfirmDelete(inlineDialog.target)}
                      className="h-7 px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
                    >
                      Ya, Hapus
                    </button>
                    <button
                      type="button"
                      onClick={() => setInlineDialog(null)}
                      className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 font-medium cursor-pointer"
                    >
                      Batal
                    </button>
                  </div>
                </>
              ) : (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (inlineDialog.kind === 'new_folder') handleSubmitNewFolder(inlineDialog.value);
                    else if (inlineDialog.kind === 'new_file') handleSubmitNewFile(inlineDialog.value);
                    else if (inlineDialog.kind === 'rename')
                      handleSubmitRename(inlineDialog.target, inlineDialog.value);
                  }}
                  className="flex flex-wrap items-center gap-2 w-full"
                >
                  <label className="font-semibold text-indigo-800 dark:text-sky-200 whitespace-nowrap">
                    {inlineDialog.kind === 'new_folder'
                      ? 'Nama Folder Baru:'
                      : inlineDialog.kind === 'new_file'
                        ? 'Nama File Baru:'
                        : `Rename "${inlineDialog.target.name}":`}
                  </label>
                  <input
                    type="text"
                    autoFocus
                    value={inlineDialog.value}
                    onChange={(e) => setInlineDialog({ ...inlineDialog, value: e.target.value })}
                    className="flex-1 min-w-[160px] h-7 px-2.5 rounded-lg bg-white dark:bg-[#060d24] border border-indigo-400/40 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <button
                    type="submit"
                    className="h-7 px-3 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 text-white font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                    Simpan
                  </button>
                  <button
                    type="button"
                    onClick={() => setInlineDialog(null)}
                    className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 font-medium cursor-pointer"
                  >
                    Batal
                  </button>
                </form>
              )}
            </div>
          )}

          {/* Breadcrumbs + Search + Sort */}
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/15 space-y-2 bg-white/40 dark:bg-[#060d24]">
            <div className="flex items-center gap-1 overflow-x-auto text-xs nexora-scrollbar">
              {breadcrumbs.map((crumb, idx) => (
                <div key={crumb.path || 'root'} className="flex items-center gap-1 shrink-0">
                  {idx > 0 && <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
                  <button
                    type="button"
                    onClick={() => {
                      if (crumb.isNative && nativeSafCaps.canListPersisted) {
                        const res = listSafFolderEntriesViaBridge(crumb.path);
                        if (res.ok) {
                          applyNativeFolderEntries(crumb.label, res.entries, {
                            treeUri: crumb.path,
                            persisted: res.persisted ?? activeTreePersisted,
                            canWrite: res.canWrite ?? activeTreeCanWrite,
                            pushCrumb: true,
                          });
                        } else {
                          showError(res.errorCode || 'PERMISSION_DENIED', res.reason || res.message);
                        }
                        return;
                      }
                      setCurrentPath(crumb.path);
                      setSelectedPath(null);
                      setTextPreview(null);
                    }}
                    className={`px-1.5 py-0.5 rounded hover:bg-blue-500/12 whitespace-nowrap cursor-pointer ${
                      idx === breadcrumbs.length - 1
                        ? 'font-semibold text-slate-900 dark:text-white'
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
                  className="w-full h-7 pl-8 pr-2.5 rounded-lg bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/25 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer whitespace-nowrap">
                <input
                  type="checkbox"
                  checked={recursiveSearch}
                  onChange={(e) => setRecursiveSearch(e.target.checked)}
                  className="rounded border-slate-300 dark:border-blue-400/40"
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
                      className={`h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer ${
                        active
                          ? 'border-indigo-500/60 bg-indigo-500/15 text-indigo-700 dark:text-sky-200'
                          : 'border-slate-200 dark:border-blue-400/20 text-slate-600 dark:text-slate-300 hover:bg-blue-500/10'
                      }`}
                    >
                      {opt.label}
                      {active && <ArrowUpDown className="w-3 h-3 opacity-80" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Listing + File Information Sidebar */}
          <div className="flex-1 min-h-0 flex flex-col md:flex-row">
            <div className="flex-1 min-w-0 overflow-y-auto nexora-scrollbar divide-y divide-slate-200/70 dark:divide-blue-400/10">
              {loading ? (
                <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                  Membaca isi direktori melalui DocumentFile...
                </div>
              ) : visibleEntries.length === 0 ? (
                <div className="p-8 text-center space-y-2">
                  <FolderOpen className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto" />
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {searchQuery.trim()
                      ? 'Tidak ada berkas cocok dengan pencarian.'
                      : 'Folder ini kosong.'}
                  </div>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5">
                  {visibleEntries.map((entry) => {
                    const isApk = !entry.isDirectory && entry.extension === 'apk';
                    const isWinPkg = !entry.isDirectory && isWindowsExecutableFileName(entry.name);
                    const isSelected = selectedPath === entry.path;
                    const isChecked = selectedSet.has(entry.path);
                    const favKey = entry.uri || entry.path;
                    const isFav = isFavoritePath(favKey, favorites);
                    return (
                      <div
                        key={entry.path}
                        className={`relative p-2.5 rounded-xl border text-xs flex flex-col gap-2 transition-colors ${
                          isSelected || isChecked
                            ? 'border-indigo-500/60 bg-indigo-600/15'
                            : 'border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] hover:border-blue-400/45'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-1">
                          {multiSelectMode ? (
                            <button
                              type="button"
                              onClick={() => handleToggleSelectItem(entry.path)}
                              aria-label={`Pilih ${entry.name}`}
                              className="text-indigo-500 cursor-pointer"
                            >
                              {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                            </button>
                          ) : (
                            <span />
                          )}
                          <button
                            type="button"
                            onClick={() => handleToggleFavorite(favKey)}
                            aria-label={isFav ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                            className={`cursor-pointer ${isFav ? 'text-amber-400' : 'text-slate-400 hover:text-amber-400'}`}
                          >
                            <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                          </button>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            multiSelectMode
                              ? handleToggleSelectItem(entry.path)
                              : void handleSelectEntry(entry)
                          }
                          onDoubleClick={() => {
                            if (!entry.isDirectory && !multiSelectMode) void handleOpenFileNode(entry);
                          }}
                          className="flex flex-col items-center text-center gap-1.5 cursor-pointer"
                        >
                          {entry.isDirectory ? (
                            <Folder className="w-8 h-8 text-sky-500" />
                          ) : isApk ? (
                            <Package className="w-8 h-8 text-emerald-500" />
                          ) : isWinPkg ? (
                            <Box className="w-8 h-8 text-indigo-400" />
                          ) : (
                            <FileCode2 className="w-8 h-8 text-slate-400" />
                          )}
                          <span className="font-medium text-[11.5px] text-slate-900 dark:text-slate-100 line-clamp-2 break-words w-full">
                            {entry.name}
                          </span>
                          <span className="text-[10px] font-mono tabular-nums text-slate-500">
                            {entry.isDirectory ? 'Folder' : formatBytes(entry.sizeBytes)}
                          </span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              ) : (
                visibleEntries.map((entry) => {
                  const isApk = !entry.isDirectory && entry.extension === 'apk';
                  const isWinPkg = !entry.isDirectory && isWindowsExecutableFileName(entry.name);
                  const isScript = entry.extension === 'bat' || entry.extension === 'cmd';
                  const isSelected = selectedPath === entry.path;
                  const isChecked = selectedSet.has(entry.path);
                  const favKey = entry.uri || entry.path;
                  const isFav = isFavoritePath(favKey, favorites);
                  const cachedWin = winCache[entry.path];
                  return (
                    <div
                      key={entry.path}
                      className={`relative px-3.5 py-2 flex items-center gap-2.5 text-xs transition-colors ${
                        isSelected || isChecked
                          ? 'bg-indigo-600/15 dark:bg-indigo-500/20'
                          : 'hover:bg-slate-100 dark:hover:bg-[#0c163a]/70'
                      }`}
                    >
                      {multiSelectMode && (
                        <button
                          type="button"
                          onClick={() => handleToggleSelectItem(entry.path)}
                          aria-label={`Pilih ${entry.name}`}
                          className="text-indigo-500 shrink-0 cursor-pointer"
                        >
                          {isChecked ? <CheckSquare className="w-4 h-4" /> : <Square className="w-4 h-4" />}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(favKey)}
                        aria-label={isFav ? 'Hapus dari favorit' : 'Tambah ke favorit'}
                        className={`shrink-0 cursor-pointer ${isFav ? 'text-amber-400' : 'text-slate-400/60 hover:text-amber-400'}`}
                      >
                        <Star className={`w-3.5 h-3.5 ${isFav ? 'fill-amber-400' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          multiSelectMode
                            ? handleToggleSelectItem(entry.path)
                            : void handleSelectEntry(entry)
                        }
                        onDoubleClick={() => {
                          if (entry.isDirectory || multiSelectMode) return;
                          void handleOpenFileNode(entry);
                        }}
                        className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        {entry.isDirectory ? (
                          <Folder className="w-4 h-4 text-sky-500 shrink-0" />
                        ) : isApk ? (
                          <Package className="w-4 h-4 text-emerald-500 shrink-0" />
                        ) : isWinPkg ? (
                          isScript ? (
                            <Terminal className="w-4 h-4 text-amber-500 shrink-0" />
                          ) : (
                            <Box className="w-4 h-4 text-indigo-400 shrink-0" />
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
                      <span className="hidden lg:inline text-[11px] font-mono tabular-nums text-slate-500 whitespace-nowrap w-24 text-right">
                        {entry.lastModifiedMs > 0
                          ? new Date(entry.lastModifiedMs).toLocaleDateString('id-ID')
                          : '–'}
                      </span>

                      {isApk && entry.file && (
                        <button
                          type="button"
                          onClick={() => onInspectApkFile(entry.file!)}
                          className="h-6 px-2 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                        >
                          Inspeksi APK
                        </button>
                      )}

                      {isWinPkg && (entry.file || entry.uri) && (
                        <div className="flex items-center gap-1 shrink-0 relative">
                          <button
                            type="button"
                            onClick={() => void handleOpenWindowsPackage(entry)}
                            className="h-6 px-2.5 rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap transition-colors cursor-pointer"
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
                            className="h-6 w-6 rounded-md border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/12 inline-flex items-center justify-center text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <MoreHorizontal className="w-3.5 h-3.5" />
                          </button>

                          {openWithPath === entry.path && (
                            <div className="absolute right-0 top-7 z-30 w-56 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/30 shadow-2xl p-1 text-[11.5px] space-y-0.5">
                              <button
                                type="button"
                                onClick={() => void handleOpenWindowsPackage(entry, 'install')}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer"
                              >
                                <Box className="w-3.5 h-3.5 text-sky-500" />
                                Install dengan Wine Runtime
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleOpenWindowsPackage(entry, 'run')}
                                className="w-full px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer"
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
                                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer"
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
                                  className="w-full px-2.5 py-1.5 rounded-lg hover:bg-sky-500/15 text-left flex items-center gap-2 text-slate-800 dark:text-slate-100 cursor-pointer"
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

            {/* File Information Sidebar */}
            <aside className="w-full md:w-72 shrink-0 border-t md:border-t-0 md:border-l border-slate-200 dark:border-blue-400/20 bg-white/70 dark:bg-[#081029] p-3.5 overflow-y-auto nexora-scrollbar max-h-60 md:max-h-none">
              <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-sky-300/80 mb-2">
                Informasi File
              </h4>
              {selectedNode ? (
                <div className="space-y-3 text-xs">
                  <div className="font-semibold text-slate-900 dark:text-white break-words">
                    {selectedNode.name}
                  </div>
                  <dl className="space-y-1.5 text-[11px]">
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">URI / Path</dt>
                      <dd
                        className="font-mono text-slate-800 dark:text-slate-200 truncate text-right max-w-[165px]"
                        title={selectedNode.uri || selectedNode.path}
                      >
                        {selectedNode.uri || selectedNode.path}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Ukuran</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {selectedNode.isDirectory
                          ? 'Folder'
                          : `${formatBytes(selectedNode.sizeBytes)} (${selectedNode.sizeBytes.toLocaleString('id-ID')} B)`}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">MIME</dt>
                      <dd className="font-mono text-slate-800 dark:text-slate-200 truncate text-right">
                        {selectedNode.mimeType}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Izin</dt>
                      <dd className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {selectedNode.canRead === false ? 'Ditolak' : 'Baca'}
                        {selectedNode.canWrite ? ' & Tulis' : ''}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Akses</dt>
                      <dd className="text-slate-800 dark:text-slate-200">
                        {activeTreePersisted ? 'Permanen (SAF)' : 'Sesi Aktif'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-slate-500 dark:text-slate-400">Diubah</dt>
                      <dd className="font-mono tabular-nums text-slate-800 dark:text-slate-200">
                        {selectedNode.lastModifiedMs > 0
                          ? new Date(selectedNode.lastModifiedMs).toLocaleString('id-ID')
                          : '–'}
                      </dd>
                    </div>
                  </dl>

                  {!selectedNode.isDirectory && (
                    <button
                      type="button"
                      onClick={() => void handleOpenFileNode(selectedNode)}
                      className="w-full h-8 px-3 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Buka File
                    </button>
                  )}

                  {(selectedNode.file || (selectedNode.uri && isWindowsExecutableFileName(selectedNode.name))) && (
                    <div className="space-y-2 pt-1">
                      {selectedNode.file && (
                        <>
                          <button
                            type="button"
                            onClick={() => void handleComputeSha(selectedNode)}
                            disabled={hashingPath === selectedNode.path}
                            className="w-full h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                          >
                            {hashingPath === selectedNode.path
                              ? 'Menghitung SHA-256...'
                              : shaCache[selectedNode.path]
                                ? 'Hitung Ulang SHA-256'
                                : 'Hitung SHA-256'}
                          </button>

                          {shaCache[selectedNode.path] && (
                            <div className="p-2 rounded-lg bg-slate-100 dark:bg-[#060d24] border border-slate-200 dark:border-blue-400/20 font-mono text-[10px] break-all text-slate-700 dark:text-slate-300">
                              {shaCache[selectedNode.path]}
                            </div>
                          )}

                          {selectedNode.extension === 'apk' && (
                            <button
                              type="button"
                              onClick={() => onInspectApkFile(selectedNode.file!)}
                              className="w-full h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                            >
                              <Package className="w-3.5 h-3.5" />
                              Inspeksi di APK Manager
                            </button>
                          )}
                        </>
                      )}

                      {(isWindowsExecutableFileName(selectedNode.name) ||
                        (selectedNode.extension === 'zip' && Boolean(selectedNode.uri))) && (
                        <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-blue-400/15">
                          <button
                            type="button"
                            onClick={() => void handleOpenWindowsPackage(selectedNode)}
                            className="w-full h-8 px-3 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                          >
                            <Box className="w-3.5 h-3.5" />
                            {selectedNode.extension === 'exe'
                              ? 'Jalankan .EXE (Wine)'
                              : selectedNode.extension === 'zip'
                                ? 'Ekstrak & Install (Wine)'
                                : 'Install / Run (Wine)'}
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {textPreview && textPreview.path === selectedNode.path && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold text-slate-500 uppercase">
                        Pratinjau Teks
                      </div>
                      <pre className="p-2 rounded-lg bg-slate-100 dark:bg-[#060d24] border border-slate-200 dark:border-blue-400/20 text-[10px] font-mono leading-4 overflow-x-auto max-h-40 whitespace-pre-wrap break-words text-slate-700 dark:text-slate-300">
                        {textPreview.content}
                      </pre>
                    </div>
                  )}
                </div>
              ) : (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Pilih file untuk melihat informasi lengkap, status izin SAF, hash SHA-256,
                  operasi salin/pindah/rename/hapus, atau inspeksi APK/EXE.
                </p>
              )}
            </aside>
          </div>
        </div>
      )}
      </div>
      </div>

      <WindowsInstallerModal
        inspection={winInspection}
        initialMode={winModalMode}
        onClose={() => {
          setWinInspection(null);
          setStagingNotice(null);
        }}
        onOpenRuntimeManager={onOpenRuntimeManager}
        onPickFile={handlePickFile}
        onOpenFolder={() => void handleOpenFolder(false)}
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
