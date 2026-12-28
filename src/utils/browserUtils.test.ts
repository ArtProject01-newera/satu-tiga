import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BROWSER_BOOKMARKS_URL,
  BROWSER_DOCS_URL,
  BROWSER_DOWNLOADS_URL,
  BROWSER_HISTORY_URL,
  BROWSER_NEWTAB_URL,
  BROWSER_SETTINGS_URL,
  DEFAULT_BROWSER_PREFS,
  DEFAULT_DESKTOP_USER_AGENT,
  DEFAULT_DESKTOP_VIEWPORT_WIDTH,
  DESKTOP_COMPAT_SITES,
  buildSearchUrl,
  clampBrowserZoomPercent,
  clampDesktopViewportWidth,
  extractDomainLabel,
  formatDownloadBytes,
  getFaviconUrl,
  isInternalBrowserUrl,
  isSecureHttpsUrl,
  normalizeExternalUrl,
  resolveAddressBarInput,
  rewriteUrlForDesktopMode,
} from './browserUtils';

test('legacy nexora://portal/home resolves to real New Tab page', () => {
  const res = resolveAddressBarInput('nexora://portal/home');
  assert.equal(res.kind, 'internal');
  assert.equal(res.url, BROWSER_NEWTAB_URL);
  assert.equal(res.internalPage, 'newtab');

  const empty = resolveAddressBarInput('   ');
  assert.equal(empty.url, BROWSER_NEWTAB_URL);
  assert.equal(empty.internalPage, 'newtab');
});

test('bare domains resolve to HTTPS web URLs', () => {
  assert.deepEqual(resolveAddressBarInput('google.com'), {
    url: 'https://google.com/',
    kind: 'web',
  });
  assert.deepEqual(resolveAddressBarInput('youtube.com'), {
    url: 'https://youtube.com/',
    kind: 'web',
  });
  assert.deepEqual(resolveAddressBarInput('wikipedia.org/wiki/Android'), {
    url: 'https://wikipedia.org/wiki/Android',
    kind: 'web',
  });
});

test('search terms resolve to selected search engine', () => {
  const google = resolveAddressBarInput('nexora android desktop', 'google');
  assert.equal(google.kind, 'web');
  assert.equal(google.url, 'https://www.google.com/search?q=nexora%20android%20desktop');

  const ddg = resolveAddressBarInput('berita teknologi', 'duckduckgo');
  assert.equal(ddg.url, buildSearchUrl('berita teknologi', 'duckduckgo'));
  assert.ok(ddg.url.startsWith('https://duckduckgo.com/?q='));

  const bing = resolveAddressBarInput('android webview', 'bing');
  assert.ok(bing.url.startsWith('https://www.bing.com/search?q='));
});

test('explicit http/https URLs are preserved and validated', () => {
  const httpsRes = resolveAddressBarInput('https://developer.mozilla.org/en-US/');
  assert.equal(httpsRes.kind, 'web');
  assert.equal(httpsRes.url, 'https://developer.mozilla.org/en-US/');
  assert.equal(isSecureHttpsUrl(httpsRes.url), true);

  const httpRes = resolveAddressBarInput('http://localhost:3000/test');
  assert.equal(httpRes.kind, 'web');
  assert.equal(httpRes.url, 'http://localhost:3000/test');
  assert.equal(isSecureHttpsUrl(httpRes.url), false);
});

test('dangerous schemes are strictly blocked', () => {
  for (const bad of [
    'javascript:alert(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    'vbscript:msgbox(1)',
    'content://media/external/file/1',
  ]) {
    const res = resolveAddressBarInput(bad);
    assert.equal(res.kind, 'blocked', `Expected ${bad} to be blocked`);
    assert.equal(res.url, BROWSER_NEWTAB_URL);
    assert.ok(res.error);
  }
  assert.equal(normalizeExternalUrl('javascript:void(0)'), null);
  assert.equal(normalizeExternalUrl('file:///sdcard/a.html'), null);
});

