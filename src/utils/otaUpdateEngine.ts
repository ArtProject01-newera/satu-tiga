/**
 * NEXORA Full OTA Auto-Update Engine (shared Web Preview + Android WebView Bridge).
 *
 * Connected strictly to the real GitHub repository ArtProject01-newera/satu-tiga.
 * Enforces HTTPS-only GitHub hosts, SHA-256 verification, packageName & signing
 * certificate parity checks, storage safety reserve, and official Android
 * PackageInstaller confirmation (never silent install).
 */

export const NEXORA_OTA_REPO = 'ArtProject01-newera/satu-tiga';
export const NEXORA_LATEST_RELEASE_API_URL = `https://api.github.com/repos/${NEXORA_OTA_REPO}/releases/latest`;
export const NEXORA_ALL_RELEASES_API_URL = `https://api.github.com/repos/${NEXORA_OTA_REPO}/releases?per_page=15`;

export const DEFAULT_APP_PACKAGE_NAME = 'com.nexora.desktop';
export const DEFAULT_APP_VERSION_NAME = '0.2.0-desktop';
export const DEFAULT_APP_VERSION_CODE = 2;

export const OTA_STORAGE_RESERVE_BYTES = 32 * 1024 * 1024; // 32 MB reserve
export const OTA_PREFS_STORAGE_KEY = 'nexora.ota.prefs.v1';

export const ALLOWED_OTA_HOSTS = new Set<string>([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

export type OtaChannel = 'stable' | 'beta';

export type OtaErrorCode =
  | 'OFFLINE'
  | 'NETWORK_ERROR'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'INVALID_METADATA'
  | 'BLOCKED_URL'
  | 'INSUFFICIENT_STORAGE'
  | 'DOWNLOAD_FAILED'
  | 'SHA256_MISSING'
  | 'SHA256_MISMATCH'
  | 'SIZE_MISMATCH'
  | 'INVALID_APK'
  | 'ABI_MISMATCH'
  | 'PACKAGE_MISMATCH'
  | 'SIGNATURE_MISMATCH'
  | 'DOWNGRADE_BLOCKED'
  | 'INSTALL_PERMISSION_REQUIRED'
  | 'INSTALL_CANCELLED'
  | 'INSTALL_FAILED';

export type OtaVersionRelation = 'upgrade' | 'same' | 'downgrade';

export type OtaPhase =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'update_available'
  | 'downloading'
  | 'paused'
  | 'cancelled'
  | 'downloaded'
  | 'verifying'
  | 'verified'
  | 'permission_required'
  | 'awaiting_confirmation'
  | 'installing'
  | 'installed'
  | 'install_cancelled'
  | 'install_failed'
  | 'error';

export interface OtaAbiAsset {
  fileName: string;
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
}

export interface OtaUpdateMetadata {
  versionName: string;
  versionCode: number;
  downloadUrl: string;
  changelog: string[];
  mandatory: boolean;
  minSupportedVersion: number;
  // Additive release metadata
  fileName?: string;
  sizeBytes?: number;
  sha256?: string;
  signatureSha256?: string;
  channel?: OtaChannel;
  selectedAbi?: string;
  abis?: string[];
  publishedAt?: string;
  releaseName?: string;
  htmlUrl?: string;
  assets?: Record<string, OtaAbiAsset>;
}

export interface OtaAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  primaryAbi: string;
  supportedAbis: string[];
  signingCertSha256: string;
  availableStorageBytes: number;
  canRequestPackageInstalls: boolean;
  repository: string;
  isNativeAndroid: boolean;
}

export interface OtaPrefs {
  autoCheckUpdates: boolean;
  channel: OtaChannel;
  lastCheckedAt: string;
  dismissedVersionCode: number;
}

export interface OtaEventPayload {
  type?: 'check' | 'download' | 'verify' | 'install';
  phase: OtaPhase;
  channel?: OtaChannel;
  lastCheckedAt?: string;
  versionRelation?: OtaVersionRelation;
  reused?: boolean;
  update?: OtaUpdateMetadata;
  downloadedBytes?: number;
  totalBytes?: number;
  percent?: number;
  speedBytesPerSec?: number;
  resumed?: boolean;
  sha256?: string;
  signatureSha256?: string;
  packageName?: string;
  fileName?: string;
  sessionId?: number;
  statusCode?: number;
  errorCode?: OtaErrorCode;
  message?: string;
  recoveryHint?: string;
  availableBytes?: number;
  requiredBytes?: number;
}

export interface OtaVerificationInput {
  expectedSizeBytes?: number;
  actualSizeBytes: number;
  expectedSha256?: string;
  actualSha256?: string;
  expectedPackageName: string;
  apkPackageName?: string;
  installedCertSha256?: string;
  apkCertSha256?: string;
  expectedCertSha256?: string;
  installedVersionCode: number;
  apkVersionCode?: number;
  availableStorageBytes?: number;
  isValidApkArchive?: boolean;
}

export interface OtaVerificationResult {
  ok: boolean;
  errorCode?: OtaErrorCode;
  message: string;
}

export interface OtaCheckResult {
  phase: 'update_available' | 'up_to_date' | 'error';
  lastCheckedAt: string;
  channel: OtaChannel;
  versionRelation?: OtaVersionRelation;
  update?: OtaUpdateMetadata;
  errorCode?: OtaErrorCode;
  message: string;
}

export const DEFAULT_OTA_PREFS: OtaPrefs = {
  autoCheckUpdates: true,
  channel: 'stable',
  lastCheckedAt: '',
  dismissedVersionCode: -1,
};

export function hasNativeOtaBridge(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.NexoraAndroidBridge?.otaCheckForUpdates === 'function'
  );
}

