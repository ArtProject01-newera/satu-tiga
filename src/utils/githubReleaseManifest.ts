import { isValidSha256Hex, normalizeSha256 } from './cryptoAndApk.ts';

export const DEFAULT_GITHUB_MANIFEST_REPO = 'ArtProject01-newera/satu-tiga';
export const DEFAULT_GITHUB_RELEASE_TAG = 'v0.1.0-runtime';
export const DEFAULT_GITHUB_MANIFEST_URL = `https://github.com/${DEFAULT_GITHUB_MANIFEST_REPO}/releases/download/${DEFAULT_GITHUB_RELEASE_TAG}/manifest.json`;
export const DEFAULT_GITHUB_RELEASES_API_URL = `https://api.github.com/repos/${DEFAULT_GITHUB_MANIFEST_REPO}/releases/latest`;
const LEGACY_SATU_DUA_API_URL = 'https://api.github.com/repos/ArtProject01-newera/satu-dua/releases/latest';
export const MANIFEST_URL_STORAGE_KEY = 'nexora.runtime.manifest.url.v1';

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

export interface ManifestComponentEntry {
  id: string;
  name: string;
  version: string;
  architecture: string;
  target: string | null;
  license: string | null;
  fileName: string;
  fileSizeBytes: number;
  downloadUrl: string;
  sha256: string;
}

export interface GitHubReleaseManifest {
  schemaVersion: number;
  repository: string | null;
  releaseTag: string | null;
  publishedAt: string | null;
  sourceUrl: string;
  components: ManifestComponentEntry[];
}

export interface ManifestFetchResult {
  ok: boolean;
  manifest: GitHubReleaseManifest | null;
  httpStatus?: number;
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
  phase: 'downloading' | 'verifying';
}

export interface ArchiveDownloadResult {
  ok: boolean;
  componentId: string;
  downloadedBytes: number;
  computedSha256?: string;
  errorCode?: 'DOWNLOAD_FAILED' | 'CHECKSUM_FAILED' | 'INVALID_URL' | 'ABORTED';
  errorMessage?: string;
}

export function loadSavedManifestUrl(): string {
  if (typeof localStorage === 'undefined') return DEFAULT_GITHUB_MANIFEST_URL;
  try {
    const saved = localStorage.getItem(MANIFEST_URL_STORAGE_KEY)?.trim();
    if (!saved || saved === LEGACY_SATU_DUA_API_URL) {
      return DEFAULT_GITHUB_MANIFEST_URL;
    }
    return saved;
  } catch {
    return DEFAULT_GITHUB_MANIFEST_URL;
  }
}

