import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  Flame,
  FolderOpen,
  Gamepad2,
  Hand,
  Heart,
  Home,
  Info,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  Play,
  RefreshCw,
  Rocket,
  Save,
  Search,
  Settings2,
  ShieldCheck,
  Star,
  User,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import type { AppId } from '../../data/types';
import {
  getNativeAndroidStorageSummary,
  type NativeAndroidStorageSummary,
} from '../../utils/applicationLaunchManager';
import {
  sampleGameBoosterTelemetry,
  formatBytesMb,
  type GameBoosterTelemetry,
} from '../../utils/gameBoosterEngine';
import {
  detectDuplicatePspGames,
  formatFileSizeBytes,
  formatLastPlayed,
  formatPlaytimeMinutes,
  hashAccentHue,
  loadPpssppSettings,
  loadPsControllerProfile,
  loadPsHubLibrary,
  parsePspAssetsVerifyJson,
  parsePspJniVerifyJson,
  parsePspLaunchTestJson,
  parsePspSaveOverviewJson,
  parsePpssppStatusJson,
  parsePsHubScanEventJson,
  PPSSPP_PINNED_VERSION,
  PPSSPP_PRESETS,
  PSP_BOOSTER_MODES,
  savePpssppSettings,
  savePsControllerProfile,
  savePsHubLibrary,
  scanBrowserFilesForPspGames,
  type PpssppPresetId,
  type PpssppSettingsConfig,
  type PpssppStatus,
  type PsControllerProfile,
  type PsHubScanSummary,
  type PsInputMode,
  type PspBoosterModeId,
  type PspDiagnosticLogEntry,
  type PspGameEntry,
  type PspJniVerifyResult,
  type PspLaunchTestResult,
  type PspGameFormat,
  type PspSaveOverview,
} from '../../utils/psHubEngine';
import {
  PsHubCoverTile,
  PsHubEmptyHeroIllustration,
  PsHubHeroBackdrop,
} from './pshub/PsHubArt';
import {
  PspGameBoosterPanel,
  PspQuickActionsGrid,
  PspSystemMonitorCard,
  type PspBoosterExecutionState,
} from './pshub/PsHubBoosterWidgets';
import {
  PsHubControllerPanel,
  PsHubSaveManagerPanel,
  PsHubScannerPanel,
  PsHubSettingsPanel,
} from './pshub/PsHubPanels';
import { PsHubDiagnosticsPanel } from './pshub/PsHubDiagnosticsPanel';

type HubNavTab =
  | 'home'
  | 'library'
  | 'favorites'
  | 'recent'
  | 'scanner'
  | 'saves'
  | 'controller'
  | 'diagnostics'
  | 'settings';
type LibraryFilter = 'all' | 'recent' | 'favorites' | 'installed' | 'psp';
type LibrarySort = 'title' | 'recent' | 'playtime' | 'size';

interface PlaystationHubAppProps {
  batteryPercent: number | null;
  batteryCharging: boolean;
  onNotify?: (title: string, message: string) => void;
  onLaunchApp?: (appId: AppId) => void;
  onOpenSettings?: () => void;
}

const PRIMARY_SIDEBAR_ITEMS: Array<{
  id: HubNavTab;
  label: string;
  titleHint: string;
  icon: typeof Home;
}> = [
  { id: 'home', label: 'Beranda', titleHint: 'PSP Collection', icon: Home },
  { id: 'library', label: 'Game Saya', titleHint: 'Game Library', icon: Gamepad2 },
  { id: 'scanner', label: 'Pilih Folder', titleHint: 'Game Scanner', icon: FolderOpen },
  { id: 'favorites', label: 'Favorit', titleHint: 'Favorites', icon: Star },
  { id: 'recent', label: 'Riwayat', titleHint: 'Recently Played', icon: Clock },
  { id: 'settings', label: 'Pengaturan', titleHint: 'Settings', icon: Settings2 },
];

const UTILITY_SIDEBAR_ITEMS: Array<{
  id: HubNavTab;
  label: string;
  icon: typeof Save;
}> = [
  { id: 'saves', label: 'Save Manager', icon: Save },
  { id: 'controller', label: 'Kontrol', icon: Keyboard },
  { id: 'diagnostics', label: 'Diagnostik', icon: Activity },
];

