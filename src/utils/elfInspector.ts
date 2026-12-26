import JSZip from 'jszip';
import { computeSha256Hex } from './cryptoAndApk';
import { isArchivePathSafe } from './runtimeInstallerEngine';

export type ElfClass = 'ELF32' | 'ELF64' | 'UNKNOWN';
export type ElfEndian = 'LE' | 'BE' | 'UNKNOWN';
export type ElfMachineName =
  | 'AArch64 (arm64-v8a)'
  | 'ARM (armeabi-v7a)'
  | 'x86_64'
  | 'x86 (i386)'
  | 'UNKNOWN';

export interface ElfInspectionResult {
  fileName: string;
  sizeBytes: number;
  isValidElf: boolean;
  elfClass: ElfClass;
  endian: ElfEndian;
  machineCode: number;
  machineHex: string;
  machineName: ElfMachineName;
  elfTypeLabel: 'ET_EXEC' | 'ET_DYN (Shared Lib / PIE)' | 'ET_REL' | 'OTHER' | 'INVALID';
  isArm64V8aCompatible: boolean;
  isArmv7Compatible?: boolean;
  isTargetAbiCompatible?: boolean;
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
  isForbiddenX86Or32Bit: boolean;
  /** ELF program interpreter (PT_INTERP), e.g. /system/bin/linker64 or /lib/ld-linux-aarch64.so.1 */
  interpreter: string | null;
  /** Shared library SONAME (DT_SONAME) if present */
  soname: string | null;
  /** Shared library dependencies (DT_NEEDED) parsed from PT_DYNAMIC + DT_STRTAB */
  neededLibraries: string[];
  /** True when non-bionic Linux glibc dynamic linker is detected */
  usesNonBionicLinker: boolean;
  /** Graphics/system runtime libraries referenced in DT_NEEDED */
  graphicsDependencies: string[];
  /** Maximum PT_LOAD p_align observed (Android 15+ recommends >= 16384 bytes) */
  maxLoadAlignBytes: number | null;
  /** True when all PT_LOAD segments meet 16KB alignment or no PT_LOAD exists */
  pageSize16kAligned: boolean | null;
  /** Warnings about dynamic linking, linker compatibility, or alignment */
  linkWarnings: string[];
  errorMessage?: string;
}

export interface RuntimeBundleElfEntry {
  path: string;
  inspection: ElfInspectionResult;
}

export interface RuntimeBundleInspectionReport {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  targetAbi?: 'arm64-v8a' | 'armeabi-v7a';
  isValidZip: boolean;
  entryCount: number;
  unsafeEntries: string[];
  elfEntries: RuntimeBundleElfEntry[];
  arm64ElfCount: number;
  armv7ElfCount?: number;
  targetElfCount?: number;
  forbiddenElfEntries: string[];
  /** Deduplicated DT_NEEDED shared libraries across all inspected ELF binaries */
  allNeededLibraries: string[];
  /** Vulkan / EGL / OpenGL ES dependencies detected in embedded binaries */
  graphicsDependencies: string[];
  /** Non-fatal warnings (e.g., glibc linker instead of bionic, <16KB alignment) */
  linkWarnings: string[];
  passed: boolean;
  failureReasons: string[];
}

const EM_386 = 3;
const EM_ARM = 40;
const EM_X86_64 = 62;
const EM_AARCH64 = 183;

const PT_LOAD = 1;
const PT_DYNAMIC = 2;
const PT_INTERP = 3;
const DT_NULL = 0;
const DT_NEEDED = 1;
const DT_STRTAB = 5;
const DT_STRSZ = 10;
const DT_SONAME = 14;

const GRAPHICS_LIB_PATTERN = /^(libvulkan|libEGL|libGLESv[123]|libGL|libGLX|libdrm|libgbm|libzink|libvulkan_freedreno)/i;

function readU16(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  return littleEndian
    ? bytes[offset] | (bytes[offset + 1] << 8)
    : (bytes[offset] << 8) | bytes[offset + 1];
}

