import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOX64_CHECK_DEFINITIONS,
  computeBox64ValidationFingerprint,
  evaluateBox64Validation,
  parseNativeBox64ReportJson,
  planSafeBox64Repairs,
  resolveBox64ValidationMemory,
  type Box64NativeReport,
  type Box64ValidationInput,
} from './box64SmartValidator.ts';

function makeHealthyNativeReport(overrides: Partial<Box64NativeReport> = {}): Box64NativeReport {
  return {
    environment: 'android_native',
    status: 'VALIDATED',
    box64Version: '0.3.2',
    checks: BOX64_CHECK_DEFINITIONS.map((def) => ({
      id: def.id,
      label: def.label,
      required: def.required,
      state: 'PASS',
      detail: `${def.label} passed on arm64-v8a`,
      cause: null,
      remediation: null,
      durationMs: 12,
    })),
    manualActions: [],
    ...overrides,
  };
}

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
    nativeValidationReport: makeHealthyNativeReport(),
    box64Version: '0.3.2',
    box64TestStatus: 'PASSED',
    box64TestDetail: 'Box64 v0.3.2 executed successfully on arm64-v8a',
    graphicsPreference: 'auto',
    runtimeIsolationEnabled: true,
    httpsOnlyDownloads: true,
    ...overrides,
  };
}

test('web preview runs all 10 checks honestly and NEVER reports fake VALIDATED status', () => {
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
  assert.equal(result.checks.length, 10);
  assert.equal(result.status, 'NEEDS_VALIDATION');
  assert.notEqual(result.status, 'VALIDATED');
  assert.equal(result.environment, 'web_preview');
  assert.equal(result.checks.find((c) => c.id === 'binary_integrity')?.state, 'SKIPPED');
  assert.equal(result.checks.find((c) => c.id === 'box64_execution')?.state, 'SKIPPED');
  assert.equal(result.checks.find((c) => c.id === 'final_validation_result')?.state, 'SKIPPED');
  assert.ok(result.checks.every((c) => ['PASS', 'FAIL', 'SKIPPED'].includes(c.state)));
});

test('returns VALIDATED only when all 10 native ARM64 checks genuinely pass', () => {
  const result = evaluateBox64Validation(makeHealthyNativeInput());
  assert.equal(result.checks.length, 10);
  assert.equal(result.status, 'VALIDATED');
  assert.equal(result.statusLabel, 'VALIDATED');
  assert.equal(result.passedCount, 10);
  assert.equal(result.failedCount, 0);
  assert.equal(result.skippedCount, 0);
  assert.ok(result.checks.every((c) => c.state === 'PASS'));
});

test('returns PARTIALLY_VALIDATED when some checks pass and required check is skipped without failure', () => {
  const result = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      box64TestStatus: null,
    })
  );
  assert.equal(result.status, 'PARTIALLY_VALIDATED');
  assert.equal(result.statusLabel, 'PARTIALLY VALIDATED');
  assert.equal(result.failedCount, 0);
  assert.ok(result.passedCount > 0);
  assert.ok(result.skippedCount > 0);
});

test('marks FAILED on missing/corrupt binary, non-ARM64 host, checksum failure, or execution failure', () => {
  const badArch = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      deviceReport: {
        ...makeHealthyNativeInput().deviceReport!,
        primaryAbi: 'armeabi-v7a',
        nativeArm64Probe: false,
      },
    })
  );
  assert.equal(badArch.status, 'FAILED');
  assert.equal(badArch.checks.find((c) => c.id === 'architecture_compatibility')?.state, 'FAIL');

  const badExec = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      box64TestStatus: 'FAILED',
    })
  );
  assert.equal(badExec.status, 'FAILED');
  assert.equal(badExec.checks.find((c) => c.id === 'box64_execution')?.state, 'FAIL');
  assert.ok(badExec.checks.find((c) => c.id === 'box64_execution')?.cause);
  assert.ok(badExec.checks.find((c) => c.id === 'box64_execution')?.remediation);

  const badChecksum = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      nativeSnapshot: {
        ...makeHealthyNativeInput().nativeSnapshot!,
        state: 'CHECKSUM_FAILED',
      },
    })
  );
  assert.equal(badChecksum.status, 'FAILED');
});

