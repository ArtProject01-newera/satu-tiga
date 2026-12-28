export type AutoApkAbi = 'arm64-v8a' | 'armeabi-v7a';
export type AutoApkChannel = 'debug' | 'release';

export type AutoApkDecisionCase =
  | 'ARM64_64BIT_OS'
  | 'ARMV7_ONLY'
  | 'ARM64_CPU_32BIT_OS'
  | 'UNSUPPORTED';

export type AutoApkCompatibilityStatus =
  | 'COMPATIBLE_ARM64'
  | 'COMPATIBLE_ARMV7'
  | 'COMPATIBLE_ARMV7_FALLBACK_32BIT_OS'
  | 'INCOMPATIBLE'
  | 'PREVIEW_UNVERIFIED';

export type AutoApkFlowStepId =
  | 'open_page'
  | 'detect_arch'
  | 'select_apk'
  | 'download_apk'
  | 'verify_sha256'
  | 'confirm_install'
  | 'launch_nexora';

export type AutoApkFlowStepState = 'pending' | 'active' | 'done' | 'error' | 'skipped';

export interface AutoApkFlowStep {
  id: AutoApkFlowStepId;
  order: number;
  label: string;
  state: AutoApkFlowStepState;
  detail?: string;
}

export interface AutoApkVariantSpec {
  abi: AutoApkAbi;
  debugFileName: string;
  releaseFileName: string;
  applicationIdDebug: string;
  applicationIdRelease: string;
  nativeLibDir: string;
  elfSignature: string;
  bitnessLabel: '64-bit' | '32-bit';
}

export const AUTO_APK_VARIANTS: Record<AutoApkAbi, AutoApkVariantSpec> = {
  'arm64-v8a': {
    abi: 'arm64-v8a',
    debugFileName: 'NEXORA-ARM64-debug.apk',
    releaseFileName: 'NEXORA-ARM64.apk',
    applicationIdDebug: 'com.nexora.desktop.debug',
    applicationIdRelease: 'com.nexora.desktop',
    nativeLibDir: 'lib/arm64-v8a/',
    elfSignature: 'ELF64 AArch64',
    bitnessLabel: '64-bit',
  },
  'armeabi-v7a': {
    abi: 'armeabi-v7a',
    debugFileName: 'NEXORA-ARMv7-32bit-debug.apk',
    releaseFileName: 'NEXORA-ARMv7-32bit.apk',
    applicationIdDebug: 'com.nexora.desktop.debug',
    applicationIdRelease: 'com.nexora.desktop',
    nativeLibDir: 'lib/armeabi-v7a/',
    elfSignature: 'ELF32 ARM',
    bitnessLabel: '32-bit',
  },
};

export interface AutoApkDetectionInput {
  hardwareCpuArch: string;
  supportedAbis: string[];
  supported32BitAbis: string[];
  supported64BitAbis: string[];
  processIs64Bit: boolean;
  androidApiLevel: number;
  source: 'android_native_bridge' | 'browser_preview';
  channel?: AutoApkChannel;
}

export interface AutoApkDetectionResult {
  source: 'android_native_bridge' | 'browser_preview';
  decisionCase: AutoApkDecisionCase;
  compatibilityStatus: AutoApkCompatibilityStatus;
  compatibilityLabel: string;
  cpuArchitectureLabel: string;
  cpuIsArm64: boolean;
  androidOsBitness: '64-bit' | '32-bit' | 'Unknown';
  processIs64Bit: boolean | null;
  supportedAbis: string[];
  supported32BitAbis: string[];
  supported64BitAbis: string[];
  androidApiLevel: number;
  selectedAbi: AutoApkAbi | null;
  selectedApkFileName: string | null;
  selectedVariant: AutoApkVariantSpec | null;
  arm64Blocked: boolean;
  canInstall: boolean;
  reason: string;
  warnings: string[];
}

export interface Sha256VerificationOutcome {
  status: 'VERIFIED' | 'MISMATCH' | 'DIGEST_NOT_PUBLISHED';
  computedSha256: string;
  expectedSha256: string | null;
  message: string;
}

interface NexoraBridgeWindow extends Window {
  NexoraAndroidBridge?: {
    getAutoApkDetectionJson?: () => string;
    getRuntimeDeviceReportJson?: () => string;
    downloadAndInstallAutoApk?: (
      downloadUrl: string,
      fileName: string,
      expectedAbi: string,
      expectedSha256: string
    ) => string;
    launchNexoraApp?: () => boolean;
  };
}

