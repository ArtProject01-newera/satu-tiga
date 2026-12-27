import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticPeBytesForTest } from './peInspector';
import { buildSyntheticMsiBytesForTest } from './msiInspector';
import {
  cancelSafStagingViaBridge,
  cancelWindowsPackageExecution,
  defaultMessageForBlockCode,
  executeWindowsPackageViaBridge,
  getNativeSafBridgeCapabilities,
  hasSafeWindowsPackagePath,
  inspectWindowsPackageBytes,
  isWindowsExecutableFileName,
  listPersistedSafUrisViaBridge,
  listSafFolderEntriesViaBridge,
  loadInstalledWindowsApps,
  markInstalledWindowsAppLaunched,
  pickSafFolderViaBridge,
  pickWindowsDocumentViaBridge,
  probeWindowsRuntimeAvailability,
  removeInstalledWindowsApp,
  sanitizeWindowsPackageFileName,
  stageWindowsPackageViaBridge,
  startWindowsPackageInstallAsyncViaBridge,
  type WindowsRuntimeAvailability,
} from './windowsInstaller';

function makeLocalStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
    clear: () => store.clear(),
  };
}

function makeReadyRuntime(): WindowsRuntimeAvailability {
  return {
    environment: 'android_native',
    wineReady: true,
    box64Ready: true,
    msiexecReady: true,
    msiexecPath: '/data/nexora/runtime/wine-arm64/lib/wine/x86_64-windows/msiexec.exe',
    mesaReady: true,
    exeLauncherEnabled: true,
    selectedGraphics: 'TURNIP_ZINK',
    lowMemoryMode: false,
    missingRequired: [],
    reasons: [],
  };
}

function makeMissingRuntime(): WindowsRuntimeAvailability {
  return {
    environment: 'android_native',
    wineReady: false,
    box64Ready: false,
    mesaReady: false,
    exeLauncherEnabled: false,
    selectedGraphics: null,
    lowMemoryMode: false,
    missingRequired: ['wine-arm64', 'box64-dynarec', 'mesa-turnip'],
    reasons: ['Wine ARM64 belum terpasang.'],
  };
}

function makePeWithMarker(machine: number, optMagic: number, marker: string): Uint8Array {
  const pe = buildSyntheticPeBytesForTest(machine, optMagic, 2, false);
  const out = new Uint8Array(512);
  out.set(pe, 0);
  for (let i = 0; i < marker.length; i++) {
    out[300 + i] = marker.charCodeAt(i);
  }
  return out;
}

function makeValidMsiBytes(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  return b;
}

test('isWindowsExecutableFileName detects exe, msi, bat, cmd case-insensitively', () => {
  assert.equal(isWindowsExecutableFileName('app.exe'), true);
  assert.equal(isWindowsExecutableFileName('SETUP.MSI'), true);
  assert.equal(isWindowsExecutableFileName('run.bat'), true);
  assert.equal(isWindowsExecutableFileName('script.CMD'), true);
  assert.equal(isWindowsExecutableFileName('archive.zip'), false);
  assert.equal(isWindowsExecutableFileName('demo.apk'), false);
});

test('hasSafeWindowsPackagePath rejects empty, NUL bytes, and directory traversal', () => {
  assert.equal(hasSafeWindowsPackagePath('/storage/emulated/0/Download/app.exe'), true);
  assert.equal(hasSafeWindowsPackagePath(''), false);
  assert.equal(hasSafeWindowsPackagePath('/tmp/bad\u0000.exe'), false);
  assert.equal(hasSafeWindowsPackagePath('/tmp/../secret/app.exe'), false);
  assert.equal(hasSafeWindowsPackagePath('..\\windows\\system32\\cmd.exe'), false);
});

