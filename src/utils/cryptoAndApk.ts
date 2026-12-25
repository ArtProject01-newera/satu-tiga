export function normalizeSha256(input: string): string {
  return input.trim().toLowerCase().replace(/^sha256:/, '').replace(/\s+/g, '');
}

export function isValidSha256Hex(input: string): boolean {
  return /^[a-f0-9]{64}$/.test(normalizeSha256(input));
}

export function compareSha256(actual: string, expected: string): {
  validFormat: boolean;
  matches: boolean;
  normalizedActual: string;
  normalizedExpected: string;
} {
  const normalizedActual = normalizeSha256(actual);
  const normalizedExpected = normalizeSha256(expected);
  const validFormat = isValidSha256Hex(normalizedActual) && isValidSha256Hex(normalizedExpected);
  return {
    validFormat,
    matches: validFormat && normalizedActual === normalizedExpected,
    normalizedActual,
    normalizedExpected,
  };
}

export async function computeSha256Hex(data: ArrayBuffer | Uint8Array): Promise<string> {
  const view = data instanceof Uint8Array ? data : new Uint8Array(data);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', copy.buffer);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export function detectZipMagic(headerBytes: Uint8Array): {
  isZip: boolean;
  magicHex: string;
} {
  if (headerBytes.length < 4) {
    return { isZip: false, magicHex: Array.from(headerBytes).map((b) => b.toString(16).padStart(2, '0')).join(' ').toUpperCase() };
  }
  const magicHex = Array.from(headerBytes.slice(0, 4))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join(' ')
    .toUpperCase();
  // Local file header PK\x03\x04 (50 4B 03 04) or empty archive PK\x05\x06
  const isZip =
    headerBytes[0] === 0x50 &&
    headerBytes[1] === 0x4b &&
    ((headerBytes[2] === 0x03 && headerBytes[3] === 0x04) ||
      (headerBytes[2] === 0x05 && headerBytes[3] === 0x06));
  return { isZip, magicHex };
}

export interface RuntimeInstallPolicyInput {
  officialSourceVerified: boolean;
  checksumMatched: boolean;
  licenseAccepted: boolean;
  userConsentGranted: boolean;
  abiIsArm64V8a: boolean;
  isBox64Adapter: boolean;
  box64CompatibilityValidated: boolean;
}

export interface RuntimeInstallPolicyResult {
  allowed: boolean;
  blockingReasons: string[];
}

export function evaluateRuntimePolicy(input: RuntimeInstallPolicyInput): RuntimeInstallPolicyResult {
  const blockingReasons: string[] = [];

  if (!input.abiIsArm64V8a) {
    blockingReasons.push('Hanya ABI arm64-v8a yang diizinkan untuk target NEXORA.');
  }
  if (!input.officialSourceVerified) {
    blockingReasons.push('Sumber distribusi resmi belum terverifikasi.');
  }
  if (!input.checksumMatched) {
    blockingReasons.push('Checksum SHA-256 belum cocok atau belum diverifikasi.');
  }
  if (!input.licenseAccepted) {
    blockingReasons.push('Lisensi komponen runtime belum disetujui.');
  }
  if (!input.userConsentGranted) {
    blockingReasons.push('Persetujuan eksplisit pengguna belum diberikan.');
  }
  if (input.isBox64Adapter && !input.box64CompatibilityValidated) {
    blockingReasons.push(
      'Box64 belum tervalidasi kompatibel dengan Wine Android (bionic/seccomp/W^X).'
    );
  }

  return {
    allowed: blockingReasons.length === 0,
    blockingReasons,
  };
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${Math.round(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
