import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applySessionWindowAction,
  clampSessionBounds,
  computeCascadeBounds,
  filterUniversalAndroidApps,
  isValidAndroidPackageName,
  launchUniversalAndroidApp,
  normalizeAndroidCategory,
  type AndroidFloatingSession,
  type UniversalAndroidApp,
} from './androidFloatingEngine';

const sampleApps: UniversalAndroidApp[] = [
  {
    packageName: 'com.whatsapp',
    label: 'WhatsApp',
    category: 'Social',
    isSystem: false,
    isEnabled: true,
    versionName: '2.25',
    supportsMultiWindow: true,
    supportsPip: true,
    iconDataUrl: null,
  },
  {
    packageName: 'org.telegram.messenger',
    label: 'Telegram',
    category: 'Social',
    isSystem: false,
    isEnabled: true,
    versionName: '11.4',
    supportsMultiWindow: true,
    supportsPip: true,
    iconDataUrl: null,
  },
  {
    packageName: 'com.google.android.youtube',
    label: 'YouTube',
    category: 'Video',
    isSystem: false,
    isEnabled: true,
    versionName: '19.50',
    supportsMultiWindow: true,
    supportsPip: true,
    iconDataUrl: null,
  },
  {
    packageName: 'com.android.settings',
    label: 'Android Settings',
    category: 'System',
    isSystem: true,
    isEnabled: true,
    versionName: '14',
    supportsMultiWindow: true,
    supportsPip: false,
    iconDataUrl: null,
  },
];

test('validates Android package names strictly', () => {
  assert.equal(isValidAndroidPackageName('com.whatsapp'), true);
  assert.equal(isValidAndroidPackageName('org.telegram.messenger'), true);
  assert.equal(isValidAndroidPackageName('com.google.android.youtube'), true);
  assert.equal(isValidAndroidPackageName(''), false);
  assert.equal(isValidAndroidPackageName('notapackage'), false);
  assert.equal(isValidAndroidPackageName('com.bad/../evil'), false);
  assert.equal(isValidAndroidPackageName('javascript:alert(1)'), false);
});

test('filters universal Android apps by search, category, and system flag', () => {
  assert.equal(filterUniversalAndroidApps(sampleApps, '', 'All', false).length, 3);
  assert.equal(filterUniversalAndroidApps(sampleApps, '', 'All', true).length, 4);
  assert.equal(filterUniversalAndroidApps(sampleApps, '', 'Social', false).length, 2);
  assert.equal(filterUniversalAndroidApps(sampleApps, 'youtube', 'All', false).length, 1);
  assert.equal(filterUniversalAndroidApps(sampleApps, 'telegram', 'Video', false).length, 0);
  assert.equal(normalizeAndroidCategory('game'), 'Games');
  assert.equal(normalizeAndroidCategory('communication'), 'Social');
  assert.equal(normalizeAndroidCategory('unknown'), 'Other');
});

