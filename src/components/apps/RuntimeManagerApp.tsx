import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Box,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Home,
  Layers,
  Loader2,
  MemoryStick,
  Monitor,
  Play,
  RefreshCw,
  Scale,
  Settings,
  Shield,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { SettingsSectionId } from '../../data/types';
import { formatBytes, isValidSha256Hex } from '../../utils/cryptoAndApk';
import { probeBrowserGpu } from '../../utils/gpuProbe';
import {
  BUILT_IN_ENGINE_COMPONENTS,
  ZERO_CONFIG_PIPELINE_STEPS,
  evaluateBuiltInCatalogReadiness,
  selectAutoGraphicsBackend,
} from '../../utils/builtInRuntimeCatalog';
import {
  detectActualRuntimeArchitecture,
  formatArchDebugLogs,
  getComponentAliases,
  getEmbeddedManifestForAbi,
  loadRuntimeManifestForAbi,
  toBuiltInEngineComponents,
  validateComponentBeforeInstall,
  type DynamicRuntimeManifest,
} from '../../utils/dynamicRuntimeManifest';
import {
  loadPersistedRuntimeStatus,
  runHostPreflight,
  savePersistedRuntimeStatus,
  type HostPreflightReport,
  type InstallerStep,
  type PersistedRuntimeStatus,
  type RuntimeInstallState,
} from '../../utils/runtimeInstallerEngine';
import {
  AndroidRuntimeAuditPanel,
  ArchitectureMatrixCard,
  BuiltInComponentsPanel,
  LicensesAndAttributionPanel,
} from './runtime/BuiltInPanels';
import { ArtDeskAssistantPanel } from './runtime/ArtDeskAssistantPanel';
import { WindowsExeLauncherTab } from './runtime/InstallerPanels';
import {
  runBrowserComponentTests,
  type ComponentTestStatus,
  type RuntimeSelfTestSuite,
} from '../../utils/runtimeSelfTest';
import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from '../../utils/applicationLaunchManager';
import { evaluateArchitectureBreakdown } from '../../utils/firstLaunchSetup';
import {
  detectDeviceCapabilities,
  evaluateDualArchitecture,
  resolveHonestUiDualArchStatus,
  type RuntimeSelectionMode,
  type RuntimeTargetAbi,
} from '../../utils/dualArchitectureEngine';
import {
  RUNTIME_MANIFEST_CONFIG,
  fetchGitHubReleaseManifest,
  loadSavedManifestUrl,
  saveManifestUrl,
  type ManifestFetchResult,
} from '../../utils/githubReleaseManifest';

type RuntimeCenterTab = 'center' | 'components' | 'exe' | 'licenses';

interface RuntimeManagerAppProps {
  onOpenSourceFile?: (path: string) => void;
  onOpenSettings?: (section?: SettingsSectionId) => void;
}

