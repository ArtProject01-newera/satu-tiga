import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Box,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileCode2,
  FolderOpen,
  FileUp,
  Minus,
  Play,
  RefreshCw,
  Settings,
  ShieldCheck,
  Terminal,
  X,
  XCircle,
} from 'lucide-react';
import { formatBytes } from '../../utils/cryptoAndApk';
import {
  cancelSafStagingViaBridge,
  cancelWindowsPackageExecution,
  createInstallId,
  defaultAlternativesForBlockCode,
  defaultMessageForBlockCode,
  executeWindowsPackageViaBridge,
  getNativeSafBridgeCapabilities,
  registerInstalledWindowsApp,
  revalidateWindowsInstallAttempt,
  stageWindowsPackageViaBridge,
  startWindowsPackageInstallAsyncViaBridge,
  type InstalledWindowsApp,
  type WindowsBlockCode,
  type WindowsInstallEvent,
  type WindowsInstallMode,
  type WindowsPackageInspection,
} from '../../utils/windowsInstaller';

interface WindowsInstallerModalProps {
  inspection: WindowsPackageInspection | null;
  initialMode?: WindowsInstallMode;
  onClose: () => void;
  onOpenRuntimeManager?: () => void;
  onDownloadCopy?: (inspection: WindowsPackageInspection) => void;
  onInstalledApp?: (app: InstalledWindowsApp) => void;
  onPickFile?: () => void;
  onOpenFolder?: () => void;
  stagingNotice?: string | null;
  onNotify?: (title: string, message: string) => void;
}

