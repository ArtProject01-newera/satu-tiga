import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from './applicationLaunchManager';
import { BUILT_IN_ENGINE_COMPONENTS, type BuiltInEngineComponent } from './builtInRuntimeCatalog';
import { getComponentAliases } from './dynamicRuntimeManifest';

export type DeviceCompatibilityState = 'DEVICE_SUPPORTED' | 'DEVICE_UNSUPPORTED';

export type FirstLaunchStatus =
  | 'NOT_INSTALLED'
  | 'DEVICE_SUPPORTED'
  | 'DEVICE_UNSUPPORTED'
  | 'RUNTIME_MISSING'
  | 'DOWNLOADING'
  | 'DOWNLOAD_FAILED'
  | 'INSTALLING'
  | 'INSTALLATION_FAILED'
  | 'VERIFYING'
  | 'CHECKSUM_FAILED'
  | 'INSTALLED'
  | 'FAILED';

export type SetupErrorCode =
  | 'DEVICE_UNSUPPORTED'
  | 'RUNTIME_MISSING'
  | 'RUNTIME_NOT_FOUND'
  | 'ELF32_LIBRARY_MISSING'
  | 'ABI_MISMATCH'
  | 'WINE_INITIALIZATION_FAILED'
  | 'ARMV7_NOT_SUPPORTED'
  | 'DOWNLOAD_FAILED'
  | 'CHECKSUM_FAILED'
  | 'INSTALLATION_FAILED'
  | 'SHA256_MISMATCH'
  | 'INSUFFICIENT_STORAGE'
  | 'UNSUPPORTED_ARCHITECTURE'
  | 'MISSING_DEPENDENCIES'
  | 'GRAPHICS_UNAVAILABLE'
  | 'INIT_FAILED';

export interface ArchitectureDetectionBreakdown {
  source: 'android_native_jni' | 'browser_hint';
  sdkInt: number | null;
  primaryAbi: string;
  supportedAbis: string[];
  supported64BitAbis: string[];
  supported32BitAbis: string[];
  legacyCpuAbi: string;
  legacyCpuAbi2: string;
  cpuIs64Bit: boolean | null;
  osIs64Bit: boolean | null;
  appProcessIs64Bit: boolean | null;
  hasArm64Abi: boolean;
  hasArmv7Abi: boolean;
  supportsArm64Runtime: boolean;
  supportsArmv7Runtime: boolean;
  activeAbi: 'arm64-v8a' | 'armeabi-v7a';
  nativeRuntimeArch: 'arm64-v8a' | 'armeabi-v7a' | 'unsupported';
  elfRequirement: string;
  deviceStatus: DeviceCompatibilityState;
  warnings: string[];
  reason: string;
}

export interface SetupErrorInfo {
  code: SetupErrorCode;
  title: string;
  message: string;
  solution: string;
}

export interface SetupStageItem {
  id: number;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'blocked' | 'failed';
  detail: string;
}

export interface SetupComponentRow {
  id: string;
  displayName: string;
  version: string;
  sizeBytes: number | null;
  downloadUrl?: string;
  sha256?: string;
  fileName?: string;
  required: boolean;
  downloadStatus:
    | 'Menunggu'
    | 'Siap Unduh'
    | 'Mengunduh'
    | 'Selesai'
    | 'Host Driver'
    | 'Belum Tersedia'
    | 'Gagal';
  verifyStatus: 'Menunggu' | 'Memverifikasi' | 'Terverifikasi' | 'Gagal';
  installStatus: 'Belum Terpasang' | 'Memasang' | 'Terpasang' | 'Gagal';
  note: string;
}

export interface PersistedComponentSummary {
  id: string;
  version?: string | null;
  status: string;
  validationStatus: string;
  installPath?: string;
  sha256?: string | null;
  installedFileCount?: number;
  archiveSizeBytes?: number;
  verifiedAtEpochMs?: number;
}

export interface FirstLaunchMemory {
  status: FirstLaunchStatus;
  setupCompleted: boolean;
  installedVersion: string | null;
  installerVersion?: string | null;
  verifiedComponentIds: string[];
  runtimeConfig?: {
    graphicsBackend?: string;
    lowMemoryMode?: boolean;
  };
  componentStates?: Record<string, PersistedComponentSummary>;
  activeStageIndex: number;
  lastCheckedIso: string | null;
  lastError: SetupErrorInfo | null;
  /** Preview-only bypass flag for browser inspection; NEVER marks status as INSTALLED. */
  previewBypassed: boolean;
}

export const FIRST_LAUNCH_STORAGE_KEY = 'nexora.initial.setup.v1';

export function getSetupStagesForAbi(abi: 'arm64-v8a' | 'armeabi-v7a'): SetupStageItem[] {
  if (abi === 'armeabi-v7a') {
    return [
      { id: 1, label: 'Deteksi Perangkat', status: 'pending', detail: 'Memeriksa CPU, OS, Process.is64Bit(), SUPPORTED_ABIS, penyimpanan & GPU ARMv7' },
      { id: 2, label: 'Download Runtime ARM32', status: 'pending', detail: 'Mengunduh Wine 32-bit (wajib) & Box86 (opsional) dengan resume HTTP Range' },
      { id: 3, label: 'Verifikasi SHA-256 & Ekstrak', status: 'pending', detail: 'Validasi checksum SHA-256 arsip lalu ekstrak aman ke direktori internal' },
      { id: 4, label: 'Periksa ELF32', status: 'pending', detail: 'Memastikan binary berformat ELF32 ARM (EM_ARM=40) & kompatibel Android Bionic' },
      { id: 5, label: 'Konfigurasi Wine', status: 'pending', detail: 'Menyiapkan prefix Win32 terisolasi & variabel lingkungan Wine ARM32' },
      { id: 6, label: 'Konfigurasi Box86', status: 'pending', detail: 'Mengonfigurasi Box86 opsional (khusus translasi x86 32-bit bila tersedia)' },
      { id: 7, label: 'Konfigurasi Grafis & Tes Runtime', status: 'pending', detail: 'Vulkan sistem / OpenGL ES 3.0+ (ARMv7) & uji integrasi runtime' },
      { id: 8, label: 'Selesai', status: 'pending', detail: 'Menunggu artefak ARMv7 32-bit resmi lolos seluruh verifikasi' },
    ];
  }
  return [
    { id: 1, label: 'Device Detection', status: 'pending', detail: 'Memeriksa CPU, OS, proses, ABI, RAM, GPU, Vulkan & OpenGL ES' },
    { id: 2, label: 'Download Wine Runtime', status: 'pending', detail: 'Menunggu artefak Wine ARM64 resmi' },
    { id: 3, label: 'Download Box Runtime', status: 'pending', detail: 'Menunggu artefak Box64 ARM64 resmi' },
    { id: 4, label: 'Setup Graphics Backend', status: 'pending', detail: 'Mesa, Vulkan / OpenGL ES, dan DXVK (jika didukung)' },
    { id: 5, label: 'Configure Environment', status: 'pending', detail: 'Menyiapkan prefix terisolasi & variabel lingkungan' },
    { id: 6, label: 'Verify Components', status: 'pending', detail: 'Validasi integritas SHA-256 & ELF64 AArch64 (EM_AARCH64=183)' },
    { id: 7, label: 'Initialize NEXORA', status: 'pending', detail: 'Memuat konfigurasi runtime & uji integrasi' },
    { id: 8, label: 'Installation Complete', status: 'pending', detail: 'Menunggu seluruh komponen inti terverifikasi' },
  ];
}

export const INITIAL_SETUP_STAGES: SetupStageItem[] = getSetupStagesForAbi('arm64-v8a');

export const DEFAULT_FIRST_LAUNCH_MEMORY: FirstLaunchMemory = {
  status: 'NOT_INSTALLED',
  setupCompleted: false,
  installedVersion: null,
  verifiedComponentIds: [],
  activeStageIndex: 0,
  lastCheckedIso: null,
  lastError: null,
  previewBypassed: false,
};

