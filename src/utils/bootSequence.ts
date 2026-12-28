import type { NativeRuntimeSnapshot } from './applicationLaunchManager';
import { evaluateArchitectureBreakdown, isRuntimeSnapshotReady, type FirstLaunchMemory } from './firstLaunchSetup';
import { probeBrowserGpu } from './gpuProbe';

export type BootStepId =
  | 'init_app'
  | 'load_config'
  | 'check_runtime'
  | 'init_components'
  | 'prepare_desktop'
  | 'init_ui_engine'
  | 'transition_lock';

export type BootStepStatus = 'pending' | 'running' | 'completed' | 'warning' | 'failed';

export interface BootStepDefinition {
  id: BootStepId;
  order: number;
  title: string;
  loadingLabel: string;
  weightPercent: number;
}

export interface BootLogEntry {
  id: string;
  timestamp: string;
  stepId: BootStepId;
  level: 'INFO' | 'WARN' | 'ERROR';
  message: string;
}

export interface BootStepState {
  id: BootStepId;
  order: number;
  title: string;
  loadingLabel: string;
  status: BootStepStatus;
  detail: string;
  durationMs: number | null;
}

export interface BootErrorState {
  stepId: BootStepId;
  stepTitle: string;
  code: string;
  message: string;
  suggestion: string;
}

export type BootRuntimeOutcome =
  | 'ready'
  | 'setup_required'
  | 'web_preview'
  | 'fatal_error';

export const BOOT_STEP_DEFINITIONS: ReadonlyArray<BootStepDefinition> = [
  {
    id: 'init_app',
    order: 1,
    title: 'Initialize Application',
    loadingLabel: 'Initializing NEXORA...',
    weightPercent: 12,
  },
  {
    id: 'load_config',
    order: 2,
    title: 'Load User Configuration',
    loadingLabel: 'Loading User Configuration...',
    weightPercent: 14,
  },
  {
    id: 'check_runtime',
    order: 3,
    title: 'Check Runtime Status',
    loadingLabel: 'Checking Runtime...',
    weightPercent: 20,
  },
  {
    id: 'init_components',
    order: 4,
    title: 'Initialize System Components',
    loadingLabel: 'Loading System Components...',
    weightPercent: 18,
  },
  {
    id: 'prepare_desktop',
    order: 5,
    title: 'Prepare Desktop Environment',
    loadingLabel: 'Preparing Desktop Environment...',
    weightPercent: 16,
  },
  {
    id: 'init_ui_engine',
    order: 6,
    title: 'Initialize UI Engine',
    loadingLabel: 'Initializing UI Engine...',
    weightPercent: 14,
  },
  {
    id: 'transition_lock',
    order: 7,
    title: 'Transition to Lock Screen',
    loadingLabel: 'Starting Windows Environment...',
    weightPercent: 6,
  },
];

export function createInitialBootSteps(): BootStepState[] {
  return BOOT_STEP_DEFINITIONS.map((def) => ({
    id: def.id,
    order: def.order,
    title: def.title,
    loadingLabel: def.loadingLabel,
    status: 'pending',
    detail: '',
    durationMs: null,
  }));
}

/**
 * Computes real boot progress percentage solely from finished steps.
 * Never fabricates 100% if any step is still pending/running or failed.
 */
export function computeBootProgress(steps: ReadonlyArray<BootStepState>): number {
  let completedWeight = 0;
  let totalWeight = 0;
  for (const def of BOOT_STEP_DEFINITIONS) {
    totalWeight += def.weightPercent;
    const step = steps.find((s) => s.id === def.id);
    if (!step) continue;
    if (step.status === 'completed' || step.status === 'warning') {
      completedWeight += def.weightPercent;
    }
  }
  if (totalWeight <= 0) return 0;
  const pct = Math.round((completedWeight / totalWeight) * 100);
  const allDone = steps.length === BOOT_STEP_DEFINITIONS.length &&
    steps.every((s) => s.status === 'completed' || s.status === 'warning');
  return allDone ? 100 : Math.min(99, Math.max(0, pct));
}

