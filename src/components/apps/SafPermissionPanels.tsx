import { useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Cpu,
  Download,
  FolderOpen,
  FolderUp,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Trash2,
  Check,
  AlertTriangle,
  Info,
  ArrowLeft,
} from 'lucide-react';
import {
  SAF_ANDROID_COMPATIBILITY_INFO,
  deriveOverallSafStatus,
  type MediaPermissionStatus,
  type SafGrantedFolderRecord,
  type SafOnboardingState,
  type SafPermissionStatus,
} from '../../utils/safStorageManager';

const STATUS_META: Record<
  SafPermissionStatus,
  { label: string; desc: string; className: string; icon: typeof ShieldCheck }
> = {
  granted: {
    label: 'Akses Folder Aktif',
    desc: 'Izin baca dan tulis folder telah diberikan melalui Android SAF.',
    className:
      'border-emerald-400/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    icon: ShieldCheck,
  },
  readonly: {
    label: 'Akses Hanya Baca',
    desc: 'Folder dapat dibaca. Untuk membuat/mengubah file, pilih folder dengan izin tulis.',
    className: 'border-sky-400/35 bg-sky-500/12 text-sky-700 dark:text-sky-300',
    icon: ShieldCheck,
  },
  revoked: {
    label: 'Izin Dicabut / Kedaluwarsa',
    desc: 'Akses folder sebelumnya tidak lagi valid. Berikan izin ulang untuk melanjutkan.',
    className: 'border-amber-400/40 bg-amber-500/12 text-amber-700 dark:text-amber-300',
    icon: ShieldAlert,
  },
  not_granted: {
    label: 'Izin Belum Diberikan',
    desc: 'Pilih folder melalui pemilih resmi Android SAF agar NEXORA dapat mengelola file Anda.',
    className: 'border-indigo-400/35 bg-indigo-500/12 text-indigo-700 dark:text-indigo-300',
    icon: ShieldOff,
  },
  skipped: {
    label: 'Dilewati Sementara',
    desc: 'Anda dapat memberikan izin akses folder kapan saja dari halaman ini.',
    className: 'border-slate-300 dark:border-blue-400/25 bg-slate-100 dark:bg-slate-900/50 text-slate-700 dark:text-slate-300',
    icon: Info,
  },
};

export interface SafFirstLaunchPermissionViewProps {
  hasRevokedRecord?: boolean;
  isNativeAndroid: boolean;
  onPickFolder: () => void;
  onGrantAccess: () => void;
  onSkip: () => void;
  onOpenPermissionManager: () => void;
}

