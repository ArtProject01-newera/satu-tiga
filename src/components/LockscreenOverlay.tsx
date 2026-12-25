import { useEffect, useRef, useState } from 'react';
import { ChevronUp, Fingerprint, Lock } from 'lucide-react';
import { formatIndonesianFullDate } from '../utils/calendar';

interface LockscreenOverlayProps {
  isLocked: boolean;
  wallpaperSrc: string;
  wallpaperName: string;
  onUnlock: () => void;
}

export function LockscreenOverlay({
  isLocked,
  wallpaperSrc,
  wallpaperName,
  onUnlock,
}: LockscreenOverlayProps) {
  const [now, setNow] = useState(() => new Date());
  const [dragY, setDragY] = useState(0);
  const [bioNotice, setBioNotice] = useState<string | null>(null);
  const pointerStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!isLocked) return;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [isLocked]);

  if (!isLocked) return null;

  const timeStr = now.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartY.current = e.clientY;
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartY.current === null) return;
    const delta = e.clientY - pointerStartY.current;
    if (delta < 0) setDragY(Math.max(-220, delta));
  };

  const handlePointerUp = () => {
    if (dragY < -85) {
      setDragY(0);
      pointerStartY.current = null;
      onUnlock();
      return;
    }
    setDragY(0);
    pointerStartY.current = null;
  };

  const handleFingerprintClick = () => {
    setBioNotice(
      'Di Android 10+, tombol ini memanggil BiometricPrompt sistem resmi — tidak menggantikan lockscreen asli OS dan tidak menyimpan PIN.'
    );
    setTimeout(() => {
      setBioNotice(null);
      onUnlock();
    }, 900);
  };

  return (
    <div
      role="dialog"
      aria-label="NEXORA Lockscreen"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      style={{
        transform: `translateY(${dragY}px)`,
        opacity: Math.max(0.45, 1 + dragY / 320),
      }}
      className="fixed inset-0 z-[9990] flex flex-col items-center justify-between py-14 px-6 select-none overflow-hidden bg-[#04091b] text-white transition-transform duration-150 animate-nexora-fade"
    >
      {/* Blurred Dynamic Wallpaper */}
      <img
        src={wallpaperSrc}
        alt={`Wallpaper lockscreen ${wallpaperName}`}
        className="absolute inset-0 w-full h-full object-cover scale-105 blur-md opacity-60 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-[#050b24]/70 via-[#0a1338]/45 to-[#060a1f]/90 pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute -top-24 left-1/4 w-[420px] h-[420px] rounded-full bg-blue-500/20 blur-[110px] pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute -bottom-24 right-1/4 w-[380px] h-[380px] rounded-full bg-violet-500/25 blur-[110px] pointer-events-none"
      />

      {/* Top Date & Huge Clock matching reference Panel 04 */}
      <div className="relative z-10 text-center mt-8">
        <div className="text-sm font-medium tracking-wider text-blue-100/85">
          {formatIndonesianFullDate(now)}
        </div>
        <div className="text-[76px] sm:text-[108px] font-bold leading-none tracking-tight tabular-nums mt-2 drop-shadow-[0_8px_36px_rgba(56,189,248,0.35)]">
          {timeStr}
        </div>
        <p className="mt-3 text-sm sm:text-base italic text-blue-100/80">
          &ldquo;Dream Bigger, Do Better.&rdquo;
        </p>
      </div>

      {/* Bottom Unlock Controls */}
      <div className="relative z-10 flex flex-col items-center gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onUnlock}
            aria-label="Buka kunci layar"
            className="w-14 h-14 rounded-full nexora-glass border border-sky-300/45 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-lg shadow-blue-500/25"
          >
            <Lock className="w-6 h-6 text-sky-200" />
          </button>
          <button
            type="button"
            onClick={handleFingerprintClick}
            aria-label="Simulasi panggil BiometricPrompt sidik jari"
            title="BiometricPrompt Android"
            className="w-14 h-14 rounded-full bg-gradient-to-br from-blue-600/80 to-violet-600/80 border border-violet-300/50 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform shadow-lg shadow-violet-500/30"
          >
            <Fingerprint className="w-6 h-6 text-white" />
          </button>
        </div>

        <button
          type="button"
          onClick={onUnlock}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-100/90 hover:text-white tracking-wide transition-colors"
        >
          <ChevronUp className="w-4 h-4 animate-bounce" />
          Geser ke atas atau ketuk untuk membuka
        </button>

        {bioNotice && (
          <div className="max-w-sm text-center text-[11px] rounded-xl bg-slate-950/75 border border-sky-400/30 px-3.5 py-2 text-sky-100">
            {bioNotice}
          </div>
        )}

        <p className="text-[10px] text-blue-200/60 max-w-xs text-center">
          Overlay minimalis NEXORA tidak menggantikan keamanan lockscreen Android dan tidak pernah
          menyimpan PIN pengguna.
        </p>
      </div>
    </div>
  );
}
