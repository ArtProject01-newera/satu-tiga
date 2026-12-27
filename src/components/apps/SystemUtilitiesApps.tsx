import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import {
  Box,
  Code2,
  Cpu,
  Download,
  FilePlus,
  FileText,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Monitor,
  Music,
  Package,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  Trash2,
  Upload,
} from 'lucide-react';
import { ANDROID_INTENT_APPS, BUILT_IN_START_APPS } from '../../data/desktopApps';
import type { AppId, DesktopSettings } from '../../data/types';
import { getNativeAndroidStorageSummary } from '../../utils/applicationLaunchManager';
import {
  formatShortDate,
  formatSize,
  type RecycledEntry,
  type VirtualFolder,
  type WorkspaceFile,
} from '../../utils/appStorage';
import {
  formatBytesHuman,
  probeBrowserMemoryGb,
  probeBrowserStorage,
  type BrowserStorageEstimate,
} from '../../utils/gpuManager';
import { triggerSafeBlobDownload } from '../../utils/launcherExport';
import {
  decodeDataUrlHeadBytes,
  getWindowsExtension,
  inspectWindowsPackageBytes,
  isWindowsExecutableFileName,
  type WindowsPackageInspection,
} from '../../utils/windowsInstaller';
import { AppIcon } from '../AppIcon';
import { SafExplorerTab } from './SafExplorerTab';
import { WindowsInstallerModal } from './WindowsInstallerModal';

const FileManagerApp = lazy(() =>
  import('./FileManagerApp').then((m) => ({ default: m.FileManagerApp }))
);
const ExportLauncherPanel = lazy(() =>
  import('./ExportLauncherPanel').then((m) => ({ default: m.ExportLauncherPanel }))
);

const FOLDERS: Array<{ id: VirtualFolder; icon: typeof Folder }> = [
  { id: 'Documents', icon: FileText },
  { id: 'Downloads', icon: Download },
  { id: 'Pictures', icon: ImageIcon },
  { id: 'Music', icon: Music },
  { id: 'Videos', icon: Film },
];

