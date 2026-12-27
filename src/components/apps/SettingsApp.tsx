import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bluetooth,
  Box,
  Clock,
  LayoutGrid,
  Monitor,
  Paintbrush,
  RefreshCw,
  Search,
  Shield,
  User,
  X,
} from 'lucide-react';
import type {
  AppId,
  DesktopSettings,
  PerformanceProfile,
  SettingsSectionId,
  TaskbarAlignment,
  ThemeMode,
  WallpaperId,
} from '../../data/types';
import {
  loadSettingsProfile,
  saveSettingsProfile,
  type SettingsUserProfile,
} from '../../utils/settingsProfile';
import { RuntimePanel, SecurityPanel } from './settings/AdvancedPanels';
import {
  AccountPanel,
  DevicesPanel,
  OsUpdatesPanel,
  TimeLanguagePanel,
  type OsUpdatesOtaProps,
} from './settings/DevicesAndAccountPanels';
import {
  AppsPanel,
  PersonalizationPanel,
  type PersonalizationTab,
} from './settings/SecondaryPanels';
import { FluentIconBox } from './settings/SettingsPrimitives';
import { SystemSettingsPanel, type SystemSubView } from './settings/SystemSettingsPanel';

interface SettingsAppProps {
  settings: DesktopSettings;
  batteryPercent: number | null;
  batteryCharging: boolean;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateTheme: (theme: ThemeMode) => void;
  onUpdateWallpaper: (wallpaper: WallpaperId) => void;
  onUpdateTaskbarAlignment: (alignment: TaskbarAlignment) => void;
  onApplyPerformanceProfile: (profile: PerformanceProfile) => void;
  onOptimizeMemory: () => string;
  onResetIcons: () => void;
  onSortIconsByName: () => void;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  onExportZip: () => void;
  onOpenLockscreen: () => void;
  onOpenInitialSetup?: () => void;
  requestedSection?: SettingsSectionId;
  onSectionConsumed?: () => void;
  ota?: OsUpdatesOtaProps;
}

type IconTone = 'sky' | 'blue' | 'indigo' | 'teal' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'slate';

interface NavItem {
  id: SettingsSectionId;
  titleId: string;
  titleEn: string;
  icon: typeof Monitor;
  tone: IconTone;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'system', titleId: 'Sistem', titleEn: 'System', icon: Monitor, tone: 'sky' },
  {
    id: 'devices',
    titleId: 'Bluetooth & Perangkat',
    titleEn: 'Bluetooth & Devices',
    icon: Bluetooth,
    tone: 'blue',
  },
  {
    id: 'personalization',
    titleId: 'Personalisasi',
    titleEn: 'Personalization',
    icon: Paintbrush,
    tone: 'amber',
  },
  { id: 'apps', titleId: 'Aplikasi', titleEn: 'Apps', icon: LayoutGrid, tone: 'indigo' },
  { id: 'account', titleId: 'Akun', titleEn: 'Accounts', icon: User, tone: 'teal' },
  {
    id: 'time',
    titleId: 'Waktu & Bahasa',
    titleEn: 'Time & Language',
    icon: Clock,
    tone: 'cyan',
  },
  {
    id: 'privacy',
    titleId: 'Privasi & Keamanan',
    titleEn: 'Privacy & Security',
    icon: Shield,
    tone: 'slate',
  },
  {
    id: 'updates',
    titleId: 'Pembaruan OS',
    titleEn: 'OS Updates',
    icon: RefreshCw,
    tone: 'blue',
  },
  {
    id: 'runtime',
    titleId: 'Runtime & Components',
    titleEn: 'Runtime & Components',
    icon: Box,
    tone: 'violet',
  },
];

interface SearchEntry {
  section: SettingsSectionId;
  label: string;
  keywords: string;
  systemSubView?: SystemSubView;
  personalizationTab?: PersonalizationTab;
}

