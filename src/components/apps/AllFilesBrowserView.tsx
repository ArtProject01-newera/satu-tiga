import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  ExternalLink,
  File as FileIcon,
  FileText,
  Folder,
  FolderPlus,
  HardDrive,
  Pencil,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { formatBytes } from '../../utils/cryptoAndApk';
import {
  createDeviceFolderViaBridge,
  deleteDeviceEntryViaBridge,
  getAllFilesAccessStatusViaBridge,
  listDeviceFilesViaBridge,
  openAllFilesAccessSettingsViaBridge,
  readDeviceTextViaBridge,
  renameDeviceEntryViaBridge,
  type AllFilesAccessStatus,
  type DeviceFileEntry,
} from '../../utils/safStorageManager';

const QUICK_DEVICE_FOLDERS: Array<{ label: string; path: string }> = [
  { label: 'Root', path: '' },
  { label: 'Download', path: 'Download' },
  { label: 'Documents', path: 'Documents' },
  { label: 'Pictures', path: 'Pictures' },
  { label: 'Movies', path: 'Movies' },
  { label: 'Music', path: 'Music' },
  { label: 'DCIM', path: 'DCIM' },
  { label: 'Android/media', path: 'Android/media' },
];

const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'json',
  'xml',
  'log',
  'csv',
  'ini',
  'cfg',
  'conf',
  'yaml',
  'yml',
  'sh',
  'kt',
  'java',
  'cpp',
  'c',
  'h',
  'js',
  'ts',
  'html',
  'css',
]);

export interface AllFilesBrowserViewProps {
  initialPath?: string;
  onBack?: () => void;
  onStatusChange?: (status: AllFilesAccessStatus) => void;
}