test('parses structured native 10-check JSON report and respects live config policy', () => {
  const raw = JSON.stringify(makeHealthyNativeReport());
  const parsed = parseNativeBox64ReportJson(raw);
  assert.ok(parsed);
  assert.equal(parsed?.checks.length, 10);

  // Turning off runtimeIsolationEnabled must fail translation_adapter even if native report passed
  const degraded = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: parsed,
      runtimeIsolationEnabled: false,
    })
  );
  assert.equal(degraded.status, 'FAILED');
  assert.equal(degraded.checks.find((c) => c.id === 'translation_adapter')?.state, 'FAIL');
  assert.equal(degraded.checks.find((c) => c.id === 'translation_adapter')?.repairable, true);
});

test('validation memory reuses matching result and invalidates on version/config/dependency changes', () => {
  const input = makeHealthyNativeInput();
  const evaluated = evaluateBox64Validation(input);
  const { reusedFromMemory: _r, invalidationReason: _i, ...persisted } = evaluated;
  const saved = { fingerprint: evaluated.fingerprint, result: persisted };

  const reused = resolveBox64ValidationMemory(input, saved);
  assert.ok(reused.reused);
  assert.equal(reused.reused?.status, 'VALIDATED');
  assert.equal(reused.reused?.reusedFromMemory, true);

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
});

test('classifies error=13 SELinux W^X and noexec mount accurately without chmod 777', () => {
  const eaccesResult = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      box64TestStatus: 'FAILED',
      box64TestDetail: 'Exit=-1 [Android 10+ SELinux W^X app_data_file / error=13] Cannot run program: error=13, Permission denied',
    })
  );
  assert.equal(eaccesResult.status, 'FAILED');
  const permCheck = eaccesResult.checks.find((c) => c.id === 'file_permission');
  const execCheck = eaccesResult.checks.find((c) => c.id === 'box64_execution');
  assert.equal(permCheck?.state, 'FAIL');
  assert.equal(execCheck?.state, 'FAIL');
  assert.ok(permCheck?.cause?.includes('SELinux W^X'));
  assert.ok(permCheck?.remediation?.includes('nativeLibraryDir'));
  assert.ok(permCheck?.remediation?.includes('linker64'));
  assert.ok(permCheck?.remediation?.includes('Jangan gunakan chmod 777'));
  assert.ok(execCheck?.cause?.includes('error=13'));

  const noExecResult = evaluateBox64Validation(
    makeHealthyNativeInput({
      nativeValidationReport: null,
      box64TestStatus: 'FAILED',
      box64TestDetail: 'Exit=-1 [mount noexec] execve blocked on /data/user/0',
    })
  );
  assert.ok(noExecResult.checks.find((c) => c.id === 'file_permission')?.cause?.includes('noexec'));
  assert.ok(noExecResult.checks.find((c) => c.id === 'box64_execution')?.cause?.includes('noexec'));
});

test('parseNativeBox64ReportJson preserves rich Box64 and Wine diagnostic metadata', () => {
  const raw = JSON.stringify(
    makeHealthyNativeReport({
      status: 'FAILED',
      box64Version: '0.4.4',
      wineVersion: '9.18',
      elfArch: 'ELF64 EM_AARCH64 (183)',
      executablePermission: true,
      dependencyStatus: 'OK (4/4 .so)',
      executionMode: 'direct',
      exitCode: -1,
      stderr: 'error=13, Permission denied',
      selinuxBlocked: true,
      mountNoExec: false,
      wineBackendDetail: 'Wine AMD64 menunggu Box64 berstatus PASS.',
    })
  );
  const parsed = parseNativeBox64ReportJson(raw);
  assert.ok(parsed);
  assert.equal(parsed?.wineVersion, '9.18');
  assert.equal(parsed?.elfArch, 'ELF64 EM_AARCH64 (183)');
  assert.equal(parsed?.executablePermission, true);
  assert.equal(parsed?.dependencyStatus, 'OK (4/4 .so)');
  assert.equal(parsed?.executionMode, 'direct');
  assert.equal(parsed?.exitCode, -1);
  assert.equal(parsed?.stderr, 'error=13, Permission denied');
  assert.equal(parsed?.selinuxBlocked, true);
  assert.equal(parsed?.mountNoExec, false);
  assert.equal(parsed?.wineBackendDetail, 'Wine AMD64 menunggu Box64 berstatus PASS.');

  const evaluated = evaluateBox64Validation(makeHealthyNativeInput({ nativeValidationReport: parsed }));
  assert.equal(evaluated.wineVersion, '9.18');
  assert.equal(evaluated.exitCode, -1);
  assert.equal(evaluated.selinuxBlocked, true);
  assert.equal(evaluated.stderr, 'error=13, Permission denied');
});

