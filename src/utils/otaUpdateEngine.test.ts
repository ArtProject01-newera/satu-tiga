import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEXORA_ALL_RELEASES_API_URL,
  NEXORA_LATEST_RELEASE_API_URL,
  NEXORA_OTA_REPO,
  OTA_STORAGE_RESERVE_BYTES,
  checkForOtaUpdate,
  isAllowedOtaDownloadUrl,
  isRemoteVersionNewer,
  mapInstallFailureStatus,
  parseUpdateMetadata,
  sha256HexFromBytes,
  verifyOtaApkChecks,
} from './otaUpdateEngine.ts';

const VALID_SHA256 = 'a'.repeat(64);
const VALID_SIGNER = 'b'.repeat(64);
const OTHER_SIGNER = 'c'.repeat(64);
const VALID_ARM64_URL = `https://github.com/${NEXORA_OTA_REPO}/releases/download/v1.0.1/NEXORA-ARM64.apk`;
const VALID_ARM32_URL = `https://github.com/${NEXORA_OTA_REPO}/releases/download/v1.0.1/NEXORA-ARMv7-32bit.apk`;
const VALID_UPDATE_JSON_URL = `https://github.com/${NEXORA_OTA_REPO}/releases/download/v1.0.1/update.json`;

function makeUpdateJson(overrides: Record<string, unknown> = {}) {
  return {
    versionName: '1.0.1',
    versionCode: 5,
    downloadUrl: VALID_ARM64_URL,
    changelog: [
      'Perbaikan Browser Desktop',
      'Perbaikan File Manager',
      'Optimasi Runtime',
      'Perbaikan bug',
    ],
    mandatory: false,
    minSupportedVersion: 1,
    sha256: VALID_SHA256,
    sizeBytes: 42_000_000,
    signatureSha256: VALID_SIGNER,
    channel: 'stable',
    assets: {
      'arm64-v8a': {
        fileName: 'NEXORA-ARM64.apk',
        downloadUrl: VALID_ARM64_URL,
        sha256: VALID_SHA256,
        sizeBytes: 42_000_000,
      },
      'armeabi-v7a': {
        fileName: 'NEXORA-ARMv7-32bit.apk',
        downloadUrl: VALID_ARM32_URL,
        sha256: 'd'.repeat(64),
        sizeBytes: 38_000_000,
      },
    },
    ...overrides,
  };
}

function makeMockFetch(handlers: Record<string, { status?: number; body: unknown }>): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = typeof input === 'string' ? input : input.toString();
    const hit = handlers[url];
    if (!hit) {
      return new Response('Not Found', { status: 404 });
    }
    const status = hit.status ?? 200;
    const text = typeof hit.body === 'string' ? hit.body : JSON.stringify(hit.body);
    return new Response(text, {
      status,
      headers: { 'Content-Type': typeof hit.body === 'string' ? 'text/plain' : 'application/json' },
    });
  }) as typeof fetch;
}

test('Scenario 1: Old version installed triggers version comparison upgrade detection', () => {
  assert.equal(
    isRemoteVersionNewer(
      { versionCode: 1, versionName: '0.1.0' },
      { versionCode: 2, versionName: '0.2.0-desktop' }
    ),
    true
  );
  assert.equal(
    isRemoteVersionNewer(
      { versionCode: 2, versionName: '1.0.0' },
      { versionCode: 2, versionName: '1.0.1' }
    ),
    true
  );
  assert.equal(
    isRemoteVersionNewer(
      { versionCode: 5, versionName: '1.0.5' },
      { versionCode: 4, versionName: '1.0.4' }
    ),
    false
  );
});

