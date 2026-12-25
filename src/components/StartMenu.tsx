import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Box,
  ChevronRight,
  Grid,
  List,
  Lock,
  Moon,
  Power,
  RotateCcw,
  Search,
  Sun,
  User,
} from 'lucide-react';
import { ANDROID_INTENT_APPS, APP_MAP, BUILT_IN_START_APPS } from '../data/desktopApps';
import type { AppId, SettingsSectionId, ThemeMode } from '../data/types';
import {
  createInstallId,
  executeWindowsPackageViaBridge,
  inspectWindowsPackageBytes,
  loadInstalledWindowsApps,
  markInstalledWindowsAppLaunched,
} from '../utils/windowsInstaller';
import { AppIcon } from './AppIcon';

interface StartMenuProps {
  isOpen: boolean;
  theme: ThemeMode;
  recentAppIds: string[];
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  onOpenSettings?: (section?: SettingsSectionId) => void;
  onAppContextMenu?: (appId: AppId, x: number, y: number) => void;
  onToggleTheme: () => void;
  onLockScreen: () => void;
  onRefreshDesktop: () => void;
  onClose: () => void;
}

export function StartMenu({
  isOpen,
  theme,
  recentAppIds,
  onLaunchApp,
  onOpenSettings,
  onAppContextMenu,
  onToggleTheme,
  onLockScreen,
  onRefreshDesktop,
  onClose,
}: StartMenuProps) {
  const [query, setQuery] = useState('');
  const [allAppsMode, setAllAppsMode] = useState(false);
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [powerOpen, setPowerOpen] = useState(false);

  const visibleApps = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = BUILT_IN_START_APPS.filter(
      (app) =>
        !q ||
        app.name.toLowerCase().includes(q) ||
        app.category.toLowerCase().includes(q) ||
        app.description.toLowerCase().includes(q)
    );
    return allAppsMode
      ? [...list].sort((a, b) => a.name.localeCompare(b.name))
      : list;
  }, [query, allAppsMode]);

  const recommendedApps = useMemo(() => {
    const allowed = new Set(BUILT_IN_START_APPS.map((a) => a.id));
    return recentAppIds
      .filter((id): id is AppId => allowed.has(id as AppId))
      .slice(0, 4)
      .map((id) => APP_MAP[id]);
  }, [recentAppIds]);

  const installedWindowsApps = useMemo(() => {
    if (!isOpen) return [];
    const q = query.trim().toLowerCase();
    return loadInstalledWindowsApps().filter(
      (app) => !q || app.name.toLowerCase().includes(q) || app.fileName.toLowerCase().includes(q)
    );
  }, [isOpen, query]);

  if (!isOpen) return null;

  const openApp = (id: AppId) => {
    onLaunchApp(id);
    setQuery('');
    setPowerOpen(false);
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-label="NEXORA Start Menu"
      className="fixed bottom-16 left-1/2 -translate-x-1/2 w-[min(96vw,680px)] max-h-[min(82vh,620px)] z-[9500] flex flex-col rounded-3xl nexora-glass overflow-hidden animate-nexora-pop text-slate-900 dark:text-slate-100"
    >
      {/* Search Bar */}
      <div className="p-4 pb-3 border-b border-blue-400/15">
        <div className="relative">
          <Search
            className="w-4 h-4 text-sky-500 dark:text-sky-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search apps..."
            aria-label="Search built-in applications"
            className="w-full h-10 pl-10 pr-4 rounded-full bg-white/85 dark:bg-[#070e28]/90 border border-slate-300/70 dark:border-blue-400/30 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 min-h-0 overflow-y-auto px-5 py-4 space-y-5 nexora-scrollbar">
        {/* Section Header */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {allAppsMode && (
              <button
                type="button"
                onClick={() => setAllAppsMode(false)}
                className="h-7 px-2 rounded-lg hover:bg-blue-500/15 text-xs font-medium inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back
              </button>
            )}
            <h3 className="text-xs font-semibold text-slate-800 dark:text-blue-100">
              {allAppsMode ? 'All Apps (A–Z)' : 'Apps'}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-white/5 border border-slate-300/50 dark:border-blue-400/20">
              <button
                type="button"
                onClick={() => setViewMode('grid')}
                aria-label="Grid view"
                className={`w-7 h-6 rounded flex items-center justify-center ${
                  viewMode === 'grid' ? 'nexora-accent-btn text-white' : 'text-slate-500'
                }`}
              >
                <Grid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('list')}
                aria-label="List view"
                className={`w-7 h-6 rounded flex items-center justify-center ${
                  viewMode === 'list' ? 'nexora-accent-btn text-white' : 'text-slate-500'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
            {!allAppsMode && (
              <button
                type="button"
                onClick={() => setAllAppsMode(true)}
                className="h-7 px-2.5 rounded-lg bg-slate-200/70 dark:bg-white/8 hover:bg-blue-500/15 text-xs font-medium inline-flex items-center gap-0.5 whitespace-nowrap"
              >
                All Apps
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Apps Grid / List */}
        {visibleApps.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400 py-8 text-center">
            Tidak ada aplikasi yang cocok dengan pencarian Anda.
          </p>
        ) : viewMode === 'grid' ? (
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {visibleApps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => openApp(app.id)}
                onContextMenu={(e) => {
                  if (!onAppContextMenu) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onAppContextMenu(app.id, e.clientX, e.clientY);
                }}
                className="flex flex-col items-center gap-2 py-3 px-2 rounded-2xl hover:bg-blue-500/15 active:scale-95 border border-transparent hover:border-blue-400/25 transition-all"
              >
                <AppIcon appId={app.id} size="lg" />
                <span className="text-[11px] font-medium text-center leading-tight line-clamp-2">
                  {app.shortName}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <div className="space-y-1">
            {visibleApps.map((app) => (
              <button
                key={app.id}
                type="button"
                onClick={() => openApp(app.id)}
                onContextMenu={(e) => {
                  if (!onAppContextMenu) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onAppContextMenu(app.id, e.clientX, e.clientY);
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-blue-500/15 flex items-center gap-3 text-left transition-colors"
              >
                <AppIcon appId={app.id} size="md" />
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold truncate">{app.name}</div>
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                    {app.category}
                  </div>
                </div>
              </button>
            ))}
          </div>
        )}

        {/* Recommended Section */}
        {!query.trim() && !allAppsMode && recommendedApps.length > 0 && (
          <section className="pt-3 border-t border-blue-400/15 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-blue-100">
              Recommended
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {recommendedApps.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => openApp(app.id)}
                  onContextMenu={(e) => {
                    if (!onAppContextMenu) return;
                    e.preventDefault();
                    e.stopPropagation();
                    onAppContextMenu(app.id, e.clientX, e.clientY);
                  }}
                  className="p-2.5 rounded-xl hover:bg-blue-500/15 flex items-center gap-3 text-left transition-colors"
                >
                  <AppIcon appId={app.id} size="md" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{app.name}</div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                      {app.category}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Separated Installed Android Apps section */}
        {!query.trim() && !allAppsMode && (
          <section className="pt-3 border-t border-blue-400/15 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800 dark:text-blue-100">
                Installed Android Apps
              </h3>
              <button
                type="button"
                onClick={() => openApp('appstore')}
                className="text-[10.5px] text-sky-600 dark:text-sky-300 hover:underline"
              >
                App Library
              </button>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
              {ANDROID_INTENT_APPS.map((app) => (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => openApp(app.id)}
                  className="flex flex-col items-center gap-1.5 py-2.5 px-2 rounded-2xl hover:bg-blue-500/15 border border-transparent hover:border-blue-400/25 transition-all"
                >
                  <AppIcon appId={app.id} size="md" />
                  <span className="text-[10.5px] font-medium text-center leading-tight line-clamp-1">
                    {app.shortName}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Installed Windows Apps (only shown when genuinely installed via Wine runtime) */}
        {!allAppsMode && installedWindowsApps.length > 0 && (
          <section className="pt-3 border-t border-blue-400/15 space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-800 dark:text-blue-100">
              Installed Windows Apps
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {installedWindowsApps.map((winApp) => (
                <button
                  key={winApp.id}
                  type="button"
                  onClick={() => {
                    const inspection = inspectWindowsPackageBytes(
                      winApp.fileName,
                      0,
                      new Uint8Array(0),
                      winApp.installPath
                    );
                    executeWindowsPackageViaBridge(inspection, 'run', createInstallId());
                    markInstalledWindowsAppLaunched(winApp.id);
                    onClose();
                  }}
                  className="p-2.5 rounded-xl hover:bg-sky-500/15 border border-transparent hover:border-sky-400/25 flex items-center gap-2.5 text-left transition-colors"
                >
                  <div className="w-8 h-8 rounded-lg bg-[#1f2024] border border-white/10 flex items-center justify-center shrink-0">
                    <Box className="w-4 h-4 text-[#4cc2ff]" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold truncate">{winApp.name}</div>
                    <div className="text-[10px] text-slate-500 dark:text-sky-300/80 truncate">
                      Wine · {winApp.architecture}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Separated Windows Environment Status */}
        {!query.trim() && !allAppsMode && (
          <section className="pt-3 border-t border-blue-400/15 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-800 dark:text-blue-100">Windows Environment:</span>{' '}
              Wine / Box64 / DXVK / Mesa Turnip (buka Runtime Manager untuk cek kesiapan).
            </div>
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setPowerOpen(false);
                onClose();
                if (onOpenSettings) {
                  onOpenSettings('runtime');
                } else {
                  onLaunchApp('runtime');
                }
              }}
              className="px-2.5 py-1 rounded-lg bg-violet-500/15 hover:bg-violet-500/25 border border-violet-400/30 text-violet-700 dark:text-violet-200 font-medium whitespace-nowrap"
            >
              Runtime &amp; Components
            </button>
          </section>
        )}
      </div>

      {/* Footer: User Profile + Theme + Power Button */}
      <footer className="relative px-5 py-3 border-t border-blue-400/20 bg-slate-100/60 dark:bg-[#050b22]/80 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full nexora-accent-btn flex items-center justify-center text-white shrink-0">
            <User className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-semibold truncate">NEXORA User</div>
            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
              ARM64 Desktop
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle theme"
            className="w-9 h-9 rounded-xl hover:bg-blue-500/15 flex items-center justify-center text-slate-700 dark:text-slate-200"
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-indigo-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setPowerOpen((v) => !v)}
            aria-label="Power menu"
            aria-expanded={powerOpen}
            className="w-9 h-9 rounded-xl hover:bg-rose-500/15 flex items-center justify-center text-slate-700 dark:text-slate-200"
          >
            <Power className="w-4 h-4 text-rose-400" />
          </button>

          {powerOpen && (
            <div className="absolute bottom-11 right-0 w-44 rounded-2xl p-1.5 bg-white dark:bg-[#0c163a] border border-slate-300 dark:border-blue-400/30 shadow-2xl space-y-0.5 text-xs animate-nexora-fade">
              <button
                type="button"
                onClick={() => {
                  setPowerOpen(false);
                  onClose();
                  onLockScreen();
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-blue-500/15 flex items-center gap-2 text-left"
              >
                <Lock className="w-3.5 h-3.5 text-sky-400" />
                Lock Screen
              </button>
              <button
                type="button"
                onClick={() => {
                  setPowerOpen(false);
                  onRefreshDesktop();
                  onClose();
                }}
                className="w-full px-3 py-2 rounded-xl hover:bg-blue-500/15 flex items-center gap-2 text-left"
              >
                <RotateCcw className="w-3.5 h-3.5 text-violet-400" />
                Restart Shell
              </button>
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
