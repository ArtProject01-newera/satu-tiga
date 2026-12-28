export type RuntimeTargetAbi = 'arm64-v8a' | 'armeabi-v7a';
export type RuntimeSelectionMode = 'AUTO' | 'MANUAL';

export type DualArchStatus =
  | 'SUPPORTED_ARM64'
  | 'SUPPORTED_ARMV7'
  | 'PARTIALLY_SUPPORTED'
  | 'UNSUPPORTED_ARCHITECTURE';

export type ManagedRuntimeLifecycleStatus =
  | 'RUNTIME_NOT_INSTALLED'
  | 'INSTALLATION_COMPLETE'
  | 'RUNTIME_VERIFICATION_FAILED'
  | 'PARTIALLY_SUPPORTED'
  | 'UNSUPPORTED_ARCHITECTURE';

export type DualArchUiStatus = DualArchStatus | ManagedRuntimeLifecycleStatus;

export type GraphicsBackendType =
  | 'VULKAN_TURNIP'
  | 'VULKAN_SYSTEM'
  | 'OPENGL_ES'
  | 'MESA_ZINK_FALLBACK'
  | 'SOFTWARE_FALLBACK'
  | 'UNAVAILABLE';

export interface GraphicsEvaluation {
  openGlEsLabel: string;
  vulkanAvailable: boolean;
  vulkanApiVersion: number;
  isAdreno: boolean;
  isSoftwareRenderer: boolean;
  turnipVerified: boolean;
  recommendedBackend: GraphicsBackendType;
  supportedBackends: GraphicsBackendType[];
  reason: string;
}

export interface DeviceDetectionInput {
  hardwareCpuArch: string;
  supportedAbis: string[];
  supported64BitAbis: string[];
  supported32BitAbis: string[];
  appProcessIs64Bit: boolean;
  appProcessAbi: string;
  nativeLibraryLoaded: boolean;
  nativeElfValidForProcess: boolean;
  androidApiLevel: number;
  totalRamBytes: number;
  availableRamBytes: number;
  availableStorageBytes: number;
  openGlEsMajor: number;
  openGlEsMinor: number;
  vulkanAvailable: boolean;
  vulkanApiVersion: number;
  gpuVendor: string;
  gpuRenderer: string;
  turnipVerified: boolean;
}

export interface DeviceDetectionSummary {
  hardwareCpuArch: string;
  cpuIsArm64: boolean;
  supportedAbis: string[];
  supported64BitAbis: string[];
  supported32BitAbis: string[];
  abiUnknown?: boolean;
  androidOsIs64Bit: boolean;
  appProcessIs64Bit: boolean;
  appProcessAbi: string;
  nativeLibraryLoaded: boolean;
  nativeElfValidForProcess: boolean;
  androidApiLevel: number;
  graphics: GraphicsEvaluation;
  warnings: string[];
}

export interface ArchitectureEvaluation {
  status: DualArchStatus;
  selectedAbi: RuntimeTargetAbi | null;
  mode: RuntimeSelectionMode;
  compatibleAbis: RuntimeTargetAbi[];
  canSwitchToArm64: boolean;
  canSwitchToArmv7: boolean;
  reason: string;
  warnings: string[];
  blockedReason: string | null;
}

export interface RuntimeVerificationInput {
  device: DeviceDetectionSummary;
  targetAbi: RuntimeTargetAbi;
  installedComponentIds: string[];
  verifiedElfHeaders: Record<string, Uint8Array>;
  declaredDependencies: Record<string, string[]>;
  presentDependencies: string[];
  sha256ValidByComponent: Record<string, boolean>;
}

export interface RuntimeVerificationResult {
  success: boolean;
  status: ManagedRuntimeLifecycleStatus;
  targetAbi: RuntimeTargetAbi | null;
  installedComponents: string[];
  missingComponents: string[];
  failedComponents: string[];
  reason: string;
}

export function requiredRuntimeComponentsForAbi(
  abi: RuntimeTargetAbi,
  options?: { includeOptionalBox86?: boolean }
): string[] {
  if (abi === 'arm64-v8a') {
    return ['wine-arm64', 'box64-dynarec'];
  }
  // Box86 is conditional on ARMv7 (onlyWhenNeeded for x86 PE translation).
  if (options?.includeOptionalBox86 === false) {
    return ['wine-arm32'];
  }
  return ['wine-arm32', 'box86-dynarec'];
}

