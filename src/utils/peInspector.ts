export type PeArchitecture = 'ARM64' | 'ARM32' | 'X86' | 'X86_64' | 'UNKNOWN';

export type PeSubsystem = 'WINDOWS_GUI' | 'WINDOWS_CUI' | 'NATIVE' | 'UNKNOWN';

export type RuntimeSupportVerdict = 'NOT_INTEGRATED' | 'VALIDATION_REQUIRED' | 'UNSUPPORTED';

export interface PeExecutionPlan {
  verdict: RuntimeSupportVerdict;
  verdictLabel: string;
  supported: false;
  requiredBackend: string;
  translationAdapter: string;
  reason: string;
}

export interface PeInspectionResult {
  fileName: string;
  sizeBytes: number;
  isValidPe: boolean;
  architecture: PeArchitecture;
  architectureLabel: string;
  machineHex: string;
  formatLabel: 'PE32' | 'PE32+' | 'Unknown' | 'Invalid';
  isDll: boolean;
  is64Bit: boolean;
  subsystem: PeSubsystem;
  subsystemLabel: string;
  sectionCount: number;
  errorMessage?: string;
  executionPlan: PeExecutionPlan;
}

export interface Box64CheckItem {
  id: string;
  label: string;
  status: 'PENDING_DEVICE_TEST' | 'UNSUPPORTED';
  note: string;
}

export interface RuntimePrefixConfig {
  id: string;
  displayName: string;
  windowsVersion: 'win7' | 'win10' | 'win11';
  arch: 'win64' | 'win32';
  dpi: number;
  graphicsBackend: 'auto' | 'vulkan' | 'opengles';
  createdAtIso: string;
}

export const PREFIX_STORAGE_KEY = 'nexora.runtime.prefixes.v1';

export const BOX64_ANDROID_CHECKS: Box64CheckItem[] = [
  {
    id: 'libc',
    label: 'bionic libc vs glibc',
    status: 'PENDING_DEVICE_TEST',
    note: 'Box64 Linux standar menarget glibc; integrasi Android wajib memvalidasi kompatibilitas bionic libc atau rootfs legal terisolasi.',
  },
  {
    id: 'seccomp',
    label: 'Android seccomp BPF & SELinux',
    status: 'PENDING_DEVICE_TEST',
    note: 'Syscall emulasi x86_64 dapat diblokir kebijakan seccomp non-root pada Android 10+ (API 29).',
  },
  {
    id: 'wx_memory',
    label: 'Pembatasan Memori W^X (API 29+)',
    status: 'PENDING_DEVICE_TEST',
    note: 'JIT Dynarec wajib mematuhi pembatasan mmap write+exec pada proses aplikasi Android modern.',
  },
  {
    id: 'wine_pe',
    label: 'Integrasi Wine Android PE Loader',
    status: 'UNSUPPORTED',
    note: 'Box64 TIDAK diasumsikan langsung kompatibel dengan Wine Android sebelum diuji end-to-end dengan binary resmi.',
  },
  {
    id: 'page_size',
    label: 'Page Size 4KB / 16KB',
    status: 'PENDING_DEVICE_TEST',
    note: 'Perlu diuji pada kernel Android ARM64 generasi 16KB page size.',
  },
];

function readU16Le(bytes: Uint8Array, offset: number): number {
  return bytes[offset] | (bytes[offset + 1] << 8);
}

function readU32Le(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset] |
      (bytes[offset + 1] << 8) |
      (bytes[offset + 2] << 16) |
      (bytes[offset + 3] << 24)) >>>
    0
  );
}

