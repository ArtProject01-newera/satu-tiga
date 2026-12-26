import type { DesktopSettings, PerformanceProfile } from '../data/types';
import type { NexoraAndroidBridge } from './applicationLaunchManager';

export type BoostProfileId = 'power-saver' | 'balanced' | 'max-performance';

export type BoostActionStatus = 'idle' | 'boosting' | 'optimized' | 'error';

export type VerificationBadge = 'PASS' | 'BUILD PASS' | 'WARNING' | 'NOT SUPPORTED';

export interface BoostProfileMeta {
  id: BoostProfileId;
  label: string;
  shortDesc: string;
  honestNote: string;
}

export const BOOST_PROFILES: BoostProfileMeta[] = [
  {
    id: 'power-saver',
    label: 'Hemat Daya',
    shortDesc: 'Performa stabil dan hemat baterai',
    honestNote:
      'Mengurangi animasi Nexora, menonaktifkan transparansi/parallax UI, dan menghindari pekerjaan latar internal yang tidak penting.',
  },
  {
    id: 'balanced',
    label: 'Seimbang',
    shortDesc: 'Performa terbaik untuk bermain',
    honestNote:
      'Menyeimbangkan responsivitas antarmuka Nexora dan konsumsi daya harian. Menjadi profil default.',
  },
  {
    id: 'max-performance',
    label: 'Performa Maksimal',
    shortDesc: 'Responsivitas Nexora maksimal',
    honestNote:
      'Mengurangi beban efek kaca/animasi internal Nexora dan memprioritaskan cache aplikasi. Tidak melakukan overclock atau mengubah CPU governor Android.',
  },
];

export interface GameBoosterTelemetry {
  source: 'android_native' | 'web_preview';
  sampledAtMs: number;
  /** External game FPS is never fabricated or equated with display refresh rate. */
  gameFps: number | null;
  gameFpsNote: string;
  /** Real measured Nexora UI requestAnimationFrame rate when available. */
  uiFps: number | null;
  /** CPU usage percentage only when exposed by platform API; null otherwise. */
  cpuUsagePercent: number | null;
  cpuCores: number | null;
  ramUsedBytes: number | null;
  ramTotalBytes: number | null;
  ramAvailBytes: number | null;
  ramUsagePercent: number | null;
  ramSourceLabel: string;
  lowMemory: boolean;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  batteryTempC: number | null;
  deviceTempC: number | null;
  networkOnline: boolean;
  networkType: string;
  networkMetered: boolean | null;
  networkDownlinkMbps: number | null;
  networkRttMs: number | null;
  currentRefreshRateHz: number | null;
  supportedRefreshRatesHz: number[];
  resolutionWidth: number | null;
  resolutionHeight: number | null;
  apiLevel: number | null;
}

export interface BoostHistoryPoint {
  ts: number;
  uiFps: number | null;
  ramPercent: number | null;
  batteryTempC: number | null;
}

export interface BoostStepLog {
  label: string;
  status: 'ok' | 'warning' | 'error';
  detail: string;
}

export interface BoostResult {
  status: 'optimized' | 'error';
  profile: BoostProfileId;
  timestampMs: number;
  summary: string;
  freedBytesHint: number | null;
  steps: BoostStepLog[];
}

export interface PerGameBoosterProfile {
  gameId: string;
  name: string;
  sourceType: 'android' | 'windows_runtime' | 'custom';
  targetRef: string;
  boostProfile: BoostProfileId;
  gamepadProfileId: string | null;
  gamingFocus: boolean;
  lastPlayedAtMs: number | null;
  totalPlaySeconds: number;
}

export interface ActiveGameSession {
  gameId: string;
  name: string;
  sourceType: 'android' | 'windows_runtime' | 'custom';
  startedAtMs: number;
  appliedProfile: BoostProfileId;
  previousSettings: Partial<DesktopSettings>;
  previousGamepadProfileId: string | null;
}

