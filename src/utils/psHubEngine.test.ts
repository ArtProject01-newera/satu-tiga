import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CONTROLLER_PROFILE,
  DEFAULT_PPSSPP_SETTINGS,
  derivePspCoreMonitorState,
  evaluatePspCoreSummaryMatrix,
  evaluatePspNinePointDiagnostics,
  generatePpssppIniSnippet,
  getPspCoreRemediationHint,
  loadPpssppSettings,
  loadPsControllerProfile,
  parsePspAssetsVerifyJson,
  parsePspJniVerifyJson,
  parsePspLaunchTestJson,
  parsePpssppStatusJson,
  PSP_BOOSTER_MODES,
  REQUIRED_PPSSPP_ASSETS,
  savePpssppSettings,
  savePsControllerProfile,
  validatePspGameBytes,
} from './psHubEngine';
import { stage23PlaystationHubFiles } from '../data/androidProject/stage23PlaystationHub';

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
      abiMatched: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      coreInitialized: true,
      rendererReady: true,
      vulkanSupported: true,
      gles3Supported: true,
      audioBackend: 'AAudio',
      technicalError: null,
    })
  );
  assert.equal(ready.coreAvailable, true);
  assert.equal(ready.coreState, 'CORE READY');
  assert.equal(ready.abiMatched, true);
  assert.equal(ready.nativeLibLoaded, true);
  assert.equal(ready.nativeBridgeLoaded, true);
  assert.equal(ready.jniFunctionsReady, true);
  assert.equal(ready.assetsExtracted, true);
  assert.equal(ready.coreInitialized, true);
  assert.equal(ready.rendererReady, true);
  assert.equal(ready.errorCode, null);
  assert.equal(ready.audioBackend, 'AAudio');

  const missing = parsePpssppStatusJson(
    JSON.stringify({
      installed: false,
      coreAvailable: false,
      deviceAbi: 'arm64-v8a',
      nativeLibLoaded: false,
      nativeBridgeLoaded: false,
      jniFunctionsReady: false,
      runtimeAssetsPresent: false,
      assetsExtracted: false,
      rendererReady: true,
      missingAssets: ['ppge_atlas.zim', 'ui_atlas.zim'],
      initSteps: [
        { id: 'native_lib', label: 'Load libppsspp_jni.so', status: 'missing', detail: 'not found' },
      ],
      technicalError: 'dlopen failed: libppsspp_jni.so not found',
    })
  );
  assert.equal(missing.coreAvailable, false);
  assert.equal(missing.coreState, 'CORE NOT AVAILABLE');
  assert.equal(missing.abiMatched, false);
  assert.equal(missing.errorCode, 'library_missing');
  assert.deepEqual(missing.missingAssets, ['ppge_atlas.zim', 'ui_atlas.zim']);
  assert.equal(missing.initSteps.length, 1);
  assert.equal(missing.technicalError, 'dlopen failed: libppsspp_jni.so not found');

  // Must downgrade even if upstream payload falsely reports coreAvailable: true
  const lyingAssets = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      runtimeAssetsPresent: false,
      assetsExtracted: false,
      coreInitialized: true,
      rendererReady: true,
    })
  );
  assert.equal(lyingAssets.coreAvailable, false);
  assert.equal(lyingAssets.coreState, 'CORE NOT AVAILABLE');
  assert.equal(lyingAssets.errorCode, 'assets_missing');

  const abiMismatch = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'armeabi-v7a',
      deviceAbi: 'arm64-v8a',
      abiMatched: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      coreInitialized: true,
      rendererReady: true,
    })
  );
  assert.equal(abiMismatch.coreAvailable, false);
  assert.equal(abiMismatch.abiMatched, false);
  assert.equal(abiMismatch.coreState, 'CORE NOT AVAILABLE');
  assert.equal(abiMismatch.errorCode, 'abi_mismatch');

  const broken = parsePpssppStatusJson('{invalid-json');
  assert.equal(broken.coreAvailable, false);
  assert.equal(broken.coreState, 'CORE NOT AVAILABLE');
  assert.equal(broken.gles3Supported, false);
  assert.equal(broken.abiMatched, false);
  assert.equal(broken.errorCode, 'library_missing');
});

