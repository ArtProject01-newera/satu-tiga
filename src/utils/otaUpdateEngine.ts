/**
 * NEXORA Debug OTA Updater Engine (GitHub Actions Artifacts — No GitHub Releases).
 *
 * Connected strictly to GitHub Actions Artifacts for ArtProject01-newera/satu-tiga
 * through a secure backend proxy (/api/ota/*) so no GitHub Personal Access Token
 * is ever embedded in the APK or frontend bundle.
 */

export const NEXORA_OTA_REPO = 'ArtProject01-newera/satu-tiga';
export const NEXORA_DEBUG_WORKFLOW_FILE = 'nexora-debug-ota.yml';
export const NEXORA_DEBUG_WORKFLOW_NAME = 'NEXORA Debug OTA Build';
export const NEXORA_ACTIONS_RUNS_API_URL = `https://api.github.com/repos/${NEXORA_OTA_REPO}/actions/workflows/${NEXORA_DEBUG_WORKFLOW_FILE}/runs?status=completed&per_page=15`;
export const NEXORA_OTA_PROXY_LATEST_PATH = '/api/ota/latest-debug';
export const NEXORA_OTA_PROXY_DOWNLOAD_PREFIX = '/api/ota/download/';

export const NEXORA_DEBUG_ARTIFACT_NAMES = {
  arm64: 'NEXORA-debug-arm64',
  armv7: 'NEXORA-debug-armv7',
  metadata: 'NEXORA-debug-metadata',
} as const;

export const DEFAULT_APP_PACKAGE_NAME = 'com.nexora.desktop';
export const DEFAULT_DEBUG_PACKAGE_NAME = 'com.nexora.desktop.debug';
export const DEFAULT_APP_VERSION_NAME = '0.2.0-desktop';
export const DEFAULT_APP_VERSION_CODE = 2;

export const OTA_STORAGE_RESERVE_BYTES = 32 * 1024 * 1024; // 32 MB reserve
export const OTA_PREFS_STORAGE_KEY = 'nexora.ota.debug.prefs.v2';

export const ALLOWED_OTA_HOSTS = new Set<string>([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'pipelines.actions.githubusercontent.com',
  'productionresultssa0.blob.core.windows.net',
]);

export type OtaChannel = 'stable' | 'beta';

export type OtaErrorCode =
  | 'OFFLINE'
  | 'NETWORK_ERROR'
  | 'RATE_LIMITED'
  | 'AUTH_REQUIRED'
  | 'ARTIFACT_EXPIRED'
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
  artifactName?: string;
  artifactId?: number;
  downloadUrl: string;
  sha256: string;
  sizeBytes: number;
  expiresAt?: string;
}

export interface OtaUpdateMetadata {
  versionName: string;
  versionCode: number;
  buildNumber: number;
  commitSHA: string;
  buildDate: string;
  supportedABIs: string[];
  artifactName: string;
  artifactId?: number;
  downloadUrl: string;
  changelog: string[];
  mandatory: boolean;
  minSupportedVersion: number;
  fileName?: string;
  sizeBytes?: number;
  sha256?: string;
  signatureSha256?: string;
  applicationId?: string;
  selectedAbi?: string;
  expiresAt?: string;
  runId?: number;
  runUrl?: string;
  downloadAuthRequired?: boolean;
  source?: 'github_actions_artifacts';
  channel?: OtaChannel;
  assets?: Record<string, OtaAbiAsset>;
}

export interface OtaAppInfo {
  packageName: string;
  versionName: string;
  versionCode: number;
  buildNumber?: number;
  primaryAbi: string;
  supportedAbis: string[];
  signingCertSha256: string;
  availableStorageBytes: number;
  canRequestPackageInstalls: boolean;
  repository: string;
  proxyUrl?: string;
  isNativeAndroid: boolean;
}

