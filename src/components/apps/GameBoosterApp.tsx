import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Battery,
  BatteryCharging,
  Camera,
  Check,
  ChevronRight,
  Cpu,
  Crown,
  Download,
  ExternalLink,
  Gamepad2,
  Gauge,
  Info,
  Layers,
  Leaf,
  Lock,
  Monitor,
  Play,
  Power,
  RefreshCw,
  Rocket,
  Search,
  Settings,
  ShieldAlert,
  Sliders,
  Square,
  Thermometer,
  Trash2,
  Video,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { DesktopSettings } from '../../data/types';
import {
  loadActiveProfileId,
  loadGamepadProfiles,
  saveActiveProfileId,
  type ConnectedGamepadInfo,
} from '../../utils/gamepadEngine';
import {
  BOOST_PROFILES,
  computeSessionSnapshot,
  formatBytesMb,
  formatDuration,
  formatTempC,
  loadGameBoosterState,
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
  type VerificationBadge,
} from '../../utils/gameBoosterEngine';
import { parseNativeGamepadsJson } from '../../utils/gamepadEngine';
import { GamepadMapperApp } from './GamepadMapperApp';

type BoosterSection =
  | 'booster'
  | 'games'
  | 'controller'
  | 'mapping'
  | 'performance'
  | 'settings'
  | 'power';

interface GameBoosterAppProps {
  settings: DesktopSettings;
  batteryPercent: number | null;
  batteryCharging: boolean | null;
  wallpaperSrc?: string;
  onUpdateSettings: (patch: Partial<DesktopSettings>) => void;
  onOptimizeMemory: () => string;
  onLockScreen: () => void;
  onNotify: (title: string, message: string) => void;
}

interface DiscoveredGame {
  id: string;
  name: string;
  sourceType: 'android' | 'windows_runtime' | 'custom';
  targetRef: string;
  subtitle: string;
}

const SIDEBAR_ITEMS: Array<{ id: BoosterSection; label: string; icon: typeof Rocket }> = [
  { id: 'booster', label: 'Game Booster', icon: Rocket },
  { id: 'games', label: 'Game Center', icon: Gamepad2 },
  { id: 'controller', label: 'Controller', icon: Sliders },
  { id: 'mapping', label: 'Game Mapping', icon: Layers },
  { id: 'performance', label: 'Performance', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'power', label: 'Power', icon: Power },
];

const BADGE_STYLE: Record<VerificationBadge, string> = {
  PASS: 'text-emerald-300',
  'BUILD PASS': 'text-sky-300',
  WARNING: 'text-amber-300',
  'NOT SUPPORTED': 'text-rose-300',
};

function SparklineChart({
  points,
  valueKey,
  maxVal,
  stroke = '#ef4444',
  emptyLabel,
}: {
  points: BoostHistoryPoint[];
  valueKey: 'uiFps' | 'ramPercent';
  maxVal: number;
  stroke?: string;
  emptyLabel: string;
}) {
  const valid = points
    .map((p, idx) => ({ idx, v: p[valueKey] }))
    .filter((item): item is { idx: number; v: number } => item.v !== null && Number.isFinite(item.v));

  if (valid.length < 2) {
    return (
      <div className="h-24 w-full flex items-center justify-center rounded-lg border border-red-500/15 bg-black/30 text-[11px] text-slate-400">
        {emptyLabel}
      </div>
    );
  }

  const width = 260;
  const height = 84;
  const padX = 6;
  const padY = 8;
  const usableW = width - padX * 2;
  const usableH = height - padY * 2;
  const stepX = valid.length > 1 ? usableW / (valid.length - 1) : usableW;
  const denom = Math.max(1, maxVal);

  const coords = valid.map((pt, i) => {
    const x = padX + i * stepX;
    const clamped = Math.max(0, Math.min(denom, pt.v));
    const y = padY + usableH - (clamped / denom) * usableH;
    return { x, y, v: pt.v };
  });

  const linePath = coords
    .map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${height - padY} L ${coords[0].x.toFixed(1)} ${height - padY} Z`;
  const gradId = `gb-grad-${valueKey}`;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full h-24 overflow-visible"
      role="img"
      aria-label={valueKey === 'uiFps' ? 'Grafik UI FPS real-time' : 'Grafik penggunaan memori real-time'}
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.45" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      <line x1={padX} y1={height / 2} x2={width - padX} y2={height / 2} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={linePath} fill="none" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
      {coords.slice(-1).map((c) => (
        <circle key="last" cx={c.x} cy={c.y} r="3.6" fill="#fecaca" stroke={stroke} strokeWidth="1.5" />
      ))}
    </svg>
  );
}

function CrimsonToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 ${
        checked
          ? 'bg-red-600 border-red-400/70'
          : 'bg-zinc-900 border-white/20'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-5.5' : 'translate-x-1'
        }`}
      />
    </button>
  );
}

