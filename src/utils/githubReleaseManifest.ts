import { isValidSha256Hex, normalizeSha256 } from './cryptoAndApk.ts';

export const DEFAULT_GITHUB_MANIFEST_REPO = 'ArtProject01-newera/satu-tiga';
export const DEFAULT_GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_MANIFEST_REPO}/releases?per_page=100`;
export const DEFAULT_GITHUB_MANIFEST_URL = DEFAULT_GITHUB_RELEASES_API_URL;
export const MANIFEST_URL_STORAGE_KEY = 'nexora.runtime.manifest.url.v1';

export const RUNTIME_MANIFEST_CONFIG = {
  repository: DEFAULT_GITHUB_MANIFEST_REPO,
  releasesApiUrl: DEFAULT_GITHUB_RELEASES_API_URL,
  latestReleaseApiUrl: `https://api.github.com/repos/${DEFAULT_GITHUB_MANIFEST_REPO}/releases/latest`,
  manifestAssetName: 'manifest.json',
  storageKey: MANIFEST_URL_STORAGE_KEY,
  supportedAbis: ['arm64-v8a', 'armeabi-v7a'] as const,
} as const;

const LEGACY_SATU_DUA_API_URL = 'https://api.github.com/repos/ArtProject01-newera/satu-dua/releases/latest';
const LEGACY_PINNED_V010_MANIFEST_URL = `https://github.com/${DEFAULT_GITHUB_MANIFEST_REPO}/releases/download/v0.1.0-runtime/manifest.json`;

const BLOCKED_HOSTS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'example.invalid',
  'placeholder.invalid',
  'localhost',
  '127.0.0.1',
  '0.0.0.0',
]);

export type ManifestVerificationStatus = 'VERIFIED' | 'UNVERIFIED' | 'INVALID';
export type ManifestValidationStatus = 'VALID' | 'INVALID' | 'UNAVAILABLE';

export interface ManifestComponentEntry {
  id: string;
  name: string;
  version: string;
  architecture: string;
  androidAbi: string;
  target: string | null;
  license: string | null;
  fileName: string;
  fileSizeBytes: number;
  downloadUrl: string;
  sha256: string;
  dependencies: string[];
  verificationStatus: ManifestVerificationStatus;
}

export interface GitHubReleaseManifest {
  schemaVersion: number;
  repository: string | null;
  releaseTag: string | null;
  publishedAt: string | null;
  prerelease?: boolean;
  releaseUrl?: string | null;
  minAndroidApi?: number | null;
  manifestFile?: string | null;
  sourceUrl: string;
  components: ManifestComponentEntry[];
}

export interface ManifestFetchResult {
  ok: boolean;
  manifest: GitHubReleaseManifest | null;
  httpStatus?: number;
  lastCheckedAt?: string;
  validationStatus?: ManifestValidationStatus;
  diagnostics?: string[];
  errorCode?:
    | 'INVALID_URL'
    | 'NOT_FOUND'
    | 'REPO_PRIVATE'
    | 'NETWORK_ERROR'
    | 'INVALID_MANIFEST'
    | 'CHECKSUM_INVALID';
  errorMessage?: string;
}

export interface ArchiveDownloadProgress {
  componentId: string;
  downloadedBytes: number;
  totalBytes: number;
  speedBytesPerSec: number;
  phase: 'downloading' | 'retrying' | 'resuming' | 'verifying';
  attempt?: number;
  maxAttempts?: number;
  resumedFromBytes?: number;
}

export interface ArchiveDownloadResult {
  ok: boolean;
  componentId: string;
  downloadedBytes: number;
  computedSha256?: string;
  retriesUsed?: number;
  resumed?: boolean;
  errorCode?: 'DOWNLOAD_FAILED' | 'CHECKSUM_FAILED' | 'INVALID_URL' | 'ABORTED';
  errorMessage?: string;
}

export interface ArchiveDownloadOptions {
  maxRetries?: number;
  retryDelayMs?: number;
}

export function loadSavedManifestUrl(): string {
  if (typeof localStorage === 'undefined') return RUNTIME_MANIFEST_CONFIG.releasesApiUrl;
  try {
    const saved = localStorage.getItem(RUNTIME_MANIFEST_CONFIG.storageKey)?.trim();
    const legacyPerPage20 = `https://api.github.com/repos/${DEFAULT_GITHUB_MANIFEST_REPO}/releases?per_page=20`;
    if (
      !saved ||
      saved === LEGACY_SATU_DUA_API_URL ||
      saved === LEGACY_PINNED_V010_MANIFEST_URL ||
      saved === legacyPerPage20
    ) {
      return RUNTIME_MANIFEST_CONFIG.releasesApiUrl;
    }
    return saved;
  } catch {
    return RUNTIME_MANIFEST_CONFIG.releasesApiUrl;
  }
}

export function saveManifestUrl(url: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(RUNTIME_MANIFEST_CONFIG.storageKey);
    } else {
      localStorage.setItem(RUNTIME_MANIFEST_CONFIG.storageKey, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}

export function validateManifestHttpsUrl(rawUrl: string): {
  valid: boolean;
  reason: string;
  url?: URL;
} {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL manifest belum dikonfigurasi.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, reason: 'Format URL manifest tidak valid.' };
  }
  if (parsed.protocol !== 'https:') {
    return { valid: false, reason: 'Hanya protokol HTTPS yang diizinkan.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (
    BLOCKED_HOSTS.has(host) ||
    host.endsWith('.invalid') ||
    host.endsWith('.example') ||
    host.endsWith('.local')
  ) {
    return { valid: false, reason: `Host "${host}" ditolak karena merupakan placeholder/lokal.` };
  }
  return { valid: true, reason: `HTTPS valid (${parsed.hostname})`, url: parsed };
}

