import type { NexoraAndroidBridge } from './applicationLaunchManager';

export type PspGameFormat = 'ISO' | 'CSO' | 'PBP' | 'ELF' | 'PRX';
export type PpssppPresetId = 'battery_saver' | 'balanced' | 'performance' | 'high_graphics';
export type PpssppBackend = 'Vulkan' | 'OpenGL';
export type PpssppTextureFilter = 'Auto' | 'Nearest' | 'Linear';
export type PpssppTextureScalingType = 'xBRZ' | 'Hybrid' | 'Bicubic' | 'HybridBicubic';
export type PpssppDisplayScale = 'Stretch' | 'Fit' | '16:9' | '4:3';
export type PpssppAudioBackend = 'Auto' | 'OpenSL ES' | 'AAudio';
export type PsInputMode = 'touch' | 'gamepad' | 'keyboard';

export interface PspGameEntry {
  id: string;
  title: string;
  gameId: string | null;
  fileName: string;
  uri: string;
  format: PspGameFormat;
  platform: 'PSP';
  sizeBytes: number;
  description: string;
  coverDataUrl: string | null;
  accentHue: number;
  isFavorite: boolean;
  isInstalled: boolean;
  isDuplicate: boolean;
  playtimeMinutes: number;
  lastPlayedAtMs: number | null;
  addedAtMs: number;
  sourceKind: 'saf' | 'local_preview' | 'manual';
}

export type PspCoreErrorCode =
  | 'library_missing'
  | 'abi_mismatch'
  | 'jni_failed'
  | 'assets_missing'
  | 'assets_extract_failed'
  | 'core_init_failed'
  | 'renderer_unavailable'
  | null;

export interface PspCoreInitStep {
  id: string;
  label: string;
  status: 'ok' | 'missing' | 'error';
  detail: string;
}

export type PspDiagCheckStatus =
  | 'PASS'
  | 'FAIL'
  | 'MISSING'
  | 'NOT INSTALLED'
  | 'UNSUPPORTED';

export type PspSystemDiagStatus =
  | 'OK'
  | 'MISSING'
  | 'INCOMPATIBLE'
  | 'ERROR'
  | 'NOT TESTED';

export interface PspSummaryDiagRow {
  id:
    | 'ppsspp_jni'
    | 'abi_compatibility'
    | 'jni_bridge'
    | 'ppsspp_assets'
    | 'renderer'
    | 'audio_backend'
    | 'core_init';
  label: string;
  status: PspSystemDiagStatus;
  detail: string;
}

export interface PspNineCheckItem {
  id:
    | 'ppsspp_jni'
    | 'abi_match'
    | 'jni_bridge'
    | 'ppsspp_assets'
    | 'renderer'
    | 'audio_backend'
    | 'core_init'
    | 'game_loading'
    | 'launch_test';
  label: string;
  status: PspDiagCheckStatus;
  detail: string;
}

export interface PspLaunchTestResult {
  ok: boolean;
  launchTestPassed: boolean;
  gameLoaded: boolean;
  detail: string;
  missingJniSymbols: string[];
  checkedAtMs: number;
}

export interface PspAssetFileReport {
  name: string;
  inApk: boolean;
  extracted: boolean;
  readable: boolean;
  sizeBytes: number;
  sha256Match?: boolean;
  status: 'ok' | 'warning' | 'error';
  note: string;
}

export interface PspJniVerifyResult {
  ok: boolean;
  nativeLibLoaded: boolean;
  nativeBridgeLoaded: boolean;
  nativeBindingPresent: boolean;
  jniOnLoadFound: boolean;
  jniNativeAppSymbols: number;
  missingJniSymbols?: string[];
  loadedAbi: string | null;
  deviceAbi: string | null;
  loadedLibPath: string | null;
  error: string | null;
  checkedAtMs: number;
}

export interface PspAssetsVerifyResult {
  ok: boolean;
  apkAssetsPresent: boolean;
  extracted: boolean;
  extractPath: string | null;
  extractedFileCount: number;
  manifestVersion: string | null;
  missingFiles: string[];
  repaired: boolean;
  userDataPreserved?: boolean;
  error: string | null;
  files: PspAssetFileReport[];
  checkedAtMs: number;
}

export interface PspDiagnosticLogEntry {
  id: string;
  timestampMs: number;
  level: 'ok' | 'warning' | 'error' | 'info';
  source: string;
  message: string;
}

export interface PpssppStatus {
  installed: boolean;
  coreAvailable: boolean;
  coreState: 'CORE READY' | 'CORE NOT AVAILABLE';
  coreMode: 'integrated' | 'external_legacy';
  coreVersion: string;
  loadedAbi: string | null;
  deviceAbi: string | null;
  abiMatched: boolean;
  vulkanSupported: boolean;
  gles3Supported: boolean;
  nativeLibLoaded: boolean;
  nativeBridgeLoaded: boolean;
  jniFunctionsReady: boolean;
  nativeBindingPresent: boolean;
  embeddedActivityPresent: boolean;
  runtimeAssetsPresent: boolean;
  assetsExtracted: boolean;
  assetsExtractPath: string | null;
  missingAssets: string[];
  assetFiles?: PspAssetFileReport[];
  storageWritable?: boolean;
  freeStorageMb?: number | null;
  vulkanFallbackActive?: boolean;
  jniOnLoadFound?: boolean;
  jniNativeAppSymbols?: number;
  missingJniSymbols?: string[];
  loadedLibPath?: string | null;
  is64BitProcess?: boolean;
  coreInitialized: boolean;
  rendererReady: boolean;
  audioBackend: string;
  audioReady?: boolean;
  gameLoaded?: boolean;
  launchTestPassed?: boolean;
  errorCode: PspCoreErrorCode;
  technicalError: string | null;
  nativeLibDir: string | null;
  initSteps: PspCoreInitStep[];
  checkedAtMs: number | null;
  license: string;
  upstreamRepo: string;
  reason: string | null;
  packageName: string | null;
  edition: string;
  versionName: string | null;
  supportedAbis: string[];
  apkBundledPpssppAbis?: string[];
  officialSiteUrl: string;
  playStoreUrl: string;
}

export interface PspGameValidationResult {
  valid: boolean;
  detectedFormat: PspGameFormat | 'UNKNOWN';
  error: string | null;
}

export interface PspSaveStateFile {
  name: string;
  sizeBytes: number;
  updatedAtMs: number;
}

export interface PspSaveDataFolder {
  folderName: string;
  sizeBytes: number;
  updatedAtMs: number;
}

export interface PspSaveOverview {
  ok: boolean;
  saveStates: PspSaveStateFile[];
  saveDataFolders: PspSaveDataFolder[];
  storagePath: string | null;
}

export interface PpssppSettingsConfig {
  preset: PpssppPresetId;
  renderingResolution: 1 | 2 | 3 | 4;
  frameskipping: 0 | 1 | 2 | 3 | 4 | 5;
  autoFrameskip: boolean;
  textureFiltering: PpssppTextureFilter;
  anisotropicFiltering: 0 | 2 | 4 | 8 | 16;
  textureScalingLevel: 1 | 2 | 3 | 4 | 5;
  textureScalingType: PpssppTextureScalingType;
  deposterize: boolean;
  vsyncEnabled: boolean;
  renderingBackend: PpssppBackend;
  displayScaling: PpssppDisplayScale;
  bufferedRendering: boolean;
  hardwareTransform: boolean;
  softwareSkinning: boolean;
  lazyTextureCaching: boolean;
  splineBezierQuality: 0 | 1 | 2;
  audioEnabled: boolean;
  audioVolume: number;
  audioBackend: PpssppAudioBackend;
  audioLatency: 'Low' | 'Medium' | 'High';
  saveStateSlot: 0 | 1 | 2 | 3 | 4;
  autoSaveState: boolean;
  showFpsCounter: boolean;
  preferredInputMode: PsInputMode;
}

export interface PsControllerProfile {
  profileName: string;
  analogSensitivity: number;
  deadzonePct: number;
  touchLayout: 'standard' | 'compact' | 'minimal';
  touchOpacityPct: number;
  hideTouchControls: boolean;
  vibrationEnabled: boolean;
  buttonMap: Record<
    'cross' | 'circle' | 'square' | 'triangle' | 'l' | 'r' | 'start' | 'select',
    string
  >;
}

export interface PsHubScanSummary {
  ok: boolean;
  status: string;
  message?: string;
  totalScanned: number;
  duplicateCount: number;
  persisted?: boolean;
  games: PspGameEntry[];
}

export const PSHUB_LIBRARY_KEY = 'nexora.pshub.library.v1';
export const PSHUB_SETTINGS_KEY = 'nexora.pshub.settings.v1';
export const PSHUB_CONTROLLER_KEY = 'nexora.pshub.controller.v1';

export const OFFICIAL_PPSSPP_SITE = 'https://www.ppsspp.org/download/';
export const OFFICIAL_PPSSPP_PLAY_STORE =
  'https://play.google.com/store/apps/details?id=org.ppsspp.ppsspp';

export const SUPPORTED_PSP_EXTENSIONS = new Set<string>(['iso', 'cso', 'pbp', 'elf', 'prx']);

const DISC_ID_PATTERN =
  /(?:^|[^A-Z0-9])((?:ULUS|ULES|UCUS|UCES|ULJM|NPJH|NPUG|NPUH|NPEG|NPEZ|NPUZ|UCAS|ULAS)-?\d{5})(?=[^A-Z0-9]|$)/i;

