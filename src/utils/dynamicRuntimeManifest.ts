import type {
  BuiltInEngineComponent,
  ComponentAvailability,
  EngineComponentRole,
} from './builtInRuntimeCatalog.ts';

export type DynamicRuntimeAbi = 'arm64-v8a' | 'armeabi-v7a';
export type RuntimeBitnessLabel = '64-bit' | '32-bit' | 'Unknown';

export interface ActualRuntimeArchitecture {
  source: 'android_native_bridge' | 'browser_preview';
  hardwareAbi: string;
  androidOsBitness: RuntimeBitnessLabel;
  applicationProcessBitness: RuntimeBitnessLabel;
  nativeRuntimeArch: DynamicRuntimeAbi | 'unsupported';
  /** Safe ABI used to pick manifests and components when previewing or running. */
  activeAbi: DynamicRuntimeAbi;
  androidApiLevel: number;
  supportedAbis: string[];
  supported32BitAbis: string[];
  supported64BitAbis: string[];
  shortLabel: 'ARM64 64-bit' | 'ARMv7 32-bit' | 'UNKNOWN' | 'Tidak Didukung';
  bottomBarLabel: string;
  manifestFileName: 'runtime-arm64.json' | 'runtime-armv7.json';
  selectedRuntimeName: string;
  componentCompatibilitySummary: string;
}

export interface DynamicManifestCompatibility {
  abi: DynamicRuntimeAbi;
  elfClass: 'ELF32' | 'ELF64';
  elfMachineId: 40 | 183;
  minAndroidApi: number;
  gpuVendor?: string;
  requiresVulkan?: boolean;
}

export interface DynamicRuntimeComponent {
  id: string;
  name: string;
  category: BuiltInEngineComponent['category'];
  role: EngineComponentRole;
  architecture: DynamicRuntimeAbi;
  /** Optional package payload ABI when different from host runtime ABI (e.g. DXVK PE DLL bundle). */
  packageAbi?: string;
  windowsTargetArch: BuiltInEngineComponent['windowsTargetArch'];
  version: string | null;
  downloadUrl: string | null;
  fileSizeBytes: number | null;
  sha256: string | null;
  dependencies: string[];
  license: BuiltInEngineComponent['license'];
  upstreamProject: string;
  upstreamRepoUrl: string;
  required: boolean;
  onlyWhenNeeded?: boolean;
  bundledInBuild: boolean;
  availability: ComponentAvailability;
  availabilityLabel: string;
  compatibilityRequirements: DynamicManifestCompatibility;
  summary: string;
  complianceNote: string;
}

export interface DynamicRuntimeManifest {
  schemaVersion: number;
  runtimeName: string;
  architecture: DynamicRuntimeAbi;
  bitness: 32 | 64;
  manifestVersion: string;
  manifestFile: 'runtime-armv7.json' | 'runtime-arm64.json';
  minSdk: number;
  publishedAt: string | null;
  repository: string;
  compatibilityRequirements: {
    minAndroidApi: number;
    requiredAbi: DynamicRuntimeAbi;
    processBitness: '32-bit' | '64-bit';
    elfClass: 'ELF32' | 'ELF64';
    elfMachine: 'EM_ARM' | 'EM_AARCH64';
    elfMachineId: 40 | 183;
    pageAlignmentBytes: 4096 | 16384;
    requiresBox64: boolean;
    notes: string;
  };
  components: DynamicRuntimeComponent[];
}

export interface ManifestLoadResult {
  ok: boolean;
  manifest: DynamicRuntimeManifest | null;
  rejectedComponents: Array<{ id: string; reason: string }>;
  error: string | null;
  sourceUrl: string;
}

export interface DependencyResolutionResult {
  valid: boolean;
  orderedIds: string[];
  missingDependencies: Array<{ componentId: string; missingDepId: string }>;
  crossAbiDependencies: Array<{ componentId: string; depId: string; depAbi: string }>;
  cycles: string[];
}

export interface PreInstallValidationResult {
  allowed: boolean;
  reasons: string[];
  checkedAbi: string;
  checkedRuntimeArch: string;
  elfCheck: 'PASSED' | 'FAILED' | 'SKIPPED_NO_BINARY';
  sha256Check: 'PASSED' | 'FAILED' | 'SKIPPED_NO_DIGEST';
  dependencyCheck: 'PASSED' | 'FAILED';
}

export interface RawRuntimeBridgePayload {
  hardwareCpuArch?: string;
  primaryAbi?: string;
  supportedAbis?: string[];
  supported32BitAbis?: string[];
  supported64BitAbis?: string[];
  appProcessIs64Bit?: boolean;
  processIs64Bit?: boolean;
  appProcessAbi?: string;
  nativeCompiledAbi?: string;
  nativePointerSizeBytes?: number;
  nativeArm32Probe?: boolean;
  nativeRuntimeArch?: string;
  sdkInt?: number;
  androidApiLevel?: number;
}

interface BridgeWindow extends Window {
  NexoraAndroidBridge?: {
    getRuntimeDeviceReportJson?: () => string;
    getAutoApkDetectionJson?: () => string;
    getRuntimeSnapshotJson?: () => string;
  };
}

