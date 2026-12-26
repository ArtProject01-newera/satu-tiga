import {
  getAndroidWindowCapabilities,
  type AndroidWindowCapabilities,
  type NativeInstalledAndroidApp,
} from './applicationLaunchManager';

export type AndroidAppCategory =
  | 'All'
  | 'Games'
  | 'Social'
  | 'Video'
  | 'Audio'
  | 'Productivity'
  | 'Tools'
  | 'System'
  | 'Other';

export const ANDROID_APP_CATEGORIES: AndroidAppCategory[] = [
  'All',
  'Games',
  'Social',
  'Video',
  'Audio',
  'Productivity',
  'Tools',
  'System',
  'Other',
];

export type AndroidRequestedLaunchMode = 'floating' | 'fullscreen';

export type AndroidSessionMode =
  | 'freeform'
  | 'multi_window_fallback'
  | 'fullscreen_fallback'
  | 'fullscreen'
  | 'pip_supported';

export type AndroidSessionWindowState = 'normal' | 'minimized' | 'maximized';

export interface AndroidWindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface UniversalAndroidApp extends NativeInstalledAndroidApp {
  category: Exclude<AndroidAppCategory, 'All'>;
  supportsMultiWindow: boolean;
  supportsPip: boolean;
  launcherActivity?: string | null;
  freeformHintSupported?: boolean;
  iconDataUrl: string | null;
}

export interface AndroidFloatingSession {
  id: string;
  packageName: string;
  label: string;
  iconDataUrl: string | null;
  mode: AndroidSessionMode;
  windowState: AndroidSessionWindowState;
  bounds: AndroidWindowBounds;
  restoreBounds: AndroidWindowBounds;
  zIndex: number;
  supportsMultiWindow: boolean;
  supportsPip: boolean;
  launcherActivity?: string | null;
  fallbackReason?: string | null;
  windowControlCapability?: 'freeform_bounds_hint' | 'system_managed_only';
  launchedAt: number;
  lastUpdatedAt: number;
  note: string;
}

export interface AndroidFloatingLaunchOutcome {
  ok: boolean;
  status:
    | 'freeform'
    | 'multi_window'
    | 'fullscreen'
    | 'not_installed'
    | 'disabled'
    | 'failed'
    | 'preview_only';
  mode: AndroidSessionMode | null;
  message: string;
  packageName: string;
  fallbackReason?: string | null;
  windowControlCapability?: 'freeform_bounds_hint' | 'system_managed_only';
  session?: AndroidFloatingSession;
}

export interface DeviceFloatingCapabilities extends AndroidWindowCapabilities {
  pipSupported: boolean;
}

const VALID_PACKAGE_NAME_RE = /^[a-zA-Z][a-zA-Z0-9_]*(\.[a-zA-Z0-9_]+)+$/;
const TASKBAR_RESERVE_PX = 56;
const MIN_SESSION_WIDTH = 280;
const MIN_SESSION_HEIGHT = 200;

export function isValidAndroidPackageName(packageName: string): boolean {
  const trimmed = packageName.trim();
  if (!trimmed || trimmed.length > 256) return false;
  return VALID_PACKAGE_NAME_RE.test(trimmed);
}

export function normalizeAndroidCategory(raw?: string | null): Exclude<AndroidAppCategory, 'All'> {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'games' || v === 'game') return 'Games';
  if (v === 'social' || v === 'communication') return 'Social';
  if (v === 'video' || v === 'media') return 'Video';
  if (v === 'audio' || v === 'music') return 'Audio';
  if (v === 'productivity' || v === 'office') return 'Productivity';
  if (v === 'tools' || v === 'utilities' || v === 'maps' || v === 'news' || v === 'image') return 'Tools';
  if (v === 'system') return 'System';
  return 'Other';
}