export function classifyNativeRuntimeForBoot(params: {
  isNativeAndroid: boolean;
  snapshot: NativeRuntimeSnapshot | null;
}): {
  outcome: BootRuntimeOutcome;
  message: string;
  fatalError?: Omit<BootErrorState, 'stepId' | 'stepTitle'>;
} {
  if (!params.isNativeAndroid) {
    return {
      outcome: 'web_preview',
      message: 'Web Preview mode detected — native Android bridge not attached.',
    };
  }
  const snap = params.snapshot;
  if (!snap) {
    return {
      outcome: 'setup_required',
      message: 'Runtime snapshot unavailable — setup verification will run after Lock Screen.',
    };
  }
  if (isRuntimeSnapshotReady(snap)) {
    return {
      outcome: 'ready',
      message: `Runtime ready (${snap.verifiedComponentIds.length} components verified).`,
    };
  }

  const state = (snap.state || '').toUpperCase();
  const msgLower = (snap.message || '').toLowerCase();
  const isMisclassifiedMissingRuntime =
    (state === 'DEVICE_UNSUPPORTED' || state === 'UNSUPPORTED' || state === 'FAILED') &&
    (msgLower.includes('belum terpasang') ||
      msgLower.includes('belum terverifikasi') ||
      msgLower.includes('runtime_not_installed') ||
      msgLower.includes('runtime_missing')) &&
    !msgLower.includes('api 29') &&
    !msgLower.includes('ruang penyimpanan') &&
    !msgLower.includes('tidak ada abi');

  if (
    state === 'RUNTIME_NOT_INSTALLED' ||
    state === 'RUNTIME_MISSING' ||
    state === 'NOT_INSTALLED' ||
    state === 'DEVICE_SUPPORTED' ||
    isMisclassifiedMissingRuntime
  ) {
    return {
      outcome: 'setup_required',
      message:
        snap.message ||
        'Runtime packages are not yet installed — Initial Setup will guide installation after unlock.',
    };
  }

  if (state === 'RUNTIME_DOWNLOAD_FAILED' || state === 'DOWNLOAD_FAILED') {
    return {
      outcome: 'setup_required',
      message:
        snap.message ||
        'Previous runtime download was interrupted — you can resume or retry inside Initial Setup.',
    };
  }

  if (
    state === 'DEVICE_UNSUPPORTED' ||
    state === 'UNSUPPORTED' ||
    state === 'RUNTIME_ARCH_MISMATCH' ||
    state === 'RUNTIME_DEPENDENCY_MISSING' ||
    state === 'CHECKSUM_FAILED' ||
    state === 'INSTALLATION_FAILED' ||
    state === 'ERROR' ||
    state === 'FAILED'
  ) {
    return {
      outcome: 'fatal_error',
      message: snap.message || `Runtime startup error (${state}).`,
      fatalError: {
        code: state,
        message: snap.message || `Startup check failed with runtime state ${state}.`,
        suggestion:
          state === 'CHECKSUM_FAILED'
            ? 'Integrity verification failed. Open Logs to inspect details, then retry boot or run Repair in Initial Setup.'
            : state === 'RUNTIME_ARCH_MISMATCH'
              ? 'Installed runtime binary architecture does not match this device ABI. Remove mismatched files and reinstall the matching ABI package.'
              : state === 'RUNTIME_DEPENDENCY_MISSING'
                ? 'One or more required runtime dependencies are missing. Open Logs and run Repair in Initial Setup.'
                : state === 'DEVICE_UNSUPPORTED' || state === 'UNSUPPORTED'
                  ? 'This device architecture or Android version does not meet NEXORA requirements.'
                  : 'Review startup logs for runtime details and tap Retry once resolved.',
      },
    };
  }

  return {
    outcome: 'setup_required',
    message: `Runtime state: ${snap.state}.`,
  };
}