function readU32(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return dv.getUint32(offset, littleEndian);
}

function readU64Number(bytes: Uint8Array, offset: number, littleEndian: boolean): number {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const val = dv.getBigUint64(offset, littleEndian);
  return val > BigInt(Number.MAX_SAFE_INTEGER) ? -1 : Number(val);
}

function readCString(bytes: Uint8Array, offset: number, maxLen = 256): string | null {
  if (offset < 0 || offset >= bytes.byteLength) return null;
  const end = Math.min(bytes.byteLength, offset + maxLen);
  let cursor = offset;
  while (cursor < end && bytes[cursor] !== 0) cursor++;
  if (cursor === offset) return null;
  return new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(offset, cursor));
}

function vaddrToFileOffset(
  vaddr: number,
  loads: Array<{ vaddr: number; offset: number; filesz: number }>
): number | null {
  for (const seg of loads) {
    if (vaddr >= seg.vaddr && vaddr < seg.vaddr + seg.filesz) {
      return seg.offset + (vaddr - seg.vaddr);
    }
  }
  return null;
}

interface ParsedElf64Dynamic {
  interpreter: string | null;
  soname: string | null;
  neededLibraries: string[];
  maxLoadAlignBytes: number | null;
  pageSize16kAligned: boolean | null;
}

function parseElf64DynamicInfo(bytes: Uint8Array, isLE: boolean): ParsedElf64Dynamic {
  const empty: ParsedElf64Dynamic = {
    interpreter: null,
    soname: null,
    neededLibraries: [],
    maxLoadAlignBytes: null,
    pageSize16kAligned: null,
  };
  if (bytes.byteLength < 64) return empty;
  const ePhoff = readU64Number(bytes, 32, isLE);
  const ePhentsize = readU16(bytes, 54, isLE);
  const ePhnum = readU16(bytes, 56, isLE);
  if (ePhoff <= 0 || ePhentsize < 56 || ePhnum <= 0 || ePhnum > 512) return empty;

  const loads: Array<{ vaddr: number; offset: number; filesz: number; align: number }> = [];
  let interpOff: number | null = null;
  let interpSize = 0;
  let dynOff: number | null = null;
  let dynSize = 0;

  for (let i = 0; i < ePhnum; i++) {
    const entryOff = ePhoff + i * ePhentsize;
    if (entryOff + 56 > bytes.byteLength) break;
    const pType = readU32(bytes, entryOff, isLE);
    const pOffset = readU64Number(bytes, entryOff + 8, isLE);
    const pVaddr = readU64Number(bytes, entryOff + 16, isLE);
    const pFilesz = readU64Number(bytes, entryOff + 32, isLE);
    const pAlign = readU64Number(bytes, entryOff + 48, isLE);
    if (pOffset < 0 || pVaddr < 0 || pFilesz < 0) continue;

    if (pType === PT_LOAD) {
      loads.push({ vaddr: pVaddr, offset: pOffset, filesz: pFilesz, align: pAlign });
    } else if (pType === PT_INTERP && pOffset < bytes.byteLength && pFilesz > 0) {
      interpOff = pOffset;
      interpSize = Math.min(pFilesz, bytes.byteLength - pOffset, 256);
    } else if (pType === PT_DYNAMIC && pOffset < bytes.byteLength && pFilesz > 0) {
      dynOff = pOffset;
      dynSize = Math.min(pFilesz, bytes.byteLength - pOffset);
    }
  }

  const interpreter = interpOff !== null ? readCString(bytes, interpOff, interpSize) : null;
  let minLoadAlign: number | null = null;
  let maxLoadAlignBytes: number | null = null;
  if (loads.length > 0) {
    maxLoadAlignBytes = Math.max(...loads.map((l) => l.align));
    const positiveAligns = loads.map((l) => l.align).filter((a) => a > 0);
    if (positiveAligns.length > 0) {
      minLoadAlign = Math.min(...positiveAligns);
    }
  }
  const pageSize16kAligned = minLoadAlign !== null ? minLoadAlign >= 16384 : null;

  let strtabVaddr: number | null = null;
  let strtabSize = 0;
  const neededOffsets: number[] = [];
  let sonameOffset: number | null = null;

  if (dynOff !== null && dynSize >= 16) {
    const count = Math.min(Math.floor(dynSize / 16), 2048);
    for (let i = 0; i < count; i++) {
      const off = dynOff + i * 16;
      if (off + 16 > bytes.byteLength) break;
      const dTag = readU64Number(bytes, off, isLE);
      const dVal = readU64Number(bytes, off + 8, isLE);
      if (dTag === DT_NULL) break;
      if (dTag === DT_NEEDED && dVal >= 0) neededOffsets.push(dVal);
      else if (dTag === DT_SONAME && dVal >= 0) sonameOffset = dVal;
      else if (dTag === DT_STRTAB && dVal >= 0) strtabVaddr = dVal;
      else if (dTag === DT_STRSZ && dVal >= 0) strtabSize = dVal;
    }
  }

  let soname: string | null = null;
  const neededLibraries: string[] = [];
  if (strtabVaddr !== null) {
    const strtabFileOff =
      vaddrToFileOffset(strtabVaddr, loads) ??
      (strtabVaddr < bytes.byteLength ? strtabVaddr : null);
    if (strtabFileOff !== null && strtabFileOff < bytes.byteLength) {
      const limit =
        strtabSize > 0
          ? Math.min(bytes.byteLength - strtabFileOff, strtabSize)
          : bytes.byteLength - strtabFileOff;
      if (sonameOffset !== null && sonameOffset < limit) {
        soname = readCString(bytes, strtabFileOff + sonameOffset, limit - sonameOffset);
      }
      for (const nOff of neededOffsets) {
        if (nOff < limit) {
          const libName = readCString(bytes, strtabFileOff + nOff, limit - nOff);
          if (libName && !neededLibraries.includes(libName)) {
            neededLibraries.push(libName);
          }
        }
      }
    }
  }

  return {
    interpreter,
    soname,
    neededLibraries,
    maxLoadAlignBytes,
    pageSize16kAligned,
  };
}

