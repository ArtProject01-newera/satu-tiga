import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  ChevronLeft,
  ChevronRight,
  Clock,
  Disc3,
  FolderOpen,
  Gamepad2,
  Hand,
  Heart,
  Home,
  Keyboard,
  Layers,
  Library,
  MonitorCog,
  Play,
  RefreshCw,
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
  PPSSPP_PRESETS,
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
  type PspDiagnosticLogEntry,
  type PspGameEntry,
  type PspJniVerifyResult,
  type PspLaunchTestResult,
  type PspGameFormat,
  type PspSaveOverview,
} from '../../utils/psHubEngine';
import { PsHubCoverTile, PsHubHeroBackdrop } from './pshub/PsHubArt';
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

const LEFT_RAIL_ITEMS: Array<{ id: HubNavTab; label: string; icon: typeof Disc3 }> = [
  { id: 'home', label: 'PSP Collection', icon: Disc3 },
  { id: 'library', label: 'Game Hub', icon: Library },
  { id: 'favorites', label: 'Favorites', icon: Star },
  { id: 'recent', label: 'Recently Played', icon: Clock },
  { id: 'scanner', label: 'Game Scanner', icon: FolderOpen },
  { id: 'saves', label: 'Save Manager', icon: Save },
  { id: 'controller', label: 'Controller', icon: Gamepad2 },
  { id: 'diagnostics', label: 'System Diagnostics', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings2 },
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

  const activeGame = useMemo(
    () => games.find((g) => g.id === selectedId) ?? games[0] ?? null,
    [games, selectedId]
  );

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

  const scrollCarousel = (dir: -1 | 1) => {
    carouselRef.current?.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <div className="relative flex flex-col h-full w-full overflow-hidden bg-[#040818] text-slate-100 select-none">
      {/* Dynamic Artwork Backdrop */}
      <PsHubHeroBackdrop game={detailGame ?? activeGame} />

      {/* Top Glass Header */}
      <header className="relative z-20 shrink-0 h-14 px-3 sm:px-4 border-b border-sky-400/20 bg-[#050b20]/70 backdrop-blur-xl flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 via-indigo-600 to-sky-400 flex items-center justify-center shrink-0 shadow-[0_0_16px_rgba(56,189,248,0.5)]">
            <Disc3 className="w-4 h-4 text-white" />
          </span>
          <div className="min-w-0 leading-tight">
            <div className="text-xs sm:text-[14px] font-black tracking-wide text-white truncate">
              NEXORA <span className="text-sky-300">PLAYSTATION HUB</span>
            </div>
            <div className="text-[10px] text-sky-200/70 truncate">
              Integrated PSP Emulator (PPSSPP GPL-2.0)
            </div>
          </div>
        </div>

        {/* Center Horizontal Pill Navigation */}
        <nav className="hidden lg:flex items-center gap-1 rounded-full border border-white/10 bg-black/35 p-1">
          {(
            [
              ['home', 'Home', Home],
              ['library', 'Library', Library],
              ['favorites', 'Favorites', Star],
              ['settings', 'Settings', Settings2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold transition-all ${
                tab === id
                  ? 'bg-gradient-to-r from-blue-600 to-sky-500 text-white shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                  : 'text-slate-300 hover:text-white hover:bg-white/5'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {label}
            </button>
          ))}
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {searchOpen ? (
            <div className="flex items-center gap-1 rounded-full border border-sky-400/45 bg-[#050b20]/95 px-2.5 py-1">
              <Search className="w-3.5 h-3.5 text-sky-300" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari game..."
                className="w-28 sm:w-36 bg-transparent text-xs text-white focus:outline-none"
              />
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchOpen(false);
                }}
                aria-label="Tutup pencarian"
              >
                <X className="w-3.5 h-3.5 text-slate-400" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search Games"
              className="w-8 h-8 rounded-full border border-white/15 bg-white/5 hover:bg-white/10 flex items-center justify-center text-slate-200"
            >
              <Search className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={() => setTab('controller')}
            className="hidden sm:inline-flex items-center gap-1.5 rounded-full border border-sky-400/35 bg-[#071434]/85 px-2.5 py-1 text-[10.5px] font-semibold text-sky-100"
          >
            <Gamepad2 className="w-3.5 h-3.5 text-sky-300" />
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                connectedGamepads.length > 0 ? 'bg-emerald-400' : 'bg-slate-400'
              }`}
            />
            {connectedGamepads.length > 0
              ? `${connectedGamepads.length} Connected`
              : 'No Gamepad'}
          </button>

          <button
            type="button"
            onClick={() => (onOpenSettings ? onOpenSettings() : setTab('settings'))}
            aria-label="Profile & Settings"
            className="w-8 h-8 rounded-full border border-sky-400/35 bg-gradient-to-br from-blue-600/60 to-indigo-700/60 flex items-center justify-center text-white"
          >
            <User className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Body */}
      <div className="relative z-10 flex flex-1 min-h-0 flex-col md:flex-row">
        {/* Left Slim Rail */}
        <aside className="shrink-0 md:w-32 lg:w-36 border-b md:border-b-0 md:border-r border-sky-400/15 bg-[#040a1f]/75 backdrop-blur-lg p-2 flex md:flex-col justify-between gap-2 overflow-x-auto md:overflow-y-auto">
          <nav className="flex md:flex-col gap-1.5 min-w-max md:min-w-0">
            {LEFT_RAIL_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex md:flex-col items-center justify-center gap-1 rounded-2xl px-2.5 py-2.5 text-[10px] font-semibold transition-all text-center whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-b from-blue-600/90 to-indigo-700/90 text-white border border-sky-300/60 shadow-[0_0_20px_rgba(56,189,248,0.35)]'
                      : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="leading-tight">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setOverlayOpen((v) => !v)}
            className="hidden md:flex flex-col items-center gap-1 rounded-2xl border border-sky-400/25 bg-[#071333]/80 hover:bg-blue-900/45 p-2.5 text-[10px] font-semibold text-sky-200"
          >
            <Layers className="w-4 h-4 text-sky-300" />
            <span>Overlay</span>
          </button>
        </aside>

        {/* Main Workspace */}
        <main className="flex-1 min-w-0 overflow-y-auto p-3 sm:p-4 space-y-4">
          {tab === 'home' && (
            <div className="space-y-4">
              {/* Top Hero Showcase */}
              <section className="relative flex flex-col justify-between min-h-[210px] sm:min-h-[230px] rounded-3xl border border-sky-400/20 bg-black/25 backdrop-blur-sm p-4 sm:p-6">
                {/* Honest Telemetry Badges */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full border border-sky-400/40 bg-blue-600/25 px-3 py-0.5 text-[10.5px] font-bold text-sky-100">
                    {activeGame ? `PSP ${activeGame.format}` : 'PPSSPP Launcher'}
                  </span>
                  <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/55 px-3 py-1 text-[10.5px] font-semibold tabular-nums">
                    <span className="text-emerald-300">UI FPS: {uiFps ?? 'N/A'}</span>
                    <span className="text-slate-500">·</span>
                    <span className="text-sky-200 inline-flex items-center gap-1">
                      <BatteryCharging className="w-3 h-3" />
                      {batteryPercent !== null ? `${batteryPercent}%` : 'N/A'}
                      {batteryCharging ? '+' : ''}
                    </span>
                  </div>
                </div>

                {activeGame ? (
                  <div className="mt-4 max-w-xl space-y-2.5">
                    <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white drop-shadow-lg">
                      {activeGame.title}
                    </h1>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-sky-100/90 font-medium">
                      <span className="inline-flex items-center gap-1">
                        <Gamepad2 className="w-3.5 h-3.5 text-sky-300" />
                        {activeGame.platform}
                      </span>
                      {activeGame.gameId && (
                        <span className="font-mono text-sky-300">{activeGame.gameId}</span>
                      )}
                      <span>{formatFileSizeBytes(activeGame.sizeBytes)}</span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-sky-300" />
                        {formatPlaytimeMinutes(activeGame.playtimeMinutes)}
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200/85 line-clamp-2">
                      {activeGame.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => handleLaunchGame(activeGame)}
                        className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 via-indigo-600 to-sky-500 hover:from-blue-500 hover:to-sky-400 px-6 py-2.5 text-sm font-black text-white shadow-[0_0_24px_rgba(56,189,248,0.45)] transition-transform active:scale-95"
                      >
                        <Play className="w-4 h-4 fill-white" />
                        Play
                      </button>
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(activeGame.id)}
                        aria-label="Toggle Favorite"
                        className={`w-10 h-10 rounded-full border flex items-center justify-center transition-colors ${
                          activeGame.isFavorite
                            ? 'border-rose-400 bg-rose-500/25 text-rose-200'
                            : 'border-white/20 bg-white/5 hover:bg-white/15 text-slate-200'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${activeGame.isFavorite ? 'fill-rose-300' : ''}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDetailGameId(activeGame.id)}
                        className="rounded-full border border-white/20 bg-white/5 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Details
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="mt-4 max-w-xl space-y-2.5">
                    <h1 className="text-2xl sm:text-3xl font-black text-white">
                      Mulai Koleksi PSP Anda
                    </h1>
                    <p className="text-xs sm:text-sm text-slate-200/85">
                      Pindai folder berisi file game <strong>.ISO</strong>, <strong>.CSO</strong>,
                      atau <strong>.PBP</strong> milik Anda secara sah melalui SAF untuk dijalankan
                      lewat emulator <strong>PPSSPP resmi</strong>.
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        onClick={handlePickSafFolder}
                        className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 to-sky-500 px-5 py-2.5 text-xs font-black text-white shadow-[0_0_22px_rgba(56,189,248,0.4)]"
                      >
                        <FolderOpen className="w-4 h-4" /> Pilih Folder Game (SAF)
                      </button>
                      <button
                        type="button"
                        onClick={() => setTab('scanner')}
                        className="rounded-full border border-white/20 bg-white/5 hover:bg-white/15 px-4 py-2 text-xs font-semibold text-white"
                      >
                        Tambah / Scan Manual
                      </button>
                    </div>
                  </div>
                )}
              </section>

              {/* Horizontal Game Library Carousel */}
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-black text-white flex items-center gap-2">
                    <span className="w-1 h-4 rounded-full bg-sky-400" />
                    Game Library ({filteredGames.length})
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab('library')}
                    className="text-xs font-semibold text-sky-300 hover:text-sky-200 inline-flex items-center gap-0.5"
                  >
                    View All <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>

                {filteredGames.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-sky-400/30 bg-[#07112b]/60 p-6 text-center text-xs text-slate-300">
                    Belum ada game yang dipindai. Klik <strong>Game Scanner</strong> untuk memilih
                    folder ISO/CSO milik Anda.
                  </div>
                ) : (
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => scrollCarousel(-1)}
                      aria-label="Scroll kiri"
                      className="hidden sm:flex absolute left-1 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/70 border border-white/20 items-center justify-center text-white hover:bg-blue-700/80"
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </button>
                    <div
                      ref={carouselRef}
                      className="flex gap-3 overflow-x-auto pb-2 px-1 scroll-smooth snap-x"
                    >
                      {filteredGames.map((g) => (
                        <div key={g.id} className="snap-start">
                          <PsHubCoverTile
                            game={g}
                            selected={g.id === activeGame?.id}
                            onClick={() => setSelectedId(g.id)}
                          />
                        </div>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => scrollCarousel(1)}
                      aria-label="Scroll kanan"
                      className="hidden sm:flex absolute right-1 top-1/2 -translate-y-1/2 z-10 w-8 h-8 rounded-full bg-black/70 border border-white/20 items-center justify-center text-white hover:bg-blue-700/80"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </section>

              {/* Bottom 3-Card Strip matching reference: Quick Menu | Performance | Controller Tips */}
              <section className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/80 backdrop-blur-md p-3.5 space-y-2.5">
                  <div className="text-xs font-bold text-white">Quick Menu</div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['touch', 'Touch Mode', Hand],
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
                        className={`rounded-xl border py-2.5 px-1.5 flex flex-col items-center gap-1 text-[10px] font-semibold transition-colors ${
                          settings.preferredInputMode === mode
                            ? 'border-sky-300 bg-blue-600/35 text-white'
                            : 'border-white/10 bg-[#04091e]/75 text-slate-300 hover:border-sky-400/40'
                        }`}
                      >
                        <Icon className="w-4 h-4 text-sky-300" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/80 backdrop-blur-md p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      <MonitorCog className="w-3.5 h-3.5 text-sky-400" /> PPSSPP Config
                    </span>
                    <span
                      className={`text-[10px] font-bold ${
                        ppssppStatus.coreAvailable ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {ppssppStatus.coreAvailable
                        ? `${ppssppStatus.coreState} (${ppssppStatus.loadedAbi ?? ppssppStatus.coreVersion})`
                        : ppssppStatus.coreState}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Resolution</span>
                    <select
                      value={settings.renderingResolution}
                      onChange={(e) =>
                        handleChangeSettings({
                          renderingResolution: Number(e.target.value) as 1 | 2 | 3 | 4,
                        })
                      }
                      className="rounded-lg bg-[#040818] border border-sky-400/30 px-2 py-1 text-white text-[11px]"
                    >
                      <option value={1}>1x PSP</option>
                      <option value={2}>2x PSP</option>
                      <option value={3}>3x PSP</option>
                      <option value={4}>4x PSP</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-slate-300">
                    <span>Backend / Preset</span>
                    <span className="font-semibold text-sky-200">
                      {settings.renderingBackend} · {PPSSPP_PRESETS[settings.preset].label}
                    </span>
                  </div>
                </div>

                <div className="rounded-2xl border border-sky-400/20 bg-[#081230]/80 backdrop-blur-md p-3.5 flex items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-white">Controller Tips</div>
                    <p className="text-[11px] text-slate-300 leading-snug">
                      Gunakan panah <strong>← / →</strong> untuk memilih game, atau buka{' '}
                      <button
                        type="button"
                        onClick={() => onLaunchApp?.('keymapper')}
                        className="text-sky-300 underline font-semibold"
                      >
                        NEXORA KEYMAPPER
                      </button>{' '}
                      untuk keyboard/mouse.
                    </p>
                  </div>
                  <Gamepad2 className="w-10 h-10 text-sky-400/80 shrink-0" />
                </div>
              </section>
            </div>
          )}

          {(tab === 'library' || tab === 'favorites' || tab === 'recent') && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-lg font-black text-white">
                  {tab === 'favorites'
                    ? 'Favorites'
                    : tab === 'recent'
                      ? 'Recently Played'
                      : 'All Games'}
                </h2>
                <div className="flex flex-wrap items-center gap-2">
                  {tab === 'library' && (
                    <select
                      value={libraryFilter}
                      onChange={(e) => setLibraryFilter(e.target.value as LibraryFilter)}
                      className="rounded-lg bg-[#050c24] border border-sky-400/30 px-2.5 py-1.5 text-xs text-white"
                    >
                      <option value="all">Semua</option>
                      <option value="psp">PSP Collection</option>
                      <option value="installed">Installed</option>
                      <option value="favorites">Favorites</option>
                      <option value="recent">Recently Played</option>
                    </select>
                  )}
                  <select
                    value={librarySort}
                    onChange={(e) => setLibrarySort(e.target.value as LibrarySort)}
                    className="rounded-lg bg-[#050c24] border border-sky-400/30 px-2.5 py-1.5 text-xs text-white"
                  >
                    <option value="title">Urut: Judul</option>
                    <option value="recent">Urut: Terakhir Dimainkan</option>
                    <option value="playtime">Urut: Playtime</option>
                    <option value="size">Urut: Ukuran</option>
                  </select>
                  <button
                    type="button"
                    onClick={handleRescanSafFolder}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-400/35 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-100"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Rescan
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('scanner')}
                    className="rounded-lg bg-blue-600 hover:bg-blue-500 px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Add Game
                  </button>
                </div>
              </div>

              {filteredGames.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-sky-400/30 bg-[#07112b]/65 p-10 text-center space-y-2">
                  <Disc3 className="w-10 h-10 mx-auto text-sky-400/70" />
                  <div className="text-sm font-bold text-white">Library Kosong</div>
                  <p className="text-xs text-slate-400 max-w-md mx-auto">
                    Tambahkan atau pindai file game <strong>.ISO</strong> / <strong>.CSO</strong>{' '}
                    milik Anda lewat Game Scanner.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3">
                  {filteredGames.map((g) => (
                    <div
                      key={g.id}
                      className="rounded-2xl border border-white/10 bg-[#081230]/80 p-2.5 space-y-2 flex flex-col"
                    >
                      <div className="flex justify-center">
                        <PsHubCoverTile
                          game={g}
                          selected={g.id === activeGame?.id}
                          onClick={() => {
                            setSelectedId(g.id);
                            setDetailGameId(g.id);
                          }}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-xs font-bold text-white truncate">{g.title}</div>
                        <div className="text-[10px] text-slate-400 truncate">
                          {g.gameId || g.format} · {formatLastPlayed(g.lastPlayedAtMs)}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleLaunchGame(g)}
                          className="flex-1 rounded-lg bg-blue-600 hover:bg-blue-500 py-1.5 text-[11px] font-bold text-white"
                        >
                          Play
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleFavorite(g.id)}
                          className="p-1.5 rounded-lg border border-white/15 hover:bg-white/10"
                          aria-label="Favorite"
                        >
                          <Heart
                            className={`w-3.5 h-3.5 ${
                              g.isFavorite ? 'fill-rose-400 text-rose-400' : 'text-slate-300'
                            }`}
                          />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'scanner' && (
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
          )}

          {tab === 'saves' && (
            <PsHubSaveManagerPanel
              settings={settings}
              saveOverview={saveOverview}
              onChangeSettings={handleChangeSettings}
              onRefreshSaves={refreshSaveOverview}
              onDeleteSaveState={handleDeleteSaveState}
              onBackupSaves={handleBackupSaves}
              onRestoreSaves={handleRestoreSaves}
            />
          )}

          {tab === 'controller' && (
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
          )}

          {tab === 'diagnostics' && (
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
          )}

          {tab === 'settings' && (
            <PsHubSettingsPanel
              ppssppStatus={ppssppStatus}
              settings={settings}
              controllerProfile={controllerProfile}
              retryingCore={retryingCore}
              onRetryCoreInit={handleRetryCoreInit}
              onChangeSettings={handleChangeSettings}
              onApplyPreset={handleApplyPreset}
              onOpenOfficialInstall={handleOpenOfficialInstall}
              onOpenPpssppApp={() => window.NexoraAndroidBridge?.pshubOpenPpssppSettings?.()}
              onOpenDiagnostics={() => setTab('diagnostics')}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {/* PS5-Style Game Details Modal */}
      {detailGame && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl border border-sky-400/35 bg-[#06102b]/95 p-5 sm:p-6 space-y-4 shadow-[0_0_50px_rgba(14,165,233,0.28)]">
            <div className="flex items-start justify-between gap-4">
              <div className="flex flex-col sm:flex-row gap-4 min-w-0">
                <PsHubCoverTile game={detailGame} size="lg" />
                <div className="space-y-2 min-w-0">
                  <div className="text-[11px] font-bold text-sky-300 uppercase tracking-widest">
                    {detailGame.platform} · {detailGame.format}
                  </div>
                  <h2 className="text-2xl font-black text-white leading-tight">
                    {detailGame.title}
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {detailGame.description}
                  </p>
                  <div className="text-[11px] text-slate-300 space-y-0.5">
                    <div>Game ID: <span className="font-mono text-sky-200">{detailGame.gameId || 'Tidak terdeteksi'}</span></div>
                    <div>Ukuran: {formatFileSizeBytes(detailGame.sizeBytes)}</div>
                    <div>Total Playtime: {formatPlaytimeMinutes(detailGame.playtimeMinutes)}</div>
                    <div>Last Played: {formatLastPlayed(detailGame.lastPlayedAtMs)}</div>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailGameId(null)}
                className="p-2 rounded-full border border-white/15 hover:bg-white/10 text-slate-200 shrink-0"
                aria-label="Tutup detail"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-white/10">
              <button
                type="button"
                onClick={() => {
                  setDetailGameId(null);
                  handleLaunchGame(detailGame);
                }}
                className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-blue-600 to-sky-500 px-6 py-2 text-xs font-black text-white"
              >
                <Play className="w-3.5 h-3.5 fill-white" /> Play with PPSSPP
              </button>
              <button
                type="button"
                onClick={() => handleToggleFavorite(detailGame.id)}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/20 px-4 py-2 text-xs font-semibold text-white"
              >
                <Heart className={`w-3.5 h-3.5 ${detailGame.isFavorite ? 'fill-rose-400 text-rose-400' : ''}`} />
                {detailGame.isFavorite ? 'Favorited' : 'Favorite'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setDetailGameId(null);
                  setTab('settings');
                }}
                className="rounded-full border border-sky-400/35 bg-sky-500/10 px-4 py-2 text-xs font-semibold text-sky-100"
              >
                Game Settings
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Smooth Launch Screen Animation */}
      {launchingGame && (
        <div className="fixed inset-0 z-[60] bg-[#030716]/95 backdrop-blur-xl flex flex-col items-center justify-center gap-4">
          <Disc3 className="w-16 h-16 text-sky-400 animate-spin" />
          <div className="text-lg font-black text-white">{launchingGame.title}</div>
          <div className="text-xs text-sky-200">Menyiapkan core native PPSSPP terintegrasi...</div>
        </div>
      )}

      {/* In-App Gaming Overlay */}
      {overlayOpen && (
        <div className="fixed right-4 top-16 z-50 w-64 rounded-2xl border border-sky-400/45 bg-[#050d26]/95 backdrop-blur-xl p-3 space-y-2.5 shadow-[0_0_28px_rgba(56,189,248,0.35)] text-xs">
          <div className="flex items-center justify-between">
            <span className="font-black text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-sky-300" /> Hub Overlay
            </span>
            <button
              type="button"
              onClick={() => setOverlayOpen(false)}
              className="p-0.5 rounded hover:bg-white/10 text-slate-300"
              aria-label="Tutup Overlay"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px] tabular-nums">
            <div className="rounded-lg bg-black/40 p-2">
              <div className="text-slate-400">UI FPS</div>
              <div className="font-bold text-emerald-300">{uiFps ?? 'N/A'}</div>
            </div>
            <div className="rounded-lg bg-black/40 p-2">
              <div className="text-slate-400">Battery</div>
              <div className="font-bold text-sky-300">
                {batteryPercent !== null ? `${batteryPercent}%` : 'N/A'}
              </div>
            </div>
          </div>
          <div className="flex justify-between text-[11px] text-slate-300">
            <span>Session Timer</span>
            <span className="font-mono font-bold text-white">{formatTimer(sessionElapsedSec)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setTab('settings')}
              className="rounded-lg border border-sky-400/35 bg-sky-500/15 py-1.5 font-semibold text-sky-100"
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
              className="rounded-lg border border-rose-400/45 bg-rose-600/25 py-1.5 font-bold text-rose-100"
            >
              Exit Session
            </button>
          </div>
        </div>
      )}

      {/* Bottom Status Bar */}
      <footer className="relative z-20 shrink-0 h-8 px-3 sm:px-4 border-t border-sky-400/20 bg-[#04091d]/90 flex items-center justify-between gap-2 text-[10.5px] text-slate-300">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-4 h-4 rounded bg-gradient-to-br from-blue-600 to-sky-400 flex items-center justify-center text-[9px] font-black text-white shrink-0">
            N
          </span>
          <span className="font-bold text-white shrink-0">NEXORA</span>
          <span className="text-slate-600">|</span>
          <span className="truncate text-sky-200">PSP Gaming Experience (PPSSPP)</span>
        </div>
        <div className="flex items-center gap-3 shrink-0 tabular-nums">
          <span className={`inline-flex items-center gap-1 ${isOnline ? 'text-emerald-300' : 'text-amber-300'}`}>
            {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
            {isOnline ? 'Online' : 'Offline'}
          </span>
          <span className="hidden sm:inline text-slate-400">{games.length} Games</span>
          <span className="font-semibold text-slate-200">{clockText}</span>
        </div>
      </footer>
    </div>
  );
}