test('parsePspJniVerifyJson strictly validates JNI_OnLoad and NativeApp symbols', () => {
  const ok = parsePspJniVerifyJson(
    JSON.stringify({
      ok: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      nativeBindingPresent: true,
      jniOnLoadFound: true,
      jniNativeAppSymbols: 15,
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      loadedLibPath: '/data/app/base.apk!/lib/arm64-v8a/libppsspp_jni.so',
    })
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.jniOnLoadFound, true);
  assert.equal(ok.jniNativeAppSymbols, 15);
  assert.equal(ok.error, null);

  // Must NOT fake ok when JNI_OnLoad and symbols are both absent
  const lying = parsePspJniVerifyJson(
    JSON.stringify({
      ok: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      nativeBindingPresent: true,
      jniOnLoadFound: false,
      jniNativeAppSymbols: 0,
    })
  );
  assert.equal(lying.ok, false);
  assert.ok(lying.error && lying.error.length > 0);
});

test('parsePspAssetsVerifyJson validates per-file status and repair results honestly', () => {
  const missing = parsePspAssetsVerifyJson(
    JSON.stringify({
      ok: true,
      apkAssetsPresent: false,
      extracted: false,
      missingFiles: ['ui_atlas.zim', 'compat.ini'],
      files: [
        { name: 'LICENSE.TXT', inApk: true, extracted: true, readable: true, sizeBytes: 18000, status: 'ok', note: 'OK' },
        { name: 'ui_atlas.zim', inApk: false, extracted: false, readable: false, sizeBytes: 0, status: 'error', note: 'Missing' },
      ],
    })
  );
  assert.equal(missing.ok, false);
  assert.deepEqual(missing.missingFiles, ['ui_atlas.zim', 'compat.ini']);
  assert.equal(missing.files[0].status, 'ok');
  assert.equal(missing.files[1].status, 'error');

  const ok = parsePspAssetsVerifyJson(
    JSON.stringify({
      ok: true,
      apkAssetsPresent: true,
      extracted: true,
      extractedFileCount: 5,
      manifestVersion: 'v1.18.1',
      missingFiles: [],
      repaired: true,
      files: REQUIRED_PPSSPP_ASSETS.map((name) => ({
        name,
        inApk: true,
        extracted: true,
        readable: true,
        sizeBytes: 4096,
        status: 'ok',
        note: 'OK',
      })),
    })
  );
  assert.equal(ok.ok, true);
  assert.equal(ok.repaired, true);
  assert.equal(ok.files.length, REQUIRED_PPSSPP_ASSETS.length);
});

test('Vulkan fallback & remediation hints point to nexora-psp-build.yml accurately', () => {
  const glesFallback = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      abiMatched: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      coreInitialized: true,
      rendererReady: true,
      vulkanSupported: false,
      gles3Supported: true,
      audioBackend: 'OpenSL ES',
    })
  );
  assert.equal(glesFallback.coreAvailable, true);
  assert.equal(glesFallback.vulkanSupported, false);
  assert.equal(glesFallback.gles3Supported, true);
  assert.equal(glesFallback.vulkanFallbackActive, true);
  const missingHint = getPspCoreRemediationHint('library_missing');
  assert.match(missingHint, /nexora-debug-ota\.yml/);
  assert.match(missingHint, /nexora-android-build\.yml/);
  assert.match(missingHint, /nexora-psp-build\.yml/);
  assert.match(getPspCoreRemediationHint('assets_missing'), /ui_atlas\.zim/);
});

test('settings and controller profile persist across reloads via native bridge', () => {
  let savedSettings = JSON.stringify(DEFAULT_PPSSPP_SETTINGS);
  let savedCtrl = JSON.stringify(DEFAULT_CONTROLLER_PROFILE);
  const mockBridge = {
    pshubGetSettingsJson: () => savedSettings,
    pshubSaveSettingsJson: (raw: string) => {
      savedSettings = raw;
      return true;
    },
    pshubGetControllerProfileJson: () => savedCtrl,
    pshubSaveControllerProfileJson: (raw: string) => {
      savedCtrl = raw;
      return true;
    },
  };

  savePpssppSettings({ ...DEFAULT_PPSSPP_SETTINGS, renderingBackend: 'OpenGL', saveStateSlot: 3 }, mockBridge as never);
  const reloadedSettings = loadPpssppSettings(mockBridge as never);
  assert.equal(reloadedSettings.renderingBackend, 'OpenGL');
  assert.equal(reloadedSettings.saveStateSlot, 3);

  savePsControllerProfile({ ...DEFAULT_CONTROLLER_PROFILE, profileName: 'Bluetooth Pad', deadzonePct: 18 }, mockBridge as never);
  const reloadedCtrl = loadPsControllerProfile(mockBridge as never);
  assert.equal(reloadedCtrl.profileName, 'Bluetooth Pad');
  assert.equal(reloadedCtrl.deadzonePct, 18);
});

