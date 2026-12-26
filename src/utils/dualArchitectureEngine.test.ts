import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  detectDeviceCapabilities,
  evaluateDualArchitecture,
  evaluateGraphicsBackend,
  isElfHeaderValidForAbi,
  resolveHonestUiDualArchStatus,
  verifyDualRuntimeInstallation,
} from './dualArchitectureEngine';

function elf64ArmHeader(): Uint8Array {
  const b = new Uint8Array(64);
  b[0] = 0x7f; b[1] = 0x45; b[2] = 0x4c; b[3] = 0x46;
  b[4] = 2; // ELFCLASS64
  b[5] = 1; // little endian
  b[18] = 183; // EM_AARCH64
  return b;
}

function elf32ArmHeader(): Uint8Array {
  const b = new Uint8Array(64);
  b[0] = 0x7f; b[1] = 0x45; b[2] = 0x4c; b[3] = 0x46;
  b[4] = 1; // ELFCLASS32
  b[5] = 1; // little endian
  b[18] = 40; // EM_ARM
  return b;
}

const arm64Device = detectDeviceCapabilities({
  hardwareCpuArch: 'aarch64',
  supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
  supported64BitAbis: ['arm64-v8a'],
  supported32BitAbis: ['armeabi-v7a'],
  appProcessIs64Bit: true,
  appProcessAbi: 'arm64-v8a',
  nativeLibraryLoaded: true,
  nativeElfValidForProcess: true,
  androidApiLevel: 34,
  totalRamBytes: 8 * 1024 ** 3,
  availableRamBytes: 4 * 1024 ** 3,
  availableStorageBytes: 16 * 1024 ** 3,
  openGlEsMajor: 3,
  openGlEsMinor: 2,
  vulkanAvailable: true,
  vulkanApiVersion: (1 << 22) | (3 << 12),
  gpuVendor: 'Qualcomm',
  gpuRenderer: 'Adreno 740',
  turnipVerified: false,
});

const arm64CpuArm32OsDevice = detectDeviceCapabilities({
  hardwareCpuArch: 'aarch64',
  supportedAbis: ['armeabi-v7a'],
  supported64BitAbis: [],
  supported32BitAbis: ['armeabi-v7a'],
  appProcessIs64Bit: false,
  appProcessAbi: 'armeabi-v7a',
  nativeLibraryLoaded: true,
  nativeElfValidForProcess: true,
  androidApiLevel: 31,
  totalRamBytes: 4 * 1024 ** 3,
  availableRamBytes: 2 * 1024 ** 3,
  availableStorageBytes: 8 * 1024 ** 3,
  openGlEsMajor: 3,
  openGlEsMinor: 2,
  vulkanAvailable: false,
  vulkanApiVersion: 0,
  gpuVendor: 'ARM',
  gpuRenderer: 'Mali-G52',
  turnipVerified: false,
});

const armv7Device = detectDeviceCapabilities({
  hardwareCpuArch: 'armv7l',
  supportedAbis: ['armeabi-v7a'],
  supported64BitAbis: [],
  supported32BitAbis: ['armeabi-v7a'],
  appProcessIs64Bit: false,
  appProcessAbi: 'armeabi-v7a',
  nativeLibraryLoaded: true,
  nativeElfValidForProcess: true,
  androidApiLevel: 29,
  totalRamBytes: 3 * 1024 ** 3,
  availableRamBytes: 1.5 * 1024 ** 3,
  availableStorageBytes: 6 * 1024 ** 3,
  openGlEsMajor: 3,
  openGlEsMinor: 0,
  vulkanAvailable: false,
  vulkanApiVersion: 0,
  gpuVendor: 'Imagination',
  gpuRenderer: 'PowerVR GE8320',
  turnipVerified: false,
});

test('Scenario 1: ARM64 CPU + ARM64 Android OS selects ARM64 and supports safe switching', () => {
  const res = evaluateDualArchitecture(arm64Device, 'AUTO');
  assert.equal(res.status, 'SUPPORTED_ARM64');
  assert.equal(res.selectedAbi, 'arm64-v8a');
  assert.equal(res.canSwitchToArm64, true);
  assert.equal(res.canSwitchToArmv7, true);
  assert.equal(evaluateDualArchitecture(arm64Device, 'MANUAL', 'armeabi-v7a').selectedAbi, 'armeabi-v7a');
});

test('Scenario 2: ARM64 CPU + ARM32 Android OS selects ARMv7 and blocks ARM64 loading', () => {
  const auto = evaluateDualArchitecture(arm64CpuArm32OsDevice, 'AUTO');
  assert.equal(auto.status, 'SUPPORTED_ARMV7');
  assert.equal(auto.selectedAbi, 'armeabi-v7a');
  assert.equal(auto.canSwitchToArm64, false);
  const manual = evaluateDualArchitecture(arm64CpuArm32OsDevice, 'MANUAL', 'arm64-v8a');
  assert.equal(manual.status, 'PARTIALLY_SUPPORTED');
  assert.equal(manual.selectedAbi, 'armeabi-v7a');
  assert.ok(manual.blockedReason);
});

