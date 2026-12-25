import { APP_MAP } from '../data/desktopApps';
import type { AppId, DesktopAppMeta } from '../data/types';

export type AppLaunchOutcomeKind =
  | 'launched_internal_floating'
  | 'launched_android_freeform'
  | 'launched_android_fullscreen'
  | 'not_installed'
  | 'launch_failed';

export interface AppLaunchResult {
  appId: AppId;
  kind: AppLaunchOutcomeKind;
  packageName?: string;
  /** Honest presentation mode reported without faking freeform/floating state. */
  windowMode: 'floating_internal' | 'android_freeform' | 'android_fullscreen' | 'none';
  message: string;
}

export interface NexoraAndroidBridge {
  launchAndroidApp?: (packageName: string) => boolean;
  launchAndroidAppMode?: (packageName: string) => string; // 'freeform' | 'fullscreen' | 'not_installed' | 'disabled' | 'failed'
  supportsFreeformWindow?: () => boolean;
  isAppInstalled?: (packageName: string) => boolean;
  isAppDisabled?: (packageName: string) => boolean;
  canDrawOverlays?: () => boolean;
  openOverlayPermissionSettings?: () => boolean;
  startFloatingOverlay?: () => boolean;
  stopFloatingOverlay?: () => boolean;
  isFloatingOverlayRunning?: () => boolean;
  isInMultiWindowMode?: () => boolean;
  getDisplayScale?: () => number;
  setDisplayScale?: (scale: number) => boolean;
  getWindowCapabilitiesJson?: () => string;
  getRuntimeDeviceReportJson?: () => string;
  getRuntimeSnapshotJson?: () => string;
  installBuiltInRuntime?: () => boolean;
  repairBuiltInRuntime?: () => boolean;
  updateBuiltInRuntime?: () => boolean;
  uninstallBuiltInRuntime?: () => boolean;
  validateBuiltInRuntime?: () => boolean;
  downloadComponentRuntime?: (componentId: string) => boolean;
  checkRuntimeUpdates?: () => boolean;
  runComponentTestsJson?: () => string;
  launchWindowsExe?: (exePath: string) => string;
}

export interface NativeRuntimeLogEntry {
  timestampMs?: number;
  level?: string;
  message?: string;
}

export interface NativeRuntimeSnapshot {
  state: string;
  deviceStatus?: 'DEVICE_SUPPORTED' | 'DEVICE_UNSUPPORTED';
  stepIndex: number;
  progressPercent: number;
  message: string;
  selectedGraphics: string;
  missingRequired: string[];
  verifiedComponentIds: string[];
  failedComponentIds?: string[];
  totalRequired: number;
  storageUsedBytes: number;
  canOpenRuntime: boolean;
  downloadedBytes: number;
  totalBytes: number;
  lowMemoryMode: boolean;
  detectedAbis: string[];
  alternatives: string[];
  exeLauncherEnabled: boolean;
  activeComponentId?: string;
  activePhase?: string;
  installedVersion?: string | null;
  installerVersion?: string;
  componentStates?: Record<
    string,
    {
      id: string;
      version?: string | null;
      status: string;
      validationStatus: string;
      installPath?: string;
      sha256?: string | null;
      installedFileCount?: number;
      archiveSizeBytes?: number;
      verifiedAtEpochMs?: number;
    }
  >;
  logs?: NativeRuntimeLogEntry[];
}

export interface NativeRuntimeDeviceReport {
  sdkInt: number;
  primaryAbi: string;
  supportedAbis: string[];
  supported64BitAbis?: string[];
  supported32BitAbis?: string[];
  legacyCpuAbi?: string;
  legacyCpuAbi2?: string;
  cpuIs64Bit?: boolean;
  osIs64Bit?: boolean;
  appProcessIs64Bit?: boolean;
  deviceStatus?: 'DEVICE_SUPPORTED' | 'DEVICE_UNSUPPORTED';
  nativeArm64Probe: boolean;
  hasVulkanLoader: boolean;
  gpuVendor: string;
  gpuRenderer: string;
  vulkanVersionRaw: number;
  glesVersion?: string;
  availableStorageBytes: number;
  totalRamBytes: number;
  cpuCores: number;
  supported?: boolean;
  selectedGraphics?: string;
  turnipAllowed?: boolean;
  dxvkAllowed?: boolean;
  lowMemoryMode?: boolean;
  reasons?: string[];
  warnings?: string[];
  alternatives?: string[];
}

export interface AndroidWindowCapabilities {
  runtime: 'android_native' | 'web_preview';
  apiLevel: number | null;
  arm64Host: boolean | null;
  manufacturer: string | null;
  isMiuiOrHyperOs: boolean;
  romVersionLabel: string | null;
  freeformSupported: boolean;
  freeformReliable: boolean;
  multiWindowSupported: boolean;
  inMultiWindowMode: boolean;
  canDrawOverlays: boolean;
  overlayRunning: boolean;
  internalFloatingAvailable: boolean;
}

/**
 * Honestly queries native Android window/multi-window/MIUI/overlay capabilities.
 * Never claims native Freeform or SYSTEM_ALERT_WINDOW is granted in web preview.
 */
