import { X } from 'lucide-react';
import type { WindowInstance } from '../data/types';
import { getWindowLifecycleState } from '../utils/windowManager';
import { AppIcon } from './AppIcon';

interface WindowSwitcherOverlayProps {
  isOpen: boolean;
  windows: WindowInstance[];
  activeWindowId: string | null;
  hostVisible: boolean;
  onSelectWindow: (windowId: string) => void;
  onCloseWindow: (windowId: string) => void;
  onDismiss: () => void;
}

const SNAP_LABEL: Record<WindowInstance['snap'], string> = {
  none: 'Floating',
  left: 'Snap Kiri',
  right: 'Snap Kanan',
  maximized: 'Penuh',
};

export function WindowSwitcherOverlay({
  isOpen,
  windows,
  activeWindowId,
  hostVisible,
  onSelectWindow,
  onCloseWindow,
  onDismiss,
}: WindowSwitcherOverlayProps) {
  if (!isOpen || windows.length === 0) return null;

  const sorted = [...windows].sort((a, b) => b.zIndex - a.zIndex);

  return (
    <div
      role="dialog"
      aria-label="Pengalih Jendela NEXORA"
      className="fixed inset-0 z-[9700] flex items-center justify-center p-4 bg-slate-950/35 backdrop-blur-sm"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onDismiss();
      }}
    >
      <div className="w-[min(94vw,640px)] rounded-2xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-2xl border border-slate-200 dark:border-slate-700/80 shadow-2xl shadow-black/50 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 px-1">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              Jendela Aktif ({sorted.length})
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Alt+Tab untuk berpindah fokus · Alt+Panah untuk snap · Alt+W untuk tutup
            </p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            aria-label="Tutup pengalih jendela"
            className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[60vh] overflow-y-auto nexora-scrollbar">
          {sorted.map((win) => {
            const isFocused = win.id === activeWindowId && !win.isMinimized;
            const lc = getWindowLifecycleState(win, activeWindowId, hostVisible);
            const lcLabel =
              lc === 'resumed' ? 'Resumed' : lc === 'minimized' ? 'Minimized' : 'Paused';

            return (
              <div
                key={win.id}
                className={`group rounded-xl border p-3 flex items-center gap-3 transition-colors ${
                  isFocused
                    ? 'border-blue-500 bg-blue-50/70 dark:bg-blue-950/35'
                    : 'border-slate-200 dark:border-slate-700/80 bg-slate-50/80 dark:bg-slate-800/60 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    onSelectWindow(win.id);
                    onDismiss();
                  }}
                  className="flex items-center gap-3 min-w-0 flex-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
                >
                  <AppIcon appId={win.appId} size="md" />
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {win.title}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums truncate">
                      {SNAP_LABEL[win.snap]} · z{win.zIndex} · {lcLabel}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onCloseWindow(win.id)}
                  aria-label={`Tutup ${win.title}`}
                  className="h-7 w-7 rounded-md flex items-center justify-center text-slate-400 hover:text-white hover:bg-red-600 transition-colors shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