test('inspectWindowsPackageBytes classifies portable EXE (x86_64 and ARM64) accurately', () => {
  const x64 = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false);
  const infoX64 = inspectWindowsPackageBytes('NotepadApp.exe', x64.length, x64, '/dl/NotepadApp.exe', makeReadyRuntime());
  assert.equal(infoX64.kind, 'EXE_PORTABLE');
  assert.equal(infoX64.isPortable, true);
  assert.equal(infoX64.isInstaller, false);
  assert.equal(infoX64.compatibilityVerdict, 'READY');
  assert.deepEqual(infoX64.commandPreview, ['bin/box64', 'bin/wine', '/dl/NotepadApp.exe']);

  const arm64 = buildSyntheticPeBytesForTest(0xaa64, 0x020b, 2, false);
  const infoArm64 = inspectWindowsPackageBytes('ToolArm64.exe', arm64.length, arm64, '/dl/ToolArm64.exe', makeReadyRuntime());
  assert.equal(infoArm64.kind, 'EXE_PORTABLE');
  assert.equal(infoArm64.architecture, 'ARM64');
  assert.deepEqual(infoArm64.commandPreview, ['bin/wine', '/dl/ToolArm64.exe']);
});

test('inspectWindowsPackageBytes classifies NSIS, Inno Setup, and filename-heuristic EXE installers', () => {
  const nsis = makePeWithMarker(0x8664, 0x020b, 'NullsoftInst');
  const nsisInfo = inspectWindowsPackageBytes('master_packager_25.8.9466.exe', nsis.length, nsis, '/dl/mp.exe', makeReadyRuntime());
  assert.equal(nsisInfo.kind, 'EXE_INSTALLER');
  assert.equal(nsisInfo.installerFamily, 'NSIS');
  assert.equal(nsisInfo.isInstaller, true);
  assert.equal(nsisInfo.versionLabel, '25.8.9466');

  const inno = makePeWithMarker(0x8664, 0x020b, 'Inno Setup Setup Data');
  const innoInfo = inspectWindowsPackageBytes('MyTool.exe', inno.length, inno, '/dl/MyTool.exe', makeReadyRuntime());
  assert.equal(innoInfo.kind, 'EXE_INSTALLER');
  assert.equal(innoInfo.installerFamily, 'INNO_SETUP');

  const plain = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false);
  const heurInfo = inspectWindowsPackageBytes('App_Setup_1.2.3.exe', plain.length, plain, '/dl/App_Setup_1.2.3.exe', makeReadyRuntime());
  assert.equal(heurInfo.kind, 'EXE_INSTALLER');
  assert.equal(heurInfo.isInstaller, true);
  assert.equal(heurInfo.versionLabel, '1.2.3');
});

test('inspectWindowsPackageBytes validates MSI OLE magic and BAT/CMD scripts', () => {
  const msi = makeValidMsiBytes();
  const msiInfo = inspectWindowsPackageBytes('App.msi', msi.length, msi, '/dl/App.msi', makeReadyRuntime());
  assert.equal(msiInfo.kind, 'MSI_INSTALLER');
  assert.equal(msiInfo.isInstaller, true);
  assert.deepEqual(msiInfo.commandPreview, ['bin/box64', 'bin/wine', 'msiexec', '/i', '/dl/App.msi']);

  const badMsi = inspectWindowsPackageBytes('Corrupt.msi', 16, new Uint8Array(16), '/dl/Corrupt.msi', makeReadyRuntime());
  assert.equal(badMsi.kind, 'UNSUPPORTED');
  assert.equal(badMsi.compatibilityVerdict, 'UNSUPPORTED');

  const batInfo = inspectWindowsPackageBytes('Run.bat', 12, new TextEncoder().encode('@echo off'), '/dl/Run.bat', makeReadyRuntime());
  assert.equal(batInfo.kind, 'BATCH_SCRIPT');
  assert.deepEqual(batInfo.commandPreview, ['bin/box64', 'bin/wine', 'cmd', '/c', '/dl/Run.bat']);

  const cmdInfo = inspectWindowsPackageBytes('Launch.cmd', 8, new TextEncoder().encode('dir'), '/dl/Launch.cmd', makeReadyRuntime());
  assert.equal(cmdInfo.kind, 'CMD_SCRIPT');
});

test('inspectWindowsPackageBytes rejects incompatible x86 32-bit, DLL, and invalid PE files', () => {
  const x86 = buildSyntheticPeBytesForTest(0x014c, 0x010b, 2, false);
  const x86Info = inspectWindowsPackageBytes('Legacy32.exe', x86.length, x86, '/dl/Legacy32.exe', makeReadyRuntime());
  assert.equal(x86Info.compatibilityVerdict, 'UNSUPPORTED');
  assert.equal(x86Info.isExecutable, false);

  const dll = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, true);
  const dllInfo = inspectWindowsPackageBytes('lib.exe', dll.length, dll, '/dl/lib.exe', makeReadyRuntime());
  assert.equal(dllInfo.kind, 'DLL_LIBRARY');
  assert.equal(dllInfo.compatibilityVerdict, 'UNSUPPORTED');

  const badPe = inspectWindowsPackageBytes('fake.exe', 20, new Uint8Array(20), '/dl/fake.exe', makeReadyRuntime());
  assert.equal(badPe.kind, 'UNSUPPORTED');
  assert.equal(badPe.compatibilityVerdict, 'UNSUPPORTED');
});

