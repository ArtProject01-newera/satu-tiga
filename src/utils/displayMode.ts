export type SystemBarsDisplayMode = 'auto-hide-nav' | 'fullscreen' | 'show-bars';

export const DEFAULT_SYSTEM_BARS_DISPLAY_MODE: SystemBarsDisplayMode = 'auto-hide-nav';
export const SYSTEM_BARS_MODE_STORAGE_KEY = 'nexora.display.systemBarsMode.v1';

export interface DisplayModeOption {
  id: SystemBarsDisplayMode;
  labelId: string;
  labelEn: string;
  descId: string;
  descEn: string;
  hideNavigationBar: boolean;
  hideStatusBar: boolean;
  /** Value sent over NexoraAndroidBridge.setSystemBarsMode */
  nativeCode: 'auto_hide_nav' | 'fullscreen' | 'show_bars';
}

export const DISPLAY_MODE_OPTIONS: ReadonlyArray<DisplayModeOption> = [
  {
    id: 'auto-hide-nav',
    labelId: 'Auto Hide Navigation Bar',
    labelEn: 'Auto Hide Navigation Bar',
    descId:
      'Sembunyikan tombol navigasi Android (Back, Home, Recent Apps) & indikator gestur secara otomatis. Geser dari tepi layar untuk menampilkan sementara.',
    descEn:
      'Automatically hide Android navigation buttons (Back, Home, Recent Apps) & gesture indicator. Swipe from screen edge to reveal temporarily.',
    hideNavigationBar: true,
    hideStatusBar: true,
    nativeCode: 'auto_hide_nav',
  },
  {
    id: 'fullscreen',
    labelId: 'Fullscreen Mode',
    labelEn: 'Fullscreen Mode',
    descId:
      'Layar penuh penuh (Immersive Sticky) — sembunyikan Navigation Bar dan Status Bar agar desktop NEXORA memenuhi seluruh layar tanpa celah kosong.',
    descEn:
      'Full Immersive Sticky Mode — hides both Navigation Bar and Status Bar so NEXORA fills the entire screen with zero empty padding.',
    hideNavigationBar: true,
    hideStatusBar: true,
    nativeCode: 'fullscreen',
  },
  {
    id: 'show-bars',
    labelId: 'Show System Bars',
    labelEn: 'Show System Bars',
    descId:
      'Tampilkan kembali Navigation Bar dan Status Bar Android secara normal.',
    descEn: 'Keep Android Navigation Bar and Status Bar visible normally.',
    hideNavigationBar: false,
    hideStatusBar: false,
    nativeCode: 'show_bars',
  },
];

export function normalizeSystemBarsDisplayMode(raw: unknown): SystemBarsDisplayMode {
  if (raw === 'fullscreen' || raw === 'FULLSCREEN') return 'fullscreen';
  if (raw === 'show-bars' || raw === 'show_bars' || raw === 'SHOW_BARS') return 'show-bars';
  if (raw === 'auto-hide-nav' || raw === 'auto_hide_nav' || raw === 'AUTO_HIDE_NAV') {
    return 'auto-hide-nav';
  }
  return DEFAULT_SYSTEM_BARS_DISPLAY_MODE;
}

export function getDisplayModeNativeCode(
  mode: SystemBarsDisplayMode
): DisplayModeOption['nativeCode'] {
  if (mode === 'fullscreen') return 'fullscreen';
  if (mode === 'show-bars') return 'show_bars';
  return 'auto_hide_nav';
}

export function shouldHideSystemNavigationBar(mode: SystemBarsDisplayMode): boolean {
  return mode !== 'show-bars';
}

export function shouldHideSystemStatusBar(mode: SystemBarsDisplayMode): boolean {
  return mode === 'fullscreen' || mode === 'auto-hide-nav';
}

/**
 * Computes effective CSS safe-area insets for the desktop layout.
 * When system bars are auto-hidden or fullscreen, eliminates leftover empty padding
 * from the hidden navigation bar while preserving display cutout insets on edges.
 */
export function resolveEffectiveInsetsPx(params: {
  mode: SystemBarsDisplayMode;
  systemBarTopPx: number;
  systemBarRightPx: number;
  systemBarBottomPx: number;
  systemBarLeftPx: number;
  cutoutTopPx?: number;
  cutoutRightPx?: number;
  cutoutBottomPx?: number;
  cutoutLeftPx?: number;
}): {
  topPx: number;
  rightPx: number;
  bottomPx: number;
  leftPx: number;
} {
  const hideNav = shouldHideSystemNavigationBar(params.mode);
  const hideStatus = shouldHideSystemStatusBar(params.mode);

  const safeNum = (v?: number) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);

  return {
    topPx: hideStatus ? safeNum(params.cutoutTopPx) : Math.max(safeNum(params.systemBarTopPx), safeNum(params.cutoutTopPx)),
    rightPx: hideNav ? safeNum(params.cutoutRightPx) : Math.max(safeNum(params.systemBarRightPx), safeNum(params.cutoutRightPx)),
    bottomPx: hideNav ? safeNum(params.cutoutBottomPx) : Math.max(safeNum(params.systemBarBottomPx), safeNum(params.cutoutBottomPx)),
    leftPx: hideNav ? safeNum(params.cutoutLeftPx) : Math.max(safeNum(params.systemBarLeftPx), safeNum(params.cutoutLeftPx)),
  };
}

export function applyWebFullscreenPreference(mode: SystemBarsDisplayMode): void {
  if (typeof document === 'undefined') return;
  const isNativeAndroid =
    typeof window !== 'undefined' &&
    typeof window.NexoraAndroidBridge?.setSystemBarsMode === 'function';

  // Always update root dataset attribute so CSS layout adapts cleanly everywhere
  document.documentElement.dataset.nexoraDisplayMode = mode;

  if (isNativeAndroid) {
    window.NexoraAndroidBridge?.setSystemBarsMode?.(getDisplayModeNativeCode(mode));
    return;
  }

  // On desktop/mobile web preview, exit fullscreen if switching back to show-bars
  if (mode === 'show-bars' && document.fullscreenElement) {
    void document.exitFullscreen?.().catch(() => {});
  }
}

export async function requestBrowserFullscreenSafe(): Promise<boolean> {
  if (typeof document === 'undefined') return false;
  const el = document.documentElement;
  if (!el || typeof el.requestFullscreen !== 'function') return false;
  if (document.fullscreenElement) return true;
  try {
    await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions);
    return true;
  } catch {
    return false;
  }
}
