export type ControllerGlyphLayout = 'xbox' | 'playstation';

export type ControllerInputKey =
  | 'BTN_A'
  | 'BTN_B'
  | 'BTN_X'
  | 'BTN_Y'
  | 'L1'
  | 'R1'
  | 'L2'
  | 'R2'
  | 'L3'
  | 'R3'
  | 'START'
  | 'SELECT'
  | 'HOME'
  | 'DPAD_UP'
  | 'DPAD_DOWN'
  | 'DPAD_LEFT'
  | 'DPAD_RIGHT'
  | 'LEFT_STICK'
  | 'RIGHT_STICK';

export interface GamepadButtonDescriptor {
  key: ControllerInputKey;
  xboxLabel: string;
  psLabel: string;
  group: 'face' | 'shoulder' | 'dpad' | 'system' | 'stick';
}

export const CONTROLLER_BUTTONS: GamepadButtonDescriptor[] = [
  { key: 'BTN_A', xboxLabel: 'A', psLabel: 'Cross (✕)', group: 'face' },
  { key: 'BTN_B', xboxLabel: 'B', psLabel: 'Circle (○)', group: 'face' },
  { key: 'BTN_X', xboxLabel: 'X', psLabel: 'Square (□)', group: 'face' },
  { key: 'BTN_Y', xboxLabel: 'Y', psLabel: 'Triangle (△)', group: 'face' },
  { key: 'L1', xboxLabel: 'LB / L1', psLabel: 'L1', group: 'shoulder' },
  { key: 'R1', xboxLabel: 'RB / R1', psLabel: 'R1', group: 'shoulder' },
  { key: 'L2', xboxLabel: 'LT / L2', psLabel: 'L2', group: 'shoulder' },
  { key: 'R2', xboxLabel: 'RT / R2', psLabel: 'R2', group: 'shoulder' },
  { key: 'L3', xboxLabel: 'L3', psLabel: 'L3', group: 'stick' },
  { key: 'R3', xboxLabel: 'R3', psLabel: 'R3', group: 'stick' },
  { key: 'DPAD_UP', xboxLabel: 'D-Pad Up', psLabel: 'D-Pad Up', group: 'dpad' },
  { key: 'DPAD_DOWN', xboxLabel: 'D-Pad Down', psLabel: 'D-Pad Down', group: 'dpad' },
  { key: 'DPAD_LEFT', xboxLabel: 'D-Pad Left', psLabel: 'D-Pad Left', group: 'dpad' },
  { key: 'DPAD_RIGHT', xboxLabel: 'D-Pad Right', psLabel: 'D-Pad Right', group: 'dpad' },
  { key: 'START', xboxLabel: 'Menu / Start', psLabel: 'Options', group: 'system' },
  { key: 'SELECT', xboxLabel: 'View / Select', psLabel: 'Share / Create', group: 'system' },
  { key: 'HOME', xboxLabel: 'Xbox / Guide', psLabel: 'PS Button', group: 'system' },
  { key: 'LEFT_STICK', xboxLabel: 'Left Stick', psLabel: 'Left Stick', group: 'stick' },
  { key: 'RIGHT_STICK', xboxLabel: 'Right Stick', psLabel: 'Right Stick', group: 'stick' },
];

export const STANDARD_GAMEPAD_INDEX_MAP: Record<number, ControllerInputKey> = {
  0: 'BTN_A',
  1: 'BTN_B',
  2: 'BTN_X',
  3: 'BTN_Y',
  4: 'L1',
  5: 'R1',
  6: 'L2',
  7: 'R2',
  8: 'SELECT',
  9: 'START',
  10: 'L3',
  11: 'R3',
  12: 'DPAD_UP',
  13: 'DPAD_DOWN',
  14: 'DPAD_LEFT',
  15: 'DPAD_RIGHT',
  16: 'HOME',
};

export const KEYBOARD_TEST_KEY_MAP: Record<string, ControllerInputKey> = {
  KeyJ: 'BTN_A',
  KeyK: 'BTN_B',
  KeyU: 'BTN_X',
  KeyI: 'BTN_Y',
  KeyQ: 'L1',
  KeyE: 'R1',
  Digit1: 'L2',
  Digit3: 'R2',
  KeyZ: 'L3',
  KeyC: 'R3',
  ArrowUp: 'DPAD_UP',
  ArrowDown: 'DPAD_DOWN',
  ArrowLeft: 'DPAD_LEFT',
  ArrowRight: 'DPAD_RIGHT',
  Enter: 'START',
  Backspace: 'SELECT',
};

