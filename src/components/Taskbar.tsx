import { useState } from 'react';
import { useVisibilityClock } from '../utils/useVisibilityClock';
import {
  Battery,
  BatteryCharging,
  Bluetooth,
  Layers,
  Lock,
  Search,
  SlidersHorizontal,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type {
  AppId,
  TaskbarAlignment,
  TaskbarIconSize,
  ThemeMode,
  WindowInstance,
} from '../data/types';
import { DESKTOP_APPS } from '../data/desktopApps';
import { AppIcon } from './AppIcon';
import { NexoraLogo } from './NexoraLogo';
import { detectActualRuntimeArchitecture } from '../utils/dynamicRuntimeManifest';

interface TaskbarProps {
  windows: WindowInstance[];
  activeWindowId: string | null;
  startMenuOpen: boolean;
  calendarOpen: boolean;
  controlCenterOpen: boolean;
  switcherOpen: boolean;
  unreadNotifications: number;
  alignment: TaskbarAlignment;
  autoHide: boolean;
  taskbarOpacity: number;
  iconSize: TaskbarIconSize;
  showClockSeconds: boolean;
  showDate: boolean;
  clock24Hour: boolean;
  showRunningIndicators: boolean;
  pinnedAppIds: AppId[];
  theme: ThemeMode;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  airplaneMode: boolean;
  volumePercent: number;
  batteryPercent: number | null;
  batteryCharging: boolean;
  onToggleStartMenu: () => void;
  onOpenSearch: () => void;
  onToggleSwitcher: () => void;
  onClickApp: (appId: AppId) => void;
  onAppContextMenu?: (appId: AppId, x: number, y: number) => void;
  onToggleWindow: (windowId: string) => void;
  onToggleCalendar: () => void;
  onToggleControlCenter: () => void;
  onLockScreen: () => void;
  onShowDesktop: () => void;
}

export function Taskbar({
  windows,
  activeWindowId,
  startMenuOpen,
  calendarOpen,
  controlCenterOpen,
  switcherOpen,
  unreadNotifications,
  alignment,
  autoHide,
  taskbarOpacity,
  iconSize,
  showClockSeconds,
  showDate,
  clock24Hour,
  showRunningIndicators,
  pinnedAppIds,
  theme: _theme,
  wifiEnabled,
  bluetoothEnabled,
  airplaneMode,
  volumePercent,
  batteryPercent,
  batteryCharging,
  onToggleStartMenu,
  onOpenSearch,
  onToggleSwitcher,
  onClickApp,
  onAppContextMenu,
  onToggleWindow,
  onToggleCalendar,
  onToggleControlCenter,
  onLockScreen,
  onShowDesktop,
}: TaskbarProps) {
  const now = useVisibilityClock({ tickSeconds: showClockSeconds });
  const [hovered, setHovered] = useState(false);

  const pinnedIds = pinnedAppIds;
  const runningUnpinned = windows
    .map((w) => w.appId)
    .filter((id) => !pinnedIds.includes(id));
  const taskbarAppIds = Array.from(new Set([...pinnedIds, ...runningUnpinned]));

  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    ...(showClockSeconds ? { second: '2-digit' } : {}),
    hour12: !clock24Hour,
  });
  const dateStr = now.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const keepVisible =
    !autoHide || hovered || startMenuOpen || calendarOpen || controlCenterOpen || switcherOpen;
  const wifiOn = wifiEnabled && !airplaneMode;
  const btOn = bluetoothEnabled && !airplaneMode;

  return (
    <div
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{
        paddingBottom: 'var(--nexora-safe-bottom, 0px)',
        paddingLeft: 'var(--nexora-safe-left, 0px)',
        paddingRight: 'var(--nexora-safe-right, 0px)',
      }}
      className="fixed bottom-0 left-0 right-0 z-[9000] pointer-events-none"
    >
      {/* Thin hover trigger strip when auto-hide is active */}
      {autoHide && !keepVisible && (
        <div
          aria-hidden="true"
          className="h-3 w-full pointer-events-auto cursor-pointer flex items-end justify-center pb-1"
        >
          <span className="w-24 h-1 rounded-full bg-sky-400/50" />
        </div>
      )}

      <footer
        aria-label="NEXORA Taskbar"
        style={{ opacity: Math.min(1, Math.max(0.45, taskbarOpacity / 100)) }}
        className={`pointer-events-auto ${
          iconSize === 'lg' ? 'h-14' : iconSize === 'sm' ? 'h-11' : 'h-12'
        } mx-0 sm:mx-2 sm:mb-1.5 sm:rounded-2xl nexora-glass flex items-center justify-between px-2 gap-1.5 transition-transform duration-200 ${
          keepVisible ? 'translate-y-0' : 'translate-y-[120%]'
        }`}
      >
        {/* Left brand badge when centered */}
        <div
          className={
            alignment === 'center'
              ? 'hidden lg:flex items-center gap-2 pl-1.5 w-48 shrink-0'
              : 'hidden'
          }
        >
          <NexoraLogo size="sm" />
          <div className="leading-tight min-w-0">
            <div className="text-[11px] font-bold tracking-wide text-slate-900 dark:text-white">
              NEXORA
            </div>
            <div className="text-[9px] font-mono text-sky-600 dark:text-sky-300 truncate">
              {detectActualRuntimeArchitecture().bottomBarLabel}
            </div>
          </div>
        </div>

        {/* Center/Left App Dock */}
        <nav
          aria-label="Taskbar applications"
          className={`flex items-center gap-1 min-w-0 overflow-x-auto nexora-scrollbar ${
            alignment === 'center' ? 'flex-1 lg:flex-initial lg:mx-auto' : 'flex-1 mr-auto'
          }`}
        >
          <button
            type="button"
            onClick={onToggleStartMenu}
            aria-label="Open Start Menu"
            aria-expanded={startMenuOpen}
            className={`h-9 px-2.5 rounded-xl flex items-center gap-1.5 transition-all shrink-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              startMenuOpen
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-md shadow-blue-600/35'
                : 'text-slate-900 dark:text-slate-100 hover:bg-blue-500/15'
            }`}
          >
            <NexoraLogo size="sm" className="w-4 h-4" />
            <span className="hidden sm:inline text-xs font-bold tracking-tight whitespace-nowrap">
              NEXORA
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Search apps and source files"
            className="h-9 px-2.5 rounded-xl flex items-center gap-1.5 bg-slate-200/60 dark:bg-white/5 hover:bg-blue-500/15 border border-slate-300/40 dark:border-white/10 text-slate-600 dark:text-slate-300 transition-all shrink-0"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden xl:inline text-[11px] text-slate-500 dark:text-slate-400 pr-2">
              Search
            </span>
          </button>

          {windows.length > 0 && (
            <button
              type="button"
              onClick={onToggleSwitcher}
              aria-label="Switch open windows"
              aria-expanded={switcherOpen}
              title="Pengalih Jendela (Alt+Tab)"
              className={`hidden sm:flex h-9 w-9 rounded-xl items-center justify-center transition-all shrink-0 ${
                switcherOpen
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-blue-500/15'
              }`}
            >
              <Layers className="w-4 h-4" />
            </button>
          )}

          <span
            className="w-px h-5 bg-blue-400/25 mx-0.5 shrink-0"
            aria-hidden="true"
          />

          {taskbarAppIds.map((appId) => {
            const appMeta = DESKTOP_APPS.find((a) => a.id === appId);
            if (!appMeta) return null;
            const win = windows.find((w) => w.appId === appId);
            const isOpen = Boolean(win);
            const isFocused = Boolean(win && win.id === activeWindowId && !win.isMinimized);

            return (
              <button
                key={appId}
                type="button"
                onClick={() => (win ? onToggleWindow(win.id) : onClickApp(appId))}
                onContextMenu={(e) => {
                  if (!onAppContextMenu) return;
                  e.preventDefault();
                  e.stopPropagation();
                  onAppContextMenu(appId, e.clientX, e.clientY);
                }}
                aria-label={isOpen ? `${appMeta.name} (running)` : `Open ${appMeta.name}`}
                title={appMeta.name}
                className={`relative ${
                  iconSize === 'lg' ? 'h-11 px-2.5' : iconSize === 'sm' ? 'h-8 px-1.5' : 'h-9 px-2'
                } rounded-xl flex items-center gap-1.5 transition-all duration-150 shrink-0 hover:-translate-y-0.5 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  isFocused
                    ? 'bg-blue-500/20 ring-1 ring-sky-400/35'
                    : 'hover:bg-blue-500/12'
                }`}
              >
                <AppIcon appId={appId} size={iconSize === 'lg' ? 'md' : 'sm'} />
                {isOpen && showRunningIndicators && (
                  <span
                    aria-hidden="true"
                    className={`absolute bottom-0.5 left-1/2 -translate-x-1/2 h-0.5 rounded-full transition-all ${
                      isFocused
                        ? 'w-5 bg-gradient-to-r from-sky-400 to-violet-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]'
                        : 'w-2 bg-slate-400 dark:bg-slate-400/70'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </nav>

        {/* System Tray matching reference bottom-right */}
        <div className="flex items-center gap-0.5 shrink-0 lg:w-56 justify-end">
          <button
            type="button"
            onClick={onToggleControlCenter}
            aria-label="Open Control Center"
            aria-expanded={controlCenterOpen}
            title="Control Center & Status Sistem"
            className={`relative h-9 px-2 rounded-xl flex items-center gap-1.5 transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              controlCenterOpen
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'text-slate-700 dark:text-slate-200 hover:bg-blue-500/15'
            }`}
          >
            {wifiOn ? (
              <Wifi
                className={`w-3.5 h-3.5 ${
                  controlCenterOpen ? 'text-white' : 'text-sky-600 dark:text-sky-400'
                }`}
              />
            ) : (
              <WifiOff
                className={`w-3.5 h-3.5 ${
                  controlCenterOpen ? 'text-amber-100' : 'text-amber-600 dark:text-amber-400'
                }`}
              />
            )}
            <Bluetooth
              className={`hidden sm:inline w-3.5 h-3.5 ${
                controlCenterOpen
                  ? btOn
                    ? 'text-white'
                    : 'text-white/45'
                  : btOn
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'opacity-40'
              }`}
            />
            {volumePercent === 0 ? (
              <VolumeX
                className={`hidden sm:inline w-3.5 h-3.5 ${
                  controlCenterOpen ? 'text-white/70' : 'opacity-60'
                }`}
              />
            ) : (
              <Volume2
                className={`hidden sm:inline w-3.5 h-3.5 ${
                  controlCenterOpen ? 'text-white' : 'text-violet-600 dark:text-violet-400'
                }`}
              />
            )}
            <span className="hidden md:inline-flex items-center gap-0.5 text-[10px] font-mono tabular-nums">
              {batteryCharging ? (
                <BatteryCharging
                  className={`w-3.5 h-3.5 ${
                    controlCenterOpen ? 'text-emerald-100' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
              ) : (
                <Battery
                  className={`w-3.5 h-3.5 ${
                    controlCenterOpen ? 'text-white' : 'text-sky-600 dark:text-sky-300'
                  }`}
                />
              )}
              {batteryPercent !== null ? `${batteryPercent}%` : ''}
            </span>
            <SlidersHorizontal className="w-3.5 h-3.5 sm:hidden" />
            {unreadNotifications > 0 && !controlCenterOpen && (
              <span
                aria-label={`${unreadNotifications} notifikasi belum dibaca`}
                className="absolute -top-0.5 -right-0.5 min-w-[14px] h-[14px] px-0.5 rounded-full bg-violet-500 text-white text-[9px] font-semibold leading-[14px] text-center tabular-nums"
              >
                {unreadNotifications > 9 ? '9+' : unreadNotifications}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onLockScreen}
            aria-label="Kunci Layar"
            title="Lockscreen Minimalis"
            className="hidden sm:flex h-9 w-8 rounded-xl items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-blue-500/15 transition-colors"
          >
            <Lock className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onToggleCalendar}
            aria-label="Open Clock and Calendar"
            aria-expanded={calendarOpen}
            title="Jam & Kalender"
            className={`h-9 px-2 rounded-xl flex flex-col items-end justify-center leading-tight transition-all shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              calendarOpen
                ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white'
                : 'hover:bg-blue-500/15 text-slate-900 dark:text-slate-100'
            }`}
          >
            <span className="text-[11px] font-semibold tabular-nums whitespace-nowrap">
              {timeStr}
            </span>
            {showDate && (
              <span
                className={`hidden sm:inline text-[9px] tabular-nums whitespace-nowrap ${
                  calendarOpen ? 'text-blue-100' : 'text-slate-500 dark:text-slate-300/80'
                }`}
              >
                {dateStr}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onShowDesktop}
            aria-label="Show Desktop"
            title="Show Desktop"
            className="hidden sm:block w-1.5 h-7 rounded-full hover:bg-sky-400/50 bg-blue-400/25 transition-colors shrink-0 ml-0.5"
          />
        </div>
      </footer>
    </div>
  );
}