test('native PPSSPP sources enforce all-required assets, APK dlopen fallback, and canonical confinement', () => {
  const jni = stage23PlaystationHubFiles.find((f) => f.path === 'core/native/src/main/cpp/nexora_psp_jni.cpp')!;
  assert.ok(jni.content.includes('hasReadableFile(base + "LICENSE.TXT") &&'));
  assert.ok(jni.content.includes('hasReadableFile(base + "ppge_atlas.zim") &&'));
  assert.ok(jni.content.includes('hasReadableFile(base + "ui_atlas.zim") &&'));
  assert.ok(jni.content.includes('hasReadableFile(base + "compat.ini")'));
  assert.ok(jni.content.includes('setApkSourceDir'));
  assert.ok(jni.content.includes('!/lib/'));

  const assetsMgr = stage23PlaystationHubFiles.find((f) => f.path === 'core/system/src/main/java/com/nexora/system/pshub/PspAssetsManager.kt')!;
  assert.ok(assetsMgr.content.includes('ensureConfinedChild'));
  assert.ok(assetsMgr.content.includes('buildVerifyAssetsJson'));

  const bridge = stage23PlaystationHubFiles.find((f) => f.path === 'core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt')!;
  assert.ok(bridge.content.includes('fun verifyJniLibraryJson('));
  assert.ok(bridge.content.includes('fun repairMissingAssetsJson('));
  assert.ok(bridge.content.includes('fun restartCoreJson('));
  assert.ok(bridge.content.includes('fun resetEmulation('));
  assert.ok(bridge.content.includes('fun sendTouchInput('));
  assert.ok(bridge.content.includes('fun runLaunchTestJson('));
  assert.ok(bridge.content.includes('fun validateCoreJson('));

  assert.ok(jni.content.includes('Java_com_nexora_system_pshub_PspNativeCore_resetEmulator'));
  assert.ok(jni.content.includes('Java_com_nexora_system_pshub_PspNativeCore_sendTouchInput'));
  assert.ok(jni.content.includes('Java_com_nexora_system_pshub_PspNativeCore_runLaunchTestJson'));
  assert.ok(jni.content.includes('collectMissingSymbolsJsonLocked'));
  assert.ok(jni.content.includes('hasRequiredJniBridgeLocked'));
  assert.ok(jni.content.includes('\\"coreVersion\\":\\"v1.18.1\\"'));
  for (const fnName of [
    'Java_com_nexora_system_pshub_PspNativeCore_pauseEmulation',
    'Java_com_nexora_system_pshub_PspNativeCore_resumeEmulation',
    'Java_com_nexora_system_pshub_PspNativeCore_sendTouchInput',
  ]) {
    const startIdx = jni.content.indexOf(fnName);
    assert.ok(startIdx !== -1, `Missing JNI function ${fnName}`);
    const body = jni.content.slice(startIdx, startIdx + 900);
    assert.ok(
      body.includes('resolveNativeAppClassLocked('),
      `${fnName} must resolve org.ppsspp.ppsspp.NativeApp instead of passing raw PspNativeCore clazz`
    );
  }

  assert.ok(assetsMgr.content.includes('sha256Hex('));
  assert.ok(assetsMgr.content.includes('readExpectedSha256Map'));

  const buildSh = stage23PlaystationHubFiles.find((f) => f.path === 'scripts/build_ppsspp_android.sh')!;
  assert.ok(buildSh.content.includes('ARM64_STATUS="UNSUPPORTED"'));
  assert.ok(buildSh.content.includes('ARMV7_STATUS="UNSUPPORTED"'));
  assert.ok(buildSh.content.includes('REQUIRE_ARM64='));
  assert.ok(buildSh.content.includes('-DUSING_EGL=ON'));
});

