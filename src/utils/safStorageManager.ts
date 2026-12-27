/**
 * NEXORA SAF Storage Manager
 *
 * Manages Android Storage Access Framework (SAF) permissions, persisted URIs,
 * Downloads folder shortcut, onboarding state, and ContentResolver/DocumentFile
 * operations across native Android APK (ARMv7 & ARM64) and Web Preview.
 *
 * Never uses direct /storage/emulated/0 filesystem paths for protected folders
 * and never requests MANAGE_EXTERNAL_STORAGE.
 */

import type { NexoraAndroidBridge } from './applicationLaunchManager';
import { getFileExtension } from './apkInspector';

export type SafPermissionStatus = 'granted' | 'readonly' | 'revoked' | 'not_granted' | 'skipped';

export interface SafGrantedFolderRecord {
  uri: string;
  name: string;
  isDirectory: boolean;
  isDownloads: boolean;
  canRead: boolean;
  canWrite: boolean;
  persisted: boolean;
  accessible: boolean;
  sizeBytes: number;
  grantedAtMs: number;
  source: 'android_saf' | 'web_fs_access' | 'web_file_input';
  errorReason?: string;
}

export interface SafOnboardingState {
  completed: boolean;
  skipped: boolean;
  lastCheckedAtMs: number;
  primaryFolderUri: string | null;
  downloadsFolderUri: string | null;
}

export type SafErrorCode =
  | 'PERMISSION_DENIED'
  | 'URI_EXPIRED'
  | 'FOLDER_UNAVAILABLE'
  | 'UNSUPPORTED_OPERATION'
  | 'FILE_NOT_FOUND'
  | 'READ_FAILED'
  | 'WRITE_FAILED'
  | 'STORAGE_FULL'
  | 'NOT_FOUND'
  | 'ALREADY_EXISTS'
  | 'UNSUPPORTED'
  | 'INSUFFICIENT_STORAGE'
  | 'INVALID_NAME'
  | 'IO_ERROR';

export interface SafOperationResult<T = void> {
  ok: boolean;
  errorCode?: SafErrorCode;
  message: string;
  reason?: string;
  data?: T;
}

export interface SafClipboardItem {
  mode: 'copy' | 'move';
  path: string;
  uri?: string;
  name: string;
  isDirectory: boolean;
  parentPath: string;
  parentUri?: string;
}

export interface SafBridgeFullCapabilities {
  hasNativeBridge: boolean;
  canPickDocument: boolean;
  canPickFolder: boolean;
  canPickDownloads: boolean;
  canCreateDocument: boolean;
  canListPersisted: boolean;
  canCreateFolder: boolean;
  canRename: boolean;
  canDelete: boolean;
  canCopyMove: boolean;
  canOpenExternal: boolean;
  canRevoke: boolean;
  canManageOnboarding: boolean;
  hasWebDirectoryPicker: boolean;
}

export const SAF_ONBOARDING_STORAGE_KEY = 'nexora.saf.onboarding.v1';
export const SAF_WEB_FOLDERS_STORAGE_KEY = 'nexora.saf.webFolders.v1';
export const STORAGE_RECENT_FILES_KEY = 'nexora.storage.recent.v1';
export const STORAGE_FAVORITES_KEY = 'nexora.storage.favorites.v1';

const DEFAULT_ONBOARDING: SafOnboardingState = {
  completed: false,
  skipped: false,
  lastCheckedAtMs: 0,
  primaryFolderUri: null,
  downloadsFolderUri: null,
};

function getBridge(): NexoraAndroidBridge | undefined {
  return typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
}

export function getSafFullCapabilities(): SafBridgeFullCapabilities {
  const bridge = getBridge();
  const hasWebDirectoryPicker =
    typeof window !== 'undefined' &&
    'showDirectoryPicker' in window &&
    (() => {
      try {
        return window.self === window.top;
      } catch {
        return false;
      }
    })();

  return {
    hasNativeBridge: Boolean(bridge),
    canPickDocument: typeof bridge?.pickWindowsPackageDocument === 'function',
    canPickFolder: typeof bridge?.pickSafFolderTree === 'function',
    canPickDownloads:
      typeof bridge?.pickDownloadsFolderTree === 'function' ||
      typeof bridge?.pickSafFolderTree === 'function',
    canCreateDocument: typeof bridge?.createSafDocument === 'function',
    canListPersisted: typeof bridge?.listPersistedSafUrisJson === 'function',
    canCreateFolder: typeof bridge?.safCreateFolderJson === 'function',
    canRename: typeof bridge?.safRenameDocumentJson === 'function',
    canDelete: typeof bridge?.safDeleteDocumentJson === 'function',
    canCopyMove:
      typeof bridge?.safCopyDocumentJson === 'function' &&
      typeof bridge?.safMoveDocumentJson === 'function',
    canOpenExternal: typeof bridge?.safOpenDocumentExternal === 'function',
    canRevoke: typeof bridge?.releasePersistedSafUri === 'function',
    canManageOnboarding: typeof bridge?.getSafOnboardingStateJson === 'function',
    hasWebDirectoryPicker,
  };
}

export function isLikelyDownloadsFolder(name: string, uri?: string): boolean {
  const n = name.trim().toLowerCase();
  const u = (uri || '').toLowerCase();
  if (n === 'download' || n === 'downloads' || n === 'unduhan') return true;
  if (
    u.includes('com.android.providers.downloads') ||
    u.includes('%3adownload') ||
    u.includes(':download') ||
    u.endsWith('/download') ||
    u.endsWith('/downloads')
  ) {
    return true;
  }
  return false;
}

export function sanitizeSafEntryName(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed === '.' || trimmed === '..') return null;
  if (/[\\/\u0000-\u001f]/.test(trimmed)) return null;
  if (trimmed.length > 200) return null;
  return trimmed;
}

