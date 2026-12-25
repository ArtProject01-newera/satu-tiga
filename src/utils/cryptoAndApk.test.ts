import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareSha256,
  computeSha256Hex,
  detectZipMagic,
  evaluateRuntimePolicy,
  isValidSha256Hex,
} from './cryptoAndApk';

test('SHA-256 normalization, validation, and computation match known vector', async () => {
  const helloBytes = new TextEncoder().encode('hello');
  const digest = await computeSha256Hex(helloBytes);
  const expected = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
  assert.equal(digest, expected);
  assert.equal(isValidSha256Hex(expected), true);
  assert.equal(isValidSha256Hex('abc123'), false);

  const cmp = compareSha256(digest, `SHA256: ${expected.toUpperCase()}`);
  assert.equal(cmp.validFormat, true);
  assert.equal(cmp.matches, true);

  const mismatch = compareSha256(digest, '0'.repeat(64));
  assert.equal(mismatch.validFormat, true);
  assert.equal(mismatch.matches, false);
});

test('detectZipMagic correctly distinguishes APK/ZIP headers from non-archives', () => {
  const validZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]);
  assert.deepEqual(detectZipMagic(validZip), {
    isZip: true,
    magicHex: '50 4B 03 04',
  });

  const invalid = new Uint8Array([0x4d, 0x5a, 0x90, 0x00]); // PE EXE header
  assert.deepEqual(detectZipMagic(invalid), {
    isZip: false,
    magicHex: '4D 5A 90 00',
  });
});

test('evaluateRuntimePolicy blocks unverified, non-ARM64, and unvalidated Box64 adapters', () => {
  const blocked = evaluateRuntimePolicy({
    officialSourceVerified: false,
    checksumMatched: false,
    licenseAccepted: false,
    userConsentGranted: false,
    abiIsArm64V8a: false,
    isBox64Adapter: true,
    box64CompatibilityValidated: false,
  });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.blockingReasons.length, 6);

  const box64Unvalidated = evaluateRuntimePolicy({
    officialSourceVerified: true,
    checksumMatched: true,
    licenseAccepted: true,
    userConsentGranted: true,
    abiIsArm64V8a: true,
    isBox64Adapter: true,
    box64CompatibilityValidated: false,
  });
  assert.equal(box64Unvalidated.allowed, false);
  assert.equal(box64Unvalidated.blockingReasons.length, 1);

  const allowed = evaluateRuntimePolicy({
    officialSourceVerified: true,
    checksumMatched: true,
    licenseAccepted: true,
    userConsentGranted: true,
    abiIsArm64V8a: true,
    isBox64Adapter: false,
    box64CompatibilityValidated: false,
  });
  assert.equal(allowed.allowed, true);
  assert.equal(allowed.blockingReasons.length, 0);
});
