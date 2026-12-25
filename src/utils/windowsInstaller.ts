import { inspectPeBytes, type PeArchitecture, type PeInspectionResult } from './peInspector';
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
  | 'WEB_PREVIEW'
  | 'UNSUPPORTED';

export type WindowsInstallMode = 'install' | 'run';

export type WindowsInstallStatus =
  | 'idle'
  | 'inspecting'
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
  hostAbi?: string;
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
  architecture: PeArchitecture;
  architectureLabel: string;
  appTitle: string;
  publisherLabel: string;
  versionLabel: string;
  description: string;
  commandPreview: string[];
  compatibilityVerdict: WindowsCompatibilityVerdict;
  compatibilityLabel: string;
  blockers: string[];
  alternatives: string[];
  runtime: WindowsRuntimeAvailability;
  openWithOptions: WindowsOpenWithOption[];
  fileRef?: File;
  workspaceDataUrl?: string;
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
  phaseLabel: string;
  message: string;
  exitCode?: number | null;
  pid?: number | null;
  logs: string[];
  errorReasons: string[];
  alternatives: string[];
  installedApp?: InstalledWindowsApp | null;
  startedAtMs: number;
  finishedAtMs?: number | null;
}

export const INSTALLED_WINDOWS_APPS_STORAGE_KEY = 'nexora.windows.installedApps.v1';

const WINDOWS_EXTENSIONS = new Set<string>(['exe', 'msi', 'bat', 'cmd']);
const MSI_OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
const INSPECT_HEAD_BYTES = 512 * 1024; // Read at most 512 KB for PE + installer signature detection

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

