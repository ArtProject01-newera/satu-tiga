import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from './applicationLaunchManager';
import type { GraphicsPreference } from './gpuManager';

export type Box64SmartStatus =
  | 'VALIDATED'
  | 'NEEDS_VALIDATION'
  | 'INVALID'
  | 'VALIDATING';

export type Box64CheckState = 'PASS' | 'WARN' | 'FAIL' | 'PENDING';

export interface Box64ValidationCheckItem {
  id:
    | 'binary_exists'
    | 'arm64_arch'
    | 'dependencies'
    | 'integrity'
    | 'execution'
    | 'runtime_config';
  label: string;
  state: Box64CheckState;
  detail: string;
  repairable: boolean;
}

export interface Box64SafeRepairAction {
  key: 'runtimeIsolationEnabled' | 'httpsOnlyDownloads' | 'graphicsPreference';
  label: string;
  fromValue: string;
  toValue: string;
  newValue: boolean | GraphicsPreference;
  reason: string;
}

export interface Box64ValidationInput {
  bridgeAvailable: boolean;
  nativeSnapshot: NativeRuntimeSnapshot | null;
  deviceReport: NativeRuntimeDeviceReport | null;
  box64Version: string | null;
  box64TestStatus: 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED' | null;
  box64TestDetail?: string | null;
  graphicsPreference: GraphicsPreference;
  runtimeIsolationEnabled: boolean;
  httpsOnlyDownloads: boolean;
}

export interface Box64ValidationResult {
  status: Box64SmartStatus;
  statusLabel: string;
  fingerprint: string;
  checkedAtIso: string;
  box64Version: string | null;
  sourceArch: string;
  targetArch: string;
  checks: Box64ValidationCheckItem[];
  safeRepairs: Box64SafeRepairAction[];
  manualActions: string[];
  summary: string;
  reusedFromMemory: boolean;
  invalidationReason: string | null;
}

export interface Box64PersistedValidation {
  fingerprint: string;
  result: Omit<Box64ValidationResult, 'reusedFromMemory' | 'invalidationReason'>;
}

export const BOX64_VALIDATION_STORAGE_KEY = 'nexora.box64.validation.v1';

export const BOX64_STATUS_META: Record<
  Box64SmartStatus,
  { label: string; shortLabel: string; dotClass: string; textClass: string; bgClass: string; borderClass: string }
> = {
  VALIDATED: {
    label: 'VALIDATED',
    shortLabel: 'VALIDATED',
    dotClass: 'bg-emerald-500',
    textClass: 'text-emerald-700 dark:text-emerald-300',
    bgClass: 'bg-emerald-500/12',
    borderClass: 'border-emerald-500/35',
  },
  NEEDS_VALIDATION: {
    label: 'NEEDS VALIDATION',
    shortLabel: 'NEEDS VALIDATION',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-500/12',
    borderClass: 'border-amber-500/35',
  },
  INVALID: {
    label: 'INVALID',
    shortLabel: 'INVALID',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-500/12',
    borderClass: 'border-rose-500/35',
  },
  VALIDATING: {
    label: 'VALIDATING',
    shortLabel: 'VALIDATING',
    dotClass: 'bg-sky-500 animate-pulse',
    textClass: 'text-sky-700 dark:text-sky-300',
    bgClass: 'bg-sky-500/12',
    borderClass: 'border-sky-500/35',
  },
};

function stableSort(list: readonly string[] | undefined | null): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.map((v) => String(v).trim()))).sort();
}

/**
 * Deterministic fingerprint covering binary presence/state, Box64 version,
 * dependencies, host ABI/GPU probe, and runtime security/graphics config.
 * Any change automatically invalidates validation memory.
 */
