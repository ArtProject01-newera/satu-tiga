import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAF_ANDROID_COMPATIBILITY_INFO,
  buildSafErrorGuidance,
  clearAppPrivateCacheViaBridge,
  copySafDocumentViaBridge,
  createDeviceFolderViaBridge,
  createSafFolderViaBridge,
  deleteDeviceEntryViaBridge,
  deleteSafDocumentViaBridge,
  deriveOverallSafStatus,
  filterAccessibleStorageLocations,
  getAllFilesAccessStatusViaBridge,
  getAllGrantedSafFolders,
  getDeviceStorageUsageViaBridge,
  getStorageLocationsReport,
  getStorageUsageViaBridge,
  inferUniqueName,
  isLikelyDownloadsFolder,
  listAppPrivateStorageViaBridge,
  listDeviceFilesViaBridge,
  moveSafDocumentViaBridge,
  openAllFilesAccessSettingsViaBridge,
  queryDownloadsViaBridge,
  queryMediaStoreViaBridge,
  readDeviceTextViaBridge,
  readSafDocumentTextViaBridge,
  renameDeviceEntryViaBridge,
  renameSafDocumentViaBridge,
  sanitizeSafEntryName,
  shouldShowSafFirstLaunchScreen,
  type SafGrantedFolderRecord,
  type SafOnboardingState,
  type StorageLocationItem,
} from './safStorageManager.ts';