export function isElfHeaderValidForAbi(header: Uint8Array, abi: RuntimeTargetAbi): boolean {
  if (header.length < 20) return false;
  if (header[0] !== 0x7f || header[1] !== 0x45 || header[2] !== 0x4c || header[3] !== 0x46) {
    return false;
  }
  const elfClass = header[4];
  const endian = header[5];
  const machine = header[18] | (header[19] << 8);
  if (endian !== 1) return false;
  if (abi === 'arm64-v8a') {
    return elfClass === 2 && machine === 183; // ELFCLASS64 + EM_AARCH64
  }
  return elfClass === 1 && machine === 40; // ELFCLASS32 + EM_ARM
}

export function evaluateGraphicsBackend(input: {
  openGlEsMajor: number;
  openGlEsMinor: number;
  vulkanAvailable: boolean;
  vulkanApiVersion: number;
  gpuVendor: string;
  gpuRenderer: string;
  turnipVerified: boolean;
}): GraphicsEvaluation {
  const combined = `${input.gpuVendor} ${input.gpuRenderer}`.toLowerCase();
  const isAdreno = combined.includes('adreno') || combined.includes('qualcomm');
  const isSoftwareRenderer =
    combined.includes('swiftshader') ||
    combined.includes('llvmpipe') ||
    combined.includes('software') ||
    combined.includes('virgl');
  const hasRealVulkan = input.vulkanAvailable && input.vulkanApiVersion > 0;
  const supported: GraphicsBackendType[] = [];

  if (hasRealVulkan && isAdreno && input.turnipVerified && !isSoftwareRenderer) {
    supported.push('VULKAN_TURNIP');
  }
  if (hasRealVulkan && !isSoftwareRenderer) {
    supported.push('VULKAN_SYSTEM');
  }
  if (input.openGlEsMajor >= 3 && !isSoftwareRenderer) {
    supported.push('OPENGL_ES');
  }
  if (hasRealVulkan && input.openGlEsMajor >= 3) {
    supported.push('MESA_ZINK_FALLBACK');
  }
  if (input.openGlEsMajor >= 2 || isSoftwareRenderer) {
    supported.push('SOFTWARE_FALLBACK');
  }

  let recommendedBackend: GraphicsBackendType = 'UNAVAILABLE';
  let reason = 'Tidak ada backend grafis yang terdeteksi.';
  if (supported.includes('VULKAN_TURNIP')) {
    recommendedBackend = 'VULKAN_TURNIP';
    reason = 'Adreno terdeteksi dengan Vulkan aktif dan driver Turnip terverifikasi.';
  } else if (supported.includes('VULKAN_SYSTEM')) {
    recommendedBackend = 'VULKAN_SYSTEM';
    reason = 'Vulkan sistem tersedia; Turnip tidak dipaksa tanpa verifikasi.';
  } else if (supported.includes('OPENGL_ES')) {
    recommendedBackend = 'OPENGL_ES';
    reason = `Vulkan tidak tersedia; fallback ke OpenGL ES ${input.openGlEsMajor}.${input.openGlEsMinor} tanpa memaksa SYSTEM_VULKAN.`;
  } else if (supported.includes('SOFTWARE_FALLBACK')) {
    recommendedBackend = 'SOFTWARE_FALLBACK';
    reason = 'Akselerasi hardware tidak tersedia; menggunakan fallback software rendering.';
  }

  return {
    openGlEsLabel:
      input.openGlEsMajor > 0 ? `OpenGL ES ${input.openGlEsMajor}.${input.openGlEsMinor}` : 'Unavailable',
    vulkanAvailable: hasRealVulkan,
    vulkanApiVersion: input.vulkanApiVersion,
    isAdreno,
    isSoftwareRenderer,
    turnipVerified: input.turnipVerified,
    recommendedBackend,
    supportedBackends: supported,
    reason,
  };
}

