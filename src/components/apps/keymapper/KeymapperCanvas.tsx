import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Crosshair,
  ImagePlus,
  Mouse,
  Move,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import {
  clampCoordPercent,
  formatKeyBadge,
  type KeyBindingConflict,
  type KeymapNode,
} from '../../../utils/keymapperEngine';

interface KeymapperCanvasProps {
  nodes: KeymapNode[];
  selectedNodeId: string | null;
  pressedKeys: Set<string>;
  conflicts: KeyBindingConflict[];
  buttonSizeScale: number;
  globalOpacity: number;
  showOverlay: boolean;
  uiFps: number | null;
  batteryPercent: number | null;
  ramText: string;
  backdropDataUrl: string | null;
  onSelectNode: (nodeId: string | null) => void;
  onMoveNode: (nodeId: string, xPercent: number, yPercent: number) => void;
  onUploadBackdrop: (dataUrl: string | null) => void;
  onDeleteSelected?: () => void;
  compact?: boolean;
}

export function KeymapperCanvas({
  nodes,
  selectedNodeId,
  pressedKeys,
  conflicts,
  buttonSizeScale,
  globalOpacity,
  showOverlay,
  uiFps,
  batteryPercent,
  ramText,
  backdropDataUrl,
  onSelectNode,
  onMoveNode,
  onUploadBackdrop,
  onDeleteSelected,
  compact = false,
}: KeymapperCanvasProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<{ nodeId: string } | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const conflictNodeIds = new Set<string>();
  for (const c of conflicts) {
    for (const n of c.nodes) conflictNodeIds.add(n.id);
  }

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!dragRef.current || !stageRef.current) return;
      const rect = stageRef.current.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const xPct = clampCoordPercent(((e.clientX - rect.left) / rect.width) * 100);
      const yPct = clampCoordPercent(((e.clientY - rect.top) / rect.height) * 100);
      onMoveNode(dragRef.current.nodeId, xPct, yPct);
    };
    const onUp = () => {
      dragRef.current = null;
      setDraggingId(null);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [onMoveNode]);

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
    <div
      ref={stageRef}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) onSelectNode(null);
      }}
      className={`relative w-full overflow-hidden rounded-2xl border border-purple-400/35 bg-[#06081a] select-none touch-none ${
        compact ? 'aspect-[16/9] min-h-[250px]' : 'aspect-[16/9] min-h-[300px]'
      }`}
    >
      {/* Clean geometric tactical canvas backdrop (or user's own uploaded screenshot) */}
      {backdropDataUrl ? (
        <img
          src={backdropDataUrl}
          alt="Preview layar game pengguna"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-80"
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(60% 70% at 50% 40%, rgba(79,70,229,0.22), transparent 72%), radial-gradient(45% 55% at 20% 75%, rgba(168,85,247,0.2), transparent 68%), radial-gradient(40% 50% at 85% 30%, rgba(56,189,248,0.18), transparent 68%), linear-gradient(180deg, #06081a 0%, #090d24 100%)',
          }}
        >
          {/* Alignment grid */}
          <div
            className="absolute inset-0 opacity-20"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.25) 1px, transparent 1px)',
              backgroundSize: '10% 10%',
            }}
          />
          {/* Subtle center crosshair */}
          <div className="absolute inset-0 flex items-center justify-center opacity-45">
            <Crosshair className="w-7 h-7 text-sky-300" />
          </div>
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[10.5px] font-medium text-slate-400/90 whitespace-nowrap">
            Seret tombol untuk mengatur posisi · Unggah screenshot game Anda bila perlu
          </div>
        </div>
      )}

      {/* Honest Top-Left / Top-Right HUD Telemetry Chips */}
      <div className="pointer-events-none absolute top-2.5 left-2.5 right-2.5 z-20 flex items-center justify-between gap-2 text-[10.5px] font-semibold">
        <div className="flex items-center gap-2 rounded-lg border border-purple-400/30 bg-black/65 px-2.5 py-1 text-slate-100 tabular-nums">
          <span className="text-emerald-300">UI FPS: {uiFps !== null ? uiFps : 'N/A'}</span>
          <span className="text-slate-500">·</span>
          <span className="text-sky-300">RAM: {ramText}</span>
        </div>

        <div className="pointer-events-auto flex items-center gap-1.5">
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
            className="inline-flex items-center gap-1 rounded-lg border border-purple-400/35 bg-black/65 hover:bg-purple-900/70 px-2 py-1 text-[10px] font-semibold text-slate-100"
          >
            <ImagePlus className="w-3 h-3 text-sky-300" />
            <span className="hidden sm:inline">Screenshot</span>
          </button>
          {backdropDataUrl && (
            <button
              type="button"
              onClick={() => onUploadBackdrop(null)}
              title="Reset background preview"
              className="inline-flex items-center gap-1 rounded-lg border border-slate-500/40 bg-black/65 hover:bg-slate-800 px-1.5 py-1 text-[10px] text-slate-200"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <div className="rounded-lg border border-purple-400/30 bg-black/65 px-2 py-1 text-emerald-300 tabular-nums">
            Battery: {batteryPercent !== null ? `${batteryPercent}%` : 'N/A'}
          </div>
        </div>
      </div>

      {/* Overlay Nodes */}
      {!showOverlay ? (
        <div className="absolute inset-0 z-10 flex items-center justify-center bg-black/45">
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

          const startDrag = (e: React.PointerEvent) => {
            e.stopPropagation();
            onSelectNode(node.id);
            dragRef.current = { nodeId: node.id };
            setDraggingId(node.id);
          };

          if (node.type === 'wasd' || node.type === 'joystick') {
            const up = node.secondaryKeys?.up ?? 'W';
            const left = node.secondaryKeys?.left ?? 'A';
            const down = node.secondaryKeys?.down ?? 'S';
            const right = node.secondaryKeys?.right ?? 'D';
            const ringPx = Math.round((node.radiusPx ?? 72) * 2 * buttonSizeScale * 0.85);
            const isAnyPressed =
              pressedKeys.has(up) ||
              pressedKeys.has(left) ||
              pressedKeys.has(down) ||
              pressedKeys.has(right);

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
                  zIndex: isSelected ? 35 : 10 + node.layerOrder,
                  borderColor: isSelected ? '#38bdf8' : node.colorHex,
                  boxShadow: isSelected || isAnyPressed
                    ? `0 0 22px ${isSelected ? 'rgba(56,189,248,0.65)' : `${node.colorHex}aa`}`
                    : `0 0 12px ${node.colorHex}44`,
                }}
                className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 bg-slate-950/60 flex items-center justify-center cursor-move transition-shadow ${
                  isDragging ? 'scale-[1.03]' : ''
                }`}
                aria-label={`${node.label} ${node.type}`}
              >
                <div className="grid grid-cols-3 grid-rows-3 gap-1 w-[82%] h-[82%] items-center justify-items-center text-[11px] font-bold text-white">
                  <span />
                  <span
                    className={`w-full h-full rounded-lg border flex items-center justify-center ${
                      pressedKeys.has(up)
                        ? 'bg-purple-500 border-sky-300 shadow-[0_0_12px_rgba(168,85,247,0.9)]'
                        : 'bg-[#0b0e24]/85 border-purple-400/55'
                    }`}
                  >
                    {formatKeyBadge(up)}
                  </span>
                  <span />
                  <span
                    className={`w-full h-full rounded-lg border flex items-center justify-center ${
                      pressedKeys.has(left)
                        ? 'bg-purple-500 border-sky-300 shadow-[0_0_12px_rgba(168,85,247,0.9)]'
                        : 'bg-[#0b0e24]/85 border-purple-400/55'
                    }`}
                  >
                    {formatKeyBadge(left)}
                  </span>
                  <span
                    className={`w-full h-full rounded-lg border flex items-center justify-center ${
                      pressedKeys.has(down)
                        ? 'bg-purple-500 border-sky-300 shadow-[0_0_12px_rgba(168,85,247,0.9)]'
                        : 'bg-[#0b0e24]/85 border-purple-400/55'
                    }`}
                  >
                    {formatKeyBadge(down)}
                  </span>
                  <span
                    className={`w-full h-full rounded-lg border flex items-center justify-center ${
                      pressedKeys.has(right)
                        ? 'bg-purple-500 border-sky-300 shadow-[0_0_12px_rgba(168,85,247,0.9)]'
                        : 'bg-[#0b0e24]/85 border-purple-400/55'
                    }`}
                  >
                    {formatKeyBadge(right)}
                  </span>
                  <span />
                  <span className="text-[8.5px] font-semibold text-slate-300">
                    {node.type === 'joystick' ? 'JOY' : 'MOVE'}
                  </span>
                  <span />
                </div>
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
          const isWide = node.keyBinding === 'Space' || node.keyBinding === 'Shift' || node.keyBinding === 'Ctrl';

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
                zIndex: isSelected ? 35 : 10 + node.layerOrder,
                borderColor: isSelected ? '#38bdf8' : node.colorHex,
                backgroundColor: activeKey ? `${node.colorHex}aa` : 'rgba(9, 11, 28, 0.84)',
                boxShadow:
                  isSelected || activeKey
                    ? `0 0 22px ${isSelected ? 'rgba(56,189,248,0.7)' : `${node.colorHex}bb`}`
                    : `0 0 10px ${node.colorHex}40`,
              }}
              className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 flex flex-col items-center justify-center text-white cursor-move transition-transform ${
                node.type === 'mouse' || node.type === 'tap' || node.type === 'action'
                  ? 'rounded-full'
                  : 'rounded-xl'
              } ${isDragging ? 'scale-105' : ''}`}
              aria-label={`${node.label} (${formatKeyBadge(node.keyBinding)})`}
            >
              {node.type === 'mouse' ? (
                <Mouse className="w-5 h-5 text-sky-300" />
              ) : (
                <span className="text-[11px] font-black leading-none truncate max-w-[90%]">
                  {formatKeyBadge(node.keyBinding)}
                </span>
              )}
              <span className="text-[8.5px] font-medium text-slate-300 leading-none mt-0.5 truncate max-w-[90%]">
                {node.label}
              </span>
              {isConflict && (
                <AlertTriangle className="absolute -top-2 -right-2 w-4 h-4 text-amber-400 fill-amber-950" />
              )}
            </button>
          );
        })
      )}

      {/* Selected node coordinate strip */}
      {selectedNodeId && (
        <div className="pointer-events-none absolute bottom-2.5 left-2.5 z-30 flex items-center gap-2 rounded-lg border border-sky-400/40 bg-black/75 px-2.5 py-1 text-[10px] font-semibold text-sky-200 tabular-nums">
          <Move className="w-3 h-3" />
          {(() => {
            const cur = nodes.find((n) => n.id === selectedNodeId);
            if (!cur) return null;
            return (
              <>
                <span>{cur.label}</span>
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
  );
}
