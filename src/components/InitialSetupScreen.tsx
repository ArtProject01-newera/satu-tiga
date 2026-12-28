import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Box,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  Cpu,
  Download,
  FileText,
  Flag,
  Gamepad2,
  HardDrive,
  Home,
  Info,
  LayoutGrid,
  Loader2,
  Maximize2,
  MemoryStick,
  Minimize2,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tag,
  Trash2,
  Wine,
  Wrench,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
const duskRibbonBackdrop = '/src/assets/images/nexora_wallpaper_dusk_1798134628179.jpg';
import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from '../utils/applicationLaunchManager';
import { formatBytes } from '../utils/cryptoAndApk';
import {
  evaluateBuiltInCatalogReadiness,
  selectAutoGraphicsBackend,
} from '../utils/builtInRuntimeCatalog';
import {
  buildSetupComponentRows,
  buildSevenStepSetupProgress,
  categorizeSetupError,
  estimateLowMemoryInstallPlan,
  evaluateArchitectureBreakdown,
  formatDownloadSpeed,
  getSetupStagesForAbi,
  isRuntimeSnapshotReady,
  mapNativeStateToFirstLaunchStatus,
  resolveAutomaticRuntimeProfile,
  saveFirstLaunchMemory,
  type FirstLaunchMemory,
  type FirstLaunchStatus,
  type SetupComponentRow,
  type SetupErrorInfo,
  type SetupStageItem,
  type SevenStepItem,
} from '../utils/firstLaunchSetup';
import { probeBrowserGpu } from '../utils/gpuProbe';
import {
  DEFAULT_GITHUB_MANIFEST_URL,
  downloadAndVerifyArchiveWeb,
  fetchGitHubReleaseManifest,
  loadSavedManifestUrl,
  saveManifestUrl,
  type GitHubReleaseManifest,
} from '../utils/githubReleaseManifest';
import {
  runHostPreflight,
  type HostPreflightReport,
} from '../utils/runtimeInstallerEngine';

interface InitialSetupScreenProps {
  wallpaperSrc: string;
  memory: FirstLaunchMemory;
  onUpdateMemory: (next: FirstLaunchMemory) => void;
  onEnterDesktopVerified: () => void;
  onPreviewDesktopWithoutEngine: () => void;
}

type SetupNavId = 'home' | 'setup' | 'components' | 'logs' | 'settings' | 'about';

interface SetupLogEntry {
  id: string;
  time: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

const SIDEBAR_ITEMS: ReadonlyArray<{
  id: SetupNavId;
  label: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Beranda', icon: Home },
  { id: 'setup', label: 'Setup', icon: Wrench },
  { id: 'components', label: 'Komponen', icon: Box },
  { id: 'logs', label: 'Logs', icon: FileText },
  { id: 'settings', label: 'Pengaturan', icon: Settings },
  { id: 'about', label: 'Tentang', icon: Info },
];

const NEXORA_APP_FALLBACK_VERSION = '0.2.0-desktop';

const STATUS_BADGE: Record<FirstLaunchStatus, { label: string; cls: string; icon: 'ok' | 'warn' | 'err' | 'busy' }> = {
  NOT_INSTALLED: {
    label: 'Siap Install',
    cls: 'bg-emerald-500/16 text-emerald-200 border-emerald-400/45 shadow-[0_0_16px_rgba(16,185,129,0.2)]',
    icon: 'ok',
  },
  DEVICE_SUPPORTED: {
    label: 'Siap Install',
    cls: 'bg-emerald-500/18 text-emerald-100 border-emerald-300/45 shadow-[0_0_16px_rgba(16,185,129,0.22)]',
    icon: 'ok',
  },
  DEVICE_UNSUPPORTED: {
    label: 'Tidak Kompatibel',
    cls: 'bg-rose-500/20 text-rose-100 border-rose-400/45',
    icon: 'err',
  },
  RUNTIME_MISSING: {
    label: 'Runtime Missing',
    cls: 'bg-amber-500/20 text-amber-100 border-amber-400/45',
    icon: 'warn',
  },
  DOWNLOADING: {
    label: 'Runtime Downloading',
    cls: 'bg-cyan-500/20 text-cyan-100 border-cyan-300/50',
    icon: 'busy',
  },
  DOWNLOAD_FAILED: {
    label: 'Runtime Failed',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-400/45',
    icon: 'err',
  },
  INSTALLING: {
    label: 'Runtime Installing',
    cls: 'bg-indigo-500/25 text-indigo-100 border-indigo-300/50',
    icon: 'busy',
  },
  INSTALLATION_FAILED: {
    label: 'Runtime Failed',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-400/45',
    icon: 'err',
  },
  VERIFYING: {
    label: 'Runtime Verifying',
    cls: 'bg-violet-500/24 text-violet-100 border-violet-300/50',
    icon: 'busy',
  },
  CHECKSUM_FAILED: {
    label: 'Runtime Failed',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-400/45',
    icon: 'err',
  },
  INSTALLED: {
    label: 'Runtime Ready',
    cls: 'bg-emerald-500/22 text-emerald-100 border-emerald-300/50 shadow-[0_0_16px_rgba(16,185,129,0.28)]',
    icon: 'ok',
  },
  FAILED: {
    label: 'Runtime Failed',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-400/45',
    icon: 'err',
  },
};

function WindowsPaneGlyph({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="nexoraWinPaneA" x1="4" y1="6" x2="44" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#22d3ee" />
          <stop offset="52%" stopColor="#3b82f6" />
          <stop offset="100%" stopColor="#6366f1" />
        </linearGradient>
      </defs>
      <path d="M5 10.5L21.5 8.2V22.5H5V10.5Z" fill="url(#nexoraWinPaneA)" />
      <path d="M24.5 7.8L43 5.2V22.5H24.5V7.8Z" fill="url(#nexoraWinPaneA)" />
      <path d="M5 25.5H21.5V39.8L5 37.5V25.5Z" fill="url(#nexoraWinPaneA)" />
      <path d="M24.5 25.5H43V42.8L24.5 40.2V25.5Z" fill="url(#nexoraWinPaneA)" />
    </svg>
  );
}

function NexoraHeroBadgeIcon({ size = 'hero' }: { size?: 'sidebar' | 'hero' }) {
  const isSidebar = size === 'sidebar';
  return (
    <div
      aria-hidden="true"
      className={`relative shrink-0 flex items-center justify-center overflow-hidden ${
        isSidebar
          ? 'w-9 h-9 rounded-xl shadow-[0_0_18px_rgba(59,130,246,0.52)] border border-sky-200/45'
          : 'w-14 h-14 sm:w-[74px] sm:h-[74px] rounded-[20px] shadow-[0_0_32px_rgba(56,189,248,0.45),0_0_52px_rgba(139,92,246,0.34)] border border-sky-200/50'
      }`}
      style={{
        background: 'linear-gradient(135deg, #06b6d4 0%, #2563eb 48%, #7c3aed 82%, #c026d3 100%)',
      }}
    >
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(65% 55% at 22% 18%, rgba(255,255,255,0.42), transparent 65%), radial-gradient(60% 50% at 80% 88%, rgba(232,121,249,0.4), transparent 65%)',
        }}
      />
      <svg
        viewBox="0 0 48 48"
        fill="none"
        className={isSidebar ? 'relative z-10 w-5 h-5' : 'relative z-10 w-9 h-9 sm:w-11 sm:h-11'}
      >
        <path
          d="M11 37V11L37 37V11"
          stroke="#ffffff"
          strokeWidth={isSidebar ? '3.8' : '3.2'}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
}

function WindowsWaveBackdrop() {
  return (
    <svg
      viewBox="0 0 760 220"
      fill="none"
      preserveAspectRatio="xMaxYMid slice"
      aria-hidden="true"
      className="absolute inset-0 w-full h-full pointer-events-none select-none"
    >
      <defs>
        <linearGradient id="winWaveGrad1" x1="220" y1="20" x2="720" y2="210" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.1" />
          <stop offset="48%" stopColor="#2563eb" stopOpacity="0.58" />
          <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.62" />
        </linearGradient>
        <linearGradient id="winWaveGrad2" x1="330" y1="0" x2="750" y2="195" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
          <stop offset="52%" stopColor="#3b82f6" stopOpacity="0.72" />
          <stop offset="100%" stopColor="#a855f7" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id="winWaveGrad3" x1="400" y1="15" x2="700" y2="185" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.6" />
          <stop offset="58%" stopColor="#1d4ed8" stopOpacity="0.82" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.2" />
        </linearGradient>
        <radialGradient id="winWaveGlow" cx="68%" cy="48%" r="42%">
          <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.34" />
          <stop offset="55%" stopColor="#7c3aed" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#030716" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="760" height="220" fill="url(#winWaveGlow)" />
      <path
        d="M280 220C325 140 398 92 490 92C585 92 642 42 760 8V220H280Z"
        fill="url(#winWaveGrad1)"
      />
      <path
        d="M362 195C348 118 408 46 492 34C562 24 622 68 656 122C612 88 548 64 494 84C438 104 416 154 446 212L362 195Z"
        fill="url(#winWaveGrad2)"
      />
      <path
        d="M424 148C416 98 460 52 518 48C568 44 612 82 624 128C592 98 544 82 504 100C468 116 456 146 472 178L424 148Z"
        fill="url(#winWaveGrad3)"
      />
      <path
        d="M472 176C488 124 548 88 612 104C668 118 708 158 752 132L760 220H472V176Z"
        fill="url(#winWaveGrad1)"
        opacity="0.72"
      />
      <path
        d="M0 165C145 142 260 198 410 158C548 122 650 185 760 148"
        stroke="#38bdf8"
        strokeOpacity="0.24"
        strokeWidth="1.5"
      />
    </svg>
  );
}

function IsometricRuntimeChip() {
  return (
    <div className="relative flex items-center justify-center w-full max-w-[196px] mx-auto nexora-chip-float select-none">
      <svg
        viewBox="0 0 220 176"
        fill="none"
        aria-hidden="true"
        className="w-full h-auto drop-shadow-[0_14px_26px_rgba(34,211,238,0.28)]"
      >
        <defs>
          <linearGradient id="isoChipBase" x1="28" y1="90" x2="192" y2="152" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0891b2" stopOpacity="0.82" />
            <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.88" />
          </linearGradient>
          <linearGradient id="isoChipMid" x1="42" y1="68" x2="178" y2="128" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0f255c" />
            <stop offset="52%" stopColor="#1e2d78" />
            <stop offset="100%" stopColor="#3b1d7e" />
          </linearGradient>
          <linearGradient id="isoChipTop" x1="56" y1="26" x2="164" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="48%" stopColor="#2563eb" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
          <linearGradient id="isoChipSideL" x1="40" y1="86" x2="110" y2="148" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#0ea5e9" />
            <stop offset="100%" stopColor="#1e3a8a" />
          </linearGradient>
          <linearGradient id="isoChipSideR" x1="110" y1="148" x2="180" y2="86" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#4f46e5" />
            <stop offset="100%" stopColor="#a855f7" />
          </linearGradient>
          <radialGradient id="isoFloorGlow" cx="50%" cy="68%" r="48%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.48" />
            <stop offset="55%" stopColor="#7c3aed" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#030716" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Ambient Floor Glow */}
        <ellipse cx="110" cy="126" rx="92" ry="38" fill="url(#isoFloorGlow)" />

        {/* Subtle Circuit Traces */}
        <path d="M22 120L52 104M36 138L66 122M198 120L168 104M184 138L154 122" stroke="#38bdf8" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />
        <path d="M110 156V168M84 148L72 158M136 148L148 158" stroke="#a855f7" strokeOpacity="0.45" strokeWidth="1.5" strokeLinecap="round" />

        {/* Outer Glowing Platform Frame */}
        <polygon points="110,60 190,102 110,144 30,102" fill="#071235" fillOpacity="0.88" stroke="url(#isoChipBase)" strokeWidth="2" />
        <polygon points="30,102 110,144 110,152 30,110" fill="#0e4a7b" fillOpacity="0.9" />
        <polygon points="110,144 190,102 190,110 110,152" fill="#4c1d95" fillOpacity="0.92" />

        {/* Chip Pins along Left & Right */}
        {[0, 1, 2, 3, 4].map((i) => {
          const lx = 50 + i * 11;
          const ly = 113 + i * 6;
          const rx = 170 - i * 11;
          const ry = 113 + i * 6;
          return (
            <g key={i}>
              <line x1={lx} y1={ly} x2={lx - 8} y2={ly + 4} stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" />
              <line x1={rx} y1={ry} x2={rx + 8} y2={ry + 4} stroke="#c084fc" strokeWidth="2.5" strokeLinecap="round" />
            </g>
          );
        })}

        {/* Middle Stacked Silicon Plate */}
        <polygon points="110,48 172,81 110,114 48,81" fill="url(#isoChipMid)" stroke="#38bdf8" strokeOpacity="0.7" strokeWidth="1.5" />
        <polygon points="48,81 110,114 110,126 48,93" fill="url(#isoChipSideL)" opacity="0.92" />
        <polygon points="110,114 172,81 172,93 110,126" fill="url(#isoChipSideR)" opacity="0.92" />

        {/* Top Glowing Processor Die */}
        <polygon points="110,30 158,56 110,82 62,56" fill="url(#isoChipTop)" stroke="#e0f2fe" strokeOpacity="0.78" strokeWidth="1.5" />
        <polygon points="62,56 110,82 110,92 62,66" fill="#1d4ed8" />
        <polygon points="110,82 158,56 158,66 110,92" fill="#6d28d9" />
        <polygon points="110,37 146,56 110,75 74,56" fill="#0b1b4a" fillOpacity="0.45" stroke="#bae6fd" strokeOpacity="0.45" strokeWidth="1" />

        {/* Stylized Isometric N Monogram */}
        <g transform="translate(110 56) scale(1 0.56) rotate(-45)">
          <path
            d="M-13 13V-13L13 13V-13"
            stroke="#ffffff"
            strokeWidth="5.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </g>
      </svg>
    </div>
  );
}

