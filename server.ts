import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import JSZip from 'jszip';

const PORT = Number(process.env.PORT || 3000);
const DEFAULT_REPO = 'ArtProject01-newera/satu-tiga';
const DEFAULT_WORKFLOW_FILE = 'nexora-debug-ota.yml';
const DEFAULT_WORKFLOW_NAME = 'NEXORA Debug OTA Build';

const ALLOWED_REDIRECT_HOSTS = new Set<string>([
  'api.github.com',
  'github.com',
  'objects.githubusercontent.com',
  'pipelines.actions.githubusercontent.com',
  'productionresultssa0.blob.core.windows.net',
]);

const ALLOWED_ARTIFACT_NAMES = new Set<string>([
  'NEXORA-debug-arm64',
  'NEXORA-debug-armv7',
  'NEXORA-debug-metadata',
]);

function getConfiguredRepo(): string {
  const raw = (process.env.NEXORA_OTA_REPO || DEFAULT_REPO).trim();
  return /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(raw) ? raw : DEFAULT_REPO;
}

function getConfiguredWorkflowFile(): string {
  const raw = (process.env.NEXORA_OTA_WORKFLOW_FILE || DEFAULT_WORKFLOW_FILE).trim();
  return /^[A-Za-z0-9_.-]+\.ya?ml$/i.test(raw) ? raw : DEFAULT_WORKFLOW_FILE;
}

function getGithubHeaders(accept = 'application/vnd.github+json'): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: accept,
    'User-Agent': 'NEXORA-Debug-OTA-Proxy/1.0',
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const token = process.env.GITHUB_TOKEN?.trim();
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

function isAllowedGithubHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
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
    if (ALLOWED_REDIRECT_HOSTS.has(host)) return true;
    // GitHub Actions signed artifact storage subdomains on Azure Blob / GitHub
    if (
      host.endsWith('.blob.core.windows.net') &&
      host.startsWith('productionresultssa')
    ) {
      return true;
    }
    if (host.endsWith('.actions.githubusercontent.com')) return true;
    if (host.endsWith('.githubusercontent.com')) return true;
    return false;
  } catch {
    return false;
  }
}

