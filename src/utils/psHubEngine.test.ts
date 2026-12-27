import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_PPSSPP_SETTINGS,
  detectDuplicatePspGames,
  extractPspDiscIdFromBytes,
  extractPspDiscIdFromText,
  formatFileSizeBytes,
  formatPlaytimeMinutes,
  generatePpssppIniSnippet,
  normalizePspGameTitle,
  parsePpssppStatusJson,
  parsePsHubScanEventJson,
  PPSSPP_PRESETS,
  sanitizePspGame,
} from './psHubEngine';

test('extracts PSP DISC_ID from filename text and ISO header bytes', () => {
  assert.equal(extractPspDiscIdFromText('My_Game_[ULUS-10336].iso'), 'ULUS10336');
  assert.equal(extractPspDiscIdFromText('sample_npjh50443.cso'), 'NPJH50443');
  assert.equal(extractPspDiscIdFromText('no_id_here.iso'), null);

  const bytes = new TextEncoder().encode('CD001 ... UMD_DATA.BIN ULES-01234 ...');
  assert.equal(extractPspDiscIdFromBytes(bytes), 'ULES01234');
});

test('normalizes PSP game titles cleanly', () => {
  assert.equal(normalizePspGameTitle('Grand_Adventure__PSP.iso'), 'Grand Adventure PSP');
  assert.equal(normalizePspGameTitle('Retro_Quest.CSO'), 'Retro Quest');
});

test('detects duplicate games by Game ID or normalized title + size', () => {
  const g1 = sanitizePspGame({ id: '1', title: 'Alpha', gameId: 'ULUS10001', uri: 'u1', sizeBytes: 500 })!;
  const g2 = sanitizePspGame({ id: '2', title: 'Alpha (Copy)', gameId: 'ULUS10001', uri: 'u2', sizeBytes: 500 })!;
  const g3 = sanitizePspGame({ id: '3', title: 'Beta', uri: 'u3', sizeBytes: 900 })!;
  const g4 = sanitizePspGame({ id: '4', title: 'Beta', uri: 'u4', sizeBytes: 900 })!;

  const { marked, duplicateCount } = detectDuplicatePspGames([g1, g2, g3, g4]);
  assert.equal(duplicateCount, 2);
  assert.equal(marked[0].isDuplicate, false);
  assert.equal(marked[1].isDuplicate, true);
  assert.equal(marked[2].isDuplicate, false);
  assert.equal(marked[3].isDuplicate, true);
});

test('generates valid ppsspp.ini snippet across presets', () => {
  const ini = generatePpssppIniSnippet({
    ...DEFAULT_PPSSPP_SETTINGS,
    ...PPSSPP_PRESETS.high_graphics.patch,
    renderingBackend: 'Vulkan',
    audioVolume: 70,
  });
  assert.ok(ini.includes('[Graphics]'));
  assert.ok(ini.includes('GraphicsBackend = 3 (Vulkan)'));
  assert.ok(ini.includes('InternalResolution = 3'));
  assert.ok(ini.includes('AnisotropyLevel = 4'));
  assert.ok(ini.includes('[Sound]'));
  assert.ok(ini.includes('GlobalVolume = 7'));
  assert.ok(ini.includes('[General]'));
});

test('parses official PPSSPP status JSON safely without faking installation', () => {
  const missing = parsePpssppStatusJson('{"installed":false}');
  assert.equal(missing.installed, false);
  assert.equal(missing.packageName, null);

  const installed = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      packageName: 'org.ppsspp.ppsspp',
      edition: 'PPSSPP',
      versionName: '1.18.1',
      supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    })
  );
  assert.equal(installed.installed, true);
  assert.equal(installed.packageName, 'org.ppsspp.ppsspp');
  assert.deepEqual(installed.supportedAbis, ['arm64-v8a', 'armeabi-v7a']);

  assert.equal(parsePpssppStatusJson('broken').installed, false);
});

test('parses SAF scan event JSON and marks duplicates', () => {
  const summary = parsePsHubScanEventJson({
    ok: true,
    status: 'completed',
    persisted: true,
    games: [
      { uri: 'content://a/1.iso', fileName: 'Demo_ULUS10010.iso', title: 'Demo One', gameId: 'ULUS10010', format: 'ISO', sizeBytes: 1024 * 1024 * 300 },
      { uri: 'content://a/2.cso', fileName: 'Demo_Dup.cso', title: 'Demo Dup', gameId: 'ULUS10010', format: 'CSO', sizeBytes: 1024 * 1024 * 210 },
    ],
  });
  assert.equal(summary.ok, true);
  assert.equal(summary.totalScanned, 2);
  assert.equal(summary.duplicateCount, 1);
  assert.equal(summary.persisted, true);
});

test('sanitizes untrusted PSP entries and rejects non-image cover URLs', () => {
  const clean = sanitizePspGame({
    title: 'Safe Entry',
    format: 'cso',
    uri: 'content://tree/doc',
    coverDataUrl: 'javascript:alert(1)',
    sizeBytes: -10,
  });
  assert.ok(clean);
  assert.equal(clean.format, 'CSO');
  assert.equal(clean.coverDataUrl, null);
  assert.equal(clean.sizeBytes, 0);
  assert.equal(sanitizePspGame({ title: '' }), null);
});

test('formats file size and playtime accurately', () => {
  assert.equal(formatFileSizeBytes(0), '—');
  assert.equal(formatFileSizeBytes(358 * 1024 * 1024), '358 MB');
  assert.equal(formatFileSizeBytes(1.5 * 1024 * 1024 * 1024), '1.50 GB');
  assert.equal(formatPlaytimeMinutes(45), '45m');
  assert.equal(formatPlaytimeMinutes(150), '2.5h');
});
