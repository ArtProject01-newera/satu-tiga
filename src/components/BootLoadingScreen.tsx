import { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, ChevronUp, RotateCcw, Terminal } from 'lucide-react';
import {
  resolveBootParticleBudget,
  type BootErrorState,
  type BootLogEntry,
  type BootStepState,
} from '../utils/bootSequence';

export interface BootLoadingScreenProps {
  progressPercent: number;
  activeLabel: string;
  phase: 'booting' | 'error' | 'exiting';
  error: BootErrorState | null;
  steps: BootStepState[];
  logs: BootLogEntry[];
  isPaused: boolean;
  powerSaver?: boolean;
  onRetry: () => void;
}

interface ParticleSpec {
  id: number;
  leftPct: number;
  topPct: number;
  sizePx: number;
  color: string;
  durationSec: number;
  delaySec: number;
}

const PARTICLE_SEEDS: ReadonlyArray<Omit<ParticleSpec, 'id'>> = [
  { leftPct: 14, topPct: 18, sizePx: 3, color: '#38bdf8', durationSec: 4.8, delaySec: 0.2 },
  { leftPct: 24, topPct: 11, sizePx: 2, color: '#7dd3fc', durationSec: 6.1, delaySec: 1.4 },
  { leftPct: 31, topPct: 28, sizePx: 3.5, color: '#60a5fa', durationSec: 5.4, delaySec: 0.7 },
  { leftPct: 19, topPct: 68, sizePx: 3, color: '#22d3ee', durationSec: 5.9, delaySec: 2.1 },
  { leftPct: 8, topPct: 40, sizePx: 2, color: '#38bdf8', durationSec: 6.8, delaySec: 0.4 },
  { leftPct: 40, topPct: 14, sizePx: 2.5, color: '#818cf8', durationSec: 5.2, delaySec: 1.8 },
  { leftPct: 54, topPct: 9, sizePx: 2, color: '#60a5fa', durationSec: 6.3, delaySec: 0.9 },
  { leftPct: 65, topPct: 19, sizePx: 3, color: '#a78bfa', durationSec: 5.0, delaySec: 1.1 },
  { leftPct: 76, topPct: 13, sizePx: 2.5, color: '#c084fc', durationSec: 6.5, delaySec: 2.4 },
  { leftPct: 88, topPct: 24, sizePx: 2, color: '#818cf8', durationSec: 5.6, delaySec: 0.5 },
  { leftPct: 83, topPct: 67, sizePx: 3, color: '#c084fc', durationSec: 4.9, delaySec: 1.7 },
  { leftPct: 70, topPct: 74, sizePx: 2, color: '#a855f7', durationSec: 6.2, delaySec: 0.3 },
  { leftPct: 34, topPct: 77, sizePx: 2.5, color: '#38bdf8', durationSec: 5.7, delaySec: 2.0 },
  { leftPct: 46, topPct: 81, sizePx: 2, color: '#818cf8', durationSec: 6.6, delaySec: 1.2 },
  { leftPct: 12, topPct: 55, sizePx: 2, color: '#06b6d4', durationSec: 5.3, delaySec: 1.6 },
  { leftPct: 92, topPct: 46, sizePx: 2.5, color: '#d946ef', durationSec: 6.0, delaySec: 0.8 },
  { leftPct: 60, topPct: 31, sizePx: 2, color: '#7dd3fc', durationSec: 5.8, delaySec: 2.5 },
  { leftPct: 27, topPct: 44, sizePx: 2, color: '#38bdf8', durationSec: 6.4, delaySec: 0.6 },
  { leftPct: 73, topPct: 42, sizePx: 2.5, color: '#a855f7', durationSec: 5.1, delaySec: 1.9 },
  { leftPct: 49, topPct: 22, sizePx: 2, color: '#93c5fd', durationSec: 6.7, delaySec: 1.3 },
  { leftPct: 16, topPct: 84, sizePx: 2.5, color: '#22d3ee', durationSec: 5.5, delaySec: 0.1 },
  { leftPct: 86, topPct: 82, sizePx: 2.5, color: '#c084fc', durationSec: 5.9, delaySec: 2.2 },
];

