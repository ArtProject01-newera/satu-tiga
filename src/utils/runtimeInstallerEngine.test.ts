import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  EMPTY_OFFICIAL_MANIFEST,
  inspectArchiveSafety,
  isArchivePathSafe,
  validateOfficialRuntimeUrl,
  validateRuntimeManifest,
} from './runtimeInstallerEngine';

test('validateOfficialRuntimeUrl rejects placeholder, local, and insecure HTTP URLs', () => {
  assert.equal(validateOfficialRuntimeUrl('').valid, false);
  assert.equal(validateOfficialRuntimeUrl('http://example.org/file.zip').valid, false);
  assert.equal(validateOfficialRuntimeUrl('https://example.invalid/wine.tar.xz').valid, false);
  assert.equal(validateOfficialRuntimeUrl('https://localhost:8443/runtime.zip').valid, false);
  assert.equal(
    validateOfficialRuntimeUrl('https://github.com/org/repo/releases/download/v1/pkg.zip').valid,
    true
  );
});

test('validateRuntimeManifest rejects empty manifest and unvalidated Box64', () => {
  const emptyRes = validateRuntimeManifest(EMPTY_OFFICIAL_MANIFEST);
  assert.equal(emptyRes.valid, false);
  assert.ok(emptyRes.errors.length > 0);

  const badBox64 = validateRuntimeManifest({
    schemaVersion: 1,
    manifestId: 'test',
    publishedAt: null,
    trustedSourceNote: 'test',
    components: [
      {
        componentId: 'box64-android',
        componentName: 'Box64',
        version: '0.0.0',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/box64.zip',
        fileSizeBytes: 1024,
        sha256Checksum: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
        license: 'MIT',
        dependencies: [],
        minAndroidApi: 29,
        compatibilityRequirements: [],
        involvesBox64: true,
        box64Validated: false,
      },
    ],
  });
  assert.equal(badBox64.valid, false);
  assert.ok(badBox64.errors.some((e) => e.includes('Box64')));
});

test('validateRuntimeManifest performs topological sort and rejects missing deps and cycles', () => {
  const validHash = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
  const ok = validateRuntimeManifest({
    schemaVersion: 1,
    manifestId: 'dag-test',
    publishedAt: null,
    trustedSourceNote: 'test',
    components: [
      {
        componentId: 'wine-prefix',
        componentName: 'Prefix Init',
        version: '1.0',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/prefix.zip',
        fileSizeBytes: 100,
        sha256Checksum: validHash,
        license: 'Apache-2.0',
        dependencies: ['wine-core'],
        minAndroidApi: 29,
        compatibilityRequirements: [],
      },
      {
        componentId: 'wine-core',
        componentName: 'Wine Core',
        version: '1.0',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/wine.zip',
        fileSizeBytes: 200,
        sha256Checksum: validHash,
        license: 'LGPL-2.1',
        dependencies: [],
        minAndroidApi: 29,
        compatibilityRequirements: [],
      },
    ],
  });
  assert.equal(ok.valid, true);
  assert.deepEqual(
    ok.orderedComponents.map((c) => c.componentId),
    ['wine-core', 'wine-prefix']
  );

  const cycle = validateRuntimeManifest({
    schemaVersion: 1,
    manifestId: 'cycle-test',
    publishedAt: null,
    trustedSourceNote: 'test',
    components: [
      {
        componentId: 'a',
        componentName: 'A',
        version: '1.0',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/a.zip',
        fileSizeBytes: 100,
        sha256Checksum: validHash,
        license: 'MIT',
        dependencies: ['b'],
        minAndroidApi: 29,
        compatibilityRequirements: [],
      },
      {
        componentId: 'b',
        componentName: 'B',
        version: '1.0',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/b.zip',
        fileSizeBytes: 100,
        sha256Checksum: validHash,
        license: 'MIT',
        dependencies: ['a'],
        minAndroidApi: 29,
        compatibilityRequirements: [],
      },
    ],
  });
  assert.equal(cycle.valid, false);
  assert.ok(cycle.errors.some((e) => e.includes('melingkar')));
});

test('isArchivePathSafe and inspectArchiveSafety detect path traversal entries', async () => {
  assert.equal(isArchivePathSafe('bin/wine64'), true);
  assert.equal(isArchivePathSafe('../etc/passwd'), false);
  assert.equal(isArchivePathSafe('/system/bin/sh'), false);
  assert.equal(isArchivePathSafe('foo\\..\\bar'), false);
  assert.equal(isArchivePathSafe('C:\\Windows\\System32'), false);

  const zip = new JSZip();
  zip.file('safe/readme.txt', 'ok');
  zip.file('aa/escape.sh', 'bad');
  const buf = await zip.generateAsync({ type: 'uint8array' });
  // Mutate raw entry filename in ZIP headers to simulate a real Zip Slip archive ('aa/' -> '../')
  const raw = new Uint8Array(buf);
  const needle = [0x61, 0x61, 0x2f, 0x65, 0x73, 0x63]; // 'aa/esc'
  for (let i = 0; i <= raw.length - needle.length; i++) {
    if (needle.every((b, j) => raw[i + j] === b)) {
      raw[i] = 0x2e; // '.'
      raw[i + 1] = 0x2e; // '.'
    }
  }
  const result = await inspectArchiveSafety(raw);
  assert.equal(result.isValidZip, true);
  assert.equal(result.entryCount, 2);
  assert.deepEqual(result.unsafeEntries, ['../escape.sh']);
});

test('validateRuntimeManifest rejects repeating placeholder SHA-256 and cross-ABI components', () => {
  const repeatedSha = validateRuntimeManifest({
    schemaVersion: 1,
    manifestId: 'bad-sha',
    publishedAt: null,
    trustedSourceNote: 'test',
    components: [
      {
        componentId: 'wine-arm64',
        componentName: 'Wine',
        version: '9.22',
        architecture: 'arm64-v8a',
        officialDownloadUrl: 'https://releases.nexora.dev/wine.tar.xz',
        fileSizeBytes: 1024,
        sha256Checksum: 'a'.repeat(64),
        license: 'LGPL-2.1',
        dependencies: [],
        minAndroidApi: 29,
        compatibilityRequirements: [],
      },
    ],
  });
  assert.equal(repeatedSha.valid, false);
  assert.ok(repeatedSha.errors.some((e) => e.includes('placeholder')));

  const crossAbi = validateRuntimeManifest(
    {
      schemaVersion: 1,
      manifestId: 'cross-abi',
      publishedAt: null,
      trustedSourceNote: 'test',
      components: [
        {
          componentId: 'box86-dynarec',
          componentName: 'Box86',
          version: '0.3.8',
          architecture: 'armeabi-v7a',
          officialDownloadUrl: 'https://releases.nexora.dev/box86.tar.xz',
          fileSizeBytes: 1024,
          sha256Checksum: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
          license: 'MIT',
          dependencies: [],
          minAndroidApi: 29,
          compatibilityRequirements: [],
        },
      ],
    },
    'arm64-v8a'
  );
  assert.equal(crossAbi.valid, false);
  assert.ok(crossAbi.errors.some((e) => e.includes('arm64-v8a')));
});