function isRepeatedHexChar(hex: string): boolean {
  return /^(.)\1{63}$/.test(hex);
}

/**
 * Parses and strictly validates manifest.json from GitHub Releases (build-runtime.yml)
 * or legacy RuntimeManifest.json format. Rejects missing URLs, placeholder hosts, non-positive
 * byte sizes, and invalid SHA-256 digests.
 */
export function parseAndValidateReleaseManifest(
  raw: unknown,
  sourceUrl: string,
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a'
): ManifestFetchResult {
  const manifestLabel =
    targetAbi === 'armeabi-v7a'
      ? 'runtime-armv7.json'
      : targetAbi === 'arm64-v8a'
        ? 'runtime-arm64.json'
        : 'manifest.json';

  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      manifest: null,
      errorCode: 'INVALID_MANIFEST',
      errorMessage: `Isi ${manifestLabel} bukan objek JSON yang valid.`,
    };
  }
  const obj = raw as Record<string, unknown>;
  const rootArch = typeof obj.architecture === 'string' ? obj.architecture.trim().toLowerCase() : '';
  if (targetAbi && rootArch && rootArch !== targetAbi) {
    return {
      ok: false,
      manifest: null,
      errorCode: 'INVALID_MANIFEST',
      errorMessage: `Manifest ditolak: arsitektur manifest "${rootArch}" tidak sesuai perangkat "${targetAbi}". Fallback lintas-arsitektur dilarang.`,
    };
  }
  const list = Array.isArray(obj.components) ? obj.components : null;
  if (!list || list.length === 0) {
    return {
      ok: false,
      manifest: null,
      errorCode: 'INVALID_MANIFEST',
      errorMessage: `${manifestLabel} tidak memiliki daftar komponen.`,
    };
  }

  const components: ManifestComponentEntry[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object') {
      return {
        ok: false,
        manifest: null,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: 'Entri komponen dalam manifest.json tidak valid.',
      };
    }
    const c = item as Record<string, unknown>;
    const id = typeof c.id === 'string'
      ? c.id.trim()
      : typeof c.componentId === 'string'
        ? c.componentId.trim()
        : '';
    const name = typeof c.name === 'string'
      ? c.name.trim()
      : typeof c.componentName === 'string'
        ? c.componentName.trim()
        : id;
    const version = typeof c.version === 'string' ? c.version.trim() : '';
    const architecture = typeof c.architecture === 'string'
      ? c.architecture.trim()
      : typeof c.androidAbi === 'string'
        ? c.androidAbi.trim()
        : '';
    const rawUrl = typeof c.downloadUrl === 'string'
      ? c.downloadUrl
      : typeof c.officialDownloadUrl === 'string'
        ? c.officialDownloadUrl
        : typeof c.releaseArtifactUrl === 'string'
          ? c.releaseArtifactUrl
          : '';
    const rawSha = typeof c.sha256 === 'string'
      ? c.sha256
      : typeof c.sha256Checksum === 'string'
        ? c.sha256Checksum
        : typeof c.verifiedSha256 === 'string'
          ? c.verifiedSha256
          : '';
    const sizeBytes = typeof c.fileSizeBytes === 'number'
      ? c.fileSizeBytes
      : typeof c.sizeBytes === 'number'
        ? c.sizeBytes
        : -1;
    const fileName = typeof c.fileName === 'string' && c.fileName.trim()
      ? c.fileName.trim()
      : rawUrl.split('/').pop() || `${id}.tar.xz`;

    if (!id || !version) {
      return {
        ok: false,
        manifest: null,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: `Komponen "${id || 'unknown'}" tidak memiliki id/versi yang valid.`,
      };
    }
    const urlCheck = validateManifestHttpsUrl(rawUrl);
    if (!urlCheck.valid) {
      return {
        ok: false,
        manifest: null,
        errorCode: 'INVALID_URL',
        errorMessage: `URL unduhan komponen "${id}" tidak valid: ${urlCheck.reason}`,
      };
    }
    const normalizedSha = normalizeSha256(rawSha);
    if (!isValidSha256Hex(normalizedSha) || isRepeatedHexChar(normalizedSha)) {
      return {
        ok: false,
        manifest: null,
        errorCode: 'CHECKSUM_INVALID',
        errorMessage: `Checksum SHA-256 komponen "${id}" tidak valid atau placeholder.`,
      };
    }
    if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
      return {
        ok: false,
        manifest: null,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: `Ukuran file komponen "${id}" harus lebih besar dari 0 byte.`,
      };
    }

    const androidAbi = typeof c.androidAbi === 'string' && c.androidAbi.trim()
      ? c.androidAbi.trim()
      : architecture || 'unknown';
    const lowerId = id.toLowerCase();
    const lowerAbi = androidAbi.toLowerCase();
    const lowerArch = architecture.toLowerCase();
    if (targetAbi === 'armeabi-v7a') {
      const isBox64OrArm64 =
        lowerId.includes('box64') ||
        lowerId.includes('wine-arm64') ||
        lowerId.includes('arm64') ||
        lowerAbi === 'arm64-v8a' ||
        lowerArch === 'arm64-v8a' ||
        lowerArch === 'aarch64' ||
        lowerArch === 'x86_64';
      if (isBox64OrArm64) {
        return {
          ok: false,
          manifest: null,
          errorCode: 'INVALID_MANIFEST',
          errorMessage: `Komponen "${id}" (${androidAbi}) ditolak: perangkat ARMv7 32-bit tidak boleh mengunduh Box64 atau Wine ARM64.`,
        };
      }
      if (lowerAbi !== 'unknown' && lowerAbi !== 'armeabi-v7a') {
        return {
          ok: false,
          manifest: null,
          errorCode: 'INVALID_MANIFEST',
          errorMessage: `Komponen "${id}" memiliki ABI "${androidAbi}" yang tidak cocok dengan target "armeabi-v7a".`,
        };
      }
    } else if (targetAbi === 'arm64-v8a') {
      if (lowerAbi === 'armeabi-v7a' || lowerAbi === 'armeabi' || lowerArch === 'armeabi-v7a') {
        return {
          ok: false,
          manifest: null,
          errorCode: 'INVALID_MANIFEST',
          errorMessage: `Komponen "${id}" (${androidAbi}) ditolak: perangkat ARM64 membutuhkan artefak "arm64-v8a".`,
        };
      }
    }
    const dependencies = Array.isArray(c.dependencies)
      ? c.dependencies.filter((d): d is string => typeof d === 'string' && d.trim().length > 0).map((d) => d.trim())
      : [];
    const rawVerification = typeof c.verificationStatus === 'string' ? c.verificationStatus.trim().toUpperCase() : '';
    const verificationStatus: ManifestVerificationStatus =
      rawVerification === 'VERIFIED' || rawVerification === 'UNVERIFIED' || rawVerification === 'INVALID'
        ? rawVerification
        : 'UNVERIFIED';

    components.push({
      id,
      name,
      version,
      architecture: architecture || androidAbi,
      androidAbi,
      target: typeof c.target === 'string' ? c.target : null,
      license: typeof c.license === 'string' ? c.license : null,
      fileName,
      fileSizeBytes: Math.round(sizeBytes),
      downloadUrl: rawUrl.trim(),
      sha256: normalizedSha,
      dependencies,
      verificationStatus,
    });
  }

  const rawMinApi =
    typeof obj.minSdk === 'number'
      ? obj.minSdk
      : typeof obj.minAndroidApi === 'number'
        ? obj.minAndroidApi
        : obj.compatibilityRequirements &&
            typeof obj.compatibilityRequirements === 'object' &&
            typeof (obj.compatibilityRequirements as Record<string, unknown>).minAndroidApi === 'number'
          ? Number((obj.compatibilityRequirements as Record<string, unknown>).minAndroidApi)
          : null;

  return {
    ok: true,
    validationStatus: 'VALID',
    manifest: {
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
      repository: typeof obj.repository === 'string' ? obj.repository : null,
      releaseTag: typeof obj.releaseTag === 'string' ? obj.releaseTag : null,
      publishedAt: typeof obj.publishedAt === 'string' ? obj.publishedAt : null,
      minAndroidApi: rawMinApi !== null && Number.isFinite(rawMinApi) ? rawMinApi : null,
      manifestFile: typeof obj.manifestFile === 'string' ? obj.manifestFile : null,
      sourceUrl,
      components,
    },
  };
}