export function getDeviceFloatingCapabilities(): DeviceFloatingCapabilities {
  const base = getAndroidWindowCapabilities();
  return {
    ...base,
    pipSupported: base.runtime === 'android_native' && (base.apiLevel ?? 0) >= 26,
  };
}

/**
 * Reads real installed Android applications through PackageManager bridge.
 * Returns null in Web Preview — never fabricates fake installed apps or hardcoded games.
 */
export function getUniversalAndroidApps(): UniversalAndroidApp[] | null {
  if (
    typeof window === 'undefined' ||
    typeof window.NexoraAndroidBridge?.getInstalledAndroidAppsJson !== 'function'
  ) {
    return null;
  }
  try {
    const raw = window.NexoraAndroidBridge.getInstalledAndroidAppsJson();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    const out: UniversalAndroidApp[] = [];
    for (const item of parsed) {
      if (!item || typeof item.packageName !== 'string' || typeof item.label !== 'string') continue;
      if (!isValidAndroidPackageName(item.packageName)) continue;
      out.push({
        packageName: item.packageName,
        label: item.label.trim() || item.packageName,
        isSystem: Boolean(item.isSystem),
        isEnabled: item.isEnabled !== false,
        versionName: typeof item.versionName === 'string' ? item.versionName : null,
        category: normalizeAndroidCategory(
          item.isSystem ? 'System' : typeof item.category === 'string' ? item.category : 'Other'
        ),
        supportsMultiWindow: Boolean(item.supportsMultiWindow),
        supportsPip: Boolean(item.supportsPip),
        launcherActivity:
          typeof item.launcherActivity === 'string' ? item.launcherActivity : null,
        freeformHintSupported:
          typeof item.freeformHintSupported === 'boolean'
            ? item.freeformHintSupported
            : undefined,
        iconDataUrl:
          typeof item.iconDataUrl === 'string' && item.iconDataUrl.startsWith('data:image/')
            ? item.iconDataUrl
            : null,
      });
    }
    return out.sort((a, b) => a.label.localeCompare(b.label));
  } catch {
    return null;
  }
}

export function filterUniversalAndroidApps(
  apps: UniversalAndroidApp[],
  query: string,
  category: AndroidAppCategory,
  includeSystem = true
): UniversalAndroidApp[] {
  const q = query.trim().toLowerCase();
  return apps.filter((app) => {
    if (!includeSystem && app.isSystem) return false;
    if (category !== 'All' && app.category !== category) return false;
    if (!q) return true;
    return (
      app.label.toLowerCase().includes(q) ||
      app.packageName.toLowerCase().includes(q) ||
      app.category.toLowerCase().includes(q)
    );
  });
}

export function readNativeFloatingSessions(): AndroidFloatingSession[] | null {
  if (
    typeof window === 'undefined' ||
    typeof window.NexoraAndroidBridge?.getAndroidFloatingSessionsJson !== 'function'
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(window.NexoraAndroidBridge.getAndroidFloatingSessionsJson());
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((s) => s && typeof s.packageName === 'string' && typeof s.label === 'string')
      .map((s, idx) => ({
        id: typeof s.id === 'string' ? s.id : `session-${s.packageName}`,
        packageName: s.packageName,
        label: s.label,
        iconDataUrl:
          typeof s.iconDataUrl === 'string' && s.iconDataUrl.startsWith('data:image/')
            ? s.iconDataUrl
            : null,
        mode:
          s.mode === 'freeform' ||
          s.mode === 'multi_window_fallback' ||
          s.mode === 'fullscreen_fallback' ||
          s.mode === 'pip_supported'
            ? s.mode
            : 'fullscreen',
        windowState:
          s.windowState === 'minimized' || s.windowState === 'maximized'
            ? s.windowState
            : 'normal',
        bounds: clampSessionBounds(
          s.bounds ?? { x: 40 + idx * 24, y: 40 + idx * 24, width: 420, height: 320 },
          1280,
          720
        ),
        restoreBounds: clampSessionBounds(
          s.restoreBounds ?? s.bounds ?? { x: 40 + idx * 24, y: 40 + idx * 24, width: 420, height: 320 },
          1280,
          720
        ),
        zIndex: typeof s.zIndex === 'number' ? s.zIndex : idx + 1,
        supportsMultiWindow: Boolean(s.supportsMultiWindow),
        supportsPip: Boolean(s.supportsPip),
        launcherActivity: typeof s.launcherActivity === 'string' ? s.launcherActivity : null,
        fallbackReason: typeof s.fallbackReason === 'string' ? s.fallbackReason : null,
        windowControlCapability:
          s.windowControlCapability === 'freeform_bounds_hint'
            ? 'freeform_bounds_hint'
            : 'system_managed_only',
        launchedAt: typeof s.launchedAt === 'number' ? s.launchedAt : Date.now(),
        lastUpdatedAt: typeof s.lastUpdatedAt === 'number' ? s.lastUpdatedAt : Date.now(),
        note: typeof s.note === 'string' ? s.note : '',
      }));
  } catch {
    return null;
  }
}

