import {
  Clock,
  Download,
  FileText,
  Film,
  FolderHeart,
  FolderOpen,
  HardDrive,
  Home,
  Image as ImageIcon,
  Lock,
  Music,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Star,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../../utils/cryptoAndApk';
import type {
  RecentFileRecord,
  SafGrantedFolderRecord,
  StorageLocationsReport,
  StorageUsageSummary,
} from '../../utils/safStorageManager';

export type ExplorerSidebarSection =
  | 'home'
  | 'internal'
  | 'downloads'
  | 'documents'
  | 'pictures'
  | 'videos'
  | 'music'
  | 'recent'
  | 'favorites'
  | 'all_files'
  | 'app_storage'
  | 'permissions';

export interface StorageSidebarItem {
  id: ExplorerSidebarSection;
  label: string;
  icon: typeof Home;
  badge?: string;
}

export const EXPLORER_SIDEBAR_ITEMS: StorageSidebarItem[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'internal', label: 'Internal Storage', icon: HardDrive },
  { id: 'downloads', label: 'Downloads', icon: Download },
  { id: 'documents', label: 'Documents', icon: FileText },
  { id: 'pictures', label: 'Pictures', icon: ImageIcon },
  { id: 'videos', label: 'Videos', icon: Film },
  { id: 'music', label: 'Music', icon: Music },
  { id: 'recent', label: 'Recent', icon: Clock },
  { id: 'favorites', label: 'Favorites', icon: Star },
];

export interface StorageLocationsSidebarProps {
  activeSection: ExplorerSidebarSection;
  usage: StorageUsageSummary | null;
  favoritesCount: number;
  recentCount: number;
  overallStatusLabel: string;
  hasRevoked: boolean;
  allFilesGranted?: boolean;
  onSelectSection: (section: ExplorerSidebarSection) => void;
}