const ARM64_EMBEDDED_MANIFEST: DynamicRuntimeManifest = {
  schemaVersion: 2,
  runtimeName: 'NEXORA Windows Runtime (ARM64 64-bit)',
  architecture: 'arm64-v8a',
  bitness: 64,
  manifestVersion: '2.0.0',
  manifestFile: 'runtime-arm64.json',
  minSdk: 29,
  publishedAt: null,
  repository: 'ArtProject01-newera/satu-tiga',
  compatibilityRequirements: {
    minAndroidApi: 29,
    requiredAbi: 'arm64-v8a',
    processBitness: '64-bit',
    elfClass: 'ELF64',
    elfMachine: 'EM_AARCH64',
    elfMachineId: 183,
    pageAlignmentBytes: 16384,
    requiresBox64: true,
    notes: 'Khusus perangkat Android 10+ 64-bit (arm64-v8a) dengan Process.is64Bit() = true.',
  },
  components: [
    {
      id: 'wine-arm64',
      name: 'Wine (Android ARM64 Integration)',
      category: 'Wine Engine',
      role: 'wine_layer',
      architecture: 'arm64-v8a',
      windowsTargetArch: 'x86_64',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['mesa-fallback'],
      license: 'LGPL-2.1',
      upstreamProject: 'WineHQ',
      upstreamRepoUrl: 'https://gitlab.winehq.org/wine/wine',
      required: true,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Belum Dibundel',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
      },
      summary:
        'Lapisan kompatibilitas API Windows (Win32/NT) berbasis WineHQ khusus Android arm64-v8a (ELF64 EM_AARCH64=183).',
      complianceNote:
        'LGPL-2.1: wajib atribusi WineHQ, source code lengkap, dan pemberitahuan modifikasi.',
    },
    {
      id: 'box64-dynarec',
      name: 'Box64 (x86_64 → ARM64)',
      category: 'CPU Translator',
      role: 'cpu_translation_x64',
      architecture: 'arm64-v8a',
      windowsTargetArch: 'x86_64',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['wine-arm64'],
      license: 'MIT',
      upstreamProject: 'ptitSeb / Box64',
      upstreamRepoUrl: 'https://github.com/ptitSeb/box64',
      required: true,
      onlyWhenNeeded: true,
      bundledInBuild: false,
      availability: 'validation_required',
      availabilityLabel: 'Perlu Uji Perangkat',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
      },
      summary:
        'Translator instruksi x86_64 ke ARM64 untuk menjalankan executable Windows x86_64 di dalam Wine pada Android ARM64.',
      complianceNote:
        'MIT License: wajib menyertakan hak cipta & teks izin MIT dari upstream Box64.',
    },
    {
      id: 'mesa-turnip',
      name: 'Mesa Turnip (Freedreno Vulkan)',
      category: 'Mesa Vulkan',
      role: 'graphics_turnip',
      architecture: 'arm64-v8a',
      windowsTargetArch: 'all_d3d',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: [],
      license: 'MIT',
      upstreamProject: 'Mesa 3D / Freedreno',
      upstreamRepoUrl: 'https://gitlab.freedesktop.org/mesa/mesa',
      required: false,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Khusus GPU Adreno',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
        gpuVendor: 'Qualcomm Adreno',
      },
      summary:
        'Driver Vulkan open-source untuk GPU Qualcomm Adreno. Tidak pernah dipaksakan pada GPU non-Adreno.',
      complianceNote: 'MIT License: menyertakan atribusi Mesa 3D & Freedreno.',
    },
    {
      id: 'mesa-fallback',
      name: 'Mesa / System OpenGL ES Backend',
      category: 'Mesa OpenGL ES',
      role: 'graphics_mesa_fallback',
      architecture: 'arm64-v8a',
      windowsTargetArch: 'all_d3d',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: [],
      license: 'MIT',
      upstreamProject: 'Mesa 3D / Android Vulkan-GLES',
      upstreamRepoUrl: 'https://gitlab.freedesktop.org/mesa/mesa',
      required: true,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Fallback Otomatis',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
      },
      summary:
        'Backend grafis otomatis menggunakan Vulkan sistem Android atau fallback OpenGL ES 3.0+ bila Turnip tidak didukung.',
      complianceNote: 'MIT License untuk komponen Mesa bila dibundel.',
    },
    {
      id: 'dxvk-vulkan',
      name: 'DXVK (Direct3D 9/10/11 → Vulkan)',
      category: 'Compatibility Library',
      role: 'd3d_dxvk',
      architecture: 'arm64-v8a',
      packageAbi: 'x64+x32-pe-dll',
      windowsTargetArch: 'all_d3d',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['wine-arm64', 'mesa-fallback'],
      license: 'zlib',
      upstreamProject: 'doitsujin / DXVK',
      upstreamRepoUrl: 'https://github.com/doitsujin/dxvk',
      required: false,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Butuh Vulkan 1.3',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
        requiresVulkan: true,
      },
      summary:
        'Translasi Direct3D 9/10/11 ke Vulkan. Hanya diaktifkan bila driver Vulkan perangkat memenuhi ekstensi.',
      complianceNote: 'zlib License: wajib menyertakan pemberitahuan lisensi zlib asli.',
    },
    {
      id: 'vkd3d-proton',
      name: 'VKD3D-Proton (Direct3D 12 → Vulkan)',
      category: 'Compatibility Library',
      role: 'd3d_vkd3d',
      architecture: 'arm64-v8a',
      windowsTargetArch: 'all_d3d',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['wine-arm64', 'mesa-fallback'],
      license: 'LGPL-2.1',
      upstreamProject: 'WineHQ / VKD3D-Proton',
      upstreamRepoUrl: 'https://github.com/HansKristian-Work/vkd3d-proton',
      required: false,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Opsional (Vulkan 1.3+)',
      compatibilityRequirements: {
        abi: 'arm64-v8a',
        elfClass: 'ELF64',
        elfMachineId: 183,
        minAndroidApi: 29,
        requiresVulkan: true,
      },
      summary:
        'Translasi Direct3D 12 ke Vulkan untuk perangkat ARM64 dengan driver Vulkan modern.',
      complianceNote: 'LGPL-2.1: wajib menyertakan teks lisensi LGPL-2.1 dan akses source code.',
    },
  ],
};

const ARMV7_EMBEDDED_MANIFEST: DynamicRuntimeManifest = {
  schemaVersion: 2,
  runtimeName: 'NEXORA Windows Runtime (ARMv7 32-bit)',
  architecture: 'armeabi-v7a',
  bitness: 32,
  manifestVersion: '2.0.0',
  manifestFile: 'runtime-armv7.json',
  minSdk: 29,
  publishedAt: null,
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
    notes: 'Khusus perangkat & APK ARMv7 32-bit. Tidak pernah memuat Box64 maupun binary arm64-v8a.',
  },
  components: [
    {
      id: 'wine-arm32',
      name: 'Wine 32-bit (Android ARMv7)',
      category: 'Wine Engine',
      role: 'wine_layer',
      architecture: 'armeabi-v7a',
      windowsTargetArch: 'x86',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['mesa-fallback-armv7'],
      license: 'LGPL-2.1',
      upstreamProject: 'WineHQ',
      upstreamRepoUrl: 'https://gitlab.winehq.org/wine/wine',
      required: true,
      bundledInBuild: false,
      availability: 'validation_required',
      availabilityLabel: 'ARMv7 (Menunggu Build CI)',
      compatibilityRequirements: {
        abi: 'armeabi-v7a',
        elfClass: 'ELF32',
        elfMachineId: 40,
        minAndroidApi: 29,
      },
      summary:
        'Lapisan kompatibilitas Wine 32-bit (i386 PE) khusus host armeabi-v7a (ELF32 EM_ARM=40). Belum dibundel sampai artefak Android Bionic lolos validasi CI.',
      complianceNote:
        'LGPL-2.1: wajib atribusi WineHQ, source code lengkap, dan pemberitahuan modifikasi.',
    },
    {
      id: 'box86-dynarec',
      name: 'Box86 (x86 32-bit → ARMv7)',
      category: 'CPU Translator',
      role: 'cpu_translation_x86',
      architecture: 'armeabi-v7a',
      windowsTargetArch: 'x86',
      version: null,
      downloadUrl: null,
      fileSizeBytes: null,
      sha256: null,
      dependencies: ['wine-arm32'],
      license: 'MIT',
      upstreamProject: 'ptitSeb / Box86',
      upstreamRepoUrl: 'https://github.com/ptitSeb/box86',
      required: false,
      onlyWhenNeeded: true,
      bundledInBuild: false,
      availability: 'validation_required',
      availabilityLabel: 'Kondisional (Bila Perlu x86)',
      compatibilityRequirements: {
        abi: 'armeabi-v7a',
        elfClass: 'ELF32',
        elfMachineId: 40,
        minAndroidApi: 29,
      },
      summary:
        'Translator user-space x86 32-bit ke ARMv7 (ELF32 EM_ARM=40). Hanya digunakan jika runtime memerlukan translasi instruksi x86 32-bit.',
      complianceNote:
        'MIT License: wajib menyertakan hak cipta & teks izin MIT dari upstream Box86.',
    },
    {
      id: 'mesa-fallback-armv7',
      name: 'System Vulkan / OpenGL ES 3.0+ (ARMv7)',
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
      upstreamProject: 'Mesa 3D / Android Vulkan-GLES',
      upstreamRepoUrl: 'https://gitlab.freedesktop.org/mesa/mesa',
      required: false,
      bundledInBuild: false,
      availability: 'source_configured_not_bundled',
      availabilityLabel: 'Driver Sistem / Fallback Otomatis',
      compatibilityRequirements: {
        abi: 'armeabi-v7a',
        elfClass: 'ELF32',
        elfMachineId: 40,
        minAndroidApi: 29,
      },
      summary:
        'Backend grafis otomatis 32-bit memakai Vulkan sistem Android atau fallback OpenGL ES 3.0+ perangkat ARMv7 (tidak memerlukan unduhan arsip terpisah bila Host Driver kompatibel).',
      complianceNote: 'MIT License untuk komponen Mesa bila dibundel.',
    },
  ],
};

