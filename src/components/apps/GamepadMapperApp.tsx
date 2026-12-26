import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  Download,
  Gamepad2,
  Layers,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings2,
  Sliders,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CONTROLLER_BUTTONS,
  KEYBOARD_TEST_KEY_MAP,
  STANDARD_GAMEPAD_INDEX_MAP,
  applyAnalogTransform,
  clampOverlayCoord,
  createDefaultGamepadProfiles,
  detectActiveCombos,
  getButtonLabel,
  getGamepadCapabilities,
  identifyControllerModel,
  loadActiveProfileId,
  loadDeviceProfileBindings,
  loadGamepadProfiles,
  loadGamingPerfSettings,
  parseNativeGamepadsJson,
  saveActiveProfileId,
  saveDeviceProfileBinding,
  saveGamepadProfiles,
  saveGamingPerfSettings,
  validateGamepadProfile,
  type ConnectedGamepadInfo,
  type ControllerInputKey,
  type GamepadButtonMapping,
  type GamepadProfile,
  type GamingPerformanceSettings,
} from '../../utils/gamepadEngine';
import { ControllerVisualizerSvg } from './gaming/ControllerVisualizerSvg';

export type GamingTab = 'dashboard' | 'editor' | 'overlay' | 'testing' | 'profiles' | 'settings';

interface GamepadMapperAppProps {
  onNotify?: (title: string, message: string) => void;
  initialTab?: GamingTab;
  embedded?: boolean;
}

const NAV_ITEMS: Array<{ id: GamingTab; label: string; icon: typeof Gamepad2 }> = [
  { id: 'dashboard', label: 'Dashboard', icon: Gamepad2 },
  { id: 'editor', label: 'Mapping Editor', icon: Sliders },
  { id: 'overlay', label: 'Touch Overlay', icon: Layers },
  { id: 'testing', label: 'Live Testing', icon: Activity },
  { id: 'profiles', label: 'Profiles', icon: Download },
  { id: 'settings', label: 'Settings', icon: Settings2 },
];