const SEARCH_INDEX: SearchEntry[] = [
  { section: 'system', systemSubView: 'device', label: 'Informasi Perangkat / Device Info', keywords: 'device ram cpu arm64 storage android 10 api 29' },
  { section: 'system', systemSubView: 'performance', label: 'Performa & Profil Daya', keywords: 'performance power saver balanced high hemat seimbang ram 3gb memory heap' },
  { section: 'system', systemSubView: 'storage', label: 'Penyimpanan / Storage', keywords: 'storage penyimpanan kuota filesdir saf ruang berkas' },
  { section: 'system', systemSubView: 'multitasking', label: 'Multitugas & Skala Tampilan (50%–125%)', keywords: 'multitasking multitugas scale zoom dpi scaling 75 landscape floating' },
  { section: 'system', label: 'Informasi Versi NEXORA', keywords: 'version versi nexora build' },
  { section: 'devices', label: 'Bluetooth & Adapter Nirkabel', keywords: 'bluetooth pairing adapter wireless' },
  { section: 'devices', label: 'Wi-Fi, Data Seluler & Mode Pesawat', keywords: 'wifi mobile data airplane mode jaringan' },
  { section: 'devices', label: 'Kecerahan, Volume & Jangan Ganggu', keywords: 'brightness volume sound audio dnd kecerahan suara' },
  { section: 'devices', label: 'Koneksi Perangkat & Layar', keywords: 'connected display dpr saf external storage' },
  { section: 'personalization', personalizationTab: 'appearance', label: 'Wallpaper HD', keywords: 'wallpaper alpine dusk daylight background' },
  { section: 'personalization', personalizationTab: 'appearance', label: 'Tema & Mode Gelap / Terang', keywords: 'theme dark light tema gelap terang' },
  { section: 'personalization', personalizationTab: 'appearance', label: 'Warna Aksen / Accent Color', keywords: 'accent color warna aksen blue violet cyan emerald' },
  { section: 'personalization', personalizationTab: 'appearance', label: 'Efek Transparansi, Animasi & Parallax', keywords: 'blur glassmorphism transparency animation parallax' },
  { section: 'personalization', personalizationTab: 'desktop', label: 'Desktop, Ikon, Grid & Shortcut', keywords: 'desktop icon grid sort reset widget shortcut dynamic island' },
  { section: 'personalization', personalizationTab: 'taskbar', label: 'Taskbar, Posisi, Auto-Hide & Transparansi', keywords: 'taskbar align center left auto hide opacity size' },
  { section: 'personalization', personalizationTab: 'lockstart', label: 'Lockscreen & Tampilan Start Menu', keywords: 'lockscreen start menu preview dynamic island pin' },
  { section: 'apps', label: 'Daftar Aplikasi Terpasang', keywords: 'apps installed list pin launch' },
  { section: 'apps', label: 'Aplikasi Default', keywords: 'default browser file manager' },
  { section: 'apps', label: 'APK Manager & PackageInstaller', keywords: 'apk install package installer arm64' },
  { section: 'apps', label: 'Floating Windows & Izin Overlay (SYSTEM_ALERT_WINDOW)', keywords: 'floating window overlay system_alert_window freeform miui hyperos' },
  { section: 'account', label: 'Profil Pengguna / User Profile', keywords: 'account user profile nama avatar' },
  { section: 'account', label: 'Ganti Nama Perangkat / Rename Device', keywords: 'rename device name ganti nama perangkat' },
  { section: 'account', label: 'Informasi Akun & Ekspor ZIP', keywords: 'local account sandbox backup export zip' },
  { section: 'time', label: 'Jam & Tanggal Real-Time', keywords: 'clock date time jam tanggal zona waktu timezone' },
  { section: 'time', label: 'Format 24 Jam & Detik Taskbar', keywords: '24 hour format seconds taskbar clock' },
  { section: 'time', label: 'Bahasa Antarmuka / Language & Region', keywords: 'language bahasa indonesia english locale region' },
  { section: 'privacy', label: 'Isolasi Runtime (Non-Root)', keywords: 'privacy security isolation sandbox non-root' },
  { section: 'privacy', label: 'Akses File SAF Saja', keywords: 'saf storage access framework permissions izin' },
  { section: 'privacy', label: 'Konfirmasi Instalasi APK Wajib', keywords: 'consent install apk packageinstaller' },
  { section: 'privacy', label: 'Diagnostik Keamanan & Lockscreen', keywords: 'https crypto sha256 lockscreen pin' },
  { section: 'updates', label: 'Periksa Pembaruan OS', keywords: 'update ota check pembaruan' },
  { section: 'updates', label: 'Riwayat Pembaruan / Update History', keywords: 'history changelog release notes riwayat' },
  { section: 'updates', label: 'Versi Sistem & Lisensi Open-Source', keywords: 'version build kotlin compose license mit lgpl apache' },
  { section: 'runtime', label: 'Wine Android Backend', keywords: 'wine exe windows runtime compatibility' },
  { section: 'runtime', label: 'Box64 Translation Adapter & Smart Validator', keywords: 'box64 x86 x64 translation arm64 validation validasi' },
  { section: 'runtime', label: 'DXVK & Mesa Turnip Driver', keywords: 'dxvk mesa turnip vulkan opengl gles gpu driver' },
  { section: 'runtime', label: 'CPU Translation Interface', keywords: 'cpu translation adapter interface api' },
  { section: 'runtime', label: 'Setup Wizard, Repair & Reinstall Components', keywords: 'wizard repair reinstall update log sha256 tar.xz' },
];

