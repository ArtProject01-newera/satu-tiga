import assert from 'node:assert/strict';
import test from 'node:test';
import {
  classifyApkAssetAbi,
  detectBinaryFormat,
  downloadAndVerifyApkAsset,
  downloadVerifiedBinaryArtifact,
  fetchLatestExportArtifacts,
  findReleaseAssetForFormat,
  findReleaseAssetsByAbi,
  formatExportSize,
  sanitizeDownloadFileName,
  type GitHubReleaseRaw,
} from './launcherExport.ts';

test('detectBinaryFormat identifies valid Android APK/ZIP headers honestly', () => {
  assert.equal(detectBinaryFormat(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])), 'apk_or_zip');
  assert.equal(detectBinaryFormat(new Uint8Array([0x3c, 0x68, 0x74, 0x6d])), 'unknown');
  assert.equal(detectBinaryFormat(new Uint8Array([])), 'unknown');
});

test('findReleaseAssetForFormat selects valid Android APK assets while ignoring drafts and insecure URLs', () => {
  const releases: GitHubReleaseRaw[] = [
    {
      tag_name: 'v9.9.9-draft',
      draft: true,
      assets: [
        {
          name: 'NEXORA-release.apk',
          size: 1000,
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v9.9.9-draft/NEXORA-release.apk',
        },
      ],
    },
    {
      tag_name: 'v0.1.0',
      published_at: '2026-12-25T10:00:00Z',
      assets: [
        {
          name: 'insecure.apk',
          size: 12_000_000,
          browser_download_url: 'http://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/insecure.apk',
        },
        {
          name: 'NEXORA-debug.apk',
          size: 18_500_000,
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-debug.apk',
        },
        {
          name: 'NEXORA-release.apk',
          size: 16_200_000,
          digest: 'sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-release.apk',
        },
      ],
    },
  ];

  const apk = findReleaseAssetForFormat(releases, 'apk');
  assert.ok(apk);
  assert.equal(apk.fileName, 'NEXORA-release.apk');
  assert.equal(apk.sizeBytes, 16_200_000);
  assert.equal(apk.sha256, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
});

test('downloadVerifiedBinaryArtifact rejects invalid APK payloads and empty responses', async () => {
  const apkAsset = {
    format: 'apk' as const,
    fileName: 'NEXORA-debug.apk',
    sizeBytes: 4,
    downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-debug.apk',
    releaseTag: 'v0.1.0',
    publishedAt: null,
    sha256: null,
    contentType: null,
  };

  const invalidResult = await downloadVerifiedBinaryArtifact(
    apkAsset,
    undefined,
    async () => new Response(new Uint8Array([0x3c, 0x68, 0x74, 0x6d]), { status: 200 })
  );
  assert.equal(invalidResult.ok, false);
  assert.match(invalidResult.error ?? '', /PK/);

  const emptyResult = await downloadVerifiedBinaryArtifact(
    apkAsset,
    undefined,
    async () => new Response(new Uint8Array([]), { status: 200 })
  );
  assert.equal(emptyResult.ok, false);
  assert.match(emptyResult.error ?? '', /kosong/i);
});

test('fetchLatestExportArtifacts reports honest status on 404 and private repo', async () => {
  const notFound = await fetchLatestExportArtifacts(
    'ArtProject01-newera/satu-tiga',
    async () => new Response(null, { status: 404 })
  );
  assert.equal(notFound.apkAsset, null);
  assert.equal(notFound.errorCode, 'NOT_FOUND');

  const priv = await fetchLatestExportArtifacts(
    'ArtProject01-newera/satu-tiga',
    async () => new Response(null, { status: 403 })
  );
  assert.equal(priv.ok, false);
  assert.equal(priv.errorCode, 'REPO_PRIVATE');
});

test('formatExportSize and sanitizeDownloadFileName handle edge cases cleanly', () => {
  assert.equal(formatExportSize(0), '0 B');
  assert.equal(formatExportSize(2048), '2.0 KB');
  assert.equal(formatExportSize(1024 * 1024 * 5), '5.00 MB');
  assert.equal(sanitizeDownloadFileName('../../evil name?.apk', 'fallback.apk'), 'evil_name_.apk');
  assert.equal(sanitizeDownloadFileName('', 'fallback.apk'), 'fallback.apk');
});

test('findReleaseAssetsByAbi separates ARM64 and ARMv7 debug APKs and blocks untrusted hosts', () => {
  assert.equal(classifyApkAssetAbi('NEXORA-ARM64-debug.apk'), 'arm64-v8a');
  assert.equal(classifyApkAssetAbi('NEXORA-ARMv7-32bit-debug.apk'), 'armeabi-v7a');
  assert.equal(classifyApkAssetAbi('NEXORA-universal.apk'), null);

  const releases: GitHubReleaseRaw[] = [
    {
      tag_name: 'v0.2.0-debug',
      assets: [
        {
          name: 'NEXORA-ARM64-debug.apk',
          size: 24_000_000,
          browser_download_url:
            'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-debug/NEXORA-ARM64-debug.apk',
        },
        {
          name: 'NEXORA-ARMv7-32bit-debug.apk',
          size: 22_000_000,
          browser_download_url:
            'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.2.0-debug/NEXORA-ARMv7-32bit-debug.apk',
        },
        {
          name: 'NEXORA-ARM64-release.apk',
          size: 19_000_000,
          browser_download_url: 'https://untrusted.example.com/NEXORA-ARM64-release.apk',
        },
      ],
    },
  ];

  const map = findReleaseAssetsByAbi(releases, 'debug');
  assert.equal(map.arm64?.fileName, 'NEXORA-ARM64-debug.apk');
  assert.equal(map.arm64?.abi, 'arm64-v8a');
  assert.equal(map.armv7?.fileName, 'NEXORA-ARMv7-32bit-debug.apk');
  assert.equal(map.armv7?.abi, 'armeabi-v7a');
});

test('downloadAndVerifyApkAsset blocks untrusted hosts and SHA-256 mismatches', async () => {
  const untrusted = await downloadAndVerifyApkAsset({
    format: 'apk',
    fileName: 'NEXORA-ARM64-debug.apk',
    sizeBytes: 100,
    downloadUrl: 'https://evil.example.com/NEXORA-ARM64-debug.apk',
    releaseTag: 'v1',
    publishedAt: null,
    sha256: null,
    contentType: null,
    abi: 'arm64-v8a',
  });
  assert.equal(untrusted.ok, false);
  assert.match(untrusted.error ?? '', /HTTPS/i);

  const mismatch = await downloadAndVerifyApkAsset(
    {
      format: 'apk',
      fileName: 'NEXORA-ARM64-debug.apk',
      sizeBytes: 5,
      downloadUrl:
        'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/NEXORA-ARM64-debug.apk',
      releaseTag: 'v1',
      publishedAt: null,
      sha256: '0'.repeat(64),
      contentType: null,
      abi: 'arm64-v8a',
    },
    undefined,
    async () => new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14]), { status: 200 })
  );
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.sha256Status, 'MISMATCH');
  assert.ok(mismatch.computedSha256);
});

