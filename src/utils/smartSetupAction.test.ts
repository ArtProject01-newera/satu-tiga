import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildManagedRuntimeComponents,
  resolveSmartSetupAction,
} from './smartSetupAction.ts';
import type { NativeRuntimeSnapshot } from './applicationLaunchManager.ts';

function makeSnapshot(overrides: Partial<NativeRuntimeSnapshot> = {}): NativeRuntimeSnapshot {
  return {
    state: 'NOT_INSTALLED',
    stepIndex: 0,
    progressPercent: 0,
    message: '',
    selectedGraphics: 'AUTO',
    missingRequired: [],
    verifiedComponentIds: [],
    failedComponentIds: [],
    totalRequired: 3,
    storageUsedBytes: 0,
    canOpenRuntime: false,
    downloadedBytes: 0,
    totalBytes: 0,
    lowMemoryMode: false,
    detectedAbis: ['arm64-v8a'],
    alternatives: [],
    exeLauncherEnabled: false,
    ...overrides,
  };
}

test('resolves all 5 dynamic Setup Wizard button states honestly', () => {
  // 1. NOT INSTALLED
  const notInstalled = resolveSmartSetupAction({
    nativeSnapshot: null,
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: false,
  });
  assert.equal(notInstalled.state, 'NOT_INSTALLED');
  assert.equal(notInstalled.label, 'Buka Setup Wizard');
  assert.equal(notInstalled.wizardCompleted, false);

  // 2. DOWNLOADING
  const downloading = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({ state: 'DOWNLOADING', progressPercent: 42 }),
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: true,
  });
  assert.equal(downloading.state, 'DOWNLOADING');
  assert.equal(downloading.label, 'Mengunduh Komponen...');
  assert.equal(downloading.progressPercent, 42);

  // 3. DOWNLOADED BUT NOT CONFIGURED / VALIDATED
  const downloadedNotReady = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'CONFIGURING',
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec'],
      downloadedBytes: 50_000_000,
    }),
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: true,
  });
  assert.equal(downloadedNotReady.state, 'DOWNLOADED_NOT_CONFIGURED');
  assert.equal(downloadedNotReady.label, 'Selesaikan Penyiapan');
  assert.equal(downloadedNotReady.wizardCompleted, false);

  // Even if state=READY, unvalidated Box64 MUST NOT claim Kelola Runtime!
  const unvalidatedBox64 = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
    }),
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: true,
  });
  assert.equal(unvalidatedBox64.state, 'DOWNLOADED_NOT_CONFIGURED');
  assert.equal(unvalidatedBox64.label, 'Selesaikan Penyiapan');

  // Web Preview can NEVER falsely become READY_MANAGED
  const webPreviewReady = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
    }),
    box64Status: 'VALIDATED',
    bridgeAvailable: false,
  });
  assert.equal(webPreviewReady.state, 'DOWNLOADED_NOT_CONFIGURED');

  // 4. ALL COMPONENTS INSTALLED, CONFIGURED & VALIDATED (native bridge)
  const ready = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
    }),
    box64Status: 'VALIDATED',
    bridgeAvailable: true,
  });
  assert.equal(ready.state, 'READY_MANAGED');
  assert.equal(ready.label, 'Kelola Runtime');
  assert.equal(ready.wizardCompleted, true);

  // 5. COMPONENT ERROR (runtime error or Box64 INVALID)
  const errorSnap = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({ state: 'CHECKSUM_FAILED', failedComponentIds: ['box64-dynarec'] }),
    box64Status: 'NEEDS_VALIDATION',
    bridgeAvailable: true,
  });
  assert.equal(errorSnap.state, 'COMPONENT_ERROR');
  assert.equal(errorSnap.label, 'Perbaiki Runtime');

  const box64Failed = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
    }),
    box64Status: 'FAILED',
    bridgeAvailable: true,
  });
  assert.equal(box64Failed.state, 'COMPONENT_ERROR');
  assert.equal(box64Failed.label, 'Perbaiki Runtime');
});

test('buildManagedRuntimeComponents exposes all 5 required components with honest status', () => {
  const list = buildManagedRuntimeComponents({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
      logs: [{ message: 'Manifest valid (HTTP 200): wine-arm64@9.22, box64-dynarec@0.3.2' }],
    }),
    box64Status: 'VALIDATED',
    box64Version: '0.3.2',
  });
  assert.equal(list.length, 5);
  assert.deepEqual(
    list.map((c) => c.name),
    [
      'Wine Android Backend',
      'Box64 Translation Adapter',
      'DXVK',
      'Mesa Turnip Driver',
      'CPU Translation Interface',
    ]
  );
  assert.equal(list[0].version, '9.22');
  assert.equal(list[1].version, '0.3.2');
  assert.equal(list[1].validationStatus, 'VALIDATED');
  assert.equal(list[2].installStatus, 'MISSING');
  assert.equal(list[4].installStatus, 'CONTRACT_READY');
});

test('resolveSmartSetupAction accepts mesa-turnip-adreno on ARM64 without requiring CI-absent mesa-fallback tarball', () => {
  const readyWithTurnip = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-turnip-adreno'],
    }),
    box64Status: 'VALIDATED',
    bridgeAvailable: true,
  });
  assert.equal(readyWithTurnip.state, 'READY_MANAGED');
  assert.equal(readyWithTurnip.wizardCompleted, true);

  const missingAllGfx = resolveSmartSetupAction({
    nativeSnapshot: makeSnapshot({
      state: 'READY',
      canOpenRuntime: true,
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec'],
    }),
    box64Status: 'VALIDATED',
    bridgeAvailable: true,
  });
  assert.equal(missingAllGfx.state, 'DOWNLOADED_NOT_CONFIGURED');
  assert.equal(missingAllGfx.wizardCompleted, false);
});