export function computeBox64ValidationFingerprint(input: Box64ValidationInput): string {
  const payload = {
    bridge: input.bridgeAvailable,
    version: input.box64Version?.trim() || 'none',
    runtimeState: input.nativeSnapshot?.state || 'NONE',
    verified: stableSort(input.nativeSnapshot?.verifiedComponentIds),
    missing: stableSort(input.nativeSnapshot?.missingRequired),
    failed: stableSort(input.nativeSnapshot?.failedComponentIds),
    primaryAbi: input.deviceReport?.primaryAbi || 'unknown',
    supportedAbis: stableSort(input.deviceReport?.supportedAbis),
    nativeArm64Probe: Boolean(input.deviceReport?.nativeArm64Probe),
    hasVulkanLoader: input.deviceReport?.hasVulkanLoader ?? null,
    testStatus: input.box64TestStatus || 'NONE',
    graphicsPreference: input.graphicsPreference,
    runtimeIsolationEnabled: input.runtimeIsolationEnabled,
    httpsOnlyDownloads: input.httpsOnlyDownloads,
  };
  return JSON.stringify(payload);
}

export function extractBox64VersionFromLogs(
  nativeSnapshot: NativeRuntimeSnapshot | null,
  fallbackCatalogVersion: string | null = null
): string | null {
  const logs = nativeSnapshot?.logs;
  if (Array.isArray(logs)) {
    for (let i = logs.length - 1; i >= 0; i--) {
      const msg = String(logs[i]?.message || '');
      const match = msg.match(/box64-dynarec@([A-Za-z0-9._+-]+)/i);
      if (match?.[1] && match[1] !== '?') {
        return match[1];
      }
      const verMatch = msg.match(/\bBox64\s+v?(\d+\.\d+(?:\.\d+)?[A-Za-z0-9._-]*)\b/i);
      if (verMatch?.[1]) {
        return verMatch[1];
      }
    }
  }
  return fallbackCatalogVersion;
}

export function parseBox64TestFromBridgeJson(rawJson: string | null | undefined): {
  status: 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED' | null;
  detail: string | null;
} {
  if (!rawJson) return { status: null, detail: null };
  try {
    const parsed = JSON.parse(rawJson) as {
      results?: Array<{ id?: string; status?: string; detail?: string; message?: string }>;
    };
    const item = parsed.results?.find((r) => r.id === 'box64_execution');
    if (!item) return { status: null, detail: null };
    const status = String(item.status || '').toUpperCase();
    if (status === 'PASSED' || status === 'FAILED' || status === 'SKIPPED' || status === 'UNSUPPORTED') {
      return {
        status,
        detail: item.detail || item.message || null,
      };
    }
    return { status: null, detail: item.detail || item.message || null };
  } catch {
    return { status: null, detail: null };
  }
}

export function planSafeBox64Repairs(input: Box64ValidationInput): Box64SafeRepairAction[] {
  const actions: Box64SafeRepairAction[] = [];
  if (!input.runtimeIsolationEnabled) {
    actions.push({
      key: 'runtimeIsolationEnabled',
      label: 'Aktifkan isolasi runtime filesDir',
      fromValue: 'Nonaktif',
      toValue: 'Aktif',
      newValue: true,
      reason: 'Isolasi runtime mencegah akses tidak aman antar container dan binary Box64.',
    });
  }
  if (!input.httpsOnlyDownloads) {
    actions.push({
      key: 'httpsOnlyDownloads',
      label: 'Aktifkan kebijakan unduhan HTTPS-only',
      fromValue: 'Nonaktif',
      toValue: 'Aktif',
      newValue: true,
      reason: 'Artefak Box64 wajib diunduh hanya melalui HTTPS resmi sebelum verifikasi SHA-256.',
    });
  }
  if (
    input.graphicsPreference === 'vulkan' &&
    input.deviceReport &&
    input.deviceReport.hasVulkanLoader === false
  ) {
    actions.push({
      key: 'graphicsPreference',
      label: 'Alihkan backend grafis Vulkan ke Auto',
      fromValue: 'VULKAN',
      toValue: 'AUTO',
      newValue: 'auto',
      reason: 'Loader libvulkan.so tidak terdeteksi pada perangkat; mode Auto memakai fallback aman tanpa menghapus binary.',
    });
  }
  return actions;
}

