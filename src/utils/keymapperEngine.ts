import type { NexoraAndroidBridge } from './applicationLaunchManager';

export type KeyMappingType =
  | 'tap'
  | 'hold'
  | 'rapid_tap'
  | 'wasd'
  | 'joystick'
  | 'mouse'
  | 'action'
  | 'scroll';

export type KeymapOrientation = 'landscape' | 'portrait';

export type KeymapPresetId = 'fps' | 'moba' | 'rpg' | 'racing' | 'custom';

export interface KeymapNode {
  id: string;
  type: KeyMappingType;
  label: string;
  keyBinding: string;
  secondaryKeys?: {
    up?: string;
    down?: string;
    left?: string;
    right?: string;
    scrollUp?: string;
    scrollDown?: string;
  };
  xPercent: number;
  yPercent: number;
  sizePx: number;
  radiusPx?: number;
  opacity: number;
  colorHex: string;
  layerOrder: number;
  holdMode?: 'tap' | 'long_press' | 'hold_release';
  rapidTapIntervalMs?: number;
  deadZone?: number;
  sensitivity?: number;
  locked?: boolean;
}

export interface KeymapGameSettings {
  showOverlay: boolean;
  autoStart: boolean;
  disableDuringChat: boolean;
  vibrationFeedback: boolean;
  mouseSensitivity: number;
  movementSensitivity: number;
  buttonOpacity: number;
  buttonSizeScale: number;
  overlayTransparency: number;
  autoSave: boolean;
  pointerLockEnabled: boolean;
  lockButtons: boolean;
  orientation: KeymapOrientation;
}

export interface KeymapProfile {
  id: string;
  gamePackageName: string;
  gameName: string;
  profileName: string;
  presetMode: KeymapPresetId;
  nodes: KeymapNode[];
  settings: KeymapGameSettings;
  isTemplate?: boolean;
  inputCompatibilityNote?: string;
  updatedAtMs: number;
}

export interface KeymapperCompatibilityInfo {
  androidVersion: string;
  sdkInt: number;
  overlaySupported: boolean;
  overlayPermissionGranted: boolean;
  gestureDispatchSupported: boolean;
  continuousHoldSupported: boolean;
  accessibilityEnabled: boolean;
  rootRequired: boolean;
  architectureNote: string;
  isNativeAndroid: boolean;
}

export interface DetectedInputDevice {
  id: number;
  descriptor: string;
  name: string;
  deviceType: 'keyboard' | 'mouse' | 'combo' | 'gamepad';
  transport: string;
  connected: boolean;
  isExternal: boolean;
  supportedInputs: string[];
}

export interface KeyBindingConflict {
  key: string;
  nodes: Array<{ id: string; label: string; type: KeyMappingType }>;
}

export const KEYMAPPER_STORAGE_KEY = 'nexora.keymapper.profiles.v1';
export const KEYMAPPER_ACTIVE_ID_KEY = 'nexora.keymapper.activeProfileId.v1';

export const DEFAULT_KEYMAP_SETTINGS: KeymapGameSettings = {
  showOverlay: true,
  autoStart: false,
  disableDuringChat: true,
  vibrationFeedback: true,
  mouseSensitivity: 1.0,
  movementSensitivity: 1.0,
  buttonOpacity: 0.88,
  buttonSizeScale: 1.0,
  overlayTransparency: 0.9,
  autoSave: true,
  pointerLockEnabled: false,
  lockButtons: false,
  orientation: 'landscape',
};

export const RAPID_TAP_MIN_MS = 40;
export const RAPID_TAP_MAX_MS = 1000;
export const RAPID_TAP_DEFAULT_MS = 120;
export const JOYSTICK_DEADZONE_MIN = 0.05;
export const JOYSTICK_DEADZONE_MAX = 0.45;
export const JOYSTICK_DEADZONE_DEFAULT = 0.15;

export const NODE_COLOR_PALETTE = [
  '#a855f7', // Neon Purple
  '#38bdf8', // Electric Blue
  '#6366f1', // Indigo
  '#ec4899', // Magenta
  '#10b981', // Emerald
  '#f59e0b', // Amber
] as const;

export function clampCoordPercent(value: number): number {
  if (!Number.isFinite(value)) return 50;
  return Math.max(4, Math.min(96, Math.round(value * 10) / 10));
}

export function clampButtonSize(value: number): number {
  if (!Number.isFinite(value)) return 56;
  return Math.max(32, Math.min(148, Math.round(value)));
}

export function clampOpacity(value: number): number {
  if (!Number.isFinite(value)) return 0.88;
  return Math.max(0.2, Math.min(1, Math.round(value * 100) / 100));
}

export function clampRapidTapIntervalMs(value: number): number {
  if (!Number.isFinite(value)) return RAPID_TAP_DEFAULT_MS;
  return Math.max(RAPID_TAP_MIN_MS, Math.min(RAPID_TAP_MAX_MS, Math.round(value)));
}

