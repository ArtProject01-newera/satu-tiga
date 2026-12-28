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
      androidAbi: 'arm64-v8a',
      dependencies: [],
      verificationStatus: 'VERIFIED',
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
      androidAbi: 'arm64-v8a',
      dependencies: [],
      verificationStatus: 'VERIFIED',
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

test('fetchGitHubReleaseManifest dynamically skips drafts and releases without manifest.json', async () => {
  const v2ManifestUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-runtime/manifest.json';
  const v2Manifest = {
    ...SAMPLE_MANIFEST,
    releaseTag: 'v0.2.0-runtime',
    components: [
      {
        ...SAMPLE_MANIFEST.components[0],
        androidAbi: 'arm64-v8a',
        dependencies: ['libc++_shared.so'],
        verificationStatus: 'VERIFIED',
      },
      {
        ...SAMPLE_MANIFEST.components[1],
        id: 'box86-dynarec',
        name: 'Box86 Runtime',
        version: 'v0.3.8',
        architecture: 'armeabi-v7a',
        androidAbi: 'armeabi-v7a',
        fileName: 'box86-v0.3.8-android-armv7-bionic.tar.xz',
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-runtime/box86-v0.3.8-android-armv7-bionic.tar.xz',
        dependencies: [],
        verificationStatus: 'UNVERIFIED',
      },
    ],
  };

  const res = await fetchGitHubReleaseManifest(
    'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20',
    async (input) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify([
            {
              tag_name: 'v0.3.0-draft',
              draft: true,
              assets: [{ name: 'manifest.json', browser_download_url: 'https://github.com/x/y/draft.json' }],
            },
            {
              tag_name: 'v0.2.1-partial',
              draft: false,
              assets: [{ name: 'SHA256SUMS.txt', browser_download_url: 'https://github.com/x/y/sums.txt' }],
            },
            {
              tag_name: 'v0.2.0-runtime',
              draft: false,
              prerelease: true,
              assets: [{ name: 'manifest.json', browser_download_url: v2ManifestUrl }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify(v2Manifest), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
  );

  assert.equal(res.ok, true);
  assert.equal(res.validationStatus, 'VALID');
  assert.ok(res.lastCheckedAt);
  assert.equal(res.manifest?.releaseTag, 'v0.2.0-runtime');
  assert.equal(res.manifest?.sourceUrl, v2ManifestUrl);
  assert.equal(res.manifest?.components[0]?.androidAbi, 'arm64-v8a');
  assert.deepEqual(res.manifest?.components[0]?.dependencies, ['libc++_shared.so']);
  assert.equal(res.manifest?.components[1]?.androidAbi, 'armeabi-v7a');
  assert.equal(res.manifest?.components[1]?.verificationStatus, 'UNVERIFIED');

  const noManifest = await fetchGitHubReleaseManifest(
    'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20',
    async () =>
      new Response(
        JSON.stringify([
          { tag_name: 'v0.9.0-empty', draft: false, assets: [] },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
  );
  assert.equal(noManifest.ok, false);
  assert.equal(noManifest.errorCode, 'NOT_FOUND');
  assert.equal(noManifest.validationStatus, 'UNAVAILABLE');
});

test('ARMv7 manifest validation rejects ARM64 URLs, Box64, and wine-arm64, while accepting clean armeabi-v7a manifests', async () => {
  const arm64ManifestUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/runtime-arm64.json';
  const legacyManifestUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/manifest.json';
  const armv7ManifestUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-runtime/runtime-armv7.json';

  const blockedArm64Url = await fetchGitHubReleaseManifest(
    arm64ManifestUrl,
    async () => new Response(JSON.stringify(SAMPLE_MANIFEST), { status: 200 }),
    'armeabi-v7a'
  );
  assert.equal(blockedArm64Url.ok, false);

  const blockedLegacyUrl = await fetchGitHubReleaseManifest(
    legacyManifestUrl,
    async () => new Response(JSON.stringify(SAMPLE_MANIFEST), { status: 200 }),
    'armeabi-v7a'
  );
  assert.equal(blockedLegacyUrl.ok, false);

  const blockedArm64Components = parseAndValidateReleaseManifest(
    SAMPLE_MANIFEST,
    armv7ManifestUrl,
    'armeabi-v7a'
  );
  assert.equal(blockedArm64Components.ok, false);

  const cleanArmv7Manifest = {
    schemaVersion: 1,
    architecture: 'armeabi-v7a',
    repository: 'ArtProject01-newera/satu-tiga',
    releaseTag: 'v0.1.0-armv7',
    publishedAt: '2026-12-26T00:00:00Z',
    components: [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit Runtime',
        version: 'wine-9.22-arm32',
        architecture: 'armeabi-v7a',
        target: 'android-bionic-api29-arm32',
        license: 'LGPL-2.1-or-later',
        fileName: 'wine-9.22-android-armv7.tar.xz',
        fileSizeBytes: 64_000_000,
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-armv7/wine-9.22-android-armv7.tar.xz',
        sha256: VALID_SHA,
      },
      {
        id: 'box86-dynarec',
        name: 'Box86 Runtime',
        version: 'v0.3.8',
        architecture: 'armeabi-v7a',
        target: 'android-bionic-api29-arm32',
        license: 'MIT',
        fileName: 'box86-v0.3.8-android-armv7.tar.xz',
        fileSizeBytes: 5_200_000,
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0-armv7/box86-v0.3.8-android-armv7.tar.xz',
        sha256: VALID_SHA,
      },
    ],
  };

  const acceptedArmv7 = parseAndValidateReleaseManifest(
    cleanArmv7Manifest,
    armv7ManifestUrl,
    'armeabi-v7a'
  );
  assert.equal(acceptedArmv7.ok, true);
  assert.equal(acceptedArmv7.manifest?.components.length, 2);

  const rejectedArmv7OnArm64 = parseAndValidateReleaseManifest(
    cleanArmv7Manifest,
    armv7ManifestUrl,
    'arm64-v8a'
  );
  assert.equal(rejectedArmv7OnArm64.ok, false);
});

test('fetchGitHubReleaseManifest resolves ARMv7 runtime-armv7.json and falls back to manifest-armv7.json while skipping drafts and rejecting ARM64 assets', async () => {
  const apiUrl = 'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20';
  const armv7Url =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-armv7/runtime-armv7.json';
  const legacyArmv7Url =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.9-armv7/manifest-armv7.json';

  const cleanArmv7Manifest = {
    schemaVersion: 2,
    architecture: 'armeabi-v7a',
    repository: 'ArtProject01-newera/satu-tiga',
    releaseTag: 'v0.2.0-armv7',
    publishedAt: '2026-12-28T00:00:00Z',
    components: [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit Runtime',
        version: 'wine-9.22-arm32',
        architecture: 'armeabi-v7a',
        target: 'android-bionic-api29-arm32',
        license: 'LGPL-2.1-or-later',
        fileName: 'wine-9.22-android-armv7.tar.xz',
        fileSizeBytes: 64_000_000,
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-armv7/wine-9.22-android-armv7.tar.xz',
        sha256: VALID_SHA,
      },
      {
        id: 'box86-dynarec',
        name: 'Box86 Runtime',
        version: 'v0.3.8',
        architecture: 'armeabi-v7a',
        target: 'android-bionic-api29-arm32',
        license: 'MIT',
        fileName: 'box86-v0.3.8-android-armv7.tar.xz',
        fileSizeBytes: 5_200_000,
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-armv7/box86-v0.3.8-android-armv7.tar.xz',
        sha256: VALID_SHA,
      },
      {
        id: 'mesa-fallback-armv7',
        name: 'Mesa ARMv7 Fallback',
        version: '24.3.0',
        architecture: 'armeabi-v7a',
        target: 'android-bionic-api29-arm32',
        license: 'MIT',
        fileName: 'mesa-turnip-24.3.0-android-armv7.tar.xz',
        fileSizeBytes: 11_000_000,
        downloadUrl:
          'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-armv7/mesa-turnip-24.3.0-android-armv7.tar.xz',
        sha256: VALID_SHA,
      },
    ],
  };

  // Prefers non-draft runtime-armv7.json over draft release
  const preferredRes = await fetchGitHubReleaseManifest(
    apiUrl,
    async (input) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify([
            {
              tag_name: 'v0.3.0-draft',
              draft: true,
              assets: [{ name: 'runtime-armv7.json', browser_download_url: 'https://github.com/x/y/draft.json' }],
            },
            {
              tag_name: 'v0.2.1-arm64-only',
              draft: false,
              assets: [
                { name: 'runtime-arm64.json', browser_download_url: 'https://github.com/x/y/runtime-arm64.json' },
                { name: 'manifest.json', browser_download_url: 'https://github.com/x/y/manifest.json' },
              ],
            },
            {
              tag_name: 'v0.2.0-armv7',
              draft: false,
              assets: [{ name: 'runtime-armv7.json', browser_download_url: armv7Url }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify(cleanArmv7Manifest), { status: 200 });
    },
    'armeabi-v7a'
  );
  assert.equal(preferredRes.ok, true);
  assert.equal(preferredRes.manifest?.sourceUrl, armv7Url);
  assert.equal(preferredRes.manifest?.components.length, 3);

  // Falls back to manifest-armv7.json when runtime-armv7.json is absent
  const fallbackRes = await fetchGitHubReleaseManifest(
    apiUrl,
    async (input) => {
      const url = String(input);
      if (url.includes('api.github.com')) {
        return new Response(
          JSON.stringify([
            {
              tag_name: 'v0.1.9-armv7',
              draft: false,
              assets: [{ name: 'manifest-armv7.json', browser_download_url: legacyArmv7Url }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ...cleanArmv7Manifest, releaseTag: 'v0.1.9-armv7' }), {
        status: 200,
      });
    },
    'armeabi-v7a'
  );
  assert.equal(fallbackRes.ok, true);
  assert.equal(fallbackRes.manifest?.sourceUrl, legacyArmv7Url);

  // Rejects manifest-armv7.json on arm64-v8a
  const crossAbiArm64 = await fetchGitHubReleaseManifest(
    legacyArmv7Url,
    async () => new Response(JSON.stringify(cleanArmv7Manifest), { status: 200 }),
    'arm64-v8a'
  );
  assert.equal(crossAbiArm64.ok, false);

  // Reports scanned tags & assets on NOT_FOUND
  const missingArmv7 = await fetchGitHubReleaseManifest(
    apiUrl,
    async () =>
      new Response(
        JSON.stringify([
          { tag_name: 'v0.9.0-arm64', draft: false, assets: [{ name: 'runtime-arm64.json' }] },
          { tag_name: 'v0.9.1-draft', draft: true, assets: [{ name: 'runtime-armv7.json' }] },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      ),
    'armeabi-v7a'
  );
  assert.equal(missingArmv7.ok, false);
  assert.equal(missingArmv7.errorCode, 'NOT_FOUND');
  assert.match(missingArmv7.errorMessage ?? '', /v0\.9\.0-arm64/);
  assert.ok(missingArmv7.diagnostics?.some((d) => d.includes('v0.9.1-draft') && d.includes('draft')));

  // Distinguishes HTTP 403 GitHub API rate limiting from private repo access denial
  const rateLimited = await fetchGitHubReleaseManifest(
    apiUrl,
    async () =>
      new Response('API rate limit exceeded', {
        status: 403,
        headers: { 'x-ratelimit-remaining': '0' },
      }),
    'armeabi-v7a'
  );
  assert.equal(rateLimited.ok, false);
  assert.equal(rateLimited.httpStatus, 403);
  assert.match(rateLimited.errorMessage ?? '', /rate limit/i);
});


test('fetchGitHubReleaseManifest discovers non-draft prerelease and reports prerelease flag', async () => {
  const apiUrl = 'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20';
  const manifestUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1.0.0-runtime/manifest.json';
  const res = await fetchGitHubReleaseManifest(
    apiUrl,
    async (url) => {
      if (String(url) === apiUrl) {
        return new Response(
          JSON.stringify([
            {
              tag_name: 'v1.0.0-runtime',
              draft: false,
              prerelease: true,
              assets: [{ name: 'manifest.json', browser_download_url: manifestUrl }],
            },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ...SAMPLE_MANIFEST, releaseTag: 'v1.0.0-runtime' }), {
        status: 200,
      });
    },
    'arm64-v8a'
  );
  assert.equal(res.ok, true);
  assert.equal(res.manifest?.prerelease, true);
  assert.equal(res.manifest?.releaseTag, 'v1.0.0-runtime');
  assert.ok(res.diagnostics?.some((d) => d.includes('prerelease')));
});

test('downloadAndVerifyArchiveWeb retries transient 503, resumes via HTTP Range, aborts cleanly, and rejects corrupt SHA-256', async () => {
  const payload = new TextEncoder().encode('nexora-verified-runtime-payload');
  const hashBuf = await crypto.subtle.digest('SHA-256', payload);
  const sha256 = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  const comp = {
    id: 'wine-arm32',
    name: 'Wine 32-bit',
    version: '9.22',
    architecture: 'armeabi-v7a',
    androidAbi: 'armeabi-v7a',
    target: 'android-bionic-api29',
    license: 'LGPL-2.1',
    fileName: 'wine-arm32.tar.xz',
    fileSizeBytes: payload.byteLength,
    downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1.0.0-armv7/wine-arm32.tar.xz',
    sha256,
    dependencies: [],
    verificationStatus: 'VERIFIED' as const,
  };

  // 1. Auto-retry on transient HTTP 503
  let retryCalls = 0;
  const retryResult = await downloadAndVerifyArchiveWeb(
    comp,
    undefined,
    undefined,
    async () => {
      retryCalls += 1;
      if (retryCalls === 1) return new Response('busy', { status: 503 });
      return new Response(payload, {
        status: 200,
        headers: { 'content-length': String(payload.byteLength) },
      });
    },
    { maxRetries: 2, retryDelayMs: 0 }
  );
  assert.equal(retryResult.ok, true);
  assert.equal(retryCalls, 2);
  assert.equal(retryResult.retriesUsed, 1);

  // 2. HTTP Range resume after mid-stream disconnect
  let rangeHeaderSeen: string | null = null;
  let rangeCalls = 0;
  const firstHalf = payload.slice(0, 10);
  const secondHalf = payload.slice(10);
  const resumeResult = await downloadAndVerifyArchiveWeb(
    comp,
    undefined,
    undefined,
    async (_url, init) => {
      rangeCalls += 1;
      if (rangeCalls === 1) {
        let sentFirst = false;
        const stream = new ReadableStream<Uint8Array>({
          pull(controller) {
            if (!sentFirst) {
              sentFirst = true;
              controller.enqueue(firstHalf);
            } else {
              controller.error(new Error('connection reset'));
            }
          },
        });
        return new Response(stream, { status: 200, headers: { 'content-length': String(payload.byteLength) } });
      }
      rangeHeaderSeen = new Headers(init?.headers).get('Range');
      return new Response(secondHalf, {
        status: 206,
        headers: {
          'content-length': String(secondHalf.byteLength),
          'content-range': `bytes 10-${payload.byteLength - 1}/${payload.byteLength}`,
        },
      });
    },
    { maxRetries: 2, retryDelayMs: 0 }
  );
  assert.equal(resumeResult.ok, true);
  assert.equal(rangeHeaderSeen, 'bytes=10-');
  assert.equal(resumeResult.resumed, true);
  assert.equal(resumeResult.computedSha256, sha256);

  // 3. Cancel via AbortSignal does NOT retry
  const ac = new AbortController();
  ac.abort();
  let abortCalls = 0;
  const abortResult = await downloadAndVerifyArchiveWeb(
    comp,
    undefined,
    ac.signal,
    async () => {
      abortCalls += 1;
      return new Response(payload, { status: 200 });
    },
    { maxRetries: 2, retryDelayMs: 0 }
  );
  assert.equal(abortResult.ok, false);
  assert.equal(abortResult.errorCode, 'ABORTED');
  assert.equal(abortCalls, 0);

  // 4. Corrupt SHA-256 fails without retrying
  let corruptCalls = 0;
  const corruptResult = await downloadAndVerifyArchiveWeb(
    { ...comp, sha256: 'a'.repeat(63) + 'b' },
    undefined,
    undefined,
    async () => {
      corruptCalls += 1;
      return new Response(payload, { status: 200 });
    },
    { maxRetries: 2, retryDelayMs: 0 }
  );
  assert.equal(corruptResult.ok, false);
  assert.equal(corruptResult.errorCode, 'CHECKSUM_FAILED');
  assert.equal(corruptCalls, 1);
});

test('mapNativeStateToFirstLaunchStatus handles CANCELLED honestly', async () => {
  const { mapNativeStateToFirstLaunchStatus } = await import('./firstLaunchSetup.ts');
  assert.equal(mapNativeStateToFirstLaunchStatus('CANCELLED', 0), 'RUNTIME_MISSING');
  assert.equal(mapNativeStateToFirstLaunchStatus('CANCELLED', 2), 'INSTALLED');
});
