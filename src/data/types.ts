import type { SystemBarsDisplayMode } from '../utils/displayMode';

export type AppId =
  // 10 Default Windows 11 PC Desktop Applications (all internal)
  | 'thispc'
  | 'files'
  | 'settings'
  | 'controlpanel'
  | 'recycle'
  | 'taskmanager'
  | 'terminal'
  | 'appstore'
  | 'browser'
  | 'uninstaller'
  // Additional Built-In NEXORA Applications
  | 'camera'
  | 'clock'
  | 'themes'
  | 'gallery'
  | 'feedback'
  | 'calendar'
  | 'recorder'
  | 'calculator'
  | 'notes'
  | 'weather'
  | 'scanner'
  | 'gaming'
  | 'keymapper'
  | 'pshub'
  // Installed Android Apps (External Intent via PackageManager — never on desktop by default)
  | 'chrome'
  | 'playstore'
  | 'gmail'
  | 'youtube'
  | 'outlook'
  // Preserved internal technical modules (accessible via Settings / Control Panel / This PC / App Store)
  | 'runtime'
  | 'apk'
  | 'gpu'
  | 'sysinfo'
  | 'architecture';

export type SnapZone = 'none' | 'left' | 'right' | 'maximized';

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface WindowInstance {
  id: string;
  appId: AppId;
  title: string;
  rect: WindowRect;
  restoreRect: WindowRect;
  isMinimized: boolean;
  snap: SnapZone;
  zIndex: number;
  payload?: {
    initialPath?: string;
    initialFolder?: string;
    settingsSection?: SettingsSectionId;
    initialUrl?: string;
  };
}

export type AppSourceType = 'internal' | 'android_intent';

export interface DesktopAppMeta {
  id: AppId;
  name: string;
  shortName: string;
  description: string;
  category: 'System' | 'Utilities' | 'Internet' | 'Media' | 'Productivity' | 'Development' | 'Runtime';
  defaultWidth: number;
  defaultHeight: number;
  minWidth: number;
  minHeight: number;
  pinnedOnTaskbar: boolean;
  showOnDesktop: boolean;
  showInStartMenu: boolean;
  sourceType: AppSourceType;
  androidPackage?: string;
  webUrl?: string;
  accentClass: string;
  modulePath: string;
}

export interface DesktopIconPosition {
  appId: AppId;
  col: number;
  row: number;
}

export type WallpaperId = 'dusk' | 'daylight' | 'alpine';
export type ThemeMode = 'dark' | 'light';
export type TaskbarAlignment = 'center' | 'left';
export type AccentColorId = 'electric-blue' | 'cyber-violet' | 'sky-cyan' | 'emerald-mint';
export type PerformanceProfile = 'power-saver' | 'balanced' | 'high-performance';
export type AnimationQuality = 'high' | 'standard' | 'minimal';
export type TaskbarIconSize = 'sm' | 'md' | 'lg';
export type DesktopIconSize = 'sm' | 'md' | 'lg';
export type DesktopIconShape = 'squircle' | 'rounded' | 'minimal';
export type AppLanguage = 'id' | 'en';
export type SettingsSectionId =
  | 'system'
  | 'devices'
  | 'personalization'
  | 'apps'
  | 'account'
  | 'time'
  | 'privacy'
  | 'updates'
  | 'runtime';

export interface DesktopSettings {
  theme: ThemeMode;
  wallpaper: WallpaperId;
  accentColor: AccentColorId;
  language: AppLanguage;
  systemSoundsEnabled: boolean;
  transparencyEffects: boolean;
  taskbarAlignment: TaskbarAlignment;
  autoHideTaskbar: boolean;
  taskbarOpacity: number;
  taskbarIconSize: TaskbarIconSize;
  showTaskbarClockSeconds: boolean;
  showTaskbarDate: boolean;
  clock24Hour: boolean;
  showRunningIndicators: boolean;
  animationsEnabled: boolean;
  animationQuality: AnimationQuality;
  performanceProfile: PerformanceProfile;
  batteryAwareMode: boolean;
  powerSaverUi: boolean;
  parallaxEnabled: boolean;
  showDesktopIcons: boolean;
  showDesktopIconLabels: boolean;
  desktopIconSize: DesktopIconSize;
  desktopIconShape: DesktopIconShape;
  desktopScale: number;
  systemBarsDisplayMode: SystemBarsDisplayMode;
  hiddenDesktopAppIds: AppId[];
  pinnedTaskbarAppIds: AppId[];
  showDynamicIsland: boolean;
  showClockWidget: boolean;
  showStatusWidget: boolean;
  brightnessPercent: number;
  volumePercent: number;
  dndEnabled: boolean;
  wifiEnabled: boolean;
  bluetoothEnabled: boolean;
  mobileDataEnabled: boolean;
  airplaneMode: boolean;
  defaultFileManager: AppId;
  defaultBrowser: AppId;
  runtimeIsolationEnabled: boolean;
  safOnlyPolicy: boolean;
  requireInstallConsent: boolean;
  httpsOnlyDownloads: boolean;
  iconPositions: DesktopIconPosition[];
}

export interface SourceFileEntry {
  path: string;
  module: string;
  language: 'kotlin' | 'java' | 'cpp' | 'cmake' | 'xml' | 'yaml' | 'markdown' | 'properties' | 'toml' | 'gradle' | 'bash' | 'json';
  description: string;
  content: string;
}

export interface FileTreeNode {
  name: string;
  path: string;
  isDirectory: boolean;
  children?: FileTreeNode[];
  file?: SourceFileEntry;
}

export type RuntimeStatusCode =
  | 'not_integrated'
  | 'validation_required'
  | 'contract_ready'
  | 'blocked_by_policy';

export interface RuntimeBackendDescriptor {
  id: string;
  name: string;
  layer: string;
  targetAbi: string;
  status: RuntimeStatusCode;
  statusLabel: string;
  exeExecutionSupported: false;
  licenseRequirement: string;
  officialSourcePolicy: string;
  summary: string;
  validationNotes: string[];
}

export interface GpuProbeResult {
  apiDetected: 'WebGL2' | 'WebGL1' | 'Unavailable';
  vendor: string;
  renderer: string;
  version: string;
  shadingLanguageVersion: string;
  maxTextureSize: number;
  maxViewportDims: string;
  isSoftwareRenderer: boolean;
  androidVulkanTarget: string;
  androidGlesFallback: string;
  extensionsCount: number;
  sampleExtensions: string[];
}

export interface ApkHeaderInspection {
  fileName: string;
  sizeBytes: number;
  isZipSignatureValid: boolean;
  magicHex: string;
  sha256: string;
  hasApkExtension: boolean;
  installSupportedInBrowser: false;
  notes: string[];
}

export interface BuildPhaseItem {
  phase: number;
  title: string;
  modules: string[];
  status: 'implemented' | 'contract_ready' | 'pending_native_ci';
  statusLabel: string;
  deliverable: string;
  sourceFilePath: string;
}
