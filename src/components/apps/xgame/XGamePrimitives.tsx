import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Gauge,
  LogOut,
  Moon,
  Move,
  Square,
  Sun,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import {
  formatTempC,
  getDeterministicCoverGradient,
  type GameBoosterTelemetry,
} from '../../../utils/gameBoosterEngine';

export function XGameLogo({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 select-none shrink-0">
      <div className="relative w-8 h-8 rounded-xl bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 flex items-center justify-center shadow-[0_0_20px_rgba(139,92,246,0.55)]">
        <svg viewBox="0 0 28 28" className="w-4.5 h-4.5 text-white" fill="none" aria-hidden="true">
          <path
            d="M6.5 7.5L14 14m0 0l7.5 6.5M14 14l7.5-6.5M14 14l-7.5 6.5"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="14" cy="14" r="2.2" fill="#E0F2FE" />
        </svg>
      </div>
      {!compact && (
        <div className="leading-tight min-w-0">
          <div className="text-[13.5px] font-black tracking-wide text-white whitespace-nowrap">
            NEXORA{' '}
            <span className="bg-gradient-to-r from-purple-400 via-fuchsia-400 to-sky-400 bg-clip-text text-transparent">
              X-GAME
            </span>
          </div>
          <div className="text-[10px] font-medium text-slate-400 whitespace-nowrap">
            Gaming Booster &amp; Assistant
          </div>
        </div>
      )}
    </div>
  );
}

export function XGameSparkline({
  values,
  color = '#a855f7',
  variant = 'line',
}: {
  values: Array<number | null>;
  color?: string;
  variant?: 'line' | 'bars';
}) {
  const clean = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  if (clean.length < 2) {
    return (
      <div className="h-5 flex items-end gap-0.5 opacity-40" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, i) => (
          <span
            key={i}
            className="w-1 rounded-full"
            style={{ height: '25%', backgroundColor: color }}
          />
        ))}
      </div>
    );
  }
  const min = Math.min(...clean);
  const max = Math.max(...clean);
  const span = Math.max(1, max - min);

  if (variant === 'bars') {
    const bars = clean.slice(-8);
    return (
      <div className="h-5 flex items-end gap-[2px]" aria-hidden="true">
        {bars.map((val, idx) => {
          const pct = Math.max(20, Math.round(((val - min) / span) * 100));
          return (
            <span
              key={idx}
              className="w-[3px] rounded-t-sm transition-all duration-300"
              style={{ height: `${pct}%`, backgroundColor: color }}
            />
          );
        })}
      </div>
    );
  }

  const pts = clean
    .slice(-14)
    .map((v, i, arr) => {
      const x = (i / Math.max(1, arr.length - 1)) * 48;
      const y = 16 - ((v - min) / span) * 13;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg viewBox="0 0 48 18" className="w-12 h-4.5 overflow-visible" aria-hidden="true">
      <polyline
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts}
      />
    </svg>
  );
}

export function ArcGauge({
  label,
  valueText,
  percent,
  colorFrom,
  colorTo,
  subLabel,
  sparkValues,
  sparkVariant = 'line',
}: {
  label: string;
  valueText: string;
  percent: number | null;
  colorFrom: string;
  colorTo: string;
  subLabel?: string;
  sparkValues?: Array<number | null>;
  sparkVariant?: 'line' | 'bars';
}) {
  const gradId = `xgame-arc-${label.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const radius = 38;
  const startAngle = 150;
  const sweepAngle = 240;
  const circumference = 2 * Math.PI * radius;
  const arcLen = (sweepAngle / 360) * circumference;
  const clamped = percent === null ? 0 : Math.max(0, Math.min(100, percent));
  const filledLen = (clamped / 100) * arcLen;

  return (
    <div className="flex flex-col items-center justify-center rounded-xl bg-[#07091b]/75 border border-purple-500/20 px-2 py-2.5 min-w-0">
      <div className="relative w-24 h-20 flex items-center justify-center">
        <svg viewBox="0 0 100 84" className="w-full h-full overflow-visible" aria-hidden="true">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor={colorFrom} />
              <stop offset="100%" stopColor={colorTo} />
            </linearGradient>
          </defs>
          <g transform={`rotate(${startAngle} 50 50)`}>
            <circle
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke="rgba(148, 163, 184, 0.16)"
              strokeWidth="7"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} ${circumference}`}
            />
            {percent !== null && (
              <circle
                cx="50"
                cy="50"
                r={radius}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth="7"
                strokeLinecap="round"
                strokeDasharray={`${filledLen} ${circumference}`}
                className="transition-all duration-500"
              />
            )}
          </g>
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-2">
          <span
            className={`font-extrabold tabular-nums leading-none ${
              valueText.length > 5 ? 'text-[13px]' : 'text-[16px]'
            } text-white`}
          >
            {valueText}
          </span>
          <span className="mt-1 text-[10px] font-semibold text-slate-400">{label}</span>
        </div>
      </div>
      <div className="mt-0.5 w-full flex items-center justify-between gap-1 px-1">
        <span className="text-[9.5px] text-slate-400 truncate">{subLabel ?? 'Live'}</span>
        {sparkValues && (
          <XGameSparkline values={sparkValues} color={colorTo} variant={sparkVariant} />
        )}
      </div>
    </div>
  );
}