function normalizeAbiList(list: string[]): string[] {
  return Array.from(new Set(list.map((item) => item.trim()).filter(Boolean)));
}

function hasAbi(list: string[], target: string): boolean {
  const lower = target.toLowerCase();
  return list.some((entry) => entry.toLowerCase() === lower);
}

function isArm64CpuName(arch: string): boolean {
  const lower = arch.toLowerCase();
  // armv8l is 32-bit ARM userspace on ARMv8 silicon, never ARM64.
  return (
    lower.includes('arm64') ||
    lower.includes('aarch64') ||
    lower.includes('armv9') ||
    (lower.includes('armv8') && !lower.includes('armv8l'))
  );
}

function isArmv7CpuName(arch: string): boolean {
  const lower = arch.toLowerCase();
  return lower.includes('armv7') || lower.includes('armeabi-v7a') || lower.includes('arm32');
}

export function formatCpuArchitectureLabel(
  hardwareCpuArch: string,
  supportedAbis: string[],
  supported64BitAbis: string[]
): string {
  const raw = hardwareCpuArch.trim();
  if (isArm64CpuName(raw) || hasAbi(supported64BitAbis, 'arm64-v8a') || hasAbi(supportedAbis, 'arm64-v8a')) {
    return raw ? `ARM64 (${raw})` : 'ARM64 (arm64-v8a)';
  }
  if (isArmv7CpuName(raw) || hasAbi(supportedAbis, 'armeabi-v7a')) {
    return raw ? `ARMv7 32-bit (${raw})` : 'ARMv7 (armeabi-v7a)';
  }
  return raw || 'Tidak terdeteksi';
}

/**
 * Core deterministic auto-selection logic:
 * - Case A: ARM64 + OS 64-bit (SUPPORTED_64_BIT_ABIS has arm64-v8a) + Process.is64Bit() => NEXORA-ARM64
 * - Case C: ARM64 CPU + Android OS 32-bit (no arm64-v8a in SUPPORTED_64_BIT_ABIS or !is64Bit) => NEXORA-ARMv7-32bit
 * - Case B: ARMv7 only => NEXORA-ARMv7-32bit
 * - Unsupported: Android API < 29 or neither ABI supported => blocked (null)
 */
