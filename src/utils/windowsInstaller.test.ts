import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSyntheticPeBytesForTest } from './peInspector';
import {
  cancelWindowsPackageExecution,
  executeWindowsPackageViaBridge,
  hasSafeWindowsPackagePath,
  inspectWindowsPackageBytes,
  isWindowsExecutableFileName,
  loadInstalledWindowsApps,
  markInstalledWindowsAppLaunched,
  probeWindowsRuntimeAvailability,
  removeInstalledWindowsApp,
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
