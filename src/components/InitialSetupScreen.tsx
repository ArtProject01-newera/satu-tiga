import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  HardDrive,
  Layers,
  Loader2,
  MemoryStick,
  Monitor,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Wrench,
  XCircle,
} from 'lucide-react';
import { NexoraLogo } from './NexoraLogo';
import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from '../utils/applicationLaunchManager';
import { formatBytes } from '../utils/cryptoAndApk';
import {
  evaluateBuiltInCatalogReadiness,
  selectAutoGraphicsBackend,
} from '../utils/builtInRuntimeCatalog';
import {
  INITIAL_SETUP_STAGES,
  buildSetupComponentRows,
  categorizeSetupError,
  formatDownloadSpeed,
  mapNativeStateToFirstLaunchStatus,
  saveFirstLaunchMemory,
  type FirstLaunchMemory,
  type FirstLaunchStatus,
  type SetupErrorInfo,
  type SetupStageItem,
} from '../utils/firstLaunchSetup';
import { probeBrowserGpu } from '../utils/gpuProbe';
import {
  runHostPreflight,
  type HostPreflightReport,
} from '../utils/runtimeInstallerEngine';

interface InitialSetupScreenProps {
  wallpaperSrc: string;
  memory: FirstLaunchMemory;
  onUpdateMemory: (next: FirstLaunchMemory) => void;
  onEnterDesktopVerified: () => void;
  onPreviewDesktopWithoutEngine: () => void;
}

const STATUS_BADGE: Record<FirstLaunchStatus, { label: string; cls: string }> = {
  NOT_INSTALLED: {
    label: 'NOT_INSTALLED',
    cls: 'bg-slate-500/20 text-slate-100 border-white/20',
  },
  DOWNLOADING: {
    label: 'DOWNLOADING',
    cls: 'bg-sky-500/25 text-sky-100 border-sky-300/45',
  },
  INSTALLING: {
    label: 'INSTALLING',
    cls: 'bg-indigo-500/25 text-indigo-100 border-indigo-300/45',
  },
  VERIFYING: {
    label: 'VERIFYING',
    cls: 'bg-violet-500/25 text-violet-100 border-violet-300/45',
  },
  INSTALLED: {
    label: 'INSTALLED',
    cls: 'bg-emerald-500/25 text-emerald-100 border-emerald-300/45',
  },
  FAILED: {
    label: 'FAILED',
    cls: 'bg-amber-500/25 text-amber-100 border-amber-300/45',
  },
};

