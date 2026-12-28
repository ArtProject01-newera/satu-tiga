import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  formatArchDebugLogs,
  getEmbeddedManifestForAbi,
  loadRuntimeManifestForAbi,
  parseAndFilterDynamicManifest,
  resolveActualRuntimeArchitecture,
  resolveManifestDependencies,
  validateComponentBeforeInstall,
} from './dynamicRuntimeManifest.ts';
import { getComponentsForAbi } from './builtInRuntimeCatalog.ts';
import { buildManagedRuntimeComponents, resolveSmartSetupAction } from './smartSetupAction.ts';

function makeElfHeader(elfClass: 1 | 2, machine: number): Uint8Array {
  const bytes = new Uint8Array(64);
  bytes[0] = 0x7f;
  bytes[1] = 0x45; // E
  bytes[2] = 0x4c; // L
  bytes[3] = 0x46; // F
  bytes[4] = elfClass;
  bytes[5] = 1; // little-endian
  bytes[18] = machine & 0xff;
  bytes[19] = (machine >> 8) & 0xff;
  return bytes;
}

test('public/runtime-armv7.json contains zero Box64 or ARM64 entries', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve('public/runtime-armv7.json'), 'utf8')
  ) as { architecture: string; components: Array<{ id: string; architecture: string; name: string }> };
  assert.equal(raw.architecture, 'armeabi-v7a');
  assert.ok(raw.components.length >= 2);
  for (const c of raw.components) {
    assert.equal(c.architecture, 'armeabi-v7a');
    assert.ok(!c.id.toLowerCase().includes('box64'), `Box64 leaked into ARMv7 manifest: ${c.id}`);
    assert.ok(!c.name.toLowerCase().includes('box64'), `Box64 leaked into ARMv7 name: ${c.name}`);
  }
  assert.ok(raw.components.some((c) => c.id === 'wine-arm32'));
  assert.ok(raw.components.some((c) => c.id === 'box86-dynarec'));
});

test('public/runtime-arm64.json contains ARM64 runtime components only', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve('public/runtime-arm64.json'), 'utf8')
  ) as { architecture: string; components: Array<{ id: string; architecture: string }> };
  assert.equal(raw.architecture, 'arm64-v8a');
  for (const c of raw.components) {
    assert.equal(c.architecture, 'arm64-v8a');
    assert.ok(!c.id.toLowerCase().includes('arm32'));
    assert.ok(!c.id.toLowerCase().includes('box86'));
  }
  assert.ok(raw.components.some((c) => c.id === 'wine-arm64'));
  assert.ok(raw.components.some((c) => c.id === 'box64-dynarec'));
});