async function fetchGithubWithSafeRedirects(
  url: string,
  accept: string,
  maxRedirects = 4
): Promise<globalThis.Response> {
  let current = url;
  for (let i = 0; i <= maxRedirects; i += 1) {
    if (!isAllowedGithubHost(current)) {
      throw new Error('Blocked disallowed redirect host.');
    }
    const headers =
      i === 0
        ? getGithubHeaders(accept)
        : { 'User-Agent': 'NEXORA-Debug-OTA-Proxy/1.0' };
    const res = await fetch(current, {
      method: 'GET',
      headers,
      redirect: 'manual',
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location') || '';
      if (!location) {
        throw new Error('Invalid or blocked redirect target.');
      }
      const nextUrl = new URL(location, current).toString();
      if (!isAllowedGithubHost(nextUrl)) {
        throw new Error('Invalid or blocked redirect target.');
      }
      current = nextUrl;
      continue;
    }
    return res;
  }
  throw new Error('Too many redirects while contacting GitHub Actions API.');
}

interface GithubWorkflowRun {
  id: number;
  name?: string;
  run_number: number;
  head_sha: string;
  head_branch?: string;
  status: string;
  conclusion: string | null;
  html_url?: string;
  created_at?: string;
  updated_at?: string;
}

interface GithubArtifact {
  id: number;
  name: string;
  size_in_bytes: number;
  expired: boolean;
  created_at?: string;
  expires_at?: string;
  archive_download_url?: string;
}

async function findLatestSuccessfulDebugRun(repo: string, workflowFile: string): Promise<GithubWorkflowRun | null> {
  const wfUrl = `https://api.github.com/repos/${repo}/actions/workflows/${encodeURIComponent(workflowFile)}/runs?status=completed&per_page=15`;
  let res = await fetchGithubWithSafeRedirects(wfUrl, 'application/vnd.github+json');

  // If workflow file isn't registered yet, fall back to listing recent repo runs matching workflow name
  if (res.status === 404) {
    const fallbackUrl = `https://api.github.com/repos/${repo}/actions/runs?status=completed&per_page=25`;
    res = await fetchGithubWithSafeRedirects(fallbackUrl, 'application/vnd.github+json');
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = new Error(`GitHub Actions API HTTP ${res.status}`) as Error & { status?: number };
      err.status = res.status;
      throw err;
    }
    const payload = (await res.json()) as { workflow_runs?: GithubWorkflowRun[] };
    const runs = Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [];
    return (
      runs.find(
        (r) =>
          r.conclusion === 'success' &&
          (r.name || '').toLowerCase().includes(DEFAULT_WORKFLOW_NAME.toLowerCase())
      ) ?? null
    );
  }

  if (!res.ok) {
    const err = new Error(`GitHub Actions API HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const payload = (await res.json()) as { workflow_runs?: GithubWorkflowRun[] };
  const runs = Array.isArray(payload.workflow_runs) ? payload.workflow_runs : [];
  return runs.find((r) => r.conclusion === 'success') ?? null;
}

async function listRunArtifacts(repo: string, runId: number): Promise<GithubArtifact[]> {
  const url = `https://api.github.com/repos/${repo}/actions/runs/${runId}/artifacts?per_page=30`;
  const res = await fetchGithubWithSafeRedirects(url, 'application/vnd.github+json');
  if (!res.ok) {
    const err = new Error(`GitHub Artifacts API HTTP ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  const payload = (await res.json()) as { artifacts?: GithubArtifact[] };
  return Array.isArray(payload.artifacts) ? payload.artifacts : [];
}

async function extractMetadataFromArtifactZip(
  repo: string,
  artifactId: number
): Promise<{ versionJson: Record<string, unknown> | null; buildInfoJson: Record<string, unknown> | null }> {
  const zipUrl = `https://api.github.com/repos/${repo}/actions/artifacts/${artifactId}/zip`;
  const res = await fetchGithubWithSafeRedirects(zipUrl, 'application/vnd.github+json');
  if (!res.ok) {
    return { versionJson: null, buildInfoJson: null };
  }
  const buf = await res.arrayBuffer();
  const zip = await JSZip.loadAsync(buf);
  let versionJson: Record<string, unknown> | null = null;
  let buildInfoJson: Record<string, unknown> | null = null;

  const versionFile = zip.file(/(^|\/)version\.json$/i)[0];
  if (versionFile) {
    try {
      const parsed = JSON.parse(await versionFile.async('string')) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        versionJson = parsed as Record<string, unknown>;
      }
    } catch {
      versionJson = null;
    }
  }

  const buildInfoFile = zip.file(/(^|\/)build-info\.json$/i)[0];
  if (buildInfoFile) {
    try {
      const parsed = JSON.parse(await buildInfoFile.async('string')) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        buildInfoJson = parsed as Record<string, unknown>;
      }
    } catch {
      buildInfoJson = null;
    }
  }
  return { versionJson, buildInfoJson };
}

async function createApp() {
  const app = express();
  app.disable('x-powered-by');

  app.get('/api/ota/status', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      repository: getConfiguredRepo(),
      workflowFile: getConfiguredWorkflowFile(),
      workflowName: DEFAULT_WORKFLOW_NAME,
      hasGithubToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
      source: 'github_actions_artifacts',
      usesReleases: false,
    });
  });

  app.get('/api/ota/latest-debug', async (req: Request, res: Response) => {
    const repo = getConfiguredRepo();
    const workflowFile = getConfiguredWorkflowFile();
    const rawAbi = typeof req.query.abi === 'string' ? req.query.abi.trim().toLowerCase() : 'arm64-v8a';
    const targetAbi = rawAbi.includes('v7') || rawAbi === 'armeabi' ? 'armeabi-v7a' : 'arm64-v8a';
    const hasToken = Boolean(process.env.GITHUB_TOKEN?.trim());

    try {
      const run = await findLatestSuccessfulDebugRun(repo, workflowFile);
      if (!run) {
        res.status(404).json({
          available: false,
          errorCode: 'NOT_FOUND',
          message: 'Debug Build belum tersedia',
          repository: repo,
          workflowName: DEFAULT_WORKFLOW_NAME,
          hasGithubToken: hasToken,
        });
        return;
      }

      const allArtifacts = await listRunArtifacts(repo, run.id);
      const validArtifacts = allArtifacts.filter(
        (a) => !a.expired && ALLOWED_ARTIFACT_NAMES.has(a.name)
      );
      const expiredArtifacts = allArtifacts.filter(
        (a) => a.expired && ALLOWED_ARTIFACT_NAMES.has(a.name)
      );

      if (validArtifacts.length === 0) {
        res.status(404).json({
          available: false,
          errorCode: expiredArtifacts.length > 0 ? 'ARTIFACT_EXPIRED' : 'NOT_FOUND',
          message:
            expiredArtifacts.length > 0
              ? 'Artifact Debug Build sudah kedaluwarsa. Jalankan ulang workflow NEXORA Debug OTA Build.'
              : 'Debug Build belum tersedia',
          repository: repo,
          runId: run.id,
          buildNumber: run.run_number,
          hasGithubToken: hasToken,
        });
        return;
      }

      const arm64Art = validArtifacts.find((a) => a.name === 'NEXORA-debug-arm64');
      const arm32Art = validArtifacts.find((a) => a.name === 'NEXORA-debug-armv7');
      const metaArt = validArtifacts.find((a) => a.name === 'NEXORA-debug-metadata');
      const selectedArt = targetAbi === 'armeabi-v7a' ? arm32Art : arm64Art;

      let versionJson: Record<string, unknown> | null = null;
      let buildInfoJson: Record<string, unknown> | null = null;
      if (metaArt && hasToken) {
        try {
          const extracted = await extractMetadataFromArtifactZip(repo, metaArt.id);
          versionJson = extracted.versionJson;
          buildInfoJson = extracted.buildInfoJson;
        } catch {
          // Keep honest partial metadata if extraction fails
        }
      }

      const expiresAt = selectedArt?.expires_at || metaArt?.expires_at || undefined;
      const versionName =
        versionJson && typeof versionJson.versionName === 'string' && versionJson.versionName.trim()
          ? versionJson.versionName.trim()
          : '';
      const versionCode =
        versionJson && typeof versionJson.versionCode === 'number' && Number.isFinite(versionJson.versionCode)
          ? Math.floor(versionJson.versionCode)
          : 0;
      const buildNumber =
        versionJson && typeof versionJson.buildNumber === 'number' && Number.isFinite(versionJson.buildNumber)
          ? Math.floor(versionJson.buildNumber)
          : run.run_number;
      const buildDate =
        versionJson && typeof versionJson.buildDate === 'string'
          ? versionJson.buildDate
          : run.updated_at || run.created_at || new Date().toISOString();
      const commitSHA =
        versionJson && typeof versionJson.commitSHA === 'string'
          ? versionJson.commitSHA
          : run.head_sha;

      const rawPerAbi =
        versionJson && versionJson.artifacts && typeof versionJson.artifacts === 'object'
          ? (versionJson.artifacts as Record<string, Record<string, unknown>>)
          : {};
      const perAbiEntry = rawPerAbi[targetAbi];

      res.json({
        available: Boolean(selectedArt),
        repository: repo,
        workflowName: DEFAULT_WORKFLOW_NAME,
        hasGithubToken: hasToken,
        downloadAuthRequired: !hasToken,
        requiresProxyToken: !hasToken,
        runId: run.id,
        runUrl: run.html_url || undefined,
        selectedAbi: targetAbi,
        versionName: versionName || undefined,
        versionCode: versionCode > 0 ? versionCode : undefined,
        buildNumber,
        commitSHA,
        buildDate,
        expiresAt,
        supportedABIs: Array.isArray(versionJson?.supportedABIs)
          ? versionJson.supportedABIs
          : [arm64Art ? 'arm64-v8a' : null, arm32Art ? 'armeabi-v7a' : null].filter(Boolean),
        artifactName: selectedArt?.name || (targetAbi === 'armeabi-v7a' ? 'NEXORA-debug-armv7' : 'NEXORA-debug-arm64'),
        artifactId: selectedArt?.id,
        fileName:
          (typeof perAbiEntry?.fileName === 'string' && perAbiEntry.fileName) ||
          (targetAbi === 'armeabi-v7a' ? 'NEXORA-debug-armv7.apk' : 'NEXORA-debug-arm64.apk'),
        sizeBytes:
          (typeof perAbiEntry?.sizeBytes === 'number' && perAbiEntry.sizeBytes > 0
            ? perAbiEntry.sizeBytes
            : selectedArt?.size_in_bytes) || 0,
        sha256: typeof perAbiEntry?.sha256 === 'string' ? perAbiEntry.sha256 : '',
        signatureSha256:
          typeof versionJson?.signatureSha256 === 'string'
            ? versionJson.signatureSha256
            : typeof buildInfoJson?.signingCertSha256 === 'string'
              ? buildInfoJson.signingCertSha256
              : '',
        applicationId:
          typeof buildInfoJson?.applicationId === 'string'
            ? buildInfoJson.applicationId
            : 'com.nexora.desktop.debug',
        changelog: Array.isArray(versionJson?.changelog)
          ? versionJson.changelog
          : ['Debug build terbaru dari GitHub Actions Artifacts.'],
        artifacts: {
          'arm64-v8a': arm64Art
            ? {
                artifactId: arm64Art.id,
                artifactName: arm64Art.name,
                fileName: 'NEXORA-debug-arm64.apk',
                downloadUrl: `/api/ota/download/${arm64Art.id}`,
                sizeBytes:
                  (typeof rawPerAbi['arm64-v8a']?.sizeBytes === 'number' &&
                  rawPerAbi['arm64-v8a'].sizeBytes > 0
                    ? rawPerAbi['arm64-v8a'].sizeBytes
                    : arm64Art.size_in_bytes) || 0,
                sha256:
                  typeof rawPerAbi['arm64-v8a']?.sha256 === 'string'
                    ? rawPerAbi['arm64-v8a'].sha256
                    : '',
                expiresAt: arm64Art.expires_at,
              }
            : undefined,
          'armeabi-v7a': arm32Art
            ? {
                artifactId: arm32Art.id,
                artifactName: arm32Art.name,
                fileName: 'NEXORA-debug-armv7.apk',
                downloadUrl: `/api/ota/download/${arm32Art.id}`,
                sizeBytes:
                  (typeof rawPerAbi['armeabi-v7a']?.sizeBytes === 'number' &&
                  rawPerAbi['armeabi-v7a'].sizeBytes > 0
                    ? rawPerAbi['armeabi-v7a'].sizeBytes
                    : arm32Art.size_in_bytes) || 0,
                sha256:
                  typeof rawPerAbi['armeabi-v7a']?.sha256 === 'string'
                    ? rawPerAbi['armeabi-v7a'].sha256
                    : '',
                expiresAt: arm32Art.expires_at,
              }
            : undefined,
        },
        downloadUrl: selectedArt ? `/api/ota/download/${selectedArt.id}` : '',
        versionJson,
        buildInfoJson,
        message: selectedArt
          ? !hasToken
            ? 'Artifact Debug Build ditemukan. Konfigurasikan GITHUB_TOKEN di server proxy untuk membaca version.json dan mengunduh APK.'
            : undefined
          : `Debug Build belum tersedia untuk ABI ${targetAbi}.`,
      });
    } catch (err) {
      const status = (err as { status?: number }).status;
      if (status === 401) {
        res.status(401).json({
          available: false,
          errorCode: 'AUTH_REQUIRED',
          message: 'Autentikasi GitHub Actions gagal. Periksa GITHUB_TOKEN pada server proxy.',
        });
        return;
      }
      if (status === 403 || status === 429) {
        res.status(status).json({
          available: false,
          errorCode: 'RATE_LIMITED',
          message: `Batas permintaan GitHub Actions API tercapai (HTTP ${status}).`,
        });
        return;
      }
      res.status(502).json({
        available: false,
        errorCode: 'NETWORK_ERROR',
        message: err instanceof Error ? err.message : 'Gagal menghubungi GitHub Actions API.',
      });
    }
  });

  app.get('/api/ota/download/:artifactId', async (req: Request, res: Response) => {
    const rawId = String(req.params.artifactId || '').trim();
    if (!/^\d{1,20}$/.test(rawId)) {
      res.status(400).json({ errorCode: 'INVALID_ARTIFACT_ID', message: 'ID artifact tidak valid.' });
      return;
    }

    if (!process.env.GITHUB_TOKEN?.trim()) {
      res.status(401).json({
        errorCode: 'AUTH_REQUIRED',
        message: 'Server proxy belum dikonfigurasi dengan GITHUB_TOKEN untuk mengunduh GitHub Actions Artifacts.',
      });
      return;
    }

    const repo = getConfiguredRepo();
    try {
      const metaUrl = `https://api.github.com/repos/${repo}/actions/artifacts/${rawId}`;
      const metaRes = await fetchGithubWithSafeRedirects(metaUrl, 'application/vnd.github+json');
      if (metaRes.status === 404) {
        res.status(404).json({ errorCode: 'NOT_FOUND', message: 'Debug Build belum tersedia' });
        return;
      }
      if (!metaRes.ok) {
        res.status(metaRes.status).json({
          errorCode: 'DOWNLOAD_FAILED',
          message: `Gagal membaca metadata artifact (HTTP ${metaRes.status}).`,
        });
        return;
      }

      const artifact = (await metaRes.json()) as GithubArtifact;
      if (artifact.expired) {
        res.status(410).json({
          errorCode: 'ARTIFACT_EXPIRED',
          message: 'Artifact Debug Build sudah kedaluwarsa. Jalankan ulang workflow NEXORA Debug OTA Build.',
        });
        return;
      }
      if (!ALLOWED_ARTIFACT_NAMES.has(artifact.name) || artifact.name === 'NEXORA-debug-metadata') {
        res.status(403).json({
          errorCode: 'BLOCKED_ARTIFACT',
          message: 'Artifact yang diminta bukan APK Debug NEXORA yang diizinkan.',
        });
        return;
      }

      const zipUrl = `https://api.github.com/repos/${repo}/actions/artifacts/${rawId}/zip`;
      const zipRes = await fetchGithubWithSafeRedirects(zipUrl, 'application/vnd.github+json');
      if (!zipRes.ok) {
        res.status(zipRes.status).json({
          errorCode: 'DOWNLOAD_FAILED',
          message: `Gagal mengunduh artifact dari GitHub Actions (HTTP ${zipRes.status}).`,
        });
        return;
      }

      const zipBuf = await zipRes.arrayBuffer();
      const zip = await JSZip.loadAsync(zipBuf);
      const apkEntry = zip.file(/\.apk$/i)[0];
      if (!apkEntry) {
        res.status(422).json({
          errorCode: 'INVALID_APK',
          message: 'Arsip artifact tidak berisi file APK debug yang valid.',
        });
        return;
      }

      const apkBuffer = await apkEntry.async('nodebuffer');
      const safeName = path.basename(apkEntry.name).replace(/[^A-Za-z0-9._-]/g, '_');
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('Content-Length', String(apkBuffer.byteLength));
      res.setHeader('Cache-Control', 'no-store');
      res.send(apkBuffer);
    } catch (err) {
      res.status(502).json({
        errorCode: 'DOWNLOAD_FAILED',
        message: err instanceof Error ? err.message : 'Gagal mengambil artifact APK.',
      });
    }
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.use((_req: Request, res: Response) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEXORA server running on http://0.0.0.0:${PORT}`);
  });
}

createApp().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
