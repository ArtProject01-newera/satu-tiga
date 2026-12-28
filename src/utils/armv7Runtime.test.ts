import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { findSourceFileByPath } from '../data/androidProject';
import type { NativeRuntimeSnapshot } from './applicationLaunchManager';
import {
  classifyNativeRuntimeForBoot,
  runNexoraBootSequence,
  type BootErrorState,
} from './bootSequence';
import {
  categorizeSetupError,
  DEFAULT_FIRST_LAUNCH_MEMORY,
  evaluateArchitectureBreakdown,
  mapNativeStateToFirstLaunchStatus,
} from './firstLaunchSetup';

function findKotlinFile(fullPath: string): string {
  const file = findSourceFileByPath(fullPath);
  assert.ok(file, `Expected Kotlin source at ${fullPath}`);
  return file.content;
}

function makeSnapshot(overrides: Partial<NativeRuntimeSnapshot>): NativeRuntimeSnapshot {
  return {
    state: 'RUNTIME_NOT_INSTALLED',
    stepIndex: 0,
    progressPercent: 0,
    message: '',
    selectedGraphics: 'OPENGLES_FALLBACK',
    missingRequired: ['wine-arm32', 'box86-dynarec'],
    verifiedComponentIds: [],
    totalRequired: 2,
    storageUsedBytes: 0,
    canOpenRuntime: false,
    downloadedBytes: 0,
    totalBytes: 0,
    lowMemoryMode: false,
    detectedAbis: ['armeabi-v7a'],
    alternatives: [],
    exeLauncherEnabled: false,
    installerVersion: '1.0.0',
    installedVersion: null,
    componentStates: {},
    ...overrides,
  };
}

test('ARMv7 ABI detection accepts armeabi-v7a and legacy armeabi without forcing ARM64', () => {
  const armv7 = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 30,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a', 'armeabi'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a', 'armeabi'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali-G52',
      vulkanVersionRaw: 0,
      availableStorageBytes: 6e9,
      totalRamBytes: 4e9,
      cpuCores: 8,
    },
  });
  assert.equal(armv7.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(armv7.activeAbi, 'armeabi-v7a');
  assert.equal(armv7.supportsArmv7Runtime, true);
  assert.equal(armv7.supportsArm64Runtime, false);
  assert.equal(armv7.elfRequirement, 'ELF32 ARM (EM_ARM=40)');

  const legacyOnly = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 29,
      primaryAbi: 'armeabi',
      supportedAbis: ['armeabi'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali-T830',
      vulkanVersionRaw: 0,
      availableStorageBytes: 4e9,
      totalRamBytes: 3e9,
      cpuCores: 4,
    },
  });
  assert.equal(legacyOnly.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(legacyOnly.activeAbi, 'armeabi-v7a');
  assert.equal(legacyOnly.supportsArmv7Runtime, true);
  assert.equal(legacyOnly.supportsArm64Runtime, false);

  const x86Only = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 31,
      primaryAbi: 'x86',
      supportedAbis: ['x86'],
      supported64BitAbis: [],
      supported32BitAbis: ['x86'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'Intel',
      gpuRenderer: 'Software',
      vulkanVersionRaw: 0,
      availableStorageBytes: 8e9,
      totalRamBytes: 4e9,
      cpuCores: 4,
    },
  });
  assert.equal(x86Only.deviceStatus, 'DEVICE_UNSUPPORTED');
  assert.equal(x86Only.supportsArmv7Runtime, false);
  assert.equal(x86Only.supportsArm64Runtime, false);

  const api28 = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 28,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali',
      vulkanVersionRaw: 0,
      availableStorageBytes: 8e9,
      totalRamBytes: 4e9,
      cpuCores: 4,
    },
  });
  assert.equal(api28.deviceStatus, 'DEVICE_UNSUPPORTED');
});