function hasMsiOleMagic(bytes: Uint8Array): boolean {
  if (bytes.length < MSI_OLE_MAGIC.length) return false;
  for (let i = 0; i < MSI_OLE_MAGIC.length; i++) {
    if (bytes[i] !== MSI_OLE_MAGIC[i]) return false;
  }
  return true;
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

  const wineState = componentStates['wine-arm64'];
  const box64State = componentStates['box64-dynarec'];
  const wine32State = componentStates['wine-arm32'];
  const box86State = componentStates['box86-dynarec'];
  const mesaState = componentStates['mesa-turnip'];
  const detectedAbis = Array.isArray(snapshot.detectedAbis) ? snapshot.detectedAbis : [];
  const hostAbi = detectedAbis.includes('arm64-v8a')
    ? 'arm64-v8a'
    : detectedAbis.includes('armeabi-v7a')
      ? 'armeabi-v7a'
      : detectedAbis[0] || undefined;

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
    verified.has('mesa-turnip') ||
    verified.has('mesa-turnip-adreno') ||
    (mesaState?.status === 'INSTALLED' && mesaState?.validationStatus === 'VALIDATED');
  const exeLauncherEnabled =
    Boolean(snapshot.exeLauncherEnabled) && (wineReady || (wine32Ready && box86Ready));

  const reasons: string[] = [];
  if (snapshot.deviceStatus === 'DEVICE_UNSUPPORTED' && !(wine32Ready && box86Ready)) {
    reasons.push('Perangkat ini belum memiliki runtime ARM64 maupun Box86 + Wine 32-bit ARMv7 yang terverifikasi.');
  }
  if (hostAbi === 'armeabi-v7a') {
    if (!wine32Ready) reasons.push('Komponen Wine 32-bit (wine-arm32) belum terpasang dan tervalidasi ELF32 EM_ARM.');
    if (!box86Ready) reasons.push('Komponen Box86 (box86-dynarec) belum terpasang dan tervalidasi ELF32 EM_ARM.');
  } else {
    if (!wineReady) {
      reasons.push('Komponen Wine ARM64 belum terpasang dan tervalidasi.');
    }
    if (!box64Ready) {
      reasons.push('Komponen Box64 Dynarec belum tervalidasi untuk menerjemahkan EXE/MSI x86_64.');
    }
  }
  if (!mesaReady) {
    reasons.push('Driver grafis Mesa/Vulkan belum tervalidasi.');
  }
  if (missing.length > 0 && reasons.length === 0) {
    reasons.push(`Komponen wajib belum lengkap: ${missing.join(', ')}.`);
  }

  return {
    environment: 'android_native',
    wineReady,
    box64Ready,
    wine32Ready,
    box86Ready,
    hostAbi,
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
      return arch === 'ARM64'
        ? ['bin/wine', 'msiexec', '/i', target]
        : ['bin/box64', 'bin/wine', 'msiexec', '/i', target];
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
  const appTitle = deriveAppTitle(fileName);
  const versionLabel = deriveVersionGuess(fileName);
  const blockers: string[] = [];
  const alternatives: string[] = [];

  if (!ext) {
    return {
      fileName,
      filePath,
      extension: fileName.includes('.') ? fileName.split('.').pop()?.toLowerCase() ?? '' : '',
      sizeBytes,
      kind: 'UNSUPPORTED',
      kindLabel: 'Format Tidak Didukung',
      installerFamily: 'UNKNOWN',
      installerFamilyLabel: 'Bukan paket Windows',
      isInstaller: false,
      isPortable: false,
      isExecutable: false,
      pe: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      appTitle,
      publisherLabel: 'Tidak terdeteksi',
      versionLabel,
      description: 'Ekstensi berkas bukan .exe, .msi, .bat, atau .cmd.',
      commandPreview: [],
      compatibilityVerdict: 'UNSUPPORTED',
      compatibilityLabel: 'Tidak Didukung',
      blockers: ['Hanya format .exe, .msi, .bat, dan .cmd yang didukung oleh Windows Compatibility Layer.'],
      alternatives: ['Pilih berkas aplikasi atau installer Windows yang valid.'],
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
  let architecture: PeArchitecture = 'UNKNOWN';
  let architectureLabel = 'Tidak diketahui';
  let publisherLabel = 'Aplikasi Windows';
  let description = '';

  if (ext === 'msi') {
    const validMsi = hasMsiOleMagic(bytes);
    installerFamily = 'MSI_OLE';
    installerFamilyLabel = validMsi ? 'Microsoft Installer (OLE CFB)' : 'Header MSI tidak valid';
    if (!validMsi) {
      kind = 'UNSUPPORTED';
      kindLabel = 'MSI Tidak Valid';
      description = 'Berkas berakhiran .msi tetapi header OLE Compound File (D0 CF 11 E0) tidak cocok.';
      blockers.push('Signature berkas .msi tidak valid atau berkas rusak.');
      alternatives.push('Unduh ulang installer .msi yang utuh dari penerbit resmi.');
    } else {
      kind = 'MSI_INSTALLER';
      kindLabel = 'MSI Installer';
      isInstaller = true;
      isExecutable = true;
      architecture = 'X86_64';
      architectureLabel = 'Windows Installer (msiexec)';
      publisherLabel = 'Microsoft Installer Package';
      description = 'Paket instalasi Windows (.msi) yang dijalankan melalui Wine msiexec /i di dalam container terisolasi.';
    }
  } else if (ext === 'bat' || ext === 'cmd') {
    kind = ext === 'bat' ? 'BATCH_SCRIPT' : 'CMD_SCRIPT';
    kindLabel = ext === 'bat' ? 'Skrip Batch (.bat)' : 'Skrip Command (.cmd)';
    installerFamily = 'SCRIPT';
    installerFamilyLabel = 'Windows Command Script';
    isPortable = true;
    isExecutable = true;
    architecture = 'X86_64';
    architectureLabel = 'Wine cmd.exe';
    publisherLabel = 'Skrip Windows';
    description = `Skrip perintah Windows (.${ext}) yang dijalankan melalui Wine cmd /c tanpa interpolasi shell Android.`;
  } else {
    // .exe
    pe = inspectPeBytes(bytes, fileName);
    architecture = pe.architecture;
    architectureLabel = pe.architectureLabel;
    if (!pe.isValidPe) {
      kind = 'UNSUPPORTED';
      kindLabel = 'EXE Tidak Valid';
      installerFamily = 'UNKNOWN';
      installerFamilyLabel = 'Header PE rusak';
      description = pe.errorMessage || 'Header MZ/PE Windows tidak ditemukan pada berkas ini.';
      blockers.push(pe.errorMessage || 'Berkas .exe bukan executable Windows PE yang valid.');
      alternatives.push('Pastikan berkas selesai diunduh dan tidak korup.');
    } else if (pe.isDll) {
      kind = 'DLL_LIBRARY';
      kindLabel = 'Library DLL';
      installerFamily = 'UNKNOWN';
      installerFamilyLabel = 'Dynamic Link Library';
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
        ? `Paket installer Windows (${pe.architectureLabel}) yang terdeteksi sebagai ${detected.label}. Membutuhkan Wine/Box64 aktif untuk instalasi nyata.`
        : `Aplikasi Windows portable (${pe.architectureLabel}, ${pe.subsystemLabel}) yang dapat dijalankan langsung melalui Wine container tanpa wizard instalasi.`;

      if (pe.architecture === 'X86') {
        const hasArmv7Box86 = Boolean(runtime.wine32Ready && runtime.box86Ready);
        if (!hasArmv7Box86) {
          isExecutable = false;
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
    compatibilityLabel = 'Tidak Kompatibel';
  } else if (runtime.environment === 'web_preview') {
    compatibilityVerdict = 'WEB_PREVIEW';
    compatibilityLabel = 'Butuh APK Android + Wine';
    blockers.push(...runtime.reasons);
    alternatives.push('Bangun & instal APK NEXORA ARM64, lalu pasang Wine/Box64 di Runtime Manager.');
  } else if (architecture === 'X86') {
    if (!runtime.wine32Ready || !runtime.box86Ready) {
      compatibilityVerdict = 'NEEDS_RUNTIME';
      compatibilityLabel = 'Box86 / Wine 32-bit Belum Siap';
      if (!runtime.wine32Ready) {
        blockers.push('Binary Wine 32-bit (wine-arm32) belum terpasang dan terverifikasi.');
      }
      if (!runtime.box86Ready) {
        blockers.push('Binary Box86 (box86-dynarec) diperlukan untuk EXE x86 32-bit di ARMv7 namun belum tervalidasi.');
      }
      alternatives.push('Buka Settings → Runtime & Components untuk memeriksa status Box86 & Wine 32-bit.');
    }
  } else {
    const needsBox64 = architecture !== 'ARM64';
    if (!runtime.wineReady || (needsBox64 && !runtime.box64Ready)) {
      compatibilityVerdict = 'NEEDS_RUNTIME';
      compatibilityLabel = 'Runtime Belum Siap';
      if (!runtime.wineReady) {
        blockers.push('Binary Wine ARM64 belum terpasang dan terverifikasi.');
      }
      if (needsBox64 && !runtime.box64Ready) {
        blockers.push('Binary Box64 Dynarec diperlukan untuk arsitektur x86_64 namun belum tervalidasi.');
      }
      alternatives.push('Buka Settings → Runtime & Components untuk memasang dan memvalidasi Wine/Box64.');
    }
  }

  return {
    fileName,
    filePath,
    extension: ext,
    sizeBytes,
    kind,
    kindLabel,
    installerFamily,
    installerFamilyLabel,
    isInstaller,
    isPortable,
    isExecutable,
    pe,
    architecture,
    architectureLabel,
    appTitle,
    publisherLabel,
    versionLabel,
    description,
    commandPreview,
    compatibilityVerdict,
    compatibilityLabel,
    blockers,
    alternatives,
    runtime,
    openWithOptions: buildOpenWithOptions(isExecutable, isInstaller, runtime),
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
    `[${new Date(startedAtMs).toLocaleTimeString('id-ID')}] Arsitektur: ${inspection.architectureLabel}`,
  ];

  if (!hasSafeWindowsPackagePath(inspection.filePath)) {
    return {
      installId,
      status: 'blocked',
      phaseLabel: 'Path Tidak Aman',
      message: 'Path berkas tidak valid atau mengandung karakter terlarang.',
      logs: [...baseLogs, 'BLOCKED: Path gagal validasi keamanan.'],
      errorReasons: ['Path berkas kosong, mengandung NUL byte, atau traversal direktori (..).'],
      alternatives: ['Pilih ulang berkas langsung dari File Explorer.'],
      startedAtMs,
      finishedAtMs: Date.now(),
    };
  }

  if (inspection.compatibilityVerdict === 'UNSUPPORTED') {
    return {
      installId,
      status: 'blocked',
      phaseLabel: 'Tidak Kompatibel',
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
      phaseLabel: 'Runtime Native Tidak Tersedia',
      message:
        'Instalasi & eksekusi EXE/MSI memerlukan APK NEXORA Android dengan Wine/Box64 terpasang.',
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

  const runner =
    typeof bridge.installWindowsPackageJson === 'function'
      ? () => bridge.installWindowsPackageJson!(inspection.filePath, installId, mode)
      : typeof bridge.launchWindowsExe === 'function'
        ? () => bridge.launchWindowsExe!(inspection.filePath)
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
      return {
        installId,
        status: 'failed',
        phaseLabel: 'Instalasi Gagal',
        message: parsed.message || reasons[0] || 'Proses Wine berhenti dengan kode keluar error.',
        exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : -1,
        logs,
        errorReasons: reasons.length > 0 ? reasons : ['Proses keluar dengan error.'],
        alternatives: alts.length > 0 ? alts : ['Periksa log Wine/Box64 di bawah untuk detail.'],
        startedAtMs,
        finishedAtMs: Date.now(),
      };
    }

    return {
      installId,
      status: 'blocked',
      phaseLabel: 'Diblokir Runtime',
      message: reasons[0] || 'Eksekusi diblokir karena runtime belum siap atau format tidak cocok.',
      logs,
      errorReasons: reasons.length > 0 ? reasons : ['Runtime Wine/Box64 memblokir eksekusi paket ini.'],
      alternatives: alts.length > 0 ? alts : ['Buka Runtime & Components untuk memeriksa kesiapan Wine/Box64.'],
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
