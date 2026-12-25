import { useState } from 'react';
import { ArrowUpRight, CheckCircle2, Download, Package } from 'lucide-react';
import { getSourceProjectStats } from '../../data/androidProject';
import { BUILD_PHASES } from '../../data/desktopApps';
import { ExportLauncherPanel } from './ExportLauncherPanel';

interface ArchitectureAppProps {
  onOpenSourceFile: (path: string) => void;
  onExportZip: () => void;
}

const STAGE_1_SHORTCUTS = [
  {
    label: 'DI Container',
    path: 'app/src/main/java/com/nexora/desktop/di/NexoraContainer.kt',
  },
  {
    label: 'Application',
    path: 'app/src/main/java/com/nexora/desktop/NexoraApplication.kt',
  },
  {
    label: 'MainActivity',
    path: 'app/src/main/java/com/nexora/desktop/MainActivity.kt',
  },
  {
    label: 'AndroidManifest',
    path: 'app/src/main/AndroidManifest.xml',
  },
  {
    label: 'CMakeLists.txt',
    path: 'core/native/src/main/cpp/CMakeLists.txt',
  },
  {
    label: 'GitHub Actions',
    path: '.github/workflows/android-build.yml',
  },
  {
    label: 'Stage 1 Checklist',
    path: 'docs/STAGE1_FOUNDATION.md',
  },
];

const STAGE_2_SHORTCUTS = [
  {
    label: 'Desktop Shell',
    path: 'app/src/main/java/com/nexora/desktop/ui/NexoraDesktopShell.kt',
  },
  {
    label: 'Models & Catalog',
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopModels.kt',
  },
  {
    label: 'Wallpaper Layer',
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWallpaperLayer.kt',
  },
  {
    label: 'Shortcuts Grid',
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopShortcutsGrid.kt',
  },
  {
    label: 'Start Menu & Drawer',
    path: 'app/src/main/java/com/nexora/desktop/ui/StartMenuAndAppDrawer.kt',
  },
  {
    label: 'Clock & Calendar',
    path: 'app/src/main/java/com/nexora/desktop/ui/ClockCalendarPopover.kt',
  },
  {
    label: 'Notification Center',
    path: 'app/src/main/java/com/nexora/desktop/ui/NotificationCenterPanel.kt',
  },
];

const STAGE_3_SHORTCUTS = [
  {
    label: 'Window Engine',
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowManagerEngine.kt',
  },
  {
    label: 'Lifecycle Controller',
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowLifecycleController.kt',
  },
  {
    label: 'Window Frame (8-Edge)',
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWindowFrame.kt',
  },
  {
    label: 'Snap Preview Overlay',
    path: 'app/src/main/java/com/nexora/desktop/ui/WindowSnapPreviewOverlay.kt',
  },
  {
    label: 'Keyboard Handler',
    path: 'app/src/main/java/com/nexora/desktop/ui/WindowKeyboardHandler.kt',
  },
  {
    label: 'Room v2 Migration',
    path: 'core/data/src/main/java/com/nexora/data/NexoraDatabase.kt',
  },
  {
    label: 'Window Manager Tests',
    path: 'core/windowmanager/src/test/java/com/nexora/windowmanager/WindowManagerEngineTest.kt',
  },
];

const STAGE_4_SHORTCUTS = [
  {
    label: 'SAF File Manager',
    path: 'core/system/src/main/java/com/nexora/system/files/SafFileManager.kt',
  },
  {
    label: 'APK ARM64 Inspector',
    path: 'core/system/src/main/java/com/nexora/system/apk/ApkArm64Inspector.kt',
  },
  {
    label: 'PackageInstaller API',
    path: 'core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt',
  },
  {
    label: 'SAF Explorer Pane',
    path: 'app/src/main/java/com/nexora/desktop/ui/SafFileExplorerPane.kt',
  },
  {
    label: 'APK Manager Pane',
    path: 'app/src/main/java/com/nexora/desktop/ui/ApkManagerPane.kt',
  },
  {
    label: 'Room v3 Migration',
    path: 'core/data/src/main/java/com/nexora/data/NexoraDatabase.kt',
  },
  {
    label: 'APK Inspector Tests',
    path: 'core/system/src/test/java/com/nexora/system/apk/ApkArm64InspectorTest.kt',
  },
];

const STAGE_5_SHORTCUTS = [
  {
    label: 'gpu_probe.cpp',
    path: 'core/native/src/main/cpp/gpu_probe.cpp',
  },
  {
    label: 'cpu_features.cpp',
    path: 'core/native/src/main/cpp/cpu_features.cpp',
  },
  {
    label: 'GpuDetector.kt',
    path: 'core/system/src/main/java/com/nexora/system/gpu/GpuDetector.kt',
  },
  {
    label: 'SystemInfoProvider.kt',
    path: 'core/system/src/main/java/com/nexora/system/info/SystemInfoProvider.kt',
  },
  {
    label: 'GpuManagerPane.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/GpuManagerPane.kt',
  },
  {
    label: 'SystemInfoPane.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/SystemInfoPane.kt',
  },
  {
    label: 'GPU Selector Tests',
    path: 'core/system/src/test/java/com/nexora/system/gpu/GpuSelectorTest.kt',
  },
];

