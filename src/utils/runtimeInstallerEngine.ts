import JSZip from 'jszip';
import type { GpuProbeResult } from '../data/types';
import { isValidSha256Hex, normalizeSha256 } from './cryptoAndApk';
import {
  probeBrowserMemoryGb,
  probeBrowserStorage,
  type BrowserStorageEstimate,
} from './gpuManager';
import { probeBrowserGpu } from './gpuProbe';

export type RuntimeInstallState =
  | 'NOT INSTALLED'
  | 'DEVICE_SUPPORTED'
  | 'DEVICE_UNSUPPORTED'
  | 'RUNTIME_MISSING'
  | 'DOWNLOADING'
  | 'DOWNLOAD_FAILED'
  | 'VERIFYING'
  | 'CHECKSUM_FAILED'
  | 'INSTALLING'
  | 'INSTALLATION_FAILED'
  | 'CONFIGURING'
  | 'TESTING'
  | 'VERIFIED'
  | 'INSTALLED'
  | 'READY'
  | 'ERROR'
  | 'FAILED'
  | 'UNSUPPORTED';

export interface RuntimeManifestComponent {
  componentId: string;
  componentName: string;
  version: string;
  architecture: string;
  officialDownloadUrl: string;
  fileSizeBytes: number;
  sha256Checksum: string;
  license: string;
  dependencies: string[];
  minAndroidApi: number;
  compatibilityRequirements: string[];
  involvesBox64?: boolean;
  box64Validated?: boolean;
}

export interface RuntimeManifest {
  schemaVersion: number;
  manifestId: string;
  publishedAt: string | null;
  trustedSourceNote: string;
  signatureAlgorithm?: string;
  signatureHex?: string;
  components: RuntimeManifestComponent[];
}

export type StepStatus = 'pending' | 'running' | 'passed' | 'blocked' | 'failed';

export interface InstallerStep {
  id: number;
  label: string;
  status: StepStatus;
  detail: string;
}

export interface DownloadQueueItem {
  componentId: string;
  componentName: string;
  version: string;
  url: string;
  totalBytes: number;
  downloadedBytes: number;
  speedBytesPerSec: number;
  status: 'queued' | 'downloading' | 'paused' | 'verifying' | 'verified' | 'failed' | 'cancelled';
  errorMessage?: string;
  computedSha256?: string;
}

export interface HostPreflightReport {
  timestampIso: string;
  userAgent: string;
  platform: string;
  isAndroid: boolean;
  androidVersion: number | null;
  abiDetected: string;
  isArm64: boolean;
  cpuCores: number;
  memoryGb: number | null;
  storage: BrowserStorageEstimate;
  online: boolean;
  gpu: GpuProbeResult;
  minRamMet: boolean;
  minStorageMet: boolean;
  graphicsAvailable: boolean;
}

export interface PersistedRuntimeStatus {
  state: RuntimeInstallState;
  installedVersion: string | null;
  manifestUrl: string;
  lastCheckedIso: string | null;
  storageUsedBytes: number;
  lastError: string | null;
  componentsInstalled: string[];
}

export interface ManifestValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  orderedComponents: RuntimeManifestComponent[];
}

export const RUNTIME_STATE_KEY = 'nexora.runtime.installer.v1';

const BLOCKED_PLACEHOLDER_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.invalid',
  'placeholder.invalid',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

