import type { PeArchitecture } from './peInspector';

export const MSI_OLE_MAGIC = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] as const;

const ENDOFCHAIN = 0xfffffffe;
const FREESECT = 0xffffffff;
const FATSECT = 0xfffffffd;
const DIFSECT = 0xfffffffc;
const MAX_SECTORS_TRAVERSED = 2048;
const MAX_DIR_ENTRIES = 512;

export interface MsiInspectionResult {
  isValidOleMagic: boolean;
  isValidCfbStructure: boolean;
  structureVerified: boolean;
  cfbMajorVersion: number | null;
  sectorSize: number | null;
  hasSummaryInformation: boolean;
  templateRaw: string | null;
  architecture: PeArchitecture;
  architectureLabel: string;
  title: string | null;
  author: string | null;
  comments: string | null;
  isIa64: boolean;
  errorMessage?: string;
}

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

function writeU16Le(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
}

function writeU32Le(bytes: Uint8Array, offset: number, value: number): void {
  bytes[offset] = value & 0xff;
  bytes[offset + 1] = (value >>> 8) & 0xff;
  bytes[offset + 2] = (value >>> 16) & 0xff;
  bytes[offset + 3] = (value >>> 24) & 0xff;
}

export function hasOleCfbMagic(bytes: Uint8Array): boolean {
  if (bytes.length < MSI_OLE_MAGIC.length) return false;
  for (let i = 0; i < MSI_OLE_MAGIC.length; i++) {
    if (bytes[i] !== MSI_OLE_MAGIC[i]) return false;
  }
  return true;
}

function sectorOffset(sectorId: number, sectorSize: number): number {
  return (sectorId + 1) * sectorSize;
}

function readCfbChain(
  bytes: Uint8Array,
  fat: number[],
  startSector: number,
  sectorSize: number,
  expectedSize?: number
): Uint8Array {
  if (startSector === ENDOFCHAIN || startSector === FREESECT || startSector < 0) {
    return new Uint8Array(0);
  }
  const chunks: Uint8Array[] = [];
  let total = 0;
  let current = startSector;
  const visited = new Set<number>();

  while (
    current !== ENDOFCHAIN &&
    current !== FREESECT &&
    current !== FATSECT &&
    current !== DIFSECT &&
    visited.size < MAX_SECTORS_TRAVERSED
  ) {
    if (visited.has(current)) break;
    visited.add(current);
    const off = sectorOffset(current, sectorSize);
    if (off < 0 || off >= bytes.length) break;
    const end = Math.min(off + sectorSize, bytes.length);
    const slice = bytes.subarray(off, end);
    chunks.push(slice);
    total += slice.length;
    if (expectedSize !== undefined && expectedSize > 0 && total >= expectedSize) break;
    if (current >= fat.length) break;
    current = fat[current];
  }

  const outLen =
    expectedSize !== undefined && expectedSize >= 0 ? Math.min(total, expectedSize) : total;
  const out = new Uint8Array(outLen);
  let cursor = 0;
  for (const chunk of chunks) {
    const remaining = outLen - cursor;
    if (remaining <= 0) break;
    const copyLen = Math.min(chunk.length, remaining);
    out.set(chunk.subarray(0, copyLen), cursor);
    cursor += copyLen;
  }
  return out;
}

function readMiniChain(
  miniStream: Uint8Array,
  miniFat: number[],
  startMiniSector: number,
  miniSectorSize: number,
  expectedSize: number
): Uint8Array {
  if (startMiniSector === ENDOFCHAIN || startMiniSector === FREESECT || expectedSize <= 0) {
    return new Uint8Array(0);
  }
  const out = new Uint8Array(expectedSize);
  let cursor = 0;
  let current = startMiniSector;
  const visited = new Set<number>();

  while (
    current !== ENDOFCHAIN &&
    current !== FREESECT &&
    cursor < expectedSize &&
    visited.size < MAX_SECTORS_TRAVERSED
  ) {
    if (visited.has(current)) break;
    visited.add(current);
    const off = current * miniSectorSize;
    if (off < 0 || off >= miniStream.length) break;
    const copyLen = Math.min(miniSectorSize, miniStream.length - off, expectedSize - cursor);
    out.set(miniStream.subarray(off, off + copyLen), cursor);
    cursor += copyLen;
    if (current >= miniFat.length) break;
    current = miniFat[current];
  }
  return cursor === expectedSize ? out : out.subarray(0, cursor);
}