/**
 * Evaluates all 6 real Box64 validation checks honestly.
 * Status becomes VALIDATED ONLY when every check genuinely returns PASS on a native ARM64 host.
 */
export function evaluateBox64Validation(
  input: Box64ValidationInput,
  nowIso: string = new Date().toISOString()
): Box64ValidationResult {
  const fingerprint = computeBox64ValidationFingerprint(input);
  const verifiedIds = stableSort(input.nativeSnapshot?.verifiedComponentIds);
  const missingIds = stableSort(input.nativeSnapshot?.missingRequired);
  const failedIds = stableSort(input.nativeSnapshot?.failedComponentIds);
  const runtimeState = input.nativeSnapshot?.state || 'NOT_INSTALLED';
  const hasBox64Verified = verifiedIds.includes('box64-dynarec');
  const box64Failed = failedIds.includes('box64-dynarec');
  const box64Missing = missingIds.includes('box64-dynarec');
  const hasWineVerified = verifiedIds.includes('wine-arm64');
  const hasMesaVerified =
    verifiedIds.includes('mesa-fallback') || verifiedIds.includes('mesa-turnip');

  const safeRepairs = planSafeBox64Repairs(input);
  const manualActions: string[] = [];

  // 1) Binary existence
  let binaryCheck: Box64ValidationCheckItem;
  if (!input.bridgeAvailable) {
    binaryCheck = {
      id: 'binary_exists',
      label: 'Keberadaan Binary Box64',
      state: 'WARN',
      detail:
        'Mode Web Preview tidak memiliki akses filesDir Android; verifikasi binary box64-dynarec hanya bisa dilakukan di APK Android ARM64.',
      repairable: false,
    };
    manualActions.push('Jalankan halaman Runtime & Components di APK Android 10+ arm64-v8a untuk memeriksa binary box64-dynarec nyata.');
  } else if (box64Failed) {
    binaryCheck = {
      id: 'binary_exists',
      label: 'Keberadaan Binary Box64',
      state: 'FAIL',
      detail: 'Komponen box64-dynarec dilaporkan gagal dipasang atau korup oleh native installer.',
      repairable: false,
    };
    manualActions.push('Jalankan Repair Installation atau pasang ulang paket resmi box64-dynarec (arm64-v8a) dengan SHA-256 valid.');
  } else if (hasBox64Verified) {
    binaryCheck = {
      id: 'binary_exists',
      label: 'Keberadaan Binary Box64',
      state: 'PASS',
      detail: `Binary box64-dynarec terpasang dan terdaftar pada filesDir${input.box64Version ? ` (v${input.box64Version})` : ''}.`,
      repairable: false,
    };
  } else {
    binaryCheck = {
      id: 'binary_exists',
      label: 'Keberadaan Binary Box64',
      state: box64Missing || runtimeState === 'RUNTIME_MISSING' ? 'WARN' : 'PENDING',
      detail: 'Binary box64-dynarec belum terdeteksi terpasang di penyimpanan privat aplikasi.',
      repairable: false,
    };
    manualActions.push('Pasang paket resmi box64-dynarec ber-ABI arm64-v8a melalui Runtime Installer.');
  }

  // 2) Architecture ARM64
  let archCheck: Box64ValidationCheckItem;
  if (!input.bridgeAvailable || !input.deviceReport) {
    archCheck = {
      id: 'arm64_arch',
      label: 'Arsitektur Host & Target ARM64',
      state: 'WARN',
      detail: 'Target translasi x86_64 → arm64-v8a, namun probe JNI/ABI host belum tersedia pada sesi browser.',
      repairable: false,
    };
  } else if (
    input.deviceReport.primaryAbi !== 'arm64-v8a' ||
    input.deviceReport.nativeArm64Probe === false ||
    input.deviceReport.sdkInt < 29
  ) {
    archCheck = {
      id: 'arm64_arch',
      label: 'Arsitektur Host & Target ARM64',
      state: 'FAIL',
      detail: `Host ABI=${input.deviceReport.primaryAbi}, API=${input.deviceReport.sdkInt}, probeArm64=${input.deviceReport.nativeArm64Probe}. Wajib arm64-v8a & Android 10+ (API 29).`,
      repairable: false,
    };
    manualActions.push('Gunakan perangkat Android 10+ (API 29) dengan dukungan ABI arm64-v8a.');
  } else {
    archCheck = {
      id: 'arm64_arch',
      label: 'Arsitektur Host & Target ARM64',
      state: 'PASS',
      detail: `Host arm64-v8a terkonfirmasi (API ${input.deviceReport.sdkInt}) siap untuk target translasi x86_64 → ARM64.`,
      repairable: false,
    };
  }

  // 3) Dependencies (Wine + Mesa/Vulkan + Bionic)
  let depsCheck: Box64ValidationCheckItem;
  if (!input.bridgeAvailable) {
    depsCheck = {
      id: 'dependencies',
      label: 'Dependencies Runtime (Wine / Mesa / Bionic)',
      state: 'WARN',
      detail: 'Pemeriksaan dependency Wine ARM64, Mesa/Vulkan, dan linker Bionic memerlukan runtime Android native.',
      repairable: false,
    };
  } else if (hasWineVerified && hasMesaVerified) {
    const gfxLabel = input.deviceReport?.hasVulkanLoader ? 'Vulkan + Mesa' : 'Mesa/GLES fallback';
    depsCheck = {
      id: 'dependencies',
      label: 'Dependencies Runtime (Wine / Mesa / Bionic)',
      state: 'PASS',
      detail: `Dependency inti terverifikasi: wine-arm64 dan ${gfxLabel} tersedia untuk integrasi Bionic.`,
      repairable: false,
    };
  } else if (failedIds.includes('wine-arm64') || failedIds.includes('mesa-fallback')) {
    depsCheck = {
      id: 'dependencies',
      label: 'Dependencies Runtime (Wine / Mesa / Bionic)',
      state: 'FAIL',
      detail: 'Salah satu dependency inti (wine-arm64 / mesa-fallback) gagal verifikasi atau korup.',
      repairable: false,
    };
    manualActions.push('Perbaiki komponen Wine ARM64 dan Mesa/Vulkan sebelum memvalidasi ulang Box64.');
  } else {
    const absent: string[] = [];
    if (!hasWineVerified) absent.push('wine-arm64');
    if (!hasMesaVerified) absent.push('mesa-fallback/mesa-turnip');
    depsCheck = {
      id: 'dependencies',
      label: 'Dependencies Runtime (Wine / Mesa / Bionic)',
      state: 'WARN',
      detail: `Dependency belum lengkap: ${absent.join(', ')}.`,
      repairable: false,
    };
    manualActions.push(`Pasang komponen dependency yang hilang: ${absent.join(', ')}.`);
  }

  // 4) Integrity (SHA-256 marker & extraction health)
  let integrityCheck: Box64ValidationCheckItem;
  if (!input.bridgeAvailable) {
    integrityCheck = {
      id: 'integrity',
      label: 'Integritas File & SHA-256',
      state: 'WARN',
      detail: 'Marker SHA-256 dan validasi ELF64 EM_AARCH64 tidak dapat dibaca dari mode Web Preview.',
      repairable: false,
    };
  } else if (runtimeState === 'CHECKSUM_FAILED' || (runtimeState === 'INSTALLATION_FAILED' && box64Failed)) {
    integrityCheck = {
      id: 'integrity',
      label: 'Integritas File & SHA-256',
      state: 'FAIL',
      detail: input.nativeSnapshot?.message || 'Verifikasi checksum SHA-256 atau ekstraksi arsip Box64 gagal.',
      repairable: false,
    };
    manualActions.push('Unduh ulang arsip resmi box64-dynarec hingga lolos SHA-256 dan ekstraksi .tar.xz tanpa error.');
  } else if (hasBox64Verified && runtimeState === 'READY') {
    integrityCheck = {
      id: 'integrity',
      label: 'Integritas File & SHA-256',
      state: 'PASS',
      detail: 'Marker SHA-256, ukuran file, dan header ELF64 EM_AARCH64 Box64 terkonfirmasi sehat oleh native verifier.',
      repairable: false,
    };
  } else {
    integrityCheck = {
      id: 'integrity',
      label: 'Integritas File & SHA-256',
      state: hasBox64Verified ? 'WARN' : 'PENDING',
      detail: hasBox64Verified
        ? 'Binary terdeteksi namun status runtime belum READY — jalankan validasi penuh.'
        : 'Menunggu binary Box64 terpasang dan terverifikasi SHA-256.',
      repairable: false,
    };
  }

  // 5) Execution capability
  let execCheck: Box64ValidationCheckItem;
  if (!input.bridgeAvailable) {
    execCheck = {
      id: 'execution',
      label: 'Kemampuan Eksekusi (Bionic / seccomp / W^X)',
      state: 'WARN',
      detail: 'Uji eksekusi nyata `box64 --version` dan kebijakan seccomp/W^X tidak dapat dijalankan di browser.',
      repairable: false,
    };
  } else if (input.box64TestStatus === 'PASSED') {
    execCheck = {
      id: 'execution',
      label: 'Kemampuan Eksekusi (Bionic / seccomp / W^X)',
      state: 'PASS',
      detail: input.box64TestDetail || 'Self-test eksekusi Box64 (`box64_execution`) lulus di perangkat ARM64.',
      repairable: false,
    };
  } else if (input.box64TestStatus === 'FAILED') {
    execCheck = {
      id: 'execution',
      label: 'Kemampuan Eksekusi (Bionic / seccomp / W^X)',
      state: 'FAIL',
      detail: input.box64TestDetail || 'Uji eksekusi Box64 gagal (kemungkinan ketidakcocokan Bionic/glibc, seccomp, atau izin eksekusi).',
      repairable: false,
    };
    manualActions.push('Periksa log Box64 untuk memastikan binary dikompilasi untuk Android Bionic dan mematuhi kebijakan W^X.');
  } else {
    execCheck = {
      id: 'execution',
      label: 'Kemampuan Eksekusi (Bionic / seccomp / W^X)',
      state: 'WARN',
      detail: input.box64TestDetail || 'Belum ada hasil self-test eksekusi `box64_execution` dari perangkat.',
      repairable: false,
    };
    manualActions.push('Jalankan self-test runtime native untuk memverifikasi eksekusi Box64 di perangkat ini.');
  }

  // 6) Runtime configuration (safe auto-repairable!)
  let configCheck: Box64ValidationCheckItem;
  if (safeRepairs.length > 0) {
    configCheck = {
      id: 'runtime_config',
      label: 'Konfigurasi Runtime & Keamanan',
      state: 'FAIL',
      detail: `${safeRepairs.length} konfigurasi perlu diperbaiki: ${safeRepairs.map((r) => r.label).join('; ')}.`,
      repairable: true,
    };
  } else {
    configCheck = {
      id: 'runtime_config',
      label: 'Konfigurasi Runtime & Keamanan',
      state: 'PASS',
      detail: `Isolasi filesDir aktif, HTTPS-only aktif, backend grafis=${input.graphicsPreference.toUpperCase()}.`,
      repairable: false,
    };
  }

  const checks: Box64ValidationCheckItem[] = [
    binaryCheck,
    archCheck,
    depsCheck,
    integrityCheck,
    execCheck,
    configCheck,
  ];

  const hasFail = checks.some((c) => c.state === 'FAIL');
  const allPass = checks.every((c) => c.state === 'PASS');

  let status: Box64SmartStatus;
  let summary: string;
  if (allPass) {
    status = 'VALIDATED';
    summary = 'Seluruh pemeriksaan nyata Box64 lulus pada perangkat Android ARM64. Hasil disimpan ke memori validasi.';
  } else if (hasFail) {
    status = 'INVALID';
    const failedLabels = checks.filter((c) => c.state === 'FAIL').map((c) => c.label);
    summary = `Ditemukan masalah pada: ${failedLabels.join(', ')}. Periksa detail dan gunakan perbaikan aman bila tersedia.`;
  } else {
    status = 'NEEDS_VALIDATION';
    summary = input.bridgeAvailable
      ? 'Beberapa pemeriksaan nyata Box64 belum selesai atau binary belum lengkap. Status belum dapat diubah ke VALIDATED.'
      : 'Berjalan di mode Web Preview — validasi binary, SHA-256, dan eksekusi nyata hanya dapat lulus pada APK Android ARM64.';
  }

  return {
    status,
    statusLabel: BOX64_STATUS_META[status].label,
    fingerprint,
    checkedAtIso: nowIso,
    box64Version: input.box64Version,
    sourceArch: 'x86_64 (PE32+)',
    targetArch: 'arm64-v8a (Android Bionic)',
    checks,
    safeRepairs,
    manualActions: Array.from(new Set(manualActions)),
    summary,
    reusedFromMemory: false,
    invalidationReason: null,
  };
}