export function loadSafOnboardingState(): SafOnboardingState {
  const bridge = getBridge();
  if (typeof bridge?.getSafOnboardingStateJson === 'function') {
    try {
      const parsed = JSON.parse(bridge.getSafOnboardingStateJson()) as Partial<SafOnboardingState>;
      return {
        completed: Boolean(parsed.completed),
        skipped: Boolean(parsed.skipped),
        lastCheckedAtMs:
          typeof parsed.lastCheckedAtMs === 'number' ? parsed.lastCheckedAtMs : Date.now(),
        primaryFolderUri:
          typeof parsed.primaryFolderUri === 'string' && parsed.primaryFolderUri
            ? parsed.primaryFolderUri
            : null,
        downloadsFolderUri:
          typeof parsed.downloadsFolderUri === 'string' && parsed.downloadsFolderUri
            ? parsed.downloadsFolderUri
            : null,
      };
    } catch {
      // fall through to localStorage
    }
  }

  if (typeof localStorage === 'undefined') return { ...DEFAULT_ONBOARDING };
  try {
    const raw = localStorage.getItem(SAF_ONBOARDING_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_ONBOARDING };
    const parsed = JSON.parse(raw) as Partial<SafOnboardingState>;
    return {
      completed: Boolean(parsed.completed),
      skipped: Boolean(parsed.skipped),
      lastCheckedAtMs: typeof parsed.lastCheckedAtMs === 'number' ? parsed.lastCheckedAtMs : 0,
      primaryFolderUri:
        typeof parsed.primaryFolderUri === 'string' && parsed.primaryFolderUri
          ? parsed.primaryFolderUri
          : null,
      downloadsFolderUri:
        typeof parsed.downloadsFolderUri === 'string' && parsed.downloadsFolderUri
          ? parsed.downloadsFolderUri
          : null,
    };
  } catch {
    return { ...DEFAULT_ONBOARDING };
  }
}

export function saveSafOnboardingState(next: Partial<SafOnboardingState>): SafOnboardingState {
  const current = loadSafOnboardingState();
  const merged: SafOnboardingState = {
    ...current,
    ...next,
    lastCheckedAtMs: Date.now(),
  };

  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(SAF_ONBOARDING_STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // ignore storage quota errors
    }
  }

  const bridge = getBridge();
  if (typeof bridge?.saveSafOnboardingStateJson === 'function') {
    try {
      bridge.saveSafOnboardingStateJson(JSON.stringify(merged));
    } catch {
      // ignore bridge errors
    }
  }
  return merged;
}

export function loadWebPersistedFolderRecords(): SafGrantedFolderRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(SAF_WEB_FOLDERS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is SafGrantedFolderRecord =>
        Boolean(item && typeof item.uri === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function saveWebPersistedFolderRecord(record: SafGrantedFolderRecord): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const existing = loadWebPersistedFolderRecords().filter((r) => r.uri !== record.uri);
    const updated = [record, ...existing].slice(0, 12);
    localStorage.setItem(SAF_WEB_FOLDERS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore storage quota errors
  }
}

export function removeWebPersistedFolderRecord(uri: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const updated = loadWebPersistedFolderRecords().filter((r) => r.uri !== uri);
    localStorage.setItem(SAF_WEB_FOLDERS_STORAGE_KEY, JSON.stringify(updated));
  } catch {
    // ignore
  }
}

export function clearWebPersistedFolderRecords(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(SAF_WEB_FOLDERS_STORAGE_KEY);
  } catch {
    // ignore
  }
}

/**
 * Loads all granted SAF folders from the native Android bridge (ContentResolver
 * persistedUriPermissions + SharedPreferences) or Web Preview saved records.
 */
export function getAllGrantedSafFolders(): SafGrantedFolderRecord[] {
  const bridge = getBridge();
  if (typeof bridge?.listPersistedSafUrisJson === 'function') {
    try {
      const raw = JSON.parse(bridge.listPersistedSafUrisJson());
      if (Array.isArray(raw)) {
        return raw
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item && typeof item.uri === 'string' && typeof item.name === 'string')
          )
          .map((item) => {
            const uri = String(item.uri);
            const name = String(item.name);
            const accessible = Boolean(item.accessible);
            const canRead = typeof item.canRead === 'boolean' ? item.canRead : accessible;
            const canWrite = typeof item.canWrite === 'boolean' ? item.canWrite : false;
            const persisted = typeof item.persisted === 'boolean' ? item.persisted : true;
            const isDownloads =
              typeof item.isDownloads === 'boolean'
                ? item.isDownloads
                : isLikelyDownloadsFolder(name, uri);
            return {
              uri,
              name,
              isDirectory: typeof item.isDirectory === 'boolean' ? item.isDirectory : uri.includes('/tree/'),
              isDownloads,
              canRead,
              canWrite,
              persisted,
              accessible,
              sizeBytes: typeof item.sizeBytes === 'number' ? item.sizeBytes : 0,
              grantedAtMs: typeof item.grantedAtMs === 'number' ? item.grantedAtMs : 0,
              source: 'android_saf' as const,
              errorReason: typeof item.errorReason === 'string' ? item.errorReason : undefined,
            };
          });
      }
    } catch {
      // fall through
    }
  }
  return loadWebPersistedFolderRecords();
}

export function deriveOverallSafStatus(
  records: SafGrantedFolderRecord[],
  onboarding: SafOnboardingState
): SafPermissionStatus {
  const dirRecords = records.filter((r) => r.isDirectory);
  if (dirRecords.some((r) => r.accessible && r.canRead && r.canWrite)) return 'granted';
  if (dirRecords.some((r) => r.accessible && r.canRead)) return 'readonly';
  if (dirRecords.some((r) => !r.accessible)) return 'revoked';
  if (records.some((r) => r.accessible && r.canRead)) return 'granted';
  if (records.some((r) => !r.accessible)) return 'revoked';
  if (onboarding.skipped) return 'skipped';
  return 'not_granted';
}

export function shouldShowSafFirstLaunchScreen(
  records: SafGrantedFolderRecord[],
  onboarding: SafOnboardingState,
  activeLoadedFolder: boolean
): boolean {
  if (activeLoadedFolder) return false;
  const hasValidFolder = records.some((r) => r.isDirectory && r.accessible && r.canRead);
  if (hasValidFolder) return false;
  if (onboarding.skipped) return false;
  if (onboarding.completed && records.some((r) => !r.accessible)) {
    // Previously granted folder was revoked — let user re-grant clearly
    return true;
  }
  return !onboarding.completed;
}

export function pickDownloadsFolderViaBridge(): boolean {
  const bridge = getBridge();
  if (typeof bridge?.pickDownloadsFolderTree === 'function') {
    try {
      return Boolean(bridge.pickDownloadsFolderTree());
    } catch {
      // fall through
    }
  }
  if (typeof bridge?.pickSafFolderTree === 'function') {
    try {
      return Boolean(bridge.pickSafFolderTree());
    } catch {
      return false;
    }
  }
  return false;
}

export function createSafDocumentViaBridge(suggestedName: string, mimeType = 'text/plain'): boolean {
  const bridge = getBridge();
  if (typeof bridge?.createSafDocument !== 'function') return false;
  try {
    return Boolean(bridge.createSafDocument(suggestedName, mimeType));
  } catch {
    return false;
  }
}

