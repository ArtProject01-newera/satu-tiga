import type { AppId } from '../data/types';

export type IconSourceKind =
  | 'android_package'
  | 'windows_fluent'
  | 'nexora_builtin'
  | 'nexora_internal_module';

export interface IconDescriptor {
  appId: AppId;
  sourceKind: IconSourceKind;
  label: string;
  cacheKey: string;
  androidPackage?: string;
  supportsAdaptiveIcon: boolean;
  resolutionPx: number;
}

/**
 * Official Android package mappings used by AndroidPackageIconProvider.kt
 * to resolve real applicationIcon / AdaptiveIconDrawable assets via PackageManager.
 */
export const ANDROID_KNOWN_PACKAGES = {
  chrome: 'com.android.chrome',
  gmail: 'com.google.android.gm',
  youtube: 'com.google.android.youtube',
  playstore: 'com.android.vending',
  outlook: 'com.microsoft.office.outlook',
  spotify: 'com.spotify.music',
  discord: 'com.discord',
  firefox: 'org.mozilla.firefox',
  edge: 'com.microsoft.emmx',
} as const;

export const ICON_REGISTRY: Record<AppId, IconDescriptor> = {
  // === Authentic Android / External App Brand Icons ===
  chrome: {
    appId: 'chrome',
    sourceKind: 'android_package',
    label: 'Google Chrome',
    cacheKey: 'pkg:com.android.chrome',
    androidPackage: ANDROID_KNOWN_PACKAGES.chrome,
    supportsAdaptiveIcon: true,
    resolutionPx: 192,
  },
  gmail: {
    appId: 'gmail',
    sourceKind: 'android_package',
    label: 'Gmail',
    cacheKey: 'pkg:com.google.android.gm',
    androidPackage: ANDROID_KNOWN_PACKAGES.gmail,
    supportsAdaptiveIcon: true,
    resolutionPx: 192,
  },
  youtube: {
    appId: 'youtube',
    sourceKind: 'android_package',
    label: 'YouTube',
    cacheKey: 'pkg:com.google.android.youtube',
    androidPackage: ANDROID_KNOWN_PACKAGES.youtube,
    supportsAdaptiveIcon: true,
    resolutionPx: 192,
  },
  playstore: {
    appId: 'playstore',
    sourceKind: 'android_package',
    label: 'Google Play Store',
    cacheKey: 'pkg:com.android.vending',
    androidPackage: ANDROID_KNOWN_PACKAGES.playstore,
    supportsAdaptiveIcon: true,
    resolutionPx: 192,
  },
  outlook: {
    appId: 'outlook',
    sourceKind: 'android_package',
    label: 'Microsoft Outlook',
    cacheKey: 'pkg:com.microsoft.office.outlook',
    androidPackage: ANDROID_KNOWN_PACKAGES.outlook,
    supportsAdaptiveIcon: true,
    resolutionPx: 192,
  },

  // === Windows Fluent System Icons ===
  thispc: {
    appId: 'thispc',
    sourceKind: 'windows_fluent',
    label: 'This PC',
    cacheKey: 'win:this_pc',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  files: {
    appId: 'files',
    sourceKind: 'windows_fluent',
    label: 'File Explorer',
    cacheKey: 'win:file_explorer',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  recycle: {
    appId: 'recycle',
    sourceKind: 'windows_fluent',
    label: 'Recycle Bin',
    cacheKey: 'win:recycle_bin',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  settings: {
    appId: 'settings',
    sourceKind: 'windows_fluent',
    label: 'Settings',
    cacheKey: 'win:settings',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  uninstaller: {
    appId: 'uninstaller',
    sourceKind: 'windows_fluent',
    label: 'Uninstaller',
    cacheKey: 'win:uninstaller',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  controlpanel: {
    appId: 'controlpanel',
    sourceKind: 'windows_fluent',
    label: 'Control Panel',
    cacheKey: 'win:control_panel',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  taskmanager: {
    appId: 'taskmanager',
    sourceKind: 'windows_fluent',
    label: 'Task Manager',
    cacheKey: 'win:task_manager',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  terminal: {
    appId: 'terminal',
    sourceKind: 'windows_fluent',
    label: 'Terminal',
    cacheKey: 'win:terminal',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  appstore: {
    appId: 'appstore',
    sourceKind: 'windows_fluent',
    label: 'App Store',
    cacheKey: 'win:app_store',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  browser: {
    appId: 'browser',
    sourceKind: 'windows_fluent',
    label: 'Browser',
    cacheKey: 'win:browser',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },

  // === NEXORA Internal Built-In Applications ===
  camera: {
    appId: 'camera',
    sourceKind: 'nexora_builtin',
    label: 'Camera',
    cacheKey: 'builtin:camera',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  clock: {
    appId: 'clock',
    sourceKind: 'nexora_builtin',
    label: 'Clock',
    cacheKey: 'builtin:clock',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  themes: {
    appId: 'themes',
    sourceKind: 'nexora_builtin',
    label: 'Themes',
    cacheKey: 'builtin:themes',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  gallery: {
    appId: 'gallery',
    sourceKind: 'nexora_builtin',
    label: 'Gallery',
    cacheKey: 'builtin:gallery',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  feedback: {
    appId: 'feedback',
    sourceKind: 'nexora_builtin',
    label: 'Services & Feedback',
    cacheKey: 'builtin:feedback',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  calendar: {
    appId: 'calendar',
    sourceKind: 'nexora_builtin',
    label: 'Calendar',
    cacheKey: 'builtin:calendar',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  recorder: {
    appId: 'recorder',
    sourceKind: 'nexora_builtin',
    label: 'Recorder',
    cacheKey: 'builtin:recorder',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  calculator: {
    appId: 'calculator',
    sourceKind: 'nexora_builtin',
    label: 'Calculator',
    cacheKey: 'builtin:calculator',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  notes: {
    appId: 'notes',
    sourceKind: 'nexora_builtin',
    label: 'Notes',
    cacheKey: 'builtin:notes',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  weather: {
    appId: 'weather',
    sourceKind: 'nexora_builtin',
    label: 'Weather',
    cacheKey: 'builtin:weather',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  scanner: {
    appId: 'scanner',
    sourceKind: 'nexora_builtin',
    label: 'Scanner',
    cacheKey: 'builtin:scanner',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  gaming: {
    appId: 'gaming',
    sourceKind: 'nexora_builtin',
    label: 'Gaming Mode',
    cacheKey: 'builtin:gaming',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  keymapper: {
    appId: 'keymapper',
    sourceKind: 'nexora_builtin',
    label: 'NEXORA KEYMAPPER',
    cacheKey: 'builtin:keymapper',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  pshub: {
    appId: 'pshub',
    sourceKind: 'nexora_builtin',
    label: 'PLAYSTATION HUB',
    cacheKey: 'builtin:pshub',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },

  // === Preserved Technical Modules ===
  runtime: {
    appId: 'runtime',
    sourceKind: 'nexora_internal_module',
    label: 'Runtime Manager',
    cacheKey: 'mod:runtime',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  apk: {
    appId: 'apk',
    sourceKind: 'nexora_internal_module',
    label: 'APK Manager',
    cacheKey: 'mod:apk',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  gpu: {
    appId: 'gpu',
    sourceKind: 'nexora_internal_module',
    label: 'GPU Inspector',
    cacheKey: 'mod:gpu',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  architecture: {
    appId: 'architecture',
    sourceKind: 'nexora_internal_module',
    label: 'Build & CI Roadmap',
    cacheKey: 'mod:architecture',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
  sysinfo: {
    appId: 'sysinfo',
    sourceKind: 'nexora_internal_module',
    label: 'System Information',
    cacheKey: 'mod:sysinfo',
    supportsAdaptiveIcon: false,
    resolutionPx: 192,
  },
};

const descriptorCache = new Map<string, IconDescriptor>();

export function resolveIconDescriptor(appId: AppId, versionTag = 'v1'): IconDescriptor {
  const base = ICON_REGISTRY[appId];
  const key = `${base.cacheKey}:${versionTag}`;
  const cached = descriptorCache.get(key);
  if (cached) return cached;
  const resolved: IconDescriptor = { ...base, cacheKey: key };
  descriptorCache.set(key, resolved);
  return resolved;
}

export function clearIconDescriptorCache(): void {
  descriptorCache.clear();
}

export function getAllRegisteredAppIds(): AppId[] {
  return Object.keys(ICON_REGISTRY) as AppId[];
}
