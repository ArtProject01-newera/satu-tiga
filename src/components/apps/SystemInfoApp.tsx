import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { getSourceProjectStats } from '../../data/androidProject';
import { probeBrowserGpu } from '../../utils/gpuProbe';
import {
  evaluateDeviceCompatibility,
  formatBytesHuman,
  loadGraphicsPreference,
  probeBrowserMemoryGb,
  probeBrowserStorage,
  type BrowserStorageEstimate,
} from '../../utils/gpuManager';
import { detectActualRuntimeArchitecture } from '../../utils/dynamicRuntimeManifest';

interface SystemInfoAppProps {
  onOpenSourceFile?: (path: string) => void;
}

const SOURCE_LINKS = [
  { label: 'cpu_features.cpp', path: 'core/native/src/main/cpp/cpu_features.cpp' },
  { label: 'SystemInfoProvider.kt', path: 'core/system/src/main/java/com/nexora/system/info/SystemInfoProvider.kt' },
  { label: 'SystemInfoPane.kt', path: 'app/src/main/java/com/nexora/desktop/ui/SystemInfoPane.kt' },
  { label: 'CompatibilityEvaluatorTest.kt', path: 'core/system/src/test/java/com/nexora/system/info/CompatibilityEvaluatorTest.kt' },
];

