import assert from 'node:assert/strict';
import test from 'node:test';
import {
  NEXORA_DEBUG_ARTIFACT_NAMES,
  NEXORA_OTA_PROXY_LATEST_PATH,
  NEXORA_OTA_REPO,
  OTA_STORAGE_RESERVE_BYTES,
  checkForOtaUpdate,
  compareOtaVersions,
  isAllowedOtaDownloadUrl,
  isRemoteVersionNewer,
  mapInstallFailureStatus,
  parseDebugVersionManifest,
  sha256HexFromBytes,
  verifyOtaApkChecks,
} from './otaUpdateEngine.ts';

const VALID_SHA256 = 'a'.repeat(64);
const VALID_SIGNER = 'b'.repeat(64);
const OTHER_SIGNER = 'c'.repeat(64);

function makeDebugArtifactPayload(overrides: Record<string, unknown> = {}) {
  return {
    available: true,
    repository: NEXORA_OTA_REPO,
    workflowName: 'NEXORA Debug OTA Build',
    hasGithubToken: true,
    downloadAuthRequired: false,
    runId: 987654,
    runUrl: `https://github.com/${NEXORA_OTA_REPO}/actions/runs/987654`,
    selectedAbi: 'arm64-v8a',
    versionName: '0.2.1-debug',
    versionCode: 3,
    buildNumber: 42,
    commitSHA: 'deadbeef1234567890abcdef1234567890abcdef',
    buildDate: '2026-12-27T10:00:00Z',
    expiresAt: '2099-01-27T10:00:00Z',
    supportedABIs: ['arm64-v8a', 'armeabi-v7a'],
    artifactName: NEXORA_DEBUG_ARTIFACT_NAMES.arm64,
    artifactId: 12345,
    fileName: 'NEXORA-debug-arm64.apk',
    sizeBytes: 42_000_000,
    sha256: VALID_SHA256,
    signatureSha256: VALID_SIGNER,
    applicationId: 'com.nexora.desktop.debug',
    downloadUrl: '/api/ota/download/12345',
    changelog: ['Debug OTA dari GitHub Actions Artifacts', 'Tanpa GitHub Release'],
    artifacts: {
      'arm64-v8a': {
        artifactId: 12345,
        artifactName: NEXORA_DEBUG_ARTIFACT_NAMES.arm64,
        fileName: 'NEXORA-debug-arm64.apk',
        downloadUrl: '/api/ota/download/12345',
        sha256: VALID_SHA256,
        sizeBytes: 42_000_000,
      },
      'armeabi-v7a': {
        artifactId: 12346,
        artifactName: NEXORA_DEBUG_ARTIFACT_NAMES.armv7,
        fileName: 'NEXORA-debug-armv7.apk',
        downloadUrl: '/api/ota/download/12346',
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
      return new Response(JSON.stringify({ message: 'Debug Build belum tersedia' }), {
        status: 404,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    const status = hit.status ?? 200;
    const text = typeof hit.body === 'string' ? hit.body : JSON.stringify(hit.body);
    return new Response(text, {
      status,
      headers: { 'Content-Type': typeof hit.body === 'string' ? 'text/plain' : 'application/json' },
    });
  }) as typeof fetch;
}

test('Version comparison detects upgrade by versionCode, semver, and buildNumber', () => {
  assert.equal(
    isRemoteVersionNewer(
      { versionCode: 2, versionName: '0.2.0-desktop', buildNumber: 10 },
      { versionCode: 3, versionName: '0.2.1-debug', buildNumber: 11 }
    ),
    true
  );
  assert.equal(
    isRemoteVersionNewer(
      { versionCode: 2, versionName: '0.2.0-desktop', buildNumber: 10 },
      { versionCode: 2, versionName: '0.2.0-desktop', buildNumber: 12 }
    ),
    true
  );
  assert.equal(
    compareOtaVersions(
      { versionCode: 5, versionName: '1.0.5', buildNumber: 20 },
      { versionCode: 4, versionName: '1.0.4', buildNumber: 19 }
    ),
    'downgrade'
  );
});

test('checkForOtaUpdate fetches GitHub Actions Artifacts via backend proxy for both ABIs without GitHub Releases', async () => {
  const arm64Url = `${NEXORA_OTA_PROXY_LATEST_PATH}?abi=arm64-v8a`;
  const arm32Url = `${NEXORA_OTA_PROXY_LATEST_PATH}?abi=armeabi-v7a`;
  let requestedUrl = '';

  const arm64Res = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a', buildNumber: 1 },
    isOnline: () => true,
    fetchImpl: (async (input: RequestInfo | URL) => {
      requestedUrl = input.toString();
      return new Response(JSON.stringify(makeDebugArtifactPayload()), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch,
  });

  assert.equal(requestedUrl, arm64Url);
  assert.ok(!requestedUrl.includes('/releases/latest'));
  assert.equal(arm64Res.phase, 'update_available');
  assert.equal(arm64Res.update?.artifactName, 'NEXORA-debug-arm64');
  assert.equal(arm64Res.update?.buildNumber, 42);
  assert.equal(arm64Res.update?.downloadUrl, '/api/ota/download/12345');

  const arm32Res = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'armeabi-v7a', buildNumber: 1 },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [arm32Url]: { body: makeDebugArtifactPayload({ selectedAbi: 'armeabi-v7a' }) },
    }),
  });
  assert.equal(arm32Res.phase, 'update_available');
  assert.equal(arm32Res.update?.artifactName, 'NEXORA-debug-armv7');
  assert.equal(arm32Res.update?.downloadUrl, '/api/ota/download/12346');
});

