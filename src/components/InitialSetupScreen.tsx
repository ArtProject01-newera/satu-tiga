import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  FileText,
  HardDrive,
  Home,
  Info,
  Layers,
  Loader2,
  Maximize2,
  MemoryStick,
  Minimize2,
  RefreshCw,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wrench,
  X,
  XCircle,
} from 'lucide-react';
const duskRibbonBackdrop = '/src/assets/images/nexora_wallpaper_dusk_1798134628179.jpg';
import { NexoraLogo } from './NexoraLogo';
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
  categorizeSetupError,
  estimateLowMemoryInstallPlan,
  evaluateArchitectureBreakdown,
  formatDownloadSpeed,
  getSetupStagesForAbi,
  mapNativeStateToFirstLaunchStatus,
  saveFirstLaunchMemory,
  type FirstLaunchMemory,
  type FirstLaunchStatus,
  type SetupErrorInfo,
  type SetupStageItem,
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

const STATUS_BADGE: Record<FirstLaunchStatus, { label: string; cls: string; icon: 'ok' | 'warn' | 'err' | 'busy' }> = {
  NOT_INSTALLED: {
    label: 'Belum Terpasang',
    cls: 'bg-sky-500/18 text-sky-100 border-sky-300/35',
    icon: 'ok',
  },
  DEVICE_SUPPORTED: {
    label: 'DEVICE_SUPPORTED',
    cls: 'bg-emerald-500/20 text-emerald-100 border-emerald-300/45',
    icon: 'ok',
  },
  DEVICE_UNSUPPORTED: {
    label: 'DEVICE_UNSUPPORTED',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-300/45',
    icon: 'err',
  },
  RUNTIME_MISSING: {
    label: 'RUNTIME_MISSING',
    cls: 'bg-amber-500/22 text-amber-100 border-amber-300/45',
    icon: 'warn',
  },
  DOWNLOADING: {
    label: 'DOWNLOADING',
    cls: 'bg-sky-500/25 text-sky-100 border-sky-300/45',
    icon: 'busy',
  },
  DOWNLOAD_FAILED: {
    label: 'DOWNLOAD_FAILED',
    cls: 'bg-rose-500/24 text-rose-100 border-rose-300/45',
    icon: 'err',
  },
  INSTALLING: {
    label: 'INSTALLING',
    cls: 'bg-indigo-500/25 text-indigo-100 border-indigo-300/45',
    icon: 'busy',
  },
  INSTALLATION_FAILED: {
    label: 'INSTALLATION_FAILED',
    cls: 'bg-rose-500/24 text-rose-100 border-rose-300/45',
    icon: 'err',
  },
  VERIFYING: {
    label: 'VERIFYING',
    cls: 'bg-violet-500/25 text-violet-100 border-violet-300/45',
    icon: 'busy',
  },
  CHECKSUM_FAILED: {
    label: 'CHECKSUM_FAILED',
    cls: 'bg-rose-500/24 text-rose-100 border-rose-300/45',
    icon: 'err',
  },
  INSTALLED: {
    label: 'INSTALLED',
    cls: 'bg-emerald-500/24 text-emerald-100 border-emerald-300/45',
    icon: 'ok',
  },
  FAILED: {
    label: 'FAILED',
    cls: 'bg-rose-500/22 text-rose-100 border-rose-300/45',
    icon: 'err',
  },
};

