export interface BrowserBookmark {
  id: string;
  title: string;
  url: string;
  createdAt: number;
}

export interface BrowserHistoryEntry {
  id: string;
  title: string;
  url: string;
  visitedAt: number;
}

export interface BrowserDownloadEntry {
  id: string;
  fileName: string;
  url: string;
  mimeType: string;
  status: 'queued' | 'running' | 'completed' | 'failed' | 'cancelled';
  progressPercent: number;
  bytesDownloaded: number;
  bytesTotal: number;
  downloadId?: number;
  startedAt: number;
  error?: string;
}

export interface BrowserShortcut {
  id: string;
  title: string;
  url: string;
  accent: string;
}

export interface NexoraDocEntry {
  title: string;
  url: string;
  path: string;
  desc: string;
}

export type BrowserInternalPage =
  | 'newtab'
  | 'bookmarks'
  | 'history'
  | 'downloads'
  | 'settings'
  | 'docs';

export const BROWSER_NEWTAB_URL = 'nexora://newtab';
export const BROWSER_BOOKMARKS_URL = 'nexora://bookmarks';
export const BROWSER_HISTORY_URL = 'nexora://history';
export const BROWSER_DOWNLOADS_URL = 'nexora://downloads';
export const BROWSER_SETTINGS_URL = 'nexora://settings';
export const BROWSER_DOCS_URL = 'nexora://docs';

const STORAGE_BOOKMARKS_KEY = 'nexora.browser.bookmarks.v2';
const STORAGE_HISTORY_KEY = 'nexora.browser.history.v2';
const STORAGE_DOWNLOADS_KEY = 'nexora.browser.downloads.v2';
const STORAGE_PREFS_KEY = 'nexora.browser.prefs.v2';

export interface BrowserPreferences {
  desktopMode: boolean;
  cookiesEnabled: boolean;
  defaultZoomPercent: number;
  searchEngine: 'google' | 'duckduckgo' | 'bing';
}

export const DEFAULT_BROWSER_PREFS: BrowserPreferences = {
  desktopMode: true,
  cookiesEnabled: true,
  defaultZoomPercent: 100,
  searchEngine: 'google',
};

export const QUICK_SHORTCUTS: BrowserShortcut[] = [
  { id: 'google', title: 'Google', url: 'https://www.google.com', accent: 'from-blue-500 to-sky-500' },
  { id: 'youtube', title: 'YouTube', url: 'https://www.youtube.com', accent: 'from-rose-500 to-red-600' },
  { id: 'wikipedia', title: 'Wikipedia', url: 'https://www.wikipedia.org', accent: 'from-slate-500 to-slate-700' },
  { id: 'github', title: 'GitHub', url: 'https://github.com', accent: 'from-indigo-500 to-slate-800' },
  { id: 'reddit', title: 'Reddit', url: 'https://www.reddit.com', accent: 'from-orange-500 to-amber-600' },
  { id: 'mdn', title: 'MDN Docs', url: 'https://developer.mozilla.org', accent: 'from-cyan-500 to-blue-700' },
];

export const DEFAULT_BOOKMARKS: BrowserBookmark[] = [
  { id: 'bm-google', title: 'Google', url: 'https://www.google.com', createdAt: 1 },
  { id: 'bm-youtube', title: 'YouTube', url: 'https://www.youtube.com', createdAt: 2 },
  { id: 'bm-wikipedia', title: 'Wikipedia', url: 'https://www.wikipedia.org', createdAt: 3 },
  { id: 'bm-github', title: 'GitHub', url: 'https://github.com', createdAt: 4 },
];

/**
 * Separated internal documentation entries — accessible ONLY through the
 * Browser menu -> Internal Docs section, NEVER as the browser homepage.
 */
export const NEXORA_INTERNAL_DOCS: NexoraDocEntry[] = [
  {
    title: 'README Arsitektur NEXORA',
    url: 'nexora://docs/README.md',
    path: 'README.md',
    desc: 'Panduan arsitektur multi-modul Kotlin, Compose, C++20 NDK, dan ABI arm64-v8a.',
  },
  {
    title: 'Audit & Signed Release (Stage 7)',
    url: 'nexora://docs/STAGE7_AUDIT_AND_RELEASE.md',
    path: 'docs/STAGE7_AUDIT_AND_RELEASE.md',
    desc: 'Daftar perbaikan JNI/Gradle, performa startup, guard memori, dan GitHub Secrets.',
  },
  {
    title: 'Kebijakan Runtime Windows',
    url: 'nexora://docs/RUNTIME_POLICY.md',
    path: 'docs/RUNTIME_POLICY.md',
    desc: 'Prinsip kejujuran Wine Android & gerbang validasi Box64 tanpa binary palsu.',
  },
  {
    title: 'GitHub Actions ARM64 Workflow',
    url: 'nexora://ci/android-build.yml',
    path: '.github/workflows/nexora-android-build.yml',
    desc: 'Pipeline build Debug & Signed Release khusus ARM64-v8a.',
  },
  {
    title: 'Skrip Verifikasi APK',
    url: 'nexora://scripts/verify_apk_arm64.sh',
    path: 'scripts/verify_apk_arm64.sh',
    desc: 'Pemeriksaan ABI tunggal arm64-v8a, minSdk 29, dan apksigner verify.',
  },
  {
    title: 'Fondasi Stage 1 Checklist',
    url: 'nexora://docs/STAGE1_FOUNDATION.md',
    path: 'docs/STAGE1_FOUNDATION.md',
    desc: 'Konfigurasi awal Gradle Kotlin DSL, DI container, dan CMake.',
  },
];