export function createSafFolderViaBridge(
  parentTreeUri: string,
  folderName: string
): SafOperationResult<{ uri: string; name: string }> {
  const cleanName = sanitizeSafEntryName(folderName);
  if (!cleanName) {
    return {
      ok: false,
      errorCode: 'INVALID_NAME',
      message: 'Nama folder tidak valid. Hindari karakter /, \\, atau nama kosong.',
    };
  }
  const bridge = getBridge();
  if (typeof bridge?.safCreateFolderJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Membuat folder native hanya tersedia pada APK Android SAF.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.safCreateFolderJson(parentTreeUri, cleanName)) as {
      ok?: boolean;
      errorCode?: SafOperationResult['errorCode'];
      message?: string;
      reason?: string;
      uri?: string;
      name?: string;
    };
    if (parsed.ok && parsed.uri) {
      return {
        ok: true,
        message: parsed.message || `Folder "${parsed.name || cleanName}" berhasil dibuat.`,
        data: { uri: parsed.uri, name: parsed.name || cleanName },
      };
    }
    return {
      ok: false,
      errorCode: parsed.errorCode || 'IO_ERROR',
      message: parsed.message || 'Gagal membuat folder melalui Android SAF.',
      reason: parsed.reason,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Respons pembuatan folder SAF tidak valid.',
    };
  }
}

export function renameSafDocumentViaBridge(
  docUri: string,
  newName: string
): SafOperationResult<{ uri: string; name: string }> {
  const cleanName = sanitizeSafEntryName(newName);
  if (!cleanName) {
    return {
      ok: false,
      errorCode: 'INVALID_NAME',
      message: 'Nama baru tidak valid. Hindari karakter /, \\, atau nama kosong.',
    };
  }
  const bridge = getBridge();
  if (typeof bridge?.safRenameDocumentJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Mengganti nama file native hanya tersedia pada APK Android SAF.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.safRenameDocumentJson(docUri, cleanName)) as {
      ok?: boolean;
      errorCode?: SafOperationResult['errorCode'];
      message?: string;
      reason?: string;
      uri?: string;
      name?: string;
    };
    if (parsed.ok) {
      return {
        ok: true,
        message: parsed.message || `Berhasil diubah namanya menjadi "${parsed.name || cleanName}".`,
        data: { uri: parsed.uri || docUri, name: parsed.name || cleanName },
      };
    }
    return {
      ok: false,
      errorCode: parsed.errorCode || 'IO_ERROR',
      message: parsed.message || 'Gagal mengganti nama melalui DocumentFile.',
      reason: parsed.reason,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Respons ganti nama SAF tidak valid.',
    };
  }
}

export function deleteSafDocumentViaBridge(docUri: string): SafOperationResult {
  const bridge = getBridge();
  if (typeof bridge?.safDeleteDocumentJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Penghapusan file native hanya tersedia pada APK Android SAF.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.safDeleteDocumentJson(docUri)) as {
      ok?: boolean;
      errorCode?: SafOperationResult['errorCode'];
      message?: string;
      reason?: string;
    };
    return {
      ok: Boolean(parsed.ok),
      errorCode: parsed.ok ? undefined : parsed.errorCode || 'IO_ERROR',
      message: parsed.message || (parsed.ok ? 'Item berhasil dihapus.' : 'Gagal menghapus item SAF.'),
      reason: parsed.reason,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Respons penghapusan SAF tidak valid.',
    };
  }
}

export function copySafDocumentViaBridge(
  sourceUri: string,
  destParentTreeUri: string,
  targetName?: string
): SafOperationResult<{ uri: string; name: string }> {
  const bridge = getBridge();
  if (typeof bridge?.safCopyDocumentJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Menyalin file antar folder SAF hanya tersedia pada APK Android.',
    };
  }
  try {
    const parsed = JSON.parse(
      bridge.safCopyDocumentJson(sourceUri, destParentTreeUri, targetName || '')
    ) as {
      ok?: boolean;
      errorCode?: SafOperationResult['errorCode'];
      message?: string;
      reason?: string;
      uri?: string;
      name?: string;
    };
    if (parsed.ok && parsed.uri) {
      return {
        ok: true,
        message: parsed.message || 'Item berhasil disalin.',
        data: { uri: parsed.uri, name: parsed.name || targetName || 'salinan' },
      };
    }
    return {
      ok: false,
      errorCode: parsed.errorCode || 'IO_ERROR',
      message: parsed.message || 'Gagal menyalin item melalui ContentResolver.',
      reason: parsed.reason,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Respons salin SAF tidak valid.',
    };
  }
}

export function moveSafDocumentViaBridge(
  sourceUri: string,
  sourceParentUri: string,
  destParentTreeUri: string
): SafOperationResult<{ uri: string; name: string }> {
  const bridge = getBridge();
  if (typeof bridge?.safMoveDocumentJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Memindahkan file antar folder SAF hanya tersedia pada APK Android.',
    };
  }
  try {
    const parsed = JSON.parse(
      bridge.safMoveDocumentJson(sourceUri, sourceParentUri, destParentTreeUri)
    ) as {
      ok?: boolean;
      errorCode?: SafOperationResult['errorCode'];
      message?: string;
      reason?: string;
      uri?: string;
      name?: string;
    };
    if (parsed.ok && parsed.uri) {
      return {
        ok: true,
        message: parsed.message || 'Item berhasil dipindahkan.',
        data: { uri: parsed.uri, name: parsed.name || 'item' },
      };
    }
    return {
      ok: false,
      errorCode: parsed.errorCode || 'IO_ERROR',
      message: parsed.message || 'Gagal memindahkan item melalui DocumentsContract.',
      reason: parsed.reason,
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Respons pindah SAF tidak valid.',
    };
  }
}

export function openSafDocumentExternalViaBridge(docUri: string, mimeType = '*/*'): boolean {
  const bridge = getBridge();
  if (typeof bridge?.safOpenDocumentExternal !== 'function') return false;
  try {
    return Boolean(bridge.safOpenDocumentExternal(docUri, mimeType));
  } catch {
    return false;
  }
}

