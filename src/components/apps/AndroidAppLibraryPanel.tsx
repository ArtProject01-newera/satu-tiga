import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  AppWindow,
  CheckCircle2,
  ExternalLink,
  Info,
  Layers,
  Maximize2,
  Minimize2,
  Minus,
  PictureInPicture2,
  RefreshCw,
  Search,
  Settings2,
  Smartphone,
  Square,
  X,
} from 'lucide-react';
import { ANDROID_INTENT_APPS } from '../../data/desktopApps';
import type { AppId } from '../../data/types';
import { AppIcon } from '../AppIcon';
import {
  ANDROID_APP_CATEGORIES,
  applySessionWindowAction,
  computeCascadeBounds,
  filterUniversalAndroidApps,
  getDeviceFloatingCapabilities,
  getUniversalAndroidApps,
  launchUniversalAndroidApp,
  readNativeFloatingSessions,
  type AndroidAppCategory,
  type AndroidFloatingSession,
  type AndroidRequestedLaunchMode,
  type UniversalAndroidApp,
} from '../../utils/androidFloatingEngine';

interface AndroidAppLibraryPanelProps {
  externalQuery?: string;
  onLaunchRegisteredApp: (appId: AppId) => void;
  onOpenApkManager: () => void;
}

const PREVIEW_STAGE_W = 960;
const PREVIEW_STAGE_H = 540;

function AndroidAppIconBadge({ app }: { app: Pick<UniversalAndroidApp, 'label' | 'iconDataUrl'> }) {
  const [imgError, setImgError] = useState(false);

  if (app.iconDataUrl && !imgError) {
    return (
      <img
        src={app.iconDataUrl}
        alt={app.label}
        width={40}
        height={40}
        className="w-10 h-10 rounded-xl object-contain shrink-0 bg-slate-900/40 p-0.5"
        onError={() => setImgError(true)}
      />
    );
  }

  return (
    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500/30 to-indigo-600/30 border border-white/15 flex items-center justify-center text-sm font-bold text-sky-100 shrink-0">
      {app.label.trim().charAt(0).toUpperCase() || 'A'}
    </div>
  );
}

