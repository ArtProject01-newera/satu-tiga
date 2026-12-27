import { useEffect, useMemo, useState } from 'react';
import { useVisibilityClock } from '../../../utils/useVisibilityClock';
import {
  ArrowUpRight,
  Bluetooth,
  CheckCircle2,
  Clock,
  Download,
  Globe,
  HardDrive,
  History,
  Info,
  Laptop,
  Lock,
  Monitor,
  Plane,
  RefreshCw,
  ShieldCheck,
  Signal,
  Sun,
  User,
  Volume2,
  Wifi,
} from 'lucide-react';
import { getSourceProjectStats } from '../../../data/androidProject';
import type { AppId, AppLanguage, DesktopSettings } from '../../../data/types';
import type { SettingsUserProfile } from '../../../utils/settingsProfile';
import { SettingsCard, SettingsRow, SettingsSegmented, SettingsToggle } from './SettingsPrimitives';
import { detectActualRuntimeArchitecture } from '../../../utils/dynamicRuntimeManifest';
import {
  DEFAULT_APP_VERSION_CODE,
  DEFAULT_APP_VERSION_NAME,
  type OtaAppInfo,
  type OtaChannel,
  type OtaPrefs,
  type OtaUpdateMetadata,
} from '../../../utils/otaUpdateEngine';

function getFriendlyPlatform(): string {
  if (typeof navigator === 'undefined') return 'Web Desktop Host';
  const ua = navigator.userAgent;
  if (/Android/i.test(ua)) return 'Android Host';
  if (/Windows/i.test(ua)) return 'Windows Host';
  if (/Mac OS X|Macintosh/i.test(ua)) return 'macOS Host';
  if (/Linux/i.test(ua)) return 'Linux Host';
  return navigator.platform || 'Web Desktop Host';
}

