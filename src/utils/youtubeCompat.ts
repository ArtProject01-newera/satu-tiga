export type PlaybackErrorCategory =
  | 'NETWORK_OFFLINE'
  | 'DNS_OR_HOST'
  | 'TIMEOUT'
  | 'SSL_ERROR'
  | 'HTTP_SERVER_ERROR'
  | 'RENDERER_CRASH'
  | 'WEBVIEW_OUTDATED'
  | 'CODEC_UNSUPPORTED'
  | 'STREAM_FORBIDDEN_403'
  | 'COOKIE_OR_SESSION'
  | 'UNKNOWN_PLAYBACK_ERROR';

export interface MediaCodecSupport {
  h264: boolean;
  vp9: boolean;
  av1: boolean;
  hevc: boolean;
  aac: boolean;
  opus: boolean;
  hardwareAcceleratedCodecs?: string[];
}

export interface BrowserDiagnosticsReport {
  source: 'android_native' | 'web_preview';
  checkedAtIso: string;
  androidVersion: string;
  sdkInt: number | null;
  webViewVersion: string;
  webViewProvider: string;
  webViewOutdated: boolean;
  browserEngineStatus: 'OK' | 'WARNING' | 'ERROR';
  javascriptEnabled: boolean;
  cookiesEnabled: boolean;
  youtubeCompatCookiesEnabled: boolean;
  hasYouTubeSessionCookie: boolean;
  hardwareAcceleration: boolean;
  networkStatus: 'ONLINE' | 'OFFLINE' | 'UNVALIDATED' | 'UNKNOWN';
  codecs: MediaCodecSupport;
  lastPlaybackError: string | null;
  lastPlaybackErrorCategory: PlaybackErrorCategory | null;
  recoveryAttempts: number;
  maxRecoveryAttempts: number;
  recommendations: string[];
}

export const MAX_RECOVERY_RETRIES = 3;
export const BASE_RECOVERY_BACKOFF_MS = 1500;
export const MIN_RECOMMENDED_WEBVIEW_MAJOR = 105;

const TRUSTED_YOUTUBE_COMPAT_HOSTS = [
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
  'accounts.google.com',
  'consent.youtube.com',
  'myaccount.google.com',
];

export function isYouTubeCompatHost(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    return TRUSTED_YOUTUBE_COMPAT_HOSTS.some(
      (allowed) => host === allowed || host.endsWith(`.${allowed}`)
    );
  } catch {
    return false;
  }
}