const BLOCKED_SCHEMES = ['javascript:', 'data:', 'vbscript:', 'file:', 'blob:', 'content:'];

export interface ResolvedNavigation {
  url: string;
  kind: 'internal' | 'web' | 'blocked';
  internalPage?: BrowserInternalPage;
  docPath?: string;
  error?: string;
}

export function buildSearchUrl(
  query: string,
  engine: BrowserPreferences['searchEngine'] = 'google'
): string {
  const encoded = encodeURIComponent(query.trim());
  switch (engine) {
    case 'duckduckgo':
      return `https://duckduckgo.com/?q=${encoded}`;
    case 'bing':
      return `https://www.bing.com/search?q=${encoded}`;
    case 'google':
    default:
      return `https://www.google.com/search?q=${encoded}`;
  }
}

export function normalizeExternalUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Resolves user input from the address bar or search box:
 * - Internal pages (`nexora://newtab`, `bookmarks`, `history`, `downloads`, `settings`, `docs`)
 * - Blocks dangerous schemes (`javascript:`, `data:`, `file:`, `vbscript:`)
 * - Domain names like `google.com`, `youtube.com`, `wikipedia.org` -> `https://<domain>`
 * - Explicit `http://` / `https://` URLs -> validated web URL
 * - Search queries -> Google/DuckDuckGo/Bing search URL
 *
 * Legacy `nexora://portal/home` is redirected to the real New Tab page.
 */