export function readSafDocumentTextViaBridge(
  docUri: string,
  maxBytes = 128 * 1024
): SafOperationResult<string> {
  const bridge = getBridge();
  if (typeof bridge?.safReadDocumentTextJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED',
      message: 'Pratinjau teks SAF hanya tersedia pada APK Android.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.safReadDocumentTextJson(docUri, maxBytes)) as {
      ok?: boolean;
      content?: string;
      message?: string;
      errorCode?: SafOperationResult['errorCode'];
    };
    if (parsed.ok && typeof parsed.content === 'string') {
      return { ok: true, message: 'OK', data: parsed.content };
    }
    return {
      ok: false,
      errorCode: parsed.errorCode || 'IO_ERROR',
      message: parsed.message || 'Gagal membaca isi file.',
    };
  } catch {
    return {
      ok: false,
      errorCode: 'IO_ERROR',
      message: 'Gagal membaca respons teks SAF.',
    };
  }
}

export function revokeSafPermission(uri: string): boolean {
  const bridge = getBridge();
  let revoked = false;
  if (typeof bridge?.releasePersistedSafUri === 'function') {
    try {
      revoked = Boolean(bridge.releasePersistedSafUri(uri));
    } catch {
      revoked = false;
    }
  }
  removeWebPersistedFolderRecord(uri);
  const onboarding = loadSafOnboardingState();
  const patch: Partial<SafOnboardingState> = {};
  if (onboarding.primaryFolderUri === uri) patch.primaryFolderUri = null;
  if (onboarding.downloadsFolderUri === uri) patch.downloadsFolderUri = null;
  if (Object.keys(patch).length > 0) {
    saveSafOnboardingState(patch);
  }
  return revoked || true;
}

export function resetAllSafPermissions(): void {
  const bridge = getBridge();
  if (typeof bridge?.resetAllSafPermissions === 'function') {
    try {
      bridge.resetAllSafPermissions();
    } catch {
      // fall through
    }
  } else if (typeof bridge?.releasePersistedSafUri === 'function') {
    const records = getAllGrantedSafFolders();
    for (const rec of records) {
      try {
        bridge.releasePersistedSafUri(rec.uri);
      } catch {
        // continue
      }
    }
  }
  clearWebPersistedFolderRecords();
  saveSafOnboardingState({
    completed: false,
    skipped: false,
    primaryFolderUri: null,
    downloadsFolderUri: null,
  });
}

export function inferUniqueName(existingNames: Set<string>, desiredName: string): string {
  if (!existingNames.has(desiredName.toLowerCase())) return desiredName;
  const ext = getFileExtension(desiredName);
  const stem = ext ? desiredName.slice(0, desiredName.length - ext.length - 1) : desiredName;
  for (let i = 1; i <= 99; i++) {
    const candidate = ext ? `${stem} (${i}).${ext}` : `${stem} (${i})`;
    if (!existingNames.has(candidate.toLowerCase())) return candidate;
  }
  return ext ? `${stem}-${Date.now()}.${ext}` : `${stem}-${Date.now()}`;
}

/**
 * Pure helper to determine whether an error message relates to Scoped Storage /
 * missing SAF grant vs a general I/O issue, providing clear user guidance.
 */
export function buildSafErrorGuidance(errorCode?: string, rawReason?: string): {
  title: string;
  description: string;
  actionLabel: string;
} {
  switch (errorCode) {
    case 'PERMISSION_DENIED':
    case 'FILE_ACCESS_DENIED':
      return {
        title: 'Izin Akses Folder Diperlukan',
        description:
          rawReason ||
          'Android Scoped Storage membatasi pembacaan langsung tanpa izin resmi. Pilih folder melalui pemilih folder Android (SAF) agar izin tersimpan permanen.',
        actionLabel: 'Berikan Akses Folder',
      };
    case 'URI_EXPIRED':
      return {
        title: 'Izin Folder Kedaluwarsa / Dicabut',
        description:
          rawReason ||
          'URI persisten sebelumnya tidak lagi berlaku atau dicabut dari pengaturan Android. Klik Reauthorize untuk memberikan izin ulang.',
        actionLabel: 'Reauthorize',
      };
    case 'FOLDER_UNAVAILABLE':
      return {
        title: 'Folder Tidak Tersedia',
        description:
          rawReason ||
          'Folder mungkin berada di kartu SD yang dilepas, telah dipindahkan, atau diblokir oleh kebijakan Android.',
        actionLabel: 'Pilih Folder Lain',
      };
    case 'UNSUPPORTED_OPERATION':
    case 'UNSUPPORTED':
      return {
        title: 'Operasi Tidak Didukung Provider',
        description:
          rawReason ||
          'Penyedia penyimpanan (provider) ini tidak mendukung operasi tersebut (mis. pindah antar-provider atau edit langsung di MediaStore).',
        actionLabel: 'Gunakan Salin',
      };
    case 'NOT_FOUND':
    case 'FILE_NOT_FOUND':
      return {
        title: 'File atau Folder Tidak Ditemukan',
        description:
          rawReason ||
          'Item mungkin telah dipindahkan, diganti namanya, atau dihapus di luar aplikasi NEXORA.',
        actionLabel: 'Muat Ulang',
      };
    case 'READ_FAILED':
      return {
        title: 'Gagal Membaca File',
        description:
          rawReason ||
          'ContentResolver gagal membaca stream berkas. Pastikan file tidak sedang dikunci aplikasi lain atau rusak.',
        actionLabel: 'Coba Lagi',
      };
    case 'WRITE_FAILED':
      return {
        title: 'Gagal Menulis atau Menyimpan File',
        description:
          rawReason ||
          'Folder mungkin hanya memiliki izin baca (read-only) atau provider menolak penulisan berkas.',
        actionLabel: 'Pilih Folder Tulis',
      };
    case 'STORAGE_FULL':
    case 'INSUFFICIENT_STORAGE':
      return {
        title: 'Penyimpanan Penuh',
        description:
          rawReason || 'Ruang penyimpanan perangkat tidak mencukupi. Bersihkan cache atau kosongkan file lalu coba lagi.',
        actionLabel: 'Bersihkan Cache',
      };
    case 'ALREADY_EXISTS':
      return {
        title: 'Nama Sudah Digunakan',
        description:
          rawReason || 'Sudah ada file atau folder dengan nama yang sama di direktori ini.',
        actionLabel: 'Gunakan Nama Lain',
      };
    case 'INVALID_NAME':
      return {
        title: 'Nama Tidak Valid',
        description:
          rawReason || 'Nama tidak boleh kosong atau mengandung karakter /, \\, maupun kontrol.',
        actionLabel: 'Perbaiki Nama',
      };
    default:
      return {
        title: 'Operasi Penyimpanan Gagal',
        description:
          rawReason ||
          'Terjadi gangguan saat memproses file melalui Storage Access Framework. Coba segarkan atau pilih ulang folder.',
        actionLabel: 'Pilih Ulang Folder',
      };
  }
}