test('Returns "Debug Build belum tersedia" when no artifact exists (never mentions GitHub Release)', async () => {
  const res = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({}),
  });
  assert.equal(res.phase, 'error');
  assert.equal(res.errorCode, 'NOT_FOUND');
  assert.equal(res.message, 'Debug Build belum tersedia');
  assert.ok(!/github release/i.test(res.message));
});

test('Returns AUTH_REQUIRED when proxy lacks GITHUB_TOKEN to read version.json', async () => {
  const url = `${NEXORA_OTA_PROXY_LATEST_PATH}?abi=arm64-v8a`;
  const res = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [url]: {
        body: {
          available: true,
          downloadAuthRequired: true,
          message: 'Artifact Debug Build ditemukan. Konfigurasikan GITHUB_TOKEN di server proxy.',
        },
      },
    }),
  });
  assert.equal(res.phase, 'error');
  assert.equal(res.errorCode, 'AUTH_REQUIRED');
});

test('Returns ARTIFACT_EXPIRED for expired GitHub Actions artifacts', async () => {
  const url = `${NEXORA_OTA_PROXY_LATEST_PATH}?abi=arm64-v8a`;
  const res = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({
      [url]: {
        body: makeDebugArtifactPayload({ expiresAt: '2020-01-01T00:00:00Z' }),
      },
    }),
  });
  assert.equal(res.phase, 'error');
  assert.equal(res.errorCode, 'ARTIFACT_EXPIRED');
});

test('parseDebugVersionManifest rejects commit SHA as versionName and blocks unsafe URLs', () => {
  assert.equal(
    parseDebugVersionManifest(makeDebugArtifactPayload({ versionName: 'deadbeef1234' })),
    null
  );
  assert.equal(parseDebugVersionManifest(makeDebugArtifactPayload({ versionCode: 0 })), null);
  assert.equal(parseDebugVersionManifest(makeDebugArtifactPayload({ buildNumber: 0 })), null);
  assert.equal(
    parseDebugVersionManifest(
      makeDebugArtifactPayload({ downloadUrl: 'https://evil.example.com/a.apk', artifacts: {} })
    ),
    null
  );
  assert.equal(isAllowedOtaDownloadUrl('/api/ota/download/12345'), true);
  assert.equal(isAllowedOtaDownloadUrl('/api/ota/download/../../etc/passwd'), false);
  assert.equal(isAllowedOtaDownloadUrl('http://github.com/a/b'), false);
  assert.equal(
    isAllowedOtaDownloadUrl('https://ota.nexora.example/api/ota/download/99', 'https://ota.nexora.example'),
    true
  );
});