test('missing runtime and Web Preview never fake READY or INSTALLED status', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    delete (globalThis as { window?: unknown }).window;
    const webRt = probeWindowsRuntimeAvailability();
    assert.equal(webRt.environment, 'web_preview');
    assert.equal(webRt.wineReady, false);

    const x64 = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false);
    const webInfo = inspectWindowsPackageBytes('Tool.exe', x64.length, x64, '/dl/Tool.exe', webRt);
    assert.equal(webInfo.compatibilityVerdict, 'WEB_PREVIEW');
    const blockedWeb = executeWindowsPackageViaBridge(webInfo, 'run', 'id-web');
    assert.equal(blockedWeb.status, 'blocked');
    assert.equal(blockedWeb.installedApp ?? null, null);

    const missingInfo = inspectWindowsPackageBytes('Tool.exe', x64.length, x64, '/dl/Tool.exe', makeMissingRuntime());
    assert.equal(missingInfo.compatibilityVerdict, 'NEEDS_RUNTIME');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('native bridge handles cancelled, failed, and genuinely succeeded installs plus opening installed apps', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const prevStorage = (globalThis as { localStorage?: unknown }).localStorage;
  const ls = makeLocalStorageMock();
  (globalThis as { localStorage?: unknown }).localStorage = ls;

  try {
    const nsis = makePeWithMarker(0x8664, 0x020b, 'NullsoftInst');
    const inspection = inspectWindowsPackageBytes(
      'MasterPackager_25.8.exe',
      nsis.length,
      nsis,
      '/storage/emulated/0/Download/MasterPackager_25.8.exe',
      makeReadyRuntime()
    );

    // 1. Failed install with real exit code & stderr log
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        installWindowsPackageJson: () =>
          JSON.stringify({
            status: 'failed',
            exitCode: 1603,
            logs: ['wine: err:msvcrt missing dependency'],
            reasons: ['Proses Wine berhenti dengan exit code 1603.'],
          }),
        cancelWindowsInstall: () => true,
      },
    };
    const failed = executeWindowsPackageViaBridge(inspection, 'install', 'id-fail');
    assert.equal(failed.status, 'failed');
    assert.equal(failed.exitCode, 1603);
    assert.ok(failed.logs.some((l) => l.includes('msvcrt')));
    assert.equal(loadInstalledWindowsApps().length, 0, 'Failed install must NEVER register an app');

    // 2. Cancelled install
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        installWindowsPackageJson: () =>
          JSON.stringify({
            status: 'cancelled',
            logs: ['CANCELLED by user'],
            message: 'Dibatalkan.',
          }),
        cancelWindowsInstall: (id: string) => id === 'id-cancel',
      },
    };
    assert.equal(cancelWindowsPackageExecution('id-cancel'), true);
    const cancelled = executeWindowsPackageViaBridge(inspection, 'install', 'id-cancel');
    assert.equal(cancelled.status, 'cancelled');
    assert.equal(loadInstalledWindowsApps().length, 0);

    // 3. Genuine successful install (exitCode 0)
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        installWindowsPackageJson: () =>
          JSON.stringify({
            status: 'installed',
            exitCode: 0,
            installPath: '/data/nexora/prefix/drive_c/Program Files/MasterPackager/mp.exe',
            containerId: 'default',
            logs: ['exit=0'],
            message: 'Instalasi selesai.',
          }),
      },
    };
    const succeeded = executeWindowsPackageViaBridge(inspection, 'install', 'id-ok');
    assert.equal(succeeded.status, 'succeeded');
    assert.ok(succeeded.installedApp);
    assert.equal(succeeded.installedApp?.verifiedByRuntime, true);

    const saved = loadInstalledWindowsApps();
    assert.equal(saved.length, 1);
    assert.equal(saved[0].name, 'MasterPackager 25.8');

    // 4. Launching / marking installed app opened & removing
    const updated = markInstalledWindowsAppLaunched(saved[0].id);
    assert.ok(updated[0].lastLaunchedAtIso);

    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        installWindowsPackageJson: () =>
          JSON.stringify({
            status: 'running',
            pid: 4242,
            logs: ['started'],
          }),
      },
    };
    const runRes = executeWindowsPackageViaBridge(
      { ...inspection, filePath: saved[0].installPath },
      'run',
      'id-run'
    );
    assert.equal(runRes.status, 'running');
    assert.equal(runRes.pid, 4242);

    assert.equal(removeInstalledWindowsApp(saved[0].id).length, 0);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
    (globalThis as { localStorage?: unknown }).localStorage = prevStorage;
  }
});