function getPreferredManifestAssetNames(targetAbi?: 'arm64-v8a' | 'armeabi-v7a'): string[] {
  if (targetAbi === 'armeabi-v7a') return ['runtime-armv7.json', 'manifest-armv7.json'];
  if (targetAbi === 'arm64-v8a') return ['runtime-arm64.json', RUNTIME_MANIFEST_CONFIG.manifestAssetName];
  return [RUNTIME_MANIFEST_CONFIG.manifestAssetName];
}

export interface ReleaseAssetMatch {
  assetUrl: string;
  tagName: string | null;
  releaseUrl: string | null;
  prerelease: boolean;
  assetsByLowerName: Map<string, string>;
  hasArchiveAssets: boolean;
}

/**
 * Checks that every component binary listed in a manifest exists among the actual GitHub Release assets
 * with a valid HTTPS download URL. Returns any missing archive filenames.
 */
export function validateReleaseAssetCompleteness(
  releaseAssets: Array<Record<string, unknown>>,
  manifest: GitHubReleaseManifest
): { complete: boolean; missingFileNames: string[]; matchedUrls: Record<string, string> } {
  const byName = new Map<string, string>();
  for (const asset of releaseAssets) {
    if (typeof asset.name !== 'string' || typeof asset.browser_download_url !== 'string') continue;
    const url = asset.browser_download_url.trim();
    if (!validateManifestHttpsUrl(url).valid) continue;
    byName.set(asset.name.trim().toLowerCase(), url);
  }
  const missingFileNames: string[] = [];
  const matchedUrls: Record<string, string> = {};
  for (const comp of manifest.components) {
    const key = comp.fileName.trim().toLowerCase();
    const matched = byName.get(key);
    if (!matched) {
      missingFileNames.push(comp.fileName);
    } else {
      matchedUrls[comp.id] = matched;
    }
  }
  return { complete: missingFileNames.length === 0, missingFileNames, matchedUrls };
}

export function findManifestAssetInRelease(
  release: Record<string, unknown>,
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a'
): ReleaseAssetMatch | null {
  if (release.draft === true) return null;
  if (!Array.isArray(release.assets)) return null;
  const assets = release.assets as Array<Record<string, unknown>>;
  const assetsByLowerName = new Map<string, string>();
  let hasArchiveAssets = false;
  for (const a of assets) {
    if (typeof a.name !== 'string' || typeof a.browser_download_url !== 'string') continue;
    const cleanName = a.name.trim().toLowerCase();
    const cleanUrl = a.browser_download_url.trim();
    if (!validateManifestHttpsUrl(cleanUrl).valid) continue;
    assetsByLowerName.set(cleanName, cleanUrl);
    if (/\.(tar\.xz|tar\.gz|tgz|zip|xz)$/i.test(cleanName)) {
      hasArchiveAssets = true;
    }
  }
  const preferredNames = getPreferredManifestAssetNames(targetAbi);
  for (const name of preferredNames) {
    const assetUrl = assetsByLowerName.get(name);
    if (assetUrl) {
      return {
        assetUrl,
        tagName: typeof release.tag_name === 'string' ? release.tag_name : null,
        releaseUrl: typeof release.html_url === 'string' ? release.html_url : null,
        prerelease: release.prerelease === true,
        assetsByLowerName,
        hasArchiveAssets,
      };
    }
  }
  return null;
}