export interface OtaPrefs {
  autoCheckUpdates: boolean;
  channel: OtaChannel;
  lastCheckedAt: string;
  dismissedVersionCode: number;
  dismissedBuildNumber: number;
  proxyUrl: string;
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
  dismissedBuildNumber: -1,
  proxyUrl: '',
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
          packageName: parsed.packageName || DEFAULT_DEBUG_PACKAGE_NAME,
          versionName: parsed.versionName,
          versionCode: parsed.versionCode,
          buildNumber: typeof parsed.buildNumber === 'number' ? parsed.buildNumber : 0,
          primaryAbi: parsed.primaryAbi || 'arm64-v8a',
          supportedAbis: Array.isArray(parsed.supportedAbis) ? parsed.supportedAbis : ['arm64-v8a'],
          signingCertSha256: parsed.signingCertSha256 || '',
          availableStorageBytes:
            typeof parsed.availableStorageBytes === 'number' ? parsed.availableStorageBytes : 0,
          canRequestPackageInstalls: Boolean(parsed.canRequestPackageInstalls),
          repository: parsed.repository || NEXORA_OTA_REPO,
          proxyUrl: typeof parsed.proxyUrl === 'string' ? parsed.proxyUrl : '',
          isNativeAndroid: true,
        };
      }
    } catch {
      // fall through to web metadata
    }
  }
  return {
    packageName: DEFAULT_DEBUG_PACKAGE_NAME,
    versionName: DEFAULT_APP_VERSION_NAME,
    versionCode: DEFAULT_APP_VERSION_CODE,
    buildNumber: 0,
    primaryAbi: 'arm64-v8a',
    supportedAbis: ['arm64-v8a', 'armeabi-v7a'],
    signingCertSha256: '',
    availableStorageBytes: 0,
    canRequestPackageInstalls: false,
    repository: NEXORA_OTA_REPO,
    proxyUrl: '',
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
    dismissedBuildNumber:
      typeof raw?.dismissedBuildNumber === 'number' && Number.isFinite(raw.dismissedBuildNumber)
        ? raw.dismissedBuildNumber
        : -1,
    proxyUrl: typeof raw?.proxyUrl === 'string' ? raw.proxyUrl.trim() : '',
  };
}

export function isAllowedOtaDownloadUrl(rawUrl: string, proxyBaseUrl?: string): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  // Safe same-origin backend proxy download route
  if (/^\/api\/ota\/download\/\d{1,20}$/.test(trimmed)) {
    return true;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host === '169.254.169.254' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    if (proxyBaseUrl) {
      try {
        const proxyParsed = new URL(proxyBaseUrl);
        if (proxyParsed.protocol === 'https:' && host === proxyParsed.hostname.toLowerCase()) {
          return true;
        }
      } catch {
        // ignore invalid proxy URL
      }
    }
    if (ALLOWED_OTA_HOSTS.has(host)) return true;
    if (host.endsWith('.actions.githubusercontent.com')) return true;
    if (host.endsWith('.githubusercontent.com')) return true;
    if (host.startsWith('productionresultssa') && host.endsWith('.blob.core.windows.net')) return true;
    return false;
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
  current: { versionCode: number; versionName: string; buildNumber?: number },
  remote: { versionCode: number; versionName: string; buildNumber?: number }
): OtaVersionRelation {
  if (!Number.isFinite(remote.versionCode) || remote.versionCode <= 0) {
    return 'same';
  }
  if (remote.versionCode > current.versionCode) return 'upgrade';
  if (remote.versionCode < current.versionCode) return 'downgrade';
  const sem = compareSemver(remote.versionName, current.versionName);
  if (sem > 0) return 'upgrade';
  if (sem < 0) return 'downgrade';
  const curBuild = typeof current.buildNumber === 'number' ? current.buildNumber : 0;
  const remBuild = typeof remote.buildNumber === 'number' ? remote.buildNumber : 0;
  if (remBuild > 0 && curBuild > 0 && remBuild !== curBuild) {
    return remBuild > curBuild ? 'upgrade' : 'downgrade';
  }
  if (remBuild > 0 && curBuild === 0) return 'upgrade';
  return 'same';
}

