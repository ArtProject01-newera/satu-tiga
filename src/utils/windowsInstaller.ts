import { inspectPeBytes, type PeArchitecture, type PeInspectionResult } from './peInspector';
import {
  hasOleCfbMagic,
  inspectMsiBytes,
  type MsiInspectionResult,
} from './msiInspector';
import type { NativeRuntimeSnapshot } from './applicationLaunchManager';

export type WindowsPackageExtension = 'exe' | 'msi' | 'bat' | 'cmd';

export type WindowsPackageKind =
  | 'EXE_INSTALLER'
  | 'EXE_PORTABLE'
  | 'MSI_INSTALLER'
  | 'BATCH_SCRIPT'
  | 'CMD_SCRIPT'
  | 'DLL_LIBRARY'
  | 'UNSUPPORTED';

export type WindowsInstallerFamily =
  | 'NSIS'
  | 'INNO_SETUP'
  | 'WIX'
  | 'INSTALLSHIELD'
  | 'MSI_OLE'
  | 'SCRIPT'
  | 'PORTABLE'
  | 'UNKNOWN';

export type WindowsCompatibilityVerdict =
  | 'READY'
  | 'NEEDS_RUNTIME'
  | 'MSIEXEC_UNAVAILABLE'
  | 'WEB_PREVIEW'
  | 'UNSUPPORTED';

export type WindowsBlockCode =
  | 'NONE'
  | 'MSIEXEC_UNAVAILABLE'
  | 'MISSING_RUNTIME'
  | 'WINE_RUNTIME_MISSING'
  | 'WINE_EXECUTION_FAILED'
  | 'WEB_PREVIEW'
  | 'ARCH_UNSUPPORTED'
  | 'UNSUPPORTED_PE_ARCHITECTURE'
  | 'FILE_ACCESS_DENIED'
  | 'FILE_COPY_FAILED'
  | 'FILE_NOT_FOUND'
  | 'INVALID_EXE'
  | 'INSUFFICIENT_STORAGE'
  | 'PATH_UNSAFE'
  | 'INVALID_FORMAT'
  | 'CORRUPT_HEADER'
  | 'DLL_NOT_EXECUTABLE'
  | 'BRIDGE_MISSING'
  | 'RUNTIME_ERROR';

export type WindowsInstallMode = 'install' | 'run';

export type WindowsInstallStatus =
  | 'idle'
  | 'inspecting'
  | 'staging'
  | 'ready'
  | 'installing'
  | 'running'
  | 'succeeded'
  | 'failed'
  | 'cancelled'
  | 'blocked';

export interface WindowsRuntimeAvailability {
  environment: 'android_native' | 'web_preview';
  wineReady: boolean;
  box64Ready: boolean;
  wine32Ready?: boolean;
  box86Ready?: boolean;
  /** True on ARMv7 when Box86 is conditional (onlyWhenNeeded for x86 PE translation). */
  box86Optional?: boolean;
  /** Real availability of Windows Installer (`msiexec`) inside the installed Wine runtime. */
  msiexecReady?: boolean;
  msiexecPath?: string | null;
  hostAbi?: string;
  abiStatus?: 'DETECTED' | 'UNKNOWN';
  appProcessIs64Bit?: boolean | null;
  mesaReady: boolean;
  exeLauncherEnabled: boolean;
  selectedGraphics: string | null;
  lowMemoryMode: boolean;
  missingRequired: string[];
  reasons: string[];
}

export interface WindowsOpenWithOption {
  id: 'wine_install' | 'wine_run' | 'runtime_manager' | 'inspect_metadata' | 'download_copy';
  label: string;
  description: string;
  enabled: boolean;
}

export interface WindowsPackageInspection {
  fileName: string;
  filePath: string;
  extension: WindowsPackageExtension | string;
  sizeBytes: number;
  kind: WindowsPackageKind;
  kindLabel: string;
  installerFamily: WindowsInstallerFamily;
  installerFamilyLabel: string;
  isInstaller: boolean;
  isPortable: boolean;
  isExecutable: boolean;
  pe: PeInspectionResult | null;
  msi: MsiInspectionResult | null;
  architecture: PeArchitecture;
  architectureLabel: string;
  appTitle: string;
  publisherLabel: string;
  versionLabel: string;
  description: string;
  commandPreview: string[];
  compatibilityVerdict: WindowsCompatibilityVerdict;
  compatibilityLabel: string;
  blockCode: WindowsBlockCode;
  extensionMismatchNote?: string;
  blockers: string[];
  alternatives: string[];
  runtime: WindowsRuntimeAvailability;
  openWithOptions: WindowsOpenWithOption[];
  fileRef?: File;
  workspaceDataUrl?: string;
  /** Original Android SAF content:// URI if selected via ACTION_OPEN_DOCUMENT / ACTION_OPEN_DOCUMENT_TREE. */
  sourceUri?: string;
  /** Verified internal staged path returned by ContentResolver staging before launching Wine/Box64. */
  stagedPath?: string;
}

export interface InstalledWindowsApp {
  id: string;
  name: string;
  publisher: string;
  version: string;
  fileName: string;
  sourcePath: string;
  installPath: string;
  kind: WindowsPackageKind;
  architecture: PeArchitecture;
  containerId: string;
  installedAtIso: string;
  lastLaunchedAtIso?: string;
  /** Always true — entries are only written after native runtime genuinely succeeds. */
  verifiedByRuntime: true;
}

export interface WindowsInstallEvent {
  installId: string;
  status: WindowsInstallStatus;
  blockCode?: WindowsBlockCode;
  phaseLabel: string;
  message: string;
  exitCode?: number | null;
  pid?: number | null;
  logs: string[];
  errorReasons: string[];
  alternatives: string[];
  installedApp?: InstalledWindowsApp | null;
  copyProgress?: { copiedBytes: number; totalBytes: number; percent: number } | null;
  startedAtMs: number;
  finishedAtMs?: number | null;
}

export const INSTALLED_WINDOWS_APPS_STORAGE_KEY = 'nexora.windows.installedApps.v1';

const WINDOWS_EXTENSIONS = new Set<string>(['exe', 'msi', 'bat', 'cmd']);
const INSPECT_HEAD_BYTES = 2 * 1024 * 1024; // Read up to 2 MB so OLE CFB FAT/SummaryInformation & PE markers resolve accurately

const INSTALLER_FILENAME_PATTERN =
  /(?:^|[\s._-])(setup|install|installer|update|updater|bootstrap|redist|vc_redist|dotnet|webinstall)(?:[\s._-]|$|\d)/i;

const VERSION_FILENAME_PATTERN = /v?(\d+\.\d+(?:\.\d+){0,2})/i;

export function getWindowsExtension(fileName: string): WindowsPackageExtension | null {
  const dot = fileName.lastIndexOf('.');
  if (dot < 0 || dot === fileName.length - 1) return null;
  const ext = fileName.slice(dot + 1).toLowerCase();
  return WINDOWS_EXTENSIONS.has(ext) ? (ext as WindowsPackageExtension) : null;
}

export function isWindowsExecutableFileName(fileName: string): boolean {
  return getWindowsExtension(fileName) !== null;
}

export function hasSafeWindowsPackagePath(rawPath: string): boolean {
  if (!rawPath || !rawPath.trim()) return false;
  if (rawPath.includes('\u0000')) return false;
  const normalized = rawPath.replace(/\\/g, '/');
  if (/(^|\/)\.\.(\/|$)/.test(normalized)) return false;
  return true;
}

export interface PersistedSafUriEntry {
  uri: string;
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  accessible: boolean;
  canRead?: boolean;
  canWrite?: boolean;
  persisted?: boolean;
  isDownloads?: boolean;
  grantedAtMs?: number;
  errorReason?: string;
}

export interface NativeSafFolderEntry {
  name: string;
  uri: string;
  parentUri?: string;
  isDirectory: boolean;
  sizeBytes: number;
  lastModifiedMs: number;
  mimeType: string;
  extension: string;
  canRead?: boolean;
  canWrite?: boolean;
  isApk: boolean;
  isWindowsPackage: boolean;
}

export interface NativeSafFolderResult {
  ok: boolean;
  status: 'granted' | 'cancelled' | 'error';
  treeUri?: string;
  treeLabel?: string;
  persisted?: boolean;
  canWrite?: boolean;
  isDownloads?: boolean;
  errorCode?: string;
  message: string;
  reason?: string;
  entries: NativeSafFolderEntry[];
}

export interface NativePackageInspectionSummary {
  kind?: string;
  installerFamily?: string;
  guestArch?: string;
  peFormat?: string | null;
  machineHex?: string | null;
  isInstaller?: boolean;
  isExecutable?: boolean;
  blockCode?: string;
  reasons?: string[];
}

export interface SafStagingResult {
  ok: boolean;
  status: 'ready' | 'error' | 'cancelled' | 'unsupported';
  blockCode?: WindowsBlockCode;
  message: string;
  sourceUri?: string;
  fileName?: string;
  stagedPath?: string;
  sizeBytes?: number;
  sha256?: string | null;
  reusedExisting?: boolean;
  persisted?: boolean;
  inspection?: NativePackageInspectionSummary | null;
  reasons: string[];
  alternatives: string[];
}

/**
 * Safely sanitizes and shortens long Windows filenames (UTF-8 byte-safe) while keeping the
 * original extension and appending a deterministic short hash tag to prevent collisions.
 */
