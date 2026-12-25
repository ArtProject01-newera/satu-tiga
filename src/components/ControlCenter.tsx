import { useState } from 'react';
import {
  BatteryCharging,
  Bell,
  BellOff,
  Bluetooth,
  CircleDot,
  Moon,
  Pencil,
  Plane,
  Settings,
  Signal,
  Sun,
  Volume2,
  VolumeX,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
import type { DesktopSettings } from '../data/types';
import { NexoraLogo } from './NexoraLogo';
import type { DesktopNotification } from './NotificationCenter';

interface ControlCenterProps {
  isOpen: boolean;
  settings: DesktopSettings;
  notifications: DesktopNotification[];
  batteryPercent: number | null;
  batteryCharging: boolean;
  screenRecordNotice: string | null;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onTriggerScreenRecord: () => void;
  onDismissNotification: (id: string) => void;
  onClearNotifications: () => void;
  onOpenSettings: () => void;
  onClose: () => void;
}

export function ControlCenter({
  isOpen,
  settings,
  notifications,
  batteryPercent,
  batteryCharging,
  screenRecordNotice,
  onUpdateSettings,
  onTriggerScreenRecord,
  onDismissNotification,
  onClearNotifications,
  onOpenSettings,
  onClose,
}: ControlCenterProps) {
  const [tab, setTab] = useState<'controls' | 'notifications'>('controls');
  const [editingWidgets, setEditingWidgets] = useState(false);

  if (!isOpen) return null;

  const wifiActive = settings.wifiEnabled && !settings.airplaneMode;
  const btActive = settings.bluetoothEnabled && !settings.airplaneMode;
  const dataActive = settings.mobileDataEnabled && !settings.airplaneMode;

  return (
    <div
      role="dialog"
      aria-label="NEXORA Control Center"
      className="fixed bottom-16 right-3 w-[min(calc(100vw-1.5rem),372px)] max-h-[min(82vh,640px)] z-[9500] flex flex-col rounded-3xl nexora-glass overflow-hidden animate-nexora-slide-right text-slate-900 dark:text-slate-100"
    >
      {/* Header matching reference Panel 02 */}
      <div className="px-4 py-3.5 border-b border-blue-400/20 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <NexoraLogo size="md" />
          <div className="min-w-0">
            <div className="text-sm font-semibold tracking-tight leading-none">
              NEXORA
            </div>
            <div className="text-[10px] font-mono text-sky-600 dark:text-sky-300 mt-1">
              v1.0.0 · ARM64 API 29
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setEditingWidgets((v) => !v)}
            aria-label="Atur Widget Desktop"
            title="Atur Widget Desktop"
            className={`h-8 w-8 rounded-full flex items-center justify-center border transition-colors ${
              editingWidgets
                ? 'bg-violet-600 border-violet-400 text-white'
                : 'bg-white/10 border-white/15 hover:bg-white/20'
            }`}
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenSettings();
            }}
            aria-label="Buka Pengaturan"
            title="Buka Pengaturan"
            className="h-8 w-8 rounded-full bg-white/10 border border-white/15 hover:bg-white/20 flex items-center justify-center transition-colors"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Mode Switch Tabs */}
      <div className="px-4 pt-2.5 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTab('controls')}
          className={`flex-1 h-8 rounded-xl text-xs font-medium transition-all ${
            tab === 'controls'
              ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-md shadow-blue-600/30'
              : 'bg-slate-200/60 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300'
          }`}
        >
          Kontrol Cepat
        </button>
        <button
          type="button"
          onClick={() => setTab('notifications')}
          className={`flex-1 h-8 rounded-xl text-xs font-medium transition-all inline-flex items-center justify-center gap-1.5 ${
            tab === 'notifications'
              ? 'bg-gradient-to-r from-blue-600 to-violet-600 text-white shadow-md shadow-blue-600/30'
              : 'bg-slate-200/60 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300'
          }`}
        >
          <Bell className="w-3.5 h-3.5" />
          Notifikasi ({notifications.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4 nexora-scrollbar">
        {tab === 'controls' ? (
          <>
            {/* Top 4 Connectivity Tiles */}
            <div className="grid grid-cols-4 gap-2">
              <QuickRoundTile
                active={wifiActive}
                activeClass="bg-gradient-to-br from-sky-400 to-blue-600 border-sky-300/60 text-white shadow-lg shadow-blue-500/35"
                icon={<Wifi className="w-4 h-4" />}
                label="Wi-Fi"
                sub={wifiActive ? 'On' : 'Off'}
                onClick={() =>
                  onUpdateSettings({
                    wifiEnabled: !settings.wifiEnabled,
                    airplaneMode: false,
                  })
                }
              />
              <QuickRoundTile
                active={btActive}
                activeClass="bg-gradient-to-br from-blue-500 to-indigo-600 border-blue-300/60 text-white shadow-lg shadow-indigo-500/35"
                icon={<Bluetooth className="w-4 h-4" />}
                label="Bluetooth"
                sub={btActive ? 'On' : 'Off'}
                onClick={() =>
                  onUpdateSettings({
                    bluetoothEnabled: !settings.bluetoothEnabled,
                    airplaneMode: false,
                  })
                }
              />
              <QuickRoundTile
                active={dataActive}
                activeClass="bg-gradient-to-br from-emerald-400 to-teal-600 border-emerald-300/60 text-white shadow-lg shadow-emerald-500/30"
                icon={<Signal className="w-4 h-4" />}
                label="Data"
                sub={dataActive ? 'On' : 'Off'}
                onClick={() =>
                  onUpdateSettings({
                    mobileDataEnabled: !settings.mobileDataEnabled,
                    airplaneMode: false,
                  })
                }
              />
              <QuickRoundTile
                active={settings.airplaneMode}
                activeClass="bg-gradient-to-br from-amber-500 to-orange-600 border-amber-300/60 text-white shadow-lg shadow-amber-500/30"
                icon={<Plane className="w-4 h-4" />}
                label="Airplane"
                sub={settings.airplaneMode ? 'On' : 'Off'}
                onClick={() =>
                  onUpdateSettings({ airplaneMode: !settings.airplaneMode })
                }
              />
            </div>

            {/* Sliders: Brightness & Volume */}
            <div className="rounded-2xl bg-slate-200/50 dark:bg-white/5 border border-slate-300/40 dark:border-blue-400/20 p-3.5 space-y-3.5">
              <div className="flex items-center gap-3">
                <Sun className="w-4 h-4 text-sky-500 dark:text-sky-300 shrink-0" />
                <input
                  type="range"
                  min={40}
                  max={100}
                  value={settings.brightnessPercent}
                  onChange={(e) =>
                    onUpdateSettings({ brightnessPercent: Number(e.target.value) })
                  }
                  aria-label="Kecerahan Layar"
                  className="flex-1 accent-blue-500 h-1.5 cursor-pointer"
                />
                <span className="text-xs font-mono tabular-nums w-9 text-right">
                  {settings.brightnessPercent}%
                </span>
              </div>
              <div className="flex items-center gap-3">
                {settings.volumePercent === 0 ? (
                  <VolumeX className="w-4 h-4 text-slate-400 shrink-0" />
                ) : (
                  <Volume2 className="w-4 h-4 text-violet-500 dark:text-violet-300 shrink-0" />
                )}
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.volumePercent}
                  onChange={(e) =>
                    onUpdateSettings({ volumePercent: Number(e.target.value) })
                  }
                  aria-label="Volume Sistem"
                  className="flex-1 accent-violet-500 h-1.5 cursor-pointer"
                />
                <span className="text-xs font-mono tabular-nums w-9 text-right">
                  {settings.volumePercent}%
                </span>
              </div>
            </div>

            {/* Bottom 4 Feature Tiles */}
            <div className="grid grid-cols-4 gap-2">
              <QuickSquareTile
                active={settings.theme === 'dark'}
                icon={settings.theme === 'dark' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
                label="Night Mode"
                onClick={() =>
                  onUpdateSettings({
                    theme: settings.theme === 'dark' ? 'light' : 'dark',
                  })
                }
              />
              <QuickSquareTile
                active={settings.dndEnabled}
                icon={<BellOff className="w-4 h-4" />}
                label="DND"
                onClick={() =>
                  onUpdateSettings({ dndEnabled: !settings.dndEnabled })
                }
              />
              <QuickSquareTile
                active={false}
                icon={<CircleDot className="w-4 h-4 text-rose-400" />}
                label="Record"
                onClick={onTriggerScreenRecord}
              />
              <QuickSquareTile
                active={settings.powerSaverUi}
                icon={<Zap className="w-4 h-4" />}
                label="Saver"
                onClick={() =>
                  onUpdateSettings({ powerSaverUi: !settings.powerSaverUi })
                }
              />
            </div>

            {editingWidgets && (
              <div className="rounded-2xl bg-blue-500/10 border border-blue-400/25 p-3 space-y-2 text-xs animate-nexora-fade">
                <div className="font-semibold text-sky-700 dark:text-sky-200">
                  Kustomisasi Tampilan
                </div>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Dynamic Island</span>
                  <input
                    type="checkbox"
                    checked={settings.showDynamicIsland}
                    onChange={() =>
                      onUpdateSettings({
                        showDynamicIsland: !settings.showDynamicIsland,
                      })
                    }
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Widget Jam &amp; Tanggal</span>
                  <input
                    type="checkbox"
                    checked={settings.showClockWidget}
                    onChange={() =>
                      onUpdateSettings({
                        showClockWidget: !settings.showClockWidget,
                      })
                    }
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Widget Status Sistem</span>
                  <input
                    type="checkbox"
                    checked={settings.showStatusWidget}
                    onChange={() =>
                      onUpdateSettings({
                        showStatusWidget: !settings.showStatusWidget,
                      })
                    }
                    className="accent-blue-500"
                  />
                </label>
                <label className="flex items-center justify-between gap-2 cursor-pointer">
                  <span>Auto-Hide Taskbar</span>
                  <input
                    type="checkbox"
                    checked={settings.autoHideTaskbar}
                    onChange={() =>
                      onUpdateSettings({
                        autoHideTaskbar: !settings.autoHideTaskbar,
                      })
                    }
                    className="accent-blue-500"
                  />
                </label>
              </div>
            )}

            {screenRecordNotice && (
              <p className="text-[11px] rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-800 dark:text-amber-200 px-3 py-2">
                {screenRecordNotice}
              </p>
            )}

            <div className="pt-2 border-t border-blue-400/15 flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-300">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <BatteryCharging
                  className={`w-3.5 h-3.5 ${batteryCharging ? 'text-emerald-400' : 'text-sky-400'}`}
                />
                {batteryPercent !== null
                  ? `Baterai ${batteryPercent}%${batteryCharging ? ' (Mengisi)' : ''}`
                  : 'Status baterai mengikuti perangkat Android'}
              </span>
              <span className="font-mono text-[10px] opacity-80">Non-Root</span>
            </div>
            <p className="text-[10px] leading-relaxed text-slate-500 dark:text-slate-400">
              Pada APK Android 10+, tombol Wi-Fi/Bluetooth/Data/DND membuka{' '}
              <span className="font-mono">Settings.Panel</span> &amp; API sistem resmi sesuai izin
              pengguna.
            </p>
          </>
        ) : (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold">Feed Notifikasi</span>
              {notifications.length > 0 && (
                <button
                  type="button"
                  onClick={onClearNotifications}
                  className="text-[11px] text-sky-600 dark:text-sky-300 hover:underline"
                >
                  Hapus Semua
                </button>
              )}
            </div>
            {notifications.length === 0 ? (
              <div className="py-8 text-center text-xs text-slate-500 dark:text-slate-400">
                Tidak ada notifikasi baru.
              </div>
            ) : (
              notifications.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl bg-white/60 dark:bg-white/5 border border-slate-300/40 dark:border-blue-400/20 p-3 flex items-start justify-between gap-2"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold truncate">{item.title}</span>
                      <span className="text-[10px] font-mono opacity-65 shrink-0">
                        {item.timestamp}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                      {item.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDismissNotification(item.id)}
                    aria-label={`Tutup notifikasi ${item.title}`}
                    className="h-6 w-6 rounded-md hover:bg-white/20 flex items-center justify-center shrink-0 opacity-70 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function QuickRoundTile({
  active,
  activeClass,
  icon,
  label,
  sub,
  onClick,
}: {
  active: boolean;
  activeClass: string;
  icon: React.ReactNode;
  label: string;
  sub: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className="flex flex-col items-center gap-1.5 group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 rounded-xl p-1"
    >
      <div
        className={`w-12 h-12 rounded-full border flex items-center justify-center transition-all duration-150 group-active:scale-95 ${
          active
            ? activeClass
            : 'bg-slate-200/70 dark:bg-white/10 border-slate-300/60 dark:border-white/15 text-slate-700 dark:text-slate-200 hover:bg-slate-300/70 dark:hover:bg-white/15'
        }`}
      >
        {icon}
      </div>
      <div className="text-center leading-tight">
        <div className="text-[11px] font-medium truncate">{label}</div>
        <div className="text-[10px] text-slate-500 dark:text-slate-400">{sub}</div>
      </div>
    </button>
  );
}

function QuickSquareTile({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`h-16 rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-[10px] font-medium transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        active
          ? 'bg-gradient-to-br from-blue-600/85 to-violet-600/85 border-sky-300/50 text-white shadow-md shadow-blue-600/25'
          : 'bg-slate-200/55 dark:bg-white/5 border-slate-300/40 dark:border-white/10 text-slate-800 dark:text-slate-200 hover:bg-slate-300/60 dark:hover:bg-white/10'
      }`}
    >
      {icon}
      <span className="truncate max-w-full px-1">{label}</span>
    </button>
  );
}