export const PPSSPP_UPSTREAM_REPO = 'https://github.com/hrydgard/ppsspp';
export const PPSSPP_PINNED_VERSION = 'v1.18.1';
export const PPSSPP_LICENSE = 'GPL-2.0-or-later';
export const REQUIRED_PPSSPP_ASSETS = [
  'LICENSE.TXT',
  'ppge_atlas.zim',
  'ui_atlas.zim',
  'compat.ini',
  'nexora_ppsspp_manifest.json',
] as const;

export const DEFAULT_PPSSPP_SETTINGS: PpssppSettingsConfig = {
  preset: 'balanced',
  renderingResolution: 2,
  frameskipping: 0,
  autoFrameskip: true,
  textureFiltering: 'Auto',
  anisotropicFiltering: 4,
  textureScalingLevel: 1,
  textureScalingType: 'xBRZ',
  deposterize: false,
  vsyncEnabled: true,
  renderingBackend: 'Vulkan',
  displayScaling: 'Fit',
  bufferedRendering: true,
  hardwareTransform: true,
  softwareSkinning: true,
  lazyTextureCaching: false,
  splineBezierQuality: 1,
  audioEnabled: true,
  audioVolume: 85,
  audioBackend: 'Auto',
  audioLatency: 'Medium',
  saveStateSlot: 0,
  autoSaveState: false,
  showFpsCounter: true,
  preferredInputMode: 'gamepad',
};

export const DEFAULT_CONTROLLER_PROFILE: PsControllerProfile = {
  profileName: 'Default PSP Layout',
  analogSensitivity: 1.0,
  deadzonePct: 12,
  touchLayout: 'standard',
  touchOpacityPct: 70,
  hideTouchControls: false,
  vibrationEnabled: true,
  buttonMap: {
    cross: 'K / Button A',
    circle: 'L / Button B',
    square: 'J / Button X',
    triangle: 'I / Button Y',
    l: 'Q / LB',
    r: 'E / RB',
    start: 'Enter / Start',
    select: 'Backspace / Select',
  },
};

export const PPSSPP_PRESETS: Record<
  PpssppPresetId,
  {
    label: string;
    subtitle: string;
    patch: Partial<PpssppSettingsConfig>;
  }
> = {
  battery_saver: {
    label: 'Battery Saver',
    subtitle: '1x PSP, frameskip otomatis, lazy texture caching, hemat daya.',
    patch: {
      preset: 'battery_saver',
      renderingResolution: 1,
      frameskipping: 1,
      autoFrameskip: true,
      textureFiltering: 'Nearest',
      anisotropicFiltering: 0,
      textureScalingLevel: 1,
      deposterize: false,
      vsyncEnabled: true,
      bufferedRendering: true,
      hardwareTransform: true,
      softwareSkinning: true,
      lazyTextureCaching: true,
      splineBezierQuality: 0,
    },
  },
  balanced: {
    label: 'Balanced',
    subtitle: 'Seimbang antara visual 2x PSP dan stabilitas suhu perangkat.',
    patch: {
      preset: 'balanced',
      renderingResolution: 2,
      frameskipping: 0,
      autoFrameskip: true,
      textureFiltering: 'Auto',
      anisotropicFiltering: 4,
      textureScalingLevel: 1,
      deposterize: false,
      vsyncEnabled: true,
      bufferedRendering: true,
      hardwareTransform: true,
      softwareSkinning: true,
      lazyTextureCaching: false,
      splineBezierQuality: 1,
    },
  },
  performance: {
    label: 'Performance',
    subtitle: 'Prioritas FPS tinggi: skip buffer effects, AF off, lazy cache.',
    patch: {
      preset: 'performance',
      renderingResolution: 1,
      frameskipping: 1,
      autoFrameskip: true,
      textureFiltering: 'Linear',
      anisotropicFiltering: 0,
      textureScalingLevel: 1,
      deposterize: false,
      vsyncEnabled: false,
      bufferedRendering: false,
      hardwareTransform: true,
      softwareSkinning: true,
      lazyTextureCaching: true,
      splineBezierQuality: 0,
    },
  },
  high_graphics: {
    label: 'High Graphics',
    subtitle: 'Resolusi 3x PSP, AF 16x, xBRZ 2x & deposterize (GPU kuat).',
    patch: {
      preset: 'high_graphics',
      renderingResolution: 3,
      frameskipping: 0,
      autoFrameskip: false,
      textureFiltering: 'Linear',
      anisotropicFiltering: 16,
      textureScalingLevel: 2,
      textureScalingType: 'xBRZ',
      deposterize: true,
      vsyncEnabled: true,
      bufferedRendering: true,
      hardwareTransform: true,
      softwareSkinning: true,
      lazyTextureCaching: false,
      splineBezierQuality: 2,
    },
  },
};

export type PspBoosterModeId = 'balanced' | 'performance' | 'max_performance';

export interface PspBoosterModeMeta {
  id: PspBoosterModeId;
  label: string;
  badge: string;
  subtitle: string;
  presetId: PpssppPresetId;
  settingsPatch: Partial<PpssppSettingsConfig>;
}

export const PSP_BOOSTER_MODES: PspBoosterModeMeta[] = [
  {
    id: 'balanced',
    label: 'Balanced',
    badge: 'BALANCED',
    subtitle: 'Visual 2x PSP seimbang dengan VSync & suhu stabil.',
    presetId: 'balanced',
    settingsPatch: {
      ...PPSSPP_PRESETS.balanced.patch,
      hardwareTransform: true,
    },
  },
  {
    id: 'performance',
    label: 'Performance',
    badge: 'PERFORMANCE',
    subtitle: '1x PSP, Auto Frameskip, AF Off & Lazy Texture Caching.',
    presetId: 'performance',
    settingsPatch: {
      ...PPSSPP_PRESETS.performance.patch,
      hardwareTransform: true,
    },
  },
  {
    id: 'max_performance',
    label: 'Max Performance',
    badge: 'MAX PERFORMANCE',
    subtitle: '1x PSP, Skip Buffer, Hardware Transform & VSync Off untuk FPS maksimal (tanpa overclock).',
    presetId: 'performance',
    settingsPatch: {
      preset: 'performance',
      renderingResolution: 1,
      frameskipping: 1,
      autoFrameskip: true,
      textureFiltering: 'Nearest',
      anisotropicFiltering: 0,
      textureScalingLevel: 1,
      deposterize: false,
      vsyncEnabled: false,
      bufferedRendering: false,
      hardwareTransform: true,
      softwareSkinning: true,
      lazyTextureCaching: true,
      splineBezierQuality: 0,
    },
  },
];

export type PspCoreMonitorState = 'Installed' | 'Missing' | 'Failed' | 'Not Tested';

export function derivePspCoreMonitorState(
  status: PpssppStatus,
  isNativeBridgeAvailable: boolean
): PspCoreMonitorState {
  if (!isNativeBridgeAvailable || status.checkedAtMs === null) {
    return 'Not Tested';
  }
  if (status.coreAvailable) {
    return 'Installed';
  }
  if (
    status.errorCode === 'library_missing' ||
    status.errorCode === 'assets_missing' ||
    !status.nativeLibLoaded
  ) {
    return 'Missing';
  }
  return 'Failed';
}

export function normalizePspGameTitle(fileName: string): string {
  const withoutExt = fileName.replace(/\.(iso|cso|pbp|elf|prx)$/i, '');
  return withoutExt
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim() || 'Untitled PSP Game';
}

export function extractPspDiscIdFromText(text: string): string | null {
  const match = DISC_ID_PATTERN.exec(text);
  if (!match?.[1]) return null;
  return match[1].toUpperCase().replace(/-/g, '');
}

export function extractPspDiscIdFromBytes(bytes: Uint8Array): string | null {
  const limit = Math.min(bytes.length, 131072);
  let text = '';
  for (let i = 0; i < limit; i++) {
    const code = bytes[i];
    text += code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
  }
  return extractPspDiscIdFromText(text);
}

/**
 * Validasi header biner game PSP secara nyata (ISO9660 CD001 di offset 0x8000,
 * CSO CISO magic + blockSize, PBP \\0PBP, dan ELF \\x7fELF) sebelum launch.
 */
