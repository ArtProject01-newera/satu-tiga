import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UNDETECTED_BROWSER_NATIVE_SNAPSHOT,
  evaluateDeviceCompatibility,
  formatBytesHuman,
  formatVulkanApiVersion,
  selectGraphicsBackend,
  type NativeGpuProbeSnapshot,
} from './gpuManager';

const fullSnapshot: NativeGpuProbeSnapshot = {
  vulkan: {
    libLoaded: true,
    instanceOk: true,
    apiVersionRaw: (1 << 22) | (3 << 12) | 250,
    deviceCount: 1,
    hasGraphicsQueue: true,
    hasComputeQueue: true,
    vendor: 'Qualcomm',
    renderer: 'Adreno (TM) 740',
    error: '',
  },
  gles: {
    libLoaded: true,
    contextOk: true,
    major: 3,
    minor: 2,
    vendor: 'Qualcomm',
    renderer: 'Adreno (TM) 740',
    version: 'OpenGL ES 3.2',
    error: '',
  },
};

test('formatVulkanApiVersion decodes version and rejects zero', () => {
  assert.equal(formatVulkanApiVersion(0), 'Tidak terdeteksi');
  assert.equal(formatVulkanApiVersion((1 << 22) | (3 << 12) | 250), '1.3.250');
  assert.equal(formatVulkanApiVersion((1 << 22) | (1 << 12)), '1.1.0');
});

test('selectGraphicsBackend picks Vulkan in auto mode when usable', () => {
  const res = selectGraphicsBackend('auto', fullSnapshot, '10:00:00');
  assert.equal(res.selectedApi, 'VULKAN');
  assert.equal(res.fallbackUsed, false);
  assert.equal(res.vulkanUsable, true);
  assert.ok(res.logs.some((l) => l.message.includes('1.3.250')));
});

test('selectGraphicsBackend falls back to OpenGL ES when Vulkan fails in auto or vulkan mode', () => {
  const noVk: NativeGpuProbeSnapshot = {
    vulkan: {
      libLoaded: true,
      instanceOk: false,
      apiVersionRaw: 0,
      deviceCount: 0,
      hasGraphicsQueue: false,
      vendor: '',
      renderer: '',
      error: 'vkCreateInstance gagal (VkResult=-9)',
    },
    gles: fullSnapshot.gles,
  };

  const autoRes = selectGraphicsBackend('auto', noVk, '10:00:01');
  assert.equal(autoRes.selectedApi, 'OPENGL_ES');
  assert.equal(autoRes.fallbackUsed, true);

  const prefVkRes = selectGraphicsBackend('vulkan', noVk, '10:00:02');
  assert.equal(prefVkRes.selectedApi, 'OPENGL_ES');
  assert.equal(prefVkRes.fallbackUsed, true);
  assert.ok(prefVkRes.selectionReason.includes('vkCreateInstance gagal'));
});

test('selectGraphicsBackend never claims a driver exists when undetected', () => {
  const res = selectGraphicsBackend('auto', UNDETECTED_BROWSER_NATIVE_SNAPSHOT, '10:00:03');
  assert.equal(res.selectedApi, 'UNAVAILABLE');
  assert.equal(res.vulkanUsable, false);
  assert.equal(res.glesUsable, false);
  assert.ok(res.logs.some((l) => l.severity === 'ERROR'));
});

test('selectGraphicsBackend honors opengles preference directly', () => {
  const res = selectGraphicsBackend('opengles', fullSnapshot, '10:00:04');
  assert.equal(res.selectedApi, 'OPENGL_ES');
  assert.equal(res.fallbackUsed, false);

  const failRes = selectGraphicsBackend('opengles', UNDETECTED_BROWSER_NATIVE_SNAPSHOT, '10:00:05');
  assert.equal(failRes.selectedApi, 'UNAVAILABLE');
});

