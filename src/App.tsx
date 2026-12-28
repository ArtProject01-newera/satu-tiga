/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AppContextMenu } from './components/AppContextMenu';
import { AppIcon } from './components/AppIcon';
import { BootLoadingScreen } from './components/BootLoadingScreen';
import { CalendarPopover } from './components/CalendarPopover';
import { ContextMenu } from './components/ContextMenu';
import { ControlCenter } from './components/ControlCenter';
import { DesktopWidgets } from './components/DesktopWidgets';
import { DesktopWindow } from './components/DesktopWindow';
import { DynamicIsland } from './components/DynamicIsland';
import {
  createInitialBootSteps,
  runNexoraBootSequence,
  type BootErrorState,
  type BootLogEntry,
  type BootStepState,
} from './utils/bootSequence';
import {
  applyWebFullscreenPreference,
  DEFAULT_SYSTEM_BARS_DISPLAY_MODE,
  normalizeSystemBarsDisplayMode,
  SYSTEM_BARS_MODE_STORAGE_KEY,
} from './utils/displayMode';
import {
  isRuntimeSnapshotReady,
  loadFirstLaunchMemory,
  saveFirstLaunchMemory,
  shouldShowFirstLaunchSetup,
  type FirstLaunchMemory,
} from './utils/firstLaunchSetup';
import type { NativeRuntimeSnapshot } from './utils/applicationLaunchManager';
import type { DesktopNotification } from './components/NotificationCenter';
import { StartMenu } from './components/StartMenu';
import { Taskbar } from './components/Taskbar';
import { WindowSwitcherOverlay } from './components/WindowSwitcherOverlay';

const LockscreenOverlay = lazy(() =>
  import('./components/LockscreenOverlay').then((m) => ({ default: m.LockscreenOverlay }))
);
const InitialSetupScreen = lazy(() =>
  import('./components/InitialSetupScreen').then((m) => ({ default: m.InitialSetupScreen }))
);
const OtaUpdateModal = lazy(() =>
  import('./components/OtaUpdateModal').then((m) => ({ default: m.OtaUpdateModal }))
);
const ApkManagerApp = lazy(() =>
  import('./components/apps/ApkManagerApp').then((m) => ({ default: m.ApkManagerApp }))
);
const ArchitectureApp = lazy(() =>
  import('./components/apps/ArchitectureApp').then((m) => ({ default: m.ArchitectureApp }))
);
const BrowserApp = lazy(() =>
  import('./components/apps/BrowserApp').then((m) => ({ default: m.BrowserApp }))
);
const GpuInspectorApp = lazy(() =>
  import('./components/apps/GpuInspectorApp').then((m) => ({ default: m.GpuInspectorApp }))
);
const GameBoosterApp = lazy(() =>
  import('./components/apps/GameBoosterApp').then((m) => ({ default: m.GameBoosterApp }))
);
const KeymapperApp = lazy(() =>
  import('./components/apps/KeymapperApp').then((m) => ({ default: m.KeymapperApp }))
);
const PlaystationHubApp = lazy(() =>
  import('./components/apps/PlaystationHubApp').then((m) => ({ default: m.PlaystationHubApp }))
);
const AndroidIntentLauncherApp = lazy(() =>
  import('./components/apps/InfoAndIntentApps').then((m) => ({ default: m.AndroidIntentLauncherApp }))
);
const FeedbackApp = lazy(() =>
  import('./components/apps/InfoAndIntentApps').then((m) => ({ default: m.FeedbackApp }))
);
const ThemesApp = lazy(() =>
  import('./components/apps/InfoAndIntentApps').then((m) => ({ default: m.ThemesApp }))
);
const WeatherApp = lazy(() =>
  import('./components/apps/InfoAndIntentApps').then((m) => ({ default: m.WeatherApp }))
);
const CameraApp = lazy(() =>
  import('./components/apps/MediaAndScanApps').then((m) => ({ default: m.CameraApp }))
);
const GalleryApp = lazy(() =>
  import('./components/apps/MediaAndScanApps').then((m) => ({ default: m.GalleryApp }))
);
const RecorderApp = lazy(() =>
  import('./components/apps/MediaAndScanApps').then((m) => ({ default: m.RecorderApp }))
);
const ScannerApp = lazy(() =>
  import('./components/apps/MediaAndScanApps').then((m) => ({ default: m.ScannerApp }))
);
const CalculatorApp = lazy(() =>
  import('./components/apps/ProductivityApps').then((m) => ({ default: m.CalculatorApp }))
);
const CalendarApp = lazy(() =>
  import('./components/apps/ProductivityApps').then((m) => ({ default: m.CalendarApp }))
);
const ClockApp = lazy(() =>
  import('./components/apps/ProductivityApps').then((m) => ({ default: m.ClockApp }))
);
const NotesApp = lazy(() =>
  import('./components/apps/ProductivityApps').then((m) => ({ default: m.NotesApp }))
);
const AppStoreApp = lazy(() =>
  import('./components/apps/PcExperienceApps').then((m) => ({ default: m.AppStoreApp }))
);
const ControlPanelApp = lazy(() =>
  import('./components/apps/PcExperienceApps').then((m) => ({ default: m.ControlPanelApp }))
);
const TaskManagerApp = lazy(() =>
  import('./components/apps/PcExperienceApps').then((m) => ({ default: m.TaskManagerApp }))
);
const TerminalApp = lazy(() =>
  import('./components/apps/PcExperienceApps').then((m) => ({ default: m.TerminalApp }))
);
const RuntimeManagerApp = lazy(() =>
  import('./components/apps/RuntimeManagerApp').then((m) => ({ default: m.RuntimeManagerApp }))
);
const SettingsApp = lazy(() =>
  import('./components/apps/SettingsApp').then((m) => ({ default: m.SettingsApp }))
);
const SystemInfoApp = lazy(() =>
  import('./components/apps/SystemInfoApp').then((m) => ({ default: m.SystemInfoApp }))
);
const RecycleBinApp = lazy(() =>
  import('./components/apps/SystemUtilitiesApps').then((m) => ({ default: m.RecycleBinApp }))
);
const ThisPcApp = lazy(() =>
  import('./components/apps/SystemUtilitiesApps').then((m) => ({ default: m.ThisPcApp }))
);
const UninstallerApp = lazy(() =>
  import('./components/apps/SystemUtilitiesApps').then((m) => ({ default: m.UninstallerApp }))
);
const WorkspaceFileManagerApp = lazy(() =>
  import('./components/apps/SystemUtilitiesApps').then((m) => ({ default: m.WorkspaceFileManagerApp }))
);
import {
  ACCENT_PRESETS,
  APP_MAP,
  BUILT_IN_START_APPS,
  DEFAULT_DESKTOP_APPS,
  DEFAULT_ICON_POSITIONS,
  DESKTOP_APPS,
  WALLPAPERS,
} from './data/desktopApps';
import type {
  AppId,
  DesktopSettings,
  PerformanceProfile,
  SettingsSectionId,
  SnapZone,
  TaskbarAlignment,
  ThemeMode,
  WallpaperId,
  WindowInstance,
  WindowRect,
} from './data/types';
import {
  INITIAL_FILES,
  INITIAL_NOTES,
  loadCalendarEvents,
  loadFeedback,
  loadFiles,
  loadGalleryPhotos,
  loadNotes,
  loadRecentAppIds,
  loadRecycleBin,
  saveCalendarEvents,
  saveFeedback,
  saveFiles,
  saveGalleryPhotos,
  saveNotes,
  saveRecentAppIds,
  saveRecycleBin,
  type CalendarEventItem,
  type FeedbackSubmission,
  type GalleryPhoto,
  type NoteItem,
  type RecycledEntry,
  type WorkspaceFile,
} from './utils/appStorage';
import {
  executeApplicationLaunch,
  isExternalAndroidApp,
} from './utils/applicationLaunchManager';
import { downloadAndroidProjectZip } from './utils/projectZip';
import {
  checkForOtaUpdate,
  getOtaAppInfo,
  hasNativeOtaBridge,
  loadOtaPrefs,
  saveOtaPrefs,
  type OtaChannel,
  type OtaEventPayload,
  type OtaPhase,
  type OtaPrefs,
  type OtaUpdateMetadata,
  type OtaVersionRelation,
} from './utils/otaUpdateEngine';
import {
  DEFAULT_DISPLAY_SCALE,
  closeWindow,
  cycleWindowFocus,
  focusWindow,
  getActiveWindowId,
  getIconPixelPosition,
  getLogicalViewport,
  getWindowLifecycleState,
  minimizeWindow,
  moveDesktopIcon,
  moveWindow,
  normalizeDisplayScale,
  openOrFocusWindow,
  reflowWindowsOnViewport,
  resizeWindowFromEdge,
  restoreWindow,
  sanitizePersistedWindows,
  snapIconToGrid,
  snapWindow,
  toggleMaximizeWindow,
  toggleTaskbarWindow,
  unmaximizeForDrag,
  type ResizeEdge,
  type ViewportSize,
} from './utils/windowManager';

const SETTINGS_STORAGE_KEY = 'nexora.desktop.settings.v2';
const DESKTOP_LAYOUT_VERSION_KEY = 'nexora.desktop.layoutVersion.v1';
const CURRENT_DESKTOP_LAYOUT_VERSION = 'pc-10-v1';
const DISPLAY_SCALE_STORAGE_KEY = 'nexora.desktop.displayScale.v1';
const WINDOWS_STORAGE_KEY = 'nexora.desktop.windows.v2';
const VALID_APP_IDS = new Set<string>(DESKTOP_APPS.map((a) => a.id));
const INTERNAL_WINDOW_APP_IDS = new Set<string>(
  DESKTOP_APPS.filter((a) => !isExternalAndroidApp(a.id)).map((a) => a.id)
);
const BUILT_IN_START_IDS = new Set<string>(BUILT_IN_START_APPS.map((a) => a.id));
const DEFAULT_PINNED_TASKBAR_IDS: AppId[] = ['files', 'browser', 'settings'];

const DEFAULT_SETTINGS: DesktopSettings = {
  theme: 'dark',
  wallpaper: 'alpine',
  accentColor: 'electric-blue',
  language: 'id',
  systemSoundsEnabled: true,
  transparencyEffects: true,
  taskbarAlignment: 'center',
  autoHideTaskbar: false,
  taskbarOpacity: 92,
  taskbarIconSize: 'md',
  showTaskbarClockSeconds: false,
  showTaskbarDate: true,
  clock24Hour: true,
  showRunningIndicators: true,
  animationsEnabled: true,
  animationQuality: 'standard',
  performanceProfile: 'balanced',
  batteryAwareMode: true,
  powerSaverUi: false,
  parallaxEnabled: true,
  showDesktopIcons: true,
  showDesktopIconLabels: true,
  desktopIconSize: 'md',
  desktopIconShape: 'squircle',
  desktopScale: DEFAULT_DISPLAY_SCALE,
  systemBarsDisplayMode: DEFAULT_SYSTEM_BARS_DISPLAY_MODE,
  hiddenDesktopAppIds: [],
  pinnedTaskbarAppIds: DEFAULT_PINNED_TASKBAR_IDS,
  showDynamicIsland: true,
  showClockWidget: true,
  showStatusWidget: true,
  brightnessPercent: 100,
  volumePercent: 60,
  dndEnabled: false,
  wifiEnabled: true,
  bluetoothEnabled: true,
  mobileDataEnabled: true,
  airplaneMode: false,
  defaultFileManager: 'files',
  defaultBrowser: 'browser',
  runtimeIsolationEnabled: true,
  safOnlyPolicy: true,
  requireInstallConsent: true,
  httpsOnlyDownloads: true,
  iconPositions: DEFAULT_ICON_POSITIONS,
};