test('inspectWindowsPackageBytes routes x86 32-bit EXE to Box86 + Wine 32-bit only when ARMv7 runtime is verified', () => {
  const x86 = buildSyntheticPeBytesForTest(0x014c, 0x010b, 2, false);
  const armv7Missing: WindowsRuntimeAvailability = {
    environment: 'android_native',
    wineReady: false,
    box64Ready: false,
    wine32Ready: false,
    box86Ready: false,
    hostAbi: 'armeabi-v7a',
    mesaReady: false,
    exeLauncherEnabled: false,
    selectedGraphics: null,
    lowMemoryMode: true,
    missingRequired: ['wine-arm32', 'box86-dynarec'],
    reasons: ['Box86/Wine 32-bit belum terpasang.'],
  };
  const blocked = inspectWindowsPackageBytes('App32.exe', x86.length, x86, '/dl/App32.exe', armv7Missing);
  assert.equal(blocked.compatibilityVerdict, 'UNSUPPORTED');
  assert.equal(blocked.isExecutable, false);
  assert.ok(blocked.blockers.some((b) => b.includes('box86-dynarec') || b.includes('wine-arm32')));

  const armv7Ready: WindowsRuntimeAvailability = {
    ...armv7Missing,
    wine32Ready: true,
    box86Ready: true,
    msiexecReady: true,
    mesaReady: true,
    exeLauncherEnabled: true,
    missingRequired: [],
    reasons: [],
  };
  const ready = inspectWindowsPackageBytes('App32.exe', x86.length, x86, '/dl/App32.exe', armv7Ready);
  assert.equal(ready.compatibilityVerdict, 'READY');
  assert.equal(ready.isExecutable, true);
  assert.deepEqual(ready.commandPreview, ['bin/box86', 'bin/wine', '/dl/App32.exe']);
  assert.equal(ready.openWithOptions[0]?.enabled, true);
});