export interface GamepadButtonMapping {
  id: string;
  label: string;
  inputKey: ControllerInputKey;
  comboKeys: ControllerInputKey[];
  xPercent: number;
  yPercent: number;
  sizeDp: number;
  opacity: number;
  isAnalog: boolean;
}

export interface GamepadProfile {
  id: string;
  name: string;
  targetPackage: string | null;
  description: string;
  glyphLayout: ControllerGlyphLayout;
  analogDeadzone: number;
  analogSensitivity: number;
  invertLeftX: boolean;
  invertLeftY: boolean;
  invertRightX: boolean;
  invertRightY: boolean;
  overlayOpacity: number;
  deviceKey: string | null;
  mappings: GamepadButtonMapping[];
}

export interface ConnectedGamepadInfo {
  id: string;
  name: string;
  vendorId: number | null;
  productId: number | null;
  modelFamily: string;
  glyphLayout: ControllerGlyphLayout;
  connectionType: 'Bluetooth / Wireless' | 'USB / OTG' | 'Web Gamepad API' | 'Internal / Keyboard';
  batteryPercent: number | null;
  connected: boolean;
  source: 'android_native' | 'web_gamepad';
}

export interface GamepadCapabilities {
  runtime: 'android_native' | 'web_preview';
  apiLevel: number | null;
  supportsInputDeviceApi: boolean;
  supportsBatteryStateApi: boolean;
  supportsRumbleManagerApi: boolean;
  canDrawOverlays: boolean;
  crossAppTouchInjectionSupported: false;
  androidCompatibilityRange: string;
  limitationNotice: string;
}

export interface GamingPerformanceSettings {
  performanceMode: 'balanced' | 'low-latency' | 'battery-saver';
  disconnectNotification: boolean;
  autoSwitchProfileByDevice: boolean;
  hapticFeedback: boolean;
}

export interface AnalogVector {
  x: number;
  y: number;
  magnitude: number;
  inDeadzone: boolean;
}

const STORAGE_PROFILES_KEY = 'nexora.gamepad.profiles.v1';
const STORAGE_ACTIVE_PROFILE_KEY = 'nexora.gamepad.activeProfile.v1';
const STORAGE_DEVICE_MAP_KEY = 'nexora.gamepad.deviceMap.v1';
const STORAGE_PERF_KEY = 'nexora.gamepad.perf.v1';

export const DEFAULT_GAMING_PERF: GamingPerformanceSettings = {
  performanceMode: 'low-latency',
  disconnectNotification: true,
  autoSwitchProfileByDevice: true,
  hapticFeedback: true,
};