export function detectDeviceCapabilities(input: DeviceDetectionInput): DeviceDetectionSummary {
  const cpuLower = input.hardwareCpuArch.toLowerCase();
  // armv8l denotes 32-bit userspace on ARMv8 hardware, so never classify it as 64-bit ARM64 CPU/ABI.
  const cpuIsArm64 =
    cpuLower.includes('aarch64') ||
    cpuLower.includes('arm64') ||
    cpuLower.includes('armv9') ||
    (cpuLower.includes('armv8') && !cpuLower.includes('armv8l'));
  const supportedAbis = Array.from(new Set(input.supportedAbis.map((s) => s.trim()).filter(Boolean)));
  const supported64BitAbis = Array.from(new Set(input.supported64BitAbis.map((s) => s.trim()).filter(Boolean)));
  const supported32BitAbis = Array.from(new Set(input.supported32BitAbis.map((s) => s.trim()).filter(Boolean)));
  const abiUnknown =
    supportedAbis.length === 0 &&
    supported64BitAbis.length === 0 &&
    supported32BitAbis.length === 0;
  const androidOsIs64Bit = supported64BitAbis.length > 0;
  const warnings: string[] = [];

  if (abiUnknown) {
    warnings.push('UNKNOWN: Data Build.SUPPORTED_ABIS kosong; lakukan pemeriksaan ulang ABI melalui Android Native Bridge.');
  } else if (cpuIsArm64 && !androidOsIs64Bit) {
    warnings.push('CPU mendukung ARM64 tetapi OS Android berjalan 32-bit; runtime ARM64 diblokir.');
  }
  if (androidOsIs64Bit && !input.appProcessIs64Bit) {
    warnings.push('OS Android mendukung 64-bit tetapi proses aplikasi berjalan 32-bit.');
  }
  if (input.nativeLibraryLoaded && !input.nativeElfValidForProcess) {
    warnings.push('Bitness libnexora_native.so tidak cocok dengan bitness proses aplikasi.');
  }
  if (input.androidApiLevel < 29) {
    warnings.push(`Android API ${input.androidApiLevel} di bawah minimum API 29.`);
  }

  const graphics = evaluateGraphicsBackend(input);
  if (!graphics.vulkanAvailable) {
    warnings.push('Vulkan tidak tersedia; SYSTEM_VULKAN dan DXVK tidak dipaksa aktif.');
  }

  return {
    hardwareCpuArch: input.hardwareCpuArch || 'unknown',
    cpuIsArm64,
    supportedAbis,
    supported64BitAbis,
    supported32BitAbis,
    abiUnknown,
    androidOsIs64Bit,
    appProcessIs64Bit: input.appProcessIs64Bit,
    appProcessAbi: input.appProcessAbi,
    nativeLibraryLoaded: input.nativeLibraryLoaded,
    nativeElfValidForProcess: input.nativeElfValidForProcess,
    androidApiLevel: input.androidApiLevel,
    graphics,
    warnings,
  };
}