export function PlaystationHubApp({
  batteryPercent,
  batteryCharging,
  onNotify,
  onLaunchApp,
  onOpenSettings,
}: PlaystationHubAppProps) {
  const [tab, setTab] = useState<HubNavTab>('home');
  const [games, setGames] = useState<PspGameEntry[]>(() => loadPsHubLibrary());
  const [selectedId, setSelectedId] = useState<string | null>(() => loadPsHubLibrary()[0]?.id ?? null);
  const [detailGameId, setDetailGameId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<LibraryFilter>('all');
  const [librarySort, setLibrarySort] = useState<LibrarySort>('title');
  const [libraryViewMode, setLibraryViewMode] = useState<'grid' | 'list'>('grid');
  const [settingsSection, setSettingsSection] = useState<'emulator' | 'graphics' | 'display' | 'audio'>('emulator');
  const [boosterMode, setBoosterMode] = useState<PspBoosterModeId>('max_performance');
  const [boosterExecution, setBoosterExecution] = useState<PspBoosterExecutionState>({
    status: 'idle',
    message: null,
    steps: [],
    lastActivatedAtMs: null,
  });
  const [systemTelemetry, setSystemTelemetry] = useState<GameBoosterTelemetry | null>(null);
  const [storageSummary, setStorageSummary] = useState<NativeAndroidStorageSummary | null>(null);
  const [browserStorageEstimate, setBrowserStorageEstimate] = useState<{
    usageBytes: number;
    quotaBytes: number;
  } | null>(null);
  const [settings, setSettings] = useState<PpssppSettingsConfig>(() => loadPpssppSettings());
  const [controllerProfile, setControllerProfile] = useState<PsControllerProfile>(() =>
    loadPsControllerProfile()
  );
  const [ppssppStatus, setPpssppStatus] = useState<PpssppStatus>(() =>
    parsePpssppStatusJson('{"installed":false,"coreAvailable":false,"coreMode":"integrated"}')
  );
  const [saveOverview, setSaveOverview] = useState<PspSaveOverview>({
    ok: false,
    saveStates: [],
    saveDataFolders: [],
    storagePath: null,
  });
  const [lastScan, setLastScan] = useState<PsHubScanSummary | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const [connectedGamepads, setConnectedGamepads] = useState<string[]>([]);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [uiFps, setUiFps] = useState<number | null>(null);
  const [clockText, setClockText] = useState(() =>
    new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  );

  // Launch transition & In-App Gaming Overlay
  const [launchingGame, setLaunchingGame] = useState<PspGameEntry | null>(null);
  const [overlayOpen, setOverlayOpen] = useState(false);
  const [sessionStartMs, setSessionStartMs] = useState<number | null>(null);
  const [sessionElapsedSec, setSessionElapsedSec] = useState(0);

  const carouselRef = useRef<HTMLDivElement | null>(null);

  const notify = useCallback(
    (title: string, msg: string) => onNotify?.(title, msg),
    [onNotify]
  );

  const [retryingCore, setRetryingCore] = useState(false);
  const [diagBusyAction, setDiagBusyAction] = useState<
    'scan' | 'repair' | 'verify_jni' | 'verify_assets' | 'restart' | 'validate' | null
  >(null);
  const [repairProgress, setRepairProgress] = useState(0);
  const [repairStageLabel, setRepairStageLabel] = useState<string | null>(null);
  const [lastJniVerify, setLastJniVerify] = useState<PspJniVerifyResult | null>(null);
  const [lastLaunchTest, setLastLaunchTest] = useState<PspLaunchTestResult | null>(null);
  const [diagLogs, setDiagLogs] = useState<PspDiagnosticLogEntry[]>([]);

  const appendDiagLog = useCallback(
    (level: PspDiagnosticLogEntry['level'], source: string, message: string) => {
      setDiagLogs((prev) => [
        {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          timestampMs: Date.now(),
          level,
          source,
          message,
        },
        ...prev,
      ].slice(0, 80));
    },
    []
  );

  // Check real PPSSPP status & listen for Android SAF scan events
  const refreshPpssppStatus = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge && typeof bridge.pshubGetPpssppStatusJson === 'function') {
      try {
        setPpssppStatus(parsePpssppStatusJson(bridge.pshubGetPpssppStatusJson()));
      } catch {
        // ignore
      }
    }
  }, []);

  const handleRetryCoreInit = useCallback(() => {
    setRetryingCore(true);
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubRetryCoreInitJson === 'function') {
        const next = parsePpssppStatusJson(bridge.pshubRetryCoreInitJson());
        setPpssppStatus(next);
        if (next.coreAvailable) {
          notify('PPSSPP Core', `CORE READY (${next.loadedAbi ?? next.deviceAbi ?? 'ARM'}).`);
        } else {
          notify(
            'PPSSPP Core',
            `Masih belum siap${next.errorCode ? ` [${next.errorCode}]` : ''}: ${next.technicalError ?? 'Komponen wajib belum tersedia.'}`
          );
        }
      } else {
        refreshPpssppStatus();
        notify(
          'PPSSPP Core',
          'Bridge native Android tidak tersedia di mode preview web. Jalankan APK hasil workflow NEXORA PSP Emulator Build.'
        );
      }
    } catch {
      notify('PPSSPP Core', 'Gagal memeriksa ulang PPSSPP Core melalui bridge native.');
    } finally {
      window.setTimeout(() => setRetryingCore(false), 300);
    }
  }, [notify, refreshPpssppStatus]);

  const isNativeBridgeAvailable = Boolean(
    typeof window !== 'undefined' &&
      window.NexoraAndroidBridge &&
      typeof window.NexoraAndroidBridge.pshubGetPpssppStatusJson === 'function'
  );

  const handleScanPpssppFiles = useCallback(() => {
    setDiagBusyAction('scan');
    setRepairProgress(25);
    setRepairStageLabel('Memindai libppsspp_jni.so & assets/ppsspp/...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubScanFilesJson === 'function') {
        const next = parsePpssppStatusJson(bridge.pshubScanFilesJson());
        setPpssppStatus(next);
        setRepairProgress(100);
        setRepairStageLabel(next.coreAvailable ? 'Scan selesai — CORE READY' : 'Scan selesai — komponen hilang terdeteksi');
        appendDiagLog(
          next.coreAvailable ? 'ok' : 'error',
          'Scan',
          next.coreAvailable
            ? `Semua file & library siap (${next.loadedAbi ?? next.deviceAbi ?? 'ARM'}).`
            : next.technicalError ?? `Status: ${next.errorCode ?? 'library_missing'}`
        );
      } else {
        refreshPpssppStatus();
        setRepairProgress(100);
        setRepairStageLabel('Web Preview — bridge JNI Android tidak aktif');
        appendDiagLog(
          'warning',
          'Scan',
          'Mode Web Preview tidak memiliki akses ke libppsspp_jni.so maupun APK assets/ppsspp/. Uji pada APK hasil workflow nexora-psp-build.yml.'
        );
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Scan gagal');
      appendDiagLog('error', 'Scan', 'Gagal memindai file PPSSPP melalui bridge native.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 250);
    }
  }, [appendDiagLog, refreshPpssppStatus]);

  const handleVerifyJniLibrary = useCallback(() => {
    setDiagBusyAction('verify_jni');
    setRepairProgress(35);
    setRepairStageLabel('Memverifikasi libppsspp_jni.so & simbol JNI_OnLoad...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubVerifyJniJson === 'function') {
        const result = parsePspJniVerifyJson(bridge.pshubVerifyJniJson());
        setLastJniVerify(result);
        setRepairProgress(100);
        setRepairStageLabel(result.ok ? 'JNI Library OK' : 'JNI Library ERROR');
        appendDiagLog(
          result.ok ? 'ok' : 'error',
          'VerifyJNI',
          result.ok
            ? `libppsspp_jni.so OK (${result.loadedAbi ?? result.deviceAbi}), JNI_OnLoad=${result.jniOnLoadFound}, symbols=${result.jniNativeAppSymbols}`
            : result.error ?? 'Verifikasi JNI gagal.'
        );
        refreshPpssppStatus();
      } else {
        setRepairProgress(100);
        setRepairStageLabel('Web Preview — JNI tidak tersedia');
        appendDiagLog(
          'error',
          'VerifyJNI',
          'libppsspp_jni.so tidak dapat diverifikasi di browser preview. Pasang APK dari nexora-psp-build.yml.'
        );
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Verifikasi JNI gagal');
      appendDiagLog('error', 'VerifyJNI', 'Terjadi kesalahan saat memanggil pshubVerifyJniJson.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 250);
    }
  }, [appendDiagLog, refreshPpssppStatus]);

  const handleVerifyAssets = useCallback(() => {
    setDiagBusyAction('verify_assets');
    setRepairProgress(40);
    setRepairStageLabel('Memverifikasi LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubVerifyAssetsJson === 'function') {
        const result = parsePspAssetsVerifyJson(bridge.pshubVerifyAssetsJson());
        setPpssppStatus((prev) => ({
          ...prev,
          runtimeAssetsPresent: result.apkAssetsPresent,
          assetsExtracted: result.extracted,
          assetsExtractPath: result.extractPath,
          missingAssets: result.missingFiles,
          assetFiles: result.files,
        }));
        setRepairProgress(100);
        setRepairStageLabel(result.ok ? 'Assets PPSSPP OK' : 'Assets tidak lengkap');
        appendDiagLog(
          result.ok ? 'ok' : 'error',
          'VerifyAssets',
          result.ok
            ? `${result.extractedFileCount} file assets resmi terverifikasi (${result.manifestVersion ?? 'v1.18.1'}).`
            : result.error ?? `File hilang: ${result.missingFiles.join(', ')}`
        );
      } else {
        setRepairProgress(100);
        setRepairStageLabel('Web Preview — assets/ppsspp/ tidak terpasang');
        appendDiagLog(
          'warning',
          'VerifyAssets',
          'Assets resmi (LICENSE.TXT, ppge_atlas.zim, ui_atlas.zim, compat.ini, nexora_ppsspp_manifest.json) hanya dikemas dalam APK nexora-psp-build.yml.'
        );
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Verifikasi assets gagal');
      appendDiagLog('error', 'VerifyAssets', 'Gagal memverifikasi assets PPSSPP.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 250);
    }
  }, [appendDiagLog]);

  const handleRepairMissingFiles = useCallback(() => {
    setDiagBusyAction('repair');
    setRepairProgress(20);
    setRepairStageLabel('Mengekstrak ulang assets resmi dari APK...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubRepairAssetsJson === 'function') {
        const result = parsePspAssetsVerifyJson(bridge.pshubRepairAssetsJson());
        setRepairProgress(75);
        setRepairStageLabel('Memeriksa ulang integritas file...');
        setPpssppStatus((prev) => ({
          ...prev,
          runtimeAssetsPresent: result.apkAssetsPresent,
          assetsExtracted: result.extracted,
          assetsExtractPath: result.extractPath,
          missingAssets: result.missingFiles,
          assetFiles: result.files,
        }));
        if (result.ok) {
          appendDiagLog(
            'ok',
            'Repair',
            `Perbaikan selesai: ${result.extractedFileCount} file diekstrak ulang dari APK resmi.`
          );
          notify('Repair Selesai', 'Assets PPSSPP berhasil diekstrak ulang dari APK.');
        } else {
          appendDiagLog(
            'error',
            'Repair',
            result.error ?? 'Perbaikan gagal karena file tidak tersedia di APK ini (tidak mengunduh dari sumber tidak resmi).'
          );
          notify('Repair Gagal', result.error ?? 'Assets resmi tidak tersedia di APK.');
        }
        setRepairProgress(100);
        setRepairStageLabel(result.ok ? 'Repair berhasil' : 'Repair gagal — butuh APK PSP build');
        refreshPpssppStatus();
      } else {
        setRepairProgress(100);
        setRepairStageLabel('Repair tidak tersedia di Web Preview');
        appendDiagLog(
          'warning',
          'Repair',
          'Tidak dapat mengekstrak ulang assets dari APK pada mode Web Preview. Tidak ada unduhan dari sumber tidak resmi.'
        );
        notify('Repair Missing Files', 'Jalankan pada APK hasil workflow nexora-psp-build.yml.');
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Repair gagal');
      appendDiagLog('error', 'Repair', 'Kesalahan saat memperbaiki file assets PPSSPP.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 300);
    }
  }, [appendDiagLog, notify, refreshPpssppStatus]);

  const handleRestartPspCore = useCallback(() => {
    setDiagBusyAction('restart');
    setRepairProgress(30);
    setRepairStageLabel('Menghentikan sesi & memulai ulang core PPSSPP...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubRestartCoreJson === 'function') {
        const next = parsePpssppStatusJson(bridge.pshubRestartCoreJson());
        setPpssppStatus(next);
        setRepairProgress(100);
        setRepairStageLabel(next.coreAvailable ? 'Core Restart OK' : 'Core Restart gagal — komponen belum siap');
        appendDiagLog(
          next.coreAvailable ? 'ok' : 'error',
          'RestartCore',
          next.coreAvailable
            ? `PPSSPP Core dimulai ulang (${next.loadedAbi ?? next.deviceAbi}).`
            : next.technicalError ?? `Error: ${next.errorCode ?? 'core_init_failed'}`
        );
      } else {
        handleRetryCoreInit();
        setRepairProgress(100);
        setRepairStageLabel('Web Preview — core tidak dapat dimulai ulang');
        appendDiagLog(
          'warning',
          'RestartCore',
          'Restart PSP Core membutuhkan runtime Android native (nexora-psp-build.yml).'
        );
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Restart gagal');
      appendDiagLog('error', 'RestartCore', 'Gagal memulai ulang core PPSSPP.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 300);
    }
  }, [appendDiagLog, handleRetryCoreInit]);

  const handleRetryAndClearUi = useCallback(() => {
    setDiagLogs([]);
    setLastJniVerify(null);
    setLastLaunchTest(null);
    setRepairProgress(15);
    setRepairStageLabel('Membersihkan state error UI & memeriksa ulang core...');
    handleRestartPspCore();
  }, [handleRestartPspCore]);

  const handleAutoRepair = useCallback(() => {
    setDiagBusyAction('repair');
    setRepairProgress(15);
    setRepairStageLabel('Langkah 1/3: Memeriksa & mengekstrak ulang assets PPSSPP...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubRepairAssetsJson === 'function') {
        const repairRes = parsePspAssetsVerifyJson(bridge.pshubRepairAssetsJson());
        appendDiagLog(
          repairRes.ok ? 'ok' : 'error',
          'AutoRepair',
          repairRes.ok
            ? `Assets OK (${repairRes.extractedFileCount} file diekstrak ulang).`
            : repairRes.error ?? `Assets hilang: ${repairRes.missingFiles.join(', ')}`
        );
        setRepairProgress(55);
        setRepairStageLabel('Langkah 2/3: Memverifikasi libppsspp_jni.so & simbol JNI...');
        if (typeof bridge.pshubVerifyJniJson === 'function') {
          const jniRes = parsePspJniVerifyJson(bridge.pshubVerifyJniJson());
          setLastJniVerify(jniRes);
          appendDiagLog(
            jniRes.ok ? 'ok' : 'error',
            'AutoRepair',
            jniRes.ok
              ? `JNI OK (${jniRes.loadedAbi ?? jniRes.deviceAbi}, ${jniRes.jniNativeAppSymbols} simbol).`
              : jniRes.error ?? 'Verifikasi JNI gagal.'
          );
        }
        setRepairProgress(85);
        setRepairStageLabel('Langkah 3/3: Memulai ulang inisialisasi core...');
        if (typeof bridge.pshubRestartCoreJson === 'function') {
          const next = parsePpssppStatusJson(bridge.pshubRestartCoreJson());
          setPpssppStatus(next);
          setRepairStageLabel(
            next.coreAvailable
              ? 'Perbaikan otomatis selesai — CORE READY'
              : `Perbaikan selesai — masih belum siap (${next.errorCode ?? 'core_unavailable'})`
          );
          notify(
            'Perbaiki Otomatis',
            next.coreAvailable
              ? 'Seluruh komponen PPSSPP berhasil diperbaiki dan siap.'
              : next.technicalError ?? 'Komponen native libppsspp_jni.so atau assets belum tersedia di APK ini.'
          );
        } else {
          refreshPpssppStatus();
          setRepairStageLabel('Perbaikan otomatis selesai — cek hasil diagnostik');
        }
        setRepairProgress(100);
      } else {
        setRepairProgress(100);
        setRepairStageLabel('NOT TESTED — mode Web Preview tidak memiliki runtime Android');
        appendDiagLog(
          'warning',
          'AutoRepair',
          'Perbaiki Otomatis hanya dapat mengekstrak assets dan memuat libppsspp_jni.so pada APK Android hasil workflow nexora-psp-build.yml.'
        );
        notify('Perbaiki Otomatis', 'Jalankan pada APK hasil workflow nexora-psp-build.yml.');
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Perbaikan otomatis gagal');
      appendDiagLog('error', 'AutoRepair', 'Terjadi kesalahan saat menjalankan perbaikan otomatis PPSSPP.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 300);
    }
  }, [appendDiagLog, notify, refreshPpssppStatus]);

  const handleInstallPpssppCore = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge && typeof bridge.pshubRepairAssetsJson === 'function') {
      handleRepairMissingFiles();
      if (!ppssppStatus.nativeLibLoaded) {
        appendDiagLog(
          'warning',
          'InstallCore',
          'libppsspp_jni.so belum dikemas pada APK ini — tidak ada unduhan biner tidak resmi. Jalankan GitHub Actions "nexora-psp-build.yml" untuk membangun APK ARM64 & ARMv7.'
        );
        handleOpenOfficialInstall(false);
      }
      return;
    }
    setRepairProgress(100);
    setRepairStageLabel('NOT INSTALLED — jalankan nexora-psp-build.yml untuk memasang core native');
    appendDiagLog(
      'warning',
      'InstallCore',
      'Mode Web Preview tidak dapat memasang libppsspp_jni.so. Kompilasi APK resmi dengan workflow .github/workflows/nexora-psp-build.yml.'
    );
    notify(
      'Install PPSSPP Core',
      'Core native (libppsspp_jni.so) harus dikompilasi melalui workflow GitHub Actions nexora-psp-build.yml.'
    );
  }, [appendDiagLog, handleRepairMissingFiles, notify, ppssppStatus.nativeLibLoaded]);

  const handleValidateCore = useCallback(() => {
    setDiagBusyAction('validate');
    setRepairProgress(30);
    setRepairStageLabel('Menjalankan validasi menyeluruh (JNI + Assets + Launch Test)...');
    try {
      const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
      if (bridge && typeof bridge.pshubValidateCoreJson === 'function') {
        const raw = bridge.pshubValidateCoreJson();
        const parsed = JSON.parse(raw) as {
          ok?: boolean;
          jni?: Record<string, unknown>;
          assets?: Record<string, unknown>;
          status?: Record<string, unknown>;
          launchTest?: Record<string, unknown>;
        };
        if (parsed.status) {
          setPpssppStatus(parsePpssppStatusJson(JSON.stringify(parsed.status)));
        }
        if (parsed.jni) {
          setLastJniVerify(parsePspJniVerifyJson(JSON.stringify(parsed.jni)));
        }
        if (parsed.launchTest) {
          const lt = parsePspLaunchTestJson(JSON.stringify(parsed.launchTest));
          setLastLaunchTest(lt);
          appendDiagLog(lt.launchTestPassed ? 'ok' : 'error', 'LaunchTest', lt.detail);
        }
        setRepairProgress(100);
        setRepairStageLabel(parsed.ok ? 'Validate Core PASS' : 'Validate Core FAIL');
        appendDiagLog(
          parsed.ok ? 'ok' : 'error',
          'ValidateCore',
          parsed.ok
            ? 'Seluruh pemeriksaan core PPSSPP lulus.'
            : 'Satu atau lebih pemeriksaan core gagal — cek panel 9-Point Verification.'
        );
      } else if (bridge && typeof bridge.pshubRunLaunchTestJson === 'function') {
        const lt = parsePspLaunchTestJson(bridge.pshubRunLaunchTestJson());
        setLastLaunchTest(lt);
        setRepairProgress(100);
        setRepairStageLabel(lt.launchTestPassed ? 'Launch Test PASS' : 'Launch Test FAIL');
        appendDiagLog(lt.launchTestPassed ? 'ok' : 'error', 'LaunchTest', lt.detail);
      } else {
        refreshPpssppStatus();
        setLastLaunchTest({
          ok: false,
          launchTestPassed: false,
          gameLoaded: false,
          detail: 'NOT INSTALLED — mode Web Preview tidak memiliki libppsspp_jni.so.',
          missingJniSymbols: [],
          checkedAtMs: Date.now(),
        });
        setRepairProgress(100);
        setRepairStageLabel('Validate Core — NOT INSTALLED (Web Preview)');
        appendDiagLog(
          'warning',
          'ValidateCore',
          'Validasi penuh membutuhkan APK Android hasil nexora-psp-build.yml.'
        );
      }
    } catch {
      setRepairProgress(100);
      setRepairStageLabel('Validate Core gagal');
      appendDiagLog('error', 'ValidateCore', 'Kesalahan saat memvalidasi core PPSSPP.');
    } finally {
      window.setTimeout(() => setDiagBusyAction(null), 250);
    }
  }, [appendDiagLog, refreshPpssppStatus]);

  const refreshSaveOverview = useCallback(() => {
    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    if (bridge && typeof bridge.pshubGetSaveOverviewJson === 'function') {
      try {
        setSaveOverview(parsePspSaveOverviewJson(bridge.pshubGetSaveOverviewJson()));
      } catch {
        // ignore
      }
    }
  }, []);

  useEffect(() => {
    refreshPpssppStatus();
    refreshSaveOverview();
    const onScanEvent = (e: Event) => {
      setIsScanning(false);
      const summary = parsePsHubScanEventJson((e as CustomEvent).detail);
      setLastScan(summary);
      if (summary.ok && summary.games.length > 0) {
        setGames((prev) => {
          const existingByUri = new Set(prev.map((g) => g.uri));
          const additions = summary.games.filter((g) => !existingByUri.has(g.uri));
          const merged = detectDuplicatePspGames([...prev, ...additions]).marked;
          savePsHubLibrary(merged);
          return merged;
        });
        setSelectedId((prev) => prev ?? summary.games[0]?.id ?? null);
        notify('Game Scanner', `${summary.totalScanned} game PSP ditemukan.`);
      } else if (summary.message) {
        notify('Game Scanner', summary.message);
      }
    };
    const onSaveEvent = (e: Event) => {
      try {
        const raw = (e as CustomEvent).detail;
        const parsed = (typeof raw === 'string' ? JSON.parse(raw) : raw) as {
          ok?: boolean;
          action?: string;
          message?: string;
        };
        if (parsed?.message) {
          notify(parsed.action === 'restore' ? 'Restore Save' : 'Backup Save', parsed.message);
        }
        if (parsed?.ok) refreshSaveOverview();
      } catch {
        // ignore
      }
    };
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);

    window.addEventListener('nexora:pshub-scan-event', onScanEvent as EventListener);
    window.addEventListener('nexora:pshub-save-event', onSaveEvent as EventListener);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('nexora:pshub-scan-event', onScanEvent as EventListener);
      window.removeEventListener('nexora:pshub-save-event', onSaveEvent as EventListener);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [refreshPpssppStatus, refreshSaveOverview, notify]);

  // Real browser Gamepad API detection (no fake controllers)
  useEffect(() => {
    const syncPads = () => {
      if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') return;
      const pads = Array.from(navigator.getGamepads() || [])
        .filter((p): p is Gamepad => Boolean(p && p.connected))
        .map((p) => p.id);
      setConnectedGamepads(pads);
    };
    syncPads();
    window.addEventListener('gamepadconnected', syncPads);
    window.addEventListener('gamepaddisconnected', syncPads);
    return () => {
      window.removeEventListener('gamepadconnected', syncPads);
      window.removeEventListener('gamepaddisconnected', syncPads);
    };
  }, []);

  // Honest UI FPS meter & clock
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let rafId = 0;
    const tick = (now: number) => {
      frames += 1;
      if (now - last >= 1000) {
        setUiFps(Math.min(120, Math.round((frames * 1000) / (now - last))));
        frames = 0;
        last = now;
        setClockText(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, []);

  // Active game session timer for overlay
  useEffect(() => {
    if (!sessionStartMs) return;
    const id = window.setInterval(() => {
      setSessionElapsedSec(Math.floor((Date.now() - sessionStartMs) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [sessionStartMs]);

  // Persist library & settings
  useEffect(() => {
    savePsHubLibrary(games);
  }, [games]);

  useEffect(() => {
    savePpssppSettings(settings);
  }, [settings]);

  // Real System Monitor telemetry (Android native bridge first; honest browser fallback)
  const refreshSystemTelemetry = useCallback(async () => {
    try {
      const sample = await sampleGameBoosterTelemetry({
        uiFps,
        batteryFallback: { percent: batteryPercent, charging: batteryCharging },
      });
      setSystemTelemetry(sample);
    } catch {
      // ignore
    }
    const nativeStorage = getNativeAndroidStorageSummary();
    setStorageSummary(nativeStorage);
    if (!nativeStorage && typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number' && typeof est.quota === 'number' && est.quota > 0) {
          setBrowserStorageEstimate({ usageBytes: est.usage, quotaBytes: est.quota });
        }
      } catch {
        // ignore
      }
    }
  }, [uiFps, batteryPercent, batteryCharging]);

  useEffect(() => {
    void refreshSystemTelemetry();
    const id = window.setInterval(() => {
      void refreshSystemTelemetry();
    }, 5000);
    return () => window.clearInterval(id);
  }, [refreshSystemTelemetry]);

  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedId) ?? games[0] ?? null,
    [games, selectedId]
  );

  // Most recently played game (or selected game) for Hero card
  const heroGame = useMemo(() => {
    if (selectedId) {
      const picked = games.find((g) => g.id === selectedId);
      if (picked) return picked;
    }
    const played = [...games]
      .filter((g) => g.lastPlayedAtMs !== null)
      .sort((a, b) => (b.lastPlayedAtMs ?? 0) - (a.lastPlayedAtMs ?? 0));
    return played[0] ?? games[0] ?? null;
  }, [games, selectedId]);

  const detailGame = useMemo(
    () => (detailGameId ? games.find((g) => g.id === detailGameId) ?? null : null),
    [games, detailGameId]
  );

  const filteredGames = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return games
      .filter((g) => {
        if (tab === 'favorites' || libraryFilter === 'favorites') return g.isFavorite;
        if (tab === 'recent' || libraryFilter === 'recent') return g.lastPlayedAtMs !== null;
        if (libraryFilter === 'installed') return g.isInstalled;
        return true;
      })
      .filter((g) =>
        q
          ? g.title.toLowerCase().includes(q) || (g.gameId ?? '').toLowerCase().includes(q)
          : true
      )
      .sort((a, b) => {
        if (librarySort === 'recent') return (b.lastPlayedAtMs ?? 0) - (a.lastPlayedAtMs ?? 0);
        if (librarySort === 'playtime') return b.playtimeMinutes - a.playtimeMinutes;
        if (librarySort === 'size') return b.sizeBytes - a.sizeBytes;
        return a.title.localeCompare(b.title);
      });
  }, [games, tab, libraryFilter, librarySort, searchQuery]);

  // Keyboard arrow horizontal navigation & Enter launch
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (tab !== 'home' || filteredGames.length === 0) return;
      const idx = filteredGames.findIndex((g) => g.id === activeGame?.id);
      if (e.key === 'ArrowRight') {
        const next = filteredGames[(idx + 1) % filteredGames.length];
        setSelectedId(next.id);
      } else if (e.key === 'ArrowLeft') {
        const prev = filteredGames[(idx - 1 + filteredGames.length) % filteredGames.length];
        setSelectedId(prev.id);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tab, filteredGames, activeGame?.id]);

  const handleToggleFavorite = (id: string) => {
    setGames((prev) =>
      prev.map((g) => (g.id === id ? { ...g, isFavorite: !g.isFavorite } : g))
    );
  };

  const handlePickSafFolder = () => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubOpenSafFolderPicker === 'function') {
      setIsScanning(true);
      const ok = bridge.pshubOpenSafFolderPicker();
      if (!ok) {
        setIsScanning(false);
        notify('Game Scanner', 'Tidak dapat membuka pemilih folder SAF.');
      }
      return;
    }
    setTab('scanner');
    notify(
      'Mode Pratinjau Web',
      'Gunakan tombol "Scan File Lokal" di Game Scanner untuk menguji file .ISO/.CSO dari perangkat Anda.'
    );
  };

  const handleRescanSafFolder = () => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubRescanLastFolder === 'function') {
      setIsScanning(true);
      const started = bridge.pshubRescanLastFolder();
      if (!started) {
        setIsScanning(false);
        notify('Game Scanner', 'Belum ada folder SAF tersimpan. Pilih folder terlebih dahulu.');
      }
      return;
    }
    notify('Rescan Library', 'Rescan SAF otomatis tersedia pada APK Android.');
  };

  const handleBrowserFilesSelected = async (files: FileList) => {
    setIsScanning(true);
    const summary = await scanBrowserFilesForPspGames(files);
    setIsScanning(false);
    setLastScan(summary);
    if (summary.games.length > 0) {
      setGames((prev) => {
        const existing = new Set(prev.map((g) => g.fileName.toLowerCase()));
        const additions = summary.games.filter((g) => !existing.has(g.fileName.toLowerCase()));
        return detectDuplicatePspGames([...prev, ...additions]).marked;
      });
      setSelectedId((prev) => prev ?? summary.games[0].id);
      notify('Scan Selesai', `${summary.totalScanned} game terdeteksi (${summary.duplicateCount} duplikat).`);
    } else {
      notify('Scan Selesai', 'Tidak ada file .ISO, .CSO, .PBP, atau .ELF yang ditemukan.');
    }
  };

  const handleAddManualGame = (input: {
    title: string;
    gameId: string;
    format: PspGameFormat;
    uri: string;
    description: string;
    coverDataUrl: string | null;
  }) => {
    const entry: PspGameEntry = {
      id: `manual-${Date.now()}`,
      title: input.title,
      gameId: input.gameId || null,
      fileName: `${input.title}.${input.format.toLowerCase()}`,
      uri: input.uri,
      format: input.format,
      platform: 'PSP',
      sizeBytes: 0,
      description:
        input.description || 'Entri game PSP manual milik pengguna. Jalankan melalui PPSSPP resmi.',
      coverDataUrl: input.coverDataUrl,
      accentHue: hashAccentHue(input.title),
      isFavorite: false,
      isInstalled: Boolean(input.uri),
      isDuplicate: false,
      playtimeMinutes: 0,
      lastPlayedAtMs: null,
      addedAtMs: Date.now(),
      sourceKind: 'manual',
    };
    setGames((prev) => detectDuplicatePspGames([entry, ...prev]).marked);
    setSelectedId(entry.id);
    notify('Library Diperbarui', `"${entry.title}" ditambahkan.`);
  };

  const handleLaunchGame = (game: PspGameEntry) => {
    setLaunchingGame(game);
    const bridge = window.NexoraAndroidBridge;

    window.setTimeout(() => {
      if (bridge && typeof bridge.pshubLaunchGameUriJson === 'function') {
        try {
          const res = JSON.parse(
            bridge.pshubLaunchGameUriJson(game.uri, game.title)
          ) as { ok?: boolean; message?: string; reason?: string };
          setLaunchingGame(null);
          if (res.ok) {
            setGames((prev) =>
              prev.map((g) =>
                g.id === game.id
                  ? { ...g, lastPlayedAtMs: Date.now(), playtimeMinutes: g.playtimeMinutes + 1 }
                  : g
              )
            );
            setSessionStartMs(Date.now());
            setOverlayOpen(true);
            notify('Emulator Terintegrasi', res.message || `Membuka ${game.title}...`);
          } else {
            setTab('settings');
            notify(
              'CORE NOT AVAILABLE',
              res.message ||
                ppssppStatus.technicalError ||
                'Jalankan workflow GitHub Actions "NEXORA PSP Emulator Build" untuk mengompilasi libppsspp_jni.so.'
            );
          }
          return;
        } catch {
          // fall through
        }
      }
      setLaunchingGame(null);
      setTab('settings');
      notify(
        'CORE NOT AVAILABLE',
        ppssppStatus.technicalError ||
          `Peluncuran "${game.title}" membutuhkan APK Android hasil build GitHub Actions 'NEXORA PSP Emulator Build' dengan libppsspp_jni.so. Tidak ada emulator palsu yang dijalankan di WebView.`
      );
    }, 500);
  };

  const handleChangeSettings = (patch: Partial<PpssppSettingsConfig>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  };

  const handleApplyPreset = (preset: PpssppPresetId) => {
    const patch = PPSSPP_PRESETS[preset].patch;
    setSettings((prev) => ({ ...prev, ...patch }));
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubApplyPresetJson === 'function') {
      try {
        bridge.pshubApplyPresetJson(preset);
      } catch {
        // ignore
      }
    }
    notify('Preset PPSSPP', `${PPSSPP_PRESETS[preset].label} diterapkan ke ppsspp.ini.`);
  };

  const handleOpenOfficialInstall = (_preferPlayStore: boolean) => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubOpenOfficialInstall === 'function') {
      bridge.pshubOpenOfficialInstall(false);
    } else {
      notify(
        'Source Resmi PPSSPP (GPL-2.0-or-later)',
        'Repository resmi: https://github.com/hrydgard/ppsspp (di-pin ke tag v1.18.1 pada skrip build CI).'
      );
    }
  };

  const handleBackupSaves = () => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubRequestBackupSaf === 'function') {
      bridge.pshubRequestBackupSaf();
      return;
    }
    // Web preview fallback: backup metadata konfigurasi & library (bukan save state biner).
    const payload = JSON.stringify(
      {
        schema: 'nexora-pshub-backup-meta-v1',
        exportedAt: new Date().toISOString(),
        settings,
        controllerProfile,
        libraryCount: games.length,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'nexora-psp-config-backup.json';
    a.click();
    URL.revokeObjectURL(url);
    notify(
      'Backup Konfigurasi (Web)',
      'Konfigurasi diekspor. Backup penuh Save State & SAVEDATA (.zip) berjalan melalui SAF di APK Android.'
    );
  };

  const handleRestoreSaves = () => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubRequestRestoreSaf === 'function') {
      bridge.pshubRequestRestoreSaf();
      return;
    }
    notify(
      'Restore Save (Android SAF)',
      'Pemulihan arsip backup ZIP save data PSP tersedia pada APK Android melalui pemilih dokumen SAF.'
    );
  };

  const handleDeleteSaveState = (fileName: string) => {
    const bridge = window.NexoraAndroidBridge;
    if (bridge && typeof bridge.pshubDeleteSaveState === 'function') {
      if (bridge.pshubDeleteSaveState(fileName)) {
        refreshSaveOverview();
        notify('Save Manager', `${fileName} dihapus.`);
      }
    }
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleActivateBooster = useCallback(async () => {
    const modeMeta =
      PSP_BOOSTER_MODES.find((m) => m.id === boosterMode) ?? PSP_BOOSTER_MODES[2];
    setBoosterExecution({
      status: 'activating',
      message: `Mengaktifkan mode ${modeMeta.label}...`,
      steps: [],
      lastActivatedAtMs: null,
    });

    const bridge = typeof window !== 'undefined' ? window.NexoraAndroidBridge : undefined;
    const steps: Array<{ label: string; ok: boolean; detail: string }> = [];

    // 1. Apply real PPSSPP config patch for the chosen booster mode
    try {
      const mergedSettings: PpssppSettingsConfig = {
        ...settings,
        ...modeMeta.settingsPatch,
      };
      setSettings(mergedSettings);
      if (bridge && typeof bridge.pshubSaveSettingsJson === 'function') {
        bridge.pshubSaveSettingsJson(JSON.stringify(mergedSettings));
      } else if (bridge && typeof bridge.pshubApplyPresetJson === 'function') {
        bridge.pshubApplyPresetJson(modeMeta.presetId);
      }
      steps.push({
        label: 'Konfigurasi Emulator',
        ok: true,
        detail: `Mode ${modeMeta.label} diterapkan ke ppsspp.ini (Res ${mergedSettings.renderingResolution}x, Hardware Transform ${mergedSettings.hardwareTransform ? 'ON' : 'OFF'}, VSync ${mergedSettings.vsyncEnabled ? 'ON' : 'OFF'}).`,
      });
    } catch {
      steps.push({
        label: 'Konfigurasi Emulator',
        ok: false,
        detail: 'Gagal menulis konfigurasi ppsspp.ini.',
      });
    }

    // 2. Run genuine Android internal memory optimization when available (never fake RAM clearing)
    if (bridge && typeof bridge.optimizeNexoraMemoryJson === 'function') {
      try {
        const raw = bridge.optimizeNexoraMemoryJson();
        const parsed = JSON.parse(raw) as {
          ok?: boolean;
          freedHintBytes?: number;
          message?: string;
        };
        const deltaText =
          typeof parsed.freedHintBytes === 'number' && parsed.freedHintBytes > 0
            ? ` (Delta bebas: ${formatBytesMb(parsed.freedHintBytes)})`
            : '';
        steps.push({
          label: 'Optimasi Memori Internal',
          ok: parsed.ok !== false,
          detail:
            (parsed.message || 'Cache internal NEXORA dibersihkan secara aman.') + deltaText,
        });
      } catch {
        steps.push({
          label: 'Optimasi Memori Internal',
          ok: false,
          detail: 'Bridge optimasi memori mengembalikan error.',
        });
      }
    } else {
      steps.push({
        label: 'Pembersihan RAM',
        ok: false,
        detail:
          'Tidak didukung pada mode Web Preview / browser. Di APK Android, hanya cache internal NEXORA yang dibersihkan secara aman (tanpa mengklaim menutup RAM aplikasi lain).',
      });
    }

    // 3. Re-sample real telemetry & core state
    await refreshSystemTelemetry();
    refreshPpssppStatus();
    steps.push({
      label: 'Cek Backend & Core',
      ok: ppssppStatus.coreAvailable,
      detail: ppssppStatus.coreAvailable
        ? `PPSSPP Core siap (${ppssppStatus.loadedAbi ?? ppssppStatus.deviceAbi ?? 'ARM'}).`
        : 'PSP Core belum tersedia di build ini — optimasi hanya berlaku untuk konfigurasi.',
    });

    const anyError = steps.some((s) => s.label === 'Konfigurasi Emulator' && !s.ok);
    const hasPartialLimit = steps.some((s) => !s.ok);
    const finalStatus = anyError ? 'error' : hasPartialLimit ? 'warning' : 'success';
    const summary = anyError
      ? `Gagal mengaktifkan mode ${modeMeta.label}.`
      : hasPartialLimit
        ? `Mode ${modeMeta.label} aktif (sebagian fitur sistem tidak tersedia pada perangkat/mode ini).`
        : `Booster ${modeMeta.label} berhasil diaktifkan.`;

    setBoosterExecution({
      status: finalStatus,
      message: summary,
      steps,
      lastActivatedAtMs: Date.now(),
    });
    notify('Game Booster', summary);
  }, [boosterMode, notify, ppssppStatus.coreAvailable, ppssppStatus.deviceAbi, ppssppStatus.loadedAbi, refreshPpssppStatus, refreshSystemTelemetry, settings]);

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  const openSettingsSection = (sec: 'emulator' | 'graphics' | 'display' | 'audio') => {
    setSettingsSection(sec);
    setTab('settings');
  };

  return (
    <div className="nexora-ps-shell relative flex flex-col md:flex-row h-full w-full overflow-hidden text-white select-none">
      {/* Dynamic Futuristic Backdrop & Subtle Particles */}
      <PsHubHeroBackdrop game={detailGame ?? heroGame} />

      {/* Left Sidebar Navigation (Desktop & Landscape Tablet) */}
      <aside className="nexora-ps-sidebar relative z-20 hidden md:flex flex-col shrink-0 w-52 lg:w-60 border-r p-3.5 justify-between gap-3 overflow-y-auto nexora-scrollbar">
        <div className="space-y-4">
          {/* Brand Lockup: NEXORA + PPSSPP */}
          <div className="flex items-center gap-3 px-1.5 pt-0.5">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#00D9FF] via-[#168BFF] to-[#7928FF] flex items-center justify-center shrink-0 shadow-[0_0_22px_rgba(22,139,255,0.48)]">
              <Gamepad2 className="w-6 h-6 text-white" />
            </div>
            <div className="min-w-0 leading-tight">
              <div className="text-base font-bold tracking-tight text-white truncate">
                PPSSPP
              </div>
              <div className="text-[11px] font-medium text-[#A8B5D8] truncate">
                NEXORA Game Emulator
              </div>
            </div>
          </div>

          {/* 6 Primary Navigation Items */}
          <nav className="space-y-1.5" aria-label="Navigasi utama">
            {PRIMARY_SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  title={item.titleHint}
                  className={`w-full flex items-center gap-3 rounded-2xl px-3.5 py-2.5 min-h-[44px] text-sm font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00D9FF] ${
                    active
                      ? 'nexora-ps-nav-active text-white'
                      : 'text-[#A8B5D8] hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Secondary Utility Links (preserves all existing features) */}
          <div className="pt-2 border-t border-white/10 space-y-1">
            {UTILITY_SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`w-full flex items-center gap-2.5 rounded-xl px-3 py-2 min-h-[38px] text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    active
                      ? 'bg-[#168BFF]/25 text-white border border-[#00D9FF]/45'
                      : 'text-[#A8B5D8]/85 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setOverlayOpen((v) => !v)}
              className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 min-h-[38px] text-xs font-medium text-[#A8B5D8]/85 hover:text-white hover:bg-white/5 cursor-pointer whitespace-nowrap"
            >
              <Layers className="w-3.5 h-3.5 shrink-0 text-[#00D9FF]" />
              <span>Overlay</span>
            </button>
          </div>
        </div>

        {/* Bottom Booster Promo Card + Quiet Brand Footer */}
        <div className="space-y-2.5">
          <div className="nexora-ps-promo rounded-2xl p-3.5 text-center space-y-2.5">
            <div className="flex items-center justify-center gap-2">
              <Rocket className="w-6 h-6 text-[#00D9FF] shrink-0" />
              <span className="text-xs font-bold text-white leading-tight text-left">
                Game Lancar Tanpa Lag!
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setTab('home');
                void handleActivateBooster();
              }}
              className="nexora-ps-cta w-full rounded-xl py-2 px-3 text-xs font-bold text-white cursor-pointer"
            >
              Aktifkan Booster
            </button>
          </div>
          <div className="text-[10.5px] text-[#A8B5D8]/75 px-1 flex items-center justify-between gap-1 tabular-nums">
            <span className="truncate">NEXORA · PPSSPP {PPSSPP_PINNED_VERSION}</span>
            <span className="shrink-0">{clockText}</span>
          </div>
        </div>
      </aside>

      {/* Right Content Column (Header + Scrollable Workspace + Mobile Nav) */}
      <div className="relative z-10 flex flex-1 min-w-0 min-h-0 flex-col">
        {/* Clean Glass Top Header */}
        <header className="shrink-0 h-14 px-3 sm:px-5 border-b border-[#168BFF]/15 bg-[#050B25]/55 backdrop-blur-xl flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="md:hidden w-8 h-8 rounded-xl bg-gradient-to-br from-[#00D9FF] via-[#168BFF] to-[#7928FF] flex items-center justify-center shrink-0">
              <Gamepad2 className="w-4 h-4 text-white" />
            </span>
            <button
              type="button"
              onClick={() => setTab('diagnostics')}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                ppssppStatus.coreAvailable
                  ? 'border-[#00E69A]/45 bg-[#00E69A]/12 text-[#00E69A] hover:bg-[#00E69A]/20'
                  : 'border-amber-400/40 bg-amber-500/12 text-amber-200 hover:bg-amber-500/20'
              }`}
              title="Buka System Diagnostics"
            >
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">
                {ppssppStatus.coreAvailable ? 'Siap Digunakan' : 'Core Belum Tersedia'}
              </span>
            </button>
            <span className="hidden lg:inline text-xs font-medium text-[#A8B5D8] whitespace-nowrap truncate">
              NEXORA PLAYSTATION HUB
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {searchOpen ? (
              <div className="flex items-center gap-1.5 rounded-full border border-[#00D9FF]/50 bg-[#101A42]/90 px-3 py-1.5">
                <Search className="w-3.5 h-3.5 text-[#00D9FF]" />
                <input
                  type="text"
                  autoFocus
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari game..."
                  className="w-28 sm:w-40 bg-transparent text-xs text-white focus:outline-none placeholder:text-[#A8B5D8]/70"
                />
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchOpen(false);
                  }}
                  aria-label="Tutup pencarian"
                  className="cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 text-[#A8B5D8]" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSearchOpen(true)}
                aria-label="Cari Game"
                className="w-9 h-9 rounded-full border border-[#168BFF]/25 bg-[#101A42]/70 hover:bg-[#168BFF]/25 flex items-center justify-center text-[#A8B5D8] hover:text-white cursor-pointer transition-colors"
              >
                <Search className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => setTab('controller')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-[#168BFF]/25 bg-[#101A42]/70 hover:bg-[#168BFF]/20 px-3 py-1.5 text-xs font-medium text-[#A8B5D8] hover:text-white cursor-pointer whitespace-nowrap"
              title="Pengaturan Controller"
            >
              <Gamepad2 className="w-3.5 h-3.5 text-[#00D9FF]" />
              <span>
                {connectedGamepads.length > 0
                  ? `${connectedGamepads.length} Pad`
                  : 'Kontrol'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => openSettingsSection('emulator')}
              aria-label="Informasi PPSSPP"
              className="w-9 h-9 rounded-full border border-[#168BFF]/25 bg-[#101A42]/70 hover:bg-[#7928FF]/25 flex items-center justify-center text-[#A8B5D8] hover:text-white cursor-pointer transition-colors"
              title="Info Lisensi & Pengaturan"
            >
              <Info className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => (onOpenSettings ? onOpenSettings() : openSettingsSection('emulator'))}
              aria-label="Pengaturan NEXORA"
              className="hidden sm:flex w-9 h-9 rounded-full border border-[#7928FF]/40 bg-gradient-to-br from-[#168BFF]/45 to-[#7928FF]/55 items-center justify-center text-white cursor-pointer"
            >
              <User className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 lg:p-5 space-y-4 nexora-scrollbar pb-20 md:pb-5">
          {tab === 'home' && (
            <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_316px] gap-4 items-start animate-nexora-ps-page">
              {/* Left Primary Column: Hero + Quick Actions + Game Populer */}
              <div className="space-y-4 min-w-0">
                {/* HERO GAME SECTION */}
                <section className="nexora-ps-glass relative overflow-hidden rounded-3xl min-h-[210px] sm:min-h-[238px] flex flex-col justify-between p-4 sm:p-6">
                  {heroGame?.coverDataUrl && (
                    <>
                      <img
                        src={heroGame.coverDataUrl}
                        alt={heroGame.title}
                        decoding="async"
                        referrerPolicy="no-referrer"
                        className="pointer-events-none absolute inset-0 w-full h-full object-cover object-center opacity-55 transition-transform duration-500"
                      />
                      <div
                        className="pointer-events-none absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(90deg, rgba(5,11,37,0.92) 0%, rgba(5,11,37,0.68) 48%, rgba(5,11,37,0.22) 100%), linear-gradient(180deg, rgba(5,11,37,0.2) 0%, rgba(5,11,37,0.88) 100%)',
                        }}
                      />
                    </>
                  )}
                  {!heroGame?.coverDataUrl && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{
                        background:
                          'radial-gradient(60% 90% at 82% 40%, rgba(121,40,255,0.34), transparent 62%), radial-gradient(50% 80% at 20% 25%, rgba(22,139,255,0.32), transparent 62%), linear-gradient(145deg, rgba(16,26,66,0.92) 0%, rgba(5,11,37,0.94) 100%)',
                      }}
                    />
                  )}

                  {heroGame ? (
                    <div className="relative z-10 flex flex-col justify-between h-full gap-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#00D9FF] tracking-wide">
                          {heroGame.platform} · {heroGame.format}
                          {heroGame.gameId ? ` · ${heroGame.gameId}` : ''}
                        </span>
                        <span className="text-[11px] font-mono text-[#A8B5D8] tabular-nums">
                          {formatFileSizeBytes(heroGame.sizeBytes)}
                          {heroGame.playtimeMinutes > 0
                            ? ` · ${formatPlaytimeMinutes(heroGame.playtimeMinutes)}`
                            : ''}
                        </span>
                      </div>

                      <div className="flex items-end justify-between gap-4">
                        <div className="space-y-3 min-w-0 max-w-lg">
                          <h1 className="text-2xl sm:text-3xl lg:text-4xl font-bold tracking-tight text-white leading-tight drop-shadow-[0_4px_16px_rgba(0,0,0,0.65)] line-clamp-2">
                            {heroGame.title}
                          </h1>

                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => handleLaunchGame(heroGame)}
                              className="inline-flex items-center gap-3 rounded-full bg-white/12 hover:bg-white/20 backdrop-blur-md border border-white/25 pl-1.5 pr-5 py-1.5 text-left transition-all active:scale-95 cursor-pointer shadow-[0_0_24px_rgba(22,139,255,0.35)]"
                            >
                              <span className="w-10 h-10 rounded-full bg-gradient-to-br from-[#00D9FF] to-[#168BFF] flex items-center justify-center shrink-0">
                                <Play className="w-4 h-4 fill-white text-white ml-0.5" />
                              </span>
                              <span className="leading-tight">
                                <span className="block text-sm font-bold text-white whitespace-nowrap">
                                  {heroGame.lastPlayedAtMs ? 'Lanjutkan Permainan' : 'Play'}
                                </span>
                                <span className="block text-[11px] text-[#A8B5D8] whitespace-nowrap">
                                  {heroGame.lastPlayedAtMs
                                    ? formatLastPlayed(heroGame.lastPlayedAtMs)
                                    : 'Siap dimainkan'}
                                </span>
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => handleToggleFavorite(heroGame.id)}
                              aria-label="Favorit"
                              className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                                heroGame.isFavorite
                                  ? 'border-rose-400/70 bg-rose-500/25 text-rose-200'
                                  : 'border-white/20 bg-white/5 hover:bg-white/15 text-white'
                              }`}
                            >
                              <Heart
                                className={`w-4 h-4 ${heroGame.isFavorite ? 'fill-rose-300' : ''}`}
                              />
                            </button>
                          </div>
                        </div>

                        {games.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const idx = games.findIndex((g) => g.id === heroGame.id);
                              const next = games[(idx + 1) % games.length];
                              if (next) setSelectedId(next.id);
                            }}
                            aria-label="Game berikutnya"
                            className="w-10 h-10 rounded-full bg-[#050B25]/70 border border-white/25 hover:border-[#00D9FF] flex items-center justify-center text-white shrink-0 cursor-pointer transition-colors"
                          >
                            <ChevronRight className="w-5 h-5" />
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="relative z-10 flex flex-col sm:flex-row items-center sm:items-center gap-5 my-auto">
                      <PsHubEmptyHeroIllustration />
                      <div className="space-y-2.5 text-center sm:text-left">
                        <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                          Mulai Koleksi PSP Anda
                        </h1>
                        <p className="text-xs sm:text-sm text-[#A8B5D8] max-w-md leading-relaxed">
                          Pilih folder berisi file game <strong>.ISO</strong>, <strong>.CSO</strong>, atau <strong>.PBP</strong> milik Anda melalui SAF untuk langsung dijalankan dengan PPSSPP.
                        </p>
                        <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={handlePickSafFolder}
                            className="nexora-ps-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 min-h-[42px] text-xs font-bold text-white cursor-pointer"
                          >
                            <FolderOpen className="w-4 h-4" />
                            <span>Pilih Game</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setTab('scanner')}
                            className="rounded-xl border border-[#168BFF]/40 bg-[#101A42]/80 hover:bg-[#168BFF]/20 px-4 py-2.5 min-h-[42px] text-xs font-semibold text-white cursor-pointer transition-colors"
                          >
                            Scan Manual
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </section>

                {/* QUICK ACTION PANEL (4 Shortcut Cards) */}
                <PspQuickActionsGrid
                  onOpenGame={() => (games.length > 0 ? setTab('library') : handlePickSafFolder())}
                  onOpenGraphics={() => openSettingsSection('graphics')}
                  onOpenDisplay={() => openSettingsSection('display')}
                  onOpenControls={() => setTab('controller')}
                />

                {/* GAME POPULER (Horizontal Real User Library) */}
                <section className="nexora-ps-glass rounded-3xl p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-sm font-bold text-white flex items-center gap-2">
                      <Flame className="w-4 h-4 text-[#FF6B4A]" />
                      <span>Game Populer</span>
                      <span className="text-xs font-normal text-[#A8B5D8] tabular-nums">
                        · Game Library ({filteredGames.length})
                      </span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setTab('library')}
                      className="text-xs font-semibold text-[#00D9FF] hover:text-white inline-flex items-center gap-0.5 cursor-pointer whitespace-nowrap"
                    >
                      Lihat Semua <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {games.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-[#168BFF]/35 bg-[#050B25]/55 px-4 py-7 text-center space-y-2">
                      <p className="text-xs text-[#A8B5D8]">
                        Daftar game diambil langsung dari folder penyimpanan yang Anda pilih (tanpa game dummy).
                      </p>
                      <button
                        type="button"
                        onClick={handlePickSafFolder}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[#168BFF]/20 hover:bg-[#168BFF]/35 border border-[#00D9FF]/35 px-4 py-2 text-xs font-semibold text-white cursor-pointer"
                      >
                        <FolderOpen className="w-3.5 h-3.5 text-[#00D9FF]" />
                        Pilih Folder Game (SAF)
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      {games.length > 3 && (
                        <button
                          type="button"
                          onClick={() => scrollCarousel(-1)}
                          aria-label="Scroll kiri"
                          className="hidden sm:flex absolute left-1 top-[40%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-[#050B25]/85 border border-white/20 items-center justify-center text-white hover:border-[#00D9FF] cursor-pointer"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </button>
                      )}
                      <div
                        ref={carouselRef}
                        className="flex gap-3 overflow-x-auto pb-1.5 px-0.5 scroll-smooth snap-x nexora-scrollbar"
                      >
                        {games.slice(0, 12).map((g) => (
                          <div key={g.id} className="snap-start w-44 sm:w-48 shrink-0 space-y-2">
                            <PsHubCoverTile
                              game={g}
                              aspect="landscape"
                              selected={g.id === heroGame?.id}
                              onClick={() => setSelectedId(g.id)}
                            />
                            <div className="flex items-center justify-between gap-2 px-0.5">
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-white truncate">
                                  {g.title}
                                </div>
                                <div className="text-[10.5px] text-[#A8B5D8] truncate">
                                  {formatLastPlayed(g.lastPlayedAtMs)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleLaunchGame(g)}
                                aria-label={`Mainkan ${g.title}`}
                                className="w-8 h-8 rounded-full bg-[#168BFF]/25 hover:bg-[#7928FF] border border-[#00D9FF]/35 flex items-center justify-center text-white shrink-0 cursor-pointer transition-colors"
                              >
                                <Play className="w-3.5 h-3.5 fill-white ml-0.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                      {games.length > 3 && (
                        <button
                          type="button"
                          onClick={() => scrollCarousel(1)}
                          aria-label="Scroll kanan"
                          className="hidden sm:flex absolute right-1 top-[40%] -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-[#050B25]/85 border border-white/20 items-center justify-center text-white hover:border-[#00D9FF] cursor-pointer"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </section>

                {/* Compact Quick Menu & Controller Tips strip (keeps existing quick preferences) */}
                <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="nexora-ps-glass rounded-2xl p-3.5 space-y-2.5">
                    <div className="text-xs font-bold text-white">Quick Menu</div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['touch', 'Touch', Hand],
                          ['gamepad', 'Gamepad', Gamepad2],
                          ['keyboard', 'Keyboard', Keyboard],
                        ] as Array<[PsInputMode, string, typeof Hand]>
                      ).map(([mode, label, Icon]) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => {
                            handleChangeSettings({ preferredInputMode: mode });
                            notify('Input Mode', `${label} dipilih sebagai preferensi.`);
                          }}
                          className={`rounded-xl border py-2 px-1.5 min-h-[42px] flex items-center justify-center gap-1.5 text-[11px] font-semibold transition-all cursor-pointer ${
                            settings.preferredInputMode === mode
                              ? 'nexora-ps-nav-active text-white'
                              : 'border-white/10 bg-[#050B25]/70 text-[#A8B5D8] hover:text-white hover:border-[#168BFF]/45'
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5 shrink-0" />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="nexora-ps-glass rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold text-white">Controller Tips</div>
                      <p className="text-[11px] text-[#A8B5D8] leading-snug">
                        Gunakan panah <strong>← / →</strong> untuk memilih game, atau buka{' '}
                        <button
                          type="button"
                          onClick={() => onLaunchApp?.('keymapper')}
                          className="text-[#00D9FF] hover:underline font-semibold cursor-pointer"
                        >
                          NEXORA KEYMAPPER
                        </button>{' '}
                        untuk pemetaan keyboard.
                      </p>
                    </div>
                    <Gamepad2 className="w-8 h-8 text-[#00D9FF]/80 shrink-0" />
                  </div>
                </section>
              </div>

              {/* Right Column: Game Booster Panel + System Monitor */}
              <div className="space-y-4 w-full">
                <PspGameBoosterPanel
                  mode={boosterMode}
                  execution={boosterExecution}
                  onSelectMode={(nextMode) => {
                    setBoosterMode(nextMode);
                    const meta = PSP_BOOSTER_MODES.find((m) => m.id === nextMode);
                    if (meta) {
                      setSettings((prev) => ({ ...prev, ...meta.settingsPatch }));
                    }
                  }}
                  onActivateBooster={() => void handleActivateBooster()}
                />

                <PspSystemMonitorCard
                  ppssppStatus={ppssppStatus}
                  telemetry={systemTelemetry}
                  storageSummary={storageSummary}
                  browserStorageEstimate={browserStorageEstimate}
                  activeBackend={settings.renderingBackend}
                  isNativeBridgeAvailable={isNativeBridgeAvailable}
                  onOpenDiagnostics={() => setTab('diagnostics')}
                />
              </div>
            </div>
          )}

          {(tab === 'library' || tab === 'favorites' || tab === 'recent') && (
            <div className="space-y-4 animate-nexora-ps-page">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-white">
                    {tab === 'favorites'
                      ? 'Favorit (Favorites)'
                      : tab === 'recent'
                        ? 'Riwayat (Recently Played)'
                        : 'Game Saya (Game Library)'}
                  </h2>
                  <p className="text-xs text-[#A8B5D8]">
                    {filteredGames.length} game ditemukan dari penyimpanan pengguna
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {/* Search input inline */}
                  <div className="flex items-center gap-1.5 rounded-xl bg-[#050B25]/80 border border-[#168BFF]/30 px-2.5 py-1.5 min-h-[40px]">
                    <Search className="w-3.5 h-3.5 text-[#00D9FF]" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Cari game..."
                      className="w-32 sm:w-40 bg-transparent text-xs text-white focus:outline-none placeholder:text-[#A8B5D8]/70"
                    />
                  </div>
                  {tab === 'library' && (
                    <select
                      value={libraryFilter}
                      onChange={(e) => setLibraryFilter(e.target.value as LibraryFilter)}
                      className="rounded-xl bg-[#050B25] border border-[#168BFF]/30 px-2.5 py-2 min-h-[40px] text-xs text-white"
                    >
                      <option value="all">Semua</option>
                      <option value="psp">PSP Collection</option>
                      <option value="installed">Installed</option>
                      <option value="favorites">Favorit</option>
                      <option value="recent">Riwayat</option>
                    </select>
                  )}
                  <select
                    value={librarySort}
                    onChange={(e) => setLibrarySort(e.target.value as LibrarySort)}
                    className="rounded-xl bg-[#050B25] border border-[#168BFF]/30 px-2.5 py-2 min-h-[40px] text-xs text-white"
                  >
                    <option value="title">Urut: Judul</option>
                    <option value="recent">Urut: Terakhir</option>
                    <option value="playtime">Urut: Waktu Main</option>
                    <option value="size">Urut: Ukuran</option>
                  </select>
                  <div className="flex rounded-xl border border-[#168BFF]/30 bg-[#050B25]/80 p-1">
                    <button
                      type="button"
                      onClick={() => setLibraryViewMode('grid')}
                      aria-label="Tampilan Grid"
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        libraryViewMode === 'grid'
                          ? 'bg-[#168BFF] text-white'
                          : 'text-[#A8B5D8] hover:text-white'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setLibraryViewMode('list')}
                      aria-label="Tampilan List"
                      className={`p-1.5 rounded-lg cursor-pointer ${
                        libraryViewMode === 'list'
                          ? 'bg-[#168BFF] text-white'
                          : 'text-[#A8B5D8] hover:text-white'
                      }`}
                    >
                      <List className="w-4 h-4" />
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleRescanSafFolder}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[#168BFF]/35 bg-[#101A42]/80 hover:bg-[#168BFF]/25 px-3 py-2 min-h-[40px] text-xs font-semibold text-white cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Rescan
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('scanner')}
                    className="nexora-ps-cta rounded-xl px-3.5 py-2 min-h-[40px] text-xs font-bold text-white cursor-pointer"
                  >
                    Pilih Folder
                  </button>
                </div>
              </div>

              {filteredGames.length === 0 ? (
                <div className="nexora-ps-glass rounded-3xl p-10 text-center space-y-3 border-dashed border-[#168BFF]/35">
                  <Disc3 className="w-10 h-10 mx-auto text-[#00D9FF]/80" />
                  <div className="text-sm font-bold text-white">Belum Ada Game</div>
                  <p className="text-xs text-[#A8B5D8] max-w-md mx-auto leading-relaxed">
                    Pilih folder berisi file <strong>.ISO</strong>, <strong>.CSO</strong>, atau <strong>.PBP</strong> milik Anda melalui <strong>Pilih Folder</strong>.
                  </p>
                  <button
                    type="button"
                    onClick={handlePickSafFolder}
                    className="nexora-ps-cta inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <FolderOpen className="w-4 h-4" /> Pilih Folder Game (SAF)
                  </button>
                </div>
              ) : libraryViewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {filteredGames.map((g) => (
                    <div
                      key={g.id}
                      className="nexora-ps-glass nexora-ps-card-interactive rounded-2xl p-2.5 space-y-2 flex flex-col"
                    >
                      <div className="flex justify-center">
                        <PsHubCoverTile
                          game={g}
                          selected={g.id === heroGame?.id}
                          onClick={() => {
                            setSelectedId(g.id);
                            setDetailGameId(g.id);
                          }}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5 px-0.5">
                        <div className="text-xs font-bold text-white truncate">{g.title}</div>
                        <div className="text-[10.5px] text-[#A8B5D8] truncate">
                          {g.gameId || g.format} · {formatLastPlayed(g.lastPlayedAtMs)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLaunchGame(g)}
                          className="flex-1 nexora-ps-cta rounded-xl py-2 min-h-[38px] text-[11px] font-bold text-white cursor-pointer"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(g.id)}
                          className="w-9 h-9 rounded-xl border border-white/15 hover:bg-white/10 flex items-center justify-center cursor-pointer"
                          aria-label="Favorit"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              g.isFavorite ? 'fill-rose-400 text-rose-400' : 'text-[#A8B5D8]'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="nexora-ps-glass rounded-2xl divide-y divide-white/10 overflow-hidden">
                  {filteredGames.map((g) => (
                    <div
                      key={g.id}
                      className="flex items-center justify-between gap-3 p-3 hover:bg-white/5 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(g.id);
                          setDetailGameId(g.id);
                        }}
                        className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#168BFF]/35 to-[#7928FF]/40 flex items-center justify-center text-[10px] font-bold text-[#00D9FF] shrink-0">
                          {g.format}
                        </span>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white truncate">
                            {g.title}
                          </div>
                          <div className="text-[11px] text-[#A8B5D8] truncate tabular-nums">
                            {g.gameId || g.format} · {formatFileSizeBytes(g.sizeBytes)} · {formatLastPlayed(g.lastPlayedAtMs)}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(g.id)}
                          className="w-9 h-9 rounded-xl border border-white/15 hover:bg-white/10 flex items-center justify-center cursor-pointer"
                          aria-label="Favorit"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              g.isFavorite ? 'fill-rose-400 text-rose-400' : 'text-[#A8B5D8]'
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleLaunchGame(g)}
                          className="nexora-ps-cta inline-flex items-center gap-1.5 rounded-xl px-4 py-2 min-h-[38px] text-xs font-bold text-white cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5 fill-white" /> Play
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'scanner' && (
            <div className="animate-nexora-ps-page">
              <PsHubScannerPanel
                games={games}
                lastScan={lastScan}
                isScanning={isScanning}
                onPickSafFolder={handlePickSafFolder}
                onRescanSafFolder={handleRescanSafFolder}
                onBrowserFilesSelected={handleBrowserFilesSelected}
                onAddManualGame={handleAddManualGame}
                onRemoveGame={(id) => {
                  setGames((prev) => prev.filter((g) => g.id !== id));
                  if (selectedId === id) setSelectedId(null);
                }}
                onNotify={notify}
              />
            </div>
          )}

          {tab === 'saves' && (
            <div className="animate-nexora-ps-page">
              <PsHubSaveManagerPanel
                settings={settings}
                saveOverview={saveOverview}
                onChangeSettings={handleChangeSettings}
                onRefreshSaves={refreshSaveOverview}
                onDeleteSaveState={handleDeleteSaveState}
                onBackupSaves={handleBackupSaves}
                onRestoreSaves={handleRestoreSaves}
              />
            </div>
          )}

          {tab === 'controller' && (
            <div className="animate-nexora-ps-page">
              <PsHubControllerPanel
                profile={controllerProfile}
                connectedGamepads={connectedGamepads}
                onChangeProfile={(patch) =>
                  setControllerProfile((prev) => ({ ...prev, ...patch }))
                }
                onSaveProfile={() => {
                  savePsControllerProfile(controllerProfile);
                  notify('Controller Profile', `Profil "${controllerProfile.profileName}" disimpan.`);
                }}
                onLaunchApp={onLaunchApp}
              />
            </div>
          )}

          {tab === 'diagnostics' && (
            <div className="animate-nexora-ps-page">
              <PsHubDiagnosticsPanel
                ppssppStatus={ppssppStatus}
                activeBackend={settings.renderingBackend}
                isNativeBridgeAvailable={isNativeBridgeAvailable}
                busyAction={diagBusyAction}
                repairProgress={repairProgress}
                repairStageLabel={repairStageLabel}
                lastJniVerify={lastJniVerify}
                lastLaunchTest={lastLaunchTest}
                libraryGameCount={games.length}
                logs={diagLogs}
                onScanFiles={handleScanPpssppFiles}
                onRetryAndClearUi={handleRetryAndClearUi}
                onInstallCore={handleInstallPpssppCore}
                onRepairMissingFiles={handleRepairMissingFiles}
                onValidateCore={handleValidateCore}
                onVerifyJniLibrary={handleVerifyJniLibrary}
                onVerifyAssets={handleVerifyAssets}
                onRestartCore={handleRestartPspCore}
                onAutoRepair={handleAutoRepair}
                onClearLogs={() => setDiagLogs([])}
                onNotify={notify}
              />
            </div>
          )}

          {tab === 'settings' && (
            <div className="animate-nexora-ps-page">
              <PsHubSettingsPanel
                ppssppStatus={ppssppStatus}
                settings={settings}
                controllerProfile={controllerProfile}
                retryingCore={retryingCore}
                initialSection={settingsSection}
                onRetryCoreInit={handleRetryCoreInit}
                onChangeSettings={handleChangeSettings}
                onApplyPreset={handleApplyPreset}
                onOpenOfficialInstall={handleOpenOfficialInstall}
                onOpenPpssppApp={() => window.NexoraAndroidBridge?.pshubOpenPpssppSettings?.()}
                onOpenDiagnostics={() => setTab('diagnostics')}
                onNotify={notify}
              />
            </div>
          )}
        </main>

        {/* Mobile Portrait Bottom Navigation (compact, respects Android safe area) */}
        <nav
          className="md:hidden shrink-0 border-t border-[#168BFF]/20 bg-[#050B25]/95 backdrop-blur-xl px-1.5 py-1.5 flex items-center justify-around gap-0.5 nexora-safe-bottom-pad"
          aria-label="Navigasi seluler"
        >
          {PRIMARY_SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex flex-col items-center justify-center gap-0.5 rounded-xl px-1.5 py-1.5 min-w-[48px] min-h-[44px] text-[9.5px] font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-[#7928FF] to-[#168BFF] text-white'
                    : 'text-[#A8B5D8]'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span className="truncate max-w-[54px]">{item.label.split(' ')[0]}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Game Details Modal */}
      {detailGame && (
        <div className="fixed inset-0 z-50 bg-[#050B25]/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl nexora-ps-glass border border-[#168BFF]/35 bg-[#101A42]/95 p-5 sm:p-6 space-y-4 shadow-[0_0_50px_rgba(22,139,255,0.28)]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row gap-4 min-w-0">
                <PsHubCoverTile game={detailGame} size="lg" />
                <div className="space-y-2 min-w-0">
                  <div className="text-[11px] font-bold text-[#00D9FF] uppercase tracking-widest">
                    {detailGame.platform} · {detailGame.format}
                  </div>
                  <h2 className="text-2xl font-black text-white leading-tight">
                    {detailGame.title}
                  </h2>
                  <p className="text-xs text-[#A8B5D8] leading-relaxed">
                    {detailGame.description}
                  </p>
                  <div className="text-[11px] text-[#A8B5D8] space-y-0.5">
                    <div>Game ID: <span className="font-mono text-[#00D9FF]">{detailGame.gameId || 'Tidak terdeteksi'}</span></div>
                    <div>Ukuran: {formatFileSizeBytes(detailGame.sizeBytes)}</div>
                    <div>Total Playtime: {formatPlaytimeMinutes(detailGame.playtimeMinutes)}</div>
                    <div>Last Played: {formatLastPlayed(detailGame.lastPlayedAtMs)}</div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailGameId(null)}
                className="p-2 rounded-full border border-white/15 hover:bg-white/10 text-[#A8B5D8] hover:text-white shrink-0 min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                aria-label="Tutup detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setDetailGameId(null);
                  handleLaunchGame(detailGame);
                }}
                className="nexora-ps-cta inline-flex items-center gap-2 rounded-full px-6 py-2.5 min-h-[40px] text-xs font-black text-white cursor-pointer"
              >
                <Play className="w-3.5 h-3.5 fill-white" /> Play with PPSSPP
              </button>
              <button
                type="button"
                onClick={() => handleToggleFavorite(detailGame.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/[0.04] hover:bg-white/[0.08] px-4 py-2 min-h-[40px] text-xs font-semibold text-white cursor-pointer"
              >
                <Heart className={`w-3.5 h-3.5 ${detailGame.isFavorite ? 'fill-rose-400 text-rose-400' : ''}`} />
                {detailGame.isFavorite ? 'Favorited' : 'Favorite'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetailGameId(null);
                  setSettingsSection('graphics');
                  setTab('settings');
                }}
                className="rounded-full border border-[#168BFF]/40 bg-[#168BFF]/15 hover:bg-[#168BFF]/25 px-4 py-2 min-h-[40px] text-xs font-semibold text-white cursor-pointer"
              >
                Pengaturan Grafis
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smooth Launch Screen Animation */}
      {launchingGame && (
        <div className="fixed inset-0 z-[60] bg-[#050B25]/95 backdrop-blur-xl flex flex-col items-center justify-center gap-4">
          <div className="relative flex items-center justify-center">
            <div className="absolute w-24 h-24 rounded-full bg-gradient-to-tr from-[#7928FF]/40 to-[#00D9FF]/40 blur-xl" />
            <Disc3 className="relative w-16 h-16 text-[#00D9FF] animate-spin" />
          </div>
          <div className="text-lg font-black text-white">{launchingGame.title}</div>
          <div className="text-xs text-[#A8B5D8]">Menyiapkan core native PPSSPP terintegrasi...</div>
        </div>
      )}

      {/* In-App Gaming Overlay */}
      {overlayOpen && (
        <div className="fixed right-4 top-16 z-50 w-64 rounded-2xl nexora-ps-glass border border-[#168BFF]/45 bg-[#101A42]/95 backdrop-blur-xl p-3 space-y-2.5 shadow-[0_0_28px_rgba(121,40,255,0.35)] text-xs">
          <div className="flex items-center justify-between">
            <span className="font-black text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#00D9FF]" /> Hub Overlay
            </span>
            <button
              type="button"
              onClick={() => setOverlayOpen(false)}
              className="p-1 rounded hover:bg-white/10 text-[#A8B5D8] hover:text-white cursor-pointer"
              aria-label="Tutup Overlay"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
            <div className="rounded-lg bg-[#050B25]/70 border border-white/10 p-2">
              <div className="text-[#A8B5D8]">UI FPS</div>
              <div className="font-bold text-[#00E69A]">{uiFps ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg bg-[#050B25]/70 border border-white/10 p-2">
              <div className="text-[#A8B5D8]">Battery</div>
              <div className="font-bold text-[#00D9FF]">
                {batteryPercent !== null ? `${batteryPercent}%` : 'N/A'}
              </div>
            </div>
          </div>
          <div className="flex justify-between text-[11px] text-[#A8B5D8]">
            <span>Session Timer</span>
            <span className="font-mono font-bold text-white">{formatTimer(sessionElapsedSec)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSettingsSection('graphics');
                setTab('settings');
              }}
              className="rounded-lg border border-[#168BFF]/40 bg-[#168BFF]/15 hover:bg-[#168BFF]/25 py-1.5 min-h-[36px] font-semibold text-white cursor-pointer"
            >
              Quick Settings
            </button>
            <button
              type="button"
              onClick={() => {
                setSessionStartMs(null);
                setSessionElapsedSec(0);
                setOverlayOpen(false);
              }}
              className="rounded-lg border border-rose-400/45 bg-rose-600/25 hover:bg-rose-600/35 py-1.5 min-h-[36px] font-bold text-rose-100 cursor-pointer"
            >
              Exit Session
            </button>
          </div>
        </div>
      )}

      {/* Bottom Status Bar (Desktop subtle inline note removed — info already inside sidebar footer) */}
      <div className="sr-only">
        {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
        <span>{isOnline ? 'Online' : 'Offline'}</span>
      </div>
    </div>
  );
}
