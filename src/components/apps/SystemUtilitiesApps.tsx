import { useEffect, useMemo, useState } from 'react';
import {
  Code2,
  Cpu,
  Download,
  FilePlus,
  FileText,
  Film,
  Folder,
  HardDrive,
  Image as ImageIcon,
  Monitor,
  Music,
  RotateCcw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { BUILT_IN_START_APPS, DEFAULT_DESKTOP_APPS } from '../../data/desktopApps';
import type { AppId, DesktopSettings } from '../../data/types';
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
import { AppIcon } from '../AppIcon';
import { FileManagerApp } from './FileManagerApp';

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
}: {
  files: WorkspaceFile[];
  initialFolder?: string;
  initialSourcePath?: string;
  exportStatus: string | null;
  onAddFile: (file: WorkspaceFile) => void;
  onDeleteFile: (file: WorkspaceFile) => void;
  onExportZip: () => void;
  onInspectApkFile: (file: File) => void;
}) {
  const validInit: VirtualFolder =
    initialFolder === 'Downloads' ||
    initialFolder === 'Pictures' ||
    initialFolder === 'Music' ||
    initialFolder === 'Videos'
      ? initialFolder
      : 'Documents';
  const [folder, setFolder] = useState<VirtualFolder | 'Source'>(
    initialSourcePath ? 'Source' : validInit
  );
  const [search, setSearch] = useState('');
  const [previewFile, setPreviewFile] = useState<WorkspaceFile | null>(null);

  const visibleFiles = useMemo(() => {
    if (folder === 'Source') return [];
    const q = search.trim().toLowerCase();
    return files.filter(
      (f) => f.folder === folder && (!q || f.name.toLowerCase().includes(q))
    );
  }, [files, folder, search]);

  const handleNewTextFile = () => {
    if (folder === 'Source') return;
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
    if (!picked || folder === 'Source') return;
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
    const a = document.createElement('a');
    if (f.dataUrl) {
      a.href = f.dataUrl;
    } else {
      const blob = new Blob([f.content ?? ''], { type: 'text/plain;charset=utf-8' });
      a.href = URL.createObjectURL(blob);
    }
    a.download = f.name;
    a.click();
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
      </aside>

      <div className="flex-1 min-w-0 min-h-0 flex flex-col">
        {folder === 'Source' ? (
          <FileManagerApp
            initialPath={initialSourcePath}
            onExportZip={onExportZip}
            exportStatus={exportStatus}
            onInspectApkFile={onInspectApkFile}
          />
        ) : (
          <>
            <div className="p-3 border-b border-slate-200 dark:border-blue-400/20 flex flex-wrap items-center justify-between gap-2 bg-white/60 dark:bg-[#091230]">
              <div className="flex items-center gap-1.5">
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
                  {visibleFiles.map((f) => (
                    <div
                      key={f.id}
                      className="p-3 rounded-xl bg-white dark:bg-[#0c163a] border border-slate-200 dark:border-blue-400/20 flex flex-col gap-2"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewFile(f)}
                        className="flex items-center gap-2.5 text-left min-w-0"
                      >
                        <FileText className="w-5 h-5 text-sky-500 shrink-0" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{f.name}</div>
                          <div className="text-[10.5px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                            {formatSize(f.sizeBytes)} · {formatShortDate(f.createdAt)}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center justify-end gap-1 pt-1 border-t border-slate-200/70 dark:border-blue-400/15">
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
                  ))}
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
    </div>
  );
}

export function ThisPcApp({
  onLaunchApp,
}: {
  onLaunchApp: (appId: AppId, initialPath?: string, initialFolder?: string) => void;
}) {
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });
  const memGb = probeBrowserMemoryGb();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;

  useEffect(() => {
    void probeBrowserStorage().then(setStorage);
  }, []);

  const pct =
    storage.supported && storage.quotaBytes > 0
      ? Math.min(100, (storage.usageBytes / storage.quotaBytes) * 100)
      : 0;

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex items-center gap-3">
        <span className="w-11 h-11 rounded-2xl nexora-accent-btn text-white flex items-center justify-center">
          <Monitor className="w-5 h-5" />
        </span>
        <div>
          <h2 className="text-base font-bold">This PC</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Folder cepat, penyimpanan host browser, dan spesifikasi target Android 10+ ARM64.
          </p>
        </div>
      </div>

      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">Folders</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
          {FOLDERS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onLaunchApp('files', undefined, id)}
              className="p-3.5 rounded-xl bg-white dark:bg-[#0d1840] border border-slate-200 dark:border-blue-400/25 hover:border-sky-400/60 flex items-center gap-2.5 text-left transition-colors"
            >
              <Icon className="w-5 h-5 text-sky-500 shrink-0" />
              <span className="text-xs font-medium truncate">{id}</span>
            </button>
          ))}
        </div>
      </section>

      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
          Devices &amp; Storage
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1840] border border-slate-200 dark:border-blue-400/25 space-y-2">
            <div className="flex items-center gap-2.5">
              <HardDrive className="w-5 h-5 text-blue-500" />
              <div className="text-xs font-semibold">Internal Workspace Storage</div>
            </div>
            <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full nexora-accent-btn rounded-full"
                style={{ width: `${Math.max(storage.supported ? 4 : 0, pct)}%` }}
              />
            </div>
            <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {storage.supported
                ? `${formatBytesHuman(storage.usageBytes)} dipakai dari ${formatBytesHuman(storage.quotaBytes)}`
                : 'Kuota penyimpanan browser tidak diekspos pada konteks ini.'}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-white dark:bg-[#0d1840] border border-slate-200 dark:border-blue-400/25 space-y-2 text-xs">
            <div className="flex items-center gap-2.5">
              <Cpu className="w-5 h-5 text-violet-400" />
              <div className="font-semibold">System Summary</div>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">CPU Threads</span>
              <span className="font-mono tabular-nums">{cores || 'N/A'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Host RAM</span>
              <span className="font-mono tabular-nums">
                {memGb ? `~${memGb.toFixed(1)} GB` : 'Tidak diekspos'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Android Target</span>
              <span className="font-mono">API 29+ · arm64-v8a</span>
            </div>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-200 dark:border-blue-400/20">
        <button
          type="button"
          onClick={() => onLaunchApp('settings')}
          className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium"
        >
          Buka Settings
        </button>
        <button
          type="button"
          onClick={() => onLaunchApp('files', 'README.md')}
          className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium"
        >
          Lihat Android Source
        </button>
      </div>
    </div>
  );
}

export function UninstallerApp({
  settings,
  onUpdateSettings,
  onClearAppData,
}: {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onClearAppData: () => string;
}) {
  const [notice, setNotice] = useState<string | null>(null);
  const managedApps = [...BUILT_IN_START_APPS, ...DEFAULT_DESKTOP_APPS.filter((a) => !a.showInStartMenu)];

  const toggleDesktopIcon = (appId: AppId) => {
    const hidden = settings.hiddenDesktopAppIds.includes(appId);
    onUpdateSettings({
      hiddenDesktopAppIds: hidden
        ? settings.hiddenDesktopAppIds.filter((id) => id !== appId)
        : [...settings.hiddenDesktopAppIds, appId],
    });
  };

  return (
    <div className="h-full overflow-y-auto p-5 space-y-4 bg-slate-50 dark:bg-[#081029] text-slate-900 dark:text-slate-100 nexora-scrollbar">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold">Uninstaller &amp; App Manager</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Atur visibilitas shortcut desktop atau bersihkan cache lokal. Di Android asli, uninstall paket menggunakan Intent resmi sistem OS.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            const msg = onClearAppData();
            setNotice(msg);
          }}
          className="h-8 px-3 rounded-xl border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/15 text-xs font-medium whitespace-nowrap"
        >
          Reset Data Lokal
        </button>
      </div>

      {notice && (
        <p className="text-xs text-emerald-600 dark:text-emerald-400">{notice}</p>
      )}

      <div className="divide-y divide-slate-200 dark:divide-blue-400/15 rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a]">
        {managedApps.map((app) => {
          const isDesktopDefault = app.showOnDesktop;
          const hidden = settings.hiddenDesktopAppIds.includes(app.id);
          return (
            <div key={app.id} className="px-4 py-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon appId={app.id} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{app.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {app.sourceType === 'android_intent'
                      ? `Android Intent · ${app.androidPackage}`
                      : 'Aplikasi internal NEXORA'}
                  </div>
                </div>
              </div>
              {isDesktopDefault && (
                <button
                  type="button"
                  onClick={() => toggleDesktopIcon(app.id)}
                  className="h-8 px-3 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium whitespace-nowrap"
                >
                  {hidden ? 'Tampilkan di Desktop' : 'Hapus dari Desktop'}
                </button>
              )}
            </div>
          );
        })}
      </div>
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
