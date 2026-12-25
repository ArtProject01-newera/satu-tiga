import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_DISPLAY_SCALE,
  DISPLAY_SCALE_PRESETS,
  clampWindowRect,
  closeWindow,
  cycleWindowFocus,
  detectSnapPreviewZone,
  focusWindow,
  getActiveWindowId,
  getLogicalViewport,
  getWindowLifecycleState,
  moveDesktopIcon,
  moveWindow,
  normalizeDisplayScale,
  openOrFocusWindow,
  reflowWindowsOnViewport,
  resizeWindow,
  resizeWindowFromEdge,
  restoreWindow,
  sanitizePersistedWindows,
  snapIconToGrid,
  snapWindow,
  toggleMaximizeWindow,
  toggleTaskbarWindow,
  unmaximizeForDrag,
} from './windowManager';

const desktopViewport = { width: 1440, height: 900 };

test('openOrFocusWindow creates centered window and focuses existing instance', () => {
  let wins = openOrFocusWindow(
    [],
    {
      appId: 'files',
      title: 'File Manager',
      defaultWidth: 920,
      defaultHeight: 580,
      minWidth: 520,
      minHeight: 360,
    },
    desktopViewport
  );
  assert.equal(wins.length, 1);
  assert.equal(wins[0].appId, 'files');
  assert.equal(getActiveWindowId(wins), 'win-files');

  wins = openOrFocusWindow(
    wins,
    {
      appId: 'runtime',
      title: 'Runtime Manager',
      defaultWidth: 860,
      defaultHeight: 560,
      minWidth: 520,
      minHeight: 360,
    },
    desktopViewport
  );
  assert.equal(wins.length, 2);
  assert.equal(getActiveWindowId(wins), 'win-runtime');

  wins = focusWindow(wins, 'win-files');
  assert.equal(getActiveWindowId(wins), 'win-files');
});

test('toggleTaskbarWindow minimizes active window and restores minimized window', () => {
  let wins = openOrFocusWindow(
    [],
    {
      appId: 'gpu',
      title: 'GPU Inspector',
      defaultWidth: 720,
      defaultHeight: 500,
      minWidth: 420,
      minHeight: 320,
    },
    desktopViewport
  );
  wins = toggleTaskbarWindow(wins, 'win-gpu');
  assert.equal(wins[0].isMinimized, true);
  assert.equal(getActiveWindowId(wins), null);

  wins = toggleTaskbarWindow(wins, 'win-gpu');
  assert.equal(wins[0].isMinimized, false);
  assert.equal(getActiveWindowId(wins), 'win-gpu');
});

test('toggleMaximizeWindow and snapWindow preserve restoreRect', () => {
  let wins = openOrFocusWindow(
    [],
    {
      appId: 'settings',
      title: 'Settings',
      defaultWidth: 760,
      defaultHeight: 520,
      minWidth: 480,
      minHeight: 360,
    },
    desktopViewport
  );
  const original = { ...wins[0].rect };

  wins = toggleMaximizeWindow(wins, 'win-settings', desktopViewport);
  assert.equal(wins[0].snap, 'maximized');
  assert.equal(wins[0].rect.width, 1440);
  assert.equal(wins[0].rect.height, 900 - 48);

  wins = toggleMaximizeWindow(wins, 'win-settings', desktopViewport);
  assert.equal(wins[0].snap, 'none');
  assert.deepEqual(wins[0].rect, original);

  wins = snapWindow(wins, 'win-settings', 'left', desktopViewport);
  assert.equal(wins[0].snap, 'left');
  assert.equal(wins[0].rect.width, 720);
});

