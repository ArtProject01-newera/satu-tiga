import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FileSearch,
  Layers,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Upload,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { GpuProbeResult } from '../../../data/types';
import { formatBytes } from '../../../utils/cryptoAndApk';
import {
  ANDROID_RUNTIME_ENGINE_AUDIT,
  UPSTREAM_NOTICES,
  WINLATOR_ARCHITECTURE_REFERENCE,
  evaluateBuiltInCatalogReadiness,
  getComponentVerificationStatus,
  selectAutoGraphicsBackend,
  type BuiltInEngineComponent,
  type ComponentVerificationStatus,
} from '../../../utils/builtInRuntimeCatalog';
import {
  detectActualRuntimeArchitecture,
  getEmbeddedManifestForAbi,
  toBuiltInEngineComponents,
  type ActualRuntimeArchitecture,
} from '../../../utils/dynamicRuntimeManifest';
import {
  inspectElfBytes,
  inspectRuntimeBundleZip,
  type ElfInspectionResult,
  type RuntimeBundleInspectionReport,
} from '../../../utils/elfInspector';
import {
  validateRuntimeManifest,
  type ManifestValidationResult,
  type RuntimeInstallState,
} from '../../../utils/runtimeInstallerEngine';

const COMPONENT_STATUS_BADGE: Record<ComponentVerificationStatus, string> = {
  'NOT INSTALLED': 'text-slate-600 dark:text-slate-300 bg-slate-500/10 border-slate-400/25',
  DOWNLOADING: 'text-sky-700 dark:text-sky-200 bg-sky-500/15 border-sky-400/35',
  VERIFYING: 'text-indigo-700 dark:text-indigo-200 bg-indigo-500/15 border-indigo-400/35',
  VERIFIED: 'text-teal-700 dark:text-teal-200 bg-teal-500/15 border-teal-400/35',
  FAILED: 'text-rose-700 dark:text-rose-200 bg-rose-500/15 border-rose-400/35',
  READY: 'text-emerald-700 dark:text-emerald-200 bg-emerald-500/15 border-emerald-400/35',
};

export interface BuiltInComponentsPanelProps {
  gpu: GpuProbeResult;
  activeArch?: ActualRuntimeArchitecture;
  dynamicComponents?: BuiltInEngineComponent[];
  manifestFileName?: string;
  verifiedIds?: readonly string[];
  failedIds?: readonly string[];
  activeState?: RuntimeInstallState;
  busy?: boolean;
  onDownloadComponent?: (componentId: string) => void;
  onRepairRuntime?: () => void;
}

