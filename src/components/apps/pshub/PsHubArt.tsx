import { Disc3 } from 'lucide-react';
import type { PspGameEntry } from '../../../utils/psHubEngine';

export function PsHubCoverTile({
  game,
  selected,
  onClick,
  size = 'md',
}: {
  game: PspGameEntry;
  selected?: boolean;
  onClick?: () => void;
  size?: 'sm' | 'md' | 'lg';
}) {
  const hue = game.accentHue || 222;
  const hue2 = (hue + 38) % 360;
  const dims =
    size === 'sm'
      ? 'w-28 h-28'
      : size === 'lg'
        ? 'w-44 h-44 sm:w-52 sm:h-52'
        : 'w-32 h-32 sm:w-36 sm:h-36';

  return (
    <button
      type="button"
      onClick={onClick}
      className={`group relative ${dims} shrink-0 overflow-hidden rounded-2xl text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300 ${
        selected
          ? 'ring-2 ring-sky-300 scale-[1.03] shadow-[0_0_26px_rgba(56,189,248,0.52)]'
          : 'ring-1 ring-white/15 hover:ring-sky-400/60 hover:scale-[1.02]'
      }`}
      aria-label={`Pilih ${game.title}`}
    >
      {game.coverDataUrl ? (
        <img
          src={game.coverDataUrl}
          alt={game.title}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="h-full w-full flex flex-col justify-between p-2.5"
          style={{
            background: `radial-gradient(circle at 75% 20%, hsla(${hue2}, 90%, 62%, 0.45), transparent 55%), linear-gradient(155deg, hsl(${hue}, 62%, 19%) 0%, hsl(228, 60%, 8%) 100%)`,
          }}
        >
          <div className="flex items-center justify-between">
            <span className="rounded bg-black/40 border border-white/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-sky-200">
              {game.format}
            </span>
            <Disc3 className="w-4 h-4 text-sky-300/70 group-hover:rotate-12 transition-transform" />
          </div>
          <div className="space-y-0.5">
            <div className="text-[11px] font-black leading-tight text-white line-clamp-2 drop-shadow">
              {game.title}
            </div>
            {game.gameId && (
              <div className="text-[9px] font-mono text-sky-200/80 truncate">{game.gameId}</div>
            )}
          </div>
        </div>
      )}

      {/* Subtle bottom platform bar matching horizontal console cards */}
      <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/40 to-transparent px-2 py-1.5 flex items-center justify-between">
        <span className="text-[9px] font-black tracking-widest text-white/95 uppercase">
          {game.platform}
        </span>
        {game.isDuplicate && (
          <span className="text-[8.5px] font-bold text-amber-300">DUP</span>
        )}
      </div>
    </button>
  );
}

export function PsHubHeroBackdrop({
  game,
}: {
  game: PspGameEntry | null;
}) {
  const hue = game?.accentHue ?? 220;
  const hue2 = (hue + 40) % 360;

  if (game?.coverDataUrl) {
    return (
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={game.coverDataUrl}
          alt=""
          className="h-full w-full object-cover opacity-35 scale-105 blur-[2px] transition-all duration-500"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(90deg, rgba(4,9,26,0.96) 0%, rgba(4,9,26,0.78) 46%, rgba(4,9,26,0.35) 100%), linear-gradient(180deg, rgba(4,9,26,0.45) 0%, rgba(4,9,26,0.94) 100%)',
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="pointer-events-none absolute inset-0 transition-all duration-500"
      style={{
        background: `radial-gradient(62% 72% at 78% 30%, hsla(${hue2}, 95%, 56%, 0.28), transparent 64%), radial-gradient(50% 60% at 22% 18%, hsla(${hue}, 92%, 52%, 0.26), transparent 62%), radial-gradient(45% 55% at 60% 90%, rgba(56,189,248,0.16), transparent 68%), linear-gradient(160deg, #04091d 0%, #071232 52%, #040818 100%)`,
      }}
    >
      {/* Clean geometric light arc (PS5-inspired atmosphere, original artwork) */}
      <div
        className="absolute -right-24 -top-24 h-96 w-96 rounded-full opacity-25 blur-3xl"
        style={{ background: `radial-gradient(circle, hsla(${hue}, 95%, 64%, 0.8), transparent 70%)` }}
      />
      <div
        className="absolute right-8 top-1/2 -translate-y-1/2 h-64 w-64 rounded-full border border-sky-400/15 opacity-60 hidden lg:block"
        style={{
          boxShadow: 'inset 0 0 60px rgba(56,189,248,0.08)',
        }}
      />
      <div
        className="absolute right-16 top-1/2 -translate-y-1/2 h-44 w-44 rounded-full border border-blue-400/20 opacity-70 hidden lg:block"
      />
    </div>
  );
}