export function sanitizeWindowsPackageFileName(
  rawName: string,
  hashTag = 'saf',
  maxBytes = 180
): string {
  const leaf = (rawName.replace(/\\/g, '/').split('/').pop()?.trim() || 'package.bin').replace(
    /[\u0000-\u001f]/g,
    ''
  );
  const dot = leaf.lastIndexOf('.');
  const rawExt =
    dot > 0 && dot < leaf.length - 1
      ? leaf
          .slice(dot)
          .replace(/[^A-Za-z0-9.]/g, '')
          .slice(0, 12)
      : '';
  const ext = rawExt.startsWith('.') && rawExt.length > 1 ? rawExt : '';
  const stemInput = ext ? leaf.slice(0, dot) : leaf;
  const stem =
    stemInput
      .replace(/[^A-Za-z0-9._-]/g, '_')
      .replace(/^[._]+|[._]+$/g, '') || 'package';
  const tag = hashTag.replace(/[^A-Za-z0-9]/g, '').slice(0, 12) || 'saf';
  const suffix = `_${tag}${ext}`;
  const encoder = new TextEncoder();
  const suffixBytes = encoder.encode(suffix).byteLength;
  const maxStemBytes = Math.max(16, maxBytes - suffixBytes);

  let out = '';
  let used = 0;
  for (const ch of stem) {
    const chBytes = encoder.encode(ch).byteLength;
    if (used + chBytes > maxStemBytes) break;
    out += ch;
    used += chBytes;
  }
  const finalStem = out.replace(/^[._]+|[._]+$/g, '') || 'package';
  return `${finalStem}${suffix}`;
}

export function getNativeSafBridgeCapabilities(): {
  canPickDocument: boolean;
  canPickFolder: boolean;
  canStageDocument: boolean;
  canListPersisted: boolean;
} {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  return {
    canPickDocument: typeof bridge?.pickWindowsPackageDocument === 'function',
    canPickFolder: typeof bridge?.pickSafFolderTree === 'function',
    canStageDocument: typeof bridge?.stageWindowsPackageJson === 'function',
    canListPersisted: typeof bridge?.listPersistedSafUrisJson === 'function',
  };
}

export function pickWindowsDocumentViaBridge(): boolean {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.pickWindowsPackageDocument !== 'function') return false;
  try {
    return Boolean(bridge.pickWindowsPackageDocument());
  } catch {
    return false;
  }
}

export function pickSafFolderViaBridge(): boolean {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.pickSafFolderTree !== 'function') return false;
  try {
    return Boolean(bridge.pickSafFolderTree());
  } catch {
    return false;
  }
}

export function listPersistedSafUrisViaBridge(): PersistedSafUriEntry[] {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.listPersistedSafUrisJson !== 'function') return [];
  try {
    const parsed = JSON.parse(bridge.listPersistedSafUrisJson());
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is PersistedSafUriEntry =>
        Boolean(item && typeof item.uri === 'string' && typeof item.name === 'string')
    );
  } catch {
    return [];
  }
}

export function listSafFolderEntriesViaBridge(treeUri: string): NativeSafFolderResult {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.listSafFolderEntriesJson !== 'function') {
    return {
      ok: false,
      status: 'error',
      errorCode: 'BRIDGE_MISSING',
      message: 'Akses file ditolak.',
      reason: 'Bridge SAF folder belum tersedia pada host ini.',
      entries: [],
    };
  }
  try {
    const parsed = JSON.parse(bridge.listSafFolderEntriesJson(treeUri)) as Partial<NativeSafFolderResult>;
    return {
      ok: Boolean(parsed.ok),
      status: parsed.status ?? (parsed.ok ? 'granted' : 'error'),
      treeUri: parsed.treeUri ?? treeUri,
      treeLabel: parsed.treeLabel,
      persisted: parsed.persisted,
      errorCode: parsed.errorCode,
      message:
        parsed.message ||
        (parsed.ok ? 'Folder berhasil dibuka.' : 'Akses file ditolak.'),
      reason: parsed.reason,
      entries: Array.isArray(parsed.entries) ? parsed.entries : [],
    };
  } catch {
    return {
      ok: false,
      status: 'error',
      errorCode: 'IO_ERROR',
      message: 'Akses file ditolak.',
      reason: 'Respons daftar folder SAF tidak valid.',
      entries: [],
    };
  }
}

export function stageWindowsPackageViaBridge(uriOrPath: string): SafStagingResult {
  if (!hasSafeWindowsPackagePath(uriOrPath)) {
    return {
      ok: false,
      status: 'error',
      blockCode: 'PATH_UNSAFE',
      message: 'Lokasi file tidak diizinkan.',
      reasons: ['Path atau URI kosong, mengandung byte NUL, atau traversal direktori (..).'],
      alternatives: ['Tekan tombol Pilih File untuk memilih ulang file melalui Android SAF.'],
    };
  }
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.stageWindowsPackageJson !== 'function') {
    return {
      ok: false,
      status: 'unsupported',
      blockCode: 'WEB_PREVIEW',
      message: 'File siap dibuka.',
      sourceUri: uriOrPath,
      reasons: [],
      alternatives: [],
    };
  }
  try {
    const raw = bridge.stageWindowsPackageJson(uriOrPath);
    const parsed = JSON.parse(raw) as {
      ok?: boolean;
      status?: string;
      blockCode?: string;
      message?: string;
      sourceUri?: string;
      fileName?: string;
      stagedPath?: string;
      sizeBytes?: number;
      sha256?: string | null;
      reusedExisting?: boolean;
      persisted?: boolean;
      reasons?: string[];
      alternatives?: string[];
      inspection?: NativePackageInspectionSummary | null;
    };
    const reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((r): r is string => typeof r === 'string')
      : [];
    const alternatives = Array.isArray(parsed.alternatives)
      ? parsed.alternatives.filter((a): a is string => typeof a === 'string')
      : [];
    if (parsed.ok && parsed.stagedPath) {
      return {
        ok: true,
        status: 'ready',
        message: parsed.message || 'File siap dibuka.',
        sourceUri: parsed.sourceUri ?? uriOrPath,
        fileName: parsed.fileName,
        stagedPath: parsed.stagedPath,
        sizeBytes: typeof parsed.sizeBytes === 'number' ? parsed.sizeBytes : undefined,
        sha256: parsed.sha256 ?? null,
        reusedExisting: Boolean(parsed.reusedExisting),
        persisted: Boolean(parsed.persisted),
        inspection:
          parsed.inspection && typeof parsed.inspection === 'object' ? parsed.inspection : null,
        reasons,
        alternatives,
      };
    }
    const blockCode = mapRawBlockCode(parsed.blockCode, reasons);
    return {
      ok: false,
      status: parsed.status === 'cancelled' ? 'cancelled' : 'error',
      blockCode,
      message: parsed.message || defaultMessageForBlockCode(blockCode),
      sourceUri: parsed.sourceUri ?? uriOrPath,
      reasons: reasons.length > 0 ? reasons : [defaultMessageForBlockCode(blockCode)],
      alternatives:
        alternatives.length > 0 ? alternatives : defaultAlternativesForBlockCode(blockCode),
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal membaca respon staging SAF.';
    return {
      ok: false,
      status: 'error',
      blockCode: 'FILE_ACCESS_DENIED',
      message: 'Akses file ditolak.',
      sourceUri: uriOrPath,
      reasons: [msg],
      alternatives: defaultAlternativesForBlockCode('FILE_ACCESS_DENIED'),
    };
  }
}

export function cleanupStagedPackagesViaBridge(): number {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (typeof bridge?.cleanupStagedWindowsPackages !== 'function') return 0;
  try {
    return Number(bridge.cleanupStagedWindowsPackages()) || 0;
  } catch {
    return 0;
  }
}

function mapRawBlockCode(rawCode: string | undefined, reasons: string[]): WindowsBlockCode {
  switch (rawCode) {
    case 'MSIEXEC_UNAVAILABLE':
      return 'MSIEXEC_UNAVAILABLE';
    case 'MISSING_RUNTIME':
      return 'MISSING_RUNTIME';
    case 'WINE_RUNTIME_MISSING':
      return 'WINE_RUNTIME_MISSING';
    case 'WINE_EXECUTION_FAILED':
      return 'WINE_EXECUTION_FAILED';
    case 'ARCH_UNSUPPORTED':
      return 'ARCH_UNSUPPORTED';
    case 'UNSUPPORTED_PE_ARCHITECTURE':
      return 'UNSUPPORTED_PE_ARCHITECTURE';
    case 'FILE_ACCESS_DENIED':
      return 'FILE_ACCESS_DENIED';
    case 'FILE_COPY_FAILED':
      return 'FILE_COPY_FAILED';
    case 'FILE_NOT_FOUND':
      return 'FILE_NOT_FOUND';
    case 'INVALID_EXE':
      return 'INVALID_EXE';
    case 'INSUFFICIENT_STORAGE':
      return 'INSUFFICIENT_STORAGE';
    case 'PATH_UNSAFE':
      return 'PATH_UNSAFE';
    case 'INVALID_FORMAT':
      return 'INVALID_FORMAT';
    case 'CORRUPT_HEADER':
      return 'CORRUPT_HEADER';
    case 'DLL_NOT_EXECUTABLE':
      return 'DLL_NOT_EXECUTABLE';
    default: {
      const joined = reasons.join(' ').toLowerCase();
      if (joined.includes('msiexec')) return 'MSIEXEC_UNAVAILABLE';
      if (
        joined.includes('penyimpanan tidak cukup') ||
        joined.includes('enospc') ||
        joined.includes('no space left') ||
        joined.includes('storage full')
      ) {
        return 'INSUFFICIENT_STORAGE';
      }
      if (
        joined.includes('copy_failed') ||
        joined.includes('gagal menyalin') ||
        joined.includes('integritas salinan') ||
        joined.includes('verifikasi ukuran salinan')
      ) {
        return 'FILE_COPY_FAILED';
      }
      // Check architecture and runtime errors BEFORE "not found" so messages like
      // "Wine binary not found" or "x86_64 not supported" are never misreported as FILE_NOT_FOUND.
      if (
        joined.includes('bad exe format') ||
        joined.includes('wrong elf class') ||
        joined.includes('not a valid win32') ||
        joined.includes('arsitektur pe') ||
        joined.includes('unsupported pe')
      ) {
        return 'UNSUPPORTED_PE_ARCHITECTURE';
      }
      if (joined.includes('32-bit') || joined.includes('arsitektur') || joined.includes('wow64')) {
        return 'ARCH_UNSUPPORTED';
      }
      if (
        joined.includes('wine') ||
        joined.includes('box64') ||
        joined.includes('box86') ||
        joined.includes('komponen')
      ) {
        return 'WINE_RUNTIME_MISSING';
      }
      if (
        joined.includes('bukan executable windows pe') ||
        joined.includes('header mz/pe') ||
        joined.includes('0 byte')
      ) {
        return 'INVALID_EXE';
      }
      if (
        joined.includes('izin') ||
        joined.includes('permission') ||
        joined.includes('akses file ditolak') ||
        joined.includes('tidak dapat dibaca') ||
        joined.includes('securityexception')
      ) {
        return 'FILE_ACCESS_DENIED';
      }
      if (joined.includes('tidak ditemukan') || joined.includes('not found')) return 'FILE_NOT_FOUND';
      return 'RUNTIME_ERROR';
    }
  }
}

