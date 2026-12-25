import type {
  AppId,
  DesktopIconPosition,
  SnapZone,
  WindowInstance,
  WindowRect,
} from '../data/types';

export const TASKBAR_HEIGHT = 48;
export const DISPLAY_SCALE_PRESETS = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25] as const;
export const DEFAULT_DISPLAY_SCALE = 0.75;
export const MIN_DISPLAY_SCALE = 0.5;
export const MAX_DISPLAY_SCALE = 1.25;
export const ICON_GRID_COL_WIDTH = 96;
export const ICON_GRID_ROW_HEIGHT = 104;
export const ICON_GRID_PADDING_X = 16;
export const ICON_GRID_PADDING_Y = 16;

export interface ViewportSize {
  width: number;
  height: number;
}

export function normalizeDisplayScale(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return DEFAULT_DISPLAY_SCALE;
  }
  const clamped = Math.min(MAX_DISPLAY_SCALE, Math.max(MIN_DISPLAY_SCALE, raw));
  return Math.round(clamped * 100) / 100;
}

export function getLogicalViewport(physical: ViewportSize, scale: number): ViewportSize {
  const safeScale = normalizeDisplayScale(scale);
  return {
    width: Math.max(320, Math.round(physical.width / safeScale)),
    height: Math.max(240, Math.round(physical.height / safeScale)),
  };
}

export function getUsableHeight(viewport: ViewportSize): number {
  return Math.max(240, viewport.height - TASKBAR_HEIGHT);
}

