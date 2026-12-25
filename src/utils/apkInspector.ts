import JSZip from 'jszip';
import { computeSha256Hex, detectZipMagic } from './cryptoAndApk';

export type ApkArm64Status =
  | 'arm64_only'
  | 'multi_abi_with_arm64'
  | 'no_native_libs'
  | 'incompatible_abi'
  | 'invalid_archive';

export interface ApkNativeLibraryEntry {
  path: string;
  abi: string;
  sizeBytes: number;
}

export interface ApkFullInspectionReport {
  fileName: string;
  sizeBytes: number;
  sha256: string;
  isZipSignatureValid: boolean;
  magicHex: string;
  hasApkExtension: boolean;
  hasAndroidManifest: boolean;
  hasResourcesArsc: boolean;
  dexCount: number;
  entryCount: number;
  totalUncompressedBytes: number;
  compressionRatio: number;
  declaredAbis: string[];
  foreignAbis: string[];
  hasArm64V8a: boolean;
  nativeLibraries: ApkNativeLibraryEntry[];
  v1SignatureEntries: string[];
  arm64Status: ApkArm64Status;
  arm64Compliant: boolean;
  installSupportedInBrowser: false;
  notes: string[];
  blockingErrors: string[];
}

export type PackageInstallerStatusKey =
  | 'STATUS_PENDING_USER_ACTION'
  | 'STATUS_SUCCESS'
  | 'STATUS_FAILURE'
  | 'STATUS_FAILURE_ABORTED'
  | 'STATUS_FAILURE_BLOCKED'
  | 'STATUS_FAILURE_CONFLICT'
  | 'STATUS_FAILURE_INCOMPATIBLE'
  | 'STATUS_FAILURE_INVALID'
  | 'STATUS_FAILURE_STORAGE';

export interface PackageInstallerStatusInfo {
  key: PackageInstallerStatusKey;
  code: number;
  label: string;
  recoverable: boolean;
  recoveryHint: string;
}

export const PACKAGE_INSTALLER_STATUS_CATALOG: PackageInstallerStatusInfo[] = [
  {
    key: 'STATUS_PENDING_USER_ACTION',
    code: -1,
    label: 'Menunggu Persetujuan Pengguna',
    recoverable: true,
    recoveryHint:
      'Android membuka dialog konfirmasi sistem (Intent.EXTRA_INTENT). NEXORA tidak pernah melewati langkah ini.',
  },
  {
    key: 'STATUS_SUCCESS',
    code: 0,
    label: 'Instalasi Berhasil',
    recoverable: false,
    recoveryHint: 'Paket telah dipasang secara resmi oleh sistem Android.',
  },
  {
    key: 'STATUS_FAILURE_ABORTED',
    code: 3,
    label: 'Dibatalkan Pengguna / Sistem',
    recoverable: true,
    recoveryHint: 'Pengguna membatalkan dialog konfirmasi atau sesi dihentikan. Anda dapat mengulang sesi baru.',
  },
  {
    key: 'STATUS_FAILURE_BLOCKED',
    code: 2,
    label: 'Diblokir Kebijakan Keamanan',
    recoverable: true,
    recoveryHint:
      'Periksa izin "Instal aplikasi tidak dikenal" (REQUEST_INSTALL_PACKAGES) atau kebijakan Play Protect/MDM.',
  },
  {
    key: 'STATUS_FAILURE_CONFLICT',
    code: 5,
    label: 'Konflik Tanda Tangan / Paket',
    recoverable: true,
    recoveryHint:
      'Paket dengan nama sama sudah terpasang menggunakan tanda tangan berbeda. Copot versi lama bila aman.',
  },
  {
    key: 'STATUS_FAILURE_INCOMPATIBLE',
    code: 7,
    label: 'ABI / SDK Tidak Kompatibel',
    recoverable: false,
    recoveryHint:
      'Pastikan APK menyediakan native library arm64-v8a dan mendukung versi Android perangkat (API 29+).',
  },
  {
    key: 'STATUS_FAILURE_INVALID',
    code: 4,
    label: 'Berkas APK Tidak Valid',
    recoverable: true,
    recoveryHint:
      'Arsip korup atau tanda tangan V2/V3 tidak lolos verifikasi. Periksa SHA-256 dan unduh ulang dari sumber resmi.',
  },
  {
    key: 'STATUS_FAILURE_STORAGE',
    code: 6,
    label: 'Ruang Penyimpanan Penuh',
    recoverable: true,
    recoveryHint: 'Kosongkan ruang penyimpanan internal perangkat lalu mulai ulang sesi PackageInstaller.',
  },
  {
    key: 'STATUS_FAILURE',
    code: 1,
    label: 'Kegagalan Umum PackageInstaller',
    recoverable: true,
    recoveryHint: 'Periksa log NEXORA/ApkInstaller dan pastikan berkas SAF masih memiliki izin baca.',
  },
];