function decodeUtf16LeName(bytes: Uint8Array, offset: number, nameLenBytes: number): string {
  if (nameLenBytes < 2 || offset + nameLenBytes > bytes.length) return '';
  let str = '';
  const limit = offset + nameLenBytes - 2; // exclude null terminator
  for (let i = offset; i < limit; i += 2) {
    const code = readU16Le(bytes, i);
    if (code === 0) break;
    str += String.fromCharCode(code);
  }
  return str;
}

function readPropertyString(stream: Uint8Array, offset: number): string | null {
  if (offset + 8 > stream.length) return null;
  const propType = readU32Le(stream, offset);
  const byteOrCharCount = readU32Le(stream, offset + 4);
  if (byteOrCharCount === 0 || byteOrCharCount > 4096) return null;

  if (propType === 0x001e) {
    // VT_LPSTR
    const start = offset + 8;
    const end = Math.min(stream.length, start + byteOrCharCount);
    if (start >= stream.length) return null;
    let out = '';
    for (let i = start; i < end; i++) {
      if (stream[i] === 0) break;
      out += String.fromCharCode(stream[i]);
    }
    return out.trim() || null;
  }

  if (propType === 0x001f) {
    // VT_LPWSTR
    const start = offset + 8;
    const maxBytes = byteOrCharCount * 2;
    const end = Math.min(stream.length, start + maxBytes);
    if (start + 2 > stream.length) return null;
    let out = '';
    for (let i = start; i + 1 < end; i += 2) {
      const code = readU16Le(stream, i);
      if (code === 0) break;
      out += String.fromCharCode(code);
    }
    return out.trim() || null;
  }

  return null;
}

function parseSummaryInformation(stream: Uint8Array): {
  title: string | null;
  author: string | null;
  comments: string | null;
  template: string | null;
} {
  const empty = { title: null, author: null, comments: null, template: null };
  // Minimum PropertySetStream header = 28 bytes + 16-byte FMTID + 4-byte offset = 48 bytes
  if (stream.length < 48) return empty;
  const byteOrder = readU16Le(stream, 0);
  if (byteOrder !== 0xfffe) return empty;
  const numPropertySets = readU32Le(stream, 24);
  if (numPropertySets < 1) return empty;

  const sectionOffset = readU32Le(stream, 44);
  if (sectionOffset < 48 || sectionOffset + 8 > stream.length) return empty;

  const sectionSize = readU32Le(stream, sectionOffset);
  const propertyCount = readU32Le(stream, sectionOffset + 4);
  if (sectionSize < 8 || propertyCount > 256) return empty;

  let title: string | null = null;
  let author: string | null = null;
  let comments: string | null = null;
  let template: string | null = null;

  for (let i = 0; i < propertyCount; i++) {
    const pairOff = sectionOffset + 8 + i * 8;
    if (pairOff + 8 > stream.length) break;
    const propId = readU32Le(stream, pairOff);
    const relOff = readU32Le(stream, pairOff + 4);
    const valOff = sectionOffset + relOff;
    if (propId === 2) title = readPropertyString(stream, valOff);
    else if (propId === 4) author = readPropertyString(stream, valOff);
    else if (propId === 6) comments = readPropertyString(stream, valOff);
    else if (propId === 7) template = readPropertyString(stream, valOff);
  }

  return { title, author, comments, template };
}