export function classifyPlaybackError(params: {
  errorCode?: number;
  description?: string;
  isSslError?: boolean;
  isRendererCrash?: boolean;
  networkOnline?: boolean;
  webViewMajor?: number | null;
}): {
  category: PlaybackErrorCategory;
  recoverable: boolean;
  userMessage: string;
  suggestion: string;
} {
  if (params.isSslError) {
    return {
      category: 'SSL_ERROR',
      recoverable: false,
      userMessage: 'Koneksi SSL/TLS tidak aman atau sertifikat tidak valid.',
      suggestion: 'Pastikan tanggal & jam perangkat benar dan jangan gunakan jaringan Wi-Fi yang memodifikasi HTTPS.',
    };
  }
  if (params.isRendererCrash) {
    return {
      category: 'RENDERER_CRASH',
      recoverable: true,
      userMessage: 'Renderer Android System WebView dihentikan oleh sistem karena tekanan memori.',
      suggestion: 'Tab akan dipulihkan otomatis ke URL video terakhir tanpa menghapus cookie login.',
    };
  }

  const desc = (params.description || '').toLowerCase();
  const code = params.errorCode ?? 0;

  if (
    params.networkOnline === false ||
    desc.includes('err_internet_disconnected') ||
    desc.includes('err_network_changed') ||
    desc.includes('err_name_not_resolved') ||
    desc.includes('host_lookup') ||
    code === -2 // ERROR_HOST_LOOKUP fallback when offline
  ) {
    if (params.networkOnline === false || desc.includes('disconnected')) {
      return {
        category: 'NETWORK_OFFLINE',
        recoverable: true,
        userMessage: 'Perangkat sedang offline atau koneksi internet terputus.',
        suggestion: 'Periksa Wi-Fi / data seluler, lalu coba pulihkan pemutaran.',
      };
    }
    return {
      category: 'DNS_OR_HOST',
      recoverable: true,
      userMessage: 'Alamat server tidak dapat dijangkau (DNS/Host Lookup gagal).',
      suggestion: 'Periksa koneksi DNS atau coba muat ulang setelah jaringan stabil.',
    };
  }

  if (desc.includes('timed_out') || desc.includes('timeout') || code === -8) {
    return {
      category: 'TIMEOUT',
      recoverable: true,
      userMessage: 'Waktu tunggu koneksi ke server video habis (timeout).',
      suggestion: 'Tunggu beberapa saat lalu gunakan pemulihan otomatis.',
    };
  }

  if (code >= 500 && code < 600) {
    return {
      category: 'HTTP_SERVER_ERROR',
      recoverable: true,
      userMessage: `Server video sedang mengalami gangguan (HTTP ${code}).`,
      suggestion: 'Server sedang sibuk. Coba muat ulang kembali beberapa saat lagi.',
    };
  }

  if (code === 403 || desc.includes('403') || desc.includes('forbidden')) {
    return {
      category: 'STREAM_FORBIDDEN_403',
      recoverable: false,
      userMessage: 'Stream video ditolak server (HTTP 403) atau sesi token stream sudah habis.',
      suggestion: 'Coba muat ulang dari detik terakhir atau buka video ini langsung di Chrome.',
    };
  }

  if (
    desc.includes('codec') ||
    desc.includes('decode') ||
    desc.includes('media_err_decode') ||
    desc.includes('media_err_src_not_supported') ||
    desc.includes('av01') ||
    desc.includes('vp09.02') ||
    desc.includes('10-bit')
  ) {
    return {
      category: 'CODEC_UNSUPPORTED',
      recoverable: false,
      userMessage: 'Format atau codec video (AV1/VP9 10-bit) gagal didekode oleh perangkat ini.',
      suggestion: 'Mencoba fallback H.264/VP9 8-bit satu kali dari detik terakhir, atau buka di Chrome jika tetap gagal.',
    };
  }

  if (desc.includes('cookie') || desc.includes('sign in') || desc.includes('consent')) {
    return {
      category: 'COOKIE_OR_SESSION',
      recoverable: true,
      userMessage: 'Sesi atau cookie YouTube/Google memerlukan verifikasi ulang.',
      suggestion: 'Pastikan Cookies dan Kompatibilitas Cookie YouTube aktif tanpa menghapus sesi login.',
    };
  }

  if (
    typeof params.webViewMajor === 'number' &&
    params.webViewMajor > 0 &&
    params.webViewMajor < MIN_RECOMMENDED_WEBVIEW_MAJOR
  ) {
    return {
      category: 'WEBVIEW_OUTDATED',
      recoverable: false,
      userMessage: `Versi Android System WebView (${params.webViewMajor}) sudah terlalu lama untuk pemutaran YouTube modern.`,
      suggestion: 'Ketuk "Check WebView Updates" untuk memperbarui Android System WebView dari Play Store.',
    };
  }

  return {
    category: 'UNKNOWN_PLAYBACK_ERROR',
    recoverable: true,
    userMessage: params.description || 'Terjadi gangguan saat memuat atau memutar halaman video.',
    suggestion: 'Jalankan Diagnose Browser atau Repair Browser untuk memulihkan komponen yang bermasalah.',
  };
}

export function computeRecoveryBackoffMs(attemptIndex: number): number {
  const safeAttempt = Math.max(0, Math.min(MAX_RECOVERY_RETRIES, Math.floor(attemptIndex)));
  return BASE_RECOVERY_BACKOFF_MS * Math.pow(2, safeAttempt);
}

export function canAttemptAutoRecovery(
  attemptCount: number,
  category: PlaybackErrorCategory
): boolean {
  if (attemptCount >= MAX_RECOVERY_RETRIES) return false;
  return (
    category !== 'SSL_ERROR' &&
    category !== 'CODEC_UNSUPPORTED' &&
    category !== 'STREAM_FORBIDDEN_403' &&
    category !== 'WEBVIEW_OUTDATED'
  );
}

export function shouldTriggerOneShotCodecFallback(
  category: PlaybackErrorCategory,
  alreadyAttempted: boolean
): boolean {
  return category === 'CODEC_UNSUPPORTED' && !alreadyAttempted;
}

export function isSameYouTubeVideoUrl(a: string, b: string): boolean {
  if (a === b) return true;
  try {
    const ua = new URL(a);
    const ub = new URL(b);
    if (!isYouTubeCompatHost(a) || !isYouTubeCompatHost(b)) return false;
    return (
      ua.pathname === ub.pathname &&
      ua.searchParams.get('v') === ub.searchParams.get('v') &&
      ua.searchParams.get('list') === ub.searchParams.get('list')
    );
  } catch {
    return false;
  }
}

/**
 * Safely preserves playback timestamp on standard YouTube watch URLs without modifying
 * player internals or using unofficial URLs.
 */