export const SAF_ANDROID_COMPATIBILITY_INFO = {
  supportedAbis: ['armeabi-v7a', 'arm64-v8a'] as const,
  minSdkVersion: 29,
  targetSdkVersion: 35,
  usesManageExternalStorage: false,
  note:
    'Izin penyimpanan dikelola sepenuhnya oleh Android Storage Access Framework (SAF), MediaStore API, dan App Private Storage — berjalan identik di ARMv7 (armeabi-v7a) maupun ARM64 (arm64-v8a).',
  specialAccessNote:
    'Folder terproteksi seperti Android/data dan Android/obb dibatasi oleh OS Android 11+ untuk privasi aplikasi lain. NEXORA tidak meminta MANAGE_EXTERNAL_STORAGE secara otomatis dan hanya menampilkan lokasi yang benar-benar dapat diakses.',
} as const;

export type StorageBackendKind = 'saf' | 'mediastore' | 'app_private';

export interface StorageLocationItem {
  id:
    | 'internal'
    | 'downloads'
    | 'documents'
    | 'pictures'
    | 'movies'
    | 'music'
    | 'dcim'
    | 'android_media'
    | 'app_storage';
  label: string;
  backend: StorageBackendKind;
  accessible: boolean;
  requiresPermission: boolean;
  uri?: string;
  statusNote: string;
}

export interface RestrictedStoragePath {
  path: string;
  reason: string;
}

export interface StorageUsageSummary {
  totalBytes: number;
  availableBytes: number;
  usedBytes: number;
  appFilesBytes: number;
  appCacheBytes: number;
  appConfigBytes: number;
  appTempBytes: number;
  checkedAtMs: number;
}

export interface MediaPermissionStatus {
  sdkInt: number | null;
  imagesGranted: boolean;
  videoGranted: boolean;
  audioGranted: boolean;
  downloadsViaMediaStoreSupported: boolean;
  checkedAtMs: number;
}

export interface StorageMediaEntry {
  uri: string;
  relativePath?: string;
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  mimeType: string;
  lastModifiedMs: number;
  category?: string;
  source: StorageBackendKind;
  canRead: boolean;
  canWrite: boolean;
}

export interface StorageLocationsReport {
  source: 'android_native' | 'web_preview';
  sdkInt: number | null;
  usesManageExternalStorage: false;
  checkedAtMs: number;
  locations: StorageLocationItem[];
  restrictedPaths: RestrictedStoragePath[];
  usage: StorageUsageSummary | null;
}

export interface RecentFileRecord {
  id: string;
  name: string;
  uri?: string;
  path: string;
  sizeBytes: number;
  mimeType: string;
  source: StorageBackendKind | 'web';
  openedAtMs: number;
}

export function filterAccessibleStorageLocations(
  locations: StorageLocationItem[]
): StorageLocationItem[] {
  return locations.filter((loc) => {
    const lowerId = loc.id.toLowerCase();
    if (lowerId.includes('android_data') || lowerId.includes('android_obb')) return false;
    return loc.accessible || loc.backend === 'saf' || loc.backend === 'mediastore';
  });
}

export function getStorageLocationsReport(
  grantedFolders: SafGrantedFolderRecord[]
): StorageLocationsReport {
  const bridge = getBridge();
  if (typeof bridge?.storageGetLocationsJson === 'function') {
    try {
      const parsed = JSON.parse(bridge.storageGetLocationsJson()) as {
        ok?: boolean;
        sdkInt?: number;
        checkedAtMs?: number;
        locations?: StorageLocationItem[];
        restrictedPaths?: RestrictedStoragePath[];
        usage?: StorageUsageSummary;
      };
      if (Array.isArray(parsed.locations)) {
        return {
          source: 'android_native',
          sdkInt: typeof parsed.sdkInt === 'number' ? parsed.sdkInt : null,
          usesManageExternalStorage: false,
          checkedAtMs: typeof parsed.checkedAtMs === 'number' ? parsed.checkedAtMs : Date.now(),
          locations: filterAccessibleStorageLocations(parsed.locations),
          restrictedPaths: Array.isArray(parsed.restrictedPaths)
            ? parsed.restrictedPaths
            : [
                {
                  path: 'Android/data',
                  reason: 'Dibatasi oleh Android 11+ Scoped Storage tanpa izin khusus.',
                },
                {
                  path: 'Android/obb',
                  reason: 'Dibatasi oleh Android 11+ Scoped Storage tanpa izin khusus.',
                },
              ],
          usage: parsed.usage ?? null,
        };
      }
    } catch {
      // fall through to safe fallback
    }
  }

  const downloadsGranted = grantedFolders.find((f) => f.isDownloads && f.accessible);
  const documentsGranted = grantedFolders.find(
    (f) => f.accessible && /documents/i.test(f.name)
  );
  const internalGranted = grantedFolders.find(
    (f) => f.accessible && (f.uri.endsWith('primary%3A') || f.uri.endsWith('primary:'))
  );

  return {
    source: bridge ? 'android_native' : 'web_preview',
    sdkInt: null,
    usesManageExternalStorage: false,
    checkedAtMs: Date.now(),
    locations: filterAccessibleStorageLocations([
      {
        id: 'internal',
        label: 'Internal Storage',
        backend: 'saf',
        accessible: Boolean(internalGranted),
        requiresPermission: !internalGranted,
        uri: internalGranted?.uri,
        statusNote: internalGranted
          ? 'Terhubung via SAF'
          : 'Pilih folder root melalui pemilih folder',
      },
      {
        id: 'downloads',
        label: 'Downloads',
        backend: 'saf',
        accessible: Boolean(downloadsGranted),
        requiresPermission: !downloadsGranted,
        uri: downloadsGranted?.uri,
        statusNote: downloadsGranted
          ? 'Izin SAF permanen aktif'
          : 'Pilih folder Downloads melalui SAF',
      },
      {
        id: 'documents',
        label: 'Documents',
        backend: 'saf',
        accessible: Boolean(documentsGranted),
        requiresPermission: !documentsGranted,
        uri: documentsGranted?.uri,
        statusNote: documentsGranted
          ? 'Terhubung via SAF'
          : 'Pilih folder Documents melalui SAF',
      },
      {
        id: 'pictures',
        label: 'Pictures',
        backend: 'mediastore',
        accessible: false,
        requiresPermission: true,
        statusNote: bridge ? 'Perlu izin Baca Gambar' : 'Tersedia di APK Android (MediaStore)',
      },
      {
        id: 'movies',
        label: 'Movies / Videos',
        backend: 'mediastore',
        accessible: false,
        requiresPermission: true,
        statusNote: bridge ? 'Perlu izin Baca Video' : 'Tersedia di APK Android (MediaStore)',
      },
      {
        id: 'music',
        label: 'Music / Audio',
        backend: 'mediastore',
        accessible: false,
        requiresPermission: true,
        statusNote: bridge ? 'Perlu izin Baca Audio' : 'Tersedia di APK Android (MediaStore)',
      },
      {
        id: 'dcim',
        label: 'DCIM',
        backend: 'mediastore',
        accessible: false,
        requiresPermission: true,
        statusNote: bridge ? 'Perlu izin Baca Gambar' : 'Tersedia di APK Android (MediaStore)',
      },
      {
        id: 'app_storage',
        label: 'App Storage',
        backend: 'app_private',
        accessible: true,
        requiresPermission: false,
        statusNote: bridge
          ? 'Ruang privat filesDir, cacheDir, config & tmp'
          : 'Penyimpanan lokal browser (preferensi & cache UI)',
      },
    ]),
    restrictedPaths: [
      {
        path: 'Android/data',
        reason: 'Dibatasi oleh Android 11+ Scoped Storage. NEXORA tidak meminta MANAGE_EXTERNAL_STORAGE.',
      },
      {
        path: 'Android/obb',
        reason: 'Dibatasi oleh Android 11+ Scoped Storage. NEXORA tidak meminta MANAGE_EXTERNAL_STORAGE.',
      },
    ],
    usage: getStorageUsageViaBridge(),
  };
}