export function getOtaAppInfo(): OtaAppInfo {
  if (typeof window !== 'undefined' && typeof window.NexoraAndroidBridge?.otaGetAppInfoJson === 'function') {
    try {
      const parsed = JSON.parse(window.NexoraAndroidBridge.otaGetAppInfoJson()) as Partial<OtaAppInfo>;
      if (parsed && typeof parsed.versionName === 'string' && typeof parsed.versionCode === 'number') {
        return {
          packageName: parsed.packageName || DEFAULT_APP_PACKAGE_NAME,
          versionName: parsed.versionName,
          versionCode: parsed.versionCode,
          primaryAbi: parsed.primaryAbi || 'arm64-v8a',
          supportedAbis: Array.isArray(parsed.supportedAbis) ? parsed.supportedAbis : ['arm64-v8a'],
          signingCertSha256: parsed.signingCertSha256 || '',
          availableStorageBytes:
            typeof parsed.availableStorageBytes === 'number' ? parsed.availableStorageBytes : 0,
          canRequestPackageInstalls: Boolean(parsed.canRequestPackageInstalls),
          repository: parsed.repository || NEXORA_OTA_REPO,
          isNativeAndroid: true,
        };
      }
    } catch {
      // fall through to web metadata
    }
  }
  return {
    packageName: DEFAULT_APP_PACKAGE_NAME,
    versionName: DEFAULT_APP_VERSION_NAME,
    versionCode: DEFAULT_APP_VERSION_CODE,
    primaryAbi: 'arm64-v8a',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    signingCertSha256: '',
    availableStorageBytes: 0,
    canRequestPackageInstalls: false,
    repository: NEXORA_OTA_REPO,
    isNativeAndroid: false,
  };
}