export function createDefaultGamepadProfiles(): GamepadProfile[] {
  return [
    {
      id: 'free-fire',
      name: 'Free Fire',
      targetPackage: 'com.dts.freefireth',
      description:
        'Tata letak battle royale dengan analog gerak kiri, bidik kanan, tembak R2, scope L2, dan lompat/jongkok cepat.',
      glyphLayout: 'xbox',
      analogDeadzone: 0.14,
      analogSensitivity: 1.25,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.8,
      deviceKey: null,
      mappings: [
        { id: 'move', label: 'Move Stick', inputKey: 'LEFT_STICK', comboKeys: [], xPercent: 18, yPercent: 72, sizeDp: 88, opacity: 0.78, isAnalog: true },
        { id: 'aim', label: 'Aim / Camera', inputKey: 'RIGHT_STICK', comboKeys: [], xPercent: 72, yPercent: 54, sizeDp: 82, opacity: 0.72, isAnalog: true },
        { id: 'fire', label: 'Fire', inputKey: 'R2', comboKeys: [], xPercent: 86, yPercent: 66, sizeDp: 62, opacity: 0.88, isAnalog: false },
        { id: 'scope', label: 'Scope', inputKey: 'L2', comboKeys: [], xPercent: 89, yPercent: 40, sizeDp: 52, opacity: 0.82, isAnalog: false },
        { id: 'jump', label: 'Jump', inputKey: 'BTN_A', comboKeys: [], xPercent: 91, yPercent: 81, sizeDp: 48, opacity: 0.82, isAnalog: false },
        { id: 'crouch', label: 'Crouch', inputKey: 'BTN_B', comboKeys: [], xPercent: 78, yPercent: 85, sizeDp: 46, opacity: 0.8, isAnalog: false },
        { id: 'reload', label: 'Reload', inputKey: 'BTN_X', comboKeys: [], xPercent: 74, yPercent: 69, sizeDp: 44, opacity: 0.78, isAnalog: false },
        { id: 'skill', label: 'Quick Skill', inputKey: 'R1', comboKeys: ['L1', 'R1'], xPercent: 63, yPercent: 80, sizeDp: 46, opacity: 0.78, isAnalog: false },
        { id: 'sprint', label: 'Sprint', inputKey: 'L3', comboKeys: [], xPercent: 18, yPercent: 46, sizeDp: 44, opacity: 0.75, isAnalog: false },
        { id: 'medkit', label: 'Medkit', inputKey: 'DPAD_UP', comboKeys: [], xPercent: 10, yPercent: 60, sizeDp: 42, opacity: 0.75, isAnalog: false },
      ],
    },
    {
      id: 'pubg-mobile',
      name: 'PUBG Mobile',
      targetPackage: 'com.tencent.ig',
      description:
        'Preset taktis shooter dengan lean kiri/kanan L1/R1, tembak R2, ADS L2, reload, jongkok, dan tengkurap.',
      glyphLayout: 'xbox',
      analogDeadzone: 0.12,
      analogSensitivity: 1.2,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.78,
      deviceKey: null,
      mappings: [
        { id: 'move', label: 'Move Stick', inputKey: 'LEFT_STICK', comboKeys: [], xPercent: 17, yPercent: 73, sizeDp: 88, opacity: 0.76, isAnalog: true },
        { id: 'aim', label: 'Look / Aim', inputKey: 'RIGHT_STICK', comboKeys: [], xPercent: 71, yPercent: 52, sizeDp: 84, opacity: 0.7, isAnalog: true },
        { id: 'fire', label: 'Fire', inputKey: 'R2', comboKeys: [], xPercent: 85, yPercent: 68, sizeDp: 62, opacity: 0.88, isAnalog: false },
        { id: 'ads', label: 'ADS Scope', inputKey: 'L2', comboKeys: [], xPercent: 90, yPercent: 45, sizeDp: 50, opacity: 0.82, isAnalog: false },
        { id: 'lean-l', label: 'Lean L', inputKey: 'L1', comboKeys: [], xPercent: 22, yPercent: 31, sizeDp: 42, opacity: 0.78, isAnalog: false },
        { id: 'lean-r', label: 'Lean R', inputKey: 'R1', comboKeys: [], xPercent: 32, yPercent: 31, sizeDp: 42, opacity: 0.78, isAnalog: false },
        { id: 'jump', label: 'Jump', inputKey: 'BTN_A', comboKeys: [], xPercent: 92, yPercent: 62, sizeDp: 46, opacity: 0.8, isAnalog: false },
        { id: 'crouch', label: 'Crouch', inputKey: 'BTN_B', comboKeys: [], xPercent: 86, yPercent: 85, sizeDp: 44, opacity: 0.8, isAnalog: false },
        { id: 'prone', label: 'Prone', inputKey: 'BTN_Y', comboKeys: [], xPercent: 76, yPercent: 87, sizeDp: 42, opacity: 0.76, isAnalog: false },
        { id: 'reload', label: 'Reload', inputKey: 'BTN_X', comboKeys: [], xPercent: 73, yPercent: 73, sizeDp: 44, opacity: 0.78, isAnalog: false },
      ],
    },
    {
      id: 'mobile-legends',
      name: 'Mobile Legends',
      targetPackage: 'com.mobile.legends',
      description:
        'Konfigurasi MOBA dengan pergerakan analog kiri, basic attack, Skill 1/2, Ultimate, Battle Spell, dan Recall.',
      glyphLayout: 'xbox',
      analogDeadzone: 0.16,
      analogSensitivity: 1.0,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.8,
      deviceKey: null,
      mappings: [
        { id: 'move', label: 'Hero Move', inputKey: 'LEFT_STICK', comboKeys: [], xPercent: 18, yPercent: 74, sizeDp: 88, opacity: 0.78, isAnalog: true },
        { id: 'attack', label: 'Basic Attack', inputKey: 'BTN_A', comboKeys: [], xPercent: 87, yPercent: 78, sizeDp: 62, opacity: 0.88, isAnalog: false },
        { id: 'skill-1', label: 'Skill 1', inputKey: 'BTN_X', comboKeys: [], xPercent: 74, yPercent: 77, sizeDp: 48, opacity: 0.82, isAnalog: false },
        { id: 'skill-2', label: 'Skill 2', inputKey: 'BTN_Y', comboKeys: [], xPercent: 79, yPercent: 58, sizeDp: 48, opacity: 0.82, isAnalog: false },
        { id: 'ult', label: 'Ultimate', inputKey: 'R1', comboKeys: [], xPercent: 90, yPercent: 50, sizeDp: 52, opacity: 0.86, isAnalog: false },
        { id: 'spell', label: 'Battle Spell', inputKey: 'L2', comboKeys: [], xPercent: 64, yPercent: 82, sizeDp: 44, opacity: 0.78, isAnalog: false },
        { id: 'regen', label: 'Regen', inputKey: 'BTN_B', comboKeys: [], xPercent: 55, yPercent: 84, sizeDp: 42, opacity: 0.76, isAnalog: false },
        { id: 'recall', label: 'Recall', inputKey: 'SELECT', comboKeys: [], xPercent: 46, yPercent: 84, sizeDp: 42, opacity: 0.76, isAnalog: false },
      ],
    },
    {
      id: 'minecraft',
      name: 'Minecraft',
      targetPackage: 'com.mojang.minecraftpe',
      description:
        'Kontrol sandbox mirip konsol untuk gerak, kamera kanan, mine/place, lompat, sneak, inventaris, dan drop item.',
      glyphLayout: 'xbox',
      analogDeadzone: 0.15,
      analogSensitivity: 1.05,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.76,
      deviceKey: null,
      mappings: [
        { id: 'move', label: 'Move', inputKey: 'LEFT_STICK', comboKeys: [], xPercent: 17, yPercent: 73, sizeDp: 84, opacity: 0.76, isAnalog: true },
        { id: 'look', label: 'Camera', inputKey: 'RIGHT_STICK', comboKeys: [], xPercent: 70, yPercent: 52, sizeDp: 80, opacity: 0.7, isAnalog: true },
        { id: 'mine', label: 'Break / Hit', inputKey: 'R2', comboKeys: [], xPercent: 86, yPercent: 54, sizeDp: 54, opacity: 0.84, isAnalog: false },
        { id: 'place', label: 'Place / Use', inputKey: 'L2', comboKeys: [], xPercent: 78, yPercent: 68, sizeDp: 52, opacity: 0.8, isAnalog: false },
        { id: 'jump', label: 'Jump', inputKey: 'BTN_A', comboKeys: [], xPercent: 90, yPercent: 79, sizeDp: 48, opacity: 0.82, isAnalog: false },
        { id: 'sneak', label: 'Sneak', inputKey: 'BTN_B', comboKeys: [], xPercent: 80, yPercent: 83, sizeDp: 44, opacity: 0.78, isAnalog: false },
        { id: 'inventory', label: 'Inventory', inputKey: 'BTN_Y', comboKeys: [], xPercent: 50, yPercent: 88, sizeDp: 44, opacity: 0.76, isAnalog: false },
        { id: 'drop', label: 'Drop Item', inputKey: 'BTN_X', comboKeys: [], xPercent: 61, yPercent: 88, sizeDp: 42, opacity: 0.76, isAnalog: false },
      ],
    },
    {
      id: 'emulator-games',
      name: 'Emulator Games',
      targetPackage: null,
      description:
        'Tata letak retro dan konsol universal lengkap dengan D-Pad, 4 tombol aksi PlayStation/Xbox, L1/R1, Start, dan Select.',
      glyphLayout: 'playstation',
      analogDeadzone: 0.15,
      analogSensitivity: 1.0,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.8,
      deviceKey: null,
      mappings: [
        { id: 'dpad', label: 'D-Pad', inputKey: 'DPAD_UP', comboKeys: [], xPercent: 16, yPercent: 68, sizeDp: 80, opacity: 0.8, isAnalog: false },
        { id: 'a', label: 'Cross / A', inputKey: 'BTN_A', comboKeys: [], xPercent: 83, yPercent: 79, sizeDp: 50, opacity: 0.85, isAnalog: false },
        { id: 'b', label: 'Circle / B', inputKey: 'BTN_B', comboKeys: [], xPercent: 91, yPercent: 66, sizeDp: 50, opacity: 0.85, isAnalog: false },
        { id: 'x', label: 'Square / X', inputKey: 'BTN_X', comboKeys: [], xPercent: 75, yPercent: 66, sizeDp: 50, opacity: 0.85, isAnalog: false },
        { id: 'y', label: 'Triangle / Y', inputKey: 'BTN_Y', comboKeys: [], xPercent: 83, yPercent: 53, sizeDp: 50, opacity: 0.85, isAnalog: false },
        { id: 'l1', label: 'L1', inputKey: 'L1', comboKeys: [], xPercent: 14, yPercent: 24, sizeDp: 46, opacity: 0.78, isAnalog: false },
        { id: 'r1', label: 'R1', inputKey: 'R1', comboKeys: [], xPercent: 86, yPercent: 24, sizeDp: 46, opacity: 0.78, isAnalog: false },
        { id: 'start', label: 'Start', inputKey: 'START', comboKeys: [], xPercent: 56, yPercent: 84, sizeDp: 42, opacity: 0.76, isAnalog: false },
        { id: 'select', label: 'Select', inputKey: 'SELECT', comboKeys: [], xPercent: 44, yPercent: 84, sizeDp: 42, opacity: 0.76, isAnalog: false },
      ],
    },
    {
      id: 'custom',
      name: 'Custom Profile',
      targetPackage: null,
      description:
        'Profil kustom bebas untuk menambah, menyeret, mengubah ukuran, dan mengikat kombinasi tombol sendiri.',
      glyphLayout: 'xbox',
      analogDeadzone: 0.15,
      analogSensitivity: 1.0,
      invertLeftX: false,
      invertLeftY: false,
      invertRightX: false,
      invertRightY: false,
      overlayOpacity: 0.8,
      deviceKey: null,
      mappings: [
        { id: 'move', label: 'Left Stick', inputKey: 'LEFT_STICK', comboKeys: [], xPercent: 18, yPercent: 72, sizeDp: 84, opacity: 0.78, isAnalog: true },
        { id: 'action-a', label: 'Primary Action', inputKey: 'BTN_A', comboKeys: [], xPercent: 84, yPercent: 74, sizeDp: 52, opacity: 0.84, isAnalog: false },
        { id: 'action-b', label: 'Secondary Action', inputKey: 'BTN_B', comboKeys: [], xPercent: 74, yPercent: 61, sizeDp: 48, opacity: 0.8, isAnalog: false },
      ],
    },
  ];
}

