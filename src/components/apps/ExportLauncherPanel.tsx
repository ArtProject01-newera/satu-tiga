import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileArchive,
  HardDrive,
  Loader2,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import {
  AUTO_APK_VARIANTS,
  createInitialAutoApkFlowSteps,
  guardApkCompatibility,
  isNativeAutoApkBridgeAvailable,
  probeDeviceForAutoApk,
  triggerNativeAutoApkInstall,
  triggerNativeLaunchNexora,
  type AutoApkDetectionResult,
  type AutoApkFlowStep,
  type AutoApkFlowStepId,
  type AutoApkFlowStepState,
} from '../../utils/autoApkDetection';
import {
  downloadAndVerifyApkAsset,
  fetchLatestExportArtifacts,
  formatExportSize,
  getExportReleasesUrl,
  getExportWorkflowUrl,
  type ExportBuildStatus,
  type ExportCatalogResult,
  type ExportReleaseAsset,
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
  computedSha256: string | null;
  sha256Status: 'VERIFIED' | 'MISMATCH' | 'DIGEST_NOT_PUBLISHED' | null;
  corsFallbackUrl: string | null;
  readyToLaunch: boolean;
}

const INITIAL_ACTION: ExportActionState = {
  status: 'idle',
  fileName: null,
  sizeBytes: null,
  progressPercent: null,
  message: null,
  computedSha256: null,
  sha256Status: null,
  corsFallbackUrl: null,
  readyToLaunch: false,
};

function updateFlowStep(
  steps: AutoApkFlowStep[],
  targetId: AutoApkFlowStepId,
  state: AutoApkFlowStepState,
  detail?: string
): AutoApkFlowStep[] {
  return steps.map((step) =>
    step.id === targetId ? { ...step, state, detail: detail ?? step.detail } : step
  );
}

