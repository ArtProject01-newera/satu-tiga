import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Cpu,
  History,
  Loader2,
  RefreshCw,
  ShieldAlert,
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
  BOX64_STATUS_META,
  computeBox64ValidationFingerprint,
  evaluateBox64Validation,
  extractBox64VersionFromLogs,
  loadPersistedBox64Validation,
  parseBox64TestFromBridgeJson,
  resolveBox64ValidationMemory,
  savePersistedBox64Validation,
  type Box64CheckState,
  type Box64ValidationInput,
  type Box64ValidationResult,
  type Box64SmartStatus,
} from '../../../utils/box64SmartValidator';

interface Box64SmartValidatorCardProps {
  settings: DesktopSettings;
  nativeSnapshot: NativeRuntimeSnapshot | null;
  graphicsPreference: GraphicsPreference;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onUpdateGraphicsPreference: (pref: GraphicsPreference) => void;
  onLog?: (level: 'INFO' | 'WARN' | 'ERROR', message: string) => void;
  onStatusChange?: (status: Box64SmartStatus, version: string | null) => void;
}

function readBridgeDeviceReport(): NativeRuntimeDeviceReport | null {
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

function CheckStateIcon({ state }: { state: Box64CheckState }) {
  if (state === 'PASS') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (state === 'FAIL') return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  if (state === 'WARN') return <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
  return <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />;
}

export function Box64SmartValidatorCard({
  settings,
  nativeSnapshot,
  graphicsPreference,
  onUpdateSettings,
  onUpdateGraphicsPreference,
  onLog,
  onStatusChange,
}: Box64SmartValidatorCardProps) {
  const isId = settings.language === 'id';
  const bridge =
    typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  const bridgeAvailable = Boolean(bridge);

  const deviceReport = useMemo(() => readBridgeDeviceReport(), [bridgeAvailable]);
  const box64Version = useMemo(
    () => extractBox64VersionFromLogs(nativeSnapshot, null),
    [nativeSnapshot]
  );

  const [isValidating, setIsValidating] = useState(false);
  const [validationProgress, setValidationProgress] = useState(0);
  const [validationPhase, setValidationPhase] = useState('');
  const [result, setResult] = useState<Box64ValidationResult | null>(null);
  const [repairFeedback, setRepairFeedback] = useState<string | null>(null);
  const lastValidatedFpRef = useRef<string | null>(null);
  const timerIdsRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timerIdsRef.current) {
      window.clearTimeout(id);
    }
    timerIdsRef.current = [];
  };

  useEffect(() => () => clearTimers(), []);

  const buildInput = useCallback(
    (
      overrideSettings?: Partial<DesktopSettings>,
      overrideGfx?: GraphicsPreference,
      testJson?: string | null
    ): Box64ValidationInput => {
      const parsedTest = parseBox64TestFromBridgeJson(testJson);
      return {
        bridgeAvailable,
        nativeSnapshot,
        deviceReport,
        box64Version,
        box64TestStatus: parsedTest.status,
        box64TestDetail: parsedTest.detail,
        graphicsPreference: overrideGfx ?? graphicsPreference,
        runtimeIsolationEnabled:
          overrideSettings?.runtimeIsolationEnabled ?? settings.runtimeIsolationEnabled,
        httpsOnlyDownloads:
          overrideSettings?.httpsOnlyDownloads ?? settings.httpsOnlyDownloads,
      };
    },
    [
      bridgeAvailable,
      nativeSnapshot,
      deviceReport,
      box64Version,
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
      clearTimers();
      setIsValidating(true);
      setValidationProgress(15);
      setValidationPhase(
        isId ? 'Memeriksa keberadaan binary Box64...' : 'Checking Box64 binary...'
      );
      onStatusChange?.('VALIDATING', box64Version);

      const phases: Array<[number, number, string]> = [
        [120, 35, isId ? 'Memverifikasi arsitektur ARM64-v8a...' : 'Verifying ARM64-v8a architecture...'],
        [240, 58, isId ? 'Memeriksa dependency Wine, Mesa & Bionic...' : 'Checking Wine, Mesa & Bionic dependencies...'],
        [360, 78, isId ? 'Memverifikasi integritas SHA-256 & konfigurasi...' : 'Checking SHA-256 integrity & config...'],
        [480, 92, isId ? 'Menjalankan probe kemampuan eksekusi...' : 'Running execution capability check...'],
      ];

      for (const [delay, pct, label] of phases) {
        timerIdsRef.current.push(
          window.setTimeout(() => {
            setValidationProgress(pct);
            setValidationPhase(label);
          }, delay)
        );
      }

      timerIdsRef.current.push(
        window.setTimeout(() => {
          let testJson: string | null = null;
          if (bridge && typeof bridge.runComponentTestsJson === 'function') {
            try {
              testJson = bridge.runComponentTestsJson();
            } catch {
              testJson = null;
            }
          }
          const evalInput = buildInput(overrideSettings, overrideGfx, testJson);
          const evaluated = evaluateBox64Validation(evalInput);
          lastValidatedFpRef.current = evaluated.fingerprint;
          savePersistedBox64Validation(evaluated);
          setResult(evaluated);
          setValidationProgress(100);
          setValidationPhase('');
          setIsValidating(false);
          onStatusChange?.(evaluated.status, evaluated.box64Version);
          const logLevel =
            evaluated.status === 'VALIDATED'
              ? 'INFO'
              : evaluated.status === 'INVALID'
                ? 'ERROR'
                : 'WARN';
          onLog?.(
            logLevel,
            `[Box64 Validator · ${reason}] Status=${evaluated.statusLabel}: ${evaluated.summary}`
          );
        }, 620)
      );
    },
    [bridge, box64Version, buildInput, isId, onLog, onStatusChange]
  );

  // Validation memory check: reuse matching result without redundant re-validation,
  // auto-run ONLY when never validated or fingerprint changed.
  useEffect(() => {
    const baseInput = buildInput();
    const saved = loadPersistedBox64Validation();
    const { reused, invalidationReason } = resolveBox64ValidationMemory(baseInput, saved);
    if (reused) {
      lastValidatedFpRef.current = reused.fingerprint;
      setResult(reused);
      onStatusChange?.(reused.status, reused.box64Version);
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
  }, [buildInput, onLog, onStatusChange, runValidation]);

  const handleSafeRepair = () => {
    if (!result || result.safeRepairs.length === 0) return;
    const settingsPatch: Partial<DesktopSettings> = {};
    let nextGfx: GraphicsPreference | undefined;
    const appliedLabels: string[] = [];

    for (const action of result.safeRepairs) {
      if (action.key === 'runtimeIsolationEnabled') {
        settingsPatch.runtimeIsolationEnabled = true;
      } else if (action.key === 'httpsOnlyDownloads') {
        settingsPatch.httpsOnlyDownloads = true;
      } else if (action.key === 'graphicsPreference') {
        nextGfx = action.newValue as GraphicsPreference;
      }
      appliedLabels.push(action.label);
    }

    if (Object.keys(settingsPatch).length > 0) {
      onUpdateSettings(settingsPatch);
    }
    if (nextGfx) {
      onUpdateGraphicsPreference(nextGfx);
    }
    const msg = `Perbaikan konfigurasi aman diterapkan: ${appliedLabels.join(', ')}. Binary Box64 dan engine tidak diubah.`;
    setRepairFeedback(msg);
    onLog?.('INFO', `[Box64 Auto-Repair] ${msg}`);
    runValidation('repair', settingsPatch, nextGfx);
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
    <div className="rounded-xl border border-slate-200/80 dark:border-blue-400/20 bg-slate-50/70 dark:bg-[#070f2b]/70 p-3.5 space-y-3">
      {/* Header row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-400/30 flex items-center justify-center shrink-0">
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
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!isValidating && result && result.safeRepairs.length > 0 && (
            <button
              type="button"
              onClick={handleSafeRepair}
              className="h-8 px-2.5 rounded-lg border border-amber-400/50 bg-amber-500/15 hover:bg-amber-500/25 text-amber-800 dark:text-amber-200 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Wrench className="w-3.5 h-3.5" />
              {isId ? 'Perbaiki Konfigurasi' : 'Repair Config'}
            </button>
          )}
          <button
            type="button"
            disabled={isValidating}
            onClick={() => {
              setRepairFeedback(null);
              runValidation('manual');
            }}
            className="h-8 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            {isValidating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" />
            )}
            {isId ? 'Validasi Ulang' : 'Re-validate'}
          </button>
        </div>
      </div>

      {/* Live validation progress */}
      {isValidating && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] text-sky-700 dark:text-sky-300">
            <span>{validationPhase || (isId ? 'Menjalankan validasi...' : 'Validating...')}</span>
            <span className="font-mono tabular-nums">{validationProgress}%</span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-sky-500 transition-all duration-150"
              style={{ width: `${validationProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Summary & validation memory metadata */}
      {result && !isValidating && (
        <div className="space-y-2">
          <p className="text-[11.5px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {result.summary}
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
            <span className="inline-flex items-center gap-1">
              <History className="w-3 h-3" />
              {result.reusedFromMemory
                ? isId
                  ? 'Dipulihkan dari memori validasi (tanpa uji ulang)'
                  : 'Loaded from validation memory'
                : isId
                  ? 'Hasil validasi terbaru tersimpan'
                  : 'Fresh validation saved'}
            </span>
            {checkedAtLabel && (
              <span className="font-mono tabular-nums">{checkedAtLabel}</span>
            )}
          </div>
        </div>
      )}

      {/* Safe auto-repair feedback */}
      {repairFeedback && (
        <div className="p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-400/35 text-[11px] text-emerald-800 dark:text-emerald-200">
          {repairFeedback}
        </div>
      )}

      {/* 6-point check matrix */}
      {result && (
        <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15 rounded-lg border border-slate-200/70 dark:border-blue-400/15 bg-white/60 dark:bg-[#050b20]/60">
          {result.checks.map((chk) => (
            <div key={chk.id} className="px-3 py-2 flex items-start gap-2.5 text-[11px]">
              <CheckStateIcon state={chk.state} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {chk.label}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold shrink-0 ${
                      chk.state === 'PASS'
                        ? 'text-emerald-600 dark:text-emerald-300'
                        : chk.state === 'FAIL'
                          ? 'text-rose-600 dark:text-rose-300'
                          : chk.state === 'WARN'
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-slate-500'
                    }`}
                  >
                    {chk.state}
                  </span>
                </div>
                <p className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
                  {chk.detail}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Non-auto-repairable guidance */}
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