export function SafFirstLaunchPermissionView({
  hasRevokedRecord,
  isNativeAndroid,
  onPickFolder,
  onGrantAccess,
  onSkip,
  onOpenPermissionManager,
}: SafFirstLaunchPermissionViewProps) {
  return (
    <div className="flex-1 min-h-0 overflow-y-auto nexora-scrollbar bg-slate-50 dark:bg-[#060d24] p-5 sm:p-8 flex items-center justify-center">
      <div className="w-full max-w-xl rounded-2xl border border-slate-200 dark:border-indigo-400/25 bg-white dark:bg-[#0c163a] shadow-2xl shadow-blue-950/25 p-6 sm:p-8 space-y-6 transition-all duration-200">
        {/* Header Icon + Title */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="relative">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 text-white flex items-center justify-center shadow-lg shadow-indigo-600/35">
              <ShieldCheck className="w-8 h-8" />
            </div>
            {hasRevokedRecord && (
              <span className="absolute -bottom-1 -right-1 w-6 h-6 rounded-full bg-amber-500 text-white flex items-center justify-center ring-2 ring-white dark:ring-[#0c163a]">
                <AlertTriangle className="w-3.5 h-3.5" />
              </span>
            )}
          </div>
          <div className="space-y-1.5">
            <h2 className="text-lg sm:text-xl font-bold tracking-tight text-slate-900 dark:text-white">
              IZIN AKSES PENYIMPANAN
            </h2>
            <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-200 font-medium leading-relaxed max-w-md">
              NEXORA membutuhkan izin akses penyimpanan Android.
            </p>
            <p className="text-[11.5px] text-slate-500 dark:text-slate-400 leading-relaxed max-w-md">
              Pilih folder melalui Android SAF atau berikan izin media agar dapat membaca,
              menyalin, memindahkan, dan menyimpan file secara permanen sesuai Scoped Storage.
            </p>
          </div>
        </div>

        {/* Revoked notice if returning with invalid URI */}
        {hasRevokedRecord && (
          <div className="rounded-xl border border-amber-400/40 bg-amber-500/10 p-3 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-500" />
            <p className="leading-relaxed">
              Izin folder yang sebelumnya tersimpan telah dicabut oleh sistem atau pengguna.
              Pilih ulang folder agar akses permanen kembali aktif.
            </p>
          </div>
        )}

        {/* SAF Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-[11px]">
          <div className="rounded-xl border border-slate-200 dark:border-blue-400/20 bg-slate-50 dark:bg-[#081029] p-3 space-y-1">
            <div className="font-semibold text-slate-900 dark:text-sky-200 flex items-center gap-1.5">
              <FolderOpen className="w-3.5 h-3.5 text-blue-500 shrink-0" />
              Android SAF Resmi
            </div>
            <p className="text-slate-500 dark:text-slate-400 leading-snug">
              Patuh Scoped Storage tanpa akses path langsung &amp; tanpa root.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-blue-400/20 bg-slate-50 dark:bg-[#081029] p-3 space-y-1">
            <div className="font-semibold text-slate-900 dark:text-sky-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              Izin Permanen
            </div>
            <p className="text-slate-500 dark:text-slate-400 leading-snug">
              Tersimpan otomatis menggunakan <span className="font-mono">persistableUri</span>.
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-blue-400/20 bg-slate-50 dark:bg-[#081029] p-3 space-y-1">
            <div className="font-semibold text-slate-900 dark:text-sky-200 flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-purple-400 shrink-0" />
              ARMv7 &amp; ARM64
            </div>
            <p className="text-slate-500 dark:text-slate-400 leading-snug">
              Berjalan sama baiknya di 32-bit maupun 64-bit.
            </p>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onGrantAccess}
            className="h-10 px-5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:from-indigo-500 hover:to-purple-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-purple-700/25 transition-all cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            Berikan Akses
          </button>
          <button
            type="button"
            onClick={onPickFolder}
            className="h-10 px-5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-lg shadow-blue-700/25 transition-all cursor-pointer"
          >
            <FolderUp className="w-4 h-4" />
            Pilih Folder
          </button>
          <button
            type="button"
            onClick={onSkip}
            className="h-10 px-4 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-slate-100 dark:hover:bg-blue-500/10 text-xs sm:text-sm font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
          >
            Nanti
          </button>
        </div>

        {/* Subtle Footer Note */}
        <div className="pt-2 border-t border-slate-200/80 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span>
            {isNativeAndroid
              ? 'Tombol "Berikan Akses" membuka pemilih folder Downloads Android.'
              : 'Mode Web Preview: gunakan pemilih folder lokal browser.'}
          </span>
          <button
            type="button"
            onClick={onOpenPermissionManager}
            className="text-blue-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
          >
            Kelola Izin Penyimpanan
          </button>
        </div>
      </div>
    </div>
  );
}

export interface SafPermissionManagerPanelProps {
  records: SafGrantedFolderRecord[];
  onboarding: SafOnboardingState;
  isNativeAndroid: boolean;
  mediaStatus?: MediaPermissionStatus | null;
  onRequestMediaPermission?: () => void;
  onBack: () => void;
  onGrantAccess: () => void;
  onPickDownloads: () => void;
  onChangeFolder: () => void;
  onOpenFolderRecord: (record: SafGrantedFolderRecord) => void;
  onRevokeOne: (uri: string) => void;
  onResetAll: () => void;
  onRefresh: () => void;
}

export function SafPermissionManagerPanel({
  records,
  onboarding,
  isNativeAndroid,
  mediaStatus,
  onRequestMediaPermission,
  onBack,
  onGrantAccess,
  onPickDownloads,
  onChangeFolder,
  onOpenFolderRecord,
  onRevokeOne,
  onResetAll,
  onRefresh,
}: SafPermissionManagerPanelProps) {
  const [copiedUri, setCopiedUri] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const overallStatus = deriveOverallSafStatus(records, onboarding);
  const meta = STATUS_META[overallStatus];
  const StatusIcon = meta.icon;

  const downloadsRecord =
    records.find((r) => r.isDownloads && r.isDirectory) ??
    (onboarding.downloadsFolderUri
      ? records.find((r) => r.uri === onboarding.downloadsFolderUri)
      : undefined);

  const handleCopyUri = async (uri: string) => {
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedUri(uri);
      window.setTimeout(() => setCopiedUri((prev) => (prev === uri ? null : prev)), 1800);
    } catch {
      // clipboard unavailable
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto nexora-scrollbar bg-slate-50 dark:bg-[#060d24] p-4 sm:p-5 space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-slate-200/70 dark:hover:bg-blue-500/15 text-xs font-medium inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Kembali
          </button>
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate">
              Storage Access Manager
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              Status izin SAF, MediaStore, folder tersimpan, URI permanen, dan pembaruan akses.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          className="h-8 px-3 rounded-lg border border-slate-200 dark:border-blue-400/25 hover:bg-slate-200/70 dark:hover:bg-blue-500/15 text-xs font-medium inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Periksa Izin
        </button>
      </div>

      {/* Overall Status Card */}
      <div className={`rounded-2xl border p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${meta.className}`}>
        <div className="flex items-start gap-3 min-w-0">
          <StatusIcon className="w-6 h-6 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-sm font-bold">{meta.label}</div>
            <p className="text-xs opacity-90 mt-0.5 leading-relaxed">{meta.desc}</p>
            <p className="text-[10.5px] opacity-80 mt-1 font-mono tabular-nums">
              Last Checked:{' '}
              {onboarding.lastCheckedAtMs > 0
                ? new Date(onboarding.lastCheckedAtMs).toLocaleString('id-ID')
                : 'Belum diperiksa'}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {overallStatus === 'revoked' ? (
            <button
              type="button"
              onClick={onGrantAccess}
              className="h-9 px-4 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reauthorize
            </button>
          ) : overallStatus === 'not_granted' || overallStatus === 'skipped' ? (
            <button
              type="button"
              onClick={onGrantAccess}
              className="h-9 px-4 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 shadow-md cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              Berikan Akses
            </button>
          ) : (
            <button
              type="button"
              onClick={onChangeFolder}
              className="h-9 px-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" />
              Change Folder
            </button>
          )}
        </div>
      </div>

      {/* MediaStore Granular Permission Status */}
      <section className="rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white">
            Akses MediaStore API (Gambar, Video &amp; Audio)
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            <span>
              Images:{' '}
              <strong className={mediaStatus?.imagesGranted ? 'text-emerald-500' : 'text-slate-500'}>
                {mediaStatus?.imagesGranted ? 'Diizinkan' : 'Belum diizinkan'}
              </strong>
            </span>
            <span>
              Video:{' '}
              <strong className={mediaStatus?.videoGranted ? 'text-emerald-500' : 'text-slate-500'}>
                {mediaStatus?.videoGranted ? 'Diizinkan' : 'Belum diizinkan'}
              </strong>
            </span>
            <span>
              Audio:{' '}
              <strong className={mediaStatus?.audioGranted ? 'text-emerald-500' : 'text-slate-500'}>
                {mediaStatus?.audioGranted ? 'Diizinkan' : 'Belum diizinkan'}
              </strong>
            </span>
          </div>
          <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
            {isNativeAndroid
              ? 'Android 13+ memakai READ_MEDIA_IMAGES / VIDEO / AUDIO; Android 10–12 memakai READ_EXTERNAL_STORAGE (read-only).'
              : 'Mode Web Preview: pembacaan MediaStore aktif saat dijalankan sebagai APK Android native.'}
          </p>
        </div>
        {isNativeAndroid && onRequestMediaPermission && (
          <button
            type="button"
            onClick={onRequestMediaPermission}
            className="h-8 px-3 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer"
          >
            Izinkan Media
          </button>
        )}
      </section>

      {/* Dedicated Downloads Access Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-600/15 text-blue-600 dark:text-sky-400 flex items-center justify-center shrink-0">
            <Download className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-slate-900 dark:text-white">
                Akses Folder Downloads
              </span>
              {downloadsRecord ? (
                <span
                  className={`text-[10.5px] font-medium ${
                    downloadsRecord.accessible
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-amber-600 dark:text-amber-400'
                  }`}
                >
                  {downloadsRecord.accessible ? 'Aktif' : 'Izin Dicabut'}
                </span>
              ) : (
                <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                  Belum Diizinkan
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 leading-relaxed">
              Menggunakan <span className="font-mono">ACTION_OPEN_DOCUMENT_TREE</span> tanpa path
              hardcoded. Izin disimpan permanen di perangkat.
            </p>
            {downloadsRecord && (
              <div className="mt-1 font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-md">
                {downloadsRecord.uri}
              </div>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {downloadsRecord && downloadsRecord.accessible && (
            <button
              type="button"
              onClick={() => onOpenFolderRecord(downloadsRecord)}
              className="h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium cursor-pointer"
            >
              Buka Downloads
            </button>
          )}
          <button
            type="button"
            onClick={onPickDownloads}
            className="h-8 px-3 rounded-lg border border-blue-400/40 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-sky-200 text-xs font-medium whitespace-nowrap cursor-pointer"
          >
            {downloadsRecord ? 'Pilih Ulang Downloads' : 'Pilih Folder Downloads'}
          </button>
        </div>
      </section>

      {/* Granted Folders List */}
      <section className="rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h4 className="text-xs font-bold text-slate-900 dark:text-white">
              Daftar Izin Folder Tersimpan ({records.length})
            </h4>
            <p className="text-[10.5px] text-slate-500 dark:text-slate-400">
              {isNativeAndroid
                ? 'Disinkronkan dari ContentResolver.persistedUriPermissions & SharedPreferences.'
                : 'Metadata folder tersimpan secara lokal di browser.'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onChangeFolder}
              className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
            >
              <FolderOpen className="w-3 h-3" />
              Tambah / Ganti
            </button>
            {records.length > 0 && !confirmReset && (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="h-7 px-2.5 rounded-lg border border-rose-400/40 text-rose-600 dark:text-rose-300 hover:bg-rose-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset Permission
              </button>
            )}
          </div>
        </div>

        {confirmReset && (
          <div className="px-4 py-2.5 bg-rose-50 dark:bg-rose-950/40 border-b border-rose-300/40 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
            <span>Cabut seluruh izin folder tersimpan dan reset status onboarding?</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  onResetAll();
                }}
                className="h-7 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-medium cursor-pointer"
              >
                Ya, Revoke &amp; Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-7 px-2.5 rounded-lg border border-rose-300 dark:border-rose-700 font-medium cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}

        {records.length === 0 ? (
          <div className="p-6 text-center space-y-2.5">
            <ShieldOff className="w-8 h-8 text-slate-400 dark:text-slate-600 mx-auto" />
            <div className="text-xs text-slate-600 dark:text-slate-400">
              Belum ada folder yang memiliki izin akses tersimpan.
            </div>
            <button
              type="button"
              onClick={onGrantAccess}
              className="h-8 px-4 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <FolderUp className="w-3.5 h-3.5" />
              Grant Access
            </button>
          </div>
        ) : (
          <div className="divide-y divide-slate-200/70 dark:divide-blue-400/15">
            {records.map((rec) => (
              <div key={rec.uri} className="p-4 space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <FolderOpen className="w-4 h-4 text-blue-500 shrink-0" />
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {rec.name}
                      </span>
                      {rec.isDownloads && (
                        <span className="text-[10.5px] font-medium text-sky-600 dark:text-sky-400">
                          Downloads
                        </span>
                      )}
                      <span
                        className={`text-[10.5px] font-medium ${
                          rec.accessible
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {rec.accessible ? 'Aktif' : 'Dicabut'}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      <span className="truncate max-w-[340px]" title={rec.uri}>
                        {rec.uri}
                      </span>
                      <button
                        type="button"
                        onClick={() => void handleCopyUri(rec.uri)}
                        aria-label={`Salin URI ${rec.name}`}
                        className="p-1 rounded hover:bg-slate-200 dark:hover:bg-blue-500/20 text-slate-500 dark:text-slate-300 shrink-0 cursor-pointer"
                      >
                        {copiedUri === rec.uri ? (
                          <Check className="w-3 h-3 text-emerald-500" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[10.5px] text-slate-500 dark:text-slate-400">
                      <span>
                        Akses permanen:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {rec.persisted ? 'Ya (Tersimpan)' : 'Sementara (Sesi ini)'}
                        </strong>
                      </span>
                      <span>
                        Izin:{' '}
                        <strong className="text-slate-800 dark:text-slate-200">
                          {rec.canRead ? 'Baca' : '–'}
                          {rec.canWrite ? ' & Tulis' : ''}
                        </strong>
                      </span>
                      {rec.grantedAtMs > 0 && (
                        <span>
                          Diberikan:{' '}
                          {new Date(rec.grantedAtMs).toLocaleDateString('id-ID')}
                        </span>
                      )}
                    </div>

                    {!rec.accessible && rec.errorReason && (
                      <p className="text-[10.5px] text-amber-600 dark:text-amber-300">
                        {rec.errorReason}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {rec.accessible ? (
                      <button
                        type="button"
                        onClick={() => onOpenFolderRecord(rec)}
                        className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Buka
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={rec.isDownloads ? onPickDownloads : onChangeFolder}
                        className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-medium cursor-pointer"
                      >
                        Reauthorize
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRevokeOne(rec.uri)}
                      className="h-7 px-2.5 rounded-lg border border-rose-400/35 text-rose-600 dark:text-rose-300 hover:bg-rose-500/12 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      Revoke
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Android Compatibility & Scoped Storage Architecture Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-white dark:bg-[#0c163a] p-4 space-y-2.5 text-xs">
        <div className="flex items-center gap-2 font-bold text-slate-900 dark:text-white">
          <Cpu className="w-4 h-4 text-purple-400" />
          Kompatibilitas Android &amp; Kebijakan Scoped Storage
        </div>
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-[11px]">
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Dukungan ABI</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-100">
              {SAF_ANDROID_COMPATIBILITY_INFO.supportedAbis.join(', ')}
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Target SDK</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-100">
              API {SAF_ANDROID_COMPATIBILITY_INFO.minSdkVersion}–{SAF_ANDROID_COMPATIBILITY_INFO.targetSdkVersion}
            </dd>
          </div>
          <div className="flex justify-between items-center gap-2">
            <dt className="text-slate-500 dark:text-slate-400">MANAGE_EXTERNAL_STORAGE</dt>
            <dd className="font-medium text-blue-600 dark:text-sky-300">
              Opsional via Pengaturan (Akses semua file)
            </dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-slate-500 dark:text-slate-400">Mekanisme Utama</dt>
            <dd className="font-mono text-slate-800 dark:text-slate-100">
              Akses Semua File / SAF / MediaStore
            </dd>
          </div>
        </dl>
        <p className="text-[11px] text-slate-600 dark:text-slate-300/90 leading-relaxed pt-1 border-t border-slate-200/70 dark:border-blue-400/15">
          {SAF_ANDROID_COMPATIBILITY_INFO.note}
        </p>
        <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
          {SAF_ANDROID_COMPATIBILITY_INFO.specialAccessNote}
        </p>
      </section>
    </div>
  );
}