export function getAndroidWindowCapabilities(): AndroidWindowCapabilities {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (!bridge) {
    return {
      runtime: 'web_preview',
      apiLevel: null,
      arm64Host: null,
      manufacturer: null,
      isMiuiOrHyperOs: false,
      romVersionLabel: null,
      freeformSupported: false,
      freeformReliable: false,
      multiWindowSupported: false,
      inMultiWindowMode: false,
      canDrawOverlays: false,
      overlayRunning: false,
      internalFloatingAvailable: true,
    };
  }

  if (typeof bridge.getWindowCapabilitiesJson === 'function') {
    try {
      const parsed = JSON.parse(bridge.getWindowCapabilitiesJson()) as Partial<AndroidWindowCapabilities>;
      return {
        runtime: 'android_native',
        apiLevel: typeof parsed.apiLevel === 'number' ? parsed.apiLevel : null,
        arm64Host: typeof parsed.arm64Host === 'boolean' ? parsed.arm64Host : null,
        manufacturer: typeof parsed.manufacturer === 'string' ? parsed.manufacturer : null,
        isMiuiOrHyperOs: Boolean(parsed.isMiuiOrHyperOs),
        romVersionLabel: typeof parsed.romVersionLabel === 'string' ? parsed.romVersionLabel : null,
        freeformSupported: Boolean(parsed.freeformSupported),
        freeformReliable: Boolean(parsed.freeformReliable),
        multiWindowSupported: Boolean(parsed.multiWindowSupported),
        inMultiWindowMode: Boolean(parsed.inMultiWindowMode),
        canDrawOverlays: Boolean(parsed.canDrawOverlays),
        overlayRunning: Boolean(parsed.overlayRunning),
        internalFloatingAvailable: true,
      };
    } catch {
      // fall through to individual getters below
    }
  }

  const freeformSupported = Boolean(bridge.supportsFreeformWindow?.());
  return {
    runtime: 'android_native',
    apiLevel: null,
    arm64Host: null,
    manufacturer: null,
    isMiuiOrHyperOs: false,
    romVersionLabel: null,
    freeformSupported,
    freeformReliable: freeformSupported,
    multiWindowSupported: true,
    inMultiWindowMode: Boolean(bridge.isInMultiWindowMode?.()),
    canDrawOverlays: Boolean(bridge.canDrawOverlays?.()),
    overlayRunning: Boolean(bridge.isFloatingOverlayRunning?.()),
    internalFloatingAvailable: true,
  };
}

declare global {
  interface Window {
    NexoraAndroidBridge?: NexoraAndroidBridge;
  }
}

export const EXTERNAL_ANDROID_APP_IDS: ReadonlySet<AppId> = new Set<AppId>([
  'chrome',
  'playstore',
  'gmail',
  'youtube',
  'outlook',
]);

export function isExternalAndroidApp(appId: AppId): boolean {
  const meta = APP_MAP[appId];
  return meta?.sourceType === 'android_intent' || EXTERNAL_ANDROID_APP_IDS.has(appId);
}

/**
 * Queries the real Android native bridge when embedded inside an APK WebView.
 * Never fabricates PackageManager installation results or freeform support in a browser.
 */
export function detectNativeAndroidApp(packageName: string): {
  runtime: 'android_native' | 'web_preview';
  installed: boolean | null;
  disabled: boolean | null;
  freeformSupported: boolean;
} {
  if (typeof window === 'undefined' || !window.NexoraAndroidBridge?.isAppInstalled) {
    return {
      runtime: 'web_preview',
      installed: null,
      disabled: null,
      freeformSupported: false,
    };
  }
  const installed = Boolean(window.NexoraAndroidBridge.isAppInstalled(packageName));
  const disabled = Boolean(window.NexoraAndroidBridge.isAppDisabled?.(packageName));
  const freeformSupported = Boolean(window.NexoraAndroidBridge.supportsFreeformWindow?.());
  return {
    runtime: 'android_native',
    installed,
    disabled,
    freeformSupported,
  };
}

export interface LaunchHandlers {
  onOpenInternalWindow: (
    meta: DesktopAppMeta,
    initialPath?: string,
    initialFolder?: string
  ) => void;
  onDirectExternalLaunch?: (result: AppLaunchResult) => void;
  onLaunchFailure?: (result: AppLaunchResult) => void;
}

/**
 * Global NEXORA ApplicationLaunchManager — ZERO automatic website or Play Store redirects.
 *
 * - Internal NEXORA apps (File Manager, Settings, Gallery, Calculator, Notes, Runtime, etc.)
 *   always open directly inside their real Floating Window.
 * - External Android apps (Chrome, YouTube, Gmail, Play Store, Outlook):
 *   1) On native Android APK: invokes PackageManager via NexoraAndroidBridge.
 *      Uses public freeform launch options ONLY if the device declares FEATURE_FREEFORM_WINDOW_MANAGEMENT;
 *      otherwise launches as a standard Android Activity and reports 'android_fullscreen' honestly.
 *   2) If not installed or in web browser preview (no native PackageManager):
 *      returns honest 'not_installed' / 'launch_failed' error — NEVER redirects to google.com,
 *      youtube.com, download pages, or Play Store automatically.
 */
