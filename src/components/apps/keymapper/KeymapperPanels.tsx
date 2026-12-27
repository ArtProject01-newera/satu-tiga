import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Copy,
  Download,
  Gamepad2,
  Keyboard,
  Layers,
  Mouse,
  Plus,
  RefreshCw,
  RotateCcw,
  ScanSearch,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { AppId } from '../../../data/types';
import {
  exportProfileJson,
  importProfileJson,
  type DetectedInputDevice,
  type KeymapperCompatibilityInfo,
  type KeymapPresetId,
  type KeymapProfile,
} from '../../../utils/keymapperEngine';
import { NeonToggle } from '../xgame/XGamePrimitives';

type ProfileCategory = 'all' | KeymapPresetId | 'template';

const PROFILE_CATEGORIES: Array<{ id: ProfileCategory; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'fps', label: 'FPS' },
  { id: 'moba', label: 'MOBA' },
  { id: 'rpg', label: 'RPG' },
  { id: 'racing', label: 'Racing' },
  { id: 'custom', label: 'Custom' },
  { id: 'template', label: 'Template' },
];

export function KeymapperProfilesPanel({
  profiles,
  activeProfileId,
  onSelectProfile,
  onCreateProfile,
  onRenameProfile,
  onDuplicateProfile,
  onDeleteProfile,
  onImportProfile,
  onScanInstalledGames,
  onNotify,
}: {
  profiles: KeymapProfile[];
  activeProfileId: string;
  onSelectProfile: (id: string) => void;
  onCreateProfile: (gameName: string, pkg: string, preset: KeymapPresetId) => void;
  onRenameProfile: (id: string, name: string) => void;
  onDuplicateProfile: (id: string) => void;
  onDeleteProfile: (id: string) => void;
  onImportProfile: (profile: KeymapProfile) => void;
  onScanInstalledGames: () => void;
  onNotify?: (title: string, msg: string) => void;
}) {
  const [newGameName, setNewGameName] = useState('');
  const [newPkg, setNewPkg] = useState('');
  const [newPreset, setNewPreset] = useState<KeymapPresetId>('fps');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [category, setCategory] = useState<ProfileCategory>('all');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const filteredProfiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return profiles.filter((p) => {
      if (category === 'template' && !p.isTemplate) return false;
      if (category !== 'all' && category !== 'template' && p.presetMode !== category) return false;
      if (!q) return true;
      return (
        p.gameName.toLowerCase().includes(q) ||
        p.profileName.toLowerCase().includes(q) ||
        p.gamePackageName.toLowerCase().includes(q)
      );
    });
  }, [profiles, searchQuery, category]);

  const categoryCounts = useMemo(() => {
    const map: Record<ProfileCategory, number> = {
      all: profiles.length,
      fps: 0,
      moba: 0,
      rpg: 0,
      racing: 0,
      custom: 0,
      template: 0,
    };
    for (const p of profiles) {
      map[p.presetMode] = (map[p.presetMode] ?? 0) + 1;
      if (p.isTemplate) map.template += 1;
    }
    return map;
  }, [profiles]);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newGameName.trim();
    if (!trimmed) {
      onNotify?.('NEXORA KEYMAPPER', 'Masukkan nama game terlebih dahulu.');
      return;
    }
    onCreateProfile(
      trimmed,
      newPkg.trim() || `custom.${trimmed.toLowerCase().replace(/[^a-z0-9]/g, '')}`,
      newPreset
    );
    setNewGameName('');
    setNewPkg('');
    setCategory('all');
    setSearchQuery('');
  };

  const handleExport = (profile: KeymapProfile) => {
    const content = exportProfileJson(profile);
    const blob = new Blob([content], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nexora-keymap-${profile.gameName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.('NEXORA KEYMAPPER', `Profil "${profile.gameName}" berhasil diekspor.`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const res = importProfileJson(String(reader.result || ''));
      if (res.ok) {
        onImportProfile(res.profile);
        onNotify?.('NEXORA KEYMAPPER', `Profil "${res.profile.gameName}" berhasil diimpor.`);
      } else {
        onNotify?.('Import Gagal', res.error);
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="space-y-4 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Game Profiles</h2>
          <p className="text-xs text-slate-400">
            Profil bawaan bersifat template awal yang dapat diedit. Cari atau filter profil sesuai
            kategori game Anda.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="application/json,.json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={onScanInstalledGames}
            className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/40 bg-purple-600/20 hover:bg-purple-600/35 px-3 py-1.5 text-xs font-semibold text-purple-100"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            Deteksi Game
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold text-sky-100"
          >
            <Upload className="w-3.5 h-3.5" />
            Import JSON
          </button>
        </div>
      </div>

      {/* Create New Profile Form */}
      <form
        onSubmit={handleCreate}
        className="nexora-booster-panel rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 items-end"
      >
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Nama Game</span>
          <input
            type="text"
            value={newGameName}
            onChange={(e) => setNewGameName(e.target.value)}
            placeholder="Contoh: Call of Duty Mobile"
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
        </label>
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Package Name</span>
          <input
            type="text"
            value={newPkg}
            onChange={(e) => setNewPkg(e.target.value)}
            placeholder="com.example.game"
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
        </label>
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Preset Awal</span>
          <select
            value={newPreset}
            onChange={(e) => setNewPreset(e.target.value as KeymapPresetId)}
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-2 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          >
            <option value="fps">FPS Mode</option>
            <option value="moba">MOBA Mode</option>
            <option value="rpg">RPG Mode</option>
            <option value="racing">Racing Mode</option>
            <option value="custom">Custom Mode</option>
          </select>
        </label>
        <button
          type="submit"
          className="nexora-xgame-cta inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold text-white min-h-[34px]"
        >
          <Plus className="w-3.5 h-3.5" />
          Buat Profil
        </button>
      </form>

      {/* Search & Category Filters */}
      <div className="nexora-booster-panel rounded-xl p-3 space-y-2.5">
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari profil game, preset, atau package name..."
            aria-label="Cari profil game"
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/30 pl-9 pr-8 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-sky-400/70"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="Bersihkan pencarian"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {PROFILE_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-purple-400 bg-gradient-to-r from-purple-600/80 to-indigo-600/75 text-white shadow-[0_0_12px_rgba(139,92,246,0.35)]'
                    : 'border-purple-500/20 bg-slate-950/60 text-slate-300 hover:border-purple-400/45 hover:text-white'
                }`}
              >
                <span>{cat.label}</span>
                <span className="text-[10px] opacity-75 tabular-nums">{categoryCounts[cat.id]}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Profiles Grid or Empty State */}
      {filteredProfiles.length === 0 ? (
        <div className="nexora-booster-panel rounded-2xl p-8 text-center space-y-2.5">
          <div className="mx-auto w-11 h-11 rounded-2xl bg-purple-950/60 border border-purple-500/30 flex items-center justify-center">
            <Gamepad2 className="w-5 h-5 text-sky-400" />
          </div>
          <div className="text-sm font-bold text-white">
            {profiles.length === 0 ? 'Belum ada profil game' : 'Tidak ada profil yang cocok'}
          </div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {profiles.length === 0
              ? 'Buat profil game baru melalui form di atas atau impor file JSON keymapping Anda.'
              : 'Coba ubah kata kunci pencarian atau pilih kategori "Semua" untuk melihat seluruh profil.'}
          </p>
          {(searchQuery || category !== 'all') && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setCategory('all');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-3 py-1.5 text-xs font-semibold text-sky-100"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Reset Filter
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {filteredProfiles.map((p) => {
            const isActive = p.id === activeProfileId;
            return (
              <div
                key={p.id}
                className={`rounded-xl p-3.5 border transition-colors space-y-2.5 min-w-0 ${
                  isActive
                    ? 'border-purple-400/80 bg-purple-950/35 shadow-[0_0_18px_rgba(139,92,246,0.22)]'
                    : 'nexora-booster-panel'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    {editingId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="min-w-0 flex-1 rounded bg-[#05060f] border border-sky-400/60 px-2 py-1 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (renameText.trim()) onRenameProfile(p.id, renameText.trim());
                            setEditingId(null);
                          }}
                          className="text-[11px] font-semibold text-sky-300 shrink-0"
                        >
                          Simpan
                        </button>
                      </div>
                    ) : (
                      <div className="text-sm font-bold text-white truncate">{p.gameName}</div>
                    )}
                    <div className="text-[10.5px] text-slate-400 truncate">
                      {p.gamePackageName} · {p.profileName} · {p.nodes.length} tombol
                    </div>
                  </div>
                  <span className="text-[10px] font-semibold text-purple-200 shrink-0 uppercase">
                    {p.isTemplate ? 'Template' : p.presetMode}
                  </span>
                </div>

                {p.inputCompatibilityNote && (
                  <p className="text-[10.5px] text-slate-400 leading-relaxed">
                    {p.inputCompatibilityNote}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onSelectProfile(p.id)}
                    className={`rounded-lg px-2.5 py-1.5 text-[11px] font-bold ${
                      isActive
                        ? 'bg-emerald-500/20 border border-emerald-400/50 text-emerald-200'
                        : 'nexora-xgame-cta text-white'
                    }`}
                  >
                    {isActive ? 'Aktif' : 'Gunakan'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(p.id);
                      setRenameText(p.profileName);
                    }}
                    className="rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2 py-1.5 text-[11px] text-slate-200"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() => onDuplicateProfile(p.id)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2 py-1.5 text-[11px] text-slate-200"
                  >
                    <Copy className="w-3 h-3" /> Duplikat
                  </button>
                  <button
                    type="button"
                    onClick={() => handleExport(p)}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1.5 text-[11px] text-sky-200"
                  >
                    <Download className="w-3 h-3" /> Export
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteProfile(p.id)}
                    disabled={profiles.length <= 1}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-2 py-1.5 text-[11px] text-rose-200 disabled:opacity-40"
                  >
                    <Trash2 className="w-3 h-3" /> Hapus
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function KeymapperOverlaySettingsPanel({
  profile,
  overlayRunning,
  accessibilityEnabled,
  keymappingArmed,
  compatibility,
  floatingPos,
  onChangeFloatingPos,
  onResetFloatingPos,
  onPatchSettings,
  onToggleFloatingOverlay,
  onToggleNativeOverlay,
  onOpenOverlaySettings,
  onOpenAccessibilitySettings,
  onToggleArmed,
  onEmergencyStop,
}: {
  profile: KeymapProfile;
  overlayRunning: boolean;
  accessibilityEnabled: boolean;
  keymappingArmed: boolean;
  compatibility: KeymapperCompatibilityInfo;
  floatingPos: { x: number; y: number };
  onChangeFloatingPos: (pos: { x: number; y: number }) => void;
  onResetFloatingPos: () => void;
  onPatchSettings: (patch: Partial<KeymapProfile['settings']>) => void;
  onToggleFloatingOverlay: () => void;
  onToggleNativeOverlay: () => void;
  onOpenOverlaySettings: () => void;
  onOpenAccessibilitySettings: () => void;
  onToggleArmed: () => void;
  onEmergencyStop: () => void;
}) {
  const s = profile.settings;
  return (
    <div className="space-y-4 pb-4">
      <div>
        <h2 className="text-lg font-bold text-white">Overlay Settings &amp; Permissions</h2>
        <p className="text-xs text-slate-400">
          Atur bubble overlay Octopus, opasitas, ukuran tombol, kunci posisi, orientasi layar, dan
          izin Android (<code>SYSTEM_ALERT_WINDOW</code> &amp; <code>AccessibilityService</code>).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-3 min-w-0">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-purple-400" /> Status Izin &amp; Visibilitas
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-purple-500/20 p-2.5">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white">
                  Izin Overlay (SYSTEM_ALERT_WINDOW)
                </div>
                <div className="text-[10.5px] text-slate-400 leading-relaxed">
                  {compatibility.isNativeAndroid
                    ? compatibility.overlayPermissionGranted
                      ? 'Diizinkan — floating bubble & tombol mapping dapat tampil di atas game.'
                      : 'Belum diizinkan — diperlukan agar bubble & tombol tampil di atas aplikasi game.'
                    : 'Mode preview web: izin SYSTEM_ALERT_WINDOW hanya dapat diberikan pada APK Android.'}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenOverlaySettings}
                className="rounded-lg border border-purple-400/45 bg-purple-600/20 hover:bg-purple-600/35 px-2.5 py-1.5 text-[11px] font-semibold text-purple-100 shrink-0"
              >
                Izin Overlay
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-purple-500/20 p-2.5">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white">AccessibilityService (dispatchGesture)</div>
                <div className="text-[10.5px] text-slate-400">
                  {accessibilityEnabled
                    ? 'Terhubung & diizinkan pengguna (opt-in)'
                    : 'Belum aktif (opsional untuk game touchscreen, API 24+)'}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccessibilitySettings}
                className="rounded-lg border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-sky-100 shrink-0"
              >
                Buka Izin
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900/70 border border-purple-500/20 p-2.5">
              <div className="min-w-0 flex-1">
                <div className="font-semibold text-white">Floating Overlay (WindowManager)</div>
                <div className="text-[10.5px] text-slate-400">
                  {overlayRunning ? 'Overlay Android aktif' : 'Overlay Android belum berjalan'}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleNativeOverlay}
                className="rounded-lg border border-purple-400/45 bg-purple-600/20 hover:bg-purple-600/35 px-2.5 py-1.5 text-[11px] font-semibold text-purple-100 shrink-0"
              >
                {overlayRunning ? 'Matikan' : 'Aktifkan'}
              </button>
            </div>
          </div>

          {/* Quick visibility & behavior toggles */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-purple-500/20 text-xs text-slate-200">
            {(
              [
                ['showOverlay', 'Tampilkan Tombol Overlay'],
                ['lockButtons', 'Kunci Posisi Tombol'],
                ['autoStart', 'Auto Load Saat Game'],
                ['disableDuringChat', 'Sembunyikan Saat Chat'],
                ['vibrationFeedback', 'Umpan Balik Getar'],
              ] as const
            ).map(([key, label]) => (
              <div
                key={key}
                className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 border border-purple-500/15 px-2.5 py-2"
              >
                <span className="truncate">{label}</span>
                <NeonToggle
                  checked={s[key]}
                  onChange={(next) => onPatchSettings({ [key]: next })}
                  label={label}
                />
              </div>
            ))}
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-950/60 border border-purple-500/15 px-2.5 py-2">
              <span className="truncate">Orientasi Layar</span>
              <select
                value={s.orientation}
                onChange={(e) =>
                  onPatchSettings({
                    orientation: e.target.value === 'portrait' ? 'portrait' : 'landscape',
                  })
                }
                className="rounded bg-[#05060f] border border-purple-500/40 px-1.5 py-0.5 text-[11px] text-white"
              >
                <option value="landscape">Landscape</option>
                <option value="portrait">Portrait</option>
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onToggleFloatingOverlay}
              className="nexora-xgame-cta rounded-lg px-3.5 py-2 text-xs font-bold text-white"
            >
              Preview In-App Overlay
            </button>
            <button
              type="button"
              onClick={onToggleArmed}
              className={`rounded-lg border px-3.5 py-2 text-xs font-bold ${
                keymappingArmed
                  ? 'border-emerald-400 bg-emerald-500/20 text-emerald-200'
                  : 'border-slate-600 bg-slate-800/80 text-slate-200'
              }`}
            >
              {keymappingArmed ? 'Touch Dispatch: ON' : 'Touch Dispatch: OFF'}
            </button>
            <button
              type="button"
              onClick={onEmergencyStop}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400/60 bg-rose-600/25 hover:bg-rose-600/40 px-3 py-2 text-xs font-bold text-rose-100"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Emergency Stop
            </button>
          </div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-3.5 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Sliders className="w-4 h-4 text-sky-400" /> Tampilan, Posisi &amp; Sensitivitas
            </h3>
            <button
              type="button"
              onClick={onResetFloatingPos}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/80 hover:bg-slate-800 px-2 py-1 text-[10.5px] font-semibold text-slate-200"
            >
              <RotateCcw className="w-3 h-3" /> Reset Posisi
            </button>
          </div>

          {[
            {
              label: 'Ukuran Tombol Global',
              value: Math.round(s.buttonSizeScale * 100),
              min: 60,
              max: 160,
              unit: '%',
              onChange: (v: number) => onPatchSettings({ buttonSizeScale: v / 100 }),
            },
            {
              label: 'Opasitas Tombol',
              value: Math.round(s.buttonOpacity * 100),
              min: 20,
              max: 100,
              unit: '%',
              onChange: (v: number) => onPatchSettings({ buttonOpacity: v / 100 }),
            },
            {
              label: 'Transparansi Overlay Panel',
              value: Math.round(s.overlayTransparency * 100),
              min: 30,
              max: 100,
              unit: '%',
              onChange: (v: number) => onPatchSettings({ overlayTransparency: v / 100 }),
            },
            {
              label: 'Sensitivitas Mouse',
              value: Math.round(s.mouseSensitivity * 100),
              min: 20,
              max: 250,
              unit: '%',
              onChange: (v: number) => onPatchSettings({ mouseSensitivity: v / 100 }),
            },
            {
              label: 'Sensitivitas Gerakan (WASD)',
              value: Math.round(s.movementSensitivity * 100),
              min: 30,
              max: 200,
              unit: '%',
              onChange: (v: number) => onPatchSettings({ movementSensitivity: v / 100 }),
            },
            {
              label: 'Posisi Panel Overlay (X)',
              value: Math.round(floatingPos.x),
              min: 8,
              max: 600,
              unit: 'px',
              onChange: (v: number) => onChangeFloatingPos({ ...floatingPos, x: v }),
            },
            {
              label: 'Posisi Panel Overlay (Y)',
              value: Math.round(floatingPos.y),
              min: 48,
              max: 420,
              unit: 'px',
              onChange: (v: number) => onChangeFloatingPos({ ...floatingPos, y: v }),
            },
          ].map((ctrl) => (
            <label key={ctrl.label} className="block space-y-1.5 text-xs text-slate-300 py-0.5">
              <div className="flex justify-between gap-2">
                <span className="truncate">{ctrl.label}</span>
                <span className="font-bold text-white tabular-nums shrink-0">
                  {ctrl.value}
                  {ctrl.unit}
                </span>
              </div>
              <input
                type="range"
                min={ctrl.min}
                max={ctrl.max}
                value={ctrl.value}
                onChange={(e) => ctrl.onChange(Number(e.target.value))}
                className="nexora-range"
              />
            </label>
          ))}
        </div>
      </div>

      {/* Android OS Compatibility Matrix (Honest & transparent) */}
      <div className="nexora-booster-panel rounded-xl p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-sky-400" /> Kompatibilitas Versi Android
          </h3>
          <span className="text-[10.5px] font-semibold text-purple-200 tabular-nums">
            {compatibility.androidVersion}
            {compatibility.sdkInt > 0 ? ` (API ${compatibility.sdkInt})` : ''}
          </span>
        </div>
        <p className="text-[11px] text-slate-300 leading-relaxed">
          {compatibility.architectureNote}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-[11px]">
          {[
            {
              ver: 'Android 5.0–6.x (API 21–23)',
              desc: 'Overlay WindowManager visual (TYPE_PHONE); gesture sintetis belum tersedia di OS.',
              ok: false,
            },
            {
              ver: 'Android 7.x (API 24–25)',
              desc: 'Tap, Rapid Tap, dan Swipe via dispatchGesture; Hold berkelanjutan terbatas.',
              ok: true,
            },
            {
              ver: 'Android 8.0–9.0 (API 26–28)',
              desc: 'TYPE_APPLICATION_OVERLAY + Hold berkelanjutan (willContinue=true) tanpa root.',
              ok: true,
            },
            {
              ver: 'Android 10+ (API 29+)',
              desc: 'Target penuh NEXORA: overlay pass-through, auto-load profil, & USB/BT HID.',
              ok: true,
            },
          ].map((row) => (
            <div
              key={row.ver}
              className="rounded-lg border border-purple-500/20 bg-slate-950/65 p-2.5 space-y-1"
            >
              <div className="font-bold text-white">{row.ver}</div>
              <div className="text-[10.5px] text-slate-400 leading-relaxed">{row.desc}</div>
              <div className={row.ok ? 'text-[10px] text-emerald-300 font-semibold' : 'text-[10px] text-amber-300 font-semibold'}>
                {row.ok ? 'Didukung (izin opt-in)' : 'Overlay saja'}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  badge,
  children,
}: {
  title: string;
  subtitle: string;
  defaultOpen?: boolean;
  badge?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="nexora-booster-panel rounded-xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-purple-950/30 transition-colors"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-white truncate">{title}</h3>
            {badge && (
              <span className="rounded bg-purple-600/25 border border-purple-400/35 px-1.5 py-0.5 text-[10px] font-bold text-purple-200 tabular-nums shrink-0">
                {badge}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 truncate">{subtitle}</p>
        </div>
        <ChevronDown
          className={`w-4 h-4 text-sky-300 shrink-0 transition-transform duration-200 ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      <div
        className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
          open ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
        }`}
      >
        <div className="overflow-hidden">
          <div className="px-4 pb-4 pt-1 border-t border-purple-500/20">{children}</div>
        </div>
      </div>
    </section>
  );
}

export function KeymapperAdvancedPanel({
  devices,
  compatibility,
  pressedKeys,
  lastMouseLog,
  pointerLockEnabled,
  onRefreshDevices,
  onTogglePointerLock,
  onResetDefaults,
}: {
  devices: DetectedInputDevice[];
  compatibility: KeymapperCompatibilityInfo;
  pressedKeys: Set<string>;
  lastMouseLog: string;
  pointerLockEnabled: boolean;
  onRefreshDevices: () => void;
  onTogglePointerLock: (next: boolean) => void;
  onResetDefaults: () => void;
}) {
  return (
    <div className="space-y-3 pb-4">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-white">Advanced Settings &amp; Diagnostics</h2>
          <p className="text-xs text-slate-400">
            Buka atau tutup setiap bagian di bawah sesuai kebutuhan. Seluruh halaman mendukung smooth
            scrolling vertikal.
          </p>
        </div>
        <button
          type="button"
          onClick={onRefreshDevices}
          className="inline-flex items-center gap-1.5 rounded-lg border border-purple-400/40 bg-purple-600/20 hover:bg-purple-600/35 px-3 py-1.5 text-xs font-semibold text-purple-100"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Pindai Ulang
        </button>
      </div>

      <CollapsibleSection
        title="Perangkat Input Nyata (USB OTG & Bluetooth HID)"
        subtitle="Dilaporkan langsung oleh Android InputManager tanpa perangkat palsu"
        badge={`${devices.length} connected`}
        defaultOpen
      >
        {devices.length === 0 ? (
          <p className="text-xs text-slate-400 pt-2">
            Belum ada keyboard/mouse fisik eksternal yang dilaporkan oleh Android InputManager.
            Pada browser desktop, Anda tetap dapat menguji tombol keyboard &amp; klik mouse langsung
            di bagian tester di bawah.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2">
            {devices.map((d) => (
              <div
                key={`${d.id}-${d.descriptor}`}
                className="rounded-lg border border-purple-500/25 bg-slate-900/75 p-2.5 text-xs space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-white flex items-center gap-1.5 truncate">
                    {d.deviceType === 'mouse' ? (
                      <Mouse className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                    ) : (
                      <Keyboard className="w-3.5 h-3.5 text-purple-400 shrink-0" />
                    )}
                    <span className="truncate">{d.name}</span>
                  </span>
                  <span className="text-[10px] text-emerald-300 shrink-0">Connected</span>
                </div>
                <div className="text-[10.5px] text-slate-400">
                  Tipe: {d.deviceType} · {d.transport} · Input:{' '}
                  {d.supportedInputs.join(', ') || 'standard'}
                </div>
              </div>
            ))}
          </div>
        )}
      </CollapsibleSection>

      <CollapsibleSection
        title="Live Keyboard, Mouse & Scroll Tester"
        subtitle="Uji multi-key press, klik mouse, dan respons scroll wheel secara real-time"
        defaultOpen
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
          <div className="space-y-1.5">
            <div className="text-xs font-bold text-white">Multi-Key Keyboard Tester</div>
            <div className="min-h-14 rounded-lg bg-[#05060f] border border-purple-500/25 p-2.5 flex flex-wrap gap-1.5 items-center">
              {pressedKeys.size === 0 ? (
                <span className="text-xs text-slate-500">
                  Tekan satu atau beberapa tombol keyboard bersamaan (mis. W + D + Space)...
                </span>
              ) : (
                Array.from(pressedKeys).map((k) => (
                  <span
                    key={k}
                    className="rounded-md bg-purple-600/35 border border-purple-400/60 px-2 py-0.5 text-xs font-bold text-white"
                  >
                    {k}
                  </span>
                ))
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-white">Mouse &amp; Scroll Wheel Log</div>
            <div className="rounded-lg bg-[#05060f] border border-purple-500/25 p-2.5 text-xs text-sky-200 font-mono tabular-nums min-h-14 flex items-center break-all">
              {lastMouseLog || 'Klik kiri/kanan/tengah atau gulir scroll wheel di area Keymapper.'}
            </div>
          </div>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Pointer Lock & Kalibrasi Input"
        subtitle="Kontrol kamera mouse & perilaku kursor untuk perangkat desktop/OTG"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white">Pointer Lock (Hanya Jika Didukung)</div>
            <div className="text-[11px] text-slate-400">
              Mengunci kursor untuk kontrol kamera di browser desktop / perangkat Android yang
              mendukung Pointer Capture.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onTogglePointerLock(!pointerLockEnabled)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold shrink-0 ${
              pointerLockEnabled
                ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {pointerLockEnabled ? 'Aktif' : 'Nonaktif'}
          </button>
        </div>
      </CollapsibleSection>

      <CollapsibleSection
        title="Perilaku Scrolling & Gesture Canvas"
        subtitle="Informasi pemisahan gesture scroll halaman dengan drag tombol mapping"
      >
        <ul className="space-y-1.5 pt-2 text-xs text-slate-300 list-disc list-inside leading-relaxed">
          <li>
            Area kosong canvas memakai <code>touch-action: pan-y pinch-zoom</code> sehingga swipe
            vertikal di layar sentuh tetap menggulir halaman dengan halus.
          </li>
          <li>
            Setiap tombol mapping memakai pointer capture dan ambang gerak <code>4px</code> agar
            tap atau scroll tidak memindahkan posisi tombol secara tidak sengaja.
          </li>
          <li>
            Gunakan mode <strong>Pan Canvas</strong> atau <code>Ctrl / Cmd + Scroll</code> untuk
            zoom dan menggeser tampilan canvas tanpa mengubah koordinat mapping.
          </li>
          <li>
            WebView Android mengaktifkan <code>isNestedScrollingEnabled</code> serta padding{' '}
            <code>WindowInsets</code> untuk taskbar/navigation bar.
          </li>
        </ul>
      </CollapsibleSection>

      <CollapsibleSection
        title="Checklist Pengujian & Batasan Sistem"
        subtitle="Transparansi antara fitur terverifikasi lokal vs fitur yang wajib diuji di perangkat Android nyata"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 pt-2 text-[11px]">
          {[
            {
              label: 'Editor layout, drag & drop, lock posisi, landscape/portrait',
              status: 'Terverifikasi di Web & Unit Test',
              verified: true,
            },
            {
              label: 'Rapid Tap (40–1000ms), Dead Zone & Sensitivitas Joystick',
              status: 'Terverifikasi di Web & Unit Test',
              verified: true,
            },
            {
              label: 'Simpan/muat profil, duplikat, JSON import/export, persistensi restart',
              status: 'Terverifikasi di Web & Unit Test',
              verified: true,
            },
            {
              label: 'Overlay WindowManager SYSTEM_ALERT_WINDOW di atas game lain',
              status: 'Perlu uji pada APK Android nyata',
              verified: false,
            },
            {
              label: 'Touch injection AccessibilityService & auto-load paket game',
              status: 'Perlu uji pada APK Android nyata',
              verified: false,
            },
            {
              label: 'Keyboard/Mouse fisik USB OTG & Bluetooth HID',
              status: 'Perlu uji pada perangkat fisik',
              verified: false,
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-purple-500/20 bg-slate-950/60 p-2.5 space-y-0.5"
            >
              <div className="font-semibold text-white">{item.label}</div>
              <div className={item.verified ? 'text-emerald-300 text-[10px]' : 'text-amber-300 text-[10px]'}>
                {item.status}
              </div>
            </div>
          ))}
        </div>
        <p className="pt-2.5 text-[10.5px] text-slate-400">
          Status runtime saat ini: <strong>{compatibility.androidVersion}</strong> · Root tidak
          diperlukan ({compatibility.rootRequired ? 'Ya' : 'Tidak'}).
        </p>
      </CollapsibleSection>

      <CollapsibleSection
        title="Reset & Pemeliharaan Profil"
        subtitle="Kembalikan seluruh profil ke template bawaan pabrik NEXORA"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <div className="min-w-0 flex-1 text-xs text-slate-400">
            Tindakan ini mengganti semua profil kustom dengan template FPS, MOBA, RPG, dan Racing
            awal. Pastikan Anda sudah mengekspor profil penting terlebih dahulu.
          </div>
          <button
            type="button"
            onClick={onResetDefaults}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200 shrink-0"
          >
            Reset Semua Profil
          </button>
        </div>
      </CollapsibleSection>
    </div>
  );
}

export function KeymapperAboutPanel({
  onLaunchApp,
}: {
  onLaunchApp?: (appId: AppId) => void;
}) {
  return (
    <div className="space-y-4 pb-4">
      <div className="nexora-booster-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-sky-400 shrink-0" />
          <div className="min-w-0">
            <h2 className="text-lg font-black text-white">NEXORA KEYMAPPER</h2>
            <p className="text-xs text-slate-400">
              Engine Mapping Keyboard &amp; Mouse Resmi Android 10+ (Tanpa Root)
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs text-slate-300 leading-relaxed">
          <div className="rounded-xl bg-slate-900/70 border border-purple-500/20 p-3 space-y-1">
            <div className="font-bold text-white">Modul Android Native</div>
            <ul className="space-y-0.5 text-[11px] text-slate-400 list-disc list-inside">
              <li>
                <code>InputDeviceManager.kt</code> — deteksi USB OTG &amp; Bluetooth HID
              </li>
              <li>
                <code>KeyboardEventManager.kt</code> — multi-key Key Down/Up
              </li>
              <li>
                <code>MouseEventManager.kt</code> — click, movement delta &amp; scroll
              </li>
              <li>
                <code>KeyMappingEngine.kt</code> — validasi koordinat, WASD &amp; konflik
              </li>
              <li>
                <code>TouchMappingService.kt</code> — AccessibilityService opt-in
              </li>
              <li>
                <code>OverlayManager.kt</code> — WindowManager floating overlay
              </li>
              <li>
                <code>MappingDatabase.kt</code> &amp; <code>GameProfileManager.kt</code>
              </li>
            </ul>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-purple-500/20 p-3 space-y-1">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" /> Batasan Transparan
            </div>
            <ul className="space-y-0.5 text-[11px] text-slate-400 list-disc list-inside">
              <li>Tidak menggunakan hidden API atau akses root.</li>
              <li>Dukungan multi-touch gesture sintetis bergantung pada versi OS Android.</li>
              <li>Tidak semua game mengizinkan gesture sintetis; utamakan input keyboard/mouse native.</li>
              <li>Koneksi Bluetooth HID &amp; USB OTG fisik harus diuji pada perangkat Android nyata.</li>
            </ul>
          </div>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <button
            type="button"
            onClick={() => onLaunchApp?.('gaming')}
            className="nexora-xgame-cta inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold text-white"
          >
            <Gamepad2 className="w-3.5 h-3.5" /> Buka NEXORA X-GAME
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp?.('pshub')}
            className="rounded-lg border border-sky-400/40 bg-sky-500/15 hover:bg-sky-500/25 px-3.5 py-1.5 text-xs font-bold text-sky-100"
          >
            PLAYSTATION HUB
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp?.('appstore')}
            className="rounded-lg border border-purple-400/35 bg-slate-900/80 hover:bg-purple-900/40 px-3.5 py-1.5 text-xs font-semibold text-slate-200"
          >
            Game Hub / Store
          </button>
          <button
            type="button"
            onClick={() => onLaunchApp?.('settings')}
            className="rounded-lg border border-purple-400/35 bg-slate-900/80 hover:bg-purple-900/40 px-3.5 py-1.5 text-xs font-semibold text-slate-200"
          >
            Settings
          </button>
        </div>
      </div>
    </div>
  );
}