export function evaluateDualArchitecture(
  device: DeviceDetectionSummary,
  mode: RuntimeSelectionMode = 'AUTO',
  manualTarget: RuntimeTargetAbi | null = null
): ArchitectureEvaluation {
  const supportsArm64 =
    device.supportedAbis.some((abi) => abi.toLowerCase() === 'arm64-v8a') &&
    device.supported64BitAbis.some((abi) => abi.toLowerCase() === 'arm64-v8a');
  const supportsArmv7 =
    device.supportedAbis.some((abi) => abi.toLowerCase() === 'armeabi-v7a') ||
    device.supported32BitAbis.some((abi) => abi.toLowerCase() === 'armeabi-v7a');
  const abiIsEmpty =
    Boolean(device.abiUnknown) ||
    (device.supportedAbis.length === 0 &&
      device.supported64BitAbis.length === 0 &&
      device.supported32BitAbis.length === 0);
  const apiLevelOk = device.androidApiLevel === 0 || device.androidApiLevel >= 29;
  const nativeBitnessOk = !device.nativeLibraryLoaded || device.nativeElfValidForProcess;
  const canSwitchToArm64 =
    apiLevelOk &&
    nativeBitnessOk &&
    supportsArm64 &&
    device.androidOsIs64Bit &&
    device.appProcessIs64Bit;
  const canSwitchToArmv7 = apiLevelOk && nativeBitnessOk && supportsArmv7;

  const compatibleAbis: RuntimeTargetAbi[] = [];
  if (canSwitchToArm64) compatibleAbis.push('arm64-v8a');
  if (canSwitchToArmv7) compatibleAbis.push('armeabi-v7a');

  const warnings = [...device.warnings];
  if (device.supportedAbis.some((abi) => abi.toLowerCase() === 'arm64-v8a') && !device.appProcessIs64Bit) {
    warnings.push('Proses aplikasi 32-bit; library ARM64 tidak pernah boleh dimuat.');
  }
  if (device.supportedAbis.some((abi) => abi.toLowerCase() === 'arm64-v8a') && !supportsArm64) {
    warnings.push('arm64-v8a tidak tercantum di Build.SUPPORTED_64_BIT_ABIS; OS tidak mengizinkan eksekusi 64-bit.');
  }

  if (compatibleAbis.length === 0) {
    if (abiIsEmpty) {
      return {
        status: 'UNSUPPORTED_ARCHITECTURE',
        selectedAbi: null,
        mode,
        compatibleAbis: [],
        canSwitchToArm64: false,
        canSwitchToArmv7: false,
        reason: 'UNKNOWN: Data ABI perangkat kosong (SUPPORTED_ABIS tidak terbaca). Lakukan deteksi ulang tanpa mengasumsikan ARM64.',
        warnings,
        blockedReason: 'UNKNOWN_ABI',
      };
    }
    return {
      status: 'UNSUPPORTED_ARCHITECTURE',
      selectedAbi: null,
      mode,
      compatibleAbis: [],
      canSwitchToArm64: false,
      canSwitchToArmv7: false,
      reason: 'Perangkat tidak mendukung arm64-v8a (proses 64-bit) maupun armeabi-v7a.',
      warnings,
      blockedReason: 'UNSUPPORTED_ARCHITECTURE',
    };
  }

  const autoAbi: RuntimeTargetAbi = canSwitchToArm64 ? 'arm64-v8a' : 'armeabi-v7a';

  if (mode === 'MANUAL' && manualTarget) {
    if (!compatibleAbis.includes(manualTarget)) {
      const blockedReason =
        manualTarget === 'arm64-v8a'
          ? 'Runtime ARM64 tidak kompatibel dengan OS/proses 32-bit.'
          : 'Runtime ARMv7 (armeabi-v7a) tidak didukung ABI perangkat.';
      return {
        status: 'PARTIALLY_SUPPORTED',
        selectedAbi: autoAbi,
        mode: 'MANUAL',
        compatibleAbis,
        canSwitchToArm64,
        canSwitchToArmv7,
        reason: blockedReason,
        warnings,
        blockedReason,
      };
    }
    return {
      status: manualTarget === 'arm64-v8a' ? 'SUPPORTED_ARM64' : 'SUPPORTED_ARMV7',
      selectedAbi: manualTarget,
      mode: 'MANUAL',
      compatibleAbis,
      canSwitchToArm64,
      canSwitchToArmv7,
      reason: `Mode manual memilih ${manualTarget}.`,
      warnings,
      blockedReason: null,
    };
  }

  return {
    status: autoAbi === 'arm64-v8a' ? 'SUPPORTED_ARM64' : 'SUPPORTED_ARMV7',
    selectedAbi: autoAbi,
    mode: 'AUTO',
    compatibleAbis,
    canSwitchToArm64,
    canSwitchToArmv7,
    reason: `Mode AUTO memilih ${autoAbi}.`,
    warnings,
    blockedReason: null,
  };
}

