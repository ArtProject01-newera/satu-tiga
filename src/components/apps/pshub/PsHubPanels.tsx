import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  Gamepad2,
  HardDrive,
  Keyboard,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import type { AppId } from '../../../data/types';
import {
  OFFICIAL_PPSSPP_PLAY_STORE,
  OFFICIAL_PPSSPP_SITE,
  PPSSPP_PRESETS,
  formatFileSizeBytes,
  generatePpssppIniSnippet,
  type PpssppAudioBackend,
  type PpssppBackend,
  type PpssppDisplayScale,
  type PpssppPresetId,
  type PpssppSettingsConfig,
  type PpssppStatus,
  type PpssppTextureFilter,
  type PsControllerProfile,
  type PsHubScanSummary,
  type PspGameEntry,
  type PspGameFormat,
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
  onChangeSettings,
  onApplyPreset,
  onOpenOfficialInstall,
  onOpenPpssppApp,
  onNotify,
}: {
  ppssppStatus: PpssppStatus;
  settings: PpssppSettingsConfig;
  onChangeSettings: (patch: Partial<PpssppSettingsConfig>) => void;
  onApplyPreset: (preset: PpssppPresetId) => void;
  onOpenOfficialInstall: (preferPlayStore: boolean) => void;
  onOpenPpssppApp: () => void;
  onNotify?: (title: string, msg: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const iniContent = generatePpssppIniSnippet(settings);

  const handleCopyIni = () => {
    void navigator.clipboard?.writeText(iniContent);
    setCopied(true);
    onNotify?.('PPSSPP Config', 'Snippet ppsspp.ini disalin ke clipboard.');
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
    onNotify?.('PPSSPP Config', 'File ppsspp.ini siap diterapkan di PPSSPP/PSP/SYSTEM/.');
  };

  return (
    <div className="space-y-4">
      {/* Official PPSSPP Status Card */}
      <div className="rounded-2xl border border-sky-400/30 bg-[#081230]/85 backdrop-blur-md p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldCheck
              className={`w-5 h-5 ${ppssppStatus.installed ? 'text-emerald-400' : 'text-amber-300'}`}
            />
            <h2 className="text-base font-black text-white">
              Status Emulator PPSSPP Resmi:{' '}
              <span className={ppssppStatus.installed ? 'text-emerald-300' : 'text-amber-300'}>
                {ppssppStatus.installed ? `${ppssppStatus.edition} Terpasang` : 'Belum Terpasang'}
              </span>
            </h2>
          </div>
          <p className="text-xs text-slate-300/80">
            {ppssppStatus.installed
              ? `Paket: ${ppssppStatus.packageName} · Versi: ${ppssppStatus.versionName ?? '—'} · ABI: ${ppssppStatus.supportedAbis.join(', ') || 'ARM'}`
              : 'NEXORA tidak mengunduh binary emulator dari sumber tidak resmi. Pasang PPSSPP resmi melalui Google Play atau situs resmi ppsspp.org.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {ppssppStatus.installed ? (
            <button
              type="button"
              onClick={onOpenPpssppApp}
              className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 px-3.5 py-2 text-xs font-bold text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Buka PPSSPP
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => onOpenOfficialInstall(true)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-blue-600 to-sky-500 px-3.5 py-2 text-xs font-bold text-white"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Google Play (Resmi)
              </button>
              <button
                type="button"
                onClick={() => onOpenOfficialInstall(false)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/40 bg-sky-500/15 px-3 py-2 text-xs font-semibold text-sky-100"
              >
                ppsspp.org
              </button>
            </>
          )}
        </div>
      </div>

      {/* Presets */}
      <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-2.5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="text-sm font-bold text-white">Preset Konfigurasi PPSSPP</h3>
          <span className="text-[10.5px] text-slate-400">
            Performa aktual bergantung pada GPU/CPU perangkat &amp; kompatibilitas game.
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

      {/* Granular Options */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
            <Sliders className="w-4 h-4 text-sky-400" /> Grafis &amp; Rendering
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <label className="space-y-1 text-slate-300">
              <span>Rendering Resolution</span>
              <select
                value={settings.renderingResolution}
                onChange={(e) =>
                  onChangeSettings({ renderingResolution: Number(e.target.value) as 1 | 2 | 3 | 4 })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value={1}>1x PSP (480×272)</option>
                <option value={2}>2x PSP (960×544)</option>
                <option value={3}>3x PSP (1440×816)</option>
                <option value={4}>4x PSP (1920×1088)</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Rendering Backend</span>
              <select
                value={settings.renderingBackend}
                onChange={(e) =>
                  onChangeSettings({ renderingBackend: e.target.value as PpssppBackend })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value="Vulkan">Vulkan</option>
                <option value="OpenGL">OpenGL</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Frameskipping</span>
              <select
                value={settings.frameskipping}
                onChange={(e) =>
                  onChangeSettings({
                    frameskipping: Number(e.target.value) as 0 | 1 | 2 | 3 | 4 | 5,
                  })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value={0}>Off</option>
                <option value={1}>1</option>
                <option value={2}>2</option>
                <option value={3}>3</option>
                <option value={4}>4</option>
                <option value={5}>5</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Texture Filtering</span>
              <select
                value={settings.textureFiltering}
                onChange={(e) =>
                  onChangeSettings({ textureFiltering: e.target.value as PpssppTextureFilter })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value="Auto">Auto</option>
                <option value="Nearest">Nearest</option>
                <option value="Linear">Linear</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Anisotropic Filtering</span>
              <select
                value={settings.anisotropicFiltering}
                onChange={(e) =>
                  onChangeSettings({
                    anisotropicFiltering: Number(e.target.value) as 0 | 2 | 4 | 8 | 16,
                  })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value={0}>Off</option>
                <option value={2}>2x</option>
                <option value={4}>4x</option>
                <option value={8}>8x</option>
                <option value={16}>16x</option>
              </select>
            </label>
            <label className="space-y-1 text-slate-300">
              <span>Display Scaling</span>
              <select
                value={settings.displayScaling}
                onChange={(e) =>
                  onChangeSettings({ displayScaling: e.target.value as PpssppDisplayScale })
                }
                className="w-full rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1.5 text-white"
              >
                <option value="Fit">Fit</option>
                <option value="16:9">16:9</option>
                <option value="4:3">4:3</option>
                <option value="Stretch">Stretch</option>
              </select>
            </label>
          </div>
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-slate-200">
              <span>Auto Frameskip</span>
              <NeonToggle
                checked={settings.autoFrameskip}
                onChange={(next) => onChangeSettings({ autoFrameskip: next })}
                label="Auto Frameskip"
              />
            </div>
            <div className="flex items-center justify-between text-slate-200">
              <span>VSync</span>
              <NeonToggle
                checked={settings.vsyncEnabled}
                onChange={(next) => onChangeSettings({ vsyncEnabled: next })}
                label="VSync"
              />
            </div>
            <div className="flex items-center justify-between text-slate-200">
              <span>Tampilkan FPS Counter di PPSSPP</span>
              <NeonToggle
                checked={settings.showFpsCounter}
                onChange={(next) => onChangeSettings({ showFpsCounter: next })}
                label="Show FPS Counter"
              />
            </div>
          </div>
        </div>

        <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/75 p-4 space-y-3 text-xs">
          <h3 className="text-sm font-bold text-white">Audio &amp; Save State</h3>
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
            <label className="space-y-1 text-slate-300">
              <span>Save State Slot</span>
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
                <span>Auto Save State</span>
                <NeonToggle
                  checked={settings.autoSaveState}
                  onChange={(next) => onChangeSettings({ autoSaveState: next })}
                  label="Auto Save State"
                />
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sky-200">Export ppsspp.ini</span>
              <div className="flex gap-1.5">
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
                  <Download className="w-3 h-3" /> Download
                </button>
              </div>
            </div>
            <pre className="rounded-lg bg-[#030614] border border-white/10 p-2 text-[10px] text-sky-200/90 max-h-28 overflow-auto font-mono">
              {iniContent}
            </pre>
            <div className="text-[10px] text-slate-400">
              Sumber resmi: {OFFICIAL_PPSSPP_PLAY_STORE} · {OFFICIAL_PPSSPP_SITE}
            </div>
          </div>
        </div>
      </div>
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
