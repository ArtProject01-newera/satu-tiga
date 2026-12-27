import { useRef, type ReactNode } from 'react';
import {
  Minus,
  PanelLeft,
  PanelRight,
  Square,
  Copy,
  X,
} from 'lucide-react';
import type { SnapZone, WindowInstance, WindowRect } from '../data/types';
import {
  detectSnapPreviewZone,
  type ResizeEdge,
  type ViewportSize,
  type WindowLifecycleState,
} from '../utils/windowManager';
import { AppIcon } from './AppIcon';

interface DesktopWindowProps {
  win: WindowInstance;
  isActive: boolean;
  lifecycleState: WindowLifecycleState;
  animationsEnabled: boolean;
  viewport: ViewportSize;
  displayScale?: number;
  minWidth: number;
  minHeight: number;
  onFocus: (id: string) => void;
  onMinimize: (id: string) => void;
  onRestore: (id: string) => void;
  onToggleMaximize: (id: string) => void;
  onSnap: (id: string, zone: SnapZone) => void;
  onSnapPreview: (zone: SnapZone | null) => void;
  onClose: (id: string) => void;
  onMove: (id: string, x: number, y: number) => void;
  onUnmaximizeDrag: (id: string, pointerX: number, pointerY: number) => WindowRect;
  onResizeEdge: (
    id: string,
    edge: ResizeEdge,
    originRect: WindowRect,
    dx: number,
    dy: number
  ) => void;
  children: ReactNode;
}

const RESIZE_HANDLES: Array<{
  edge: ResizeEdge;
  className: string;
  label: string;
}> = [
  { edge: 'n', label: 'atas', className: 'top-0 inset-x-3 h-1.5 cursor-ns-resize' },
  { edge: 's', label: 'bawah', className: 'bottom-0 inset-x-3 h-1.5 cursor-ns-resize' },
  { edge: 'w', label: 'kiri', className: 'left-0 inset-y-3 w-1.5 cursor-ew-resize' },
  { edge: 'e', label: 'kanan', className: 'right-0 inset-y-3 w-1.5 cursor-ew-resize' },
  { edge: 'nw', label: 'kiri atas', className: 'top-0 left-0 w-3.5 h-3.5 cursor-nwse-resize' },
  { edge: 'ne', label: 'kanan atas', className: 'top-0 right-0 w-3.5 h-3.5 cursor-nesw-resize' },
  { edge: 'sw', label: 'kiri bawah', className: 'bottom-0 left-0 w-3.5 h-3.5 cursor-nesw-resize' },
  { edge: 'se', label: 'kanan bawah', className: 'bottom-0 right-0 w-4 h-4 cursor-nwse-resize' },
];