/**
 * Real ELF header & dynamic-section parser (no fake checks).
 * - targetAbi === 'arm64-v8a': strictly validates ELF64 LE EM_AARCH64 (183).
 * - targetAbi === 'armeabi-v7a': strictly validates ELF32 LE EM_ARM (40).
 */
export function inspectElfBytes(
  bytes: Uint8Array,
  fileName: string,
  targetAbi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): ElfInspectionResult {
  const invalid = (errorMessage: string): ElfInspectionResult => ({
    fileName,
    sizeBytes: bytes.byteLength,
    isValidElf: false,
    elfClass: 'UNKNOWN',
    endian: 'UNKNOWN',
    machineCode: 0,
    machineHex: '0x0000',
    machineName: 'UNKNOWN',
    elfTypeLabel: 'INVALID',
    isArm64V8aCompatible: false,
    isArmv7Compatible: false,
    isTargetAbiCompatible: false,
    targetAbi,
    isForbiddenX86Or32Bit: false,
    interpreter: null,
    soname: null,
    neededLibraries: [],
    usesNonBionicLinker: false,
    graphicsDependencies: [],
    maxLoadAlignBytes: null,
    pageSize16kAligned: null,
    linkWarnings: [],
    errorMessage,
  });

  if (bytes.byteLength < 20) {
    return invalid('Berkas terlalu kecil untuk header ELF (minimal 20 byte).');
  }

  const magicOk =
    bytes[0] === 0x7f &&
    bytes[1] === 0x45 && // 'E'
    bytes[2] === 0x4c && // 'L'
    bytes[3] === 0x46; // 'F'
  if (!magicOk) {
    return invalid('Magic bytes ELF (0x7F E L F) tidak ditemukan.');
  }

  const eiClass = bytes[4];
  const elfClass: ElfClass = eiClass === 2 ? 'ELF64' : eiClass === 1 ? 'ELF32' : 'UNKNOWN';

  const eiData = bytes[5];
  const endian: ElfEndian = eiData === 1 ? 'LE' : eiData === 2 ? 'BE' : 'UNKNOWN';
  if (endian === 'UNKNOWN') {
    return invalid('Endianness ELF (EI_DATA) tidak valid.');
  }

  const isLE = endian === 'LE';
  const eType = readU16(bytes, 16, isLE);
  const machineCode = readU16(bytes, 18, isLE);
  const machineHex = `0x${machineCode.toString(16).toUpperCase().padStart(4, '0')}`;

  let machineName: ElfMachineName = 'UNKNOWN';
  if (machineCode === EM_AARCH64) machineName = 'AArch64 (arm64-v8a)';
  else if (machineCode === EM_ARM) machineName = 'ARM (armeabi-v7a)';
  else if (machineCode === EM_X86_64) machineName = 'x86_64';
  else if (machineCode === EM_386) machineName = 'x86 (i386)';

  let elfTypeLabel: ElfInspectionResult['elfTypeLabel'] = 'OTHER';
  if (eType === 1) elfTypeLabel = 'ET_REL';
  else if (eType === 2) elfTypeLabel = 'ET_EXEC';
  else if (eType === 3) elfTypeLabel = 'ET_DYN (Shared Lib / PIE)';

  const isArm64V8aCompatible =
    elfClass === 'ELF64' &&
    endian === 'LE' &&
    machineCode === EM_AARCH64 &&
    (eType === 2 || eType === 3);

  const isArmv7Compatible =
    elfClass === 'ELF32' &&
    endian === 'LE' &&
    machineCode === EM_ARM &&
    (eType === 2 || eType === 3);

  const isTargetAbiCompatible =
    targetAbi === 'armeabi-v7a' ? isArmv7Compatible : isArm64V8aCompatible;

  const isForbiddenX86Or32Bit =
    machineCode === EM_386 ||
    machineCode === EM_X86_64 ||
    (targetAbi === 'arm64-v8a' && (machineCode === EM_ARM || elfClass === 'ELF32'));

  let errorMessage: string | undefined;
  if (!isTargetAbiCompatible) {
    if (machineCode === EM_X86_64 || machineCode === EM_386) {
      errorMessage = `Ditolak: binary ${machineName} tidak boleh dimasukkan ke runtime Android ${targetAbi}.`;
    } else if (targetAbi === 'armeabi-v7a') {
      if (machineCode === EM_AARCH64 || elfClass === 'ELF64') {
        errorMessage = `Ditolak: binary 64-bit (${elfClass} / ${machineName}) tidak dapat dijalankan pada perangkat ARMv7 32-bit (wajib ELF32 EM_ARM=40).`;
      } else if (machineCode !== EM_ARM) {
        errorMessage = `Ditolak: arsitektur ELF ${machineHex} bukan ARM EABI (0x0028 / armeabi-v7a).`;
      } else {
        errorMessage = `Ditolak: tipe/endianness ELF (${elfClass}, ${endian}, ${elfTypeLabel}) bukan executable/shared lib ARMv7 Android valid.`;
      }
    } else if (machineCode === EM_ARM || elfClass === 'ELF32') {
      errorMessage = `Ditolak: binary 32-bit (${elfClass} / ${machineName}) tidak kompatibel dengan arm64-v8a only.`;
    } else if (machineCode !== EM_AARCH64) {
      errorMessage = `Ditolak: arsitektur ELF ${machineHex} bukan AArch64 (0x00B7 / arm64-v8a).`;
    } else {
      errorMessage = `Ditolak: tipe/endianness ELF (${elfClass}, ${endian}, ${elfTypeLabel}) bukan executable/shared lib ARM64 Android valid.`;
    }
  }

  const dynInfo =
    elfClass === 'ELF64'
      ? parseElf64DynamicInfo(bytes, isLE)
      : {
          interpreter: null,
          soname: null,
          neededLibraries: [],
          maxLoadAlignBytes: null,
          pageSize16kAligned: null,
        };

  const usesNonBionicLinker = Boolean(
    dynInfo.interpreter && !dynInfo.interpreter.includes('/system/bin/linker64')
  );
  const graphicsDependencies = dynInfo.neededLibraries.filter((lib) =>
    GRAPHICS_LIB_PATTERN.test(lib)
  );
  const linkWarnings: string[] = [];
  if (usesNonBionicLinker && dynInfo.interpreter) {
    linkWarnings.push(
      `Dynamic linker non-Android (${dynInfo.interpreter}) terdeteksi; membutuhkan lingkungan glibc/proot atau kompilasi ulang ke Bionic linker64.`
    );
  }
  if (dynInfo.neededLibraries.some((lib) => /^libc\.so\.6/i.test(lib))) {
    linkWarnings.push(
      'Ketergantungan glibc (libc.so.6) terdeteksi — tidak dapat langsung di-dlopen oleh Android Bionic.'
    );
  }
  if (dynInfo.pageSize16kAligned === false) {
    linkWarnings.push(
      'Alignment segmen PT_LOAD < 16 KB (rekomendasi Android 15+: -Wl,-z,max-page-size=16384).'
    );
  }

  return {
    fileName,
    sizeBytes: bytes.byteLength,
    isValidElf: true,
    elfClass,
    endian,
    machineCode,
    machineHex,
    machineName,
    elfTypeLabel,
    isArm64V8aCompatible,
    isArmv7Compatible,
    isTargetAbiCompatible,
    targetAbi,
    isForbiddenX86Or32Bit,
    interpreter: dynInfo.interpreter,
    soname: dynInfo.soname,
    neededLibraries: dynInfo.neededLibraries,
    usesNonBionicLinker,
    graphicsDependencies,
    maxLoadAlignBytes: dynInfo.maxLoadAlignBytes,
    pageSize16kAligned: dynInfo.pageSize16kAligned,
    linkWarnings,
    errorMessage,
  };
}