export function AndroidAppLibraryPanel({
  externalQuery = '',
  onLaunchRegisteredApp,
  onOpenApkManager,
}: AndroidAppLibraryPanelProps) {
  const [localQuery, setLocalQuery] = useState('');
  const [category, setCategory] = useState<AndroidAppCategory>('All');
  const [includeSystem, setIncludeSystem] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{ kind: 'info' | 'success' | 'warn'; text: string } | null>(null);
  const [caps, setCaps] = useState(() => getDeviceFloatingCapabilities());
  const [nativeApps, setNativeApps] = useState<UniversalAndroidApp[] | null>(() =>
    getUniversalAndroidApps()
  );
  const [sessions, setSessions] = useState<AndroidFloatingSession[]>(
    () => readNativeFloatingSessions() ?? []
  );

  // Interactive workspace drag/resize refs for launch bounds preview & session control
  const stageRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{
    packageName: string;
    mode: 'move' | 'resize';
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    origW: number;
    origH: number;
    stageW: number;
    stageH: number;
  } | null>(null);

  const effectiveQuery = (localQuery || externalQuery).trim();

  const refreshAll = useCallback(() => {
    setCaps(getDeviceFloatingCapabilities());
    setNativeApps(getUniversalAndroidApps());
    const nativeSessions = readNativeFloatingSessions();
    if (nativeSessions) {
      setSessions(nativeSessions);
    }
  }, []);

  // Listen to native session/resume updates from MainActivity
  useEffect(() => {
    const onSessionsUpdate = () => {
      const latest = readNativeFloatingSessions();
      if (latest) setSessions(latest);
      setCaps(getDeviceFloatingCapabilities());
    };
    window.addEventListener('nexora:android-sessions', onSessionsUpdate);
    window.addEventListener('nexora:android-window-state', onSessionsUpdate);
    return () => {
      window.removeEventListener('nexora:android-sessions', onSessionsUpdate);
      window.removeEventListener('nexora:android-window-state', onSessionsUpdate);
    };
  }, []);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const d = dragRef.current;
      if (!d) return;
      const scaleX = PREVIEW_STAGE_W / Math.max(1, d.stageW);
      const scaleY = PREVIEW_STAGE_H / Math.max(1, d.stageH);
      const dx = (e.clientX - d.startX) * scaleX;
      const dy = (e.clientY - d.startY) * scaleY;

      setSessions((prev) =>
        applySessionWindowAction(
          prev,
          d.packageName,
          d.mode,
          PREVIEW_STAGE_W,
          PREVIEW_STAGE_H,
          d.mode === 'move'
            ? { x: d.origX + dx, y: d.origY + dy }
            : { width: d.origW + dx, height: d.origH + dy }
        )
      );
    };

    const onPointerUp = () => {
      const d = dragRef.current;
      if (!d) return;
      dragRef.current = null;
      const updated = sessions.find((s) => s.packageName === d.packageName);
      if (updated) {
        window.NexoraAndroidBridge?.updateAndroidFloatingSession?.(
          updated.packageName,
          d.mode,
          Math.round(updated.bounds.x),
          Math.round(updated.bounds.y),
          Math.round(updated.bounds.width),
          Math.round(updated.bounds.height)
        );
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [sessions]);

  const filteredNativeApps = useMemo(() => {
    if (!nativeApps) return [];
    return filterUniversalAndroidApps(nativeApps, effectiveQuery, category, includeSystem);
  }, [nativeApps, effectiveQuery, category, includeSystem]);

  const filteredIntents = useMemo(() => {
    const q = effectiveQuery.toLowerCase();
    return ANDROID_INTENT_APPS.filter(
      (a) =>
        !q ||
        a.name.toLowerCase().includes(q) ||
        (a.androidPackage ?? '').toLowerCase().includes(q) ||
        a.category.toLowerCase().includes(q)
    );
  }, [effectiveQuery]);

  const handleLaunchApp = (
    app: Pick<UniversalAndroidApp, 'packageName' | 'label' | 'iconDataUrl' | 'supportsMultiWindow' | 'supportsPip'>,
    requestedMode: AndroidRequestedLaunchMode
  ) => {
    const existing = sessions.find((s) => s.packageName === app.packageName);
    const bounds =
      existing?.bounds ?? computeCascadeBounds(sessions.length, PREVIEW_STAGE_W, PREVIEW_STAGE_H);
    const result = launchUniversalAndroidApp(app, requestedMode, bounds);

    if (result.ok && result.session) {
      setSessions((prev) => {
        const rest = prev.filter((s) => s.packageName !== result.session!.packageName);
        return [...rest, result.session!];
      });
      setStatusBanner({
        kind: result.mode === 'freeform' ? 'success' : 'info',
        text: result.message,
      });
    } else if (result.status === 'preview_only') {
      setStatusBanner({ kind: 'warn', text: result.message });
    } else {
      setStatusBanner({ kind: 'warn', text: result.message });
    }
  };

  const handleSessionAction = (
    packageName: string,
    action: 'focus' | 'minimize' | 'maximize' | 'restore' | 'close'
  ) => {
    setSessions((prev) => {
      const next = applySessionWindowAction(prev, packageName, action, PREVIEW_STAGE_W, PREVIEW_STAGE_H);
      const target = next.find((s) => s.packageName === packageName);
      window.NexoraAndroidBridge?.updateAndroidFloatingSession?.(
        packageName,
        action,
        Math.round(target?.bounds.x ?? 0),
        Math.round(target?.bounds.y ?? 0),
        Math.round(target?.bounds.width ?? 480),
        Math.round(target?.bounds.height ?? 360)
      );
      return next;
    });
  };

  const handleOpenAppSettings = (pkg: string) => {
    const ok = window.NexoraAndroidBridge?.openAndroidAppSettings?.(pkg);
    if (!ok) {
      setStatusBanner({
        kind: 'info',
        text: 'Halaman Info Aplikasi Android hanya tersedia pada APK Android 10+.',
      });
    }
  };

  const activeSortedSessions = useMemo(
    () => [...sessions].sort((a, b) => a.zIndex - b.zIndex),
    [sessions]
  );

  const focusedSessionId = useMemo(() => {
    const visible = activeSortedSessions.filter((s) => s.windowState !== 'minimized');
    return visible.length > 0 ? visible[visible.length - 1].packageName : null;
  }, [activeSortedSessions]);

  return (
    <div className="space-y-4">
      {/* Device Capability Summary */}
      <div className="nexora-settings-card rounded-2xl p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/35 flex items-center justify-center shrink-0">
              <Smartphone className="w-4.5 h-4.5 text-emerald-300" />
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold">
                Universal Android App Library &amp; Floating Windows Engine
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300/85 leading-relaxed">
                {nativeApps !== null
                  ? `Terdeteksi ${nativeApps.length} aplikasi Android terinstal melalui PackageManager (tanpa izin QUERY_ALL_PACKAGES dan tanpa Accessibility Service).`
                  : 'Mode Web Preview: daftar aplikasi Android perangkat tidak dipalsukan. Di APK Android 10+, semua aplikasi launcher (game, pesan, video, browser, file manager, dll.) terdeteksi otomatis.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={refreshAll}
              className="h-8 px-3 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Refresh
            </button>
            {caps.runtime === 'android_native' && !caps.canDrawOverlays && (
              <button
                type="button"
                onClick={() => window.NexoraAndroidBridge?.openOverlayPermissionSettings?.()}
                className="h-8 px-3 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 text-[11px] font-medium text-amber-200 cursor-pointer"
              >
                Izin Overlay Opsional
              </button>
            )}
            <button
              type="button"
              onClick={onOpenApkManager}
              className="nexora-accent-btn h-8 px-3 rounded-xl text-white text-[11px] font-medium cursor-pointer"
            >
              APK Manager
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 text-[10.5px]">
          <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
            Runtime: <strong>{caps.runtime === 'android_native' ? `Android API ${caps.apiLevel}` : 'Web Preview'}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
            Multi-Window: <strong>{caps.multiWindowSupported ? 'Didukung' : 'Hanya di APK'}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10">
            Freeform:{' '}
            <strong>
              {caps.freeformReliable
                ? 'Didukung Penuh'
                : caps.freeformSupported && caps.isMiuiOrHyperOs
                ? 'Terbatas OEM (MIUI/HyperOS)'
                : 'Fallback Fullscreen'}
            </strong>
          </span>
          <span className="px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 inline-flex items-center gap-1">
            <PictureInPicture2 className="w-3 h-3 text-sky-300" />
            PiP: <strong>{caps.pipSupported ? 'API Tersedia' : 'Di APK Android'}</strong>
          </span>
        </div>
      </div>

      {/* Status Notice */}
      {statusBanner && (
        <div
          className={`px-3.5 py-2 rounded-xl border text-[11px] flex items-center justify-between gap-2 ${
            statusBanner.kind === 'success'
              ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-100'
              : statusBanner.kind === 'warn'
              ? 'bg-amber-500/15 border-amber-400/35 text-amber-100'
              : 'bg-sky-500/15 border-sky-400/35 text-sky-100'
          }`}
        >
          <div className="flex items-center gap-2 min-w-0">
            {statusBanner.kind === 'success' ? (
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            ) : statusBanner.kind === 'warn' ? (
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            ) : (
              <Info className="w-3.5 h-3.5 shrink-0" />
            )}
            <span className="leading-snug">{statusBanner.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusBanner(null)}
            className="opacity-75 hover:opacity-100 shrink-0"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Categories */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="Cari nama atau paket aplikasi Android..."
            className="nexora-settings-search w-full h-8.5 pl-8.5 pr-3 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-sky-400"
          />
        </div>
        <label className="inline-flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-300 cursor-pointer shrink-0">
          <input
            type="checkbox"
            checked={includeSystem}
            onChange={(e) => setIncludeSystem(e.target.checked)}
          />
          Tampilkan aplikasi sistem
        </label>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {ANDROID_APP_CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition cursor-pointer ${
              category === cat
                ? 'nexora-accent-btn text-white'
                : 'bg-slate-200/70 dark:bg-white/6 hover:bg-blue-500/12 text-slate-700 dark:text-slate-200'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {/* Real Installed Apps from PackageManager */}
      {nativeApps !== null && (
        <section className="space-y-2.5">
          <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
            Aplikasi Terinstal di Perangkat ({filteredNativeApps.length})
          </h3>
          {filteredNativeApps.length === 0 ? (
            <div className="nexora-settings-card rounded-2xl p-6 text-center text-xs text-slate-400">
              Tidak ada aplikasi Android yang cocok dengan filter atau pencarian saat ini.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filteredNativeApps.map((app) => (
                <div
                  key={app.packageName}
                  className="nexora-settings-card rounded-2xl p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <AndroidAppIconBadge app={app} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold truncate">{app.label}</div>
                      <div className="text-[10px] font-mono text-slate-400 truncate">
                        {app.packageName}
                      </div>
                      <div className="flex flex-wrap gap-1 mt-1.5 text-[9.5px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-200">
                          {app.category}
                        </span>
                        <span
                          className={`px-1.5 py-0.5 rounded ${
                            app.isEnabled !== false
                              ? 'bg-emerald-500/15 text-emerald-200'
                              : 'bg-rose-500/15 text-rose-200'
                          }`}
                        >
                          {app.isEnabled !== false ? 'Terinstal' : 'Nonaktif'}
                        </span>
                        {app.supportsMultiWindow && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-500/15 text-indigo-200">
                            Multi-Window
                          </span>
                        )}
                        {app.supportsPip && (
                          <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-200">
                            PiP
                          </span>
                        )}
                        {app.versionName && (
                          <span className="px-1.5 py-0.5 rounded bg-white/8 text-slate-300">
                            v{app.versionName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-end gap-1.5 pt-2 border-t border-slate-200/70 dark:border-blue-400/15">
                    <button
                      type="button"
                      onClick={() => handleOpenAppSettings(app.packageName)}
                      className="h-7 px-2 rounded-lg border border-white/15 hover:bg-white/10 text-[10.5px] inline-flex items-center gap-1 cursor-pointer"
                      title="Info Aplikasi Android"
                    >
                      <Settings2 className="w-3 h-3" />
                      Info
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLaunchApp(app, 'fullscreen')}
                      className="h-7 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[10.5px] font-medium inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Fullscreen
                    </button>
                    <button
                      type="button"
                      onClick={() => handleLaunchApp(app, 'floating')}
                      disabled={app.isEnabled === false}
                      className="nexora-accent-btn h-7 px-2.5 rounded-lg text-white text-[10.5px] font-medium inline-flex items-center gap-1 disabled:opacity-40 cursor-pointer"
                    >
                      <AppWindow className="w-3 h-3" />
                      Floating
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Active Floating Session Tracker & Launch Bounds Controller */}
      {sessions.length > 0 && (
        <section className="nexora-settings-card rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-sky-300" />
              <div>
                <h3 className="text-xs font-bold">
                  Sesi Floating Window Aktif ({sessions.length})
                </h3>
                <p className="text-[10.5px] text-slate-400">
                  Mengatur posisi/ukuran launch bounds &amp; siklus hidup sesi. Aplikasi pihak ketiga tetap berjalan sebagai Activity Android resmi (bukan WebView).
                </p>
              </div>
            </div>
          </div>

          {/* Switcher chips (includes minimized windows) */}
          <div className="flex flex-wrap gap-1.5">
            {activeSortedSessions.map((s) => (
              <button
                key={s.packageName}
                type="button"
                onClick={() => handleSessionAction(s.packageName, 'focus')}
                className={`px-2.5 py-1 rounded-lg text-[11px] inline-flex items-center gap-1.5 border cursor-pointer transition ${
                  focusedSessionId === s.packageName
                    ? 'bg-sky-500/25 border-sky-400/60 text-white'
                    : s.windowState === 'minimized'
                    ? 'bg-slate-800/70 border-white/10 text-slate-400'
                    : 'bg-white/8 border-white/15 text-slate-200 hover:bg-white/15'
                }`}
              >
                <span className="truncate max-w-[140px]">{s.label}</span>
                <span className="text-[9.5px] opacity-75">
                  {s.windowState === 'minimized'
                    ? '(Minimized)'
                    : s.mode === 'freeform'
                    ? '(Freeform)'
                    : '(Fullscreen)'}
                </span>
              </button>
            ))}
          </div>

          {/* Visual Bounds & Control Workspace */}
          <div
            ref={stageRef}
            className="relative w-full h-[260px] rounded-xl bg-slate-950/75 border border-white/15 overflow-hidden select-none"
          >
            {activeSortedSessions
              .filter((s) => s.windowState !== 'minimized')
              .map((s) => {
                const isFocused = s.packageName === focusedSessionId;
                const leftPct = (s.bounds.x / PREVIEW_STAGE_W) * 100;
                const topPct = (s.bounds.y / PREVIEW_STAGE_H) * 100;
                const widthPct = (s.bounds.width / PREVIEW_STAGE_W) * 100;
                const heightPct = (s.bounds.height / PREVIEW_STAGE_H) * 100;

                return (
                  <div
                    key={s.packageName}
                    onPointerDown={() => handleSessionAction(s.packageName, 'focus')}
                    style={{
                      left: `${leftPct}%`,
                      top: `${topPct}%`,
                      width: `${widthPct}%`,
                      height: `${heightPct}%`,
                      zIndex: s.zIndex,
                    }}
                    className={`absolute flex flex-col rounded-xl overflow-hidden border backdrop-blur-xl transition-shadow ${
                      isFocused
                        ? 'bg-slate-900/90 border-sky-400/70 shadow-[0_12px_32px_rgba(14,165,233,0.28)]'
                        : 'bg-slate-900/75 border-white/15'
                    }`}
                  >
                    {/* Title Bar (Draggable) */}
                    <div
                      onPointerDown={(e) => {
                        if (s.windowState === 'maximized') return;
                        const stageRect = stageRef.current?.getBoundingClientRect();
                        if (!stageRect) return;
                        dragRef.current = {
                          packageName: s.packageName,
                          mode: 'move',
                          startX: e.clientX,
                          startY: e.clientY,
                          origX: s.bounds.x,
                          origY: s.bounds.y,
                          origW: s.bounds.width,
                          origH: s.bounds.height,
                          stageW: stageRect.width,
                          stageH: stageRect.height,
                        };
                      }}
                      className="shrink-0 h-7 px-2 bg-slate-800/90 border-b border-white/10 flex items-center justify-between gap-2 cursor-move"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AppWindow className="w-3 h-3 text-sky-300 shrink-0" />
                        <span className="text-[10.5px] font-medium truncate text-white">
                          {s.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSessionAction(s.packageName, 'minimize');
                          }}
                          className="p-1 rounded hover:bg-white/15"
                          title="Minimize"
                        >
                          <Minus className="w-2.5 h-2.5" />
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSessionAction(
                              s.packageName,
                              s.windowState === 'maximized' ? 'restore' : 'maximize'
                            );
                          }}
                          className="p-1 rounded hover:bg-white/15"
                          title={s.windowState === 'maximized' ? 'Restore' : 'Maximize'}
                        >
                          {s.windowState === 'maximized' ? (
                            <Minimize2 className="w-2.5 h-2.5" />
                          ) : (
                            <Maximize2 className="w-2.5 h-2.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSessionAction(s.packageName, 'close');
                          }}
                          className="p-1 rounded hover:bg-rose-500/70"
                          title="Close session"
                        >
                          <X className="w-2.5 h-2.5" />
                        </button>
                      </div>
                    </div>

                    <div className="flex-1 p-2.5 flex flex-col justify-between gap-2 text-[10px]">
                      <div className="space-y-0.5 min-w-0">
                        <div className="font-mono text-slate-400 truncate">{s.packageName}</div>
                        <div className="text-sky-200 font-medium">
                          Mode:{' '}
                          {s.mode === 'freeform'
                            ? 'Android Freeform'
                            : s.mode === 'multi_window_fallback'
                            ? 'Multi-Window Fallback'
                            : s.mode === 'fullscreen_fallback'
                            ? 'Fullscreen Fallback'
                            : 'Fullscreen'}
                        </div>
                        {s.fallbackReason && (
                          <div className="text-amber-300/90 truncate" title={s.fallbackReason}>
                            Alasan: {s.fallbackReason}
                          </div>
                        )}
                        <div className="text-slate-400">
                          Bounds: {Math.round(s.bounds.width)}×{Math.round(s.bounds.height)} @ (
                          {Math.round(s.bounds.x)}, {Math.round(s.bounds.y)})
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            handleLaunchApp(
                              {
                                packageName: s.packageName,
                                label: s.label,
                                iconDataUrl: s.iconDataUrl,
                                supportsMultiWindow: s.supportsMultiWindow,
                                supportsPip: s.supportsPip,
                              },
                              'floating'
                            )
                          }
                          className="px-2 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-100 cursor-pointer"
                        >
                          Terapkan Bounds
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleLaunchApp(
                              {
                                packageName: s.packageName,
                                label: s.label,
                                iconDataUrl: s.iconDataUrl,
                                supportsMultiWindow: s.supportsMultiWindow,
                                supportsPip: s.supportsPip,
                              },
                              'fullscreen'
                            )
                          }
                          className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-slate-100 cursor-pointer"
                        >
                          Fullscreen
                        </button>
                      </div>
                    </div>

                    {/* SE Resize Handle */}
                    {s.windowState !== 'maximized' && (
                      <div
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          const stageRect = stageRef.current?.getBoundingClientRect();
                          if (!stageRect) return;
                          dragRef.current = {
                            packageName: s.packageName,
                            mode: 'resize',
                            startX: e.clientX,
                            startY: e.clientY,
                            origX: s.bounds.x,
                            origY: s.bounds.y,
                            origW: s.bounds.width,
                            origH: s.bounds.height,
                            stageW: stageRect.width,
                            stageH: stageRect.height,
                          };
                        }}
                        className="absolute right-0 bottom-0 w-3.5 h-3.5 cursor-nwse-resize flex items-end justify-end p-0.5 text-slate-400"
                        title="Resize"
                      >
                        <Square className="w-2 h-2" />
                      </div>
                    )}
                  </div>
                );
              })}

            {/* Reserved Taskbar Guide */}
            <div className="absolute left-0 right-0 bottom-0 h-5 bg-slate-900/90 border-t border-white/10 flex items-center justify-center text-[9.5px] text-slate-400 pointer-events-none">
              Area Taskbar NEXORA (jendela dibatasi agar tidak menutupi taskbar)
            </div>
          </div>
        </section>
      )}

      {/* Registered Generic Android Intent Entries (never auto-added to desktop) */}
      <section className="space-y-2.5">
        <h3 className="text-xs font-semibold text-slate-600 dark:text-sky-200">
          Pintasan Intent Android Umum (Opsional — Terpisah dari Desktop)
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredIntents.map((app) => (
            <div
              key={app.id}
              className="nexora-settings-card rounded-2xl p-3.5 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-3 min-w-0">
                <AppIcon appId={app.id} size="md" />
                <div className="min-w-0">
                  <div className="text-xs font-bold truncate">{app.name}</div>
                  <div className="text-[10.5px] font-mono text-slate-500 dark:text-slate-400 truncate">
                    {app.androidPackage}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                {app.androidPackage && (
                  <button
                    type="button"
                    onClick={() =>
                      handleLaunchApp(
                        {
                          packageName: app.androidPackage!,
                          label: app.name,
                          iconDataUrl: null,
                          supportsMultiWindow: caps.multiWindowSupported,
                          supportsPip: caps.pipSupported,
                        },
                        'floating'
                      )
                    }
                    className="nexora-accent-btn h-8 px-2.5 rounded-lg text-white text-[11px] font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <AppWindow className="w-3 h-3" />
                    Floating
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onLaunchRegisteredApp(app.id)}
                  className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/15 text-[11px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <ExternalLink className="w-3 h-3" />
                  Launch
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
