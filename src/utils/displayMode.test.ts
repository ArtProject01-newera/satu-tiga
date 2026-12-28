import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SYSTEM_BARS_DISPLAY_MODE,
  DISPLAY_MODE_OPTIONS,
  getDisplayModeNativeCode,
  normalizeSystemBarsDisplayMode,
  resolveEffectiveInsetsPx,
  shouldHideSystemNavigationBar,
  shouldHideSystemStatusBar,
} from './displayMode';
import { findSourceFileByPath } from '../data/androidProject';

test('displayMode defaults to auto-hide-nav and normalizes web/native values cleanly', () => {
  assert.equal(DEFAULT_SYSTEM_BARS_DISPLAY_MODE, 'auto-hide-nav');
  assert.equal(DISPLAY_MODE_OPTIONS.length, 3);
  assert.equal(normalizeSystemBarsDisplayMode('auto_hide_nav'), 'auto-hide-nav');
  assert.equal(normalizeSystemBarsDisplayMode('AUTO_HIDE_NAV'), 'auto-hide-nav');
  assert.equal(normalizeSystemBarsDisplayMode('fullscreen'), 'fullscreen');
  assert.equal(normalizeSystemBarsDisplayMode('FULLSCREEN'), 'fullscreen');
  assert.equal(normalizeSystemBarsDisplayMode('show_bars'), 'show-bars');
  assert.equal(normalizeSystemBarsDisplayMode('show-bars'), 'show-bars');
  assert.equal(normalizeSystemBarsDisplayMode('unknown'), 'auto-hide-nav');

  assert.equal(getDisplayModeNativeCode('auto-hide-nav'), 'auto_hide_nav');
  assert.equal(getDisplayModeNativeCode('fullscreen'), 'fullscreen');
  assert.equal(getDisplayModeNativeCode('show-bars'), 'show_bars');
});

test('shouldHide helpers and resolveEffectiveInsetsPx remove empty nav bar padding while preserving cutouts', () => {
  assert.equal(shouldHideSystemNavigationBar('auto-hide-nav'), true);
  assert.equal(shouldHideSystemNavigationBar('fullscreen'), true);
  assert.equal(shouldHideSystemNavigationBar('show-bars'), false);
  assert.equal(shouldHideSystemStatusBar('show-bars'), false);

  const hidden = resolveEffectiveInsetsPx({
    mode: 'auto-hide-nav',
    systemBarTopPx: 48,
    systemBarRightPx: 88,
    systemBarBottomPx: 126,
    systemBarLeftPx: 0,
    cutoutTopPx: 0,
    cutoutLeftPx: 32,
  });
  assert.deepEqual(hidden, { topPx: 0, rightPx: 0, bottomPx: 0, leftPx: 32 });

  const shown = resolveEffectiveInsetsPx({
    mode: 'show-bars',
    systemBarTopPx: 48,
    systemBarRightPx: 88,
    systemBarBottomPx: 126,
    systemBarLeftPx: 0,
    cutoutLeftPx: 32,
  });
  assert.deepEqual(shown, { topPx: 48, rightPx: 88, bottomPx: 126, leftPx: 32 });
});

test('Android MainActivity, Bridge, and PspEmulatorActivity implement Immersive Sticky Mode for API 29 and API 30+', () => {
  const mainActivity = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/MainActivity.kt'
  )!;
  assert.ok(mainActivity.content.includes('WindowInsets.Type.navigationBars()'));
  assert.ok(mainActivity.content.includes('WindowInsets.Type.statusBars()'));
  assert.ok(mainActivity.content.includes('BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE'));
  assert.ok(mainActivity.content.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY'));
  assert.ok(mainActivity.content.includes('SYSTEM_UI_FLAG_HIDE_NAVIGATION'));
  assert.ok(mainActivity.content.includes('KEY_SYSTEM_BARS_MODE = "system_bars_mode"'));
  assert.ok(mainActivity.content.includes('DEFAULT_SYSTEM_BARS_MODE = MODE_AUTO_HIDE_NAV'));
  assert.ok(mainActivity.content.includes('getSavedSystemBarsMode = { loadSavedSystemBarsMode() }'));
  assert.ok(mainActivity.content.includes('onSaveSystemBarsMode = { mode -> saveSystemBarsMode(mode) }'));
  assert.ok(mainActivity.content.includes('ViewCompat.requestApplyInsets(it)'));
  // Back button handling stays intact
  assert.ok(mainActivity.content.includes('onBackPressedDispatcher.addCallback'));

  const bridge = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt'
  )!;
  assert.ok(bridge.content.includes('fun getSystemBarsMode(): String'));
  assert.ok(bridge.content.includes('fun setSystemBarsMode(mode: String): Boolean'));

  const psp = findSourceFileByPath(
    'app/src/main/java/com/nexora/desktop/psp/PspEmulatorActivity.kt'
  )!;
  assert.ok(psp.content.includes('applyImmersiveSystemBars()'));
  assert.ok(psp.content.includes('SYSTEM_UI_FLAG_IMMERSIVE_STICKY'));
  assert.ok(psp.content.includes('WindowInsets.Type.navigationBars()'));
  assert.ok(psp.content.includes('onWindowFocusChanged'));
});