export function getInitialInstallerStepsForAbi(
  abi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): InstallerStep[] {
  const isArmv7 = abi === 'armeabi-v7a';
  return [
    { id: 1, label: 'Deteksi perangkat Android', status: 'pending', detail: 'Menunggu pemeriksaan host' },
    {
      id: 2,
      label: isArmv7 ? 'Periksa ABI armeabi-v7a (32-bit)' : 'Periksa ABI ARM64-v8a',
      status: 'pending',
      detail: isArmv7
        ? 'Mode 32-bit (ELF32 EM_ARM=40); Box64 & Wine ARM64 diblokir'
        : 'Hanya arm64-v8a (ELF64 EM_AARCH64=183) untuk runtime 64-bit',
    },
    { id: 3, label: 'Periksa RAM & kapasitas storage', status: 'pending', detail: 'Minimal 3 GB RAM / 2 GB ruang kosong direkomendasikan' },
    { id: 4, label: 'Deteksi Vulkan & OpenGL ES', status: 'pending', detail: 'Probe API grafis host' },
    { id: 5, label: 'Periksa kompatibilitas Android', status: 'pending', detail: 'Target Android 10+ (API 29) non-root' },
    {
      id: 6,
      label: 'Ambil manifest runtime resmi',
      status: 'pending',
      detail: isArmv7 ? 'runtime-armv7.json via HTTPS tepercaya' : 'runtime-arm64.json via HTTPS tepercaya',
    },
    { id: 7, label: 'Download komponen yang diperlukan', status: 'pending', detail: 'Antrean unduhan HTTPS dengan Resume/Cancel' },
    { id: 8, label: 'Verifikasi integritas SHA-256', status: 'pending', detail: 'Web Crypto SHA-256 wajib cocok' },
    { id: 9, label: 'Ekstrak paket dengan aman', status: 'pending', detail: 'Proteksi path traversal & symlink' },
    {
      id: 10,
      label: 'Konfigurasi runtime modular',
      status: 'pending',
      detail: isArmv7 ? 'Adapter Wine 32-bit, Box86 (opsional), & GPU' : 'Adapter Wine, CPU translation, & GPU',
    },
    {
      id: 11,
      label: isArmv7 ? 'Inisialisasi Wine Prefix (win32)' : 'Inisialisasi Wine Prefix',
      status: 'pending',
      detail: 'Direktori privat aplikasi terisolasi',
    },
    {
      id: 12,
      label: 'Jalankan pemeriksaan kesehatan runtime',
      status: 'pending',
      detail: isArmv7
        ? 'Verifikasi binary ELF32 EM_ARM (40) & izin eksekusi'
        : 'Verifikasi binary ELF64 EM_AARCH64 (183) & izin eksekusi',
    },
    { id: 13, label: 'Simpan status instalasi', status: 'pending', detail: 'Persistensi DataStore / localStorage' },
  ];
}

export const INITIAL_INSTALLER_STEPS: InstallerStep[] = getInitialInstallerStepsForAbi('arm64-v8a');

export const EMPTY_OFFICIAL_MANIFEST: RuntimeManifest = {
  schemaVersion: 1,
  manifestId: 'nexora-official-empty',
  publishedAt: null,
  trustedSourceNote:
    'Belum ada rilis binary Wine Android resmi yang dibundel di repositori ini. Muat file manifest runtime (runtime-arm64.json / runtime-armv7.json) terverifikasi atau URL HTTPS resmi untuk validasi.',
  components: [],
};

export function loadPersistedRuntimeStatus(): PersistedRuntimeStatus {
  const fallback: PersistedRuntimeStatus = {
    state: 'NOT INSTALLED',
    installedVersion: null,
    manifestUrl: '',
    lastCheckedIso: null,
    storageUsedBytes: 0,
    lastError: null,
    componentsInstalled: [],
  };
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(RUNTIME_STATE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<PersistedRuntimeStatus>;
    const validStates: RuntimeInstallState[] = [
      'NOT INSTALLED',
      'DEVICE_SUPPORTED',
      'DEVICE_UNSUPPORTED',
      'RUNTIME_MISSING',
      'DOWNLOADING',
      'DOWNLOAD_FAILED',
      'VERIFYING',
      'CHECKSUM_FAILED',
      'INSTALLING',
      'INSTALLATION_FAILED',
      'CONFIGURING',
      'TESTING',
      'VERIFIED',
      'INSTALLED',
      'READY',
      'ERROR',
      'FAILED',
      'UNSUPPORTED',
    ];
    return {
      state:
        parsed.state && validStates.includes(parsed.state)
          ? parsed.state
          : 'NOT INSTALLED',
      installedVersion:
        typeof parsed.installedVersion === 'string' ? parsed.installedVersion : null,
      manifestUrl: typeof parsed.manifestUrl === 'string' ? parsed.manifestUrl : '',
      lastCheckedIso:
        typeof parsed.lastCheckedIso === 'string' ? parsed.lastCheckedIso : null,
      storageUsedBytes:
        typeof parsed.storageUsedBytes === 'number' && parsed.storageUsedBytes >= 0
          ? parsed.storageUsedBytes
          : 0,
      lastError: typeof parsed.lastError === 'string' ? parsed.lastError : null,
      componentsInstalled: Array.isArray(parsed.componentsInstalled)
        ? parsed.componentsInstalled.filter((x): x is string => typeof x === 'string')
        : [],
    };
  } catch {
    return fallback;
  }
}

export function savePersistedRuntimeStatus(status: PersistedRuntimeStatus): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(RUNTIME_STATE_KEY, JSON.stringify(status));
  } catch {
    // ignore storage errors
  }
}