export function getMediaPermissionStatusViaBridge(): MediaPermissionStatus | null {
  const bridge = getBridge();
  if (typeof bridge?.storageGetMediaPermissionStatusJson !== 'function') return null;
  try {
    const parsed = JSON.parse(bridge.storageGetMediaPermissionStatusJson()) as Partial<MediaPermissionStatus>;
    return {
      sdkInt: typeof parsed.sdkInt === 'number' ? parsed.sdkInt : null,
      imagesGranted: Boolean(parsed.imagesGranted),
      videoGranted: Boolean(parsed.videoGranted),
      audioGranted: Boolean(parsed.audioGranted),
      downloadsViaMediaStoreSupported: Boolean(parsed.downloadsViaMediaStoreSupported),
      checkedAtMs: typeof parsed.checkedAtMs === 'number' ? parsed.checkedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function requestMediaPermissionViaBridge(): boolean {
  const bridge = getBridge();
  if (typeof bridge?.storageRequestMediaPermission !== 'function') return false;
  try {
    return Boolean(bridge.storageRequestMediaPermission());
  } catch {
    return false;
  }
}

export function queryMediaStoreViaBridge(
  category: 'images' | 'pictures' | 'videos' | 'movies' | 'music' | 'audio' | 'dcim' | 'downloads' | 'recent',
  query = '',
  sortBy: 'name' | 'size' | 'date' | 'type' = 'date',
  ascending = false,
  limit = 200
): SafOperationResult<StorageMediaEntry[]> {
  const bridge = getBridge();
  if (typeof bridge?.storageQueryMediaStoreJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_OPERATION',
      message: 'MediaStore hanya tersedia pada aplikasi Android native.',
      reason: 'Di mode web preview, gunakan Pilih Folder atau Buka Downloads.',
    };
  }
  try {
    const parsed = JSON.parse(
      bridge.storageQueryMediaStoreJson(category, query, sortBy, ascending, limit)
    ) as { ok?: boolean; errorCode?: SafErrorCode; message?: string; entries?: StorageMediaEntry[] };
    if (!parsed.ok) {
      return {
        ok: false,
        errorCode: parsed.errorCode ?? 'READ_FAILED',
        message: parsed.message ?? 'Gagal membaca daftar MediaStore.',
        reason: parsed.message,
      };
    }
    return {
      ok: true,
      message: 'Berhasil memuat file MediaStore.',
      data: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return {
      ok: false,
      errorCode: 'READ_FAILED',
      message: 'Respon MediaStore tidak valid.',
    };
  }
}

export function queryDownloadsViaBridge(
  query = '',
  sortBy: 'name' | 'size' | 'date' | 'type' = 'date',
  ascending = false
): SafOperationResult<StorageMediaEntry[]> {
  const bridge = getBridge();
  if (typeof bridge?.storageQueryDownloadsJson === 'function') {
    try {
      const parsed = JSON.parse(
        bridge.storageQueryDownloadsJson(query, sortBy, ascending)
      ) as { ok?: boolean; errorCode?: SafErrorCode; message?: string; entries?: StorageMediaEntry[] };
      if (!parsed.ok) {
        return {
          ok: false,
          errorCode: parsed.errorCode ?? 'READ_FAILED',
          message: parsed.message ?? 'Gagal membaca folder Downloads.',
          reason: parsed.message,
        };
      }
      return {
        ok: true,
        message: 'Berhasil memuat Downloads.',
        data: Array.isArray(parsed.entries) ? parsed.entries : [],
      };
    } catch {
      return {
        ok: false,
        errorCode: 'READ_FAILED',
        message: 'Respon Downloads tidak valid.',
      };
    }
  }
  return queryMediaStoreViaBridge('downloads', query, sortBy, ascending);
}

export function deleteMediaUriViaBridge(uri: string): SafOperationResult {
  const bridge = getBridge();
  if (typeof bridge?.storageDeleteMediaUriJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_OPERATION',
      message: 'Hapus langsung MediaStore hanya tersedia di Android native.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.storageDeleteMediaUriJson(uri)) as {
      ok?: boolean;
      errorCode?: SafErrorCode;
      message?: string;
    };
    if (!parsed.ok) {
      return {
        ok: false,
        errorCode: parsed.errorCode ?? 'WRITE_FAILED',
        message: parsed.message ?? 'Gagal menghapus file.',
        reason: parsed.message,
      };
    }
    return { ok: true, message: parsed.message ?? 'File berhasil dihapus.' };
  } catch {
    return { ok: false, errorCode: 'WRITE_FAILED', message: 'Gagal memproses penghapusan media.' };
  }
}

export function listAppPrivateStorageViaBridge(
  area: 'files' | 'cache' | 'config' | 'tmp',
  subPath = '',
  query = '',
  sortBy: 'name' | 'size' | 'date' | 'type' = 'name',
  ascending = true
): SafOperationResult<StorageMediaEntry[]> {
  const bridge = getBridge();
  if (typeof bridge?.storageListAppPrivateJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_OPERATION',
      message: 'App Private Storage native hanya tersedia pada APK Android.',
    };
  }
  try {
    const parsed = JSON.parse(
      bridge.storageListAppPrivateJson(area, subPath, query, sortBy, ascending)
    ) as { ok?: boolean; errorCode?: SafErrorCode; message?: string; entries?: StorageMediaEntry[] };
    if (!parsed.ok) {
      return {
        ok: false,
        errorCode: parsed.errorCode ?? 'FOLDER_UNAVAILABLE',
        message: parsed.message ?? 'Gagal membaca App Private Storage.',
        reason: parsed.message,
      };
    }
    return {
      ok: true,
      message: 'Berhasil memuat penyimpanan internal aplikasi.',
      data: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return { ok: false, errorCode: 'READ_FAILED', message: 'Respon App Storage tidak valid.' };
  }
}

export function clearAppPrivateCacheViaBridge(): SafOperationResult<{ freedBytes: number }> {
  const bridge = getBridge();
  if (typeof bridge?.storageClearAppCacheJson !== 'function') {
    return {
      ok: false,
      errorCode: 'UNSUPPORTED_OPERATION',
      message: 'Pembersihan cache native hanya tersedia pada APK Android.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.storageClearAppCacheJson()) as {
      ok?: boolean;
      freedBytes?: number;
      message?: string;
    };
    if (!parsed.ok) {
      return { ok: false, errorCode: 'WRITE_FAILED', message: parsed.message ?? 'Gagal membersihkan cache.' };
    }
    return {
      ok: true,
      message: parsed.message ?? 'Cache berhasil dibersihkan.',
      data: { freedBytes: typeof parsed.freedBytes === 'number' ? parsed.freedBytes : 0 },
    };
  } catch {
    return { ok: false, errorCode: 'WRITE_FAILED', message: 'Gagal membersihkan cache.' };
  }
}

export function getStorageUsageViaBridge(): StorageUsageSummary | null {
  const bridge = getBridge();
  if (typeof bridge?.storageGetUsageJson !== 'function') return null;
  try {
    const parsed = JSON.parse(bridge.storageGetUsageJson()) as Partial<StorageUsageSummary>;
    if (typeof parsed.totalBytes !== 'number' || typeof parsed.availableBytes !== 'number') {
      return null;
    }
    return {
      totalBytes: parsed.totalBytes,
      availableBytes: parsed.availableBytes,
      usedBytes:
        typeof parsed.usedBytes === 'number'
          ? parsed.usedBytes
          : Math.max(0, parsed.totalBytes - parsed.availableBytes),
      appFilesBytes: typeof parsed.appFilesBytes === 'number' ? parsed.appFilesBytes : 0,
      appCacheBytes: typeof parsed.appCacheBytes === 'number' ? parsed.appCacheBytes : 0,
      appConfigBytes: typeof parsed.appConfigBytes === 'number' ? parsed.appConfigBytes : 0,
      appTempBytes: typeof parsed.appTempBytes === 'number' ? parsed.appTempBytes : 0,
      checkedAtMs: typeof parsed.checkedAtMs === 'number' ? parsed.checkedAtMs : Date.now(),
    };
  } catch {
    return null;
  }
}

export function loadRecentFiles(): RecentFileRecord[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_RECENT_FILES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 40) : [];
  } catch {
    return [];
  }
}

