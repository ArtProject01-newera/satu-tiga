import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildRuntimeValidationSuite,
  computeBox64ValidationFingerprint,
  evaluateBox64Validation,
  resolveBox64ValidationMemory,
  type Box64ValidationInput,
} from './box64SmartValidator.ts';
import {
  buildDependencyTree,
  getEmbeddedManifestForAbi,
} from './dynamicRuntimeManifest.ts';
import {
  buildDiagnosticExportReport,
  createStructuredDiagnosticLog,
  formatStructuredLogsText,
} from './runtimeDiagnosticLog.ts';
import { validateRuntimeManifest } from './runtimeInstallerEngine.ts';
import { findSourceFileByPath } from '../data/androidProject/index.ts';

test('validateRuntimeManifest accepts schemaVersion 2 manifests and flags unpublished null artifacts honestly', () => {
  const arm64Raw = JSON.parse(fs.readFileSync(path.resolve('public/runtime-arm64.json'), 'utf8'));
  const arm64Res = validateRuntimeManifest(arm64Raw, 'arm64-v8a');
  // Unpublished artifacts (null url/size/sha256) MUST fail install readiness, never pretend valid!
  assert.equal(arm64Res.valid, false);
  assert.ok(!arm64Res.errors.some((e) => e.includes('schemaVersion wajib bernilai 1')));
  assert.ok(arm64Res.errors.some((e) => e.includes('version wajib diisi')));
  assert.ok(arm64Res.errors.some((e) => e.includes('URL unduhan resmi belum tersedia')));
  assert.ok(arm64Res.errors.some((e) => e.includes('sha256Checksum')));
  assert.ok(arm64Res.errors.some((e) => e.includes('Box64')));

  // Cross-ABI v2 manifest rejected cleanly
  const armv7Raw = JSON.parse(fs.readFileSync(path.resolve('public/runtime-armv7.json'), 'utf8'));
  const wrongAbi = validateRuntimeManifest(armv7Raw, 'arm64-v8a');
  assert.equal(wrongAbi.valid, false);
  assert.ok(wrongAbi.errors.some((e) => e.includes('tidak cocok dengan target ABI')));
});

test('validateRuntimeManifest accepts valid schemaVersion 2 ARM64 manifest with topological order', () => {
  const validSha = '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824';
  const manifest = {
    schemaVersion: 2,
    architecture: 'arm64-v8a',
    minSdk: 29,
    components: [
      {
        id: 'box64-dynarec',
        name: 'Box64',
        version: '0.4.4',
        architecture: 'arm64-v8a',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/box64.zip',
        fileSizeBytes: 2048,
        sha256: validSha,
        license: 'MIT',
        dependencies: ['wine-arm64'],
        box64Validated: true,
      },
      {
        id: 'wine-arm64',
        name: 'Wine ARM64',
        version: '9.22',
        architecture: 'arm64-v8a',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/wine.zip',
        fileSizeBytes: 4096,
        sha256: validSha,
        license: 'LGPL-2.1',
        dependencies: ['mesa-fallback'],
      },
      {
        id: 'mesa-fallback',
        name: 'Mesa Fallback',
        version: '24.0',
        architecture: 'arm64-v8a',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/mesa.zip',
        fileSizeBytes: 1024,
        sha256: validSha,
        license: 'MIT',
        dependencies: [],
      },
    ],
  };
  const res = validateRuntimeManifest(manifest, 'arm64-v8a');
  assert.equal(res.valid, true, `Unexpected errors: ${res.errors.join('; ')}`);
  assert.deepEqual(
    res.orderedComponents.map((c) => c.componentId),
    ['mesa-fallback', 'wine-arm64', 'box64-dynarec']
  );
});

test('buildDependencyTree computes recursive install order and marks missing components NOT INSTALLED', () => {
  const manifest = getEmbeddedManifestForAbi('arm64-v8a');
  const tree = buildDependencyTree(manifest, { verifiedIds: ['mesa-fallback'], failedIds: [] });
  assert.equal(tree.valid, true);
  assert.ok(tree.orderedIds.indexOf('mesa-fallback') < tree.orderedIds.indexOf('wine-arm64'));
  assert.ok(tree.orderedIds.indexOf('wine-arm64') < tree.orderedIds.indexOf('box64-dynarec'));
  const boxNode = tree.nodes.find((n) => n.id === 'box64-dynarec');
  assert.equal(boxNode?.status, 'NOT INSTALLED');
  const mesaNode = tree.nodes.find((n) => n.id === 'mesa-fallback');
  assert.equal(mesaNode?.status, 'INSTALLED');
});