export function clampDeadZone(value: number): number {
  if (!Number.isFinite(value)) return JOYSTICK_DEADZONE_DEFAULT;
  return Math.max(
    JOYSTICK_DEADZONE_MIN,
    Math.min(JOYSTICK_DEADZONE_MAX, Math.round(value * 100) / 100)
  );
}

export function clampSensitivity(value: number): number {
  if (!Number.isFinite(value)) return 1.0;
  return Math.max(0.3, Math.min(2.5, Math.round(value * 100) / 100));
}

export function computeJoystickVector(
  node: KeymapNode,
  pressedKeys: Set<string>,
  globalSensitivity = 1.0
): { x: number; y: number; active: boolean; magnitude: number } {
  const up = node.secondaryKeys?.up ?? 'W';
  const down = node.secondaryKeys?.down ?? 'S';
  const left = node.secondaryKeys?.left ?? 'A';
  const right = node.secondaryKeys?.right ?? 'D';

  let rawX = 0;
  let rawY = 0;
  if (pressedKeys.has(up)) rawY -= 1;
  if (pressedKeys.has(down)) rawY += 1;
  if (pressedKeys.has(left)) rawX -= 1;
  if (pressedKeys.has(right)) rawX += 1;

  const mag = Math.hypot(rawX, rawY);
  const deadZone = clampDeadZone(node.deadZone ?? JOYSTICK_DEADZONE_DEFAULT);
  if (mag === 0 || mag < deadZone) {
    return { x: 0, y: 0, active: false, magnitude: 0 };
  }

  const sens = clampSensitivity((node.sensitivity ?? 1.0) * globalSensitivity);
  const scaled = Math.min(1, ((mag - deadZone) / (1 - deadZone)) * sens);
  return {
    x: (rawX / mag) * scaled,
    y: (rawY / mag) * scaled,
    active: true,
    magnitude: scaled,
  };
}

export function normalizeKeyboardEventKey(e: {
  key: string;
  code?: string;
}): string {
  const code = e.code || '';
  if (code.startsWith('Key') && code.length === 4) {
    return code.slice(3).toUpperCase();
  }
  if (code.startsWith('Digit') && code.length === 6) {
    return code.slice(5);
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    return code;
  }
  if (code === 'Space' || e.key === ' ') return 'Space';
  if (code === 'ShiftLeft' || code === 'ShiftRight' || e.key === 'Shift') return 'Shift';
  if (code === 'ControlLeft' || code === 'ControlRight' || e.key === 'Control') return 'Ctrl';
  if (code === 'AltLeft' || code === 'AltRight' || e.key === 'Alt') return 'Alt';
  if (code === 'Escape' || e.key === 'Escape') return 'Escape';
  if (code === 'Enter' || e.key === 'Enter') return 'Enter';
  if (code === 'Tab' || e.key === 'Tab') return 'Tab';
  if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    return e.key;
  }
  const single = e.key.trim();
  if (single.length === 1) return single.toUpperCase();
  return single || 'Unknown';
}

export function formatKeyBadge(key: string): string {
  if (!key) return '?';
  switch (key) {
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'MouseLeft':
      return 'LMB';
    case 'MouseRight':
      return 'RMB';
    case 'MouseMiddle':
      return 'MMB';
    case 'ScrollUp':
      return 'SCR↑';
    case 'ScrollDown':
      return 'SCR↓';
    case 'Escape':
      return 'Esc';
    default:
      return key;
  }
}