export function resolveBootParticleBudget(params: {
  powerSaver?: boolean;
  deviceMemoryGb?: number | null;
  hardwareConcurrency?: number | null;
  prefersReducedMotion?: boolean;
}): number {
  if (params.prefersReducedMotion || params.powerSaver) return 0;
  const mem = typeof params.deviceMemoryGb === 'number' ? params.deviceMemoryGb : null;
  const cores = typeof params.hardwareConcurrency === 'number' ? params.hardwareConcurrency : null;
  if ((mem !== null && mem <= 3) || (cores !== null && cores <= 4)) {
    return 8;
  }
  return 22;
}

export interface BootSequenceCallbacks {
  onStepUpdate: (steps: BootStepState[], progressPercent: number, activeLabel: string) => void;
  onLog: (entry: BootLogEntry) => void;
  onError: (error: BootErrorState, steps: BootStepState[], progressPercent: number) => void;
  onComplete: (steps: BootStepState[], outcome: BootRuntimeOutcome) => void;
}

export interface BootSequenceContext {
  isCancelled: () => boolean;
  loadUserConfig: () => Promise<FirstLaunchMemory>;
  getNativeSnapshot: () => NativeRuntimeSnapshot | null;
  isNativeAndroid: boolean;
  initSystemComponents: () => Promise<number>;
  prepareDesktopEnvironment: () => Promise<string>;
  preloadUiEngine: () => Promise<void>;
  /** Minimum subtle settle frame (ms) so the real boot progress never flashes unreadably. */
  minStepSettleMs?: number;
}

function nowTimeStamp(): string {
  return new Date().toLocaleTimeString('id-ID', { hour12: false });
}