test('Box64 validation fingerprint invalidates when binary SHA-256 hash changes even if version is identical', () => {
  const base: Box64ValidationInput = {
    bridgeAvailable: true,
    nativeSnapshot: {
      state: 'READY',
      stepIndex: 13,
      progressPercent: 100,
      message: 'ok',
      selectedGraphics: 'VULKAN',
      missingRequired: [],
      verifiedComponentIds: ['wine-arm64', 'box64-dynarec', 'mesa-fallback'],
      failedComponentIds: [],
      totalRequired: 3,
      storageUsedBytes: 1000,
      canOpenRuntime: true,
      downloadedBytes: 1000,
      totalBytes: 1000,
      lowMemoryMode: false,
      detectedAbis: ['arm64-v8a'],
      alternatives: [],
      exeLauncherEnabled: false,
    },
    deviceReport: {
      sdkInt: 34,
      primaryAbi: 'arm64-v8a',
      supportedAbis: ['arm64-v8a'],
      nativeArm64Probe: true,
      hasVulkanLoader: true,
      gpuVendor: 'Qualcomm',
      gpuRenderer: 'Adreno',
      vulkanVersionRaw: 4206592,
      availableStorageBytes: 5_000_000_000,
      totalRamBytes: 8_000_000_000,
      cpuCores: 8,
    },
    box64Version: '0.4.4',
    box64Sha256: '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    box64TestStatus: 'PASSED',
    wineTestStatus: 'PASSED',
    graphicsPreference: 'auto',
    runtimeIsolationEnabled: true,
    httpsOnlyDownloads: true,
  };
  const eval1 = evaluateBox64Validation(base);
  const { reusedFromMemory: _r, invalidationReason: _i, ...persisted } = eval1;
  const changedHash: Box64ValidationInput = {
    ...base,
    box64Sha256: '486ea46224d1bb4fb680f34f7c9ad96a8f24ec88be73ea8e5a6c65260e9cb8a7',
  };
  assert.notEqual(
    computeBox64ValidationFingerprint(base),
    computeBox64ValidationFingerprint(changedHash)
  );
  const mem = resolveBox64ValidationMemory(changedHash, {
    fingerprint: eval1.fingerprint,
    result: persisted,
  });
  assert.equal(mem.reused, null);
  assert.ok(mem.invalidationReason?.includes('SHA-256'));
});

test('buildRuntimeValidationSuite separates A-G checks and shows NOT INSTALLED when missing', () => {
  const input: Box64ValidationInput = {
    bridgeAvailable: false,
    nativeSnapshot: null,
    deviceReport: null,
    box64Version: null,
    box64TestStatus: null,
    wineTestStatus: null,
    graphicsPreference: 'auto',
    runtimeIsolationEnabled: true,
    httpsOnlyDownloads: true,
  };
  const suite = buildRuntimeValidationSuite(input);
  assert.deepEqual(
    suite.map((s) => s.code),
    ['A', 'B', 'C', 'D', 'E', 'F', 'G']
  );
  assert.equal(suite.find((s) => s.code === 'F')?.label, 'Wine Backend Test');
  assert.equal(suite.find((s) => s.code === 'F')?.badgeLabel, 'NOT INSTALLED');
  assert.equal(suite.find((s) => s.code === 'D')?.badgeLabel, 'NOT INSTALLED');
  assert.equal(suite.find((s) => s.code === 'G')?.badgeLabel, 'NOT INSTALLED');
  assert.ok(!suite.some((s) => s.status === 'PASS'));
});

test('structured diagnostic log formatter and export report preserve full fields', () => {
  const log = createStructuredDiagnosticLog({
    level: 'ERROR',
    componentName: 'box64-dynarec',
    deviceArch: 'arm64-v8a',
    componentVersion: '0.4.4',
    binaryPath: '/data/user/0/com.nexora/files/runtimes/installed/box64-dynarec/bin/box64',
    missingDependencies: ['wine-arm64'],
    errorCode: 'GLIBC_LINKER_DETECTED',
    message: 'Non-Bionic PT_INTERP detected',
    cause: 'Binary targets /lib/ld-linux-aarch64.so.1',
    remediation: 'Build Box64 for Android Bionic or run inside isolated glibc rootfs',
    now: new Date('2026-12-28T00:00:00.000Z'),
  });
  const text = formatStructuredLogsText([log]);
  assert.ok(text.includes('box64-dynarec'));
  assert.ok(text.includes('GLIBC_LINKER_DETECTED'));
  assert.ok(text.includes('missing=wine-arm64'));
  const report = buildDiagnosticExportReport({
    runtimeStatus: 'NOT INSTALLED',
    targetAbi: 'arm64-v8a',
    manifestFile: 'runtime-arm64.json',
    bridgeAvailable: false,
    wineStatus: 'NOT INSTALLED',
    box64Status: 'NOT INSTALLED',
    translationAdapterStatus: 'NOT INSTALLED',
    box64Version: null,
    box64Sha256: null,
    binaryPath: null,
    dependencyTree: buildDependencyTree(getEmbeddedManifestForAbi('arm64-v8a')),
    validationSuite: [],
    downloadedBytes: 0,
    storageUsedBytes: 0,
    graphicsPreference: 'auto',
    hostWebGl: 'WebGL2',
    isolationEnabled: true,
    httpsOnly: true,
    logs: [log],
  });
  assert.equal(report.runtimeStatus, 'NOT INSTALLED');
  assert.equal(report.logs.length, 1);
  assert.equal(report.logs[0].errorCode, 'GLIBC_LINKER_DETECTED');
});

