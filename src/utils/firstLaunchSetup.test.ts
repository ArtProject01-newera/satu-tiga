import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FIRST_LAUNCH_MEMORY,
  buildSetupComponentRows,
  categorizeSetupError,
  formatDownloadSpeed,
  getSetupStagesForAbi,
  mapNativeStateToFirstLaunchStatus,
  shouldShowFirstLaunchSetup,
} from './firstLaunchSetup.ts';

test('shouldShowFirstLaunchSetup gates native APK until runtime is truly READY and verified', () => {
  assert.equal(
    shouldShowFirstLaunchSetup(DEFAULT_FIRST_LAUNCH_MEMORY, true, {
      state: 'UNSUPPORTED',
      stepIndex: 6,
      progressPercent: 0,
      message: 'Missing',
      selectedGraphics: 'OPENGLES_FALLBACK',
      missingRequired: ['wine-arm64'],
      verifiedComponentIds: [],
      totalRequired: 3,
      storageUsedBytes: 0,
      canOpenRuntime: false,
      downloadedBytes: 0,
      totalBytes: 0,
      lowMemoryMode: false,
      detectedAbis: ['arm64-v8a'],
      alternatives: [],
      exeLauncherEnabled: false,
    }),
    true
  );

  assert.equal(
    shouldShowFirstLaunchSetup(DEFAULT_FIRST_LAUNCH_MEMORY, true, {
      state: 'READY',
      stepIndex: 13,
      progressPercent: 100,
      message: 'Ready',
      selectedGraphics: 'OPENGLES_FALLBACK',
      missingRequired: [],
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec'],
      totalRequired: 2,
      storageUsedBytes: 1024,
      canOpenRuntime: true,
      downloadedBytes: 1024,
      totalBytes: 1024,
      lowMemoryMode: false,
      detectedAbis: ['arm64-v8a'],
      alternatives: [],
      exeLauncherEnabled: true,
    }),
    false
  );
});

test('mapNativeStateToFirstLaunchStatus refuses fake INSTALLED with zero verified components', () => {
  assert.equal(mapNativeStateToFirstLaunchStatus('READY', 0), 'NOT_INSTALLED');
  assert.equal(mapNativeStateToFirstLaunchStatus('READY', 3), 'INSTALLED');
  assert.equal(mapNativeStateToFirstLaunchStatus('DOWNLOADING', 0), 'DOWNLOADING');
  assert.equal(mapNativeStateToFirstLaunchStatus('VERIFYING', 1), 'VERIFYING');
  assert.equal(mapNativeStateToFirstLaunchStatus('CONFIGURING', 2), 'INSTALLING');
  assert.equal(mapNativeStateToFirstLaunchStatus('ERROR', 0), 'FAILED');
});

test('categorizeSetupError maps concrete failure modes to clear solutions', () => {
  assert.equal(categorizeSetupError('Verifikasi SHA-256 gagal').code, 'SHA256_MISMATCH');
  assert.equal(categorizeSetupError('Insufficient storage space').code, 'INSUFFICIENT_STORAGE');
  assert.equal(categorizeSetupError('ABI mips tidak didukung').code, 'UNSUPPORTED_ARCHITECTURE');
  assert.equal(categorizeSetupError('HTTP 503 download timeout').code, 'DOWNLOAD_FAILED');
  assert.equal(categorizeSetupError('Komponen inti belum tersedia').code, 'MISSING_DEPENDENCIES');
});

test('buildSetupComponentRows lists all 5 setup components honestly and formatDownloadSpeed formats units', () => {
  const rows = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: [],
    dxvkSupported: false,
    selectedGraphicsLabel: 'OPENGLES_FALLBACK',
  });
  assert.equal(rows.length, 5);
  assert.deepEqual(
    rows.map((r) => r.displayName),
    ['Wine Runtime', 'Box64 Runtime', 'Mesa Graphics Driver', 'DXVK (jika didukung)', 'Vulkan/OpenGL Backend']
  );
  assert.equal(rows[0].installStatus, 'Belum Terpasang');
  assert.equal(formatDownloadSpeed(0), '—');
  assert.equal(formatDownloadSpeed(2048), '2.0 KB/s');
  assert.equal(formatDownloadSpeed(2 * 1024 * 1024), '2.00 MB/s');
});

