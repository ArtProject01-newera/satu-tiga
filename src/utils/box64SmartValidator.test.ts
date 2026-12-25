import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeBox64ValidationFingerprint,
  evaluateBox64Validation,
  planSafeBox64Repairs,
  resolveBox64ValidationMemory,
  type Box64ValidationInput,
} from './box64SmartValidator.ts';

function makeHealthyNativeInput(overrides: Partial<Box64ValidationInput> = {}): Box64ValidationInput {
  return {
    bridgeAvailable: true,
    nativeSnapshot: {
      state: 'READY',
      stepIndex: 13,
      progressPercent: 100,
      message: 'Runtime siap',
      selectedGraphics: 'VULKAN_TURNIP',
      missingRequired: [],
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
      failedComponentIds: [],
      totalRequired: 3,
      storageUsedBytes: 120_000_000,
      canOpenRuntime: true,
      downloadedBytes: 80_000_000,
      totalBytes: 80_000_000,
      lowMemoryMode: false,
      detectedAbis: ['arm64-v8a'],
      alternatives: [],
      exeLauncherEnabled: true,
    },
    deviceReport: {
      sdkInt: 34,
      primaryAbi: 'arm64-v8a',
      supportedAbis: ['arm64-v8a'],
      nativeArm64Probe: true,
      hasVulkanLoader: true,
      gpuVendor: 'Qualcomm',
      gpuRenderer: 'Adreno 740',
      vulkanVersionRaw: 4206592,
      availableStorageBytes: 10_000_000_000,
      totalRamBytes: 8_000_000_000,
      cpuCores: 8,
    },
    box64Version: '0.3.2',
    box64TestStatus: 'PASSED',
    box64TestDetail: 'Box64 v0.3.2 executed successfully on arm64-v8a',
    graphicsPreference: 'auto',
    runtimeIsolationEnabled: true,
    httpsOnlyDownloads: true,
    ...overrides,
  };
}

test('web preview NEVER reports fake VALIDATED status', () => {
  const result = evaluateBox64Validation({
    bridgeAvailable: false,
    nativeSnapshot: null,
    deviceReport: null,
    box64Version: null,
    box64TestStatus: null,
    graphicsPreference: 'auto',
    runtimeIsolationEnabled: true,
    httpsOnlyDownloads: true,
  });
  assert.equal(result.status, 'NEEDS_VALIDATION');
  assert.notEqual(result.status, 'VALIDATED');
  assert.equal(result.checks.find((c) => c.id === 'binary_exists')?.state, 'WARN');
  assert.equal(result.checks.find((c) => c.id === 'execution')?.state, 'WARN');
});

test('returns VALIDATED only when every real native ARM64 check genuinely passes', () => {
  const result = evaluateBox64Validation(makeHealthyNativeInput());
  assert.equal(result.status, 'VALIDATED');
  assert.equal(result.statusLabel, 'VALIDATED');
  assert.ok(result.checks.every((c) => c.state === 'PASS'));
  assert.equal(result.safeRepairs.length, 0);

  // Removing execution PASSED must downgrade to NEEDS_VALIDATION (never fake VALIDATED)
  const withoutExec = evaluateBox64Validation(makeHealthyNativeInput({ box64TestStatus: null }));
  assert.equal(withoutExec.status, 'NEEDS_VALIDATION');
});

test('marks INVALID on failed binary, non-ARM64 host, checksum failure, or execution failure', () => {
  const badArch = evaluateBox64Validation(
    makeHealthyNativeInput({
      deviceReport: {
        ...makeHealthyNativeInput().deviceReport!,
        primaryAbi: 'armeabi-v7a',
        nativeArm64Probe: false,
      },
    })
  );
  assert.equal(badArch.status, 'INVALID');

  const badExec = evaluateBox64Validation(makeHealthyNativeInput({ box64TestStatus: 'FAILED' }));
  assert.equal(badExec.status, 'INVALID');

  const badChecksum = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeSnapshot: {
        ...makeHealthyNativeInput().nativeSnapshot!,
        state: 'CHECKSUM_FAILED',
      },
    })
  );
  assert.equal(badChecksum.status, 'INVALID');
});

test('validation memory reuses matching result and invalidates on version/config/dependency changes', () => {
  const input = makeHealthyNativeInput();
  const evaluated = evaluateBox64Validation(input);
  const saved = {
    fingerprint: evaluated.fingerprint,
    result: {
      status: evaluated.status,
      statusLabel: evaluated.statusLabel,
      fingerprint: evaluated.fingerprint,
      checkedAtIso: evaluated.checkedAtIso,
      box64Version: evaluated.box64Version,
      sourceArch: evaluated.sourceArch,
      targetArch: evaluated.targetArch,
      checks: evaluated.checks,
      safeRepairs: evaluated.safeRepairs,
      manualActions: evaluated.manualActions,
      summary: evaluated.summary,
    },
  };

  // Same fingerprint -> reused immediately
  const reused = resolveBox64ValidationMemory(input, saved);
  assert.ok(reused.reused);
  assert.equal(reused.reused?.status, 'VALIDATED');
  assert.equal(reused.reused?.reusedFromMemory, true);

  // Version changed -> invalidated with clear reason
  const changed = makeHealthyNativeInput({ box64Version: '0.3.3' });
  assert.notEqual(computeBox64ValidationFingerprint(input), computeBox64ValidationFingerprint(changed));
  const invalidated = resolveBox64ValidationMemory(changed, saved);
  assert.equal(invalidated.reused, null);
  assert.ok(invalidated.invalidationReason?.includes('versi Box64'));
});

test('safe auto-repair fixes only safe configuration issues without deleting binaries', () => {
  const repairs = planSafeBox64Repairs(
    makeHealthyNativeInput({
      runtimeIsolationEnabled: false,
      httpsOnlyDownloads: false,
      graphicsPreference: 'vulkan',
      deviceReport: {
        ...makeHealthyNativeInput().deviceReport!,
        hasVulkanLoader: false,
      },
    })
  );
  assert.equal(repairs.length, 3);
  assert.deepEqual(
    repairs.map((r) => r.key),
    ['runtimeIsolationEnabled', 'httpsOnlyDownloads', 'graphicsPreference']
  );
  const repaired = evaluateBox64Validation(
    makeHealthyNativeInput({
      runtimeIsolationEnabled: true,
      httpsOnlyDownloads: true,
      graphicsPreference: 'auto',
      deviceReport: {
        ...makeHealthyNativeInput().deviceReport!,
        hasVulkanLoader: false,
      },
    })
  );
  assert.equal(repaired.checks.find((c) => c.id === 'runtime_config')?.state, 'PASS');
});