export function clampWindowRect(
  rect: WindowRect,
  viewport: ViewportSize,
  minWidth = 360,
  minHeight = 260
): WindowRect {
  const usableHeight = getUsableHeight(viewport);
  const safeMinW = Math.min(minWidth, viewport.width);
  const safeMinH = Math.min(minHeight, usableHeight);

  const width = Math.max(safeMinW, Math.min(rect.width, viewport.width));
  const height = Math.max(safeMinH, Math.min(rect.height, usableHeight));

  const maxX = Math.max(0, viewport.width - width);
  const maxY = Math.max(0, usableHeight - height);

  return {
    x: Math.round(Math.max(0, Math.min(rect.x, maxX))),
    y: Math.round(Math.max(0, Math.min(rect.y, maxY))),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function getSnapRect(
  snap: SnapZone,
  restoreRect: WindowRect,
  viewport: ViewportSize
): WindowRect {
  const usableHeight = getUsableHeight(viewport);
  switch (snap) {
    case 'maximized':
      return { x: 0, y: 0, width: viewport.width, height: usableHeight };
    case 'left':
      return {
        x: 0,
        y: 0,
        width: Math.round(viewport.width / 2),
        height: usableHeight,
      };
    case 'right': {
      const half = Math.round(viewport.width / 2);
      return {
        x: half,
        y: 0,
        width: viewport.width - half,
        height: usableHeight,
      };
    }
    case 'none':
    default:
      return clampWindowRect(restoreRect, viewport);
  }
}

export function getNextZIndex(windows: WindowInstance[]): number {
  if (windows.length === 0) return 10;
  return Math.max(...windows.map((w) => w.zIndex)) + 1;
}

export function getActiveWindowId(windows: WindowInstance[]): string | null {
  const visible = windows.filter((w) => !w.isMinimized);
  if (visible.length === 0) return null;
  visible.sort((a, b) => b.zIndex - a.zIndex);
  return visible[0].id;
}

export function openOrFocusWindow(
  windows: WindowInstance[],
  options: {
    appId: AppId;
    title: string;
    defaultWidth: number;
    defaultHeight: number;
    minWidth: number;
    minHeight: number;
    payload?: { initialPath?: string; initialFolder?: string };
  },
  viewport: ViewportSize
): WindowInstance[] {
  const existing = windows.find((w) => w.appId === options.appId);
  const nextZ = getNextZIndex(windows);

  if (existing) {
    return windows.map((w) =>
      w.id === existing.id
        ? {
            ...w,
            isMinimized: false,
            zIndex: nextZ,
            payload: options.payload ?? w.payload,
          }
        : w
    );
  }

  const usableHeight = getUsableHeight(viewport);
  const isNarrow = viewport.width < 768;
  const targetWidth = isNarrow
    ? Math.min(options.defaultWidth, Math.max(260, Math.round(viewport.width * 0.92)))
    : options.defaultWidth;
  const targetHeight = isNarrow
    ? Math.min(options.defaultHeight, Math.max(220, Math.round(usableHeight * 0.7)))
    : options.defaultHeight;
  const offset = (windows.length % 6) * (isNarrow ? 18 : 28);
  const centeredX = Math.round((viewport.width - targetWidth) / 2) + offset - (isNarrow ? 18 : 28);
  const centeredY = Math.round((usableHeight - targetHeight) / 2) + offset - (isNarrow ? 14 : 20);

  const initialRect = clampWindowRect(
    {
      x: centeredX,
      y: centeredY,
      width: targetWidth,
      height: targetHeight,
    },
    viewport,
    isNarrow ? Math.min(options.minWidth, targetWidth) : options.minWidth,
    isNarrow ? Math.min(options.minHeight, targetHeight) : options.minHeight
  );

  const instance: WindowInstance = {
    id: `win-${options.appId}`,
    appId: options.appId,
    title: options.title,
    rect: initialRect,
    restoreRect: initialRect,
    isMinimized: false,
    snap: 'none',
    zIndex: nextZ,
    payload: options.payload,
  };

  return [...windows, instance];
}

export function focusWindow(windows: WindowInstance[], windowId: string): WindowInstance[] {
  const nextZ = getNextZIndex(windows);
  return windows.map((w) =>
    w.id === windowId ? { ...w, isMinimized: false, zIndex: nextZ } : w
  );
}

export function toggleTaskbarWindow(
  windows: WindowInstance[],
  windowId: string
): WindowInstance[] {
  const target = windows.find((w) => w.id === windowId);
  if (!target) return windows;
  const activeId = getActiveWindowId(windows);

  if (target.isMinimized) {
    return focusWindow(windows, windowId);
  }
  if (activeId === windowId) {
    return windows.map((w) =>
      w.id === windowId ? { ...w, isMinimized: true } : w
    );
  }
  return focusWindow(windows, windowId);
}

export function minimizeWindow(windows: WindowInstance[], windowId: string): WindowInstance[] {
  return windows.map((w) =>
    w.id === windowId ? { ...w, isMinimized: true } : w
  );
}

export function toggleMaximizeWindow(
  windows: WindowInstance[],
  windowId: string,
  viewport: ViewportSize
): WindowInstance[] {
  const nextZ = getNextZIndex(windows);
  return windows.map((w) => {
    if (w.id !== windowId) return w;
    if (w.snap === 'maximized') {
      return {
        ...w,
        snap: 'none',
        rect: clampWindowRect(w.restoreRect, viewport),
        zIndex: nextZ,
      };
    }
    return {
      ...w,
      restoreRect: w.snap === 'none' ? w.rect : w.restoreRect,
      snap: 'maximized',
      rect: getSnapRect('maximized', w.restoreRect, viewport),
      zIndex: nextZ,
    };
  });
}

export function snapWindow(
  windows: WindowInstance[],
  windowId: string,
  zone: SnapZone,
  viewport: ViewportSize
): WindowInstance[] {
  const nextZ = getNextZIndex(windows);
  return windows.map((w) => {
    if (w.id !== windowId) return w;
    const restoreRect = w.snap === 'none' ? w.rect : w.restoreRect;
    return {
      ...w,
      restoreRect,
      snap: zone,
      rect: getSnapRect(zone, restoreRect, viewport),
      isMinimized: false,
      zIndex: nextZ,
    };
  });
}

export function moveWindow(
  windows: WindowInstance[],
  windowId: string,
  x: number,
  y: number,
  viewport: ViewportSize
): WindowInstance[] {
  const usableHeight = getUsableHeight(viewport);
  return windows.map((w) => {
    if (w.id !== windowId) return w;
    const maxX = Math.max(0, viewport.width - 120);
    const maxY = Math.max(0, usableHeight - 40);
    const nextRect: WindowRect = {
      ...w.rect,
      x: Math.round(Math.max(-w.rect.width + 120, Math.min(x, maxX))),
      y: Math.round(Math.max(0, Math.min(y, maxY))),
    };
    return {
      ...w,
      snap: 'none',
      rect: nextRect,
      restoreRect: nextRect,
    };
  });
}

export function resizeWindow(
  windows: WindowInstance[],
  windowId: string,
  nextRect: WindowRect,
  viewport: ViewportSize,
  minWidth = 360,
  minHeight = 260
): WindowInstance[] {
  const clamped = clampWindowRect(nextRect, viewport, minWidth, minHeight);
  return windows.map((w) =>
    w.id === windowId
      ? {
          ...w,
          snap: 'none',
          rect: clamped,
          restoreRect: clamped,
        }
      : w
  );
}

export function closeWindow(windows: WindowInstance[], windowId: string): WindowInstance[] {
  return windows.filter((w) => w.id !== windowId);
}

export function getIconPixelPosition(pos: DesktopIconPosition): { x: number; y: number } {
  return {
    x: ICON_GRID_PADDING_X + pos.col * ICON_GRID_COL_WIDTH,
    y: ICON_GRID_PADDING_Y + pos.row * ICON_GRID_ROW_HEIGHT,
  };
}

export function snapIconToGrid(
  pixelX: number,
  pixelY: number,
  viewport: ViewportSize
): { col: number; row: number } {
  const maxCols = Math.max(1, Math.floor((viewport.width - ICON_GRID_PADDING_X * 2) / ICON_GRID_COL_WIDTH));
  const usableHeight = getUsableHeight(viewport);
  const maxRows = Math.max(1, Math.floor((usableHeight - ICON_GRID_PADDING_Y * 2) / ICON_GRID_ROW_HEIGHT));

  const col = Math.max(0, Math.min(maxCols - 1, Math.round((pixelX - ICON_GRID_PADDING_X) / ICON_GRID_COL_WIDTH)));
  const row = Math.max(0, Math.min(maxRows - 1, Math.round((pixelY - ICON_GRID_PADDING_Y) / ICON_GRID_ROW_HEIGHT)));

  return { col, row };
}

export function moveDesktopIcon(
  positions: DesktopIconPosition[],
  appId: AppId,
  targetCol: number,
  targetRow: number
): DesktopIconPosition[] {
  const current = positions.find((p) => p.appId === appId);
  if (!current) return positions;
  const occupant = positions.find(
    (p) => p.appId !== appId && p.col === targetCol && p.row === targetRow
  );
  return positions.map((p) => {
    if (p.appId === appId) {
      return { ...p, col: targetCol, row: targetRow };
    }
    if (occupant && p.appId === occupant.appId) {
      return { ...p, col: current.col, row: current.row };
    }
    return p;
  });
}

// --- Stage 3: Advanced Multi-Window, 8-Edge Resize, Focus Cycling, Persistence & Lifecycle ---

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw';
export type WindowLifecycleState = 'resumed' | 'paused' | 'minimized';

export function getWindowLifecycleState(
  win: WindowInstance,
  activeWindowId: string | null,
  hostVisible: boolean
): WindowLifecycleState {
  if (win.isMinimized) return 'minimized';
  if (!hostVisible) return 'paused';
  return win.id === activeWindowId ? 'resumed' : 'paused';
}

export function resizeWindowFromEdge(
  windows: WindowInstance[],
  windowId: string,
  edge: ResizeEdge,
  originRect: WindowRect,
  dx: number,
  dy: number,
  viewport: ViewportSize,
  minWidth = 360,
  minHeight = 260
): WindowInstance[] {
  const usableHeight = getUsableHeight(viewport);
  const safeMinW = Math.min(minWidth, viewport.width);
  const safeMinH = Math.min(minHeight, usableHeight);

  let left = originRect.x;
  let right = originRect.x + originRect.width;
  let top = originRect.y;
  let bottom = originRect.y + originRect.height;

  if (edge.includes('w')) {
    left = Math.max(0, Math.min(originRect.x + dx, right - safeMinW));
  }
  if (edge.includes('e')) {
    right = Math.min(viewport.width, Math.max(originRect.x + originRect.width + dx, left + safeMinW));
  }
  if (edge.includes('n')) {
    top = Math.max(0, Math.min(originRect.y + dy, bottom - safeMinH));
  }
  if (edge.includes('s')) {
    bottom = Math.min(
      usableHeight,
      Math.max(originRect.y + originRect.height + dy, top + safeMinH)
    );
  }

  const nextRect: WindowRect = {
    x: Math.round(left),
    y: Math.round(top),
    width: Math.round(right - left),
    height: Math.round(bottom - top),
  };

  return windows.map((w) =>
    w.id === windowId
      ? {
          ...w,
          snap: 'none',
          rect: nextRect,
          restoreRect: nextRect,
        }
      : w
  );
}

export function restoreWindow(
  windows: WindowInstance[],
  windowId: string,
  viewport: ViewportSize,
  minWidth = 360,
  minHeight = 260
): WindowInstance[] {
  const nextZ = getNextZIndex(windows);
  return windows.map((w) => {
    if (w.id !== windowId) return w;
    if (w.isMinimized) {
      return {
        ...w,
        isMinimized: false,
        zIndex: nextZ,
      };
    }
    return {
      ...w,
      snap: 'none',
      rect: clampWindowRect(w.restoreRect, viewport, minWidth, minHeight),
      zIndex: nextZ,
    };
  });
}

export function unmaximizeForDrag(
  win: WindowInstance,
  pointerX: number,
  pointerY: number,
  viewport: ViewportSize
): WindowRect {
  const restored = clampWindowRect(win.restoreRect, viewport);
  const ratioX =
    win.rect.width > 0
      ? Math.max(0.15, Math.min(0.85, (pointerX - win.rect.x) / win.rect.width))
      : 0.5;
  const x = Math.round(
    Math.max(0, Math.min(viewport.width - restored.width, pointerX - restored.width * ratioX))
  );
  const y = Math.round(
    Math.max(0, Math.min(getUsableHeight(viewport) - 40, pointerY - 20))
  );
  return { ...restored, x, y };
}

export function detectSnapPreviewZone(
  pointerX: number,
  pointerY: number,
  viewport: ViewportSize
): SnapZone | null {
  if (viewport.width < 768) return null;
  if (pointerX <= 18) return 'left';
  if (pointerX >= viewport.width - 18) return 'right';
  if (pointerY <= 12) return 'maximized';
  return null;
}

export function cycleWindowFocus(
  windows: WindowInstance[],
  reverse = false
): { windows: WindowInstance[]; focusedId: string | null } {
  if (windows.length === 0) return { windows, focusedId: null };
  const ordered = [...windows].sort((a, b) => b.zIndex - a.zIndex);
  if (ordered.length === 1) {
    const only = ordered[0];
    return { windows: focusWindow(windows, only.id), focusedId: only.id };
  }
  const activeId = getActiveWindowId(windows);
  const currentIdx = activeId ? ordered.findIndex((w) => w.id === activeId) : -1;
  let nextIdx: number;
  if (currentIdx === -1) {
    nextIdx = 0;
  } else if (reverse) {
    nextIdx = (currentIdx - 1 + ordered.length) % ordered.length;
  } else {
    nextIdx = (currentIdx + 1) % ordered.length;
  }
  const target = ordered[nextIdx];
  return {
    windows: focusWindow(windows, target.id),
    focusedId: target.id,
  };
}

export function reflowWindowsOnViewport(
  windows: WindowInstance[],
  viewport: ViewportSize,
  getMinBounds: (appId: AppId) => { minWidth: number; minHeight: number }
): WindowInstance[] {
  const isNarrow = viewport.width < 768;
  return windows.map((w) => {
    const { minWidth, minHeight } = getMinBounds(w.appId);
    const safeMinW = isNarrow ? Math.min(minWidth, Math.round(viewport.width * 0.92)) : minWidth;
    const safeMinH = isNarrow
      ? Math.min(minHeight, Math.round(getUsableHeight(viewport) * 0.7))
      : minHeight;
    if (w.snap === 'maximized') {
      return {
        ...w,
        rect: getSnapRect('maximized', w.restoreRect, viewport),
        restoreRect: clampWindowRect(w.restoreRect, viewport, safeMinW, safeMinH),
      };
    }
    if (w.snap === 'left' || w.snap === 'right') {
      if (isNarrow) {
        const clamped = clampWindowRect(w.restoreRect, viewport, safeMinW, safeMinH);
        return {
          ...w,
          snap: 'none',
          rect: clamped,
          restoreRect: clamped,
        };
      }
      return {
        ...w,
        rect: getSnapRect(w.snap, w.restoreRect, viewport),
        restoreRect: clampWindowRect(w.restoreRect, viewport, safeMinW, safeMinH),
      };
    }
    const clamped = clampWindowRect(w.rect, viewport, safeMinW, safeMinH);
    return {
      ...w,
      rect: clamped,
      restoreRect: clamped,
    };
  });
}

const VALID_SNAP_ZONES: SnapZone[] = ['none', 'left', 'right', 'maximized'];

export function sanitizePersistedWindows(
  raw: unknown,
  viewport: ViewportSize,
  validAppIds: ReadonlySet<string>,
  getAppMeta: (appId: AppId) => { title: string; minWidth: number; minHeight: number }
): WindowInstance[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: WindowInstance[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const w = item as Partial<WindowInstance>;
    if (typeof w.appId !== 'string' || !validAppIds.has(w.appId)) continue;
    const appId = w.appId as AppId;
    if (seen.has(appId)) continue;
    seen.add(appId);

    const meta = getAppMeta(appId);
    const snap: SnapZone =
      typeof w.snap === 'string' && VALID_SNAP_ZONES.includes(w.snap as SnapZone)
        ? (w.snap as SnapZone)
        : 'none';
    const safeRect =
      w.rect &&
      typeof w.rect.x === 'number' &&
      typeof w.rect.y === 'number' &&
      typeof w.rect.width === 'number' &&
      typeof w.rect.height === 'number'
        ? clampWindowRect(w.rect, viewport, meta.minWidth, meta.minHeight)
        : clampWindowRect({ x: 80, y: 60, width: 760, height: 500 }, viewport, meta.minWidth, meta.minHeight);

    const safeRestore =
      w.restoreRect &&
      typeof w.restoreRect.x === 'number' &&
      typeof w.restoreRect.y === 'number' &&
      typeof w.restoreRect.width === 'number' &&
      typeof w.restoreRect.height === 'number'
        ? clampWindowRect(w.restoreRect, viewport, meta.minWidth, meta.minHeight)
        : safeRect;

    const finalSnap: SnapZone =
      viewport.width < 768 && (snap === 'left' || snap === 'right') ? 'none' : snap;
    const finalRect =
      finalSnap === 'none'
        ? safeRect
        : getSnapRect(finalSnap, safeRestore, viewport);

    result.push({
      id: `win-${appId}`,
      appId,
      title: meta.title,
      rect: finalRect,
      restoreRect: safeRestore,
      isMinimized: Boolean(w.isMinimized),
      snap: finalSnap,
      zIndex: typeof w.zIndex === 'number' && Number.isFinite(w.zIndex) ? w.zIndex : 10 + result.length,
      payload:
        w.payload &&
        (typeof w.payload.initialPath === 'string' ||
          typeof w.payload.initialFolder === 'string')
          ? {
              ...(typeof w.payload.initialPath === 'string'
                ? { initialPath: w.payload.initialPath }
                : {}),
              ...(typeof w.payload.initialFolder === 'string'
                ? { initialFolder: w.payload.initialFolder }
                : {}),
            }
          : undefined,
    });
  }

  return result;
}

