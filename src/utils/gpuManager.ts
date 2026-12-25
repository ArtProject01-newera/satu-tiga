export type GraphicsPreference = 'auto' | 'vulkan' | 'opengles';

export type SelectedGraphicsApi = 'VULKAN' | 'OPENGL_ES' | 'UNAVAILABLE';

export type DiagnosticSeverity = 'INFO' | 'WARN' | 'ERROR';

export interface GpuDiagnosticEntry {
  severity: DiagnosticSeverity;
  message: string;
  timestamp: string;
}

export interface NativeVulkanSnapshot {
  libLoaded: boolean;
  instanceOk: boolean;
  apiVersionRaw: number;
  deviceCount: number;
  hasGraphicsQueue: boolean;
  hasComputeQueue?: boolean;
  vendor: string;
  renderer: string;
  error: string;
}

export interface NativeGlesSnapshot {
  libLoaded: boolean;
  contextOk: boolean;
  major: number;
  minor: number;
  vendor: string;
  renderer: string;
  version: string;
  error: string;
}

export interface NativeGpuProbeSnapshot {
  vulkan: NativeVulkanSnapshot;
  gles: NativeGlesSnapshot;
}

export interface GpuCompatibilityCheck {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface GpuSelectionResult {
  preference: GraphicsPreference;
  selectedApi: SelectedGraphicsApi;
  fallbackUsed: boolean;
  selectionReason: string;
  vulkanUsable: boolean;
  glesUsable: boolean;
  checks: GpuCompatibilityCheck[];
  logs: GpuDiagnosticEntry[];
}

export type CompatibilityStatus = 'PASS' | 'WARN' | 'FAIL';

export interface SystemCompatibilityInput {
  sdkInt: number;
  supportedAbis: string[];
  totalRamMb: number;
  availableStorageMb: number;
  gpuConfirmed: boolean;
  gpuSummary: string;
}

export interface SystemCompatibilityItem {
  id: string;
  label: string;
  status: CompatibilityStatus;
  detail: string;
}

export interface SystemCompatibilityReport {
  allRequiredPassed: boolean;
  checks: SystemCompatibilityItem[];
}

export interface BrowserStorageEstimate {
  supported: boolean;
  usageBytes: number;
  quotaBytes: number;
}

export const GRAPHICS_PREFERENCE_STORAGE_KEY = 'nexora.graphics.preference.v1';

export const UNDETECTED_BROWSER_NATIVE_SNAPSHOT: NativeGpuProbeSnapshot = {
  vulkan: {
    libLoaded: false,
    instanceOk: false,
    apiVersionRaw: 0,
    deviceCount: 0,
    hasGraphicsQueue: false,
    hasComputeQueue: false,
    vendor: '',
    renderer: '',
    error: 'Browser web tidak dapat memanggil dlopen("libvulkan.so"); wajib diuji pada perangkat Android ARM64.',
  },
  gles: {
    libLoaded: false,
    contextOk: false,
    major: 0,
    minor: 0,
    vendor: '',
    renderer: '',
    version: '',
    error: 'Browser web tidak mengekspos EGL/libGLESv2.so native secara langsung.',
  },
};

export function formatVulkanApiVersion(raw: number): string {
  if (!Number.isFinite(raw) || raw <= 0) return 'Tidak terdeteksi';
  const major = (raw >>> 22) & 0x7f;
  const minor = (raw >>> 12) & 0x3ff;
  const patch = raw & 0xfff;
  return `${major}.${minor}.${patch}`;
}

export function isVulkanUsable(vulkan: NativeVulkanSnapshot): boolean {
  return (
    vulkan.libLoaded &&
    vulkan.instanceOk &&
    vulkan.deviceCount > 0 &&
    vulkan.hasGraphicsQueue
  );
}

export function isGlesUsable(gles: NativeGlesSnapshot): boolean {
  return gles.libLoaded && gles.contextOk && gles.major >= 2;
}

function nowTimeStamp(): string {
  const d = new Date();
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

export function selectGraphicsBackend(
  preference: GraphicsPreference,
  snapshot: NativeGpuProbeSnapshot,
  timestamp: string = nowTimeStamp()
): GpuSelectionResult {
  const vkOk = isVulkanUsable(snapshot.vulkan);
  const glOk = isGlesUsable(snapshot.gles);
  const logs: GpuDiagnosticEntry[] = [];

  if (vkOk) {
    logs.push({
      severity: 'INFO',
      timestamp,
      message: `Vulkan terdeteksi: ${snapshot.vulkan.renderer || 'GPU'} (API ${formatVulkanApiVersion(snapshot.vulkan.apiVersionRaw)})`,
    });
  } else {
    logs.push({
      severity: 'WARN',
      timestamp,
      message: snapshot.vulkan.error || 'Driver Vulkan belum terdeteksi.',
    });
  }

  if (glOk) {
    logs.push({
      severity: 'INFO',
      timestamp,
      message: `OpenGL ES terdeteksi: ${snapshot.gles.major}.${snapshot.gles.minor} (${snapshot.gles.renderer || 'EGL'})`,
    });
  } else {
    logs.push({
      severity: 'WARN',
      timestamp,
      message: snapshot.gles.error || 'Konteks OpenGL ES belum terdeteksi.',
    });
  }

  let selectedApi: SelectedGraphicsApi = 'UNAVAILABLE';
  let fallbackUsed = false;
  let selectionReason = '';

  if (preference === 'auto') {
    if (vkOk) {
      selectedApi = 'VULKAN';
      selectionReason = `Auto memilih Vulkan ${formatVulkanApiVersion(snapshot.vulkan.apiVersionRaw)} sebagai prioritas utama.`;
      logs.push({ severity: 'INFO', timestamp, message: selectionReason });
    } else if (glOk) {
      selectedApi = 'OPENGL_ES';
      fallbackUsed = true;
      selectionReason = `Vulkan tidak tersedia; otomatis fallback ke OpenGL ES ${snapshot.gles.major}.${snapshot.gles.minor}.`;
      logs.push({ severity: 'WARN', timestamp, message: selectionReason });
    } else {
      selectionReason = 'Tidak ada driver Vulkan maupun OpenGL ES yang terverifikasi.';
      logs.push({ severity: 'ERROR', timestamp, message: selectionReason });
    }
  } else if (preference === 'vulkan') {
    if (vkOk) {
      selectedApi = 'VULKAN';
      selectionReason = 'Preferensi Vulkan aktif dan physical device terverifikasi.';
      logs.push({ severity: 'INFO', timestamp, message: selectionReason });
    } else if (glOk) {
      selectedApi = 'OPENGL_ES';
      fallbackUsed = true;
      const errPart = snapshot.vulkan.error || 'driver Vulkan tidak memenuhi syarat';
      selectionReason = `Vulkan diminta namun gagal (${errPart}); fallback aman ke OpenGL ES ${snapshot.gles.major}.${snapshot.gles.minor}.`;
      logs.push({ severity: 'WARN', timestamp, message: selectionReason });
    } else {
      selectionReason = 'Vulkan dan OpenGL ES keduanya tidak terdeteksi.';
      logs.push({ severity: 'ERROR', timestamp, message: selectionReason });
    }
  } else {
    if (glOk) {
      selectedApi = 'OPENGL_ES';
      selectionReason = `Preferensi OpenGL ES aktif (${snapshot.gles.major}.${snapshot.gles.minor}).`;
      logs.push({ severity: 'INFO', timestamp, message: selectionReason });
    } else {
      selectionReason = 'OpenGL ES diminta namun konteks EGL/GLES gagal diinisialisasi.';
      logs.push({ severity: 'ERROR', timestamp, message: selectionReason });
    }
  }

  const checks: GpuCompatibilityCheck[] = [
    {
      id: 'vk_lib',
      label: 'Library Vulkan (libvulkan.so)',
      passed: snapshot.vulkan.libLoaded,
      detail: snapshot.vulkan.libLoaded
        ? 'Dimuat dinamis via dlopen'
        : snapshot.vulkan.error || 'Tidak terdeteksi',
    },
    {
      id: 'vk_device',
      label: 'Vulkan Physical Device & Graphics Queue',
      passed: vkOk,
      detail: vkOk
        ? `${snapshot.vulkan.renderer} · API ${formatVulkanApiVersion(snapshot.vulkan.apiVersionRaw)}`
        : 'Perangkat Vulkan belum terdeteksi',
    },
    {
      id: 'gles_ctx',
      label: 'OpenGL ES Fallback (EGL pbuffer)',
      passed: glOk,
      detail: glOk
        ? `ES ${snapshot.gles.major}.${snapshot.gles.minor} · ${snapshot.gles.renderer}`
        : snapshot.gles.error || 'Konteks GLES tidak tersedia',
    },
    {
      id: 'backend_ready',
      label: 'Backend Grafis Aktif Terkonfirmasi',
      passed: selectedApi !== 'UNAVAILABLE',
      detail: selectionReason,
    },
  ];

  return {
    preference,
    selectedApi,
    fallbackUsed,
    selectionReason,
    vulkanUsable: vkOk,
    glesUsable: glOk,
    checks,
    logs,
  };
}

export function evaluateDeviceCompatibility(
  input: SystemCompatibilityInput
): SystemCompatibilityReport {
  const hasArm64 = input.supportedAbis.includes('arm64-v8a');
  const checks: SystemCompatibilityItem[] = [
    {
      id: 'sdk',
      label: 'Versi Android (minSdk 29)',
      status: input.sdkInt >= 29 ? 'PASS' : 'FAIL',
      detail:
        input.sdkInt >= 29
          ? `API ${input.sdkInt} memenuhi syarat Android 10+`
          : `API ${input.sdkInt} di bawah minimum API 29`,
    },
    {
      id: 'abi',
      label: 'Arsitektur CPU arm64-v8a',
      status: hasArm64 ? 'PASS' : 'FAIL',
      detail: hasArm64
        ? `Mendukung arm64-v8a (${input.supportedAbis.join(', ')})`
        : 'ABI arm64-v8a tidak ditemukan',
    },
    {
      id: 'ram',
      label: 'Kapasitas RAM',
      status:
        input.totalRamMb >= 4096
          ? 'PASS'
          : input.totalRamMb >= 2048
            ? 'WARN'
            : 'FAIL',
      detail: `${input.totalRamMb} MB terdeteksi (rekomendasi >= 4096 MB)`,
    },
    {
      id: 'storage',
      label: 'Ruang Penyimpanan Kosong',
      status:
        input.availableStorageMb >= 2048
          ? 'PASS'
          : input.availableStorageMb >= 512
            ? 'WARN'
            : 'FAIL',
      detail: `${input.availableStorageMb} MB tersedia (rekomendasi >= 2048 MB)`,
    },
    {
      id: 'gpu',
      label: 'Driver GPU (Vulkan / OpenGL ES)',
      status: input.gpuConfirmed ? 'PASS' : 'WARN',
      detail: input.gpuSummary,
    },
  ];

  const allRequiredPassed = !checks.some(
    (c) => (c.id === 'sdk' || c.id === 'abi') && c.status === 'FAIL'
  );
  return { allRequiredPassed, checks };
}

export function loadGraphicsPreference(): GraphicsPreference {
  if (typeof localStorage === 'undefined') return 'auto';
  try {
    const raw = localStorage.getItem(GRAPHICS_PREFERENCE_STORAGE_KEY);
    if (raw === 'vulkan' || raw === 'opengles' || raw === 'auto') {
      return raw;
    }
  } catch {
    // ignore storage read failure
  }
  return 'auto';
}

export function saveGraphicsPreference(preference: GraphicsPreference): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(GRAPHICS_PREFERENCE_STORAGE_KEY, preference);
  } catch {
    // ignore storage write failure
  }
}

export function probeBrowserMemoryGb(): number | null {
  if (typeof navigator === 'undefined') return null;
  const nav = navigator as Navigator & { deviceMemory?: number };
  if (typeof nav.deviceMemory === 'number' && Number.isFinite(nav.deviceMemory) && nav.deviceMemory > 0) {
    return nav.deviceMemory;
  }
  return null;
}

export async function probeBrowserStorage(): Promise<BrowserStorageEstimate> {
  if (
    typeof navigator === 'undefined' ||
    !navigator.storage ||
    typeof navigator.storage.estimate !== 'function'
  ) {
    return { supported: false, usageBytes: 0, quotaBytes: 0 };
  }
  try {
    const est = await navigator.storage.estimate();
    const quotaBytes = typeof est.quota === 'number' ? est.quota : 0;
    const usageBytes = typeof est.usage === 'number' ? est.usage : 0;
    return {
      supported: quotaBytes > 0,
      usageBytes,
      quotaBytes,
    };
  } catch {
    return { supported: false, usageBytes: 0, quotaBytes: 0 };
  }
}

export function formatBytesHuman(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = bytes;
  let idx = 0;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}