const VALID_STATUSES: readonly FirstLaunchStatus[] = [
  'NOT_INSTALLED',
  'DEVICE_SUPPORTED',
  'DEVICE_UNSUPPORTED',
  'RUNTIME_MISSING',
  'DOWNLOADING',
  'DOWNLOAD_FAILED',
  'INSTALLING',
  'INSTALLATION_FAILED',
  'VERIFYING',
  'CHECKSUM_FAILED',
  'INSTALLED',
  'FAILED',
];

export function loadFirstLaunchMemory(): FirstLaunchMemory {
  if (typeof localStorage === 'undefined') return { ...DEFAULT_FIRST_LAUNCH_MEMORY };
  try {
    const raw = localStorage.getItem(FIRST_LAUNCH_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_FIRST_LAUNCH_MEMORY };
    const parsed = JSON.parse(raw) as Partial<FirstLaunchMemory>;
    const status: FirstLaunchStatus =
      parsed.status && VALID_STATUSES.includes(parsed.status)
        ? parsed.status
        : 'NOT_INSTALLED';
    // Never allow fake INSTALLED status without verified components
    const verifiedIds = Array.isArray(parsed.verifiedComponentIds)
      ? parsed.verifiedComponentIds.filter((x): x is string => typeof x === 'string')
      : [];
    const safeStatus: FirstLaunchStatus =
      status === 'INSTALLED' && verifiedIds.length === 0 ? 'NOT_INSTALLED' : status;
    return {
      status: safeStatus,
      setupCompleted: Boolean(parsed.setupCompleted) && safeStatus === 'INSTALLED',
      installedVersion: typeof parsed.installedVersion === 'string' ? parsed.installedVersion : null,
      installerVersion: typeof parsed.installerVersion === 'string' ? parsed.installerVersion : null,
      verifiedComponentIds: verifiedIds,
      runtimeConfig:
        parsed.runtimeConfig && typeof parsed.runtimeConfig === 'object'
          ? {
              graphicsBackend:
                typeof parsed.runtimeConfig.graphicsBackend === 'string'
                  ? parsed.runtimeConfig.graphicsBackend
                  : undefined,
              lowMemoryMode:
                typeof parsed.runtimeConfig.lowMemoryMode === 'boolean'
                  ? parsed.runtimeConfig.lowMemoryMode
                  : undefined,
            }
          : undefined,
      componentStates:
        parsed.componentStates && typeof parsed.componentStates === 'object'
          ? parsed.componentStates
          : undefined,
      activeStageIndex:
        typeof parsed.activeStageIndex === 'number' && parsed.activeStageIndex >= 0
          ? Math.min(8, Math.floor(parsed.activeStageIndex))
          : 0,
      lastCheckedIso: typeof parsed.lastCheckedIso === 'string' ? parsed.lastCheckedIso : null,
      lastError: parsed.lastError && typeof parsed.lastError.code === 'string' ? parsed.lastError : null,
      previewBypassed: Boolean(parsed.previewBypassed),
    };
  } catch {
    return { ...DEFAULT_FIRST_LAUNCH_MEMORY };
  }
}

export function saveFirstLaunchMemory(memory: FirstLaunchMemory): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(FIRST_LAUNCH_STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // ignore storage errors
  }
}