test('moveWindow, resizeWindow, clampWindowRect, and closeWindow enforce bounds', () => {
  const clamped = clampWindowRect(
    { x: -100, y: -50, width: 2000, height: 1500 },
    desktopViewport
  );
  assert.equal(clamped.x, 0);
  assert.equal(clamped.y, 0);
  assert.equal(clamped.width, 1440);
  assert.equal(clamped.height, 852);

  let wins = openOrFocusWindow(
    [],
    {
      appId: 'apk',
      title: 'APK Manager',
      defaultWidth: 700,
      defaultHeight: 500,
      minWidth: 420,
      minHeight: 320,
    },
    desktopViewport
  );
  wins = moveWindow(wins, 'win-apk', 120, 80, desktopViewport);
  assert.equal(wins[0].rect.x, 120);
  assert.equal(wins[0].rect.y, 80);

  wins = resizeWindow(
    wins,
    'win-apk',
    { x: 120, y: 80, width: 200, height: 100 },
    desktopViewport,
    420,
    320
  );
  assert.equal(wins[0].rect.width, 420);
  assert.equal(wins[0].rect.height, 320);

  wins = closeWindow(wins, 'win-apk');
  assert.equal(wins.length, 0);
});

test('desktop icon grid snap and swap work cleanly', () => {
  const cell = snapIconToGrid(120, 230, desktopViewport);
  assert.equal(cell.col, 1);
  assert.equal(cell.row, 2);

  const moved = moveDesktopIcon(
    [
      { appId: 'files', col: 0, row: 0 },
      { appId: 'runtime', col: 0, row: 1 },
    ],
    'files',
    0,
    1
  );
  assert.deepEqual(moved.find((p) => p.appId === 'files'), { appId: 'files', col: 0, row: 1 });
  assert.deepEqual(moved.find((p) => p.appId === 'runtime'), { appId: 'runtime', col: 0, row: 0 });
});

test('Stage 3 resizeWindowFromEdge handles north-west resizing and keeps right/bottom anchored', () => {
  let wins = openOrFocusWindow(
    [],
    {
      appId: 'files',
      title: 'Files',
      defaultWidth: 700,
      defaultHeight: 500,
      minWidth: 480,
      minHeight: 340,
    },
    desktopViewport
  );
  wins = moveWindow(wins, 'win-files', 200, 150, desktopViewport);
  const origin = { ...wins[0].rect };

  wins = resizeWindowFromEdge(wins, 'win-files', 'nw', origin, -60, -50, desktopViewport, 480, 340);
  assert.equal(wins[0].rect.x, 140);
  assert.equal(wins[0].rect.y, 100);
  assert.equal(wins[0].rect.width, 760);
  assert.equal(wins[0].rect.height, 550);

  // Respect min bounds when shrinking past minWidth/minHeight
  wins = resizeWindowFromEdge(wins, 'win-files', 'nw', origin, 500, 500, desktopViewport, 480, 340);
  assert.equal(wins[0].rect.width, 480);
  assert.equal(wins[0].rect.height, 340);
  assert.equal(wins[0].rect.x + wins[0].rect.width, origin.x + origin.width);
  assert.equal(wins[0].rect.y + wins[0].rect.height, origin.y + origin.height);
});

test('Stage 3 cycleWindowFocus, restoreWindow, snap preview, drag-unmaximize, and lifecycle state', () => {
  let wins = openOrFocusWindow(
    [],
    { appId: 'files', title: 'Files', defaultWidth: 700, defaultHeight: 480, minWidth: 480, minHeight: 340 },
    desktopViewport
  );
  wins = openOrFocusWindow(
    wins,
    { appId: 'runtime', title: 'Runtime', defaultWidth: 700, defaultHeight: 480, minWidth: 480, minHeight: 340 },
    desktopViewport
  );
  wins = openOrFocusWindow(
    wins,
    { appId: 'apk', title: 'APK', defaultWidth: 700, defaultHeight: 480, minWidth: 480, minHeight: 340 },
    desktopViewport
  );

  // Active is win-apk; forward cycle goes to next z-order (win-runtime)
  const cycled = cycleWindowFocus(wins, false);
  assert.equal(cycled.focusedId, 'win-runtime');
  assert.equal(getActiveWindowId(cycled.windows), 'win-runtime');

  assert.equal(detectSnapPreviewZone(5, 300, desktopViewport), 'left');
  assert.equal(detectSnapPreviewZone(1430, 300, desktopViewport), 'right');
  assert.equal(detectSnapPreviewZone(700, 4, desktopViewport), 'maximized');
  assert.equal(detectSnapPreviewZone(700, 400, desktopViewport), null);
  assert.equal(detectSnapPreviewZone(5, 300, { width: 390, height: 844 }), null);

  const maximized = toggleMaximizeWindow(cycled.windows, 'win-runtime', desktopViewport);
  const maxWin = maximized.find((w) => w.id === 'win-runtime')!;
  const unmax = unmaximizeForDrag(maxWin, 720, 10, desktopViewport);
  assert.ok(unmax.width < 1440);
  assert.equal(unmax.y, 0);

  const restored = restoreWindow(maximized, 'win-runtime', desktopViewport);
  assert.equal(restored.find((w) => w.id === 'win-runtime')?.snap, 'none');

  const rtWin = restored.find((w) => w.id === 'win-runtime')!;
  const filesWin = restored.find((w) => w.id === 'win-files')!;
  assert.equal(getWindowLifecycleState(rtWin, 'win-runtime', true), 'resumed');
  assert.equal(getWindowLifecycleState(filesWin, 'win-runtime', true), 'paused');
  assert.equal(getWindowLifecycleState(rtWin, 'win-runtime', false), 'paused');
  assert.equal(getWindowLifecycleState({ ...rtWin, isMinimized: true }, 'win-runtime', true), 'minimized');
});