export function GameBoosterApp({
  settings,
  batteryPercent,
  batteryCharging,
  wallpaperSrc,
  onUpdateSettings,
  onOptimizeMemory,
  onLockScreen,
  onNotify,
}: GameBoosterAppProps) {
  const [section, setSection] = useState<BoosterSection>('booster');
  const [state, setState] = useState<GameBoosterState>(() => loadGameBoosterState());
  const [boostStatus, setBoostStatus] = useState<BoostActionStatus>('idle');
  const [telemetry, setTelemetry] = useState<GameBoosterTelemetry | null>(null);
  const [history, setHistory] = useState<BoostHistoryPoint[]>([]);
  const [controllers, setControllers] = useState<ConnectedGamepadInfo[]>([]);
  const [statusToast, setStatusToast] = useState<{
    kind: 'info' | 'success' | 'warning' | 'error';
    text: string;
  } | null>({
    kind: 'success',
    text: 'Game Booster siap digunakan. Tekan BOOST untuk menjalankan optimasi aman Nexora.',
  });
  const [showFloatingHud, setShowFloatingHud] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [recordSeconds, setRecordSeconds] = useState(0);
  const [sessionSeconds, setSessionSeconds] = useState(0);
  const [gameSearch, setGameSearch] = useState('');
  const [customGameName, setCustomGameName] = useState('');
  const [showProfileInfo, setShowProfileInfo] = useState(false);
  const [discoveredAndroidApps, setDiscoveredAndroidApps] = useState<DiscoveredGame[]>([]);
  const [discoveredWinApps, setDiscoveredWinApps] = useState<DiscoveredGame[]>([]);

  const uiFpsRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  const gamepadProfiles = useMemo(() => loadGamepadProfiles(), []);

  const persistState = useCallback((updater: (prev: GameBoosterState) => GameBoosterState) => {
    setState((prev) => {
      const next = updater(prev);
      saveGameBoosterState(next);
      return next;
    });
  }, []);

  const showToast = useCallback(
    (kind: 'info' | 'success' | 'warning' | 'error', text: string) => {
      setStatusToast({ kind, text });
    },
    []
  );

  // Measure genuine Nexora UI requestAnimationFrame FPS (never claimed as external game FPS)
  useEffect(() => {
    let rafId = 0;
    let frames = 0;
    let lastWindow = performance.now();
    const tick = (now: number) => {
      frames += 1;
      const elapsed = now - lastWindow;
      if (elapsed >= 1000) {
        uiFpsRef.current = Math.max(1, Math.min(240, Math.round((frames * 1000) / elapsed)));
        frames = 0;
        lastWindow = now;
      }
      rafId = window.requestAnimationFrame(tick);
    };
    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  // Poll real telemetry every 2s
  const refreshTelemetry = useCallback(async () => {
    const sample = await sampleGameBoosterTelemetry({
      uiFps: uiFpsRef.current,
      batteryFallback: { percent: batteryPercent, charging: batteryCharging },
    });
    setTelemetry(sample);
    setHistory((prev) => [
      ...prev.slice(-23),
      {
        ts: sample.sampledAtMs,
        uiFps: sample.uiFps,
        ramPercent: sample.ramUsagePercent,
        batteryTempC: sample.batteryTempC,
      },
    ]);
  }, [batteryPercent, batteryCharging]);

  useEffect(() => {
    void refreshTelemetry();
    const id = window.setInterval(() => {
      void refreshTelemetry();
    }, 2000);
    return () => window.clearInterval(id);
  }, [refreshTelemetry]);

  // Discover real controllers (Android InputDevice + Web Gamepad API)
  const scanControllers = useCallback(() => {
    const found: ConnectedGamepadInfo[] = [];
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.getConnectedGamepadsJson === 'function') {
      found.push(...parseNativeGamepadsJson(bridge.getConnectedGamepadsJson()));
    }
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      try {
        for (const pad of navigator.getGamepads()) {
          if (!pad || !pad.connected) continue;
          found.push({
            id: `web-${pad.index}-${pad.id}`,
            name: pad.id || `Controller #${pad.index + 1}`,
            vendorId: null,
            productId: null,
            modelFamily: pad.id || 'Gamepad',
            glyphLayout: /sony|dualsense|dualshock|ps4|ps5/i.test(pad.id) ? 'playstation' : 'xbox',
            connectionType: 'Web Gamepad API',
            batteryPercent: null,
            connected: true,
            source: 'web_gamepad',
          });
        }
      } catch {
        // sandboxed frames may restrict navigator.getGamepads
      }
    }
    setControllers(found);
  }, []);

  useEffect(() => {
    scanControllers();
    const onChange = () => scanControllers();
    window.addEventListener('gamepadconnected', onChange);
    window.addEventListener('gamepaddisconnected', onChange);
    window.addEventListener('nexora:gamepad-event', onChange);
    return () => {
      window.removeEventListener('gamepadconnected', onChange);
      window.removeEventListener('gamepaddisconnected', onChange);
      window.removeEventListener('nexora:gamepad-event', onChange);
    };
  }, [scanControllers]);

  // Discover real Android apps & PC runtime apps when available through bridge
  useEffect(() => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.getInstalledAndroidAppsJson === 'function') {
      try {
        const list = JSON.parse(bridge.getInstalledAndroidAppsJson()) as Array<{
          packageName: string;
          label: string;
          category?: string;
        }>;
        if (Array.isArray(list)) {
          setDiscoveredAndroidApps(
            list.map((a) => ({
              id: `android:${a.packageName}`,
              name: a.label || a.packageName,
              sourceType: 'android',
              targetRef: a.packageName,
              subtitle: a.category ? `Android · ${a.category}` : a.packageName,
            }))
          );
        }
      } catch {
        setDiscoveredAndroidApps([]);
      }
    }
    if (bridge && typeof bridge.getInstalledWindowsAppsJson === 'function') {
      try {
        const list = JSON.parse(bridge.getInstalledWindowsAppsJson()) as Array<{
          id?: string;
          name?: string;
          exePath?: string;
        }>;
        if (Array.isArray(list)) {
          setDiscoveredWinApps(
            list
              .filter((w) => w.exePath)
              .map((w) => ({
                id: `win:${w.id || w.exePath}`,
                name: w.name || w.exePath || 'Windows App',
                sourceType: 'windows_runtime',
                targetRef: w.exePath || '',
                subtitle: `PC Runtime · ${w.exePath}`,
              }))
          );
        }
      } catch {
        setDiscoveredWinApps([]);
      }
    }
  }, []);

  // Track active recording & game session elapsed time
  useEffect(() => {
    if (!isRecording) {
      setRecordSeconds(0);
      return;
    }
    const id = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [isRecording]);

  useEffect(() => {
    if (!state.activeSession) {
      setSessionSeconds(0);
      return;
    }
    const update = () => {
      setSessionSeconds(Math.max(0, Math.floor((Date.now() - state.activeSession!.startedAtMs) / 1000)));
    };
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, [state.activeSession]);

  // Cleanup recording stream on unmount
  useEffect(() => {
    return () => {
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const openAndroidSetting = useCallback(
    (target: 'dnd' | 'display' | 'apps' | 'wifi' | 'battery', label: string) => {
      const bridge = window.NexoraAndroidBridge;
      if (bridge && typeof bridge.openSystemSettings === 'function') {
        const ok = bridge.openSystemSettings(target);
        if (ok) {
          showToast('info', `Membuka pengaturan ${label} Android...`);
          return;
        }
      }
      showToast(
        'warning',
        `Shortcut pengaturan ${label} hanya tersedia di APK Android native. Di Web Preview, buka pengaturan perangkat secara manual.`
      );
    },
    [showToast]
  );

  const handleSelectProfile = useCallback(
    (profileId: BoostProfileId) => {
      persistState((prev) => ({ ...prev, activeProfile: profileId }));
      const patch = resolveBoostSettingsForProfile(profileId, state.gamingFocusEnabled);
      onUpdateSettings(patch);
      const meta = BOOST_PROFILES.find((p) => p.id === profileId) ?? BOOST_PROFILES[1];
      showToast('info', `Profil diubah ke ${meta.label}. ${meta.honestNote}`);
    },
    [onUpdateSettings, persistState, showToast, state.gamingFocusEnabled]
  );

  const handleToggleGameMode = useCallback(
    (enabled: boolean) => {
      persistState((prev) => ({ ...prev, gameModeActive: enabled }));
      const patch = enabled
        ? resolveBoostSettingsForProfile(state.activeProfile, state.gamingFocusEnabled)
        : {
            powerSaverUi: false,
            animationsEnabled: true,
            animationQuality: 'standard' as const,
            parallaxEnabled: true,
            transparencyEffects: true,
            dndEnabled: false,
          };
      onUpdateSettings(patch);
      showToast(
        enabled ? 'success' : 'info',
        enabled
          ? `Mode Game Aktif dengan profil ${BOOST_PROFILES.find((p) => p.id === state.activeProfile)?.label ?? 'Seimbang'}.`
          : 'Mode Game dinonaktifkan. Pengaturan visual Nexora dikembalikan.'
      );
    },
    [onUpdateSettings, persistState, showToast, state.activeProfile, state.gamingFocusEnabled]
  );

  const handleToggleGamingFocus = useCallback(
    (enabled: boolean) => {
      persistState((prev) => ({ ...prev, gamingFocusEnabled: enabled }));
      onUpdateSettings({
        dndEnabled: enabled,
        animationsEnabled: !enabled,
      });
      showToast(
        enabled ? 'success' : 'info',
        enabled
          ? 'Gaming Focus internal aktif (notifikasi & animasi Nexora dikurangi). Untuk DND sistem, gunakan shortcut Pengaturan DND Android.'
          : 'Gaming Focus internal dinonaktifkan.'
      );
    },
    [onUpdateSettings, persistState, showToast]
  );

  const handleBoost = useCallback(async () => {
    if (boostStatus === 'boosting') return;
    setBoostStatus('boosting');
    showToast('info', 'Memeriksa kondisi perangkat dan menjalankan optimasi aman Nexora...');

    try {
      const currentTelemetry = await sampleGameBoosterTelemetry({
        uiFps: uiFpsRef.current,
        batteryFallback: { percent: batteryPercent, charging: batteryCharging },
      });
      setTelemetry(currentTelemetry);
      // Brief intentional beat so users perceive the real checks before settling
      await new Promise((r) => window.setTimeout(r, 380));

      const result = await runSafeBoostSequence({
        profile: state.activeProfile,
        gamingFocus: state.gamingFocusEnabled,
        clearRam: state.clearRamOnBoost,
        connectedControllers: controllers.length,
        activeGameName: state.activeSession?.name ?? null,
        telemetryBefore: currentTelemetry,
        onOptimizeUiMemory: onOptimizeMemory,
        onApplySettings: onUpdateSettings,
      });

      const afterTelemetry = await sampleGameBoosterTelemetry({
        uiFps: uiFpsRef.current,
        batteryFallback: { percent: batteryPercent, charging: batteryCharging },
      });
      setTelemetry(afterTelemetry);
      setHistory((prev) => [
        ...prev.slice(-23),
        {
          ts: afterTelemetry.sampledAtMs,
          uiFps: afterTelemetry.uiFps,
          ramPercent: afterTelemetry.ramUsagePercent,
          batteryTempC: afterTelemetry.batteryTempC,
        },
      ]);

      persistState((prev) => ({
        ...prev,
        gameModeActive: result.status === 'optimized' ? true : prev.gameModeActive,
        lastBoostResult: result,
      }));
      setBoostStatus(result.status);
      showToast(result.status === 'optimized' ? 'success' : 'error', result.summary);
      if (!state.gamingFocusEnabled) {
        onNotify(
          result.status === 'optimized' ? 'Game Booster' : 'Game Booster Error',
          result.summary
        );
      }
      window.setTimeout(() => {
        setBoostStatus((prev) => (prev === 'optimized' ? 'idle' : prev));
      }, 4500);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Terjadi kesalahan saat optimasi.';
      setBoostStatus('error');
      showToast('error', msg);
    }
  }, [
    batteryCharging,
    batteryPercent,
    boostStatus,
    controllers.length,
    onNotify,
    onOptimizeMemory,
    onUpdateSettings,
    persistState,
    showToast,
    state.activeProfile,
    state.activeSession?.name,
    state.clearRamOnBoost,
    state.gamingFocusEnabled,
  ]);

  const handleClearRamNow = useCallback(async () => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.optimizeNexoraMemoryJson === 'function') {
      try {
        const res = JSON.parse(bridge.optimizeNexoraMemoryJson()) as {
          message?: string;
          freedHintBytes?: number;
        };
        const delta =
          typeof res.freedHintBytes === 'number' && res.freedHintBytes > 0
            ? ` (Delta bebas: ${formatBytesMb(res.freedHintBytes)})`
            : '';
        showToast('success', `${res.message || 'Cache internal Nexora dibersihkan.'}${delta}`);
      } catch {
        showToast('error', 'Gagal membersihkan cache internal melalui bridge Android.');
      }
    } else {
      const msg = onOptimizeMemory();
      showToast('success', `${msg} (Browser tidak mengizinkan pembersihan RAM aplikasi lain).`);
    }
    await refreshTelemetry();
  }, [onOptimizeMemory, refreshTelemetry, showToast]);

  const handleScreenshot = useCallback(async () => {
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === 'function'
    ) {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: false,
        });
        const video = document.createElement('video');
        video.srcObject = stream;
        await video.play();
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth || 1280;
        canvas.height = video.videoHeight || 720;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(video, 0, 0, canvas.width, canvas.height);
        stream.getTracks().forEach((t) => t.stop());
        const url = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = url;
        link.download = `nexora-screenshot-${Date.now()}.png`;
        link.click();
        showToast('success', 'Screenshot berhasil diambil dan diunduh sebagai PNG.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Izin dibatalkan.';
        showToast('warning', `Screenshot dibatalkan atau tidak diizinkan: ${msg}`);
      }
      return;
    }
    showToast(
      'warning',
      'Capture screenshot memerlukan izin layar browser (getDisplayMedia) atau tombol Power + Volume Down pada Android.'
    );
  }, [showToast]);

  const stopRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    setIsRecording(false);
  }, []);

  const handleToggleRecord = useCallback(async () => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (
      typeof navigator !== 'undefined' &&
      navigator.mediaDevices &&
      typeof navigator.mediaDevices.getDisplayMedia === 'function' &&
      typeof MediaRecorder !== 'undefined'
    ) {
      try {
        const stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        mediaStreamRef.current = stream;
        recordedChunksRef.current = [];
        const recorder = new MediaRecorder(stream);
        mediaRecorderRef.current = recorder;
        recorder.ondataavailable = (ev) => {
          if (ev.data.size > 0) recordedChunksRef.current.push(ev.data);
        };
        recorder.onstop = () => {
          const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
          if (blob.size > 0) {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `nexora-recording-${Date.now()}.webm`;
            a.click();
            window.setTimeout(() => URL.revokeObjectURL(url), 4000);
            showToast('success', 'Rekaman layar selesai dan disimpan sebagai .webm.');
          }
          setIsRecording(false);
        };
        stream.getVideoTracks()[0]?.addEventListener('ended', () => {
          stopRecording();
        });
        recorder.start();
        setIsRecording(true);
        showToast('info', 'Perekaman layar aktif dengan persetujuan pengguna. Klik Record untuk berhenti.');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Izin MediaProjection/layar dibatalkan.';
        showToast('warning', `Perekaman dibatalkan: ${msg}`);
      }
      return;
    }
    showToast(
      'warning',
      'Screen Recording membutuhkan izin resmi Android MediaProjection (atau browser desktop dengan getDisplayMedia).'
    );
  }, [isRecording, showToast, stopRecording]);

  const handleToggleFloatingTools = useCallback(() => {
    const bridge = window.NexoraAndroidBridge;
    const next = !showFloatingHud;
    if (next && bridge && typeof bridge.canDrawOverlays === 'function' && !bridge.canDrawOverlays()) {
      showToast(
        'warning',
        'Izin overlay SYSTEM_ALERT_WINDOW belum aktif di Android. Membuka HUD internal Nexora; ketuk Pengaturan Overlay untuk mengaktifkan overlay sistem.'
      );
      setShowFloatingHud(true);
      return;
    }
    if (bridge && typeof bridge.startGamepadOverlay === 'function') {
      if (next) {
        bridge.startGamepadOverlay(loadActiveProfileId());
      } else {
        bridge.stopGamepadOverlay?.();
      }
    }
    setShowFloatingHud(next);
    showToast(
      'info',
      next ? 'Floating Tools diaktifkan.' : 'Floating Tools disembunyikan.'
    );
  }, [showFloatingHud, showToast]);

  const allGames: DiscoveredGame[] = useMemo(() => {
    const customList: DiscoveredGame[] = Object.values(state.perGameProfiles)
      .filter((p) => p.sourceType === 'custom')
      .map((p) => ({
        id: p.gameId,
        name: p.name,
        sourceType: 'custom',
        targetRef: p.targetRef,
        subtitle: 'Profil game kustom',
      }));
    const merged = [...discoveredWinApps, ...discoveredAndroidApps, ...customList];
    const q = gameSearch.trim().toLowerCase();
    return q
      ? merged.filter(
          (g) => g.name.toLowerCase().includes(q) || g.subtitle.toLowerCase().includes(q)
        )
      : merged;
  }, [discoveredAndroidApps, discoveredWinApps, gameSearch, state.perGameProfiles]);

  const updateGameProfile = useCallback(
    (game: DiscoveredGame, patch: Partial<PerGameBoosterProfile>) => {
      persistState((prev) => {
        const existing = prev.perGameProfiles[game.id] ?? {
          gameId: game.id,
          name: game.name,
          sourceType: game.sourceType,
          targetRef: game.targetRef,
          boostProfile: prev.activeProfile,
          gamepadProfileId: loadActiveProfileId(),
          gamingFocus: prev.gamingFocusEnabled,
          lastPlayedAtMs: null,
          totalPlaySeconds: 0,
        };
        return {
          ...prev,
          perGameProfiles: {
            ...prev.perGameProfiles,
            [game.id]: { ...existing, ...patch },
          },
        };
      });
    },
    [persistState]
  );

  const handleLaunchGame = useCallback(
    (game: DiscoveredGame) => {
      const profile: PerGameBoosterProfile = state.perGameProfiles[game.id] ?? {
        gameId: game.id,
        name: game.name,
        sourceType: game.sourceType,
        targetRef: game.targetRef,
        boostProfile: state.activeProfile,
        gamepadProfileId: loadActiveProfileId(),
        gamingFocus: state.gamingFocusEnabled,
        lastPlayedAtMs: null,
        totalPlaySeconds: 0,
      };
      const prevSettingsSnapshot = computeSessionSnapshot(settings);
      const prevPadId = loadActiveProfileId();

      if (state.autoApplyPerGame) {
        onUpdateSettings(
          resolveBoostSettingsForProfile(profile.boostProfile, profile.gamingFocus)
        );
        if (profile.gamepadProfileId) {
          saveActiveProfileId(profile.gamepadProfileId);
          window.NexoraAndroidBridge?.setActiveGamepadProfile?.(profile.gamepadProfileId);
        }
      }

      persistState((prev) => ({
        ...prev,
        activeProfile: profile.boostProfile,
        gameModeActive: true,
        gamingFocusEnabled: profile.gamingFocus,
        perGameProfiles: {
          ...prev.perGameProfiles,
          [game.id]: { ...profile, lastPlayedAtMs: Date.now() },
        },
        activeSession: {
          gameId: game.id,
          name: game.name,
          sourceType: game.sourceType,
          startedAtMs: Date.now(),
          appliedProfile: profile.boostProfile,
          previousSettings: prevSettingsSnapshot,
          previousGamepadProfileId: prevPadId,
        },
      }));

      const bridge = window.NexoraAndroidBridge;
      if (game.sourceType === 'android' && bridge?.launchAndroidAppMode) {
        const res = bridge.launchAndroidAppMode(game.targetRef);
        showToast(
          res === 'failed' || res === 'not_installed' ? 'warning' : 'success',
          `Sesi ${game.name} dimulai (${res}). Profil & controller diterapkan.`
        );
        return;
      }
      if (game.sourceType === 'windows_runtime' && bridge?.launchWindowsExe) {
        const res = bridge.launchWindowsExe(game.targetRef);
        showToast('info', `Sesi PC Runtime ${game.name} dimulai. Status: ${res}`);
        return;
      }
      showToast(
        'success',
        `Sesi ${game.name} dimulai · Profil ${BOOST_PROFILES.find((p) => p.id === profile.boostProfile)?.label ?? 'Seimbang'} & controller diterapkan.`
      );
    },
    [onUpdateSettings, persistState, settings, showToast, state]
  );

  const handleEndSession = useCallback(() => {
    const active = state.activeSession;
    if (!active) return;
    const endedAt = Date.now();
    const durationSec = Math.max(0, Math.floor((endedAt - active.startedAtMs) / 1000));
    if (state.autoRestoreOnExit && Object.keys(active.previousSettings).length > 0) {
      onUpdateSettings(active.previousSettings);
    }
    if (state.autoRestoreOnExit && active.previousGamepadProfileId) {
      saveActiveProfileId(active.previousGamepadProfileId);
      window.NexoraAndroidBridge?.setActiveGamepadProfile?.(active.previousGamepadProfileId);
    }
    persistState((prev) => {
      const existing = prev.perGameProfiles[active.gameId];
      return {
        ...prev,
        activeSession: null,
        gameModeActive: false,
        perGameProfiles: existing
          ? {
              ...prev.perGameProfiles,
              [active.gameId]: {
                ...existing,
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
            endedAtMs: endedAt,
            durationSec,
            appliedProfile: active.appliedProfile,
          },
          ...prev.recentSessions.slice(0, 19),
        ],
      };
    });
    showToast(
      'info',
      `Sesi ${active.name} selesai (${formatDuration(durationSec)}). Pengaturan Nexora dikembalikan.`
    );
  }, [onUpdateSettings, persistState, showToast, state.activeSession, state.autoRestoreOnExit]);

  const handleAddCustomGame = useCallback(() => {
    const trimmed = customGameName.trim();
    if (!trimmed) return;
    const id = `custom:${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;
    updateGameProfile(
      { id, name: trimmed, sourceType: 'custom', targetRef: trimmed, subtitle: 'Profil game kustom' },
      { boostProfile: state.activeProfile, gamingFocus: state.gamingFocusEnabled }
    );
    setCustomGameName('');
    showToast('success', `Profil game "${trimmed}" ditambahkan ke Game Center.`);
  }, [customGameName, showToast, state.activeProfile, state.gamingFocusEnabled, updateGameProfile]);

  const boostButtonLabel =
    boostStatus === 'boosting'
      ? 'BOOSTING'
      : boostStatus === 'optimized'
      ? 'OPTIMIZED'
      : boostStatus === 'error'
      ? 'ERROR'
      : 'BOOST';

  const boostSubLabel =
    boostStatus === 'boosting'
      ? 'Mengoptimalkan...'
      : boostStatus === 'optimized'
      ? 'Siap bermain'
      : boostStatus === 'error'
      ? 'Ketuk untuk ulangi'
      : 'Ketuk untuk mengoptimalkan game';

  const currentTempDisplay =
    telemetry?.batteryTempC !== null && telemetry?.batteryTempC !== undefined
      ? formatTempC(telemetry.batteryTempC)
      : telemetry?.deviceTempC !== null && telemetry?.deviceTempC !== undefined
      ? formatTempC(telemetry.deviceTempC)
      : 'N/A';

  const currentBattDisplay =
    telemetry?.batteryPercent !== null && telemetry?.batteryPercent !== undefined
      ? `${telemetry.batteryPercent}%`
      : 'N/A';

  const currentCpuDisplay =
    telemetry?.cpuUsagePercent !== null && telemetry?.cpuUsagePercent !== undefined
      ? `${telemetry.cpuUsagePercent}%`
      : 'N/A';

  const currentRamDisplay =
    telemetry?.ramUsagePercent !== null && telemetry?.ramUsagePercent !== undefined
      ? `${telemetry.ramUsagePercent}%`
      : 'N/A';

  const activeProfileMeta =
    BOOST_PROFILES.find((p) => p.id === state.activeProfile) ?? BOOST_PROFILES[1];

  return (
    <div className="relative h-full w-full overflow-hidden text-slate-100 select-none [color-scheme:dark]">
      {/* Translucent wallpaper layer underneath the Black & Crimson glass */}
      {wallpaperSrc && (
        <img
          src={wallpaperSrc}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-35"
        />
      )}

      <div className="nexora-booster-shell relative h-full w-full flex flex-col lg:flex-row overflow-hidden">
        {/* Sidebar: left rail in landscape, compact horizontal bar in portrait */}
        <aside className="nexora-booster-sidebar w-full lg:w-56 shrink-0 border-b lg:border-b-0 lg:border-r flex flex-col">
          <div className="px-4 py-3.5 lg:pt-5 lg:pb-4 flex items-center justify-between lg:flex-col lg:items-center gap-2">
            <div className="flex items-center lg:flex-col gap-2">
              <div className="w-9 h-9 lg:w-11 lg:h-11 rounded-xl bg-gradient-to-br from-red-600 to-rose-900 border border-red-400/40 flex items-center justify-center shadow-[0_0_22px_rgba(220,38,38,0.45)]">
                <svg viewBox="0 0 24 24" className="w-5 h-5 lg:w-6 lg:h-6 text-white" fill="currentColor" aria-hidden="true">
                  <path d="M4 4h4.5l7.5 10.5V4H20v16h-4.5L8 9.5V20H4V4z" />
                </svg>
              </div>
              <span className="text-sm lg:text-xs font-bold tracking-[0.26em] text-red-100">
                NEXORA
              </span>
            </div>
            <div className="flex lg:hidden items-center gap-2 text-xs">
              <span className="text-slate-300">Mode Game</span>
              <CrimsonToggle
                checked={state.gameModeActive}
                onChange={handleToggleGameMode}
                label="Toggle Mode Game Aktif"
              />
            </div>
          </div>

          <nav
            className="flex lg:flex-col gap-1 px-2.5 pb-2.5 lg:py-2 overflow-x-auto lg:overflow-visible"
            aria-label="Navigasi Game Booster"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 ${
                    active
                      ? 'nexora-booster-nav-active text-white'
                      : 'text-slate-300 border border-transparent hover:bg-red-950/35 hover:text-white'
                  }`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-red-300' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Bottom Mode Game Aktif card (landscape) */}
          <div className="hidden lg:block mt-auto p-3">
            <div className="nexora-booster-panel rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <Crown className={`w-4 h-4 shrink-0 ${state.gameModeActive ? 'text-red-400' : 'text-slate-400'}`} />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-white leading-tight">
                    Mode Game
                  </div>
                  <div className="text-[11px] text-slate-300 leading-tight">
                    {state.gameModeActive ? 'Aktif' : 'Siaga'}
                  </div>
                </div>
              </div>
              <CrimsonToggle
                checked={state.gameModeActive}
                onChange={handleToggleGameMode}
                label="Toggle Mode Game Aktif"
              />
            </div>
          </div>
        </aside>

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
          {/* Header */}
          <header className="px-4 lg:px-6 pt-3.5 pb-2.5 flex items-center justify-between gap-3 shrink-0 border-b border-red-500/15 bg-black/20">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-full bg-gradient-to-br from-red-600/35 to-black border border-red-500/45 flex items-center justify-center shrink-0">
                <Rocket className="w-5 h-5 text-red-300" />
              </div>
              <div className="min-w-0">
                <h1 className="text-base lg:text-lg font-bold tracking-tight text-white truncate">
                  {section === 'booster'
                    ? 'Game Booster'
                    : SIDEBAR_ITEMS.find((i) => i.id === section)?.label}
                </h1>
                <p className="text-[11px] lg:text-xs text-slate-300 truncate">
                  {state.activeSession
                    ? `Sesi aktif: ${state.activeSession.name} · ${formatDuration(sessionSeconds)}`
                    : 'Optimasi performa untuk pengalaman gaming maksimal'}
                </p>
              </div>
            </div>
            {state.activeSession && (
              <button
                type="button"
                onClick={handleEndSession}
                className="px-3 py-1.5 rounded-lg bg-red-600/25 hover:bg-red-600/40 border border-red-400/50 text-xs font-medium text-red-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Akhiri Sesi
              </button>
            )}
          </header>

          {/* View Bodies */}
          <div className="flex-1 min-h-0 overflow-hidden">
            {section === 'controller' && (
              <GamepadMapperApp initialTab="dashboard" embedded onNotify={onNotify} />
            )}

            {section === 'mapping' && (
              <GamepadMapperApp initialTab="editor" embedded onNotify={onNotify} />
            )}

            {section === 'booster' && (
              <div className="h-full overflow-y-auto nexora-scrollbar px-4 lg:px-6 py-4 space-y-4">
                {/* Upper Row: Performance · BOOST Ring · Quick Boost Mode */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {/* Status Performa */}
                  <div className="lg:col-span-4 nexora-booster-panel rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Activity className="w-4 h-4 text-red-400" />
                        <h2 className="text-sm font-semibold text-white">Status Performa</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => void refreshTelemetry()}
                        title="Muat ulang data performa"
                        className="p-1.5 rounded-lg hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-baseline justify-between gap-2">
                      <div>
                        <div className="text-2xl font-bold font-mono tabular-nums text-white">
                          {telemetry?.gameFps !== null && telemetry?.gameFps !== undefined
                            ? `${telemetry.gameFps} FPS`
                            : 'N/A'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          Game FPS · UI {telemetry?.uiFps ?? 'N/A'} FPS
                        </div>
                      </div>
                      <div className="text-right text-[11px] font-mono tabular-nums text-red-300">
                        {telemetry?.source === 'android_native' ? 'Android Native' : 'Web Preview'}
                      </div>
                    </div>

                    <SparklineChart
                      points={history}
                      valueKey={telemetry?.ramUsagePercent !== null ? 'ramPercent' : 'uiFps'}
                      maxVal={telemetry?.ramUsagePercent !== null ? 100 : 120}
                      emptyLabel="Mengumpulkan sampel performa nyata..."
                    />

                    <div className="grid grid-cols-4 gap-2 pt-2 border-t border-red-500/15 text-center">
                      <div>
                        <Thermometer className="w-3.5 h-3.5 mx-auto text-red-400 mb-0.5" />
                        <div className="text-xs font-semibold font-mono tabular-nums text-white">
                          {currentTempDisplay}
                        </div>
                        <div className="text-[10px] text-slate-400">Suhu</div>
                      </div>
                      <div>
                        {telemetry?.batteryCharging ? (
                          <BatteryCharging className="w-3.5 h-3.5 mx-auto text-emerald-400 mb-0.5" />
                        ) : (
                          <Battery className="w-3.5 h-3.5 mx-auto text-emerald-400 mb-0.5" />
                        )}
                        <div className="text-xs font-semibold font-mono tabular-nums text-white">
                          {currentBattDisplay}
                        </div>
                        <div className="text-[10px] text-slate-400">Baterai</div>
                      </div>
                      <div>
                        <Cpu className="w-3.5 h-3.5 mx-auto text-rose-300 mb-0.5" />
                        <div className="text-xs font-semibold font-mono tabular-nums text-white">
                          {currentCpuDisplay}
                        </div>
                        <div className="text-[10px] text-slate-400">CPU</div>
                      </div>
                      <div>
                        <Gauge className="w-3.5 h-3.5 mx-auto text-red-300 mb-0.5" />
                        <div className="text-xs font-semibold font-mono tabular-nums text-white">
                          {currentRamDisplay}
                        </div>
                        <div className="text-[10px] text-slate-400">RAM</div>
                      </div>
                    </div>
                  </div>

                  {/* Central BOOST Ring Button */}
                  <div className="lg:col-span-4 flex flex-col items-center justify-center py-2">
                    <div className="relative w-52 h-52 lg:w-56 lg:h-56 flex items-center justify-center">
                      <div
                        className={`nexora-boost-ring-outer absolute inset-0 rounded-full pointer-events-none ${
                          boostStatus === 'boosting' ? 'animate-nexora-boost-pulse' : ''
                        }`}
                      />
                      {/* Outer segmented precision ring */}
                      <svg
                        viewBox="0 0 220 220"
                        className={`absolute inset-1 w-[calc(100%-8px)] h-[calc(100%-8px)] pointer-events-none ${
                          boostStatus === 'boosting'
                            ? 'animate-nexora-boost-spin'
                            : settings.animationsEnabled && !settings.powerSaverUi
                            ? 'animate-nexora-boost-spin-slow'
                            : ''
                        }`}
                        aria-hidden="true"
                      >
                        <circle
                          cx="110"
                          cy="110"
                          r="100"
                          fill="none"
                          stroke={boostStatus === 'optimized' ? '#34d399' : '#ef4444'}
                          strokeOpacity="0.45"
                          strokeWidth="2"
                          strokeDasharray="10 8"
                        />
                        <circle
                          cx="110"
                          cy="110"
                          r="89"
                          fill="none"
                          stroke={boostStatus === 'optimized' ? '#10b981' : '#f87171'}
                          strokeOpacity="0.85"
                          strokeWidth="3.5"
                          strokeDasharray="110 70 40 60"
                          strokeLinecap="round"
                        />
                      </svg>

                      <button
                        type="button"
                        disabled={boostStatus === 'boosting'}
                        onClick={() => void handleBoost()}
                        aria-label={`Jalankan ${boostButtonLabel}`}
                        className={`nexora-boost-ring-core relative w-36 h-36 lg:w-40 lg:h-40 rounded-full flex flex-col items-center justify-center gap-1 text-center px-3 cursor-pointer disabled:cursor-wait focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-red-400 ${
                          boostStatus === 'optimized'
                            ? 'nexora-boost-ring-optimized'
                            : boostStatus === 'error'
                            ? 'nexora-boost-ring-error'
                            : ''
                        }`}
                      >
                        <Gamepad2
                          className={`w-8 h-8 ${
                            boostStatus === 'optimized'
                              ? 'text-emerald-300'
                              : boostStatus === 'error'
                              ? 'text-amber-300'
                              : 'text-white'
                          }`}
                        />
                        <span className="text-xl font-bold tracking-[0.12em] text-white">
                          {boostButtonLabel}
                        </span>
                        <span className="text-[10px] leading-tight text-slate-300">
                          {boostSubLabel}
                        </span>
                      </button>
                    </div>
                    <div className="mt-1 text-[11px] text-slate-400 text-center">
                      Profil: <span className="text-red-200 font-medium">{activeProfileMeta.label}</span>
                      {' · '}Controller: <span className="text-white tabular-nums">{controllers.length}</span>
                    </div>
                  </div>

                  {/* Mode Boost Cepat */}
                  <div className="lg:col-span-4 nexora-booster-panel rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Zap className="w-4 h-4 text-red-400" />
                        <h2 className="text-sm font-semibold text-white">Mode Boost Cepat</h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowProfileInfo((v) => !v)}
                        aria-label="Info kejujuran profil"
                        className="p-1 rounded-full hover:bg-white/10 text-slate-400 hover:text-white cursor-pointer"
                      >
                        <Info className="w-4 h-4" />
                      </button>
                    </div>

                    {showProfileInfo && (
                      <div className="rounded-lg bg-red-950/50 border border-red-500/30 p-2.5 text-[11px] leading-relaxed text-red-100">
                        {activeProfileMeta.honestNote}
                      </div>
                    )}

                    <div className="grid grid-cols-3 gap-2.5 flex-1">
                      {BOOST_PROFILES.map((profile) => {
                        const active = state.activeProfile === profile.id;
                        const Icon =
                          profile.id === 'power-saver'
                            ? Leaf
                            : profile.id === 'balanced'
                            ? Gauge
                            : Rocket;
                        return (
                          <button
                            key={profile.id}
                            type="button"
                            onClick={() => handleSelectProfile(profile.id)}
                            className={`rounded-xl p-2.5 flex flex-col items-center justify-between gap-2 text-center border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-400 ${
                              active
                                ? 'nexora-booster-profile-active text-white'
                                : 'bg-white/[0.03] border-white/10 hover:border-red-500/35 text-slate-300'
                            }`}
                          >
                            <Icon
                              className={`w-6 h-6 mt-1 ${
                                profile.id === 'power-saver'
                                  ? 'text-emerald-400'
                                  : active
                                  ? 'text-red-200'
                                  : 'text-slate-200'
                              }`}
                            />
                            <div>
                              <div className="text-xs font-semibold text-white leading-tight">
                                {profile.label}
                              </div>
                              <div className="text-[10px] text-slate-300 mt-1 leading-snug">
                                {profile.shortDesc}
                              </div>
                            </div>
                            <span
                              className={`w-5 h-5 rounded-full flex items-center justify-center border ${
                                active
                                  ? 'bg-red-600 border-red-300 text-white'
                                  : 'border-white/25 text-transparent'
                              }`}
                            >
                              <Check className="w-3 h-3" />
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </section>

                {/* Lower Row: Fitur Optimasi · Gaming Tools · Pengaturan Tambahan */}
                <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
                  {/* Fitur Optimasi */}
                  <div className="lg:col-span-4 nexora-booster-panel rounded-2xl p-4 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-red-400" />
                      <h2 className="text-sm font-semibold text-white">Fitur Optimasi</h2>
                    </div>
                    <div className="space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => void handleClearRamNow()}
                          className="text-left min-w-0 flex-1 hover:text-red-200 transition-colors cursor-pointer"
                        >
                          <div className="font-medium text-white">Clear RAM (Aman)</div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {telemetry?.ramUsedBytes !== null && telemetry?.ramTotalBytes !== null && telemetry
                              ? `${formatBytesMb(telemetry.ramUsedBytes)} / ${formatBytesMb(telemetry.ramTotalBytes)}`
                              : 'Bersihkan cache internal Nexora'}
                          </div>
                        </button>
                        <CrimsonToggle
                          checked={state.clearRamOnBoost}
                          onChange={(next) => persistState((p) => ({ ...p, clearRamOnBoost: next }))}
                          label="Bersihkan cache memori internal saat BOOST"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => openAndroidSetting('apps', 'Aplikasi')}
                          className="text-left min-w-0 flex-1 hover:text-red-200 transition-colors cursor-pointer"
                        >
                          <div className="font-medium text-white inline-flex items-center gap-1">
                            <span>Aplikasi Latar Belakang</span>
                            <ExternalLink className="w-3 h-3 text-red-400" />
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            Shortcut ke Pengaturan Aplikasi Android
                          </div>
                        </button>
                        <CrimsonToggle
                          checked={state.trackBackgroundApps}
                          onChange={(next) => persistState((p) => ({ ...p, trackBackgroundApps: next }))}
                          label="Pantau pintasan aplikasi latar belakang"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10">
                        <button
                          type="button"
                          onClick={() => openAndroidSetting('wifi', 'Jaringan')}
                          className="text-left min-w-0 flex-1 hover:text-red-200 transition-colors cursor-pointer"
                        >
                          <div className="font-medium text-white inline-flex items-center gap-1.5">
                            {telemetry?.networkOnline === false ? (
                              <WifiOff className="w-3.5 h-3.5 text-amber-400" />
                            ) : (
                              <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                            )}
                            <span>Info Jaringan</span>
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">
                            {telemetry?.networkType ?? 'Memeriksa...'}
                            {telemetry?.networkDownlinkMbps ? ` · ~${telemetry.networkDownlinkMbps} Mbps` : ''}
                          </div>
                        </button>
                        <CrimsonToggle
                          checked={state.monitorNetwork}
                          onChange={(next) => persistState((p) => ({ ...p, monitorNetwork: next }))}
                          label="Tampilkan info konektivitas jaringan"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Gaming Tools */}
                  <div className="lg:col-span-4 nexora-booster-panel rounded-2xl p-4 flex flex-col justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Layers className="w-4 h-4 text-red-400" />
                      <h2 className="text-sm font-semibold text-white">Gaming Tools</h2>
                    </div>
                    <div className="grid grid-cols-4 gap-2 flex-1">
                      <button
                        type="button"
                        onClick={() => void handleScreenshot()}
                        className="rounded-xl border border-white/10 bg-white/[0.04] hover:border-red-500/45 hover:bg-red-950/35 p-2.5 flex flex-col items-center justify-center gap-1.5 text-[11px] font-medium text-slate-100 transition-colors cursor-pointer"
                      >
                        <Camera className="w-5 h-5 text-white" />
                        <span className="truncate max-w-full">Screenshot</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleToggleRecord()}
                        className={`rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          isRecording
                            ? 'border-red-400 bg-red-600/35 text-white'
                            : 'border-white/10 bg-white/[0.04] hover:border-red-500/45 hover:bg-red-950/35 text-slate-100'
                        }`}
                      >
                        {isRecording ? (
                          <Square className="w-5 h-5 text-red-200" />
                        ) : (
                          <Video className="w-5 h-5 text-white" />
                        )}
                        <span className="truncate max-w-full tabular-nums">
                          {isRecording ? formatDuration(recordSeconds) : 'Record'}
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={handleToggleFloatingTools}
                        className={`rounded-xl border p-2.5 flex flex-col items-center justify-center gap-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          showFloatingHud
                            ? 'border-red-400 bg-red-600/30 text-white'
                            : 'border-white/10 bg-white/[0.04] hover:border-red-500/45 hover:bg-red-950/35 text-slate-100'
                        }`}
                      >
                        <Monitor className="w-5 h-5 text-white" />
                        <span className="leading-tight text-center">Floating Tools</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setSection('mapping')}
                        className="rounded-xl border border-white/10 bg-white/[0.04] hover:border-red-500/45 hover:bg-red-950/35 p-2.5 flex flex-col items-center justify-center gap-1.5 text-[11px] font-medium text-slate-100 transition-colors cursor-pointer"
                      >
                        <Gamepad2 className="w-5 h-5 text-white" />
                        <span className="leading-tight text-center">Game Mapping</span>
                      </button>
                    </div>
                  </div>

                  {/* Pengaturan Tambahan */}
                  <div className="lg:col-span-4 nexora-booster-panel rounded-2xl p-4 space-y-2.5">
                    <div className="flex items-center gap-2">
                      <Settings className="w-4 h-4 text-red-400" />
                      <h2 className="text-sm font-semibold text-white">Pengaturan Tambahan</h2>
                    </div>
                    <div className="divide-y divide-white/10 text-xs">
                      <button
                        type="button"
                        onClick={() => openAndroidSetting('display', 'Layar / Refresh Rate')}
                        className="w-full py-2.5 flex items-center justify-between gap-3 hover:text-red-200 cursor-pointer"
                      >
                        <span className="text-slate-100 font-medium">Refresh Rate</span>
                        <span className="inline-flex items-center gap-1 text-slate-400 font-mono tabular-nums">
                          {telemetry?.currentRefreshRateHz
                            ? `${Math.round(telemetry.currentRefreshRateHz)} Hz`
                            : 'Default (Sistem)'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openAndroidSetting('display', 'Resolusi Layar')}
                        className="w-full py-2.5 flex items-center justify-between gap-3 hover:text-red-200 cursor-pointer"
                      >
                        <span className="text-slate-100 font-medium">Resolusi Game</span>
                        <span className="inline-flex items-center gap-1 text-slate-400 font-mono tabular-nums">
                          {telemetry?.resolutionWidth && telemetry?.resolutionHeight
                            ? `${telemetry.resolutionWidth}×${telemetry.resolutionHeight}`
                            : 'Default'}
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </button>
                      <div className="w-full py-2.5 flex items-center justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => openAndroidSetting('dnd', 'Do Not Disturb')}
                          className="text-left text-slate-100 font-medium hover:text-red-200 cursor-pointer inline-flex items-center gap-1"
                        >
                          <span>Gaming Focus</span>
                          <ExternalLink className="w-3 h-3 text-red-400" />
                        </button>
                        <CrimsonToggle
                          checked={state.gamingFocusEnabled}
                          onChange={handleToggleGamingFocus}
                          label="Toggle Gaming Focus internal"
                        />
                      </div>
                    </div>
                  </div>
                </section>

                {/* Bottom Status Toast Banner */}
                {statusToast && (
                  <div
                    role="status"
                    className={`nexora-booster-panel rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                      statusToast.kind === 'error'
                        ? 'border-orange-500/50 text-orange-100'
                        : statusToast.kind === 'warning'
                        ? 'border-amber-500/45 text-amber-100'
                        : 'border-red-500/35 text-slate-100'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          statusToast.kind === 'success'
                            ? 'bg-emerald-500 text-black'
                            : statusToast.kind === 'error'
                            ? 'bg-orange-500 text-black'
                            : statusToast.kind === 'warning'
                            ? 'bg-amber-400 text-black'
                            : 'bg-red-500 text-white'
                        }`}
                      >
                        {statusToast.kind === 'success' ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : statusToast.kind === 'error' || statusToast.kind === 'warning' ? (
                          <ShieldAlert className="w-3.5 h-3.5" />
                        ) : (
                          <Info className="w-3.5 h-3.5" />
                        )}
                      </span>
                      <span className="truncate">{statusToast.text}</span>
                    </div>
                    <button
                      type="button"
                      aria-label="Tutup pesan status"
                      onClick={() => setStatusToast(null)}
                      className="text-slate-400 hover:text-white cursor-pointer shrink-0"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {section === 'games' && (
              <div className="h-full overflow-y-auto nexora-scrollbar px-4 lg:px-6 py-4 space-y-4">
                <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center justify-between">
                  <div className="relative flex-1 max-w-md">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={gameSearch}
                      onChange={(e) => setGameSearch(e.target.value)}
                      placeholder="Cari game Android atau PC Runtime..."
                      className="w-full pl-9 pr-3 py-2 rounded-xl bg-black/45 border border-red-500/25 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
                    />
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={customGameName}
                      onChange={(e) => setCustomGameName(e.target.value)}
                      placeholder="Tambah profil game..."
                      className="px-3 py-2 rounded-xl bg-black/45 border border-white/15 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-red-400"
                    />
                    <button
                      type="button"
                      onClick={handleAddCustomGame}
                      className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-500 text-xs font-semibold text-white whitespace-nowrap cursor-pointer"
                    >
                      Tambah
                    </button>
                  </div>
                </div>

                {allGames.length === 0 ? (
                  <div className="nexora-booster-panel rounded-2xl p-6 text-center space-y-2">
                    <Gamepad2 className="w-8 h-8 mx-auto text-red-400" />
                    <div className="text-sm font-semibold text-white">
                      Belum ada game Android atau PC Runtime terdeteksi
                    </div>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Di APK Android asli, Game Center otomatis membaca aplikasi dari PackageManager dan PC Runtime. Di Web Preview, tambahkan profil game kustom di atas untuk menguji integrasi profil, controller, dan durasi sesi.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                    {allGames.map((game) => {
                      const saved = state.perGameProfiles[game.id];
                      const activeProfile = saved?.boostProfile ?? state.activeProfile;
                      const isPlaying = state.activeSession?.gameId === game.id;
                      return (
                        <div key={game.id} className="nexora-booster-panel rounded-2xl p-4 flex flex-col gap-3">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-sm font-semibold text-white truncate">{game.name}</h3>
                              <div className="text-[11px] text-slate-400 truncate">{game.subtitle}</div>
                            </div>
                            <span className="text-[10px] font-mono tabular-nums text-red-300 shrink-0">
                              {saved?.totalPlaySeconds ? formatDuration(saved.totalPlaySeconds) : '0m 00d'}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[11px]">
                            <label className="space-y-1">
                              <span className="text-slate-400">Profil Booster</span>
                              <select
                                value={activeProfile}
                                onChange={(e) =>
                                  updateGameProfile(game, {
                                    boostProfile: e.target.value as BoostProfileId,
                                  })
                                }
                                className="w-full px-2 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white"
                              >
                                {BOOST_PROFILES.map((bp) => (
                                  <option key={bp.id} value={bp.id}>
                                    {bp.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                            <label className="space-y-1">
                              <span className="text-slate-400">Profil Controller</span>
                              <select
                                value={saved?.gamepadProfileId ?? loadActiveProfileId()}
                                onChange={(e) =>
                                  updateGameProfile(game, { gamepadProfileId: e.target.value })
                                }
                                className="w-full px-2 py-1.5 rounded-lg bg-black/60 border border-white/15 text-white"
                              >
                                {gamepadProfiles.map((gp) => (
                                  <option key={gp.id} value={gp.id}>
                                    {gp.name}
                                  </option>
                                ))}
                              </select>
                            </label>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                            <label className="flex items-center gap-2 text-[11px] text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(saved?.gamingFocus)}
                                onChange={(e) =>
                                  updateGameProfile(game, { gamingFocus: e.target.checked })
                                }
                                className="accent-red-600"
                              />
                              <span>Gaming Focus</span>
                            </label>
                            <button
                              type="button"
                              onClick={() => (isPlaying ? handleEndSession() : handleLaunchGame(game))}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                                isPlaying
                                  ? 'bg-zinc-800 border border-red-400/50 text-red-100'
                                  : 'bg-red-600 hover:bg-red-500 text-white'
                              }`}
                            >
                              {isPlaying ? (
                                <>
                                  <Square className="w-3 h-3" />
                                  <span>Akhiri</span>
                                </>
                              ) : (
                                <>
                                  <Play className="w-3 h-3" />
                                  <span>Mainkan</span>
                                </>
                              )}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {state.recentSessions.length > 0 && (
                  <div className="nexora-booster-panel rounded-2xl p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-white">Riwayat Sesi Bermain</h3>
                    <div className="divide-y divide-white/10 text-xs">
                      {state.recentSessions.slice(0, 6).map((s, idx) => (
                        <div key={`${s.gameId}-${idx}`} className="py-2 flex items-center justify-between gap-4">
                          <span className="text-white truncate">{s.name}</span>
                          <span className="text-slate-400 font-mono tabular-nums shrink-0">
                            {formatDuration(s.durationSec)} · {s.appliedProfile}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {section === 'performance' && (
              <div className="h-full overflow-y-auto nexora-scrollbar px-4 lg:px-6 py-4 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="nexora-booster-panel rounded-2xl p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-white">Grafik Memori Real-Time</h3>
                    <p className="text-[11px] text-slate-400">
                      Sumber: {telemetry?.ramSourceLabel ?? 'N/A'}
                    </p>
                    <SparklineChart
                      points={history}
                      valueKey="ramPercent"
                      maxVal={100}
                      emptyLabel="Data penggunaan memori tidak tersedia di platform ini."
                    />
                    <div className="flex justify-between text-xs font-mono tabular-nums text-slate-300">
                      <span>Terpakai: {formatBytesMb(telemetry?.ramUsedBytes ?? null)}</span>
                      <span>Tersedia: {formatBytesMb(telemetry?.ramAvailBytes ?? null)}</span>
                    </div>
                  </div>
                  <div className="nexora-booster-panel rounded-2xl p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-white">Grafik Nexora UI FPS</h3>
                    <p className="text-[11px] text-slate-400">
                      Mengukur frame loop UI Nexora (bukan FPS game eksternal).
                    </p>
                    <SparklineChart
                      points={history}
                      valueKey="uiFps"
                      maxVal={144}
                      stroke="#f87171"
                      emptyLabel="Mengukur frame UI..."
                    />
                    <div className="flex justify-between text-xs font-mono tabular-nums text-slate-300">
                      <span>UI FPS: {telemetry?.uiFps ?? 'N/A'}</span>
                      <span>Game FPS: N/A</span>
                    </div>
                  </div>
                </div>

                {state.lastBoostResult && (
                  <div className="nexora-booster-panel rounded-2xl p-4 space-y-2">
                    <h3 className="text-sm font-semibold text-white">Hasil Optimasi Terakhir</h3>
                    <div className="divide-y divide-white/10 text-xs">
                      {state.lastBoostResult.steps.map((st, idx) => (
                        <div key={idx} className="py-2 flex items-start justify-between gap-4">
                          <div>
                            <div className="font-medium text-white">{st.label}</div>
                            <div className="text-[11px] text-slate-400">{st.detail}</div>
                          </div>
                          <span
                            className={`font-mono text-[11px] shrink-0 ${
                              st.status === 'ok'
                                ? 'text-emerald-300'
                                : st.status === 'warning'
                                ? 'text-amber-300'
                                : 'text-orange-300'
                            }`}
                          >
                            {st.status.toUpperCase()}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="nexora-booster-panel rounded-2xl p-4 space-y-2">
                  <h3 className="text-sm font-semibold text-white">Status Ketersediaan API Perangkat</h3>
                  <div className="divide-y divide-white/10 text-xs">
                    {(
                      [
                        ['External Game FPS', 'NOT SUPPORTED', 'Dibatasi Android tanpa akses SurfaceFlinger/root.'],
                        ['CPU Usage %', 'NOT SUPPORTED', 'Akses /proc/stat dibatasi di Android 8+ non-root & browser.'],
                        [
                          'RAM Telemetry',
                          telemetry?.ramTotalBytes ? 'PASS' : 'WARNING',
                          telemetry?.ramSourceLabel ?? 'Menunggu sampel.',
                        ],
                        [
                          'Battery Level',
                          telemetry?.batteryPercent !== null ? 'PASS' : 'WARNING',
                          telemetry?.batteryPercent !== null ? `${telemetry?.batteryPercent}%` : 'Tidak tersedia di browser ini.',
                        ],
                        [
                          'Battery Temperature',
                          telemetry?.batteryTempC !== null ? 'PASS' : 'WARNING',
                          telemetry?.batteryTempC !== null
                            ? formatTempC(telemetry?.batteryTempC ?? null)
                            : 'Tersedia melalui BatteryManager di APK Android.',
                        ],
                        [
                          'Network Info',
                          telemetry ? 'PASS' : 'WARNING',
                          telemetry?.networkType ?? 'N/A',
                        ],
                        [
                          'Refresh Rate Modes',
                          telemetry?.supportedRefreshRatesHz.length ? 'PASS' : 'WARNING',
                          telemetry?.supportedRefreshRatesHz.length
                            ? `${telemetry.supportedRefreshRatesHz.join(' / ')} Hz`
                            : 'Tersedia di APK Android via Display.supportedModes.',
                        ],
                        ['Overclock / CPU Governor', 'NOT SUPPORTED', 'Tidak diizinkan oleh Android non-root.'],
                      ] as Array<[string, VerificationBadge, string]>
                    ).map(([label, badge, note]) => (
                      <div key={label} className="py-2 flex items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="font-medium text-white">{label}</div>
                          <div className="text-[11px] text-slate-400 truncate">{note}</div>
                        </div>
                        <span className={`font-mono text-[11px] font-semibold shrink-0 ${BADGE_STYLE[badge]}`}>
                          {badge}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {section === 'settings' && (
              <div className="h-full overflow-y-auto nexora-scrollbar px-4 lg:px-6 py-4 space-y-4">
                <div className="nexora-booster-panel rounded-2xl p-4 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Integrasi Sesi & Preferensi</h3>
                  <div className="flex items-center justify-between gap-4 py-1">
                    <div>
                      <div className="font-medium text-white">Terapkan profil otomatis saat membuka game</div>
                      <div className="text-[11px] text-slate-400">
                        Mengaktifkan profil booster & controller tersimpan per game.
                      </div>
                    </div>
                    <CrimsonToggle
                      checked={state.autoApplyPerGame}
                      onChange={(next) => persistState((p) => ({ ...p, autoApplyPerGame: next }))}
                      label="Terapkan profil otomatis"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2 border-t border-white/10">
                    <div>
                      <div className="font-medium text-white">Kembalikan pengaturan setelah sesi selesai</div>
                      <div className="text-[11px] text-slate-400">
                        Mengembalikan animasi, transparansi, DND internal & profil gamepad sebelumnya.
                      </div>
                    </div>
                    <CrimsonToggle
                      checked={state.autoRestoreOnExit}
                      onChange={(next) => persistState((p) => ({ ...p, autoRestoreOnExit: next }))}
                      label="Kembalikan pengaturan setelah keluar"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-4 py-2 border-t border-white/10">
                    <div>
                      <div className="font-medium text-white">Gaming Focus internal Nexora</div>
                      <div className="text-[11px] text-slate-400">
                        Mengurangi notifikasi & animasi Nexora. Tidak memblokir notifikasi Android secara diam-diam.
                      </div>
                    </div>
                    <CrimsonToggle
                      checked={state.gamingFocusEnabled}
                      onChange={handleToggleGamingFocus}
                      label="Gaming Focus"
                    />
                  </div>
                </div>

                <div className="nexora-booster-panel rounded-2xl p-4 space-y-3 text-xs">
                  <h3 className="text-sm font-semibold text-white">Pengaturan Sistem Android</h3>
                  <p className="text-[11px] text-slate-400">
                    Android tidak mengizinkan aplikasi biasa memaksa refresh rate global, resolusi game lain, atau DND tanpa persetujuan. Gunakan shortcut resmi berikut:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(
                      [
                        ['display', 'Layar & Refresh Rate'],
                        ['dnd', 'Do Not Disturb (DND)'],
                        ['apps', 'Manajemen Aplikasi Latar'],
                        ['wifi', 'Pengaturan Wi-Fi & Jaringan'],
                      ] as Array<['display' | 'dnd' | 'apps' | 'wifi', string]>
                    ).map(([key, title]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => openAndroidSetting(key, title)}
                        className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-white/10 bg-white/[0.04] hover:border-red-500/45 text-slate-100 cursor-pointer"
                      >
                        <span>{title}</span>
                        <ExternalLink className="w-3.5 h-3.5 text-red-400" />
                      </button>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-white/10 flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        persistState((prev) => ({
                          ...prev,
                          activeProfile: 'balanced',
                          gamingFocusEnabled: false,
                          clearRamOnBoost: true,
                          autoApplyPerGame: true,
                          autoRestoreOnExit: true,
                        }));
                        showToast('info', 'Preferensi Game Booster dikembalikan ke default.');
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15 text-slate-200 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Reset Preferensi</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {section === 'power' && (
              <div className="h-full overflow-y-auto nexora-scrollbar px-4 lg:px-6 py-4 space-y-4">
                <div className="nexora-booster-panel rounded-2xl p-4 space-y-3">
                  <h3 className="text-sm font-semibold text-white">Profil Daya Nexora</h3>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {BOOST_PROFILES.map((p) => {
                      const active = state.activeProfile === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          onClick={() => handleSelectProfile(p.id)}
                          className={`p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                            active
                              ? 'nexora-booster-profile-active text-white'
                              : 'border-white/10 bg-white/[0.04] hover:border-red-500/40 text-slate-200'
                          }`}
                        >
                          <div className="text-sm font-semibold">{p.label}</div>
                          <div className="text-[11px] text-slate-300 mt-1">{p.honestNote}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                  <button
                    type="button"
                    onClick={onLockScreen}
                    className="nexora-booster-panel rounded-2xl p-4 flex flex-col items-start gap-2 hover:border-red-400/60 cursor-pointer"
                  >
                    <Lock className="w-5 h-5 text-red-400" />
                    <span className="font-semibold text-white">Kunci Layar</span>
                    <span className="text-[11px] text-slate-400">Aktifkan Lockscreen Nexora.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openAndroidSetting('battery', 'Battery Saver')}
                    className="nexora-booster-panel rounded-2xl p-4 flex flex-col items-start gap-2 hover:border-red-400/60 cursor-pointer"
                  >
                    <Battery className="w-5 h-5 text-emerald-400" />
                    <span className="font-semibold text-white">Pengaturan Baterai</span>
                    <span className="text-[11px] text-slate-400">Shortcut Battery Saver Android.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setShowFloatingHud(false);
                      window.NexoraAndroidBridge?.stopGamepadOverlay?.();
                      showToast('info', 'Floating Tools ditutup.');
                    }}
                    className="nexora-booster-panel rounded-2xl p-4 flex flex-col items-start gap-2 hover:border-red-400/60 cursor-pointer"
                  >
                    <Download className="w-5 h-5 text-rose-300" />
                    <span className="font-semibold text-white">Tutup Floating Tools</span>
                    <span className="text-[11px] text-slate-400">Hentikan HUD/overlay aktif.</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleEndSession}
                    disabled={!state.activeSession}
                    className="nexora-booster-panel rounded-2xl p-4 flex flex-col items-start gap-2 hover:border-red-400/60 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <Power className="w-5 h-5 text-red-400" />
                    <span className="font-semibold text-white">Akhiri Sesi Game</span>
                    <span className="text-[11px] text-slate-400">
                      {state.activeSession ? state.activeSession.name : 'Tidak ada sesi aktif.'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </main>

        {/* Internal Floating Tools Mini-HUD */}
        {showFloatingHud && (
          <div className="nexora-booster-panel absolute right-3 top-14 z-30 w-56 rounded-2xl p-3 space-y-2 text-xs shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">Floating Tools</span>
              <button
                type="button"
                onClick={handleToggleFloatingTools}
                aria-label="Tutup Floating Tools"
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[11px] text-slate-200">
              <span>UI: {telemetry?.uiFps ?? 'N/A'} FPS</span>
              <span>RAM: {currentRamDisplay}</span>
              <span>Batt: {currentBattDisplay}</span>
              <span>Pad: {controllers.length}</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-white/10">
              <button
                type="button"
                onClick={() => void handleScreenshot()}
                className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-red-600/40 text-white cursor-pointer"
              >
                Screenshot
              </button>
              <button
                type="button"
                onClick={() => setSection('mapping')}
                className="px-2 py-1.5 rounded-lg bg-white/10 hover:bg-red-600/40 text-white cursor-pointer"
              >
                Mapping
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
