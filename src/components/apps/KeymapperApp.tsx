import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Crosshair,
  Edit3,
  Eye,
  EyeOff,
  Gamepad2,
  Hand,
  Home,
  Info,
  Keyboard,
  Layers,
  Lock,
  Menu,
  Mouse,
  Move,
  PanelLeftClose,
  PanelLeftOpen,
  Play,
  Plus,
  RotateCcw,
  Save,
  Settings2,
  ShieldAlert,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  Wifi,
  WifiOff,
  X,
  Zap,
} from 'lucide-react';
import type { AppId } from '../../data/types';
import { parseInstalledGamesJson } from '../../utils/gameBoosterEngine';
import {
  JOYSTICK_DEADZONE_DEFAULT,
  JOYSTICK_DEADZONE_MAX,
  JOYSTICK_DEADZONE_MIN,
  NODE_COLOR_PALETTE,
  RAPID_TAP_DEFAULT_MS,
  RAPID_TAP_MAX_MS,
  RAPID_TAP_MIN_MS,
  buildPresetNodes,
  clampButtonSize,
  clampCoordPercent,
  clampDeadZone,
  clampOpacity,
  clampRapidTapIntervalMs,
  clampSensitivity,
  createNodeByType,
  createStarterProfiles,
  detectKeyConflicts,
  duplicateNode,
  formatKeyBadge,
  getDefaultCompatibilityInfo,
  loadActiveKeymapProfileId,
  loadKeymapProfiles,
  normalizeKeyboardEventKey,
  parseCompatibilityInfoJson,
  parseDetectedInputDevicesJson,
  reorderNodeLayer,
  saveActiveKeymapProfileId,
  saveKeymapProfiles,
  type DetectedInputDevice,
  type KeyMappingType,
  type KeymapperCompatibilityInfo,
  type KeymapPresetId,
  type KeymapProfile,
} from '../../utils/keymapperEngine';
import { KeymapperCanvas } from './keymapper/KeymapperCanvas';
import {
  KeymapperAboutPanel,
  KeymapperAdvancedPanel,
  KeymapperOverlaySettingsPanel,
  KeymapperProfilesPanel,
} from './keymapper/KeymapperPanels';
import { NeonToggle } from './xgame/XGamePrimitives';

type KeymapperTab = 'home' | 'mapping' | 'profiles' | 'overlay' | 'advanced' | 'about';

interface KeymapperAppProps {
  batteryPercent: number | null;
  batteryCharging: boolean;
  onNotify?: (title: string, message: string) => void;
  onLaunchApp?: (appId: AppId) => void;
  onOpenSettings?: () => void;
}

const SIDEBAR_ITEMS: Array<{ id: KeymapperTab; label: string; icon: typeof Home }> = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'mapping', label: 'Key Mapping', icon: Crosshair },
  { id: 'profiles', label: 'Game Profiles', icon: Gamepad2 },
  { id: 'overlay', label: 'Overlay Settings', icon: Layers },
  { id: 'advanced', label: 'Advanced', icon: Settings2 },
  { id: 'about', label: 'About', icon: Info },
];

const QUICK_PRESETS: Array<{ id: KeymapPresetId; label: string; icon: typeof Crosshair }> = [
  { id: 'fps', label: 'FPS Mode', icon: Crosshair },
  { id: 'moba', label: 'MOBA Mode', icon: Zap },
  { id: 'rpg', label: 'RPG Mode', icon: ShieldAlert },
  { id: 'racing', label: 'Racing Mode', icon: Move },
  { id: 'custom', label: 'Custom Mode', icon: Sparkles },
];