test('Scenario 2: Update available on Stable and Beta channels from GitHub Releases update.json', async () => {
  const stableMeta = makeUpdateJson();
  const betaMeta = makeUpdateJson({
    versionName: '1.1.0-beta.1',
    versionCode: 6,
    channel: 'beta',
  });

  const stableResult = await checkForOtaUpdate({
    channel: 'stable',
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [NEXORA_LATEST_RELEASE_API_URL]: {
        body: {
          tag_name: 'v1.0.1',
          html_url: `https://github.com/${NEXORA_OTA_REPO}/releases/tag/v1.0.1`,
          assets: [
            { name: 'update.json', size: 800, browser_download_url: VALID_UPDATE_JSON_URL },
            { name: 'NEXORA-ARM64.apk', size: 42_000_000, browser_download_url: VALID_ARM64_URL },
          ],
        },
      },
      [VALID_UPDATE_JSON_URL]: { body: stableMeta },
    }),
  });
  assert.equal(stableResult.phase, 'update_available');
  assert.equal(stableResult.update?.versionName, '1.0.1');
  assert.equal(stableResult.update?.downloadUrl, VALID_ARM64_URL);

  const betaJsonUrl = `https://github.com/${NEXORA_OTA_REPO}/releases/download/v1.1.0-beta.1/update.json`;
  const betaResult = await checkForOtaUpdate({
    channel: 'beta',
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'armeabi-v7a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [NEXORA_ALL_RELEASES_API_URL]: {
        body: [
          {
            tag_name: 'v1.1.0-beta.1',
            prerelease: true,
            draft: false,
            assets: [{ name: 'update.json', size: 800, browser_download_url: betaJsonUrl }],
          },
        ],
      },
      [betaJsonUrl]: { body: betaMeta },
    }),
  });
  assert.equal(betaResult.phase, 'update_available');
  assert.equal(betaResult.update?.versionName, '1.1.0-beta.1');
  assert.equal(betaResult.update?.selectedAbi, 'armeabi-v7a');
  assert.equal(betaResult.update?.downloadUrl, VALID_ARM32_URL);
});

test('Scenario 3: No update available when installed version matches or exceeds latest', async () => {
  const result = await checkForOtaUpdate({
    channel: 'stable',
    currentApp: { versionCode: 5, versionName: '1.0.1', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [NEXORA_LATEST_RELEASE_API_URL]: {
        body: {
          tag_name: 'v1.0.1',
          assets: [{ name: 'update.json', size: 800, browser_download_url: VALID_UPDATE_JSON_URL }],
        },
      },
      [VALID_UPDATE_JSON_URL]: { body: makeUpdateJson() },
    }),
  });
  assert.equal(result.phase, 'up_to_date');
  assert.equal(result.errorCode, undefined);
});

test('Scenario 4: Internet disconnected returns OFFLINE error cleanly', async () => {
  let called = false;
  const result = await checkForOtaUpdate({
    channel: 'stable',
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => false,
    fetchImpl: (async () => {
      called = true;
      return new Response('', { status: 500 });
    }) as typeof fetch,
  });
  assert.equal(result.phase, 'error');
  assert.equal(result.errorCode, 'OFFLINE');
  assert.equal(called, false);
});

test('Scenario 5: Download/network failure surfaces NETWORK_ERROR and rejects untrusted URLs', async () => {
  const result = await checkForOtaUpdate({
    channel: 'stable',
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: (async () => {
      throw new Error('Connection reset by peer');
    }) as typeof fetch,
  });
  assert.equal(result.phase, 'error');
  assert.equal(result.errorCode, 'NETWORK_ERROR');

  assert.equal(isAllowedOtaDownloadUrl(VALID_ARM64_URL), true);
  assert.equal(isAllowedOtaDownloadUrl('http://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/a.apk'), false);
  assert.equal(isAllowedOtaDownloadUrl('https://evil.example.com/NEXORA-ARM64.apk'), false);
  assert.equal(parseUpdateMetadata(makeUpdateJson({ downloadUrl: 'https://evil.example.com/a.apk', assets: {} })), null);
});