export function evaluateAutoApkSelection(
  input: AutoApkDetectionInput
): AutoApkDetectionResult {
  const channel: AutoApkChannel = input.channel ?? 'debug';
  const supportedAbis = normalizeAbiList(input.supportedAbis);
  const supported32BitAbis = normalizeAbiList(input.supported32BitAbis);
  const supported64BitAbis = normalizeAbiList(input.supported64BitAbis);
  const warnings: string[] = [];

  const cpuIsArm64 =
    isArm64CpuName(input.hardwareCpuArch) ||
    hasAbi(supportedAbis, 'arm64-v8a') ||
    hasAbi(supported64BitAbis, 'arm64-v8a');
  const osSupportsArm64 =
    hasAbi(supportedAbis, 'arm64-v8a') &&
    hasAbi(supported64BitAbis, 'arm64-v8a');
  const supportsArmv7 =
    hasAbi(supportedAbis, 'armeabi-v7a') ||
    hasAbi(supported32BitAbis, 'armeabi-v7a');

  const allAbisEmpty =
    supportedAbis.length === 0 &&
    supported32BitAbis.length === 0 &&
    supported64BitAbis.length === 0;
  const androidOsIs64Bit = supported64BitAbis.length > 0 && osSupportsArm64;
  const androidOsBitness: '64-bit' | '32-bit' | 'Unknown' =
    allAbisEmpty
      ? 'Unknown'
      : androidOsIs64Bit
        ? '64-bit'
        : '32-bit';
  if (allAbisEmpty) {
    warnings.push('UNKNOWN: Data Build.SUPPORTED_ABIS kosong — lakukan pemeriksaan ulang ABI perangkat.');
  }

  const cpuArchitectureLabel = formatCpuArchitectureLabel(
    input.hardwareCpuArch,
    supportedAbis,
    supported64BitAbis
  );

  // Enforce minimum API 29 only when real Android API level is reported.
  if (input.source === 'android_native_bridge' && input.androidApiLevel > 0 && input.androidApiLevel < 29) {
    return {
      source: input.source,
      decisionCase: 'UNSUPPORTED',
      compatibilityStatus: 'INCOMPATIBLE',
      compatibilityLabel: 'Tidak Kompatibel (API < 29)',
      cpuArchitectureLabel,
      cpuIsArm64,
      androidOsBitness,
      processIs64Bit: input.processIs64Bit,
      supportedAbis,
      supported32BitAbis,
      supported64BitAbis,
      androidApiLevel: input.androidApiLevel,
      selectedAbi: null,
      selectedApkFileName: null,
      selectedVariant: null,
      arm64Blocked: true,
      canInstall: false,
      reason: `Android API ${input.androidApiLevel} berada di bawah batas minimum API 29 (Android 10).`,
      warnings: ['Instalasi diblokir karena versi Android tidak memenuhi minSdk 29.'],
    };
  }

  // Case A: Full 64-bit ARM64 CPU + 64-bit Android OS + 64-bit process.
  if (osSupportsArm64 && input.processIs64Bit) {
    const variant = AUTO_APK_VARIANTS['arm64-v8a'];
    return {
      source: input.source,
      decisionCase: 'ARM64_64BIT_OS',
      compatibilityStatus:
        input.source === 'browser_preview' ? 'PREVIEW_UNVERIFIED' : 'COMPATIBLE_ARM64',
      compatibilityLabel:
        input.source === 'browser_preview'
          ? 'Preview Browser (Perlu Verifikasi Android)'
          : 'Kompatibel — ARM64 (64-bit)',
      cpuArchitectureLabel,
      cpuIsArm64: true,
      androidOsBitness: '64-bit',
      processIs64Bit: true,
      supportedAbis,
      supported32BitAbis,
      supported64BitAbis,
      androidApiLevel: input.androidApiLevel,
      selectedAbi: 'arm64-v8a',
      selectedApkFileName:
        channel === 'debug' ? variant.debugFileName : variant.releaseFileName,
      selectedVariant: variant,
      arm64Blocked: false,
      canInstall: true,
      reason:
        'Perangkat mendukung arm64-v8a pada Build.SUPPORTED_ABIS, Build.SUPPORTED_64_BIT_ABIS, dan Process.is64Bit() = true.',
      warnings,
    };
  }

  // Case C: ARM64 CPU detected, BUT Android OS is 32-bit (no arm64-v8a in SUPPORTED_64_BIT_ABIS or Process.is64Bit() is false).
  if (cpuIsArm64 && supportsArmv7 && (!osSupportsArm64 || !input.processIs64Bit)) {
    const variant = AUTO_APK_VARIANTS['armeabi-v7a'];
    if (!osSupportsArm64) {
      warnings.push(
        'CPU mendukung ARM64, tetapi OS Android hanya berjalan 32-bit (arm64-v8a tidak ada di Build.SUPPORTED_64_BIT_ABIS). APK ARM64 diblokir.'
      );
    } else {
      warnings.push(
        'Process.is64Bit() bernilai false — proses Android berjalan dalam mode 32-bit. Memilih APK ARMv7 untuk mencegah ketidakcocokan ABI.'
      );
    }
    return {
      source: input.source,
      decisionCase: 'ARM64_CPU_32BIT_OS',
      compatibilityStatus:
        input.source === 'browser_preview'
          ? 'PREVIEW_UNVERIFIED'
          : 'COMPATIBLE_ARMV7_FALLBACK_32BIT_OS',
      compatibilityLabel: 'Kompatibel — ARMv7 (OS 32-bit)',
      cpuArchitectureLabel,
      cpuIsArm64: true,
      androidOsBitness: '32-bit',
      processIs64Bit: input.processIs64Bit,
      supportedAbis,
      supported32BitAbis,
      supported64BitAbis,
      androidApiLevel: input.androidApiLevel,
      selectedAbi: 'armeabi-v7a',
      selectedApkFileName:
        channel === 'debug' ? variant.debugFileName : variant.releaseFileName,
      selectedVariant: variant,
      arm64Blocked: true,
      canInstall: true,
      reason:
        'CPU ARM64 terdeteksi, namun Android OS hanya mengizinkan 32-bit. Sistem otomatis memilih NEXORA-ARMv7-32bit dan memblokir APK ARM64.',
      warnings,
    };
  }

  // Case B: ARMv7-only device.
  if (supportsArmv7) {
    const variant = AUTO_APK_VARIANTS['armeabi-v7a'];
    return {
      source: input.source,
      decisionCase: 'ARMV7_ONLY',
      compatibilityStatus:
        input.source === 'browser_preview' ? 'PREVIEW_UNVERIFIED' : 'COMPATIBLE_ARMV7',
      compatibilityLabel: 'Kompatibel — ARMv7 (32-bit)',
      cpuArchitectureLabel,
      cpuIsArm64: false,
      androidOsBitness: '32-bit',
      processIs64Bit: input.processIs64Bit,
      supportedAbis,
      supported32BitAbis,
      supported64BitAbis,
      androidApiLevel: input.androidApiLevel,
      selectedAbi: 'armeabi-v7a',
      selectedApkFileName:
        channel === 'debug' ? variant.debugFileName : variant.releaseFileName,
      selectedVariant: variant,
      arm64Blocked: true,
      canInstall: true,
      reason:
        'Perangkat hanya mendukung arsitektur ARMv7 (armeabi-v7a) 32-bit. Sistem otomatis memilih NEXORA-ARMv7-32bit.',
      warnings,
    };
  }

  // Browser preview fallback when no Android ABI list is accessible.
  if (input.source === 'browser_preview') {
    const isArmv7Hint = isArmv7CpuName(input.hardwareCpuArch);
    const isArm64Hint = isArm64CpuName(input.hardwareCpuArch);
    warnings.push(
      'Membuka di browser web: API Android Build.SUPPORTED_ABIS & Process.is64Bit() hanya tersedia di dalam APK NEXORA Android.'
    );
    if (isArmv7Hint) {
      const variant = AUTO_APK_VARIANTS['armeabi-v7a'];
      return {
        source: 'browser_preview',
        decisionCase: 'ARMV7_ONLY',
        compatibilityStatus: 'PREVIEW_UNVERIFIED',
        compatibilityLabel: 'Preview Browser — Rekomendasi ARMv7',
        cpuArchitectureLabel,
        cpuIsArm64: false,
        androidOsBitness: '32-bit',
        processIs64Bit: null,
        supportedAbis: [],
        supported32BitAbis: ['armeabi-v7a'],
        supported64BitAbis: [],
        androidApiLevel: 0,
        selectedAbi: 'armeabi-v7a',
        selectedApkFileName:
          channel === 'debug' ? variant.debugFileName : variant.releaseFileName,
        selectedVariant: variant,
        arm64Blocked: true,
        canInstall: false,
        reason:
          'Hint browser menunjukkan arsitektur ARMv7 32-bit. Verifikasi akhir dilakukan otomatis oleh Android saat memasang APK.',
        warnings,
      };
    }
    if (isArm64Hint) {
      const variant = AUTO_APK_VARIANTS['arm64-v8a'];
      warnings.push(
        'Status bitness OS Android belum bisa diverifikasi dari browser. Jika OS ternyata 32-bit, sistem Android akan otomatis beralih ke ARMv7.'
      );
      return {
        source: 'browser_preview',
        decisionCase: 'ARM64_64BIT_OS',
        compatibilityStatus: 'PREVIEW_UNVERIFIED',
        compatibilityLabel: 'Preview Browser — Perlu Cek OS 64-bit',
        cpuArchitectureLabel,
        cpuIsArm64: true,
        androidOsBitness: 'Unknown',
        processIs64Bit: null,
        supportedAbis: [],
        supported32BitAbis: [],
        supported64BitAbis: [],
        androidApiLevel: 0,
        selectedAbi: 'arm64-v8a',
        selectedApkFileName:
          channel === 'debug' ? variant.debugFileName : variant.releaseFileName,
        selectedVariant: variant,
        arm64Blocked: false,
        canInstall: false,
        reason:
          'Hint browser menunjukkan arsitektur ARM64. Untuk memastikan OS Android benar-benar 64-bit, jalankan deteksi langsung di perangkat Android.',
        warnings,
      };
    }
  }

  return {
    source: input.source,
    decisionCase: 'UNSUPPORTED',
    compatibilityStatus: 'INCOMPATIBLE',
    compatibilityLabel: 'Tidak Kompatibel',
    cpuArchitectureLabel,
    cpuIsArm64,
    androidOsBitness,
    processIs64Bit: input.processIs64Bit,
    supportedAbis,
    supported32BitAbis,
    supported64BitAbis,
    androidApiLevel: input.androidApiLevel,
    selectedAbi: null,
    selectedApkFileName: null,
    selectedVariant: null,
    arm64Blocked: true,
    canInstall: false,
    reason:
      'Arsitektur perangkat tidak mendukung arm64-v8a (64-bit) maupun armeabi-v7a (32-bit). Instalasi diblokir.',
    warnings: [
      ...warnings,
      'NEXORA hanya mendukung perangkat Android 10+ dengan ABI arm64-v8a atau armeabi-v7a.',
    ],
  };
}

