import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Cpu,
  Download,
  FileText,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SkipForward,
  Trash2,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { DesktopSettings } from '../../../data/types';
import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from '../../../utils/applicationLaunchManager';
import type { GraphicsPreference } from '../../../utils/gpuManager';
import {
  appendBox64ValidationHistory,
  BOX64_CHECK_DEFINITIONS,
  BOX64_STATUS_META,
  clearBox64ValidationCache,
  computeBox64ValidationFingerprint,
  evaluateBox64Validation,
  extractBox64VersionFromLogs,
  loadBox64ValidationHistory,
  loadPersistedBox64Validation,
  parseBox64TestFromBridgeJson,
  parseNativeBox64ReportJson,
  parseWineTestFromBridgeJson,
  resolveBox64ValidationMemory,
  savePersistedBox64Validation,
  type Box64CheckState,
  type Box64NativeReport,
  type Box64SmartStatus,
  type Box64ValidationHistoryEntry,
  type Box64ValidationInput,
  type Box64ValidationResult,
} from '../../../utils/box64SmartValidator';

interface SessionLogItem {
  time?: string;
  timestamp?: string;
  level: string;
  message: string;
}

interface Box64SmartValidatorCardProps {
  settings: DesktopSettings;
  nativeSnapshot: NativeRuntimeSnapshot | null;
  graphicsPreference: GraphicsPreference;
  sessionLogs?: SessionLogItem[];
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateGraphicsPreference: (pref: GraphicsPreference) => void;
  onLog?: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => void;
  onStatusChange?: (status: Box64SmartStatus, version: string | null) => void;
  onResultChange?: (result: Box64ValidationResult | null, input: Box64ValidationInput) => void;
  onReinstallComponents?: () => void;
  onOpenRuntimeInstaller?: () => void;
}

function readFreshDeviceReport(): NativeRuntimeDeviceReport | null {
  try {
    const raw =
      typeof window !== 'undefined'
        ? window.NexoraAndroidBridge?.getRuntimeDeviceReportJson?.()
        : null;
    return raw ? (JSON.parse(raw) as NativeRuntimeDeviceReport) : null;
  } catch {
    return null;
  }
}

function readFreshRuntimeSnapshot(fallback: NativeRuntimeSnapshot | null): NativeRuntimeSnapshot | null {
  try {
    const raw =
      typeof window !== 'undefined'
        ? window.NexoraAndroidBridge?.getRuntimeSnapshotJson?.()
        : null;
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as NativeRuntimeSnapshot;
    return parsed && typeof parsed.state === 'string' ? parsed : fallback;
  } catch {
    return fallback;
  }
}

function readNativeLogs(): string[] {
  try {
    const raw =
      typeof window !== 'undefined'
        ? window.NexoraAndroidBridge?.getRuntimeLogsJson?.()
        : null;
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String).slice(-150).reverse() : [];
  } catch {
    return [];
  }
}

function CheckStateIcon({ state }: { state: Box64CheckState }) {
  if (state === 'PASS') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />;
  if (state === 'FAIL') return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />;
  return <SkipForward className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />;
}