export function mapMsiTemplateToArch(template: string | null): {
  architecture: PeArchitecture;
  architectureLabel: string;
  isIa64: boolean;
} {
  if (!template) {
    return {
      architecture: 'UNKNOWN',
      architectureLabel: 'Arsitektur MSI tidak tercantum',
      isIa64: false,
    };
  }
  const platformToken = template.split(';')[0]?.trim() || template.trim();
  const lower = platformToken.toLowerCase();
  if (lower === 'x64' || lower === 'amd64') {
    return {
      architecture: 'X86_64',
      architectureLabel: 'x64 (x86_64)',
      isIa64: false,
    };
  }
  if (lower === 'arm64') {
    return {
      architecture: 'ARM64',
      architectureLabel: 'ARM64 (AArch64)',
      isIa64: false,
    };
  }
  if (lower === 'intel64') {
    return {
      architecture: 'UNKNOWN',
      architectureLabel: 'IA64 / Itanium (Tidak Didukung)',
      isIa64: true,
    };
  }
  if (lower === 'intel' || lower === 'x86' || lower === 'i386') {
    return {
      architecture: 'X86',
      architectureLabel: 'x86 (32-bit)',
      isIa64: false,
    };
  }
  if (lower === 'arm') {
    return {
      architecture: 'UNKNOWN',
      architectureLabel: 'ARM32 (Tidak Didukung)',
      isIa64: false,
    };
  }
  return {
    architecture: 'UNKNOWN',
    architectureLabel: `MSI Platform (${platformToken})`,
    isIa64: false,
  };
}

/**
 * Inspects a Windows Installer (.msi) OLE Compound File Binary (CFB v3/v4) buffer.
 * Reads the real SummaryInformation PID_TEMPLATE stream to detect x86, x64, or ARM64
 * without hardcoding or fabricating architecture metadata.
 */