test('missing ARM64 runtime artifacts never misclassify as UNSUPPORTED_ARCHITECTURE', () => {
  const err = categorizeSetupError(
    'Komponen inti belum dibundel/terverifikasi di artefak build saat ini (wine-arm64, box64-dynarec, mesa-fallback). Status READY ditahan sampai binary arm64-v8a nyata dirilis melalui CI.'
  );
  assert.equal(err.code, 'RUNTIME_MISSING');
  assert.notEqual(err.code, 'UNSUPPORTED_ARCHITECTURE');
  assert.equal(categorizeSetupError('DOWNLOAD_FAILED: HTTP 503').code, 'DOWNLOAD_FAILED');
  assert.equal(categorizeSetupError('INSTALLATION_FAILED: rollback selesai').code, 'INSTALLATION_FAILED');
  assert.notEqual(categorizeSetupError('Perangkat hanya 32-bit armeabi-v7a', 'armeabi-v7a').code, 'UNSUPPORTED_ARCHITECTURE');
  assert.equal(categorizeSetupError('ELF32_LIBRARY_MISSING: libwine.so hilang', 'armeabi-v7a').code, 'ELF32_LIBRARY_MISSING');
  assert.equal(categorizeSetupError('ABI_MISMATCH: wrong ELF class for armeabi-v7a', 'armeabi-v7a').code, 'ABI_MISMATCH');
  assert.equal(categorizeSetupError('WINE_INITIALIZATION_FAILED: prefix win32 gagal', 'armeabi-v7a').code, 'WINE_INITIALIZATION_FAILED');
  assert.equal(categorizeSetupError('RUNTIME_NOT_FOUND: runtime-armv7.json', 'armeabi-v7a').code, 'RUNTIME_NOT_FOUND');
});

test('extraction failures after passing SHA-256 never misclassify as SHA256_MISMATCH or RUNTIME_MISSING', () => {
  const err = categorizeSetupError(
    'Arsip .tar.xz (box64-dynarec) lolos SHA-256, namun ekstraksi XZ native gagal.'
  );
  assert.equal(err.code, 'INSTALLATION_FAILED');
  assert.notEqual(err.code, 'SHA256_MISMATCH');
  assert.notEqual(err.code, 'RUNTIME_MISSING');
  assert.equal(
    categorizeSetupError('Gagal mengekstrak arsip .tar.xz (wine-arm64) setelah verifikasi checksum: EOF').code,
    'INSTALLATION_FAILED'
  );
});

test('mapNativeStateToFirstLaunchStatus handles all explicit V6 statuses', () => {
  assert.equal(mapNativeStateToFirstLaunchStatus('DEVICE_SUPPORTED', 0), 'DEVICE_SUPPORTED');
  assert.equal(mapNativeStateToFirstLaunchStatus('DEVICE_UNSUPPORTED', 0), 'DEVICE_UNSUPPORTED');
  assert.equal(mapNativeStateToFirstLaunchStatus('RUNTIME_MISSING', 0), 'RUNTIME_MISSING');
  assert.equal(mapNativeStateToFirstLaunchStatus('DOWNLOAD_FAILED', 0), 'DOWNLOAD_FAILED');
  assert.equal(mapNativeStateToFirstLaunchStatus('CHECKSUM_FAILED', 0), 'CHECKSUM_FAILED');
  assert.equal(mapNativeStateToFirstLaunchStatus('INSTALLATION_FAILED', 0), 'INSTALLATION_FAILED');
  assert.equal(mapNativeStateToFirstLaunchStatus('INSTALLED', 0), 'RUNTIME_MISSING');
  assert.equal(mapNativeStateToFirstLaunchStatus('INSTALLED', 3), 'INSTALLED');
});