export function AllFilesBrowserView({
  initialPath = '',
  onBack,
  onStatusChange,
}: AllFilesBrowserViewProps) {
  const [status, setStatus] = useState<AllFilesAccessStatus>(() =>
    getAllFilesAccessStatusViaBridge()
  );
  const [currentPath, setCurrentPath] = useState(initialPath);
  const [parentPath, setParentPath] = useState('');
  const [entries, setEntries] = useState<DeviceFileEntry[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'date'>('name');
  const [ascending, setAscending] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<DeviceFileEntry | null>(null);
  const [preview, setPreview] = useState<{
    name: string;
    content: string;
    sizeBytes: number;
    truncated: boolean;
  } | null>(null);
  const [dialog, setDialog] = useState<
    | { kind: 'new_folder'; value: string }
    | { kind: 'rename'; target: DeviceFileEntry; value: string }
    | { kind: 'delete'; target: DeviceFileEntry }
    | null
  >(null);

  useEffect(() => {
    setCurrentPath(initialPath);
  }, [initialPath]);

  const refresh = useCallback(
    (targetPath = currentPath) => {
      const nextStatus = getAllFilesAccessStatusViaBridge();
      setStatus(nextStatus);
      onStatusChange?.(nextStatus);
      if (!nextStatus.granted) {
        setEntries([]);
        setErrorMessage(null);
        return;
      }
      const res = listDeviceFilesViaBridge(targetPath, searchQuery, sortBy, ascending);
      if (!res.ok) {
        setEntries([]);
        setErrorMessage(res.message || 'Gagal membaca folder perangkat.');
      } else {
        setEntries(res.entries);
        setCurrentPath(res.path);
        setParentPath(res.parentPath);
        setErrorMessage(null);
      }
    },
    [ascending, currentPath, onStatusChange, searchQuery, sortBy]
  );

  useEffect(() => {
    refresh(currentPath);
  }, [refresh, currentPath]);

  useEffect(() => {
    const handler = () => refresh(currentPath);
    window.addEventListener('nexora:all-files-event', handler as EventListener);
    return () => window.removeEventListener('nexora:all-files-event', handler as EventListener);
  }, [currentPath, refresh]);

  const handleOpenSettings = () => {
    const opened = openAllFilesAccessSettingsViaBridge();
    if (opened) {
      setNotice('Membuka Pengaturan Android → Akses semua file. Aktifkan NEXORA lalu kembali ke sini.');
    } else {
      setNotice(
        'Pengaturan Android tidak tersedia di pratinjau web. Jalankan APK Android NEXORA untuk mengaktifkan Akses semua file.'
      );
    }
  };

  const handleOpenEntry = (entry: DeviceFileEntry) => {
    setSelectedEntry(entry);
    if (entry.isDirectory) {
      setPreview(null);
      setCurrentPath(entry.relativePath);
      return;
    }
    if (TEXT_EXTENSIONS.has(entry.extension.toLowerCase())) {
      const res = readDeviceTextViaBridge(entry.relativePath);
      if (res.ok && res.data) {
        setPreview(res.data);
        setErrorMessage(null);
      } else {
        setErrorMessage(res.message);
      }
    } else if (['exe', 'msi', 'bat', 'cmd', 'zip'].includes(entry.extension.toLowerCase())) {
      setNotice(
        `File "${entry.name}" (${formatBytes(entry.sizeBytes)}) ditemukan. Buka melalui tab SAF / tombol Pilih File agar disalin aman ke direktori privat sebelum dijalankan lewat Wine.`
      );
    } else {
      setNotice(
        `File "${entry.name}" (${formatBytes(entry.sizeBytes)}) terdeteksi di penyimpanan perangkat.`
      );
    }
  };

  const handleConfirmDialog = () => {
    if (!dialog) return;
    if (dialog.kind === 'new_folder') {
      const res = createDeviceFolderViaBridge(currentPath, dialog.value);
      setNotice(res.message);
      if (res.ok) refresh(currentPath);
      else setErrorMessage(res.message);
    } else if (dialog.kind === 'rename') {
      const res = renameDeviceEntryViaBridge(dialog.target.relativePath, dialog.value);
      setNotice(res.message);
      if (res.ok) refresh(currentPath);
      else setErrorMessage(res.message);
    } else if (dialog.kind === 'delete') {
      const res = deleteDeviceEntryViaBridge(dialog.target.relativePath);
      setNotice(res.message);
      if (res.ok) {
        if (selectedEntry?.relativePath === dialog.target.relativePath) setSelectedEntry(null);
        refresh(currentPath);
      } else {
        setErrorMessage(res.message);
      }
    }
    setDialog(null);
  };

  const crumbs = currentPath ? currentPath.split('/').filter(Boolean) : [];

  return (
    <div className="flex-1 min-h-0 flex flex-col bg-slate-50/70 dark:bg-[#050b1f]">
      {/* Header Toolbar */}
      <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#081029] flex flex-wrap items-center gap-2">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali
          </button>
        )}
        <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 dark:text-white">
          <HardDrive className="w-4 h-4 text-blue-500" />
          <span>File Perangkat (Akses Semua File)</span>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleOpenSettings}
            className="h-7 px-2.5 rounded-lg border border-blue-400/40 bg-blue-500/12 hover:bg-blue-500/20 text-blue-700 dark:text-sky-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <ExternalLink className="w-3 h-3" />
            Pengaturan Akses File
          </button>
          <button
            type="button"
            onClick={() => refresh(currentPath)}
            className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3" />
            Segarkan
          </button>
        </div>
      </div>

      {/* Notice Banner */}
      {notice && (
        <div className="px-3.5 py-1.5 bg-blue-500/10 border-b border-blue-400/20 flex items-center justify-between gap-2 text-[11px] text-blue-800 dark:text-sky-200">
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="p-0.5 rounded hover:bg-blue-500/20 cursor-pointer"
            aria-label="Tutup pemberitahuan"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Not Granted Card */}
      {!status.granted ? (
        <div className="flex-1 min-h-0 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl border border-blue-400/30 bg-white dark:bg-[#0c163a] p-6 text-center space-y-4 shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-blue-500/15 border border-blue-400/30 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6 text-blue-500" />
            </div>
            <div className="space-y-1.5">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                Aktifkan Akses Semua File di Pengaturan
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {status.message}
              </p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Di Pengaturan Android, buka <strong>Akses semua file</strong> → pilih{' '}
                <strong>NEXORA</strong> → aktifkan <strong>Izinkan akses untuk mengelola semua file</strong>.
                Setelah kembali, File Manager otomatis memuat seluruh folder HP Anda.
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleOpenSettings}
                className="h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Aktifkan di Pengaturan
              </button>
              <button
                type="button"
                onClick={() => refresh(currentPath)}
                className="h-9 px-3.5 rounded-xl border border-slate-200 dark:border-blue-400/25 hover:bg-blue-500/12 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Cek Status
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Status + Quick Folders */}
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/15 bg-white/60 dark:bg-[#081029]/70 flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300 mr-1">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Aktif
            </span>
            {QUICK_DEVICE_FOLDERS.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={() => {
                  setPreview(null);
                  setCurrentPath(q.path);
                }}
                className={`h-6 px-2 rounded-md text-[11px] font-medium transition-colors cursor-pointer ${
                  currentPath === q.path
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-200/70 dark:bg-blue-500/15 text-slate-700 dark:text-slate-200 hover:bg-blue-500/25'
                }`}
              >
                {q.label}
              </button>
            ))}
          </div>

          {/* Breadcrumb + Search + Operations */}
          <div className="px-3.5 py-2 border-b border-slate-200 dark:border-blue-400/15 bg-white/40 dark:bg-[#071029] flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 text-[11px] flex-wrap min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setCurrentPath('')}
                className="font-semibold text-blue-600 dark:text-sky-300 hover:underline cursor-pointer"
              >
                Internal Storage
              </button>
              {crumbs.map((part, idx) => {
                const target = crumbs.slice(0, idx + 1).join('/');
                return (
                  <span key={target} className="inline-flex items-center gap-1">
                    <span className="text-slate-400">/</span>
                    <button
                      type="button"
                      onClick={() => setCurrentPath(target)}
                      className="text-slate-700 dark:text-slate-200 hover:underline cursor-pointer"
                    >
                      {part}
                    </button>
                  </span>
                );
              })}
            </div>
            <div className="flex items-center gap-1.5">
              {currentPath && (
                <button
                  type="button"
                  onClick={() => setCurrentPath(parentPath)}
                  className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 text-[11px] hover:bg-blue-500/12 cursor-pointer"
                >
                  Naik
                </button>
              )}
              <button
                type="button"
                onClick={() => setDialog({ kind: 'new_folder', value: 'Folder Baru' })}
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 text-[11px] inline-flex items-center gap-1 hover:bg-blue-500/12 cursor-pointer"
              >
                <FolderPlus className="w-3 h-3 text-blue-500" />
                Folder Baru
              </button>
              <div className="relative">
                <Search className="w-3 h-3 absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari file..."
                  className="h-7 pl-6 pr-2 w-32 sm:w-40 rounded-lg border border-slate-200 dark:border-blue-400/25 bg-white dark:bg-[#0c163a] text-[11px]"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const nextSort = sortBy === 'name' ? 'size' : sortBy === 'size' ? 'date' : 'name';
                  setSortBy(nextSort);
                }}
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 text-[11px] inline-flex items-center gap-1 hover:bg-blue-500/12 cursor-pointer"
              >
                <ArrowUpDown className="w-3 h-3" />
                {sortBy === 'name' ? 'Nama' : sortBy === 'size' ? 'Ukuran' : 'Tanggal'}
              </button>
              <button
                type="button"
                onClick={() => setAscending((v) => !v)}
                className="h-7 px-2 rounded-lg border border-slate-200 dark:border-blue-400/25 text-[11px] hover:bg-blue-500/12 cursor-pointer"
                aria-label="Balik urutan"
              >
                {ascending ? '↑' : '↓'}
              </button>
            </div>
          </div>

          {/* Inline Error */}
          {errorMessage && (
            <div className="px-3.5 py-2 bg-rose-500/10 border-b border-rose-400/30 text-[11px] text-rose-700 dark:text-rose-200">
              {errorMessage}
            </div>
          )}

          {/* File List + Optional Text Preview */}
          <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
            <div className="flex-1 min-w-0 min-h-0 overflow-y-auto nexora-scrollbar divide-y divide-slate-200/70 dark:divide-blue-400/10">
              {entries.length === 0 && !errorMessage ? (
                <div className="p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  Folder ini kosong atau tidak ada item yang cocok dengan pencarian.
                </div>
              ) : (
                entries.map((entry) => {
                  const isSelected = selectedEntry?.relativePath === entry.relativePath;
                  return (
                    <div
                      key={entry.id}
                      onClick={() => setSelectedEntry(entry)}
                      onDoubleClick={() => handleOpenEntry(entry)}
                      className={`px-3.5 py-2 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-blue-500/15 text-slate-900 dark:text-white'
                          : 'hover:bg-slate-200/50 dark:hover:bg-blue-500/10 text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {entry.isDirectory ? (
                        <Folder className="w-4 h-4 shrink-0 text-amber-500" />
                      ) : TEXT_EXTENSIONS.has(entry.extension.toLowerCase()) ? (
                        <FileText className="w-4 h-4 shrink-0 text-sky-500" />
                      ) : (
                        <FileIcon className="w-4 h-4 shrink-0 text-slate-400" />
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleOpenEntry(entry);
                        }}
                        className="flex-1 min-w-0 text-left truncate font-medium cursor-pointer"
                      >
                        {entry.name}
                      </button>
                      <span className="hidden sm:inline text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                        {entry.isDirectory ? 'Folder' : formatBytes(entry.sizeBytes)}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDialog({ kind: 'rename', target: entry, value: entry.name });
                          }}
                          className="p-1 rounded hover:bg-blue-500/20 text-slate-500 hover:text-blue-500 cursor-pointer"
                          aria-label={`Ubah nama ${entry.name}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDialog({ kind: 'delete', target: entry });
                          }}
                          className="p-1 rounded hover:bg-rose-500/20 text-slate-500 hover:text-rose-500 cursor-pointer"
                          aria-label={`Hapus ${entry.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {preview && (
              <div className="lg:w-80 xl:w-96 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#081029] flex flex-col max-h-60 lg:max-h-none">
                <div className="px-3 py-2 border-b border-slate-200 dark:border-blue-400/15 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{preview.name}</div>
                    <div className="text-[10px] text-slate-500 font-mono">
                      {formatBytes(preview.sizeBytes)}
                      {preview.truncated ? ' (pratinjau dipotong)' : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPreview(null)}
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-blue-500/20 cursor-pointer"
                    aria-label="Tutup pratinjau"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <pre className="p-3 text-[11px] font-mono whitespace-pre-wrap break-words overflow-auto nexora-scrollbar flex-1 text-slate-700 dark:text-slate-200">
                  {preview.content}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Inline Action Dialog */}
      {dialog && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl border border-slate-200 dark:border-blue-400/30 bg-white dark:bg-[#0c163a] p-4 space-y-3 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {dialog.kind === 'new_folder'
                ? 'Buat Folder Baru'
                : dialog.kind === 'rename'
                  ? 'Ubah Nama Item'
                  : 'Hapus Item'}
            </h4>
            {dialog.kind === 'delete' ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Yakin ingin menghapus <strong>{dialog.target.name}</strong> dari penyimpanan HP?
              </p>
            ) : (
              <input
                type="text"
                autoFocus
                value={dialog.value}
                onChange={(e) => setDialog({ ...dialog, value: e.target.value })}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-blue-400/30 bg-white dark:bg-[#081029] text-xs"
              />
            )}
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDialog(null)}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-blue-400/25 text-xs cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleConfirmDialog}
                className={`h-8 px-3 rounded-lg text-white text-xs font-semibold cursor-pointer ${
                  dialog.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500'
                    : 'bg-blue-600 hover:bg-blue-500'
                }`}
              >
                {dialog.kind === 'delete' ? 'Hapus' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
