import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cpu,
  FileUp,
  FolderCog,
  FolderOpen,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { RUNTIME_BACKENDS } from '../../../data/desktopApps';
import {
  BOX64_STATUS_META,
  loadPersistedBox64Validation,
} from '../../../utils/box64SmartValidator';
import {
  compareSha256,
  computeSha256Hex,
  formatBytes,
} from '../../../utils/cryptoAndApk';
import {
  loadGraphicsPreference,
  saveGraphicsPreference,
  type GraphicsPreference,
} from '../../../utils/gpuManager';
import type { GpuProbeResult } from '../../../data/types';
import {
  BOX64_ANDROID_CHECKS,
  buildSyntheticPeBytesForTest,
  loadSavedPrefixes,
  sanitizePrefixId,
  savePrefixes,
  type PeInspectionResult,
  type RuntimePrefixConfig,
} from '../../../utils/peInspector';
import { buildSyntheticMsiBytesForTest } from '../../../utils/msiInspector';
import {
  createInstallId,
  defaultAlternativesForBlockCode,
  defaultMessageForBlockCode,
  executeWindowsPackageViaBridge,
  getNativeSafBridgeCapabilities,
  inspectWindowsPackageBytes,
  pickSafFolderViaBridge,
  pickWindowsDocumentViaBridge,
  probeWindowsRuntimeAvailability,
  stageWindowsPackageViaBridge,
  type WindowsBlockCode,
  type WindowsPackageInspection,
} from '../../../utils/windowsInstaller';
import { inspectArchiveSafety } from '../../../utils/runtimeInstallerEngine';
import {
  buildAutoContainerForExe,
  buildWineSystemReg,
  buildWineUserReg,
  createVirtualFsLayout,
  evaluateContainerLaunchReadiness,
  loadWindowsContainers,
  sanitizeContainerId,
  saveWindowsContainers,
  type ContainerArch,
  type ContainerGraphicsMode,
  type ContainerWindowsVersion,
  type WindowsContainerConfig,
} from '../../../utils/windowsContainer';
import { detectActualRuntimeArchitecture } from '../../../utils/dynamicRuntimeManifest';