export function Box64SmartValidatorCard({
  settings,
  nativeSnapshot,
  graphicsPreference,
  sessionLogs = [],
  onUpdateSettings,
  onUpdateGraphicsPreference,
  onLog,
  onStatusChange,
  onResultChange,
  onReinstallComponents,
  onOpenRuntimeInstaller,
}: Box64SmartValidatorCardProps) {
  const isId = settings.language === 'id';
  const bridgeAvailable =
    typeof window !== 'undefined' && Boolean(window.NexoraAndroidBridge);

  const [isValidating, setIsValidating] = useState(false);
  const [validationProgress, setValidationProgress] = useState(0);
  const [activeCheckIndex, setActiveCheckIndex] = useState(-1);
  const [validationPhase, setValidationPhase] = useState('');
  const [result, setResult] = useState<Box64ValidationResult | null>(null);
  const [history, setHistory] = useState<Box64ValidationHistoryEntry[]>(() =>
    loadBox64ValidationHistory()
  );
  const [actionFeedback, setActionFeedback] = useState<{
    tone: 'info' | 'success' | 'warn';
    message: string;
  } | null>(null);
  const [showDiagnostic, setShowDiagnostic] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [nativeLogs, setNativeLogs] = useState<string[]>([]);
  const [latestDeviceReport, setLatestDeviceReport] = useState<NativeRuntimeDeviceReport | null>(
    () => readFreshDeviceReport()
  );
  const [liveComponentDiag, setLiveComponentDiag] = useState<{
    source: string;
    status: string;
    binaryPath?: string | null;
    abiArchitecture?: string | null;
    elfArchitecture?: string | null;
    executablePermission?: boolean | null;
    dependencyStatus?: string | null;
    exitCode?: number | null;
    stderr?: string | null;
    runtimeVersion?: string | null;
    executionMode?: string | null;
    selinuxBlocked?: boolean;
    mountNoExec?: boolean;
    detail?: string;
  } | null>(null);

  const isValidatingRef = useRef(false);
  const lastValidatedFpRef = useRef<string | null>(null);
  const timerIdsRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timerIdsRef.current) {
      window.clearTimeout(id);
    }
    timerIdsRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  const buildFreshInput = useCallback(
    (
      overrideSettings?: Partial<DesktopSettings>,
      overrideGfx?: GraphicsPreference,
      testJson?: string | null,
      nativeReport?: Box64NativeReport | null,
      snapshotOverride?: NativeRuntimeSnapshot | null,
      deviceOverride?: NativeRuntimeDeviceReport | null
    ): Box64ValidationInput => {
      const freshSnap = snapshotOverride ?? readFreshRuntimeSnapshot(nativeSnapshot);
      const freshReport = deviceOverride ?? readFreshDeviceReport();
      const parsedTest = parseBox64TestFromBridgeJson(testJson);
      const parsedWineTest = parseWineTestFromBridgeJson(testJson);
      const version =
        nativeReport?.box64Version ||
        extractBox64VersionFromLogs(freshSnap, null);

      return {
        bridgeAvailable: typeof window !== 'undefined' && Boolean(window.NexoraAndroidBridge),
        nativeSnapshot: freshSnap,
        deviceReport: freshReport,
        nativeValidationReport: nativeReport ?? null,
        box64Version: version,
        box64Sha256: nativeReport?.box64Sha256 ?? null,
        box64TestStatus: parsedTest.status,
        box64TestDetail: parsedTest.detail,
        wineTestStatus: parsedWineTest.status,
        wineTestDetail: parsedWineTest.detail,
        graphicsPreference: overrideGfx ?? graphicsPreference,
        runtimeIsolationEnabled:
          overrideSettings?.runtimeIsolationEnabled ?? settings.runtimeIsolationEnabled,
        httpsOnlyDownloads:
          overrideSettings?.httpsOnlyDownloads ?? settings.httpsOnlyDownloads,
      };
    },
    [
      nativeSnapshot,
      graphicsPreference,
      settings.runtimeIsolationEnabled,
      settings.httpsOnlyDownloads,
    ]
  );

  const runValidation = useCallback(
    (
      reason: 'auto' | 'manual' | 'repair',
      overrideSettings?: Partial<DesktopSettings>,
      overrideGfx?: GraphicsPreference
    ) => {
      if (isValidatingRef.current) return;
      isValidatingRef.current = true;
      clearTimers();

      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      const freshSnap = readFreshRuntimeSnapshot(nativeSnapshot);
      const freshReport = readFreshDeviceReport();
      setLatestDeviceReport(freshReport);

      setIsValidating(true);
      setValidationProgress(5);
      setActiveCheckIndex(0);
      setValidationPhase(BOX64_CHECK_DEFINITIONS[0].label);
      onStatusChange?.('VALIDATING', extractBox64VersionFromLogs(freshSnap, null));

      // Execute real native checks safely up front inside try/catch (non-fake results)
      let nativeReport: Box64NativeReport | null = null;
      let testJson: string | null = null;

      if (bridge) {
        if (typeof bridge.runBox64ValidationJson === 'function') {
          try {
            nativeReport = parseNativeBox64ReportJson(bridge.runBox64ValidationJson());
          } catch (err) {
            onLog?.(
              'ERROR',
              `[Box64 Bridge] runBox64ValidationJson gagal: ${err instanceof Error ? err.message : 'unknown error'}`
            );
          }
        }
        if (typeof bridge.runComponentTestsJson === 'function') {
          try {
            testJson = bridge.runComponentTestsJson();
          } catch (err) {
            onLog?.(
              'ERROR',
              `[Box64 Bridge] runComponentTestsJson gagal: ${err instanceof Error ? err.message : 'unknown error'}`
            );
          }
        }
      }

      const evalInput = buildFreshInput(
        overrideSettings,
        overrideGfx,
        testJson,
        nativeReport,
        freshSnap,
        freshReport
      );
      const evaluated = evaluateBox64Validation(evalInput);

      // Step through all 10 checks smoothly so the user sees live progress & active check
      const totalSteps = BOX64_CHECK_DEFINITIONS.length;
      const stepDelayMs = reason === 'auto' ? 45 : 75;

      for (let i = 0; i < totalSteps; i++) {
        const def = BOX64_CHECK_DEFINITIONS[i];
        timerIdsRef.current.push(
          window.setTimeout(() => {
            setActiveCheckIndex(i);
            setValidationPhase(def.label);
            setValidationProgress(Math.round(((i + 1) / totalSteps) * 100));
          }, i * stepDelayMs)
        );
      }

      timerIdsRef.current.push(
        window.setTimeout(() => {
          lastValidatedFpRef.current = evaluated.fingerprint;
          savePersistedBox64Validation(evaluated);
          const nextHistory = appendBox64ValidationHistory(evaluated, reason);
          setHistory(nextHistory);
          setResult(evaluated);
          setNativeLogs(readNativeLogs());
          setActiveCheckIndex(-1);
          setValidationProgress(100);
          setValidationPhase('');
          setIsValidating(false);
          isValidatingRef.current = false;
          onStatusChange?.(evaluated.status, evaluated.box64Version);
          onResultChange?.(evaluated, evalInput);

          const logLevel =
            evaluated.status === 'VALIDATED'
              ? 'INFO'
              : evaluated.status === 'FAILED'
                ? 'ERROR'
                : 'WARN';
          onLog?.(
            logLevel,
            `[Box64 Validator · ${reason}] Status=${evaluated.statusLabel} (${evaluated.passedCount} PASS / ${evaluated.failedCount} FAIL / ${evaluated.skippedCount} SKIPPED): ${evaluated.summary}`
          );
        }, totalSteps * stepDelayMs + 60)
      );
    },
    [buildFreshInput, nativeSnapshot, onLog, onResultChange, onStatusChange]
  );

  // Initial load & validation memory check (auto-revalidates only if missing or fingerprint changed)
  useEffect(() => {
    if (isValidatingRef.current) return;
    const baseInput = buildFreshInput();
    const saved = loadPersistedBox64Validation();
    const { reused, invalidationReason } = resolveBox64ValidationMemory(baseInput, saved);
    if (reused) {
      lastValidatedFpRef.current = reused.fingerprint;
      setResult(reused);
      onStatusChange?.(reused.status, reused.box64Version);
      onResultChange?.(reused, baseInput);
      return;
    }
    const currentFingerprint = computeBox64ValidationFingerprint(baseInput);
    if (lastValidatedFpRef.current === currentFingerprint) {
      return;
    }
    if (invalidationReason) {
      onLog?.('INFO', `[Box64 Validator] ${invalidationReason}`);
    }
    runValidation('auto');
  }, [buildFreshInput, onLog, onResultChange, onStatusChange, runValidation]);

  // Listen to native runtime state events so status refreshes automatically on Android APK
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onRuntimeEvent = () => {
      if (!isValidatingRef.current) {
        setLatestDeviceReport(readFreshDeviceReport());
        setNativeLogs(readNativeLogs());
      }
    };
    window.addEventListener('nexora:runtime-state', onRuntimeEvent);
    return () => window.removeEventListener('nexora:runtime-state', onRuntimeEvent);
  }, []);

  const handleValidateAgain = () => {
    if (isValidatingRef.current) return;
    setActionFeedback(null);
    runValidation('manual');
  };

  const handleRepairRuntime = () => {
    if (isValidatingRef.current) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    const settingsPatch: Partial<DesktopSettings> = {};
    let nextGfx: GraphicsPreference | undefined;
    const appliedNotes: string[] = [];

    if (result && result.safeRepairs.length > 0) {
      for (const action of result.safeRepairs) {
        if (action.key === 'runtimeIsolationEnabled') {
          settingsPatch.runtimeIsolationEnabled = true;
        } else if (action.key === 'httpsOnlyDownloads') {
          settingsPatch.httpsOnlyDownloads = true;
        } else if (action.key === 'graphicsPreference') {
          nextGfx = action.newValue as GraphicsPreference;
        }
        appliedNotes.push(action.label);
      }
      if (Object.keys(settingsPatch).length > 0) {
        onUpdateSettings(settingsPatch);
      }
      if (nextGfx) {
        onUpdateGraphicsPreference(nextGfx);
      }
    }

    let nativeRepairStarted = false;
    if (bridge?.repairBuiltInRuntime) {
      try {
        nativeRepairStarted = Boolean(bridge.repairBuiltInRuntime());
      } catch {
        nativeRepairStarted = false;
      }
    }

    if (appliedNotes.length > 0 || nativeRepairStarted) {
      const msg = [
        appliedNotes.length > 0 ? `Konfigurasi diperbaiki: ${appliedNotes.join(', ')}.` : '',
        nativeRepairStarted ? 'Perbaikan non-destruktif runtime native Android dimulai.' : '',
      ]
        .filter(Boolean)
        .join(' ');
      setActionFeedback({ tone: 'success', message: msg });
      onLog?.('INFO', `[Box64 Repair] ${msg}`);
    } else {
      const msg = bridgeAvailable
        ? 'Tidak ada perbaikan konfigurasi otomatis yang diperlukan. Menjalankan validasi ulang untuk memeriksa status terbaru.'
        : 'Pengaturan keamanan lokal sudah optimal. Perbaikan binary/izin native hanya dapat dijalankan pada APK Android 10+ arm64-v8a.';
      setActionFeedback({ tone: 'info', message: msg });
      onLog?.('WARN', `[Box64 Repair] ${msg}`);
    }

    runValidation('repair', settingsPatch, nextGfx);
  };

  const handleClearCache = () => {
    if (isValidatingRef.current) return;
    clearBox64ValidationCache();
    lastValidatedFpRef.current = null;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    let nativeCleared = false;
    if (bridge?.clearRuntimeCache) {
      try {
        nativeCleared = Boolean(bridge.clearRuntimeCache());
      } catch {
        nativeCleared = false;
      }
    }
    setResult(null);
    setHistory([]);
    setNativeLogs(readNativeLogs());
    onStatusChange?.('NEEDS_VALIDATION', null);
    const msg = isId
      ? `Cache validasi & riwayat Box64 dibersihkan${nativeCleared ? ' (termasuk cache sementara native Android)' : ''}. Klik Validate Again untuk pemeriksaan baru.`
      : `Box64 validation cache & history cleared${nativeCleared ? ' (including native temp cache)' : ''}. Click Validate Again to run a fresh check.`;
    setActionFeedback({ tone: 'info', message: msg });
    onLog?.('INFO', `[Box64 Cache] ${msg}`);
  };

  const handleReinstall = () => {
    if (isValidatingRef.current) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.installBuiltInRuntime) {
      try {
        if (bridge.installBuiltInRuntime()) {
          const msg = isId
            ? 'Pemasangan ulang komponen runtime arm64-v8a dimulai melalui native installer...'
            : 'Reinstalling arm64-v8a runtime components via native installer...';
          setActionFeedback({ tone: 'info', message: msg });
          onLog?.('INFO', `[Box64 Reinstall] ${msg}`);
          return;
        }
      } catch {
        // fall through
      }
    }
    if (onReinstallComponents) {
      onReinstallComponents();
      return;
    }
    if (onOpenRuntimeInstaller) {
      onOpenRuntimeInstaller();
      return;
    }
    setActionFeedback({
      tone: 'warn',
      message: isId
        ? 'Reinstall komponen membutuhkan paket resmi arm64-v8a dengan SHA-256 valid pada APK Android 10+.'
        : 'Reinstalling components requires official arm64-v8a packages with valid SHA-256 inside the Android 10+ APK.',
    });
  };

  const handleVerifyFiles = () => {
    if (isValidatingRef.current) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.verifyRuntimeFilesJson) {
      try {
        const raw = bridge.verifyRuntimeFilesJson();
        const parsed = JSON.parse(raw) as { ok?: boolean; summary?: string; files?: Array<{ path?: string; exists?: boolean; elfArch?: string; canExecute?: boolean; noExec?: boolean }> };
        const ok = Boolean(parsed?.ok);
        const msg = parsed?.summary || (ok ? 'Seluruh file runtime terverifikasi.' : 'Sebagian file runtime hilang atau tidak valid.');
        setActionFeedback({ tone: ok ? 'success' : 'warn', message: msg });
        onLog?.(ok ? 'INFO' : 'WARN', `[Verify Files] ${msg}`);
        if (Array.isArray(parsed?.files) && parsed.files.length > 0) {
          for (const f of parsed.files) {
            onLog?.(
              f.exists && !f.noExec ? 'INFO' : 'WARN',
              `[Verify File] ${f.path || '?'} · exists=${Boolean(f.exists)} · elf=${f.elfArch || '?'} · exec=${Boolean(f.canExecute)} · noexec=${Boolean(f.noExec)}`
            );
          }
        }
        setNativeLogs(readNativeLogs());
        setShowDiagnostic(true);
        return;
      } catch (err) {
        const msg = `Gagal memverifikasi file runtime native: ${err instanceof Error ? err.message : 'unknown error'}`;
        setActionFeedback({ tone: 'warn', message: msg });
        onLog?.('ERROR', `[Verify Files] ${msg}`);
        return;
      }
    }
    const msg = isId
      ? 'Verifikasi file ELF, mount noexec, dan izin +x native memerlukan APK Android 10+ arm64-v8a.'
      : 'ELF, noexec mount, and +x file verification requires the Android 10+ arm64-v8a APK.';
    setActionFeedback({ tone: 'info', message: msg });
    onLog?.('WARN', `[Verify Files] ${msg}`);
  };

  const handleRetryBox64 = () => {
    if (isValidatingRef.current) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.retryBox64TestJson) {
      try {
        const raw = bridge.retryBox64TestJson();
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const status = String(parsed.status || 'FAILED').toUpperCase();
        const detail = String(parsed.detail || '');
        setLiveComponentDiag({
          source: 'Box64 Retry',
          status,
          binaryPath: typeof parsed.binaryPath === 'string' ? parsed.binaryPath : null,
          abiArchitecture: typeof parsed.abiArchitecture === 'string' ? parsed.abiArchitecture : null,
          elfArchitecture: typeof parsed.elfArchitecture === 'string' ? parsed.elfArchitecture : null,
          executablePermission: typeof parsed.executablePermission === 'boolean' ? parsed.executablePermission : null,
          dependencyStatus: typeof parsed.dependencyStatus === 'string' ? parsed.dependencyStatus : null,
          exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : null,
          stderr: typeof parsed.stderr === 'string' ? parsed.stderr : null,
          runtimeVersion: typeof parsed.runtimeVersion === 'string' ? parsed.runtimeVersion : null,
          executionMode: typeof parsed.executionMode === 'string' ? parsed.executionMode : null,
          selinuxBlocked: Boolean(parsed.selinuxBlocked),
          mountNoExec: Boolean(parsed.mountNoExec),
          detail,
        });
        const ok = status === 'PASSED';
        setActionFeedback({
          tone: ok ? 'success' : 'warn',
          message: `Retry Box64 → ${status}: ${detail || 'Selesai'}`,
        });
        onLog?.(ok ? 'INFO' : 'ERROR', `[Retry Box64] ${status} · ${detail}`);
        setNativeLogs(readNativeLogs());
        setShowDiagnostic(true);
        runValidation('manual');
        return;
      } catch (err) {
        const msg = `Retry Box64 gagal memanggil native bridge: ${err instanceof Error ? err.message : 'unknown error'}`;
        setActionFeedback({ tone: 'warn', message: msg });
        onLog?.('ERROR', `[Retry Box64] ${msg}`);
        return;
      }
    }
    const msg = isId
      ? 'Eksekusi ulang `box64 --version` tidak tersedia di Web Preview; jalankan di APK Android 10+ arm64-v8a.'
      : 'Retrying `box64 --version` is unavailable in Web Preview; run inside the Android 10+ arm64-v8a APK.';
    setActionFeedback({ tone: 'info', message: msg });
    onLog?.('WARN', `[Retry Box64] ${msg}`);
  };

  const handleRetryWine = () => {
    if (isValidatingRef.current) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.retryWineTestJson) {
      try {
        const raw = bridge.retryWineTestJson();
        const parsed = JSON.parse(raw) as Record<string, unknown>;
        const status = String(parsed.status || 'FAILED').toUpperCase();
        const detail = String(parsed.detail || '');
        setLiveComponentDiag({
          source: 'Wine Retry',
          status,
          binaryPath: typeof parsed.binaryPath === 'string' ? parsed.binaryPath : null,
          abiArchitecture: typeof parsed.abiArchitecture === 'string' ? parsed.abiArchitecture : null,
          elfArchitecture: typeof parsed.elfArchitecture === 'string' ? parsed.elfArchitecture : null,
          executablePermission: typeof parsed.executablePermission === 'boolean' ? parsed.executablePermission : null,
          dependencyStatus: typeof parsed.dependencyStatus === 'string' ? parsed.dependencyStatus : null,
          exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : null,
          stderr: typeof parsed.stderr === 'string' ? parsed.stderr : null,
          runtimeVersion: typeof parsed.runtimeVersion === 'string' ? parsed.runtimeVersion : null,
          executionMode: typeof parsed.executionMode === 'string' ? parsed.executionMode : null,
          selinuxBlocked: Boolean(parsed.selinuxBlocked),
          mountNoExec: Boolean(parsed.mountNoExec),
          detail,
        });
        const ok = status === 'PASSED';
        setActionFeedback({
          tone: ok ? 'success' : 'warn',
          message: `Retry Wine → ${status}: ${detail || 'Selesai'}`,
        });
        onLog?.(ok ? 'INFO' : 'ERROR', `[Retry Wine] ${status} · ${detail}`);
        setNativeLogs(readNativeLogs());
        setShowDiagnostic(true);
        runValidation('manual');
        return;
      } catch (err) {
        const msg = `Retry Wine gagal memanggil native bridge: ${err instanceof Error ? err.message : 'unknown error'}`;
        setActionFeedback({ tone: 'warn', message: msg });
        onLog?.('ERROR', `[Retry Wine] ${msg}`);
        return;
      }
    }
    const msg = isId
      ? 'Pengujian ulang Wine backend & prefix tidak tersedia di Web Preview; jalankan di APK Android 10+ arm64-v8a.'
      : 'Retrying Wine backend & prefix checks is unavailable in Web Preview; run inside the Android 10+ arm64-v8a APK.';
    setActionFeedback({ tone: 'info', message: msg });
    onLog?.('WARN', `[Retry Wine] ${msg}`);
  };

  const handleToggleLogs = () => {
    const next = !showLogs;
    if (next) {
      setNativeLogs(readNativeLogs());
    }
    setShowLogs(next);
  };

  const displayStatus: Box64SmartStatus = isValidating
    ? 'VALIDATING'
    : result?.status ?? 'NEEDS_VALIDATION';
  const meta = BOX64_STATUS_META[displayStatus];
  const checkedAtLabel = result?.checkedAtIso
    ? new Date(result.checkedAtIso).toLocaleString(isId ? 'id-ID' : 'en-US', {
        hour12: false,
      })
    : null;

  return (
    <div className="rounded-xl border border-slate-200/80 dark:border-blue-400/25 bg-slate-50/75 dark:bg-[#060d24]/85 p-3.5 space-y-3 shadow-[0_0_24px_rgba(37,99,235,0.08)]">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8.5 h-8.5 rounded-lg bg-blue-500/15 border border-blue-400/35 flex items-center justify-center shrink-0">
            <Cpu className="w-4 h-4 text-sky-600 dark:text-sky-300" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-white">
                Box64 Smart Validation System
              </span>
              <span
                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10.5px] font-mono font-semibold ${meta.bgClass} ${meta.borderClass} ${meta.textClass}`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${meta.dotClass}`} />
                {meta.label}
              </span>
            </div>
            <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 font-mono">
              {result?.sourceArch || 'x86_64 (PE32+)'} → {result?.targetArch || 'arm64-v8a (Android Bionic)'}
              {' · '}
              {isId ? 'Versi' : 'Version'}: {result?.box64Version || (isId ? 'Belum terdeteksi' : 'Not detected')}
              {' · '}
              {bridgeAvailable ? 'Android Native' : 'Web Preview'}
            </div>
          </div>
        </div>

        {/* Summary counters */}
        {result && !isValidating && (
          <div className="flex items-center gap-1.5 font-mono text-[10.5px] shrink-0">
            <span className="px-2 py-0.5 rounded-md bg-emerald-500/12 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 tabular-nums">
              {result.passedCount} PASS
            </span>
            <span className="px-2 py-0.5 rounded-md bg-rose-500/12 border border-rose-500/30 text-rose-700 dark:text-rose-300 tabular-nums">
              {result.failedCount} FAIL
            </span>
            <span className="px-2 py-0.5 rounded-md bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300 tabular-nums">
              {result.skippedCount} SKIP
            </span>
          </div>
        )}
      </div>

      {/* Diagnostic Action Buttons */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          disabled={isValidating}
          onClick={handleValidateAgain}
          className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          {isValidating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
          Validate Again
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleRepairRuntime}
          className="h-8 px-2.5 rounded-lg border border-sky-400/40 bg-sky-500/12 hover:bg-sky-500/20 disabled:opacity-60 text-sky-800 dark:text-sky-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Wrench className="w-3.5 h-3.5" />
          Repair Runtime
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleVerifyFiles}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Verify Files
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleRetryBox64}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Cpu className="w-3.5 h-3.5" />
          Retry Box64
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleRetryWine}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Retry Wine
        </button>

        <button
          type="button"
          onClick={() => setShowDiagnostic((v) => !v)}
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showDiagnostic
              ? 'border-blue-400/60 bg-blue-500/20 text-blue-800 dark:text-blue-200'
              : 'border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 text-slate-700 dark:text-slate-200'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          View Diagnostic
        </button>

        <button
          type="button"
          onClick={handleToggleLogs}
          className={`h-8 px-2.5 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
            showLogs
              ? 'border-blue-400/60 bg-blue-500/20 text-blue-800 dark:text-blue-200'
              : 'border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 text-slate-700 dark:text-slate-200'
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          View Full Logs
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleClearCache}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Trash2 className="w-3.5 h-3.5" />
          Clear Cache
        </button>

        <button
          type="button"
          disabled={isValidating}
          onClick={handleReinstall}
          className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/10 disabled:opacity-60 text-slate-700 dark:text-slate-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          Reinstall Components
        </button>
      </div>

      {/* Live validation progress */}
      {isValidating && (
        <div className="space-y-1.5 rounded-lg border border-blue-400/25 bg-blue-500/8 p-2.5">
          <div className="flex items-center justify-between gap-2 text-[11px] text-sky-700 dark:text-sky-300">
            <span className="truncate font-medium">
              {isId ? 'Memeriksa' : 'Running'}: {validationPhase || 'Initializing...'}
            </span>
            <span className="font-mono tabular-nums shrink-0 font-semibold">
              {activeCheckIndex >= 0 ? `${activeCheckIndex + 1}/10 · ` : ''}
              {validationProgress}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-blue-500 to-sky-400 transition-all duration-150"
              style={{ width: `${Math.max(5, validationProgress)}%` }}
            />
          </div>
        </div>
      )}

      {/* Action feedback */}
      {actionFeedback && (
        <div
          className={`p-2.5 rounded-lg border text-[11px] ${
            actionFeedback.tone === 'success'
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-800 dark:text-emerald-200'
              : actionFeedback.tone === 'warn'
                ? 'bg-amber-500/10 border-amber-400/35 text-amber-800 dark:text-amber-200'
                : 'bg-sky-500/10 border-sky-400/35 text-sky-800 dark:text-sky-200'
          }`}
        >
          {actionFeedback.message}
        </div>
      )}

      {/* Summary & validation memory metadata */}
      {result && !isValidating && (
        <div className="space-y-1.5">
          <p className="text-[11.5px] text-slate-700 dark:text-slate-200 leading-relaxed">
            {result.summary}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <History className="w-3 h-3" />
              {result.reusedFromMemory
                ? isId
                  ? 'Dipulihkan dari memori validasi'
                  : 'Loaded from validation memory'
                : isId
                  ? 'Riwayat validasi terbaru tersimpan'
                  : 'Latest validation saved to history'}
            </span>
            {checkedAtLabel && <span className="font-mono tabular-nums">{checkedAtLabel}</span>}
          </div>
        </div>
      )}

      {/* Expandable Diagnostic Panel (auto-visible on failure or toggle) */}
      {(showDiagnostic || result?.status === 'FAILED') && (
        <div className="rounded-lg border border-blue-400/25 bg-white/75 dark:bg-[#040a1d]/90 p-3 space-y-2.5 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-slate-900 dark:text-white">
              {isId ? 'Diagnostik Runtime & Riwayat Validasi' : 'Runtime Diagnostics & Validation History'}
            </span>
            <span className="font-mono text-[10px] text-sky-600 dark:text-sky-300">
              {bridgeAvailable ? 'BRIDGE CONNECTED' : 'WEB PREVIEW (NO NATIVE BRIDGE)'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[10.5px]">
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">ABI Architecture</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {liveComponentDiag?.abiArchitecture || latestDeviceReport?.primaryAbi || 'browser-js'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">ELF Architecture</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5 break-all">
                {liveComponentDiag?.elfArchitecture || result?.elfArch || 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Exec Permission</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {typeof (liveComponentDiag?.executablePermission ?? result?.executablePermission) === 'boolean'
                  ? (liveComponentDiag?.executablePermission ?? result?.executablePermission)
                    ? 'YES (+x)'
                    : 'NO'
                  : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Exit Code</div>
              <div
                className={`font-semibold mt-0.5 ${
                  (liveComponentDiag?.exitCode ?? result?.exitCode) === 0
                    ? 'text-emerald-600 dark:text-emerald-300'
                    : (liveComponentDiag?.exitCode ?? result?.exitCode) != null
                      ? 'text-rose-600 dark:text-rose-300'
                      : 'text-slate-900 dark:text-white'
                }`}
              >
                {(liveComponentDiag?.exitCode ?? result?.exitCode) != null
                  ? String(liveComponentDiag?.exitCode ?? result?.exitCode)
                  : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Box64 Version</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {result?.box64Version || liveComponentDiag?.runtimeVersion || 'Not detected'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Wine Version</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {result?.wineVersion || 'Not detected'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Android API</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {latestDeviceReport?.sdkInt ? `API ${latestDeviceReport.sdkInt}` : 'N/A'}
              </div>
            </div>
            <div className="p-2 rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15">
              <div className="text-slate-500 dark:text-slate-400 text-[9.5px]">Vulkan / Policy</div>
              <div className="text-slate-900 dark:text-white font-semibold mt-0.5">
                {latestDeviceReport
                  ? latestDeviceReport.hasVulkanLoader
                    ? `VK · ${graphicsPreference.toUpperCase()}`
                    : `NO VK · ${graphicsPreference.toUpperCase()}`
                  : graphicsPreference.toUpperCase()}
              </div>
            </div>
          </div>

          <div className="rounded-md bg-slate-100/80 dark:bg-[#081230] border border-slate-200 dark:border-blue-400/15 p-2 font-mono text-[10px] space-y-1 text-slate-700 dark:text-slate-300 break-all">
            <div>
              <span className="text-slate-500 dark:text-slate-400">Binary path: </span>
              {liveComponentDiag?.binaryPath || result?.binaryPath || 'N/A'}
            </div>
            <div>
              <span className="text-slate-500 dark:text-slate-400">Dependency status: </span>
              {liveComponentDiag?.dependencyStatus || result?.dependencyStatus || 'N/A'}
            </div>
            {(liveComponentDiag?.executionMode || result?.executionMode) && (
              <div>
                <span className="text-slate-500 dark:text-slate-400">Execution mode: </span>
                {liveComponentDiag?.executionMode || result?.executionMode}
              </div>
            )}
            {(liveComponentDiag?.selinuxBlocked || result?.selinuxBlocked) && (
              <div className="text-rose-600 dark:text-rose-300 font-semibold">
                SELinux W^X / error=13 (EACCES): eksekusi dari filesDir (app_data_file) diblokir oleh Android 10+.
              </div>
            )}
            {(liveComponentDiag?.mountNoExec || result?.mountNoExec) && (
              <div className="text-rose-600 dark:text-rose-300 font-semibold">
                Mount flag noexec terdeteksi pada direktori binary.
              </div>
            )}
            {result?.box64Sha256 && <div>SHA-256: {result.box64Sha256}</div>}
            {result?.interpreter && (
              <div className={result.isGlibc ? 'text-rose-500 dark:text-rose-300' : ''}>
                PT_INTERP: {result.interpreter}
                {result.isGlibc ? ' (glibc rootfs required)' : ''}
              </div>
            )}
            {(liveComponentDiag?.stderr || result?.stderr) && (
              <div className="mt-1 p-1.5 rounded bg-slate-950 text-rose-300 whitespace-pre-wrap break-words max-h-28 overflow-y-auto nexora-scrollbar">
                <span className="text-slate-400">stderr: </span>
                {liveComponentDiag?.stderr || result?.stderr}
              </div>
            )}
          </div>
          {history.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10.5px] font-medium text-slate-600 dark:text-slate-300">
                {isId ? 'Riwayat Validasi Terbaru' : 'Recent Validation History'} ({history.length})
              </div>
              <div className="max-h-28 overflow-y-auto nexora-scrollbar divide-y divide-slate-200/70 dark:divide-blue-400/10 rounded-md border border-slate-200/70 dark:border-blue-400/15 bg-slate-50/70 dark:bg-[#050b20]/70 font-mono text-[10px]">
                {history.slice(0, 8).map((entry) => (
                  <div key={entry.id} className="px-2.5 py-1.5 flex items-center justify-between gap-2">
                    <span className="truncate text-slate-600 dark:text-slate-300">
                      {new Date(entry.checkedAtIso).toLocaleTimeString(isId ? 'id-ID' : 'en-US', {
                        hour12: false,
                      })}{' '}
                      · {entry.trigger} · {entry.passedCount}P/{entry.failedCount}F/{entry.skippedCount}S
                    </span>
                    <span className={`font-semibold shrink-0 ${BOX64_STATUS_META[entry.status].textClass}`}>
                      {BOX64_STATUS_META[entry.status].shortLabel}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Expandable Full Logs Panel */}
      {showLogs && (
        <div className="rounded-lg border border-blue-400/25 bg-slate-950/90 p-3 space-y-2 text-[10.5px] font-mono">
          <div className="flex items-center justify-between text-sky-300">
            <span className="font-semibold">
              {isId ? 'Log Lengkap Validasi & Runtime Native' : 'Full Validation & Native Runtime Logs'}
            </span>
            <span className="text-slate-400">
              {sessionLogs.length + nativeLogs.length} lines
            </span>
          </div>
          {result?.stderr && (
            <div className="p-2 rounded bg-rose-950/50 border border-rose-500/30 text-rose-200 whitespace-pre-wrap break-words max-h-28 overflow-y-auto nexora-scrollbar">
              <div className="text-[10px] text-rose-300 font-semibold mb-0.5">Last Native stderr</div>
              {result.stderr}
            </div>
          )}
          {sessionLogs.length === 0 && nativeLogs.length === 0 ? (
            <p className="text-slate-400">
              {isId ? 'Belum ada log validasi pada sesi ini.' : 'No validation logs recorded yet.'}
            </p>
          ) : (
            <div className="max-h-64 overflow-y-auto nexora-scrollbar space-y-1 text-slate-200">
              {sessionLogs.slice(0, 60).map((log, i) => (
                <div key={`sess-${i}`} className="flex items-start gap-2">
                  <span className="text-slate-500 shrink-0 tabular-nums">{log.time || log.timestamp || ''}</span>
                  <span
                    className={
                      log.level === 'ERROR'
                        ? 'text-rose-400 shrink-0'
                        : log.level === 'WARN'
                          ? 'text-amber-300 shrink-0'
                          : 'text-sky-300 shrink-0'
                    }
                  >
                    {log.level}
                  </span>
                  <span className="break-words">{log.message}</span>
                </div>
              ))}
              {nativeLogs.map((line, i) => (
                <div key={`nat-${i}`} className="text-slate-300 break-words">
                  {line}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 10-point validation matrix */}
      {result && (
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 rounded-lg border border-slate-200/70 dark:border-blue-400/20 bg-white/70 dark:bg-[#04091b]/75">
          {result.checks.map((chk, idx) => {
            const isActive = isValidating && activeCheckIndex === idx;
            return (
              <div
                key={chk.id}
                className={`px-3 py-2 flex items-start gap-2.5 text-[11px] transition-colors ${
                  isActive ? 'bg-blue-500/12' : ''
                }`}
              >
                {isActive ? (
                  <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin shrink-0 mt-0.5" />
                ) : (
                  <CheckStateIcon state={chk.state} />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {chk.label}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-semibold shrink-0 px-1.5 py-0.5 rounded ${
                        chk.state === 'PASS'
                          ? 'bg-emerald-500/12 text-emerald-600 dark:text-emerald-300'
                          : chk.state === 'FAIL'
                            ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                            : 'bg-amber-500/12 text-amber-600 dark:text-amber-300'
                      }`}
                    >
                      {chk.state}
                    </span>
                  </div>
                  <p className="text-[10.5px] text-slate-600 dark:text-slate-400 mt-0.5 leading-relaxed">
                    {chk.detail}
                  </p>
                  {chk.state !== 'PASS' && (chk.cause || chk.remediation) && (
                    <div className="mt-1 pl-2 border-l-2 border-blue-400/35 space-y-0.5 text-[10px]">
                      {chk.cause && (
                        <div className="text-slate-500 dark:text-slate-400">
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {isId ? 'Penyebab: ' : 'Cause: '}
                          </span>
                          {chk.cause}
                        </div>
                      )}
                      {chk.remediation && (
                        <div className="text-sky-700 dark:text-sky-300">
                          <span className="font-semibold">
                            {isId ? 'Solusi: ' : 'Solution: '}
                          </span>
                          {chk.remediation}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Required actions summary */}
      {result && !isValidating && result.manualActions.length > 0 && (
        <div className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-400/30 space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-amber-800 dark:text-amber-200">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>{isId ? 'Tindakan yang Diperlukan' : 'Required Actions'}</span>
          </div>
          <ul className="list-disc pl-4 space-y-0.5 text-[10.5px] text-amber-900/90 dark:text-amber-100/90">
            {result.manualActions.map((step, idx) => (
              <li key={idx}>{step}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
