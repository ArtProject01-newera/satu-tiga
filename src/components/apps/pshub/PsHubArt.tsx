import { useState } from 'react';
import { Disc3, Gamepad2 } from 'lucide-react';
import type { PspGameEntry } from '../../../utils/psHubEngine';

export function PsHubCoverTile({
  game,
  selected,
  onClick,
  size = 'md',
  aspect = 'square',
}: {
  game: PspGameEntry;
  selected?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
  aspect?: 'square' | 'landscape';
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const hue = game.accentHue || 226;
  const hue2 = (hue + 48) % 360;
  const dims =
    aspect === 'landscape'
      ? size === 'sm'
        ? 'w-36 h-24'
        : size === 'lg'
          ? 'w-60 h-36'
          : 'w-44 h-28 sm:w-48 sm:h-[118px]'
      : size === 'sm'
        ? 'w-28 h-28'
        : size === 'lg'
          ? 'w-44 h-44 sm:w-52 sm:h-52'
          : 'w-32 h-32 sm:w-36 sm:h-36';

  const showImg = Boolean(game.coverDataUrl) && !imgFailed;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative ${dims} shrink-0 overflow-hidden rounded-2xl text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] active:scale-[0.97] ${
        selected
          ? 'ring-2 ring-[#00D9FF] scale-[1.02] shadow-[0_0_24px_rgba(22,139,255,0.48),0_0_14px_rgba(121,40,255,0.32)]'
          : 'ring-1 ring-[#168BFF]/25 hover:ring-[#7928FF]/75 hover:scale-[1.02] hover:shadow-[0_10px_24px_rgba(22,139,255,0.22)]'
      }`}
      aria-label={`Pilih ${game.title}`}
    >
      {showImg ? (
        <img
          src={game.coverDataUrl!}
          alt={game.title}
          loading="lazy"
          decoding="async"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
        />
      ) : (
        <div
          className="h-full w-full flex flex-col justify-between p-2.5"
          style={{
            background: `radial-gradient(circle at 82% 18%, hsla(${hue2}, 92%, 62%, 0.42), transparent 56%), radial-gradient(circle at 18% 85%, rgba(22,139,255,0.34), transparent 58%), linear-gradient(155deg, hsl(${hue}, 64%, 20%) 0%, #0A1233 100%)`,
          }}
        >
          <div className="flex items-center justify-between gap-1">
            <span className="rounded-md bg-[#050B25]/65 border border-[#00D9FF]/30 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-[#00D9FF]">
              {game.format}
            </span>
            <Disc3 className="w-4 h-4 text-[#A8B5D8] group-hover:text-white group-hover:rotate-12 transition-all" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] font-bold leading-tight text-white line-clamp-2 drop-shadow">
              {game.title}
            </div>
            {game.gameId && (
              <div className="text-[9px] font-mono text-[#A8B5D8] truncate">{game.gameId}</div>
            )}
          </div>
        </div>
      )}

      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#050B25]/92 via-[#050B25]/45 to-transparent px-2.5 py-1.5 flex items-center justify-between">
        <span className="text-[9px] font-bold tracking-wider text-white/95">
          {game.platform}
        </span>
        {game.isDuplicate && (
          <span className="text-[8.5px] font-bold text-amber-300">DUP</span>
        )}
      </div>
    </button>
  );
}

const AMBIENT_PARTICLES = [
  { left: '8%', top: '20%', size: 3, dur: '6.5s', delay: '0s', color: '#00D9FF' },
  { left: '24%', top: '72%', size: 2.5, dur: '7.8s', delay: '1.1s', color: '#7928FF' },
  { left: '46%', top: '16%', size: 2, dur: '5.9s', delay: '0.5s', color: '#168BFF' },
  { left: '68%', top: '64%', size: 3, dur: '8.2s', delay: '1.7s', color: '#7928FF' },
  { left: '84%', top: '26%', size: 2.5, dur: '6.8s', delay: '0.8s', color: '#00D9FF' },
  { left: '92%', top: '78%', size: 2, dur: '7.2s', delay: '2.2s', color: '#168BFF' },
];

