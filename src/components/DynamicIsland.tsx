import { useEffect, useState } from 'react';
import {
  BatteryCharging,
  BellOff,
  ChevronDown,
  Lock,
  SlidersHorizontal,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { NexoraLogo } from './NexoraLogo';

interface DynamicIslandProps {
  activeWindowTitle: string | null;
  batteryPercent: number | null;
  batteryCharging: boolean;
  wifiEnabled: boolean;
  airplaneMode: boolean;
  dndEnabled: boolean;
  powerSaverUi: boolean;
  onOpenControlCenter: () => void;
  onLockScreen: () => void;
  onOpenRuntime: () => void;
}

export function DynamicIsland({
  activeWindowTitle,
  batteryPercent,
  batteryCharging,
  wifiEnabled,
  airplaneMode,
  dndEnabled,
  powerSaverUi,
  onOpenControlCenter,
  onLockScreen,
  onOpenRuntime,
}: DynamicIslandProps) {
  const [expanded, setExpanded] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(id);
  }, []);

  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const networkActive = wifiEnabled && !airplaneMode;

  return (
    <div
      style={{ top: 'calc(0.625rem + var(--nexora-safe-top, 0px))' }}
      className={`fixed left-1/2 -translate-x-1/2 z-[9100] pointer-events-none flex-col items-center ${
        activeWindowTitle ? 'hidden sm:flex' : 'flex'
      }`}
    >
      <div className="pointer-events-auto nexora-glass rounded-full border border-blue-400/35 shadow-xl shadow-blue-950/45 transition-all duration-200 overflow-hidden">
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          aria-label="NEXORA Dynamic Island"
          className={`flex items-center gap-2.5 px-3.5 h-8 text-[11px] font-medium text-slate-900 dark:text-slate-100 hover:bg-blue-500/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-full ${
            expanded ? 'min-w-[280px] sm:min-w-[330px] justify-between' : 'max-w-[90vw]'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <NexoraLogo size="sm" className="w-4 h-4 shrink-0" />
            <span className="font-semibold tracking-tight truncate">
              {activeWindowTitle ?? 'NEXORA Desktop'}
            </span>
          </span>

          <span className="flex items-center gap-2 shrink-0 text-slate-600 dark:text-slate-300 tabular-nums">
            {dndEnabled && <BellOff className="w-3 h-3 text-violet-400" />}
            {powerSaverUi && <Zap className="w-3 h-3 text-emerald-400" />}
            {networkActive ? (
              <Wifi className="w-3 h-3 text-sky-400" />
            ) : (
              <WifiOff className="w-3 h-3 text-amber-400" />
            )}
            {batteryPercent !== null && (
              <span className="hidden sm:inline-flex items-center gap-0.5 font-mono text-[10px]">
                {batteryCharging && <BatteryCharging className="w-3 h-3 text-emerald-400" />}
                {batteryPercent}%
              </span>
            )}
            <span className="font-mono text-[10px] font-semibold">{timeStr}</span>
            <ChevronDown
              className={`w-3 h-3 transition-transform duration-200 ${
                expanded ? 'rotate-180 text-sky-400' : 'opacity-65'
              }`}
            />
          </span>
        </button>

        {expanded && (
          <div className="px-3.5 pb-3 pt-1.5 border-t border-blue-400/20 flex items-center justify-between gap-2 animate-nexora-fade">
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-wider text-sky-600 dark:text-sky-300 font-semibold">
                ARM64 · API 29 Non-Root
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 truncate">
                NEXORA Desktop · Aplikasi Bawaan Siap
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenRuntime();
                }}
                className="h-7 px-2.5 rounded-lg bg-violet-500/20 hover:bg-violet-500/35 border border-violet-400/30 text-[10px] font-medium text-violet-700 dark:text-violet-200 transition-colors whitespace-nowrap"
              >
                Settings
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onOpenControlCenter();
                }}
                aria-label="Buka Control Center dari Dynamic Island"
                className="h-7 w-7 rounded-lg bg-blue-500/20 hover:bg-blue-500/35 border border-blue-400/30 flex items-center justify-center text-blue-700 dark:text-sky-200 transition-colors"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setExpanded(false);
                  onLockScreen();
                }}
                aria-label="Kunci layar dari Dynamic Island"
                className="h-7 w-7 rounded-lg bg-slate-500/15 hover:bg-slate-500/30 border border-white/15 flex items-center justify-center text-slate-700 dark:text-slate-200 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