test('evaluatePspNinePointDiagnostics returns all 9 checks with honest statuses', () => {
  const missingStatus = parsePpssppStatusJson('{}');
  const previewChecks = evaluatePspNinePointDiagnostics(missingStatus, false, null, 0);
  assert.equal(previewChecks.length, 9);
  for (const item of previewChecks) {
    assert.ok(
      ['PASS', 'FAIL', 'MISSING', 'NOT INSTALLED', 'UNSUPPORTED'].includes(item.status),
      `Unexpected status ${item.status} for ${item.id}`
    );
    assert.notEqual(item.status, 'PASS', `Web Preview must not report PASS for ${item.id}`);
  }

  const readyStatus = parsePpssppStatusJson(
    JSON.stringify({
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      abiMatched: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      jniOnLoadFound: true,
      jniNativeAppSymbols: 15,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      coreInitialized: true,
      rendererReady: true,
      vulkanSupported: true,
      gles3Supported: true,
      audioBackend: 'AAudio',
      audioReady: true,
      gameLoaded: true,
      launchTestPassed: true,
    })
  );
  const lt = parsePspLaunchTestJson(
    JSON.stringify({ ok: true, launchTestPassed: true, gameLoaded: true, detail: 'Self-test OK' })
  );
  assert.equal(lt.launchTestPassed, true);
  const readyChecks = evaluatePspNinePointDiagnostics(readyStatus, true, lt, 1);
  assert.equal(readyChecks.length, 9);
  assert.ok(readyChecks.every((c) => c.status === 'PASS'));

  // Standard non-PSP ARM64 APK (libnexora_native.so + NativeApp present, libppsspp_jni.so + assets not bundled)
  const nonPspApkStatus = parsePpssppStatusJson(
    JSON.stringify({
      installed: false,
      coreAvailable: false,
      coreState: 'CORE NOT AVAILABLE',
      deviceAbi: 'arm64-v8a',
      is64BitProcess: true,
      nativeLibLoaded: false,
      nativeBridgeLoaded: true,
      nativeBindingPresent: true,
      jniFunctionsReady: false,
      runtimeAssetsPresent: false,
      assetsExtracted: false,
      missingAssets: ['LICENSE.TXT', 'ppge_atlas.zim', 'ui_atlas.zim', 'compat.ini'],
      rendererReady: true,
      vulkanSupported: true,
      gles3Supported: true,
      audioBackend: 'Auto',
      coreInitialized: false,
      errorCode: 'library_missing',
      technicalError: 'dlopen failed: library "libppsspp_jni.so" not found',
    })
  );
  const nonPspChecks = evaluatePspNinePointDiagnostics(nonPspApkStatus, true, null, 0);
  const byId = Object.fromEntries(nonPspChecks.map((c) => [c.id, c.status]));
  assert.equal(nonPspApkStatus.coreState, 'CORE NOT AVAILABLE');
  assert.equal(byId.ppsspp_jni, 'MISSING');
  assert.equal(byId.abi_match, 'MISSING');
  assert.equal(byId.jni_bridge, 'MISSING');
  assert.equal(byId.ppsspp_assets, 'MISSING');
  assert.equal(byId.renderer, 'PASS');
  assert.equal(byId.audio_backend, 'MISSING');
  assert.equal(byId.core_init, 'MISSING');
  assert.equal(byId.game_loading, 'MISSING');
  assert.equal(byId.launch_test, 'MISSING');

  // When native lib IS loaded but symbols are missing, jni_bridge MUST still FAIL
  const brokenJniStatus = parsePpssppStatusJson(
    JSON.stringify({
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      nativeBindingPresent: true,
      jniFunctionsReady: false,
      errorCode: 'jni_failed',
    })
  );
  const brokenChecks = evaluatePspNinePointDiagnostics(brokenJniStatus, true, null, 0);
  assert.equal(brokenChecks.find((c) => c.id === 'jni_bridge')?.status, 'FAIL');
});

