import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createInitialAutoApkFlowSteps,
  evaluateAutoApkSelection,
  guardApkCompatibility,
  verifySha256Hex,
} from './autoApkDetection.ts';

test('Case A: ARM64 CPU + 64-bit Android OS + Process.is64Bit() selects NEXORA-ARM64-debug.apk', () => {
  const res = evaluateAutoApkSelection({
    hardwareCpuArch: 'aarch64',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: ['arm64-v8a'],
    processIs64Bit: true,
    androidApiLevel: 34,
    source: 'android_native_bridge',
    channel: 'debug',
  });

  assert.equal(res.decisionCase, 'ARM64_64BIT_OS');
  assert.equal(res.selectedAbi, 'arm64-v8a');
  assert.equal(res.selectedApkFileName, 'NEXORA-ARM64-debug.apk');
  assert.equal(res.androidOsBitness, '64-bit');
  assert.equal(res.compatibilityStatus, 'COMPATIBLE_ARM64');
  assert.equal(res.arm64Blocked, false);
  assert.equal(res.canInstall, true);
  assert.equal(guardApkCompatibility(res, 'arm64-v8a').allowed, true);
  assert.equal(guardApkCompatibility(res, 'armeabi-v7a').allowed, false);
});

test('Case B: ARMv7-only device selects NEXORA-ARMv7-32bit-debug.apk and blocks ARM64', () => {
  const res = evaluateAutoApkSelection({
    hardwareCpuArch: 'armv7l',
    supportedAbis: ['armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: [],
    processIs64Bit: false,
    androidApiLevel: 29,
    source: 'android_native_bridge',
    channel: 'debug',
  });

  assert.equal(res.decisionCase, 'ARMV7_ONLY');
  assert.equal(res.selectedAbi, 'armeabi-v7a');
  assert.equal(res.selectedApkFileName, 'NEXORA-ARMv7-32bit-debug.apk');
  assert.equal(res.androidOsBitness, '32-bit');
  assert.equal(res.compatibilityStatus, 'COMPATIBLE_ARMV7');
  assert.equal(res.arm64Blocked, true);
  assert.equal(guardApkCompatibility(res, 'arm64-v8a').allowed, false);
  assert.equal(guardApkCompatibility(res, 'armeabi-v7a').allowed, true);
});

test('Case C: ARM64 CPU + 32-bit Android OS strictly selects ARMv7 and NEVER selects ARM64', () => {
  const res = evaluateAutoApkSelection({
    hardwareCpuArch: 'aarch64',
    supportedAbis: ['armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: [],
    processIs64Bit: false,
    androidApiLevel: 31,
    source: 'android_native_bridge',
    channel: 'debug',
  });

  assert.equal(res.decisionCase, 'ARM64_CPU_32BIT_OS');
  assert.equal(res.cpuIsArm64, true);
  assert.equal(res.androidOsBitness, '32-bit');
  assert.equal(res.selectedAbi, 'armeabi-v7a');
  assert.equal(res.selectedApkFileName, 'NEXORA-ARMv7-32bit-debug.apk');
  assert.equal(res.compatibilityStatus, 'COMPATIBLE_ARMV7_FALLBACK_32BIT_OS');
  assert.equal(res.arm64Blocked, true);
  assert.equal(guardApkCompatibility(res, 'arm64-v8a').allowed, false);
  assert.equal(guardApkCompatibility(res, 'armeabi-v7a').allowed, true);
});

test('Process.is64Bit() = false blocks ARM64 even when SUPPORTED_64_BIT_ABIS lists arm64-v8a', () => {
  const res = evaluateAutoApkSelection({
    hardwareCpuArch: 'aarch64',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: ['arm64-v8a'],
    processIs64Bit: false,
    androidApiLevel: 33,
    source: 'android_native_bridge',
    channel: 'debug',
  });

  assert.equal(res.decisionCase, 'ARM64_CPU_32BIT_OS');
  assert.equal(res.selectedAbi, 'armeabi-v7a');
  assert.equal(res.arm64Blocked, true);
  assert.equal(guardApkCompatibility(res, 'arm64-v8a').allowed, false);
});

test('Android API below 29 and unsupported ABIs are blocked honestly', () => {
  const api28 = evaluateAutoApkSelection({
    hardwareCpuArch: 'aarch64',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: ['arm64-v8a'],
    processIs64Bit: true,
    androidApiLevel: 28,
    source: 'android_native_bridge',
  });
  assert.equal(api28.decisionCase, 'UNSUPPORTED');
  assert.equal(api28.selectedAbi, null);
  assert.equal(api28.canInstall, false);

  const mips = evaluateAutoApkSelection({
    hardwareCpuArch: 'mips',
    supportedAbis: ['mips'],
    supported32BitAbis: ['mips'],
    supported64BitAbis: [],
    processIs64Bit: false,
    androidApiLevel: 33,
    source: 'android_native_bridge',
  });
  assert.equal(mips.decisionCase, 'UNSUPPORTED');
  assert.equal(mips.selectedApkFileName, null);
  assert.equal(guardApkCompatibility(mips, 'arm64-v8a').allowed, false);
  assert.equal(guardApkCompatibility(mips, 'armeabi-v7a').allowed, false);
});

test('verifySha256Hex matches valid SHA-256 digest and rejects tampered payload', async () => {
  const payload = new TextEncoder().encode('hello');
  const expectedHello = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';

  const ok = await verifySha256Hex(payload, expectedHello);
  assert.equal(ok.status, 'VERIFIED');
  assert.equal(ok.computedSha256, expectedHello);

  const bad = await verifySha256Hex(payload, '0'.repeat(64));
  assert.equal(bad.status, 'MISMATCH');

  const missing = await verifySha256Hex(payload, null);
  assert.equal(missing.status, 'DIGEST_NOT_PUBLISHED');
});

test('7-step auto APK flow initializes in exact requested sequence', () => {
  const steps = createInitialAutoApkFlowSteps();
  assert.equal(steps.length, 7);
  assert.deepEqual(
    steps.map((s) => s.id),
    [
      'open_page',
      'detect_arch',
      'select_apk',
      'download_apk',
      'verify_sha256',
      'confirm_install',
      'launch_nexora',
    ]
  );
  assert.equal(steps[0].state, 'done');
});