test('window bounds stay clamped above taskbar across move, resize, maximize, minimize, restore, focus, close', () => {
  const start = computeCascadeBounds(0, 960, 540);
  const clamped = clampSessionBounds({ x: 9999, y: 9999, width: 2000, height: 2000 }, 960, 540);
  assert.equal(clamped.width, 960);
  assert.equal(clamped.height, 540 - 56);

  let sessions: AndroidFloatingSession[] = [
    {
      id: 's1',
      packageName: 'com.whatsapp',
      label: 'WhatsApp',
      iconDataUrl: null,
      mode: 'freeform',
      windowState: 'normal',
      bounds: start,
      restoreBounds: start,
      zIndex: 1,
      supportsMultiWindow: true,
      supportsPip: true,
      launchedAt: 1,
      lastUpdatedAt: 1,
      note: '',
    },
    {
      id: 's2',
      packageName: 'org.telegram.messenger',
      label: 'Telegram',
      iconDataUrl: null,
      mode: 'fullscreen_fallback',
      windowState: 'normal',
      bounds: computeCascadeBounds(1, 960, 540),
      restoreBounds: computeCascadeBounds(1, 960, 540),
      zIndex: 2,
      supportsMultiWindow: true,
      supportsPip: true,
      launchedAt: 2,
      lastUpdatedAt: 2,
      note: '',
    },
  ];

  // Focus brings WhatsApp above Telegram
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'focus', 960, 540);
  assert.ok(sessions[0].zIndex > sessions[1].zIndex);

  // Move & Resize
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'move', 960, 540, { x: 80, y: 60 });
  assert.equal(sessions[0].bounds.x, 80);
  assert.equal(sessions[0].bounds.y, 60);
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'resize', 960, 540, { width: 520, height: 340 });
  assert.equal(sessions[0].bounds.width, 520);
  assert.equal(sessions[0].bounds.height, 340);

  // Maximize & Restore preserve previous bounds
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'maximize', 960, 540);
  assert.equal(sessions[0].windowState, 'maximized');
  assert.equal(sessions[0].bounds.width, 960);
  assert.equal(sessions[0].bounds.height, 540 - 56);

  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'restore', 960, 540);
  assert.equal(sessions[0].windowState, 'normal');
  assert.equal(sessions[0].bounds.width, 520);
  assert.equal(sessions[0].bounds.height, 340);

  // Minimize keeps session tracked; focus restores it
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'minimize', 960, 540);
  assert.equal(sessions[0].windowState, 'minimized');
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'focus', 960, 540);
  assert.equal(sessions[0].windowState, 'normal');

  // Close removes session
  sessions = applySessionWindowAction(sessions, 'com.whatsapp', 'close', 960, 540);
  assert.equal(sessions.length, 1);
  assert.equal(sessions[0].packageName, 'org.telegram.messenger');
});

test('launchUniversalAndroidApp reports Web Preview honestly and handles native freeform/fallback modes', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;
  try {
    // Web Preview (no bridge)
    (globalThis as { window?: unknown }).window = undefined;
    const previewRes = launchUniversalAndroidApp(
      sampleApps[0],
      'floating',
      computeCascadeBounds(0, 960, 540)
    );
    assert.equal(previewRes.ok, false);
    assert.equal(previewRes.status, 'preview_only');

    // Native Android bridge returning fullscreen fallback vs freeform
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        launchAndroidAppWithOptions: (pkg: string) =>
          JSON.stringify({
            status: pkg === 'com.whatsapp' ? 'freeform' : 'fullscreen',
            mode: pkg === 'com.whatsapp' ? 'freeform' : 'fullscreen_fallback',
            message: 'ok',
            supportsMultiWindow: true,
            supportsFreeform: pkg === 'com.whatsapp',
          }),
      },
    };
    const freeformRes = launchUniversalAndroidApp(
      sampleApps[0],
      'floating',
      computeCascadeBounds(0, 960, 540)
    );
    assert.equal(freeformRes.ok, true);
    assert.equal(freeformRes.mode, 'freeform');

    const fallbackRes = launchUniversalAndroidApp(
      sampleApps[2],
      'floating',
      computeCascadeBounds(1, 960, 540)
    );
    assert.equal(fallbackRes.ok, true);
    assert.equal(fallbackRes.mode, 'fullscreen_fallback');

    // Native Android bridge returning multi_window fallback with metadata
    (globalThis as { window?: unknown }).window = {
      NexoraAndroidBridge: {
        launchAndroidAppWithOptions: () =>
          JSON.stringify({
            status: 'multi_window',
            mode: 'multi_window_fallback',
            message: 'Fallback multi-window',
            supportsMultiWindow: true,
            supportsFreeform: false,
            launcherActivity: 'com.whatsapp.Main',
            fallbackReason: 'freeform_feature_unavailable',
            windowControlCapability: 'system_managed_only',
          }),
      },
    };
    const multiWindowRes = launchUniversalAndroidApp(
      sampleApps[0],
      'floating',
      computeCascadeBounds(0, 960, 540)
    );
    assert.equal(multiWindowRes.ok, true);
    assert.equal(multiWindowRes.status, 'multi_window');
    assert.equal(multiWindowRes.mode, 'multi_window_fallback');
    assert.equal(multiWindowRes.fallbackReason, 'freeform_feature_unavailable');
    assert.equal(multiWindowRes.windowControlCapability, 'system_managed_only');
    assert.equal(multiWindowRes.session?.launcherActivity, 'com.whatsapp.Main');
    assert.equal(multiWindowRes.session?.mode, 'multi_window_fallback');
  } finally {
    (globalThis as { window?: unknown }).window = originalWindow;
  }
});