/**
 * Strictly blocks installing an APK whose ABI does not match the detected Android OS capability.
 */
export function guardApkCompatibility(
  detection: AutoApkDetectionResult,
  targetApkAbi: AutoApkAbi | null
): { allowed: boolean; reason: string } {
  if (!detection.selectedAbi || detection.decisionCase === 'UNSUPPORTED') {
    return {
      allowed: false,
      reason: 'Perangkat tidak didukung untuk APK ARM64 maupun ARMv7.',
    };
  }
  if (!targetApkAbi) {
    return {
      allowed: false,
      reason: 'ABI berkas APK tidak dapat dipastikan. Instalasi diblokir.',
    };
  }
  if (targetApkAbi === 'arm64-v8a' && detection.arm64Blocked) {
    return {
      allowed: false,
      reason:
        'APK ARM64 diblokir: perangkat atau Android OS ini tidak mendukung eksekusi 64-bit secara penuh.',
    };
  }
  if (targetApkAbi !== detection.selectedAbi) {
    return {
      allowed: false,
      reason: `APK ${targetApkAbi} tidak cocok dengan arsitektur terpilih (${detection.selectedAbi}). Gunakan ${detection.selectedApkFileName ?? detection.selectedAbi}.`,
    };
  }
  return {
    allowed: true,
    reason: `APK ${targetApkAbi} cocok dengan perangkat (${detection.compatibilityLabel}).`,
  };
}

