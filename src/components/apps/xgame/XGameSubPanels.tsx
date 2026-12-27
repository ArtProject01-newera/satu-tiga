import { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BatteryCharging,
  Bell,
  Camera,
  CheckCircle2,
  Cpu,
  FolderOpen,
  Gamepad2,
  Gauge,
  Heart,
  Layers,
  LogOut,
  MemoryStick,
  MonitorCog,
  Moon,
  Network,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Settings2,
  ShieldCheck,
  Sliders,
  Square,
  Store,
  Sun,
  Trash2,
  Video,
  Volume2,
  Wifi,
  WifiOff,
  Wrench,
} from 'lucide-react';
import {
  BOOST_PROFILES,
  computeGamingStats,
  formatBytesMb,
  formatDuration,
  formatTempC,
  type BoostHistoryPoint,
  type BoostProfileId,
  type GameBoosterState,
  type GameBoosterTelemetry,
  type GamingWarningItem,
  type PerGameBoosterProfile,
  type StatsTimeRange,
} from '../../../utils/gameBoosterEngine';
import type { AppId } from '../../../data/types';
import type { GamepadProfile } from '../../../utils/gamepadEngine';
import { GamepadMapperApp } from '../GamepadMapperApp';
import { GameCoverArt, NeonToggle, XGameSparkline } from './XGamePrimitives';

export type LibraryFilter = 'all' | 'favorites' | 'recent' | 'android' | 'windows_runtime';