test('Offline, rate limit, and network failures map cleanly', async () => {
  const offline = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => false,
  });
  assert.equal(offline.errorCode, 'OFFLINE');

  const url = `${NEXORA_OTA_PROXY_LATEST_PATH}?abi=arm64-v8a`;
  const limited = await checkForOtaUpdate({
    currentApp: { versionCode: 2, versionName: '0.2.0-desktop', primaryAbi: 'arm64-v8a' },
    isOnline: () => true,
    fetchImpl: makeMockFetch({ [url]: { status: 429, body: { message: 'rate limit' } } }),
  });
  assert.equal(limited.errorCode, 'RATE_LIMITED');
});

test('verifyOtaApkChecks enforces storage, size, SHA-256, applicationId, signing cert, and anti-downgrade', async () => {
  const actualDigest = await sha256HexFromBytes(new Uint8Array([0x50, 0x4b, 0x03, 0x04]));
  assert.equal(
    verifyOtaApkChecks({
      expectedSizeBytes: 1000,
      actualSizeBytes: 1000,
      expectedSha256: VALID_SHA256,
      actualSha256: actualDigest,
      expectedPackageName: 'com.nexora.desktop.debug',
      apkPackageName: 'com.nexora.desktop.debug',
      installedCertSha256: VALID_SIGNER,
      apkCertSha256: VALID_SIGNER,
      installedVersionCode: 2,
      apkVersionCode: 3,
      availableStorageBytes: 200_000_000,
      isValidApkArchive: true,
    }).errorCode,
    'SHA256_MISMATCH'
  );

  assert.equal(
    verifyOtaApkChecks({
      expectedSizeBytes: 1000,
      actualSizeBytes: 1000,
      expectedSha256: VALID_SHA256,
      actualSha256: VALID_SHA256,
      expectedPackageName: 'com.nexora.desktop.debug',
      apkPackageName: 'com.fake.debug',
      installedCertSha256: VALID_SIGNER,
      apkCertSha256: VALID_SIGNER,
      installedVersionCode: 2,
      apkVersionCode: 3,
      availableStorageBytes: 200_000_000,
      isValidApkArchive: true,
    }).errorCode,
    'PACKAGE_MISMATCH'
  );

  assert.equal(
    verifyOtaApkChecks({
      expectedSizeBytes: 1000,
      actualSizeBytes: 1000,
      expectedSha256: VALID_SHA256,
      actualSha256: VALID_SHA256,
      expectedPackageName: 'com.nexora.desktop.debug',
      apkPackageName: 'com.nexora.desktop.debug',
      installedCertSha256: VALID_SIGNER,
      apkCertSha256: OTHER_SIGNER,
      installedVersionCode: 2,
      apkVersionCode: 3,
      availableStorageBytes: 200_000_000,
      isValidApkArchive: true,
    }).errorCode,
    'SIGNATURE_MISMATCH'
  );

  assert.equal(
    verifyOtaApkChecks({
      expectedSizeBytes: 50_000_000,
      actualSizeBytes: 50_000_000,
      expectedSha256: VALID_SHA256,
      actualSha256: VALID_SHA256,
      expectedPackageName: 'com.nexora.desktop.debug',
      apkPackageName: 'com.nexora.desktop.debug',
      installedCertSha256: VALID_SIGNER,
      apkCertSha256: VALID_SIGNER,
      installedVersionCode: 2,
      apkVersionCode: 3,
      availableStorageBytes: 50_000_000 + OTA_STORAGE_RESERVE_BYTES - 1,
      isValidApkArchive: true,
    }).errorCode,
    'INSUFFICIENT_STORAGE'
  );

  assert.equal(
    verifyOtaApkChecks({
      expectedSizeBytes: 42_000_000,
      actualSizeBytes: 42_000_000,
      expectedSha256: VALID_SHA256,
      actualSha256: VALID_SHA256,
      expectedPackageName: 'com.nexora.desktop.debug',
      apkPackageName: 'com.nexora.desktop.debug',
      installedCertSha256: VALID_SIGNER,
      apkCertSha256: VALID_SIGNER,
      expectedCertSha256: VALID_SIGNER,
      installedVersionCode: 2,
      apkVersionCode: 3,
      availableStorageBytes: 250_000_000,
      isValidApkArchive: true,
    }).ok,
    true
  );

  const cancelEvt = mapInstallFailureStatus(3);
  assert.equal(cancelEvt.phase, 'install_cancelled');
  assert.match(cancelEvt.message || '', /aman/i);
});