export function InitialSetupScreen({
  wallpaperSrc,
  memory,
  onUpdateMemory,
  onEnterDesktopVerified,
  onPreviewDesktopWithoutEngine,
}: InitialSetupScreenProps) {
  const gpu = useMemo(() => probeBrowserGpu(), []);
  const autoGpu = useMemo(() => selectAutoGraphicsBackend(gpu), [gpu]);
  const readiness = useMemo(() => evaluateBuiltInCatalogReadiness(), []);

  const [activeNav, setActiveNav] = useState<SetupNavId>('home');
  const [maximized, setMaximized] = useState(false);
  const [preflight, setPreflight] = useState<HostPreflightReport | null>(null);
  const [deviceReport, setDeviceReport] = useState<NativeRuntimeDeviceReport | null>(null);
  const [snapshot, setSnapshot] = useState<NativeRuntimeSnapshot | null>(null);
  const [stages, setStages] = useState<SetupStageItem[]>(() =>
    getSetupStagesForAbi('arm64-v8a')
  );
  const [busy, setBusy] = useState(false);
  const [errorInfo, setErrorInfo] = useState<SetupErrorInfo | null>(memory.lastError);
  const [downloadSpeedBps, setDownloadSpeedBps] = useState(0);
  const [localLogs, setLocalLogs] = useState<SetupLogEntry[]>([]);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [manifestUrl, setManifestUrl] = useState<string>(loadSavedManifestUrl);
  const [remoteManifest, setRemoteManifest] = useState<GitHubReleaseManifest | null>(null);
  const [localProgressPercent, setLocalProgressPercent] = useState(0);
  const [localActiveLabel, setLocalActiveLabel] = useState<string | null>(null);
  const [failedIds, setFailedIds] = useState<string[]>([]);
  const [manifestVerifiedIds, setManifestVerifiedIds] = useState<string[]>([]);
  const [notifExpanded, setNotifExpanded] = useState(false);

  const [localDownloadedBytes, setLocalDownloadedBytes] = useState(0);
  const [localTotalBytes, setLocalTotalBytes] = useState(0);
  const memoryRef = useRef(memory);
  memoryRef.current = memory;
  const activeAbortRef = useRef<AbortController | null>(null);
  const activeAbiRef = useRef<'arm64-v8a' | 'armeabi-v7a'>('arm64-v8a');

  const isNativeAndroid =
    typeof window !== 'undefined' &&
    typeof window.NexoraAndroidBridge?.installBuiltInRuntime === 'function';

  const appendLog = (level: SetupLogEntry['level'], message: string) => {
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    setLocalLogs((prev) =>
      [{ id: `${Date.now()}-${Math.random()}`, time, level, message }, ...prev].slice(0, 80)
    );
  };

  const commitMemory = (patch: Partial<FirstLaunchMemory>) => {
    const next: FirstLaunchMemory = {
      ...memoryRef.current,
      ...patch,
      lastCheckedIso: new Date().toISOString(),
    };
    saveFirstLaunchMemory(next);
    onUpdateMemory(next);
  };

  const setStage = (
    id: number,
    status: SetupStageItem['status'],
    detail: string
  ) => {
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, status, detail } : s)));
  };

  const refreshHostDetection = async () => {
    setDetecting(true);
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge?.getRuntimeDeviceReportJson) {
        try {
          const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson()) as NativeRuntimeDeviceReport;
          if (parsed && typeof parsed.sdkInt === 'number') {
            setDeviceReport(parsed);
            appendLog(
              'INFO',
              `Laporan JNI diperbarui: API ${parsed.sdkInt}, ABI [${(parsed.supportedAbis ?? []).join(', ')}].`
            );
          }
        } catch {
          appendLog('WARN', 'JSON laporan perangkat native tidak valid.');
        }
      }
      const report = await runHostPreflight();
      setPreflight(report);
      setStage(
        1,
        'completed',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} · ${report.abiDetected}`
          : `${report.platform} · ${report.abiDetected}`
      );
      appendLog(
        'INFO',
        `Deteksi host selesai: ${report.platform}, ABI ${report.abiDetected}, grafis ${autoGpu.selectedBackend}.`
      );
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    let lastBytes = 0;
    let lastTime = Date.now();

    const applySnapshot = (snap: NativeRuntimeSnapshot) => {
      setSnapshot(snap);
      const now = Date.now();
      const dt = Math.max(0.1, (now - lastTime) / 1000);
      const delta = snap.downloadedBytes - lastBytes;
      if (delta > 0 && snap.state === 'DOWNLOADING') {
        setDownloadSpeedBps(delta / dt);
      } else if (snap.state !== 'DOWNLOADING') {
        setDownloadSpeedBps(0);
      }
      lastBytes = snap.downloadedBytes;
      lastTime = now;

      const mapped = mapNativeStateToFirstLaunchStatus(
        snap.state,
        snap.verifiedComponentIds?.length ?? 0
      );
      const running =
        mapped === 'DOWNLOADING' || mapped === 'INSTALLING' || mapped === 'VERIFYING';
      setBusy(running);

      if (mapped === 'INSTALLED' && snap.canOpenRuntime) {
        setErrorInfo(null);
        setFailedIds([]);
        setStages(
          getSetupStagesForAbi(activeAbiRef.current).map((s) => ({
            ...s,
            status: 'completed',
            detail: 'Terverifikasi',
          }))
        );
        commitMemory({
          status: 'INSTALLED',
          setupCompleted: true,
          installedVersion: snap.installedVersion ?? memoryRef.current.installedVersion,
          installerVersion: snap.installerVersion ?? memoryRef.current.installerVersion,
          verifiedComponentIds: snap.verifiedComponentIds,
          runtimeConfig: {
            graphicsBackend: snap.selectedGraphics,
            lowMemoryMode: snap.lowMemoryMode,
          },
          componentStates: snap.componentStates ?? memoryRef.current.componentStates,
          activeStageIndex: 8,
          lastError: null,
        });
        onEnterDesktopVerified();
      } else if (
        mapped === 'FAILED' ||
        mapped === 'RUNTIME_MISSING' ||
        mapped === 'DEVICE_UNSUPPORTED' ||
        mapped === 'DOWNLOAD_FAILED' ||
        mapped === 'CHECKSUM_FAILED' ||
        mapped === 'INSTALLATION_FAILED'
      ) {
        const verifiedSet = new Set(snap.verifiedComponentIds ?? []);
        const brokenIds = Array.from(
          new Set(
            [...(snap.failedComponentIds ?? []), ...(snap.missingRequired ?? [])].filter(
              (id) => id && !verifiedSet.has(id)
            )
          )
        );
        setFailedIds(brokenIds);
        const categorized = categorizeSetupError(
          snap.message || 'Komponen runtime belum lengkap.',
          activeAbiRef.current
        );
        setErrorInfo(categorized);
        commitMemory({
          status: mapped,
          setupCompleted: false,
          installedVersion: snap.installedVersion ?? memoryRef.current.installedVersion,
          installerVersion: snap.installerVersion ?? memoryRef.current.installerVersion,
          verifiedComponentIds: snap.verifiedComponentIds ?? [],
          runtimeConfig: {
            graphicsBackend: snap.selectedGraphics,
            lowMemoryMode: snap.lowMemoryMode,
          },
          componentStates: snap.componentStates ?? memoryRef.current.componentStates,
          lastError: categorized,
        });
      } else {
        commitMemory({
          status: mapped,
          setupCompleted: false,
          installedVersion: snap.installedVersion ?? memoryRef.current.installedVersion,
          installerVersion: snap.installerVersion ?? memoryRef.current.installerVersion,
          verifiedComponentIds: snap.verifiedComponentIds ?? [],
          componentStates: snap.componentStates ?? memoryRef.current.componentStates,
        });
      }
    };

    if (typeof window !== 'undefined' && window.NexoraAndroidBridge) {
      const bridge = window.NexoraAndroidBridge;
      if (bridge.getRuntimeDeviceReportJson) {
        try {
          const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson()) as NativeRuntimeDeviceReport;
          if (parsed && typeof parsed.sdkInt === 'number') setDeviceReport(parsed);
        } catch {
          // ignore malformed JSON
        }
      }
      if (bridge.getRuntimeSnapshotJson) {
        try {
          const parsed = JSON.parse(bridge.getRuntimeSnapshotJson()) as NativeRuntimeSnapshot;
          if (parsed && typeof parsed.state === 'string') applySnapshot(parsed);
        } catch {
          // ignore malformed JSON
        }
      }
    }

    void runHostPreflight().then((report) => {
      if (cancelled) return;
      setPreflight(report);
      setStage(
        1,
        'completed',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} · ${report.abiDetected}`
          : `${report.platform} · ${report.abiDetected}`
      );
      appendLog(
        'INFO',
        `Deteksi awal: ${report.isAndroid ? `Android ${report.androidVersion ?? '?'}` : report.platform} · ${report.abiDetected}.`
      );
    });

    const handleRuntimeEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeRuntimeSnapshot>).detail;
      if (detail && typeof detail.state === 'string') {
        applySnapshot(detail);
      }
    };
    window.addEventListener('nexora:runtime-state', handleRuntimeEvent);
    return () => {
      cancelled = true;
      window.removeEventListener('nexora:runtime-state', handleRuntimeEvent);
    };
  }, []);

  const fetchAndApplyManifest = async (forceRefresh: boolean): Promise<GitHubReleaseManifest | null> => {
    const targetUrl = manifestUrl.trim() || DEFAULT_GITHUB_MANIFEST_URL;
    saveManifestUrl(targetUrl);
    if (!forceRefresh && remoteManifest && remoteManifest.sourceUrl === targetUrl) {
      return remoteManifest;
    }
    const manifestLabel = isArmv7 ? 'runtime-armv7.json' : 'runtime-arm64.json';
    setLocalActiveLabel(`Mengambil ${manifestLabel} dari GitHub Releases…`);
    appendLog('INFO', `[Check Updates] Target URL: ${targetUrl} (ABI: ${activeAbi})`);
    const res = await fetchGitHubReleaseManifest(targetUrl, fetch, activeAbi);
    for (const line of res.diagnostics ?? []) {
      const isErrLine =
        !res.ok && (line.includes('HTTP 4') || line.includes('HTTP 5') || line.includes('Parse error') || line.includes('Exception') || line.includes('ditolak') || line.includes('gagal'));
      appendLog(isErrLine ? 'ERROR' : 'INFO', `[Manifest] ${line}`);
    }
    if (!res.ok || !res.manifest) {
      const statusTag = typeof res.httpStatus === 'number' ? ` [HTTP ${res.httpStatus}]` : '';
      const msg = res.errorMessage || `Gagal mengambil ${manifestLabel} dari GitHub Releases.`;
      setRemoteManifest(null);
      setLocalActiveLabel(null);
      const code =
        res.errorCode === 'CHECKSUM_INVALID'
          ? 'SHA256_MISMATCH'
          : res.errorCode === 'NOT_FOUND'
            ? 'RUNTIME_MISSING'
            : 'DOWNLOAD_FAILED';
      const title =
        res.errorCode === 'REPO_PRIVATE'
          ? `Repositori GitHub masih Private / akses ditolak${statusTag}`
          : res.errorCode === 'NOT_FOUND'
            ? `Manifest ${manifestLabel} belum tersedia / rilis belum terbit${statusTag}`
            : res.errorCode === 'CHECKSUM_INVALID'
              ? 'Checksum SHA-256 manifest tidak valid'
              : res.errorCode === 'INVALID_MANIFEST'
                ? `Format/JSON ${manifestLabel} tidak valid`
                : res.errorCode === 'NETWORK_ERROR'
                  ? 'Koneksi ke GitHub Releases gagal'
                  : `Gagal memuat ${manifestLabel}`;
      const solution =
        res.errorCode === 'REPO_PRIVATE'
          ? `Ubah visibility repositori ArtProject01-newera/satu-tiga menjadi Public di GitHub Settings agar aplikasi dapat mengunduh ${manifestLabel} dan arsip rilis tanpa token.`
          : res.errorCode === 'NOT_FOUND'
            ? isArmv7
              ? 'Aset resmi ARMv7 belum diterbitkan di GitHub Releases. Jalankan workflow build-runtime.yml (tag seperti runtime-armv7-v1.0.0, Published Release non-draft) di ArtProject01-newera/satu-tiga untuk menerbitkan: wine-arm32 (.tar.xz, ELF32 EM_ARM=40), box86-dynarec (.tar.xz, opsional), mesa-turnip-armv7 (.tar.xz, Adreno opsional), runtime-armv7.json, manifest-armv7.json, dan SHA256SUMS.txt. Box64 & Wine ARM64 tidak pernah dipakai sebagai fallback.'
              : 'Pastikan workflow build-runtime.yml sudah menerbitkan rilis GitHub (non-draft) beserta asset runtime-arm64.json / manifest.json, dan repositori bersifat Public. Gunakan endpoint /releases?per_page=100 (bukan /releases/latest) agar rilis prerelease & tag terpisah tetap terbaca.'
            : res.errorCode === 'INVALID_MANIFEST'
              ? 'Periksa tab Logs untuk melihat detail error parsing JSON dan validasi arsitektur.'
              : res.errorCode === 'NETWORK_ERROR'
                ? 'Periksa koneksi internet Anda. Jika menguji lewat browser, pastikan GitHub Releases tidak terblokir CORS/firewall lalu tekan Perbaiki untuk mencoba ulang.'
                : `Periksa URL HTTPS ${manifestLabel} atau tekan Perbaiki untuk mencoba ulang.`;
      const info: SetupErrorInfo = {
        code,
        title,
        message: msg,
        solution,
      };
      setErrorInfo(info);
      appendLog(res.errorCode === 'NOT_FOUND' ? 'WARN' : 'ERROR', `[${res.errorCode}]${statusTag} ${msg}`);
      commitMemory({
        status: res.errorCode === 'NOT_FOUND' ? 'RUNTIME_MISSING' : 'DOWNLOAD_FAILED',
        setupCompleted: false,
        lastError: info,
      });
      return null;
    }

    setRemoteManifest(res.manifest);
    setLocalActiveLabel(null);
    setErrorInfo(null);
    setFailedIds([]);
    const fmtVer = (v: string) => (/^[vV]/.test(v) ? v : `v${v}`);
    const tagLabel = res.manifest.releaseTag ? ` (${res.manifest.releaseTag})` : '';
    const httpLabel = typeof res.httpStatus === 'number' ? ` [HTTP ${res.httpStatus}]` : '';
    const prereleaseTag = res.manifest.prerelease ? ' [prerelease]' : '';
    appendLog(
      'INFO',
      `${manifestLabel} valid${tagLabel}${prereleaseTag}${httpLabel}: ${res.manifest.components.length} komponen siap unduh (${res.manifest.components.map((c) => c.id).join(', ')}).`
    );

    const wine = res.manifest.components.find((c) =>
      isArmv7 ? c.id === 'wine-arm32' : c.id === 'wine-arm64'
    );
    const boxTranslator = res.manifest.components.find((c) =>
      isArmv7 ? c.id === 'box86-dynarec' : c.id === 'box64-dynarec'
    );
    const mesa = res.manifest.components.find((c) =>
      isArmv7
        ? c.id === 'mesa-fallback-armv7' || c.id === 'mesa-turnip-armv7'
        : c.id === 'mesa-turnip-adreno' || c.id === 'mesa-turnip'
    );
    const dxvk = isArmv7 ? undefined : res.manifest.components.find((c) => c.id === 'dxvk-vulkan');
    if (wine) {
      setStage(2, 'pending', `Siap unduh: ${fmtVer(wine.version)} (${formatBytes(wine.fileSizeBytes)})`);
    }
    if (boxTranslator) {
      setStage(3, 'pending', `Siap unduh: ${fmtVer(boxTranslator.version)} (${formatBytes(boxTranslator.fileSizeBytes)})`);
    }
    if (mesa || dxvk) {
      const parts: string[] = [];
      if (mesa) parts.push(`${isArmv7 ? 'Graphics' : 'Mesa'} ${fmtVer(mesa.version)} (${formatBytes(mesa.fileSizeBytes)})`);
      if (dxvk) parts.push(`DXVK ${fmtVer(dxvk.version)} (${formatBytes(dxvk.fileSizeBytes)})`);
      setStage(4, 'pending', `Siap unduh: ${parts.join(' · ')}`);
    }
    commitMemory({
      status: 'NOT_INSTALLED',
      setupCompleted: false,
      lastError: null,
      activeStageIndex: 2,
    });
    return res.manifest;
  };

  const handleCancelInstall = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.cancelRuntimeOperation) {
      try {
        bridge.cancelRuntimeOperation();
      } catch {
        // ignore bridge error
      }
    }
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
      activeAbortRef.current = null;
    }
    setBusy(false);
    setDownloadSpeedBps(0);
    setLocalActiveLabel(null);
    appendLog('WARN', 'Operasi unduhan/instalasi dibatalkan oleh pengguna. Data terverifikasi sebelumnya tetap aman.');
    commitMemory({
      status: manifestVerifiedIds.length > 0 && isRuntimeSnapshotReady(snapshot) ? 'INSTALLED' : 'RUNTIME_MISSING',
      setupCompleted: false,
    });
  };

  const handleDownloadAndInstall = async (
    mode: 'install' | 'repair' | 'update' = 'install',
    onlyComponentId?: string
  ) => {
    setErrorInfo(null);
    setDownloadSpeedBps(0);
    setLocalDownloadedBytes(0);
    setLocalTotalBytes(0);
    if (mode === 'repair') {
      // Non-destructive repair: preserve already-verified healthy components.
      setFailedIds([]);
      if (onlyComponentId) {
        setManifestVerifiedIds((prev) => prev.filter((id) => id !== onlyComponentId));
      }
    }
    setStages(getSetupStagesForAbi(activeAbi));
    setBusy(true);
    if (activeAbortRef.current) {
      activeAbortRef.current.abort();
    }
    const abortController = new AbortController();
    activeAbortRef.current = abortController;
    appendLog(
      'INFO',
      mode === 'repair'
        ? onlyComponentId
          ? `Memperbaiki hanya komponen "${onlyComponentId}" (${activeAbi}) tanpa menghapus data sehat...`
          : `Memulai pemeriksaan & perbaikan runtime (${activeAbi}) tanpa menghapus data sehat...`
        : mode === 'update'
          ? `Memeriksa pembaruan runtime resmi (${activeAbi})...`
          : `Memulai deteksi & instalasi runtime NEXORA (${activeAbi})...`
    );

    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge) {
      const started =
        mode === 'repair'
          ? bridge.repairBuiltInRuntime?.()
          : mode === 'update'
            ? (bridge.checkRuntimeUpdates?.() ?? bridge.updateBuiltInRuntime?.())
            : bridge.installBuiltInRuntime?.();
      if (started) {
        commitMemory({ status: 'DOWNLOADING', lastError: null, activeStageIndex: 2 });
        return;
      }
    }

    try {
      setStage(1, 'running', 'Memeriksa spesifikasi perangkat...');
      const report = await runHostPreflight();
      setPreflight(report);
      const reportBreakdown = evaluateArchitectureBreakdown({
        deviceReport,
        browserHint: {
          isAndroid: report.isAndroid,
          androidVersion: report.androidVersion,
          abiDetected: report.abiDetected,
          isArm64: report.isArm64,
        },
      });
      const deviceOk = report.isAndroid
        ? (report.androidVersion ?? 0) >= 10 &&
          (reportBreakdown.supportsArm64Runtime || reportBreakdown.supportsArmv7Runtime)
        : reportBreakdown.supportsArm64Runtime || reportBreakdown.supportsArmv7Runtime;
      setStage(
        1,
        deviceOk ? 'completed' : 'blocked',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} · ${report.abiDetected} · ${autoGpu.selectedBackend}`
          : `Host Preview (${report.platform}) · ${report.abiDetected}`
      );
      setStage(
        4,
        autoGpu.selectedBackend ? 'completed' : 'blocked',
        `Backend host: ${autoGpu.selectedBackend}`
      );

      // Storage pre-check before downloading any runtime archive (prevents OOM / partial writes on low-RAM ARMv7).
      if (mode !== 'update' && !memoryPlan.hasEnoughStorage) {
        const msg = `Ruang penyimpanan kosong kurang dari minimum ${formatBytes(memoryPlan.minRequiredStorageBytes)} untuk instalasi ${activeAbi}.`;
        const categorized = categorizeSetupError(msg, activeAbi);
        setErrorInfo(categorized);
        appendLog('ERROR', msg);
        setStage(1, 'failed', 'Ruang penyimpanan tidak mencukupi.');
        commitMemory({ status: 'FAILED', setupCompleted: false, lastError: categorized });
        return;
      }

      // Step 2: Check Updates & Repair always refresh the ABI-specific manifest from GitHub Releases.
      const manifest = await fetchAndApplyManifest(mode === 'update' || mode === 'repair');
      const manifestLabel = isArmv7 ? 'runtime-armv7.json' : 'runtime-arm64.json';
      if (!manifest) {
        if (!readiness.allRequiredBundled) {
          setStage(2, 'blocked', `Menunggu ${manifestLabel} rilis resmi (Belum dirilis).`);
          setStage(
            3,
            'blocked',
            isArmv7
              ? 'Box86 opsional belum tersedia (Box64 tidak digunakan pada ARMv7).'
              : `Menunggu ${manifestLabel} rilis resmi (Belum dirilis).`
          );
          setStage(8, 'blocked', 'Status RUNTIME_MISSING dipertahankan secara jujur.');
        }
        return;
      }

      // Check Updates stops honestly after updating component UI rows to "Siap Unduh".
      if (mode === 'update') {
        setLocalProgressPercent(0);
        setStage(6, 'pending', 'Tekan DOWNLOAD & INSTALL untuk mengunduh & memverifikasi SHA-256.');
        return;
      }

      // Step 3: Stream-download missing/selected archives with auto-retry, HTTP Range resume & SHA-256 verification.
      const existingVerifiedSet = new Set(mode === 'repair' ? manifestVerifiedIds : []);
      if (onlyComponentId) existingVerifiedSet.delete(onlyComponentId);
      const targetComponents = onlyComponentId
        ? manifest.components.filter((c) => c.id === onlyComponentId)
        : mode === 'repair'
          ? manifest.components.filter((c) => !existingVerifiedSet.has(c.id))
          : manifest.components;
      const totalManifestBytes = targetComponents.reduce((acc, c) => acc + c.fileSizeBytes, 0);
      setLocalTotalBytes(totalManifestBytes);
      let completedBytes = 0;
      const newFailed: string[] = [];
      const newVerified: string[] = Array.from(existingVerifiedSet);

      if (targetComponents.length === 0 && mode === 'repair') {
        appendLog('INFO', 'Seluruh komponen manifest sudah terverifikasi sebelumnya — tidak ada file yang perlu diunduh ulang.');
      }

      const isWineId = (id: string) => (isArmv7 ? id === 'wine-arm32' : id === 'wine-arm64');
      const isBoxId = (id: string) => (isArmv7 ? id === 'box86-dynarec' : id === 'box64-dynarec');

      for (const comp of targetComponents) {
        if (abortController.signal.aborted) {
          appendLog('WARN', 'Instalasi dibatalkan sebelum memproses komponen berikutnya.');
          return;
        }
        appendLog(
          'INFO',
          `[Download] ${comp.id} (${comp.version}, ${formatBytes(comp.fileSizeBytes)}) -> GET ${comp.downloadUrl} (SHA-256: ${comp.sha256.slice(0, 12)}…)`
        );
        setLocalActiveLabel(`Downloading ${comp.name} (${comp.version})…`);
        if (isWineId(comp.id)) setStage(2, 'running', `Downloading ${comp.fileName}…`);
        if (isBoxId(comp.id)) setStage(3, 'running', `Downloading ${comp.fileName}…`);
        commitMemory({ status: 'DOWNLOADING', setupCompleted: false, lastError: null, activeStageIndex: 2 });

        const result = await downloadAndVerifyArchiveWeb(
          comp,
          (prog) => {
            const aggregate = completedBytes + prog.downloadedBytes;
            const pct = totalManifestBytes > 0
              ? Math.min(99, Math.round((aggregate / totalManifestBytes) * 100))
              : 0;
            setLocalProgressPercent(pct);
            setLocalDownloadedBytes(aggregate);
            setDownloadSpeedBps(prog.speedBytesPerSec);
            if (prog.phase === 'verifying') {
              setLocalActiveLabel(`Verifying SHA-256: ${comp.fileName}`);
              commitMemory({ status: 'VERIFYING', setupCompleted: false, lastError: null, activeStageIndex: 6 });
            } else if (prog.phase === 'retrying') {
              setLocalActiveLabel(
                `Mencoba ulang (${prog.attempt ?? 2}/${prog.maxAttempts ?? 3}): ${comp.name}…`
              );
            } else if (prog.phase === 'resuming') {
              setLocalActiveLabel(
                `Melanjutkan ${comp.name}: ${formatBytes(prog.downloadedBytes)} / ${formatBytes(prog.totalBytes)}`
              );
            } else {
              setLocalActiveLabel(
                `Downloading ${comp.name}: ${formatBytes(prog.downloadedBytes)} / ${formatBytes(prog.totalBytes)}`
              );
            }
          },
          abortController.signal,
          fetch,
          { maxRetries: 2, retryDelayMs: 600 }
        );

        if (!result.ok) {
          if (result.errorCode === 'ABORTED') {
            appendLog('WARN', result.errorMessage || `Unduhan ${comp.id} dibatalkan.`);
            setLocalActiveLabel(null);
            setDownloadSpeedBps(0);
            commitMemory({
              status: 'RUNTIME_MISSING',
              setupCompleted: false,
            });
            return;
          }
          newFailed.push(comp.id);
          setFailedIds([...newFailed]);
          const categorized = categorizeSetupError(
            result.errorMessage || `Gagal memproses ${comp.id}.`,
            activeAbi
          );
          setErrorInfo(categorized);
          if (isWineId(comp.id)) setStage(2, 'failed', result.errorMessage || 'Gagal mengunduh.');
          if (isBoxId(comp.id)) setStage(3, 'failed', result.errorMessage || 'Gagal mengunduh.');
          if (result.errorCode === 'CHECKSUM_FAILED') setStage(6, 'failed', 'SHA-256 tidak cocok — file ditolak.');
          appendLog('ERROR', result.errorMessage || `Gagal: ${comp.id}`);
          commitMemory({
            status: result.errorCode === 'CHECKSUM_FAILED' ? 'CHECKSUM_FAILED' : 'INSTALLATION_FAILED',
            setupCompleted: false,
            lastError: categorized,
          });
          setLocalActiveLabel(null);
          return;
        }

        completedBytes += comp.fileSizeBytes;
        setLocalDownloadedBytes(completedBytes);
        if (!newVerified.includes(comp.id)) newVerified.push(comp.id);
        setManifestVerifiedIds([...newVerified]);
        const resumeNote = result.resumed ? ' [resumed]' : '';
        const retryNote = (result.retriesUsed ?? 0) > 0 ? ` [retry ${result.retriesUsed}x]` : '';
        if (isWineId(comp.id)) setStage(2, 'completed', `Terunduh & SHA-256 valid (${formatBytes(result.downloadedBytes)})`);
        if (isBoxId(comp.id)) setStage(3, 'completed', `Terunduh & SHA-256 valid (${formatBytes(result.downloadedBytes)})`);
        appendLog('INFO', `SHA-256 terverifikasi untuk ${comp.fileName} (${formatBytes(result.downloadedBytes)})${resumeNote}${retryNote}.`);
      }

      setLocalProgressPercent(100);
      setDownloadSpeedBps(0);
      setLocalActiveLabel(null);
      setStage(6, 'completed', `Semua ${newVerified.length} arsip lolos verifikasi SHA-256 (${archBreakdown.elfRequirement}).`);
      setStage(5, 'blocked', 'Ekstraksi .tar.xz ke filesDir privat hanya berjalan pada APK Android 10+ native.');
      setStage(8, 'blocked', 'Status Terpasang tidak dipalsukan pada pratinjau web.');
      const nativeOnlyInfo: SetupErrorInfo = {
        code: 'INIT_FAILED',
        title: 'Arsip terverifikasi — memerlukan APK Android native untuk instalasi',
        message: `${newVerified.length} arsip dari ${manifestLabel} berhasil diunduh dan lolos verifikasi SHA-256 di browser. Ekstraksi ke filesDir internal Android dan aktivasi runtime (${activeAbi}) hanya tersedia pada APK Android 10+ ${activeAbi}.`,
        solution: `Pasang dan jalankan NEXORA APK (${activeAbi}) pada perangkat Android 10+ yang sesuai untuk menyelesaikan ekstraksi dan instalasi.`,
      };
      setErrorInfo(nativeOnlyInfo);
      commitMemory({
        status: 'NOT_INSTALLED',
        setupCompleted: false,
        lastError: nativeOnlyInfo,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan pemeriksaan instalasi.';
      const categorized = categorizeSetupError(msg, activeAbi);
      setErrorInfo(categorized);
      appendLog('ERROR', msg);
      commitMemory({ status: 'FAILED', setupCompleted: false, lastError: categorized });
    } finally {
      activeAbortRef.current = null;
      setLocalActiveLabel(null);
      setDownloadSpeedBps(0);
      setBusy(false);
    }
  };

  const archBreakdown = useMemo(
    () =>
      evaluateArchitectureBreakdown({
        deviceReport,
        browserHint: preflight
          ? {
              isAndroid: preflight.isAndroid,
              androidVersion: preflight.androidVersion,
              abiDetected: preflight.abiDetected,
              isArm64: preflight.isArm64,
            }
          : null,
      }),
    [deviceReport, preflight]
  );
  const activeAbi = archBreakdown.activeAbi;
  activeAbiRef.current = activeAbi;
  const isArmv7 = activeAbi === 'armeabi-v7a';
  const archShortLabel = isArmv7 ? 'ARMv7 32-bit' : 'ARM64 64-bit';
  const memoryPlan = useMemo(
    () =>
      estimateLowMemoryInstallPlan({
        targetAbi: activeAbi,
        totalRamBytes: deviceReport?.totalRamBytes ?? (preflight?.memoryGb ? preflight.memoryGb * 1024 * 1024 * 1024 : null),
        availableStorageBytes:
          deviceReport?.availableStorageBytes ??
          (preflight?.storage.supported
            ? Math.max(0, preflight.storage.quotaBytes - preflight.storage.usageBytes)
            : null),
      }),
    [activeAbi, deviceReport?.totalRamBytes, deviceReport?.availableStorageBytes, preflight?.memoryGb, preflight?.storage]
  );

  const selectedGraphicsLabel =
    snapshot?.selectedGraphics || deviceReport?.selectedGraphics || autoGpu.selectedBackend;
  const dxvkSupported = !isArmv7 && Boolean(deviceReport?.dxvkAllowed ?? autoGpu.dxvkEligible);

  useEffect(() => {
    setStages((prev) => {
      if (prev.some((s) => s.status === 'running' || s.status === 'completed')) {
        return prev;
      }
      return getSetupStagesForAbi(activeAbi);
    });
  }, [activeAbi]);

  const componentRows = useMemo(
    () =>
      buildSetupComponentRows({
        verifiedIds: snapshot?.verifiedComponentIds ?? memory.verifiedComponentIds,
        failedIds: snapshot?.failedComponentIds?.length ? snapshot.failedComponentIds : failedIds,
        activeComponentId: snapshot?.activeComponentId,
        activePhase: snapshot?.activePhase,
        dxvkSupported,
        selectedGraphicsLabel,
        targetAbi: activeAbi,
        manifestComponents: remoteManifest?.components,
      }),
    [snapshot, memory.verifiedComponentIds, failedIds, dxvkSupported, selectedGraphicsLabel, activeAbi, remoteManifest]
  );

  const effectiveStatus: FirstLaunchStatus = snapshot
    ? mapNativeStateToFirstLaunchStatus(snapshot.state, snapshot.verifiedComponentIds?.length ?? 0)
    : memory.status;
  const hasVerifiedRemoteManifest = Boolean(remoteManifest && remoteManifest.components.length > 0);
  const statusMeta =
    hasVerifiedRemoteManifest &&
    (effectiveStatus === 'NOT_INSTALLED' ||
      effectiveStatus === 'DEVICE_SUPPORTED' ||
      effectiveStatus === 'RUNTIME_MISSING')
      ? {
          label: 'Runtime Available',
          cls: 'bg-sky-500/20 text-sky-100 border-sky-300/50 shadow-[0_0_16px_rgba(56,189,248,0.22)]',
          icon: 'ok' as const,
        }
      : STATUS_BADGE[effectiveStatus];
  const progressPercent = snapshot
    ? Math.max(0, Math.min(100, Number(snapshot.progressPercent) || 0))
    : localProgressPercent;

  const combinedLogs = useMemo<SetupLogEntry[]>(() => {
    const nativeEntries: SetupLogEntry[] = (snapshot?.logs ?? []).map((entry, idx) => ({
      id: `native-${entry.timestampMs ?? idx}-${idx}`,
      time: entry.timestampMs
        ? new Date(entry.timestampMs).toLocaleTimeString('id-ID', { hour12: false })
        : '--:--:--',
      level:
        entry.level === 'ERROR'
          ? 'ERROR'
          : entry.level === 'WARN'
            ? 'WARN'
            : 'INFO',
      message: String(entry.message ?? ''),
    }));
    return [...nativeEntries.reverse(), ...localLogs].slice(0, 80);
  }, [snapshot?.logs, localLogs]);

  const runtimeProfile = useMemo(
    () =>
      resolveAutomaticRuntimeProfile({
        archBreakdown,
        deviceReport,
        snapshot,
        manifest: remoteManifest,
        installedVersion: memory.installedVersion,
        hasRuntimeMissingError:
          effectiveStatus === 'RUNTIME_MISSING' || errorInfo?.code === 'RUNTIME_MISSING',
      }),
    [archBreakdown, deviceReport, snapshot, remoteManifest, memory.installedVersion, effectiveStatus, errorInfo?.code]
  );

  const sevenStepFlow = useMemo(
    () =>
      buildSevenStepSetupProgress({
        stages,
        status: effectiveStatus,
        isBusy: busy,
      }),
    [stages, effectiveStatus, busy]
  );

  const androidVersionShort =
    archBreakdown.source === 'android_native_jni'
      ? `API ${archBreakdown.sdkInt}`
      : preflight?.isAndroid
        ? `${preflight.androidVersion ?? '?'}`
        : 'Web';

  const appVersionDisplay =
    snapshot?.installerVersion || memory.installerVersion || NEXORA_APP_FALLBACK_VERSION;

  const runtimeFooterStatus = useMemo(() => {
    if (effectiveStatus === 'INSTALLED') {
      return { label: 'Runtime Ready', cls: 'text-emerald-300', icon: 'ok' as const };
    }
    if (busy) {
      const busyLabel =
        effectiveStatus === 'VERIFYING'
          ? 'Runtime Verifying'
          : effectiveStatus === 'INSTALLING'
            ? 'Runtime Installing'
            : 'Runtime Downloading';
      return { label: busyLabel, cls: 'text-cyan-300', icon: 'busy' as const };
    }
    if (effectiveStatus === 'DEVICE_UNSUPPORTED') {
      return { label: 'Tidak Kompatibel', cls: 'text-rose-300', icon: 'err' as const };
    }
    if (
      effectiveStatus === 'FAILED' ||
      effectiveStatus === 'DOWNLOAD_FAILED' ||
      effectiveStatus === 'CHECKSUM_FAILED' ||
      effectiveStatus === 'INSTALLATION_FAILED'
    ) {
      return { label: 'Runtime Failed', cls: 'text-rose-300', icon: 'err' as const };
    }
    if (hasVerifiedRemoteManifest) {
      return { label: 'Runtime Available', cls: 'text-sky-300', icon: 'ok' as const };
    }
    if (effectiveStatus === 'RUNTIME_MISSING') {
      return { label: 'Runtime Missing', cls: 'text-amber-300', icon: 'warn' as const };
    }
    return {
      label: runtimeProfile.compatibilityKind === 'compatible' ? 'Siap Install' : 'Perlu Verifikasi',
      cls: runtimeProfile.compatibilityKind === 'compatible' ? 'text-violet-300' : 'text-amber-300',
      icon: runtimeProfile.compatibilityKind === 'compatible' ? ('ok' as const) : ('warn' as const),
    };
  }, [effectiveStatus, busy, hasVerifiedRemoteManifest, runtimeProfile.compatibilityKind]);

  const deviceInfoItems = [
    {
      label: 'Android Version',
      icon: Smartphone,
      iconColor: 'text-emerald-400',
      value:
        archBreakdown.source === 'android_native_jni'
          ? `API ${archBreakdown.sdkInt}`
          : preflight?.isAndroid
            ? `${preflight.androidVersion ?? '?'}`
            : 'Web Preview',
    },
    {
      label: 'CPU Architecture',
      icon: Cpu,
      iconColor: 'text-indigo-300',
      value: runtimeProfile.deviceAbiLabel,
    },
    {
      label: 'RAM Tersedia',
      icon: MemoryStick,
      iconColor: 'text-cyan-300',
      value: deviceReport?.totalRamBytes
        ? formatBytes(deviceReport.totalRamBytes)
        : preflight?.memoryGb
          ? `~${preflight.memoryGb.toFixed(1)} GB`
          : 'Host-managed',
    },
    {
      label: 'Penyimpanan Bebas',
      icon: HardDrive,
      iconColor: 'text-sky-300',
      value: deviceReport?.availableStorageBytes
        ? formatBytes(deviceReport.availableStorageBytes)
        : preflight?.storage.supported
          ? `~${formatBytes(Math.max(0, preflight.storage.quotaBytes - preflight.storage.usageBytes))}`
          : 'Host-managed',
    },
    {
      label: 'App Bitness',
      icon: ShieldCheck,
      iconColor: 'text-blue-400',
      value: runtimeProfile.processBitnessLabel,
    },
    {
      label: 'Graphics Backend',
      icon: Gamepad2,
      iconColor: 'text-violet-300',
      value: selectedGraphicsLabel === 'OPENGLES_FALLBACK' ? 'OpenGL ES' : selectedGraphicsLabel,
    },
  ];

  const notifState = useMemo(() => {
    if (errorInfo) {
      return {
        tone: errorInfo.code === 'RUNTIME_MISSING' ? ('warn' as const) : ('error' as const),
        summary: `${errorInfo.title} — ${errorInfo.message}`,
        detailTitle: `${errorInfo.title} (${errorInfo.code})`,
        detailMessage: errorInfo.message,
        detailSolution: errorInfo.solution,
      };
    }
    if (busy) {
      return {
        tone: 'info' as const,
        summary:
          localActiveLabel ||
          (snapshot?.activeComponentId
            ? `Memproses ${snapshot.activeComponentId} (${progressPercent}%)...`
            : `Instalasi sedang berjalan (${progressPercent}%)...`),
        detailTitle: `Proses Aktif (${progressPercent}%)`,
        detailMessage:
          downloadSpeedBps > 0
            ? `Kecepatan unduhan: ${formatDownloadSpeed(downloadSpeedBps)}.`
            : 'Tetap terhubung ke internet sampai verifikasi selesai.',
        detailSolution: null,
      };
    }
    if (effectiveStatus === 'INSTALLED') {
      return {
        tone: 'success' as const,
        summary: 'Seluruh komponen runtime inti telah terverifikasi dan siap digunakan.',
        detailTitle: 'Instalasi Terverifikasi',
        detailMessage: `${snapshot?.verifiedComponentIds?.length ?? 0} komponen inti lolos validasi SHA-256 & ELF.`,
        detailSolution: null,
      };
    }
    if (runtimeProfile.abiMismatchNotice) {
      return {
        tone: 'warn' as const,
        summary: runtimeProfile.abiMismatchNotice,
        detailTitle: 'Deteksi Arsitektur Otomatis',
        detailMessage: runtimeProfile.abiMismatchNotice,
        detailSolution: 'Pastikan APK dan runtime yang digunakan sesuai kebutuhan performa perangkat Anda.',
      };
    }
    if (archBreakdown.warnings.length > 0 && archBreakdown.source === 'android_native_jni') {
      return {
        tone: 'warn' as const,
        summary: archBreakdown.warnings[0],
        detailTitle: 'Catatan Kompatibilitas',
        detailMessage: archBreakdown.warnings.join(' '),
        detailSolution: null,
      };
    }
    return {
      tone: 'info' as const,
      summary: 'Pastikan koneksi internet stabil untuk mengunduh runtime yang diperlukan.',
      detailTitle: 'Informasi Instalasi',
      detailMessage: memoryPlan.summary,
      detailSolution: `Minimum penyimpanan: ${formatBytes(memoryPlan.minRequiredStorageBytes)}. Target manifest: ${isArmv7 ? 'runtime-armv7.json' : 'runtime-arm64.json'}.`,
    };
  }, [errorInfo, busy, localActiveLabel, snapshot, progressPercent, downloadSpeedBps, effectiveStatus, runtimeProfile.abiMismatchNotice, archBreakdown, memoryPlan, isArmv7]);

  const progressFillClass =
    effectiveStatus === 'INSTALLED'
      ? 'bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400'
      : effectiveStatus === 'RUNTIME_MISSING'
        ? 'bg-gradient-to-r from-amber-400 via-orange-400 to-amber-300'
        : effectiveStatus === 'DEVICE_UNSUPPORTED' ||
            effectiveStatus === 'DOWNLOAD_FAILED' ||
            effectiveStatus === 'CHECKSUM_FAILED' ||
            effectiveStatus === 'INSTALLATION_FAILED' ||
            effectiveStatus === 'FAILED'
          ? 'bg-gradient-to-r from-rose-500 via-pink-500 to-amber-400'
          : 'bg-gradient-to-r from-cyan-400 via-blue-500 to-violet-500';

  const handleCopyLogs = async () => {
    if (combinedLogs.length === 0) return;
    const text = combinedLogs.map((l) => `[${l.time}] [${l.level}] ${l.message}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogs(true);
      setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      appendLog('WARN', 'Clipboard tidak diizinkan oleh host browser.');
    }
  };

  const renderStatusIcon = (kind: typeof statusMeta.icon) => {
    if (kind === 'busy') return <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />;
    if (kind === 'warn') return <AlertTriangle className="w-3.5 h-3.5 shrink-0" />;
    if (kind === 'err') return <XCircle className="w-3.5 h-3.5 shrink-0" />;
    return <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />;
  };

  const renderSevenStepIcon = (id: SevenStepItem['id'], status: SevenStepItem['status']) => {
    if (status === 'running') return <Loader2 className="w-4 h-4 animate-spin" />;
    if (status === 'failed') return <XCircle className="w-4 h-4" />;
    if (status === 'completed' && id !== 1) return <Check className="w-4 h-4 stroke-[2.75]" />;
    switch (id) {
      case 1:
        return <Search className="w-4 h-4" />;
      case 2:
        return <Download className="w-4 h-4" />;
      case 3:
        return <ShieldCheck className="w-4 h-4" />;
      case 4:
        return <Archive className="w-4 h-4" />;
      case 5:
        return <SlidersHorizontal className="w-4 h-4" />;
      case 6:
        return <Rocket className="w-4 h-4" />;
      case 7:
        return <Flag className="w-4 h-4" />;
    }
  };

  const renderStageRow = (stage: SetupStageItem) => {
    const isHighlighted =
      stage.status === 'running' ||
      (stage.id === 1 && stage.status === 'completed' && effectiveStatus !== 'INSTALLED');
    return (
      <div
        key={stage.id}
        className={`relative w-full rounded-xl px-3.5 py-2.5 transition-colors flex items-start gap-2.5 min-w-0 ${
          isHighlighted
            ? 'bg-gradient-to-r from-indigo-500/32 via-violet-500/24 to-blue-500/18 border border-violet-400/55 shadow-[0_6px_18px_rgba(99,102,241,0.22)]'
            : 'border border-white/[0.06] bg-white/[0.02] hover:bg-white/[0.05]'
        }`}
      >
        <div className="relative flex flex-col items-center shrink-0 mt-0.5">
          {stage.status === 'completed' && (
            <span className="w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center">
              <Check className="w-3.5 h-3.5 stroke-[2.75]" />
            </span>
          )}
          {stage.status === 'running' && (
            <span className="w-5 h-5 rounded-full bg-cyan-500/25 border border-cyan-300/60 flex items-center justify-center">
              <Loader2 className="w-3.5 h-3.5 text-cyan-200 animate-spin" />
            </span>
          )}
          {stage.status === 'blocked' && (
            <span className="w-5 h-5 rounded-full bg-amber-500/20 border border-amber-300/50 flex items-center justify-center">
              <AlertTriangle className="w-3 h-3 text-amber-300" />
            </span>
          )}
          {stage.status === 'failed' && (
            <span className="w-5 h-5 rounded-full bg-rose-500/20 border border-rose-300/50 flex items-center justify-center">
              <XCircle className="w-3.5 h-3.5 text-rose-300" />
            </span>
          )}
          {stage.status === 'pending' && (
            <span className="w-5 h-5 rounded-full border-2 border-slate-400/45 bg-transparent inline-block" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="text-[12.5px] font-semibold text-white leading-snug">
            {stage.id}. {stage.label}
          </div>
          <div className="text-[11px] text-slate-300/82 leading-snug mt-0.5 break-words">
            {stage.detail}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-[9990] flex items-center justify-center overflow-hidden bg-[#030716] ${
        maximized ? 'p-0' : 'p-0 sm:p-3 lg:p-5'
      }`}
    >
      {/* Ambient Backdrop */}
      <img
        src={wallpaperSrc || duskRibbonBackdrop}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="fixed inset-0 w-full h-full object-cover opacity-25 scale-105 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(60% 48% at 15% 8%, rgba(34,211,238,0.2), transparent 65%), radial-gradient(52% 45% at 88% 12%, rgba(168,85,247,0.24), transparent 62%), linear-gradient(155deg, rgba(2,6,20,0.9) 0%, rgba(4,9,28,0.94) 60%, rgba(7,7,26,0.96) 100%)',
        }}
      />

      {/* Outer Glowing Neon Frame */}
      <div
        className={`relative w-full nexora-setup-frame flex flex-col overflow-hidden ${
          maximized
            ? 'h-full max-w-none rounded-none p-0'
            : 'h-full sm:h-[min(812px,94dvh)] sm:max-w-[1320px] rounded-none sm:rounded-[22px] p-0 sm:p-[1.5px]'
        }`}
      >
        {/* Main Dark Navy Glass Shell */}
        <div
          className={`nexora-setup-surface w-full h-full flex flex-col lg:flex-row overflow-hidden text-white ${
            maximized ? 'rounded-none' : 'rounded-none sm:rounded-[20.5px]'
          }`}
        >
          {/* Full-Height Left Sidebar Navigation (Desktop / Landscape) */}
          <aside className="hidden lg:flex w-[212px] xl:w-[228px] shrink-0 flex-col justify-between p-3.5 border-r nexora-setup-sidebar overflow-y-auto nexora-scrollbar">
            <div className="space-y-4">
              {/* Top Sidebar Brand */}
              <div className="flex items-center gap-3 px-1.5 pt-1">
                <NexoraHeroBadgeIcon size="sidebar" />
                <div className="min-w-0 leading-tight">
                  <div className="text-[15px] font-extrabold tracking-wide text-white whitespace-nowrap truncate">
                    NEXORA
                  </div>
                  <div className="text-[10.5px] text-sky-200/75 whitespace-nowrap truncate">
                    Windows Environment
                  </div>
                </div>
              </div>

              {/* Navigation Menu */}
              <nav aria-label="Menu Setup" className="space-y-1.5">
                {SIDEBAR_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      className={`w-full h-11 px-3.5 rounded-xl text-[13.5px] font-medium flex items-center gap-3 whitespace-nowrap transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400/70 ${
                        active
                          ? 'nexora-setup-nav-active text-white font-semibold'
                          : 'text-slate-300/90 hover:text-white hover:bg-white/[0.07]'
                      }`}
                    >
                      <Icon className="w-4 h-4 shrink-0" />
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Bottom Branding Card */}
            <div className="mt-4 relative rounded-2xl nexora-setup-brand-card overflow-hidden pt-5 pb-4 px-3.5 text-center">
              <div className="relative z-10 flex flex-col items-center gap-1.5">
                <WindowsPaneGlyph className="w-9 h-9 drop-shadow-[0_0_16px_rgba(56,189,248,0.45)]" />
                <div className="text-sm font-extrabold tracking-wider text-white mt-0.5">
                  NEXORA
                </div>
                <div className="text-[10.5px] text-sky-100/80 leading-snug">
                  Windows Environment
                </div>
                <div className="w-full h-px bg-indigo-300/18 my-1" />
                <div className="text-[10.5px] text-indigo-100/80 leading-snug">
                  Run Windows Apps on Android
                </div>
              </div>
            </div>
          </aside>

          {/* Mobile / Tablet Compact Header + Nav Strip */}
          <div className="lg:hidden shrink-0 border-b border-indigo-300/15 bg-[#060d28]/88">
            <div className="flex items-center justify-between gap-3 px-3.5 h-13">
              <div className="flex items-center gap-2.5 min-w-0">
                <NexoraHeroBadgeIcon size="sidebar" />
                <div className="min-w-0 leading-tight">
                  <div className="text-sm font-extrabold tracking-wide text-white truncate">NEXORA</div>
                  <div className="text-[10px] text-sky-200/75 truncate">Windows Environment</div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMaximized((prev) => !prev)}
                  aria-label={maximized ? 'Pulihkan ukuran jendela' : 'Perbesar jendela'}
                  className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  {maximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                {!isNativeAndroid ? (
                  <button
                    type="button"
                    onClick={onPreviewDesktopWithoutEngine}
                    aria-label="Tutup ke Pratinjau Desktop"
                    className="w-8 h-8 rounded-lg hover:bg-rose-500/25 text-slate-300 hover:text-rose-100 inline-flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setActiveNav('about')}
                    aria-label="Tentang NEXORA"
                    className="w-8 h-8 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center cursor-pointer"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
            <nav
              aria-label="Navigasi Setup"
              className="flex items-center gap-1.5 px-3 pb-2 overflow-x-auto nexora-scrollbar"
            >
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setActiveNav(item.id)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'nexora-setup-nav-active text-white'
                        : 'text-slate-300 hover:text-white hover:bg-white/8'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    {item.label}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right Workspace: Scrollable Main Content + Persistent Action Footer */}
          <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden relative">
            {/* Desktop Window Controls floating top-right */}
            <div className="hidden lg:flex items-center gap-1 absolute top-2.5 right-3 z-30">
              <button
                type="button"
                onClick={() => setMaximized((prev) => !prev)}
                aria-label={maximized ? 'Pulihkan ukuran jendela' : 'Perbesar jendela'}
                title={maximized ? 'Restore' : 'Maximize'}
                className="w-8 h-8 rounded-lg hover:bg-white/12 text-slate-200/85 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {maximized ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
              </button>
              {!isNativeAndroid ? (
                <button
                  type="button"
                  onClick={onPreviewDesktopWithoutEngine}
                  aria-label="Buka pratinjau desktop tanpa Windows Engine"
                  title="Tutup ke Pratinjau Desktop"
                  className="w-8 h-8 rounded-lg hover:bg-rose-500/30 text-slate-200/85 hover:text-rose-100 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveNav('about')}
                  aria-label="Informasi NEXORA"
                  title="Tentang"
                  className="w-8 h-8 rounded-lg hover:bg-white/12 text-slate-200/85 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Info className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden nexora-scrollbar">
              {activeNav === 'home' && (
                <div className="flex flex-col">
                  {/* Compact Windows 11 Abstract Wave Hero Header */}
                  <section className="relative overflow-hidden px-4 sm:px-6 lg:px-7 pt-5 pb-4 lg:pt-6 lg:pb-5 border-b border-indigo-300/12 bg-gradient-to-r from-[#050d28] via-[#091848] to-[#12164c]">
                    <img
                      src={duskRibbonBackdrop}
                      alt=""
                      aria-hidden="true"
                      referrerPolicy="no-referrer"
                      className="absolute inset-y-0 right-0 w-full sm:w-[68%] h-full object-cover object-center opacity-28 mix-blend-screen pointer-events-none select-none"
                    />
                    <WindowsWaveBackdrop />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 pointer-events-none"
                      style={{
                        background:
                          'linear-gradient(96deg, rgba(4,10,32,0.94) 0%, rgba(6,15,48,0.82) 45%, rgba(12,24,72,0.34) 78%, rgba(28,16,80,0.42) 100%)',
                      }}
                    />

                    <div className="relative z-10 flex items-center gap-4 sm:gap-5 pr-0 lg:pr-20">
                      <NexoraHeroBadgeIcon size="hero" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
                          <h1 className="text-[22px] sm:text-[28px] xl:text-[31px] font-extrabold tracking-tight text-white leading-none">
                            NEXORA
                          </h1>
                          <span
                            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11.5px] font-semibold whitespace-nowrap ${statusMeta.cls}`}
                          >
                            {renderStatusIcon(statusMeta.icon)}
                            {statusMeta.label}
                          </span>
                        </div>
                        <div className="text-[20px] sm:text-[26px] xl:text-[29px] font-extrabold tracking-tight leading-none nexora-setup-title-grad">
                          INITIAL SETUP
                        </div>
                        <p className="text-xs sm:text-[13px] text-sky-100/82 pt-0.5 leading-snug max-w-xl">
                          Prepare your device for the NEXORA Windows Environment.
                        </p>
                      </div>
                    </div>
                  </section>

                  {/* Body Content Stack */}
                  <div className="px-3.5 sm:px-5 lg:px-6 py-3.5 sm:py-4 space-y-3.5">
                    {/* 1. Device Information Horizontal Panel */}
                    <section className="nexora-setup-panel rounded-2xl overflow-hidden">
                      <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-indigo-300/12 bg-white/[0.02]">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-5 h-5 rounded-md bg-cyan-500/20 border border-cyan-300/35 flex items-center justify-center shrink-0">
                            <Cpu className="w-3 h-3 text-cyan-300" />
                          </span>
                          <h2 className="text-[12.5px] font-bold tracking-wide text-white truncate">
                            Informasi Perangkat
                          </h2>
                        </div>
                        <button
                          type="button"
                          onClick={() => void refreshHostDetection()}
                          disabled={detecting}
                          className="text-[11px] font-medium text-sky-300 hover:text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${detecting ? 'animate-spin' : ''}`} />
                          Pindai Ulang
                        </button>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 lg:divide-x divide-indigo-300/14">
                        {deviceInfoItems.map((item) => {
                          const Icon = item.icon;
                          return (
                            <div
                              key={item.label}
                              className="px-3.5 py-2.5 flex items-center gap-2.5 min-w-0"
                            >
                              <Icon className={`w-5 h-5 shrink-0 ${item.iconColor}`} />
                              <div className="min-w-0 flex-1">
                                <div className="text-[10.5px] text-slate-300/78 leading-tight truncate">
                                  {item.label}
                                </div>
                                <div className="text-[13px] font-bold text-white leading-snug truncate tabular-nums">
                                  {item.value}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </section>

                    {/* 2. Single Prominent Automatic Runtime Detection Panel (NO manual ARM64/ARMv7 selector!) */}
                    <section className="nexora-setup-detection-card rounded-2xl p-4 sm:px-5 sm:py-4">
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-cyan-300/14">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <Zap className="w-4 h-4 text-amber-300 fill-amber-300 shrink-0 drop-shadow-[0_0_8px_rgba(251,191,36,0.6)]" />
                          <h2 className="text-[14px] sm:text-[15px] font-bold tracking-wide text-white truncate">
                            Deteksi Runtime Otomatis
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/38 bg-emerald-500/14 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200 whitespace-nowrap shrink-0">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              detecting
                                ? 'bg-cyan-300 animate-pulse'
                                : runtimeProfile.compatibilityKind === 'incompatible'
                                  ? 'bg-rose-400'
                                  : runtimeProfile.compatibilityKind === 'compatible'
                                    ? 'bg-emerald-400'
                                    : 'bg-amber-300'
                            }`}
                          />
                          {detecting ? 'Memindai...' : runtimeProfile.detectionBadgeLabel}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center pt-3.5">
                        {/* Left: Isometric Neon Glowing Processor Chip */}
                        <div className="md:col-span-3 flex items-center justify-center">
                          <IsometricRuntimeChip />
                        </div>

                        {/* Center: Clean 5-Row Automatic Detection Specs */}
                        <div className="md:col-span-5 space-y-2 md:px-2 md:border-r md:border-indigo-300/14">
                          {[
                            {
                              label: 'ABI Perangkat',
                              value: runtimeProfile.deviceAbiLabel,
                              icon: Smartphone,
                              color: 'text-cyan-300',
                            },
                            {
                              label: 'ABI Aplikasi',
                              value: runtimeProfile.applicationAbiLabel,
                              icon: LayoutGrid,
                              color: 'text-sky-300',
                            },
                            {
                              label: 'Runtime Terpilih',
                              value: runtimeProfile.selectedRuntimeLabel,
                              icon: Wine,
                              color: 'text-indigo-300',
                            },
                            {
                              label: 'Versi Runtime',
                              value: runtimeProfile.runtimeVersionLabel,
                              icon: Tag,
                              color: 'text-violet-300',
                            },
                            {
                              label: 'Process Bitness',
                              value: runtimeProfile.processBitnessLabel,
                              icon: Cpu,
                              color: 'text-purple-300',
                            },
                          ].map((row) => {
                            const Icon = row.icon;
                            return (
                              <div
                                key={row.label}
                                className="grid grid-cols-[18px_124px_10px_minmax(0,1fr)] items-center gap-1.5 text-[12.5px] sm:text-[13px]"
                              >
                                <Icon className={`w-4 h-4 shrink-0 ${row.color}`} />
                                <span className="text-slate-200/88 truncate">{row.label}</span>
                                <span className="text-slate-400 text-center">:</span>
                                <span className="font-bold text-white truncate tabular-nums">
                                  {row.value}
                                </span>
                              </div>
                            );
                          })}
                        </div>

                        {/* Right: Compatibility Status Card */}
                        <div className="md:col-span-4">
                          <div
                            className={`rounded-2xl px-4 py-5 flex flex-col items-center justify-center text-center gap-2 min-h-[144px] ${
                              runtimeProfile.compatibilityKind === 'compatible'
                                ? 'nexora-setup-compat-ok'
                                : runtimeProfile.compatibilityKind === 'incompatible'
                                  ? 'nexora-setup-compat-err'
                                  : 'nexora-setup-compat-warn'
                            }`}
                          >
                            <div
                              className={`w-12 h-12 rounded-full flex items-center justify-center ${
                                runtimeProfile.compatibilityKind === 'compatible'
                                  ? 'bg-emerald-400/20 ring-2 ring-emerald-400/65 shadow-[0_0_24px_rgba(16,185,129,0.5)] text-emerald-300'
                                  : runtimeProfile.compatibilityKind === 'incompatible'
                                    ? 'bg-rose-400/20 ring-2 ring-rose-400/65 shadow-[0_0_24px_rgba(244,63,94,0.42)] text-rose-300'
                                    : 'bg-amber-400/20 ring-2 ring-amber-400/65 shadow-[0_0_24px_rgba(245,158,11,0.4)] text-amber-300'
                              }`}
                            >
                              {runtimeProfile.compatibilityKind === 'compatible' ? (
                                <Check className="w-6 h-6 stroke-[3]" />
                              ) : runtimeProfile.compatibilityKind === 'incompatible' ? (
                                <XCircle className="w-6 h-6" />
                              ) : (
                                <AlertTriangle className="w-6 h-6" />
                              )}
                            </div>
                            <div className="text-[15px] font-extrabold text-white leading-tight">
                              {runtimeProfile.compatibilityTitle}
                            </div>
                            <p className="text-[11.5px] text-slate-200/86 leading-snug max-w-[230px]">
                              {runtimeProfile.compatibilityDescription}
                            </p>
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* 3. Horizontal 7-Step Installation Stepper */}
                    <section className="nexora-setup-panel rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Rocket className="w-4 h-4 text-sky-300 shrink-0" />
                          <h2 className="text-[13.5px] font-bold tracking-wide text-white truncate">
                            Proses Instalasi
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/40 bg-sky-500/16 px-3 py-0.5 text-[11px] font-semibold text-sky-100 whitespace-nowrap shrink-0 tabular-nums">
                          <Zap className="w-3 h-3 text-cyan-300" />
                          Langkah {sevenStepFlow.currentStepNumber} dari 7
                        </span>
                      </div>

                      {/* Real Progress Bar only when actively running or partially downloaded */}
                      {(busy || progressPercent > 0) && (
                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-mono text-sky-100/85 tabular-nums">
                            <span className="truncate">{localActiveLabel || snapshot?.activePhase || 'Memproses komponen...'}</span>
                            <span className="flex items-center gap-2 shrink-0">
                              {busy && (snapshot?.totalBytes ?? localTotalBytes) > 0 && (
                                <span className="hidden sm:inline text-slate-300/85">
                                  {formatBytes(snapshot?.downloadedBytes ?? localDownloadedBytes)} / {formatBytes(snapshot?.totalBytes ?? localTotalBytes)}
                                </span>
                              )}
                              {busy && downloadSpeedBps > 0 && (
                                <span className="text-cyan-300">{formatDownloadSpeed(downloadSpeedBps)}</span>
                              )}
                              <span className="text-white font-semibold">{progressPercent}%</span>
                              {busy && (
                                <button
                                  type="button"
                                  onClick={handleCancelInstall}
                                  className="ml-1 px-2 py-0.5 rounded-md bg-rose-500/20 hover:bg-rose-500/35 border border-rose-400/40 text-rose-100 text-[10.5px] font-semibold cursor-pointer inline-flex items-center gap-1"
                                >
                                  <X className="w-3 h-3" />
                                  Cancel
                                </button>
                              )}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-300 ${progressFillClass}`}
                              style={{ width: `${progressPercent}%` }}
                            />
                          </div>
                        </div>
                      )}

                      {/* 7 Horizontal Steps (scrollable on tiny viewports, full row on desktop) */}
                      <div className="overflow-x-auto nexora-scrollbar pb-1">
                        <div className="relative flex items-start justify-between min-w-[660px] lg:min-w-0 gap-1 pt-1">
                          {/* Connecting Base Track */}
                          <div
                            aria-hidden="true"
                            className="absolute left-[7%] right-[7%] top-[21px] h-[2px] bg-slate-600/55"
                          />
                          {/* Active Progress Track */}
                          <div
                            aria-hidden="true"
                            className="absolute left-[7%] top-[21px] h-[2px] bg-gradient-to-r from-emerald-400 via-cyan-400 to-violet-500 transition-all duration-300"
                            style={{
                              width: `${Math.max(
                                0,
                                Math.min(86, ((sevenStepFlow.currentStepNumber - 1) / 6) * 86)
                              )}%`,
                            }}
                          />
                          {sevenStepFlow.steps.map((step) => {
                            const isCurrent = step.id === sevenStepFlow.currentStepNumber;
                            const nodeClass =
                              step.status === 'completed'
                                ? isCurrent && effectiveStatus !== 'INSTALLED'
                                  ? 'bg-gradient-to-br from-cyan-400 to-blue-600 text-white ring-4 ring-cyan-400/25 shadow-[0_0_20px_rgba(34,211,238,0.58)]'
                                  : 'bg-emerald-500/25 border border-emerald-400 text-emerald-300 shadow-[0_0_16px_rgba(16,185,129,0.38)]'
                                : step.status === 'running'
                                  ? 'bg-gradient-to-br from-cyan-400 to-blue-600 text-white ring-4 ring-cyan-400/25 shadow-[0_0_20px_rgba(34,211,238,0.62)]'
                                  : step.status === 'failed'
                                    ? 'bg-rose-500/25 border border-rose-400 text-rose-300 shadow-[0_0_14px_rgba(244,63,94,0.4)]'
                                    : isCurrent
                                      ? 'bg-gradient-to-br from-sky-500 to-indigo-600 text-white ring-4 ring-sky-400/20 shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                                      : 'bg-[#101a3d] border border-indigo-300/28 text-slate-300/80';

                            return (
                              <div
                                key={step.id}
                                title={step.detail}
                                className="relative z-10 flex-1 flex flex-col items-center text-center gap-1.5 px-1 min-w-0"
                              >
                                <span
                                  className={`w-9 h-9 rounded-full flex items-center justify-center transition-all ${nodeClass}`}
                                >
                                  {renderSevenStepIcon(step.id, step.status)}
                                </span>
                                <span
                                  className={`text-[11px] leading-tight max-w-[92px] ${
                                    isCurrent || step.status === 'running'
                                      ? 'font-bold text-white'
                                      : step.status === 'completed'
                                        ? 'font-semibold text-emerald-100/90'
                                        : step.status === 'failed'
                                          ? 'font-semibold text-rose-200'
                                          : 'font-medium text-slate-300/75'
                                  }`}
                                >
                                  {step.label}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </section>

                    {/* 4. Minimalist Notification Bar */}
                    <section
                      className={`rounded-2xl border transition-colors overflow-hidden ${
                        notifState.tone === 'error'
                          ? 'border-rose-400/35 bg-rose-500/10'
                          : notifState.tone === 'warn'
                            ? 'border-amber-400/35 bg-amber-500/10'
                            : notifState.tone === 'success'
                              ? 'border-emerald-400/35 bg-emerald-500/10'
                              : 'border-indigo-300/22 bg-[#0b1536]/78'
                      }`}
                    >
                      <div className="px-4 py-2.5 flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5 min-w-0 text-xs sm:text-[12.5px]">
                          {notifState.tone === 'error' ? (
                            <XCircle className="w-4 h-4 text-rose-300 shrink-0" />
                          ) : notifState.tone === 'warn' ? (
                            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                          ) : notifState.tone === 'success' ? (
                            <CheckCircle2 className="w-4 h-4 text-emerald-300 shrink-0" />
                          ) : (
                            <Info className="w-4 h-4 text-sky-300 shrink-0" />
                          )}
                          <span className="text-slate-100/92 truncate">
                            {notifState.summary}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setNotifExpanded((prev) => !prev)}
                          className="nexora-setup-secondary h-7 px-3 rounded-lg text-[11px] font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Lihat Detail
                          {notifExpanded ? (
                            <ChevronUp className="w-3.5 h-3.5" />
                          ) : (
                            <ChevronDown className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>

                      {notifExpanded && (
                        <div className="px-4 pb-3 pt-2 border-t border-white/10 space-y-1.5 text-[11.5px] text-slate-200/90">
                          <div className="font-semibold text-white">{notifState.detailTitle}</div>
                          <p className="leading-relaxed">{notifState.detailMessage}</p>
                          {notifState.detailSolution && (
                            <p className="text-sky-100/88">
                              <strong>Solusi:</strong> {notifState.detailSolution}
                            </p>
                          )}
                          <div className="pt-1 flex items-center gap-3">
                            <button
                              type="button"
                              onClick={() => setActiveNav('logs')}
                              className="text-cyan-300 hover:text-white font-semibold underline-offset-4 hover:underline cursor-pointer"
                            >
                              Buka Logs Lengkap →
                            </button>
                            <button
                              type="button"
                              onClick={() => setActiveNav('components')}
                              className="text-sky-300 hover:text-white font-medium underline-offset-4 hover:underline cursor-pointer"
                            >
                              Lihat Status Komponen
                            </button>
                          </div>
                        </div>
                      )}
                    </section>
                  </div>
                </div>
              )}

              {activeNav === 'setup' && (
                <div className="p-4 sm:p-5 space-y-4">
                  <section className="nexora-setup-panel rounded-2xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">Alur Instalasi Terstruktur</h2>
                        <p className="text-xs text-slate-300/80 mt-0.5">
                          Seluruh tahap berjalan jujur dan berhenti otomatis bila artefak resmi atau verifikasi SHA-256 belum tersedia.
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold ${statusMeta.cls}`}
                      >
                        {renderStatusIcon(statusMeta.icon)}
                        {statusMeta.label}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      {stages.map((stage) => renderStageRow(stage))}
                    </div>
                  </section>
                  {errorInfo && (
                    <section className="rounded-2xl border border-amber-400/35 bg-amber-500/12 p-4 space-y-1.5 text-xs text-amber-50">
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="inline-flex items-center gap-2">
                          <AlertTriangle className="w-4 h-4 text-amber-300" />
                          {errorInfo.title}
                        </span>
                        <span className="font-mono text-[10.5px]">{errorInfo.code}</span>
                      </div>
                      <p className="text-[11.5px] text-amber-100/90 leading-relaxed">
                        {errorInfo.message}
                      </p>
                      <p className="text-[11px] text-amber-200 pt-1 border-t border-amber-300/20">
                        <strong>Solusi:</strong> {errorInfo.solution}
                      </p>
                    </section>
                  )}
                </div>
              )}

              {activeNav === 'components' && (
                <div className="p-4 sm:p-5 space-y-4">
                  <section className="nexora-setup-panel rounded-2xl p-4 sm:p-5 space-y-2.5 text-xs">
                    <label htmlFor="nexora-manifest-url" className="block font-semibold text-white">
                      URL manifest.json GitHub Releases (HTTPS)
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        id="nexora-manifest-url"
                        type="url"
                        value={manifestUrl}
                        onChange={(e) => setManifestUrl(e.target.value)}
                        placeholder={DEFAULT_GITHUB_MANIFEST_URL}
                        className="flex-1 min-w-0 h-10 px-3 rounded-xl bg-[#04091c]/80 border border-indigo-300/25 text-white font-mono text-[11px] focus:outline-none focus:border-sky-400"
                      />
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDownloadAndInstall('update')}
                        className="nexora-setup-secondary h-10 px-4 rounded-xl text-white text-xs font-medium whitespace-nowrap shrink-0 inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                        Fetch Manifest
                      </button>
                    </div>
                    {remoteManifest && (
                      <p className="text-[11px] text-emerald-200/90 font-mono">
                        Manifest aktif{remoteManifest.releaseTag ? ` · ${remoteManifest.releaseTag}` : ''} · {remoteManifest.components.length} komponen tervalidasi
                      </p>
                    )}
                  </section>

                  <section className="nexora-setup-panel rounded-2xl overflow-hidden">
                    <div className="px-5 py-4 border-b border-indigo-300/15 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">Komponen NEXORA Windows Engine ({activeAbi})</h2>
                        <p className="text-xs text-slate-300/80 mt-0.5">
                          Tidak ada komponen yang ditandai Terpasang sebelum binary {activeAbi} ({archBreakdown.elfRequirement}) nyata lolos verifikasi SHA-256.
                        </p>
                      </div>
                      <span className="text-[11px] font-mono text-sky-200/80 tabular-nums">
                        {(() => {
                          const isSystemRow = (c: SetupComponentRow) =>
                            c.id === 'graphics-backend' ||
                            c.id === 'mesa-fallback-armv7' ||
                            c.id === 'mesa-fallback';
                          const coreRows = componentRows.filter((c) => c.required && !isSystemRow(c));
                          const sysRows = componentRows.filter((c) => isSystemRow(c));
                          const optRows = componentRows.filter((c) => !c.required && !isSystemRow(c));
                          const parts: string[] = [
                            `Inti: ${coreRows.filter((c) => c.installStatus === 'Terpasang').length}/${coreRows.length}`,
                          ];
                          if (sysRows.length > 0) {
                            parts.push(
                              `Sistem: ${sysRows.filter((c) => c.installStatus === 'Terpasang').length}/${sysRows.length}`
                            );
                          }
                          if (optRows.length > 0) {
                            parts.push(
                              `Opsional: ${optRows.filter((c) => c.installStatus === 'Terpasang').length}/${optRows.length}`
                            );
                          }
                          return parts.join(' · ');
                        })()}
                        {manifestVerifiedIds.length > 0 ? ` · ${manifestVerifiedIds.length} SHA-256 ok` : ''}
                      </span>
                    </div>
                    <div className="divide-y divide-indigo-300/12">
                      {componentRows.map((comp) => (
                        <div key={comp.id} className="px-5 py-3.5 space-y-1.5 text-xs">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="min-w-0">
                              <span className="font-semibold text-white">{comp.displayName}</span>
                              <span className="ml-2 text-[11px] font-mono text-slate-300/75 tabular-nums">
                                {comp.version === 'Host Driver' || comp.version.toLowerCase().startsWith('belum')
                                  ? comp.version
                                  : /^[vV]/.test(comp.version)
                                    ? comp.version
                                    : `v${comp.version}`}{' '}
                                · {comp.sizeBytes ? formatBytes(comp.sizeBytes) : 'Ukuran belum dirilis'}
                              </span>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {comp.id !== 'graphics-backend' &&
                                comp.id !== 'mesa-fallback-armv7' &&
                                comp.id !== 'mesa-fallback' &&
                                comp.downloadStatus !== 'Host Driver' &&
                                (comp.installStatus === 'Gagal' ||
                                  failedIds.includes(comp.id) ||
                                  snapshot?.missingRequired?.includes(comp.id)) &&
                                !snapshot?.verifiedComponentIds?.includes(comp.id) &&
                                !manifestVerifiedIds.includes(comp.id) &&
                                (typeof window !== 'undefined' &&
                                typeof window.NexoraAndroidBridge?.downloadComponentRuntime === 'function' ||
                                  Boolean(comp.downloadUrl)) && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => {
                                      if (typeof window !== 'undefined' && typeof window.NexoraAndroidBridge?.downloadComponentRuntime === 'function') {
                                        setErrorInfo(null);
                                        setBusy(true);
                                        appendLog('INFO', `Memperbaiki hanya komponen '${comp.id}' (komponen sehat dipertahankan)...`);
                                        const ok = window.NexoraAndroidBridge.downloadComponentRuntime(comp.id);
                                        if (!ok) {
                                          setBusy(false);
                                          appendLog('ERROR', `Gagal menjadwalkan perbaikan komponen '${comp.id}'.`);
                                        }
                                      } else {
                                        void handleDownloadAndInstall('repair', comp.id);
                                      }
                                    }}
                                    className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-300/40 text-amber-100 text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                                  >
                                    Perbaiki
                                  </button>
                                )}
                              <span
                                className={`px-2.5 py-0.5 rounded-lg border font-mono text-[10.5px] font-semibold whitespace-nowrap ${
                                  comp.installStatus === 'Terpasang'
                                    ? 'bg-emerald-500/20 text-emerald-100 border-emerald-400/35'
                                    : comp.installStatus === 'Gagal'
                                      ? 'bg-rose-500/20 text-rose-100 border-rose-400/35'
                                      : comp.downloadStatus === 'Siap Unduh'
                                        ? 'bg-sky-500/22 text-sky-100 border-sky-300/40'
                                        : 'bg-white/10 text-slate-200 border-white/15'
                                }`}
                              >
                                {comp.downloadStatus === 'Siap Unduh' && comp.installStatus === 'Belum Terpasang'
                                  ? 'Siap Unduh'
                                  : comp.installStatus}
                              </span>
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[11px] text-sky-100/75 font-mono">
                            <span>Download: {comp.downloadStatus}</span>
                            <span>Verifikasi: {comp.verifyStatus}</span>
                            <span>{comp.required ? 'Komponen Inti' : 'Opsional'}</span>
                          </div>
                          <p className="text-[11px] text-slate-300/75 leading-relaxed">{comp.note}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {activeNav === 'logs' && (
                <div className="p-4 sm:p-5">
                  <section className="nexora-setup-panel rounded-2xl overflow-hidden flex flex-col">
                    <div className="px-5 py-4 border-b border-indigo-300/15 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">Log Deteksi & Instalasi</h2>
                        <p className="text-xs text-slate-300/80 mt-0.5">
                          Menampilkan kejadian nyata dari bridge Android native maupun pemeriksaan sesi lokal.
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyLogs()}
                          disabled={combinedLogs.length === 0}
                          className="nexora-setup-secondary h-9 px-3 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          <ClipboardCopy className="w-3.5 h-3.5" />
                          {copiedLogs ? 'Disalin' : 'Salin'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setLocalLogs([])}
                          disabled={localLogs.length === 0}
                          className="nexora-setup-secondary h-9 px-3 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Bersihkan
                        </button>
                      </div>
                    </div>
                    {combinedLogs.length === 0 ? (
                      <div className="p-8 text-center space-y-2 text-xs text-slate-300/80">
                        <p>Belum ada catatan log pada sesi ini.</p>
                        <p>Tekan Download &amp; Install, Perbaiki, atau Cek Update untuk mulai mencatat.</p>
                      </div>
                    ) : (
                      <div className="max-h-[460px] overflow-y-auto nexora-scrollbar divide-y divide-white/[0.06] font-mono text-[11px] bg-[#04091c]/70">
                        {combinedLogs.map((entry) => (
                          <div key={entry.id} className="px-4 py-2.5 flex items-start gap-3">
                            <span className="text-slate-400 shrink-0 tabular-nums">{entry.time}</span>
                            <span
                              className={`font-semibold shrink-0 w-12 ${
                                entry.level === 'ERROR'
                                  ? 'text-rose-300'
                                  : entry.level === 'WARN'
                                    ? 'text-amber-300'
                                    : 'text-sky-300'
                              }`}
                            >
                              {entry.level}
                            </span>
                            <span className="text-slate-100 break-words min-w-0 flex-1">
                              {entry.message}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {activeNav === 'settings' && (
                <div className="p-4 sm:p-5 space-y-4">
                  <section className="nexora-setup-panel rounded-2xl p-5 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">Diagnostik Arsitektur & Perangkat</h2>
                        <p className="text-xs text-slate-300/80 mt-0.5">
                          Sumber aktif: <span className="font-mono text-sky-200">{archBreakdown.source === 'android_native_jni' ? 'Android Native JNI' : 'Browser Preview Hint'}</span>
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void refreshHostDetection()}
                        disabled={detecting}
                        className="nexora-setup-secondary h-9 px-3.5 rounded-xl text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${detecting ? 'animate-spin' : ''}`} />
                        Deteksi Ulang
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                      {[
                        ['Status Perangkat', archBreakdown.deviceStatus],
                        ['Android SDK / Versi', archBreakdown.sdkInt ? `API ${archBreakdown.sdkInt}` : preflight?.platform ?? 'Web Preview'],
                        ['Primary ABI', archBreakdown.primaryAbi],
                        ['ABI Aplikasi (APK)', runtimeProfile.applicationAbiLabel],
                        ['Build.SUPPORTED_ABIS', archBreakdown.supportedAbis.join(', ') || '-'],
                        ['SUPPORTED_64_BIT_ABIS', archBreakdown.supported64BitAbis.join(', ') || '-'],
                        ['SUPPORTED_32_BIT_ABIS', archBreakdown.supported32BitAbis.join(', ') || '-'],
                        ['CPU_ABI / CPU_ABI2', `${archBreakdown.legacyCpuAbi || '-'} / ${archBreakdown.legacyCpuAbi2 || '-'}`],
                        ['CPU 64-bit', archBreakdown.cpuIs64Bit === null ? 'Perlu JNI' : archBreakdown.cpuIs64Bit ? 'Ya (64-bit)' : 'Tidak (32-bit)'],
                        ['OS 64-bit', archBreakdown.osIs64Bit === null ? 'Perlu JNI' : archBreakdown.osIs64Bit ? 'Ya (64-bit)' : '32-bit OS'],
                        ['Process.is64Bit()', archBreakdown.appProcessIs64Bit === null ? 'Perlu JNI' : archBreakdown.appProcessIs64Bit ? 'Ya (64-bit APK)' : '32-bit APK'],
                        ['GPU Host', deviceReport?.gpuRenderer || autoGpu.vendorDetected],
                      ].map(([k, v]) => (
                        <div key={k} className="nexora-setup-tile rounded-xl p-3 min-w-0">
                          <div className="text-[10.5px] text-slate-300/80">{k}</div>
                          <div className="text-[12px] font-semibold font-mono text-white mt-0.5 break-words tabular-nums">
                            {v}
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="text-[11.5px] text-sky-100/80 pt-2 border-t border-indigo-300/15 space-y-1">
                      <p><strong>Kebijakan Penyimpanan & Keamanan:</strong> Non-root, disimpan di direktori privat aplikasi, hanya HTTPS resmi, wajib verifikasi SHA-256 sebelum eksekusi, dan rollback otomatis saat gagal.</p>
                      {archBreakdown.warnings.map((w) => (
                        <p key={w} className="text-amber-200/90 flex items-start gap-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                          <span>{w}</span>
                        </p>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {activeNav === 'about' && (
                <div className="p-4 sm:p-5">
                  <section className="nexora-setup-panel rounded-2xl p-5 space-y-4 text-xs text-slate-200/90">
                    <div className="flex items-center gap-3.5">
                      <NexoraHeroBadgeIcon size="sidebar" />
                      <div>
                        <h2 className="text-base font-bold text-white">NEXORA Windows Environment</h2>
                        <p className="text-slate-300/80">
                          Versi {appVersionDisplay} · Android 10+ (API 29) · {archShortLabel} · Non-Root
                        </p>
                      </div>
                    </div>
                    <p className="leading-relaxed">
                      NEXORA Initial Setup membedakan dengan tegas antara kompatibilitas perangkat (<span className="font-mono text-emerald-200">DEVICE_SUPPORTED</span> / <span className="font-mono text-rose-200">DEVICE_UNSUPPORTED</span>) dan ketersediaan binary runtime (<span className="font-mono text-amber-200">RUNTIME_MISSING</span> / <span className="font-mono text-emerald-200">INSTALLED</span>).
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {(isArmv7
                        ? [
                            ['Wine 32-bit Runtime', 'LGPL-2.1-or-later · Prefix Win32 (WINEARCH=win32) · ELF32 ARM (EM_ARM=40)'],
                            ['Box86 Runtime (Opsional)', 'MIT License · Hanya jika translasi x86 32-bit diperlukan; Box64 diblokir'],
                            ['System Vulkan / GLES', 'Driver bawaan perangkat ARMv7 (Turnip dinonaktifkan)'],
                            ['Validasi ELF', 'ELF32 ARM EABI (EM_ARM=40) — tidak pernah memaksakan ELF64'],
                          ]
                        : [
                            ['Wine Runtime', 'LGPL-2.1-or-later · Menunggu artefak Android ARM64 resmi'],
                            ['Box64 Runtime', 'MIT License · Validasi Bionic/seccomp wajib sebelum aktif'],
                            ['Mesa / Turnip', 'MIT License · Vulkan/OpenGL ES fallback per GPU'],
                            ['DXVK', 'zlib License · Opsional hanya jika driver Vulkan didukung'],
                          ]
                      ).map(([name, desc]) => (
                        <div key={name} className="nexora-setup-tile rounded-xl p-3">
                          <div className="font-semibold text-white">{name}</div>
                          <div className="text-[11px] text-slate-300/80 mt-0.5 leading-snug">{desc}</div>
                        </div>
                      ))}
                    </div>
                    <p className="text-[11px] text-amber-200/90 flex items-start gap-2 pt-2 border-t border-indigo-300/15">
                      <Sparkles className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>
                        Aplikasi tidak pernah memalsukan URL unduhan, checksum SHA-256, atau status instalasi berhasil tanpa artefak binary yang terverifikasi secara nyata.
                      </span>
                    </p>
                  </section>
                </div>
              )}
            </div>

            {/* Persistent Bottom Primary Action Bar */}
            <footer className="px-3.5 sm:px-5 lg:px-6 py-3 border-t border-indigo-300/16 bg-[#050b24]/92 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2.5 shrink-0">
              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full md:w-auto">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadAndInstall('install')}
                  className="nexora-setup-cta flex-1 md:flex-none min-h-[42px] px-5 sm:px-6 rounded-xl text-white text-xs sm:text-[13.5px] font-bold tracking-wide inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300"
                >
                  {busy ? (
                    <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                  ) : (
                    <Download className="w-4 h-4 shrink-0" />
                  )}
                  {busy ? 'Memasang...' : 'Download & Install'}
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadAndInstall('repair')}
                  className="nexora-setup-secondary min-h-[42px] px-4 rounded-xl text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <Wrench className="w-3.5 h-3.5 shrink-0" />
                  Perbaiki
                </button>

                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadAndInstall('update')}
                  className="nexora-setup-secondary min-h-[42px] px-4 rounded-xl text-white text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                  Cek Update
                </button>

                {busy && (
                  <button
                    type="button"
                    onClick={handleCancelInstall}
                    className="min-h-[42px] px-4 rounded-xl bg-rose-500/22 hover:bg-rose-500/35 border border-rose-400/45 text-rose-100 text-xs sm:text-[13px] font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5 shrink-0" />
                    Cancel
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between md:justify-end gap-x-3 gap-y-1 w-full md:w-auto text-[11px] text-sky-100/82 tabular-nums">
                {!isNativeAndroid && (
                  <button
                    type="button"
                    onClick={onPreviewDesktopWithoutEngine}
                    className="font-medium text-cyan-300 hover:text-white underline-offset-4 hover:underline whitespace-nowrap cursor-pointer mr-1"
                  >
                    Pratinjau Desktop
                  </button>
                )}
                <div className="flex items-center gap-2.5 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span className="w-4 h-4 rounded-md bg-gradient-to-br from-cyan-400 to-purple-500 text-[9px] font-extrabold text-white flex items-center justify-center">
                      N
                    </span>
                    <span className="font-medium text-white">NEXORA v{appVersionDisplay}</span>
                  </span>
                  <span className="text-indigo-300/35" aria-hidden="true">|</span>
                  <span className="inline-flex items-center gap-1 whitespace-nowrap">
                    <Smartphone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                    Android {androidVersionShort}
                  </span>
                  <span className="text-indigo-300/35" aria-hidden="true">|</span>
                  <span className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap ${runtimeFooterStatus.cls}`}>
                    {renderStatusIcon(runtimeFooterStatus.icon)}
                    {runtimeFooterStatus.label}
                  </span>
                </div>
              </div>
            </footer>
          </div>
        </div>
      </div>
    </div>
  );
}