test('Kotlin Wine adapter and Box64 validator enforce real binary checks and version+SHA-256 cache key', () => {
  const wine = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WineAndroidAdapter.kt'
  );
  assert.ok(wine?.content.includes('hasRealBinary'));
  assert.ok(wine?.content.includes('canExecuteWindowsBinaries = false'));

  const box64 = findSourceFileByPath(
    'runtime/box64-validator/src/main/java/com/nexora/runtime/box64/Box64CompatibilityValidator.kt'
  );
  assert.ok(box64?.content.includes('validationCacheKey'));
  assert.ok(box64?.content.includes('glibcRootfsRequired'));
  assert.ok(box64?.content.includes('isCachedValidationValid'));

  const installer = findSourceFileByPath(
    'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeInstaller.kt'
  );
  assert.ok(installer?.content.includes('checks.isEmpty()'));
  assert.ok(installer?.content.includes('extractZipSafely'));
});

test('RuntimeComponentTester orders Box64 before Wine, avoids chmod 777, supports linker64 fallback, and bridge exposes retry/verify methods', () => {
  const tester = findSourceFileByPath(
    'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeComponentTester.kt'
  );
  assert.ok(tester, 'RuntimeComponentTester.kt must exist');
  const content = tester.content;
  assert.ok(!content.includes('testId = "box64_execution"'), 'Must use id = "box64_execution"');
  assert.ok(!/ProcessBuilder\([^)]*chmod[^)]*777|exec\([^)]*chmod\s+777/i.test(content), 'Must never execute chmod 777');
  assert.ok(content.includes('setExecutable(true, true)'), 'Must use owner-only executable permissions');
  assert.ok(content.includes('/system/bin/linker64'), 'Must support Bionic linker64 fallback');
  assert.ok(content.includes('verifyWinePrefixStructure'), 'Must verify Wine prefix structure');
  assert.ok(content.includes('fun retryBox64Test('), 'Must expose retryBox64Test');
  assert.ok(content.includes('fun retryWineTest('), 'Must expose retryWineTest');
  assert.ok(content.includes('fun verifyRuntimeFiles('), 'Must expose verifyRuntimeFiles');

  const runAllIdx = content.indexOf('fun runAll(');
  const runAllBody = content.slice(runAllIdx, runAllIdx + 1600);
  const box64CallIdx = runAllBody.indexOf('testBox64Execution(');
  const wineCallIdx = runAllBody.indexOf('testWineBackend(');
  assert.ok(box64CallIdx > 0 && wineCallIdx > box64CallIdx, 'Box64 test must execute before Wine backend test');

  const repo = findSourceFileByPath(
    'runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt'
  );
  assert.ok(repo?.content.includes('/proc/mounts'), 'Must inspect /proc/mounts for noexec');
  assert.ok(repo?.content.includes('drive_c/windows/system32'), 'Must verify drive_c/windows/system32');

  const bridge = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt'
  );
  assert.ok(bridge?.content.includes('fun retryBox64TestJson()'));
  assert.ok(bridge?.content.includes('fun retryWineTestJson()'));
  assert.ok(bridge?.content.includes('fun verifyRuntimeFilesJson()'));
});

