import assert from 'node:assert/strict';
import test from 'node:test';
import { DESKTOP_APPS } from '../data/desktopApps';
import type { AppId } from '../data/types';
import {
  EXTERNAL_ANDROID_APP_IDS,
  detectNativeAndroidApp,
  executeApplicationLaunch,
  getAndroidWindowCapabilities,
  isExternalAndroidApp,
} from './applicationLaunchManager';

test('all internal apps open directly inside floating internal windows', () => {
  const internalApps = DESKTOP_APPS.filter((a) => !isExternalAndroidApp(a.id));
  for (const required of ['files', 'settings', 'calculator', 'gallery', 'notes', 'runtime']) {
    assert.ok(internalApps.some((a) => a.id === required), `${required} should be internal`);
  }

  for (const app of internalApps) {
    let openedId: AppId | null = null;
    const result = executeApplicationLaunch(app.id, {
      onOpenInternalWindow: (meta) => {
        openedId = meta.id;
      },
    });
    assert.equal(result.kind, 'launched_internal_floating', `${app.id} should open floating window`);
    assert.equal(result.windowMode, 'floating_internal');
    assert.equal(openedId, app.id);
  }
});

test('external android apps NEVER open fake windows or redirect to websites when not on Android native', () => {
  const externals: AppId[] = ['chrome', 'youtube', 'gmail', 'playstore', 'outlook'];
  for (const id of externals) {
    assert.ok(EXTERNAL_ANDROID_APP_IDS.has(id));
    let openedFakeWindow = false;
    let calledFailure = false;
    const result = executeApplicationLaunch(id, {
      onOpenInternalWindow: () => {
        openedFakeWindow = true;
      },
      onLaunchFailure: () => {
        calledFailure = true;
      },
    });
    assert.equal(openedFakeWindow, false, `${id} must never open a fake internal window`);
    assert.equal(calledFailure, true, `${id} must report honest error without redirecting to web`);
    assert.equal(result.kind, 'not_installed');
    assert.equal(result.windowMode, 'none');
    assert.match(result.message, /Application Not Installed/i);
  }
});

test('detectNativeAndroidApp stays honest in non-Android web preview', () => {
  const status = detectNativeAndroidApp('com.android.chrome');
  assert.equal(status.runtime, 'web_preview');
  assert.equal(status.installed, null);
  assert.equal(status.disabled, null);
  assert.equal(status.freeformSupported, false);
});

test('native Android bridge distinguishes freeform, fullscreen fallback, disabled, and missing apps without Play Store redirect', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    const calls: string[] = [];
    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      NexoraAndroidBridge: {
        isAppInstalled: (pkg: string) => pkg !== 'com.google.android.gm',
        isAppDisabled: (pkg: string) => pkg === 'com.microsoft.office.outlook',
        supportsFreeformWindow: () => true,
        launchAndroidAppMode: (pkg: string) => {
          calls.push(`mode:${pkg}`);
          return pkg === 'com.android.chrome' ? 'freeform' : 'fullscreen';
        },
      },
    };

    // Freeform supported
    const chromeRes = executeApplicationLaunch('chrome', {
      onOpenInternalWindow: () => assert.fail('must not open fake window'),
    });
    assert.equal(chromeRes.kind, 'launched_android_freeform');
    assert.equal(chromeRes.windowMode, 'android_freeform');

    // Fullscreen fallback when freeform unavailable for activity
    const ytRes = executeApplicationLaunch('youtube', {
      onOpenInternalWindow: () => assert.fail('must not open fake window'),
    });
    assert.equal(ytRes.kind, 'launched_android_fullscreen');
    assert.equal(ytRes.windowMode, 'android_fullscreen');

    // Missing app -> honest error, NO Play Store/web redirect
    const gmailRes = executeApplicationLaunch('gmail', {
      onOpenInternalWindow: () => assert.fail('must not open fake window'),
    });
    assert.equal(gmailRes.kind, 'not_installed');
    assert.match(gmailRes.message, /Application Not Installed/i);

    // Disabled app -> honest failure
    const outlookRes = executeApplicationLaunch('outlook', {
      onOpenInternalWindow: () => assert.fail('must not open fake window'),
    });
    assert.equal(outlookRes.kind, 'launch_failed');
    assert.match(outlookRes.message, /dinonaktifkan/i);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('getAndroidWindowCapabilities stays honest in web preview and parses native MIUI/HyperOS bridge report', () => {
  const prevWindow = (globalThis as { window?: unknown }).window;
  try {
    delete (globalThis as { window?: unknown }).window;
    const preview = getAndroidWindowCapabilities();
    assert.equal(preview.runtime, 'web_preview');
    assert.equal(preview.freeformSupported, false);
    assert.equal(preview.canDrawOverlays, false);
    assert.equal(preview.internalFloatingAvailable, true);

    (globalThis as unknown as { window: Record<string, unknown> }).window = {
      NexoraAndroidBridge: {
        getWindowCapabilitiesJson: () =>
          JSON.stringify({
            runtime: 'android_native',
            apiLevel: 34,
            arm64Host: true,
            manufacturer: 'Xiaomi',
            isMiuiOrHyperOs: true,
            romVersionLabel: 'HyperOS OS1.0',
            freeformSupported: true,
            freeformReliable: false,
            multiWindowSupported: true,
            inMultiWindowMode: false,
            canDrawOverlays: true,
            overlayRunning: true,
            internalFloatingAvailable: true,
          }),
      },
    };
    const miui = getAndroidWindowCapabilities();
    assert.equal(miui.runtime, 'android_native');
    assert.equal(miui.isMiuiOrHyperOs, true);
    assert.equal(miui.romVersionLabel, 'HyperOS OS1.0');
    assert.equal(miui.freeformSupported, true);
    assert.equal(miui.freeformReliable, false);
    assert.equal(miui.canDrawOverlays, true);
    assert.equal(miui.overlayRunning, true);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