export function getButtonLabel(key: ControllerInputKey, layout: ControllerGlyphLayout): string {
  const found = CONTROLLER_BUTTONS.find((b) => b.key === key);
  if (!found) return key;
  return layout === 'playstation' ? found.psLabel : found.xboxLabel;
}

export function identifyControllerModel(
  rawName: string,
  vendorId?: number | null,
  productId?: number | null
): { modelFamily: string; glyphLayout: ControllerGlyphLayout } {
  const lower = rawName.toLowerCase();
  if (vendorId === 0x054c) {
    if (productId === 0x0ce6 || productId === 0x0df2 || lower.includes('dualsense')) {
      return { modelFamily: 'PlayStation DualSense (PS5)', glyphLayout: 'playstation' };
    }
    return { modelFamily: 'PlayStation DualShock 4 (PS4)', glyphLayout: 'playstation' };
  }
  if (vendorId === 0x045e) {
    return lower.includes('wireless') || lower.includes('bluetooth')
      ? { modelFamily: 'Xbox Wireless Controller', glyphLayout: 'xbox' }
      : { modelFamily: 'Xbox Wired Controller', glyphLayout: 'xbox' };
  }
  if (lower.includes('dualsense') || lower.includes('ps5') || lower.includes('0ce6')) {
    return { modelFamily: 'PlayStation DualSense (PS5)', glyphLayout: 'playstation' };
  }
  if (
    lower.includes('dualshock') ||
    lower.includes('ps4') ||
    lower.includes('05c4') ||
    lower.includes('09cc') ||
    lower.includes('wireless controller')
  ) {
    return { modelFamily: 'PlayStation DualShock 4 (PS4)', glyphLayout: 'playstation' };
  }
  if (lower.includes('xbox') || lower.includes('xinput') || lower.includes('045e')) {
    return lower.includes('wireless') || lower.includes('bluetooth')
      ? { modelFamily: 'Xbox Wireless Controller', glyphLayout: 'xbox' }
      : { modelFamily: 'Xbox Controller', glyphLayout: 'xbox' };
  }
  if (lower.includes('keyboard')) {
    return { modelFamily: 'External Keyboard', glyphLayout: 'xbox' };
  }
  if (lower.includes('mouse')) {
    return { modelFamily: 'External Mouse', glyphLayout: 'xbox' };
  }
  if (lower.includes('joystick')) {
    return { modelFamily: 'Android Joystick', glyphLayout: 'xbox' };
  }
  return { modelFamily: 'Generic Bluetooth / USB Gamepad', glyphLayout: 'xbox' };
}