export function BootLoadingScreen({
  progressPercent,
  activeLabel,
  phase,
  error,
  steps,
  logs,
  isPaused,
  powerSaver = false,
  onRetry,
}: BootLoadingScreenProps) {
  const [logsExpanded, setLogsExpanded] = useState(false);

  const clampedPct = Math.max(0, Math.min(100, Math.round(progressPercent)));
  const isComplete = phase === 'exiting' || (phase === 'booting' && clampedPct >= 100);

  const particles = useMemo<ParticleSpec[]>(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const nav =
      typeof navigator !== 'undefined'
        ? (navigator as Navigator & { deviceMemory?: number })
        : undefined;
    const budget = resolveBootParticleBudget({
      powerSaver,
      deviceMemoryGb: nav?.deviceMemory ?? null,
      hardwareConcurrency: nav?.hardwareConcurrency ?? null,
      prefersReducedMotion,
    });
    return PARTICLE_SEEDS.slice(0, budget).map((p, idx) => ({ ...p, id: idx }));
  }, [powerSaver]);

  return (
    <div
      role={phase === 'error' ? 'alertdialog' : 'status'}
      aria-live="polite"
      aria-label="NEXORA Windows Environment Startup"
      aria-modal={phase === 'error' ? true : undefined}
      className={[
        'fixed inset-0 z-[10000] min-h-[100dvh] w-full overflow-hidden select-none text-white',
        'nexora-boot-root',
        phase === 'exiting' ? 'nexora-boot-exit' : '',
        isPaused ? 'nexora-boot-paused' : '',
        powerSaver ? 'nexora-boot-power-saver' : '',
      ]
        .filter(Boolean)
        .join(' ')}
    >
      {/* Abstract Left & Right Silk Waves + Subtle Windows 4-Pane Hologram */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        <defs>
          <linearGradient id="nx-wave-cyan-fill" x1="0%" y1="30%" x2="100%" y2="80%">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.46" />
            <stop offset="45%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#1e3a8a" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-wave-cyan-stroke" x1="0%" y1="50%" x2="100%" y2="50%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#60a5fa" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#3b82f6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-wave-cyan-soft" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.26" />
            <stop offset="65%" stopColor="#1d4ed8" stopOpacity="0.06" />
            <stop offset="100%" stopColor="#1d4ed8" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-wave-purple-fill" x1="100%" y1="25%" x2="0%" y2="75%">
            <stop offset="0%" stopColor="#c084fc" stopOpacity="0.44" />
            <stop offset="42%" stopColor="#7c3aed" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#312e81" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-wave-purple-stroke" x1="100%" y1="50%" x2="0%" y2="50%">
            <stop offset="0%" stopColor="#e879f9" stopOpacity="0.9" />
            <stop offset="48%" stopColor="#a855f7" stopOpacity="0.52" />
            <stop offset="100%" stopColor="#6366f1" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-wave-magenta-soft" x1="100%" y1="10%" x2="10%" y2="90%">
            <stop offset="0%" stopColor="#d946ef" stopOpacity="0.24" />
            <stop offset="55%" stopColor="#6d28d9" stopOpacity="0.08" />
            <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="nx-win-pane" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#60a5fa" stopOpacity="0.34" />
            <stop offset="55%" stopColor="#2563eb" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#4f46e5" stopOpacity="0.16" />
          </linearGradient>
          <linearGradient id="nx-horizon-line" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#22d3ee" stopOpacity="0.15" />
            <stop offset="18%" stopColor="#38bdf8" stopOpacity="0.95" />
            <stop offset="50%" stopColor="#6366f1" stopOpacity="0.72" />
            <stop offset="82%" stopColor="#c084fc" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#e879f9" stopOpacity="0.25" />
          </linearGradient>
          <linearGradient id="nx-horizon-beam" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#020512" stopOpacity="0" />
          </linearGradient>
          <filter id="nx-soft-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="8" />
          </filter>
        </defs>

        {/* Left cyan/electric-blue silk waves */}
        <g className="nexora-boot-wave-l">
          <path
            d="M -40 120 C 120 140 240 280 390 360 C 500 420 620 440 760 410 C 590 480 430 485 260 430 C 120 385 20 315 -40 290 Z"
            fill="url(#nx-wave-cyan-soft)"
          />
          <path
            d="M -60 220 C 130 220 260 340 420 425 C 530 485 660 515 800 500 C 600 560 420 535 235 470 C 90 420 10 420 -60 445 Z"
            fill="url(#nx-wave-cyan-fill)"
          />
          <path
            d="M -50 18 C 110 155 240 310 385 420 C 500 505 645 560 805 560"
            fill="none"
            stroke="url(#nx-wave-cyan-stroke)"
            strokeWidth="2.2"
          />
          <path
            d="M -60 198 C 135 210 270 338 415 430 C 535 505 660 535 795 520"
            fill="none"
            stroke="url(#nx-wave-cyan-stroke)"
            strokeWidth="2.6"
            filter="url(#nx-soft-blur)"
            opacity="0.7"
          />
          <path
            d="M -50 565 C 120 455 270 430 430 470 C 540 498 630 530 760 545"
            fill="none"
            stroke="url(#nx-wave-cyan-stroke)"
            strokeWidth="1.6"
            opacity="0.75"
          />
          <path
            d="M -40 705 C 130 620 270 570 430 575 C 560 578 680 615 780 655"
            fill="none"
            stroke="url(#nx-wave-cyan-stroke)"
            strokeWidth="1.2"
            opacity="0.52"
          />
        </g>

        {/* Faint Windows 11 4-pane hologram on upper-right */}
        <g opacity="0.78">
          <polygon points="1088,288 1192,262 1192,364 1088,370" fill="url(#nx-win-pane)" />
          <polygon points="1205,259 1338,225 1338,358 1205,364" fill="url(#nx-win-pane)" />
          <polygon points="1088,382 1192,377 1192,478 1088,464" fill="url(#nx-win-pane)" />
          <polygon points="1205,376 1338,371 1338,505 1205,481" fill="url(#nx-win-pane)" />
        </g>

        {/* Right blue/violet/magenta silk waves */}
        <g className="nexora-boot-wave-r">
          <path
            d="M 1490 95 C 1310 180 1180 300 1015 380 C 895 438 770 462 650 450 C 835 510 1005 495 1175 430 C 1310 378 1405 305 1490 270 Z"
            fill="url(#nx-wave-magenta-soft)"
          />
          <path
            d="M 1490 300 C 1310 325 1175 430 1015 515 C 895 578 765 610 620 605 C 825 655 1020 625 1200 560 C 1335 512 1425 515 1490 540 Z"
            fill="url(#nx-wave-purple-fill)"
          />
          <path
            d="M 1490 12 C 1345 140 1215 268 1075 352 C 940 434 805 478 665 495"
            fill="none"
            stroke="url(#nx-wave-purple-stroke)"
            strokeWidth="2.1"
          />
          <path
            d="M 1490 315 C 1325 322 1180 422 1025 508 C 905 574 780 602 650 598"
            fill="none"
            stroke="url(#nx-wave-purple-stroke)"
            strokeWidth="3"
            filter="url(#nx-soft-blur)"
            opacity="0.72"
          />
          <path
            d="M 1490 432 C 1315 415 1190 485 1040 562 C 910 628 790 660 640 658"
            fill="none"
            stroke="url(#nx-wave-purple-stroke)"
            strokeWidth="1.9"
            opacity="0.82"
          />
          <path
            d="M 1490 602 C 1320 558 1175 568 1025 610 C 895 645 770 680 660 702"
            fill="none"
            stroke="url(#nx-wave-purple-stroke)"
            strokeWidth="1.25"
            opacity="0.54"
          />
        </g>

        {/* Bottom horizon perspective line & mirror reflection pool */}
        <g>
          <rect x="0" y="796" width="1440" height="104" fill="url(#nx-horizon-beam)" opacity="0.55" />
          <line x1="0" y1="796" x2="1440" y2="796" stroke="url(#nx-horizon-line)" strokeWidth="3.2" filter="url(#nx-soft-blur)" opacity="0.95" />
          <line x1="0" y1="796" x2="1440" y2="796" stroke="url(#nx-horizon-line)" strokeWidth="1.5" />
          <line x1="120" y1="848" x2="1320" y2="848" stroke="url(#nx-horizon-line)" strokeWidth="1" opacity="0.28" />
          <line x1="40" y1="882" x2="1400" y2="882" stroke="url(#nx-horizon-line)" strokeWidth="1.2" opacity="0.22" />
        </g>
      </svg>

      {/* Subtle floor reflection glow matching logo cyan->purple */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[14%] bg-[radial-gradient(28%_75%_at_50%_10%,rgba(59,130,246,0.34),rgba(139,92,246,0.18)_48%,transparent_80%)]"
      />

      {/* Ambient Floating Particles (budgeted for low-end devices) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {particles.map((p) => (
          <span
            key={p.id}
            style={{
              left: `${p.leftPct}%`,
              top: `${p.topPct}%`,
              width: `${p.sizePx}px`,
              height: `${p.sizePx}px`,
              backgroundColor: p.color,
              boxShadow: `0 0 ${p.sizePx * 4}px ${p.color}`,
              ['--p-dur' as string]: `${p.durationSec}s`,
              ['--p-delay' as string]: `${p.delaySec}s`,
            }}
            className="nexora-boot-particle absolute rounded-full"
          />
        ))}
      </div>

      {/* Main Centered Boot Composition */}
      <div className="relative z-10 flex min-h-[100dvh] w-full flex-col items-center justify-center px-6 py-10">
        <div className="nexora-boot-enter flex w-full max-w-[680px] flex-col items-center text-center">
          {/* Central NEXORA Logo Badge + Split Orbital Ring */}
          <div className="nexora-boot-float relative mb-6 flex h-[clamp(146px,22vw,208px)] w-[clamp(192px,29vw,278px)] items-center justify-center">
            {/* Ambient radial halo */}
            <div
              aria-hidden="true"
              className={[
                'nexora-boot-glow pointer-events-none absolute inset-[-22%] rounded-full',
                isComplete ? 'nexora-boot-complete-glow' : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                background:
                  'radial-gradient(circle at 42% 42%, rgba(34, 211, 238, 0.42) 0%, rgba(59, 130, 246, 0.28) 38%, rgba(168, 85, 247, 0.26) 62%, transparent 78%)',
                filter: 'blur(26px)',
              }}
            />

            {/* Back half of orbital ring (passes behind the N badge) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              className="nexora-boot-orbit pointer-events-none absolute inset-0 h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id="nx-orbit-back" x1="0%" y1="100%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#22d3ee" />
                  <stop offset="48%" stopColor="#60a5fa" />
                  <stop offset="100%" stopColor="#c084fc" />
                </linearGradient>
                <filter id="nx-orbit-glow" x="-25%" y="-25%" width="150%" height="150%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feMerge>
                    <feMergeNode in="blur" />
                    <feMergeNode in="SourceGraphic" />
                  </feMerge>
                </filter>
              </defs>
              <g transform="rotate(-24 160 110)">
                <path
                  d="M 22 110 A 138 42 0 0 1 298 110"
                  fill="none"
                  stroke="url(#nx-orbit-back)"
                  strokeWidth="4.2"
                  strokeLinecap="round"
                  filter="url(#nx-orbit-glow)"
                  opacity="0.92"
                />
              </g>
            </svg>

            {/* Translucent Neon Glass Rounded-Square NEXORA Badge */}
            <div
              className="relative z-10 flex h-[clamp(112px,16vw,152px)] w-[clamp(112px,16vw,152px)] items-center justify-center overflow-hidden rounded-[clamp(24px,3.6vw,34px)] border border-sky-200/50"
              style={{
                background:
                  'linear-gradient(135deg, rgba(6, 182, 212, 0.88) 0%, rgba(37, 99, 235, 0.82) 48%, rgba(168, 85, 247, 0.88) 100%)',
                boxShadow:
                  '0 0 38px rgba(56, 189, 248, 0.55), 0 0 64px rgba(168, 85, 247, 0.42), inset 0 1px 1px rgba(255, 255, 255, 0.68), inset 0 -8px 20px rgba(30, 27, 75, 0.35)',
              }}
            >
              {/* Inner glossy top rim */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-[2px] rounded-[clamp(22px,3.4vw,32px)] bg-gradient-to-b from-white/25 via-transparent to-black/15"
              />
              {/* Diagonal light sweep */}
              <div
                aria-hidden="true"
                className="nexora-boot-sweep pointer-events-none absolute -inset-y-8 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/45 to-transparent"
              />
              {/* NEXORA monogram "N" */}
              <svg
                viewBox="0 0 120 120"
                className="relative z-10 h-[62%] w-[62%] drop-shadow-[0_4px_14px_rgba(30,58,138,0.45)]"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="nx-n-fill" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#e0f2fe" />
                    <stop offset="50%" stopColor="#ffffff" />
                    <stop offset="100%" stopColor="#ddd6fe" />
                  </linearGradient>
                  <linearGradient id="nx-n-inner" x1="0%" y1="0%" x2="0%" y2="100%">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#7c3aed" stopOpacity="0.45" />
                  </linearGradient>
                </defs>
                <path
                  d="M22 96 L22 24 C22 18 28 15 33 18 L43 24 L78 72 L78 24 C78 19 82 16 87 16 L95 16 C99 16 102 19 102 24 L102 96 C102 102 96 105 91 102 L81 96 L46 48 L46 96 C46 101 42 104 37 104 L29 104 C25 104 22 101 22 96 Z"
                  fill="url(#nx-n-inner)"
                  stroke="url(#nx-n-fill)"
                  strokeWidth="6.5"
                  strokeLinejoin="round"
                />
              </svg>
            </div>

            {/* Front half of orbital ring (wraps cleanly across lower edge of badge) */}
            <svg
              aria-hidden="true"
              viewBox="0 0 320 220"
              className="nexora-boot-orbit pointer-events-none absolute inset-0 z-20 h-full w-full overflow-visible"
            >
              <defs>
                <linearGradient id="nx-orbit-front" x1="0%" y1="50%" x2="100%" y2="50%">
                  <stop offset="0%" stopColor="#67e8f9" />
                  <stop offset="46%" stopColor="#38bdf8" stopOpacity="0.92" />
                  <stop offset="100%" stopColor="#e879f9" />
                </linearGradient>
              </defs>
              <g transform="rotate(-24 160 110)">
                <path
                  d="M 298 110 A 138 42 0 0 1 22 110"
                  fill="none"
                  stroke="url(#nx-orbit-front)"
                  strokeWidth="4.6"
                  strokeLinecap="round"
                  filter="url(#nx-orbit-glow)"
                />
              </g>
            </svg>
          </div>

          {/* Brand Wordmark */}
          <h1 className="m-0 flex items-center justify-center font-semibold tracking-[0.2em] text-[clamp(2rem,4.6vw,3.35rem)] leading-none">
            <span className="nexora-boot-wordmark">NEXOR</span>
            <span className="nexora-boot-wordmark-accent">A</span>
          </h1>

          {/* Subtitle with flanked hairline rules */}
          <div className="mt-3.5 flex w-full max-w-[390px] items-center justify-center gap-3.5">
            <span className="h-px flex-1 bg-gradient-to-r from-transparent via-sky-200/45 to-sky-100/70" />
            <span className="whitespace-nowrap text-[clamp(0.75rem,1.4vw,0.95rem)] font-medium tracking-[0.14em] text-slate-100/90">
              Windows Environment
            </span>
            <span className="h-px flex-1 bg-gradient-to-l from-transparent via-violet-200/45 to-violet-100/70" />
          </div>

          {/* Progress Capsule & Real Status (Booting / Exiting) */}
          {phase !== 'error' && (
            <div
              className={[
                'mt-9 flex w-full max-w-[540px] flex-col items-center transition-opacity duration-300',
                phase === 'exiting' ? 'opacity-0' : 'opacity-100',
              ].join(' ')}
            >
              <div className="flex w-full items-center gap-4">
                <div
                  role="progressbar"
                  aria-valuenow={clampedPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label="Startup progress"
                  className="relative h-[16px] flex-1 overflow-hidden rounded-full border border-sky-300/40 bg-[#050c24]/80 p-[2px] shadow-[0_0_24px_rgba(56,189,248,0.2),inset_0_1px_4px_rgba(0,0,0,0.65)]"
                >
                  <div
                    className="nexora-boot-progress-fill h-full w-full rounded-full"
                    style={{ transform: `scaleX(${clampedPct / 100})` }}
                  />
                </div>
                <span className="w-12 shrink-0 text-right text-[clamp(0.95rem,1.6vw,1.15rem)] font-medium tabular-nums text-white/95">
                  {clampedPct}%
                </span>
              </div>

              {/* Segmented Circular Spinner + Real Process Label */}
              <div className="mt-5 flex min-h-[28px] items-center justify-center gap-3 text-[clamp(0.82rem,1.3vw,0.95rem)] font-normal tracking-wide text-slate-200/90">
                <svg
                  aria-hidden="true"
                  viewBox="0 0 24 24"
                  className="nexora-boot-spinner h-5 w-5 shrink-0"
                >
                  <circle cx="12" cy="12" r="9" fill="none" stroke="rgba(148,163,184,0.22)" strokeWidth="2.6" />
                  <path
                    d="M12 3 A9 9 0 0 1 20.5 9.2"
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                  <path
                    d="M12 21 A9 9 0 0 1 3.5 14.8"
                    fill="none"
                    stroke="#a855f7"
                    strokeWidth="2.8"
                    strokeLinecap="round"
                  />
                </svg>
                <span className="truncate">{activeLabel}</span>
              </div>
            </div>
          )}

          {/* Fail-Closed Error Panel (blocks Lock Screen until resolved) */}
          {phase === 'error' && error && (
            <div className="mt-7 w-full max-w-[540px] rounded-2xl border border-rose-400/40 bg-[#080d24]/88 p-5 text-left shadow-[0_18px_48px_rgba(0,0,0,0.6),0_0_28px_rgba(244,63,94,0.18)] backdrop-blur-md">
              <div className="flex items-start gap-3">
                <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-rose-400/35 bg-rose-500/15 text-rose-300">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-white">
                      Startup Interrupted · {error.stepTitle}
                    </h2>
                    <span className="text-xs font-medium tabular-nums text-rose-300">
                      {clampedPct}% · {error.code}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-200">{error.message}</p>
                  <p className="mt-1.5 text-[11px] leading-relaxed text-sky-200/85">
                    {error.suggestion}
                  </p>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onRetry}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-cyan-500 via-blue-600 to-violet-600 px-4 py-2 text-xs font-semibold text-white shadow-[0_0_18px_rgba(59,130,246,0.4)] transition hover:brightness-110 active:scale-[0.98]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Retry
                </button>
                <button
                  type="button"
                  onClick={() => setLogsExpanded((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-500/40 bg-slate-900/70 px-3.5 py-2 text-xs font-medium text-slate-200 transition hover:border-sky-400/50 hover:text-white"
                >
                  <Terminal className="h-3.5 w-3.5" />
                  View Logs
                  {logsExpanded ? (
                    <ChevronUp className="h-3.5 w-3.5" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5" />
                  )}
                </button>
              </div>

              {logsExpanded && (
                <div className="mt-3.5 max-h-44 overflow-y-auto rounded-xl border border-slate-700/60 bg-slate-950/90 p-3 font-mono text-[11px]">
                  <div className="mb-2 grid grid-cols-1 gap-1 border-b border-slate-800 pb-2 text-slate-300">
                    {steps.map((s) => (
                      <div key={s.id} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          {s.order}. {s.title}
                        </span>
                        <span
                          className={
                            s.status === 'failed'
                              ? 'text-rose-400'
                              : s.status === 'warning'
                                ? 'text-amber-300'
                                : s.status === 'completed'
                                  ? 'text-emerald-400'
                                  : 'text-slate-500'
                          }
                        >
                          {s.status.toUpperCase()}
                          {s.durationMs !== null ? ` (${s.durationMs}ms)` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                  {logs.length === 0 ? (
                    <div className="text-slate-500">No startup logs recorded yet.</div>
                  ) : (
                    <div className="space-y-1">
                      {logs.map((entry) => (
                        <div key={entry.id} className="flex gap-2 leading-snug">
                          <span className="shrink-0 tabular-nums text-slate-500">
                            {entry.timestamp}
                          </span>
                          <span
                            className={
                              entry.level === 'ERROR'
                                ? 'shrink-0 text-rose-400'
                                : entry.level === 'WARN'
                                  ? 'shrink-0 text-amber-300'
                                  : 'shrink-0 text-sky-400'
                            }
                          >
                            [{entry.level}]
                          </span>
                          <span className="break-words text-slate-200">{entry.message}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
