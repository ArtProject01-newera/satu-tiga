import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Box,
  Gauge,
  Grid,
  Info,
  LayoutGrid,
  LayoutPanelTop,
  Palette,
  Search,
  Settings,
  Shield,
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
  AboutPanel,
  PerformancePanel,
  RuntimePanel,
  SecurityPanel,
} from './settings/AdvancedPanels';
import {
  AppsPanel,
  DesktopPanel,
  PersonalizationPanel,
  TaskbarPanel,
} from './settings/SecondaryPanels';
import { SystemSettingsPanel } from './settings/SystemSettingsPanel';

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
}

interface NavItem {
  id: SettingsSectionId;
  title: string;
  subId: string;
  subEn: string;
  descId: string;
  descEn: string;
  icon: typeof Settings;
}

const NAV_ITEMS: NavItem[] = [
  {
    id: 'system',
    title: 'System Settings',
    subId: 'Pengaturan utama sistem',
    subEn: 'Core system settings',
    descId: 'Kelola pengaturan sistem NEXORA dengan mudah',
    descEn: 'Manage NEXORA core system preferences',
    icon: Settings,
  },
  {
    id: 'personalization',
    title: 'Personalization',
    subId: 'Tampilan & tema',
    subEn: 'Appearance & theme',
    descId: 'Atur wallpaper HD, tema, aksen warna, dan efek kaca',
    descEn: 'Customize HD wallpaper, theme, accent color, and blur',
    icon: Palette,
  },
  {
    id: 'desktop',
    title: 'Desktop',
    subId: 'Wallpaper & desktop',
    subEn: 'Icons, grid & widgets',
    descId: 'Atur ikon desktop, grid, widget, shortcut, dan skala layar',
    descEn: 'Configure desktop icons, grid, widgets, shortcuts, and scale',
    icon: Grid,
  },
  {
    id: 'taskbar',
    title: 'Taskbar',
    subId: 'Taskbar & panel',
    subEn: 'Taskbar & panel',
    descId: 'Atur posisi dock, auto-hide, transparansi, ukuran ikon, dan jam',
    descEn: 'Configure alignment, auto-hide, opacity, icon size, and clock',
    icon: LayoutPanelTop,
  },
  {
    id: 'apps',
    title: 'Apps',
    subId: 'Aplikasi & fitur',
    subEn: 'Apps & permissions',
    descId: 'Kelola aplikasi terpasang, default apps, APK, dan izin host',
    descEn: 'Manage installed apps, defaults, APK flow, and permissions',
    icon: LayoutGrid,
  },
  {
    id: 'runtime',
    title: 'Runtime & Components',
    subId: 'Wine, Box64, update & log',
    subEn: 'Wine, Box64, updates & logs',
    descId: 'Kelola instalasi runtime, komponen, penyimpanan, dan log',
    descEn: 'Manage runtime installation, components, storage, and logs',
    icon: Box,
  },
  {
    id: 'performance',
    title: 'Performance',
    subId: 'Performa & optimasi',
    subEn: 'Performance & tuning',
    descId: 'Profil daya, kualitas animasi RAM 3 GB, memori, dan baterai',
    descEn: 'Power profiles, 3 GB RAM animations, memory, and battery tuning',
    icon: Gauge,
  },
  {
    id: 'security',
    title: 'Security',
    subId: 'Keamanan & privasi',
    subEn: 'Security & privacy',
    descId: 'Isolasi runtime non-root, akses SAF, dan konfirmasi instalasi',
    descEn: 'Non-root isolation, SAF-only file access, and install consent',
    icon: Shield,
  },
  {
    id: 'about',
    title: 'About',
    subId: 'Informasi aplikasi',
    subEn: 'Application info',
    descId: 'Versi NEXORA, statistik build, lisensi open-source, dan pembaruan',
    descEn: 'NEXORA version, build stats, open-source licenses, and updates',
    icon: Info,
  },
];

interface SearchEntry {
  section: SettingsSectionId;
  label: string;
  keywords: string;
}