export function buildExecutionPlanForArch(
  arch: PeArchitecture,
  isValidPe: boolean,
  errorMessage?: string
): PeExecutionPlan {
  if (!isValidPe) {
    return {
      verdict: 'UNSUPPORTED',
      verdictLabel: 'Unsupported',
      supported: false,
      requiredBackend: 'Tidak ada',
      translationAdapter: 'Tidak berlaku',
      reason: errorMessage || 'Berkas bukan executable Windows PE32/PE32+ yang valid.',
    };
  }

  switch (arch) {
    case 'ARM64':
      return {
        verdict: 'NOT_INTEGRATED',
        verdictLabel: 'Belum Terintegrasi',
        supported: false,
        requiredBackend: 'Wine Android ARM64 (resmi)',
        translationAdapter: 'Tidak diperlukan (native ARM64)',
        reason:
          'Arsitektur PE ARM64 cocok dengan CPU arm64-v8a tanpa translasi CPU, namun runtime Wine Android resmi belum terintegrasi dan teruji.',
      };
    case 'X86_64':
      return {
        verdict: 'VALIDATION_REQUIRED',
        verdictLabel: 'Unsupported · Perlu Validasi',
        supported: false,
        requiredBackend: 'Wine Android ARM64 (resmi)',
        translationAdapter: 'Box64 (x86_64 → ARM64) — belum tervalidasi',
        reason:
          'PE x64 membutuhkan translasi CPU x86_64 ke ARM64. Box64 tidak diasumsikan langsung kompatibel dengan Wine Android.',
      };
    case 'ARM32':
      return {
        verdict: 'UNSUPPORTED',
        verdictLabel: 'Unsupported',
        supported: false,
        requiredBackend: 'Wine Windows ARM32 (tidak tersedia)',
        translationAdapter: 'Tidak tersedia untuk PE ARM32/Thumb-2',
        reason:
          'Unsupported: executable PE32 ARM32 (Thumb-2) belum didukung oleh runtime Wine/Box86 Android saat ini.',
      };
    case 'X86':
      return {
        verdict: 'UNSUPPORTED',
        verdictLabel: 'Unsupported',
        supported: false,
        requiredBackend: 'Wine WoW64 / Android ARM64',
        translationAdapter: 'Translator x86 32-bit (tidak tersedia)',
        reason:
          'Unsupported: belum ada adapter WoW64 atau translasi x86 32-bit yang tersedia, legal, dan teruji pada NEXORA Android.',
      };
    default:
      return {
        verdict: 'UNSUPPORTED',
        verdictLabel: 'Unsupported',
        supported: false,
        requiredBackend: 'Tidak didukung',
        translationAdapter: 'Tidak tersedia',
        reason: 'Unsupported: kode arsitektur PE Machine tidak dikenali untuk perangkat ARM64.',
      };
  }
}

export function inspectPeBytes(bytes: Uint8Array, fileName: string): PeInspectionResult {
  const invalid = (errorMessage: string): PeInspectionResult => ({
    fileName,
    sizeBytes: bytes.byteLength,
    isValidPe: false,
    architecture: 'UNKNOWN',
    architectureLabel: 'Unknown / Unsupported',
    machineHex: '0x0000',
    formatLabel: 'Invalid',
    isDll: false,
    is64Bit: false,
    subsystem: 'UNKNOWN',
    subsystemLabel: 'Unknown',
    sectionCount: 0,
    errorMessage,
    executionPlan: buildExecutionPlanForArch('UNKNOWN', false, errorMessage),
  });

  if (bytes.byteLength < 64) {
    return invalid('Berkas terlalu kecil untuk header DOS/PE Windows.');
  }

  const mz = readU16Le(bytes, 0);
  if (mz !== 0x5a4d) {
    return invalid('Header MZ (0x5A4D) tidak ditemukan — bukan executable Windows PE.');
  }

  const peOffset = readU32Le(bytes, 0x3c);
  if (peOffset < 64 || peOffset + 24 > bytes.byteLength) {
    return invalid('Offset e_lfanew PE berada di luar batas berkas.');
  }

  const peSig = readU32Le(bytes, peOffset);
  if (peSig !== 0x00004550) {
    return invalid('Tanda tangan PE\\0\\0 tidak valid.');
  }

  const machine = readU16Le(bytes, peOffset + 4);
  const sectionCount = readU16Le(bytes, peOffset + 6);
  const optHeaderSize = readU16Le(bytes, peOffset + 20);
  const characteristics = readU16Le(bytes, peOffset + 22);
  const isDll = (characteristics & 0x2000) !== 0;

  let architecture: PeArchitecture = 'UNKNOWN';
  let architectureLabel = 'Unknown / Unsupported';
  if (machine === 0xaa64) {
    architecture = 'ARM64';
    architectureLabel = 'ARM64 (AArch64)';
  } else if (machine === 0x8664) {
    architecture = 'X86_64';
    architectureLabel = 'x64 (x86_64)';
  } else if (machine === 0x014c) {
    architecture = 'X86';
    architectureLabel = 'x86 (32-bit)';
  } else if (machine === 0x01c0 || machine === 0x01c4) {
    architecture = 'ARM32';
    architectureLabel = 'ARM32 (ARMv7 Thumb-2)';
  }

  let formatLabel: PeInspectionResult['formatLabel'] = 'Unknown';
  let is64Bit = false;
  let subsystem: PeSubsystem = 'UNKNOWN';
  let subsystemLabel = 'Unknown';

  const optOffset = peOffset + 24;
  if (optHeaderSize >= 2 && optOffset + 2 <= bytes.byteLength) {
    const optMagic = readU16Le(bytes, optOffset);
    if (optMagic === 0x010b) {
      formatLabel = 'PE32';
      is64Bit = false;
    } else if (optMagic === 0x020b) {
      formatLabel = 'PE32+';
      is64Bit = true;
    }
    if (optHeaderSize >= 70 && optOffset + 70 <= bytes.byteLength) {
      const subCode = readU16Le(bytes, optOffset + 68);
      if (subCode === 1) {
        subsystem = 'NATIVE';
        subsystemLabel = 'Native';
      } else if (subCode === 2) {
        subsystem = 'WINDOWS_GUI';
        subsystemLabel = 'Windows GUI';
      } else if (subCode === 3) {
        subsystem = 'WINDOWS_CUI';
        subsystemLabel = 'Windows Console';
      }
    }
  }

  return {
    fileName,
    sizeBytes: bytes.byteLength,
    isValidPe: true,
    architecture,
    architectureLabel,
    machineHex: `0x${machine.toString(16).toUpperCase().padStart(4, '0')}`,
    formatLabel,
    isDll,
    is64Bit,
    subsystem,
    subsystemLabel,
    sectionCount,
    executionPlan: buildExecutionPlanForArch(architecture, true),
  };
}