export interface GameBoosterState {
  activeProfile: BoostProfileId;
  gameModeActive: boolean;
  gamingFocusEnabled: boolean;
  clearRamOnBoost: boolean;
  trackBackgroundApps: boolean;
  monitorNetwork: boolean;
  autoApplyPerGame: boolean;
  autoRestoreOnExit: boolean;
  selectedRefreshRateHz: number | null;
  selectedResolutionPreset: 'default' | 'system';
  perGameProfiles: Record<string, PerGameBoosterProfile>;
  activeSession: ActiveGameSession | null;
  recentSessions: Array<{
    gameId: string;
    name: string;
    sourceType: 'android' | 'windows_runtime' | 'custom';
    startedAtMs: number;
    endedAtMs: number;
    durationSec: number;
    appliedProfile: BoostProfileId;
  }>;
  lastBoostResult: BoostResult | null;
}

export const DEFAULT_GAME_BOOSTER_STATE: GameBoosterState = {
  activeProfile: 'balanced',
  gameModeActive: false,
  gamingFocusEnabled: false,
  clearRamOnBoost: true,
  trackBackgroundApps: true,
  monitorNetwork: true,
  autoApplyPerGame: true,
  autoRestoreOnExit: true,
  selectedRefreshRateHz: null,
  selectedResolutionPreset: 'default',
  perGameProfiles: {},
  activeSession: null,
  recentSessions: [],
  lastBoostResult: null,
};

export const GAME_BOOSTER_STORAGE_KEY = 'nexora.gamebooster.v1';

function isRecord(val: unknown): val is Record<string, unknown> {
  return typeof val === 'object' && val !== null && !Array.isArray(val);
}