export function buildPresetNodes(preset: KeymapPresetId): KeymapNode[] {
  if (preset === 'fps') {
    return [
      {
        id: 'fps-wasd',
        type: 'wasd',
        label: 'Move',
        keyBinding: 'WASD',
        secondaryKeys: { up: 'W', down: 'S', left: 'A', right: 'D' },
        xPercent: 18,
        yPercent: 68,
        sizePx: 54,
        radiusPx: 72,
        opacity: 0.9,
        colorHex: '#a855f7',
        layerOrder: 1,
      },
      {
        id: 'fps-aim',
        type: 'mouse',
        label: 'Aim',
        keyBinding: 'MouseMove',
        xPercent: 78,
        yPercent: 42,
        sizePx: 66,
        radiusPx: 88,
        opacity: 0.9,
        colorHex: '#38bdf8',
        layerOrder: 2,
      },
      {
        id: 'fps-fire',
        type: 'tap',
        label: 'Fire',
        keyBinding: 'MouseLeft',
        xPercent: 86,
        yPercent: 62,
        sizePx: 56,
        opacity: 0.9,
        colorHex: '#ec4899',
        layerOrder: 3,
        holdMode: 'hold_release',
      },
      {
        id: 'fps-reload',
        type: 'action',
        label: 'Reload',
        keyBinding: 'R',
        xPercent: 88,
        yPercent: 44,
        sizePx: 48,
        opacity: 0.88,
        colorHex: '#6366f1',
        layerOrder: 4,
      },
      {
        id: 'fps-jump',
        type: 'action',
        label: 'Jump',
        keyBinding: 'Space',
        xPercent: 84,
        yPercent: 78,
        sizePx: 58,
        opacity: 0.88,
        colorHex: '#38bdf8',
        layerOrder: 5,
      },
      {
        id: 'fps-crouch',
        type: 'hold',
        label: 'Sneak',
        keyBinding: 'Shift',
        xPercent: 71,
        yPercent: 82,
        sizePx: 48,
        opacity: 0.85,
        colorHex: '#a855f7',
        layerOrder: 6,
        holdMode: 'hold_release',
      },
      {
        id: 'fps-sprint',
        type: 'hold',
        label: 'Ctrl',
        keyBinding: 'Ctrl',
        xPercent: 60,
        yPercent: 82,
        sizePx: 48,
        opacity: 0.85,
        colorHex: '#a855f7',
        layerOrder: 7,
        holdMode: 'hold_release',
      },
      {
        id: 'fps-map',
        type: 'tap',
        label: 'Map',
        keyBinding: 'M',
        xPercent: 10,
        yPercent: 22,
        sizePx: 46,
        opacity: 0.86,
        colorHex: '#38bdf8',
        layerOrder: 8,
        holdMode: 'tap',
      },
    ];
  }

  if (preset === 'moba') {
    return [
      {
        id: 'moba-joy',
        type: 'joystick',
        label: 'Move',
        keyBinding: 'WASD',
        secondaryKeys: { up: 'W', down: 'S', left: 'A', right: 'D' },
        xPercent: 17,
        yPercent: 72,
        sizePx: 56,
        radiusPx: 74,
        opacity: 0.9,
        colorHex: '#a855f7',
        layerOrder: 1,
      },
      {
        id: 'moba-atk',
        type: 'tap',
        label: 'Attack',
        keyBinding: 'Space',
        xPercent: 86,
        yPercent: 76,
        sizePx: 68,
        opacity: 0.92,
        colorHex: '#ec4899',
        layerOrder: 2,
      },
      {
        id: 'moba-s1',
        type: 'action',
        label: 'Skill 1',
        keyBinding: 'Q',
        xPercent: 72,
        yPercent: 80,
        sizePx: 52,
        opacity: 0.88,
        colorHex: '#38bdf8',
        layerOrder: 3,
      },
      {
        id: 'moba-s2',
        type: 'action',
        label: 'Skill 2',
        keyBinding: 'E',
        xPercent: 76,
        yPercent: 60,
        sizePx: 52,
        opacity: 0.88,
        colorHex: '#6366f1',
        layerOrder: 4,
      },
      {
        id: 'moba-ult',
        type: 'action',
        label: 'Ult',
        keyBinding: 'R',
        xPercent: 88,
        yPercent: 52,
        sizePx: 56,
        opacity: 0.9,
        colorHex: '#f59e0b',
        layerOrder: 5,
      },
    ];
  }

  if (preset === 'rpg') {
    return [
      {
        id: 'rpg-wasd',
        type: 'wasd',
        label: 'Move',
        keyBinding: 'WASD',
        secondaryKeys: { up: 'W', down: 'S', left: 'A', right: 'D' },
        xPercent: 18,
        yPercent: 70,
        sizePx: 54,
        radiusPx: 72,
        opacity: 0.9,
        colorHex: '#a855f7',
        layerOrder: 1,
      },
      {
        id: 'rpg-interact',
        type: 'action',
        label: 'Interact',
        keyBinding: 'F',
        xPercent: 68,
        yPercent: 52,
        sizePx: 50,
        opacity: 0.88,
        colorHex: '#10b981',
        layerOrder: 2,
      },
      {
        id: 'rpg-skill',
        type: 'action',
        label: 'Skill',
        keyBinding: 'E',
        xPercent: 80,
        yPercent: 66,
        sizePx: 54,
        opacity: 0.9,
        colorHex: '#38bdf8',
        layerOrder: 3,
      },
      {
        id: 'rpg-inv',
        type: 'tap',
        label: 'Bag',
        keyBinding: 'B',
        xPercent: 90,
        yPercent: 20,
        sizePx: 46,
        opacity: 0.85,
        colorHex: '#6366f1',
        layerOrder: 4,
      },
      {
        id: 'rpg-scroll',
        type: 'scroll',
        label: 'Zoom',
        keyBinding: 'ScrollUp',
        secondaryKeys: { scrollUp: 'ScrollUp', scrollDown: 'ScrollDown' },
        xPercent: 88,
        yPercent: 40,
        sizePx: 48,
        opacity: 0.84,
        colorHex: '#38bdf8',
        layerOrder: 5,
      },
    ];
  }

  if (preset === 'racing') {
    return [
      {
        id: 'race-left',
        type: 'hold',
        label: 'Steer L',
        keyBinding: 'A',
        xPercent: 14,
        yPercent: 72,
        sizePx: 60,
        opacity: 0.9,
        colorHex: '#38bdf8',
        layerOrder: 1,
        holdMode: 'hold_release',
      },
      {
        id: 'race-right',
        type: 'hold',
        label: 'Steer R',
        keyBinding: 'D',
        xPercent: 28,
        yPercent: 72,
        sizePx: 60,
        opacity: 0.9,
        colorHex: '#38bdf8',
        layerOrder: 2,
        holdMode: 'hold_release',
      },
      {
        id: 'race-gas',
        type: 'hold',
        label: 'Gas',
        keyBinding: 'W',
        xPercent: 86,
        yPercent: 70,
        sizePx: 66,
        opacity: 0.92,
        colorHex: '#10b981',
        layerOrder: 3,
        holdMode: 'hold_release',
      },
      {
        id: 'race-brake',
        type: 'hold',
        label: 'Brake',
        keyBinding: 'S',
        xPercent: 73,
        yPercent: 78,
        sizePx: 58,
        opacity: 0.9,
        colorHex: '#ec4899',
        layerOrder: 4,
        holdMode: 'hold_release',
      },
      {
        id: 'race-nitro',
        type: 'action',
        label: 'Nitro',
        keyBinding: 'Space',
        xPercent: 86,
        yPercent: 46,
        sizePx: 54,
        opacity: 0.9,
        colorHex: '#f59e0b',
        layerOrder: 5,
      },
    ];
  }

  return [
    {
      id: 'custom-1',
      type: 'tap',
      label: 'Action',
      keyBinding: 'E',
      xPercent: 50,
      yPercent: 50,
      sizePx: 54,
      opacity: 0.9,
      colorHex: '#a855f7',
      layerOrder: 1,
      holdMode: 'tap',
    },
  ];
}