const STAGE_6_SHORTCUTS = [
  {
    label: 'RuntimeBackend.kt',
    path: 'runtime/api/src/main/java/com/nexora/runtime/api/RuntimeBackend.kt',
  },
  {
    label: 'PeExecutableInspector.kt',
    path: 'runtime/api/src/main/java/com/nexora/runtime/api/PeExecutableInspector.kt',
  },
  {
    label: 'WineAndroidAdapter.kt',
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WineAndroidAdapter.kt',
  },
  {
    label: 'WinePrefixManager.kt',
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WinePrefixManager.kt',
  },
  {
    label: 'RuntimeInstaller.kt',
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeInstaller.kt',
  },
  {
    label: 'Box64Validator.kt',
    path: 'runtime/box64-validator/src/main/java/com/nexora/runtime/box64/Box64CompatibilityValidator.kt',
  },
  {
    label: 'RuntimeManagerPane.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/RuntimeManagerPane.kt',
  },
];

const STAGE_7_SHORTCUTS = [
  {
    label: 'Audit & Release Report',
    path: 'docs/STAGE7_AUDIT_AND_RELEASE.md',
  },
  {
    label: 'verify_apk_arm64.sh',
    path: 'scripts/verify_apk_arm64.sh',
  },
  {
    label: 'StartupTracker.kt',
    path: 'core/system/src/main/java/com/nexora/system/perf/NexoraStartupTracker.kt',
  },
  {
    label: 'MemoryGuard.kt',
    path: 'core/system/src/main/java/com/nexora/system/perf/NexoraMemoryGuard.kt',
  },
  {
    label: 'Perf & Memory Tests',
    path: 'core/system/src/test/java/com/nexora/system/perf/NexoraPerfAndMemoryTest.kt',
  },
  {
    label: '.gitignore (No Keys)',
    path: '.gitignore',
  },
  {
    label: 'CI Signed Release',
    path: '.github/workflows/android-build.yml',
  },
];

const STAGE_8_SHORTCUTS = [
  {
    label: 'NexoraGlassTheme.kt',
    path: 'core/ui/src/main/java/com/nexora/ui/theme/NexoraGlassTheme.kt',
  },
  {
    label: 'DynamicIslandBar.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/DynamicIslandBar.kt',
  },
  {
    label: 'DesktopWidgetsLayer.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/DesktopWidgetsLayer.kt',
  },
  {
    label: 'ControlCenterPanel.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/ControlCenterPanel.kt',
  },
  {
    label: 'LockscreenOverlay.kt',
    path: 'app/src/main/java/com/nexora/desktop/ui/NexoraLockscreenOverlay.kt',
  },
  {
    label: 'SystemControlBridge.kt',
    path: 'core/system/src/main/java/com/nexora/system/control/AndroidSystemControlBridge.kt',
  },
  {
    label: 'Stage 8 UI Spec',
    path: 'docs/STAGE8_PREMIUM_UI.md',
  },
];

