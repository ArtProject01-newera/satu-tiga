import assert from 'node:assert/strict';
import test from 'node:test';
import {
  RAPID_TAP_DEFAULT_MS,
  RAPID_TAP_MAX_MS,
  RAPID_TAP_MIN_MS,
  buildPresetNodes,
  clampButtonSize,
  clampCoordPercent,
  clampDeadZone,
  clampOpacity,
  clampRapidTapIntervalMs,
  clampSensitivity,
  computeJoystickVector,
  createNodeByType,
  createStarterProfiles,
  detectKeyConflicts,
  duplicateNode,
  exportProfileJson,
  formatKeyBadge,
  getDefaultCompatibilityInfo,
  importProfileJson,
  normalizeKeyboardEventKey,
  parseCompatibilityInfoJson,
  parseDetectedInputDevicesJson,
  reorderNodeLayer,
  sanitizeKeymapProfile,
} from './keymapperEngine';

test('normalizes keyboard keys across A-Z, 0-9, F1-F12, Arrows, Modifiers, Space, Enter, Escape, Tab', () => {
  assert.equal(normalizeKeyboardEventKey({ key: 'w', code: 'KeyW' }), 'W');
  assert.equal(normalizeKeyboardEventKey({ key: '3', code: 'Digit3' }), '3');
  assert.equal(normalizeKeyboardEventKey({ key: 'F12', code: 'F12' }), 'F12');
  assert.equal(normalizeKeyboardEventKey({ key: 'ArrowUp', code: 'ArrowUp' }), 'ArrowUp');
  assert.equal(normalizeKeyboardEventKey({ key: ' ', code: 'Space' }), 'Space');
  assert.equal(normalizeKeyboardEventKey({ key: 'Shift', code: 'ShiftLeft' }), 'Shift');
  assert.equal(normalizeKeyboardEventKey({ key: 'Control', code: 'ControlRight' }), 'Ctrl');
  assert.equal(normalizeKeyboardEventKey({ key: 'Alt', code: 'AltLeft' }), 'Alt');
  assert.equal(normalizeKeyboardEventKey({ key: 'Enter', code: 'Enter' }), 'Enter');
  assert.equal(normalizeKeyboardEventKey({ key: 'Escape', code: 'Escape' }), 'Escape');
  assert.equal(normalizeKeyboardEventKey({ key: 'Tab', code: 'Tab' }), 'Tab');
});

test('formats key badges cleanly including mouse buttons and arrows', () => {
  assert.equal(formatKeyBadge('MouseLeft'), 'LMB');
  assert.equal(formatKeyBadge('MouseRight'), 'RMB');
  assert.equal(formatKeyBadge('MouseMiddle'), 'MMB');
  assert.equal(formatKeyBadge('ArrowUp'), '↑');
  assert.equal(formatKeyBadge('ScrollDown'), 'SCR↓');
  assert.equal(formatKeyBadge('Escape'), 'Esc');
});

test('builds editable presets for fps, moba, rpg, racing, and custom modes', () => {
  const fps = buildPresetNodes('fps');
  assert.ok(fps.some((n) => n.type === 'wasd'));
  assert.ok(fps.some((n) => n.type === 'mouse'));

  const moba = buildPresetNodes('moba');
  assert.ok(moba.some((n) => n.type === 'joystick'));

  const rpg = buildPresetNodes('rpg');
  assert.ok(rpg.some((n) => n.type === 'scroll'));

  const racing = buildPresetNodes('racing');
  assert.ok(racing.filter((n) => n.type === 'hold').length >= 3);

  const custom = buildPresetNodes('custom');
  assert.ok(custom.length >= 1);
});

test('provides 5 editable starter game profiles marked as templates', () => {
  const starters = createStarterProfiles();
  assert.deepEqual(
    starters.map((p) => p.gameName),
    ['Minecraft', 'Roblox', 'Mobile Legends', 'PUBG Mobile', 'Genshin Impact']
  );
  for (const p of starters) {
    assert.equal(p.isTemplate, true);
    assert.ok(p.nodes.length > 0);
  }
});

