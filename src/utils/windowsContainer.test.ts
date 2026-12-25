import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoContainerForExe,
  buildContainerEnv,
  buildWineSystemReg,
  buildWineUserReg,
  createVirtualFsLayout,
  evaluateContainerLaunchReadiness,
  sanitizeContainerId,
  type WindowsContainerConfig,
} from './windowsContainer.ts';

const sampleContainer: WindowsContainerConfig = {
  id: 'app-notepad-x64',
  name: 'Notepad x64 Container',
  appExeName: 'notepad.exe',
  windowsVersion: 'win10',
  arch: 'win64',
  dpi: 120,
  graphicsMode: 'vulkan',
  dllOverrides: 'dxgi=n,b;d3d11=n,b',
  box64Preset: 'balanced',
  virtualDrives: { C: 'drive_c' },
  createdAtIso: '2026-12-25T00:00:00.000Z',
  updatedAtIso: '2026-12-25T00:00:00.000Z',
};

test('sanitizeContainerId rejects path traversal and accepts valid container IDs', () => {
  assert.equal(sanitizeContainerId('app-notepad-x64'), 'app-notepad-x64');
  assert.equal(sanitizeContainerId('My Game 01'), 'my-game-01');
  assert.equal(sanitizeContainerId('../../../etc/passwd'), 'etc-passwd');
  assert.equal(sanitizeContainerId(''), null);
  assert.equal(sanitizeContainerId('a'.repeat(50)), null);
});

test('createVirtualFsLayout scaffolds isolated drive_c, dosdevices, and Wine registry files', () => {
  const layout = createVirtualFsLayout(sampleContainer);
  const paths = layout.map((e) => e.path);
  assert.ok(paths.some((p) => p.endsWith('/drive_c/windows/system32')));
  assert.ok(paths.some((p) => p.endsWith('/drive_c/windows/syswow64')));
  assert.ok(paths.some((p) => p.endsWith('/drive_c/users/nexora/Documents')));
  assert.ok(paths.some((p) => p.endsWith('/dosdevices/c:')));
  assert.ok(paths.some((p) => p.endsWith('/system.reg')));
  assert.ok(paths.some((p) => p.endsWith('/user.reg')));
});

test('buildWineSystemReg and buildWineUserReg emit valid Wine registry sections', () => {
  const sysReg = buildWineSystemReg(sampleContainer);
  assert.ok(sysReg.startsWith('WINE REGISTRY Version 2'));
  assert.ok(sysReg.includes('"ProductName"="Microsoft Windows 10"'));
  assert.ok(sysReg.includes('"ContainerId"="app-notepad-x64"'));

  const userReg = buildWineUserReg(sampleContainer);
  assert.ok(userReg.startsWith('WINE REGISTRY Version 2'));
  assert.ok(userReg.includes('"Version"="win10"'));
  assert.ok(userReg.includes('"renderer"="vulkan"'));
  assert.ok(userReg.includes('"LogPixels"=dword:00000078'));
  assert.ok(userReg.includes('"dxgi"="n,b"'));
});

test('evaluateContainerLaunchReadiness blocks unverified runtime, missing Box64, and x86 without WoW64', () => {
  const env = buildContainerEnv(sampleContainer, true);
  assert.equal(env.BOX64_DYNAREC_STRONGMEM, '1');
  assert.equal(env.DXVK_NUM_COMPILER_THREADS, '1');

  const blockedNoRuntime = evaluateContainerLaunchReadiness(
    sampleContainer,
    '/storage/emulated/0/Download/app.exe',
    'X86_64',
    false,
    false
  );
  assert.equal(blockedNoRuntime.canLaunch, false);
  assert.ok(blockedNoRuntime.blockers.length >= 2);

  const blockedX86 = evaluateContainerLaunchReadiness(
    sampleContainer,
    '/storage/emulated/0/Download/app32.exe',
    'X86',
    true,
    true,
    false
  );
  assert.equal(blockedX86.canLaunch, false);
  assert.ok(blockedX86.blockers.some((b) => b.includes('WoW64/Box86')));

  const readyX64 = evaluateContainerLaunchReadiness(
    sampleContainer,
    '/storage/emulated/0/Download/app64.exe',
    'X86_64',
    true,
    true
  );
  assert.equal(readyX64.canLaunch, true);
  assert.deepEqual(readyX64.commandPreview, ['bin/box64', 'bin/wine', '/storage/emulated/0/Download/app64.exe']);
});

test('buildAutoContainerForExe derives isolated container defaults automatically from EXE and host profile', () => {
  const autoX64 = buildAutoContainerForExe('MyApp Setup.exe', 'X86_64', 'vulkan', true);
  assert.equal(autoX64.id, 'auto-myapp-setup');
  assert.equal(autoX64.arch, 'win64');
  assert.equal(autoX64.graphicsMode, 'vulkan');
  assert.equal(autoX64.box64Preset, 'stability');
  assert.equal(autoX64.dllOverrides, 'dxgi=n,b;d3d11=n,b');

  const autoGl = buildAutoContainerForExe('Legacy32.exe', 'X86', 'opengles', false);
  assert.equal(autoGl.arch, 'win32');
  assert.equal(autoGl.box64Preset, 'balanced');
  assert.equal(autoGl.dllOverrides, 'dxgi,d3d9,d3d10core,d3d11=b');
});