export function validateOfficialRuntimeUrl(rawUrl: string): {
  valid: boolean;
  reason: string;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL belum dikonfigurasi.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Hanya protokol HTTPS yang diizinkan.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_PLACEHOLDER_HOSTS.has(host) ||
    host.endsWith('.invalid') ||
    host.endsWith('.example') ||
    host.endsWith('.local')
  ) {
    return {
      valid: false,
      reason: `Host "${host}" ditolak karena merupakan domain placeholder atau lokal tidak terverifikasi.`,
    };
  }
  return { valid: true, reason: `HTTPS valid (${parsed.hostname})` };
}

export function validateRuntimeManifest(
  raw: unknown,
  targetAbi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): ManifestValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!raw || typeof raw !== 'object') {
    return {
      valid: false,
      errors: ['Format RuntimeManifest.json bukan objek JSON yang valid.'],
      warnings,
      orderedComponents: [],
    };
  }

  const m = raw as Partial<RuntimeManifest> & {
    architecture?: string;
    minSdk?: number;
    manifestFile?: string;
  };
  if (m.schemaVersion !== 1 && m.schemaVersion !== 2) {
    errors.push('schemaVersion wajib bernilai 1 atau 2.');
  }
  if (m.schemaVersion === 2 && m.architecture && m.architecture !== targetAbi) {
    errors.push(
      `Arsitektur manifest '${m.architecture}' tidak cocok dengan target ABI '${targetAbi}'.`
    );
  }
  if (!Array.isArray(m.components)) {
    return {
      valid: false,
      errors: [...errors, 'Field components wajib berupa array.'],
      warnings,
      orderedComponents: [],
    };
  }
  if (m.components.length === 0) {
    return {
      valid: false,
      errors: [
        `Manifest tidak berisi komponen runtime terverifikasi untuk ${targetAbi} (components kosong).`,
      ],
      warnings,
      orderedComponents: [],
    };
  }

  const byId = new Map<string, RuntimeManifestComponent>();
  for (let i = 0; i < m.components.length; i++) {
    const rawComp = m.components[i] as unknown as Record<string, unknown>;
    const componentId =
      typeof rawComp.componentId === 'string'
        ? rawComp.componentId
        : typeof rawComp.id === 'string'
          ? rawComp.id
          : '';
    const componentName =
      typeof rawComp.componentName === 'string'
        ? rawComp.componentName
        : typeof rawComp.name === 'string'
          ? rawComp.name
          : '';
    const officialDownloadUrl =
      typeof rawComp.officialDownloadUrl === 'string'
        ? rawComp.officialDownloadUrl
        : typeof rawComp.downloadUrl === 'string'
          ? rawComp.downloadUrl
          : '';
    const sha256Checksum =
      typeof rawComp.sha256Checksum === 'string'
        ? rawComp.sha256Checksum
        : typeof rawComp.sha256 === 'string'
          ? rawComp.sha256
          : '';
    const compatObj =
      rawComp.compatibilityRequirements &&
      typeof rawComp.compatibilityRequirements === 'object' &&
      !Array.isArray(rawComp.compatibilityRequirements)
        ? (rawComp.compatibilityRequirements as Record<string, unknown>)
        : null;
    const minAndroidApi =
      typeof rawComp.minAndroidApi === 'number'
        ? rawComp.minAndroidApi
        : typeof compatObj?.minAndroidApi === 'number'
          ? compatObj.minAndroidApi
          : typeof m.minSdk === 'number'
            ? m.minSdk
            : 29;
    const compatList = Array.isArray(rawComp.compatibilityRequirements)
      ? rawComp.compatibilityRequirements.map(String)
      : compatObj
        ? Object.entries(compatObj).map(([k, v]) => `${k}=${String(v)}`)
        : [];
    const involvesBox64 =
      typeof rawComp.involvesBox64 === 'boolean'
        ? rawComp.involvesBox64
        : componentId.toLowerCase().includes('box64') ||
          String(rawComp.role ?? '').toLowerCase() === 'cpu_translation_x64';
    const box64Validated = Boolean(rawComp.box64Validated);
    const version = typeof rawComp.version === 'string' ? rawComp.version : '';
    const architecture = typeof rawComp.architecture === 'string' ? rawComp.architecture : '';
    const fileSizeBytes = typeof rawComp.fileSizeBytes === 'number' ? rawComp.fileSizeBytes : 0;
    const license = typeof rawComp.license === 'string' ? rawComp.license : '';
    const dependencies = Array.isArray(rawComp.dependencies)
      ? rawComp.dependencies.map((d) => String(d).trim()).filter(Boolean)
      : [];
    const label = componentId || `components[${i}]`;

    if (!componentId || !/^[a-z0-9][a-z0-9._-]{0,47}$/.test(componentId)) {
      errors.push(`${label}: componentId tidak valid.`);
      continue;
    }
    if (byId.has(componentId)) {
      errors.push(`${label}: componentId duplikat.`);
      continue;
    }
    if (!componentName) {
      errors.push(`${label}: componentName wajib diisi.`);
    }
    if (!version) {
      errors.push(`${label}: version wajib diisi (belum ada rilis artifact terverifikasi).`);
    }
    if (architecture !== targetAbi) {
      errors.push(`${label}: architecture '${architecture}' ditolak (wajib ${targetAbi}).`);
    }
    if (
      targetAbi === 'armeabi-v7a' &&
      (componentId.toLowerCase().includes('box64') ||
        componentId.toLowerCase().includes('arm64') ||
        involvesBox64)
    ) {
      errors.push(`${label}: Box64/ARM64 dilarang keras pada profil runtime armeabi-v7a (32-bit).`);
    }
    if (!officialDownloadUrl) {
      errors.push(`${label}: URL unduhan resmi belum tersedia (null/kosong).`);
    } else {
      const urlRes = validateOfficialRuntimeUrl(officialDownloadUrl);
      if (!urlRes.valid) {
        errors.push(`${label}: URL tidak valid — ${urlRes.reason}`);
      }
    }
    if (fileSizeBytes <= 0) {
      errors.push(`${label}: fileSizeBytes wajib lebih dari 0.`);
    }
    const normalizedSha = normalizeSha256(sha256Checksum);
    if (!sha256Checksum || !isValidSha256Hex(normalizedSha) || /^(.)\1{63}$/.test(normalizedSha)) {
      errors.push(`${label}: sha256Checksum wajib 64 karakter hex valid (bukan placeholder).`);
    }
    if (!license) {
      errors.push(`${label}: license wajib dicantumkan.`);
    }
    if (minAndroidApi < 29) {
      warnings.push(`${label}: minAndroidApi di bawah 29; NEXORA mensyaratkan Android 10+ (API 29).`);
    }
    if (involvesBox64 && !box64Validated) {
      errors.push(
        `${label}: Komponen Box64 belum tervalidasi kompatibel dengan Wine Android (bionic/seccomp/W^X).`
      );
    }

    byId.set(componentId, {
      componentId,
      componentName: componentName || componentId,
      version,
      architecture,
      officialDownloadUrl,
      fileSizeBytes,
      sha256Checksum: normalizedSha,
      license,
      dependencies,
      minAndroidApi,
      compatibilityRequirements: compatList,
      involvesBox64,
      box64Validated,
    });
  }

  // Dependency validation + topological sort (cycle detection)
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const ordered: RuntimeManifestComponent[] = [];

  const visit = (id: string) => {
    if (visited.has(id)) return;
    if (visiting.has(id)) {
      errors.push(`Ketergantungan melingkar (dependency cycle) terdeteksi pada "${id}".`);
      return;
    }
    const comp = byId.get(id);
    if (!comp) return;
    visiting.add(id);
    for (const dep of comp.dependencies) {
      if (!byId.has(dep)) {
        errors.push(`Komponen "${id}" membutuhkan dependensi "${dep}" yang tidak ada di manifest.`);
      } else {
        visit(dep);
      }
    }
    visiting.delete(id);
    visited.add(id);
    ordered.push(comp);
  };

  for (const id of byId.keys()) {
    visit(id);
  }

  if (!m.signatureHex) {
    warnings.push(
      'Manifest tidak menyertakan signature kriptografis Ed25519; pastikan sumber HTTPS tepercaya.'
    );
  }

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    orderedComponents: ordered,
  };
}