test('Scenario 3: ARMv7 CPU + ARM32 Android OS selects ARMv7 honestly', () => {
  const auto = evaluateDualArchitecture(armv7Device, 'AUTO');
  assert.equal(auto.status, 'SUPPORTED_ARMV7');
  assert.equal(auto.selectedAbi, 'armeabi-v7a');
  assert.equal(auto.canSwitchToArm64, false);
  assert.equal(auto.canSwitchToArmv7, true);
});

test('Scenarios 4 & 5: Separate ARM64 and ARMv7 APK/workflow validation rules exist without masking failures', () => {
  const arm64Wf = fs.readFileSync('.github/workflows/build-arm64.yml', 'utf8');
  const armv7Wf = fs.readFileSync('.github/workflows/build-armv7.yml', 'utf8');
  const valWf = fs.readFileSync('.github/workflows/validate-runtime.yml', 'utf8');
  assert.ok(arm64Wf.includes('NEXORA-ARM64.apk'));
  assert.ok(arm64Wf.includes('verify_apk_arm64.sh'));
  assert.ok(armv7Wf.includes('NEXORA-ARMv7-32bit.apk'));
  assert.ok(armv7Wf.includes('Machine:[[:space:]]+ARM$'));
  assert.ok(!arm64Wf.includes('continue-on-error:'));
  assert.ok(!armv7Wf.includes('continue-on-error:'));
  assert.ok(valWf.includes('dualArchitectureEngine.test.ts'));
});

test('Scenario 6: Missing runtime reports RUNTIME_NOT_INSTALLED', () => {
  const res = verifyDualRuntimeInstallation({
    device: arm64Device,
    targetAbi: 'arm64-v8a',
    installedComponentIds: [],
    verifiedElfHeaders: {},
    declaredDependencies: {},
    presentDependencies: [],
    sha256ValidByComponent: {},
  });
  assert.equal(res.success, false);
  assert.equal(res.status, 'RUNTIME_NOT_INSTALLED');
  assert.deepEqual(res.missingComponents, ['wine-arm64', 'box64-dynarec']);
});

test('Scenario 7: Corrupted runtime (bad SHA-256) reports RUNTIME_VERIFICATION_FAILED', () => {
  const res = verifyDualRuntimeInstallation({
    device: arm64Device,
    targetAbi: 'arm64-v8a',
    installedComponentIds: ['wine-arm64', 'box64-dynarec'],
    verifiedElfHeaders: {
      'wine-arm64': elf64ArmHeader(),
      'box64-dynarec': elf64ArmHeader(),
    },
    declaredDependencies: {},
    presentDependencies: [],
    sha256ValidByComponent: {
      'wine-arm64': false,
      'box64-dynarec': true,
    },
  });
  assert.equal(res.success, false);
  assert.equal(res.status, 'RUNTIME_VERIFICATION_FAILED');
  assert.deepEqual(res.failedComponents, ['wine-arm64']);
});

test('Scenario 8: Wrong ELF architecture (ARM32 inside ARM64) is rejected', () => {
  assert.equal(isElfHeaderValidForAbi(elf64ArmHeader(), 'arm64-v8a'), true);
  assert.equal(isElfHeaderValidForAbi(elf32ArmHeader(), 'arm64-v8a'), false);
  assert.equal(isElfHeaderValidForAbi(elf32ArmHeader(), 'armeabi-v7a'), true);
  assert.equal(isElfHeaderValidForAbi(elf64ArmHeader(), 'armeabi-v7a'), false);

  const res = verifyDualRuntimeInstallation({
    device: arm64Device,
    targetAbi: 'arm64-v8a',
    installedComponentIds: ['wine-arm64', 'box64-dynarec'],
    verifiedElfHeaders: {
      'wine-arm64': elf64ArmHeader(),
      'box64-dynarec': elf32ArmHeader(),
    },
    declaredDependencies: {},
    presentDependencies: [],
    sha256ValidByComponent: {
      'wine-arm64': true,
      'box64-dynarec': true,
    },
  });
  assert.equal(res.success, false);
  assert.equal(res.status, 'RUNTIME_VERIFICATION_FAILED');
  assert.deepEqual(res.failedComponents, ['box64-dynarec']);
});

test('Scenario 9: Missing dependencies prevent INSTALLATION_COMPLETE', () => {
  const res = verifyDualRuntimeInstallation({
    device: armv7Device,
    targetAbi: 'armeabi-v7a',
    installedComponentIds: ['wine-arm32', 'box86-dynarec'],
    verifiedElfHeaders: {
      'wine-arm32': elf32ArmHeader(),
      'box86-dynarec': elf32ArmHeader(),
    },
    declaredDependencies: {
      'wine-arm32': ['libc++_shared.so'],
      'box86-dynarec': ['libc++_shared.so'],
    },
    presentDependencies: [],
    sha256ValidByComponent: {
      'wine-arm32': true,
      'box86-dynarec': true,
    },
  });
  assert.equal(res.success, false);
  assert.equal(res.status, 'RUNTIME_VERIFICATION_FAILED');
  assert.deepEqual(res.failedComponents, ['wine-arm32', 'box86-dynarec']);
});