export function NeonToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5.5 w-10 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${
        checked
          ? 'border-purple-400/80 bg-gradient-to-r from-purple-600 to-sky-500'
          : 'border-slate-700 bg-slate-900'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5' : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export function GameCoverArt({
  name,
  iconDataUrl,
  coverGradient,
  sourceType,
  className = 'h-24 w-full',
  square = false,
}: {
  name: string;
  iconDataUrl?: string | null;
  coverGradient?: string;
  sourceType?: 'android' | 'windows_runtime' | 'custom';
  className?: string;
  square?: boolean;
}) {
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'XG';

  const bg = coverGradient || getDeterministicCoverGradient(name);

  return (
    <div
      className={`relative overflow-hidden flex items-center justify-center ${
        square ? 'rounded-xl' : 'rounded-lg'
      } ${className}`}
      style={{ background: bg }}
    >
      <div
        className="absolute inset-0 opacity-25"
        style={{
          backgroundImage:
            'radial-gradient(circle at 20% 20%, rgba(255,255,255,0.45), transparent 45%), linear-gradient(125deg, rgba(168,85,247,0.22), rgba(56,189,248,0.22))',
        }}
        aria-hidden="true"
      />
      {iconDataUrl ? (
        <img
          src={iconDataUrl}
          alt={name}
          className={`relative z-10 object-cover rounded-xl shadow-lg ring-1 ring-white/25 ${
            square ? 'w-9 h-9' : 'w-12 h-12'
          }`}
          loading="lazy"
        />
      ) : (
        <span
          className={`relative z-10 font-black tracking-wider text-white drop-shadow-[0_4px_12px_rgba(0,0,0,0.45)] ${
            square ? 'text-sm' : 'text-xl'
          }`}
        >
          {initials}
        </span>
      )}
      {!square && sourceType && (
        <span className="absolute top-1.5 left-1.5 z-10 rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider bg-black/55 text-sky-200 border border-white/15">
          {sourceType === 'android'
            ? 'Android'
            : sourceType === 'windows_runtime'
              ? 'Windows'
              : 'Custom'}
        </span>
      )}
    </div>
  );
}

