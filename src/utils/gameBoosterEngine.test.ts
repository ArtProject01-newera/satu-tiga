import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOST_PROFILES,
  formatBytesMb,
  formatDuration,
  formatTempC,
  parseNativeBoosterTelemetry,
  resolveBoostSettingsForProfile,
  runSafeBoostSequence,
  sanitizeBoosterState,
  type GameBoosterTelemetry,
} from './gameBoosterEngine.ts';

test('BOOST_PROFILES exposes Hemat Daya, Seimbang (default), and Performa Maksimal honestly', () => {
  assert.deepEqual(
    BOOST_PROFILES.map((p) => p.id),
    ['power-saver', 'balanced', 'max-performance']
  );
  const maxPerf = BOOST_PROFILES.find((p) => p.id === 'max-performance')!;
  assert.match(maxPerf.honestNote, /Tidak melakukan overclock/i);
});

test('parseNativeBoosterTelemetry keeps gameFps, cpuUsagePercent, and missing temps null (never fabricated)', () => {
  const raw = JSON.stringify({
    sdkInt: 34,
    cpuCores: 8,
    ramTotalBytes: 8 * 1024 * 1024 * 1024,
    ramAvailBytes: 3 * 1024 * 1024 * 1024,
    lowMemory: false,
    batteryPercent: 78,
    batteryCharging: false,
    batteryTempC: 36.5,
    deviceTempC: null,
    networkOnline: true,
    networkType: 'Wi-Fi',
    networkMetered: false,
    networkDownlinkKbps: 42000,
    currentRefreshRateHz: 120,
    supportedRefreshRatesHz: [60, 90, 120, 60],
    resolutionWidth: 2400,
    resolutionHeight: 1080,
  });
  const t = parseNativeBoosterTelemetry(raw, 59);
  assert.ok(t);
  assert.equal(t.source, 'android_native');
  assert.equal(t.gameFps, null);
  assert.equal(t.uiFps, 59);
  assert.equal(t.cpuUsagePercent, null);
  assert.equal(t.batteryPercent, 78);
  assert.equal(t.batteryTempC, 36.5);
  assert.equal(t.deviceTempC, null);
  assert.equal(t.ramUsagePercent, 63);
  assert.equal(t.networkType, 'Wi-Fi');
  assert.equal(t.networkDownlinkMbps, 42);
  assert.deepEqual(t.supportedRefreshRatesHz, [60, 90, 120]);
});

test('parseNativeBoosterTelemetry rejects corrupted JSON cleanly', () => {
  assert.equal(parseNativeBoosterTelemetry('{not-json', null), null);
});

test('resolveBoostSettingsForProfile maps profiles and gamingFocus accurately', () => {
  const saver = resolveBoostSettingsForProfile('power-saver', false);
  assert.equal(saver.performanceProfile, 'power-saver');
  assert.equal(saver.powerSaverUi, true);
  assert.equal(saver.animationsEnabled, false);

  const balancedFocus = resolveBoostSettingsForProfile('balanced', true);
  assert.equal(balancedFocus.performanceProfile, 'balanced');
  assert.equal(balancedFocus.dndEnabled, true);
  assert.equal(balancedFocus.animationsEnabled, false);

  const maxPerf = resolveBoostSettingsForProfile('max-performance', false);
  assert.equal(maxPerf.performanceProfile, 'high-performance');
  assert.equal(maxPerf.transparencyEffects, false);
  assert.equal(maxPerf.parallaxEnabled, false);
});