test('MSI x86, x64, ARM64 CFB parsing, honest msiexec gating, and corrupt/IA64 handling', () => {
  // MSI x64 with msiexec available -> READY
  const msiX64 = buildSyntheticMsiBytesForTest('x64;1033', 'Modern Suite');
  const readyX64 = inspectWindowsPackageBytes('Modern.msi', msiX64.length, msiX64, '/dl/Modern.msi', makeReadyRuntime());
  assert.equal(readyX64.kind, 'MSI_INSTALLER');
  assert.equal(readyX64.architecture, 'X86_64');
  assert.equal(readyX64.msi?.isValidCfbStructure, true);
  assert.equal(readyX64.msi?.templateRaw, 'x64;1033');
  assert.equal(readyX64.compatibilityVerdict, 'READY');
  assert.equal(readyX64.blockCode, 'NONE');
  assert.deepEqual(readyX64.commandPreview, ['bin/box64', 'bin/wine', 'msiexec', '/i', '/dl/Modern.msi']);

  // MSI x64 when Wine/Box64 are ready but msiexec is absent -> MSIEXEC_UNAVAILABLE (not corrupt, not fake READY)
  const noMsiexecRt: WindowsRuntimeAvailability = {
    ...makeReadyRuntime(),
    msiexecReady: false,
    msiexecPath: null,
  };
  const unavailX64 = inspectWindowsPackageBytes('Modern.msi', msiX64.length, msiX64, '/dl/Modern.msi', noMsiexecRt);
  assert.equal(unavailX64.kind, 'MSI_INSTALLER');
  assert.equal(unavailX64.compatibilityVerdict, 'MSIEXEC_UNAVAILABLE');
  assert.equal(unavailX64.blockCode, 'MSIEXEC_UNAVAILABLE');
  assert.equal(unavailX64.isExecutable, false);
  assert.ok(unavailX64.blockers.some((b) => b.toLowerCase().includes('msiexec')));
  assert.ok(unavailX64.alternatives.length > 0);

  // MSI x86 on ARM64 without Box86/Wine32 -> blocked with ARCH_UNSUPPORTED
  const msiX86 = buildSyntheticMsiBytesForTest('Intel;1033', 'Legacy x86 Setup');
  const x86OnArm64 = inspectWindowsPackageBytes('Legacy.msi', msiX86.length, msiX86, '/dl/Legacy.msi', makeReadyRuntime());
  assert.equal(x86OnArm64.kind, 'MSI_INSTALLER');
  assert.equal(x86OnArm64.architecture, 'X86');
  assert.equal(x86OnArm64.compatibilityVerdict, 'UNSUPPORTED');
  assert.equal(x86OnArm64.blockCode, 'ARCH_UNSUPPORTED');

  // MSI x86 on ARMv7 with Box86 + Wine32 + msiexec -> READY
  const armv7MsiReady: WindowsRuntimeAvailability = {
    environment: 'android_native',
    wineReady: false,
    box64Ready: false,
    wine32Ready: true,
    box86Ready: true,
    msiexecReady: true,
    hostAbi: 'armeabi-v7a',
    mesaReady: true,
    exeLauncherEnabled: true,
    selectedGraphics: 'TURNIP_ZINK',
    lowMemoryMode: true,
    missingRequired: [],
    reasons: [],
  };
  const x86OnArmv7 = inspectWindowsPackageBytes('Legacy.msi', msiX86.length, msiX86, '/dl/Legacy.msi', armv7MsiReady);
  assert.equal(x86OnArmv7.compatibilityVerdict, 'READY');
  assert.deepEqual(x86OnArmv7.commandPreview, ['bin/box86', 'bin/wine', 'msiexec', '/i', '/dl/Legacy.msi']);

  // MSI x86 on ARMv7 without msiexec -> MSIEXEC_UNAVAILABLE
  const x86NoMsiexec = inspectWindowsPackageBytes('Legacy.msi', msiX86.length, msiX86, '/dl/Legacy.msi', {
    ...armv7MsiReady,
    msiexecReady: false,
  });
  assert.equal(x86NoMsiexec.compatibilityVerdict, 'MSIEXEC_UNAVAILABLE');
  assert.equal(x86NoMsiexec.blockCode, 'MSIEXEC_UNAVAILABLE');

  // MSI ARM64 -> uses direct Wine without Box64
  const msiArm64 = buildSyntheticMsiBytesForTest('Arm64;1033', 'ARM64 Setup');
  const arm64Info = inspectWindowsPackageBytes('Arm64App.msi', msiArm64.length, msiArm64, '/dl/Arm64App.msi', makeReadyRuntime());
  assert.equal(arm64Info.architecture, 'ARM64');
  assert.equal(arm64Info.compatibilityVerdict, 'READY');
  assert.deepEqual(arm64Info.commandPreview, ['bin/wine', 'msiexec', '/i', '/dl/Arm64App.msi']);

  // MSI IA64 (Itanium) -> rejected cleanly
  const msiIa64 = buildSyntheticMsiBytesForTest('Intel64;1033', 'Itanium Setup');
  const ia64Info = inspectWindowsPackageBytes('Ia64.msi', msiIa64.length, msiIa64, '/dl/Ia64.msi', makeReadyRuntime());
  assert.equal(ia64Info.compatibilityVerdict, 'UNSUPPORTED');
  assert.equal(ia64Info.blockCode, 'ARCH_UNSUPPORTED');

  // Corrupt CFB (>= 512 bytes, bad major version)
  const corrupt = new Uint8Array(512);
  corrupt.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
  corrupt[26] = 9;
  const corruptInfo = inspectWindowsPackageBytes('Broken.msi', corrupt.length, corrupt, '/dl/Broken.msi', makeReadyRuntime());
  assert.equal(corruptInfo.kind, 'UNSUPPORTED');
  assert.equal(corruptInfo.blockCode, 'CORRUPT_HEADER');
});