test('stage23PlaystationHub includes NativeApp class resolution, APK ZIP ABI inspection, size validation, and 9-stage startup', () => {
  const jni = stage23PlaystationHubFiles.find((f) => f.path === 'core/native/src/main/cpp/nexora_psp_jni.cpp')!;
  const bridge = stage23PlaystationHubFiles.find(
    (f) => f.path === 'core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt'
  )!;
  const assetsMgr = stage23PlaystationHubFiles.find(
    (f) => f.path === 'core/system/src/main/java/com/nexora/system/pshub/PspAssetsManager.kt'
  )!;
  const buildSh = stage23PlaystationHubFiles.find((f) => f.path === 'scripts/build_ppsspp_android.sh')!;

  // NativeApp class resolution and cleanup
  assert.ok(jni.content.includes('resolveNativeAppClassLocked('));
  assert.ok(jni.content.includes('releaseNativeAppClassLocked('));
  assert.ok(jni.content.includes('org/ppsspp/ppsspp/NativeApp'));
  assert.ok(jni.content.includes('is 32-bit instead of 64-bit'));
  assert.ok(jni.content.includes('is 64-bit instead of 32-bit'));
  assert.ok(jni.content.includes('ExceptionCheck()'));

  // APK ZIP ABI inspection & 9-stage ordered startup
  assert.ok(bridge.content.includes('inspectApkPpssppAbis('));
  assert.ok(bridge.content.includes('apkBundledPpssppAbis'));
  for (const stageKey of [
    '"device_detect"',
    '"abi_match"',
    '"native_lib"',
    '"assets"',
    '"jni_bridge"',
    '"renderer"',
    '"audio_backend"',
    '"core_init"',
    '"game_scanner"',
  ]) {
    assert.ok(bridge.content.includes(stageKey), `Missing startup stage ${stageKey}`);
  }

  // Asset size + SHA-256 verification
  assert.ok(assetsMgr.content.includes('readExpectedSizeMap'));
  assert.ok(assetsMgr.content.includes('requiredAssetSizes'));
  assert.ok(buildSh.content.includes('requiredAssetSizes'));
  assert.ok(buildSh.content.includes('loadFile'));
});

test('evaluatePspCoreSummaryMatrix returns honest 7-row statuses across preview, incompatible, missing, and ready states', () => {
  const emptyStatus = parsePpssppStatusJson('{}');

  // Web Preview (no native bridge) must report NOT TESTED, never OK
  const previewRows = evaluatePspCoreSummaryMatrix(emptyStatus, false);
  assert.equal(previewRows.length, 7);
  assert.ok(previewRows.every((r) => r.status === 'NOT TESTED'));

  // Native Android before scan completes (checkedAtMs === null) must stay NOT TESTED
  const untestedNativeRows = evaluatePspCoreSummaryMatrix(emptyStatus, true);
  assert.ok(untestedNativeRows.every((r) => r.status === 'NOT TESTED'));

  // Native Android with missing library and assets
  const missingRows = evaluatePspCoreSummaryMatrix(
    parsePpssppStatusJson(
      JSON.stringify({
        checkedAtMs: 1700000000000,
        installed: false,
        nativeLibLoaded: false,
        abiMatched: false,
        deviceAbi: 'arm64-v8a',
        apkBundledPpssppAbis: [],
        jniFunctionsReady: false,
        runtimeAssetsPresent: false,
        rendererReady: false,
        audioReady: false,
        coreInitialized: false,
      })
    ),
    true
  );
  const missingById = Object.fromEntries(missingRows.map((r) => [r.id, r.status]));
  assert.equal(missingById.ppsspp_jni, 'MISSING');
  assert.equal(missingById.ppsspp_assets, 'MISSING');
  assert.equal(missingById.jni_bridge, 'MISSING');

  // Cross-ABI APK must report INCOMPATIBLE
  const mismatchRows = evaluatePspCoreSummaryMatrix(
    parsePpssppStatusJson(
      JSON.stringify({
        checkedAtMs: 1700000000000,
        deviceAbi: 'arm64-v8a',
        apkBundledPpssppAbis: ['armeabi-v7a'],
        abiMatched: false,
        errorCode: 'abi_mismatch',
        nativeLibLoaded: false,
      })
    ),
    true
  );
  const mismatchById = Object.fromEntries(mismatchRows.map((r) => [r.id, r.status]));
  assert.equal(mismatchById.abi_compatibility, 'INCOMPATIBLE');

  // Fully verified ready state reports OK across all 7 rows
  const readyRows = evaluatePspCoreSummaryMatrix(
    parsePpssppStatusJson(
      JSON.stringify({
        checkedAtMs: 1700000000000,
        installed: true,
        coreAvailable: true,
        coreState: 'CORE READY',
        loadedAbi: 'arm64-v8a',
        deviceAbi: 'arm64-v8a',
        apkBundledPpssppAbis: ['arm64-v8a'],
        abiMatched: true,
        nativeLibLoaded: true,
        nativeBridgeLoaded: true,
        jniFunctionsReady: true,
        nativeBindingPresent: true,
        jniOnLoadFound: true,
        runtimeAssetsPresent: true,
        assetsExtracted: true,
        rendererReady: true,
        vulkanSupported: true,
        audioReady: true,
        audioBackend: 'AAudio',
        coreInitialized: true,
      })
    ),
    true
  );
  assert.equal(readyRows.length, 7);
  assert.ok(readyRows.every((r) => r.status === 'OK'), `Expected all OK, got ${JSON.stringify(readyRows)}`);
});