export function evaluatePackageInstallerStatus(
  key: PackageInstallerStatusKey
): PackageInstallerStatusInfo {
  return (
    PACKAGE_INSTALLER_STATUS_CATALOG.find((item) => item.key === key) ??
    PACKAGE_INSTALLER_STATUS_CATALOG[PACKAGE_INSTALLER_STATUS_CATALOG.length - 1]
  );
}

export async function inspectApkBytes(
  fileName: string,
  data: Uint8Array | ArrayBuffer
): Promise<ApkFullInspectionReport> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  const { isZip, magicHex } = detectZipMagic(bytes.slice(0, 8));
  const sha256 = await computeSha256Hex(bytes);
  const hasApkExtension = fileName.toLowerCase().endsWith('.apk');

  const notes: string[] = [];
  const blockingErrors: string[] = [];

  if (!hasApkExtension) {
    notes.push('Ekstensi bukan .apk — Android PackageInstaller biasanya menolak ekstensi lain.');
  }

  if (!isZip) {
    blockingErrors.push('Magic bytes bukan arsip ZIP/APK valid (diharapkan 50 4B 03 04).');
    notes.push('Instalasi APK tidak tersedia di browser dan ditolak sebelum masuk sesi PackageInstaller.');
    return {
      fileName,
      sizeBytes: bytes.byteLength,
      sha256,
      isZipSignatureValid: false,
      magicHex,
      hasApkExtension,
      hasAndroidManifest: false,
      hasResourcesArsc: false,
      dexCount: 0,
      entryCount: 0,
      totalUncompressedBytes: 0,
      compressionRatio: 0,
      declaredAbis: [],
      foreignAbis: [],
      hasArm64V8a: false,
      nativeLibraries: [],
      v1SignatureEntries: [],
      arm64Status: 'invalid_archive',
      arm64Compliant: false,
      installSupportedInBrowser: false,
      notes,
      blockingErrors,
    };
  }

  let hasAndroidManifest = false;
  let hasResourcesArsc = false;
  let dexCount = 0;
  let entryCount = 0;
  let totalUncompressedBytes = 0;
  const nativeLibraries: ApkNativeLibraryEntry[] = [];
  const abiSet = new Set<string>();
  const v1SignatureEntries: string[] = [];

  try {
    const zip = await JSZip.loadAsync(bytes);
    const entries = Object.values(zip.files);
    for (const entry of entries) {
      if (entry.dir) continue;
      entryCount++;
      const name = entry.name;
      // Access JSZip internal uncompressed size if available safely
      const rawSize = (entry as unknown as { _data?: { uncompressedSize?: number } })._data
        ?.uncompressedSize;
      const entrySize = typeof rawSize === 'number' && Number.isFinite(rawSize) ? rawSize : 0;
      totalUncompressedBytes += entrySize;

      if (name === 'AndroidManifest.xml') {
        hasAndroidManifest = true;
      } else if (name === 'resources.arsc') {
        hasResourcesArsc = true;
      } else if (/^classes[0-9]*\.dex$/.test(name)) {
        dexCount++;
      } else if (name.startsWith('lib/') && name.endsWith('.so')) {
        const parts = name.split('/');
        if (parts.length >= 3) {
          const abi = parts[1];
          abiSet.add(abi);
          nativeLibraries.push({ path: name, abi, sizeBytes: entrySize });
        }
      } else if (
        name.startsWith('META-INF/') &&
        (name.endsWith('.RSA') ||
          name.endsWith('.DSA') ||
          name.endsWith('.EC') ||
          name.endsWith('.SF'))
      ) {
        v1SignatureEntries.push(name);
      }
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'arsip ZIP rusak atau terpotong';
    blockingErrors.push(`Gagal mengurai struktur ZIP APK: ${msg}.`);
    return {
      fileName,
      sizeBytes: bytes.byteLength,
      sha256,
      isZipSignatureValid: true,
      magicHex,
      hasApkExtension,
      hasAndroidManifest: false,
      hasResourcesArsc: false,
      dexCount: 0,
      entryCount: 0,
      totalUncompressedBytes: 0,
      compressionRatio: 0,
      declaredAbis: [],
      foreignAbis: [],
      hasArm64V8a: false,
      nativeLibraries: [],
      v1SignatureEntries: [],
      arm64Status: 'invalid_archive',
      arm64Compliant: false,
      installSupportedInBrowser: false,
      notes,
      blockingErrors,
    };
  }

  if (!hasAndroidManifest) {
    blockingErrors.push('AndroidManifest.xml tidak ditemukan di dalam arsip APK.');
  }
  if (dexCount === 0) {
    notes.push('Tidak ditemukan classes*.dex (mungkin split resource APK atau arsip ZIP biasa).');
  }

  const declaredAbis = Array.from(abiSet).sort();
  const hasArm64V8a = abiSet.has('arm64-v8a');
  const foreignAbis = declaredAbis.filter((abi) => abi !== 'arm64-v8a');

  let arm64Status: ApkArm64Status;
  if (!hasAndroidManifest) {
    arm64Status = 'invalid_archive';
  } else if (declaredAbis.length === 0) {
    arm64Status = 'no_native_libs';
    notes.push('Tidak ada native library (.so); APK DEX/resource murni kompatibel dengan ARM64.');
  } else if (hasArm64V8a && foreignAbis.length === 0) {
    arm64Status = 'arm64_only';
    notes.push('Hanya berisi native library arm64-v8a (sesuai kebijakan ABI NEXORA).');
  } else if (hasArm64V8a && foreignAbis.length > 0) {
    arm64Status = 'multi_abi_with_arm64';
    notes.push(
      `APK multi-ABI: mengandung arm64-v8a serta ABI tambahan (${foreignAbis.join(', ')}).`
    );
  } else {
    arm64Status = 'incompatible_abi';
    blockingErrors.push(
      `APK tidak menyediakan lib/arm64-v8a/ (hanya ditemukan: ${foreignAbis.join(', ')}).`
    );
  }

  if (v1SignatureEntries.length === 0) {
    notes.push(
      'Tidak ditemukan blok tanda tangan V1 (META-INF); verifikasi V2/V3/V4 dilakukan Android PackageInstaller.'
    );
  }
  notes.push('Browser tidak dapat memasang APK Android secara langsung.');

  const compressionRatio =
    totalUncompressedBytes > 0
      ? Math.max(0, Math.round((1 - bytes.byteLength / totalUncompressedBytes) * 100))
      : 0;

  const arm64Compliant =
    blockingErrors.length === 0 &&
    arm64Status !== 'invalid_archive' &&
    arm64Status !== 'incompatible_abi';

  return {
    fileName,
    sizeBytes: bytes.byteLength,
    sha256,
    isZipSignatureValid: true,
    magicHex,
    hasApkExtension,
    hasAndroidManifest,
    hasResourcesArsc,
    dexCount,
    entryCount,
    totalUncompressedBytes,
    compressionRatio,
    declaredAbis,
    foreignAbis,
    hasArm64V8a,
    nativeLibraries: nativeLibraries.sort((a, b) => a.path.localeCompare(b.path)),
    v1SignatureEntries: v1SignatureEntries.sort(),
    arm64Status,
    arm64Compliant,
    installSupportedInBrowser: false,
    notes,
    blockingErrors,
  };
}

