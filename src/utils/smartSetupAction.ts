import type { NativeRuntimeSnapshot } from './applicationLaunchManager';
import type { Box64SmartStatus } from './box64SmartValidator';

export type SmartSetupButtonState =
  | 'NOT_INSTALLED'
  | 'DOWNLOADING'
  | 'DOWNLOADED_NOT_CONFIGURED'
  | 'READY_MANAGED'
  | 'COMPONENT_ERROR';

export interface SmartSetupActionDescriptor {
  state: SmartSetupButtonState;
  label: string;
  labelEn: string;
  description: string;
  progressPercent: number | null;
  buttonClass: string;
  wizardCompleted: boolean;
}

export interface ManagedRuntimeComponent {
  id: string;
  name: string;
  roleLabel: string;
  version: string | null;
  architecture: string;
  license: string;
  installStatus: 'INSTALLED' | 'DOWNLOADING' | 'MISSING' | 'ERROR' | 'CONTRACT_READY';
  validationStatus:
    | 'VALIDATED'
    | 'NEEDS_VALIDATION'
    | 'FAILED'
    | 'PARTIALLY_VALIDATED'
    | 'INVALID'
    | 'VALIDATING'
    | 'CONTRACT_ONLY';
  sourceNote: string;
  canDownloadIndividually: boolean;
  componentIdForBridge?: string;
}

export interface PersistedSmartSetupState {
  buttonState: SmartSetupButtonState;
  verifiedComponentIds: string[];
  box64Validated: boolean;
  completedAtIso: string | null;
  updatedAtIso: string;
}

export const SMART_SETUP_STORAGE_KEY = 'nexora.runtime.smartSetup.v1';

const REQUIRED_CORE_IDS = ['wine-arm64', 'box64-dynarec'] as const;
const ARM64_GRAPHICS_BACKEND_IDS = ['mesa-fallback', 'mesa-turnip', 'mesa-turnip-adreno'] as const;

const ERROR_STATES = new Set([
  'ERROR',
  'FAILED',
  'DOWNLOAD_FAILED',
  'CHECKSUM_FAILED',
  'INSTALLATION_FAILED',
  'DEVICE_UNSUPPORTED',
]);

function extractComponentVersionFromLogs(
  nativeSnapshot: NativeRuntimeSnapshot | null,
  componentId: string
): string | null {
  const fromState = nativeSnapshot?.componentStates?.[componentId]?.version;
  if (typeof fromState === 'string' && fromState.trim().length > 0) {
    return fromState.trim();
  }
  const logs = nativeSnapshot?.logs;
  if (!Array.isArray(logs)) return null;
  const pattern = new RegExp(`${componentId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}@([A-Za-z0-9._+-]+)`, 'i');
  for (let i = logs.length - 1; i >= 0; i--) {
    const msg = String(logs[i]?.message || '');
    const m = msg.match(pattern);
    if (m?.[1] && m[1] !== '?') return m[1];
  }
  return null;
}

/**
 * Computes the exact dynamic Setup Wizard button state from real installation
 * and validation signals. Download completion alone NEVER marks runtime ready.
 */
