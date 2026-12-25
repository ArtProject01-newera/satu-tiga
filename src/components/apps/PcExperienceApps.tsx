import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AppWindow,
  Box,
  Cpu,
  ExternalLink,
  HardDrive,
  Monitor,
  Palette,
  Package,
  RefreshCw,
  Search,
  Settings,
  Shield,
  SlidersHorizontal,
  Smartphone,
  Store,
  Terminal as TerminalIcon,
  User,
  XCircle,
  Minimize2,
  Maximize2,
  CheckCircle2,
  AlertTriangle,
  Pin,
} from 'lucide-react';
import {
  BUILT_IN_START_APPS,
  DESKTOP_APPS,
  TECHNICAL_MODULE_APPS,
} from '../../data/desktopApps';
import { AndroidAppLibraryPanel } from './AndroidAppLibraryPanel';
import type {
  AppId,
  DesktopSettings,
  GpuProbeResult,
  SettingsSectionId,
  WindowInstance,
} from '../../data/types';
import type { WorkspaceFile } from '../../utils/appStorage';
import { formatSize } from '../../utils/appStorage';
import {
  isExternalAndroidApp,
  type NativeRuntimeSnapshot,
} from '../../utils/applicationLaunchManager';
import {
  formatBytesHuman,
  probeBrowserMemoryGb,
  probeBrowserStorage,
  type BrowserStorageEstimate,
} from '../../utils/gpuManager';
import { probeBrowserGpu } from '../../utils/gpuProbe';
import { AppIcon } from '../AppIcon';

// ============================================================================
// 1. CONTROL PANEL (Internal Windows 11-style Control Panel)
// ============================================================================

interface ControlPanelCategory {
  id: string;
  title: string;
  description: string;
  icon: typeof Monitor;
  tone: string;
  links: Array<{ label: string; action: () => void }>;
}