export function evaluateArchitectureBreakdown(params: {
  deviceReport?: NativeRuntimeDeviceReport | null;
  browserHint?: {
    isAndroid: boolean;
    androidVersion: number | null;
    abiDetected: string;
    isArm64: boolean;
  } | null;
}): ArchitectureDetectionBreakdown {
  const report = params.deviceReport;
  if (report && typeof report.sdkInt === 'number') {
    const supportedAbis = Array.isArray(report.supportedAbis)
      ? report.supportedAbis.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : [];
    const supported64BitAbis = Array.isArray(report.supported64BitAbis)
      ? report.supported64BitAbis.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : supportedAbis.filter((abi) => abi.includes('64'));
    const supported32BitAbis = Array.isArray(report.supported32BitAbis)
      ? report.supported32BitAbis.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
      : supportedAbis.filter((abi) => !abi.includes('64'));
    const legacyCpuAbi = report.legacyCpuAbi?.trim() || report.primaryAbi || supportedAbis[0] || '';
    const legacyCpuAbi2 = report.legacyCpuAbi2?.trim() || '';
    const authoritativeAbis =
      supportedAbis.length > 0
        ? supportedAbis
        : [legacyCpuAbi, legacyCpuAbi2].filter((x) => x.length > 0);
    const abis64Lower = supported64BitAbis.map((x) => x.toLowerCase());
    const authLower = authoritativeAbis.map((x) => x.toLowerCase());
    const hasArm64InSupported = authLower.includes('arm64-v8a');
    const hasArm64In64Bit = abis64Lower.includes('arm64-v8a');
    const osIs64Bit =
      typeof report.osIs64Bit === 'boolean'
        ? report.osIs64Bit
        : supported64BitAbis.length > 0;
    const hasArm64Abi = hasArm64InSupported && (supported64BitAbis.length === 0 ? osIs64Bit : hasArm64In64Bit);
    const cpuIs64Bit =
      typeof report.cpuIs64Bit === 'boolean'
        ? report.cpuIs64Bit
        : hasArm64In64Bit || supported64BitAbis.length > 0;
    const appProcessIs64Bit =
      typeof report.appProcessIs64Bit === 'boolean' ? report.appProcessIs64Bit : null;
    const apiOk = report.sdkInt >= 29;
    const warnings: string[] = [];
    if (hasArm64InSupported && !hasArm64In64Bit && supported64BitAbis.length > 0) {
      warnings.push('arm64-v8a tidak tercantum di Build.SUPPORTED_64_BIT_ABIS; OS tidak mengizinkan eksekusi 64-bit.');
    }
    if (hasArm64Abi && report.primaryAbi && report.primaryAbi.toLowerCase() !== 'arm64-v8a') {
      warnings.push(`Primary ABI ${report.primaryAbi}, namun arm64-v8a tetap didukung.`);
    }
    const hasArm32InSupported =
      authLower.includes('armeabi-v7a') || authLower.includes('armeabi');
    const compiledAbiLower = (report.nativeCompiledAbi || '').trim().toLowerCase();
    const isCompiledArm32 =
      compiledAbiLower === 'armeabi-v7a' ||
      compiledAbiLower === 'armeabi' ||
      report.nativePointerSizeBytes === 4;
    const isProcessArm32 = appProcessIs64Bit === false || isCompiledArm32;
    const supportsArm64Runtime =
      apiOk && hasArm64Abi && osIs64Bit !== false && !isProcessArm32;
    const supportsArmv7Runtime = apiOk && hasArm32InSupported;

    if (cpuIs64Bit && osIs64Bit === false && hasArm32InSupported) {
      warnings.push('Android OS berjalan 32-bit pada CPU 64-bit; dialihkan otomatis ke runtime ARMv7 (armeabi-v7a, Win32).');
    } else if (cpuIs64Bit && osIs64Bit === false) {
      warnings.push('Android OS berjalan dalam mode 32-bit meskipun CPU mendukung 64-bit; runtime ARM64 tidak kompatibel.');
    }
    if (hasArm64Abi && appProcessIs64Bit === false) {
      warnings.push('Proses aplikasi berjalan 32-bit (Process.is64Bit() = false); memilih runtime ARMv7 (armeabi-v7a) agar aman tanpa memuat library ARM64.');
    }
    // Dual-architecture support: accept Android 10+ (API 29+) devices supporting ARM64 OR ARMv7 (armeabi-v7a).
    const nativeAllowsArch = supportsArm64Runtime || supportsArmv7Runtime;
    const supported =
      apiOk &&
      nativeAllowsArch &&
      (report.deviceStatus !== 'DEVICE_UNSUPPORTED' || supportsArmv7Runtime);

    const nativeRuntimeArch: 'arm64-v8a' | 'armeabi-v7a' | 'unsupported' =
      report.nativeRuntimeArch === 'armeabi-v7a' || report.nativeRuntimeArch === 'arm64-v8a' || report.nativeRuntimeArch === 'unsupported'
        ? report.nativeRuntimeArch === 'unsupported' && supportsArmv7Runtime
          ? 'armeabi-v7a'
          : report.nativeRuntimeArch
        : supportsArm64Runtime
          ? 'arm64-v8a'
          : supportsArmv7Runtime
            ? 'armeabi-v7a'
            : 'unsupported';
    const activeAbi: 'arm64-v8a' | 'armeabi-v7a' =
      supportsArm64Runtime && nativeRuntimeArch !== 'armeabi-v7a'
        ? 'arm64-v8a'
        : supportsArmv7Runtime || isProcessArm32 || !hasArm64Abi
          ? 'armeabi-v7a'
          : 'arm64-v8a';
    const elfRequirement =
      activeAbi === 'armeabi-v7a' ? 'ELF32 ARM (EM_ARM=40)' : 'ELF64 AArch64 (EM_AARCH64=183)';

    let reason = 'Android 10+ dan ABI arm64-v8a didukung (konfirmasi native JNI).';
    if (!apiOk) {
      reason = `Android API ${report.sdkInt} berada di bawah minimum API 29 (Android 10).`;
    } else if (supportsArm64Runtime) {
      reason = supportsArmv7Runtime
        ? 'Dual-arch siap: ARM64-v8a (64-bit) dipilih otomatis; ARMv7 (armeabi-v7a) juga tersedia.'
        : 'Android 10+ dan ABI arm64-v8a didukung (konfirmasi native JNI).';
    } else if (supportsArmv7Runtime) {
      reason =
        hasArm64Abi && isProcessArm32
          ? 'Proses aplikasi 32-bit terdeteksi; otomatis memilih runtime ARMv7 (armeabi-v7a, Wine Win32 + Box86).'
          : 'Perangkat ARMv7 32-bit (armeabi-v7a) didukung. Memilih runtime Wine 32-bit + Box86 (ELF32 EM_ARM=40, tanpa ARM64).';
    } else if (authoritativeAbis.length === 0) {
      reason = 'UNKNOWN: Data Build.SUPPORTED_ABIS kosong — lakukan pemeriksaan ulang melalui Android Native Bridge tanpa mengasumsikan ARM64.';
      warnings.push('ABI perangkat UNKNOWN (SUPPORTED_ABIS kosong); deteksi ulang diperlukan.');
    } else {
      reason = `INCOMPATIBLE: Perangkat hanya melaporkan ABI [${authoritativeAbis.join(', ')}] tanpa arm64-v8a maupun armeabi-v7a.`;
    }

    return {
      source: 'android_native_jni',
      sdkInt: report.sdkInt,
      primaryAbi: report.primaryAbi || authoritativeAbis[0] || 'unknown',
      supportedAbis: authoritativeAbis,
      supported64BitAbis,
      supported32BitAbis,
      legacyCpuAbi,
      legacyCpuAbi2,
      cpuIs64Bit,
      osIs64Bit,
      appProcessIs64Bit,
      hasArm64Abi,
      hasArmv7Abi: hasArm32InSupported,
      supportsArm64Runtime,
      supportsArmv7Runtime,
      activeAbi,
      nativeRuntimeArch,
      elfRequirement,
      deviceStatus: supported ? 'DEVICE_SUPPORTED' : 'DEVICE_UNSUPPORTED',
      warnings,
      reason,
    };
  }

  const hint = params.browserHint;
  const abi = hint?.abiDetected || 'unknown';
  const abiLower = abi.toLowerCase();
  const isArm32Hint = /\b(armv7l?|armv8l|armeabi(-v7a)?)\b/.test(abiLower);
  const isArm64Hint = !isArm32Hint && Boolean(hint?.isArm64);
  const activeAbi: 'arm64-v8a' | 'armeabi-v7a' = isArm32Hint ? 'armeabi-v7a' : 'arm64-v8a';
  const warnings = [
    'Mode preview browser tidak memiliki akses Build.SUPPORTED_ABIS / Process.is64Bit(). Gunakan APK Android native untuk deteksi akurat.',
  ];
  const androidBelow10 = Boolean(
    hint?.isAndroid && (hint.androidVersion ?? 0) > 0 && (hint.androidVersion ?? 0) < 10
  );
  // Never assume unknown Android 10+ ABI; accept explicit ARM64 or ARMv7 hints pending native JNI confirmation.
  const browserCanClaimSupported = Boolean(hint?.isAndroid && !androidBelow10 && (isArm64Hint || isArm32Hint));
  return {
    source: 'browser_hint',
    sdkInt: hint?.isAndroid && hint.androidVersion ? hint.androidVersion : null,
    primaryAbi: abi,
    supportedAbis: abi !== 'unknown' ? [abi] : [],
    supported64BitAbis: isArm64Hint ? ['arm64-v8a'] : [],
    supported32BitAbis: isArm32Hint ? ['armeabi-v7a'] : [],
    legacyCpuAbi: '',
    legacyCpuAbi2: '',
    cpuIs64Bit: isArm64Hint ? true : isArm32Hint ? false : null,
    osIs64Bit: null,
    appProcessIs64Bit: null,
    hasArm64Abi: isArm64Hint,
    hasArmv7Abi: isArm32Hint,
    supportsArm64Runtime: Boolean(hint?.isAndroid && !androidBelow10 && isArm64Hint),
    supportsArmv7Runtime: Boolean(hint?.isAndroid && !androidBelow10 && isArm32Hint),
    activeAbi,
    nativeRuntimeArch: isArm64Hint ? 'arm64-v8a' : isArm32Hint ? 'armeabi-v7a' : 'unsupported',
    elfRequirement:
      activeAbi === 'armeabi-v7a' ? 'ELF32 ARM (EM_ARM=40)' : 'ELF64 AArch64 (EM_AARCH64=183)',
    deviceStatus: browserCanClaimSupported ? 'DEVICE_SUPPORTED' : 'DEVICE_UNSUPPORTED',
    warnings,
    reason: androidBelow10
      ? `Android ${hint?.androidVersion} berada di bawah minimum Android 10 (API 29).`
      : hint?.isAndroid
        ? isArm64Hint
          ? 'Hint User-Agent menunjukkan ARM64 (belum dikonfirmasi JNI); verifikasi akhir wajib via Build.SUPPORTED_ABIS.'
          : isArm32Hint
            ? 'Hint User-Agent menunjukkan ARMv7 32-bit (armeabi-v7a). Box64 & Wine ARM64 dinonaktifkan; verifikasi akhir wajib via JNI.'
            : 'INCOMPATIBLE / Belum terkonfirmasi: Android 10+ tidak otomatis mendukung ARM64. Verifikasi akhir wajib via Build.SUPPORTED_ABIS di APK native.'
        : 'Preview browser non-Android — kompatibilitas ABI hanya dapat dipastikan pada APK Android 10+ native.',
  };
}

export function mapNativeStateToFirstLaunchStatus(
  nativeState: string,
  verifiedCount: number
): FirstLaunchStatus {
  switch (nativeState) {
    case 'DOWNLOADING':
      return 'DOWNLOADING';
    case 'VERIFYING':
    case 'TESTING':
      return 'VERIFYING';
    case 'INSTALLING':
    case 'CONFIGURING':
      return 'INSTALLING';
    case 'INSTALLED':
      return verifiedCount > 0 ? 'INSTALLED' : 'RUNTIME_MISSING';
    case 'READY':
      return verifiedCount > 0 ? 'INSTALLED' : 'NOT_INSTALLED';
    case 'DEVICE_SUPPORTED':
      return 'DEVICE_SUPPORTED';
    case 'DEVICE_UNSUPPORTED':
    case 'UNSUPPORTED':
      return 'DEVICE_UNSUPPORTED';
    case 'RUNTIME_NOT_INSTALLED':
    case 'RUNTIME_MISSING':
      return 'RUNTIME_MISSING';
    case 'RUNTIME_DOWNLOAD_FAILED':
    case 'DOWNLOAD_FAILED':
      return 'DOWNLOAD_FAILED';
    case 'CHECKSUM_FAILED':
      return 'CHECKSUM_FAILED';
    case 'RUNTIME_ARCH_MISMATCH':
    case 'INSTALLATION_FAILED':
      return 'INSTALLATION_FAILED';
    case 'RUNTIME_DEPENDENCY_MISSING':
      return 'RUNTIME_MISSING';
    case 'CANCELLED':
    case 'CANCELED':
      return verifiedCount > 0 ? 'INSTALLED' : 'RUNTIME_MISSING';
    case 'ERROR':
    case 'FAILED':
      return 'FAILED';
    default:
      return 'NOT_INSTALLED';
  }
}

