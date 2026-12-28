import type {
  NativeRuntimeDeviceReport,
  NativeRuntimeSnapshot,
} from './applicationLaunchManager';
import type { GraphicsPreference } from './gpuManager';

export type Box64SmartStatus =
  | 'VALIDATED'
  | 'NEEDS_VALIDATION'
  | 'FAILED'
  | 'PARTIALLY_VALIDATED'
  | 'VALIDATING';

export type Box64CheckState = 'PASS' | 'FAIL' | 'SKIPPED';

export type Box64CheckId =
  | 'binary_integrity'
  | 'architecture_compatibility'
  | 'runtime_dependency'
  | 'file_permission'
  | 'box64_execution'
  | 'translation_adapter'
  | 'cpu_compatibility'
  | 'runtime_environment'
  | 'error_detection'
  | 'final_validation_result';

export interface Box64ValidationCheckItem {
  id: Box64CheckId;
  label: string;
  labelEn: string;
  required: boolean;
  state: Box64CheckState;
  detail: string;
  cause: string | null;
  remediation: string | null;
  repairable: boolean;
  durationMs: number;
}

export interface Box64SafeRepairAction {
  key: 'runtimeIsolationEnabled' | 'httpsOnlyDownloads' | 'graphicsPreference';
  label: string;
  fromValue: string;
  toValue: string;
  newValue: boolean | GraphicsPreference;
  reason: string;
}

export interface Box64NativeReport {
  environment: string;
  status: string;
  statusLabel?: string;
  box64Version?: string | null;
  wineVersion?: string | null;
  box64Sha256?: string | null;
  binaryPath?: string | null;
  elfArch?: string | null;
  executablePermission?: boolean | null;
  dependencyStatus?: string | null;
  executionMode?: string | null;
  exitCode?: number | null;
  stderr?: string | null;
  selinuxBlocked?: boolean;
  mountNoExec?: boolean;
  wineBackendDetail?: string | null;
  interpreter?: string | null;
  isGlibc?: boolean;
  missingDependencies?: string[];
  sourceArch?: string;
  targetArch?: string;
  checkedAtEpochMs?: number;
  passedCount?: number;
  failedCount?: number;
  skippedCount?: number;
  summary?: string;
  checks: Array<{
    id: string;
    label?: string;
    required?: boolean;
    state?: string;
    detail?: string;
    cause?: string | null;
    remediation?: string | null;
    durationMs?: number;
  }>;
  manualActions?: string[];
}

export interface Box64ValidationInput {
  bridgeAvailable: boolean;
  nativeSnapshot: NativeRuntimeSnapshot | null;
  deviceReport: NativeRuntimeDeviceReport | null;
  nativeValidationReport?: Box64NativeReport | null;
  box64Version: string | null;
  box64Sha256?: string | null;
  box64TestStatus: 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED' | null;
  box64TestDetail?: string | null;
  wineTestStatus?: 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED' | null;
  wineTestDetail?: string | null;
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
  wineVersion?: string | null;
  box64Sha256: string | null;
  binaryPath: string | null;
  elfArch?: string | null;
  executablePermission?: boolean | null;
  dependencyStatus?: string | null;
  executionMode?: string | null;
  exitCode?: number | null;
  stderr?: string | null;
  selinuxBlocked?: boolean;
  mountNoExec?: boolean;
  wineBackendDetail?: string | null;
  interpreter: string | null;
  isGlibc: boolean;
  missingDependencies: string[];
  sourceArch: string;
  targetArch: string;
  environment: 'android_native' | 'web_preview';
  passedCount: number;
  failedCount: number;
  skippedCount: number;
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

export interface Box64ValidationHistoryEntry {
  id: string;
  checkedAtIso: string;
  status: Box64SmartStatus;
  box64Version: string | null;
  passedCount: number;
  failedCount: number;
  skippedCount: number;
  environment: 'android_native' | 'web_preview';
  trigger: string;
  summary: string;
}

export const BOX64_VALIDATION_STORAGE_KEY = 'nexora.box64.validation.v2';
export const BOX64_HISTORY_STORAGE_KEY = 'nexora.box64.history.v2';
const MAX_HISTORY_ENTRIES = 15;

export const BOX64_CHECK_DEFINITIONS: ReadonlyArray<{
  id: Box64CheckId;
  label: string;
  labelEn: string;
  required: boolean;
}> = [
  { id: 'binary_integrity', label: 'Binary Integrity Check', labelEn: 'Binary Integrity Check', required: true },
  { id: 'architecture_compatibility', label: 'Architecture Compatibility Check', labelEn: 'Architecture Compatibility Check', required: true },
  { id: 'runtime_dependency', label: 'Runtime Dependency Check', labelEn: 'Runtime Dependency Check', required: true },
  { id: 'file_permission', label: 'File Permission Check', labelEn: 'File Permission Check', required: true },
  { id: 'box64_execution', label: 'Box64 Execution Test', labelEn: 'Box64 Execution Test', required: true },
  { id: 'translation_adapter', label: 'Translation Adapter Check', labelEn: 'Translation Adapter Check', required: true },
  { id: 'cpu_compatibility', label: 'CPU Compatibility Check', labelEn: 'CPU Compatibility Check', required: true },
  { id: 'runtime_environment', label: 'Runtime Environment Check', labelEn: 'Runtime Environment Check', required: true },
  { id: 'error_detection', label: 'Error Detection', labelEn: 'Error Detection', required: true },
  { id: 'final_validation_result', label: 'Final Validation Result', labelEn: 'Final Validation Result', required: true },
];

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
  PARTIALLY_VALIDATED: {
    label: 'PARTIALLY VALIDATED',
    shortLabel: 'PARTIAL',
    dotClass: 'bg-sky-500',
    textClass: 'text-sky-700 dark:text-sky-300',
    bgClass: 'bg-sky-500/12',
    borderClass: 'border-sky-500/35',
  },
  NEEDS_VALIDATION: {
    label: 'NEEDS VALIDATION',
    shortLabel: 'NEEDS VALIDATION',
    dotClass: 'bg-amber-500',
    textClass: 'text-amber-700 dark:text-amber-300',
    bgClass: 'bg-amber-500/12',
    borderClass: 'border-amber-500/35',
  },
  FAILED: {
    label: 'FAILED',
    shortLabel: 'FAILED',
    dotClass: 'bg-rose-500',
    textClass: 'text-rose-700 dark:text-rose-300',
    bgClass: 'bg-rose-500/12',
    borderClass: 'border-rose-500/35',
  },
  VALIDATING: {
    label: 'VALIDATING',
    shortLabel: 'VALIDATING',
    dotClass: 'bg-blue-500 animate-pulse',
    textClass: 'text-blue-700 dark:text-blue-300',
    bgClass: 'bg-blue-500/12',
    borderClass: 'border-blue-500/35',
  },
};