export function GamepadMapperApp({ onNotify, initialTab, embedded }: GamepadMapperAppProps) {
  const [activeTab, setActiveTab] = useState<GamingTab>(initialTab ?? 'dashboard');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);
  const [profiles, setProfiles] = useState<GamepadProfile[]>(() => loadGamepadProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => loadActiveProfileId());
  const [deviceBindings, setDeviceBindings] = useState<Record<string, string>>(() =>
    loadDeviceProfileBindings()
  );
  const [perf, setPerf] = useState<GamingPerformanceSettings>(() => loadGamingPerfSettings());
  const [controllers, setControllers] = useState<ConnectedGamepadInfo[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [disconnectBanner, setDisconnectBanner] = useState<string | null>(null);
  const [overlayPreviewActive, setOverlayPreviewActive] = useState(false);
  const [nativeOverlayRunning, setNativeOverlayRunning] = useState(false);
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);
  const [keyboardCapture, setKeyboardCapture] = useState(true);

  // Live hardware/virtual input state
  const [pressedButtons, setPressedButtons] = useState<Set<ControllerInputKey>>(() => new Set());
  const [rawLeftStick, setRawLeftStick] = useState({ x: 0, y: 0 });
  const [rawRightStick, setRawRightStick] = useState({ x: 0, y: 0 });
  const [leftTrigger, setLeftTrigger] = useState(0);
  const [rightTrigger, setRightTrigger] = useState(0);

  const overlayCanvasRef = useRef<HTMLDivElement | null>(null);
  const draggingIdRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const capabilities = useMemo(() => getGamepadCapabilities(), []);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId]
  );

  const primaryController = controllers[0] ?? null;

  const processedLeft = useMemo(
    () =>
      applyAnalogTransform(
        rawLeftStick.x,
        rawLeftStick.y,
        activeProfile.analogDeadzone,
        activeProfile.analogSensitivity,
        activeProfile.invertLeftX,
        activeProfile.invertLeftY
      ),
    [rawLeftStick, activeProfile]
  );

  const processedRight = useMemo(
    () =>
      applyAnalogTransform(
        rawRightStick.x,
        rawRightStick.y,
        activeProfile.analogDeadzone,
        activeProfile.analogSensitivity,
        activeProfile.invertRightX,
        activeProfile.invertRightY
      ),
    [rawRightStick, activeProfile]
  );

  const activeCombos = useMemo(
    () => detectActiveCombos(pressedButtons, activeProfile.mappings),
    [pressedButtons, activeProfile.mappings]
  );

  const selectedMapping = useMemo(
    () => activeProfile.mappings.find((m) => m.id === selectedMappingId) ?? activeProfile.mappings[0] ?? null,
    [activeProfile.mappings, selectedMappingId]
  );

  const showToast = useCallback((msg: string) => {
    setStatusMessage(msg);
    window.setTimeout(() => {
      setStatusMessage((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const scanControllers = useCallback(() => {
    const found: ConnectedGamepadInfo[] = [];
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge && typeof bridge.getConnectedGamepadsJson === 'function') {
      found.push(...parseNativeGamepadsJson(bridge.getConnectedGamepadsJson()));
    }
    if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
      try {
        const pads = navigator.getGamepads();
        for (const pad of pads) {
          if (!pad || !pad.connected) continue;
          const classified = identifyControllerModel(pad.id);
          found.push({
            id: `web-${pad.index}-${pad.id}`,
            name: pad.id || `Controller #${pad.index + 1}`,
            vendorId: null,
            productId: null,
            modelFamily: classified.modelFamily,
            glyphLayout: classified.glyphLayout,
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
    if (found.length > 0) {
      setDisconnectBanner(null);
      if (perf.autoSwitchProfileByDevice) {
        const mappedProfileId = deviceBindings[found[0].id];
        if (mappedProfileId && profiles.some((p) => p.id === mappedProfileId)) {
          setActiveProfileId(mappedProfileId);
        }
      }
    }
    if (typeof bridge?.isGamepadOverlayRunning === 'function') {
      setNativeOverlayRunning(Boolean(bridge.isGamepadOverlayRunning()));
    }
  }, [deviceBindings, perf.autoSwitchProfileByDevice, profiles]);

  // Initial scan + hotplug listeners (Web Gamepad API + Android Native events)
  useEffect(() => {
    scanControllers();

    const onWebConnect = (ev: GamepadEvent) => {
      const classified = identifyControllerModel(ev.gamepad.id);
      scanControllers();
      showToast(`${classified.modelFamily} terhubung.`);
      onNotify?.('Controller Connected', `${classified.modelFamily} siap digunakan.`);
    };

    const onWebDisconnect = (ev: GamepadEvent) => {
      const msg = `Controller terputus: ${ev.gamepad.id}`;
      scanControllers();
      if (perf.disconnectNotification) {
        setDisconnectBanner(msg);
        onNotify?.('Controller Disconnected', msg);
      }
    };

    const onNativeGamepadEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<Record<string, unknown>>).detail;
      if (!detail || typeof detail !== 'object') return;
      if (detail.type === 'connected' || detail.type === 'changed') {
        scanControllers();
        const name = (detail.device as { name?: string } | undefined)?.name || 'Gamepad';
        showToast(`${name} terdeteksi via Android InputDevice.`);
      } else if (detail.type === 'disconnected') {
        scanControllers();
        if (perf.disconnectNotification) {
          const msg = `Controller native (ID ${String(detail.deviceId ?? '?')}) terputus.`;
          setDisconnectBanner(msg);
          onNotify?.('Controller Disconnected', msg);
        }
      } else if (detail.type === 'button' && Array.isArray(detail.pressedButtons)) {
        setPressedButtons(new Set(detail.pressedButtons as ControllerInputKey[]));
      } else if (detail.type === 'motion') {
        setRawLeftStick({
          x: Number(detail.leftX) || 0,
          y: Number(detail.leftY) || 0,
        });
        setRawRightStick({
          x: Number(detail.rightX) || 0,
          y: Number(detail.rightY) || 0,
        });
        setLeftTrigger(Math.max(0, Math.min(1, Number(detail.leftTrigger) || 0)));
        setRightTrigger(Math.max(0, Math.min(1, Number(detail.rightTrigger) || 0)));
      }
    };

    window.addEventListener('gamepadconnected', onWebConnect);
    window.addEventListener('gamepaddisconnected', onWebDisconnect);
    window.addEventListener('nexora:gamepad-event', onNativeGamepadEvent);
    return () => {
      window.removeEventListener('gamepadconnected', onWebConnect);
      window.removeEventListener('gamepaddisconnected', onWebDisconnect);
      window.removeEventListener('nexora:gamepad-event', onNativeGamepadEvent);
    };
  }, [onNotify, perf.disconnectNotification, scanControllers, showToast]);

  // Poll Web Gamepad API axes & buttons while a web gamepad is connected
  useEffect(() => {
    const hasWebPad = controllers.some((c) => c.source === 'web_gamepad');
    if (!hasWebPad) return;
    let rafId = 0;
    const poll = () => {
      try {
        const pad = Array.from(navigator.getGamepads()).find((p) => p && p.connected);
        if (pad) {
          const nextPressed = new Set<ControllerInputKey>();
          pad.buttons.forEach((btn, idx) => {
            const key = STANDARD_GAMEPAD_INDEX_MAP[idx];
            if (key && btn.pressed) nextPressed.add(key);
          });
          setPressedButtons(nextPressed);
          setRawLeftStick({ x: pad.axes[0] ?? 0, y: pad.axes[1] ?? 0 });
          setRawRightStick({ x: pad.axes[2] ?? 0, y: pad.axes[3] ?? 0 });
          setLeftTrigger(pad.buttons[6]?.value ?? 0);
          setRightTrigger(pad.buttons[7]?.value ?? 0);
        }
      } catch {
        // ignore sandbox restrictions
      }
      rafId = window.requestAnimationFrame(poll);
    };
    rafId = window.requestAnimationFrame(poll);
    return () => window.cancelAnimationFrame(rafId);
  }, [controllers]);

  // Keyboard test input (allows testing live controller highlights without physical hardware)
  useEffect(() => {
    if (!keyboardCapture) return;
    const isTypingTarget = (el: EventTarget | null) =>
      el instanceof HTMLInputElement ||
      el instanceof HTMLTextAreaElement ||
      el instanceof HTMLSelectElement;

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mapped = KEYBOARD_TEST_KEY_MAP[e.code];
      if (mapped) {
        setPressedButtons((prev) => {
          if (prev.has(mapped)) return prev;
          const next = new Set(prev);
          next.add(mapped);
          return next;
        });
      } else if (e.code === 'KeyW') setRawLeftStick((s) => ({ ...s, y: -1 }));
      else if (e.code === 'KeyS') setRawLeftStick((s) => ({ ...s, y: 1 }));
      else if (e.code === 'KeyA') setRawLeftStick((s) => ({ ...s, x: -1 }));
      else if (e.code === 'KeyD') setRawLeftStick((s) => ({ ...s, x: 1 }));
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      const mapped = KEYBOARD_TEST_KEY_MAP[e.code];
      if (mapped) {
        setPressedButtons((prev) => {
          if (!prev.has(mapped)) return prev;
          const next = new Set(prev);
          next.delete(mapped);
          return next;
        });
      } else if (e.code === 'KeyW' || e.code === 'KeyS') setRawLeftStick((s) => ({ ...s, y: 0 }));
      else if (e.code === 'KeyA' || e.code === 'KeyD') setRawLeftStick((s) => ({ ...s, x: 0 }));
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [keyboardCapture]);

  const handleToggleVirtualPress = useCallback((key: ControllerInputKey, pressed: boolean) => {
    setPressedButtons((prev) => {
      const next = new Set(prev);
      if (pressed) next.add(key);
      else next.delete(key);
      return next;
    });
    if (key === 'L2') setLeftTrigger(pressed ? 1 : 0);
    if (key === 'R2') setRightTrigger(pressed ? 1 : 0);
  }, []);

  const updateActiveProfile = useCallback(
    (updater: (current: GamepadProfile) => GamepadProfile) => {
      setProfiles((prev) =>
        prev.map((p) => (p.id === activeProfile.id ? updater(p) : p))
      );
    },
    [activeProfile.id]
  );

  const handleSelectProfile = useCallback(
    (profileId: string) => {
      setActiveProfileId(profileId);
      saveActiveProfileId(profileId);
      setSelectedMappingId(null);
      if (primaryController && perf.autoSwitchProfileByDevice) {
        const nextBindings = { ...deviceBindings, [primaryController.id]: profileId };
        setDeviceBindings(nextBindings);
        saveDeviceProfileBinding(primaryController.id, profileId);
      }
      const p = profiles.find((x) => x.id === profileId);
      if (p) showToast(`Profil aktif: ${p.name}`);
    },
    [deviceBindings, perf.autoSwitchProfileByDevice, primaryController, profiles, showToast]
  );

  const handleSaveProfile = useCallback(() => {
    saveGamepadProfiles(profiles, activeProfile);
    saveActiveProfileId(activeProfile.id);
    showToast(`Profil "${activeProfile.name}" disimpan.`);
    onNotify?.('Gamepad Profile Saved', `Konfigurasi ${activeProfile.name} berhasil disimpan.`);
  }, [activeProfile, onNotify, profiles, showToast]);

  const handleResetProfile = useCallback(() => {
    const def = createDefaultGamepadProfiles().find((p) => p.id === activeProfile.id);
    if (!def) return;
    const next = profiles.map((p) => (p.id === activeProfile.id ? def : p));
    setProfiles(next);
    saveGamepadProfiles(next, def);
    window.NexoraAndroidBridge?.resetGamepadProfile?.(activeProfile.id);
    setSelectedMappingId(null);
    showToast(`Profil "${activeProfile.name}" dikembalikan ke default.`);
  }, [activeProfile.id, activeProfile.name, profiles, showToast]);

  const handleAddMapping = useCallback(() => {
    const newId = `map-${Date.now()}`;
    const newMapping: GamepadButtonMapping = {
      id: newId,
      label: 'Custom Button',
      inputKey: 'BTN_A',
      comboKeys: [],
      xPercent: 50,
      yPercent: 50,
      sizeDp: 50,
      opacity: activeProfile.overlayOpacity,
      isAnalog: false,
    };
    updateActiveProfile((cur) => ({ ...cur, mappings: [...cur.mappings, newMapping] }));
    setSelectedMappingId(newId);
    showToast('Tombol virtual ditambahkan ke kanvas.');
  }, [activeProfile.overlayOpacity, showToast, updateActiveProfile]);

  const handleUpdateMapping = useCallback(
    (mappingId: string, patch: Partial<GamepadButtonMapping>) => {
      updateActiveProfile((cur) => ({
        ...cur,
        mappings: cur.mappings.map((m) => (m.id === mappingId ? { ...m, ...patch } : m)),
      }));
    },
    [updateActiveProfile]
  );

  const handleDeleteMapping = useCallback(
    (mappingId: string) => {
      updateActiveProfile((cur) => ({
        ...cur,
        mappings: cur.mappings.filter((m) => m.id !== mappingId),
      }));
      if (selectedMappingId === mappingId) setSelectedMappingId(null);
      showToast('Mapping dihapus.');
    },
    [selectedMappingId, showToast, updateActiveProfile]
  );

  const handleCanvasPointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const dragId = draggingIdRef.current;
      const canvas = overlayCanvasRef.current;
      if (!dragId || !canvas) return;
      const rect = canvas.getBoundingClientRect();
      const xPct = clampOverlayCoord(((e.clientX - rect.left) / Math.max(1, rect.width)) * 100);
      const yPct = clampOverlayCoord(((e.clientY - rect.top) / Math.max(1, rect.height)) * 100);
      handleUpdateMapping(dragId, { xPercent: xPct, yPercent: yPct });
    },
    [handleUpdateMapping]
  );

  const handleCanvasPointerUp = useCallback(() => {
    draggingIdRef.current = null;
  }, []);

  const handleToggleNativeOverlay = useCallback(() => {
    const bridge = window.NexoraAndroidBridge;
    if (!bridge || typeof bridge.startGamepadOverlay !== 'function') {
      setOverlayPreviewActive((v) => !v);
      showToast(
        !overlayPreviewActive
          ? 'Preview overlay diaktifkan (mode Web Preview).'
          : 'Preview overlay dinonaktifkan.'
      );
      return;
    }
    if (nativeOverlayRunning) {
      bridge.stopGamepadOverlay?.();
      setNativeOverlayRunning(false);
      showToast('Overlay panduan Android dihentikan.');
      return;
    }
    if (!capabilities.canDrawOverlays) {
      bridge.openOverlayPermissionSettings?.();
      showToast('Berikan izin Display Over Other Apps terlebih dahulu.');
      return;
    }
    saveGamepadProfiles(profiles, activeProfile);
    const ok = bridge.startGamepadOverlay(activeProfile.id);
    setNativeOverlayRunning(Boolean(ok));
    showToast(ok ? 'Overlay panduan mapping aktif di Android.' : 'Gagal memulai overlay Android.');
  }, [activeProfile, capabilities.canDrawOverlays, nativeOverlayRunning, overlayPreviewActive, profiles, showToast]);

  const handleExportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(activeProfile, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora-gamepad-${activeProfile.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`Profil ${activeProfile.name} diekspor.`);
  }, [activeProfile, showToast]);

  const handleImportJson = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = validateGamepadProfile(JSON.parse(String(reader.result)));
          if (!parsed) {
            showToast('Format JSON profil tidak valid.');
            return;
          }
          setProfiles((prev) => {
            const exists = prev.some((p) => p.id === parsed.id);
            const next = exists
              ? prev.map((p) => (p.id === parsed.id ? parsed : p))
              : [...prev, parsed];
            saveGamepadProfiles(next, parsed);
            return next;
          });
          setActiveProfileId(parsed.id);
          saveActiveProfileId(parsed.id);
          showToast(`Profil "${parsed.name}" berhasil diimpor.`);
        } catch {
          showToast('Gagal membaca file JSON profil.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    },
    [showToast]
  );

  const updatePerf = useCallback((patch: Partial<GamingPerformanceSettings>) => {
    setPerf((prev) => {
      const next = { ...prev, ...patch };
      saveGamingPerfSettings(next);
      return next;
    });
  }, []);

  return (
    <div
      className={`h-full w-full flex flex-col ${
        embedded
          ? 'bg-transparent'
          : 'md:flex-row bg-[#0B0D12]'
      } text-slate-100 select-none overflow-hidden [color-scheme:dark]`}
    >
      {/* Navigation rail (top bar when embedded inside Game Booster, left rail standalone) */}
      <aside
        className={
          embedded
            ? 'w-full shrink-0 border-b border-red-500/20 bg-black/40 backdrop-blur-md flex items-center justify-between gap-2 px-3 py-2'
            : 'w-full md:w-56 shrink-0 border-b md:border-b-0 md:border-r border-white/10 bg-[#11141E]/90 backdrop-blur-md flex flex-col'
        }
      >
        {!embedded && (
          <div className="px-4 py-4 border-b border-white/10 flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-red-600/90 flex items-center justify-center text-white shrink-0">
              <Gamepad2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold tracking-tight text-white truncate">Gaming Mode</h1>
              <p className="text-[11px] text-slate-400 truncate">Controller Mapper</p>
            </div>
          </div>
        )}

        <nav
          className={`flex ${embedded ? 'flex-row' : 'md:flex-col'} gap-1 ${embedded ? 'p-0' : 'p-2'} overflow-x-auto`}
          aria-label="Gaming Mode navigation"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'bg-red-600/25 text-red-100 border border-red-500/50'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white border border-transparent'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-red-400' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {embedded ? (
          <button
            type="button"
            onClick={scanControllers}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-red-500/25 text-xs text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3 h-3 text-red-400" />
            <span>Scan</span>
          </button>
        ) : (
          <div className="hidden md:block mt-auto p-4 border-t border-white/10 space-y-2 text-[11px]">
            <div className="text-slate-400">Active Profile</div>
            <div className="font-semibold text-white truncate">{activeProfile.name}</div>
            <div className="text-slate-400 tabular-nums">
              {activeProfile.mappings.length} bindings · {activeProfile.glyphLayout === 'playstation' ? 'PlayStation' : 'Xbox'}
            </div>
            <button
              type="button"
              onClick={scanControllers}
              className="w-full mt-2 flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3 h-3" />
              <span>Quick Reconnect</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main workspace */}
      <main className="flex-1 min-w-0 flex flex-col overflow-hidden">
        {/* Clean single-row top bar */}
        <header className="px-5 py-3 border-b border-white/10 bg-[#0F121B]/85 backdrop-blur-md flex items-center justify-between gap-4 shrink-0">
          <div className="min-w-0 flex items-center gap-2 text-xs text-slate-400">
            <span className="text-white font-semibold whitespace-nowrap">{activeProfile.name}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">
              {primaryController ? primaryController.modelFamily : 'No physical controller detected'}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResetProfile}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
            <button
              type="button"
              onClick={handleSaveProfile}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Profile</span>
            </button>
          </div>
        </header>

        {/* Disconnect notification or transient confirmation */}
        {disconnectBanner && (
          <div className="px-5 py-2 bg-red-950/60 border-b border-red-500/30 flex items-center justify-between gap-4 text-xs text-red-100">
            <span>{disconnectBanner}</span>
            <button
              type="button"
              onClick={() => setDisconnectBanner(null)}
              className="text-red-300 hover:text-white whitespace-nowrap cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}
        {statusMessage && (
          <div className="px-5 py-2 bg-white/5 border-b border-white/10 text-xs text-slate-200">
            {statusMessage}
          </div>
        )}

        {/* Scrollable tab body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {activeTab === 'dashboard' && (
            <div className="space-y-5">
              {/* Connection hero panel */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
                <div className="lg:col-span-7 p-5 rounded-xl bg-[#131722]/90 border border-white/10 flex flex-col justify-between gap-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="text-base font-semibold text-white">Controller Monitor</h2>
                      <p className="text-xs text-slate-400 mt-1">
                        {primaryController
                          ? `${primaryController.name} · ${primaryController.connectionType}`
                          : 'Hubungkan stik PS4, PS5, Xbox, Bluetooth, atau USB OTG. Anda juga bisa menguji tombol langsung di gambar controller.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => updateActiveProfile((c) => ({ ...c, glyphLayout: 'xbox' }))}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                          activeProfile.glyphLayout === 'xbox'
                            ? 'bg-red-600 text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        Xbox
                      </button>
                      <button
                        type="button"
                        onClick={() => updateActiveProfile((c) => ({ ...c, glyphLayout: 'playstation' }))}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium whitespace-nowrap cursor-pointer ${
                          activeProfile.glyphLayout === 'playstation'
                            ? 'bg-red-600 text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        PlayStation
                      </button>
                    </div>
                  </div>

                  <ControllerVisualizerSvg
                    glyphLayout={activeProfile.glyphLayout}
                    pressedButtons={pressedButtons}
                    leftStick={processedLeft}
                    rightStick={processedRight}
                    leftTrigger={leftTrigger}
                    rightTrigger={rightTrigger}
                    onPressToggle={handleToggleVirtualPress}
                  />

                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400 pt-2 border-t border-white/10">
                    <span className="tabular-nums">
                      Pressed: {pressedButtons.size > 0 ? Array.from(pressedButtons).join(', ') : 'None'}
                    </span>
                    <span className="tabular-nums">
                      Combos: {activeCombos.length > 0 ? activeCombos.join(', ') : 'None'}
                    </span>
                  </div>
                </div>

                {/* Device specs & quick stats */}
                <div className="lg:col-span-5 p-5 rounded-xl bg-[#131722]/90 border border-white/10 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="text-base font-semibold text-white">Connected Hardware</h2>
                    <button
                      type="button"
                      onClick={scanControllers}
                      className="text-xs text-red-400 hover:text-red-300 whitespace-nowrap cursor-pointer"
                    >
                      Refresh
                    </button>
                  </div>

                  <div className="divide-y divide-white/10 text-xs">
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-400">Status</span>
                      <span className="font-medium text-white">
                        {primaryController ? 'Connected' : 'Standby (Ready)'}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-400">Detected Devices</span>
                      <span className="font-medium tabular-nums text-white">{controllers.length}</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-400">Battery</span>
                      <span className="font-medium tabular-nums text-white inline-flex items-center gap-1">
                        <BatteryCharging className="w-3.5 h-3.5 text-slate-400" />
                        {primaryController?.batteryPercent != null
                          ? `${primaryController.batteryPercent}%`
                          : 'Unavailable via current API'}
                      </span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-400">Performance Mode</span>
                      <span className="font-medium text-white capitalize">{perf.performanceMode}</span>
                    </div>
                    <div className="py-2.5 flex items-center justify-between gap-4">
                      <span className="text-slate-400">Android Target</span>
                      <span className="font-medium text-white text-right">
                        {capabilities.androidCompatibilityRange}
                      </span>
                    </div>
                  </div>

                  <div className="mt-auto p-3 rounded-lg bg-red-950/30 border border-red-500/20 text-[11px] leading-relaxed text-slate-300">
                    <strong className="text-red-300 font-semibold">Transparansi API Android: </strong>
                    {capabilities.limitationNotice}
                  </div>
                </div>
              </section>

              {/* Game Profiles quick strip */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Game Profiles</h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab('profiles')}
                    className="text-xs text-red-400 hover:text-red-300 whitespace-nowrap cursor-pointer"
                  >
                    Manage all
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {profiles.map((p) => {
                    const isActive = p.id === activeProfile.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectProfile(p.id)}
                        className={`text-left p-4 rounded-xl border transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-red-600/15 border-red-500/50 text-white'
                            : 'bg-[#131722]/90 border-white/10 hover:border-white/25 text-slate-200'
                        }`}
                      >
                        <div className="font-semibold text-sm text-white">{p.name}</div>
                        <div className="text-[11px] text-slate-400 mt-1 line-clamp-2">{p.description}</div>
                        <div className="text-[11px] text-slate-400 mt-3 tabular-nums">
                          {p.mappings.length} bindings · Deadzone {Math.round(p.analogDeadzone * 100)}% · Sens {p.analogSensitivity.toFixed(2)}×
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </div>
          )}

          {activeTab === 'editor' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              {/* Analog & inversion tuning */}
              <section className="lg:col-span-5 p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-5">
                <h2 className="text-sm font-semibold text-white">Analog Tuning</h2>

                <label className="block space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Analog Deadzone</span>
                    <span className="font-mono tabular-nums text-white">
                      {Math.round(activeProfile.analogDeadzone * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={0.45}
                    step={0.01}
                    value={activeProfile.analogDeadzone}
                    onChange={(e) =>
                      updateActiveProfile((c) => ({ ...c, analogDeadzone: Number(e.target.value) }))
                    }
                    className="w-full accent-red-600"
                  />
                </label>

                <label className="block space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Analog Sensitivity</span>
                    <span className="font-mono tabular-nums text-white">
                      {activeProfile.analogSensitivity.toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={activeProfile.analogSensitivity}
                    onChange={(e) =>
                      updateActiveProfile((c) => ({ ...c, analogSensitivity: Number(e.target.value) }))
                    }
                    className="w-full accent-red-600"
                  />
                </label>

                <label className="block space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">Default Overlay Opacity</span>
                    <span className="font-mono tabular-nums text-white">
                      {Math.round(activeProfile.overlayOpacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.2}
                    max={1}
                    step={0.02}
                    value={activeProfile.overlayOpacity}
                    onChange={(e) =>
                      updateActiveProfile((c) => ({ ...c, overlayOpacity: Number(e.target.value) }))
                    }
                    className="w-full accent-red-600"
                  />
                </label>

                <div className="pt-3 border-t border-white/10 space-y-2.5 text-xs">
                  <div className="text-slate-400 font-medium">Axis Inversion</div>
                  <div className="grid grid-cols-2 gap-2">
                    {[
                      { key: 'invertLeftX' as const, label: 'Invert Left X' },
                      { key: 'invertLeftY' as const, label: 'Invert Left Y' },
                      { key: 'invertRightX' as const, label: 'Invert Right X' },
                      { key: 'invertRightY' as const, label: 'Invert Right Y' },
                    ].map((opt) => (
                      <label
                        key={opt.key}
                        className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/5 border border-white/10 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={activeProfile[opt.key]}
                          onChange={(e) =>
                            updateActiveProfile((c) => ({ ...c, [opt.key]: e.target.checked }))
                          }
                          className="accent-red-600"
                        />
                        <span className="text-slate-200">{opt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              </section>

              {/* Button mappings table */}
              <section className="lg:col-span-7 p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <h2 className="text-sm font-semibold text-white">Button & Combo Bindings</h2>
                  <button
                    type="button"
                    onClick={handleAddMapping}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Mapping</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left">
                    <thead className="text-slate-400 border-b border-white/10">
                      <tr>
                        <th className="py-2 pr-3 font-medium">Action</th>
                        <th className="py-2 pr-3 font-medium">Input</th>
                        <th className="py-2 pr-3 font-medium">Combo</th>
                        <th className="py-2 pr-3 font-medium text-right">Screen (X, Y)</th>
                        <th className="py-2 font-medium text-right">Remove</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {activeProfile.mappings.map((m) => (
                        <tr key={m.id} className="hover:bg-white/[0.03]">
                          <td className="py-2 pr-3">
                            <input
                              type="text"
                              value={m.label}
                              aria-label={`Label for ${m.id}`}
                              onChange={(e) => handleUpdateMapping(m.id, { label: e.target.value })}
                              className="w-full min-w-[110px] px-2 py-1 rounded bg-white/5 border border-white/10 text-white focus:outline-none focus:border-red-500"
                            />
                          </td>
                          <td className="py-2 pr-3">
                            <select
                              value={m.inputKey}
                              aria-label={`Input key for ${m.label}`}
                              onChange={(e) =>
                                handleUpdateMapping(m.id, {
                                  inputKey: e.target.value as ControllerInputKey,
                                  isAnalog:
                                    e.target.value === 'LEFT_STICK' || e.target.value === 'RIGHT_STICK',
                                })
                              }
                              className="px-2 py-1 rounded bg-[#181C29] border border-white/10 text-white focus:outline-none focus:border-red-500"
                            >
                              {CONTROLLER_BUTTONS.map((b) => (
                                <option key={b.key} value={b.key}>
                                  {getButtonLabel(b.key, activeProfile.glyphLayout)}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="py-2 pr-3 text-slate-400">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateMapping(m.id, {
                                  comboKeys: m.comboKeys.length >= 2 ? [] : ['L1', m.inputKey === 'L1' ? 'R1' : m.inputKey],
                                })
                              }
                              className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[11px] text-slate-200 whitespace-nowrap cursor-pointer"
                            >
                              {m.comboKeys.length >= 2 ? m.comboKeys.join(' + ') : 'Single'}
                            </button>
                          </td>
                          <td className="py-2 pr-3 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                            {m.xPercent.toFixed(0)}%, {m.yPercent.toFixed(0)}%
                          </td>
                          <td className="py-2 text-right">
                            <button
                              type="button"
                              aria-label={`Delete mapping ${m.label}`}
                              onClick={() => handleDeleteMapping(m.id)}
                              className="p-1.5 rounded hover:bg-red-600/20 text-slate-400 hover:text-red-300 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'overlay' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Touch Mapping Overlay Canvas</h2>
                  <p className="text-xs text-slate-400">
                    Seret tombol virtual ke koordinat layar target, atur ukuran, transparansi, atau aktifkan overlay panduan di Android.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleAddMapping}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Button</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleToggleNativeOverlay}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors ${
                      nativeOverlayRunning || overlayPreviewActive
                        ? 'bg-red-600 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    {nativeOverlayRunning
                      ? 'Stop Android Overlay'
                      : overlayPreviewActive
                      ? 'Hide Preview Overlay'
                      : 'Toggle Overlay'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* Interactive drag-and-drop viewport */}
                <div
                  ref={overlayCanvasRef}
                  data-testid="overlay-canvas"
                  onPointerMove={handleCanvasPointerMove}
                  onPointerUp={handleCanvasPointerUp}
                  onPointerLeave={handleCanvasPointerUp}
                  className="lg:col-span-8 relative aspect-[16/9] w-full rounded-xl border border-white/15 bg-gradient-to-br from-[#0F131D] via-[#090B11] to-[#1A0D12] overflow-hidden touch-none"
                >
                  {/* subtle grid */}
                  <div
                    className="absolute inset-0 opacity-20 pointer-events-none"
                    style={{
                      backgroundImage:
                        'linear-gradient(to right, rgba(255,255,255,0.12) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.12) 1px, transparent 1px)',
                      backgroundSize: '10% 10%',
                    }}
                  />
                  <div className="absolute top-3 left-3 text-[11px] text-slate-400 pointer-events-none">
                    {activeProfile.name} · 16:9 Viewport · {overlayPreviewActive || nativeOverlayRunning ? 'Overlay Active' : 'Edit Mode'}
                  </div>

                  {activeProfile.mappings.map((m) => {
                    const selected = selectedMapping?.id === m.id;
                    const pressed = pressedButtons.has(m.inputKey);
                    const pxSize = Math.round(m.sizeDp * 0.92);
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedMappingId(m.id);
                          draggingIdRef.current = m.id;
                        }}
                        style={{
                          left: `${m.xPercent}%`,
                          top: `${m.yPercent}%`,
                          width: `${pxSize}px`,
                          height: `${pxSize}px`,
                          opacity: m.opacity,
                          transform: 'translate(-50%, -50%)',
                        }}
                        className={`absolute rounded-full flex flex-col items-center justify-center text-center cursor-grab active:cursor-grabbing border transition-colors ${
                          pressed
                            ? 'bg-red-600/90 border-red-200 text-white'
                            : selected
                            ? 'bg-red-600/45 border-red-400 text-white'
                            : m.isAnalog
                            ? 'bg-white/10 border-white/40 border-dashed text-slate-100'
                            : 'bg-red-950/55 border-red-500/60 text-red-50'
                        }`}
                        title={`${m.label} (${m.inputKey})`}
                      >
                        <span className="text-[10px] font-bold leading-none">
                          {m.isAnalog ? (m.inputKey === 'LEFT_STICK' ? 'LS' : 'RS') : m.inputKey.replace('BTN_', '').replace('DPAD_', 'D-')}
                        </span>
                        <span className="text-[8px] text-white/80 leading-tight mt-0.5 max-w-[90%] truncate">
                          {m.label}
                        </span>
                      </button>
                    );
                  })}
                </div>

                {/* Selected virtual button inspector */}
                <div className="lg:col-span-4 p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-4">
                  <h3 className="text-sm font-semibold text-white">Selected Control</h3>
                  {selectedMapping ? (
                    <div className="space-y-3.5 text-xs">
                      <label className="block space-y-1">
                        <span className="text-slate-400">Label</span>
                        <input
                          type="text"
                          value={selectedMapping.label}
                          onChange={(e) =>
                            handleUpdateMapping(selectedMapping.id, { label: e.target.value })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-white/5 border border-white/10 text-white focus:outline-none focus:border-red-500"
                        />
                      </label>

                      <label className="block space-y-1">
                        <span className="text-slate-400">Bound Physical Input</span>
                        <select
                          value={selectedMapping.inputKey}
                          onChange={(e) =>
                            handleUpdateMapping(selectedMapping.id, {
                              inputKey: e.target.value as ControllerInputKey,
                              isAnalog:
                                e.target.value === 'LEFT_STICK' || e.target.value === 'RIGHT_STICK',
                            })
                          }
                          className="w-full px-3 py-1.5 rounded-lg bg-[#181C29] border border-white/10 text-white"
                        >
                          {CONTROLLER_BUTTONS.map((b) => (
                            <option key={b.key} value={b.key}>
                              {getButtonLabel(b.key, activeProfile.glyphLayout)}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Button Size</span>
                          <span className="font-mono tabular-nums text-white">{selectedMapping.sizeDp} dp</span>
                        </div>
                        <input
                          type="range"
                          min={28}
                          max={120}
                          value={selectedMapping.sizeDp}
                          onChange={(e) =>
                            handleUpdateMapping(selectedMapping.id, { sizeDp: Number(e.target.value) })
                          }
                          className="w-full accent-red-600"
                        />
                      </label>

                      <label className="block space-y-1">
                        <div className="flex justify-between">
                          <span className="text-slate-400">Opacity</span>
                          <span className="font-mono tabular-nums text-white">
                            {Math.round(selectedMapping.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          min={0.2}
                          max={1}
                          step={0.02}
                          value={selectedMapping.opacity}
                          onChange={(e) =>
                            handleUpdateMapping(selectedMapping.id, { opacity: Number(e.target.value) })
                          }
                          className="w-full accent-red-600"
                        />
                      </label>

                      <div className="grid grid-cols-2 gap-2 font-mono tabular-nums text-[11px] text-slate-300 pt-1">
                        <div>X: {selectedMapping.xPercent.toFixed(1)}%</div>
                        <div>Y: {selectedMapping.yPercent.toFixed(1)}%</div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeleteMapping(selectedMapping.id)}
                        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-red-950/50 hover:bg-red-900/60 border border-red-500/30 text-red-200 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove Control</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Pilih tombol di kanvas untuk mengubah posisinya atau tambahkan kontrol baru.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'testing' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <section className="lg:col-span-7 p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="text-sm font-semibold text-white">Live Hardware & Virtual Testing</h2>
                    <p className="text-xs text-slate-400">
                      Tekan tombol controller fisik, klik tombol SVG, atau gunakan keyboard (WASD, J/K/U/I, Q/E, panah).
                    </p>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-slate-300 whitespace-nowrap cursor-pointer">
                    <input
                      type="checkbox"
                      checked={keyboardCapture}
                      onChange={(e) => setKeyboardCapture(e.target.checked)}
                      className="accent-red-600"
                    />
                    <span>Keyboard test</span>
                  </label>
                </div>

                <ControllerVisualizerSvg
                  glyphLayout={activeProfile.glyphLayout}
                  pressedButtons={pressedButtons}
                  leftStick={processedLeft}
                  rightStick={processedRight}
                  leftTrigger={leftTrigger}
                  rightTrigger={rightTrigger}
                  onPressToggle={handleToggleVirtualPress}
                />

                <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
                  {CONTROLLER_BUTTONS.filter((b) => b.group !== 'stick').map((b) => {
                    const active = pressedButtons.has(b.key);
                    return (
                      <button
                        key={b.key}
                        type="button"
                        onPointerDown={() => handleToggleVirtualPress(b.key, true)}
                        onPointerUp={() => handleToggleVirtualPress(b.key, false)}
                        onPointerLeave={() => handleToggleVirtualPress(b.key, false)}
                        className={`px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                          active
                            ? 'bg-red-600 border-red-300 text-white'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {getButtonLabel(b.key, activeProfile.glyphLayout)}
                      </button>
                    );
                  })}
                </div>
              </section>

              <section className="lg:col-span-5 p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-4">
                <h2 className="text-sm font-semibold text-white">Analog Deadzone Readout</h2>
                <div className="grid grid-cols-2 gap-4">
                  {[
                    { title: 'Left Stick', vec: processedLeft, raw: rawLeftStick },
                    { title: 'Right Stick', vec: processedRight, raw: rawRightStick },
                  ].map((s) => (
                    <div key={s.title} className="space-y-2 text-center">
                      <div className="text-xs text-slate-300 font-medium">{s.title}</div>
                      <svg viewBox="0 0 100 100" className="w-28 h-28 mx-auto">
                        <circle cx="50" cy="50" r="44" fill="#0B0D12" stroke="#334155" strokeWidth="1.5" />
                        <circle
                          cx="50"
                          cy="50"
                          r={activeProfile.analogDeadzone * 44}
                          fill="rgba(220,38,38,0.14)"
                          stroke="rgba(248,113,113,0.6)"
                          strokeDasharray="3 2"
                        />
                        <circle
                          cx={50 + s.vec.x * 40}
                          cy={50 + s.vec.y * 40}
                          r="6"
                          fill={s.vec.inDeadzone ? '#64748B' : '#DC2626'}
                        />
                      </svg>
                      <div className="text-[11px] font-mono tabular-nums text-slate-300">
                        X: {s.vec.x.toFixed(2)} · Y: {s.vec.y.toFixed(2)}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {s.vec.inDeadzone ? 'Inside deadzone' : `Magnitude ${s.vec.magnitude.toFixed(2)}`}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="pt-3 border-t border-white/10 space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-slate-400">L2 Trigger</span>
                    <span className="font-mono tabular-nums text-white">{Math.round(leftTrigger * 100)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">R2 Trigger</span>
                    <span className="font-mono tabular-nums text-white">{Math.round(rightTrigger * 100)}%</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-400">Active Combos</span>
                    <span className="font-mono text-red-300">
                      {activeCombos.length > 0 ? activeCombos.join(', ') : 'None'}
                    </span>
                  </div>
                </div>
              </section>
            </div>
          )}

          {activeTab === 'profiles' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-white">Game Profiles Library</h2>
                  <p className="text-xs text-slate-400">
                    Setiap game menyimpan koordinat tombol, sensitivitas, deadzone, dan layout sendiri.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/json"
                    onChange={handleImportJson}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import JSON</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportJson}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Active</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {profiles.map((p) => {
                  const isActive = p.id === activeProfile.id;
                  return (
                    <div
                      key={p.id}
                      className={`p-5 rounded-xl border space-y-3 ${
                        isActive
                          ? 'bg-red-600/10 border-red-500/50'
                          : 'bg-[#131722]/90 border-white/10'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="text-sm font-semibold text-white">{p.name}</h3>
                          <p className="text-[11px] font-mono text-slate-400">
                            {p.targetPackage || 'Universal / custom target'}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleSelectProfile(p.id)}
                          className={`px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap cursor-pointer ${
                            isActive
                              ? 'bg-red-600 text-white'
                              : 'bg-white/10 hover:bg-white/20 text-white'
                          }`}
                        >
                          {isActive ? 'Active' : 'Activate'}
                        </button>
                      </div>
                      <p className="text-xs text-slate-300 leading-relaxed">{p.description}</p>
                      <div className="text-[11px] text-slate-400 tabular-nums pt-2 border-t border-white/10">
                        {p.mappings.length} bindings · Deadzone {Math.round(p.analogDeadzone * 100)}% · Sensitivity {p.analogSensitivity.toFixed(2)}×
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'settings' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
              <section className="p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-4">
                <h2 className="text-sm font-semibold text-white">Controller & Performance Settings</h2>

                <div className="space-y-2 text-xs">
                  <div className="text-slate-400">Performance Mode</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(['low-latency', 'balanced', 'battery-saver'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => updatePerf({ performanceMode: mode })}
                        className={`px-3 py-2 rounded-lg border text-xs font-medium capitalize cursor-pointer ${
                          perf.performanceMode === mode
                            ? 'bg-red-600/20 border-red-500/50 text-red-200'
                            : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {mode.replace('-', ' ')}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2.5 text-xs pt-2 border-t border-white/10">
                  {[
                    { key: 'disconnectNotification' as const, label: 'Notifikasi saat controller terputus' },
                    { key: 'autoSwitchProfileByDevice' as const, label: 'Otomatis muat profil berdasarkan perangkat' },
                    { key: 'hapticFeedback' as const, label: 'Haptic feedback jika didukung perangkat' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex items-center justify-between gap-3 py-2 cursor-pointer"
                    >
                      <span className="text-slate-200">{item.label}</span>
                      <input
                        type="checkbox"
                        checked={perf[item.key]}
                        onChange={(e) => updatePerf({ [item.key]: e.target.checked })}
                        className="accent-red-600"
                      />
                    </label>
                  ))}
                </div>
              </section>

              <section className="p-5 rounded-xl bg-[#131722]/90 border border-white/10 space-y-3 text-xs">
                <h2 className="text-sm font-semibold text-white">Android Compatibility Report</h2>
                <div className="divide-y divide-white/10">
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">Runtime Environment</span>
                    <span className="text-white font-medium">{capabilities.runtime}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">Compatibility Range</span>
                    <span className="text-white font-medium text-right">{capabilities.androidCompatibilityRange}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">InputDevice / KeyEvent / MotionEvent</span>
                    <span className="text-white font-medium">{capabilities.supportsInputDeviceApi ? 'Available' : 'Unavailable'}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">BatteryState API (Android 12+)</span>
                    <span className="text-white font-medium">{capabilities.supportsBatteryStateApi ? 'Supported' : 'Device/browser fallback'}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">Overlay Permission</span>
                    <span className="text-white font-medium">{capabilities.canDrawOverlays ? 'Granted' : 'Not granted'}</span>
                  </div>
                  <div className="py-2 flex justify-between gap-4">
                    <span className="text-slate-400">Silent Cross-App Touch Injection</span>
                    <span className="text-red-300 font-medium">Blocked by Android security model</span>
                  </div>
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