export function ExportLauncherPanel({ onRecordDownload }: ExportLauncherPanelProps) {
  const [detection, setDetection] = useState<AutoApkDetectionResult>(() =>
    probeDeviceForAutoApk('debug')
  );
  const [catalog, setCatalog] = useState<ExportCatalogResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [action, setAction] = useState<ExportActionState>(INITIAL_ACTION);
  const [flowSteps, setFlowSteps] = useState<AutoApkFlowStep[]>(() =>
    createInitialAutoApkFlowSteps()
  );

  const isNativeAndroid = useMemo(() => isNativeAutoApkBridgeAvailable(), []);

  const runDetectionAndCatalog = useCallback(async () => {
    setChecking(true);
    let steps = createInitialAutoApkFlowSteps();
    steps = updateFlowStep(steps, 'detect_arch', 'active', 'Membaca ABI & bitness OS...');
    setFlowSteps(steps);

    const detected = probeDeviceForAutoApk('debug');
    setDetection(detected);

    steps = updateFlowStep(
      steps,
      'detect_arch',
      detected.decisionCase === 'UNSUPPORTED' ? 'error' : 'done',
      `${detected.cpuArchitectureLabel} · OS ${detected.androidOsBitness}`
    );
    steps = updateFlowStep(
      steps,
      'select_apk',
      detected.selectedAbi ? 'done' : 'error',
      detected.selectedApkFileName ?? 'Tidak ada APK yang kompatibel'
    );
    setFlowSteps(steps);

    const result = await fetchLatestExportArtifacts();
    setCatalog(result);
    setChecking(false);
  }, []);

  useEffect(() => {
    void runDetectionAndCatalog();
  }, [runDetectionAndCatalog]);

  // Strictly resolve ONLY the APK matching the auto-detected ABI. Never fall back to an incompatible ABI.
  const selectedAsset: ExportReleaseAsset | null = useMemo(() => {
    if (!detection.selectedAbi || !catalog?.assetsByAbi) return null;
    if (detection.selectedAbi === 'arm64-v8a') {
      return catalog.assetsByAbi.arm64;
    }
    return catalog.assetsByAbi.armv7;
  }, [catalog, detection.selectedAbi]);

  const compatibilityCheck = useMemo(() => {
    const candidateAbi = selectedAsset?.abi ?? detection.selectedAbi;
    return guardApkCompatibility(detection, candidateAbi);
  }, [detection, selectedAsset]);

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

  const handleAutoDownloadAndInstall = async () => {
    if (!selectedAsset || !detection.selectedAbi) return;

    const guard = guardApkCompatibility(detection, selectedAsset.abi ?? detection.selectedAbi);
    if (!guard.allowed) {
      setAction({
        ...INITIAL_ACTION,
        status: 'error',
        fileName: selectedAsset.fileName,
        message: guard.reason,
      });
      setFlowSteps((prev) => updateFlowStep(prev, 'download_apk', 'error', guard.reason));
      return;
    }

    // Native Android path: download, verify SHA-256, then hand off to PackageInstaller user confirmation.
    if (isNativeAndroid) {
      setAction({
        ...INITIAL_ACTION,
        status: 'downloading',
        fileName: selectedAsset.fileName,
        sizeBytes: selectedAsset.sizeBytes,
        progressPercent: null,
        message: `Menjalankan download & verifikasi SHA-256 native untuk ${selectedAsset.fileName}...`,
      });
      setFlowSteps((prev) =>
        updateFlowStep(prev, 'download_apk', 'active', 'Mengunduh melalui Android native...')
      );

      const nativeResult = triggerNativeAutoApkInstall({
        downloadUrl: selectedAsset.downloadUrl,
        fileName: selectedAsset.fileName,
        expectedAbi: detection.selectedAbi,
        expectedSha256: selectedAsset.sha256,
      });

      if (nativeResult) {
        if (nativeResult.ok) {
          setAction({
            ...INITIAL_ACTION,
            status: 'downloaded',
            fileName: selectedAsset.fileName,
            sizeBytes: selectedAsset.sizeBytes,
            progressPercent: 100,
            message:
              nativeResult.message ||
              'APK terverifikasi. Lanjutkan konfirmasi instalasi pada dialog sistem Android.',
            readyToLaunch: true,
          });
          setFlowSteps((prev) => {
            let next = updateFlowStep(prev, 'download_apk', 'done', selectedAsset.fileName);
            next = updateFlowStep(next, 'verify_sha256', 'done', 'Diverifikasi native SHA-256');
            next = updateFlowStep(
              next,
              'confirm_install',
              'active',
              'Menunggu konfirmasi Android'
            );
            return next;
          });
        } else {
          setAction({
            ...INITIAL_ACTION,
            status: 'error',
            fileName: selectedAsset.fileName,
            message: nativeResult.message || 'Gagal memulai instalasi APK native.',
          });
          setFlowSteps((prev) =>
            updateFlowStep(prev, 'confirm_install', 'error', nativeResult.message)
          );
        }
        return;
      }
    }

    // Browser / WebView fallback download with real Web Crypto SHA-256 verification.
    setAction({
      ...INITIAL_ACTION,
      status: 'downloading',
      fileName: selectedAsset.fileName,
      sizeBytes: selectedAsset.sizeBytes,
      progressPercent: 0,
      message: `Mengunduh ${selectedAsset.fileName}...`,
    });
    setFlowSteps((prev) =>
      updateFlowStep(prev, 'download_apk', 'active', selectedAsset.fileName)
    );

    const result = await downloadAndVerifyApkAsset(selectedAsset, (received, total) => {
      const pct = total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null;
      setAction((prev) => ({
        ...prev,
        status: 'downloading',
        sizeBytes: total > 0 ? total : received,
        progressPercent: pct,
        message: `Mengunduh ${selectedAsset.fileName} (${formatExportSize(received)}${
          total > 0 ? ` / ${formatExportSize(total)}` : ''
        })...`,
      }));
    });

    if (result.ok) {
      const shaDoneLabel =
        result.sha256Status === 'VERIFIED'
          ? 'Cocok dengan digest rilis'
          : 'Digest dihitung (release tanpa digest)';
      setAction({
        status: 'downloaded',
        fileName: result.fileName,
        sizeBytes: result.sizeBytes,
        progressPercent: 100,
        computedSha256: result.computedSha256,
        sha256Status: result.sha256Status,
        corsFallbackUrl: null,
        readyToLaunch: false,
        message: `APK ${detection.selectedAbi} valid tersimpan (${formatExportSize(result.sizeBytes)}). ${shaDoneLabel}.`,
      });
      setFlowSteps((prev) => {
        let next = updateFlowStep(prev, 'download_apk', 'done', formatExportSize(result.sizeBytes));
        next = updateFlowStep(next, 'verify_sha256', 'done', shaDoneLabel);
        next = updateFlowStep(
          next,
          'confirm_install',
          'pending',
          'Buka file APK di Android untuk konfirmasi instalasi'
        );
        return next;
      });
      recordInDownloads(
        result.fileName,
        result.sizeBytes,
        [
          'NEXORA Auto APK Architecture Download Receipt',
          `CPU Arch : ${detection.cpuArchitectureLabel}`,
          `OS Bits  : ${detection.androidOsBitness}`,
          `ABI      : ${detection.selectedAbi}`,
          `File     : ${result.fileName}`,
          `Size     : ${formatExportSize(result.sizeBytes)} (${result.sizeBytes} bytes)`,
          `Release  : ${selectedAsset.releaseTag}`,
          `SHA-256  : ${result.computedSha256 ?? 'N/A'}`,
          `Status   : ${result.sha256Status ?? 'N/A'}`,
          `Source   : ${selectedAsset.downloadUrl}`,
          `Saved At : ${new Date().toISOString()}`,
        ].join('\n')
      );
    } else {
      const failedVerify = result.sha256Status === 'MISMATCH';
      setAction({
        status: 'error',
        fileName: selectedAsset.fileName,
        sizeBytes: result.sizeBytes || selectedAsset.sizeBytes,
        progressPercent: null,
        computedSha256: result.computedSha256,
        sha256Status: result.sha256Status,
        corsFallbackUrl: result.corsFallback ? selectedAsset.downloadUrl : null,
        readyToLaunch: false,
        message: result.error ?? 'Download atau verifikasi gagal.',
      });
      setFlowSteps((prev) => {
        if (failedVerify) {
          let next = updateFlowStep(prev, 'download_apk', 'done', formatExportSize(result.sizeBytes));
          next = updateFlowStep(next, 'verify_sha256', 'error', 'SHA-256 tidak cocok!');
          return next;
        }
        return updateFlowStep(prev, 'download_apk', 'error', result.error ?? 'Gagal download');
      });
    }
  };

  const handleLaunchNexora = () => {
    const launched = triggerNativeLaunchNexora();
    if (launched) {
      setFlowSteps((prev) => {
        let next = updateFlowStep(prev, 'confirm_install', 'done', 'Selesai');
        next = updateFlowStep(next, 'launch_nexora', 'done', 'NEXORA dijalankan');
        return next;
      });
      setAction((prev) => ({
        ...prev,
        message: 'Membuka aplikasi NEXORA...',
      }));
    } else {
      setAction((prev) => ({
        ...prev,
        message:
          'Peluncuran otomatis hanya tersedia di dalam perangkat Android setelah instalasi dikonfirmasi.',
      }));
    }
  };

  const handleDownloadSourceBundle = async () => {
    setAction({
      ...INITIAL_ACTION,
      status: 'downloading',
      fileName: 'NEXORA-Android-DualABI.zip',
      message: 'Membuat paket source Android Dual-ABI (.zip)...',
    });

    try {
      const res = await downloadAndroidProjectZip();
      const fileName = 'NEXORA-Android-DualABI.zip';
      setAction({
        ...INITIAL_ACTION,
        status: 'downloaded',
        fileName,
        sizeBytes: res.sizeBytes,
        progressPercent: 100,
        message: `Paket source Android (${res.fileCount} file, ${formatExportSize(res.sizeBytes)}) berhasil diunduh.`,
      });
      recordInDownloads(
        fileName,
        res.sizeBytes,
        `Paket source Android Dual-ABI (arm64-v8a & armeabi-v7a): ${fileName}\nJumlah file: ${res.fileCount}\nUkuran: ${formatExportSize(res.sizeBytes)}`
      );
    } catch (err) {
      setAction({
        ...INITIAL_ACTION,
        status: 'error',
        message: err instanceof Error ? err.message : 'Gagal membuat arsip ZIP.',
      });
    }
  };

  const statusTone =
    detection.compatibilityStatus === 'COMPATIBLE_ARM64' ||
    detection.compatibilityStatus === 'COMPATIBLE_ARMV7'
      ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
      : detection.compatibilityStatus === 'COMPATIBLE_ARMV7_FALLBACK_32BIT_OS'
        ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-200'
        : detection.compatibilityStatus === 'PREVIEW_UNVERIFIED'
          ? 'border-sky-500/40 bg-sky-500/10 text-sky-700 dark:text-sky-200'
          : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-200';

  const otherVariant =
    detection.selectedAbi === 'arm64-v8a'
      ? AUTO_APK_VARIANTS['armeabi-v7a']
      : AUTO_APK_VARIANTS['arm64-v8a'];

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-5 space-y-4 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 nexora-scrollbar">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Device Architecture Detection</h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            NEXORA otomatis mendeteksi CPU dan bitness OS Android untuk memilih APK yang tepat
            tanpa pemilihan manual.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAction(INITIAL_ACTION);
            void runDetectionAndCatalog();
          }}
          disabled={checking}
          className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} />
          Deteksi Ulang
        </button>
      </div>

      {/* Primary 5 Required Detection Fields */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Cpu className="w-3.5 h-3.5 text-sky-500" />
            CPU Architecture
          </div>
          <div className="font-mono text-xs font-semibold mt-1 break-words">
            {detection.cpuArchitectureLabel}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <Smartphone className="w-3.5 h-3.5 text-indigo-500" />
            Android OS Bitness
          </div>
          <div className="font-mono text-xs font-semibold mt-1">
            {detection.androidOsBitness}
            {detection.androidApiLevel > 0 ? ` · API ${detection.androidApiLevel}` : ''}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" />
            Selected APK
          </div>
          <div className="font-mono text-xs font-semibold mt-1 break-all">
            {selectedAsset?.fileName ?? detection.selectedApkFileName ?? 'Diblokir (Tidak cocok)'}
          </div>
        </div>

        <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            <HardDrive className="w-3.5 h-3.5 text-violet-500" />
            Download Size
          </div>
          <div className="font-mono tabular-nums text-xs font-semibold mt-1">
            {selectedAsset ? formatExportSize(selectedAsset.sizeBytes) : checking ? 'Memeriksa...' : 'Menunggu rilis'}
          </div>
        </div>

        <div className={`p-3 rounded-xl border sm:col-span-2 ${statusTone}`}>
          <div className="text-[11px] opacity-85">Compatibility Status</div>
          <div className="text-xs font-semibold mt-1 flex items-center gap-1.5">
            {detection.decisionCase === 'UNSUPPORTED' ? (
              <ShieldAlert className="w-4 h-4 shrink-0" />
            ) : detection.compatibilityStatus === 'COMPATIBLE_ARMV7_FALLBACK_32BIT_OS' ||
              detection.compatibilityStatus === 'PREVIEW_UNVERIFIED' ? (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            )}
            <span>{detection.compatibilityLabel}</span>
          </div>
          <p className="text-[11px] mt-1 opacity-90 leading-relaxed">{detection.reason}</p>
        </div>
      </section>

      {/* Android ABI Detection Signals */}
      <section className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/40 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold">Parameter Deteksi Android</h4>
          <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
            Sumber: {detection.source === 'android_native_bridge' ? 'Android Native API' : 'Browser Preview Hint'}
          </span>
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
          <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <dt className="text-slate-500">Build.SUPPORTED_ABIS</dt>
            <dd className="font-mono mt-0.5 break-words">
              {detection.supportedAbis.length > 0 ? detection.supportedAbis.join(', ') : 'Tidak tersedia di browser'}
            </dd>
          </div>
          <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <dt className="text-slate-500">Build.SUPPORTED_64_BIT_ABIS</dt>
            <dd className="font-mono mt-0.5 break-words">
              {detection.supported64BitAbis.length > 0 ? detection.supported64BitAbis.join(', ') : 'Kosong / 32-bit'}
            </dd>
          </div>
          <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <dt className="text-slate-500">Build.SUPPORTED_32_BIT_ABIS</dt>
            <dd className="font-mono mt-0.5 break-words">
              {detection.supported32BitAbis.length > 0 ? detection.supported32BitAbis.join(', ') : 'Tidak ada'}
            </dd>
          </div>
          <div className="p-2 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
            <dt className="text-slate-500">Process.is64Bit()</dt>
            <dd className="font-mono mt-0.5">
              {detection.processIs64Bit === null
                ? 'Perlu Android APK'
                : detection.processIs64Bit
                  ? 'true (64-bit)'
                  : 'false (32-bit)'}
            </dd>
          </div>
        </dl>

        {detection.warnings.length > 0 && (
          <div className="space-y-1 pt-1">
            {detection.warnings.map((w) => (
              <p key={w} className="text-[11px] text-amber-700 dark:text-amber-300 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{w}</span>
              </p>
            ))}
          </div>
        )}
      </section>

      {/* Download & Install Action Card */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            {checking ? (
              <Loader2 className="w-4 h-4 text-blue-500 animate-spin" />
            ) : selectedAsset && compatibilityCheck.allowed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            ) : (
              <AlertCircle className="w-4 h-4 text-amber-500" />
            )}
            <span>
              {checking
                ? 'Memeriksa rilis GitHub untuk APK yang cocok...'
                : selectedAsset && compatibilityCheck.allowed
                  ? `APK Cocok Siap Diunduh (${selectedAsset.abi})`
                  : !detection.selectedAbi
                    ? 'Perangkat Tidak Kompatibel'
                    : `Asset ${detection.selectedApkFileName} Belum Dipublikasikan di Releases`}
            </span>
          </div>
          {selectedAsset?.releaseTag && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {selectedAsset.releaseTag}
            </span>
          )}
        </div>

        {selectedAsset ? (
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <dt className="text-[10.5px] text-slate-500">APK Terpilih (Otomatis)</dt>
              <dd className="font-mono text-[11.5px] mt-0.5 break-all">{selectedAsset.fileName}</dd>
            </div>
            <div className="p-2.5 rounded-lg bg-white dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800">
              <dt className="text-[10.5px] text-slate-500">SHA-256 Digest Resmi</dt>
              <dd className="font-mono text-[11px] mt-0.5 break-all text-slate-600 dark:text-slate-300">
                {selectedAsset.sha256 ?? 'Belum disediakan pada release'}
              </dd>
            </div>
          </dl>
        ) : (
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            {catalog?.errorMessage
              ? catalog.errorMessage
              : `Jalankan workflow GitHub Actions "NEXORA Android Build" untuk menerbitkan ${detection.selectedApkFileName ?? 'NEXORA-ARM64-debug.apk & NEXORA-ARMv7-32bit-debug.apk'}.`}
          </p>
        )}

        {detection.selectedAbi && (
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Varian <span className="font-mono">{otherVariant.debugFileName}</span> dikunci otomatis
            agar sistem tidak memasang APK yang tidak cocok.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {selectedAsset && compatibilityCheck.allowed && (
            <>
              <button
                type="button"
                onClick={() => void handleAutoDownloadAndInstall()}
                disabled={action.status === 'downloading'}
                className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
              >
                {action.status === 'downloading' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Download &amp; Verifikasi {selectedAsset.fileName}
              </button>
              <a
                href={selectedAsset.downloadUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Unduh Langsung
              </a>
            </>
          )}

          {action.readyToLaunch && (
            <button
              type="button"
              onClick={handleLaunchNexora}
              className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Play className="w-3.5 h-3.5" />
              Jalankan NEXORA
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleDownloadSourceBundle()}
            disabled={action.status === 'downloading'}
            className="h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <FileArchive className="w-3.5 h-3.5" />
            Project Android (.zip)
          </button>

          <a
            href={workflowUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            GitHub Actions
          </a>
          <a
            href={releasesUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium inline-flex items-center gap-1.5"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Releases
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
            {action.computedSha256 && (
              <div className="font-mono text-[10.5px] break-all opacity-90">
                SHA-256 terhitung: {action.computedSha256}
              </div>
            )}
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
                Simpan langsung via browser ({selectedAsset?.fileName})
              </a>
            )}
          </div>
        )}
      </section>

      {/* 7-Step Auto APK Installation Flow */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 space-y-2.5 text-xs">
        <h4 className="font-semibold">Alur Instalasi Otomatis (7 Langkah)</h4>
        <ol className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          {flowSteps.map((step) => (
            <li
              key={step.id}
              className="flex items-start gap-2 p-2 rounded-lg border border-slate-200/70 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40"
            >
              <span
                className={`mt-0.5 w-4 h-4 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0 ${
                  step.state === 'done'
                    ? 'bg-emerald-600 text-white'
                    : step.state === 'active'
                      ? 'bg-blue-600 text-white'
                      : step.state === 'error'
                        ? 'bg-rose-600 text-white'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {step.order}
              </span>
              <div className="min-w-0">
                <div className="font-medium leading-tight">{step.label}</div>
                {step.detail && (
                  <div className="text-[10.5px] text-slate-500 dark:text-slate-400 break-words mt-0.5">
                    {step.detail}
                  </div>
                )}
              </div>
            </li>
          ))}
        </ol>
      </section>

      {/* Build Policy Verification Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/30 space-y-2 text-xs">
        <h4 className="font-semibold">Kebijakan Build Dual-ABI &amp; Keamanan</h4>
        <ul className="space-y-1 text-slate-600 dark:text-slate-300 list-disc list-inside">
          <li>
            Dua varian APK terpisah (<span className="font-mono">NEXORA-ARM64-debug.apk</span> &amp;{' '}
            <span className="font-mono">NEXORA-ARMv7-32bit-debug.apk</span>), tanpa universal merge (
            <span className="font-mono">isUniversalApk = false</span>).
          </li>
          <li>
            <span className="font-mono">applicationId</span> identik:{' '}
            <span className="font-mono">com.nexora.desktop.debug</span> (debug) /{' '}
            <span className="font-mono">com.nexora.desktop</span> (release).
          </li>
          <li>
            Signing key identik untuk kedua varian dalam satu channel, dan setiap APK hanya memuat
            native library sesuai ABI (<span className="font-mono">lib/arm64-v8a/</span> atau{' '}
            <span className="font-mono">lib/armeabi-v7a/</span>).
          </li>
          <li>
            Instalasi selalu melalui konfirmasi resmi Android <span className="font-mono">PackageInstaller</span>{' '}
            setelah lolos verifikasi SHA-256 dan pemeriksaan ABI.
          </li>
        </ul>
      </section>
    </div>
  );
}