export function ComponentsAndGraphicsTab({ gpu }: { gpu: GpuProbeResult }) {
  const [gfxPref, setGfxPref] = useState<GraphicsPreference>(() => loadGraphicsPreference());
  const runtimeArch = useMemo(() => detectActualRuntimeArchitecture(), []);
  const isArmv7 = runtimeArch.activeAbi === 'armeabi-v7a';

  const handlePref = (pref: GraphicsPreference) => {
    setGfxPref(pref);
    saveGraphicsPreference(pref);
  };

  const selectedLabel =
    gfxPref === 'auto'
      ? gpu.apiDetected !== 'Unavailable'
        ? `Auto (Host: ${gpu.apiDetected} · Android: ${isArmv7 ? 'OpenGL ES 3.0 / EGL' : 'Vulkan → OpenGL ES'})`
        : `Auto (Menunggu perangkat ${runtimeArch.activeAbi})`
      : gfxPref === 'vulkan'
        ? 'Vulkan 1.1+ (Fallback EGL jika driver gagal)'
        : 'OpenGL ES 3.0 / 3.2 (EGL)';

  return (
    <div className="space-y-5">
      {/* Graphics Backend Card */}
      <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Graphics Backend (Vulkan &amp; OpenGL ES)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Deteksi kemampuan API grafis host langsung dan kebijakan fallback Android 10+ (API 29).
            </p>
          </div>
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200/70 dark:bg-[#070f2b] border border-slate-300/60 dark:border-blue-400/20 shrink-0 self-start">
            {(['auto', 'vulkan', 'opengles'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => handlePref(mode)}
                className={`h-7 px-3 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                  gfxPref === mode
                    ? 'nexora-accent-btn text-white'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {mode === 'auto' ? 'Auto' : mode === 'vulkan' ? 'Vulkan' : 'OpenGL ES'}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-1">
          <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/80 border border-slate-200 dark:border-blue-400/15">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">API Host Terdeteksi</div>
            <div className="font-semibold font-mono text-slate-900 dark:text-white mt-0.5">
              {gpu.apiDetected}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-0.5">
              {gpu.isSoftwareRenderer ? 'Software renderer' : 'Hardware accelerated'}
            </div>
          </div>
          <div className="p-3 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/80 border border-slate-200 dark:border-blue-400/15 sm:col-span-2">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Renderer &amp; Seleksi Backend</div>
            <div className="font-mono text-[11px] text-slate-900 dark:text-sky-200 mt-0.5 break-words">
              {gpu.renderer}
            </div>
            <div className="text-[10.5px] text-slate-500 dark:text-slate-400 mt-1">
              {selectedLabel}
            </div>
          </div>
        </div>
      </section>

      {/* Wine & CPU Translation Matrix */}
      <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Arsitektur Modular Backend Runtime &amp; CPU Translation
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Target Android 10+ (API 29) · ABI {runtimeArch.activeAbi} ({runtimeArch.shortLabel}) · non-root · tanpa binary palsu.
            </p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
            4 komponen · 0 EXE aktif
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-blue-400/15">
          {RUNTIME_BACKENDS.map((backend) => {
            const isBox64 = backend.id === 'box64-android-validator';
            const savedBox64 = isBox64 ? loadPersistedBox64Validation() : null;
            const box64Status = savedBox64?.result.status ?? 'NEEDS_VALIDATION';
            const box64Meta = BOX64_STATUS_META[box64Status];
            return (
              <div key={backend.id} className="py-3.5 space-y-1.5">
                <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-white">
                      {backend.name}
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400">
                      {backend.layer} · {backend.targetAbi} · {backend.licenseRequirement}
                      {isBox64 && savedBox64?.result.box64Version ? ` · v${savedBox64.result.box64Version}` : ''}
                    </div>
                  </div>
                  {isBox64 ? (
                    <span
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border text-[10.5px] font-mono font-semibold whitespace-nowrap ${box64Meta.bgClass} ${box64Meta.borderClass} ${box64Meta.textClass}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${box64Meta.dotClass}`} />
                      {box64Meta.shortLabel}
                    </span>
                  ) : (
                    <span className="text-[11px] font-mono text-amber-700 dark:text-amber-300 whitespace-nowrap">
                      {backend.statusLabel}
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {backend.summary}
                </p>
              </div>
            );
          })}
          <div className="py-3.5 space-y-1.5">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-1">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-900 dark:text-white">
                  WoW64 / x86 (32-bit) Compatibility Adapter
                </div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  PE32 i386 Layer · {runtimeArch.activeAbi} · Tidak tersedia
                </div>
              </div>
              <span className="text-[11px] font-mono font-semibold text-rose-600 dark:text-rose-400 whitespace-nowrap">
                UNSUPPORTED
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Belum ada translator x86 32-bit atau WoW64 yang legal dan teruji untuk Android 10+ non-root.
            </p>
          </div>
        </div>
      </section>

      {isArmv7 ? (
        <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-2 text-xs">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Profil Translasi ARMv7 32-bit (Box86 / Wine 32-bit)
          </h3>
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            Perangkat terdeteksi sebagai <span className="font-mono">armeabi-v7a</span> (32-bit). Box64 dan Wine ARM64 dinonaktifkan otomatis tanpa fallback ARM64. Runtime <span className="font-mono">wine-arm32</span> dan <span className="font-mono">box86-dynarec</span> (ELF32 <span className="font-mono">EM_ARM=40</span>) masih berstatus <span className="font-semibold text-amber-600 dark:text-amber-300">UNSUPPORTED / belum tersedia</span> sampai artefak 32-bit resmi dibangun via <span className="font-mono">build-armv7.yml</span> dan lolos uji perangkat nyata.
          </p>
        </section>
      ) : (
        /* Box64 5-point table */
        <section className="nexora-settings-card rounded-2xl overflow-hidden">
          <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-blue-400/15">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Validasi Kompatibilitas Box64 vs Wine Android
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Box64 tidak diasumsikan langsung kompatibel dengan Wine Android sebelum seluruh poin ini lulus uji perangkat nyata.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse min-w-[520px]">
              <thead className="bg-slate-100/80 dark:bg-[#070f2b]/70 border-b border-slate-200 dark:border-blue-400/15 text-slate-600 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Aspek Validasi</th>
                  <th className="py-2.5 px-4 font-semibold w-44">Status</th>
                  <th className="py-2.5 px-4 font-semibold">Catatan Teknis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-blue-400/15">
                {BOX64_ANDROID_CHECKS.map((check) => (
                  <tr key={check.id}>
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {check.label}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap font-mono text-[11px]">
                      <span
                        className={
                          check.status === 'UNSUPPORTED'
                            ? 'text-rose-600 dark:text-rose-400 font-semibold'
                            : 'text-amber-700 dark:text-amber-300'
                        }
                      >
                        {check.status === 'UNSUPPORTED' ? 'UNSUPPORTED' : 'Perlu Uji Perangkat'}
                      </span>
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                      {check.note}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

export function WindowsExeLauncherTab({
  runtimeReady,
  autoGraphicsMode = 'auto',
  lowMemoryMode = false,
}: {
  runtimeReady: boolean;
  autoGraphicsMode?: ContainerGraphicsMode;
  lowMemoryMode?: boolean;
}) {
  const [pkgResult, setPkgResult] = useState<WindowsPackageInspection | null>(null);
  const [pkgHash, setPkgHash] = useState('');
  const [hashing, setHashing] = useState(false);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [launchTone, setLaunchTone] = useState<'info' | 'success' | 'error'>('info');
  const [nativeExePath, setNativeExePath] = useState('');
  const [showAdvanced, setShowAdvanced] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const hasNativeLauncher =
    typeof window !== 'undefined' &&
    (typeof window.NexoraAndroidBridge?.installWindowsPackageJson === 'function' ||
      typeof window.NexoraAndroidBridge?.launchWindowsExe === 'function');
  const safCaps = useMemo(() => getNativeSafBridgeCapabilities(), []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onSafFileEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      const status = String(detail.status || '');
      const msg = typeof detail.message === 'string' ? detail.message : '';
      if (status === 'cancelled') {
        setLaunchTone('info');
        setLaunchNotice(msg || 'Pemilihan file dibatalkan.');
        return;
      }
      if (status === 'selected') {
        setLaunchTone('info');
        setLaunchNotice(msg || 'File berhasil dipilih.');
        return;
      }
      if (status === 'staging') {
        setLaunchTone('info');
        setLaunchNotice(msg || 'Sedang menyalin file.');
        return;
      }
      if (status === 'error') {
        const code = (detail.blockCode as WindowsBlockCode | undefined) ?? 'FILE_ACCESS_DENIED';
        const friendly = msg || defaultMessageForBlockCode(code);
        const reasons = Array.isArray(detail.reasons)
          ? detail.reasons.filter((r): r is string => typeof r === 'string')
          : [];
        setLaunchTone('error');
        setLaunchNotice([friendly, reasons[0]].filter(Boolean).join(' '));
        return;
      }
      if (status === 'ready' && typeof detail.stagedPath === 'string') {
        const sourceUri = typeof detail.sourceUri === 'string' ? detail.sourceUri : detail.stagedPath;
        const fileName =
          typeof detail.fileName === 'string'
            ? detail.fileName
            : sourceUri.split('/').pop() || 'package.exe';
        const sizeBytes = typeof detail.sizeBytes === 'number' ? detail.sizeBytes : 0;
        const rt = probeWindowsRuntimeAvailability();
        const base = inspectWindowsPackageBytes(
          fileName,
          sizeBytes,
          new Uint8Array(0),
          detail.stagedPath,
          rt
        );
        const nativeInfo =
          detail.inspection && typeof detail.inspection === 'object'
            ? (detail.inspection as Record<string, unknown>)
            : null;
        const guestArch =
          nativeInfo?.guestArch === 'X86_64' ||
          nativeInfo?.guestArch === 'X86' ||
          nativeInfo?.guestArch === 'ARM64'
            ? nativeInfo.guestArch
            : base.architecture;
        const isNativeReady =
          nativeInfo?.isExecutable === true &&
          (!nativeInfo.blockCode || nativeInfo.blockCode === 'NONE') &&
          rt.environment === 'android_native' &&
          rt.wineReady;
        setNativeExePath(sourceUri);
        setPkgResult({
          ...base,
          sourceUri,
          stagedPath: detail.stagedPath,
          filePath: detail.stagedPath,
          architecture: guestArch,
          isInstaller:
            typeof nativeInfo?.isInstaller === 'boolean' ? nativeInfo.isInstaller : base.isInstaller,
          isExecutable:
            typeof nativeInfo?.isExecutable === 'boolean' ? nativeInfo.isExecutable : base.isExecutable,
          compatibilityVerdict: isNativeReady ? 'READY' : base.compatibilityVerdict,
          compatibilityLabel: isNativeReady
            ? 'Siap dijalankan melalui Wine/Box64'
            : base.compatibilityLabel,
        });
        setPkgHash(typeof detail.sha256 === 'string' ? detail.sha256 : '');
        setLaunchTone('success');
        setLaunchNotice('File siap dibuka.');
      }
    };
    window.addEventListener('nexora:saf-file-event', onSafFileEvent);
    return () => window.removeEventListener('nexora:saf-file-event', onSafFileEvent);
  }, []);

  const handleSafPickFile = () => {
    setLaunchNotice(null);
    if (safCaps.canPickDocument) {
      const ok = pickWindowsDocumentViaBridge();
      if (ok) {
        setLaunchTone('info');
        setLaunchNotice('Membuka pemilih file Android SAF...');
        return;
      }
    }
    fileInputRef.current?.click();
  };

  const handleSafOpenFolder = () => {
    setLaunchNotice(null);
    if (safCaps.canPickFolder && pickSafFolderViaBridge()) {
      setLaunchTone('info');
      setLaunchNotice('Membuka pemilih folder Android SAF...');
      return;
    }
    fileInputRef.current?.click();
  };

  const peResult = pkgResult?.pe ?? null;

  const autoContainer = useMemo(() => {
    if (!pkgResult) return null;
    return buildAutoContainerForExe(
      pkgResult.fileName,
      pkgResult.architecture,
      autoGraphicsMode,
      lowMemoryMode
    );
  }, [pkgResult, autoGraphicsMode, lowMemoryMode]);

  const inspectBuffer = async (bytes: Uint8Array, fileName: string) => {
    setHashing(true);
    setLaunchNotice(null);
    try {
      const rt = probeWindowsRuntimeAvailability();
      const result = inspectWindowsPackageBytes(
        fileName,
        bytes.byteLength,
        bytes,
        nativeExePath.trim() || fileName,
        rt
      );
      setPkgResult(result);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const digest = await computeSha256Hex(copy.buffer);
      setPkgHash(digest);
    } finally {
      setHashing(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      setLaunchTone('info');
      setLaunchNotice('File berhasil dipilih.');
      const headSize = Math.min(file.size, 2 * 1024 * 1024);
      const headBuf = new Uint8Array(await file.slice(0, headSize).arrayBuffer());
      setHashing(true);
      setLaunchNotice('Sedang membaca file.');
      const rt = probeWindowsRuntimeAvailability();
      const result = inspectWindowsPackageBytes(file.name, file.size, headBuf, file.name, rt);
      setPkgResult(result);
      const fullCopy = new Uint8Array(await file.arrayBuffer());
      setPkgHash(await computeSha256Hex(fullCopy.buffer));
      setLaunchTone('success');
      setLaunchNotice('File siap dibuka.');
    } catch {
      setLaunchTone('error');
      setLaunchNotice('Akses file ditolak.');
    } finally {
      setHashing(false);
      e.target.value = '';
    }
  };

  const handleSynthetic = async (
    kind: 'arm64' | 'x64' | 'x86' | 'msi-x64' | 'msi-x86' | 'msi-corrupt'
  ) => {
    if (kind === 'arm64') {
      await inspectBuffer(buildSyntheticPeBytesForTest(0xaa64, 0x020b, 2, false), 'header-sintetis-arm64.exe');
    } else if (kind === 'x64') {
      await inspectBuffer(buildSyntheticPeBytesForTest(0x8664, 0x020b, 2, false), 'header-sintetis-x64.exe');
    } else if (kind === 'x86') {
      await inspectBuffer(buildSyntheticPeBytesForTest(0x014c, 0x010b, 3, false), 'header-sintetis-x86.exe');
    } else if (kind === 'msi-x64') {
      await inspectBuffer(buildSyntheticMsiBytesForTest('x64;1033', 'Sample x64 MSI'), 'sample-x64.msi');
    } else if (kind === 'msi-x86') {
      await inspectBuffer(buildSyntheticMsiBytesForTest('Intel;1033', 'Sample x86 MSI'), 'sample-x86.msi');
    } else {
      const corrupt = new Uint8Array(512);
      corrupt.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1], 0);
      corrupt[26] = 9;
      await inspectBuffer(corrupt, 'sample-corrupt.msi');
    }
  };

  const handleAttemptLaunch = () => {
    if (!pkgResult) return;
    if (pkgResult.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE') {
      setLaunchTone('error');
      setLaunchNotice(
        'Fitur Windows Installer (msiexec) belum tersedia pada runtime Wine yang terpasang. ' +
          pkgResult.alternatives.join(' ')
      );
      return;
    }
    if (!runtimeReady || pkgResult.compatibilityVerdict !== 'READY') {
      const reasons = pkgResult.blockers.join(' ');
      const alts = pkgResult.alternatives.join(' ');
      setLaunchTone('error');
      setLaunchNotice(
        `${pkgResult.compatibilityLabel}: ${reasons || 'runtime belum siap.'}${alts ? ` Solusi: ${alts}` : ''}`
      );
      return;
    }
    if (hasNativeLauncher) {
      const targetRef = pkgResult.stagedPath || pkgResult.sourceUri || nativeExePath.trim();
      if (!targetRef) {
        setLaunchTone('error');
        setLaunchNotice('Pilih file melalui tombol Pilih File (Android SAF) sebelum menjalankan.');
        return;
      }
      let activePkg = { ...pkgResult, filePath: targetRef };
      if (safCaps.canStageDocument && !pkgResult.stagedPath) {
        setLaunchTone('info');
        setLaunchNotice('Sedang menyalin file.');
        const staged = stageWindowsPackageViaBridge(targetRef);
        if (!staged.ok || !staged.stagedPath) {
          const code = staged.blockCode ?? 'FILE_ACCESS_DENIED';
          const friendly = staged.message || defaultMessageForBlockCode(code);
          const alt = staged.alternatives[0] || defaultAlternativesForBlockCode(code)[0] || '';
          setLaunchTone('error');
          setLaunchNotice([friendly, staged.reasons[0], alt].filter(Boolean).join(' '));
          return;
        }
        activePkg = {
          ...activePkg,
          filePath: staged.stagedPath,
          stagedPath: staged.stagedPath,
          sourceUri: staged.sourceUri ?? targetRef,
        };
        setPkgResult(activePkg);
      }
      const mode = activePkg.isInstaller ? 'install' : 'run';
      const outcome = executeWindowsPackageViaBridge(activePkg, mode, createInstallId());
      if (outcome.status === 'running') {
        setLaunchTone('success');
        setLaunchNotice(`File siap dibuka. Proses Wine/Box64 dijalankan (PID ${outcome.pid ?? '-'}).`);
      } else if (outcome.status === 'succeeded') {
        setLaunchTone('success');
        setLaunchNotice(`File siap dibuka. Instalasi selesai dengan exit code ${outcome.exitCode ?? 0}.`);
      } else {
        const reasons = outcome.errorReasons.join(' ');
        const alts = outcome.alternatives.join(' ');
        setLaunchTone('error');
        setLaunchNotice(`${outcome.phaseLabel} ${reasons || outcome.message}${alts ? ` Solusi: ${alts}` : ''}`);
      }
      return;
    }
    setLaunchTone('info');
    setLaunchNotice(
      'Eksekusi native tidak tersedia pada browser preview. Jalankan melalui APK Android 10+ dengan runtime terverifikasi.'
    );
  };

  const verdictColorClass =
    !pkgResult
      ? 'text-slate-500'
      : pkgResult.compatibilityVerdict === 'READY'
        ? 'text-emerald-600 dark:text-emerald-400'
        : pkgResult.compatibilityVerdict === 'UNSUPPORTED'
          ? 'text-rose-600 dark:text-rose-400'
          : 'text-amber-700 dark:text-amber-300';

  return (
    <div className="space-y-4">
      <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              Jalankan &amp; Instal Paket Windows (.EXE / .MSI / .BAT / .CMD)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              NEXORA memeriksa header biner sebenarnya (PE untuk EXE, OLE CFB untuk MSI, dan teks untuk BAT/CMD) serta ketersediaan msiexec di runtime Wine.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
            <button
              type="button"
              onClick={handleSafPickFile}
              className="artdesk-btn-primary h-9.5 px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FileUp className="w-3.5 h-3.5" />
              Pilih File
            </button>
            <button
              type="button"
              onClick={handleSafOpenFolder}
              className="h-9.5 px-3.5 rounded-xl border border-slate-300 dark:border-blue-400/25 hover:bg-slate-100 dark:hover:bg-blue-500/10 text-xs font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Buka Folder
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".exe,.msi,.bat,.cmd,.dll,.sys,.bin"
              onChange={handleUpload}
              className="hidden"
            />
          </div>
        </div>

        {pkgResult ? (
          <div className="rounded-2xl border border-slate-200 dark:border-blue-400/20 bg-slate-50/80 dark:bg-[#070f2b]/75 divide-y divide-slate-200 dark:divide-blue-400/15 overflow-hidden">
            <div className="p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                  {pkgResult.fileName}
                </div>
                <div className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                  {formatBytes(pkgResult.sizeBytes)} · {pkgResult.kindLabel}
                  {peResult ? ` · Machine ${peResult.machineHex}` : ''}
                  {pkgResult.msi?.templateRaw ? ` · Template ${pkgResult.msi.templateRaw}` : ''}
                </div>
              </div>
              <span className={`text-xs font-mono font-semibold whitespace-nowrap ${verdictColorClass}`}>
                {pkgResult.compatibilityLabel}
              </span>
            </div>

            {pkgResult.extensionMismatchNote && (
              <div className="px-4 py-2.5 bg-amber-500/10 text-[11.5px] text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <span>{pkgResult.extensionMismatchNote}</span>
              </div>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4 text-xs">
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Format File</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {pkgResult.kindLabel}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Arsitektur</div>
                <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
                  {pkgResult.architectureLabel}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">Status Kompatibilitas</div>
                <div className={`font-semibold mt-0.5 ${verdictColorClass}`}>
                  {pkgResult.compatibilityLabel}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  {pkgResult.kind === 'MSI_INSTALLER' ? 'Struktur OLE / msiexec' : 'Detail Image'}
                </div>
                <div className="font-mono font-semibold text-slate-900 dark:text-white mt-0.5">
                  {pkgResult.kind === 'MSI_INSTALLER'
                    ? pkgResult.msi?.isValidCfbStructure
                      ? `CFB v${pkgResult.msi.cfbMajorVersion ?? '?'} · ${pkgResult.runtime.msiexecReady === true ? 'msiexec OK' : pkgResult.runtime.msiexecReady === false ? 'msiexec N/A' : 'Cek APK'}`
                      : 'CFB Tidak Valid'
                    : peResult
                      ? `${peResult.subsystemLabel} · ${peResult.sectionCount} sec`
                      : pkgResult.installerFamilyLabel}
                </div>
              </div>
            </div>

            <div className="p-4 space-y-2.5 text-xs">
              <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                {pkgResult.description}
              </p>

              {pkgResult.blockers.length > 0 && (
                <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 space-y-1 text-[11.5px]">
                  <div className="font-semibold text-amber-800 dark:text-amber-200">
                    Penyebab Kegagalan
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-amber-900 dark:text-amber-100">
                    {pkgResult.blockers.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              )}

              {pkgResult.alternatives.length > 0 && pkgResult.compatibilityVerdict !== 'READY' && (
                <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-400/25 space-y-1 text-[11.5px]">
                  <div className="font-semibold text-sky-800 dark:text-sky-200">
                    Solusi yang Dapat Dilakukan
                  </div>
                  <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-sky-100">
                    {pkgResult.alternatives.map((a, i) => (
                      <li key={i}>{a}</li>
                    ))}
                  </ul>
                </div>
              )}

              {autoContainer && (
                <div className="p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/25 text-[11px] text-slate-700 dark:text-sky-100 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-semibold text-sky-700 dark:text-sky-200">
                    Lingkungan Otomatis:
                  </span>
                  <span className="font-mono">{autoContainer.id}</span>
                  <span>·</span>
                  <span>{autoContainer.arch}</span>
                  <span>·</span>
                  <span>GPU: {autoContainer.graphicsMode}</span>
                  <span>·</span>
                  <span>Preset: {autoContainer.box64Preset}</span>
                </div>
              )}
              {showAdvanced && (
                <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                  SHA-256: {hashing ? 'Menghitung...' : pkgHash || '—'}
                </div>
              )}

              {hasNativeLauncher && runtimeReady && showAdvanced && (
                <label className="block space-y-1 pt-1">
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                    URI Dokumen SAF (content://) atau Path Internal
                  </span>
                  <input
                    type="text"
                    value={nativeExePath}
                    onChange={(e) => setNativeExePath(e.target.value)}
                    placeholder="content://com.android.providers.downloads.documents/..."
                    className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-[11px] text-slate-900 dark:text-white"
                  />
                </label>
              )}

              <div className="pt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAttemptLaunch}
                  className={
                    runtimeReady && pkgResult.compatibilityVerdict === 'READY'
                      ? 'artdesk-btn-open h-9.5 px-4 rounded-xl text-white text-xs font-semibold whitespace-nowrap cursor-pointer'
                      : 'h-9 px-4 rounded-xl border border-rose-400/45 bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-200 text-xs font-medium whitespace-nowrap cursor-pointer'
                  }
                >
                  {runtimeReady && pkgResult.compatibilityVerdict === 'READY'
                    ? pkgResult.isInstaller
                      ? 'Instal Paket'
                      : 'Jalankan Aplikasi'
                    : pkgResult.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE'
                      ? 'msiexec Belum Tersedia'
                      : 'Belum Dapat Dijalankan'}
                </button>
              </div>
              {launchNotice && (
                <div
                  role={launchTone === 'error' ? 'alert' : 'status'}
                  className={`p-3 rounded-xl border text-[11.5px] space-y-2 ${
                    launchTone === 'error'
                      ? 'bg-red-500/10 border-red-400/40 text-red-900 dark:text-red-100'
                      : launchTone === 'success'
                        ? 'bg-emerald-500/10 border-emerald-400/40 text-emerald-900 dark:text-emerald-100'
                        : 'bg-amber-500/10 border-amber-400/35 text-amber-900 dark:text-amber-100'
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{launchNotice}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSafPickFile}
                      className="h-7 px-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FileUp className="w-3 h-3" />
                      Pilih File
                    </button>
                    <button
                      type="button"
                      onClick={handleSafOpenFolder}
                      className="h-7 px-2.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <FolderOpen className="w-3 h-3" />
                      Buka Folder
                    </button>
                    {launchTone === 'error' && (
                      <button
                        type="button"
                        onClick={handleAttemptLaunch}
                        className="h-7 px-2.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                      >
                        <RefreshCw className="w-3 h-3" />
                        Coba Lagi
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setLaunchNotice(null)}
                      className="h-7 px-2.5 rounded-lg border border-current/25 hover:bg-black/5 dark:hover:bg-white/10 text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                      Tutup
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="p-7 rounded-2xl border border-dashed border-slate-300 dark:border-blue-400/25 text-center space-y-1.5">
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Pilih file .EXE, .MSI, .BAT, atau .CMD untuk mulai
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              NEXORA memeriksa header biner, arsitektur, dan ketersediaan runtime/msiexec secara otomatis.
            </p>
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setShowAdvanced((v) => !v)}
            className="text-[11px] font-medium text-slate-500 dark:text-slate-400 hover:text-sky-600 dark:hover:text-sky-300 cursor-pointer"
          >
            {showAdvanced ? 'Sembunyikan Opsi Lanjutan' : 'Opsi Lanjutan (Container & Diagnostik)'}
          </button>
        </div>
      </section>

      {showAdvanced && (
        <div className="space-y-4">
          <div className="artdesk-card rounded-2xl p-3.5 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">
              Uji parser paket sintetis:
            </span>
            {(
              [
                { id: 'arm64', label: 'EXE ARM64' },
                { id: 'x64', label: 'EXE x64' },
                { id: 'x86', label: 'EXE x86' },
                { id: 'msi-x64', label: 'MSI x64' },
                { id: 'msi-x86', label: 'MSI x86' },
                { id: 'msi-corrupt', label: 'MSI Corrupt' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSynthetic(item.id)}
                className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/25 hover:bg-blue-500/12 text-xs font-medium text-slate-800 dark:text-slate-100 whitespace-nowrap cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          <WindowsContainerManagerSection
            runtimeReady={runtimeReady}
            exePath={nativeExePath || pkgResult?.fileName || ''}
            detectedArch={pkgResult?.architecture ?? 'UNKNOWN'}
          />
        </div>
      )}
    </div>
  );
}

function WindowsContainerManagerSection({
  runtimeReady,
  exePath,
  detectedArch,
}: {
  runtimeReady: boolean;
  exePath: string;
  detectedArch: PeInspectionResult['architecture'];
}) {
  const [containers, setContainers] = useState<WindowsContainerConfig[]>(() =>
    loadWindowsContainers()
  );
  const [selectedId, setSelectedId] = useState<string | null>(() => {
    const existing = loadWindowsContainers();
    return existing[0]?.id ?? null;
  });
  const [nameInput, setNameInput] = useState('');
  const [winVer, setWinVer] = useState<ContainerWindowsVersion>('win10');
  const [arch, setArch] = useState<ContainerArch>('win64');
  const [gfx, setGfx] = useState<ContainerGraphicsMode>('auto');
  const [preset, setPreset] = useState<'stability' | 'balanced' | 'performance'>('balanced');
  const [dpi, setDpi] = useState(96);
  const [dllOverrides, setDllOverrides] = useState('dxgi,d3d9,d3d10core,d3d11=b');
  const [error, setError] = useState<string | null>(null);
  const [inspectTab, setInspectTab] = useState<'fs' | 'user_reg' | 'system_reg'>('fs');

  const selected = containers.find((c) => c.id === selectedId) ?? containers[0] ?? null;

  const handleCreate = () => {
    const cleanName = nameInput.trim();
    if (!cleanName) {
      setError('Masukkan nama container aplikasi Windows terlebih dahulu.');
      return;
    }
    const id = sanitizeContainerId(cleanName);
    if (!id) {
      setError('Nama container hanya boleh berisi huruf, angka, spasi, "-", atau "_".');
      return;
    }
    if (containers.some((c) => c.id === id)) {
      setError(`Container dengan ID "${id}" sudah ada.`);
      return;
    }
    const now = new Date().toISOString();
    const created: WindowsContainerConfig = {
      id,
      name: cleanName,
      appExeName: exePath || null,
      windowsVersion: winVer,
      arch,
      dpi: Math.min(240, Math.max(72, Number(dpi) || 96)),
      graphicsMode: gfx,
      dllOverrides: dllOverrides.trim(),
      box64Preset: preset,
      virtualDrives: { C: 'drive_c' },
      createdAtIso: now,
      updatedAtIso: now,
    };
    const next = [created, ...containers];
    setContainers(next);
    saveWindowsContainers(next);
    setSelectedId(created.id);
    setNameInput('');
    setError(null);
  };

  const handleDelete = (id: string) => {
    const next = containers.filter((c) => c.id !== id);
    setContainers(next);
    saveWindowsContainers(next);
    if (selectedId === id) {
      setSelectedId(next[0]?.id ?? null);
    }
  };

  const launchCheck = selected
    ? evaluateContainerLaunchReadiness(selected, exePath, detectedArch, runtimeReady, runtimeReady)
    : null;

  return (
    <section className="artdesk-card rounded-2xl p-4 sm:p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderCog className="w-4 h-4 text-sky-400" />
            Windows Container Manager (Isolasi Per Aplikasi)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Buat container terpisah dengan struktur filesystem virtual (<span className="font-mono">drive_c</span>, <span className="font-mono">dosdevices</span>) dan konfigurasi registry Wine (<span className="font-mono">system.reg</span>, <span className="font-mono">user.reg</span>).
          </p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {containers.length} container
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
        <input
          type="text"
          value={nameInput}
          onChange={(e) => setNameInput(e.target.value)}
          placeholder="Nama container (mis. App Office x64)"
          className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
        />
        <div className="flex gap-2">
          <select
            aria-label="Versi Windows Container"
            value={winVer}
            onChange={(e) => setWinVer(e.target.value as ContainerWindowsVersion)}
            className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          >
            <option value="win10">Win 10</option>
            <option value="win11">Win 11</option>
            <option value="win7">Win 7</option>
          </select>
          <select
            aria-label="Arsitektur Container"
            value={arch}
            onChange={(e) => setArch(e.target.value as ContainerArch)}
            className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          >
            <option value="win64">win64</option>
            <option value="win32">win32</option>
          </select>
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Mode Grafis Container"
            value={gfx}
            onChange={(e) => setGfx(e.target.value as ContainerGraphicsMode)}
            className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          >
            <option value="auto">Auto GPU</option>
            <option value="vulkan">Vulkan</option>
            <option value="opengles">OpenGL ES</option>
          </select>
          <select
            aria-label="Preset Box64"
            value={preset}
            onChange={(e) => setPreset(e.target.value as 'stability' | 'balanced' | 'performance')}
            className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          >
            <option value="balanced">Balanced</option>
            <option value="stability">Stability</option>
            <option value="performance">Perf</option>
          </select>
        </div>
        <input
          type="number"
          min={72}
          max={240}
          value={dpi}
          onChange={(e) => setDpi(Number(e.target.value))}
          aria-label="DPI Container"
          placeholder="DPI (96)"
          className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-slate-900 dark:text-white"
        />
        <input
          type="text"
          value={dllOverrides}
          onChange={(e) => setDllOverrides(e.target.value)}
          aria-label="WINEDLLOVERRIDES"
          placeholder="dxgi,d3d9,d3d10core,d3d11=b"
          className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-[11px] text-slate-900 dark:text-white"
        />
        <button
          type="button"
          onClick={handleCreate}
          className="artdesk-btn-primary h-9 px-4 rounded-xl text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          Buat Container
        </button>
      </div>

      {error && <p className="text-[11.5px] text-rose-500">{error}</p>}

      {containers.length === 0 ? (
        <div className="p-5 rounded-xl border border-dashed border-slate-300 dark:border-blue-400/25 text-center text-[11.5px] text-slate-500 dark:text-slate-400">
          Belum ada Windows Container dibuat. Buat container baru untuk mengisolasi drive_c dan registry aplikasi Windows.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5 space-y-2">
            {containers.map((c) => {
              const active = selected?.id === c.id;
              return (
                <div
                  key={c.id}
                  className={`artdesk-subcard rounded-xl p-3 flex items-center justify-between gap-2 cursor-pointer ${
                    active ? 'ring-1 ring-sky-400/60 border-sky-400/50' : ''
                  }`}
                  onClick={() => setSelectedId(c.id)}
                >
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-white truncate">
                      {c.name}
                    </div>
                    <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                      {c.id} · {c.windowsVersion} · {c.arch} · {c.dpi} DPI
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDelete(c.id);
                    }}
                    aria-label={`Hapus container ${c.id}`}
                    className="h-7 w-7 rounded-lg hover:bg-rose-500/15 text-rose-500 flex items-center justify-center shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {selected && (
            <div className="lg:col-span-7 artdesk-subcard rounded-xl p-3 space-y-2.5 min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 dark:border-blue-400/15 pb-2">
                <div className="flex items-center gap-1">
                  {(
                    [
                      { id: 'fs', label: 'Virtual FS' },
                      { id: 'user_reg', label: 'user.reg' },
                      { id: 'system_reg', label: 'system.reg' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setInspectTab(t.id)}
                      className={`h-7 px-2.5 rounded-lg text-[11px] font-medium cursor-pointer ${
                        inspectTab === t.id
                          ? 'bg-sky-500/20 text-sky-700 dark:text-sky-200 border border-sky-400/35'
                          : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
                <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                  Preset: {selected.box64Preset}
                </span>
              </div>

              {inspectTab === 'fs' && (
                <div className="max-h-44 overflow-y-auto nexora-scrollbar space-y-1 font-mono text-[10.5px]">
                  {createVirtualFsLayout(selected).map((entry) => (
                    <div key={entry.path} className="flex items-baseline justify-between gap-2 py-0.5">
                      <span className="text-sky-700 dark:text-sky-200 truncate">{entry.path}</span>
                      <span className="text-[10px] text-slate-500 dark:text-slate-400 shrink-0">
                        {entry.kind}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {inspectTab === 'user_reg' && (
                <pre className="max-h-44 overflow-auto nexora-scrollbar p-2 rounded-lg bg-slate-900/90 text-sky-100 font-mono text-[10.5px] leading-relaxed selectable-code">
                  {buildWineUserReg(selected)}
                </pre>
              )}

              {inspectTab === 'system_reg' && (
                <pre className="max-h-44 overflow-auto nexora-scrollbar p-2 rounded-lg bg-slate-900/90 text-sky-100 font-mono text-[10.5px] leading-relaxed selectable-code">
                  {buildWineSystemReg(selected)}
                </pre>
              )}

              {launchCheck && (
                <div className="pt-2 border-t border-slate-200 dark:border-blue-400/15 space-y-1">
                  <div className="text-[10.5px] font-mono text-slate-600 dark:text-slate-300 break-all">
                    Cmd: {launchCheck.commandPreview.join(' ')}
                  </div>
                  {launchCheck.blockers.length > 0 && (
                    <ul className="list-disc list-inside text-[10.5px] text-amber-700 dark:text-amber-300 space-y-0.5">
                      {launchCheck.blockers.map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function PrefixAndSecurityTab() {
  const [prefixes, setPrefixes] = useState<RuntimePrefixConfig[]>(() => loadSavedPrefixes());
  const [prefixId, setPrefixId] = useState('default-win10');
  const [prefixName, setPrefixName] = useState('Default Windows 10 (64-bit)');
  const [winVer, setWinVer] = useState<'win7' | 'win10' | 'win11'>('win10');
  const [arch, setArch] = useState<'win64' | 'win32'>('win64');
  const [dpi, setDpi] = useState(96);
  const [gpuMode, setGpuMode] = useState<'auto' | 'vulkan' | 'opengles'>('auto');
  const [prefixError, setPrefixError] = useState('');

  // SHA-256 & Archive safety check
  const [expectedHash, setExpectedHash] = useState('');
  const [computedHash, setComputedHash] = useState('');
  const [checkedFile, setCheckedFile] = useState('');
  const [archiveInfo, setArchiveInfo] = useState<{
    isValidZip: boolean;
    entryCount: number;
    unsafeEntries: string[];
    error?: string;
  } | null>(null);

  const hashCompare = useMemo(
    () => (computedHash && expectedHash ? compareSha256(computedHash, expectedHash) : null),
    [computedHash, expectedHash]
  );

  const handleCreatePrefix = () => {
    const clean = sanitizePrefixId(prefixId);
    if (!clean) {
      setPrefixError('ID prefix hanya boleh huruf kecil, angka, "-", atau "_" (maks 32 karakter).');
      return;
    }
    if (prefixes.some((p) => p.id === clean)) {
      setPrefixError(`Prefix "${clean}" sudah ada.`);
      return;
    }
    const next: RuntimePrefixConfig[] = [
      ...prefixes,
      {
        id: clean,
        displayName: prefixName.trim() || clean,
        windowsVersion: winVer,
        arch,
        dpi: Math.min(240, Math.max(72, Number(dpi) || 96)),
        graphicsBackend: gpuMode,
        createdAtIso: new Date().toISOString(),
      },
    ];
    setPrefixes(next);
    savePrefixes(next);
    setPrefixError('');
    setPrefixId('');
    setPrefixName('');
  };

  const handleVerifyPackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buf = await file.arrayBuffer();
      const digest = await computeSha256Hex(buf);
      setComputedHash(digest);
      setCheckedFile(`${file.name} (${formatBytes(file.size)})`);
      if (file.name.toLowerCase().endsWith('.zip')) {
        setArchiveInfo(await inspectArchiveSafety(buf));
      } else {
        setArchiveInfo(null);
      }
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-4">
      <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            Verifikasi Paket SHA-256 &amp; Proteksi Path Traversal Arsip
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Uji berkas arsip lokal Anda dengan Web Crypto SHA-256 dan pemindai path traversal ZIP (`../`, path absolut, Windows drive prefix).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          <label className="space-y-1 block">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Expected SHA-256 (opsional, 64 hex)
            </span>
            <input
              type="text"
              value={expectedHash}
              onChange={(e) => setExpectedHash(e.target.value)}
              placeholder="Tempel hash resmi 64 karakter hex..."
              className="w-full h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-[11px] text-slate-900 dark:text-white"
            />
          </label>
          <div className="flex items-end">
            <label className="nexora-accent-btn h-9 px-4 rounded-xl text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap">
              <Archive className="w-3.5 h-3.5" />
              Periksa Berkas / ZIP Lokal
              <input type="file" onChange={handleVerifyPackage} className="hidden" />
            </label>
          </div>
        </div>

        {computedHash && (
          <div className="p-3.5 rounded-xl bg-slate-100/80 dark:bg-[#070f2b]/80 border border-slate-200 dark:border-blue-400/20 space-y-1.5 text-xs">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">
              Berkas: {checkedFile}
            </div>
            <div className="font-mono text-[11px] break-all text-slate-900 dark:text-sky-200">
              SHA-256: {computedHash}
            </div>
            {hashCompare && (
              <div className="flex items-center gap-1.5 font-medium pt-0.5">
                {hashCompare.matches ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                    <span className="text-emerald-600 dark:text-emerald-400">Checksum cocok</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-rose-500" />
                    <span className="text-rose-600 dark:text-rose-400">
                      {hashCompare.validFormat ? 'Checksum tidak cocok' : 'Format SHA-256 tidak valid'}
                    </span>
                  </>
                )}
              </div>
            )}
            {archiveInfo && (
              <div className="pt-1.5 border-t border-slate-200 dark:border-blue-400/15 flex items-start gap-2">
                {archiveInfo.isValidZip && archiveInfo.unsafeEntries.length === 0 ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    <span className="text-emerald-700 dark:text-emerald-300">
                      ZIP aman ({archiveInfo.entryCount} entri, 0 path traversal terdeteksi).
                    </span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                    <span className="text-rose-700 dark:text-rose-300">
                      {archiveInfo.error ||
                        `Ditolak: ${archiveInfo.unsafeEntries.length} entri berbahaya (${archiveInfo.unsafeEntries.slice(0, 3).join(', ')}).`}
                    </span>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </section>

      <section className="nexora-settings-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FolderCog className="w-4 h-4 text-sky-400" />
            Wine Prefix Manager (Terisolasi di filesDir)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Konfigurasi metadata prefix terisolasi tanpa akses root.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
          <input
            type="text"
            value={prefixId}
            onChange={(e) => setPrefixId(e.target.value)}
            placeholder="ID prefix (mis. win10-main)"
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-slate-900 dark:text-white"
          />
          <input
            type="text"
            value={prefixName}
            onChange={(e) => setPrefixName(e.target.value)}
            placeholder="Nama tampilan prefix"
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          />
          <div className="flex gap-2">
            <select
              aria-label="Versi Windows"
              value={winVer}
              onChange={(e) => setWinVer(e.target.value as 'win7' | 'win10' | 'win11')}
              className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
            >
              <option value="win10">Win 10</option>
              <option value="win11">Win 11</option>
              <option value="win7">Win 7</option>
            </select>
            <select
              aria-label="Arsitektur Prefix"
              value={arch}
              onChange={(e) => setArch(e.target.value as 'win64' | 'win32')}
              className="flex-1 h-9 px-2 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
            >
              <option value="win64">win64</option>
              <option value="win32">win32</option>
            </select>
          </div>
          <input
            type="number"
            min={72}
            max={240}
            value={dpi}
            onChange={(e) => setDpi(Number(e.target.value))}
            aria-label="DPI"
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 font-mono text-slate-900 dark:text-white"
          />
          <select
            aria-label="Backend Grafis Prefix"
            value={gpuMode}
            onChange={(e) => setGpuMode(e.target.value as 'auto' | 'vulkan' | 'opengles')}
            className="h-9 px-3 rounded-xl bg-white dark:bg-[#070f2b] border border-slate-300 dark:border-blue-400/25 text-slate-900 dark:text-white"
          >
            <option value="auto">Auto GPU</option>
            <option value="vulkan">Vulkan</option>
            <option value="opengles">OpenGL ES</option>
          </select>
          <button
            type="button"
            onClick={handleCreatePrefix}
            className="nexora-accent-btn h-9 px-4 rounded-xl text-white text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Buat Prefix
          </button>
        </div>

        {prefixError && <p className="text-xs text-rose-500">{prefixError}</p>}

        <div className="divide-y divide-slate-200 dark:divide-blue-400/15 pt-1">
          {prefixes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
              Belum ada metadata prefix tersimpan.
            </p>
          ) : (
            prefixes.map((p) => (
              <div key={p.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-slate-900 dark:text-white truncate">
                    {p.displayName} <span className="font-mono font-normal text-slate-500">({p.id})</span>
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {p.windowsVersion} · {p.arch} · {p.dpi} DPI · GPU: {p.graphicsBackend}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const next = prefixes.filter((x) => x.id !== p.id);
                    setPrefixes(next);
                    savePrefixes(next);
                  }}
                  aria-label={`Hapus prefix ${p.id}`}
                  className="h-8 px-2.5 rounded-lg hover:bg-rose-500/15 text-rose-500 text-xs inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus
                </button>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