export function applyAnalogTransform(
  rawX: number,
  rawY: number,
  deadzone: number,
  sensitivity: number,
  invertX = false,
  invertY = false
): AnalogVector {
  const safeDz = Math.max(0, Math.min(0.6, deadzone));
  const safeSens = Math.max(0.25, Math.min(3.0, sensitivity));
  const mag = Math.hypot(rawX, rawY);
  if (!Number.isFinite(mag) || mag <= safeDz) {
    return { x: 0, y: 0, magnitude: 0, inDeadzone: true };
  }
  const scaledMag = Math.min(1, ((mag - safeDz) / (1 - safeDz)) * safeSens);
  const nx = (rawX / mag) * scaledMag;
  const ny = (rawY / mag) * scaledMag;
  const x = Math.max(-1, Math.min(1, invertX ? -nx : nx));
  const y = Math.max(-1, Math.min(1, invertY ? -ny : ny));
  return {
    x: Math.round(x * 1000) / 1000,
    y: Math.round(y * 1000) / 1000,
    magnitude: Math.round(Math.min(1, Math.hypot(x, y)) * 1000) / 1000,
    inDeadzone: false,
  };
}

export function detectActiveCombos(
  pressedButtons: ReadonlySet<ControllerInputKey>,
  mappings: GamepadButtonMapping[]
): string[] {
  const triggered: string[] = [];
  for (const m of mappings) {
    if (m.comboKeys.length >= 2) {
      if (m.comboKeys.every((k) => pressedButtons.has(k))) {
        triggered.push(m.id);
      }
    }
  }
  return triggered;
}