export function clampSessionBounds(
  bounds: AndroidWindowBounds,
  viewportWidth: number,
  viewportHeight: number
): AndroidWindowBounds {
  const usableH = Math.max(MIN_SESSION_HEIGHT, viewportHeight - TASKBAR_RESERVE_PX);
  const width = Math.max(
    Math.min(MIN_SESSION_WIDTH, viewportWidth),
    Math.min(bounds.width, viewportWidth)
  );
  const height = Math.max(
    Math.min(MIN_SESSION_HEIGHT, usableH),
    Math.min(bounds.height, usableH)
  );
  const maxX = Math.max(0, viewportWidth - width);
  const maxY = Math.max(0, usableH - height);
  return {
    x: Math.round(Math.max(0, Math.min(bounds.x, maxX))),
    y: Math.round(Math.max(0, Math.min(bounds.y, maxY))),
    width: Math.round(width),
    height: Math.round(height),
  };
}

export function computeCascadeBounds(
  index: number,
  viewportWidth: number,
  viewportHeight: number
): AndroidWindowBounds {
  const offset = (index % 6) * 28;
  const preferredW = Math.min(540, Math.max(320, viewportWidth * 0.48));
  const preferredH = Math.min(420, Math.max(240, (viewportHeight - TASKBAR_RESERVE_PX) * 0.65));
  return clampSessionBounds(
    {
      x: Math.max(24, (viewportWidth - preferredW) / 2 - 40 + offset),
      y: Math.max(24, (viewportHeight - TASKBAR_RESERVE_PX - preferredH) / 2 - 20 + offset),
      width: preferredW,
      height: preferredH,
    },
    viewportWidth,
    viewportHeight
  );
}

