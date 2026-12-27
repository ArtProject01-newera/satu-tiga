import type { NexoraAndroidBridge } from './applicationLaunchManager';

export type PspGameFormat = 'ISO' | 'CSO' | 'PBP' | 'ELF' | 'PRX';
export type PpssppPresetId = 'battery_saver' | 'balanced' | 'performance' | 'high_graphics';
export type PpssppBackend = 'Vulkan' | 'OpenGL';
export type PpssppTextureFilter = 'Auto' | 'Nearest' | 'Linear';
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

export interface PpssppStatus {
  installed: boolean;
  packageName: string | null;
  edition: string;
  versionName: string | null;
  supportedAbis: string[];
  officialSiteUrl: string;
  playStoreUrl: string;
}

export interface PpssppSettingsConfig {
  preset: PpssppPresetId;
  renderingResolution: 1 | 2 | 3 | 4;
  frameskipping: 0 | 1 | 2 | 3 | 4 | 5;
  autoFrameskip: boolean;
  textureFiltering: PpssppTextureFilter;
  anisotropicFiltering: 0 | 2 | 4 | 8 | 16;
  vsyncEnabled: boolean;
  renderingBackend: PpssppBackend;
  displayScaling: PpssppDisplayScale;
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

export const DEFAULT_PPSSPP_SETTINGS: PpssppSettingsConfig = {
  preset: 'balanced',
  renderingResolution: 2,
  frameskipping: 0,
  autoFrameskip: true,
  textureFiltering: 'Auto',
  anisotropicFiltering: 4,
  vsyncEnabled: true,
  renderingBackend: 'Vulkan',
  displayScaling: 'Fit',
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
    subtitle: 'Resolusi 1x PSP, frameskip otomatis, hemat daya.',
    patch: {
      preset: 'battery_saver',
      renderingResolution: 1,
      frameskipping: 1,
      autoFrameskip: true,
      textureFiltering: 'Nearest',
      anisotropicFiltering: 0,
      vsyncEnabled: true,
    },
  },
  balanced: {
    label: 'Balanced',
    subtitle: 'Seimbang antara ketajaman visual 2x dan suhu stabil.',
    patch: {
      preset: 'balanced',
      renderingResolution: 2,
      frameskipping: 0,
      autoFrameskip: true,
      textureFiltering: 'Auto',
      anisotropicFiltering: 4,
      vsyncEnabled: true,
    },
  },
  performance: {
    label: 'Performance',
    subtitle: 'Prioritas kelancaran di perangkat kelas menengah/rendah.',
    patch: {
      preset: 'performance',
      renderingResolution: 1,
      frameskipping: 1,
      autoFrameskip: true,
      textureFiltering: 'Linear',
      anisotropicFiltering: 0,
      vsyncEnabled: false,
    },
  },
  high_graphics: {
    label: 'High Graphics',
    subtitle: 'Resolusi 3x–4x & AF 16x (tergantung kemampuan GPU).',
    patch: {
      preset: 'high_graphics',
      renderingResolution: 3,
      frameskipping: 0,
      autoFrameskip: false,
      textureFiltering: 'Linear',
      anisotropicFiltering: 16,
      vsyncEnabled: true,
    },
  },
};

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