export function recordRecentFile(entry: Omit<RecentFileRecord, 'openedAtMs'>): RecentFileRecord[] {
  const existing = loadRecentFiles().filter((item) => item.id !== entry.id);
  const next: RecentFileRecord[] = [{ ...entry, openedAtMs: Date.now() }, ...existing].slice(0, 40);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_RECENT_FILES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export function loadFavoritePaths(): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_FAVORITES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function toggleFavoritePath(pathOrUri: string): string[] {
  const current = loadFavoritePaths();
  const exists = current.includes(pathOrUri);
  const next = exists ? current.filter((p) => p !== pathOrUri) : [pathOrUri, ...current].slice(0, 80);
  if (typeof localStorage !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_FAVORITES_KEY, JSON.stringify(next));
    } catch {
      // ignore quota errors
    }
  }
  return next;
}

export function isFavoritePath(pathOrUri: string, favorites?: string[]): boolean {
  const list = favorites ?? loadFavoritePaths();
  return list.includes(pathOrUri);
}

// --- Android 11+ All Files Access ("Akses semua file" / MANAGE_EXTERNAL_STORAGE) ---

export interface AllFilesAccessStatus {
  supported: boolean;
  granted: boolean;
  apiLevel: number;
  rootPath: string;
  canOpenSettings: boolean;
  message: string;
}

export interface DeviceFileEntry {
  id: string;
  name: string;
  relativePath: string;
  path: string;
  isDirectory: boolean;
  sizeBytes: number;
  lastModified: number;
  extension: string;
  mimeType: string;
  source: 'all_files';
  isReadable: boolean;
  isWritable: boolean;
}

export interface DeviceDirectoryListing {
  ok: boolean;
  path: string;
  parentPath: string;
  rootPath: string;
  totalCount: number;
  entries: DeviceFileEntry[];
  errorCode?: SafErrorCode;
  message?: string;
}