export function createStarterProfiles(): KeymapProfile[] {
  const now = Date.now();
  return [
    {
      id: 'tpl-minecraft',
      gamePackageName: 'com.mojang.minecraftpe',
      gameName: 'Minecraft',
      profileName: 'FPS Mode',
      presetMode: 'fps',
      nodes: buildPresetNodes('fps'),
      settings: { ...DEFAULT_KEYMAP_SETTINGS },
      isTemplate: true,
      inputCompatibilityNote:
        'Template profil awal. Mendukung keyboard/mouse native pada beberapa versi; uji input di perangkat Anda terlebih dahulu.',
      updatedAtMs: now,
    },
    {
      id: 'tpl-roblox',
      gamePackageName: 'com.roblox.client',
      gameName: 'Roblox',
      profileName: 'RPG Mode',
      presetMode: 'rpg',
      nodes: buildPresetNodes('rpg'),
      settings: { ...DEFAULT_KEYMAP_SETTINGS },
      isTemplate: true,
      inputCompatibilityNote:
        'Template profil awal. Sebagian experience Roblox mendukung keyboard/mouse native tanpa gesture sentuh.',
      updatedAtMs: now - 1000,
    },
    {
      id: 'tpl-mlbb',
      gamePackageName: 'com.mobile.legends',
      gameName: 'Mobile Legends',
      profileName: 'MOBA Mode',
      presetMode: 'moba',
      nodes: buildPresetNodes('moba'),
      settings: { ...DEFAULT_KEYMAP_SETTINGS },
      isTemplate: true,
      inputCompatibilityNote:
        'Template touchscreen. Memerlukan AccessibilityService opt-in; uji kompatibilitas dan batasan multi-touch OS.',
      updatedAtMs: now - 2000,
    },
    {
      id: 'tpl-pubgm',
      gamePackageName: 'com.tencent.ig',
      gameName: 'PUBG Mobile',
      profileName: 'FPS Mode',
      presetMode: 'fps',
      nodes: buildPresetNodes('fps'),
      settings: { ...DEFAULT_KEYMAP_SETTINGS },
      isTemplate: true,
      inputCompatibilityNote:
        'Template touchscreen. Periksa kebijakan game & uji respon input perangkat sebelum digunakan.',
      updatedAtMs: now - 3000,
    },
    {
      id: 'tpl-genshin',
      gamePackageName: 'com.mihoyo.genshinimpact',
      gameName: 'Genshin Impact',
      profileName: 'RPG Mode',
      presetMode: 'rpg',
      nodes: buildPresetNodes('rpg'),
      settings: { ...DEFAULT_KEYMAP_SETTINGS },
      isTemplate: true,
      inputCompatibilityNote:
        'Template awal. Ketersediaan gesture sintetis tergantung versi OS Android dan proteksi input aplikasi.',
      updatedAtMs: now - 4000,
    },
  ];
}