test('boot sequence passes 26% step 3 cleanly when ARMv7 runtime is not installed (never halts as DEVICE_UNSUPPORTED)', async () => {
  const notInstalled = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'RUNTIME_NOT_INSTALLED',
      message: 'Box86 + Wine 32-bit ARMv7 belum terpasang/terverifikasi.',
    }),
  });
  assert.equal(notInstalled.outcome, 'setup_required');
  assert.equal(notInstalled.fatalError, undefined);

  // Guard against stale/older APK snapshots emitting DEVICE_UNSUPPORTED for missing ARMv7 runtime.
  const staleMisclassified = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'DEVICE_UNSUPPORTED',
      message: 'INCOMPATIBLE: Perangkat hanya mendukung ABI 32-bit (armeabi-v7a); runtime Box86 + Wine 32-bit ARMv7 (ELF32 EM_ARM) belum terpasang/terverifikasi.',
    }),
  });
  assert.equal(staleMisclassified.outcome, 'setup_required');
  assert.equal(staleMisclassified.fatalError, undefined);

  const dlFailed = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'RUNTIME_DOWNLOAD_FAILED',
      message: 'HTTP 503 saat mengunduh wine-arm32',
    }),
  });
  assert.equal(dlFailed.outcome, 'setup_required');

  const archMismatch = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'RUNTIME_ARCH_MISMATCH',
      message: 'Binary wine bukan ELF32 EM_ARM',
    }),
  });
  assert.equal(archMismatch.outcome, 'fatal_error');
  assert.equal(archMismatch.fatalError?.code, 'RUNTIME_ARCH_MISMATCH');

  const depMissing = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'RUNTIME_DEPENDENCY_MISSING',
      message: 'Dependensi mesa-fallback-armv7 belum terpasang',
    }),
  });
  assert.equal(depMissing.outcome, 'fatal_error');
  assert.equal(depMissing.fatalError?.code, 'RUNTIME_DEPENDENCY_MISSING');

  // Genuine hardware incompatibility MUST still halt boot cleanly.
  const realUnsupported = classifyNativeRuntimeForBoot({
    isNativeAndroid: true,
    snapshot: makeSnapshot({
      state: 'DEVICE_UNSUPPORTED',
      message: 'INCOMPATIBLE: Tidak ada ABI arm64-v8a maupun armeabi-v7a yang terdeteksi.',
    }),
  });
  assert.equal(realUnsupported.outcome, 'fatal_error');
  assert.equal(realUnsupported.fatalError?.code, 'DEVICE_UNSUPPORTED');

  // End-to-end boot sequence completes all 7 steps on ARMv7 with RUNTIME_NOT_INSTALLED.
  const errors: BootErrorState[] = [];
  let outcome = '';
  const ok = await runNexoraBootSequence(
    {
      isCancelled: () => false,
      isNativeAndroid: true,
      minStepSettleMs: 0,
      loadUserConfig: async () => ({ ...DEFAULT_FIRST_LAUNCH_MEMORY }),
      getNativeSnapshot: () =>
        makeSnapshot({
          state: 'RUNTIME_NOT_INSTALLED',
          message: 'Box86 + Wine 32-bit ARMv7 belum terpasang/terverifikasi.',
        }),
      initSystemComponents: async () => 18,
      prepareDesktopEnvironment: async () => 'Viewport 1080×2400',
      preloadUiEngine: async () => {},
    },
    {
      onStepUpdate: () => {},
      onLog: () => {},
      onError: (err) => errors.push(err),
      onComplete: (_steps, o) => {
        outcome = o;
      },
    }
  );
  assert.equal(ok, true);
  assert.equal(errors.length, 0);
  assert.equal(outcome, 'setup_required');
});

test('firstLaunchSetup distinguishes RUNTIME_NOT_INSTALLED, download, arch mismatch, and dependency errors', () => {
  assert.equal(mapNativeStateToFirstLaunchStatus('RUNTIME_NOT_INSTALLED', 0), 'RUNTIME_MISSING');
  assert.equal(mapNativeStateToFirstLaunchStatus('RUNTIME_DOWNLOAD_FAILED', 0), 'DOWNLOAD_FAILED');
  assert.equal(mapNativeStateToFirstLaunchStatus('RUNTIME_ARCH_MISMATCH', 0), 'INSTALLATION_FAILED');
  assert.equal(mapNativeStateToFirstLaunchStatus('RUNTIME_DEPENDENCY_MISSING', 0), 'RUNTIME_MISSING');

  assert.equal(
    categorizeSetupError('RUNTIME_NOT_INSTALLED: Box86 + Wine 32-bit ARMv7 belum terpasang/terverifikasi.', 'armeabi-v7a').code,
    'RUNTIME_MISSING'
  );
  assert.equal(
    categorizeSetupError('RUNTIME_DOWNLOAD_FAILED: HTTP 503', 'armeabi-v7a').code,
    'DOWNLOAD_FAILED'
  );
  assert.equal(
    categorizeSetupError('RUNTIME_ARCH_MISMATCH: Binary bukan ELF32 EM_ARM', 'armeabi-v7a').code,
    'ABI_MISMATCH'
  );
  assert.equal(
    categorizeSetupError('RUNTIME_DEPENDENCY_MISSING: mesa-fallback-armv7', 'armeabi-v7a').code,
    'MISSING_DEPENDENCIES'
  );
});

