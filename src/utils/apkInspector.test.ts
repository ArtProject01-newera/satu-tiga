import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import {
  evaluatePackageInstallerStatus,
  getFileExtension,
  inspectApkBytes,
  sortExplorerEntries,
} from './apkInspector';

test('inspectApkBytes approves arm64-v8a-only APK with valid manifest and dex', async () => {
  const zip = new JSZip();
  zip.file('AndroidManifest.xml', new Uint8Array([1, 2, 3, 4]));
  zip.file('classes.dex', new Uint8Array([5, 6, 7, 8]));
  zip.file('classes2.dex', new Uint8Array([9, 10]));
  zip.file('resources.arsc', new Uint8Array([11, 12]));
  zip.file('lib/arm64-v8a/libnexora.so', new Uint8Array([13, 14, 15, 16]));
  zip.file('META-INF/CERT.RSA', new Uint8Array([17, 18]));
  const bytes = await zip.generateAsync({ type: 'uint8array' });

  const report = await inspectApkBytes('nexora-debug.apk', bytes);
  assert.equal(report.isZipSignatureValid, true);
  assert.equal(report.hasAndroidManifest, true);
  assert.equal(report.hasResourcesArsc, true);
  assert.equal(report.dexCount, 2);
  assert.equal(report.arm64Status, 'arm64_only');
  assert.equal(report.arm64Compliant, true);
  assert.deepEqual(report.declaredAbis, ['arm64-v8a']);
  assert.deepEqual(report.foreignAbis, []);
  assert.equal(report.nativeLibraries.length, 1);
  assert.equal(report.installSupportedInBrowser, false);
});

test('inspectApkBytes flags multi-ABI APK and blocks non-ARM64-only APK', async () => {
  const multi = new JSZip();
  multi.file('AndroidManifest.xml', 'manifest');
  multi.file('classes.dex', 'dex');
  multi.file('lib/arm64-v8a/liba.so', 'a');
  multi.file('lib/armeabi-v7a/liba.so', 'b');
  const multiBytes = await multi.generateAsync({ type: 'uint8array' });
  const multiReport = await inspectApkBytes('multi.apk', multiBytes);
  assert.equal(multiReport.arm64Status, 'multi_abi_with_arm64');
  assert.equal(multiReport.arm64Compliant, true);
  assert.deepEqual(multiReport.foreignAbis, ['armeabi-v7a']);

  const legacy = new JSZip();
  legacy.file('AndroidManifest.xml', 'manifest');
  legacy.file('classes.dex', 'dex');
  legacy.file('lib/x86_64/libold.so', 'c');
  const legacyBytes = await legacy.generateAsync({ type: 'uint8array' });
  const legacyReport = await inspectApkBytes('legacy.apk', legacyBytes);
  assert.equal(legacyReport.arm64Status, 'incompatible_abi');
  assert.equal(legacyReport.arm64Compliant, false);
  assert.ok(legacyReport.blockingErrors.length > 0);
});

test('inspectApkBytes handles pure DEX APK, corrupted ZIP, and PE EXE cleanly', async () => {
  const pureDex = new JSZip();
  pureDex.file('AndroidManifest.xml', 'manifest');
  pureDex.file('classes.dex', 'dex');
  const pureBytes = await pureDex.generateAsync({ type: 'uint8array' });
  const pureReport = await inspectApkBytes('pure.apk', pureBytes);
  assert.equal(pureReport.arm64Status, 'no_native_libs');
  assert.equal(pureReport.arm64Compliant, true);

  const peExe = new Uint8Array([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
  const exeReport = await inspectApkBytes('setup.exe', peExe);
  assert.equal(exeReport.isZipSignatureValid, false);
  assert.equal(exeReport.arm64Status, 'invalid_archive');
  assert.equal(exeReport.arm64Compliant, false);

  const corruptZip = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff, 0x00]);
  const corruptReport = await inspectApkBytes('broken.apk', corruptZip);
  assert.equal(corruptReport.arm64Status, 'invalid_archive');
  assert.equal(corruptReport.arm64Compliant, false);
  assert.ok(corruptReport.blockingErrors.length > 0);
});

test('evaluatePackageInstallerStatus preserves user consent guidance and recovery hints', () => {
  const pending = evaluatePackageInstallerStatus('STATUS_PENDING_USER_ACTION');
  assert.equal(pending.code, -1);
  assert.ok(pending.recoveryHint.includes('konfirmasi sistem'));

  const conflict = evaluatePackageInstallerStatus('STATUS_FAILURE_CONFLICT');
  assert.equal(conflict.recoverable, true);
  assert.ok(conflict.recoveryHint.toLowerCase().includes('tanda tangan'));

  const incompat = evaluatePackageInstallerStatus('STATUS_FAILURE_INCOMPATIBLE');
  assert.equal(incompat.recoverable, false);
  assert.ok(incompat.recoveryHint.includes('arm64-v8a'));
});

test('sortExplorerEntries keeps directories pinned first across fields', () => {
  const entries = [
    { name: 'zebra.apk', isDirectory: false, sizeBytes: 5000, lastModifiedMs: 100, extension: 'apk' },
    { name: 'Downloads', isDirectory: true, sizeBytes: 0, lastModifiedMs: 50, extension: '' },
    { name: 'alpha.txt', isDirectory: false, sizeBytes: 120, lastModifiedMs: 300, extension: 'txt' },
    { name: 'APKs', isDirectory: true, sizeBytes: 0, lastModifiedMs: 200, extension: '' },
  ];

  assert.deepEqual(
    sortExplorerEntries(entries, 'name', true).map((e) => e.name),
    ['APKs', 'Downloads', 'alpha.txt', 'zebra.apk']
  );
  assert.deepEqual(
    sortExplorerEntries(entries, 'size', false).map((e) => e.name),
    ['Downloads', 'APKs', 'zebra.apk', 'alpha.txt']
  );
  assert.deepEqual(
    sortExplorerEntries(entries, 'date', false).map((e) => e.name),
    ['APKs', 'Downloads', 'alpha.txt', 'zebra.apk']
  );
  assert.equal(getFileExtension('app-release.apk'), 'apk');
  assert.equal(getFileExtension('.gitignore'), '');
});
