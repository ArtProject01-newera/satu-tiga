import assert from 'node:assert/strict';
import test from 'node:test';
import type { NativeRuntimeSnapshot } from './applicationLaunchManager';
import { DEFAULT_FIRST_LAUNCH_MEMORY } from './firstLaunchSetup';
import {
  BOOT_STEP_DEFINITIONS,
  classifyNativeRuntimeForBoot,
  computeBootProgress,
  createInitialBootSteps,
  resolveBootParticleBudget,
  runNexoraBootSequence,
  type BootErrorState,
  type BootLogEntry,
  type BootStepState,
} from './bootSequence';

function makeSnapshot(overrides: Partial<NativeRuntimeSnapshot>): NativeRuntimeSnapshot {
  return {
    state: 'RUNTIME_MISSING',
    stepIndex: 0,
    progressPercent: 0,
    message: '',
    selectedGraphics: 'VULKAN',
    missingRequired: [],
    verifiedComponentIds: [],
    totalRequired: 0,
    storageUsedBytes: 0,
    canOpenRuntime: false,
    downloadedBytes: 0,
    totalBytes: 0,
    lowMemoryMode: false,
    detectedAbis: ['arm64-v8a'],
    alternatives: [],
    exeLauncherEnabled: false,
    installerVersion: '1.0.0',
    installedVersion: null,
    componentStates: {},
    ...overrides,
  };
}

test('computeBootProgress starts at 0 and only hits 100 when all 7 steps finish', () => {
  const steps = createInitialBootSteps();
  assert.equal(steps.length, 7);
  assert.equal(computeBootProgress(steps), 0);

  steps[0].status = 'completed';
  assert.equal(computeBootProgress(steps), 12);

  steps[1].status = 'completed';
  steps[2].status = 'warning';
  assert.equal(computeBootProgress(steps), 46);

  // If one step fails, progress must never fake 100%
  for (let i = 3; i < steps.length; i++) {
    steps[i].status = i === 6 ? 'failed' : 'completed';
  }
  assert.ok(computeBootProgress(steps) < 100);

  steps[6].status = 'completed';
  assert.equal(computeBootProgress(steps), 100);
});

test('classifyNativeRuntimeForBoot distinguishes web preview, setup required, ready, and fatal errors', () => {
  const web = classifyNativeRuntimeForBoot({ isNativeAndroid: false, snapshot: null });
  assert.equal(web.outcome, 'web_preview');

  const missing = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({ state: 'RUNTIME_MISSING' }),
  });
  assert.equal(missing.outcome, 'setup_required');

  const ready = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64'],
      installedVersion: '8.0.2',
    }),
  });
  assert.equal(ready.outcome, 'ready');

  const checksum = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({ state: 'CHECKSUM_FAILED', message: 'SHA-256 mismatch' }),
  });
  assert.equal(checksum.outcome, 'fatal_error');
  assert.equal(checksum.fatalError?.code, 'CHECKSUM_FAILED');

  const unsupported = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({ state: 'DEVICE_UNSUPPORTED', message: 'No compatible ABI' }),
  });
  assert.equal(unsupported.outcome, 'fatal_error');
  assert.equal(unsupported.fatalError?.code, 'DEVICE_UNSUPPORTED');

  const errState = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({ state: 'ERROR', message: 'Native init error' }),
  });
  assert.equal(errState.outcome, 'fatal_error');
  assert.equal(errState.fatalError?.code, 'ERROR');
});

test('resolveBootParticleBudget disables or reduces particles on low-end/power-saver devices', () => {
  assert.equal(resolveBootParticleBudget({ prefersReducedMotion: true }), 0);
  assert.equal(resolveBootParticleBudget({ powerSaver: true }), 0);
  assert.equal(resolveBootParticleBudget({ deviceMemoryGb: 3, hardwareConcurrency: 8 }), 8);
  assert.equal(resolveBootParticleBudget({ deviceMemoryGb: 8, hardwareConcurrency: 4 }), 8);
  assert.equal(resolveBootParticleBudget({ deviceMemoryGb: 8, hardwareConcurrency: 8 }), 22);
});