export function applySessionWindowAction(
  sessions: AndroidFloatingSession[],
  packageName: string,
  action: 'focus' | 'minimize' | 'maximize' | 'restore' | 'move' | 'resize' | 'close',
  viewportWidth: number,
  viewportHeight: number,
  nextBounds?: Partial<AndroidWindowBounds>
): AndroidFloatingSession[] {
  if (action === 'close') {
    return sessions.filter((s) => s.packageName !== packageName);
  }
  const maxZ = sessions.reduce((acc, s) => Math.max(acc, s.zIndex), 0);
  const usableH = Math.max(MIN_SESSION_HEIGHT, viewportHeight - TASKBAR_RESERVE_PX);

  return sessions.map((s) => {
    if (s.packageName !== packageName) return s;
    const now = Date.now();
    switch (action) {
      case 'focus':
        return {
          ...s,
          windowState: s.windowState === 'minimized' ? 'normal' : s.windowState,
          zIndex: maxZ + 1,
          lastUpdatedAt: now,
        };
      case 'minimize':
        return {
          ...s,
          windowState: 'minimized',
          lastUpdatedAt: now,
        };
      case 'maximize': {
        const saved = s.windowState === 'normal' ? s.bounds : s.restoreBounds;
        return {
          ...s,
          windowState: 'maximized',
          restoreBounds: saved,
          bounds: { x: 0, y: 0, width: Math.round(viewportWidth), height: Math.round(usableH) },
          zIndex: maxZ + 1,
          lastUpdatedAt: now,
        };
      }
      case 'restore':
        return {
          ...s,
          windowState: 'normal',
          bounds: clampSessionBounds(s.restoreBounds, viewportWidth, viewportHeight),
          zIndex: maxZ + 1,
          lastUpdatedAt: now,
        };
      case 'move': {
        if (s.windowState === 'maximized') return s;
        const merged = clampSessionBounds(
          { ...s.bounds, x: nextBounds?.x ?? s.bounds.x, y: nextBounds?.y ?? s.bounds.y },
          viewportWidth,
          viewportHeight
        );
        return {
          ...s,
          bounds: merged,
          restoreBounds: merged,
          zIndex: maxZ + 1,
          lastUpdatedAt: now,
        };
      }
      case 'resize': {
        if (s.windowState === 'maximized') return s;
        const merged = clampSessionBounds(
          {
            ...s.bounds,
            x: nextBounds?.x ?? s.bounds.x,
            y: nextBounds?.y ?? s.bounds.y,
            width: nextBounds?.width ?? s.bounds.width,
            height: nextBounds?.height ?? s.bounds.height,
          },
          viewportWidth,
          viewportHeight
        );
        return {
          ...s,
          bounds: merged,
          restoreBounds: merged,
          zIndex: maxZ + 1,
          lastUpdatedAt: now,
        };
      }
      default:
        return s;
    }
  });
}

/**
 * Launches ANY installed Android app honestly via official Android Intents / ActivityOptions.
 * Never fakes an internal WebView or claims freeform works when the device/ROM falls back to fullscreen.
 */