function getNexoraBridge(): NexoraBridgeWindow['NexoraAndroidBridge'] | undefined {
  if (typeof window === 'undefined') return undefined;
  return (window as NexoraBridgeWindow).NexoraAndroidBridge;
}

export function isNativeAutoApkBridgeAvailable(): boolean {
  const bridge = getNexoraBridge();
  return Boolean(
    bridge &&
      (typeof bridge.getAutoApkDetectionJson === 'function' ||
        typeof bridge.getRuntimeDeviceReportJson === 'function')
  );
}

export function probeDeviceForAutoApk(channel: AutoApkChannel = 'debug'): AutoApkDetectionResult {
  const bridge = getNexoraBridge();

  if (bridge?.getAutoApkDetectionJson) {
    try {
      const parsed = JSON.parse(bridge.getAutoApkDetectionJson()) as Record<string, unknown>;
      return evaluateAutoApkSelection({
        hardwareCpuArch: String(parsed.hardwareCpuArch ?? parsed.cpuArch ?? ''),
        supportedAbis: Array.isArray(parsed.supportedAbis)
          ? parsed.supportedAbis.map(String)
          : [],
        supported32BitAbis: Array.isArray(parsed.supported32BitAbis)
          ? parsed.supported32BitAbis.map(String)
          : [],
        supported64BitAbis: Array.isArray(parsed.supported64BitAbis)
          ? parsed.supported64BitAbis.map(String)
          : [],
        processIs64Bit: Boolean(parsed.processIs64Bit),
        androidApiLevel: Number(parsed.androidApiLevel ?? parsed.sdkInt ?? 0),
        source: 'android_native_bridge',
        channel,
      });
    } catch {
      // Fall through to getRuntimeDeviceReportJson.
    }
  }

  if (bridge?.getRuntimeDeviceReportJson) {
    try {
      const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson()) as Record<string, unknown>;
      const supportedAbis = Array.isArray(parsed.supportedAbis)
        ? parsed.supportedAbis.map(String)
        : [];
      const supported32BitAbis = Array.isArray(parsed.supported32BitAbis)
        ? parsed.supported32BitAbis.map(String)
        : [];
      const supported64BitAbis = Array.isArray(parsed.supported64BitAbis)
        ? parsed.supported64BitAbis.map(String)
        : [];
      const processIs64Bit =
        typeof parsed.appProcessIs64Bit === 'boolean'
          ? parsed.appProcessIs64Bit
          : typeof parsed.processIs64Bit === 'boolean'
            ? parsed.processIs64Bit
            : supported64BitAbis.includes('arm64-v8a');
      return evaluateAutoApkSelection({
        hardwareCpuArch: String(parsed.hardwareCpuArch ?? parsed.primaryAbi ?? ''),
        supportedAbis,
        supported32BitAbis,
        supported64BitAbis,
        processIs64Bit,
        androidApiLevel: Number(parsed.sdkInt ?? parsed.androidApiLevel ?? 0),
        source: 'android_native_bridge',
        channel,
      });
    } catch {
      // Fall through to browser hint.
    }
  }

  // Honest browser preview detection (never pretends Android OS bitness was verified via JNI).
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform : '';
  const combined = `${platform} ${ua}`;
  let hintArch = platform || 'browser-host';
  if (/aarch64|arm64|armv8/i.test(combined)) {
    hintArch = 'aarch64';
  } else if (/armv7|armeabi-v7a|arm32|arm\b/i.test(combined)) {
    hintArch = 'armv7l';
  }

  return evaluateAutoApkSelection({
    hardwareCpuArch: hintArch,
    supportedAbis: [],
    supported32BitAbis: [],
    supported64BitAbis: [],
    processIs64Bit: false,
    androidApiLevel: 0,
    source: 'browser_preview',
    channel,
  });
}