export function validatePspGameBytes(
  headerBytes: Uint8Array,
  pvdBytes: Uint8Array | null,
  fileSizeBytes: number,
  fileName: string
): PspGameValidationResult {
  if (!Number.isFinite(fileSizeBytes) || fileSizeBytes <= 0) {
    return { valid: false, detectedFormat: 'UNKNOWN', error: 'Ukuran file game kosong (0 byte).' };
  }
  if (headerBytes.length < 4) {
    return { valid: false, detectedFormat: 'UNKNOWN', error: 'Header file terlalu pendek.' };
  }

  // CSO ("CISO" magic)
  if (
    headerBytes[0] === 0x43 &&
    headerBytes[1] === 0x49 &&
    headerBytes[2] === 0x53 &&
    headerBytes[3] === 0x4f
  ) {
    if (fileSizeBytes < 64 || headerBytes.length < 20) {
      return { valid: false, detectedFormat: 'UNKNOWN', error: 'Header CSO terpotong (< 64 byte).' };
    }
    const dv = new DataView(headerBytes.buffer, headerBytes.byteOffset, headerBytes.byteLength);
    const totalLo = dv.getUint32(8, true);
    const totalHi = dv.getUint32(12, true);
    const blockSize = dv.getUint32(16, true);
    if (
      (totalLo === 0 && totalHi === 0) ||
      blockSize === 0 ||
      (blockSize & (blockSize - 1)) !== 0 ||
      blockSize > 65536
    ) {
      return {
        valid: false,
        detectedFormat: 'UNKNOWN',
        error: 'Header CSO tidak valid (totalBytes atau blockSize rusak).',
      };
    }
    return { valid: true, detectedFormat: 'CSO', error: null };
  }

  // PBP ("\0PBP")
  if (
    headerBytes[0] === 0x00 &&
    headerBytes[1] === 0x50 &&
    headerBytes[2] === 0x42 &&
    headerBytes[3] === 0x50
  ) {
    return { valid: true, detectedFormat: 'PBP', error: null };
  }

  // ELF ("\x7fELF")
  if (
    headerBytes[0] === 0x7f &&
    headerBytes[1] === 0x45 &&
    headerBytes[2] === 0x4c &&
    headerBytes[3] === 0x46
  ) {
    return { valid: true, detectedFormat: 'ELF', error: null };
  }

  // ISO9660 Primary Volume Descriptor at sector 16 (offset 0x8000 = 32768)
  if (fileSizeBytes >= 0x8800 && pvdBytes && pvdBytes.length >= 40) {
    const isCd001 =
      pvdBytes[0] === 0x01 &&
      pvdBytes[1] === 0x43 &&
      pvdBytes[2] === 0x44 &&
      pvdBytes[3] === 0x30 &&
      pvdBytes[4] === 0x30 &&
      pvdBytes[5] === 0x31;
    if (isCd001) {
      let sysId = '';
      for (let i = 8; i < Math.min(40, pvdBytes.length); i++) {
        sysId += String.fromCharCode(pvdBytes[i]);
      }
      if (sysId.includes('PSP GAME') || fileName.toLowerCase().endsWith('.iso')) {
        return { valid: true, detectedFormat: 'ISO', error: null };
      }
      return {
        valid: false,
        detectedFormat: 'UNKNOWN',
        error: 'File ISO9660 valid tetapi bukan disc UMD PSP GAME.',
      };
    }
  }

  return {
    valid: false,
    detectedFormat: 'UNKNOWN',
    error: 'Header file tidak dikenali sebagai ISO9660 PSP, CSO (CISO), PBP, atau ELF yang valid.',
  };
}

export function hashAccentHue(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash * 31 + input.charCodeAt(i)) % 360;
  }
  // Keep hues inside electric blue / indigo / cyan / violet spectrum (195–275)
  return 195 + (Math.abs(hash) % 80);
}

export function detectDuplicatePspGames(games: PspGameEntry[]): {
  marked: PspGameEntry[];
  duplicateCount: number;
} {
  const seen = new Set<string>();
  let duplicateCount = 0;
  const marked = games.map((g) => {
    const key = g.gameId
      ? `id:${g.gameId.toUpperCase()}`
      : `fs:${g.title.toLowerCase()}:${g.sizeBytes}`;
    const isDuplicate = seen.has(key);
    seen.add(key);
    if (isDuplicate) duplicateCount++;
    return { ...g, isDuplicate };
  });
  return { marked, duplicateCount };
}

export function generatePpssppIniSnippet(
  cfg: PpssppSettingsConfig,
  controller: PsControllerProfile = DEFAULT_CONTROLLER_PROFILE
): string {
  const backendCode = cfg.renderingBackend === 'Vulkan' ? 3 : 0;
  const filterCode =
    cfg.textureFiltering === 'Auto' ? 1 : cfg.textureFiltering === 'Nearest' ? 2 : 3;
  const afLevel =
    cfg.anisotropicFiltering === 0
      ? 0
      : cfg.anisotropicFiltering === 2
        ? 1
        : cfg.anisotropicFiltering === 4
          ? 2
          : cfg.anisotropicFiltering === 8
            ? 3
            : 4;
  const texScaleTypeCode =
    cfg.textureScalingType === 'xBRZ'
      ? 0
      : cfg.textureScalingType === 'Hybrid'
        ? 1
        : cfg.textureScalingType === 'Bicubic'
          ? 2
          : 3;
  const audioBackendCode =
    cfg.audioBackend === 'Auto' ? 0 : cfg.audioBackend === 'OpenSL ES' ? 1 : 2;
  const audioLatencyCode = cfg.audioLatency === 'Low' ? 0 : cfg.audioLatency === 'Medium' ? 1 : 2;

  return [
    '# Generated by NEXORA Integrated PSP Emulator (PPSSPP GPL-2.0-or-later)',
    `# Preset: ${cfg.preset}`,
    '[Graphics]',
    `GraphicsBackend = ${backendCode} (${cfg.renderingBackend})`,
    `InternalResolution = ${cfg.renderingResolution}`,
    `RenderingMode = ${cfg.bufferedRendering ? 1 : 0}`,
    `FrameSkip = ${cfg.frameskipping}`,
    `AutoFrameSkip = ${cfg.autoFrameskip ? 'True' : 'False'}`,
    `TextureFiltering = ${filterCode}`,
    `AnisotropyLevel = ${afLevel}`,
    `TexScalingLevel = ${cfg.textureScalingLevel}`,
    `TexScalingType = ${texScaleTypeCode}`,
    `TexDeposterize = ${cfg.deposterize ? 'True' : 'False'}`,
    `VSyncInterval = ${cfg.vsyncEnabled ? 'True' : 'False'}`,
    `HardwareTransform = ${cfg.hardwareTransform ? 'True' : 'False'}`,
    `SoftwareSkinning = ${cfg.softwareSkinning ? 'True' : 'False'}`,
    `LazyTextureCaching = ${cfg.lazyTextureCaching ? 'True' : 'False'}`,
    `SplineBezierQuality = ${cfg.splineBezierQuality}`,
    `ShowFPSCounter = ${cfg.showFpsCounter ? 1 : 0}`,
    `DisplayStretch = ${cfg.displayScaling === 'Stretch' ? 'True' : 'False'}`,
    '',
    '[Sound]',
    `Enable = ${cfg.audioEnabled ? 'True' : 'False'}`,
    `GlobalVolume = ${Math.round(Math.max(0, Math.min(100, cfg.audioVolume)) * 0.1)}`,
    `AudioBackend = ${audioBackendCode}`,
    `AudioLatency = ${audioLatencyCode}`,
    '',
    '[Control]',
    `ShowTouchControls = ${controller.hideTouchControls ? 'False' : 'True'}`,
    `TouchButtonOpacity = ${Math.max(10, Math.min(100, Math.round(controller.touchOpacityPct)))}`,
    `AnalogDeadzone = ${(controller.deadzonePct / 100).toFixed(2)}`,
    `AnalogSensitivity = ${controller.analogSensitivity.toFixed(2)}`,
    `HapticFeedback = ${controller.vibrationEnabled ? 'True' : 'False'}`,
    '',
    '[General]',
    `StateSlot = ${cfg.saveStateSlot}`,
    `AutoLoadSaveState = ${cfg.autoSaveState ? 1 : 0}`,
  ].join('\n');
}

