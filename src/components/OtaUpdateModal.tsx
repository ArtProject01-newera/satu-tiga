import {
  AlertTriangle,
  CheckCircle2,
  Download,
  ExternalLink,
  Pause,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  formatBytes,
  formatReleaseDate,
  formatSpeed,
  type OtaAppInfo,
  type OtaChannel,
  type OtaEventPayload,
  type OtaPhase,
  type OtaUpdateMetadata,
  type OtaVersionRelation,
} from '../utils/otaUpdateEngine';

export interface OtaModalProps {
  isOpen: boolean;
  language: 'id' | 'en';
  appInfo: OtaAppInfo;
  channel: OtaChannel;
  phase: OtaPhase;
  versionRelation?: OtaVersionRelation;
  update: OtaUpdateMetadata | null;
  progress: {
    downloadedBytes: number;
    totalBytes: number;
    percent: number;
    speedBytesPerSec: number;
  };
  statusMessage: string;
  recoveryHint?: string;
  errorCode?: string;
  onUpdateNow: () => void;
  onPause: () => void;
  onResume: () => void;
  onCancelDownload: () => void;
  onRetry: () => void;
  onLater: () => void;
  onCheckAgain: () => void;
  onOpenUnknownAppsSettings: () => void;
  onClose: () => void;
}

export function getInstallStatusLabel(
  phase: OtaPhase,
  isId: boolean,
  event?: Pick<OtaEventPayload, 'errorCode'>
): string {
  switch (phase) {
    case 'checking':
      return isId
        ? 'Memeriksa Debug Build di GitHub Actions Artifacts...'
        : 'Checking GitHub Actions Artifacts for Debug Builds...';
    case 'up_to_date':
      return isId ? 'Sudah Debug Build terbaru' : 'Latest Debug Build installed';
    case 'update_available':
      return isId ? 'Debug Build siap diunduh' : 'Debug Build ready to download';
    case 'downloading':
      return isId ? 'Mengunduh APK debug...' : 'Downloading debug APK...';
    case 'paused':
      return isId ? 'Unduhan dijeda' : 'Download paused';
    case 'cancelled':
      return isId ? 'Unduhan dibatalkan' : 'Download cancelled';
    case 'downloaded':
      return isId ? 'Unduhan selesai' : 'Download complete';
    case 'verifying':
      return isId
        ? 'Memverifikasi ukuran, SHA-256, applicationId & signing certificate...'
        : 'Verifying size, SHA-256, applicationId & signing certificate...';
    case 'verified':
      return isId ? 'Verifikasi keamanan lolos' : 'Security verification passed';
    case 'permission_required':
      return isId
        ? 'Perlu izin Install Unknown Apps'
        : 'Install Unknown Apps permission required';
    case 'awaiting_confirmation':
      return isId
        ? 'Menunggu konfirmasi Android PackageInstaller'
        : 'Awaiting Android PackageInstaller confirmation';
    case 'installing':
      return isId ? 'Memasang Debug APK...' : 'Installing Debug APK...';
    case 'installed':
      return isId
        ? 'Debug Update berhasil dipasang (data pengguna aman)'
        : 'Debug Update installed (user data preserved)';
    case 'install_cancelled':
      return isId ? 'Instalasi dibatalkan oleh pengguna' : 'Installation cancelled by user';
    case 'install_failed':
      return isId ? 'Pemasangan gagal' : 'Installation failed';
    case 'error':
      if (event?.errorCode === 'NOT_FOUND') {
        return 'Debug Build belum tersedia';
      }
      if (event?.errorCode === 'ARTIFACT_EXPIRED') {
        return isId ? 'Artifact sudah kedaluwarsa' : 'Artifact expired';
      }
      if (event?.errorCode === 'AUTH_REQUIRED') {
        return isId
          ? 'Autentikasi proxy diperlukan'
          : 'Backend proxy authentication required';
      }
      if (event?.errorCode === 'SHA256_MISMATCH') {
        return isId ? 'SHA-256 tidak cocok (file ditolak)' : 'SHA-256 mismatch (rejected)';
      }
      if (event?.errorCode === 'SIGNATURE_MISMATCH') {
        return isId
          ? 'Signing certificate berbeda (ditolak)'
          : 'Signing certificate mismatch (rejected)';
      }
      if (event?.errorCode === 'PACKAGE_MISMATCH') {
        return isId ? 'applicationId tidak cocok' : 'applicationId mismatch';
      }
      if (event?.errorCode === 'INSUFFICIENT_STORAGE') {
        return isId ? 'Penyimpanan tidak cukup' : 'Insufficient storage';
      }
      if (event?.errorCode === 'OFFLINE') {
        return isId ? 'Tidak ada koneksi internet' : 'No internet connection';
      }
      if (event?.errorCode === 'RATE_LIMITED') {
        return isId ? 'Batas GitHub Actions API tercapai' : 'GitHub Actions API rate limit reached';
      }
      if (event?.errorCode === 'ABI_MISMATCH') {
        return isId ? 'APK tidak cocok dengan Device ABI' : 'APK ABI mismatch';
      }
      if (event?.errorCode === 'INVALID_APK' || event?.errorCode === 'INVALID_METADATA') {
        return isId ? 'Metadata version.json / APK tidak valid' : 'Invalid version.json / APK';
      }
      if (event?.errorCode === 'SHA256_MISSING') {
        return isId ? 'Checksum SHA-256 tidak tersedia' : 'SHA-256 checksum missing';
      }
      return isId ? 'Terjadi kendala Debug OTA' : 'Debug OTA error';
    default:
      return isId ? 'Menunggu tindakan' : 'Idle';
  }
}