export function WorkspaceFileManagerApp({
  files,
  initialFolder = 'Documents',
  initialSourcePath,
  exportStatus,
  onAddFile,
  onDeleteFile,
  onExportZip,
  onInspectApkFile,
  onOpenRuntimeManager,
}: {
  files: WorkspaceFile[];
  initialFolder?: string;
  initialSourcePath?: string;
  exportStatus: string | null;
  onAddFile: (file: WorkspaceFile) => void;
  onDeleteFile: (file: WorkspaceFile) => void;
  onExportZip: () => void;
  onInspectApkFile: (file: File) => void;
  onOpenRuntimeManager?: () => void;
}) {
  const validInit: VirtualFolder =
    initialFolder === 'Downloads' ||
    initialFolder === 'Pictures' ||
    initialFolder === 'Music' ||
    initialFolder === 'Videos'
      ? initialFolder
      : 'Documents';
  const [folder, setFolder] = useState<VirtualFolder | 'Source' | 'SAF' | 'Permissions' | 'Export'>(
    initialSourcePath
      ? 'Source'
      : initialFolder === 'SAF'
        ? 'SAF'
        : initialFolder === 'Permissions'
          ? 'Permissions'
          : initialFolder === 'Export'
            ? 'Export'
            : validInit
  );
  const [search, setSearch] = useState('');
  const [previewFile, setPreviewFile] = useState<WorkspaceFile | null>(null);
  const [winInspection, setWinInspection] = useState<WindowsPackageInspection | null>(null);

  const handleOpenWorkspaceWindowsFile = (f: WorkspaceFile) => {
    const bytes = f.dataUrl ? decodeDataUrlHeadBytes(f.dataUrl) : new Uint8Array(0);
    const info = inspectWindowsPackageBytes(
      f.name,
      f.sizeBytes,
      bytes,
      `${f.folder}/${f.name}`
    );
    setWinInspection({ ...info, workspaceDataUrl: f.dataUrl });
  };

  const visibleFiles = useMemo(() => {
    if (folder === 'Source' || folder === 'Export') return [];
    const q = search.trim().toLowerCase();
    return files.filter(
      (f) => f.folder === folder && (!q || f.name.toLowerCase().includes(q))
    );
  }, [files, folder, search]);

  const handleNewTextFile = () => {
    if (folder === 'Source' || folder === 'SAF' || folder === 'Permissions' || folder === 'Export') return;
    const item: WorkspaceFile = {
      id: `file-${Date.now()}`,
      name: `Dokumen ${new Date().toLocaleTimeString('id-ID', { hour12: false }).replaceAll(':', '')}.txt`,
      folder,
      type: 'text',
      sizeBytes: 0,
      content: '',
      createdAt: new Date().toISOString(),
    };
    onAddFile(item);
    setPreviewFile(item);
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked || folder === 'Source' || folder === 'SAF' || folder === 'Permissions' || folder === 'Export') return;
    const reader = new FileReader();
    reader.onload = () => {
      const isImg = picked.type.startsWith('image/');
      const isAudio = picked.type.startsWith('audio/');
      onAddFile({
        id: `file-${Date.now()}`,
        name: picked.name,
        folder,
        type: isImg ? 'image' : isAudio ? 'audio' : 'file',
        sizeBytes: picked.size,
        dataUrl: typeof reader.result === 'string' ? reader.result : undefined,
        createdAt: new Date().toISOString(),
      });
    };
    reader.readAsDataURL(picked);
    e.target.value = '';
  };

  const handleDownload = (f: WorkspaceFile) => {
    if (f.dataUrl) {
      const a = document.createElement('a');
      a.href = f.dataUrl;
      a.download = f.name;
      a.rel = 'noopener';
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const blob = new Blob([f.content ?? ''], { type: 'text/plain;charset=utf-8' });
    triggerSafeBlobDownload(blob, f.name);
  };

  return (
    <div className="h-full flex flex-col sm:flex-row bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100">
      <aside className="sm:w-48 shrink-0 border-b sm:border-b-0 sm:border-r border-slate-200 dark:border-blue-400/20 p-2.5 flex sm:flex-col gap-1 overflow-x-auto bg-white/70 dark:bg-[#060d24]">
        {FOLDERS.map(({ id, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setFolder(id);
              setPreviewFile(null);
            }}
            className={`px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
              folder === id
                ? 'nexora-accent-btn text-white'
                : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/12'
            }`}
          >
            <Icon className="w-4 h-4 shrink-0" />
            {id}
          </button>
        ))}
        <div className="hidden sm:block my-1.5 border-t border-slate-200 dark:border-blue-400/20" />
        <button
          type="button"
          onClick={() => {
            setFolder('SAF');
            setPreviewFile(null);
          }}
          className={`px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
            folder === 'SAF'
              ? 'nexora-accent-btn text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/12'
          }`}
        >
          <FolderOpen className="w-4 h-4 shrink-0" />
          Android SAF
        </button>
        <button
          type="button"
          onClick={() => {
            setFolder('Permissions');
            setPreviewFile(null);
          }}
          className={`px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
            folder === 'Permissions'
              ? 'nexora-accent-btn text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/12'
          }`}
        >
          <ShieldCheck className="w-4 h-4 shrink-0" />
          Izin Penyimpanan
        </button>
        <button
          type="button"
          onClick={() => {
            setFolder('Source');
            setPreviewFile(null);
          }}
          className={`px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
            folder === 'Source'
              ? 'nexora-accent-btn text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/12'
          }`}
        >
          <Code2 className="w-4 h-4 shrink-0" />
          Android Source
        </button>
        <button
          type="button"
          onClick={() => {
            setFolder('Export');
            setPreviewFile(null);
          }}
          className={`px-3 py-2 rounded-xl flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors ${
            folder === 'Export'
              ? 'nexora-accent-btn text-white'
              : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/12'
          }`}
        >
          <Package className="w-4 h-4 shrink-0" />
          Export APK
        </button>
      </aside>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {folder === 'Source' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Memuat penjelajah kode Android...
              </div>
            }
          >
            <FileManagerApp
              initialPath={initialSourcePath}
              onExportZip={onExportZip}
              exportStatus={exportStatus}
              onInspectApkFile={onInspectApkFile}
              onOpenExportCenter={() => setFolder('Export')}
            />
          </Suspense>
        ) : folder === 'Export' ? (
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Memuat panel export APK...
              </div>
            }
          >
            <ExportLauncherPanel onRecordDownload={onAddFile} />
          </Suspense>
        ) : folder === 'SAF' || folder === 'Permissions' ? (
          <SafExplorerTab
            key={folder}
            initialView={folder === 'Permissions' ? 'permissions' : 'explorer'}
            onInspectApkFile={onInspectApkFile}
            onOpenRuntimeManager={onOpenRuntimeManager}
          />
        ) : (
          <>
            <div className="p-3 border-b border-slate-200 dark:border-blue-400/20 flex flex-wrap items-center justify-between gap-2 bg-white/60 dark:bg-[#091230]">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleNewTextFile}
                  className="nexora-accent-btn h-8 px-3 rounded-lg text-white text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FilePlus className="w-3.5 h-3.5" />
                  File Baru
                </button>
                <label className="h-8 px-3 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Unggah
                  <input type="file" onChange={handleUpload} className="hidden" />
                </label>
                {folder === 'Downloads' && (
                  <>
                    <button
                      type="button"
                      onClick={() => setFolder('SAF')}
                      className="h-8 px-3 rounded-lg border border-indigo-400/40 bg-indigo-600/15 hover:bg-indigo-600/25 text-indigo-700 dark:text-sky-200 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Akses Downloads Asli (SAF)
                    </button>
                    <button
                      type="button"
                      onClick={() => setFolder('Export')}
                      className="h-8 px-3 rounded-lg border border-blue-400/40 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 text-xs font-medium inline-flex items-center gap-1.5"
                    >
                      <Package className="w-3.5 h-3.5" />
                      Export APK
                    </button>
                  </>
                )}
              </div>
              <div className="relative w-full sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={`Cari di ${folder}...`}
                  className="w-full h-8 pl-8 pr-3 rounded-lg text-xs bg-white dark:bg-[#070e28] border border-slate-300 dark:border-blue-400/25"
                />
              </div>
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto p-4 nexora-scrollbar">
              {visibleFiles.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
                  Folder {folder} masih kosong. Klik File Baru atau Unggah untuk menambahkan file.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {visibleFiles.map((f) => {
                    const isWinPkg = isWindowsExecutableFileName(f.name);
                    const winExt = getWindowsExtension(f.name);
                    const isScript = winExt === 'bat' || winExt === 'cmd';
                    return (
                      <div
                        key={f.id}
                        className="p-3 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 flex flex-col gap-2"
                      >
                        <button
                          type="button"
                          onClick={() => {
                            if (isWinPkg) {
                              handleOpenWorkspaceWindowsFile(f);
                            } else {
                              setPreviewFile(f);
                            }
                          }}
                          className="flex items-center gap-2.5 text-left min-w-0"
                        >
                          {isWinPkg ? (
                            isScript ? (
                              <Terminal className="w-5 h-5 text-amber-500 shrink-0" />
                            ) : (
                              <Box className="w-5 h-5 text-sky-400 shrink-0" />
                            )
                          ) : (
                            <FileText className="w-5 h-5 text-sky-500 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-semibold truncate">{f.name}</div>
                            <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                              {isWinPkg ? `Windows .${winExt?.toUpperCase()} · ` : ''}
                              {formatSize(f.sizeBytes)} · {formatShortDate(f.createdAt)}
                            </div>
                          </div>
                        </button>
                        <div className="flex items-center justify-end gap-1 pt-1 border-t border-slate-200/70 dark:border-blue-400/15">
                          {isWinPkg && (
                            <button
                              type="button"
                              onClick={() => handleOpenWorkspaceWindowsFile(f)}
                              className="h-7 px-2.5 mr-auto rounded-md bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-medium inline-flex items-center gap-1"
                            >
                              <Play className="w-3 h-3" />
                              {winExt === 'msi' ? 'Install' : 'Run / Install'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDownload(f)}
                            aria-label={`Download ${f.name}`}
                            className="h-7 px-2 rounded-md hover:bg-blue-500/15 text-[11px] inline-flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" /> Unduh
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (previewFile?.id === f.id) setPreviewFile(null);
                              onDeleteFile(f);
                            }}
                            aria-label={`Delete ${f.name}`}
                            className="h-7 px-2 rounded-md hover:bg-rose-500/15 text-rose-500 text-[11px] inline-flex items-center gap-1"
                          >
                            <Trash2 className="w-3 h-3" /> Hapus
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {previewFile && (
                <div className="mt-4 p-4 rounded-xl bg-white dark:bg-[#0c163a] border border-blue-400/30 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold">{previewFile.name}</span>
                    <button
                      type="button"
                      onClick={() => setPreviewFile(null)}
                      className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white"
                    >
                      Tutup
                    </button>
                  </div>
                  {previewFile.type === 'image' && previewFile.dataUrl ? (
                    <img
                      src={previewFile.dataUrl}
                      alt={previewFile.name}
                      referrerPolicy="no-referrer"
                      className="max-h-56 rounded-lg object-contain"
                    />
                  ) : (
                    <pre className="text-xs whitespace-pre-wrap text-slate-700 dark:text-slate-200 font-sans">
                      {previewFile.content || '(Kosong)'}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <WindowsInstallerModal
        inspection={winInspection}
        onClose={() => setWinInspection(null)}
        onOpenRuntimeManager={onOpenRuntimeManager}
        onDownloadCopy={(info) => {
          const match = files.find((item) => `${item.folder}/${item.name}` === info.filePath);
          if (match) handleDownload(match);
        }}
      />
    </div>
  );
}

export function ThisPcApp({
  files,
  onLaunchApp,
  onInspectApkFile,
}: {
  files?: WorkspaceFile[];
  onLaunchApp: (appId: AppId, initialPath?: string, initialFolder?: string) => void;
  onInspectApkFile?: (file: File) => void;
}) {
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });
  const [nativeStorage, setNativeStorage] = useState<ReturnType<typeof getNativeAndroidStorageSummary>>(() =>
    getNativeAndroidStorageSummary()
  );
  const [showSafBrowser, setShowSafBrowser] = useState(false);
  const memGb = probeBrowserMemoryGb();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;

  useEffect(() => {
    void probeBrowserStorage().then(setStorage);
    setNativeStorage(getNativeAndroidStorageSummary());
  }, []);

  const totalBytes = nativeStorage?.totalBytes ?? (storage.supported ? storage.quotaBytes : 0);
  const freeBytes =
    nativeStorage?.availableBytes ??
    (storage.supported ? Math.max(0, storage.quotaBytes - storage.usageBytes) : 0);
  const usedBytes =
    nativeStorage?.usedBytes ??
    (storage.supported ? storage.usageBytes : 0);
  const hasRealCapacity = totalBytes > 0;
  const pct = hasRealCapacity ? Math.min(100, (usedBytes / totalBytes) * 100) : 0;

  const folderCounts = useMemo(() => {
    const map: Record<string, number> = {};
    for (const f of files ?? []) {
      map[f.folder] = (map[f.folder] ?? 0) + 1;
    }
    return map;
  }, [files]);

  const androidFolders: Array<{
    id: string;
    label: string;
    subtitle: string;
    icon: typeof Folder;
    targetFolder?: VirtualFolder;
    useSaf?: boolean;
  }> = [
    { id: 'Downloads', label: 'Download', subtitle: 'Folder unduhan & APK', icon: Download, targetFolder: 'Downloads' },
    { id: 'Documents', label: 'Documents', subtitle: 'Dokumen & berkas kerja', icon: FileText, targetFolder: 'Documents' },
    { id: 'Pictures', label: 'Pictures', subtitle: 'Foto & tangkapan layar', icon: ImageIcon, targetFolder: 'Pictures' },
    { id: 'Music', label: 'Music', subtitle: 'Audio & musik lokal', icon: Music, targetFolder: 'Music' },
    { id: 'Videos', label: 'Movies', subtitle: 'Video & rekaman layar', icon: Film, targetFolder: 'Videos' },
    { id: 'DCIM', label: 'DCIM / Media', subtitle: 'Akses lewat SAF Picker', icon: FolderOpen, useSaf: true },
  ];

  return (
    <div className="nexora-settings-shell h-full flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Explorer Toolbar */}
      <header className="shrink-0 px-4 py-3 border-b border-slate-200/70 dark:border-blue-400/20 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0">
          <span className="w-9 h-9 rounded-xl nexora-accent-btn text-white flex items-center justify-center shrink-0">
            <Monitor className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-bold leading-tight truncate">
              {showSafBrowser ? 'This PC › Storage Access Framework (SAF)' : 'This PC'}
            </h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/85 truncate">
              Pengelola penyimpanan Android bergaya Windows 11 · Scoped Storage &amp; SAF.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowSafBrowser((v) => !v)}
            className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            {showSafBrowser ? 'Kembali ke This PC' : 'Buka Folder SAF'}
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp('files')}
            className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            File Explorer
          </button>
        </div>
      </header>

      {showSafBrowser ? (
        <SafExplorerTab
          onInspectApkFile={onInspectApkFile ?? (() => onLaunchApp('apk'))}
          onOpenRuntimeManager={() => onLaunchApp('runtime')}
        />
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5 nexora-scrollbar">
          {/* Devices and drives (Internal Storage) */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
              Devices &amp; Drives
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="nexora-settings-card rounded-2xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <HardDrive className="w-6 h-6 text-sky-500 shrink-0" />
                    <div>
                      <div className="text-xs font-bold">Internal Storage (Android)</div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {nativeStorage ? 'StatFs / MediaStore API' : 'Browser Storage Quota (Preview)'}
                      </div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono tabular-nums text-sky-600 dark:text-sky-300">
                    {hasRealCapacity ? `${Math.round(pct)}%` : 'N/A'}
                  </span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${pct > 88 ? 'bg-rose-500' : 'nexora-accent-btn'}`}
                    style={{ width: `${Math.max(hasRealCapacity ? 3 : 0, pct)}%` }}
                  />
                </div>
                <div className="grid grid-cols-3 gap-2 text-[10.5px] font-mono tabular-nums pt-0.5">
                  <div>
                    <span className="text-slate-500 block">Terpakai</span>
                    <span className="font-semibold">{hasRealCapacity ? formatBytesHuman(usedBytes) : '—'}</span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Kosong</span>
                    <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                      {hasRealCapacity ? formatBytesHuman(freeBytes) : '—'}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-500 block">Kapasitas</span>
                    <span className="font-semibold">{hasRealCapacity ? formatBytesHuman(totalBytes) : '—'}</span>
                  </div>
                </div>
                {!hasRealCapacity && (
                  <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
                    Kuota penyimpanan tidak diekspos konteks browser ini. Pada APK Android 10+, kapasitas nyata dibaca via <span className="font-mono">StatFs</span>.
                  </p>
                )}
              </div>

              <div className="nexora-settings-card rounded-2xl p-4 space-y-2 text-xs">
                <div className="flex items-center gap-2.5">
                  <Cpu className="w-5 h-5 text-violet-400" />
                  <div className="font-bold">System Summary</div>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Platform Dasar</span>
                  <span className="font-mono">Android 10+ (API 29)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Arsitektur ABI</span>
                  <span className="font-mono">armeabi-v7a &amp; arm64-v8a</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">CPU Threads</span>
                  <span className="font-mono tabular-nums">{cores || 'N/A'}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Host RAM</span>
                  <span className="font-mono tabular-nums">
                    {memGb ? `~${memGb.toFixed(1)} GB` : 'Host-managed'}
                  </span>
                </div>
              </div>
            </div>
          </section>

          {/* Folders (Download, Documents, Pictures, Music, Movies, DCIM/Media) */}
          <section className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
              Folders &amp; Android Media
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {androidFolders.map(({ id, label, subtitle, icon: Icon, targetFolder, useSaf }) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    if (useSaf) {
                      setShowSafBrowser(true);
                    } else if (targetFolder) {
                      onLaunchApp('files', undefined, targetFolder);
                    }
                  }}
                  className="nexora-settings-row-card p-3.5 rounded-xl flex items-center justify-between gap-2.5 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-5 h-5 text-sky-500 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{label}</div>
                      <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                        {subtitle}
                      </div>
                    </div>
                  </div>
                  <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {useSaf ? 'SAF' : `${folderCounts[targetFolder ?? ''] ?? 0} item`}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Scoped Storage / SAF Honesty Banner */}
          <div className="rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-3 flex-1 min-w-[220px]">
              <ShieldAlert className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              <div className="space-y-1 text-slate-700 dark:text-amber-100/90 leading-relaxed">
                <div className="font-semibold">Kebijakan Android Scoped Storage (Non-Root)</div>
                <p className="text-[11px]">
                  NEXORA menggunakan Android Storage Access Framework (SAF) resmi untuk ARMv7 dan ARM64 tanpa meminta <span className="font-mono">MANAGE_EXTERNAL_STORAGE</span>. Klik <strong>Kelola Izin Penyimpanan</strong> untuk memberikan akses permanen ke folder perangkat atau Downloads.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onLaunchApp('files', undefined, 'Permissions')}
              className="h-8 px-3 rounded-xl border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-100 text-xs font-medium whitespace-nowrap cursor-pointer shrink-0"
            >
              Kelola Izin Penyimpanan
            </button>
          </div>

          <div className="flex flex-wrap gap-2 pt-1 border-t border-slate-200/70 dark:border-blue-400/20">
            <button
              type="button"
              onClick={() => onLaunchApp('settings')}
              className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium cursor-pointer"
            >
              Buka Settings
            </button>
            <button
              type="button"
              onClick={() => onLaunchApp('controlpanel')}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium cursor-pointer"
            >
              Control Panel
            </button>
            <button
              type="button"
              onClick={() => onLaunchApp('files', 'README.md')}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium cursor-pointer"
            >
              Lihat Android Source
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function UninstallerApp({
  settings,
  onUpdateSettings,
  onClearAppData,
  onLaunchApp,
}: {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onClearAppData: () => string;
  onLaunchApp?: (appId: AppId) => void;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const builtInApps = BUILT_IN_START_APPS;
  const androidApps = ANDROID_INTENT_APPS;

  const toggleDesktopIcon = (appId: AppId) => {
    const hidden = settings.hiddenDesktopAppIds.includes(appId);
    onUpdateSettings({
      hiddenDesktopAppIds: hidden
        ? settings.hiddenDesktopAppIds.filter((id) => id !== appId)
        : [...settings.hiddenDesktopAppIds, appId],
    });
  };

  return (
    <div className="nexora-settings-shell h-full overflow-y-auto p-5 space-y-5 text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Uninstaller &amp; App Manager</h2>
          <p className="text-xs text-slate-600 dark:text-slate-300/85 mt-0.5">
            Atur shortcut desktop bawaan atau bersihkan data lokal. Untuk aplikasi Android asli, uninstall dilakukan lewat Intent resmi sistem (<span className="font-mono">ACTION_DELETE</span> / App Info).
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const msg = onClearAppData();
            setNotice(msg);
          }}
          className="h-8 px-3 rounded-xl border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 text-xs font-medium whitespace-nowrap cursor-pointer"
        >
          Reset Data Lokal
        </button>
      </div>

      {notice && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>
      )}

      {/* Section 1: NEXORA Built-in Apps */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
          NEXORA Built-in Apps ({builtInApps.length})
        </h3>
        <div className="nexora-settings-card divide-y divide-slate-200/70 dark:divide-blue-400/15 rounded-2xl">
          {builtInApps.map((app) => {
            const isDesktopDefault = app.showOnDesktop;
            const hidden = settings.hiddenDesktopAppIds.includes(app.id);
            return (
              <div key={app.id} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AppIcon appId={app.id} size="md" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{app.name}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {app.category} · Aplikasi internal NEXORA
                    </div>
                  </div>
                </div>
                {isDesktopDefault && (
                  <button
                    type="button"
                    onClick={() => toggleDesktopIcon(app.id)}
                    className="h-8 px-3 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium whitespace-nowrap cursor-pointer"
                  >
                    {hidden ? 'Tampilkan di Desktop' : 'Sembunyikan dari Desktop'}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Section 2: Installed Android Apps */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
          Installed Android Apps (PackageManager / Intent)
        </h3>
        <div className="nexora-settings-card divide-y divide-slate-200/70 dark:divide-blue-400/15 rounded-2xl">
          {androidApps.map((app) => (
            <div key={app.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon appId={app.id} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{app.name}</div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {app.androidPackage}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
                  if (app.androidPackage && bridge?.openAndroidAppSettings?.(app.androidPackage)) {
                    setNotice(`Membuka App Info Android untuk ${app.name}.`);
                  } else {
                    setNotice(`Uninstall ${app.name} hanya dapat dilakukan di APK Android asli melalui Pengaturan Aplikasi sistem.`);
                  }
                }}
                className="h-8 px-3 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium whitespace-nowrap cursor-pointer"
              >
                App Info Android
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Section 3: Windows Environment Apps */}
      <section className="space-y-2">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
          Windows Environment Apps
        </h3>
        <div className="nexora-settings-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300 max-w-xl">
            Belum ada aplikasi Windows (.exe) terpasang. Manajemen runtime Wine, Box64, DXVK, dan Mesa Turnip berada di Runtime Manager.
          </p>
          {onLaunchApp && (
            <button
              type="button"
              onClick={() => onLaunchApp('runtime')}
              className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              Buka Runtime Manager
            </button>
          )}
        </div>
      </section>
    </div>
  );
}

export function RecycleBinApp({
  items,
  onRestore,
  onDeletePermanent,
  onEmpty,
}: {
  items: RecycledEntry[];
  onRestore: (entry: RecycledEntry) => void;
  onDeletePermanent: (id: string) => void;
  onEmpty: () => void;
}) {
  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Recycle Bin</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {items.length} item tersimpan sementara di tempat sampah.
          </p>
        </div>
        {items.length > 0 && (
          <button
            type="button"
            onClick={onEmpty}
            className="h-8 px-3 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium whitespace-nowrap"
          >
            Kosongkan Recycle Bin
          </button>
        )}
      </div>

      {items.length === 0 ? (
        <div className="py-16 text-center text-xs text-slate-500 dark:text-slate-400 flex flex-col items-center gap-2">
          <Trash2 className="w-8 h-8 opacity-40" />
          Recycle Bin kosong.
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-blue-400/15 rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a]">
          {items.map((item) => (
            <div key={item.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-xs font-semibold truncate">{item.name}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {item.kind} · Dihapus {formatShortDate(item.deletedAt)}
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => onRestore(item)}
                  className="h-8 px-2.5 rounded-lg bg-blue-500/15 text-blue-700 dark:text-sky-200 text-xs font-medium inline-flex items-center gap-1"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Pulihkan
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePermanent(item.id)}
                  aria-label={`Hapus permanen ${item.name}`}
                  className="h-8 px-2.5 rounded-lg hover:bg-rose-500/15 text-rose-500 text-xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