export async function inspectApkFile(file: File): Promise<ApkFullInspectionReport> {
  const buf = await file.arrayBuffer();
  return inspectApkBytes(file.name, buf);
}

export type ExplorerSortField = 'name' | 'size' | 'date' | 'type';

export interface ExplorerSortableEntry {
  name: string;
  isDirectory: boolean;
  sizeBytes: number;
  lastModifiedMs: number;
  extension: string;
}

export function sortExplorerEntries<T extends ExplorerSortableEntry>(
  entries: T[],
  field: ExplorerSortField,
  ascending: boolean
): T[] {
  const sorted = [...entries].sort((a, b) => {
    // Directories always stay pinned before files
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;

    let cmp = 0;
    switch (field) {
      case 'name':
        cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
        break;
      case 'size':
        cmp = a.sizeBytes - b.sizeBytes;
        break;
      case 'date':
        cmp = a.lastModifiedMs - b.lastModifiedMs;
        break;
      case 'type':
        cmp = a.extension.toLowerCase().localeCompare(b.extension.toLowerCase());
        break;
    }
    if (cmp === 0) {
      cmp = a.name.toLowerCase().localeCompare(b.name.toLowerCase());
    }
    return ascending ? cmp : -cmp;
  });
  return sorted;
}

export function getFileExtension(name: string): string {
  const idx = name.lastIndexOf('.');
  if (idx <= 0 || idx === name.length - 1) return '';
  return name.slice(idx + 1).toLowerCase();
}
