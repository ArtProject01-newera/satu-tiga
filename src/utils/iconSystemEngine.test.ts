import assert from 'node:assert/strict';
import test from 'node:test';
import { DESKTOP_APPS } from '../data/desktopApps';
import {
  ANDROID_KNOWN_PACKAGES,
  ICON_REGISTRY,
  clearIconDescriptorCache,
  getAllRegisteredAppIds,
  resolveIconDescriptor,
} from './iconSystemEngine';

test('every desktop app has a unique registered icon cache key', () => {
  const registeredIds = getAllRegisteredAppIds();
  assert.equal(registeredIds.length, DESKTOP_APPS.length);

  const cacheKeys = new Set<string>();
  for (const app of DESKTOP_APPS) {
    const desc = resolveIconDescriptor(app.id);
    assert.ok(desc, `missing icon descriptor for ${app.id}`);
    assert.ok(!cacheKeys.has(desc.cacheKey), `duplicate cache key ${desc.cacheKey}`);
    cacheKeys.add(desc.cacheKey);
  }
});

test('external android apps map to authentic PackageManager package IDs', () => {
  assert.equal(ICON_REGISTRY.chrome.androidPackage, ANDROID_KNOWN_PACKAGES.chrome);
  assert.equal(ICON_REGISTRY.gmail.androidPackage, ANDROID_KNOWN_PACKAGES.gmail);
  assert.equal(ICON_REGISTRY.youtube.androidPackage, ANDROID_KNOWN_PACKAGES.youtube);
  assert.equal(ICON_REGISTRY.playstore.androidPackage, ANDROID_KNOWN_PACKAGES.playstore);
  assert.equal(ICON_REGISTRY.outlook.androidPackage, ANDROID_KNOWN_PACKAGES.outlook);
  assert.equal(ANDROID_KNOWN_PACKAGES.spotify, 'com.spotify.music');
  assert.equal(ANDROID_KNOWN_PACKAGES.discord, 'com.discord');
  assert.equal(ANDROID_KNOWN_PACKAGES.firefox, 'org.mozilla.firefox');
  assert.equal(ANDROID_KNOWN_PACKAGES.edge, 'com.microsoft.emmx');
});

test('icon descriptor cache returns stable instance until cleared', () => {
  clearIconDescriptorCache();
  const first = resolveIconDescriptor('chrome', 'v100');
  const second = resolveIconDescriptor('chrome', 'v100');
  assert.strictEqual(first, second);
  clearIconDescriptorCache();
  const third = resolveIconDescriptor('chrome', 'v100');
  assert.notStrictEqual(first, third);
  assert.deepEqual(third, first);
});
