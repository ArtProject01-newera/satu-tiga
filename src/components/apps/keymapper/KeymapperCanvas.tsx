import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  Edit3,
  Hand,
  ImagePlus,
  Lock,
  Maximize2,
  Mouse,
  Move,
  Play,
  RotateCcw,
  Smartphone,
  Trash2,
  Unlock,
  Zap,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  clampCoordPercent,
  computeJoystickVector,
  formatKeyBadge,
  JOYSTICK_DEADZONE_DEFAULT,
  RAPID_TAP_DEFAULT_MS,
  type KeyBindingConflict,
  type KeymapNode,
  type KeymapOrientation,
} from '../../../utils/keymapperEngine';

interface KeymapperCanvasProps {
  nodes: KeymapNode[];
  selectedNodeId: string | null;
  pressedKeys: Set<string>;
  conflicts: KeyBindingConflict[];
  buttonSizeScale: number;
  globalOpacity: number;
  showOverlay: boolean;
  editMode: boolean;
  lockButtons: boolean;
  orientation: KeymapOrientation;
  movementSensitivity?: number;
  rapidPulseCounts?: Record<string, number>;
  uiFps: number | null;
  batteryPercent: number | null;
  ramText: string;
  backdropDataUrl: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (nodeId: string, xPercent: number, yPercent: number) => void;
  onUploadBackdrop: (dataUrl: string | null) => void;
  onToggleEditMode?: () => void;
  onToggleLock?: () => void;
  onToggleOrientation?: () => void;
  onDeleteSelected?: () => void;
  compact?: boolean;
}

const MIN_ZOOM = 0.6;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.2;
const DRAG_SLOP_PX = 4;

