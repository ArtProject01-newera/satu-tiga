import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  ExternalLink,
  FileArchive,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  downloadVerifiedBinaryArtifact,
  fetchLatestExportArtifacts,
  formatExportSize,
  getExportReleasesUrl,
  getExportWorkflowUrl,
  type ExportBuildStatus,
  type ExportCatalogResult,
} from '../../utils/launcherExport';
import { downloadAndroidProjectZip } from '../../utils/projectZip';
import type { WorkspaceFile } from '../../utils/appStorage';

interface ExportLauncherPanelProps {
  onRecordDownload?: (file: WorkspaceFile) => void;
}

interface ExportActionState {
  status: ExportBuildStatus;
  fileName: string | null;
  sizeBytes: number | null;
  progressPercent: number | null;
  message: string | null;
  corsFallbackUrl: string | null;
}

const INITIAL_ACTION: ExportActionState = {
  status: 'idle',
  fileName: null,
  sizeBytes: null,
  progressPercent: null,
  message: null,
  corsFallbackUrl: null,
};

export function ExportLauncherPanel({ onRecordDownload }: ExportLauncherPanelProps) {
  const [catalog, setCatalog] = useState<ExportCatalogResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [action, setAction] = useState<ExportActionState>(INITIAL_ACTION);

  const loadCatalog = useCallback(async () => {
    setChecking(true);
    const result = await fetchLatestExportArtifacts();
    setCatalog(result);
    setChecking(false);
  }, []);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const activeAsset = catalog?.apkAsset ?? null;
  const workflowUrl = getExportWorkflowUrl();
  const releasesUrl = getExportReleasesUrl();

  const recordInDownloads = (fileName: string, sizeBytes: number, summary: string) => {
    onRecordDownload?.({
      id: `export-${Date.now()}`,
      name: `${fileName}.txt`,
      folder: 'Downloads',
      type: 'text',
      sizeBytes,
      content: summary,
      createdAt: new Date().toISOString(),
    });
  };

  const handleDownloadBinary = async () => {
    if (!activeAsset) return;
    setAction({
      status: 'downloading',
      fileName: activeAsset.fileName,
      sizeBytes: activeAsset.sizeBytes,
      progressPercent: 0,
      message: `Mengunduh ${activeAsset.fileName}...`,
      corsFallbackUrl: null,
    });

    const result = await downloadVerifiedBinaryArtifact(activeAsset, (received, total) => {
      const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null;
      setAction((prev) => ({
        ...prev,
        status: 'downloading',
        sizeBytes: total > 0 ? total : received,
        progressPercent: pct,
        message: `Mengunduh ${activeAsset.fileName} (${formatExportSize(received)}${
          total > 0 ? ` / ${formatExportSize(total)}` : ''
        })...`,
      }));
    });

    if (result.ok) {
      setAction({
        status: 'downloaded',
        fileName: result.fileName,
        sizeBytes: result.sizeBytes,
        progressPercent: 100,
        message: `File APK valid berhasil disimpan (${formatExportSize(result.sizeBytes)}).`,
        corsFallbackUrl: null,
      });
      recordInDownloads(
        result.fileName,
        result.sizeBytes,
        [
          `NEXORA Android APK Download Receipt`,
          `Format   : APK (arm64-v8a)`,
          `File     : ${result.fileName}`,
          `Size     : ${formatExportSize(result.sizeBytes)} (${result.sizeBytes} bytes)`,
          `Release  : ${activeAsset.releaseTag}`,
          `SHA-256  : ${activeAsset.sha256 ?? 'Tidak disediakan release'}`,
          `Source   : ${activeAsset.downloadUrl}`,
          `Saved At : ${new Date().toISOString()}`,
        ].join('\n')
      );
    } else {
      setAction({
        status: 'error',
        fileName: activeAsset.fileName,
        sizeBytes: activeAsset.sizeBytes,
        progressPercent: null,
        message: result.error ?? 'Download gagal.',
        corsFallbackUrl: result.corsFallback ? activeAsset.downloadUrl : null,
      });
    }
  };

  const handleDownloadSourceBundle = async () => {
    setAction({
      status: 'downloading',
      fileName: 'NEXORA-Android-ARM64.zip',
      sizeBytes: null,
      progressPercent: null,
      message: 'Membuat paket source Android ARM64 (.zip)...',
      corsFallbackUrl: null,
    });

    try {
      const res = await downloadAndroidProjectZip();
      const fileName = 'NEXORA-Android-ARM64.zip';
      setAction({
        status: 'downloaded',
        fileName,
        sizeBytes: res.sizeBytes,
        progressPercent: 100,
        message: `Paket source Android (${res.fileCount} file, ${formatExportSize(res.sizeBytes)}) berhasil diunduh.`,
        corsFallbackUrl: null,
      });
      recordInDownloads(
        fileName,
        res.sizeBytes,
        `Paket source Android ARM64: ${fileName}\nJumlah file: ${res.fileCount}\nUkuran: ${formatExportSize(res.sizeBytes)}\nJalankan workflow NEXORA Export Builds (Android APK) untuk menghasilkan binary .apk valid.`
      );
    } catch (err) {
      setAction({
        status: 'error',
        fileName: null,
        sizeBytes: null,
        progressPercent: null,
        message: err instanceof Error ? err.message : 'Gagal membuat arsip ZIP.',
        corsFallbackUrl: null,
      });
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-5 space-y-4 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 nexora-scrollbar">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Export &amp; Download Android APK</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Build, validasi, dan unduh binary Android ARM64 (`.apk`) langsung dari GitHub Actions
            &amp; GitHub Releases.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAction(INITIAL_ACTION);
            void loadCatalog();
          }}
          disabled={checking}
          className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          Cek Rilis
        </button>
      </div>

      {/* Android Target Summary */}
      <div className="p-3.5 rounded-xl border border-blue-500 bg-blue-600/10 ring-1 ring-blue-500/30 flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
          <Smartphone className="w-4.5 h-4.5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-semibold">Android APK (.apk)</div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
            ARM64-v8a · minSdk 29 · Gradle 8.10.2 / NDK r27c · Ubuntu Runner
          </div>
        </div>
      </div>

      {/* Build Artifact Status Card */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {checking ? (
              <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
            ) : activeAsset ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-500" />
            )}
            <span>
              {checking
                ? 'Memeriksa GitHub Releases...'
                : activeAsset
                  ? 'Binary Android APK Siap Diunduh'
                  : 'Binary Android APK Belum Dipublikasikan di Releases'}
            </span>
          </div>
          {activeAsset?.releaseTag && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {activeAsset.releaseTag}
            </span>
          )}
        </div>

        {activeAsset ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <dt className="text-[10.5px] text-slate-500">Nama File</dt>
              <dd className="font-mono text-[11.5px] mt-0.5 break-all">{activeAsset.fileName}</dd>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <dt className="text-[10.5px] text-slate-500">Ukuran File</dt>
              <dd className="font-mono tabular-nums text-[11.5px] mt-0.5">
                {formatExportSize(activeAsset.sizeBytes)}
              </dd>
            </div>
            {activeAsset.sha256 && (
              <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800 sm:col-span-2">
                <dt className="text-[10.5px] text-slate-500 flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
                  SHA-256 Digest
                </dt>
                <dd className="font-mono text-[11px] mt-0.5 break-all text-slate-600 dark:text-slate-300">
                  {activeAsset.sha256}
                </dd>
              </div>
            )}
          </dl>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {catalog?.errorMessage
              ? catalog.errorMessage
              : 'Jalankan workflow GitHub Actions "NEXORA Export Builds (Android APK)" pada runner ubuntu-latest untuk membangun, memvalidasi, dan mengunggah artifact APK Android ARM64.'}
          </p>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          {activeAsset && (
            <>
              <button
                type="button"
                onClick={() => void handleDownloadBinary()}
                disabled={action.status === 'downloading'}
                className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {action.status === 'downloading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Download {activeAsset.fileName}
              </button>
              <a
                href={activeAsset.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Unduh Langsung (Browser / Android)
              </a>
            </>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadSourceBundle()}
            disabled={action.status === 'downloading'}
            className={`h-9 px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 ${
              activeAsset
                ? 'border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            <FileArchive className="w-3.5 h-3.5" />
            Download Project Android (.zip)
          </button>

          <a
            href={workflowUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Buka GitHub Actions
          </a>
          <a
            href={releasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            GitHub Releases
          </a>
        </div>

        {/* Download Progress & Result */}
        {action.status !== 'idle' && (
          <div
            className={`p-3 rounded-lg border text-xs space-y-1.5 ${
              action.status === 'error'
                ? 'border-rose-400/50 bg-rose-500/10 text-rose-700 dark:text-rose-200'
                : action.status === 'downloaded'
                  ? 'border-emerald-400/50 bg-emerald-500/10 text-emerald-700 dark:text-emerald-200'
                  : 'border-blue-400/40 bg-blue-500/10 text-blue-700 dark:text-blue-200'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-medium">
              <span>{action.message}</span>
              {action.sizeBytes !== null && action.sizeBytes > 0 && (
                <span className="font-mono tabular-nums">{formatExportSize(action.sizeBytes)}</span>
              )}
            </div>
            {action.progressPercent !== null && action.status === 'downloading' && (
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all"
                  style={{ width: `${action.progressPercent}%` }}
                />
              </div>
            )}
            {action.corsFallbackUrl && (
              <a
                href={action.corsFallbackUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                Simpan langsung via browser ({activeAsset?.fileName})
              </a>
            )}
          </div>
        )}
      </section>

      {/* Output Spec Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 space-y-2 text-xs">
        <h4 className="font-semibold">Spesifikasi Build Android APK</h4>
        <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc list-inside">
          <li>Runner GitHub Actions: <span className="font-mono">ubuntu-latest</span></li>
          <li>Target ABI: <span className="font-mono">arm64-v8a</span> (Android 10+ / API 29)</li>
          <li>Verifikasi otomatis: struktur APK, <span className="font-mono">PK\x03\x04</span>, ABI, SHA-256</li>
          <li>Artifact output: <span className="font-mono">NEXORA-android-apk</span> (<span className="font-mono">NEXORA-debug.apk</span>)</li>
        </ul>
      </section>
    </div>
  );
}
