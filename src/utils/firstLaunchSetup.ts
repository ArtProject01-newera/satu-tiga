import type { NativeRuntimeSnapshot } from './applicationLaunchManager';
import { BUILT_IN_ENGINE_COMPONENTS, type BuiltInEngineComponent } from './builtInRuntimeCatalog';

export type FirstLaunchStatus =
  | 'NOT_INSTALLED'
  | 'DOWNLOADING'
  | 'INSTALLING'
  | 'VERIFYING'
  | 'INSTALLED'
  | 'FAILED';

export type SetupErrorCode =
  | 'DOWNLOAD_FAILED'
  | 'SHA256_MISMATCH'
  | 'INSUFFICIENT_STORAGE'
  | 'UNSUPPORTED_ARCHITECTURE'
  | 'MISSING_DEPENDENCIES'
  | 'GRAPHICS_UNAVAILABLE'
  | 'INIT_FAILED';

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
  required: boolean;
  downloadStatus: 'Menunggu' | 'Mengunduh' | 'Selesai' | 'Belum Tersedia' | 'Gagal';
  verifyStatus: 'Menunggu' | 'Memverifikasi' | 'Terverifikasi' | 'Gagal';
  installStatus: 'Belum Terpasang' | 'Memasang' | 'Terpasang' | 'Gagal';
  note: string;
}

export interface FirstLaunchMemory {
  status: FirstLaunchStatus;
  setupCompleted: boolean;
  installedVersion: string | null;
  verifiedComponentIds: string[];
  activeStageIndex: number;
  lastCheckedIso: string | null;
  lastError: SetupErrorInfo | null;
  /** Preview-only bypass flag for browser inspection; NEVER marks status as INSTALLED. */
  previewBypassed: boolean;
}

export const FIRST_LAUNCH_STORAGE_KEY = 'nexora.initial.setup.v1';

export const INITIAL_SETUP_STAGES: SetupStageItem[] = [
  { id: 1, label: 'Device Detection', status: 'pending', detail: 'Memeriksa Android, ABI, RAM, GPU, Vulkan & OpenGL ES' },
  { id: 2, label: 'Download Wine Runtime', status: 'pending', detail: 'Menunggu artefak Wine ARM64 resmi' },
  { id: 3, label: 'Download Box64 Runtime', status: 'pending', detail: 'Menunggu artefak Box64 ARM64 resmi' },
  { id: 4, label: 'Setup Graphics Backend', status: 'pending', detail: 'Mesa, Vulkan / OpenGL ES, dan DXVK (jika didukung)' },
  { id: 5, label: 'Configure Environment', status: 'pending', detail: 'Menyiapkan prefix terisolasi & variabel lingkungan' },
  { id: 6, label: 'Verify Components', status: 'pending', detail: 'Validasi integritas SHA-256 & ELF64 ARM64' },
  { id: 7, label: 'Initialize NEXORA', status: 'pending', detail: 'Memuat konfigurasi runtime & uji integrasi' },
  { id: 8, label: 'Installation Complete', status: 'pending', detail: 'Menunggu seluruh komponen inti terverifikasi' },
];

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
  'DOWNLOADING',
  'INSTALLING',
  'VERIFYING',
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
      verifiedComponentIds: verifiedIds,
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
    case 'READY':
      return verifiedCount > 0 ? 'INSTALLED' : 'NOT_INSTALLED';
    case 'ERROR':
    case 'FAILED':
    case 'UNSUPPORTED':
      return 'FAILED';
    default:
      return 'NOT_INSTALLED';
  }
}

export function shouldShowFirstLaunchSetup(
  memory: FirstLaunchMemory,
  isNativeAndroid: boolean,
  nativeSnapshot?: NativeRuntimeSnapshot | null
): boolean {
  if (isNativeAndroid) {
    const isTrulyReady =
      nativeSnapshot?.state === 'READY' &&
      Boolean(nativeSnapshot?.canOpenRuntime) &&
      (nativeSnapshot?.verifiedComponentIds?.length ?? 0) > 0;
    return !isTrulyReady;
  }
  if (memory.status === 'INSTALLED' && memory.setupCompleted && memory.verifiedComponentIds.length > 0) {
    return false;
  }
  return !memory.previewBypassed;
}

export function categorizeSetupError(rawMessage: string): SetupErrorInfo {
  const lower = rawMessage.toLowerCase();
  if (lower.includes('sha-256') || lower.includes('checksum') || lower.includes('hash')) {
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
  if (lower.includes('arm64') || lower.includes('armeabi') || lower.includes('abi') || lower.includes('x86')) {
    return {
      code: 'UNSUPPORTED_ARCHITECTURE',
      title: 'Arsitektur perangkat tidak didukung',
      message: rawMessage,
      solution: 'NEXORA Windows Engine memerlukan perangkat Android 10+ (API 29) dengan dukungan CPU arm64-v8a.',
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
  if (lower.includes('http') || lower.includes('timeout') || lower.includes('download') || lower.includes('jaringan')) {
    return {
      code: 'DOWNLOAD_FAILED',
      title: 'Gagal mengunduh komponen',
      message: rawMessage,
      solution: 'Periksa koneksi internet Anda. NEXORA mendukung retry dan resume otomatis pada unduhan berikutnya.',
    };
  }
  if (lower.includes('belum tersedia') || lower.includes('belum dibundel') || lower.includes('missing') || lower.includes('tidak ditemukan') || lower.includes('manifest')) {
    return {
      code: 'MISSING_DEPENDENCIES',
      title: 'Komponen runtime resmi belum tersedia',
      message: rawMessage,
      solution: 'Pastikan rilis binary standalone arm64-v8a (Wine, Box64, Mesa/Vulkan) dengan checksum SHA-256 resmi telah dipublikasikan melalui CI.',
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
}): SetupComponentRow[] {
  const verified = new Set(params.verifiedIds);
  const failed = new Set(params.failedIds);

  const findSpec = (id: string): BuiltInEngineComponent | undefined =>
    BUILT_IN_ENGINE_COMPONENTS.find((c) => c.id === id);

  const toRow = (id: string, displayName: string, noteOverride?: string, requiredOverride?: boolean): SetupComponentRow => {
    const spec = findSpec(id);
    const isVerified = verified.has(id);
    const isFailed = failed.has(id);
    const isActive = params.activeComponentId === id;
    const hasArtifact = Boolean(spec?.releaseArtifactUrl || spec?.bundledInBuild);

    return {
      id,
      displayName,
      version: spec?.version ?? 'Belum dirilis',
      sizeBytes: spec?.fileSizeBytes ?? null,
      required: requiredOverride ?? spec?.required ?? false,
      downloadStatus: isVerified
        ? 'Selesai'
        : isFailed
          ? 'Gagal'
          : isActive
            ? 'Mengunduh'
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
      note: noteOverride ?? spec?.upstreamLatestRef ?? spec?.availabilityLabel ?? 'Menunggu artefak arm64-v8a resmi',
    };
  };

  return [
    toRow('wine-arm64', 'Wine Runtime'),
    toRow('box64-dynarec', 'Box64 Runtime'),
    toRow('mesa-turnip-adreno', 'Mesa Graphics Driver', 'Mesa/Turnip hanya aktif jika GPU Adreno kompatibel'),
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