test('evaluateDeviceCompatibility enforces API 29 and dual-ABI compatibility rules', () => {
  const passArm64 = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a'],
    totalRamMb: 8192,
    availableStorageMb: 12000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
  });
  assert.equal(passArm64.allRequiredPassed, true);
  assert.equal(passArm64.recommendedAbi, 'arm64-v8a');
  assert.ok(passArm64.checks.every((c) => c.status === 'PASS'));

  const failSdk = evaluateDeviceCompatibility({
    sdkInt: 28,
    supportedAbis: ['arm64-v8a'],
    totalRamMb: 4096,
    availableStorageMb: 4096,
    gpuConfirmed: false,
    gpuSummary: 'Belum terdeteksi',
  });
  assert.equal(failSdk.allRequiredPassed, false);
  assert.equal(failSdk.checks.find((c) => c.id === 'sdk')?.status, 'FAIL');
  assert.equal(failSdk.checks.find((c) => c.id === 'gpu')?.status, 'WARN');

  // ARMv7 available without ARM64 passes dual-ABI gate, with RAM/storage evaluated independently.
  const armv7Only = evaluateDeviceCompatibility({
    sdkInt: 31,
    supportedAbis: ['armeabi-v7a'],
    totalRamMb: 1536,
    availableStorageMb: 256,
    gpuConfirmed: false,
    gpuSummary: 'Belum terdeteksi',
  });
  assert.equal(armv7Only.allRequiredPassed, true);
  assert.equal(armv7Only.recommendedAbi, 'armeabi-v7a');
  assert.equal(armv7Only.checks.find((c) => c.id === 'abi')?.status, 'PASS');
  assert.equal(armv7Only.checks.find((c) => c.id === 'ram')?.status, 'FAIL');
  assert.equal(armv7Only.checks.find((c) => c.id === 'storage')?.status, 'FAIL');

  // Missing native binaries must never be reported as ready.
  const armv7MissingRuntime = evaluateDeviceCompatibility({
    sdkInt: 31,
    supportedAbis: ['armeabi-v7a'],
    totalRamMb: 4096,
    availableStorageMb: 4096,
    gpuConfirmed: true,
    gpuSummary: 'OpenGL ES 3.0',
    apkAbi: 'armeabi-v7a',
    runtimeAbi: 'armeabi-v7a',
    runtimeNativeAvailable: false,
  });
  assert.equal(armv7MissingRuntime.allRequiredPassed, false);
  assert.equal(armv7MissingRuntime.checks.find((c) => c.id === 'runtime')?.status, 'FAIL');

  // ARMv7 passes runtime check when ARM32 native dependencies are actually present.
  const armv7WithRuntime = evaluateDeviceCompatibility({
    sdkInt: 31,
    supportedAbis: ['armeabi-v7a'],
    totalRamMb: 4096,
    availableStorageMb: 4096,
    gpuConfirmed: true,
    gpuSummary: 'OpenGL ES 3.0',
    apkAbi: 'armeabi-v7a',
    runtimeAbi: 'armeabi-v7a',
    runtimeNativeAvailable: true,
  });
  assert.equal(armv7WithRuntime.allRequiredPassed, true);
  assert.equal(armv7WithRuntime.checks.find((c) => c.id === 'runtime')?.status, 'PASS');

  // Both ABIs present must select arm64-v8a and never misdetect as ARMv7.
  const bothAbis = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    totalRamMb: 8192,
    availableStorageMb: 12000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
    supported64BitAbis: ['arm64-v8a'],
    appProcessIs64Bit: true,
  });
  assert.equal(bothAbis.allRequiredPassed, true);
  assert.equal(bothAbis.recommendedAbi, 'arm64-v8a');

  // Neither ABI present fails required ABI check.
  const noSupportedAbi = evaluateDeviceCompatibility({
    sdkInt: 33,
    supportedAbis: ['x86'],
    totalRamMb: 4096,
    availableStorageMb: 4096,
    gpuConfirmed: true,
    gpuSummary: 'OpenGL ES 3.1',
  });
  assert.equal(noSupportedAbi.allRequiredPassed, false);
  assert.equal(noSupportedAbi.recommendedAbi, null);
  assert.equal(noSupportedAbi.checks.find((c) => c.id === 'abi')?.status, 'FAIL');

  // ARM64 CPU running a 32-bit process selects armeabi-v7a safely when available.
  const arm64Cpu32Process = evaluateDeviceCompatibility({
    sdkInt: 33,
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    totalRamMb: 6144,
    availableStorageMb: 8000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.1.0',
    supported64BitAbis: ['arm64-v8a'],
    appProcessIs64Bit: false,
  });
  assert.equal(arm64Cpu32Process.allRequiredPassed, true);
  assert.equal(arm64Cpu32Process.recommendedAbi, 'armeabi-v7a');

  // Runtime mismatch fails.
  const arm64ForcedOnArmv7 = evaluateDeviceCompatibility({
    sdkInt: 31,
    supportedAbis: ['armeabi-v7a'],
    totalRamMb: 4096,
    availableStorageMb: 4096,
    gpuConfirmed: true,
    gpuSummary: 'OpenGL ES 3.0',
    runtimeAbi: 'arm64-v8a',
    runtimeNativeAvailable: true,
  });
  assert.equal(arm64ForcedOnArmv7.allRequiredPassed, false);
  assert.equal(arm64ForcedOnArmv7.checks.find((c) => c.id === 'runtime')?.status, 'FAIL');
  assert.equal(arm64ForcedOnArmv7.supportsArm64Profile, false);
  assert.equal(arm64ForcedOnArmv7.supportsArm32Profile, true);

  // ARM64 runtime unavailable fails even on ARM64 hardware.
  const arm64RuntimeMissing = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a'],
    totalRamMb: 8192,
    availableStorageMb: 16000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
    apkAbi: 'arm64-v8a',
    nativeLibraryAbi: 'arm64-v8a',
    runtimeAbi: 'arm64-v8a',
    runtimeNativeAvailable: false,
  });
  assert.equal(arm64RuntimeMissing.allRequiredPassed, false);
  assert.equal(arm64RuntimeMissing.supportsArm64Profile, true);
  assert.equal(arm64RuntimeMissing.supportsArm32Profile, false);
  assert.equal(arm64RuntimeMissing.checks.find((c) => c.id === 'runtime')?.status, 'FAIL');

  // APK ABI differing from runtime ABI fails.
  const appRuntimeMismatch = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    totalRamMb: 8192,
    availableStorageMb: 16000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
    supported64BitAbis: ['arm64-v8a'],
    appProcessIs64Bit: true,
    apkAbi: 'arm64-v8a',
    runtimeAbi: 'armeabi-v7a',
    runtimeNativeAvailable: true,
  });
  assert.equal(appRuntimeMismatch.allRequiredPassed, false);
  assert.equal(appRuntimeMismatch.checks.find((c) => c.id === 'runtime')?.status, 'FAIL');

  // Native library ABI differing from APK/runtime ABI fails.
  const nativeLibMismatch = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    totalRamMb: 8192,
    availableStorageMb: 16000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
    supported64BitAbis: ['arm64-v8a'],
    appProcessIs64Bit: true,
    apkAbi: 'arm64-v8a',
    nativeLibraryAbi: 'armeabi-v7a',
    runtimeAbi: 'arm64-v8a',
    runtimeNativeAvailable: true,
  });
  assert.equal(nativeLibMismatch.allRequiredPassed, false);
  assert.equal(nativeLibMismatch.checks.find((c) => c.id === 'runtime')?.status, 'FAIL');
});

test('formatBytesHuman formats sizes cleanly', () => {
  assert.equal(formatBytesHuman(0), '0 B');
  assert.equal(formatBytesHuman(512), '512 B');
  assert.equal(formatBytesHuman(1024 * 1024 * 2), '2.0 MB');
  assert.equal(formatBytesHuman(1024 * 1024 * 1024 * 12), '12 GB');
});