export function clampOverlayCoord(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.round(Math.max(4, Math.min(96, value)) * 10) / 10;
}

export function getGamepadCapabilities(): GamepadCapabilities {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (bridge && typeof bridge.getGamepadCapabilitiesJson === 'function') {
    try {
      const parsed = JSON.parse(bridge.getGamepadCapabilitiesJson()) as Partial<GamepadCapabilities>;
      return {
        runtime: 'android_native',
        apiLevel: typeof parsed.apiLevel === 'number' ? parsed.apiLevel : null,
        supportsInputDeviceApi: parsed.supportsInputDeviceApi !== false,
        supportsBatteryStateApi: Boolean(parsed.supportsBatteryStateApi),
        supportsRumbleManagerApi: Boolean(parsed.supportsRumbleManagerApi),
        canDrawOverlays: Boolean(parsed.canDrawOverlays),
        crossAppTouchInjectionSupported: false,
        androidCompatibilityRange:
          parsed.androidCompatibilityRange || 'API 26–36+ (NEXORA build baseline minSdk 29)',
        limitationNotice:
          parsed.limitationNotice ||
          'Android membatasi injeksi sentuhan lintas aplikasi tanpa akses sistem khusus/root/ADB. Overlay hanya menampilkan panduan posisi tombol virtual dan indikator input hardware secara langsung.',
      };
    } catch {
      // fall through
    }
  }
  return {
    runtime: 'web_preview',
    apiLevel: null,
    supportsInputDeviceApi: typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function',
    supportsBatteryStateApi: false,
    supportsRumbleManagerApi: false,
    canDrawOverlays: false,
    crossAppTouchInjectionSupported: false,
    androidCompatibilityRange: 'Android 8–16+ (API 26–36+, build baseline minSdk 29)',
    limitationNotice:
      'Android membatasi injeksi sentuhan lintas aplikasi tanpa akses sistem khusus/root/ADB. Di mode Web Preview, Anda dapat menguji controller fisik lewat Web Gamepad API atau tombol keyboard/virtual.',
  };
}