export function defaultMessageForBlockCode(code: WindowsBlockCode): string {
  switch (code) {
    case 'FILE_ACCESS_DENIED':
      return 'Akses file ditolak.';
    case 'FILE_COPY_FAILED':
      return 'Gagal menyalin file ke direktori internal.';
    case 'FILE_NOT_FOUND':
      return 'File tidak ditemukan.';
    case 'INVALID_EXE':
      return 'File EXE tidak valid atau kosong.';
    case 'INSUFFICIENT_STORAGE':
      return 'Penyimpanan tidak cukup.';
    case 'PATH_UNSAFE':
      return 'Lokasi file tidak diizinkan.';
    case 'INVALID_FORMAT':
      return 'Format file tidak didukung.';
    case 'CORRUPT_HEADER':
      return 'Header file tidak valid.';
    case 'DLL_NOT_EXECUTABLE':
      return 'Library DLL tidak dapat dijalankan langsung.';
    case 'MSIEXEC_UNAVAILABLE':
      return 'Fitur msiexec belum tersedia pada runtime Wine.';
    case 'MISSING_RUNTIME':
    case 'WINE_RUNTIME_MISSING':
      return 'Runtime Wine / Box64 belum siap.';
    case 'WINE_EXECUTION_FAILED':
      return 'Proses Wine gagal dijalankan.';
    case 'ARCH_UNSUPPORTED':
    case 'UNSUPPORTED_PE_ARCHITECTURE':
      return 'Arsitektur PE file tidak kompatibel dengan perangkat/runtime saat ini.';
    default:
      return 'Instalasi belum dapat dijalankan.';
  }
}

export function defaultAlternativesForBlockCode(code: WindowsBlockCode): string[] {
  switch (code) {
    case 'FILE_ACCESS_DENIED':
      return [
        'Tekan tombol Pilih File untuk memilih file melalui Android SAF (ACTION_OPEN_DOCUMENT).',
        'Tekan tombol Buka Folder untuk memilih folder Downloads dan menyimpan izin akses.',
      ];
    case 'FILE_COPY_FAILED':
      return [
        'Pastikan file tidak sedang diunduh atau terkunci oleh aplikasi lain.',
        'Periksa sisa penyimpanan internal lalu tekan Pilih File untuk menyalin ulang.',
      ];
    case 'FILE_NOT_FOUND':
      return [
        'Pastikan file belum dihapus atau dipindahkan.',
        'Tekan tombol Pilih File untuk memilih kembali lokasi terbaru file.',
      ];
    case 'INVALID_EXE':
      return [
        'Pastikan file .exe selesai diunduh, berukuran lebih dari 0 byte, dan berheader MZ/PE valid.',
      ];
    case 'UNSUPPORTED_PE_ARCHITECTURE':
    case 'ARCH_UNSUPPORTED':
      return [
        'Pada perangkat ARMv7 (32-bit), gunakan installer PE32 x86 32-bit.',
        'Pada perangkat ARM64 (64-bit), gunakan installer PE32+ x86_64 atau ARM64.',
      ];
    case 'WINE_EXECUTION_FAILED':
      return [
        'Buka Detail Log untuk memeriksa pesan keluar Wine/Box64/Box86 dan pastikan dependensi DLL tersedia.',
      ];
    case 'INSUFFICIENT_STORAGE':
      return [
        'Kosongkan ruang penyimpanan internal perangkat atau bersihkan file sementara.',
        'Tekan Coba Lagi setelah ruang penyimpanan mencukupi.',
      ];
    default:
      return ['Buka Runtime & Components untuk memeriksa kesiapan Wine, Box64/Box86, dan msiexec.'];
  }
}

function bytesContainAscii(bytes: Uint8Array, needle: string): boolean {
  const target = needle.toLowerCase();
  const len = target.length;
  if (len === 0 || bytes.length < len) return false;
  outer: for (let i = 0; i <= bytes.length - len; i++) {
    for (let j = 0; j < len; j++) {
      let c = bytes[i + j];
      if (c >= 65 && c <= 90) c += 32; // lowercase ASCII
      if (c !== target.charCodeAt(j)) continue outer;
    }
    return true;
  }
  return false;
}

function hasMzHeader(bytes: Uint8Array): boolean {
  return bytes.length >= 2 && bytes[0] === 0x4d && bytes[1] === 0x5a;
}

function isLikelyTextScript(bytes: Uint8Array): boolean {
  if (bytes.length === 0) return true;
  const sampleLen = Math.min(bytes.length, 4096);
  let nulCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    if (bytes[i] === 0) nulCount++;
  }
  return nulCount === 0;
}

function deriveAppTitle(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const cleaned = base
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fileName;
}

function deriveVersionGuess(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  const match = base.match(VERSION_FILENAME_PATTERN);
  return match ? match[1] : 'Versi tidak terdeteksi';
}

function detectExeInstallerFamily(
  fileName: string,
  bytes: Uint8Array
): { family: WindowsInstallerFamily; label: string; isInstaller: boolean } {
  if (bytesContainAscii(bytes, 'NullsoftInst') || bytesContainAscii(bytes, 'Nullsoft.NSIS')) {
    return { family: 'NSIS', label: 'NSIS Installer', isInstaller: true };
  }
  if (bytesContainAscii(bytes, 'Inno Setup')) {
    return { family: 'INNO_SETUP', label: 'Inno Setup Installer', isInstaller: true };
  }
  if (
    bytesContainAscii(bytes, 'WixBurn') ||
    bytesContainAscii(bytes, 'Windows Installer XML') ||
    bytesContainAscii(bytes, 'WiX Toolset')
  ) {
    return { family: 'WIX', label: 'WiX Burn Installer', isInstaller: true };
  }
  if (bytesContainAscii(bytes, 'InstallShield')) {
    return { family: 'INSTALLSHIELD', label: 'InstallShield Installer', isInstaller: true };
  }
  if (INSTALLER_FILENAME_PATTERN.test(fileName)) {
    return { family: 'UNKNOWN', label: 'Installer Windows (Heuristik Nama)', isInstaller: true };
  }
  return { family: 'PORTABLE', label: 'Aplikasi Portable', isInstaller: false };
}

/**
 * Honestly checks whether the live Android Wine/Box64/Mesa runtime is present and verified.
 * In web browser preview, never claims Wine/Box64 is installed or ready.
 */