function WindowsPaneGlyph({ className = 'w-12 h-12' }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className={className}>
      <defs>
        <linearGradient id="nexoraWinPaneA" x1="4" y1="6" x2="44" y2="42" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="55%" stopColor="#2563eb" />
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

  const memoryRef = useRef(memory);
  memoryRef.current = memory;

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
          getSetupStagesForAbi(
            snap.detectedAbis?.includes('arm64-v8a') ? 'arm64-v8a' : 'armeabi-v7a'
          ).map((s) => ({ ...s, status: 'completed', detail: 'Terverifikasi' }))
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
        const categorized = categorizeSetupError(snap.message || 'Komponen runtime belum lengkap.');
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
              ? 'Build runtime 32-bit ARMv7 (Wine 32-bit / Box86 opsional, ELF32 EM_ARM=40) belum tersedia di rilis GitHub. Box64 & Wine ARM64 tidak pernah digunakan sebagai fallback.'
              : 'Pastikan workflow build-runtime.yml sudah menerbitkan rilis GitHub (non-draft) beserta asset runtime-arm64.json / manifest.json, dan pastikan repositori bersifat Public.'
            : res.errorCode === 'INVALID_MANIFEST'
              ? 'Periksa tab Logs untuk melihat detail error parsing JSON dan validasi arsitektur.'
              : res.errorCode === 'NETWORK_ERROR'
                ? 'Periksa koneksi internet Anda. Jika menguji lewat browser, pastikan GitHub Releases tidak terblokir CORS/firewall lalu tekan Repair untuk mencoba ulang.'
                : `Periksa URL HTTPS ${manifestLabel} atau tekan Repair untuk mencoba ulang.`;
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
    appendLog(
      'INFO',
      `${manifestLabel} valid${tagLabel}${httpLabel}: ${res.manifest.components.length} komponen siap unduh (${res.manifest.components.map((c) => c.id).join(', ')}).`
    );

    const wine = res.manifest.components.find((c) =>
      isArmv7 ? c.id === 'wine-arm32' : c.id === 'wine-arm64'
    );
    const boxTranslator = res.manifest.components.find((c) =>
      isArmv7 ? c.id === 'box86-dynarec' : c.id === 'box64-dynarec'
    );
    const mesa = res.manifest.components.find((c) =>
      isArmv7 ? c.id === 'mesa-fallback-armv7' : c.id === 'mesa-turnip-adreno'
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

  const handleDownloadAndInstall = async (mode: 'install' | 'repair' | 'update' = 'install') => {
    setErrorInfo(null);
    setDownloadSpeedBps(0);
    if (mode === 'repair') {
      setFailedIds([]);
      setManifestVerifiedIds([]);
      setLocalProgressPercent(0);
    }
    setStages(getSetupStagesForAbi(activeAbi));
    setBusy(true);
    appendLog(
      'INFO',
      mode === 'repair'
        ? `Memulai pemeriksaan & perbaikan runtime (${activeAbi})...`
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
      const deviceOk = report.isAndroid
        ? (report.androidVersion ?? 0) >= 10 && report.isArm64
        : report.isArm64;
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

      // Step 3: Stream-download every archive in manifest and verify real SHA-256.
      const totalManifestBytes = manifest.components.reduce((acc, c) => acc + c.fileSizeBytes, 0);
      let completedBytes = 0;
      const newFailed: string[] = [];
      const newVerified: string[] = [];

      const isWineId = (id: string) => (isArmv7 ? id === 'wine-arm32' : id === 'wine-arm64');
      const isBoxId = (id: string) => (isArmv7 ? id === 'box86-dynarec' : id === 'box64-dynarec');

      for (const comp of manifest.components) {
        appendLog(
          'INFO',
          `[Download] ${comp.id} (${comp.version}, ${formatBytes(comp.fileSizeBytes)}) -> GET ${comp.downloadUrl} (SHA-256: ${comp.sha256.slice(0, 12)}…)`
        );
        setLocalActiveLabel(`Mengunduh ${comp.name} (${comp.version})…`);
        if (isWineId(comp.id)) setStage(2, 'running', `Mengunduh ${comp.fileName}…`);
        if (isBoxId(comp.id)) setStage(3, 'running', `Mengunduh ${comp.fileName}…`);

        const result = await downloadAndVerifyArchiveWeb(comp, (prog) => {
          const aggregate = completedBytes + prog.downloadedBytes;
          const pct = totalManifestBytes > 0
            ? Math.min(99, Math.round((aggregate / totalManifestBytes) * 100))
            : 0;
          setLocalProgressPercent(pct);
          setDownloadSpeedBps(prog.speedBytesPerSec);
          setLocalActiveLabel(
            prog.phase === 'verifying'
              ? `Memverifikasi SHA-256: ${comp.fileName}`
              : `Mengunduh ${comp.name}: ${formatBytes(prog.downloadedBytes)} / ${formatBytes(prog.totalBytes)}`
          );
        });

        if (!result.ok) {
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
            status: result.errorCode === 'CHECKSUM_FAILED' ? 'CHECKSUM_FAILED' : 'DOWNLOAD_FAILED',
            setupCompleted: false,
            lastError: categorized,
          });
          setLocalActiveLabel(null);
          return;
        }

        completedBytes += comp.fileSizeBytes;
        newVerified.push(comp.id);
        setManifestVerifiedIds([...newVerified]);
        if (isWineId(comp.id)) setStage(2, 'completed', `Terunduh & SHA-256 valid (${formatBytes(result.downloadedBytes)})`);
        if (isBoxId(comp.id)) setStage(3, 'completed', `Terunduh & SHA-256 valid (${formatBytes(result.downloadedBytes)})`);
        appendLog('INFO', `SHA-256 terverifikasi untuk ${comp.fileName} (${formatBytes(result.downloadedBytes)}).`);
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
  const statusMeta = STATUS_BADGE[effectiveStatus];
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

  const deviceCards = [
    {
      label: 'Android Versi',
      icon: Smartphone,
      tint: 'bg-sky-500/18 text-sky-300 border-sky-400/28',
      value:
        archBreakdown.source === 'android_native_jni'
          ? `API ${archBreakdown.sdkInt}`
          : preflight?.isAndroid
            ? `Android ${preflight.androidVersion ?? '?'}`
            : 'Web Preview',
    },
    {
      label: 'CPU & ABI Native',
      icon: Cpu,
      tint: 'bg-indigo-500/20 text-indigo-200 border-indigo-400/30',
      value:
        archBreakdown.supportedAbis.length > 0
          ? archBreakdown.supportedAbis.join(', ')
          : archBreakdown.primaryAbi,
    },
    {
      label: 'RAM Tersedia',
      icon: MemoryStick,
      tint: 'bg-cyan-500/18 text-cyan-200 border-cyan-400/28',
      value: deviceReport?.totalRamBytes
        ? formatBytes(deviceReport.totalRamBytes)
        : preflight?.memoryGb
          ? `~${preflight.memoryGb.toFixed(1)} GB`
          : 'Host-managed',
    },
    {
      label: 'Arsitektur (CPU/OS/App)',
      icon: ShieldCheck,
      tint: 'bg-violet-500/20 text-violet-200 border-violet-400/30',
      value:
        archBreakdown.source === 'android_native_jni'
          ? `CPU ${archBreakdown.cpuIs64Bit ? '64' : '32'} · OS ${archBreakdown.osIs64Bit ? '64' : '32'} · App ${archBreakdown.appProcessIs64Bit ? '64' : '32'}`
          : archBreakdown.cpuIs64Bit === true
            ? 'Hint 64-bit (perlu JNI)'
            : archBreakdown.cpuIs64Bit === false
              ? 'Hint 32-bit (perlu JNI)'
              : 'Perlu JNI',
    },
    {
      label: 'Storage Kosong',
      icon: HardDrive,
      tint: 'bg-blue-500/18 text-sky-200 border-blue-400/28',
      value: deviceReport?.availableStorageBytes
        ? formatBytes(deviceReport.availableStorageBytes)
        : preflight?.storage.supported
          ? `~${formatBytes(Math.max(0, preflight.storage.quotaBytes - preflight.storage.usageBytes))}`
          : 'Host-managed',
    },
    {
      label: 'Backend Grafis',
      icon: Layers,
      tint: 'bg-purple-500/20 text-purple-200 border-purple-400/30',
      value: selectedGraphicsLabel,
    },
  ];

  const leftStages = stages.slice(0, 4);
  const rightStages = stages.slice(4, 8);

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

  const renderStageRow = (stage: SetupStageItem, showConnector: boolean) => {
    const isHighlighted =
      stage.status === 'running' ||
      (stage.id === 1 && stage.status === 'completed' && effectiveStatus !== 'INSTALLED');
    return (
      <div key={stage.id} className="relative flex gap-2.5">
        <div
          className={`relative w-full rounded-xl px-3 py-2.5 transition-colors flex items-start gap-2.5 min-w-0 ${
            isHighlighted
              ? 'bg-gradient-to-r from-indigo-500/32 via-violet-500/24 to-blue-500/18 border border-violet-400/55 shadow-[0_6px_18px_rgba(99,102,241,0.22)]'
              : 'border border-transparent hover:bg-white/[0.04]'
          }`}
        >
          <div className="relative flex flex-col items-center shrink-0 mt-0.5">
            {stage.status === 'completed' && (
              <span className="w-5 h-5 rounded-full bg-emerald-400 text-slate-950 flex items-center justify-center">
                <Check className="w-3.5 h-3.5 stroke-[2.75]" />
              </span>
            )}
            {stage.status === 'running' && (
              <span className="w-5 h-5 rounded-full bg-sky-500/25 border border-sky-300/60 flex items-center justify-center">
                <Loader2 className="w-3.5 h-3.5 text-sky-200 animate-spin" />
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
            {showConnector && (
              <span
                aria-hidden="true"
                className="w-px h-5 bg-indigo-300/22 mt-1 hidden sm:block"
              />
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
      </div>
    );
  };

  return (
    <div
      className={`fixed inset-0 z-[9990] flex items-center justify-center overflow-hidden bg-[#030716] ${
        maximized ? 'p-0' : 'p-0 sm:p-4 lg:p-6'
      }`}
    >
      {/* Ambient Backdrop */}
      <img
        src={wallpaperSrc || duskRibbonBackdrop}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="fixed inset-0 w-full h-full object-cover opacity-30 scale-105 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(60% 48% at 15% 8%, rgba(56,189,248,0.22), transparent 65%), radial-gradient(52% 45% at 88% 12%, rgba(168,85,247,0.24), transparent 62%), linear-gradient(155deg, rgba(3,7,22,0.88) 0%, rgba(5,10,30,0.92) 60%, rgba(8,8,28,0.95) 100%)',
        }}
      />

      {/* Outer Neon Border Frame */}
      <div
        className={`relative w-full nexora-setup-frame flex flex-col overflow-hidden ${
          maximized
            ? 'h-full max-w-none rounded-none p-0'
            : 'h-full sm:h-[min(820px,94dvh)] sm:max-w-[1280px] rounded-none sm:rounded-[24px] p-0 sm:p-[1.5px]'
        }`}
      >
        {/* Main Dark Navy Glass Shell */}
        <div
          className={`nexora-setup-surface w-full h-full flex flex-col overflow-hidden text-white ${
            maximized ? 'rounded-none' : 'rounded-none sm:rounded-[22.5px]'
          }`}
        >
          {/* Top Window Title Bar */}
          <header className="relative flex items-center justify-between gap-4 px-4 sm:px-5 h-14 sm:h-16 border-b border-indigo-300/15 bg-[#060d28]/70 shrink-0">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gradient-to-br from-sky-400 via-blue-600 to-violet-600 border border-sky-200/35 shadow-[0_6px_18px_rgba(59,130,246,0.45)] flex items-center justify-center shrink-0">
                <NexoraLogo size="sm" className="drop-shadow-none" />
              </div>
              <div className="min-w-0 leading-tight">
                <div className="text-base sm:text-lg font-bold tracking-tight text-white whitespace-nowrap truncate">
                  NEXORA
                </div>
                <div className="text-[11px] text-sky-200/75 whitespace-nowrap truncate">
                  Windows Environment
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setMaximized((prev) => !prev)}
                aria-label={maximized ? 'Pulihkan ukuran jendela' : 'Perbesar jendela'}
                title={maximized ? 'Restore' : 'Maximize'}
                className="w-9 h-9 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                {maximized ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              {!isNativeAndroid ? (
                <button
                  type="button"
                  onClick={onPreviewDesktopWithoutEngine}
                  aria-label="Buka pratinjau desktop tanpa Windows Engine"
                  title="Tutup ke Pratinjau Desktop"
                  className="w-9 h-9 rounded-lg hover:bg-rose-500/25 text-slate-300 hover:text-rose-100 inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveNav('about')}
                  aria-label="Informasi NEXORA"
                  title="Tentang"
                  className="w-9 h-9 rounded-lg hover:bg-white/10 text-slate-300 hover:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Info className="w-4 h-4" />
                </button>
              )}
            </div>
          </header>

          {/* Compact Mobile / Portrait Nav Strip */}
          <nav
            aria-label="Navigasi Setup"
            className="flex lg:hidden items-center gap-1.5 px-3 py-2 border-b border-indigo-300/15 bg-[#070f2b]/75 overflow-x-auto nexora-scrollbar shrink-0"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = activeNav === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveNav(item.id)}
                  className={`min-h-[38px] px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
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

          {/* Main Workspace: Sidebar + Content Viewport */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {/* Desktop / Landscape Sidebar Navigation */}
            <aside className="hidden lg:flex w-[216px] xl:w-[228px] shrink-0 flex-col justify-between p-3.5 border-r nexora-setup-sidebar overflow-y-auto nexora-scrollbar">
              <nav aria-label="Menu Setup" className="space-y-1.5">
                {SIDEBAR_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeNav === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveNav(item.id)}
                      className={`w-full h-11 px-3.5 rounded-xl text-[13.5px] font-medium flex items-center gap-3 whitespace-nowrap transition-colors cursor-pointer ${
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

              {/* Bottom Brand Feature Card */}
              <div className="mt-4 relative rounded-2xl border border-indigo-300/20 bg-gradient-to-b from-[#0d1842]/80 to-[#090f2e]/95 overflow-hidden pt-5 pb-4 px-3 text-center">
                <div className="relative z-10 flex flex-col items-center gap-1.5">
                  <WindowsPaneGlyph className="w-8 h-8" />
                  <div className="text-sm font-bold tracking-wide text-white mt-0.5">NEXORA</div>
                  <div className="text-[11px] text-sky-200/80 leading-snug">
                    Windows Environment
                  </div>
                  <div className="text-[10.5px] font-mono text-indigo-200/75 pt-0.5">
                    Android 10+ · {archShortLabel}
                  </div>
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-14 opacity-80"
                  style={{
                    background:
                      'radial-gradient(90% 110% at 30% 110%, rgba(56,189,248,0.45), transparent 65%), radial-gradient(85% 100% at 78% 110%, rgba(168,85,247,0.52), transparent 62%)',
                  }}
                />
              </div>
            </aside>

            {/* Right Column: Scrollable Main Area + Fixed Action Bar */}
            <div className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden">
              <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden p-3.5 sm:p-5 space-y-3.5 sm:space-y-4 nexora-scrollbar">
                {activeNav === 'home' && (
                  <>
                    {/* Signature Hero Banner */}
                    <section className="relative rounded-2xl border border-sky-300/28 overflow-hidden bg-gradient-to-r from-[#091844] via-[#0e2260] to-[#1a185c] shadow-[0_16px_38px_rgba(2,6,23,0.45)]">
                      <img
                        src={duskRibbonBackdrop}
                        alt=""
                        aria-hidden="true"
                        referrerPolicy="no-referrer"
                        className="absolute inset-y-0 right-0 w-full sm:w-[66%] h-full object-cover object-center opacity-55 mix-blend-screen pointer-events-none select-none"
                      />
                      <div
                        aria-hidden="true"
                        className="absolute inset-0 pointer-events-none"
                        style={{
                          background:
                            'linear-gradient(95deg, rgba(8,20,58,0.96) 0%, rgba(10,25,74,0.86) 44%, rgba(18,32,96,0.38) 78%, rgba(42,24,104,0.48) 100%)',
                        }}
                      />
                      <div className="relative z-10 px-5 sm:px-7 py-5 sm:py-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-5">
                        <div className="shrink-0 drop-shadow-[0_0_24px_rgba(56,189,248,0.42)]">
                          <WindowsPaneGlyph className="w-12 h-12 sm:w-16 sm:h-16" />
                        </div>
                        <div className="min-w-0 space-y-2">
                          <h1 className="text-xl sm:text-2xl xl:text-[28px] font-bold tracking-tight text-white leading-tight text-balance">
                            NEXORA INITIAL SETUP
                          </h1>
                          <p className="text-xs sm:text-sm text-sky-100/85 max-w-xl leading-relaxed">
                            Prepare your device for the NEXORA Windows Environment.
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-0.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold font-mono whitespace-nowrap ${statusMeta.cls}`}
                            >
                              {renderStatusIcon(statusMeta.icon)}
                              {statusMeta.label}
                            </span>
                            {archBreakdown.source === 'android_native_jni' && (
                              <span
                                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold font-mono whitespace-nowrap ${
                                  archBreakdown.deviceStatus === 'DEVICE_SUPPORTED'
                                    ? 'bg-emerald-500/18 text-emerald-100 border-emerald-300/40'
                                    : 'bg-rose-500/20 text-rose-100 border-rose-300/40'
                                }`}
                              >
                                {archBreakdown.deviceStatus}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </section>

                    {/* Dual Architecture & Automatic Runtime Selection */}
                    <section className="nexora-setup-panel rounded-2xl p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Cpu className="w-4 h-4 text-sky-300 shrink-0" />
                          <h2 className="text-[13px] font-bold tracking-wide text-white">
                            Automatic Runtime Selection &amp; Compatibility
                          </h2>
                        </div>
                        <span className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/35 bg-sky-500/15 px-2.5 py-0.5 text-[10.5px] font-mono font-semibold text-sky-100">
                          AUTO → {activeAbi}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div
                          className={`rounded-xl border p-3 space-y-1 ${
                            !isArmv7
                              ? 'border-emerald-400/45 bg-emerald-500/12'
                              : 'border-white/10 bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">ARM64 Installation</span>
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                                archBreakdown.supportsArm64Runtime
                                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                  : 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                              }`}
                            >
                              {!isArmv7 ? 'SELECTED' : archBreakdown.supportsArm64Runtime ? 'COMPATIBLE' : 'NOT ACTIVE'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300/85">
                            ABI <code className="font-mono">arm64-v8a</code> · Wine ARM64 + Box64 · ELF64 AArch64 · Manifest <code className="font-mono">runtime-arm64.json</code>
                          </div>
                        </div>
                        <div
                          className={`rounded-xl border p-3 space-y-1 ${
                            isArmv7
                              ? 'border-emerald-400/45 bg-emerald-500/12'
                              : 'border-white/10 bg-white/[0.03]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">ARMv7 Installation</span>
                            <span
                              className={`text-[10px] font-mono font-bold px-2 py-0.5 rounded-md border ${
                                isArmv7
                                  ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                  : archBreakdown.supportsArmv7Runtime
                                    ? 'border-sky-400/40 bg-sky-500/15 text-sky-200'
                                    : 'border-slate-500/40 bg-slate-500/15 text-slate-300'
                              }`}
                            >
                              {isArmv7 ? 'SELECTED' : archBreakdown.supportsArmv7Runtime ? 'SUPPORTED' : 'NOT PRESENT'}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-300/85">
                            ABI <code className="font-mono">armeabi-v7a</code> · Wine 32-bit (Win32) + Box86 · ELF32 ARM · Manifest <code className="font-mono">runtime-armv7.json</code>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1.5 border-t border-indigo-300/15 text-sky-100/85">
                        <span>{memoryPlan.summary}</span>
                        <span className="font-mono text-[10.5px] text-sky-200">
                          Min Storage: {formatBytes(memoryPlan.minRequiredStorageBytes)} · Buffer: {formatBytes(memoryPlan.ioBufferBytes)}
                        </span>
                      </div>
                    </section>

                    {/* Full-Width Real Progress Indicator */}
                    <section className="nexora-setup-panel rounded-2xl px-4 py-3 space-y-2">
                      <div className="flex items-center justify-between gap-3 text-xs font-medium tabular-nums">
                        <span className="text-sky-100/90 min-w-0 truncate">
                          {localActiveLabel
                            ? localActiveLabel
                            : busy && snapshot?.activeComponentId
                              ? `${snapshot.activeComponentId} — ${snapshot.activePhase || 'Memproses...'}`
                              : snapshot?.totalBytes
                                ? `${formatBytes(snapshot.downloadedBytes)} / ${formatBytes(snapshot.totalBytes)}`
                                : remoteManifest
                                  ? `${remoteManifest.components.length} komponen siap unduh${remoteManifest.releaseTag ? ` (${remoteManifest.releaseTag})` : ''}`
                                  : `${snapshot?.verifiedComponentIds?.length ?? 0} komponen inti terverifikasi`}
                        </span>
                        <div className="flex items-center gap-3 shrink-0 font-mono">
                          {busy && downloadSpeedBps > 0 && (
                            <span className="text-sky-300">{formatDownloadSpeed(downloadSpeedBps)}</span>
                          )}
                          <span className="text-white font-semibold">{progressPercent}%</span>
                        </div>
                      </div>
                      <div className="h-2.5 rounded-full bg-white/[0.1] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-300 ${progressFillClass}`}
                          style={{ width: `${progressPercent}%` }}
                        />
                      </div>
                    </section>

                    {/* Two-Column Core Dashboard Grid */}
                    <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
                      {/* Left: Automatic Device Detection */}
                      <section className="xl:col-span-5 nexora-setup-panel rounded-2xl p-4 flex flex-col gap-3 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-500/30 to-violet-500/30 border border-indigo-300/35 flex items-center justify-center shrink-0">
                              <Shield className="w-4 h-4 text-sky-200" />
                            </span>
                            <h2 className="text-[13px] font-bold tracking-wide text-white truncate">
                              Deteksi Perangkat Otomatis
                            </h2>
                          </div>
                          <span className="text-[10.5px] font-mono text-sky-200/75 whitespace-nowrap shrink-0">
                            {archBreakdown.source === 'android_native_jni' ? 'Android JNI' : 'Browser Hint'}
                          </span>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5 flex-1 content-start">
                          {deviceCards.map((item) => {
                            const Icon = item.icon;
                            return (
                              <div
                                key={item.label}
                                className="nexora-setup-tile rounded-xl p-3 flex items-start gap-2.5 min-w-0"
                              >
                                <span
                                  className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${item.tint}`}
                                >
                                  <Icon className="w-4 h-4" />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="text-[10.5px] text-slate-300/80 leading-tight">
                                    {item.label}
                                  </div>
                                  <div className="text-[12px] font-semibold text-white leading-snug mt-0.5 break-words tabular-nums">
                                    {item.value}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="pt-2 border-t border-indigo-300/15 flex items-start justify-between gap-2 text-[11px] text-sky-100/80">
                          <span className="leading-snug min-w-0">{archBreakdown.reason}</span>
                          <button
                            type="button"
                            onClick={() => void refreshHostDetection()}
                            disabled={detecting}
                            className="text-sky-300 hover:text-white font-medium whitespace-nowrap shrink-0 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          >
                            <RefreshCw className={`w-3 h-3 ${detecting ? 'animate-spin' : ''}`} />
                            Pindai
                          </button>
                        </div>
                      </section>

                      {/* Right: Structured Two-Column 8-Step Installation Tracker */}
                      <section className="xl:col-span-7 nexora-setup-panel rounded-2xl p-4 flex flex-col gap-3 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-violet-500/30 to-indigo-500/30 border border-violet-300/35 flex items-center justify-center shrink-0">
                              <Settings className="w-4 h-4 text-violet-200" />
                            </span>
                            <h2 className="text-[13px] font-bold tracking-wide text-white truncate">
                              Tahapan Instalasi (8 Langkah)
                            </h2>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveNav('components')}
                            className="text-[11px] font-medium text-sky-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
                          >
                            Lihat Komponen →
                          </button>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-1 flex-1 content-start">
                          <div className="space-y-1">
                            {leftStages.map((stage, i) =>
                              renderStageRow(stage, i < leftStages.length - 1)
                            )}
                          </div>
                          <div className="space-y-1">
                            {rightStages.map((stage, i) =>
                              renderStageRow(stage, i < rightStages.length - 1)
                            )}
                          </div>
                        </div>
                      </section>
                    </div>

                    {/* Honest Error / Compatibility Warning Box */}
                    {(errorInfo || archBreakdown.warnings.length > 0) && (
                      <section className="rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3.5 space-y-1.5 text-xs text-amber-50">
                        {errorInfo ? (
                          <>
                            <div className="flex flex-wrap items-center justify-between gap-2 font-semibold">
                              <span className="inline-flex items-center gap-2">
                                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                                {errorInfo.title}
                              </span>
                              <span className="font-mono text-[10.5px] text-amber-200/90">
                                {errorInfo.code}
                              </span>
                            </div>
                            <p className="text-[11.5px] text-amber-100/90 leading-relaxed">
                              {errorInfo.message}
                            </p>
                            <p className="text-[11px] text-amber-200/90 pt-1.5 border-t border-amber-300/20">
                              <strong>Solusi:</strong> {errorInfo.solution}
                            </p>
                          </>
                        ) : (
                          <div className="flex items-start gap-2 text-[11.5px] text-amber-100/90">
                            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                            <span>{archBreakdown.warnings[0]}</span>
                          </div>
                        )}
                      </section>
                    )}
                  </>
                )}

                {activeNav === 'setup' && (
                  <div className="space-y-4">
                    <section className="nexora-setup-panel rounded-2xl p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-bold text-white">Alur Instalasi Terstruktur</h2>
                          <p className="text-xs text-slate-300/80 mt-0.5">
                            Seluruh tahap berjalan jujur dan berhenti otomatis bila artefak resmi atau verifikasi SHA-256 belum tersedia.
                          </p>
                        </div>
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-semibold font-mono ${statusMeta.cls}`}
                        >
                          {renderStatusIcon(statusMeta.icon)}
                          {statusMeta.label}
                        </span>
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                        {stages.map((stage) => renderStageRow(stage, false))}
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
                  <div className="space-y-4">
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
                          {componentRows.filter((c) => c.installStatus === 'Terpasang').length}/{componentRows.length} terpasang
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
                                  (comp.installStatus === 'Gagal' ||
                                    failedIds.includes(comp.id) ||
                                    snapshot?.missingRequired?.includes(comp.id)) &&
                                  !snapshot?.verifiedComponentIds?.includes(comp.id) &&
                                  typeof window !== 'undefined' &&
                                  typeof window.NexoraAndroidBridge?.downloadComponentRuntime === 'function' && (
                                    <button
                                      type="button"
                                      disabled={busy}
                                      onClick={() => {
                                        setErrorInfo(null);
                                        setBusy(true);
                                        appendLog('INFO', `Memperbaiki hanya komponen '${comp.id}' (komponen sehat dipertahankan)...`);
                                        const ok = window.NexoraAndroidBridge?.downloadComponentRuntime?.(comp.id);
                                        if (!ok) {
                                          setBusy(false);
                                          appendLog('ERROR', `Gagal menjadwalkan perbaikan komponen '${comp.id}'.`);
                                        }
                                      }}
                                      className="px-2.5 py-0.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/35 border border-amber-300/40 text-amber-100 text-[10.5px] font-semibold cursor-pointer disabled:opacity-50"
                                    >
                                      Repair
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
                        <p>Tekan Download &amp; Install, Repair, atau Check Updates untuk mulai mencatat.</p>
                      </div>
                    ) : (
                      <div className="max-h-[420px] overflow-y-auto nexora-scrollbar divide-y divide-white/[0.06] font-mono text-[11px] bg-[#04091c]/70">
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
                )}

                {activeNav === 'settings' && (
                  <div className="space-y-4">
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
                          ['Build.SUPPORTED_ABIS', archBreakdown.supportedAbis.join(', ') || '-'],
                          ['SUPPORTED_64_BIT_ABIS', archBreakdown.supported64BitAbis.join(', ') || '-'],
                          ['SUPPORTED_32_BIT_ABIS', archBreakdown.supported32BitAbis.join(', ') || '-'],
                          ['CPU_ABI / CPU_ABI2', `${archBreakdown.legacyCpuAbi || '-'} / ${archBreakdown.legacyCpuAbi2 || '-'}`],
                          ['CPU 64-bit', archBreakdown.cpuIs64Bit === null ? 'Perlu JNI' : archBreakdown.cpuIs64Bit ? 'Ya (64-bit)' : 'Tidak (32-bit)'],
                          ['OS 64-bit', archBreakdown.osIs64Bit === null ? 'Perlu JNI' : archBreakdown.osIs64Bit ? 'Ya (64-bit)' : '32-bit OS'],
                          ['Process.is64Bit()', archBreakdown.appProcessIs64Bit === null ? 'Perlu JNI' : archBreakdown.appProcessIs64Bit ? 'Ya (64-bit APK)' : '32-bit APK'],
                          ['GPU Host', deviceReport?.gpuRenderer || autoGpu.vendorDetected],
                          ['Vulkan / GLES', deviceReport ? (deviceReport.vulkanVersionRaw > 0 ? `Vulkan raw=${deviceReport.vulkanVersionRaw}` : deviceReport.glesVersion || 'GLES Fallback') : gpu.apiDetected],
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
                  <section className="nexora-setup-panel rounded-2xl p-5 space-y-4 text-xs text-slate-200/90">
                    <div className="flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-400 via-blue-600 to-violet-600 flex items-center justify-center shrink-0">
                        <NexoraLogo size="md" className="drop-shadow-none" />
                      </div>
                      <div>
                        <h2 className="text-base font-bold text-white">NEXORA Windows Environment</h2>
                        <p className="text-slate-300/80">Target Aktif: Android 10+ (API 29) · {activeAbi} · Non-Root</p>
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
                )}
              </div>

              {/* Persistent Bottom Primary Action Bar */}
              <footer className="px-3.5 sm:px-5 py-3 border-t border-indigo-300/15 bg-[#060d28]/88 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadAndInstall('install')}
                    className="nexora-setup-cta flex-1 sm:flex-none min-h-[44px] px-5 sm:px-7 rounded-xl text-white text-xs sm:text-sm font-bold tracking-wide inline-flex items-center justify-center gap-2 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    {busy ? (
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                    ) : (
                      <Download className="w-4 h-4 shrink-0" />
                    )}
                    {busy ? 'MEMASANG...' : 'DOWNLOAD & INSTALL'}
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadAndInstall('repair')}
                    className="nexora-setup-secondary min-h-[44px] px-4 rounded-xl text-white text-xs sm:text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    Repair
                  </button>

                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDownloadAndInstall('update')}
                    className="nexora-setup-secondary min-h-[44px] px-4 rounded-xl text-white text-xs sm:text-[13px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    Check Updates
                  </button>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto text-[11px] text-sky-200/75">
                  {!isNativeAndroid && (
                    <button
                      type="button"
                      onClick={onPreviewDesktopWithoutEngine}
                      className="font-medium text-sky-200 hover:text-white underline-offset-4 hover:underline whitespace-nowrap cursor-pointer"
                    >
                      Buka Pratinjau Desktop
                    </button>
                  )}
                  <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] whitespace-nowrap">
                    <Info className="w-3.5 h-3.5 text-sky-300/80 shrink-0" />
                    NEXORA · Android 10+ {archShortLabel}
                  </span>
                </div>
              </footer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
