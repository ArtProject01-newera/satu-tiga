import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BatteryCharging,
  Cpu,
  Gauge,
  HardDrive,
  Info,
  Layers,
  Monitor,
  SlidersHorizontal,
} from 'lucide-react';
import { WALLPAPERS } from '../../../data/desktopApps';
import type {
  AnimationQuality,
  AppId,
  DesktopSettings,
  PerformanceProfile,
  SettingsSectionId,
  ThemeMode,
} from '../../../data/types';
import {
  formatBytesHuman,
  probeBrowserMemoryGb,
  probeBrowserStorage,
  type BrowserStorageEstimate,
} from '../../../utils/gpuManager';
import { probeBrowserGpu } from '../../../utils/gpuProbe';
import {
  DEFAULT_DISPLAY_SCALE,
  DISPLAY_SCALE_PRESETS,
} from '../../../utils/windowManager';
import {
  DISPLAY_MODE_OPTIONS,
  requestBrowserFullscreenSafe,
  type SystemBarsDisplayMode,
} from '../../../utils/displayMode';
import type { SettingsUserProfile } from '../../../utils/settingsProfile';
import {
  DeviceMonitorArt,
  SettingsCard,
  SettingsRow,
  SettingsSegmented,
  SettingsToggle,
  Win11SettingRowCard,
} from './SettingsPrimitives';

export type SystemSubView = 'overview' | 'device' | 'performance' | 'storage' | 'multitasking';

interface SystemSettingsPanelProps {
  settings: DesktopSettings;
  profile: SettingsUserProfile;
  batteryPercent: number | null;
  batteryCharging: boolean;
  requestedSubView?: SystemSubView;
  onSubViewConsumed?: () => void;
  onUpdateProfile: (patch: Partial<SettingsUserProfile>) => void;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateTheme: (theme: ThemeMode) => void;
  onApplyPerformanceProfile: (profile: PerformanceProfile) => void;
  onOptimizeMemory: () => void;
  onNavigate: (section: SettingsSectionId) => void;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  optimizeFeedback: string | null;
}

function getFriendlyPlatform(): string {
  if (typeof navigator === 'undefined') return 'Web Desktop Host';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android Host';
  if (/Windows/i.test(ua)) return 'Windows Host';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS Host';
  if (/Linux/i.test(ua)) return 'Linux Host';
  return navigator.platform || 'Web Desktop Host';
}

