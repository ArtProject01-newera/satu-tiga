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
  getSystemBarsMode?: () => string;
  setSystemBarsMode?: (mode: string) => boolean;
  getWindowCapabilitiesJson?: () => string;
  getRuntimeDeviceReportJson?: () => string;
  getRuntimeSnapshotJson?: () => string;
  installBuiltInRuntime?: () => boolean;
  repairBuiltInRuntime?: () => boolean;
  updateBuiltInRuntime?: () => boolean;
  uninstallBuiltInRuntime?: () => boolean;
  validateBuiltInRuntime?: () => boolean;
  downloadComponentRuntime?: (componentId: string) => boolean;
  cancelRuntimeOperation?: () => boolean;
  checkRuntimeUpdates?: () => boolean;
  runComponentTestsJson?: () => string;
  runBox64ValidationJson?: () => string;
  retryBox64TestJson?: () => string;
  retryWineTestJson?: () => string;
  verifyRuntimeFilesJson?: () => string;
  clearRuntimeCache?: () => boolean;
  getRuntimeLogsJson?: () => string;
  launchWindowsExe?: (exePath: string) => string;
  inspectWindowsPackageJson?: (packagePath: string) => string;
  installWindowsPackageJson?: (packagePath: string, installId: string, mode: string) => string;
  startWindowsInstallAsync?: (packagePath: string, installId: string, mode: string) => boolean;
  cancelWindowsInstall?: (installId: string) => boolean;
  cancelSafStaging?: (ref: string) => boolean;
  getInstalledWindowsAppsJson?: () => string;
  // Android 10+ Storage Access Framework (SAF) & ContentResolver staging
  pickWindowsPackageDocument?: () => boolean;
  pickSafFolderTree?: () => boolean;
  pickDownloadsFolderTree?: () => boolean;
  createSafDocument?: (suggestedName: string, mimeType: string) => boolean;
  listPersistedSafUrisJson?: () => string;
  listSafFolderEntriesJson?: (treeUri: string) => string;
  safCreateFolderJson?: (parentTreeUri: string, folderName: string) => string;
  safRenameDocumentJson?: (docUri: string, newName: string) => string;
  safDeleteDocumentJson?: (docUri: string) => string;
  safCopyDocumentJson?: (sourceUri: string, destParentTreeUri: string, targetName: string) => string;
  safMoveDocumentJson?: (sourceUri: string, sourceParentUri: string, destParentTreeUri: string) => string;
  safReadDocumentTextJson?: (docUri: string, maxBytes: number) => string;
  safOpenDocumentExternal?: (docUri: string, mimeType: string) => boolean;
  getSafOnboardingStateJson?: () => string;
  saveSafOnboardingStateJson?: (stateJson: string) => boolean;
  stageWindowsPackageJson?: (uriOrPath: string) => string;
  releasePersistedSafUri?: (uriString: string) => boolean;
  resetAllSafPermissions?: () => boolean;
  cleanupStagedWindowsPackages?: () => number;
  // Full Android 3-layer storage access (SAF + MediaStore + App Private Storage)
  storageGetLocationsJson?: () => string;
  storageQueryMediaStoreJson?: (category: string, query: string, sortBy: string, ascending: boolean, limit: number) => string;
  storageQueryDownloadsJson?: (query: string, sortBy: string, ascending: boolean) => string;
  storageListAppPrivateJson?: (area: string, subPath: string, query: string, sortBy: string, ascending: boolean) => string;
  storageCreateAppPrivateFolderJson?: (area: string, subPath: string, name: string) => string;
  storageDeleteAppPrivateJson?: (area: string, relPath: string) => string;
  storageClearAppCacheJson?: () => string;
  storageRequestMediaPermission?: () => boolean;
  storageGetMediaPermissionStatusJson?: () => string;
  storageGetUsageJson?: () => string;
  storageGetDetailedPermissionsJson?: () => string;
  storageDeleteMediaUriJson?: (uri: string) => string;
  getInstalledAndroidAppsJson?: () => string;
  getAndroidStorageSummaryJson?: () => string;
  openAndroidAppSettings?: (packageName: string) => boolean;
  launchAndroidAppWithOptions?: (
    packageName: string,
    mode: string,
    xPx: number,
    yPx: number,
    widthPx: number,
    heightPx: number
  ) => string;
  getAndroidFloatingSessionsJson?: () => string;
  updateAndroidFloatingSession?: (
    packageName: string,
    action: string,
    xPx: number,
    yPx: number,
    widthPx: number,
    heightPx: number
  ) => boolean;
  // Isolated Chromium-based Android WebView browser engine (zero JS bridge exposed to guest pages)
  isNativeBrowserSupported?: () => boolean;
  browserSyncViewport?: (
    tabId: string,
    url: string,
    xCss: number,
    yCss: number,
    widthCss: number,
    heightCss: number,
    visible: boolean,
    desktopMode: boolean,
    zoomPercent: number,
    cookiesEnabled: boolean
  ) => boolean;
  browserNavigate?: (tabId: string, url: string) => boolean;
  floatingWebNavigate?: (tabId: string, url: string) => boolean;
  browserOpenInChrome?: (url: string) => boolean;
  browserBack?: (tabId: string) => boolean;
  browserForward?: (tabId: string) => boolean;
  browserReload?: (tabId: string) => boolean;
  browserStop?: (tabId: string) => boolean;
  browserCloseTab?: (tabId: string) => boolean;
  browserHideAll?: () => boolean;
  browserSetZoom?: (tabId: string, zoomPercent: number) => boolean;
  browserSetDesktopMode?: (tabId: string, desktopMode: boolean) => boolean;
  browserSetForceDesktopUserAgent?: (tabId: string, forceDesktopUa: boolean) => boolean;
  browserSetDesktopViewportWidth?: (tabId: string, widthPx: number) => boolean;
  browserSetDefaultDesktopConfig?: (
    desktopMode: boolean,
    forceDesktopUa: boolean,
    viewportWidthPx: number,
    zoomPercent: number
  ) => boolean;
  browserSetCookiesEnabled?: (enabled: boolean) => boolean;
  browserSetYouTubeCompatCookies?: (enabled: boolean) => boolean;
  browserClearData?: (clearCache: boolean, clearCookies: boolean, clearHistory: boolean) => boolean;
  browserClearCacheOnly?: () => boolean;
  browserGetDiagnosticsJson?: () => string;
  browserDiagnose?: () => string;
  browserRepair?: (tabId: string) => boolean;
  browserOpenWebViewUpdates?: () => boolean;
  browserGetDownloadsJson?: () => string;
  browserStartDownload?: (url: string, fileName: string, mimeType: string) => boolean;
  browserOpenDownload?: (downloadId: number) => boolean;
  browserCancelDownload?: (downloadId: number) => boolean;
  // Advanced Gamepad Mapping System (official InputDevice APIs & optional overlay)
  getConnectedGamepadsJson?: () => string;
  getGamepadCapabilitiesJson?: () => string;
  getGamepadProfilesJson?: () => string;
  saveGamepadProfileJson?: (profileJson: string) => boolean;
  resetGamepadProfile?: (profileId: string) => boolean;
  setActiveGamepadProfile?: (profileId: string) => boolean;
  startGamepadOverlay?: (profileId: string) => boolean;
  stopGamepadOverlay?: () => boolean;
  isGamepadOverlayRunning?: () => boolean;
  // NEXORA X-GAME (official Android game detection, telemetry, overlay, audio/brightness/DND/latency)
  getGameBoosterTelemetryJson?: () => string;
  optimizeNexoraMemoryJson?: () => string;
  openSystemSettings?: (target: string) => boolean;
  xgameGetInstalledGamesJson?: () => string;
  xgameGetExtendedTelemetryJson?: () => string;
  xgameSetOverlayEnabled?: (enabled: boolean) => boolean;
  xgameIsOverlayRunning?: () => boolean;
  xgameSetMediaVolumePercent?: (percent: number) => boolean;
  xgameSetWindowBrightnessPercent?: (percent: number) => boolean;
  xgameGetDndAccessStatus?: () => boolean;
  xgameMeasureNetworkLatencyJson?: () => string;
  xgameReturnToNexora?: () => boolean;
  // NEXORA KEYMAPPER (real InputDevice detection, Room/prefs persistence, opt-in AccessibilityService & overlay)
  keymapperGetInputDevicesJson?: () => string;
  keymapperGetProfilesJson?: () => string;
  keymapperSaveProfilesJson?: (rawJson: string) => boolean;
  keymapperUpsertProfileJson?: (profileJson: string) => boolean;
  keymapperDeleteProfile?: (profileId: string) => boolean;
  keymapperGetActiveProfileId?: () => string;
  keymapperSetActiveProfileId?: (profileId: string) => boolean;
  keymapperIsAccessibilityEnabled?: () => boolean;
  keymapperOpenAccessibilitySettings?: () => boolean;
  keymapperSetArmed?: (armed: boolean) => boolean;
  keymapperEmergencyStop?: () => boolean;
  keymapperSetOverlayEnabled?: (enabled: boolean, profileName: string) => boolean;
  keymapperIsOverlayRunning?: () => boolean;
  keymapperGetCompatibilityJson?: () => string;
  keymapperHasOverlayPermission?: () => boolean;
  keymapperOpenOverlaySettings?: () => boolean;
  keymapperUpdateOverlayConfigJson?: (profileJson: string) => boolean;
  keymapperSetOverlayEditMode?: (editing: boolean) => boolean;
  keymapperSetOverlayLocked?: (locked: boolean) => boolean;
  // NEXORA PLAYSTATION HUB (Official PPSSPP integration + SAF ISO/CSO scanner + local store)
  pshubGetPpssppStatusJson?: () => string;
  pshubRetryCoreInitJson?: () => string;
  pshubScanFilesJson?: () => string;
  pshubVerifyJniJson?: () => string;
  pshubVerifyAssetsJson?: () => string;
  pshubRepairAssetsJson?: () => string;
  pshubRestartCoreJson?: () => string;
  pshubValidateCoreJson?: () => string;
  pshubRunLaunchTestJson?: () => string;
  pshubLaunchGameUriJson?: (uri: string, preferredPackage: string) => string;
  pshubOpenOfficialInstall?: (preferPlayStore: boolean) => boolean;
  pshubOpenPpssppSettings?: () => boolean;
  pshubOpenSafFolderPicker?: () => boolean;
  pshubRescanLastFolder?: () => boolean;
  pshubGetLibraryJson?: () => string;
  pshubSaveLibraryJson?: (rawJson: string) => boolean;
  pshubGetSettingsJson?: () => string;
  pshubSaveSettingsJson?: (rawJson: string) => boolean;
  pshubApplyPresetJson?: (presetId: string) => string;
  pshubGetControllerProfileJson?: () => string;
  pshubSaveControllerProfileJson?: (rawJson: string) => boolean;
  pshubGetSaveOverviewJson?: () => string;
  pshubDeleteSaveState?: (fileName: string) => boolean;
  pshubRequestBackupSaf?: () => boolean;
  pshubRequestRestoreSaf?: () => boolean;
  // Full OTA Auto-Update System (GitHub Releases + SHA-256 + Signer Parity + PackageInstaller)
  otaGetAppInfoJson?: () => string;
  otaGetPrefsJson?: () => string;
  otaSavePrefsJson?: (prefsJson: string) => boolean;
  otaCheckForUpdates?: (channel: string) => boolean;
  otaStartDownload?: (updateJson: string) => boolean;
  otaPauseDownload?: () => boolean;
  otaResumeDownload?: () => boolean;
  otaCancelDownload?: () => boolean;
  otaVerifyAndInstall?: (expectedSha256: string, expectedSizeBytes: number) => boolean;
  otaCanRequestPackageInstalls?: () => boolean;
  otaOpenInstallUnknownAppsSettings?: () => boolean;
}