export function resolveSmartSetupAction(input: {
  nativeSnapshot: NativeRuntimeSnapshot | null;
  box64Status: Box64SmartStatus;
  bridgeAvailable: boolean;
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
}): SmartSetupActionDescriptor {
  const targetAbi = input.targetAbi ?? 'arm64-v8a';
  const isArmv7 = targetAbi === 'armeabi-v7a';
  const requiredCoreIds = isArmv7 ? (['wine-arm32'] as const) : REQUIRED_CORE_IDS;
  const snap = input.nativeSnapshot;
  const rawState = snap?.state || 'NOT_INSTALLED';
  const verified = new Set(Array.isArray(snap?.verifiedComponentIds) ? snap.verifiedComponentIds : []);
  const failed = Array.isArray(snap?.failedComponentIds) ? snap.failedComponentIds : [];
  const pct = Math.max(0, Math.min(100, Number(snap?.progressPercent) || 0));

  // 1) Downloading in progress
  if (rawState === 'DOWNLOADING' || rawState === 'INSTALLING') {
    return {
      state: 'DOWNLOADING',
      label: 'Mengunduh Komponen...',
      labelEn: 'Downloading Components...',
      description: snap?.activePhase || 'Unduhan komponen runtime sedang berlangsung.',
      progressPercent: pct,
      buttonClass: 'bg-sky-600 hover:bg-sky-500 text-white',
      wizardCompleted: false,
    };
  }

  // 2) Component error / checksum failure / extraction failure / Box64 failed (ARM64 only)
  const translatorFailed = !isArmv7 && input.box64Status === 'FAILED';
  if (ERROR_STATES.has(rawState) || failed.length > 0 || translatorFailed) {
    return {
      state: 'COMPONENT_ERROR',
      label: 'Perbaiki Runtime',
      labelEn: 'Repair Runtime',
      description: translatorFailed
        ? 'Validasi Box64 menemukan masalah atau konfigurasi tidak valid.'
        : snap?.message || 'Ditemukan error komponen runtime yang perlu diperbaiki.',
      progressPercent: null,
      buttonClass: 'bg-rose-600 hover:bg-rose-500 text-white',
      wizardCompleted: false,
    };
  }

  const componentStates = snap?.componentStates ?? {};
  const isValidatedState = (id: string) =>
    componentStates[id]?.status === 'INSTALLED' && componentStates[id]?.validationStatus === 'VALIDATED';
  const hasArm64GraphicsBackend = ARM64_GRAPHICS_BACKEND_IDS.some(
    (id) => verified.has(id) || isValidatedState(id)
  );
  const hasArmv7GraphicsBackend =
    verified.has('mesa-fallback-armv7') ||
    verified.has('mesa-turnip-armv7') ||
    isValidatedState('mesa-fallback-armv7') ||
    isValidatedState('mesa-turnip-armv7') ||
    componentStates['mesa-fallback-armv7']?.status === 'SYSTEM' ||
    Boolean(snap?.selectedGraphics && snap.selectedGraphics !== 'UNAVAILABLE');
  const allCoreVerified = isArmv7
    ? requiredCoreIds.every((id) => verified.has(id) || isValidatedState(id)) &&
      hasArmv7GraphicsBackend
    : requiredCoreIds.every((id) => verified.has(id) || isValidatedState(id)) &&
      hasArm64GraphicsBackend;
  const translatorValidated = isArmv7 ? true : input.box64Status === 'VALIDATED';

  // 3) All components installed, configured, AND genuinely validated (never in Web Preview!)
  if (
    input.bridgeAvailable &&
    rawState === 'READY' &&
    Boolean(snap?.canOpenRuntime) &&
    allCoreVerified &&
    translatorValidated
  ) {
    return {
      state: 'READY_MANAGED',
      label: 'Kelola Runtime',
      labelEn: 'Manage Runtime',
      description: 'Seluruh komponen inti telah terpasang, dikonfigurasi, dan tervalidasi penuh.',
      progressPercent: null,
      buttonClass: 'bg-emerald-600 hover:bg-emerald-500 text-white',
      wizardCompleted: true,
    };
  }

  // 4) Downloaded or partially verified, but NOT fully configured/validated yet
  const hasDownloadedBytes = (Number(snap?.downloadedBytes) || 0) > 0;
  const inPostDownloadPhase =
    rawState === 'CONFIGURING' ||
    rawState === 'VERIFYING' ||
    rawState === 'TESTING' ||
    rawState === 'VERIFIED' ||
    rawState === 'INSTALLED' ||
    rawState === 'READY';
  if (verified.size > 0 || hasDownloadedBytes || inPostDownloadPhase) {
    return {
      state: 'DOWNLOADED_NOT_CONFIGURED',
      label: 'Selesaikan Penyiapan',
      labelEn: 'Finish Setup',
      description:
        allCoreVerified && !translatorValidated
          ? 'Komponen terpasang, namun validasi Box64 belum selesai.'
          : 'Sebagian komponen sudah diunduh — selesaikan konfigurasi dan validasi sebelum digunakan.',
      progressPercent: null,
      buttonClass: 'bg-amber-600 hover:bg-amber-500 text-white',
      wizardCompleted: false,
    };
  }

  // 5) Not installed (default honest state)
  return {
    state: 'NOT_INSTALLED',
    label: 'Buka Setup Wizard',
    labelEn: 'Open Setup Wizard',
    description: 'Runtime belum terpasang. Mulai Setup Wizard untuk menyiapkan komponen.',
    progressPercent: null,
    buttonClass: 'nexora-accent-btn text-white',
    wizardCompleted: false,
  };
}