function withMockWindow(bridge: Record<string, unknown>, fn: () => void) {
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = { NexoraAndroidBridge: bridge };
  try {
    fn();
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

test('isLikelyDownloadsFolder detects Android Download providers and folder names', () => {
  assert.equal(isLikelyDownloadsFolder('Download'), true);
  assert.equal(isLikelyDownloadsFolder('Downloads'), true);
  assert.equal(
    isLikelyDownloadsFolder(
      'Folder',
      'content://com.android.externalstorage.documents/tree/primary%3ADownload'
    ),
    true
  );
  assert.equal(
    isLikelyDownloadsFolder(
      'MyDir',
      'content://com.android.providers.downloads.documents/tree/downloads'
    ),
    true
  );
  assert.equal(isLikelyDownloadsFolder('Documents', 'content://primary%3ADocuments'), false);
});

test('sanitizeSafEntryName blocks traversal, slashes, and control characters', () => {
  assert.equal(sanitizeSafEntryName('Folder Baru'), 'Folder Baru');
  assert.equal(sanitizeSafEntryName('  report-2026.txt  '), 'report-2026.txt');
  assert.equal(sanitizeSafEntryName(''), null);
  assert.equal(sanitizeSafEntryName('..'), null);
  assert.equal(sanitizeSafEntryName('.'), null);
  assert.equal(sanitizeSafEntryName('a/b'), null);
  assert.equal(sanitizeSafEntryName('a\\b'), null);
  assert.equal(sanitizeSafEntryName('bad\u0000name'), null);
});

test('inferUniqueName prevents overwrite collisions cleanly', () => {
  const existing = new Set(['notes.txt', 'notes (1).txt', 'photos']);
  assert.equal(inferUniqueName(existing, 'notes.txt'), 'notes (2).txt');
  assert.equal(inferUniqueName(existing, 'Photos'), 'Photos (1)');
  assert.equal(inferUniqueName(existing, 'fresh.md'), 'fresh.md');
});

test('first launch screen & overall status reflect persisted, revoked, and skipped states', () => {
  const emptyOnboarding: SafOnboardingState = {
    completed: false,
    skipped: false,
    lastCheckedAtMs: 0,
    primaryFolderUri: null,
    downloadsFolderUri: null,
  };
  assert.equal(shouldShowSafFirstLaunchScreen([], emptyOnboarding, false), true);
  assert.equal(deriveOverallSafStatus([], emptyOnboarding), 'not_granted');

  const skippedOnboarding = { ...emptyOnboarding, skipped: true };
  assert.equal(shouldShowSafFirstLaunchScreen([], skippedOnboarding, false), false);
  assert.equal(deriveOverallSafStatus([], skippedOnboarding), 'skipped');

  const validRecord: SafGrantedFolderRecord = {
    uri: 'content://com.android.externalstorage.documents/tree/primary%3ADownload',
    name: 'Download',
    isDirectory: true,
    isDownloads: true,
    canRead: true,
    canWrite: true,
    persisted: true,
    accessible: true,
    sizeBytes: 0,
    grantedAtMs: Date.now(),
    source: 'android_saf',
  };
  assert.equal(shouldShowSafFirstLaunchScreen([validRecord], emptyOnboarding, false), false);
  assert.equal(deriveOverallSafStatus([validRecord], emptyOnboarding), 'granted');

  const readOnlyRecord: SafGrantedFolderRecord = { ...validRecord, canWrite: false };
  assert.equal(deriveOverallSafStatus([readOnlyRecord], emptyOnboarding), 'readonly');

  const revokedRecord: SafGrantedFolderRecord = {
    ...validRecord,
    accessible: false,
    canRead: false,
    canWrite: false,
  };
  const completedOnboarding = { ...emptyOnboarding, completed: true, downloadsFolderUri: revokedRecord.uri };
  assert.equal(shouldShowSafFirstLaunchScreen([revokedRecord], completedOnboarding, false), true);
  assert.equal(deriveOverallSafStatus([revokedRecord], completedOnboarding), 'revoked');
});

test('SAF bridge CRUD, copy, move, readText, and Downloads listing work across ARMv7/ARM64', () => {
  const treeUri = 'content://com.android.externalstorage.documents/tree/primary%3ADownload';
  const docUri = `${treeUri}/document/primary%3ADownload%2Fhello.txt`;

  withMockWindow(
    {
      listPersistedSafUrisJson: () =>
        JSON.stringify([
          {
            uri: treeUri,
            name: 'Download',
            isDirectory: true,
            accessible: true,
            canRead: true,
            canWrite: true,
            persisted: true,
            isDownloads: true,
          },
        ]),
      safCreateFolderJson: (parent: string, name: string) =>
        JSON.stringify({ ok: true, uri: `${parent}/${name}`, name, message: 'OK' }),
      safRenameDocumentJson: (uri: string, name: string) =>
        JSON.stringify({ ok: true, uri, name, message: 'Renamed' }),
      safDeleteDocumentJson: () => JSON.stringify({ ok: true, message: 'Deleted' }),
      safCopyDocumentJson: (_src: string, dest: string, name: string) =>
        JSON.stringify({ ok: true, uri: `${dest}/${name}`, name, message: 'Copied' }),
      safMoveDocumentJson: (_src: string, _srcParent: string, dest: string) =>
        JSON.stringify({ ok: true, uri: `${dest}/moved.txt`, name: 'moved.txt', message: 'Moved' }),
      safReadDocumentTextJson: () => JSON.stringify({ ok: true, content: 'Hello SAF!' }),
    },
    () => {
      const persisted = getAllGrantedSafFolders();
      assert.equal(persisted.length, 1);
      assert.equal(persisted[0].isDownloads, true);
      assert.equal(persisted[0].canWrite, true);

      const folderRes = createSafFolderViaBridge(treeUri, 'Projects');
      assert.equal(folderRes.ok, true);
      assert.equal(folderRes.data?.name, 'Projects');

      const badFolderRes = createSafFolderViaBridge(treeUri, '../evil');
      assert.equal(badFolderRes.ok, false);
      assert.equal(badFolderRes.errorCode, 'INVALID_NAME');

      assert.equal(renameSafDocumentViaBridge(docUri, 'renamed.txt').ok, true);
      assert.equal(copySafDocumentViaBridge(docUri, treeUri, 'copy.txt').ok, true);
      assert.equal(moveSafDocumentViaBridge(docUri, treeUri, treeUri).ok, true);
      assert.equal(readSafDocumentTextViaBridge(docUri).data, 'Hello SAF!');
      assert.equal(deleteSafDocumentViaBridge(docUri).ok, true);
    }
  );
});

test('compatibility policy supports ARMv7 & ARM64 without MANAGE_EXTERNAL_STORAGE', () => {
  assert.deepEqual([...SAF_ANDROID_COMPATIBILITY_INFO.supportedAbis], ['armeabi-v7a', 'arm64-v8a']);
  assert.equal(SAF_ANDROID_COMPATIBILITY_INFO.usesManageExternalStorage, false);
  const guidance = buildSafErrorGuidance('PERMISSION_DENIED');
  assert.ok(guidance.title.includes('Izin'));
  assert.ok(guidance.actionLabel.length > 0);
});

test('all 8 specific storage error codes produce actionable non-generic guidance', () => {
  const codes = [
    'PERMISSION_DENIED',
    'URI_EXPIRED',
    'FOLDER_UNAVAILABLE',
    'UNSUPPORTED_OPERATION',
    'FILE_NOT_FOUND',
    'READ_FAILED',
    'WRITE_FAILED',
    'STORAGE_FULL',
  ] as const;

  const titles = new Set<string>();
  for (const code of codes) {
    const info = buildSafErrorGuidance(code);
    assert.ok(info.title.length > 4, `${code} must have a specific title`);
    assert.ok(info.description.length > 10, `${code} must have a specific description`);
    assert.ok(info.actionLabel.length > 2, `${code} must have an action label`);
    titles.add(info.title);
  }
  assert.equal(titles.size, codes.length, 'Every error code must have a distinct user-facing title');
});

test('3-layer Storage Locations, MediaStore, Downloads, App Private Storage, and Usage work via bridge', () => {
  const blockedMixed = [
    {
      id: 'downloads',
      label: 'Downloads',
      backend: 'mediastore',
      accessible: true,
      requiresPermission: false,
      statusNote: 'OK',
    },
    {
      id: 'android_data' as unknown as StorageLocationItem['id'],
      label: 'Android/data',
      backend: 'saf',
      accessible: false,
      requiresPermission: true,
      statusNote: 'Blocked',
    },
    {
      id: 'android_media',
      label: 'Android/media',
      backend: 'saf',
      accessible: true,
      requiresPermission: false,
      statusNote: 'SAF',
    },
  ] as StorageLocationItem[];

  const filtered = filterAccessibleStorageLocations(blockedMixed);
  assert.equal(
    filtered.some((loc) => String(loc.id).includes('android_data')),
    false,
    'Blocked Android/data must never be exposed as an accessible location'
  );
  assert.equal(filtered.length, 2);

  withMockWindow(
    {
      storageGetLocationsJson: () =>
        JSON.stringify({
          ok: true,
          sdkInt: 34,
          checkedAtMs: 1700000000000,
          locations: blockedMixed,
          restrictedPaths: [{ path: 'Android/data', reason: 'Scoped Storage' }],
          usage: {
            totalBytes: 1000,
            availableBytes: 400,
            usedBytes: 600,
            appFilesBytes: 50,
            appCacheBytes: 20,
            appConfigBytes: 5,
            appTempBytes: 5,
            checkedAtMs: 1700000000000,
          },
        }),
      storageQueryMediaStoreJson: (cat: string) =>
        JSON.stringify({
          ok: true,
          entries: [
            {
              uri: `content://media/external/${cat}/1`,
              name: `${cat}.jpg`,
              isDirectory: false,
              sizeBytes: 1024,
              mimeType: 'image/jpeg',
              lastModifiedMs: 1700000000000,
              source: 'mediastore',
              canRead: true,
              canWrite: false,
            },
          ],
        }),
      storageQueryDownloadsJson: () =>
        JSON.stringify({
          ok: true,
          entries: [
            {
              uri: 'content://media/external/downloads/9',
              name: 'archive.zip',
              isDirectory: false,
              sizeBytes: 2048,
              mimeType: 'application/zip',
              lastModifiedMs: 1700000000000,
              source: 'mediastore',
              canRead: true,
              canWrite: false,
            },
          ],
        }),
      storageListAppPrivateJson: () =>
        JSON.stringify({
          ok: true,
          entries: [
            {
              uri: 'nexora-private://files/config.json',
              relativePath: 'config.json',
              name: 'config.json',
              isDirectory: false,
              sizeBytes: 128,
              mimeType: 'application/json',
              lastModifiedMs: 1700000000000,
              source: 'app_private',
              canRead: true,
              canWrite: true,
            },
          ],
        }),
      storageClearAppCacheJson: () => JSON.stringify({ ok: true, freedBytes: 4096, message: 'OK' }),
      storageGetUsageJson: () =>
        JSON.stringify({ totalBytes: 1000, availableBytes: 400, usedBytes: 600 }),
    },
    () => {
      const report = getStorageLocationsReport([]);
      assert.equal(report.source, 'android_native');
      assert.equal(report.usesManageExternalStorage, false);
      assert.equal(report.sdkInt, 34);
      assert.equal(report.locations.some((l) => String(l.id).includes('android_data')), false);

      const media = queryMediaStoreViaBridge('pictures');
      assert.equal(media.ok, true);
      assert.equal(media.data?.[0].name, 'pictures.jpg');

      const downloads = queryDownloadsViaBridge();
      assert.equal(downloads.ok, true);
      assert.equal(downloads.data?.[0].name, 'archive.zip');

      const privateList = listAppPrivateStorageViaBridge('files');
      assert.equal(privateList.ok, true);
      assert.equal(privateList.data?.[0].source, 'app_private');

      const cleared = clearAppPrivateCacheViaBridge();
      assert.equal(cleared.ok, true);
      assert.equal(cleared.data?.freedBytes, 4096);

      const usage = getStorageUsageViaBridge();
      assert.equal(usage?.usedBytes, 600);
    }
  );
});

test('All Files Access (MANAGE_EXTERNAL_STORAGE) bridge helpers work end-to-end', () => {
  let settingsOpened = false;
  withMockWindow(
    {
      storageGetAllFilesStatusJson: () =>
        JSON.stringify({
          supported: true,
          granted: true,
          apiLevel: 34,
          rootPath: '/storage/emulated/0',
          canOpenSettings: true,
          message: 'Akses semua file aktif.',
        }),
      storageOpenAllFilesSettings: () => {
        settingsOpened = true;
        return true;
      },
      storageListDeviceFilesJson: (rel: string) =>
        JSON.stringify({
          ok: true,
          path: rel,
          parentPath: '',
          rootPath: '/storage/emulated/0',
          totalCount: 1,
          entries: [
            {
              id: 'device:Download/game.iso',
              name: 'game.iso',
              relativePath: 'Download/game.iso',
              path: '/storage/emulated/0/Download/game.iso',
              isDirectory: false,
              sizeBytes: 1048576,
              lastModified: 1700000000000,
              extension: 'iso',
              mimeType: 'application/octet-stream',
              source: 'all_files',
              isReadable: true,
              isWritable: true,
            },
          ],
        }),
      storageReadDeviceTextJson: () =>
        JSON.stringify({ ok: true, name: 'note.txt', content: 'halo hp', sizeBytes: 7, truncated: false }),
      storageCreateDeviceFolderJson: (_p: string, name: string) =>
        JSON.stringify({ ok: true, relativePath: `Download/${name}`, name }),
      storageRenameDeviceEntryJson: (_r: string, newName: string) =>
        JSON.stringify({ ok: true, relativePath: `Download/${newName}`, name: newName }),
      storageDeleteDeviceEntryJson: () => JSON.stringify({ ok: true }),
      storageGetDeviceUsageJson: () =>
        JSON.stringify({ totalBytes: 128000, availableBytes: 64000, usedBytes: 64000 }),
    },
    () => {
      const status = getAllFilesAccessStatusViaBridge();
      assert.equal(status.granted, true);
      assert.equal(status.rootPath, '/storage/emulated/0');
      assert.equal(openAllFilesAccessSettingsViaBridge(), true);
      assert.equal(settingsOpened, true);

      const list = listDeviceFilesViaBridge('Download');
      assert.equal(list.ok, true);
      assert.equal(list.entries[0].name, 'game.iso');
      assert.equal(list.entries[0].source, 'all_files');

      const txt = readDeviceTextViaBridge('note.txt');
      assert.equal(txt.ok, true);
      assert.equal(txt.data?.content, 'halo hp');

      const mkdir = createDeviceFolderViaBridge('Download', 'Games');
      assert.equal(mkdir.ok, true);
      assert.equal(mkdir.data?.relativePath, 'Download/Games');

      const ren = renameDeviceEntryViaBridge('Download/Games', 'PSP');
      assert.equal(ren.ok, true);
      assert.equal(ren.data?.name, 'PSP');

      assert.equal(deleteDeviceEntryViaBridge('Download/PSP').ok, true);

      const usage = getDeviceStorageUsageViaBridge();
      assert.equal(usage?.totalBytes, 128000);
      assert.equal(usage?.usedBytes, 64000);
    }
  );
});