export function DesktopWindow({
  win,
  isActive,
  lifecycleState,
  animationsEnabled,
  viewport,
  displayScale = 1,
  minWidth: _minWidth,
  minHeight: _minHeight,
  onFocus,
  onMinimize,
  onRestore,
  onToggleMaximize,
  onSnap,
  onSnapPreview,
  onClose,
  onMove,
  onUnmaximizeDrag,
  onResizeEdge,
  children,
}: DesktopWindowProps) {
  const dragState = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    wasSnapped: boolean;
    pendingSnap: SnapZone | null;
  } | null>(null);

  const resizeState = useRef<{
    pointerId: number;
    edge: ResizeEdge;
    startX: number;
    startY: number;
    originRect: WindowRect;
  } | null>(null);

  if (win.isMinimized) return null;

  const isMaximized = win.snap === 'maximized';
  const isSnapped = win.snap !== 'none';

  const safeScale = displayScale > 0 ? displayScale : 1;

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    if (e.button !== 0) return;
    onFocus(win.id);

    dragState.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: win.rect.x,
      originY: win.rect.y,
      wasSnapped: isSnapped,
      pendingSnap: null,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = (e.clientX - drag.startX) / safeScale;
    const dy = (e.clientY - drag.startY) / safeScale;
    const logicalX = e.clientX / safeScale;
    const logicalY = e.clientY / safeScale;

    if (drag.wasSnapped) {
      if (Math.hypot(dx, dy) < 6) return;
      const restored = onUnmaximizeDrag(win.id, logicalX, logicalY);
      drag.wasSnapped = false;
      drag.originX = restored.x;
      drag.originY = restored.y;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
    } else {
      onMove(win.id, drag.originX + dx, drag.originY + dy);
    }

    const preview = detectSnapPreviewZone(logicalX, logicalY, viewport);
    drag.pendingSnap = preview;
    onSnapPreview(preview);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragState.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragState.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const targetSnap = drag.pendingSnap;
    onSnapPreview(null);
    if (targetSnap) {
      onSnap(win.id, targetSnap);
    }
  };

  const handleResizePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    edge: ResizeEdge
  ) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    onFocus(win.id);
    resizeState.current = {
      pointerId: e.pointerId,
      edge,
      startX: e.clientX,
      startY: e.clientY,
      originRect: { ...win.rect },
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleResizePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const rs = resizeState.current;
    if (!rs || rs.pointerId !== e.pointerId) return;
    const dx = (e.clientX - rs.startX) / safeScale;
    const dy = (e.clientY - rs.startY) / safeScale;
    onResizeEdge(win.id, rs.edge, rs.originRect, dx, dy);
  };

  const handleResizePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (resizeState.current?.pointerId === e.pointerId) {
      resizeState.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  return (
    <section
      role="dialog"
      aria-label={win.title}
      data-testid={`window-${win.appId}`}
      data-lifecycle={lifecycleState}
      data-snap={win.snap}
      style={{
        left: `${win.rect.x}px`,
        top: `${win.rect.y}px`,
        width: `${win.rect.width}px`,
        height: `${win.rect.height}px`,
        zIndex: win.zIndex,
      }}
      onPointerDown={() => onFocus(win.id)}
      className={`fixed flex flex-col overflow-hidden text-slate-900 dark:text-slate-100 ${
        win.appId === 'gaming' || win.appId === 'keymapper' || win.appId === 'pshub'
          ? 'nexora-booster-frame bg-[#040818] text-slate-100'
          : win.appId === 'settings'
            ? 'nexora-settings-window'
            : 'nexora-glass'
      } ${
        isMaximized ? 'rounded-none border-x-0 border-t-0' : 'rounded-2xl'
      } ${
        isActive && lifecycleState === 'resumed'
          ? win.appId === 'gaming' || win.appId === 'keymapper' || win.appId === 'pshub'
            ? 'opacity-100'
            : win.appId === 'settings'
              ? 'shadow-[0_24px_60px_rgba(15,23,42,0.22)] ring-1 ring-white/60 dark:ring-sky-300/35'
              : 'nexora-neon-focus'
          : 'opacity-95 shadow-xl shadow-black/30'
      } ${animationsEnabled ? 'animate-nexora-window transition-shadow duration-150' : ''}`}
    >
      {/* Window Title Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        onPointerMove={handleHeaderPointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        onDoubleClick={() => {
          onToggleMaximize(win.id);
        }}
        className={`${win.appId === 'gaming' || win.appId === 'keymapper' || win.appId === 'pshub' ? 'h-9' : 'h-10'} shrink-0 flex items-center justify-between pl-3 pr-1.5 border-b select-none touch-none ${
          isMaximized ? 'rounded-t-none' : 'rounded-t-2xl'
        } ${
          win.appId === 'pshub'
            ? 'border-sky-400/25 bg-gradient-to-r from-[#050b20] via-[#071333] to-[#050d26] text-slate-100'
            : win.appId === 'gaming' || win.appId === 'keymapper'
              ? 'border-purple-500/25 bg-gradient-to-r from-[#0a081e] via-[#07091b] to-[#081229] text-slate-100'
              : win.appId === 'settings'
                ? 'border-white/40 dark:border-blue-300/15 bg-white/25 dark:bg-[#091532]/38'
                : isActive
                  ? 'border-blue-400/20 bg-slate-100/80 dark:bg-[#091230]/88'
                  : 'border-blue-400/20 bg-slate-200/65 dark:bg-[#060b20]/82 text-slate-600 dark:text-slate-400'
        } ${isMaximized ? 'cursor-default' : 'cursor-move'}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {win.appId === 'gaming' || win.appId === 'keymapper' || win.appId === 'pshub' ? (
            <>
              <span
                className={`w-5 h-5 rounded-md flex items-center justify-center shrink-0 ${
                  win.appId === 'pshub'
                    ? 'bg-gradient-to-br from-blue-600 to-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.65)]'
                    : 'bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 shadow-[0_0_12px_rgba(139,92,246,0.65)]'
                }`}
              >
                <svg viewBox="0 0 24 24" className="w-3 h-3 text-white" fill="currentColor" aria-hidden="true">
                  <path d="M4 4h4.5l7.5 10.5V4H20v16h-4.5L8 9.5V20H4V4z" />
                </svg>
              </span>
              <span className="text-[11px] font-bold tracking-[0.16em] text-white shrink-0">
                NEXORA{' '}
                <span
                  className={
                    win.appId === 'pshub'
                      ? 'text-sky-300'
                      : 'bg-gradient-to-r from-purple-400 to-sky-400 bg-clip-text text-transparent'
                  }
                >
                  {win.appId === 'pshub'
                    ? 'PLAYSTATION HUB'
                    : win.appId === 'keymapper'
                      ? 'KEYMAPPER'
                      : 'X-GAME'}
                </span>
              </span>
              <span className="h-3.5 w-px bg-sky-400/25 shrink-0" aria-hidden="true" />
              <span className="text-[10.5px] font-medium text-slate-400 truncate">
                {win.appId === 'pshub'
                  ? 'PSP Gaming Hub (PPSSPP)'
                  : win.appId === 'keymapper'
                    ? 'Interactive Keymapping Engine'
                    : 'Gaming Assistant'}
              </span>
            </>
          ) : (
            <>
              <AppIcon appId={win.appId} size="sm" />
              <h2 className="text-xs font-semibold truncate">{win.title}</h2>
            </>
          )}
        </div>

        <div className="flex items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={() => onSnap(win.id, 'left')}
            aria-label={`Snap ${win.title} to left half`}
            title="Snap kiri (Alt+←)"
            className={`hidden sm:flex w-8 h-8 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              win.snap === 'left'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PanelLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSnap(win.id, 'right')}
            aria-label={`Snap ${win.title} to right half`}
            title="Snap kanan (Alt+→)"
            className={`hidden sm:flex w-8 h-8 items-center justify-center rounded-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
              win.snap === 'right'
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <PanelRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onMinimize(win.id)}
            aria-label={`Minimize ${win.title}`}
            title="Minimize (Alt+M)"
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => (isSnapped && !isMaximized ? onRestore(win.id) : onToggleMaximize(win.id))}
            aria-label={`${isSnapped ? 'Restore' : 'Maximize'} ${win.title}`}
            title={isSnapped ? 'Restore (Alt+↓)' : 'Maximize (Alt+↑)'}
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 hover:text-slate-900 hover:bg-slate-200/80 dark:text-slate-300 dark:hover:text-slate-100 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            {isSnapped ? (
              <Copy className="w-3 h-3" />
            ) : (
              <Square className="w-3 h-3" />
            )}
          </button>
          <button
            type="button"
            onClick={() => onClose(win.id)}
            aria-label={`Close ${win.title}`}
            title="Close (Alt+W)"
            className="w-8 h-8 flex items-center justify-center rounded-md text-slate-600 hover:text-white hover:bg-red-600 dark:text-slate-300 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Window Content */}
      <div
        className={`flex-1 min-h-0 overflow-hidden ${
          win.appId === 'gaming' || win.appId === 'keymapper' || win.appId === 'pshub'
            ? 'bg-[#040818]'
            : 'bg-white dark:bg-[#060d24]'
        }`}
      >
        {children}
      </div>

      {/* 8-Edge & Corner Resize Handles (enabled on both desktop and touch Android screens) */}
      {!isMaximized && (
        <>
          {RESIZE_HANDLES.map((h) => (
            <button
              key={h.edge}
              type="button"
              tabIndex={-1}
              onPointerDown={(e) => handleResizePointerDown(e, h.edge)}
              onPointerMove={handleResizePointerMove}
              onPointerUp={handleResizePointerUp}
              onPointerCancel={handleResizePointerUp}
              aria-label={`Resize ${win.title} ${h.label}`}
              className={`block absolute touch-none focus-visible:outline-none ${h.className}`}
            >
              {h.edge === 'se' && (
                <span className="block w-2.5 h-2.5 border-r-2 border-b-2 border-sky-400/75 dark:border-sky-300/75 absolute bottom-1 right-1" />
              )}
            </button>
          ))}
        </>
      )}
    </section>
  );
}

