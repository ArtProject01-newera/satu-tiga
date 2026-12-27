import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BatteryCharging,
  Bell,
  Camera,
  CheckCircle2,
  Clock,
  Cpu,
  Gamepad2,
  Gauge,
  Heart,
  Home,
  Layers,
  Leaf,
  Library,
  MemoryStick,
  Moon,
  Network,
  Play,
  Plus,
  Rocket,
  Scale,
  ScanSearch,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Trophy,
  Video,
  Wifi,
  WifiOff,
  Wrench,
  Zap,
} from 'lucide-react';
import type { AppId, DesktopSettings } from '../../data/types';
import {
  BOOST_PROFILES,
  DEFAULT_GAME_BOOSTER_STATE,
  computeGamingStats,
  computeSessionSnapshot,
  evaluateGamingWarnings,
  formatDuration,
  getDeterministicCoverGradient,
  loadGameBoosterState,
  measureRealLatencyMs,
  parseInstalledGamesJson,
  resolveBoostSettingsForProfile,
  runSafeBoostSequence,
  sampleGameBoosterTelemetry,
  saveGameBoosterState,
  type BoostActionStatus,
  type BoostHistoryPoint,
  type BoostProfileId,
  type GameBoosterState,
  type GameBoosterTelemetry,
  type PerGameBoosterProfile,
  type StatsTimeRange,
} from '../../utils/gameBoosterEngine';
import { loadActiveProfileId, loadGamepadProfiles, saveActiveProfileId } from '../../utils/gamepadEngine';
import {
  ArcGauge,
  GameCoverArt,
  XGameFloatingHud,
  XGameLogo,
} from './xgame/XGamePrimitives';
import {
  XGameAssistantView,
  XGameDetailView,
  XGameLibraryView,
  XGameMonitorView,
  XGameNetworkView,
  XGameSettingsView,
  XGameStatsView,
} from './xgame/XGameSubPanels';

type XGameSection =
  | 'dashboard'
  | 'library'
  | 'detail'
  | 'performance'
  | 'assistant'
  | 'network'
  | 'statistics'
  | 'settings';

export interface GameBoosterAppProps {
  settings: DesktopSettings;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  wallpaperSrc?: string;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onOptimizeMemory: () => string;
  onLockScreen?: () => void;
  onNotify?: (title: string, message: string) => void;
  onLaunchApp?: (appId: AppId) => void;
  onOpenSettings?: () => void;
}

const INITIAL_TELEMETRY: GameBoosterTelemetry = {
  source: 'web_preview',
  sampledAtMs: Date.now(),
  gameFps: null,
  gameFpsNote: 'FPS aplikasi/game eksternal tidak tersedia tanpa API profil sistem.',
  uiFps: null,
  cpuUsagePercent: null,
  cpuCores: null,
  ramUsedBytes: null,
  ramTotalBytes: null,
  ramAvailBytes: null,
  ramUsagePercent: null,
  ramSourceLabel: 'Memuat...',
  lowMemory: false,
  batteryPercent: null,
  batteryCharging: null,
  batteryTempC: null,
  deviceTempC: null,
  networkOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  networkType: 'Memeriksa...',
  networkMetered: null,
  networkDownlinkMbps: null,
  networkRttMs: null,
  currentRefreshRateHz: null,
  supportedRefreshRatesHz: [],
  resolutionWidth: null,
  resolutionHeight: null,
  apiLevel: null,
  cpuArch: null,
  supportedAbis: [],
  gpuVendor: null,
  gpuRenderer: null,
  glesVersion: null,
  vulkanSupported: null,
  networkUploadMbps: null,
  dndAccessGranted: null,
  volumePercent: null,
};