export function SystemSettingsPanel({
  settings,
  profile,
  batteryPercent,
  batteryCharging,
  requestedSubView,
  onSubViewConsumed,
  onUpdateProfile,
  onUpdateSettings,
  onUpdateTheme,
  onApplyPerformanceProfile,
  onOptimizeMemory,
  onNavigate,
  onLaunchApp,
  optimizeFeedback,
}: SystemSettingsPanelProps) {
  const [subView, setSubView] = useState<SystemSubView>('overview');
  const [editingName, setEditingName] = useState(false);
  const [draftDeviceName, setDraftDeviceName] = useState(profile.deviceName);
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });

  useEffect(() => {
    setDraftDeviceName(profile.deviceName);
  }, [profile.deviceName]);

  useEffect(() => {
    if (requestedSubView) {
      setSubView(requestedSubView);
      onSubViewConsumed?.();
    }
  }, [requestedSubView, onSubViewConsumed]);

  useEffect(() => {
    void probeBrowserStorage().then(setStorage);
  }, []);

  const isId = settings.language === 'id';
  const memGb = probeBrowserMemoryGb();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const platformName = getFriendlyPlatform();
  const currentWp = WALLPAPERS.find((w) => w.id === settings.wallpaper) ?? WALLPAPERS[0];
  const gpu = probeBrowserGpu();

  const storagePct =
    storage.supported && storage.quotaBytes > 0
      ? Math.min(100, Math.round((storage.usageBytes / storage.quotaBytes) * 100))
      : 0;
  const storageLabel = storage.supported
    ? `${formatBytesHuman(storage.usageBytes)} / ${formatBytesHuman(storage.quotaBytes)}`
    : isId
      ? 'Kuota browser N/A'
      : 'Browser quota N/A';

  const commitDeviceName = () => {
    const cleaned = draftDeviceName.trim() || 'NEXORA-ARM64';
    onUpdateProfile({ deviceName: cleaned });
    setEditingName(false);
  };

  const backButton = (
    <button
      type="button"
      onClick={() => setSubView('overview')}
      className="h-8 px-3 rounded-xl nexora-settings-nav-item text-xs font-medium text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
    >
      <ArrowLeft className="w-3.5 h-3.5" />
      {isId ? 'Kembali ke Sistem' : 'Back to System'}
    </button>
  );

  if (subView === 'device') {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewportLabel =
      typeof window !== 'undefined' ? `${window.innerWidth} × ${window.innerHeight}` : 'N/A';

    return (
      <div className="space-y-4">
        {backButton}
        <SettingsCard
          title={isId ? 'Detail Perangkat & Target Android' : 'Device Details & Android Target'}
          icon={<Cpu className="w-4 h-4" />}
          action={
            <button
              type="button"
              onClick={() => onLaunchApp('sysinfo')}
              className="text-xs font-medium text-blue-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              {isId ? 'Buka System Info' : 'Open System Info'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <dl className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
            <SpecRow label={isId ? 'Nama Perangkat' : 'Device Name'} value={profile.deviceName} />
            <SpecRow label={isId ? 'Platform Host' : 'Host Platform'} value={platformName} />
            <SpecRow
              label={isId ? 'Target Android OS' : 'Android OS Target'}
              value="Android 10+ (API 29 · minSdk 29)"
            />
            <SpecRow
              label={isId ? 'Arsitektur CPU' : 'CPU Architecture'}
              value={`arm64-v8a only (${cores || '?'} host threads)`}
            />
            <SpecRow
              label="RAM"
              value={
                memGb
                  ? `~${memGb.toFixed(2)} GB (navigator.deviceMemory)`
                  : isId
                    ? 'Tidak diekspos browser'
                    : 'Not exposed by browser'
              }
            />
            <SpecRow label={isId ? 'Penyimpanan' : 'Storage'} value={storageLabel} />
            <SpecRow
              label={isId ? 'GPU Host (WebGL)' : 'Host GPU (WebGL)'}
              value={`${gpu.apiDetected} · ${gpu.renderer}`}
            />
            <SpecRow
              label={isId ? 'Resolusi & DPR' : 'Viewport & DPR'}
              value={`${viewportLabel} (${dpr}×)`}
            />
            <SpecRow label={isId ? 'Zona Waktu' : 'Timezone'} value={timezone} />
          </dl>
          <p className="mt-3 text-[11px] text-slate-600 dark:text-slate-400">
            {isId
              ? 'Di perangkat Android asli, nama perangkat, RAM ActivityManager, dan StatFs penyimpanan dibaca langsung via JNI/Android SDK.'
              : 'On a real Android device, device model, ActivityManager RAM, and StatFs storage are read directly via JNI and the Android SDK.'}
          </p>
        </SettingsCard>
      </div>
    );
  }

  if (subView === 'performance') {
    const perfMem =
      typeof performance !== 'undefined'
        ? (performance as Performance & {
            memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
          }).memory
        : undefined;
    const heapUsedMb = perfMem ? perfMem.usedJSHeapSize / (1024 * 1024) : null;
    const heapLimitMb = perfMem ? perfMem.jsHeapSizeLimit / (1024 * 1024) : null;
    const heapPct =
      heapUsedMb !== null && heapLimitMb ? Math.min(100, (heapUsedMb / heapLimitMb) * 100) : 0;

    return (
      <div className="space-y-4">
        {backButton}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <SettingsCard
            title={isId ? 'Profil Performa & Animasi' : 'Performance & Animation Profile'}
            icon={<Gauge className="w-4 h-4" />}
          >
            <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
              <SettingsRow
                title={isId ? 'Mode Performa' : 'Performance Profile'}
                right={
                  <SettingsSegmented<PerformanceProfile>
                    options={[
                      { id: 'power-saver', label: isId ? 'Hemat' : 'Saver' },
                      { id: 'balanced', label: isId ? 'Seimbang' : 'Balanced' },
                      { id: 'high-performance', label: isId ? 'Tinggi' : 'High' },
                    ]}
                    value={settings.performanceProfile}
                    onChange={onApplyPerformanceProfile}
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Kualitas Animasi' : 'Animation Quality'}
                right={
                  <SettingsSegmented<AnimationQuality>
                    options={[
                      { id: 'minimal', label: '3GB RAM' },
                      { id: 'standard', label: isId ? 'Standar' : 'Standard' },
                      { id: 'high', label: isId ? 'Tinggi' : 'High' },
                    ]}
                    value={settings.animationQuality}
                    onChange={(animationQuality) =>
                      onUpdateSettings({
                        animationQuality,
                        animationsEnabled: animationQuality !== 'minimal',
                        powerSaverUi: animationQuality === 'minimal',
                      })
                    }
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Mode Gelap' : 'Dark Mode'}
                right={
                  <SettingsToggle
                    checked={settings.theme === 'dark'}
                    onChange={() => onUpdateTheme(settings.theme === 'dark' ? 'light' : 'dark')}
                    label={isId ? 'Mode Gelap' : 'Dark Mode'}
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Efek Transparansi' : 'Transparency Effects'}
                right={
                  <SettingsToggle
                    checked={settings.transparencyEffects}
                    onChange={() =>
                      onUpdateSettings({ transparencyEffects: !settings.transparencyEffects })
                    }
                    label={isId ? 'Efek Transparansi' : 'Transparency Effects'}
                  />
                }
              />
              <SettingsRow
                icon={<BatteryCharging className="w-4 h-4" />}
                title={isId ? 'Mode Sadar Baterai' : 'Battery-Aware Mode'}
                description={
                  batteryPercent !== null
                    ? `${batteryPercent}% ${batteryCharging ? '(Charging)' : '(Battery)'}`
                    : isId
                      ? 'Kurangi efek berat saat baterai rendah.'
                      : 'Reduce heavy visual effects on low battery.'
                }
                right={
                  <SettingsToggle
                    checked={settings.batteryAwareMode}
                    onChange={() =>
                      onUpdateSettings({ batteryAwareMode: !settings.batteryAwareMode })
                    }
                    label="Battery-Aware Mode"
                  />
                }
              />
            </div>
          </SettingsCard>

          <SettingsCard
            title={isId ? 'Pemantauan Memori & GPU' : 'Memory & GPU Monitoring'}
            icon={<Cpu className="w-4 h-4" />}
          >
            <div className="space-y-3 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  {isId ? 'RAM Host (deviceMemory)' : 'Host RAM (deviceMemory)'}
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                  {memGb ? `~${memGb.toFixed(1)} GB` : 'N/A'}
                </span>
              </div>
              {heapUsedMb !== null && heapLimitMb !== null ? (
                <div className="space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600 dark:text-slate-300">JS Heap (Tab)</span>
                    <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300">
                      {heapUsedMb.toFixed(1)} MB / {heapLimitMb.toFixed(0)} MB
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full nexora-accent-btn rounded-full transition-all"
                      style={{ width: `${Math.max(4, heapPct)}%` }}
                    />
                  </div>
                </div>
              ) : (
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  {isId
                    ? 'Browser ini tidak mengekspos performance.memory. Di Android 10+, RAM dipantau via ActivityManager.MemoryInfo.'
                    : 'This browser does not expose performance.memory. On Android 10+, RAM is monitored via ActivityManager.MemoryInfo.'}
                </p>
              )}
              <div className="pt-2 border-t border-slate-200/70 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={onOptimizeMemory}
                  className="nexora-accent-btn h-8 px-3.5 rounded-xl text-white text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {isId ? 'Optimasi Cache UI' : 'Optimize UI Cache'}
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchApp('gpu')}
                  className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  {gpu.apiDetected} · {isId ? 'Diagnostik GPU' : 'GPU Diagnostics'}
                </button>
              </div>
              {optimizeFeedback && (
                <p className="text-[11px] text-emerald-600 dark:text-emerald-400">
                  {optimizeFeedback}
                </p>
              )}
            </div>
          </SettingsCard>
        </div>
      </div>
    );
  }

  if (subView === 'storage') {
    return (
      <div className="space-y-4">
        {backButton}
        <SettingsCard
          title={isId ? 'Penyimpanan & Ruang Berkas' : 'Storage & File Space'}
          icon={<HardDrive className="w-4 h-4" />}
          action={
            <button
              type="button"
              onClick={() => onLaunchApp('files')}
              className="text-xs font-medium text-blue-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              {isId ? 'Buka File Manager' : 'Open File Manager'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-medium text-slate-800 dark:text-slate-100">
                {isId ? 'Kuota Penyimpanan Host' : 'Host Storage Quota'}
              </span>
              <span className="font-mono tabular-nums text-sky-700 dark:text-sky-300">
                {storageLabel}
              </span>
            </div>
            {storage.supported && (
              <div className="h-2.5 w-full rounded-full bg-slate-200/90 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-sky-400 to-blue-600 rounded-full transition-all"
                  style={{ width: `${Math.max(2, storagePct)}%` }}
                />
              </div>
            )}
            <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 pt-1">
              <SettingsRow
                title={isId ? 'Isolasi Prefix filesDir' : 'Isolated filesDir Prefix'}
                description={
                  isId
                    ? 'Data runtime dipisahkan dari penyimpanan utama perangkat.'
                    : 'Runtime data is isolated from primary device storage.'
                }
                right={
                  <SettingsToggle
                    checked={settings.runtimeIsolationEnabled}
                    onChange={() =>
                      onUpdateSettings({
                        runtimeIsolationEnabled: !settings.runtimeIsolationEnabled,
                      })
                    }
                    label="Runtime Isolation"
                  />
                }
              />
              <SettingsRow
                title={isId ? 'Akses Berkas SAF Saja' : 'SAF-Only File Access'}
                description={
                  isId
                    ? 'Gunakan Storage Access Framework resmi Android.'
                    : 'Use official Android Storage Access Framework.'
                }
                right={
                  <SettingsToggle
                    checked={settings.safOnlyPolicy}
                    onChange={() =>
                      onUpdateSettings({ safOnlyPolicy: !settings.safOnlyPolicy })
                    }
                    label="SAF-Only File Access"
                  />
                }
              />
            </div>
          </div>
        </SettingsCard>
      </div>
    );
  }

  if (subView === 'multitasking') {
    return (
      <div className="space-y-4">
        {backButton}
        <SettingsCard
          title={isId ? 'Multitugas & Skala Tampilan' : 'Multitasking & Display Scale'}
          icon={<Layers className="w-4 h-4" />}
        >
          <div className="space-y-4 text-xs">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-medium text-slate-900 dark:text-slate-100">
                    {isId ? 'Skala Tampilan Desktop' : 'Display Scale'}
                  </div>
                  <div className="text-[11px] text-slate-600 dark:text-slate-400">
                    {isId
                      ? 'Mengubah ukuran jendela, ikon, dan taskbar secara proporsional. Default: 75%.'
                      : 'Scales windows, icons, and taskbar proportionally. Default: 75%.'}
                  </div>
                </div>
                <span className="font-mono font-semibold tabular-nums text-sky-700 dark:text-sky-300">
                  {Math.round(settings.desktopScale * 100)}%
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DISPLAY_SCALE_PRESETS.map((preset) => {
                  const pct = Math.round(preset * 100);
                  const active = Math.abs(settings.desktopScale - preset) < 0.005;
                  return (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => onUpdateSettings({ desktopScale: preset })}
                      className={`h-8 px-2.5 rounded-lg text-xs font-mono tabular-nums border cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-sky-300/70'
                          : 'bg-white/65 dark:bg-[#081234]/80 text-slate-700 dark:text-slate-200 border-slate-300/80 dark:border-blue-400/25 hover:border-sky-400/60'
                      }`}
                    >
                      {pct}%{preset === DEFAULT_DISPLAY_SCALE ? ' *' : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 py-3 border-t border-slate-200/70 dark:border-blue-400/15">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-xs font-medium text-slate-800 dark:text-slate-100">
                    {isId ? 'Display Mode (Android System Bars)' : 'Display Mode (Android System Bars)'}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {isId
                      ? 'Sembunyikan tombol navigasi Android otomatis (Immersive Sticky Mode). Geser dari tepi layar untuk menampilkan sementara.'
                      : 'Automatically hide Android navigation buttons (Immersive Sticky Mode). Swipe from screen edge to reveal temporarily.'}
                  </div>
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
                        const mode: SystemBarsDisplayMode = opt.id;
                        onUpdateSettings({ systemBarsDisplayMode: mode });
                        if (mode === 'fullscreen') {
                          void requestBrowserFullscreenSafe();
                        }
                      }}
                      className={`h-8 px-2.5 rounded-lg text-xs font-medium border cursor-pointer transition-colors ${
                        active
                          ? 'bg-blue-600 text-white border-sky-300/70 shadow-sm'
                          : 'bg-white/65 dark:bg-[#081234]/80 text-slate-700 dark:text-slate-200 border-slate-300/80 dark:border-blue-400/25 hover:border-sky-400/60'
                      }`}
                    >
                      {isId ? opt.labelId : opt.labelEn}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
              <SettingsRow
                icon={<SlidersHorizontal className="w-4 h-4" />}
                title={isId ? 'Indikator Aplikasi Berjalan' : 'Running App Indicators'}
                description={
                  isId
                    ? 'Tampilkan penanda aplikasi aktif di taskbar.'
                    : 'Show active indicator beneath open taskbar apps.'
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
                icon={<Layers className="w-4 h-4" />}
                title={isId ? 'Izin Overlay & Freeform Android' : 'Android Overlay & Freeform'}
                description={
                  isId
                    ? 'Kelola SYSTEM_ALERT_WINDOW & Mini-Dock Overlay di halaman Aplikasi.'
                    : 'Manage SYSTEM_ALERT_WINDOW & Mini-Dock Overlay inside Apps.'
                }
                onClick={() => onNavigate('apps')}
              />
            </div>
          </div>
        </SettingsCard>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      {/* Windows 11 Style Hero Device Card */}
      <div className="nexora-settings-hero-win11 rounded-2xl px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <DeviceMonitorArt wallpaperSrc={currentWp.src} wallpaperAlt={currentWp.name} />
          <div className="min-w-0">
            {editingName ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitDeviceName();
                }}
                className="flex items-center gap-2 flex-wrap"
              >
                <input
                  type="text"
                  value={draftDeviceName}
                  onChange={(e) => setDraftDeviceName(e.target.value)}
                  maxLength={32}
                  autoFocus
                  aria-label={isId ? 'Nama Perangkat Baru' : 'New Device Name'}
                  className="h-8 px-2.5 rounded-lg text-sm font-bold nexora-settings-search text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                />
                <button
                  type="submit"
                  className="h-8 px-2.5 rounded-lg nexora-accent-btn text-white text-xs font-medium cursor-pointer"
                >
                  {isId ? 'Simpan' : 'Save'}
                </button>
              </form>
            ) : (
              <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {profile.deviceName}
              </h2>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 truncate">
              {platformName} · Android 10+ (ARM64)
            </p>
            {!editingName && (
              <button
                type="button"
                onClick={() => setEditingName(true)}
                className="mt-1 text-xs font-medium text-blue-700 dark:text-sky-300 hover:underline cursor-pointer"
              >
                {isId ? 'Ganti nama' : 'Rename'}
              </button>
            )}
          </div>
        </div>

        <div className="flex sm:flex-col items-center sm:items-end justify-between gap-1 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-300/40 dark:border-blue-400/20">
          <div className="inline-flex items-center gap-2 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            <BatteryCharging className="w-5 h-5 text-slate-700 dark:text-sky-300" />
            <span>{batteryPercent !== null ? `${batteryPercent}%` : 'AC'}</span>
          </div>
          <span className="text-[11px] text-slate-600 dark:text-slate-300">
            {batteryPercent !== null
              ? batteryCharging
                ? isId
                  ? 'Mengisi daya'
                  : 'Charging'
                : isId
                  ? 'Mode baterai'
                  : 'On battery'
              : isId
                ? 'Host tanpa info baterai'
                : 'Battery info unavailable'}
          </span>
        </div>
      </div>

      {/* Windows 11 Style Translucent Fluent Row Cards */}
      <div className="space-y-2.5 pt-1">
        <Win11SettingRowCard
          icon={<Gauge className="w-4.5 h-4.5" />}
          tone="sky"
          title={isId ? 'Performa' : 'Performance'}
          description={
            isId
              ? 'Profil daya, kualitas animasi RAM 3 GB, memori & mode gelap'
              : 'Power profile, 3 GB RAM animations, memory & dark mode'
          }
          onClick={() => setSubView('performance')}
        />
        <Win11SettingRowCard
          icon={<HardDrive className="w-4.5 h-4.5" />}
          tone="violet"
          title={isId ? 'Penyimpanan' : 'Storage'}
          description={`${storageLabel} · ${isId ? 'Ruang penyimpanan, isolasi filesDir & SAF' : 'Storage space, filesDir isolation & SAF'}`}
          onClick={() => setSubView('storage')}
        />
        <Win11SettingRowCard
          icon={<Layers className="w-4.5 h-4.5" />}
          tone="blue"
          title={isId ? 'Multitugas' : 'Multitasking'}
          description={
            isId
              ? `Skala tampilan ${Math.round(settings.desktopScale * 100)}%, jendela mengambang & taskbar`
              : `Display scale ${Math.round(settings.desktopScale * 100)}%, floating windows & taskbar`
          }
          onClick={() => setSubView('multitasking')}
        />
        <Win11SettingRowCard
          icon={<Monitor className="w-4.5 h-4.5" />}
          tone="cyan"
          title={isId ? 'Informasi perangkat' : 'Device information'}
          description={
            isId
              ? `CPU arm64-v8a, RAM ${memGb ? `~${memGb.toFixed(1)} GB` : 'N/A'}, GPU ${gpu.apiDetected}`
              : `arm64-v8a CPU, RAM ${memGb ? `~${memGb.toFixed(1)} GB` : 'N/A'}, GPU ${gpu.apiDetected}`
          }
          onClick={() => setSubView('device')}
        />
        <Win11SettingRowCard
          icon={<Info className="w-4.5 h-4.5" />}
          tone="teal"
          title={isId ? 'Informasi versi NEXORA' : 'NEXORA version info'}
          description={
            isId
              ? 'Build lokal v1.0.0 · Riwayat pembaruan, lisensi & ekspor ZIP'
              : 'Local build v1.0.0 · Update history, licenses & ZIP export'
          }
          onClick={() => onNavigate('updates')}
        />
      </div>
    </div>
  );
}

function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
      <dt className="text-slate-600 dark:text-slate-400">{label}</dt>
      <dd className="font-mono tabular-nums text-slate-900 dark:text-white sm:text-right break-words">
        {value}
      </dd>
    </div>
  );
}
