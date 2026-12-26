import {
  ArrowLeft,
  CheckCircle2,
  Cpu,
  Download,
  RefreshCw,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import type { ManagedRuntimeComponent } from '../../../utils/smartSetupAction';
import { detectActualRuntimeArchitecture } from '../../../utils/dynamicRuntimeManifest';
import { SettingsCard } from './SettingsPrimitives';

interface RuntimeComponentsManageViewProps {
  isId: boolean;
  components: ManagedRuntimeComponent[];
  bridgeAvailable: boolean;
  archLabel?: string;
  manifestFileName?: string;
  actionFeedback: string | null;
  onBack: () => void;
  onValidateRuntime: () => void;
  onRepairComponent: (componentId: string, componentName: string) => void;
}

const INSTALL_BADGE: Record<ManagedRuntimeComponent['installStatus'], { label: string; cls: string }> = {
  INSTALLED: {
    label: 'INSTALLED',
    cls: 'bg-emerald-500/12 border-emerald-500/35 text-emerald-700 dark:text-emerald-300',
  },
  DOWNLOADING: {
    label: 'DOWNLOADING',
    cls: 'bg-sky-500/12 border-sky-500/35 text-sky-700 dark:text-sky-300',
  },
  MISSING: {
    label: 'MISSING',
    cls: 'bg-amber-500/12 border-amber-500/35 text-amber-700 dark:text-amber-300',
  },
  ERROR: {
    label: 'ERROR',
    cls: 'bg-rose-500/12 border-rose-500/35 text-rose-700 dark:text-rose-300',
  },
  CONTRACT_READY: {
    label: 'CONTRACT READY',
    cls: 'bg-blue-500/12 border-blue-500/35 text-blue-700 dark:text-blue-300',
  },
};

const VALIDATION_BADGE: Record<ManagedRuntimeComponent['validationStatus'], { label: string; cls: string }> = {
  VALIDATED: {
    label: 'VALIDATED',
    cls: 'text-emerald-600 dark:text-emerald-300',
  },
  PARTIALLY_VALIDATED: {
    label: 'PARTIALLY VALIDATED',
    cls: 'text-sky-600 dark:text-sky-300',
  },
  VALIDATING: {
    label: 'VALIDATING',
    cls: 'text-sky-600 dark:text-sky-300',
  },
  NEEDS_VALIDATION: {
    label: 'NEEDS VALIDATION',
    cls: 'text-amber-600 dark:text-amber-300',
  },
  FAILED: {
    label: 'FAILED',
    cls: 'text-rose-600 dark:text-rose-300',
  },
  INVALID: {
    label: 'FAILED',
    cls: 'text-rose-600 dark:text-rose-300',
  },
  CONTRACT_ONLY: {
    label: 'INTERFACE ONLY',
    cls: 'text-sky-600 dark:text-sky-300',
  },
};

function ValidationIcon({ status }: { status: ManagedRuntimeComponent['validationStatus'] }) {
  if (status === 'VALIDATED') return <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />;
  if (status === 'FAILED' || status === 'INVALID') return <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />;
  if (status === 'VALIDATING') return <RefreshCw className="w-3.5 h-3.5 text-sky-500 animate-spin shrink-0" />;
  if (status === 'PARTIALLY_VALIDATED') return <ShieldAlert className="w-3.5 h-3.5 text-sky-500 shrink-0" />;
  return <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />;
}

export function RuntimeComponentsManageView({
  isId,
  components,
  bridgeAvailable,
  archLabel,
  manifestFileName,
  actionFeedback,
  onBack,
  onValidateRuntime,
  onRepairComponent,
}: RuntimeComponentsManageViewProps) {
  const effectiveArchLabel = archLabel ?? detectActualRuntimeArchitecture().shortLabel;
  return (
    <div className="space-y-4">
      <SettingsCard
        title={isId ? 'Kelola Komponen Runtime' : 'Manage Runtime Components'}
        icon={<Cpu className="w-4 h-4" />}
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onValidateRuntime}
              className="h-8 px-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              {isId ? 'Validasi Semua' : 'Validate All'}
            </button>
            <button
              type="button"
              onClick={onBack}
              className="h-8 px-2.5 rounded-xl border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              {isId ? 'Kembali' : 'Back'}
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-600 dark:text-slate-300 mb-3 leading-relaxed">
          {isId
            ? `Ringkasan status instalasi, versi, arsitektur (${effectiveArchLabel}), dan validasi nyata${manifestFileName ? ` dari ${manifestFileName}` : ''}.`
            : `Real installation, version, architecture (${effectiveArchLabel}), and validation status${manifestFileName ? ` from ${manifestFileName}` : ''}.`}
        </p>

        {actionFeedback && (
          <div className="mb-3 p-2.5 rounded-xl bg-sky-500/10 border border-sky-400/30 text-[11.5px] text-sky-900 dark:text-sky-100">
            {actionFeedback}
          </div>
        )}

        <div className="space-y-2.5">
          {components.map((comp) => {
            const inst = INSTALL_BADGE[comp.installStatus];
            const val = VALIDATION_BADGE[comp.validationStatus];
            return (
              <div
                key={comp.id}
                className="rounded-xl border border-slate-200/80 dark:border-blue-400/20 bg-slate-50/70 dark:bg-[#070f2b]/70 p-3.5 space-y-2"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-white">
                        {comp.name}
                      </span>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[10px] font-mono font-semibold ${inst.cls}`}
                      >
                        {inst.label}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      {comp.roleLabel} · {comp.license}
                    </div>
                  </div>
                  <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold shrink-0">
                    <ValidationIcon status={comp.validationStatus} />
                    <span className={val.cls}>{val.label}</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono">
                  <div className="px-2.5 py-1.5 rounded-lg bg-white/70 dark:bg-[#050b20]/60 border border-slate-200/70 dark:border-blue-400/15 text-slate-700 dark:text-slate-200">
                    {isId ? 'Versi' : 'Version'}: {comp.version || (isId ? 'Belum terdeteksi' : 'Not detected')}
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg bg-white/70 dark:bg-[#050b20]/60 border border-slate-200/70 dark:border-blue-400/15 text-slate-700 dark:text-slate-200">
                    {isId ? 'Arsitektur' : 'Arch'}: {comp.architecture}
                  </div>
                </div>

                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  {comp.sourceNote}
                </p>

                {comp.canDownloadIndividually && comp.componentIdForBridge && (
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => onRepairComponent(comp.componentIdForBridge!, comp.name)}
                      className="h-7.5 px-2.5 rounded-lg border border-slate-300 dark:border-blue-400/30 hover:bg-blue-500/10 text-[11px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {comp.installStatus === 'INSTALLED' ? (
                        <Wrench className="w-3 h-3" />
                      ) : (
                        <Download className="w-3 h-3" />
                      )}
                      {comp.installStatus === 'INSTALLED'
                        ? isId
                          ? 'Perbarui / Perbaiki'
                          : 'Update / Repair'
                        : isId
                          ? 'Pasang Komponen'
                          : 'Install Component'}
                    </button>
                    {!bridgeAvailable && (
                      <span className="text-[10.5px] text-slate-500 dark:text-slate-400">
                        {isId
                          ? `Tersedia penuh di APK Android 10+ ${effectiveArchLabel}`
                          : `Full native control in Android 10+ ${effectiveArchLabel} APK`}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </SettingsCard>
    </div>
  );
}
