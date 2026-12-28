import { useEffect, useState } from 'react';
import {
  AppWindow,
  Check,
  Grid,
  LayoutPanelTop,
  Lock,
  Monitor,
  Package,
  Palette,
  Pin,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import {
  ACCENT_PRESETS,
  ANDROID_INTENT_APPS,
  BUILT_IN_START_APPS,
  DEFAULT_DESKTOP_APPS,
  WALLPAPERS,
} from '../../../data/desktopApps';
import type {
  AccentColorId,
  AppId,
  DesktopIconShape,
  DesktopIconSize,
  DesktopSettings,
  TaskbarAlignment,
  TaskbarIconSize,
  ThemeMode,
  WallpaperId,
} from '../../../data/types';
import {
  getAndroidWindowCapabilities,
  type AndroidWindowCapabilities,
} from '../../../utils/applicationLaunchManager';
import {
  DEFAULT_DISPLAY_SCALE,
  DISPLAY_SCALE_PRESETS,
} from '../../../utils/windowManager';
import {
  DISPLAY_MODE_OPTIONS,
  requestBrowserFullscreenSafe,
} from '../../../utils/displayMode';
import { AppIcon } from '../../AppIcon';
import {
  SettingsCard,
  SettingsRow,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsPrimitives';

interface CommonProps {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateTheme: (theme: ThemeMode) => void;
  onUpdateWallpaper: (wallpaper: WallpaperId) => void;
  onUpdateTaskbarAlignment: (alignment: TaskbarAlignment) => void;
  onResetIcons: () => void;
  onSortIconsByName: () => void;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  onOpenLockscreen: () => void;
}

export type PersonalizationTab = 'appearance' | 'desktop' | 'taskbar' | 'lockstart';

export function PersonalizationPanel({
  settings,
  onUpdateSettings,
  onUpdateTheme,
  onUpdateWallpaper,
  onUpdateTaskbarAlignment,
  onResetIcons,
  onSortIconsByName,
  onLaunchApp,
  onOpenLockscreen,
  requestedTab,
  onTabConsumed,
}: CommonProps & {
  requestedTab?: PersonalizationTab;
  onTabConsumed?: () => void;
}) {
  const isId = settings.language === 'id';
  const [tab, setTab] = useState<PersonalizationTab>('appearance');

  useEffect(() => {
    if (requestedTab) {
      setTab(requestedTab);
      onTabConsumed?.();
    }
  }, [requestedTab, onTabConsumed]);

  const commonProps: CommonProps = {
    settings,
    onUpdateSettings,
    onUpdateTheme,
    onUpdateWallpaper,
    onUpdateTaskbarAlignment,
    onResetIcons,
    onSortIconsByName,
    onLaunchApp,
    onOpenLockscreen,
  };

  const tabs: Array<{ id: PersonalizationTab; label: string }> = [
    { id: 'appearance', label: isId ? 'Tema & Wallpaper' : 'Theme & Wallpaper' },
    { id: 'desktop', label: 'Desktop' },
    { id: 'taskbar', label: 'Taskbar' },
    { id: 'lockstart', label: isId ? 'Lockscreen & Start Menu' : 'Lockscreen & Start Menu' },
  ];

  return (
    <div className="space-y-4">
      <div
        role="tablist"
        aria-label={isId ? 'Bagian Personalisasi' : 'Personalization sections'}
        className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl nexora-settings-search"
      >
        {tabs.map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`h-8 px-3 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer transition-all ${
                active
                  ? 'nexora-accent-btn text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-white/60 dark:hover:bg-white/10'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'desktop' && <DesktopPanel {...commonProps} />}
      {tab === 'taskbar' && <TaskbarPanel {...commonProps} />}
      {tab === 'lockstart' && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <SettingsCard
            title="Lockscreen"
            icon={<Lock className="w-4 h-4" />}
            action={
              <button
                type="button"
                onClick={onOpenLockscreen}
                className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                {isId ? 'Pratinjau Lockscreen' : 'Preview Lockscreen'}
              </button>
            }
          >
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mb-3">
              {isId
                ? 'Lockscreen NEXORA menggunakan wallpaper aktif Anda dengan jam minimalis dan tidak pernah menyimpan PIN pengguna.'
                : 'NEXORA Lockscreen uses your active wallpaper with a minimalist clock and never stores user PINs.'}
            </p>
            <SettingsRow
              title="Dynamic Island"
              description={
                isId
                  ? 'Tampilkan kapsul status di tengah atas layar.'
                  : 'Show status capsule at top center.'
              }
              right={
                <SettingsToggle
                  checked={settings.showDynamicIsland}
                  onChange={() =>
                    onUpdateSettings({ showDynamicIsland: !settings.showDynamicIsland })
                  }
                  label="Dynamic Island"
                />
              }
            />
          </SettingsCard>

          <SettingsCard
            title={isId ? 'Tampilan Start Menu' : 'Start Menu Appearance'}
            icon={<Sparkles className="w-4 h-4" />}
          >
            <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
              <SettingsRow
                title={isId ? 'Efek Kaca & Blur Start Menu' : 'Start Menu Glass Blur'}
                description={
                  isId
                    ? 'Ikuti pengaturan transparansi kaca sistem.'
                    : 'Follows global glass transparency setting.'
                }
                right={
                  <SettingsToggle
                    checked={settings.transparencyEffects}
                    onChange={() =>
                      onUpdateSettings({
                        transparencyEffects: !settings.transparencyEffects,
                      })
                    }
                    label="Start Menu Glass Blur"
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Perataan Dock & Start' : 'Dock & Start Alignment'}
                right={
                  <SettingsSegmented<TaskbarAlignment>
                    options={[
                      { id: 'center', label: isId ? 'Tengah' : 'Center' },
                      { id: 'left', label: isId ? 'Kiri' : 'Left' },
                    ]}
                    value={settings.taskbarAlignment}
                    onChange={onUpdateTaskbarAlignment}
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Aplikasi Tersemat' : 'Pinned Apps'}
                description={`${settings.pinnedTaskbarAppIds.length} ${isId ? 'aplikasi disematkan di taskbar & akses cepat' : 'apps pinned on taskbar & quick access'}`}
                right={
                  <button
                    type="button"
                    onClick={() => onLaunchApp('themes')}
                    className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium whitespace-nowrap cursor-pointer"
                  >
                    {isId ? 'Buka Tema' : 'Open Themes'}
                  </button>
                }
              />
            </div>
          </SettingsCard>
        </div>
      )}

      {tab === 'appearance' && (
        <>
      <SettingsCard
        title={isId ? 'Wallpaper Manager' : 'Wallpaper Manager'}
        icon={<Monitor className="w-4 h-4" />}
        action={
          <button
            type="button"
            onClick={onOpenLockscreen}
            className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Lock className="w-3.5 h-3.5" />
            {isId ? 'Pratinjau Lockscreen' : 'Preview Lockscreen'}
          </button>
        }
      >
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {WALLPAPERS.map((wp) => {
            const active = settings.wallpaper === wp.id;
            return (
              <button
                key={wp.id}
                type="button"
                onClick={() => onUpdateWallpaper(wp.id)}
                className={`group text-left rounded-2xl overflow-hidden border transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  active
                    ? 'border-sky-400 ring-2 ring-sky-400/35 shadow-lg shadow-blue-600/25'
                    : 'border-slate-300/60 dark:border-blue-400/20 hover:border-sky-400/55'
                }`}
              >
                <div className="aspect-video w-full relative overflow-hidden bg-gradient-to-br from-[#071130] to-[#2e1065]">
                  <img
                    src={wp.src}
                    alt={wp.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                  />
                  {active && (
                    <span className="absolute top-2 right-2 w-6 h-6 rounded-full nexora-accent-btn text-white flex items-center justify-center">
                      <Check className="w-3.5 h-3.5" />
                    </span>
                  )}
                </div>
                <div className="p-2.5 bg-white/90 dark:bg-[#091438]">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white">
                    {wp.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">
                    {wp.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </SettingsCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Tema & Warna Aksen' : 'Theme & Accent Color'}
          icon={<Palette className="w-4 h-4" />}
        >
          <div className="space-y-4">
            <SettingsRow
              title={isId ? 'Mode Tema' : 'Theme Mode'}
              description={
                isId
                  ? 'Navy Glassmorphism gelap atau alabaster terang.'
                  : 'Dark Navy Glassmorphism or light alabaster.'
              }
              right={
                <SettingsSegmented<ThemeMode>
                  options={[
                    { id: 'dark', label: isId ? 'Gelap' : 'Dark' },
                    { id: 'light', label: isId ? 'Terang' : 'Light' },
                  ]}
                  value={settings.theme}
                  onChange={onUpdateTheme}
                />
              }
            />

            <div className="pt-2 border-t border-slate-200/70 dark:border-blue-400/15 space-y-2.5">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                {isId ? 'Warna Aksen' : 'Accent Color'}
              </div>
              <div className="grid grid-cols-2 gap-2">
                {ACCENT_PRESETS.map((preset) => {
                  const active = settings.accentColor === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() =>
                        onUpdateSettings({ accentColor: preset.id as AccentColorId })
                      }
                      className={`h-10 px-3 rounded-xl border flex items-center gap-2.5 text-xs font-medium transition-all ${
                        active
                          ? 'border-sky-400 bg-blue-500/15 text-slate-900 dark:text-white'
                          : 'border-slate-300/60 dark:border-blue-400/20 text-slate-600 dark:text-slate-300 hover:bg-blue-500/10'
                      }`}
                    >
                      <span
                        className={`w-5 h-5 rounded-lg bg-gradient-to-br ${preset.swatchClass} shrink-0 flex items-center justify-center`}
                      >
                        {active && <Check className="w-3 h-3 text-white" />}
                      </span>
                      <span className="truncate">{preset.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Ikon, Transparansi & Animasi' : 'Icons, Transparency & Motion'}
          icon={<Sparkles className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Bentuk Ikon Desktop' : 'Desktop Icon Style'}
              right={
                <SettingsSegmented<DesktopIconShape>
                  options={[
                    { id: 'squircle', label: 'Squircle' },
                    { id: 'rounded', label: 'Rounded' },
                    { id: 'minimal', label: 'Minimal' },
                  ]}
                  value={settings.desktopIconShape}
                  onChange={(desktopIconShape) => onUpdateSettings({ desktopIconShape })}
                />
              }
            />
            <SettingsRow
              title={isId ? 'Efek Transparansi' : 'Transparency Effects'}
              description={
                isId ? 'Blur Glassmorphism pada jendela dan taskbar.' : 'Glass blur on windows and taskbar.'
              }
              right={
                <SettingsToggle
                  checked={settings.transparencyEffects}
                  onChange={() =>
                    onUpdateSettings({ transparencyEffects: !settings.transparencyEffects })
                  }
                  label="Transparency Effects"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Animasi Transisi' : 'Transition Animations'}
              description={
                isId ? 'Animasi halus buka/tutup panel dan jendela.' : 'Smooth panel and window transitions.'
              }
              right={
                <SettingsToggle
                  checked={settings.animationsEnabled}
                  onChange={() =>
                    onUpdateSettings({ animationsEnabled: !settings.animationsEnabled })
                  }
                  label="Transition Animations"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Wallpaper Parallax' : 'Wallpaper Parallax'}
              description={
                isId ? 'Efek kedalaman halus mengikuti kursor.' : 'Subtle depth tilt following pointer.'
              }
              right={
                <SettingsToggle
                  checked={settings.parallaxEnabled}
                  onChange={() =>
                    onUpdateSettings({ parallaxEnabled: !settings.parallaxEnabled })
                  }
                  label="Wallpaper Parallax"
                />
              }
            />
          </div>
        </SettingsCard>
      </div>
        </>
      )}
    </div>
  );
}

export function DesktopPanel({
  settings,
  onUpdateSettings,
  onResetIcons,
  onSortIconsByName,
}: CommonProps) {
  const isId = settings.language === 'id';

  const toggleDesktopVisibility = (appId: AppId) => {
    const hidden = settings.hiddenDesktopAppIds.includes(appId);
    const next = hidden
      ? settings.hiddenDesktopAppIds.filter((id) => id !== appId)
      : [...settings.hiddenDesktopAppIds, appId];
    onUpdateSettings({ hiddenDesktopAppIds: next });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Pengaturan Ikon & Grid' : 'Icon & Grid Settings'}
          icon={<Grid className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Tampilkan Ikon Desktop' : 'Show Desktop Icons'}
              description={isId ? 'Tampilkan atau bersihkan semua shortcut.' : 'Show or hide all shortcuts.'}
              right={
                <SettingsToggle
                  checked={settings.showDesktopIcons}
                  onChange={() =>
                    onUpdateSettings({ showDesktopIcons: !settings.showDesktopIcons })
                  }
                  label="Show Desktop Icons"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Tampilkan Label Nama' : 'Show Icon Labels'}
              right={
                <SettingsToggle
                  checked={settings.showDesktopIconLabels}
                  onChange={() =>
                    onUpdateSettings({
                      showDesktopIconLabels: !settings.showDesktopIconLabels,
                    })
                  }
                  label="Show Icon Labels"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Ukuran Ikon Desktop' : 'Desktop Icon Size'}
              right={
                <SettingsSegmented<DesktopIconSize>
                  options={[
                    { id: 'sm', label: isId ? 'Kecil' : 'Small' },
                    { id: 'md', label: isId ? 'Sedang' : 'Medium' },
                    { id: 'lg', label: isId ? 'Besar' : 'Large' },
                  ]}
                  value={settings.desktopIconSize}
                  onChange={(desktopIconSize) => onUpdateSettings({ desktopIconSize })}
                />
              }
            />
            <div className="pt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onSortIconsByName}
                className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium whitespace-nowrap"
              >
                {isId ? 'Urutkan Nama (A–Z)' : 'Sort by Name (A–Z)'}
              </button>
              <button
                type="button"
                onClick={onResetIcons}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {isId ? 'Reset Grid Awal' : 'Reset Default Grid'}
              </button>
            </div>
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Widget & Skala Desktop' : 'Widgets & Desktop Scaling'}
          icon={<SlidersHorizontal className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title="Dynamic Island"
              description={isId ? 'Pil status di tengah atas desktop.' : 'Status pill at top center.'}
              right={
                <SettingsToggle
                  checked={settings.showDynamicIsland}
                  onChange={() =>
                    onUpdateSettings({ showDynamicIsland: !settings.showDynamicIsland })
                  }
                  label="Dynamic Island"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Widget Jam & Tanggal' : 'Clock & Date Widget'}
              right={
                <SettingsToggle
                  checked={settings.showClockWidget}
                  onChange={() =>
                    onUpdateSettings({ showClockWidget: !settings.showClockWidget })
                  }
                  label="Clock Widget"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Widget Status Sistem' : 'System Status Widget'}
              right={
                <SettingsToggle
                  checked={settings.showStatusWidget}
                  onChange={() =>
                    onUpdateSettings({ showStatusWidget: !settings.showStatusWidget })
                  }
                  label="Status Widget"
                />
              }
            />
            <div className="pt-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {isId ? 'Skala Tampilan Desktop' : 'Display Scale'}
                  </span>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Mengubah skala seluruh UI secara proporsional (ikon, taskbar, Start Menu, jendela). Default: 75%.'
                      : 'Scales the entire desktop UI proportionally (icons, taskbar, Start Menu, windows). Default: 75%.'}
                  </div>
                </div>
                <span className="font-mono font-semibold tabular-nums text-sky-600 dark:text-sky-300 shrink-0">
                  {Math.round(settings.desktopScale * 100)}%
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label={isId ? 'Pilihan Skala Tampilan' : 'Display Scale Presets'}>
                {DISPLAY_SCALE_PRESETS.map((preset) => {
                  const pct = Math.round(preset * 100);
                  const active = Math.abs(settings.desktopScale - preset) < 0.005;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdateSettings({ desktopScale: preset })}
                      aria-pressed={active}
                      className={`h-8 px-2.5 rounded-lg text-xs font-mono tabular-nums border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        active
                          ? 'bg-blue-600 text-white border-sky-300/70 shadow-sm'
                          : 'bg-white/75 dark:bg-[#081234]/80 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-blue-400/25 hover:border-sky-400/60'
                      }`}
                    >
                      {pct}%{preset === DEFAULT_DISPLAY_SCALE ? ' *' : ''}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>
                  {isId
                    ? '* Default 75%. Tersimpan otomatis di penyimpanan lokal / Android.'
                    : '* Default 75%. Saved automatically to local / Android storage.'}
                </span>
                {Math.abs(settings.desktopScale - DEFAULT_DISPLAY_SCALE) >= 0.005 && (
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ desktopScale: DEFAULT_DISPLAY_SCALE })}
                    className="text-blue-600 dark:text-sky-300 hover:underline font-medium shrink-0"
                  >
                    {isId ? 'Reset ke 75%' : 'Reset to 75%'}
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-2 py-3 border-t border-slate-200/70 dark:border-blue-400/15">
              <div>
                <span className="text-xs font-medium text-slate-800 dark:text-slate-100">
                  {isId ? 'Display Mode (Navigasi Android)' : 'Display Mode (Android Navigation)'}
                </span>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {DISPLAY_MODE_OPTIONS.find((o) => o.id === settings.systemBarsDisplayMode)?.[
                    isId ? 'descId' : 'descEn'
                  ] ?? ''}
                </div>
              </div>
              <div
                className="flex flex-wrap gap-1.5"
                role="group"
                aria-label="Display Mode"
              >
                {DISPLAY_MODE_OPTIONS.map((opt) => {
                  const active = settings.systemBarsDisplayMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        onUpdateSettings({ systemBarsDisplayMode: opt.id });
                        if (opt.id === 'fullscreen') {
                          void requestBrowserFullscreenSafe();
                        }
                      }}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                        active
                          ? 'bg-blue-600 text-white border-sky-300/70 shadow-sm'
                          : 'bg-white/75 dark:bg-[#081234]/80 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-blue-400/25 hover:border-sky-400/60'
                      }`}
                    >
                      {isId ? opt.labelId : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </SettingsCard>
      </div>

      <SettingsCard
        title={isId ? 'Manajemen Shortcut Desktop' : 'Desktop Shortcut Management'}
        icon={<AppWindow className="w-4 h-4" />}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {DEFAULT_DESKTOP_APPS.map((app) => {
            const visible = !settings.hiddenDesktopAppIds.includes(app.id);
            return (
              <div
                key={app.id}
                className="p-2.5 rounded-xl bg-slate-100/70 dark:bg-[#081234]/70 border border-slate-200 dark:border-blue-400/20 flex items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <AppIcon appId={app.id} size="sm" />
                  <span className="text-xs font-medium truncate text-slate-900 dark:text-white">
                    {app.shortName}
                  </span>
                </div>
                <SettingsToggle
                  checked={visible}
                  onChange={() => toggleDesktopVisibility(app.id)}
                  label={`Show ${app.name} on desktop`}
                />
              </div>
            );
          })}
        </div>
      </SettingsCard>
    </div>
  );
}

export function TaskbarPanel({
  settings,
  onUpdateSettings,
  onUpdateTaskbarAlignment,
}: CommonProps) {
  const isId = settings.language === 'id';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <SettingsCard
        title={isId ? 'Posisi & Tampilan Taskbar' : 'Taskbar Position & Appearance'}
        icon={<LayoutPanelTop className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          <SettingsRow
            title={isId ? 'Perataan Ikon' : 'Alignment'}
            description={
              isId ? 'Tengah mengambang atau rata kiri.' : 'Centered floating dock or left aligned.'
            }
            right={
              <SettingsSegmented<TaskbarAlignment>
                options={[
                  { id: 'center', label: isId ? 'Tengah' : 'Center' },
                  { id: 'left', label: isId ? 'Kiri' : 'Left' },
                ]}
                value={settings.taskbarAlignment}
                onChange={onUpdateTaskbarAlignment}
              />
            }
          />
          <SettingsRow
            title={isId ? 'Auto-Hide Taskbar' : 'Auto-Hide Taskbar'}
            description={
              isId
                ? 'Sembunyikan dock; arahkan kursor ke tepi bawah untuk menampilkan.'
                : 'Hide dock automatically; hover bottom edge to reveal.'
            }
            right={
              <SettingsToggle
                checked={settings.autoHideTaskbar}
                onChange={() =>
                  onUpdateSettings({ autoHideTaskbar: !settings.autoHideTaskbar })
                }
                label="Auto-Hide Taskbar"
              />
            }
          />
          <SettingsRow
            title={isId ? 'Ukuran Ikon Taskbar' : 'Taskbar Icon Size'}
            right={
              <SettingsSegmented<TaskbarIconSize>
                options={[
                  { id: 'sm', label: isId ? 'Kecil' : 'Small' },
                  { id: 'md', label: isId ? 'Normal' : 'Normal' },
                  { id: 'lg', label: isId ? 'Besar' : 'Large' },
                ]}
                value={settings.taskbarIconSize}
                onChange={(taskbarIconSize) => onUpdateSettings({ taskbarIconSize })}
              />
            }
          />
          <div className="pt-3 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-900 dark:text-slate-100">
                {isId ? 'Transparansi Taskbar' : 'Taskbar Opacity'}
              </span>
              <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300">
                {settings.taskbarOpacity}%
              </span>
            </div>
            <input
              type="range"
              min={45}
              max={100}
              step={5}
              aria-label={isId ? 'Transparansi Taskbar' : 'Taskbar Opacity'}
              value={settings.taskbarOpacity}
              onChange={(e) =>
                onUpdateSettings({ taskbarOpacity: Number(e.target.value) })
              }
              className="w-full accent-blue-500"
            />
          </div>
        </div>
      </SettingsCard>

      <SettingsCard
        title={isId ? 'Jam & Indikator Aplikasi' : 'Clock & Running Indicators'}
        icon={<SlidersHorizontal className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          <SettingsRow
            title={isId ? 'Indikator Aplikasi Berjalan' : 'Running App Indicators'}
            description={
              isId
                ? 'Garis neon kecil di bawah ikon aplikasi aktif.'
                : 'Neon underline beneath open application icons.'
            }
            right={
              <SettingsToggle
                checked={settings.showRunningIndicators}
                onChange={() =>
                  onUpdateSettings({
                    showRunningIndicators: !settings.showRunningIndicators,
                  })
                }
                label="Running App Indicators"
              />
            }
          />
          <SettingsRow
            title={isId ? 'Format Jam 24 Jam' : '24-Hour Clock'}
            right={
              <SettingsToggle
                checked={settings.clock24Hour}
                onChange={() => onUpdateSettings({ clock24Hour: !settings.clock24Hour })}
                label="24-Hour Clock"
              />
            }
          />
          <SettingsRow
            title={isId ? 'Tampilkan Detik' : 'Show Seconds'}
            right={
              <SettingsToggle
                checked={settings.showTaskbarClockSeconds}
                onChange={() =>
                  onUpdateSettings({
                    showTaskbarClockSeconds: !settings.showTaskbarClockSeconds,
                  })
                }
                label="Show Seconds"
              />
            }
          />
          <SettingsRow
            title={isId ? 'Tampilkan Tanggal' : 'Show Date'}
            right={
              <SettingsToggle
                checked={settings.showTaskbarDate}
                onChange={() =>
                  onUpdateSettings({ showTaskbarDate: !settings.showTaskbarDate })
                }
                label="Show Date"
              />
            }
          />
        </div>
      </SettingsCard>
    </div>
  );
}

export function AppsPanel({ settings, onUpdateSettings, onLaunchApp }: CommonProps) {
  const isId = settings.language === 'id';
  const [filter, setFilter] = useState('');
  const [permStates, setPermStates] = useState<Array<{ name: string; status: string }>>([]);
  const [winCaps, setWinCaps] = useState<AndroidWindowCapabilities>(() =>
    getAndroidWindowCapabilities()
  );
  const [overlayNotice, setOverlayNotice] = useState<string | null>(null);

  useEffect(() => {
    const refreshCaps = () => setWinCaps(getAndroidWindowCapabilities());
    window.addEventListener('nexora:android-window-state', refreshCaps);
    window.addEventListener('focus', refreshCaps);
    return () => {
      window.removeEventListener('nexora:android-window-state', refreshCaps);
      window.removeEventListener('focus', refreshCaps);
    };
  }, []);

  const handleOpenOverlayPermission = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge?.openOverlayPermissionSettings) {
      setOverlayNotice(
        isId
          ? 'Di Web Preview tidak ada pengaturan sistem Android. Pada APK Android 10+, tombol ini membuka halaman resmi SYSTEM_ALERT_WINDOW.'
          : 'Android system settings are unavailable in Web Preview. On an Android 10+ APK, this opens the official SYSTEM_ALERT_WINDOW screen.'
      );
      return;
    }
    const opened = Boolean(bridge.openOverlayPermissionSettings());
    setOverlayNotice(
      opened
        ? isId
          ? 'Halaman izin Overlay dibuka. Aktifkan izin lalu kembali ke NEXORA.'
          : 'Overlay permission screen opened. Enable it and return to NEXORA.'
        : isId
          ? 'Gagal membuka pengaturan izin Overlay Android.'
          : 'Failed to open Android Overlay permission settings.'
    );
  };

  const handleStartOverlay = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge?.startFloatingOverlay) {
      setOverlayNotice(
        isId
          ? 'Mini-Dock Overlay (TYPE_APPLICATION_OVERLAY) hanya berjalan di APK Android native setelah izin diberikan.'
          : 'Mini-Dock Overlay (TYPE_APPLICATION_OVERLAY) runs only on the native Android APK after permission is granted.'
      );
      return;
    }
    const ok = Boolean(bridge.startFloatingOverlay());
    setWinCaps(getAndroidWindowCapabilities());
    setOverlayNotice(
      ok
        ? isId
          ? 'Mini-Dock Overlay aktif. Anda bisa menyeret atau menutupnya kapan saja.'
          : 'Mini-Dock Overlay started. You can drag or close it anytime.'
        : isId
          ? 'Izin SYSTEM_ALERT_WINDOW belum diberikan. Berikan izin terlebih dahulu.'
          : 'SYSTEM_ALERT_WINDOW permission not granted yet. Please grant it first.'
    );
  };

  const handleStopOverlay = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    bridge?.stopFloatingOverlay?.();
    setWinCaps(getAndroidWindowCapabilities());
    setOverlayNotice(isId ? 'Mini-Dock Overlay dihentikan.' : 'Mini-Dock Overlay stopped.');
  };

  useEffect(() => {
    const checkPerms = async () => {
      const results: Array<{ name: string; status: string }> = [];
      const nav = navigator as Navigator & {
        permissions?: { query: (d: { name: PermissionName }) => Promise<{ state: string }> };
      };
      const items: Array<{ label: string; name: PermissionName }> = [
        { label: 'Notifications', name: 'notifications' as PermissionName },
        { label: 'Clipboard Read', name: 'clipboard-read' as PermissionName },
        { label: 'Camera', name: 'camera' as PermissionName },
        { label: 'Microphone', name: 'microphone' as PermissionName },
      ];
      for (const item of items) {
        if (nav.permissions && typeof nav.permissions.query === 'function') {
          try {
            const res = await nav.permissions.query({ name: item.name });
            results.push({ name: item.label, status: res.state });
          } catch {
            results.push({ name: item.label, status: 'host-managed' });
          }
        } else {
          results.push({ name: item.label, status: 'host-managed' });
        }
      }
      setPermStates(results);
    };
    void checkPerms();
  }, []);

  const q = filter.trim().toLowerCase();
  const filteredBuiltIn = BUILT_IN_START_APPS.filter(
    (app) =>
      !q ||
      app.name.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q)
  );
  const filteredAndroid = ANDROID_INTENT_APPS.filter(
    (app) =>
      !q ||
      app.name.toLowerCase().includes(q) ||
      (app.androidPackage ?? '').toLowerCase().includes(q)
  );

  const togglePinTaskbar = (appId: AppId) => {
    const pinned = settings.pinnedTaskbarAppIds.includes(appId);
    const next = pinned
      ? settings.pinnedTaskbarAppIds.filter((id) => id !== appId)
      : [...settings.pinnedTaskbarAppIds, appId];
    onUpdateSettings({ pinnedTaskbarAppIds: next });
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Aplikasi Default & Manajemen APK' : 'Default Apps & APK Management'}
          icon={<Package className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Pengelola File Default' : 'Default File Manager'}
              right={
                <select
                  aria-label="Default File Manager"
                  value={settings.defaultFileManager}
                  onChange={(e) =>
                    onUpdateSettings({ defaultFileManager: e.target.value as AppId })
                  }
                  className="h-8 px-2.5 rounded-lg text-xs bg-white dark:bg-[#0c1a47] border border-slate-300 dark:border-blue-400/35 text-slate-900 dark:text-white"
                >
                  <option value="files">File Manager &amp; Source</option>
                  <option value="apk">APK Manager</option>
                </select>
              }
            />
            <SettingsRow
              title={isId ? 'Browser Default' : 'Default Browser'}
              right={
                <select
                  aria-label="Default Browser"
                  value={settings.defaultBrowser}
                  onChange={(e) =>
                    onUpdateSettings({ defaultBrowser: e.target.value as AppId })
                  }
                  className="h-8 px-2.5 rounded-lg text-xs bg-white dark:bg-[#0c1a47] border border-slate-300 dark:border-blue-400/35 text-slate-900 dark:text-white"
                >
                  <option value="browser">Browser (Internal NEXORA)</option>
                  <option value="chrome">Chrome (Android Intent)</option>
                </select>
              }
            />
            <SettingsRow
              title={isId ? 'Inspektor & Installer APK' : 'APK Inspector & Installer'}
              description={
                isId
                  ? 'Alur PackageInstaller resmi Android 10+ (arm64-v8a) dengan persetujuan pengguna.'
                  : 'Official Android 10+ PackageInstaller flow with user consent.'
              }
              right={
                <button
                  type="button"
                  onClick={() => onLaunchApp('apk')}
                  className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium whitespace-nowrap"
                >
                  {isId ? 'Buka APK Manager' : 'Open APK Manager'}
                </button>
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Izin Aplikasi (Status Host)' : 'App Permissions (Host Status)'}
          icon={<ShieldCheck className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
            {permStates.map((p) => (
              <div key={p.name} className="py-2 flex items-center justify-between gap-3">
                <span className="font-medium text-slate-900 dark:text-slate-100">{p.name}</span>
                <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300">
                  {p.status}
                </span>
              </div>
            ))}
            <div className="pt-2 text-[11px] text-slate-500 dark:text-slate-400">
              {isId
                ? 'Di APK Android, izin SAF, REQUEST_INSTALL_PACKAGES, dan MediaProjection dikelola langsung oleh OS.'
                : 'On Android APK builds, SAF, REQUEST_INSTALL_PACKAGES, and MediaProjection are managed by the OS.'}
            </div>
          </div>
        </SettingsCard>
      </div>

      <SettingsCard
        title={
          isId
            ? 'Floating Windows, Multi-Window & Izin Overlay'
            : 'Floating Windows, Multi-Window & Overlay Permission'
        }
        icon={<Monitor className="w-4 h-4" />}
      >
        <div className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div className="rounded-xl p-3 bg-slate-100/80 dark:bg-[#081234]/75 border border-slate-200 dark:border-blue-400/20">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {isId ? 'Jendela Mengambang Internal' : 'Internal Floating Windows'}
              </div>
              <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-300">
                {isId ? 'Aktif (Semua Layar)' : 'Active (All Screens)'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-slate-100/80 dark:bg-[#081234]/75 border border-slate-200 dark:border-blue-400/20">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Android Multi-Window
              </div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                {winCaps.runtime === 'web_preview'
                  ? isId
                    ? 'Web Preview'
                    : 'Web Preview'
                  : winCaps.inMultiWindowMode
                    ? isId
                      ? 'Aktif (Split/Window)'
                      : 'Active (Split/Window)'
                    : winCaps.multiWindowSupported
                      ? isId
                        ? 'Didukung (API 29+)'
                        : 'Supported (API 29+)'
                      : isId
                        ? 'Tidak Didukung'
                        : 'Unsupported'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-slate-100/80 dark:bg-[#081234]/75 border border-slate-200 dark:border-blue-400/20">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Native Freeform Window
              </div>
              <div className="mt-1 font-semibold text-slate-900 dark:text-white">
                {winCaps.freeformReliable
                  ? isId
                    ? 'Didukung Perangkat'
                    : 'Supported'
                  : winCaps.freeformSupported && winCaps.isMiuiOrHyperOs
                    ? isId
                      ? 'Terbatas di MIUI/HyperOS'
                      : 'Restricted on MIUI/HyperOS'
                    : isId
                      ? 'Fallback Floating Internal'
                      : 'Internal Floating Fallback'}
              </div>
            </div>
            <div className="rounded-xl p-3 bg-slate-100/80 dark:bg-[#081234]/75 border border-slate-200 dark:border-blue-400/20">
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                SYSTEM_ALERT_WINDOW
              </div>
              <div
                className={`mt-1 font-semibold ${
                  winCaps.canDrawOverlays
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : 'text-amber-600 dark:text-amber-300'
                }`}
              >
                {winCaps.runtime === 'web_preview'
                  ? isId
                    ? 'Hanya APK Android'
                    : 'Android APK Only'
                  : winCaps.canDrawOverlays
                    ? isId
                      ? 'Diizinkan'
                      : 'Granted'
                    : isId
                      ? 'Belum Diizinkan'
                      : 'Not Granted'}
              </div>
            </div>
          </div>

          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {isId
              ? 'Izin SYSTEM_ALERT_WINDOW hanya digunakan untuk mini-dock overlay opsional (TYPE_APPLICATION_OVERLAY) agar Anda dapat kembali ke desktop NEXORA dari atas aplikasi lain. NEXORA tidak pernah meminta izin ini secara diam-diam. Pada perangkat tanpa Freeform native (termasuk banyak perangkat MIUI/HyperOS), aplikasi internal tetap berjalan sebagai floating window di dalam desktop NEXORA.'
              : 'SYSTEM_ALERT_WINDOW is used only for the optional mini-dock overlay (TYPE_APPLICATION_OVERLAY) so you can return to NEXORA Desktop over other apps. NEXORA never requests this permission silently. On devices without native Freeform (including many MIUI/HyperOS devices), built-in apps stay as floating windows inside NEXORA Desktop.'}
          </p>

          {winCaps.isMiuiOrHyperOs && (
            <div className="rounded-xl px-3 py-2 bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-800 dark:text-amber-200">
              {isId
                ? `Perangkat ${winCaps.romVersionLabel ?? 'MIUI/HyperOS'} terdeteksi. Native Freeform pihak ketiga sering dibatasi sistem; gunakan floating window internal NEXORA atau aktifkan izin "Display pop-up windows" secara manual jika diperlukan.`
                : `${winCaps.romVersionLabel ?? 'MIUI/HyperOS'} device detected. Third-party native Freeform is often restricted; use NEXORA internal floating windows or enable "Display pop-up windows" manually if desired.`}
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleOpenOverlayPermission}
              className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium whitespace-nowrap"
            >
              {isId ? 'Buka Izin Overlay Sistem' : 'Open Overlay Permission'}
            </button>
            <button
              type="button"
              onClick={winCaps.overlayRunning ? handleStopOverlay : handleStartOverlay}
              className="h-8 px-3 rounded-xl border border-blue-400/35 bg-blue-500/10 hover:bg-blue-500/20 text-blue-700 dark:text-sky-200 text-xs font-medium whitespace-nowrap"
            >
              {winCaps.overlayRunning
                ? isId
                  ? 'Hentikan Mini-Dock Overlay'
                  : 'Stop Mini-Dock Overlay'
                : isId
                  ? 'Aktifkan Mini-Dock Overlay'
                  : 'Start Mini-Dock Overlay'}
            </button>
          </div>

          {overlayNotice && (
            <div className="rounded-xl px-3 py-2 bg-blue-500/10 border border-sky-400/30 text-[11px] text-blue-800 dark:text-sky-200">
              {overlayNotice}
            </div>
          )}
        </div>
      </SettingsCard>

      <SettingsCard
        title={isId ? `NEXORA Built-in Apps (${filteredBuiltIn.length})` : `NEXORA Built-in Apps (${filteredBuiltIn.length})`}
        icon={<AppWindow className="w-4 h-4" />}
        action={
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={isId ? 'Filter aplikasi...' : 'Filter apps...'}
            className="h-8 w-44 px-3 rounded-xl text-xs bg-white/80 dark:bg-[#070f2b]/85 border border-slate-300 dark:border-blue-400/30 text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          />
        }
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          {filteredBuiltIn.map((app) => {
            const pinned = settings.pinnedTaskbarAppIds.includes(app.id);
            return (
              <div key={app.id} className="py-2.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <AppIcon appId={app.id} size="md" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                      {app.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {app.category} · Internal
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => togglePinTaskbar(app.id)}
                    className={`h-8 px-2.5 rounded-xl border text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap ${
                      pinned
                        ? 'border-sky-400/60 bg-blue-500/15 text-blue-700 dark:text-sky-200'
                        : 'border-slate-300 dark:border-blue-400/25 text-slate-600 dark:text-slate-300 hover:bg-blue-500/10'
                    }`}
                  >
                    <Pin className="w-3 h-3" />
                    {pinned ? (isId ? 'Disematkan' : 'Pinned') : isId ? 'Sematkan' : 'Pin'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onLaunchApp(app.id)}
                    className="h-8 px-3 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-blue-500/20 text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap"
                  >
                    {isId ? 'Buka' : 'Open'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </SettingsCard>

      <SettingsCard
        title={isId ? `Installed Android Apps (${filteredAndroid.length} Intent)` : `Installed Android Apps (${filteredAndroid.length} Intents)`}
        icon={<Package className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          {filteredAndroid.map((app) => (
            <div key={app.id} className="py-2.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon appId={app.id} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {app.name}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {app.androidPackage}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onLaunchApp(app.id)}
                className="h-8 px-3 rounded-xl bg-slate-200/80 dark:bg-white/10 hover:bg-blue-500/20 text-xs font-medium text-slate-900 dark:text-white whitespace-nowrap"
              >
                {isId ? 'Luncurkan' : 'Launch'}
              </button>
            </div>
          ))}
        </div>
      </SettingsCard>

      <SettingsCard
        title="Windows Environment Apps"
        icon={<Monitor className="w-4 h-4" />}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300 max-w-xl">
            {isId
              ? 'Tidak ada aplikasi Windows (.exe) palsu yang ditampilkan. Daftar aplikasi Windows tersedia setelah Wine, Box64, DXVK, dan Mesa Turnip lolos verifikasi di Runtime Manager.'
              : 'No fake Windows (.exe) apps are shown. Windows apps appear only after Wine, Box64, DXVK, and Mesa Turnip pass verification in Runtime Manager.'}
          </p>
          <button
            type="button"
            onClick={() => onLaunchApp('runtime')}
            className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium whitespace-nowrap"
          >
            {isId ? 'Buka Runtime Manager' : 'Open Runtime Manager'}
          </button>
        </div>
      </SettingsCard>
    </div>
  );
}