export function SystemInfoApp({ onOpenSourceFile }: SystemInfoAppProps) {
  const stats = getSourceProjectStats();
  const [storage, setStorage] = useState<BrowserStorageEstimate>({
    supported: false,
    usageBytes: 0,
    quotaBytes: 0,
  });
  const [refreshTick, setRefreshTick] = useState(0);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);

  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : 'Unknown';
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 0 : 0;
  const deviceMemoryGb = probeBrowserMemoryGb();
  const graphicsPref = loadGraphicsPreference();
  const screenInfo =
    typeof window !== 'undefined'
      ? `${window.innerWidth} × ${window.innerHeight} (DPR ${window.devicePixelRatio || 1})`
      : 'N/A';

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const gpuProbe = useMemo(() => probeBrowserGpu(), [refreshTick]);

  const loadStorage = useCallback(async () => {
    const est = await probeBrowserStorage();
    setStorage(est);
  }, []);

  useEffect(() => {
    void loadStorage();
  }, [loadStorage, refreshTick]);

  const storagePercent =
    storage.supported && storage.quotaBytes > 0
      ? Math.min(100, Math.round((storage.usageBytes / storage.quotaBytes) * 1000) / 10)
      : 0;

  const runtimeArch = useMemo(() => detectActualRuntimeArchitecture(), []);
  const targetCompatibility = evaluateDeviceCompatibility({
    sdkInt: runtimeArch.androidApiLevel > 0 ? runtimeArch.androidApiLevel : 29,
    supportedAbis:
      runtimeArch.supportedAbis.length > 0
        ? runtimeArch.supportedAbis
        : [runtimeArch.activeAbi],
    totalRamMb: deviceMemoryGb ? Math.round(deviceMemoryGb * 1024) : 4096,
    availableStorageMb:
      storage.supported && storage.quotaBytes > 0
        ? Math.max(0, Math.round((storage.quotaBytes - storage.usageBytes) / (1024 * 1024)))
        : 2048,
    gpuConfirmed: gpuProbe.apiDetected !== 'Unavailable',
    gpuSummary:
      gpuProbe.apiDetected !== 'Unavailable'
        ? `WebGL host: ${gpuProbe.apiDetected} (${gpuProbe.renderer}) · Driver Vulkan/GLES native tetap wajib diuji di Android ${runtimeArch.shortLabel}.`
        : 'Tidak ada GPU terdeteksi pada host browser.',
  });

  const handleCopyReport = async () => {
    const lines = [
      '=== NEXORA System Diagnostic Report ===',
      `Target Android   : ${runtimeArch.bottomBarLabel} · Target SDK 35`,
      `Active Manifest  : ${runtimeArch.manifestFileName}`,
      `Repo Size        : ${stats.fileCount} files · ${stats.moduleCount} modules · ${stats.totalLines} lines`,
      `Graphics Pref    : ${graphicsPref}`,
      `Host Viewport    : ${screenInfo}`,
      `Host CPU Cores   : ${cores || 'N/A'}`,
      `Host RAM         : ${deviceMemoryGb ? `~${deviceMemoryGb} GB (navigator.deviceMemory)` : 'Tidak diekspos browser'}`,
      `Host Storage     : ${storage.supported ? `${formatBytesHuman(storage.usageBytes)} / ${formatBytesHuman(storage.quotaBytes)}` : 'navigator.storage.estimate() tidak didukung'}`,
      `Host GPU (WebGL) : ${gpuProbe.apiDetected} · ${gpuProbe.vendor} · ${gpuProbe.renderer}`,
      `User Agent       : ${ua}`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join('\n'));
      setCopiedMsg('Laporan diagnostik sistem disalin.');
    } catch {
      setCopiedMsg('Clipboard tidak tersedia pada konteks ini.');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-5 space-y-5 bg-white dark:bg-slate-950 nexora-scrollbar">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            System Information &amp; Compatibility Gate
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Diagnostik jujur perangkat host browser dan kontrak verifikasi Android {runtimeArch.shortLabel} (CPU ABI, RAM, storage StatFs, GPU).
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleCopyReport}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <Copy className="w-3.5 h-3.5" />
            Salin Laporan
          </button>
          <button
            type="button"
            onClick={() => {
              setRefreshTick((t) => t + 1);
              setCopiedMsg('Diagnostik diperbarui.');
            }}
            className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Segarkan
          </button>
        </div>
      </div>

      {copiedMsg && (
        <p className="text-[11px] text-blue-600 dark:text-blue-400">{copiedMsg}</p>
      )}

      {/* Host Preview Browser Diagnostics */}
      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Diagnostik Host Browser Saat Ini
        </h4>
        <dl className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">CPU Logical Cores</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {cores || 'Tidak diekspos'}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">RAM (deviceMemory)</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {deviceMemoryGb ? `~${deviceMemoryGb} GB` : 'Tidak diekspos browser'}
            </dd>
          </div>
          <div className="px-4 py-2.5 space-y-1.5">
            <div className="flex justify-between gap-4">
              <dt className="text-slate-500">Storage Quota (Browser)</dt>
              <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
                {storage.supported
                  ? `${formatBytesHuman(storage.usageBytes)} / ${formatBytesHuman(storage.quotaBytes)}`
                  : 'Tidak didukung'}
              </dd>
            </div>
            {storage.supported && (
              <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-blue-600 rounded-full transition-all"
                  style={{ width: `${Math.max(1, storagePercent)}%` }}
                />
              </div>
            )}
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Viewport &amp; DPR</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">{screenInfo}</dd>
          </div>
          <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
            <dt className="text-slate-500 shrink-0">GPU Host (WebGL)</dt>
            <dd className="font-mono sm:text-right text-slate-900 dark:text-slate-100 break-words">
              {gpuProbe.apiDetected} · {gpuProbe.renderer}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex flex-col gap-1">
            <dt className="text-slate-500">User Agent</dt>
            <dd className="font-mono text-[11px] text-slate-700 dark:text-slate-300 break-all">
              {ua}
            </dd>
          </div>
        </dl>
      </section>

      {/* Target Android Spec */}
      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Target Spesifikasi NEXORA Android
        </h4>
        <dl className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Minimum / Target SDK</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100">API 29 (Android 10+) / API 35</dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">ABI Policy</dt>
            <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {runtimeArch.activeAbi} ({runtimeArch.shortLabel})
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Stack Native</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100">
              C++20 · NDK r27c · CMake 3.22.1 · JNI
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">UI &amp; Data Stack</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100">
              Kotlin 2.0 · Compose · Room v3 · DataStore
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Preferensi GPU Tersimpan</dt>
            <dd className="font-mono text-slate-900 dark:text-slate-100">{graphicsPref}</dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Ukuran Repositori Source</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {stats.fileCount} files · {stats.moduleCount} modules · {stats.totalLines.toLocaleString('id-ID')} lines
            </dd>
          </div>
        </dl>
      </section>

      {/* Compatibility Gate Preview */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Kriteria Uji Kompatibilitas Perangkat (Android)
          </h4>
          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400">
            {targetCompatibility.allRequiredPassed ? 'Policy Baseline Siap' : 'Perlu Peninjauan'}
          </span>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          {targetCompatibility.checks.map((check) => (
            <div key={check.id} className="px-4 py-2.5 flex items-start gap-2.5">
              {check.status === 'PASS' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              ) : check.status === 'WARN' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0 flex-1">
                <div className="font-medium text-slate-900 dark:text-slate-100">{check.label}</div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                  {check.detail}
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>

      {onOpenSourceFile && (
        <section className="pt-2 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-1.5">
          {SOURCE_LINKS.map((link) => (
            <button
              key={link.path}
              type="button"
              onClick={() => onOpenSourceFile(link.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              {link.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