export function generatePpssppIniSnippet(cfg: PpssppSettingsConfig): string {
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
  const audioBackendCode =
    cfg.audioBackend === 'Auto' ? 0 : cfg.audioBackend === 'OpenSL ES' ? 1 : 2;
  const audioLatencyCode = cfg.audioLatency === 'Low' ? 0 : cfg.audioLatency === 'Medium' ? 1 : 2;

  return [
    '# Generated by NEXORA PLAYSTATION HUB',
    '# Apply inside official PPSSPP Settings or import into PSP/SYSTEM/ppsspp.ini',
    '[Graphics]',
    `GraphicsBackend = ${backendCode} (${cfg.renderingBackend})`,
    `InternalResolution = ${cfg.renderingResolution}`,
    `FrameSkip = ${cfg.frameskipping}`,
    `AutoFrameSkip = ${cfg.autoFrameskip ? 'True' : 'False'}`,
    `TextureFiltering = ${filterCode}`,
    `AnisotropyLevel = ${afLevel}`,
    `VSyncInterval = ${cfg.vsyncEnabled ? 'True' : 'False'}`,
    `ShowFPSCounter = ${cfg.showFpsCounter ? 1 : 0}`,
    `DisplayStretch = ${cfg.displayScaling === 'Stretch' ? 'True' : 'False'}`,
    '',
    '[Sound]',
    `Enable = ${cfg.audioEnabled ? 'True' : 'False'}`,
    `GlobalVolume = ${Math.round(Math.max(0, Math.min(100, cfg.audioVolume)) * 0.1)}`,
    `AudioBackend = ${audioBackendCode}`,
    `AudioLatency = ${audioLatencyCode}`,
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
  const fallback: PpssppStatus = {
    installed: false,
    packageName: null,
    edition: 'Belum Terpasang',
    versionName: null,
    supportedAbis: [],
    officialSiteUrl: OFFICIAL_PPSSPP_SITE,
    playStoreUrl: OFFICIAL_PPSSPP_PLAY_STORE,
  };
  try {
    const obj = JSON.parse(rawJson) as Record<string, unknown>;
    return {
      installed: Boolean(obj.installed),
      packageName: typeof obj.packageName === 'string' ? obj.packageName : null,
      edition: typeof obj.edition === 'string' ? obj.edition : fallback.edition,
      versionName: typeof obj.versionName === 'string' ? obj.versionName : null,
      supportedAbis: Array.isArray(obj.supportedAbis)
        ? obj.supportedAbis.filter((s): s is string => typeof s === 'string')
        : [],
      officialSiteUrl:
        typeof obj.officialSiteUrl === 'string' ? obj.officialSiteUrl : OFFICIAL_PPSSPP_SITE,
      playStoreUrl:
        typeof obj.playStoreUrl === 'string' ? obj.playStoreUrl : OFFICIAL_PPSSPP_PLAY_STORE,
    };
  } catch {
    return fallback;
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
    if (!discId && ext === 'ISO') {
      try {
        const slice = await file.slice(0, 131072).arrayBuffer();
        discId = extractPspDiscIdFromBytes(new Uint8Array(slice));
      } catch {
        // ignore read errors on unsupported streams
      }
    }
    const matchedCover = coverMap.get(stem.toLowerCase());
    const coverDataUrl = matchedCover ? await readAsDataUrl(matchedCover) : null;
    entries.push({
      id: `local-${Date.now()}-${i}-${stem.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 12)}`,
      title: normalizePspGameTitle(file.name),
      gameId: discId,
      fileName: file.name,
      uri: file.name,
      format: ext,
      platform: 'PSP',
      sizeBytes: file.size,
      description: `File lokal ${ext} terdeteksi melalui browser scanner. Untuk bermain penuh, pindai dari APK Android dengan PPSSPP resmi.`,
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

export function loadPsControllerProfile(): PsControllerProfile {
  try {
    const raw = localStorage.getItem(PSHUB_CONTROLLER_KEY);
    if (!raw) return { ...DEFAULT_CONTROLLER_PROFILE, buttonMap: { ...DEFAULT_CONTROLLER_PROFILE.buttonMap } };
    const parsed = JSON.parse(raw) as Partial<PsControllerProfile>;
    return {
      ...DEFAULT_CONTROLLER_PROFILE,
      ...parsed,
      buttonMap: {
        ...DEFAULT_CONTROLLER_PROFILE.buttonMap,
        ...(parsed.buttonMap ?? {}),
      },
    };
  } catch {
    return { ...DEFAULT_CONTROLLER_PROFILE, buttonMap: { ...DEFAULT_CONTROLLER_PROFILE.buttonMap } };
  }
}

export function savePsControllerProfile(profile: PsControllerProfile): void {
  try {
    localStorage.setItem(PSHUB_CONTROLLER_KEY, JSON.stringify(profile));
  } catch {
    // ignore
  }
}