export interface ManifestFetchOptions {
  includePrereleases?: boolean;
  maxRetries?: number;
  retryDelayMs?: number;
}

function isRetryableManifestStatus(res: Response): boolean {
  if (res.status >= 500 || res.status === 408) return true;
  if (res.status === 429 && res.headers.get('x-ratelimit-remaining') !== '0') return true;
  return false;
}

function isArm64AssetName(name: string): boolean {
  const lower = name.trim().toLowerCase();
  return (
    lower === 'manifest.json' ||
    lower === 'runtime-arm64.json' ||
    lower.includes('arm64') ||
    lower.includes('aarch64') ||
    lower.startsWith('box64-')
  );
}

/**
 * Fetches runtime-armv7.json / runtime-arm64.json / manifest.json directly from an HTTPS URL,
 * resolves the matching manifest asset from a GitHub Release API object, or dynamically scans
 * the GitHub Releases list API for the newest non-draft release.
 * When targetAbi is 'armeabi-v7a', ARM64 manifests are strictly rejected.
 */
export async function fetchGitHubReleaseManifest(
  sourceUrl: string = RUNTIME_MANIFEST_CONFIG.releasesApiUrl,
  fetchImpl: typeof fetch = fetch,
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a',
  options: ManifestFetchOptions = {}
): Promise<ManifestFetchResult> {
  const includePrereleases = options.includePrereleases ?? true;
  const maxRetries = Math.max(0, options.maxRetries ?? 2);
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 300);
  const lastCheckedAt = new Date().toISOString();
  const diagnostics: string[] = [];

  const fetchWithRetry = async (url: string, label: string): Promise<Response> => {
    let lastError: unknown;
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      try {
        const res = await fetchImpl(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok && isRetryableManifestStatus(res) && attempt <= maxRetries) {
          diagnostics.push(`Percobaan ${attempt} (${label}) HTTP ${res.status} — mencoba ulang...`);
          await waitWithAbort(retryDelayMs * attempt);
          continue;
        }
        return res;
      } catch (err) {
        lastError = err;
        if (attempt > maxRetries) throw err;
        const msg = err instanceof Error ? err.message : 'jaringan';
        diagnostics.push(`Percobaan ${attempt} (${label}) gagal (${msg}) — mencoba ulang...`);
        await waitWithAbort(retryDelayMs * attempt);
      }
    }
    throw lastError instanceof Error ? lastError : new Error('Kesalahan jaringan tidak diketahui');
  };

  const urlCheck = validateManifestHttpsUrl(sourceUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    diagnostics.push(`URL ditolak: ${sourceUrl} (${urlCheck.reason})`);
    return {
      ok: false,
      manifest: null,
      lastCheckedAt,
      validationStatus: 'INVALID',
      diagnostics,
      errorCode: 'INVALID_URL',
      errorMessage: urlCheck.reason,
    };
  }

  const targetUrl = urlCheck.url.toString();
  const targetPathLower = urlCheck.url.pathname.toLowerCase();
  const expectedAssetLabel =
    targetAbi === 'armeabi-v7a'
      ? 'runtime-armv7.json / manifest-armv7.json'
      : targetAbi === 'arm64-v8a'
        ? 'runtime-arm64.json / manifest.json'
        : 'manifest.json';

  if (
    targetAbi === 'armeabi-v7a' &&
    (targetPathLower.endsWith('/runtime-arm64.json') || targetPathLower.endsWith('/manifest.json'))
  ) {
    const msg = `URL manifest "${targetUrl}" ditolak untuk perangkat armeabi-v7a: hanya runtime-armv7.json / manifest-armv7.json yang diizinkan (tanpa fallback ARM64).`;
    diagnostics.push(msg);
    return {
      ok: false,
      manifest: null,
      lastCheckedAt,
      validationStatus: 'INVALID',
      diagnostics,
      errorCode: 'INVALID_URL',
      errorMessage: msg,
    };
  }
  if (
    targetAbi === 'arm64-v8a' &&
    (targetPathLower.endsWith('/runtime-armv7.json') || targetPathLower.endsWith('/manifest-armv7.json'))
  ) {
    const msg = `URL manifest "${targetUrl}" ditolak untuk perangkat arm64-v8a: gunakan runtime-arm64.json.`;
    diagnostics.push(msg);
    return {
      ok: false,
      manifest: null,
      lastCheckedAt,
      validationStatus: 'INVALID',
      diagnostics,
      errorCode: 'INVALID_URL',
      errorMessage: msg,
    };
  }
  diagnostics.push(`GET ${targetUrl}`);

  const parseJsonAny = (
    rawText: string,
    label: string
  ): { ok: true; data: unknown } | { ok: false; error: string } => {
    try {
      return { ok: true, data: JSON.parse(rawText) as unknown };
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : 'JSON parse error';
      const snippet = rawText.slice(0, 120).replace(/\s+/g, ' ');
      return {
        ok: false,
        error: `Gagal parsing JSON dari ${label}: ${msg} (cuplikan: "${snippet}")`,
      };
    }
  };

  const fetchAndValidateAsset = async (
    assetUrl: string,
    resolvedTag: string | null,
    isPrerelease = false,
    releaseMeta?: Pick<ReleaseAssetMatch, 'releaseUrl' | 'assetsByLowerName' | 'hasArchiveAssets'>
  ): Promise<ManifestFetchResult> => {
    const channelLabel = isPrerelease ? ' [prerelease — tidak muncul di /releases/latest]' : '';
    diagnostics.push(
      `Asset ${expectedAssetLabel} ditemukan${resolvedTag ? ` (release ${resolvedTag}${channelLabel})` : ''}: GET ${assetUrl}`
    );
    const assetCheck = validateManifestHttpsUrl(assetUrl);
    if (!assetCheck.valid) {
      diagnostics.push(`Asset URL ditolak: ${assetCheck.reason}`);
      return {
        ok: false,
        manifest: null,
        lastCheckedAt,
        validationStatus: 'INVALID',
        diagnostics,
        errorCode: 'INVALID_URL',
        errorMessage: assetCheck.reason,
      };
    }
    const manifestRes = await fetchWithRetry(assetUrl, expectedAssetLabel);
    const assetContentType = manifestRes.headers.get('content-type') || 'unknown';
    diagnostics.push(`Asset HTTP ${manifestRes.status} (Content-Type: ${assetContentType})`);
    if (manifestRes.status === 401 || manifestRes.status === 403) {
      return {
        ok: false,
        manifest: null,
        httpStatus: manifestRes.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'REPO_PRIVATE',
        errorMessage: `Akses ke asset ${expectedAssetLabel} ditolak (HTTP ${manifestRes.status}). Pastikan repositori bersifat Public.`,
      };
    }
    if (!manifestRes.ok) {
      return {
        ok: false,
        manifest: null,
        httpStatus: manifestRes.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Gagal mengunduh asset ${expectedAssetLabel} (HTTP ${manifestRes.status}).`,
      };
    }
    const assetText = await manifestRes.text();
    const parsedAsset = parseJsonAny(assetText, `asset ${expectedAssetLabel}`);
    if (!parsedAsset.ok || !parsedAsset.data || typeof parsedAsset.data !== 'object' || Array.isArray(parsedAsset.data)) {
      const errMsg = !parsedAsset.ok
        ? parsedAsset.error
        : `Isi asset ${expectedAssetLabel} bukan objek JSON yang valid.`;
      diagnostics.push(`Parse error: ${errMsg}`);
      return {
        ok: false,
        manifest: null,
        httpStatus: manifestRes.status,
        lastCheckedAt,
        validationStatus: 'INVALID',
        diagnostics,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: errMsg,
      };
    }
    const result = parseAndValidateReleaseManifest(parsedAsset.data, assetUrl, targetAbi);
    if (result.ok && result.manifest) {
      if (!result.manifest.releaseTag && resolvedTag) {
        result.manifest.releaseTag = resolvedTag;
      }
      if (!result.manifest.releaseUrl && releaseMeta?.releaseUrl) {
        result.manifest.releaseUrl = releaseMeta.releaseUrl;
      }
      result.manifest.prerelease = isPrerelease;
      if (releaseMeta?.hasArchiveAssets) {
        const missingBins: string[] = [];
        for (const comp of result.manifest.components) {
          const liveUrl = releaseMeta.assetsByLowerName.get(comp.fileName.trim().toLowerCase());
          if (!liveUrl) {
            missingBins.push(comp.fileName);
          } else if (comp.downloadUrl !== liveUrl) {
            diagnostics.push(`URL aset ${comp.fileName} diselaraskan ke URL resmi GitHub Release.`);
            comp.downloadUrl = liveUrl;
          }
        }
        if (missingBins.length > 0) {
          const msg = `Rilis ${resolvedTag ?? 'terbaru'} menyertakan ${expectedAssetLabel}, tetapi aset binary berikut tidak ditemukan: ${missingBins.join(', ')}.`;
          diagnostics.push(msg);
          return {
            ok: false,
            manifest: null,
            httpStatus: manifestRes.status,
            lastCheckedAt,
            validationStatus: 'UNAVAILABLE',
            diagnostics,
            errorCode: 'NOT_FOUND',
            errorMessage: msg,
          };
        }
      }
      diagnostics.push(
        `Validasi OK: [${result.manifest.components.map((c) => `${c.id}@${c.version}`).join(', ')}]`
      );
    } else if (result.errorMessage) {
      diagnostics.push(`Validasi gagal: ${result.errorMessage}`);
    }
    return {
      ...result,
      httpStatus: manifestRes.status,
      lastCheckedAt,
      validationStatus: result.ok ? 'VALID' : 'INVALID',
      diagnostics,
    };
  };

  try {
    const res = await fetchWithRetry(targetUrl, 'GitHub Releases API');
    const contentType = res.headers.get('content-type') || 'unknown';
    diagnostics.push(`HTTP ${res.status} (Content-Type: ${contentType})`);

    if (res.status === 401 || res.status === 403) {
      const rateRemaining = res.headers.get('x-ratelimit-remaining');
      const isRateLimited = res.status === 403 && rateRemaining === '0';
      const detail = isRateLimited
        ? 'Batas permintaan GitHub API (rate limit) tercapai. Tunggu beberapa menit atau coba lagi.'
        : `Repositori ${RUNTIME_MANIFEST_CONFIG.repository} kemungkinan masih Private atau akses ditolak.`;
      diagnostics.push(
        isRateLimited
          ? `Rate limit GitHub API tercapai (x-ratelimit-remaining=0)`
          : `HTTP ${res.status} — kemungkinan repositori Private atau token tidak memiliki izin`
      );
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'REPO_PRIVATE',
        errorMessage: `Akses ditolak (HTTP ${res.status}). ${detail}`,
      };
    }
    if (res.status === 404) {
      const prereleaseHint = targetPathLower.endsWith('/releases/latest')
        ? ' Catatan: endpoint /releases/latest mengabaikan rilis prerelease; gunakan /releases?per_page=100.'
        : '';
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'NOT_FOUND',
        errorMessage: `File ${expectedAssetLabel} belum ditemukan (HTTP 404). Pastikan ada rilis GitHub (non-draft) dengan asset ${expectedAssetLabel} pada repositori ${RUNTIME_MANIFEST_CONFIG.repository} dan repositori bersifat Public (bukan Private).${prereleaseHint}`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Gagal mengambil manifest dari GitHub (HTTP ${res.status}).`,
      };
    }

    const rawText = await res.text();
    diagnostics.push(`Ukuran respons: ${rawText.length} karakter`);
    const parsedTop = parseJsonAny(rawText, expectedAssetLabel);
    if (!parsedTop.ok) {
      diagnostics.push(`Parse error: ${parsedTop.error}`);
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'INVALID',
        diagnostics,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: parsedTop.error,
      };
    }

    // Dynamic GitHub Releases list API: prefer newest stable Published Release (non-draft, non-prerelease),
    // then fall back to newest non-draft prerelease if no stable release exists yet.
    if (Array.isArray(parsedTop.data)) {
      let skippedDrafts = 0;
      let skippedPrereleases = 0;
      let skippedWithoutManifest = 0;
      let arm64OnlyReleaseCount = 0;
      const arm64OnlyTags: string[] = [];
      const scannedSummaries: string[] = [];
      const stableCandidates: ReleaseAssetMatch[] = [];
      const prereleaseCandidates: ReleaseAssetMatch[] = [];
      for (const entry of parsedTop.data) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const releaseObj = entry as Record<string, unknown>;
        const tag = typeof releaseObj.tag_name === 'string' ? releaseObj.tag_name : '(tanpa-tag)';
        if (releaseObj.draft === true) {
          skippedDrafts += 1;
          if (scannedSummaries.length < 5) scannedSummaries.push(`${tag}[draft]`);
          continue;
        }
        const isPre = releaseObj.prerelease === true;
        if (isPre && !includePrereleases) {
          skippedPrereleases += 1;
          if (scannedSummaries.length < 5) scannedSummaries.push(`${tag}[prerelease-dilewati]`);
          continue;
        }
        const found = findManifestAssetInRelease(releaseObj, targetAbi);
        if (found) {
          if (found.prerelease) {
            prereleaseCandidates.push(found);
          } else {
            stableCandidates.push(found);
          }
          continue;
        }
        skippedWithoutManifest += 1;
        const rawAssetNames = Array.isArray(releaseObj.assets)
          ? releaseObj.assets
              .map((a) =>
                a && typeof a === 'object' && typeof (a as Record<string, unknown>).name === 'string'
                  ? String((a as Record<string, unknown>).name)
                  : ''
              )
              .filter(Boolean)
          : [];
        if (
          targetAbi === 'armeabi-v7a' &&
          rawAssetNames.length > 0 &&
          rawAssetNames.some((n) => isArm64AssetName(n)) &&
          !rawAssetNames.some((n) => /armv7|arm32|wine32|box86/i.test(n))
        ) {
          arm64OnlyReleaseCount += 1;
          if (arm64OnlyTags.length < 5) arm64OnlyTags.push(tag);
        }
        const assetNames = rawAssetNames.slice(0, 4);
        if (scannedSummaries.length < 5) {
          scannedSummaries.push(`${tag}[assets:${assetNames.length > 0 ? assetNames.join(',') : 'kosong'}]`);
        }
      }
      const orderedCandidates = includePrereleases
        ? [...stableCandidates, ...prereleaseCandidates]
        : stableCandidates;
      let lastCandidateResult: ManifestFetchResult | null = null;
      for (const cand of orderedCandidates) {
        const result = await fetchAndValidateAsset(cand.assetUrl, cand.tagName, cand.prerelease, cand);
        if (result.ok) {
          return result;
        }
        lastCandidateResult = result;
      }
      if (lastCandidateResult && orderedCandidates.length > 0) {
        return lastCandidateResult;
      }
      diagnostics.push(
        `Dipindai ${parsedTop.data.length} rilis (draft dilewati: ${skippedDrafts}, prerelease dilewati: ${skippedPrereleases}, tanpa ${expectedAssetLabel}: ${skippedWithoutManifest}).`
      );
      if (arm64OnlyReleaseCount > 0) {
        diagnostics.push(
          `Rilis publik hanya berisi artefak ARM64 (arm64-v8a): ${arm64OnlyTags.join(', ')}`
        );
      }
      if (scannedSummaries.length > 0) {
        diagnostics.push(`Ringkasan rilis teratas: ${scannedSummaries.join(' | ')}`);
      }
      const scannedHint = scannedSummaries.length > 0 ? ` Rilis teratas: ${scannedSummaries.join(', ')}.` : '';
      const arm64OnlyHint =
        targetAbi === 'armeabi-v7a' && arm64OnlyReleaseCount > 0
          ? ` Ditemukan ${arm64OnlyReleaseCount} rilis publik (${arm64OnlyTags.join(', ')}), tetapi semuanya hanya berisi artefak ARM64 (arm64-v8a) — aset ARMv7 (runtime-armv7.json / wine32 / box86) belum diterbitkan oleh CI.`
          : '';
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'UNAVAILABLE',
        diagnostics,
        errorCode: 'NOT_FOUND',
        errorMessage: arm64OnlyHint
          ? `Belum ada aset ARMv7 pada GitHub Releases.${arm64OnlyHint}`
          : `Tidak ditemukan rilis GitHub terpublikasi (non-draft) yang menyertakan asset ${expectedAssetLabel}.${scannedHint}`,
      };
    }

    if (!parsedTop.data || typeof parsedTop.data !== 'object') {
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        lastCheckedAt,
        validationStatus: 'INVALID',
        diagnostics,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: `Isi ${expectedAssetLabel} bukan objek JSON atau daftar rilis GitHub.`,
      };
    }

    const payload = parsedTop.data as Record<string, unknown>;

    // Single GitHub Release API object
    if (Array.isArray(payload.assets) && !Array.isArray(payload.components)) {
      const found = findManifestAssetInRelease(payload, targetAbi);
      if (!found) {
        diagnostics.push(
          `Asset ${expectedAssetLabel} tidak ada (ditemukan ${payload.assets.length} asset lain).`
        );
        return {
          ok: false,
          manifest: null,
          httpStatus: res.status,
          lastCheckedAt,
          validationStatus: 'UNAVAILABLE',
          diagnostics,
          errorCode: 'NOT_FOUND',
          errorMessage:
            `Rilis GitHub ditemukan, tetapi tidak menyertakan asset ${expectedAssetLabel} (atau masih berstatus draft).`,
        };
      }
      return await fetchAndValidateAsset(found.assetUrl, found.tagName, found.prerelease, found);
    }

    const result = parseAndValidateReleaseManifest(payload, targetUrl, targetAbi);
    if (result.ok && result.manifest) {
      diagnostics.push(
        `Validasi OK: [${result.manifest.components.map((c) => `${c.id}@${c.version}`).join(', ')}]`
      );
    } else if (result.errorMessage) {
      diagnostics.push(`Validasi gagal: ${result.errorMessage}`);
    }
    return {
      ...result,
      httpStatus: res.status,
      lastCheckedAt,
      validationStatus: result.ok ? 'VALID' : 'INVALID',
      diagnostics,
    };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Kesalahan jaringan tidak diketahui';
    diagnostics.push(`Exception jaringan/fetch: ${detail}`);
    return {
      ok: false,
      manifest: null,
      lastCheckedAt,
      validationStatus: 'UNAVAILABLE',
      diagnostics,
      errorCode: 'NETWORK_ERROR',
      errorMessage: `Gagal terhubung ke GitHub Releases (${detail}). Periksa koneksi internet, pastikan repositori bersifat Public, dan pada browser pastikan tidak terblokir kebijakan CORS.`,
    };
  }
}

