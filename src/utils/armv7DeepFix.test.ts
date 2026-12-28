import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  detectDeviceCapabilities,
  evaluateDualArchitecture,
  isElfHeaderValidForAbi,
  requiredRuntimeComponentsForAbi,
} from './dualArchitectureEngine';
import { evaluateAutoApkSelection } from './autoApkDetection';
import {
  isManifestInstallReady,
  parseAndFilterDynamicManifest,
  resolveActualRuntimeArchitecture,
  type DynamicRuntimeManifest,
} from './dynamicRuntimeManifest';
import { fetchGitHubReleaseManifest } from './githubReleaseManifest';
import {
  buildSetupComponentRows,
  evaluateArchitectureBreakdown,
  getSetupStagesForAbi,
  resolveAutomaticRuntimeProfile,
} from './firstLaunchSetup';
import {
  buildManagedRuntimeComponents,
  resolveSmartSetupAction,
} from './smartSetupAction';
import { probeWindowsRuntimeAvailability } from './windowsInstaller';

function makeElfHeader(elfClass: 1 | 2, machine: number): Uint8Array {
  const b = new Uint8Array(64);
  b[0] = 0x7f; b[1] = 0x45; b[2] = 0x4c; b[3] = 0x46;
  b[4] = elfClass; // 1 = ELF32, 2 = ELF64
  b[5] = 1; // little endian
  b[18] = machine & 0xff;
  b[19] = (machine >> 8) & 0xff;
  return b;
}