export function isRuntimeSnapshotReady(snapshot?: NativeRuntimeSnapshot | null): boolean {
  return (
    (snapshot?.state === 'READY' || snapshot?.state === 'INSTALLED') &&
    Boolean(snapshot?.canOpenRuntime) &&
    (snapshot?.verifiedComponentIds?.length ?? 0) > 0
  );
}

export function getRepairableMissingIds(snapshot?: NativeRuntimeSnapshot | null): string[] {
  if (!snapshot) return [];
  const verified = new Set(snapshot.verifiedComponentIds ?? []);
  const candidates = [
    ...(snapshot.failedComponentIds ?? []),
    ...(snapshot.missingRequired ?? []),
  ];
  return Array.from(new Set(candidates.filter((id) => id && !verified.has(id))));
}

export function shouldShowFirstLaunchSetup(
  memory: FirstLaunchMemory,
  isNativeAndroid: boolean,
  nativeSnapshot?: NativeRuntimeSnapshot | null
): boolean {
  if (isNativeAndroid) {
    return !isRuntimeSnapshotReady(nativeSnapshot);
  }
  if (memory.status === 'INSTALLED' && memory.setupCompleted && memory.verifiedComponentIds.length > 0) {
    return false;
  }
  return !memory.previewBypassed;
}

export function categorizeSetupError(
  rawMessage: string,
  targetAbi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): SetupErrorInfo {
  const lower = rawMessage.toLowerCase();
  const isArmv7 = targetAbi === 'armeabi-v7a';
  const isExtractionFailure =
    lower.includes('ekstrak') ||
    lower.includes('extract') ||
    lower.includes('.tar.xz') ||
    lower.includes('dekompresi') ||
    lower.includes('decompress') ||
    lower.includes('tar-slip') ||
    lower.includes('zip slip');
  if (isExtractionFailure) {
    return {
      code: 'INSTALLATION_FAILED',
      title: 'Ekstraksi arsip runtime gagal',
      message: rawMessage,
      solution: 'Arsip telah melewati verifikasi integritas namun gagal diekstrak. Pastikan dependensi Apache Commons Compress + Tukaani XZ aktif dan ruang penyimpanan mencukupi, lalu jalankan Repair.',
    };
  }
  const passedSha256 = lower.includes('lolos sha-256') || lower.includes('passed sha-256');
  if (
    !passedSha256 &&
    (lower.includes('sha-256') ||
      lower.includes('checksum') ||
      lower.includes('checksum_failed') ||
      lower.includes('hash'))
  ) {
    return {
      code: 'SHA256_MISMATCH',
      title: 'Verifikasi SHA-256 gagal',
      message: rawMessage,
      solution: 'File rusak telah dihapus otomatis. Tekan DOWNLOAD & INSTALL atau REPAIR untuk mengunduh ulang dari sumber resmi.',
    };
  }
  if (lower.includes('storage') || lower.includes('penyimpanan') || lower.includes('space')) {
    return {
      code: 'INSUFFICIENT_STORAGE',
      title: 'Ruang penyimpanan tidak cukup',
      message: rawMessage,
      solution: 'Kosongkan minimal 2 GB ruang penyimpanan internal lalu coba instalasi kembali.',
    };
  }
  // Explicit ABI / ELF32 / Wine / Runtime-not-found diagnostics before general fallbacks.
  if (
    lower.includes('elf32_library_missing') ||
    lower.includes('elf32') && (lower.includes('missing') || lower.includes('hilang') || lower.includes('tidak ditemukan'))
  ) {
    return {
      code: 'ELF32_LIBRARY_MISSING',
      title: 'Library ELF32 ARMv7 belum lengkap',
      message: rawMessage,
      solution: 'Pastikan APK dan runtime ARMv7 (armeabi-v7a) memuat library ELF32 EM_ARM=40 yang valid. Jalankan workflow build-armv7.yml dan hindari mengunduh paket ARM64.',
    };
  }
  if (
    lower.includes('abi_mismatch') ||
    lower.includes('abi mismatch') ||
    lower.includes('kontaminasi abi') ||
    lower.includes('wrong elf class')
  ) {
    return {
      code: 'ABI_MISMATCH',
      title: 'Arsitektur runtime tidak cocok dengan perangkat',
      message: rawMessage,
      solution: isArmv7
        ? 'Perangkat berjalan dalam mode ARMv7 (armeabi-v7a). Gunakan paket runtime-armv7.json (ELF32 EM_ARM=40) — jangan memuat paket arm64-v8a.'
        : 'Perangkat berjalan dalam mode ARM64 (arm64-v8a). Gunakan paket runtime-arm64.json (ELF64 EM_AARCH64=183).',
    };
  }
  if (
    lower.includes('wine_initialization_failed') ||
    (lower.includes('wine') && (lower.includes('init') || lower.includes('inisialisasi')) && (lower.includes('fail') || lower.includes('gagal')))
  ) {
    return {
      code: 'WINE_INITIALIZATION_FAILED',
      title: isArmv7 ? 'Inisialisasi Wine Win32 gagal' : 'Inisialisasi Wine gagal',
      message: rawMessage,
      solution: isArmv7
        ? 'Periksa apakah prefix Wine Win32 (WINEARCH=win32), ruang penyimpanan, dan library ELF32 ARMv7 sudah terpasang lalu jalankan Repair.'
        : 'Periksa integritas komponen Wine ARM64 dan konfigurasi prefix lalu jalankan Repair.',
    };
  }
  if (lower.includes('runtime_not_found') || (lower.includes('runtime') && lower.includes('not found'))) {
    return {
      code: 'RUNTIME_NOT_FOUND',
      title: isArmv7 ? 'Runtime ARMv7 tidak ditemukan' : 'Runtime ARM64 tidak ditemukan',
      message: rawMessage,
      solution: isArmv7
        ? 'Perangkat ARMv7 didukung, namun paket runtime-armv7.json (Wine 32-bit + Box86 opsional) belum ditemukan di rilis atau penyimpanan lokal.'
        : 'Paket runtime-arm64.json (Wine ARM64 + Box64) belum ditemukan di rilis atau penyimpanan lokal.',
    };
  }
  if (lower.includes('runtime_arch_mismatch')) {
    return {
      code: 'ABI_MISMATCH',
      title: 'Arsitektur runtime tidak cocok dengan perangkat',
      message: rawMessage,
      solution: isArmv7
        ? 'Perangkat berjalan dalam mode ARMv7 (armeabi-v7a). Gunakan paket runtime-armv7.json (ELF32 EM_ARM=40) — jangan memuat paket arm64-v8a.'
        : 'Perangkat berjalan dalam mode ARM64 (arm64-v8a). Gunakan paket runtime-arm64.json (ELF64 EM_AARCH64=183).',
    };
  }
  if (lower.includes('runtime_dependency_missing')) {
    return {
      code: 'MISSING_DEPENDENCIES',
      title: 'Dependensi runtime belum lengkap',
      message: rawMessage,
      solution: isArmv7
        ? 'Pastikan Wine 32-bit, Box86, dan backend grafis Mesa ARMv7 terpasang bersama pada direktori runtime ARMv7.'
        : 'Pastikan seluruh dependensi inti Wine ARM64, Box64, dan backend grafis Mesa terpasang lalu jalankan Repair.',
    };
  }
  if (lower.includes('runtime_download_failed')) {
    return {
      code: 'DOWNLOAD_FAILED',
      title: 'Unduhan runtime terputus atau gagal',
      message: rawMessage,
      solution: 'Periksa koneksi internet dan ulangi unduhan runtime; sistem akan melanjutkan unduhan parsial bila server mendukung HTTP Range.',
    };
  }
  // Check missing runtime artifacts BEFORE architecture keywords so strings like
  // "wine-arm64 belum dibundel" or "wine-arm32 belum tersedia" are never misclassified as UNSUPPORTED_ARCHITECTURE.
  if (
    lower.includes('runtime_not_installed') ||
    lower.includes('runtime_missing') ||
    lower.includes('belum terpasang') ||
    lower.includes('belum terverifikasi') ||
    lower.includes('belum dibundel') ||
    lower.includes('wine-arm64') ||
    lower.includes('box64-dynarec') ||
    lower.includes('wine-arm32') ||
    lower.includes('box86-dynarec') ||
    lower.includes('mesa-turnip-adreno') ||
    lower.includes('mesa-turnip') ||
    lower.includes('mesa-fallback') ||
    lower.includes('dxvk-vulkan') ||
    lower.includes('belum dirilis') ||
    lower.includes('status ready ditahan')
  ) {
    return {
      code: 'RUNTIME_MISSING',
      title: isArmv7
        ? 'Runtime ARMv7 32-bit belum terpasang'
        : 'Runtime belum tersedia di perangkat',
      message: rawMessage,
      solution: isArmv7
        ? 'Perangkat ARMv7 (armeabi-v7a) didukung. Unduh & pasang paket runtime ARMv7 (Wine 32-bit + Box86, ELF32 EM_ARM=40) dari rilis resmi CI melalui Setup Awal.'
        : 'Perangkat Anda mendukung ARM64 (DEVICE_SUPPORTED), namun artefak runtime (Wine/Box64/Mesa) dengan URL HTTPS & SHA-256 resmi belum tersedia atau belum terpasang.',
    };
  }
  if (
    lower.includes('armv7_not_supported')
  ) {
    return {
      code: 'ARMV7_NOT_SUPPORTED',
      title: 'Komponen ARMv7 belum siap pada rilis ini',
      message: rawMessage,
      solution: 'Gunakan rilis yang menyertakan artefak armeabi-v7a (build-armv7.yml) dengan Wine 32-bit dan Box86 terverifikasi ELF32.',
    };
  }
  if (
    lower.includes('device_unsupported') ||
    lower.includes('unsupported_architecture') ||
    lower.includes('di bawah api 29') ||
    lower.includes('mips') ||
    (lower.includes('x86') && !lower.includes('box64') && !lower.includes('box86')) ||
    (lower.includes('abi') && (lower.includes('tidak didukung') || lower.includes('unsupported')) && !lower.includes('armeabi-v7a'))
  ) {
    return {
      code: 'UNSUPPORTED_ARCHITECTURE',
      title: 'Arsitektur perangkat tidak didukung',
      message: rawMessage,
      solution: 'NEXORA mendukung Android 10+ (API 29+) pada arsitektur ARM64-v8a (64-bit) maupun ARMv7 armeabi-v7a (32-bit) bila dependensi runtime tersedia.',
    };
  }
  if (lower.includes('vulkan') || lower.includes('opengl') || lower.includes('gpu') || lower.includes('grafis')) {
    return {
      code: 'GRAPHICS_UNAVAILABLE',
      title: 'Backend grafis tidak tersedia',
      message: rawMessage,
      solution: 'Pastikan perangkat mendukung OpenGL ES 3.0+ atau Vulkan 1.1+, lalu jalankan ulang deteksi perangkat.',
    };
  }
  if (
    lower.includes('download_failed') ||
    lower.includes('http') ||
    lower.includes('timeout') ||
    lower.includes('download') ||
    lower.includes('jaringan')
  ) {
    return {
      code: 'DOWNLOAD_FAILED',
      title: 'Gagal mengunduh komponen',
      message: rawMessage,
      solution: 'Periksa koneksi internet Anda. NEXORA mendukung retry dan resume otomatis pada unduhan berikutnya.',
    };
  }
  if (
    lower.includes('installation_failed') ||
    lower.includes('ekstrak') ||
    lower.includes('extract') ||
    lower.includes('rollback') ||
    lower.includes('atomic')
  ) {
    return {
      code: 'INSTALLATION_FAILED',
      title: 'Instalasi komponen gagal',
      message: rawMessage,
      solution: 'Rollback otomatis menjaga file lama dan data pengguna tetap aman. Jalankan Repair setelah memastikan ruang penyimpanan cukup.',
    };
  }
  if (lower.includes('belum tersedia') || lower.includes('missing') || lower.includes('tidak ditemukan') || lower.includes('manifest')) {
    return {
      code: 'MISSING_DEPENDENCIES',
      title: isArmv7
        ? 'Komponen runtime ARMv7 resmi belum tersedia'
        : 'Komponen runtime resmi belum tersedia',
      message: rawMessage,
      solution: isArmv7
        ? 'Pastikan rilis binary standalone armeabi-v7a (Wine 32-bit, Box86 opsional, ELF32 EM_ARM=40) dengan checksum SHA-256 resmi (runtime-armv7.json) telah dipublikasikan melalui CI.'
        : 'Pastikan rilis binary standalone arm64-v8a (Wine, Box64, Mesa/Vulkan) dengan checksum SHA-256 resmi telah dipublikasikan melalui CI.',
    };
  }
  return {
    code: 'INIT_FAILED',
    title: 'Inisialisasi runtime gagal',
    message: rawMessage || 'Terjadi kesalahan saat menyiapkan lingkungan runtime.',
    solution: 'Buka Settings → System → Runtime & Components untuk memeriksa log atau menjalankan Repair Installation.',
  };
}