export function appendYouTubeTimestampSafely(rawUrl: string, seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 2) return rawUrl;
  try {
    const parsed = new URL(rawUrl);
    if (!isYouTubeCompatHost(rawUrl)) return rawUrl;
    if (!parsed.pathname.startsWith('/watch')) return rawUrl;
    if (!parsed.searchParams.has('v')) return rawUrl;
    parsed.searchParams.set('t', `${Math.floor(seconds)}s`);
    return parsed.toString();
  } catch {
    return rawUrl;
  }
}

export function probeWebPreviewMediaCodecs(): MediaCodecSupport {
  if (typeof document === 'undefined') {
    return { h264: false, vp9: false, av1: false, hevc: false, aac: false, opus: false };
  }
  const v = document.createElement('video');
  const a = document.createElement('audio');
  const can = (el: HTMLMediaElement, type: string) => {
    try {
      const res = el.canPlayType(type);
      return res === 'probably' || res === 'maybe';
    } catch {
      return false;
    }
  };
  return {
    h264: can(v, 'video/mp4; codecs="avc1.42E01E"'),
    vp9: can(v, 'video/webm; codecs="vp9"'),
    av1: can(v, 'video/mp4; codecs="av01.0.05M.08"'),
    hevc: can(v, 'video/mp4; codecs="hvc1.1.6.L93.B0"'),
    aac: can(a, 'audio/mp4; codecs="mp4a.40.2"'),
    opus: can(a, 'audio/webm; codecs="opus"'),
  };
}

export function parseWebViewMajorVersion(versionName: string): number | null {
  const m = /^(\d+)/.exec((versionName || '').trim());
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function buildWebPreviewDiagnosticsReport(params: {
  cookiesEnabled: boolean;
  youtubeCompatCookiesEnabled: boolean;
  lastPlaybackError: string | null;
  lastPlaybackErrorCategory?: PlaybackErrorCategory | null;
}): BrowserDiagnosticsReport {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const chromeMatch = /Chrome\/([0-9.]+)/.exec(ua);
  const webViewVersion = chromeMatch?.[1] ?? 'Browser Preview';
  const webViewMajor = parseWebViewMajorVersion(webViewVersion);
  const webViewOutdated =
    webViewMajor !== null && webViewMajor < MIN_RECOMMENDED_WEBVIEW_MAJOR;
  const codecs = probeWebPreviewMediaCodecs();
  const online =
    typeof navigator !== 'undefined' && typeof navigator.onLine === 'boolean'
      ? navigator.onLine
      : true;

  const recommendations: string[] = [];
  if (!online) {
    recommendations.push('Perangkat terdeteksi offline — periksa koneksi internet.');
  }
  if (!params.cookiesEnabled) {
    recommendations.push('Cookies dinonaktifkan — aktifkan untuk login dan sesi YouTube stabil.');
  }
  if (webViewOutdated) {
    recommendations.push('Perbarui engine browser/WebView ke versi terbaru untuk codec modern.');
  }
  if (!codecs.h264 && !codecs.vp9) {
    recommendations.push('Codec video utama (H.264/VP9) tidak terdeteksi pada preview ini.');
  }
  recommendations.push(
    'Untuk pengujian pemutaran YouTube penuh dengan hardware codec Android, jalankan pada APK Android 10+.'
  );

  return {
    source: 'web_preview',
    checkedAtIso: new Date().toISOString(),
    androidVersion: 'Web Preview (Non-Android)',
    sdkInt: null,
    webViewVersion,
    webViewProvider: 'Host Browser Engine',
    webViewOutdated,
    browserEngineStatus: !online || webViewOutdated ? 'WARNING' : 'OK',
    javascriptEnabled: true,
    cookiesEnabled: params.cookiesEnabled,
    youtubeCompatCookiesEnabled: params.youtubeCompatCookiesEnabled,
    hasYouTubeSessionCookie: false,
    hardwareAcceleration: true,
    networkStatus: online ? 'ONLINE' : 'OFFLINE',
    codecs,
    lastPlaybackError: params.lastPlaybackError,
    lastPlaybackErrorCategory: params.lastPlaybackErrorCategory ?? null,
    recoveryAttempts: 0,
    maxRecoveryAttempts: MAX_RECOVERY_RETRIES,
    recommendations,
  };
}

export function formatCodecSummary(codecs: MediaCodecSupport): string {
  const list: string[] = [];
  if (codecs.h264) list.push('H.264');
  if (codecs.vp9) list.push('VP9');
  if (codecs.av1) list.push('AV1');
  if (codecs.hevc) list.push('HEVC');
  if (codecs.aac) list.push('AAC');
  if (codecs.opus) list.push('Opus');
  return list.length > 0 ? list.join(' · ') : 'None detected';
}