export function launchUniversalAndroidApp(
  app: Pick<UniversalAndroidApp, 'packageName' | 'label' | 'iconDataUrl' | 'supportsMultiWindow' | 'supportsPip'>,
  requestedMode: AndroidRequestedLaunchMode,
  preferredBounds: AndroidWindowBounds
): AndroidFloatingLaunchOutcome {
  if (!isValidAndroidPackageName(app.packageName)) {
    return {
      ok: false,
      status: 'failed',
      mode: null,
      packageName: app.packageName,
      message: `Nama paket Android tidak valid: ${app.packageName}`,
    };
  }

  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (!bridge) {
    return {
      ok: false,
      status: 'preview_only',
      mode: null,
      packageName: app.packageName,
      message:
        'Mode Web Preview tidak memiliki akses PackageManager Android. Jalankan di APK Android 10+ untuk membuka aplikasi secara nyata.',
    };
  }

  if (typeof bridge.launchAndroidAppWithOptions === 'function') {
    try {
      const raw = bridge.launchAndroidAppWithOptions(
        app.packageName,
        requestedMode,
        Math.round(preferredBounds.x),
        Math.round(preferredBounds.y),
        Math.round(preferredBounds.width),
        Math.round(preferredBounds.height)
      );
      const parsed = JSON.parse(raw) as {
        status?: string;
        mode?: string;
        message?: string;
        supportsMultiWindow?: boolean;
        supportsFreeform?: boolean;
        launcherActivity?: string | null;
        fallbackReason?: string | null;
        windowControlCapability?: string;
      };
      const status =
        parsed.status === 'freeform' ||
        parsed.status === 'multi_window' ||
        parsed.status === 'fullscreen' ||
        parsed.status === 'not_installed' ||
        parsed.status === 'disabled'
          ? parsed.status
          : 'failed';

      if (status === 'freeform' || status === 'multi_window' || status === 'fullscreen') {
        const sessionMode: AndroidSessionMode =
          status === 'freeform'
            ? 'freeform'
            : status === 'multi_window' || parsed.mode === 'multi_window_fallback'
            ? 'multi_window_fallback'
            : requestedMode === 'floating'
            ? 'fullscreen_fallback'
            : 'fullscreen';
        const windowControlCapability: 'freeform_bounds_hint' | 'system_managed_only' =
          parsed.windowControlCapability === 'freeform_bounds_hint' || sessionMode === 'freeform'
            ? 'freeform_bounds_hint'
            : 'system_managed_only';
        const launcherActivity =
          typeof parsed.launcherActivity === 'string' ? parsed.launcherActivity : null;
        const fallbackReason =
          typeof parsed.fallbackReason === 'string' ? parsed.fallbackReason : null;
        return {
          ok: true,
          status,
          mode: sessionMode,
          packageName: app.packageName,
          fallbackReason,
          windowControlCapability,
          message:
            parsed.message ||
            (sessionMode === 'freeform'
              ? `${app.label} dibuka dengan hint Android Freeform Window.`
              : sessionMode === 'multi_window_fallback'
              ? `${app.label} dibuka dengan kompatibilitas Android Multi-Window (ukuran jendela diatur sistem Android).`
              : sessionMode === 'fullscreen_fallback'
              ? `${app.label} dibuka fullscreen karena perangkat/aplikasi tidak mendukung freeform.`
              : `${app.label} dibuka dalam mode fullscreen Android.`),
          session: {
            id: `session-${app.packageName}`,
            packageName: app.packageName,
            label: app.label,
            iconDataUrl: app.iconDataUrl,
            mode: sessionMode,
            windowState: 'normal',
            bounds: preferredBounds,
            restoreBounds: preferredBounds,
            zIndex: Date.now(),
            supportsMultiWindow: parsed.supportsMultiWindow ?? app.supportsMultiWindow,
            supportsPip: app.supportsPip,
            launcherActivity,
            fallbackReason,
            windowControlCapability,
            launchedAt: Date.now(),
            lastUpdatedAt: Date.now(),
            note:
              sessionMode === 'freeform'
                ? 'Berjalan sebagai Activity Android native dengan launch bounds freeform.'
                : sessionMode === 'multi_window_fallback'
                ? 'Berjalan sebagai Activity Android native dengan dukungan Multi-Window sistem.'
                : 'Berjalan sebagai Activity Android fullscreen native.',
          },
        };
      }

      return {
        ok: false,
        status,
        mode: null,
        packageName: app.packageName,
        message: parsed.message || `Gagal membuka ${app.label} (${app.packageName}).`,
      };
    } catch {
      return {
        ok: false,
        status: 'failed',
        mode: null,
        packageName: app.packageName,
        message: `Terjadi kesalahan saat memanggil launcher native untuk ${app.label}.`,
      };
    }
  }

  // Fallback to legacy mode-aware bridge
  const rawMode =
    bridge.launchAndroidAppMode?.(app.packageName) ??
    (bridge.launchAndroidApp?.(app.packageName) ? 'fullscreen' : 'not_installed');
  if (rawMode === 'freeform' || rawMode === 'fullscreen') {
    const sessionMode: AndroidSessionMode =
      rawMode === 'freeform'
        ? 'freeform'
        : requestedMode === 'floating'
        ? 'fullscreen_fallback'
        : 'fullscreen';
    return {
      ok: true,
      status: rawMode,
      mode: sessionMode,
      packageName: app.packageName,
      message:
        sessionMode === 'freeform'
          ? `${app.label} dibuka dalam mode Android Freeform.`
          : `${app.label} dibuka dalam mode fullscreen Android.`,
    };
  }
  return {
    ok: false,
    status: rawMode === 'not_installed' || rawMode === 'disabled' ? rawMode : 'failed',
    mode: null,
    packageName: app.packageName,
    message: `Gagal membuka ${app.label} (${rawMode}).`,
  };
}
