import { DEFAULT_GITHUB_MANIFEST_REPO } from './githubReleaseManifest.ts';
import { verifySha256Hex, type AutoApkAbi } from './autoApkDetection.ts';

export type ExportFormat = 'apk';

export type ExportBuildStatus =
  | 'idle'
  | 'checking'
  | 'ready'
  | 'not_published'
  | 'downloading'
  | 'verifying'
  | 'downloaded'
  | 'error';

export interface ExportReleaseAsset {
  format: ExportFormat;
  fileName: string;
  sizeBytes: number;
  downloadUrl: string;
  releaseTag: string;
  publishedAt: string | null;
  sha256: string | null;
  contentType: string | null;
  abi?: AutoApkAbi | null;
}

export interface AbiReleaseAssetMap {
  arm64: ExportReleaseAsset | null;
  armv7: ExportReleaseAsset | null;
  generic: ExportReleaseAsset | null;
}

export interface ExportCatalogResult {
  ok: boolean;
  repo: string;
  apkAsset: ExportReleaseAsset | null;
  assetsByAbi?: AbiReleaseAssetMap;
  errorCode?: 'NOT_FOUND' | 'REPO_PRIVATE' | 'NETWORK_ERROR' | 'INVALID_RESPONSE';
  errorMessage?: string;
}

export interface GitHubReleaseAssetRaw {
  name?: string;
  size?: number;
  browser_download_url?: string;
  content_type?: string;
  digest?: string | null;
}

export interface GitHubReleaseRaw {
  tag_name?: string;
  published_at?: string | null;
  draft?: boolean;
  prerelease?: boolean;
  assets?: GitHubReleaseAssetRaw[];
}

export function getExportWorkflowUrl(repo = DEFAULT_GITHUB_MANIFEST_REPO): string {
  return `https://github.com/${repo}/actions/workflows/nexora-android-build.yml`;
}

export function getExportReleasesUrl(repo = DEFAULT_GITHUB_MANIFEST_REPO): string {
  return `https://github.com/${repo}/releases`;
}

export function formatExportSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function sanitizeDownloadFileName(rawName: string, fallback: string): string {
  const base = rawName.split(/[/\\]/).pop() ?? '';
  const cleaned = base.replace(/[^\w.-]/g, '_').replace(/^\.+/, '').trim();
  return cleaned.length > 0 ? cleaned : fallback;
}

export function detectBinaryFormat(bytes: Uint8Array): 'apk_or_zip' | 'unknown' {
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  ) {
    return 'apk_or_zip';
  }
  return 'unknown';
}

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
]);

function isAllowedHttpsDownloadUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return ALLOWED_DOWNLOAD_HOSTS.has(host) || host.endsWith('.githubusercontent.com');
  } catch {
    return false;
  }
}

export function classifyApkAssetAbi(fileName: string): AutoApkAbi | null {
  const lower = fileName.toLowerCase();
  if (!lower.endsWith('.apk')) return null;
  if (lower.includes('armv7') || lower.includes('armeabi-v7a') || lower.includes('arm32') || lower.includes('32bit')) {
    return 'armeabi-v7a';
  }
  if (lower.includes('arm64') || lower.includes('arm64-v8a') || lower.includes('aarch64')) {
    return 'arm64-v8a';
  }
  return null;
}

function parseAssetSha256Digest(digest: string | null | undefined): string | null {
  if (!digest || typeof digest !== 'string') return null;
  const match = /^sha256:([0-9a-fA-F]{64})$/.exec(digest.trim());
  return match ? match[1].toLowerCase() : null;
}

function scoreApkAsset(name: string): number {
  const lower = name.toLowerCase();
  if (!lower.endsWith('.apk')) return -1;
  if (lower.includes('release') && !lower.includes('unsigned')) return 100;
  if (!lower.includes('debug') && !lower.includes('unsigned')) return 95;
  if (lower.includes('debug')) return 80;
  if (lower.includes('unsigned')) return 60;
  return 50;
}

