import assert from 'node:assert/strict';
import test from 'node:test';
import JSZip from 'jszip';
import {
  buildSyntheticElfHeaderForTest,
  inspectElfBytes,
  inspectRuntimeBundleZip,
} from './elfInspector';

test('inspectElfBytes accepts ELF64 LE EM_AARCH64 and rejects x86_64, x86, ARM32, and invalid data', () => {
  const arm64So = inspectElfBytes(buildSyntheticElfHeaderForTest(183, 2, 3), 'libwine.so');
  assert.equal(arm64So.isValidElf, true);
  assert.equal(arm64So.isArm64V8aCompatible, true);
  assert.equal(arm64So.isForbiddenX86Or32Bit, false);
  assert.equal(arm64So.machineHex, '0x00B7');

  const x64So = inspectElfBytes(buildSyntheticElfHeaderForTest(62, 2, 3), 'libbad_x64.so');
  assert.equal(x64So.isArm64V8aCompatible, false);
  assert.equal(x64So.isForbiddenX86Or32Bit, true);

  const x86So = inspectElfBytes(buildSyntheticElfHeaderForTest(3, 1, 3), 'libbad_x86.so');
  assert.equal(x86So.isArm64V8aCompatible, false);
  assert.equal(x86So.isForbiddenX86Or32Bit, true);

  const arm32So = inspectElfBytes(buildSyntheticElfHeaderForTest(40, 1, 3), 'libbad_arm32.so');
  assert.equal(arm32So.isArm64V8aCompatible, false);
  assert.equal(arm32So.isForbiddenX86Or32Bit, true);

  const fake = inspectElfBytes(new TextEncoder().encode('not an elf binary at all'), 'fake.so');
  assert.equal(fake.isValidElf, false);
  assert.equal(fake.isArm64V8aCompatible, false);
});

test('inspectRuntimeBundleZip verifies ARM64 ELF entries and rejects x86 leakage', async () => {
  const goodZip = new JSZip();
  goodZip.file('lib/arm64-v8a/libprobe.so', buildSyntheticElfHeaderForTest(183, 2, 3));
  goodZip.file('bin/wine', buildSyntheticElfHeaderForTest(183, 2, 2));
  const goodBuf = await goodZip.generateAsync({ type: 'uint8array' });
  const goodReport = await inspectRuntimeBundleZip(goodBuf, 'wine-arm64.zip');
  assert.equal(goodReport.passed, true);
  assert.equal(goodReport.arm64ElfCount, 2);
  assert.equal(goodReport.forbiddenElfEntries.length, 0);
  assert.match(goodReport.sha256, /^[0-9a-f]{64}$/);

  const badZip = new JSZip();
  badZip.file('lib/arm64-v8a/libprobe.so', buildSyntheticElfHeaderForTest(183, 2, 3));
  badZip.file('lib/x86_64/libbad.so', buildSyntheticElfHeaderForTest(62, 2, 3));
  const badBuf = await badZip.generateAsync({ type: 'uint8array' });
  const badReport = await inspectRuntimeBundleZip(badBuf, 'mixed.zip');
  assert.equal(badReport.passed, false);
  assert.deepEqual(badReport.forbiddenElfEntries, ['lib/x86_64/libbad.so']);
});