export function detectKeyConflicts(nodes: KeymapNode[]): KeyBindingConflict[] {
  const usage = new Map<string, Array<{ id: string; label: string; type: KeyMappingType }>>();

  const register = (rawKey: string | undefined, node: KeymapNode) => {
    const key = (rawKey || '').trim();
    if (!key || key === 'WASD' || key === 'MouseMove') return;
    const list = usage.get(key) ?? [];
    list.push({ id: node.id, label: node.label, type: node.type });
    usage.set(key, list);
  };

  for (const node of nodes) {
    if (node.type === 'wasd' || node.type === 'joystick') {
      register(node.secondaryKeys?.up ?? 'W', node);
      register(node.secondaryKeys?.down ?? 'S', node);
      register(node.secondaryKeys?.left ?? 'A', node);
      register(node.secondaryKeys?.right ?? 'D', node);
    } else if (node.type === 'scroll') {
      register(node.secondaryKeys?.scrollUp ?? 'ScrollUp', node);
      register(node.secondaryKeys?.scrollDown ?? 'ScrollDown', node);
    } else {
      register(node.keyBinding, node);
    }
  }

  return Array.from(usage.entries())
    .filter(([, list]) => list.length > 1)
    .map(([key, list]) => ({ key, nodes: list }));
}

export function createNodeByType(
  type: KeyMappingType,
  existingCount: number
): KeymapNode {
  const baseOrder = existingCount + 1;
  const jitterX = clampCoordPercent(46 + ((existingCount * 7) % 18));
  const jitterY = clampCoordPercent(42 + ((existingCount * 6) % 18));
  const id = `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  switch (type) {
    case 'wasd':
      return {
        id,
        type,
        label: 'WASD',
        keyBinding: 'WASD',
        secondaryKeys: { up: 'W', down: 'S', left: 'A', right: 'D' },
        xPercent: 20,
        yPercent: 68,
        sizePx: 54,
        radiusPx: 72,
        opacity: 0.9,
        colorHex: '#a855f7',
        layerOrder: baseOrder,
      };
    case 'joystick':
      return {
        id,
        type,
        label: 'Joystick',
        keyBinding: 'WASD',
        secondaryKeys: { up: 'W', down: 'S', left: 'A', right: 'D' },
        xPercent: 18,
        yPercent: 72,
        sizePx: 56,
        radiusPx: 76,
        opacity: 0.9,
        colorHex: '#6366f1',
        layerOrder: baseOrder,
      };
    case 'mouse':
      return {
        id,
        type,
        label: 'Mouse Aim',
        keyBinding: 'MouseMove',
        xPercent: 72,
        yPercent: 45,
        sizePx: 66,
        radiusPx: 88,
        opacity: 0.9,
        colorHex: '#38bdf8',
        layerOrder: baseOrder,
      };
    case 'hold':
      return {
        id,
        type,
        label: 'Hold',
        keyBinding: 'Shift',
        xPercent: jitterX,
        yPercent: jitterY,
        sizePx: 52,
        opacity: 0.88,
        colorHex: '#ec4899',
        layerOrder: baseOrder,
        holdMode: 'hold_release',
      };
    case 'rapid_tap':
      return {
        id,
        type,
        label: 'Rapid Tap',
        keyBinding: 'J',
        xPercent: jitterX,
        yPercent: jitterY,
        sizePx: 54,
        opacity: 0.9,
        colorHex: '#f59e0b',
        layerOrder: baseOrder,
        holdMode: 'tap',
        rapidTapIntervalMs: RAPID_TAP_DEFAULT_MS,
      };
    case 'scroll':
      return {
        id,
        type,
        label: 'Scroll',
        keyBinding: 'ScrollUp',
        secondaryKeys: { scrollUp: 'ScrollUp', scrollDown: 'ScrollDown' },
        xPercent: jitterX,
        yPercent: jitterY,
        sizePx: 50,
        opacity: 0.88,
        colorHex: '#38bdf8',
        layerOrder: baseOrder,
      };
    case 'action':
      return {
        id,
        type,
        label: 'Action',
        keyBinding: 'E',
        xPercent: jitterX,
        yPercent: jitterY,
        sizePx: 50,
        opacity: 0.9,
        colorHex: '#6366f1',
        layerOrder: baseOrder,
      };
    default:
      return {
        id,
        type: 'tap',
        label: 'Tap',
        keyBinding: 'F',
        xPercent: jitterX,
        yPercent: jitterY,
        sizePx: 52,
        opacity: 0.9,
        colorHex: '#a855f7',
        layerOrder: baseOrder,
        holdMode: 'tap',
      };
  }
}

export function sanitizeKeymapNode(raw: unknown, idx: number): KeymapNode | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const validTypes: KeyMappingType[] = [
    'tap',
    'hold',
    'rapid_tap',
    'wasd',
    'joystick',
    'mouse',
    'action',
    'scroll',
  ];
  const type = validTypes.includes(obj.type as KeyMappingType) ? (obj.type as KeyMappingType) : 'tap';
  const colorRaw = typeof obj.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(obj.colorHex)
    ? obj.colorHex
    : '#a855f7';
  const secRaw = typeof obj.secondaryKeys === 'object' && obj.secondaryKeys !== null
    ? (obj.secondaryKeys as Record<string, unknown>)
    : undefined;

  return {
    id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `node-${idx}`,
    type,
    label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim().slice(0, 24) : type.toUpperCase(),
    keyBinding: typeof obj.keyBinding === 'string' ? obj.keyBinding.trim().slice(0, 18) : '',
    secondaryKeys: secRaw
      ? {
          up: typeof secRaw.up === 'string' ? secRaw.up : undefined,
          down: typeof secRaw.down === 'string' ? secRaw.down : undefined,
          left: typeof secRaw.left === 'string' ? secRaw.left : undefined,
          right: typeof secRaw.right === 'string' ? secRaw.right : undefined,
          scrollUp: typeof secRaw.scrollUp === 'string' ? secRaw.scrollUp : undefined,
          scrollDown: typeof secRaw.scrollDown === 'string' ? secRaw.scrollDown : undefined,
        }
      : undefined,
    xPercent: clampCoordPercent(Number(obj.xPercent ?? 50)),
    yPercent: clampCoordPercent(Number(obj.yPercent ?? 50)),
    sizePx: clampButtonSize(Number(obj.sizePx ?? 54)),
    radiusPx:
      typeof obj.radiusPx === 'number' && Number.isFinite(obj.radiusPx)
        ? Math.max(36, Math.min(180, Math.round(obj.radiusPx)))
        : undefined,
    opacity: clampOpacity(Number(obj.opacity ?? 0.88)),
    colorHex: colorRaw,
    layerOrder:
      typeof obj.layerOrder === 'number' && Number.isFinite(obj.layerOrder)
        ? Math.max(1, Math.round(obj.layerOrder))
        : idx + 1,
    holdMode:
      obj.holdMode === 'long_press' || obj.holdMode === 'hold_release' || obj.holdMode === 'tap'
        ? obj.holdMode
        : 'tap',
    rapidTapIntervalMs:
      type === 'rapid_tap' || obj.rapidTapIntervalMs !== undefined
        ? clampRapidTapIntervalMs(Number(obj.rapidTapIntervalMs ?? RAPID_TAP_DEFAULT_MS))
        : undefined,
    deadZone:
      type === 'wasd' || type === 'joystick' || obj.deadZone !== undefined
        ? clampDeadZone(Number(obj.deadZone ?? JOYSTICK_DEADZONE_DEFAULT))
        : undefined,
    sensitivity:
      obj.sensitivity !== undefined ? clampSensitivity(Number(obj.sensitivity)) : undefined,
    locked: Boolean(obj.locked),
  };
}

export function sanitizeKeymapProfile(raw: unknown): KeymapProfile | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
  const gameName = typeof obj.gameName === 'string' && obj.gameName.trim() ? obj.gameName.trim() : '';
  if (!id || !gameName) return null;

  const validPresets: KeymapPresetId[] = ['fps', 'moba', 'rpg', 'racing', 'custom'];
  const presetMode = validPresets.includes(obj.presetMode as KeymapPresetId)
    ? (obj.presetMode as KeymapPresetId)
    : 'custom';

  const rawSettings = typeof obj.settings === 'object' && obj.settings !== null
    ? (obj.settings as Record<string, unknown>)
    : {};

  const nodes = Array.isArray(obj.nodes)
    ? obj.nodes
        .map((item, idx) => sanitizeKeymapNode(item, idx))
        .filter((n): n is KeymapNode => n !== null)
        .sort((a, b) => a.layerOrder - b.layerOrder)
    : [];

  return {
    id,
    gamePackageName:
      typeof obj.gamePackageName === 'string' && obj.gamePackageName.trim()
        ? obj.gamePackageName.trim()
        : `custom.${id}`,
    gameName: gameName.slice(0, 60),
    profileName:
      typeof obj.profileName === 'string' && obj.profileName.trim()
        ? obj.profileName.trim().slice(0, 48)
        : 'Custom Mode',
    presetMode,
    nodes,
    settings: {
      showOverlay: rawSettings.showOverlay !== false,
      autoStart: Boolean(rawSettings.autoStart),
      disableDuringChat: rawSettings.disableDuringChat !== false,
      vibrationFeedback: rawSettings.vibrationFeedback !== false,
      mouseSensitivity:
        typeof rawSettings.mouseSensitivity === 'number' && Number.isFinite(rawSettings.mouseSensitivity)
          ? Math.max(0.2, Math.min(3, rawSettings.mouseSensitivity))
          : 1.0,
      movementSensitivity:
        typeof rawSettings.movementSensitivity === 'number' && Number.isFinite(rawSettings.movementSensitivity)
          ? Math.max(0.2, Math.min(2.5, rawSettings.movementSensitivity))
          : 1.0,
      buttonOpacity: clampOpacity(Number(rawSettings.buttonOpacity ?? 0.88)),
      buttonSizeScale:
        typeof rawSettings.buttonSizeScale === 'number' && Number.isFinite(rawSettings.buttonSizeScale)
          ? Math.max(0.6, Math.min(1.8, rawSettings.buttonSizeScale))
          : 1.0,
      overlayTransparency: clampOpacity(Number(rawSettings.overlayTransparency ?? 0.9)),
      autoSave: rawSettings.autoSave !== false,
      pointerLockEnabled: Boolean(rawSettings.pointerLockEnabled),
      lockButtons: Boolean(rawSettings.lockButtons),
      orientation: rawSettings.orientation === 'portrait' ? 'portrait' : 'landscape',
    },
    isTemplate: Boolean(obj.isTemplate),
    inputCompatibilityNote:
      typeof obj.inputCompatibilityNote === 'string' ? obj.inputCompatibilityNote : undefined,
    updatedAtMs:
      typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
        ? obj.updatedAtMs
        : Date.now(),
  };
}

export function exportProfileJson(profile: KeymapProfile): string {
  return JSON.stringify(
    {
      schema: 'nexora.keymapper.profile.v1',
      exportedAt: new Date().toISOString(),
      profile,
    },
    null,
    2
  );
}

export function importProfileJson(rawJson: string): { ok: true; profile: KeymapProfile } | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    const candidate = parsed && typeof parsed === 'object' && 'profile' in parsed ? parsed.profile : parsed;
    const sanitized = sanitizeKeymapProfile(candidate);
    if (!sanitized) {
      return { ok: false, error: 'Format profil JSON tidak valid atau kolom wajib kosong.' };
    }
    return {
      ok: true,
      profile: {
        ...sanitized,
        id: `imp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        isTemplate: false,
        updatedAtMs: Date.now(),
      },
    };
  } catch {
    return { ok: false, error: 'Gagal membaca file JSON. Pastikan format valid.' };
  }
}