export function formatDownloadSpeed(bytesPerSec: number): string {
  if (!Number.isFinite(bytesPerSec) || bytesPerSec <= 0) return '—';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

export function buildSetupComponentRows(params: {
  verifiedIds: readonly string[];
  failedIds: readonly string[];
  activeComponentId?: string;
  activePhase?: string;
  dxvkSupported: boolean;
  selectedGraphicsLabel: string;
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
  manifestComponents?: ReadonlyArray<{
    id: string;
    name: string;
    version: string;
    fileSizeBytes: number;
    downloadUrl: string;
    sha256: string;
    fileName?: string;
    license?: string | null;
  }>;
}): SetupComponentRow[] {
  const effectiveAbi = params.targetAbi ?? 'arm64-v8a';
  const isArmv7 = effectiveAbi === 'armeabi-v7a';
  const verified = new Set(params.verifiedIds);
  const failed = new Set(params.failedIds);
  const manifestMap = new Map(
    (params.manifestComponents ?? []).map((entry) => [entry.id, entry])
  );

  const findSpec = (id: string): BuiltInEngineComponent | undefined =>
    BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === id);

  const toRow = (id: string, displayName: string, noteOverride?: string, requiredOverride?: boolean): SetupComponentRow => {
    const candidateIds = [id, ...getComponentAliases(id)];
    const spec = candidateIds.map((cid) => findSpec(cid)).find((s) => Boolean(s));
    const remote = candidateIds.map((cid) => manifestMap.get(cid)).find((r) => Boolean(r));
    const isVerified = candidateIds.some((cid) => verified.has(cid));
    const isFailed = candidateIds.some((cid) => failed.has(cid));
    const isActive = Boolean(params.activeComponentId && candidateIds.includes(params.activeComponentId));
    const hasArtifact = Boolean(remote?.downloadUrl || spec?.releaseArtifactUrl || spec?.bundledInBuild);

    return {
      id,
      displayName,
      version: remote?.version ?? spec?.version ?? 'Belum dirilis',
      sizeBytes: remote?.fileSizeBytes ?? spec?.fileSizeBytes ?? null,
      downloadUrl: remote?.downloadUrl ?? spec?.releaseArtifactUrl ?? undefined,
      sha256: remote?.sha256 ?? spec?.verifiedSha256 ?? undefined,
      fileName: remote?.fileName,
      required: requiredOverride ?? spec?.required ?? false,
      downloadStatus: isVerified
        ? 'Selesai'
        : isFailed
          ? 'Gagal'
          : isActive
            ? 'Mengunduh'
            : remote
              ? 'Siap Unduh'
              : hasArtifact
                ? 'Menunggu'
                : 'Belum Tersedia',
      verifyStatus: isVerified
        ? 'Terverifikasi'
        : isFailed
          ? 'Gagal'
          : isActive && (params.activePhase ?? '').toLowerCase().includes('verif')
            ? 'Memverifikasi'
            : 'Menunggu',
      installStatus: isVerified
        ? 'Terpasang'
        : isFailed
          ? 'Gagal'
          : isActive
            ? 'Memasang'
            : 'Belum Terpasang',
      note: remote
        ? `Rilis siap unduh (${remote.fileName ?? id}) · SHA-256 ${remote.sha256.slice(0, 12)}…`
        : noteOverride ??
          spec?.upstreamLatestRef ??
          spec?.availabilityLabel ??
          (isArmv7
            ? 'Menunggu artefak armeabi-v7a (ELF32 EM_ARM=40) resmi'
            : 'Menunggu artefak arm64-v8a resmi'),
    };
  };

  if (isArmv7) {
    const hostGraphicsAvailable = Boolean(
      params.selectedGraphicsLabel && params.selectedGraphicsLabel !== 'UNAVAILABLE'
    );
    const mesaRemote = manifestMap.get('mesa-fallback-armv7') ?? manifestMap.get('mesa-turnip-armv7');
    const mesaRow: SetupComponentRow = mesaRemote?.downloadUrl
      ? toRow(
          'mesa-fallback-armv7',
          'System Vulkan / OpenGL ES (ARMv7)',
          'Menggunakan paket grafis ARMv7 kompatibel atau driver sistem perangkat.',
          false
        )
      : {
          id: 'mesa-fallback-armv7',
          displayName: 'System Vulkan / OpenGL ES (ARMv7)',
          version: hostGraphicsAvailable ? 'Host Driver' : 'Tidak Tersedia',
          sizeBytes: null,
          required: false,
          downloadStatus: hostGraphicsAvailable ? 'Host Driver' : 'Gagal',
          verifyStatus: hostGraphicsAvailable ? 'Terverifikasi' : 'Gagal',
          installStatus: hostGraphicsAvailable ? 'Terpasang' : 'Gagal',
          note: hostGraphicsAvailable
            ? `Driver sistem Android aktif (${params.selectedGraphicsLabel}); Turnip dinonaktifkan otomatis dan tidak perlu unduhan arsip terpisah.`
            : 'GPU perangkat tidak melaporkan backend Vulkan atau OpenGL ES 3.0+ yang kompatibel.',
        };

    return [
      toRow(
        'wine-arm32',
        'Wine 32-bit Runtime',
        'Wine 32-bit (i386 PE, ELF32 EM_ARM=40). Belum tersedia sampai build Android Bionic ARMv7 lolos uji perangkat.',
        true
      ),
      toRow(
        'box86-dynarec',
        'Box86 Runtime (Opsional)',
        'Hanya untuk translasi x86 32-bit ke ARMv7 (ELF32 EM_ARM=40). Box64 diblokir pada perangkat 32-bit.',
        false
      ),
      mesaRow,
      {
        id: 'graphics-backend',
        displayName: 'Vulkan/OpenGL ES Backend',
        version: hostGraphicsAvailable ? 'Host Driver' : 'Tidak Tersedia',
        sizeBytes: null,
        required: true,
        downloadStatus: hostGraphicsAvailable ? 'Host Driver' : 'Gagal',
        verifyStatus: hostGraphicsAvailable ? 'Terverifikasi' : 'Gagal',
        installStatus: hostGraphicsAvailable ? 'Terpasang' : 'Gagal',
        note: hostGraphicsAvailable
          ? `Backend terpilih otomatis: ${params.selectedGraphicsLabel}`
          : 'Backend grafis sistem belum tersedia atau tidak kompatibel.',
      },
    ];
  }

  return [
    toRow('wine-arm64', 'Wine Runtime'),
    toRow('box64-dynarec', 'Box64 Runtime'),
    toRow('mesa-turnip-adreno', 'Mesa Graphics Driver', 'Mesa/Turnip (alias mesa-turnip) hanya aktif jika GPU Adreno kompatibel'),
    toRow(
      'dxvk-vulkan',
      'DXVK (jika didukung)',
      params.dxvkSupported ? 'GPU mendukung Vulkan; menunggu bundle DLL/library resmi' : 'Dinonaktifkan otomatis (GPU/driver tidak mendukung Vulkan)',
      false
    ),
    {
      id: 'graphics-backend',
      displayName: 'Vulkan/OpenGL Backend',
      version: 'Host Driver',
      sizeBytes: null,
      required: true,
      downloadStatus: 'Selesai',
      verifyStatus: params.selectedGraphicsLabel && params.selectedGraphicsLabel !== 'UNAVAILABLE' ? 'Terverifikasi' : 'Menunggu',
      installStatus: params.selectedGraphicsLabel && params.selectedGraphicsLabel !== 'UNAVAILABLE' ? 'Terpasang' : 'Belum Terpasang',
      note: `Backend terpilih otomatis: ${params.selectedGraphicsLabel}`,
    },
  ];
}