export function formatFileSizeBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '—';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(2)} GB`;
  return `${Math.round(mb)} MB`;
}

export function formatPlaytimeMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return '0m';
  if (minutes < 60) return `${Math.round(minutes)}m`;
  const hours = minutes / 60;
  return `${hours >= 10 ? hours.toFixed(0) : hours.toFixed(1)}h`;
}

export function formatLastPlayed(ms: number | null): string {
  if (!ms || !Number.isFinite(ms)) return 'Belum dimainkan';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Baru saja';
  if (diffMin < 60) return `${diffMin} mnt lalu`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} jam lalu`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} hari lalu`;
}

export function parsePpssppStatusJson(rawJson: string): PpssppStatus {
  const validErrorCodes = new Set<NonNullable<PspCoreErrorCode>>([
    'library_missing',
    'abi_mismatch',
    'jni_failed',
    'assets_missing',
    'assets_extract_failed',
    'core_init_failed',
    'renderer_unavailable',
  ]);
  const fallback: PpssppStatus = {
    installed: false,
    coreAvailable: false,
    coreState: 'CORE NOT AVAILABLE',
    coreMode: 'integrated',
    coreVersion: PPSSPP_PINNED_VERSION,
    loadedAbi: null,
    deviceAbi: null,
    abiMatched: false,
    vulkanSupported: false,
    gles3Supported: false,
    nativeLibLoaded: false,
    nativeBridgeLoaded: false,
    jniFunctionsReady: false,
    nativeBindingPresent: false,
    embeddedActivityPresent: false,
    runtimeAssetsPresent: false,
    assetsExtracted: false,
    assetsExtractPath: null,
    missingAssets: [],
    assetFiles: REQUIRED_PPSSPP_ASSETS.map((name) => ({
      name,
      inApk: false,
      extracted: false,
      readable: false,
      sizeBytes: 0,
      status: 'error',
      note:
        name === 'ui_atlas.zim'
          ? 'Belum tersedia (PPSSPP v1.18.1 resmi memakai ui_atlas.zim, bukan ui_atlas.zip).'
          : 'Belum tersedia pada mode ini. Jalankan APK dari workflow nexora-debug-ota.yml, nexora-android-build.yml, atau nexora-psp-build.yml.',
    })),
    storageWritable: false,
    freeStorageMb: null,
    vulkanFallbackActive: false,
    jniOnLoadFound: false,
    jniNativeAppSymbols: 0,
    loadedLibPath: null,
    is64BitProcess: false,
    coreInitialized: false,
    rendererReady: false,
    audioBackend: 'Auto',
    errorCode: 'library_missing',
    technicalError: 'libppsspp_jni.so belum dikompilasi/dikemas ke dalam build ini.',
    nativeLibDir: null,
    initSteps: [],
    checkedAtMs: null,
    license: PPSSPP_LICENSE,
    upstreamRepo: PPSSPP_UPSTREAM_REPO,
    reason: 'native_core_not_bundled',
    packageName: null,
    edition: 'CORE NOT AVAILABLE',
    versionName: PPSSPP_PINNED_VERSION,
    supportedAbis: [],
    apkBundledPpssppAbis: [],
    officialSiteUrl: PPSSPP_UPSTREAM_REPO,
    playStoreUrl: OFFICIAL_PPSSPP_PLAY_STORE,
  };
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const loadedAbi = typeof obj.loadedAbi === 'string' && obj.loadedAbi.trim() ? obj.loadedAbi : null;
    const deviceAbi = typeof obj.deviceAbi === 'string' && obj.deviceAbi.trim() ? obj.deviceAbi : null;

    const nativeLibLoaded = obj.nativeLibLoaded === true;
    const abiMatchedRaw =
      typeof obj.abiMatched === 'boolean'
        ? obj.abiMatched
        : Boolean(nativeLibLoaded && loadedAbi && deviceAbi && loadedAbi === deviceAbi);
    const abiMatched = Boolean(nativeLibLoaded && abiMatchedRaw && (!loadedAbi || !deviceAbi || loadedAbi === deviceAbi));

    const nativeBridgeLoaded =
      typeof obj.nativeBridgeLoaded === 'boolean' ? obj.nativeBridgeLoaded : nativeLibLoaded;
    const jniFunctionsReady = obj.jniFunctionsReady === true;
    const nativeBindingPresent =
      typeof obj.nativeBindingPresent === 'boolean' ? obj.nativeBindingPresent : jniFunctionsReady;
    const runtimeAssetsPresent = obj.runtimeAssetsPresent === true;
    const assetsExtracted =
      typeof obj.assetsExtracted === 'boolean' ? obj.assetsExtracted : runtimeAssetsPresent;
    const rendererReady = obj.rendererReady === true;
    const reportedCoreAvailable =
      typeof obj.coreAvailable === 'boolean' ? obj.coreAvailable : Boolean(obj.installed);
    const coreInitialized =
      typeof obj.coreInitialized === 'boolean' ? obj.coreInitialized : reportedCoreAvailable;

    // Never allow CORE READY unless every mandatory component is genuinely ready.
    const allMandatoryReady =
      nativeLibLoaded &&
      abiMatched &&
      nativeBridgeLoaded &&
      jniFunctionsReady &&
      nativeBindingPresent &&
      runtimeAssetsPresent &&
      assetsExtracted &&
      rendererReady &&
      coreInitialized;

    const coreAvailable = reportedCoreAvailable && allMandatoryReady;
    const coreState = coreAvailable ? 'CORE READY' : 'CORE NOT AVAILABLE';

    const missingAssets = Array.isArray(obj.missingAssets)
      ? obj.missingAssets.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];

    const assetFiles: PspAssetFileReport[] = Array.isArray(obj.assetFiles)
      ? obj.assetFiles
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => {
            const name = typeof x.name === 'string' ? x.name : 'unknown';
            const inApk = x.inApk === true;
            const extracted = x.extracted === true;
            const readable = x.readable === true;
            const sizeBytes = typeof x.sizeBytes === 'number' && Number.isFinite(x.sizeBytes) ? x.sizeBytes : 0;
            const rawSt = x.status;
            const status: PspAssetFileReport['status'] =
              rawSt === 'ok' && inApk && readable && sizeBytes > 0
                ? 'ok'
                : rawSt === 'warning' || (inApk && !readable) || (!inApk && readable)
                  ? 'warning'
                  : 'error';
            const note = typeof x.note === 'string' ? x.note : '';
            return { name, inApk, extracted, readable, sizeBytes, status, note };
          })
      : [];

    const initSteps: PspCoreInitStep[] = Array.isArray(obj.initSteps)
      ? obj.initSteps
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => {
            const rawStatus = x.status;
            const status: PspCoreInitStep['status'] =
              rawStatus === 'ok' || rawStatus === 'error' || rawStatus === 'missing'
                ? rawStatus
                : 'missing';
            return {
              id: typeof x.id === 'string' ? x.id : 'step',
              label: typeof x.label === 'string' ? x.label : 'Component',
              status,
              detail: typeof x.detail === 'string' ? x.detail : '',
            };
          })
      : [];

    const rawErrorCode = typeof obj.errorCode === 'string' ? obj.errorCode : null;
    let errorCode: PspCoreErrorCode =
      rawErrorCode && validErrorCodes.has(rawErrorCode as NonNullable<PspCoreErrorCode>)
        ? (rawErrorCode as NonNullable<PspCoreErrorCode>)
        : null;
    if (!coreAvailable && !errorCode) {
      if (!nativeLibLoaded) errorCode = 'library_missing';
      else if (!abiMatched) errorCode = 'abi_mismatch';
      else if (!nativeBridgeLoaded || !jniFunctionsReady || !nativeBindingPresent) errorCode = 'jni_failed';
      else if (!runtimeAssetsPresent) errorCode = 'assets_missing';
      else if (!assetsExtracted) errorCode = 'assets_extract_failed';
      else if (!rendererReady) errorCode = 'renderer_unavailable';
      else if (!coreInitialized) errorCode = 'core_init_failed';
    }

    const techErr =
      typeof obj.technicalError === 'string' && obj.technicalError.trim()
        ? obj.technicalError
        : typeof obj.detail === 'string' && obj.detail.trim()
          ? obj.detail
          : coreAvailable
            ? null
            : fallback.technicalError;

    return {
      installed: coreAvailable,
      coreAvailable,
      coreState,
      coreMode: obj.coreMode === 'external_legacy' ? 'external_legacy' : 'integrated',
      coreVersion:
        typeof obj.coreVersion === 'string' ? obj.coreVersion : PPSSPP_PINNED_VERSION,
      loadedAbi,
      deviceAbi,
      abiMatched,
      vulkanSupported: obj.vulkanSupported === true,
      gles3Supported: obj.gles3Supported === true,
      nativeLibLoaded,
      nativeBridgeLoaded,
      jniFunctionsReady,
      nativeBindingPresent,
      embeddedActivityPresent: obj.embeddedActivityPresent === true,
      runtimeAssetsPresent,
      assetsExtracted,
      assetsExtractPath:
        typeof obj.assetsExtractPath === 'string' && obj.assetsExtractPath.trim()
          ? obj.assetsExtractPath
          : null,
      missingAssets,
      assetFiles: assetFiles.length > 0 ? assetFiles : fallback.assetFiles,
      storageWritable: obj.storageWritable === true,
      freeStorageMb:
        typeof obj.freeStorageMb === 'number' && Number.isFinite(obj.freeStorageMb)
          ? obj.freeStorageMb
          : null,
      vulkanFallbackActive: obj.vulkanFallbackActive === true || (obj.vulkanSupported === false && obj.gles3Supported === true),
      jniOnLoadFound: obj.jniOnLoadFound === true,
      jniNativeAppSymbols:
        typeof obj.jniNativeAppSymbols === 'number' && Number.isFinite(obj.jniNativeAppSymbols)
          ? obj.jniNativeAppSymbols
          : 0,
      missingJniSymbols: Array.isArray(obj.missingJniSymbols)
        ? obj.missingJniSymbols.filter((s): s is string => typeof s === 'string')
        : [],
      loadedLibPath:
        typeof obj.loadedLibPath === 'string' && obj.loadedLibPath.trim()
          ? obj.loadedLibPath
          : null,
      is64BitProcess: obj.is64BitProcess === true,
      coreInitialized: coreInitialized && nativeLibLoaded,
      rendererReady,
      audioBackend: typeof obj.audioBackend === 'string' ? obj.audioBackend : 'Auto',
      audioReady:
        typeof obj.audioReady === 'boolean'
          ? obj.audioReady
          : typeof obj.audioBackend === 'string' &&
            obj.audioBackend !== 'Unavailable' &&
            obj.audioBackend !== 'None' &&
            nativeLibLoaded,
      gameLoaded: obj.gameLoaded === true,
      launchTestPassed: obj.launchTestPassed === true,
      errorCode: coreAvailable ? null : errorCode,
      technicalError: coreAvailable ? null : techErr,
      nativeLibDir:
        typeof obj.nativeLibDir === 'string' && obj.nativeLibDir.trim()
          ? obj.nativeLibDir
          : null,
      initSteps,
      checkedAtMs: typeof obj.checkedAtMs === 'number' && Number.isFinite(obj.checkedAtMs)
        ? obj.checkedAtMs
        : null,
      license: typeof obj.license === 'string' ? obj.license : PPSSPP_LICENSE,
      upstreamRepo:
        typeof obj.upstreamRepo === 'string' ? obj.upstreamRepo : PPSSPP_UPSTREAM_REPO,
      reason: typeof obj.reason === 'string' ? obj.reason : null,
      packageName: typeof obj.packageName === 'string' ? obj.packageName : null,
      edition: coreAvailable
        ? typeof obj.edition === 'string'
          ? obj.edition
          : `PPSSPP Integrated (${PPSSPP_PINNED_VERSION})`
        : 'CORE NOT AVAILABLE',
      versionName: typeof obj.versionName === 'string' ? obj.versionName : PPSSPP_PINNED_VERSION,
      supportedAbis: Array.isArray(obj.supportedAbis)
        ? obj.supportedAbis.filter((s): s is string => typeof s === 'string')
        : [],
      apkBundledPpssppAbis: Array.isArray(obj.apkBundledPpssppAbis)
        ? obj.apkBundledPpssppAbis.filter((s): s is string => typeof s === 'string')
        : [],
      officialSiteUrl:
        typeof obj.officialSiteUrl === 'string' ? obj.officialSiteUrl : PPSSPP_UPSTREAM_REPO,
      playStoreUrl:
        typeof obj.playStoreUrl === 'string' ? obj.playStoreUrl : OFFICIAL_PPSSPP_PLAY_STORE,
    };
  } catch {
    return fallback;
  }
}

export function parsePspJniVerifyJson(rawJson: string): PspJniVerifyResult {
  const now = Date.now();
  const fallback: PspJniVerifyResult = {
    ok: false,
    nativeLibLoaded: false,
    nativeBridgeLoaded: false,
    nativeBindingPresent: false,
    jniOnLoadFound: false,
    jniNativeAppSymbols: 0,
    loadedAbi: null,
    deviceAbi: null,
    loadedLibPath: null,
    error: 'Gagal membaca hasil verifikasi JNI.',
    checkedAtMs: now,
  };
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const nativeLibLoaded = obj.nativeLibLoaded === true;
    const nativeBridgeLoaded = obj.nativeBridgeLoaded === true;
    const nativeBindingPresent = obj.nativeBindingPresent === true;
    const jniOnLoadFound = obj.jniOnLoadFound === true;
    const jniNativeAppSymbols =
      typeof obj.jniNativeAppSymbols === 'number' && Number.isFinite(obj.jniNativeAppSymbols)
        ? obj.jniNativeAppSymbols
        : 0;
    const ok =
      obj.ok === true &&
      nativeLibLoaded &&
      nativeBridgeLoaded &&
      nativeBindingPresent &&
      (jniOnLoadFound || jniNativeAppSymbols > 0);
    return {
      ok,
      nativeLibLoaded,
      nativeBridgeLoaded,
      nativeBindingPresent,
      jniOnLoadFound,
      jniNativeAppSymbols,
      loadedAbi: typeof obj.loadedAbi === 'string' && obj.loadedAbi.trim() ? obj.loadedAbi : null,
      deviceAbi: typeof obj.deviceAbi === 'string' && obj.deviceAbi.trim() ? obj.deviceAbi : null,
      loadedLibPath:
        typeof obj.loadedLibPath === 'string' && obj.loadedLibPath.trim()
          ? obj.loadedLibPath
          : null,
      error: ok
        ? null
        : typeof obj.error === 'string' && obj.error.trim()
          ? obj.error
          : 'libppsspp_jni.so atau simbol JNI_OnLoad / NativeApp_* tidak ditemukan.',
      checkedAtMs:
        typeof obj.checkedAtMs === 'number' && Number.isFinite(obj.checkedAtMs)
          ? obj.checkedAtMs
          : now,
    };
  } catch {
    return fallback;
  }
}

export function parsePspAssetsVerifyJson(rawJson: string): PspAssetsVerifyResult {
  const now = Date.now();
  const fallback: PspAssetsVerifyResult = {
    ok: false,
    apkAssetsPresent: false,
    extracted: false,
    extractPath: null,
    extractedFileCount: 0,
    manifestVersion: null,
    missingFiles: [...REQUIRED_PPSSPP_ASSETS],
    repaired: false,
    error: 'Gagal membaca hasil verifikasi assets PPSSPP.',
    files: REQUIRED_PPSSPP_ASSETS.map((name) => ({
      name,
      inApk: false,
      extracted: false,
      readable: false,
      sizeBytes: 0,
      status: 'error',
      note: 'Belum diverifikasi.',
    })),
    checkedAtMs: now,
  };
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const apkAssetsPresent = obj.apkAssetsPresent === true;
    const extracted = obj.extracted === true;
    const missingFiles = Array.isArray(obj.missingFiles)
      ? obj.missingFiles.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      : [];
    const files: PspAssetFileReport[] = Array.isArray(obj.files)
      ? obj.files
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => {
            const name = typeof x.name === 'string' ? x.name : 'unknown';
            const inApk = x.inApk === true;
            const isExt = x.extracted === true;
            const readable = x.readable === true;
            const sizeBytes = typeof x.sizeBytes === 'number' && Number.isFinite(x.sizeBytes) ? x.sizeBytes : 0;
            const rawSt = x.status;
            const status: PspAssetFileReport['status'] =
              rawSt === 'ok' && inApk && readable && sizeBytes > 0
                ? 'ok'
                : rawSt === 'warning' || (inApk && !readable) || (!inApk && readable)
                  ? 'warning'
                  : 'error';
            const note = typeof x.note === 'string' ? x.note : '';
            return { name, inApk, extracted: isExt, readable, sizeBytes, status, note };
          })
      : [];
    const ok = obj.ok === true && apkAssetsPresent && extracted && missingFiles.length === 0;
    return {
      ok,
      apkAssetsPresent,
      extracted,
      extractPath:
        typeof obj.extractPath === 'string' && obj.extractPath.trim() ? obj.extractPath : null,
      extractedFileCount:
        typeof obj.extractedFileCount === 'number' && Number.isFinite(obj.extractedFileCount)
          ? obj.extractedFileCount
          : 0,
      manifestVersion:
        typeof obj.manifestVersion === 'string' && obj.manifestVersion.trim()
          ? obj.manifestVersion
          : null,
      missingFiles,
      repaired: obj.repaired === true && ok,
      error: ok
        ? null
        : typeof obj.error === 'string' && obj.error.trim()
          ? obj.error
          : missingFiles.length > 0
            ? `File assets PPSSPP hilang: ${missingFiles.join(', ')}`
            : 'Assets PPSSPP belum tersedia atau gagal diekstrak.',
      files: files.length > 0 ? files : fallback.files,
      checkedAtMs:
        typeof obj.checkedAtMs === 'number' && Number.isFinite(obj.checkedAtMs)
          ? obj.checkedAtMs
          : now,
    };
  } catch {
    return fallback;
  }
}

export function parsePspLaunchTestJson(rawJson: string): PspLaunchTestResult {
  const now = Date.now();
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const launchTestPassed = obj.launchTestPassed === true && obj.ok === true;
    return {
      ok: launchTestPassed,
      launchTestPassed,
      gameLoaded: obj.gameLoaded === true,
      detail:
        typeof obj.detail === 'string' && obj.detail.trim()
          ? obj.detail
          : launchTestPassed
            ? 'Launch self-test PASS.'
            : 'Launch self-test FAIL.',
      missingJniSymbols: Array.isArray(obj.missingJniSymbols)
        ? obj.missingJniSymbols.filter((s): s is string => typeof s === 'string')
        : [],
      checkedAtMs:
        typeof obj.checkedAtMs === 'number' && Number.isFinite(obj.checkedAtMs)
          ? obj.checkedAtMs
          : now,
    };
  } catch {
    return {
      ok: false,
      launchTestPassed: false,
      gameLoaded: false,
      detail: 'Gagal membaca hasil Emulator Launch Test.',
      missingJniSymbols: [],
      checkedAtMs: now,
    };
  }
}

export function evaluatePspNinePointDiagnostics(
  status: PpssppStatus,
  isNativeBridgeAvailable: boolean,
  launchTest?: PspLaunchTestResult | null,
  libraryGameCount = 0
): PspNineCheckItem[] {
  const unsupportedAbi =
    Boolean(status.deviceAbi) &&
    status.deviceAbi !== 'arm64-v8a' &&
    status.deviceAbi !== 'armeabi-v7a';

  const jniLibStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : status.nativeLibLoaded
      ? 'PASS'
      : status.errorCode === 'abi_mismatch'
        ? 'FAIL'
        : 'MISSING';

  const abiStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'UNSUPPORTED'
    : unsupportedAbi
      ? 'UNSUPPORTED'
      : !status.nativeLibLoaded
        ? 'MISSING'
        : status.abiMatched
          ? 'PASS'
          : 'FAIL';

  const jniBridgeStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : status.nativeBridgeLoaded &&
        status.nativeBindingPresent &&
        status.jniFunctionsReady
      ? 'PASS'
      : status.nativeLibLoaded || (status.nativeBridgeLoaded && !status.nativeBindingPresent)
        ? 'FAIL'
        : !status.nativeBridgeLoaded
          ? 'FAIL'
          : 'MISSING';

  const assetsStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : status.runtimeAssetsPresent &&
        status.assetsExtracted &&
        status.missingAssets.length === 0
      ? 'PASS'
      : status.runtimeAssetsPresent && !status.assetsExtracted
        ? 'FAIL'
        : 'MISSING';

  const rendererStatus: PspDiagCheckStatus =
    status.rendererReady && (status.vulkanSupported || status.gles3Supported)
      ? 'PASS'
      : !isNativeBridgeAvailable
        ? 'UNSUPPORTED'
        : 'FAIL';

  const audioAvailable =
    status.audioReady === true ||
    (isNativeBridgeAvailable &&
      status.audioBackend !== 'Unavailable' &&
      status.audioBackend !== 'None' &&
      status.nativeLibLoaded);
  const audioStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'UNSUPPORTED'
    : audioAvailable
      ? 'PASS'
      : status.nativeLibLoaded
        ? 'FAIL'
        : 'MISSING';

  const coreInitStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : status.coreInitialized && status.coreAvailable
      ? 'PASS'
      : status.nativeLibLoaded
        ? 'FAIL'
        : 'MISSING';

  const gameLoadedFlag = Boolean(status.gameLoaded || launchTest?.gameLoaded);
  const gameLoadingStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : !status.coreAvailable
      ? 'MISSING'
      : gameLoadedFlag || libraryGameCount > 0
        ? 'PASS'
        : 'MISSING';

  const launchPassed = Boolean(status.launchTestPassed || launchTest?.launchTestPassed);
  const launchTestStatus: PspDiagCheckStatus = !isNativeBridgeAvailable
    ? 'NOT INSTALLED'
    : launchPassed
      ? 'PASS'
      : launchTest && !launchTest.launchTestPassed
        ? 'FAIL'
        : !status.nativeLibLoaded
          ? 'MISSING'
          : status.coreAvailable
            ? 'MISSING'
            : 'FAIL';

  return [
    {
      id: 'ppsspp_jni',
      label: 'PPSSPP JNI Library',
      status: jniLibStatus,
      detail: status.nativeLibLoaded
        ? `libppsspp_jni.so dimuat (${status.loadedAbi ?? status.deviceAbi ?? 'ARM'})`
        : !isNativeBridgeAvailable
          ? 'Web Preview — libppsspp_jni.so hanya ada di APK hasil nexora-debug-ota.yml, nexora-android-build.yml, atau nexora-psp-build.yml'
          : status.technicalError ?? 'libppsspp_jni.so tidak ditemukan di APK',
    },
    {
      id: 'abi_match',
      label: 'ABI Match',
      status: abiStatus,
      detail:
        abiStatus === 'PASS'
          ? `${status.deviceAbi ?? 'ARM'} cocok (${status.is64BitProcess ? '64-bit' : '32-bit'})`
          : abiStatus === 'UNSUPPORTED'
            ? isNativeBridgeAvailable
              ? `ABI ${status.deviceAbi ?? 'unknown'} tidak didukung (target: arm64-v8a / armeabi-v7a)`
              : 'Runtime browser tidak memiliki ABI Android native'
            : `Proses: ${status.deviceAbi ?? 'unknown'} · Library: ${status.loadedAbi ?? 'none'}`,
    },
    {
      id: 'jni_bridge',
      label: 'JNI Bridge',
      status: jniBridgeStatus,
      detail:
        jniBridgeStatus === 'PASS'
          ? `JNI_OnLoad + NativeApp (${status.jniNativeAppSymbols ?? 0} simbol) siap`
          : status.missingJniSymbols && status.missingJniSymbols.length > 0
            ? `Simbol hilang: ${status.missingJniSymbols.join(', ')}`
            : !isNativeBridgeAvailable
              ? 'Bridge JNI Android tidak aktif di browser preview'
              : !status.nativeLibLoaded && status.nativeBridgeLoaded && status.nativeBindingPresent
                ? 'Bridge native siap, menunggu libppsspp_jni.so untuk resolusi simbol JNI_OnLoad / NativeApp_*'
                : 'libnexora_native.so / NativeApp / simbol PPSSPP belum lengkap',
    },
    {
      id: 'ppsspp_assets',
      label: 'PPSSPP Assets',
      status: assetsStatus,
      detail:
        assetsStatus === 'PASS'
          ? `Seluruh aset resmi ${status.coreVersion} valid & SHA-256 cocok`
          : status.missingAssets.length > 0
            ? `Hilang/rusak: ${status.missingAssets.join(', ')}`
            : !isNativeBridgeAvailable
              ? 'Assets resmi (LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini) belum terpasang'
              : 'Direktori assets/ppsspp/ belum diekstrak atau belum dikemas',
    },
    {
      id: 'renderer',
      label: 'Renderer',
      status: rendererStatus,
      detail:
        rendererStatus === 'PASS'
          ? `Vulkan=${status.vulkanSupported ? 'OK' : 'Fallback'} · GLES3=${status.gles3Supported ? 'OK' : 'Tidak'}`
          : !isNativeBridgeAvailable
            ? 'Probe Vulkan/OpenGL ES membutuhkan perangkat Android'
            : 'Vulkan dan OpenGL ES 3.0 tidak tersedia',
    },
    {
      id: 'audio_backend',
      label: 'Audio Backend',
      status: audioStatus,
      detail:
        audioStatus === 'PASS'
          ? `Backend aktif: ${status.audioBackend}`
          : !isNativeBridgeAvailable
            ? 'AAudio / OpenSL ES hanya tersedia di runtime Android'
            : `Audio backend belum siap (${status.audioBackend})`,
    },
    {
      id: 'core_init',
      label: 'Core Initialization',
      status: coreInitStatus,
      detail:
        coreInitStatus === 'PASS'
          ? `PPSSPP ${status.coreVersion} (NativeApp.init) terinisialisasi`
          : !isNativeBridgeAvailable
            ? 'Core belum terpasang di lingkungan web preview'
            : status.technicalError ?? 'Inisialisasi core PPSSPP belum berhasil',
    },
    {
      id: 'game_loading',
      label: 'Game Loading',
      status: gameLoadingStatus,
      detail:
        gameLoadedFlag
          ? 'File game PSP telah dimuat ke native core'
          : gameLoadingStatus === 'PASS'
            ? `${libraryGameCount} game siap di koleksi — pilih game untuk memuat ke core`
            : !status.coreAvailable
              ? 'Menunggu PPSSPP Core tersedia sebelum memuat ISO/CSO/PBP'
              : 'Belum ada file ISO/CSO/PBP di koleksi',
    },
    {
      id: 'launch_test',
      label: 'Emulator Launch Test',
      status: launchTestStatus,
      detail: launchTest
        ? launchTest.detail
        : launchTestStatus === 'PASS'
          ? 'Self-test peluncuran emulator berhasil'
          : !isNativeBridgeAvailable
            ? 'Uji peluncuran emulator membutuhkan APK hasil nexora-debug-ota.yml, nexora-android-build.yml, atau nexora-psp-build.yml'
            : 'Jalankan Validate Core untuk menguji kesiapan peluncuran',
    },
  ];
}

/**
 * Evaluates the 7 required System Diagnostics rows using strictly honest labels:
 * OK | MISSING | INCOMPATIBLE | ERROR | NOT TESTED.
 * Never reports OK when the native bridge has not genuinely tested the component.
 */
export function evaluatePspCoreSummaryMatrix(
  status: PpssppStatus,
  isNativeBridgeAvailable: boolean
): PspSummaryDiagRow[] {
  const tested = isNativeBridgeAvailable && status.checkedAtMs !== null;
  const apkAbis = status.apkBundledPpssppAbis ?? [];
  const unsupportedDeviceAbi =
    Boolean(status.deviceAbi) &&
    status.deviceAbi !== 'arm64-v8a' &&
    status.deviceAbi !== 'armeabi-v7a';
  const wrongAbiInApk =
    Boolean(status.deviceAbi) &&
    apkAbis.length > 0 &&
    !apkAbis.includes(status.deviceAbi ?? '');

  const jniLibStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : status.nativeLibLoaded
      ? 'OK'
      : status.errorCode === 'abi_mismatch' || wrongAbiInApk
        ? 'INCOMPATIBLE'
        : apkAbis.includes(status.deviceAbi ?? '')
          ? 'ERROR'
          : 'MISSING';

  const abiStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : unsupportedDeviceAbi || wrongAbiInApk || status.errorCode === 'abi_mismatch'
      ? 'INCOMPATIBLE'
      : status.abiMatched
        ? 'OK'
        : !status.nativeLibLoaded
          ? 'MISSING'
          : 'ERROR';

  const jniBridgeStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : status.nativeBridgeLoaded && status.nativeBindingPresent && status.jniFunctionsReady
      ? 'OK'
      : !status.nativeLibLoaded && !status.nativeBridgeLoaded
        ? 'MISSING'
        : 'ERROR';

  const assetsStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : status.runtimeAssetsPresent && status.assetsExtracted && status.missingAssets.length === 0
      ? 'OK'
      : status.runtimeAssetsPresent && !status.assetsExtracted
        ? 'ERROR'
        : 'MISSING';

  const rendererStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : status.rendererReady && (status.vulkanSupported || status.gles3Supported)
      ? 'OK'
      : 'ERROR';

  const audioOk =
    status.audioReady === true ||
    (status.nativeLibLoaded &&
      status.audioBackend !== 'Unavailable' &&
      status.audioBackend !== 'None' &&
      status.audioBackend !== 'Auto');
  const audioStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : audioOk
      ? 'OK'
      : !status.nativeLibLoaded
        ? 'MISSING'
        : 'ERROR';

  const coreInitStatus: PspSystemDiagStatus = !tested
    ? 'NOT TESTED'
    : status.coreInitialized && status.coreAvailable
      ? 'OK'
      : status.errorCode === 'abi_mismatch'
        ? 'INCOMPATIBLE'
        : !status.nativeLibLoaded || !status.runtimeAssetsPresent
          ? 'MISSING'
          : 'ERROR';

  return [
    {
      id: 'ppsspp_jni',
      label: 'PPSSPP JNI Library',
      status: jniLibStatus,
      detail:
        jniLibStatus === 'OK'
          ? `libppsspp_jni.so dimuat (${status.loadedAbi ?? status.deviceAbi ?? 'ARM'})`
          : jniLibStatus === 'NOT TESTED'
            ? 'Belum diuji di perangkat Android (Web Preview).'
            : jniLibStatus === 'INCOMPATIBLE'
              ? `APK memuat ABI berbeda (${apkAbis.join(', ') || status.loadedAbi || 'unknown'})`
              : status.technicalError ?? 'libppsspp_jni.so tidak ditemukan di APK.',
    },
    {
      id: 'abi_compatibility',
      label: 'ABI Compatibility',
      status: abiStatus,
      detail:
        abiStatus === 'OK'
          ? `${status.deviceAbi ?? 'ARM'} cocok (${status.is64BitProcess ? '64-bit' : '32-bit'})`
          : abiStatus === 'NOT TESTED'
            ? 'Menunggu pemeriksaan ABI Android native.'
            : abiStatus === 'INCOMPATIBLE'
              ? `Proses=${status.deviceAbi ?? 'unknown'} · APK=${apkAbis.join(', ') || status.loadedAbi || 'unknown'}`
              : `Menunggu libppsspp_jni.so untuk ${status.deviceAbi ?? 'ARM'}.`,
    },
    {
      id: 'jni_bridge',
      label: 'JNI Bridge',
      status: jniBridgeStatus,
      detail:
        jniBridgeStatus === 'OK'
          ? `JNI_OnLoad + NativeApp (${status.jniNativeAppSymbols ?? 0} simbol) siap`
          : jniBridgeStatus === 'NOT TESTED'
            ? 'Bridge JNI Android belum diuji.'
            : status.missingJniSymbols && status.missingJniSymbols.length > 0
              ? `Simbol hilang: ${status.missingJniSymbols.join(', ')}`
              : 'NativeApp / simbol JNI belum terverifikasi.',
    },
    {
      id: 'ppsspp_assets',
      label: 'PPSSPP Assets',
      status: assetsStatus,
      detail:
        assetsStatus === 'OK'
          ? `LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini valid`
          : assetsStatus === 'NOT TESTED'
            ? 'Belum diuji di APK Android.'
            : status.missingAssets.length > 0
              ? `Hilang/rusak: ${status.missingAssets.join(', ')}`
              : 'Direktori assets/ppsspp/ belum lengkap.',
    },
    {
      id: 'renderer',
      label: 'Renderer',
      status: rendererStatus,
      detail:
        rendererStatus === 'OK'
          ? `Vulkan=${status.vulkanSupported ? 'OK' : 'Fallback'} · GLES3=${status.gles3Supported ? 'OK' : 'Tidak'}`
          : rendererStatus === 'NOT TESTED'
            ? 'Probe Vulkan/OpenGL ES membutuhkan APK Android.'
            : 'Vulkan dan OpenGL ES 3.0 tidak tersedia.',
    },
    {
      id: 'audio_backend',
      label: 'Audio Backend',
      status: audioStatus,
      detail:
        audioStatus === 'OK'
          ? `Backend aktif: ${status.audioBackend}`
          : audioStatus === 'NOT TESTED'
            ? 'Probe AAudio/OpenSL ES membutuhkan APK Android.'
            : `Backend belum siap (${status.audioBackend}).`,
    },
    {
      id: 'core_init',
      label: 'Core Initialization',
      status: coreInitStatus,
      detail:
        coreInitStatus === 'OK'
          ? `PPSSPP ${status.coreVersion} terinisialisasi`
          : coreInitStatus === 'NOT TESTED'
            ? 'Inisialisasi core belum dijalankan di perangkat.'
            : status.technicalError ?? 'CoreInit gagal atau komponen wajib belum lengkap.',
    },
  ];
}

export function getPspCoreRemediationHint(errorCode: PspCoreErrorCode): string {
  switch (errorCode) {
    case 'library_missing':
      return 'APK saat ini belum memuat libppsspp_jni.so. Bangun ulang dan pasang APK dari workflow GitHub Actions "nexora-debug-ota.yml", "nexora-android-build.yml", atau "nexora-psp-build.yml" (yang mengintegrasikan PPSSPP v1.18.1 untuk ARM64).';
    case 'abi_mismatch':
      return 'Arsitektur CPU perangkat tidak cocok dengan library native di APK. Pasang NEXORA-PSP-ARM64.apk untuk perangkat 64-bit atau NEXORA-PSP-ARMv7-32bit.apk untuk perangkat 32-bit.';
    case 'jni_failed':
      return 'Simbol JNI_OnLoad / NativeApp_* atau class org.ppsspp.ppsspp.NativeApp gagal diverifikasi. Periksa log build CMake/NDK dan pastikan libppsspp_jni.so tidak corrupt.';
    case 'assets_missing':
      return 'Assets resmi PPSSPP (LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini, nexora_ppsspp_manifest.json) tidak lengkap di APK. Bangun ulang via "nexora-debug-ota.yml", "nexora-android-build.yml", atau "nexora-psp-build.yml".';
    case 'assets_extract_failed':
      return 'Assets ada di APK tetapi gagal diekstrak ke penyimpanan internal. Periksa ruang penyimpanan kosong lalu tekan "Repair Missing Files".';
    case 'renderer_unavailable':
      return 'Driver Vulkan maupun OpenGL ES 3.0 tidak terdeteksi di perangkat ini.';
    case 'core_init_failed':
      return 'Core PPSSPP gagal diinisialisasi. Tekan "Restart PSP Core" atau periksa Detailed Error Logs.';
    default:
      return 'Seluruh komponen inti siap digunakan.';
  }
}

export function parsePspSaveOverviewJson(rawJson: string): PspSaveOverview {
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    const saveStates = Array.isArray(obj.saveStates)
      ? obj.saveStates
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => ({
            name: typeof x.name === 'string' ? x.name : 'state.ppst',
            sizeBytes: typeof x.sizeBytes === 'number' ? x.sizeBytes : 0,
            updatedAtMs: typeof x.updatedAtMs === 'number' ? x.updatedAtMs : 0,
          }))
      : [];
    const saveDataFolders = Array.isArray(obj.saveDataFolders)
      ? obj.saveDataFolders
          .filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null)
          .map((x) => ({
            folderName: typeof x.folderName === 'string' ? x.folderName : 'SAVEDATA',
            sizeBytes: typeof x.sizeBytes === 'number' ? x.sizeBytes : 0,
            updatedAtMs: typeof x.updatedAtMs === 'number' ? x.updatedAtMs : 0,
          }))
      : [];
    return {
      ok: Boolean(obj.ok),
      saveStates,
      saveDataFolders,
      storagePath: typeof obj.storagePath === 'string' ? obj.storagePath : null,
    };
  } catch {
    return { ok: false, saveStates: [], saveDataFolders: [], storagePath: null };
  }
}

export function sanitizePspGame(raw: unknown, idx = 0): PspGameEntry | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const obj = raw as Record<string, unknown>;
  const title =
    typeof obj.title === 'string' && obj.title.trim()
      ? obj.title.trim().slice(0, 80)
      : '';
  const uri = typeof obj.uri === 'string' ? obj.uri.trim() : '';
  if (!title) return null;

  const validFormats: PspGameFormat[] = ['ISO', 'CSO', 'PBP', 'ELF', 'PRX'];
  const rawFmt = typeof obj.format === 'string' ? obj.format.toUpperCase() : 'ISO';
  const format = validFormats.includes(rawFmt as PspGameFormat)
    ? (rawFmt as PspGameFormat)
    : 'ISO';

  const rawCover =
    typeof obj.coverDataUrl === 'string' && obj.coverDataUrl.startsWith('data:image/')
      ? obj.coverDataUrl
      : null;

  const safeId =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim()
      : `psp-${idx}-${title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}`;

  return {
    id: safeId,
    title,
    gameId:
      typeof obj.gameId === 'string' && obj.gameId.trim()
        ? obj.gameId.trim().toUpperCase().slice(0, 16)
        : null,
    fileName:
      typeof obj.fileName === 'string' && obj.fileName.trim()
        ? obj.fileName.trim()
        : `${title}.${format.toLowerCase()}`,
    uri,
    format,
    platform: 'PSP',
    sizeBytes:
      typeof obj.sizeBytes === 'number' && Number.isFinite(obj.sizeBytes) && obj.sizeBytes >= 0
        ? obj.sizeBytes
        : 0,
    description:
      typeof obj.description === 'string' && obj.description.trim()
        ? obj.description.trim().slice(0, 280)
        : 'File game PSP milik pengguna. Dijalankan melalui emulator PPSSPP resmi.',
    coverDataUrl: rawCover,
    accentHue:
      typeof obj.accentHue === 'number' && Number.isFinite(obj.accentHue)
        ? obj.accentHue
        : hashAccentHue(title),
    isFavorite: Boolean(obj.isFavorite),
    isInstalled: obj.isInstalled !== false,
    isDuplicate: Boolean(obj.isDuplicate),
    playtimeMinutes:
      typeof obj.playtimeMinutes === 'number' && Number.isFinite(obj.playtimeMinutes)
        ? Math.max(0, obj.playtimeMinutes)
        : 0,
    lastPlayedAtMs:
      typeof obj.lastPlayedAtMs === 'number' && Number.isFinite(obj.lastPlayedAtMs)
        ? obj.lastPlayedAtMs
        : null,
    addedAtMs:
      typeof obj.addedAtMs === 'number' && Number.isFinite(obj.addedAtMs)
        ? obj.addedAtMs
        : Date.now(),
    sourceKind:
      obj.sourceKind === 'saf' || obj.sourceKind === 'local_preview' || obj.sourceKind === 'manual'
        ? obj.sourceKind
        : 'saf',
  };
}

export function parsePsHubScanEventJson(payload: unknown): PsHubScanSummary {
  try {
    const obj = (typeof payload === 'string' ? JSON.parse(payload) : payload) as Record<
      string,
      unknown
    >;
    const rawGames = Array.isArray(obj.games) ? obj.games : [];
    const parsedGames = rawGames
      .map((item, idx) =>
        sanitizePspGame(
          {
            ...(typeof item === 'object' && item !== null ? item : {}),
            sourceKind: 'saf',
            isInstalled: true,
          },
          idx
        )
      )
      .filter((g): g is PspGameEntry => g !== null);
    const { marked, duplicateCount } = detectDuplicatePspGames(parsedGames);
    return {
      ok: Boolean(obj.ok),
      status: typeof obj.status === 'string' ? obj.status : 'completed',
      message: typeof obj.message === 'string' ? obj.message : undefined,
      totalScanned: marked.length,
      duplicateCount,
      persisted: Boolean(obj.persisted),
      games: marked,
    };
  } catch {
    return {
      ok: false,
      status: 'parse_error',
      message: 'Gagal membaca hasil pemindaian folder game.',
      totalScanned: 0,
      duplicateCount: 0,
      games: [],
    };
  }
}

export async function scanBrowserFilesForPspGames(files: FileList | File[]): Promise<PsHubScanSummary> {
  const list = Array.from(files);
  const coverMap = new Map<string, File>();
  const gameFiles: File[] = [];

  for (const file of list) {
    const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
    const stem = file.name.replace(/\.[^.]+$/, '').toLowerCase();
    if (['png', 'jpg', 'jpeg', 'webp'].includes(ext) && file.size <= 256 * 1024) {
      if (!coverMap.has(stem)) coverMap.set(stem, file);
    } else if (SUPPORTED_PSP_EXTENSIONS.has(ext)) {
      gameFiles.push(file);
    }
  }

  const readAsDataUrl = (file: File): Promise<string | null> =>
    new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    });

  const entries: PspGameEntry[] = [];
  for (let i = 0; i < gameFiles.length; i++) {
    const file = gameFiles[i];
    const ext = (file.name.split('.').pop()?.toUpperCase() ?? 'ISO') as PspGameFormat;
    const stem = file.name.replace(/\.[^.]+$/, '');
    let discId = extractPspDiscIdFromText(file.name);
    let validation: PspGameValidationResult = {
      valid: false,
      detectedFormat: 'UNKNOWN',
      error: 'Header file belum terbaca.',
    };
    try {
      const headerBuf = await file.slice(0, 24).arrayBuffer();
      const headerBytes = new Uint8Array(headerBuf);
      let pvdBytes: Uint8Array | null = null;
      if (ext === 'ISO' && file.size >= 0x8800) {
        const pvdBuf = await file.slice(0x8000, 0x8030).arrayBuffer();
        pvdBytes = new Uint8Array(pvdBuf);
      }
      validation = validatePspGameBytes(headerBytes, pvdBytes, file.size, file.name);
      if (!discId && ext === 'ISO' && validation.valid) {
        const slice = await file.slice(0, 131072).arrayBuffer();
        discId = extractPspDiscIdFromBytes(new Uint8Array(slice));
      }
    } catch {
      validation = {
        valid: false,
        detectedFormat: 'UNKNOWN',
        error: 'Gagal membaca header file dari browser stream.',
      };
    }
    const matchedCover = coverMap.get(stem.toLowerCase());
    const coverDataUrl = matchedCover ? await readAsDataUrl(matchedCover) : null;
    const description = validation.valid
      ? `Header ${validation.detectedFormat} valid. Untuk bermain penuh, jalankan di APK Android hasil build NEXORA PSP Emulator Build.`
      : `Validasi gagal: ${validation.error ?? 'Format tidak valid.'}`;
    entries.push({
      id: `local-${Date.now()}-${i}-${stem.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12)}`,
      title: normalizePspGameTitle(file.name),
      gameId: discId,
      fileName: file.name,
      uri: file.name,
      format: validation.valid && validation.detectedFormat !== 'UNKNOWN' ? validation.detectedFormat : ext,
      platform: 'PSP',
      sizeBytes: file.size,
      description,
      coverDataUrl,
      accentHue: hashAccentHue(file.name),
      isFavorite: false,
      isInstalled: true,
      isDuplicate: false,
      playtimeMinutes: 0,
      lastPlayedAtMs: null,
      addedAtMs: Date.now(),
      sourceKind: 'local_preview',
    });
  }

  const { marked, duplicateCount } = detectDuplicatePspGames(entries);
  return {
    ok: true,
    status: 'completed',
    totalScanned: marked.length,
    duplicateCount,
    games: marked,
  };
}

export function loadPsHubLibrary(bridge?: NexoraAndroidBridge): PspGameEntry[] {
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.pshubGetLibraryJson === 'function') {
    try {
      const parsed = JSON.parse(activeBridge.pshubGetLibraryJson()) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .map((item, idx) => sanitizePspGame(item, idx))
          .filter((g): g is PspGameEntry => g !== null);
      }
    } catch {
      // fall through
    }
  }
  try {
    const raw = localStorage.getItem(PSHUB_LIBRARY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        return parsed
          .map((item, idx) => sanitizePspGame(item, idx))
          .filter((g): g is PspGameEntry => g !== null);
      }
    }
  } catch {
    // ignore
  }
  return [];
}

export function savePsHubLibrary(games: PspGameEntry[], bridge?: NexoraAndroidBridge): void {
  const serialized = JSON.stringify(games);
  try {
    localStorage.setItem(PSHUB_LIBRARY_KEY, serialized);
  } catch {
    // ignore quota errors
  }
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.pshubSaveLibraryJson === 'function') {
    try {
      activeBridge.pshubSaveLibraryJson(serialized);
    } catch {
      // ignore
    }
  }
}

export function loadPpssppSettings(bridge?: NexoraAndroidBridge): PpssppSettingsConfig {
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  const parse = (raw: string | null | undefined): PpssppSettingsConfig | null => {
    if (!raw) return null;
    try {
      const obj = JSON.parse(raw) as Record<string, unknown>;
      if (!obj || typeof obj !== 'object') return null;
      return {
        ...DEFAULT_PPSSPP_SETTINGS,
        ...obj,
      } as PpssppSettingsConfig;
    } catch {
      return null;
    }
  };
  if (activeBridge && typeof activeBridge.pshubGetSettingsJson === 'function') {
    const nativeCfg = parse(activeBridge.pshubGetSettingsJson());
    if (nativeCfg) return nativeCfg;
  }
  try {
    return parse(localStorage.getItem(PSHUB_SETTINGS_KEY)) ?? { ...DEFAULT_PPSSPP_SETTINGS };
  } catch {
    return { ...DEFAULT_PPSSPP_SETTINGS };
  }
}

export function savePpssppSettings(cfg: PpssppSettingsConfig, bridge?: NexoraAndroidBridge): void {
  const serialized = JSON.stringify(cfg);
  try {
    localStorage.setItem(PSHUB_SETTINGS_KEY, serialized);
  } catch {
    // ignore
  }
  const activeBridge = bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.pshubSaveSettingsJson === 'function') {
    try {
      activeBridge.pshubSaveSettingsJson(serialized);
    } catch {
      // ignore
    }
  }
}

export function loadPsControllerProfile(bridge?: NexoraAndroidBridge): PsControllerProfile {
  const activeBridge =
    bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  const parse = (raw: string | null | undefined): PsControllerProfile | null => {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<PsControllerProfile>;
      if (!parsed || typeof parsed !== 'object') return null;
      return {
        ...DEFAULT_CONTROLLER_PROFILE,
        ...parsed,
        buttonMap: {
          ...DEFAULT_CONTROLLER_PROFILE.buttonMap,
          ...(parsed.buttonMap ?? {}),
        },
      };
    } catch {
      return null;
    }
  };
  if (activeBridge && typeof activeBridge.pshubGetControllerProfileJson === 'function') {
    const nativeProfile = parse(activeBridge.pshubGetControllerProfileJson());
    if (nativeProfile) return nativeProfile;
  }
  try {
    return (
      parse(localStorage.getItem(PSHUB_CONTROLLER_KEY)) ?? {
        ...DEFAULT_CONTROLLER_PROFILE,
        buttonMap: { ...DEFAULT_CONTROLLER_PROFILE.buttonMap },
      }
    );
  } catch {
    return {
      ...DEFAULT_CONTROLLER_PROFILE,
      buttonMap: { ...DEFAULT_CONTROLLER_PROFILE.buttonMap },
    };
  }
}

export function savePsControllerProfile(
  profile: PsControllerProfile,
  bridge?: NexoraAndroidBridge
): void {
  const serialized = JSON.stringify(profile);
  try {
    localStorage.setItem(PSHUB_CONTROLLER_KEY, serialized);
  } catch {
    // ignore
  }
  const activeBridge =
    bridge ?? (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);
  if (activeBridge && typeof activeBridge.pshubSaveControllerProfileJson === 'function') {
    try {
      activeBridge.pshubSaveControllerProfileJson(serialized);
    } catch {
      // ignore
    }
  }
}