export function parseDetectedInputDevicesJson(rawJson: string): DetectedInputDevice[] {
  try {
    const parsed = JSON.parse(rawJson) as unknown;
    if (!Array.isArray(parsed)) return [];
    const results: DetectedInputDevice[] = [];
    for (const item of parsed) {
      if (typeof item !== 'object' || item === null) continue;
      const obj = item as Record<string, unknown>;
      if (typeof obj.name !== 'string' || !obj.name.trim()) continue;
      const dt = obj.deviceType;
      const deviceType: DetectedInputDevice['deviceType'] =
        dt === 'keyboard' || dt === 'mouse' || dt === 'combo' || dt === 'gamepad' ? dt : 'keyboard';
      results.push({
        id: typeof obj.id === 'number' ? obj.id : results.length + 1,
        descriptor: typeof obj.descriptor === 'string' ? obj.descriptor : `dev-${results.length + 1}`,
        name: obj.name.trim(),
        deviceType,
        transport: typeof obj.transport === 'string' ? obj.transport : 'External',
        connected: obj.connected !== false,
        isExternal: Boolean(obj.isExternal),
        supportedInputs: Array.isArray(obj.supportedInputs)
          ? obj.supportedInputs.filter((s): s is string => typeof s === 'string')
          : [],
      });
    }
    return results;
  } catch {
    return [];
  }
}