test('runtime manifests keep armeabi-v7a and arm64-v8a strictly separated with honest metadata', () => {
  const armv7 = JSON.parse(fs.readFileSync(path.resolve('public/runtime-armv7.json'), 'utf8')) as {
    architecture: string;
    bitness: number;
    compatibilityRequirements: { elfClass: string; elfMachine: string; elfMachineId: number; requiresBox64: boolean };
    components: Array<{ id: string; architecture: string; downloadUrl: string | null; sha256: string | null; fileSizeBytes: number | null }>;
  };
  const arm64 = JSON.parse(fs.readFileSync(path.resolve('public/runtime-arm64.json'), 'utf8')) as {
    architecture: string;
    bitness: number;
    compatibilityRequirements: { elfClass: string; elfMachine: string; elfMachineId: number };
    components: Array<{ id: string; architecture: string; downloadUrl: string | null; sha256: string | null; fileSizeBytes: number | null }>;
  };

  assert.equal(armv7.architecture, 'armeabi-v7a');
  assert.equal(armv7.bitness, 32);
  assert.equal(armv7.compatibilityRequirements.elfClass, 'ELF32');
  assert.equal(armv7.compatibilityRequirements.elfMachine, 'EM_ARM');
  assert.equal(armv7.compatibilityRequirements.elfMachineId, 40);
  assert.equal(armv7.compatibilityRequirements.requiresBox64, false);
  assert.ok(armv7.components.every((c) => c.architecture === 'armeabi-v7a'));
  assert.ok(!armv7.components.some((c) => c.id.includes('box64') || c.id.includes('wine-arm64')));
  assert.ok(armv7.components.some((c) => c.id === 'wine-arm32'));
  assert.ok(armv7.components.some((c) => c.id === 'box86-dynarec'));
  assert.ok(armv7.components.some((c) => c.id === 'mesa-fallback-armv7'));
  // Never fabricate URLs or hashes
  assert.ok(armv7.components.every((c) => c.downloadUrl === null && c.sha256 === null && c.fileSizeBytes === null));

  assert.equal(arm64.architecture, 'arm64-v8a');
  assert.equal(arm64.bitness, 64);
  assert.equal(arm64.compatibilityRequirements.elfClass, 'ELF64');
  assert.equal(arm64.compatibilityRequirements.elfMachine, 'EM_AARCH64');
  assert.equal(arm64.compatibilityRequirements.elfMachineId, 183);
  assert.ok(arm64.components.every((c) => c.architecture === 'arm64-v8a'));
  assert.ok(!arm64.components.some((c) => c.id.includes('box86') || c.id.includes('wine-arm32')));
  assert.ok(arm64.components.every((c) => c.downloadUrl === null && c.sha256 === null && c.fileSizeBytes === null));
});

test('Kotlin runtime engine avoids false DEVICE_UNSUPPORTED and separates ARMv7/ARM64 catalogs & startup', () => {
  const compat = findKotlinFile('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCompatibilityManager.kt');
  assert.ok(compat.includes('fun resolveActiveAbi(profile: DeviceRuntimeProfile): String'));
  assert.ok(compat.includes('ARM32_RUNTIME_NOT_INSTALLED'));
  assert.ok(!compat.includes('reasons.add("INCOMPATIBLE: Perangkat hanya mendukung ABI 32-bit'));

  const bootstrapper = findKotlinFile('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt');
  assert.ok(bootstrapper.includes('RUNTIME_NOT_INSTALLED,'));
  assert.ok(bootstrapper.includes('RUNTIME_DOWNLOAD_FAILED,'));
  assert.ok(bootstrapper.includes('RUNTIME_ARCH_MISMATCH,'));
  assert.ok(bootstrapper.includes('RUNTIME_DEPENDENCY_MISSING,'));
  assert.ok(bootstrapper.includes('fun resolveStartupSequenceForAbi(activeAbi: String): List<String>'));
  assert.ok(bootstrapper.includes('loadBestCatalogForAbi(activeAbi)'));
  assert.ok(bootstrapper.includes('loadBuiltInCatalogForAbi(activeAbi)'));
  assert.ok(bootstrapper.includes('"verify_box86_elf32"'));
  assert.ok(bootstrapper.includes('"init_wine_arm32"'));
  assert.ok(bootstrapper.includes('"verify_box64_elf64"'));
  assert.ok(bootstrapper.includes('"init_wine_arm64"'));
  assert.ok(
    bootstrapper.includes('BuiltInEngineState.RUNTIME_NOT_INSTALLED,\n            BuiltInEngineState.RUNTIME_MISSING,\n            BuiltInEngineState.NOT_INSTALLED,\n            BuiltInEngineState.DEVICE_SUPPORTED -> "NOT_INSTALLED"')
  );

  const repo = findKotlinFile('runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt');
  assert.ok(repo.includes('fun loadBuiltInCatalogForAbi(targetAbi: String)'));
  assert.ok(repo.includes('fun loadBestCatalogForAbi(targetAbi: String)'));

  const catalog = findKotlinFile('runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCatalog.kt');
  assert.ok(catalog.includes('val defaultArmv7Components:'));
  assert.ok(catalog.includes('fun defaultComponentsForAbi(targetAbi: String)'));

  const tests = findKotlinFile('runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt');
  assert.ok(tests.includes('fun armv7StartupReturnsRuntimeNotInstalledInsteadOfDeviceUnsupported()'));
  assert.ok(tests.includes('fun armeabiV7aDeviceIsRejectedWithAlternatives()'));
});
