import { useEffect, useState } from 'react';
import {
  Battery,
  BatteryCharging,
  Bluetooth,
  Lock,
  RefreshCw,
  Wifi,
  WifiOff,
  Zap,
} from 'lucide-react';
import { formatIndonesianFullDate } from '../utils/calendar';

interface DesktopWidgetsProps {
  showClockWidget: boolean;
  showStatusWidget: boolean;
  batteryPercent: number | null;
  batteryCharging: boolean;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  airplaneMode: boolean;
  brightnessPercent: number;
  powerSaverUi: boolean;
  isLightWallpaper: boolean;
  onRefreshDesktop: () => void;
  onOpenControlCenter: () => void;
  onLockScreen: () => void;
}

export function DesktopWidgets({
  showClockWidget,
  showStatusWidget,
  batteryPercent,
  batteryCharging,
  wifiEnabled,
  bluetoothEnabled,
  airplaneMode,
  brightnessPercent,
  powerSaverUi,
  isLightWallpaper,
  onRefreshDesktop,
  onOpenControlCenter,
  onLockScreen,
}: DesktopWidgetsProps) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(id);
  }, []);

  if (!showClockWidget && !showStatusWidget) return null;

  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const networkOn = wifiEnabled && !airplaneMode;
  const btOn = bluetoothEnabled && !airplaneMode;

  return (
    <aside
      aria-label="Widget Desktop NEXORA"
      className="hidden md:flex fixed top-14 right-5 z-[10] flex-col gap-3 w-[236px] pointer-events-none"
    >
      {showClockWidget && (
        <div className="pointer-events-auto nexora-glass-soft rounded-2xl p-4 text-right transition-transform duration-200 hover:-translate-y-0.5">
          <div
            className={`text-[44px] font-semibold leading-none tracking-tight tabular-nums ${
              isLightWallpaper
                ? 'text-slate-900'
                : 'text-white drop-shadow-[0_4px_16px_rgba(56,189,248,0.28)]'
            }`}
          >
            {timeStr}
          </div>
          <div
            className={`text-xs mt-1.5 font-medium ${
              isLightWallpaper ? 'text-slate-700' : 'text-blue-100/85'
            }`}
          >
            {formatIndonesianFullDate(now)}
          </div>
          <div className="mt-3 pt-2.5 border-t border-white/15 flex items-center justify-between text-[11px]">
            <span
              className={`font-mono ${
                isLightWallpaper ? 'text-slate-700' : 'text-sky-300'
              }`}
            >
              ARM64 · API 29
            </span>
            <span
              className={`inline-flex items-center gap-1 ${
                isLightWallpaper ? 'text-slate-700' : 'text-slate-200'
              }`}
            >
              {networkOn ? (
                <Wifi className="w-3.5 h-3.5 text-sky-400" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-400" />
              )}
              {batteryPercent !== null ? `${batteryPercent}%` : 'Host'}
            </span>
          </div>
        </div>
      )}

      {showStatusWidget && (
        <div className="pointer-events-auto nexora-glass-soft rounded-2xl p-3.5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span
              className={`text-[11px] font-semibold uppercase tracking-wider ${
                isLightWallpaper ? 'text-slate-700' : 'text-blue-200/85'
              }`}
            >
              Status Sistem
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onRefreshDesktop}
                aria-label="Segarkan Desktop"
                title="Segarkan Desktop"
                className="h-6 w-6 rounded-md hover:bg-white/15 flex items-center justify-center text-sky-400 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={onLockScreen}
                aria-label="Kunci Layar"
                title="Kunci Layar"
                className="h-6 w-6 rounded-md hover:bg-white/15 flex items-center justify-center text-violet-300 transition-colors"
              >
                <Lock className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 text-[11px]">
            <button
              type="button"
              onClick={onOpenControlCenter}
              className="rounded-xl px-2.5 py-2 bg-white/10 hover:bg-blue-500/20 border border-white/10 flex items-center gap-2 text-left transition-colors"
            >
              {networkOn ? (
                <Wifi className="w-3.5 h-3.5 text-sky-400 shrink-0" />
              ) : (
                <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              )}
              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                {networkOn ? 'Wi-Fi On' : 'Offline'}
              </span>
            </button>
            <button
              type="button"
              onClick={onOpenControlCenter}
              className="rounded-xl px-2.5 py-2 bg-white/10 hover:bg-violet-500/20 border border-white/10 flex items-center gap-2 text-left transition-colors"
            >
              <Bluetooth
                className={`w-3.5 h-3.5 shrink-0 ${btOn ? 'text-blue-400' : 'text-slate-400'}`}
              />
              <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                {btOn ? 'BT On' : 'BT Off'}
              </span>
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] pt-1 border-t border-white/10">
            <span className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 tabular-nums">
              {batteryCharging ? (
                <BatteryCharging className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Battery className="w-3.5 h-3.5 text-sky-400" />
              )}
              {batteryPercent !== null ? `${batteryPercent}%` : 'Web Host'}
            </span>
            <span className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300 font-mono tabular-nums">
              {powerSaverUi && <Zap className="w-3 h-3 text-emerald-400" />}
              {brightnessPercent}%
            </span>
          </div>
        </div>
      )}
    </aside>
  );
}
