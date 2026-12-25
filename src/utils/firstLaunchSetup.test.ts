import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FIRST_LAUNCH_MEMORY,
  buildSetupComponentRows,
  categorizeSetupError,
  formatDownloadSpeed,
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
  assert.equal(categorizeSetupError('ABI armeabi-v7a tidak didukung').code, 'UNSUPPORTED_ARCHITECTURE');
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