function loadInitialSettings(): DesktopSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(DESKTOP_LAYOUT_VERSION_KEY, CURRENT_DESKTOP_LAYOUT_VERSION);
      return DEFAULT_SETTINGS;
    }
    const parsed = JSON.parse(raw) as Partial<DesktopSettings>;
    const layoutVersion = localStorage.getItem(DESKTOP_LAYOUT_VERSION_KEY);
    const shouldMigrateLayout = layoutVersion !== CURRENT_DESKTOP_LAYOUT_VERSION;
    if (shouldMigrateLayout) {
      localStorage.setItem(DESKTOP_LAYOUT_VERSION_KEY, CURRENT_DESKTOP_LAYOUT_VERSION);
    }

    const rawPositions =
      !shouldMigrateLayout && Array.isArray(parsed.iconPositions)
        ? parsed.iconPositions.filter((p) => VALID_APP_IDS.has(p.appId))
        : [];
    const mergedPositions =
      rawPositions.length > 0
        ? [
            ...rawPositions,
            ...DEFAULT_ICON_POSITIONS.filter(
              (def) => !rawPositions.some((p) => p.appId === def.appId)
            ),
          ]
        : DEFAULT_ICON_POSITIONS;

    const validHidden =
      !shouldMigrateLayout && Array.isArray(parsed.hiddenDesktopAppIds)
        ? parsed.hiddenDesktopAppIds.filter((id): id is AppId => VALID_APP_IDS.has(id))
        : [];
    const validPinnedRaw = Array.isArray(parsed.pinnedTaskbarAppIds)
      ? parsed.pinnedTaskbarAppIds.filter((id): id is AppId => VALID_APP_IDS.has(id))
      : DEFAULT_PINNED_TASKBAR_IDS;
    const validPinned = shouldMigrateLayout
      ? validPinnedRaw.map((id) => (id === 'chrome' ? 'browser' : id))
      : validPinnedRaw;

    return {
      ...DEFAULT_SETTINGS,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      wallpaper:
        parsed.wallpaper === 'daylight' ||
        parsed.wallpaper === 'alpine' ||
        parsed.wallpaper === 'dusk'
          ? parsed.wallpaper
          : 'alpine',
      accentColor:
        parsed.accentColor === 'electric-blue' ||
        parsed.accentColor === 'cyber-violet' ||
        parsed.accentColor === 'sky-cyan' ||
        parsed.accentColor === 'emerald-mint'
          ? parsed.accentColor
          : 'electric-blue',
      language: parsed.language === 'en' ? 'en' : 'id',
      systemSoundsEnabled: parsed.systemSoundsEnabled !== false,
      transparencyEffects: parsed.transparencyEffects !== false,
      taskbarAlignment: parsed.taskbarAlignment === 'left' ? 'left' : 'center',
      autoHideTaskbar: Boolean(parsed.autoHideTaskbar),
      taskbarOpacity:
        typeof parsed.taskbarOpacity === 'number'
          ? Math.min(100, Math.max(45, parsed.taskbarOpacity))
          : 92,
      taskbarIconSize:
        parsed.taskbarIconSize === 'sm' || parsed.taskbarIconSize === 'lg'
          ? parsed.taskbarIconSize
          : 'md',
      showTaskbarClockSeconds: Boolean(parsed.showTaskbarClockSeconds),
      showTaskbarDate: parsed.showTaskbarDate !== false,
      clock24Hour: parsed.clock24Hour !== false,
      showRunningIndicators: parsed.showRunningIndicators !== false,
      animationsEnabled: parsed.animationsEnabled !== false,
      animationQuality:
        parsed.animationQuality === 'minimal' || parsed.animationQuality === 'high'
          ? parsed.animationQuality
          : 'standard',
      performanceProfile:
        parsed.performanceProfile === 'power-saver' ||
        parsed.performanceProfile === 'high-performance'
          ? parsed.performanceProfile
          : 'balanced',
      batteryAwareMode: parsed.batteryAwareMode !== false,
      powerSaverUi: Boolean(parsed.powerSaverUi),
      parallaxEnabled: parsed.parallaxEnabled !== false,
      showDesktopIcons: parsed.showDesktopIcons !== false,
      showDesktopIconLabels: parsed.showDesktopIconLabels !== false,
      desktopIconSize:
        parsed.desktopIconSize === 'sm' || parsed.desktopIconSize === 'lg'
          ? parsed.desktopIconSize
          : 'md',
      desktopIconShape:
        parsed.desktopIconShape === 'rounded' || parsed.desktopIconShape === 'minimal'
          ? parsed.desktopIconShape
          : 'squircle',
      desktopScale: (() => {
        const bridgeScale =
          typeof window !== 'undefined' ? window.NexoraAndroidBridge?.getDisplayScale?.() : undefined;
        if (typeof bridgeScale === 'number' && Number.isFinite(bridgeScale)) {
          return normalizeDisplayScale(bridgeScale);
        }
        try {
          const savedRaw = localStorage.getItem(DISPLAY_SCALE_STORAGE_KEY);
          if (savedRaw !== null) {
            const num = Number(savedRaw);
            if (Number.isFinite(num)) return normalizeDisplayScale(num);
          }
        } catch {
          // ignore storage error
        }
        return normalizeDisplayScale(parsed.desktopScale);
      })(),
      systemBarsDisplayMode: (() => {
        const bridgeMode =
          typeof window !== 'undefined' ? window.NexoraAndroidBridge?.getSystemBarsMode?.() : undefined;
        if (bridgeMode) {
          return normalizeSystemBarsDisplayMode(bridgeMode);
        }
        try {
          const savedRaw = localStorage.getItem(SYSTEM_BARS_MODE_STORAGE_KEY);
          if (savedRaw !== null) {
            return normalizeSystemBarsDisplayMode(savedRaw);
          }
        } catch {
          // ignore storage error
        }
        return normalizeSystemBarsDisplayMode(parsed.systemBarsDisplayMode);
      })(),
      hiddenDesktopAppIds: validHidden,
      pinnedTaskbarAppIds: validPinned.length > 0 ? validPinned : DEFAULT_PINNED_TASKBAR_IDS,
      showDynamicIsland: parsed.showDynamicIsland !== false,
      showClockWidget: parsed.showClockWidget !== false,
      showStatusWidget: parsed.showStatusWidget !== false,
      brightnessPercent:
        typeof parsed.brightnessPercent === 'number'
          ? Math.min(100, Math.max(40, parsed.brightnessPercent))
          : 100,
      volumePercent:
        typeof parsed.volumePercent === 'number'
          ? Math.min(100, Math.max(0, parsed.volumePercent))
          : 60,
      dndEnabled: Boolean(parsed.dndEnabled),
      wifiEnabled: parsed.wifiEnabled !== false,
      bluetoothEnabled: parsed.bluetoothEnabled !== false,
      mobileDataEnabled: parsed.mobileDataEnabled !== false,
      airplaneMode: Boolean(parsed.airplaneMode),
      defaultFileManager:
        parsed.defaultFileManager && VALID_APP_IDS.has(parsed.defaultFileManager)
          ? parsed.defaultFileManager
          : 'files',
      defaultBrowser:
        !shouldMigrateLayout && parsed.defaultBrowser && VALID_APP_IDS.has(parsed.defaultBrowser)
          ? parsed.defaultBrowser
          : 'browser',
      runtimeIsolationEnabled: parsed.runtimeIsolationEnabled !== false,
      safOnlyPolicy: parsed.safOnlyPolicy !== false,
      requireInstallConsent: parsed.requireInstallConsent !== false,
      httpsOnlyDownloads: parsed.httpsOnlyDownloads !== false,
      iconPositions: mergedPositions,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener: (type: string, listener: () => void) => void;
  removeEventListener: (type: string, listener: () => void) => void;
}