export function findReleaseAssetsByAbi(
  releases: GitHubReleaseRaw[],
  preferChannel: 'debug' | 'release' = 'debug'
): AbiReleaseAssetMap {
  let bestArm64: { score: number; asset: ExportReleaseAsset } | null = null;
  let bestArmv7: { score: number; asset: ExportReleaseAsset } | null = null;
  let bestGeneric: { score: number; asset: ExportReleaseAsset } | null = null;

  for (const release of releases) {
    if (release?.draft) continue;
    const tag = typeof release.tag_name === 'string' ? release.tag_name : 'latest';
    const assets = Array.isArray(release.assets) ? release.assets : [];

    for (const raw of assets) {
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      const url = typeof raw.browser_download_url === 'string' ? raw.browser_download_url.trim() : '';
      const size = typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0;
      let score = scoreApkAsset(name);
      if (score < 0 || size <= 0 || !isAllowedHttpsDownloadUrl(url)) continue;

      const lower = name.toLowerCase();
      if (preferChannel === 'debug' && lower.includes('debug')) {
        score += 30;
      }

      const abi = classifyApkAssetAbi(name);
      const candidate: ExportReleaseAsset = {
        format: 'apk',
        fileName: sanitizeDownloadFileName(name, abi ? `NEXORA-${abi}.apk` : 'NEXORA.apk'),
        sizeBytes: size,
        downloadUrl: url,
        releaseTag: tag,
        publishedAt: release.published_at ?? null,
        sha256: parseAssetSha256Digest(raw.digest),
        contentType: typeof raw.content_type === 'string' ? raw.content_type : null,
        abi,
      };

      if (abi === 'arm64-v8a') {
        if (!bestArm64 || score > bestArm64.score) bestArm64 = { score, asset: candidate };
      } else if (abi === 'armeabi-v7a') {
        if (!bestArmv7 || score > bestArmv7.score) bestArmv7 = { score, asset: candidate };
      } else {
        if (!bestGeneric || score > bestGeneric.score) bestGeneric = { score, asset: candidate };
      }
    }

    if (bestArm64 || bestArmv7 || bestGeneric) {
      break;
    }
  }

  return {
    arm64: bestArm64?.asset ?? null,
    armv7: bestArmv7?.asset ?? null,
    generic: bestGeneric?.asset ?? null,
  };
}

export function findReleaseAssetForFormat(
  releases: GitHubReleaseRaw[],
  format: ExportFormat = 'apk'
): ExportReleaseAsset | null {
  let best: { score: number; asset: ExportReleaseAsset } | null = null;

  for (const release of releases) {
    if (release?.draft) continue;
    const tag = typeof release.tag_name === 'string' ? release.tag_name : 'latest';
    const assets = Array.isArray(release.assets) ? release.assets : [];

    for (const raw of assets) {
      const name = typeof raw.name === 'string' ? raw.name.trim() : '';
      const url = typeof raw.browser_download_url === 'string' ? raw.browser_download_url.trim() : '';
      const size = typeof raw.size === 'number' && Number.isFinite(raw.size) ? raw.size : 0;
      const score = scoreApkAsset(name);
      if (score < 0 || size <= 0 || !isAllowedHttpsDownloadUrl(url)) continue;

      if (!best || score > best.score) {
        best = {
          score,
          asset: {
            format,
            fileName: sanitizeDownloadFileName(name, 'NEXORA.apk'),
            sizeBytes: size,
            downloadUrl: url,
            releaseTag: tag,
            publishedAt: release.published_at ?? null,
            sha256: parseAssetSha256Digest(raw.digest),
            contentType: typeof raw.content_type === 'string' ? raw.content_type : null,
          },
        };
      }
    }
    if (best) return best.asset;
  }

  return null;
}