export interface MemoryOptimizationPlan {
  lowMemoryMode: boolean;
  stagedExtraction: boolean;
  maxConcurrentDownloads: number;
  ioBufferBytes: number;
  minRequiredStorageBytes: number;
  hasEnoughStorage: boolean;
  summary: string;
}

export function estimateLowMemoryInstallPlan(params: {
  targetAbi: 'arm64-v8a' | 'armeabi-v7a';
  totalRamBytes?: number | null;
  availableStorageBytes?: number | null;
}): MemoryOptimizationPlan {
  const isArmv7 = params.targetAbi === 'armeabi-v7a';
  const ramBytes = params.totalRamBytes ?? 0;
  const storageBytes = params.availableStorageBytes ?? 0;
  const lowRamThreshold = 3.2 * 1024 * 1024 * 1024;
  const lowMemoryMode = isArmv7 || (ramBytes > 0 && ramBytes <= lowRamThreshold);
  const minRequiredStorageBytes = isArmv7
    ? 900 * 1024 * 1024 // ~900 MB for Win32 runtime + staging
    : 1500 * 1024 * 1024; // ~1.5 GB for ARM64 runtime + staging
  const hasEnoughStorage = storageBytes <= 0 || storageBytes >= minRequiredStorageBytes;
  return {
    lowMemoryMode,
    stagedExtraction: lowMemoryMode,
    maxConcurrentDownloads: 1,
    ioBufferBytes: lowMemoryMode ? 32 * 1024 : 64 * 1024,
    minRequiredStorageBytes,
    hasEnoughStorage,
    summary: lowMemoryMode
      ? 'Mode hemat RAM aktif: unduhan & ekstraksi bertahap 1 komponen (buffer 32 KB) untuk mencegah OutOfMemoryError.'
      : 'Mode standar: unduhan terverifikasi SHA-256 dengan buffer streaming 64 KB.',
  };
}

export type AutomaticCompatibilityKind =
  | 'compatible'
  | 'runtime_missing'
  | 'pending_jni'
  | 'incompatible';

export interface AutomaticRuntimeProfile {
  deviceAbiLabel: string;
  applicationAbiLabel: string;
  selectedRuntimeLabel: string;
  selectedRuntimeAbi: 'arm64-v8a' | 'armeabi-v7a' | 'none';
  runtimeVersionLabel: string;
  processBitnessLabel: string;
  compatibilityKind: AutomaticCompatibilityKind;
  compatibilityTitle: string;
  compatibilityDescription: string;
  abiMismatchNotice: string | null;
  detectionBadgeLabel: string;
}