test('detects key binding conflicts across tap, action, hold, and WASD directions', () => {
  const wasd = createNodeByType('wasd', 0);
  const conflictAction = { ...createNodeByType('action', 1), label: 'Dash', keyBinding: 'W' };
  const dupA = { ...createNodeByType('tap', 2), label: 'Fire A', keyBinding: 'Space' };
  const dupB = { ...createNodeByType('tap', 3), label: 'Jump B', keyBinding: 'Space' };

  const conflicts = detectKeyConflicts([wasd, conflictAction, dupA, dupB]);
  assert.deepEqual(
    conflicts.map((c) => c.key).sort(),
    ['Space', 'W']
  );
});

test('clamps drag coordinates, button sizes, and opacity within safe bounds', () => {
  assert.equal(clampCoordPercent(-10), 4);
  assert.equal(clampCoordPercent(120), 96);
  assert.equal(clampCoordPercent(42.56), 42.6);
  assert.equal(clampButtonSize(10), 32);
  assert.equal(clampButtonSize(300), 148);
  assert.equal(clampOpacity(0.05), 0.2);
  assert.equal(clampOpacity(1.5), 1);
});

test('reorders node layer order and duplicates nodes without overlapping identically', () => {
  const a = { ...createNodeByType('tap', 0), id: 'a', layerOrder: 1, xPercent: 40, yPercent: 50 };
  const b = { ...createNodeByType('tap', 1), id: 'b', layerOrder: 2, xPercent: 60, yPercent: 50 };

  const moved = reorderNodeLayer([a, b], 'a', 'up');
  assert.equal(moved.find((n) => n.id === 'a')?.layerOrder, 2);
  assert.equal(moved.find((n) => n.id === 'b')?.layerOrder, 1);

  const copy = duplicateNode(a, 3);
  assert.notEqual(copy.id, 'a');
  assert.equal(copy.xPercent, 44);
  assert.equal(copy.yPercent, 54);
  assert.equal(copy.layerOrder, 3);
});

test('exports and imports valid profile JSON and rejects malformed payloads', () => {
  const starter = createStarterProfiles()[0];
  const json = exportProfileJson(starter);
  const imported = importProfileJson(json);
  assert.equal(imported.ok, true);
  if (imported.ok) {
    assert.equal(imported.profile.gameName, starter.gameName);
    assert.equal(imported.profile.isTemplate, false);
    assert.equal(imported.profile.nodes.length, starter.nodes.length);
  }

  assert.equal(importProfileJson('{not valid json').ok, false);
  assert.equal(importProfileJson(JSON.stringify({ profile: { gameName: '' } })).ok, false);
});

test('sanitizes untrusted profile objects safely', () => {
  const clean = sanitizeKeymapProfile({
    id: 'p1',
    gameName: 'Test Game',
    presetMode: 'invalid-preset',
    nodes: [
      {
        id: 'n1',
        type: 'tap',
        label: 'Jump',
        keyBinding: 'Space',
        xPercent: 999,
        yPercent: -50,
        sizePx: 4,
        opacity: 2,
        colorHex: 'not-a-color',
      },
      null,
    ],
  });
  assert.ok(clean);
  assert.equal(clean.presetMode, 'custom');
  assert.equal(clean.nodes.length, 1);
  assert.equal(clean.nodes[0].xPercent, 96);
  assert.equal(clean.nodes[0].yPercent, 4);
  assert.equal(clean.nodes[0].sizePx, 32);
  assert.equal(clean.nodes[0].opacity, 1);
  assert.equal(clean.nodes[0].colorHex, '#a855f7');
});

test('parses real detected input devices JSON without inventing fake devices', () => {
  assert.deepEqual(parseDetectedInputDevicesJson('[]'), []);
  assert.deepEqual(parseDetectedInputDevicesJson('broken'), []);

  const devices = parseDetectedInputDevicesJson(
    JSON.stringify([
      {
        id: 7,
        descriptor: 'usb-kb-1',
        name: 'USB Gaming Keyboard',
        deviceType: 'keyboard',
        transport: 'USB OTG',
        connected: true,
        isExternal: true,
        supportedInputs: ['key_down', 'key_up'],
      },
    ])
  );
  assert.equal(devices.length, 1);
  assert.equal(devices[0].name, 'USB Gaming Keyboard');
  assert.equal(devices[0].transport, 'USB OTG');
});