function safeFrameYield(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes the real 7-step NEXORA boot sequence.
 * Progress strictly reflects completed steps; errors halt before Lock Screen.
 */
export async function runNexoraBootSequence(
  ctx: BootSequenceContext,
  callbacks: BootSequenceCallbacks
): Promise<boolean> {
  const steps = createInitialBootSteps();
  const settleMs = ctx.minStepSettleMs ?? 90;
  let runtimeOutcome: BootRuntimeOutcome = 'web_preview';

  const emitLog = (stepId: BootStepId, level: BootLogEntry['level'], message: string) => {
    callbacks.onLog({
      id: `${stepId}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: nowTimeStamp(),
      stepId,
      level,
      message,
    });
  };

  const setStep = (
    id: BootStepId,
    status: BootStepStatus,
    detail: string,
    durationMs: number | null = null
  ) => {
    const idx = steps.findIndex((s) => s.id === id);
    if (idx < 0) return;
    steps[idx] = { ...steps[idx], status, detail, durationMs };
    const pct = computeBootProgress(steps);
    const active = steps[idx];
    callbacks.onStepUpdate([...steps], pct, active.loadingLabel);
  };

  const executeStep = async (
    id: BootStepId,
    runner: () => Promise<{
      status?: BootStepStatus;
      detail: string;
      logLevel?: BootLogEntry['level'];
      fatalError?: Omit<BootErrorState, 'stepId' | 'stepTitle'>;
    }>
  ): Promise<boolean> => {
    if (ctx.isCancelled()) return false;
    const def = BOOT_STEP_DEFINITIONS.find((d) => d.id === id)!;
    const start = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setStep(id, 'running', '');
    try {
      const result = await runner();
      if (ctx.isCancelled()) return false;
      const elapsed = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
      );
      if (result.fatalError) {
        setStep(id, 'failed', result.fatalError.message, elapsed);
        emitLog(id, 'ERROR', `${result.fatalError.code}: ${result.fatalError.message}`);
        callbacks.onError(
          {
            stepId: id,
            stepTitle: def.title,
            ...result.fatalError,
          },
          [...steps],
          computeBootProgress(steps)
        );
        return false;
      }
      if (elapsed < settleMs) {
        await safeFrameYield(settleMs - elapsed);
        if (ctx.isCancelled()) return false;
      }
      const status = result.status ?? 'completed';
      setStep(id, status, result.detail, elapsed);
      emitLog(id, result.logLevel ?? (status === 'warning' ? 'WARN' : 'INFO'), result.detail);
      return true;
    } catch (err) {
      if (ctx.isCancelled()) return false;
      const elapsed = Math.round(
        (typeof performance !== 'undefined' ? performance.now() : Date.now()) - start
      );
      const message = err instanceof Error ? err.message : String(err || 'Unknown startup error');
      setStep(id, 'failed', message, elapsed);
      emitLog(id, 'ERROR', message);
      callbacks.onError(
        {
          stepId: id,
          stepTitle: def.title,
          code: 'BOOT_STEP_FAILED',
          message,
          suggestion: 'Inspect startup logs below and tap Retry to re-run initialization.',
        },
        [...steps],
        computeBootProgress(steps)
      );
      return false;
    }
  };

  // 1. Initialize Application
  const ok1 = await executeStep('init_app', async () => {
    const hasWindow = typeof window !== 'undefined';
    const hasStorage = typeof localStorage !== 'undefined';
    return {
      detail: `Host initialized (window=${hasWindow ? 'ok' : 'ssr'}, storage=${hasStorage ? 'ok' : 'unavailable'}).`,
    };
  });
  if (!ok1) return false;

  // 2. Load User Configuration
  let loadedMemory: FirstLaunchMemory | null = null;
  const ok2 = await executeStep('load_config', async () => {
    loadedMemory = await ctx.loadUserConfig();
    return {
      detail: `Loaded configuration (setupStatus=${loadedMemory.status}, verified=${loadedMemory.verifiedComponentIds.length}).`,
    };
  });
  if (!ok2) return false;

  // 3. Check Runtime Status
  const ok3 = await executeStep('check_runtime', async () => {
    const snapshot = ctx.getNativeSnapshot();
    const check = classifyNativeRuntimeForBoot({
      isNativeAndroid: ctx.isNativeAndroid,
      snapshot,
    });
    runtimeOutcome = check.outcome;
    if (check.outcome === 'fatal_error' && check.fatalError) {
      return {
        status: 'failed',
        detail: check.fatalError.message,
        fatalError: check.fatalError,
      };
    }
    return {
      status: check.outcome === 'setup_required' ? 'warning' : 'completed',
      logLevel: check.outcome === 'setup_required' ? 'WARN' : 'INFO',
      detail: check.message,
    };
  });
  if (!ok3) return false;

  // 4. Initialize System Components
  const ok4 = await executeStep('init_components', async () => {
    const count = await ctx.initSystemComponents();
    const gpu = typeof window !== 'undefined' ? probeBrowserGpu() : null;
    const arch = evaluateArchitectureBreakdown({
      browserHint:
        typeof navigator !== 'undefined'
          ? {
              isAndroid: /android/i.test(navigator.userAgent),
              androidVersion: null,
              abiDetected: /arm64|aarch64/i.test(navigator.userAgent)
                ? 'arm64-v8a'
                : /armv7|armeabi/i.test(navigator.userAgent)
                  ? 'armeabi-v7a'
                  : 'unknown',
              isArm64: /arm64|aarch64/i.test(navigator.userAgent),
            }
          : null,
    });
    return {
      detail: `Registered ${count} desktop apps · GPU: ${gpu?.apiDetected ?? 'N/A'} · Arch: ${arch.activeAbi}.`,
    };
  });
  if (!ok4) return false;

  // 5. Prepare Desktop Environment
  const ok5 = await executeStep('prepare_desktop', async () => {
    const summary = await ctx.prepareDesktopEnvironment();
    return { detail: summary };
  });
  if (!ok5) return false;

  // 6. Initialize UI Engine
  const ok6 = await executeStep('init_ui_engine', async () => {
    await ctx.preloadUiEngine();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      await Promise.race([document.fonts.ready, safeFrameYield(450)]);
    }
    return { detail: 'Lock Screen & UI shaders ready.' };
  });
  if (!ok6) return false;

  // 7. Transition to Lock Screen
  const ok7 = await executeStep('transition_lock', async () => {
    return { detail: 'Boot sequence complete. Entering Lock Screen...' };
  });
  if (!ok7) return false;

  callbacks.onComplete([...steps], runtimeOutcome);
  return true;
}