test('evaluateArchitectureBreakdown distinguishes Android 10 ARM64, 32-bit-only, and 32-bit process on 64-bit CPU', async () => {
  const { evaluateArchitectureBreakdown } = await import('./firstLaunchSetup.ts');

  const arm64Ok = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 29,
      primaryAbi: 'arm64-v8a',
      supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
      supported64BitAbis: ['arm64-v8a'],
      supported32BitAbis: ['armeabi-v7a'],
      legacyCpuAbi: 'arm64-v8a',
      legacyCpuAbi2: 'armeabi-v7a',
      cpuIs64Bit: true,
      osIs64Bit: true,
      appProcessIs64Bit: true,
      nativeArm64Probe: true,
      hasVulkanLoader: true,
      gpuVendor: 'Qualcomm',
      gpuRenderer: 'Adreno',
      vulkanVersionRaw: 1,
      availableStorageBytes: 4e9,
      totalRamBytes: 4e9,
      cpuCores: 8,
    },
  });
  assert.equal(arm64Ok.source, 'android_native_jni');
  assert.equal(arm64Ok.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(arm64Ok.cpuIs64Bit, true);
  assert.equal(arm64Ok.osIs64Bit, true);
  assert.equal(arm64Ok.appProcessIs64Bit, true);

  const arm32Only = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 29,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a', 'armeabi'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a', 'armeabi'],
      legacyCpuAbi: 'armeabi-v7a',
      legacyCpuAbi2: 'armeabi',
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali',
      vulkanVersionRaw: 0,
      availableStorageBytes: 4e9,
      totalRamBytes: 4e9,
      cpuCores: 4,
    },
  });
  assert.equal(arm32Only.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(arm32Only.activeAbi, 'armeabi-v7a');
  assert.equal(arm32Only.supportsArmv7Runtime, true);
  assert.equal(arm32Only.supportsArm64Runtime, false);

  const mixed32Process = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 33,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a', 'arm64-v8a'],
      supported64BitAbis: ['arm64-v8a'],
      supported32BitAbis: ['armeabi-v7a'],
      cpuIs64Bit: true,
      osIs64Bit: true,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: true,
      gpuVendor: 'Qualcomm',
      gpuRenderer: 'Adreno',
      vulkanVersionRaw: 1,
      availableStorageBytes: 4e9,
      totalRamBytes: 4e9,
      cpuCores: 8,
    },
  });
  assert.equal(mixed32Process.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(mixed32Process.appProcessIs64Bit, false);
  assert.ok(mixed32Process.warnings.some((w) => w.includes('Process.is64Bit()')));
});

test('isRuntimeSnapshotReady and getRepairableMissingIds handle restart restore and single-component failure honestly', async () => {
  const { isRuntimeSnapshotReady, getRepairableMissingIds, loadFirstLaunchMemory, saveFirstLaunchMemory } = await import(
    './firstLaunchSetup.ts'
  );

  const readySnap = {
    state: 'READY',
    stepIndex: 13,
    progressPercent: 100,
    message: 'Restored',
    selectedGraphics: 'VULKAN_TURNIP',
    missingRequired: [],
    verifiedComponentIds: ['wine-arm64', 'box64-dynarec'],
    failedComponentIds: [],
    totalRequired: 2,
    storageUsedBytes: 2048,
    canOpenRuntime: true,
    downloadedBytes: 2048,
    totalBytes: 2048,
    lowMemoryMode: false,
    detectedAbis: ['arm64-v8a'],
    alternatives: [],
    exeLauncherEnabled: true,
    installedVersion: '9.22',
    installerVersion: '1.0.0',
  };
  assert.equal(isRuntimeSnapshotReady(readySnap), true);
  assert.deepEqual(getRepairableMissingIds(readySnap), []);

  const degradedSnap = {
    ...readySnap,
    state: 'RUNTIME_MISSING',
    canOpenRuntime: false,
    verifiedComponentIds: ['wine-arm64'],
    missingRequired: ['box64-dynarec'],
    failedComponentIds: ['box64-dynarec'],
  };
  assert.equal(isRuntimeSnapshotReady(degradedSnap), false);
  assert.deepEqual(getRepairableMissingIds(degradedSnap), ['box64-dynarec']);
  assert.equal(shouldShowFirstLaunchSetup(DEFAULT_FIRST_LAUNCH_MEMORY, true, degradedSnap), true);

  // Verify loadFirstLaunchMemory returns clean defaults in environments without localStorage
  saveFirstLaunchMemory(DEFAULT_FIRST_LAUNCH_MEMORY);
  assert.equal(loadFirstLaunchMemory().status, 'NOT_INSTALLED');
});