export function resolveAddressBarInput(
  rawInput: string,
  engine: BrowserPreferences['searchEngine'] = 'google'
): ResolvedNavigation {
  const trimmed = rawInput.trim();
  if (!trimmed || trimmed === 'nexora://portal/home' || trimmed === BROWSER_NEWTAB_URL) {
    return { url: BROWSER_NEWTAB_URL, kind: 'internal', internalPage: 'newtab' };
  }

  const lower = trimmed.toLowerCase();

  for (const scheme of BLOCKED_SCHEMES) {
    if (lower.startsWith(scheme)) {
      return {
        url: BROWSER_NEWTAB_URL,
        kind: 'blocked',
        error: `Skema URL "${scheme}" diblokir demi keamanan browser.`,
      };
    }
  }

  if (lower === BROWSER_BOOKMARKS_URL) {
    return { url: BROWSER_BOOKMARKS_URL, kind: 'internal', internalPage: 'bookmarks' };
  }
  if (lower === BROWSER_HISTORY_URL) {
    return { url: BROWSER_HISTORY_URL, kind: 'internal', internalPage: 'history' };
  }
  if (lower === BROWSER_DOWNLOADS_URL) {
    return { url: BROWSER_DOWNLOADS_URL, kind: 'internal', internalPage: 'downloads' };
  }
  if (lower === BROWSER_SETTINGS_URL) {
    return { url: BROWSER_SETTINGS_URL, kind: 'internal', internalPage: 'settings' };
  }
  if (lower === BROWSER_DOCS_URL || lower === 'nexora://docs/') {
    return { url: BROWSER_DOCS_URL, kind: 'internal', internalPage: 'docs' };
  }

  const docMatch = NEXORA_INTERNAL_DOCS.find((d) => d.url.toLowerCase() === lower);
  if (docMatch) {
    return {
      url: docMatch.url,
      kind: 'internal',
      internalPage: 'docs',
      docPath: docMatch.path,
    };
  }

  if (lower.startsWith('nexora://')) {
    return { url: BROWSER_NEWTAB_URL, kind: 'internal', internalPage: 'newtab' };
  }

  // Explicit http(s) URL
  if (lower.startsWith('https://') || lower.startsWith('http://')) {
    const valid = normalizeExternalUrl(trimmed);
    if (!valid) {
      return {
        url: BROWSER_NEWTAB_URL,
        kind: 'blocked',
        error: 'Format URL tidak valid.',
      };
    }
    return { url: valid, kind: 'web' };
  }

  // Looks like a domain/host without scheme (e.g. "google.com", "youtube.com/watch?v=...", "localhost:3000")
  const hasSpaces = /\s/.test(trimmed);
  const looksLikeDomain =
    !hasSpaces &&
    (/^([a-z0-9-]+\.)+[a-z]{2,}(\/.*|\?.*|#.*)?$/i.test(trimmed) ||
      /^localhost(:\d+)?(\/.*)?$/i.test(trimmed) ||
      /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(trimmed));

  if (looksLikeDomain) {
    const scheme = /^localhost(:\d+)?/i.test(trimmed) || /^\d{1,3}(\.\d{1,3}){3}/.test(trimmed)
      ? 'http://'
      : 'https://';
    const candidate = normalizeExternalUrl(`${scheme}${trimmed}`);
    if (candidate) {
      return { url: candidate, kind: 'web' };
    }
  }

  // Plain search text -> search engine
  return {
    url: buildSearchUrl(trimmed, engine),
    kind: 'web',
  };
}

export function extractDomainLabel(url: string): string {
  if (url === BROWSER_NEWTAB_URL) return 'New Tab';
  if (url === BROWSER_BOOKMARKS_URL) return 'Bookmarks';
  if (url === BROWSER_HISTORY_URL) return 'History';
  if (url === BROWSER_DOWNLOADS_URL) return 'Downloads';
  if (url === BROWSER_SETTINGS_URL) return 'Browser Settings';
  if (url.startsWith('nexora://docs') || url.startsWith('nexora://ci') || url.startsWith('nexora://scripts')) {
    return 'Internal Docs';
  }
  try {
    const parsed = new URL(url);
    return parsed.hostname.replace(/^www\./, '') || url;
  } catch {
    return url.slice(0, 24) || 'Page';
  }
}

export function isSecureHttpsUrl(url: string): boolean {
  return url.toLowerCase().startsWith('https://');
}

export function isInternalBrowserUrl(url: string): boolean {
  return url.toLowerCase().startsWith('nexora://');
}

export function getFaviconUrl(url: string): string | null {
  if (!url.startsWith('http://') && !url.startsWith('https://')) return null;
  try {
    const host = new URL(url).hostname;
    if (!host || host === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
    return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(host)}&sz=32`;
  } catch {
    return null;
  }
}

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // storage quota ignored
  }
}

export function loadBrowserBookmarks(): BrowserBookmark[] {
  const list = safeReadJson<BrowserBookmark[]>(STORAGE_BOOKMARKS_KEY, DEFAULT_BOOKMARKS);
  return Array.isArray(list) ? list.filter((b) => b && typeof b.url === 'string') : DEFAULT_BOOKMARKS;
}

export function saveBrowserBookmarks(items: BrowserBookmark[]): void {
  safeWriteJson(STORAGE_BOOKMARKS_KEY, items.slice(0, 200));
}

export function loadBrowserHistory(): BrowserHistoryEntry[] {
  const list = safeReadJson<BrowserHistoryEntry[]>(STORAGE_HISTORY_KEY, []);
  return Array.isArray(list) ? list.filter((h) => h && typeof h.url === 'string') : [];
}

export function saveBrowserHistory(items: BrowserHistoryEntry[]): void {
  safeWriteJson(STORAGE_HISTORY_KEY, items.slice(0, 300));
}

export function loadBrowserDownloads(): BrowserDownloadEntry[] {
  const list = safeReadJson<BrowserDownloadEntry[]>(STORAGE_DOWNLOADS_KEY, []);
  return Array.isArray(list) ? list.filter((d) => d && typeof d.url === 'string') : [];
}

export function saveBrowserDownloads(items: BrowserDownloadEntry[]): void {
  safeWriteJson(STORAGE_DOWNLOADS_KEY, items.slice(0, 100));
}

export function loadBrowserPrefs(): BrowserPreferences {
  const raw = safeReadJson<Partial<BrowserPreferences>>(STORAGE_PREFS_KEY, {});
  return {
    desktopMode: raw.desktopMode !== false,
    cookiesEnabled: raw.cookiesEnabled !== false,
    defaultZoomPercent:
      typeof raw.defaultZoomPercent === 'number'
        ? Math.max(50, Math.min(200, Math.round(raw.defaultZoomPercent)))
        : 100,
    searchEngine:
      raw.searchEngine === 'duckduckgo' || raw.searchEngine === 'bing' ? raw.searchEngine : 'google',
  };
}

export function saveBrowserPrefs(prefs: BrowserPreferences): void {
  safeWriteJson(STORAGE_PREFS_KEY, prefs);
}

export function formatDownloadBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / Math.pow(1024, idx)).toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}