export function KeymapperApp({
  batteryPercent,
  onNotify,
  onLaunchApp,
  onOpenSettings,
}: KeymapperAppProps) {
  const [tab, setTab] = useState<KeymapperTab>('home');
  const [profiles, setProfiles] = useState<KeymapProfile[]>(() => loadKeymapProfiles());
  const [activeProfileId, setActiveProfileId] = useState<string>(() => {
    const initial = loadKeymapProfiles();
    const saved = loadActiveKeymapProfileId();
    return initial.some((p) => p.id === saved) ? saved : initial[0]?.id ?? '';
  });
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [bindingNodeId, setBindingNodeId] = useState<string | null>(null);
  const [bindingTargetSlot, setBindingTargetSlot] = useState<
    'main' | 'up' | 'down' | 'left' | 'right' | 'scrollUp' | 'scrollDown'
  >('main');
  const [pendingConflict, setPendingConflict] = useState<{
    key: string;
    nodeId: string;
    slot: 'main' | 'up' | 'down' | 'left' | 'right' | 'scrollUp' | 'scrollDown';
    otherLabels: string[];
  } | null>(null);

  const [keymappingArmed, setKeymappingArmed] = useState<boolean>(false);
  const [editMode, setEditMode] = useState<boolean>(true);
  const [floatingVisible, setFloatingVisible] = useState<boolean>(false);
  const [floatingCollapsed, setFloatingCollapsed] = useState<boolean>(true);
  const [floatingPos, setFloatingPos] = useState<{ x: number; y: number }>({ x: 24, y: 74 });
  const floatingDragRef = useRef<{ dx: number; dy: number; startX: number; startY: number; moved: boolean } | null>(null);
  const [rapidPulseCounts, setRapidPulseCounts] = useState<Record<string, number>>({});
  const rootRef = useRef<HTMLDivElement | null>(null);
  const mainRef = useRef<HTMLElement | null>(null);
  const lastWheelTsRef = useRef<number>(0);
  const wheelClearTimerRef = useRef<number | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const [devices, setDevices] = useState<DetectedInputDevice[]>([]);
  const [pressedKeys, setPressedKeys] = useState<Set<string>>(() => new Set());
  const [lastMouseLog, setLastMouseLog] = useState<string>('');
  const [overlayRunning, setOverlayRunning] = useState<boolean>(false);
  const [accessibilityEnabled, setAccessibilityEnabled] = useState<boolean>(false);
  const [compatibility, setCompatibility] = useState<KeymapperCompatibilityInfo>(() =>
    getDefaultCompatibilityInfo()
  );
  const [backdropDataUrl, setBackdropDataUrl] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [uiFps, setUiFps] = useState<number | null>(null);
  const [ramText, setRamText] = useState<string>('N/A');
  const [clockText, setClockText] = useState<string>(() =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );
  const [dirty, setDirty] = useState<boolean>(false);

  const activeProfile = useMemo(
    () => profiles.find((p) => p.id === activeProfileId) ?? profiles[0],
    [profiles, activeProfileId]
  );

  const selectedNode = useMemo(
    () => activeProfile?.nodes.find((n) => n.id === selectedNodeId) ?? null,
    [activeProfile, selectedNodeId]
  );

  const conflicts = useMemo(
    () => (activeProfile ? detectKeyConflicts(activeProfile.nodes) : []),
    [activeProfile]
  );

  const notify = useCallback(
    (title: string, message: string) => {
      onNotify?.(title, message);
    },
    [onNotify]
  );

  // Sync status from Android native bridge
  const refreshNativeState = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge) return;
    try {
      if (typeof bridge.keymapperGetInputDevicesJson === 'function') {
        setDevices(parseDetectedInputDevicesJson(bridge.keymapperGetInputDevicesJson()));
      }
      if (typeof bridge.keymapperIsAccessibilityEnabled === 'function') {
        setAccessibilityEnabled(Boolean(bridge.keymapperIsAccessibilityEnabled()));
      }
      if (typeof bridge.keymapperIsOverlayRunning === 'function') {
        setOverlayRunning(Boolean(bridge.keymapperIsOverlayRunning()));
      }
      if (typeof bridge.keymapperGetCompatibilityJson === 'function') {
        setCompatibility(parseCompatibilityInfoJson(bridge.keymapperGetCompatibilityJson()));
      } else if (typeof bridge.keymapperHasOverlayPermission === 'function') {
        const granted = Boolean(bridge.keymapperHasOverlayPermission());
        setCompatibility((prev) => ({
          ...prev,
          overlayPermissionGranted: granted,
          isNativeAndroid: true,
        }));
      }
    } catch {
      // ignore preview errors
    }
  }, []);

  useEffect(() => {
    refreshNativeState();
    const onDevicesEvent = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      if (typeof detail === 'string') {
        setDevices(parseDetectedInputDevicesJson(detail));
      } else {
        refreshNativeState();
      }
    };
    const onNativeInputEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ key?: string; action?: string; x?: number; y?: number }>).detail;
      if (!detail || !detail.key) return;
      if (detail.action === 'down') {
        setPressedKeys((prev) => {
          const next = new Set(prev);
          next.add(detail.key as string);
          return next;
        });
      } else if (detail.action === 'up') {
        setPressedKeys((prev) => {
          const next = new Set(prev);
          next.delete(detail.key as string);
          return next;
        });
      }
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('nexora:keymapper-devices', onDevicesEvent as EventListener);
    window.addEventListener('nexora:keymapper-input', onNativeInputEvent as EventListener);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('nexora:keymapper-devices', onDevicesEvent as EventListener);
      window.removeEventListener('nexora:keymapper-input', onNativeInputEvent as EventListener);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshNativeState]);

  // Honest UI FPS & JS heap RAM meter (never fabricated)
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let rafId = 0;
    const loop = (now: number) => {
      frames += 1;
      if (now - last >= 1000) {
        setUiFps(Math.min(120, Math.round((frames * 1000) / (now - last))));
        frames = 0;
        last = now;
        const mem = (performance as Performance & {
          memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number };
        }).memory;
        if (mem && Number.isFinite(mem.usedJSHeapSize) && mem.usedJSHeapSize > 0) {
          const mb = mem.usedJSHeapSize / (1024 * 1024);
          setRamText(mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`);
        } else {
          setRamText('N/A');
        }
        setClockText(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      }
      rafId = requestAnimationFrame(loop);
    };
    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Auto-save when enabled
  useEffect(() => {
    if (activeProfile?.settings.autoSave) {
      saveKeymapProfiles(profiles);
    }
  }, [profiles, activeProfile?.settings.autoSave]);

  useEffect(() => {
    if (activeProfileId) {
      saveActiveKeymapProfileId(activeProfileId);
    }
  }, [activeProfileId]);

  // Sync live active profile, editMode, and lockButtons to Android native overlay when running
  useEffect(() => {
    if (!overlayRunning || !activeProfile) return;
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (!bridge) return;
    try {
      bridge.keymapperUpdateOverlayConfigJson?.(JSON.stringify(activeProfile));
      bridge.keymapperSetOverlayEditMode?.(editMode);
      bridge.keymapperSetOverlayLocked?.(activeProfile.settings.lockButtons);
    } catch {
      // ignore preview errors
    }
  }, [overlayRunning, activeProfile, editMode]);

  // Live Rapid Tap pulse simulation while in Play Mode and key is held
  useEffect(() => {
    if (editMode || !activeProfile) {
      setRapidPulseCounts({});
      return;
    }
    const activeRapidNodes = activeProfile.nodes.filter(
      (n) => n.type === 'rapid_tap' && pressedKeys.has(n.keyBinding)
    );
    if (activeRapidNodes.length === 0) {
      setRapidPulseCounts({});
      return;
    }
    const timers: number[] = [];
    for (const node of activeRapidNodes) {
      const intervalMs = clampRapidTapIntervalMs(node.rapidTapIntervalMs ?? RAPID_TAP_DEFAULT_MS);
      setRapidPulseCounts((prev) => ({ ...prev, [node.id]: (prev[node.id] ?? 0) + 1 }));
      const timerId = window.setInterval(() => {
        setRapidPulseCounts((prev) => ({ ...prev, [node.id]: (prev[node.id] ?? 0) + 1 }));
      }, intervalMs);
      timers.push(timerId);
    }
    return () => {
      for (const t of timers) window.clearInterval(t);
    };
  }, [editMode, activeProfile, pressedKeys]);

  // Smoothly reset main content scroll when switching tabs
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  }, [tab]);

  useEffect(() => {
    return () => {
      if (wheelClearTimerRef.current !== null) {
        window.clearTimeout(wheelClearTimerRef.current);
      }
    };
  }, []);

  const updateActiveProfile = useCallback(
    (updater: (prev: KeymapProfile) => KeymapProfile) => {
      setProfiles((prev) =>
        prev.map((p) => (p.id === activeProfileId ? { ...updater(p), updatedAtMs: Date.now() } : p))
      );
      setDirty(true);
    },
    [activeProfileId]
  );

  const applyKeyBinding = useCallback(
    (
      nodeId: string,
      slot: 'main' | 'up' | 'down' | 'left' | 'right' | 'scrollUp' | 'scrollDown',
      key: string
    ) => {
      updateActiveProfile((prof) => ({
        ...prof,
        nodes: prof.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          if (slot === 'main') return { ...n, keyBinding: key };
          return {
            ...n,
            secondaryKeys: {
              ...n.secondaryKeys,
              [slot]: key,
            },
          };
        }),
      }));
    },
    [updateActiveProfile]
  );

  const commitBindingWithConflictCheck = useCallback(
    (
      nodeId: string,
      slot: 'main' | 'up' | 'down' | 'left' | 'right' | 'scrollUp' | 'scrollDown',
      key: string
    ) => {
      if (!activeProfile) return;
      const others = activeProfile.nodes.filter((n) => {
        if (n.id === nodeId) return false;
        if (n.type === 'wasd' || n.type === 'joystick') {
          return (
            (n.secondaryKeys?.up ?? 'W') === key ||
            (n.secondaryKeys?.down ?? 'S') === key ||
            (n.secondaryKeys?.left ?? 'A') === key ||
            (n.secondaryKeys?.right ?? 'D') === key
          );
        }
        if (n.type === 'scroll') {
          return (
            (n.secondaryKeys?.scrollUp ?? 'ScrollUp') === key ||
            (n.secondaryKeys?.scrollDown ?? 'ScrollDown') === key
          );
        }
        return n.keyBinding === key;
      });
      if (others.length > 0 && key !== 'MouseMove') {
        setPendingConflict({
          key,
          nodeId,
          slot,
          otherLabels: others.map((o) => o.label),
        });
      } else {
        applyKeyBinding(nodeId, slot, key);
        notify('NEXORA KEYMAPPER', `Tombol berhasil diatur ke "${formatKeyBadge(key)}".`);
      }
      setBindingNodeId(null);
    },
    [activeProfile, applyKeyBinding, notify]
  );

  // Real Keyboard, Mouse & Scroll Event Capture
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput =
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');
      const normalized = normalizeKeyboardEventKey(e);

      if (bindingNodeId) {
        e.preventDefault();
        e.stopPropagation();
        commitBindingWithConflictCheck(bindingNodeId, bindingTargetSlot, normalized);
        return;
      }

      if (inInput) return;
      setPressedKeys((prev) => {
        if (prev.has(normalized)) return prev;
        const next = new Set(prev);
        next.add(normalized);
        return next;
      });
    };

    const onKeyUp = (e: KeyboardEvent) => {
      const normalized = normalizeKeyboardEventKey(e);
      setPressedKeys((prev) => {
        if (!prev.has(normalized)) return prev;
        const next = new Set(prev);
        next.delete(normalized);
        return next;
      });
    };

    const onBlur = () => {
      setPressedKeys(new Set());
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [bindingNodeId, bindingTargetSlot, commitBindingWithConflictCheck]);

  // Floating bubble drag (distinguishes tap vs drag cleanly)
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!floatingDragRef.current || !rootRef.current) return;
      const dist = Math.hypot(
        e.clientX - floatingDragRef.current.startX,
        e.clientY - floatingDragRef.current.startY
      );
      if (dist > 4) floatingDragRef.current.moved = true;
      const rect = rootRef.current.getBoundingClientRect();
      setFloatingPos({
        x: Math.max(8, Math.min(rect.width - 64, e.clientX - rect.left - floatingDragRef.current.dx)),
        y: Math.max(48, Math.min(rect.height - 64, e.clientY - rect.top - floatingDragRef.current.dy)),
      });
    };
    const onUp = () => {
      if (floatingDragRef.current && !floatingDragRef.current.moved) {
        setFloatingCollapsed((c) => !c);
      }
      floatingDragRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleSaveProfile = () => {
    saveKeymapProfiles(profiles);
    setDirty(false);
    const bridge = window.NexoraAndroidBridge;
    if (bridge && activeProfile && typeof bridge.keymapperSetActiveProfileId === 'function') {
      try {
        bridge.keymapperSetActiveProfileId(activeProfile.id);
      } catch {
        // ignore
      }
    }
    notify('NEXORA KEYMAPPER', `Profil "${activeProfile?.gameName ?? ''}" berhasil disimpan.`);
  };

  const handleResetCurrentProfile = () => {
    if (!activeProfile) return;
    updateActiveProfile((prof) => ({
      ...prof,
      nodes: buildPresetNodes(prof.presetMode),
    }));
    setSelectedNodeId(null);
    notify('NEXORA KEYMAPPER', `Tata letak preset "${activeProfile.profileName}" direset.`);
  };

  const handleApplyPreset = (preset: KeymapPresetId) => {
    const labelMap: Record<KeymapPresetId, string> = {
      fps: 'FPS Mode',
      moba: 'MOBA Mode',
      rpg: 'RPG Mode',
      racing: 'Racing Mode',
      custom: 'Custom Mode',
    };
    updateActiveProfile((prof) => ({
      ...prof,
      presetMode: preset,
      profileName: labelMap[preset],
      nodes: buildPresetNodes(preset),
    }));
    setSelectedNodeId(null);
    notify('Preset Diterapkan', `${labelMap[preset]} aktif untuk ${activeProfile?.gameName ?? 'Game'}.`);
  };

  const handleAddTool = (type: KeyMappingType, customMode?: boolean) => {
    if (!activeProfile) return;
    const node = createNodeByType(type, activeProfile.nodes.length);
    if (customMode) {
      node.label = 'Custom Key';
      node.keyBinding = 'G';
    }
    updateActiveProfile((prof) => ({
      ...prof,
      nodes: [...prof.nodes, node],
    }));
    setSelectedNodeId(node.id);
    if (customMode) {
      setBindingTargetSlot('main');
      setBindingNodeId(node.id);
    }
  };

  const handleDeleteSelected = () => {
    if (!selectedNodeId) return;
    updateActiveProfile((prof) => ({
      ...prof,
      nodes: prof.nodes.filter((n) => n.id !== selectedNodeId),
    }));
    setSelectedNodeId(null);
  };

  const handleMoveNode = useCallback(
    (nodeId: string, xPercent: number, yPercent: number) => {
      updateActiveProfile((prof) => ({
        ...prof,
        nodes: prof.nodes.map((n) => (n.id === nodeId ? { ...n, xPercent, yPercent } : n)),
      }));
    },
    [updateActiveProfile]
  );

  const handleToggleArmed = () => {
    const next = !keymappingArmed;
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.keymapperSetArmed === 'function') {
      try {
        bridge.keymapperSetArmed(next);
      } catch {
        // ignore
      }
    }
    setKeymappingArmed(next);
    notify(
      'NEXORA KEYMAPPER',
      next
        ? accessibilityEnabled
          ? 'Touch Mapping diaktifkan via AccessibilityService.'
          : 'Mode simulasi Keymapper aktif. Aktifkan izin Accessibility di Android untuk touch injection nyata.'
        : 'Touch Mapping dinonaktifkan.'
    );
  };

  const handleEmergencyStop = () => {
    setKeymappingArmed(false);
    setPressedKeys(new Set());
    setOverlayRunning(false);
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.keymapperEmergencyStop === 'function') {
      try {
        bridge.keymapperEmergencyStop();
      } catch {
        // ignore
      }
    }
    notify('Emergency Stop', 'Seluruh mapping & overlay langsung dihentikan.');
  };

  const handleToggleNativeOverlay = () => {
    const bridge = window.NexoraAndroidBridge;
    if (!bridge) {
      setFloatingVisible((v) => !v);
      notify('Overlay Preview', 'Menampilkan floating overlay internal NEXORA di dalam pratinjau web.');
      return;
    }
    try {
      if (overlayRunning) {
        bridge.keymapperSetOverlayEnabled?.(false, activeProfile?.gameName ?? 'NEXORA');
        setOverlayRunning(false);
        notify('Overlay Android', 'Floating overlay dimatikan.');
      } else {
        const started = bridge.keymapperSetOverlayEnabled?.(true, activeProfile?.gameName ?? 'NEXORA');
        if (started === false) {
          notify('Izin Diperlukan', 'Aktifkan izin "Display over other apps" untuk NEXORA.');
        } else {
          setOverlayRunning(true);
          notify('Overlay Android', 'Floating overlay diaktifkan.');
        }
      }
    } catch {
      setFloatingVisible((v) => !v);
    }
  };

  const handleScanInstalledGames = () => {
    const bridge = window.NexoraAndroidBridge;
    if (!bridge || typeof bridge.xgameGetInstalledGamesJson !== 'function') {
      notify(
        'Deteksi Game',
        'Pemindaian PackageManager hanya tersedia pada APK Android. Anda dapat menambahkan game secara manual.'
      );
      return;
    }
    try {
      const detected = parseInstalledGamesJson(bridge.xgameGetInstalledGamesJson());
      if (detected.length === 0) {
        notify('Deteksi Game', 'Tidak ada game CATEGORY_GAME tambahan yang terdeteksi.');
        return;
      }
      setProfiles((prev) => {
        const existingPkgs = new Set(prev.map((p) => p.gamePackageName));
        const additions: KeymapProfile[] = detected
          .filter((g) => !existingPkgs.has(g.packageName))
          .map((g, idx) => ({
            id: `scan-${Date.now()}-${idx}`,
            gamePackageName: g.packageName,
            gameName: g.label,
            profileName: 'Custom Mode',
            presetMode: 'custom',
            nodes: buildPresetNodes('fps'),
            settings: { ...activeProfile.settings },
            isTemplate: false,
            updatedAtMs: Date.now(),
          }));
        return [...prev, ...additions];
      });
      notify('Deteksi Game', `${detected.length} game Android terdeteksi dan disinkronkan.`);
    } catch {
      notify('Deteksi Game', 'Gagal membaca daftar game terpasang.');
    }
  };

  const handleTogglePointerLock = (next: boolean) => {
    updateActiveProfile((prof) => ({
      ...prof,
      settings: { ...prof.settings, pointerLockEnabled: next },
    }));
    if (next && rootRef.current && typeof rootRef.current.requestPointerLock === 'function') {
      try {
        // Only hint capability; avoid abrupt lock on click
        notify('Pointer Lock', 'Opsi Pointer Lock diaktifkan untuk kontrol kamera mouse (jika didukung).');
      } catch {
        // ignore
      }
    }
  };

  const handleCanvasMouseDown = (e: React.MouseEvent) => {
    if (bindingNodeId) {
      e.preventDefault();
      const map: Record<number, string> = { 0: 'MouseLeft', 1: 'MouseMiddle', 2: 'MouseRight' };
      const mapped = map[e.button];
      if (mapped) commitBindingWithConflictCheck(bindingNodeId, bindingTargetSlot, mapped);
      return;
    }
    const label = e.button === 0 ? 'Left Click (LMB)' : e.button === 2 ? 'Right Click (RMB)' : 'Middle Click (MMB)';
    const key = e.button === 0 ? 'MouseLeft' : e.button === 2 ? 'MouseRight' : 'MouseMiddle';
    setLastMouseLog(`${label} @ (${Math.round(e.clientX)}, ${Math.round(e.clientY)})`);
    setPressedKeys((prev) => new Set(prev).add(key));
  };

  const handleCanvasMouseUp = (e: React.MouseEvent) => {
    const key = e.button === 0 ? 'MouseLeft' : e.button === 2 ? 'MouseRight' : 'MouseMiddle';
    setPressedKeys((prev) => {
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const handleCanvasWheel = (e: React.WheelEvent) => {
    // Never preventDefault here — normal mouse wheel / trackpad scrolling must remain completely smooth.
    // Only record wheel telemetry when binding a key or viewing the Advanced Live Tester tab, throttled.
    if (!bindingNodeId && tab !== 'advanced') return;
    const now = performance.now();
    if (now - lastWheelTsRef.current < 120) return;
    lastWheelTsRef.current = now;
    const dir = e.deltaY < 0 ? 'ScrollUp' : 'ScrollDown';
    setLastMouseLog(`${dir === 'ScrollUp' ? 'Scroll Up' : 'Scroll Down'} (deltaY: ${Math.round(e.deltaY)})`);
    setPressedKeys((prev) => new Set(prev).add(dir));
    if (wheelClearTimerRef.current !== null) {
      window.clearTimeout(wheelClearTimerRef.current);
    }
    wheelClearTimerRef.current = window.setTimeout(() => {
      setPressedKeys((prev) => {
        const next = new Set(prev);
        next.delete('ScrollUp');
        next.delete('ScrollDown');
        return next;
      });
      wheelClearTimerRef.current = null;
    }, 180);
  };

  if (!activeProfile) return null;

  const isEditorTab = tab === 'home' || tab === 'mapping';

  return (
    <div
      ref={rootRef}
      onMouseDown={handleCanvasMouseDown}
      onMouseUp={handleCanvasMouseUp}
      onWheel={handleCanvasWheel}
      onContextMenu={(e) => {
        if (bindingNodeId) e.preventDefault();
      }}
      className="nexora-booster-root relative flex flex-col h-full w-full overflow-hidden text-slate-100 select-none"
    >
      {/* Top Header */}
      <header className="shrink-0 h-14 px-3 sm:px-4 border-b border-purple-500/25 bg-[#070818]/90 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(139,92,246,0.65)]">
            <Keyboard className="w-4 h-4 text-white" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-sm sm:text-[15px] font-black tracking-wide text-white truncate">
              NEXORA <span className="bg-gradient-to-r from-purple-400 to-sky-400 bg-clip-text text-transparent">KEYMAPPER</span>
            </div>
            <div className="text-[10px] text-slate-400 truncate">
              Map Your Keys, Play Your Way
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleArmed}
            className={`hidden md:inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold transition-colors ${
              keymappingArmed
                ? 'border-purple-400/80 bg-purple-600/25 text-purple-100 shadow-[0_0_14px_rgba(168,85,247,0.35)]'
                : 'border-slate-600/70 bg-slate-900/70 text-slate-300'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5 text-purple-300" />
            {keymappingArmed ? 'Gaming Mode Active' : 'Gaming Mode Ready'}
          </button>

          <span className="hidden lg:inline-flex items-center gap-1 rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-1 text-[10.5px] font-semibold text-sky-200 tabular-nums">
            {devices.length > 0 ? `${devices.length} Device Connected` : '0 External Device'}
          </span>

          <button
            type="button"
            onClick={handleSaveProfile}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/50 bg-purple-600/25 hover:bg-purple-600/40 px-2.5 sm:px-3 py-1.5 text-[11px] font-bold text-white"
          >
            <Save className="w-3.5 h-3.5 text-sky-300" />
            <span className="hidden sm:inline">{dirty ? 'Save Profile*' : 'Save Profile'}</span>
          </button>

          <button
            type="button"
            onClick={handleResetCurrentProfile}
            title="Reset Configuration"
            aria-label="Reset Configuration"
            className="inline-flex items-center justify-center w-8 h-8 rounded-lg border border-slate-700/80 bg-slate-900/80 hover:bg-slate-800 text-slate-200"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </header>

      {/* Main Layout — independent scroll containers for sidebar & content */}
      <div className="flex flex-1 min-h-0 min-w-0 flex-col md:flex-row">
        {/* Compact Mobile Navigation Toggle Bar (< md) */}
        <div className="md:hidden shrink-0 border-b border-purple-500/20 bg-[#060716]/95 px-2.5 py-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            className="inline-flex items-center gap-2 rounded-lg border border-purple-400/35 bg-purple-950/40 hover:bg-purple-900/50 px-2.5 py-1.5 text-xs font-bold text-white shrink-0"
          >
            {mobileMenuOpen ? <X className="w-3.5 h-3.5 text-sky-300" /> : <Menu className="w-3.5 h-3.5 text-sky-300" />}
            <span>{SIDEBAR_ITEMS.find((i) => i.id === tab)?.label ?? 'Menu'}</span>
          </button>

          {/* Quick compact horizontal pill-free nav strip when collapsed */}
          <nav
            aria-label="Quick navigation"
            className="nexora-keymapper-sidebar-scroll flex items-center gap-1 min-w-0 pb-0.5"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  title={item.label}
                  aria-label={item.label}
                  className={`shrink-0 rounded-lg p-1.5 border transition-colors ${
                    active
                      ? 'bg-gradient-to-r from-purple-600/90 to-indigo-600/80 text-white border-purple-400/60 shadow-[0_0_12px_rgba(139,92,246,0.4)]'
                      : 'text-slate-300 border-transparent hover:bg-purple-950/40'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              );
            })}
          </nav>
        </div>

        {/* Collapsible Mobile Menu Drawer */}
        {mobileMenuOpen && (
          <nav
            aria-label="NEXORA Keymapper Menu"
            className="md:hidden shrink-0 max-h-56 nexora-keymapper-scroll border-b border-purple-500/25 bg-[#060716] p-2 space-y-1"
          >
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-all text-left ${
                    active
                      ? 'bg-gradient-to-r from-purple-600/90 to-indigo-600/80 text-white shadow-[0_0_16px_rgba(139,92,246,0.4)] border border-purple-400/50'
                      : 'text-slate-300 hover:text-white hover:bg-purple-950/40 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        )}

        {/* Desktop / Tablet Sidebar (md+) — independently vertically scrollable & collapsible */}
        <aside
          className={`hidden md:flex flex-col shrink-0 min-h-0 border-r border-purple-500/20 bg-[#060716]/95 transition-[width] duration-200 ${
            sidebarCollapsed ? 'w-[68px]' : 'w-52'
          }`}
        >
          <div className={`shrink-0 flex items-center border-b border-purple-500/15 p-2.5 ${sidebarCollapsed ? 'justify-center' : 'justify-between'}`}>
            {!sidebarCollapsed && (
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-purple-300/90 truncate">
                Navigation
              </span>
            )}
            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              title={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              aria-label={sidebarCollapsed ? 'Perluas sidebar' : 'Ciutkan sidebar'}
              className="inline-flex items-center justify-center rounded-lg border border-purple-500/25 bg-slate-900/70 hover:bg-purple-900/40 p-1.5 text-slate-300 hover:text-white"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-3.5 h-3.5 text-sky-300" />
              ) : (
                <PanelLeftClose className="w-3.5 h-3.5 text-sky-300" />
              )}
            </button>
          </div>

          <div className="nexora-keymapper-sidebar-scroll flex-1 min-h-0 p-2.5 flex flex-col justify-between gap-3">
            <nav aria-label="Sidebar navigation" className="flex flex-col gap-1">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    title={sidebarCollapsed ? item.label : undefined}
                    className={`relative flex items-center rounded-xl py-2.5 text-xs font-semibold transition-all whitespace-nowrap ${
                      sidebarCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3 text-left'
                    } ${
                      active
                        ? 'bg-gradient-to-r from-purple-600/90 to-indigo-600/80 text-white shadow-[0_0_18px_rgba(139,92,246,0.45)] border border-purple-400/50'
                        : 'text-slate-300 hover:text-white hover:bg-purple-950/40 border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                  </button>
                );
              })}
            </nav>

            {/* Engine badge matching reference left-bottom card */}
            {!sidebarCollapsed ? (
              <div className="shrink-0 flex flex-col items-center text-center rounded-2xl border border-purple-500/30 bg-gradient-to-b from-purple-950/40 to-[#060716] p-3 space-y-1">
                <Gamepad2 className="w-7 h-7 text-sky-400 drop-shadow-[0_0_10px_rgba(56,189,248,0.65)]" />
                <div className="text-xs font-black tracking-wide text-white">NEXORA</div>
                <div className="text-[10.5px] text-slate-400 leading-tight">
                  Keymapper Engine
                  <br />
                  Android 10+
                </div>
                <button
                  type="button"
                  onClick={() => setFloatingVisible((v) => !v)}
                  className="mt-1.5 w-full rounded-lg border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 py-1.5 text-[10.5px] font-semibold text-sky-200"
                >
                  {floatingVisible ? 'Tutup Overlay' : 'Floating Overlay'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setFloatingVisible((v) => !v)}
                title={floatingVisible ? 'Tutup Overlay' : 'Floating Overlay'}
                aria-label={floatingVisible ? 'Tutup Overlay' : 'Floating Overlay'}
                className={`shrink-0 mx-auto w-10 h-10 rounded-xl border flex items-center justify-center transition-colors ${
                  floatingVisible
                    ? 'border-sky-400 bg-sky-500/20 text-sky-200'
                    : 'border-purple-500/30 bg-purple-950/40 text-sky-300 hover:bg-purple-900/50'
                }`}
              >
                <Layers className="w-4 h-4" />
              </button>
            )}
          </div>
        </aside>

        {/* Main Content Workspace — smooth vertical scroll, mouse wheel, touch & inertia */}
        <main
          ref={mainRef}
          className="nexora-keymapper-scroll flex-1 min-w-0 min-h-0 p-3 sm:p-4 pb-16 sm:pb-10 space-y-3"
        >
          {/* Active Conflict Banner */}
          {pendingConflict && (
            <div className="rounded-xl border border-amber-400/60 bg-amber-950/60 p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
                <span>
                  Tombol <strong>{formatKeyBadge(pendingConflict.key)}</strong> sudah dipakai oleh{' '}
                  <strong>{pendingConflict.otherLabels.join(', ')}</strong>. Tetap gunakan?
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    applyKeyBinding(pendingConflict.nodeId, pendingConflict.slot, pendingConflict.key);
                    setPendingConflict(null);
                  }}
                  className="rounded-lg bg-amber-500 hover:bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-slate-950"
                >
                  Pakai Duplikat
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateActiveProfile((prof) => ({
                      ...prof,
                      nodes: prof.nodes.map((n) => {
                        if (n.id === pendingConflict.nodeId) return n;
                        if (n.keyBinding === pendingConflict.key) return { ...n, keyBinding: '' };
                        return n;
                      }),
                    }));
                    applyKeyBinding(pendingConflict.nodeId, pendingConflict.slot, pendingConflict.key);
                    setPendingConflict(null);
                  }}
                  className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[11px] font-bold text-sky-100"
                >
                  Ganti Bind Lama
                </button>
                <button
                  type="button"
                  onClick={() => setPendingConflict(null)}
                  className="rounded-lg border border-slate-600 px-2 py-1 text-[11px] text-slate-200"
                >
                  Batal
                </button>
              </div>
            </div>
          )}

          {/* Live binding banner */}
          {bindingNodeId && (
            <div className="rounded-xl border border-sky-400 bg-sky-950/75 px-3 py-2 flex items-center justify-between text-xs text-sky-100">
              <span className="font-semibold">
                Waiting for Key... Tekan tombol keyboard (A-Z, 0-9, F1-F12, Panah, Space, Shift,
                Ctrl, Alt, Enter, Esc, Tab) atau klik mouse.
              </span>
              <button
                type="button"
                onClick={() => setBindingNodeId(null)}
                className="rounded bg-slate-800 px-2 py-0.5 text-[11px] text-slate-200"
              >
                Batal
              </button>
            </div>
          )}

          {isEditorTab && (
            <div className="space-y-3">
              {/* Active Game Profile Top Bar */}
              <div className="nexora-booster-panel rounded-2xl p-2.5 sm:px-3.5 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-9 h-9 rounded-xl bg-gradient-to-br from-purple-600 to-sky-500 flex items-center justify-center shrink-0">
                    <Gamepad2 className="w-5 h-5 text-white" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-white truncate flex items-center gap-1.5">
                      <span>{activeProfile.gameName}</span>
                      {activeProfile.isTemplate && (
                        <span className="text-[9.5px] font-semibold text-purple-300">
                          (Template)
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {activeProfile.gamePackageName}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-1.5 text-xs text-slate-300">
                    <span className="hidden sm:inline">Profile:</span>
                    <select
                      value={activeProfile.id}
                      onChange={(e) => {
                        setActiveProfileId(e.target.value);
                        setSelectedNodeId(null);
                      }}
                      className="rounded-lg border border-purple-500/40 bg-[#05060f] px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
                    >
                      {profiles.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.gameName} — {p.profileName}
                        </option>
                      ))}
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={handleSaveProfile}
                    className="inline-flex items-center gap-1 rounded-lg border border-purple-400/50 bg-purple-600/25 hover:bg-purple-600/40 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    <Save className="w-3.5 h-3.5" /> Save Profile
                  </button>
                </div>
              </div>

              {/* Center Canvas + Right Key Mapping Tools */}
              <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_272px] gap-3">
                <div className="space-y-2 min-w-0">
                  <KeymapperCanvas
                    nodes={activeProfile.nodes}
                    selectedNodeId={selectedNodeId}
                    pressedKeys={pressedKeys}
                    conflicts={conflicts}
                    buttonSizeScale={activeProfile.settings.buttonSizeScale}
                    globalOpacity={activeProfile.settings.buttonOpacity}
                    showOverlay={activeProfile.settings.showOverlay}
                    editMode={editMode}
                    lockButtons={activeProfile.settings.lockButtons}
                    orientation={activeProfile.settings.orientation}
                    movementSensitivity={activeProfile.settings.movementSensitivity}
                    rapidPulseCounts={rapidPulseCounts}
                    uiFps={uiFps}
                    batteryPercent={batteryPercent}
                    ramText={ramText}
                    backdropDataUrl={backdropDataUrl}
                    onSelectNode={setSelectedNodeId}
                    onMoveNode={handleMoveNode}
                    onUploadBackdrop={setBackdropDataUrl}
                    onToggleEditMode={() => setEditMode((v) => !v)}
                    onToggleLock={() =>
                      updateActiveProfile((prof) => ({
                        ...prof,
                        settings: {
                          ...prof.settings,
                          lockButtons: !prof.settings.lockButtons,
                        },
                      }))
                    }
                    onToggleOrientation={() =>
                      updateActiveProfile((prof) => ({
                        ...prof,
                        settings: {
                          ...prof.settings,
                          orientation:
                            prof.settings.orientation === 'landscape' ? 'portrait' : 'landscape',
                        },
                      }))
                    }
                    onDeleteSelected={handleDeleteSelected}
                    compact={tab === 'home'}
                  />

                  {conflicts.length > 0 && (
                    <div className="rounded-xl border border-amber-500/35 bg-amber-950/30 px-3 py-1.5 text-[11px] text-amber-200 flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        Konflik tombol terdeteksi:{' '}
                        {conflicts.map((c) => formatKeyBadge(c.key)).join(', ')}. Klik tombol lalu
                        tekan <strong>Edit Key</strong> untuk mengganti.
                      </span>
                    </div>
                  )}
                </div>

                {/* Right Sidebar: Key Mapping Tools + Selected Node Inspector */}
                <div className="nexora-booster-panel rounded-2xl p-3 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-purple-400" />
                      Key Mapping Tools
                    </h3>
                    <span className="text-[10px] text-slate-400 tabular-nums">
                      {activeProfile.nodes.length} nodes
                    </span>
                  </div>

                  {/* Tool Palette including Rapid Tap */}
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { label: 'WASD\nMovement', icon: Move, onClick: () => handleAddTool('wasd') },
                      { label: 'Tap\nButton', icon: Hand, onClick: () => handleAddTool('tap') },
                      { label: 'Rapid\nTap', icon: Zap, onClick: () => handleAddTool('rapid_tap') },
                      { label: 'Hold\nButton', icon: Crosshair, onClick: () => handleAddTool('hold') },
                      { label: 'Joystick', icon: Gamepad2, onClick: () => handleAddTool('joystick') },
                      { label: 'Mouse\nControl', icon: Mouse, onClick: () => handleAddTool('mouse') },
                      { label: 'Action\nButton', icon: Sparkles, onClick: () => handleAddTool('action') },
                      { label: 'Scroll\nMapping', icon: ArrowUp, onClick: () => handleAddTool('scroll') },
                      {
                        label: 'Custom\nKey',
                        icon: Keyboard,
                        onClick: () => handleAddTool('tap', true),
                      },
                      {
                        label: 'Remove',
                        icon: Trash2,
                        onClick: handleDeleteSelected,
                        disabled: !selectedNodeId,
                        danger: true,
                      },
                    ].map((tool) => {
                      const Icon = tool.icon;
                      return (
                        <button
                          key={tool.label}
                          type="button"
                          onClick={tool.onClick}
                          disabled={tool.disabled}
                          className={`rounded-xl border px-1 py-2.5 flex flex-col items-center justify-center gap-1 text-[9.5px] font-semibold leading-tight text-center transition-colors disabled:opacity-35 ${
                            tool.danger
                              ? 'border-rose-500/35 bg-rose-950/30 hover:bg-rose-900/45 text-rose-200'
                              : 'border-purple-500/25 bg-[#090d22] hover:bg-purple-900/40 hover:border-purple-400/60 text-slate-200'
                          }`}
                        >
                          <Icon className={`w-4 h-4 ${tool.danger ? 'text-rose-400' : 'text-sky-300'}`} />
                          <span className="whitespace-pre-line">{tool.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Global Sensitivity Slider */}
                  <div className="space-y-1 pt-1 border-t border-purple-500/20">
                    <div className="flex justify-between text-[11px] text-slate-300">
                      <span>Sensitivity</span>
                      <span className="font-bold text-white tabular-nums">
                        {Math.round(activeProfile.settings.mouseSensitivity * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={250}
                      value={Math.round(activeProfile.settings.mouseSensitivity * 100)}
                      onChange={(e) =>
                        updateActiveProfile((prof) => ({
                          ...prof,
                          settings: {
                            ...prof.settings,
                            mouseSensitivity: Number(e.target.value) / 100,
                          },
                        }))
                      }
                      className="nexora-range"
                    />
                  </div>

                  {/* Selected Node Inspector */}
                  {selectedNode ? (
                    <div className="space-y-2.5 pt-2 border-t border-purple-500/20 text-[11px]">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-bold text-sky-300 truncate">
                          Edit: {selectedNode.label}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="Layer Up"
                            onClick={() =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: reorderNodeLayer(prof.nodes, selectedNode.id, 'up'),
                              }))
                            }
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                          >
                            <ArrowUp className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title="Layer Down"
                            onClick={() =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: reorderNodeLayer(prof.nodes, selectedNode.id, 'down'),
                              }))
                            }
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                          >
                            <ArrowDown className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={selectedNode.locked ? 'Buka Kunci Tombol' : 'Kunci Tombol'}
                            onClick={() =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: prof.nodes.map((n) =>
                                  n.id === selectedNode.id ? { ...n, locked: !n.locked } : n
                                ),
                              }))
                            }
                            className={`p-1 rounded ${
                              selectedNode.locked
                                ? 'bg-amber-500/25 text-amber-300'
                                : 'bg-slate-800 hover:bg-slate-700 text-slate-200'
                            }`}
                          >
                            {selectedNode.locked ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
                          </button>
                          <button
                            type="button"
                            title="Duplicate Node"
                            onClick={() => {
                              const copy = duplicateNode(selectedNode, activeProfile.nodes.length + 1);
                              updateActiveProfile((prof) => ({ ...prof, nodes: [...prof.nodes, copy] }));
                              setSelectedNodeId(copy.id);
                            }}
                            className="p-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <label className="block space-y-1 text-slate-300">
                        <span>Label</span>
                        <input
                          type="text"
                          value={selectedNode.label}
                          onChange={(e) =>
                            updateActiveProfile((prof) => ({
                              ...prof,
                              nodes: prof.nodes.map((n) =>
                                n.id === selectedNode.id ? { ...n, label: e.target.value } : n
                              ),
                            }))
                          }
                          className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2 py-1 text-xs text-white"
                        />
                      </label>

                      {selectedNode.type === 'wasd' || selectedNode.type === 'joystick' ? (
                        <div className="grid grid-cols-2 gap-1.5">
                          {(['up', 'left', 'down', 'right'] as const).map((dir) => (
                            <button
                              key={dir}
                              type="button"
                              onClick={() => {
                                setBindingTargetSlot(dir);
                                setBindingNodeId(selectedNode.id);
                              }}
                              className="rounded-lg border border-purple-400/40 bg-purple-950/50 hover:bg-purple-800/60 px-2 py-1 text-[10.5px] font-semibold text-white flex justify-between"
                            >
                              <span className="uppercase text-slate-400">{dir}</span>
                              <span>{formatKeyBadge(selectedNode.secondaryKeys?.[dir] ?? dir[0].toUpperCase())}</span>
                            </button>
                          ))}
                        </div>
                      ) : selectedNode.type !== 'mouse' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setBindingTargetSlot('main');
                            setBindingNodeId(selectedNode.id);
                          }}
                          className="w-full rounded-lg border border-sky-400/50 bg-sky-500/15 hover:bg-sky-500/25 py-1.5 px-2.5 text-xs font-bold text-sky-100 flex items-center justify-between"
                        >
                          <span>
                            {bindingNodeId === selectedNode.id ? 'Waiting for Key...' : 'Edit Key'}
                          </span>
                          <span className="rounded bg-black/50 px-1.5 py-0.5 text-[10.5px]">
                            {formatKeyBadge(selectedNode.keyBinding)}
                          </span>
                        </button>
                      ) : null}

                      {/* Hold Mode selector for tap/hold */}
                      {(selectedNode.type === 'tap' || selectedNode.type === 'hold' || selectedNode.type === 'action') && (
                        <select
                          value={selectedNode.holdMode ?? 'tap'}
                          onChange={(e) =>
                            updateActiveProfile((prof) => ({
                              ...prof,
                              nodes: prof.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, holdMode: e.target.value as 'tap' | 'long_press' | 'hold_release' }
                                  : n
                              ),
                            }))
                          }
                          className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2 py-1 text-xs text-white"
                        >
                          <option value="tap">Single Tap</option>
                          <option value="long_press">Long Press</option>
                          <option value="hold_release">Hold &amp; Release</option>
                        </select>
                      )}

                      {/* Rapid Tap Interval Slider */}
                      {selectedNode.type === 'rapid_tap' && (
                        <label className="block space-y-1 text-slate-300">
                          <div className="flex justify-between">
                            <span>Interval Rapid Tap</span>
                            <span className="tabular-nums font-bold text-amber-300">
                              {selectedNode.rapidTapIntervalMs ?? RAPID_TAP_DEFAULT_MS} ms
                            </span>
                          </div>
                          <input
                            type="range"
                            min={RAPID_TAP_MIN_MS}
                            max={RAPID_TAP_MAX_MS}
                            step={10}
                            value={selectedNode.rapidTapIntervalMs ?? RAPID_TAP_DEFAULT_MS}
                            onChange={(e) =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: prof.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? {
                                        ...n,
                                        rapidTapIntervalMs: clampRapidTapIntervalMs(
                                          Number(e.target.value)
                                        ),
                                      }
                                    : n
                                ),
                              }))
                            }
                            className="nexora-range"
                          />
                        </label>
                      )}

                      {/* Joystick / WASD Dead Zone & Sensitivity */}
                      {(selectedNode.type === 'wasd' || selectedNode.type === 'joystick') && (
                        <div className="space-y-2 rounded-lg border border-purple-500/20 bg-slate-950/60 p-2">
                          <label className="block space-y-0.5 text-slate-300">
                            <div className="flex justify-between">
                              <span>Dead Zone</span>
                              <span className="tabular-nums text-sky-300">
                                {Math.round(
                                  (selectedNode.deadZone ?? JOYSTICK_DEADZONE_DEFAULT) * 100
                                )}
                                %
                              </span>
                            </div>
                            <input
                              type="range"
                              min={Math.round(JOYSTICK_DEADZONE_MIN * 100)}
                              max={Math.round(JOYSTICK_DEADZONE_MAX * 100)}
                              value={Math.round(
                                (selectedNode.deadZone ?? JOYSTICK_DEADZONE_DEFAULT) * 100
                              )}
                              onChange={(e) =>
                                updateActiveProfile((prof) => ({
                                  ...prof,
                                  nodes: prof.nodes.map((n) =>
                                    n.id === selectedNode.id
                                      ? { ...n, deadZone: clampDeadZone(Number(e.target.value) / 100) }
                                      : n
                                  ),
                                }))
                              }
                              className="nexora-range"
                            />
                          </label>
                          <label className="block space-y-0.5 text-slate-300">
                            <div className="flex justify-between">
                              <span>Sensitivitas Joystick</span>
                              <span className="tabular-nums text-purple-200">
                                {Math.round((selectedNode.sensitivity ?? 1) * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={30}
                              max={250}
                              value={Math.round((selectedNode.sensitivity ?? 1) * 100)}
                              onChange={(e) =>
                                updateActiveProfile((prof) => ({
                                  ...prof,
                                  nodes: prof.nodes.map((n) =>
                                    n.id === selectedNode.id
                                      ? {
                                          ...n,
                                          sensitivity: clampSensitivity(
                                            Number(e.target.value) / 100
                                          ),
                                        }
                                      : n
                                  ),
                                }))
                              }
                              className="nexora-range"
                            />
                          </label>
                        </div>
                      )}

                      {/* X / Y Coordinates */}
                      <div className="grid grid-cols-2 gap-1.5">
                        <label className="text-slate-400">
                          X (%)
                          <input
                            type="number"
                            min={4}
                            max={96}
                            step={0.5}
                            value={selectedNode.xPercent}
                            onChange={(e) =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: prof.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, xPercent: clampCoordPercent(Number(e.target.value)) }
                                    : n
                                ),
                              }))
                            }
                            className="w-full rounded bg-[#05060f] border border-purple-500/35 px-1.5 py-0.5 text-white tabular-nums"
                          />
                        </label>
                        <label className="text-slate-400">
                          Y (%)
                          <input
                            type="number"
                            min={4}
                            max={96}
                            step={0.5}
                            value={selectedNode.yPercent}
                            onChange={(e) =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: prof.nodes.map((n) =>
                                  n.id === selectedNode.id
                                    ? { ...n, yPercent: clampCoordPercent(Number(e.target.value)) }
                                    : n
                                ),
                              }))
                            }
                            className="w-full rounded bg-[#05060f] border border-purple-500/35 px-1.5 py-0.5 text-white tabular-nums"
                          />
                        </label>
                      </div>

                      {/* Size & Opacity */}
                      <label className="block space-y-0.5 text-slate-300">
                        <div className="flex justify-between">
                          <span>Size</span>
                          <span className="tabular-nums">{selectedNode.sizePx}px</span>
                        </div>
                        <input
                          type="range"
                          min={32}
                          max={120}
                          value={selectedNode.sizePx}
                          onChange={(e) =>
                            updateActiveProfile((prof) => ({
                              ...prof,
                              nodes: prof.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, sizePx: clampButtonSize(Number(e.target.value)) }
                                  : n
                              ),
                            }))
                          }
                          className="nexora-range"
                        />
                      </label>

                      <label className="block space-y-1 text-slate-300">
                        <div className="flex justify-between">
                          <span>Opacity</span>
                          <span className="tabular-nums">{Math.round(selectedNode.opacity * 100)}%</span>
                        </div>
                        <input
                          type="range"
                          min={20}
                          max={100}
                          value={Math.round(selectedNode.opacity * 100)}
                          onChange={(e) =>
                            updateActiveProfile((prof) => ({
                              ...prof,
                              nodes: prof.nodes.map((n) =>
                                n.id === selectedNode.id
                                  ? { ...n, opacity: clampOpacity(Number(e.target.value) / 100) }
                                  : n
                              ),
                            }))
                          }
                          className="nexora-range"
                        />
                      </label>

                      {/* Color palette */}
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {NODE_COLOR_PALETTE.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() =>
                              updateActiveProfile((prof) => ({
                                ...prof,
                                nodes: prof.nodes.map((n) =>
                                  n.id === selectedNode.id ? { ...n, colorHex: hex } : n
                                ),
                              }))
                            }
                            style={{ backgroundColor: hex }}
                            className={`w-5 h-5 rounded-full border-2 ${
                              selectedNode.colorHex === hex ? 'border-white scale-110' : 'border-transparent'
                            }`}
                            aria-label={`Warna ${hex}`}
                          />
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-[10.5px] text-slate-400 pt-2 border-t border-purple-500/20">
                      Pilih tombol di layar preview untuk mengubah posisi X/Y, ukuran, warna, layer,
                      atau menekan <strong>Edit Key</strong>.
                    </p>
                  )}
                </div>
              </div>

              {/* Bottom Controls Row matching reference: Game Settings | Quick Presets | Apply Changes */}
              <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_190px] gap-3 items-stretch">
                <div className="nexora-booster-panel rounded-2xl p-3 space-y-2">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Settings2 className="w-3.5 h-3.5 text-purple-400" /> Game Settings
                  </h3>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-2 text-[11px] text-slate-200">
                    {(
                      [
                        ['showOverlay', 'Show Overlay'],
                        ['autoStart', 'Auto Start'],
                        ['disableDuringChat', 'Disable in Chat'],
                        ['vibrationFeedback', 'Vibration'],
                      ] as const
                    ).map(([key, label]) => (
                      <div key={key} className="flex items-center justify-between gap-1.5">
                        <span className="truncate">{label}</span>
                        <NeonToggle
                          checked={activeProfile.settings[key]}
                          onChange={(next) =>
                            updateActiveProfile((prof) => ({
                              ...prof,
                              settings: { ...prof.settings, [key]: next },
                            }))
                          }
                          label={label}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div className="nexora-booster-panel rounded-2xl p-3 space-y-2">
                  <h3 className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-sky-400" /> Quick Presets
                  </h3>
                  <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                    {QUICK_PRESETS.map((preset) => {
                      const Icon = preset.icon;
                      const active = activeProfile.presetMode === preset.id;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => handleApplyPreset(preset.id)}
                          className={`rounded-xl border px-1 py-2 flex flex-col items-center justify-center gap-1 text-[9.5px] font-bold leading-tight transition-all ${
                            active
                              ? 'border-purple-400 bg-purple-600/35 text-white shadow-[0_0_12px_rgba(168,85,247,0.4)]'
                              : 'border-purple-500/20 bg-[#080c20] text-slate-300 hover:border-purple-400/50'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 text-sky-300" />
                          <span className="truncate w-full text-center">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="nexora-xgame-cta rounded-2xl px-4 py-3 text-sm font-black text-white flex items-center justify-center gap-2 shadow-[0_0_24px_rgba(139,92,246,0.45)]"
                >
                  <Check className="w-4 h-4" />
                  Apply Changes
                </button>
              </div>
            </div>
          )}

          {tab === 'profiles' && (
            <KeymapperProfilesPanel
              profiles={profiles}
              activeProfileId={activeProfile.id}
              onSelectProfile={(id) => {
                setActiveProfileId(id);
                setSelectedNodeId(null);
              }}
              onCreateProfile={(gameName, pkg, preset) => {
                const created: KeymapProfile = {
                  id: `prof-${Date.now()}`,
                  gamePackageName: pkg,
                  gameName,
                  profileName: QUICK_PRESETS.find((q) => q.id === preset)?.label ?? 'Custom Mode',
                  presetMode: preset,
                  nodes: buildPresetNodes(preset),
                  settings: { ...activeProfile.settings },
                  isTemplate: false,
                  updatedAtMs: Date.now(),
                };
                setProfiles((prev) => [created, ...prev]);
                setActiveProfileId(created.id);
                notify('Profil Dibuat', `Profil "${gameName}" siap digunakan.`);
              }}
              onRenameProfile={(id, name) => {
                setProfiles((prev) =>
                  prev.map((p) => (p.id === id ? { ...p, profileName: name, updatedAtMs: Date.now() } : p))
                );
              }}
              onDuplicateProfile={(id) => {
                const src = profiles.find((p) => p.id === id);
                if (!src) return;
                const copy: KeymapProfile = {
                  ...src,
                  id: `dup-${Date.now()}`,
                  profileName: `${src.profileName} Copy`,
                  nodes: src.nodes.map((n) => ({ ...n })),
                  settings: { ...src.settings },
                  isTemplate: false,
                  updatedAtMs: Date.now(),
                };
                setProfiles((prev) => [copy, ...prev]);
                setActiveProfileId(copy.id);
              }}
              onDeleteProfile={(id) => {
                setProfiles((prev) => {
                  if (prev.length <= 1) return prev;
                  const next = prev.filter((p) => p.id !== id);
                  if (id === activeProfileId) setActiveProfileId(next[0].id);
                  return next;
                });
              }}
              onImportProfile={(profile) => {
                setProfiles((prev) => [profile, ...prev]);
                setActiveProfileId(profile.id);
              }}
              onScanInstalledGames={handleScanInstalledGames}
              onNotify={notify}
            />
          )}

          {tab === 'overlay' && (
            <KeymapperOverlaySettingsPanel
              profile={activeProfile}
              overlayRunning={overlayRunning}
              accessibilityEnabled={accessibilityEnabled}
              keymappingArmed={keymappingArmed}
              compatibility={compatibility}
              floatingPos={floatingPos}
              onChangeFloatingPos={setFloatingPos}
              onResetFloatingPos={() => setFloatingPos({ x: 24, y: 74 })}
              onPatchSettings={(patch) =>
                updateActiveProfile((prof) => ({
                  ...prof,
                  settings: { ...prof.settings, ...patch },
                }))
              }
              onToggleFloatingOverlay={() => setFloatingVisible((v) => !v)}
              onToggleNativeOverlay={handleToggleNativeOverlay}
              onOpenOverlaySettings={() => {
                const opened = window.NexoraAndroidBridge?.keymapperOpenOverlaySettings?.();
                notify(
                  'Izin Overlay (SYSTEM_ALERT_WINDOW)',
                  opened
                    ? 'Aktifkan opsi "Display over other apps" untuk NEXORA.'
                    : 'Pengaturan izin overlay sistem hanya tersedia pada APK Android.'
                );
              }}
              onOpenAccessibilitySettings={() => {
                window.NexoraAndroidBridge?.keymapperOpenAccessibilitySettings?.();
                notify(
                  'Accessibility Settings',
                  'Aktifkan layanan "NEXORA Touch Mapping Service" secara manual bila diperlukan.'
                );
              }}
              onToggleArmed={handleToggleArmed}
              onEmergencyStop={handleEmergencyStop}
            />
          )}

          {tab === 'advanced' && (
            <KeymapperAdvancedPanel
              devices={devices}
              compatibility={compatibility}
              pressedKeys={pressedKeys}
              lastMouseLog={lastMouseLog}
              pointerLockEnabled={activeProfile.settings.pointerLockEnabled}
              onRefreshDevices={refreshNativeState}
              onTogglePointerLock={handleTogglePointerLock}
              onResetDefaults={() => {
                const starters = createStarterProfiles();
                setProfiles(starters);
                setActiveProfileId(starters[0].id);
                setSelectedNodeId(null);
                saveKeymapProfiles(starters);
                notify('Reset Berhasil', 'Semua profil dikembalikan ke template awal.');
              }}
            />
          )}

          {tab === 'about' && (
            <KeymapperAboutPanel
              onLaunchApp={(appId) => {
                if (appId === 'settings' && onOpenSettings) onOpenSettings();
                else onLaunchApp?.(appId);
              }}
            />
          )}
        </main>
      </div>

      {/* Draggable Octopus-Style Floating Control Bubble */}
      {floatingVisible && (
        <div
          style={{
            left: `${floatingPos.x}px`,
            top: `${floatingPos.y}px`,
            opacity: activeProfile.settings.overlayTransparency,
          }}
          className="absolute z-50 flex flex-col items-start gap-2"
        >
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              const rect = rootRef.current?.getBoundingClientRect();
              floatingDragRef.current = {
                dx: e.clientX - (rect?.left ?? 0) - floatingPos.x,
                dy: e.clientY - (rect?.top ?? 0) - floatingPos.y,
                startX: e.clientX,
                startY: e.clientY,
                moved: false,
              };
            }}
            aria-label="Floating Control Bubble"
            title="Geser bubble atau ketuk untuk membuka kontrol cepat"
            className="w-12 h-12 rounded-full border-2 border-purple-200/80 bg-gradient-to-br from-purple-600 via-indigo-600 to-sky-500 text-white font-black text-xs shadow-[0_0_24px_rgba(139,92,246,0.7)] flex items-center justify-center cursor-move hover:scale-105 transition-transform"
          >
            KM
          </button>

          {!floatingCollapsed && (
            <div className="w-56 rounded-2xl border border-purple-400/60 bg-[#07091e]/95 backdrop-blur-xl shadow-[0_0_28px_rgba(139,92,246,0.45)] p-2.5 space-y-2 text-[11px]">
              <div className="flex items-center justify-between gap-2 pb-1 border-b border-purple-500/25">
                <div className="min-w-0">
                  <div className="font-black text-white truncate">{activeProfile.gameName}</div>
                  <div className="text-[9.5px] text-slate-400">
                    {editMode ? 'Edit Mode' : 'Play Mode'} · {activeProfile.nodes.length} tombol
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFloatingVisible(false)}
                  className="p-1 rounded hover:bg-rose-500/30 text-slate-300"
                  aria-label="Tutup Overlay"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setTab('mapping');
                    setEditMode((v) => !v);
                  }}
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold border ${
                    editMode
                      ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                      : 'bg-purple-600/25 border-purple-400/50 text-purple-100'
                  }`}
                >
                  {editMode ? <Play className="w-3 h-3" /> : <Edit3 className="w-3 h-3" />}
                  {editMode ? 'Play' : 'Edit'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveProfile((prof) => ({
                      ...prof,
                      settings: { ...prof.settings, lockButtons: !prof.settings.lockButtons },
                    }))
                  }
                  className={`inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold border ${
                    activeProfile.settings.lockButtons
                      ? 'bg-amber-500/20 border-amber-400/60 text-amber-200'
                      : 'bg-slate-900 border-slate-600 text-slate-200'
                  }`}
                >
                  {activeProfile.settings.lockButtons ? (
                    <Unlock className="w-3 h-3" />
                  ) : (
                    <Lock className="w-3 h-3" />
                  )}
                  {activeProfile.settings.lockButtons ? 'Unlock' : 'Lock'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('mapping');
                    setEditMode(true);
                    handleAddTool('tap');
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold border border-sky-400/45 bg-sky-500/15 text-sky-100"
                >
                  <Plus className="w-3 h-3" /> Add Key
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateActiveProfile((prof) => ({
                      ...prof,
                      settings: { ...prof.settings, showOverlay: !prof.settings.showOverlay },
                    }))
                  }
                  className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-semibold border border-slate-600 bg-slate-900 text-slate-200"
                >
                  {activeProfile.settings.showOverlay ? (
                    <EyeOff className="w-3 h-3" />
                  ) : (
                    <Eye className="w-3 h-3" />
                  )}
                  {activeProfile.settings.showOverlay ? 'Hide' : 'Show'}
                </button>
                <button
                  type="button"
                  onClick={handleSaveProfile}
                  className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold border border-emerald-400/50 bg-emerald-500/15 text-emerald-200"
                >
                  <Save className="w-3 h-3" /> Save
                </button>
                <button
                  type="button"
                  onClick={handleEmergencyStop}
                  className="inline-flex items-center justify-center gap-1 rounded-lg py-1.5 font-bold border border-rose-500/60 bg-rose-600/25 text-rose-100"
                >
                  Stop
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bottom Status Bar with Android navigation bar safe-area inset */}
      <footer className="nexora-booster-status-bar nexora-safe-bottom-pad shrink-0 min-h-8 py-1 px-3 sm:px-4 flex items-center justify-between gap-2 text-[10.5px] text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 h-4 rounded bg-gradient-to-br from-purple-600 to-sky-500 flex items-center justify-center text-[9px] font-black text-white shrink-0">
            N
          </span>
          <span className="font-bold text-white shrink-0">NEXORA X-GAME</span>
          <span className="text-slate-600">|</span>
          <span className="truncate text-sky-200">
            {keymappingArmed ? 'KeyMapper Armed' : 'KeyMapper Ready!'}
          </span>
        </div>
        <div className="flex items-center gap-3 shrink-0 tabular-nums">
          <span className={`inline-flex items-center gap-1 ${isOnline ? 'text-emerald-300' : 'text-amber-300'}`}>
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <span className="hidden sm:inline text-slate-400">Android 10+</span>
          <span className="text-slate-300 font-semibold">{clockText}</span>
        </div>
      </footer>
    </div>
  );
}