const SEARCH_INDEX: SearchEntry[] = [
  { section: 'system', label: 'Informasi Perangkat / Device Info', keywords: 'device ram cpu arm64 storage android 10 api 29' },
  { section: 'system', label: 'Bahasa & Wilayah / Language & Region', keywords: 'language bahasa indonesia english locale region' },
  { section: 'system', label: 'Tanggal & Waktu / Date & Time', keywords: 'date time clock tanggal waktu jam 24h' },
  { section: 'system', label: 'Mode Gelap / Dark Mode', keywords: 'dark light theme mode gelap terang' },
  { section: 'system', label: 'Suara Sistem / System Sounds', keywords: 'sound volume audio suara sistem' },
  { section: 'personalization', label: 'Wallpaper Manager', keywords: 'wallpaper alpine dusk daylight background' },
  { section: 'personalization', label: 'Warna Aksen / Accent Color', keywords: 'accent color warna aksen blue violet cyan emerald' },
  { section: 'personalization', label: 'Efek Transparansi / Transparency Blur', keywords: 'blur glassmorphism transparency kaca transparansi' },
  { section: 'personalization', label: 'Animasi & Parallax', keywords: 'animation motion parallax transisi' },
  { section: 'personalization', label: 'Bentuk Ikon / Icon Style', keywords: 'icon shape squircle rounded minimal' },
  { section: 'desktop', label: 'Tampilkan Ikon Desktop', keywords: 'desktop icons show hide label' },
  { section: 'desktop', label: 'Urutkan & Reset Grid Desktop', keywords: 'grid sort reset arrange rapikan' },
  { section: 'desktop', label: 'Widget & Dynamic Island', keywords: 'widget clock dynamic island status' },
  { section: 'desktop', label: 'Skala Tampilan / Display Scale (50%–125%, default 75%)', keywords: 'scale zoom dpi scaling 50 60 70 75 80 90 100 110 125 landscape' },
  { section: 'desktop', label: 'Manajemen Shortcut Desktop', keywords: 'shortcut pin hide show desktop apps' },
  { section: 'taskbar', label: 'Posisi & Perataan Taskbar', keywords: 'taskbar align center left tengah kiri' },
  { section: 'taskbar', label: 'Auto-Hide Taskbar', keywords: 'auto hide autohide dock' },
  { section: 'taskbar', label: 'Transparansi & Ukuran Ikon Taskbar', keywords: 'taskbar opacity size transparency ikon' },
  { section: 'taskbar', label: 'Jam, Detik & Indikator Aplikasi', keywords: 'clock seconds date running indicator' },
  { section: 'apps', label: 'Aplikasi Terpasang / Installed Apps', keywords: 'apps installed launch pin' },
  { section: 'apps', label: 'Aplikasi Default', keywords: 'default browser file manager' },
  { section: 'apps', label: 'APK Manager & PackageInstaller', keywords: 'apk install package installer arm64' },
  { section: 'apps', label: 'Izin Aplikasi / App Permissions', keywords: 'permissions izin camera mic notification clipboard' },
  { section: 'apps', label: 'Floating Windows & Izin Overlay (SYSTEM_ALERT_WINDOW)', keywords: 'floating window overlay system_alert_window multi-window freeform miui hyperos' },
  { section: 'runtime', label: 'Status Wine Android', keywords: 'wine exe windows runtime compatibility' },
  { section: 'runtime', label: 'Box64 Translation Validator', keywords: 'box64 x86 x64 translation arm64' },
  { section: 'runtime', label: 'Backend Grafis (Vulkan / OpenGL ES)', keywords: 'vulkan opengl gles gpu backend' },
  { section: 'runtime', label: 'Diagnostik Runtime & SHA-256', keywords: 'diagnostics json sha256 prefix' },
  { section: 'performance', label: 'Mode Performa / Performance Profile', keywords: 'performance power saver balanced high hemat seimbang' },
  { section: 'performance', label: 'Kualitas Animasi (RAM 3 GB)', keywords: 'animation quality low ram 3gb' },
  { section: 'performance', label: 'Pemantauan Memori & Optimasi', keywords: 'memory ram heap optimizer clean bersihkan' },
  { section: 'performance', label: 'Mode Sadar Baterai / Battery-Aware', keywords: 'battery saver charging baterai' },
  { section: 'security', label: 'Isolasi Runtime (Non-Root)', keywords: 'security isolation sandbox non-root' },
  { section: 'security', label: 'Akses File SAF Saja', keywords: 'saf storage access framework permissions' },
  { section: 'security', label: 'Konfirmasi Instalasi APK Wajib', keywords: 'consent install apk packageinstaller' },
  { section: 'security', label: 'Diagnostik Keamanan & Lockscreen', keywords: 'https crypto sha256 lockscreen pin biometric' },
  { section: 'about', label: 'Versi & Informasi Build NEXORA', keywords: 'about version build kotlin compose room datastore' },
  { section: 'about', label: 'Lisensi Open-Source', keywords: 'license mit lgpl apache open source' },
  { section: 'about', label: 'Cek Pembaruan / Check Updates', keywords: 'update ota check pembaruan' },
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
}: SettingsAppProps) {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('system');
  const [query, setQuery] = useState('');
  const [optimizeFeedback, setOptimizeFeedback] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const isId = settings.language === 'id';
  const activeNav = NAV_ITEMS.find((item) => item.id === activeSection) ?? NAV_ITEMS[0];
  const ActiveIcon = activeNav.icon;

  // Ctrl+F focuses Settings search input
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
            onUpdateSettings={onUpdateSettings}
            onUpdateTheme={onUpdateTheme}
            onApplyPerformanceProfile={onApplyPerformanceProfile}
            onOptimizeMemory={handleOptimize}
            onNavigate={setActiveSection}
            onOpenSystemInfo={() => onLaunchApp('sysinfo')}
            optimizeFeedback={optimizeFeedback}
          />
        );
      case 'personalization':
        return <PersonalizationPanel {...commonProps} />;
      case 'desktop':
        return <DesktopPanel {...commonProps} />;
      case 'taskbar':
        return <TaskbarPanel {...commonProps} />;
      case 'apps':
        return <AppsPanel {...commonProps} />;
      case 'runtime':
        return <RuntimePanel {...commonProps} onOpenInitialSetup={onOpenInitialSetup} />;
      case 'performance':
        return <PerformancePanel {...commonProps} />;
      case 'security':
        return <SecurityPanel {...commonProps} />;
      case 'about':
        return <AboutPanel {...commonProps} />;
    }
  };

  return (
    <div className="nexora-settings-shell h-full w-full flex flex-col md:flex-row overflow-hidden text-slate-900 dark:text-slate-100">
      {/* Permanent Desktop Sidebar (Horizontal scroll rail on compact phones) */}
      <aside
        aria-label="Settings Navigation"
        className="nexora-settings-sidebar shrink-0 md:w-[238px] border-b md:border-b-0 md:border-r p-2.5 md:p-3 flex md:flex-col gap-1.5 overflow-x-auto md:overflow-y-auto nexora-scrollbar"
      >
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
              className={`shrink-0 md:w-full px-3 py-2 md:py-2.5 rounded-2xl flex items-center gap-3 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
                active
                  ? 'nexora-settings-active-nav text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-blue-500/10 dark:hover:bg-blue-400/10 border border-transparent'
              }`}
            >
              <span
                className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                  active ? 'bg-white/20 text-white' : 'text-blue-600 dark:text-sky-200/85'
                }`}
              >
                <Icon className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs sm:text-[13px] font-semibold leading-tight whitespace-nowrap truncate">
                  {item.title}
                </div>
                <div
                  className={`hidden md:block text-[10.5px] leading-tight truncate mt-0.5 ${
                    active ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {isId ? item.subId : item.subEn}
                </div>
              </div>
            </button>
          );
        })}
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
        {/* Section Header + Search Bar */}
        <header className="shrink-0 px-4 sm:px-6 pt-4 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-9 h-9 rounded-xl bg-blue-500/15 dark:bg-blue-400/15 border border-blue-400/30 flex items-center justify-center text-blue-600 dark:text-sky-300 shrink-0">
              <ActiveIcon className="w-5 h-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
                {query.trim()
                  ? isId
                    ? 'Hasil Pencarian'
                    : 'Search Results'
                  : activeNav.title}
              </h1>
              <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-300/80 truncate">
                {query.trim()
                  ? `${searchResults.length} ${isId ? 'pengaturan ditemukan' : 'matching settings'}`
                  : isId
                    ? activeNav.descId
                    : activeNav.descEn}
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-[270px] shrink-0">
            <Search className="w-4 h-4 text-slate-400 dark:text-slate-300/80 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isId ? 'Cari pengaturan...' : 'Search settings...'}
              aria-label={isId ? 'Cari pengaturan' : 'Search settings'}
              className="w-full h-9 pl-9 pr-16 rounded-full text-xs bg-white/85 dark:bg-[#0b1844]/85 border border-slate-300 dark:border-blue-400/35 text-slate-900 dark:text-white placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 transition-colors"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-slate-400 hover:text-slate-700 dark:hover:text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            ) : (
              <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono text-slate-500 dark:text-slate-300/75 bg-slate-200/70 dark:bg-white/10 border border-slate-300/60 dark:border-white/10 absolute right-2 top-1/2 -translate-y-1/2 pointer-events-none">
                Ctrl + F
              </span>
            )}
          </div>
        </header>

        {/* Scrollable Panel Content */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 pb-5 nexora-scrollbar">
          {query.trim() ? (
            <div className="space-y-2">
              {searchResults.length === 0 ? (
                <div className="nexora-settings-card rounded-2xl p-8 text-center text-xs text-slate-500 dark:text-slate-400">
                  {isId
                    ? `Tidak ada pengaturan yang cocok dengan "${query}".`
                    : `No settings match "${query}".`}
                </div>
              ) : (
                searchResults.map((hit) => {
                  const sec = NAV_ITEMS.find((n) => n.id === hit.section);
                  const SecIcon = sec?.icon ?? Settings;
                  return (
                    <button
                      key={`${hit.section}-${hit.label}`}
                      type="button"
                      onClick={() => {
                        setActiveSection(hit.section);
                        setQuery('');
                      }}
                      className="nexora-settings-card w-full rounded-2xl px-4 py-3 flex items-center justify-between gap-3 text-left hover:border-sky-400/60 transition-colors"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span className="w-8 h-8 rounded-xl bg-blue-500/15 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
                          <SecIcon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {hit.label}
                          </div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {sec?.title}
                          </div>
                        </div>
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400 shrink-0" />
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
