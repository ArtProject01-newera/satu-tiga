import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOX64_ANDROID_CHECKS,
  buildSyntheticPeBytesForTest,
  inspectPeBytes,
  sanitizePrefixId,
  validateOfficialHttpsUrl,
} from './peInspector';

test('inspectPeBytes detects ARM64, x64, and x86 honestly without claiming execution support', () => {
  const arm64 = inspectPeBytes(buildSyntheticPeBytesForTest(0xaa64, 0x020b, 2), 'app_arm64.exe');
  assert.equal(arm64.isValidPe, true);
  assert.equal(arm64.architecture, 'ARM64');
  assert.equal(arm64.formatLabel, 'PE32+');
  assert.equal(arm64.is64Bit, true);
  assert.equal(arm64.subsystem, 'WINDOWS_GUI');
  assert.equal(arm64.executionPlan.supported, false);
  assert.equal(arm64.executionPlan.verdict, 'NOT_INTEGRATED');

  const x64 = inspectPeBytes(buildSyntheticPeBytesForTest(0x8664, 0x020b, 3, true), 'lib_x64.dll');
  assert.equal(x64.architecture, 'X86_64');
  assert.equal(x64.isDll, true);
  assert.equal(x64.subsystem, 'WINDOWS_CUI');
  assert.equal(x64.executionPlan.supported, false);
  assert.equal(x64.executionPlan.verdict, 'VALIDATION_REQUIRED');

  const x86 = inspectPeBytes(buildSyntheticPeBytesForTest(0x014c, 0x010b, 2), 'legacy_x86.exe');
  assert.equal(x86.architecture, 'X86');
  assert.equal(x86.formatLabel, 'PE32');
  assert.equal(x86.is64Bit, false);
  assert.equal(x86.executionPlan.supported, false);
  assert.equal(x86.executionPlan.verdict, 'UNSUPPORTED');
});

test('inspectPeBytes rejects non-MZ, truncated, and corrupted payloads', () => {
  const tiny = inspectPeBytes(new Uint8Array([0x4d, 0x5a]), 'tiny.exe');
  assert.equal(tiny.isValidPe, false);
  assert.equal(tiny.executionPlan.verdict, 'UNSUPPORTED');

  const textBytes = new TextEncoder().encode('fake executable payload that is not a PE binary at all...........');
  const fake = inspectPeBytes(textBytes, 'fake.exe');
  assert.equal(fake.isValidPe, false);
  assert.equal(fake.architecture, 'UNKNOWN');
});

test('sanitizePrefixId rejects path traversal and accepts valid lowercase IDs', () => {
  assert.equal(sanitizePrefixId('../root'), null);
  assert.equal(sanitizePrefixId('a/b'), null);
  assert.equal(sanitizePrefixId(''), null);
  assert.equal(sanitizePrefixId('Default-Win10_01'), 'default-win10_01');
});

test('validateOfficialHttpsUrl enforces HTTPS only', () => {
  assert.equal(validateOfficialHttpsUrl('http://example.com/wine.tar.xz').valid, false);
  assert.equal(validateOfficialHttpsUrl('not-a-url').valid, false);
  assert.equal(validateOfficialHttpsUrl('https://dl.winehq.org/wine/source/9.0/').valid, true);
});

test('BOX64_ANDROID_CHECKS marks Wine PE integration explicitly UNSUPPORTED', () => {
  const winePe = BOX64_ANDROID_CHECKS.find((c) => c.id === 'wine_pe');
  assert.ok(winePe);
  assert.equal(winePe.status, 'UNSUPPORTED');
});