export function loadOtaPrefs(): OtaPrefs {
  if (typeof window !== 'undefined' && typeof window.NexoraAndroidBridge?.otaGetPrefsJson === 'function') {
    try {
      const parsed = JSON.parse(window.NexoraAndroidBridge.otaGetPrefsJson()) as Partial<OtaPrefs>;
      return normalizeOtaPrefs(parsed);
    } catch {
      // fall back to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(OTA_PREFS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_OTA_PREFS };
    return normalizeOtaPrefs(JSON.parse(raw) as Partial<OtaPrefs>);
  } catch {
    return { ...DEFAULT_OTA_PREFS };
  }
}

export function saveOtaPrefs(patch: Partial<OtaPrefs>): OtaPrefs {
  const next = normalizeOtaPrefs({ ...loadOtaPrefs(), ...patch });
  try {
    localStorage.setItem(OTA_PREFS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  if (typeof window !== 'undefined' && typeof window.NexoraAndroidBridge?.otaSavePrefsJson === 'function') {
    try {
      window.NexoraAndroidBridge.otaSavePrefsJson(JSON.stringify(next));
    } catch {
      // ignore bridge error
    }
  }
  return next;
}

function normalizeOtaPrefs(raw: Partial<OtaPrefs> | null | undefined): OtaPrefs {
  return {
    autoCheckUpdates: raw?.autoCheckUpdates !== false,
    channel: raw?.channel === 'beta' ? 'beta' : 'stable',
    lastCheckedAt: typeof raw?.lastCheckedAt === 'string' ? raw.lastCheckedAt : '',
    dismissedVersionCode:
      typeof raw?.dismissedVersionCode === 'number' && Number.isFinite(raw.dismissedVersionCode)
        ? raw.dismissedVersionCode
        : -1,
  };
}

export function isAllowedOtaDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (!ALLOWED_OTA_HOSTS.has(host)) return false;
    if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return false;
    return true;
  } catch {
    return false;
  }
}

export function compareSemver(a: string, b: string): number {
  const cleanA = a.replace(/^v/i, '').split('-')[0] || '0';
  const cleanB = b.replace(/^v/i, '').split('-')[0] || '0';
  const pa = cleanA.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = cleanB.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const maxLen = Math.max(pa.length, pb.length);
  for (let i = 0; i < maxLen; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va !== vb) return va > vb ? 1 : -1;
  }
  return 0;
}

export function compareOtaVersions(
  current: { versionCode: number; versionName: string },
  remote: { versionCode: number; versionName: string }
): OtaVersionRelation {
  if (!Number.isFinite(remote.versionCode) || remote.versionCode <= 0) return 'same';
  if (remote.versionCode > current.versionCode) return 'upgrade';
  if (remote.versionCode < current.versionCode) return 'downgrade';
  const sem = compareSemver(remote.versionName, current.versionName);
  if (sem > 0) return 'upgrade';
  if (sem < 0) return 'downgrade';
  return 'same';
}

export function isRemoteVersionNewer(
  current: { versionCode: number; versionName: string },
  remote: { versionCode: number; versionName: string }
): boolean {
  return compareOtaVersions(current, remote) === 'upgrade';
}

export function estimateVersionCodeFromTag(tag: string): number {
  const clean = tag.replace(/^v/i, '').split('-')[0] || '0';
  const parts = clean.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const major = parts[0] ?? 0;
  const minor = parts[1] ?? 0;
  const patch = parts[2] ?? 0;
  return major * 10_000 + minor * 100 + patch;
}

export function formatReleaseDate(isoDate?: string, language: 'id' | 'en' = 'id'): string {
  if (!isoDate) return '—';
  const dt = new Date(isoDate);
  if (Number.isNaN(dt.getTime())) return '—';
  try {
    return dt.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return isoDate.slice(0, 10);
  }
}