const RUNTIME_SOURCE_SHORTCUTS = [
  { label: 'runtime/builtin/build.gradle.kts', path: 'runtime/builtin/build.gradle.kts' },
  { label: 'BuiltInRuntimeRepository.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt' },
  { label: 'RuntimeCatalog.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCatalog.kt' },
  { label: 'RuntimeBootstrapper.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt' },
  { label: 'RuntimePackageManager.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt' },
  { label: 'RuntimeIntegrityManager.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeIntegrityManager.kt' },
  { label: 'RuntimeCompatibilityManager.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCompatibilityManager.kt' },
  { label: 'RuntimeHealthChecker.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeHealthChecker.kt' },
  { label: 'RuntimeComponentTester.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeComponentTester.kt' },
  { label: 'WindowsExeLauncher.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsExeLauncher.kt' },
  { label: 'NativeEngineProbe.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/NativeEngineProbe.kt' },
  { label: 'NativeRuntimeProbe.kt', path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/NativeRuntimeProbe.kt' },
  { label: 'DeviceDetector.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/DeviceDetector.kt' },
  { label: 'ArchitectureManager.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/ArchitectureManager.kt' },
  { label: 'RuntimeManager.kt', path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeManager.kt' },
  { label: 'DualArchitectureEngineTest.kt', path: 'runtime/builtin/src/test/java/com/nexora/runtime/builtin/DualArchitectureEngineTest.kt' },
  { label: 'DUAL_ARCH_ENGINE.md', path: 'docs/DUAL_ARCH_ENGINE.md' },
  { label: 'THIRD_PARTY_NOTICES.md', path: 'THIRD_PARTY_NOTICES.md' },
  { label: 'nexora-runtime-build.yml', path: '.github/workflows/nexora-runtime-build.yml' },
];

const STATE_STYLE: Record<RuntimeInstallState, string> = {
  'NOT INSTALLED': 'text-slate-100 bg-white/12 border-white/25',
  DEVICE_SUPPORTED: 'text-emerald-100 bg-emerald-500/25 border-emerald-300/45',
  DEVICE_UNSUPPORTED: 'text-rose-100 bg-rose-500/30 border-rose-300/55',
  RUNTIME_MISSING: 'text-amber-100 bg-amber-500/25 border-amber-300/50',
  DOWNLOADING: 'text-sky-100 bg-sky-500/25 border-sky-300/45',
  DOWNLOAD_FAILED: 'text-rose-100 bg-rose-500/30 border-rose-300/55',
  VERIFYING: 'text-indigo-100 bg-indigo-500/25 border-indigo-300/45',
  CHECKSUM_FAILED: 'text-rose-100 bg-rose-500/30 border-rose-300/55',
  INSTALLING: 'text-violet-100 bg-violet-500/25 border-violet-300/45',
  INSTALLATION_FAILED: 'text-rose-100 bg-rose-500/30 border-rose-300/55',
  CONFIGURING: 'text-cyan-100 bg-cyan-500/25 border-cyan-300/45',
  TESTING: 'text-blue-100 bg-blue-500/25 border-blue-300/45',
  VERIFIED: 'text-teal-100 bg-teal-500/25 border-teal-300/45',
  INSTALLED: 'text-emerald-100 bg-emerald-500/30 border-emerald-300/50',
  READY: 'text-emerald-100 bg-emerald-500/30 border-emerald-300/50',
  ERROR: 'text-rose-100 bg-rose-500/30 border-rose-300/55',
  FAILED: 'text-rose-100 bg-rose-500/25 border-rose-300/45',
  UNSUPPORTED: 'text-amber-100 bg-amber-500/25 border-amber-300/50',
};

const TEST_STATUS_STYLE: Record<ComponentTestStatus, string> = {
  PASSED: 'text-emerald-700 dark:text-emerald-200 bg-emerald-500/15 border-emerald-400/35',
  FAILED: 'text-rose-700 dark:text-rose-200 bg-rose-500/15 border-rose-400/35',
  SKIPPED: 'text-sky-700 dark:text-sky-200 bg-sky-500/15 border-sky-400/35',
  UNSUPPORTED: 'text-amber-700 dark:text-amber-200 bg-amber-500/15 border-amber-400/35',
};

function makeFreshSteps(): InstallerStep[] {
  return ZERO_CONFIG_PIPELINE_STEPS.map((s) => ({
    id: s.id,
    label: s.label,
    detail: s.detail,
    status: 'pending',
  }));
}

function mapNativeState(raw: string): RuntimeInstallState {
  switch (raw) {
    case 'READY':
      return 'READY';
    case 'INSTALLED':
      return 'INSTALLED';
    case 'DEVICE_SUPPORTED':
      return 'DEVICE_SUPPORTED';
    case 'DEVICE_UNSUPPORTED':
      return 'DEVICE_UNSUPPORTED';
    case 'RUNTIME_MISSING':
      return 'RUNTIME_MISSING';
    case 'DOWNLOADING':
      return 'DOWNLOADING';
    case 'DOWNLOAD_FAILED':
      return 'DOWNLOAD_FAILED';
    case 'INSTALLING':
      return 'INSTALLING';
    case 'INSTALLATION_FAILED':
      return 'INSTALLATION_FAILED';
    case 'VERIFYING':
      return 'VERIFYING';
    case 'CHECKSUM_FAILED':
      return 'CHECKSUM_FAILED';
    case 'CONFIGURING':
      return 'CONFIGURING';
    case 'TESTING':
      return 'TESTING';
    case 'VERIFIED':
      return 'VERIFIED';
    case 'FAILED':
      return 'FAILED';
    case 'ERROR':
      return 'ERROR';
    case 'UNSUPPORTED':
      return 'UNSUPPORTED';
    case 'NOT_INSTALLED':
    default:
      return 'NOT INSTALLED';
  }
}

export function RuntimeManagerApp({ onOpenSourceFile, onOpenSettings }: RuntimeManagerAppProps) {
  const gpu = useMemo(() => probeBrowserGpu(), []);
  const autoGpu = useMemo(() => selectAutoGraphicsBackend(gpu), [gpu]);

  const [activeTab, setActiveTab] = useState<RuntimeCenterTab>('center');
  const [assistantOpen, setAssistantOpen] = useState(true);
  const [mobileAssistantOpen, setMobileAssistantOpen] = useState(false);
  const [persisted, setPersisted] = useState<PersistedRuntimeStatus>(loadPersistedRuntimeStatus);
  const [steps, setSteps] = useState<InstallerStep[]>(makeFreshSteps);
  const [preflight, setPreflight] = useState<HostPreflightReport | null>(null);
  const [busy, setBusy] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [deviceReport, setDeviceReport] = useState<NativeRuntimeDeviceReport | null>(null);
  const [nativeSnapshot, setNativeSnapshot] = useState<NativeRuntimeSnapshot | null>(null);
  const [failedComponentIds, setFailedComponentIds] = useState<string[]>([]);
  const [selfTestSuite, setSelfTestSuite] = useState<RuntimeSelfTestSuite | null>(null);
  const [showTechnicalDetails, setShowTechnicalDetails] = useState(false);
  const [licenseAccepted, setLicenseAccepted] = useState(false);
  const [userConsentGranted, setUserConsentGranted] = useState(false);
  const [componentActionError, setComponentActionError] = useState<string | null>(null);
  const [archMode, setArchMode] = useState<RuntimeSelectionMode>('AUTO');
  const [manualAbi, setManualAbi] = useState<RuntimeTargetAbi | null>(null);
  const [manifestUrlInput, setManifestUrlInput] = useState<string>(loadSavedManifestUrl);
  const [manifestRefreshing, setManifestRefreshing] = useState(false);
  const [manifestStatus, setManifestStatus] = useState<ManifestFetchResult | null>(null);
  const [dynamicManifest, setDynamicManifest] = useState<DynamicRuntimeManifest>(() =>
    getEmbeddedManifestForAbi(detectActualRuntimeArchitecture().activeAbi)
  );
  const [operationLogs, setOperationLogs] = useState<
    Array<{ id: string; time: string; level: 'INFO' | 'WARN' | 'ERROR'; message: string }>
  >([]);

  const activeRuntimeArch = useMemo(() => {
    const override = archMode === 'MANUAL' && manualAbi ? manualAbi : null;
    return detectActualRuntimeArchitecture(override);
  }, [archMode, manualAbi, deviceReport]);
  const isArmv7Mode = activeRuntimeArch.activeAbi === 'armeabi-v7a';
  const activeEngineComponents = useMemo(
    () => toBuiltInEngineComponents(dynamicManifest),
    [dynamicManifest]
  );
  const readiness = useMemo(
    () => evaluateBuiltInCatalogReadiness(activeEngineComponents),
    [activeEngineComponents]
  );

  useEffect(() => {
    let cancelled = false;
    const abi = activeRuntimeArch.activeAbi;
    const fallback = getEmbeddedManifestForAbi(abi);
    setDynamicManifest(fallback);
    void loadRuntimeManifestForAbi(abi).then((res) => {
      if (cancelled) return;
      const resolved = res.ok && res.manifest ? res.manifest : fallback;
      setDynamicManifest(resolved);
      const archLines = formatArchDebugLogs(activeRuntimeArch, resolved);
      const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
      setOperationLogs((prev) => {
        const filtered = prev.filter((item) => !item.message.startsWith('[ARCH] '));
        return [
          ...archLines.map((message, idx) => ({
            id: `arch-${abi}-${Date.now()}-${idx}`,
            time,
            level: 'INFO' as const,
            message,
          })),
          ...filtered,
        ].slice(0, 60);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [activeRuntimeArch.activeAbi, activeRuntimeArch.hardwareAbi, activeRuntimeArch.androidOsBitness, activeRuntimeArch.applicationProcessBitness]);

  const handleRefreshManifest = async (urlOverride?: string) => {
    const targetUrl = (urlOverride ?? manifestUrlInput).trim() || RUNTIME_MANIFEST_CONFIG.releasesApiUrl;
    setManifestUrlInput(targetUrl);
    saveManifestUrl(targetUrl);
    setManifestRefreshing(true);
    try {
      const result = await fetchGitHubReleaseManifest(
        targetUrl,
        fetch,
        activeRuntimeArch.activeAbi
      );
      setManifestStatus(result);
      if (result.ok && result.manifest) {
        const fetchedManifest = result.manifest;
        setDynamicManifest((prev) => {
          const updatedComponents = prev.components.map((existing) => {
            const match = fetchedManifest.components.find(
              (rc) =>
                rc.id === existing.id || getComponentAliases(existing.id).includes(rc.id)
            );
            if (!match) return existing;
            return {
              ...existing,
              version: match.version || existing.version,
              downloadUrl: match.downloadUrl || existing.downloadUrl,
              fileSizeBytes: match.fileSizeBytes > 0 ? match.fileSizeBytes : existing.fileSizeBytes,
              sha256: match.sha256 || existing.sha256,
              availability: existing.availability,
              availabilityLabel: fetchedManifest.prerelease
                ? 'Rilis Prerelease Siap Unduh'
                : 'Rilis GitHub Siap Unduh',
            };
          });
          return {
            ...prev,
            manifestVersion: fetchedManifest.releaseTag || prev.manifestVersion,
            publishedAt: fetchedManifest.publishedAt || prev.publishedAt,
            components: updatedComponents,
          };
        });
        appendLog(
          'INFO',
          `Manifest valid (${fetchedManifest.releaseTag ?? 'direct'}${fetchedManifest.prerelease ? ' prerelease' : ''}): ${fetchedManifest.components.length} komponen`
        );
      } else {
        appendLog('ERROR', `Manifest gagal (${result.errorCode ?? 'ERROR'}): ${result.errorMessage ?? 'Tidak tersedia'}`);
      }
    } finally {
      setManifestRefreshing(false);
    }
  };

  const appendLog = (level: 'INFO' | 'WARN' | 'ERROR', message: string) => {
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    setOperationLogs((prev) =>
      [{ id: `${Date.now()}-${Math.random()}`, time, level, message }, ...prev].slice(0, 60)
    );
  };

  const hasNativeRuntimeBridge =
    typeof window !== 'undefined' &&
    typeof window.NexoraAndroidBridge?.installBuiltInRuntime === 'function';

  const canOpenRuntime = hasNativeRuntimeBridge
    ? Boolean(
        nativeSnapshot?.canOpenRuntime &&
          nativeSnapshot?.exeLauncherEnabled &&
          (persisted.state === 'READY' || persisted.state === 'INSTALLED')
      )
    : (persisted.state === 'READY' || persisted.state === 'INSTALLED') && readiness.canOpenRuntime;

  const persistState = (patch: Partial<PersistedRuntimeStatus>) => {
    setPersisted((prev) => {
      const next = { ...prev, ...patch };
      savePersistedRuntimeStatus(next);
      return next;
    });
  };

  const applyNativeSnapshot = (snap: NativeRuntimeSnapshot) => {
    setNativeSnapshot(snap);
    setFailedComponentIds(Array.isArray(snap.failedComponentIds) ? snap.failedComponentIds : []);
    const mapped = mapNativeState(snap.state);
    const isBusy =
      mapped === 'INSTALLING' ||
      mapped === 'VERIFYING' ||
      mapped === 'CONFIGURING' ||
      mapped === 'TESTING' ||
      mapped === 'DOWNLOADING';
    setBusy(isBusy);
    if (
      mapped === 'ERROR' ||
      mapped === 'FAILED' ||
      mapped === 'DEVICE_UNSUPPORTED' ||
      mapped === 'DOWNLOAD_FAILED' ||
      mapped === 'CHECKSUM_FAILED' ||
      mapped === 'INSTALLATION_FAILED'
    ) {
      setShowTechnicalDetails(true);
    }
    setProgressPercent(Math.max(0, Math.min(100, Number(snap.progressPercent) || 0)));
    setStatusMessage(snap.message || null);
    if (Array.isArray(snap.logs) && snap.logs.length > 0) {
      setOperationLogs(
        snap.logs
          .slice(-60)
          .reverse()
          .map((entry, idx) => ({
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
          }))
      );
    }
    persistState({
      state: mapped,
      storageUsedBytes: Math.max(0, Number(snap.storageUsedBytes) || 0),
      lastError: mapped === 'READY' || mapped === 'NOT INSTALLED' ? null : snap.message || null,
      componentsInstalled: Array.isArray(snap.verifiedComponentIds) ? snap.verifiedComponentIds : [],
      lastCheckedIso: new Date().toISOString(),
    });
  };

  const executeComponentTests = (
    reportOverride?: HostPreflightReport | null,
    verifiedOverride?: readonly string[]
  ) => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.runComponentTestsJson) {
      try {
        const parsed = JSON.parse(bridge.runComponentTestsJson()) as Partial<RuntimeSelfTestSuite>;
        if (parsed && Array.isArray(parsed.results)) {
          setSelfTestSuite({
            executedAtIso: parsed.executedAtIso || new Date().toISOString(),
            environment: 'android_native',
            targetAbi:
              parsed.targetAbi === 'armeabi-v7a' || parsed.targetAbi === 'arm64-v8a'
                ? parsed.targetAbi
                : activeRuntimeArch.activeAbi,
            passedCount: Number(parsed.passedCount) || 0,
            failedCount: Number(parsed.failedCount) || 0,
            unsupportedCount: Number(parsed.unsupportedCount) || 0,
            allPassed: Boolean(parsed.allPassed),
            results: parsed.results,
          });
          return;
        }
      } catch {
        // Fall through to browser test runner
      }
    }
    setSelfTestSuite(
      runBrowserComponentTests(
        reportOverride ?? preflight,
        gpu,
        verifiedOverride ?? (nativeSnapshot?.verifiedComponentIds ?? persisted.componentsInstalled),
        activeRuntimeArch.activeAbi
      )
    );
  };

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bridge = window.NexoraAndroidBridge;
    if (bridge?.getRuntimeDeviceReportJson) {
      try {
        const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson()) as NativeRuntimeDeviceReport;
        if (parsed && typeof parsed.sdkInt === 'number') {
          setDeviceReport(parsed);
        }
      } catch {
        // Ignore malformed bridge JSON
      }
    }
    if (bridge?.getRuntimeSnapshotJson) {
      try {
        const raw = bridge.getRuntimeSnapshotJson();
        const parsed = JSON.parse(raw) as Partial<NativeRuntimeSnapshot>;
        if (parsed && typeof parsed.state === 'string') {
          applyNativeSnapshot({
            state: parsed.state,
            deviceStatus:
              parsed.deviceStatus === 'DEVICE_SUPPORTED' ||
              parsed.deviceStatus === 'DEVICE_UNSUPPORTED'
                ? parsed.deviceStatus
                : undefined,
            stepIndex: Number(parsed.stepIndex) || 0,
            progressPercent: Number(parsed.progressPercent) || 0,
            message: parsed.message || '',
            selectedGraphics: parsed.selectedGraphics || 'OPENGLES_FALLBACK',
            missingRequired: Array.isArray(parsed.missingRequired) ? parsed.missingRequired : [],
            verifiedComponentIds: Array.isArray(parsed.verifiedComponentIds) ? parsed.verifiedComponentIds : [],
            failedComponentIds: Array.isArray(parsed.failedComponentIds) ? parsed.failedComponentIds : [],
            totalRequired: Number(parsed.totalRequired) || 0,
            storageUsedBytes: Number(parsed.storageUsedBytes) || 0,
            canOpenRuntime: Boolean(parsed.canOpenRuntime),
            downloadedBytes: Number(parsed.downloadedBytes) || 0,
            totalBytes: Number(parsed.totalBytes) || 0,
            lowMemoryMode: Boolean(parsed.lowMemoryMode),
            detectedAbis: Array.isArray(parsed.detectedAbis) ? parsed.detectedAbis : [],
            alternatives: Array.isArray(parsed.alternatives) ? parsed.alternatives : [],
            exeLauncherEnabled: Boolean(parsed.exeLauncherEnabled),
            activeComponentId: typeof parsed.activeComponentId === 'string' ? parsed.activeComponentId : '',
            activePhase: typeof parsed.activePhase === 'string' ? parsed.activePhase : '',
            logs: Array.isArray(parsed.logs) ? parsed.logs : undefined,
          });
        }
      } catch {
        // Ignore malformed bridge JSON
      }
    }
    let cancelled = false;
    void runHostPreflight().then((report) => {
      if (cancelled) return;
      setPreflight(report);
      setSelfTestSuite(
        (prev) =>
          prev ??
          runBrowserComponentTests(report, gpu, persisted.componentsInstalled, activeRuntimeArch.activeAbi)
      );
    });

    const handleRuntimeEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeRuntimeSnapshot>).detail;
      if (detail && typeof detail.state === 'string') {
        applyNativeSnapshot(detail);
      }
    };
    window.addEventListener('nexora:runtime-state', handleRuntimeEvent);
    return () => {
      cancelled = true;
      window.removeEventListener('nexora:runtime-state', handleRuntimeEvent);
    };
  }, []);

  const setStepState = (id: number, status: InstallerStep['status'], detail: string) => {
    setSteps((prev) => prev.map((s) => (s.id === id ? { ...s, status, detail } : s)));
  };

  const consentReady = licenseAccepted && userConsentGranted;

  const handleDownloadComponent = async (componentId: string) => {
    setComponentActionError(null);
    setStatusMessage(null);
    const manifestComp = dynamicManifest.components.find((c) => c.id === componentId);
    const comp =
      activeEngineComponents.find((c) => c.id === componentId) ??
      BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === componentId);
    const label = comp?.name ?? componentId;

    // Pre-install architecture, dependency & Box64-on-ARMv7 guard
    if (manifestComp) {
      const preCheck = validateComponentBeforeInstall({
        component: manifestComp,
        activeArch: activeRuntimeArch,
        manifest: dynamicManifest,
      });
      if (!preCheck.allowed) {
        const msg = `Ditolak sebelum instalasi (${activeRuntimeArch.manifestFileName}): ${preCheck.reasons.join(' ')}`;
        setComponentActionError(msg);
        appendLog('ERROR', msg);
        return;
      }
    } else if (isArmv7Mode && componentId.toLowerCase().includes('box64')) {
      const msg = 'Box64 ditolak: tidak kompatibel dengan APK/runtime ARMv7 32-bit.';
      setComponentActionError(msg);
      appendLog('ERROR', msg);
      return;
    }

    if (!consentReady) {
      const msg = `Setujui lisensi (${comp?.license ?? 'LGPL-2.1 / MIT'}) dan berikan izin unduhan pengguna sebelum mengunduh ${label}.`;
      setComponentActionError(msg);
      appendLog('WARN', msg);
      return;
    }

    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.downloadComponentRuntime?.(componentId)) {
      setBusy(true);
      appendLog('INFO', `Mengirim permintaan unduhan HTTPS terverifikasi untuk ${label}...`);
      setStatusMessage(`Memulai verifikasi & unduhan resmi ${label} via native Android bridge...`);
      return;
    }

    if (componentId === 'mesa-fallback' || componentId === 'mesa-fallback-armv7') {
      const backendLabel = autoGpu.selectedBackend || 'System Vulkan / OpenGL ES';
      const remoteMesa = manifestStatus?.manifest?.components.find(
        (c) => c.id === componentId || c.id === 'mesa-turnip-armv7'
      );
      if (!remoteMesa?.downloadUrl) {
        const msg = `Backend grafis sistem (${backendLabel}) dikelola langsung oleh OS Android. Tidak diperlukan unduhan arsip terpisah selama GPU kompatibel.`;
        setComponentActionError(null);
        setStatusMessage(msg);
        appendLog('INFO', msg);
        return;
      }
    }

    appendLog('INFO', `Memeriksa ketersediaan artefak resmi untuk ${label} (${componentId})...`);
    const remoteMatch = manifestStatus?.manifest?.components.find(
      (c) => c.id === componentId || getComponentAliases(componentId).includes(c.id)
    );
    const effectiveUrl = remoteMatch?.downloadUrl || comp?.releaseArtifactUrl || '';
    const effectiveSha = remoteMatch?.sha256 || comp?.verifiedSha256 || '';
    const effectiveSize = remoteMatch?.fileSizeBytes || comp?.fileSizeBytes || 0;
    const hasRealUrl = Boolean(effectiveUrl && /^https:\/\//i.test(effectiveUrl));
    const hasRealSha = Boolean(effectiveSha && /^[0-9a-f]{64}$/i.test(effectiveSha) && !/^(.)\1{63}$/.test(effectiveSha));
    const hasRealSize = Boolean(effectiveSize && effectiveSize > 0);
    if (!hasRealUrl || !hasRealSha || !hasRealSize) {
      const reasons: string[] = [];
      if (!hasRealUrl) reasons.push('URL HTTPS resmi belum dirilis');
      if (!hasRealSha) reasons.push('SHA-256 asli belum tersedia');
      if (!hasRealSize) reasons.push('ukuran file belum terverifikasi');
      if (componentId === 'box64-dynarec') {
        reasons.push('Box64 Linux standar menarget glibc — kompatibilitas Android Bionic/seccomp/W^X belum terbukti');
      }
      if (componentId === 'box86-dynarec') {
        reasons.push('Box86 Linux ARM32 standar menarget glibc — kompatibilitas Android Bionic belum terverifikasi');
      }
      const msg = `Unduhan ${label} diblokir secara aman: ${reasons.join('; ')}. Tidak ada placeholder atau binary palsu yang digunakan.`;
      setComponentActionError(msg);
      setStatusMessage(msg);
      setProgressPercent(0);
      persistState({
        state: 'RUNTIME_MISSING',
        lastError: msg,
        lastCheckedIso: new Date().toISOString(),
      });
      appendLog('WARN', msg);
      return;
    }

    const previewMsg = `${label} memiliki metadata resmi (${formatBytes(effectiveSize)}), namun eksekusi & ekstraksi binary ${activeRuntimeArch.activeAbi} hanya tersedia pada APK Android 10+ native.`;
    setComponentActionError(previewMsg);
    setStatusMessage(previewMsg);
    appendLog('WARN', previewMsg);
  };

  const runBootstrap = async (mode: 'install' | 'repair' | 'update' | 'validate') => {
    setComponentActionError(null);
    setStatusMessage(null);
    if (mode === 'install' && !consentReady) {
      const msg = isArmv7Mode
        ? 'Setujui lisensi upstream (Wine 32-bit LGPL-2.1, Box86 opsional MIT) dan izin unduhan pengguna sebelum menekan Install.'
        : 'Setujui lisensi upstream (Wine LGPL-2.1, Box64 MIT) dan izin unduhan pengguna sebelum menekan Install.';
      setComponentActionError(msg);
      appendLog('WARN', msg);
      return;
    }
    setSteps(makeFreshSteps());
    appendLog('INFO', `Memulai operasi ${mode === 'update' ? 'CHECK UPDATES' : mode.toUpperCase()}...`);

    // Prefer genuine Android Kotlin RuntimeBootstrapper when running inside APK WebView.
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge) {
      const started =
        mode === 'install'
          ? bridge.installBuiltInRuntime?.()
          : mode === 'repair'
            ? bridge.repairBuiltInRuntime?.()
            : mode === 'update'
              ? (bridge.checkRuntimeUpdates?.() ?? bridge.updateBuiltInRuntime?.())
              : bridge.validateBuiltInRuntime?.();
      if (started) {
        setBusy(true);
        setProgressPercent(0);
        persistState({
          state: mode === 'validate' ? 'VERIFYING' : 'INSTALLING',
          lastError: null,
          lastCheckedIso: new Date().toISOString(),
        });
        return;
      }
    }

    setBusy(true);
    setProgressPercent(0);
    persistState({
      state: mode === 'validate' ? 'VERIFYING' : 'INSTALLING',
      lastError: null,
      lastCheckedIso: new Date().toISOString(),
    });

    try {
      // Step 1–4: Automatic Device, ABI, GPU, and Storage Checks (honest real 0% until components verify)
      setStepState(1, 'running', 'Memeriksa sistem operasi & host...');
      const report = await runHostPreflight();
      setPreflight(report);

      setStepState(
        1,
        'passed',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} (${report.platform})`
          : `Host Preview Browser (${report.platform}) — bukan APK Android native`
      );
      const abiMatched = isArmv7Mode ? !report.isArm64 : report.isArm64;
      setStepState(
        2,
        abiMatched ? 'passed' : 'blocked',
        isArmv7Mode
          ? `${report.abiDetected} — profil ARMv7 32-bit aktif (Box64 & Wine ARM64 diblokir)`
          : report.isArm64
            ? `${report.abiDetected} (${report.cpuCores} thread)`
            : `${report.abiDetected} — profil arm64-v8a memerlukan perangkat 64-bit`
      );
      setStepState(
        3,
        report.graphicsAvailable ? 'passed' : 'failed',
        `${autoGpu.vendorDetected} → ${isArmv7Mode ? 'System Vulkan / OpenGL ES (ARMv7)' : autoGpu.selectedBackend}`
      );
      setStepState(
        4,
        report.minStorageMet ? 'passed' : 'failed',
        report.storage.supported
          ? `Tersedia ~${formatBytes(Math.max(0, report.storage.quotaBytes - report.storage.usageBytes))} (RAM: ${
              report.memoryGb ? `~${report.memoryGb.toFixed(1)} GB` : 'host-managed'
            })`
          : 'Ruang penyimpanan dikelola oleh host browser'
      );

      // Step 5–6: Built-In ABI-scoped Repository (Zero Manual Input)
      persistState({ state: 'VERIFYING' });
      setStepState(
        5,
        'passed',
        `Katalog ${activeRuntimeArch.manifestFileName} dimuat (${activeEngineComponents.length} komponen ${activeRuntimeArch.activeAbi}).`
      );
      const catalogReport = evaluateBuiltInCatalogReadiness(activeEngineComponents);
      const realVerifiedPercent =
        catalogReport.requiredCount > 0
          ? Math.round(
              ((catalogReport.requiredCount - catalogReport.missingRequiredIds.length) /
                catalogReport.requiredCount) *
                100
            )
          : 0;

      if (!catalogReport.allRequiredBundled) {
        setStepState(
          6,
          'blocked',
          `${catalogReport.bundledCount}/${catalogReport.totalComponents} komponen terverifikasi — ${catalogReport.missingRequiredIds.length} inti belum tersedia.`
        );
        setStepState(
          7,
          'blocked',
          mode === 'update'
            ? 'Belum ada rilis biner resmi developer untuk diperbarui.'
            : 'Tidak ada URL unduhan palsu yang dijalankan.'
        );
        setStepState(8, 'blocked', 'Menunggu artefak biner resmi dengan ukuran file & checksum SHA-256 asli dari CI.');
        setStepState(
          9,
          'blocked',
          isArmv7Mode
            ? 'Validasi ELF32 ARM (EM_ARM=40) & anti Zip Slip tersedia via verifier lokal & APK Android 10+ ARMv7.'
            : 'Validasi ELF64 EM_AARCH64 (183) & anti Zip Slip tersedia via verifier lokal & APK Android 10+.'
        );
        setStepState(10, 'blocked', 'Konfigurasi atomik staging/backup/rollback menunggu binary nyata.');
        setStepState(
          11,
          'blocked',
          isArmv7Mode
            ? 'Prefix Win32 terisolasi diinisialisasi setelah komponen tersedia.'
            : 'Prefix terisolasi diinisialisasi setelah komponen tersedia.'
        );
        setStepState(12, 'blocked', 'Health check ditahan — status READY tidak pernah dipalsukan.');
        setStepState(13, 'passed', 'Status RUNTIME_MISSING disimpan secara jujur.');
        setProgressPercent(realVerifiedPercent);

        persistState({
          state: 'RUNTIME_MISSING',
          installedVersion: null,
          manifestUrl: '',
          storageUsedBytes: catalogReport.verifiedStorageBytes,
          lastError: catalogReport.reason,
          componentsInstalled: [],
        });
        setFailedComponentIds([]);
        executeComponentTests(report, []);
        appendLog('WARN', catalogReport.reason);
        setStatusMessage(catalogReport.reason);
        return;
      }

      // Real signed binaries bundled, but web browser preview cannot execute native ELF directly.
      setStepState(6, 'passed', 'Semua komponen inti tersedia di repositori bawaan.');
      setStepState(
        12,
        'blocked',
        `Eksekusi runtime & health check native berjalan di APK Android 10+ ${activeRuntimeArch.activeAbi}.`
      );
      setStepState(13, 'passed', 'Pemeriksaan selesai.');
      setProgressPercent(realVerifiedPercent);
      executeComponentTests(report, []);
      appendLog(
        'WARN',
        `Web browser preview tidak dapat mengeksekusi ${isArmv7Mode ? 'ELF32 ARM' : 'ELF64 ARM64'} secara native.`
      );
      persistState({
        state: 'UNSUPPORTED',
        installedVersion: null,
        storageUsedBytes: catalogReport.verifiedStorageBytes,
        lastError: `Eksekusi ELF ${activeRuntimeArch.activeAbi} hanya tersedia pada perangkat Android 10+ ${activeRuntimeArch.activeAbi}.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan pemeriksaan runtime.';
      setProgressPercent(0);
      appendLog('ERROR', msg);
      persistState({
        state: 'ERROR',
        installedVersion: null,
        lastError: msg,
      });
      setStatusMessage(msg);
    } finally {
      setBusy(false);
    }
  };

  const handleUninstall = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.uninstallBuiltInRuntime?.()) {
      setBusy(true);
      setStatusMessage('Menghapus seluruh komponen runtime terpasang...');
      return;
    }
    setBusy(false);
    setProgressPercent(0);
    setNativeSnapshot(null);
    setFailedComponentIds([]);
    setSteps(makeFreshSteps());
    executeComponentTests(preflight, []);
    appendLog('INFO', 'Status runtime dibersihkan (NOT INSTALLED).');
    persistState({
      state: 'NOT INSTALLED',
      installedVersion: null,
      manifestUrl: '',
      storageUsedBytes: 0,
      lastError: null,
      componentsInstalled: [],
    });
    setStatusMessage('Status runtime dibersihkan (kembali ke NOT INSTALLED).');
  };

  const displayedVerifiedCount = nativeSnapshot
    ? nativeSnapshot.verifiedComponentIds.length
    : readiness.bundledCount;
  const displayedRequiredTotal = nativeSnapshot?.totalRequired || readiness.requiredCount;
  const displayedStorageBytes = Math.max(persisted.storageUsedBytes, readiness.verifiedStorageBytes);
  const selectedGraphicsLabel =
    nativeSnapshot?.selectedGraphics || deviceReport?.selectedGraphics || autoGpu.selectedBackend;
  const activeComponentName = useMemo(() => {
    const id = nativeSnapshot?.activeComponentId?.trim();
    if (!id) return null;
    return BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === id)?.name ?? id;
  }, [nativeSnapshot?.activeComponentId]);
  const autoContainerGfxMode: 'auto' | 'vulkan' | 'opengles' =
    selectedGraphicsLabel.toUpperCase().includes('OPENGLES')
      ? 'opengles'
      : selectedGraphicsLabel.toUpperCase().includes('VULKAN')
        ? 'vulkan'
        : 'auto';

  const displayedAlternatives = useMemo(() => {
    const items = [
      ...(nativeSnapshot?.alternatives ?? []),
      ...(deviceReport?.alternatives ?? []),
    ];
    if (
      items.length === 0 &&
      (persisted.state === 'RUNTIME_MISSING' ||
        persisted.state === 'UNSUPPORTED' ||
        persisted.state === 'DEVICE_UNSUPPORTED')
    ) {
      return isArmv7Mode
        ? [
            'Bangun dan rilis paket biner armeabi-v7a resmi (Wine 32-bit, Box86 bila perlu, Mesa/GLES) melalui GitHub Actions CI dengan checksum SHA-256 asli.',
            'Jalankan aplikasi melalui APK Android 10+ (ARMv7 32-bit) menggunakan manifest runtime-armv7.json.',
            'Status RUNTIME_MISSING berarti file runtime belum tersedia; DEVICE_UNSUPPORTED hanya dipakai jika perangkat tidak mendukung Android 10+.',
          ]
        : [
            'Bangun dan rilis paket biner ARM64-v8a resmi (Wine, Box64, Mesa/Vulkan) melalui GitHub Actions CI dengan checksum SHA-256 asli.',
            'Jalankan aplikasi melalui APK Android 10+ (arm64-v8a) — web browser preview tidak mengeksekusi ELF64 native.',
            'Status RUNTIME_MISSING berarti file runtime belum tersedia; DEVICE_UNSUPPORTED hanya dipakai jika perangkat tidak mendukung Android 10+ / arm64-v8a.',
          ];
    }
    return Array.from(new Set(items));
  }, [nativeSnapshot, deviceReport, persisted.state, isArmv7Mode]);

  const missingRuntimeItems = useMemo(() => {
    const verifiedSet = new Set(nativeSnapshot?.verifiedComponentIds ?? persisted.componentsInstalled);
    const ids = new Set<string>();
    if (nativeSnapshot?.missingRequired && nativeSnapshot.missingRequired.length > 0) {
      for (const id of nativeSnapshot.missingRequired) ids.add(id);
    } else {
      for (const id of readiness.missingRequiredIds) ids.add(id);
    }
    if (isArmv7Mode) {
      for (const comp of activeEngineComponents) {
        if (comp.id === 'wine-arm32' && !verifiedSet.has(comp.id)) {
          ids.add(comp.id);
        }
      }
    }
    return Array.from(ids).map((id) => {
      const candidateIds = [id, ...getComponentAliases(id)];
      const comp =
        activeEngineComponents.find((c) => candidateIds.includes(c.id)) ??
        BUILT_IN_ENGINE_COMPONENTS.find((c) => candidateIds.includes(c.id));
      const manifestMatch = manifestStatus?.manifest?.components.find((c) =>
        candidateIds.includes(c.id)
      );
      const candidateUrl = manifestMatch?.downloadUrl ?? comp?.releaseArtifactUrl ?? '';
      const hasValidUrl = /^https:\/\//i.test(candidateUrl);
      const candidateSha = (manifestMatch?.sha256 ?? comp?.verifiedSha256 ?? '').trim();
      const hasValidShaHex = isValidSha256Hex(candidateSha);
      const nativeCompState = candidateIds
        .map((cid) => nativeSnapshot?.componentStates?.[cid])
        .find((s) => Boolean(s));
      const shaStatus: 'VERIFIED' | 'INVALID' | 'PENDING' =
        manifestMatch?.verificationStatus === 'INVALID' ||
        (candidateSha.length > 0 && !hasValidShaHex) ||
        nativeCompState?.status === 'CHECKSUM_FAILED' ||
        nativeCompState?.validationStatus === 'CHECKSUM_FAILED'
          ? 'INVALID'
          : hasValidShaHex &&
              (manifestMatch?.verificationStatus === 'VERIFIED' ||
                candidateIds.some((cid) => nativeSnapshot?.verifiedComponentIds.includes(cid)))
            ? 'VERIFIED'
            : 'PENDING';
      const fileSizeBytes =
        manifestMatch?.fileSizeBytes && manifestMatch.fileSizeBytes > 0
          ? manifestMatch.fileSizeBytes
          : comp?.fileSizeBytes && comp.fileSizeBytes > 0
            ? comp.fileSizeBytes
            : null;
      return {
        id,
        name: manifestMatch?.name ?? comp?.name ?? id,
        version: nativeCompState?.version ?? manifestMatch?.version ?? comp?.version ?? null,
        hasValidUrl,
        shaStatus,
        shaPreview: hasValidShaHex ? `${candidateSha.slice(0, 12)}…` : null,
        fileSizeBytes,
        nativePhase: nativeCompState?.status ?? null,
      };
    });
  }, [
    activeEngineComponents,
    isArmv7Mode,
    manifestStatus?.manifest,
    nativeSnapshot,
    persisted.componentsInstalled,
    readiness.missingRequiredIds,
  ]);

  const missingFailureReason =
    componentActionError ||
    manifestStatus?.errorMessage ||
    persisted.lastError ||
    readiness.reason ||
    `Manifest ${dynamicManifest.manifestFile} untuk ABI ${activeRuntimeArch.activeAbi} belum memiliki artefak biner resmi yang terverifikasi.`;

  const detectedAbisLabel =
    deviceReport?.supportedAbis?.length
      ? deviceReport.supportedAbis.join(', ')
      : nativeSnapshot?.detectedAbis?.length
        ? nativeSnapshot.detectedAbis.join(', ')
        : preflight?.abiDetected && preflight.abiDetected !== 'unknown'
          ? preflight.abiDetected
          : 'UNKNOWN (perlu pemeriksaan ulang)';

  const isLowMemory = Boolean(nativeSnapshot?.lowMemoryMode || deviceReport?.lowMemoryMode);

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

  const compatibilityItems = [
    {
      label: 'Android Version',
      icon: Smartphone,
      iconTint: 'bg-emerald-500/18 text-emerald-500 dark:text-emerald-300 border-emerald-400/30',
      value:
        archBreakdown.source === 'android_native_jni'
          ? `API ${archBreakdown.sdkInt}`
          : preflight?.isAndroid
            ? `Android ${preflight.androidVersion ?? '?'}`
            : 'Non-Android',
      subValue:
        archBreakdown.source === 'android_native_jni'
          ? (archBreakdown.sdkInt ?? 0) >= 29
            ? 'Android 10+ OK'
            : 'Di bawah API 29'
          : preflight?.platform ?? 'Memindai...',
      ok:
        archBreakdown.source === 'android_native_jni'
          ? (archBreakdown.sdkInt ?? 0) >= 29
          : Boolean(preflight?.isAndroid && (preflight.androidVersion ?? 0) >= 10),
    },
    {
      label: 'Native ABIs',
      icon: Cpu,
      iconTint: 'bg-sky-500/18 text-sky-600 dark:text-sky-300 border-sky-400/30',
      value:
        archBreakdown.supportedAbis.length > 0
          ? archBreakdown.supportedAbis.join(', ')
          : archBreakdown.primaryAbi,
      subValue:
        archBreakdown.source === 'android_native_jni'
          ? `CPU_ABI=${archBreakdown.legacyCpuAbi || '-'}${archBreakdown.legacyCpuAbi2 ? ` / ${archBreakdown.legacyCpuAbi2}` : ''}`
          : 'Hint browser (perlu JNI)',
      ok: archBreakdown.hasArm64Abi,
    },
    {
      label: 'CPU 64-bit',
      icon: Cpu,
      iconTint: 'bg-indigo-500/18 text-indigo-600 dark:text-indigo-300 border-indigo-400/30',
      value:
        archBreakdown.cpuIs64Bit === null
          ? 'Perlu JNI'
          : archBreakdown.cpuIs64Bit
            ? 'Ya (64-bit)'
            : 'Tidak (32-bit)',
      subValue:
        archBreakdown.supported64BitAbis.length > 0
          ? archBreakdown.supported64BitAbis.join(', ')
          : 'Tidak ada ABI 64-bit',
      ok: Boolean(archBreakdown.cpuIs64Bit),
    },
    {
      label: 'OS 64-bit',
      icon: Shield,
      iconTint: 'bg-teal-500/18 text-teal-600 dark:text-teal-300 border-teal-400/30',
      value:
        archBreakdown.osIs64Bit === null
          ? 'Perlu JNI'
          : archBreakdown.osIs64Bit
            ? 'Ya (64-bit OS)'
            : '32-bit OS',
      subValue:
        archBreakdown.source === 'android_native_jni'
          ? 'Build.SUPPORTED_64_BIT_ABIS'
          : 'Tidak terekspos browser',
      ok: Boolean(archBreakdown.osIs64Bit),
    },
    {
      label: 'App Process 64-bit',
      icon: ShieldCheck,
      iconTint: 'bg-emerald-500/18 text-emerald-600 dark:text-emerald-300 border-emerald-400/30',
      value:
        archBreakdown.appProcessIs64Bit === null
          ? 'Perlu JNI'
          : archBreakdown.appProcessIs64Bit
            ? 'Ya (64-bit APK)'
            : '32-bit APK',
      subValue:
        archBreakdown.source === 'android_native_jni'
          ? 'Process.is64Bit()'
          : 'Tidak terekspos browser',
      ok: Boolean(archBreakdown.appProcessIs64Bit),
    },
    {
      label: 'RAM',
      icon: MemoryStick,
      iconTint: 'bg-violet-500/18 text-violet-600 dark:text-violet-300 border-violet-400/30',
      value: deviceReport?.totalRamBytes
        ? formatBytes(deviceReport.totalRamBytes)
        : preflight?.memoryGb
          ? `~${preflight.memoryGb.toFixed(1)} GB`
          : 'Host-managed',
      subValue: isLowMemory ? 'Mode hemat aktif' : 'OK',
      ok: deviceReport ? !deviceReport.lowMemoryMode : preflight?.minRamMet ?? true,
    },
    {
      label: 'GPU / Vulkan',
      icon: Monitor,
      iconTint: 'bg-cyan-500/18 text-cyan-600 dark:text-cyan-300 border-cyan-400/30',
      value: deviceReport?.gpuRenderer || autoGpu.vendorDetected,
      subValue: deviceReport
        ? deviceReport.vulkanVersionRaw > 0
          ? `Vulkan raw=${deviceReport.vulkanVersionRaw}`
          : 'Tanpa Vulkan (GLES fallback)'
        : `${gpu.apiDetected} (hint)`,
      ok: !gpu.isSoftwareRenderer && gpu.apiDetected !== 'Unavailable',
    },
    {
      label: 'Storage',
      icon: HardDrive,
      iconTint: 'bg-amber-500/18 text-amber-600 dark:text-amber-300 border-amber-400/30',
      value: deviceReport?.availableStorageBytes
        ? formatBytes(deviceReport.availableStorageBytes)
        : preflight?.storage.supported
          ? `~${formatBytes(Math.max(0, preflight.storage.quotaBytes - preflight.storage.usageBytes))}`
          : 'Host-managed',
      subValue:
        (deviceReport
          ? deviceReport.availableStorageBytes >= 2 * 1024 * 1024 * 1024
          : preflight?.minStorageMet ?? true)
          ? 'Cukup (≥2 GB)'
          : 'Ruang terbatas',
      ok: deviceReport
        ? deviceReport.availableStorageBytes >= 2 * 1024 * 1024 * 1024
        : preflight?.minStorageMet ?? true,
    },
  ];

  const hostIsAndroidArm64 = archBreakdown.source === 'android_native_jni'
    ? archBreakdown.deviceStatus === 'DEVICE_SUPPORTED'
    : Boolean(preflight?.isAndroid && (preflight.androidVersion ?? 0) >= 10 && preflight?.isArm64);

  const dualDeviceSummary = useMemo(
    () =>
      detectDeviceCapabilities({
        hardwareCpuArch: archBreakdown.cpuIs64Bit ? 'aarch64' : archBreakdown.primaryAbi,
        supportedAbis:
          archBreakdown.supportedAbis.length > 0
            ? archBreakdown.supportedAbis
            : archBreakdown.primaryAbi !== 'unknown'
              ? [archBreakdown.primaryAbi]
              : [],
        supported64BitAbis: archBreakdown.supported64BitAbis,
        supported32BitAbis: archBreakdown.supported32BitAbis,
        appProcessIs64Bit: Boolean(archBreakdown.appProcessIs64Bit),
        appProcessAbi:
          archBreakdown.appProcessIs64Bit && archBreakdown.hasArm64Abi
            ? 'arm64-v8a'
            : archBreakdown.supported32BitAbis[0] ?? archBreakdown.primaryAbi,
        nativeLibraryLoaded: archBreakdown.source === 'android_native_jni',
        nativeElfValidForProcess: archBreakdown.source === 'android_native_jni',
        androidApiLevel: deviceReport?.sdkInt ?? 0,
        totalRamBytes: deviceReport?.totalRamBytes ?? 0,
        availableRamBytes: deviceReport?.totalRamBytes ?? 0,
        availableStorageBytes: deviceReport?.availableStorageBytes ?? 0,
        openGlEsMajor: deviceReport ? 3 : 0,
        openGlEsMinor: 0,
        vulkanAvailable: Boolean(deviceReport && deviceReport.vulkanVersionRaw > 0),
        vulkanApiVersion: deviceReport?.vulkanVersionRaw ?? 0,
        gpuVendor: gpu.vendor,
        gpuRenderer: deviceReport?.gpuRenderer || gpu.renderer,
        turnipVerified: false,
      }),
    [archBreakdown, deviceReport, gpu.renderer, gpu.vendor]
  );

  const dualArchEval = useMemo(
    () => evaluateDualArchitecture(dualDeviceSummary, archMode, manualAbi),
    [dualDeviceSummary, archMode, manualAbi]
  );

  const dualLifecycleStatus = useMemo(
    () =>
      resolveHonestUiDualArchStatus({
        archEval: dualArchEval,
        runtimeState: persisted.state,
        verifiedRequiredCount: displayedVerifiedCount,
        requiredTotalCount: displayedRequiredTotal,
        hasFailedComponents: failedComponentIds.length > 0,
      }),
    [dualArchEval, persisted.state, displayedVerifiedCount, displayedRequiredTotal, failedComponentIds.length]
  );

  const systemCompatible =
    archBreakdown.deviceStatus === 'DEVICE_SUPPORTED' &&
    (persisted.state === 'READY' || persisted.state === 'INSTALLED');

  const progressBarClass =
    persisted.state === 'READY' || persisted.state === 'INSTALLED'
      ? 'bg-gradient-to-r from-emerald-500 to-emerald-400'
      : persisted.state === 'ERROR' ||
          persisted.state === 'FAILED' ||
          persisted.state === 'DEVICE_UNSUPPORTED' ||
          persisted.state === 'DOWNLOAD_FAILED' ||
          persisted.state === 'CHECKSUM_FAILED' ||
          persisted.state === 'INSTALLATION_FAILED'
        ? 'bg-gradient-to-r from-rose-500 to-rose-400'
        : persisted.state === 'RUNTIME_MISSING' || persisted.state === 'UNSUPPORTED'
          ? 'bg-gradient-to-r from-amber-500 to-amber-400'
          : 'bg-gradient-to-r from-sky-500 via-blue-500 to-violet-500';

  const assistantProps = {
    state: persisted.state,
    progressPercent,
    verifiedCount: displayedVerifiedCount,
    requiredCount: displayedRequiredTotal,
    totalComponents: readiness.totalComponents,
    storageUsedBytes: displayedStorageBytes,
    detectedAbisLabel,
    selectedGraphics: selectedGraphicsLabel,
    gpu,
    autoGpu,
    preflight,
    deviceReport,
    selfTestSuite,
    canOpenRuntime,
    onRunValidate: () => {
      setActiveTab('center');
      void runBootstrap('validate');
    },
    onNavigateTab: (tab: RuntimeCenterTab) => {
      setActiveTab(tab);
      setMobileAssistantOpen(false);
    },
  };

  return (
    <div className="artdesk-shell relative h-full flex text-slate-900 dark:text-slate-100 overflow-hidden">
      {/* Main Runtime Manager Column */}
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Hero Header + 6 Action Buttons */}
        <div className="p-3 sm:p-4 pb-2.5 shrink-0">
          <div className="artdesk-hero rounded-2xl p-4 sm:p-4.5 text-white space-y-3.5">
            {/* Top Identity Row */}
            <div className="flex items-start gap-3.5 min-w-0">
              <div className="w-13 h-13 sm:w-14 sm:h-14 rounded-2xl bg-gradient-to-br from-sky-500 via-blue-600 to-violet-600 border border-sky-200/40 shadow-[0_10px_24px_rgba(59,130,246,0.42)] flex items-center justify-center shrink-0">
                <Box className="w-7 h-7 text-white" />
              </div>
              <div className="flex-1 min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base sm:text-[18px] font-bold tracking-tight leading-tight">
                    NEXORA Built-in Windows Engine
                  </h2>
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold tracking-wide inline-flex items-center gap-1 whitespace-nowrap ${
                      STATE_STYLE[persisted.state]
                    }`}
                  >
                    {(persisted.state === 'READY' || persisted.state === 'INSTALLED') && (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    {(persisted.state === 'RUNTIME_MISSING' || persisted.state === 'UNSUPPORTED') && (
                      <AlertTriangle className="w-3 h-3" />
                    )}
                    {(persisted.state === 'ERROR' ||
                      persisted.state === 'FAILED' ||
                      persisted.state === 'DEVICE_UNSUPPORTED' ||
                      persisted.state === 'DOWNLOAD_FAILED' ||
                      persisted.state === 'CHECKSUM_FAILED' ||
                      persisted.state === 'INSTALLATION_FAILED') && (
                      <XCircle className="w-3 h-3" />
                    )}
                    {persisted.state}
                  </span>
                  {archBreakdown.source === 'android_native_jni' && (
                    <span
                      className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold tracking-wide whitespace-nowrap ${
                        dualArchEval.status === 'SUPPORTED_ARM64' || dualArchEval.status === 'SUPPORTED_ARMV7'
                          ? 'text-emerald-100 bg-emerald-500/20 border-emerald-300/40'
                          : dualArchEval.status === 'PARTIALLY_SUPPORTED'
                            ? 'text-amber-100 bg-amber-500/25 border-amber-300/45'
                            : 'text-rose-100 bg-rose-500/25 border-rose-300/45'
                      }`}
                    >
                      {dualArchEval.status}
                    </span>
                  )}
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold tracking-wide whitespace-nowrap ${
                      dualLifecycleStatus === 'INSTALLATION_COMPLETE'
                        ? 'text-emerald-100 bg-emerald-500/20 border-emerald-300/40'
                        : dualLifecycleStatus === 'RUNTIME_VERIFICATION_FAILED' ||
                            dualLifecycleStatus === 'UNSUPPORTED_ARCHITECTURE'
                          ? 'text-rose-100 bg-rose-500/25 border-rose-300/45'
                          : 'text-amber-100 bg-amber-500/20 border-amber-300/40'
                    }`}
                  >
                    {dualLifecycleStatus}
                  </span>
                </div>
                <p className="text-[11.5px] sm:text-xs text-blue-100/85 leading-relaxed max-w-3xl">
                  Tekan <strong>Install</strong> untuk mendeteksi perangkat, mengunduh &amp; memverifikasi komponen yang kompatibel, lalu menyiapkan lingkungan Windows secara otomatis.
                </p>
                <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-[11px] text-sky-100/90 font-mono tabular-nums">
                  <span>
                    <span className="text-sky-200/65">ABI:</span> {detectedAbisLabel}
                  </span>
                  <span>
                    <span className="text-sky-200/65">Wine:</span>{' '}
                    {nativeSnapshot?.componentStates?.['wine-arm64']?.version ||
                      nativeSnapshot?.componentStates?.['wine-arm32']?.version ||
                      'belum terpasang'}
                  </span>
                  <span>
                    <span className="text-sky-200/65">{isArmv7Mode ? 'Translator:' : 'Box64:'}</span>{' '}
                    {isArmv7Mode
                      ? nativeSnapshot?.componentStates?.['box86-dynarec']?.version
                        ? `Box86 ${nativeSnapshot.componentStates['box86-dynarec'].version}`
                        : 'opsional (bila perlu)'
                      : nativeSnapshot?.componentStates?.['box64-dynarec']?.version
                        ? `Box64 ${nativeSnapshot.componentStates['box64-dynarec'].version}`
                        : 'belum terpasang'}
                  </span>
                  <span>
                    <span className="text-sky-200/65">GPU:</span> {selectedGraphicsLabel}
                  </span>
                  <span>
                    <span className="text-sky-200/65">Komponen:</span> {displayedVerifiedCount}/{displayedRequiredTotal} inti
                  </span>
                  <span>
                    <span className="text-sky-200/65">Download:</span> {formatBytes(nativeSnapshot?.downloadedBytes ?? 0)}
                    {nativeSnapshot && nativeSnapshot.totalBytes > 0 ? ` / ${formatBytes(nativeSnapshot.totalBytes)}` : ''}
                  </span>
                  <span>
                    <span className="text-sky-200/65">Terpasang:</span> {formatBytes(displayedStorageBytes)}
                  </span>
                  {isLowMemory && (
                    <span className="text-amber-200 font-semibold">Mode Hemat RAM</span>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10.5px] font-mono">
                  <span className="text-sky-200/75">Mode Runtime:</span>
                  {(['AUTO', 'arm64-v8a', 'armeabi-v7a'] as const).map((option) => {
                    const isSelected =
                      option === 'AUTO'
                        ? archMode === 'AUTO'
                        : archMode === 'MANUAL' && manualAbi === option;
                    const isBlocked =
                      (option === 'arm64-v8a' && !dualArchEval.canSwitchToArm64) ||
                      (option === 'armeabi-v7a' && !dualArchEval.canSwitchToArmv7);
                    return (
                      <button
                        key={option}
                        type="button"
                        disabled={isBlocked}
                        title={isBlocked ? 'Tidak kompatibel dengan ABI / bitness proses perangkat saat ini.' : undefined}
                        onClick={() => {
                          if (option === 'AUTO') {
                            setArchMode('AUTO');
                            setManualAbi(null);
                          } else {
                            setArchMode('MANUAL');
                            setManualAbi(option);
                          }
                        }}
                        className={`px-2 py-0.5 rounded-md border transition-colors ${
                          isSelected
                            ? 'bg-sky-400/30 border-sky-200/70 text-white font-semibold'
                            : 'bg-white/10 border-white/20 text-blue-100/85 hover:bg-white/15'
                        } disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer`}
                      >
                        {option === 'AUTO' ? 'AUTO' : option === 'arm64-v8a' ? 'ARM64' : 'ARMv7'}
                      </button>
                    );
                  })}
                  <span className="text-sky-100/80">
                    Grafis: {dualDeviceSummary.graphics.recommendedBackend}
                  </span>
                </div>

                {/* Real Measured Progress Bar */}
                <div className="flex items-center gap-3 pt-1">
                  <div className="flex-1 h-2.5 rounded-full bg-white/14 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${progressBarClass}`}
                      style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                    />
                  </div>
                  <span className="text-[11.5px] font-mono font-semibold text-white tabular-nums whitespace-nowrap shrink-0">
                    {progressPercent}%
                  </span>
                </div>
                <div className="text-[10.5px] font-mono text-sky-200/80 tabular-nums">
                  {activeComponentName
                    ? `Komponen aktif: ${activeComponentName}${nativeSnapshot?.activePhase ? ` — ${nativeSnapshot.activePhase}` : ''}`
                    : nativeSnapshot && nativeSnapshot.totalBytes > 0
                      ? `Progres nyata: ${formatBytes(nativeSnapshot.downloadedBytes)} / ${formatBytes(nativeSnapshot.totalBytes)}`
                      : `${displayedVerifiedCount}/${displayedRequiredTotal} komponen inti terverifikasi`}
                </div>
              </div>
            </div>

            {/* Explicit License & User Consent Gate */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5 text-[11px] text-blue-100/90">
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={licenseAccepted}
                  onChange={(e) => {
                    setLicenseAccepted(e.target.checked);
                    setComponentActionError(null);
                  }}
                  className="rounded border-white/40 accent-sky-400"
                />
                <span>
                  {isArmv7Mode
                    ? 'Setujui lisensi upstream (Wine 32-bit LGPL-2.1, Box86 opsional MIT)'
                    : 'Setujui lisensi upstream (Wine LGPL-2.1, Box64 MIT)'}
                </span>
              </label>
              <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={userConsentGranted}
                  onChange={(e) => {
                    setUserConsentGranted(e.target.checked);
                    setComponentActionError(null);
                  }}
                  className="rounded border-white/40 accent-sky-400"
                />
                <span>Izinkan unduhan HTTPS resmi ke direktori privat aplikasi</span>
              </label>
            </div>

            {/* One-Click Primary CTA + Dedicated Architecture-Matched & Lifecycle Actions */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 pt-0.5">
              <button
                type="button"
                onClick={() => void handleDownloadComponent(isArmv7Mode ? 'wine-arm32' : 'wine-arm64')}
                disabled={busy}
                className="artdesk-btn-secondary h-10 px-2.5 rounded-xl text-white text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                {isArmv7Mode ? 'Download Wine 32' : 'Download Wine'}
              </button>
              <button
                type="button"
                onClick={() => void handleDownloadComponent(isArmv7Mode ? 'box86-dynarec' : 'box64-dynarec')}
                disabled={busy}
                className="artdesk-btn-secondary h-10 px-2.5 rounded-xl text-white text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 shrink-0" />
                {isArmv7Mode ? 'Download Box86' : 'Download Box64'}
              </button>
              <button
                type="button"
                onClick={() => void runBootstrap('install')}
                disabled={busy}
                className="artdesk-btn-primary h-10 px-3 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                ) : (
                  <Download className="w-3.5 h-3.5 shrink-0" />
                )}
                {busy ? 'Memasang...' : 'Install'}
              </button>
              <button
                type="button"
                onClick={() => void runBootstrap('repair')}
                disabled={busy}
                className="artdesk-btn-secondary h-10 px-2.5 rounded-xl text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <Wrench className="w-3.5 h-3.5 shrink-0" />
                Repair
              </button>
              <button
                type="button"
                onClick={() => void runBootstrap('update')}
                disabled={busy}
                className="artdesk-btn-secondary h-10 px-2.5 rounded-xl text-white text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                Check Updates
              </button>
              <button
                type="button"
                disabled={!canOpenRuntime}
                onClick={() => setActiveTab('exe')}
                title={
                  canOpenRuntime
                    ? 'Buka Runtime EXE'
                    : 'Open Runtime aktif otomatis setelah validasi berhasil.'
                }
                className="artdesk-btn-open h-10 px-2.5 rounded-xl text-white text-[11.5px] font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:shadow-none whitespace-nowrap cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 shrink-0" />
                Open Runtime
              </button>
            </div>
            {componentActionError && (
              <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-300/40 text-[11px] text-rose-50 leading-relaxed">
                {componentActionError}
              </div>
            )}

            {/* Quiet Utility Strip (Hidden clutter for everyday users) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 text-[11px] text-sky-100/75">
              <button
                type="button"
                onClick={() => setShowTechnicalDetails((v) => !v)}
                className="hover:text-white underline-offset-2 hover:underline cursor-pointer"
              >
                {showTechnicalDetails ? 'Sembunyikan Detail Teknis & Log' : 'Detail Teknis & Log'}
              </button>
              <div className="flex items-center gap-3">
                {onOpenSettings && (
                  <button
                    type="button"
                    onClick={() => onOpenSettings('runtime')}
                    className="inline-flex items-center gap-1 hover:text-white cursor-pointer"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    Settings
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void runBootstrap('validate')}
                  disabled={busy}
                  className="inline-flex items-center gap-1 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  Validate
                </button>
                <button
                  type="button"
                  onClick={handleUninstall}
                  disabled={busy}
                  className="inline-flex items-center gap-1 hover:text-rose-200 disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Uninstall
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div
          role="tablist"
          aria-label="NEXORA Built-in Windows Engine Tabs"
          className="flex items-center justify-between gap-2 px-3 sm:px-4 border-b border-slate-200 dark:border-indigo-300/20 bg-white/60 dark:bg-[#081030]/60 shrink-0"
        >
          <div className="flex items-center gap-1 overflow-x-auto nexora-scrollbar min-w-0">
            {(
              [
                { id: 'center', label: 'Runtime Center', icon: Home },
                { id: 'components', label: 'Komponen & Grafis', icon: Layers },
                { id: 'exe', label: 'EXE Compatibility', icon: Cpu },
                { id: 'licenses', label: 'Lisensi & Atribusi', icon: Scale },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-10 px-3.5 text-xs font-medium inline-flex items-center gap-1.5 border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'border-sky-400 text-blue-700 dark:text-sky-200 font-semibold'
                      : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Toggle Assistant Button */}
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.innerWidth >= 1024) {
                setAssistantOpen((prev) => !prev);
              } else {
                setMobileAssistantOpen((prev) => !prev);
              }
            }}
            aria-label="Toggle ArtDesk AI Assistant"
            className={`h-7.5 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              assistantOpen
                ? 'bg-violet-500/15 border-violet-400/35 text-violet-700 dark:text-violet-200'
                : 'bg-white/60 dark:bg-white/5 border-slate-300 dark:border-indigo-300/25 text-slate-700 dark:text-slate-300 hover:bg-violet-500/12'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline">Assistant</span>
          </button>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 space-y-3.5 nexora-scrollbar">
          {activeTab === 'center' && (
            <>
              {statusMessage && (
                <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-400/35 text-xs text-amber-900 dark:text-amber-100 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                  <div className="space-y-1.5 min-w-0">
                    <div className="leading-relaxed">{statusMessage}</div>
                    {displayedAlternatives.length > 0 && (
                      <div className="space-y-1 pt-1 border-t border-amber-400/25">
                        <div className="text-[11px] font-semibold">Alternatif yang dapat dilakukan:</div>
                        <ul className="list-disc list-inside space-y-0.5 text-[11px] opacity-90">
                          {displayedAlternatives.map((alt) => (
                            <li key={alt}>{alt}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {showTechnicalDetails && (
                <ArchitectureMatrixCard
                  hostCompatible={hostIsAndroidArm64}
                  guestReady={canOpenRuntime}
                  translationAvailable={
                    persisted.state === 'READY' && displayedVerifiedCount >= displayedRequiredTotal
                  }
                />
              )}

              {/* Runtime Manifest Source & Dynamic GitHub Releases Status */}
              <section className="artdesk-card rounded-2xl p-4 space-y-2.5 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[13px] font-semibold tracking-tight text-slate-900 dark:text-white">
                      Sumber Manifest Runtime (GitHub Releases)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Manifest aktif: <span className="font-mono font-semibold text-sky-600 dark:text-sky-300">{dynamicManifest.manifestFile}</span> ({activeRuntimeArch.shortLabel})
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold ${
                        manifestStatus?.validationStatus === 'VALID'
                          ? 'text-emerald-700 dark:text-emerald-200 bg-emerald-500/12 border-emerald-400/40'
                          : manifestStatus?.validationStatus === 'INVALID' ||
                              manifestStatus?.validationStatus === 'UNAVAILABLE'
                            ? 'text-rose-700 dark:text-rose-200 bg-rose-500/12 border-rose-400/40'
                            : 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-300/60 dark:border-slate-500/30'
                      }`}
                    >
                      {manifestStatus?.validationStatus ?? 'BELUM DICEK'}
                    </span>
                    <button
                      type="button"
                      disabled={manifestRefreshing}
                      onClick={() => void handleRefreshManifest()}
                      className="h-8 px-3 rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-900 dark:text-sky-100 text-[11px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${manifestRefreshing ? 'animate-spin' : ''}`} />
                      Refresh Manifest
                    </button>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    type="url"
                    aria-label="Current Manifest URL"
                    value={manifestUrlInput}
                    onChange={(e) => setManifestUrlInput(e.target.value)}
                    placeholder={RUNTIME_MANIFEST_CONFIG.releasesApiUrl}
                    className="flex-1 min-w-0 h-8.5 px-2.5 rounded-lg bg-slate-100 dark:bg-[#050b20]/80 border border-slate-300 dark:border-indigo-300/25 font-mono text-[10.5px] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-sky-400"
                  />
                  {manifestUrlInput !== RUNTIME_MANIFEST_CONFIG.releasesApiUrl && (
                    <button
                      type="button"
                      disabled={manifestRefreshing}
                      onClick={() => void handleRefreshManifest(RUNTIME_MANIFEST_CONFIG.releasesApiUrl)}
                      className="h-8.5 px-2.5 rounded-lg border border-slate-300 dark:border-indigo-300/25 text-[10.5px] text-slate-700 dark:text-slate-200 hover:bg-slate-200/70 dark:hover:bg-white/10 shrink-0 cursor-pointer"
                    >
                      Reset Otomatis
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[10.5px] font-mono text-slate-600 dark:text-slate-300">
                  <div className="truncate">
                    <span className="text-slate-400">Release Version:</span>{' '}
                    {manifestStatus?.manifest?.releaseTag ?? '—'}
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Last Checked:</span>{' '}
                    {manifestStatus?.lastCheckedAt
                      ? new Date(manifestStatus.lastCheckedAt).toLocaleString('id-ID', { hour12: false })
                      : 'Belum diperiksa'}
                  </div>
                  <div className="truncate">
                    <span className="text-slate-400">Komponen:</span>{' '}
                    {manifestStatus?.manifest ? `${manifestStatus.manifest.components.length} tervalidasi` : '0'}
                  </div>
                </div>
                {manifestStatus && !manifestStatus.ok && (
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-400/30 text-[11px] text-rose-800 dark:text-rose-200 space-y-1.5">
                    <div>{manifestStatus.errorMessage}</div>
                    {manifestStatus.diagnostics && manifestStatus.diagnostics.length > 0 && (
                      <details className="pt-1 border-t border-rose-400/25">
                        <summary className="cursor-pointer font-medium text-[10.5px] opacity-90 select-none">
                          Lihat detail diagnostik ({manifestStatus.diagnostics.length})
                        </summary>
                        <ul className="mt-1 space-y-0.5 font-mono text-[10px] opacity-85 break-all">
                          {manifestStatus.diagnostics.map((line, idx) => (
                            <li key={`${idx}-${line}`}>{line}</li>
                          ))}
                        </ul>
                      </details>
                    )}
                  </div>
                )}
              </section>

              {(persisted.state === 'RUNTIME_MISSING' || missingRuntimeItems.length > 0) && (
                <section className="artdesk-card rounded-2xl p-4 space-y-3 text-xs border border-amber-400/40">
                  <div className="flex flex-wrap items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span className="w-7 h-7 rounded-lg bg-amber-500/18 border border-amber-400/35 flex items-center justify-center shrink-0 mt-0.5">
                        <AlertTriangle className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
                            Status Runtime: Missing
                          </h3>
                          <span className="px-2 py-0.5 rounded-md border border-amber-400/45 bg-amber-500/15 font-mono text-[10px] font-semibold text-amber-800 dark:text-amber-200">
                            Missing
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                          ABI: {activeRuntimeArch.activeAbi} · Manifest: {dynamicManifest.manifestFile}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runBootstrap('install')}
                        className="artdesk-btn-primary h-8.5 px-3 rounded-lg text-white text-[11px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-55 cursor-pointer"
                      >
                        {busy ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        ) : (
                          <Download className="w-3.5 h-3.5 shrink-0" />
                        )}
                        Download Runtime
                      </button>
                      <button
                        type="button"
                        disabled={manifestRefreshing || busy}
                        onClick={() => {
                          setComponentActionError(null);
                          void handleRefreshManifest();
                        }}
                        className="h-8.5 px-3 rounded-lg border border-slate-300 dark:border-indigo-300/30 bg-white/70 dark:bg-white/5 hover:bg-slate-200/70 dark:hover:bg-white/10 text-slate-800 dark:text-slate-100 text-[11px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${manifestRefreshing ? 'animate-spin' : ''}`} />
                        Retry
                      </button>
                    </div>
                  </div>

                  {/* Missing Components List */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {missingRuntimeItems.map((item) => (
                      <div
                        key={item.id}
                        className="artdesk-subcard rounded-xl p-2.5 space-y-1.5 min-w-0"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[11.5px] font-semibold text-slate-900 dark:text-white truncate">
                              {item.name}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                              {item.id}
                              {item.version ? ` · ${item.version}` : ''}
                            </div>
                          </div>
                          <span className="px-1.5 py-0.5 rounded border border-amber-400/40 bg-amber-500/12 font-mono text-[9.5px] font-semibold text-amber-800 dark:text-amber-200 shrink-0">
                            Missing
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-1 text-[10px] font-mono">
                          <span
                            className={
                              item.hasValidUrl
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : 'text-amber-700 dark:text-amber-300'
                            }
                          >
                            URL: {item.hasValidUrl ? 'HTTPS resmi' : 'Belum dirilis'}
                          </span>
                          <span className="text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.fileSizeBytes ? formatBytes(item.fileSizeBytes) : 'Ukuran —'}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
                          <span
                            className={
                              item.shaStatus === 'VERIFIED'
                                ? 'text-emerald-700 dark:text-emerald-300'
                                : item.shaStatus === 'INVALID'
                                  ? 'text-rose-700 dark:text-rose-300'
                                  : 'text-slate-600 dark:text-slate-400'
                            }
                          >
                            SHA-256:{' '}
                            {item.shaStatus === 'VERIFIED'
                              ? 'Terverifikasi'
                              : item.shaStatus === 'INVALID'
                                ? 'Checksum tidak valid'
                                : 'Menunggu rilis CI'}
                          </span>
                          {item.shaPreview && (
                            <span className="text-slate-400 truncate">{item.shaPreview}</span>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Download Progress Bar */}
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10.5px] font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                      <span>Progres Unduhan &amp; Verifikasi</span>
                      <span>
                        {progressPercent}%
                        {nativeSnapshot && nativeSnapshot.totalBytes > 0
                          ? ` (${formatBytes(nativeSnapshot.downloadedBytes)} / ${formatBytes(nativeSnapshot.totalBytes)})`
                          : ''}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${progressBarClass}`}
                        style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                      />
                    </div>
                  </div>

                  {/* Detailed Failure Reason */}
                  <div className="p-2.5 rounded-lg bg-rose-500/10 border border-rose-400/30 text-[11px] text-rose-800 dark:text-rose-200 leading-relaxed">
                    <span className="font-semibold">Alasan kegagalan:</span> {missingFailureReason}
                  </div>
                </section>
              )}

              {/* Automatic Compatibility Detection (8 Responsive Cards) */}
              <section className="artdesk-card rounded-2xl p-4 sm:p-4.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-sky-500/18 border border-sky-400/30 flex items-center justify-center shrink-0 mt-0.5">
                      <Cpu className="w-4 h-4 text-sky-500 dark:text-sky-300" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
                        Deteksi Kompatibilitas Otomatis
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Pembacaan langsung perangkat host untuk verifikasi syarat Android 10+ (API 29) &amp;{' '}
                        <span className="font-mono">{activeRuntimeArch.activeAbi}</span> ·{' '}
                        <span className="font-mono">
                          {deviceReport ? 'Android JNI' : 'Browser Host Probe'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                      systemCompatible
                        ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-700 dark:text-emerald-300'
                        : 'bg-amber-500/15 border-amber-400/35 text-amber-800 dark:text-amber-200'
                    }`}
                  >
                    {systemCompatible ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5" />
                    )}
                    {systemCompatible ? 'Sistem Kompatibel' : 'Perlu Perhatian'}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                  {compatibilityItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className="artdesk-subcard rounded-xl p-2.5 flex items-center gap-2.5 min-w-0"
                      >
                        <span
                          className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 ${item.iconTint}`}
                        >
                          <Icon className="w-4 h-4" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[10.5px] text-slate-500 dark:text-slate-400 truncate">
                              {item.label}
                            </span>
                            {item.ok ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                            ) : (
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                            )}
                          </div>
                          <div className="font-semibold text-[11.5px] text-slate-900 dark:text-white truncate">
                            {item.value}
                          </div>
                          <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate">
                            {item.subValue}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {displayedAlternatives.length > 0 && (
                  <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11px] text-amber-900 dark:text-amber-100 space-y-1">
                    <div className="font-semibold">Alasan &amp; Solusi Kompatibilitas:</div>
                    <ul className="list-disc pl-4 space-y-0.5 opacity-90">
                      {displayedAlternatives.map((alt) => (
                        <li key={alt}>{alt}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>

              {showTechnicalDetails && (
                <>
                  {/* Separated 6-Test Runtime Verification Suite */}
                  <section className="artdesk-card rounded-2xl overflow-hidden text-xs">
                <div className="p-4 sm:px-4.5 border-b border-slate-200 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-indigo-500/18 border border-indigo-400/30 flex items-center justify-center shrink-0 mt-0.5">
                      <ShieldCheck className="w-4 h-4 text-indigo-500 dark:text-indigo-300" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
                        Pengujian Komponen Runtime (6 Uji Terpisah)
                      </h3>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                        {selfTestSuite
                          ? `${selfTestSuite.environment === 'android_native' ? 'Android Native JNI' : 'Web Preview'} · ${selfTestSuite.passedCount} PASSED · ${selfTestSuite.failedCount} FAILED · ${selfTestSuite.unsupportedCount} UNSUPPORTED`
                          : 'Menjalankan pemeriksaan awal komponen...'}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => executeComponentTests()}
                    disabled={busy}
                    className="artdesk-btn-primary h-8 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5 shrink-0" />
                    Jalankan Pengujian
                  </button>
                </div>
                <div className="divide-y divide-slate-200 dark:divide-blue-400/15">
                  {(selfTestSuite?.results ?? []).map((result) => (
                    <div
                      key={result.id}
                      className="p-3.5 sm:px-4.5 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-2">
                          <span>{result.name}</span>
                          <span className="font-mono text-[10px] font-normal text-slate-500 dark:text-slate-400 tabular-nums">
                            {result.componentId} · {result.durationMs}ms
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                          {result.detail}
                        </p>
                        {(result.binaryPath ||
                          result.elfArchitecture ||
                          result.dependencyStatus ||
                          result.exitCode != null ||
                          result.runtimeVersion ||
                          result.stderr) && (
                          <div className="mt-1 p-2 rounded-lg bg-slate-100/80 dark:bg-[#060d24]/80 border border-slate-200/80 dark:border-blue-400/15 font-mono text-[10px] space-y-0.5 text-slate-600 dark:text-slate-300 break-all">
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                              {result.abiArchitecture && <span>ABI: {result.abiArchitecture}</span>}
                              {result.elfArchitecture && <span>ELF: {result.elfArchitecture}</span>}
                              {typeof result.executablePermission === 'boolean' && (
                                <span>Exec: {result.executablePermission ? 'YES (+x)' : 'NO'}</span>
                              )}
                              {result.exitCode != null && <span>Exit: {result.exitCode}</span>}
                              {result.runtimeVersion && <span>Ver: {result.runtimeVersion}</span>}
                              {result.executionMode && <span>Mode: {result.executionMode}</span>}
                            </div>
                            {result.binaryPath && <div>Path: {result.binaryPath}</div>}
                            {result.dependencyStatus && <div>Deps: {result.dependencyStatus}</div>}
                            {result.selinuxBlocked && (
                              <div className="text-rose-600 dark:text-rose-300 font-semibold">
                                SELinux W^X / error=13 (EACCES) terdeteksi.
                              </div>
                            )}
                            {result.mountNoExec && (
                              <div className="text-rose-600 dark:text-rose-300 font-semibold">
                                Partisi mount noexec terdeteksi.
                              </div>
                            )}
                            {result.stderr && (
                              <div className="text-rose-600 dark:text-rose-300 whitespace-pre-wrap">
                                stderr: {result.stderr}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold whitespace-nowrap shrink-0 ${TEST_STATUS_STYLE[result.status]}`}
                      >
                        {result.status}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              {/* 13-Step Live Zero-Config Installation Pipeline */}
              <section className="artdesk-card rounded-2xl p-4 sm:p-4.5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
                      Pipeline Instalasi Otomatis (13 Tahap)
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Tekan <strong>Install Runtime</strong> untuk menjalankan deteksi perangkat, validasi repositori bawaan, dan health check tanpa input manual.
                    </p>
                  </div>
                  {preflight && (
                    <button
                      type="button"
                      onClick={() => void runBootstrap('repair')}
                      disabled={busy}
                      className="h-7.5 px-2.5 rounded-lg text-[11px] font-medium text-sky-600 dark:text-sky-300 hover:bg-blue-500/12 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" /> Cek Ulang
                    </button>
                  )}
                </div>

                <div className="divide-y divide-slate-200/80 dark:divide-blue-400/15">
                  {steps.map((step) => (
                    <div key={step.id} className="py-2.5 flex items-start gap-3 text-xs">
                      <span className="mt-0.5 shrink-0">
                        {step.status === 'passed' && (
                          <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                        )}
                        {step.status === 'running' && (
                          <Loader2 className="w-4 h-4 text-sky-400 animate-spin" />
                        )}
                        {step.status === 'blocked' && (
                          <AlertTriangle className="w-4 h-4 text-amber-500" />
                        )}
                        {step.status === 'failed' && (
                          <XCircle className="w-4 h-4 text-rose-500" />
                        )}
                        {step.status === 'pending' && (
                          <span className="w-4 h-4 rounded-full border border-slate-400/50 inline-block" />
                        )}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 mr-1.5">
                            {String(step.id).padStart(2, '0')}.
                          </span>
                          {step.label}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                          {step.detail}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>

              {/* Runtime Execution & Error Log */}
              <section className="artdesk-card rounded-2xl p-4 sm:p-4.5 space-y-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
                    Log Eksekusi &amp; Error Runtime
                  </h3>
                  {operationLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOperationLogs([])}
                      className="text-[11px] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                    >
                      Bersihkan Log
                    </button>
                  )}
                </div>
                {operationLogs.length === 0 ? (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Belum ada aktivitas runtime pada sesi ini. Jalankan <strong>Install Runtime</strong>, <strong>Repair Runtime</strong>, <strong>Update Runtime</strong>, atau <strong>Validate</strong>.
                  </p>
                ) : (
                  <div className="max-h-44 overflow-y-auto nexora-scrollbar rounded-xl bg-slate-950/70 border border-blue-400/15 divide-y divide-white/5 font-mono text-[10.5px]">
                    {operationLogs.map((log) => (
                      <div key={log.id} className="px-3 py-1.5 flex items-start gap-2.5">
                        <span className="text-slate-400 shrink-0 tabular-nums">{log.time}</span>
                        <span
                          className={`font-semibold shrink-0 w-11 ${
                            log.level === 'ERROR'
                              ? 'text-rose-400'
                              : log.level === 'WARN'
                                ? 'text-amber-300'
                                : 'text-sky-300'
                          }`}
                        >
                          {log.level}
                        </span>
                        <span className="text-slate-100 break-words min-w-0 flex-1">{log.message}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

                  <AndroidRuntimeAuditPanel />
                </>
              )}
            </>
          )}

          {activeTab === 'components' && (
            <BuiltInComponentsPanel
              gpu={gpu}
              activeArch={activeRuntimeArch}
              dynamicComponents={activeEngineComponents}
              manifestFileName={dynamicManifest.manifestFile}
              verifiedIds={nativeSnapshot?.verifiedComponentIds ?? persisted.componentsInstalled}
              failedIds={failedComponentIds}
              activeState={persisted.state}
              busy={busy}
              onDownloadComponent={(componentId) => void handleDownloadComponent(componentId)}
              onRepairRuntime={() => void runBootstrap('repair')}
            />
          )}

          {activeTab === 'exe' && (
            <div className="space-y-4">
              <ArchitectureMatrixCard
                activeAbi={activeRuntimeArch.activeAbi}
                hostCompatible={hostIsAndroidArm64 || (isArmv7Mode && archBreakdown.source === 'android_native_jni')}
                guestReady={canOpenRuntime}
                translationAvailable={
                  persisted.state === 'READY' && displayedVerifiedCount >= displayedRequiredTotal
                }
              />
              <WindowsExeLauncherTab
                runtimeReady={canOpenRuntime}
                autoGraphicsMode={autoContainerGfxMode}
                lowMemoryMode={isLowMemory}
              />
            </div>
          )}

          {activeTab === 'licenses' && <LicensesAndAttributionPanel />}
        </div>

        {/* Dynamic Architecture Bottom Status Bar */}
        <div className="px-3 sm:px-4 py-1.5 border-t border-slate-200 dark:border-indigo-300/20 bg-white/80 dark:bg-[#050b1f]/90 flex items-center justify-between gap-2 text-[10.5px] font-mono text-slate-600 dark:text-sky-200/85 shrink-0">
          <span className="truncate">{activeRuntimeArch.bottomBarLabel}</span>
          <span className="truncate opacity-80">Manifest: {dynamicManifest.manifestFile}</span>
        </div>

        {/* Android Kotlin, License & CI Source Strip (shown only when technical details expanded) */}
        {onOpenSourceFile && showTechnicalDetails && (
          <div className="px-3 sm:px-4 py-2 border-t border-slate-200 dark:border-indigo-300/20 bg-white/75 dark:bg-[#050b1f]/85 flex items-center gap-1.5 overflow-x-auto nexora-scrollbar shrink-0">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap mr-1 shrink-0">
              Engine Source &amp; CI:
            </span>
            {RUNTIME_SOURCE_SHORTCUTS.map((item) => (
              <button
                key={item.path}
                type="button"
                onClick={() => onOpenSourceFile(item.path)}
                className="h-6 px-2 rounded-md border border-slate-300 dark:border-indigo-400/25 bg-white dark:bg-[#0b1538] hover:bg-blue-500/15 text-[10.5px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
              >
                {item.label}
                <ArrowUpRight className="w-3 h-3 opacity-70" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Desktop / Landscape Inline ArtDesk AI Assistant Panel */}
      {assistantOpen && (
        <div className="hidden lg:block w-[272px] xl:w-[292px] shrink-0 h-full overflow-hidden">
          <ArtDeskAssistantPanel
            {...assistantProps}
            onClose={() => setAssistantOpen(false)}
          />
        </div>
      )}

      {/* Narrow / Portrait Overlay Drawer for ArtDesk AI Assistant */}
      {mobileAssistantOpen && (
        <div className="lg:hidden absolute inset-0 z-30 flex justify-end">
          <button
            type="button"
            aria-label="Tutup latar panel asisten"
            onClick={() => setMobileAssistantOpen(false)}
            className="flex-1 bg-slate-950/55 backdrop-blur-[2px]"
          />
          <div className="w-[min(300px,86%)] h-full shadow-2xl">
            <ArtDeskAssistantPanel
              {...assistantProps}
              onClose={() => setMobileAssistantOpen(false)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