export function probeWindowsRuntimeAvailability(): WindowsRuntimeAvailability {
  if (typeof window === 'undefined' || !window.NexoraAndroidBridge) {
    return {
      environment: 'web_preview',
      wineReady: false,
      box64Ready: false,
      wine32Ready: false,
      box86Ready: false,
      msiexecReady: false,
      msiexecPath: null,
      mesaReady: false,
      exeLauncherEnabled: false,
      selectedGraphics: null,
      lowMemoryMode: false,
      missingRequired: ['wine-arm64', 'box64-dynarec', 'mesa-turnip'],
      reasons: [
        'Sesi ini berjalan di browser/Web Preview tanpa binary Wine atau Box64 Android native.',
      ],
    };
  }

  const bridge = window.NexoraAndroidBridge;
  let snapshot: Partial<NativeRuntimeSnapshot> | null = null;
  if (typeof bridge.getRuntimeSnapshotJson === 'function') {
    try {
      snapshot = JSON.parse(bridge.getRuntimeSnapshotJson()) as Partial<NativeRuntimeSnapshot>;
    } catch {
      snapshot = null;
    }
  }

  if (!snapshot) {
    return {
      environment: 'android_native',
      wineReady: false,
      box64Ready: false,
      mesaReady: false,
      exeLauncherEnabled: false,
      selectedGraphics: null,
      lowMemoryMode: false,
      missingRequired: ['wine-arm64', 'box64-dynarec', 'mesa-turnip'],
      reasons: ['Snapshot status runtime native belum dapat dibaca dari perangkat.'],
    };
  }

  const verified = new Set(Array.isArray(snapshot.verifiedComponentIds) ? snapshot.verifiedComponentIds : []);
  const missing = Array.isArray(snapshot.missingRequired) ? snapshot.missingRequired : [];
  const componentStates = snapshot.componentStates ?? {};

  // Pull detailed ABI + process bitness from Native Bridge whenever snapshot ABI list is missing
  // or to distinguish a 32-bit APK process running on ARM64 hardware.
  let deviceReport: {
    supportedAbis?: string[];
    supported32BitAbis?: string[];
    supported64BitAbis?: string[];
    appProcessIs64Bit?: boolean;
    nativeCompiledAbi?: string;
    nativePointerSizeBytes?: number;
    nativeRuntimeArch?: string;
  } | null = null;
  if (typeof bridge.getRuntimeDeviceReportJson === 'function') {
    try {
      const parsed = JSON.parse(bridge.getRuntimeDeviceReportJson());
      if (parsed && typeof parsed === 'object') deviceReport = parsed;
    } catch {
      deviceReport = null;
    }
  }

  const normalizeList = (arr: unknown): string[] =>
    Array.isArray(arr)
      ? Array.from(new Set(arr.map((v) => String(v ?? '').trim().toLowerCase()).filter(Boolean)))
      : [];

  const snapshotAbis = normalizeList(snapshot.detectedAbis);
  const reportAbis = normalizeList(deviceReport?.supportedAbis);
  const report32Abis = normalizeList(deviceReport?.supported32BitAbis);
  const report64Abis = normalizeList(deviceReport?.supported64BitAbis);
  const detectedAbis =
    snapshotAbis.length > 0
      ? snapshotAbis
      : Array.from(new Set([...reportAbis, ...report64Abis, ...report32Abis]));

  const compiledAbi = String(deviceReport?.nativeCompiledAbi ?? '').trim().toLowerCase();
  const nativeArchHint = String(deviceReport?.nativeRuntimeArch ?? '').trim().toLowerCase();
  const appProcessIs64Bit =
    typeof deviceReport?.appProcessIs64Bit === 'boolean'
      ? deviceReport.appProcessIs64Bit
      : deviceReport?.nativePointerSizeBytes === 8
        ? true
        : deviceReport?.nativePointerSizeBytes === 4
          ? false
          : null;
  const isProcess32Bit =
    appProcessIs64Bit === false ||
    compiledAbi === 'armeabi-v7a' ||
    compiledAbi === 'armeabi' ||
    deviceReport?.nativePointerSizeBytes === 4 ||
    nativeArchHint === 'armeabi-v7a';
  const hasArm64Support =
    detectedAbis.includes('arm64-v8a') &&
    (report64Abis.length === 0 || report64Abis.includes('arm64-v8a'));
  const hasArmv7Support =
    detectedAbis.includes('armeabi-v7a') ||
    report32Abis.includes('armeabi-v7a') ||
    detectedAbis.includes('armeabi');

  let hostAbi: string | undefined;
  if (isProcess32Bit && (hasArmv7Support || nativeArchHint === 'armeabi-v7a' || compiledAbi === 'armeabi-v7a')) {
    hostAbi = 'armeabi-v7a';
  } else if (hasArm64Support && !isProcess32Bit) {
    hostAbi = 'arm64-v8a';
  } else if (hasArmv7Support) {
    hostAbi = 'armeabi-v7a';
  } else if (detectedAbis.length > 0) {
    hostAbi = detectedAbis[0];
  } else {
    hostAbi = undefined;
  }
  const abiStatus: 'DETECTED' | 'UNKNOWN' = hostAbi ? 'DETECTED' : 'UNKNOWN';

  const wineState = componentStates['wine-arm64'];
  const box64State = componentStates['box64-dynarec'];
  const wine32State = componentStates['wine-arm32'];
  const box86State = componentStates['box86-dynarec'];
  const mesaArm64State = componentStates['mesa-turnip'] ?? componentStates['mesa-turnip-adreno'] ?? componentStates['mesa-fallback'];
  const mesaArmv7State = componentStates['mesa-fallback-armv7'] ?? componentStates['mesa-turnip-armv7'];

  const wineReady =
    verified.has('wine-arm64') ||
    (wineState?.status === 'INSTALLED' && wineState?.validationStatus === 'VALIDATED');
  const box64Ready =
    verified.has('box64-dynarec') ||
    (box64State?.status === 'INSTALLED' && box64State?.validationStatus === 'VALIDATED');
  const wine32Ready =
    verified.has('wine-arm32') ||
    (wine32State?.status === 'INSTALLED' && wine32State?.validationStatus === 'VALIDATED');
  const box86Ready =
    verified.has('box86-dynarec') ||
    (box86State?.status === 'INSTALLED' && box86State?.validationStatus === 'VALIDATED');
  const mesaReady =
    hostAbi === 'armeabi-v7a'
      ? verified.has('mesa-fallback-armv7') ||
        verified.has('mesa-turnip-armv7') ||
        (mesaArmv7State?.status === 'INSTALLED' && mesaArmv7State?.validationStatus === 'VALIDATED')
      : verified.has('mesa-turnip') ||
        verified.has('mesa-turnip-adreno') ||
        verified.has('mesa-fallback') ||
        (mesaArm64State?.status === 'INSTALLED' && mesaArm64State?.validationStatus === 'VALIDATED');

  const exeLauncherEnabled =
    Boolean(snapshot.exeLauncherEnabled) &&
    (hostAbi === 'armeabi-v7a'
      ? wine32Ready && box86Ready
      : hostAbi === 'arm64-v8a'
        ? wineReady && box64Ready
        : false);

  const reasons: string[] = [];
  if (abiStatus === 'UNKNOWN') {
    reasons.push(
      'UNKNOWN: ABI perangkat & proses aplikasi belum terbaca dari snapshot maupun Android Native Bridge. Lakukan pemeriksaan ulang ABI sebelum memilih runtime.'
    );
  } else if (hostAbi === 'armeabi-v7a') {
    if (snapshot.deviceStatus === 'DEVICE_UNSUPPORTED' && !wine32Ready) {
      reasons.push('Perangkat ARMv7 terdeteksi namun runtime Wine 32-bit (ELF32 EM_ARM) belum terverifikasi.');
    }
    if (!wine32Ready) {
      reasons.push('Komponen Wine 32-bit (wine-arm32) belum terpasang dan tervalidasi ELF32 EM_ARM.');
    }
    if (!box86Ready) {
      reasons.push('Komponen Box86 (box86-dynarec, opsional untuk translasi x86) belum terpasang dan tervalidasi ELF32 EM_ARM.');
    }
    if (!mesaReady) {
      reasons.push('Driver grafis Mesa fallback ARMv7 / Turnip ARMv7 belum tervalidasi.');
    }
  } else if (hostAbi === 'arm64-v8a') {
    if (snapshot.deviceStatus === 'DEVICE_UNSUPPORTED') {
      reasons.push('Perangkat ini belum memiliki runtime ARM64 yang terverifikasi.');
    }
    if (!wineReady) {
      reasons.push('Komponen Wine ARM64 belum terpasang dan tervalidasi.');
    }
    if (!box64Ready) {
      reasons.push('Komponen Box64 Dynarec belum tervalidasi untuk menerjemahkan EXE/MSI x86_64.');
    }
    if (!mesaReady) {
      reasons.push('Driver grafis Mesa/Vulkan ARM64 belum tervalidasi.');
    }
  } else {
    reasons.push(`ABI perangkat "${hostAbi}" tidak didukung untuk runtime Windows ARM64 maupun ARMv7.`);
  }
  if (missing.length > 0 && reasons.length === 0) {
    reasons.push(`Komponen wajib belum lengkap: ${missing.join(', ')}.`);
  }

  const msiexecReady =
    typeof snapshot.msiexecAvailable === 'boolean' ? snapshot.msiexecAvailable : undefined;
  const msiexecPath =
    typeof snapshot.msiexecPath === 'string' && snapshot.msiexecPath.trim()
      ? snapshot.msiexecPath.trim()
      : null;

  return {
    environment: 'android_native',
    wineReady,
    box64Ready,
    wine32Ready,
    box86Ready,
    box86Optional: hostAbi === 'armeabi-v7a',
    msiexecReady,
    msiexecPath,
    hostAbi,
    abiStatus,
    appProcessIs64Bit,
    mesaReady,
    exeLauncherEnabled,
    selectedGraphics: typeof snapshot.selectedGraphics === 'string' ? snapshot.selectedGraphics : null,
    lowMemoryMode: Boolean(snapshot.lowMemoryMode),
    missingRequired: missing,
    reasons,
  };
}

function buildCommandPreview(
  kind: WindowsPackageKind,
  arch: PeArchitecture,
  filePath: string
): string[] {
  const target = filePath || '<file>';
  switch (kind) {
    case 'MSI_INSTALLER':
      if (arch === 'ARM64') return ['bin/wine', 'msiexec', '/i', target];
      if (arch === 'X86') return ['bin/box86', 'bin/wine', 'msiexec', '/i', target];
      return ['bin/box64', 'bin/wine', 'msiexec', '/i', target];
    case 'BATCH_SCRIPT':
    case 'CMD_SCRIPT':
      return ['bin/box64', 'bin/wine', 'cmd', '/c', target];
    case 'EXE_INSTALLER':
    case 'EXE_PORTABLE':
      if (arch === 'ARM64') return ['bin/wine', target];
      if (arch === 'X86') return ['bin/box86', 'bin/wine', target];
      return ['bin/box64', 'bin/wine', target];
    default:
      return [];
  }
}

export function buildOpenWithOptions(
  isExecutable: boolean,
  isInstaller: boolean,
  runtime: WindowsRuntimeAvailability
): WindowsOpenWithOption[] {
  const canExecuteNow =
    isExecutable &&
    runtime.environment === 'android_native' &&
    (runtime.wineReady || Boolean(runtime.wine32Ready && runtime.box86Ready));
  return [
    {
      id: isInstaller ? 'wine_install' : 'wine_run',
      label: isInstaller ? 'Install dengan Wine Runtime' : 'Jalankan dengan Wine Runtime',
      description: canExecuteNow
        ? 'Eksekusi terisolasi melalui container Wine/Box64 terverifikasi.'
        : runtime.environment === 'web_preview'
          ? 'Memerlukan APK Android native dengan Wine/Box64 terpasang.'
          : 'Wine runtime belum siap — selesaikan instalasi di Runtime Manager.',
      enabled: canExecuteNow,
    },
    {
      id: 'runtime_manager',
      label: 'Buka Runtime & Components',
      description: 'Periksa status Wine ARM64, Box64 Dynarec, Mesa/Vulkan, dan validasi.',
      enabled: true,
    },
    {
      id: 'inspect_metadata',
      label: 'Inspeksi Header PE & Kompatibilitas',
      description: 'Lihat arsitektur biner, jenis installer, dan perintah eksekusi.',
      enabled: true,
    },
    {
      id: 'download_copy',
      label: 'Simpan / Unduh Salinan',
      description: 'Simpan berkas paket Windows ke penyimpanan perangkat.',
      enabled: true,
    },
  ];
}