export function parseUpdateMetadata(
  raw: unknown,
  preferredAbi = 'arm64-v8a',
  fallbackChannel: OtaChannel = 'stable'
): OtaUpdateMetadata | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const versionName = typeof obj.versionName === 'string' ? obj.versionName.trim() : '';
  const versionCode =
    typeof obj.versionCode === 'number' && Number.isFinite(obj.versionCode)
      ? Math.floor(obj.versionCode)
      : Number.parseInt(String(obj.versionCode ?? ''), 10);
  const baseUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';

  if (!versionName || !Number.isFinite(versionCode) || versionCode <= 0) return null;

  const abiKey = preferredAbi.toLowerCase().includes('v7') ? 'armeabi-v7a' : 'arm64-v8a';
  const rawAssets = obj.assets && typeof obj.assets === 'object' ? (obj.assets as Record<string, unknown>) : undefined;
  const normalizedAssets: Record<string, OtaAbiAsset> = {};
  if (rawAssets) {
    for (const [key, val] of Object.entries(rawAssets)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      const url = typeof entry.downloadUrl === 'string' ? entry.downloadUrl.trim() : '';
      if (!isAllowedOtaDownloadUrl(url)) continue;
      normalizedAssets[key] = {
        fileName: typeof entry.fileName === 'string' ? entry.fileName : `NEXORA-${key}.apk`,
        downloadUrl: url,
        sha256: typeof entry.sha256 === 'string' ? entry.sha256.trim().toLowerCase() : '',
        sizeBytes: typeof entry.sizeBytes === 'number' && Number.isFinite(entry.sizeBytes) ? entry.sizeBytes : 0,
      };
    }
  }

  const chosenAsset = normalizedAssets[abiKey];
  const finalDownloadUrl = chosenAsset?.downloadUrl || baseUrl;
  if (!isAllowedOtaDownloadUrl(finalDownloadUrl)) return null;

  const changelog = Array.isArray(obj.changelog)
    ? obj.changelog.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];

  const minSupportedVersion =
    typeof obj.minSupportedVersion === 'number' && Number.isFinite(obj.minSupportedVersion)
      ? Math.floor(obj.minSupportedVersion)
      : 1;

  return {
    versionName,
    versionCode,
    downloadUrl: finalDownloadUrl,
    changelog: changelog.length > 0 ? changelog : ['Perbaikan bug dan peningkatan stabilitas NEXORA.'],
    mandatory: Boolean(obj.mandatory),
    minSupportedVersion,
    fileName: chosenAsset?.fileName || (typeof obj.fileName === 'string' ? obj.fileName : `NEXORA-${versionName}.apk`),
    sizeBytes:
      chosenAsset?.sizeBytes ||
      (typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? obj.sizeBytes : undefined),
    sha256:
      chosenAsset?.sha256 ||
      (typeof obj.sha256 === 'string' ? obj.sha256.trim().toLowerCase() : undefined),
    signatureSha256:
      typeof obj.signatureSha256 === 'string'
        ? obj.signatureSha256.replace(/:/g, '').trim().toLowerCase()
        : undefined,
    channel: obj.channel === 'beta' ? 'beta' : obj.channel === 'stable' ? 'stable' : fallbackChannel,
    selectedAbi: abiKey,
    abis: Array.isArray(obj.abis)
      ? obj.abis.filter((a): a is string => typeof a === 'string')
      : ['arm64-v8a', 'armeabi-v7a'],
    publishedAt: typeof obj.publishedAt === 'string' ? obj.publishedAt : undefined,
    htmlUrl: typeof obj.htmlUrl === 'string' && isAllowedOtaDownloadUrl(obj.htmlUrl) ? obj.htmlUrl : undefined,
    assets: Object.keys(normalizedAssets).length > 0 ? normalizedAssets : undefined,
  };
}

