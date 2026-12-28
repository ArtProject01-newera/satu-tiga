import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  CheckCircle2,
  Clock,
  Compass,
  Copy,
  Download,
  FileText,
  FolderOpen,
  Globe,
  Home,
  Info,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  MoreVertical,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Square,
  Trash2,
  Upload,
  WifiOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  BROWSER_BOOKMARKS_URL,
  BROWSER_DOCS_URL,
  BROWSER_DOWNLOADS_URL,
  BROWSER_HISTORY_URL,
  BROWSER_NEWTAB_URL,
  BROWSER_SETTINGS_URL,
  DEFAULT_DESKTOP_USER_AGENT,
  DESKTOP_COMPAT_SITES,
  DESKTOP_VIEWPORT_PRESETS,
  NEXORA_INTERNAL_DOCS,
  QUICK_SHORTCUTS,
  clampBrowserZoomPercent,
  clampDesktopViewportWidth,
  extractDomainLabel,
  formatDownloadBytes,
  getFaviconUrl,
  isInternalBrowserUrl,
  isSecureHttpsUrl,
  loadBrowserBookmarks,
  loadBrowserDownloads,
  loadBrowserHistory,
  loadBrowserPrefs,
  normalizeExternalUrl,
  resolveAddressBarInput,
  rewriteUrlForDesktopMode,
  saveBrowserBookmarks,
  saveBrowserDownloads,
  saveBrowserHistory,
  saveBrowserPrefs,
  type BrowserBookmark,
  type BrowserDownloadEntry,
  type BrowserHistoryEntry,
  type BrowserPreferences,
} from '../../utils/browserUtils';
import {
  buildWebPreviewDiagnosticsReport,
  formatCodecSummary,
  type BrowserDiagnosticsReport,
  type PlaybackErrorCategory,
} from '../../utils/youtubeCompat';

interface BrowserAppProps {
  onOpenSourceFile: (path: string) => void;
  initialUrl?: string;
  isActive?: boolean;
  isObscured?: boolean;
  displayScale?: number;
}

interface BrowserTabError {
  code?: number;
  description: string;
  failingUrl: string;
  isSslError?: boolean;
  openInChromeSuggested?: boolean;
}

interface BrowserTab {
  id: string;
  url: string;
  title: string;
  faviconDataUrl: string | null;
  history: string[];
  historyIndex: number;
  isLoading: boolean;
  progress: number;
  canGoBackNative: boolean;
  canGoForwardNative: boolean;
  desktopMode: boolean;
  zoomPercent: number;
  loadError: BrowserTabError | null;
}

interface NativeBrowserEventDetail {
  type?:
    | 'urlChanged'
    | 'titleChanged'
    | 'faviconChanged'
    | 'newTabRequested'
    | 'progressChanged'
    | 'loadFinished'
    | 'loadError'
    | 'downloadsChanged'
    | 'fullscreenChanged'
    | 'diagnosticsUpdated'
    | 'recoveryAttempt'
    | 'codecFallbackAttempt'
    | 'mediaPlaybackChanged';
  tabId?: string;
  fromTabId?: string;
  url?: string;
  title?: string;
  favicon?: string;
  progress?: number;
  canGoBack?: boolean;
  canGoForward?: boolean;
  errorCode?: number;
  errorCategory?: PlaybackErrorCategory;
  category?: string;
  suggestion?: string;
  isSslError?: boolean;
  openInChromeSuggested?: boolean;
  fullscreen?: boolean;
  attempt?: number;
  maxAttempts?: number;
  positionSec?: number;
  playing?: boolean;
  mode?: string;
  report?: BrowserDiagnosticsReport;
  description?: string;
  failingUrl?: string;
  downloads?: BrowserDownloadEntry[];
}

const MAX_BROWSER_TABS = 8;