export function DevicesPanel({
  settings,
  onUpdateSettings,
  onLaunchApp,
}: {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
}) {
  const isId = settings.language === 'id';
  const [btStatus, setBtStatus] = useState<'checking' | 'supported' | 'unavailable'>('checking');
  const [btMsg, setBtMsg] = useState<string | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & {
      bluetooth?: { getAvailability?: () => Promise<boolean> };
    };
    if (!nav.bluetooth) {
      setBtStatus('unavailable');
      return;
    }
    if (typeof nav.bluetooth.getAvailability === 'function') {
      nav.bluetooth
        .getAvailability()
        .then((avail) => setBtStatus(avail ? 'supported' : 'unavailable'))
        .catch(() => setBtStatus('unavailable'));
    } else {
      setBtStatus('supported');
    }
  }, []);

  const viewportLabel =
    typeof window !== 'undefined'
      ? `${window.innerWidth} × ${window.innerHeight} · ${window.devicePixelRatio || 1}× DPR`
      : 'N/A';

  const handleScanBt = () => {
    if (btStatus !== 'supported') {
      setBtMsg(
        isId
          ? 'Host preview ini tidak mengekspos adapter Bluetooth. Di APK Android 10+, status dan pairing dikelola via BluetoothManager OS.'
          : 'This preview host does not expose a Bluetooth adapter. On Android 10+ APK builds, pairing is managed via OS BluetoothManager.'
      );
      return;
    }
    setBtMsg(
      isId
        ? 'Adapter Bluetooth terdeteksi pada host. Pemindaian perangkat membutuhkan izin pengguna saat pairing.'
        : 'Bluetooth adapter detected on host. Device scanning requires user permission during pairing.'
    );
  };

  return (
    <div className="space-y-4">
      <SettingsCard
        title={isId ? 'Bluetooth & Konektivitas' : 'Bluetooth & Connectivity'}
        icon={<Bluetooth className="w-4 h-4" />}
        action={
          <button
            type="button"
            onClick={handleScanBt}
            className="h-8 px-3 rounded-xl nexora-accent-btn text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Bluetooth className="w-3.5 h-3.5" />
            {isId ? 'Periksa Adapter' : 'Check Adapter'}
          </button>
        }
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          <SettingsRow
            icon={<Bluetooth className="w-4 h-4" />}
            title="Bluetooth"
            description={
              btStatus === 'checking'
                ? isId
                  ? 'Memeriksa dukungan adapter...'
                  : 'Checking adapter support...'
                : btStatus === 'supported'
                  ? isId
                    ? 'Adapter Bluetooth terdeteksi di host'
                    : 'Bluetooth adapter detected on host'
                  : isId
                    ? 'Tidak diekspos di host preview (dikelola Android OS pada APK)'
                    : 'Not exposed in preview host (managed by Android OS on APK)'
            }
            right={
              <SettingsToggle
                checked={settings.bluetoothEnabled}
                onChange={() =>
                  onUpdateSettings({ bluetoothEnabled: !settings.bluetoothEnabled })
                }
                label="Bluetooth"
              />
            }
          />
          <SettingsRow
            icon={<Wifi className="w-4 h-4" />}
            title="Wi-Fi"
            description={
              isId
                ? 'Preferensi indikator jaringan nirkabel'
                : 'Wireless network quick toggle preference'
            }
            right={
              <SettingsToggle
                checked={settings.wifiEnabled}
                onChange={() => onUpdateSettings({ wifiEnabled: !settings.wifiEnabled })}
                label="Wi-Fi"
              />
            }
          />
          <SettingsRow
            icon={<Signal className="w-4 h-4" />}
            title={isId ? 'Data Seluler' : 'Mobile Data'}
            description={
              isId
                ? 'Status koneksi seluler pada Control Center'
                : 'Cellular connection quick toggle state'
            }
            right={
              <SettingsToggle
                checked={settings.mobileDataEnabled}
                onChange={() =>
                  onUpdateSettings({ mobileDataEnabled: !settings.mobileDataEnabled })
                }
                label={isId ? 'Data Seluler' : 'Mobile Data'}
              />
            }
          />
          <SettingsRow
            icon={<Plane className="w-4 h-4" />}
            title={isId ? 'Mode Pesawat' : 'Airplane Mode'}
            description={
              isId
                ? 'Nonaktifkan sementara seluruh toggle nirkabel'
                : 'Temporarily disable wireless toggles'
            }
            right={
              <SettingsToggle
                checked={settings.airplaneMode}
                onChange={() =>
                  onUpdateSettings({
                    airplaneMode: !settings.airplaneMode,
                    ...(!settings.airplaneMode
                      ? { wifiEnabled: false, bluetoothEnabled: false, mobileDataEnabled: false }
                      : {}),
                  })
                }
                label={isId ? 'Mode Pesawat' : 'Airplane Mode'}
              />
            }
          />
        </div>
        {btMsg && (
          <p className="mt-3 p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-[11.5px] text-sky-900 dark:text-sky-100">
            {btMsg}
          </p>
        )}
      </SettingsCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Manajemen Perangkat & Kontrol' : 'Device Controls'}
          icon={<Monitor className="w-4 h-4" />}
        >
          <div className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                  <Sun className="w-4 h-4 text-amber-500" />
                  {isId ? 'Kecerahan Tampilan' : 'Display Brightness'}
                </span>
                <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300">
                  {settings.brightnessPercent}%
                </span>
              </div>
              <input
                type="range"
                min={30}
                max={100}
                value={settings.brightnessPercent}
                onChange={(e) =>
                  onUpdateSettings({ brightnessPercent: Number(e.target.value) })
                }
                aria-label={isId ? 'Kecerahan Tampilan' : 'Display Brightness'}
                className="w-full accent-sky-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-2 font-medium text-slate-800 dark:text-slate-100">
                  <Volume2 className="w-4 h-4 text-blue-500" />
                  {isId ? 'Volume Sistem' : 'System Volume'}
                </span>
                <span className="font-mono tabular-nums text-sky-600 dark:text-sky-300">
                  {settings.volumePercent}%
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={settings.volumePercent}
                onChange={(e) =>
                  onUpdateSettings({ volumePercent: Number(e.target.value) })
                }
                aria-label={isId ? 'Volume Sistem' : 'System Volume'}
                className="w-full accent-blue-500"
              />
            </div>

            <SettingsRow
              title={isId ? 'Jangan Ganggu (DND)' : 'Do Not Disturb'}
              description={
                isId
                  ? 'Redam suara dan popup notifikasi sementara'
                  : 'Silence sounds and temporary notification popups'
              }
              right={
                <SettingsToggle
                  checked={settings.dndEnabled}
                  onChange={() => onUpdateSettings({ dndEnabled: !settings.dndEnabled })}
                  label={isId ? 'Jangan Ganggu' : 'Do Not Disturb'}
                />
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Koneksi Perangkat & Penyimpanan' : 'Connected Devices & Storage'}
          icon={<HardDrive className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                {isId ? 'Platform Host' : 'Host Platform'}
              </span>
              <span className="font-mono text-slate-900 dark:text-white">{getFriendlyPlatform()}</span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                {isId ? 'Layar Aktif' : 'Active Display'}
              </span>
              <span className="font-mono tabular-nums text-slate-900 dark:text-white">
                {viewportLabel}
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between gap-3">
              <span className="text-slate-600 dark:text-slate-300">
                {isId ? 'Akses Penyimpanan Eksternal' : 'External Storage Access'}
              </span>
              <span className="font-mono text-sky-600 dark:text-sky-300">SAF</span>
            </div>
          </div>
          <div className="pt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onLaunchApp('files')}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HardDrive className="w-3.5 h-3.5" />
              {isId ? 'Buka File Manager' : 'Open File Manager'}
            </button>
            <button
              type="button"
              onClick={() => onLaunchApp('gpu')}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Monitor className="w-3.5 h-3.5" />
              {isId ? 'Inspektor Grafis' : 'GPU Inspector'}
            </button>
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}

export function AccountPanel({
  settings,
  profile,
  onUpdateProfile,
  onOpenLockscreen,
  onExportZip,
}: {
  settings: DesktopSettings;
  profile: SettingsUserProfile;
  onUpdateProfile: (patch: Partial<SettingsUserProfile>) => void;
  onOpenLockscreen: () => void;
  onExportZip: () => void;
}) {
  const isId = settings.language === 'id';
  const [nameInput, setNameInput] = useState(profile.userName);
  const [roleInput, setRoleInput] = useState(profile.userRole);
  const [deviceInput, setDeviceInput] = useState(profile.deviceName);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  useEffect(() => {
    setNameInput(profile.userName);
    setRoleInput(profile.userRole);
    setDeviceInput(profile.deviceName);
  }, [profile.userName, profile.userRole, profile.deviceName]);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateProfile({
      userName: nameInput,
      userRole: roleInput,
      deviceName: deviceInput,
    });
    setSavedNotice(
      isId
        ? 'Profil dan nama perangkat berhasil disimpan secara lokal.'
        : 'Profile and device name saved locally.'
    );
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const initials = (profile.userName || 'U').trim().charAt(0).toUpperCase();

  return (
    <div className="space-y-4">
      <div className="nexora-settings-hero-win11 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-2xl font-bold flex items-center justify-center shadow-lg shrink-0 border-2 border-white/75">
            {initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white truncate">
              {profile.userName}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
              {profile.userRole} · {profile.deviceName}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isId
                ? 'Akun lokal sandbox — tanpa sinkronisasi cloud & tanpa menyimpan PIN.'
                : 'Local sandbox account — zero cloud sync & no PIN storage.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenLockscreen}
          className="h-9 px-3.5 rounded-xl nexora-accent-btn text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-center cursor-pointer"
        >
          <Lock className="w-3.5 h-3.5" />
          {isId ? 'Pratinjau Lockscreen' : 'Preview Lockscreen'}
        </button>
      </div>

      <SettingsCard
        title={isId ? 'Profil Pengguna & Nama Perangkat' : 'User Profile & Device Name'}
        icon={<User className="w-4 h-4" />}
      >
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {isId ? 'Nama Tampilan' : 'Display Name'}
              </span>
              <input
                type="text"
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                maxLength={32}
                className="w-full h-9 px-3 rounded-xl nexora-settings-search text-xs text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">
                {isId ? 'Peran / Label Akun' : 'Account Label'}
              </span>
              <input
                type="text"
                value={roleInput}
                onChange={(e) => setRoleInput(e.target.value)}
                maxLength={40}
                className="w-full h-9 px-3 rounded-xl nexora-settings-search text-xs text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
              />
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
              <Laptop className="w-3.5 h-3.5 text-sky-500" />
              {isId ? 'Nama Perangkat' : 'Device Name'}
            </span>
            <input
              type="text"
              value={deviceInput}
              onChange={(e) => setDeviceInput(e.target.value)}
              maxLength={32}
              className="w-full h-9 px-3 rounded-xl nexora-settings-search font-mono text-xs text-slate-900 dark:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            />
          </label>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="submit"
              className="h-8.5 px-4 rounded-xl nexora-accent-btn text-white text-xs font-medium cursor-pointer"
            >
              {isId ? 'Simpan Perubahan' : 'Save Changes'}
            </button>
            {savedNotice && (
              <span className="text-[11.5px] text-emerald-600 dark:text-emerald-300">
                {savedNotice}
              </span>
            )}
          </div>
        </form>
      </SettingsCard>

      <SettingsCard
        title={isId ? 'Informasi Akun & Cadangan' : 'Account Details & Backup'}
        icon={<ShieldCheck className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-300">
              {isId ? 'Jenis Akun' : 'Account Type'}
            </span>
            <span className="font-medium text-slate-900 dark:text-white">
              {isId ? 'Lokal (Non-Root Sandbox)' : 'Local (Non-Root Sandbox)'}
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-300">
              {isId ? 'Penyimpanan Preferensi' : 'Preference Storage'}
            </span>
            <span className="font-mono text-slate-900 dark:text-white">
              localStorage / DataStore
            </span>
          </div>
          <div className="py-2.5 flex items-center justify-between gap-3">
            <span className="text-slate-600 dark:text-slate-300">
              {isId ? 'Ekspor Proyek Android' : 'Export Android Project'}
            </span>
            <button
              type="button"
              onClick={onExportZip}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isId ? 'Ekspor ZIP' : 'Export ZIP'}
            </button>
          </div>
        </div>
      </SettingsCard>
    </div>
  );
}

export function TimeLanguagePanel({
  settings,
  onUpdateSettings,
}: {
  settings: DesktopSettings;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
}) {
  const isId = settings.language === 'id';
  const now = useVisibilityClock({ tickSeconds: true });

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
  const liveTime = now.toLocaleTimeString(isId ? 'id-ID' : 'en-US', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: !settings.clock24Hour,
  });
  const liveDate = now.toLocaleDateString(isId ? 'id-ID' : 'en-US', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  return (
    <div className="space-y-4">
      <div className="nexora-settings-hero-win11 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="text-3xl font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-none">
            {liveTime}
          </div>
          <div className="text-xs text-slate-600 dark:text-slate-300 mt-1.5">{liveDate}</div>
        </div>
        <div className="text-xs text-left sm:text-right">
          <div className="font-semibold text-slate-800 dark:text-slate-100">
            {isId ? 'Zona Waktu' : 'Time Zone'}
          </div>
          <div className="font-mono text-sky-700 dark:text-sky-300 mt-0.5">{timezone}</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            {isId ? 'Sinkron otomatis dengan jam host' : 'Synced automatically with host clock'}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Format Jam & Tanggal' : 'Time & Date Format'}
          icon={<Clock className="w-4 h-4" />}
        >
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
                  label={isId ? 'Format 24 Jam' : '24-Hour Format'}
                />
              }
            />
            <SettingsRow
              title={isId ? 'Tampilkan Detik di Taskbar' : 'Show Seconds in Taskbar'}
              description={
                isId
                  ? 'Memperbarui tampilan jam taskbar setiap detik.'
                  : 'Updates taskbar clock every second.'
              }
              right={
                <SettingsToggle
                  checked={settings.showTaskbarClockSeconds}
                  onChange={() =>
                    onUpdateSettings({
                      showTaskbarClockSeconds: !settings.showTaskbarClockSeconds,
                    })
                  }
                  label={isId ? 'Tampilkan Detik di Taskbar' : 'Show Seconds in Taskbar'}
                />
              }
            />
            <SettingsRow
              title={isId ? 'Tampilkan Tanggal di Taskbar' : 'Show Date in Taskbar'}
              description={
                isId
                  ? 'Sertakan tanggal di samping jam taskbar.'
                  : 'Display date next to taskbar clock.'
              }
              right={
                <SettingsToggle
                  checked={settings.showTaskbarDate}
                  onChange={() =>
                    onUpdateSettings({ showTaskbarDate: !settings.showTaskbarDate })
                  }
                  label={isId ? 'Tampilkan Tanggal di Taskbar' : 'Show Date in Taskbar'}
                />
              }
            />
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Bahasa & Wilayah' : 'Language & Region'}
          icon={<Globe className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Bahasa Antarmuka' : 'Interface Language'}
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
                  ? 'Digunakan untuk pemformatan angka dan tanggal.'
                  : 'Used for number and date formatting.'
              }
              right={
                <span className="font-mono text-xs text-sky-700 dark:text-sky-300">
                  {settings.language === 'id' ? 'id-ID' : 'en-US'}
                </span>
              }
            />
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}

const UPDATE_HISTORY = [
  {
    version: 'v1.0.0 · Settings Restructure',
    date: 'Des 2026',
    notesId: 'Restrukturisasi Settings bergaya Windows 11 Glassmorphism 9 kategori dan pencarian terpadu.',
    notesEn: 'Windows 11 Glassmorphism 9-category Settings restructure and unified search.',
  },
  {
    version: 'v1.0.0 · Smart Setup & Box64 Validator',
    date: 'Des 2026',
    notesId: 'Tombol dinamis Setup Wizard 5 status, tampilan Kelola Runtime 5 komponen, dan validasi otomatis Box64.',
    notesEn: '5-state dynamic Setup Wizard button, 5-component Manage Runtime view, and smart Box64 validation.',
  },
  {
    version: 'v1.0.0 · Native ARM64 & .tar.xz Extraction',
    date: 'Des 2026',
    notesId: 'Integrasi ekstraksi native Apache Commons Compress + Tukaani XZ serta klasifikasi error SHA-256 yang jujur.',
    notesEn: 'Native Apache Commons Compress + Tukaani XZ extraction and honest SHA-256 error reporting.',
  },
];

export interface OsUpdatesOtaProps {
  appInfo: OtaAppInfo;
  prefs: OtaPrefs;
  checking: boolean;
  latestUpdate: OtaUpdateMetadata | null;
  statusMessage: string | null;
  onToggleAutoCheck: (enabled: boolean) => void;
  onChangeChannel: (channel: OtaChannel) => void;
  onCheckForUpdates: () => void;
  onOpenUpdateModal: () => void;
}

export function OsUpdatesPanel({
  settings,
  onLaunchApp,
  onExportZip,
  ota,
}: {
  settings: DesktopSettings;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  onExportZip: () => void;
  ota?: OsUpdatesOtaProps;
}) {
  const isId = settings.language === 'id';
  const stats = useMemo(() => getSourceProjectStats(), []);
  const [fallbackCheckedAt, setFallbackCheckedAt] = useState<string | null>(null);
  const [fallbackMsg, setFallbackMsg] = useState<string | null>(null);
  const [showLicenses, setShowLicenses] = useState(false);
  const [showChangelog, setShowChangelog] = useState(false);

  const currentVersionName = ota?.appInfo.versionName ?? DEFAULT_APP_VERSION_NAME;
  const currentVersionCode = ota?.appInfo.versionCode ?? DEFAULT_APP_VERSION_CODE;
  const channel: OtaChannel = ota?.prefs.channel ?? 'stable';
  const autoCheck = ota?.prefs.autoCheckUpdates ?? true;
  const lastCheckedRaw = ota?.prefs.lastCheckedAt || fallbackCheckedAt;
  const lastCheckedDisplay = useMemo(() => {
    if (!lastCheckedRaw) return isId ? 'Belum pernah diperiksa' : 'Never checked';
    const d = new Date(lastCheckedRaw);
    if (Number.isNaN(d.getTime())) return lastCheckedRaw;
    return d.toLocaleString(isId ? 'id-ID' : 'en-US', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }, [lastCheckedRaw, isId]);

  const handleCheckUpdates = () => {
    if (ota) {
      ota.onCheckForUpdates();
      return;
    }
    const timeStr = new Date().toISOString();
    setFallbackCheckedAt(timeStr);
    setFallbackMsg(
      isId
        ? `Versi ${currentVersionName} (code ${currentVersionCode}) aktif.`
        : `Version ${currentVersionName} (code ${currentVersionCode}) active.`
    );
  };

  const activeMessage = ota?.statusMessage ?? fallbackMsg;

  return (
    <div className="space-y-4">
      <div className="nexora-settings-hero-win11 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3.5 min-w-0">
          <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shrink-0 shadow-md">
            <CheckCircle2 className="w-6 h-6" />
          </span>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              NEXORA Update · v{currentVersionName}
            </h2>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
              {isId ? `Terakhir diperiksa: ${lastCheckedDisplay}` : `Last checked: ${lastCheckedDisplay}`} ·{' '}
              {detectActualRuntimeArchitecture().bottomBarLabel}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={handleCheckUpdates}
            disabled={ota?.checking}
            className="h-9 px-4 rounded-xl nexora-accent-btn text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${ota?.checking ? 'animate-spin' : ''}`} />
            Check for Updates
          </button>
          <button
            type="button"
            onClick={() => {
              if (ota?.latestUpdate) {
                ota.onOpenUpdateModal();
              } else {
                setShowChangelog((s) => !s);
              }
            }}
            className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <History className="w-3.5 h-3.5" />
            View Changelog
          </button>
        </div>
      </div>

      {activeMessage && (
        <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/35 text-xs text-sky-900 dark:text-sky-100 flex flex-wrap items-center justify-between gap-2">
          <span>{activeMessage}</span>
          {ota?.latestUpdate && (
            <button
              type="button"
              onClick={ota.onOpenUpdateModal}
              className="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-[11px] font-semibold cursor-pointer"
            >
              {isId ? 'Buka Popup Update' : 'Open Update Popup'}
            </button>
          )}
        </div>
      )}

      <SettingsCard
        title="NEXORA Update"
        icon={<RefreshCw className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          <SettingsRow
            title="Current Version"
            description={`com.nexora.desktop · code ${currentVersionCode}`}
            right={
              <span className="font-mono text-xs font-semibold text-sky-700 dark:text-sky-300">
                v{currentVersionName}
              </span>
            }
          />
          <SettingsRow
            title="Last Checked"
            description={
              isId
                ? 'Sumber resmi: GitHub Actions Artifacts (ArtProject01-newera/satu-tiga · tanpa GitHub Release)'
                : 'Official source: GitHub Actions Artifacts (ArtProject01-newera/satu-tiga · no GitHub Release)'
            }
            right={
              <span className="font-mono text-[11.5px] text-slate-700 dark:text-slate-200">
                {lastCheckedDisplay}
              </span>
            }
          />
          <SettingsRow
            title="Auto Check Updates"
            description={
              isId
                ? 'Periksa Debug Build terbaru secara otomatis saat aplikasi dimulai tanpa mengunduh otomatis.'
                : 'Automatically check for new Debug Builds at startup without downloading silently.'
            }
            right={
              <SettingsToggle
                checked={autoCheck}
                onChange={() => ota?.onToggleAutoCheck(!autoCheck)}
                label="Auto Check Updates"
              />
            }
          />
          <SettingsRow
            title="Update Channel"
            description={
              isId
                ? 'Semua Debug OTA build diambil langsung dari artifact workflow NEXORA Debug OTA Build.'
                : 'All Debug OTA builds come directly from NEXORA Debug OTA Build workflow artifacts.'
            }
            right={
              <SettingsSegmented<OtaChannel>
                options={[
                  { id: 'stable', label: 'Stable' },
                  { id: 'beta', label: 'Beta' },
                ]}
                value={channel}
                onChange={(next) => ota?.onChangeChannel(next)}
              />
            }
          />
        </div>

        {showChangelog && (
          <div className="mt-3 p-3 rounded-xl bg-slate-500/10 border border-slate-300/60 dark:border-blue-400/25 text-xs space-y-1.5">
            <div className="font-semibold text-slate-900 dark:text-white">
              Changelog · {ota?.latestUpdate?.versionName ?? `v${currentVersionName}`}
            </div>
            <ul className="list-disc pl-4 space-y-1 text-slate-700 dark:text-slate-200">
              {(
                ota?.latestUpdate?.changelog ?? [
                  isId
                    ? 'Sistem Debug OTA Updater berbasis GitHub Actions Artifacts tanpa GitHub Release (verifikasi SHA-256, applicationId & signing cert).'
                    : 'Debug OTA Updater powered by GitHub Actions Artifacts without GitHub Releases (SHA-256, applicationId & signing cert verification).',
                  isId
                    ? 'Akses artifact melalui backend proxy aman (tanpa menyimpan token GitHub di dalam APK).'
                    : 'Artifact access via secure backend proxy (no GitHub token stored inside APK).',
                  isId
                    ? 'Perbaikan akses file SAF Android 10+ dan instalasi PackageInstaller resmi tanpa menghapus data pengguna.'
                    : 'Android 10+ SAF file access fixes and official PackageInstaller preserving user data.',
                ]
              ).map((entry, idx) => (
                <li key={idx}>{entry}</li>
              ))}
            </ul>
          </div>
        )}
      </SettingsCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Riwayat Pembaruan' : 'Update History'}
          icon={<History className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            {UPDATE_HISTORY.map((item) => (
              <div key={item.version} className="py-3 first:pt-0 last:pb-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-white">
                    {item.version}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 shrink-0">
                    {item.date}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                  {isId ? item.notesId : item.notesEn}
                </p>
              </div>
            ))}
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Versi Sistem & Informasi Build' : 'System Version & Build Info'}
          icon={<Info className="w-4 h-4" />}
        >
          <dl className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
            <VersionRow label={isId ? 'Versi' : 'Version'} value="v1.0.0" />
            <VersionRow label={isId ? 'Target Android' : 'Android Target'} value="API 29 · Target 35" />
            <VersionRow label="ABI" value="arm64-v8a only" />
            <VersionRow label="UI Stack" value="Kotlin 2.0 · Jetpack Compose" />
            <VersionRow label="Persistence" value="DataStore · Room v3" />
            <VersionRow
              label={isId ? 'Statistik Source' : 'Source Stats'}
              value={`${stats.fileCount} files · ${stats.moduleCount} modules · ${stats.totalLines.toLocaleString('id-ID')} lines`}
            />
          </dl>
          <div className="pt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onExportZip}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              {isId ? 'Ekspor ZIP Android' : 'Export Android ZIP'}
            </button>
            <button
              type="button"
              onClick={() => setShowLicenses((s) => !s)}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium cursor-pointer"
            >
              {showLicenses
                ? isId
                  ? 'Sembunyikan Lisensi'
                  : 'Hide Licenses'
                : isId
                  ? 'Lisensi Open-Source'
                  : 'Open-Source Licenses'}
            </button>
            <button
              type="button"
              onClick={() => onLaunchApp('architecture')}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              Build &amp; CI Roadmap
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {showLicenses && (
            <ul className="mt-3 divide-y divide-slate-200/70 dark:divide-blue-400/15 border border-slate-200 dark:border-blue-400/20 rounded-xl px-3 py-1 text-[11px]">
              <li className="py-1.5 flex justify-between">
                <span>React 19 · Tailwind CSS · Lucide · JSZip</span>
                <span className="font-mono text-slate-500">MIT</span>
              </li>
              <li className="py-1.5 flex justify-between">
                <span>Jetpack Compose · Material 3 · DataStore · Room</span>
                <span className="font-mono text-slate-500">Apache-2.0</span>
              </li>
              <li className="py-1.5 flex justify-between">
                <span>Wine Upstream (not bundled)</span>
                <span className="font-mono text-slate-500">LGPL-2.1</span>
              </li>
              <li className="py-1.5 flex justify-between">
                <span>Box64 Upstream (validation required)</span>
                <span className="font-mono text-slate-500">MIT</span>
              </li>
            </ul>
          )}
        </SettingsCard>
      </div>
    </div>
  );
}

function VersionRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2 flex items-center justify-between gap-3">
      <dt className="text-slate-600 dark:text-slate-300">{label}</dt>
      <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-white">{value}</dd>
    </div>
  );
}
