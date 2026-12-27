import assert from 'node:assert/strict';
import test from 'node:test';
import {
  parsePpssppStatusJson,
  validatePspGameBytes,
} from './psHubEngine';

test('validatePspGameBytes accepts valid ISO9660 PSP GAME descriptor', () => {
  const header = new Uint8Array(24);
  const pvd = new Uint8Array(48);
  // Volume Descriptor Type 1 + "CD001" + Version 1
  pvd[0] = 0x01;
  pvd.set(Buffer.from('CD001', 'ascii'), 1);
  pvd[6] = 0x01;
  pvd.set(Buffer.from('PSP GAME', 'ascii'), 8);

  const res = validatePspGameBytes(header, pvd, 0x10000, 'homebrew.iso');
  assert.equal(res.valid, true);
  assert.equal(res.detectedFormat, 'ISO');
  assert.equal(res.error, null);
});

test('validatePspGameBytes rejects non-PSP ISO9660 image without .iso extension', () => {
  const header = new Uint8Array(24);
  const pvd = new Uint8Array(48);
  pvd[0] = 0x01;
  pvd.set(Buffer.from('CD001', 'ascii'), 1);
  pvd[6] = 0x01;
  pvd.set(Buffer.from('LINUX   ', 'ascii'), 8);

  const res = validatePspGameBytes(header, pvd, 0x10000, 'linux_disc.bin');
  assert.equal(res.valid, false);
  assert.equal(res.detectedFormat, 'UNKNOWN');
  assert.match(res.error ?? '', /bukan disc UMD PSP GAME/i);
});

test('validatePspGameBytes rejects random bytes renamed to .iso', () => {
  const header = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]);
  const pvd = new Uint8Array(48).fill(0xaa);
  const res = validatePspGameBytes(header, pvd, 0x10000, 'fake.iso');
  assert.equal(res.valid, false);
  assert.equal(res.detectedFormat, 'UNKNOWN');
});

test('validatePspGameBytes accepts valid CSO and rejects corrupt CSO blockSize=0', () => {
  const validCso = new Uint8Array(24);
  validCso.set(Buffer.from('CISO', 'ascii'), 0);
  const dv = new DataView(validCso.buffer);
  dv.setUint32(8, 1024 * 1024, true); // totalBytes lo
  dv.setUint32(16, 2048, true); // blockSize

  const okRes = validatePspGameBytes(validCso, null, 2048, 'game.cso');
  assert.equal(okRes.valid, true);
  assert.equal(okRes.detectedFormat, 'CSO');

  const badCso = validCso.slice();
  new DataView(badCso.buffer).setUint32(16, 0, true);
  const badRes = validatePspGameBytes(badCso, null, 2048, 'broken.cso');
  assert.equal(badRes.valid, false);
  assert.match(badRes.error ?? '', /CSO tidak valid/i);
});

test('validatePspGameBytes accepts PBP and ELF and rejects empty files', () => {
  const pbp = new Uint8Array([0x00, 0x50, 0x42, 0x50, 0, 0, 0, 0]);
  assert.equal(validatePspGameBytes(pbp, null, 512, 'EBOOT.PBP').detectedFormat, 'PBP');

  const elf = new Uint8Array([0x7f, 0x45, 0x4c, 0x46, 1, 1, 1, 0]);
  assert.equal(validatePspGameBytes(elf, null, 512, 'BOOT.ELF').detectedFormat, 'ELF');

  const empty = validatePspGameBytes(new Uint8Array(0), null, 0, 'empty.iso');
  assert.equal(empty.valid, false);
  assert.match(empty.error ?? '', /kosong/i);
});

test('parsePpssppStatusJson distinguishes CORE READY and CORE NOT AVAILABLE accurately', () => {
  const ready = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      nativeLibLoaded: true,
      jniFunctionsReady: true,
      rendererReady: true,
      runtimeAssetsPresent: true,
      vulkanSupported: true,
      gles3Supported: true,
      audioBackend: 'AAudio',
      technicalError: null,
    })
  );
  assert.equal(ready.coreAvailable, true);
  assert.equal(ready.coreState, 'CORE READY');
  assert.equal(ready.nativeLibLoaded, true);
  assert.equal(ready.jniFunctionsReady, true);
  assert.equal(ready.rendererReady, true);
  assert.equal(ready.audioBackend, 'AAudio');

  const missing = parsePpssppStatusJson(
    JSON.stringify({
      installed: false,
      coreAvailable: false,
      nativeLibLoaded: false,
      jniFunctionsReady: false,
      technicalError: 'dlopen failed: libppsspp_jni.so not found',
    })
  );
  assert.equal(missing.coreAvailable, false);
  assert.equal(missing.coreState, 'CORE NOT AVAILABLE');
  assert.equal(missing.technicalError, 'dlopen failed: libppsspp_jni.so not found');

  const broken = parsePpssppStatusJson('{invalid-json');
  assert.equal(broken.coreAvailable, false);
  assert.equal(broken.coreState, 'CORE NOT AVAILABLE');
});