export function verifyOtaApkChecks(input: OtaVerificationInput): OtaVerificationResult {
  if (
    typeof input.availableStorageBytes === 'number' &&
    input.availableStorageBytes >= 0 &&
    input.expectedSizeBytes &&
    input.expectedSizeBytes > 0
  ) {
    const required = input.expectedSizeBytes + OTA_STORAGE_RESERVE_BYTES;
    if (input.availableStorageBytes < required) {
      return {
        ok: false,
        errorCode: 'INSUFFICIENT_STORAGE',
        message: 'Ruang penyimpanan tidak cukup untuk memasang pembaruan APK.',
      };
    }
  }

  if (input.actualSizeBytes <= 0 || input.isValidApkArchive === false) {
    return {
      ok: false,
      errorCode: 'INVALID_APK',
      message: 'Arsip APK tidak valid atau file kosong.',
    };
  }

  if (input.expectedSizeBytes && input.expectedSizeBytes > 0 && input.actualSizeBytes !== input.expectedSizeBytes) {
    return {
      ok: false,
      errorCode: 'SIZE_MISMATCH',
      message: 'Ukuran file APK tidak sesuai dengan metadata rilis.',
    };
  }

  const expectedSha = (input.expectedSha256 || '').trim().toLowerCase();
  const actualSha = (input.actualSha256 || '').trim().toLowerCase();
  if (expectedSha.length !== 64) {
    return {
      ok: false,
      errorCode: 'SHA256_MISSING',
      message: 'Digest SHA-256 tidak tersedia pada metadata rilis.',
    };
  }
  if (!actualSha || actualSha !== expectedSha) {
    return {
      ok: false,
      errorCode: 'SHA256_MISMATCH',
      message: 'Verifikasi SHA-256 gagal! File mungkin rusak atau dimodifikasi.',
    };
  }

  if (input.apkPackageName && input.apkPackageName !== input.expectedPackageName) {
    return {
      ok: false,
      errorCode: 'PACKAGE_MISMATCH',
      message: `Package name tidak cocok (${input.apkPackageName} != ${input.expectedPackageName}).`,
    };
  }

  const installedCert = (input.installedCertSha256 || '').replace(/:/g, '').trim().toLowerCase();
  const apkCert = (input.apkCertSha256 || '').replace(/:/g, '').trim().toLowerCase();
  const expectedCert = (input.expectedCertSha256 || '').replace(/:/g, '').trim().toLowerCase();

  if (installedCert && (!apkCert || apkCert !== installedCert)) {
    return {
      ok: false,
      errorCode: 'SIGNATURE_MISMATCH',
      message: 'Sertifikat tanda tangan APK berbeda dengan aplikasi terpasang. Pembaruan ditolak.',
    };
  }
  if (expectedCert && (!apkCert || apkCert !== expectedCert)) {
    return {
      ok: false,
      errorCode: 'SIGNATURE_MISMATCH',
      message: 'Sertifikat tanda tangan APK tidak cocok dengan rilis resmi.',
    };
  }

  if (typeof input.apkVersionCode === 'number' && input.apkVersionCode < input.installedVersionCode) {
    return {
      ok: false,
      errorCode: 'DOWNGRADE_BLOCKED',
      message: 'Versi APK lebih lama dari versi yang sudah terpasang.',
    };
  }

  return {
    ok: true,
    message: 'Verifikasi keamanan APK lolos (ukuran, SHA-256, package name, dan signer cocok).',
  };
}

export function mapInstallFailureStatus(statusCode: number): OtaEventPayload {
  // PackageInstaller.STATUS_FAILURE_ABORTED == 3
  if (statusCode === 3) {
    return {
      type: 'install',
      phase: 'install_cancelled',
      statusCode,
      errorCode: 'INSTALL_CANCELLED',
      message: 'Instalasi dibatalkan oleh pengguna. Versi lama dan data pengguna tetap aman.',
      recoveryHint: 'Tekan Update Now kapan saja untuk mencoba ulang pemasangan.',
    };
  }
  return {
    type: 'install',
    phase: 'install_failed',
    statusCode,
    errorCode: 'INSTALL_FAILED',
    message: 'Pemasangan APK gagal oleh Android PackageInstaller.',
    recoveryHint: 'Periksa ruang penyimpanan dan izin Install Unknown Apps lalu coba lagi.',
  };
}

