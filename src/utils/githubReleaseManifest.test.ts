import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  downloadAndVerifyArchiveWeb,
  fetchGitHubReleaseManifest,
  parseAndValidateReleaseManifest,
} from './githubReleaseManifest.ts';
import { buildSetupComponentRows } from './firstLaunchSetup.ts';

const VALID_SHA = 'a'.repeat(63) + 'b';

const SAMPLE_MANIFEST = {
  schemaVersion: 1,
  repository: 'ArtProject01-newera/satu-dua',
  releaseTag: 'v0.1.0-runtime',
  publishedAt: '2026-12-25T10:00:00Z',
  components: [
    {
      id: 'wine-arm64',
      name: 'Wine Runtime',
      version: 'wine-9.22',
      architecture: 'arm64-v8a',
      target: 'android-bionic-api29-arm64ec',
      license: 'LGPL-2.1-or-later',
      fileName: 'wine-wine-9.22-android-arm64-bionic.tar.xz',
      fileSizeBytes: 120_000_000,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-dua/releases/download/v0.1.0-runtime/wine-wine-9.22-android-arm64-bionic.tar.xz',
      sha256: VALID_SHA,
    },
    {
      id: 'box64-dynarec',
      name: 'Box64 Runtime',
      version: 'v0.4.4',
      architecture: 'arm64-v8a',
      target: null,
      license: null,
      fileName: 'box64-v0.4.4-android-arm64-bionic.tar.xz',
      fileSizeBytes: 8_400_000,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-dua/releases/download/v0.1.0-runtime/box64-v0.4.4-android-arm64-bionic.tar.xz',
      sha256: VALID_SHA,
    },
  ],
};

test('parseAndValidateReleaseManifest accepts GitHub Releases manifest.json and updates component rows to Siap Unduh', () => {
  const res = parseAndValidateReleaseManifest(
    SAMPLE_MANIFEST,
    'https://github.com/ArtProject01-newera/satu-dua/releases/download/v0.1.0-runtime/manifest.json'
  );
  assert.equal(res.ok, true);
  assert.equal(res.manifest?.components.length, 2);

  const rows = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: [],
    dxvkSupported: false,
    selectedGraphicsLabel: 'OPENGLES_FALLBACK',
    manifestComponents: res.manifest?.components,
  });
  const wine = rows.find((r) => r.id === 'wine-arm64');
  const box64 = rows.find((r) => r.id === 'box64-dynarec');
  assert.equal(wine?.downloadStatus, 'Siap Unduh');
  assert.equal(wine?.version, 'wine-9.22');
  assert.equal(wine?.sizeBytes, 120_000_000);
  assert.equal(box64?.downloadStatus, 'Siap Unduh');
  assert.equal(box64?.version, 'v0.4.4');
});

test('parseAndValidateReleaseManifest rejects HTTP, placeholder host, and repeated-char SHA-256', () => {
  const badHttp = parseAndValidateReleaseManifest(
    {
      components: [{ ...SAMPLE_MANIFEST.components[0], downloadUrl: 'http://example.com/a.tar.xz' }],
    },
    'https://github.com/x/y/manifest.json'
  );
  assert.equal(badHttp.ok, false);
  assert.equal(badHttp.errorCode, 'INVALID_URL');

  const badPlaceholder = parseAndValidateReleaseManifest(
    {
      components: [{ ...SAMPLE_MANIFEST.components[0], downloadUrl: 'https://example.invalid/a.tar.xz' }],
    },
    'https://github.com/x/y/manifest.json'
  );
  assert.equal(badPlaceholder.ok, false);
  assert.equal(badPlaceholder.errorCode, 'INVALID_URL');

  const badSha = parseAndValidateReleaseManifest(
    {
      components: [{ ...SAMPLE_MANIFEST.components[0], sha256: '0'.repeat(64) }],
    },
    'https://github.com/x/y/manifest.json'
  );
  assert.equal(badSha.ok, false);
  assert.equal(badSha.errorCode, 'CHECKSUM_INVALID');
});

test('fetchGitHubReleaseManifest resolves manifest.json asset and reports 404 honestly', async () => {
  const notFound = await fetchGitHubReleaseManifest(
    'https://api.github.com/repos/ArtProject01-newera/satu-dua/releases/latest',
    async () => new Response('Not Found', { status: 404 })
  );
  assert.equal(notFound.ok, false);
  assert.equal(notFound.errorCode, 'NOT_FOUND');

  const ok = await fetchGitHubReleaseManifest(
    'https://api.github.com/repos/ArtProject01-newera/satu-dua/releases/latest',
    async (input) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify({
            assets: [
              {
                name: 'manifest.json',
                browser_download_url:
                  'https://github.com/ArtProject01-newera/satu-dua/releases/download/v0.1.0-runtime/manifest.json',
              },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify(SAMPLE_MANIFEST), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.manifest?.releaseTag, 'v0.1.0-runtime');
});

test('downloadAndVerifyArchiveWeb verifies SHA-256 and catches corrupted downloads', async () => {
  const payload = Buffer.from('nexora-real-sha-test-payload');
  const expectedSha = crypto.createHash('sha256').update(payload).digest('hex');

  const okRes = await downloadAndVerifyArchiveWeb(
    {
      ...SAMPLE_MANIFEST.components[1],
      fileSizeBytes: payload.length,
      sha256: expectedSha,
    },
    undefined,
    undefined,
    async () =>
      new Response(payload, {
        status: 200,
        headers: { 'Content-Length': String(payload.length) },
      })
  );
  assert.equal(okRes.ok, true);
  assert.equal(okRes.computedSha256, expectedSha);

  const corruptRes = await downloadAndVerifyArchiveWeb(
    {
      ...SAMPLE_MANIFEST.components[1],
      fileSizeBytes: payload.length,
      sha256: expectedSha,
    },
    undefined,
    undefined,
    async () => new Response(Buffer.from('corrupted-bytes'), { status: 200 })
  );
  assert.equal(corruptRes.ok, false);
  assert.equal(corruptRes.errorCode, 'CHECKSUM_FAILED');
});