export function ControlPanelApp({
  onLaunchApp,
  onOpenSettings,
}: {
  onLaunchApp: (appId: AppId, initialPath?: string, initialFolder?: string) => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
}) {
  const [query, setQuery] = useState('');

  const categories: ControlPanelCategory[] = useMemo(
    () => [
      {
        id: 'system-security',
        title: 'System & Security',
        description: 'Info sistem, privasi non-root, Task Manager, dan pembaruan OS.',
        icon: Shield,
        tone: 'text-sky-400 bg-sky-500/15 border-sky-400/30',
        links: [
          { label: 'Buka Settings → System', action: () => onOpenSettings('system') },
          { label: 'Privacy & Security', action: () => onOpenSettings('privacy') },
          { label: 'Task Manager', action: () => onLaunchApp('taskmanager') },
          { label: 'System Info (NDK)', action: () => onLaunchApp('sysinfo') },
        ],
      },
      {
        id: 'storage-files',
        title: 'Storage & This PC',
        description: 'Penyimpanan internal Android (SAF), folder media, dan File Explorer.',
        icon: HardDrive,
        tone: 'text-amber-400 bg-amber-500/15 border-amber-400/30',
        links: [
          { label: 'Buka This PC', action: () => onLaunchApp('thispc') },
          { label: 'File Explorer', action: () => onLaunchApp('files') },
          { label: 'Downloads', action: () => onLaunchApp('files', undefined, 'Downloads') },
          { label: 'Recycle Bin', action: () => onLaunchApp('recycle') },
        ],
      },
      {
        id: 'devices-gpu',
        title: 'Hardware & Devices',
        description: 'Perangkat terhubung, Bluetooth, audio, kecerahan, dan GPU Inspector.',
        icon: Monitor,
        tone: 'text-indigo-400 bg-indigo-500/15 border-indigo-400/30',
        links: [
          { label: 'Bluetooth & Devices', action: () => onOpenSettings('devices') },
          { label: 'GPU Inspector', action: () => onLaunchApp('gpu') },
          { label: 'Terminal NEXORA', action: () => onLaunchApp('terminal') },
        ],
      },
      {
        id: 'programs',
        title: 'Programs & Apps',
        description: 'Kelola aplikasi bawaan, Android apps, APK Manager, dan Uninstaller.',
        icon: Package,
        tone: 'text-emerald-400 bg-emerald-500/15 border-emerald-400/30',
        links: [
          { label: 'Apps Settings', action: () => onOpenSettings('apps') },
          { label: 'App Store', action: () => onLaunchApp('appstore') },
          { label: 'Uninstaller', action: () => onLaunchApp('uninstaller') },
          { label: 'APK Manager', action: () => onLaunchApp('apk') },
        ],
      },
      {
        id: 'appearance',
        title: 'Appearance & Personalization',
        description: 'Wallpaper HD, tema gelap/terang, warna aksen, taskbar, dan ikon desktop.',
        icon: Palette,
        tone: 'text-violet-400 bg-violet-500/15 border-violet-400/30',
        links: [
          { label: 'Personalization', action: () => onOpenSettings('personalization') },
          { label: 'Themes & Wallpaper', action: () => onLaunchApp('themes') },
          { label: 'Browser Internal', action: () => onLaunchApp('browser') },
        ],
      },
      {
        id: 'accounts-time',
        title: 'Accounts, Clock & Region',
        description: 'Profil lokal, nama perangkat, format jam, dan bahasa antarmuka.',
        icon: User,
        tone: 'text-cyan-400 bg-cyan-500/15 border-cyan-400/30',
        links: [
          { label: 'Accounts', action: () => onOpenSettings('account') },
          { label: 'Time & Language', action: () => onOpenSettings('time') },
          { label: 'OS Updates', action: () => onOpenSettings('updates') },
        ],
      },
      {
        id: 'windows-runtime',
        title: 'Windows Compatibility Runtime',
        description: 'Wine, Box64, DXVK, dan Mesa Turnip (konfigurasi jujur tanpa binary palsu).',
        icon: Box,
        tone: 'text-rose-400 bg-rose-500/15 border-rose-400/30',
        links: [
          { label: 'Runtime & Components', action: () => onOpenSettings('runtime') },
          { label: 'Buka Runtime Manager', action: () => onLaunchApp('runtime') },
          { label: 'Arsitektur NEXORA', action: () => onLaunchApp('architecture') },
        ],
      },
    ],
    [onLaunchApp, onOpenSettings]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return categories;
    return categories.filter(
      (cat) =>
        cat.title.toLowerCase().includes(q) ||
        cat.description.toLowerCase().includes(q) ||
        cat.links.some((l) => l.label.toLowerCase().includes(q))
    );
  }, [categories, query]);

  return (
    <div className="nexora-settings-shell h-full flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden">
      <header className="shrink-0 px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-blue-400/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/35 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-bold leading-tight truncate">Control Panel</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/85 truncate">
              Pusat kontrol internal NEXORA Desktop · Semua tautan menuju jendela internal (bukan Chrome).
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari Control Panel..."
              aria-label="Cari di Control Panel"
              className="nexora-settings-search w-full h-8.5 pl-8.5 pr-3 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>
          <button
            type="button"
            onClick={() => onOpenSettings('system')}
            className="nexora-accent-btn h-8.5 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Settings className="w-3.5 h-3.5" />
            Settings
          </button>
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 nexora-scrollbar">
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filtered.map((cat) => {
            const Icon = cat.icon;
            return (
              <section
                key={cat.id}
                className="nexora-settings-card rounded-2xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <div className={`w-10 h-10 rounded-xl border flex items-center justify-center shrink-0 ${cat.tone}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold leading-tight text-slate-900 dark:text-white">
                      {cat.title}
                    </h3>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300/85 mt-0.5 leading-relaxed">
                      {cat.description}
                    </p>
                  </div>
                </div>
                <div className="flex flex-col gap-1 pt-2 border-t border-slate-200/70 dark:border-blue-400/15">
                  {cat.links.map((link) => (
                    <button
                      key={link.label}
                      type="button"
                      onClick={link.action}
                      className="w-full px-2.5 py-1.5 rounded-lg text-left text-xs font-medium text-blue-700 dark:text-sky-300 hover:bg-blue-500/12 transition-colors flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <span className="truncate">{link.label}</span>
                      <span className="text-[10px] opacity-60">→</span>
                    </button>
                  ))}
                </div>
              </section>
            );
          })}
        </div>
        {filtered.length === 0 && (
          <div className="py-12 text-center text-xs text-slate-500 dark:text-slate-400">
            Tidak ada kategori Control Panel yang cocok dengan "{query}".
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 2. TASK MANAGER (Live Windows + Honest Performance + Runtime Services)
// ============================================================================

export function TaskManagerApp({
  windows,
  activeWindowId,
  nativeRuntimeSnapshot,
  onFocusWindow,
  onMinimizeWindow,
  onCloseWindow,
  onOpenSettings,
  onLaunchApp,
}: {
  windows: WindowInstance[];
  activeWindowId: string | null;
  nativeRuntimeSnapshot: NativeRuntimeSnapshot | null;
  onFocusWindow: (windowId: string) => void;
  onMinimizeWindow: (windowId: string) => void;
  onCloseWindow: (windowId: string) => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
  onLaunchApp: (appId: AppId) => void;
}) {
  const [tab, setTab] = useState<'processes' | 'performance' | 'services'>('processes');
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });
  const [gpu, setGpu] = useState<GpuProbeResult | null>(null);
  const memGb = probeBrowserMemoryGb();
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const jsHeap = useMemo(() => {
    const perf = typeof performance !== 'undefined' ? (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }) : undefined;
    if (!perf?.memory) return null;
    return {
      used: perf.memory.usedJSHeapSize,
      limit: perf.memory.jsHeapSizeLimit,
    };
  }, [tab]);

  useEffect(() => {
    void probeBrowserStorage().then(setStorage);
    try {
      setGpu(probeBrowserGpu());
    } catch {
      setGpu(null);
    }
  }, []);

  const storagePct =
    storage.supported && storage.quotaBytes > 0
      ? Math.min(100, (storage.usageBytes / storage.quotaBytes) * 100)
      : 0;

  return (
    <div className="nexora-settings-shell h-full flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden">
      <header className="shrink-0 px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-blue-400/20 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-cyan-500/20 border border-cyan-400/35 text-cyan-600 dark:text-cyan-300 flex items-center justify-center shrink-0">
            <Activity className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold leading-tight">Task Manager</h2>
            <p className="text-[11px] text-slate-600 dark:text-slate-300/85">
              Jendela aktif real-time &amp; metrik host yang diekspos browser/Android (tanpa angka palsu).
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-white/6 border border-slate-300/60 dark:border-blue-400/20">
          {([
            ['processes', `Processes (${windows.length})`],
            ['performance', 'Performance'],
            ['services', 'Services'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                tab === id
                  ? 'nexora-accent-btn text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-blue-500/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 nexora-scrollbar">
        {tab === 'processes' && (
          <div className="space-y-3">
            {windows.length === 0 ? (
              <div className="nexora-settings-card rounded-2xl p-10 text-center text-xs text-slate-500 dark:text-slate-400">
                Belum ada jendela aplikasi internal lain yang sedang berjalan.
              </div>
            ) : (
              <div className="nexora-settings-card rounded-2xl overflow-hidden divide-y divide-slate-200/70 dark:divide-blue-400/15">
                <div className="px-4 py-2 text-[11px] font-semibold text-slate-500 dark:text-slate-400 flex items-center justify-between gap-2 bg-slate-100/60 dark:bg-white/4">
                  <span>Application Window</span>
                  <span>Status &amp; Actions</span>
                </div>
                {windows.map((win) => {
                  const isActive = win.id === activeWindowId && !win.isMinimized;
                  return (
                    <div
                      key={win.id}
                      className="px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <AppIcon appId={win.appId} size="sm" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate text-slate-900 dark:text-white">
                            {win.title}
                          </div>
                          <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                            id: {win.appId} · {win.isMinimized ? 'Minimized' : isActive ? 'Focused' : 'Running'} · {win.rect.width}×{win.rect.height}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onFocusWindow(win.id)}
                          className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" />
                          Focus
                        </button>
                        <button
                          type="button"
                          onClick={() => onMinimizeWindow(win.id)}
                          className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Minimize2 className="w-3 h-3" />
                          Hide
                        </button>
                        <button
                          type="button"
                          onClick={() => onCloseWindow(win.id)}
                          className="h-7 px-2.5 rounded-lg bg-rose-500/15 border border-rose-400/35 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                        >
                          <XCircle className="w-3 h-3" />
                          End Task
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'performance' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="nexora-settings-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Cpu className="w-4 h-4 text-sky-400" />
                CPU Threads (Reported)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums">
                {cores ? `${cores} Threads` : 'Tidak diekspos'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Sumber: <span className="font-mono">navigator.hardwareConcurrency</span>. Utilisasi CPU per-core asli tidak diekspos sandbox browser.
              </p>
            </div>

            <div className="nexora-settings-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Activity className="w-4 h-4 text-violet-400" />
                Memory (RAM &amp; JS Heap)
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums">
                {memGb ? `~${memGb.toFixed(1)} GB` : 'Host-managed'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                {jsHeap
                  ? `JS Heap: ${formatBytesHuman(jsHeap.used)} / ${formatBytesHuman(jsHeap.limit)}`
                  : 'RAM total aktual dibaca melalui ActivityManager.MemoryInfo di APK Android.'}
              </p>
            </div>

            <div className="nexora-settings-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <HardDrive className="w-4 h-4 text-amber-400" />
                Workspace Storage Quota
              </div>
              <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full nexora-accent-btn rounded-full"
                  style={{ width: `${Math.max(storage.supported ? 3 : 0, storagePct)}%` }}
                />
              </div>
              <div className="text-xs font-mono tabular-nums">
                {storage.supported
                  ? `${formatBytesHuman(storage.usageBytes)} dipakai dari ${formatBytesHuman(storage.quotaBytes)}`
                  : 'Kuota penyimpanan tidak diekspos browser ini.'}
              </div>
            </div>

            <div className="nexora-settings-card rounded-2xl p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold">
                <Monitor className="w-4 h-4 text-emerald-400" />
                GPU / WebGL Probe
              </div>
              <div className="text-xs font-semibold truncate">
                {gpu?.renderer || 'Tidak terdeteksi'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate">
                API: {gpu?.apiDetected ?? 'Unknown'} · Vendor: {gpu?.vendor ?? 'N/A'}
              </p>
            </div>
          </div>
        )}

        {tab === 'services' && (
          <div className="nexora-settings-card rounded-2xl divide-y divide-slate-200/70 dark:divide-blue-400/15">
            {[
              { name: 'NEXORA Desktop Window Manager', status: 'Active', desc: `${windows.length} floating window(s) tracked` },
              { name: 'Internal Settings Router', status: 'Active', desc: 'Hard-locked internal navigation (never redirects to Chrome)' },
              { name: 'Android PackageManager Bridge', status: typeof window !== 'undefined' && window.NexoraAndroidBridge ? 'Connected' : 'Web Preview', desc: 'Non-root installed app queries & Intent launcher' },
              { name: 'Windows Engine (Wine / Box64 / DXVK / Turnip)', status: nativeRuntimeSnapshot?.state ?? 'NOT INSTALLED', desc: 'Verifikasi integritas & lisensi resmi sebelum eksekusi EXE' },
            ].map((svc) => (
              <div key={svc.name} className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs font-semibold">{svc.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">{svc.desc}</div>
                </div>
                <span className="px-2 py-0.5 rounded-md border border-blue-400/30 bg-blue-500/12 text-[10.5px] font-mono font-semibold whitespace-nowrap shrink-0">
                  {svc.status}
                </span>
              </div>
            ))}
            <div className="px-4 py-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onOpenSettings('runtime')}
                className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium cursor-pointer"
              >
                Buka Settings → Runtime &amp; Components
              </button>
              <button
                type="button"
                onClick={() => onLaunchApp('runtime')}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium cursor-pointer"
              >
                Buka Runtime Manager
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// 3. TERMINAL (Honest internal NEXORA shell connected to workspace & router)
// ============================================================================

interface TerminalEntry {
  id: number;
  kind: 'cmd' | 'out' | 'err';
  text: string;
}

const VALID_SETTINGS_SECTIONS = new Set<SettingsSectionId>([
  'system',
  'devices',
  'personalization',
  'apps',
  'account',
  'time',
  'privacy',
  'updates',
  'runtime',
]);

export function TerminalApp({
  files,
  windows,
  onLaunchApp,
  onOpenSettings,
  onAddFile,
  onDeleteFile,
}: {
  files: WorkspaceFile[];
  windows: WindowInstance[];
  onLaunchApp: (appId: AppId, initialPath?: string, initialFolder?: string) => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
  onAddFile: (file: WorkspaceFile) => void;
  onDeleteFile: (file: WorkspaceFile) => void;
}) {
  const [cwd, setCwd] = useState<'~' | 'Documents' | 'Downloads' | 'Pictures' | 'Music' | 'Videos'>('~');
  const [input, setInput] = useState('');
  const [history, setHistory] = useState<string[]>([]);
  const [histIdx, setHistIdx] = useState<number>(-1);
  const [entries, setEntries] = useState<TerminalEntry[]>([
    {
      id: 1,
      kind: 'out',
      text: 'NEXORA Internal Terminal (Non-Root Sandbox Shell) — Ketik "help" untuk daftar perintah.',
    },
    {
      id: 2,
      kind: 'out',
      text: 'Catatan jujur: Terminal ini mengelola workspace NEXORA & navigasi aplikasi internal (bukan root bash / ADB).',
    },
  ]);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [entries]);

  const append = (items: Array<{ kind: TerminalEntry['kind']; text: string }>) => {
    setEntries((prev) => [
      ...prev,
      ...items.map((item, idx) => ({
        id: Date.now() + idx + Math.random(),
        ...item,
      })),
    ]);
  };

  const runCommand = async (rawCmd: string) => {
    const trimmed = rawCmd.trim();
    if (!trimmed) return;
    setHistory((prev) => [trimmed, ...prev].slice(0, 30));
    setHistIdx(-1);
    append([{ kind: 'cmd', text: `nexora:${cwd}$ ${trimmed}` }]);

    const [cmdRaw, ...rest] = trimmed.split(/\s+/);
    const cmd = cmdRaw.toLowerCase();
    const arg = rest.join(' ');

    if (cmd === 'clear' || cmd === 'cls') {
      setEntries([]);
      return;
    }

    if (cmd === 'help') {
      append([
        {
          kind: 'out',
          text: [
            'Perintah tersedia:',
            '  help                 - Tampilkan daftar perintah ini',
            '  pwd                  - Tampilkan direktori workspace saat ini',
            '  ls                   - Daftar folder / file di workspace',
            '  cd <folder|~>        - Pindah ke Documents/Downloads/Pictures/Music/Videos',
            '  cat <nama-file>      - Lihat isi file teks di folder saat ini',
            '  touch <nama-file>    - Buat file teks baru di folder saat ini',
            '  rm <nama-file>       - Pindahkan file dari folder saat ini ke Recycle Bin',
            '  ps                   - Daftar jendela aplikasi internal yang aktif',
            '  apps                 - Daftar 10 aplikasi desktop bawaan NEXORA',
            '  open <appId>         - Buka aplikasi internal (contoh: open settings, open thispc)',
            '  settings [section]   - Buka Settings internal (system, devices, apps, runtime, ...)',
            '  sysinfo | uname      - Ringkasan host CPU / RAM / platform',
            '  storage              - Kuota penyimpanan browser/workspace',
            '  gpu                  - Probe renderer GPU / WebGL',
            '  date | whoami | clear',
          ].join('\n'),
        },
      ]);
      return;
    }

    if (cmd === 'pwd') {
      append([{ kind: 'out', text: cwd === '~' ? '/nexora/workspace' : `/nexora/workspace/${cwd}` }]);
      return;
    }

    if (cmd === 'whoami') {
      append([{ kind: 'out', text: 'nexora-user (non-root)' }]);
      return;
    }

    if (cmd === 'date') {
      append([{ kind: 'out', text: new Date().toString() }]);
      return;
    }

    if (cmd === 'uname' || cmd === 'sysinfo') {
      const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 'N/A' : 'N/A';
      const mem = probeBrowserMemoryGb();
      append([
        {
          kind: 'out',
          text: `NEXORA Desktop Shell (Android Target: API 29+ arm64-v8a)\nHost Threads: ${cores} | Host RAM: ${mem ? `~${mem.toFixed(1)} GB` : 'host-managed'} | Platform: ${typeof navigator !== 'undefined' ? navigator.platform : 'unknown'}`,
        },
      ]);
      return;
    }

    if (cmd === 'storage') {
      const est = await probeBrowserStorage();
      append([
        {
          kind: 'out',
          text: est.supported
            ? `Dipakai: ${formatBytesHuman(est.usageBytes)} / Kuota: ${formatBytesHuman(est.quotaBytes)} (Sisa: ${formatBytesHuman(Math.max(0, est.quotaBytes - est.usageBytes))})`
            : 'Kuota penyimpanan tidak diekspos oleh browser ini.',
        },
      ]);
      return;
    }

    if (cmd === 'gpu') {
      try {
        const probe = probeBrowserGpu();
        append([{ kind: 'out', text: `API: ${probe.apiDetected}\nVendor: ${probe.vendor}\nRenderer: ${probe.renderer}` }]);
      } catch {
        append([{ kind: 'err', text: 'Gagal melakukan probe GPU.' }]);
      }
      return;
    }

    if (cmd === 'ls') {
      if (cwd === '~') {
        append([{ kind: 'out', text: 'Documents/  Downloads/  Pictures/  Music/  Videos/' }]);
        return;
      }
      const list = files.filter((f) => f.folder === cwd);
      if (list.length === 0) {
        append([{ kind: 'out', text: `(folder ${cwd} kosong)` }]);
      } else {
        append([
          {
            kind: 'out',
            text: list.map((f) => `${f.name.padEnd(28)} ${formatSize(f.sizeBytes)}`).join('\n'),
          },
        ]);
      }
      return;
    }

    if (cmd === 'cd') {
      if (!arg || arg === '~' || arg === '/') {
        setCwd('~');
        return;
      }
      const match = (['Documents', 'Downloads', 'Pictures', 'Music', 'Videos'] as const).find(
        (f) => f.toLowerCase() === arg.toLowerCase()
      );
      if (match) {
        setCwd(match);
      } else {
        append([{ kind: 'err', text: `Folder tidak ditemukan: ${arg}. Gunakan Documents, Downloads, Pictures, Music, atau Videos.` }]);
      }
      return;
    }

    if (cmd === 'cat') {
      if (cwd === '~') {
        append([{ kind: 'err', text: 'Pindah ke subfolder terlebih dahulu (contoh: cd Documents).' }]);
        return;
      }
      const file = files.find((f) => f.folder === cwd && f.name.toLowerCase() === arg.toLowerCase());
      if (!file) {
        append([{ kind: 'err', text: `File tidak ditemukan di ${cwd}: ${arg}` }]);
      } else {
        append([{ kind: 'out', text: file.content ?? `[Binary/media file: ${formatSize(file.sizeBytes)}]` }]);
      }
      return;
    }

    if (cmd === 'touch') {
      const targetFolder = cwd === '~' ? 'Documents' : cwd;
      if (!arg) {
        append([{ kind: 'err', text: 'Gunakan: touch <nama-file>' }]);
        return;
      }
      const item: WorkspaceFile = {
        id: `term-${Date.now()}`,
        name: arg,
        folder: targetFolder,
        type: 'text',
        sizeBytes: 0,
        content: '',
        createdAt: new Date().toISOString(),
      };
      onAddFile(item);
      append([{ kind: 'out', text: `Dibuat: ${targetFolder}/${arg}` }]);
      return;
    }

    if (cmd === 'rm') {
      if (cwd === '~' || !arg) {
        append([{ kind: 'err', text: 'Gunakan dari subfolder: rm <nama-file>' }]);
        return;
      }
      const file = files.find((f) => f.folder === cwd && f.name.toLowerCase() === arg.toLowerCase());
      if (!file) {
        append([{ kind: 'err', text: `File tidak ditemukan: ${arg}` }]);
        return;
      }
      onDeleteFile(file);
      append([{ kind: 'out', text: `Dipindahkan ke Recycle Bin: ${file.name}` }]);
      return;
    }

    if (cmd === 'ps') {
      if (windows.length === 0) {
        append([{ kind: 'out', text: '(tidak ada jendela internal lain)' }]);
        return;
      }
      append([
        {
          kind: 'out',
          text: windows
            .map((w) => `${w.appId.padEnd(14)} ${w.isMinimized ? 'MIN' : 'RUN'}  ${w.title}`)
            .join('\n'),
        },
      ]);
      return;
    }

    if (cmd === 'apps') {
      const defaults = DESKTOP_APPS.filter((a) => a.showOnDesktop);
      append([
        {
          kind: 'out',
          text: defaults.map((a, i) => `${i + 1}. ${a.id.padEnd(14)} ${a.name}`).join('\n'),
        },
      ]);
      return;
    }

    if (cmd === 'settings') {
      const sec = arg.toLowerCase() as SettingsSectionId;
      if (arg && VALID_SETTINGS_SECTIONS.has(sec)) {
        onOpenSettings(sec);
        append([{ kind: 'out', text: `Membuka Settings internal → ${sec}` }]);
      } else {
        onOpenSettings('system');
        append([{ kind: 'out', text: 'Membuka Settings internal NEXORA.' }]);
      }
      return;
    }

    if (cmd === 'open') {
      const target = DESKTOP_APPS.find((a) => a.id === arg.toLowerCase());
      if (!target) {
        append([{ kind: 'err', text: `ID aplikasi tidak dikenal: ${arg}. Ketik "apps" untuk melihat daftar.` }]);
        return;
      }
      if (isExternalAndroidApp(target.id)) {
        append([{ kind: 'err', text: `${target.name} adalah aplikasi Android eksternal. Buka langsung dari menu Installed Android Apps.` }]);
        return;
      }
      onLaunchApp(target.id);
      append([{ kind: 'out', text: `Membuka jendela internal: ${target.name} (${target.id})` }]);
      return;
    }

    if (cmd === 'runtime') {
      onLaunchApp('runtime');
      append([{ kind: 'out', text: 'Membuka Runtime Manager internal.' }]);
      return;
    }

    if (cmd === 'apk') {
      onLaunchApp('apk');
      append([{ kind: 'out', text: 'Membuka APK Manager internal.' }]);
      return;
    }

    append([{ kind: 'err', text: `Perintah tidak dikenali: "${cmd}". Ketik "help" untuk bantuan.` }]);
  };

  return (
    <div className="h-full flex flex-col bg-[#090d16] text-slate-100 font-mono text-xs overflow-hidden">
      <div className="shrink-0 px-3.5 py-2 bg-[#111827] border-b border-slate-700/70 flex items-center justify-between gap-2 text-[11px]">
        <div className="flex items-center gap-2">
          <TerminalIcon className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-semibold">NEXORA Shell</span>
          <span className="text-slate-400 hidden sm:inline">({cwd})</span>
        </div>
        <button
          type="button"
          onClick={() => setEntries([])}
          className="px-2 py-0.5 rounded hover:bg-white/10 text-slate-300 cursor-pointer"
        >
          Clear
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto p-3.5 space-y-1.5 nexora-scrollbar select-text">
        {entries.map((entry) => (
          <pre
            key={entry.id}
            className={`whitespace-pre-wrap break-words font-mono leading-relaxed ${
              entry.kind === 'cmd'
                ? 'text-sky-300 font-semibold'
                : entry.kind === 'err'
                  ? 'text-rose-300'
                  : 'text-slate-200'
            }`}
          >
            {entry.text}
          </pre>
        ))}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const current = input;
          setInput('');
          void runCommand(current);
        }}
        className="shrink-0 px-3.5 py-2.5 bg-[#0f172a] border-t border-slate-700/70 flex items-center gap-2"
      >
        <span className="text-emerald-400 shrink-0 select-none">nexora:{cwd}$</span>
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowUp' && history.length > 0) {
              e.preventDefault();
              const next = Math.min(history.length - 1, histIdx + 1);
              setHistIdx(next);
              setInput(history[next]);
            } else if (e.key === 'ArrowDown') {
              e.preventDefault();
              const next = histIdx - 1;
              if (next < 0) {
                setHistIdx(-1);
                setInput('');
              } else {
                setHistIdx(next);
                setInput(history[next]);
              }
            }
          }}
          placeholder="ketik perintah (help, ls, open settings, storage)..."
          aria-label="NEXORA Terminal input"
          className="flex-1 bg-transparent text-slate-100 placeholder:text-slate-500 focus:outline-none"
        />
      </form>
    </div>
  );
}

// ============================================================================
// 4. APP STORE (Clearly separated: Built-in | Installed Android | Windows Env)
// ============================================================================

export function AppStoreApp({
  settings,
  nativeRuntimeSnapshot,
  onUpdateSettings,
  onLaunchApp,
  onOpenSettings,
}: {
  settings: DesktopSettings;
  nativeRuntimeSnapshot: NativeRuntimeSnapshot | null;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onLaunchApp: (appId: AppId, initialPath?: string, initialFolder?: string) => void;
  onOpenSettings: (section?: SettingsSectionId) => void;
}) {
  const [tab, setTab] = useState<'builtin' | 'android' | 'windows'>('android');
  const [query, setQuery] = useState('');

  const q = query.trim().toLowerCase();

  const builtInList = useMemo(
    () =>
      [...BUILT_IN_START_APPS, ...TECHNICAL_MODULE_APPS].filter(
        (a, idx, arr) => arr.findIndex((x) => x.id === a.id) === idx
      ).filter(
        (a) => !q || a.name.toLowerCase().includes(q) || a.description.toLowerCase().includes(q) || a.category.toLowerCase().includes(q)
      ),
    [q]
  );

  const togglePin = (appId: AppId) => {
    const pinned = settings.pinnedTaskbarAppIds.includes(appId);
    onUpdateSettings({
      pinnedTaskbarAppIds: pinned
        ? settings.pinnedTaskbarAppIds.filter((id) => id !== appId)
        : [...settings.pinnedTaskbarAppIds, appId],
    });
  };

  return (
    <div className="nexora-settings-shell h-full flex flex-col text-slate-900 dark:text-slate-100 overflow-hidden">
      <header className="shrink-0 px-5 pt-4 pb-3 border-b border-slate-200/70 dark:border-blue-400/20 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-blue-500/20 border border-blue-400/35 text-blue-600 dark:text-sky-300 flex items-center justify-center shrink-0">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold leading-tight">App Store &amp; App Hub</h2>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/85">
                Pemisahan jelas antara aplikasi bawaan NEXORA, aplikasi Android terpasang, dan Windows Environment.
              </p>
            </div>
          </div>

          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari aplikasi..."
              className="nexora-settings-search w-full h-8.5 pl-8.5 pr-3 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {([
            ['android', 'Android App Library'],
            ['builtin', `NEXORA Built-in (${builtInList.length})`],
            ['windows', 'Windows Environment Apps'],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-8 px-3 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                tab === id
                  ? 'nexora-accent-btn text-white'
                  : 'bg-slate-200/70 dark:bg-white/6 hover:bg-blue-500/12 text-slate-700 dark:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </header>

      <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 nexora-scrollbar">
        {tab === 'builtin' && (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {builtInList.map((app) => {
              const pinned = settings.pinnedTaskbarAppIds.includes(app.id);
              return (
                <div
                  key={app.id}
                  className="nexora-settings-card rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <AppIcon appId={app.id} size="lg" />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">{app.name}</div>
                      <div className="text-[10.5px] text-sky-600 dark:text-sky-300 font-medium">
                        {app.category} · Internal
                      </div>
                      <p className="text-[11px] text-slate-600 dark:text-slate-300/85 mt-1 line-clamp-2">
                        {app.description}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center justify-end gap-1.5 pt-2 border-t border-slate-200/70 dark:border-blue-400/15">
                    <button
                      type="button"
                      onClick={() => togglePin(app.id)}
                      className={`h-7 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer ${
                        pinned
                          ? 'border-sky-400/60 bg-blue-500/15 text-blue-700 dark:text-sky-200'
                          : 'border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10'
                      }`}
                    >
                      <Pin className="w-3 h-3" />
                      {pinned ? 'Pinned' : 'Pin'}
                    </button>
                    <button
                      type="button"
                      onClick={() => onLaunchApp(app.id)}
                      className="nexora-accent-btn h-7 px-3 rounded-lg text-white text-[11px] font-medium cursor-pointer"
                    >
                      Open
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {tab === 'android' && (
          <AndroidAppLibraryPanel
            externalQuery={query}
            onLaunchRegisteredApp={(id) => onLaunchApp(id)}
            onOpenApkManager={() => onLaunchApp('apk')}
          />
        )}

        {tab === 'windows' && (
          <div className="space-y-4">
            <div className="nexora-settings-card rounded-2xl p-5 space-y-3">
              <div className="flex items-start gap-3">
                {nativeRuntimeSnapshot?.state === 'READY' || nativeRuntimeSnapshot?.state === 'INSTALLED' ? (
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                ) : (
                  <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0" />
                )}
                <div className="space-y-1">
                  <div className="text-sm font-bold">
                    Windows Environment Status: {nativeRuntimeSnapshot?.state ?? 'NOT INSTALLED'}
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Tidak ada aplikasi Windows palsu yang ditampilkan. Daftar aplikasi Windows (.exe) hanya muncul setelah runtime Wine, Box64, DXVK, dan Mesa Turnip terpasang serta lolos verifikasi integritas di APK Android ARM64.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenSettings('runtime')}
                  className="nexora-accent-btn h-8.5 px-3.5 rounded-xl text-white text-xs font-medium cursor-pointer"
                >
                  Settings → Runtime &amp; Components
                </button>
                <button
                  type="button"
                  onClick={() => onLaunchApp('runtime')}
                  className="h-8.5 px-3.5 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium cursor-pointer"
                >
                  Buka Runtime Manager
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