export function parseNativeGamepadsJson(raw: string): ConnectedGamepadInfo[] {
  try {
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return [];
    return arr
      .filter((item) => item && typeof item.name === 'string')
      .map((item) => {
        const vid = typeof item.vendorId === 'number' ? item.vendorId : null;
        const pid = typeof item.productId === 'number' ? item.productId : null;
        const classified = identifyControllerModel(item.name, vid, pid);
        return {
          id: String(item.descriptor || item.id || item.name),
          name: item.name,
          vendorId: vid,
          productId: pid,
          modelFamily: typeof item.modelFamily === 'string' ? item.modelFamily : classified.modelFamily,
          glyphLayout:
            item.glyphLayout === 'playstation' || item.glyphLayout === 'xbox'
              ? item.glyphLayout
              : classified.glyphLayout,
          connectionType:
            typeof item.connectionType === 'string' && item.connectionType.toLowerCase().includes('usb')
              ? 'USB / OTG'
              : 'Bluetooth / Wireless',
          batteryPercent:
            typeof item.batteryPercent === 'number' && Number.isFinite(item.batteryPercent)
              ? Math.max(0, Math.min(100, Math.round(item.batteryPercent)))
              : null,
          connected: item.connected !== false,
          source: 'android_native' as const,
        };
      });
  } catch {
    return [];
  }
}

export function loadGamepadProfiles(): GamepadProfile[] {
  const defaults = createDefaultGamepadProfiles();
  if (typeof window === 'undefined') return defaults;
  try {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.getGamepadProfilesJson === 'function') {
      const parsed = JSON.parse(bridge.getGamepadProfilesJson()) as { profiles?: unknown[] };
      if (Array.isArray(parsed.profiles) && parsed.profiles.length > 0) {
        return mergeProfiles(defaults, parsed.profiles);
      }
    }
    const raw = window.localStorage.getItem(STORAGE_PROFILES_KEY);
    if (!raw) return defaults;
    const saved = JSON.parse(raw);
    if (!Array.isArray(saved)) return defaults;
    return mergeProfiles(defaults, saved);
  } catch {
    return defaults;
  }
}

function mergeProfiles(defaults: GamepadProfile[], saved: unknown[]): GamepadProfile[] {
  const map = new Map<string, GamepadProfile>();
  for (const d of defaults) map.set(d.id, d);
  for (const item of saved) {
    const validated = validateGamepadProfile(item);
    if (validated) map.set(validated.id, validated);
  }
  return Array.from(map.values());
}

