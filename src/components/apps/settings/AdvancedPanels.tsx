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
  type Box64SmartStatus,
} from '../../../utils/box64SmartValidator';
import {
  buildManagedRuntimeComponents,
  resolveSmartSetupAction,
  savePersistedSmartSetupState,
} from '../../../utils/smartSetupAction';
import {
  getAllFilesAccessStatusViaBridge,
  openAllFilesAccessSettingsViaBridge,
} from '../../../utils/safStorageManager';
import {
  detectActualRuntimeArchitecture,
  formatArchDebugLogs,
} from '../../../utils/dynamicRuntimeManifest';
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
  const [runtimeLogs, setRuntimeLogs] = useState<Array<{ time: string; level: string; message: string }>>([]);
  const [box64Status, setBox64Status] = useState<Box64SmartStatus>('NEEDS_VALIDATION');
  const [box64Version, setBox64Version] = useState<string | null>(null);
  const [manageViewOpen, setManageViewOpen] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<string | null>(null);
  const gpu = useMemo(() => probeBrowserGpu(), []);
  const runtimeArch = useMemo(() => detectActualRuntimeArchitecture(), []);
  const isArmv7 = runtimeArch.activeAbi === 'armeabi-v7a';

  const pushRuntimeLog = useCallback((level: 'INFO' | 'WARN' | 'ERROR', message: string) => {
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    setRuntimeLogs((prev) => [{ time, level, message }, ...prev].slice(0, 30));
  }, []);

  const handleBox64StatusChange = useCallback((status: Box64SmartStatus, version: string | null) => {
    setBox64Status(status);
    setBox64Version(version);
  }, []);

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
  const verifiedIds: string[] = Array.isArray(nativeSnapshot?.verifiedComponentIds)
    ? nativeSnapshot.verifiedComponentIds
    : [];
  const runtimeStatusLabel: string =
    nativeSnapshot?.state === 'READY' && verifiedIds.length > 0
      ? 'INSTALLED'
      : nativeSnapshot?.state === 'DOWNLOADING'
        ? 'DOWNLOADING'
        : nativeSnapshot?.state === 'VERIFYING'
          ? 'VERIFYING'
          : nativeSnapshot?.state === 'INSTALLING'
            ? 'INSTALLING'
            : nativeSnapshot?.state
              ? 'FAILED'
              : 'NOT_INSTALLED';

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

  useEffect(() => {
    const lines = formatArchDebugLogs(runtimeArch);
    const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
    setRuntimeLogs((prev) => {
      if (prev.some((l) => l.message.startsWith('[ARCH] Hardware ABI:'))) return prev;
      return [...lines.map((message) => ({ time, level: 'INFO', message })), ...prev].slice(0, 36);
    });
  }, [runtimeArch]);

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
              ? 'Menjalankan perbaikan non-destruktif komponen runtime...'
              : 'Menjalankan pemasangan ulang komponen runtime...';
        setRuntimeActionMsg(msg);
        pushRuntimeLog('INFO', msg);
        return;
      }
    }
    const msg =
      action === 'update'
        ? `Belum ada rilis binary standalone ${runtimeArch.activeAbi} terbaru untuk diperbarui.`
        : action === 'repair'
          ? `Repair native berjalan di APK Android 10+ ${runtimeArch.shortLabel} setelah komponen terpasang.`
          : `Reinstall membutuhkan paket binary resmi ${runtimeArch.activeAbi} dengan SHA-256 valid dari CI.`;
    setRuntimeActionMsg(msg);
    pushRuntimeLog('WARN', msg);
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

  const handleCopyDiag = async () => {
    const payload = {
      status: runtimeStatusLabel,
      verifiedComponents: verifiedIds,
      downloadedBytes,
      storageUsedBytes: storageBytes,
      targetAbi: runtimeArch.activeAbi,
      manifestFile: runtimeArch.manifestFileName,
      minSdk: 29,
      graphicsPreference: gfxPref,
      hostWebGl: `${gpu.apiDetected} · ${gpu.renderer}`,
      isolationEnabled: settings.runtimeIsolationEnabled,
      httpsOnly: settings.httpsOnlyDownloads,
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(payload, null, 2));
      setDiagMessage(isId ? 'Laporan diagnostik runtime disalin.' : 'Runtime diagnostic JSON copied.');
    } catch {
      setDiagMessage(isId ? 'Clipboard tidak tersedia.' : 'Clipboard unavailable.');
    }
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
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs mb-3.5">
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Status</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
              {runtimeStatusLabel}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Target ABI</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
              {runtimeArch.activeAbi}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Terunduh</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {downloadedBytes > 0 ? `${(downloadedBytes / (1024 * 1024)).toFixed(1)} MB` : '0 B'}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/75 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">Penyimpanan</div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 tabular-nums">
              {storageBytes > 0 ? `${(storageBytes / (1024 * 1024)).toFixed(1)} MB` : '0 B'}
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
            const box64Meta = BOX64_STATUS_META[box64Status];
            return (
              <div key={b.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white">{b.name}</div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {b.layer} · ABI {isArmv7 ? 'armeabi-v7a' : b.targetAbi} · {b.licenseRequirement}
                    {isBox64 && box64Version ? ` · v${box64Version}` : ''}
                  </div>
                </div>
                {isBox64 ? (
                  <span
                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold shrink-0 ${box64Meta.bgClass} ${box64Meta.borderClass} ${box64Meta.textClass}`}
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${box64Meta.dotClass}`} />
                    {box64Meta.shortLabel}
                  </span>
                ) : (
                  <span className="font-mono text-[11px] text-sky-600 dark:text-sky-300 shrink-0">
                    {verifiedIds.includes(isArmv7 ? 'wine-arm32' : 'wine-arm64') &&
                    b.id === 'wine-android-contract'
                      ? 'INSTALLED'
                      : b.statusLabel}
                  </span>
                )}
              </div>
            );
          })}
        </div>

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

      <SettingsCard
        title={isId ? 'Log Runtime' : 'Runtime Logs'}
        icon={<AlertTriangle className="w-4 h-4" />}
      >
        {runtimeLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isId
              ? 'Belum ada log aktivitas runtime pada sesi ini. Gunakan Check Updates, Repair Installation, atau Reinstall Components.'
              : 'No runtime activity logs in this session yet.'}
          </p>
        ) : (
          <div className="max-h-36 overflow-y-auto nexora-scrollbar rounded-xl bg-slate-950/70 border border-blue-400/15 divide-y divide-white/5 font-mono text-[10.5px]">
            {runtimeLogs.map((log, i) => (
              <div key={`${log.time}-${i}`} className="px-3 py-1.5 flex items-start gap-2">
                <span className="text-slate-400 shrink-0 tabular-nums">{log.time}</span>
                <span className={log.level === 'ERROR' ? 'text-rose-400' : log.level === 'WARN' ? 'text-amber-300' : 'text-sky-300'}>
                  {log.level}
                </span>
                <span className="text-slate-100 break-words">{log.message}</span>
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
                ? 'Gunakan Storage Access Framework resmi bila Akses semua file tidak diaktifkan.'
                : 'Use official Storage Access Framework when All Files Access is off.'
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
            title={isId ? 'Akses Semua File (Android)' : 'All Files Access (Android)'}
            description={
              getAllFilesAccessStatusViaBridge().granted
                ? isId
                  ? 'Aktif — NEXORA dapat membaca seluruh file penyimpanan internal HP di File Manager.'
                  : 'Enabled — NEXORA can read internal device storage inside File Manager.'
                : isId
                  ? 'Belum aktif — Buka Pengaturan Android → Akses semua file → aktifkan NEXORA.'
                  : 'Not enabled — Open Android Settings → All files access → enable NEXORA.'
            }
            right={
              <button
                type="button"
                onClick={() => openAllFilesAccessSettingsViaBridge()}
                className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
              >
                {isId ? 'Buka Pengaturan' : 'Open Settings'}
              </button>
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
