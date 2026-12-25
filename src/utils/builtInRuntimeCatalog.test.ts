import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BUILT_IN_ENGINE_COMPONENTS,
  UPSTREAM_NOTICES,
  WINLATOR_ARCHITECTURE_REFERENCE,
  evaluateBuiltInCatalogReadiness,
  selectAutoGraphicsBackend,
} from './builtInRuntimeCatalog';

test('built-in catalog covers Winlator-referenced stack with real licenses and zero fake URLs/hashes', () => {
  const ids = new Set(BUILT_IN_ENGINE_COMPONENTS.map((c) => c.id));
  assert.ok(ids.has('wine-arm64'));
  assert.ok(ids.has('box64-dynarec'));
  assert.ok(ids.has('box86-optional'));
  assert.ok(ids.has('wine-arm32'));
  assert.ok(ids.has('box86-dynarec'));
  assert.ok(ids.has('mesa-turnip'));
  assert.ok(ids.has('mesa-fallback'));
  assert.ok(ids.has('dxvk-vulkan'));
  assert.ok(ids.has('vkd3d-proton'));
  assert.equal(BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === 'wine-arm32')?.androidAbi, 'armeabi-v7a');
  assert.equal(BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === 'box86-dynarec')?.androidAbi, 'armeabi-v7a');

  for (const c of BUILT_IN_ENGINE_COMPONENTS) {
    assert.ok(c.upstreamRepoUrl.startsWith('https://'));
    // Zero placeholder URLs or fabricated checksums allowed
    assert.equal(c.releaseArtifactUrl, null);
    assert.equal(c.verifiedSha256, null);
  }

  assert.equal(WINLATOR_ARCHITECTURE_REFERENCE.license, 'LGPL-2.1');
  assert.ok(UPSTREAM_NOTICES.some((n) => n.project === 'Wine (WineHQ)' && n.license === 'LGPL-2.1'));
  assert.ok(UPSTREAM_NOTICES.some((n) => n.project === 'Box64' && n.license === 'MIT'));
  assert.ok(UPSTREAM_NOTICES.some((n) => n.project === 'DXVK' && n.license === 'zlib'));
  assert.ok(UPSTREAM_NOTICES.some((n) => n.project === 'VKD3D / VKD3D-Proton' && n.license === 'LGPL-2.1'));
});

test('selectAutoGraphicsBackend never forces Turnip on Mali, Apple, Intel, or software GPUs', () => {
  const baseGpu = {
    apiDetected: 'WebGL2' as const,
    version: 'WebGL 2.0',
    shadingLanguageVersion: 'GLSL 3.00',
    maxTextureSize: 8192,
    maxViewportDims: '8192x8192',
    androidVulkanTarget: 'Vulkan 1.3',
    androidGlesFallback: 'OpenGL ES 3.2',
    extensionsCount: 20,
    sampleExtensions: [],
  };

  const mali = selectAutoGraphicsBackend({
    ...baseGpu,
    vendor: 'ARM',
    renderer: 'Mali-G78',
    isSoftwareRenderer: false,
  });
  assert.equal(mali.isAdreno, false);
  assert.equal(mali.turnipAllowed, false);

  const software = selectAutoGraphicsBackend({
    ...baseGpu,
    vendor: 'Google',
    renderer: 'SwiftShader',
    maxTextureSize: 4096,
    isSoftwareRenderer: true,
  });
  assert.equal(software.turnipAllowed, false);
  assert.equal(software.dxvkEligible, false);

  const adreno = selectAutoGraphicsBackend({
    ...baseGpu,
    vendor: 'Qualcomm',
    renderer: 'Adreno (TM) 740',
    maxTextureSize: 16384,
    isSoftwareRenderer: false,
  });
  assert.equal(adreno.isAdreno, true);
  assert.equal(adreno.turnipAllowed, true);
  assert.equal(adreno.dxvkEligible, true);
});

test('readiness gate never reports READY when required binaries are not yet bundled', () => {
  const report = evaluateBuiltInCatalogReadiness();
  assert.equal(report.allRequiredBundled, false);
  assert.equal(report.honestState, 'UNSUPPORTED');
  assert.ok(report.missingRequiredIds.includes('wine-arm64'));
  assert.ok(report.missingRequiredIds.includes('box64-dynarec'));
});

test('isComponentVerified rejects repeating placeholder SHA-256 hashes and getComponentVerificationStatus maps accurately', async () => {
  const { getComponentVerificationStatus, isComponentVerified } = await import('./builtInRuntimeCatalog');
  const base = BUILT_IN_ENGINE_COMPONENTS[0];
  assert.equal(
    isComponentVerified({
      ...base,
      bundledInBuild: true,
      releaseArtifactUrl: 'https://github.com/ArtProject01-newera/Satu-satu/releases/download/v1/wine.zip',
      fileSizeBytes: 1024,
      verifiedSha256: '0'.repeat(64),
    }),
    false
  );
  assert.equal(
    isComponentVerified({
      ...base,
      bundledInBuild: true,
      releaseArtifactUrl: 'https://github.com/ArtProject01-newera/Satu-satu/releases/download/v1/wine.zip',
      fileSizeBytes: 1024,
      verifiedSha256: 'a'.repeat(64),
    }),
    false
  );
  assert.equal(getComponentVerificationStatus(base), 'NOT INSTALLED');
  assert.equal(getComponentVerificationStatus(base, new Set([base.id])), 'VERIFIED');
  assert.equal(getComponentVerificationStatus(base, new Set([base.id]), new Set([base.id])), 'FAILED');
});

test('runBrowserComponentTests returns 6 separated tests and never fakes PASSED for native engines', async () => {
  const { runBrowserComponentTests } = await import('./runtimeSelfTest');
  const suite = runBrowserComponentTests(null, {
    vendor: 'ARM',
    renderer: 'Mali-G78',
    apiDetected: 'WebGL2',
    version: 'WebGL 2.0',
    shadingLanguageVersion: 'GLSL 3.00',
    maxTextureSize: 8192,
    maxViewportDims: '8192x8192',
    androidVulkanTarget: 'Vulkan 1.3',
    androidGlesFallback: 'OpenGL ES 3.2',
    extensionsCount: 20,
    sampleExtensions: [],
    isSoftwareRenderer: false,
  });
  assert.equal(suite.results.length, 6);
  assert.equal(suite.allPassed, false);
  assert.equal(suite.results.find((r) => r.id === 'wine_executable')?.status, 'UNSUPPORTED');
  assert.equal(suite.results.find((r) => r.id === 'box64_execution')?.status, 'UNSUPPORTED');
  assert.equal(suite.results.find((r) => r.id === 'mesa_driver_init')?.status, 'UNSUPPORTED');
  assert.equal(suite.results.find((r) => r.id === 'vulkan_capability')?.status, 'UNSUPPORTED');
  assert.equal(suite.results.find((r) => r.id === 'opengles_capability')?.status, 'PASSED');
  assert.equal(suite.results.find((r) => r.id === 'runtime_integration')?.status, 'UNSUPPORTED');
});