export function sanitizePrefixId(raw: string): string | null {
  const normalized = raw.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{0,31}$/.test(normalized) ? normalized : null;
}

export function loadSavedPrefixes(): RuntimePrefixConfig[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(PREFIX_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is RuntimePrefixConfig =>
        item &&
        typeof item.id === 'string' &&
        sanitizePrefixId(item.id) !== null &&
        typeof item.displayName === 'string'
    );
  } catch {
    return [];
  }
}

export function savePrefixes(list: RuntimePrefixConfig[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(PREFIX_STORAGE_KEY, JSON.stringify(list));
  } catch {
    // ignore storage write failure
  }
}

export function validateOfficialHttpsUrl(url: string): { valid: boolean; reason: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { valid: false, reason: 'URL sumber resmi wajib diisi.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return { valid: false, reason: 'Hanya protokol HTTPS yang diizinkan untuk verifikasi runtime.' };
    }
    return { valid: true, reason: `HTTPS valid (${parsed.hostname})` };
  } catch {
    return { valid: false, reason: 'Format URL tidak valid.' };
  }
}

export function buildSyntheticPeBytesForTest(
  machine: number,
  optMagic: number,
  subsystem = 2,
  isDll = false
): Uint8Array {
  const buf = new Uint8Array(256);
  buf[0] = 0x4d; // 'M'
  buf[1] = 0x5a; // 'Z'
  buf[0x3c] = 0x80;
  // PE\0\0
  buf[0x80] = 0x50;
  buf[0x81] = 0x45;
  // Machine
  buf[0x84] = machine & 0xff;
  buf[0x85] = (machine >>> 8) & 0xff;
  // Sections = 4
  buf[0x86] = 4;
  // Opt header size = 112
  buf[0x94] = 112;
  // Characteristics
  const ch = isDll ? 0x2000 : 0x0002;
  buf[0x96] = ch & 0xff;
  buf[0x97] = (ch >>> 8) & 0xff;
  // Opt magic
  buf[0x98] = optMagic & 0xff;
  buf[0x99] = (optMagic >>> 8) & 0xff;
  // Subsystem at opt + 68
  buf[0x98 + 68] = subsystem & 0xff;
  buf[0x98 + 69] = (subsystem >>> 8) & 0xff;
  return buf;
}