export function StorageLocationsSidebar({
  activeSection,
  usage,
  favoritesCount,
  recentCount,
  overallStatusLabel,
  hasRevoked,
  allFilesGranted = false,
  onSelectSection,
}: StorageLocationsSidebarProps) {
  const usedPercent =
    usage && usage.totalBytes > 0
      ? Math.min(100, Math.round((usage.usedBytes / usage.totalBytes) * 100))
      : null;

  return (
    <aside className="w-full md:w-48 lg:w-52 shrink-0 border-b md:border-b-0 md:border-r border-slate-200 dark:border-blue-400/20 bg-white/80 dark:bg-[#081029] flex flex-col">
      <nav
        aria-label="Navigasi lokasi penyimpanan"
        className="flex md:flex-col gap-0.5 p-1.5 overflow-x-auto md:overflow-y-auto nexora-scrollbar flex-1"
      >
        {EXPLORER_SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count =
            item.id === 'favorites'
              ? favoritesCount
              : item.id === 'recent'
                ? recentCount
                : 0;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`shrink-0 md:w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-r from-blue-600/20 to-indigo-600/20 text-blue-700 dark:text-sky-200 ring-1 ring-blue-500/35'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-blue-500/12'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0 opacity-85" />
              <span className="truncate flex-1 text-left">{item.label}</span>
              {count > 0 && (
                <span className="hidden md:inline text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {count}
                </span>
              )}
            </button>
          );
        })}

        <div className="hidden md:block my-1.5 border-t border-slate-200 dark:border-blue-400/15" />

        <button
          type="button"
          onClick={() => onSelectSection('all_files')}
          className={`shrink-0 md:w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeSection === 'all_files'
              ? 'bg-gradient-to-r from-emerald-600/20 to-blue-600/20 text-emerald-700 dark:text-emerald-200 ring-1 ring-emerald-500/40'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-blue-500/12'
          }`}
        >
          <HardDrive className={`w-3.5 h-3.5 shrink-0 ${allFilesGranted ? 'text-emerald-500' : 'opacity-85'}`} />
          <span className="truncate flex-1 text-left">File HP (Semua File)</span>
          {allFilesGranted && (
            <span className="hidden md:inline text-[9px] font-semibold text-emerald-600 dark:text-emerald-300">
              ON
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('app_storage')}
          className={`shrink-0 md:w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeSection === 'app_storage'
              ? 'bg-gradient-to-r from-blue-600/20 to-indigo-600/20 text-blue-700 dark:text-sky-200 ring-1 ring-blue-500/35'
              : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-blue-500/12'
          }`}
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0 opacity-85" />
          <span className="truncate flex-1 text-left">App Storage</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectSection('permissions')}
          className={`shrink-0 md:w-full h-8 px-2.5 rounded-lg flex items-center gap-2 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
            activeSection === 'permissions'
              ? 'bg-purple-600/20 text-purple-700 dark:text-purple-200 ring-1 ring-purple-500/40'
              : hasRevoked
                ? 'text-amber-700 dark:text-amber-300 hover:bg-amber-500/12'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-blue-500/12'
          }`}
        >
          {hasRevoked ? (
            <ShieldAlert className="w-3.5 h-3.5 shrink-0 text-amber-500" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
          )}
          <span className="truncate flex-1 text-left">Access Manager</span>
        </button>
      </nav>

      {/* Storage Usage Footer */}
      <div className="hidden md:block p-2.5 border-t border-slate-200 dark:border-blue-400/15 space-y-1.5 text-[10.5px]">
        <div className="flex items-center justify-between text-slate-600 dark:text-slate-300 font-medium">
          <span>Penyimpanan</span>
          {usedPercent !== null ? (
            <span className="font-mono tabular-nums">{usedPercent}%</span>
          ) : (
            <span className="text-slate-500">SAF</span>
          )}
        </div>
        {usage && usage.totalBytes > 0 ? (
          <>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-blue-500 to-purple-500"
                style={{ width: `${usedPercent ?? 0}%` }}
              />
            </div>
            <div className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
              {formatBytes(usage.usedBytes)} / {formatBytes(usage.totalBytes)}
            </div>
          </>
        ) : (
          <div className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
            {overallStatusLabel}
          </div>
        )}
      </div>
    </aside>
  );
}

export interface StorageLocationsHomePanelProps {
  report: StorageLocationsReport;
  grantedFolders: SafGrantedFolderRecord[];
  recentFiles: RecentFileRecord[];
  favorites: string[];
  isNativeAndroid: boolean;
  allFilesGranted?: boolean;
  onOpenAllFiles?: () => void;
  onOpenAllFilesSettings?: () => void;
  onOpenLocation: (locationId: string) => void;
  onOpenGrantedFolder: (folder: SafGrantedFolderRecord) => void;
  onPickFolder: () => void;
  onPickDownloads: () => void;
  onClearAppCache: () => void;
  onOpenPermissions: () => void;
}

export function StorageLocationsHomePanel({
  report,
  grantedFolders,
  recentFiles,
  favorites,
  isNativeAndroid,
  allFilesGranted = false,
  onOpenAllFiles,
  onOpenAllFilesSettings,
  onOpenLocation,
  onOpenGrantedFolder,
  onPickFolder,
  onPickDownloads,
  onClearAppCache,
  onOpenPermissions,
}: StorageLocationsHomePanelProps) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto nexora-scrollbar p-4 sm:p-5 space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-white">
            Lokasi Penyimpanan Android
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Arsitektur 3 lapis: Storage Access Framework (SAF), MediaStore API, dan App Private Storage.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPickDownloads}
            className="h-7 px-2.5 rounded-lg border border-indigo-400/40 bg-indigo-500/12 hover:bg-indigo-500/20 text-indigo-700 dark:text-sky-200 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Downloads
          </button>
          <button
            type="button"
            onClick={onPickFolder}
            className="h-7 px-2.5 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            Pilih Folder
          </button>
        </div>
      </div>

      {/* All Files Access ("Akses semua file" in Android Settings) */}
      <section className={`rounded-xl border p-3.5 flex flex-wrap items-center justify-between gap-3 ${
        allFilesGranted
          ? 'border-emerald-400/40 bg-emerald-500/8'
          : 'border-blue-400/35 bg-blue-500/8'
      }`}>
        <div className="space-y-0.5 min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <HardDrive className={`w-4 h-4 shrink-0 ${allFilesGranted ? 'text-emerald-500' : 'text-blue-500'}`} />
            <span>Akses Semua File HP ({allFilesGranted ? 'Aktif' : 'Belum Aktif'})</span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {allFilesGranted
              ? 'NEXORA diizinkan membaca penyimpanan internal HP langsung dari File Manager.'
              : 'Aktifkan NEXORA di Pengaturan Android → Akses semua file untuk melihat seluruh folder HP langsung di File Manager.'}
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {onOpenAllFilesSettings && (
            <button
              type="button"
              onClick={onOpenAllFilesSettings}
              className="h-7 px-2.5 rounded-lg border border-blue-400/40 bg-white/80 dark:bg-[#0c163a] hover:bg-blue-500/15 text-blue-700 dark:text-sky-200 text-[11px] font-medium cursor-pointer"
            >
              {allFilesGranted ? 'Kelola di Pengaturan' : 'Aktifkan di Pengaturan'}
            </button>
          )}
          {onOpenAllFiles && (
            <button
              type="button"
              onClick={onOpenAllFiles}
              className={`h-7 px-2.5 rounded-lg text-white text-[11px] font-semibold cursor-pointer ${
                allFilesGranted
                  ? 'bg-emerald-600 hover:bg-emerald-500'
                  : 'bg-blue-600 hover:bg-blue-500'
              }`}
            >
              {allFilesGranted ? 'Buka File HP' : 'Lihat Panduan'}
            </button>
          )}
        </div>
      </section>

      {/* Storage Usage Card (when available) */}
      {report.usage && report.usage.totalBytes > 0 && (
        <section className="rounded-xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] p-3.5 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-900 dark:text-white">
              Penggunaan Penyimpanan Perangkat
            </span>
            <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300">
              {formatBytes(report.usage.usedBytes)} terpakai · {formatBytes(report.usage.availableBytes)} tersedia
            </span>
          </div>
          <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-500 via-indigo-500 to-purple-500"
              style={{
                width: `${Math.min(100, Math.round((report.usage.usedBytes / report.usage.totalBytes) * 100))}%`,
              }}
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-500 dark:text-slate-400">
            <span>
              App Files: {formatBytes(report.usage.appFilesBytes)} · Cache: {formatBytes(report.usage.appCacheBytes)} · Temp: {formatBytes(report.usage.appTempBytes)}
            </span>
            {isNativeAndroid && (
              <button
                type="button"
                onClick={onClearAppCache}
                className="text-sky-600 dark:text-sky-400 hover:underline font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <Trash2 className="w-3 h-3" />
                Bersihkan Cache
              </button>
            )}
          </div>
        </section>
      )}

      {/* Accessible Locations Grid */}
      <section className="space-y-2">
        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-sky-300/80">
          Lokasi yang Tersedia
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {report.locations.map((loc) => (
            <button
              key={loc.id}
              type="button"
              onClick={() => onOpenLocation(loc.id)}
              className="p-3 rounded-xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] hover:border-blue-400/55 hover:bg-blue-50/50 dark:hover:bg-[#101e4d] text-left transition-all cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                  {loc.label}
                </span>
                <span className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
                  {loc.backend === 'saf' ? 'SAF' : loc.backend === 'mediastore' ? 'MediaStore' : 'Private'}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {loc.statusNote}
              </p>
              <div className="text-[10.5px] font-medium">
                {loc.accessible ? (
                  <span className="text-emerald-600 dark:text-emerald-400">Dapat Diakses</span>
                ) : (
                  <span className="text-sky-600 dark:text-sky-400">Klik untuk Berikan Izin</span>
                )}
              </div>
            </button>
          ))}
        </div>
      </section>

      {/* User-Granted SAF Folders */}
      {grantedFolders.length > 0 && (
        <section className="space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-sky-300/80">
              Folder Pilihan Pengguna ({grantedFolders.length})
            </h4>
            <button
              type="button"
              onClick={onOpenPermissions}
              className="text-[11px] text-blue-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
            >
              Kelola di Access Manager
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {grantedFolders.map((folder) => (
              <button
                key={folder.uri}
                type="button"
                onClick={() => onOpenGrantedFolder(folder)}
                className="p-2.5 rounded-xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] hover:border-emerald-400/50 flex items-center gap-2.5 text-left transition-colors cursor-pointer"
              >
                <FolderHeart className="w-4 h-4 text-emerald-500 shrink-0" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {folder.name}
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {folder.accessible ? (folder.canWrite ? 'Baca & Tulis' : 'Hanya Baca') : 'Perlu Reauthorize'}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Quick Stats */}
      <div className="grid grid-cols-2 gap-2.5 text-xs">
        <button
          type="button"
          onClick={() => onOpenLocation('recent')}
          className="p-3 rounded-xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] hover:border-blue-400/40 text-left cursor-pointer"
        >
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Recent Files</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums">
            {recentFiles.length} item
          </div>
        </button>
        <button
          type="button"
          onClick={() => onOpenLocation('favorites')}
          className="p-3 rounded-xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] hover:border-blue-400/40 text-left cursor-pointer"
        >
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Favorites</div>
          <div className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 font-mono tabular-nums">
            {favorites.length} item
          </div>
        </button>
      </div>

      {/* Honest Scoped Storage Restriction Notice */}
      <section className="rounded-xl border border-amber-400/35 bg-amber-500/8 p-3 flex items-start gap-2.5 text-[11px] text-amber-800 dark:text-amber-200">
        <Lock className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
        <div className="space-y-1">
          <div className="font-semibold">
            Akses Penyimpanan Android 11+ (SAF &amp; Akses Semua File)
          </div>
          <p className="opacity-90 leading-relaxed">
            Untuk membaca seluruh folder umum di HP, aktifkan{' '}
            <strong>NEXORA</strong> pada menu <strong>Akses semua file</strong> di Pengaturan
            Android. Folder sistem yang dikunci OS seperti{' '}
            <span className="font-mono">Android/data</span> dan{' '}
            <span className="font-mono">Android/obb</span> tetap mengikuti kebijakan privasi Android.
          </p>
        </div>
      </section>
    </div>
  );
}
