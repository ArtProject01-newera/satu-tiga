import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BatteryCharging,
  Box,
  CheckCircle2,
  Copy,
  Download,
  Gauge,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  Shield,
  ShieldCheck,
  SlidersHorizontal,
  Wrench,
} from 'lucide-react';
import { getSourceProjectStats } from '../../../data/androidProject';
import { RUNTIME_BACKENDS } from '../../../data/desktopApps';
import type {
  AnimationQuality,
  AppId,
  DesktopSettings,
  PerformanceProfile,
} from '../../../data/types';
import {
  loadGraphicsPreference,
  probeBrowserMemoryGb,
  saveGraphicsPreference,
  type GraphicsPreference,
} from '../../../utils/gpuManager';
import { probeBrowserGpu } from '../../../utils/gpuProbe';
import {
  BOX64_STATUS_META,
  buildRuntimeValidationSuite,
  type Box64SmartStatus,
  type Box64ValidationInput,
  type Box64ValidationResult,
} from '../../../utils/box64SmartValidator';
import {
  buildManagedRuntimeComponents,
  resolveSmartSetupAction,
  savePersistedSmartSetupState,
} from '../../../utils/smartSetupAction';
import {
  buildDependencyTree,
  detectActualRuntimeArchitecture,
  formatArchDebugLogs,
  getEmbeddedManifestForAbi,
  loadRuntimeManifestForAbi,
  type DependencyTreeNode,
  type DynamicRuntimeManifest,
} from '../../../utils/dynamicRuntimeManifest';
import {
  buildDiagnosticExportReport,
  createStructuredDiagnosticLog,
  downloadDiagnosticReportFile,
  formatStructuredLogsText,
  type StructuredDiagnosticLog,
} from '../../../utils/runtimeDiagnosticLog';
import { Box64SmartValidatorCard } from './Box64SmartValidatorCard';
import { RuntimeComponentsManageView } from './RuntimeComponentsManageView';
import {
  SettingsCard,
  SettingsRow,
  SettingsSegmented,
  SettingsToggle,
} from './SettingsPrimitives';

interface AdvancedProps {
  settings: DesktopSettings;
  batteryPercent: number | null;
  batteryCharging: boolean;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onApplyPerformanceProfile: (profile: PerformanceProfile) => void;
  onOptimizeMemory: () => void;
  onLaunchApp: (appId: AppId, initialPath?: string) => void;
  onExportZip: () => void;
  onOpenLockscreen: () => void;
  onOpenInitialSetup?: () => void;
  optimizeFeedback: string | null;
}

function DependencyTreeRow({ node, depth }: { node: DependencyTreeNode; depth: number }) {
  const badge = node.displayBadge;
  const statusCls =
    badge === 'INSTALLED'
      ? 'text-emerald-600 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
      : badge === 'FAILED'
        ? 'text-rose-600 dark:text-rose-300 border-rose-500/30 bg-rose-500/10'
        : badge === 'SYSTEM'
          ? 'text-sky-600 dark:text-sky-300 border-sky-500/30 bg-sky-500/10'
          : badge === 'CI PENDING'
            ? 'text-violet-600 dark:text-violet-300 border-violet-500/30 bg-violet-500/10'
            : badge === 'OPTIONAL · NOT INSTALLED'
              ? 'text-slate-600 dark:text-slate-300 border-slate-400/30 bg-slate-500/10'
              : badge === 'NOT AVAILABLE'
                ? 'text-orange-600 dark:text-orange-300 border-orange-500/30 bg-orange-500/10'
                : 'text-amber-600 dark:text-amber-300 border-amber-500/30 bg-amber-500/10';
  const availableLabel =
    node.availableVersion ||
    (node.status === 'INSTALLED'
      ? 'terpasang'
      : node.isSystemBackend
        ? 'system'
        : node.isCiPending
          ? 'CI pending'
          : node.hasOfficialArtifact
            ? 'tersedia'
            : 'belum tersedia');
  return (
    <div className="space-y-1">
      <div
        className="flex flex-wrap items-center justify-between gap-2 py-0.5"
        style={{ paddingLeft: `${depth * 14}px` }}
      >
        <div className="min-w-0 flex flex-col">
          <div className="flex flex-wrap items-center gap-1.5">
            {depth > 0 && <span className="text-slate-400">└─</span>}
            <span className="text-slate-900 dark:text-slate-100 font-semibold">{node.id}</span>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              ({node.installedVersion || 'none'} / {availableLabel})
            </span>
            {node.packageAbi && (
              <span className="text-[9.5px] px-1 rounded border border-slate-400/30 bg-slate-500/10 text-slate-600 dark:text-slate-300">
                {node.packageAbi}
              </span>
            )}
            {node.isSystemBackend && badge !== 'SYSTEM' && (
              <span className="text-[9.5px] px-1 rounded border border-sky-400/30 bg-sky-500/10 text-sky-600 dark:text-sky-300">
                SYSTEM
              </span>
            )}
            {node.matchedId && (
              <span className="text-[9.5px] px-1 rounded border border-emerald-400/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300">
                ={node.matchedId}
              </span>
            )}
            {node.isCycle && <span className="text-[10px] text-rose-500 font-semibold">CYCLE</span>}
            {node.isMissing && <span className="text-[10px] text-rose-500 font-semibold">MISSING</span>}
          </div>
          {node.reasonNote && (
            <span
              className="text-[9.5px] font-sans text-slate-500 dark:text-slate-400 leading-tight"
              style={{ paddingLeft: depth > 0 ? '18px' : '0px' }}
            >
              {node.reasonNote}
            </span>
          )}
        </div>
        <span className={`px-1.5 py-0.5 rounded border text-[9.5px] font-semibold shrink-0 ${statusCls}`}>
          {badge}
        </span>
      </div>
      {node.children.map((child, idx) => (
        <DependencyTreeRow key={`${node.id}-${child.id}-${idx}`} node={child} depth={depth + 1} />
      ))}
    </div>
  );
}