export function getDefaultCompatibilityInfo(): KeymapperCompatibilityInfo {
  return {
    androidVersion: 'Browser Preview (non-Android)',
    sdkInt: 0,
    overlaySupported: false,
    overlayPermissionGranted: false,
    gestureDispatchSupported: false,
    continuousHoldSupported: false,
    accessibilityEnabled: false,
    rootRequired: false,
    architectureNote:
      'Pratinjau web mendukung editor layout, drag-and-drop, keyboard/mouse tester, dan penyimpanan profil. Overlay WindowManager (Android 5.0+/8.0+) dan dispatchGesture AccessibilityService (Android 7.0+) berjalan penuh pada APK Android nyata.',
    isNativeAndroid: false,
  };
}

export function parseCompatibilityInfoJson(rawJson: string): KeymapperCompatibilityInfo {
  try {
    const parsed = JSON.parse(rawJson) as Partial<KeymapperCompatibilityInfo> & {
      androidRelease?: unknown;
    };
    if (!parsed || typeof parsed !== 'object') return getDefaultCompatibilityInfo();
    const version =
      typeof parsed.androidVersion === 'string'
        ? parsed.androidVersion
        : typeof parsed.androidRelease === 'string'
          ? `Android ${parsed.androidRelease}`
          : 'Unknown';
    return {
      androidVersion: version,
      sdkInt: typeof parsed.sdkInt === 'number' && Number.isFinite(parsed.sdkInt) ? parsed.sdkInt : 0,
      overlaySupported: Boolean(parsed.overlaySupported),
      overlayPermissionGranted: Boolean(parsed.overlayPermissionGranted),
      gestureDispatchSupported: Boolean(parsed.gestureDispatchSupported),
      continuousHoldSupported: Boolean(parsed.continuousHoldSupported),
      accessibilityEnabled: Boolean(parsed.accessibilityEnabled),
      rootRequired: Boolean(parsed.rootRequired),
      architectureNote:
        typeof parsed.architectureNote === 'string'
          ? parsed.architectureNote
          : getDefaultCompatibilityInfo().architectureNote,
      isNativeAndroid: Boolean(parsed.isNativeAndroid ?? true),
    };
  } catch {
    return getDefaultCompatibilityInfo();
  }
}

