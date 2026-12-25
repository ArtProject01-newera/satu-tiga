import type { ReactNode } from 'react';
import { CheckCircle2, ChevronRight } from 'lucide-react';
import { NexoraLogo } from '../../NexoraLogo';

export function SettingsCard({
  title,
  icon,
  action,
  children,
  className = '',
}: {
  title?: string;
  icon?: ReactNode;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={`nexora-settings-card rounded-2xl p-4 sm:p-5 transition-colors ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-3 mb-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {icon && (
              <span className="w-7 h-7 rounded-lg bg-blue-500/15 dark:bg-blue-400/15 border border-blue-400/25 flex items-center justify-center text-blue-600 dark:text-sky-300 shrink-0">
                {icon}
              </span>
            )}
            {title && (
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                {title}
              </h3>
            )}
          </div>
          {action && <div className="shrink-0">{action}</div>}
        </div>
      )}
      {children}
    </section>
  );
}

export function SettingsToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
        checked
          ? 'nexora-accent-btn border-sky-300/50'
          : 'bg-slate-300/80 dark:bg-slate-800/90 border-slate-400/35 dark:border-blue-400/25'
      }`}
    >
      <span
        className={`pointer-events-none inline-block h-4.5 w-4.5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
          checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export function SettingsRow({
  icon,
  title,
  description,
  right,
  onClick,
  thumbnail,
}: {
  icon?: ReactNode;
  thumbnail?: ReactNode;
  title: string;
  description?: string;
  right?: ReactNode;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="flex items-center gap-3 min-w-0 flex-1">
        {thumbnail ? (
          <div className="shrink-0">{thumbnail}</div>
        ) : icon ? (
          <span className="w-8 h-8 rounded-xl bg-blue-500/10 dark:bg-blue-400/12 border border-blue-400/20 flex items-center justify-center text-blue-600 dark:text-sky-300 shrink-0">
            {icon}
          </span>
        ) : null}
        <div className="min-w-0">
          <div className="text-xs sm:text-[13px] font-medium text-slate-900 dark:text-slate-100 truncate">
            {title}
          </div>
          {description && (
            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
              {description}
            </div>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {right}
        {onClick && !right && (
          <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500" />
        )}
      </div>
    </>
  );

  if (onClick) {
    return (
      <button
        type="button"
        onClick={onClick}
        className="w-full py-2.5 px-2 -mx-2 rounded-xl flex items-center justify-between gap-3 text-left hover:bg-blue-500/8 dark:hover:bg-blue-400/10 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
      >
        {inner}
      </button>
    );
  }

  return (
    <div className="py-2.5 flex items-center justify-between gap-3">
      {inner}
    </div>
  );
}

export function SettingsSegmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-slate-200/75 dark:bg-[#070f2b]/85 border border-slate-300/60 dark:border-blue-400/20">
      {options.map((opt) => {
        const active = opt.id === value;
        return (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChange(opt.id)}
            className={`h-7 px-3 rounded-lg text-[11px] font-medium whitespace-nowrap transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 ${
              active
                ? 'nexora-accent-btn text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-white/60 dark:hover:bg-white/10'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}

export function HeroWaveBanner({
  version = 'v1.0.0',
  subtitle,
  statusLabel,
  onCheckUpdates,
}: {
  version?: string;
  subtitle: string;
  statusLabel: string;
  onCheckUpdates: () => void;
}) {
  return (
    <div className="nexora-settings-hero relative overflow-hidden rounded-2xl p-5 sm:p-6 min-h-[124px] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
      {/* Flowing electric blue & violet silk wave SVG */}
      <svg
        aria-hidden="true"
        viewBox="0 0 800 180"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-75"
      >
        <defs>
          <linearGradient id="nexoraHeroWave1" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stopColor="#0ea5e9" stopOpacity="0.1" />
            <stop offset="42%" stopColor="#38bdf8" stopOpacity="0.72" />
            <stop offset="78%" stopColor="#8b5cf6" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#c084fc" stopOpacity="0.2" />
          </linearGradient>
          <linearGradient id="nexoraHeroWave2" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.18" />
            <stop offset="50%" stopColor="#60a5fa" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#a855f7" stopOpacity="0.4" />
          </linearGradient>
        </defs>
        <path
          d="M160 180 C 290 120, 390 25, 560 58 C 660 76, 730 18, 820 12 L 820 180 Z"
          fill="url(#nexoraHeroWave2)"
        />
        <path
          d="M210 175 C 330 68, 460 128, 600 42 C 675 -4, 750 48, 820 10"
          fill="none"
          stroke="url(#nexoraHeroWave1)"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          d="M260 185 C 390 95, 505 148, 665 56 C 720 26, 770 65, 820 35"
          fill="none"
          stroke="url(#nexoraHeroWave1)"
          strokeWidth="5"
          strokeOpacity="0.8"
          strokeLinecap="round"
        />
        <path
          d="M320 18 C 430 85, 535 10, 690 110 C 745 145, 785 118, 820 98"
          fill="none"
          stroke="#c4b5fd"
          strokeWidth="2.5"
          strokeOpacity="0.45"
        />
      </svg>

      <div className="relative z-10 flex items-center gap-4 min-w-0">
        <div className="w-16 h-16 rounded-2xl bg-slate-950/35 border border-sky-300/30 flex items-center justify-center shrink-0 shadow-[0_0_24px_rgba(56,189,248,0.28)]">
          <NexoraLogo size="lg" className="w-11 h-11" />
        </div>
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight text-white leading-tight">
            NEXORA
          </h2>
          <div className="text-xs sm:text-sm font-mono tabular-nums text-sky-200 mt-0.5">
            {version}
          </div>
          <p className="text-xs text-blue-100/90 mt-1 truncate">{subtitle}</p>
        </div>
      </div>

      <button
        type="button"
        onClick={onCheckUpdates}
        className="relative z-10 self-start sm:self-end h-9 px-3.5 rounded-full bg-slate-950/55 hover:bg-slate-950/75 border border-emerald-400/45 text-white text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
      >
        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
        {statusLabel}
      </button>
    </div>
  );
}

export function DevicePhoneArt() {
  return (
    <div
      aria-hidden="true"
      className="relative w-20 h-36 sm:w-[86px] sm:h-[148px] rounded-[16px] p-[4px] bg-gradient-to-b from-slate-700 via-slate-900 to-slate-950 border border-blue-400/40 shadow-[0_12px_28px_rgba(2,6,23,0.6),0_0_22px_rgba(59,130,246,0.25)] shrink-0"
    >
      <div className="w-full h-full rounded-[12px] overflow-hidden relative bg-gradient-to-br from-[#081540] via-[#1d4ed8] to-[#5b21b6]">
        <div className="absolute top-1.5 left-1/2 -translate-x-1/2 w-5 h-1 rounded-full bg-slate-950/80" />
        <svg viewBox="0 0 80 140" className="w-full h-full">
          <defs>
            <linearGradient id="phoneGlow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.9" />
              <stop offset="50%" stopColor="#3b82f6" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#a855f7" stopOpacity="0.85" />
            </linearGradient>
          </defs>
          <path
            d="M-10 110 C 15 62, 55 88, 92 28"
            fill="none"
            stroke="url(#phoneGlow)"
            strokeWidth="18"
            strokeOpacity="0.75"
          />
          <path
            d="M-5 128 C 28 84, 58 106, 95 46"
            fill="none"
            stroke="#c4b5fd"
            strokeWidth="8"
            strokeOpacity="0.55"
          />
          <circle cx="58" cy="36" r="22" fill="#38bdf8" fillOpacity="0.24" />
        </svg>
      </div>
    </div>
  );
}

export function FluentIconBox({
  children,
  tone = 'blue',
  size = 'md',
}: {
  children: ReactNode;
  tone?: 'sky' | 'blue' | 'indigo' | 'teal' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'slate';
  size?: 'sm' | 'md' | 'lg';
}) {
  const toneClass: Record<string, string> = {
    sky: 'from-sky-400 to-blue-500 text-white shadow-sky-500/25',
    blue: 'from-blue-500 to-indigo-500 text-white shadow-blue-500/25',
    indigo: 'from-indigo-400 to-violet-500 text-white shadow-indigo-500/25',
    teal: 'from-teal-400 to-cyan-600 text-white shadow-teal-500/25',
    cyan: 'from-cyan-400 to-sky-600 text-white shadow-cyan-500/25',
    emerald: 'from-emerald-400 to-teal-600 text-white shadow-emerald-500/25',
    amber: 'from-amber-400 to-orange-500 text-white shadow-amber-500/25',
    violet: 'from-violet-400 to-purple-600 text-white shadow-violet-500/25',
    slate: 'from-slate-500 to-slate-700 text-white shadow-slate-500/25',
  };
  const sizeClass =
    size === 'sm' ? 'w-7 h-7 rounded-lg' : size === 'lg' ? 'w-10 h-10 rounded-xl' : 'w-9 h-9 rounded-xl';
  return (
    <span
      className={`${sizeClass} bg-gradient-to-br ${toneClass[tone]} shadow-sm flex items-center justify-center shrink-0`}
    >
      {children}
    </span>
  );
}

export function Win11SettingRowCard({
  icon,
  tone = 'blue',
  title,
  description,
  right,
  onClick,
}: {
  icon: ReactNode;
  tone?: 'sky' | 'blue' | 'indigo' | 'teal' | 'cyan' | 'emerald' | 'amber' | 'violet' | 'slate';
  title: string;
  description: string;
  right?: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="nexora-settings-row-card w-full rounded-xl px-4 py-3 flex items-center justify-between gap-3 text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400"
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <FluentIconBox tone={tone}>{icon}</FluentIconBox>
        <div className="min-w-0">
          <div className="text-[13px] font-semibold text-slate-900 dark:text-white leading-tight truncate">
            {title}
          </div>
          <div className="text-[11.5px] text-slate-600 dark:text-slate-300/85 leading-snug truncate mt-0.5">
            {description}
          </div>
        </div>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {right}
        <ChevronRight className="w-4 h-4 text-slate-500 dark:text-slate-300" />
      </div>
    </button>
  );
}

export function DeviceMonitorArt({
  wallpaperSrc,
  wallpaperAlt,
}: {
  wallpaperSrc: string;
  wallpaperAlt: string;
}) {
  return (
    <div aria-hidden="true" className="flex flex-col items-center shrink-0 select-none">
      <div className="w-[108px] h-[68px] sm:w-[126px] sm:h-[78px] rounded-lg p-[3px] bg-gradient-to-b from-slate-700 to-slate-900 shadow-lg shadow-slate-900/25 border border-white/40 dark:border-blue-300/25">
        <div className="w-full h-full rounded-[5px] overflow-hidden relative bg-gradient-to-br from-sky-400 via-blue-600 to-indigo-700">
          <img
            src={wallpaperSrc}
            alt={wallpaperAlt}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-1 left-1/2 -translate-x-1/2 h-1 w-8 rounded-full bg-white/75" />
        </div>
      </div>
      <div className="w-4 h-2.5 bg-gradient-to-b from-slate-400 to-slate-300 dark:from-slate-500 dark:to-slate-600" />
      <div className="w-12 h-1.5 rounded-full bg-gradient-to-r from-slate-300 via-slate-200 to-slate-300 dark:from-slate-600 dark:via-slate-500 dark:to-slate-600 shadow-sm" />
    </div>
  );
}