export function executeApplicationLaunch(
  appId: AppId,
  handlers: LaunchHandlers,
  options?: { initialPath?: string; initialFolder?: string }
): AppLaunchResult {
  const meta = APP_MAP[appId];
  if (!meta) {
    const failed: AppLaunchResult = {
      appId,
      kind: 'launch_failed',
      windowMode: 'none',
      message: `Aplikasi "${appId}" tidak ditemukan di registry.`,
    };
    handlers.onLaunchFailure?.(failed);
    return failed;
  }

  // 1. External Android application — ZERO web redirect, ZERO fake window
  if (isExternalAndroidApp(appId)) {
    const packageName = meta.androidPackage;
    const status = packageName ? detectNativeAndroidApp(packageName) : null;

    if (
      packageName &&
      status?.runtime === 'android_native' &&
      typeof window !== 'undefined' &&
      window.NexoraAndroidBridge
    ) {
      if (status.installed === false) {
        const notInstalled: AppLaunchResult = {
          appId,
          kind: 'not_installed',
          packageName,
          windowMode: 'none',
          message: `Application Not Installed: ${meta.name} (${packageName}) belum terinstal di perangkat.`,
        };
        handlers.onLaunchFailure?.(notInstalled);
        return notInstalled;
      }

      if (status.disabled === true) {
        const disabledResult: AppLaunchResult = {
          appId,
          kind: 'launch_failed',
          packageName,
          windowMode: 'none',
          message: `${meta.name} (${packageName}) sedang dinonaktifkan di pengaturan Android.`,
        };
        handlers.onLaunchFailure?.(disabledResult);
        return disabledResult;
      }

      // Prefer mode-aware launcher that distinguishes freeform vs standard fullscreen Activity
      if (typeof window.NexoraAndroidBridge.launchAndroidAppMode === 'function') {
        const mode = window.NexoraAndroidBridge.launchAndroidAppMode(packageName);
        if (mode === 'freeform') {
          const okFreeform: AppLaunchResult = {
            appId,
            kind: 'launched_android_freeform',
            packageName,
            windowMode: 'android_freeform',
            message: `Membuka ${meta.name} dalam mode Android freeform…`,
          };
          handlers.onDirectExternalLaunch?.(okFreeform);
          return okFreeform;
        }
        if (mode === 'fullscreen') {
          const okFullscreen: AppLaunchResult = {
            appId,
            kind: 'launched_android_fullscreen',
            packageName,
            windowMode: 'android_fullscreen',
            message: `Membuka ${meta.name} sebagai Activity Android (perangkat tidak mendukung freeform).`,
          };
          handlers.onDirectExternalLaunch?.(okFullscreen);
          return okFullscreen;
        }
        if (mode === 'not_installed') {
          const notInstalled: AppLaunchResult = {
            appId,
            kind: 'not_installed',
            packageName,
            windowMode: 'none',
            message: `Application Not Installed: ${meta.name} (${packageName}) belum terinstal.`,
          };
          handlers.onLaunchFailure?.(notInstalled);
          return notInstalled;
        }
      } else if (typeof window.NexoraAndroidBridge.launchAndroidApp === 'function') {
        const launched = window.NexoraAndroidBridge.launchAndroidApp(packageName);
        if (launched) {
          const isFreeform = status.freeformSupported;
          const ok: AppLaunchResult = {
            appId,
            kind: isFreeform ? 'launched_android_freeform' : 'launched_android_fullscreen',
            packageName,
            windowMode: isFreeform ? 'android_freeform' : 'android_fullscreen',
            message: isFreeform
              ? `Membuka ${meta.name} dalam mode Android freeform…`
              : `Membuka ${meta.name} sebagai Activity Android biasa.`,
          };
          handlers.onDirectExternalLaunch?.(ok);
          return ok;
        }
      }

      const failedLaunch: AppLaunchResult = {
        appId,
        kind: 'launch_failed',
        packageName,
        windowMode: 'none',
        message: `Gagal menjalankan Activity ${meta.name} (${packageName}).`,
      };
      handlers.onLaunchFailure?.(failedLaunch);
      return failedLaunch;
    }

    // No native Android bridge (Web Preview) — NEVER redirect to website or Play Store!
    const notInstalledPreview: AppLaunchResult = {
      appId,
      kind: 'not_installed',
      packageName,
      windowMode: 'none',
      message: `Application Not Installed: ${meta.name}${packageName ? ` (${packageName})` : ''} hanya dapat dijalankan pada APK Android 10+ native (tidak ada redirect website).`,
    };
    handlers.onLaunchFailure?.(notInstalledPreview);
    return notInstalledPreview;
  }

  // 2. Internal NEXORA application — always opens directly inside its Floating Window
  handlers.onOpenInternalWindow(meta, options?.initialPath, options?.initialFolder);
  return {
    appId,
    kind: 'launched_internal_floating',
    windowMode: 'floating_internal',
    message: `Membuka ${meta.name}…`,
  };
}
