import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Copy,
  RefreshCw,
  Trash2,
  XCircle,
} from 'lucide-react';
import { probeBrowserGpu } from '../../utils/gpuProbe';
import {
  UNDETECTED_BROWSER_NATIVE_SNAPSHOT,
  formatVulkanApiVersion,
  loadGraphicsPreference,
  saveGraphicsPreference,
  selectGraphicsBackend,
  type GpuDiagnosticEntry,
  type GraphicsPreference,
  type NativeGpuProbeSnapshot,
} from '../../utils/gpuManager';
import type { GpuProbeResult } from '../../data/types';

interface GpuInspectorAppProps {
  onOpenSourceFile: (path: string) => void;
}

type PolicyScenarioId = 'real_browser' | 'vulkan_and_gles' | 'gles_fallback';

const POLICY_SCENARIOS: Record<
  PolicyScenarioId,
  { label: string; description: string; snapshot: NativeGpuProbeSnapshot }
> = {
  real_browser: {
    label: 'Browser Nyata',
    description:
      'Tanpa asumsi driver native — libvulkan.so & libEGL.so tidak dapat dimuat dari web browser.',
    snapshot: UNDETECTED_BROWSER_NATIVE_SNAPSHOT,
  },
  vulkan_and_gles: {
    label: 'Uji: Vulkan + GLES',
    description:
      'Simulasi pengujian kebijakan (bukan deteksi perangkat ini): Vulkan 1.3 & OpenGL ES 3.2 tersedia.',
    snapshot: {
      vulkan: {
        libLoaded: true,
        instanceOk: true,
        apiVersionRaw: (1 << 22) | (3 << 12) | 0,
        deviceCount: 1,
        hasGraphicsQueue: true,
        hasComputeQueue: true,
        vendor: 'Qualcomm',
        renderer: 'Contoh GPU Vulkan (Simulasi Uji)',
        error: '',
      },
      gles: {
        libLoaded: true,
        contextOk: true,
        major: 3,
        minor: 2,
        vendor: 'Qualcomm',
        renderer: 'Contoh GPU GLES (Simulasi Uji)',
        version: 'OpenGL ES 3.2',
        error: '',
      },
    },
  },
  gles_fallback: {
    label: 'Uji: Fallback GLES',
    description:
      'Simulasi pengujian kebijakan (bukan deteksi perangkat ini): Vulkan gagal inisialisasi, GLES 3.0 tersedia.',
    snapshot: {
      vulkan: {
        libLoaded: true,
        instanceOk: false,
        apiVersionRaw: 0,
        deviceCount: 0,
        hasGraphicsQueue: false,
        hasComputeQueue: false,
        vendor: '',
        renderer: '',
        error: 'vkCreateInstance gagal (VkResult=-9)',
      },
      gles: {
        libLoaded: true,
        contextOk: true,
        major: 3,
        minor: 0,
        vendor: 'ARM',
        renderer: 'Contoh Mali GLES (Simulasi Uji)',
        version: 'OpenGL ES 3.0',
        error: '',
      },
    },
  },
};

const PREFERENCE_OPTIONS: { id: GraphicsPreference; label: string }[] = [
  { id: 'auto', label: 'Auto (Vulkan → GLES)' },
  { id: 'vulkan', label: 'Prefer Vulkan' },
  { id: 'opengles', label: 'OpenGL ES' },
];

const SOURCE_LINKS = [
  { label: 'gpu_probe.cpp', path: 'core/native/src/main/cpp/gpu_probe.cpp' },
  { label: 'nexora_native.cpp', path: 'core/native/src/main/cpp/nexora_native.cpp' },
  { label: 'GpuDetector.kt', path: 'core/system/src/main/java/com/nexora/system/gpu/GpuDetector.kt' },
  { label: 'GpuManagerPane.kt', path: 'app/src/main/java/com/nexora/desktop/ui/GpuManagerPane.kt' },
];

function currentTimeStr(): string {
  const d = new Date();
  return [d.getHours(), d.getMinutes(), d.getSeconds()]
    .map((n) => String(n).padStart(2, '0'))
    .join(':');
}

