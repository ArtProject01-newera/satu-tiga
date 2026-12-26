import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyAnalogTransform,
  clampOverlayCoord,
  createDefaultGamepadProfiles,
  detectActiveCombos,
  getGamepadCapabilities,
  identifyControllerModel,
  parseNativeGamepadsJson,
  validateGamepadProfile,
  type ControllerInputKey,
} from './gamepadEngine';

test('identifies PS4 DualShock 4, PS5 DualSense, Xbox Wireless/Wired, and generic gamepads accurately', () => {
  const ds5 = identifyControllerModel('Sony Interactive Entertainment Wireless Controller', 0x054c, 0x0ce6);
  assert.equal(ds5.modelFamily, 'PlayStation DualSense (PS5)');
  assert.equal(ds5.glyphLayout, 'playstation');

  const ds4 = identifyControllerModel('Sony Wireless Controller', 0x054c, 0x09cc);
  assert.equal(ds4.modelFamily, 'PlayStation DualShock 4 (PS4)');
  assert.equal(ds4.glyphLayout, 'playstation');

  const xboxW = identifyControllerModel('Xbox Wireless Controller', 0x045e, 0x0b13);
  assert.equal(xboxW.modelFamily, 'Xbox Wireless Controller');
  assert.equal(xboxW.glyphLayout, 'xbox');

  const xboxWired = identifyControllerModel('Microsoft X-Box One Pad', 0x045e, 0x02ea);
  assert.equal(xboxWired.modelFamily, 'Xbox Wired Controller');
  assert.equal(xboxWired.glyphLayout, 'xbox');

  const generic = identifyControllerModel('8BitDo Pro 2 Bluetooth');
  assert.equal(generic.modelFamily, 'Generic Bluetooth / USB Gamepad');
  assert.equal(generic.glyphLayout, 'xbox');
});

test('applyAnalogTransform applies radial deadzone, sensitivity scaling, clamping, and X/Y inversion', () => {
  const inside = applyAnalogTransform(0.05, 0.08, 0.15, 1.2);
  assert.equal(inside.inDeadzone, true);
  assert.equal(inside.x, 0);
  assert.equal(inside.y, 0);

  const outside = applyAnalogTransform(0.6, 0, 0.2, 1.0);
  assert.equal(outside.inDeadzone, false);
  assert.equal(outside.x, 0.5);
  assert.equal(outside.y, 0);

  const inverted = applyAnalogTransform(0.8, -0.5, 0.1, 1.5, true, true);
  assert.ok(inverted.x < 0);
  assert.ok(inverted.y > 0);
  assert.ok(inverted.magnitude <= 1);
});

test('detectActiveCombos triggers only when every combo button is held simultaneously', () => {
  const profiles = createDefaultGamepadProfiles();
  const ff = profiles.find((p) => p.id === 'free-fire')!;
  const single = new Set<ControllerInputKey>(['L1']);
  assert.deepEqual(detectActiveCombos(single, ff.mappings), []);

  const combo = new Set<ControllerInputKey>(['L1', 'R1']);
  assert.deepEqual(detectActiveCombos(combo, ff.mappings), ['skill']);
});

test('default profiles include all 6 requested games with valid bounded coordinates', () => {
  const profiles = createDefaultGamepadProfiles();
  const ids = profiles.map((p) => p.id);
  assert.deepEqual(ids, [
    'free-fire',
    'pubg-mobile',
    'mobile-legends',
    'minecraft',
    'emulator-games',
    'custom',
  ]);
  for (const p of profiles) {
    assert.ok(p.mappings.length >= 3, `${p.id} must have starter mappings`);
    for (const m of p.mappings) {
      assert.ok(m.xPercent >= 4 && m.xPercent <= 96);
      assert.ok(m.yPercent >= 4 && m.yPercent <= 96);
    }
  }
  assert.equal(clampOverlayCoord(-20), 4);
  assert.equal(clampOverlayCoord(150), 96);
});

test('validateGamepadProfile sanitizes corrupted inputs and native parser handles Android battery info', () => {
  assert.equal(validateGamepadProfile(null), null);
  assert.equal(validateGamepadProfile({ id: '', name: 'Bad' }), null);

  const clean = validateGamepadProfile({
    id: 'test-p',
    name: 'Test',
    analogDeadzone: 99,
    analogSensitivity: 0.01,
    mappings: [{ id: 'b1', label: 'Jump', inputKey: 'BTN_A', xPercent: 120, yPercent: -5, sizeDp: 500, opacity: 2 }],
  });
  assert.ok(clean);
  assert.equal(clean.analogDeadzone, 0.5);
  assert.equal(clean.analogSensitivity, 0.25);
  assert.equal(clean.mappings[0].xPercent, 96);
  assert.equal(clean.mappings[0].yPercent, 4);
  assert.equal(clean.mappings[0].sizeDp, 128);
  assert.equal(clean.mappings[0].opacity, 1);

  const devices = parseNativeGamepadsJson(
    JSON.stringify([
      {
        id: 12,
        descriptor: 'bt-ps5-01',
        name: 'DualSense Wireless Controller',
        vendorId: 0x054c,
        productId: 0x0ce6,
        connectionType: 'Bluetooth / External',
        batteryPercent: 84,
      },
    ])
  );
  assert.equal(devices.length, 1);
  assert.equal(devices[0].modelFamily, 'PlayStation DualSense (PS5)');
  assert.equal(devices[0].batteryPercent, 84);
  assert.equal(devices[0].source, 'android_native');

  const caps = getGamepadCapabilities();
  assert.equal(caps.crossAppTouchInjectionSupported, false);
});
