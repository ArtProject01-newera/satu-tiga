import assert from 'node:assert/strict';
import test from 'node:test';
import {
  SAF_ANDROID_COMPATIBILITY_INFO,
  buildSafErrorGuidance,
  copySafDocumentViaBridge,
  createSafFolderViaBridge,
  deleteSafDocumentViaBridge,
  deriveOverallSafStatus,
  getAllGrantedSafFolders,
  inferUniqueName,
  isLikelyDownloadsFolder,
  moveSafDocumentViaBridge,
  readSafDocumentTextViaBridge,
  renameSafDocumentViaBridge,
  sanitizeSafEntryName,
  shouldShowSafFirstLaunchScreen,
  type SafGrantedFolderRecord,
  type SafOnboardingState,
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