function asFiniteNumber(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

function isBoostProfileId(val: unknown): val is BoostProfileId {
  return val === 'power-saver' || val === 'balanced' || val === 'max-performance';
}

export function sanitizeBoosterState(raw: unknown): GameBoosterState {
  if (!isRecord(raw)) {
    return { ...DEFAULT_GAME_BOOSTER_STATE, perGameProfiles: {}, recentSessions: [] };
  }
  const perGameProfiles: Record<string, PerGameBoosterProfile> = {};
  if (isRecord(raw.perGameProfiles)) {
    for (const [key, entry] of Object.entries(raw.perGameProfiles)) {
      if (!isRecord(entry) || typeof entry.name !== 'string' || !entry.name.trim()) continue;
      perGameProfiles[key] = {
        gameId: typeof entry.gameId === 'string' && entry.gameId ? entry.gameId : key,
        name: entry.name.trim(),
        sourceType:
          entry.sourceType === 'android' || entry.sourceType === 'windows_runtime'
            ? entry.sourceType
            : 'custom',
        targetRef: typeof entry.targetRef === 'string' ? entry.targetRef : key,
        boostProfile: isBoostProfileId(entry.boostProfile) ? entry.boostProfile : 'balanced',
        gamepadProfileId:
          typeof entry.gamepadProfileId === 'string' && entry.gamepadProfileId
            ? entry.gamepadProfileId
            : null,
        gamingFocus: Boolean(entry.gamingFocus),
        lastPlayedAtMs: asFiniteNumber(entry.lastPlayedAtMs),
        totalPlaySeconds: Math.max(0, Math.round(asFiniteNumber(entry.totalPlaySeconds) ?? 0)),
      };
    }
  }

  const recentSessions: GameBoosterState['recentSessions'] = Array.isArray(raw.recentSessions)
    ? raw.recentSessions
        .filter((s): s is Record<string, unknown> => isRecord(s) && typeof s.name === 'string')
        .slice(0, 20)
        .map((s) => {
          const sourceType: 'android' | 'windows_runtime' | 'custom' =
            s.sourceType === 'android'
              ? 'android'
              : s.sourceType === 'windows_runtime'
                ? 'windows_runtime'
                : 'custom';
          return {
            gameId: typeof s.gameId === 'string' ? s.gameId : 'unknown',
            name: String(s.name),
            sourceType,
            startedAtMs: asFiniteNumber(s.startedAtMs) ?? Date.now(),
            endedAtMs: asFiniteNumber(s.endedAtMs) ?? Date.now(),
            durationSec: Math.max(0, Math.round(asFiniteNumber(s.durationSec) ?? 0)),
            appliedProfile: isBoostProfileId(s.appliedProfile) ? s.appliedProfile : 'balanced',
          };
        })
    : [];

  let activeSession: ActiveGameSession | null = null;
  if (isRecord(raw.activeSession) && typeof raw.activeSession.name === 'string') {
    activeSession = {
      gameId:
        typeof raw.activeSession.gameId === 'string' ? raw.activeSession.gameId : 'active',
      name: raw.activeSession.name,
      sourceType:
        raw.activeSession.sourceType === 'android' ||
        raw.activeSession.sourceType === 'windows_runtime'
          ? raw.activeSession.sourceType
          : 'custom',
      startedAtMs: asFiniteNumber(raw.activeSession.startedAtMs) ?? Date.now(),
      appliedProfile: isBoostProfileId(raw.activeSession.appliedProfile)
        ? raw.activeSession.appliedProfile
        : 'balanced',
      previousSettings: isRecord(raw.activeSession.previousSettings)
        ? (raw.activeSession.previousSettings as Partial<DesktopSettings>)
        : {},
      previousGamepadProfileId:
        typeof raw.activeSession.previousGamepadProfileId === 'string'
          ? raw.activeSession.previousGamepadProfileId
          : null,
    };
  }

  return {
    activeProfile: isBoostProfileId(raw.activeProfile) ? raw.activeProfile : 'balanced',
    gameModeActive: Boolean(raw.gameModeActive),
    gamingFocusEnabled: Boolean(raw.gamingFocusEnabled),
    clearRamOnBoost: raw.clearRamOnBoost !== false,
    trackBackgroundApps: raw.trackBackgroundApps !== false,
    monitorNetwork: raw.monitorNetwork !== false,
    autoApplyPerGame: raw.autoApplyPerGame !== false,
    autoRestoreOnExit: raw.autoRestoreOnExit !== false,
    selectedRefreshRateHz: asFiniteNumber(raw.selectedRefreshRateHz),
    selectedResolutionPreset: raw.selectedResolutionPreset === 'system' ? 'system' : 'default',
    perGameProfiles,
    activeSession,
    recentSessions,
    lastBoostResult:
      isRecord(raw.lastBoostResult) &&
      (raw.lastBoostResult.status === 'optimized' || raw.lastBoostResult.status === 'error')
        ? (raw.lastBoostResult as unknown as BoostResult)
        : null,
  };
}

export function loadGameBoosterState(): GameBoosterState {
  try {
    const raw = localStorage.getItem(GAME_BOOSTER_STORAGE_KEY);
    if (!raw) return sanitizeBoosterState(null);
    return sanitizeBoosterState(JSON.parse(raw));
  } catch {
    return sanitizeBoosterState(null);
  }
}

export function saveGameBoosterState(state: GameBoosterState): void {
  try {
    localStorage.setItem(GAME_BOOSTER_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resolveBoostSettingsForProfile(
  profile: BoostProfileId,
  gamingFocus: boolean
): Partial<DesktopSettings> & { performanceProfile: PerformanceProfile } {
  if (profile === 'power-saver') {
    return {
      performanceProfile: 'power-saver',
      powerSaverUi: true,
      animationsEnabled: false,
      animationQuality: 'minimal',
      parallaxEnabled: false,
      transparencyEffects: false,
      dndEnabled: gamingFocus ? true : false,
    };
  }
  if (profile === 'max-performance') {
    return {
      performanceProfile: 'high-performance',
      // Trims unnecessary UI animations/blur inside Nexora without faking OS overclock.
      powerSaverUi: false,
      animationsEnabled: !gamingFocus,
      animationQuality: 'minimal',
      parallaxEnabled: false,
      transparencyEffects: false,
      dndEnabled: gamingFocus ? true : false,
    };
  }
  return {
    performanceProfile: 'balanced',
    powerSaverUi: false,
    animationsEnabled: !gamingFocus,
    animationQuality: 'standard',
    parallaxEnabled: !gamingFocus,
    transparencyEffects: true,
    dndEnabled: gamingFocus ? true : false,
  };
}

export function computeSessionSnapshot(settings: DesktopSettings): Partial<DesktopSettings> {
  return {
    performanceProfile: settings.performanceProfile,
    powerSaverUi: settings.powerSaverUi,
    animationsEnabled: settings.animationsEnabled,
    animationQuality: settings.animationQuality,
    parallaxEnabled: settings.parallaxEnabled,
    transparencyEffects: settings.transparencyEffects,
    dndEnabled: settings.dndEnabled,
  };
}

export function parseNativeBoosterTelemetry(
  rawJson: string,
  uiFps: number | null
): GameBoosterTelemetry | null {
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!isRecord(parsed)) return null;
    const ramTotal = asFiniteNumber(parsed.ramTotalBytes);
    const ramAvail = asFiniteNumber(parsed.ramAvailBytes);
    const ramUsed =
      ramTotal !== null && ramAvail !== null && ramTotal >= ramAvail
        ? ramTotal - ramAvail
        : null;
    const ramPct =
      ramTotal && ramUsed !== null ? Math.round((ramUsed / ramTotal) * 100) : null;
    const modes = Array.isArray(parsed.supportedRefreshRatesHz)
      ? parsed.supportedRefreshRatesHz
          .map((n) => asFiniteNumber(n))
          .filter((n): n is number => n !== null && n > 0)
          .map((n) => Math.round(n))
      : [];
    const uniqueModes = Array.from(new Set(modes)).sort((a, b) => a - b);
    const bwKbps = asFiniteNumber(parsed.networkDownlinkKbps);
    return {
      source: 'android_native',
      sampledAtMs: Date.now(),
      gameFps: null,
      gameFpsNote:
        'FPS aplikasi/game lain dibatasi Android tanpa akses SurfaceFlinger/profil khusus.',
      uiFps,
      cpuUsagePercent: null,
      cpuCores: asFiniteNumber(parsed.cpuCores),
      ramUsedBytes: ramUsed,
      ramTotalBytes: ramTotal,
      ramAvailBytes: ramAvail,
      ramUsagePercent: ramPct,
      ramSourceLabel: 'ActivityManager.MemoryInfo',
      lowMemory: Boolean(parsed.lowMemory),
      batteryPercent: asFiniteNumber(parsed.batteryPercent),
      batteryCharging:
        typeof parsed.batteryCharging === 'boolean' ? parsed.batteryCharging : null,
      batteryTempC: asFiniteNumber(parsed.batteryTempC),
      deviceTempC: asFiniteNumber(parsed.deviceTempC),
      networkOnline: parsed.networkOnline !== false,
      networkType:
        typeof parsed.networkType === 'string' && parsed.networkType
          ? parsed.networkType
          : 'Unavailable',
      networkMetered:
        typeof parsed.networkMetered === 'boolean' ? parsed.networkMetered : null,
      networkDownlinkMbps:
        bwKbps !== null && bwKbps > 0 ? Number((bwKbps / 1000).toFixed(1)) : null,
      networkRttMs: null,
      currentRefreshRateHz: asFiniteNumber(parsed.currentRefreshRateHz),
      supportedRefreshRatesHz: uniqueModes,
      resolutionWidth: asFiniteNumber(parsed.resolutionWidth),
      resolutionHeight: asFiniteNumber(parsed.resolutionHeight),
      apiLevel: asFiniteNumber(parsed.sdkInt),
    };
  } catch {
    return null;
  }
}

export async function sampleGameBoosterTelemetry(options: {
  uiFps: number | null;
  batteryFallback?: { percent: number | null; charging: boolean | null };
  bridge?: NexoraAndroidBridge;
}): Promise<GameBoosterTelemetry> {
  const bridge =
    options.bridge ??
    (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);

  if (bridge && typeof bridge.getGameBoosterTelemetryJson === 'function') {
    const parsed = parseNativeBoosterTelemetry(
      bridge.getGameBoosterTelemetryJson(),
      options.uiFps
    );
    if (parsed) return parsed;
  }

  let ramUsedBytes: number | null = null;
  let ramTotalBytes: number | null = null;
  let ramAvailBytes: number | null = null;
  let ramUsagePercent: number | null = null;
  let ramSourceLabel = 'Unavailable in this browser';

  if (typeof performance !== 'undefined') {
    const perfWithMem = performance as Performance & {
      memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number; totalJSHeapSize: number };
    };
    if (perfWithMem.memory && perfWithMem.memory.jsHeapSizeLimit > 0) {
      ramUsedBytes = perfWithMem.memory.usedJSHeapSize;
      ramTotalBytes = perfWithMem.memory.jsHeapSizeLimit;
      ramAvailBytes = Math.max(0, ramTotalBytes - ramUsedBytes);
      ramUsagePercent = Math.round((ramUsedBytes / ramTotalBytes) * 100);
      ramSourceLabel = 'JS Heap (performance.memory)';
    }
  }

  let networkOnline = true;
  let networkType = 'Unknown';
  let networkMetered: boolean | null = null;
  let networkDownlinkMbps: number | null = null;
  let networkRttMs: number | null = null;

  if (typeof navigator !== 'undefined') {
    networkOnline = navigator.onLine;
    const navConn = navigator as Navigator & {
      connection?: {
        type?: string;
        effectiveType?: string;
        downlink?: number;
        rtt?: number;
        saveData?: boolean;
      };
    };
    if (!networkOnline) {
      networkType = 'Offline';
    } else if (navConn.connection) {
      networkType =
        navConn.connection.type ||
        (navConn.connection.effectiveType
          ? `Online (${navConn.connection.effectiveType.toUpperCase()})`
          : 'Online');
      networkDownlinkMbps =
        typeof navConn.connection.downlink === 'number' && navConn.connection.downlink > 0
          ? Number(navConn.connection.downlink.toFixed(1))
          : null;
      networkRttMs =
        typeof navConn.connection.rtt === 'number' && navConn.connection.rtt > 0
          ? Math.round(navConn.connection.rtt)
          : null;
      networkMetered =
        typeof navConn.connection.saveData === 'boolean'
          ? navConn.connection.saveData
          : null;
    } else {
      networkType = 'Online';
    }
  }

  const batteryPercent = options.batteryFallback?.percent ?? null;
  const batteryCharging = options.batteryFallback?.charging ?? null;

  const resolutionWidth =
    typeof window !== 'undefined' && window.screen
      ? Math.round(window.screen.width * (window.devicePixelRatio || 1))
      : null;
  const resolutionHeight =
    typeof window !== 'undefined' && window.screen
      ? Math.round(window.screen.height * (window.devicePixelRatio || 1))
      : null;

  return {
    source: 'web_preview',
    sampledAtMs: Date.now(),
    gameFps: null,
    gameFpsNote:
      'FPS aplikasi/game eksternal tidak dapat dibaca di browser/Android tanpa API profil sistem.',
    uiFps: options.uiFps,
    cpuUsagePercent: null,
    cpuCores:
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? navigator.hardwareConcurrency
        : null,
    ramUsedBytes,
    ramTotalBytes,
    ramAvailBytes,
    ramUsagePercent,
    ramSourceLabel,
    lowMemory: false,
    batteryPercent,
    batteryCharging,
    batteryTempC: null,
    deviceTempC: null,
    networkOnline,
    networkType,
    networkMetered,
    networkDownlinkMbps,
    networkRttMs,
    currentRefreshRateHz: null,
    supportedRefreshRatesHz: [],
    resolutionWidth,
    resolutionHeight,
    apiLevel: null,
  };
}

export async function runSafeBoostSequence(params: {
  profile: BoostProfileId;
  gamingFocus: boolean;
  clearRam: boolean;
  connectedControllers: number;
  activeGameName: string | null;
  telemetryBefore: GameBoosterTelemetry;
  onOptimizeUiMemory: () => string;
  onApplySettings: (patch: Partial<DesktopSettings>) => void;
  bridge?: NexoraAndroidBridge;
}): Promise<BoostResult> {
  const steps: BoostStepLog[] = [];
  let freedBytesHint: number | null = null;
  const bridge =
    params.bridge ??
    (typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined);

  // 1. Check device condition
  const memLabel =
    params.telemetryBefore.ramUsagePercent !== null
      ? `${params.telemetryBefore.ramUsagePercent}% (${params.telemetryBefore.ramSourceLabel})`
      : 'N/A';
  const battLabel =
    params.telemetryBefore.batteryPercent !== null
      ? `${params.telemetryBefore.batteryPercent}%`
      : 'N/A';
  steps.push({
    label: 'Cek Kondisi Perangkat',
    status: params.telemetryBefore.lowMemory ? 'warning' : 'ok',
    detail: `Memori: ${memLabel} · Baterai: ${battLabel} · Jaringan: ${params.telemetryBefore.networkType}`,
  });

  // 2. Check active game & controller status
  steps.push({
    label: 'Cek Aplikasi & Controller',
    status: 'ok',
    detail: `${params.activeGameName ? `Sesi: ${params.activeGameName}` : 'Siaga (belum ada game aktif)'} · Controller terdeteksi: ${params.connectedControllers}`,
  });

  // 3. Safe Nexora internal optimization
  if (params.clearRam) {
    if (bridge && typeof bridge.optimizeNexoraMemoryJson === 'function') {
      try {
        const raw = bridge.optimizeNexoraMemoryJson();
        const parsed = JSON.parse(raw) as {
          ok?: boolean;
          freedHintBytes?: number;
          message?: string;
        };
        if (typeof parsed.freedHintBytes === 'number' && parsed.freedHintBytes > 0) {
          freedBytesHint = parsed.freedHintBytes;
        }
        steps.push({
          label: 'Optimasi Memori Nexora',
          status: parsed.ok === false ? 'warning' : 'ok',
          detail:
            parsed.message ||
            'Cache internal WebView, browser, ikon & log Nexora dibersihkan secara aman.',
        });
      } catch (err) {
        steps.push({
          label: 'Optimasi Memori Nexora',
          status: 'warning',
          detail: `Native cleanup gagal: ${err instanceof Error ? err.message : 'unknown error'}`,
        });
      }
    } else {
      const uiMsg = params.onOptimizeUiMemory();
      steps.push({
        label: 'Optimasi Memori UI Nexora',
        status: 'ok',
        detail: `${uiMsg} (Browser tidak mengizinkan pembersihan RAM aplikasi lain).`,
      });
    }
  } else {
    steps.push({
      label: 'Optimasi Memori',
      status: 'warning',
      detail: 'Dilewati (toggle Clear RAM nonaktif).',
    });
  }

  // 4. Apply selected boost profile to Nexora settings
  try {
    const patch = resolveBoostSettingsForProfile(params.profile, params.gamingFocus);
    params.onApplySettings(patch);
    const meta = BOOST_PROFILES.find((p) => p.id === params.profile) ?? BOOST_PROFILES[1];
    steps.push({
      label: `Terapkan Profil ${meta.label}`,
      status: 'ok',
      detail: params.gamingFocus
        ? `${meta.honestNote} Gaming Focus internal aktif.`
        : meta.honestNote,
    });
  } catch (err) {
    return {
      status: 'error',
      profile: params.profile,
      timestampMs: Date.now(),
      summary: `Gagal menerapkan profil: ${err instanceof Error ? err.message : 'unknown error'}`,
      freedBytesHint,
      steps: [
        ...steps,
        {
          label: 'Terapkan Profil',
          status: 'error',
          detail: err instanceof Error ? err.message : 'Terjadi kesalahan.',
        },
      ],
    };
  }

  const meta = BOOST_PROFILES.find((p) => p.id === params.profile) ?? BOOST_PROFILES[1];
  const freedSuffix =
    freedBytesHint !== null ? ` · Delta RAM bebas: ${formatBytesMb(freedBytesHint)}` : '';
  return {
    status: 'optimized',
    profile: params.profile,
    timestampMs: Date.now(),
    summary: `Optimasi aman selesai · Profil ${meta.label}${freedSuffix}.`,
    freedBytesHint,
    steps,
  };
}

export function formatBytesMb(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes < 0) return 'N/A';
  if (bytes >= 1024 * 1024 * 1024) {
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

export function formatTempC(temp: number | null): string {
  if (temp === null || !Number.isFinite(temp)) return 'N/A';
  return `${temp.toFixed(1)}°C`;
}

export function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) return `${hrs}j ${String(mins).padStart(2, '0')}m`;
  return `${mins}m ${String(secs).padStart(2, '0')}d`;
}