export function saveManifestUrl(url: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const trimmed = url.trim();
    if (!trimmed) {
      localStorage.removeItem(MANIFEST_URL_STORAGE_KEY);
    } else {
      localStorage.setItem(MANIFEST_URL_STORAGE_KEY, trimmed);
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
  sourceUrl: string
): ManifestFetchResult {
  if (!raw || typeof raw !== 'object') {
    return {
      ok: false,
      manifest: null,
      errorCode: 'INVALID_MANIFEST',
      errorMessage: 'Isi manifest.json bukan objek JSON yang valid.',
    };
  }
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.components) ? obj.components : null;
  if (!list || list.length === 0) {
    return {
      ok: false,
      manifest: null,
      errorCode: 'INVALID_MANIFEST',
      errorMessage: 'manifest.json tidak memiliki daftar komponen.',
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

    components.push({
      id,
      name,
      version,
      architecture: architecture || 'unknown',
      target: typeof c.target === 'string' ? c.target : null,
      license: typeof c.license === 'string' ? c.license : null,
      fileName,
      fileSizeBytes: Math.round(sizeBytes),
      downloadUrl: rawUrl.trim(),
      sha256: normalizedSha,
    });
  }

  return {
    ok: true,
    manifest: {
      schemaVersion: typeof obj.schemaVersion === 'number' ? obj.schemaVersion : 1,
      repository: typeof obj.repository === 'string' ? obj.repository : null,
      releaseTag: typeof obj.releaseTag === 'string' ? obj.releaseTag : null,
      publishedAt: typeof obj.publishedAt === 'string' ? obj.publishedAt : null,
      sourceUrl,
      components,
    },
  };
}

/**
 * Fetches manifest.json directly from an HTTPS URL or resolves the manifest.json asset
 * from the GitHub Releases Latest API endpoint.
 */
export async function fetchGitHubReleaseManifest(
  sourceUrl: string = DEFAULT_GITHUB_MANIFEST_URL,
  fetchImpl: typeof fetch = fetch
): Promise<ManifestFetchResult> {
  const diagnostics: string[] = [];
  const urlCheck = validateManifestHttpsUrl(sourceUrl);
  if (!urlCheck.valid || !urlCheck.url) {
    diagnostics.push(`URL ditolak: ${sourceUrl} (${urlCheck.reason})`);
    return {
      ok: false,
      manifest: null,
      diagnostics,
      errorCode: 'INVALID_URL',
      errorMessage: urlCheck.reason,
    };
  }

  const targetUrl = urlCheck.url.toString();
  diagnostics.push(`GET ${targetUrl}`);

  const parseJsonText = (rawText: string, label: string): { ok: true; data: Record<string, unknown> } | { ok: false; error: string } => {
    try {
      const parsed = JSON.parse(rawText) as unknown;
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return {
          ok: false,
          error: `Isi ${label} bukan objek JSON yang valid (cuplikan: ${rawText.slice(0, 120).replace(/\s+/g, ' ')}).`,
        };
      }
      return { ok: true, data: parsed as Record<string, unknown> };
    } catch (parseErr) {
      const msg = parseErr instanceof Error ? parseErr.message : 'JSON parse error';
      const snippet = rawText.slice(0, 120).replace(/\s+/g, ' ');
      return {
        ok: false,
        error: `Gagal parsing JSON dari ${label}: ${msg} (cuplikan: "${snippet}")`,
      };
    }
  };

  try {
    const res = await fetchImpl(targetUrl, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });
    const contentType = res.headers.get('content-type') || 'unknown';
    diagnostics.push(`HTTP ${res.status} (Content-Type: ${contentType})`);

    if (res.status === 401 || res.status === 403) {
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        diagnostics,
        errorCode: 'REPO_PRIVATE',
        errorMessage: `Akses ditolak (HTTP ${res.status}). Repositori ${DEFAULT_GITHUB_MANIFEST_REPO} kemungkinan masih Private atau batas permintaan GitHub tercapai.`,
      };
    }
    if (res.status === 404) {
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        diagnostics,
        errorCode: 'NOT_FOUND',
        errorMessage: `File manifest.json belum ditemukan (HTTP 404). Pastikan rilis ${DEFAULT_GITHUB_RELEASE_TAG} sudah dipublikasikan oleh build-runtime.yml dan repositori ${DEFAULT_GITHUB_MANIFEST_REPO} bersifat Public (bukan Private).`,
      };
    }
    if (!res.ok) {
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        diagnostics,
        errorCode: 'NETWORK_ERROR',
        errorMessage: `Gagal mengambil manifest dari GitHub (HTTP ${res.status}).`,
      };
    }

    const rawText = await res.text();
    diagnostics.push(`Ukuran respons: ${rawText.length} karakter`);
    const parsedTop = parseJsonText(rawText, 'manifest.json');
    if (!parsedTop.ok) {
      diagnostics.push(`Parse error: ${parsedTop.error}`);
      return {
        ok: false,
        manifest: null,
        httpStatus: res.status,
        diagnostics,
        errorCode: 'INVALID_MANIFEST',
        errorMessage: parsedTop.error,
      };
    }
    const payload = parsedTop.data;

    // If the response is a GitHub Releases API object, locate the manifest.json asset URL.
    if (Array.isArray(payload.assets) && !Array.isArray(payload.components)) {
      const assets = payload.assets as Array<Record<string, unknown>>;
      const manifestAsset = assets.find(
        (a) =>
          typeof a.name === 'string' &&
          a.name.toLowerCase() === 'manifest.json' &&
          typeof a.browser_download_url === 'string'
      );
      if (!manifestAsset) {
        diagnostics.push(`Asset manifest.json tidak ada (ditemukan ${assets.length} asset lain).`);
        return {
          ok: false,
          manifest: null,
          httpStatus: res.status,
          diagnostics,
          errorCode: 'NOT_FOUND',
          errorMessage:
            'Rilis GitHub ditemukan, tetapi tidak menyertakan asset manifest.json.',
        };
      }
      const assetUrl = String(manifestAsset.browser_download_url);
      diagnostics.push(`Asset manifest.json ditemukan: GET ${assetUrl}`);
      const assetCheck = validateManifestHttpsUrl(assetUrl);
      if (!assetCheck.valid) {
        diagnostics.push(`Asset URL ditolak: ${assetCheck.reason}`);
        return {
          ok: false,
          manifest: null,
          httpStatus: res.status,
          diagnostics,
          errorCode: 'INVALID_URL',
          errorMessage: assetCheck.reason,
        };
      }
      const manifestRes = await fetchImpl(assetUrl, {
        method: 'GET',
        headers: { Accept: 'application/json' },
      });
      const assetContentType = manifestRes.headers.get('content-type') || 'unknown';
      diagnostics.push(`Asset HTTP ${manifestRes.status} (Content-Type: ${assetContentType})`);
      if (manifestRes.status === 401 || manifestRes.status === 403) {
        return {
          ok: false,
          manifest: null,
          httpStatus: manifestRes.status,
          diagnostics,
          errorCode: 'REPO_PRIVATE',
          errorMessage: `Akses ke asset manifest.json ditolak (HTTP ${manifestRes.status}). Pastikan repositori bersifat Public.`,
        };
      }
      if (!manifestRes.ok) {
        return {
          ok: false,
          manifest: null,
          httpStatus: manifestRes.status,
          diagnostics,
          errorCode: 'NETWORK_ERROR',
          errorMessage: `Gagal mengunduh asset manifest.json (HTTP ${manifestRes.status}).`,
        };
      }
      const assetText = await manifestRes.text();
      const parsedAsset = parseJsonText(assetText, 'asset manifest.json');
      if (!parsedAsset.ok) {
        diagnostics.push(`Parse error: ${parsedAsset.error}`);
        return {
          ok: false,
          manifest: null,
          httpStatus: manifestRes.status,
          diagnostics,
          errorCode: 'INVALID_MANIFEST',
          errorMessage: parsedAsset.error,
        };
      }
      const result = parseAndValidateReleaseManifest(parsedAsset.data, assetUrl);
      if (result.ok && result.manifest) {
        diagnostics.push(
          `Validasi OK: [${result.manifest.components.map((c) => `${c.id}@${c.version}`).join(', ')}]`
        );
      } else if (result.errorMessage) {
        diagnostics.push(`Validasi gagal: ${result.errorMessage}`);
      }
      return { ...result, httpStatus: manifestRes.status, diagnostics };
    }

    const result = parseAndValidateReleaseManifest(payload, targetUrl);
    if (result.ok && result.manifest) {
      diagnostics.push(
        `Validasi OK: [${result.manifest.components.map((c) => `${c.id}@${c.version}`).join(', ')}]`
      );
    } else if (result.errorMessage) {
      diagnostics.push(`Validasi gagal: ${result.errorMessage}`);
    }
    return { ...result, httpStatus: res.status, diagnostics };
  } catch (err) {
    const detail = err instanceof Error ? err.message : 'Kesalahan jaringan tidak diketahui';
    diagnostics.push(`Exception jaringan/fetch: ${detail}`);
    return {
      ok: false,
      manifest: null,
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
export async function downloadAndVerifyArchiveWeb(
  component: ManifestComponentEntry,
  onProgress?: (progress: ArchiveDownloadProgress) => void,
  signal?: AbortSignal,
  fetchImpl: typeof fetch = fetch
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

  try {
    const res = await fetchImpl(component.downloadUrl, { method: 'GET', signal });
    if (!res.ok) {
      return {
        ok: false,
        componentId: component.id,
        downloadedBytes: 0,
        errorCode: 'DOWNLOAD_FAILED',
        errorMessage: `DOWNLOAD_FAILED: HTTP ${res.status} saat mengunduh ${component.fileName}.`,
      };
    }

    const headerTotal = Number(res.headers.get('content-length') || 0);
    const totalBytes = headerTotal > 0 ? headerTotal : component.fileSizeBytes;
    const startedMs = Date.now();
    const chunks: Uint8Array[] = [];
    let downloadedBytes = 0;

    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          downloadedBytes += value.byteLength;
          const elapsedSec = Math.max(0.1, (Date.now() - startedMs) / 1000);
          onProgress?.({
            componentId: component.id,
            downloadedBytes,
            totalBytes: Math.max(totalBytes, downloadedBytes),
            speedBytesPerSec: downloadedBytes / elapsedSec,
            phase: 'downloading',
          });
        }
      }
    } else {
      const buf = new Uint8Array(await res.arrayBuffer());
      chunks.push(buf);
      downloadedBytes = buf.byteLength;
    }

    if (downloadedBytes <= 0) {
      return {
        ok: false,
        componentId: component.id,
        downloadedBytes: 0,
        errorCode: 'DOWNLOAD_FAILED',
        errorMessage: `DOWNLOAD_FAILED: File ${component.fileName} kosong (0 byte).`,
      };
    }

    onProgress?.({
      componentId: component.id,
      downloadedBytes,
      totalBytes: Math.max(totalBytes, downloadedBytes),
      speedBytesPerSec: 0,
      phase: 'verifying',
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
        errorCode: 'CHECKSUM_FAILED',
        errorMessage: `CHECKSUM_FAILED: SHA-256 tidak cocok untuk ${component.fileName} (harapan=${component.sha256.slice(0, 12)}..., terukur=${computedSha256.slice(0, 12)}...).`,
      };
    }

    return {
      ok: true,
      componentId: component.id,
      downloadedBytes,
      computedSha256,
    };
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      return {
        ok: false,
        componentId: component.id,
        downloadedBytes: 0,
        errorCode: 'ABORTED',
        errorMessage: `Unduhan ${component.fileName} dibatalkan.`,
      };
    }
    const detail = err instanceof Error ? err.message : 'Kesalahan jaringan';
    return {
      ok: false,
      componentId: component.id,
      downloadedBytes: 0,
      errorCode: 'DOWNLOAD_FAILED',
      errorMessage: `DOWNLOAD_FAILED: ${detail}`,
    };
  }
}
