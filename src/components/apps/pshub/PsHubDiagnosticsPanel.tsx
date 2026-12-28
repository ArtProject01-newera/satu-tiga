import { useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  Cpu,
  Download,
  FileCheck2,
  HardDrive,
  RefreshCw,
  RotateCcw,
  ScrollText,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import {
  evaluatePspCoreSummaryMatrix,
  evaluatePspNinePointDiagnostics,
  formatFileSizeBytes,
  getPspCoreRemediationHint,
  PPSSPP_LICENSE,
  PPSSPP_PINNED_VERSION,
  REQUIRED_PPSSPP_ASSETS,
  type PspAssetFileReport,
  type PspDiagCheckStatus,
  type PspDiagnosticLogEntry,
  type PspJniVerifyResult,
  type PspLaunchTestResult,
  type PspSystemDiagStatus,
  type PpssppStatus,
} from '../../../utils/psHubEngine';

type HealthLevel = 'ok' | 'warning' | 'error';

interface PsHubDiagnosticsPanelProps {
  ppssppStatus: PpssppStatus;
  activeBackend: string;
  isNativeBridgeAvailable: boolean;
  busyAction: 'scan' | 'repair' | 'verify_jni' | 'verify_assets' | 'restart' | 'validate' | null;
  repairProgress: number;
  repairStageLabel: string | null;
  lastJniVerify: PspJniVerifyResult | null;
  lastLaunchTest?: PspLaunchTestResult | null;
  libraryGameCount?: number;
  logs: PspDiagnosticLogEntry[];
  onScanFiles: () => void;
  onRetryAndClearUi: () => void;
  onInstallCore: () => void;
  onRepairMissingFiles: () => void;
  onValidateCore: () => void;
  onVerifyJniLibrary: () => void;
  onVerifyAssets: () => void;
  onRestartCore: () => void;
  onAutoRepair?: () => void;
  onClearLogs: () => void;
  onNotify?: (title: string, message: string) => void;
}

function StatusBadge({ level, label }: { level: HealthLevel; label: string }) {
  const styles =
    level === 'ok'
      ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
      : level === 'warning'
        ? 'border-amber-400/40 bg-amber-500/15 text-amber-200'
        : 'border-rose-400/45 bg-rose-500/15 text-rose-200';
  const Icon =
    level === 'ok' ? CheckCircle2 : level === 'warning' ? AlertTriangle : XCircle;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-lg border px-2 py-0.5 text-[10.5px] font-bold tracking-wide ${styles}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      {label}
    </span>
  );
}

function cardBorderClass(level: HealthLevel): string {
  if (level === 'ok') return 'border-emerald-400/30 bg-[#07152e]/85';
  if (level === 'warning') return 'border-amber-400/30 bg-[#14172b]/85';
  return 'border-rose-400/35 bg-[#1a1026]/85';
}

function diagStatusToLevel(status: PspDiagCheckStatus): HealthLevel {
  if (status === 'PASS') return 'ok';
  if (status === 'FAIL') return 'error';
  return 'warning';
}

function sysDiagToLevel(status: PspSystemDiagStatus): HealthLevel {
  if (status === 'OK') return 'ok';
  if (status === 'ERROR' || status === 'INCOMPATIBLE') return 'error';
  return 'warning';
}