export function SettingsApp({
  settings,
  batteryPercent,
  batteryCharging,
  onUpdateSettings,
  onUpdateTheme,
  onUpdateWallpaper,
  onUpdateTaskbarAlignment,
  onApplyPerformanceProfile,
  onOptimizeMemory,
  onResetIcons,
  onSortIconsByName,
  onLaunchApp,
  onExportZip,
  onOpenLockscreen,
  onOpenInitialSetup,
  requestedSection,
  onSectionConsumed,
  ota,
}: SettingsAppProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(requestedSection ?? 'system');
  const [requestedSystemSubView, setRequestedSystemSubView] = useState<SystemSubView | undefined>();
  const [requestedPersonalizationTab, setRequestedPersonalizationTab] = useState<
    PersonalizationTab | undefined
  >();
  const [query, setQuery] = useState('');
  const [optimizeFeedback, setOptimizeFeedback] = useState<string | null>(null);
  const [profile, setProfile] = useState<SettingsUserProfile>(() => loadSettingsProfile());
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isId = settings.language === 'id';
  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const userInitial = (profile.userName || 'U').trim().charAt(0).toUpperCase();

  useEffect(() => {
    if (requestedSection) {
      setActiveSection(requestedSection);
      setQuery('');
      onSectionConsumed?.();
    }
  }, [requestedSection, onSectionConsumed]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleUpdateProfile = useCallback((patch: Partial<SettingsUserProfile>) => {
    const next = saveSettingsProfile(patch);
    setProfile(next);
  }, []);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return SEARCH_INDEX.filter(
      (entry) =>
        entry.label.toLowerCase().includes(q) ||
        entry.keywords.toLowerCase().includes(q) ||
        entry.section.toLowerCase().includes(q)
    );
  }, [query]);

  const handleOptimize = () => {
    const msg = onOptimizeMemory();
    setOptimizeFeedback(msg);
    setTimeout(() => setOptimizeFeedback(null), 4000);
  };

  const navigateToSearchHit = (hit: SearchEntry) => {
    setActiveSection(hit.section);
    if (hit.section === 'system' && hit.systemSubView) {
      setRequestedSystemSubView(hit.systemSubView);
    }
    if (hit.section === 'personalization' && hit.personalizationTab) {
      setRequestedPersonalizationTab(hit.personalizationTab);
    }
    setQuery('');
  };

  const commonProps = {
    settings,
    batteryPercent,
    batteryCharging,
    onUpdateSettings,
    onUpdateTheme,
    onUpdateWallpaper,
    onUpdateTaskbarAlignment,
    onApplyPerformanceProfile,
    onOptimizeMemory: handleOptimize,
    onResetIcons,
    onSortIconsByName,
    onLaunchApp,
    onExportZip,
    onOpenLockscreen,
    optimizeFeedback,
  };

  const renderPanel = () => {
    switch (activeSection) {
      case 'system':
        return (
          <SystemSettingsPanel
            settings={settings}
            profile={profile}
            batteryPercent={batteryPercent}
            batteryCharging={batteryCharging}
            requestedSubView={requestedSystemSubView}
            onSubViewConsumed={() => setRequestedSystemSubView(undefined)}
            onUpdateProfile={handleUpdateProfile}
            onUpdateSettings={onUpdateSettings}
            onUpdateTheme={onUpdateTheme}
            onApplyPerformanceProfile={onApplyPerformanceProfile}
            onOptimizeMemory={handleOptimize}
            onNavigate={setActiveSection}
            onLaunchApp={onLaunchApp}
            optimizeFeedback={optimizeFeedback}
          />
        );
      case 'devices':
        return (
          <DevicesPanel
            settings={settings}
            onUpdateSettings={onUpdateSettings}
            onLaunchApp={onLaunchApp}
          />
        );
      case 'personalization':
        return (
          <PersonalizationPanel
            {...commonProps}
            requestedTab={requestedPersonalizationTab}
            onTabConsumed={() => setRequestedPersonalizationTab(undefined)}
          />
        );
      case 'apps':
        return <AppsPanel {...commonProps} />;
      case 'account':
        return (
          <AccountPanel
            settings={settings}
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            onOpenLockscreen={onOpenLockscreen}
            onExportZip={onExportZip}
          />
        );
      case 'time':
        return (
          <TimeLanguagePanel
            settings={settings}
            onUpdateSettings={onUpdateSettings}
          />
        );
      case 'privacy':
        return <SecurityPanel {...commonProps} />;
      case 'updates':
        return (
          <OsUpdatesPanel
            settings={settings}
            onLaunchApp={onLaunchApp}
            onExportZip={onExportZip}
            ota={ota}
          />
        );
      case 'runtime':
        return <RuntimePanel {...commonProps} onOpenInitialSetup={onOpenInitialSetup} />;
    }
  };

  return (
    <div className="nexora-settings-shell h-full w-full p-2.5 sm:p-3 flex flex-col md:flex-row gap-2.5 sm:gap-3 overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Left Windows 11 Glass Sidebar */}
      <aside
        aria-label={isId ? 'Navigasi Pengaturan' : 'Settings Navigation'}
        className="nexora-settings-sidebar shrink-0 md:w-[244px] rounded-2xl p-2.5 sm:p-3 flex flex-col gap-2.5 md:min-h-0"
      >
        {/* User Profile Header */}
        <button
          type="button"
          onClick={() => {
            setActiveSection('account');
            setQuery('');
          }}
          className="hidden md:flex items-center gap-3 px-2 py-1.5 rounded-xl hover:bg-white/45 dark:hover:bg-white/10 transition-colors text-left cursor-pointer"
        >
          <span className="w-9 h-9 rounded-full bg-gradient-to-br from-sky-500 to-indigo-600 text-white text-sm font-bold flex items-center justify-center shrink-0 border border-white/75 shadow-sm">
            {userInitial}
          </span>
          <div className="min-w-0">
            <div className="text-[13px] font-bold text-slate-900 dark:text-white leading-tight truncate">
              {profile.userName}
            </div>
            <div className="text-[10.5px] text-slate-600 dark:text-slate-300/85 truncate">
              {profile.deviceName}
            </div>
          </div>
        </button>

        {/* Compact Sidebar Search (desktop) */}
        <div className="hidden md:block relative">
          <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-300 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isId ? 'Cari setelan...' : 'Find a setting...'}
            aria-label={isId ? 'Cari setelan di sidebar' : 'Find a setting'}
            className="nexora-settings-search w-full h-8.5 pl-8.5 pr-7 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setQuery('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* 9 Category Navigation Buttons */}
        <nav className="flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto nexora-scrollbar pb-0.5 md:pb-0 md:flex-1 md:min-h-0">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeSection && !query.trim();
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveSection(item.id);
                  setQuery('');
                }}
                className={`shrink-0 md:w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-all duration-150 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                  active
                    ? 'nexora-settings-active-nav text-slate-950 dark:text-white'
                    : 'nexora-settings-nav-item text-slate-800 dark:text-slate-100'
                }`}
              >
                <FluentIconBox tone={item.tone} size="sm">
                  <Icon className="w-3.5 h-3.5" />
                </FluentIconBox>
                <span className="text-xs font-semibold leading-tight whitespace-nowrap truncate">
                  {isId ? item.titleId : item.titleEn}
                </span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Right Windows 11 Translucent Glass Content Pane */}
      <div className="nexora-settings-pane flex-1 min-w-0 min-h-0 rounded-2xl flex flex-col overflow-hidden">
        {/* Top Search Bar + Section Header */}
        <header className="shrink-0 px-4 sm:px-6 pt-4 pb-3 space-y-3">
          <div className="relative max-w-[540px]">
            <Search className="w-4 h-4 text-slate-500 dark:text-slate-300 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isId ? 'Cari pengaturan' : 'Search settings'}
              aria-label={isId ? 'Cari pengaturan' : 'Search settings'}
              className="nexora-settings-search w-full h-9.5 pl-10 pr-16 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-slate-500 dark:placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono text-slate-500 dark:text-slate-300 bg-white/60 dark:bg-white/10 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                Ctrl + F
              </span>
            )}
          </div>

          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
            {query.trim()
              ? isId
                ? `Hasil Pencarian (${searchResults.length})`
                : `Search Results (${searchResults.length})`
              : isId
                ? activeNav.titleId
                : activeNav.titleEn}
          </h1>
        </header>

        {/* Scrollable Content Area */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pb-5 nexora-scrollbar">
          {query.trim() ? (
            <div className="space-y-2">
              {searchResults.length === 0 ? (
                <div className="nexora-settings-card rounded-2xl p-8 text-center text-xs text-slate-600 dark:text-slate-300">
                  {isId
                    ? `Tidak ada pengaturan yang cocok dengan "${query}".`
                    : `No settings match "${query}".`}
                </div>
              ) : (
                searchResults.map((hit) => {
                  const sec = NAV_ITEMS.find((n) => n.id === hit.section);
                  const SecIcon = sec?.icon ?? Monitor;
                  return (
                    <button
                      key={`${hit.section}-${hit.label}`}
                      type="button"
                      onClick={() => navigateToSearchHit(hit)}
                      className="nexora-settings-row-card w-full rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <FluentIconBox tone={sec?.tone ?? 'blue'} size="sm">
                          <SecIcon className="w-3.5 h-3.5" />
                        </FluentIconBox>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {hit.label}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-300">
                            {isId ? sec?.titleId : sec?.titleEn}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-500 dark:text-slate-300 shrink-0" />
                    </button>
                  );
                })
              )}
            </div>
          ) : (
            renderPanel()
          )}
        </div>
      </div>
    </div>
  );
}
