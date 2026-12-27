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

export interface SafOperationResult<T = void> {
  ok: boolean;
  errorCode?:
    | 'PERMISSION_DENIED'
    | 'NOT_FOUND'
    | 'ALREADY_EXISTS'
    | 'UNSUPPORTED'
    | 'INSUFFICIENT_STORAGE'
    | 'INVALID_NAME'
    | 'IO_ERROR';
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
    case 'NOT_FOUND':
    case 'FILE_NOT_FOUND':
      return {
        title: 'File atau Folder Tidak Ditemukan',
        description:
          rawReason ||
          'Item mungkin telah dipindahkan, diganti namanya, atau dihapus di luar aplikasi NEXORA.',
        actionLabel: 'Muat Ulang',
      };
    case 'INSUFFICIENT_STORAGE':
      return {
        title: 'Penyimpanan Tidak Mencukupi',
        description:
          rawReason || 'Kosongkan sebagian ruang penyimpanan perangkat lalu coba kembali.',
        actionLabel: 'Pilih Lokasi Lain',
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
        title: 'Operasi Folder Gagal',
        description:
          rawReason ||
          'Terjadi gangguan saat memproses folder melalui Storage Access Framework. Coba segarkan atau pilih ulang folder.',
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
    'Izin penyimpanan dikelola sepenuhnya oleh Android Storage Access Framework (SAF) dan tidak bergantung pada arsitektur CPU (ARMv7 maupun ARM64 berjalan identik).',
  specialAccessNote:
    'Folder terproteksi seperti Android/data dan Android/obb dibatasi oleh OS Android 11+ untuk alasan keamanan privasi aplikasi lain. NEXORA tidak meminta MANAGE_EXTERNAL_STORAGE sebagai solusi utama.',
} as const;