export function loadKeymapProfiles(bridge?: NexoraAndroidBridge): KeymapProfile[] {
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.keymapperGetProfilesJson === 'function') {
    try {
      const parsed = JSON.parse(activeBridge.keymapperGetProfilesJson()) as unknown;
      if (Array.isArray(parsed) && parsed.length > 0) {
        const clean = parsed
          .map((item) => sanitizeKeymapProfile(item))
          .filter((p): p is KeymapProfile => p !== null);
        if (clean.length > 0) return clean;
      }
    } catch {
      // fall through to localStorage
    }
  }
  try {
    const raw = localStorage.getItem(KEYMAPPER_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const clean = parsed
          .map((item) => sanitizeKeymapProfile(item))
          .filter((p): p is KeymapProfile => p !== null);
        if (clean.length > 0) return clean;
      }
    }
  } catch {
    // fallback to starter templates
  }
  return createStarterProfiles();
}

export function saveKeymapProfiles(profiles: KeymapProfile[], bridge?: NexoraAndroidBridge): void {
  const serialized = JSON.stringify(profiles);
  try {
    localStorage.setItem(KEYMAPPER_STORAGE_KEY, serialized);
  } catch {
    // ignore storage quota errors
  }
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.keymapperSaveProfilesJson === 'function') {
    try {
      activeBridge.keymapperSaveProfilesJson(serialized);
    } catch {
      // ignore native bridge errors in preview
    }
  }
}

export function loadActiveKeymapProfileId(bridge?: NexoraAndroidBridge): string {
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.keymapperGetActiveProfileId === 'function') {
    try {
      const nativeId = activeBridge.keymapperGetActiveProfileId();
      if (nativeId) return nativeId;
    } catch {
      // ignore
    }
  }
  try {
    return localStorage.getItem(KEYMAPPER_ACTIVE_ID_KEY) || '';
  } catch {
    return '';
  }
}

export function saveActiveKeymapProfileId(id: string, bridge?: NexoraAndroidBridge): void {
  try {
    localStorage.setItem(KEYMAPPER_ACTIVE_ID_KEY, id);
  } catch {
    // ignore
  }
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.keymapperSetActiveProfileId === 'function') {
    try {
      activeBridge.keymapperSetActiveProfileId(id);
    } catch {
      // ignore
    }
  }
}

export function reorderNodeLayer(
  nodes: KeymapNode[],
  nodeId: string,
  direction: 'up' | 'down'
): KeymapNode[] {
  const sorted = [...nodes].sort((a, b) => a.layerOrder - b.layerOrder);
  const idx = sorted.findIndex((n) => n.id === nodeId);
  if (idx === -1) return nodes;
  const swapIdx = direction === 'up' ? idx + 1 : idx - 1;
  if (swapIdx < 0 || swapIdx >= sorted.length) return nodes;
  const tmp = sorted[idx];
  sorted[idx] = sorted[swapIdx];
  sorted[swapIdx] = tmp;
  return sorted.map((n, i) => ({ ...n, layerOrder: i + 1 }));
}

export function duplicateNode(node: KeymapNode, nextOrder: number): KeymapNode {
  return {
    ...node,
    id: `node-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: `${node.label} Copy`.slice(0, 24),
    xPercent: clampCoordPercent(node.xPercent + 4),
    yPercent: clampCoordPercent(node.yPercent + 4),
    layerOrder: nextOrder,
    secondaryKeys: node.secondaryKeys ? { ...node.secondaryKeys } : undefined,
  };
}