test('evaluateArchitectureBreakdown never assumes Android 10 implies ARM64 and blocks 32-bit OS or stale legacy ABI', async () => {
  const { evaluateArchitectureBreakdown } = await import('./firstLaunchSetup.ts');

  const android10BrowserUnknown = evaluateArchitectureBreakdown({
    browserHint: {
      isAndroid: true,
      androidVersion: 10,
      abiDetected: 'Android (ABI tidak terekspos — perlu Build.SUPPORTED_ABIS JNI)',
      isArm64: false,
    },
  });
  assert.equal(android10BrowserUnknown.deviceStatus, 'DEVICE_UNSUPPORTED');
  assert.equal(android10BrowserUnknown.hasArm64Abi, false);
  assert.match(android10BrowserUnknown.reason, /INCOMPATIBLE/i);

  const arm64CpuWith32BitOs = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 29,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a'],
      legacyCpuAbi: 'arm64-v8a', // stale legacy value must NOT override SUPPORTED_ABIS
      cpuIs64Bit: true,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali',
      vulkanVersionRaw: 0,
      availableStorageBytes: 8e9,
      totalRamBytes: 4e9,
      cpuCores: 8,
      deviceStatus: 'DEVICE_SUPPORTED', // must NOT be trusted when OS is 32-bit!
    },
  });
  assert.equal(arm64CpuWith32BitOs.hasArm64Abi, false);
  assert.equal(arm64CpuWith32BitOs.supportsArm64Runtime, false);
  assert.equal(arm64CpuWith32BitOs.supportsArmv7Runtime, true);
  assert.equal(arm64CpuWith32BitOs.deviceStatus, 'DEVICE_SUPPORTED');
  assert.equal(arm64CpuWith32BitOs.activeAbi, 'armeabi-v7a');
});

test('ARMv7 setup stages, components, error guidance, and JNI compiled ABI never request ARM64 or Box64', async () => {
  const { evaluateArchitectureBreakdown } = await import('./firstLaunchSetup.ts');

  const armv7Stages = getSetupStagesForAbi('armeabi-v7a');
  const armv7Joined = armv7Stages.map((s) => `${s.label} ${s.detail}`).join(' ');
  assert.match(armv7Joined, /ELF32/i);
  assert.match(armv7Joined, /EM_ARM=40/);
  assert.doesNotMatch(armv7Joined, /Box64/i);
  assert.doesNotMatch(armv7Joined, /ELF64/i);

  const arm64Stages = getSetupStagesForAbi('arm64-v8a');
  const arm64Joined = arm64Stages.map((s) => `${s.label} ${s.detail}`).join(' ');
  assert.match(arm64Joined, /ELF64/i);
  assert.match(arm64Joined, /EM_AARCH64=183/);
  assert.match(arm64Joined, /Box64/i);

  const armv7Rows = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: [],
    dxvkSupported: false,
    selectedGraphicsLabel: 'OPENGLES_FALLBACK',
    targetAbi: 'armeabi-v7a',
  });
  const armv7Ids = armv7Rows.map((r) => r.id);
  assert.ok(armv7Ids.includes('wine-arm32'));
  assert.ok(armv7Ids.includes('box86-dynarec'));
  assert.ok(armv7Ids.includes('mesa-fallback-armv7'));
  assert.ok(!armv7Ids.includes('wine-arm64'));
  assert.ok(!armv7Ids.includes('box64-dynarec'));
  assert.ok(!armv7Ids.includes('dxvk-vulkan'));

  const armv7MissingErr = categorizeSetupError(
    'Komponen inti belum tersedia: wine-arm32, box86-dynarec',
    'armeabi-v7a'
  );
  assert.equal(armv7MissingErr.code, 'RUNTIME_MISSING');
  assert.match(armv7MissingErr.solution, /ELF32 EM_ARM=40/);
  assert.match(armv7MissingErr.solution, /Wine 32-bit/i);

  const armv7Jni = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 29,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a', 'armeabi'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a', 'armeabi'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      nativeArm32Probe: true,
      nativeCompiledAbi: 'armeabi-v7a',
      nativePointerSizeBytes: 4,
      nativeRuntimeArch: 'armeabi-v7a',
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali',
      vulkanVersionRaw: 0,
      availableStorageBytes: 4e9,
      totalRamBytes: 3e9,
      cpuCores: 4,
    },
  });
  assert.equal(armv7Jni.activeAbi, 'armeabi-v7a');
  assert.equal(armv7Jni.elfRequirement, 'ELF32 ARM (EM_ARM=40)');
  assert.equal(armv7Jni.cpuIs64Bit, false);
  assert.equal(armv7Jni.osIs64Bit, false);
  assert.equal(armv7Jni.appProcessIs64Bit, false);
});