test('Scenario 10: Unavailable Vulkan never forces SYSTEM_VULKAN or unverified Turnip', () => {
  const gfx = evaluateGraphicsBackend({
    openGlEsMajor: 3,
    openGlEsMinor: 2,
    vulkanAvailable: false,
    vulkanApiVersion: 0,
    gpuVendor: 'Qualcomm',
    gpuRenderer: 'Adreno 650',
    turnipVerified: true,
  });
  assert.equal(gfx.recommendedBackend, 'OPENGL_ES');
  assert.equal(gfx.supportedBackends.includes('VULKAN_SYSTEM'), false);
  assert.equal(gfx.supportedBackends.includes('VULKAN_TURNIP'), false);

  const verifiedTurnip = evaluateGraphicsBackend({
    openGlEsMajor: 3,
    openGlEsMinor: 2,
    vulkanAvailable: true,
    vulkanApiVersion: (1 << 22) | (3 << 12),
    gpuVendor: 'Qualcomm',
    gpuRenderer: 'Adreno 740',
    turnipVerified: true,
  });
  assert.equal(verifiedTurnip.recommendedBackend, 'VULKAN_TURNIP');
});

test('UI status resolver derives exact 7 required statuses honestly', () => {
  const arm64Eval = evaluateDualArchitecture(arm64Device, 'AUTO');
  assert.equal(
    resolveHonestUiDualArchStatus({
      archEval: arm64Eval,
      runtimeState: 'READY',
      verifiedRequiredCount: 2,
      requiredTotalCount: 2,
      hasFailedComponents: false,
    }),
    'INSTALLATION_COMPLETE'
  );
  assert.equal(
    resolveHonestUiDualArchStatus({
      archEval: arm64Eval,
      runtimeState: 'NOT INSTALLED',
      verifiedRequiredCount: 0,
      requiredTotalCount: 2,
      hasFailedComponents: false,
    }),
    'RUNTIME_NOT_INSTALLED'
  );
  assert.equal(
    resolveHonestUiDualArchStatus({
      archEval: arm64Eval,
      runtimeState: 'READY',
      verifiedRequiredCount: 1,
      requiredTotalCount: 2,
      hasFailedComponents: true,
    }),
    'RUNTIME_VERIFICATION_FAILED'
  );
});

test('ARM64 is blocked when missing from SUPPORTED_64_BIT_ABIS or API < 29, and PARTIALLY_SUPPORTED never reports INSTALLATION_COMPLETE', () => {
  const missing64List = detectDeviceCapabilities({
    hardwareCpuArch: 'aarch64',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    supported64BitAbis: [],
    supported32BitAbis: ['armeabi-v7a'],
    appProcessIs64Bit: false,
    appProcessAbi: 'armeabi-v7a',
    nativeLibraryLoaded: true,
    nativeElfValidForProcess: true,
    androidApiLevel: 29,
    totalRamBytes: 4 * 1024 ** 3,
    availableRamBytes: 2 * 1024 ** 3,
    availableStorageBytes: 8 * 1024 ** 3,
    openGlEsMajor: 3,
    openGlEsMinor: 2,
    vulkanAvailable: false,
    vulkanApiVersion: 0,
    gpuVendor: 'ARM',
    gpuRenderer: 'Mali',
    turnipVerified: false,
  });
  const evalMissing64 = evaluateDualArchitecture(missing64List, 'MANUAL', 'arm64-v8a');
  assert.equal(evalMissing64.canSwitchToArm64, false);
  assert.equal(evalMissing64.status, 'PARTIALLY_SUPPORTED');
  assert.equal(
    resolveHonestUiDualArchStatus({
      archEval: evalMissing64,
      runtimeState: 'READY',
      verifiedRequiredCount: 2,
      requiredTotalCount: 2,
      hasFailedComponents: false,
    }),
    'PARTIALLY_SUPPORTED'
  );

  const api28 = detectDeviceCapabilities({
    ...arm64Device,
    androidApiLevel: 28,
    totalRamBytes: 4 * 1024 ** 3,
    availableRamBytes: 2 * 1024 ** 3,
    availableStorageBytes: 8 * 1024 ** 3,
    openGlEsMajor: 3,
    openGlEsMinor: 2,
    vulkanAvailable: false,
    vulkanApiVersion: 0,
    gpuVendor: 'ARM',
    gpuRenderer: 'Mali',
    turnipVerified: false,
  });
  const evalApi28 = evaluateDualArchitecture(api28, 'AUTO');
  assert.equal(evalApi28.status, 'UNSUPPORTED_ARCHITECTURE');
  assert.equal(evalApi28.selectedAbi, null);
});
