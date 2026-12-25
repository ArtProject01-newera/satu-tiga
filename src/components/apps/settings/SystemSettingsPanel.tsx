import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Clock,
  Cpu,
  Globe,
  HardDrive,
  Laptop,
  Moon,
  Palette,
  Rocket,
  Settings2,
  Volume2,
  Zap,
} from 'lucide-react';
import { WALLPAPERS } from '../../../data/desktopApps';
import type {
  AppLanguage,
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
  DevicePhoneArt,
  HeroWaveBanner,
  SettingsCard,
  SettingsRow,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsPrimitives';

interface SystemSettingsPanelProps {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateTheme: (theme: ThemeMode) => void;
  onApplyPerformanceProfile: (profile: PerformanceProfile) => void;
  onOptimizeMemory: () => void;
  onNavigate: (section: SettingsSectionId) => void;
  onOpenSystemInfo: () => void;
  optimizeFeedback: string | null;
}

type SystemSubView = 'overview' | 'device' | 'language' | 'datetime';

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
  onUpdateSettings,
  onUpdateTheme,
  onApplyPerformanceProfile,
  onOptimizeMemory,
  onNavigate,
  onOpenSystemInfo,
  optimizeFeedback,
}: SystemSettingsPanelProps) {
  const [subView, setSubView] = useState<SystemSubView>('overview');
  const [now, setNow] = useState(() => new Date());
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    void probeBrowserStorage().then(setStorage);
  }, []);

  const isId = settings.language === 'id';
  const memGb = probeBrowserMemoryGb();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const platformName = getFriendlyPlatform();
  const currentWp = WALLPAPERS.find((w) => w.id === settings.wallpaper) ?? WALLPAPERS[0];
  const gpu = probeBrowserGpu();

  const formattedDateTime = now.toLocaleString(isId ? 'id-ID' : 'en-US', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: !settings.clock24Hour,
  });

  const storageLabel = storage.supported
    ? `${formatBytesHuman(storage.usageBytes)} / ${formatBytesHuman(storage.quotaBytes)}`
    : isId
      ? 'Kuota browser N/A'
      : 'Browser quota N/A';

  if (subView === 'device') {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const viewportLabel =
      typeof window !== 'undefined' ? `${window.innerWidth} × ${window.innerHeight}` : 'N/A';

    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubView('overview')}
          className="h-8 px-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-400/25 text-xs font-medium text-blue-700 dark:text-sky-200 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {isId ? 'Kembali ke Ringkasan' : 'Back to Overview'}
        </button>

        <SettingsCard
          title={isId ? 'Detail Perangkat & Target Android' : 'Device Details & Android Target'}
          icon={<Cpu className="w-4 h-4" />}
          action={
            <button
              type="button"
              onClick={onOpenSystemInfo}
              className="text-xs font-medium text-blue-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
            >
              {isId ? 'Buka System Info' : 'Open System Info'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <dl className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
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
            <SpecRow
              label={isId ? 'Penyimpanan' : 'Storage'}
              value={storageLabel}
            />
            <SpecRow
              label={isId ? 'GPU Host (WebGL)' : 'Host GPU (WebGL)'}
              value={`${gpu.apiDetected} · ${gpu.renderer}`}
            />
            <SpecRow label={isId ? 'Resolusi & DPR' : 'Viewport & DPR'} value={`${viewportLabel} (${dpr}×)`} />
            <SpecRow label={isId ? 'Zona Waktu' : 'Timezone'} value={timezone} />
          </dl>
          <p className="mt-3 text-[11px] text-slate-500 dark:text-slate-400">
            {isId
              ? 'Di perangkat Android asli, nilai nama perangkat, RAM ActivityManager, dan StatFs penyimpanan diambil langsung via JNI/Android SDK.'
              : 'On a real Android device, device model, ActivityManager RAM, and StatFs storage are read directly via JNI and the Android SDK.'}
          </p>
        </SettingsCard>
      </div>
    );
  }

  if (subView === 'language') {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubView('overview')}
          className="h-8 px-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-400/25 text-xs font-medium text-blue-700 dark:text-sky-200 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {isId ? 'Kembali ke Ringkasan' : 'Back to Overview'}
        </button>

        <SettingsCard
          title={isId ? 'Bahasa & Wilayah' : 'Language & Region'}
          icon={<Globe className="w-4 h-4" />}
        >
          <div className="space-y-2 divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Bahasa Antarmuka Settings' : 'Settings Interface Language'}
              description={
                isId
                  ? 'Pilih bahasa utama untuk label dan format tanggal.'
                  : 'Choose primary language for labels and date formatting.'
              }
              right={
                <SettingsSegmented<AppLanguage>
                  options={[
                    { id: 'id', label: 'Indonesia' },
                    { id: 'en', label: 'English' },
                  ]}
                  value={settings.language}
                  onChange={(language) => onUpdateSettings({ language })}
                />
              }
            />
            <SettingsRow
              title={isId ? 'Format Wilayah Aktif' : 'Active Region Format'}
              description={
                isId
                  ? 'Mempengaruhi tampilan tanggal pada Settings Center.'
                  : 'Affects date formatting inside Settings Center.'
              }
              right={
                <span className="text-xs font-mono text-sky-600 dark:text-sky-300">
                  {settings.language === 'id' ? 'id-ID (WIB/Host)' : 'en-US (Host)'}
                </span>
              }
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  if (subView === 'datetime') {
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setSubView('overview')}
          className="h-8 px-3 rounded-xl bg-blue-500/10 hover:bg-blue-500/20 border border-blue-400/25 text-xs font-medium text-blue-700 dark:text-sky-200 inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {isId ? 'Kembali ke Ringkasan' : 'Back to Overview'}
        </button>

        <SettingsCard
          title={isId ? 'Tanggal & Waktu' : 'Date & Time'}
          icon={<Clock className="w-4 h-4" />}
        >
          <div className="mb-4 p-4 rounded-xl bg-blue-500/10 dark:bg-[#070f2b]/75 border border-blue-400/20 flex items-center justify-between gap-4">
            <div>
              <div className="text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {now.toLocaleTimeString(isId ? 'id-ID' : 'en-US', {
                  hour: '2-digit',
                  minute: '2-digit',
                  second: '2-digit',
                  hour12: !settings.clock24Hour,
                })}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{timezone}</div>
            </div>
            <span className="text-xs font-mono text-sky-600 dark:text-sky-300">
              {isId ? 'Sinkron host' : 'Host synced'}
            </span>
          </div>

          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Format 24 Jam' : '24-Hour Format'}
              description={
                isId
                  ? 'Berlaku langsung pada jam Taskbar dan Settings.'
                  : 'Applies live to Taskbar clock and Settings.'
              }
              right={
                <SettingsToggle
                  checked={settings.clock24Hour}
                  onChange={() => onUpdateSettings({ clock24Hour: !settings.clock24Hour })}
                  label="Format 24 Jam"
                />
              }
            />
            <SettingsRow
              title={isId ? 'Tampilkan Detik di Taskbar' : 'Show Seconds in Taskbar'}
              description={
                isId
                  ? 'Memperbarui jam taskbar setiap detik.'
                  : 'Updates the taskbar clock every second.'
              }
              right={
                <SettingsToggle
                  checked={settings.showTaskbarClockSeconds}
                  onChange={() =>
                    onUpdateSettings({
                      showTaskbarClockSeconds: !settings.showTaskbarClockSeconds,
                    })
                  }
                  label="Tampilkan Detik di Taskbar"
                />
              }
            />
          </div>
        </SettingsCard>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <HeroWaveBanner
        version="v1.0.0"
        subtitle="Desktop Experience, in Your Hand"
        statusLabel={isId ? 'Sistem terbaru' : 'Up to date'}
        onCheckUpdates={() => onNavigate('about')}
      />

      {/* 2x2 Bento Grid matching Reference Image */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        {/* Card 1: Informasi Perangkat */}
        <SettingsCard
          title={isId ? 'Informasi Perangkat' : 'Device Information'}
          icon={<Laptop className="w-4 h-4" />}
          action={
            <button
              type="button"
              onClick={() => setSubView('device')}
              className="text-xs font-medium text-blue-600 dark:text-sky-300 hover:text-sky-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              {isId ? 'Lihat detail' : 'View details'}
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          }
        >
          <div className="flex items-center gap-4 sm:gap-5">
            <DevicePhoneArt />
            <dl className="flex-1 min-w-0 space-y-2.5 text-xs">
              <DeviceRow
                icon={<Laptop className="w-3.5 h-3.5" />}
                label={isId ? 'Nama Perangkat' : 'Device'}
                value={platformName}
              />
              <DeviceRow
                icon={<Cpu className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />}
                label={isId ? 'Android Target' : 'Android Target'}
                value="10+ (API 29) · ARM64"
              />
              <DeviceRow
                icon={<HardDrive className="w-3.5 h-3.5" />}
                label="RAM"
                value={memGb ? `~${memGb.toFixed(2)} GB` : isId ? 'Host N/A' : 'Host N/A'}
              />
              <DeviceRow
                icon={<HardDrive className="w-3.5 h-3.5 text-violet-500 dark:text-violet-300" />}
                label={isId ? 'Penyimpanan' : 'Storage'}
                value={storageLabel}
              />
            </dl>
          </div>
        </SettingsCard>

        {/* Card 2: Pengaturan Umum */}
        <SettingsCard
          title={isId ? 'Pengaturan Umum' : 'General Settings'}
          icon={<Settings2 className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              icon={<Globe className="w-4 h-4" />}
              title={isId ? 'Bahasa & Wilayah' : 'Language & Region'}
              onClick={() => setSubView('language')}
              right={
                <span className="inline-flex items-center gap-1 text-xs text-slate-500 dark:text-slate-300">
                  {settings.language === 'id' ? 'Indonesia' : 'English'}
                  <ChevronRight className="w-4 h-4 opacity-70" />
                </span>
              }
            />
            <SettingsRow
              icon={<Clock className="w-4 h-4" />}
              title={isId ? 'Tanggal & Waktu' : 'Date & Time'}
              onClick={() => setSubView('datetime')}
              right={
                <span className="inline-flex items-center gap-1 text-xs font-mono tabular-nums text-slate-500 dark:text-slate-300">
                  {formattedDateTime}
                  <ChevronRight className="w-4 h-4 opacity-70" />
                </span>
              }
            />
            <SettingsRow
              icon={<Moon className="w-4 h-4" />}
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
              icon={<Volume2 className="w-4 h-4" />}
              title={isId ? 'Suara Sistem' : 'System Sounds'}
              right={
                <SettingsToggle
                  checked={settings.systemSoundsEnabled}
                  onChange={() =>
                    onUpdateSettings({ systemSoundsEnabled: !settings.systemSoundsEnabled })
                  }
                  label={isId ? 'Suara Sistem' : 'System Sounds'}
                />
              }
            />
            <SettingsRow
              icon={<Cpu className="w-4 h-4" />}
              title="Runtime & Components"
              description={
                isId
                  ? 'Kelola Wine, Box64, Mesa, perbaikan, pembaruan & log'
                  : 'Manage Wine, Box64, Mesa, repair, updates & logs'
              }
              onClick={() => onNavigate('runtime')}
              right={<ChevronRight className="w-4 h-4 opacity-70" />}
            />
          </div>
        </SettingsCard>

        {/* Card 3: Tampilan */}
        <SettingsCard
          title={isId ? 'Tampilan' : 'Appearance'}
          icon={<Palette className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              thumbnail={
                <div className="w-16 h-10 rounded-lg overflow-hidden border border-blue-400/30 bg-[#0b1538]">
                  <img
                    src={currentWp.src}
                    alt={currentWp.name}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              }
              title="Wallpaper"
              description={isId ? `Aktif: ${currentWp.name}` : `Active: ${currentWp.name}`}
              onClick={() => onNavigate('personalization')}
            />
            <SettingsRow
              thumbnail={
                <div className="w-16 h-10 rounded-lg bg-gradient-to-br from-sky-400 via-blue-600 to-violet-600 border border-blue-300/35" />
              }
              title={isId ? 'Tema' : 'Theme'}
              description={
                isId
                  ? 'Pilih tema & warna aksen tampilan'
                  : 'Choose visual theme and accent color'
              }
              onClick={() => onNavigate('personalization')}
            />
            <SettingsRow
              thumbnail={
                <div className="w-16 h-10 rounded-lg bg-gradient-to-r from-[#071130] via-sky-500/70 to-indigo-500/70 border border-sky-300/30" />
              }
              title={isId ? 'Efek Transparansi' : 'Transparency Effects'}
              description={
                isId ? 'Aktifkan efek blur & kaca' : 'Enable glass blur effects'
              }
              right={
                <SettingsToggle
                  checked={settings.transparencyEffects}
                  onChange={() =>
                    onUpdateSettings({
                      transparencyEffects: !settings.transparencyEffects,
                    })
                  }
                  label={isId ? 'Efek Transparansi' : 'Transparency Effects'}
                />
              }
            />
          </div>
        </SettingsCard>

        {/* Card 4: Performa */}
        <SettingsCard
          title={isId ? 'Performa' : 'Performance'}
          icon={<Zap className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              icon={<Zap className="w-4 h-4" />}
              title={isId ? 'Mode Performa' : 'Performance Mode'}
              description={
                isId
                  ? 'Seimbangkan performa & baterai'
                  : 'Balance smoothness and battery'
              }
              right={
                <select
                  aria-label={isId ? 'Mode Performa' : 'Performance Mode'}
                  value={settings.performanceProfile}
                  onChange={(e) =>
                    onApplyPerformanceProfile(e.target.value as PerformanceProfile)
                  }
                  className="h-8 px-2.5 rounded-lg text-xs font-medium bg-white dark:bg-[#0c1a47] border border-slate-300 dark:border-blue-400/35 text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <option value="power-saver">{isId ? 'Hemat Daya' : 'Power Saver'}</option>
                  <option value="balanced">{isId ? 'Seimbang' : 'Balanced'}</option>
                  <option value="high-performance">
                    {isId ? 'Performa Tinggi' : 'High Performance'}
                  </option>
                </select>
              }
            />
            <SettingsRow
              icon={<Rocket className="w-4 h-4" />}
              title={isId ? 'Pembersih Memori' : 'Memory Optimizer'}
              description={
                optimizeFeedback ||
                (isId
                  ? 'Bersihkan cache sementara & notifikasi terbaca'
                  : 'Clear transient cache and read notifications')
              }
              right={
                <button
                  type="button"
                  onClick={onOptimizeMemory}
                  className="nexora-accent-btn h-8 px-3.5 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap hover:brightness-110 active:scale-[0.98] transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
                >
                  <Rocket className="w-3.5 h-3.5" />
                  {isId ? 'Optimasi' : 'Optimize'}
                </button>
              }
            />
          </div>
          <p className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-blue-400/15 text-[11px] text-slate-500 dark:text-slate-400">
            {isId
              ? 'Tips RAM 3 GB: gunakan mode Hemat Daya untuk mematikan blur berat dan menjaga transisi tetap ringan.'
              : '3 GB RAM tip: use Power Saver mode to turn off heavy blur and keep transitions responsive.'}
          </p>
        </SettingsCard>
      </div>
    </div>
  );
}

function DeviceRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
      <dt className="flex items-center gap-2 text-slate-500 dark:text-slate-300/90 min-w-0">
        <span className="text-blue-500 dark:text-sky-300 shrink-0">{icon}</span>
        <span className="truncate">{label}</span>
      </dt>
      <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-white truncate max-w-[165px]">
        {value}
      </dd>
    </div>
  );
}

function SpecRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-mono tabular-nums text-slate-900 dark:text-white sm:text-right break-words">
        {value}
      </dd>
    </div>
  );
}