test('ARMv7 APK variant detects ARMv7 32-bit, loads runtime-armv7.json, excludes Box64, and emits exact 6 [ARCH] logs', async () => {
  const arch = resolveActualRuntimeArchitecture(
    {
      hardwareCpuArch: 'armv7l',
      supportedAbis: ['armeabi-v7a'],
      supported32BitAbis: ['armeabi-v7a'],
      supported64BitAbis: [],
      appProcessIs64Bit: false,
      appProcessAbi: 'armeabi-v7a',
      sdkInt: 29,
    },
    'android_native_bridge'
  );
  assert.equal(arch.nativeRuntimeArch, 'armeabi-v7a');
  assert.equal(arch.androidOsBitness, '32-bit');
  assert.equal(arch.applicationProcessBitness, '32-bit');
  assert.equal(arch.manifestFileName, 'runtime-armv7.json');
  assert.equal(arch.bottomBarLabel, 'NEXORA · Android 10+ · ARMv7 32-bit');

  // Verify loadRuntimeManifestForAbi ONLY fetches /runtime-armv7.json
  const requestedUrls: string[] = [];
  const fakeFetch = (async (input: RequestInfo | URL) => {
    requestedUrls.push(String(input));
    const json = fs.readFileSync(path.resolve('public/runtime-armv7.json'), 'utf8');
    return new Response(json, { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;

  const loaded = await loadRuntimeManifestForAbi('armeabi-v7a', fakeFetch);
  assert.equal(loaded.ok, true);
  assert.deepEqual(requestedUrls, ['/runtime-armv7.json']);
  assert.ok(loaded.manifest);
  assert.ok(!loaded.manifest.components.some((c) => c.id.includes('box64')));

  // Verify catalog helper & managed components contain ZERO Box64 on ARMv7
  const catalogArmv7 = getComponentsForAbi('armeabi-v7a');
  assert.ok(catalogArmv7.every((c) => c.androidAbi === 'armeabi-v7a' && !c.id.includes('box64')));

  const managed = buildManagedRuntimeComponents({
    nativeSnapshot: null,
    box64Status: 'NEEDS_VALIDATION',
    box64Version: null,
    targetAbi: 'armeabi-v7a',
  });
  assert.ok(!managed.some((c) => c.id.toLowerCase().includes('box64') || c.name.toLowerCase().includes('box64')));
  assert.ok(managed.some((c) => c.id === 'wine-arm32'));

  // Smart setup on ARMv7 does NOT block on Box64 validation
  const smartReady = resolveSmartSetupAction({
    nativeSnapshot: {
      state: 'READY',
      stepIndex: 13,
      progressPercent: 100,
      message: 'Ready',
      selectedGraphics: 'OPENGLES',
      missingRequired: [],
      verifiedComponentIds: ['wine-arm32', 'mesa-fallback-armv7'],
      failedComponentIds: [],
      totalRequired: 2,
      storageUsedBytes: 1000,
      canOpenRuntime: true,
      downloadedBytes: 1000,
      totalBytes: 1000,
      lowMemoryMode: false,
      detectedAbis: ['armeabi-v7a'],
      alternatives: [],
      exeLauncherEnabled: true,
    },
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: true,
    targetAbi: 'armeabi-v7a',
  });
  assert.equal(smartReady.state, 'READY_MANAGED');

  // Verify exact 6 [ARCH] log lines
  const logs = formatArchDebugLogs(arch, loaded.manifest);
  assert.equal(logs.length, 6);
  assert.ok(logs[0].startsWith('[ARCH] Hardware ABI:'));
  assert.ok(logs[1].startsWith('[ARCH] Android OS: 32-bit'));
  assert.ok(logs[2].startsWith('[ARCH] Application Bitness: 32-bit'));
  assert.ok(logs[3].startsWith('[ARCH] Selected Runtime:'));
  assert.equal(logs[4], '[ARCH] Manifest: runtime-armv7.json');
  assert.ok(logs[5].startsWith('[ARCH] Component Compatibility:'));
});

test('ARM64 CPU running 32-bit Android OS selects ARMv7 runtime and rejects ARM64 manifest', () => {
  const arch = resolveActualRuntimeArchitecture(
    {
      hardwareCpuArch: 'aarch64',
      supportedAbis: ['armeabi-v7a'],
      supported32BitAbis: ['armeabi-v7a'],
      supported64BitAbis: [],
      appProcessIs64Bit: false,
      sdkInt: 31,
    },
    'android_native_bridge'
  );
  assert.equal(arch.activeAbi, 'armeabi-v7a');
  assert.equal(arch.manifestFileName, 'runtime-armv7.json');

  const arm64Manifest = JSON.parse(fs.readFileSync(path.resolve('public/runtime-arm64.json'), 'utf8'));
  const rejected = parseAndFilterDynamicManifest(arm64Manifest, 'armeabi-v7a', '/runtime-arm64.json');
  assert.equal(rejected.ok, false);
  assert.match(rejected.error ?? '', /tidak cocok/i);
});

test('ARM64 APK variant detects ARM64 64-bit, loads runtime-arm64.json, and validates ELF64 vs ELF32', async () => {
  const arch = resolveActualRuntimeArchitecture(
    {
      hardwareCpuArch: 'aarch64',
      supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
      supported32BitAbis: ['armeabi-v7a'],
      supported64BitAbis: ['arm64-v8a'],
      appProcessIs64Bit: true,
      sdkInt: 34,
    },
    'android_native_bridge'
  );
  assert.equal(arch.nativeRuntimeArch, 'arm64-v8a');
  assert.equal(arch.manifestFileName, 'runtime-arm64.json');
  assert.equal(arch.bottomBarLabel, 'NEXORA · Android 10+ · ARM64 64-bit');

  const manifest = getEmbeddedManifestForAbi('arm64-v8a');
  const box64 = manifest.components.find((c) => c.id === 'box64-dynarec')!;
  const sha = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
  const box64WithDigest = { ...box64, sha256: sha };

  // Accepts ELF64 EM_AARCH64 (183) with matching SHA-256
  const ok = validateComponentBeforeInstall({
    component: box64WithDigest,
    activeArch: arch,
    manifest,
    elfHeaderBytes: makeElfHeader(2, 183),
    computedSha256: sha,
  });
  assert.equal(ok.allowed, true);
  assert.equal(ok.elfCheck, 'PASSED');
  assert.equal(ok.sha256Check, 'PASSED');

  // Rejects repeating placeholder SHA-256
  const placeholderSha = 'a'.repeat(64);
  const badPlaceholder = validateComponentBeforeInstall({
    component: { ...box64, sha256: placeholderSha },
    activeArch: arch,
    manifest,
    elfHeaderBytes: makeElfHeader(2, 183),
    computedSha256: placeholderSha,
  });
  assert.equal(badPlaceholder.allowed, false);
  assert.equal(badPlaceholder.sha256Check, 'FAILED');

  // Rejects ELF32 EM_ARM (40) inside ARM64 runtime
  const wrongElf = validateComponentBeforeInstall({
    component: box64WithDigest,
    activeArch: arch,
    manifest,
    elfHeaderBytes: makeElfHeader(1, 40),
    computedSha256: sha,
  });
  assert.equal(wrongElf.allowed, false);
  assert.equal(wrongElf.elfCheck, 'FAILED');

  // Rejects SHA-256 mismatch
  const badSha = validateComponentBeforeInstall({
    component: box64WithDigest,
    activeArch: arch,
    manifest,
    elfHeaderBytes: makeElfHeader(2, 183),
    computedSha256: '486ea46224d1bb4fb680f34f7c9ad96a8f24ec88be73ea8e5a6c65260e9cb8a7',
  });
  assert.equal(badSha.allowed, false);
  assert.equal(badSha.sha256Check, 'FAILED');
});

test('Dependency resolver detects missing dependencies and cycles', () => {
  const manifest = getEmbeddedManifestForAbi('armeabi-v7a');
  const validDeps = resolveManifestDependencies(manifest);
  assert.equal(validDeps.valid, true);
  assert.ok(validDeps.orderedIds.indexOf('mesa-fallback-armv7') < validDeps.orderedIds.indexOf('wine-arm32'));

  const cyclicManifest = getEmbeddedManifestForAbi('armeabi-v7a');
  cyclicManifest.components[0].dependencies = ['box86-dynarec'];
  const cyclicRes = resolveManifestDependencies(cyclicManifest);
  assert.equal(cyclicRes.valid, false);
  assert.ok(cyclicRes.cycles.length > 0);
});