test('Game Booster modes, HardwareTransform INI output, and derivePspCoreMonitorState work honestly', () => {
  assert.equal(DEFAULT_PPSSPP_SETTINGS.hardwareTransform, true);
  assert.deepEqual(
    PSP_BOOSTER_MODES.map((m) => m.id),
    ['balanced', 'performance', 'max_performance']
  );

  const iniOn = generatePpssppIniSnippet({ ...DEFAULT_PPSSPP_SETTINGS, hardwareTransform: true });
  assert.ok(iniOn.includes('HardwareTransform = True'));
  const iniOff = generatePpssppIniSnippet({ ...DEFAULT_PPSSPP_SETTINGS, hardwareTransform: false });
  assert.ok(iniOff.includes('HardwareTransform = False'));

  const maxPerf = PSP_BOOSTER_MODES.find((m) => m.id === 'max_performance')!;
  const maxPerfIni = generatePpssppIniSnippet({ ...DEFAULT_PPSSPP_SETTINGS, ...maxPerf.settingsPatch });
  assert.ok(maxPerfIni.includes('InternalResolution = 1'));
  assert.ok(maxPerfIni.includes('RenderingMode = 0'));
  assert.ok(maxPerfIni.includes('VSyncInterval = False'));
  assert.ok(maxPerfIni.includes('HardwareTransform = True'));

  const cfgKt = stage23PlaystationHubFiles.find(
    (f) => f.path === 'core/system/src/main/java/com/nexora/system/pshub/PspEmulatorConfig.kt'
  )!;
  assert.ok(cfgKt.content.includes('hardwareTransform: Boolean = true'));
  assert.ok(cfgKt.content.includes('HardwareTransform = '));

  const untested = parsePpssppStatusJson('{}');
  assert.equal(derivePspCoreMonitorState(untested, false), 'Not Tested');
  assert.equal(derivePspCoreMonitorState(untested, true), 'Not Tested');

  const installed = parsePpssppStatusJson(
    JSON.stringify({
      checkedAtMs: 1700000000000,
      installed: true,
      coreAvailable: true,
      coreState: 'CORE READY',
      loadedAbi: 'arm64-v8a',
      deviceAbi: 'arm64-v8a',
      abiMatched: true,
      nativeLibLoaded: true,
      nativeBridgeLoaded: true,
      jniFunctionsReady: true,
      nativeBindingPresent: true,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      coreInitialized: true,
      rendererReady: true,
    })
  );
  assert.equal(derivePspCoreMonitorState(installed, true), 'Installed');

  const missing = parsePpssppStatusJson(
    JSON.stringify({
      checkedAtMs: 1700000000000,
      installed: false,
      coreAvailable: false,
      nativeLibLoaded: false,
      errorCode: 'library_missing',
    })
  );
  assert.equal(derivePspCoreMonitorState(missing, true), 'Missing');

  const failed = parsePpssppStatusJson(
    JSON.stringify({
      checkedAtMs: 1700000000000,
      installed: true,
      coreAvailable: false,
      nativeLibLoaded: true,
      runtimeAssetsPresent: true,
      assetsExtracted: true,
      jniFunctionsReady: false,
      errorCode: 'jni_failed',
    })
  );
  assert.equal(derivePspCoreMonitorState(failed, true), 'Failed');
});