export function buildManagedRuntimeComponents(input: {
  nativeSnapshot: NativeRuntimeSnapshot | null;
  box64Status: Box64SmartStatus;
  box64Version: string | null;
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
}): ManagedRuntimeComponent[] {
  const targetAbi = input.targetAbi ?? 'arm64-v8a';
  const snap = input.nativeSnapshot;
  const verified = new Set(Array.isArray(snap?.verifiedComponentIds) ? snap.verifiedComponentIds : []);
  const failed = new Set(Array.isArray(snap?.failedComponentIds) ? snap.failedComponentIds : []);
  const activeId = snap?.activeComponentId || '';
  const isDownloading = snap?.state === 'DOWNLOADING' || snap?.state === 'INSTALLING';

  const statusFor = (id: string): ManagedRuntimeComponent['installStatus'] => {
    if (isDownloading && activeId === id) return 'DOWNLOADING';
    if (failed.has(id)) return 'ERROR';
    if (verified.has(id)) return 'INSTALLED';
    return 'MISSING';
  };

  const validationForNative = (id: string): ManagedRuntimeComponent['validationStatus'] => {
    if (failed.has(id)) return 'INVALID';
    if (verified.has(id) && snap?.state === 'READY') return 'VALIDATED';
    return 'NEEDS_VALIDATION';
  };

  if (targetAbi === 'armeabi-v7a') {
    return [
      {
        id: 'wine-arm32',
        name: 'Wine 32-bit Android Backend',
        roleLabel: 'Windows x86 32-bit API Translation Layer',
        version: extractComponentVersionFromLogs(snap, 'wine-arm32'),
        architecture: 'armeabi-v7a (ELF32 EM_ARM)',
        license: 'LGPL-2.1',
        installStatus: statusFor('wine-arm32'),
        validationStatus: validationForNative('wine-arm32'),
        sourceNote: 'Manifest runtime-armv7.json — verifikasi SHA-256 & ELF32 EM_ARM (40). Tanpa Box64.',
        canDownloadIndividually: true,
        componentIdForBridge: 'wine-arm32',
      },
      {
        id: 'box86-dynarec',
        name: 'Box86 (Opsional x86 → ARMv7)',
        roleLabel: 'x86 32-bit Translator (Bila Diperlukan)',
        version: extractComponentVersionFromLogs(snap, 'box86-dynarec'),
        architecture: 'x86 → armeabi-v7a',
        license: 'MIT',
        installStatus: statusFor('box86-dynarec'),
        validationStatus: validationForNative('box86-dynarec'),
        sourceNote: 'Hanya digunakan jika runtime membutuhkan translasi instruksi x86 32-bit pada ARMv7.',
        canDownloadIndividually: true,
        componentIdForBridge: 'box86-dynarec',
      },
      {
        id: 'mesa-fallback-armv7',
        name: 'System Vulkan / OpenGL ES (ARMv7)',
        roleLabel: '32-bit Host Graphics Backend',
        version:
          snap?.selectedGraphics && snap.selectedGraphics !== 'UNAVAILABLE'
            ? snap.selectedGraphics
            : extractComponentVersionFromLogs(snap, 'mesa-fallback-armv7'),
        architecture: 'armeabi-v7a (Vulkan / GLES 3.0+)',
        license: 'MIT',
        installStatus:
          failed.has('mesa-fallback-armv7')
            ? 'ERROR'
            : verified.has('mesa-fallback-armv7') ||
                snap?.componentStates?.['mesa-fallback-armv7']?.status === 'SYSTEM' ||
                Boolean(snap?.selectedGraphics && snap.selectedGraphics !== 'UNAVAILABLE')
              ? 'INSTALLED'
              : 'MISSING',
        validationStatus:
          failed.has('mesa-fallback-armv7')
            ? 'INVALID'
            : verified.has('mesa-fallback-armv7') ||
                snap?.componentStates?.['mesa-fallback-armv7']?.status === 'SYSTEM' ||
                Boolean(snap?.selectedGraphics && snap.selectedGraphics !== 'UNAVAILABLE')
              ? 'VALIDATED'
              : 'NEEDS_VALIDATION',
        sourceNote: 'Menggunakan driver Vulkan sistem atau OpenGL ES 3.0+ perangkat ARMv7 (tidak perlu unduhan arsip terpisah).',
        canDownloadIndividually: false,
        componentIdForBridge: 'mesa-fallback-armv7',
      },
      {
        id: 'cpu-arch-armv7',
        name: 'CPU Translation Interface (ARMv7)',
        roleLabel: 'Modular Adapter Contract (32-bit)',
        version: '1.0',
        architecture: 'armeabi-v7a (native interface)',
        license: 'Apache-2.0',
        installStatus: 'CONTRACT_READY',
        validationStatus: 'CONTRACT_ONLY',
        sourceNote: 'Antarmuka modular CpuTranslationAdapter khusus proses 32-bit ARMv7.',
        canDownloadIndividually: false,
      },
    ];
  }

  return [
    {
      id: 'wine-android-contract',
      name: 'Wine Android Backend',
      roleLabel: 'Windows API Translation Layer',
      version: extractComponentVersionFromLogs(snap, 'wine-arm64'),
      architecture: 'arm64-v8a (Android Bionic)',
      license: 'LGPL-2.1',
      installStatus: statusFor('wine-arm64'),
      validationStatus: validationForNative('wine-arm64'),
      sourceNote: 'Integrasi Wine ARM64 resmi dengan verifikasi SHA-256 & ELF64 EM_AARCH64.',
      canDownloadIndividually: true,
      componentIdForBridge: 'wine-arm64',
    },
    {
      id: 'box64-android-validator',
      name: 'Box64 Translation Adapter',
      roleLabel: 'x86_64 → ARM64 User-Space Translator',
      version: input.box64Version || extractComponentVersionFromLogs(snap, 'box64-dynarec'),
      architecture: 'x86_64 → arm64-v8a',
      license: 'MIT',
      installStatus: statusFor('box64-dynarec'),
      validationStatus: input.box64Status === 'VALIDATING' ? 'VALIDATING' : input.box64Status,
      sourceNote: 'Memerlukan validasi Bionic libc, seccomp BPF, kebijakan W^X, dan uji eksekusi.',
      canDownloadIndividually: true,
      componentIdForBridge: 'box64-dynarec',
    },
    {
      id: 'dxvk-vulkan',
      name: 'DXVK',
      roleLabel: 'Direct3D 9/10/11 → Vulkan',
      version: extractComponentVersionFromLogs(snap, 'dxvk-vulkan'),
      architecture: 'arm64-v8a / x64+x32-pe-dll',
      license: 'zlib',
      installStatus: statusFor('dxvk-vulkan'),
      validationStatus: validationForNative('dxvk-vulkan'),
      sourceNote: 'Opsional (D3D9/10/11→Vulkan). Membutuhkan driver Vulkan yang kompatibel pada perangkat Android ARM64.',
      canDownloadIndividually: true,
      componentIdForBridge: 'dxvk-vulkan',
    },
    {
      id: 'mesa-turnip',
      name: 'Mesa Turnip Driver',
      roleLabel: 'Freedreno Vulkan Graphics Driver',
      version:
        extractComponentVersionFromLogs(snap, 'mesa-turnip-adreno') ||
        extractComponentVersionFromLogs(snap, 'mesa-turnip') ||
        extractComponentVersionFromLogs(snap, 'mesa-fallback'),
      architecture: 'arm64-v8a (Adreno / Vulkan)',
      license: 'MIT',
      installStatus:
        verified.has('mesa-turnip') || verified.has('mesa-turnip-adreno')
          ? 'INSTALLED'
          : verified.has('mesa-fallback')
            ? 'INSTALLED'
            : failed.has('mesa-turnip') ||
                failed.has('mesa-turnip-adreno') ||
                failed.has('mesa-fallback')
              ? 'ERROR'
              : isDownloading &&
                  (activeId === 'mesa-turnip' ||
                    activeId === 'mesa-turnip-adreno' ||
                    activeId === 'mesa-fallback')
                ? 'DOWNLOADING'
                : 'MISSING',
      validationStatus:
        (verified.has('mesa-turnip') || verified.has('mesa-turnip-adreno')) &&
        snap?.state === 'READY'
          ? 'VALIDATED'
          : verified.has('mesa-fallback') && snap?.state === 'READY'
            ? 'VALIDATED'
            : failed.has('mesa-turnip') ||
                failed.has('mesa-turnip-adreno') ||
                failed.has('mesa-fallback')
              ? 'INVALID'
              : 'NEEDS_VALIDATION',
      sourceNote: 'Driver Vulkan Adreno (Turnip / mesa-turnip-adreno) dengan fallback Mesa/GLES untuk GPU non-Adreno.',
      canDownloadIndividually: true,
      componentIdForBridge: verified.has('mesa-turnip-adreno') ? 'mesa-turnip-adreno' : 'mesa-turnip',
    },
    {
      id: 'cpu-arch-arm64',
      name: 'CPU Translation Interface',
      roleLabel: 'Modular Adapter Contract',
      version: '1.0',
      architecture: 'arm64-v8a (native interface)',
      license: 'Apache-2.0',
      installStatus: 'CONTRACT_READY',
      validationStatus: 'CONTRACT_ONLY',
      sourceNote: 'Antarmuka modular CpuTranslationAdapter di :runtime:api yang memisahkan deteksi ABI dari engine.',
      canDownloadIndividually: false,
    },
  ];
}

export function savePersistedSmartSetupState(state: PersistedSmartSetupState): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(SMART_SETUP_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function loadPersistedSmartSetupState(): PersistedSmartSetupState | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(SMART_SETUP_STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as PersistedSmartSetupState;
  } catch {
    return null;
  }
}