export default function App() {
  const [settings, setSettings] = useState<DesktopSettings>(loadInitialSettings);
  const displayScale = normalizeDisplayScale(settings.desktopScale);
  const [physicalViewport, setPhysicalViewport] = useState<ViewportSize>(() => ({
    width: typeof window !== 'undefined' ? window.innerWidth : 1440,
    height: typeof window !== 'undefined' ? window.innerHeight : 900,
  }));
  const viewport = useMemo(
    () => getLogicalViewport(physicalViewport, displayScale),
    [physicalViewport, displayScale]
  );
  const [windows, setWindows] = useState<WindowInstance[]>(() => {
    const initialPhysical = {
      width: typeof window !== 'undefined' ? window.innerWidth : 1440,
      height: typeof window !== 'undefined' ? window.innerHeight : 900,
    };
    const initialSettings = loadInitialSettings();
    const vp = getLogicalViewport(initialPhysical, initialSettings.desktopScale);
    try {
      const raw = localStorage.getItem(WINDOWS_STORAGE_KEY);
      if (raw !== null) {
        const parsed: unknown = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return sanitizePersistedWindows(parsed, vp, INTERNAL_WINDOW_APP_IDS, (appId) => {
            const meta = APP_MAP[appId];
            return {
              title: meta.name,
              minWidth: meta.minWidth,
              minHeight: meta.minHeight,
            };
          }).filter((w) => w.appId !== 'runtime');
        }
      }
    } catch {
      // Fall back to default window
    }
    return [];
  });
  const [firstLaunchMemory, setFirstLaunchMemory] = useState<FirstLaunchMemory>(() =>
    loadFirstLaunchMemory()
  );
  const [forceShowInitialSetup, setForceShowInitialSetup] = useState(false);
  const [nativeRuntimeSnapshot, setNativeRuntimeSnapshot] = useState<NativeRuntimeSnapshot | null>(
    () => {
      if (typeof window === 'undefined' || !window.NexoraAndroidBridge?.getRuntimeSnapshotJson) {
        return null;
      }
      try {
        const parsed = JSON.parse(window.NexoraAndroidBridge.getRuntimeSnapshotJson()) as NativeRuntimeSnapshot;
        return parsed && typeof parsed.state === 'string' ? parsed : null;
      } catch {
        return null;
      }
    }
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromSnapshot = (snap: NativeRuntimeSnapshot) => {
      setNativeRuntimeSnapshot(snap);
      if (isRuntimeSnapshotReady(snap)) {
        setFirstLaunchMemory((prev) => {
          const next: FirstLaunchMemory = {
            ...prev,
            status: 'INSTALLED',
            setupCompleted: true,
            installedVersion: snap.installedVersion ?? prev.installedVersion,
            installerVersion: snap.installerVersion ?? prev.installerVersion,
            verifiedComponentIds: snap.verifiedComponentIds,
            runtimeConfig: {
              graphicsBackend: snap.selectedGraphics,
              lowMemoryMode: snap.lowMemoryMode,
            },
            componentStates: snap.componentStates ?? prev.componentStates,
            activeStageIndex: 8,
            lastCheckedIso: new Date().toISOString(),
            lastError: null,
          };
          saveFirstLaunchMemory(next);
          return next;
        });
      }
    };
    const handleRuntimeState = (event: Event) => {
      const detail = (event as CustomEvent<NativeRuntimeSnapshot>).detail;
      if (detail && typeof detail.state === 'string') {
        syncFromSnapshot(detail);
      }
    };
    window.addEventListener('nexora:runtime-state', handleRuntimeState);
    if (window.NexoraAndroidBridge?.getRuntimeSnapshotJson) {
      try {
        const parsed = JSON.parse(window.NexoraAndroidBridge.getRuntimeSnapshotJson()) as NativeRuntimeSnapshot;
        if (parsed && typeof parsed.state === 'string') {
          syncFromSnapshot(parsed);
        }
      } catch {
        // ignore malformed JSON
      }
    }
    return () => {
      window.removeEventListener('nexora:runtime-state', handleRuntimeState);
    };
  }, []);

  const [startMenuOpen, setStartMenuOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [controlCenterOpen, setControlCenterOpen] = useState(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [otaAppInfo] = useState(() => getOtaAppInfo());
  const [otaPrefs, setOtaPrefs] = useState<OtaPrefs>(() => loadOtaPrefs());
  const [otaModalOpen, setOtaModalOpen] = useState(false);
  const [otaPhase, setOtaPhase] = useState<OtaPhase>('idle');
  const [otaVersionRelation, setOtaVersionRelation] = useState<OtaVersionRelation | undefined>(undefined);
  const [otaUpdate, setOtaUpdate] = useState<OtaUpdateMetadata | null>(null);
  const [otaProgress, setOtaProgress] = useState({
    downloadedBytes: 0,
    totalBytes: 0,
    percent: 0,
    speedBytesPerSec: 0,
  });
  const [otaStatusMsg, setOtaStatusMsg] = useState<string>('');
  const [otaRecoveryHint, setOtaRecoveryHint] = useState<string | undefined>(undefined);
  const [otaErrorCode, setOtaErrorCode] = useState<string | undefined>(undefined);
  const otaManualCheckRef = useRef(false);
  const otaStartupCheckedRef = useRef(false);
  const [isLocked, setIsLocked] = useState(false);
  const [bootPhase, setBootPhase] = useState<'booting' | 'error' | 'exiting' | 'done'>('booting');
  const [bootProgress, setBootProgress] = useState(0);
  const [bootActiveLabel, setBootActiveLabel] = useState('Initializing NEXORA...');
  const [bootSteps, setBootSteps] = useState<BootStepState[]>(() => createInitialBootSteps());
  const [bootLogs, setBootLogs] = useState<BootLogEntry[]>([]);
  const [bootError, setBootError] = useState<BootErrorState | null>(null);
  const [bootRunNonce, setBootRunNonce] = useState(0);
  const bootExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeSnapshotRef = useRef<NativeRuntimeSnapshot | null>(nativeRuntimeSnapshot);
  useEffect(() => {
    nativeSnapshotRef.current = nativeRuntimeSnapshot;
  }, [nativeRuntimeSnapshot]);
  const [snapPreviewZone, setSnapPreviewZone] = useState<SnapZone | null>(null);
  const [hostVisible, setHostVisible] = useState(
    () => (typeof document !== 'undefined' ? !document.hidden : true)
  );
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);
  const [appContextMenu, setAppContextMenu] = useState<{
    appId: AppId;
    x: number;
    y: number;
  } | null>(null);
  const [infoModalAppId, setInfoModalAppId] = useState<AppId | null>(null);
  const [launchToast, setLaunchToast] = useState<{
    message: string;
    isError?: boolean;
  } | null>(null);
  const [selectedIconId, setSelectedIconId] = useState<AppId | null>(null);
  const [pendingApkFile, setPendingApkFile] = useState<File | null>(null);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [screenRecordNotice, setScreenRecordNotice] = useState<string | null>(null);
  const [wallpaperFailed, setWallpaperFailed] = useState(false);
  const wallpaperImgRef = useRef<HTMLImageElement | null>(null);
  const parallaxRafRef = useRef<number | null>(null);
  const resetParallax = useCallback(() => {
    if (parallaxRafRef.current !== null) {
      cancelAnimationFrame(parallaxRafRef.current);
      parallaxRafRef.current = null;
    }
    if (wallpaperImgRef.current) {
      wallpaperImgRef.current.style.transform = '';
    }
  }, []);
  const [battery, setBattery] = useState<{ percent: number | null; charging: boolean }>({
    percent: null,
    charging: false,
  });
  const [dragPreview, setDragPreview] = useState<{
    appId: AppId;
    dx: number;
    dy: number;
  } | null>(null);
  const [workspaceFiles, setWorkspaceFiles] = useState<WorkspaceFile[]>(loadFiles);
  const [notes, setNotes] = useState<NoteItem[]>(loadNotes);
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>(loadCalendarEvents);
  const [galleryPhotos, setGalleryPhotos] = useState<GalleryPhoto[]>(loadGalleryPhotos);
  const [recycleItems, setRecycleItems] = useState<RecycledEntry[]>(loadRecycleBin);
  const [feedbackItems, setFeedbackItems] = useState<FeedbackSubmission[]>(loadFeedback);
  const [recentAppIds, setRecentAppIds] = useState<string[]>(loadRecentAppIds);
  const [notifications, setNotifications] = useState<DesktopNotification[]>(() => [
    {
      id: 'builtin-apps',
      title: 'NEXORA Desktop Siap',
      message:
        '10 aplikasi PC bawaan aktif di desktop (This PC, File Explorer, Settings, Control Panel, Recycle Bin, Task Manager, Terminal, App Store, Browser, Uninstaller).',
      timestamp: 'Sesi ini',
      read: false,
    },
    {
      id: 'android-intent',
      title: 'Aplikasi Eksternal Android',
      message:
        'Chrome, Play Store, Gmail, YouTube, dan Outlook menggunakan Android Intent (PackageManager) pada APK Android 10+ dan tautan web resmi di preview.',
      timestamp: 'Info',
      read: false,
    },
  ]);

  useEffect(() => {
    saveFiles(workspaceFiles);
  }, [workspaceFiles]);
  useEffect(() => {
    saveNotes(notes);
  }, [notes]);
  useEffect(() => {
    saveCalendarEvents(calendarEvents);
  }, [calendarEvents]);
  useEffect(() => {
    saveGalleryPhotos(galleryPhotos);
  }, [galleryPhotos]);
  useEffect(() => {
    saveRecycleBin(recycleItems);
  }, [recycleItems]);
  useEffect(() => {
    saveFeedback(feedbackItems);
  }, [feedbackItems]);
  useEffect(() => {
    saveRecentAppIds(recentAppIds);
  }, [recentAppIds]);

  const iconDragRef = useRef<{
    appId: AppId;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const iconJustDraggedRef = useRef(false);
  const launchToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const windowsRef = useRef<WindowInstance[]>(windows);
  useEffect(() => {
    windowsRef.current = windows;
    try {
      localStorage.setItem(WINDOWS_STORAGE_KEY, JSON.stringify(windows));
    } catch {
      // storage quota ignored
    }
  }, [windows]);

  // Real browser battery reading (stays null if unsupported)
  useEffect(() => {
    const nav = navigator as Navigator & {
      getBattery?: () => Promise<BatteryManagerLike>;
    };
    if (typeof nav.getBattery !== 'function') return;
    let active = true;
    let mgr: BatteryManagerLike | null = null;
    const sync = () => {
      if (!active || !mgr) return;
      setBattery({
        percent: Math.round(mgr.level * 100),
        charging: Boolean(mgr.charging),
      });
    };
    nav
      .getBattery()
      .then((b) => {
        if (!active) return;
        mgr = b;
        sync();
        b.addEventListener('levelchange', sync);
        b.addEventListener('chargingchange', sync);
      })
      .catch(() => {
        // Ignore unsupported battery API errors
      });
    return () => {
      active = false;
      if (mgr) {
        mgr.removeEventListener('levelchange', sync);
        mgr.removeEventListener('chargingchange', sync);
      }
    };
  }, []);

  useEffect(() => {
    const onVisibilityChange = () => {
      setHostVisible(!document.hidden);
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => document.removeEventListener('visibilitychange', onVisibilityChange);
  }, []);

  const controlCenterOpenRef = useRef(false);
  useEffect(() => {
    controlCenterOpenRef.current = controlCenterOpen;
  }, [controlCenterOpen]);

  const pushNotification = useCallback((title: string, message: string) => {
    const timestamp = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    const entry: DesktopNotification = {
      id: `ntf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title,
      message,
      timestamp,
      read: controlCenterOpenRef.current,
    };
    setNotifications((prev) => [entry, ...prev].slice(0, 20));
  }, []);

  const updateSettings = useCallback((patch: Partial<DesktopSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const closeAllPopovers = useCallback(() => {
    setStartMenuOpen(false);
    setCalendarOpen(false);
    setControlCenterOpen(false);
    setSwitcherOpen(false);
    setContextMenu(null);
    setAppContextMenu(null);
  }, []);

  const runOtaCheck = useCallback(
    async (channelOverride?: OtaChannel, manual = false) => {
      const targetChannel = channelOverride ?? otaPrefs.channel;
      otaManualCheckRef.current = manual;
      setOtaPhase('checking');
      setOtaErrorCode(undefined);
      setOtaRecoveryHint(undefined);
      setOtaStatusMsg(
        settings.language === 'id'
          ? 'Memeriksa Debug Build terbaru dari GitHub Actions Artifacts...'
          : 'Checking GitHub Actions Artifacts for Debug Builds...'
      );
      if (hasNativeOtaBridge()) {
        const started = window.NexoraAndroidBridge?.otaCheckForUpdates?.(targetChannel);
        if (started) return;
      }
      const result = await checkForOtaUpdate({
        channel: targetChannel,
        currentApp: otaAppInfo,
      });
      const updatedPrefs = saveOtaPrefs({ lastCheckedAt: result.lastCheckedAt });
      setOtaPrefs(updatedPrefs);
      setOtaPhase(result.phase);
      setOtaVersionRelation(result.versionRelation);
      setOtaStatusMsg(result.message);
      setOtaErrorCode(result.errorCode);
      if (result.update) {
        setOtaUpdate(result.update);
      } else if (result.phase === 'error') {
        setOtaUpdate(null);
      }
      if (result.phase === 'update_available' && result.update) {
        const shouldPopup =
          manual ||
          result.update.mandatory ||
          result.update.versionCode !== updatedPrefs.dismissedVersionCode;
        if (shouldPopup) setOtaModalOpen(true);
        pushNotification(
          'NEXORA Update Available',
          `${result.update.versionName} tersedia untuk diunduh.`
        );
      } else if (manual) {
        setOtaModalOpen(true);
      }
    },
    [otaAppInfo, otaPrefs.channel, pushNotification, settings.language]
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleOtaEvent = (evt: Event) => {
      const detail = (evt as CustomEvent<OtaEventPayload>).detail;
      if (!detail || !detail.phase) return;
      setOtaPhase(detail.phase);
      if (detail.message) setOtaStatusMsg(detail.message);
      setOtaRecoveryHint(detail.recoveryHint);
      setOtaErrorCode(detail.errorCode);
      if (detail.lastCheckedAt) {
        setOtaPrefs((prev) => ({ ...prev, lastCheckedAt: detail.lastCheckedAt || prev.lastCheckedAt }));
      }
      if (detail.versionRelation) {
        setOtaVersionRelation(detail.versionRelation);
      }
      if (detail.update) {
        setOtaUpdate(detail.update);
      } else if (detail.type === 'check' && detail.phase === 'error') {
        setOtaUpdate(null);
        setOtaVersionRelation(undefined);
      }
      if (
        typeof detail.downloadedBytes === 'number' ||
        typeof detail.percent === 'number' ||
        typeof detail.totalBytes === 'number'
      ) {
        setOtaProgress((prev) => ({
          downloadedBytes: detail.downloadedBytes ?? prev.downloadedBytes,
          totalBytes: detail.totalBytes ?? prev.totalBytes,
          percent: detail.percent ?? prev.percent,
          speedBytesPerSec: detail.speedBytesPerSec ?? prev.speedBytesPerSec,
        }));
      }
      if (detail.phase === 'update_available' && detail.update) {
        const manual = otaManualCheckRef.current;
        const prefsNow = loadOtaPrefs();
        if (
          manual ||
          detail.update.mandatory ||
          detail.update.versionCode !== prefsNow.dismissedVersionCode
        ) {
          setOtaModalOpen(true);
        }
        pushNotification(
          'NEXORA Update Available',
          `${detail.update.versionName} tersedia untuk diunduh.`
        );
      } else if ((detail.phase === 'up_to_date' || detail.phase === 'error') && otaManualCheckRef.current) {
        setOtaModalOpen(true);
      } else if (detail.phase === 'installed') {
        pushNotification('NEXORA Diperbarui', detail.message || 'Pembaruan berhasil dipasang.');
      }
    };
    window.addEventListener('nexora:ota-event', handleOtaEvent);
    return () => window.removeEventListener('nexora:ota-event', handleOtaEvent);
  }, [pushNotification]);

  useEffect(() => {
    let cancelled = false;
    if (bootExitTimerRef.current) {
      clearTimeout(bootExitTimerRef.current);
      bootExitTimerRef.current = null;
    }
    setBootPhase('booting');
    setBootProgress(0);
    setBootActiveLabel('Initializing NEXORA...');
    setBootSteps(createInitialBootSteps());
    setBootLogs([]);
    setBootError(null);

    const isNativeAndroid =
      typeof window !== 'undefined' &&
      typeof window.NexoraAndroidBridge?.installBuiltInRuntime === 'function';

    void runNexoraBootSequence(
      {
        isCancelled: () => cancelled,
        isNativeAndroid,
        loadUserConfig: async () => {
          const memory = loadFirstLaunchMemory();
          const loadedSettings = loadInitialSettings();
          if (!cancelled) {
            setFirstLaunchMemory(memory);
            setSettings(loadedSettings);
          }
          return memory;
        },
        getNativeSnapshot: () => {
          if (typeof window !== 'undefined' && window.NexoraAndroidBridge?.getRuntimeSnapshotJson) {
            try {
              const parsed = JSON.parse(
                window.NexoraAndroidBridge.getRuntimeSnapshotJson()
              ) as NativeRuntimeSnapshot;
              if (parsed && typeof parsed.state === 'string') {
                return parsed;
              }
            } catch {
              // Fall back to latest synced snapshot
            }
          }
          return nativeSnapshotRef.current;
        },
        initSystemComponents: async () => {
          const appCount = Object.keys(APP_MAP).length;
          if (appCount === 0 || WALLPAPERS.length === 0) {
            throw new Error('Core desktop catalog failed to initialize.');
          }
          return appCount;
        },
        prepareDesktopEnvironment: async () => {
          const loadedSettings = loadInitialSettings();
          const vp = getLogicalViewport(
            {
              width: typeof window !== 'undefined' ? window.innerWidth : 1440,
              height: typeof window !== 'undefined' ? window.innerHeight : 900,
            },
            loadedSettings.desktopScale
          );
          const wp =
            WALLPAPERS.find((w) => w.id === loadedSettings.wallpaper) ?? WALLPAPERS[0];
          return `Viewport ${Math.round(vp.width)}×${Math.round(vp.height)} · Wallpaper: ${wp.name}.`;
        },
        preloadUiEngine: async () => {
          await import('./components/LockscreenOverlay');
        },
      },
      {
        onStepUpdate: (steps, pct, activeLabel) => {
          if (cancelled) return;
          setBootSteps(steps);
          setBootProgress(pct);
          setBootActiveLabel(activeLabel);
        },
        onLog: (entry) => {
          if (cancelled) return;
          setBootLogs((prev) => [...prev, entry].slice(-80));
        },
        onError: (err, steps, pct) => {
          if (cancelled) return;
          setBootSteps(steps);
          setBootProgress(pct);
          setBootError(err);
          setBootPhase('error');
        },
        onComplete: (steps) => {
          if (cancelled) return;
          setBootSteps(steps);
          setBootProgress(100);
          setBootActiveLabel('Starting Windows Environment...');
          setIsLocked(true);
          setBootPhase('exiting');
          bootExitTimerRef.current = setTimeout(() => {
            if (!cancelled) {
              setBootPhase('done');
            }
          }, 550);
        },
      }
    );

    return () => {
      cancelled = true;
      if (bootExitTimerRef.current) {
        clearTimeout(bootExitTimerRef.current);
        bootExitTimerRef.current = null;
      }
    };
  }, [bootRunNonce]);

  useEffect(() => {
    if (bootPhase !== 'done') return;
    if (otaStartupCheckedRef.current) return;
    otaStartupCheckedRef.current = true;
    if (!otaPrefs.autoCheckUpdates) return;
    const timer = setTimeout(() => {
      void runOtaCheck(otaPrefs.channel, false);
    }, 1800);
    return () => clearTimeout(timer);
  }, [bootPhase, otaPrefs.autoCheckUpdates, otaPrefs.channel, runOtaCheck]);

  const handleOtaToggleAutoCheck = useCallback((enabled: boolean) => {
    setOtaPrefs(saveOtaPrefs({ autoCheckUpdates: enabled }));
  }, []);

  const handleOtaChangeChannel = useCallback((channel: OtaChannel) => {
    setOtaPrefs(saveOtaPrefs({ channel }));
    setOtaPhase('idle');
    setOtaVersionRelation(undefined);
    setOtaUpdate(null);
    setOtaErrorCode(undefined);
    setOtaRecoveryHint(undefined);
    setOtaStatusMsg('');
  }, []);

  const handleOtaStartDownload = useCallback(() => {
    if (!otaUpdate) return;
    setOtaErrorCode(undefined);
    setOtaRecoveryHint(undefined);
    if (hasNativeOtaBridge() && window.NexoraAndroidBridge?.otaStartDownload) {
      setOtaPhase('downloading');
      setOtaStatusMsg(
        settings.language === 'id'
          ? 'Memulai unduhan APK di latar belakang...'
          : 'Starting background APK download...'
      );
      window.NexoraAndroidBridge.otaStartDownload(JSON.stringify(otaUpdate));
      return;
    }
    if (!hasNativeOtaBridge() && otaUpdate.downloadUrl && /^\/api\/ota\/download\/\d+$/.test(otaUpdate.downloadUrl)) {
      const a = document.createElement('a');
      a.href = otaUpdate.downloadUrl;
      a.download = otaUpdate.fileName || 'NEXORA-debug.apk';
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      setOtaStatusMsg(
        settings.language === 'id'
          ? 'Unduhan APK debug diminta melalui backend proxy aman. Verifikasi SHA-256, applicationId, signing certificate, dan instalasi PackageInstaller dijalankan penuh di APK Android.'
          : 'Debug APK download requested via the secure backend proxy. SHA-256, applicationId, signing cert verification, and PackageInstaller execute natively on Android.'
      );
      return;
    }
    setOtaPhase('error');
    setOtaErrorCode('DOWNLOAD_FAILED');
    setOtaStatusMsg(
      settings.language === 'id'
        ? 'Unduhan & instalasi Debug APK otomatis membutuhkan APK Android NEXORA yang terhubung ke backend proxy aman (tanpa token di APK).'
        : 'Automatic Debug APK download & PackageInstaller run natively inside the NEXORA Android app connected to the secure backend proxy.'
    );
    if (otaUpdate.runUrl) {
      setOtaRecoveryHint(`GitHub Actions Run: ${otaUpdate.runUrl}`);
    }
  }, [otaUpdate, settings.language]);

  const handleOtaPause = useCallback(() => {
    window.NexoraAndroidBridge?.otaPauseDownload?.();
  }, []);

  const handleOtaResume = useCallback(() => {
    window.NexoraAndroidBridge?.otaResumeDownload?.();
  }, []);

  const handleOtaCancel = useCallback(() => {
    window.NexoraAndroidBridge?.otaCancelDownload?.();
    setOtaProgress({ downloadedBytes: 0, totalBytes: 0, percent: 0, speedBytesPerSec: 0 });
  }, []);

  const handleOtaLater = useCallback(() => {
    if (otaUpdate && !otaUpdate.mandatory) {
      setOtaPrefs(
        saveOtaPrefs({
          dismissedVersionCode: otaUpdate.versionCode,
          dismissedBuildNumber: otaUpdate.buildNumber,
        })
      );
    }
    setOtaModalOpen(false);
  }, [otaUpdate]);

  const handleOtaOpenUnknownApps = useCallback(() => {
    window.NexoraAndroidBridge?.otaOpenInstallUnknownAppsSettings?.();
  }, []);

  // Sync Tailwind dark class, power-saver, transparency & accent CSS vars on <html>
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.classList.toggle('nexora-power-saver', settings.powerSaverUi);
    root.classList.toggle('nexora-no-transparency', !settings.transparencyEffects);
    const accent =
      ACCENT_PRESETS.find((p) => p.id === settings.accentColor) ?? ACCENT_PRESETS[0];
    root.style.setProperty('--nexora-accent', accent.primary);
    root.style.setProperty('--nexora-accent-2', accent.secondary);
    root.style.setProperty('--nexora-accent-glow', accent.glow);
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
      localStorage.setItem(DISPLAY_SCALE_STORAGE_KEY, String(displayScale));
      localStorage.setItem(SYSTEM_BARS_MODE_STORAGE_KEY, settings.systemBarsDisplayMode);
    } catch {
      // storage quota ignored
    }
    window.NexoraAndroidBridge?.setDisplayScale?.(displayScale);
    applyWebFullscreenPreference(settings.systemBarsDisplayMode);
  }, [settings, displayScale]);

  useEffect(() => {
    setWallpaperFailed(false);
  }, [settings.wallpaper]);

  useEffect(() => {
    const onResize = () => {
      const vv = window.visualViewport;
      const nextPhysical = {
        width: Math.round(vv ? vv.width : window.innerWidth),
        height: Math.round(vv ? vv.height : window.innerHeight),
      };
      setPhysicalViewport(nextPhysical);
    };
    const onAndroidWindowState = () => onResize();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', onResize);
    window.visualViewport?.addEventListener('resize', onResize);
    window.addEventListener('nexora:android-window-state', onAndroidWindowState);
    document.addEventListener('fullscreenchange', onResize);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('orientationchange', onResize);
      window.visualViewport?.removeEventListener('resize', onResize);
      window.removeEventListener('nexora:android-window-state', onAndroidWindowState);
      document.removeEventListener('fullscreenchange', onResize);
    };
  }, []);

  useEffect(() => {
    setWindows((prev) =>
      reflowWindowsOnViewport(prev, viewport, (appId) => APP_MAP[appId])
    );
  }, [viewport]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        closeAllPopovers();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCalendarOpen(false);
        setControlCenterOpen(false);
        setSwitcherOpen(false);
        setContextMenu(null);
        setStartMenuOpen((prev) => !prev);
        return;
      }
      if (!e.altKey) return;

      const key = e.key.toLowerCase();
      if (key === 'tab') {
        e.preventDefault();
        setStartMenuOpen(false);
        setCalendarOpen(false);
        setControlCenterOpen(false);
        setContextMenu(null);
        if (windowsRef.current.length > 0) {
          setSwitcherOpen(true);
          setWindows((prev) => cycleWindowFocus(prev, e.shiftKey).windows);
        }
        return;
      }

      const activeId = getActiveWindowId(windowsRef.current);
      if (!activeId) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setWindows((prev) => snapWindow(prev, activeId, 'left', viewport));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setWindows((prev) => snapWindow(prev, activeId, 'right', viewport));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setWindows((prev) => snapWindow(prev, activeId, 'maximized', viewport));
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        const active = windowsRef.current.find((w) => w.id === activeId);
        if (!active) return;
        const meta = APP_MAP[active.appId];
        if (active.snap !== 'none') {
          setWindows((prev) =>
            restoreWindow(prev, activeId, viewport, meta.minWidth, meta.minHeight)
          );
        } else {
          setWindows((prev) => minimizeWindow(prev, activeId));
        }
      } else if (key === 'm') {
        e.preventDefault();
        setWindows((prev) => minimizeWindow(prev, activeId));
      } else if (key === 'w' || e.key === 'F4') {
        e.preventDefault();
        setWindows((prev) => closeWindow(prev, activeId));
      }
    };
    const onAndroidBackPressed = (e: Event) => {
      if (startMenuOpen || calendarOpen || controlCenterOpen || switcherOpen || contextMenu || appContextMenu || infoModalAppId) {
        e.preventDefault();
        closeAllPopovers();
        return;
      }
      const activeId = getActiveWindowId(windowsRef.current);
      if (activeId) {
        e.preventDefault();
        setWindows((prev) => minimizeWindow(prev, activeId));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('nexora:back-pressed', onAndroidBackPressed);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('nexora:back-pressed', onAndroidBackPressed);
    };
  }, [
    closeAllPopovers,
    viewport,
    startMenuOpen,
    calendarOpen,
    controlCenterOpen,
    switcherOpen,
    contextMenu,
    appContextMenu,
    infoModalAppId,
  ]);

  const showLaunchToast = useCallback((message: string, isError = false) => {
    setLaunchToast({ message, isError });
    if (launchToastTimerRef.current) clearTimeout(launchToastTimerRef.current);
    launchToastTimerRef.current = setTimeout(() => setLaunchToast(null), 3200);
  }, []);

  const [pendingSettingsSection, setPendingSettingsSection] = useState<SettingsSectionId | undefined>();

  const launchApp = useCallback(
    (
      appId: AppId,
      initialPath?: string,
      initialFolder?: string,
      settingsSection?: SettingsSectionId,
      initialUrl?: string
    ) => {
      closeAllPopovers();
      if (BUILT_IN_START_IDS.has(appId)) {
        setRecentAppIds((prev) => [appId, ...prev.filter((id) => id !== appId)].slice(0, 6));
      }
      if (appId === 'settings' && settingsSection) {
        setPendingSettingsSection(settingsSection);
      }
      executeApplicationLaunch(
        appId,
        {
          onOpenInternalWindow: (meta, pathArg, folderArg, extra) => {
            const sectionArg = extra?.settingsSection;
            const urlArg = extra?.initialUrl;
            const payload =
              pathArg || folderArg || sectionArg || urlArg
                ? {
                    ...(pathArg ? { initialPath: pathArg } : {}),
                    ...(folderArg ? { initialFolder: folderArg } : {}),
                    ...(sectionArg ? { settingsSection: sectionArg } : {}),
                    ...(urlArg ? { initialUrl: urlArg } : {}),
                  }
                : undefined;
            setWindows((prev) =>
              openOrFocusWindow(
                prev,
                {
                  appId: meta.id,
                  title: meta.name,
                  defaultWidth: meta.defaultWidth,
                  defaultHeight: meta.defaultHeight,
                  minWidth: meta.minWidth,
                  minHeight: meta.minHeight,
                  payload,
                },
                viewport
              )
            );
          },
          onDirectExternalLaunch: (result) => {
            showLaunchToast(result.message, false);
          },
          onLaunchFailure: (result) => {
            showLaunchToast(result.message, true);
            pushNotification('Gagal Membuka Aplikasi', result.message);
          },
        },
        { initialPath, initialFolder, settingsSection, initialUrl }
      );
    },
    [viewport, closeAllPopovers, showLaunchToast, pushNotification]
  );

  const openSettings = useCallback(
    (section?: SettingsSectionId) => {
      launchApp('settings', undefined, undefined, section ?? 'system');
    },
    [launchApp]
  );

  const handleTogglePinTaskbar = useCallback(
    (appId: AppId) => {
      setSettings((prev) => {
        const exists = prev.pinnedTaskbarAppIds.includes(appId);
        const next = exists
          ? prev.pinnedTaskbarAppIds.filter((id) => id !== appId)
          : [...prev.pinnedTaskbarAppIds, appId];
        return { ...prev, pinnedTaskbarAppIds: next };
      });
    },
    []
  );

  const handleOpenSourceFile = useCallback(
    (path: string) => launchApp('files', path),
    [launchApp]
  );

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextTheme: ThemeMode = prev.theme === 'dark' ? 'light' : 'dark';
      return { ...prev, theme: nextTheme };
    });
    const nextLabel = settings.theme === 'dark' ? 'Terang' : 'Gelap';
    pushNotification('Tema Diubah', `Beralih ke mode ${nextLabel}.`);
  }, [settings.theme, pushNotification]);

  const handleRefreshDesktop = useCallback(() => {
    setSelectedIconId(null);
    setWallpaperFailed(false);
    resetParallax();
    pushNotification('Desktop Disegarkan', 'Layout, widget, dan layer Glassmorphism diperbarui.');
  }, [pushNotification, resetParallax]);

  const handleTriggerScreenRecord = useCallback(() => {
    const supported =
      typeof navigator !== 'undefined' &&
      Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getDisplayMedia === 'function');
    setScreenRecordNotice(
      supported
        ? 'API MediaProjection didukung. Di APK Android 10+, rekaman layar hanya dimulai setelah dialog persetujuan sistem pengguna disetujui.'
        : 'Browser/perangkat ini belum mendukung screen capture. Gunakan MediaProjectionManager pada build Android 10+.'
    );
    pushNotification('Screen Record', 'Memerlukan izin MediaProjection resmi Android 10+.');
  }, [pushNotification]);

  const handleExportZip = useCallback(async () => {
    setExportStatus('Membuat ZIP...');
    try {
      const result = await downloadAndroidProjectZip();
      setExportStatus(`Terunduh (${result.fileCount} file)`);
      pushNotification(
        'Ekspor Repositori Selesai',
        `NEXORA-Android-ARM64.zip (${result.fileCount} file) berhasil diunduh.`
      );
      setTimeout(() => setExportStatus(null), 2800);
    } catch {
      setExportStatus('Gagal ekspor ZIP');
      pushNotification('Ekspor ZIP Gagal', 'Terjadi kesalahan saat membuat arsip repositori.');
      setTimeout(() => setExportStatus(null), 2800);
    }
  }, [pushNotification]);

  const activeWindowId = getActiveWindowId(windows);
  const activeWindow = windows.find((w) => w.id === activeWindowId && !w.isMinimized) ?? null;
  const currentWallpaper =
    WALLPAPERS.find((w) => w.id === settings.wallpaper) ?? WALLPAPERS[0];

  const handleDesktopPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.target === e.currentTarget) {
      setSelectedIconId(null);
      closeAllPopovers();
    }
  };

  const handleDesktopPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!settings.parallaxEnabled || settings.powerSaverUi || !settings.animationsEnabled) {
      return;
    }
    const nx = (e.clientX / Math.max(1, physicalViewport.width) - 0.5) * -14;
    const ny = (e.clientY / Math.max(1, physicalViewport.height) - 0.5) * -10;
    if (parallaxRafRef.current !== null) {
      cancelAnimationFrame(parallaxRafRef.current);
    }
    parallaxRafRef.current = requestAnimationFrame(() => {
      parallaxRafRef.current = null;
      if (wallpaperImgRef.current) {
        wallpaperImgRef.current.style.transform = `scale(1.04) translate3d(${nx.toFixed(2)}px, ${ny.toFixed(2)}px, 0)`;
      }
    });
  };

  const handleDesktopContextMenu = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    setStartMenuOpen(false);
    setCalendarOpen(false);
    setControlCenterOpen(false);
    setContextMenu({ x: e.clientX / displayScale, y: e.clientY / displayScale });
  };

  const handleIconPointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    appId: AppId
  ) => {
    if (e.button !== 0) return;
    setSelectedIconId(appId);
    closeAllPopovers();
    iconDragRef.current = {
      appId,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleIconPointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = iconDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    const dx = (e.clientX - drag.startX) / displayScale;
    const dy = (e.clientY - drag.startY) / displayScale;
    if (Math.hypot(dx, dy) > 8) {
      drag.moved = true;
      setDragPreview({ appId: drag.appId, dx, dy });
    }
  };

  const handleIconPointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    appId: AppId
  ) => {
    const drag = iconDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    iconDragRef.current = null;
    setDragPreview(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    if (drag.moved) {
      iconJustDraggedRef.current = true;
      setTimeout(() => {
        iconJustDraggedRef.current = false;
      }, 120);
      const targetCell = snapIconToGrid(
        e.clientX / displayScale - 42,
        e.clientY / displayScale - 40,
        viewport
      );
      setSettings((prev) => ({
        ...prev,
        iconPositions: moveDesktopIcon(
          prev.iconPositions,
          appId,
          targetCell.col,
          targetCell.row
        ),
      }));
    }
  };

  const handleDeleteFileToRecycle = useCallback(
    (file: WorkspaceFile) => {
      setWorkspaceFiles((prev) => prev.filter((f) => f.id !== file.id));
      setRecycleItems((prev) => [
        {
          id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'file',
          name: file.name,
          deletedAt: new Date().toISOString(),
          payload: file,
        },
        ...prev,
      ]);
      pushNotification('Recycle Bin', `${file.name} dipindahkan ke Recycle Bin.`);
    },
    [pushNotification]
  );

  const handleDeleteNoteToRecycle = useCallback(
    (note: NoteItem) => {
      setNotes((prev) => prev.filter((n) => n.id !== note.id));
      setRecycleItems((prev) => [
        {
          id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'note',
          name: note.title || 'Catatan Tanpa Judul',
          deletedAt: new Date().toISOString(),
          payload: note,
        },
        ...prev,
      ]);
      pushNotification('Recycle Bin', `${note.title || 'Catatan'} dipindahkan ke Recycle Bin.`);
    },
    [pushNotification]
  );

  const handleDeletePhotoToRecycle = useCallback(
    (photo: GalleryPhoto) => {
      setGalleryPhotos((prev) => prev.filter((p) => p.id !== photo.id));
      setRecycleItems((prev) => [
        {
          id: `rc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'photo',
          name: photo.title,
          deletedAt: new Date().toISOString(),
          payload: photo,
        },
        ...prev,
      ]);
      pushNotification('Recycle Bin', `${photo.title} dipindahkan ke Recycle Bin.`);
    },
    [pushNotification]
  );

  const handleRestoreRecycled = useCallback(
    (entry: RecycledEntry) => {
      setRecycleItems((prev) => prev.filter((i) => i.id !== entry.id));
      if (entry.kind === 'file') {
        setWorkspaceFiles((prev) => [entry.payload as WorkspaceFile, ...prev]);
      } else if (entry.kind === 'note') {
        setNotes((prev) => [entry.payload as NoteItem, ...prev]);
      } else {
        setGalleryPhotos((prev) => [entry.payload as GalleryPhoto, ...prev]);
      }
      pushNotification('Dipulihkan', `${entry.name} dikembalikan dari Recycle Bin.`);
    },
    [pushNotification]
  );

  const handleClearLocalAppData = useCallback(() => {
    setWorkspaceFiles(INITIAL_FILES);
    setNotes(INITIAL_NOTES);
    setCalendarEvents([]);
    setGalleryPhotos([]);
    setRecycleItems([]);
    setFeedbackItems([]);
    setRecentAppIds(['files', 'notes', 'browser', 'weather']);
    pushNotification('Data Lokal Direset', 'Semua file, catatan, foto, dan cache lokal dikembalikan awal.');
    return 'Data lokal aplikasi bawaan berhasil direset.';
  }, [pushNotification]);

  const handleUpdateWallpaper = useCallback(
    (wallpaper: WallpaperId) => {
      const wp = WALLPAPERS.find((item) => item.id === wallpaper);
      updateSettings({
        wallpaper,
        theme: wp ? wp.suggestedTheme : settings.theme,
      });
      if (wp) {
        pushNotification('Wallpaper Diganti', `Wallpaper aktif: ${wp.name}.`);
      }
    },
    [settings.theme, updateSettings, pushNotification]
  );

  const handleUpdateTheme = useCallback(
    (theme: ThemeMode) => {
      updateSettings({ theme });
      pushNotification(
        'Tema Diubah',
        `Beralih ke mode ${theme === 'dark' ? 'Gelap' : 'Terang'}.`
      );
    },
    [updateSettings, pushNotification]
  );

  const renderAppContent = (win: WindowInstance) => {
    switch (win.appId) {
      case 'files':
        return (
          <WorkspaceFileManagerApp
            files={workspaceFiles}
            initialFolder={win.payload?.initialFolder}
            initialSourcePath={win.payload?.initialPath}
            exportStatus={exportStatus}
            onAddFile={(file) => setWorkspaceFiles((prev) => [file, ...prev])}
            onDeleteFile={handleDeleteFileToRecycle}
            onExportZip={handleExportZip}
            onInspectApkFile={(file) => {
              setPendingApkFile(file);
              launchApp('apk');
            }}
            onOpenRuntimeManager={() => openSettings('runtime')}
          />
        );
      case 'thispc':
        return (
          <ThisPcApp
            files={workspaceFiles}
            onLaunchApp={launchApp}
            onInspectApkFile={(file) => {
              setPendingApkFile(file);
              launchApp('apk');
            }}
          />
        );
      case 'controlpanel':
        return (
          <ControlPanelApp
            onLaunchApp={launchApp}
            onOpenSettings={openSettings}
          />
        );
      case 'taskmanager':
        return (
          <TaskManagerApp
            windows={windows}
            activeWindowId={activeWindowId}
            nativeRuntimeSnapshot={nativeRuntimeSnapshot}
            onFocusWindow={(id) => setWindows((prev) => focusWindow(prev, id))}
            onMinimizeWindow={(id) => setWindows((prev) => minimizeWindow(prev, id))}
            onCloseWindow={(id) => setWindows((prev) => closeWindow(prev, id))}
            onOpenSettings={openSettings}
            onLaunchApp={launchApp}
          />
        );
      case 'terminal':
        return (
          <TerminalApp
            files={workspaceFiles}
            windows={windows}
            onLaunchApp={launchApp}
            onOpenSettings={openSettings}
            onAddFile={(file) => setWorkspaceFiles((prev) => [file, ...prev])}
            onDeleteFile={handleDeleteFileToRecycle}
          />
        );
      case 'appstore':
        return (
          <AppStoreApp
            settings={settings}
            nativeRuntimeSnapshot={nativeRuntimeSnapshot}
            onUpdateSettings={updateSettings}
            onLaunchApp={launchApp}
            onOpenSettings={openSettings}
          />
        );
      case 'uninstaller':
        return (
          <UninstallerApp
            settings={settings}
            onUpdateSettings={updateSettings}
            onClearAppData={handleClearLocalAppData}
            onLaunchApp={launchApp}
          />
        );
      case 'recycle':
        return (
          <RecycleBinApp
            items={recycleItems}
            onRestore={handleRestoreRecycled}
            onDeletePermanent={(id) =>
              setRecycleItems((prev) => prev.filter((item) => item.id !== id))
            }
            onEmpty={() => setRecycleItems([])}
          />
        );
      case 'notes':
        return (
          <NotesApp
            notes={notes}
            onSaveNotes={setNotes}
            onDeleteNote={handleDeleteNoteToRecycle}
          />
        );
      case 'calculator':
        return <CalculatorApp />;
      case 'clock':
        return <ClockApp />;
      case 'calendar':
        return (
          <CalendarApp events={calendarEvents} onSaveEvents={setCalendarEvents} />
        );
      case 'gallery':
        return (
          <GalleryApp
            photos={galleryPhotos}
            onAddPhoto={(photo) => setGalleryPhotos((prev) => [photo, ...prev])}
            onDeletePhoto={handleDeletePhotoToRecycle}
          />
        );
      case 'camera':
        return (
          <CameraApp
            onSavePhoto={(photo) => {
              setGalleryPhotos((prev) => [photo, ...prev]);
              pushNotification('Camera', 'Foto baru disimpan ke Gallery.');
            }}
          />
        );
      case 'recorder':
        return <RecorderApp />;
      case 'scanner':
        return (
          <ScannerApp
            onSavePhoto={(photo) => {
              setGalleryPhotos((prev) => [photo, ...prev]);
              pushNotification('Scanner', 'Hasil pindaian disimpan ke Gallery.');
            }}
          />
        );
      case 'weather':
        return <WeatherApp />;
      case 'gaming':
        return (
          <GameBoosterApp
            settings={settings}
            batteryPercent={battery.percent}
            batteryCharging={battery.charging}
            wallpaperSrc={currentWallpaper.src}
            onUpdateSettings={updateSettings}
            onOptimizeMemory={() => {
              setNotifications((prev) => prev.filter((item) => !item.read));
              resetParallax();
              const msg =
                settings.language === 'id'
                  ? 'Cache UI & notifikasi terbaca dibersihkan.'
                  : 'UI cache and read notifications cleared.';
              pushNotification('Optimasi Memori UI', msg);
              return msg;
            }}
            onLockScreen={() => setIsLocked(true)}
            onNotify={(title, message) => pushNotification(title, message)}
            onLaunchApp={(appId) => launchApp(appId)}
            onOpenSettings={() => openSettings()}
          />
        );
      case 'keymapper':
        return (
          <KeymapperApp
            batteryPercent={battery.percent}
            batteryCharging={battery.charging}
            onNotify={(title, message) => pushNotification(title, message)}
            onLaunchApp={(appId) => launchApp(appId)}
            onOpenSettings={() => openSettings()}
          />
        );
      case 'pshub':
        return (
          <PlaystationHubApp
            batteryPercent={battery.percent}
            batteryCharging={battery.charging}
            onNotify={(title, message) => pushNotification(title, message)}
            onLaunchApp={(appId) => launchApp(appId)}
            onOpenSettings={() => openSettings()}
          />
        );
      case 'themes':
        return (
          <ThemesApp
            settings={settings}
            onUpdateSettings={updateSettings}
            onUpdateTheme={handleUpdateTheme}
            onUpdateWallpaper={handleUpdateWallpaper}
          />
        );
      case 'feedback':
        return (
          <FeedbackApp items={feedbackItems} onSaveItems={setFeedbackItems} />
        );
      case 'chrome':
      case 'playstore':
      case 'gmail':
      case 'youtube':
      case 'outlook':
        // External Android apps are never rendered inside a fake window;
        // they launch directly via ApplicationLaunchManager.
        return null;
      case 'browser':
        return (
          <BrowserApp
            onOpenSourceFile={handleOpenSourceFile}
            initialUrl={win.payload?.initialUrl}
            isActive={activeWindowId === win.id && !win.isMinimized}
            isObscured={
              bootPhase !== 'done' ||
              startMenuOpen ||
              controlCenterOpen ||
              calendarOpen ||
              switcherOpen ||
              isLocked ||
              Boolean(contextMenu) ||
              Boolean(appContextMenu) ||
              Boolean(infoModalAppId) ||
              forceShowInitialSetup
            }
            displayScale={displayScale}
          />
        );
      case 'runtime':
        return (
          <RuntimeManagerApp
            onOpenSourceFile={handleOpenSourceFile}
            onOpenSettings={openSettings}
          />
        );
      case 'apk':
        return (
          <ApkManagerApp
            onOpenSourceFile={handleOpenSourceFile}
            pendingFile={pendingApkFile}
            onClearPendingFile={() => setPendingApkFile(null)}
          />
        );
      case 'gpu':
        return <GpuInspectorApp onOpenSourceFile={handleOpenSourceFile} />;
      case 'sysinfo':
        return <SystemInfoApp onOpenSourceFile={handleOpenSourceFile} />;
      case 'architecture':
        return (
          <ArchitectureApp
            onOpenSourceFile={handleOpenSourceFile}
            onExportZip={handleExportZip}
          />
        );
      case 'settings':
        return (
          <SettingsApp
            settings={settings}
            batteryPercent={battery.percent}
            batteryCharging={battery.charging}
            onUpdateSettings={updateSettings}
            onUpdateTheme={handleUpdateTheme}
            onUpdateWallpaper={handleUpdateWallpaper}
            onUpdateTaskbarAlignment={(taskbarAlignment: TaskbarAlignment) =>
              updateSettings({ taskbarAlignment })
            }
            onApplyPerformanceProfile={(profile: PerformanceProfile) => {
              if (profile === 'power-saver') {
                updateSettings({
                  performanceProfile: profile,
                  powerSaverUi: true,
                  animationsEnabled: false,
                  animationQuality: 'minimal',
                  parallaxEnabled: false,
                  transparencyEffects: false,
                });
              } else if (profile === 'high-performance') {
                updateSettings({
                  performanceProfile: profile,
                  powerSaverUi: false,
                  animationsEnabled: true,
                  animationQuality: 'high',
                  parallaxEnabled: true,
                  transparencyEffects: true,
                });
              } else {
                updateSettings({
                  performanceProfile: profile,
                  powerSaverUi: false,
                  animationsEnabled: true,
                  animationQuality: 'standard',
                  parallaxEnabled: true,
                  transparencyEffects: true,
                });
              }
              pushNotification('Mode Performa', `Profil diubah ke ${profile}.`);
            }}
            onOptimizeMemory={() => {
              setNotifications((prev) => prev.filter((item) => !item.read));
              resetParallax();
              const msg =
                settings.language === 'id'
                  ? 'Cache UI & notifikasi terbaca dibersihkan.'
                  : 'UI cache and read notifications cleared.';
              pushNotification('Optimasi Memori UI', msg);
              return msg;
            }}
            onResetIcons={() => {
              updateSettings({ iconPositions: DEFAULT_ICON_POSITIONS });
              pushNotification(
                'Layout Ikon Direset',
                'Posisi shortcut desktop dikembalikan ke susunan awal.'
              );
            }}
            onSortIconsByName={() => {
              const sorted = [...DEFAULT_DESKTOP_APPS].sort((a, b) =>
                a.shortName.localeCompare(b.shortName)
              );
              const positions = sorted.map((app, index) => ({
                appId: app.id,
                col: Math.floor(index / 5),
                row: index % 5,
              }));
              updateSettings({ iconPositions: positions });
              pushNotification(
                'Ikon Diurutkan',
                'Shortcut desktop diurutkan berdasarkan nama (A–Z).'
              );
            }}
            onLaunchApp={launchApp}
            onExportZip={handleExportZip}
            onOpenLockscreen={() => setIsLocked(true)}
            onOpenInitialSetup={() => setForceShowInitialSetup(true)}
            requestedSection={pendingSettingsSection ?? win.payload?.settingsSection}
            onSectionConsumed={() => setPendingSettingsSection(undefined)}
            ota={{
              appInfo: otaAppInfo,
              prefs: otaPrefs,
              checking: otaPhase === 'checking',
              latestUpdate: otaUpdate,
              statusMessage: otaStatusMsg || null,
              onToggleAutoCheck: handleOtaToggleAutoCheck,
              onChangeChannel: handleOtaChangeChannel,
              onCheckForUpdates: () => void runOtaCheck(otaPrefs.channel, true),
              onOpenUpdateModal: () => setOtaModalOpen(true),
            }}
          />
        );
    }
  };

  const isLightWallpaper = currentWallpaper.suggestedTheme === 'light';
  const dimOpacity = Math.max(0, Math.min(0.55, (100 - settings.brightnessPercent) * 0.009));

  return (
    <main
      className="relative w-full h-full overflow-hidden bg-[#050a1f]"
      data-testid="nexora-desktop"
      onPointerDown={handleDesktopPointerDown}
      onPointerMove={handleDesktopPointerMove}
      onContextMenu={handleDesktopContextMenu}
    >
      {/* HD Wallpaper Layer with Subtle Parallax */}
      {!wallpaperFailed ? (
        <img
          ref={wallpaperImgRef}
          src={currentWallpaper.src}
          alt={`NEXORA wallpaper ${currentWallpaper.name}`}
          decoding="async"
          fetchPriority="high"
          referrerPolicy="no-referrer"
          onError={() => setWallpaperFailed(true)}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none select-none transition-transform duration-300 ease-out"
        />
      ) : (
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-br from-[#050a1f] via-[#0c1b4d] to-[#2e1065] pointer-events-none"
        />
      )}

      {/* Futuristic Electric Blue & Violet Aurora Ambient Layer */}
      {!isLightWallpaper && (
        <div aria-hidden="true" className="absolute inset-0 pointer-events-none overflow-hidden">
          <div className="absolute -top-24 -left-24 w-[480px] h-[480px] rounded-full bg-blue-500/20 blur-[120px]" />
          <div className="absolute -bottom-24 right-0 w-[520px] h-[420px] rounded-full bg-violet-600/25 blur-[130px]" />
          <div className="absolute inset-0 bg-gradient-to-b from-[#04091f]/35 via-transparent to-[#04091f]/55" />
        </div>
      )}

      {/* Scaled Desktop UI Stage — scales icons, taskbar, Start Menu, widgets, windows, and fonts proportionally */}
      <div
        data-testid="nexora-scaled-stage"
        data-display-scale={displayScale}
        style={{
          width: `${viewport.width}px`,
          height: `${viewport.height}px`,
          transform: displayScale !== 1 ? `scale(${displayScale})` : undefined,
          transformOrigin: 'top left',
        }}
        className="absolute top-0 left-0 overflow-hidden pointer-events-auto"
        onPointerDown={handleDesktopPointerDown}
      >
      {/* Dynamic Island Pill */}
      {settings.showDynamicIsland && !isLocked && activeWindow?.appId !== 'gaming' && (
        <DynamicIsland
          activeWindowTitle={activeWindow?.title ?? null}
          batteryPercent={battery.percent}
          batteryCharging={battery.charging}
          wifiEnabled={settings.wifiEnabled}
          airplaneMode={settings.airplaneMode}
          dndEnabled={settings.dndEnabled}
          powerSaverUi={settings.powerSaverUi}
          onOpenControlCenter={() => {
            setStartMenuOpen(false);
            setCalendarOpen(false);
            setSwitcherOpen(false);
            setControlCenterOpen(true);
          }}
          onLockScreen={() => setIsLocked(true)}
          onOpenSettings={() => openSettings('system')}
        />
      )}

      {/* Desktop Floating Widgets */}
      <DesktopWidgets
        showClockWidget={settings.showClockWidget}
        showStatusWidget={settings.showStatusWidget}
        batteryPercent={battery.percent}
        batteryCharging={battery.charging}
        wifiEnabled={settings.wifiEnabled}
        bluetoothEnabled={settings.bluetoothEnabled}
        airplaneMode={settings.airplaneMode}
        brightnessPercent={settings.brightnessPercent}
        powerSaverUi={settings.powerSaverUi}
        isLightWallpaper={isLightWallpaper}
        onRefreshDesktop={handleRefreshDesktop}
        onOpenControlCenter={() => {
          setStartMenuOpen(false);
          setCalendarOpen(false);
          setControlCenterOpen(true);
        }}
        onLockScreen={() => setIsLocked(true)}
      />

      {/* Desktop Icon Grid */}
      {settings.showDesktopIcons && (
        <div
          aria-label="Desktop icons"
          className="absolute inset-x-0 top-12 bottom-14 pointer-events-none"
        >
          {DESKTOP_APPS.filter(
            (a) => a.showOnDesktop && !settings.hiddenDesktopAppIds.includes(a.id)
          ).map((app) => {
            const pos = settings.iconPositions.find((p) => p.appId === app.id) ?? {
              appId: app.id,
              col: 0,
              row: 0,
            };
            const { x, y } = getIconPixelPosition(pos);
            const selected = selectedIconId === app.id;
            const isDragging = dragPreview?.appId === app.id;

            return (
              <button
                key={app.id}
                type="button"
                onPointerDown={(e) => handleIconPointerDown(e, app.id)}
                onPointerMove={handleIconPointerMove}
                onPointerUp={(e) => handleIconPointerUp(e, app.id)}
                onPointerCancel={() => {
                  iconDragRef.current = null;
                  setDragPreview(null);
                }}
                onClick={() => {
                  if (iconJustDraggedRef.current) return;
                  launchApp(app.id);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  closeAllPopovers();
                  setSelectedIconId(app.id);
                  setAppContextMenu({
                    appId: app.id,
                    x: e.clientX / displayScale,
                    y: e.clientY / displayScale,
                  });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    launchApp(app.id);
                  }
                }}
                aria-label={`Open ${app.name}`}
                style={{
                  left: `${x}px`,
                  top: `${Math.max(0, y - 8)}px`,
                  transform: isDragging
                    ? `translate(${dragPreview.dx}px, ${dragPreview.dy}px)`
                    : undefined,
                }}
                className={`pointer-events-auto absolute w-[88px] py-2 px-1.5 ${
                  settings.desktopIconShape === 'rounded'
                    ? 'rounded-full'
                    : settings.desktopIconShape === 'minimal'
                      ? 'rounded-lg'
                      : 'rounded-2xl'
                } flex flex-col items-center gap-1.5 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 touch-none ${
                  isDragging
                    ? 'z-40 scale-105 bg-blue-600/35 ring-1 ring-sky-300/80 shadow-xl shadow-blue-900/50 cursor-grabbing'
                    : selected
                      ? 'bg-blue-600/30 backdrop-blur-sm ring-1 ring-sky-300/60'
                      : 'hover:bg-white/15 backdrop-blur-[2px]'
                }`}
              >
                <AppIcon
                  appId={app.id}
                  size={
                    settings.desktopIconSize === 'sm'
                      ? 'md'
                      : settings.desktopIconSize === 'lg'
                        ? 'xl'
                        : 'lg'
                  }
                />
                {settings.showDesktopIconLabels && (
                  <span
                    className={`text-[11px] font-medium text-center leading-tight line-clamp-2 ${
                      isLightWallpaper
                        ? 'text-slate-900 drop-shadow-[0_1px_2px_rgba(255,255,255,0.9)]'
                        : 'text-white drop-shadow-[0_1px_4px_rgba(2,6,23,0.9)]'
                    }`}
                  >
                    {app.shortName}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Edge Snap Preview Overlay */}
      {snapPreviewZone && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed top-12 bottom-[60px] z-[8900] rounded-2xl border-2 border-sky-400 bg-blue-500/20 backdrop-blur-[2px] transition-all duration-100 ${
            snapPreviewZone === 'left'
              ? 'left-2 w-[calc(50%-12px)]'
              : snapPreviewZone === 'right'
                ? 'right-2 w-[calc(50%-12px)]'
                : 'inset-x-2'
          }`}
        />
      )}

      {/* Window Layer */}
      {windows.map((win) => {
        const meta = APP_MAP[win.appId];
        return (
          <DesktopWindow
            key={win.id}
            win={win}
            isActive={win.id === activeWindowId}
            lifecycleState={getWindowLifecycleState(win, activeWindowId, hostVisible)}
            animationsEnabled={settings.animationsEnabled && !settings.powerSaverUi}
            viewport={viewport}
            displayScale={displayScale}
            minWidth={meta.minWidth}
            minHeight={meta.minHeight}
            onFocus={(id) => setWindows((prev) => focusWindow(prev, id))}
            onMinimize={(id) => setWindows((prev) => minimizeWindow(prev, id))}
            onRestore={(id) =>
              setWindows((prev) =>
                restoreWindow(prev, id, viewport, meta.minWidth, meta.minHeight)
              )
            }
            onToggleMaximize={(id) =>
              setWindows((prev) => toggleMaximizeWindow(prev, id, viewport))
            }
            onSnap={(id, zone: SnapZone) =>
              setWindows((prev) => snapWindow(prev, id, zone, viewport))
            }
            onSnapPreview={setSnapPreviewZone}
            onClose={(id) => setWindows((prev) => closeWindow(prev, id))}
            onMove={(id, x, y) =>
              setWindows((prev) => moveWindow(prev, id, x, y, viewport))
            }
            onUnmaximizeDrag={(id, pointerX, pointerY): WindowRect => {
              const current = windowsRef.current.find((w) => w.id === id) ?? win;
              const nextRect = unmaximizeForDrag(current, pointerX, pointerY, viewport);
              setWindows((prev) =>
                prev.map((w) =>
                  w.id === id
                    ? { ...w, snap: 'none', rect: nextRect, restoreRect: nextRect }
                    : w
                )
              );
              return nextRect;
            }}
            onResizeEdge={(id, edge: ResizeEdge, originRect: WindowRect, dx: number, dy: number) =>
              setWindows((prev) =>
                resizeWindowFromEdge(
                  prev,
                  id,
                  edge,
                  originRect,
                  dx,
                  dy,
                  viewport,
                  meta.minWidth,
                  meta.minHeight
                )
              )
            }
          >
            <Suspense
              fallback={
                <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-400">
                  Memuat {meta.name}...
                </div>
              }
            >
              {renderAppContent(win)}
            </Suspense>
          </DesktopWindow>
        );
      })}

      {/* Alt+Tab Window Switcher Overlay */}
      <WindowSwitcherOverlay
        isOpen={switcherOpen}
        windows={windows}
        activeWindowId={activeWindowId}
        hostVisible={hostVisible}
        onSelectWindow={(windowId) =>
          setWindows((prev) => focusWindow(prev, windowId))
        }
        onCloseWindow={(windowId) =>
          setWindows((prev) => closeWindow(prev, windowId))
        }
        onDismiss={() => setSwitcherOpen(false)}
      />

      {/* Start Menu & App Drawer */}
      <StartMenu
        isOpen={startMenuOpen}
        theme={settings.theme}
        recentAppIds={recentAppIds}
        onLaunchApp={launchApp}
        onOpenSettings={openSettings}
        onAppContextMenu={(appId, x, y) => {
          setContextMenu(null);
          setAppContextMenu({ appId, x: x / displayScale, y: y / displayScale });
        }}
        onToggleTheme={handleToggleTheme}
        onLockScreen={() => setIsLocked(true)}
        onRefreshDesktop={handleRefreshDesktop}
        onClose={() => setStartMenuOpen(false)}
      />

      {/* Clock & Calendar Popover */}
      <CalendarPopover isOpen={calendarOpen} />

      {/* Expanded Control Center */}
      <ControlCenter
        isOpen={controlCenterOpen}
        settings={settings}
        notifications={notifications}
        batteryPercent={battery.percent}
        batteryCharging={battery.charging}
        screenRecordNotice={screenRecordNotice}
        onUpdateSettings={updateSettings}
        onTriggerScreenRecord={handleTriggerScreenRecord}
        onDismissNotification={(id) =>
          setNotifications((prev) => prev.filter((item) => item.id !== id))
        }
        onClearNotifications={() => setNotifications([])}
        onOpenSettings={() => openSettings('system')}
        onClose={() => setControlCenterOpen(false)}
      />

      {/* Right-click Desktop Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          widgetsVisible={settings.showClockWidget || settings.showStatusWidget}
          onLaunchApp={launchApp}
          onRefreshDesktop={handleRefreshDesktop}
          onResetIcons={() => {
            updateSettings({ iconPositions: DEFAULT_ICON_POSITIONS });
            pushNotification(
              'Layout Ikon Direset',
              'Posisi shortcut desktop dikembalikan ke susunan awal.'
            );
          }}
          onToggleWidgets={() => {
            const next = !(settings.showClockWidget || settings.showStatusWidget);
            updateSettings({ showClockWidget: next, showStatusWidget: next });
          }}
          onOpenControlCenter={() => {
            setStartMenuOpen(false);
            setCalendarOpen(false);
            setControlCenterOpen(true);
          }}
          onLockScreen={() => setIsLocked(true)}
          onClose={() => setContextMenu(null)}
        />
      )}

      {/* Right-click App Context Menu (Info Aplikasi lives strictly here) */}
      {appContextMenu && (
        <AppContextMenu
          appId={appContextMenu.appId}
          x={appContextMenu.x}
          y={appContextMenu.y}
          isPinned={settings.pinnedTaskbarAppIds.includes(appContextMenu.appId)}
          onOpen={(id) => launchApp(id)}
          onTogglePin={handleTogglePinTaskbar}
          onShowInfo={(id) => setInfoModalAppId(id)}
          onClose={() => setAppContextMenu(null)}
        />
      )}

      {/* Optional App Info Dialog — opened ONLY via context menu */}
      {infoModalAppId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Info ${APP_MAP[infoModalAppId].name}`}
          onClick={() => setInfoModalAppId(null)}
          className="fixed inset-0 z-[9750] bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md max-h-[85vh] overflow-y-auto rounded-3xl nexora-glass p-2 animate-nexora-pop"
          >
            <button
              type="button"
              onClick={() => setInfoModalAppId(null)}
              aria-label="Tutup info aplikasi"
              className="absolute top-4 right-4 z-10 w-8 h-8 rounded-full bg-slate-900/20 dark:bg-white/10 hover:bg-rose-500/25 flex items-center justify-center text-slate-800 dark:text-slate-100"
            >
              <X className="w-4 h-4" />
            </button>
            <Suspense
              fallback={
                <div className="p-6 text-center text-xs text-slate-400">Memuat info aplikasi...</div>
              }
            >
              <AndroidIntentLauncherApp appId={infoModalAppId} />
            </Suspense>
          </div>
        </div>
      )}

      {/* Non-blocking launch feedback toast */}
      {launchToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-16 left-1/2 -translate-x-1/2 z-[9680] px-4 py-2 rounded-xl text-xs font-medium shadow-xl border backdrop-blur-md animate-nexora-fade max-w-[92vw] text-center ${
            launchToast.isError
              ? 'bg-rose-950/90 text-rose-100 border-rose-400/40'
              : 'bg-[#081333]/92 text-sky-100 border-sky-400/35'
          }`}
        >
          {launchToast.message}
        </div>
      )}

      {/* Floating Glassmorphism Taskbar */}
      <Taskbar
        windows={windows}
        activeWindowId={activeWindowId}
        startMenuOpen={startMenuOpen}
        calendarOpen={calendarOpen}
        controlCenterOpen={controlCenterOpen}
        switcherOpen={switcherOpen}
        unreadNotifications={notifications.filter((n) => !n.read).length}
        alignment={settings.taskbarAlignment}
        autoHide={settings.autoHideTaskbar}
        taskbarOpacity={settings.taskbarOpacity}
        iconSize={settings.taskbarIconSize}
        showClockSeconds={settings.showTaskbarClockSeconds}
        showDate={settings.showTaskbarDate}
        clock24Hour={settings.clock24Hour}
        showRunningIndicators={settings.showRunningIndicators}
        pinnedAppIds={settings.pinnedTaskbarAppIds}
        theme={settings.theme}
        wifiEnabled={settings.wifiEnabled}
        bluetoothEnabled={settings.bluetoothEnabled}
        airplaneMode={settings.airplaneMode}
        volumePercent={settings.volumePercent}
        batteryPercent={battery.percent}
        batteryCharging={battery.charging}
        onToggleStartMenu={() => {
          setCalendarOpen(false);
          setControlCenterOpen(false);
          setSwitcherOpen(false);
          setContextMenu(null);
          setStartMenuOpen((prev) => !prev);
        }}
        onOpenSearch={() => {
          setCalendarOpen(false);
          setControlCenterOpen(false);
          setSwitcherOpen(false);
          setContextMenu(null);
          setStartMenuOpen(true);
        }}
        onToggleSwitcher={() => {
          setStartMenuOpen(false);
          setCalendarOpen(false);
          setControlCenterOpen(false);
          setContextMenu(null);
          setSwitcherOpen((prev) => !prev);
        }}
        onClickApp={(appId) => launchApp(appId)}
        onAppContextMenu={(appId, x, y) => {
          closeAllPopovers();
          setAppContextMenu({ appId, x: x / displayScale, y: y / displayScale });
        }}
        onToggleWindow={(windowId) => {
          closeAllPopovers();
          setWindows((prev) => toggleTaskbarWindow(prev, windowId));
        }}
        onToggleCalendar={() => {
          setStartMenuOpen(false);
          setControlCenterOpen(false);
          setSwitcherOpen(false);
          setContextMenu(null);
          setCalendarOpen((prev) => !prev);
        }}
        onToggleControlCenter={() => {
          setStartMenuOpen(false);
          setCalendarOpen(false);
          setSwitcherOpen(false);
          setContextMenu(null);
          setControlCenterOpen((prev) => {
            const next = !prev;
            if (next) {
              setNotifications((items) => items.map((item) => ({ ...item, read: true })));
            }
            return next;
          });
        }}
        onLockScreen={() => {
          closeAllPopovers();
          setIsLocked(true);
        }}
        onShowDesktop={() => {
          closeAllPopovers();
          setWindows((prev) => {
            const anyVisible = prev.some((w) => !w.isMinimized);
            return prev.map((w) => ({ ...w, isMinimized: anyVisible }));
          });
        }}
      />
      </div>

      {/* Live Brightness Scrim Overlay */}
      {dimOpacity > 0 && (
        <div
          aria-hidden="true"
          style={{ opacity: dimOpacity }}
          className="fixed inset-0 bg-black pointer-events-none z-[9980] transition-opacity duration-150"
        />
      )}

      {/* Minimalist Lockscreen Overlay */}
      {isLocked && (
        <Suspense fallback={null}>
          <LockscreenOverlay
            isLocked={isLocked}
            wallpaperSrc={currentWallpaper.src}
            wallpaperName={currentWallpaper.name}
            onUnlock={() => setIsLocked(false)}
          />
        </Suspense>
      )}

      {/* First Launch Setup Gate (Direct Desktop once installed & verified) */}
      {(() => {
        if (bootPhase !== 'done' || isLocked) return null;
        const isNativeAndroid =
          typeof window !== 'undefined' &&
          typeof window.NexoraAndroidBridge?.installBuiltInRuntime === 'function';
        const shouldGate =
          forceShowInitialSetup ||
          shouldShowFirstLaunchSetup(firstLaunchMemory, isNativeAndroid, nativeRuntimeSnapshot);
        if (!shouldGate) return null;
        return (
          <Suspense fallback={null}>
            <InitialSetupScreen
              wallpaperSrc={currentWallpaper.src}
              memory={firstLaunchMemory}
              onUpdateMemory={(next) => setFirstLaunchMemory(next)}
              onEnterDesktopVerified={() => setForceShowInitialSetup(false)}
              onPreviewDesktopWithoutEngine={() => {
                const next: FirstLaunchMemory = {
                  ...firstLaunchMemory,
                  previewBypassed: true,
                  lastCheckedIso: new Date().toISOString(),
                };
                saveFirstLaunchMemory(next);
                setFirstLaunchMemory(next);
                setForceShowInitialSetup(false);
              }}
            />
          </Suspense>
        );
      })()}
      {/* Windows 11-style OTA Auto-Update Popup */}
      {otaModalOpen && (
        <Suspense fallback={null}>
          <OtaUpdateModal
            isOpen={otaModalOpen}
            language={settings.language}
            appInfo={otaAppInfo}
            channel={otaPrefs.channel}
            phase={otaPhase}
            versionRelation={otaVersionRelation}
            update={otaUpdate}
            progress={otaProgress}
            statusMessage={otaStatusMsg}
            recoveryHint={otaRecoveryHint}
            errorCode={otaErrorCode}
            onUpdateNow={handleOtaStartDownload}
            onPause={handleOtaPause}
            onResume={handleOtaResume}
            onCancelDownload={handleOtaCancel}
            onRetry={handleOtaStartDownload}
            onLater={handleOtaLater}
            onCheckAgain={() => void runOtaCheck(otaPrefs.channel, true)}
            onOpenUnknownAppsSettings={handleOtaOpenUnknownApps}
            onClose={() => setOtaModalOpen(false)}
          />
        </Suspense>
      )}

      {/* Ultra Premium Boot Loading Screen (outside scaled desktop wrapper) */}
      {bootPhase !== 'done' && (
        <BootLoadingScreen
          progressPercent={bootProgress}
          activeLabel={bootActiveLabel}
          phase={bootPhase}
          error={bootError}
          steps={bootSteps}
          logs={bootLogs}
          isPaused={!hostVisible}
          powerSaver={settings.powerSaverUi || !settings.animationsEnabled}
          onRetry={() => setBootRunNonce((prev) => prev + 1)}
        />
      )}
    </main>
  );
}