export function PsHubHeroBackdrop({ game }: { game: PspGameEntry | null }) {
  const [imgFailed, setImgFailed] = useState(false);
  const showCover = Boolean(game?.coverDataUrl) && !imgFailed;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden bg-[#050B25]">
      {showCover ? (
        <>
          <img
            src={game!.coverDataUrl!}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover opacity-22 scale-105 blur-[3px] transition-opacity duration-500"
          />
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(60% 55% at 78% 18%, rgba(121,40,255,0.28), transparent 64%), radial-gradient(50% 48% at 18% 16%, rgba(22,139,255,0.24), transparent 62%), linear-gradient(155deg, rgba(5,11,37,0.92) 0%, rgba(9,16,48,0.88) 55%, rgba(5,11,37,0.97) 100%)',
            }}
          />
        </>
      ) : (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(56% 52% at 76% 18%, rgba(121,40,255,0.28), transparent 64%), radial-gradient(48% 50% at 18% 12%, rgba(22,139,255,0.24), transparent 62%), radial-gradient(42% 40% at 54% 96%, rgba(0,217,255,0.14), transparent 66%), linear-gradient(160deg, #050B25 0%, #0A143A 52%, #060926 100%)',
          }}
        />
      )}

      {/* Subtle ambient light diagonal sweep matching Game Booster style */}
      <div
        className="absolute -right-28 -top-24 h-80 w-80 rounded-full opacity-25 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(121,40,255,0.72), transparent 68%)',
        }}
      />
      <div
        className="absolute -left-24 bottom-0 h-72 w-72 rounded-full opacity-20 blur-3xl"
        style={{
          background: 'radial-gradient(circle, rgba(22,139,255,0.65), transparent 68%)',
        }}
      />

      {/* Lightweight compositor-only floating particles */}
      {AMBIENT_PARTICLES.map((p, idx) => (
        <span
          key={idx}
          className="nexora-ps-particle absolute rounded-full"
          style={
            {
              left: p.left,
              top: p.top,
              width: p.size,
              height: p.size,
              backgroundColor: p.color,
              boxShadow: `0 0 8px ${p.color}`,
              '--ps-dur': p.dur,
              '--ps-delay': p.delay,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

export function PsHubEmptyHeroIllustration() {
  return (
    <div className="relative flex h-28 w-28 sm:h-32 sm:w-32 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-[#168BFF]/25 via-[#101A42]/90 to-[#7928FF]/30 border border-[#00D9FF]/30 shadow-[0_0_28px_rgba(22,139,255,0.22)]">
      <svg
        viewBox="0 0 120 120"
        className="w-20 h-20 sm:w-24 sm:h-24"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="nexoraPspShell" x1="0" y1="0" x2="120" y2="120" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#00D9FF" />
            <stop offset="50%" stopColor="#168BFF" />
            <stop offset="100%" stopColor="#7928FF" />
          </linearGradient>
        </defs>
        <rect x="10" y="34" width="100" height="52" rx="26" fill="#0B1538" stroke="url(#nexoraPspShell)" strokeWidth="3" />
        <rect x="33" y="42" width="54" height="36" rx="5" fill="#050B25" stroke="#168BFF" strokeOpacity="0.6" strokeWidth="2" />
        <circle cx="22" cy="54" r="3" fill="#A8B5D8" />
        <circle cx="22" cy="66" r="3" fill="#A8B5D8" />
        <circle cx="16" cy="60" r="3" fill="#A8B5D8" />
        <circle cx="28" cy="60" r="3" fill="#A8B5D8" />
        <circle cx="98" cy="54" r="2.8" fill="#00D9FF" />
        <circle cx="98" cy="66" r="2.8" fill="#7928FF" />
        <circle cx="92" cy="60" r="2.8" fill="#00E69A" />
        <circle cx="104" cy="60" r="2.8" fill="#168BFF" />
        <path d="M55 54L67 60L55 66V54Z" fill="#00D9FF" />
      </svg>
      <span className="sr-only">Ilustrasi konsol PSP</span>
      <Gamepad2 className="hidden" />
    </div>
  );
}