function withMockBridge<T>(bridge: Record<string, unknown>, fn: () => T): T {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { NexoraAndroidBridge: bridge };
  try {
    return fn();
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

const VALID_SHA = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855';

test('1. ARMv7 detection treats armeabi-v7a and armv8l as 32-bit, never ARM64', () => {
  const dev = detectDeviceCapabilities({
    hardwareCpuArch: 'armv8l',
    supportedAbis: ['armeabi-v7a'],
    supported64BitAbis: [],
    supported32BitAbis: ['armeabi-v7a'],
    appProcessIs64Bit: false,
    appProcessAbi: 'armeabi-v7a',
    nativeLibraryLoaded: true,
    nativeElfValidForProcess: true,
    androidApiLevel: 30,
    totalRamBytes: 3 * 1024 ** 3,
    availableRamBytes: 1.5 * 1024 ** 3,
    availableStorageBytes: 8 * 1024 ** 3,
    openGlEsMajor: 3,
    openGlEsMinor: 2,
    vulkanAvailable: false,
    vulkanApiVersion: 0,
    gpuVendor: 'ARM',
    gpuRenderer: 'Mali-G52',
    turnipVerified: false,
  });
  assert.equal(dev.cpuIsArm64, false);
  const evalRes = evaluateDualArchitecture(dev, 'AUTO');
  assert.equal(evalRes.status, 'SUPPORTED_ARMV7');
  assert.equal(evalRes.selectedAbi, 'armeabi-v7a');
  assert.deepEqual(requiredRuntimeComponentsForAbi('armeabi-v7a', { includeOptionalBox86: false }), ['wine-arm32']);

  const autoApk = evaluateAutoApkSelection({
    source: 'android_native_bridge',
    hardwareCpuArch: 'armv8l',
    supportedAbis: ['armeabi-v7a'],
    supported32BitAbis: ['armeabi-v7a'],
    supported64BitAbis: [],
    androidApiLevel: 30,
    processIs64Bit: false,
  });
  assert.equal(autoApk.cpuIsArm64, false);
  assert.equal(autoApk.selectedAbi, 'armeabi-v7a');
});

test('2. ARM64 detection selects arm64-v8a when OS and app process are 64-bit', () => {
  const arch = resolveActualRuntimeArchitecture(
    {
      hardwareCpuArch: 'aarch64',
      supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
      supported64BitAbis: ['arm64-v8a'],
      supported32BitAbis: ['armeabi-v7a'],
      appProcessIs64Bit: true,
      sdkInt: 34,
    },
    'android_native_bridge'
  );
  assert.equal(arch.nativeRuntimeArch, 'arm64-v8a');
  assert.equal(arch.activeAbi, 'arm64-v8a');
  assert.equal(arch.androidOsBitness, '64-bit');
  assert.equal(arch.applicationProcessBitness, '64-bit');
});

test('3. 32-bit app process on ARM64 hardware selects ARMv7 and blocks ARM64 runtime', () => {
  const probe = withMockBridge(
    {
      getRuntimeSnapshotJson: () =>
        JSON.stringify({
          state: 'RUNTIME_MISSING',
          detectedAbis: ['arm64-v8a', 'armeabi-v7a'],
          verifiedComponentIds: [],
          missingRequired: ['wine-arm32'],
          componentStates: {},
          exeLauncherEnabled: false,
        }),
      getRuntimeDeviceReportJson: () =>
        JSON.stringify({
          supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
          supported64BitAbis: ['arm64-v8a'],
          supported32BitAbis: ['armeabi-v7a'],
          appProcessIs64Bit: false,
          nativeCompiledAbi: 'armeabi-v7a',
          nativePointerSizeBytes: 4,
        }),
    },
    () => probeWindowsRuntimeAvailability()
  );
  assert.equal(probe.abiStatus, 'DETECTED');
  assert.equal(probe.hostAbi, 'armeabi-v7a');
  assert.equal(probe.box86Optional, true);
  assert.equal(probe.appProcessIs64Bit, false);
  assert.ok(probe.reasons.some((r) => r.includes('wine-arm32')));
  assert.ok(!probe.reasons.some((r) => r.includes('Wine ARM64') || r.includes('Box64')));
});

test('4. Empty ABI reports UNKNOWN and never coerces to ARM64', () => {
  const dev = detectDeviceCapabilities({
    hardwareCpuArch: '',
    supportedAbis: [],
    supported64BitAbis: [],
    supported32BitAbis: [],
    appProcessIs64Bit: false,
    appProcessAbi: '',
    nativeLibraryLoaded: false,
    nativeElfValidForProcess: false,
    androidApiLevel: 31,
    totalRamBytes: 4 * 1024 ** 3,
    availableRamBytes: 2 * 1024 ** 3,
    availableStorageBytes: 8 * 1024 ** 3,
    openGlEsMajor: 3,
    openGlEsMinor: 0,
    vulkanAvailable: false,
    vulkanApiVersion: 0,
    gpuVendor: 'Unknown',
    gpuRenderer: 'Unknown',
    turnipVerified: false,
  });
  assert.equal(dev.abiUnknown, true);
  const evalRes = evaluateDualArchitecture(dev, 'AUTO');
  assert.equal(evalRes.selectedAbi, null);
  assert.equal(evalRes.blockedReason, 'UNKNOWN_ABI');
  assert.match(evalRes.reason, /UNKNOWN/i);

  const autoApk = evaluateAutoApkSelection({
    source: 'android_native_bridge',
    hardwareCpuArch: '',
    supportedAbis: [],
    supported32BitAbis: [],
    supported64BitAbis: [],
    androidApiLevel: 31,
    processIs64Bit: false,
  });
  assert.equal(autoApk.androidOsBitness, 'Unknown');
  assert.ok(autoApk.warnings.some((w) => w.includes('UNKNOWN')));

  const browserUnknown = resolveActualRuntimeArchitecture(
    {
      hardwareCpuArch: 'unknown',
      supportedAbis: [],
      supported32BitAbis: [],
      supported64BitAbis: [],
    },
    'browser_preview'
  );
  assert.equal(browserUnknown.nativeRuntimeArch, 'unsupported');
  assert.equal(browserUnknown.shortLabel, 'UNKNOWN');
  assert.equal(browserUnknown.androidOsBitness, 'Unknown');
  assert.equal(browserUnknown.applicationProcessBitness, 'Unknown');
});

test('5. Native Bridge without detectedAbis reads getRuntimeDeviceReportJson() and handles truly empty ABI safely', () => {
  const recoveredArmv7 = withMockBridge(
    {
      getRuntimeSnapshotJson: () =>
        JSON.stringify({
          state: 'RUNTIME_MISSING',
          detectedAbis: [],
          verifiedComponentIds: ['wine-arm32', 'mesa-fallback-armv7'],
          missingRequired: [],
          componentStates: {},
          exeLauncherEnabled: false,
        }),
      getRuntimeDeviceReportJson: () =>
        JSON.stringify({
          supportedAbis: ['armeabi-v7a'],
          supported32BitAbis: ['armeabi-v7a'],
          supported64BitAbis: [],
          appProcessIs64Bit: false,
        }),
    },
    () => probeWindowsRuntimeAvailability()
  );
  assert.equal(recoveredArmv7.hostAbi, 'armeabi-v7a');
  assert.equal(recoveredArmv7.abiStatus, 'DETECTED');
  assert.equal(recoveredArmv7.wine32Ready, true);
  assert.equal(recoveredArmv7.mesaReady, true);

  const trulyEmpty = withMockBridge(
    {
      getRuntimeSnapshotJson: () =>
        JSON.stringify({
          state: 'RUNTIME_MISSING',
          detectedAbis: [],
          verifiedComponentIds: [],
          missingRequired: [],
          componentStates: {},
          exeLauncherEnabled: false,
        }),
    },
    () => probeWindowsRuntimeAvailability()
  );
  assert.equal(trulyEmpty.abiStatus, 'UNKNOWN');
  assert.equal(trulyEmpty.hostAbi, undefined);
  assert.ok(trulyEmpty.reasons.some((r) => r.includes('UNKNOWN')));
  assert.ok(!trulyEmpty.reasons.some((r) => r.includes('Wine ARM64') || r.includes('Box64')));
});

test('6. ARMv7 manifest keeps conditional Box86, rejects null placeholders as install-ready, and blocks ARM64/Box64', () => {
  const raw = JSON.parse(fs.readFileSync(path.resolve('public/runtime-armv7.json'), 'utf8'));
  const parsed = parseAndFilterDynamicManifest(raw, 'armeabi-v7a', '/runtime-armv7.json');
  assert.equal(parsed.ok, true);
  assert.ok(parsed.manifest);
  assert.equal(isManifestInstallReady(parsed.manifest as DynamicRuntimeManifest), false);
  const box86 = parsed.manifest!.components.find((c) => c.id === 'box86-dynarec');
  assert.ok(box86);
  assert.equal(box86!.required, false);
  assert.equal(box86!.onlyWhenNeeded, true);

  const contaminated = {
    ...raw,
    components: [
      ...raw.components,
      {
        id: 'wine-arm64',
        name: 'Wine ARM64',
        role: 'wine_layer',
        architecture: 'armeabi-v7a',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/wine-arm64.tar.xz',
        sha256: VALID_SHA,
        fileSizeBytes: 12345,
      },
      {
        id: 'mesa-insecure',
        name: 'Bad URL',
        role: 'graphics_mesa_fallback',
        architecture: 'armeabi-v7a',
        downloadUrl: 'http://example.com/bad.tar.xz',
        sha256: VALID_SHA,
        fileSizeBytes: 12345,
      },
      {
        id: 'mesa-bad-sha',
        name: 'Bad SHA',
        role: 'graphics_mesa_fallback',
        architecture: 'armeabi-v7a',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/mesa.tar.xz',
        sha256: 'deadbeef',
        fileSizeBytes: 12345,
      },
    ],
  };
  const filtered = parseAndFilterDynamicManifest(contaminated, 'armeabi-v7a', '/runtime-armv7.json');
  assert.equal(filtered.ok, true);
  assert.ok(filtered.rejectedComponents.some((r) => r.id === 'wine-arm64'));
  assert.ok(filtered.rejectedComponents.some((r) => r.id === 'mesa-insecure'));
  assert.ok(filtered.rejectedComponents.some((r) => r.id === 'mesa-bad-sha'));
});

test('7 & 8. GitHub Releases discovery accepts prerelease ARMv7 manifest and skips draft releases', async () => {
  const validArmv7Manifest = {
    schemaVersion: 2,
    architecture: 'armeabi-v7a',
    releaseTag: 'v2.0.0-armv7',
    components: [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit',
        version: 'wine-9.22',
        architecture: 'armeabi-v7a',
        androidAbi: 'armeabi-v7a',
        fileName: 'wine-arm32.tar.xz',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v2.0.0-armv7/wine-arm32.tar.xz',
        fileSizeBytes: 2048,
        sha256: VALID_SHA,
      },
    ],
  };
  const listUrl = 'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20';
  const manifestUrl = 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v2.0.0-armv7/runtime-armv7.json';

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === listUrl) {
      return new Response(
        JSON.stringify([
          {
            tag_name: 'v2.1.0-draft',
            draft: true,
            prerelease: false,
            assets: [
              {
                name: 'runtime-armv7.json',
                browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v2.1.0-draft/runtime-armv7.json',
              },
            ],
          },
          {
            tag_name: 'v2.0.0-armv7',
            draft: false,
            prerelease: true,
            assets: [
              {
                name: 'runtime-armv7.json',
                browser_download_url: manifestUrl,
              },
            ],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === manifestUrl) {
      return new Response(JSON.stringify(validArmv7Manifest), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;

  const res = await fetchGitHubReleaseManifest(listUrl, mockFetch, 'armeabi-v7a');
  assert.equal(res.ok, true);
  assert.equal(res.manifest?.releaseTag, 'v2.0.0-armv7');
  assert.equal(res.manifest?.prerelease, true);

  // Draft-only release list must NOT be treated as available.
  const draftOnlyFetch = (async () =>
    new Response(
      JSON.stringify([
        {
          tag_name: 'v3.0.0-draft',
          draft: true,
          prerelease: false,
          assets: [
            {
              name: 'runtime-armv7.json',
              browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v3.0.0-draft/runtime-armv7.json',
            },
          ],
        },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    )) as typeof fetch;
  const draftRes = await fetchGitHubReleaseManifest(listUrl, draftOnlyFetch, 'armeabi-v7a');
  assert.equal(draftRes.ok, false);
  assert.equal(draftRes.errorCode, 'NOT_FOUND');
});

test('9 & 10. Invalid SHA-256 and wrong-arch ELF headers are rejected strictly', async () => {
  const badShaRes = await fetchGitHubReleaseManifest(
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/runtime-armv7.json',
    (async () =>
      new Response(
        JSON.stringify({
          schemaVersion: 2,
          architecture: 'armeabi-v7a',
          components: [
            {
              id: 'wine-arm32',
              name: 'Wine 32-bit',
              version: 'wine-9.22',
              architecture: 'armeabi-v7a',
              downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/wine-arm32.tar.xz',
              fileSizeBytes: 1024,
              sha256: 'a'.repeat(64), // repeating placeholder
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )) as typeof fetch,
    'armeabi-v7a'
  );
  assert.equal(badShaRes.ok, false);
  assert.equal(badShaRes.errorCode, 'CHECKSUM_INVALID');

  assert.equal(isElfHeaderValidForAbi(makeElfHeader(1, 40), 'armeabi-v7a'), true);
  assert.equal(isElfHeaderValidForAbi(makeElfHeader(2, 183), 'armeabi-v7a'), false);
  assert.equal(isElfHeaderValidForAbi(makeElfHeader(2, 183), 'arm64-v8a'), true);
  assert.equal(isElfHeaderValidForAbi(makeElfHeader(1, 40), 'arm64-v8a'), false);
});

test('11. ARMv7 Detected is kept strictly distinct from Runtime Ready when runtime is missing', () => {
  const archBreakdown = evaluateArchitectureBreakdown({
    deviceReport: {
      sdkInt: 30,
      primaryAbi: 'armeabi-v7a',
      supportedAbis: ['armeabi-v7a'],
      supported64BitAbis: [],
      supported32BitAbis: ['armeabi-v7a'],
      cpuIs64Bit: false,
      osIs64Bit: false,
      appProcessIs64Bit: false,
      nativeArm64Probe: false,
      hasVulkanLoader: false,
      gpuVendor: 'ARM',
      gpuRenderer: 'Mali-G52',
      vulkanVersionRaw: 0,
      availableStorageBytes: 6e9,
      totalRamBytes: 3e9,
      cpuCores: 8,
    },
  });
  const profile = resolveAutomaticRuntimeProfile({
    archBreakdown,
    snapshot: {
      state: 'RUNTIME_MISSING',
      stepIndex: 0,
      progressPercent: 0,
      message: 'Runtime ARMv7 belum dirilis',
      selectedGraphics: 'OPENGLES_FALLBACK',
      missingRequired: ['wine-arm32'],
      verifiedComponentIds: [],
      totalRequired: 1,
      storageUsedBytes: 0,
      canOpenRuntime: false,
      downloadedBytes: 0,
      totalBytes: 0,
      lowMemoryMode: true,
      detectedAbis: ['armeabi-v7a'],
      alternatives: [],
      exeLauncherEnabled: false,
      installerVersion: '1.0.0',
      installedVersion: null,
      componentStates: {},
    },
  });
  assert.equal(profile.detectionBadgeLabel, 'ARMv7 Detected');
  assert.equal(profile.compatibilityKind, 'runtime_missing');
  assert.equal(profile.compatibilityTitle, 'Runtime Missing');

  const stagesText = getSetupStagesForAbi('armeabi-v7a')
    .map((s) => `${s.label} ${s.detail}`)
    .join(' ');
  assert.match(stagesText, /Deteksi Perangkat/i);
  assert.match(stagesText, /Download Runtime ARM32/i);
  assert.match(stagesText, /SHA-256/i);
  assert.match(stagesText, /ELF32/i);
  assert.match(stagesText, /Konfigurasi Wine/i);
  assert.match(stagesText, /Konfigurasi Box86/i);
  assert.match(stagesText, /Konfigurasi Grafis/i);
  assert.match(stagesText, /Tes Runtime/i);
  assert.match(stagesText, /Selesai/i);
});

test('12. Release discovery prefers stable Published Release over newer prerelease, validates archive presence, and reconciles asset URLs', async () => {
  const { DEFAULT_GITHUB_RELEASES_API_URL, loadSavedManifestUrl, validateReleaseAssetCompleteness } =
    await import('./githubReleaseManifest.ts');
  assert.ok(DEFAULT_GITHUB_RELEASES_API_URL.includes('per_page=100'));

  const prevLs = (globalThis as { localStorage?: Storage }).localStorage;
  const store = new Map<string, string>();
  store.set(
    'nexora.runtime.manifest.url.v1',
    'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=20'
  );
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
    clear: () => store.clear(),
  };
  try {
    assert.equal(loadSavedManifestUrl(), DEFAULT_GITHUB_RELEASES_API_URL);
  } finally {
    if (prevLs === undefined) delete (globalThis as { localStorage?: unknown }).localStorage;
    else (globalThis as { localStorage?: unknown }).localStorage = prevLs;
  }

  const listUrl = DEFAULT_GITHUB_RELEASES_API_URL;
  const preTagUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.1.0-rc1/runtime-armv7.json';
  const stableTagUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.0.0/runtime-armv7.json';
  const stableWineUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.0.0/wine32-wine-9.22-android-armv7-bionic.tar.xz';
  const incompleteStableUrl =
    'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.0.1/runtime-armv7.json';

  const makeManifest = (tag: string, wineUrl: string) => ({
    schemaVersion: 2,
    architecture: 'armeabi-v7a',
    releaseTag: tag,
    components: [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit',
        version: 'wine-9.22',
        architecture: 'armeabi-v7a',
        androidAbi: 'armeabi-v7a',
        fileName: 'wine32-wine-9.22-android-armv7-bionic.tar.xz',
        downloadUrl: wineUrl,
        fileSizeBytes: 50_000_000,
        sha256: VALID_SHA,
      },
    ],
  });

  const mockFetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === listUrl) {
      return new Response(
        JSON.stringify([
          {
            tag_name: 'runtime-armv7-v1.1.0-rc1',
            html_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/tag/runtime-armv7-v1.1.0-rc1',
            draft: false,
            prerelease: true,
            assets: [
              { name: 'runtime-armv7.json', browser_download_url: preTagUrl },
              {
                name: 'wine32-wine-9.22-android-armv7-bionic.tar.xz',
                browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.1.0-rc1/wine32-wine-9.22-android-armv7-bionic.tar.xz',
              },
            ],
          },
          {
            // Incomplete stable release (has unrelated .tar.xz, missing wine32 archive) -> must be skipped!
            tag_name: 'runtime-armv7-v1.0.1',
            html_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/tag/runtime-armv7-v1.0.1',
            draft: false,
            prerelease: false,
            assets: [
              { name: 'runtime-armv7.json', browser_download_url: incompleteStableUrl },
              {
                name: 'other.tar.xz',
                browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.0.1/other.tar.xz',
              },
            ],
          },
          {
            tag_name: 'runtime-armv7-v1.0.0',
            html_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/tag/runtime-armv7-v1.0.0',
            draft: false,
            prerelease: false,
            assets: [
              { name: 'runtime-armv7.json', browser_download_url: stableTagUrl },
              { name: 'wine32-wine-9.22-android-armv7-bionic.tar.xz', browser_download_url: stableWineUrl },
            ],
          },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url === incompleteStableUrl) {
      return new Response(
        JSON.stringify(makeManifest('runtime-armv7-v1.0.1', stableWineUrl)),
        { status: 200 }
      );
    }
    if (url === stableTagUrl) {
      // Deliberately give a slightly outdated manifest URL to confirm reconciliation to live asset URL.
      return new Response(
        JSON.stringify(
          makeManifest(
            'runtime-armv7-v1.0.0',
            'https://github.com/ArtProject01-newera/satu-tiga/releases/download/old-tag/wine32-wine-9.22-android-armv7-bionic.tar.xz'
          )
        ),
        { status: 200 }
      );
    }
    return new Response(
      JSON.stringify(makeManifest('runtime-armv7-v1.1.0-rc1', preTagUrl)),
      { status: 200 }
    );
  }) as typeof fetch;

  const res = await fetchGitHubReleaseManifest(listUrl, mockFetch, 'armeabi-v7a');
  assert.equal(res.ok, true);
  assert.equal(res.manifest?.releaseTag, 'runtime-armv7-v1.0.0');
  assert.equal(res.manifest?.prerelease, false);
  assert.equal(res.manifest?.releaseUrl, 'https://github.com/ArtProject01-newera/satu-tiga/releases/tag/runtime-armv7-v1.0.0');
  assert.equal(res.manifest?.components[0]?.downloadUrl, stableWineUrl);

  const missingCheck = validateReleaseAssetCompleteness(
    [{ name: 'runtime-armv7.json', browser_download_url: stableTagUrl }],
    res.manifest!
  );
  assert.equal(missingCheck.complete, false);
  assert.deepEqual(missingCheck.missingFileNames, ['wine32-wine-9.22-android-armv7-bionic.tar.xz']);

  const wf = fs.readFileSync(path.resolve('.github/workflows/build-runtime.yml'), 'utf8');
  assert.match(wf, /"runtime-armv7-v\*"/);
  assert.match(wf, /mark_as_prerelease:/);
  assert.match(wf, /Gate check before GitHub Release upload/);
  assert.match(wf, /runtime-armv7-release-report/);
  assert.match(wf, /draft: false/);
});

test('ARMv7 setup rows treat compatible host graphics driver as Terpasang Host Driver and UNAVAILABLE as Gagal', () => {
  const rowsOk = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: ['mesa-fallback-armv7'],
    selectedGraphicsLabel: 'OpenGL ES 3.0+ (System Host Driver)',
    dxvkSupported: false,
    targetAbi: 'armeabi-v7a',
  });
  const wineRow = rowsOk.find((r) => r.id === 'wine-arm32');
  const box86Row = rowsOk.find((r) => r.id === 'box86-dynarec');
  const mesaRow = rowsOk.find((r) => r.id === 'mesa-fallback-armv7');
  const gfxRow = rowsOk.find((r) => r.id === 'graphics-backend');

  assert.equal(wineRow?.required, true);
  assert.equal(box86Row?.required, false);
  assert.equal(mesaRow?.required, false);
  assert.equal(mesaRow?.downloadStatus, 'Host Driver');
  assert.equal(mesaRow?.verifyStatus, 'Terverifikasi');
  assert.equal(mesaRow?.installStatus, 'Terpasang');
  assert.equal(gfxRow?.installStatus, 'Terpasang');

  const rowsFail = buildSetupComponentRows({
    verifiedIds: [],
    failedIds: [],
    selectedGraphicsLabel: 'UNAVAILABLE',
    dxvkSupported: false,
    targetAbi: 'armeabi-v7a',
  });
  assert.equal(rowsFail.find((r) => r.id === 'mesa-fallback-armv7')?.installStatus, 'Gagal');
  assert.equal(rowsFail.find((r) => r.id === 'graphics-backend')?.installStatus, 'Gagal');
});

test('isManifestInstallReady skips host system backend mesa-fallback-armv7 when wine-arm32 is valid', () => {
  const validArmv7Manifest: DynamicRuntimeManifest = {
    schemaVersion: 2,
    runtimeName: 'NEXORA ARMv7',
    architecture: 'armeabi-v7a',
    bitness: 32,
    manifestVersion: '2.0.0',
    manifestFile: 'runtime-armv7.json',
    minSdk: 29,
    publishedAt: '2026-12-28T00:00:00Z',
    repository: 'ArtProject01-newera/satu-tiga',
    compatibilityRequirements: {
      minAndroidApi: 29,
      requiredAbi: 'armeabi-v7a',
      processBitness: '32-bit',
      elfClass: 'ELF32',
      elfMachine: 'EM_ARM',
      elfMachineId: 40,
      pageAlignmentBytes: 4096,
      requiresBox64: false,
      notes: 'Khusus ARMv7 32-bit',
    },
    components: [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit',
        category: 'Wine Engine',
        role: 'wine_layer',
        architecture: 'armeabi-v7a',
        windowsTargetArch: 'x86',
        version: '9.22',
        downloadUrl: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/runtime-armv7-v1.0.0/wine32.tar.xz',
        fileSizeBytes: 123456,
        sha256: '0123456789abcdef'.repeat(4),
        dependencies: ['mesa-fallback-armv7'],
        license: 'LGPL-2.1',
        upstreamProject: 'WineHQ',
        upstreamRepoUrl: 'https://gitlab.winehq.org/wine/wine',
        required: true,
        bundledInBuild: false,
        availability: 'validation_required',
        availabilityLabel: 'Siap Unduh',
        compatibilityRequirements: {
          abi: 'armeabi-v7a',
          elfClass: 'ELF32',
          elfMachineId: 40,
          minAndroidApi: 29,
        },
        summary: 'Wine 32-bit ARMv7',
        complianceNote: 'LGPL-2.1',
      },
      {
        id: 'mesa-fallback-armv7',
        name: 'System Vulkan / OpenGL ES',
        category: 'Mesa OpenGL ES',
        role: 'graphics_mesa_fallback',
        architecture: 'armeabi-v7a',
        windowsTargetArch: 'all_d3d',
        version: null,
        downloadUrl: null,
        fileSizeBytes: null,
        sha256: null,
        dependencies: [],
        license: 'MIT',
        upstreamProject: 'Mesa 3D',
        upstreamRepoUrl: 'https://gitlab.freedesktop.org/mesa/mesa',
        required: true,
        bundledInBuild: false,
        availability: 'source_configured_not_bundled',
        availabilityLabel: 'Driver Sistem',
        compatibilityRequirements: {
          abi: 'armeabi-v7a',
          elfClass: 'ELF32',
          elfMachineId: 40,
          minAndroidApi: 29,
        },
        summary: 'Backend grafis sistem Android',
        complianceNote: 'MIT',
      },
    ],
  };

  assert.equal(isManifestInstallReady(validArmv7Manifest), true);
  const missingWine = {
    ...validArmv7Manifest,
    components: validArmv7Manifest.components.map((c) =>
      c.id === 'wine-arm32' ? { ...c, downloadUrl: null, sha256: null, fileSizeBytes: null } : c
    ),
  };
  assert.equal(isManifestInstallReady(missingWine), false);
});

test('fetchGitHubReleaseManifest retries transient HTTP 503, skips prereleases when disabled, and flags ARM64-only releases', async () => {
  const listUrl = 'https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=100';
  let attempts = 0;
  const mockFetch = (async () => {
    attempts += 1;
    if (attempts === 1) {
      return new Response('Service Unavailable', { status: 503 });
    }
    return new Response(
      JSON.stringify([
        {
          tag_name: 'v1.0.0-runtime',
          draft: false,
          prerelease: true,
          assets: [
            { name: 'manifest.json', browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1.0.0-runtime/manifest.json' },
            { name: 'wine-wine-9.22-android-arm64-bionic.tar.xz', browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1.0.0-runtime/wine-wine-9.22-android-arm64-bionic.tar.xz' },
            { name: 'box64-v0.4.4-android-arm64-bionic.tar.xz', browser_download_url: 'https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1.0.0-runtime/box64-v0.4.4-android-arm64-bionic.tar.xz' },
          ],
        },
      ]),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  const res = await fetchGitHubReleaseManifest(listUrl, mockFetch, 'armeabi-v7a', {
    maxRetries: 2,
    retryDelayMs: 0,
  });
  assert.equal(attempts, 2);
  assert.equal(res.ok, false);
  assert.equal(res.errorCode, 'NOT_FOUND');
  assert.match(res.errorMessage ?? '', /ARM64/i);
  assert.match(res.errorMessage ?? '', /v1\.0\.0-runtime/);

  const noPreRes = await fetchGitHubReleaseManifest(listUrl, mockFetch, 'armeabi-v7a', {
    includePrereleases: false,
    maxRetries: 0,
    retryDelayMs: 0,
  });
  assert.equal(noPreRes.ok, false);
  assert.ok((noPreRes.diagnostics ?? []).some((d) => d.includes('prerelease dilewati: 1')));
});

test('ARMv7 smartSetupAction and Kotlin engine accept host graphics driver without requiring separate tarball', () => {
  const action = resolveSmartSetupAction({
    bridgeAvailable: true,
    targetAbi: 'armeabi-v7a',
    box64Status: 'NOT_APPLICABLE' as never,
    nativeSnapshot: {
      state: 'READY',
      canOpenRuntime: true,
      selectedGraphics: 'OPENGLES_FALLBACK',
      verifiedComponentIds: ['wine-arm32'],
      failedComponentIds: [],
      componentStates: {
        'wine-arm32': { status: 'INSTALLED', validationStatus: 'VALIDATED' },
        'mesa-fallback-armv7': { status: 'SYSTEM', validationStatus: 'SYSTEM' },
      },
    } as never,
  });
  assert.equal(action.state, 'READY_MANAGED');

  const managed = buildManagedRuntimeComponents({
    targetAbi: 'armeabi-v7a',
    box64Status: 'NOT_APPLICABLE' as never,
    box64Version: null,
    nativeSnapshot: {
      state: 'NOT_INSTALLED',
      selectedGraphics: 'OPENGLES_FALLBACK',
      verifiedComponentIds: [],
      failedComponentIds: [],
      componentStates: {
        'mesa-fallback-armv7': { status: 'SYSTEM', validationStatus: 'SYSTEM' },
      },
    } as never,
  });
  const mesaManaged = managed.find((c) => c.id === 'mesa-fallback-armv7');
  assert.equal(mesaManaged?.canDownloadIndividually, false);
  assert.equal(mesaManaged?.installStatus, 'INSTALLED');
  assert.equal(mesaManaged?.validationStatus, 'VALIDATED');

  const kt = fs.readFileSync(path.resolve('src/data/androidProject/stage14BuiltInWindowsEngine.ts'), 'utf8');
  assert.match(kt, /id = "box86-dynarec"[\s\S]{0,420}required = false/);
  assert.match(kt, /id = "mesa-fallback-armv7"[\s\S]{0,420}required = false/);
  assert.match(kt, /SYSTEM_HOST_DRIVER/);
  assert.match(kt, /systemGraphicsAvailable: Boolean = true/);
  assert.match(kt, /hasArm64OnlyAsset && !hasArmv7Asset/);
});