test('buildDependencyTree resolves mesa-turnip-adreno alias, reads componentStates versions, and keeps unvalidated/missing components honest', () => {
  const manifest = getEmbeddedManifestForAbi('arm64-v8a');
  const tree = buildDependencyTree(manifest, {
    verifiedIds: ['box64-dynarec', 'wine-arm64', 'mesa-turnip-adreno'],
    failedIds: [],
    componentStates: {
      'wine-arm64': { version: 'wine-9.22', status: 'INSTALLED', validationStatus: 'VALIDATED' },
      'mesa-turnip-adreno': { version: 'mesa-24.3.4', status: 'INSTALLED', validationStatus: 'VALIDATED' },
      'dxvk-vulkan': { version: 'v2.5.1', status: 'INSTALLED', validationStatus: 'NEEDS_VALIDATION' },
    },
  });

  const turnipNode = tree.nodes.find((n) => n.id === 'mesa-turnip');
  assert.equal(turnipNode?.status, 'INSTALLED');
  assert.equal(turnipNode?.displayBadge, 'INSTALLED');
  assert.equal(turnipNode?.matchedId, 'mesa-turnip-adreno');
  assert.equal(turnipNode?.installedVersion, 'mesa-24.3.4');

  const wineNode = tree.nodes.find((n) => n.id === 'wine-arm64');
  assert.equal(wineNode?.status, 'INSTALLED');
  assert.equal(wineNode?.displayBadge, 'INSTALLED');
  assert.equal(wineNode?.installedVersion, 'wine-9.22');

  // Unvalidated componentStates must NEVER fake INSTALLED
  const dxvkNode = tree.nodes.find((n) => n.id === 'dxvk-vulkan');
  assert.equal(dxvkNode?.status, 'NOT INSTALLED');
  assert.equal(dxvkNode?.displayBadge, 'OPTIONAL · NOT INSTALLED');
  assert.equal(dxvkNode?.packageAbi, 'x64+x32-pe-dll');
  assert.equal(dxvkNode?.isOptional, true);
  assert.ok(dxvkNode?.reasonNote?.includes('Opsional'));

  const vkd3dNode = tree.nodes.find((n) => n.id === 'vkd3d-proton');
  assert.equal(vkd3dNode?.status, 'NOT INSTALLED');
  assert.equal(vkd3dNode?.displayBadge, 'CI PENDING');
  assert.equal(vkd3dNode?.isOptional, true);
  assert.ok(vkd3dNode?.reasonNote?.includes('CI'));

  const fallbackNode = tree.nodes.find((n) => n.id === 'mesa-fallback');
  assert.equal(fallbackNode?.status, 'NOT INSTALLED');
  assert.equal(fallbackNode?.displayBadge, 'SYSTEM');
  assert.equal(fallbackNode?.isSystemBackend, true);
  assert.ok(fallbackNode?.reasonNote?.includes('Backend sistem'));

  // Required component with no artifact displays NOT AVAILABLE
  const missingReqTree = buildDependencyTree(manifest, { verifiedIds: [], failedIds: ['box64-dynarec'] });
  assert.equal(missingReqTree.nodes.find((n) => n.id === 'wine-arm64')?.displayBadge, 'NOT AVAILABLE');
  assert.equal(missingReqTree.nodes.find((n) => n.id === 'box64-dynarec')?.displayBadge, 'FAILED');
  assert.equal(missingReqTree.nodes.find((n) => n.id === 'mesa-turnip')?.displayBadge, 'OPTIONAL · NOT INSTALLED');

  // Native Kotlin fixes
  const bootstrapper = findSourceFileByPath(
    'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt'
  );
  assert.ok(
    bootstrapper?.content.includes('comp.androidAbi.equals("x64+x32-pe-dll", ignoreCase = true)'),
    'RuntimeBootstrapper must not drop x64+x32-pe-dll (dxvk-vulkan) on ARM64'
  );
  assert.ok(
    bootstrapper?.content.includes('val repairAliases = when (componentId)'),
    'repairSingleComponent must resolve mesa-turnip <-> mesa-turnip-adreno aliases'
  );
  assert.ok(
    bootstrapper?.content.includes('isSystemBackend -> "SYSTEM"'),
    'buildComponentRecords must expose SYSTEM status for mesa-fallback'
  );

  const repo = findSourceFileByPath(
    'runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt'
  );
  assert.ok(repo?.content.includes('add("mesa-turnip-adreno")'));
  const peDllMatches = repo?.content.match(/comp\.androidAbi\.equals\("x64\+x32-pe-dll", ignoreCase = true\)/g) ?? [];
  assert.equal(
    peDllMatches.length,
    2,
    'Both loadBuiltInCatalogForAbi and loadBestCatalogForAbi must preserve x64+x32-pe-dll on arm64-v8a'
  );

  const tester = findSourceFileByPath(
    'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeComponentTester.kt'
  );
  assert.ok(tester?.content.includes('listOf("mesa-turnip-adreno", "mesa-turnip")'));
  assert.ok(tester?.content.includes('repository.componentDir("mesa-turnip-adreno")'));
});
