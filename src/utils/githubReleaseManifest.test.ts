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
  repository: 'ArtProject01-newera/satu-tiga',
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
        'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/wine-wine-9.22-android-arm64-bionic.tar.xz',
      sha256: VALID_SHA,
    },
    {
      id: 'box64-dynarec',
      name: 'Box64 Runtime',
      version: 'v0.4.4',
      architecture: 'arm64-v8a',
      target: 'android-bionic-api29',
      license: 'MIT',
      fileName: 'box64-v0.4.4-android-arm64-bionic.tar.xz',
      fileSizeBytes: 8_400_000,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/box64-v0.4.4-android-arm64-bionic.tar.xz',
      sha256: VALID_SHA,
    },
    {
      id: 'mesa-turnip-adreno',
      name: 'Mesa Graphics Driver',
      version: '24.3.0',
      architecture: 'arm64-v8a',
      target: 'android-bionic-api29',
      license: 'MIT',
      fileName: 'mesa-turnip-24.3.0-android-arm64.tar.xz',
      fileSizeBytes: 15_200_000,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/mesa-turnip-24.3.0-android-arm64.tar.xz',
      sha256: VALID_SHA,
    },
    {
      id: 'dxvk-vulkan',
      name: 'DXVK',
      version: 'v2.4.1',
      architecture: 'arm64-v8a',
      target: 'wine-dll-bundle',
      license: 'Zlib',
      fileName: 'dxvk-v2.4.1-bundle.tar.xz',
      fileSizeBytes: 9_800_000,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/dxvk-v2.4.1-bundle.tar.xz',
      sha256: VALID_SHA,
    },
  ],
};

test('parseAndValidateReleaseManifest accepts GitHub Releases manifest.json and updates all 4 component rows to Siap Unduh', () => {
  const res = parseAndValidateReleaseManifest(
    SAMPLE_MANIFEST,
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/manifest.json'
  );
  assert.equal(res.ok, true);
  assert.equal(res.manifest?.components.length, 4);

  const rows = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: [],
    dxvkSupported: true,
    selectedGraphicsLabel: 'VULKAN_HOST',
    manifestComponents: res.manifest?.components,
  });
  for (const id of ['wine-arm64', 'box64-dynarec', 'mesa-turnip-adreno', 'dxvk-vulkan']) {
    const row = rows.find((r) => r.id === id);
    assert.equal(row?.downloadStatus, 'Siap Unduh', `${id} should be Siap Unduh`);
    assert.ok((row?.sizeBytes ?? 0) > 0, `${id} should have sizeBytes`);
  }
  assert.equal(rows.find((r) => r.id === 'box64-dynarec')?.version, 'v0.4.4');
  assert.equal(rows.find((r) => r.id === 'wine-arm64')?.sizeBytes, 120_000_000);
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

test('fetchGitHubReleaseManifest resolves manifest.json asset and reports 404/Private/network errors honestly', async () => {
  const directUrl = 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/manifest.json';
  const notFound = await fetchGitHubReleaseManifest(
    directUrl,
    async () => new Response('Not Found', { status: 404 })
  );
  assert.equal(notFound.ok, false);
  assert.equal(notFound.httpStatus, 404);
  assert.equal(notFound.errorCode, 'NOT_FOUND');
  assert.match(notFound.errorMessage ?? '', /Private/i);
  assert.ok(notFound.diagnostics?.some((d) => d.includes('HTTP 404')));

  const privateRepo = await fetchGitHubReleaseManifest(
    directUrl,
    async () => new Response('Forbidden', { status: 403 })
  );
  assert.equal(privateRepo.ok, false);
  assert.equal(privateRepo.httpStatus, 403);
  assert.equal(privateRepo.errorCode, 'REPO_PRIVATE');
  assert.match(privateRepo.errorMessage ?? '', /Private/i);

  const invalidJson = await fetchGitHubReleaseManifest(
    directUrl,
    async () =>
      new Response('<html>Not Found</html>', {
        status: 200,
        headers: { 'Content-Type': 'text/html' },
      })
  );
  assert.equal(invalidJson.ok, false);
  assert.equal(invalidJson.httpStatus, 200);
  assert.equal(invalidJson.errorCode, 'INVALID_MANIFEST');
  assert.ok(invalidJson.diagnostics?.some((d) => d.includes('Parse error')));

  const ok = await fetchGitHubReleaseManifest(
    'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases/latest',
    async (input) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify({
            assets: [
              {
                name: 'manifest.json',
                browser_download_url: directUrl,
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
  assert.equal(ok.httpStatus, 200);
  assert.equal(ok.manifest?.releaseTag, 'v0.1.0-runtime');
  assert.ok(ok.diagnostics?.some((d) => d.includes('mesa-turnip-adreno')));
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