export function XGameLibraryView({
  games,
  searchQuery,
  isScanning,
  onScanInstalled,
  onToggleFavorite,
  onLaunchGame,
  onSelectDetail,
  onAddManualGame,
  onNotify,
}: {
  games: PerGameBoosterProfile[];
  searchQuery: string;
  isScanning: boolean;
  onScanInstalled: () => void;
  onToggleFavorite: (gameId: string) => void;
  onLaunchGame: (game: PerGameBoosterProfile) => void;
  onSelectDetail: (gameId: string) => void;
  onAddManualGame: (input: {
    name: string;
    sourceType: 'android' | 'windows_runtime' | 'custom';
    targetRef: string;
  }) => void;
  onNotify?: (title: string, message: string) => void;
}) {
  const [filter, setFilter] = useState<LibraryFilter>('all');
  const [showAdd, setShowAdd] = useState(false);
  const [newName, setNewName] = useState('');
  const [newSource, setNewSource] = useState<'android' | 'windows_runtime' | 'custom'>('android');
  const [newRef, setNewRef] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games
      .filter((g) => !g.hiddenFromLibrary)
      .filter((g) => {
        if (filter === 'favorites') return Boolean(g.isFavorite);
        if (filter === 'recent') return g.lastPlayedAtMs !== null;
        if (filter === 'android') return g.sourceType === 'android';
        if (filter === 'windows_runtime') return g.sourceType === 'windows_runtime';
        return true;
      })
      .filter((g) =>
        q ? g.name.toLowerCase().includes(q) || g.targetRef.toLowerCase().includes(q) : true
      )
      .sort((a, b) => {
        if (filter === 'recent') return (b.lastPlayedAtMs ?? 0) - (a.lastPlayedAtMs ?? 0);
        if (Boolean(b.isFavorite) !== Boolean(a.isFavorite)) return b.isFavorite ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
  }, [games, filter, searchQuery]);

  const handleSubmitManual = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      onNotify?.('X-GAME Library', 'Nama game wajib diisi.');
      return;
    }
    onAddManualGame({
      name: trimmed,
      sourceType: newSource,
      targetRef: newRef.trim() || trimmed.toLowerCase().replace(/\s+/g, '.'),
    });
    setNewName('');
    setNewRef('');
    setShowAdd(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Game Library</h2>
          <p className="text-xs text-slate-400">
            Deteksi otomatis via Android PackageManager (CATEGORY_GAME) atau tambahkan game secara manual.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onScanInstalled}
            disabled={isScanning}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/40 bg-purple-600/20 hover:bg-purple-600/35 px-3 py-1.5 text-xs font-semibold text-purple-100 disabled:opacity-60"
          >
            <ScanSearch className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
            {isScanning ? 'Memindai...' : 'Scan Game'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className="nexora-xgame-cta inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-white"
          >
            <Plus className="w-3.5 h-3.5" />
            Tambah Game
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(
          [
            ['all', 'Semua'],
            ['favorites', 'Favorit'],
            ['recent', 'Baru Dimainkan'],
            ['android', 'Android'],
            ['windows_runtime', 'Windows Engine'],
          ] as Array<[LibraryFilter, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setFilter(id)}
            className={`rounded-lg px-3 py-1 text-xs font-semibold border transition-colors ${
              filter === id
                ? 'border-purple-400/80 bg-purple-600/30 text-white'
                : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-purple-500/40'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {showAdd && (
        <form
          onSubmit={handleSubmitManual}
          className="nexora-booster-panel rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
        >
          <label className="text-[11px] text-slate-300 space-y-1">
            <span>Nama Game</span>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Contoh: Racing Pro"
              className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
            />
          </label>
          <label className="text-[11px] text-slate-300 space-y-1">
            <span>Sumber</span>
            <select
              value={newSource}
              onChange={(e) =>
                setNewSource(e.target.value as 'android' | 'windows_runtime' | 'custom')
              }
              className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
            >
              <option value="android">Android App (Package)</option>
              <option value="windows_runtime">Windows Engine (.exe)</option>
              <option value="custom">Custom Entry</option>
            </select>
          </label>
          <label className="text-[11px] text-slate-300 space-y-1">
            <span>Package Name / Path</span>
            <input
              type="text"
              value={newRef}
              onChange={(e) => setNewRef(e.target.value)}
              placeholder={newSource === 'android' ? 'com.example.game' : 'C:\\Games\\app.exe'}
              className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
            />
          </label>
          <button
            type="submit"
            className="nexora-xgame-cta rounded-lg px-3 py-1.5 text-xs font-semibold text-white h-8"
          >
            Simpan ke Library
          </button>
        </form>
      )}

      {filtered.length === 0 ? (
        <div className="nexora-booster-panel rounded-2xl p-8 text-center space-y-3">
          <Gamepad2 className="w-10 h-10 mx-auto text-purple-400/75" />
          <div className="text-sm font-semibold text-white">Belum ada game di daftar ini</div>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Di Android APK, klik <strong className="text-slate-200">Scan Game</strong> untuk mendeteksi
            game yang terpasang via PackageManager. Di mode pratinjau web, Anda dapat menambahkan
            entri secara manual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
          {filtered.map((game) => (
            <div
              key={game.gameId}
              className="nexora-booster-panel rounded-xl p-2.5 flex flex-col gap-2 hover:border-purple-400/60 transition-colors"
            >
              <div className="relative">
                <button
                  type="button"
                  onClick={() => onSelectDetail(game.gameId)}
                  className="block w-full text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 rounded-lg"
                >
                  <GameCoverArt
                    name={game.name}
                    iconDataUrl={game.iconDataUrl}
                    coverGradient={game.coverGradient}
                    sourceType={game.sourceType}
                    className="h-24 w-full"
                  />
                </button>
                <button
                  type="button"
                  onClick={() => onToggleFavorite(game.gameId)}
                  aria-label={game.isFavorite ? `Hapus ${game.name} dari favorit` : `Favoritkan ${game.name}`}
                  className="absolute top-1.5 right-1.5 z-20 p-1.5 rounded-full bg-black/55 hover:bg-black/80 text-white transition-colors"
                >
                  <Heart
                    className={`w-3.5 h-3.5 ${
                      game.isFavorite ? 'fill-pink-500 text-pink-400' : 'text-slate-200'
                    }`}
                  />
                </button>
              </div>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => onSelectDetail(game.gameId)}
                  className="text-sm font-bold text-white hover:text-purple-300 truncate block w-full text-left"
                >
                  {game.name}
                </button>
                <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-emerald-400">
                  <CheckCircle2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">
                    {game.autoDetected ? 'Terpasang' : 'Manual'} · {formatDuration(game.totalPlaySeconds)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onLaunchGame(game)}
                  className="nexora-xgame-cta flex-1 inline-flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-bold text-white"
                >
                  <Play className="w-3.5 h-3.5 fill-white" />
                  Play
                </button>
                <button
                  type="button"
                  onClick={() => onSelectDetail(game.gameId)}
                  className="rounded-lg border border-purple-500/30 bg-slate-900/70 hover:bg-purple-900/40 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200"
                >
                  Detail
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function XGameDetailView({
  game,
  gamepadProfiles,
  onBack,
  onLaunchGame,
  onToggleFavorite,
  onUpdateGame,
  onRemoveFromLibrary,
}: {
  game: PerGameBoosterProfile;
  gamepadProfiles: GamepadProfile[];
  onBack: () => void;
  onLaunchGame: (game: PerGameBoosterProfile) => void;
  onToggleFavorite: (gameId: string) => void;
  onUpdateGame: (gameId: string, patch: Partial<PerGameBoosterProfile>) => void;
  onRemoveFromLibrary: (gameId: string) => void;
}) {
  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-purple-300 hover:text-white"
      >
        <ArrowLeft className="w-3.5 h-3.5" />
        Kembali ke Game Library
      </button>

      <div className="nexora-booster-panel rounded-2xl overflow-hidden">
        <div className="relative p-4 sm:p-5 flex flex-col sm:flex-row gap-4 items-start sm:items-center">
          <GameCoverArt
            name={game.name}
            iconDataUrl={game.iconDataUrl}
            coverGradient={game.coverGradient}
            sourceType={game.sourceType}
            className="h-32 w-full sm:w-52 shrink-0"
          />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-xl font-black text-white truncate">{game.name}</h2>
                <p className="text-xs text-slate-400 break-all">{game.targetRef}</p>
              </div>
              <button
                type="button"
                onClick={() => onToggleFavorite(game.gameId)}
                className="p-2 rounded-xl border border-purple-500/30 bg-slate-900/70 hover:bg-purple-900/40"
                aria-label="Toggle favorit"
              >
                <Heart
                  className={`w-4 h-4 ${
                    game.isFavorite ? 'fill-pink-500 text-pink-400' : 'text-slate-300'
                  }`}
                />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 text-[11px] text-slate-300">
              <span className="rounded-md bg-purple-500/15 border border-purple-400/30 px-2 py-0.5">
                Sumber:{' '}
                {game.sourceType === 'android'
                  ? 'Android Package'
                  : game.sourceType === 'windows_runtime'
                    ? 'Windows Engine'
                    : 'Custom'}
              </span>
              {game.versionName && (
                <span className="rounded-md bg-slate-800/80 border border-slate-700 px-2 py-0.5">
                  Versi {game.versionName}
                </span>
              )}
              <span className="rounded-md bg-sky-500/15 border border-sky-400/30 px-2 py-0.5">
                Total Main: {formatDuration(game.totalPlaySeconds)}
              </span>
              <span className="rounded-md bg-slate-800/80 border border-slate-700 px-2 py-0.5">
                Terakhir:{' '}
                {game.lastPlayedAtMs
                  ? new Date(game.lastPlayedAtMs).toLocaleString('id-ID')
                  : 'Belum pernah'}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onLaunchGame(game)}
                className="nexora-xgame-cta inline-flex items-center gap-2 rounded-xl px-5 py-2 text-xs font-bold text-white"
              >
                <Play className="w-4 h-4 fill-white" />
                Play Now
              </button>
              <button
                type="button"
                onClick={() => onRemoveFromLibrary(game.gameId)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3.5 py-2 text-xs font-semibold text-rose-200"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Hapus dari Library
              </button>
            </div>
            <p className="text-[10.5px] text-slate-400">
              Menghapus dari Library hanya menyembunyikan entri di NEXORA X-GAME — aplikasi asli
              tidak di-uninstall.
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Gauge className="w-4 h-4 text-purple-400" />
            Profil Performa Game
          </h3>
          <div className="grid grid-cols-3 gap-2">
            {BOOST_PROFILES.map((p) => {
              const active = game.boostProfile === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => onUpdateGame(game.gameId, { boostProfile: p.id })}
                  className={`rounded-xl p-2.5 text-center border text-xs font-semibold transition-all ${
                    active
                      ? 'nexora-booster-profile-active text-white'
                      : 'border-slate-700/70 bg-slate-900/60 text-slate-300 hover:border-purple-500/40'
                  }`}
                >
                  <div>{p.xgameShort || p.label}</div>
                  <div className="text-[10px] font-normal text-slate-400 mt-0.5">
                    {p.xgameSubtitle || ''}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Sliders className="w-4 h-4 text-sky-400" />
            Pengaturan Game
          </h3>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-200">
            <span>Gaming Focus (DND internal NEXORA)</span>
            <NeonToggle
              checked={game.gamingFocus}
              onChange={(next) => onUpdateGame(game.gameId, { gamingFocus: next })}
              label="Gaming Focus per game"
            />
          </div>
          <label className="block text-xs text-slate-300 space-y-1">
            <span>Profil Gamepad Mapping</span>
            <select
              value={game.gamepadProfileId ?? ''}
              onChange={(e) =>
                onUpdateGame(game.gameId, { gamepadProfileId: e.target.value || null })
              }
              className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
            >
              <option value="">Tidak otomatis diubah</option>
              {gamepadProfiles.map((gp) => (
                <option key={gp.id} value={gp.id}>
                  {gp.name} ({gp.targetPackage || gp.glyphLayout})
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>
    </div>
  );
}

export function XGameMonitorView({
  telemetry,
  history,
}: {
  telemetry: GameBoosterTelemetry;
  history: BoostHistoryPoint[];
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-white">Performance Monitor</h2>
        <p className="text-xs text-slate-400">
          Menampilkan data perangkat nyata dari Android API / browser. Metrik yang tidak disediakan
          sistem ditandai <strong className="text-slate-200">Not Available</strong>.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
        {/* CPU */}
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-purple-300 flex items-center gap-1.5">
              <Cpu className="w-4 h-4" /> CPU
            </span>
            <span className="text-[10px] text-slate-400">{telemetry.cpuArch || 'Browser'}</span>
          </div>
          <div className="text-2xl font-black text-white tabular-nums">
            {telemetry.cpuUsagePercent !== null ? `${telemetry.cpuUsagePercent}%` : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-400 space-y-0.5">
            <div>Cores: {telemetry.cpuCores ?? 'N/A'}</div>
            <div>
              Arsitektur:{' '}
              {telemetry.supportedAbis?.length
                ? telemetry.supportedAbis.join(', ')
                : telemetry.cpuArch || 'N/A'}
            </div>
            <div className="text-[10px] text-slate-500">
              Android 10+ membatasi pembacaan /proc/stat CPU global untuk aplikasi non-root.
            </div>
          </div>
        </div>

        {/* RAM */}
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-fuchsia-300 flex items-center gap-1.5">
              <MemoryStick className="w-4 h-4" /> RAM
            </span>
            <XGameSparkline values={history.map((h) => h.ramPercent)} color="#c084fc" />
          </div>
          <div className="text-2xl font-black text-white tabular-nums">
            {telemetry.ramUsagePercent !== null ? `${telemetry.ramUsagePercent}%` : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-400 space-y-0.5">
            <div>Total: {formatBytesMb(telemetry.ramTotalBytes)}</div>
            <div>Tersedia: {formatBytesMb(telemetry.ramAvailBytes)}</div>
            <div className="text-[10px] text-slate-500">Sumber: {telemetry.ramSourceLabel}</div>
          </div>
        </div>

        {/* Battery */}
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-sky-300 flex items-center gap-1.5">
              <BatteryCharging className="w-4 h-4" /> Battery
            </span>
            <span className="text-[10px] text-slate-400">
              {telemetry.batteryCharging ? 'Charging' : 'Discharging'}
            </span>
          </div>
          <div className="text-2xl font-black text-white tabular-nums">
            {telemetry.batteryPercent !== null ? `${telemetry.batteryPercent}%` : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-400 space-y-0.5">
            <div>Suhu Baterai: {formatTempC(telemetry.batteryTempC)}</div>
            <div>Suhu Perangkat: {formatTempC(telemetry.deviceTempC)}</div>
          </div>
        </div>

        {/* GPU */}
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2 md:col-span-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-indigo-300 flex items-center gap-1.5">
              <MonitorCog className="w-4 h-4" /> GPU &amp; Graphics Backend
            </span>
            <span className="text-[10px] text-slate-400">
              Vulkan:{' '}
              {telemetry.vulkanSupported === true
                ? 'Didukung'
                : telemetry.vulkanSupported === false
                  ? 'Tidak'
                  : 'N/A'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
            <div className="rounded-lg bg-slate-900/75 border border-purple-500/20 p-2.5">
              <div className="text-[10px] text-slate-400">Renderer</div>
              <div className="font-semibold text-white break-words">
                {telemetry.gpuRenderer || 'Not Available'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/75 border border-purple-500/20 p-2.5">
              <div className="text-[10px] text-slate-400">Vendor</div>
              <div className="font-semibold text-white break-words">
                {telemetry.gpuVendor || 'Not Available'}
              </div>
            </div>
            <div className="rounded-lg bg-slate-900/75 border border-purple-500/20 p-2.5">
              <div className="text-[10px] text-slate-400">OpenGL ES / WebGL</div>
              <div className="font-semibold text-white">{telemetry.glesVersion || 'Not Available'}</div>
            </div>
            <div className="rounded-lg bg-slate-900/75 border border-purple-500/20 p-2.5">
              <div className="text-[10px] text-slate-400">Layar &amp; Refresh Rate</div>
              <div className="font-semibold text-white">
                {telemetry.resolutionWidth && telemetry.resolutionHeight
                  ? `${telemetry.resolutionWidth}×${telemetry.resolutionHeight}`
                  : 'N/A'}{' '}
                · {telemetry.currentRefreshRateHz ? `${Math.round(telemetry.currentRefreshRateHz)} Hz` : 'Hz N/A'}
              </div>
            </div>
          </div>
        </div>

        {/* FPS */}
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-emerald-300 flex items-center gap-1.5">
              <Activity className="w-4 h-4" /> FPS Monitor
            </span>
            <XGameSparkline values={history.map((h) => h.uiFps)} color="#34d399" variant="bars" />
          </div>
          <div className="text-xl font-black text-white">
            Game FPS: {telemetry.gameFps !== null ? `${telemetry.gameFps}` : 'Not Available'}
          </div>
          <div className="text-xs font-semibold text-emerald-300 tabular-nums">
            UI NEXORA FPS: {telemetry.uiFps !== null ? `${telemetry.uiFps} FPS` : 'N/A'}
          </div>
          <p className="text-[10.5px] text-slate-400">{telemetry.gameFpsNote}</p>
        </div>
      </div>
    </div>
  );
}

export function XGameAssistantView({
  telemetry,
  hudVisible,
  nativeOverlayRunning,
  brightnessPct,
  volumePct,
  isRecording,
  onToggleHud,
  onToggleNativeOverlay,
  onChangeBrightness,
  onChangeVolume,
  onScreenshot,
  onToggleRecord,
  onOpenDnd,
  onExitGame,
  onOpenKeymapper,
  onNotify,
}: {
  telemetry: GameBoosterTelemetry;
  hudVisible: boolean;
  nativeOverlayRunning: boolean;
  brightnessPct: number;
  volumePct: number;
  isRecording: boolean;
  onToggleHud: () => void;
  onToggleNativeOverlay: () => void;
  onChangeBrightness: (pct: number) => void;
  onChangeVolume: (pct: number) => void;
  onScreenshot: () => void;
  onToggleRecord: () => void;
  onOpenDnd: () => void;
  onExitGame: () => void;
  onOpenKeymapper?: () => void;
  onNotify?: (title: string, message: string) => void;
}) {
  const [subTab, setSubTab] = useState<'overlay' | 'controller'>('overlay');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Gaming Assistant</h2>
          <p className="text-xs text-slate-400">
            Floating panel, shortcut resmi Android, serta Controller &amp; Game Mapping.
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSubTab('overlay')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              subTab === 'overlay'
                ? 'border-purple-400/80 bg-purple-600/30 text-white'
                : 'border-slate-700 bg-slate-900/60 text-slate-300'
            }`}
          >
            Floating Overlay &amp; Tools
          </button>
          <button
            type="button"
            onClick={() => setSubTab('controller')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold border ${
              subTab === 'controller'
                ? 'border-purple-400/80 bg-purple-600/30 text-white'
                : 'border-slate-700 bg-slate-900/60 text-slate-300'
            }`}
          >
            Controller &amp; Mapping
          </button>
        </div>
      </div>

      {subTab === 'overlay' ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers className="w-4 h-4 text-purple-400" />
              Floating Gaming Panel
            </h3>
            <p className="text-xs text-slate-400">
              Overlay mengambang dapat digeser untuk memantau RAM, baterai, suhu, FPS UI, kecerahan,
              volume, dan shortcut cepat saat bermain.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={onToggleHud}
                className="nexora-xgame-cta rounded-lg px-4 py-2 text-xs font-bold text-white"
              >
                {hudVisible ? 'Tutup In-App Overlay' : 'Buka In-App Overlay'}
              </button>
              <button
                type="button"
                onClick={onToggleNativeOverlay}
                className="rounded-lg border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-4 py-2 text-xs font-semibold text-sky-100"
              >
                {nativeOverlayRunning ? 'Stop Overlay Android' : 'Aktifkan Overlay Android'}
              </button>
              {onOpenKeymapper && (
                <button
                  type="button"
                  onClick={onOpenKeymapper}
                  className="rounded-lg border border-purple-400/50 bg-purple-600/25 hover:bg-purple-600/40 px-4 py-2 text-xs font-bold text-purple-100"
                >
                  Buka NEXORA KEYMAPPER
                </button>
              )}
            </div>
            <div className="text-[11px] text-slate-400">
              Status izin DND:{' '}
              <span className="text-slate-200 font-semibold">
                {telemetry.dndAccessGranted === true
                  ? 'Diizinkan'
                  : telemetry.dndAccessGranted === false
                    ? 'Belum diizinkan'
                    : 'Mode Web'}
              </span>
            </div>
          </div>

          <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-bold text-white">Kontrol Cepat &amp; Shortcut</h3>
            <div className="space-y-2.5">
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <Sun className="w-4 h-4 text-amber-300 shrink-0" />
                <span className="w-20">Kecerahan</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  value={brightnessPct}
                  onChange={(e) => onChangeBrightness(Number(e.target.value))}
                  className="flex-1 accent-purple-500"
                />
                <span className="w-9 text-right tabular-nums">{brightnessPct}%</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-slate-200">
                <Volume2 className="w-4 h-4 text-sky-300 shrink-0" />
                <span className="w-20">Volume</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={volumePct}
                  onChange={(e) => onChangeVolume(Number(e.target.value))}
                  className="flex-1 accent-sky-400"
                />
                <span className="w-9 text-right tabular-nums">{volumePct}%</span>
              </label>
            </div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={onScreenshot}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-purple-500/30 bg-slate-900/75 hover:bg-purple-900/40 py-2 text-xs font-semibold"
              >
                <Camera className="w-3.5 h-3.5 text-sky-300" /> Screenshot
              </button>
              <button
                type="button"
                onClick={onToggleRecord}
                className={`flex items-center justify-center gap-1.5 rounded-lg border py-2 text-xs font-semibold ${
                  isRecording
                    ? 'border-rose-400 bg-rose-600/25 text-rose-100'
                    : 'border-purple-500/30 bg-slate-900/75 hover:bg-purple-900/40'
                }`}
              >
                {isRecording ? <Square className="w-3.5 h-3.5" /> : <Video className="w-3.5 h-3.5 text-purple-300" />}
                {isRecording ? 'Stop Rekam' : 'Record Screen'}
              </button>
              <button
                type="button"
                onClick={onOpenDnd}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-purple-500/30 bg-slate-900/75 hover:bg-purple-900/40 py-2 text-xs font-semibold"
              >
                <Moon className="w-3.5 h-3.5 text-indigo-300" /> Do Not Disturb
              </button>
              <button
                type="button"
                onClick={onExitGame}
                className="flex items-center justify-center gap-1.5 rounded-lg border border-purple-400/45 bg-purple-600/25 hover:bg-purple-600/40 py-2 text-xs font-semibold"
              >
                <LogOut className="w-3.5 h-3.5" /> Exit Game
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-purple-500/25 bg-[#060714] overflow-hidden min-h-[420px]">
          <GamepadMapperApp embedded onNotify={onNotify} />
        </div>
      )}
    </div>
  );
}

export function XGameNetworkView({
  telemetry,
  measuredRttMs,
  latencySource,
  measuringLatency,
  onMeasureLatency,
  onOpenWifiSettings,
}: {
  telemetry: GameBoosterTelemetry;
  measuredRttMs: number | null;
  latencySource: string;
  measuringLatency: boolean;
  onMeasureLatency: () => void;
  onOpenWifiSettings: () => void;
}) {
  const effectiveRtt = measuredRttMs ?? telemetry.networkRttMs;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Network Monitor</h2>
          <p className="text-xs text-slate-400">
            Status koneksi aktual &amp; pengukuran latensi HTTPS nyata (tanpa klaim penurunan ping
            palsu).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onMeasureLatency}
            disabled={measuringLatency}
            className="nexora-xgame-cta inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${measuringLatency ? 'animate-spin' : ''}`} />
            {measuringLatency ? 'Mengukur...' : 'Ukur Latensi'}
          </button>
          <button
            type="button"
            onClick={onOpenWifiSettings}
            className="rounded-lg border border-purple-500/35 bg-slate-900/75 hover:bg-purple-900/40 px-3 py-1.5 text-xs font-semibold text-slate-200"
          >
            Pengaturan Wi-Fi
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
            {telemetry.networkOnline ? (
              <Wifi className="w-4 h-4 text-emerald-400" />
            ) : (
              <WifiOff className="w-4 h-4 text-rose-400" />
            )}
            Status Koneksi
          </div>
          <div className={`text-xl font-black ${telemetry.networkOnline ? 'text-emerald-300' : 'text-rose-300'}`}>
            {telemetry.networkOnline ? 'Online' : 'Offline'}
          </div>
          <div className="text-[11px] text-slate-400">Tipe: {telemetry.networkType}</div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400 flex items-center gap-1.5">
            <Network className="w-4 h-4 text-sky-400" /> Latensi (RTT)
          </div>
          <div className="text-xl font-black text-white tabular-nums">
            {effectiveRtt !== null ? `${effectiveRtt} ms` : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-400 truncate">Sumber: {latencySource}</div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Metered / Hemat Data</div>
          <div className="text-xl font-black text-white">
            {telemetry.networkMetered === true
              ? 'Ya'
              : telemetry.networkMetered === false
                ? 'Tidak'
                : 'N/A'}
          </div>
          <div className="text-[11px] text-slate-400">
            Status Wi-Fi: {telemetry.networkType.toLowerCase().includes('wi-fi') ? 'Terhubung' : 'Non-Wi-Fi / N/A'}
          </div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Download Link Bandwidth</div>
          <div className="text-xl font-black text-purple-200 tabular-nums">
            {telemetry.networkDownlinkMbps !== null
              ? `${telemetry.networkDownlinkMbps} Mbps`
              : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-500">Estimasi link Android / NetworkInformation API.</div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Upload Link Bandwidth</div>
          <div className="text-xl font-black text-sky-200 tabular-nums">
            {telemetry.networkUploadMbps !== null
              ? `${telemetry.networkUploadMbps} Mbps`
              : 'Not Available'}
          </div>
          <div className="text-[11px] text-slate-500">Tersedia di Android 10+ via NetworkCapabilities.</div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-1.5">
          <div className="text-xs font-semibold text-slate-400">Transparansi</div>
          <p className="text-[11px] text-slate-300 leading-relaxed">
            NEXORA X-GAME tidak memanipulasi paket atau mengklaim bisa menurunkan ping operator
            secara instan. Gunakan tombol <strong>Ukur Latensi</strong> untuk RTT sebenarnya.
          </p>
        </div>
      </div>
    </div>
  );
}

export function XGameStatsView({
  state,
  range,
  onChangeRange,
}: {
  state: GameBoosterState;
  range: StatsTimeRange;
  onChangeRange: (r: StatsTimeRange) => void;
}) {
  const stats = useMemo(() => computeGamingStats(state, range), [state, range]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Gaming Statistics</h2>
          <p className="text-xs text-slate-400">Riwayat sesi nyata yang dicatat NEXORA X-GAME.</p>
        </div>
        <select
          value={range}
          onChange={(e) => onChangeRange(e.target.value as StatsTimeRange)}
          className="rounded-lg bg-[#07091b] border border-purple-500/35 px-3 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          aria-label="Rentang waktu statistik"
        >
          <option value="7d">7 Hari Terakhir</option>
          <option value="30d">30 Hari Terakhir</option>
          <option value="all">Semua Waktu</option>
        </select>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="nexora-booster-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Total Game</div>
          <div className="text-2xl font-black text-white tabular-nums mt-1">{stats.totalGames}</div>
          <div className="text-[10.5px] text-purple-300">{stats.favoriteGames} favorit</div>
        </div>
        <div className="nexora-booster-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Total Waktu Main</div>
          <div className="text-2xl font-black text-sky-300 tabular-nums mt-1">
            {formatDuration(stats.totalPlaySeconds)}
          </div>
          <div className="text-[10.5px] text-slate-400">Periode terpilih</div>
        </div>
        <div className="nexora-booster-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Jumlah Sesi</div>
          <div className="text-2xl font-black text-white tabular-nums mt-1">{stats.totalSessions}</div>
          <div className="text-[10.5px] text-slate-400">
            Rata-rata {formatDuration(stats.averageSessionSeconds)}
          </div>
        </div>
        <div className="nexora-booster-panel rounded-xl p-3.5">
          <div className="text-[11px] text-slate-400">Paling Sering</div>
          <div className="text-sm font-bold text-purple-200 truncate mt-2">
            {stats.mostPlayedName || 'Belum ada'}
          </div>
          <div className="text-[10.5px] text-slate-400">
            {stats.mostPlayedSeconds > 0 ? formatDuration(stats.mostPlayedSeconds) : '—'}
          </div>
        </div>
      </div>

      <div className="nexora-booster-panel rounded-xl p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-white">Riwayat Sesi Terbaru</h3>
        {stats.filteredSessions.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">
            Belum ada sesi bermain yang tercatat pada rentang waktu ini.
          </p>
        ) : (
          <div className="divide-y divide-purple-500/15">
            {stats.filteredSessions.map((s, idx) => (
              <div key={`${s.gameId}-${s.endedAtMs}-${idx}`} className="py-2 flex items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">{s.name}</div>
                  <div className="text-[10.5px] text-slate-400">
                    {new Date(s.startedAtMs).toLocaleString('id-ID')} · Profil: {s.appliedProfile}
                  </div>
                </div>
                <div className="font-bold text-sky-300 tabular-nums shrink-0">
                  {formatDuration(s.durationSec)}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function XGameSettingsView({
  state,
  warnings,
  onPatchState,
  onResetPrefs,
  onLaunchDesktopApp,
  onOpenSettings,
}: {
  state: GameBoosterState;
  warnings: GamingWarningItem[];
  onPatchState: (patch: Partial<GameBoosterState>) => void;
  onResetPrefs: () => void;
  onLaunchDesktopApp?: (appId: AppId) => void;
  onOpenSettings?: () => void;
}) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-white">X-GAME Settings &amp; Integrations</h2>
        <p className="text-xs text-slate-400">
          Konfigurasi Smart Gaming Mode, peringatan baterai/suhu, dan integrasi desktop NEXORA.
        </p>
      </div>

      {warnings.length > 0 && (
        <div className="space-y-1.5">
          {warnings.map((w) => (
            <div
              key={w.id}
              className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 flex items-start gap-2 text-xs"
            >
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <div className="font-bold text-amber-200">{w.title}</div>
                <div className="text-amber-100/80">{w.detail}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-purple-400" />
            Smart Gaming Mode
          </h3>
          {[
            {
              key: 'autoApplyPerGame' as const,
              label: 'Otomatis terapkan profil saat game dimulai',
              checked: state.autoApplyPerGame,
            },
            {
              key: 'autoRestoreOnExit' as const,
              label: 'Kembalikan pengaturan NEXORA saat game ditutup',
              checked: state.autoRestoreOnExit,
            },
            {
              key: 'clearRamOnBoost' as const,
              label: 'Bersihkan cache internal NEXORA saat aktivasi mode',
              checked: state.clearRamOnBoost,
            },
            {
              key: 'gamingFocusEnabled' as const,
              label: 'Gaming Focus (mode DND internal NEXORA)',
              checked: state.gamingFocusEnabled,
            },
          ].map((item) => (
            <div key={item.key} className="flex items-center justify-between gap-2 text-xs text-slate-200">
              <span>{item.label}</span>
              <NeonToggle
                checked={item.checked}
                onChange={(next) => onPatchState({ [item.key]: next })}
                label={item.label}
              />
            </div>
          ))}
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Bell className="w-4 h-4 text-sky-400" />
            Notifikasi &amp; Peringatan
          </h3>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-200">
            <span>Notifikasi sesi gaming internal NEXORA</span>
            <NeonToggle
              checked={state.notificationsEnabled !== false}
              onChange={(next) => onPatchState({ notificationsEnabled: next })}
              label="Notifikasi sesi gaming"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-200">
            <span>Peringatan baterai rendah ({state.lowBatteryThresholdPct ?? 20}%)</span>
            <NeonToggle
              checked={state.batteryWarningEnabled !== false}
              onChange={(next) => onPatchState({ batteryWarningEnabled: next })}
              label="Peringatan baterai rendah"
            />
          </div>
          <div className="flex items-center justify-between gap-2 text-xs text-slate-200">
            <span>Peringatan suhu baterai tinggi ({state.thermalThresholdC ?? 42}°C)</span>
            <NeonToggle
              checked={state.thermalWarningEnabled !== false}
              onChange={(next) => onPatchState({ thermalWarningEnabled: next })}
              label="Peringatan suhu baterai"
            />
          </div>
          <p className="text-[10.5px] text-slate-400">
            NEXORA tidak pernah memblokir atau menyembunyikan notifikasi sistem Android secara
            diam-diam.
          </p>
        </div>
      </div>

      {/* Desktop Integrations */}
      <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
        <h3 className="text-sm font-bold text-white">Integrasi Desktop NEXORA</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2">
          {[
            { id: 'pshub' as AppId, label: 'PS Hub', icon: Gamepad2 },
            { id: 'keymapper' as AppId, label: 'KEYMAPPER', icon: Gamepad2 },
            { id: 'appstore' as AppId, label: 'Game Hub / Store', icon: Store },
            { id: 'files' as AppId, label: 'File Manager', icon: FolderOpen },
            { id: 'runtime' as AppId, label: 'Runtime / Win', icon: Wrench },
            { id: 'gpu' as AppId, label: 'GPU Inspector', icon: MonitorCog },
            { id: 'taskmanager' as AppId, label: 'Task Manager', icon: Activity },
            { id: 'settings' as AppId, label: 'Settings', icon: Settings2 },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  if (item.id === 'settings' && onOpenSettings) onOpenSettings();
                  else onLaunchDesktopApp?.(item.id);
                }}
                className="flex flex-col items-center justify-center gap-1.5 rounded-xl border border-purple-500/25 bg-slate-900/75 hover:bg-purple-900/40 hover:border-purple-400/50 py-3 px-2 text-[11px] font-semibold text-slate-200 transition-colors"
              >
                <Icon className="w-4 h-4 text-sky-300" />
                <span className="truncate w-full text-center">{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex justify-end">
        <button
          type="button"
          onClick={onResetPrefs}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/75 hover:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-200"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Reset Preferensi X-GAME
        </button>
      </div>
    </div>
  );
}