export function formatAbiDisplay(abi: string | null | undefined): string {
  const raw = (abi || '').trim();
  if (!raw) return 'Tidak terdeteksi';
  const lower = raw.toLowerCase();
  if (lower === 'arm64-v8a') return 'ARM64-v8a';
  if (lower === 'armeabi-v7a') return 'armeabi-v7a';
  if (lower === 'armeabi') return 'armeabi (32-bit)';
  if (lower === 'x86_64') return 'x86_64';
  if (lower === 'x86') return 'x86';
  return raw;
}

export function resolveAutomaticRuntimeProfile(params: {
  archBreakdown: ArchitectureDetectionBreakdown;
  deviceReport?: NativeRuntimeDeviceReport | null;
  snapshot?: NativeRuntimeSnapshot | null;
  manifest?: {
    releaseTag?: string | null;
    components?: ReadonlyArray<{ id: string; version: string }>;
  } | null;
  installedVersion?: string | null;
  hasRuntimeMissingError?: boolean;
}): AutomaticRuntimeProfile {
  const { archBreakdown, deviceReport, snapshot, manifest, installedVersion, hasRuntimeMissingError } = params;
  const isNative = archBreakdown.source === 'android_native_jni';

  // 1. Device ABI (from Build.SUPPORTED_ABIS / primaryAbi / browser hint)
  const deviceAbiRaw =
    archBreakdown.supportedAbis.length > 0
      ? archBreakdown.supportedAbis[0]
      : archBreakdown.primaryAbi;
  const deviceAbiLabel = isNative
    ? archBreakdown.hasArm64Abi && archBreakdown.hasArmv7Abi
      ? 'ARM64-v8a'
      : formatAbiDisplay(deviceAbiRaw)
    : archBreakdown.primaryAbi && archBreakdown.primaryAbi !== 'unknown'
      ? formatAbiDisplay(archBreakdown.primaryAbi)
      : 'Web Preview (Perlu JNI)';

  // 2. Application ABI (explicitly distinguishes CPU ABI vs APK / native compiled ABI)
  const nativeCompiled = (deviceReport?.nativeCompiledAbi || '').trim();
  const appProcessAbi = (deviceReport?.appProcessAbi || '').trim();
  const pointerBytes = deviceReport?.nativePointerSizeBytes;

  let applicationAbiLabel = 'Perlu JNI';
  let resolvedAppAbi: 'arm64-v8a' | 'armeabi-v7a' | 'other' | 'unknown' = 'unknown';

  if (nativeCompiled) {
    applicationAbiLabel = formatAbiDisplay(nativeCompiled);
    resolvedAppAbi =
      nativeCompiled.toLowerCase() === 'arm64-v8a'
        ? 'arm64-v8a'
        : nativeCompiled.toLowerCase().startsWith('armeabi')
          ? 'armeabi-v7a'
          : 'other';
  } else if (appProcessAbi) {
    applicationAbiLabel = formatAbiDisplay(appProcessAbi);
    resolvedAppAbi =
      appProcessAbi.toLowerCase() === 'arm64-v8a'
        ? 'arm64-v8a'
        : appProcessAbi.toLowerCase().startsWith('armeabi')
          ? 'armeabi-v7a'
          : 'other';
  } else if (isNative && archBreakdown.appProcessIs64Bit !== null) {
    if (archBreakdown.appProcessIs64Bit && archBreakdown.hasArm64Abi) {
      applicationAbiLabel = 'ARM64-v8a';
      resolvedAppAbi = 'arm64-v8a';
    } else if (!archBreakdown.appProcessIs64Bit && archBreakdown.hasArmv7Abi) {
      applicationAbiLabel = 'armeabi-v7a';
      resolvedAppAbi = 'armeabi-v7a';
    } else {
      applicationAbiLabel = archBreakdown.appProcessIs64Bit ? '64-bit APK' : '32-bit APK';
    }
  } else if (pointerBytes === 8) {
    applicationAbiLabel = 'ARM64-v8a (64-bit)';
    resolvedAppAbi = 'arm64-v8a';
  } else if (pointerBytes === 4) {
    applicationAbiLabel = 'armeabi-v7a (32-bit)';
    resolvedAppAbi = 'armeabi-v7a';
  }

  // 3. Detect 32-bit APK running on 64-bit ARM64 device
  const arm32ApkOnArm64Device =
    isNative &&
    archBreakdown.hasArm64Abi &&
    (resolvedAppAbi === 'armeabi-v7a' || archBreakdown.appProcessIs64Bit === false);

  const arm64ApkOnArm32Device =
    isNative &&
    !archBreakdown.hasArm64Abi &&
    archBreakdown.hasArmv7Abi &&
    (resolvedAppAbi === 'arm64-v8a' || archBreakdown.appProcessIs64Bit === true);

  let abiMismatchNotice: string | null = null;
  if (arm32ApkOnArm64Device) {
    abiMismatchNotice =
      'Perangkat mendukung ARM64-v8a, namun APK/proses yang berjalan berarsitektur 32-bit (armeabi-v7a). Runtime dipilih otomatis ke Wine ARM32 + Box86 agar sesuai ABI aplikasi.';
  } else if (arm64ApkOnArm32Device) {
    abiMismatchNotice =
      'APK 64-bit tidak cocok dengan perangkat ARMv7 32-bit. Gunakan build NEXORA-ARMv7-32bit.apk.';
  }

  // 4. Process Bitness
  let processBitnessLabel = 'Perlu JNI';
  if (isNative) {
    if (archBreakdown.appProcessIs64Bit === true || pointerBytes === 8) {
      processBitnessLabel = '64-bit';
    } else if (archBreakdown.appProcessIs64Bit === false || pointerBytes === 4) {
      processBitnessLabel = '32-bit';
    }
  } else if (archBreakdown.cpuIs64Bit === true) {
    processBitnessLabel = 'Hint 64-bit';
  } else if (archBreakdown.cpuIs64Bit === false) {
    processBitnessLabel = 'Hint 32-bit';
  }

  // 5. Selected Runtime (never force mismatched runtime)
  const canUseSelectedAbi =
    !arm64ApkOnArm32Device &&
    (archBreakdown.supportsArm64Runtime || archBreakdown.supportsArmv7Runtime);
  const selectedRuntimeAbi: 'arm64-v8a' | 'armeabi-v7a' | 'none' = !canUseSelectedAbi
    ? isNative
      ? 'none'
      : archBreakdown.activeAbi
    : archBreakdown.activeAbi === 'armeabi-v7a' || arm32ApkOnArm64Device
      ? 'armeabi-v7a'
      : 'arm64-v8a';

  const selectedRuntimeLabel =
    selectedRuntimeAbi === 'arm64-v8a'
      ? 'Wine ARM64 + Box64'
      : selectedRuntimeAbi === 'armeabi-v7a'
        ? 'Wine ARM32 + Box86'
        : 'Tidak Tersedia';

  // 6. Runtime Version (real from manifest / snapshot / installedVersion — never fabricated)
  const wineId = selectedRuntimeAbi === 'armeabi-v7a' ? 'wine-arm32' : 'wine-arm64';
  const manifestWine = manifest?.components?.find((c) => c.id === wineId);
  const rawVersion =
    installedVersion ||
    snapshot?.installedVersion ||
    manifestWine?.version ||
    manifest?.releaseTag ||
    null;
  const runtimeVersionLabel = rawVersion
    ? /^[vV]/.test(rawVersion) || rawVersion.includes('runtime')
      ? rawVersion
      : `v${rawVersion}`
    : 'Belum dirilis';

  // 7. Compatibility Status
  const snapIsMissing =
    snapshot?.state === 'RUNTIME_MISSING' ||
    Boolean(hasRuntimeMissingError);

  if (isNative && (archBreakdown.deviceStatus === 'DEVICE_UNSUPPORTED' || arm64ApkOnArm32Device)) {
    return {
      deviceAbiLabel,
      applicationAbiLabel,
      selectedRuntimeLabel,
      selectedRuntimeAbi: 'none',
      runtimeVersionLabel,
      processBitnessLabel,
      compatibilityKind: 'incompatible',
      compatibilityTitle: 'Tidak Kompatibel',
      compatibilityDescription:
        abiMismatchNotice || archBreakdown.reason,
      abiMismatchNotice,
      detectionBadgeLabel: 'Deteksi Selesai',
    };
  }

  if (!isNative && archBreakdown.deviceStatus === 'DEVICE_UNSUPPORTED') {
    return {
      deviceAbiLabel,
      applicationAbiLabel,
      selectedRuntimeLabel,
      selectedRuntimeAbi,
      runtimeVersionLabel,
      processBitnessLabel,
      compatibilityKind: 'pending_jni',
      compatibilityTitle: 'Perlu Verifikasi JNI',
      compatibilityDescription:
        'Mode preview browser tidak mengekspos ABI native penuh. Pasang APK NEXORA di Android 10+ untuk deteksi otomatis.',
      abiMismatchNotice,
      detectionBadgeLabel: 'Browser Hint',
    };
  }

  const abiDetectedBadge =
    selectedRuntimeAbi === 'armeabi-v7a'
      ? isNative
        ? 'ARMv7 Detected'
        : 'ARMv7 Hint'
      : selectedRuntimeAbi === 'arm64-v8a'
        ? isNative
          ? 'ARM64 Detected'
          : 'ARM64 Hint'
        : 'ABI Unknown';

  if (snapIsMissing && !isRuntimeSnapshotReady(snapshot)) {
    return {
      deviceAbiLabel,
      applicationAbiLabel,
      selectedRuntimeLabel,
      selectedRuntimeAbi,
      runtimeVersionLabel,
      processBitnessLabel,
      compatibilityKind: 'runtime_missing',
      compatibilityTitle: 'Runtime Missing',
      compatibilityDescription:
        abiMismatchNotice ||
        `${abiDetectedBadge} — perangkat kompatibel, namun paket runtime resmi belum terpasang atau belum dirilis (belum Runtime Ready).`,
      abiMismatchNotice,
      detectionBadgeLabel: abiDetectedBadge,
    };
  }

  return {
    deviceAbiLabel,
    applicationAbiLabel,
    selectedRuntimeLabel,
    selectedRuntimeAbi,
    runtimeVersionLabel,
    processBitnessLabel,
    compatibilityKind: 'compatible',
    compatibilityTitle: isNative ? 'Kompatibel (Belum Terpasang)' : 'Perlu Verifikasi Android',
    compatibilityDescription:
      abiMismatchNotice ||
      (selectedRuntimeAbi === 'armeabi-v7a'
        ? 'Perangkat terdeteksi ARMv7 32-bit (Wine Win32 wajib; Box86 opsional untuk x86). Tidak otomatis Runtime Ready sebelum artefak terverifikasi.'
        : 'Perangkat Anda mendukung profil ARM64-v8a (Wine ARM64 + Box64).'),
    abiMismatchNotice,
    detectionBadgeLabel: abiDetectedBadge,
  };
}