export function isRemoteVersionNewer(
  current: { versionCode: number; versionName: string; buildNumber?: number },
  remote: { versionCode: number; versionName: string; buildNumber?: number }
): boolean {
  return compareOtaVersions(current, remote) === 'upgrade';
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

export function parseDebugVersionManifest(
  raw: unknown,
  preferredAbi = 'arm64-v8a',
  proxyBaseUrl?: string
): OtaUpdateMetadata | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const abiKey = preferredAbi.toLowerCase().includes('v7') ? 'armeabi-v7a' : 'arm64-v8a';

  const versionName = typeof obj.versionName === 'string' ? obj.versionName.trim() : '';
  const rawCode =
    typeof obj.versionCode === 'number' && Number.isFinite(obj.versionCode)
      ? Math.floor(obj.versionCode)
      : Number.parseInt(String(obj.versionCode ?? ''), 10);
  const buildNumber =
    typeof obj.buildNumber === 'number' && Number.isFinite(obj.buildNumber)
      ? Math.floor(obj.buildNumber)
      : Number.parseInt(String(obj.buildNumber ?? ''), 10);
  const commitSHA = typeof obj.commitSHA === 'string' ? obj.commitSHA.trim() : '';
  const buildDate = typeof obj.buildDate === 'string' ? obj.buildDate.trim() : '';

  // Reject commit SHA disguised as versionName or invalid versionCode/buildNumber
  if (!versionName || /^[0-9a-f]{7,40}$/i.test(versionName)) return null;
  if (!Number.isFinite(rawCode) || rawCode <= 0) return null;
  if (!Number.isFinite(buildNumber) || buildNumber <= 0) return null;

  const supportedABIs = Array.isArray(obj.supportedABIs)
    ? obj.supportedABIs.filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
    : ['arm64-v8a', 'armeabi-v7a'];

  const rawArtifactName = obj.artifactName;
  const artifactName =
    typeof rawArtifactName === 'string' && rawArtifactName.trim()
      ? rawArtifactName.trim()
      : rawArtifactName && typeof rawArtifactName === 'object'
        ? String(
            (rawArtifactName as Record<string, unknown>)[abiKey] ||
              (abiKey === 'armeabi-v7a' ? NEXORA_DEBUG_ARTIFACT_NAMES.armv7 : NEXORA_DEBUG_ARTIFACT_NAMES.arm64)
          )
        : abiKey === 'armeabi-v7a'
          ? NEXORA_DEBUG_ARTIFACT_NAMES.armv7
          : NEXORA_DEBUG_ARTIFACT_NAMES.arm64;

  const rawAssets =
    obj.artifacts && typeof obj.artifacts === 'object'
      ? (obj.artifacts as Record<string, unknown>)
      : obj.assets && typeof obj.assets === 'object'
        ? (obj.assets as Record<string, unknown>)
        : undefined;
  const normalizedAssets: Record<string, OtaAbiAsset> = {};
  if (rawAssets) {
    for (const [key, val] of Object.entries(rawAssets)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      const dl = typeof entry.downloadUrl === 'string' ? entry.downloadUrl.trim() : '';
      if (dl && !isAllowedOtaDownloadUrl(dl, proxyBaseUrl)) continue;
      normalizedAssets[key] = {
        fileName:
          typeof entry.fileName === 'string' && entry.fileName.trim()
            ? entry.fileName.trim()
            : key === 'armeabi-v7a'
              ? 'NEXORA-debug-armv7.apk'
              : 'NEXORA-debug-arm64.apk',
        artifactName: typeof entry.artifactName === 'string' ? entry.artifactName : undefined,
        artifactId: typeof entry.artifactId === 'number' ? entry.artifactId : undefined,
        downloadUrl: dl,
        sha256: typeof entry.sha256 === 'string' ? entry.sha256.trim().toLowerCase() : '',
        sizeBytes: typeof entry.sizeBytes === 'number' && Number.isFinite(entry.sizeBytes) ? entry.sizeBytes : 0,
        expiresAt: typeof entry.expiresAt === 'string' ? entry.expiresAt : undefined,
      };
    }
  }

  const chosen = normalizedAssets[abiKey];
  const rawDownloadUrl = typeof obj.downloadUrl === 'string' ? obj.downloadUrl.trim() : '';
  const finalDownloadUrl = chosen?.downloadUrl || rawDownloadUrl;
  if (finalDownloadUrl && !isAllowedOtaDownloadUrl(finalDownloadUrl, proxyBaseUrl)) {
    return null;
  }

  const changelog = Array.isArray(obj.changelog)
    ? obj.changelog.filter((c): c is string => typeof c === 'string' && c.trim().length > 0)
    : [];

  return {
    versionName,
    versionCode: rawCode,
    buildNumber,
    commitSHA,
    buildDate,
    supportedABIs,
    artifactName: chosen?.artifactName || artifactName,
    artifactId:
      chosen?.artifactId ??
      (typeof obj.artifactId === 'number' && Number.isFinite(obj.artifactId) ? obj.artifactId : undefined),
    downloadUrl: finalDownloadUrl,
    fileName:
      chosen?.fileName ||
      (typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim()
        : abiKey === 'armeabi-v7a'
          ? 'NEXORA-debug-armv7.apk'
          : 'NEXORA-debug-arm64.apk'),
    sizeBytes:
      chosen?.sizeBytes ||
      (typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) ? obj.sizeBytes : undefined),
    sha256:
      chosen?.sha256 ||
      (typeof obj.sha256 === 'string' ? obj.sha256.trim().toLowerCase() : undefined),
    signatureSha256:
      typeof obj.signatureSha256 === 'string'
        ? obj.signatureSha256.replace(/:/g, '').trim().toLowerCase()
        : undefined,
    applicationId:
      typeof obj.applicationId === 'string' && obj.applicationId.trim()
        ? obj.applicationId.trim()
        : DEFAULT_DEBUG_PACKAGE_NAME,
    selectedAbi: abiKey,
    expiresAt: chosen?.expiresAt || (typeof obj.expiresAt === 'string' ? obj.expiresAt : undefined),
    runId: typeof obj.runId === 'number' ? obj.runId : undefined,
    runUrl: typeof obj.runUrl === 'string' && isAllowedOtaDownloadUrl(obj.runUrl) ? obj.runUrl : undefined,
    downloadAuthRequired: Boolean(obj.downloadAuthRequired),
    source: 'github_actions_artifacts',
    mandatory: Boolean(obj.mandatory),
    minSupportedVersion:
      typeof obj.minSupportedVersion === 'number' && Number.isFinite(obj.minSupportedVersion)
        ? Math.floor(obj.minSupportedVersion)
        : 1,
    changelog: changelog.length > 0 ? changelog : ['Debug build terbaru dari GitHub Actions Artifacts.'],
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
        message: 'Ruang penyimpanan tidak cukup untuk memasang pembaruan APK debug.',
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
      message: 'Ukuran file APK tidak sesuai dengan metadata version.json.',
    };
  }

  const expectedSha = (input.expectedSha256 || '').trim().toLowerCase();
  const actualSha = (input.actualSha256 || '').trim().toLowerCase();
  if (expectedSha.length !== 64) {
    return {
      ok: false,
      errorCode: 'SHA256_MISSING',
      message: 'Checksum SHA-256 tidak tersedia pada metadata version.json.',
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
      message: `applicationId tidak cocok (${input.apkPackageName} != ${input.expectedPackageName}).`,
    };
  }

  const installedCert = (input.installedCertSha256 || '').replace(/:/g, '').trim().toLowerCase();
  const apkCert = (input.apkCertSha256 || '').replace(/:/g, '').trim().toLowerCase();
  const expectedCert = (input.expectedCertSha256 || '').replace(/:/g, '').trim().toLowerCase();

  if (installedCert && (!apkCert || apkCert !== installedCert)) {
    return {
      ok: false,
      errorCode: 'SIGNATURE_MISMATCH',
      message: 'Signing certificate APK berbeda dengan aplikasi terpasang. Pembaruan ditolak.',
    };
  }
  if (expectedCert && (!apkCert || apkCert !== expectedCert)) {
    return {
      ok: false,
      errorCode: 'SIGNATURE_MISMATCH',
      message: 'Signing certificate APK tidak cocok dengan build-info.json.',
    };
  }

  if (typeof input.apkVersionCode === 'number' && input.apkVersionCode < input.installedVersionCode) {
    return {
      ok: false,
      errorCode: 'DOWNGRADE_BLOCKED',
      message: 'versionCode APK lebih lama dari versi yang sudah terpasang.',
    };
  }

  return {
    ok: true,
    message: 'Verifikasi APK debug lolos (ukuran, SHA-256, applicationId, dan signing certificate cocok).',
  };
}