export function verifyDualRuntimeInstallation(
  input: RuntimeVerificationInput
): RuntimeVerificationResult {
  const arch = evaluateDualArchitecture(input.device, 'MANUAL', input.targetAbi);
  if (arch.status === 'UNSUPPORTED_ARCHITECTURE') {
    return {
      success: false,
      status: 'UNSUPPORTED_ARCHITECTURE',
      targetAbi: null,
      installedComponents: [],
      missingComponents: requiredRuntimeComponentsForAbi(input.targetAbi),
      failedComponents: [],
      reason: arch.reason,
    };
  }
  if (arch.blockedReason) {
    return {
      success: false,
      status: 'PARTIALLY_SUPPORTED',
      targetAbi: input.targetAbi,
      installedComponents: [],
      missingComponents: requiredRuntimeComponentsForAbi(input.targetAbi),
      failedComponents: [],
      reason: arch.blockedReason,
    };
  }

  const requiredIds = requiredRuntimeComponentsForAbi(input.targetAbi);
  const installed: string[] = [];
  const missing: string[] = [];
  const failed: string[] = [];
  const presentDeps = new Set(input.presentDependencies);

  for (const reqId of requiredIds) {
    if (!input.installedComponentIds.includes(reqId)) {
      missing.push(reqId);
      continue;
    }
    if (!input.sha256ValidByComponent[reqId]) {
      failed.push(reqId);
      continue;
    }
    const header = input.verifiedElfHeaders[reqId];
    if (!header || !isElfHeaderValidForAbi(header, input.targetAbi)) {
      failed.push(reqId);
      continue;
    }
    const deps = input.declaredDependencies[reqId] ?? [];
    if (deps.some((d) => !presentDeps.has(d))) {
      failed.push(reqId);
      continue;
    }
    installed.push(reqId);
  }

  if (failed.length > 0) {
    return {
      success: false,
      status: 'RUNTIME_VERIFICATION_FAILED',
      targetAbi: input.targetAbi,
      installedComponents: installed,
      missingComponents: missing,
      failedComponents: failed,
      reason: `Verifikasi runtime ${input.targetAbi} gagal pada: ${failed.join(', ')}.`,
    };
  }
  if (missing.length > 0 && installed.length === 0) {
    return {
      success: false,
      status: 'RUNTIME_NOT_INSTALLED',
      targetAbi: input.targetAbi,
      installedComponents: [],
      missingComponents: missing,
      failedComponents: [],
      reason: `Runtime ${input.targetAbi} belum terpasang (${missing.join(', ')}).`,
    };
  }
  if (missing.length > 0) {
    return {
      success: false,
      status: 'RUNTIME_VERIFICATION_FAILED',
      targetAbi: input.targetAbi,
      installedComponents: installed,
      missingComponents: missing,
      failedComponents: [],
      reason: `Komponen inti ${input.targetAbi} belum lengkap: ${missing.join(', ')}.`,
    };
  }

  return {
    success: true,
    status: 'INSTALLATION_COMPLETE',
    targetAbi: input.targetAbi,
    installedComponents: installed,
    missingComponents: [],
    failedComponents: [],
    reason: `Seluruh komponen inti ${input.targetAbi} lulus verifikasi SHA-256, ELF, dan dependensi.`,
  };
}

export function resolveHonestUiDualArchStatus(params: {
  archEval: ArchitectureEvaluation;
  runtimeState: string;
  verifiedRequiredCount: number;
  requiredTotalCount: number;
  hasFailedComponents: boolean;
}): DualArchUiStatus {
  if (params.archEval.status === 'UNSUPPORTED_ARCHITECTURE' || params.archEval.selectedAbi === null) {
    return 'UNSUPPORTED_ARCHITECTURE';
  }
  if (params.archEval.status === 'PARTIALLY_SUPPORTED' || params.archEval.blockedReason !== null) {
    return 'PARTIALLY_SUPPORTED';
  }
  if (
    params.hasFailedComponents ||
    params.runtimeState === 'CHECKSUM_FAILED' ||
    params.runtimeState === 'INSTALLATION_FAILED' ||
    params.runtimeState === 'RUNTIME_VERIFICATION_FAILED'
  ) {
    return 'RUNTIME_VERIFICATION_FAILED';
  }
  if (
    (params.runtimeState === 'READY' || params.runtimeState === 'INSTALLED') &&
    params.requiredTotalCount > 0 &&
    params.verifiedRequiredCount >= params.requiredTotalCount
  ) {
    return 'INSTALLATION_COMPLETE';
  }
  if (params.verifiedRequiredCount > 0 && params.verifiedRequiredCount < params.requiredTotalCount) {
    return 'RUNTIME_VERIFICATION_FAILED';
  }
  return 'RUNTIME_NOT_INSTALLED';
}