test('Stage 3 sanitizePersistedWindows and reflowWindowsOnViewport keep multi-window state safe', () => {
  const valid = new Set(['files', 'gpu', 'settings']);
  const metaMap = (appId: string) => ({
    title: appId.toUpperCase(),
    minWidth: 420,
    minHeight: 300,
  });

  const hydrated = sanitizePersistedWindows(
    [
      {
        appId: 'files',
        rect: { x: -400, y: -100, width: 800, height: 500 },
        restoreRect: { x: 100, y: 100, width: 800, height: 500 },
        snap: 'left',
        isMinimized: false,
        zIndex: 12,
      },
      { appId: 'unknown_app', rect: { x: 0, y: 0, width: 400, height: 400 } },
      { appId: 'files', rect: { x: 10, y: 10, width: 400, height: 400 } }, // duplicate ignored
    ],
    desktopViewport,
    valid,
    metaMap
  );

  assert.equal(hydrated.length, 1);
  assert.equal(hydrated[0].id, 'win-files');
  assert.equal(hydrated[0].rect.width, 720);
  assert.equal(hydrated[0].snap, 'left');

  const mobileReflowed = reflowWindowsOnViewport(hydrated, { width: 390, height: 844 }, () => ({
    minWidth: 420,
    minHeight: 300,
  }));
  // Narrow screens convert left/right split into floating mode so desktop & taskbar stay visible
  assert.equal(mobileReflowed[0].snap, 'none');
  assert.ok(mobileReflowed[0].rect.width <= 390);
  assert.ok(mobileReflowed[0].rect.height <= 844 - 48);
});