export function inspectMsiBytes(bytes: Uint8Array): MsiInspectionResult {
  if (!hasOleCfbMagic(bytes)) {
    return {
      isValidOleMagic: false,
      isValidCfbStructure: false,
      structureVerified: false,
      cfbMajorVersion: null,
      sectorSize: null,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
      errorMessage:
        'Signature OLE Compound File (D0 CF 11 E0 A1 B1 1A E1) tidak ditemukan pada berkas.',
    };
  }

  // Partial head buffer (< 512 bytes) — magic matches, but full CFB header wasn't available
  if (bytes.length < 512) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: true,
      structureVerified: false,
      cfbMajorVersion: null,
      sectorSize: null,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Arsitektur MSI belum terbaca (header parsial)',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
    };
  }

  const majorVersion = readU16Le(bytes, 0x1a);
  const byteOrder = readU16Le(bytes, 0x1c);
  const sectorShift = readU16Le(bytes, 0x1e);
  const miniSectorShift = readU16Le(bytes, 0x20);

  if (byteOrder !== 0xfffe) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: false,
      structureVerified: false,
      cfbMajorVersion: majorVersion,
      sectorSize: null,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
      errorMessage: `Header OLE CFB tidak valid (byte order 0x${byteOrder.toString(16).toUpperCase()}, seharusnya 0xFFFE).`,
    };
  }

  if ((majorVersion !== 3 && majorVersion !== 4) || (sectorShift !== 9 && sectorShift !== 12)) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: false,
      structureVerified: false,
      cfbMajorVersion: majorVersion,
      sectorSize: null,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
      errorMessage: `Versi atau ukuran sektor OLE CFB tidak valid (v${majorVersion}, sectorShift=${sectorShift}).`,
    };
  }

  if (miniSectorShift !== 6) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: false,
      structureVerified: false,
      cfbMajorVersion: majorVersion,
      sectorSize: 1 << sectorShift,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Tidak diketahui',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
      errorMessage: `Ukuran mini-sektor OLE CFB tidak valid (miniSectorShift=${miniSectorShift}, seharusnya 6).`,
    };
  }

  const sectorSize = 1 << sectorShift;
  const miniSectorSize = 1 << miniSectorShift;
  const numFatSectors = readU32Le(bytes, 0x2c);
  const firstDirSector = readU32Le(bytes, 0x30);
  const miniStreamCutoff = readU32Le(bytes, 0x38) || 4096;
  const firstMiniFatSector = readU32Le(bytes, 0x3c);
  const numMiniFatSectors = readU32Le(bytes, 0x40);
  const firstDifatSector = readU32Le(bytes, 0x44);
  const numDifatSectors = readU32Le(bytes, 0x48);

  // Collect FAT sector IDs from header DIFAT (109 entries) + DIFAT chain
  const fatSectorIds: number[] = [];
  for (let i = 0; i < 109 && fatSectorIds.length < numFatSectors; i++) {
    const sid = readU32Le(bytes, 0x4c + i * 4);
    if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIds.push(sid);
  }

  let difatCur = firstDifatSector;
  let difatSeen = 0;
  while (
    difatCur !== ENDOFCHAIN &&
    difatCur !== FREESECT &&
    difatSeen < numDifatSectors &&
    fatSectorIds.length < numFatSectors
  ) {
    const off = sectorOffset(difatCur, sectorSize);
    if (off + sectorSize > bytes.length) break;
    const entriesPerDifat = sectorSize / 4 - 1;
    for (let i = 0; i < entriesPerDifat && fatSectorIds.length < numFatSectors; i++) {
      const sid = readU32Le(bytes, off + i * 4);
      if (sid !== FREESECT && sid !== ENDOFCHAIN) fatSectorIds.push(sid);
    }
    difatCur = readU32Le(bytes, off + sectorSize - 4);
    difatSeen++;
  }

  const fat: number[] = [];
  for (const sid of fatSectorIds) {
    const off = sectorOffset(sid, sectorSize);
    if (off >= bytes.length) break;
    const available = Math.min(sectorSize, bytes.length - off);
    const entries = Math.floor(available / 4);
    for (let i = 0; i < entries; i++) {
      fat.push(readU32Le(bytes, off + i * 4));
    }
  }

  // If file was sliced before FAT/dir sectors exist in memory, report valid CFB header with unknown arch
  if (fat.length === 0 || sectorOffset(firstDirSector, sectorSize) >= bytes.length) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: true,
      structureVerified: true,
      cfbMajorVersion: majorVersion,
      sectorSize,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Arsitektur MSI tidak tercantum',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
    };
  }

  const dirBytes = readCfbChain(bytes, fat, firstDirSector, sectorSize);
  const entryCount = Math.min(MAX_DIR_ENTRIES, Math.floor(dirBytes.length / 128));

  let rootStartSector = ENDOFCHAIN;
  let rootStreamSize = 0;
  let summaryEntry: { startSector: number; streamSize: number } | null = null;

  for (let i = 0; i < entryCount; i++) {
    const off = i * 128;
    const nameLen = readU16Le(dirBytes, off + 64);
    const objType = dirBytes[off + 66];
    const name = decodeUtf16LeName(dirBytes, off, nameLen);
    const startSector = readU32Le(dirBytes, off + 116);
    const sizeLow = readU32Le(dirBytes, off + 120);

    if (objType === 5) {
      // Root Entry
      rootStartSector = startSector;
      rootStreamSize = sizeLow;
    } else if (objType === 2 && name.toLowerCase().endsWith('summaryinformation')) {
      summaryEntry = { startSector, streamSize: sizeLow };
    }
  }

  if (!summaryEntry) {
    return {
      isValidOleMagic: true,
      isValidCfbStructure: true,
      structureVerified: true,
      cfbMajorVersion: majorVersion,
      sectorSize,
      hasSummaryInformation: false,
      templateRaw: null,
      architecture: 'UNKNOWN',
      architectureLabel: 'Arsitektur MSI tidak tercantum',
      title: null,
      author: null,
      comments: null,
      isIa64: false,
    };
  }

  let summaryStream: Uint8Array;
  if (summaryEntry.streamSize > 0 && summaryEntry.streamSize < miniStreamCutoff && numMiniFatSectors > 0) {
    const miniFatBytes = readCfbChain(bytes, fat, firstMiniFatSector, sectorSize);
    const miniFat: number[] = [];
    for (let i = 0; i + 3 < miniFatBytes.length; i += 4) {
      miniFat.push(readU32Le(miniFatBytes, i));
    }
    const miniStream = readCfbChain(bytes, fat, rootStartSector, sectorSize, rootStreamSize);
    summaryStream = readMiniChain(
      miniStream,
      miniFat,
      summaryEntry.startSector,
      miniSectorSize,
      summaryEntry.streamSize
    );
  } else {
    summaryStream = readCfbChain(
      bytes,
      fat,
      summaryEntry.startSector,
      sectorSize,
      summaryEntry.streamSize
    );
  }

  const summary = parseSummaryInformation(summaryStream);
  const archInfo = mapMsiTemplateToArch(summary.template);

  return {
    isValidOleMagic: true,
    isValidCfbStructure: true,
    structureVerified: true,
    cfbMajorVersion: majorVersion,
    sectorSize,
    hasSummaryInformation: true,
    templateRaw: summary.template,
    architecture: archInfo.architecture,
    architectureLabel: archInfo.architectureLabel,
    title: summary.title,
    author: summary.author,
    comments: summary.comments,
    isIa64: archInfo.isIa64,
  };
}