test('header-first detection handles mismatched extensions and rejects binary scripts', () => {
  const pe = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false);
  const peAsMsi = inspectWindowsPackageBytes('Disguised.msi', pe.length, pe, '/dl/Disguised.msi', makeReadyRuntime());
  assert.equal(peAsMsi.kind, 'EXE_PORTABLE');
  assert.ok(peAsMsi.extensionMismatchNote && peAsMsi.extensionMismatchNote.includes('.msi'));

  const msi = buildSyntheticMsiBytesForTest('x64;1033', 'Wrapped MSI');
  const msiAsExe = inspectWindowsPackageBytes('Wrapped.exe', msi.length, msi, '/dl/Wrapped.exe', makeReadyRuntime());
  assert.equal(msiAsExe.kind, 'MSI_INSTALLER');
  assert.ok(msiAsExe.extensionMismatchNote && msiAsExe.extensionMismatchNote.includes('.exe'));

  const binaryBat = new Uint8Array([0x00, 0x01, 0x02, 0x00, 0x03, 0x04]);
  const badBat = inspectWindowsPackageBytes('fake.bat', binaryBat.length, binaryBat, '/dl/fake.bat', makeReadyRuntime());
  assert.equal(badBat.kind, 'UNSUPPORTED');
  assert.equal(badBat.blockCode, 'INVALID_FORMAT');
});