test('portrait Android phone supports multiple true floating windows, drag, resize, minimize, maximize, restore, rotation, and close', () => {
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };

  let wins = openOrFocusWindow(
    [],
    {
      appId: 'thispc',
      title: 'This PC',
      defaultWidth: 860,
      defaultHeight: 540,
      minWidth: 480,
      minHeight: 340,
    },
    portrait
  );
  wins = openOrFocusWindow(
    wins,
    {
      appId: 'browser',
      title: 'NEXORA Browser',
      defaultWidth: 880,
      defaultHeight: 560,
      minWidth: 480,
      minHeight: 340,
    },
    portrait
  );

  // Two simultaneous floating windows (not forced fullscreen)
  assert.equal(wins.length, 2);
  assert.equal(wins[0].snap, 'none');
  assert.equal(wins[1].snap, 'none');
  assert.ok(wins[0].rect.width < portrait.width, 'floating window must leave desktop visible horizontally');
  assert.ok(wins[0].rect.height < portrait.height - 48, 'floating window must leave taskbar & desktop visible vertically');
  assert.equal(getActiveWindowId(wins), 'win-browser');

  // Switch focus via taskbar to This PC
  wins = toggleTaskbarWindow(wins, 'win-thispc');
  assert.equal(getActiveWindowId(wins), 'win-thispc');

  // Drag and resize on portrait screen
  wins = moveWindow(wins, 'win-thispc', 8, 24, portrait);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.x, 8);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.y, 24);

  const origin = { ...wins.find((w) => w.id === 'win-thispc')!.rect };
  wins = resizeWindowFromEdge(wins, 'win-thispc', 'se', origin, -40, -60, portrait, 240, 200);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.width, origin.width - 40);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.height, origin.height - 60);

  // Minimize returns focus to remaining window, restore brings it back
  wins = toggleTaskbarWindow(wins, 'win-thispc');
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.isMinimized, true);
  assert.equal(getActiveWindowId(wins), 'win-browser');
  wins = toggleTaskbarWindow(wins, 'win-thispc');
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.isMinimized, false);
  assert.equal(getActiveWindowId(wins), 'win-thispc');

  // Maximize fills desktop area above taskbar; toggle restores floating rect
  wins = toggleMaximizeWindow(wins, 'win-thispc', portrait);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.snap, 'maximized');
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.width, portrait.width);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.rect.height, portrait.height - 48);
  wins = toggleMaximizeWindow(wins, 'win-thispc', portrait);
  assert.equal(wins.find((w) => w.id === 'win-thispc')?.snap, 'none');

  // Rotation to landscape and back clamps floating windows cleanly inside viewport
  wins = reflowWindowsOnViewport(wins, landscape, () => ({ minWidth: 480, minHeight: 340 }));
  for (const w of wins) {
    assert.equal(w.snap, 'none');
    assert.ok(w.rect.x + w.rect.width <= landscape.width);
    assert.ok(w.rect.y + w.rect.height <= landscape.height - 48);
  }
  wins = reflowWindowsOnViewport(wins, portrait, () => ({ minWidth: 480, minHeight: 340 }));
  for (const w of wins) {
    assert.equal(w.snap, 'none');
    assert.ok(w.rect.x + w.rect.width <= portrait.width);
    assert.ok(w.rect.y + w.rect.height <= portrait.height - 48);
  }

  // Close windows
  wins = closeWindow(wins, 'win-thispc');
  assert.equal(wins.length, 1);
  wins = closeWindow(wins, 'win-browser');
  assert.equal(wins.length, 0);
});

test('display scale defaults to 75%, exposes required presets, and computes logical landscape viewport', () => {
  assert.equal(DEFAULT_DISPLAY_SCALE, 0.75);
  assert.deepEqual([...DISPLAY_SCALE_PRESETS], [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1, 1.1, 1.25]);
  assert.equal(normalizeDisplayScale(undefined), 0.75);
  assert.equal(normalizeDisplayScale(Number.NaN), 0.75);
  assert.equal(normalizeDisplayScale(0.2), 0.5);
  assert.equal(normalizeDisplayScale(2), 1.25);
  assert.equal(normalizeDisplayScale(1), 1);
  assert.equal(normalizeDisplayScale(0.75), 0.75);

  const physicalLandscape = { width: 960, height: 432 };
  const logicalAt75 = getLogicalViewport(physicalLandscape, 0.75);
  assert.equal(logicalAt75.width, 1280);
  assert.equal(logicalAt75.height, 576);

  const logicalAt100 = getLogicalViewport(physicalLandscape, 1);
  assert.equal(logicalAt100.width, 960);
  assert.equal(logicalAt100.height, 432);

  // Opening floating windows at 75% scale uses spacious 1280x576 logical desktop
  const wins = openOrFocusWindow(
    [],
    {
      appId: 'thispc',
      title: 'This PC',
      defaultWidth: 860,
      defaultHeight: 500,
      minWidth: 480,
      minHeight: 340,
    },
    logicalAt75
  );
  assert.equal(wins[0].snap, 'none');
  assert.ok(wins[0].rect.x + wins[0].rect.width <= logicalAt75.width);
  assert.ok(wins[0].rect.y + wins[0].rect.height <= logicalAt75.height - 48);
});