export function loadPersistedBox64Validation(): Box64PersistedValidation | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(BOX64_VALIDATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Box64PersistedValidation;
    if (!parsed?.fingerprint || !parsed?.result || parsed.result.status === 'VALIDATING') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function savePersistedBox64Validation(result: Box64ValidationResult): void {
  try {
    if (typeof localStorage === 'undefined' || result.status === 'VALIDATING') return;
    const { reusedFromMemory: _r, invalidationReason: _i, ...persistedResult } = result;
    const payload: Box64PersistedValidation = {
      fingerprint: result.fingerprint,
      result: persistedResult,
    };
    localStorage.setItem(BOX64_VALIDATION_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // ignore quota errors
  }
}

export function resolveBox64ValidationMemory(
  input: Box64ValidationInput,
  saved: Box64PersistedValidation | null
): { reused: Box64ValidationResult | null; invalidationReason: string | null } {
  if (!saved) {
    return { reused: null, invalidationReason: null };
  }
  const currentFingerprint = computeBox64ValidationFingerprint(input);
  if (saved.fingerprint === currentFingerprint && saved.result.status !== 'NEEDS_VALIDATION') {
    return {
      reused: {
        ...saved.result,
        reusedFromMemory: true,
        invalidationReason: null,
      },
      invalidationReason: null,
    };
  }
  if (saved.fingerprint !== currentFingerprint) {
    let reason = 'Perubahan konfigurasi, versi, binary, atau dependency terdeteksi.';
    try {
      const prev = JSON.parse(saved.fingerprint) as Record<string, unknown>;
      const curr = JSON.parse(currentFingerprint) as Record<string, unknown>;
      const diffs: string[] = [];
      if (prev.version !== curr.version) diffs.push('versi Box64');
      if (JSON.stringify(prev.verified) !== JSON.stringify(curr.verified) || JSON.stringify(prev.failed) !== JSON.stringify(curr.failed)) {
        diffs.push('binary/dependency');
      }
      if (
        prev.graphicsPreference !== curr.graphicsPreference ||
        prev.runtimeIsolationEnabled !== curr.runtimeIsolationEnabled ||
        prev.httpsOnlyDownloads !== curr.httpsOnlyDownloads
      ) {
        diffs.push('konfigurasi runtime');
      }
      if (prev.primaryAbi !== curr.primaryAbi || prev.nativeArm64Probe !== curr.nativeArm64Probe) {
        diffs.push('arsitektur host');
      }
      if (prev.testStatus !== curr.testStatus) diffs.push('hasil uji eksekusi');
      if (diffs.length > 0) {
        reason = `Validasi ulang otomatis diperlukan karena perubahan pada: ${diffs.join(', ')}.`;
      }
    } catch {
      // keep default message
    }
    return { reused: null, invalidationReason: reason };
  }
  return { reused: null, invalidationReason: null };
}