export function isArchivePathSafe(entryPath: string): boolean {
  if (!entryPath) return false;
  if (entryPath.includes('\0')) return false;
  if (entryPath.startsWith('/') || entryPath.startsWith('\\')) return false;
  if (/^[a-zA-Z]:/.test(entryPath)) return false;
  const normalized = entryPath.replaceAll('\\', '/');
  const segments = normalized.split('/');
  return !segments.some((seg) => seg === '..');
}

function extractRawZipEntryNames(buffer: Uint8Array): string[] {
  const names: string[] = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const dv = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  for (let i = 0; i + 30 <= buffer.byteLength; i++) {
    // Local file header signature: PK\x03\x04 (0x04034b50 LE)
    if (dv.getUint32(i, true) === 0x04034b50) {
      const nameLen = dv.getUint16(i + 26, true);
      const start = i + 30;
      if (nameLen > 0 && start + nameLen <= buffer.byteLength) {
        names.push(decoder.decode(buffer.subarray(start, start + nameLen)));
      }
    }
    // Central directory header signature: PK\x01\x02 (0x02014b50 LE)
    if (i + 46 <= buffer.byteLength && dv.getUint32(i, true) === 0x02014b50) {
      const nameLen = dv.getUint16(i + 28, true);
      const start = i + 46;
      if (nameLen > 0 && start + nameLen <= buffer.byteLength) {
        names.push(decoder.decode(buffer.subarray(start, start + nameLen)));
      }
    }
  }
  return Array.from(new Set(names));
}