export type SevenStepId = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type SevenStepStatus = 'pending' | 'running' | 'completed' | 'failed';

export interface SevenStepItem {
  id: SevenStepId;
  label: string;
  status: SevenStepStatus;
  detail: string;
}

/**
 * Maps real 8-stage setup progress & native snapshot into the 7-step horizontal UI flow.
 * Never fabricates completion without real stage/snapshot evidence.
 */
export function buildSevenStepSetupProgress(params: {
  stages: ReadonlyArray<SetupStageItem>;
  status: FirstLaunchStatus;
  isBusy: boolean;
}): {
  steps: SevenStepItem[];
  currentStepNumber: number;
} {
  const byId = new Map<number, SetupStageItem>();
  for (const s of params.stages) byId.set(s.id, s);

  const pickStatus = (ids: number[]): SevenStepStatus => {
    const items = ids.map((id) => byId.get(id)).filter((x): x is SetupStageItem => Boolean(x));
    if (items.length === 0) return 'pending';
    if (items.some((x) => x.status === 'failed')) return 'failed';
    if (items.some((x) => x.status === 'running')) return 'running';
    if (items.every((x) => x.status === 'completed')) return 'completed';
    if (items.some((x) => x.status === 'blocked')) return 'failed';
    return 'pending';
  };

  const pickDetail = (ids: number[], fallback: string): string => {
    for (const id of ids) {
      const found = byId.get(id);
      if (found && found.detail) return found.detail;
    }
    return fallback;
  };

  const step1 = pickStatus([1]);
  let step2 = pickStatus([2, 3]);
  let step3 = pickStatus([6]);
  let step4 = pickStatus([4]);
  let step5 = pickStatus([5]);
  let step6 = pickStatus([7]);
  let step7 = pickStatus([8]);

  // Honor explicit native snapshot states for accurate live stepper updates
  if (params.status === 'INSTALLED') {
    step2 = 'completed';
    step3 = 'completed';
    step4 = 'completed';
    step5 = 'completed';
    step6 = 'completed';
    step7 = 'completed';
  } else if (params.status === 'DOWNLOADING' && params.isBusy) {
    step2 = 'running';
  } else if (params.status === 'VERIFYING' && params.isBusy) {
    if (step2 === 'pending') step2 = 'completed';
    step3 = 'running';
  } else if (params.status === 'INSTALLING' && params.isBusy) {
    if (step2 === 'pending') step2 = 'completed';
    if (step3 === 'pending') step3 = 'completed';
    step4 = 'running';
  } else if (params.status === 'DOWNLOAD_FAILED' || params.status === 'RUNTIME_MISSING') {
    if (step2 === 'pending') step2 = 'failed';
  } else if (params.status === 'CHECKSUM_FAILED') {
    if (step2 === 'pending') step2 = 'completed';
    step3 = 'failed';
  } else if (params.status === 'INSTALLATION_FAILED') {
    if (step2 === 'pending') step2 = 'completed';
    if (step3 === 'pending') step3 = 'completed';
    if (step4 === 'pending') step4 = 'failed';
  }

  const steps: SevenStepItem[] = [
    {
      id: 1,
      label: 'Deteksi Perangkat',
      status: step1,
      detail: pickDetail([1], 'Memeriksa ABI, Android version, RAM & GPU'),
    },
    {
      id: 2,
      label: 'Download Runtime',
      status: step2,
      detail: pickDetail([2, 3], 'Mengunduh runtime sesuai ABI aplikasi'),
    },
    {
      id: 3,
      label: 'Verifikasi File',
      status: step3,
      detail: pickDetail([6], 'Validasi integritas SHA-256 & header ELF'),
    },
    {
      id: 4,
      label: 'Ekstrak Komponen',
      status: step4,
      detail: pickDetail([4], 'Menyiapkan komponen grafis & arsip'),
    },
    {
      id: 5,
      label: 'Konfigurasi Lingkungan',
      status: step5,
      detail: pickDetail([5], 'Menyiapkan prefix & variabel lingkungan'),
    },
    {
      id: 6,
      label: 'Inisialisasi Engine',
      status: step6,
      detail: pickDetail([7], 'Memuat konfigurasi NEXORA Windows Engine'),
    },
    {
      id: 7,
      label: 'Selesai',
      status: step7,
      detail: pickDetail([8], 'Instalasi selesai dan siap dijalankan'),
    },
  ];

  // Current step number: running step > first failed step > last completed + 1 (clamped 1..7)
  const runningIdx = steps.findIndex((s) => s.status === 'running');
  if (runningIdx >= 0) return { steps, currentStepNumber: runningIdx + 1 };
  const failedIdx = steps.findIndex((s) => s.status === 'failed');
  if (failedIdx >= 0) return { steps, currentStepNumber: failedIdx + 1 };
  const allCompleted = steps.every((s) => s.status === 'completed');
  if (allCompleted) return { steps, currentStepNumber: 7 };
  const firstPendingIdx = steps.findIndex((s) => s.status === 'pending');
  return { steps, currentStepNumber: firstPendingIdx >= 0 ? firstPendingIdx + 1 : 1 };
}