function stableSort(list: readonly string[] | undefined | null): string[] {
  if (!Array.isArray(list)) return [];
  return Array.from(new Set(list.map((v) => String(v).trim()))).sort();
}

function normalizeCheckState(raw: string | undefined | null): Box64CheckState {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'PASS' || upper === 'PASSED') return 'PASS';
  if (upper === 'FAIL' || upper === 'FAILED') return 'FAIL';
  return 'SKIPPED';
}

export function normalizeBox64Status(raw: string | undefined | null): Box64SmartStatus {
  const upper = String(raw || '').toUpperCase();
  if (upper === 'VALIDATED') return 'VALIDATED';
  if (upper === 'FAILED' || upper === 'INVALID') return 'FAILED';
  if (upper === 'PARTIALLY_VALIDATED') return 'PARTIALLY_VALIDATED';
  if (upper === 'VALIDATING') return 'VALIDATING';
  return 'NEEDS_VALIDATION';
}

/**
 * Deterministic fingerprint covering binary presence/state, Box64 version,
 * dependencies, host ABI/GPU probe, native check summary, and runtime security/graphics config.
 * Any change automatically invalidates validation memory.
 */
export function computeBox64ValidationFingerprint(input: Box64ValidationInput): string {
  const effectiveSha = (input.box64Sha256 ?? input.nativeValidationReport?.box64Sha256 ?? '')
    .trim()
    .toLowerCase();
  const payload = {
    bridge: input.bridgeAvailable,
    version: input.box64Version?.trim() || input.nativeValidationReport?.box64Version?.trim() || 'none',
    binarySha256: effectiveSha || 'none',
    runtimeState: input.nativeSnapshot?.state || 'NONE',
    verified: stableSort(input.nativeSnapshot?.verifiedComponentIds),
    missing: stableSort(input.nativeSnapshot?.missingRequired),
    failed: stableSort(input.nativeSnapshot?.failedComponentIds),
    primaryAbi: input.deviceReport?.primaryAbi || 'unknown',
    supportedAbis: stableSort(input.deviceReport?.supportedAbis),
    sdkInt: input.deviceReport?.sdkInt ?? null,
    nativeArm64Probe: Boolean(input.deviceReport?.nativeArm64Probe),
    hasVulkanLoader: input.deviceReport?.hasVulkanLoader ?? null,
    testStatus: input.box64TestStatus || 'NONE',
    wineTestStatus: input.wineTestStatus || 'NONE',
    nativeReportStatus: input.nativeValidationReport?.status || 'NONE',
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

export function parseNativeBox64ReportJson(rawJson: string | null | undefined): Box64NativeReport | null {
  if (!rawJson) return null;
  try {
    const parsed = JSON.parse(rawJson) as Partial<Box64NativeReport>;
    if (!parsed || !Array.isArray(parsed.checks) || parsed.checks.length === 0) {
      return null;
    }
    return {
      environment: typeof parsed.environment === 'string' ? parsed.environment : 'android_native',
      status: typeof parsed.status === 'string' ? parsed.status : 'NEEDS_VALIDATION',
      statusLabel: typeof parsed.statusLabel === 'string' ? parsed.statusLabel : undefined,
      box64Version: typeof parsed.box64Version === 'string' ? parsed.box64Version : null,
      wineVersion: typeof parsed.wineVersion === 'string' ? parsed.wineVersion : null,
      box64Sha256: typeof parsed.box64Sha256 === 'string' ? parsed.box64Sha256.toLowerCase() : null,
      binaryPath: typeof parsed.binaryPath === 'string' ? parsed.binaryPath : null,
      elfArch: typeof parsed.elfArch === 'string' ? parsed.elfArch : null,
      executablePermission:
        typeof parsed.executablePermission === 'boolean' ? parsed.executablePermission : null,
      dependencyStatus: typeof parsed.dependencyStatus === 'string' ? parsed.dependencyStatus : null,
      executionMode: typeof parsed.executionMode === 'string' ? parsed.executionMode : null,
      exitCode: typeof parsed.exitCode === 'number' ? parsed.exitCode : null,
      stderr: typeof parsed.stderr === 'string' ? parsed.stderr : null,
      selinuxBlocked: Boolean(parsed.selinuxBlocked),
      mountNoExec: Boolean(parsed.mountNoExec),
      wineBackendDetail: typeof parsed.wineBackendDetail === 'string' ? parsed.wineBackendDetail : null,
      interpreter: typeof parsed.interpreter === 'string' ? parsed.interpreter : null,
      isGlibc: Boolean(parsed.isGlibc),
      missingDependencies: Array.isArray(parsed.missingDependencies)
        ? parsed.missingDependencies.map(String)
        : [],
      sourceArch: typeof parsed.sourceArch === 'string' ? parsed.sourceArch : undefined,
      targetArch: typeof parsed.targetArch === 'string' ? parsed.targetArch : undefined,
      checkedAtEpochMs: typeof parsed.checkedAtEpochMs === 'number' ? parsed.checkedAtEpochMs : undefined,
      passedCount: typeof parsed.passedCount === 'number' ? parsed.passedCount : undefined,
      failedCount: typeof parsed.failedCount === 'number' ? parsed.failedCount : undefined,
      skippedCount: typeof parsed.skippedCount === 'number' ? parsed.skippedCount : undefined,
      summary: typeof parsed.summary === 'string' ? parsed.summary : undefined,
      checks: parsed.checks,
      manualActions: Array.isArray(parsed.manualActions) ? parsed.manualActions.map(String) : [],
    };
  } catch {
    return null;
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

function finalizeChecksAndStatus(
  priorChecks: Box64ValidationCheckItem[],
  safeRepairs: Box64SafeRepairAction[],
  manualActions: string[],
  input: Box64ValidationInput,
  nowIso: string,
  fingerprint: string,
  detectedVersion: string | null
): Box64ValidationResult {
  const requiredPrior = priorChecks.filter((c) => c.required);
  const anyRequiredFail = requiredPrior.some((c) => c.state === 'FAIL');
  const anyRequiredSkipped = requiredPrior.some((c) => c.state === 'SKIPPED');
  const anyPass = priorChecks.some((c) => c.state === 'PASS');

  let status: Box64SmartStatus;
  let summary: string;
  if (anyRequiredFail) {
    status = 'FAILED';
    const failedLabels = requiredPrior.filter((c) => c.state === 'FAIL').map((c) => c.label);
    summary = `Validasi gagal pada: ${failedLabels.join(', ')}. Periksa penyebab dan solusi pada setiap item.`;
  } else if (anyRequiredSkipped && anyPass && input.bridgeAvailable) {
    status = 'PARTIALLY_VALIDATED';
    const skippedCount = requiredPrior.filter((c) => c.state === 'SKIPPED').length;
    const passedCount = requiredPrior.filter((c) => c.state === 'PASS').length;
    summary = `${passedCount} pemeriksaan wajib lulus, namun ${skippedCount} pemeriksaan wajib masih dilewati. Status belum VALIDATED.`;
  } else if (!anyRequiredFail && !anyRequiredSkipped && input.bridgeAvailable) {
    status = 'VALIDATED';
    summary = 'Seluruh 10 pemeriksaan nyata Box64 lulus pada perangkat Android ARM64. Status VALIDATED tersimpan.';
  } else {
    status = 'NEEDS_VALIDATION';
    summary = input.bridgeAvailable
      ? 'Pemeriksaan validasi belum lengkap atau hasil pengujian belum tersedia. Status tetap NEEDS VALIDATION.'
      : 'Berjalan di mode Web Preview — browser tidak dapat mengeksekusi binary ARM64/Linux. Jalankan pada APK Android 10+ arm64-v8a untuk validasi penuh.';
  }

  const finalCheck: Box64ValidationCheckItem = {
    id: 'final_validation_result',
    label: 'Final Validation Result',
    labelEn: 'Final Validation Result',
    required: true,
    state: status === 'VALIDATED' ? 'PASS' : status === 'FAILED' ? 'FAIL' : 'SKIPPED',
    detail:
      status === 'VALIDATED'
        ? 'Semua pemeriksaan wajib lulus (10/10).'
        : status === 'FAILED'
          ? 'Satu atau lebih pemeriksaan wajib mengembalikan FAIL.'
          : status === 'PARTIALLY_VALIDATED'
            ? 'Sebagian pemeriksaan lulus, namun pemeriksaan wajib belum lengkap.'
            : 'Validasi belum dapat diselesaikan di environment saat ini.',
    cause:
      status === 'VALIDATED'
        ? null
        : !input.bridgeAvailable
          ? 'Environment Web Preview tidak menyediakan bridge Android native.'
          : status === 'FAILED'
            ? 'Terdapat pemeriksaan wajib yang gagal.'
            : 'Tidak semua pemeriksaan wajib menghasilkan PASS.',
    remediation:
      status === 'VALIDATED'
        ? null
        : !input.bridgeAvailable
          ? 'Bangun dan jalankan APK NEXORA pada perangkat Android 10+ arm64-v8a.'
          : 'Selesaikan tindakan perbaikan yang disarankan lalu tekan Validate Again.',
    repairable: false,
    durationMs: 0,
  };

  const checks = [...priorChecks, finalCheck];
  const passedCount = checks.filter((c) => c.state === 'PASS').length;
  const failedCount = checks.filter((c) => c.state === 'FAIL').length;
  const skippedCount = checks.filter((c) => c.state === 'SKIPPED').length;

  return {
    status,
    statusLabel: BOX64_STATUS_META[status].label,
    fingerprint,
    checkedAtIso: nowIso,
    box64Version: detectedVersion,
    wineVersion: input.nativeValidationReport?.wineVersion ?? null,
    box64Sha256: (input.box64Sha256 ?? input.nativeValidationReport?.box64Sha256 ?? null)?.toLowerCase() || null,
    binaryPath: input.nativeValidationReport?.binaryPath ?? null,
    elfArch: input.nativeValidationReport?.elfArch ?? null,
    executablePermission:
      typeof input.nativeValidationReport?.executablePermission === 'boolean'
        ? input.nativeValidationReport.executablePermission
        : null,
    dependencyStatus: input.nativeValidationReport?.dependencyStatus ?? null,
    executionMode: input.nativeValidationReport?.executionMode ?? null,
    exitCode:
      typeof input.nativeValidationReport?.exitCode === 'number'
        ? input.nativeValidationReport.exitCode
        : null,
    stderr: input.nativeValidationReport?.stderr ?? null,
    selinuxBlocked: Boolean(input.nativeValidationReport?.selinuxBlocked),
    mountNoExec: Boolean(input.nativeValidationReport?.mountNoExec),
    wineBackendDetail: input.nativeValidationReport?.wineBackendDetail ?? null,
    interpreter: input.nativeValidationReport?.interpreter ?? null,
    isGlibc: Boolean(input.nativeValidationReport?.isGlibc),
    missingDependencies: input.nativeValidationReport?.missingDependencies ?? [],
    sourceArch: 'x86_64 (PE32+)',
    targetArch: 'arm64-v8a (Android Bionic)',
    environment: input.bridgeAvailable ? 'android_native' : 'web_preview',
    passedCount,
    failedCount,
    skippedCount,
    checks,
    safeRepairs,
    manualActions: Array.from(new Set(manualActions)),
    summary,
    reusedFromMemory: false,
    invalidationReason: null,
  };
}

/**
 * Evaluates all 10 real Box64 validation checks honestly.
 * Prefers live structured JSON from native Android RuntimeComponentTester.runBox64SmartValidation()
 * when available. Never fabricates VALIDATED in Web Preview or when checks are incomplete.
 */
export function evaluateBox64Validation(
  input: Box64ValidationInput,
  nowIso: string = new Date().toISOString()
): Box64ValidationResult {
  const fingerprint = computeBox64ValidationFingerprint(input);
  const safeRepairs = planSafeBox64Repairs(input);
  const manualActions: string[] = [];

  // Path A: Merge authoritative 10-check native Android report when present
  if (input.bridgeAvailable && input.nativeValidationReport && input.nativeValidationReport.checks.length > 0) {
    const native = input.nativeValidationReport;
    const byId = new Map(native.checks.map((c) => [c.id, c]));
    const priorChecks: Box64ValidationCheckItem[] = BOX64_CHECK_DEFINITIONS
      .filter((def) => def.id !== 'final_validation_result')
      .map((def) => {
        const hit = byId.get(def.id);
        let state = normalizeCheckState(hit?.state);
        let detail = hit?.detail || 'Pemeriksaan belum mengembalikan hasil dari native bridge.';
        let cause = hit?.cause ?? null;
        let remediation = hit?.remediation ?? null;
        let repairable = false;

        // Incorporate live UI config policy into translation_adapter check
        if (def.id === 'translation_adapter' && safeRepairs.length > 0) {
          state = 'FAIL';
          detail = `Konfigurasi adapter perlu diperbaiki: ${safeRepairs.map((r) => r.label).join('; ')}.`;
          cause = 'Pengaturan isolasi runtime, HTTPS-only, atau backend grafis belum optimal.';
          remediation = 'Klik Repair Runtime untuk menerapkan perbaikan konfigurasi aman secara otomatis.';
          repairable = true;
        }
        if (def.id === 'file_permission' && state === 'FAIL') {
          repairable = true;
        }

        return {
          id: def.id,
          label: def.label,
          labelEn: def.labelEn,
          required: hit?.required !== false && def.required,
          state,
          detail,
          cause,
          remediation,
          repairable,
          durationMs: Number(hit?.durationMs) || 0,
        };
      });

    if (safeRepairs.length > 0) {
      manualActions.push(`Jalankan Repair Runtime untuk memperbaiki: ${safeRepairs.map((r) => r.label).join(', ')}.`);
    }
    if (Array.isArray(native.manualActions)) {
      manualActions.push(...native.manualActions);
    }

    return finalizeChecksAndStatus(
      priorChecks,
      safeRepairs,
      manualActions,
      input,
      nowIso,
      fingerprint,
      native.box64Version ?? input.box64Version
    );
  }

  // Path B: Honest evaluation from bridge snapshot/deviceReport or Web Preview
  const verifiedIds = stableSort(input.nativeSnapshot?.verifiedComponentIds);
  const failedIds = stableSort(input.nativeSnapshot?.failedComponentIds);
  const runtimeState = input.nativeSnapshot?.state || 'NOT_INSTALLED';
  const hasBox64Verified = verifiedIds.includes('box64-dynarec');
  const box64Failed = failedIds.includes('box64-dynarec');
  const hasWineVerified = verifiedIds.includes('wine-arm64');
  const hasMesaVerified =
    verifiedIds.includes('mesa-fallback') ||
    verifiedIds.includes('mesa-turnip') ||
    verifiedIds.includes('mesa-turnip-adreno');

  const priorChecks: Box64ValidationCheckItem[] = [];

  // 1. Binary Integrity Check
  if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'binary_integrity',
      label: 'Binary Integrity Check',
      labelEn: 'Binary Integrity Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Mode Web Preview tidak memiliki akses filesDir Android untuk memeriksa binary box64 dan checksum SHA-256.',
      cause: 'Tidak berjalan di dalam container APK Android native.',
      remediation: 'Jalankan aplikasi di perangkat Android 10+ arm64-v8a untuk memverifikasi ELF64 & SHA-256.',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Jalankan halaman Runtime & Components di APK Android 10+ arm64-v8a untuk memeriksa binary Box64 nyata.');
  } else if (box64Failed || runtimeState === 'CHECKSUM_FAILED') {
    priorChecks.push({
      id: 'binary_integrity',
      label: 'Binary Integrity Check',
      labelEn: 'Binary Integrity Check',
      required: true,
      state: 'FAIL',
      detail: input.nativeSnapshot?.message || 'Komponen box64-dynarec gagal verifikasi SHA-256 atau ELF64 EM_AARCH64.',
      cause: 'Binary korup, terpotong, atau checksum tidak sesuai manifest resmi.',
      remediation: 'Klik Reinstall Components untuk mengunduh ulang paket resmi box64-dynarec.',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Pasang ulang paket resmi box64-dynarec arm64-v8a dengan SHA-256 valid.');
  } else if (hasBox64Verified && runtimeState === 'READY') {
    priorChecks.push({
      id: 'binary_integrity',
      label: 'Binary Integrity Check',
      labelEn: 'Binary Integrity Check',
      required: true,
      state: 'PASS',
      detail: `Binary box64-dynarec terpasang dan terverifikasi SHA-256${input.box64Version ? ` (v${input.box64Version})` : ''}.`,
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else {
    priorChecks.push({
      id: 'binary_integrity',
      label: 'Binary Integrity Check',
      labelEn: 'Binary Integrity Check',
      required: true,
      state: hasBox64Verified ? 'SKIPPED' : 'FAIL',
      detail: hasBox64Verified
        ? 'Binary terdeteksi namun status runtime belum READY — jalankan validasi penuh.'
        : 'Binary box64-dynarec belum terpasang di penyimpanan privat aplikasi.',
      cause: hasBox64Verified ? 'Validasi native belum tuntas.' : 'Paket box64-dynarec belum diunduh/diekstrak.',
      remediation: 'Gunakan Reinstall Components atau Runtime Installer untuk memasang box64-dynarec.',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Pasang paket box64-dynarec arm64-v8a melalui Runtime Installer.');
  }

  // 2. Architecture Compatibility Check
  if (!input.bridgeAvailable || !input.deviceReport) {
    priorChecks.push({
      id: 'architecture_compatibility',
      label: 'Architecture Compatibility Check',
      labelEn: 'Architecture Compatibility Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Target translasi x86_64 → arm64-v8a; probe JNI/ABI Android belum tersedia pada sesi browser.',
      cause: 'WebView Android bridge tidak terdeteksi.',
      remediation: 'Buka aplikasi melalui APK Android 10+ untuk mendeteksi ABI perangkat.',
      repairable: false,
      durationMs: 0,
    });
  } else if (
    input.deviceReport.primaryAbi !== 'arm64-v8a' ||
    input.deviceReport.nativeArm64Probe === false ||
    input.deviceReport.sdkInt < 29
  ) {
    priorChecks.push({
      id: 'architecture_compatibility',
      label: 'Architecture Compatibility Check',
      labelEn: 'Architecture Compatibility Check',
      required: true,
      state: 'FAIL',
      detail: `Host ABI=${input.deviceReport.primaryAbi}, API=${input.deviceReport.sdkInt}, probeArm64=${input.deviceReport.nativeArm64Probe}.`,
      cause: 'Perangkat tidak mendukung ABI arm64-v8a atau versi Android < 10 (API 29).',
      remediation: 'Gunakan perangkat Android 10+ 64-bit (arm64-v8a).',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Gunakan perangkat Android 10+ (API 29) dengan dukungan arm64-v8a.');
  } else {
    priorChecks.push({
      id: 'architecture_compatibility',
      label: 'Architecture Compatibility Check',
      labelEn: 'Architecture Compatibility Check',
      required: true,
      state: 'PASS',
      detail: `Host arm64-v8a terkonfirmasi (Android API ${input.deviceReport.sdkInt}).`,
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  }

  // 3. Runtime Dependency Check
  if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'runtime_dependency',
      label: 'Runtime Dependency Check',
      labelEn: 'Runtime Dependency Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Pemeriksaan dependency wine-arm64, Mesa/Vulkan, dan linker Bionic memerlukan runtime Android native.',
      cause: 'Mode Web Preview tidak dapat membaca library native .so.',
      remediation: 'Lakukan validasi pada APK Android 10+ arm64-v8a.',
      repairable: false,
      durationMs: 0,
    });
  } else if (hasWineVerified && hasMesaVerified) {
    const gfxLabel = input.deviceReport?.hasVulkanLoader ? 'Vulkan + Mesa' : 'Mesa/GLES fallback';
    priorChecks.push({
      id: 'runtime_dependency',
      label: 'Runtime Dependency Check',
      labelEn: 'Runtime Dependency Check',
      required: true,
      state: 'PASS',
      detail: `Dependency inti terverifikasi: wine-arm64 dan ${gfxLabel}.`,
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else if (
    failedIds.includes('wine-arm64') ||
    failedIds.includes('mesa-fallback') ||
    failedIds.includes('mesa-turnip') ||
    failedIds.includes('mesa-turnip-adreno')
  ) {
    priorChecks.push({
      id: 'runtime_dependency',
      label: 'Runtime Dependency Check',
      labelEn: 'Runtime Dependency Check',
      required: true,
      state: 'FAIL',
      detail: 'Dependency inti (wine-arm64 / mesa-fallback / mesa-turnip-adreno) dilaporkan gagal verifikasi.',
      cause: 'Salah satu library runtime rusak atau hilang.',
      remediation: 'Klik Repair Runtime atau Reinstall Components.',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Perbaiki komponen Wine ARM64 dan Mesa/Vulkan.');
  } else {
    const absent: string[] = [];
    if (!hasWineVerified) absent.push('wine-arm64');
    if (!hasMesaVerified) absent.push('mesa-fallback/mesa-turnip/mesa-turnip-adreno');
    priorChecks.push({
      id: 'runtime_dependency',
      label: 'Runtime Dependency Check',
      labelEn: 'Runtime Dependency Check',
      required: true,
      state: 'FAIL',
      detail: `Dependency belum lengkap: ${absent.join(', ')}.`,
      cause: 'Komponen pendukung Box64 belum terpasang.',
      remediation: `Pasang komponen yang hilang: ${absent.join(', ')}.`,
      repairable: false,
      durationMs: 0,
    });
    manualActions.push(`Pasang komponen dependency yang hilang: ${absent.join(', ')}.`);
  }

  // 4. File Permission Check
  if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'file_permission',
      label: 'File Permission Check',
      labelEn: 'File Permission Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Izin baca (+r) dan eksekusi (+x) pada bin/box64 tidak dapat diperiksa dari browser.',
      cause: 'Web Preview tidak memiliki akses filesystem Linux/Android.',
      remediation: 'Periksa izin melalui APK Android 10+ arm64-v8a.',
      repairable: false,
      durationMs: 0,
    });
  } else if (hasBox64Verified && input.box64TestStatus === 'PASSED') {
    priorChecks.push({
      id: 'file_permission',
      label: 'File Permission Check',
      labelEn: 'File Permission Check',
      required: true,
      state: 'PASS',
      detail: 'Izin baca (+r) dan eksekusi (+x) aktif (terkonfirmasi oleh self-test eksekusi).',
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else if (
    input.box64TestStatus === 'FAILED' &&
    input.box64TestDetail &&
    /error=13|eacces|selinux|w\^x|app_data_file|noexec/i.test(input.box64TestDetail)
  ) {
    const isNoExec = /noexec/i.test(input.box64TestDetail);
    priorChecks.push({
      id: 'file_permission',
      label: 'File Permission Check',
      labelEn: 'File Permission Check',
      required: true,
      state: 'FAIL',
      detail: input.box64TestDetail,
      cause: isNoExec
        ? 'Filesystem tempat binary disimpan dipasang dengan opsi noexec sehingga kernel menolak execve().'
        : 'POSIX +x bisa aktif, tetapi Android 10+ SELinux W^X memblokir eksekusi binary dari filesDir (app_data_file) dengan error=13 (EACCES).',
      remediation:
        'Pindahkan/paketkan binary ELF64 ARM64 ke nativeLibraryDir (lib/arm64-v8a/libbox64.so) atau gunakan fallback /system/bin/linker64. Jangan gunakan chmod 777.',
      repairable: true,
      durationMs: 0,
    });
  } else if (
    input.box64TestStatus === 'FAILED' &&
    input.box64TestDetail &&
    /izin eksekusi|permission denied|not executable|belum memiliki izin|cannot execute/i.test(
      input.box64TestDetail
    )
  ) {
    priorChecks.push({
      id: 'file_permission',
      label: 'File Permission Check',
      labelEn: 'File Permission Check',
      required: true,
      state: 'FAIL',
      detail: input.box64TestDetail,
      cause: 'Bit izin eksekusi (+x) tidak aktif pada binary bin/box64.',
      remediation: 'Klik Repair Runtime untuk memulihkan izin eksekusi pemilik (owner-only +r/+x).',
      repairable: true,
      durationMs: 0,
    });
  } else {
    priorChecks.push({
      id: 'file_permission',
      label: 'File Permission Check',
      labelEn: 'File Permission Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Menunggu hasil inspeksi izin file dari native bridge runBox64ValidationJson().',
      cause: 'Bridge native versi lama belum mengirim status canRead/canExecute.',
      remediation: 'Perbarui APK dengan bridge validasi 10-poin atau tekan Validate Again.',
      repairable: true,
      durationMs: 0,
    });
  }

  // 5. Box64 Execution Test
  if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'box64_execution',
      label: 'Box64 Execution Test',
      labelEn: 'Box64 Execution Test',
      required: true,
      state: 'SKIPPED',
      detail: 'Uji eksekusi nyata `box64 --version` tidak dapat dijalankan dari JavaScript browser.',
      cause: 'Browser tidak mengizinkan eksekusi binary native Linux/ARM64.',
      remediation: 'Jalankan di APK Android 10+ arm64-v8a setelah Box64 terpasang.',
      repairable: false,
      durationMs: 0,
    });
  } else if (input.box64TestStatus === 'PASSED') {
    priorChecks.push({
      id: 'box64_execution',
      label: 'Box64 Execution Test',
      labelEn: 'Box64 Execution Test',
      required: true,
      state: 'PASS',
      detail: input.box64TestDetail || 'Self-test eksekusi Box64 (`box64_execution`) lulus di perangkat ARM64.',
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else if (input.box64TestStatus === 'FAILED') {
    const isEacces = Boolean(
      input.box64TestDetail && /error=13|eacces|selinux|w\^x|app_data_file|permission denied/i.test(input.box64TestDetail)
    );
    const isNoExec = Boolean(input.box64TestDetail && /noexec/i.test(input.box64TestDetail));
    priorChecks.push({
      id: 'box64_execution',
      label: 'Box64 Execution Test',
      labelEn: 'Box64 Execution Test',
      required: true,
      state: 'FAIL',
      detail: input.box64TestDetail || 'Uji eksekusi Box64 gagal (ketidakcocokan Bionic/glibc, seccomp, atau izin).',
      cause: isNoExec
        ? 'Partisi penyimpanan dipasang dengan flag noexec sehingga kernel menolak eksekusi.'
        : isEacces
          ? 'Kernel/SELinux menolak execve() (error=13 EACCES) pada direktori aplikasi writable (app_data_file).'
          : 'Proses Box64 mengembalikan exit code non-zero atau diblokir oleh kebijakan Android.',
      remediation: isEacces || isNoExec
        ? 'Gunakan lokasi nativeLibraryDir (libbox64.so) atau fallback linker64, lalu klik Retry Box64.'
        : 'Periksa View Full Logs untuk stderr dan pastikan binary dikompilasi untuk Android Bionic.',
      repairable: isEacces,
      durationMs: 0,
    });
    manualActions.push(
      isEacces || isNoExec
        ? 'Android 10+ W^X/SELinux memblokir execve() di filesDir; sediakan binary di nativeLibraryDir atau gunakan build Bionic dengan linker64.'
        : 'Periksa kompatibilitas seccomp/W^X dan linker Bionic pada log Box64.'
    );
  } else {
    priorChecks.push({
      id: 'box64_execution',
      label: 'Box64 Execution Test',
      labelEn: 'Box64 Execution Test',
      required: true,
      state: 'SKIPPED',
      detail: input.box64TestDetail || 'Belum ada hasil self-test eksekusi `box64_execution` dari perangkat.',
      cause: 'Hasil uji eksekusi belum diterima dari bridge native.',
      remediation: 'Klik Validate Again setelah komponen Box64 terpasang.',
      repairable: false,
      durationMs: 0,
    });
    manualActions.push('Jalankan self-test runtime native untuk memverifikasi eksekusi Box64.');
  }

  // 6. Translation Adapter Check
  if (safeRepairs.length > 0) {
    priorChecks.push({
      id: 'translation_adapter',
      label: 'Translation Adapter Check',
      labelEn: 'Translation Adapter Check',
      required: true,
      state: 'FAIL',
      detail: `${safeRepairs.length} konfigurasi perlu diperbaiki: ${safeRepairs.map((r) => r.label).join('; ')}.`,
      cause: 'Pengaturan keamanan atau backend grafis adapter belum sesuai kebijakan aman.',
      remediation: 'Klik Repair Runtime untuk mengaktifkan konfigurasi aman secara otomatis.',
      repairable: true,
      durationMs: 0,
    });
  } else if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'translation_adapter',
      label: 'Translation Adapter Check',
      labelEn: 'Translation Adapter Check',
      required: true,
      state: 'SKIPPED',
      detail: `Kebijakan UI aman (isolasi aktif, HTTPS-only aktif, grafis=${input.graphicsPreference.toUpperCase()}), namun adapter native belum terhubung.`,
      cause: 'Binary adapter Box64 tidak tersedia di Web Preview.',
      remediation: 'Validasi ulang pada APK Android 10+ arm64-v8a.',
      repairable: false,
      durationMs: 0,
    });
  } else if (hasBox64Verified) {
    priorChecks.push({
      id: 'translation_adapter',
      label: 'Translation Adapter Check',
      labelEn: 'Translation Adapter Check',
      required: true,
      state: 'PASS',
      detail: `Adapter Box64 aktif, isolasi filesDir aktif, HTTPS-only aktif, grafis=${input.graphicsPreference.toUpperCase()}.`,
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else {
    priorChecks.push({
      id: 'translation_adapter',
      label: 'Translation Adapter Check',
      labelEn: 'Translation Adapter Check',
      required: true,
      state: 'FAIL',
      detail: 'Konfigurasi UI aman, tetapi komponen binary adapter Box64 belum terpasang.',
      cause: 'Paket box64-dynarec belum tersedia.',
      remediation: 'Pasang paket box64-dynarec melalui Reinstall Components.',
      repairable: false,
      durationMs: 0,
    });
  }

  // 7. CPU Compatibility Check
  if (!input.bridgeAvailable || !input.deviceReport) {
    priorChecks.push({
      id: 'cpu_compatibility',
      label: 'CPU Compatibility Check',
      labelEn: 'CPU Compatibility Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Inspeksi instruksi CPU ARM64 (ASIMD/FP/AES) memerlukan /proc/cpuinfo pada perangkat Android.',
      cause: 'Browser membatasi akses fitur CPU tingkat kernel.',
      remediation: 'Lakukan validasi pada perangkat Android 10+ arm64-v8a.',
      repairable: false,
      durationMs: 0,
    });
  } else if (input.deviceReport.primaryAbi === 'arm64-v8a' && input.deviceReport.cpuCores >= 2) {
    priorChecks.push({
      id: 'cpu_compatibility',
      label: 'CPU Compatibility Check',
      labelEn: 'CPU Compatibility Check',
      required: true,
      state: 'PASS',
      detail: `CPU ARM64 multi-core terdeteksi (${input.deviceReport.cpuCores} core).`,
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  } else {
    priorChecks.push({
      id: 'cpu_compatibility',
      label: 'CPU Compatibility Check',
      labelEn: 'CPU Compatibility Check',
      required: true,
      state: 'FAIL',
      detail: `CPU tidak memenuhi syarat: ABI=${input.deviceReport.primaryAbi}, cores=${input.deviceReport.cpuCores}.`,
      cause: 'Arsitektur CPU bukan ARM64 atau core kurang dari minimum.',
      remediation: 'Gunakan perangkat Android ARM64 minimal dual-core.',
      repairable: false,
      durationMs: 0,
    });
  }

  // 8. Runtime Environment Check
  if (!input.bridgeAvailable || !input.deviceReport) {
    priorChecks.push({
      id: 'runtime_environment',
      label: 'Runtime Environment Check',
      labelEn: 'Runtime Environment Check',
      required: true,
      state: 'SKIPPED',
      detail: 'Pemeriksaan filesDir, Wine prefix, ruang penyimpanan, dan kebijakan W^X Android hanya tersedia di APK native.',
      cause: 'Tidak berjalan di runtime Android native.',
      remediation: 'Gunakan APK Android 10+ arm64-v8a untuk memeriksa lingkungan eksekusi.',
      repairable: false,
      durationMs: 0,
    });
  } else {
    const freeMb = Math.floor(input.deviceReport.availableStorageBytes / (1024 * 1024));
    const lowDisk = freeMb > 0 && freeMb < 100;
    if (input.deviceReport.sdkInt < 29 || lowDisk) {
      priorChecks.push({
        id: 'runtime_environment',
        label: 'Runtime Environment Check',
        labelEn: 'Runtime Environment Check',
        required: true,
        state: 'FAIL',
        detail: `API=${input.deviceReport.sdkInt}, ruang kosong=${freeMb} MB.`,
        cause: lowDisk ? 'Ruang penyimpanan tersisa di bawah 100 MB.' : 'Versi Android di bawah API 29.',
        remediation: lowDisk ? 'Bebaskan minimal 100 MB penyimpanan internal.' : 'Gunakan Android 10 (API 29) atau lebih baru.',
        repairable: false,
        durationMs: 0,
      });
    } else {
      priorChecks.push({
        id: 'runtime_environment',
        label: 'Runtime Environment Check',
        labelEn: 'Runtime Environment Check',
        required: true,
        state: 'PASS',
        detail: `API ${input.deviceReport.sdkInt}, ruang kosong ~${freeMb} MB, RAM ~${(input.deviceReport.totalRamBytes / (1024 * 1024 * 1024)).toFixed(1)} GB.`,
        cause: null,
        remediation: null,
        repairable: false,
        durationMs: 0,
      });
    }
  }

  // 9. Error Detection
  const failedPrior = priorChecks.filter((c) => c.state === 'FAIL');
  if (failedPrior.length > 0) {
    priorChecks.push({
      id: 'error_detection',
      label: 'Error Detection',
      labelEn: 'Error Detection',
      required: true,
      state: 'FAIL',
      detail: `${failedPrior.length} masalah terdeteksi: ${failedPrior.map((c) => c.label).join(', ')}.`,
      cause: failedPrior[0].cause || 'Terdapat kegagalan pada pemeriksaan runtime Box64.',
      remediation: failedPrior[0].remediation || 'Buka View Diagnostic atau View Logs untuk detail perbaikan.',
      repairable: false,
      durationMs: 0,
    });
  } else if (!input.bridgeAvailable) {
    priorChecks.push({
      id: 'error_detection',
      label: 'Error Detection',
      labelEn: 'Error Detection',
      required: true,
      state: 'SKIPPED',
      detail: 'Pemindaian error log native dilewati di mode Web Preview.',
      cause: 'File log native tidak tersedia di browser.',
      remediation: 'Periksa View Logs di APK Android untuk riwayat error perangkat.',
      repairable: false,
      durationMs: 0,
    });
  } else {
    priorChecks.push({
      id: 'error_detection',
      label: 'Error Detection',
      labelEn: 'Error Detection',
      required: true,
      state: 'PASS',
      detail: 'Tidak ada kegagalan aktif yang terdeteksi pada pemeriksaan Box64.',
      cause: null,
      remediation: null,
      repairable: false,
      durationMs: 0,
    });
  }

  return finalizeChecksAndStatus(
    priorChecks,
    safeRepairs,
    manualActions,
    input,
    nowIso,
    fingerprint,
    input.box64Version
  );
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
    return {
      ...parsed,
      result: {
        ...parsed.result,
        status: normalizeBox64Status(parsed.result.status),
      },
    };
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

export function loadBox64ValidationHistory(): Box64ValidationHistoryEntry[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(BOX64_HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Box64ValidationHistoryEntry => Boolean(item && typeof item.checkedAtIso === 'string'))
      .map((item) => ({
        ...item,
        status: normalizeBox64Status(item.status),
      }))
      .slice(0, MAX_HISTORY_ENTRIES);
  } catch {
    return [];
  }
}

export function appendBox64ValidationHistory(
  result: Box64ValidationResult,
  trigger: string
): Box64ValidationHistoryEntry[] {
  const entry: Box64ValidationHistoryEntry = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    checkedAtIso: result.checkedAtIso,
    status: result.status,
    box64Version: result.box64Version,
    passedCount: result.passedCount,
    failedCount: result.failedCount,
    skippedCount: result.skippedCount,
    environment: result.environment,
    trigger,
    summary: result.summary,
  };
  const next = [entry, ...loadBox64ValidationHistory()].slice(0, MAX_HISTORY_ENTRIES);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(BOX64_HISTORY_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota errors
  }
  return next;
}

export function clearBox64ValidationCache(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(BOX64_VALIDATION_STORAGE_KEY);
    localStorage.removeItem(BOX64_HISTORY_STORAGE_KEY);
    localStorage.removeItem('nexora.box64.validation.v1');
  } catch {
    // ignore storage errors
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
  if (
    saved.fingerprint === currentFingerprint &&
    saved.result.status !== 'NEEDS_VALIDATION' &&
    saved.result.checks?.length === BOX64_CHECK_DEFINITIONS.length
  ) {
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
      if (prev.binarySha256 !== curr.binarySha256) diffs.push('hash binary SHA-256 Box64');
      if (
        JSON.stringify(prev.verified) !== JSON.stringify(curr.verified) ||
        JSON.stringify(prev.failed) !== JSON.stringify(curr.failed)
      ) {
        diffs.push('binary/dependency');
      }
      if (
        prev.graphicsPreference !== curr.graphicsPreference ||
        prev.runtimeIsolationEnabled !== curr.runtimeIsolationEnabled ||
        prev.httpsOnlyDownloads !== curr.httpsOnlyDownloads
      ) {
        diffs.push('konfigurasi runtime');
      }
      if (
        prev.primaryAbi !== curr.primaryAbi ||
        prev.nativeArm64Probe !== curr.nativeArm64Probe ||
        prev.sdkInt !== curr.sdkInt
      ) {
        diffs.push('arsitektur host');
      }
      if (
        prev.testStatus !== curr.testStatus ||
        prev.wineTestStatus !== curr.wineTestStatus ||
        prev.nativeReportStatus !== curr.nativeReportStatus
      ) {
        diffs.push('hasil uji eksekusi');
      }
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

export interface RuntimeValidationSuiteItem {
  code: 'A' | 'B' | 'C' | 'D' | 'E' | 'F' | 'G';
  id:
    | 'runtime_dependency'
    | 'file_permission'
    | 'runtime_environment'
    | 'box64_execution'
    | 'box64_translation_adapter'
    | 'wine_backend'
    | 'final_validation_result';
  label: string;
  status: 'PASS' | 'FAIL' | 'SKIP';
  badgeLabel: 'PASS' | 'FAIL' | 'SKIP' | 'NOT INSTALLED';
  detail: string;
  cause: string | null;
  remediation: string | null;
}

/**
 * Builds the 7 separated runtime validation checks (A-G):
 * A. Runtime Dependency Check
 * B. File Permission Check
 * C. Runtime Environment Check
 * D. Box64 Execution Test
 * E. Box64 Translation Adapter Test
 * F. Wine Backend Test
 * G. Final Validation Result
 * Missing components strictly display NOT INSTALLED (never PASS).
 */
export function buildRuntimeValidationSuite(
  input: Box64ValidationInput,
  box64Result: Box64ValidationResult = evaluateBox64Validation(input)
): RuntimeValidationSuiteItem[] {
  const byId = new Map(box64Result.checks.map((c) => [c.id, c]));
  const verified = new Set(stableSort(input.nativeSnapshot?.verifiedComponentIds));
  const failed = new Set(stableSort(input.nativeSnapshot?.failedComponentIds));
  const wineInstalled = verified.has('wine-arm64');
  const box64Installed = verified.has('box64-dynarec');
  const wineFailed = failed.has('wine-arm64') || input.wineTestStatus === 'FAILED';

  const mapCheck = (
    code: RuntimeValidationSuiteItem['code'],
    id: RuntimeValidationSuiteItem['id'],
    label: string,
    srcId: Box64CheckId,
    missingComponent: boolean
  ): RuntimeValidationSuiteItem => {
    const src = byId.get(srcId);
    const rawState = src?.state ?? 'SKIPPED';
    const status: 'PASS' | 'FAIL' | 'SKIP' =
      rawState === 'PASS' ? 'PASS' : rawState === 'FAIL' ? 'FAIL' : 'SKIP';
    const badgeLabel: RuntimeValidationSuiteItem['badgeLabel'] =
      missingComponent && status !== 'PASS' ? 'NOT INSTALLED' : status;
    return {
      code,
      id,
      label,
      status,
      badgeLabel,
      detail: src?.detail ?? 'Belum ada hasil pemeriksaan.',
      cause: src?.cause ?? null,
      remediation: src?.remediation ?? null,
    };
  };

  const itemA = mapCheck(
    'A',
    'runtime_dependency',
    'Runtime Dependency Check',
    'runtime_dependency',
    !wineInstalled && !box64Installed && !failed.has('wine-arm64') && !failed.has('box64-dynarec')
  );
  const itemB = mapCheck(
    'B',
    'file_permission',
    'File Permission Check',
    'file_permission',
    !box64Installed && !failed.has('box64-dynarec')
  );
  const itemC = mapCheck(
    'C',
    'runtime_environment',
    'Runtime Environment Check',
    'runtime_environment',
    false
  );
  const itemD = mapCheck(
    'D',
    'box64_execution',
    'Box64 Execution Test',
    'box64_execution',
    !box64Installed && !failed.has('box64-dynarec')
  );
  const itemE = mapCheck(
    'E',
    'box64_translation_adapter',
    'Box64 Translation Adapter Test',
    'translation_adapter',
    !box64Installed && !failed.has('box64-dynarec')
  );

  let itemF: RuntimeValidationSuiteItem;
  if (!input.bridgeAvailable) {
    itemF = {
      code: 'F',
      id: 'wine_backend',
      label: 'Wine Backend Test',
      status: 'SKIP',
      badgeLabel: 'NOT INSTALLED',
      detail: 'Binary Wine Android ARM64 belum terpasang / mode Web Preview tidak dapat mengeksekusi Wine.',
      cause: 'Tidak berjalan di APK Android 10+ atau paket wine-arm64 resmi belum tersedia.',
      remediation: 'Pasang paket resmi wine-arm64 (HTTPS + SHA-256) pada APK Android 10+ arm64-v8a.',
    };
  } else if (wineFailed) {
    const resolvedWineDetail =
      input.wineTestDetail ||
      box64Result.wineBackendDetail ||
      'Pemeriksaan backend Wine Android gagal (binary korup, ABI tidak cocok, dependency hilang, atau exit non-zero).';
    itemF = {
      code: 'F',
      id: 'wine_backend',
      label: 'Wine Backend Test',
      status: 'FAIL',
      badgeLabel: 'FAIL',
      detail: resolvedWineDetail,
      cause: /error=13|eacces|selinux|w\^x/i.test(resolvedWineDetail)
        ? 'Eksekusi Wine atau Box64 wrapper diblokir kebijakan Android 10+ SELinux W^X (error=13).'
        : /box64/i.test(resolvedWineDetail)
          ? 'Backend Wine AMD64 memerlukan Box64 yang lulus eksekusi terlebih dahulu.'
          : 'wine-arm64/bin/wine gagal verifikasi ELF, prefix, dependency, atau uji eksekusi.',
      remediation: 'Pastikan Box64 berstatus PASS, periksa View Full Logs, lalu jalankan Retry Wine atau Repair Runtime.',
    };
  } else if (!wineInstalled) {
    itemF = {
      code: 'F',
      id: 'wine_backend',
      label: 'Wine Backend Test',
      status: 'SKIP',
      badgeLabel: 'NOT INSTALLED',
      detail: 'Komponen wine-arm64 belum terpasang di penyimpanan privat aplikasi.',
      cause: 'Paket binary Wine Android ARM64 resmi belum diunduh/diekstrak.',
      remediation: 'Tunggu publikasi artefak CI resmi lalu pasang melalui Setup Wizard.',
    };
  } else if (input.wineTestStatus === 'PASSED') {
    itemF = {
      code: 'F',
      id: 'wine_backend',
      label: 'Wine Backend Test',
      status: 'PASS',
      badgeLabel: 'PASS',
      detail:
        input.wineTestDetail ||
        box64Result.wineBackendDetail ||
        'Wine Android backend (bin/wine) terverifikasi dan merespons dengan benar.',
      cause: null,
      remediation: null,
    };
  } else {
    itemF = {
      code: 'F',
      id: 'wine_backend',
      label: 'Wine Backend Test',
      status: 'SKIP',
      badgeLabel: 'SKIP',
      detail:
        input.wineTestDetail ||
        box64Result.wineBackendDetail ||
        'wine-arm64 terpasang tetapi uji eksekusi wine_executable belum dijalankan.',
      cause: 'Hasil self-test Wine belum tersedia dari native bridge.',
      remediation: 'Klik Retry Wine atau Validate Again untuk menjalankan pengujian Wine Android backend.',
    };
  }

  const prior = [itemA, itemB, itemC, itemD, itemE, itemF];
  const anyFail = prior.some((p) => p.status === 'FAIL');
  const anyNotInstalled = prior.some((p) => p.badgeLabel === 'NOT INSTALLED');
  const allPass = prior.every((p) => p.status === 'PASS');

  const itemG: RuntimeValidationSuiteItem = {
    code: 'G',
    id: 'final_validation_result',
    label: 'Final Validation Result',
    status: allPass ? 'PASS' : anyFail ? 'FAIL' : 'SKIP',
    badgeLabel: allPass ? 'PASS' : anyFail ? 'FAIL' : anyNotInstalled ? 'NOT INSTALLED' : 'SKIP',
    detail: allPass
      ? 'Seluruh 6 pengujian runtime (A–F) lulus di perangkat Android 10+ ARM64.'
      : anyFail
        ? 'Validasi gagal: terdapat komponen/pengujian yang berstatus FAIL.'
        : anyNotInstalled
          ? 'Runtime belum terpasang lengkap (NOT INSTALLED) — eksekusi Windows x64 tetap dinonaktifkan.'
          : 'Pengujian belum lengkap — status belum dapat dinyatakan PASS.',
    cause: allPass
      ? null
      : anyFail
        ? 'Minimal satu pemeriksaan A–F gagal.'
        : 'Wine/Box64 resmi belum terpasang atau belum diuji pada perangkat Android 10+.',
    remediation: allPass
      ? null
      : 'Periksa log diagnostik, selesaikan prasyarat/perbaikan yang disarankan, lalu jalankan Validate All.',
  };

  return [...prior, itemG];
}

export function parseWineTestFromBridgeJson(rawJson: string | null | undefined): {
  status: 'PASSED' | 'FAILED' | 'SKIPPED' | 'UNSUPPORTED' | null;
  detail: string | null;
} {
  if (!rawJson) return { status: null, detail: null };
  try {
    const parsed = JSON.parse(rawJson) as {
      results?: Array<{ id?: string; status?: string; detail?: string; message?: string }>;
    };
    const item = parsed.results?.find((r) => r.id === 'wine_executable');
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
