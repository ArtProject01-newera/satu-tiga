import { useRef, useState } from 'react';
import {
  AlertTriangle,
  Copy,
  Download,
  Gamepad2,
  Keyboard,
  Layers,
  Mouse,
  Plus,
  RefreshCw,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type { AppId } from '../../../data/types';
import {
  exportProfileJson,
  importProfileJson,
  type DetectedInputDevice,
  type KeymapPresetId,
  type KeymapProfile,
} from '../../../utils/keymapperEngine';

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
  const fileRef = useRef<HTMLInputElement | null>(null);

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
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Game Profiles</h2>
          <p className="text-xs text-slate-400">
            Profil bawaan bersifat template awal yang dapat diedit. Uji kompatibilitas input setiap
            game sebelum bermain.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input ref={fileRef} type="file" accept="application/json,.json" onChange={handleImportFile} className="hidden" />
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

      <form onSubmit={handleCreate} className="nexora-booster-panel rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Nama Game</span>
          <input
            type="text"
            value={newGameName}
            onChange={(e) => setNewGameName(e.target.value)}
            placeholder="Contoh: Call of Duty Mobile"
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
        </label>
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Package Name</span>
          <input
            type="text"
            value={newPkg}
            onChange={(e) => setNewPkg(e.target.value)}
            placeholder="com.example.game"
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
          />
        </label>
        <label className="text-[11px] text-slate-300 space-y-1">
          <span>Preset Awal</span>
          <select
            value={newPreset}
            onChange={(e) => setNewPreset(e.target.value as KeymapPresetId)}
            className="w-full rounded-lg bg-[#05060f] border border-purple-500/35 px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-2 focus:ring-purple-400"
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
          className="nexora-xgame-cta inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold text-white h-8"
        >
          <Plus className="w-3.5 h-3.5" />
          Buat Profil
        </button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {profiles.map((p) => {
          const isActive = p.id === activeProfileId;
          return (
            <div
              key={p.id}
              className={`rounded-xl p-3.5 border transition-colors space-y-2.5 ${
                isActive
                  ? 'border-purple-400/80 bg-purple-950/35 shadow-[0_0_18px_rgba(139,92,246,0.22)]'
                  : 'nexora-booster-panel'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  {editingId === p.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={renameText}
                        onChange={(e) => setRenameText(e.target.value)}
                        className="rounded bg-[#05060f] border border-sky-400/60 px-2 py-0.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (renameText.trim()) onRenameProfile(p.id, renameText.trim());
                          setEditingId(null);
                        }}
                        className="text-[11px] font-semibold text-sky-300"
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
                <span className="text-[10px] font-semibold text-purple-200 shrink-0">
                  {p.isTemplate ? 'Template' : 'Tersimpan'}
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
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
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
                  className="rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2 py-1 text-[11px] text-slate-200"
                >
                  Rename
                </button>
                <button
                  type="button"
                  onClick={() => onDuplicateProfile(p.id)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900/70 hover:bg-slate-800 px-2 py-1 text-[11px] text-slate-200"
                >
                  <Copy className="w-3 h-3" /> Duplikat
                </button>
                <button
                  type="button"
                  onClick={() => handleExport(p)}
                  className="inline-flex items-center gap-1 rounded-lg border border-sky-500/35 bg-sky-500/10 hover:bg-sky-500/20 px-2 py-1 text-[11px] text-sky-200"
                >
                  <Download className="w-3 h-3" /> Export
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteProfile(p.id)}
                  disabled={profiles.length <= 1}
                  className="inline-flex items-center gap-1 rounded-lg border border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/20 px-2 py-1 text-[11px] text-rose-200 disabled:opacity-40"
                >
                  <Trash2 className="w-3 h-3" /> Hapus
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function KeymapperOverlaySettingsPanel({
  profile,
  overlayRunning,
  accessibilityEnabled,
  keymappingArmed,
  onPatchSettings,
  onToggleFloatingOverlay,
  onToggleNativeOverlay,
  onOpenAccessibilitySettings,
  onToggleArmed,
  onEmergencyStop,
}: {
  profile: KeymapProfile;
  overlayRunning: boolean;
  accessibilityEnabled: boolean;
  keymappingArmed: boolean;
  onPatchSettings: (patch: Partial<KeymapProfile['settings']>) => void;
  onToggleFloatingOverlay: () => void;
  onToggleNativeOverlay: () => void;
  onOpenAccessibilitySettings: () => void;
  onToggleArmed: () => void;
  onEmergencyStop: () => void;
}) {
  const s = profile.settings;
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-bold text-white">Overlay Settings &amp; Permissions</h2>
        <p className="text-xs text-slate-400">
          Touch mapping memerlukan izin eksplisit <strong>AccessibilityService</strong> dan{' '}
          <strong>Display over other apps</strong> (tanpa root &amp; tanpa hidden API).
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Layers className="w-4 h-4 text-purple-400" /> Status Izin Android
          </h3>
          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-lg bg-slate-900/70 border border-purple-500/20 p-2.5">
              <div>
                <div className="font-semibold text-white">AccessibilityService (dispatchGesture)</div>
                <div className="text-[10.5px] text-slate-400">
                  {accessibilityEnabled ? 'Terhubung & diizinkan pengguna' : 'Belum aktif (opsional untuk game touchscreen)'}
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenAccessibilitySettings}
                className="rounded-lg border border-sky-400/45 bg-sky-500/15 hover:bg-sky-500/25 px-2.5 py-1 text-[11px] font-semibold text-sky-100"
              >
                Buka Izin
              </button>
            </div>
            <div className="flex items-center justify-between rounded-lg bg-slate-900/70 border border-purple-500/20 p-2.5">
              <div>
                <div className="font-semibold text-white">Floating Overlay (WindowManager)</div>
                <div className="text-[10.5px] text-slate-400">
                  {overlayRunning ? 'Overlay Android aktif' : 'Overlay Android belum berjalan'}
                </div>
              </div>
              <button
                type="button"
                onClick={onToggleNativeOverlay}
                className="rounded-lg border border-purple-400/45 bg-purple-600/20 hover:bg-purple-600/35 px-2.5 py-1 text-[11px] font-semibold text-purple-100"
              >
                {overlayRunning ? 'Matikan' : 'Aktifkan'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={onToggleFloatingOverlay}
              className="nexora-xgame-cta rounded-lg px-3.5 py-1.5 text-xs font-bold text-white"
            >
              Preview In-App Overlay
            </button>
            <button
              type="button"
              onClick={onToggleArmed}
              className={`rounded-lg border px-3.5 py-1.5 text-xs font-bold ${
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
              className="inline-flex items-center gap-1 rounded-lg border border-rose-400/60 bg-rose-600/25 hover:bg-rose-600/40 px-3 py-1.5 text-xs font-bold text-rose-100"
            >
              <ShieldAlert className="w-3.5 h-3.5" /> Emergency Stop
            </button>
          </div>
        </div>

        <div className="nexora-booster-panel rounded-xl p-4 space-y-3">
          <h3 className="text-sm font-bold text-white">Tampilan &amp; Sensitivitas</h3>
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
          ].map((ctrl) => (
            <label key={ctrl.label} className="block space-y-1 text-xs text-slate-300">
              <div className="flex justify-between">
                <span>{ctrl.label}</span>
                <span className="font-bold text-white tabular-nums">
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
                className="w-full accent-purple-500 h-1.5"
              />
            </label>
          ))}
        </div>
      </div>
    </div>
  );
}

export function KeymapperAdvancedPanel({
  devices,
  pressedKeys,
  lastMouseLog,
  pointerLockEnabled,
  onRefreshDevices,
  onTogglePointerLock,
  onResetDefaults,
}: {
  devices: DetectedInputDevice[];
  pressedKeys: Set<string>;
  lastMouseLog: string;
  pointerLockEnabled: boolean;
  onRefreshDevices: () => void;
  onTogglePointerLock: (next: boolean) => void;
  onResetDefaults: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-white">Input Devices &amp; Diagnostics</h2>
          <p className="text-xs text-slate-400">
            Menampilkan perangkat nyata dari Android <code>InputDevice</code> (USB OTG / Bluetooth
            HID). Tidak ada perangkat palsu yang ditampilkan.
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

      <div className="nexora-booster-panel rounded-xl p-4 space-y-2.5">
        <h3 className="text-sm font-bold text-white">Perangkat Terdeteksi ({devices.length})</h3>
        {devices.length === 0 ? (
          <p className="text-xs text-slate-400">
            Belum ada keyboard/mouse fisik eksternal yang dilaporkan oleh Android InputManager.
            Pada browser desktop, Anda tetap dapat menguji tombol keyboard &amp; klik mouse langsung
            di bawah ini.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {devices.map((d) => (
              <div
                key={`${d.id}-${d.descriptor}`}
                className="rounded-lg border border-purple-500/25 bg-slate-900/75 p-2.5 text-xs space-y-0.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white flex items-center gap-1.5 truncate">
                    {d.deviceType === 'mouse' ? (
                      <Mouse className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <Keyboard className="w-3.5 h-3.5 text-purple-400" />
                    )}
                    {d.name}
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
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-bold text-white">Live Keyboard Tester (Multi-Key)</h3>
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

        <div className="nexora-booster-panel rounded-xl p-4 space-y-2">
          <h3 className="text-sm font-bold text-white">Live Mouse &amp; Scroll Log</h3>
          <div className="rounded-lg bg-[#05060f] border border-purple-500/25 p-2.5 text-xs text-sky-200 font-mono tabular-nums min-h-14 flex items-center">
            {lastMouseLog || 'Klik kiri/kanan/tengah atau gulir scroll wheel di area Keymapper.'}
          </div>
        </div>
      </div>

      <div className="nexora-booster-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-xs font-bold text-white">Pointer Lock (Hanya Jika Didukung)</div>
          <div className="text-[11px] text-slate-400">
            Mengunci kursor untuk kontrol kamera di browser desktop / perangkat yang mendukung
            Pointer Capture.
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onTogglePointerLock(!pointerLockEnabled)}
            className={`rounded-lg border px-3 py-1.5 text-xs font-semibold ${
              pointerLockEnabled
                ? 'border-sky-400 bg-sky-500/20 text-sky-100'
                : 'border-slate-700 bg-slate-900 text-slate-300'
            }`}
          >
            {pointerLockEnabled ? 'Aktif' : 'Nonaktif'}
          </button>
          <button
            type="button"
            onClick={onResetDefaults}
            className="rounded-lg border border-rose-500/40 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1.5 text-xs font-semibold text-rose-200"
          >
            Reset Semua Profil
          </button>
        </div>
      </div>
    </div>
  );
}

export function KeymapperAboutPanel({
  onLaunchApp,
}: {
  onLaunchApp?: (appId: AppId) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="nexora-booster-panel rounded-2xl p-5 space-y-3">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-6 h-6 text-sky-400" />
          <div>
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
              <li><code>InputDeviceManager.kt</code> — deteksi USB OTG &amp; Bluetooth HID</li>
              <li><code>KeyboardEventManager.kt</code> — multi-key Key Down/Up</li>
              <li><code>MouseEventManager.kt</code> — click, movement delta &amp; scroll</li>
              <li><code>KeyMappingEngine.kt</code> — validasi koordinat, WASD &amp; konflik</li>
              <li><code>TouchMappingService.kt</code> — AccessibilityService opt-in</li>
              <li><code>OverlayManager.kt</code> — WindowManager floating overlay</li>
              <li><code>MappingDatabase.kt</code> &amp; <code>GameProfileManager.kt</code></li>
            </ul>
          </div>
          <div className="rounded-xl bg-slate-900/70 border border-purple-500/20 p-3 space-y-1">
            <div className="font-bold text-amber-200 flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" /> Batasan Transparan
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