export function KeymapperCanvas({
  nodes,
  selectedNodeId,
  pressedKeys,
  conflicts,
  buttonSizeScale,
  globalOpacity,
  showOverlay,
  editMode,
  lockButtons,
  orientation,
  movementSensitivity = 1,
  rapidPulseCounts = {},
  uiFps,
  batteryPercent,
  ramText,
  backdropDataUrl,
  onSelectNode,
  onMoveNode,
  onUploadBackdrop,
  onToggleEditMode,
  onToggleLock,
  onToggleOrientation,
  onDeleteSelected,
  compact = false,
}: KeymapperCanvasProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [zoom, setZoom] = useState<number>(1);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [panMode, setPanMode] = useState<boolean>(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [isPanning, setIsPanning] = useState<boolean>(false);

  const nodeDragRef = useRef<{
    nodeId: string;
    pointerId: number;
    startX: number;
    startY: number;
    activated: boolean;
  } | null>(null);

  const panDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const conflictNodeIds = new Set<string>();
  for (const c of conflicts) {
    for (const n of c.nodes) conflictNodeIds.add(n.id);
  }

  const clampZoom = (val: number) => Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Number(val.toFixed(2))));

  const clampPan = useCallback((x: number, y: number, currentZoom: number) => {
    const vp = viewportRef.current;
    if (!vp) return { x, y };
    const limitX = Math.max(120, Math.round(vp.clientWidth * 0.65 * Math.max(1, currentZoom)));
    const limitY = Math.max(90, Math.round(vp.clientHeight * 0.65 * Math.max(1, currentZoom)));
    return {
      x: Math.max(-limitX, Math.min(limitX, Math.round(x))),
      y: Math.max(-limitY, Math.min(limitY, Math.round(y))),
    };
  }, []);

  const handleResetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      // 1) Mapping node drag (strictly isolated with slop threshold & transform-aware coordinates)
      if (nodeDragRef.current && stageRef.current && e.pointerId === nodeDragRef.current.pointerId) {
        const drag = nodeDragRef.current;
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (!drag.activated) {
          if (Math.hypot(dx, dy) < DRAG_SLOP_PX) return;
          drag.activated = true;
          setDraggingId(drag.nodeId);
        }
        const rect = stageRef.current.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const xPct = clampCoordPercent(((e.clientX - rect.left) / rect.width) * 100);
        const yPct = clampCoordPercent(((e.clientY - rect.top) / rect.height) * 100);
        onMoveNode(drag.nodeId, xPct, yPct);
        return;
      }

      // 2) Canvas pan (never changes mapping node coordinates)
      if (panDragRef.current && e.pointerId === panDragRef.current.pointerId) {
        const pd = panDragRef.current;
        const next = clampPan(
          pd.originX + (e.clientX - pd.startX),
          pd.originY + (e.clientY - pd.startY),
          zoom
        );
        setPan(next);
      }
    };

    const endGesture = (e: PointerEvent) => {
      if (nodeDragRef.current && e.pointerId === nodeDragRef.current.pointerId) {
        nodeDragRef.current = null;
        setDraggingId(null);
      }
      if (panDragRef.current && e.pointerId === panDragRef.current.pointerId) {
        panDragRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerup', endGesture);
    window.addEventListener('pointercancel', endGesture);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', endGesture);
      window.removeEventListener('pointercancel', endGesture);
    };
  }, [onMoveNode, clampPan, zoom]);

  const handleViewportWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    // Allow normal vertical wheel scrolling of the page!
    // Only intercept wheel when user explicitly holds Ctrl/Cmd (pinch-zoom on trackpad / desktop zoom).
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      const delta = e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP;
      setZoom((prev) => clampZoom(prev + delta));
    }
  };

  const handleBackdropChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        onUploadBackdrop(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const sortedNodes = [...nodes].sort((a, b) => a.layerOrder - b.layerOrder);

  return (
    <div className="space-y-2 min-w-0">
      {/* Canvas Control Toolbar — separated from canvas so gestures never collide */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-500/25 bg-[#070a1c]/90 px-2.5 py-1.5 text-[10.5px]">
        <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
          <span className="rounded-md border border-purple-400/25 bg-black/50 px-2 py-0.5 font-semibold text-emerald-300">
            UI FPS: {uiFps !== null ? uiFps : 'N/A'}
          </span>
          <span className="rounded-md border border-purple-400/25 bg-black/50 px-2 py-0.5 font-semibold text-sky-300">
            RAM: {ramText}
          </span>
          <span className="hidden sm:inline rounded-md border border-purple-400/25 bg-black/50 px-2 py-0.5 font-semibold text-emerald-300">
            Battery: {batteryPercent !== null ? `${batteryPercent}%` : 'N/A'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {/* Edit Mode vs Play Mode toggle */}
          {onToggleEditMode && (
            <button
              type="button"
              onClick={onToggleEditMode}
              title={
                editMode
                  ? 'Mode Edit aktif — seret tombol untuk mengatur posisi'
                  : 'Mode Main aktif — tombol terkunci & menampilkan respon input live'
              }
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                editMode
                  ? 'border-purple-400 bg-purple-600/30 text-purple-100 shadow-[0_0_10px_rgba(168,85,247,0.3)]'
                  : 'border-emerald-400 bg-emerald-500/20 text-emerald-100 shadow-[0_0_10px_rgba(16,185,129,0.3)]'
              }`}
            >
              {editMode ? <Edit3 className="w-3 h-3" /> : <Play className="w-3 h-3" />}
              <span>{editMode ? 'Edit Mode' : 'Play Mode'}</span>
            </button>
          )}

          {/* Lock / Unlock positions */}
          {onToggleLock && (
            <button
              type="button"
              onClick={onToggleLock}
              title={lockButtons ? 'Posisi tombol terkunci' : 'Kunci semua posisi tombol'}
              className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
                lockButtons
                  ? 'border-amber-400/75 bg-amber-500/20 text-amber-100'
                  : 'border-purple-400/30 bg-slate-900/80 text-slate-200 hover:border-purple-400/60'
              }`}
            >
              {lockButtons ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              <span className="hidden sm:inline">{lockButtons ? 'Locked' : 'Lock'}</span>
            </button>
          )}

          {/* Landscape / Portrait toggle */}
          {onToggleOrientation && (
            <button
              type="button"
              onClick={onToggleOrientation}
              title={`Orientasi canvas: ${orientation === 'landscape' ? 'Landscape (16:9)' : 'Portrait (9:16)'}`}
              className="inline-flex items-center gap-1 rounded-lg border border-purple-400/30 bg-slate-900/80 hover:border-sky-400/60 px-2 py-1 text-[10px] font-bold text-slate-200"
            >
              <Smartphone
                className={`w-3 h-3 text-sky-300 transition-transform ${
                  orientation === 'landscape' ? 'rotate-90' : ''
                }`}
              />
              <span className="hidden sm:inline">
                {orientation === 'landscape' ? 'Landscape' : 'Portrait'}
              </span>
            </button>
          )}

          {/* Scroll vs Pan gesture toggle */}
          <button
            type="button"
            onClick={() => setPanMode((v) => !v)}
            title={
              panMode
                ? 'Mode Pan aktif — geser area kosong untuk memindahkan tampilan canvas'
                : 'Mode Scroll Aman — swipe area kosong untuk menggulir halaman'
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10px] font-bold transition-colors ${
              panMode
                ? 'border-sky-400 bg-sky-500/25 text-sky-100 shadow-[0_0_10px_rgba(56,189,248,0.3)]'
                : 'border-purple-400/30 bg-slate-900/80 text-slate-200 hover:border-purple-400/60'
            }`}
          >
            <Hand className="w-3 h-3" />
            <span className="hidden md:inline">{panMode ? 'Pan Canvas' : 'Scroll Aman'}</span>
          </button>

          {/* Zoom Controls */}
          <div className="inline-flex items-center rounded-lg border border-purple-500/30 bg-slate-950/80 overflow-hidden">
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z - ZOOM_STEP))}
              disabled={zoom <= MIN_ZOOM}
              aria-label="Zoom out canvas"
              className="px-1.5 py-1 hover:bg-purple-900/50 text-slate-200 disabled:opacity-35"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <span className="px-1.5 text-[10px] font-bold text-sky-200 tabular-nums min-w-[38px] text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setZoom((z) => clampZoom(z + ZOOM_STEP))}
              disabled={zoom >= MAX_ZOOM}
              aria-label="Zoom in canvas"
              className="px-1.5 py-1 hover:bg-purple-900/50 text-slate-200 disabled:opacity-35"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
          </div>

          {(zoom !== 1 || pan.x !== 0 || pan.y !== 0) && (
            <button
              type="button"
              onClick={handleResetView}
              title="Reset zoom & posisi canvas"
              aria-label="Reset zoom & posisi canvas"
              className="inline-flex items-center gap-1 rounded-lg border border-purple-400/35 bg-purple-900/30 hover:bg-purple-800/45 px-1.5 py-1 text-[10px] font-semibold text-purple-100"
            >
              <Maximize2 className="w-3 h-3" />
              <span className="hidden sm:inline">Fit</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleBackdropChange}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Unggah screenshot game untuk kalibrasi posisi"
            className="inline-flex items-center gap-1 rounded-lg border border-purple-400/35 bg-slate-900/80 hover:bg-purple-900/60 px-2 py-1 text-[10px] font-semibold text-slate-100"
          >
            <ImagePlus className="w-3 h-3 text-sky-300" />
            <span className="hidden sm:inline">Screenshot</span>
          </button>
          {backdropDataUrl && (
            <button
              type="button"
              onClick={() => onUploadBackdrop(null)}
              title="Reset background preview"
              aria-label="Reset background preview"
              className="inline-flex items-center justify-center rounded-lg border border-slate-500/40 bg-slate-900/80 hover:bg-slate-800 p-1 text-slate-200"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
        </div>
      </div>

      {/* Viewport Wrapper — touch-action: pan-y by default so page scrolling works over empty canvas! */}
      <div
        ref={viewportRef}
        onWheel={handleViewportWheel}
        onPointerDown={(e) => {
          if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.canvasBg === 'true') {
            if (panMode && (e.button === 0 || e.pointerType !== 'mouse')) {
              e.currentTarget.setPointerCapture?.(e.pointerId);
              panDragRef.current = {
                pointerId: e.pointerId,
                startX: e.clientX,
                startY: e.clientY,
                originX: pan.x,
                originY: pan.y,
              };
              setIsPanning(true);
            } else {
              onSelectNode(null);
            }
          }
        }}
        style={{
          touchAction: panMode ? 'none' : 'pan-y pinch-zoom',
        }}
        className={`relative w-full overflow-hidden rounded-2xl border bg-[#06081a] select-none transition-colors ${
          panMode
            ? `border-sky-400/70 ${isPanning ? 'cursor-grabbing' : 'cursor-grab'}`
            : !editMode
              ? 'border-emerald-400/50'
              : 'border-purple-400/35'
        } ${
          orientation === 'portrait'
            ? 'aspect-[9/16] max-w-[340px] mx-auto min-h-[380px] max-h-[72vh]'
            : compact
              ? 'aspect-[16/9] min-h-[210px] sm:min-h-[250px] max-h-[62vh]'
              : 'aspect-[16/9] min-h-[240px] sm:min-h-[320px] max-h-[68vh]'
        }`}
      >
        {/* Transformable inner stage — zoom & pan affect ONLY the view, never node xPercent/yPercent */}
        <div
          ref={stageRef}
          data-canvas-bg="true"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transformOrigin: 'center center',
            willChange: isPanning || draggingId ? 'transform' : 'auto',
          }}
          className="relative w-full h-full"
        >
          {/* Clean geometric tactical canvas backdrop (or user's own uploaded screenshot) */}
          {backdropDataUrl ? (
            <img
              src={backdropDataUrl}
              alt="Preview layar game pengguna"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-80"
            />
          ) : (
            <div
              data-canvas-bg="true"
              className="absolute inset-0"
              style={{
                background:
                  'radial-gradient(60% 70% at 50% 40%, rgba(79,70,229,0.22), transparent 72%), radial-gradient(45% 55% at 20% 75%, rgba(168,85,247,0.2), transparent 68%), radial-gradient(40% 50% at 85% 30%, rgba(56,189,248,0.18), transparent 68%), linear-gradient(180deg, #06081a 0%, #090d24 100%)',
              }}
            >
              {/* Alignment grid */}
              <div
                className="pointer-events-none absolute inset-0 opacity-20"
                style={{
                  backgroundImage:
                    'linear-gradient(to right, rgba(148,163,184,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.25) 1px, transparent 1px)',
                  backgroundSize: '10% 10%',
                }}
              />
              {/* Subtle center crosshair */}
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center opacity-45">
                <Crosshair className="w-7 h-7 text-sky-300" />
              </div>
            </div>
          )}

          {/* Overlay Nodes — each node uses touch-action: none so dragging a button never scrolls the page */}
          {!showOverlay ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-black/45 p-4 text-center">
              <div className="rounded-xl border border-purple-400/40 bg-[#080a1e]/95 px-4 py-2 text-xs font-semibold text-slate-200">
                Overlay disembunyikan (aktifkan &ldquo;Show Overlay&rdquo; untuk menampilkan tombol)
              </div>
            </div>
          ) : (
            sortedNodes.map((node) => {
              const isSelected = node.id === selectedNodeId;
              const isConflict = conflictNodeIds.has(node.id);
              const isDragging = draggingId === node.id;
              const scaledSize = Math.round(node.sizePx * buttonSizeScale);
              const nodeOpacity = Math.max(0.2, Math.min(1, node.opacity * globalOpacity));

              const canDragNode = editMode && !lockButtons && !node.locked && !panMode;

              const startDrag = (e: React.PointerEvent<HTMLElement>) => {
                // If user is in Pan Canvas mode, let pan happen without moving mapping buttons!
                if (panMode) return;
                if (e.pointerType === 'mouse' && e.button !== 0) return;
                e.stopPropagation();
                onSelectNode(node.id);
                if (!editMode || lockButtons || node.locked) return;
                e.currentTarget.setPointerCapture?.(e.pointerId);
                nodeDragRef.current = {
                  nodeId: node.id,
                  pointerId: e.pointerId,
                  startX: e.clientX,
                  startY: e.clientY,
                  activated: false,
                };
              };

              if (node.type === 'wasd' || node.type === 'joystick') {
                const up = node.secondaryKeys?.up ?? 'W';
                const left = node.secondaryKeys?.left ?? 'A';
                const down = node.secondaryKeys?.down ?? 'S';
                const right = node.secondaryKeys?.right ?? 'D';
                const ringPx = Math.round((node.radiusPx ?? 72) * 2 * buttonSizeScale * 0.85);
                const vec = computeJoystickVector(node, pressedKeys, movementSensitivity);
                const dzPercent = Math.round((node.deadZone ?? JOYSTICK_DEADZONE_DEFAULT) * 100);
                const maxOffsetPx = Math.round(ringPx * 0.28);
                const knobX = vec.x * maxOffsetPx;
                const knobY = vec.y * maxOffsetPx;
                const isAnyPressed = vec.active;

                return (
                  <div
                    key={node.id}
                    role="button"
                    tabIndex={0}
                    onPointerDown={startDrag}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') onSelectNode(node.id);
                    }}
                    style={{
                      left: `${node.xPercent}%`,
                      top: `${node.yPercent}%`,
                      width: `${ringPx}px`,
                      height: `${ringPx}px`,
                      opacity: nodeOpacity,
                      touchAction: 'none',
                      zIndex: isSelected ? 35 : 10 + node.layerOrder,
                      borderColor: isSelected ? '#38bdf8' : node.colorHex,
                      boxShadow:
                        isSelected || isAnyPressed
                          ? `0 0 24px ${isSelected ? 'rgba(56,189,248,0.65)' : `${node.colorHex}bb`}`
                          : `0 0 12px ${node.colorHex}44`,
                    }}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-slate-950/60 flex items-center justify-center transition-shadow ${
                      panMode ? 'cursor-grab' : canDragNode ? 'cursor-move' : 'cursor-pointer'
                    } ${isDragging ? 'scale-[1.03]' : ''}`}
                    aria-label={`${node.label} ${node.type}`}
                  >
                    {/* Dead zone inner ring */}
                    <div
                      style={{
                        width: `${Math.max(18, dzPercent)}%`,
                        height: `${Math.max(18, dzPercent)}%`,
                      }}
                      className="pointer-events-none absolute rounded-full border border-dashed border-sky-300/45 bg-sky-400/5"
                    />
                    {/* Directional badges */}
                    <span
                      className={`pointer-events-none absolute top-1 text-[9px] font-black ${
                        pressedKeys.has(up) ? 'text-sky-300' : 'text-slate-300/85'
                      }`}
                    >
                      {formatKeyBadge(up)}
                    </span>
                    <span
                      className={`pointer-events-none absolute bottom-1 text-[9px] font-black ${
                        pressedKeys.has(down) ? 'text-sky-300' : 'text-slate-300/85'
                      }`}
                    >
                      {formatKeyBadge(down)}
                    </span>
                    <span
                      className={`pointer-events-none absolute left-1.5 text-[9px] font-black ${
                        pressedKeys.has(left) ? 'text-sky-300' : 'text-slate-300/85'
                      }`}
                    >
                      {formatKeyBadge(left)}
                    </span>
                    <span
                      className={`pointer-events-none absolute right-1.5 text-[9px] font-black ${
                        pressedKeys.has(right) ? 'text-sky-300' : 'text-slate-300/85'
                      }`}
                    >
                      {formatKeyBadge(right)}
                    </span>
                    {/* Analog floating joystick knob */}
                    <div
                      style={{
                        transform: `translate3d(${knobX}px, ${knobY}px, 0)`,
                        borderColor: isAnyPressed ? '#38bdf8' : node.colorHex,
                      }}
                      className={`pointer-events-none w-9 h-9 rounded-full border-2 flex flex-col items-center justify-center transition-transform duration-75 ${
                        isAnyPressed
                          ? 'bg-gradient-to-br from-purple-500 to-sky-500 shadow-[0_0_16px_rgba(56,189,248,0.85)]'
                          : 'bg-[#0b0e24]/90'
                      }`}
                    >
                      <span className="text-[8px] font-black text-white">
                        {node.type === 'joystick' ? 'JOY' : 'MOVE'}
                      </span>
                    </div>
                    {(lockButtons || node.locked) && (
                      <Lock className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 text-amber-300 bg-slate-950 rounded-full p-0.5 border border-amber-400/50" />
                    )}
                    {isConflict && (
                      <AlertTriangle className="absolute -top-2 -right-2 w-4 h-4 text-amber-400 fill-amber-950" />
                    )}
                  </div>
                );
              }

              const activeKey =
                node.type === 'scroll'
                  ? pressedKeys.has(node.secondaryKeys?.scrollUp ?? 'ScrollUp') ||
                    pressedKeys.has(node.secondaryKeys?.scrollDown ?? 'ScrollDown')
                  : pressedKeys.has(node.keyBinding);
              const isRapid = node.type === 'rapid_tap';
              const pulseCount = rapidPulseCounts[node.id] ?? 0;
              const isPulsing = isRapid && activeKey && !editMode;
              const isWide =
                node.keyBinding === 'Space' || node.keyBinding === 'Shift' || node.keyBinding === 'Ctrl';

              return (
                <button
                  key={node.id}
                  type="button"
                  onPointerDown={startDrag}
                  style={{
                    left: `${node.xPercent}%`,
                    top: `${node.yPercent}%`,
                    width: isWide ? `${Math.round(scaledSize * 1.65)}px` : `${scaledSize}px`,
                    height: `${Math.round(scaledSize * (isWide ? 0.72 : 1))}px`,
                    opacity: nodeOpacity,
                    touchAction: 'none',
                    zIndex: isSelected ? 35 : 10 + node.layerOrder,
                    borderColor: isSelected ? '#38bdf8' : node.colorHex,
                    backgroundColor: activeKey ? `${node.colorHex}bb` : 'rgba(9, 11, 28, 0.86)',
                    boxShadow:
                      isSelected || activeKey
                        ? `0 0 22px ${isSelected ? 'rgba(56,189,248,0.7)' : `${node.colorHex}cc`}`
                        : `0 0 10px ${node.colorHex}40`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 flex flex-col items-center justify-center text-white transition-transform ${
                    panMode ? 'cursor-grab' : canDragNode ? 'cursor-move' : 'cursor-pointer'
                  } ${
                    node.type === 'mouse' ||
                    node.type === 'tap' ||
                    node.type === 'action' ||
                    node.type === 'rapid_tap'
                      ? 'rounded-full'
                      : 'rounded-xl'
                  } ${isDragging || isPulsing ? 'scale-110' : ''}`}
                  aria-label={`${node.label} (${formatKeyBadge(node.keyBinding)})`}
                >
                  {node.type === 'mouse' ? (
                    <Mouse className="w-5 h-5 text-sky-300 pointer-events-none" />
                  ) : (
                    <span className="text-[11px] font-black leading-none truncate max-w-[90%] pointer-events-none inline-flex items-center gap-0.5">
                      {isRapid && <Zap className="w-2.5 h-2.5 text-amber-300 shrink-0" />}
                      {formatKeyBadge(node.keyBinding)}
                    </span>
                  )}
                  <span className="text-[8px] font-semibold text-slate-200 leading-none mt-0.5 truncate max-w-[90%] pointer-events-none tabular-nums">
                    {isRapid
                      ? `${node.rapidTapIntervalMs ?? RAPID_TAP_DEFAULT_MS}ms`
                      : node.label}
                  </span>
                  {isRapid && !editMode && pulseCount > 0 && activeKey && (
                    <span className="pointer-events-none absolute -top-2.5 left-1/2 -translate-x-1/2 rounded bg-amber-500 px-1 text-[8.5px] font-black text-slate-950 tabular-nums">
                      ×{pulseCount}
                    </span>
                  )}
                  {(lockButtons || node.locked) && (
                    <Lock className="absolute -bottom-1.5 -right-1.5 w-3.5 h-3.5 text-amber-300 bg-slate-950 rounded-full p-0.5 border border-amber-400/50" />
                  )}
                  {isConflict && (
                    <AlertTriangle className="absolute -top-2 -right-2 w-4 h-4 text-amber-400 fill-amber-950" />
                  )}
                </button>
              );
            })
          )}
        </div>

        {/* Non-blocking gesture hint */}
        {!selectedNodeId && (
          <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 z-20 max-w-[92%] truncate rounded-lg bg-black/60 border border-purple-500/20 px-2.5 py-0.5 text-[10px] font-medium text-slate-300">
            {panMode
              ? 'Geser area kosong untuk pan canvas · Tombol mapping terkunci aman'
              : !editMode
                ? 'Play Mode aktif — tekan keyboard / klik mouse untuk menguji respon tombol & joystick'
                : lockButtons
                  ? 'Semua tombol terkunci — buka Lock untuk menggeser posisi'
                  : 'Seret tombol langsung untuk ubah posisi · Swipe area kosong untuk scroll halaman'}
          </div>
        )}

        {/* Selected node coordinate strip */}
        {selectedNodeId && (
          <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-30 flex items-center gap-2 rounded-lg border border-sky-400/40 bg-black/75 px-2.5 py-1 text-[10px] font-semibold text-sky-200 tabular-nums">
            <Move className="w-3 h-3 shrink-0" />
            {(() => {
              const cur = nodes.find((n) => n.id === selectedNodeId);
              if (!cur) return null;
              return (
                <>
                  <span className="truncate max-w-[110px]">{cur.label}</span>
                  <span className="text-slate-500">·</span>
                  <span>X: {cur.xPercent}%</span>
                  <span>Y: {cur.yPercent}%</span>
                </>
              );
            })()}
            {onDeleteSelected && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSelected();
                }}
                className="pointer-events-auto ml-1 p-0.5 rounded hover:bg-rose-500/30 text-rose-300"
                aria-label="Hapus tombol terpilih"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