export function WindowsInstallerModal({
  inspection,
  initialMode,
  onClose,
  onOpenRuntimeManager,
  onDownloadCopy,
  onInstalledApp,
  onPickFile,
  onOpenFolder,
  stagingNotice,
  onNotify,
}: WindowsInstallerModalProps) {
  const [minimized, setMinimized] = useState(false);
  const [showLogs, setShowLogs] = useState(false);
  const [session, setSession] = useState<WindowsInstallEvent | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [stagingMessage, setStagingMessage] = useState<string | null>(null);

  const defaultMode: WindowsInstallMode = useMemo(() => {
    if (initialMode) return initialMode;
    return inspection?.isInstaller ? 'install' : 'run';
  }, [initialMode, inspection?.isInstaller]);

  useEffect(() => {
    setSession(null);
    setMinimized(false);
    setShowLogs(false);
    setIsProcessing(false);
    setStagingMessage(inspection?.sourceUri || inspection?.stagedPath ? 'File siap dibuka.' : 'File berhasil dipilih.');
  }, [inspection?.filePath, inspection?.fileName, inspection?.sourceUri, inspection?.stagedPath]);

  useEffect(() => {
    if (typeof window === 'undefined' || !inspection) return;
    const onWinEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const evInstallId = typeof detail.installId === 'string' ? detail.installId : '';
      if (!evInstallId) return;
      setSession((prev) => {
        if (!prev || prev.installId !== evInstallId) return prev;
        const rawStatus = typeof detail.status === 'string' ? detail.status : prev.status;
        const copied = typeof detail.bytesCopied === 'number' ? detail.bytesCopied : null;
        const total = typeof detail.totalBytes === 'number' ? detail.totalBytes : null;
        const pct = typeof detail.percent === 'number' ? detail.percent : null;
        const nextCopyProgress =
          copied !== null
            ? {
                copiedBytes: copied,
                totalBytes: total ?? 0,
                percent: pct !== null && pct >= 0 ? Math.min(100, pct) : -1,
              }
            : rawStatus === 'staging'
              ? prev.copyProgress
              : null;

        let nextLogs = prev.logs;
        if (typeof detail.logLine === 'string' && detail.logLine.trim()) {
          nextLogs = [...prev.logs, detail.logLine].slice(-200);
        } else if (Array.isArray(detail.logs)) {
          const arr = detail.logs.filter((l): l is string => typeof l === 'string');
          if (arr.length > 0) nextLogs = arr;
        }

        const reasons = Array.isArray(detail.reasons)
          ? detail.reasons.filter((r): r is string => typeof r === 'string')
          : prev.errorReasons;
        const alts = Array.isArray(detail.alternatives)
          ? detail.alternatives.filter((a): a is string => typeof a === 'string')
          : prev.alternatives;
        const blockCode = (detail.blockCode as WindowsBlockCode | undefined) ?? prev.blockCode;
        const exitCode = typeof detail.exitCode === 'number' ? detail.exitCode : prev.exitCode;
        const pid = typeof detail.pid === 'number' ? detail.pid : prev.pid;

        if (rawStatus === 'installed') {
          setIsProcessing(false);
          setStagingMessage('Instalasi selesai.');
          const installPath =
            typeof detail.installPath === 'string' ? detail.installPath : inspection.filePath;
          const containerId =
            typeof detail.containerId === 'string' ? detail.containerId : 'default';
          const installedApp = registerInstalledWindowsApp(inspection, installPath, containerId);
          onInstalledApp?.(installedApp);
          onNotify?.('Instalasi Selesai', `${inspection.fileName} berhasil dipasang.`);
          return {
            ...prev,
            status: 'succeeded',
            phaseLabel: 'Instalasi Selesai',
            message:
              typeof detail.message === 'string'
                ? detail.message
                : 'Proses Wine selesai dengan exit code 0.',
            exitCode: exitCode ?? 0,
            logs: nextLogs,
            copyProgress: null,
            installedApp,
            finishedAtMs: Date.now(),
          };
        }
        if (rawStatus === 'running') {
          setIsProcessing(false);
          setStagingMessage('Aplikasi berjalan di Wine.');
          return {
            ...prev,
            status: 'running',
            phaseLabel: 'Berjalan di Wine Runtime',
            message:
              typeof detail.message === 'string'
                ? detail.message
                : 'Aplikasi Windows berjalan melalui Wine runtime.',
            pid,
            logs: nextLogs,
            copyProgress: null,
          };
        }
        if (rawStatus === 'cancelled') {
          setIsProcessing(false);
          setStagingMessage('Dibatalkan.');
          return {
            ...prev,
            status: 'cancelled',
            phaseLabel: 'Dibatalkan',
            message:
              typeof detail.message === 'string'
                ? detail.message
                : 'Proses dibatalkan oleh pengguna.',
            logs: nextLogs,
            copyProgress: null,
            finishedAtMs: Date.now(),
          };
        }
        if (rawStatus === 'failed') {
          onNotify?.('Instalasi Gagal', typeof detail.message === 'string' ? detail.message : 'Proses instalasi Wine tidak selesai.');
          setIsProcessing(false);
          setShowLogs(true);
          setStagingMessage('Instalasi gagal.');
          return {
            ...prev,
            status: 'failed',
            phaseLabel: 'Proses Wine Gagal',
            message: reasons[0] || 'Proses Wine berhenti dengan error.',
            exitCode,
            logs: nextLogs,
            errorReasons: reasons,
            alternatives: alts,
            copyProgress: null,
            finishedAtMs: Date.now(),
          };
        }
        if (rawStatus === 'blocked') {
          setIsProcessing(false);
          setShowLogs(true);
          const friendly = blockCode ? defaultMessageForBlockCode(blockCode) : 'Diblokir Runtime';
          setStagingMessage(friendly);
          return {
            ...prev,
            status: 'blocked',
            blockCode,
            phaseLabel: friendly,
            message: reasons[0] || friendly,
            logs: nextLogs,
            errorReasons: reasons.length > 0 ? reasons : [friendly],
            alternatives:
              alts.length > 0 ? alts : blockCode ? defaultAlternativesForBlockCode(blockCode) : [],
            copyProgress: null,
            finishedAtMs: Date.now(),
          };
        }

        const nextPhase =
          typeof detail.phaseLabel === 'string' && detail.phaseLabel
            ? detail.phaseLabel
            : rawStatus === 'staging'
              ? 'Sedang menyalin file.'
              : 'Menjalankan Wine...';
        setStagingMessage(nextPhase);
        return {
          ...prev,
          status: rawStatus === 'staging' ? 'staging' : 'installing',
          phaseLabel: nextPhase,
          message: typeof detail.message === 'string' ? detail.message : prev.message,
          logs: nextLogs,
          copyProgress: nextCopyProgress,
        };
      });
    };
    window.addEventListener('nexora:windows-install-event', onWinEvent);
    return () => window.removeEventListener('nexora:windows-install-event', onWinEvent);
  }, [inspection, onInstalledApp]);

  if (!inspection) return null;

  const canRunDirectly =
    inspection.isExecutable &&
    inspection.compatibilityVerdict === 'READY';

  const status =
    session?.status ??
    (inspection.compatibilityVerdict === 'UNSUPPORTED' ||
    inspection.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE'
      ? 'blocked'
      : 'ready');

  const statusLabel = (() => {
    if (stagingNotice) return stagingNotice;
    if (isProcessing) {
      return stagingMessage || (defaultMode === 'install' ? 'Sedang menyalin file.' : 'Sedang membaca file.');
    }
    if (session) return session.phaseLabel;
    switch (inspection.compatibilityVerdict) {
      case 'READY':
        return inspection.isInstaller
          ? 'File siap dibuka. (Installer Wine)'
          : 'File siap dibuka.';
      case 'MSIEXEC_UNAVAILABLE':
        return 'Fitur msiexec Belum Tersedia';
      case 'NEEDS_RUNTIME':
        return 'Komponen Wine / Box64 Belum Terpasang';
      case 'WEB_PREVIEW':
        return 'Memerlukan APK Android dengan Wine Runtime';
      case 'UNSUPPORTED':
      default:
        return inspection.compatibilityLabel || 'Paket Tidak Kompatibel';
    }
  })();

  const handleStart = (mode: WindowsInstallMode) => {
    const installId = createInstallId();
    setIsProcessing(true);
    setShowLogs(false);
    setStagingMessage('Sedang membaca file.');

    // Prefer non-blocking async native pipeline with throttled copy progress & live Wine logs.
    const asyncStart = startWindowsPackageInstallAsyncViaBridge(inspection, mode, installId);
    if (asyncStart.started) {
      setSession({
        installId,
        status: 'staging',
        phaseLabel: 'Sedang membaca file.',
        message: 'Memvalidasi dan menyalin file melalui Android SAF ke direktori privat NEXORA...',
        logs: ['[SAF] Memulai validasi dan penyalinan file melalui Android SAF...'],
        errorReasons: [],
        alternatives: [],
        copyProgress: { copiedBytes: 0, totalBytes: inspection.sizeBytes || 0, percent: 0 },
        startedAtMs: Date.now(),
      });
      return;
    }

    // Fallback for older APKs or web preview: synchronous staging + execution.
    const safCaps = getNativeSafBridgeCapabilities();
    let activeInspection = inspection;
    const preLogs: string[] = [];

    if (safCaps.canStageDocument && !inspection.stagedPath) {
      setStagingMessage('Sedang menyalin file.');
      const refToStage = inspection.sourceUri || inspection.filePath;
      const staged = stageWindowsPackageViaBridge(refToStage);
      if (!staged.ok && staged.status !== 'unsupported') {
        const blockCode = staged.blockCode ?? 'FILE_ACCESS_DENIED';
        const friendly = staged.message || defaultMessageForBlockCode(blockCode);
        setSession({
          installId,
          status: staged.status === 'cancelled' ? 'cancelled' : 'blocked',
          blockCode,
          phaseLabel: friendly,
          message: friendly,
          logs: [
            '[SAF] Sedang membaca file.',
            '[SAF] Sedang menyalin file.',
            `[SAF] ${friendly}`,
            ...staged.reasons.map((r) => `[DETAIL] ${r}`),
          ],
          errorReasons: staged.reasons.length > 0 ? staged.reasons : [friendly],
          alternatives:
            staged.alternatives.length > 0
              ? staged.alternatives
              : defaultAlternativesForBlockCode(blockCode),
          startedAtMs: Date.now(),
          finishedAtMs: Date.now(),
        });
        setStagingMessage(friendly);
        setIsProcessing(false);
        setShowLogs(true);
        return;
      }
      if (staged.ok && staged.stagedPath) {
        activeInspection = {
          ...inspection,
          stagedPath: staged.stagedPath,
          sourceUri: staged.sourceUri ?? inspection.sourceUri,
        };
        preLogs.push(
          staged.reusedExisting
            ? '[SAF] Salinan internal terverifikasi digunakan ulang (tanpa duplikasi).'
            : '[SAF] File selesai disalin melalui ContentResolver ke direktori internal NEXORA.'
        );
        if (staged.sha256) {
          preLogs.push(`[SAF] SHA-256: ${staged.sha256}`);
        }
        setStagingMessage('File siap dibuka.');
      }
    }

    // Honest state: immediately invoke native runtime bridge; never fake progress ticks
    const result = executeWindowsPackageViaBridge(activeInspection, mode, installId);
    const mergedResult: WindowsInstallEvent =
      preLogs.length > 0
        ? { ...result, logs: [...preLogs, ...result.logs] }
        : result;
    setSession(mergedResult);
    setIsProcessing(false);
    setStagingMessage(
      mergedResult.status === 'succeeded' || mergedResult.status === 'running'
        ? 'File siap dibuka.'
        : mergedResult.phaseLabel
    );
    if (mergedResult.status === 'failed' || mergedResult.status === 'blocked') {
      setShowLogs(false);
    }
    if (mergedResult.status === 'succeeded') {
      if (mergedResult.installedApp && onInstalledApp) {
        onInstalledApp(mergedResult.installedApp);
      }
      onNotify?.('Instalasi Selesai', `${activeInspection.fileName} berhasil dipasang.`);
    } else if (mergedResult.status === 'failed' || mergedResult.status === 'blocked') {
      onNotify?.('Instalasi Belum Berhasil', mergedResult.phaseLabel);
    }
  };

  const handleRetry = () => {
    if (!inspection) return;
    const recheck = revalidateWindowsInstallAttempt(inspection);
    if (!recheck.ok) {
      setSession({
        installId: createInstallId(),
        status: recheck.needsRepick ? 'blocked' : 'blocked',
        blockCode: recheck.blockCode ?? 'FILE_ACCESS_DENIED',
        phaseLabel: recheck.needsRepick ? 'Perlu Pilih Ulang File' : 'Wine Runtime Belum Siap',
        message: recheck.userMessage,
        logs: recheck.logs,
        errorReasons: [recheck.userMessage],
        alternatives: recheck.needsRepick
          ? ['Tekan tombol Pilih File untuk memilih kembali file .exe yang valid.']
          : ['Buka Runtime Manager untuk memeriksa atau memasang Wine Runtime.'],
        startedAtMs: Date.now(),
        finishedAtMs: Date.now(),
      });
      setStagingMessage(recheck.userMessage);
      setShowLogs(false);
      onNotify?.('Perlu Tindakan', recheck.userMessage);
      return;
    }
    // Passed SAF, file, and runtime re-validation — restart cleanly with fresh installId
    setSession(null);
    handleStart(defaultMode);
  };

  const handleCancel = () => {
    if (
      session?.installId &&
      (isProcessing || session.status === 'staging' || session.status === 'installing' || session.status === 'running')
    ) {
      cancelSafStagingViaBridge(session.installId);
      cancelWindowsPackageExecution(session.installId);
      setSession({
        ...session,
        status: 'cancelled',
        phaseLabel: 'Dibatalkan',
        message: 'Permintaan pembatalan dikirim ke proses penyalinan / Wine runtime.',
        logs: [...session.logs, 'CANCEL: Proses dibatalkan oleh pengguna.'],
        copyProgress: null,
        finishedAtMs: Date.now(),
      });
      setIsProcessing(false);
      return;
    }
    onClose();
  };

  const PackageIcon =
    inspection.kind === 'MSI_INSTALLER' || inspection.kind === 'EXE_INSTALLER'
      ? Box
      : inspection.kind === 'BATCH_SCRIPT' || inspection.kind === 'CMD_SCRIPT'
        ? Terminal
        : FileCode2;

  const isMsiexecUnavailable =
    inspection.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE' ||
    session?.blockCode === 'MSIEXEC_UNAVAILABLE';

  const isFileAccessIssue =
    session?.blockCode === 'FILE_ACCESS_DENIED' ||
    session?.blockCode === 'FILE_COPY_FAILED' ||
    session?.blockCode === 'FILE_NOT_FOUND' ||
    session?.blockCode === 'INVALID_EXE' ||
    session?.blockCode === 'INSUFFICIENT_STORAGE';

  const progressColor =
    status === 'succeeded'
      ? 'bg-[#4cc2ff]'
      : isMsiexecUnavailable
        ? 'bg-amber-400'
        : status === 'failed' || status === 'blocked'
          ? 'bg-rose-500'
          : status === 'cancelled'
            ? 'bg-slate-400'
            : status === 'ready'
              ? 'bg-[#4cc2ff]/45'
              : 'bg-[#4cc2ff]';

  const activeIssues =
    session && session.errorReasons.length > 0 ? session.errorReasons : inspection.blockers;
  const activeAlternatives =
    session && session.alternatives.length > 0 ? session.alternatives : inspection.alternatives;

  const architectureDisplay = inspection.msi?.templateRaw
    ? `${inspection.architectureLabel} (Template: ${inspection.msi.templateRaw})`
    : inspection.architectureLabel;

  const formatDisplay =
    inspection.installerFamilyLabel && inspection.installerFamily !== 'UNKNOWN'
      ? `${inspection.kindLabel} · ${inspection.installerFamilyLabel}`
      : inspection.kindLabel;

  if (minimized) {
    return (
      <div className="fixed bottom-16 right-4 z-[9900]">
        <button
          type="button"
          onClick={() => setMinimized(false)}
          className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg bg-[#1f2024] border border-white/15 shadow-2xl text-white text-xs hover:bg-[#282a30] transition-colors"
        >
          <PackageIcon className="w-4 h-4 text-[#4cc2ff]" />
          <span className="font-medium max-w-[180px] truncate">{inspection.appTitle}</span>
          <span className="text-[10px] text-[#7cc4fa]">{statusLabel}</span>
        </button>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-[9850] flex items-center justify-center p-4 bg-black/50 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label={`Windows Installer: ${inspection.appTitle}`}
    >
      <div className="w-full max-w-[560px] max-h-[90vh] flex flex-col rounded-[10px] bg-[#1f2024] border border-white/[0.11] shadow-[0_24px_70px_rgba(0,0,0,0.65)] overflow-hidden text-white animate-nexora-pop">
        {/* Top window controls matching reference aesthetic */}
        <div className="flex items-center justify-end h-8 px-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setMinimized(true)}
            aria-label="Minimize installer"
            className="w-10 h-7 rounded-[4px] flex items-center justify-center text-white/70 hover:text-white hover:bg-white/10 transition-colors"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close installer"
            className="w-10 h-7 rounded-[4px] flex items-center justify-center text-white/70 hover:text-white hover:bg-rose-600 transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Main body */}
        <div className="px-7 pt-1 pb-6 space-y-4 overflow-y-auto nexora-scrollbar">
          {/* App header row */}
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-[10px] bg-[#2a2d35] border border-white/10 flex items-center justify-center shrink-0">
              <PackageIcon className="w-8 h-8 text-[#2f9bff]" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-[20px] font-semibold tracking-tight text-white leading-tight truncate">
                {inspection.appTitle}
              </h2>
              <div className="text-[13px] font-medium text-[#5bb6ff] leading-snug truncate">
                {inspection.publisherLabel}
              </div>
              <div className="text-[12px] text-[#7cc4fa]/85 font-mono leading-snug truncate">
                {inspection.versionLabel} · {inspection.kindLabel}
              </div>
            </div>
          </div>

          {/* Crisp description paragraph */}
          <p className="text-[13px] leading-relaxed text-[#d4d6dc]">
            {inspection.description}
          </p>

          {/* Compact file location & size */}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-mono text-white/55">
            <span className="truncate max-w-full" title={inspection.sourceUri || inspection.filePath}>
              {inspection.sourceUri ? `SAF: ${inspection.fileName}` : inspection.filePath}
            </span>
            <span>{formatBytes(inspection.sizeBytes)}</span>
            {inspection.stagedPath && (
              <span className="text-emerald-300/90">Siap di penyimpanan internal</span>
            )}
          </div>

          {inspection.extensionMismatchNote && (
            <div className="rounded-[6px] bg-amber-500/10 border border-amber-400/30 px-3 py-2 text-[11.5px] text-amber-200 flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <span>{inspection.extensionMismatchNote}</span>
            </div>
          )}

          {/* Validation & Wine Runtime status summary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11.5px]">
            <div className="px-3 py-2 rounded-[7px] bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-white/60 inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#5bb6ff]" />
                Validasi File
              </span>
              <span
                className={`font-medium truncate ${
                  inspection.isExecutable && inspection.sizeBytes > 0
                    ? 'text-emerald-300'
                    : 'text-rose-300'
                }`}
              >
                {inspection.isExecutable && inspection.sizeBytes > 0 ? 'Valid' : 'Tidak Valid'}
              </span>
            </div>
            <div className="px-3 py-2 rounded-[7px] bg-white/[0.04] border border-white/[0.08] flex items-center justify-between gap-2">
              <span className="text-white/60 inline-flex items-center gap-1.5">
                <Settings className="w-3.5 h-3.5 text-[#7cc4fa]" />
                Wine Runtime
              </span>
              <span
                className={`font-medium truncate ${
                  inspection.compatibilityVerdict === 'READY'
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {inspection.compatibilityVerdict === 'READY'
                  ? 'Siap'
                  : inspection.compatibilityVerdict === 'WEB_PREVIEW'
                    ? 'Khusus APK Android'
                    : 'Belum Terpasang'}
              </span>
            </div>
          </div>

          {/* Status line + crisp thin progress bar */}
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[13px] font-semibold text-white">
                {status === 'succeeded' && (
                  <CheckCircle2 className="w-4 h-4 text-[#4cc2ff] shrink-0" />
                )}
                {isMsiexecUnavailable && (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                {!isMsiexecUnavailable && (status === 'failed' || status === 'blocked') && (
                  <XCircle className="w-4 h-4 text-rose-400 shrink-0" />
                )}
                {status === 'cancelled' && (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <span>{statusLabel}</span>
              </div>
              {session?.copyProgress && session.status === 'staging' ? (
                <span className="text-[11px] font-mono text-[#7cc4fa]">
                  {session.copyProgress.percent >= 0 ? `${session.copyProgress.percent}% · ` : ''}
                  {formatBytes(session.copyProgress.copiedBytes)}
                  {session.copyProgress.totalBytes > 0
                    ? ` / ${formatBytes(session.copyProgress.totalBytes)}`
                    : ''}
                </span>
              ) : (
                session?.exitCode !== undefined &&
                session.exitCode !== null && (
                  <span className="text-[11px] font-mono text-white/55">
                    exit {session.exitCode}
                  </span>
                )
              )}
            </div>

            <div className="w-full h-[3px] rounded-full bg-white/15 overflow-hidden">
              {session?.status === 'staging' && session.copyProgress && session.copyProgress.percent >= 0 ? (
                <div
                  className="h-full bg-[#4cc2ff] rounded-full transition-all duration-150"
                  style={{ width: `${Math.max(4, session.copyProgress.percent)}%` }}
                />
              ) : isProcessing || status === 'installing' || status === 'running' || status === 'staging' ? (
                <div className="h-full w-2/5 bg-[#4cc2ff] rounded-full animate-pulse" />
              ) : (
                <div
                  className={`h-full transition-all duration-300 ${progressColor} ${
                    status === 'ready' ? 'w-1/2' : 'w-full'
                  }`}
                />
              )}
            </div>
          </div>

          {/* Structured 5-field diagnostic panel */}
          <div className="rounded-[6px] bg-white/[0.04] border border-white/10 p-3.5 space-y-2.5 text-[12px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <div className="text-[10.5px] uppercase tracking-wider text-white/50">
                  Format File
                </div>
                <div className="font-medium text-white mt-0.5 break-words">
                  {formatDisplay}
                </div>
              </div>
              <div>
                <div className="text-[10.5px] uppercase tracking-wider text-white/50">
                  Arsitektur
                </div>
                <div className="font-medium text-white mt-0.5 break-words">
                  {architectureDisplay}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/[0.08]">
              <div className="text-[10.5px] uppercase tracking-wider text-white/50">
                Status Kompatibilitas
              </div>
              <div
                className={`font-semibold mt-0.5 ${
                  status === 'succeeded' || inspection.compatibilityVerdict === 'READY'
                    ? 'text-[#4cc2ff]'
                    : isMsiexecUnavailable || inspection.compatibilityVerdict === 'NEEDS_RUNTIME' || inspection.compatibilityVerdict === 'WEB_PREVIEW'
                      ? 'text-amber-300'
                      : 'text-rose-300'
                }`}
              >
                {statusLabel}
              </div>
            </div>

            {activeIssues.length > 0 && status !== 'succeeded' && (
              <div className="pt-2 border-t border-white/[0.08] space-y-1">
                <div className="text-[10.5px] uppercase tracking-wider text-amber-300">
                  Penyebab Kegagalan
                </div>
                <ul className="space-y-1 text-[#d4d6dc] list-disc pl-4">
                  {activeIssues.map((reason, idx) => (
                    <li key={idx}>{reason}</li>
                  ))}
                </ul>
              </div>
            )}

            {activeAlternatives.length > 0 && status !== 'succeeded' && (
              <div className="pt-2 border-t border-white/[0.08] space-y-1">
                <div className="text-[10.5px] uppercase tracking-wider text-[#7cc4fa]">
                  Solusi yang Dapat Dilakukan
                </div>
                <ul className="space-y-1 text-[#b8dcf7] list-disc pl-4">
                  {activeAlternatives.map((alt, idx) => (
                    <li key={idx}>{alt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          {/* Expandable command & runtime log */}
          <div className="pt-0.5">
            <button
              type="button"
              onClick={() => setShowLogs((v) => !v)}
              className="inline-flex items-center gap-1 text-[11.5px] text-white/60 hover:text-white/90 transition-colors"
            >
              {showLogs ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
              {showLogs ? 'Sembunyikan Detail Log' : 'Lihat Detail Log'}
            </button>

            {showLogs && (
              <div className="mt-2 rounded-[6px] bg-[#141519] border border-white/10 p-2.5 max-h-48 overflow-y-auto nexora-scrollbar space-y-1 font-mono text-[10.5px] text-white/75">
                <div className="text-white/55 break-all">
                  Sumber: {inspection.sourceUri || inspection.filePath}
                </div>
                <div className="text-white/55 break-all">
                  Staging: {inspection.stagedPath || '(menunggu staging SAF)'}
                </div>
                <div className="text-white/55">
                  Ukuran: {formatBytes(inspection.sizeBytes)} · Arsitektur: {inspection.architectureLabel}
                </div>
                {inspection.commandPreview.length > 0 && (
                  <div className="text-[#7cc4fa] break-all">
                    $ {inspection.commandPreview.join(' ')}
                  </div>
                )}
                {session && session.logs.length > 0 ? (
                  session.logs.map((line, i) => (
                    <div key={i} className="break-words whitespace-pre-wrap">
                      {line}
                    </div>
                  ))
                ) : (
                  <div className="text-white/45">
                    Belum ada log proses Wine/Box64 yang dijalankan.
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Separated darker footer bar */}
        <div className="px-7 py-4 bg-[#191a1e] border-t border-white/[0.06] flex flex-wrap items-center justify-end gap-2.5 shrink-0">
          {onPickFile && !isProcessing && (
            <button
              type="button"
              onClick={onPickFile}
              className="h-8 px-3.5 rounded-[5px] bg-[#0078d4] hover:bg-[#1a86d9] text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <FileUp className="w-3.5 h-3.5" />
              Pilih File
            </button>
          )}

          {onOpenFolder && (isFileAccessIssue || status === 'blocked' || status === 'failed') && (
            <button
              type="button"
              onClick={onOpenFolder}
              className="h-8 px-3.5 rounded-[5px] bg-[#2d2f35] hover:bg-[#383a42] border border-white/10 text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Buka Folder
            </button>
          )}

          {onDownloadCopy && !isFileAccessIssue && (
            <button
              type="button"
              onClick={() => onDownloadCopy(inspection)}
              className="h-8 px-3.5 rounded-[5px] bg-[#2d2f35] hover:bg-[#383a42] border border-white/10 text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 mr-auto transition-colors"
            >
              <Download className="w-3.5 h-3.5" />
              Unduh
            </button>
          )}

          {onOpenRuntimeManager &&
            (inspection.compatibilityVerdict === 'NEEDS_RUNTIME' ||
              inspection.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE' ||
              inspection.compatibilityVerdict === 'WEB_PREVIEW' ||
              (status === 'blocked' && !isFileAccessIssue)) && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRuntimeManager();
                }}
                className="h-8 px-4 rounded-[5px] bg-[#2d2f35] hover:bg-[#383a42] border border-white/10 text-[12.5px] font-medium text-[#7cc4fa] inline-flex items-center gap-1.5 transition-colors"
              >
                <Settings className="w-3.5 h-3.5" />
                Runtime Manager
              </button>
            )}

          {status === 'succeeded' && (
            <button
              type="button"
              onClick={() => handleStart('run')}
              className="h-8 px-5 rounded-[5px] bg-[#0078d4] hover:bg-[#1a86d9] text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              Buka Aplikasi
            </button>
          )}

          {(status === 'failed' || status === 'cancelled' || status === 'blocked' || isFileAccessIssue) && (
            <button
              type="button"
              onClick={handleRetry}
              disabled={isProcessing}
              className="h-8 px-4 rounded-[5px] bg-[#0078d4] hover:bg-[#1a86d9] disabled:opacity-50 text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Coba Lagi
            </button>
          )}

          {!session && canRunDirectly && (
            <button
              type="button"
              onClick={() => handleStart(defaultMode)}
              disabled={isProcessing}
              className="h-8 px-5 rounded-[5px] bg-[#0078d4] hover:bg-[#1a86d9] disabled:opacity-50 text-[12.5px] font-medium text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <Play className="w-3.5 h-3.5" />
              {defaultMode === 'install' ? 'Install' : 'Run'}
            </button>
          )}

          <button
            type="button"
            onClick={handleCancel}
            className="h-8 min-w-[84px] px-4 rounded-[5px] bg-[#2d2f35] hover:bg-[#383a42] border border-white/10 text-[12.5px] font-medium text-white transition-colors"
          >
            {isProcessing || status === 'staging' || status === 'installing' || status === 'running'
              ? 'Batal'
              : 'Tutup'}
          </button>
        </div>
      </div>
    </div>
  );
}