test('runNexoraBootSequence completes all 7 real steps and reaches 100% once', async () => {
  const logs: BootLogEntry[] = [];
  const errors: BootErrorState[] = [];
  const progressHistory: number[] = [];
  let completeCount = 0;
  let finalSteps: BootStepState[] = [];

  const ok = await runNexoraBootSequence(
    {
      isCancelled: () => false,
      isNativeAndroid: false,
      minStepSettleMs: 0,
      loadUserConfig: async () => ({ ...DEFAULT_FIRST_LAUNCH_MEMORY }),
      getNativeSnapshot: () => null,
      initSystemComponents: async () => 18,
      prepareDesktopEnvironment: async () => 'Viewport 1440×900 · Wallpaper: Aurora',
      preloadUiEngine: async () => {},
    },
    {
      onStepUpdate: (_steps, pct) => {
        progressHistory.push(pct);
      },
      onLog: (entry) => logs.push(entry),
      onError: (err) => errors.push(err),
      onComplete: (steps) => {
        completeCount += 1;
        finalSteps = steps;
      },
    }
  );

  assert.equal(ok, true);
  assert.equal(completeCount, 1);
  assert.equal(errors.length, 0);
  assert.equal(finalSteps.length, BOOT_STEP_DEFINITIONS.length);
  assert.equal(progressHistory[progressHistory.length - 1], 100);
  assert.equal(logs.length, 7);
});

test('runNexoraBootSequence halts on fatal native runtime error without duplicate onError or 100%', async () => {
  const errors: BootErrorState[] = [];
  const progressHistory: number[] = [];
  let completeCount = 0;

  const ok = await runNexoraBootSequence(
    {
      isCancelled: () => false,
      isNativeAndroid: true,
      minStepSettleMs: 0,
      loadUserConfig: async () => ({ ...DEFAULT_FIRST_LAUNCH_MEMORY }),
      getNativeSnapshot: () =>
        makeSnapshot({ state: 'CHECKSUM_FAILED', message: 'wine archive hash mismatch' }),
      initSystemComponents: async () => 18,
      prepareDesktopEnvironment: async () => 'Viewport 1440×900',
      preloadUiEngine: async () => {},
    },
    {
      onStepUpdate: (_steps, pct) => {
        progressHistory.push(pct);
      },
      onLog: () => {},
      onError: (err) => errors.push(err),
      onComplete: () => {
        completeCount += 1;
      },
    }
  );

  assert.equal(ok, false);
  assert.equal(completeCount, 0);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].stepId, 'check_runtime');
  assert.equal(errors[0].code, 'CHECKSUM_FAILED');
  assert.ok(progressHistory.every((p) => p < 100));
});

test('runNexoraBootSequence halts cleanly when loadUserConfig throws', async () => {
  const errors: BootErrorState[] = [];
  let completeCount = 0;

  const ok = await runNexoraBootSequence(
    {
      isCancelled: () => false,
      isNativeAndroid: false,
      minStepSettleMs: 0,
      loadUserConfig: async () => {
        throw new Error('localStorage read denied');
      },
      getNativeSnapshot: () => null,
      initSystemComponents: async () => 18,
      prepareDesktopEnvironment: async () => 'Viewport 1440×900',
      preloadUiEngine: async () => {},
    },
    {
      onStepUpdate: () => {},
      onLog: () => {},
      onError: (err) => errors.push(err),
      onComplete: () => {
        completeCount += 1;
      },
    }
  );

  assert.equal(ok, false);
  assert.equal(completeCount, 0);
  assert.equal(errors.length, 1);
  assert.equal(errors[0].stepId, 'load_config');
  assert.equal(errors[0].code, 'BOOT_STEP_FAILED');
  assert.match(errors[0].message, /localStorage read denied/);
});