export function getAllFilesAccessStatusViaBridge(): AllFilesAccessStatus {
  const bridge = getBridge();
  if (!bridge?.storageGetAllFilesStatusJson) {
    return {
      supported: false,
      granted: false,
      apiLevel: 0,
      rootPath: '',
      canOpenSettings: false,
      message: 'Berjalan di pratinjau web. Di APK Android, aktifkan NEXORA di Pengaturan → Akses semua file untuk membaca file HP.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.storageGetAllFilesStatusJson());
    return {
      supported: Boolean(parsed.supported),
      granted: Boolean(parsed.granted),
      apiLevel: Number(parsed.apiLevel || 0),
      rootPath: String(parsed.rootPath || ''),
      canOpenSettings: Boolean(parsed.canOpenSettings),
      message: String(parsed.message || ''),
    };
  } catch {
    return {
      supported: false,
      granted: false,
      apiLevel: 0,
      rootPath: '',
      canOpenSettings: false,
      message: 'Gagal memeriksa status Akses semua file.',
    };
  }
}

export function openAllFilesAccessSettingsViaBridge(): boolean {
  const bridge = getBridge();
  if (!bridge?.storageOpenAllFilesSettings) return false;
  try {
    return Boolean(bridge.storageOpenAllFilesSettings());
  } catch {
    return false;
  }
}

export function listDeviceFilesViaBridge(
  relativePath = '',
  query = '',
  sortBy: 'name' | 'size' | 'date' = 'name',
  ascending = true
): DeviceDirectoryListing {
  const bridge = getBridge();
  if (!bridge?.storageListDeviceFilesJson) {
    return {
      ok: false,
      path: relativePath,
      parentPath: '',
      rootPath: '',
      totalCount: 0,
      entries: [],
      errorCode: 'UNSUPPORTED',
      message: 'Bridge Akses semua file hanya tersedia di aplikasi Android NEXORA.',
    };
  }
  try {
    const parsed = JSON.parse(bridge.storageListDeviceFilesJson(relativePath, query, sortBy, ascending));
    return {
      ok: Boolean(parsed.ok),
      path: String(parsed.path ?? relativePath),
      parentPath: String(parsed.parentPath ?? ''),
      rootPath: String(parsed.rootPath ?? ''),
      totalCount: Number(parsed.totalCount ?? 0),
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
      errorCode: parsed.errorCode,
      message: parsed.message ? String(parsed.message) : undefined,
    };
  } catch (err) {
    return {
      ok: false,
      path: relativePath,
      parentPath: '',
      rootPath: '',
      totalCount: 0,
      entries: [],
      errorCode: 'READ_FAILED',
      message: err instanceof Error ? err.message : 'Gagal membaca folder perangkat.',
    };
  }
}

export function readDeviceTextViaBridge(
  relativePath: string
): SafOperationResult<{ name: string; content: string; sizeBytes: number; truncated: boolean }> {
  const bridge = getBridge();
  if (!bridge?.storageReadDeviceTextJson) {
    return { ok: false, errorCode: 'UNSUPPORTED', message: 'Bridge Akses semua file tidak tersedia.' };
  }
  try {
    const parsed = JSON.parse(bridge.storageReadDeviceTextJson(relativePath));
    if (!parsed.ok) {
      return {
        ok: false,
        errorCode: parsed.errorCode || 'READ_FAILED',
        message: String(parsed.message || 'Gagal membaca file.'),
      };
    }
    return {
      ok: true,
      message: 'File berhasil dibaca.',
      data: {
        name: String(parsed.name || ''),
        content: String(parsed.content || ''),
        sizeBytes: Number(parsed.sizeBytes || 0),
        truncated: Boolean(parsed.truncated),
      },
    };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'READ_FAILED',
      message: err instanceof Error ? err.message : 'Gagal membaca file.',
    };
  }
}

export function createDeviceFolderViaBridge(
  parentRelPath: string,
  name: string
): SafOperationResult<{ relativePath: string; name: string }> {
  const bridge = getBridge();
  if (!bridge?.storageCreateDeviceFolderJson) {
    return { ok: false, errorCode: 'UNSUPPORTED', message: 'Bridge Akses semua file tidak tersedia.' };
  }
  try {
    const parsed = JSON.parse(bridge.storageCreateDeviceFolderJson(parentRelPath, name));
    if (!parsed.ok) {
      return { ok: false, errorCode: parsed.errorCode || 'WRITE_FAILED', message: String(parsed.message || 'Gagal membuat folder.') };
    }
    return {
      ok: true,
      message: `Folder "${parsed.name}" berhasil dibuat.`,
      data: { relativePath: String(parsed.relativePath || ''), name: String(parsed.name || name) },
    };
  } catch (err) {
    return { ok: false, errorCode: 'WRITE_FAILED', message: err instanceof Error ? err.message : 'Gagal membuat folder.' };
  }
}

export function renameDeviceEntryViaBridge(
  relativePath: string,
  newName: string
): SafOperationResult<{ relativePath: string; name: string }> {
  const bridge = getBridge();
  if (!bridge?.storageRenameDeviceEntryJson) {
    return { ok: false, errorCode: 'UNSUPPORTED', message: 'Bridge Akses semua file tidak tersedia.' };
  }
  try {
    const parsed = JSON.parse(bridge.storageRenameDeviceEntryJson(relativePath, newName));
    if (!parsed.ok) {
      return { ok: false, errorCode: parsed.errorCode || 'WRITE_FAILED', message: String(parsed.message || 'Gagal mengganti nama.') };
    }
    return {
      ok: true,
      message: `Berhasil diubah menjadi "${parsed.name}".`,
      data: { relativePath: String(parsed.relativePath || ''), name: String(parsed.name || newName) },
    };
  } catch (err) {
    return { ok: false, errorCode: 'WRITE_FAILED', message: err instanceof Error ? err.message : 'Gagal mengganti nama.' };
  }
}

export function deleteDeviceEntryViaBridge(relativePath: string): SafOperationResult {
  const bridge = getBridge();
  if (!bridge?.storageDeleteDeviceEntryJson) {
    return { ok: false, errorCode: 'UNSUPPORTED', message: 'Bridge Akses semua file tidak tersedia.' };
  }
  try {
    const parsed = JSON.parse(bridge.storageDeleteDeviceEntryJson(relativePath));
    if (!parsed.ok) {
      return { ok: false, errorCode: parsed.errorCode || 'WRITE_FAILED', message: String(parsed.message || 'Gagal menghapus item.') };
    }
    return { ok: true, message: 'Item berhasil dihapus.' };
  } catch (err) {
    return { ok: false, errorCode: 'WRITE_FAILED', message: err instanceof Error ? err.message : 'Gagal menghapus item.' };
  }
}

export function getDeviceStorageUsageViaBridge(): StorageUsageSummary | null {
  const bridge = getBridge();
  if (!bridge?.storageGetDeviceUsageJson) return null;
  try {
    const parsed = JSON.parse(bridge.storageGetDeviceUsageJson());
    const totalBytes = Number(parsed.totalBytes || 0);
    const availableBytes = Number(parsed.availableBytes || 0);
    const usedBytes = Number(parsed.usedBytes || Math.max(0, totalBytes - availableBytes));
    return {
      totalBytes,
      availableBytes,
      usedBytes,
      appFilesBytes: 0,
      appCacheBytes: 0,
      appConfigBytes: 0,
      appTempBytes: 0,
      checkedAtMs: Date.now(),
    };
  } catch {
    return null;
  }
}