export interface NativeInstalledAndroidApp {
  packageName: string;
  label: string;
  isSystem?: boolean;
  isEnabled?: boolean;
  versionName?: string | null;
  category?: string;
  supportsMultiWindow?: boolean;
  supportsPip?: boolean;
  iconDataUrl?: string | null;
}

export interface NativeAndroidStorageSummary {
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  accessibleFolders?: string[];
  safGrantedUris?: string[];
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
  msiexecAvailable?: boolean;
  msiexecPath?: string | null;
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
  appProcessAbi?: string;
  nativeCompiledAbi?: string;
  nativePointerSizeBytes?: number;
  nativeRuntimeArch?: 'arm64-v8a' | 'armeabi-v7a' | 'unsupported';
  deviceStatus?: 'DEVICE_SUPPORTED' | 'DEVICE_UNSUPPORTED';
  nativeArm64Probe: boolean;
  nativeArm32Probe?: boolean;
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
  arm32Host?: boolean | null;
  supportedAbis?: string[];
  manufacturer: string | null;
  isMiuiOrHyperOs: boolean;
  romVersionLabel: string | null;
  freeformSupported: boolean;
  freeformReliable: boolean;
  multiWindowSupported: boolean;
  recommendedLaunchMode?: 'freeform' | 'multi_window' | 'normal';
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
        arm32Host: typeof parsed.arm32Host === 'boolean' ? parsed.arm32Host : null,
        supportedAbis: Array.isArray(parsed.supportedAbis)
          ? parsed.supportedAbis.filter((v): v is string => typeof v === 'string')
          : undefined,
        manufacturer: typeof parsed.manufacturer === 'string' ? parsed.manufacturer : null,
        isMiuiOrHyperOs: Boolean(parsed.isMiuiOrHyperOs),
        romVersionLabel: typeof parsed.romVersionLabel === 'string' ? parsed.romVersionLabel : null,
        freeformSupported: Boolean(parsed.freeformSupported),
        freeformReliable: Boolean(parsed.freeformReliable),
        multiWindowSupported: Boolean(parsed.multiWindowSupported),
        recommendedLaunchMode:
          parsed.recommendedLaunchMode === 'freeform' ||
          parsed.recommendedLaunchMode === 'multi_window' ||
          parsed.recommendedLaunchMode === 'normal'
            ? parsed.recommendedLaunchMode
            : undefined,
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

export const INTERNAL_ONLY_APP_IDS: ReadonlySet<AppId> = new Set<AppId>([
  'thispc',
  'files',
  'settings',
  'controlpanel',
  'recycle',
  'taskmanager',
  'terminal',
  'appstore',
  'browser',
  'uninstaller',
  'camera',
  'clock',
  'themes',
  'gallery',
  'feedback',
  'calendar',
  'recorder',
  'calculator',
  'notes',
  'weather',
  'scanner',
  'runtime',
  'apk',
  'gpu',
  'sysinfo',
  'architecture',
]);

export const EXTERNAL_ANDROID_APP_IDS: ReadonlySet<AppId> = new Set<AppId>([
  'chrome',
  'playstore',
  'gmail',
  'youtube',
  'outlook',
]);

export function isExternalAndroidApp(appId: AppId): boolean {
  // Hard routing guard: internal NEXORA apps (especially Settings, Control Panel, This PC, Browser)
  // MUST NEVER resolve as external Android intents or redirect to Chrome.
  if (INTERNAL_ONLY_APP_IDS.has(appId)) {
    return false;
  }
  const meta = APP_MAP[appId];
  return meta?.sourceType === 'android_intent' || EXTERNAL_ANDROID_APP_IDS.has(appId);
}

/**
 * Safely reads live installed Android packages from native PackageManager bridge when hosted in APK.
 * Returns null in web browser preview (never fabricates fake installed Android packages).
 */
export function getNativeInstalledAndroidApps(): NativeInstalledAndroidApp[] | null {
  if (typeof window === 'undefined' || typeof window.NexoraAndroidBridge?.getInstalledAndroidAppsJson !== 'function') {
    return null;
  }
  try {
    const raw = window.NexoraAndroidBridge.getInstalledAndroidAppsJson();
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return null;
    return parsed
      .filter((item): item is NativeInstalledAndroidApp => Boolean(item && typeof item.packageName === 'string' && typeof item.label === 'string'))
      .map((item) => ({
        packageName: item.packageName,
        label: item.label,
        isSystem: Boolean(item.isSystem),
        isEnabled: item.isEnabled !== false,
        versionName: typeof item.versionName === 'string' ? item.versionName : null,
      }));
  } catch {
    return null;
  }
}

/**
 * Safely reads real StatFs Android storage metrics from native bridge when hosted in APK.
 * Returns null in web browser preview.
 */
export function getNativeAndroidStorageSummary(): NativeAndroidStorageSummary | null {
  if (typeof window === 'undefined' || typeof window.NexoraAndroidBridge?.getAndroidStorageSummaryJson !== 'function') {
    return null;
  }
  try {
    const parsed = JSON.parse(window.NexoraAndroidBridge.getAndroidStorageSummaryJson()) as Partial<NativeAndroidStorageSummary>;
    if (typeof parsed.totalBytes !== 'number' || typeof parsed.availableBytes !== 'number') {
      return null;
    }
    return {
      totalBytes: parsed.totalBytes,
      availableBytes: parsed.availableBytes,
      usedBytes: typeof parsed.usedBytes === 'number' ? parsed.usedBytes : Math.max(0, parsed.totalBytes - parsed.availableBytes),
      accessibleFolders: Array.isArray(parsed.accessibleFolders) ? parsed.accessibleFolders : undefined,
      safGrantedUris: Array.isArray(parsed.safGrantedUris) ? parsed.safGrantedUris : undefined,
    };
  } catch {
    return null;
  }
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

export interface LaunchOptions {
  initialPath?: string;
  initialFolder?: string;
  settingsSection?: import('../data/types').SettingsSectionId;
  initialUrl?: string;
}

export interface LaunchHandlers {
  onOpenInternalWindow: (
    meta: DesktopAppMeta,
    initialPath?: string,
    initialFolder?: string,
    extra?: Pick<LaunchOptions, 'settingsSection' | 'initialUrl'>
  ) => void;
  onDirectExternalLaunch?: (result: AppLaunchResult) => void;
  onLaunchFailure?: (result: AppLaunchResult) => void;
}

/**
 * Global NEXORA ApplicationLaunchManager — ZERO automatic website or Chrome redirects.
 *
 * - Internal NEXORA apps (This PC, File Explorer, Settings, Control Panel, Recycle Bin,
 *   Task Manager, Terminal, App Store, Browser, Uninstaller, Runtime, etc.)
 *   ALWAYS open directly inside their real internal Floating Window.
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
  options?: LaunchOptions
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

  // 1. Explicit hard guard: internal-only apps ALWAYS open internally
  if (INTERNAL_ONLY_APP_IDS.has(appId)) {
    handlers.onOpenInternalWindow(meta, options?.initialPath, options?.initialFolder, {
      settingsSection: options?.settingsSection,
      initialUrl: options?.initialUrl,
    });
    return {
      appId,
      kind: 'launched_internal_floating',
      windowMode: 'floating_internal',
      message: `Membuka ${meta.name}…`,
    };
  }

  // 2. External Android application — ZERO web redirect, ZERO fake window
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
