import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BOOST_PROFILES,
  computeGamingStats,
  DEFAULT_GAME_BOOSTER_STATE,
  evaluateGamingWarnings,
  formatBytesMb,
  formatDuration,
  formatTempC,
  parseExtendedXGameTelemetry,
  parseInstalledGamesJson,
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

test('parseInstalledGamesJson deduplicates packages and accepts only safe data:image icons', () => {
  const raw = JSON.stringify([
    {
      packageName: 'com.mojang.minecraftpe',
      label: 'Minecraft',
      versionName: '1.21',
      isGameCategory: true,
      isEnabled: true,
      installTimeMs: 1000,
      iconDataUrl: 'data:image/png;base64,AAAA',
    },
    {
      packageName: 'com.mojang.minecraftpe',
      label: 'Duplicate',
    },
    {
      packageName: 'com.example.unsafe',
      label: 'Unsafe Icon',
      isGameCategory: true,
      iconDataUrl: 'javascript:alert(1)',
    },
  ]);
  const games = parseInstalledGamesJson(raw);
  assert.equal(games.length, 2);
  assert.equal(games[0].label, 'Minecraft');
  assert.equal(games[0].iconDataUrl, 'data:image/png;base64,AAAA');
  assert.equal(games[1].iconDataUrl, null);
  assert.deepEqual(parseInstalledGamesJson('{bad'), []);
});

test('parseExtendedXGameTelemetry parses ABI, OpenGL ES, Vulkan, upload bandwidth, DND, and volume honestly', () => {
  const raw = JSON.stringify({
    sdkInt: 34,
    primaryAbi: 'arm64-v8a',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    cpuCores: 8,
    ramTotalBytes: 8_000_000_000,
    ramAvailBytes: 3_000_000_000,
    lowMemory: false,
    batteryPercent: 72,
    batteryCharging: true,
    batteryTempC: 37.2,
    networkOnline: true,
    networkType: 'Wi-Fi',
    networkMetered: false,
    networkDownlinkKbps: 50000,
    networkUplinkKbps: 12000,
    glesVersion: '3.2',
    vulkanSupported: true,
    volumePercent: 65,
    dndAccessGranted: false,
  });
  const ext = parseExtendedXGameTelemetry(raw, 60);
  assert.ok(ext);
  assert.equal(ext.cpuArch, 'arm64-v8a');
  assert.deepEqual(ext.supportedAbis, ['arm64-v8a', 'armeabi-v7a']);
  assert.equal(ext.glesVersion, '3.2');
  assert.equal(ext.vulkanSupported, true);
  assert.equal(ext.networkUploadMbps, 12);
  assert.equal(ext.volumePercent, 65);
  assert.equal(ext.dndAccessGranted, false);
  assert.equal(ext.gameFps, null);
  assert.equal(ext.cpuUsagePercent, null);
});

test('computeGamingStats ignores hiddenFromLibrary games and aggregates time ranges accurately', () => {
  const now = 1_700_000_000_000;
  const state = {
    ...DEFAULT_GAME_BOOSTER_STATE,
    perGameProfiles: {
      a: {
        gameId: 'a',
        name: 'Alpha',
        sourceType: 'android' as const,
        targetRef: 'com.alpha',
        boostProfile: 'balanced' as const,
        gamepadProfileId: null,
        gamingFocus: false,
        lastPlayedAtMs: now - 1000,
        totalPlaySeconds: 1800,
        isFavorite: true,
        hiddenFromLibrary: false,
      },
      b: {
        gameId: 'b',
        name: 'Hidden Game',
        sourceType: 'android' as const,
        targetRef: 'com.hidden',
        boostProfile: 'balanced' as const,
        gamepadProfileId: null,
        gamingFocus: false,
        lastPlayedAtMs: null,
        totalPlaySeconds: 500,
        isFavorite: true,
        hiddenFromLibrary: true,
      },
    },
    recentSessions: [
      {
        gameId: 'a',
        name: 'Alpha',
        sourceType: 'android' as const,
        startedAtMs: now - 600_000,
        endedAtMs: now - 100_000,
        durationSec: 500,
        appliedProfile: 'balanced' as const,
      },
      {
        gameId: 'a',
        name: 'Alpha',
        sourceType: 'android' as const,
        startedAtMs: now - 10 * 24 * 3600 * 1000,
        endedAtMs: now - 10 * 24 * 3600 * 1000 + 300_000,
        durationSec: 300,
        appliedProfile: 'max-performance' as const,
      },
    ],
  };

  const s7 = computeGamingStats(state, '7d', now);
  assert.equal(s7.totalGames, 1);
  assert.equal(s7.favoriteGames, 1);
  assert.equal(s7.totalSessions, 1);
  assert.equal(s7.totalPlaySeconds, 500);
  assert.equal(s7.mostPlayedName, 'Alpha');

  const s30 = computeGamingStats(state, '30d', now);
  assert.equal(s30.totalSessions, 2);
  assert.equal(s30.totalPlaySeconds, 800);
});

test('evaluateGamingWarnings surfaces real low battery, thermal, low RAM, and offline warnings', () => {
  const telemetry: GameBoosterTelemetry = {
    source: 'android_native',
    sampledAtMs: Date.now(),
    gameFps: null,
    gameFpsNote: '',
    uiFps: 55,
    cpuUsagePercent: null,
    cpuCores: 8,
    ramUsedBytes: 7000,
    ramTotalBytes: 8000,
    ramAvailBytes: 1000,
    ramUsagePercent: 88,
    ramSourceLabel: 'ActivityManager.MemoryInfo',
    lowMemory: true,
    batteryPercent: 15,
    batteryCharging: false,
    batteryTempC: 43.5,
    deviceTempC: null,
    networkOnline: false,
    networkType: 'Offline',
    networkMetered: null,
    networkDownlinkMbps: null,
    networkRttMs: null,
    currentRefreshRateHz: 60,
    supportedRefreshRatesHz: [60],
    resolutionWidth: 1080,
    resolutionHeight: 2400,
    apiLevel: 34,
  };
  const warnings = evaluateGamingWarnings(telemetry, DEFAULT_GAME_BOOSTER_STATE);
  assert.deepEqual(
    warnings.map((w) => w.id),
    ['low-ram', 'low-battery', 'thermal-high', 'net-offline']
  );
});