export function validateGamepadProfile(input: unknown): GamepadProfile | null {
  if (!input || typeof input !== 'object') return null;
  const o = input as Record<string, unknown>;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  const name = typeof o.name === 'string' ? o.name.trim() : '';
  if (!id || !name || id.length > 64) return null;
  const mappingsRaw = Array.isArray(o.mappings) ? o.mappings : [];
  const mappings: GamepadButtonMapping[] = mappingsRaw
    .slice(0, 48)
    .map((m, idx) => {
      const item = (m && typeof m === 'object' ? m : {}) as Record<string, unknown>;
      const validKey = CONTROLLER_BUTTONS.some((b) => b.key === item.inputKey)
        ? (item.inputKey as ControllerInputKey)
        : 'BTN_A';
      const comboKeys = Array.isArray(item.comboKeys)
        ? item.comboKeys
            .filter((k): k is ControllerInputKey => CONTROLLER_BUTTONS.some((b) => b.key === k))
            .slice(0, 4)
        : [];
      return {
        id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `btn-${idx}`,
        label: typeof item.label === 'string' && item.label.trim() ? item.label.trim() : validKey,
        inputKey: validKey,
        comboKeys,
        xPercent: clampOverlayCoord(typeof item.xPercent === 'number' ? item.xPercent : 50),
        yPercent: clampOverlayCoord(typeof item.yPercent === 'number' ? item.yPercent : 50),
        sizeDp: Math.max(28, Math.min(128, Number(item.sizeDp) || 52)),
        opacity: Math.max(0.15, Math.min(1, Number(item.opacity) || 0.78)),
        isAnalog: Boolean(item.isAnalog),
      };
    });
  return {
    id,
    name,
    targetPackage: typeof o.targetPackage === 'string' && o.targetPackage.trim() ? o.targetPackage.trim() : null,
    description: typeof o.description === 'string' ? o.description : '',
    glyphLayout: o.glyphLayout === 'playstation' ? 'playstation' : 'xbox',
    analogDeadzone: Math.max(0, Math.min(0.5, Number(o.analogDeadzone ?? 0.15))),
    analogSensitivity: Math.max(0.25, Math.min(3, Number(o.analogSensitivity ?? 1))),
    invertLeftX: Boolean(o.invertLeftX),
    invertLeftY: Boolean(o.invertLeftY),
    invertRightX: Boolean(o.invertRightX),
    invertRightY: Boolean(o.invertRightY),
    overlayOpacity: Math.max(0.15, Math.min(1, Number(o.overlayOpacity ?? 0.8))),
    deviceKey: typeof o.deviceKey === 'string' && o.deviceKey.trim() ? o.deviceKey.trim() : null,
    mappings,
  };
}

export function saveGamepadProfiles(profiles: GamepadProfile[], updatedProfile?: GamepadProfile): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PROFILES_KEY, JSON.stringify(profiles));
    if (updatedProfile && typeof window.NexoraAndroidBridge?.saveGamepadProfileJson === 'function') {
      window.NexoraAndroidBridge.saveGamepadProfileJson(JSON.stringify(updatedProfile));
    }
  } catch {
    // ignore quota errors safely
  }
}

export function loadActiveProfileId(): string {
  if (typeof window === 'undefined') return 'free-fire';
  try {
    return window.localStorage.getItem(STORAGE_ACTIVE_PROFILE_KEY) || 'free-fire';
  } catch {
    return 'free-fire';
  }
}

export function saveActiveProfileId(profileId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_ACTIVE_PROFILE_KEY, profileId);
    window.NexoraAndroidBridge?.setActiveGamepadProfile?.(profileId);
  } catch {
    // ignore
  }
}

export function loadDeviceProfileBindings(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_DEVICE_MAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export function saveDeviceProfileBinding(deviceId: string, profileId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const current = loadDeviceProfileBindings();
    current[deviceId] = profileId;
    window.localStorage.setItem(STORAGE_DEVICE_MAP_KEY, JSON.stringify(current));
  } catch {
    // ignore
  }
}

export function loadGamingPerfSettings(): GamingPerformanceSettings {
  if (typeof window === 'undefined') return DEFAULT_GAMING_PERF;
  try {
    const raw = window.localStorage.getItem(STORAGE_PERF_KEY);
    if (!raw) return DEFAULT_GAMING_PERF;
    const p = JSON.parse(raw) as Partial<GamingPerformanceSettings>;
    return {
      performanceMode:
        p.performanceMode === 'balanced' || p.performanceMode === 'battery-saver'
          ? p.performanceMode
          : 'low-latency',
      disconnectNotification: p.disconnectNotification !== false,
      autoSwitchProfileByDevice: p.autoSwitchProfileByDevice !== false,
      hapticFeedback: p.hapticFeedback !== false,
    };
  } catch {
    return DEFAULT_GAMING_PERF;
  }
}

export function saveGamingPerfSettings(next: GamingPerformanceSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_PERF_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
}