function normalizeAbiList(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return Array.from(
    new Set(values.map((v) => String(v ?? '').trim()).filter(Boolean))
  );
}

function hasAbi(list: string[], target: string): boolean {
  const lower = target.toLowerCase();
  return list.some((entry) => entry.toLowerCase() === lower);
}

export function getManifestPathForAbi(abi: DynamicRuntimeAbi): 'runtime-arm64.json' | 'runtime-armv7.json' {
  return abi === 'armeabi-v7a' ? 'runtime-armv7.json' : 'runtime-arm64.json';
}

export function getBottomArchitectureLabel(arch: Pick<ActualRuntimeArchitecture, 'activeAbi' | 'nativeRuntimeArch'>): string {
  if (arch.nativeRuntimeArch === 'armeabi-v7a' || arch.activeAbi === 'armeabi-v7a') {
    return 'NEXORA · Android 10+ · ARMv7 32-bit';
  }
  return 'NEXORA · Android 10+ · ARM64 64-bit';
}

export function getEmbeddedManifestForAbi(abi: DynamicRuntimeAbi): DynamicRuntimeManifest {
  const source = abi === 'armeabi-v7a' ? ARMV7_EMBEDDED_MANIFEST : ARM64_EMBEDDED_MANIFEST;
  return {
    ...source,
    compatibilityRequirements: { ...source.compatibilityRequirements },
    components: source.components.map((c) => ({
      ...c,
      dependencies: [...c.dependencies],
      compatibilityRequirements: { ...c.compatibilityRequirements },
    })),
  };
}

/**
 * Resolves the real runtime architecture from explicit bridge payload inputs.
 * Separately inspects hardware ABI, Android OS bitness, application process bitness,
 * and native runtime architecture — never defaulting ARMv7 APK processes to ARM64.
 */
export function resolveActualRuntimeArchitecture(
  payload: RawRuntimeBridgePayload | null,
  source: 'android_native_bridge' | 'browser_preview'
): ActualRuntimeArchitecture {
  const supportedAbis = normalizeAbiList(payload?.supportedAbis);
  const supported32BitAbis = normalizeAbiList(payload?.supported32BitAbis);
  const supported64BitAbis = normalizeAbiList(payload?.supported64BitAbis);
  const androidApiLevel = Number(payload?.sdkInt ?? payload?.androidApiLevel ?? 0);

  const rawHardware = String(
    payload?.hardwareCpuArch ?? payload?.primaryAbi ?? supportedAbis[0] ?? ''
  ).trim();
  const hardwareAbi =
    rawHardware ||
    (supported64BitAbis.includes('arm64-v8a')
      ? 'arm64-v8a'
      : supported32BitAbis.includes('armeabi-v7a')
        ? 'armeabi-v7a'
        : 'unknown');

  const osSupports64Bit =
    hasAbi(supported64BitAbis, 'arm64-v8a') ||
    (hasAbi(supportedAbis, 'arm64-v8a') && supported64BitAbis.length > 0);
  const allAbisEmpty =
    supportedAbis.length === 0 &&
    supported32BitAbis.length === 0 &&
    supported64BitAbis.length === 0;
  const androidOsBitness: RuntimeBitnessLabel =
    allAbisEmpty
      ? 'Unknown'
      : osSupports64Bit
        ? '64-bit'
        : '32-bit';

  const compiledAbiLower = String(payload?.nativeCompiledAbi ?? '').trim().toLowerCase();
  const isCompiledArm32 =
    compiledAbiLower === 'armeabi-v7a' ||
    compiledAbiLower === 'armeabi' ||
    payload?.nativePointerSizeBytes === 4;

  const explicitProcess64 = isCompiledArm32
    ? false
    : typeof payload?.appProcessIs64Bit === 'boolean'
      ? payload.appProcessIs64Bit
      : typeof payload?.processIs64Bit === 'boolean'
        ? payload.processIs64Bit
        : null;

  const applicationProcessBitness: RuntimeBitnessLabel =
    explicitProcess64 === true
      ? '64-bit'
      : explicitProcess64 === false
        ? '32-bit'
        : allAbisEmpty
          ? 'Unknown'
          : hasAbi(supportedAbis, 'armeabi-v7a') && !osSupports64Bit
            ? '32-bit'
            : osSupports64Bit
              ? '64-bit'
              : '32-bit';

  const lowerNativeHint = String(
    payload?.nativeRuntimeArch ?? payload?.appProcessAbi ?? payload?.nativeCompiledAbi ?? ''
  ).toLowerCase();
  const lowerHw = hardwareAbi.toLowerCase();
  const supportsArmv7 =
    Boolean(payload?.nativeArm32Probe) ||
    hasAbi(supportedAbis, 'armeabi-v7a') ||
    hasAbi(supported32BitAbis, 'armeabi-v7a') ||
    lowerNativeHint.includes('armeabi-v7a') ||
    lowerNativeHint.includes('armv7') ||
    lowerHw.includes('armeabi-v7a') ||
    lowerHw.includes('armv7');

  let nativeRuntimeArch: DynamicRuntimeAbi | 'unsupported';
  if (source === 'android_native_bridge') {
    if (isCompiledArm32 || lowerNativeHint === 'armeabi-v7a' || applicationProcessBitness === '32-bit') {
      nativeRuntimeArch = supportsArmv7 ? 'armeabi-v7a' : 'unsupported';
    } else if (osSupports64Bit && applicationProcessBitness === '64-bit') {
      nativeRuntimeArch = 'arm64-v8a';
    } else if (supportsArmv7) {
      nativeRuntimeArch = 'armeabi-v7a';
    } else {
      nativeRuntimeArch = 'unsupported';
    }
  } else {
    // Browser preview hint only — never coerce unknown ABI to ARM64.
    if (
      lowerHw.includes('armv7') ||
      lowerHw.includes('armv8l') ||
      lowerHw.includes('armeabi-v7a') ||
      lowerHw.includes('arm32')
    ) {
      nativeRuntimeArch = 'armeabi-v7a';
    } else if (
      lowerHw.includes('aarch64') ||
      lowerHw.includes('arm64') ||
      lowerHw.includes('armv9') ||
      (lowerHw.includes('armv8') && !lowerHw.includes('armv8l'))
    ) {
      nativeRuntimeArch = 'arm64-v8a';
    } else {
      nativeRuntimeArch = 'unsupported';
    }
  }

  const activeAbi: DynamicRuntimeAbi =
    nativeRuntimeArch === 'armeabi-v7a' ? 'armeabi-v7a' : 'arm64-v8a';
  const manifestFileName = getManifestPathForAbi(activeAbi);
  const shortLabel =
    nativeRuntimeArch === 'unsupported'
      ? allAbisEmpty
        ? 'UNKNOWN'
        : 'Tidak Didukung'
      : activeAbi === 'armeabi-v7a'
        ? 'ARMv7 32-bit'
        : 'ARM64 64-bit';

  const selectedRuntimeName =
    nativeRuntimeArch === 'unsupported'
      ? allAbisEmpty
        ? 'ABI Belum Terdeteksi (UNKNOWN — perlu pemeriksaan ulang)'
        : 'Tidak Didukung'
      : activeAbi === 'armeabi-v7a'
        ? 'NEXORA ARMv7 32-bit Runtime (Wine 32-bit / Box86 opsional)'
        : 'NEXORA ARM64 64-bit Runtime (Wine ARM64 / Box64)';

  const componentCompatibilitySummary =
    activeAbi === 'armeabi-v7a'
      ? 'Hanya armeabi-v7a (ELF32 EM_ARM=40); Box64 & ARM64 diblokir.'
      : 'Hanya arm64-v8a (ELF64 EM_AARCH64=183); komponen ARMv7 32-bit dipisahkan.';

  return {
    source,
    hardwareAbi,
    androidOsBitness,
    applicationProcessBitness,
    nativeRuntimeArch,
    activeAbi,
    androidApiLevel,
    supportedAbis,
    supported32BitAbis,
    supported64BitAbis,
    shortLabel,
    bottomBarLabel:
      nativeRuntimeArch === 'unsupported'
        ? 'NEXORA · Android 10+ · ABI Tidak Didukung'
        : getBottomArchitectureLabel({ activeAbi, nativeRuntimeArch }),
    manifestFileName,
    selectedRuntimeName,
    componentCompatibilitySummary,
  };
}