/**
 * Streams an HTTPS archive download with real progress and verifies SHA-256 via Web Crypto.
 * Never claims success when digest mismatches or transfer is interrupted.
 */
function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (typeof DOMException !== 'undefined' && err instanceof DOMException && err.name === 'AbortError') {
    return true;
  }
  return err instanceof Error && err.name === 'AbortError';
}

function waitWithAbort(ms: number, signal?: AbortSignal): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Aborted', 'AbortError'));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export async function downloadAndVerifyArchiveWeb(
  component: ManifestComponentEntry,
  onProgress?: (progress: ArchiveDownloadProgress) => void,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch,
  options: ArchiveDownloadOptions = {}
): Promise<ArchiveDownloadResult> {
  const urlCheck = validateManifestHttpsUrl(component.downloadUrl);
  if (!urlCheck.valid) {
    return {
      ok: false,
      componentId: component.id,
      downloadedBytes: 0,
      errorCode: 'INVALID_URL',
      errorMessage: urlCheck.reason,
    };
  }

  const maxRetries = Math.max(0, options.maxRetries ?? 2);
  const maxAttempts = maxRetries + 1;
  const retryDelayMs = Math.max(0, options.retryDelayMs ?? 450);

  let chunks: Uint8Array[] = [];
  let downloadedBytes = 0;
  let resumed = false;
  let lastErrorMessage = '';
  let attempt = 1;

  while (attempt <= maxAttempts) {
    if (signal?.aborted) {
      return {
        ok: false,
        componentId: component.id,
        downloadedBytes,
        retriesUsed: attempt - 1,
        resumed,
        errorCode: 'ABORTED',
        errorMessage: `Unduhan ${component.fileName} dibatalkan.`,
      };
    }

    const canAttemptResume =
      downloadedBytes > 0 &&
      (component.fileSizeBytes <= 0 || downloadedBytes < component.fileSizeBytes);
    const resumeOffset = canAttemptResume ? downloadedBytes : 0;
    if (!canAttemptResume && downloadedBytes > 0) {
      chunks = [];
      downloadedBytes = 0;
    }

    try {
      const headers: Record<string, string> = {};
      if (resumeOffset > 0) {
        headers.Range = `bytes=${resumeOffset}-`;
      }
      const res = await fetchImpl(component.downloadUrl, {
        method: 'GET',
        headers: resumeOffset > 0 ? headers : undefined,
        signal,
      });

      if (!res.ok) {
        const retryableHttp = res.status >= 500 || res.status === 429 || res.status === 408;
        lastErrorMessage = `DOWNLOAD_FAILED: HTTP ${res.status} saat mengunduh ${component.fileName}.`;
        if (!retryableHttp || attempt >= maxAttempts) {
          return {
            ok: false,
            componentId: component.id,
            downloadedBytes,
            retriesUsed: attempt - 1,
            resumed,
            errorCode: 'DOWNLOAD_FAILED',
            errorMessage: lastErrorMessage,
          };
        }
        onProgress?.({
          componentId: component.id,
          downloadedBytes,
          totalBytes: Math.max(component.fileSizeBytes, downloadedBytes),
          speedBytesPerSec: 0,
          phase: 'retrying',
          attempt: attempt + 1,
          maxAttempts,
          resumedFromBytes: resumeOffset,
        });
        await waitWithAbort(retryDelayMs * attempt, signal);
        attempt += 1;
        continue;
      }

      const contentRange = res.headers.get('content-range') || '';
      const expectedRangePrefix = `bytes ${resumeOffset}-`;
      const isValidResume =
        resumeOffset > 0 &&
        res.status === 206 &&
        contentRange.toLowerCase().startsWith(expectedRangePrefix.toLowerCase());

      if (resumeOffset > 0 && !isValidResume) {
        // Server ignored Range or returned an unexpected offset; restart cleanly from 0 to prevent corruption.
        chunks = [];
        downloadedBytes = 0;
      } else if (isValidResume) {
        resumed = true;
      }

      const headerTotal = Number(res.headers.get('content-length') || 0);
      const totalBytes = isValidResume
        ? resumeOffset + (headerTotal > 0 ? headerTotal : 0)
        : headerTotal > 0
          ? headerTotal
          : component.fileSizeBytes;
      const effectiveTotal = Math.max(totalBytes, component.fileSizeBytes, downloadedBytes);
      const attemptStartBytes = downloadedBytes;
      const startedMs = Date.now();

      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value && value.byteLength > 0) {
            chunks.push(value);
            downloadedBytes += value.byteLength;
            const elapsedSec = Math.max(0.1, (Date.now() - startedMs) / 1000);
            onProgress?.({
              componentId: component.id,
              downloadedBytes,
              totalBytes: Math.max(effectiveTotal, downloadedBytes),
              speedBytesPerSec: Math.max(0, downloadedBytes - attemptStartBytes) / elapsedSec,
              phase: isValidResume ? 'resuming' : 'downloading',
              attempt,
              maxAttempts,
              resumedFromBytes: isValidResume ? resumeOffset : 0,
            });
          }
        }
      } else {
        const buf = new Uint8Array(await res.arrayBuffer());
        chunks.push(buf);
        downloadedBytes += buf.byteLength;
        onProgress?.({
          componentId: component.id,
          downloadedBytes,
          totalBytes: Math.max(effectiveTotal, downloadedBytes),
          speedBytesPerSec: 0,
          phase: isValidResume ? 'resuming' : 'downloading',
          attempt,
          maxAttempts,
          resumedFromBytes: isValidResume ? resumeOffset : 0,
        });
      }

      // Break out of retry loop once transfer completed cleanly
      break;
    } catch (err) {
      if (isAbortError(err) || signal?.aborted) {
        return {
          ok: false,
          componentId: component.id,
          downloadedBytes,
          retriesUsed: attempt - 1,
          resumed,
          errorCode: 'ABORTED',
          errorMessage: `Unduhan ${component.fileName} dibatalkan.`,
        };
      }
      const detail = err instanceof Error ? err.message : 'Kesalahan jaringan';
      lastErrorMessage = `DOWNLOAD_FAILED: ${detail}`;
      if (attempt >= maxAttempts) {
        return {
          ok: false,
          componentId: component.id,
          downloadedBytes,
          retriesUsed: attempt - 1,
          resumed,
          errorCode: 'DOWNLOAD_FAILED',
          errorMessage: lastErrorMessage,
        };
      }
      onProgress?.({
        componentId: component.id,
        downloadedBytes,
        totalBytes: Math.max(component.fileSizeBytes, downloadedBytes),
        speedBytesPerSec: 0,
        phase: 'retrying',
        attempt: attempt + 1,
        maxAttempts,
        resumedFromBytes: downloadedBytes,
      });
      try {
        await waitWithAbort(retryDelayMs * attempt, signal);
      } catch {
        return {
          ok: false,
          componentId: component.id,
          downloadedBytes,
          retriesUsed: attempt - 1,
          resumed,
          errorCode: 'ABORTED',
          errorMessage: `Unduhan ${component.fileName} dibatalkan.`,
        };
      }
      attempt += 1;
    }
  }

  if (downloadedBytes <= 0) {
    return {
      ok: false,
      componentId: component.id,
      downloadedBytes: 0,
      retriesUsed: attempt - 1,
      resumed,
      errorCode: 'DOWNLOAD_FAILED',
      errorMessage: `DOWNLOAD_FAILED: File ${component.fileName} kosong (0 byte).`,
    };
  }

  onProgress?.({
    componentId: component.id,
    downloadedBytes,
    totalBytes: Math.max(component.fileSizeBytes, downloadedBytes),
    speedBytesPerSec: 0,
    phase: 'verifying',
    attempt,
    maxAttempts,
  });

  const combined = new Uint8Array(downloadedBytes);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const digestBuffer = await crypto.subtle.digest('SHA-256', combined.buffer);
  const computedSha256 = Array.from(new Uint8Array(digestBuffer))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');

  if (computedSha256 !== component.sha256.toLowerCase()) {
    return {
      ok: false,
      componentId: component.id,
      downloadedBytes,
      computedSha256,
      retriesUsed: attempt - 1,
      resumed,
      errorCode: 'CHECKSUM_FAILED',
      errorMessage: `CHECKSUM_FAILED: SHA-256 tidak cocok untuk ${component.fileName} (harapan=${component.sha256.slice(0, 12)}..., terukur=${computedSha256.slice(0, 12)}...).`,
    };
  }

  if (component.fileSizeBytes > 0 && downloadedBytes !== component.fileSizeBytes) {
    return {
      ok: false,
      componentId: component.id,
      downloadedBytes,
      computedSha256,
      retriesUsed: attempt - 1,
      resumed,
      errorCode: 'DOWNLOAD_FAILED',
      errorMessage: `DOWNLOAD_FAILED: Ukuran ${component.fileName} tidak cocok dengan manifest (harapan=${component.fileSizeBytes} B, terukur=${downloadedBytes} B).`,
    };
  }

  return {
    ok: true,
    componentId: component.id,
    downloadedBytes,
    computedSha256,
    retriesUsed: attempt - 1,
    resumed,
  };
}