export function PsHubDiagnosticsPanel({
  ppssppStatus,
  activeBackend,
  isNativeBridgeAvailable,
  busyAction,
  repairProgress,
  repairStageLabel,
  lastJniVerify,
  lastLaunchTest = null,
  libraryGameCount = 0,
  logs,
  onScanFiles,
  onRetryAndClearUi,
  onInstallCore,
  onRepairMissingFiles,
  onValidateCore,
  onVerifyJniLibrary,
  onVerifyAssets,
  onRestartCore,
  onAutoRepair,
  onClearLogs,
  onNotify,
}: PsHubDiagnosticsPanelProps) {
  const [copiedLogs, setCopiedLogs] = useState(false);
  const logsSectionRef = useRef<HTMLDivElement | null>(null);
  const summaryRows = evaluatePspCoreSummaryMatrix(ppssppStatus, isNativeBridgeAvailable);
  const nineChecks = evaluatePspNinePointDiagnostics(
    ppssppStatus,
    isNativeBridgeAvailable,
    lastLaunchTest,
    libraryGameCount
  );

  const assetRows: PspAssetFileReport[] =
    ppssppStatus.assetFiles && ppssppStatus.assetFiles.length > 0
      ? ppssppStatus.assetFiles
      : REQUIRED_PPSSPP_ASSETS.map((name) => ({
          name,
          inApk: false,
          extracted: false,
          readable: false,
          sizeBytes: 0,
          status: 'error',
          note:
            name === 'ui_atlas.zim'
              ? 'Belum tersedia (PPSSPP v1.18.1 resmi memakai ui_atlas.zim, bukan ui_atlas.zip).'
              : 'Belum tersedia pada build ini.',
        }));

  const jniLevel: HealthLevel =
    ppssppStatus.nativeLibLoaded &&
    ppssppStatus.nativeBridgeLoaded &&
    ppssppStatus.jniFunctionsReady &&
    ppssppStatus.nativeBindingPresent
      ? 'ok'
      : ppssppStatus.nativeLibLoaded || ppssppStatus.nativeBridgeLoaded
        ? 'warning'
        : 'error';

  const okAssetCount = assetRows.filter((f) => f.status === 'ok').length;
  const assetsLevel: HealthLevel =
    okAssetCount === assetRows.length &&
    ppssppStatus.runtimeAssetsPresent &&
    ppssppStatus.assetsExtracted
      ? 'ok'
      : okAssetCount > 0 || ppssppStatus.runtimeAssetsPresent
        ? 'warning'
        : 'error';

  const cpuLevel: HealthLevel = ppssppStatus.abiMatched
    ? 'ok'
    : ppssppStatus.deviceAbi
      ? 'warning'
      : 'error';

  const rendererLevel: HealthLevel =
    ppssppStatus.vulkanSupported
      ? 'ok'
      : ppssppStatus.gles3Supported
        ? 'warning'
        : 'error';

  const coreLevel: HealthLevel = ppssppStatus.coreAvailable
    ? 'ok'
    : ppssppStatus.nativeLibLoaded || ppssppStatus.runtimeAssetsPresent
      ? 'warning'
      : 'error';

  const storageLevel: HealthLevel = ppssppStatus.storageWritable
    ? 'ok'
    : isNativeBridgeAvailable
      ? 'error'
      : 'warning';

  const handleCopyLogs = async () => {
    const text = [
      `NEXORA PSP System Diagnostics (${new Date().toISOString()})`,
      `Core State: ${ppssppStatus.coreState} (${ppssppStatus.coreVersion} / ${PPSSPP_LICENSE})`,
      `Error Code: ${ppssppStatus.errorCode ?? 'none'}`,
      `Device ABI: ${ppssppStatus.deviceAbi ?? 'unknown'} | Loaded ABI: ${ppssppStatus.loadedAbi ?? 'none'}`,
      `Renderer: Vulkan=${ppssppStatus.vulkanSupported} | GLES3=${ppssppStatus.gles3Supported} | Active=${activeBackend}`,
      `Assets: ${okAssetCount}/${assetRows.length} OK | Missing: ${ppssppStatus.missingAssets.join(', ') || 'none'}`,
      `Technical Error: ${ppssppStatus.technicalError ?? 'none'}`,
      '--- LOGS ---',
      ...logs.map(
        (entry) =>
          `[${new Date(entry.timestampMs).toLocaleTimeString()}] [${entry.level.toUpperCase()}] [${entry.source}] ${entry.message}`
      ),
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedLogs(true);
      onNotify?.('System Diagnostics', 'Log diagnostik berhasil disalin.');
      window.setTimeout(() => setCopiedLogs(false), 1800);
    } catch {
      onNotify?.('System Diagnostics', 'Tidak dapat menyalin log ke clipboard.');
    }
  };

  const isBusy = busyAction !== null;

  return (
    <div className="space-y-4">
      {/* Header Banner */}
      <div className="rounded-2xl border border-sky-400/30 bg-[#081230]/85 backdrop-blur-xl p-4 sm:p-5 space-y-4 shadow-[0_8px_32px_rgba(2,6,23,0.45)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <Activity
                className={`w-5 h-5 shrink-0 ${
                  coreLevel === 'ok'
                    ? 'text-emerald-400'
                    : coreLevel === 'warning'
                      ? 'text-amber-300'
                      : 'text-rose-400'
                }`}
              />
              <h2 className="text-base sm:text-lg font-black text-white">
                System Diagnostics — PPSSPP {PPSSPP_PINNED_VERSION}
              </h2>
              <StatusBadge
                level={coreLevel}
                label={coreLevel === 'ok' ? 'OK · CORE READY' : coreLevel === 'warning' ? 'WARNING' : 'ERROR · NOT READY'}
              />
            </div>
            <p className="text-xs text-slate-300/85">
              Pemeriksaan file &amp; library native nyata (tanpa dummy <code>.so</code> dan tanpa status palsu).{' '}
              {!isNativeBridgeAvailable && (
                <span className="text-amber-200 font-semibold">
                  Mode Web Preview terdeteksi — bridge JNI Android hanya aktif di APK hasil workflow{' '}
                  <code className="font-mono">nexora-debug-ota.yml</code>,{' '}
                  <code className="font-mono">nexora-android-build.yml</code>, atau{' '}
                  <code className="font-mono">nexora-psp-build.yml</code>.
                </span>
              )}
            </p>
          </div>
          {ppssppStatus.checkedAtMs && (
            <div className="text-[10.5px] text-slate-400 font-mono">
              Dicek: {new Date(ppssppStatus.checkedAtMs).toLocaleTimeString()}
            </div>
          )}
        </div>

        {/* Primary Indonesian System Diagnostics Actions */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onAutoRepair ?? onRepairMissingFiles}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-55 px-3 py-2 text-xs font-bold text-amber-100 transition-colors cursor-pointer"
          >
            <Wrench className={`w-3.5 h-3.5 ${busyAction === 'repair' ? 'animate-spin' : ''}`} />
            Perbaiki Otomatis
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onScanFiles}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-55 px-3 py-2 text-xs font-bold text-sky-100 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'scan' ? 'animate-spin' : ''}`} />
            Scan Ulang
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onValidateCore}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/45 bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-55 px-3 py-2 text-xs font-bold text-emerald-100 transition-colors cursor-pointer"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${busyAction === 'validate' ? 'animate-pulse' : ''}`} />
            Verifikasi Komponen
          </button>
          <button
            type="button"
            onClick={() => logsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/45 bg-indigo-500/20 hover:bg-indigo-500/30 px-3 py-2 text-xs font-bold text-indigo-100 transition-colors cursor-pointer"
          >
            <ScrollText className="w-3.5 h-3.5" />
            Lihat Log
          </button>
        </div>

        {/* 6 Legacy Core Action Buttons (kept intact) */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onScanFiles}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-55 px-3 py-2 text-xs font-semibold text-sky-100 transition-colors cursor-pointer"
          >
            <Activity className={`w-3.5 h-3.5 ${busyAction === 'scan' ? 'animate-pulse' : ''}`} />
            System Diagnostics
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRetryAndClearUi}
            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/15 hover:bg-cyan-500/25 disabled:opacity-55 px-3 py-2 text-xs font-semibold text-cyan-100 transition-colors cursor-pointer"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${busyAction === 'restart' ? 'animate-spin' : ''}`} />
            Retry &amp; Clear UI
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onInstallCore}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-55 px-3 py-2 text-xs font-bold text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Install PPSSPP Core
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRepairMissingFiles}
            className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/45 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-55 px-3 py-2 text-xs font-semibold text-amber-100 transition-colors cursor-pointer"
          >
            <Wrench className={`w-3.5 h-3.5 ${busyAction === 'repair' ? 'animate-spin' : ''}`} />
            Repair PPSSPP
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onValidateCore}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-55 px-3 py-2 text-xs font-semibold text-emerald-100 transition-colors cursor-pointer"
          >
            <ShieldCheck className={`w-3.5 h-3.5 ${busyAction === 'validate' ? 'animate-pulse' : ''}`} />
            Validate Core
          </button>
          <button
            type="button"
            onClick={() => logsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-400/40 bg-indigo-500/15 hover:bg-indigo-500/25 px-3 py-2 text-xs font-semibold text-indigo-100 transition-colors cursor-pointer"
          >
            <ScrollText className="w-3.5 h-3.5" />
            View Detailed Logs
          </button>
        </div>

        {/* Targeted sub-checks */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={onVerifyJniLibrary}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-55 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors"
          >
            <FileCheck2 className={`w-3 h-3 ${busyAction === 'verify_jni' ? 'animate-pulse' : ''}`} />
            Verify JNI Symbols
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onVerifyAssets}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-55 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors"
          >
            <ShieldCheck className={`w-3 h-3 ${busyAction === 'verify_assets' ? 'animate-pulse' : ''}`} />
            Verify Assets SHA-256
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={onRestartCore}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 disabled:opacity-55 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors"
          >
            <RotateCcw className={`w-3 h-3 ${busyAction === 'restart' ? 'animate-spin' : ''}`} />
            Restart Core
          </button>
        </div>

        {/* Repair Progress */}
        <div className="space-y-1.5 pt-2 border-t border-white/10">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-200">
              Repair Progress
            </span>
            <span className="font-mono text-sky-300">
              {repairStageLabel ?? (isBusy ? 'Memproses...' : 'Idle')} ({Math.round(repairProgress)}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                coreLevel === 'ok'
                  ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                  : isBusy
                    ? 'bg-gradient-to-r from-sky-500 to-blue-400'
                    : coreLevel === 'warning'
                      ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                      : 'bg-gradient-to-r from-rose-500 to-orange-400'
              }`}
              style={{ width: `${Math.max(4, Math.min(100, repairProgress))}%` }}
            />
          </div>
        </div>

        {/* Honest Remediation Callout when Core Not Ready */}
        {!ppssppStatus.coreAvailable && (
          <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-100 space-y-1">
            <div className="flex items-center gap-2 font-bold text-rose-200">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              Solusi / Tindakan yang Diperlukan ({ppssppStatus.errorCode ?? 'core_unavailable'})
            </div>
            <p className="text-[11.5px] leading-relaxed text-rose-100/90">
              {getPspCoreRemediationHint(ppssppStatus.errorCode)}
            </p>
            {ppssppStatus.technicalError && (
              <p className="text-[10.5px] font-mono text-rose-200/85 break-all">
                Detail: {ppssppStatus.technicalError}
              </p>
            )}
          </div>
        )}
      </div>

      {/* 7-Point Core Subsystem Status Summary */}
      <div className="rounded-2xl border border-sky-400/25 bg-[#081230]/85 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
            <Activity className="w-4 h-4 text-sky-300" />
            Ringkasan Status Komponen (OK / MISSING / INCOMPATIBLE / ERROR / NOT TESTED)
          </h3>
          <span className="text-[10.5px] font-mono text-slate-300">
            {summaryRows.filter((r) => r.status === 'OK').length}/{summaryRows.length} OK
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2.5">
          {summaryRows.map((row) => {
            const level = sysDiagToLevel(row.status);
            return (
              <div
                key={row.id}
                className={`rounded-xl border px-3 py-2.5 space-y-1 ${cardBorderClass(level)}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white">{row.label}</span>
                  <StatusBadge level={level} label={row.status} />
                </div>
                <p className="text-[10px] font-mono text-slate-300/85 break-words">{row.detail}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* 9-Point Required Real Diagnostic Checklist */}
      <div className="rounded-2xl border border-sky-400/25 bg-[#081230]/85 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-300" />
            Core Emulator PSP Terintegrasi — 9-Point Verification
          </h3>
          <span className="text-[10.5px] font-mono text-slate-300">
            {nineChecks.filter((c) => c.status === 'PASS').length}/9 PASS
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {nineChecks.map((item, idx) => {
            const level = diagStatusToLevel(item.status);
            return (
              <div
                key={item.id}
                className={`rounded-xl border px-3 py-2.5 space-y-1 ${cardBorderClass(level)}`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-white">
                    {idx + 1}. {item.label}
                  </span>
                  <StatusBadge level={level} label={item.status} />
                </div>
                <p className="text-[10px] font-mono text-slate-300/85 break-words">
                  {item.detail}
                </p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Detailed Hardware & Core Status Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {/* 1. JNI Library Status */}
        <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-2.5 ${cardBorderClass(jniLevel)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <FileCheck2 className="w-4 h-4 text-sky-300" />
              JNI Library Status
            </span>
            <StatusBadge
              level={jniLevel}
              label={jniLevel === 'ok' ? 'OK' : jniLevel === 'warning' ? 'WARNING' : 'ERROR'}
            />
          </div>
          <div className="space-y-1 text-[11px] text-slate-300">
            <div className="flex justify-between gap-2">
              <span>libppsspp_jni.so</span>
              <span className={ppssppStatus.nativeLibLoaded ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                {ppssppStatus.nativeLibLoaded ? 'LOADED' : 'MISSING'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>libnexora_native.so</span>
              <span className={ppssppStatus.nativeBridgeLoaded ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                {ppssppStatus.nativeBridgeLoaded ? 'LOADED' : 'MISSING'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>org.ppsspp.ppsspp.NativeApp</span>
              <span className={ppssppStatus.nativeBindingPresent ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                {ppssppStatus.nativeBindingPresent ? 'OK' : 'MISSING'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>JNI_OnLoad / NativeApp_*</span>
              <span className="font-mono text-slate-100">
                {lastJniVerify
                  ? `${lastJniVerify.jniOnLoadFound ? 'Yes' : 'No'} · ${lastJniVerify.jniNativeAppSymbols} syms`
                  : `${ppssppStatus.jniOnLoadFound ? 'Yes' : 'No'} · ${ppssppStatus.jniNativeAppSymbols ?? 0} syms`}
              </span>
            </div>
            {(lastJniVerify?.loadedLibPath || ppssppStatus.loadedLibPath || ppssppStatus.nativeLibDir) && (
              <div className="pt-1 text-[10px] font-mono text-slate-400 break-all">
                Path: {lastJniVerify?.loadedLibPath || ppssppStatus.loadedLibPath || ppssppStatus.nativeLibDir}
              </div>
            )}
          </div>
        </div>

        {/* 2. CPU Architecture */}
        <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-2.5 ${cardBorderClass(cpuLevel)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <Cpu className="w-4 h-4 text-sky-300" />
              CPU Architecture
            </span>
            <StatusBadge
              level={cpuLevel}
              label={cpuLevel === 'ok' ? 'OK' : cpuLevel === 'warning' ? 'WARNING' : 'ERROR'}
            />
          </div>
          <div className="space-y-1 text-[11px] text-slate-300">
            <div className="flex justify-between gap-2">
              <span>Process ABI</span>
              <span className="font-mono text-slate-100">{ppssppStatus.deviceAbi ?? 'Web / N/A'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Loaded Library ABI</span>
              <span className="font-mono text-slate-100">{ppssppStatus.loadedAbi ?? 'none'}</span>
            </div>
            <div className="flex justify-between gap-2">
              <span>ABI Match</span>
              <span className={ppssppStatus.abiMatched ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                {ppssppStatus.abiMatched ? 'MATCHED' : 'UNVERIFIED'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Supported ABIs</span>
              <span className="font-mono text-slate-100 text-right">
                {ppssppStatus.supportedAbis.length > 0 ? ppssppStatus.supportedAbis.join(', ') : 'arm64-v8a / armeabi-v7a'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Bundled in APK</span>
              <span className="font-mono text-slate-100 text-right">
                {ppssppStatus.apkBundledPpssppAbis && ppssppStatus.apkBundledPpssppAbis.length > 0
                  ? ppssppStatus.apkBundledPpssppAbis.join(', ')
                  : 'none'}
              </span>
            </div>
          </div>
        </div>

        {/* 3. Vulkan / OpenGL ES Status */}
        <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-2.5 ${cardBorderClass(rendererLevel)}`}>
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <RefreshCw className="w-4 h-4 text-sky-300" />
              Vulkan / OpenGL Status
            </span>
            <StatusBadge
              level={rendererLevel}
              label={
                ppssppStatus.vulkanSupported
                  ? 'OK · VULKAN'
                  : ppssppStatus.gles3Supported
                    ? 'WARNING · GLES3'
                    : 'ERROR'
              }
            />
          </div>
          <div className="space-y-1 text-[11px] text-slate-300">
            <div className="flex justify-between gap-2">
              <span>Vulkan Hardware</span>
              <span className={ppssppStatus.vulkanSupported ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                {ppssppStatus.vulkanSupported ? 'SUPPORTED' : 'NOT DETECTED'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>OpenGL ES 3.0 Fallback</span>
              <span className={ppssppStatus.gles3Supported ? 'text-emerald-300 font-bold' : 'text-rose-300 font-bold'}>
                {ppssppStatus.gles3Supported ? 'AVAILABLE' : 'UNAVAILABLE'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Active Backend</span>
              <span className="font-mono text-slate-100">
                {ppssppStatus.vulkanSupported ? activeBackend : ppssppStatus.gles3Supported ? 'OpenGL ES 3.0' : 'None'}
              </span>
            </div>
            <div className="flex justify-between gap-2">
              <span>Audio Backend</span>
              <span className="font-mono text-slate-100">{ppssppStatus.audioBackend}</span>
            </div>
          </div>
        </div>

        {/* 4. Storage & Core Initialization */}
        <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-2.5 md:col-span-2 xl:col-span-3 ${cardBorderClass(storageLevel === 'ok' && coreLevel === 'ok' ? 'ok' : coreLevel === 'error' ? 'error' : 'warning')}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white flex items-center gap-1.5">
              <HardDrive className="w-4 h-4 text-sky-300" />
              Core Initialization Pipeline &amp; Storage
            </span>
            <div className="flex items-center gap-2">
              <StatusBadge
                level={storageLevel}
                label={
                  ppssppStatus.storageWritable
                    ? `STORAGE OK${ppssppStatus.freeStorageMb !== null ? ` · ${ppssppStatus.freeStorageMb} MB` : ''}`
                    : isNativeBridgeAvailable
                      ? 'STORAGE ERROR'
                      : 'PREVIEW STORAGE'
                }
              />
              <StatusBadge
                level={coreLevel}
                label={ppssppStatus.coreInitialized ? 'CORE INIT OK' : 'CORE INIT PENDING'}
              />
            </div>
          </div>
          {ppssppStatus.initSteps.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {ppssppStatus.initSteps.map((step) => {
                const st: HealthLevel =
                  step.status === 'ok' ? 'ok' : step.status === 'error' ? 'error' : 'warning';
                return (
                  <div
                    key={step.id}
                    className={`rounded-xl border px-3 py-2 text-[11px] space-y-1 ${cardBorderClass(st)}`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">{step.label}</span>
                      <StatusBadge level={st} label={step.status.toUpperCase()} />
                    </div>
                    {step.detail && (
                      <div className="text-[10px] font-mono text-slate-300/85 break-all">
                        {step.detail}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="text-[11px] text-slate-300">
              Jalankan <span className="font-semibold text-white">Scan PPSSPP Files</span> atau{' '}
              <span className="font-semibold text-white">Restart PSP Core</span> pada APK Android hasil{' '}
              <code className="font-mono text-sky-200">nexora-debug-ota.yml</code>,{' '}
              <code className="font-mono text-sky-200">nexora-android-build.yml</code>, atau{' '}
              <code className="font-mono text-sky-200">nexora-psp-build.yml</code> untuk menampilkan hasil startup 6-tahap lengkap.
            </div>
          )}
        </div>
      </div>

      {/* PPSSPP Assets Status Table */}
      <div className={`rounded-2xl border backdrop-blur-md p-4 space-y-3 ${cardBorderClass(assetsLevel)}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-xs sm:text-sm font-bold text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-sky-300" />
              PPSSPP Assets Status ({okAssetCount}/{assetRows.length} OK)
            </h3>
            <p className="text-[10.5px] text-slate-300/80">
              Hanya memakai assets resmi dari <code className="font-mono">hrydgard/ppsspp</code> ({PPSSPP_PINNED_VERSION}). Catatan: file atlas UI resmi bernama{' '}
              <code className="font-mono text-sky-200">ui_atlas.zim</code> (bukan <code>ui_atlas.zip</code>).
            </p>
          </div>
          <StatusBadge
            level={assetsLevel}
            label={assetsLevel === 'ok' ? 'OK' : assetsLevel === 'warning' ? 'WARNING' : 'ERROR'}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[11px]">
            <thead>
              <tr className="border-b border-white/10 text-slate-400">
                <th className="py-1.5 pr-3 font-semibold">File</th>
                <th className="py-1.5 px-2 font-semibold">APK</th>
                <th className="py-1.5 px-2 font-semibold">Extracted</th>
                <th className="py-1.5 px-2 font-semibold">Size</th>
                <th className="py-1.5 px-2 font-semibold">Status</th>
                <th className="py-1.5 pl-2 font-semibold">Keterangan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {assetRows.map((row) => (
                <tr key={row.name}>
                  <td className="py-2 pr-3 font-mono font-semibold text-white">{row.name}</td>
                  <td className="py-2 px-2">
                    <span className={row.inApk ? 'text-emerald-300' : 'text-rose-300'}>
                      {row.inApk ? 'Yes' : 'No'}
                    </span>
                  </td>
                  <td className="py-2 px-2">
                    <span className={row.extracted && row.readable ? 'text-emerald-300' : 'text-rose-300'}>
                      {row.extracted && row.readable ? 'Readable' : row.extracted ? 'Locked' : 'No'}
                    </span>
                  </td>
                  <td className="py-2 px-2 font-mono text-slate-300">
                    {row.sizeBytes > 0 ? formatFileSizeBytes(row.sizeBytes) : '—'}
                  </td>
                  <td className="py-2 px-2">
                    <StatusBadge
                      level={row.status}
                      label={row.status === 'ok' ? 'OK' : row.status === 'warning' ? 'WARNING' : 'ERROR'}
                    />
                  </td>
                  <td className="py-2 pl-2 text-slate-300/90">{row.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {ppssppStatus.assetsExtractPath && (
          <div className="text-[10px] font-mono text-slate-400 break-all">
            Extract Path: {ppssppStatus.assetsExtractPath}
          </div>
        )}
      </div>

      {/* Detailed Error Logs */}
      <div
        ref={logsSectionRef}
        className="rounded-2xl border border-white/15 bg-[#050b1f]/90 backdrop-blur-md p-4 space-y-2.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs sm:text-sm font-bold text-white">Detailed Error Logs</h3>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLogs}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold text-slate-200"
            >
              <ClipboardCopy className="w-3 h-3" />
              {copiedLogs ? 'Copied' : 'Copy Logs'}
            </button>
            <button
              type="button"
              onClick={onClearLogs}
              className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 hover:bg-white/10 px-2.5 py-1 text-[10.5px] font-semibold text-slate-200"
            >
              <Trash2 className="w-3 h-3" />
              Clear
            </button>
          </div>
        </div>
        <div className="max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-black/45 p-3 font-mono text-[10.5px] space-y-1">
          {logs.length === 0 ? (
            <div className="text-slate-400">Belum ada log diagnostik. Tekan Scan PPSSPP Files untuk memulai pemeriksaan.</div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="flex gap-2 items-baseline break-all">
                <span className="text-slate-500 shrink-0">
                  {new Date(entry.timestampMs).toLocaleTimeString()}
                </span>
                <span
                  className={`shrink-0 font-bold ${
                    entry.level === 'ok'
                      ? 'text-emerald-300'
                      : entry.level === 'warning'
                        ? 'text-amber-300'
                        : entry.level === 'error'
                          ? 'text-rose-300'
                          : 'text-sky-300'
                  }`}
                >
                  [{entry.level.toUpperCase()}]
                </span>
                <span className="text-slate-400 shrink-0">[{entry.source}]</span>
                <span className="text-slate-100">{entry.message}</span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