test('estimateLowMemoryInstallPlan enables staged extraction on ARMv7 and validates storage', async () => {
  const { estimateLowMemoryInstallPlan } = await import('./firstLaunchSetup.ts');

  const armv7Low = estimateLowMemoryInstallPlan({
    targetAbi: 'armeabi-v7a',
    totalRamBytes: 2 * 1024 * 1024 * 1024,
    availableStorageBytes: 1.5 * 1024 * 1024 * 1024,
  });
  assert.equal(armv7Low.lowMemoryMode, true);
  assert.equal(armv7Low.stagedExtraction, true);
  assert.equal(armv7Low.maxConcurrentDownloads, 1);
  assert.equal(armv7Low.hasEnoughStorage, true);

  const armv7TightStorage = estimateLowMemoryInstallPlan({
    targetAbi: 'armeabi-v7a',
    totalRamBytes: 2 * 1024 * 1024 * 1024,
    availableStorageBytes: 300 * 1024 * 1024,
  });
  assert.equal(armv7TightStorage.hasEnoughStorage, false);

  const arm64High = estimateLowMemoryInstallPlan({
    targetAbi: 'arm64-v8a',
    totalRamBytes: 8 * 1024 * 1024 * 1024,
    availableStorageBytes: 8 * 1024 * 1024 * 1024,
  });
  assert.equal(arm64High.lowMemoryMode, false);
  assert.equal(arm64High.hasEnoughStorage, true);
});