export function ArchitectureApp({
  onOpenSourceFile,
  onExportZip,
}: ArchitectureAppProps) {
  const stats = getSourceProjectStats();
  const [showExportPanel, setShowExportPanel] = useState(false);

  return (
    <div className="h-full overflow-y-auto p-5 space-y-5 bg-white dark:bg-slate-950 nexora-scrollbar">
      <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            Tahapan Implementasi NEXORA (ARM64-v8a &amp; Windows x64)
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 max-w-2xl">
            Build Android APK dijalankan via GitHub Actions (<span className="font-mono">ubuntu-latest</span>) dan Windows EXE via Electron Builder (<span className="font-mono">windows-latest</span>).
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowExportPanel((v) => !v)}
            aria-pressed={showExportPanel}
            className="h-8 px-3 rounded-lg border border-blue-400/40 bg-blue-600/10 hover:bg-blue-600/20 text-blue-700 dark:text-blue-300 text-xs font-medium flex items-center gap-1.5 whitespace-nowrap"
          >
            <Package className="w-3.5 h-3.5" />
            Export APK / EXE
          </button>
          <button
            type="button"
            onClick={onExportZip}
            className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Unduh Repo (.zip)
          </button>
        </div>
      </div>

      {showExportPanel && (
        <div className="rounded-xl border border-blue-400/30 overflow-hidden">
          <ExportLauncherPanel />
        </div>
      )}

      {/* Stage 1 Foundation Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 1 Foundation Terverifikasi secara Statis</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            {stats.fileCount} files · {stats.moduleCount} Gradle modules · 0 file kosong
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mencakup <span className="font-mono">DefaultNexoraContainer</span> (DI sederhana tanpa
          Hilt), resource Android lengkap (<span className="font-mono">res/values</span>, vector
          adaptive icon, <span className="font-mono">network_security_config.xml</span>), guard{' '}
          <span className="font-mono">PendingIntent.FLAG_MUTABLE</span> API 31+, header C++20{' '}
          <span className="font-mono">nexora_native.h</span>, dan perbaikan pemanggilan{' '}
          <span className="font-mono">wineBackend.status().state.name</span>.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_1_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 2 Desktop UI Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 2 Desktop Shell (Jetpack Compose) Terintegrasi</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Room + DataStore + java.time API 29+
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mencakup layer wallpaper, grid shortcut drag-and-drop dengan penyimpanan posisi ke Room,
          Start Menu &amp; App Drawer dengan filter kategori, jam &amp; kalender bulanan, area
          notifikasi dengan pengaturan cepat, layout responsif portrait/landscape, serta persistensi
          tema dan posisi taskbar melalui DataStore.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_2_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 3 Internal Window Manager Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 3 Internal Window Manager Aktif</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            8-edge resize · Room v2 · Lifecycle · Keyboard
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mendukung floating multi-window, drag &amp; auto-unmaximize, resize 8 sisi/sudut,
          minimize, maximize, restore, close, z-order &amp; focus cycling (<span className="font-mono">Alt+Tab</span>),
          snap kiri/kanan/penuh dengan panduan visual, shortcut keyboard, integrasi Android{' '}
          <span className="font-mono">LifecycleEventObserver</span>, serta persistensi state jendela
          ke tabel Room <span className="font-mono">window_states</span> (<span className="font-mono">MIGRATION_1_2</span>).
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_3_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 4 File Explorer & APK Manager Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 4 SAF File Explorer &amp; APK Manager Aktif</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            SAF · ARM64 Inspector · PackageInstaller · Room v3
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mencakup Storage Access Framework dengan navigasi breadcrumb, pencarian subfolder,
          sorting (Nama/Ukuran/Tanggal/Tipe), metadata berkas, inspeksi struktur &amp; ABI{' '}
          <span className="font-mono">arm64-v8a</span> APK, <span className="font-mono">PackageInstaller</span>{' '}
          Session API yang selalu meneruskan <span className="font-mono">STATUS_PENDING_USER_ACTION</span>{' '}
          (tidak pernah melewati persetujuan Android), cek izin{' '}
          <span className="font-mono">canRequestPackageInstalls()</span>, error recovery, serta
          riwayat Room v3 (<span className="font-mono">apk_install_history</span> /{' '}
          <span className="font-mono">MIGRATION_2_3</span>).
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_4_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 5 GPU Manager & System Information Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 5 GPU Manager &amp; System Information Aktif</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Vulkan dlopen · EGL/GLES · StatFs · JUnit
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Mencakup probing native C++20 dinamis (<span className="font-mono">vkCreateInstance</span>,{' '}
          <span className="font-mono">vkEnumeratePhysicalDevices</span>, EGL pbuffer ES 3/2, serta{' '}
          <span className="font-mono">getauxval</span> ARM64), Auto/Vulkan/OpenGL ES selection
          persisten di DataStore dengan fallback eksplisit, RAM &amp; penyimpanan{' '}
          <span className="font-mono">StatFs</span>, log diagnostik, checklist kompatibilitas, dan
          unit test JUnit tanpa mengklaim driver yang belum terdeteksi.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_5_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 6 Modular Windows Runtime Manager Summary */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
            <span>Stage 6 Modular Windows Runtime Manager (Kontrak &amp; Validasi Jujur)</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            PE32/PE32+ · Prefix · HTTPS/SHA-256 · Box64 Gate
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Menambahkan <span className="font-mono">PeExecutableInspector</span> untuk deteksi
          arsitektur <span className="font-mono">ARM64</span>,{' '}
          <span className="font-mono">x64</span>, dan <span className="font-mono">x86</span>,{' '}
          <span className="font-mono">WinePrefixManager</span> terisolasi tanpa path traversal,{' '}
          <span className="font-mono">RuntimeInstaller</span> HTTPS-only dengan verifikasi SHA-256,
          evaluasi 5-poin <span className="font-mono">Box64CompatibilityValidator</span>, serta status
          eksplisit <span className="font-mono">Unsupported</span> tanpa eksekusi EXE palsu.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_6_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 7 Full Code Audit, Optimization & Signed Release */}
      <section className="p-4 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/50 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>Stage 7 Audit, Optimasi &amp; Signed Release ARM64</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 dark:text-slate-400">
            JNI Fixed · Dispatchers.IO · CI Secrets
          </span>
        </div>

        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          Menyelaraskan kontrak JNI <span className="font-mono">probeCpuDetailsJson()</span>,
          menambahkan dependensi <span className="font-mono">kotlinx.coroutines.test</span>,
          memperbaiki potensi crash <span className="font-mono">PackageInstallResultReceiver</span>{' '}
          serta race condition <span className="font-mono">WindowManagerEngine</span>, memindahkan
          probing JNI/I/O ke <span className="font-mono">Dispatchers.IO</span>, menambahkan{' '}
          <span className="font-mono">NexoraStartupTracker</span>,{' '}
          <span className="font-mono">NexoraMemoryGuard</span>, ring buffer log 200 entri, test
          integrasi 4 tabel Room, skrip <span className="font-mono">verify_apk_arm64.sh</span>, dan
          signing release via GitHub Secrets (<span className="font-mono">NEXORA_KEYSTORE_BASE64</span>)
          tanpa menyimpan keystore di repositori.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_7_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      {/* Stage 8 Premium Desktop UI Redesign */}
      <section className="p-4 rounded-xl border border-sky-400/35 bg-blue-950/20 dark:bg-blue-950/35 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-white">
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" />
            <span>Stage 8 Premium Desktop UI Redesign (Glassmorphism 2.0)</span>
          </div>
          <span className="text-[11px] font-mono tabular-nums text-sky-700 dark:text-sky-300">
            Island · Widgets · Control Center · Lockscreen
          </span>
        </div>

        <p className="text-xs text-slate-700 dark:text-blue-100/85 leading-relaxed">
          Menambahkan <span className="font-mono">NexoraGlassTheme</span> (dark navy, electric
          blue, violet), <span className="font-mono">DynamicIslandBar</span>,{' '}
          <span className="font-mono">DesktopWidgetsLayer</span>,{' '}
          <span className="font-mono">ControlCenterPanel</span> dengan{' '}
          <span className="font-mono">AndroidSystemControlBridge</span> (<span className="font-mono">Settings.Panel</span> resmi),{' '}
          <span className="font-mono">NexoraLockscreenOverlay</span> (<span className="font-mono">BiometricPrompt</span> tanpa menyimpan PIN),{' '}
          <span className="font-mono">DesktopContextMenu</span>, preferensi{' '}
          <span className="font-mono">NexoraPremiumPrefs</span>, dan mode hemat RAM tanpa
          menghapus fitur Stage 1–7.
        </p>

        <div className="flex flex-wrap gap-1.5">
          {STAGE_8_SHORTCUTS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => onOpenSourceFile(item.path)}
              className="h-7 px-2.5 rounded-md border border-sky-400/35 bg-white/90 dark:bg-[#091230] hover:bg-blue-500/20 text-[11px] font-medium text-slate-800 dark:text-sky-100 inline-flex items-center gap-1 whitespace-nowrap transition-colors"
            >
              {item.label}
              <ArrowUpRight className="w-3 h-3 opacity-70" />
            </button>
          ))}
        </div>
      </section>

      <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-xs border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-900/70 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
            <tr>
              <th className="py-2.5 px-3 font-semibold w-12">No</th>
              <th className="py-2.5 px-3 font-semibold">Tahap &amp; Deliverable</th>
              <th className="py-2.5 px-3 font-semibold hidden sm:table-cell">Modul</th>
              <th className="py-2.5 px-3 font-semibold">Status</th>
              <th className="py-2.5 px-3 font-semibold text-right">Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {BUILD_PHASES.map((item) => (
              <tr
                key={item.phase}
                className="hover:bg-slate-50/70 dark:hover:bg-slate-900/40 transition-colors"
              >
                <td className="py-3 px-3 font-mono tabular-nums text-slate-500">
                  {String(item.phase).padStart(2, '0')}
                </td>
                <td className="py-3 px-3">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.deliverable}
                  </div>
                </td>
                <td className="py-3 px-3 font-mono text-[11px] text-slate-600 dark:text-slate-400 hidden sm:table-cell">
                  {item.modules.join(', ')}
                </td>
                <td className="py-3 px-3 whitespace-nowrap">
                  <span
                    className={
                      item.status === 'implemented'
                        ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                        : item.status === 'contract_ready'
                          ? 'text-blue-700 dark:text-blue-400 font-medium'
                          : 'text-amber-700 dark:text-amber-400 font-medium'
                    }
                  >
                    {item.statusLabel}
                  </span>
                </td>
                <td className="py-3 px-3 text-right">
                  <button
                    type="button"
                    onClick={() => onOpenSourceFile(item.sourceFilePath)}
                    aria-label={`Open source file for ${item.title}`}
                    className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap"
                  >
                    Buka
                    <ArrowUpRight className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
