import type { RuntimeValidationSuiteItem } from './box64SmartValidator';
import type { DependencyTreeReport } from './dynamicRuntimeManifest';

export type DiagnosticLogLevel = 'INFO' | 'WARN' | 'ERROR';

export interface StructuredDiagnosticLog {
  id: string;
  componentName: string;
  timestamp: string;
  isoTimestamp: string;
  deviceArch: string;
  componentVersion: string | null;
  binaryPath: string | null;
  missingDependencies: string[];
  errorCode: string | null;
  cause: string | null;
  remediation: string | null;
  level: DiagnosticLogLevel;
  message: string;
}

export interface DiagnosticExportReport {
  generatedAtIso: string;
  runtimeStatus: string;
  targetAbi: string;
  manifestFile: string;
  environment: 'android_native' | 'web_preview';
  wineStatus: string;
  box64Status: string;
  translationAdapterStatus: string;
  box64Version: string | null;
  box64Sha256: string | null;
  binaryPath: string | null;
  dependencyOrder: string[];
  dependencyValid: boolean;
  missingDependencies: Array<{ componentId: string; missingDepId: string }>;
  validationSuite: RuntimeValidationSuiteItem[];
  downloadedBytes: number;
  storageUsedBytes: number;
  graphicsPreference: string;
  hostWebGl: string;
  isolationEnabled: boolean;
  httpsOnly: boolean;
  logs: StructuredDiagnosticLog[];
}

export function createStructuredDiagnosticLog(input: {
  level: DiagnosticLogLevel;
  message: string;
  componentName?: string;
  deviceArch: string;
  componentVersion?: string | null;
  binaryPath?: string | null;
  missingDependencies?: string[];
  errorCode?: string | null;
  cause?: string | null;
  remediation?: string | null;
  now?: Date;
}): StructuredDiagnosticLog {
  const now = input.now ?? new Date();
  return {
    id: `${now.getTime()}-${Math.random().toString(36).slice(2, 7)}`,
    componentName: input.componentName || 'runtime-engine',
    timestamp: now.toLocaleTimeString('id-ID', { hour12: false }),
    isoTimestamp: now.toISOString(),
    deviceArch: input.deviceArch,
    componentVersion: input.componentVersion ?? null,
    binaryPath: input.binaryPath ?? null,
    missingDependencies: input.missingDependencies ?? [],
    errorCode: input.errorCode ?? null,
    cause: input.cause ?? null,
    remediation: input.remediation ?? null,
    level: input.level,
    message: input.message,
  };
}

export function formatStructuredLogsText(logs: readonly StructuredDiagnosticLog[]): string {
  if (logs.length === 0) {
    return 'NEXORA Diagnostic Logs: (empty)';
  }
  return logs
    .map((log) => {
      const parts = [
        `[${log.isoTimestamp}] [${log.level}] [${log.componentName}] arch=${log.deviceArch}`,
        log.componentVersion ? `version=${log.componentVersion}` : null,
        log.errorCode ? `code=${log.errorCode}` : null,
        log.binaryPath ? `path=${log.binaryPath}` : null,
        log.missingDependencies.length > 0
          ? `missing=${log.missingDependencies.join(',')}`
          : null,
        `msg="${log.message}"`,
        log.cause ? `cause="${log.cause}"` : null,
        log.remediation ? `fix="${log.remediation}"` : null,
      ].filter(Boolean);
      return parts.join(' | ');
    })
    .join('\n');
}

export function buildDiagnosticExportReport(input: {
  runtimeStatus: string;
  targetAbi: string;
  manifestFile: string;
  bridgeAvailable: boolean;
  wineStatus: string;
  box64Status: string;
  translationAdapterStatus: string;
  box64Version: string | null;
  box64Sha256: string | null;
  binaryPath: string | null;
  dependencyTree: DependencyTreeReport;
  validationSuite: RuntimeValidationSuiteItem[];
  downloadedBytes: number;
  storageUsedBytes: number;
  graphicsPreference: string;
  hostWebGl: string;
  isolationEnabled: boolean;
  httpsOnly: boolean;
  logs: StructuredDiagnosticLog[];
  nowIso?: string;
}): DiagnosticExportReport {
  return {
    generatedAtIso: input.nowIso ?? new Date().toISOString(),
    runtimeStatus: input.runtimeStatus,
    targetAbi: input.targetAbi,
    manifestFile: input.manifestFile,
    environment: input.bridgeAvailable ? 'android_native' : 'web_preview',
    wineStatus: input.wineStatus,
    box64Status: input.box64Status,
    translationAdapterStatus: input.translationAdapterStatus,
    box64Version: input.box64Version,
    box64Sha256: input.box64Sha256,
    binaryPath: input.binaryPath,
    dependencyOrder: input.dependencyTree.orderedIds,
    dependencyValid: input.dependencyTree.valid,
    missingDependencies: input.dependencyTree.missingDependencies,
    validationSuite: input.validationSuite,
    downloadedBytes: input.downloadedBytes,
    storageUsedBytes: input.storageUsedBytes,
    graphicsPreference: input.graphicsPreference,
    hostWebGl: input.hostWebGl,
    isolationEnabled: input.isolationEnabled,
    httpsOnly: input.httpsOnly,
    logs: input.logs,
  };
}

export function downloadDiagnosticReportFile(report: DiagnosticExportReport): boolean {
  try {
    if (typeof document === 'undefined' || typeof Blob === 'undefined' || typeof URL === 'undefined') {
      return false;
    }
    const json = JSON.stringify(report, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    const stamp = report.generatedAtIso.replace(/[:.]/g, '-').slice(0, 19);
    anchor.href = url;
    anchor.download = `nexora-runtime-diagnostic-${report.targetAbi}-${stamp}.json`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}