export function XGameFloatingHud({
  visible,
  onClose,
  telemetry,
  activeGameName,
  brightnessPct,
  onChangeBrightness,
  volumePct,
  onChangeVolume,
  isRecording,
  onScreenshot,
  onToggleRecord,
  onOpenDnd,
  onExitGame,
}: {
  visible: boolean;
  onClose: () => void;
  telemetry: GameBoosterTelemetry;
  activeGameName: string | null;
  brightnessPct: number;
  onChangeBrightness: (pct: number) => void;
  volumePct: number;
  onChangeVolume: (pct: number) => void;
  isRecording: boolean;
  onScreenshot: () => void;
  onToggleRecord: () => void;
  onOpenDnd: () => void;
  onExitGame: () => void;
}) {
  const [pos, setPos] = useState({ x: 18, y: 18 });
  const dragRef = useRef<{ dx: number; dy: number } | null>(null);

  useEffect(() => {
    if (!visible) return;
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current) return;
      setPos({
        x: Math.max(8, e.clientX - dragRef.current.dx),
        y: Math.max(8, e.clientY - dragRef.current.dy),
      });
    };
    const onUp = () => {
      dragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      style={{ left: `${pos.x}px`, top: `${pos.y}px` }}
      className="absolute z-40 w-64 rounded-2xl border border-purple-400/55 bg-[#070818]/95 p-3 shadow-[0_18px_42px_rgba(0,0,0,0.75),0_0_24px_rgba(139,92,246,0.3)] text-slate-100 select-none"
    >
      <div
        onPointerDown={(e) => {
          dragRef.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
        }}
        className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-purple-500/25 cursor-move touch-none"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <Move className="w-3.5 h-3.5 text-purple-300 shrink-0" />
          <span className="text-[11px] font-bold tracking-wider text-purple-200 truncate">
            {activeGameName ? `X-GAME · ${activeGameName}` : 'X-GAME OVERLAY'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup Gaming Overlay"
          className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Live metrics */}
      <div className="grid grid-cols-3 gap-1.5 text-center mb-2.5">
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">FPS Game</div>
          <div className="text-[11px] font-bold text-sky-300">
            {telemetry.gameFps !== null ? `${telemetry.gameFps}` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">UI FPS</div>
          <div className="text-[11px] font-bold text-emerald-300 tabular-nums">
            {telemetry.uiFps !== null ? `${telemetry.uiFps}` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">CPU</div>
          <div className="text-[11px] font-bold text-purple-200 tabular-nums">
            {telemetry.cpuUsagePercent !== null ? `${telemetry.cpuUsagePercent}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">RAM</div>
          <div className="text-[11px] font-bold text-purple-300 tabular-nums">
            {telemetry.ramUsagePercent !== null ? `${telemetry.ramUsagePercent}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">Baterai</div>
          <div className="text-[11px] font-bold text-sky-300 tabular-nums">
            {telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : 'N/A'}
          </div>
        </div>
        <div className="rounded-lg bg-slate-900/80 border border-purple-500/20 px-1.5 py-1">
          <div className="text-[9px] text-slate-400">Suhu</div>
          <div className="text-[11px] font-bold text-amber-300 tabular-nums">
            {formatTempC(telemetry.batteryTempC)}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="space-y-2 mb-2.5">
        <label className="flex items-center gap-2 text-[10px] text-slate-300">
          <Sun className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <input
            type="range"
            min={20}
            max={100}
            value={brightnessPct}
            onChange={(e) => onChangeBrightness(Number(e.target.value))}
            className="flex-1 accent-purple-500 h-1.5"
            aria-label="Kecerahan jendela"
          />
          <span className="w-7 text-right tabular-nums">{brightnessPct}%</span>
        </label>
        <label className="flex items-center gap-2 text-[10px] text-slate-300">
          <Volume2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
          <input
            type="range"
            min={0}
            max={100}
            value={volumePct}
            onChange={(e) => onChangeVolume(Number(e.target.value))}
            className="flex-1 accent-sky-400 h-1.5"
            aria-label="Volume media"
          />
          <span className="w-7 text-right tabular-nums">{volumePct}%</span>
        </label>
      </div>

      {/* Quick actions */}
      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          onClick={onScreenshot}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-900/90 hover:bg-purple-900/50 border border-purple-500/25 py-1.5 text-[10.5px] font-semibold"
        >
          <Camera className="w-3.5 h-3.5 text-sky-300" />
          Screenshot
        </button>
        <button
          type="button"
          onClick={onToggleRecord}
          className={`flex items-center justify-center gap-1.5 rounded-lg border py-1.5 text-[10.5px] font-semibold ${
            isRecording
              ? 'bg-rose-600/30 border-rose-400 text-rose-100'
              : 'bg-slate-900/90 hover:bg-purple-900/50 border-purple-500/25'
          }`}
        >
          {isRecording ? <Square className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5 text-purple-300" />}
          {isRecording ? 'Stop Rekam' : 'Rekam Layar'}
        </button>
        <button
          type="button"
          onClick={onOpenDnd}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-slate-900/90 hover:bg-purple-900/50 border border-purple-500/25 py-1.5 text-[10.5px] font-semibold"
        >
          <Moon className="w-3.5 h-3.5 text-indigo-300" />
          DND
        </button>
        <button
          type="button"
          onClick={onExitGame}
          className="flex items-center justify-center gap-1.5 rounded-lg bg-purple-600/25 hover:bg-purple-600/45 border border-purple-400/45 py-1.5 text-[10.5px] font-semibold text-purple-100"
        >
          <LogOut className="w-3.5 h-3.5" />
          Keluar Game
        </button>
      </div>
      <div className="mt-2 flex items-center gap-1 text-[9.5px] text-slate-400">
        <Gauge className="w-3 h-3 shrink-0" />
        <span className="truncate">
          {telemetry.source === 'android_native' ? 'Android Native API' : 'Mode Pratinjau Web'}
        </span>
      </div>
    </div>
  );
}