export function BuiltInComponentsPanel({
  gpu,
  activeArch,
  dynamicComponents,
  manifestFileName,
  verifiedIds = [],
  failedIds = [],
  activeState,
  busy = false,
  onDownloadComponent,
  onRepairRuntime,
}: BuiltInComponentsPanelProps) {
  const resolvedArch = useMemo(
    () => activeArch ?? detectActualRuntimeArchitecture(),
    [activeArch]
  );
  const isArmv7 = resolvedArch.activeAbi === 'armeabi-v7a';
  const activeComponents = useMemo(() => {
    const source =
      dynamicComponents ??
      toBuiltInEngineComponents(getEmbeddedManifestForAbi(resolvedArch.activeAbi));
    return source.filter((c) =>
      isArmv7
        ? c.androidAbi === 'armeabi-v7a' &&
          c.role !== 'cpu_translation_x64' &&
          !c.id.toLowerCase().includes('box64')
        : c.androidAbi === 'arm64-v8a'
    );
  }, [dynamicComponents, resolvedArch.activeAbi, isArmv7]);
  const activeManifestLabel = manifestFileName ?? resolvedArch.manifestFileName;
  const autoGpu = useMemo(() => selectAutoGraphicsBackend(gpu), [gpu]);
  const readiness = useMemo(
    () => evaluateBuiltInCatalogReadiness(activeComponents),
    [activeComponents]
  );
  const verifiedSet = useMemo(() => new Set(verifiedIds), [verifiedIds]);
  const failedSet = useMemo(() => new Set(failedIds), [failedIds]);

  return (
    <div className="space-y-4">
      {/* Live Automatic Graphics Backend Card */}
      <section className="artdesk-card rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Cpu className="w-4 h-4 text-sky-400" />
              Seleksi Backend Grafis Otomatis
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Zero konfigurasi — NEXORA mendeteksi vendor GPU secara langsung dan tidak pernah memaksakan Turnip di GPU non-Adreno.
            </p>
          </div>
          <span className="text-[11px] font-mono font-semibold text-sky-600 dark:text-sky-300 whitespace-nowrap">
            {autoGpu.selectedBackend}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-xl artdesk-subcard">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Vendor GPU</div>
            <div className="font-semibold text-slate-900 dark:text-white mt-0.5">
              {autoGpu.vendorDetected}
            </div>
            <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
              {gpu.apiDetected}
            </div>
          </div>
          <div className="p-3 rounded-xl artdesk-subcard">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">Turnip (Adreno)</div>
            <div className="font-semibold mt-0.5 flex items-center gap-1.5">
              {autoGpu.turnipAllowed ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-emerald-600 dark:text-emerald-300">Didukung (Jika Dibundel)</span>
                </>
              ) : (
                <>
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
                  <span className="text-amber-700 dark:text-amber-300">Dinonaktifkan Otomatis</span>
                </>
              )}
            </div>
          </div>
          <div className="p-3 rounded-xl artdesk-subcard">
            <div className="text-[11px] text-slate-500 dark:text-slate-400">DXVK / VKD3D</div>
            <div className="font-semibold font-mono text-[11px] text-slate-900 dark:text-white mt-1">
              DXVK: {autoGpu.dxvkEligible ? 'Eligibel' : 'Off'} · VKD3D:{' '}
              {autoGpu.vkd3dEligible ? 'Eligibel' : 'Off'}
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {autoGpu.reason}
        </p>
      </section>

      {/* Dynamic Architecture-Specific Component Repository Matrix */}
      <section className="artdesk-card rounded-2xl overflow-hidden">
        <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-400" />
              Komponen Runtime ({resolvedArch.shortLabel})
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Dimuat dinamis dari <span className="font-mono">{activeManifestLabel}</span> — hanya komponen kompatibel <span className="font-mono">{resolvedArch.activeAbi}</span> yang ditampilkan.
            </p>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {readiness.bundledCount}/{readiness.totalComponents} terverifikasi ·{' '}
            {formatBytes(readiness.verifiedStorageBytes)}
          </span>
        </div>

        <div className="divide-y divide-slate-200 dark:divide-blue-400/15">
          {activeComponents.map((comp) => {
            let status: ComponentVerificationStatus = getComponentVerificationStatus(
              comp,
              verifiedSet,
              failedSet
            );
            if (status === 'NOT INSTALLED' && comp.required) {
              if (activeState === 'DOWNLOADING') status = 'DOWNLOADING';
              else if (activeState === 'VERIFYING') status = 'VERIFYING';
            }
            if (status === 'VERIFIED' && activeState === 'READY') {
              status = 'READY';
            }
            return (
              <div key={comp.id} className="p-4 sm:px-5 space-y-2 text-xs">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="min-w-0 flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      {comp.name}
                    </span>
                    <span className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400">
                      {comp.category} · v{comp.version ?? '—'} · {comp.license}
                    </span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-md border font-mono text-[10.5px] font-semibold whitespace-nowrap self-start sm:self-auto ${COMPONENT_STATUS_BADGE[status]}`}
                  >
                    {status}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {comp.summary}
                </p>
                {comp.upstreamLatestRef && (
                  <p className="text-[11px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                    Info upstream: {comp.upstreamLatestRef}
                  </p>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  <div>
                    <span className="opacity-75">ABI: </span>
                    <span className="text-slate-700 dark:text-slate-200">{comp.androidAbi}</span>
                  </div>
                  <div>
                    <span className="opacity-75">Ukuran: </span>
                    <span className="text-slate-700 dark:text-slate-200">
                      {comp.fileSizeBytes ? formatBytes(comp.fileSizeBytes) : 'null (belum dibangun)'}
                    </span>
                  </div>
                  <div>
                    <span className="opacity-75">URL: </span>
                    <span className="text-slate-700 dark:text-slate-200">
                      {comp.releaseArtifactUrl ? 'HTTPS resmi' : 'Belum dirilis'}
                    </span>
                  </div>
                  <div>
                    <span className="opacity-75">SHA-256: </span>
                    <span className="text-slate-700 dark:text-slate-200">
                      {comp.verifiedSha256
                        ? `${comp.verifiedSha256.slice(0, 12)}…`
                        : 'null (menunggu CI)'}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 dark:text-slate-400">
                  <span>Target EXE: {comp.windowsTargetArch}</span>
                  <span>Upstream: {comp.upstreamProject}</span>
                  <a
                    href={comp.upstreamRepoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sky-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
                  >
                    Source Resmi
                    <ExternalLink className="w-3 h-3" />
                  </a>
                  <span>{comp.required ? 'Inti (Wajib)' : 'Opsional'}</span>
                  <span className="opacity-80">{comp.availabilityLabel}</span>
                  {(comp.id === 'wine-arm64' ||
                    comp.id === 'box64-dynarec' ||
                    comp.id === 'wine-arm32' ||
                    comp.id === 'box86-dynarec') &&
                    onDownloadComponent && (
                      <span className="ml-auto inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => onDownloadComponent(comp.id)}
                          className="h-7 px-2.5 rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 text-sky-800 dark:text-sky-200 text-[10.5px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          {comp.id === 'wine-arm32'
                            ? 'Download Wine 32-bit'
                            : comp.id === 'box86-dynarec'
                              ? 'Download Box86'
                              : comp.id === 'wine-arm64'
                                ? 'Download Wine'
                                : 'Download Box64'}
                        </button>
                        {onRepairRuntime && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={onRepairRuntime}
                            className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/25 hover:bg-slate-500/10 text-slate-700 dark:text-slate-200 text-[10.5px] font-medium inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                          >
                            <Wrench className="w-3 h-3" />
                            Repair
                          </button>
                        )}
                      </span>
                    )}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <details className="artdesk-card rounded-2xl overflow-hidden text-xs group">
        <summary className="p-4 sm:px-5 cursor-pointer select-none font-semibold text-slate-800 dark:text-slate-100 flex items-center justify-between gap-2 list-none">
          <span>Alat Developer — Verifikasi Berkas &amp; Manifest Lokal</span>
          <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
            Opsional · Klik untuk membuka
          </span>
        </summary>
        <div className="p-4 sm:p-5 pt-0 space-y-4 border-t border-slate-200 dark:border-blue-400/15">
          <LocalElfAndBundleVerifierPanel targetAbi={resolvedArch.activeAbi} />
          <ManifestValidatorPanel targetAbi={resolvedArch.activeAbi} />
        </div>
      </details>
      <div className="px-1 pt-1 text-[11px] font-mono text-slate-500 dark:text-slate-400 text-center">
        {resolvedArch.bottomBarLabel}
      </div>
      {!isArmv7 && <AndroidRuntimeAuditPanel />}
    </div>
  );
}

export function AndroidRuntimeAuditPanel() {
  const fixedCount = ANDROID_RUNTIME_ENGINE_AUDIT.filter(
    (item) => item.status === 'fixed_in_source'
  ).length;
  const blockerCount = ANDROID_RUNTIME_ENGINE_AUDIT.filter(
    (item) => item.status === 'blocked_external_artifact'
  ).length;

  return (
    <section className="artdesk-card rounded-2xl overflow-hidden text-xs">
      <div className="p-4 sm:px-5 border-b border-slate-200 dark:border-blue-400/15 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <Wrench className="w-4 h-4 text-sky-400" />
            Hasil Audit Engine Runtime Android ARM64
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Daftar bug nyata yang telah diperbaiki pada source code vs blocker binary upstream yang belum dibangun.
          </p>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          {fixedCount} diperbaiki · {blockerCount} blocker artefak
        </span>
      </div>

      <div className="divide-y divide-slate-200 dark:divide-blue-400/15">
        {ANDROID_RUNTIME_ENGINE_AUDIT.map((finding) => {
          const isBlocker = finding.status === 'blocked_external_artifact';
          return (
            <div key={finding.id} className="p-4 sm:px-5 flex items-start gap-3">
              <span className="mt-0.5 shrink-0">
                {isBlocker ? (
                  <ShieldAlert className="w-4 h-4 text-amber-500" />
                ) : (
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                )}
              </span>
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <span className="font-semibold text-slate-900 dark:text-white">
                    {finding.title}
                  </span>
                  <span className="font-mono text-[10.5px] text-slate-500 dark:text-slate-400">
                    {finding.area}
                  </span>
                </div>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  {finding.detail}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LocalElfAndBundleVerifierPanel({
  targetAbi,
}: {
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
} = {}) {
  const effectiveAbi = useMemo(
    () => targetAbi ?? detectActualRuntimeArchitecture().activeAbi,
    [targetAbi]
  );
  const isArmv7Target = effectiveAbi === 'armeabi-v7a';
  const elfSpecLabel = isArmv7Target ? 'ELF32 ARM (EM_ARM=40)' : 'ELF64 AArch64 (EM_AARCH64=183)';
  const rejectedArchLabel = isArmv7Target ? 'x86 / x86_64 / ELF64 AArch64' : 'x86 / x86_64 / ARM32';
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [inspecting, setInspecting] = useState(false);
  const [elfReport, setElfReport] = useState<ElfInspectionResult | null>(null);
  const [zipReport, setZipReport] = useState<RuntimeBundleInspectionReport | null>(null);

  const handleFileSelected = async (file: File | undefined) => {
    if (!file) return;
    setInspecting(true);
    setElfReport(null);
    setZipReport(null);
    try {
      const buf = await file.arrayBuffer();
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.zip')) {
        setZipReport(await inspectRuntimeBundleZip(buf, file.name, effectiveAbi));
      } else {
        setElfReport(inspectElfBytes(new Uint8Array(buf), file.name, effectiveAbi));
      }
    } finally {
      setInspecting(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <section className="artdesk-card rounded-2xl p-4 sm:p-5 space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <FileSearch className="w-4 h-4 text-sky-400" />
            Verifier Lokal {elfSpecLabel} &amp; Paket ZIP Runtime
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Inspeksi binary <span className="font-mono">.so</span> / ELF atau arsip <span className="font-mono">.zip</span> secara lokal untuk ABI <span className="font-mono">{effectiveAbi}</span>: menghitung ukuran, SHA-256 asli, Zip Slip, dan menolak <span className="font-mono">{rejectedArchLabel}</span>.
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={inspecting}
          className="h-8 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          {inspecting ? 'Memeriksa...' : 'Pilih .so / .zip'}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".so,.zip,.elf,application/zip,application/octet-stream"
          className="hidden"
          onChange={(e) => void handleFileSelected(e.target.files?.[0])}
        />
      </div>

      {elfReport && (() => {
        const isCompatible = elfReport.isTargetAbiCompatible ?? (isArmv7Target ? Boolean(elfReport.isArmv7Compatible) : elfReport.isArm64V8aCompatible);
        return (
        <div
          className={`p-3 rounded-xl border space-y-1.5 ${
            isCompatible
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-950 dark:text-emerald-100'
              : 'bg-rose-500/10 border-rose-400/35 text-rose-950 dark:text-rose-100'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {isCompatible ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span>{elfReport.fileName}</span>
            <span className="font-mono text-[11px] opacity-80">
              {formatBytes(elfReport.sizeBytes)}
            </span>
          </div>
          <div className="font-mono text-[11px] opacity-90">
            Kelas: {elfReport.elfClass} ({elfReport.endian}) · Arsitektur: {elfReport.machineName}{' '}
            ({elfReport.machineHex}) · Tipe: {elfReport.elfTypeLabel}
          </div>
          <div className="font-mono text-[10.5px] opacity-85 space-y-0.5 pt-1 border-t border-current/15">
            <div>
              Linker (PT_INTERP): {elfReport.interpreter ?? '— (tidak ada / shared library)'}
              {elfReport.soname ? ` · SONAME: ${elfReport.soname}` : ''}
            </div>
            <div>
              Align PT_LOAD:{' '}
              {elfReport.maxLoadAlignBytes !== null
                ? `${elfReport.maxLoadAlignBytes} B (${elfReport.pageSize16kAligned ? '16KB OK' : '<16KB warning'})`
                : '— (tidak ada PT_LOAD)'}
            </div>
            <div>
              DT_NEEDED ({elfReport.neededLibraries.length}):{' '}
              {elfReport.neededLibraries.length > 0
                ? elfReport.neededLibraries.join(', ')
                : 'statis / tidak terbaca'}
            </div>
            {elfReport.graphicsDependencies.length > 0 && (
              <div>
                Deps Grafis: {elfReport.graphicsDependencies.join(', ')}
              </div>
            )}
          </div>
          {elfReport.linkWarnings.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300">
              {elfReport.linkWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {elfReport.errorMessage && (
            <div className="text-[11px] leading-relaxed">{elfReport.errorMessage}</div>
          )}
        </div>
        );
      })()}

      {zipReport && (
        <div
          className={`p-3 rounded-xl border space-y-1.5 ${
            zipReport.passed
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-950 dark:text-emerald-100'
              : 'bg-rose-500/10 border-rose-400/35 text-rose-950 dark:text-rose-100'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            {zipReport.passed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span>{zipReport.fileName}</span>
            <span className="font-mono text-[11px] opacity-80">
              {formatBytes(zipReport.sizeBytes)} · {zipReport.entryCount} file
            </span>
          </div>
          <div className="font-mono text-[10.5px] break-all opacity-90">
            SHA-256: {zipReport.sha256}
          </div>
          <div className="font-mono text-[11px] opacity-90">
            ELF {isArmv7Target ? 'ARMv7 (ELF32)' : 'ARM64 (ELF64)'} valid:{' '}
            {zipReport.targetElfCount ?? (isArmv7Target ? (zipReport.armv7ElfCount ?? 0) : zipReport.arm64ElfCount)}
            /{zipReport.elfEntries.length} · Zip Slip: {zipReport.unsafeEntries.length}
          </div>
          {zipReport.allNeededLibraries.length > 0 && (
            <div className="font-mono text-[10.5px] opacity-85 break-all">
              DT_NEEDED unik ({zipReport.allNeededLibraries.length}):{' '}
              {zipReport.allNeededLibraries.join(', ')}
            </div>
          )}
          {zipReport.graphicsDependencies.length > 0 && (
            <div className="font-mono text-[10.5px] opacity-85">
              Deps Grafis: {zipReport.graphicsDependencies.join(', ')}
            </div>
          )}
          {zipReport.linkWarnings.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300">
              {zipReport.linkWarnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {zipReport.failureReasons.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {zipReport.failureReasons.map((reason) => (
                <li key={reason}>{reason}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export function ManifestValidatorPanel({
  targetAbi,
}: {
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
} = {}) {
  const effectiveAbi = useMemo(
    () => targetAbi ?? detectActualRuntimeArchitecture().activeAbi,
    [targetAbi]
  );
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [rawText, setRawText] = useState('');
  const [validation, setValidation] = useState<ManifestValidationResult | null>(null);
  const [parseError, setParseError] = useState<string | null>(null);

  const runValidation = (jsonText: string) => {
    setParseError(null);
    setValidation(null);
    const trimmed = jsonText.trim();
    if (!trimmed) {
      setParseError('Muat file RuntimeManifest.json atau tempel isi JSON terlebih dahulu.');
      return;
    }
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      setValidation(validateRuntimeManifest(parsed, effectiveAbi));
    } catch {
      setParseError('File atau teks bukan JSON yang valid.');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    setRawText(text);
    runValidation(text);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <section className="artdesk-card rounded-2xl p-4 sm:p-5 space-y-3 text-xs">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" />
            Validator Manifest Resmi (Opsional — Lokal)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Uji file <span className="font-mono">{effectiveAbi === 'armeabi-v7a' ? 'runtime-armv7.json' : 'runtime-arm64.json'}</span> dari rilis GitHub Actions sebelum di-bundle: memeriksa HTTPS, host non-placeholder, ABI <span className="font-mono">{effectiveAbi}</span>, ukuran &gt; 0, dan format SHA-256.
          </p>
        </div>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="h-8 px-3 rounded-xl bg-white dark:bg-[#0b1538] hover:bg-blue-500/12 border border-slate-300 dark:border-blue-400/25 text-slate-800 dark:text-slate-100 text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
        >
          <Upload className="w-3.5 h-3.5" />
          Muat .json
        </button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => void handleFile(e.target.files?.[0])}
        />
      </div>

      <textarea
        value={rawText}
        onChange={(e) => setRawText(e.target.value)}
        rows={3}
        placeholder='{"schemaVersion": 1, "components": [...]}'
        className="w-full rounded-xl border border-slate-300 dark:border-blue-400/25 bg-white dark:bg-[#070f2b] p-2.5 font-mono text-[11px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/40"
      />
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => runValidation(rawText)}
          className="h-8 px-3 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-medium inline-flex items-center gap-1.5"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          Validasi Manifest
        </button>
        {rawText && (
          <button
            type="button"
            onClick={() => {
              setRawText('');
              setValidation(null);
              setParseError(null);
            }}
            className="h-8 px-2.5 rounded-xl text-slate-500 hover:bg-slate-500/10 text-xs"
          >
            Bersihkan
          </button>
        )}
      </div>

      {parseError && (
        <div className="p-2.5 rounded-xl bg-rose-500/10 border border-rose-400/35 text-rose-800 dark:text-rose-200 text-[11px]">
          {parseError}
        </div>
      )}

      {validation && (
        <div
          className={`p-3 rounded-xl border space-y-1.5 ${
            validation.valid
              ? 'bg-emerald-500/10 border-emerald-400/35 text-emerald-950 dark:text-emerald-100'
              : 'bg-rose-500/10 border-rose-400/35 text-rose-950 dark:text-rose-100'
          }`}
        >
          <div className="font-semibold flex items-center gap-2">
            {validation.valid ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500 shrink-0" />
            )}
            <span>
              {validation.valid
                ? `Manifest valid (${validation.orderedComponents.length} komponen terurut)`
                : `Manifest ditolak (${validation.errors.length} error)`}
            </span>
          </div>
          {validation.errors.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px]">
              {validation.errors.map((err) => (
                <li key={err}>{err}</li>
              ))}
            </ul>
          )}
          {validation.warnings.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-amber-700 dark:text-amber-300">
              {validation.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

export interface ArchitectureMatrixCardProps {
  activeAbi?: 'arm64-v8a' | 'armeabi-v7a';
  hostCompatible?: boolean;
  guestReady?: boolean;
  translationAvailable?: boolean;
  hostStatusLabel?: string;
  guestStatusLabel?: string;
  translationStatusLabel?: string;
}

export function ArchitectureMatrixCard({
  activeAbi,
  hostCompatible,
  guestReady,
  translationAvailable,
  hostStatusLabel,
  guestStatusLabel,
  translationStatusLabel,
}: ArchitectureMatrixCardProps = {}) {
  const effectiveAbi = activeAbi ?? detectActualRuntimeArchitecture().activeAbi;
  const isArmv7 = effectiveAbi === 'armeabi-v7a';
  const columns = [
    {
      title: isArmv7 ? '1. Host Android: armeabi-v7a' : '1. Host Android: arm64-v8a',
      body: isArmv7 ? (
        <>
          Seluruh binary native Android wajib dikompilasi khusus ABI{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">armeabi-v7a</span> (ELF32{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">EM_ARM=40</span>) untuk Android 10+ 32-bit.
        </>
      ) : (
        <>
          Seluruh binary native Android (JNI, Wine host, translator, driver) wajib dikompilasi khusus ABI{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">arm64-v8a</span> untuk Android 10+ (API 29).
        </>
      ),
      ok: Boolean(hostCompatible),
      status:
        hostStatusLabel ??
        (hostCompatible
          ? 'Kompatibel'
          : isArmv7
            ? 'Perlu perangkat ARMv7 Android 10+'
            : 'Perlu perangkat ARM64 Android 10+'),
    },
    {
      title: '2. Windows Guest (EXE)',
      body: isArmv7 ? (
        <>
          Mode ARMv7 32-bit memprioritaskan executable Windows{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">x86 (32-bit)</span> melalui Wine 32-bit.
        </>
      ) : (
        <>
          Arsitektur EXE <span className="font-mono text-sky-600 dark:text-sky-200">x86_64</span>,{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">ARM64</span>, atau{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">x86</span> dipisahkan secara tegas dari ABI host Android.
        </>
      ),
      ok: Boolean(guestReady),
      status: guestStatusLabel ?? (guestReady ? 'Siap digunakan' : 'Menunggu runtime terverifikasi'),
    },
    {
      title: '3. Translation Layer',
      body: isArmv7 ? (
        <>
          Executable <span className="font-mono text-sky-600 dark:text-sky-200">x86</span> memakai Wine 32-bit dan{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">Box86</span> hanya bila dibutuhkan. Box64 tidak digunakan.
        </>
      ) : (
        <>
          EXE <span className="font-mono text-sky-600 dark:text-sky-200">x86_64</span> memerlukan Wine +{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">Box64</span> (uji bionic, seccomp, W^X). EXE{' '}
          <span className="font-mono text-sky-600 dark:text-sky-200">x86</span> 32-bit butuh WoW64/Box86.
        </>
      ),
      ok: Boolean(translationAvailable),
      status: translationStatusLabel ?? (translationAvailable ? 'Tersedia' : 'Belum terpasang / terverifikasi'),
    },
  ];

  return (
    <section className="artdesk-card rounded-2xl p-4 sm:p-4.5 space-y-3 text-xs">
      <div className="flex items-center gap-2.5">
        <span className="w-7 h-7 rounded-lg bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
          <ShieldCheck className="w-4 h-4 text-emerald-500 dark:text-emerald-300" />
        </span>
        <h3 className="text-[13.5px] font-semibold tracking-tight text-slate-900 dark:text-white">
          Pemisahan ABI Host Android vs Arsitektur EXE Windows
        </h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {columns.map((col) => (
          <div
            key={col.title}
            className="artdesk-subcard rounded-xl p-3 flex flex-col justify-between gap-2.5 min-w-0"
          >
            <div className="space-y-1">
              <div className="font-semibold text-[12px] text-slate-900 dark:text-white">
                {col.title}
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                {col.body}
              </p>
            </div>
            <div
              className={`flex items-center gap-1.5 text-[11px] font-medium pt-1.5 border-t border-slate-200/70 dark:border-blue-400/15 ${
                col.ok
                  ? 'text-emerald-600 dark:text-emerald-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}
            >
              {col.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="truncate">{col.status}</span>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

export function LicensesAndAttributionPanel() {
  return (
    <div className="space-y-4">
      <section className="artdesk-card rounded-2xl p-4 sm:p-5 space-y-2.5 text-xs">
        <div className="flex items-center gap-2">
          <Scale className="w-4 h-4 text-sky-400 shrink-0" />
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
            Atribusi Upstream &amp; Kepatuhan Lisensi
          </h3>
        </div>
        <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
          NEXORA tidak mengklaim membangun ulang Wine, Box64, Box86, Mesa, DXVK, atau VKD3D dari nol. Arsitektur integrasi mengacu pada proyek open-source{' '}
          <a
            href={WINLATOR_ARCHITECTURE_REFERENCE.repoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-600 dark:text-sky-300 hover:underline font-medium"
          >
            Winlator ({WINLATOR_ARCHITECTURE_REFERENCE.license})
          </a>
          . Setiap distribusi binary di masa depan wajib menyertakan teks lisensi lengkap dan tautan source code sesuai kewajiban LGPL-2.1, MIT, dan zlib.
        </p>
      </section>

      <section className="artdesk-card rounded-2xl overflow-hidden">
        <div className="divide-y divide-slate-200 dark:divide-blue-400/15">
          {UPSTREAM_NOTICES.map((notice) => (
            <div key={notice.project} className="p-4 sm:px-5 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-semibold text-slate-900 dark:text-white">
                  {notice.project}
                </div>
                <span className="font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-300">
                  {notice.license}
                </span>
              </div>
              <p className="text-slate-600 dark:text-slate-300">{notice.roleInNexora}</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Kewajiban: {notice.obligations}
              </p>
              <a
                href={notice.repoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-sky-600 dark:text-sky-300 hover:underline inline-flex items-center gap-1"
              >
                {notice.repoUrl}
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

