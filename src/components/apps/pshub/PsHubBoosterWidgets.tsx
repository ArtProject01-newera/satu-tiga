import {
  Activity,
  CheckCircle2,
  Cpu,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Loader2,
  Maximize2,
  MemoryStick,
  Settings,
  Zap,
} from 'lucide-react';
import {
  PSP_BOOSTER_MODES,
  derivePspCoreMonitorState,
  type PspBoosterModeId,
  type PpssppStatus,
} from '../../../utils/psHubEngine';
import { formatBytesMb, type GameBoosterTelemetry } from '../../../utils/gameBoosterEngine';
import type { NativeAndroidStorageSummary } from '../../../utils/applicationLaunchManager';

export interface PspBoosterExecutionState {
  status: 'idle' | 'activating' | 'success' | 'warning' | 'error';
  message: string | null;
  steps: Array<{ label: string; ok: boolean; detail: string }>;
  lastActivatedAtMs: number | null;
}

export function PspQuickActionsGrid({
  onOpenGame,
  onOpenGraphics,
  onOpenDisplay,
  onOpenControls,
}: {
  onOpenGame: () => void;
  onOpenGraphics: () => void;
  onOpenDisplay: () => void;
  onOpenControls: () => void;
}) {
  const items = [
    {
      id: 'open-game',
      label: 'Buka Game',
      icon: FolderOpen,
      onClick: onOpenGame,
      iconColor: '#168BFF',
      glowBg: 'radial-gradient(circle at 50% 35%, rgba(22,139,255,0.28), transparent 70%)',
    },
    {
      id: 'graphics',
      label: 'Pengaturan Grafis',
      icon: Settings,
      onClick: onOpenGraphics,
      iconColor: '#A855F7',
      glowBg: 'radial-gradient(circle at 50% 35%, rgba(121,40,255,0.3), transparent 70%)',
    },
    {
      id: 'display',
      label: 'Pengaturan Layar',
      icon: Maximize2,
      onClick: onOpenDisplay,
      iconColor: '#00E69A',
      glowBg: 'radial-gradient(circle at 50% 35%, rgba(0,230,154,0.24), transparent 70%)',
    },
    {
      id: 'controls',
      label: 'Kontrol',
      icon: Gamepad2,
      onClick: onOpenControls,
      iconColor: '#FF9E2C',
      glowBg: 'radial-gradient(circle at 50% 35%, rgba(255,158,44,0.24), transparent 70%)',
    },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {items.map((item) => {
        const Icon = item.icon;
        return (
          <button
            key={item.id}
            type="button"
            onClick={item.onClick}
            className="nexora-ps-glass nexora-ps-card-interactive group relative flex flex-col items-center justify-center gap-2 rounded-2xl px-3 py-4 min-h-[104px] text-center overflow-hidden cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF]"
            style={{ backgroundImage: item.glowBg }}
          >
            <Icon
              className="w-7 h-7 sm:w-8 sm:h-8 transition-transform duration-200 group-hover:scale-110"
              style={{ color: item.iconColor }}
            />
            <span className="text-xs font-semibold text-white leading-tight">
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

export function PspGameBoosterPanel({
  mode,
  execution,
  onSelectMode,
  onActivateBooster,
}: {
  mode: PspBoosterModeId;
  execution: PspBoosterExecutionState;
  onSelectMode: (nextMode: PspBoosterModeId) => void;
  onActivateBooster: () => void;
}) {
  const activeMeta =
    PSP_BOOSTER_MODES.find((m) => m.id === mode) ?? PSP_BOOSTER_MODES[2];
  const isActivating = execution.status === 'activating';

  // Gauge arc math (240° sweep)
  const arcTotal = 264; // circumference for ~240° at r=63
  const fillRatio =
    mode === 'max_performance' ? 1 : mode === 'performance' ? 0.78 : 0.56;
  const strokeOffset = arcTotal * (1 - fillRatio);

  return (
    <div className="nexora-ps-glass rounded-3xl p-4 sm:p-5 flex flex-col justify-between gap-4 relative overflow-hidden">
      <div
        className="pointer-events-none absolute -top-14 left-1/2 -translate-x-1/2 w-56 h-56 rounded-full opacity-25 blur-3xl"
        style={{
          background:
            'radial-gradient(circle, rgba(22,139,255,0.65) 0%, rgba(121,40,255,0.45) 55%, transparent 72%)',
        }}
      />

      {/* Glowing Arc Gauge */}
      <div className="relative flex flex-col items-center justify-center pt-1">
        <div className="relative w-44 h-40 sm:w-48 sm:h-44 flex items-center justify-center">
          <svg
            viewBox="0 0 160 160"
            className="w-full h-full overflow-visible"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="nexoraBoosterArcGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#00D9FF" />
                <stop offset="48%" stopColor="#168BFF" />
                <stop offset="100%" stopColor="#7928FF" />
              </linearGradient>
            </defs>
            {/* Background track arc */}
            <circle
              cx="80"
              cy="80"
              r="63"
              fill="none"
              stroke="rgba(168,181,216,0.16)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray="264 400"
              transform="rotate(150 80 80)"
            />
            {/* Active neon gradient arc */}
            <circle
              cx="80"
              cy="80"
              r="63"
              fill="none"
              stroke="url(#nexoraBoosterArcGrad)"
              strokeWidth="10"
              strokeLinecap="round"
              strokeDasharray={`${arcTotal} 400`}
              strokeDashoffset={strokeOffset}
              transform="rotate(150 80 80)"
              style={{
                transition: 'stroke-dashoffset 320ms cubic-bezier(0.16, 1, 0.3, 1)',
                filter: 'drop-shadow(0 0 8px rgba(0,217,255,0.45))',
              }}
            />
          </svg>

          <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-5 pt-2">
            {isActivating ? (
              <Loader2 className="w-8 h-8 text-[#00D9FF] animate-spin mb-1" />
            ) : (
              <Gamepad2 className="w-8 h-8 text-[#D6E4FF] mb-1" />
            )}
            <div className="text-base sm:text-lg font-bold tracking-tight text-white leading-tight">
              {activeMeta.label}
            </div>
            <div className="text-[10.5px] font-semibold text-[#00D9FF] mt-0.5 tracking-wide">
              {activeMeta.badge}
            </div>
          </div>
        </div>
      </div>

      {/* Mode Selector (Balanced / Performance / Max Performance) */}
      <div
        className="grid grid-cols-3 gap-1 rounded-xl bg-[#050B25]/75 p-1 border border-[#168BFF]/20"
        role="group"
        aria-label="Pilih mode booster"
      >
        {PSP_BOOSTER_MODES.map((m) => {
          const active = m.id === mode;
          return (
            <button
              key={m.id}
              type="button"
              onClick={() => onSelectMode(m.id)}
              className={`rounded-lg py-2 px-1 text-[10.5px] font-semibold leading-tight transition-all cursor-pointer whitespace-nowrap truncate ${
                active
                  ? 'bg-gradient-to-r from-[#7928FF] to-[#168BFF] text-white shadow-[0_4px_14px_rgba(121,40,255,0.35)]'
                  : 'text-[#A8B5D8] hover:text-white hover:bg-white/5'
              }`}
              title={m.subtitle}
            >
              {m.id === 'max_performance' ? 'Max Perf' : m.label}
            </button>
          );
        })}
      </div>

      <p className="text-[11px] text-[#A8B5D8] text-center leading-relaxed -mt-1">
        {activeMeta.subtitle}
      </p>

      {/* Main Booster Button */}
      <button
        type="button"
        disabled={isActivating}
        onClick={onActivateBooster}
        className="nexora-ps-cta w-full rounded-2xl py-3.5 px-4 flex items-center justify-center gap-2 text-sm font-bold text-white tracking-wide cursor-pointer disabled:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF]"
      >
        {isActivating ? (
          <>
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>Mengaktifkan...</span>
          </>
        ) : (
          <>
            <Zap className="w-4 h-4 fill-white" />
            <span>AKTIFKAN BOOSTER</span>
          </>
        )}
      </button>

      {/* Honest Optimization Result */}
      {execution.message && (
        <div
          className={`rounded-xl border px-3 py-2 text-[11px] space-y-1.5 ${
            execution.status === 'success'
              ? 'border-[#00E69A]/35 bg-[#00E69A]/10 text-[#C8FFEC]'
              : execution.status === 'error'
                ? 'border-rose-400/35 bg-rose-500/10 text-rose-100'
                : 'border-[#00D9FF]/30 bg-[#050B25]/70 text-[#D7E6FF]'
          }`}
        >
          <div className="font-semibold leading-snug">{execution.message}</div>
          {execution.steps.length > 0 && (
            <div className="space-y-1 pt-1 border-t border-white/10">
              {execution.steps.map((s, idx) => (
                <div key={idx} className="text-[10.5px] leading-snug text-[#A8B5D8]">
                  <span className={s.ok ? 'text-[#00E69A] font-semibold' : 'text-amber-300 font-semibold'}>
                    {s.ok ? 'OK' : 'Info'}
                  </span>
                  {' · '}
                  <span className="text-white/90 font-medium">{s.label}:</span> {s.detail}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function PspSystemMonitorCard({
  ppssppStatus,
  telemetry,
  storageSummary,
  browserStorageEstimate,
  activeBackend,
  isNativeBridgeAvailable,
  onOpenDiagnostics,
}: {
  ppssppStatus: PpssppStatus;
  telemetry: GameBoosterTelemetry | null;
  storageSummary: NativeAndroidStorageSummary | null;
  browserStorageEstimate: { usageBytes: number; quotaBytes: number } | null;
  activeBackend: 'Vulkan' | 'OpenGL';
  isNativeBridgeAvailable: boolean;
  onOpenDiagnostics: () => void;
}) {
  // Honest Vulkan state
  const vulkanState: 'Aktif' | 'Tidak Aktif' | 'Tidak Tersedia' = (() => {
    const supported = ppssppStatus.vulkanSupported || telemetry?.vulkanSupported === true;
    if (!supported) return 'Tidak Tersedia';
    return activeBackend === 'Vulkan' ? 'Aktif' : 'Tidak Aktif';
  })();

  // Honest RAM state
  const ramUsed = telemetry?.ramUsedBytes ?? null;
  const ramTotal = telemetry?.ramTotalBytes ?? null;
  const ramPct =
    telemetry?.ramUsagePercent !== null && telemetry?.ramUsagePercent !== undefined
      ? Math.max(0, Math.min(100, telemetry.ramUsagePercent))
      : ramUsed !== null && ramTotal !== null && ramTotal > 0
        ? Math.max(0, Math.min(100, Math.round((ramUsed / ramTotal) * 100)))
        : null;

  // Honest Storage state (Android StatFs first; otherwise honest browser estimate if available)
  const storageUsed = storageSummary?.usedBytes ?? browserStorageEstimate?.usageBytes ?? null;
  const storageTotal = storageSummary?.totalBytes ?? browserStorageEstimate?.quotaBytes ?? null;
  const storageAvail =
    storageSummary?.availableBytes ??
    (browserStorageEstimate
      ? Math.max(0, browserStorageEstimate.quotaBytes - browserStorageEstimate.usageBytes)
      : null);
  const storagePct =
    storageUsed !== null && storageTotal !== null && storageTotal > 0
      ? Math.max(0, Math.min(100, Math.round((storageUsed / storageTotal) * 100)))
      : null;

  // Honest CPU device info (no fabricated CPU %!)
  const cpuArchLabel =
    telemetry?.cpuArch || ppssppStatus.deviceAbi || (isNativeBridgeAvailable ? 'ARM' : 'Web Preview');
  const cpuCoresLabel = telemetry?.cpuCores ? `${telemetry.cpuCores} core` : null;

  // Honest PSP Core state
  const coreStateLabel = derivePspCoreMonitorState(ppssppStatus, isNativeBridgeAvailable);
  const coreStateColor =
    coreStateLabel === 'Installed'
      ? 'text-[#00E69A]'
      : coreStateLabel === 'Not Tested'
        ? 'text-[#A8B5D8]'
        : coreStateLabel === 'Missing'
          ? 'text-amber-300'
          : 'text-rose-300';

  return (
    <div className="nexora-ps-glass rounded-3xl p-4 sm:p-5 space-y-3.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-[#00D9FF]" />
          <h3 className="text-sm font-bold text-white">Status Sistem</h3>
        </div>
        <button
          type="button"
          onClick={onOpenDiagnostics}
          className="text-[11px] font-semibold text-[#00D9FF] hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          Diagnostik
        </button>
      </div>

      {/* Vulkan */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-2 text-[#A8B5D8]">
          <CheckCircle2
            className={`w-4 h-4 ${
              vulkanState === 'Aktif'
                ? 'text-[#00E69A]'
                : vulkanState === 'Tidak Aktif'
                  ? 'text-[#00D9FF]'
                  : 'text-amber-300'
            }`}
          />
          <span>Vulkan</span>
        </span>
        <span
          className={`font-semibold ${
            vulkanState === 'Aktif'
              ? 'text-[#00E69A]'
              : vulkanState === 'Tidak Aktif'
                ? 'text-[#A8B5D8]'
                : 'text-amber-300'
          }`}
        >
          {vulkanState}
        </span>
      </div>

      {/* RAM */}
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[#A8B5D8]">
            <MemoryStick className="w-4 h-4 text-[#00E69A]" />
            <span>RAM</span>
          </span>
          <span className="font-mono text-[11px] font-medium text-white tabular-nums">
            {ramUsed !== null && ramTotal !== null
              ? `${formatBytesMb(ramUsed)} / ${formatBytesMb(ramTotal)}`
              : 'Tidak tersedia'}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-[#050B25]/90 overflow-hidden">
          <div
            className="h-full rounded-full transition-transform duration-300 origin-left"
            style={{
              transform: `scaleX(${ramPct !== null ? ramPct / 100 : 0})`,
              background:
                ramPct !== null && ramPct > 85
                  ? 'linear-gradient(90deg, #F59E0B, #EF4444)'
                  : 'linear-gradient(90deg, #00E69A, #00D9FF)',
            }}
          />
        </div>
        {telemetry && ramPct !== null && telemetry.source === 'web_preview' && (
          <div className="text-[10px] text-[#A8B5D8]/75">
            Sumber: JS Heap browser (bukan RAM fisik Android)
          </div>
        )}
      </div>

      {/* Penyimpanan */}
      <div className="space-y-1.5 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-[#A8B5D8]">
            <HardDrive className="w-4 h-4 text-[#168BFF]" />
            <span>Penyimpanan</span>
          </span>
          <span className="font-mono text-[11px] font-medium text-white tabular-nums">
            {storageAvail !== null && storageTotal !== null
              ? `${formatBytesMb(storageAvail)} bebas / ${formatBytesMb(storageTotal)}`
              : ppssppStatus.freeStorageMb
                ? `${Math.round(ppssppStatus.freeStorageMb)} MB bebas`
                : 'Tidak tersedia'}
          </span>
        </div>
        <div className="h-2 w-full rounded-full bg-[#050B25]/90 overflow-hidden">
          <div
            className="h-full rounded-full transition-transform duration-300 origin-left"
            style={{
              transform: `scaleX(${storagePct !== null ? storagePct / 100 : 0})`,
              background: 'linear-gradient(90deg, #168BFF, #7928FF)',
            }}
          />
        </div>
        {!storageSummary && browserStorageEstimate && (
          <div className="text-[10px] text-[#A8B5D8]/75">
            Sumber: kuota penyimpanan browser (StatFs tersedia di APK)
          </div>
        )}
      </div>

      {/* CPU (no fabricated usage %) */}
      <div className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-white/10">
        <span className="inline-flex items-center gap-2 text-[#A8B5D8]">
          <Cpu className="w-4 h-4 text-[#7928FF]" />
          <span>CPU</span>
        </span>
        <span className="font-mono text-[11px] text-white tabular-nums truncate">
          {cpuArchLabel}
          {cpuCoresLabel ? ` · ${cpuCoresLabel}` : ''}
        </span>
      </div>

      {/* PSP Core */}
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className="text-[#A8B5D8] pl-6">PSP Core</span>
        <span className={`font-semibold ${coreStateColor}`}>{coreStateLabel}</span>
      </div>
    </div>
  );
}