/**
 * Reads actual device/process architecture from Android native bridge when available.
 */
export function detectActualRuntimeArchitecture(
  overrideAbi?: DynamicRuntimeAbi | null
): ActualRuntimeArchitecture {
  let base: ActualRuntimeArchitecture;
  const win = typeof window !== 'undefined' ? (window as BridgeWindow) : undefined;
  const bridge = win?.NexoraAndroidBridge;

  let parsed: RawRuntimeBridgePayload | null = null;
  let source: 'android_native_bridge' | 'browser_preview' = 'browser_preview';

  if (bridge?.getRuntimeDeviceReportJson) {
    try {
      const report = JSON.parse(bridge.getRuntimeDeviceReportJson()) as RawRuntimeBridgePayload;
      if (report && typeof report === 'object') {
        parsed = report;
        source = 'android_native_bridge';
      }
    } catch {
      // Fall through to getAutoApkDetectionJson.
    }
  }

  if (!parsed && bridge?.getAutoApkDetectionJson) {
    try {
      const report = JSON.parse(bridge.getAutoApkDetectionJson()) as RawRuntimeBridgePayload;
      if (report && typeof report === 'object') {
        parsed = report;
        source = 'android_native_bridge';
      }
    } catch {
      // Fall through to browser preview hint.
    }
  }

  if (!parsed) {
    const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
    const platform = typeof navigator !== 'undefined' ? navigator.platform : '';
    const combined = `${platform} ${ua}`;
    let hint = platform || 'browser-preview';
    if (/armv7|armv8l|armeabi-v7a|arm32/i.test(combined)) hint = 'armeabi-v7a';
    else if (/aarch64|arm64|armv9|armv8(?!l)/i.test(combined)) hint = 'arm64-v8a';
    parsed = {
      hardwareCpuArch: hint,
      supportedAbis: [],
      supported32BitAbis: [],
      supported64BitAbis: [],
    };
  }

  base = resolveActualRuntimeArchitecture(parsed, source);

  if (overrideAbi && overrideAbi !== base.activeAbi) {
    const manifestFileName = getManifestPathForAbi(overrideAbi);
    return {
      ...base,
      activeAbi: overrideAbi,
      nativeRuntimeArch: overrideAbi,
      shortLabel: overrideAbi === 'armeabi-v7a' ? 'ARMv7 32-bit' : 'ARM64 64-bit',
      bottomBarLabel: getBottomArchitectureLabel({
        activeAbi: overrideAbi,
        nativeRuntimeArch: overrideAbi,
      }),
      manifestFileName,
      selectedRuntimeName:
        overrideAbi === 'armeabi-v7a'
          ? 'NEXORA ARMv7 32-bit Runtime (Wine 32-bit / Box86 opsional)'
          : 'NEXORA ARM64 64-bit Runtime (Wine ARM64 / Box64)',
      componentCompatibilitySummary:
        overrideAbi === 'armeabi-v7a'
          ? 'Hanya armeabi-v7a (ELF32 EM_ARM=40); Box64 & ARM64 diblokir.'
          : 'Hanya arm64-v8a (ELF64 EM_AARCH64=183); komponen ARMv7 32-bit dipisahkan.',
    };
  }

  return base;
}

/**
 * Formats the exact 6 required [ARCH] debug log lines.
 */
export function formatArchDebugLogs(
  arch: ActualRuntimeArchitecture,
  manifest?: DynamicRuntimeManifest | null
): string[] {
  const manifestLabel = manifest?.manifestFile ?? arch.manifestFileName;
  const compatLabel = manifest
    ? `${manifest.components.length}/${manifest.components.length} compatible (${manifest.architecture}) — ${arch.componentCompatibilitySummary}`
    : arch.componentCompatibilitySummary;

  return [
    `[ARCH] Hardware ABI: ${arch.hardwareAbi}${arch.supportedAbis.length ? ` (${arch.supportedAbis.join(', ')})` : ''}`,
    `[ARCH] Android OS: ${arch.androidOsBitness}${arch.androidApiLevel > 0 ? ` (API ${arch.androidApiLevel})` : ''}`,
    `[ARCH] Application Bitness: ${arch.applicationProcessBitness}`,
    `[ARCH] Selected Runtime: ${arch.selectedRuntimeName}`,
    `[ARCH] Manifest: ${manifestLabel}`,
    `[ARCH] Component Compatibility: ${compatLabel}`,
  ];
}