export function mapInstallFailureStatus(statusCode: number): OtaEventPayload {
  if (statusCode === 3) {
    return {
      type: 'install',
      phase: 'install_cancelled',
      statusCode,
      errorCode: 'INSTALL_CANCELLED',
      message: 'Instalasi dibatalkan oleh pengguna. Versi lama dan data pengguna tetap aman.',
      recoveryHint: 'Tekan Download Debug Update kapan saja untuk mencoba ulang pemasangan.',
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

export async function checkForOtaUpdate(
  options: {
    channel?: OtaChannel;
    proxyBaseUrl?: string;
    currentApp?: Pick<OtaAppInfo, 'versionCode' | 'versionName' | 'primaryAbi' | 'buildNumber'>;
    fetchImpl?: typeof fetch;
    isOnline?: () => boolean;
  } = {}
): Promise<OtaCheckResult> {
  const channel: OtaChannel = options.channel === 'beta' ? 'beta' : 'stable';
  const nowIso = new Date().toISOString();
  const app = options.currentApp ?? getOtaAppInfo();
  const fetchFn = options.fetchImpl ?? fetch;
  const onlineCheck = options.isOnline ?? (() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const abiKey = app.primaryAbi.toLowerCase().includes('v7') ? 'armeabi-v7a' : 'arm64-v8a';

  if (!onlineCheck()) {
    return {
      phase: 'error',
      lastCheckedAt: nowIso,
      channel,
      errorCode: 'OFFLINE',
      message: 'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.',
    };
  }

  const base = (options.proxyBaseUrl || '').trim().replace(/\/+$/, '');
  const endpoint = `${base}${NEXORA_OTA_PROXY_LATEST_PATH}?abi=${encodeURIComponent(abiKey)}`;

  try {
    const res = await fetchFn(endpoint, {
      headers: { Accept: 'application/json' },
    });

    if (res.status === 404) {
      let bodyMsg = 'Debug Build belum tersedia';
      let errCode: OtaErrorCode = 'NOT_FOUND';
      try {
        const body = (await res.json()) as { message?: string; errorCode?: string };
        if (body.errorCode === 'ARTIFACT_EXPIRED') errCode = 'ARTIFACT_EXPIRED';
        if (body.message) bodyMsg = body.message;
      } catch {
        // default message
      }
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: errCode,
        message: bodyMsg,
      };
    }

    if (res.status === 401) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'AUTH_REQUIRED',
        message:
          'Autentikasi GitHub Actions diperlukan. Atur GITHUB_TOKEN pada server backend proxy (jangan menaruh token di APK).',
      };
    }

    if (res.status === 403 || res.status === 429) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'RATE_LIMITED',
        message: `Batas permintaan GitHub Actions API tercapai sementara (HTTP ${res.status}). Coba lagi nanti.`,
      };
    }

    if (!res.ok) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'NETWORK_ERROR',
        message: `Proxy Debug OTA mengembalikan status HTTP ${res.status}.`,
      };
    }

    const payload = (await res.json()) as Record<string, unknown>;
    if (payload.available === false) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: payload.errorCode === 'ARTIFACT_EXPIRED' ? 'ARTIFACT_EXPIRED' : 'NOT_FOUND',
        message: typeof payload.message === 'string' && payload.message ? payload.message : 'Debug Build belum tersedia',
      };
    }

    // If proxy found an artifact run but lacks GITHUB_TOKEN to extract version.json
    if (payload.downloadAuthRequired === true && (!payload.versionName || !payload.versionCode)) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'AUTH_REQUIRED',
        message:
          typeof payload.message === 'string' && payload.message
            ? payload.message
            : 'Artifact Debug Build ditemukan, tetapi server proxy memerlukan GITHUB_TOKEN untuk membaca version.json dan mengunduh APK.',
      };
    }

    const parsed = parseDebugVersionManifest(payload, abiKey, base || undefined);
    if (!parsed) {
      return {
        phase: 'error',
        lastCheckedAt: nowIso,
        channel,
        errorCode: 'INVALID_METADATA',
        message: 'Metadata version.json dari artifact Debug Build tidak valid atau belum lengkap.',
      };
    }

    if (parsed.expiresAt) {
      const expMs = new Date(parsed.expiresAt).getTime();
      if (Number.isFinite(expMs) && expMs <= Date.now()) {
        return {
          phase: 'error',
          lastCheckedAt: nowIso,
          channel,
          errorCode: 'ARTIFACT_EXPIRED',
          message: 'Artifact Debug Build sudah kedaluwarsa. Jalankan ulang workflow NEXORA Debug OTA Build.',
        };
      }
    }

    const relation = compareOtaVersions(app, parsed);
    return {
      phase: relation === 'upgrade' ? 'update_available' : 'up_to_date',
      lastCheckedAt: nowIso,
      channel,
      versionRelation: relation,
      update: parsed,
      message:
        relation === 'upgrade'
          ? `Debug Build ${parsed.versionName} (Build #${parsed.buildNumber}, code ${parsed.versionCode}) tersedia.`
          : relation === 'downgrade'
            ? `Peringatan: Debug Build di artifact (${parsed.versionName}, code ${parsed.versionCode}, Build #${parsed.buildNumber}) lebih lama dari aplikasi terpasang.`
            : `Sudah menggunakan Debug Build terbaru (${parsed.versionName}, code ${parsed.versionCode}, Build #${parsed.buildNumber}).`,
    };
  } catch (err) {
    return {
      phase: 'error',
      lastCheckedAt: nowIso,
      channel,
      errorCode: onlineCheck() ? 'NETWORK_ERROR' : 'OFFLINE',
      message:
        err instanceof Error && err.message
          ? `Gagal memeriksa Debug Build: ${err.message}`
          : 'Gagal terhubung ke proxy GitHub Actions Artifacts.',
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