export async function fetchLatestExportArtifacts(
  repo = DEFAULT_GITHUB_MANIFEST_REPO,
  fetchImpl: typeof fetch = fetch
): Promise<ExportCatalogResult> {
  const apiUrl = `https://api.github.com/repos/${repo}/releases?per_page=10`;
  try {
    const res = await fetchImpl(apiUrl, {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (res.status === 404) {
      return {
        ok: true,
        repo,
        apkAsset: null,
        errorCode: 'NOT_FOUND',
        errorMessage: 'Belum ada GitHub Release publik pada repositori ini.',
      };
    }
    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        repo,
        apkAsset: null,
        errorCode: 'REPO_PRIVATE',
        errorMessage: 'API GitHub dibatasi atau repositori bersifat privat (HTTP ' + res.status + ').',
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        repo,
        apkAsset: null,
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Gagal memuat daftar rilis GitHub (HTTP ${res.status}).`,
      };
    }
    const payload = await res.json();
    if (!Array.isArray(payload)) {
      return {
        ok: false,
        repo,
        apkAsset: null,
        errorCode: 'INVALID_RESPONSE',
        errorMessage: 'Format respons GitHub Releases tidak valid.',
      };
    }
    const rawList = payload as GitHubReleaseRaw[];
    return {
      ok: true,
      repo,
      apkAsset: findReleaseAssetForFormat(rawList, 'apk'),
      assetsByAbi: findReleaseAssetsByAbi(rawList, 'debug'),
    };
  } catch (err) {
    return {
      ok: false,
      repo,
      apkAsset: null,
      errorCode: 'NETWORK_ERROR',
      errorMessage: err instanceof Error ? err.message : 'Gagal terhubung ke GitHub Releases.',
    };
  }
}

export function triggerSafeBlobDownload(
  blob: Blob,
  rawFileName: string
): { ok: boolean; fileName: string; sizeBytes: number; error?: string } {
  const fileName = sanitizeDownloadFileName(rawFileName, 'download.bin');
  if (!blob || blob.size <= 0) {
    return {
      ok: false,
      fileName,
      sizeBytes: 0,
      error: 'File kosong (0 byte) dibatalkan agar tidak menghasilkan file rusak.',
    };
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.rel = 'noopener';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  // Delay revoke generously so Android Chrome Download Manager can finish reading the Blob.
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
  return { ok: true, fileName, sizeBytes: blob.size };
}

export async function downloadVerifiedBinaryArtifact(
  asset: ExportReleaseAsset,
  onProgress?: (downloadedBytes: number, totalBytes: number) => void,
  fetchImpl: typeof fetch = fetch
): Promise<{
  ok: boolean;
  fileName: string;
  sizeBytes: number;
  corsFallback?: boolean;
  error?: string;
}> {
  if (!isAllowedHttpsDownloadUrl(asset.downloadUrl)) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      error: 'URL download tidak aman (wajib HTTPS).',
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(asset.downloadUrl);
  } catch {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      corsFallback: true,
      error:
        'Browser membatasi fetch lintas-origin ke asset GitHub. Gunakan tombol Unduh Langsung di bawah untuk menyimpan file melalui Download Manager browser/Android.',
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      error: `Download gagal (HTTP ${response.status}).`,
    };
  }

  const totalBytes = Number(response.headers.get('content-length') || asset.sizeBytes || 0);
  const chunks: Uint8Array[] = [];
  let received = 0;

  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length > 0) {
        chunks.push(value);
        received += value.length;
        onProgress?.(received, totalBytes);
      }
    }
  } else {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.length > 0) {
      chunks.push(buf);
      received = buf.length;
      onProgress?.(received, totalBytes);
    }
  }

  if (received <= 0) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      error: 'File hasil download kosong (0 byte).',
    };
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const detected = detectBinaryFormat(combined);
  if (detected !== 'apk_or_zip') {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: received,
      error: 'Verifikasi gagal: file bukan arsip Android APK/ZIP yang valid (header PK tidak ditemukan).',
    };
  }

  const shaCheck = await verifySha256Hex(combined, asset.sha256);
  if (shaCheck.status === 'MISMATCH') {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: received,
      error: shaCheck.message,
    };
  }

  const blob = new Blob([combined], { type: 'application/vnd.android.package-archive' });
  const triggerResult = triggerSafeBlobDownload(blob, asset.fileName);
  if (!triggerResult.ok) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      error: triggerResult.error,
    };
  }

  return { ok: true, fileName: triggerResult.fileName, sizeBytes: triggerResult.sizeBytes };
}

export async function downloadAndVerifyApkAsset(
  asset: ExportReleaseAsset,
  onProgress?: (downloadedBytes: number, totalBytes: number) => void,
  fetchImpl: typeof fetch = fetch
): Promise<{
  ok: boolean;
  fileName: string;
  sizeBytes: number;
  computedSha256: string | null;
  sha256Status: 'VERIFIED' | 'MISMATCH' | 'DIGEST_NOT_PUBLISHED' | null;
  corsFallback?: boolean;
  error?: string;
}> {
  if (!isAllowedHttpsDownloadUrl(asset.downloadUrl)) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      computedSha256: null,
      sha256Status: null,
      error: 'URL download tidak aman atau di luar host resmi GitHub (wajib HTTPS).',
    };
  }

  let response: Response;
  try {
    response = await fetchImpl(asset.downloadUrl);
  } catch {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      computedSha256: null,
      sha256Status: null,
      corsFallback: true,
      error:
        'Browser membatasi fetch lintas-origin ke asset GitHub. Gunakan tombol Unduh Langsung atau jalankan di dalam APK Android.',
    };
  }

  if (!response.ok) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      computedSha256: null,
      sha256Status: null,
      error: `Download gagal (HTTP ${response.status}).`,
    };
  }

  const totalBytes = Number(response.headers.get('content-length') || asset.sizeBytes || 0);
  const chunks: Uint8Array[] = [];
  let received = 0;

  if (response.body) {
    const reader = response.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.length > 0) {
        chunks.push(value);
        received += value.length;
        onProgress?.(received, totalBytes);
      }
    }
  } else {
    const buf = new Uint8Array(await response.arrayBuffer());
    if (buf.length > 0) {
      chunks.push(buf);
      received = buf.length;
      onProgress?.(received, totalBytes);
    }
  }

  if (received <= 0) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      computedSha256: null,
      sha256Status: null,
      error: 'File hasil download kosong (0 byte).',
    };
  }

  const combined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }

  if (detectBinaryFormat(combined) !== 'apk_or_zip') {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: received,
      computedSha256: null,
      sha256Status: null,
      error: 'Verifikasi gagal: file bukan arsip Android APK/ZIP yang valid (header PK tidak ditemukan).',
    };
  }

  const shaOutcome = await verifySha256Hex(combined, asset.sha256);
  if (shaOutcome.status === 'MISMATCH') {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: received,
      computedSha256: shaOutcome.computedSha256,
      sha256Status: 'MISMATCH',
      error: shaOutcome.message,
    };
  }

  const blob = new Blob([combined], { type: 'application/vnd.android.package-archive' });
  const triggerResult = triggerSafeBlobDownload(blob, asset.fileName);
  if (!triggerResult.ok) {
    return {
      ok: false,
      fileName: asset.fileName,
      sizeBytes: 0,
      computedSha256: shaOutcome.computedSha256,
      sha256Status: shaOutcome.status,
      error: triggerResult.error,
    };
  }

  return {
    ok: true,
    fileName: triggerResult.fileName,
    sizeBytes: triggerResult.sizeBytes,
    computedSha256: shaOutcome.computedSha256,
    sha256Status: shaOutcome.status,
  };
}