export function GpuInspectorApp({ onOpenSourceFile }: GpuInspectorAppProps) {
  const [probe, setProbe] = useState<GpuProbeResult>(() => probeBrowserGpu());
  const [preference, setPreference] = useState<GraphicsPreference>(() =>
    loadGraphicsPreference()
  );
  const [scenario, setScenario] = useState<PolicyScenarioId>('real_browser');
  const [logsCleared, setLogsCleared] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [probeCount, setProbeCount] = useState(1);

  const selection = useMemo(
    () =>
      selectGraphicsBackend(
        preference,
        POLICY_SCENARIOS[scenario].snapshot,
        currentTimeStr()
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [preference, scenario, probeCount]
  );

  const visibleLogs: GpuDiagnosticEntry[] = logsCleared ? [] : selection.logs;

  const handlePreferenceChange = (next: GraphicsPreference) => {
    setPreference(next);
    saveGraphicsPreference(next);
    setLogsCleared(false);
    setCopiedMsg(null);
  };

  const handleRerun = () => {
    setProbe(probeBrowserGpu());
    setProbeCount((c) => c + 1);
    setLogsCleared(false);
    setCopiedMsg('Probing GPU dijalankan ulang.');
  };

  const handleCopyLogs = async () => {
    const text = [
      `=== NEXORA GPU Diagnostic Log ===`,
      `Host WebGL : ${probe.apiDetected} · ${probe.vendor} · ${probe.renderer}`,
      `Preferensi : ${preference}`,
      `Skenario   : ${POLICY_SCENARIOS[scenario].label}`,
      `Backend    : ${selection.selectedApi} (fallback=${selection.fallbackUsed})`,
      `Alasan     : ${selection.selectionReason}`,
      ...visibleLogs.map((l) => `[${l.timestamp}] [${l.severity}] ${l.message}`),
    ].join('\n');

    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsg('Log diagnostik GPU disalin ke clipboard.');
    } catch {
      setCopiedMsg('Clipboard tidak tersedia di konteks ini.');
    }
  };

  return (
    <div className="h-full overflow-y-auto p-4 sm:p-5 space-y-5 bg-white dark:bg-slate-950 nexora-scrollbar">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            GPU Manager &amp; Auto-Detection
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Probing WebGL nyata pada browser ini dan evaluasi kebijakan Vulkan / OpenGL ES Android
            (tanpa mengklaim driver yang belum terdeteksi).
          </p>
        </div>
        <button
          type="button"
          onClick={handleRerun}
          className="h-8 px-3 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 flex items-center gap-1.5 whitespace-nowrap shrink-0 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Uji Ulang GPU
        </button>
      </div>

      {/* Graphics Preference Selector */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/40 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Preferensi Backend Grafis (Persisten)
          </h4>
          <span
            className={
              selection.selectedApi === 'VULKAN'
                ? 'text-[11px] font-mono font-semibold text-blue-700 dark:text-blue-400'
                : selection.selectedApi === 'OPENGL_ES'
                  ? 'text-[11px] font-mono font-semibold text-amber-700 dark:text-amber-400'
                  : 'text-[11px] font-mono font-semibold text-rose-700 dark:text-rose-400'
            }
          >
            {selection.selectedApi === 'UNAVAILABLE'
              ? 'Belum Terdeteksi'
              : `${selection.selectedApi}${selection.fallbackUsed ? ' (fallback)' : ''}`}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          {PREFERENCE_OPTIONS.map((opt) => {
            const active = preference === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => handlePreferenceChange(opt.id)}
                className={`h-8 px-3 rounded-lg text-xs font-medium border whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-blue-600 border-blue-600 text-white'
                    : 'bg-white dark:bg-slate-950 border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {selection.selectionReason}
        </p>

        {/* Policy Simulator Selector */}
        <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            Sumber Data Probing Kebijakan Native:
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(POLICY_SCENARIOS) as PolicyScenarioId[]).map((id) => {
              const active = scenario === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setScenario(id);
                    setLogsCleared(false);
                    setCopiedMsg(null);
                  }}
                  className={`h-7 px-2.5 rounded-md text-[11px] font-medium border whitespace-nowrap transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900'
                      : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {POLICY_SCENARIOS[id].label}
                </button>
              );
            })}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {POLICY_SCENARIOS[scenario].description}
          </p>
        </div>
      </section>

      {/* Compatibility Checklist */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Pemeriksaan Kompatibilitas Native (Vulkan &amp; OpenGL ES)
          </h4>
          {scenario === 'real_browser' && (
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
              API: {formatVulkanApiVersion(0)}
            </span>
          )}
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          {selection.checks.map((check) => (
            <div key={check.id} className="px-4 py-2.5 flex items-start gap-2.5">
              {check.passed ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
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

      {/* Live Browser WebGL Probe */}
      <section className="space-y-2">
        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
          Deteksi GPU Browser Host (WebGL Nyata)
        </h4>
        <dl className="divide-y divide-slate-200 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">API Terdeteksi (Web)</dt>
            <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
              {probe.apiDetected}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Vendor</dt>
            <dd className="font-mono text-right text-slate-900 dark:text-slate-100 break-words">
              {probe.vendor}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
            <dt className="text-slate-500 shrink-0">Renderer</dt>
            <dd className="font-mono sm:text-right text-slate-900 dark:text-slate-100 break-words">
              {probe.renderer}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex flex-col sm:flex-row sm:justify-between gap-1 sm:gap-4">
            <dt className="text-slate-500 shrink-0">Versi / GLSL</dt>
            <dd className="font-mono sm:text-right text-slate-900 dark:text-slate-100 break-words">
              {probe.version} · {probe.shadingLanguageVersion}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Mode Rendering</dt>
            <dd className="text-slate-900 dark:text-slate-100">
              {probe.isSoftwareRenderer ? 'Software Rasterizer' : 'Hardware Accelerated'}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Max Texture / Viewport</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {probe.maxTextureSize.toLocaleString('id-ID')} px · {probe.maxViewportDims}
            </dd>
          </div>
          <div className="px-4 py-2.5 flex justify-between gap-4">
            <dt className="text-slate-500">Ekstensi WebGL</dt>
            <dd className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {probe.extensionsCount}
            </dd>
          </div>
        </dl>
      </section>

      {/* Diagnostic Logs */}
      <section className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Log Diagnostik GPU
          </h4>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleCopyLogs}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Copy className="w-3 h-3" />
              Salin Log
            </button>
            <button
              type="button"
              onClick={() => setLogsCleared(true)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap"
            >
              <Trash2 className="w-3 h-3" />
              Bersihkan
            </button>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 p-3 font-mono text-[11px] space-y-1.5">
          {visibleLogs.length === 0 ? (
            <div className="text-slate-500">Log dibersihkan. Tekan &ldquo;Uji Ulang GPU&rdquo; untuk menjalankan probe baru.</div>
          ) : (
            visibleLogs.map((entry, idx) => (
              <div key={`${entry.timestamp}-${idx}`} className="flex items-start gap-2 break-words">
                <span className="tabular-nums text-slate-400 shrink-0">{entry.timestamp}</span>
                <span
                  className={
                    entry.severity === 'ERROR'
                      ? 'text-rose-600 dark:text-rose-400 font-semibold shrink-0'
                      : entry.severity === 'WARN'
                        ? 'text-amber-600 dark:text-amber-400 font-semibold shrink-0'
                        : 'text-emerald-600 dark:text-emerald-400 font-semibold shrink-0'
                  }
                >
                  [{entry.severity}]
                </span>
                <span className="text-slate-700 dark:text-slate-200 min-w-0 flex-1">
                  {entry.message}
                </span>
              </div>
            ))
          )}
        </div>

        {copiedMsg && (
          <p className="text-[11px] text-blue-600 dark:text-blue-400 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3 shrink-0" />
            {copiedMsg}
          </p>
        )}
      </section>

      {/* Source Links */}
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
    </div>
  );
}