export function OtaUpdateModal({
  isOpen,
  language,
  appInfo,
  phase,
  versionRelation,
  update,
  progress,
  statusMessage,
  recoveryHint,
  errorCode,
  onUpdateNow,
  onPause,
  onResume,
  onCancelDownload,
  onRetry,
  onLater,
  onCheckAgain,
  onOpenUnknownAppsSettings,
  onClose,
}: OtaModalProps) {
  if (!isOpen) return null;
  const isId = language === 'id';
  const isMandatory = Boolean(update?.mandatory);
  const isBusy =
    phase === 'checking' ||
    phase === 'downloading' ||
    phase === 'verifying' ||
    phase === 'installing';
  const isErrorState =
    phase === 'error' || phase === 'install_failed' || phase === 'install_cancelled';
  const showProgressBar =
    phase === 'downloading' ||
    phase === 'paused' ||
    phase === 'downloaded' ||
    phase === 'verifying' ||
    phase === 'verified' ||
    phase === 'awaiting_confirmation' ||
    phase === 'installing';

  const statusLabel = getInstallStatusLabel(phase, isId, {
    errorCode: errorCode as OtaEventPayload['errorCode'],
  });
  const totalLabel =
    update?.sizeBytes && update.sizeBytes > 0
      ? formatBytes(update.sizeBytes)
      : progress.totalBytes > 0
        ? formatBytes(progress.totalBytes)
        : '—';
  const buildDateLabel = formatReleaseDate(update?.buildDate, language);
  const expiresLabel = update?.expiresAt ? formatReleaseDate(update.expiresAt, language) : '—';
  const isDowngrade = versionRelation === 'downgrade';
  const noArtifact = phase === 'error' && errorCode === 'NOT_FOUND';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="NEXORA Debug OTA Update"
      onClick={() => {
        if (!isMandatory && !isBusy) onClose();
      }}
      className="fixed inset-0 z-[9850] bg-slate-950/60 backdrop-blur-md flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[540px] max-h-[90vh] overflow-y-auto rounded-3xl nexora-glass border border-white/25 dark:border-sky-300/25 shadow-2xl p-5 sm:p-6 text-slate-900 dark:text-slate-100 animate-nexora-pop"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-sky-500 to-blue-600 text-white flex items-center justify-center shadow-lg shrink-0">
              {phase === 'installed' || phase === 'up_to_date' ? (
                <CheckCircle2 className="w-5.5 h-5.5" />
              ) : isErrorState ? (
                <AlertTriangle className="w-5.5 h-5.5" />
              ) : (
                <Sparkles className="w-5.5 h-5.5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold leading-tight text-slate-900 dark:text-white">
                {noArtifact
                  ? 'Debug Build belum tersedia'
                  : phase === 'up_to_date' && isDowngrade
                    ? isId
                      ? 'Debug Build Artifact Lebih Lama'
                      : 'Artifact Debug Build Is Older'
                    : phase === 'up_to_date'
                      ? isId
                        ? 'Sudah Debug Build Terbaru'
                        : 'Up to Date'
                      : phase === 'installed'
                        ? isId
                          ? 'Debug Update Berhasil Dipasang'
                          : 'Debug Update Installed'
                        : 'NEXORA Debug OTA Update'}
              </h2>
              <p className="text-[11.5px] text-slate-600 dark:text-slate-300 mt-0.5">
                GitHub Actions Artifacts · {appInfo.repository}
              </p>
            </div>
          </div>

          {!isMandatory && (
            <button
              type="button"
              onClick={onClose}
              aria-label={isId ? 'Tutup dialog pembaruan' : 'Close update dialog'}
              className="w-8 h-8 rounded-full bg-slate-900/10 dark:bg-white/10 hover:bg-rose-500/20 flex items-center justify-center text-slate-700 dark:text-slate-200 shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Version Comparison Grid */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-2xl bg-white/55 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/10 p-3">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
              Current Version
            </div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {appInfo.versionName}
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
              code {appInfo.versionCode}
            </div>
          </div>

          <div className="rounded-2xl bg-sky-500/10 dark:bg-sky-400/10 border border-sky-400/30 p-3">
            <div className="text-[10.5px] text-sky-700 dark:text-sky-300">
              Latest Debug Version
            </div>
            <div className="font-mono font-semibold text-sky-900 dark:text-sky-100 mt-0.5 truncate">
              {update ? update.versionName : '—'}
            </div>
            <div className="text-[10px] font-mono text-sky-700/80 dark:text-sky-300/80">
              {update ? `code ${update.versionCode}` : 'Debug Build belum tersedia'}
            </div>
          </div>

          <div className="rounded-2xl bg-white/55 dark:bg-slate-900/50 border border-slate-200/70 dark:border-white/10 p-3 col-span-2 sm:col-span-1">
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
              APK Size
            </div>
            <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5 truncate">
              {totalLabel}
            </div>
            <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
              {update?.artifactName ?? 'NEXORA-debug'}
            </div>
          </div>
        </div>

        {/* Build Number, Build Date, Device ABI */}
        <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-xl bg-white/45 dark:bg-slate-900/40 border border-slate-200/60 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Build Number</span>
            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {update && update.buildNumber > 0 ? `#${update.buildNumber}` : '—'}
            </span>
          </div>
          <div className="rounded-xl bg-white/45 dark:bg-slate-900/40 border border-slate-200/60 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Build Date</span>
            <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {buildDateLabel}
            </span>
          </div>
          <div className="rounded-xl bg-white/45 dark:bg-slate-900/40 border border-slate-200/60 dark:border-white/10 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500 dark:text-slate-400">Device ABI</span>
            <span className="font-mono font-medium text-slate-900 dark:text-slate-100 truncate">
              {appInfo.primaryAbi}
            </span>
          </div>
        </div>

        {update?.expiresAt && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
            <span>Commit metadata: {update.commitSHA ? update.commitSHA.slice(0, 7) : '—'}</span>
            <span>Artifact expires: {expiresLabel}</span>
          </div>
        )}

        {isDowngrade && update && (
          <div className="mt-3 rounded-2xl border border-amber-400/45 bg-amber-500/12 px-3.5 py-2.5 text-[11.5px] text-amber-950 dark:text-amber-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-300" />
            <span>
              {isId
                ? `Peringatan downgrade: Debug Build ${update.versionName} (code ${update.versionCode}) lebih lama dari aplikasi terpasang (${appInfo.versionName}, code ${appInfo.versionCode}). Instalasi diblokir agar data aman.`
                : `Downgrade blocked: artifact version ${update.versionName} (code ${update.versionCode}) is older than installed (${appInfo.versionName}, code ${appInfo.versionCode}).`}
            </span>
          </div>
        )}

        {/* Changelog */}
        {update && update.changelog.length > 0 && (
          <div className="mt-4 rounded-2xl bg-white/55 dark:bg-slate-900/45 border border-slate-200/70 dark:border-white/10 p-3.5">
            <div className="text-xs font-semibold text-slate-900 dark:text-white mb-2">
              Changelog
            </div>
            <ul className="space-y-1.5 text-xs text-slate-700 dark:text-slate-200">
              {update.changelog.map((line, idx) => (
                <li key={`${idx}-${line.slice(0, 12)}`} className="flex items-start gap-2">
                  <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-sky-500 shrink-0" />
                  <span className="leading-relaxed">{line}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Download Progress */}
        {showProgressBar && (
          <div className="mt-4 rounded-2xl bg-white/60 dark:bg-slate-900/55 border border-slate-200/70 dark:border-white/10 p-3.5 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-900 dark:text-white">
                Download Progress
              </span>
              <span className="font-mono tabular-nums font-semibold text-sky-600 dark:text-sky-300">
                {Math.min(100, Math.max(0, Math.round(progress.percent)))}%
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-200/80 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-500 to-blue-600 transition-all duration-200"
                style={{ width: `${Math.min(100, Math.max(0, progress.percent))}%` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-300">
              <span>
                {formatBytes(progress.downloadedBytes)} /{' '}
                {progress.totalBytes > 0 ? formatBytes(progress.totalBytes) : totalLabel}
              </span>
              <span>
                {phase === 'downloading' ? formatSpeed(progress.speedBytesPerSec) : '—'}
              </span>
            </div>
          </div>
        )}

        {/* Installation & Security Verification Status */}
        <div
          className={`mt-4 rounded-2xl border p-3.5 text-xs space-y-1.5 ${
            isErrorState
              ? 'bg-rose-500/10 border-rose-400/35 text-rose-950 dark:text-rose-100'
              : phase === 'permission_required'
                ? 'bg-amber-500/10 border-amber-400/35 text-amber-950 dark:text-amber-100'
                : phase === 'installed' || phase === 'verified' || phase === 'up_to_date'
                  ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-950 dark:text-emerald-100'
                  : 'bg-sky-500/10 border-sky-400/30 text-sky-950 dark:text-sky-100'
          }`}
        >
          <div className="flex items-center justify-between gap-2 font-semibold">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              {statusLabel}
            </span>
          </div>
          {statusMessage && <p className="text-[11.5px] leading-relaxed">{statusMessage}</p>}
          {recoveryHint && (
            <p className="text-[11px] opacity-85 leading-relaxed">{recoveryHint}</p>
          )}
          {update?.sha256 && (
            <div className="pt-1 text-[10px] font-mono opacity-80 truncate">
              SHA-256: {update.sha256}
            </div>
          )}
        </div>

        {/* Honesty note */}
        {!appInfo.isNativeAndroid && (
          <p className="mt-3 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
            {isId
              ? 'Mode preview web memeriksa GitHub Actions Artifacts melalui backend proxy aman (tanpa token di frontend/APK). Verifikasi signature & instalasi PackageInstaller dijalankan penuh di APK Android.'
              : 'Web preview checks GitHub Actions Artifacts via the secure backend proxy (no token in frontend/APK). Signature verification & PackageInstaller execute natively on Android APKs.'}
          </p>
        )}

        {/* Action Buttons */}
        <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
          {phase === 'downloading' && (
            <>
              <button
                type="button"
                onClick={onPause}
                className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-white/20 hover:bg-white/20 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Pause className="w-3.5 h-3.5" />
                Pause
              </button>
              <button
                type="button"
                onClick={onCancelDownload}
                className="h-9 px-3.5 rounded-xl border border-rose-400/40 text-rose-700 dark:text-rose-200 hover:bg-rose-500/15 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
            </>
          )}

          {phase === 'paused' && (
            <>
              <button
                type="button"
                onClick={onCancelDownload}
                className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-white/20 hover:bg-white/15 text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={onResume}
                className="h-9 px-4 rounded-xl nexora-accent-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                Resume
              </button>
            </>
          )}

          {phase === 'permission_required' && (
            <button
              type="button"
              onClick={onOpenUnknownAppsSettings}
              className="h-9 px-4 rounded-xl nexora-accent-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              {isId ? 'Izinkan Sumber Tidak Dikenal' : 'Allow Unknown Apps'}
            </button>
          )}

          {!isMandatory && phase !== 'downloading' && phase !== 'paused' && (
            <button
              type="button"
              onClick={onLater}
              className="h-9 px-3.5 rounded-xl border border-slate-300 dark:border-white/20 hover:bg-white/15 text-xs font-medium cursor-pointer"
            >
              Later
            </button>
          )}

          {phase !== 'downloading' && phase !== 'paused' && (
            <button
              type="button"
              onClick={onCheckAgain}
              disabled={phase === 'checking'}
              className="h-9 px-3.5 rounded-xl border border-sky-400/40 text-sky-700 dark:text-sky-200 hover:bg-sky-500/15 text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${phase === 'checking' ? 'animate-spin' : ''}`} />
              Check Again
            </button>
          )}

          {(phase === 'update_available' || phase === 'install_cancelled' || phase === 'cancelled') &&
            update && !isDowngrade && (
              <button
                type="button"
                onClick={onUpdateNow}
                className="h-9 px-4 rounded-xl nexora-accent-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download Debug Update
              </button>
            )}

          {(phase === 'error' || phase === 'install_failed') && update && (
            <button
              type="button"
              onClick={onRetry}
              className="h-9 px-4 rounded-xl nexora-accent-btn text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