test('creates rapid_tap node and clamps interval safely to [40, 1000] ms', () => {
  const rapid = createNodeByType('rapid_tap', 0);
  assert.equal(rapid.type, 'rapid_tap');
  assert.equal(rapid.keyBinding, 'J');
  assert.equal(rapid.rapidTapIntervalMs, RAPID_TAP_DEFAULT_MS);
  assert.equal(clampRapidTapIntervalMs(5), RAPID_TAP_MIN_MS);
  assert.equal(clampRapidTapIntervalMs(5000), RAPID_TAP_MAX_MS);
  assert.equal(clampRapidTapIntervalMs(250), 250);
});

test('computes normalized analog joystick vector with dead zone and sensitivity', () => {
  assert.equal(clampDeadZone(0.001), 0.05);
  assert.equal(clampDeadZone(0.9), 0.45);
  assert.equal(clampSensitivity(0.05), 0.3);
  assert.equal(clampSensitivity(10), 2.5);

  const stick = { ...createNodeByType('joystick', 0), deadZone: 0.15, sensitivity: 1.0 };

  const idle = computeJoystickVector(stick, new Set());
  assert.equal(idle.active, false);
  assert.equal(idle.magnitude, 0);

  const up = computeJoystickVector(stick, new Set(['W']));
  assert.equal(up.active, true);
  assert.ok(up.y < -0.95);
  assert.equal(up.x, 0);

  const diag = computeJoystickVector(stick, new Set(['W', 'D']));
  assert.equal(diag.active, true);
  assert.ok(diag.x > 0.65 && diag.x < 0.75);
  assert.ok(diag.y < -0.65 && diag.y > -0.75);
  assert.ok(Math.abs(Math.hypot(diag.x, diag.y) - 1) < 0.01);
});

test('preserves and sanitizes orientation, lockButtons, rapidTapIntervalMs, and per-node lock', () => {
  const clean = sanitizeKeymapProfile({
    id: 'octo-1',
    gameName: 'Octopus Test',
    presetMode: 'fps',
    settings: {
      lockButtons: true,
      orientation: 'portrait',
    },
    nodes: [
      {
        id: 'rt1',
        type: 'rapid_tap',
        label: 'Fire',
        keyBinding: 'J',
        xPercent: 80,
        yPercent: 70,
        sizePx: 54,
        opacity: 0.9,
        colorHex: '#f59e0b',
        rapidTapIntervalMs: 10,
        locked: true,
      },
      {
        id: 'joy1',
        type: 'joystick',
        label: 'Stick',
        keyBinding: 'WASD',
        xPercent: 20,
        yPercent: 70,
        sizePx: 56,
        opacity: 0.9,
        colorHex: '#6366f1',
        deadZone: 0.8,
        sensitivity: 4.5,
      },
    ],
  });
  assert.ok(clean);
  assert.equal(clean.settings.lockButtons, true);
  assert.equal(clean.settings.orientation, 'portrait');
  assert.equal(clean.nodes[0].rapidTapIntervalMs, RAPID_TAP_MIN_MS);
  assert.equal(clean.nodes[0].locked, true);
  assert.equal(clean.nodes[1].deadZone, 0.45);
  assert.equal(clean.nodes[1].sensitivity, 2.5);
});

test('parses Android compatibility JSON from Kotlin (androidRelease) and falls back safely', () => {
  const fallback = parseCompatibilityInfoJson('invalid-json');
  assert.deepEqual(fallback, getDefaultCompatibilityInfo());

  const parsed = parseCompatibilityInfoJson(
    JSON.stringify({
      androidRelease: '14',
      sdkInt: 34,
      overlaySupported: true,
      overlayPermissionGranted: true,
      gestureDispatchSupported: true,
      continuousHoldSupported: true,
      accessibilityEnabled: false,
      rootRequired: false,
      architectureNote: 'Android 14 OK',
    })
  );
  assert.equal(parsed.androidVersion, 'Android 14');
  assert.equal(parsed.sdkInt, 34);
  assert.equal(parsed.overlayPermissionGranted, true);
  assert.equal(parsed.continuousHoldSupported, true);
  assert.equal(parsed.accessibilityEnabled, false);
  assert.equal(parsed.rootRequired, false);
  assert.equal(parsed.isNativeAndroid, true);
});