function isSafeFaviconDataUrl(value: string | undefined | null): value is string {
  return Boolean(value && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(value));
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function createTab(rawUrl: string | undefined, prefs: BrowserPreferences): BrowserTab {
  const resolved = resolveAddressBarInput(rawUrl || BROWSER_NEWTAB_URL, prefs.searchEngine);
  const startUrl = resolved.kind === 'blocked' ? BROWSER_NEWTAB_URL : resolved.url;
  return {
    id: makeId('tab'),
    url: startUrl,
    title: extractDomainLabel(startUrl),
    faviconDataUrl: null,
    history: [startUrl],
    historyIndex: 0,
    isLoading: resolved.kind === 'web',
    progress: resolved.kind === 'web' ? 15 : 0,
    canGoBackNative: false,
    canGoForwardNative: false,
    desktopMode: prefs.desktopMode,
    zoomPercent: prefs.defaultZoomPercent,
    loadError: null,
  };
}

function FaviconBadge({
  url,
  isLoading,
  faviconDataUrl,
}: {
  url: string;
  isLoading: boolean;
  faviconDataUrl?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const safeNativeIcon = isSafeFaviconDataUrl(faviconDataUrl) ? faviconDataUrl : null;
  const fallbackFavicon = useMemo(() => getFaviconUrl(url), [url]);
  const activeSrc = safeNativeIcon || fallbackFavicon;

  useEffect(() => {
    setFailed(false);
  }, [activeSrc]);

  if (isLoading) {
    return <RefreshCw className="w-3 h-3 text-sky-400 animate-spin shrink-0" />;
  }
  if (isInternalBrowserUrl(url)) {
    return <Compass className="w-3 h-3 text-sky-400 shrink-0" />;
  }
  if (activeSrc && !failed) {
    return (
      <img
        src={activeSrc}
        alt=""
        width={14}
        height={14}
        className="w-3.5 h-3.5 rounded-sm shrink-0 object-contain"
        onError={() => setFailed(true)}
      />
    );
  }
  return <Globe className="w-3 h-3 text-slate-300 shrink-0" />;
}

export function BrowserApp({
  onOpenSourceFile,
  initialUrl,
  isActive = true,
  isObscured = false,
  displayScale = 1,
}: BrowserAppProps) {
  const bridge = window.NexoraAndroidBridge;
  const isNativeSupported = Boolean(bridge?.isNativeBrowserSupported?.());

  const [prefs, setPrefs] = useState<BrowserPreferences>(() => loadBrowserPrefs());
  const [bookmarks, setBookmarks] = useState<BrowserBookmark[]>(() => loadBrowserBookmarks());
  const [historyItems, setHistoryItems] = useState<BrowserHistoryEntry[]>(() =>
    loadBrowserHistory()
  );
  const [downloads, setDownloads] = useState<BrowserDownloadEntry[]>(() => loadBrowserDownloads());

  const [tabs, setTabs] = useState<BrowserTab[]>(() => [
    createTab(initialUrl, loadBrowserPrefs()),
  ]);
  const [activeTabId, setActiveTabId] = useState<string>(() => tabs[0]?.id ?? '');
  const [addressInput, setAddressInput] = useState<string>(() => {
    const start = tabs[0]?.url ?? BROWSER_NEWTAB_URL;
    return start === BROWSER_NEWTAB_URL ? '' : start;
  });
  const [newTabSearch, setNewTabSearch] = useState('');
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  // Manager filters & forms
  const [bookmarkFilter, setBookmarkFilter] = useState('');
  const [newBmTitle, setNewBmTitle] = useState('');
  const [newBmUrl, setNewBmUrl] = useState('');
  const [historyFilter, setHistoryFilter] = useState('');
  const [manualDownloadUrl, setManualDownloadUrl] = useState('');
  const [clearCacheOpt, setClearCacheOpt] = useState(true);
  const [clearCookiesOpt, setClearCookiesOpt] = useState(false);
  const [clearHistoryOpt, setClearHistoryOpt] = useState(false);
  const [youtubeCompatCookies, setYoutubeCompatCookies] = useState(true);
  const [diagnosticsReport, setDiagnosticsReport] = useState<BrowserDiagnosticsReport | null>(null);
  const [lastPlaybackError, setLastPlaybackError] = useState<string | null>(null);
  const [lastPlaybackErrorCategory, setLastPlaybackErrorCategory] =
    useState<PlaybackErrorCategory | null>(null);
  const [lastUploadFileName, setLastUploadFileName] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const browserRootRef = useRef<HTMLDivElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const activeTabRef = useRef<BrowserTab | null>(null);
  const lastInitialUrlRef = useRef<string | undefined>(initialUrl);

  const activeTab = useMemo(
    () => tabs.find((t) => t.id === activeTabId) ?? tabs[0],
    [tabs, activeTabId]
  );

  useEffect(() => {
    activeTabRef.current = activeTab ?? null;
  }, [activeTab]);

  // Persist user data & sync default desktop config to native Android WebView engine
  useEffect(() => {
    saveBrowserPrefs(prefs);
    window.NexoraAndroidBridge?.browserSetDefaultDesktopConfig?.(
      prefs.desktopMode,
      prefs.forceDesktopUserAgent,
      prefs.desktopViewportWidth,
      prefs.defaultZoomPercent
    );
  }, [prefs]);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    saveBrowserBookmarks(bookmarks);
  }, [bookmarks]);

  useEffect(() => {
    saveBrowserHistory(historyItems);
  }, [historyItems]);

  useEffect(() => {
    saveBrowserDownloads(downloads);
  }, [downloads]);

  const showNotice = useCallback((msg: string) => {
    setStatusNotice(msg);
  }, []);

  useEffect(() => {
    if (!statusNotice) return;
    const t = window.setTimeout(() => setStatusNotice(null), 4000);
    return () => window.clearTimeout(t);
  }, [statusNotice]);

  // Close menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointer = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', handlePointer);
    return () => window.removeEventListener('mousedown', handlePointer);
  }, [menuOpen]);

  const recordHistory = useCallback((url: string, title?: string) => {
    if (isInternalBrowserUrl(url)) return;
    setHistoryItems((prev) => {
      const cleanedTitle = title?.trim() || extractDomainLabel(url);
      if (prev[0] && prev[0].url === url && Date.now() - prev[0].visitedAt < 15000) {
        const next = [...prev];
        next[0] = { ...next[0], title: cleanedTitle, visitedAt: Date.now() };
        return next;
      }
      return [
        {
          id: makeId('hist'),
          url,
          title: cleanedTitle,
          visitedAt: Date.now(),
        },
        ...prev,
      ].slice(0, 300);
    });
  }, []);

  const navigateTab = useCallback(
    (rawInput: string, tabIdOverride?: string) => {
      const targetTabId = tabIdOverride ?? activeTabRef.current?.id;
      if (!targetTabId) return;

      const resolved = resolveAddressBarInput(rawInput, prefs.searchEngine);
      if (resolved.kind === 'blocked') {
        showNotice(resolved.error || 'URL diblokir demi keamanan.');
        return;
      }

      if (resolved.docPath) {
        onOpenSourceFile(resolved.docPath);
        return;
      }

      const targetTab = tabs.find((t) => t.id === targetTabId) ?? activeTabRef.current;
      const useDesktop = targetTab?.desktopMode ?? prefs.desktopMode;
      const nextUrl =
        resolved.kind === 'web'
          ? rewriteUrlForDesktopMode(resolved.url, useDesktop)
          : resolved.url;
      setMenuOpen(false);

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== targetTabId) return tab;
          const sliced = tab.history.slice(0, tab.historyIndex + 1);
          const nextHistory =
            sliced[sliced.length - 1] === nextUrl ? sliced : [...sliced, nextUrl];
          return {
            ...tab,
            url: nextUrl,
            title: extractDomainLabel(nextUrl),
            faviconDataUrl: tab.url === nextUrl ? tab.faviconDataUrl : null,
            history: nextHistory,
            historyIndex: nextHistory.length - 1,
            isLoading: resolved.kind === 'web',
            progress: resolved.kind === 'web' ? 18 : 0,
            loadError: null,
          };
        })
      );

      if (targetTabId === activeTabId) {
        setAddressInput(nextUrl === BROWSER_NEWTAB_URL ? '' : nextUrl);
      }

      if (resolved.kind === 'web') {
        recordHistory(nextUrl);
        if (isNativeSupported) {
          const navFn =
            window.NexoraAndroidBridge?.floatingWebNavigate ??
            window.NexoraAndroidBridge?.browserNavigate;
          navFn?.(targetTabId, nextUrl);
        }
      } else if (isNativeSupported) {
        window.NexoraAndroidBridge?.browserHideAll?.();
      }
    },
    [activeTabId, isNativeSupported, onOpenSourceFile, prefs.desktopMode, prefs.searchEngine, recordHistory, showNotice, tabs]
  );

  // Sync when parent re-opens browser with a new explicit initialUrl payload
  useEffect(() => {
    if (!initialUrl || initialUrl === lastInitialUrlRef.current) return;
    lastInitialUrlRef.current = initialUrl;
    navigateTab(initialUrl);
  }, [initialUrl, navigateTab]);

  // Keep address bar synced when switching active tab
  useEffect(() => {
    if (!activeTab) return;
    setAddressInput(activeTab.url === BROWSER_NEWTAB_URL ? '' : activeTab.url);
  }, [activeTab?.id, activeTab?.url]);

  // Listen to native Chromium WebView browser events on Android
  useEffect(() => {
    const onBrowserEvent = (ev: Event) => {
      const detail = (ev as CustomEvent<NativeBrowserEventDetail>).detail;
      if (!detail) return;

      if (detail.type === 'downloadsChanged' && Array.isArray(detail.downloads)) {
        setDownloads(detail.downloads);
        return;
      }

      if (detail.type === 'fullscreenChanged' && typeof detail.fullscreen === 'boolean') {
        setIsFullscreen(detail.fullscreen);
        return;
      }

      if (detail.type === 'diagnosticsUpdated' && detail.report) {
        setDiagnosticsReport(detail.report);
        return;
      }

      if (detail.type === 'recoveryAttempt') {
        showNotice(
          `Memulihkan pemutaran otomatis (${detail.attempt ?? 1}/${detail.maxAttempts ?? 3}) · ${detail.category ?? 'RECOVERY'}...`
        );
        return;
      }

      if (detail.type === 'codecFallbackAttempt') {
        showNotice(
          `Error decode/codec terdeteksi — mencoba fallback H.264/VP9 8-bit satu kali dari detik ${detail.positionSec ?? 0}...`
        );
        return;
      }

      if (detail.type === 'mediaPlaybackChanged') {
        return;
      }

      if (detail.type === 'newTabRequested' && detail.url) {
        const safeUrl = normalizeExternalUrl(detail.url);
        if (!safeUrl) return;
        const fresh = createTab(safeUrl, prefs);
        setTabs((prev) => {
          const next = prev.length >= MAX_BROWSER_TABS ? prev.slice(1) : prev;
          return [...next, fresh];
        });
        setActiveTabId(fresh.id);
        setAddressInput(safeUrl);
        recordHistory(safeUrl);
        if (isNativeSupported) {
          const navFn =
            window.NexoraAndroidBridge?.floatingWebNavigate ??
            window.NexoraAndroidBridge?.browserNavigate;
          navFn?.(fresh.id, safeUrl);
        }
        return;
      }

      if (!detail.tabId) return;

      setTabs((prev) =>
        prev.map((tab) => {
          if (tab.id !== detail.tabId) return tab;
          switch (detail.type) {
            case 'urlChanged': {
              const nextUrl = detail.url || tab.url;
              if (tab.id === activeTabRef.current?.id) {
                setAddressInput(nextUrl === BROWSER_NEWTAB_URL ? '' : nextUrl);
              }
              if (!isInternalBrowserUrl(nextUrl) && nextUrl !== tab.url) {
                recordHistory(nextUrl, detail.title || tab.title);
              }
              return {
                ...tab,
                url: nextUrl,
                canGoBackNative: detail.canGoBack ?? tab.canGoBackNative,
                canGoForwardNative: detail.canGoForward ?? tab.canGoForwardNative,
                loadError: null,
              };
            }
            case 'titleChanged': {
              const nextTitle = detail.title?.trim() || extractDomainLabel(tab.url);
              if (!isInternalBrowserUrl(tab.url)) {
                recordHistory(tab.url, nextTitle);
              }
              return {
                ...tab,
                title: nextTitle,
              };
            }
            case 'faviconChanged': {
              if (!isSafeFaviconDataUrl(detail.favicon)) return tab;
              return {
                ...tab,
                faviconDataUrl: detail.favicon,
              };
            }
            case 'progressChanged': {
              const p = Math.max(0, Math.min(100, detail.progress ?? 0));
              return {
                ...tab,
                progress: p,
                isLoading: p < 100,
              };
            }
            case 'loadFinished': {
              const nextUrl = detail.url || tab.url;
              if (tab.id === activeTabRef.current?.id && !isInternalBrowserUrl(nextUrl)) {
                setAddressInput(nextUrl);
              }
              return {
                ...tab,
                url: nextUrl,
                isLoading: false,
                progress: 100,
                canGoBackNative: detail.canGoBack ?? tab.canGoBackNative,
                canGoForwardNative: detail.canGoForward ?? tab.canGoForwardNative,
              };
            }
            case 'loadError': {
              const errMsg = detail.description || 'Halaman gagal dimuat.';
              setLastPlaybackError(errMsg);
              setLastPlaybackErrorCategory(detail.errorCategory ?? null);
              return {
                ...tab,
                isLoading: false,
                progress: 0,
                loadError: {
                  code: detail.errorCode,
                  description: detail.suggestion ? `${errMsg} ${detail.suggestion}` : errMsg,
                  failingUrl: detail.failingUrl || tab.url,
                  isSslError: Boolean(detail.isSslError),
                  openInChromeSuggested:
                    Boolean(detail.openInChromeSuggested) ||
                    detail.errorCategory === 'CODEC_UNSUPPORTED' ||
                    detail.errorCategory === 'STREAM_FORBIDDEN_403',
                },
              };
            }
            default:
              return tab;
          }
        })
      );
    };

    window.addEventListener('nexora:browser-event', onBrowserEvent as EventListener);
    return () => {
      window.removeEventListener('nexora:browser-event', onBrowserEvent as EventListener);
    };
  }, [isNativeSupported, prefs, recordHistory]);

  // Poll native DownloadManager status on Android when viewing Downloads
  const refreshNativeDownloads = useCallback(() => {
    const raw = window.NexoraAndroidBridge?.browserGetDownloadsJson?.();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw) as BrowserDownloadEntry[];
      if (Array.isArray(parsed)) {
        setDownloads(parsed);
      }
    } catch {
      // ignore malformed JSON
    }
  }, []);

  useEffect(() => {
    if (!isNativeSupported || activeTab?.url !== BROWSER_DOWNLOADS_URL) return;
    refreshNativeDownloads();
    const timer = window.setInterval(refreshNativeDownloads, 1500);
    return () => window.clearInterval(timer);
  }, [activeTab?.url, isNativeSupported, refreshNativeDownloads]);

  // Sync floating window viewport coordinates to native Chromium WebView overlay
  const syncNativeViewport = useCallback(() => {
    if (!isNativeSupported) return;
    const b = window.NexoraAndroidBridge;
    const tab = activeTabRef.current;
    const el = viewportRef.current;
    if (!b?.browserSyncViewport || !tab) return;

    const shouldShow =
      isActive &&
      !isObscured &&
      !menuOpen &&
      !isInternalBrowserUrl(tab.url) &&
      !tab.loadError &&
      Boolean(el);

    if (!shouldShow || !el) {
      b.browserHideAll?.();
      return;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 20 || rect.height < 20) {
      b.browserHideAll?.();
      return;
    }

    b.browserSyncViewport(
      tab.id,
      tab.url,
      Math.round(rect.left),
      Math.round(rect.top),
      Math.round(rect.width),
      Math.round(rect.height),
      true,
      tab.desktopMode,
      tab.zoomPercent,
      prefs.cookiesEnabled
    );
  }, [isActive, isNativeSupported, isObscured, menuOpen, prefs.cookiesEnabled]);

  useEffect(() => {
    if (!isNativeSupported) return;
    let rafId = window.requestAnimationFrame(syncNativeViewport);

    const el = viewportRef.current;
    let ro: ResizeObserver | null = null;
    if (el && typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => {
        window.cancelAnimationFrame(rafId);
        rafId = window.requestAnimationFrame(syncNativeViewport);
      });
      ro.observe(el);
    }

    const onWindowChange = () => {
      window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(syncNativeViewport);
    };

    window.addEventListener('resize', onWindowChange);
    window.addEventListener('pointermove', onWindowChange, { passive: true });
    window.addEventListener('pointerup', onWindowChange, { passive: true });
    window.addEventListener('scroll', onWindowChange, true);

    return () => {
      window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', onWindowChange);
      window.removeEventListener('pointermove', onWindowChange);
      window.removeEventListener('pointerup', onWindowChange);
      window.removeEventListener('scroll', onWindowChange, true);
    };
  }, [
    activeTab?.id,
    activeTab?.url,
    activeTab?.desktopMode,
    activeTab?.zoomPercent,
    activeTab?.loadError,
    displayScale,
    isActive,
    isNativeSupported,
    isObscured,
    menuOpen,
    syncNativeViewport,
  ]);

  // Always hide native WebView overlay when BrowserApp unmounts
  useEffect(() => {
    return () => {
      window.NexoraAndroidBridge?.browserHideAll?.();
    };
  }, []);

  const handleAddTab = (url = BROWSER_NEWTAB_URL) => {
    const tab = createTab(url, prefs);
    setTabs((prev) => {
      const next = prev.length >= MAX_BROWSER_TABS ? prev.slice(1) : prev;
      return [...next, tab];
    });
    setActiveTabId(tab.id);
    setAddressInput(tab.url === BROWSER_NEWTAB_URL ? '' : tab.url);
    setMenuOpen(false);
    if (isNativeSupported && !isInternalBrowserUrl(tab.url)) {
      const navFn =
        window.NexoraAndroidBridge?.floatingWebNavigate ??
        window.NexoraAndroidBridge?.browserNavigate;
      navFn?.(tab.id, tab.url);
    }
  };

  const handleCloseTab = (tabId: string) => {
    window.NexoraAndroidBridge?.browserCloseTab?.(tabId);
    setTabs((prev) => {
      if (prev.length === 1) {
        const fresh = createTab(BROWSER_NEWTAB_URL, prefs);
        setActiveTabId(fresh.id);
        setAddressInput('');
        return [fresh];
      }
      const idx = prev.findIndex((t) => t.id === tabId);
      const next = prev.filter((t) => t.id !== tabId);
      if (tabId === activeTabId) {
        const fallback = next[Math.max(0, idx - 1)] ?? next[0];
        setActiveTabId(fallback.id);
      }
      return next;
    });
  };

  const canGoBack =
    Boolean(activeTab) &&
    ((isNativeSupported && !isInternalBrowserUrl(activeTab.url) && activeTab.canGoBackNative) ||
      activeTab.historyIndex > 0);

  const canGoForward =
    Boolean(activeTab) &&
    ((isNativeSupported && !isInternalBrowserUrl(activeTab.url) && activeTab.canGoForwardNative) ||
      activeTab.historyIndex < activeTab.history.length - 1);

  const handleBack = () => {
    if (!activeTab) return;
    if (isNativeSupported && !isInternalBrowserUrl(activeTab.url) && activeTab.canGoBackNative) {
      window.NexoraAndroidBridge?.browserBack?.(activeTab.id);
      return;
    }
    if (activeTab.historyIndex <= 0) return;
    const nextIdx = activeTab.historyIndex - 1;
    const nextUrl = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              historyIndex: nextIdx,
              url: nextUrl,
              title: extractDomainLabel(nextUrl),
              loadError: null,
            }
          : t
      )
    );
    if (isNativeSupported && !isInternalBrowserUrl(nextUrl)) {
      const navFn =
        window.NexoraAndroidBridge?.floatingWebNavigate ??
        window.NexoraAndroidBridge?.browserNavigate;
      navFn?.(activeTab.id, nextUrl);
    }
  };

  const handleForward = () => {
    if (!activeTab) return;
    if (isNativeSupported && !isInternalBrowserUrl(activeTab.url) && activeTab.canGoForwardNative) {
      window.NexoraAndroidBridge?.browserForward?.(activeTab.id);
      return;
    }
    if (activeTab.historyIndex >= activeTab.history.length - 1) return;
    const nextIdx = activeTab.historyIndex + 1;
    const nextUrl = activeTab.history[nextIdx];
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              historyIndex: nextIdx,
              url: nextUrl,
              title: extractDomainLabel(nextUrl),
              loadError: null,
            }
          : t
      )
    );
    if (isNativeSupported && !isInternalBrowserUrl(nextUrl)) {
      const navFn =
        window.NexoraAndroidBridge?.floatingWebNavigate ??
        window.NexoraAndroidBridge?.browserNavigate;
      navFn?.(activeTab.id, nextUrl);
    }
  };

  // Handle Android hardware Back button inside the active Browser window
  useEffect(() => {
    if (!isActive || isObscured) return;
    const onHardwareBack = (ev: Event) => {
      if (menuOpen) {
        ev.preventDefault();
        setMenuOpen(false);
        return;
      }
      if (!canGoBack || !activeTab) return;
      ev.preventDefault();
      if (isNativeSupported && !isInternalBrowserUrl(activeTab.url) && activeTab.canGoBackNative) {
        window.NexoraAndroidBridge?.browserBack?.(activeTab.id);
        return;
      }
      if (activeTab.historyIndex <= 0) return;
      const nextIdx = activeTab.historyIndex - 1;
      const nextUrl = activeTab.history[nextIdx];
      setTabs((prev) =>
        prev.map((t) =>
          t.id === activeTab.id
            ? {
                ...t,
                historyIndex: nextIdx,
                url: nextUrl,
                title: extractDomainLabel(nextUrl),
                loadError: null,
              }
            : t
        )
      );
      if (isNativeSupported && !isInternalBrowserUrl(nextUrl)) {
        const navFn =
          window.NexoraAndroidBridge?.floatingWebNavigate ??
          window.NexoraAndroidBridge?.browserNavigate;
        navFn?.(activeTab.id, nextUrl);
      }
    };
    window.addEventListener('nexora:back-pressed', onHardwareBack);
    return () => window.removeEventListener('nexora:back-pressed', onHardwareBack);
  }, [activeTab, canGoBack, isActive, isNativeSupported, isObscured, menuOpen]);

  const handleReloadOrStop = () => {
    if (!activeTab) return;
    if (activeTab.isLoading) {
      window.NexoraAndroidBridge?.browserStop?.(activeTab.id);
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: false, progress: 0 } : t))
      );
      return;
    }
    if (isInternalBrowserUrl(activeTab.url)) {
      if (activeTab.url === BROWSER_DOWNLOADS_URL && isNativeSupported) {
        refreshNativeDownloads();
      }
      return;
    }
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? { ...t, isLoading: true, progress: 20, loadError: null }
          : t
      )
    );
    if (isNativeSupported) {
      window.NexoraAndroidBridge?.browserReload?.(activeTab.id);
    } else {
      window.setTimeout(() => {
        setTabs((prev) =>
          prev.map((t) => (t.id === activeTab.id ? { ...t, isLoading: false, progress: 100 } : t))
        );
      }, 350);
    }
  };

  const isCurrentBookmarked = useMemo(() => {
    if (!activeTab || isInternalBrowserUrl(activeTab.url)) return false;
    return bookmarks.some((b) => b.url === activeTab.url);
  }, [activeTab, bookmarks]);

  const handleToggleBookmark = () => {
    if (!activeTab || isInternalBrowserUrl(activeTab.url)) {
      navigateTab(BROWSER_BOOKMARKS_URL);
      return;
    }
    setBookmarks((prev) => {
      const exists = prev.some((b) => b.url === activeTab.url);
      if (exists) {
        showNotice('Bookmark dihapus.');
        return prev.filter((b) => b.url !== activeTab.url);
      }
      showNotice('Ditambahkan ke Bookmark.');
      return [
        {
          id: makeId('bm'),
          title: activeTab.title || extractDomainLabel(activeTab.url),
          url: activeTab.url,
          createdAt: Date.now(),
        },
        ...prev,
      ];
    });
  };

  const handleAdjustZoom = (delta: number) => {
    if (!activeTab) return;
    const nextZoom = clampBrowserZoomPercent(activeTab.zoomPercent + delta);
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, zoomPercent: nextZoom } : t))
    );
    window.NexoraAndroidBridge?.browserSetZoom?.(activeTab.id, nextZoom);
  };

  const handleSetZoom = (zoomPercent: number) => {
    const nextZoom = clampBrowserZoomPercent(zoomPercent);
    setPrefs((prev) => ({ ...prev, defaultZoomPercent: nextZoom }));
    if (activeTab) {
      setTabs((prev) =>
        prev.map((t) => (t.id === activeTab.id ? { ...t, zoomPercent: nextZoom } : t))
      );
      window.NexoraAndroidBridge?.browserSetZoom?.(activeTab.id, nextZoom);
    }
  };

  const applyDesktopModeValue = (nextMode: boolean, syncDefault = false) => {
    if (syncDefault) {
      setPrefs((prev) => ({ ...prev, desktopMode: nextMode }));
    }
    if (!activeTab) return;
    const rewrittenUrl = isInternalBrowserUrl(activeTab.url)
      ? activeTab.url
      : rewriteUrlForDesktopMode(activeTab.url, nextMode);
    setTabs((prev) =>
      prev.map((t) =>
        t.id === activeTab.id
          ? {
              ...t,
              desktopMode: nextMode,
              url: rewrittenUrl,
              title: isInternalBrowserUrl(rewrittenUrl) ? t.title : extractDomainLabel(rewrittenUrl),
            }
          : t
      )
    );
    window.NexoraAndroidBridge?.browserSetDesktopMode?.(activeTab.id, nextMode);
    if (rewrittenUrl !== activeTab.url && !isInternalBrowserUrl(rewrittenUrl)) {
      const navFn =
        window.NexoraAndroidBridge?.floatingWebNavigate ??
        window.NexoraAndroidBridge?.browserNavigate;
      navFn?.(activeTab.id, rewrittenUrl);
    }
    showNotice(
      nextMode
        ? `Mode Desktop aktif (${prefs.desktopViewportWidth}px · Chrome Linux x86_64).`
        : 'Mode Mobile aktif.'
    );
  };

  const handleToggleDesktopMode = () => {
    if (!activeTab) return;
    applyDesktopModeValue(!activeTab.desktopMode, false);
  };

  const handleToggleForceDesktopUa = (nextForce: boolean) => {
    setPrefs((prev) => ({ ...prev, forceDesktopUserAgent: nextForce }));
    if (activeTab) {
      window.NexoraAndroidBridge?.browserSetForceDesktopUserAgent?.(activeTab.id, nextForce);
    }
    showNotice(
      nextForce
        ? 'Force Desktop User Agent (Chrome Linux x86_64) aktif.'
        : 'User Agent mengikuti mode tab aktif.'
    );
  };

  const handleChangeViewportWidth = (widthPx: number) => {
    const clamped = clampDesktopViewportWidth(widthPx);
    setPrefs((prev) => ({ ...prev, desktopViewportWidth: clamped }));
    if (activeTab) {
      window.NexoraAndroidBridge?.browserSetDesktopViewportWidth?.(activeTab.id, clamped);
    }
    showNotice(`Lebar viewport desktop diatur ke ${clamped}px.`);
  };

  const handleToggleFullscreen = async () => {
    setMenuOpen(false);
    const el = browserRootRef.current;
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
        return;
      }
      if (el && typeof el.requestFullscreen === 'function') {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      }
    } catch {
      // Fallback for iframe / WebView environments where Fullscreen API is blocked
    }
    setIsFullscreen((prev) => !prev);
  };

  const handleToggleCookies = (enabled: boolean) => {
    setPrefs((prev) => ({ ...prev, cookiesEnabled: enabled }));
    window.NexoraAndroidBridge?.browserSetCookiesEnabled?.(enabled);
    showNotice(enabled ? 'Cookies diaktifkan.' : 'Cookies dinonaktifkan.');
  };

  const handleToggleYouTubeCompatCookies = (enabled: boolean) => {
    setYoutubeCompatCookies(enabled);
    window.NexoraAndroidBridge?.browserSetYouTubeCompatCookies?.(enabled);
    showNotice(
      enabled
        ? 'Kompatibilitas cookie YouTube & Google diaktifkan (khusus domain tepercaya).'
        : 'Kompatibilitas cookie pihak ketiga YouTube dinonaktifkan.'
    );
  };

  const handleDiagnoseBrowser = useCallback(() => {
    const raw = window.NexoraAndroidBridge?.browserDiagnose?.()
      ?? window.NexoraAndroidBridge?.browserGetDiagnosticsJson?.();
    if (raw && raw !== '{}') {
      try {
        const parsed = JSON.parse(raw) as BrowserDiagnosticsReport;
        setDiagnosticsReport(parsed);
        showNotice(`Diagnostik selesai · Status: ${parsed.browserEngineStatus}.`);
        return;
      } catch {
        // Fallback to web preview probe below
      }
    }
    const report = buildWebPreviewDiagnosticsReport({
      cookiesEnabled: prefs.cookiesEnabled,
      youtubeCompatCookiesEnabled: youtubeCompatCookies,
      lastPlaybackError,
      lastPlaybackErrorCategory,
    });
    setDiagnosticsReport(report);
    showNotice(`Diagnostik Web Preview selesai · Status: ${report.browserEngineStatus}.`);
  }, [lastPlaybackError, lastPlaybackErrorCategory, prefs.cookiesEnabled, showNotice, youtubeCompatCookies]);

  const handleRepairBrowser = () => {
    setLastPlaybackError(null);
    setLastPlaybackErrorCategory(null);
    if (isNativeSupported && activeTab) {
      window.NexoraAndroidBridge?.browserRepair?.(activeTab.id);
      showNotice('Memperbaiki konfigurasi WebView, layer hardware, dan sesi tanpa menghapus login...');
    } else {
      handleDiagnoseBrowser();
      showNotice('Pemeriksaan & pemulihan browser dijalankan (cookie & login tetap aman).');
    }
  };

  const handleClearCacheOnly = () => {
    if (isNativeSupported && window.NexoraAndroidBridge?.browserClearCacheOnly) {
      window.NexoraAndroidBridge.browserClearCacheOnly();
    } else {
      window.NexoraAndroidBridge?.browserClearData?.(true, false, false);
    }
    showNotice('Cache halaman dibersihkan. Cookies, sesi login, dan riwayat tetap aman.');
  };

  const handleCheckWebViewUpdates = () => {
    const opened = window.NexoraAndroidBridge?.browserOpenWebViewUpdates?.();
    if (opened) {
      showNotice('Membuka pembaruan Android System WebView di Play Store.');
      return;
    }
    showNotice('Pembaruan Android System WebView hanya tersedia langsung pada perangkat Android.');
  };

  const handleClearBrowsingData = () => {
    if (clearHistoryOpt) {
      setHistoryItems([]);
    }
    window.NexoraAndroidBridge?.browserClearData?.(
      clearCacheOpt,
      clearCookiesOpt,
      clearHistoryOpt
    );
    showNotice('Data penjelajahan yang dipilih telah dibersihkan.');
  };

  const handleAddManualBookmark = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = normalizeExternalUrl(
      /^https?:\/\//i.test(newBmUrl.trim()) ? newBmUrl.trim() : `https://${newBmUrl.trim()}`
    );
    if (!valid) {
      showNotice('Masukkan URL HTTPS/HTTP yang valid.');
      return;
    }
    setBookmarks((prev) => [
      {
        id: makeId('bm'),
        title: newBmTitle.trim() || extractDomainLabel(valid),
        url: valid,
        createdAt: Date.now(),
      },
      ...prev.filter((b) => b.url !== valid),
    ]);
    setNewBmTitle('');
    setNewBmUrl('');
    showNotice('Bookmark disimpan.');
  };

  const handleTriggerDownload = (e: React.FormEvent) => {
    e.preventDefault();
    const valid = normalizeExternalUrl(manualDownloadUrl.trim());
    if (!valid) {
      showNotice('Masukkan URL unduhan HTTP/HTTPS yang valid.');
      return;
    }
    const fileName = (() => {
      try {
        const seg = new URL(valid).pathname.split('/').filter(Boolean).pop();
        return seg && seg.includes('.') ? decodeURIComponent(seg) : 'download.bin';
      } catch {
        return 'download.bin';
      }
    })();

    if (isNativeSupported) {
      const ok = window.NexoraAndroidBridge?.browserStartDownload?.(
        valid,
        fileName,
        'application/octet-stream'
      );
      if (ok) {
        showNotice(`Unduhan dimulai melalui Android DownloadManager: ${fileName}`);
        refreshNativeDownloads();
      } else {
        showNotice('Gagal memulai unduhan di Android DownloadManager.');
      }
    } else {
      setDownloads((prev) => [
        {
          id: makeId('dl'),
          fileName,
          url: valid,
          mimeType: 'application/octet-stream',
          status: 'queued',
          progressPercent: 0,
          bytesDownloaded: 0,
          bytesTotal: 0,
          startedAt: Date.now(),
          error: 'Android DownloadManager hanya tersedia pada APK Android native.',
        },
        ...prev,
      ]);
      showNotice('URL dicatat. Unduhan penuh berjalan lewat Android DownloadManager pada APK.');
    }
    setManualDownloadUrl('');
  };

  const recentVisited = useMemo(() => {
    const seen = new Set<string>();
    const out: BrowserHistoryEntry[] = [];
    for (const h of historyItems) {
      if (seen.has(h.url)) continue;
      seen.add(h.url);
      out.push(h);
      if (out.length >= 6) break;
    }
    return out;
  }, [historyItems]);

  const filteredBookmarks = useMemo(() => {
    const q = bookmarkFilter.trim().toLowerCase();
    if (!q) return bookmarks;
    return bookmarks.filter(
      (b) => b.title.toLowerCase().includes(q) || b.url.toLowerCase().includes(q)
    );
  }, [bookmarks, bookmarkFilter]);

  const filteredHistory = useMemo(() => {
    const q = historyFilter.trim().toLowerCase();
    if (!q) return historyItems;
    return historyItems.filter(
      (h) => h.title.toLowerCase().includes(q) || h.url.toLowerCase().includes(q)
    );
  }, [historyItems, historyFilter]);

  const renderSecurityIcon = () => {
    if (!activeTab || isInternalBrowserUrl(activeTab.url)) {
      return <Compass className="w-3.5 h-3.5 text-sky-400 shrink-0" />;
    }
    if (isSecureHttpsUrl(activeTab.url)) {
      return (
        <span title="Koneksi HTTPS terenkripsi">
          <Lock className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
        </span>
      );
    }
    return (
      <span title="Koneksi HTTP tidak terenkripsi">
        <Info className="w-3.5 h-3.5 text-amber-400 shrink-0" />
      </span>
    );
  };

  const renderInternalPage = () => {
    if (!activeTab) return null;

    if (activeTab.url === BROWSER_BOOKMARKS_URL) {
      return (
        <div className="max-w-3xl mx-auto space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
                <BookmarkCheck className="w-4 h-4 text-amber-300" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Bookmark Manager</h2>
                <p className="text-[11px] text-slate-400">
                  {bookmarks.length} situs tersimpan di profil lokal NEXORA
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-white/10">
              <Search className="w-3.5 h-3.5 text-slate-400" />
              <input
                value={bookmarkFilter}
                onChange={(e) => setBookmarkFilter(e.target.value)}
                placeholder="Cari bookmark..."
                className="bg-transparent text-xs text-white focus:outline-none w-40"
              />
            </div>
          </div>

          <form
            onSubmit={handleAddManualBookmark}
            className="grid grid-cols-1 sm:grid-cols-[1fr_1.4fr_auto] gap-2 p-3 rounded-xl bg-slate-900/60 border border-white/10"
          >
            <input
              value={newBmTitle}
              onChange={(e) => setNewBmTitle(e.target.value)}
              placeholder="Nama situs (opsional)"
              className="px-3 py-1.5 rounded-lg bg-slate-950/60 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-400/60"
            />
            <input
              value={newBmUrl}
              onChange={(e) => setNewBmUrl(e.target.value)}
              placeholder="https://example.com"
              className="px-3 py-1.5 rounded-lg bg-slate-950/60 border border-white/10 text-xs text-white focus:outline-none focus:border-sky-400/60"
            />
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-medium text-white transition"
            >
              Simpan
            </button>
          </form>

          <div className="space-y-1.5">
            {filteredBookmarks.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-900/40 border border-white/10 text-xs text-slate-400">
                Belum ada bookmark yang cocok.
              </div>
            ) : (
              filteredBookmarks.map((bm) => (
                <div
                  key={bm.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-900/60 border border-white/10 hover:border-sky-400/40 transition"
                >
                  <button
                    type="button"
                    onClick={() => navigateTab(bm.url)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <FaviconBadge url={bm.url} isLoading={false} />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{bm.title}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">{bm.url}</div>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookmarks((prev) => prev.filter((x) => x.id !== bm.id))}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 transition"
                    title="Hapus bookmark"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (activeTab.url === BROWSER_HISTORY_URL) {
      return (
        <div className="max-w-3xl mx-auto space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
                <Clock className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Browsing History</h2>
                <p className="text-[11px] text-slate-400">{historyItems.length} halaman tercatat</p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-slate-900/70 border border-white/10">
                <Search className="w-3.5 h-3.5 text-slate-400" />
                <input
                  value={historyFilter}
                  onChange={(e) => setHistoryFilter(e.target.value)}
                  placeholder="Cari riwayat..."
                  className="bg-transparent text-xs text-white focus:outline-none w-36"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  setHistoryItems([]);
                  window.NexoraAndroidBridge?.browserClearData?.(false, false, true);
                  showNotice('Riwayat penjelajahan dibersihkan.');
                }}
                className="px-3 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/30 text-[11px] text-rose-200 transition"
              >
                Hapus Semua
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            {filteredHistory.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-900/40 border border-white/10 text-xs text-slate-400">
                Riwayat penjelajahan masih kosong.
              </div>
            ) : (
              filteredHistory.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-slate-900/60 border border-white/10 hover:border-sky-400/40 transition"
                >
                  <button
                    type="button"
                    onClick={() => navigateTab(item.url)}
                    className="flex items-center gap-3 min-w-0 flex-1 text-left"
                  >
                    <FaviconBadge url={item.url} isLoading={false} />
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-white truncate">{item.title}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">{item.url}</div>
                    </div>
                  </button>
                  <span className="text-[10px] text-slate-500 shrink-0 tabular-nums">
                    {new Date(item.visitedAt).toLocaleTimeString('id-ID', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                  <button
                    type="button"
                    onClick={() => setHistoryItems((prev) => prev.filter((x) => x.id !== item.id))}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-white/5 transition"
                    title="Hapus entri"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (activeTab.url === BROWSER_DOWNLOADS_URL) {
      return (
        <div className="max-w-3xl mx-auto space-y-5 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center">
                <Download className="w-4 h-4 text-emerald-300" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Downloads Manager</h2>
                <p className="text-[11px] text-slate-400">
                  {isNativeSupported
                    ? 'Terhubung ke Android DownloadManager (folder Downloads publik)'
                    : 'Unduhan penuh melalui Android DownloadManager aktif pada APK Android'}
                </p>
              </div>
            </div>
            {isNativeSupported && (
              <button
                type="button"
                onClick={refreshNativeDownloads}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] text-slate-200 flex items-center gap-1.5"
              >
                <RefreshCw className="w-3 h-3" /> Segarkan
              </button>
            )}
          </div>

          <form
            onSubmit={handleTriggerDownload}
            className="flex flex-col sm:flex-row gap-2 p-3 rounded-xl bg-slate-900/60 border border-white/10"
          >
            <input
              value={manualDownloadUrl}
              onChange={(e) => setManualDownloadUrl(e.target.value)}
              placeholder="Tempel URL file HTTPS untuk diunduh (mis. https://.../file.pdf)"
              className="flex-1 px-3 py-1.5 rounded-lg bg-slate-950/60 border border-white/10 text-xs text-white focus:outline-none focus:border-emerald-400/60"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white transition"
            >
              Unduh File
            </button>
          </form>

          <div className="space-y-2">
            {downloads.length === 0 ? (
              <div className="p-8 text-center rounded-xl bg-slate-900/40 border border-white/10 text-xs text-slate-400">
                Belum ada file unduhan.
              </div>
            ) : (
              downloads.map((dl) => (
                <div
                  key={dl.id}
                  className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10 space-y-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-white truncate">{dl.fileName}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">{dl.url}</div>
                    </div>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-slate-200 capitalize shrink-0">
                      {dl.status}
                    </span>
                  </div>

                  <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        dl.status === 'failed' || dl.status === 'cancelled'
                          ? 'bg-rose-500'
                          : dl.status === 'completed'
                          ? 'bg-emerald-400'
                          : 'bg-sky-400'
                      }`}
                      style={{ width: `${Math.max(4, Math.min(100, dl.progressPercent))}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                    <span>
                      {dl.error
                        ? dl.error
                        : dl.bytesTotal > 0
                        ? `${formatDownloadBytes(dl.bytesDownloaded)} / ${formatDownloadBytes(dl.bytesTotal)} (${dl.progressPercent}%)`
                        : `${dl.progressPercent}%`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {dl.status === 'completed' && typeof dl.downloadId === 'number' && isNativeSupported && (
                        <button
                          type="button"
                          onClick={() =>
                            window.NexoraAndroidBridge?.browserOpenDownload?.(dl.downloadId!)
                          }
                          className="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-200"
                        >
                          Buka
                        </button>
                      )}
                      {(dl.status === 'running' || dl.status === 'queued') &&
                        typeof dl.downloadId === 'number' &&
                        isNativeSupported && (
                          <button
                            type="button"
                            onClick={() => {
                              window.NexoraAndroidBridge?.browserCancelDownload?.(dl.downloadId!);
                              refreshNativeDownloads();
                            }}
                            className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200"
                          >
                            Batal
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => setDownloads((prev) => prev.filter((x) => x.id !== dl.id))}
                        className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-rose-300"
                        title="Hapus dari daftar"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      );
    }

    if (activeTab.url === BROWSER_SETTINGS_URL) {
      return (
        <div className="max-w-3xl mx-auto space-y-5 p-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center">
              <Settings className="w-4 h-4 text-indigo-300" />
            </div>
            <div>
              <h2 className="text-base font-semibold text-white">Browser Settings</h2>
              <p className="text-[11px] text-slate-400">
                Pengaturan mesin pencari, tampilan situs, cookies, dan privasi
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-2">
              <label className="text-xs font-medium text-white block">Mesin Pencari Default</label>
              <select
                value={prefs.searchEngine}
                onChange={(e) =>
                  setPrefs((prev) => ({
                    ...prev,
                    searchEngine: e.target.value as BrowserPreferences['searchEngine'],
                  }))
                }
                className="w-full px-3 py-1.5 rounded-lg bg-slate-950/70 border border-white/15 text-xs text-white focus:outline-none focus:border-sky-400"
              >
                <option value="google">Google</option>
                <option value="duckduckgo">DuckDuckGo</option>
                <option value="bing">Bing</option>
              </select>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-white">Page Zoom (50%–200%)</span>
                <div className="flex items-center gap-1.5">
                  <span className="text-xs text-sky-300 tabular-nums">{prefs.defaultZoomPercent}%</span>
                  <button
                    type="button"
                    onClick={() => handleSetZoom(100)}
                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 border border-white/10 text-[10px] text-slate-200"
                  >
                    Reset
                  </button>
                </div>
              </div>
              <input
                type="range"
                min={50}
                max={200}
                step={10}
                value={prefs.defaultZoomPercent}
                onChange={(e) => handleSetZoom(Number(e.target.value))}
                className="w-full accent-sky-400"
              />
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-white">Desktop Mode (Default)</div>
                <div className="text-[10px] text-slate-400">
                  Semua website &amp; tab baru dibuka dalam layout desktop Chrome
                </div>
              </div>
              <button
                type="button"
                onClick={() => applyDesktopModeValue(!prefs.desktopMode, true)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition ${
                  prefs.desktopMode
                    ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                    : 'bg-slate-800 border-white/10 text-slate-300'
                }`}
              >
                {prefs.desktopMode ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-white">Mobile Mode</div>
                <div className="text-[10px] text-slate-400">
                  Beralih ke tampilan responsif ponsel bila dibutuhkan
                </div>
              </div>
              <button
                type="button"
                onClick={() => applyDesktopModeValue(prefs.desktopMode ? false : true, true)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition ${
                  !prefs.desktopMode
                    ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                    : 'bg-slate-800 border-white/10 text-slate-300'
                }`}
              >
                {!prefs.desktopMode ? 'ON' : 'OFF'}
              </button>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-2 md:col-span-2">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-white">Force Desktop User Agent</div>
                  <div className="text-[10px] text-slate-400">
                    Kirim User Agent &amp; Client Hints Google Chrome Windows 11 (tanpa token Android)
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleForceDesktopUa(!prefs.forceDesktopUserAgent)}
                  className={`px-3 py-1 rounded-full text-[11px] font-medium border transition shrink-0 ${
                    prefs.forceDesktopUserAgent
                      ? 'bg-sky-500/25 border-sky-400/50 text-sky-200'
                      : 'bg-slate-800 border-white/10 text-slate-300'
                  }`}
                >
                  {prefs.forceDesktopUserAgent ? 'ON' : 'OFF'}
                </button>
              </div>
              <div className="px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-white/10 font-mono text-[10px] text-sky-200/90 break-all">
                {DEFAULT_DESKTOP_USER_AGENT}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-white">Desktop Viewport Width</span>
                <span className="text-xs text-sky-300 font-mono tabular-nums">
                  {prefs.desktopViewportWidth}px
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DESKTOP_VIEWPORT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleChangeViewportWidth(preset)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono border transition ${
                      prefs.desktopViewportWidth === preset
                        ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                        : 'bg-slate-800/80 border-white/10 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {preset}px
                  </button>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex flex-col justify-between gap-2.5">
              <div>
                <div className="text-xs font-medium text-white">Kontrol Cepat Halaman</div>
                <div className="text-[10px] text-slate-400">
                  Muat ulang dengan konfigurasi desktop terbaru atau aktifkan layar penuh
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    handleReloadOrStop();
                    showNotice('Reload Website dengan konfigurasi desktop aktif.');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/45 text-[11px] font-medium text-sky-100 inline-flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3 h-3" /> Reload Website
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleFullscreen()}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-medium text-slate-100 inline-flex items-center gap-1.5"
                >
                  {isFullscreen ? (
                    <Minimize2 className="w-3 h-3" />
                  ) : (
                    <Maximize2 className="w-3 h-3" />
                  )}
                  {isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}
                </button>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex items-center justify-between gap-3 md:col-span-2">
              <div>
                <div className="text-xs font-medium text-white">Izinkan Cookies</div>
                <div className="text-[10px] text-slate-400">
                  Cookie pihak ketiga selalu dibatasi di Android
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleCookies(!prefs.cookiesEnabled)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition ${
                  prefs.cookiesEnabled
                    ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-800 border-white/10 text-slate-300'
                }`}
              >
                {prefs.cookiesEnabled ? 'Aktif' : 'Mati'}
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Monitor className="w-4 h-4 text-sky-400" />
                <h3 className="text-xs font-semibold text-white">Uji Kompatibilitas Website Desktop</h3>
              </div>
              <span className="text-[10px] font-mono text-sky-300">
                {prefs.desktopMode ? `Desktop · ${prefs.desktopViewportWidth}px` : 'Mobile'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {DESKTOP_COMPAT_SITES.map((site) => (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => {
                    if (!prefs.desktopMode) applyDesktopModeValue(true, true);
                    navigateTab(site.url);
                  }}
                  className="p-2.5 rounded-lg bg-slate-950/60 hover:bg-sky-500/15 border border-white/10 hover:border-sky-400/40 text-left transition"
                >
                  <div className="text-[11.5px] font-medium text-white truncate">{site.label}</div>
                  <div className="text-[10px] text-slate-400 truncate mt-0.5">{site.note}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                <div>
                  <h3 className="text-xs font-semibold text-white">
                    YouTube &amp; Media Playback Diagnostics
                  </h3>
                  <p className="text-[10px] text-slate-400">
                    Memeriksa Android System WebView, codec media nyata, jaringan, dan pemulihan otomatis
                  </p>
                </div>
              </div>
              {diagnosticsReport && (
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                    diagnosticsReport.browserEngineStatus === 'OK'
                      ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                      : diagnosticsReport.browserEngineStatus === 'WARNING'
                        ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                        : 'bg-rose-500/20 border-rose-400/40 text-rose-200'
                  }`}
                >
                  {diagnosticsReport.browserEngineStatus}
                </span>
              )}
            </div>

            {/* Scoped YouTube/Google Cookie Toggle */}
            <div className="p-3 rounded-lg bg-slate-950/60 border border-white/10 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11.5px] font-medium text-white">
                  YouTube &amp; Google Playback Cookies
                </div>
                <div className="text-[10px] text-slate-400">
                  Hanya mengizinkan cookie pihak ketiga pada domain resmi YouTube/Google; situs lain tetap diblokir.
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleToggleYouTubeCompatCookies(!youtubeCompatCookies)}
                className={`px-3 py-1 rounded-full text-[11px] font-medium border transition shrink-0 ${
                  youtubeCompatCookies
                    ? 'bg-emerald-500/25 border-emerald-400/50 text-emerald-200'
                    : 'bg-slate-800 border-white/10 text-slate-300'
                }`}
              >
                {youtubeCompatCookies ? 'ON' : 'OFF'}
              </button>
            </div>

            {(() => {
              const report =
                diagnosticsReport ??
                buildWebPreviewDiagnosticsReport({
                  cookiesEnabled: prefs.cookiesEnabled,
                  youtubeCompatCookiesEnabled: youtubeCompatCookies,
                  lastPlaybackError,
                  lastPlaybackErrorCategory,
                });
              return (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">Android Version</span>
                      <span className="text-slate-100 font-medium text-right">{report.androidVersion}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">WebView Version</span>
                      <span
                        className={`font-mono text-right ${report.webViewOutdated ? 'text-amber-300' : 'text-sky-200'}`}
                      >
                        {report.webViewVersion}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">WebView Provider</span>
                      <span className="text-slate-100 font-mono truncate text-right">{report.webViewProvider}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">Browser Engine Status</span>
                      <span className="text-emerald-300 font-semibold">{report.browserEngineStatus}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">JavaScript Status</span>
                      <span className="text-emerald-300">{report.javascriptEnabled ? 'Enabled' : 'Disabled'}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">Cookie Status</span>
                      <span className="text-slate-100">
                        {report.cookiesEnabled ? 'Enabled' : 'Disabled'}
                        {report.hasYouTubeSessionCookie ? ' (YouTube Active)' : ''}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2 sm:col-span-2">
                      <span className="text-slate-400 shrink-0">Media Codec Status</span>
                      <span className="text-sky-200 font-mono text-right">{formatCodecSummary(report.codecs)}</span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">Hardware Acceleration</span>
                      <span className={report.hardwareAcceleration ? 'text-emerald-300' : 'text-amber-300'}>
                        {report.hardwareAcceleration ? 'Active' : 'Software Fallback'}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 flex justify-between gap-2">
                      <span className="text-slate-400">Network Status</span>
                      <span className={report.networkStatus === 'ONLINE' ? 'text-emerald-300' : 'text-amber-300'}>
                        {report.networkStatus}
                      </span>
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-950/60 border border-white/10 sm:col-span-2">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Last Playback Error</span>
                        <span className="text-slate-300 font-mono text-[10px]">
                          Retry {report.recoveryAttempts}/{report.maxRecoveryAttempts}
                        </span>
                      </div>
                      <div className="text-slate-200 mt-0.5 break-words">
                        {report.lastPlaybackError || 'None'}
                      </div>
                    </div>
                  </div>
                  {report.recommendations.length > 0 && (
                    <div className="rounded-lg bg-sky-500/10 border border-sky-400/25 px-3 py-2 text-[10.5px] text-sky-100 space-y-1">
                      {report.recommendations.map((rec, i) => (
                        <div key={i}>• {rec}</div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={handleDiagnoseBrowser}
                className="px-3 py-1.5 rounded-lg bg-sky-500/25 hover:bg-sky-500/35 border border-sky-400/45 text-[11px] font-medium text-sky-100 transition"
              >
                Diagnose Browser
              </button>
              <button
                type="button"
                onClick={handleRepairBrowser}
                className="px-3 py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/45 text-[11px] font-medium text-emerald-100 transition"
              >
                Repair Browser
              </button>
              <button
                type="button"
                onClick={handleClearCacheOnly}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/15 text-[11px] font-medium text-slate-100 transition"
              >
                Clear Cache
              </button>
              <button
                type="button"
                onClick={handleCheckWebViewUpdates}
                className="px-3 py-1.5 rounded-lg bg-indigo-500/25 hover:bg-indigo-500/35 border border-indigo-400/45 text-[11px] font-medium text-indigo-100 transition"
              >
                Check WebView Updates
              </button>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <h3 className="text-xs font-semibold text-white">Hapus Data Penjelajahan</h3>
            </div>
            <div className="flex flex-wrap gap-4 text-xs text-slate-300">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearCacheOpt}
                  onChange={(e) => setClearCacheOpt(e.target.checked)}
                />
                Cache halaman
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearCookiesOpt}
                  onChange={(e) => setClearCookiesOpt(e.target.checked)}
                />
                Cookies & sesi
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={clearHistoryOpt}
                  onChange={(e) => setClearHistoryOpt(e.target.checked)}
                />
                Riwayat penjelajahan
              </label>
            </div>
            <button
              type="button"
              onClick={handleClearBrowsingData}
              className="px-3.5 py-1.5 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/40 text-xs font-medium text-rose-100 transition"
            >
              Bersihkan Sekarang
            </button>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="text-xs font-medium text-white flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5 text-sky-400" /> Uji File Picker Upload (SAF)
              </div>
              <div className="text-[10px] text-slate-400">
                {lastUploadFileName
                  ? `Berkas dipilih: ${lastUploadFileName}`
                  : 'Formulir upload di website menggunakan Android Storage Access Framework secara otomatis.'}
              </div>
            </div>
            <label className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] text-slate-100 cursor-pointer transition">
              Pilih File
              <input
                type="file"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setLastUploadFileName(file.name);
                    showNotice(`File siap dipilih: ${file.name}`);
                  }
                }}
              />
            </label>
          </div>

          <div className="p-4 rounded-xl bg-slate-900/40 border border-white/10 flex items-center justify-between gap-3">
            <div>
              <div className="text-xs font-medium text-white">Dokumentasi Internal NEXORA</div>
              <div className="text-[10px] text-slate-400">
                Dipisahkan dari halaman utama Browser agar homepage tetap fokus ke internet.
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigateTab(BROWSER_DOCS_URL)}
              className="px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/30 text-[11px] text-sky-200 transition"
            >
              Buka Internal Docs
            </button>
          </div>
        </div>
      );
    }

    if (activeTab.url === BROWSER_DOCS_URL || activeTab.url.startsWith('nexora://docs')) {
      return (
        <div className="max-w-3xl mx-auto space-y-5 p-5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 flex items-center justify-center">
                <FileText className="w-4 h-4 text-sky-300" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-white">Internal Docs NEXORA</h2>
                <p className="text-[11px] text-slate-400">
                  Arsip dokumentasi teknis (terpisah dari homepage browser internet)
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => navigateTab(BROWSER_NEWTAB_URL)}
              className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] text-slate-200"
            >
              Kembali ke New Tab
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {NEXORA_INTERNAL_DOCS.map((doc) => (
              <button
                key={doc.url}
                type="button"
                onClick={() => onOpenSourceFile(doc.path)}
                className="text-left p-4 rounded-xl bg-slate-900/60 border border-white/10 hover:border-sky-400/50 transition space-y-1.5 group"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white group-hover:text-sky-300 transition">
                    {doc.title}
                  </span>
                  <FolderOpen className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{doc.desc}</p>
                <div className="text-[10px] font-mono text-sky-400/80">{doc.path}</div>
              </button>
            ))}
          </div>
        </div>
      );
    }

    // Default: Real Internet New Tab Page (Glassmorphism NEXORA)
    return (
      <div className="h-full overflow-y-auto bg-[radial-gradient(circle_at_top,rgba(56,189,248,0.18),transparent_55%),radial-gradient(circle_at_bottom_right,rgba(99,102,241,0.18),transparent_50%)]">
        <div className="max-w-3xl mx-auto px-5 py-10 space-y-8">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 backdrop-blur-md text-[11px] text-sky-200">
              <Compass className="w-3.5 h-3.5" />
              NEXORA Desktop Browser
            </div>
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Jelajahi Internet
            </h1>
            <p className="text-xs text-slate-300/85">
              Ketik alamat website seperti <span className="font-mono text-sky-300">google.com</span>,{' '}
              <span className="font-mono text-sky-300">youtube.com</span>, atau kata kunci pencarian
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newTabSearch.trim()) return;
              navigateTab(newTabSearch);
              setNewTabSearch('');
            }}
            className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-slate-900/65 backdrop-blur-xl border border-white/20 shadow-[0_12px_36px_rgba(2,6,23,0.45)] focus-within:border-sky-400/70 transition"
          >
            <Search className="w-4 h-4 text-sky-300 shrink-0" />
            <input
              value={newTabSearch}
              onChange={(e) => setNewTabSearch(e.target.value)}
              placeholder={`Cari di ${
                prefs.searchEngine === 'duckduckgo'
                  ? 'DuckDuckGo'
                  : prefs.searchEngine === 'bing'
                  ? 'Bing'
                  : 'Google'
              } atau ketik URL...`}
              className="flex-1 bg-transparent text-sm text-white placeholder:text-slate-400 focus:outline-none"
            />
            <button
              type="submit"
              className="px-4 py-1.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-xs font-semibold text-white transition shrink-0"
            >
              Telusuri
            </button>
          </form>

          {/* Website Shortcuts */}
          <section className="space-y-3">
            <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Shortcut Website
            </h2>
            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
              {QUICK_SHORTCUTS.map((sc) => (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => navigateTab(sc.url)}
                  className="flex flex-col items-center gap-2 p-3 rounded-2xl bg-slate-900/55 backdrop-blur-md border border-white/10 hover:border-sky-400/50 hover:bg-slate-800/65 transition group"
                >
                  <div
                    className={`w-10 h-10 rounded-xl bg-gradient-to-br ${sc.accent} flex items-center justify-center shadow-lg group-hover:scale-105 transition`}
                  >
                    <FaviconBadge url={sc.url} isLoading={false} />
                  </div>
                  <span className="text-[11px] font-medium text-slate-100 truncate w-full text-center">
                    {sc.title}
                  </span>
                </button>
              ))}
            </div>
          </section>

          {/* Bookmarks */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Bookmark
              </h2>
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_BOOKMARKS_URL)}
                className="text-[11px] text-sky-300 hover:text-sky-200"
              >
                Kelola
              </button>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {bookmarks.slice(0, 8).map((bm) => (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => navigateTab(bm.url)}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl bg-slate-900/55 backdrop-blur-md border border-white/10 hover:border-sky-400/40 text-left transition min-w-0"
                >
                  <FaviconBadge url={bm.url} isLoading={false} />
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-white truncate">{bm.title}</div>
                    <div className="text-[10px] text-slate-400 truncate">
                      {extractDomainLabel(bm.url)}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Recently Visited */}
          {recentVisited.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  Baru Dikunjungi
                </h2>
                <button
                  type="button"
                  onClick={() => navigateTab(BROWSER_HISTORY_URL)}
                  className="text-[11px] text-sky-300 hover:text-sky-200"
                >
                  Lihat Riwayat
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {recentVisited.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTab(item.url)}
                    className="flex items-center gap-3 px-3 py-2 rounded-xl bg-slate-900/50 border border-white/10 hover:border-sky-400/40 text-left transition min-w-0"
                  >
                    <FaviconBadge url={item.url} isLoading={false} />
                    <div className="min-w-0 flex-1">
                      <div className="text-xs text-slate-100 truncate">{item.title}</div>
                      <div className="text-[10px] text-slate-400 truncate font-mono">
                        {item.url}
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    );
  };

  const renderWebContent = () => {
    if (!activeTab) return null;

    if (activeTab.loadError) {
      const sslError = Boolean(activeTab.loadError.isSslError);
      return (
        <div className="h-full flex items-center justify-center p-6 bg-[radial-gradient(circle_at_top_left,rgba(225,29,72,0.14),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(79,70,229,0.18),transparent_52%),#050a1c]">
          <div className="max-w-md w-full rounded-2xl bg-[#0a122e]/90 backdrop-blur-xl border border-white/15 shadow-[0_20px_55px_rgba(2,6,23,0.6)] p-6 text-center space-y-4">
            <div
              className={`w-12 h-12 rounded-2xl border flex items-center justify-center mx-auto ${
                sslError
                  ? 'bg-amber-500/20 border-amber-400/35'
                  : 'bg-rose-500/20 border-rose-400/35'
              }`}
            >
              {sslError ? (
                <ShieldAlert className="w-6 h-6 text-amber-300" />
              ) : (
                <WifiOff className="w-6 h-6 text-rose-300" />
              )}
            </div>
            <div className="space-y-1">
              <h2 className="text-base font-semibold text-white">
                {sslError ? 'Koneksi Tidak Aman Dibatalkan' : 'Halaman Tidak Dapat Dimuat'}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {activeTab.loadError.description}
              </p>
              <p className="text-[11px] font-mono text-slate-400 break-all pt-1">
                {activeTab.loadError.failingUrl}
              </p>
              {typeof activeTab.loadError.code === 'number' && (
                <p className="text-[10px] text-slate-500">Kode Error: {activeTab.loadError.code}</p>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleReloadOrStop}
                className="px-4 py-1.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-xs font-medium text-white transition cursor-pointer"
              >
                Coba Lagi
              </button>
              {!sslError && (
                <button
                  type="button"
                  onClick={() => {
                    const target = activeTab.loadError?.failingUrl || activeTab.url;
                    const opened = window.NexoraAndroidBridge?.browserOpenInChrome?.(target);
                    if (!opened) {
                      showNotice('Buka di Chrome tersedia pada perangkat Android yang memiliki aplikasi Chrome.');
                    }
                  }}
                  className="px-4 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-medium text-amber-200 transition cursor-pointer"
                >
                  Buka di Chrome
                </button>
              )}
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_NEWTAB_URL)}
                className="px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs text-slate-200 transition cursor-pointer"
              >
                Kembali ke New Tab
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (isNativeSupported) {
      return (
        <div
          ref={viewportRef}
          className="relative w-full h-full bg-[#050a1c]/75 flex items-center justify-center"
        >
          <div className="text-center space-y-2 px-4 pointer-events-none">
            <Globe className="w-7 h-7 text-sky-400/70 mx-auto" />
            <div className="text-xs text-slate-300">
              {isObscured || !isActive
                ? 'Halaman dijeda sementara saat menu atau jendela lain aktif.'
                : `Memuat ${extractDomainLabel(activeTab.url)} secara langsung di Android WebView...`}
            </div>
          </div>
        </div>
      );
    }

    // Native Android System WebView engine is required to render websites directly
    // without iframe restrictions, proxies, screenshots, or HTML injection.
    return (
      <div className="h-full flex items-center justify-center p-6 bg-[radial-gradient(circle_at_top_left,rgba(225,29,72,0.14),transparent_48%),radial-gradient(circle_at_bottom_right,rgba(79,70,229,0.2),transparent_55%),#050a1c]">
        <div className="max-w-lg w-full rounded-2xl bg-[#0a122e]/88 backdrop-blur-xl border border-indigo-400/25 shadow-[0_24px_64px_rgba(2,6,23,0.65)] p-6 space-y-5 text-center">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-sky-500/25 via-indigo-500/25 to-rose-500/25 border border-white/15 flex items-center justify-center mx-auto">
            <FaviconBadge
              url={activeTab.url}
              isLoading={false}
              faviconDataUrl={activeTab.faviconDataUrl}
            />
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold text-white">
              Engine Android WebView Diperlukan
            </h2>
            <p className="text-xs text-slate-300 leading-relaxed">
              NEXORA Browser tidak lagi menggunakan iframe atau proxy untuk memuat situs. Situs
              seperti Google, YouTube, Wikipedia, dan GitHub dibuka langsung melalui native Android
              System WebView (<span className="font-mono text-sky-300">WebView.loadUrl()</span>) di
              dalam APK Android NEXORA.
            </p>
          </div>
          <div className="px-3.5 py-2 rounded-xl bg-slate-950/70 border border-white/10 text-[11px] font-mono text-sky-200 break-all">
            {activeTab.url}
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                navigator.clipboard
                  ?.writeText(activeTab.url)
                  .then(() => showNotice('URL disalin ke clipboard.'))
                  .catch(() => showNotice('Gagal menyalin URL.'));
              }}
              className="px-3.5 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/35 text-xs font-medium text-sky-100 inline-flex items-center gap-1.5 transition"
            >
              <Copy className="w-3.5 h-3.5" /> Salin URL
            </button>
            <button
              type="button"
              onClick={() => navigateTab(BROWSER_SETTINGS_URL)}
              className="px-3.5 py-1.5 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 border border-indigo-400/35 text-xs font-medium text-indigo-100 inline-flex items-center gap-1.5 transition"
            >
              <Settings className="w-3.5 h-3.5" /> Pengaturan
            </button>
            <button
              type="button"
              onClick={() => navigateTab(BROWSER_NEWTAB_URL)}
              className="px-3.5 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 border border-white/10 text-xs text-slate-200 transition"
            >
              Kembali ke New Tab
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      ref={browserRootRef}
      className={`flex flex-col bg-[#060c22]/94 text-slate-100 select-none ${
        isFullscreen ? 'fixed inset-0 z-[9999] h-screen w-screen' : 'h-full'
      }`}
    >
      {/* Tab Bar */}
      <div className="flex items-center gap-1 px-2 pt-1.5 bg-[linear-gradient(90deg,rgba(225,29,72,0.12),rgba(10,18,46,0.96)_28%,rgba(10,18,46,0.96)_72%,rgba(79,70,229,0.18))] border-b border-white/10 overflow-x-auto no-scrollbar">
        {tabs.map((tab) => {
          const active = tab.id === activeTab?.id;
          return (
            <div
              key={tab.id}
              onClick={() => setActiveTabId(tab.id)}
              className={`group flex items-center gap-2 px-2.5 py-1.5 rounded-t-lg text-[11px] max-w-[200px] min-w-[110px] cursor-pointer transition border border-b-0 ${
                active
                  ? 'bg-[#0e1a3d]/95 text-white border-sky-400/25 shadow-[0_-1px_12px_rgba(56,189,248,0.12)]'
                  : 'bg-slate-900/45 text-slate-400 border-transparent hover:bg-[#0b1430]/70 hover:text-slate-200'
              }`}
            >
              <FaviconBadge
                url={tab.url}
                isLoading={tab.isLoading}
                faviconDataUrl={tab.faviconDataUrl}
              />
              <span className="truncate flex-1">{tab.title}</span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleCloseTab(tab.id);
                }}
                className="p-0.5 rounded hover:bg-white/15 opacity-70 hover:opacity-100 shrink-0"
                title="Tutup tab"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() => handleAddTab(BROWSER_NEWTAB_URL)}
          className="p-1.5 rounded-lg hover:bg-white/10 text-slate-300 shrink-0 mb-0.5"
          title="Tab baru"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Navigation Bar */}
      <div className="relative flex items-center gap-1.5 px-2 py-1.5 bg-slate-800/95 border-b border-white/10">
        <button
          type="button"
          onClick={handleBack}
          disabled={!canGoBack}
          className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 transition"
          title="Kembali"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleForward}
          disabled={!canGoForward}
          className="p-1.5 rounded-lg hover:bg-white/10 disabled:opacity-35 transition"
          title="Maju"
        >
          <ArrowRight className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={handleReloadOrStop}
          className="p-1.5 rounded-lg hover:bg-white/10 transition"
          title={activeTab?.isLoading ? 'Hentikan' : 'Muat ulang'}
        >
          {activeTab?.isLoading ? (
            <Square className="w-3 h-3 fill-current" />
          ) : (
            <RefreshCw className="w-3.5 h-3.5" />
          )}
        </button>
        <button
          type="button"
          onClick={() => navigateTab(BROWSER_NEWTAB_URL)}
          className="p-1.5 rounded-lg hover:bg-white/10 transition"
          title="New Tab"
        >
          <Home className="w-3.5 h-3.5" />
        </button>

        {/* Address Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            navigateTab(addressInput);
          }}
          className="flex-1 flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-950/75 border border-white/15 focus-within:border-sky-400/70 min-w-0 transition"
        >
          {renderSecurityIcon()}
          <input
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            placeholder="Cari atau ketik alamat website (mis. google.com)"
            spellCheck={false}
            autoCapitalize="none"
            autoComplete="off"
            className="flex-1 bg-transparent text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none min-w-0 select-text"
          />
          <button
            type="submit"
            className="px-2 py-0.5 rounded-full bg-sky-500/20 hover:bg-sky-500/35 text-[10px] font-medium text-sky-200 transition shrink-0"
            title="Pergi / Cari"
          >
            Go
          </button>
        </form>

        {/* Bookmark Toggle */}
        <button
          type="button"
          onClick={handleToggleBookmark}
          className={`p-1.5 rounded-lg hover:bg-white/10 transition ${
            isCurrentBookmarked ? 'text-amber-400' : 'text-slate-300'
          }`}
          title={isCurrentBookmarked ? 'Hapus bookmark' : 'Bookmark halaman ini'}
        >
          {isCurrentBookmarked ? (
            <BookmarkCheck className="w-3.5 h-3.5" />
          ) : (
            <Bookmark className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Zoom Controls */}
        <div className="hidden md:flex items-center rounded-lg bg-slate-900/60 border border-white/10 px-0.5">
          <button
            type="button"
            onClick={() => handleAdjustZoom(-10)}
            className="p-1 hover:bg-white/10 rounded"
            title="Perkecil"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
          <span className="text-[10px] px-1 text-slate-300 tabular-nums">
            {activeTab?.zoomPercent ?? 100}%
          </span>
          <button
            type="button"
            onClick={() => handleAdjustZoom(10)}
            className="p-1 hover:bg-white/10 rounded"
            title="Perbesar"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
        </div>

        {/* Desktop / Mobile Mode */}
        <button
          type="button"
          onClick={handleToggleDesktopMode}
          className={`px-1.5 py-1 rounded-lg hover:bg-white/10 transition inline-flex items-center gap-1 ${
            activeTab?.desktopMode ? 'text-sky-300 bg-sky-500/15 border border-sky-400/30' : 'text-slate-300 border border-transparent'
          }`}
          title={
            activeTab?.desktopMode
              ? `Mode Desktop ${prefs.desktopViewportWidth}px aktif (klik untuk Mobile)`
              : 'Mode Mobile aktif (klik untuk Desktop)'
          }
        >
          {activeTab?.desktopMode ? (
            <>
              <Monitor className="w-3.5 h-3.5" />
              <span className="hidden lg:inline text-[10px] font-mono">
                {prefs.desktopViewportWidth}px
              </span>
            </>
          ) : (
            <Smartphone className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Fullscreen Toggle */}
        <button
          type="button"
          onClick={() => void handleToggleFullscreen()}
          className="p-1.5 rounded-lg hover:bg-white/10 transition text-slate-300 hover:text-white"
          title={isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}
        >
          {isFullscreen ? (
            <Minimize2 className="w-3.5 h-3.5" />
          ) : (
            <Maximize2 className="w-3.5 h-3.5" />
          )}
        </button>

        {/* Browser Menu */}
        <div className="relative" ref={menuRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            className="p-1.5 rounded-lg hover:bg-white/10 transition"
            title="Menu browser"
          >
            <MoreVertical className="w-3.5 h-3.5" />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-52 rounded-xl bg-slate-900/95 backdrop-blur-xl border border-white/15 shadow-2xl py-1.5 z-50 text-xs">
              <button
                type="button"
                onClick={() => handleAddTab(BROWSER_NEWTAB_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                <Plus className="w-3.5 h-3.5 text-slate-300" /> Tab Baru
              </button>
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_BOOKMARKS_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                <Bookmark className="w-3.5 h-3.5 text-amber-300" /> Bookmarks
              </button>
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_HISTORY_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                <Clock className="w-3.5 h-3.5 text-sky-300" /> History
              </button>
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_DOWNLOADS_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                <Download className="w-3.5 h-3.5 text-emerald-300" /> Downloads
              </button>
              <button
                type="button"
                onClick={() => void handleToggleFullscreen()}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                {isFullscreen ? (
                  <Minimize2 className="w-3.5 h-3.5 text-sky-300" />
                ) : (
                  <Maximize2 className="w-3.5 h-3.5 text-sky-300" />
                )}
                {isFullscreen ? 'Keluar Fullscreen' : 'Fullscreen'}
              </button>
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_SETTINGS_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left"
              >
                <Settings className="w-3.5 h-3.5 text-indigo-300" /> Browser Settings
              </button>
              <div className="my-1 border-t border-white/10" />
              <button
                type="button"
                onClick={() => navigateTab(BROWSER_DOCS_URL)}
                className="w-full px-3 py-1.5 flex items-center gap-2.5 hover:bg-white/10 text-left text-slate-300"
              >
                <FileText className="w-3.5 h-3.5 text-slate-400" /> Internal Docs (NEXORA)
              </button>
            </div>
          )}
        </div>

        {/* Loading Progress Bar */}
        {activeTab?.isLoading && (
          <div className="absolute left-0 right-0 bottom-0 h-0.5 bg-transparent overflow-hidden">
            <div
              className="h-full bg-gradient-to-r from-sky-400 via-cyan-300 to-indigo-400 transition-all duration-200"
              style={{ width: `${Math.max(10, Math.min(100, activeTab.progress))}%` }}
            />
          </div>
        )}
      </div>

      {/* Inline Status Toast */}
      {statusNotice && (
        <div className="shrink-0 px-3 py-1 bg-sky-500/15 border-b border-sky-400/25 flex items-center justify-between gap-2 text-[11px] text-sky-100">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-sky-300 shrink-0" />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            className="text-sky-200/70 hover:text-white"
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {/* Viewport */}
      <div className="flex-1 min-h-0 overflow-y-auto">
        {activeTab && isInternalBrowserUrl(activeTab.url)
          ? renderInternalPage()
          : renderWebContent()}
      </div>
    </div>
  );
}