test('internal browser pages stay separated from external websites', () => {
  assert.equal(resolveAddressBarInput(BROWSER_BOOKMARKS_URL).internalPage, 'bookmarks');
  assert.equal(resolveAddressBarInput(BROWSER_HISTORY_URL).internalPage, 'history');
  assert.equal(resolveAddressBarInput(BROWSER_DOWNLOADS_URL).internalPage, 'downloads');
  assert.equal(resolveAddressBarInput(BROWSER_SETTINGS_URL).internalPage, 'settings');
  assert.equal(resolveAddressBarInput(BROWSER_DOCS_URL).internalPage, 'docs');
  assert.equal(isInternalBrowserUrl(BROWSER_DOCS_URL), true);
  assert.equal(isInternalBrowserUrl('https://www.google.com'), false);
});

test('domain labels, favicons, and download byte formatting work cleanly', () => {
  assert.equal(extractDomainLabel('https://www.youtube.com/watch?v=123'), 'youtube.com');
  assert.equal(extractDomainLabel(BROWSER_NEWTAB_URL), 'New Tab');
  assert.equal(
    getFaviconUrl('https://www.wikipedia.org'),
    'https://www.google.com/s2/favicons?domain=www.wikipedia.org&sz=32'
  );
  assert.equal(getFaviconUrl(BROWSER_NEWTAB_URL), null);
  assert.equal(formatDownloadBytes(0), '0 B');
  assert.equal(formatDownloadBytes(2048), '2.0 KB');
  assert.equal(formatDownloadBytes(1048576 * 5.5), '5.5 MB');
});

test('desktop mode defaults use Chrome Linux x86_64 UA and >=1280px viewport width', () => {
  assert.equal(DEFAULT_BROWSER_PREFS.desktopMode, true);
  assert.equal(DEFAULT_BROWSER_PREFS.forceDesktopUserAgent, true);
  assert.equal(DEFAULT_BROWSER_PREFS.desktopViewportWidth, 1280);
  assert.equal(DEFAULT_BROWSER_PREFS.defaultZoomPercent, 100);
  assert.equal(DEFAULT_DESKTOP_VIEWPORT_WIDTH, 1280);

  assert.ok(DEFAULT_DESKTOP_USER_AGENT.includes('X11; Linux x86_64'));
  assert.ok(DEFAULT_DESKTOP_USER_AGENT.includes('Chrome/131.0.0.0'));
  assert.ok(!/Android|Mobile|Windows NT/i.test(DEFAULT_DESKTOP_USER_AGENT));

  assert.equal(clampDesktopViewportWidth(360), 1280);
  assert.equal(clampDesktopViewportWidth(1440), 1440);
  assert.equal(clampDesktopViewportWidth(9999), 2560);
  assert.equal(clampBrowserZoomPercent(20), 50);
  assert.equal(clampBrowserZoomPercent(125), 125);
  assert.equal(clampBrowserZoomPercent(400), 200);
});

test('mobile subdomains rewrite cleanly to desktop hosts when Desktop Mode is ON', () => {
  assert.equal(
    rewriteUrlForDesktopMode('https://m.youtube.com/watch?v=abc&app=m', true),
    'https://www.youtube.com/watch?v=abc&persist_app=0'
  );
  assert.equal(
    rewriteUrlForDesktopMode('https://m.youtube.com/watch?v=abc', false),
    'https://m.youtube.com/watch?v=abc'
  );
  assert.equal(
    rewriteUrlForDesktopMode('https://m.facebook.com/nexora', true),
    'https://www.facebook.com/nexora'
  );
  assert.equal(
    rewriteUrlForDesktopMode('https://id.m.wikipedia.org/wiki/Android', true),
    'https://id.wikipedia.org/wiki/Android'
  );
  assert.equal(
    rewriteUrlForDesktopMode('https://github.com/ArtProject01-newera/satu-tiga', true),
    'https://github.com/ArtProject01-newera/satu-tiga'
  );
});

test('all 7 required desktop compatibility websites are listed and valid HTTPS URLs', () => {
  const labels = DESKTOP_COMPAT_SITES.map((s) => s.label);
  for (const expected of [
    'YouTube Desktop',
    'Google Search Desktop',
    'Gmail Desktop',
    'Facebook Desktop',
    'Discord Web',
    'GitHub Desktop',
    'Wikipedia Desktop',
  ]) {
    assert.ok(labels.includes(expected), `Missing compatibility site: ${expected}`);
  }
  for (const site of DESKTOP_COMPAT_SITES) {
    assert.ok(site.url.startsWith('https://'), `${site.label} must use HTTPS`);
  }
});