test('resolveAutomaticRuntimeProfile distinguishes Device ABI vs Application ABI and stays honest about unreleased versions', async () => {
  const { evaluateArchitectureBreakdown, resolveAutomaticRuntimeProfile } = await import(
    './firstLaunchSetup.ts'
  );

  // 1. Native ARM64 device running ARM64 APK with manifest
  const arm64Report = {
    sdkInt: 34,
    primaryAbi: 'arm64-v8a',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    supported64BitAbis: ['arm64-v8a'],
    supported32BitAbis: ['armeabi-v7a'],
    cpuIs64Bit: true,
    osIs64Bit: true,
    appProcessIs64Bit: true,
    nativeCompiledAbi: 'arm64-v8a',
    nativePointerSizeBytes: 8,
    nativeRuntimeArch: 'arm64-v8a' as const,
    nativeArm64Probe: true,
    nativeArm32Probe: true,
    hasVulkanLoader: true,
    gpuVendor: 'Qualcomm',
    gpuRenderer: 'Adreno 740',
    vulkanVersionRaw: 1,
    availableStorageBytes: 16e9,
    totalRamBytes: 8e9,
    cpuCores: 8,
  };
  const arm64Profile = resolveAutomaticRuntimeProfile({
    archBreakdown: evaluateArchitectureBreakdown({ deviceReport: arm64Report }),
    deviceReport: arm64Report,
    manifest: {
      releaseTag: 'runtime-arm64-v1',
      components: [{ id: 'wine-arm64', version: '9.22' }],
    },
  });
  assert.equal(arm64Profile.deviceAbiLabel, 'ARM64-v8a');
  assert.equal(arm64Profile.applicationAbiLabel, 'ARM64-v8a');
  assert.equal(arm64Profile.selectedRuntimeLabel, 'Wine ARM64 + Box64');
  assert.equal(arm64Profile.runtimeVersionLabel, 'v9.22');
  assert.equal(arm64Profile.processBitnessLabel, '64-bit');
  assert.equal(arm64Profile.compatibilityKind, 'compatible');
  assert.equal(arm64Profile.abiMismatchNotice, null);

  // 2. Native ARM64 device running 32-bit ARMv7 APK -> must NOT force Wine ARM64 + Box64!
  const mixedReport = {
    ...arm64Report,
    appProcessIs64Bit: false,
    nativeCompiledAbi: 'armeabi-v7a',
    nativePointerSizeBytes: 4,
    nativeRuntimeArch: 'armeabi-v7a' as const,
  };
  const mixedProfile = resolveAutomaticRuntimeProfile({
    archBreakdown: evaluateArchitectureBreakdown({ deviceReport: mixedReport }),
    deviceReport: mixedReport,
  });
  assert.equal(mixedProfile.deviceAbiLabel, 'ARM64-v8a');
  assert.equal(mixedProfile.applicationAbiLabel, 'armeabi-v7a');
  assert.equal(mixedProfile.selectedRuntimeLabel, 'Wine ARM32 + Box86');
  assert.equal(mixedProfile.runtimeVersionLabel, 'Belum dirilis');
  assert.equal(mixedProfile.processBitnessLabel, '32-bit');
  assert.equal(mixedProfile.compatibilityKind, 'compatible');
  assert.ok(mixedProfile.abiMismatchNotice && mixedProfile.abiMismatchNotice.includes('32-bit'));

  // 3. Native ARMv7-only device with missing runtime
  const armv7OnlyReport = {
    ...arm64Report,
    primaryAbi: 'armeabi-v7a',
    supportedAbis: ['armeabi-v7a', 'armeabi'],
    supported64BitAbis: [],
    supported32BitAbis: ['armeabi-v7a', 'armeabi'],
    cpuIs64Bit: false,
    osIs64Bit: false,
    appProcessIs64Bit: false,
    nativeCompiledAbi: 'armeabi-v7a',
    nativePointerSizeBytes: 4,
    nativeRuntimeArch: 'armeabi-v7a' as const,
    nativeArm64Probe: false,
    nativeArm32Probe: true,
  };
  const armv7Profile = resolveAutomaticRuntimeProfile({
    archBreakdown: evaluateArchitectureBreakdown({ deviceReport: armv7OnlyReport }),
    deviceReport: armv7OnlyReport,
    hasRuntimeMissingError: true,
  });
  assert.equal(armv7Profile.deviceAbiLabel, 'armeabi-v7a');
  assert.equal(armv7Profile.applicationAbiLabel, 'armeabi-v7a');
  assert.equal(armv7Profile.selectedRuntimeLabel, 'Wine ARM32 + Box86');
  assert.equal(armv7Profile.compatibilityKind, 'runtime_missing');

  // 4. Incompatible ARM64 APK on ARMv7-only device
  const badApkReport = {
    ...armv7OnlyReport,
    appProcessIs64Bit: true,
    nativeCompiledAbi: 'arm64-v8a',
    nativePointerSizeBytes: 8,
  };
  const badApkProfile = resolveAutomaticRuntimeProfile({
    archBreakdown: evaluateArchitectureBreakdown({ deviceReport: badApkReport }),
    deviceReport: badApkReport,
  });
  assert.equal(badApkProfile.compatibilityKind, 'incompatible');
  assert.equal(badApkProfile.selectedRuntimeAbi, 'none');
});

test('buildSevenStepSetupProgress maps 8-stage setup & live snapshot into 7 honest horizontal steps', async () => {
  const { buildSevenStepSetupProgress } = await import('./firstLaunchSetup.ts');

  const baseStages = getSetupStagesForAbi('arm64-v8a');
  baseStages[0] = { ...baseStages[0], status: 'completed', detail: 'API 34' };
  const initial = buildSevenStepSetupProgress({
    stages: baseStages,
    status: 'NOT_INSTALLED',
    isBusy: false,
  });
  assert.equal(initial.steps.length, 7);
  assert.equal(initial.steps[0].status, 'completed');
  assert.equal(initial.steps[1].status, 'pending');
  assert.equal(initial.currentStepNumber, 2);

  const downloading = buildSevenStepSetupProgress({
    stages: baseStages,
    status: 'DOWNLOADING',
    isBusy: true,
  });
  assert.equal(downloading.steps[1].status, 'running');
  assert.equal(downloading.currentStepNumber, 2);

  const failedChecksum = buildSevenStepSetupProgress({
    stages: baseStages,
    status: 'CHECKSUM_FAILED',
    isBusy: false,
  });
  assert.equal(failedChecksum.steps[2].status, 'failed');
  assert.equal(failedChecksum.currentStepNumber, 3);

  const installed = buildSevenStepSetupProgress({
    stages: baseStages,
    status: 'INSTALLED',
    isBusy: false,
  });
  assert.ok(installed.steps.every((s) => s.status === 'completed'));
  assert.equal(installed.currentStepNumber, 7);
});