export function formatBytes(bytes: number | undefined | null): string {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function formatSpeed(bytesPerSec: number | undefined | null): string {
  if (typeof bytesPerSec !== 'number' || !Number.isFinite(bytesPerSec) || bytesPerSec <= 0) {
    return '0 KB/s';
  }
  if (bytesPerSec < 1024 * 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${(bytesPerSec / (1024 * 1024)).toFixed(2)} MB/s`;
}

interface GitHubReleaseAsset {
  name: string;
  size: number;
  content_type?: string;
  browser_download_url: string;
}

interface GitHubReleaseItem {
  tag_name: string;
  name?: string;
  body?: string;
  draft?: boolean;
  prerelease?: boolean;
  published_at?: string;
  html_url?: string;
  assets?: GitHubReleaseAsset[];
}

function isValidApkContentType(contentType?: string): boolean {
  if (!contentType) return true;
  const ct = contentType.toLowerCase();
  if (ct.includes('text/html')) return false;
  return (
    ct.includes('application/vnd.android.package-archive') ||
    ct.includes('application/octet-stream') ||
    ct.includes('binary/octet-stream') ||
    ct.includes('application/zip')
  );
}

function isReleaseApkAsset(asset: GitHubReleaseAsset): boolean {
  const lower = asset.name.toLowerCase();
  if (!lower.endsWith('.apk')) return false;
  if (lower.includes('-debug') || lower.includes('unsigned')) return false;
  if (!isAllowedOtaDownloadUrl(asset.browser_download_url)) return false;
  if (!Number.isFinite(asset.size) || asset.size <= 0) return false;
  if (!isValidApkContentType(asset.content_type)) return false;
  return true;
}

export function selectReleaseApkAsset(
  assets: GitHubReleaseAsset[],
  primaryAbi: string
): { asset: GitHubReleaseAsset; selectedAbi: string } | null {
  const validApks = assets.filter(isReleaseApkAsset);
  if (validApks.length === 0) return null;

  const preferArm32 = primaryAbi.toLowerCase().includes('v7') || primaryAbi.toLowerCase() === 'armeabi';
  const universal = validApks.find((a) => /universal/i.test(a.name));

  if (preferArm32) {
    const exact = validApks.find((a) => /^app-armv7-release\.apk$/i.test(a.name));
    const matched = exact || validApks.find((a) => /armv7|armeabi-v7a|32bit/i.test(a.name));
    if (matched) return { asset: matched, selectedAbi: 'armeabi-v7a' };
    if (universal) return { asset: universal, selectedAbi: 'universal' };
    return null;
  }

  const exact = validApks.find((a) => /^app-arm64-release\.apk$/i.test(a.name));
  const matched = exact || validApks.find((a) => /arm64|aarch64/i.test(a.name));
  if (matched) return { asset: matched, selectedAbi: 'arm64-v8a' };
  if (universal) return { asset: universal, selectedAbi: 'universal' };
  // Never serve an unknown incompatible APK blindly if it explicitly targets ARMv7 only
  const nonArm32Fallback = validApks.find((a) => !/armv7|armeabi-v7a|32bit/i.test(a.name));
  return nonArm32Fallback ? { asset: nonArm32Fallback, selectedAbi: 'universal' } : null;
}

function findMatchingAssetByFileName(
  assets: GitHubReleaseAsset[],
  fileName?: string,
  downloadUrl?: string
): GitHubReleaseAsset | undefined {
  if (downloadUrl) {
    const byUrl = assets.find((a) => a.browser_download_url === downloadUrl);
    if (byUrl) return byUrl;
  }
  if (fileName) {
    const target = fileName.toLowerCase();
    return assets.find((a) => a.name.toLowerCase() === target);
  }
  return undefined;
}

export async function checkForOtaUpdate(
  options: {
    channel?: OtaChannel;
    currentApp?: Pick<OtaAppInfo, 'versionCode' | 'versionName' | 'primaryAbi'>;
    fetchImpl?: typeof fetch;
    isOnline?: () => boolean;
  } = {}
): Promise<OtaCheckResult> {
  const channel: OtaChannel = options.channel === 'beta' ? 'beta' : 'stable';
  const nowIso = new Date().toISOString();
  const app = options.currentApp ?? getOtaAppInfo();
  const fetchFn = options.fetchImpl ?? fetch;
  const onlineCheck = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));

  if (!onlineCheck()) {
    return {
      phase: 'error',
      lastCheckedAt: nowIso,
      channel,
      errorCode: 'OFFLINE',
      message: 'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.',
    };
  }

  const apiUrl = channel === 'beta' ? NEXORA_ALL_RELEASES_API_URL : NEXORA_LATEST_RELEASE_API_URL;
  try {
    const res = await fetchFn(apiUrl, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'NOT_FOUND',
        message:
          channel === 'stable'
            ? 'Belum ada GitHub Release publik (stable) yang diterbitkan. Jalankan workflow NEXORA Release / OTA Release dengan Create GitHub Release aktif.'
            : 'Belum ada GitHub Release publik pada kanal beta.',
      };
    }
    if (res.status === 403 || res.status === 429) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'RATE_LIMITED',
        message: `Batas permintaan GitHub Releases API tercapai sementara (HTTP ${res.status}). Coba lagi beberapa saat lagi.`,
      };
    }
    if (!res.ok) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'NETWORK_ERROR',
        message: `Server pembaruan mengembalikan status HTTP ${res.status}.`,
      };
    }

    const json: unknown = await res.json();
    let release: GitHubReleaseItem | undefined;
    if (channel === 'beta') {
      if (Array.isArray(json)) {
        // Strictly select published prereleases only (never mix with stable)
        release = (json as GitHubReleaseItem[]).find((r) => !r.draft && Boolean(r.prerelease));
      }
    } else if (json && typeof json === 'object' && !Array.isArray(json)) {
      const candidate = json as GitHubReleaseItem;
      // Strictly accept non-draft, non-prerelease releases on stable channel
      if (!candidate.draft && !candidate.prerelease) {
        release = candidate;
      }
    }

    if (!release) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'NOT_FOUND',
        message:
          channel === 'beta'
            ? 'Belum ada rilis prarilis (beta) yang dipublikasikan pada repositori.'
            : 'Belum ada rilis stabil (non-draft, non-prerelease) yang dipublikasikan pada repositori.',
      };
    }

    const assets = Array.isArray(release.assets) ? release.assets : [];
    const updateJsonAsset = assets.find(
      (a) => a.name.toLowerCase() === 'update.json' && isAllowedOtaDownloadUrl(a.browser_download_url)
    );
    const shaAsset = assets.find(
      (a) => a.name.toLowerCase() === 'sha256sums.txt' && isAllowedOtaDownloadUrl(a.browser_download_url)
    );

    let metadata: OtaUpdateMetadata | null = null;
    if (updateJsonAsset) {
      const metaRes = await fetchFn(updateJsonAsset.browser_download_url, {
        headers: { Accept: 'application/json' },
      });
      if (metaRes.ok) {
        const metaCt = metaRes.headers?.get?.('content-type') || '';
        if (!metaCt.toLowerCase().includes('text/html')) {
          const metaRaw: unknown = await metaRes.json();
          metadata = parseUpdateMetadata(metaRaw, app.primaryAbi, channel);
          if (metadata) {
            // Hydrate missing size/date/name from authoritative GitHub Release API fields
            const matchedAsset = findMatchingAssetByFileName(
              assets,
              metadata.fileName,
              metadata.downloadUrl
            );
            if ((!metadata.sizeBytes || metadata.sizeBytes <= 0) && matchedAsset && matchedAsset.size > 0) {
              metadata.sizeBytes = matchedAsset.size;
            }
            if (!metadata.publishedAt && release.published_at) {
              metadata.publishedAt = release.published_at;
            }
            if (!metadata.releaseName && release.name) {
              metadata.releaseName = release.name;
            }
            if (!metadata.htmlUrl && release.html_url && isAllowedOtaDownloadUrl(release.html_url)) {
              metadata.htmlUrl = release.html_url;
            }
            // Enforce strict channel consistency
            metadata.channel = release.prerelease ? 'beta' : 'stable';
          }
        }
      }
    }

    if (!metadata) {
      // Fallback: derive metadata strictly from real GitHub Release APK assets
      const anyApkAsset = assets.some((a) => a.name.toLowerCase().endsWith('.apk'));
      const chosen = selectReleaseApkAsset(assets, app.primaryAbi);
      if (!chosen) {
        return {
          phase: 'error',
          lastCheckedAt: nowIso,
          channel,
          errorCode: anyApkAsset ? 'ABI_MISMATCH' : 'INVALID_METADATA',
          message: anyApkAsset
            ? `Rilis ditemukan, tetapi belum menyediakan APK yang valid dan kompatibel untuk arsitektur ${app.primaryAbi} (ukuran > 0 byte).`
            : 'Rilis ditemukan namun belum menyertakan file APK maupun update.json.',
        };
      }

      const selected = chosen.asset;
      let sha256: string | undefined;
      if (shaAsset) {
        try {
          const shaRes = await fetchFn(shaAsset.browser_download_url, {
            headers: { Accept: 'text/plain' },
          });
          if (shaRes.ok) {
            const text = await shaRes.text();
            for (const line of text.split(/\r?\n/)) {
              const parts = line.trim().split(/\s+/);
              if (parts.length >= 2) {
                const digest = parts[0].toLowerCase();
                const name = parts[1].replace(/^\*/, '').split('/').pop() || '';
                if (name.toLowerCase() === selected.name.toLowerCase() && digest.length === 64) {
                  sha256 = digest;
                  break;
                }
              }
            }
          }
        } catch {
          // ignore optional checksum read failure; installer still fails closed without SHA-256
        }
      }

      const changelogLines = (release.body || '')
        .split(/\r?\n/)
        .map((l) => l.trim().replace(/^[-*]\s*/, ''))
        .filter((l) => l.length > 0 && !l.startsWith('#'))
        .slice(0, 8);

      const rawTag = (release.tag_name || '').trim();
      const cleanVersion = rawTag.replace(/^v/i, '');
      const inferredCode = estimateVersionCodeFromTag(cleanVersion);
      if (!cleanVersion || inferredCode <= 0) {
        return {
          phase: 'error',
          lastCheckedAt: nowIso,
          channel,
          errorCode: 'INVALID_METADATA',
          message: `Tag versi rilis "${rawTag || '(kosong)'}" tidak valid.`,
        };
      }

      metadata = {
        versionName: cleanVersion,
        versionCode: inferredCode,
        downloadUrl: selected.browser_download_url,
        fileName: selected.name,
        sizeBytes: selected.size,
        sha256,
        changelog:
          changelogLines.length > 0
            ? changelogLines
            : ['Pembaruan stabilitas dan perbaikan bug NEXORA.'],
        mandatory: false,
        minSupportedVersion: 1,
        channel: release.prerelease ? 'beta' : 'stable',
        selectedAbi: chosen.selectedAbi,
        publishedAt: release.published_at,
        releaseName: release.name,
        htmlUrl: release.html_url && isAllowedOtaDownloadUrl(release.html_url) ? release.html_url : undefined,
      };
    }

    if (!Number.isFinite(metadata.versionCode) || metadata.versionCode <= 0) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'INVALID_METADATA',
        message: 'Metadata rilis memiliki versionCode yang tidak valid.',
      };
    }

    if (metadata.sizeBytes !== undefined && metadata.sizeBytes <= 0) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'INVALID_APK',
        message: 'Ukuran aset APK pada rilis tidak valid (0 byte).',
      };
    }

    const relation = compareOtaVersions(app, metadata);
    return {
      phase: relation === 'upgrade' ? 'update_available' : 'up_to_date',
      lastCheckedAt: nowIso,
      channel,
      versionRelation: relation,
      update: metadata,
      message:
        relation === 'upgrade'
          ? `NEXORA ${metadata.versionName} (code ${metadata.versionCode}) tersedia untuk diunduh.`
          : relation === 'downgrade'
            ? `Peringatan: versi di server (${metadata.versionName}, code ${metadata.versionCode}) lebih lama dari aplikasi terpasang (${app.versionName}, code ${app.versionCode}).`
            : `Sudah Versi Terbaru (${app.versionName}, code ${app.versionCode}).`,
    };
  } catch (err) {
    return {
      phase: 'error',
      lastCheckedAt: nowIso,
      channel,
      errorCode: onlineCheck() ? 'NETWORK_ERROR' : 'OFFLINE',
      message:
        err instanceof Error && err.message
          ? `Gagal memeriksa pembaruan: ${err.message}`
          : 'Gagal terhubung ke server pembaruan GitHub Releases.',
    };
  }
}

export async function sha256HexFromBytes(bytes: Uint8Array): Promise<string> {
  const buf = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  const hashBuffer = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}
