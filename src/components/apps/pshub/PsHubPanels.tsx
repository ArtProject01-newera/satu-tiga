import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Keyboard,
  Maximize2,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  Volume2,
} from 'lucide-react';
import type { AppId } from '../../../data/types';
import {
  PPSSPP_LICENSE,
  PPSSPP_PINNED_VERSION,
  PPSSPP_PRESETS,
  PPSSPP_UPSTREAM_REPO,
  evaluatePspNinePointDiagnostics,
  formatFileSizeBytes,
  generatePpssppIniSnippet,
  getPspCoreRemediationHint,
  type PpssppAudioBackend,
  type PpssppBackend,
  type PpssppDisplayScale,
  type PpssppPresetId,
  type PpssppSettingsConfig,
  type PpssppStatus,
  type PpssppTextureFilter,
  type PpssppTextureScalingType,
  type PsControllerProfile,
  type PsHubScanSummary,
  type PspGameEntry,
  type PspGameFormat,
  type PspSaveOverview,
} from '../../../utils/psHubEngine';
import { NeonToggle } from '../xgame/XGamePrimitives';

export function PsHubScannerPanel({
  games,
  lastScan,
  isScanning,
  onPickSafFolder,
  onRescanSafFolder,
  onBrowserFilesSelected,
  onAddManualGame,
  onRemoveGame,
  onNotify,
}: {
  games: PspGameEntry[];
  lastScan: PsHubScanSummary | null;
  isScanning: boolean;
  onPickSafFolder: () => void;
  onRescanSafFolder: () => void;
  onBrowserFilesSelected: (files: FileList) => void;
  onAddManualGame: (input: {
    title: string;
    gameId: string;
    format: PspGameFormat;
    uri: string;
    description: string;
    coverDataUrl: string | null;
  }) => void;
  onRemoveGame: (id: string) => void;
  onNotify?: (title: string, msg: string) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const [title, setTitle] = useState('');
  const [gameId, setGameId] = useState('');
  const [format, setFormat] = useState<PspGameFormat>('ISO');
  const [uri, setUri] = useState('');
  const [description, setDescription] = useState('');
  const [coverDataUrl, setCoverDataUrl] = useState<string | null>(null);

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !file.type.startsWith('image/')) return;
    if (file.size > 512 * 1024) {
      onNotify?.('Cover Terlalu Besar', 'Gunakan gambar artwork di bawah 512 KB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:image/')) {
        setCoverDataUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      onNotify?.('Game Scanner', 'Masukkan judul game terlebih dahulu.');
      return;
    }
    onAddManualGame({
      title: title.trim(),
      gameId: gameId.trim().toUpperCase(),
      format,
      uri: uri.trim(),
      description: description.trim(),
      coverDataUrl,
    });
    setTitle('');
    setGameId('');
    setUri('');
    setDescription('');
    setCoverDataUrl(null);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-400/25 bg-[#081230]/80 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-black text-white flex items-center gap-2">
              <FolderOpen className="w-4 h-4 text-sky-400" />
              Game Scanner (SAF — Android 10+)
            </h2>
            <p className="text-xs text-slate-300/80">
              Pindai file <strong>.ISO</strong>, <strong>.CSO</strong>, <strong>.PBP</strong> milik
              Anda secara sah melalui Storage Access Framework. File asli tidak pernah dihapus atau
              dipindahkan.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".iso,.cso,.pbp,.elf,.prx,.png,.jpg,.jpeg,.webp"
              onChange={(e) => {
                if (e.target.files && e.target.files.length > 0) {
                  onBrowserFilesSelected(e.target.files);
                }
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              type="button"
              onClick={onPickSafFolder}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 px-3.5 py-2 text-xs font-bold text-white shadow-[0_0_18px_rgba(56,189,248,0.35)]"
            >
              <FolderOpen className="w-3.5 h-3.5" />
              Pilih Folder (SAF)
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-semibold text-sky-100"
            >
              <HardDrive className="w-3.5 h-3.5" />
              Scan File Lokal
            </button>
            <button
              type="button"
              onClick={onRescanSafFolder}
              disabled={isScanning}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 px-3 py-2 text-xs font-semibold text-slate-200 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
              Rescan
            </button>
          </div>
        </div>

        {lastScan && (
          <div
            className={`rounded-xl border px-3 py-2 text-xs flex flex-wrap items-center justify-between gap-2 ${
              lastScan.ok
                ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-100'
                : 'border-amber-400/35 bg-amber-500/10 text-amber-100'
            }`}
          >
            <span>
              {lastScan.ok
                ? `Pemindaian selesai: ${lastScan.totalScanned} game terdeteksi · ${lastScan.duplicateCount} duplikat ditandai.`
                : lastScan.message || 'Pemindaian dibatalkan atau gagal.'}
            </span>
            {lastScan.persisted && (
              <span className="text-[10.5px] font-semibold text-emerald-300">
                Izin SAF tersimpan
              </span>
            )}
          </div>
        )}
      </div>

      {/* Add Game Manually */}
      <form
        onSubmit={handleManualSubmit}
        className="rounded-2xl border border-sky-400/20 bg-[#081230]/70 backdrop-blur-md p-4 space-y-3"
      >
        <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
          <Plus className="w-4 h-4 text-sky-400" />
          Tambahkan Game Manual
        </h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <label className="space-y-1 text-slate-300">
            <span>Judul Game *</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Contoh: Action Adventure PSP"
              className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-white focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </label>
          <label className="space-y-1 text-slate-300">
            <span>Game ID (opsional)</span>
            <input
              type="text"
              value={gameId}
              onChange={(e) => setGameId(e.target.value)}
              placeholder="ULUS10000"
              className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-white font-mono focus:outline-none focus:ring-2 focus:ring-sky-400"
            />
          </label>
          <label className="space-y-1 text-slate-300">
            <span>Format</span>
            <select
              value={format}
              onChange={(e) => setFormat(e.target.value as PspGameFormat)}
              className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-white"
            >
              <option value="ISO">ISO</option>
              <option value="CSO">CSO</option>
              <option value="PBP">PBP</option>
              <option value="ELF">ELF</option>
            </select>
          </label>
          <label className="space-y-1 text-slate-300">
            <span>SAF URI / Nama File</span>
            <input
              type="text"
              value={uri}
              onChange={(e) => setUri(e.target.value)}
              placeholder="content://... atau namafile.iso"
              className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-white"
            />
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Deskripsi singkat game (opsional)"
            className="flex-1 min-w-[200px] rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-xs text-white"
          />
          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => coverInputRef.current?.click()}
            className="rounded-lg border border-sky-400/35 bg-sky-500/10 hover:bg-sky-500/20 px-3 py-1.5 text-xs font-semibold text-sky-100"
          >
            {coverDataUrl ? 'Cover Dipilih ✓' : 'Upload Cover'}
          </button>
          <button
            type="submit"
            className="rounded-lg bg-blue-600 hover:bg-blue-500 px-4 py-1.5 text-xs font-bold text-white"
          >
            Simpan ke Library
          </button>
        </div>
      </form>

      {/* Scanned Entries Table */}
      <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/70 p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white">Daftar Terpindai ({games.length})</h3>
        </div>
        {games.length === 0 ? (
          <p className="text-xs text-slate-400">
            Belum ada file game di library. Gunakan tombol <strong>Pilih Folder (SAF)</strong> di
            Android atau <strong>Scan File Lokal</strong> / tambah manual untuk mulai.
          </p>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {games.map((g) => (
              <div
                key={g.id}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#04091e]/80 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-bold text-white truncate flex items-center gap-2">
                    <span>{g.title}</span>
                    {g.isDuplicate && (
                      <span className="text-[10px] font-bold text-amber-300 inline-flex items-center gap-0.5">
                        <AlertTriangle className="w-3 h-3" /> Duplikat
                      </span>
                    )}
                  </div>
                  <div className="text-[10.5px] text-slate-400 truncate">
                    {g.format} · {formatFileSizeBytes(g.sizeBytes)}
                    {g.gameId ? ` · ID: ${g.gameId}` : ''} · {g.sourceKind}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveGame(g.id)}
                  className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/20"
                  aria-label={`Hapus ${g.title} dari library`}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function PsHubSettingsPanel({
  ppssppStatus,
  settings,
  controllerProfile,
  retryingCore = false,
  initialSection = 'emulator',
  onRetryCoreInit,
  onChangeSettings,
  onApplyPreset,
  onOpenOfficialInstall,
  onOpenPpssppApp,
  onOpenDiagnostics,
  onNotify,
}: {
  ppssppStatus: PpssppStatus;
  settings: PpssppSettingsConfig;
  controllerProfile: PsControllerProfile;
  retryingCore?: boolean;
  initialSection?: 'emulator' | 'graphics' | 'display' | 'audio';
  onRetryCoreInit?: () => void;
  onChangeSettings: (patch: Partial<PpssppSettingsConfig>) => void;
  onApplyPreset: (preset: PpssppPresetId) => void;
  onOpenOfficialInstall: (preferPlayStore: boolean) => void;
  onOpenPpssppApp: () => void;
  onOpenDiagnostics?: () => void;
  onNotify?: (title: string, msg: string) => void;
}) {
  const [section, setSection] = useState<'emulator' | 'graphics' | 'display' | 'audio'>(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);
  const [copied, setCopied] = useState(false);
  const iniContent = generatePpssppIniSnippet(settings, controllerProfile);

  const handleCopyIni = () => {
    void navigator.clipboard?.writeText(iniContent);
    setCopied(true);
    onNotify?.('PPSSPP Config', 'Konfigurasi ppsspp.ini disalin ke clipboard.');
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadIni = () => {
    const blob = new Blob([iniContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ppsspp.ini';
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('PPSSPP Config', 'File ppsspp.ini diekspor.');
  };

  return (
    <div className="space-y-4">
      {/* Honest Integrated PPSSPP Core Status Card */}
      <div className="rounded-2xl border border-sky-400/30 bg-[#081230]/85 backdrop-blur-md p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <ShieldCheck
                className={`w-5 h-5 shrink-0 ${
                  ppssppStatus.coreAvailable ? 'text-emerald-400' : 'text-amber-300'
                }`}
              />
              <h2 className="text-base font-black text-white">
                Core Emulator PSP Terintegrasi:{' '}
                <span className={ppssppStatus.coreAvailable ? 'text-emerald-300' : 'text-amber-300'}>
                  {ppssppStatus.coreState}
                </span>
              </h2>
            </div>
            <p className="text-xs text-slate-300/85">
              {ppssppStatus.coreAvailable
                ? `PPSSPP ${ppssppStatus.coreVersion} · ABI aktif: ${ppssppStatus.loadedAbi ?? ppssppStatus.deviceAbi ?? 'ARM'} · Audio: ${ppssppStatus.audioBackend} · Lisensi: ${ppssppStatus.license}`
                : ppssppStatus.technicalError ||
                  `Mode in-process dari source resmi PPSSPP ${PPSSPP_PINNED_VERSION} (${PPSSPP_LICENSE}). Tanpa aplikasi eksternal, Box64/Box86, atau WebView emulation.`}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onOpenDiagnostics && (
              <button
                type="button"
                onClick={onOpenDiagnostics}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/45 bg-sky-500/20 hover:bg-sky-500/30 px-3 py-2 text-xs font-semibold text-sky-100"
              >
                <ShieldCheck className="w-3.5 h-3.5" /> System Diagnostics
              </button>
            )}
            {onRetryCoreInit && (
              <button
                type="button"
                disabled={retryingCore}
                onClick={onRetryCoreInit}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-60 px-3 py-2 text-xs font-semibold text-amber-100"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${retryingCore ? 'animate-spin' : ''}`} />
                {retryingCore ? 'Memeriksa...' : 'Retry & Cek Ulang'}
              </button>
            )}
            {ppssppStatus.coreAvailable && (
              <button
                type="button"
                onClick={onOpenPpssppApp}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-bold text-white"
              >
                <Sliders className="w-3.5 h-3.5" /> Menu Core Native
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenOfficialInstall(false)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-semibold text-sky-100"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Source PPSSPP (GPL-2.0)
            </button>
          </div>
        </div>

        {/* Runtime 9-Point Validation Matrix */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-2 border-t border-white/10 text-[10.5px]">
          {evaluatePspNinePointDiagnostics(
            ppssppStatus,
            typeof window !== 'undefined' &&
              Boolean(window.NexoraAndroidBridge?.pshubGetPpssppStatusJson)
          ).map((check) => (
            <div
              key={check.id}
              className={`rounded-lg border px-2.5 py-1.5 ${
                check.status === 'PASS'
                  ? 'border-emerald-400/30 bg-emerald-500/10 text-emerald-200'
                  : check.status === 'FAIL'
                    ? 'border-rose-400/35 bg-rose-500/10 text-rose-200'
                    : 'border-amber-400/30 bg-amber-500/10 text-amber-200'
              }`}
              title={check.detail}
            >
              <div className="text-[10px] opacity-80 truncate">{check.label}</div>
              <div className="font-bold">{check.status}</div>
            </div>
          ))}
        </div>

        {!ppssppStatus.coreAvailable &&
          (ppssppStatus.errorCode ||
            ppssppStatus.missingAssets.length > 0 ||
            ppssppStatus.initSteps.length > 0) && (
            <div className="rounded-xl border border-amber-400/25 bg-black/25 px-3 py-2.5 text-[11px] text-slate-200 space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1.5 text-[10.5px]">
                {ppssppStatus.errorCode && (
                  <div>
                    <span className="text-slate-400">Kode error: </span>
                    <span className="font-mono font-bold text-amber-300">
                      {ppssppStatus.errorCode}
                    </span>
                  </div>
                )}
                <div>
                  <span className="text-slate-400">Versi Core: </span>
                  <span className="font-mono text-slate-100">
                    {ppssppStatus.coreVersion || PPSSPP_PINNED_VERSION}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">ABI (Perangkat / Dimuat): </span>
                  <span className="font-mono text-slate-100">
                    {ppssppStatus.deviceAbi || 'unknown'} / {ppssppStatus.loadedAbi || 'none'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">JNI Load: </span>
                  <span
                    className={`font-mono font-bold ${
                      ppssppStatus.nativeLibLoaded && ppssppStatus.jniOnLoadFound
                        ? 'text-emerald-300'
                        : ppssppStatus.nativeLibLoaded
                          ? 'text-amber-300'
                          : 'text-rose-300'
                    }`}
                  >
                    {ppssppStatus.nativeLibLoaded ? 'LOADED' : 'MISSING'}
                  </span>
                  <span className="text-slate-400 font-mono">
                    {' '}
                    (JNI_OnLoad: {ppssppStatus.jniOnLoadFound ? 'OK' : 'NO'}, simbol: {ppssppStatus.jniNativeAppSymbols ?? 0})
                  </span>
                </div>
                <div>
                  <span className="text-slate-400">Assets PPSSPP: </span>
                  <span
                    className={`font-mono font-bold ${
                      ppssppStatus.runtimeAssetsPresent && ppssppStatus.missingAssets.length === 0
                        ? 'text-emerald-300'
                        : 'text-amber-300'
                    }`}
                  >
                    {ppssppStatus.runtimeAssetsPresent && ppssppStatus.missingAssets.length === 0
                      ? 'OK'
                      : 'MISSING'}
                  </span>
                </div>
                <div className="sm:col-span-2 lg:col-span-3 break-all">
                  <span className="text-slate-400">Path Library: </span>
                  <span className="font-mono text-slate-200">
                    {ppssppStatus.loadedLibPath || ppssppStatus.nativeLibDir || 'tidak ditemukan'}
                  </span>
                </div>
                {ppssppStatus.missingAssets.length > 0 && (
                  <div className="sm:col-span-2 lg:col-span-3 text-amber-200">
                    Assets hilang:{' '}
                    <span className="font-mono">{ppssppStatus.missingAssets.join(', ')}</span>
                  </div>
                )}
              </div>
              {ppssppStatus.errorCode && (
                <div className="rounded-lg border border-sky-400/25 bg-sky-500/10 px-2.5 py-1.5 text-[10.5px] text-sky-100 leading-relaxed">
                  <span className="font-bold text-sky-300">Solusi: </span>
                  {getPspCoreRemediationHint(ppssppStatus.errorCode)}
                  {ppssppStatus.errorCode === 'library_missing' && (
                    <>
                      {' '}
                      Pasang <span className="font-mono font-semibold">NEXORA-debug-arm64.apk</span>,{' '}
                      <span className="font-mono font-semibold">NEXORA-ARM64-debug.apk</span>,{' '}
                      <span className="font-mono font-semibold">NEXORA-PSP-ARM64-debug.apk</span>, atau{' '}
                      <span className="font-mono font-semibold">NEXORA-PSP-ARM64.apk</span> untuk perangkat 64-bit.
                    </>
                  )}
                </div>
              )}
              {ppssppStatus.initSteps.length > 0 && (
                <div className="space-y-1 pt-1 border-t border-white/10">
                  {ppssppStatus.initSteps.map((step) => (
                    <div
                      key={step.id}
                      className="flex flex-wrap items-baseline justify-between gap-2 text-[10.5px]"
                    >
                      <span className="font-semibold text-slate-100">{step.label}</span>
                      <span
                        className={
                          step.status === 'ok'
                            ? 'text-emerald-300 font-bold'
                            : step.status === 'error'
                              ? 'text-rose-300 font-bold'
                              : 'text-amber-300 font-bold'
                        }
                      >
                        {step.status.toUpperCase()}
                      </span>
                      {step.detail && (
                        <span className="w-full text-[10px] text-slate-300/85 font-mono break-all">
                          {step.detail}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
      </div>

      {/* Sub-navigation: Emulator | Grafis | Layar | Audio */}
      <div className="flex flex-wrap gap-1.5 rounded-2xl border border-[#168BFF]/25 bg-[#050B25]/80 p-1.5 w-fit">
        {(
          [
            ['emulator', 'Umum & Preset', ShieldCheck],
            ['graphics', 'Pengaturan Grafis', Sliders],
            ['display', 'Pengaturan Layar', Maximize2],
            ['audio', 'Audio', Volume2],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setSection(id)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2.5 min-h-[40px] text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
              section === id
                ? 'nexora-ps-nav-active text-white'
                : 'text-[#A8B5D8] hover:text-white hover:bg-white/5'
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {/* Performance Presets (always visible on Emulator Settings) */}
      {section === 'emulator' && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-2.5">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <h3 className="text-sm font-bold text-white">Performance Presets</h3>
              <span className="text-[10.5px] text-slate-400">
                Setiap preset langsung mengubah kunci nyata ppsspp.ini (resolusi, buffer, AF, texture scaling, lazy cache).
              </span>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {(Object.keys(PPSSPP_PRESETS) as PpssppPresetId[]).map((id) => {
                const p = PPSSPP_PRESETS[id];
                const active = settings.preset === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onApplyPreset(id)}
                    className={`rounded-xl border p-3 text-left transition-all ${
                      active
                        ? 'border-sky-300 bg-blue-600/30 shadow-[0_0_18px_rgba(56,189,248,0.3)]'
                        : 'border-white/10 bg-[#04091e]/80 hover:border-sky-400/45'
                    }`}
                  >
                    <div className="text-xs font-black text-white">{p.label}</div>
                    <div className="text-[10.5px] text-slate-300/80 mt-0.5 leading-snug">
                      {p.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
            <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-2.5">
              <h3 className="text-sm font-bold text-white">Konfigurasi ppsspp.ini Aktif</h3>
              <div className="flex gap-1.5 justify-end">
                <button
                  type="button"
                  onClick={handleCopyIni}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/10 px-2.5 py-1 text-[11px] font-semibold text-sky-100"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Disalin' : 'Copy'}
                </button>
                <button
                  type="button"
                  onClick={handleDownloadIni}
                  className="inline-flex items-center gap-1 rounded-lg bg-blue-600 hover:bg-blue-500 px-2.5 py-1 text-[11px] font-bold text-white"
                >
                  <Download className="w-3 h-3" /> Export ppsspp.ini
                </button>
              </div>
              <pre className="rounded-lg bg-[#030614] border border-white/10 p-2.5 text-[10px] text-sky-200/90 max-h-48 overflow-auto font-mono">
                {iniContent}
              </pre>
            </div>

            <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-2 text-slate-300">
              <h3 className="text-sm font-bold text-white">Lisensi &amp; Kepatuhan Open-Source</h3>
              <p className="leading-relaxed">
                Emulator terintegrasi menggunakan source code resmi <strong>PPSSPP</strong> ({PPSSPP_PINNED_VERSION}) oleh Henrik Rydgård dan kontributor di bawah lisensi{' '}
                <strong className="text-sky-300">{PPSSPP_LICENSE}</strong>.
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[11px] text-slate-300/90">
                <li>Distribusi APK yang menyertakan <code>libppsspp_jni.so</code> wajib menyertakan teks lisensi GPL-2.0-or-later &amp; akses source code yang sesuai.</li>
                <li>Target ABI: <code>arm64-v8a</code> (ELF64) &amp; <code>armeabi-v7a</code> (ELF32), terpisah per APK.</li>
                <li>NEXORA tidak menyertakan game berhak cipta, ROM, atau file BIOS PSP.</li>
                <li className="break-all">Source resmi: {PPSSPP_UPSTREAM_REPO}</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {section === 'graphics' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs animate-nexora-ps-page">
          <div className="nexora-ps-glass rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
              <Sliders className="w-4 h-4 text-[#00D9FF]" /> Backend, Resolusi &amp; Tekstur
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Backend Vulkan / OpenGL</span>
                <select
                  value={settings.renderingBackend}
                  onChange={(e) =>
                    onChangeSettings({ renderingBackend: e.target.value as PpssppBackend })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value="Vulkan">Vulkan {ppssppStatus.vulkanSupported ? '(Didukung)' : '(Auto-fallback GLES)'}</option>
                  <option value="OpenGL">OpenGL ES 3.0</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Rendering Resolution</span>
                <select
                  value={settings.renderingResolution}
                  onChange={(e) =>
                    onChangeSettings({ renderingResolution: Number(e.target.value) as 1 | 2 | 3 | 4 })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value={1}>1x PSP (480×272)</option>
                  <option value={2}>2x PSP (960×544)</option>
                  <option value={3}>3x PSP (1440×816)</option>
                  <option value={4}>4x PSP (1920×1088)</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Rendering Mode</span>
                <select
                  value={settings.bufferedRendering ? 'buffered' : 'skip'}
                  onChange={(e) =>
                    onChangeSettings({ bufferedRendering: e.target.value === 'buffered' })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value="buffered">Buffered Rendering</option>
                  <option value="skip">Skip Buffer Effects (Cepat)</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Frame Skipping</span>
                <select
                  value={settings.frameskipping}
                  onChange={(e) =>
                    onChangeSettings({
                      frameskipping: Number(e.target.value) as 0 | 1 | 2 | 3 | 4 | 5,
                    })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value={0}>Off</option>
                  <option value={1}>1</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                  <option value={5}>5</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Texture Filtering</span>
                <select
                  value={settings.textureFiltering}
                  onChange={(e) =>
                    onChangeSettings({ textureFiltering: e.target.value as PpssppTextureFilter })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value="Auto">Auto</option>
                  <option value="Nearest">Nearest</option>
                  <option value="Linear">Linear</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Anisotropic Filtering</span>
                <select
                  value={settings.anisotropicFiltering}
                  onChange={(e) =>
                    onChangeSettings({
                      anisotropicFiltering: Number(e.target.value) as 0 | 2 | 4 | 8 | 16,
                    })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value={0}>Off</option>
                  <option value={2}>2x</option>
                  <option value={4}>4x</option>
                  <option value={8}>8x</option>
                  <option value={16}>16x</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Texture Scaling</span>
                <select
                  value={settings.textureScalingLevel}
                  onChange={(e) =>
                    onChangeSettings({
                      textureScalingLevel: Number(e.target.value) as 1 | 2 | 3 | 4 | 5,
                    })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value={1}>Off (1x)</option>
                  <option value={2}>2x</option>
                  <option value={3}>3x</option>
                  <option value={4}>4x</option>
                  <option value={5}>5x</option>
                </select>
              </label>
              <label className="space-y-1 text-[#A8B5D8]">
                <span>Scaling Algorithm</span>
                <select
                  value={settings.textureScalingType}
                  onChange={(e) =>
                    onChangeSettings({
                      textureScalingType: e.target.value as PpssppTextureScalingType,
                    })
                  }
                  className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
                >
                  <option value="xBRZ">xBRZ</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Bicubic">Bicubic</option>
                  <option value="HybridBicubic">Hybrid + Bicubic</option>
                </select>
              </label>
            </div>
          </div>

          <div className="nexora-ps-glass rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Hardware Transform &amp; Kompatibilitas</h3>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Buffered Rendering</span>
              <NeonToggle
                checked={settings.bufferedRendering}
                onChange={(next) => onChangeSettings({ bufferedRendering: next })}
                label="Buffered Rendering"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Hardware Transform</span>
              <NeonToggle
                checked={settings.hardwareTransform}
                onChange={(next) => onChangeSettings({ hardwareTransform: next })}
                label="Hardware Transform"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Software Skinning</span>
              <NeonToggle
                checked={settings.softwareSkinning}
                onChange={(next) => onChangeSettings({ softwareSkinning: next })}
                label="Software Skinning"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Lazy Texture Caching</span>
              <NeonToggle
                checked={settings.lazyTextureCaching}
                onChange={(next) => onChangeSettings({ lazyTextureCaching: next })}
                label="Lazy Texture Caching"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Deposterize Texture</span>
              <NeonToggle
                checked={settings.deposterize}
                onChange={(next) => onChangeSettings({ deposterize: next })}
                label="Deposterize"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Auto Frameskip</span>
              <NeonToggle
                checked={settings.autoFrameskip}
                onChange={(next) => onChangeSettings({ autoFrameskip: next })}
                label="Auto Frameskip"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>VSync</span>
              <NeonToggle
                checked={settings.vsyncEnabled}
                onChange={(next) => onChangeSettings({ vsyncEnabled: next })}
                label="VSync"
              />
            </div>
            <p className="text-[10.5px] text-[#A8B5D8] leading-relaxed pt-1 border-t border-white/10">
              Seluruh opsi ini langsung ditulis ke file konfigurasi nyata <code>ppsspp.ini</code> sesuai dukungan PPSSPP {PPSSPP_PINNED_VERSION}. Pengaturan default tidak diubah tanpa persetujuan Anda.
            </p>
          </div>
        </div>
      )}

      {section === 'display' && (
        <div className="nexora-ps-glass rounded-2xl p-4 space-y-3.5 text-xs max-w-2xl animate-nexora-ps-page">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Maximize2 className="w-4 h-4 text-[#00E69A]" /> Pengaturan Layar &amp; Tampilan
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="space-y-1 text-[#A8B5D8]">
              <span>Display Scaling</span>
              <select
                value={settings.displayScaling}
                onChange={(e) =>
                  onChangeSettings({ displayScaling: e.target.value as PpssppDisplayScale })
                }
                className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
              >
                <option value="Fit">Fit (Proporsional)</option>
                <option value="16:9">16:9</option>
                <option value="4:3">4:3</option>
                <option value="Stretch">Stretch (Layar Penuh)</option>
              </select>
            </label>
            <label className="space-y-1 text-[#A8B5D8]">
              <span>Spline / Bezier Curves Quality</span>
              <select
                value={settings.splineBezierQuality}
                onChange={(e) =>
                  onChangeSettings({ splineBezierQuality: Number(e.target.value) as 0 | 1 | 2 })
                }
                className="w-full rounded-xl bg-[#050B25] border border-[#168BFF]/35 px-2.5 py-2 min-h-[40px] text-white"
              >
                <option value={0}>Low (Cepat)</option>
                <option value={1}>Medium (Seimbang)</option>
                <option value={2}>High (Detail)</option>
              </select>
            </label>
          </div>
          <div className="space-y-2.5 pt-2 border-t border-white/10">
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>VSync (Sinkronisasi Vertikal)</span>
              <NeonToggle
                checked={settings.vsyncEnabled}
                onChange={(next) => onChangeSettings({ vsyncEnabled: next })}
                label="VSync"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>FPS Display (Core Native)</span>
              <NeonToggle
                checked={settings.showFpsCounter}
                onChange={(next) => onChangeSettings({ showFpsCounter: next })}
                label="FPS Display"
              />
            </div>
            <div className="flex items-center justify-between text-slate-100 min-h-[36px]">
              <span>Buffered Rendering</span>
              <NeonToggle
                checked={settings.bufferedRendering}
                onChange={(next) => onChangeSettings({ bufferedRendering: next })}
                label="Buffered Rendering"
              />
            </div>
          </div>
        </div>
      )}

      {section === 'audio' && (
        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3 text-xs max-w-xl">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Volume2 className="w-4 h-4 text-sky-400" /> Audio Settings
          </h3>
          <div className="flex items-center justify-between text-slate-200">
            <span>Aktifkan Audio</span>
            <NeonToggle
              checked={settings.audioEnabled}
              onChange={(next) => onChangeSettings({ audioEnabled: next })}
              label="Audio Enabled"
            />
          </div>
          <label className="block space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span>Volume Audio</span>
              <span className="font-bold text-white tabular-nums">{settings.audioVolume}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={settings.audioVolume}
              onChange={(e) => onChangeSettings({ audioVolume: Number(e.target.value) })}
              className="w-full accent-sky-400 h-1.5"
            />
          </label>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-slate-300">
              <span>Audio Backend</span>
              <select
                value={settings.audioBackend}
                onChange={(e) =>
                  onChangeSettings({ audioBackend: e.target.value as PpssppAudioBackend })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value="Auto">Auto</option>
                <option value="AAudio">AAudio</option>
                <option value="OpenSL ES">OpenSL ES</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Audio Latency</span>
              <select
                value={settings.audioLatency}
                onChange={(e) =>
                  onChangeSettings({
                    audioLatency: e.target.value as 'Low' | 'Medium' | 'High',
                  })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </label>
          </div>
        </div>
      )}
    </div>
  );
}

export function PsHubControllerPanel({
  profile,
  connectedGamepads,
  onChangeProfile,
  onSaveProfile,
  onLaunchApp,
}: {
  profile: PsControllerProfile;
  connectedGamepads: string[];
  onChangeProfile: (patch: Partial<PsControllerProfile>) => void;
  onSaveProfile: () => void;
  onLaunchApp?: (appId: AppId) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-400/25 bg-[#081230]/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-white flex items-center gap-2">
            <Gamepad2 className="w-4 h-4 text-sky-400" />
            Controller Support &amp; Mapping
          </h2>
          <p className="text-xs text-slate-300/80">
            Mendukung Bluetooth Gamepad, USB Gamepad, Keyboard, Touchscreen, serta integrasi{' '}
            <strong>NEXORA KEYMAPPER</strong>. Prioritaskan pengaturan input resmi di dalam PPSSPP.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onLaunchApp?.('keymapper')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-purple-400/45 bg-purple-600/25 hover:bg-purple-600/40 px-3 py-2 text-xs font-bold text-purple-100"
          >
            <Keyboard className="w-3.5 h-3.5" /> Buka NEXORA KEYMAPPER
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp?.('gaming')}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-2 text-xs font-bold text-sky-100"
          >
            Buka X-GAME
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 text-xs space-y-2">
        <div className="font-bold text-white">
          Perangkat Gamepad Terdeteksi ({connectedGamepads.length})
        </div>
        {connectedGamepads.length === 0 ? (
          <p className="text-slate-400">
            Belum ada controller Bluetooth/USB terhubung. Sambungkan gamepad lalu tekan sembarang
            tombol untuk mendeteksi.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {connectedGamepads.map((name, i) => (
              <span
                key={`${name}-${i}`}
                className="rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-emerald-200 font-semibold"
              >
                {name}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Analog &amp; Layout</h3>
          <label className="block space-y-1 text-slate-300">
            <span>Nama Profil Controller</span>
            <input
              type="text"
              value={profile.profileName}
              onChange={(e) => onChangeProfile({ profileName: e.target.value })}
              className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2.5 py-1.5 text-white"
            />
          </label>
          <label className="block space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span>Sensitivitas Analog Stick</span>
              <span className="font-bold text-white tabular-nums">
                {Math.round(profile.analogSensitivity * 100)}%
              </span>
            </div>
            <input
              type="range"
              min={50}
              max={200}
              value={Math.round(profile.analogSensitivity * 100)}
              onChange={(e) => onChangeProfile({ analogSensitivity: Number(e.target.value) / 100 })}
              className="w-full accent-sky-400 h-1.5"
            />
          </label>
          <label className="block space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span>Deadzone</span>
              <span className="font-bold text-white tabular-nums">{profile.deadzonePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              value={profile.deadzonePct}
              onChange={(e) => onChangeProfile({ deadzonePct: Number(e.target.value) })}
              className="w-full accent-sky-400 h-1.5"
            />
          </label>
          <div className="flex items-center justify-between text-slate-200">
            <span>Custom Touch Layout</span>
            <select
              value={profile.touchLayout}
              onChange={(e) =>
                onChangeProfile({
                  touchLayout: e.target.value as 'standard' | 'compact' | 'minimal',
                })
              }
              className="rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1 text-white"
            >
              <option value="standard">Standard</option>
              <option value="compact">Compact</option>
              <option value="minimal">Minimal</option>
            </select>
          </div>
          <label className="block space-y-1 text-slate-300">
            <div className="flex justify-between">
              <span>Opasitas Tombol Sentuh</span>
              <span className="font-bold text-white tabular-nums">{profile.touchOpacityPct}%</span>
            </div>
            <input
              type="range"
              min={10}
              max={100}
              value={profile.touchOpacityPct}
              onChange={(e) => onChangeProfile({ touchOpacityPct: Number(e.target.value) })}
              className="w-full accent-sky-400 h-1.5"
            />
          </label>
          <div className="flex items-center justify-between text-slate-200">
            <span>Hide On-screen Controls</span>
            <NeonToggle
              checked={profile.hideTouchControls}
              onChange={(next) => onChangeProfile({ hideTouchControls: next })}
              label="Hide On-screen Controls"
            />
          </div>
          <div className="flex items-center justify-between text-slate-200">
            <span>Getar / Haptic Feedback</span>
            <NeonToggle
              checked={profile.vibrationEnabled}
              onChange={(next) => onChangeProfile({ vibrationEnabled: next })}
              label="Vibration"
            />
          </div>
          <button
            type="button"
            onClick={onSaveProfile}
            className="w-full rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 py-2 font-bold text-white"
          >
            Save Controller Profile
          </button>
        </div>

        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-2.5">
          <h3 className="text-sm font-bold text-white">Button Mapping (PSP)</h3>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['cross', 'Cross (Confirm)'],
                ['circle', 'Circle (Back)'],
                ['square', 'Square'],
                ['triangle', 'Triangle'],
                ['l', 'L Trigger'],
                ['r', 'R Trigger'],
                ['start', 'Start'],
                ['select', 'Select'],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="space-y-0.5 text-slate-300">
                <span className="text-[10.5px]">{label}</span>
                <input
                  type="text"
                  value={profile.buttonMap[key]}
                  onChange={(e) =>
                    onChangeProfile({
                      buttonMap: { ...profile.buttonMap, [key]: e.target.value },
                    })
                  }
                  className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1 text-[11px] text-white"
                />
              </label>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PsHubSaveManagerPanel({
  settings,
  saveOverview,
  onChangeSettings,
  onRefreshSaves,
  onDeleteSaveState,
  onBackupSaves,
  onRestoreSaves,
}: {
  settings: PpssppSettingsConfig;
  saveOverview: PspSaveOverview;
  onChangeSettings: (patch: Partial<PpssppSettingsConfig>) => void;
  onRefreshSaves: () => void;
  onDeleteSaveState: (fileName: string) => void;
  onBackupSaves: () => void;
  onRestoreSaves: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-sky-400/25 bg-[#081230]/80 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-black text-white flex items-center gap-2">
            <Save className="w-4 h-4 text-sky-400" />
            Save Manager
          </h2>
          <p className="text-xs text-slate-300/80">
            Kelola Save State (Slot 1–5), Save Data (<code>PSP/SAVEDATA</code>), Auto Save, serta Backup &amp; Restore ZIP via Android SAF.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onRefreshSaves}
            className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/35 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-100"
          >
            <RefreshCw className="w-3.5 h-3.5" /> Refresh
          </button>
          <button
            type="button"
            onClick={onBackupSaves}
            className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3 py-2 text-xs font-bold text-white"
          >
            <Download className="w-3.5 h-3.5" /> Backup
          </button>
          <button
            type="button"
            onClick={onRestoreSaves}
            className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/40 bg-emerald-500/15 hover:bg-emerald-500/25 px-3 py-2 text-xs font-bold text-emerald-100"
          >
            <Upload className="w-3.5 h-3.5" /> Restore
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 text-xs">
        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Save State &amp; Auto Save</h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-slate-300">
              <span>Slot Save State Aktif</span>
              <select
                value={settings.saveStateSlot}
                onChange={(e) =>
                  onChangeSettings({
                    saveStateSlot: Number(e.target.value) as 0 | 1 | 2 | 3 | 4,
                  })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                {[0, 1, 2, 3, 4].map((slot) => (
                  <option key={slot} value={slot}>
                    Slot {slot + 1}
                  </option>
                ))}
              </select>
            </label>
            <div className="flex items-end pb-1">
              <div className="flex items-center justify-between w-full text-slate-200">
                <span>Auto Save</span>
                <NeonToggle
                  checked={settings.autoSaveState}
                  onChange={(next) => onChangeSettings({ autoSaveState: next })}
                  label="Auto Save"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-1.5">
            <div className="font-bold text-sky-200">
              Daftar Save State ({saveOverview.saveStates.length})
            </div>
            {saveOverview.saveStates.length === 0 ? (
              <p className="text-slate-400">
                Belum ada file <code>.ppst</code> di perangkat ini. Save State tersedia saat core PPSSPP native berjalan pada APK Android.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-56 overflow-y-auto">
                {saveOverview.saveStates.map((st) => (
                  <div
                    key={st.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#04091e]/80 px-3 py-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-white truncate">{st.name}</div>
                      <div className="text-[10.5px] text-slate-400">
                        {formatFileSizeBytes(st.sizeBytes)}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteSaveState(st.name)}
                      className="p-1.5 rounded-lg border border-rose-500/30 text-rose-300 hover:bg-rose-500/20"
                      aria-label={`Hapus ${st.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Archive className="w-4 h-4 text-sky-400" /> Save Data (<code>PSP/SAVEDATA</code>)
          </h3>
          {saveOverview.saveDataFolders.length === 0 ? (
            <p className="text-slate-400">
              Belum ada folder Save Data PSP yang terdeteksi. Saat bermain di APK terintegrasi, data tersimpan otomatis di penyimpanan privat aplikasi dan dapat dibackup sebagai file ZIP via SAF.
            </p>
          ) : (
            <div className="space-y-1.5 max-h-64 overflow-y-auto">
              {saveOverview.saveDataFolders.map((folder) => (
                <div
                  key={folder.folderName}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-[#04091e]/80 px-3 py-2"
                >
                  <span className="font-mono text-white truncate">{folder.folderName}</span>
                  <span className="text-[10.5px] text-slate-400 shrink-0">
                    {formatFileSizeBytes(folder.sizeBytes)}
                  </span>
                </div>
              ))}
            </div>
          )}
          {saveOverview.storagePath && (
            <div className="text-[10px] text-slate-400 break-all pt-2 border-t border-white/10">
              Direktori: {saveOverview.storagePath}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