export function RuntimePanel({
  settings,
  onUpdateSettings,
  onLaunchApp,
  onOpenInitialSetup,
}: AdvancedProps) {
  const isId = settings.language === 'id';
  const [gfxPref, setGfxPref] = useState<GraphicsPreference>(() => loadGraphicsPreference());
  const [diagMessage, setDiagMessage] = useState<string | null>(null);
  const [runtimeActionMsg, setRuntimeActionMsg] = useState<string | null>(null);
  const [runtimeLogs, setRuntimeLogs] = useState<StructuredDiagnosticLog[]>([]);
  const [box64Status, setBox64Status] = useState<Box64SmartStatus>('NEEDS_VALIDATION');
  const [box64Version, setBox64Version] = useState<string | null>(null);
  const [box64Result, setBox64Result] = useState<Box64ValidationResult | null>(null);
  const [box64InputSnapshot, setBox64InputSnapshot] = useState<Box64ValidationInput | null>(null);
  const [manageViewOpen, setManageViewOpen] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<string | null>(null);
  const gpu = useMemo(() => probeBrowserGpu(), []);
  const runtimeArch = useMemo(() => detectActualRuntimeArchitecture(), []);
  const isArmv7 = runtimeArch.activeAbi === 'armeabi-v7a';
  const embeddedManifest = useMemo(
    () => getEmbeddedManifestForAbi(runtimeArch.activeAbi),
    [runtimeArch.activeAbi]
  );
  const [loadedManifest, setLoadedManifest] = useState<DynamicRuntimeManifest | null>(null);
  const activeManifest =
    loadedManifest && loadedManifest.architecture === runtimeArch.activeAbi
      ? loadedManifest
      : embeddedManifest;

  useEffect(() => {
    let cancelled = false;
    void loadRuntimeManifestForAbi(runtimeArch.activeAbi).then((res) => {
      if (!cancelled && res.ok && res.manifest) {
        setLoadedManifest(res.manifest);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [runtimeArch.activeAbi]);

  const pushRuntimeLog = useCallback(
    (
      level: 'INFO' | 'WARN' | 'ERROR',
      message: string,
      meta?: {
        componentName?: string;
        componentVersion?: string | null;
        binaryPath?: string | null;
        missingDependencies?: string[];
        errorCode?: string | null;
        cause?: string | null;
        remediation?: string | null;
      }
    ) => {
      const entry = createStructuredDiagnosticLog({
        level,
        message,
        componentName: meta?.componentName ?? 'runtime-engine',
        deviceArch: runtimeArch.activeAbi,
        componentVersion: meta?.componentVersion ?? null,
        binaryPath: meta?.binaryPath ?? null,
        missingDependencies: meta?.missingDependencies ?? [],
        errorCode: meta?.errorCode ?? null,
        cause: meta?.cause ?? null,
        remediation: meta?.remediation ?? null,
      });
      setRuntimeLogs((prev) => [entry, ...prev].slice(0, 40));
    },
    [runtimeArch.activeAbi]
  );

  const handleBox64StatusChange = useCallback((status: Box64SmartStatus, version: string | null) => {
    setBox64Status(status);
    setBox64Version(version);
  }, []);

  const handleBox64ResultChange = useCallback(
    (result: Box64ValidationResult | null, input: Box64ValidationInput) => {
      setBox64Result(result);
      setBox64InputSnapshot(input);
    },
    []
  );

  const bridgeAvailable =
    typeof window !== 'undefined' && Boolean(window.NexoraAndroidBridge);

  const [runtimeEventTick, setRuntimeEventTick] = useState(0);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onState = () => setRuntimeEventTick((t) => t + 1);
    window.addEventListener('nexora:runtime-state', onState);
    return () => window.removeEventListener('nexora:runtime-state', onState);
  }, []);

  const nativeSnapshot = useMemo(() => {
    try {
      const raw = typeof window !== 'undefined' ? window.NexoraAndroidBridge?.getRuntimeSnapshotJson?.() : null;
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }, [runtimeActionMsg, manageFeedback, runtimeEventTick]);

  const storageBytes = Number(nativeSnapshot?.storageUsedBytes) || 0;
  const downloadedBytes = Number(nativeSnapshot?.downloadedBytes) || 0;
  const totalBytes = Number(nativeSnapshot?.totalBytes) || 0;
  const verifiedIds: string[] = Array.isArray(nativeSnapshot?.verifiedComponentIds)
    ? nativeSnapshot.verifiedComponentIds
    : [];
  const failedIds: string[] = Array.isArray(nativeSnapshot?.failedComponentIds)
    ? nativeSnapshot.failedComponentIds
    : [];

  const rawNativeState = String(nativeSnapshot?.state || '').toUpperCase();
  const runtimeStatusLabel: string =
    rawNativeState === 'READY' && verifiedIds.length > 0
      ? 'INSTALLED'
      : rawNativeState === 'DOWNLOADING'
        ? 'DOWNLOADING'
        : rawNativeState === 'VERIFYING'
          ? 'VERIFYING'
          : rawNativeState === 'INSTALLING'
            ? 'INSTALLING'
            : rawNativeState === 'CONFIGURING'
              ? 'CONFIGURING'
              : rawNativeState === 'TESTING'
                ? 'TESTING'
                : rawNativeState === 'VERIFIED' || rawNativeState === 'INSTALLED'
                  ? 'INSTALLED'
                  : rawNativeState === 'FAILED' ||
                      rawNativeState === 'ERROR' ||
                      rawNativeState === 'CHECKSUM_FAILED' ||
                      rawNativeState === 'DOWNLOAD_FAILED' ||
                      rawNativeState === 'INSTALLATION_FAILED' ||
                      rawNativeState === 'DEVICE_UNSUPPORTED'
                    ? 'FAILED'
                    : 'NOT INSTALLED';

  const wineComponentId = isArmv7 ? 'wine-arm32' : 'wine-arm64';
  const wineStatusLabel = failedIds.includes(wineComponentId)
    ? 'FAILED'
    : verifiedIds.includes(wineComponentId)
      ? 'INSTALLED'
      : 'NOT INSTALLED';
  const box64InstallLabel = isArmv7
    ? 'N/A (ARMv7)'
    : failedIds.includes('box64-dynarec')
      ? 'FAILED'
      : verifiedIds.includes('box64-dynarec')
        ? BOX64_STATUS_META[box64Status].shortLabel
        : 'NOT INSTALLED';
  const adapterStatusLabel = isArmv7
    ? 'ARMv7 (No Box64)'
    : !verifiedIds.includes('box64-dynarec')
      ? 'NOT INSTALLED'
      : box64Status === 'VALIDATED'
        ? 'VALIDATED'
        : box64Status === 'FAILED'
          ? 'FAILED'
          : 'VALIDATION REQUIRED';

  const smartAction = useMemo(
    () =>
      resolveSmartSetupAction({
        nativeSnapshot,
        box64Status,
        bridgeAvailable,
        targetAbi: runtimeArch.activeAbi,
      }),
    [nativeSnapshot, box64Status, bridgeAvailable, runtimeArch.activeAbi]
  );

  const managedComponents = useMemo(
    () =>
      buildManagedRuntimeComponents({
        nativeSnapshot,
        box64Status,
        box64Version,
        targetAbi: runtimeArch.activeAbi,
      }),
    [nativeSnapshot, box64Status, box64Version, runtimeArch.activeAbi]
  );

  const dependencyTree = useMemo(
    () =>
      buildDependencyTree(activeManifest, {
        verifiedIds,
        failedIds,
        componentStates: nativeSnapshot?.componentStates,
        installedVersions: {
          'box64-dynarec':
            box64Version || nativeSnapshot?.componentStates?.['box64-dynarec']?.version || null,
          [wineComponentId]:
            nativeSnapshot?.componentStates?.[wineComponentId]?.version ??
            managedComponents.find((c) => c.componentIdForBridge === wineComponentId)?.version ??
            null,
          'mesa-turnip':
            nativeSnapshot?.componentStates?.['mesa-turnip-adreno']?.version ??
            nativeSnapshot?.componentStates?.['mesa-turnip']?.version ??
            null,
          'dxvk-vulkan': nativeSnapshot?.componentStates?.['dxvk-vulkan']?.version ?? null,
          'vkd3d-proton': nativeSnapshot?.componentStates?.['vkd3d-proton']?.version ?? null,
          'mesa-fallback': nativeSnapshot?.componentStates?.['mesa-fallback']?.version ?? null,
        },
      }),
    [activeManifest, verifiedIds, failedIds, nativeSnapshot, box64Version, wineComponentId, managedComponents]
  );

  const validationSuite = useMemo(() => {
    const effectiveInput: Box64ValidationInput = box64InputSnapshot ?? {
      bridgeAvailable,
      nativeSnapshot,
      deviceReport: null,
      nativeValidationReport: null,
      box64Version,
      box64Sha256: box64Result?.box64Sha256 ?? null,
      box64TestStatus: null,
      wineTestStatus: null,
      graphicsPreference: gfxPref,
      runtimeIsolationEnabled: settings.runtimeIsolationEnabled,
      httpsOnlyDownloads: settings.httpsOnlyDownloads,
    };
    return buildRuntimeValidationSuite(effectiveInput, box64Result ?? undefined);
  }, [
    box64InputSnapshot,
    box64Result,
    bridgeAvailable,
    nativeSnapshot,
    box64Version,
    gfxPref,
    settings.runtimeIsolationEnabled,
    settings.httpsOnlyDownloads,
  ]);

  useEffect(() => {
    const lines = formatArchDebugLogs(runtimeArch, activeManifest);
    setRuntimeLogs((prev) => {
      if (prev.some((l) => l.message.startsWith('[ARCH] Hardware ABI:'))) return prev;
      const entries = lines.map((message) =>
        createStructuredDiagnosticLog({
          level: 'INFO',
          message,
          componentName: 'arch-detector',
          deviceArch: runtimeArch.activeAbi,
        })
      );
      return [...entries, ...prev].slice(0, 40);
    });
  }, [runtimeArch, activeManifest]);

  useEffect(() => {
    const now = new Date().toISOString();
    savePersistedSmartSetupState({
      buttonState: smartAction.state,
      verifiedComponentIds: verifiedIds,
      box64Validated: box64Status === 'VALIDATED',
      completedAtIso: smartAction.wizardCompleted ? now : null,
      updatedAtIso: now,
    });
  }, [smartAction.state, smartAction.wizardCompleted, verifiedIds.join(','), box64Status]);

  const triggerRuntimeAction = (action: 'update' | 'repair' | 'reinstall') => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge) {
      const started =
        action === 'update'
          ? bridge.updateBuiltInRuntime?.()
          : action === 'repair'
            ? bridge.repairBuiltInRuntime?.()
            : bridge.installBuiltInRuntime?.();
      if (started) {
        const msg =
          action === 'update'
            ? 'Memeriksa pembaruan komponen dari repositori resmi...'
            : action === 'repair'
              ? 'Menjalankan perbaikan non-destruktif komponen runtime (data pengguna tetap aman)...'
              : 'Menjalankan pemasangan ulang komponen runtime...';
        setRuntimeActionMsg(msg);
        pushRuntimeLog('INFO', msg, { componentName: `runtime-${action}` });
        return;
      }
    }
    const msg =
      action === 'update'
        ? `Check Updates: belum ada rilis binary resmi ${runtimeArch.activeAbi} dengan SHA-256 valid di manifest ${runtimeArch.manifestFileName}.`
        : action === 'repair'
          ? `Repair Installation membutuhkan komponen terpasang di APK Android 10+ ${runtimeArch.shortLabel}. Data prefix pengguna tetap aman.`
          : `Reinstall Components membutuhkan paket binary resmi ${runtimeArch.activeAbi} (HTTPS + SHA-256 valid) dari CI.`;
    setRuntimeActionMsg(msg);
    pushRuntimeLog('WARN', msg, {
      componentName: `runtime-${action}`,
      errorCode: action === 'update' ? 'NO_PUBLISHED_RELEASE' : 'NATIVE_BRIDGE_REQUIRED',
      cause:
        action === 'update'
          ? `Manifest ${runtimeArch.manifestFileName} belum memiliki URL/SHA-256 artefak Android Bionic.`
          : 'Aksi native filesystem hanya tersedia di APK Android 10+.',
      remediation:
        action === 'update'
          ? 'Tunggu publikasi artefak CI resmi lalu jalankan Check Updates lagi.'
          : `Buka NEXORA melalui APK Android 10+ ${runtimeArch.shortLabel}.`,
    });
  };

  const handlePrefChange = (pref: GraphicsPreference) => {
    setGfxPref(pref);
    saveGraphicsPreference(pref);
    setDiagMessage(
      isId
        ? `Preferensi backend grafis disimpan: ${pref.toUpperCase()}.`
        : `Graphics backend preference saved: ${pref.toUpperCase()}.`
    );
  };

  const buildCurrentDiagnosticReport = () =>
    buildDiagnosticExportReport({
      runtimeStatus: runtimeStatusLabel,
      targetAbi: runtimeArch.activeAbi,
      manifestFile: runtimeArch.manifestFileName,
      bridgeAvailable,
      wineStatus: wineStatusLabel,
      box64Status: box64InstallLabel,
      translationAdapterStatus: adapterStatusLabel,
      box64Version,
      box64Sha256: box64Result?.box64Sha256 ?? null,
      binaryPath: box64Result?.binaryPath ?? null,
      dependencyTree,
      validationSuite,
      downloadedBytes,
      storageUsedBytes: storageBytes,
      graphicsPreference: gfxPref,
      hostWebGl: `${gpu.apiDetected} · ${gpu.renderer}`,
      isolationEnabled: settings.runtimeIsolationEnabled,
      httpsOnly: settings.httpsOnlyDownloads,
      logs: runtimeLogs,
    });

  const handleCopyDiag = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(buildCurrentDiagnosticReport(), null, 2));
      setDiagMessage(isId ? 'Laporan diagnostik runtime disalin.' : 'Runtime diagnostic JSON copied.');
    } catch {
      setDiagMessage(isId ? 'Clipboard tidak tersedia.' : 'Clipboard unavailable.');
    }
  };

  const handleCopyLogs = async () => {
    try {
      await navigator.clipboard.writeText(formatStructuredLogsText(runtimeLogs));
      setDiagMessage(isId ? 'Log error terstruktur disalin ke clipboard.' : 'Structured logs copied.');
    } catch {
      setDiagMessage(isId ? 'Clipboard tidak tersedia.' : 'Clipboard unavailable.');
    }
  };

  const handleExportReport = () => {
    const ok = downloadDiagnosticReportFile(buildCurrentDiagnosticReport());
    setDiagMessage(
      ok
        ? isId
          ? 'Laporan diagnostik JSON diekspor.'
          : 'Diagnostic report JSON exported.'
        : isId
          ? 'Gagal mengekspor laporan di lingkungan ini.'
          : 'Failed to export diagnostic report.'
    );
  };

  const handleSmartSetupAction = () => {
    switch (smartAction.state) {
      case 'NOT_INSTALLED':
        if (onOpenInitialSetup) {
          onOpenInitialSetup();
        } else {
          onLaunchApp('runtime');
        }
        break;
      case 'DOWNLOADING':
        onLaunchApp('runtime');
        break;
      case 'DOWNLOADED_NOT_CONFIGURED':
        if (onOpenInitialSetup) {
          onOpenInitialSetup();
        } else {
          onLaunchApp('runtime');
        }
        break;
      case 'READY_MANAGED':
        setManageFeedback(null);
        setManageViewOpen(true);
        break;
      case 'COMPONENT_ERROR':
        triggerRuntimeAction('repair');
        break;
    }
  };

  const handleValidateAllRuntime = () => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.validateBuiltInRuntime?.()) {
      const msg = isId
        ? 'Validasi penuh seluruh komponen runtime dimulai pada backend native Android...'
        : 'Full runtime validation started on native Android backend...';
      setManageFeedback(msg);
      pushRuntimeLog('INFO', msg);
      return;
    }
    const msg = isId
      ? `Validasi binary native hanya dapat dijalankan pada APK Android 10+ ${runtimeArch.shortLabel}.`
      : `Native binary validation requires the Android 10+ ${runtimeArch.shortLabel} APK.`;
    setManageFeedback(msg);
    pushRuntimeLog('WARN', msg);
  };

  const handleRepairManagedComponent = (componentId: string, componentName: string) => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.downloadComponentRuntime?.(componentId)) {
      const msg = isId
        ? `Mengunduh / memperbaiki ${componentName} (${componentId}) dari rilis resmi...`
        : `Downloading / repairing ${componentName} (${componentId}) from official release...`;
      setManageFeedback(msg);
      pushRuntimeLog('INFO', msg);
      return;
    }
    if (bridge?.repairBuiltInRuntime?.()) {
      const msg = isId
        ? `Menjalankan perbaikan runtime untuk ${componentName}...`
        : `Running runtime repair for ${componentName}...`;
      setManageFeedback(msg);
      pushRuntimeLog('INFO', msg);
      return;
    }
    const msg = isId
      ? `Pengunduhan & perbaikan ${componentName} membutuhkan APK Android 10+ ${runtimeArch.shortLabel} dengan SHA-256 valid.`
      : `Downloading & repairing ${componentName} requires the Android 10+ ${runtimeArch.shortLabel} APK with valid SHA-256.`;
    setManageFeedback(msg);
    pushRuntimeLog('WARN', msg);
  };

  const renderSmartButtonIcon = () => {
    if (smartAction.state === 'DOWNLOADING') {
      return <Loader2 className="w-3.5 h-3.5 animate-spin" />;
    }
    if (smartAction.state === 'READY_MANAGED') {
      return <SlidersHorizontal className="w-3.5 h-3.5" />;
    }
    if (smartAction.state === 'COMPONENT_ERROR') {
      return <Wrench className="w-3.5 h-3.5" />;
    }
    return <ArrowUpRight className="w-3.5 h-3.5" />;
  };

  if (manageViewOpen) {
    return (
      <RuntimeComponentsManageView
        isId={isId}
        components={managedComponents}
        bridgeAvailable={bridgeAvailable}
        archLabel={runtimeArch.shortLabel}
        manifestFileName={runtimeArch.manifestFileName}
        actionFeedback={manageFeedback}
        onBack={() => setManageViewOpen(false)}
        onValidateRuntime={handleValidateAllRuntime}
        onRepairComponent={handleRepairManagedComponent}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SettingsCard
        title={isId ? 'Informasi & Pengelolaan Runtime' : 'Runtime Information & Management'}
        icon={<Box className="w-4 h-4" />}
        action={
          <button
            type="button"
            onClick={handleSmartSetupAction}
            className={`h-8 px-3 rounded-xl text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${smartAction.buttonClass}`}
            title={smartAction.description}
          >
            {renderSmartButtonIcon()}
            <span>{isId ? smartAction.label : smartAction.labelEn}</span>
            {smartAction.state === 'DOWNLOADING' && smartAction.progressPercent !== null && (
              <span className="font-mono text-[10.5px] opacity-90 tabular-nums">
                {Math.round(smartAction.progressPercent)}%
              </span>
            )}
          </button>
        }
      >
        {smartAction.state === 'DOWNLOADING' && smartAction.progressPercent !== null && (
          <div className="mb-3.5 space-y-1">
            <div className="flex items-center justify-between text-[11px] text-sky-700 dark:text-sky-300">
              <span className="truncate">{smartAction.description}</span>
              <span className="font-mono tabular-nums font-semibold shrink-0 ml-2">
                {Math.round(smartAction.progressPercent)}%
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-sky-500 rounded-full transition-all duration-300"
                style={{ width: `${Math.max(4, Math.min(100, smartAction.progressPercent))}%` }}
              />
            </div>
          </div>
        )}
        {/* Runtime Health Overview */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs mb-3">
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Runtime Health</div>
            <div className={`font-mono font-semibold mt-0.5 ${runtimeStatusLabel === 'INSTALLED' ? 'text-emerald-600 dark:text-emerald-300' : runtimeStatusLabel === 'FAILED' ? 'text-rose-600 dark:text-rose-300' : 'text-amber-600 dark:text-amber-300'}`}>
              {runtimeStatusLabel}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Status Wine</div>
            <div className={`font-mono font-semibold mt-0.5 ${wineStatusLabel === 'INSTALLED' ? 'text-emerald-600 dark:text-emerald-300' : wineStatusLabel === 'FAILED' ? 'text-rose-600 dark:text-rose-300' : 'text-amber-600 dark:text-amber-300'}`}>
              {wineStatusLabel}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Status Box64</div>
            <div className={`font-mono font-semibold mt-0.5 ${box64InstallLabel === 'VALIDATED' ? 'text-emerald-600 dark:text-emerald-300' : box64InstallLabel === 'FAILED' ? 'text-rose-600 dark:text-rose-300' : 'text-amber-600 dark:text-amber-300'}`}>
              {box64InstallLabel}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Translation Adapter</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 text-[11px]">
              {adapterStatusLabel}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs mb-3.5">
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Target ABI</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
              {runtimeArch.activeAbi}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Download Progress</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {totalBytes > 0
                ? `${Math.min(100, Math.round((downloadedBytes / totalBytes) * 100))}% (${(downloadedBytes / (1024 * 1024)).toFixed(1)} / ${(totalBytes / (1024 * 1024)).toFixed(1)} MB)`
                : downloadedBytes > 0
                  ? `${(downloadedBytes / (1024 * 1024)).toFixed(1)} MB`
                  : '0% (0 B)'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Penyimpanan</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {storageBytes > 0 ? `${(storageBytes / (1024 * 1024)).toFixed(1)} MB` : '0 B'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Manifest</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 text-[11px] truncate">
              {runtimeArch.manifestFileName}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            onClick={() => triggerRuntimeAction('update')}
            className="h-8.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Check Updates
          </button>
          <button
            type="button"
            onClick={() => triggerRuntimeAction('repair')}
            className="h-8.5 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            Repair Installation
          </button>
          <button
            type="button"
            onClick={() => triggerRuntimeAction('reinstall')}
            className="h-8.5 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Reinstall Components
          </button>
          <button
            type="button"
            onClick={() => {
              handleValidateAllRuntime();
              setManageViewOpen(true);
            }}
            className="h-8.5 px-3 rounded-xl border border-sky-400/40 bg-sky-500/10 hover:bg-sky-500/20 text-sky-800 dark:text-sky-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Validate All
          </button>
        </div>

        {runtimeActionMsg && (
          <div className="mb-3 p-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-[11.5px] text-amber-900 dark:text-amber-100">
            {runtimeActionMsg}
          </div>
        )}

        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs mb-4">
          {RUNTIME_BACKENDS.filter((b) =>
            isArmv7 ? b.id !== 'box64-android-validator' && !b.name.toLowerCase().includes('box64') : true
          ).map((b) => {
            const isBox64 = b.id === 'box64-android-validator';
            const isWine = b.id === 'wine-android-contract';
            const box64Meta = BOX64_STATUS_META[box64Status];
            const manifestEntry = activeManifest.components.find((c) =>
              isBox64 ? c.id === 'box64-dynarec' : isWine ? c.id === wineComponentId : false
            );
            const installedVer = isBox64
              ? box64Version
              : isWine
                ? managedComponents.find((c) => c.componentIdForBridge === wineComponentId)?.version ?? null
                : null;
            const availableVer = manifestEntry?.version ?? null;
            return (
              <div key={b.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">{b.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                    {b.layer} · ABI {isArmv7 ? 'armeabi-v7a' : b.targetAbi} · {b.licenseRequirement}
                  </div>
                  {(isBox64 || isWine) && (
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
                      Installed: {installedVer || 'NOT INSTALLED'} · Available: {availableVer || 'Menunggu rilis CI'}
                    </div>
                  )}
                </div>
                {isBox64 ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold shrink-0 ${box64Meta.bgClass} ${box64Meta.borderClass} ${box64Meta.textClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${box64Meta.dotClass}`} />
                    {verifiedIds.includes('box64-dynarec') ? box64Meta.shortLabel : 'NOT INSTALLED'}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300 shrink-0">
                    {verifiedIds.includes(wineComponentId) && isWine
                      ? 'INSTALLED'
                      : isWine
                        ? 'NOT INSTALLED'
                        : b.statusLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>

        {/* 7-Check Runtime Validation Overview (A-G) */}
        {!isArmv7 && (
          <div className="mb-4 rounded-xl border border-slate-200/80 dark:border-blue-400/20 bg-slate-50/70 dark:bg-[#050b20]/70 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-900 dark:text-white">
                {isId ? 'Ringkasan Validasi Runtime (A–G)' : 'Runtime Validation Suite (A–G)'}
              </span>
              <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                PASS / FAIL / SKIP / NOT INSTALLED
              </span>
            </div>
            <div className="divide-y divide-slate-200/60 dark:divide-blue-400/10 text-[11px]">
              {validationSuite.map((item) => (
                <div key={item.code} className="py-1.5 flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-medium text-slate-800 dark:text-slate-100">
                      <span className="font-mono text-sky-500 mr-1.5">{item.code}.</span>
                      {item.label}
                    </div>
                    <div className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-snug">
                      {item.detail}
                    </div>
                    {item.status !== 'PASS' && (item.cause || item.remediation) && (
                      <div className="mt-0.5 pl-2 border-l border-blue-400/30 text-[10px] space-y-0.5">
                        {item.cause && (
                          <div className="text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-700 dark:text-slate-300">
                              {isId ? 'Penyebab: ' : 'Cause: '}
                            </span>
                            {item.cause}
                          </div>
                        )}
                        {item.remediation && (
                          <div className="text-sky-700 dark:text-sky-300">
                            <span className="font-semibold">
                              {isId ? 'Solusi: ' : 'Fix: '}
                            </span>
                            {item.remediation}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                  <span
                    className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded shrink-0 border ${
                      item.badgeLabel === 'PASS'
                        ? 'bg-emerald-500/12 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                        : item.badgeLabel === 'FAIL'
                          ? 'bg-rose-500/12 border-rose-500/30 text-rose-700 dark:text-rose-300'
                          : 'bg-amber-500/12 border-amber-500/30 text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {item.badgeLabel}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {!isArmv7 ? (
          <Box64SmartValidatorCard
            settings={settings}
            nativeSnapshot={nativeSnapshot}
            graphicsPreference={gfxPref}
            sessionLogs={runtimeLogs}
            onUpdateSettings={onUpdateSettings}
            onUpdateGraphicsPreference={handlePrefChange}
            onLog={pushRuntimeLog}
            onStatusChange={handleBox64StatusChange}
            onResultChange={handleBox64ResultChange}
            onReinstallComponents={() => triggerRuntimeAction('reinstall')}
            onOpenRuntimeInstaller={() => onLaunchApp('runtime')}
          />
        ) : (
          <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/30 text-[11.5px] text-sky-900 dark:text-sky-100 leading-relaxed">
            {isId
              ? 'Mode ARMv7 32-bit aktif: menggunakan manifest runtime-armv7.json (Wine 32-bit & Box86 opsional). Komponen dan validator Box64 (ARM64) tidak ditampilkan dan tidak akan diunduh.'
              : 'ARMv7 32-bit mode active: using runtime-armv7.json manifest (Wine 32-bit & optional Box86). Box64 (ARM64) components and validator are excluded.'}
          </div>
        )}
      </SettingsCard>

      {/* Dependency Tree Card */}
      <SettingsCard
        title={isId ? `Dependency Tree (${runtimeArch.manifestFileName})` : `Dependency Tree (${runtimeArch.manifestFileName})`}
        icon={<Shield className="w-4 h-4" />}
      >
        <div className="space-y-2.5 text-xs">
          <div className="font-mono text-[10.5px] text-slate-600 dark:text-slate-300">
            {isId ? 'Urutan instalasi topologis' : 'Topological install order'}:{' '}
            <span className="text-sky-600 dark:text-sky-300">
              {dependencyTree.orderedIds.join(' → ') || 'none'}
            </span>
            {!dependencyTree.valid && (
              <span className="ml-2 text-rose-500 font-semibold">[INVALID GRAPH]</span>
            )}
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-blue-400/20 bg-slate-50/70 dark:bg-[#050b20]/70 p-3 space-y-1.5 font-mono text-[11px]">
            {dependencyTree.roots.map((root) => (
              <DependencyTreeRow key={root.id} node={root} depth={0} />
            ))}
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400 leading-relaxed">
            {isId
              ? 'Catatan: mesa-fallback memakai backend Vulkan/OpenGL ES sistem Android (tanpa arsip CI terpisah). Komponen bertanda OPTIONAL (mesa-turnip/mesa-turnip-adreno, dxvk-vulkan, vkd3d-proton) tidak otomatis dipasang atau belum dibangun di CI.'
              : 'Note: mesa-fallback uses the Android system Vulkan/OpenGL ES backend (no separate CI archive). OPTIONAL components (mesa-turnip/mesa-turnip-adreno, dxvk-vulkan, vkd3d-proton) are not auto-installed or not yet built in CI.'}
          </p>
        </div>
      </SettingsCard>

      <SettingsCard
        title={isId ? 'Detailed Error Logs & Diagnostik' : 'Detailed Error Logs & Diagnostics'}
        icon={<AlertTriangle className="w-4 h-4" />}
        action={
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={handleCopyLogs}
              className="h-7.5 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Copy className="w-3 h-3" />
              Copy Logs
            </button>
            <button
              type="button"
              onClick={handleExportReport}
              className="h-7.5 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <Download className="w-3 h-3" />
              Export Diagnostic Report
            </button>
          </div>
        }
      >
        {runtimeLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? 'Belum ada log aktivitas runtime pada sesi ini. Gunakan Check Updates, Repair Installation, Reinstall Components, atau Validate All.'
              : 'No runtime activity logs in this session yet.'}
          </p>
        ) : (
          <div className="max-h-56 overflow-y-auto nexora-scrollbar rounded-xl bg-slate-950/80 border border-blue-400/15 divide-y divide-white/5 font-mono text-[10.5px]">
            {runtimeLogs.map((log) => (
              <div key={log.id} className="px-3 py-2 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-slate-400 shrink-0 tabular-nums">{log.timestamp}</span>
                  <span className={log.level === 'ERROR' ? 'text-rose-400 font-semibold' : log.level === 'WARN' ? 'text-amber-300 font-semibold' : 'text-sky-300 font-semibold'}>
                    {log.level}
                  </span>
                  <span className="text-slate-300">[{log.componentName}]</span>
                  <span className="text-slate-400">{log.deviceArch}</span>
                  {log.componentVersion && <span className="text-slate-400">v{log.componentVersion}</span>}
                  {log.errorCode && <span className="text-rose-300">{log.errorCode}</span>}
                </div>
                <div className="text-slate-100 break-words">{log.message}</div>
                {(log.binaryPath || log.missingDependencies.length > 0 || log.cause || log.remediation) && (
                  <div className="text-[10px] text-slate-400 space-y-0.5 pl-2 border-l border-blue-400/30">
                    {log.binaryPath && <div>Path: {log.binaryPath}</div>}
                    {log.missingDependencies.length > 0 && <div>Missing: {log.missingDependencies.join(', ')}</div>}
                    {log.cause && <div>Cause: {log.cause}</div>}
                    {log.remediation && <div className="text-sky-300">Fix: {log.remediation}</div>}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </SettingsCard>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Backend Grafis & Diagnostik' : 'Graphics Backend & Diagnostics'}
          icon={<Activity className="w-4 h-4" />}
        >
          <div className="space-y-3">
            <SettingsRow
              title={isId ? 'Prioritas API Grafis' : 'Preferred Graphics API'}
              description={`Host WebGL: ${gpu.apiDetected}`}
              right={
                <SettingsSegmented<GraphicsPreference>
                  options={[
                    { id: 'auto', label: 'Auto' },
                    { id: 'vulkan', label: 'Vulkan' },
                    { id: 'opengles', label: 'GLES' },
                  ]}
                  value={gfxPref}
                  onChange={handlePrefChange}
                />
              }
            />
            <div className="text-[11px] font-mono text-slate-600 dark:text-slate-300 p-3 rounded-xl bg-slate-100/70 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/20 break-words">
              {gpu.renderer}
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={handleCopyDiag}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <Copy className="w-3.5 h-3.5" />
                {isId ? 'Salin Diagnostik JSON' : 'Copy Diagnostics JSON'}
              </button>
              <button
                type="button"
                onClick={() => onLaunchApp('gpu')}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5"
              >
                {isId ? 'Buka GPU Inspector' : 'Open GPU Inspector'}
              </button>
            </div>
            {diagMessage && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{diagMessage}</p>
            )}
          </div>
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Kebijakan Lingkungan Runtime' : 'Runtime Environment Policy'}
          icon={<ShieldCheck className="w-4 h-4" />}
        >
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            <SettingsRow
              title={isId ? 'Isolasi Prefix filesDir' : 'Isolated filesDir Prefix'}
              description={isId ? 'Pisahkan data runtime dari penyimpanan utama.' : 'Separate runtime data from main storage.'}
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
              title={isId ? 'Unduhan Resmi HTTPS Saja' : 'HTTPS-Only Official Sources'}
              description={isId ? 'Wajib verifikasi checksum SHA-256.' : 'Requires SHA-256 checksum verification.'}
              right={
                <SettingsToggle
                  checked={settings.httpsOnlyDownloads}
                  onChange={() =>
                    onUpdateSettings({ httpsOnlyDownloads: !settings.httpsOnlyDownloads })
                  }
                  label="HTTPS-Only Official Sources"
                />
              }
            />
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}

export function PerformancePanel({
  settings,
  batteryPercent,
  batteryCharging,
  onUpdateSettings,
  onApplyPerformanceProfile,
  onOptimizeMemory,
  onLaunchApp,
  optimizeFeedback,
}: AdvancedProps) {
  const isId = settings.language === 'id';
  const memGb = probeBrowserMemoryGb();
  const perfMem =
    typeof performance !== 'undefined'
      ? (performance as Performance & {
          memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
        }).memory
      : undefined;
  const gpu = useMemo(() => probeBrowserGpu(), []);

  const heapUsedMb = perfMem ? perfMem.usedJSHeapSize / (1024 * 1024) : null;
  const heapLimitMb = perfMem ? perfMem.jsHeapSizeLimit / (1024 * 1024) : null;
  const heapPct =
    heapUsedMb !== null && heapLimitMb ? Math.min(100, (heapUsedMb / heapLimitMb) * 100) : 0;

  return (
    <div className="space-y-4">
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
              icon={<BatteryCharging className="w-4 h-4" />}
              title={isId ? 'Mode Sadar Baterai' : 'Battery-Aware Mode'}
              description={
                batteryPercent !== null
                  ? `${batteryPercent}% ${batteryCharging ? '(Charging)' : '(Battery)'}`
                  : isId
                    ? 'Otomatis kurangi efek berat saat baterai rendah.'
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
          title={isId ? 'Pemantauan Memori & Grafis' : 'Memory & Graphics Monitoring'}
          icon={<Activity className="w-4 h-4" />}
        >
          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  {isId ? 'RAM Host (deviceMemory)' : 'Host RAM (deviceMemory)'}
                </span>
                <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-white">
                  {memGb ? `~${memGb.toFixed(1)} GB` : 'N/A'}
                </span>
              </div>
              {heapUsedMb !== null && heapLimitMb !== null ? (
                <>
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
                </>
              ) : (
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isId
                    ? 'Browser ini tidak mengekspos performance.memory. Pada Android 10+ memori dipantau via ActivityManager.MemoryInfo.'
                    : 'This browser does not expose performance.memory. On Android 10+ RAM is monitored via ActivityManager.MemoryInfo.'}
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-slate-200/70 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={onOptimizeMemory}
                className="nexora-accent-btn h-8 px-3.5 rounded-xl text-white text-xs font-medium whitespace-nowrap"
              >
                {isId ? 'Optimasi Cache UI' : 'Optimize UI Cache'}
              </button>
              <button
                type="button"
                onClick={() => onLaunchApp('gpu')}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium whitespace-nowrap"
              >
                {gpu.apiDetected} · {isId ? 'Diagnostik GPU' : 'GPU Diagnostics'}
              </button>
            </div>

            {optimizeFeedback && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-400">{optimizeFeedback}</p>
            )}
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}

export function SecurityPanel({
  settings,
  onUpdateSettings,
  onOpenLockscreen,
  onLaunchApp,
}: AdvancedProps) {
  const isId = settings.language === 'id';
  const isSecureContext =
    typeof window !== 'undefined' ? Boolean(window.isSecureContext) : false;
  const hasCryptoSubtle =
    typeof crypto !== 'undefined' && Boolean(crypto.subtle);

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
      <SettingsCard
        title={isId ? 'Kebijakan Keamanan & Privasi' : 'Security & Privacy Policies'}
        icon={<Shield className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
          <SettingsRow
            title={isId ? 'Isolasi Runtime (Non-Root)' : 'Runtime Isolation (Non-Root)'}
            description={
              isId
                ? 'Batasi runtime di sandbox internal aplikasi tanpa akses root.'
                : 'Keep runtime inside app-private sandbox without root.'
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
            title={isId ? 'Akses File SAF Saja' : 'SAF-Only File Access'}
            description={
              isId
                ? 'Seluruh file eksternal diakses melalui Android Storage Access Framework (SAF) dan disalin ke penyimpanan privat aplikasi.'
                : 'All external files are accessed via Android Storage Access Framework (SAF) and staged in app-private storage.'
            }
            right={
              <SettingsToggle
                checked={settings.safOnlyPolicy}
                onChange={() => onUpdateSettings({ safOnlyPolicy: !settings.safOnlyPolicy })}
                label="SAF-Only File Access"
              />
            }
          />
          <SettingsRow
            title={isId ? 'Konfirmasi Instalasi APK Wajib' : 'Mandatory APK Install Consent'}
            description={
              isId
                ? 'Selalu tampilkan dialog konfirmasi PackageInstaller OS.'
                : 'Always require OS PackageInstaller user confirmation.'
            }
            right={
              <SettingsToggle
                checked={settings.requireInstallConsent}
                onChange={() =>
                  onUpdateSettings({
                    requireInstallConsent: !settings.requireInstallConsent,
                  })
                }
                label="Mandatory Install Consent"
              />
            }
          />
        </div>
      </SettingsCard>

      <SettingsCard
        title={isId ? 'Diagnostik Keamanan' : 'Security Diagnostics'}
        icon={<ShieldCheck className="w-4 h-4" />}
      >
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
          <DiagRow
            ok={isSecureContext}
            label={isId ? 'Konteks Aman (HTTPS/localhost)' : 'Secure Context (HTTPS/localhost)'}
          />
          <DiagRow
            ok={hasCryptoSubtle}
            label={isId ? 'Web Crypto SHA-256 Verifier' : 'Web Crypto SHA-256 Verifier'}
          />
          <DiagRow
            ok={true}
            label={isId ? 'Lockscreen Tidak Menyimpan PIN' : 'Lockscreen Stores Zero PINs'}
          />
          <DiagRow
            ok={settings.httpsOnlyDownloads}
            label={isId ? 'Kebijakan Unduhan HTTPS-Only' : 'HTTPS-Only Download Policy'}
          />
        </div>
        <div className="pt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onOpenLockscreen}
            className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Lock className="w-3.5 h-3.5" />
            {isId ? 'Pratinjau Lockscreen' : 'Preview Lockscreen'}
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp('files', 'core/system/src/main/java/com/nexora/system/files/SafFileManager.kt')}
            className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium"
          >
            {isId ? 'Lihat SafFileManager.kt' : 'View SafFileManager.kt'}
          </button>
        </div>
      </SettingsCard>
    </div>
  );
}

export function AboutPanel({ settings, onLaunchApp, onExportZip }: AdvancedProps) {
  const isId = settings.language === 'id';
  const stats = useMemo(() => getSourceProjectStats(), []);
  const runtimeArch = useMemo(() => detectActualRuntimeArchitecture(), []);
  const [updateMsg, setUpdateMsg] = useState<string | null>(null);
  const [showLicenses, setShowLicenses] = useState(false);

  const handleCheckUpdates = () => {
    setUpdateMsg(
      isId
        ? 'Build lokal v1.0.0 aktif. Pemeriksaan pembaruan jarak jauh tidak tersambung ke server OTA pada mode preview ini.'
        : 'Local build v1.0.0 active. Remote OTA update checks are not connected in preview mode.'
    );
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <SettingsCard
          title={isId ? 'Informasi Build NEXORA' : 'NEXORA Build Information'}
          icon={<Info className="w-4 h-4" />}
        >
          <dl className="divide-y divide-slate-200/70 dark:divide-blue-400/15 text-xs">
            <Row label={isId ? 'Versi' : 'Version'} value="v1.0.0" />
            <Row label={isId ? 'Target Android' : 'Android Target'} value="Android 10+ (API 29 · Target 35)" />
            <Row label="ABI" value={`${runtimeArch.activeAbi} (${runtimeArch.shortLabel})`} />
            <Row label="UI Stack" value="Kotlin 2.0 · Jetpack Compose · Material 3" />
            <Row label="Persistence" value="DataStore Preferences · Room v3" />
            <Row
              label={isId ? 'Statistik Source' : 'Source Stats'}
              value={`${stats.fileCount} files · ${stats.moduleCount} modules · ${stats.totalLines.toLocaleString('id-ID')} lines`}
            />
          </dl>
          <div className="pt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleCheckUpdates}
              className="nexora-accent-btn h-8 px-3.5 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {isId ? 'Cek Pembaruan' : 'Check Updates'}
            </button>
            <button
              type="button"
              onClick={onExportZip}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              {isId ? 'Ekspor ZIP Android' : 'Export Android ZIP'}
            </button>
          </div>
          {updateMsg && (
            <p className="mt-2.5 text-[11px] text-sky-600 dark:text-sky-300">{updateMsg}</p>
          )}
        </SettingsCard>

        <SettingsCard
          title={isId ? 'Pengembang & Lisensi Open-Source' : 'Developer & Open-Source Licenses'}
          icon={<CheckCircle2 className="w-4 h-4" />}
        >
          <div className="space-y-3 text-xs">
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              {isId
                ? `NEXORA dirancang sebagai lingkungan desktop ${runtimeArch.shortLabel} ringan untuk Android 10+ dengan fokus kejujuran teknis, transparansi runtime, dan performa halus pada perangkat RAM 3 GB.`
                : `NEXORA is designed as a lightweight ${runtimeArch.shortLabel} desktop environment for Android 10+ focused on technical honesty, runtime transparency, and smooth responsiveness on 3 GB RAM devices.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowLicenses((s) => !s)}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium"
              >
                {showLicenses
                  ? isId
                    ? 'Sembunyikan Lisensi'
                    : 'Hide Licenses'
                  : isId
                    ? 'Lihat Lisensi Open-Source'
                    : 'View Open-Source Licenses'}
              </button>
              <button
                type="button"
                onClick={() => onLaunchApp('architecture')}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1"
              >
                Build &amp; CI Roadmap
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
            {showLicenses && (
              <ul className="divide-y divide-slate-200/70 dark:divide-blue-400/15 border border-slate-200 dark:border-blue-400/20 rounded-xl px-3 py-1 text-[11px]">
                <li className="py-1.5 flex justify-between"><span>React 19 · Tailwind CSS · Lucide · JSZip</span><span className="font-mono text-slate-500">MIT</span></li>
                <li className="py-1.5 flex justify-between"><span>Jetpack Compose · Material 3 · DataStore · Room</span><span className="font-mono text-slate-500">Apache-2.0</span></li>
                <li className="py-1.5 flex justify-between"><span>Wine Upstream (not bundled)</span><span className="font-mono text-slate-500">LGPL-2.1</span></li>
                <li className="py-1.5 flex justify-between"><span>Box64 Upstream (validation required)</span><span className="font-mono text-slate-500">MIT</span></li>
              </ul>
            )}
          </div>
        </SettingsCard>
      </div>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-3">
      <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
      <dd className="font-mono tabular-nums text-right text-slate-900 dark:text-white">{value}</dd>
    </div>
  );
}

function DiagRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-3">
      <span className="text-slate-800 dark:text-slate-100">{label}</span>
      <span
        className={`inline-flex items-center gap-1 font-mono text-[11px] ${
          ok
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-amber-600 dark:text-amber-400'
        }`}
      >
        {ok ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
        {ok ? 'OK' : 'Notice'}
      </span>
    </div>
  );
}
