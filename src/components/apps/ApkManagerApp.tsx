import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileUp,
  Info,
  Package,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  evaluatePackageInstallerStatus,
  inspectApkFile,
  PACKAGE_INSTALLER_STATUS_CATALOG,
  type ApkFullInspectionReport,
  type PackageInstallerStatusKey,
} from '../../utils/apkInspector';
import { compareSha256, formatBytes } from '../../utils/cryptoAndApk';

interface ApkManagerAppProps {
  onOpenSourceFile: (path: string) => void;
  pendingFile?: File | null;
  onClearPendingFile?: () => void;
}

interface ApkHistoryEntry {
  id: string;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  arm64Status: ApkFullInspectionReport['arm64Status'];
  arm64Compliant: boolean;
  dexCount: number;
  declaredAbis: string[];
  timestamp: string;
}

const APK_HISTORY_KEY = 'nexora.apk.history.v1';

const STATUS_BADGE: Record<
  ApkFullInspectionReport['arm64Status'],
  { label: string; className: string }
> = {
  arm64_only: {
    label: 'ARM64-v8a Valid',
    className: 'text-emerald-700 dark:text-emerald-400',
  },
  multi_abi_with_arm64: {
    label: 'Multi-ABI (Mengandung ARM64)',
    className: 'text-amber-700 dark:text-amber-400',
  },
  no_native_libs: {
    label: 'Pure DEX / Tanpa Native .so',
    className: 'text-blue-700 dark:text-blue-400',
  },
  incompatible_abi: {
    label: 'ABI Tidak Kompatibel',
    className: 'text-red-700 dark:text-red-400',
  },
  invalid_archive: {
    label: 'Arsip Tidak Valid',
    className: 'text-red-700 dark:text-red-400',
  },
};

function loadHistory(): ApkHistoryEntry[] {
  try {
    const raw = localStorage.getItem(APK_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 15) : [];
  } catch {
    return [];
  }
}