export function InitialSetupScreen({
  wallpaperSrc,
  memory,
  onUpdateMemory,
  onEnterDesktopVerified,
  onPreviewDesktopWithoutEngine,
}: InitialSetupScreenProps) {
  const gpu = useMemo(() => probeBrowserGpu(), []);
  const autoGpu = useMemo(() => selectAutoGraphicsBackend(gpu), [gpu]);
  const readiness = useMemo(() => evaluateBuiltInCatalogReadiness(), []);

  const [preflight, setPreflight] = useState<HostPreflightReport | null>(null);
  const [deviceReport, setDeviceReport] = useState<NativeRuntimeDeviceReport | null>(null);
  const [snapshot, setSnapshot] = useState<NativeRuntimeSnapshot | null>(null);
  const [stages, setStages] = useState<SetupStageItem[]>(() =>
    INITIAL_SETUP_STAGES.map((s) => ({ ...s }))
  );
  const [busy, setBusy] = useState(false);
  const [errorInfo, setErrorInfo] = useState<SetupErrorInfo | null>(memory.lastError);
  const [downloadSpeedBps, setDownloadSpeedBps] = useState(0);

  const isNativeAndroid =
    typeof window !== 'undefined' &&
    typeof window.NexoraAndroidBridge?.installBuiltInRuntime === 'function';

  const commitMemory = (patch: Partial<FirstLaunchMemory>) => {
    const next: FirstLaunchMemory = {
      ...memory,
      ...patch,
      lastCheckedIso: new Date().toISOString(),
    };
    saveFirstLaunchMemory(next);
    onUpdateMemory(next);
  };

  const setStage = (
    id: number,
    status: SetupStageItem['status'],
    detail: string
  ) => {
    setStages((prev) => prev.map((s) => (s.id === id ? { ...s, status, detail } : s)));
  };

  useEffect(() => {
    let cancelled = false;
    let lastBytes = 0;
    let lastTime = Date.now();

    const applySnapshot = (snap: NativeRuntimeSnapshot) => {
      setSnapshot(snap);
      const now = Date.now();
      const dt = Math.max(0.1, (now - lastTime) / 1000);
      const delta = snap.downloadedBytes - lastBytes;
      if (delta > 0 && snap.state === 'DOWNLOADING') {
        setDownloadSpeedBps(delta / dt);
      } else if (snap.state !== 'DOWNLOADING') {
        setDownloadSpeedBps(0);
      }
      lastBytes = snap.downloadedBytes;
      lastTime = now;

      const mapped = mapNativeStateToFirstLaunchStatus(
        snap.state,
        snap.verifiedComponentIds?.length ?? 0
      );
      const running =
        mapped === 'DOWNLOADING' || mapped === 'INSTALLING' || mapped === 'VERIFYING';
      setBusy(running);

      if (mapped === 'INSTALLED' && snap.canOpenRuntime) {
        setErrorInfo(null);
        setStages(INITIAL_SETUP_STAGES.map((s) => ({ ...s, status: 'completed', detail: 'Terverifikasi' })));
        commitMemory({
          status: 'INSTALLED',
          setupCompleted: true,
          verifiedComponentIds: snap.verifiedComponentIds,
          activeStageIndex: 8,
          lastError: null,
        });
        onEnterDesktopVerified();
      } else if (mapped === 'FAILED') {
        const categorized = categorizeSetupError(snap.message || 'Komponen runtime belum lengkap.');
        setErrorInfo(categorized);
        commitMemory({
          status: 'FAILED',
          setupCompleted: false,
          verifiedComponentIds: snap.verifiedComponentIds ?? [],
          lastError: categorized,
        });
      } else {
        commitMemory({
          status: mapped,
          setupCompleted: false,
          verifiedComponentIds: snap.verifiedComponentIds ?? [],
        });
      }
    };

    if (typeof window !== 'undefined' && window.NexoraAndroidBridge) {
      const bridge = window.NexoraAndroidBridge;
      if (bridge.getRuntimeDeviceReportJson) {
        try {
          const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson()) as NativeRuntimeDeviceReport;
          if (parsed && typeof parsed.sdkInt === 'number') setDeviceReport(parsed);
        } catch {
          // ignore malformed JSON
        }
      }
      if (bridge.getRuntimeSnapshotJson) {
        try {
          const parsed = JSON.parse(bridge.getRuntimeSnapshotJson()) as NativeRuntimeSnapshot;
          if (parsed && typeof parsed.state === 'string') applySnapshot(parsed);
        } catch {
          // ignore malformed JSON
        }
      }
    }

    void runHostPreflight().then((report) => {
      if (cancelled) return;
      setPreflight(report);
      setStage(
        1,
        'completed',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} · ${report.abiDetected}`
          : `${report.platform} · ${report.abiDetected}`
      );
    });

    const handleRuntimeEvent = (event: Event) => {
      const detail = (event as CustomEvent<NativeRuntimeSnapshot>).detail;
      if (detail && typeof detail.state === 'string') {
        applySnapshot(detail);
      }
    };
    window.addEventListener('nexora:runtime-state', handleRuntimeEvent);
    return () => {
      cancelled = true;
      window.removeEventListener('nexora:runtime-state', handleRuntimeEvent);
    };
  }, []);

  const handleDownloadAndInstall = async (mode: 'install' | 'repair' | 'update' = 'install') => {
    setErrorInfo(null);
    setStages(INITIAL_SETUP_STAGES.map((s) => ({ ...s })));
    setBusy(true);

    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge) {
      const started =
        mode === 'repair'
          ? bridge.repairBuiltInRuntime?.()
          : mode === 'update'
            ? bridge.updateBuiltInRuntime?.()
            : bridge.installBuiltInRuntime?.();
      if (started) {
        commitMemory({ status: 'DOWNLOADING', lastError: null, activeStageIndex: 2 });
        return;
      }
    }

    try {
      setStage(1, 'running', 'Memeriksa spesifikasi perangkat...');
      const report = await runHostPreflight();
      setPreflight(report);
      const deviceOk = report.isAndroid
        ? (report.androidVersion ?? 0) >= 10 && report.isArm64
        : report.isArm64;
      setStage(
        1,
        deviceOk ? 'completed' : 'blocked',
        report.isAndroid
          ? `Android ${report.androidVersion ?? '?'} · ${report.abiDetected} · ${autoGpu.selectedBackend}`
          : `Host Preview (${report.platform}) · ${report.abiDetected}`
      );

      if (!readiness.allRequiredBundled) {
        const msg = readiness.reason;
        const categorized = categorizeSetupError(msg);
        setStage(2, 'blocked', 'Artefak Wine ARM64 resmi belum tersedia di repositori.');
        setStage(3, 'blocked', 'Artefak Box64 ARM64 resmi belum tersedia di repositori.');
        setStage(4, autoGpu.selectedBackend ? 'completed' : 'blocked', `Backend host: ${autoGpu.selectedBackend}`);
        setStage(5, 'pending', 'Menunggu komponen inti terunduh.');
        setStage(6, 'pending', 'Verifikasi SHA-256 menunggu artefak resmi.');
        setStage(7, 'pending', 'Inisialisasi NEXORA ditahan sampai seluruh verifikasi lulus.');
        setStage(8, 'blocked', 'Belum selesai — status INSTALLED tidak dipalsukan.');
        setErrorInfo(categorized);
        commitMemory({
          status: 'FAILED',
          setupCompleted: false,
          verifiedComponentIds: [],
          activeStageIndex: 2,
          lastError: categorized,
        });
        return;
      }

      setStage(2, 'completed', 'Wine ARM64 tersedia');
      setStage(3, 'completed', 'Box64 ARM64 tersedia');
      setStage(4, 'completed', autoGpu.selectedBackend);
      setStage(5, 'blocked', 'Eksekusi ELF64 native hanya tersedia di APK Android 10+ arm64-v8a.');
      const categorized = categorizeSetupError(
        'Web browser preview tidak dapat mengeksekusi binary ARM64 Linux/Android secara native.'
      );
      setErrorInfo(categorized);
      commitMemory({
        status: 'FAILED',
        setupCompleted: false,
        lastError: categorized,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Gagal menjalankan pemeriksaan instalasi.';
      const categorized = categorizeSetupError(msg);
      setErrorInfo(categorized);
      commitMemory({ status: 'FAILED', setupCompleted: false, lastError: categorized });
    } finally {
      setBusy(false);
    }
  };

  const selectedGraphicsLabel =
    snapshot?.selectedGraphics || deviceReport?.selectedGraphics || autoGpu.selectedBackend;
  const dxvkSupported = Boolean(deviceReport?.dxvkAllowed ?? autoGpu.dxvkEligible);

  const componentRows = useMemo(
    () =>
      buildSetupComponentRows({
        verifiedIds: snapshot?.verifiedComponentIds ?? memory.verifiedComponentIds,
        failedIds: snapshot?.failedComponentIds ?? [],
        activeComponentId: snapshot?.activeComponentId,
        activePhase: snapshot?.activePhase,
        dxvkSupported,
        selectedGraphicsLabel,
      }),
    [snapshot, memory.verifiedComponentIds, dxvkSupported, selectedGraphicsLabel]
  );

  const effectiveStatus: FirstLaunchStatus = snapshot
    ? mapNativeStateToFirstLaunchStatus(snapshot.state, snapshot.verifiedComponentIds?.length ?? 0)
    : memory.status;
  const statusMeta = STATUS_BADGE[effectiveStatus];
  const progressPercent = Math.max(0, Math.min(100, Number(snapshot?.progressPercent) || 0));

  const deviceCards = [
    {
      label: 'Android Version',
      icon: Smartphone,
      value: deviceReport
        ? `Android API ${deviceReport.sdkInt}`
        : preflight?.isAndroid
          ? `Android ${preflight.androidVersion ?? '?'}`
          : 'Web Preview',
    },
    {
      label: 'CPU & ARM64-v8a',
      icon: Cpu,
      value: deviceReport?.supportedAbis?.includes('arm64-v8a')
        ? 'arm64-v8a (OK)'
        : preflight?.isArm64
          ? `${preflight.abiDetected} (Hint)`
          : deviceReport?.primaryAbi || preflight?.abiDetected || 'Memindai...',
    },
    {
      label: 'RAM Tersedia',
      icon: MemoryStick,
      value: deviceReport?.totalRamBytes
        ? formatBytes(deviceReport.totalRamBytes)
        : preflight?.memoryGb
          ? `~${preflight.memoryGb.toFixed(1)} GB`
          : 'Host-managed',
    },
    {
      label: 'GPU & Backend',
      icon: Monitor,
      value: deviceReport?.gpuRenderer || autoGpu.vendorDetected,
    },
    {
      label: 'Vulkan Support',
      icon: Layers,
      value: deviceReport
        ? deviceReport.vulkanVersionRaw > 0
          ? 'Tersedia'
          : 'Tidak tersedia'
        : 'Tidak terekspos',
    },
    {
      label: 'OpenGL ES',
      icon: Sparkles,
      value: deviceReport?.glesVersion || gpu.apiDetected,
    },
    {
      label: 'Storage Kosong',
      icon: HardDrive,
      value: deviceReport?.availableStorageBytes
        ? formatBytes(deviceReport.availableStorageBytes)
        : preflight?.storage.supported
          ? `~${formatBytes(Math.max(0, preflight.storage.quotaBytes - preflight.storage.usageBytes))}`
          : 'Host-managed',
    },
    {
      label: 'Backend Terpilih',
      icon: ShieldCheck,
      value: selectedGraphicsLabel,
    },
  ];

  return (
    <div className="fixed inset-0 z-[9990] flex items-center justify-center p-3 sm:p-6 overflow-y-auto bg-[#04091a]">
      {/* Wallpaper Backdrop */}
      <img
        src={wallpaperSrc}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="fixed inset-0 w-full h-full object-cover opacity-35 scale-105 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="fixed inset-0 bg-gradient-to-br from-[#04091a]/88 via-[#071130]/82 to-[#0b1538]/92 backdrop-blur-xl pointer-events-none"
      />

      {/* Windows 11 Premium Setup Window */}
      <div className="relative w-full max-w-5xl rounded-3xl border border-indigo-200/20 bg-[#08122f]/80 backdrop-blur-2xl shadow-[0_32px_80px_rgba(0,0,0,0.65)] text-white overflow-hidden my-auto">
        {/* Top Brand & Header Bar */}
        <div className="px-6 sm:px-8 pt-6 pb-5 border-b border-white/10 bg-gradient-to-r from-sky-500/12 via-blue-600/10 to-violet-600/15">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500 via-blue-600 to-violet-600 border border-sky-200/35 shadow-[0_8px_24px_rgba(59,130,246,0.4)] flex items-center justify-center shrink-0">
                <NexoraLogo className="w-7 h-7" />
              </div>
              <div className="min-w-0">
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                  NEXORA INITIAL SETUP
                </h1>
                <p className="text-xs sm:text-sm text-sky-100/80 mt-0.5">
                  Prepare your device for the NEXORA Windows Environment.
                </p>
              </div>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg border font-mono text-[11px] font-semibold tracking-wide whitespace-nowrap ${statusMeta.cls}`}
            >
              {statusMeta.label}
            </span>
          </div>

          {/* Real Progress Strip */}
          <div className="mt-5 space-y-1.5">
            <div className="flex items-center justify-between text-[11.5px] font-mono text-sky-100/85 tabular-nums">
              <span>
                {busy && snapshot?.activeComponentId
                  ? `${snapshot.activeComponentId} — ${snapshot.activePhase || 'Memproses...'}`
                  : snapshot?.totalBytes
                    ? `${formatBytes(snapshot.downloadedBytes)} / ${formatBytes(snapshot.totalBytes)}`
                    : `${snapshot?.verifiedComponentIds?.length ?? 0} komponen inti terverifikasi`}
              </span>
              <span className="flex items-center gap-3">
                {busy && downloadSpeedBps > 0 && (
                  <span className="text-sky-300">{formatDownloadSpeed(downloadSpeedBps)}</span>
                )}
                <span className="font-semibold text-white">{progressPercent}%</span>
              </span>
            </div>
            <div className="h-2 rounded-full bg-white/12 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  effectiveStatus === 'INSTALLED'
                    ? 'bg-emerald-400'
                    : effectiveStatus === 'FAILED'
                      ? 'bg-amber-400'
                      : 'bg-gradient-to-r from-sky-400 via-blue-500 to-violet-500'
                }`}
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="p-6 sm:p-8 grid grid-cols-1 lg:grid-cols-12 gap-6 max-h-[62vh] overflow-y-auto nexora-scrollbar">
          {/* Left: Device Detection + 8-Stage Progress */}
          <div className="lg:col-span-5 space-y-5">
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-200/80">
                Deteksi Perangkat Otomatis
              </h2>
              <div className="grid grid-cols-2 gap-2">
                {deviceCards.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2.5 flex items-center gap-2.5 min-w-0"
                    >
                      <Icon className="w-4 h-4 text-sky-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-[10px] text-slate-300/80 truncate">{item.label}</div>
                        <div className="text-[11.5px] font-medium text-white truncate">
                          {item.value}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-200/80">
                Tahapan Instalasi (8 Langkah)
              </h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] divide-y divide-white/[0.07]">
                {stages.map((stage) => (
                  <div key={stage.id} className="px-3.5 py-2.5 flex items-start gap-2.5 text-xs">
                    <span className="mt-0.5 shrink-0">
                      {stage.status === 'completed' && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      )}
                      {stage.status === 'running' && (
                        <Loader2 className="w-3.5 h-3.5 text-sky-400 animate-spin" />
                      )}
                      {stage.status === 'blocked' && (
                        <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {stage.status === 'failed' && (
                        <XCircle className="w-3.5 h-3.5 text-rose-400" />
                      )}
                      {stage.status === 'pending' && (
                        <span className="w-3.5 h-3.5 rounded-full border border-white/30 inline-block" />
                      )}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-medium text-white">
                        {stage.id}. {stage.label}
                      </div>
                      <div className="text-[10.5px] text-slate-300/75 leading-snug">
                        {stage.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right: Runtime Components + Error Recovery */}
          <div className="lg:col-span-7 space-y-4">
            <section className="space-y-2.5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-200/80">
                Komponen NEXORA Windows Engine
              </h2>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] divide-y divide-white/[0.08]">
                {componentRows.map((comp) => (
                  <div key={comp.id} className="p-3.5 sm:px-4 space-y-1.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <span className="font-semibold text-white">{comp.displayName}</span>
                        <span className="ml-2 text-[10.5px] font-mono text-slate-300/75">
                          v{comp.version} · {comp.sizeBytes ? formatBytes(comp.sizeBytes) : 'Ukuran belum tersedia'}
                        </span>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded-md border font-mono text-[10px] font-semibold whitespace-nowrap ${
                          comp.installStatus === 'Terpasang'
                            ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                            : comp.installStatus === 'Gagal'
                              ? 'bg-rose-500/20 text-rose-200 border-rose-400/35'
                              : 'bg-white/10 text-slate-200 border-white/15'
                        }`}
                      >
                        {comp.installStatus}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 text-[10.5px] text-slate-300/80 font-mono">
                      <span>Download: {comp.downloadStatus}</span>
                      <span>Verifikasi: {comp.verifyStatus}</span>
                      <span>{comp.required ? 'Inti' : 'Opsional'}</span>
                    </div>
                    <p className="text-[11px] text-slate-300/70 leading-relaxed">{comp.note}</p>
                  </div>
                ))}
              </div>
            </section>

            {errorInfo && (
              <div className="rounded-2xl border border-amber-400/35 bg-amber-500/12 p-4 space-y-1.5 text-xs text-amber-50">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                  <span>{errorInfo.title}</span>
                  <span className="ml-auto font-mono text-[10px] text-amber-200/80">
                    {errorInfo.code}
                  </span>
                </div>
                <p className="text-[11.5px] text-amber-100/90 leading-relaxed">
                  {errorInfo.message}
                </p>
                <p className="text-[11px] text-amber-200/90 pt-1 border-t border-amber-300/20">
                  <strong>Solusi:</strong> {errorInfo.solution}
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Footer Primary CTA Bar */}
        <div className="px-6 sm:px-8 py-4 border-t border-white/10 bg-[#050c24]/85 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleDownloadAndInstall('install')}
              className="artdesk-btn-primary h-10.5 px-6 rounded-xl text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              {busy ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              {busy ? 'MEMASANG...' : 'DOWNLOAD & INSTALL'}
            </button>

            {effectiveStatus === 'FAILED' && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadAndInstall('repair')}
                  className="artdesk-btn-secondary h-10.5 px-4 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <Wrench className="w-3.5 h-3.5" />
                  Repair
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDownloadAndInstall('update')}
                  className="artdesk-btn-secondary h-10.5 px-4 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Check Updates
                </button>
              </>
            )}
          </div>

          {!isNativeAndroid && (
            <button
              type="button"
              onClick={onPreviewDesktopWithoutEngine}
              className="text-[11.5px] font-medium text-sky-200/80 hover:text-white underline-offset-4 hover:underline cursor-pointer"
            >
              Buka Pratinjau Desktop (tanpa Windows Engine)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
