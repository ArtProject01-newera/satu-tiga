import assert from 'node:assert/strict';
import test from 'node:test';
import { findSourceFileByPath } from '../data/androidProject';
import {
  appendYouTubeTimestampSafely,
  buildWebPreviewDiagnosticsReport,
  canAttemptAutoRecovery,
  classifyPlaybackError,
  computeRecoveryBackoffMs,
  formatCodecSummary,
  isYouTubeCompatHost,
  MAX_RECOVERY_RETRIES,
  parseWebViewMajorVersion,
} from './youtubeCompat';

test('isYouTubeCompatHost allows official YouTube/Google domains and rejects untrusted origins', () => {
  assert.equal(isYouTubeCompatHost('https://www.youtube.com/watch?v=abc123'), true);
  assert.equal(isYouTubeCompatHost('https://m.youtube.com/watch?v=abc123'), true);
  assert.equal(isYouTubeCompatHost('https://youtu.be/abc123'), true);
  assert.equal(isYouTubeCompatHost('https://accounts.google.com/signin'), true);
  assert.equal(isYouTubeCompatHost('https://youtube.com.evil.example/watch?v=1'), false);
  assert.equal(isYouTubeCompatHost('javascript:alert(1)'), false);
  assert.equal(isYouTubeCompatHost('https://random-ad-site.example'), false);
});

test('classifyPlaybackError distinguishes SSL, renderer crash, offline, DNS, timeout, HTTP 5xx, codec, and outdated WebView', () => {
  assert.equal(classifyPlaybackError({ isSslError: true }).category, 'SSL_ERROR');
  assert.equal(classifyPlaybackError({ isRendererCrash: true }).category, 'RENDERER_CRASH');
  assert.equal(classifyPlaybackError({ networkOnline: false }).category, 'NETWORK_OFFLINE');
  assert.equal(
    classifyPlaybackError({ networkOnline: true, description: 'ERR_NAME_NOT_RESOLVED' }).category,
    'DNS_OR_HOST'
  );
  assert.equal(
    classifyPlaybackError({ networkOnline: true, errorCode: -8 }).category,
    'TIMEOUT'
  );
  assert.equal(
    classifyPlaybackError({ networkOnline: true, errorCode: 503 }).category,
    'HTTP_SERVER_ERROR'
  );
  assert.equal(
    classifyPlaybackError({ networkOnline: true, description: 'MEDIA_ERR_DECODE codec error' }).category,
    'CODEC_UNSUPPORTED'
  );
  assert.equal(
    classifyPlaybackError({ networkOnline: true, webViewMajor: 98 }).category,
    'WEBVIEW_OUTDATED'
  );
});

test('auto recovery uses bounded exponential backoff and refuses infinite or unsafe retries', () => {
  assert.equal(MAX_RECOVERY_RETRIES, 3);
  assert.equal(computeRecoveryBackoffMs(0), 1500);
  assert.equal(computeRecoveryBackoffMs(1), 3000);
  assert.equal(computeRecoveryBackoffMs(2), 6000);
  assert.equal(canAttemptAutoRecovery(0, 'NETWORK_OFFLINE'), true);
  assert.equal(canAttemptAutoRecovery(2, 'RENDERER_CRASH'), true);
  assert.equal(canAttemptAutoRecovery(3, 'NETWORK_OFFLINE'), false);
  assert.equal(canAttemptAutoRecovery(0, 'SSL_ERROR'), false);
  assert.equal(canAttemptAutoRecovery(0, 'CODEC_UNSUPPORTED'), false);
  assert.equal(canAttemptAutoRecovery(0, 'WEBVIEW_OUTDATED'), false);
});

test('appendYouTubeTimestampSafely preserves video URL and position only on valid watch URLs', () => {
  assert.equal(
    appendYouTubeTimestampSafely('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 83.9),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=83s'
  );
  assert.equal(
    appendYouTubeTimestampSafely('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=12s', 95),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=95s'
  );
  assert.equal(
    appendYouTubeTimestampSafely('https://www.youtube.com/watch?v=dQw4w9WgXcQ', 0.5),
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ'
  );
  assert.equal(
    appendYouTubeTimestampSafely('https://example.com/watch?v=1', 50),
    'https://example.com/watch?v=1'
  );
});

test('diagnostics helpers parse WebView major version and format codec summaries', () => {
  assert.equal(parseWebViewMajorVersion('131.0.6778.100'), 131);
  assert.equal(parseWebViewMajorVersion('unknown'), null);
  assert.equal(
    formatCodecSummary({ h264: true, vp9: true, av1: false, hevc: false, aac: true, opus: true }),
    'H.264 · VP9 · AAC · Opus'
  );
  const report = buildWebPreviewDiagnosticsReport({
    cookiesEnabled: true,
    youtubeCompatCookiesEnabled: true,
    lastPlaybackError: null,
  });
  assert.equal(report.source, 'web_preview');
  assert.equal(report.maxRecoveryAttempts, 3);
});

test('Android YouTubeCompatibilityManager, NexoraBrowserEngine, and Bridge enforce security and stability contracts', () => {
  const manager = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/browser/YouTubeCompatibilityManager.kt'
  )!;
  assert.ok(manager.content.includes('class YouTubeCompatibilityManager'));
  assert.ok(manager.content.includes('MediaCodecList(MediaCodecList.REGULAR_CODECS)'));
  assert.ok(manager.content.includes('WebViewCompat.getCurrentWebViewPackage'));
  assert.ok(manager.content.includes('ConnectivityManager'));
  assert.ok(manager.content.includes('openWebViewUpdatesInStore'));

  const engine = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt'
  )!;
  assert.ok(engine.content.includes('override fun onRenderProcessGone('));
  assert.ok(engine.content.includes('View.LAYER_TYPE_HARDWARE'));
  assert.ok(engine.content.includes('onShowCustomView'));
  assert.ok(engine.content.includes('onHideCustomView'));
  assert.ok(engine.content.includes('FLAG_KEEP_SCREEN_ON'));
  assert.ok(engine.content.includes('setAcceptThirdPartyCookies(webView, false)'));
  assert.ok(engine.content.includes('applyScopedCookiePolicy'));
  assert.ok(engine.content.includes('clearCacheOnly()'));
  assert.ok(engine.content.includes('scheduleAutoRecovery'));
  assert.ok(!engine.content.includes('addJavascriptInterface('));

  const bridge = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt'
  )!;
  for (const fn of [
    'browserGetDiagnosticsJson',
    'browserDiagnose',
    'browserRepair',
    'browserClearCacheOnly',
    'browserOpenWebViewUpdates',
    'browserSetYouTubeCompatCookies',
  ]) {
    assert.ok(bridge.content.includes(`fun ${fn}(`), `Missing bridge method ${fn}`);
  }
});