export function ApkManagerApp({
  onOpenSourceFile,
  pendingFile,
  onClearPendingFile,
}: ApkManagerAppProps) {
  const [inspection, setInspection] = useState<ApkFullInspectionReport | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [expectedSha, setExpectedSha] = useState('');
  const [selectedStatusKey, setSelectedStatusKey] = useState<PackageInstallerStatusKey>(
    'STATUS_PENDING_USER_ACTION'
  );
  const [history, setHistory] = useState<ApkHistoryEntry[]>(loadHistory);

  useEffect(() => {
    try {
      localStorage.setItem(APK_HISTORY_KEY, JSON.stringify(history));
    } catch {
      // ignore storage quota
    }
  }, [history]);

  const runInspection = useCallback(async (file: File) => {
    setInspecting(true);
    setInspectError(null);
    try {
      const report = await inspectApkFile(file);
      setInspection(report);
      const entry: ApkHistoryEntry = {
        id: `${report.sha256.slice(0, 10)}-${Date.now()}`,
        fileName: report.fileName,
        sizeBytes: report.sizeBytes,
        sha256: report.sha256,
        arm64Status: report.arm64Status,
        arm64Compliant: report.arm64Compliant,
        dexCount: report.dexCount,
        declaredAbis: report.declaredAbis,
        timestamp: new Date().toLocaleTimeString('id-ID', {
          hour: '2-digit',
          minute: '2-digit',
          hour12: false,
        }),
      };
      setHistory((prev) => [entry, ...prev].slice(0, 15));
    } catch (err) {
      setInspectError(
        err instanceof Error ? err.message : 'Gagal memeriksa berkas APK secara lokal.'
      );
    } finally {
      setInspecting(false);
    }
  }, []);

  useEffect(() => {
    if (pendingFile) {
      void runInspection(pendingFile);
      onClearPendingFile?.();
    }
  }, [pendingFile, onClearPendingFile, runInspection]);

  const handleSelectApk = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    await runInspection(file);
    e.target.value = '';
  };

  const shaComparison =
    inspection && expectedSha.trim().length > 0
      ? compareSha256(inspection.sha256, expectedSha)
      : null;

  const activeStatusInfo = evaluatePackageInstallerStatus(selectedStatusKey);

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-white dark:bg-slate-950 nexora-scrollbar">
      {/* Official Consent & SAF Notice */}
      <div className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 flex items-start gap-3">
        <Info className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
        <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 space-y-1">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            Alur Android PackageInstaller Session API &amp; Persetujuan Pengguna Wajib
          </p>
          <p>
            Di Android asli, NEXORA memeriksa APK ARM64, mengecek izin{' '}
            <span className="font-mono">canRequestPackageInstalls()</span>, mengirim stream SAF ke{' '}
            <span className="font-mono">PackageInstaller.Session</span>, dan selalu meneruskan{' '}
            <span className="font-mono">STATUS_PENDING_USER_ACTION</span> tanpa pernah melewati
            konfirmasi instalasi sistem. Di web ini, berkas APK diurai nyata secara lokal dengan
            JSZip &amp; Web Crypto (tidak diunggah ke server).
          </p>
        </div>
      </div>

      {/* Picker */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900/30">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
            <Package className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Inspeksi ARM64 Berkas APK Lokal
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Mengurai AndroidManifest.xml, classes*.dex, resources.arsc, lib/&lt;abi&gt;/*.so,
              tanda tangan V1, dan SHA-256.
            </p>
          </div>
        </div>
        <label className="h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap shrink-0 transition-colors">
          <FileUp className="w-4 h-4" />
          {inspecting ? 'Memeriksa...' : 'Pilih .apk'}
          <input
            type="file"
            accept=".apk,.zip,application/vnd.android.package-archive"
            onChange={handleSelectApk}
            className="hidden"
          />
        </label>
      </section>

      {/* Error Recovery Banner */}
      {inspectError && (
        <div
          role="alert"
          className="p-3.5 rounded-xl border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/35 text-xs text-red-800 dark:text-red-200 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <p className="font-semibold">Gagal Menginspeksi Berkas</p>
            <p>{inspectError}</p>
          </div>
        </div>
      )}

      {/* Inspection Result */}
      {inspection && (
        <section className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="px-4 py-3 bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
              {inspection.fileName}
            </span>
            <span className="text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap">
              {inspection.arm64Compliant ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-red-600 dark:text-red-400" />
              )}
              <span className={STATUS_BADGE[inspection.arm64Status].className}>
                {STATUS_BADGE[inspection.arm64Status].label}
              </span>
            </span>
          </div>

          <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <div className="px-4 py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Ukuran Arsip · Rasio Kompresi</dt>
              <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {formatBytes(inspection.sizeBytes)} · {inspection.entryCount} entri ·{' '}
                {inspection.compressionRatio}% hemat
              </dd>
            </div>
            <div className="px-4 py-2.5 flex justify-between gap-4">
              <dt className="text-slate-500">Magic Bytes</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100">
                {inspection.magicHex}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
              <dt className="text-slate-500">Struktur APK</dt>
              <dd className="font-mono text-[11px] text-slate-900 dark:text-slate-100">
                Manifest: {inspection.hasAndroidManifest ? 'Ada' : 'Hilang'} · DEX:{' '}
                {inspection.dexCount} · resources.arsc:{' '}
                {inspection.hasResourcesArsc ? 'Ada' : 'Tidak ada'} · Sig V1:{' '}
                {inspection.v1SignatureEntries.length}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
              <dt className="text-slate-500">ABI Native Terdeteksi</dt>
              <dd className="font-mono text-[11px] text-slate-900 dark:text-slate-100">
                {inspection.declaredAbis.length > 0
                  ? inspection.declaredAbis.join(', ')
                  : 'Tidak ada (.so)'}
              </dd>
            </div>
            <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
              <dt className="text-slate-500 shrink-0">SHA-256</dt>
              <dd className="font-mono break-all text-slate-900 dark:text-slate-100 text-[11px]">
                {inspection.sha256}
              </dd>
            </div>
            <div className="px-4 py-2.5 space-y-1.5">
              <label
                htmlFor="apk-expected-sha"
                className="text-[11px] font-medium text-slate-600 dark:text-slate-400 block"
              >
                Bandingkan Expected SHA-256 (opsional)
              </label>
              <input
                id="apk-expected-sha"
                type="text"
                value={expectedSha}
                onChange={(e) => setExpectedSha(e.target.value)}
                placeholder="Tempel 64 hex digest resmi..."
                className="w-full h-8 px-2.5 rounded-md bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 font-mono text-[11px] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {shaComparison && (
                <p
                  className={`text-[11px] font-medium ${
                    !shaComparison.validFormat
                      ? 'text-amber-700 dark:text-amber-400'
                      : shaComparison.matches
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-red-700 dark:text-red-400'
                  }`}
                >
                  {!shaComparison.validFormat
                    ? 'Format expected SHA-256 harus 64 karakter hex.'
                    : shaComparison.matches
                      ? 'SHA-256 cocok dengan nilai referensi.'
                      : 'SHA-256 TIDAK cocok — jangan lanjutkan instalasi.'}
                </p>
              )}
            </div>

            {inspection.nativeLibraries.length > 0 && (
              <div className="px-4 py-3 space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                  Native Libraries ({inspection.nativeLibraries.length})
                </div>
                <div className="max-h-32 overflow-y-auto nexora-scrollbar space-y-1 font-mono text-[11px]">
                  {inspection.nativeLibraries.map((lib) => (
                    <div
                      key={lib.path}
                      className="flex justify-between gap-2 text-slate-700 dark:text-slate-300"
                    >
                      <span className="truncate">
                        {lib.path}
                      </span>
                      <span
                        className={
                          lib.abi === 'arm64-v8a'
                            ? 'text-emerald-700 dark:text-emerald-400 shrink-0'
                            : 'text-amber-700 dark:text-amber-400 shrink-0'
                        }
                      >
                        {formatBytes(lib.sizeBytes)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(inspection.blockingErrors.length > 0 || inspection.notes.length > 0) && (
              <div className="px-4 py-3 space-y-1 text-slate-600 dark:text-slate-400">
                {inspection.blockingErrors.map((err) => (
                  <div key={err} className="text-red-700 dark:text-red-400 font-medium">
                    Diblokir: {err}
                  </div>
                ))}
                {inspection.notes.map((n) => (
                  <div key={n}>– {n}</div>
                ))}
              </div>
            )}
          </dl>
        </section>
      )}

      {/* PackageInstaller Status & Error Recovery Reference */}
      <section className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Status Instalasi &amp; Error Recovery (PackageInstaller API)
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            Kode aktif: {activeStatusInfo.code}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PACKAGE_INSTALLER_STATUS_CATALOG.map((st) => {
            const selected = st.key === selectedStatusKey;
            return (
              <button
                key={st.key}
                type="button"
                onClick={() => setSelectedStatusKey(st.key)}
                aria-pressed={selected}
                className={`h-7 px-2.5 rounded-md border text-[11px] font-mono transition-colors ${
                  selected
                    ? 'border-blue-500 bg-blue-600/12 text-blue-700 dark:text-blue-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {st.key.replace('STATUS_', '')}
              </button>
            );
          })}
        </div>

        <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {activeStatusInfo.label}
            </span>
            <span className="text-[11px] text-slate-500">
              {activeStatusInfo.recoverable ? 'Dapat dipulihkan / diulang' : 'Status terminal'}
            </span>
          </div>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            {activeStatusInfo.recoveryHint}
          </p>
        </div>
      </section>

      {/* Permission Minimal Audit */}
      <section className="space-y-2.5">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Audit Permission Minimal (AndroidManifest.xml)
        </h3>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
            <span className="font-mono text-slate-800 dark:text-slate-200">
              REQUEST_INSTALL_PACKAGES
            </span>
            <span className="text-slate-500">
              Dicek via canRequestPackageInstalls() sebelum sesi dimulai
            </span>
          </div>
          <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
            <span className="font-mono text-slate-800 dark:text-slate-200">
              STATUS_PENDING_USER_ACTION
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              Wajib diteruskan ke dialog Android
            </span>
          </div>
          <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
            <span className="font-mono text-slate-800 dark:text-slate-200">
              MANAGE_EXTERNAL_STORAGE
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">
              Tidak digunakan (SAF)
            </span>
          </div>
          <div className="px-4 py-2.5 flex flex-wrap justify-between gap-2">
            <span className="font-mono text-slate-800 dark:text-slate-200">
              ROOT / silent install bypass
            </span>
            <span className="text-emerald-700 dark:text-emerald-400 font-medium">Dilarang</span>
          </div>
        </div>
      </section>

      {/* Inspection History */}
      {history.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Riwayat Inspeksi Lokal ({history.length})
            </h3>
            <button
              type="button"
              onClick={() => setHistory([])}
              className="text-xs text-slate-500 hover:text-red-600 dark:hover:text-red-400 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Bersihkan
            </button>
          </div>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
            {history.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <div className="font-medium text-slate-900 dark:text-slate-100 truncate">
                    {item.fileName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    {formatBytes(item.sizeBytes)} · DEX {item.dexCount} ·{' '}
                    {item.declaredAbis.length > 0 ? item.declaredAbis.join(', ') : 'no .so'} ·{' '}
                    {item.timestamp}
                  </div>
                </div>
                <span className={`text-[11px] font-medium ${STATUS_BADGE[item.arm64Status].className}`}>
                  {STATUS_BADGE[item.arm64Status].label}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Source Explorer Shortcuts */}
      <div className="flex flex-wrap gap-3 text-xs pt-1">
        <button
          type="button"
          onClick={() =>
            onOpenSourceFile(
              'core/system/src/main/java/com/nexora/system/apk/ApkArm64Inspector.kt'
            )
          }
          className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          ApkArm64Inspector.kt
        </button>
        <button
          type="button"
          onClick={() =>
            onOpenSourceFile(
              'core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt'
            )
          }
          className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          ApkPackageInstallerManager.kt
        </button>
        <button
          type="button"
          onClick={() =>
            onOpenSourceFile('app/src/main/java/com/nexora/desktop/ui/ApkManagerPane.kt')
          }
          className="font-medium text-blue-600 dark:text-blue-400 hover:underline"
        >
          ApkManagerPane.kt
        </button>
      </div>
    </div>
  );
}