/**
 * Inspects a real runtime component ZIP archive in-memory:
 * - Real file size & SHA-256 (Web Crypto)
 * - Zip Slip / path traversal check
 * - Scans every embedded ELF binary to enforce ELF64 EM_AARCH64 (arm64-v8a) or ELF32 EM_ARM (armeabi-v7a)
 */
export async function inspectRuntimeBundleZip(
  buffer: ArrayBuffer | Uint8Array,
  fileName: string,
  targetAbi: 'arm64-v8a' | 'armeabi-v7a' = 'arm64-v8a'
): Promise<RuntimeBundleInspectionReport> {
  const raw = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  const sha256 = await computeSha256Hex(copy.buffer);
  const failureReasons: string[] = [];

  if (raw.byteLength === 0) {
    return {
      fileName,
      sizeBytes: 0,
      sha256,
      isValidZip: false,
      entryCount: 0,
      unsafeEntries: [],
      elfEntries: [],
      arm64ElfCount: 0,
      forbiddenElfEntries: [],
      allNeededLibraries: [],
      graphicsDependencies: [],
      linkWarnings: [],
      passed: false,
      failureReasons: ['Arsip kosong (0 byte).'],
    };
  }

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(raw);
  } catch {
    return {
      fileName,
      sizeBytes: raw.byteLength,
      sha256,
      isValidZip: false,
      entryCount: 0,
      unsafeEntries: [],
      elfEntries: [],
      arm64ElfCount: 0,
      forbiddenElfEntries: [],
      allNeededLibraries: [],
      graphicsDependencies: [],
      linkWarnings: [],
      passed: false,
      failureReasons: ['Berkas bukan arsip ZIP yang valid atau korup.'],
    };
  }

  const unsafeEntries: string[] = [];
  const elfEntries: RuntimeBundleElfEntry[] = [];
  const forbiddenElfEntries: string[] = [];
  let entryCount = 0;
  let arm64ElfCount = 0;
  let armv7ElfCount = 0;
  let targetElfCount = 0;

  const files: Array<[string, JSZip.JSZipObject]> = [];
  zip.forEach((relPath, entry) => {
    files.push([relPath, entry]);
  });

  for (const [relPath, entry] of files) {
    if (!isArchivePathSafe(relPath)) {
      unsafeEntries.push(relPath);
    }
    if (entry.dir) continue;
    entryCount += 1;

    const lower = relPath.toLowerCase();
    const looksLikeNative =
      lower.endsWith('.so') ||
      lower.includes('.so.') ||
      lower.includes('/bin/') ||
      lower.startsWith('bin/');

    if (looksLikeNative) {
      const data = await entry.async('uint8array');
      const hasElfMagic =
        data.byteLength >= 4 &&
        data[0] === 0x7f &&
        data[1] === 0x45 &&
        data[2] === 0x4c &&
        data[3] === 0x46;

      if (hasElfMagic || lower.endsWith('.so')) {
        const inspection = inspectElfBytes(data, relPath, targetAbi);
        elfEntries.push({ path: relPath, inspection });
        if (inspection.isArm64V8aCompatible) arm64ElfCount += 1;
        if (inspection.isArmv7Compatible) armv7ElfCount += 1;
        if (inspection.isTargetAbiCompatible) {
          targetElfCount += 1;
        } else {
          forbiddenElfEntries.push(relPath);
        }
      }
    }
  }

  if (unsafeEntries.length > 0) {
    failureReasons.push(`Zip Slip terdeteksi (${unsafeEntries.length} entri berbahaya).`);
  }
  if (entryCount === 0) {
    failureReasons.push('Arsip ZIP tidak memiliki berkas apa pun.');
  }
  if (forbiddenElfEntries.length > 0) {
    failureReasons.push(
      `Ditemukan ${forbiddenElfEntries.length} binary ELF non-${targetAbi} / tidak valid: ${forbiddenElfEntries.slice(0, 3).join(', ')}.`
    );
  }
  if (elfEntries.length === 0) {
    failureReasons.push(
      'Tidak ditemukan binary ELF native (lib/*.so atau bin/*) di dalam arsip runtime.'
    );
  }

  const allNeededLibraries = Array.from(
    new Set(elfEntries.flatMap((e) => e.inspection.neededLibraries))
  );
  const graphicsDependencies = Array.from(
    new Set(elfEntries.flatMap((e) => e.inspection.graphicsDependencies))
  );
  const linkWarnings = Array.from(
    new Set(elfEntries.flatMap((e) => e.inspection.linkWarnings))
  );

  return {
    fileName,
    sizeBytes: raw.byteLength,
    sha256,
    targetAbi,
    isValidZip: true,
    entryCount,
    unsafeEntries,
    elfEntries,
    arm64ElfCount,
    armv7ElfCount,
    targetElfCount,
    forbiddenElfEntries,
    allNeededLibraries,
    graphicsDependencies,
    linkWarnings,
    passed: failureReasons.length === 0,
    failureReasons,
  };
}

/**
 * Helper strictly for unit tests (never used to fabricate runtime artifacts).
 */
export function buildSyntheticElfHeaderForTest(
  machineCode: number,
  elfClass: 1 | 2 = 2,
  eType: 2 | 3 = 3
): Uint8Array {
  const buf = new Uint8Array(64);
  buf[0] = 0x7f;
  buf[1] = 0x45;
  buf[2] = 0x4c;
  buf[3] = 0x46;
  buf[4] = elfClass;
  buf[5] = 1; // little-endian
  buf[6] = 1; // EV_CURRENT
  buf[16] = eType & 0xff;
  buf[17] = (eType >>> 8) & 0xff;
  buf[18] = machineCode & 0xff;
  buf[19] = (machineCode >>> 8) & 0xff;
  return buf;
}