function encodePropertyLpStr(str: string): Uint8Array {
  const bytes = new Uint8Array(str.length + 1);
  for (let i = 0; i < str.length; i++) {
    bytes[i] = str.charCodeAt(i) & 0x7f;
  }
  bytes[str.length] = 0;
  const paddedLen = Math.ceil(bytes.length / 4) * 4;
  const out = new Uint8Array(8 + paddedLen);
  writeU32Le(out, 0, 0x001e); // VT_LPSTR
  writeU32Le(out, 4, bytes.length);
  out.set(bytes, 8);
  return out;
}

/**
 * Builds a minimal spec-compliant OLE Compound File Binary (v3, 512B sectors) containing
 * a real `\x05SummaryInformation` stream with PID_TEMPLATE (and optional title/author).
 * Used for deterministic unit testing and UI diagnostic previews.
 */
export function buildSyntheticMsiBytesForTest(
  template: string | null,
  title?: string,
  author?: string
): Uint8Array {
  const sectorSize = 512;
  // Layout:
  // Header (512B)
  // Sector 0: FAT
  // Sector 1: Directory (Root Entry + \x05SummaryInformation)
  // Sector 2..N: SummaryInformation stream (stored in regular FAT sector >= 4096 cutoff or directly referenced)
  const props: Array<{ id: number; data: Uint8Array }> = [];
  if (title) props.push({ id: 2, data: encodePropertyLpStr(title) });
  if (author) props.push({ id: 4, data: encodePropertyLpStr(author) });
  if (template) props.push({ id: 7, data: encodePropertyLpStr(template) });

  const headerSize = 48; // PropertySetStream header (28) + FMTID (16) + offset (4)
  const tableOffset = 8 + props.length * 8;
  let dataCursor = tableOffset;
  const propOffsets = props.map((p) => {
    const off = dataCursor;
    dataCursor += p.data.length;
    return off;
  });
  const sectionSize = dataCursor;
  const streamBytes = new Uint8Array(Math.max(headerSize + sectionSize, 4096));
  // Byte order little-endian + format 0
  writeU16Le(streamBytes, 0, 0xfffe);
  writeU16Le(streamBytes, 2, 0);
  writeU32Le(streamBytes, 4, 0x00020a05);
  writeU32Le(streamBytes, 24, 1); // 1 property set
  // FMTID_SummaryInformation (F29F85E0-4FF9-1068-AB91-08002B27B3D9)
  streamBytes.set(
    [
      0xe0, 0x85, 0x9f, 0xf2, 0xf9, 0x4f, 0x68, 0x10, 0xab, 0x91, 0x08, 0x00, 0x2b, 0x27,
      0xb3, 0xd9,
    ],
    28
  );
  writeU32Le(streamBytes, 44, headerSize);
  writeU32Le(streamBytes, headerSize, sectionSize);
  writeU32Le(streamBytes, headerSize + 4, props.length);
  for (let i = 0; i < props.length; i++) {
    writeU32Le(streamBytes, headerSize + 8 + i * 8, props[i].id);
    writeU32Le(streamBytes, headerSize + 8 + i * 8 + 4, propOffsets[i]);
    streamBytes.set(props[i].data, headerSize + propOffsets[i]);
  }

  const streamSectorCount = Math.ceil(streamBytes.length / sectorSize);
  const totalSectors = 2 + streamSectorCount; // Sector 0=FAT, Sector 1=Dir, Sector 2..=Stream
  const file = new Uint8Array((1 + totalSectors) * sectorSize);

  // CFB Header
  file.set(MSI_OLE_MAGIC, 0);
  writeU16Le(file, 0x18, 0x003e); // minor version
  writeU16Le(file, 0x1a, 0x0003); // major version 3
  writeU16Le(file, 0x1c, 0xfffe); // byte order
  writeU16Le(file, 0x1e, 9); // sectorShift = 512B
  writeU16Le(file, 0x20, 6); // miniSectorShift = 64B
  writeU32Le(file, 0x2c, 1); // numFatSectors
  writeU32Le(file, 0x30, 1); // firstDirSector = Sector 1
  writeU32Le(file, 0x38, 4096); // miniStreamCutoff
  writeU32Le(file, 0x3c, ENDOFCHAIN); // firstMiniFatSector
  writeU32Le(file, 0x40, 0); // numMiniFatSectors
  writeU32Le(file, 0x44, ENDOFCHAIN); // firstDifatSector
  writeU32Le(file, 0x48, 0); // numDifatSectors
  writeU32Le(file, 0x4c, 0); // DIFAT[0] = Sector 0
  for (let i = 1; i < 109; i++) {
    writeU32Le(file, 0x4c + i * 4, FREESECT);
  }

  // Sector 0: FAT
  const fatOff = sectorOffset(0, sectorSize);
  writeU32Le(file, fatOff + 0, FATSECT);
  writeU32Le(file, fatOff + 4, ENDOFCHAIN); // Sector 1 = Dir
  for (let s = 0; s < streamSectorCount; s++) {
    const sid = 2 + s;
    const next = s === streamSectorCount - 1 ? ENDOFCHAIN : sid + 1;
    writeU32Le(file, fatOff + sid * 4, next);
  }
  for (let s = totalSectors; s < sectorSize / 4; s++) {
    writeU32Le(file, fatOff + s * 4, FREESECT);
  }

  // Sector 1: Directory
  const dirOff = sectorOffset(1, sectorSize);
  const writeDirName = (entryOff: number, name: string) => {
    for (let i = 0; i < name.length; i++) {
      writeU16Le(file, entryOff + i * 2, name.charCodeAt(i));
    }
    writeU16Le(file, entryOff + name.length * 2, 0);
    writeU16Le(file, entryOff + 64, (name.length + 1) * 2);
  };
  // Entry 0: Root Entry
  writeDirName(dirOff, 'Root Entry');
  file[dirOff + 66] = 5; // Root Storage
  writeU32Le(file, dirOff + 68, FREESECT);
  writeU32Le(file, dirOff + 72, FREESECT);
  writeU32Le(file, dirOff + 76, 1); // child = Entry 1
  writeU32Le(file, dirOff + 116, ENDOFCHAIN);
  writeU32Le(file, dirOff + 120, 0);

  // Entry 1: \x05SummaryInformation
  const sumEntryOff = dirOff + 128;
  writeDirName(sumEntryOff, '\u0005SummaryInformation');
  file[sumEntryOff + 66] = 2; // Stream
  writeU32Le(file, sumEntryOff + 68, FREESECT);
  writeU32Le(file, sumEntryOff + 72, FREESECT);
  writeU32Le(file, sumEntryOff + 76, FREESECT);
  writeU32Le(file, sumEntryOff + 116, 2); // starts at Sector 2
  writeU32Le(file, sumEntryOff + 120, streamBytes.length);

  // Sectors 2..N: SummaryInformation bytes
  file.set(streamBytes, sectorOffset(2, sectorSize));
  return file;
}