export function inspectWindowsPackageBytes(
  fileName: string,
  sizeBytes: number,
  bytes: Uint8Array,
  filePath = fileName,
  runtimeOverride?: WindowsRuntimeAvailability
): WindowsPackageInspection {
  const runtime = runtimeOverride ?? probeWindowsRuntimeAvailability();
  const ext = getWindowsExtension(fileName);
  const rawExt = fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? '' : '';
  let appTitle = deriveAppTitle(fileName);
  const versionLabel = deriveVersionGuess(fileName);
  const blockers: string[] = [];
  const alternatives: string[] = [];
  let blockCode: WindowsBlockCode = 'NONE';
  let extensionMismatchNote: string | undefined;

  // Detect real format from binary header FIRST so we never misclassify solely by filename/extension.
  const isOleHeader = hasOleCfbMagic(bytes);
  const isMzHeader = hasMzHeader(bytes);
  const effectiveExt: WindowsPackageExtension | null = isOleHeader
    ? 'msi'
    : isMzHeader
      ? 'exe'
      : ext;

  if (isOleHeader && ext !== 'msi') {
    extensionMismatchNote = `Ekstensi berkas '.${rawExt || '(tanpa ekstensi)'}', tetapi header biner terdeteksi sebagai OLE Compound File (Windows Installer MSI).`;
  } else if (isMzHeader && ext !== 'exe') {
    extensionMismatchNote = `Ekstensi berkas '.${rawExt || '(tanpa ekstensi)'}', tetapi header biner terdeteksi sebagai executable Windows PE (MZ/PE).`;
  }

  if (!effectiveExt) {
    return {
      fileName,
      filePath,
      extension: rawExt,
      sizeBytes,
      kind: 'UNSUPPORTED',
      kindLabel: 'Format Tidak Didukung',
      installerFamily: 'UNKNOWN',
      installerFamilyLabel: 'Bukan paket Windows',
      isInstaller: false,
      isPortable: false,
      isExecutable: false,
      pe: null,
      msi: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      appTitle,
      publisherLabel: 'Tidak terdeteksi',
      versionLabel,
      description: 'Ekstensi dan header biner berkas bukan EXE (MZ/PE), MSI (OLE CFB), BAT, atau CMD.',
      commandPreview: [],
      compatibilityVerdict: 'UNSUPPORTED',
      compatibilityLabel: 'Format Tidak Didukung',
      blockCode: 'INVALID_FORMAT',
      blockers: [
        `Berkas '${fileName}' bukan paket Windows yang dikenali (.exe MZ/PE, .msi OLE CFB, .bat, atau .cmd).`,
      ],
      alternatives: ['Pilih berkas aplikasi atau installer Windows (.exe, .msi, .bat, .cmd) yang valid.'],
      runtime,
      openWithOptions: buildOpenWithOptions(false, false, runtime),
    };
  }

  let kind: WindowsPackageKind = 'UNSUPPORTED';
  let kindLabel = 'Tidak Didukung';
  let installerFamily: WindowsInstallerFamily = 'UNKNOWN';
  let installerFamilyLabel = 'Tidak diketahui';
  let isInstaller = false;
  let isPortable = false;
  let isExecutable = false;
  let pe: PeInspectionResult | null = null;
  let msi: MsiInspectionResult | null = null;
  let architecture: PeArchitecture = 'UNKNOWN';
  let architectureLabel = 'Tidak diketahui';
  let publisherLabel = 'Aplikasi Windows';
  let description = '';

  if (effectiveExt === 'msi') {
    msi = inspectMsiBytes(bytes);
    installerFamily = 'MSI_OLE';
    if (!msi.isValidOleMagic || !msi.isValidCfbStructure) {
      kind = 'UNSUPPORTED';
      kindLabel = 'MSI Tidak Valid';
      installerFamilyLabel = 'Header MSI rusak / tidak valid';
      blockCode = 'CORRUPT_HEADER';
      description =
        msi.errorMessage ||
        'Berkas berakhiran .msi tetapi header/struktur OLE Compound File (D0 CF 11 E0) tidak valid.';
      blockers.push(description);
      alternatives.push(
        'Pastikan unduhan selesai 100% dan unduh ulang installer .msi yang utuh dari penerbit resmi.'
      );
    } else {
      kind = 'MSI_INSTALLER';
      kindLabel = 'MSI Installer';
      installerFamilyLabel = msi.cfbMajorVersion
        ? `Microsoft Installer (OLE CFB v${msi.cfbMajorVersion})`
        : 'Microsoft Installer (OLE CFB)';
      isInstaller = true;
      isExecutable = true;
      architecture = msi.architecture;
      architectureLabel = msi.architectureLabel;
      if (msi.title) appTitle = msi.title;
      publisherLabel = msi.author || 'Microsoft Installer Package';
      description = msi.templateRaw
        ? `Paket instalasi Windows (.msi) dengan platform '${msi.templateRaw}' (${msi.architectureLabel}). Dijalankan melalui Windows Installer (msiexec /i) pada runtime Wine.`
        : msi.structureVerified
          ? 'Paket instalasi Windows (.msi) valid (OLE CFB). Metadata PID_TEMPLATE tidak tercantum sehingga arsitektur perlu dipastikan saat eksekusi msiexec.'
          : 'Header OLE Compound File (.msi) cocok, tetapi struktur penuh belum terbaca seluruhnya sehingga arsitektur belum terdeteksi.';

      if (msi.isIa64) {
        isExecutable = false;
        blockCode = 'ARCH_UNSUPPORTED';
        blockers.push(
          'Paket MSI menarget arsitektur IA64 (Itanium) yang tidak didukung oleh Wine Android maupun Box64/Box86.'
        );
        alternatives.push('Gunakan varian x64 (x86_64), ARM64, atau x86 dari installer tersebut.');
      } else if (msi.architecture === 'X86') {
        const hasArmv7Box86 = Boolean(runtime.wine32Ready && runtime.box86Ready);
        if (!hasArmv7Box86) {
          isExecutable = false;
          blockCode = 'ARCH_UNSUPPORTED';
          blockers.push(
            runtime.environment === 'web_preview'
              ? 'MSI x86 (32-bit) terdeteksi. Sesi Web Preview tidak memiliki runtime Box86 + Wine 32-bit maupun msiexec.'
              : runtime.hostAbi === 'armeabi-v7a'
                ? 'MSI x86 (32-bit) terdeteksi, namun runtime Box86 (box86-dynarec) + Wine 32-bit (wine-arm32) belum terpasang/terverifikasi di perangkat ARMv7.'
                : 'MSI x86 (32-bit) membutuhkan Wine WoW64 atau Box86 + Wine 32-bit (ARMv7) yang belum tersedia pada runtime saat ini.'
          );
          alternatives.push(
            runtime.hostAbi === 'armeabi-v7a'
              ? 'Pasang paket wine-arm32 dan box86-dynarec (ELF32 EM_ARM) beserta msiexec melalui Runtime Manager.'
              : 'Gunakan varian installer x64 (x86_64) atau ARM64, atau jalankan pada perangkat ARMv7 setelah Box86 + Wine 32-bit tersedia.'
          );
        }
      }
    }
  } else if (effectiveExt === 'bat' || effectiveExt === 'cmd') {
    if (!isLikelyTextScript(bytes)) {
      kind = 'UNSUPPORTED';
      kindLabel = `Skrip .${effectiveExt.toUpperCase()} Tidak Valid`;
      installerFamily = 'UNKNOWN';
      installerFamilyLabel = 'Konten biner tidak sesuai';
      blockCode = 'INVALID_FORMAT';
      description = `Berkas berakhiran .${effectiveExt} berisi data biner (byte NUL), bukan skrip teks Windows Command.`;
      blockers.push(
        `File .${effectiveExt} bukan skrip teks yang valid dan tidak menyerupai executable PE maupun paket MSI.`
      );
      alternatives.push(
        'Periksa kembali isi berkas atau pastikan ekstensi sesuai format sebenarnya (.exe / .msi / .bat / .cmd).'
      );
    } else {
      kind = effectiveExt === 'bat' ? 'BATCH_SCRIPT' : 'CMD_SCRIPT';
      kindLabel = effectiveExt === 'bat' ? 'Skrip Batch (.bat)' : 'Skrip Command (.cmd)';
      installerFamily = 'SCRIPT';
      installerFamilyLabel = 'Windows Command Script';
      isPortable = true;
      isExecutable = true;
      architecture = 'X86_64';
      architectureLabel = 'Wine cmd.exe';
      publisherLabel = 'Skrip Windows';
      description = `Skrip perintah Windows (.${effectiveExt}) yang dijalankan melalui Wine cmd /c tanpa interpolasi shell Android.`;
    }
  } else {
    // PE Executable (.exe or header-detected MZ/PE)
    pe = inspectPeBytes(bytes, fileName);
    architecture = pe.architecture;
    architectureLabel = pe.architectureLabel;
    if (!pe.isValidPe) {
      kind = 'UNSUPPORTED';
      kindLabel = 'EXE Tidak Valid';
      installerFamily = 'UNKNOWN';
      installerFamilyLabel = 'Header PE rusak';
      blockCode = 'CORRUPT_HEADER';
      description = pe.errorMessage || 'Header MZ/PE Windows tidak ditemukan pada berkas ini.';
      blockers.push(pe.errorMessage || 'Berkas .exe bukan executable Windows PE yang valid.');
      alternatives.push('Pastikan berkas selesai diunduh, tidak korup, dan bukan format arsip/dokumen lain.');
    } else if (pe.isDll) {
      kind = 'DLL_LIBRARY';
      kindLabel = 'Library DLL';
      installerFamily = 'UNKNOWN';
      installerFamilyLabel = 'Dynamic Link Library';
      blockCode = 'DLL_NOT_EXECUTABLE';
      description = 'Berkas ini adalah library dinamis (DLL), bukan aplikasi yang dapat dijalankan langsung.';
      blockers.push('Library DLL tidak memiliki titik masuk aplikasi mandiri untuk dijalankan.');
      alternatives.push('Gunakan file .exe utama dari aplikasi terkait.');
    } else {
      const detected = detectExeInstallerFamily(fileName, bytes);
      installerFamily = detected.family;
      installerFamilyLabel = detected.label;
      isInstaller = detected.isInstaller;
      isPortable = !detected.isInstaller;
      isExecutable = true;
      kind = isInstaller ? 'EXE_INSTALLER' : 'EXE_PORTABLE';
      kindLabel = isInstaller ? 'Installer EXE' : 'EXE Portable';
      publisherLabel =
        detected.family === 'NSIS'
          ? 'Nullsoft Scriptable Install System'
          : detected.family === 'INNO_SETUP'
            ? 'Inno Setup Package'
            : detected.family === 'WIX'
              ? 'WiX Toolset Bundle'
              : detected.family === 'INSTALLSHIELD'
                ? 'InstallShield Package'
                : `Windows ${pe.formatLabel} · ${pe.subsystemLabel}`;
      description = isInstaller
        ? detected.family === 'NSIS'
          ? `Installer NSIS (${pe.formatLabel} ${pe.architectureLabel}) terdeteksi. Kompatibilitas tidak otomatis dijamin dan bergantung pada dukungan Wine/translator untuk arsitektur PE ini.`
          : `Paket installer Windows (${pe.formatLabel} ${pe.architectureLabel}) yang terdeteksi sebagai ${detected.label}. Membutuhkan Wine/translator aktif untuk instalasi nyata.`
        : `Aplikasi Windows portable (${pe.formatLabel} ${pe.architectureLabel}, ${pe.subsystemLabel}) yang dapat dijalankan langsung melalui Wine container tanpa wizard instalasi.`;

      if (pe.architecture === 'ARM32') {
        isExecutable = false;
        blockCode = 'UNSUPPORTED_PE_ARCHITECTURE';
        blockers.push('EXE PE32 ARM32 (Thumb-2) belum didukung oleh runtime Wine/Box86 Android saat ini.');
        alternatives.push('Gunakan varian x86_64 (ARM64) atau x86 32-bit (ARMv7) dari aplikasi tersebut.');
      } else if (runtime.hostAbi === 'armeabi-v7a' && (pe.architecture === 'X86_64' || pe.architecture === 'ARM64')) {
        isExecutable = false;
        blockCode = 'UNSUPPORTED_PE_ARCHITECTURE';
        blockers.push(
          `Perangkat ARMv7 (32-bit) tidak mendukung EXE ${pe.architectureLabel}. Gunakan varian PE32 x86 (32-bit) atau jalankan di perangkat arm64-v8a.`
        );
        alternatives.push('Pilih installer x86 32-bit (PE32) atau gunakan perangkat Android ARM64.');
      } else if (pe.architecture === 'X86') {
        const hasArmv7Box86 = Boolean(runtime.wine32Ready && runtime.box86Ready);
        if (!hasArmv7Box86) {
          isExecutable = false;
          blockCode = 'ARCH_UNSUPPORTED';
          blockers.push(
            runtime.hostAbi === 'armeabi-v7a'
              ? 'EXE x86 32-bit terdeteksi, namun runtime Box86 (box86-dynarec) + Wine 32-bit (wine-arm32) belum terpasang/terverifikasi di perangkat ARMv7.'
              : 'EXE x86 (32-bit) membutuhkan Box86 + Wine 32-bit (ARMv7) atau WoW64 yang belum tersedia/terverifikasi pada build saat ini.'
          );
          alternatives.push(
            runtime.hostAbi === 'armeabi-v7a'
              ? 'Pasang paket wine-arm32 dan box86-dynarec (ELF32 EM_ARM) terverifikasi melalui Runtime Settings.'
              : 'Gunakan varian 64-bit (x86_64) / ARM64 dari aplikasi ini, atau perangkat ARMv7 setelah runtime Box86 + Wine 32-bit dirilis.'
          );
        }
      } else if (pe.architecture === 'UNKNOWN') {
        isExecutable = false;
        blockCode = 'ARCH_UNSUPPORTED';
        blockers.push(`Arsitektur PE (${pe.machineHex}) belum didukung oleh runtime compatibility layer.`);
        alternatives.push('Gunakan build x86_64, x86 32-bit (ARMv7 Box86), atau ARM64.');
      }
    }
  }

  const commandPreview = buildCommandPreview(kind, architecture, filePath);

  let compatibilityVerdict: WindowsCompatibilityVerdict = 'READY';
  let compatibilityLabel = 'Siap Dijalankan';

  if (blockers.length > 0) {
    compatibilityVerdict = 'UNSUPPORTED';
    compatibilityLabel =
      blockCode === 'ARCH_UNSUPPORTED'
        ? `Arsitektur ${architecture === 'X86' ? 'x86 32-bit' : 'Ini'} Belum Didukung`
        : blockCode === 'CORRUPT_HEADER'
          ? 'Header File Tidak Valid'
          : blockCode === 'DLL_NOT_EXECUTABLE'
            ? 'Library DLL (Tidak Dapat Dijalankan)'
            : 'Tidak Kompatibel';
  } else if (runtime.environment === 'web_preview') {
    compatibilityVerdict = 'WEB_PREVIEW';
    blockCode = 'WEB_PREVIEW';
    compatibilityLabel =
      kind === 'MSI_INSTALLER'
        ? 'MSI Valid · Butuh APK Android + msiexec'
        : 'Butuh APK Android + Wine';
    blockers.push(...runtime.reasons);
    alternatives.push(
      kind === 'MSI_INSTALLER'
        ? 'Bangun & instal APK NEXORA Android, lalu pasang runtime Wine lengkap yang menyediakan msiexec.'
        : 'Bangun & instal APK NEXORA ARM64, lalu pasang Wine/Box64 di Runtime Manager.'
    );
  } else if (architecture === 'X86') {
    if (!runtime.wine32Ready || !runtime.box86Ready) {
      compatibilityVerdict = 'NEEDS_RUNTIME';
      blockCode = 'MISSING_RUNTIME';
      compatibilityLabel = 'Box86 / Wine 32-bit Belum Siap';
      if (!runtime.wine32Ready) {
        blockers.push('Binary Wine 32-bit (wine-arm32) belum terpasang dan terverifikasi.');
      }
      if (!runtime.box86Ready) {
        blockers.push('Binary Box86 (box86-dynarec) diperlukan untuk x86 32-bit di ARMv7 namun belum tervalidasi.');
      }
      alternatives.push('Buka Settings → Runtime & Components untuk memeriksa status Box86 & Wine 32-bit.');
    } else if (kind === 'MSI_INSTALLER' && runtime.msiexecReady === false) {
      compatibilityVerdict = 'MSIEXEC_UNAVAILABLE';
      blockCode = 'MSIEXEC_UNAVAILABLE';
      compatibilityLabel = 'Fitur msiexec Belum Tersedia';
      isExecutable = false;
      blockers.push(
        'File MSI x86 (32-bit) valid, namun fitur Windows Installer (msiexec) belum tersedia pada runtime Wine 32-bit yang terpasang.'
      );
      alternatives.push(
        'Perbarui paket Wine 32-bit agar menyertakan msiexec.exe.',
        'Gunakan installer .EXE dari aplikasi yang sama bila tersedia.'
      );
    }
  } else {
    const needsBox64 = architecture !== 'ARM64';
    if (!runtime.wineReady || (needsBox64 && !runtime.box64Ready)) {
      compatibilityVerdict = 'NEEDS_RUNTIME';
      blockCode = 'MISSING_RUNTIME';
      compatibilityLabel =
        kind === 'MSI_INSTALLER' ? 'MSI Valid · Runtime Wine Belum Siap' : 'Runtime Belum Siap';
      if (!runtime.wineReady) {
        blockers.push('Binary Wine ARM64 belum terpasang dan terverifikasi.');
      }
      if (needsBox64 && !runtime.box64Ready) {
        blockers.push('Binary Box64 Dynarec diperlukan untuk arsitektur x86_64 namun belum tervalidasi.');
      }
      alternatives.push('Buka Settings → Runtime & Components untuk memasang dan memvalidasi Wine/Box64.');
    } else if (kind === 'MSI_INSTALLER' && runtime.msiexecReady === false) {
      compatibilityVerdict = 'MSIEXEC_UNAVAILABLE';
      blockCode = 'MSIEXEC_UNAVAILABLE';
      compatibilityLabel = 'Fitur msiexec Belum Tersedia';
      isExecutable = false;
      blockers.push(
        'File MSI valid, namun fitur Windows Installer (msiexec) belum tersedia pada runtime Wine yang terpasang.'
      );
      alternatives.push(
        'Pasang atau perbarui paket Wine lengkap yang menyertakan msiexec.exe melalui Runtime Manager.',
        'Gunakan installer .EXE dari aplikasi yang sama jika tersedia.'
      );
    }
  }

  return {
    fileName,
    filePath,
    extension: effectiveExt,
    sizeBytes,
    kind,
    kindLabel,
    installerFamily,
    installerFamilyLabel,
    isInstaller,
    isPortable,
    isExecutable,
    pe,
    msi,
    architecture,
    architectureLabel,
    appTitle,
    publisherLabel,
    versionLabel,
    description,
    commandPreview,
    compatibilityVerdict,
    compatibilityLabel,
    blockCode,
    extensionMismatchNote,
    blockers,
    alternatives,
    runtime,
    openWithOptions: buildOpenWithOptions(
      isExecutable && compatibilityVerdict !== 'MSIEXEC_UNAVAILABLE',
      isInstaller,
      runtime
    ),
  };
}