test('Scenario 6: SHA-256 mismatch is rejected before install', async () => {
  const actualDigest = await sha256HexFromBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
  const res = verifyOtaApkChecks({
    expectedSizeBytes: 1000,
    actualSizeBytes: 1000,
    expectedSha256: VALID_SHA256,
    actualSha256: actualDigest,
    expectedPackageName: 'com.nexora.desktop',
    apkPackageName: 'com.nexora.desktop',
    installedCertSha256: VALID_SIGNER,
    apkCertSha256: VALID_SIGNER,
    installedVersionCode: 2,
    apkVersionCode: 5,
    availableStorageBytes: 200_000_000,
    isValidApkArchive: true,
  });
  assert.equal(res.ok, false);
  assert.equal(res.errorCode, 'SHA256_MISMATCH');
});

test('Scenario 7: Different signing certificate or packageName is rejected before install', () => {
  const badSigner = verifyOtaApkChecks({
    expectedSizeBytes: 1000,
    actualSizeBytes: 1000,
    expectedSha256: VALID_SHA256,
    actualSha256: VALID_SHA256,
    expectedPackageName: 'com.nexora.desktop',
    apkPackageName: 'com.nexora.desktop',
    installedCertSha256: VALID_SIGNER,
    apkCertSha256: OTHER_SIGNER,
    installedVersionCode: 2,
    apkVersionCode: 5,
    availableStorageBytes: 200_000_000,
    isValidApkArchive: true,
  });
  assert.equal(badSigner.ok, false);
  assert.equal(badSigner.errorCode, 'SIGNATURE_MISMATCH');

  const badPkg = verifyOtaApkChecks({
    expectedSizeBytes: 1000,
    actualSizeBytes: 1000,
    expectedSha256: VALID_SHA256,
    actualSha256: VALID_SHA256,
    expectedPackageName: 'com.nexora.desktop',
    apkPackageName: 'com.fake.nexora',
    installedCertSha256: VALID_SIGNER,
    apkCertSha256: VALID_SIGNER,
    installedVersionCode: 2,
    apkVersionCode: 5,
    availableStorageBytes: 200_000_000,
    isValidApkArchive: true,
  });
  assert.equal(badPkg.ok, false);
  assert.equal(badPkg.errorCode, 'PACKAGE_MISMATCH');
});

test('Scenario 8: Insufficient storage blocks update before installation', () => {
  const res = verifyOtaApkChecks({
    expectedSizeBytes: 50_000_000,
    actualSizeBytes: 50_000_000,
    expectedSha256: VALID_SHA256,
    actualSha256: VALID_SHA256,
    expectedPackageName: 'com.nexora.desktop',
    apkPackageName: 'com.nexora.desktop',
    installedCertSha256: VALID_SIGNER,
    apkCertSha256: VALID_SIGNER,
    installedVersionCode: 2,
    apkVersionCode: 5,
    availableStorageBytes: 50_000_000 + OTA_STORAGE_RESERVE_BYTES - 1,
    isValidApkArchive: true,
  });
  assert.equal(res.ok, false);
  assert.equal(res.errorCode, 'INSUFFICIENT_STORAGE');
});

test('Scenario 9: Install cancelled by user maps cleanly without data loss', () => {
  const evt = mapInstallFailureStatus(3); // PackageInstaller.STATUS_FAILURE_ABORTED
  assert.equal(evt.phase, 'install_cancelled');
  assert.equal(evt.errorCode, 'INSTALL_CANCELLED');
  assert.match(evt.message || '', /aman/i);
});

test('Scenario 10: Valid signed upgrade passes all verification checks (data preserved via same package & signer)', () => {
  const res = verifyOtaApkChecks({
    expectedSizeBytes: 42_000_000,
    actualSizeBytes: 42_000_000,
    expectedSha256: VALID_SHA256,
    actualSha256: VALID_SHA256,
    expectedPackageName: 'com.nexora.desktop',
    apkPackageName: 'com.nexora.desktop',
    installedCertSha256: VALID_SIGNER,
    apkCertSha256: VALID_SIGNER,
    expectedCertSha256: VALID_SIGNER,
    installedVersionCode: 2,
    apkVersionCode: 5,
    availableStorageBytes: 250_000_000,
    isValidApkArchive: true,
  });
  assert.equal(res.ok, true);
  assert.equal(res.errorCode, undefined);
});