const SIDEBAR_ITEMS: Array<{ id: Exclude<XGameSection, 'detail'>; label: string; icon: typeof Home }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Home },
  { id: 'library', label: 'Game Library', icon: Library },
  { id: 'performance', label: 'Performance', icon: Activity },
  { id: 'assistant', label: 'Gaming Assistant', icon: Gamepad2 },
  { id: 'network', label: 'Network Monitor', icon: Network },
  { id: 'statistics', label: 'Statistics', icon: Trophy },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export function GameBoosterApp({
  settings,
  batteryPercent,
  batteryCharging,
  onUpdateSettings,
  onOptimizeMemory,
  onNotify,
  onLaunchApp,
  onOpenSettings,
}: GameBoosterAppProps) {
  const [section, setSection] = useState<XGameSection>('dashboard');
  const [selectedGameId, setSelectedGameId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [state, setState] = useState<GameBoosterState>(() => loadGameBoosterState());
  const [telemetry, setTelemetry] = useState<GameBoosterTelemetry>(INITIAL_TELEMETRY);
  const [history, setHistory] = useState<BoostHistoryPoint[]>([]);
  const [boostStatus, setBoostStatus] = useState<BoostActionStatus>('idle');
  const [statsRange, setStatsRange] = useState<StatsTimeRange>('7d');
  const [isScanning, setIsScanning] = useState(false);
  const [hudVisible, setHudVisible] = useState(false);
  const [nativeOverlayRunning, setNativeOverlayRunning] = useState(false);
  const [showAlertsPopover, setShowAlertsPopover] = useState(false);
  const [volumePct, setVolumePct] = useState(70);
  const [measuredRttMs, setMeasuredRttMs] = useState<number | null>(null);
  const [latencySource, setLatencySource] = useState<string>('Belum diukur');
  const [measuringLatency, setMeasuringLatency] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const uiFpsRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);

  const gamepadProfiles = useMemo(() => loadGamepadProfiles(), []);

  // Persist state
  useEffect(() => {
    saveGameBoosterState(state);
  }, [state]);

  // Real UI FPS tracker via requestAnimationFrame
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - lastTime;
      if (elapsed >= 1000) {
        uiFpsRef.current = Math.round((frames * 1000) / elapsed);
        frames = 0;
        lastTime = now;
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Poll real telemetry (respects Eco Mode by slowing interval slightly)
  useEffect(() => {
    let active = true;
    const pollMs = state.activeProfile === 'power-saver' ? 4000 : 2000;

    const sample = async () => {
      const next = await sampleGameBoosterTelemetry({
        uiFps: uiFpsRef.current,
        batteryFallback: { percent: batteryPercent, charging: batteryCharging },
      });
      if (!active) return;
      setTelemetry(next);
      if (typeof next.volumePercent === 'number') {
        setVolumePct(Math.round(next.volumePercent));
      }
      setHistory((prev) => [
        ...prev.slice(-19),
        {
          ts: next.sampledAtMs,
          uiFps: next.uiFps,
          ramPercent: next.ramUsagePercent,
          batteryTempC: next.batteryTempC,
        },
      ]);
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.xgameIsOverlayRunning === 'function') {
        try {
          setNativeOverlayRunning(Boolean(bridge.xgameIsOverlayRunning()));
        } catch {
          // ignore
        }
      }
    };

    void sample();
    const timer = window.setInterval(() => void sample(), pollMs);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [batteryPercent, batteryCharging, state.activeProfile]);

  // Active game session elapsed timer
  useEffect(() => {
    if (!state.activeSession) {
      setSessionElapsedSec(0);
      return;
    }
    const start = state.activeSession.startedAtMs;
    setSessionElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    const timer = window.setInterval(() => {
      setSessionElapsedSec(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [state.activeSession]);

  // Clean up media recorder on unmount
  useEffect(() => {
    return () => {
      mediaRecorderRef.current?.stop();
      recordStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const notify = useCallback(
    (title: string, message: string) => {
      setStatusBanner(message);
      if (state.notificationsEnabled !== false) {
        onNotify?.(title, message);
      }
    },
    [onNotify, state.notificationsEnabled]
  );

  const patchState = useCallback((patch: Partial<GameBoosterState>) => {
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const visibleGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return Object.values(state.perGameProfiles)
      .filter((g) => !g.hiddenFromLibrary)
      .filter((g) => (q ? g.name.toLowerCase().includes(q) || g.targetRef.toLowerCase().includes(q) : true))
      .sort((a, b) => {
        if (Boolean(b.isFavorite) !== Boolean(a.isFavorite)) return b.isFavorite ? 1 : -1;
        return (b.lastPlayedAtMs ?? 0) - (a.lastPlayedAtMs ?? 0) || a.name.localeCompare(b.name);
      });
  }, [state.perGameProfiles, searchQuery]);

  const recentlyPlayedGames = useMemo(
    () =>
      Object.values(state.perGameProfiles)
        .filter((g) => !g.hiddenFromLibrary && g.lastPlayedAtMs !== null)
        .sort((a, b) => (b.lastPlayedAtMs ?? 0) - (a.lastPlayedAtMs ?? 0))
        .slice(0, 4),
    [state.perGameProfiles]
  );

  const dashboardStats = useMemo(
    () => computeGamingStats(state, statsRange),
    [state, statsRange]
  );

  const warnings = useMemo(
    () => evaluateGamingWarnings(telemetry, state),
    [telemetry, state]
  );

  const handleScanInstalled = useCallback(() => {
    setIsScanning(true);
    window.setTimeout(() => {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.xgameGetInstalledGamesJson === 'function') {
        const raw = bridge.xgameGetInstalledGamesJson();
        const detected = parseInstalledGamesJson(raw);
        setState((prev) => {
          const nextProfiles = { ...prev.perGameProfiles };
          let added = 0;
          for (const g of detected) {
            const id = g.packageName;
            const existing = nextProfiles[id];
            if (existing) {
              nextProfiles[id] = {
                ...existing,
                name: g.label,
                iconDataUrl: g.iconDataUrl ?? existing.iconDataUrl ?? null,
                versionName: g.versionName ?? existing.versionName ?? null,
                autoDetected: true,
              };
            } else {
              added += 1;
              nextProfiles[id] = {
                gameId: id,
                name: g.label,
                sourceType: 'android',
                targetRef: g.packageName,
                boostProfile: prev.activeProfile,
                gamepadProfileId: null,
                gamingFocus: prev.gamingFocusEnabled,
                lastPlayedAtMs: null,
                totalPlaySeconds: 0,
                isFavorite: false,
                iconDataUrl: g.iconDataUrl,
                versionName: g.versionName,
                hiddenFromLibrary: false,
                autoDetected: true,
                coverGradient: getDeterministicCoverGradient(g.label),
              };
            }
          }
          notify(
            'NEXORA X-GAME',
            detected.length > 0
              ? `Pemindaian selesai: ${detected.length} game terdeteksi (${added} baru ditambahkan).`
              : 'Tidak ada game kategori CATEGORY_GAME yang terdeteksi.'
          );
          return { ...prev, perGameProfiles: nextProfiles };
        });
      } else {
        notify(
          'NEXORA X-GAME',
          'Deteksi otomatis PackageManager tersedia di NEXORA Android APK. Tambahkan game secara manual di mode Web Preview.'
        );
      }
      setIsScanning(false);
    }, 260);
  }, [notify]);

  const handleActivateProfile = useCallback(
    async (profileOverride?: BoostProfileId) => {
      const targetProfile = profileOverride ?? state.activeProfile;
      setBoostStatus('boosting');
      const result = await runSafeBoostSequence({
        profile: targetProfile,
        gamingFocus: state.gamingFocusEnabled,
        clearRam: state.clearRamOnBoost,
        connectedControllers: 0,
        activeGameName: state.activeSession?.name ?? null,
        telemetryBefore: telemetry,
        onOptimizeUiMemory: onOptimizeMemory,
        onApplySettings: onUpdateSettings,
      });
      setState((prev) => ({
        ...prev,
        activeProfile: targetProfile,
        gameModeActive: result.status === 'optimized',
        lastBoostResult: result,
      }));
      setBoostStatus(result.status === 'optimized' ? 'optimized' : 'error');
      notify('NEXORA X-GAME', result.summary);
      window.setTimeout(() => setBoostStatus('idle'), 2400);
    },
    [
      state.activeProfile,
      state.gamingFocusEnabled,
      state.clearRamOnBoost,
      state.activeSession?.name,
      telemetry,
      onOptimizeMemory,
      onUpdateSettings,
      notify,
    ]
  );

  const handleToggleFavorite = useCallback((gameId: string) => {
    setState((prev) => {
      const cur = prev.perGameProfiles[gameId];
      if (!cur) return prev;
      return {
        ...prev,
        perGameProfiles: {
          ...prev.perGameProfiles,
          [gameId]: { ...cur, isFavorite: !cur.isFavorite },
        },
      };
    });
  }, []);

  const handleAddManualGame = useCallback(
    (input: { name: string; sourceType: 'android' | 'windows_runtime' | 'custom'; targetRef: string }) => {
      const id =
        input.sourceType === 'android'
          ? input.targetRef
          : `custom:${Date.now()}:${input.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      const entry: PerGameBoosterProfile = {
        gameId: id,
        name: input.name,
        sourceType: input.sourceType,
        targetRef: input.targetRef,
        boostProfile: state.activeProfile,
        gamepadProfileId: null,
        gamingFocus: state.gamingFocusEnabled,
        lastPlayedAtMs: null,
        totalPlaySeconds: 0,
        isFavorite: false,
        iconDataUrl: null,
        versionName: null,
        hiddenFromLibrary: false,
        autoDetected: false,
        coverGradient: getDeterministicCoverGradient(input.name),
      };
      setState((prev) => ({
        ...prev,
        perGameProfiles: { ...prev.perGameProfiles, [id]: entry },
      }));
      notify('NEXORA X-GAME', `"${input.name}" ditambahkan ke Game Library.`);
    },
    [state.activeProfile, state.gamingFocusEnabled, notify]
  );

  const handleUpdateGame = useCallback(
    (gameId: string, patch: Partial<PerGameBoosterProfile>) => {
      setState((prev) => {
        const cur = prev.perGameProfiles[gameId];
        if (!cur) return prev;
        return {
          ...prev,
          perGameProfiles: {
            ...prev.perGameProfiles,
            [gameId]: { ...cur, ...patch },
          },
        };
      });
    },
    []
  );

  const handleRemoveFromLibrary = useCallback(
    (gameId: string) => {
      setState((prev) => {
        const cur = prev.perGameProfiles[gameId];
        if (!cur) return prev;
        return {
          ...prev,
          perGameProfiles: {
            ...prev.perGameProfiles,
            [gameId]: { ...cur, hiddenFromLibrary: true },
          },
        };
      });
      setSelectedGameId(null);
      setSection('library');
      notify('NEXORA X-GAME', 'Game disembunyikan dari Library (aplikasi asli tidak di-uninstall).');
    },
    [notify]
  );

  const handleLaunchGame = useCallback(
    (game: PerGameBoosterProfile) => {
      const prevSnapshot = computeSessionSnapshot(settings);
      const prevGpId = loadActiveProfileId();
      const targetProfile = state.autoApplyPerGame ? game.boostProfile : state.activeProfile;
      const targetFocus = state.autoApplyPerGame ? game.gamingFocus : state.gamingFocusEnabled;

      if (state.autoApplyPerGame) {
        onUpdateSettings(resolveBoostSettingsForProfile(targetProfile, targetFocus));
        if (game.gamepadProfileId) {
          saveActiveProfileId(game.gamepadProfileId);
        }
      }

      const startedAtMs = Date.now();
      setState((prev) => ({
        ...prev,
        activeProfile: targetProfile,
        gameModeActive: true,
        activeSession: {
          gameId: game.gameId,
          name: game.name,
          sourceType: game.sourceType,
          startedAtMs,
          appliedProfile: targetProfile,
          previousSettings: prevSnapshot,
          previousGamepadProfileId: prevGpId,
        },
        perGameProfiles: {
          ...prev.perGameProfiles,
          [game.gameId]: { ...game, lastPlayedAtMs: startedAtMs },
        },
      }));

      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (game.sourceType === 'android') {
        if (bridge && typeof bridge.launchAndroidApp === 'function') {
          const launched = bridge.launchAndroidApp(game.targetRef);
          notify(
            'NEXORA X-GAME',
            launched
              ? `Meluncurkan ${game.name} dengan profil ${targetProfile}.`
              : `Tidak dapat membuka ${game.name} (${game.targetRef}). Pastikan aplikasi masih terpasang.`
          );
        } else {
          notify(
            'NEXORA X-GAME',
            `Sesi Smart Gaming dimulai untuk ${game.name}. Peluncuran package native aktif di Android APK.`
          );
        }
      } else if (game.sourceType === 'windows_runtime') {
        onLaunchApp?.('runtime');
        notify('NEXORA X-GAME', `Sesi dimulai untuk ${game.name}. Membuka Runtime Manager.`);
      } else {
        notify('NEXORA X-GAME', `Sesi Smart Gaming aktif untuk ${game.name}.`);
      }
    },
    [settings, state.autoApplyPerGame, state.activeProfile, state.gamingFocusEnabled, onUpdateSettings, onLaunchApp, notify]
  );

  const handleExitGame = useCallback(() => {
    const active = state.activeSession;
    if (!active) {
      setHudVisible(false);
      return;
    }
    const endedAtMs = Date.now();
    const durationSec = Math.max(1, Math.round((endedAtMs - active.startedAtMs) / 1000));

    if (state.autoRestoreOnExit) {
      onUpdateSettings(active.previousSettings);
      if (active.previousGamepadProfileId) {
        saveActiveProfileId(active.previousGamepadProfileId);
      }
    }

    setState((prev) => {
      const existing = prev.perGameProfiles[active.gameId];
      return {
        ...prev,
        gameModeActive: false,
        activeSession: null,
        perGameProfiles: existing
          ? {
              ...prev.perGameProfiles,
              [active.gameId]: {
                ...existing,
                lastPlayedAtMs: endedAtMs,
                totalPlaySeconds: existing.totalPlaySeconds + durationSec,
              },
            }
          : prev.perGameProfiles,
        recentSessions: [
          {
            gameId: active.gameId,
            name: active.name,
            sourceType: active.sourceType,
            startedAtMs: active.startedAtMs,
            endedAtMs,
            durationSec,
            appliedProfile: active.appliedProfile,
          },
          ...prev.recentSessions,
        ].slice(0, 30),
      };
    });

    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    bridge?.xgameReturnToNexora?.();
    notify(
      'NEXORA X-GAME',
      `Sesi ${active.name} selesai (${formatDuration(durationSec)}). Pengaturan NEXORA dipulihkan.`
    );
  }, [state.activeSession, state.autoRestoreOnExit, onUpdateSettings, notify]);

  const handleToggleNativeOverlay = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge || typeof bridge.xgameSetOverlayEnabled !== 'function') {
      setHudVisible((v) => !v);
      notify(
        'NEXORA X-GAME',
        'Overlay sistem Android aktif di APK (izin Display over other apps). Menggunakan In-App Overlay.'
      );
      return;
    }
    const next = !nativeOverlayRunning;
    const ok = bridge.xgameSetOverlayEnabled(next);
    if (ok) {
      setNativeOverlayRunning(next);
      notify(
        'NEXORA X-GAME',
        next ? 'Floating Assistant Overlay Android diaktifkan.' : 'Overlay Android dimatikan.'
      );
    } else {
      notify(
        'Izin Diperlukan',
        'Aktifkan izin "Display over other apps" untuk NEXORA di pengaturan Android.'
      );
    }
  }, [nativeOverlayRunning, notify]);

  const handleChangeBrightness = useCallback(
    (pct: number) => {
      patchState({ windowBrightnessPercent: pct });
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      bridge?.xgameSetWindowBrightnessPercent?.(pct);
    },
    [patchState]
  );

  const handleChangeVolume = useCallback((pct: number) => {
    setVolumePct(pct);
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    bridge?.xgameSetMediaVolumePercent?.(pct);
  }, []);

  const handleScreenshot = useCallback(async () => {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      notify('Screenshot', 'Gunakan kombinasi tombol layar perangkat (Power + Vol Down) di Android.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const video = document.createElement('video');
      video.srcObject = stream;
      await video.play();
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 1280;
      canvas.height = video.videoHeight || 720;
      const ctx = canvas.getContext('2d');
      ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
      stream.getTracks().forEach((t) => t.stop());
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `nexora-xgame-${Date.now()}.png`;
      a.click();
      notify('Screenshot', 'Tangkapan layar berhasil disimpan.');
    } catch {
      notify('Screenshot', 'Tangkapan layar dibatalkan atau izin tidak diberikan.');
    }
  }, [notify]);

  const handleToggleRecord = useCallback(async () => {
    if (isRecording && mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      return;
    }
    if (
      !navigator.mediaDevices ||
      typeof navigator.mediaDevices.getDisplayMedia !== 'function' ||
      typeof MediaRecorder === 'undefined'
    ) {
      notify('Screen Record', 'Gunakan perekam layar bawaan Android atau browser desktop modern.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      recordStreamRef.current = stream;
      recordChunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        const blob = new Blob(recordChunksRef.current, { type: 'video/webm' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `nexora-xgame-rec-${Date.now()}.webm`;
        a.click();
        URL.revokeObjectURL(url);
        stream.getTracks().forEach((t) => t.stop());
        setIsRecording(false);
        notify('Screen Record', 'Rekaman layar disimpan sebagai file .webm.');
      };
      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
      notify('Screen Record', 'Perekaman layar dimulai.');
    } catch {
      notify('Screen Record', 'Perekaman dibatalkan atau izin tidak tersedia.');
    }
  }, [isRecording, notify]);

  const handleOpenDnd = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge?.openSystemSettings?.('dnd')) {
      notify('Do Not Disturb', 'Membuka pengaturan izin DND Android.');
      return;
    }
    const nextDnd = !settings.dndEnabled;
    onUpdateSettings({ dndEnabled: nextDnd });
    notify(
      'Do Not Disturb',
      nextDnd
        ? 'Mode DND internal NEXORA diaktifkan (tidak mengubah notifikasi sistem Android).'
        : 'Mode DND internal NEXORA dinonaktifkan.'
    );
  }, [settings.dndEnabled, onUpdateSettings, notify]);

  const handleOpenWifiSettings = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge?.openSystemSettings?.('wifi')) {
      notify('Wi-Fi Settings', 'Buka pengaturan jaringan perangkat untuk mengubah Wi-Fi.');
    }
  }, [notify]);

  const handleMeasureLatency = useCallback(async () => {
    setMeasuringLatency(true);
    const res = await measureRealLatencyMs();
    setMeasuredRttMs(res.rttMs);
    setLatencySource(res.ok ? res.source : res.message || res.source);
    setMeasuringLatency(false);
  }, []);

  const handleResetPrefs = useCallback(() => {
    setState({ ...DEFAULT_GAME_BOOSTER_STATE, perGameProfiles: state.perGameProfiles });
    notify('NEXORA X-GAME', 'Preferensi X-GAME dikembalikan ke default.');
  }, [state.perGameProfiles, notify]);

  const activeDetailGame = selectedGameId ? state.perGameProfiles[selectedGameId] ?? null : null;
  const brightnessPct = state.windowBrightnessPercent ?? 100;

  return (
    <div
      className="nexora-booster-shell relative h-full w-full flex flex-col overflow-hidden text-slate-100 select-none"
      style={brightnessPct < 100 ? { filter: `brightness(${brightnessPct / 100})` } : undefined}
    >
      {/* Top Bar */}
      <header className="h-13 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-3 border-b border-purple-500/20 bg-[#07081a]/90">
        <XGameLogo />

        <div className="flex-1 max-w-md relative hidden sm:block">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              if (e.target.value.trim() && section !== 'dashboard' && section !== 'library') {
                setSection('library');
              }
            }}
            placeholder="Search games..."
            className="w-full rounded-full bg-[#0d1026]/90 border border-purple-500/30 pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-purple-400/70"
          />
        </div>

        <div className="flex items-center gap-1.5 relative">
          <button
            type="button"
            onClick={() => setShowAlertsPopover((v) => !v)}
            aria-label="Peringatan Perangkat"
            className="relative w-8 h-8 rounded-lg flex items-center justify-center border border-purple-500/25 bg-[#0c0e24] hover:bg-purple-900/40 text-slate-200 transition-colors"
          >
            <Bell className="w-4 h-4" />
            {warnings.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 text-[9.5px] font-bold text-white flex items-center justify-center">
                {warnings.length}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection('settings')}
            aria-label="Pengaturan X-GAME"
            className="w-8 h-8 rounded-lg flex items-center justify-center border border-purple-500/25 bg-[#0c0e24] hover:bg-purple-900/40 text-slate-200 transition-colors"
          >
            <Settings className="w-4 h-4" />
          </button>

          {showAlertsPopover && (
            <div className="absolute right-0 top-10 z-50 w-72 rounded-xl border border-purple-400/40 bg-[#080a1e]/98 p-3 shadow-2xl space-y-2">
              <div className="flex items-center justify-between text-xs font-bold text-white">
                <span>Peringatan Gaming</span>
                <button
                  type="button"
                  onClick={() => setShowAlertsPopover(false)}
                  className="text-[10.5px] text-purple-300 hover:text-white"
                >
                  Tutup
                </button>
              </div>
              {warnings.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-2">
                  Tidak ada peringatan baterai, suhu, atau memori saat ini.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {warnings.map((w) => (
                    <div
                      key={w.id}
                      className="rounded-lg bg-amber-500/10 border border-amber-400/30 p-2 text-[11px]"
                    >
                      <div className="font-semibold text-amber-200 flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                        {w.title}
                      </div>
                      <div className="text-slate-300 mt-0.5">{w.detail}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Body: Sidebar + Content */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Sidebar */}
        <aside className="nexora-booster-sidebar w-14 md:w-48 shrink-0 border-r flex flex-col justify-between p-2 md:p-2.5 overflow-y-auto">
          <nav className="space-y-1" aria-label="Navigasi NEXORA X-GAME">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id || (item.id === 'library' && section === 'detail');
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-xs font-semibold transition-all ${
                    active
                      ? 'nexora-booster-nav-active text-white'
                      : 'text-slate-300 hover:text-white hover:bg-purple-500/15 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="hidden md:inline truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Honest Device Summary Card (replaces fake Premium paywall) */}
          <div className="hidden md:block rounded-2xl border border-purple-500/30 bg-[#0b0d24]/90 p-3 space-y-2 mt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-purple-200">
              <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0" />
              <span>Smart Gaming Mode</span>
            </div>
            <div className="text-[10.5px] text-slate-400 leading-relaxed">
              Tanpa iklan &amp; tanpa root. Semua fitur berjalan memakai API Android resmi.
            </div>
            <button
              type="button"
              onClick={handleScanInstalled}
              className="w-full rounded-lg border border-purple-400/45 bg-purple-600/20 hover:bg-purple-600/35 py-1.5 text-[11px] font-semibold text-purple-100"
            >
              Scan Game Terpasang
            </button>
          </div>
        </aside>

        {/* Scrollable Content */}
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 select-text">
          {statusBanner && (
            <div className="mb-3 rounded-xl border border-sky-400/35 bg-sky-500/10 px-3 py-2 flex items-center justify-between gap-2 text-xs text-sky-100">
              <span className="truncate">{statusBanner}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                className="text-[10.5px] font-semibold text-sky-300 hover:text-white shrink-0"
              >
                Tutup
              </button>
            </div>
          )}

          {state.activeSession && (
            <div className="mb-3 rounded-xl border border-emerald-400/45 bg-emerald-500/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span className="font-bold text-white">Sesi Aktif: {state.activeSession.name}</span>
                <span className="text-emerald-200 tabular-nums">{formatDuration(sessionElapsedSec)}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setHudVisible(true)}
                  className="rounded-lg border border-purple-400/40 bg-purple-600/25 px-2.5 py-1 text-[11px] font-semibold text-white"
                >
                  Overlay
                </button>
                <button
                  type="button"
                  onClick={handleExitGame}
                  className="rounded-lg border border-emerald-300/50 bg-emerald-600/30 hover:bg-emerald-600/45 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  Stop &amp; Pulihkan
                </button>
              </div>
            </div>
          )}

          {section === 'dashboard' && (
            <div className="grid grid-cols-1 xl:grid-cols-12 gap-3.5">
              {/* Center Column */}
              <div className="xl:col-span-8 space-y-3.5 min-w-0">
                {/* Hero Banner + 4 Circular Arc Gauges */}
                <section className="nexora-xgame-hero relative rounded-2xl p-4 overflow-hidden">
                  {/* Lightweight cyber grid SVG */}
                  <svg
                    viewBox="0 0 400 180"
                    className="pointer-events-none absolute right-0 top-0 h-full w-2/3 opacity-25"
                    aria-hidden="true"
                  >
                    <defs>
                      <linearGradient id="xgame-grid-g" x1="0" y1="0" x2="1" y2="1">
                        <stop offset="0%" stopColor="#a855f7" />
                        <stop offset="100%" stopColor="#38bdf8" />
                      </linearGradient>
                    </defs>
                    <path
                      d="M40 180 L140 20 L220 20 L120 180 Z M180 180 L280 0 L390 0 L290 180 Z"
                      fill="url(#xgame-grid-g)"
                      opacity="0.22"
                    />
                    <path
                      d="M0 140 H400 M0 100 H400 M0 60 H400"
                      stroke="url(#xgame-grid-g)"
                      strokeWidth="0.6"
                      opacity="0.45"
                    />
                  </svg>
                  <div className="relative z-10 space-y-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h1 className="text-2xl sm:text-3xl font-black italic tracking-tight text-white">
                          NEXORA{' '}
                          <span className="bg-gradient-to-r from-purple-400 via-fuchsia-400 to-sky-400 bg-clip-text text-transparent">
                            X-GAME
                          </span>
                        </h1>
                        <p className="text-xs sm:text-sm font-medium text-slate-300">
                          Play Smooth. Win More.
                        </p>
                      </div>
                      <span className="rounded-lg border border-purple-400/35 bg-[#07091b]/75 px-2.5 py-1 text-[10.5px] font-semibold text-purple-200 flex items-center gap-1.5">
                        <Cpu className="w-3.5 h-3.5 text-sky-400" />
                        {telemetry.cpuArch || 'Web Preview'} · {telemetry.cpuCores ?? '?'} Cores
                      </span>
                    </div>

                    {/* 4 Arc Gauges */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      <ArcGauge
                        label="CPU"
                        valueText={
                          telemetry.cpuUsagePercent !== null
                            ? `${telemetry.cpuUsagePercent}%`
                            : 'N/A'
                        }
                        percent={telemetry.cpuUsagePercent}
                        colorFrom="#10b981"
                        colorTo="#34d399"
                        subLabel={telemetry.cpuCores ? `${telemetry.cpuCores} Cores` : 'Restricted'}
                        sparkValues={history.map(() => telemetry.cpuUsagePercent)}
                      />
                      <ArcGauge
                        label="RAM"
                        valueText={
                          telemetry.ramUsagePercent !== null
                            ? `${telemetry.ramUsagePercent}%`
                            : 'N/A'
                        }
                        percent={telemetry.ramUsagePercent}
                        colorFrom="#9333ea"
                        colorTo="#c084fc"
                        subLabel={telemetry.source === 'android_native' ? 'Android' : 'JS Heap'}
                        sparkValues={history.map((h) => h.ramPercent)}
                      />
                      <ArcGauge
                        label="Battery"
                        valueText={
                          telemetry.batteryPercent !== null
                            ? `${telemetry.batteryPercent}%`
                            : 'N/A'
                        }
                        percent={telemetry.batteryPercent}
                        colorFrom="#2563eb"
                        colorTo="#38bdf8"
                        subLabel={telemetry.batteryCharging ? 'Charging' : 'Baterai'}
                        sparkValues={history.map(() => telemetry.batteryPercent)}
                      />
                      <ArcGauge
                        label="UI FPS"
                        valueText={telemetry.uiFps !== null ? `${telemetry.uiFps}` : 'N/A'}
                        percent={
                          telemetry.uiFps !== null ? Math.min(100, (telemetry.uiFps / 120) * 100) : null
                        }
                        colorFrom="#10b981"
                        colorTo="#38bdf8"
                        subLabel={telemetry.gameFps !== null ? `Game ${telemetry.gameFps}` : 'Game: N/A'}
                        sparkValues={history.map((h) => h.uiFps)}
                        sparkVariant="bars"
                      />
                    </div>
                  </div>
                </section>

                {/* Game Library Preview */}
                <section className="nexora-booster-panel rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Gamepad2 className="w-4 h-4 text-purple-400" />
                      Game Library
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('library')}
                      className="text-xs font-semibold text-sky-300 hover:text-white"
                    >
                      Lihat Semua →
                    </button>
                  </div>

                  {visibleGames.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-purple-500/35 bg-[#06081a]/70 p-5 flex flex-col sm:flex-row items-center justify-between gap-3">
                      <div className="space-y-0.5 text-center sm:text-left">
                        <div className="text-xs font-bold text-white">
                          Belum ada game terdeteksi
                        </div>
                        <p className="text-[11px] text-slate-400">
                          Pindai game Android via PackageManager atau tambahkan game secara manual.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleScanInstalled}
                          disabled={isScanning}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/45 bg-purple-600/20 hover:bg-purple-600/35 px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <ScanSearch className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                          Scan Game
                        </button>
                        <button
                          type="button"
                          onClick={() => setSection('library')}
                          className="nexora-xgame-cta inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          Tambah
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {visibleGames.slice(0, 4).map((game) => (
                        <div
                          key={game.gameId}
                          className="rounded-xl border border-purple-500/25 bg-[#080a1f]/90 p-2 flex flex-col gap-2 hover:border-purple-400/60 transition-colors"
                        >
                          <div className="relative">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedGameId(game.gameId);
                                setSection('detail');
                              }}
                              className="block w-full rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400"
                            >
                              <GameCoverArt
                                name={game.name}
                                iconDataUrl={game.iconDataUrl}
                                coverGradient={game.coverGradient}
                                sourceType={game.sourceType}
                                className="h-20 w-full"
                              />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(game.gameId)}
                              aria-label="Toggle favorit"
                              className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/55 hover:bg-black/80"
                            >
                              <Heart
                                className={`w-3 h-3 ${
                                  game.isFavorite ? 'fill-pink-500 text-pink-400' : 'text-slate-200'
                                }`}
                              />
                            </button>
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-white truncate">{game.name}</div>
                            <div className="text-[10px] text-emerald-400 flex items-center gap-1 mt-0.5">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              {game.autoDetected ? 'Terinstal' : 'Tersimpan'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleLaunchGame(game)}
                            className="nexora-xgame-cta w-full inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-[11px] font-bold text-white"
                          >
                            <Play className="w-3 h-3 fill-white" />
                            Play
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Recently Played Strip */}
                <section className="nexora-booster-panel rounded-2xl p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Clock className="w-4 h-4 text-sky-400" />
                      Recently Played
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('statistics')}
                      className="text-xs font-semibold text-sky-300 hover:text-white"
                    >
                      Lihat Riwayat →
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    {recentlyPlayedGames.map((game) => (
                      <button
                        key={game.gameId}
                        type="button"
                        title={`Mainkan ${game.name}`}
                        onClick={() => {
                          setSelectedGameId(game.gameId);
                          setSection('detail');
                        }}
                        className="group relative rounded-xl p-0.5 bg-gradient-to-br from-purple-500/40 to-sky-500/40 hover:from-purple-400 hover:to-sky-400 transition-colors"
                      >
                        <GameCoverArt
                          name={game.name}
                          iconDataUrl={game.iconDataUrl}
                          coverGradient={game.coverGradient}
                          square
                          className="w-14 h-14"
                        />
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSection('library')}
                      aria-label="Tambah game"
                      className="w-15 h-15 rounded-xl border border-dashed border-purple-400/45 bg-[#090b22] hover:bg-purple-900/30 flex items-center justify-center text-purple-200 transition-colors"
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                  </div>
                </section>
              </div>

              {/* Right Column */}
              <div className="xl:col-span-4 space-y-3.5 min-w-0">
                {/* Performance Mode */}
                <section className="nexora-booster-panel rounded-2xl p-3.5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Zap className="w-4 h-4 text-purple-400" />
                      Performance Mode
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('performance')}
                      className="text-xs text-slate-400 hover:text-white"
                      aria-label="Detail monitor performa"
                    >
                      Monitor →
                    </button>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {BOOST_PROFILES.map((p) => {
                      const active = state.activeProfile === p.id;
                      const Icon =
                        p.id === 'power-saver'
                          ? Leaf
                          : p.id === 'max-performance'
                            ? Rocket
                            : Scale;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => patchState({ activeProfile: p.id })}
                          className={`rounded-xl px-1.5 py-3 flex flex-col items-center justify-center gap-1 border text-center transition-all ${
                            active
                              ? 'nexora-booster-profile-active text-white'
                              : 'border-purple-500/20 bg-[#080a1f]/80 text-slate-300 hover:border-purple-400/45'
                          }`}
                        >
                          <Icon
                            className={`w-5 h-5 ${
                              p.id === 'power-saver'
                                ? 'text-emerald-400'
                                : p.id === 'max-performance'
                                  ? 'text-sky-300'
                                  : 'text-purple-300'
                            }`}
                          />
                          <span className="text-[11px] font-bold">{p.xgameShort || p.label}</span>
                          <span className="text-[9.5px] text-slate-400 leading-tight">
                            {p.xgameSubtitle || ''}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <button
                    type="button"
                    onClick={() => void handleActivateProfile()}
                    disabled={boostStatus === 'boosting'}
                    className="nexora-xgame-cta w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-extrabold text-white disabled:opacity-70"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    {boostStatus === 'boosting'
                      ? 'Mengaktifkan...'
                      : boostStatus === 'optimized'
                        ? 'Mode Aktif ✓'
                        : 'Aktifkan Mode'}
                  </button>
                </section>

                {/* Quick Tools */}
                <section className="nexora-booster-panel rounded-2xl p-3.5 space-y-2.5">
                  <h2 className="text-sm font-bold text-white flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-sky-400" />
                    Quick Tools
                  </h2>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      {
                        label: 'Floating Panel',
                        icon: Layers,
                        color: 'text-sky-400',
                        onClick: () => setHudVisible((v) => !v),
                      },
                      {
                        label: 'Screenshot',
                        icon: Camera,
                        color: 'text-indigo-300',
                        onClick: () => void handleScreenshot(),
                      },
                      {
                        label: isRecording ? 'Stop Rekam' : 'Record Screen',
                        icon: Video,
                        color: isRecording ? 'text-rose-400' : 'text-purple-400',
                        onClick: () => void handleToggleRecord(),
                      },
                      {
                        label: 'Do Not Disturb',
                        icon: Moon,
                        color: 'text-indigo-300',
                        onClick: handleOpenDnd,
                      },
                      {
                        label: 'Clear Cache',
                        icon: Trash2,
                        color: 'text-purple-300',
                        onClick: () => {
                          const msg = onOptimizeMemory();
                          notify('NEXORA X-GAME', msg);
                        },
                      },
                      {
                        label: 'Scan Game',
                        icon: ScanSearch,
                        color: 'text-sky-300',
                        onClick: handleScanInstalled,
                      },
                    ].map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.label}
                          type="button"
                          onClick={tool.onClick}
                          className="rounded-xl border border-purple-500/20 bg-[#080a1f]/85 hover:bg-purple-900/35 hover:border-purple-400/50 py-2.5 px-1.5 flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
                        >
                          <Icon className={`w-4.5 h-4.5 ${tool.color}`} />
                          <span className="text-[10px] font-semibold text-slate-200 leading-tight">
                            {tool.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* Gaming Statistics Card */}
                <section className="nexora-booster-panel rounded-2xl p-3.5 space-y-3 overflow-hidden relative">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <Trophy className="w-4 h-4 text-purple-400" />
                      Gaming Statistics
                    </h2>
                    <select
                      value={statsRange}
                      onChange={(e) => setStatsRange(e.target.value as StatsTimeRange)}
                      aria-label="Filter statistik"
                      className="rounded-lg bg-[#07091b] border border-purple-500/30 px-2 py-1 text-[10px] text-slate-200 focus:outline-none focus:ring-1 focus:ring-purple-400"
                    >
                      <option value="7d">7 Hari Terakhir</option>
                      <option value="30d">30 Hari Terakhir</option>
                      <option value="all">Semua</option>
                    </select>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <div className="flex items-center gap-2">
                      <Gamepad2 className="w-4.5 h-4.5 text-sky-400 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white tabular-nums">
                          {dashboardStats.totalGames}
                        </div>
                        <div className="text-[9.5px] text-slate-400">Game</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4.5 h-4.5 text-indigo-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-xs font-black text-white tabular-nums truncate">
                          {formatDuration(dashboardStats.totalPlaySeconds)}
                        </div>
                        <div className="text-[9.5px] text-slate-400">Waktu Main</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4.5 h-4.5 text-amber-300 shrink-0" />
                      <div className="min-w-0">
                        <div className="text-sm font-black text-white tabular-nums">
                          {dashboardStats.totalSessions}
                        </div>
                        <div className="text-[9.5px] text-slate-400">Sesi</div>
                      </div>
                    </div>
                  </div>
                  <div className="nexora-xgame-rgb-line h-1 w-full rounded-full opacity-75" aria-hidden="true" />
                </section>
              </div>
            </div>
          )}

          {section === 'library' && (
            <XGameLibraryView
              games={Object.values(state.perGameProfiles)}
              searchQuery={searchQuery}
              isScanning={isScanning}
              onScanInstalled={handleScanInstalled}
              onToggleFavorite={handleToggleFavorite}
              onLaunchGame={handleLaunchGame}
              onSelectDetail={(id) => {
                setSelectedGameId(id);
                setSection('detail');
              }}
              onAddManualGame={handleAddManualGame}
              onNotify={notify}
            />
          )}

          {section === 'detail' && activeDetailGame && (
            <XGameDetailView
              game={activeDetailGame}
              gamepadProfiles={gamepadProfiles}
              onBack={() => setSection('library')}
              onLaunchGame={handleLaunchGame}
              onToggleFavorite={handleToggleFavorite}
              onUpdateGame={handleUpdateGame}
              onRemoveFromLibrary={handleRemoveFromLibrary}
            />
          )}

          {section === 'performance' && (
            <XGameMonitorView telemetry={telemetry} history={history} />
          )}

          {section === 'assistant' && (
            <XGameAssistantView
              telemetry={telemetry}
              hudVisible={hudVisible}
              nativeOverlayRunning={nativeOverlayRunning}
              brightnessPct={brightnessPct}
              volumePct={volumePct}
              isRecording={isRecording}
              onToggleHud={() => setHudVisible((v) => !v)}
              onToggleNativeOverlay={handleToggleNativeOverlay}
              onChangeBrightness={handleChangeBrightness}
              onChangeVolume={handleChangeVolume}
              onScreenshot={() => void handleScreenshot()}
              onToggleRecord={() => void handleToggleRecord()}
              onOpenDnd={handleOpenDnd}
              onExitGame={handleExitGame}
              onOpenKeymapper={onLaunchApp ? () => onLaunchApp('keymapper') : undefined}
              onNotify={notify}
            />
          )}

          {section === 'network' && (
            <XGameNetworkView
              telemetry={telemetry}
              measuredRttMs={measuredRttMs}
              latencySource={latencySource}
              measuringLatency={measuringLatency}
              onMeasureLatency={() => void handleMeasureLatency()}
              onOpenWifiSettings={handleOpenWifiSettings}
            />
          )}

          {section === 'statistics' && (
            <XGameStatsView
              state={state}
              range={statsRange}
              onChangeRange={setStatsRange}
            />
          )}

          {section === 'settings' && (
            <XGameSettingsView
              state={state}
              warnings={warnings}
              onPatchState={patchState}
              onResetPrefs={handleResetPrefs}
              onLaunchDesktopApp={onLaunchApp}
              onOpenSettings={onOpenSettings}
            />
          )}
        </main>
      </div>

      {/* Bottom Status Bar */}
      <footer className="nexora-booster-status-bar h-9 shrink-0 px-3 sm:px-4 flex items-center justify-between gap-2 text-[11px] text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 h-4 rounded bg-gradient-to-br from-purple-600 to-sky-500 flex items-center justify-center text-[9px] font-black text-white shrink-0">
            X
          </span>
          <span className="font-bold text-white shrink-0">NEXORA X-GAME</span>
          <span className="text-slate-500">|</span>
          <span className="truncate text-slate-300">
            {state.activeSession
              ? `Bermain: ${state.activeSession.name}`
              : 'Siap untuk bermain!'}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <span
            className={`inline-flex items-center gap-1 font-semibold ${
              telemetry.networkOnline ? 'text-emerald-400' : 'text-rose-400'
            }`}
          >
            {telemetry.networkOnline ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
            {telemetry.networkOnline ? 'Online' : 'Offline'}
          </span>
          <span className="hidden sm:inline text-slate-500">|</span>
          <span className="hidden sm:inline-flex items-center gap-1 text-slate-300">
            <BatteryCharging className="w-3.5 h-3.5 text-sky-400" />
            Android 10+
          </span>
          <span className="hidden md:inline text-slate-500">|</span>
          <span className="hidden md:inline-flex items-center gap-1 text-slate-300">
            <MemoryStick className="w-3.5 h-3.5 text-purple-300" />
            {telemetry.cpuArch || 'Web Preview'}
          </span>
          <span className="hidden lg:inline-flex items-center gap-1 text-slate-400">
            <Gauge className="w-3.5 h-3.5 text-indigo-300" />
            {BOOST_PROFILES.find((p) => p.id === state.activeProfile)?.xgameShort || 'Balanced'}
          </span>
        </div>
      </footer>

      {/* Draggable In-App Floating Assistant Overlay */}
      <XGameFloatingHud
        visible={hudVisible}
        onClose={() => setHudVisible(false)}
        telemetry={telemetry}
        activeGameName={state.activeSession?.name ?? null}
        brightnessPct={brightnessPct}
        onChangeBrightness={handleChangeBrightness}
        volumePct={volumePct}
        onChangeVolume={handleChangeVolume}
        isRecording={isRecording}
        onScreenshot={() => void handleScreenshot()}
        onToggleRecord={() => void handleToggleRecord()}
        onOpenDnd={handleOpenDnd}
        onExitGame={handleExitGame}
      />
    </div>
  );
}
