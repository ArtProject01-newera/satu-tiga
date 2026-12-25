import assert from 'node:assert/strict';
import test from 'node:test';
import {
  detectBinaryFormat,
  downloadVerifiedBinaryArtifact,
  fetchLatestExportArtifacts,
  findReleaseAssetForFormat,
  formatExportSize,
  sanitizeDownloadFileName,
  type GitHubReleaseRaw,
} from './launcherExport.ts';

test('detectBinaryFormat identifies Windows PE MZ executables and Android APK/ZIP headers honestly', () => {
  assert.equal(detectBinaryFormat(new Uint8Array([0x4d, 0x5a, 0x90, 0x00])), 'exe');
  assert.equal(detectBinaryFormat(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14])), 'apk_or_zip');
  assert.equal(detectBinaryFormat(new Uint8Array([0x3c, 0x68, 0x74, 0x6d])), 'unknown');
  assert.equal(detectBinaryFormat(new Uint8Array([])), 'unknown');
});

test('findReleaseAssetForFormat selects valid APK and Windows EXE assets while ignoring drafts, blockmaps, and insecure URLs', () => {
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
          name: 'NEXORA-Setup-0.1.0-x64.exe.blockmap',
          size: 5000,
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-Setup-0.1.0-x64.exe.blockmap',
        },
        {
          name: 'NEXORA-Portable-0.1.0-x64.exe',
          size: 85_000_000,
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-Portable-0.1.0-x64.exe',
        },
        {
          name: 'NEXORA-Setup-0.1.0-x64.exe',
          size: 82_000_000,
          digest: 'sha256:2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-Setup-0.1.0-x64.exe',
        },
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
          browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-release.apk',
        },
      ],
    },
  ];

  const apk = findReleaseAssetForFormat(releases, 'apk');
  assert.ok(apk);
  assert.equal(apk.fileName, 'NEXORA-release.apk');
  assert.equal(apk.sizeBytes, 16_200_000);

  const exe = findReleaseAssetForFormat(releases, 'exe');
  assert.ok(exe);
  assert.equal(exe.fileName, 'NEXORA-Setup-0.1.0-x64.exe');
  assert.equal(exe.sha256, '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824');
});

test('downloadVerifiedBinaryArtifact rejects APK/ZIP bytes disguised as .exe and rejects empty responses', async () => {
  const fakeExeAsset = {
    format: 'exe' as const,
    fileName: 'NEXORA-Setup-0.1.0-x64.exe',
    sizeBytes: 4,
    downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v0.1.0/NEXORA-Setup-0.1.0-x64.exe',
    releaseTag: 'v0.1.0',
    publishedAt: null,
    sha256: null,
    contentType: null,
  };

  const disguisedResult = await downloadVerifiedBinaryArtifact(
    fakeExeAsset,
    undefined,
    async () => new Response(new Uint8Array([0x50, 0x4b, 0x03, 0x04]), { status: 200 })
  );
  assert.equal(disguisedResult.ok, false);
  assert.match(disguisedResult.error ?? '', /MZ/);

  const emptyResult = await downloadVerifiedBinaryArtifact(
    fakeExeAsset,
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
  assert.equal(notFound.exeAsset, null);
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
  assert.equal(sanitizeDownloadFileName('../../evil name?.exe', 'fallback.exe'), 'evil_name_.exe');
  assert.equal(sanitizeDownloadFileName('', 'fallback.apk'), 'fallback.apk');
});