test('bridge blocked responses map blockCode to specific phase labels instead of generic Diblokir Runtime', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    const msi = buildSyntheticMsiBytesForTest('x64;1033', 'Bridge Test');
    const info = inspectWindowsPackageBytes('BridgeTest.msi', msi.length, msi, '/dl/BridgeTest.msi', makeReadyRuntime());

    const cases = [
      'MSIEXEC_UNAVAILABLE',
      'FILE_ACCESS_DENIED',
      'FILE_NOT_FOUND',
      'MISSING_RUNTIME',
      'PATH_UNSAFE',
      'INVALID_FORMAT',
      'CORRUPT_HEADER',
      'ARCH_UNSUPPORTED',
    ] as const;

    for (const code of cases) {
      (globalThis as { window?: unknown }).window = {
        NexoraAndroidBridge: {
          installWindowsPackageJson: () =>
            JSON.stringify({
              status: 'blocked',
              blockCode: code,
              reasons: [`Alasan untuk ${code}`],
              alternatives: [`Solusi untuk ${code}`],
            }),
        },
      };
      const res = executeWindowsPackageViaBridge(info, 'install', `id-${code}`);
      assert.equal(res.status, 'blocked');
      assert.equal(res.blockCode, code);
      assert.notEqual(res.phaseLabel, 'Diblokir Runtime', `phaseLabel must be specific for ${code}`);
    }
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('SAF scenario 1 & 2: opening EXE from Downloads and another folder via ContentResolver staging', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    const downloadsUri = 'content://com.android.providers.downloads.documents/document/msf%3A42';
    const customTreeUri = 'content://com.android.externalstorage.documents/tree/primary%3AGames';
    const customDocUri =
      'content://com.android.externalstorage.documents/tree/primary%3AGames/document/primary%3AGames%2Fsetup.exe';
    const launchedPaths: string[] = [];

    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        pickWindowsPackageDocument: () => true,
        pickSafFolderTree: () => true,
        listSafFolderEntriesJson: (treeUri: string) =>
          JSON.stringify({
            ok: true,
            status: 'granted',
            treeUri,
            treeLabel: 'Games',
            persisted: true,
            message: 'Folder berhasil dibuka.',
            entries: [
              {
                name: 'setup.exe',
                uri: customDocUri,
                isDirectory: false,
                sizeBytes: 2048,
                lastModifiedMs: 1700000000000,
                mimeType: 'application/octet-stream',
                extension: 'exe',
                isApk: false,
                isWindowsPackage: true,
              },
            ],
          }),
        stageWindowsPackageJson: (uri: string) =>
          JSON.stringify({
            ok: true,
            status: 'ready',
            message: 'File siap dibuka.',
            sourceUri: uri,
            fileName: uri === downloadsUri ? 'AppInstaller.exe' : 'setup.exe',
            stagedPath:
              uri === downloadsUri
                ? '/data/user/0/com.nexora.desktop/files/windows_staged/AppInstaller_abc123.exe'
                : '/data/user/0/com.nexora.desktop/files/windows_staged/setup_def456.exe',
            sizeBytes: 2048,
            sha256: 'deadbeef',
            reusedExisting: false,
            persisted: true,
          }),
        installWindowsPackageJson: (path: string) => {
          launchedPaths.push(path);
          return JSON.stringify({
            status: 'running',
            pid: 9912,
            message: 'Berjalan melalui Box64 + Wine.',
          });
        },
      },
    };

    const caps = getNativeSafBridgeCapabilities();
    assert.equal(caps.canPickDocument, true);
    assert.equal(caps.canPickFolder, true);
    assert.equal(caps.canStageDocument, true);
    assert.equal(pickWindowsDocumentViaBridge(), true);
    assert.equal(pickSafFolderViaBridge(), true);

    // Scenario 1: EXE from Downloads via SAF content:// URI
    const stagedDl = stageWindowsPackageViaBridge(downloadsUri);
    assert.equal(stagedDl.ok, true);
    assert.equal(stagedDl.message, 'File siap dibuka.');
    const pe = buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false);
    const dlInfo = {
      ...inspectWindowsPackageBytes('AppInstaller.exe', pe.length, pe, downloadsUri, makeReadyRuntime()),
      sourceUri: downloadsUri,
      stagedPath: stagedDl.stagedPath,
    };
    const dlExec = executeWindowsPackageViaBridge(dlInfo, 'run', 'dl-1');
    assert.equal(dlExec.status, 'running');
    assert.equal(launchedPaths[0], stagedDl.stagedPath);

    // Scenario 2: EXE from another folder via SAF tree URI
    const folder = listSafFolderEntriesViaBridge(customTreeUri);
    assert.equal(folder.ok, true);
    assert.equal(folder.entries.length, 1);
    assert.equal(folder.entries[0].uri, customDocUri);
    const stagedOther = stageWindowsPackageViaBridge(folder.entries[0].uri);
    assert.equal(stagedOther.ok, true);
    assert.equal(stagedOther.persisted, true);
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('SAF scenario 3: long filenames (>255 UTF-8 bytes) are safely shortened preserving extension and uniqueness', () => {
  const longBase = 'Aplikasi_Windows_Super_Panjang_'.repeat(12);
  const longName = `${longBase}v1.0.exe`;
  assert.ok(new TextEncoder().encode(longName).byteLength > 255);

  const shortA = sanitizeWindowsPackageFileName(longName, 'hashA1');
  const shortB = sanitizeWindowsPackageFileName(longName, 'hashB2');
  assert.ok(new TextEncoder().encode(shortA).byteLength <= 180);
  assert.ok(shortA.endsWith('.exe'));
  assert.ok(shortB.endsWith('.exe'));
  assert.notEqual(shortA, shortB);

  // Also handles multibyte UTF-8 characters without exceeding byte cap
  const unicodeName = `${'ゲーム'.repeat(60)}.msi`;
  const shortUnicode = sanitizeWindowsPackageFileName(unicodeName, 'u9');
  assert.ok(new TextEncoder().encode(shortUnicode).byteLength <= 180);
  assert.ok(shortUnicode.endsWith('.msi'));
});