function isBox64Component(comp: { id?: string; name?: string; role?: string }): boolean {
  const id = String(comp.id ?? '').toLowerCase();
  const name = String(comp.name ?? '').toLowerCase();
  const role = String(comp.role ?? '').toLowerCase();
  return id.includes('box64') || name.includes('box64') || role === 'cpu_translation_x64';
}

export function isComponentCompatibleWithAbi(
  component: Pick<DynamicRuntimeComponent, 'id' | 'name' | 'role' | 'architecture'>,
  targetAbi: DynamicRuntimeAbi
): { compatible: boolean; reason: string } {
  if (targetAbi === 'armeabi-v7a') {
    const idLower = String(component.id ?? '').toLowerCase();
    const nameLower = String(component.name ?? '').toLowerCase();
    if (isBox64Component(component)) {
      return {
        compatible: false,
        reason: 'Box64 (x86_64 → ARM64) tidak kompatibel dengan APK/runtime ARMv7 32-bit.',
      };
    }
    if (idLower.includes('wine-arm64') || nameLower.includes('wine arm64') || idLower.includes('arm64')) {
      return {
        compatible: false,
        reason: 'Komponen ARM64 tidak pernah boleh dimuat pada APK/runtime ARMv7 32-bit.',
      };
    }
  }
  if (component.architecture !== targetAbi) {
    return {
      compatible: false,
      reason: `ABI komponen (${component.architecture}) tidak cocok dengan runtime aktif (${targetAbi}).`,
    };
  }
  return { compatible: true, reason: `Kompatibel dengan ${targetAbi}.` };
}

export function parseAndFilterDynamicManifest(
  raw: unknown,
  expectedAbi: DynamicRuntimeAbi,
  sourceUrl: string
): ManifestLoadResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {
      ok: false,
      manifest: null,
      rejectedComponents: [],
      error: `Manifest ${getManifestPathForAbi(expectedAbi)} bukan objek JSON valid.`,
      sourceUrl,
    };
  }

  const obj = raw as Record<string, unknown>;
  const manifestArch = String(obj.architecture ?? '').trim();
  if (manifestArch !== expectedAbi) {
    return {
      ok: false,
      manifest: null,
      rejectedComponents: [],
      error: `Manifest ditolak: arsitektur manifest "${manifestArch || 'unknown'}" tidak cocok dengan runtime aktif "${expectedAbi}".`,
      sourceUrl,
    };
  }

  const rawComponents = Array.isArray(obj.components) ? obj.components : null;
  if (!rawComponents) {
    return {
      ok: false,
      manifest: null,
      rejectedComponents: [],
      error: 'Manifest tidak memiliki array components.',
      sourceUrl,
    };
  }

  const accepted: DynamicRuntimeComponent[] = [];
  const rejectedComponents: Array<{ id: string; reason: string }> = [];

  for (const item of rawComponents) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
    const c = item as Partial<DynamicRuntimeComponent>;
    const id = String(c.id ?? '').trim();
    const name = String(c.name ?? id).trim();
    const arch = String(c.architecture ?? '').trim() as DynamicRuntimeAbi;
    const role = (c.role ?? 'wine_layer') as EngineComponentRole;
    if (!id) continue;

    const compat = isComponentCompatibleWithAbi({ id, name, role, architecture: arch }, expectedAbi);
    if (!compat.compatible) {
      rejectedComponents.push({ id, reason: compat.reason });
      continue;
    }

    const rawUrl = typeof c.downloadUrl === 'string' && c.downloadUrl.trim() ? c.downloadUrl.trim() : null;
    if (rawUrl !== null && !rawUrl.toLowerCase().startsWith('https://')) {
      rejectedComponents.push({
        id,
        reason: 'URL unduhan komponen wajib menggunakan HTTPS.',
      });
      continue;
    }
    const rawSha = typeof c.sha256 === 'string' && c.sha256.trim() ? c.sha256.trim().toLowerCase() : null;
    if (rawSha !== null && (!/^[0-9a-f]{64}$/.test(rawSha) || new Set(rawSha).size <= 1)) {
      rejectedComponents.push({
        id,
        reason: 'Checksum SHA-256 tidak valid atau merupakan placeholder.',
      });
      continue;
    }

    accepted.push({
      id,
      name,
      category: c.category ?? 'Native Dependency',
      role,
      architecture: expectedAbi,
      ...(typeof c.packageAbi === 'string' && c.packageAbi.trim()
        ? { packageAbi: c.packageAbi.trim() }
        : {}),
      windowsTargetArch: c.windowsTargetArch ?? (expectedAbi === 'armeabi-v7a' ? 'x86' : 'x86_64'),
      version: typeof c.version === 'string' && c.version.trim() ? c.version.trim() : null,
      downloadUrl: typeof c.downloadUrl === 'string' && c.downloadUrl.trim() ? c.downloadUrl.trim() : null,
      fileSizeBytes:
        typeof c.fileSizeBytes === 'number' && Number.isFinite(c.fileSizeBytes) && c.fileSizeBytes > 0
          ? Math.round(c.fileSizeBytes)
          : null,
      sha256: typeof c.sha256 === 'string' && c.sha256.trim() ? c.sha256.trim().toLowerCase() : null,
      dependencies: Array.isArray(c.dependencies)
        ? c.dependencies.map((d) => String(d).trim()).filter(Boolean)
        : [],
      license: c.license ?? 'MIT',
      upstreamProject: String(c.upstreamProject ?? 'Upstream'),
      upstreamRepoUrl: String(c.upstreamRepoUrl ?? ''),
      required: Boolean(c.required),
      onlyWhenNeeded: Boolean(c.onlyWhenNeeded),
      bundledInBuild: Boolean(c.bundledInBuild),
      availability: c.availability ?? 'source_configured_not_bundled',
      availabilityLabel: String(c.availabilityLabel ?? 'Belum Dibundel'),
      compatibilityRequirements: c.compatibilityRequirements ?? {
        abi: expectedAbi,
        elfClass: expectedAbi === 'armeabi-v7a' ? 'ELF32' : 'ELF64',
        elfMachineId: expectedAbi === 'armeabi-v7a' ? 40 : 183,
        minAndroidApi: 29,
      },
      summary: String(c.summary ?? ''),
      complianceNote: String(c.complianceNote ?? ''),
    });
  }

  return {
    ok: true,
    manifest: {
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 2,
      runtimeName: String(obj.runtimeName ?? `NEXORA Windows Runtime (${expectedAbi})`),
      architecture: expectedAbi,
      bitness: expectedAbi === 'armeabi-v7a' ? 32 : 64,
      manifestVersion: String(obj.manifestVersion ?? '2.0.0'),
      manifestFile: getManifestPathForAbi(expectedAbi),
      minSdk: typeof obj.minSdk === 'number' ? obj.minSdk : 29,
      publishedAt: typeof obj.publishedAt === 'string' ? obj.publishedAt : null,
      repository: String(obj.repository ?? 'ArtProject01-newera/satu-tiga'),
      compatibilityRequirements:
        (obj.compatibilityRequirements as DynamicRuntimeManifest['compatibilityRequirements']) ??
        getEmbeddedManifestForAbi(expectedAbi).compatibilityRequirements,
      components: accepted,
    },
    rejectedComponents,
    error: null,
    sourceUrl,
  };
}