export async function inspectArchiveSafety(
  bytes: ArrayBuffer | Uint8Array
): Promise<{
  isValidZip: boolean;
  entryCount: number;
  unsafeEntries: string[];
  totalUncompressedHint: number;
  error?: string;
}> {
  try {
    const raw = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    const unsafeSet = new Set<string>();
    for (const rawName of extractRawZipEntryNames(raw)) {
      if (!isArchivePathSafe(rawName)) {
        unsafeSet.add(rawName);
      }
    }

    const zip = await JSZip.loadAsync(raw);
    let entryCount = 0;
    let totalUncompressedHint = 0;
    zip.forEach((relativePath, file) => {
      if (!isArchivePathSafe(relativePath)) {
        unsafeSet.add(relativePath);
      }
      if (!file.dir) {
        entryCount += 1;
      }
      const internal = file as unknown as { _data?: { uncompressedSize?: number } };
      if (typeof internal._data?.uncompressedSize === 'number') {
        totalUncompressedHint += internal._data.uncompressedSize;
      }
    });
    return {
      isValidZip: true,
      entryCount,
      unsafeEntries: Array.from(unsafeSet),
      totalUncompressedHint,
    };
  } catch {
    return {
      isValidZip: false,
      entryCount: 0,
      unsafeEntries: [],
      totalUncompressedHint: 0,
      error: 'Berkas bukan arsip ZIP yang valid atau rusak.',
    };
  }
}

export async function runHostPreflight(): Promise<HostPreflightReport> {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const platform = typeof navigator !== 'undefined' ? navigator.platform : 'unknown';
  const isAndroid = /android/i.test(ua);
  const verMatch = ua.match(/Android\s+(\d+(?:\.\d+)?)/i);
  const androidVersion = verMatch ? Number(verMatch[1]) : null;
  // Never match armv8l (32-bit userspace on 64-bit hardware) as ARM64!
  const hintLower = `${ua} ${platform}`.toLowerCase();
  const isArm32Hint = /\b(armv7l?|armv8l|armeabi(-v7a)?)\b/.test(hintLower);
  const isArm64 = !isArm32Hint && /\b(aarch64|arm64)\b/.test(hintLower);
  const abiDetected = isArm64
    ? 'arm64-v8a (hint — perlu konfirmasi JNI)'
    : isArm32Hint
      ? 'armeabi-v7a (hint — perlu konfirmasi JNI)'
      : isAndroid
        ? 'Android (ABI tidak terekspos — perlu Build.SUPPORTED_ABIS JNI)'
        : `Non-Android host (${platform})`;
  const cpuCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const memoryGb = probeBrowserMemoryGb();
  const storage = await probeBrowserStorage();
  const gpu = probeBrowserGpu();
  const online = typeof navigator !== 'undefined' ? navigator.onLine : false;

  const freeBytes = storage.supported ? Math.max(0, storage.quotaBytes - storage.usageBytes) : 0;
  const minRamMet = memoryGb === null ? true : memoryGb >= 3;
  const minStorageMet = !storage.supported ? true : freeBytes >= 2 * 1024 * 1024 * 1024;
  const graphicsAvailable = gpu.apiDetected !== 'Unavailable';

  return {
    timestampIso: new Date().toISOString(),
    userAgent: ua,
    platform,
    isAndroid,
    androidVersion,
    abiDetected,
    isArm64,
    cpuCores,
    memoryGb,
    storage,
    online,
    gpu,
    minRamMet,
    minStorageMet,
    graphicsAvailable,
  };
}

export function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec <= 0) return '0 B/s';
  if (bytesPerSec < 1024) return `${Math.round(bytesPerSec)} B/s`;
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}