test('SAF scenario 4, 5, 6, 7 & 8: insufficient storage, cancelled picker, revoked permission, and persisted reopen after restart', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    const uriRevoked = 'content://com.android.externalstorage.documents/document/primary%3ADownload%2Frevoked.exe';
    const uriLarge = 'content://com.android.externalstorage.documents/document/primary%3ADownload%2Fhuge.exe';
    const uriPersisted = 'content://com.android.externalstorage.documents/document/primary%3ADownload%2Fsaved.exe';

    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        stageWindowsPackageJson: (uri: string) => {
          if (uri === uriLarge) {
            return JSON.stringify({
              ok: false,
              status: 'error',
              blockCode: 'INSUFFICIENT_STORAGE',
              message: 'Penyimpanan tidak cukup.',
              reasons: ['Ukuran file 4096 MB melebihi ruang bebas 120 MB.'],
              alternatives: ['Bebaskan ruang penyimpanan internal perangkat lalu tekan Coba Lagi.'],
            });
          }
          if (uri === uriRevoked) {
            return JSON.stringify({
              ok: false,
              status: 'error',
              blockCode: 'FILE_ACCESS_DENIED',
              message: 'Akses file ditolak.',
              reasons: ['SecurityException: permission revoked'],
              alternatives: ['Pilih ulang file melalui tombol Pilih File.'],
            });
          }
          if (uri === uriPersisted) {
            return JSON.stringify({
              ok: true,
              status: 'ready',
              message: 'File siap dibuka.',
              sourceUri: uriPersisted,
              fileName: 'saved.exe',
              stagedPath: '/data/user/0/com.nexora.desktop/files/windows_staged/saved_999.exe',
              sizeBytes: 4096,
              reusedExisting: true,
              persisted: true,
            });
          }
          return JSON.stringify({
            ok: false,
            status: 'cancelled',
            message: 'Pemilihan file dibatalkan.',
          });
        },
        listPersistedSafUrisJson: () =>
          JSON.stringify([
            {
              uri: uriPersisted,
              name: 'saved.exe',
              isDirectory: false,
              sizeBytes: 4096,
              accessible: true,
            },
            {
              uri: uriRevoked,
              name: 'revoked.exe',
              isDirectory: false,
              sizeBytes: 0,
              accessible: false,
            },
          ]),
      },
    };

    // Scenarios 4 & 7: large file / storage nearly full
    const largeRes = stageWindowsPackageViaBridge(uriLarge);
    assert.equal(largeRes.ok, false);
    assert.equal(largeRes.blockCode, 'INSUFFICIENT_STORAGE');
    assert.equal(largeRes.message, 'Penyimpanan tidak cukup.');
    assert.equal(defaultMessageForBlockCode('INSUFFICIENT_STORAGE'), 'Penyimpanan tidak cukup.');

    // Scenario 5: cancelled selection
    const cancelRes = stageWindowsPackageViaBridge('content://cancelled/doc');
    assert.equal(cancelRes.ok, false);
    assert.equal(cancelRes.status, 'cancelled');

    // Scenario 6: revoked permission (SecurityException)
    const revokedRes = stageWindowsPackageViaBridge(uriRevoked);
    assert.equal(revokedRes.ok, false);
    assert.equal(revokedRes.blockCode, 'FILE_ACCESS_DENIED');
    assert.equal(revokedRes.message, 'Akses file ditolak.');

    // Scenario 8: reopen persisted SAF URI after restart without duplicating staged file
    const persisted = listPersistedSafUrisViaBridge();
    assert.equal(persisted.length, 2);
    assert.equal(persisted[0].accessible, true);
    assert.equal(persisted[1].accessible, false);
    const reopen = stageWindowsPackageViaBridge(persisted[0].uri);
    assert.equal(reopen.ok, true);
    assert.equal(reopen.reusedExisting, true);
    assert.equal(reopen.persisted, true);
    assert.equal(reopen.message, 'File siap dibuka.');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

test('async Windows install pipeline and SAF staging cancel handle spaced filenames and reject traversal', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  const calls: Array<{ ref: string; id: string; mode: string }> = [];
  const cancelled: string[] = [];
  try {
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        startWindowsInstallAsync: (ref: string, id: string, mode: string) => {
          calls.push({ ref, id, mode });
          return true;
        },
        cancelSafStaging: (ref: string) => {
          cancelled.push(ref);
          return true;
        },
      },
    };
    const spacedPkg = inspectWindowsPackageBytes(
      'inkscape-1.4.4 installer signed.exe',
      142_000_000,
      buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false),
      'content://com.android.providers.downloads.documents/document/msf%3A1234',
      makeReadyRuntime()
    );
    const startRes = startWindowsPackageInstallAsyncViaBridge(spacedPkg, 'install', 'wininst-test1');
    assert.equal(startRes.started, true);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].id, 'wininst-test1');
    assert.equal(calls[0].mode, 'install');
    assert.equal(cancelSafStagingViaBridge('wininst-test1'), true);
    assert.deepEqual(cancelled, ['wininst-test1']);

    const unsafe = startWindowsPackageInstallAsyncViaBridge(
      { ...spacedPkg, filePath: '/sdcard/../evil.exe', stagedPath: undefined, sourceUri: undefined },
      'install',
      'wininst-bad'
    );
    assert.equal(unsafe.started, false);
    assert.equal(unsafe.reason, 'unsafe_path');
  } finally {
    (globalThis as { window?: unknown }).window = prevWindow;
  }
});