/**
 * Honestly checks whether a single manifest component has complete downloadable metadata.
 * Entries with null downloadUrl, sha256, or fileSizeBytes are catalog placeholders only.
 */
export function isManifestComponentInstallReady(comp: DynamicRuntimeComponent): boolean {
  const hasHttpsUrl =
    typeof comp.downloadUrl === 'string' && comp.downloadUrl.toLowerCase().startsWith('https://');
  const hasValidSha =
    typeof comp.sha256 === 'string' &&
    /^[0-9a-f]{64}$/i.test(comp.sha256) &&
    new Set(comp.sha256.toLowerCase()).size > 1;
  const hasSize =
    typeof comp.fileSizeBytes === 'number' &&
    Number.isFinite(comp.fileSizeBytes) &&
    comp.fileSizeBytes > 0;
  return hasHttpsUrl && hasValidSha && hasSize;
}

/**
 * Checks whether all required (non-optional) components in a manifest are genuinely install-ready.
 */
export function isManifestInstallReady(manifest: DynamicRuntimeManifest | null | undefined): boolean {
  if (!manifest || !Array.isArray(manifest.components) || manifest.components.length === 0) {
    return false;
  }
  const required = manifest.components.filter(
    (c) => c.required && !c.onlyWhenNeeded && !SYSTEM_BACKEND_COMPONENT_IDS.has(c.id)
  );
  if (required.length === 0) return false;
  return required.every(isManifestComponentInstallReady);
}

/**
 * Strictly loads ONLY the manifest matching the requested ABI:
 * - armeabi-v7a => /runtime-armv7.json (NEVER fetches runtime-arm64.json)
 * - arm64-v8a   => /runtime-arm64.json
 */
export async function loadRuntimeManifestForAbi(
  abi: DynamicRuntimeAbi,
  fetchImpl: typeof fetch = fetch
): Promise<ManifestLoadResult> {
  const fileName = getManifestPathForAbi(abi);
  const url = `/${fileName}`;
  try {
    const res = await fetchImpl(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) {
      return {
        ok: false,
        manifest: null,
        rejectedComponents: [],
        error: `Gagal memuat ${fileName} (HTTP ${res.status}).`,
        sourceUrl: url,
      };
    }
    const json = (await res.json()) as unknown;
    return parseAndFilterDynamicManifest(json, abi, url);
  } catch (err) {
    return {
      ok: false,
      manifest: null,
      rejectedComponents: [],
      error: err instanceof Error ? err.message : `Gagal membaca ${fileName}.`,
      sourceUrl: url,
    };
  }
}

/**
 * Resolves component dependencies in topological install order, rejecting missing,
 * cross-ABI, or cyclic dependency graphs.
 */
export function resolveManifestDependencies(
  manifest: DynamicRuntimeManifest,
  targetIds?: readonly string[]
): DependencyResolutionResult {
  const byId = new Map<string, DynamicRuntimeComponent>();
  for (const c of manifest.components) {
    byId.set(c.id, c);
  }

  const missingDependencies: Array<{ componentId: string; missingDepId: string }> = [];
  const crossAbiDependencies: Array<{ componentId: string; depId: string; depAbi: string }> = [];
  const cycles: string[] = [];
  const orderedIds: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();

  const roots =
    targetIds && targetIds.length > 0
      ? targetIds.filter((id) => id.trim().length > 0)
      : manifest.components.map((c) => c.id);

  const visit = (id: string, stack: string[]) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      cycles.push([...stack, id].join(' -> '));
      return;
    }
    const comp = byId.get(id);
    if (!comp) return;
    visiting.add(id);

    for (const depId of comp.dependencies) {
      const dep = byId.get(depId);
      if (!dep) {
        missingDependencies.push({ componentId: id, missingDepId: depId });
        continue;
      }
      if (dep.architecture !== manifest.architecture) {
        crossAbiDependencies.push({
          componentId: id,
          depId,
          depAbi: dep.architecture,
        });
        continue;
      }
      visit(depId, [...stack, id]);
    }

    visiting.delete(id);
    visited.add(id);
    orderedIds.push(id);
  };

  for (const id of roots) {
    if (!byId.has(id)) {
      missingDependencies.push({ componentId: id, missingDepId: id });
      continue;
    }
    visit(id, []);
  }

  return {
    valid:
      missingDependencies.length === 0 &&
      crossAbiDependencies.length === 0 &&
      cycles.length === 0,
    orderedIds,
    missingDependencies,
    crossAbiDependencies,
    cycles,
  };
}

function constantTimeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function verifyElfHeaderForAbi(
  bytes: Uint8Array,
  expectedAbi: DynamicRuntimeAbi
): { ok: boolean; reason: string } {
  if (bytes.byteLength < 20) {
    return { ok: false, reason: 'Header ELF terlalu pendek (< 20 byte).' };
  }
  const isElf =
    bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46;
  if (!isElf) {
    return { ok: false, reason: 'Berkas bukan binary ELF yang valid.' };
  }
  const elfClass = bytes[4];
  const elfData = bytes[5];
  const machine = bytes[18] | (bytes[19] << 8);

  if (elfData !== 1) {
    return { ok: false, reason: 'Endianness ELF harus little-endian.' };
  }

  if (expectedAbi === 'armeabi-v7a') {
    if (elfClass !== 1 || machine !== 40) {
      return {
        ok: false,
        reason: `Binary ditolak untuk ARMv7: terdeteksi class=${elfClass} machine=${machine}, wajib ELF32 (1) EM_ARM (40).`,
      };
    }
    return { ok: true, reason: 'ELF32 EM_ARM (40) valid.' };
  }

  if (elfClass !== 2 || machine !== 183) {
    return {
      ok: false,
      reason: `Binary ditolak untuk ARM64: terdeteksi class=${elfClass} machine=${machine}, wajib ELF64 (2) EM_AARCH64 (183).`,
    };
  }
  return { ok: true, reason: 'ELF64 EM_AARCH64 (183) valid.' };
}

/**
 * Full pre-installation security & ABI gate:
 * - Library/component ABI must match active runtime ABI
 * - Runtime architecture must match manifest architecture
 * - Box64 is strictly rejected on ARMv7
 * - SHA-256 verified in constant time when provided
 * - All dependencies must exist in manifest & match ABI
 * - ELF header checked against EM_ARM (40) / EM_AARCH64 (183) when binary bytes provided
 */
