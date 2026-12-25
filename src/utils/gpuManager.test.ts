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

test('evaluateDeviceCompatibility enforces API 29 and arm64-v8a gates', () => {
  const pass = evaluateDeviceCompatibility({
    sdkInt: 34,
    supportedAbis: ['arm64-v8a'],
    totalRamMb: 8192,
    availableStorageMb: 12000,
    gpuConfirmed: true,
    gpuSummary: 'Vulkan 1.3.250',
  });
  assert.equal(pass.allRequiredPassed, true);
  assert.ok(pass.checks.every((c) => c.status === 'PASS'));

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

  const failAbi = evaluateDeviceCompatibility({
    sdkInt: 31,
    supportedAbis: ['armeabi-v7a'],
    totalRamMb: 1536,
    availableStorageMb: 256,
    gpuConfirmed: false,
    gpuSummary: 'Belum terdeteksi',
  });
  assert.equal(failAbi.allRequiredPassed, false);
  assert.equal(failAbi.checks.find((c) => c.id === 'abi')?.status, 'FAIL');
  assert.equal(failAbi.checks.find((c) => c.id === 'ram')?.status, 'FAIL');
  assert.equal(failAbi.checks.find((c) => c.id === 'storage')?.status, 'FAIL');
});

test('formatBytesHuman formats sizes cleanly', () => {
  assert.equal(formatBytesHuman(0), '0 B');
  assert.equal(formatBytesHuman(512), '512 B');
  assert.equal(formatBytesHuman(1024 * 1024 * 2), '2.0 MB');
  assert.equal(formatBytesHuman(1024 * 1024 * 1024 * 12), '12 GB');
});