test('inspectElfBytes parses ELF64 PT_INTERP, DT_NEEDED, DT_SONAME, graphics deps, and 16KB alignment', () => {
  const buf = new Uint8Array(1024);
  const dv = new DataView(buf.buffer);

  // ELF64 LE ET_DYN EM_AARCH64 header (64 bytes)
  buf.set([0x7f, 0x45, 0x4c, 0x46, 2, 1, 1, 0], 0);
  dv.setUint16(16, 3, true); // ET_DYN
  dv.setUint16(18, 183, true); // EM_AARCH64
  dv.setUint32(20, 1, true); // EV_CURRENT
  dv.setBigUint64(32, 64n, true); // e_phoff = 64
  dv.setUint16(52, 64, true); // e_ehsize
  dv.setUint16(54, 56, true); // e_phentsize
  dv.setUint16(56, 3, true); // e_phnum = 3 (PT_LOAD, PT_INTERP, PT_DYNAMIC)

  const interpOffset = 256;
  const interpBytes = new TextEncoder().encode('/lib/ld-linux-aarch64.so.1\0');
  buf.set(interpBytes, interpOffset);

  const strtabOffset = 320;
  const strtabText = '\0libvulkan.so.1\0libc.so.6\0libnexora_probe.so\0';
  const strtabBytes = new TextEncoder().encode(strtabText);
  buf.set(strtabBytes, strtabOffset);

  const dynOffset = 512;
  const entries: Array<[bigint, bigint]> = [
    [5n, BigInt(strtabOffset)], // DT_STRTAB
    [10n, BigInt(strtabBytes.length)], // DT_STRSZ
    [1n, 1n], // DT_NEEDED -> libvulkan.so.1
    [1n, 16n], // DT_NEEDED -> libc.so.6
    [14n, 26n], // DT_SONAME -> libnexora_probe.so
    [0n, 0n], // DT_NULL
  ];
  entries.forEach(([tag, val], idx) => {
    dv.setBigInt64(dynOffset + idx * 16, tag, true);
    dv.setBigUint64(dynOffset + idx * 16 + 8, val, true);
  });

  // Program header 0: PT_LOAD covering [0, 1024) at vaddr 0, p_align = 4096 (<16KB)
  const ph0 = 64;
  dv.setUint32(ph0, 1, true); // PT_LOAD
  dv.setBigUint64(ph0 + 8, 0n, true); // p_offset
  dv.setBigUint64(ph0 + 16, 0n, true); // p_vaddr
  dv.setBigUint64(ph0 + 32, 1024n, true); // p_filesz
  dv.setBigUint64(ph0 + 40, 1024n, true); // p_memsz
  dv.setBigUint64(ph0 + 48, 4096n, true); // p_align

  // Program header 1: PT_INTERP
  const ph1 = 64 + 56;
  dv.setUint32(ph1, 3, true); // PT_INTERP
  dv.setBigUint64(ph1 + 8, BigInt(interpOffset), true);
  dv.setBigUint64(ph1 + 32, BigInt(interpBytes.length), true);

  // Program header 2: PT_DYNAMIC
  const ph2 = 64 + 112;
  dv.setUint32(ph2, 2, true); // PT_DYNAMIC
  dv.setBigUint64(ph2 + 8, BigInt(dynOffset), true);
  dv.setBigUint64(ph2 + 32, BigInt(entries.length * 16), true);

  const report = inspectElfBytes(buf, 'libnexora_probe.so');
  assert.equal(report.isArm64V8aCompatible, true);
  assert.equal(report.interpreter, '/lib/ld-linux-aarch64.so.1');
  assert.equal(report.usesNonBionicLinker, true);
  assert.equal(report.soname, 'libnexora_probe.so');
  assert.deepEqual(report.neededLibraries, ['libvulkan.so.1', 'libc.so.6']);
  assert.deepEqual(report.graphicsDependencies, ['libvulkan.so.1']);
  assert.equal(report.maxLoadAlignBytes, 4096);
  assert.equal(report.pageSize16kAligned, false);
  assert.ok(report.linkWarnings.length >= 2);
});

test('inspectElfBytes and inspectRuntimeBundleZip enforce ELF32 EM_ARM for armeabi-v7a and reject ELF64 AArch64', async () => {
  const arm32Elf = inspectElfBytes(buildSyntheticElfHeaderForTest(40, 1, 3), 'libwine_arm32.so', 'armeabi-v7a');
  assert.equal(arm32Elf.isValidElf, true);
  assert.equal(arm32Elf.isArmv7Compatible, true);
  assert.equal(arm32Elf.isTargetAbiCompatible, true);
  assert.equal(arm32Elf.machineHex, '0x0028');

  const arm64OnArmv7 = inspectElfBytes(buildSyntheticElfHeaderForTest(183, 2, 3), 'libwine_arm64.so', 'armeabi-v7a');
  assert.equal(arm64OnArmv7.isArmv7Compatible, false);
  assert.equal(arm64OnArmv7.isTargetAbiCompatible, false);

  const armv7Zip = new JSZip();
  armv7Zip.file('lib/armeabi-v7a/libprobe.so', buildSyntheticElfHeaderForTest(40, 1, 3));
  armv7Zip.file('bin/box86', buildSyntheticElfHeaderForTest(40, 1, 2));
  const armv7Buf = await armv7Zip.generateAsync({ type: 'uint8array' });
  const armv7Report = await inspectRuntimeBundleZip(armv7Buf, 'runtime-armv7.zip', 'armeabi-v7a');
  assert.equal(armv7Report.passed, true);
  assert.equal(armv7Report.armv7ElfCount, 2);
  assert.equal(armv7Report.targetElfCount, 2);

  const wrongArchZip = new JSZip();
  wrongArchZip.file('lib/arm64-v8a/libwine.so', buildSyntheticElfHeaderForTest(183, 2, 3));
  const wrongArchBuf = await wrongArchZip.generateAsync({ type: 'uint8array' });
  const wrongArchReport = await inspectRuntimeBundleZip(wrongArchBuf, 'wrong-arm64.zip', 'armeabi-v7a');
  assert.equal(wrongArchReport.passed, false);
});