export function validateComponentBeforeInstall(params: {
  component: DynamicRuntimeComponent;
  activeArch: ActualRuntimeArchitecture;
  manifest: DynamicRuntimeManifest;
  elfHeaderBytes?: Uint8Array;
  computedSha256?: string;
}): PreInstallValidationResult {
  const { component, activeArch, manifest, elfHeaderBytes, computedSha256 } = params;
  const reasons: string[] = [];

  if (activeArch.nativeRuntimeArch === 'unsupported') {
    reasons.push('Arsitektur perangkat/aplikasi tidak didukung.');
  }
  if (manifest.architecture !== activeArch.activeAbi) {
    reasons.push(
      `Manifest (${manifest.architecture}) tidak cocok dengan runtime aktif (${activeArch.activeAbi}).`
    );
  }
  const compat = isComponentCompatibleWithAbi(component, activeArch.activeAbi);
  if (!compat.compatible) {
    reasons.push(compat.reason);
  }

  const depResult = resolveManifestDependencies(manifest, [component.id]);
  if (!depResult.valid) {
    if (depResult.missingDependencies.length > 0) {
      reasons.push(
        `Dependency hilang: ${depResult.missingDependencies.map((d) => d.missingDepId).join(', ')}.`
      );
    }
    if (depResult.crossAbiDependencies.length > 0) {
      reasons.push(
        `Dependency lintas-ABI ditolak: ${depResult.crossAbiDependencies.map((d) => `${d.depId} (${d.depAbi})`).join(', ')}.`
      );
    }
    if (depResult.cycles.length > 0) {
      reasons.push(`Siklus dependency terdeteksi: ${depResult.cycles.join('; ')}.`);
    }
  }

  let sha256Check: PreInstallValidationResult['sha256Check'] = 'SKIPPED_NO_DIGEST';
  if (component.sha256 || computedSha256) {
    const expected = (component.sha256 ?? '').trim().toLowerCase();
    const actual = (computedSha256 ?? '').trim().toLowerCase();
    if (
      !/^[0-9a-f]{64}$/.test(expected) ||
      !/^[0-9a-f]{64}$/.test(actual) ||
      /^(.)\1{63}$/.test(expected) ||
      /^(.)\1{63}$/.test(actual)
    ) {
      sha256Check = 'FAILED';
      reasons.push('Verifikasi SHA-256 gagal: format digest tidak valid atau placeholder.');
    } else if (!constantTimeHexEquals(expected, actual)) {
      sha256Check = 'FAILED';
      reasons.push('Verifikasi SHA-256 gagal: digest tidak cocok dengan manifest resmi.');
    } else {
      sha256Check = 'PASSED';
    }
  }

  let elfCheck: PreInstallValidationResult['elfCheck'] = 'SKIPPED_NO_BINARY';
  if (elfHeaderBytes) {
    const elfRes = verifyElfHeaderForAbi(elfHeaderBytes, activeArch.activeAbi);
    if (elfRes.ok) {
      elfCheck = 'PASSED';
    } else {
      elfCheck = 'FAILED';
      reasons.push(elfRes.reason);
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
    checkedAbi: component.architecture,
    checkedRuntimeArch: activeArch.activeAbi,
    elfCheck,
    sha256Check,
    dependencyCheck: depResult.valid ? 'PASSED' : 'FAILED',
  };
}

export const RUNTIME_COMPONENT_ALIASES: Record<string, readonly string[]> = {
  'mesa-turnip': ['mesa-turnip-adreno'],
  'mesa-turnip-adreno': ['mesa-turnip'],
};

/** Components with no standalone CI tarball published by .github/workflows/build-runtime.yml. */
const SYSTEM_BACKEND_COMPONENT_IDS = new Set(['mesa-fallback', 'mesa-fallback-armv7']);
const CI_NOT_BUILT_COMPONENT_IDS = new Set(['vkd3d-proton']);

export function getComponentAliases(componentId: string): readonly string[] {
  return RUNTIME_COMPONENT_ALIASES[componentId] ?? [];
}

export interface DependencyTreeComponentState {
  version?: string | null;
  status?: string;
  validationStatus?: string;
}

export type DependencyTreeDisplayBadge =
  | 'INSTALLED'
  | 'SYSTEM'
  | 'CI PENDING'
  | 'OPTIONAL · NOT INSTALLED'
  | 'NOT AVAILABLE'
  | 'NOT INSTALLED'
  | 'FAILED';

export interface DependencyTreeNode {
  id: string;
  name: string;
  architecture: DynamicRuntimeAbi;
  packageAbi?: string;
  required: boolean;
  installedVersion: string | null;
  availableVersion: string | null;
  hasOfficialArtifact: boolean;
  status: 'INSTALLED' | 'FAILED' | 'NOT INSTALLED';
  displayBadge: DependencyTreeDisplayBadge;
  missingDependencies: string[];
  children: DependencyTreeNode[];
  isCycle?: boolean;
  isMissing?: boolean;
  isOptional?: boolean;
  isSystemBackend?: boolean;
  isCiPending?: boolean;
  matchedId?: string | null;
  reasonNote?: string | null;
}

export interface DependencyTreeReport {
  architecture: DynamicRuntimeAbi;
  manifestFile: 'runtime-arm64.json' | 'runtime-armv7.json';
  valid: boolean;
  orderedIds: string[];
  missingDependencies: Array<{ componentId: string; missingDepId: string }>;
  crossAbiDependencies: Array<{ componentId: string; depId: string; depAbi: string }>;
  cycles: string[];
  roots: DependencyTreeNode[];
  nodes: DependencyTreeNode[];
}

/**
 * Builds a recursive dependency tree and deterministic topological install order
 * directly from a runtime manifest and actual verified/failed component IDs.
 * Supports canonical CI alias matching (e.g. mesa-turnip <-> mesa-turnip-adreno)
 * without ever faking INSTALLED for unverified or missing binaries.
 */
export function buildDependencyTree(
  manifest: DynamicRuntimeManifest,
  options?: {
    verifiedIds?: readonly string[];
    failedIds?: readonly string[];
    installedVersions?: Record<string, string | null | undefined>;
    componentStates?: Record<string, DependencyTreeComponentState | undefined>;
  }
): DependencyTreeReport {
  const verified = new Set(options?.verifiedIds ?? []);
  const failed = new Set(options?.failedIds ?? []);
  const installedVersions = options?.installedVersions ?? {};
  const componentStates = options?.componentStates ?? {};
  const resolution = resolveManifestDependencies(manifest);
  const byId = new Map<string, DynamicRuntimeComponent>();
  for (const c of manifest.components) byId.set(c.id, c);

  const referenced = new Set<string>();
  for (const c of manifest.components) {
    for (const d of c.dependencies) referenced.add(d);
  }

  const findCandidateMatch = (
    compId: string,
    predicate: (candidateId: string) => boolean
  ): string | null => {
    const candidates = [compId, ...getComponentAliases(compId)];
    return candidates.find((cid) => predicate(cid)) ?? null;
  };

  const resolveInstalledVersion = (compId: string, matchedId: string | null): string | null => {
    const candidates = [
      ...(matchedId ? [matchedId] : []),
      compId,
      ...getComponentAliases(compId),
    ];
    for (const cid of candidates) {
      const explicit = installedVersions[cid];
      if (typeof explicit === 'string' && explicit.trim().length > 0) return explicit.trim();
      const fromState = componentStates[cid]?.version;
      if (typeof fromState === 'string' && fromState.trim().length > 0) return fromState.trim();
    }
    return null;
  };

  const buildReasonNote = (
    comp: DynamicRuntimeComponent,
    status: DependencyTreeNode['status'],
    matchedId: string | null,
    hasOfficialArtifact: boolean
  ): string | null => {
    if (status === 'INSTALLED') {
      if (matchedId && matchedId !== comp.id) {
        return `Terdeteksi lewat ID rilis CI: ${matchedId}`;
      }
      return null;
    }
    if (status === 'FAILED') {
      return 'Verifikasi atau instalasi komponen gagal.';
    }
    if (SYSTEM_BACKEND_COMPONENT_IDS.has(comp.id)) {
      return 'Backend sistem Android (Vulkan / GLES 3.0+); tidak ada arsip CI terpisah.';
    }
    if (CI_NOT_BUILT_COMPONENT_IDS.has(comp.id)) {
      return 'Opsional (D3D12→Vulkan); belum dibangun di workflow CI.';
    }
    if (comp.id === 'dxvk-vulkan') {
      return 'Opsional (D3D9/10/11→Vulkan); tidak diunduh otomatis saat install wajib.';
    }
    if (comp.id === 'mesa-turnip') {
      return 'Opsional (khusus GPU Qualcomm Adreno / alias mesa-turnip-adreno).';
    }
    if (!comp.required && !hasOfficialArtifact) {
      return 'Opsional; belum ada rilis artifact di manifest.';
    }
    if (!comp.required) {
      return 'Opsional; hanya dipasang saat dibutuhkan.';
    }
    if (!hasOfficialArtifact) {
      return 'Belum ada artifact CI pada manifest lokal.';
    }
    return null;
  };

  const buildNode = (id: string, stack: Set<string>): DependencyTreeNode => {
    const comp = byId.get(id);
    if (!comp) {
      return {
        id,
        name: id,
        architecture: manifest.architecture,
        required: true,
        installedVersion: null,
        availableVersion: null,
        hasOfficialArtifact: false,
        status: 'FAILED',
        displayBadge: 'FAILED',
        missingDependencies: [id],
        children: [],
        isMissing: true,
      };
    }
    const isSystemBackend = SYSTEM_BACKEND_COMPONENT_IDS.has(comp.id);
    const isCiPending = CI_NOT_BUILT_COMPONENT_IDS.has(comp.id);
    const hasOfficialArtifact = Boolean(
      comp.downloadUrl && comp.sha256 && (comp.fileSizeBytes ?? 0) > 0
    );
    if (stack.has(id)) {
      return {
        id: comp.id,
        name: comp.name,
        architecture: comp.architecture,
        ...(comp.packageAbi ? { packageAbi: comp.packageAbi } : {}),
        required: comp.required,
        installedVersion: resolveInstalledVersion(comp.id, null),
        availableVersion: comp.version,
        hasOfficialArtifact,
        status: 'FAILED',
        displayBadge: 'FAILED',
        missingDependencies: [],
        children: [],
        isCycle: true,
        isOptional: !comp.required,
        isSystemBackend,
        isCiPending,
      };
    }
    const nextStack = new Set(stack);
    nextStack.add(id);
    const children = comp.dependencies.map((depId) => buildNode(depId, nextStack));
    const missingDependencies = comp.dependencies.filter((depId) => !byId.has(depId));

    const failedMatch = findCandidateMatch(comp.id, (cid) => failed.has(cid));
    const verifiedMatch = findCandidateMatch(comp.id, (cid) => verified.has(cid));
    const validatedStateMatch = findCandidateMatch(comp.id, (cid) => {
      const rec = componentStates[cid];
      return rec?.status === 'INSTALLED' && rec?.validationStatus === 'VALIDATED';
    });
    const matchedId = failedMatch ?? verifiedMatch ?? validatedStateMatch;

    const status: DependencyTreeNode['status'] = failedMatch
      ? 'FAILED'
      : verifiedMatch || validatedStateMatch
        ? 'INSTALLED'
        : 'NOT INSTALLED';

    const displayBadge: DependencyTreeDisplayBadge =
      status === 'FAILED'
        ? 'FAILED'
        : status === 'INSTALLED'
          ? 'INSTALLED'
          : isSystemBackend
            ? 'SYSTEM'
            : isCiPending && !hasOfficialArtifact
              ? 'CI PENDING'
              : !comp.required
                ? 'OPTIONAL · NOT INSTALLED'
                : !hasOfficialArtifact
                  ? 'NOT AVAILABLE'
                  : 'NOT INSTALLED';

    return {
      id: comp.id,
      name: comp.name,
      architecture: comp.architecture,
      ...(comp.packageAbi ? { packageAbi: comp.packageAbi } : {}),
      required: comp.required,
      installedVersion: resolveInstalledVersion(comp.id, matchedId),
      availableVersion: comp.version,
      hasOfficialArtifact,
      status,
      displayBadge,
      missingDependencies,
      children,
      isOptional: !comp.required,
      isSystemBackend,
      isCiPending,
      matchedId: matchedId && matchedId !== comp.id ? matchedId : null,
      reasonNote: buildReasonNote(comp, status, matchedId, hasOfficialArtifact),
    };
  };

  const rootIds = manifest.components
    .map((c) => c.id)
    .filter((id) => !referenced.has(id));
  const roots = (rootIds.length > 0 ? rootIds : manifest.components.map((c) => c.id)).map((id) =>
    buildNode(id, new Set())
  );
  const nodes = resolution.orderedIds
    .map((id) => byId.get(id))
    .filter((c): c is DynamicRuntimeComponent => Boolean(c))
    .map((c) => buildNode(c.id, new Set()));

  return {
    architecture: manifest.architecture,
    manifestFile: manifest.manifestFile,
    valid: resolution.valid,
    orderedIds: resolution.orderedIds,
    missingDependencies: resolution.missingDependencies,
    crossAbiDependencies: resolution.crossAbiDependencies,
    cycles: resolution.cycles,
    roots,
    nodes,
  };
}

export function toBuiltInEngineComponents(
  manifest: DynamicRuntimeManifest
): BuiltInEngineComponent[] {
  return manifest.components.map((c) => ({
    id: c.id,
    name: c.name,
    category: c.category,
    version: c.version,
    role: c.role,
    upstreamProject: c.upstreamProject,
    upstreamRepoUrl: c.upstreamRepoUrl,
    license: c.license,
    androidAbi: c.architecture,
    windowsTargetArch: c.windowsTargetArch,
    required: c.required,
    bundledInBuild: c.bundledInBuild,
    fileSizeBytes: c.fileSizeBytes,
    bundledAssetPath: null,
    releaseArtifactUrl: c.downloadUrl,
    verifiedSha256: c.sha256,
    availability: c.availability,
    availabilityLabel: c.availabilityLabel,
    summary: c.summary,
    complianceNote: c.complianceNote,
  }));
}