test('runSafeBoostSequence executes real checks, calls native cleanup, and applies settings', async () => {
  const baseTelemetry: GameBoosterTelemetry = {
    source: 'android_native',
    sampledAtMs: 1000,
    gameFps: null,
    gameFpsNote: 'N/A',
    uiFps: 60,
    cpuUsagePercent: null,
    cpuCores: 8,
    ramUsedBytes: 4000,
    ramTotalBytes: 8000,
    ramAvailBytes: 4000,
    ramUsagePercent: 50,
    ramSourceLabel: 'ActivityManager.MemoryInfo',
    lowMemory: false,
    batteryPercent: 85,
    batteryCharging: false,
    batteryTempC: 35,
    deviceTempC: null,
    networkOnline: true,
    networkType: 'Wi-Fi',
    networkMetered: false,
    networkDownlinkMbps: 30,
    networkRttMs: null,
    currentRefreshRateHz: 120,
    supportedRefreshRatesHz: [60, 120],
    resolutionWidth: 2400,
    resolutionHeight: 1080,
    apiLevel: 34,
  };

  let appliedProfile: string | undefined;
  let cleanedNative = false;
  const result = await runSafeBoostSequence({
    profile: 'max-performance',
    gamingFocus: true,
    clearRam: true,
    connectedControllers: 1,
    activeGameName: 'Genshin Impact',
    telemetryBefore: baseTelemetry,
    onOptimizeUiMemory: () => 'ui cleaned',
    onApplySettings: (patch) => {
      appliedProfile = patch.performanceProfile;
    },
    bridge: {
      optimizeNexoraMemoryJson: () => {
        cleanedNative = true;
        return JSON.stringify({
          ok: true,
          freedHintBytes: 64 * 1024 * 1024,
          message: 'Cache Nexora dibersihkan.',
        });
      },
    },
  });

  assert.equal(result.status, 'optimized');
  assert.equal(cleanedNative, true);
  assert.equal(appliedProfile, 'high-performance');
  assert.equal(result.freedBytesHint, 64 * 1024 * 1024);
  assert.equal(result.steps.length, 4);
});

test('runSafeBoostSequence returns error status when applying settings throws', async () => {
  const result = await runSafeBoostSequence({
    profile: 'balanced',
    gamingFocus: false,
    clearRam: false,
    connectedControllers: 0,
    activeGameName: null,
    telemetryBefore: {
      source: 'web_preview',
      sampledAtMs: 1,
      gameFps: null,
      gameFpsNote: '',
      uiFps: null,
      cpuUsagePercent: null,
      cpuCores: 4,
      ramUsedBytes: null,
      ramTotalBytes: null,
      ramAvailBytes: null,
      ramUsagePercent: null,
      ramSourceLabel: 'N/A',
      lowMemory: false,
      batteryPercent: null,
      batteryCharging: null,
      batteryTempC: null,
      deviceTempC: null,
      networkOnline: true,
      networkType: 'Online',
      networkMetered: null,
      networkDownlinkMbps: null,
      networkRttMs: null,
      currentRefreshRateHz: null,
      supportedRefreshRatesHz: [],
      resolutionWidth: null,
      resolutionHeight: null,
      apiLevel: null,
    },
    onOptimizeUiMemory: () => 'unused',
    onApplySettings: () => {
      throw new Error('settings locked');
    },
  });
  assert.equal(result.status, 'error');
  assert.match(result.summary, /settings locked/);
});

test('sanitizeBoosterState defends against invalid persisted payloads and formats metrics honestly', () => {
  const s = sanitizeBoosterState({ activeProfile: 'bogus', gameModeActive: 1, recentSessions: [null, { name: 'Test', durationSec: 125 }] });
  assert.equal(s.activeProfile, 'balanced');
  assert.equal(s.gameModeActive, true);
  assert.equal(s.recentSessions.length, 1);
  assert.equal(s.recentSessions[0].durationSec, 125);
  assert.equal(formatBytesMb(null), 'N/A');
  assert.equal(formatBytesMb(512 * 1024 * 1024), '512 MB');
  assert.equal(formatBytesMb(2.5 * 1024 * 1024 * 1024), '2.50 GB');
  assert.equal(formatTempC(null), 'N/A');
  assert.equal(formatTempC(38.4), '38.4°C');
  assert.equal(formatDuration(125), '2m 05d');
  assert.equal(formatDuration(3720), '1j 02m');
});