export function triggerNativeAutoApkInstall(params: {
  downloadUrl: string;
  fileName: string;
  expectedAbi: AutoApkAbi;
  expectedSha256: string | null;
}): { ok: boolean; status: string; message: string } | null {
  const bridge = getNexoraBridge();
  if (!bridge?.downloadAndInstallAutoApk) return null;
  try {
    const raw = bridge.downloadAndInstallAutoApk(
      params.downloadUrl,
      params.fileName,
      params.expectedAbi,
      params.expectedSha256 ?? ''
    );
    const parsed = JSON.parse(raw) as { ok?: boolean; status?: string; message?: string };
    return {
      ok: Boolean(parsed.ok),
      status: String(parsed.status ?? 'unknown'),
      message: String(parsed.message ?? ''),
    };
  } catch (err) {
    return {
      ok: false,
      status: 'bridge_error',
      message: err instanceof Error ? err.message : 'Gagal memanggil native installer.',
    };
  }
}

export function triggerNativeLaunchNexora(): boolean {
  const bridge = getNexoraBridge();
  if (!bridge?.launchNexoraApp) return false;
  try {
    return Boolean(bridge.launchNexoraApp());
  } catch {
    return false;
  }
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeHexEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function verifySha256Hex(
  bytes: Uint8Array,
  expectedSha256: string | null | undefined
): Promise<Sha256VerificationOutcome> {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  const digestBuf = await crypto.subtle.digest('SHA-256', buffer);
  const computed = bytesToHex(new Uint8Array(digestBuf)).toLowerCase();
  const normalizedExpected = expectedSha256?.trim().toLowerCase() || null;

  if (!normalizedExpected || !/^[0-9a-f]{64}$/.test(normalizedExpected)) {
    return {
      status: 'DIGEST_NOT_PUBLISHED',
      computedSha256: computed,
      expectedSha256: null,
      message:
        'SHA-256 dihitung, tetapi GitHub Release tidak menyertakan digest pembanding.',
    };
  }

  if (!constantTimeHexEquals(computed, normalizedExpected)) {
    return {
      status: 'MISMATCH',
      computedSha256: computed,
      expectedSha256: normalizedExpected,
      message: 'Verifikasi SHA-256 GAGAL — berkas APK korup atau tidak sesuai rilis resmi.',
    };
  }

  return {
    status: 'VERIFIED',
    computedSha256: computed,
    expectedSha256: normalizedExpected,
    message: 'Verifikasi SHA-256 cocok 100% dengan digest resmi.',
  };
}

export function createInitialAutoApkFlowSteps(): AutoApkFlowStep[] {
  return [
    { id: 'open_page', order: 1, label: 'Buka halaman download', state: 'done' },
    { id: 'detect_arch', order: 2, label: 'Deteksi arsitektur perangkat', state: 'pending' },
    { id: 'select_apk', order: 3, label: 'Pilih APK yang cocok otomatis', state: 'pending' },
    { id: 'download_apk', order: 4, label: 'Download APK yang cocok', state: 'pending' },
    { id: 'verify_sha256', order: 5, label: 'Verifikasi SHA-256', state: 'pending' },
    { id: 'confirm_install', order: 6, label: 'Konfirmasi instalasi Android', state: 'pending' },
    { id: 'launch_nexora', order: 7, label: 'Jalankan NEXORA', state: 'pending' },
  ];
}