export async function inspectWindowsPackageFile(
  file: File,
  filePath?: string
): Promise<WindowsPackageInspection> {
  const slice = file.slice(0, Math.min(file.size, INSPECT_HEAD_BYTES));
  const buffer = await slice.arrayBuffer();
  const inspection = inspectWindowsPackageBytes(
    file.name,
    file.size,
    new Uint8Array(buffer),
    filePath || file.name
  );
  return {
    ...inspection,
    fileRef: file,
  };
}

export function decodeDataUrlHeadBytes(dataUrl: string, maxBytes = INSPECT_HEAD_BYTES): Uint8Array {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new Uint8Array(0);
  const meta = dataUrl.slice(0, comma);
  const body = dataUrl.slice(comma + 1);
  if (!/;base64$/i.test(meta)) {
    const encoder = new TextEncoder();
    return encoder.encode(decodeURIComponent(body)).slice(0, maxBytes);
  }
  // Base64 encodes 3 bytes per 4 chars
  const maxChars = Math.ceil(maxBytes / 3) * 4;
  const chunk = body.slice(0, maxChars);
  try {
    const binary = atob(chunk);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  } catch {
    return new Uint8Array(0);
  }
}

export function loadInstalledWindowsApps(): InstalledWindowsApp[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(INSTALLED_WINDOWS_APPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is InstalledWindowsApp =>
        Boolean(
          item &&
            typeof item.id === 'string' &&
            typeof item.name === 'string' &&
            typeof item.installPath === 'string' &&
            item.verifiedByRuntime === true
        )
    );
  } catch {
    return [];
  }
}

export function saveInstalledWindowsApps(apps: InstalledWindowsApp[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(INSTALLED_WINDOWS_APPS_STORAGE_KEY, JSON.stringify(apps));
  } catch {
    // ignore storage quota errors
  }
}

export function registerInstalledWindowsApp(
  inspection: WindowsPackageInspection,
  installPath: string,
  containerId = 'default'
): InstalledWindowsApp {
  const id = `win-${inspection.appTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'app'}-${Date.now().toString(36)}`;
  const entry: InstalledWindowsApp = {
    id,
    name: inspection.appTitle,
    publisher: inspection.publisherLabel,
    version: inspection.versionLabel,
    fileName: inspection.fileName,
    sourcePath: inspection.filePath,
    installPath,
    kind: inspection.kind,
    architecture: inspection.architecture,
    containerId,
    installedAtIso: new Date().toISOString(),
    verifiedByRuntime: true,
  };
  const existing = loadInstalledWindowsApps().filter(
    (app) => app.sourcePath !== entry.sourcePath && app.installPath !== entry.installPath
  );
  saveInstalledWindowsApps([entry, ...existing]);
  return entry;
}

export function removeInstalledWindowsApp(appId: string): InstalledWindowsApp[] {
  const next = loadInstalledWindowsApps().filter((a) => a.id !== appId);
  saveInstalledWindowsApps(next);
  return next;
}

export function markInstalledWindowsAppLaunched(appId: string): InstalledWindowsApp[] {
  const now = new Date().toISOString();
  const next = loadInstalledWindowsApps().map((a) =>
    a.id === appId ? { ...a, lastLaunchedAtIso: now } : a
  );
  saveInstalledWindowsApps(next);
  return next;
}

export function createInstallId(): string {
  return `wininst-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Executes a Windows package honestly through the native Android Wine/Box64 bridge.
 * Never fakes progress, never pretends installation succeeded when runtime is missing.
 */
export function executeWindowsPackageViaBridge(
  inspection: WindowsPackageInspection,
  mode: WindowsInstallMode,
  installId: string
): WindowsInstallEvent {
  const startedAtMs = Date.now();
  const baseLogs: string[] = [
    `[${new Date(startedAtMs).toLocaleTimeString('id-ID')}] Format terdeteksi: ${inspection.kindLabel} (${inspection.installerFamilyLabel})`,
    `[${new Date(startedAtMs).toLocaleTimeString('id-ID')}] Arsitektur PE: ${inspection.architectureLabel} | Ukuran: ${inspection.sizeBytes} byte`,
    `[${new Date(startedAtMs).toLocaleTimeString('id-ID')}] Sumber: ${inspection.sourceUri || inspection.filePath}`,
    `[${new Date(startedAtMs).toLocaleTimeString('id-ID')}] Path Staging: ${inspection.stagedPath || '(belum disalin)'}`,
  ];

  if (!hasSafeWindowsPackagePath(inspection.filePath)) {
    return {
      installId,
      status: 'blocked',
      blockCode: 'PATH_UNSAFE',
      phaseLabel: 'Path Tidak Aman',
      message: 'Path berkas tidak valid atau mengandung karakter terlarang.',
      logs: [...baseLogs, 'BLOCKED: Path gagal validasi keamanan.'],
      errorReasons: ['Path berkas kosong, mengandung NUL byte, atau traversal direktori (..).'],
      alternatives: ['Pilih ulang berkas langsung dari File Explorer.'],
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  if (inspection.compatibilityVerdict === 'MSIEXEC_UNAVAILABLE') {
    return {
      installId,
      status: 'blocked',
      blockCode: 'MSIEXEC_UNAVAILABLE',
      phaseLabel: 'Fitur msiexec Belum Tersedia',
      message:
        inspection.blockers[0] ||
        'Runtime Wine saat ini belum menyediakan komponen Windows Installer (msiexec).',
      logs: [...baseLogs, ...inspection.blockers.map((b) => `UNAVAILABLE: ${b}`)],
      errorReasons: inspection.blockers,
      alternatives: inspection.alternatives,
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  if (inspection.compatibilityVerdict === 'UNSUPPORTED') {
    const phaseLabel =
      inspection.blockCode === 'ARCH_UNSUPPORTED'
        ? 'Arsitektur Tidak Didukung'
        : inspection.blockCode === 'CORRUPT_HEADER'
          ? 'Header File Tidak Valid'
          : inspection.blockCode === 'DLL_NOT_EXECUTABLE'
            ? 'Library DLL (Bukan Aplikasi)'
            : 'Format Tidak Didukung';
    return {
      installId,
      status: 'blocked',
      blockCode: inspection.blockCode,
      phaseLabel,
      message: inspection.blockers[0] || 'Berkas tidak didukung oleh Windows Compatibility Layer.',
      logs: [...baseLogs, ...inspection.blockers.map((b) => `BLOCKED: ${b}`)],
      errorReasons: inspection.blockers,
      alternatives: inspection.alternatives,
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (!bridge) {
    return {
      installId,
      status: 'blocked',
      blockCode: 'WEB_PREVIEW',
      phaseLabel:
        inspection.kind === 'MSI_INSTALLER'
          ? 'Fitur msiexec Belum Tersedia (Web Preview)'
          : 'Runtime Native Tidak Tersedia',
      message:
        inspection.kind === 'MSI_INSTALLER'
          ? 'File MSI valid, namun instalasi MSI memerlukan APK NEXORA Android dengan Wine dan msiexec terpasang.'
          : 'Instalasi & eksekusi EXE/MSI memerlukan APK NEXORA Android dengan Wine/Box64 terpasang.',
      logs: [
        ...baseLogs,
        'ENV: Web Preview (tidak ada NexoraAndroidBridge / Wine binary).',
        'Tidak ada instalasi palsu atau simulasi yang dijalankan.',
      ],
      errorReasons: inspection.blockers,
      alternatives: inspection.alternatives,
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  const targetPackageRef = inspection.stagedPath || inspection.sourceUri || inspection.filePath;
  const runner =
    typeof bridge.installWindowsPackageJson === 'function'
      ? () => bridge.installWindowsPackageJson!(targetPackageRef, installId, mode)
      : typeof bridge.launchWindowsExe === 'function'
        ? () => bridge.launchWindowsExe!(targetPackageRef)
        : null;

  if (!runner) {
    return {
      installId,
      status: 'blocked',
      phaseLabel: 'Bridge Lama',
      message: 'Versi APK Android saat ini belum mengekspos handler Windows Installer.',
      logs: [...baseLogs, 'BLOCKED: installWindowsPackageJson & launchWindowsExe tidak ditemukan.'],
      errorReasons: ['APK NEXORA perlu diperbarui ke build terbaru yang menyertakan Windows Installer bridge.'],
      alternatives: ['Bangun ulang APK Android melalui GitHub Actions terbaru.'],
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  let raw = '';
  try {
    raw = runner();
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Kesalahan bridge native tidak diketahui.';
    return {
      installId,
      status: 'failed',
      phaseLabel: 'Kesalahan Bridge Native',
      message: msg,
      logs: [...baseLogs, `ERROR: ${msg}`],
      errorReasons: [msg],
      alternatives: ['Periksa log aplikasi di Runtime Manager.'],
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  try {
    const parsed = JSON.parse(raw) as {
      status?: string;
      blockCode?: string;
      pid?: number;
      exitCode?: number;
      logs?: string[];
      reasons?: string[];
      alternatives?: string[];
      installPath?: string;
      containerId?: string;
      guestArch?: string;
      message?: string;
    };
    const nativeLogs = Array.isArray(parsed.logs)
      ? parsed.logs.filter((l): l is string => typeof l === 'string')
      : [];
    const logs = [...baseLogs, ...nativeLogs];
    const reasons = Array.isArray(parsed.reasons)
      ? parsed.reasons.filter((r): r is string => typeof r === 'string')
      : [];
    const alts = Array.isArray(parsed.alternatives)
      ? parsed.alternatives.filter((a): a is string => typeof a === 'string')
      : [];

    if (parsed.status === 'installed' || parsed.status === 'succeeded') {
      const targetPath = parsed.installPath || inspection.filePath;
      const installedApp = registerInstalledWindowsApp(
        inspection,
        targetPath,
        parsed.containerId || 'default'
      );
      return {
        installId,
        status: 'succeeded',
        phaseLabel: mode === 'install' ? 'Instalasi Selesai' : 'Selesai Dijalankan',
        message: parsed.message || `${inspection.appTitle} selesai diproses oleh Wine runtime.`,
        exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : 0,
        pid: typeof parsed.pid === 'number' ? parsed.pid : null,
        logs,
        errorReasons: [],
        alternatives: [],
        installedApp,
        startedAtMs,
        finishedAtMs: Date.now(),
      };
    }

    if (parsed.status === 'launched' || parsed.status === 'running') {
      return {
        installId,
        status: 'running',
        phaseLabel: mode === 'install' ? 'Menjalankan Installer...' : 'Aplikasi Berjalan...',
        message:
          parsed.message ||
          `${inspection.appTitle} berjalan melalui Wine${parsed.pid && parsed.pid > 0 ? ` (PID ${parsed.pid})` : ''}.`,
        pid: typeof parsed.pid === 'number' ? parsed.pid : null,
        exitCode: null,
        logs,
        errorReasons: [],
        alternatives: [],
        startedAtMs,
        finishedAtMs: null,
      };
    }

    if (parsed.status === 'cancelled') {
      return {
        installId,
        status: 'cancelled',
        phaseLabel: 'Dibatalkan',
        message: parsed.message || 'Proses instalasi dibatalkan oleh pengguna.',
        exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : null,
        logs,
        errorReasons: reasons,
        alternatives: alts,
        startedAtMs,
        finishedAtMs: Date.now(),
      };
    }

    if (parsed.status === 'failed') {
      const failedCode = parsed.blockCode ? mapRawBlockCode(parsed.blockCode, reasons) : 'WINE_EXECUTION_FAILED';
      const failedPhase =
        failedCode === 'UNSUPPORTED_PE_ARCHITECTURE'
          ? 'Arsitektur PE Tidak Didukung'
          : failedCode === 'WINE_RUNTIME_MISSING'
            ? 'Runtime Wine / Translator Belum Siap'
            : failedCode === 'FILE_NOT_FOUND'
              ? 'File tidak ditemukan.'
              : 'Proses Wine Gagal';
      return {
        installId,
        status: 'failed',
        blockCode: failedCode,
        phaseLabel: failedPhase,
        message: parsed.message || reasons[0] || defaultMessageForBlockCode(failedCode),
        exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : -1,
        logs,
        errorReasons: reasons.length > 0 ? reasons : ['Proses keluar dengan error.'],
        alternatives: alts.length > 0 ? alts : defaultAlternativesForBlockCode(failedCode),
        startedAtMs,
        finishedAtMs: Date.now(),
      };
    }

    const resolvedBlockCode: WindowsBlockCode = mapRawBlockCode(parsed.blockCode, reasons);

    const specificPhaseLabel = (() => {
      switch (resolvedBlockCode) {
        case 'MSIEXEC_UNAVAILABLE':
          return 'Fitur msiexec Belum Tersedia';
        case 'MISSING_RUNTIME':
        case 'WINE_RUNTIME_MISSING':
          return 'Runtime Wine / Translator Belum Siap';
        case 'WINE_EXECUTION_FAILED':
          return 'Proses Wine Gagal';
        case 'ARCH_UNSUPPORTED':
        case 'UNSUPPORTED_PE_ARCHITECTURE':
          return 'Arsitektur PE Tidak Didukung';
        case 'FILE_ACCESS_DENIED':
          return 'Akses file ditolak.';
        case 'FILE_COPY_FAILED':
          return 'Gagal menyalin file ke direktori internal.';
        case 'FILE_NOT_FOUND':
          return 'File tidak ditemukan.';
        case 'INVALID_EXE':
          return 'File EXE Tidak Valid';
        case 'INSUFFICIENT_STORAGE':
          return 'Penyimpanan tidak cukup.';
        case 'PATH_UNSAFE':
          return 'Lokasi File Tidak Diizinkan';
        case 'INVALID_FORMAT':
          return 'Format File Tidak Didukung';
        case 'CORRUPT_HEADER':
          return 'Header File Tidak Valid';
        case 'DLL_NOT_EXECUTABLE':
          return 'Library DLL (Tidak Dapat Dijalankan)';
        default:
          return 'Instalasi Belum Dapat Dijalankan';
      }
    })();

    return {
      installId,
      status: 'blocked',
      blockCode: resolvedBlockCode,
      phaseLabel: specificPhaseLabel,
      message:
        reasons[0] || defaultMessageForBlockCode(resolvedBlockCode),
      logs,
      errorReasons:
        reasons.length > 0
          ? reasons
          : [defaultMessageForBlockCode(resolvedBlockCode)],
      alternatives:
        alts.length > 0
          ? alts
          : defaultAlternativesForBlockCode(resolvedBlockCode),
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  } catch {
    return {
      installId,
      status: 'failed',
      phaseLabel: 'Respons Bridge Tidak Valid',
      message: 'Respons JSON dari runtime native tidak dapat diuraikan.',
      logs: [...baseLogs, `RAW: ${raw.slice(0, 240)}`],
      errorReasons: ['Respons native tidak berformat JSON yang valid.'],
      alternatives: ['Periksa log Runtime Manager.'],
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }
}

export function startWindowsPackageInstallAsyncViaBridge(
  inspection: WindowsPackageInspection,
  mode: WindowsInstallMode,
  installId: string
): { started: boolean; reason?: string } {
  const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
  if (!bridge || typeof bridge.startWindowsInstallAsync !== 'function') {
    return { started: false, reason: 'unavailable' };
  }
  const targetRef = inspection.stagedPath || inspection.sourceUri || inspection.filePath;
  if (!hasSafeWindowsPackagePath(targetRef)) {
    return { started: false, reason: 'unsafe_path' };
  }
  try {
    const ok = Boolean(bridge.startWindowsInstallAsync(targetRef, installId, mode));
    return ok ? { started: true } : { started: false, reason: 'executor_rejected' };
  } catch {
    return { started: false, reason: 'bridge_error' };
  }
}

export function cancelSafStagingViaBridge(ref: string): boolean {
  if (typeof window === 'undefined' || !window.NexoraAndroidBridge?.cancelSafStaging) {
    return false;
  }
  try {
    return Boolean(window.NexoraAndroidBridge.cancelSafStaging(ref));
  } catch {
    return false;
  }
}

export function cancelWindowsPackageExecution(installId: string): boolean {
  if (typeof window === 'undefined' || !window.NexoraAndroidBridge?.cancelWindowsInstall) {
    return false;
  }
  try {
    return Boolean(window.NexoraAndroidBridge.cancelWindowsInstall(installId));
  } catch {
    return false;
  }
}

export interface RetryRevalidationResult {
  ok: boolean;
  needsRepick: boolean;
  clearStaleStagedPath: boolean;
  blockCode?: WindowsBlockCode;
  userMessage: string;
  logs: string[];
  runtimeReady: boolean;
  runtimeStatusLabel: string;
}

/**
 * Real Retry re-validation pipeline:
 * 1) Re-checks file extension, size > 0, and safe path rules.
 * 2) Re-checks Android SAF permission if the file originated from a content:// URI.
 * 3) Re-probes live Wine Runtime availability (never executes if runtime is missing).
 * 4) Flags stale/revoked URIs so the caller never reuses an invalid path or URI.
 */
export function revalidateWindowsInstallAttempt(
  inspection: WindowsPackageInspection
): RetryRevalidationResult {
  const logs: string[] = [];
  const runtime = probeWindowsRuntimeAvailability();
  const runtimeReady = (runtime.wineReady && runtime.box64Ready) || Boolean(runtime.wine32Ready && runtime.box86Ready);
  const runtimeStatusLabel = runtimeReady
    ? 'Wine Runtime siap'
    : runtime.environment === 'web_preview'
      ? 'Memerlukan APK Android dengan Wine Runtime'
      : 'Wine Runtime belum terpasang';

  // 1. Validate extension & non-empty file size
  if (!isWindowsExecutableFileName(inspection.fileName)) {
    logs.push(`[RETRY] INVALID_FORMAT: Ekstensi file tidak didukung (${inspection.fileName}).`);
    return {
      ok: false,
      needsRepick: true,
      clearStaleStagedPath: true,
      blockCode: 'INVALID_FORMAT',
      userMessage: 'Format file tidak didukung. Silakan pilih file .exe atau .msi yang valid.',
      logs,
      runtimeReady,
      runtimeStatusLabel,
    };
  }
  if (!Number.isFinite(inspection.sizeBytes) || inspection.sizeBytes <= 0) {
    logs.push(`[RETRY] INVALID_EXE: Ukuran file ${inspection.sizeBytes} byte (kosong/tidak terbaca).`);
    return {
      ok: false,
      needsRepick: true,
      clearStaleStagedPath: true,
      blockCode: 'INVALID_EXE',
      userMessage: 'File tidak dapat dibaca atau berukuran kosong (0 byte). Pilih ulang file melalui tombol Pilih File.',
      logs,
      runtimeReady,
      runtimeStatusLabel,
    };
  }

  // 2. Re-check SAF permission when Android native bridge is available
  const safCaps = getNativeSafBridgeCapabilities();
  const hasContentUri = Boolean(inspection.sourceUri && inspection.sourceUri.toLowerCase().startsWith('content://'));
  if (safCaps.canListPersisted && hasContentUri) {
    const persisted = listPersistedSafUrisViaBridge();
    const stillPersisted = persisted.some((entry) => entry.uri === inspection.sourceUri);
    logs.push(
      stillPersisted
        ? '[RETRY][SAF] Izin persistable URI masih aktif.'
        : '[RETRY][SAF] Izin persistable URI tidak ditemukan (dicabut atau sementara).'
    );
    if (!stillPersisted && !inspection.stagedPath) {
      return {
        ok: false,
        needsRepick: true,
        clearStaleStagedPath: true,
        blockCode: 'FILE_ACCESS_DENIED',
        userMessage: 'Izin akses file telah berakhir atau dicabut. Tekan Pilih File untuk memberikan izin ulang.',
        logs,
        runtimeReady,
        runtimeStatusLabel,
      };
    }
  } else if (hasContentUri) {
    logs.push('[RETRY][SAF] URI dokumen Android aktif, akan divalidasi ulang saat penyalinan.');
  }

  // 3. Re-check safe path if no content URI
  if (!hasContentUri && inspection.stagedPath && !hasSafeWindowsPackagePath(inspection.stagedPath)) {
    logs.push(`[RETRY] INVALID_STAGED_PATH: Path internal tidak aman (${inspection.stagedPath}).`);
    return {
      ok: false,
      needsRepick: true,
      clearStaleStagedPath: true,
      blockCode: 'FILE_ACCESS_DENIED',
      userMessage: 'Lokasi salinan sementara tidak lagi valid. Pilih ulang file melalui tombol Pilih File.',
      logs,
      runtimeReady,
      runtimeStatusLabel,
    };
  }

  // 4. Re-check Wine Runtime readiness honestly
  logs.push(`[RETRY][RUNTIME] environment=${runtime.environment}, wine=${runtime.wineReady}, box64=${runtime.box64Ready}`);
  if (!runtimeReady) {
    return {
      ok: false,
      needsRepick: false,
      clearStaleStagedPath: false,
      blockCode: 'MISSING_RUNTIME',
      userMessage:
        runtime.environment === 'web_preview'
          ? 'Instalasi EXE nyata memerlukan APK Android NEXORA dengan Wine Runtime.'
          : 'Wine Runtime belum siap. Pasang atau perbaiki komponen di Runtime Manager terlebih dahulu.',
      logs,
      runtimeReady,
      runtimeStatusLabel,
    };
  }

  logs.push('[RETRY] Validasi ulang file, izin SAF, dan Wine Runtime berhasil.');
  return {
    ok: true,
    needsRepick: false,
    clearStaleStagedPath: false,
    userMessage: 'Validasi ulang berhasil. Memulai ulang instalasi...',
    logs,
    runtimeReady,
    runtimeStatusLabel,
  };
}
