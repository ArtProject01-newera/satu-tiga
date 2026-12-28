import type { SourceFileEntry } from '../types';

export const stage13GlobalAppLauncherFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/launcher/ApplicationLaunchManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Central global launcher routing every app click directly to PackageManager Intents (external Android apps) or internal NEXORA screens — never to AppInfoScreen or fake empty windows.',
    content: `package com.nexora.system.launcher

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.drawable.Drawable
import android.net.Uri
import android.os.Build

data class InstalledAppStatus(
    val packageName: String,
    val isInstalled: Boolean,
    val isEnabled: Boolean,
    val isDisabled: Boolean,
    val label: String?,
    val icon: Drawable?,
    val launchIntent: Intent?,
)

sealed interface AppLaunchResult {
    data class LaunchedAndroidApp(val packageName: String, val label: String?) : AppLaunchResult
    data class LaunchedInternalApp(val appId: String) : AppLaunchResult
    data class OpenedPlayStoreInstall(val packageName: String) : AppLaunchResult
    data class LaunchFailed(val identifier: String, val reason: String) : AppLaunchResult
}

/**
 * Single authoritative application launcher for NEXORA Android Desktop (API 29+, arm64-v8a).
 *
 * Strictly replaces any intermediate AppInfoScreen / preview / fake window behavior:
 * - Desktop Icons
 * - Start Menu
 * - All Apps
 * - Pinned Apps
 * - Taskbar
 * - Search Results
 * - Recommended Apps
 * - Recent Apps
 *
 * App Information is strictly accessible via long-press / right-click context menu only.
 */
class ApplicationLaunchManager(
    private val context: Context,
    private val onOpenInternalRoute: (appId: String) -> Unit,
    private val onNotifyUser: (title: String, message: String) -> Unit = { _, _ -> },
) {
    private val pm: PackageManager = context.packageManager

    /**
     * Unified click dispatcher used by every launcher surface.
     */
    fun launch(appId: String, explicitPackageName: String? = null): AppLaunchResult {
        val normalized = appId.lowercase()
        if (INTERNAL_ONLY_IDS.contains(normalized)) {
            return launchInternalApp(normalized)
        }
        val packageName = explicitPackageName ?: EXTERNAL_PACKAGES[normalized]
        return if (packageName != null) {
            launchAndroidApp(packageName)
        } else {
            launchInternalApp(normalized)
        }
    }

    /**
     * Launches an installed Android app directly via PackageManager launch intent.
     * Never opens AppInfoScreen or creates a fake window inside NEXORA.
     */
    fun launchAndroidApp(packageName: String): AppLaunchResult {
        val status = detectInstalledApp(packageName)
        if (!status.isInstalled) {
            return handleLaunchFailure(
                packageName = packageName,
                reason = "Application Not Installed ($packageName).",
            )
        }
        if (status.isDisabled) {
            return handleLaunchFailure(
                packageName = packageName,
                reason = "Aplikasi sedang dinonaktifkan di pengaturan sistem Android.",
            )
        }

        val intent = status.launchIntent ?: getLaunchIntent(packageName)
        if (intent == null) {
            return handleLaunchFailure(
                packageName = packageName,
                reason = "Tidak ditemukan Launch Activity untuk paket ini.",
            )
        }

        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
        return runCatching {
            context.startActivity(intent)
            AppLaunchResult.LaunchedAndroidApp(packageName, status.label)
        }.getOrElse { error ->
            handleLaunchFailure(
                packageName = packageName,
                reason = error.message ?: "Gagal menjalankan Activity Android.",
            )
        }
    }

    /**
     * Opens a built-in NEXORA application directly inside the desktop workspace.
     */
    fun launchInternalApp(appId: String): AppLaunchResult {
        val normalized = appId.lowercase()
        if (EXTERNAL_PACKAGES.containsKey(normalized)) {
            return handleLaunchFailure(
                packageName = EXTERNAL_PACKAGES.getValue(normalized),
                reason = "Aplikasi eksternal tidak boleh dibuka sebagai jendela internal palsu.",
            )
        }
        return runCatching {
            onOpenInternalRoute(normalized)
            AppLaunchResult.LaunchedInternalApp(normalized)
        }.getOrElse { error ->
            handleLaunchFailure(normalized, error.message ?: "Gagal membuka aplikasi internal.")
        }
    }

    /**
     * Queries Android PackageManager for live installation state, enabled flag,
     * authentic label, original icon drawable, and launcher intent.
     * Never assumes installation from static package ID lists alone.
     */
    fun detectInstalledApp(packageName: String): InstalledAppStatus {
        val appInfo = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(packageName, 0)
            }
        }.getOrNull() ?: return InstalledAppStatus(
            packageName = packageName,
            isInstalled = false,
            isEnabled = false,
            isDisabled = false,
            label = null,
            icon = null,
            launchIntent = null,
        )

        val enabled = appInfo.enabled
        val label = runCatching { pm.getApplicationLabel(appInfo).toString() }.getOrNull()
        val icon = runCatching { pm.getApplicationIcon(appInfo) }.getOrNull()
        val intent = if (enabled) getLaunchIntent(packageName) else null

        return InstalledAppStatus(
            packageName = packageName,
            isInstalled = true,
            isEnabled = enabled,
            isDisabled = !enabled,
            label = label,
            icon = icon,
            launchIntent = intent,
        )
    }

    /**
     * Resolves the official launcher Intent for an installed package.
     */
    fun getLaunchIntent(packageName: String): Intent? =
        runCatching { pm.getLaunchIntentForPackage(packageName) }.getOrNull()

    /**
     * Central failure handler emitting honest diagnostics without silent no-ops.
     */
    fun handleLaunchFailure(packageName: String, reason: String): AppLaunchResult {
        onNotifyUser("Gagal Membuka Aplikasi", "$packageName: $reason")
        return AppLaunchResult.LaunchFailed(packageName, reason)
    }

    /**
     * Opens Google Play Store strictly when PackageManager confirms the app is NOT installed.
     */
    fun openPlayStoreForInstall(packageName: String): AppLaunchResult {
        val marketIntent = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("market://details?id=$packageName"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (marketIntent.resolveActivity(pm) != null) {
            return runCatching {
                context.startActivity(marketIntent)
                AppLaunchResult.OpenedPlayStoreInstall(packageName)
            }.getOrElse {
                handleLaunchFailure(packageName, "Aplikasi belum terinstal dan Play Store gagal dibuka.")
            }
        }
        val webStore = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("https://play.google.com/store/apps/details?id=$packageName"),
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(webStore)
            AppLaunchResult.OpenedPlayStoreInstall(packageName)
        }.getOrElse {
            handleLaunchFailure(packageName, "Aplikasi belum terinstal dan Play Store tidak tersedia.")
        }
    }

    companion object {
        val INTERNAL_ONLY_IDS: Set<String> = setOf(
            "thispc",
            "files",
            "settings",
            "controlpanel",
            "recycle",
            "taskmanager",
            "terminal",
            "appstore",
            "browser",
            "uninstaller",
            "camera",
            "clock",
            "themes",
            "gallery",
            "feedback",
            "calendar",
            "recorder",
            "calculator",
            "notes",
            "weather",
            "scanner",
            "runtime",
            "apk",
            "gpu",
            "architecture",
            "sysinfo",
        )

        val EXTERNAL_PACKAGES: Map<String, String> = mapOf(
            "chrome" to "com.android.chrome",
            "youtube" to "com.google.android.youtube",
            "gmail" to "com.google.android.gm",
            "playstore" to "com.android.vending",
            "outlook" to "com.microsoft.office.outlook",
            "spotify" to "com.spotify.music",
            "discord" to "com.discord",
            "firefox" to "org.mozilla.firefox",
            "edge" to "com.microsoft.emmx",
        )
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/bridge/NexoraWebViewBridge.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'JavascriptInterface connecting hybrid Web UI Preview directly to native ApplicationLaunchManager on Android devices.',
    content: `package com.nexora.desktop.bridge

import android.webkit.JavascriptInterface
import com.nexora.system.launcher.AppLaunchResult
import com.nexora.system.launcher.ApplicationLaunchManager

/**
 * Exposed to NEXORA UI as window.NexoraAndroidBridge when hosted inside an Android WebView.
 * Guarantees real PackageManager detection and direct Activity launches on device.
 */
class NexoraWebViewBridge(
    private val launchManager: ApplicationLaunchManager,
    private val androidAppLauncher: com.nexora.system.apps.AndroidAppLauncher,
    private val windowCompat: com.nexora.system.apps.AndroidWindowCompatibility,
    private val isInMultiWindow: () -> Boolean = { false },
    private val onStartOverlay: () -> Boolean = { false },
    private val onStopOverlay: () -> Boolean = { false },
    private val isOverlayRunning: () -> Boolean = { false },
    private val getSavedDisplayScale: () -> Float = { 0.75f },
    private val onSaveDisplayScale: (Float) -> Boolean = { false },
    private val getSavedSystemBarsMode: () -> String = { "auto_hide_nav" },
    private val onSaveSystemBarsMode: (String) -> Boolean = { false },
    private val getRuntimeDeviceReportProvider: () -> String = { "{}" },
    private val getRuntimeSnapshotProvider: () -> String = { "{}" },
    private val onInstallBuiltInRuntime: () -> Boolean = { false },
    private val onRepairBuiltInRuntime: () -> Boolean = { false },
    private val onUpdateBuiltInRuntime: () -> Boolean = { false },
    private val onUninstallBuiltInRuntime: () -> Boolean = { false },
    private val onValidateBuiltInRuntime: () -> Boolean = { false },
    private val onDownloadComponentRuntime: (String) -> Boolean = { false },
    private val onCancelRuntimeOperation: () -> Boolean = { false },
    private val onRunComponentTestsJson: () -> String = {
        """{"environment":"android_native","passedCount":0,"failedCount":0,"unsupportedCount":0,"allPassed":false,"results":[]}"""
    },
    private val onRunBox64ValidationJson: () -> String = {
        """{"environment":"android_native","status":"NEEDS_VALIDATION","statusLabel":"NEEDS VALIDATION","passedCount":0,"failedCount":0,"skippedCount":10,"summary":"Box64 validator belum terhubung.","checks":[],"manualActions":[]}"""
    },
    private val onRetryBox64TestJson: () -> String = {
        """{"id":"box64_execution","name":"Box64 Execution Test","componentId":"box64-dynarec","status":"FAILED","detail":"Bridge retryBox64TestJson belum terhubung.","durationMs":0}"""
    },
    private val onRetryWineTestJson: () -> String = {
        """{"id":"wine_executable","name":"Wine Executable Test","componentId":"wine-arm64","status":"FAILED","detail":"Bridge retryWineTestJson belum terhubung.","durationMs":0}"""
    },
    private val onVerifyRuntimeFilesJson: () -> String = {
        """{"ok":false,"environment":"android_native","summary":"Bridge verifyRuntimeFilesJson belum terhubung.","files":[]}"""
    },
    private val onClearRuntimeCache: () -> Boolean = { false },
    private val onGetRuntimeLogsJson: () -> String = { "[]" },
    private val onLaunchWindowsExe: (String) -> String = {
        """{"status":"blocked","reasons":["Native EXE launcher belum terhubung."],"alternatives":["Jalankan pada APK Android 10+ arm64-v8a."]}"""
    },
    private val onInspectWindowsPackageJson: (String) -> String = {
        """{"kind":"UNSUPPORTED","isExecutable":false,"reasons":["Native Windows package inspector belum terhubung."]}"""
    },
    private val onInstallWindowsPackageJson: (String, String, String) -> String = { _, _, _ ->
        """{"status":"blocked","reasons":["Native Windows installer belum terhubung."],"alternatives":["Jalankan pada APK Android 10+ arm64-v8a."]}"""
    },
    private val onStartWindowsInstallAsync: (String, String, String) -> Boolean = { _, _, _ -> false },
    private val onCancelSafStaging: (String) -> Boolean = { false },
    private val onCancelWindowsInstall: (String) -> Boolean = { false },
    private val onGetInstalledWindowsAppsJson: () -> String = { "[]" },
    private val isNativeBrowserAvailable: () -> Boolean = { false },
    private val onBrowserSyncViewport: (String, String, Float, Float, Float, Float, Boolean, Boolean, Int, Boolean) -> Boolean = { _, _, _, _, _, _, _, _, _, _ -> false },
    private val onBrowserNavigate: (String, String) -> Boolean = { _, _ -> false },
    private val onFloatingWebNavigate: (String, String) -> Boolean = { _, _ -> false },
    private val onBrowserOpenInChrome: (String) -> Boolean = { false },
    private val onBrowserBack: (String) -> Boolean = { false },
    private val onBrowserForward: (String) -> Boolean = { false },
    private val onBrowserReload: (String) -> Boolean = { false },
    private val onBrowserStop: (String) -> Boolean = { false },
    private val onBrowserCloseTab: (String) -> Boolean = { false },
    private val onBrowserHideAll: () -> Boolean = { false },
    private val onBrowserSetZoom: (String, Int) -> Boolean = { _, _ -> false },
    private val onBrowserSetDesktopMode: (String, Boolean) -> Boolean = { _, _ -> false },
    private val onBrowserSetForceDesktopUserAgent: (String, Boolean) -> Boolean = { _, _ -> false },
    private val onBrowserSetDesktopViewportWidth: (String, Int) -> Boolean = { _, _ -> false },
    private val onBrowserSetDefaultDesktopConfig: (Boolean, Boolean, Int, Int) -> Boolean = { _, _, _, _ -> false },
    private val onBrowserSetCookiesEnabled: (Boolean) -> Boolean = { false },
    private val onBrowserSetYouTubeCompatCookies: (Boolean) -> Boolean = { false },
    private val onBrowserClearData: (Boolean, Boolean, Boolean) -> Boolean = { _, _, _ -> false },
    private val onBrowserClearCacheOnly: () -> Boolean = { false },
    private val onBrowserGetDiagnosticsJson: () -> String = { "{}" },
    private val onBrowserDiagnose: () -> String = { "{}" },
    private val onBrowserRepair: (String) -> Boolean = { false },
    private val onBrowserOpenWebViewUpdates: () -> Boolean = { false },
    private val onBrowserGetDownloadsJson: () -> String = { "[]" },
    private val onBrowserStartDownload: (String, String, String) -> Boolean = { _, _, _ -> false },
    private val onBrowserOpenDownload: (Long) -> Boolean = { false },
    private val onBrowserCancelDownload: (Long) -> Boolean = { false },
    private val onGetInstalledAndroidAppsJson: () -> String = { "[]" },
    private val onLaunchAndroidAppWithOptions: (String, String, Int, Int, Int, Int) -> String = { _, _, _, _, _, _ ->
        """{"status":"failed","message":"Universal Android launcher belum terhubung."}"""
    },
    private val onGetAndroidFloatingSessionsJson: () -> String = { "[]" },
    private val onUpdateAndroidFloatingSession: (String, String, Int, Int, Int, Int) -> Boolean = { _, _, _, _, _, _ -> false },
    private val onOpenAndroidAppSettings: (String) -> Boolean = { false },
    private val onGetConnectedGamepadsJson: () -> String = { "[]" },
    private val onGetGamepadCapabilitiesJson: () -> String = { "{}" },
    private val onGetGamepadProfilesJson: () -> String = { """{"activeProfileId":"free-fire","profiles":[]}""" },
    private val onSaveGamepadProfileJson: (String) -> Boolean = { false },
    private val onResetGamepadProfile: (String) -> Boolean = { false },
    private val onSetActiveGamepadProfile: (String) -> Boolean = { false },
    private val onStartGamepadOverlay: (String) -> Boolean = { false },
    private val onStopGamepadOverlay: () -> Boolean = { false },
    private val onIsGamepadOverlayRunning: () -> Boolean = { false },
    private val onGetGameBoosterTelemetryJson: () -> String = { "{}" },
    private val onOptimizeNexoraMemoryJson: () -> String = { """{"ok":false,"freedHintBytes":0,"message":"Bridge belum terhubung."}""" },
    private val onOpenSystemSettings: (String) -> Boolean = { false },
    private val onGetAutoApkDetectionJson: () -> String = { "{}" },
    private val onDownloadAndInstallAutoApk: (String, String, String, String) -> String = { _, _, _, _ ->
        """{"ok":false,"status":"not_connected","message":"Native auto APK installer belum terhubung."}"""
    },
    private val onLaunchNexoraApp: () -> Boolean = { false },
    private val onPickWindowsPackageDocument: () -> Boolean = { false },
    private val onPickSafFolderTree: () -> Boolean = { false },
    private val onPickDownloadsFolderTree: () -> Boolean = { false },
    private val onCreateSafDocument: (String, String) -> Boolean = { _, _ -> false },
    private val onListPersistedSafUrisJson: () -> String = { "[]" },
    private val onListSafFolderEntriesJson: (String) -> String = {
        """{"ok":false,"errorCode":"FILE_ACCESS_DENIED","message":"Izin akses folder diperlukan.","entries":[]}"""
    },
    private val onSafCreateFolderJson: (String, String) -> String = { _, _ ->
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafRenameDocumentJson: (String, String) -> String = { _, _ ->
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafDeleteDocumentJson: (String) -> String = {
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafCopyDocumentJson: (String, String, String) -> String = { _, _, _ ->
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafMoveDocumentJson: (String, String, String) -> String = { _, _, _ ->
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafReadDocumentTextJson: (String, Int) -> String = { _, _ ->
        """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Bridge SAF belum terhubung."}"""
    },
    private val onSafOpenDocumentExternal: (String, String) -> Boolean = { _, _ -> false },
    private val onGetSafOnboardingStateJson: () -> String = {
        """{"completed":false,"skipped":false,"lastCheckedAtMs":0,"primaryFolderUri":null,"downloadsFolderUri":null}"""
    },
    private val onSaveSafOnboardingStateJson: (String) -> Boolean = { false },
    private val onStageWindowsPackageJson: (String) -> String = {
        """{"ok":false,"status":"blocked","blockCode":"FILE_ACCESS_DENIED","message":"Izin akses file diperlukan.","reasons":["Bridge SAF belum terhubung."]}"""
    },
    private val onReleasePersistedSafUri: (String) -> Boolean = { false },
    private val onResetAllSafPermissions: () -> Boolean = { false },
    private val onCleanupStagedWindowsPackages: () -> Int = { 0 },
    private val onStorageGetLocationsJson: () -> String = { """{"ok":false,"locations":[],"userFolders":[],"restrictedPaths":[]}""" },
    private val onStorageQueryMediaStoreJson: (String, String, String, Boolean, Int) -> String = { _, _, _, _, _ -> """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"MediaStore belum terhubung.","entries":[]}""" },
    private val onStorageQueryDownloadsJson: (String, String, Boolean) -> String = { _, _, _ -> """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"Downloads reader belum terhubung.","entries":[]}""" },
    private val onStorageListAppPrivateJson: (String, String, String, String, Boolean) -> String = { _, _, _, _, _ -> """{"ok":false,"errorCode":"FOLDER_UNAVAILABLE","message":"App storage belum terhubung.","entries":[]}""" },
    private val onStorageCreateAppPrivateFolderJson: (String, String, String) -> String = { _, _, _ -> """{"ok":false,"errorCode":"WRITE_FAILED","message":"App storage belum terhubung."}""" },
    private val onStorageDeleteAppPrivateJson: (String, String) -> String = { _, _ -> """{"ok":false,"errorCode":"WRITE_FAILED","message":"App storage belum terhubung."}""" },
    private val onStorageClearAppCacheJson: () -> String = { """{"ok":false,"freedBytes":0}""" },
    private val onStorageRequestMediaPermission: () -> Boolean = { false },
    private val onStorageGetMediaPermissionStatusJson: () -> String = { """{"imagesGranted":false,"videoGranted":false,"audioGranted":false}""" },
    private val onStorageGetUsageJson: () -> String = { """{"totalBytes":0,"availableBytes":0,"usedBytes":0}""" },
    private val onStorageGetDetailedPermissionsJson: () -> String = { """{"ok":false,"folders":[]}""" },
    private val onStorageDeleteMediaUriJson: (String) -> String = { """{"ok":false,"errorCode":"PERMISSION_DENIED","message":"MediaStore belum terhubung."}""" },
    private val onOtaGetAppInfoJson: () -> String = { "{}" },
    private val onOtaGetPrefsJson: () -> String = { """{"autoCheckUpdates":true,"channel":"stable","lastCheckedAt":"","dismissedVersionCode":-1}""" },
    private val onOtaSavePrefsJson: (String) -> Boolean = { false },
    private val onOtaCheckForUpdates: (String) -> Boolean = { false },
    private val onOtaStartDownload: (String) -> Boolean = { false },
    private val onOtaPauseDownload: () -> Boolean = { false },
    private val onOtaResumeDownload: () -> Boolean = { false },
    private val onOtaCancelDownload: () -> Boolean = { false },
    private val onOtaVerifyAndInstall: (String, Long) -> Boolean = { _, _ -> false },
    private val onOtaCanRequestPackageInstalls: () -> Boolean = { false },
    private val onOtaOpenInstallUnknownAppsSettings: () -> Boolean = { false },
    private val onXgameGetInstalledGamesJson: () -> String = { "[]" },
    private val onXgameGetExtendedTelemetryJson: () -> String = { "{}" },
    private val onXgameSetOverlayEnabled: (Boolean) -> Boolean = { false },
    private val onXgameIsOverlayRunning: () -> Boolean = { false },
    private val onXgameSetMediaVolumePercent: (Int) -> Boolean = { false },
    private val onXgameSetWindowBrightnessPercent: (Int) -> Boolean = { false },
    private val onXgameGetDndAccessStatus: () -> Boolean = { false },
    private val onXgameMeasureNetworkLatencyJson: () -> String = { """{"ok":false,"rttMs":null}""" },
    private val onXgameReturnToNexora: () -> Boolean = { false },
    private val onKeymapperGetInputDevicesJson: () -> String = { "[]" },
    private val onKeymapperGetProfilesJson: () -> String = { "[]" },
    private val onKeymapperSaveProfilesJson: (String) -> Boolean = { false },
    private val onKeymapperUpsertProfileJson: (String) -> Boolean = { false },
    private val onKeymapperDeleteProfile: (String) -> Boolean = { false },
    private val onKeymapperGetActiveProfileId: () -> String = { "" },
    private val onKeymapperSetActiveProfileId: (String) -> Boolean = { false },
    private val onKeymapperIsAccessibilityEnabled: () -> Boolean = { false },
    private val onKeymapperOpenAccessibilitySettings: () -> Boolean = { false },
    private val onKeymapperSetArmed: (Boolean) -> Boolean = { false },
    private val onKeymapperEmergencyStop: () -> Boolean = { false },
    private val onKeymapperSetOverlayEnabled: (Boolean, String) -> Boolean = { _, _ -> false },
    private val onKeymapperIsOverlayRunning: () -> Boolean = { false },
    private val onKeymapperGetCompatibilityJson: () -> String = { "{}" },
    private val onKeymapperHasOverlayPermission: () -> Boolean = { false },
    private val onKeymapperOpenOverlaySettings: () -> Boolean = { false },
    private val onKeymapperUpdateOverlayConfigJson: (String) -> Boolean = { false },
    private val onKeymapperSetOverlayEditMode: (Boolean) -> Boolean = { false },
    private val onKeymapperSetOverlayLocked: (Boolean) -> Boolean = { false },
    private val onPshubGetPpssppStatusJson: () -> String = { """{"installed":false}""" },
    private val onPshubRetryCoreInitJson: () -> String = { """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE"}""" },
    private val onPshubScanFilesJson: () -> String = { """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE"}""" },
    private val onPshubVerifyJniJson: () -> String = { """{"ok":false,"nativeLibLoaded":false,"error":"Bridge belum diinisialisasi."}""" },
    private val onPshubVerifyAssetsJson: () -> String = { """{"ok":false,"apkAssetsPresent":false,"extracted":false,"files":[]}""" },
    private val onPshubRepairAssetsJson: () -> String = { """{"ok":false,"repaired":false,"apkAssetsPresent":false,"extracted":false,"files":[]}""" },
    private val onPshubRestartCoreJson: () -> String = { """{"installed":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE"}""" },
    private val onPshubValidateCoreJson: () -> String = { """{"ok":false,"coreAvailable":false,"coreState":"CORE NOT AVAILABLE","error":"Bridge belum diinisialisasi."}""" },
    private val onPshubRunLaunchTestJson: () -> String = { """{"ok":false,"launchTestPassed":false,"gameLoaded":false,"error":"Bridge belum diinisialisasi."}""" },
    private val onPshubLaunchGameUriJson: (String, String?) -> String = { _, _ -> """{"ok":false,"reason":"unavailable"}""" },
    private val onPshubOpenOfficialInstall: (Boolean) -> Boolean = { false },
    private val onPshubOpenPpssppSettings: () -> Boolean = { false },
    private val onPshubOpenSafFolderPicker: () -> Boolean = { false },
    private val onPshubRescanLastFolder: () -> Boolean = { false },
    private val onPshubGetLibraryJson: () -> String = { "[]" },
    private val onPshubSaveLibraryJson: (String) -> Boolean = { false },
    private val onPshubGetSettingsJson: () -> String = { "{}" },
    private val onPshubSaveSettingsJson: (String) -> Boolean = { false },
    private val onPshubApplyPresetJson: (String) -> String = { "{}" },
    private val onPshubGetControllerProfileJson: () -> String = { "{}" },
    private val onPshubSaveControllerProfileJson: (String) -> Boolean = { false },
    private val onPshubGetSaveOverviewJson: () -> String = { """{"ok":false,"saveStates":[],"saveDataFolders":[]}""" },
    private val onPshubDeleteSaveState: (String) -> Boolean = { false },
    private val onPshubRequestBackupSaf: () -> Boolean = { false },
    private val onPshubRequestRestoreSaf: () -> Boolean = { false },
) {
    @JavascriptInterface
    fun isAppInstalled(packageName: String): Boolean =
        launchManager.detectInstalledApp(packageName).isInstalled

    @JavascriptInterface
    fun isAppDisabled(packageName: String): Boolean =
        launchManager.detectInstalledApp(packageName).isDisabled

    @JavascriptInterface
    fun supportsFreeformWindow(): Boolean =
        androidAppLauncher.supportsFreeformWindows()

    @JavascriptInterface
    fun canDrawOverlays(): Boolean =
        windowCompat.canDrawOverlays()

    @JavascriptInterface
    fun openOverlayPermissionSettings(): Boolean =
        windowCompat.openOverlayPermissionSettings()

    @JavascriptInterface
    fun startFloatingOverlay(): Boolean =
        if (windowCompat.canDrawOverlays()) onStartOverlay() else false

    @JavascriptInterface
    fun stopFloatingOverlay(): Boolean =
        onStopOverlay()

    @JavascriptInterface
    fun isFloatingOverlayRunning(): Boolean =
        isOverlayRunning()

    @JavascriptInterface
    fun isInMultiWindowMode(): Boolean =
        isInMultiWindow()

    @JavascriptInterface
    fun getDisplayScale(): Float =
        getSavedDisplayScale()

    @JavascriptInterface
    fun setDisplayScale(scale: Float): Boolean =
        onSaveDisplayScale(scale)

    @JavascriptInterface
    fun getSystemBarsMode(): String =
        getSavedSystemBarsMode()

    @JavascriptInterface
    fun setSystemBarsMode(mode: String): Boolean =
        onSaveSystemBarsMode(mode)

    @JavascriptInterface
    fun getWindowCapabilitiesJson(): String =
        windowCompat.toJsonString(
            isInMultiWindowMode = isInMultiWindow(),
            overlayRunning = isOverlayRunning(),
        )

    @JavascriptInterface
    fun getRuntimeDeviceReportJson(): String =
        getRuntimeDeviceReportProvider()

    @JavascriptInterface
    fun getRuntimeSnapshotJson(): String =
        getRuntimeSnapshotProvider()

    @JavascriptInterface
    fun installBuiltInRuntime(): Boolean =
        onInstallBuiltInRuntime()

    @JavascriptInterface
    fun repairBuiltInRuntime(): Boolean =
        onRepairBuiltInRuntime()

    @JavascriptInterface
    fun updateBuiltInRuntime(): Boolean =
        onUpdateBuiltInRuntime()

    @JavascriptInterface
    fun uninstallBuiltInRuntime(): Boolean =
        onUninstallBuiltInRuntime()

    @JavascriptInterface
    fun validateBuiltInRuntime(): Boolean =
        onValidateBuiltInRuntime()

    @JavascriptInterface
    fun downloadComponentRuntime(componentId: String): Boolean =
        onDownloadComponentRuntime(componentId)

    @JavascriptInterface
    fun cancelRuntimeOperation(): Boolean =
        onCancelRuntimeOperation()

    @JavascriptInterface
    fun runComponentTestsJson(): String =
        onRunComponentTestsJson()

    @JavascriptInterface
    fun runBox64ValidationJson(): String =
        onRunBox64ValidationJson()

    @JavascriptInterface
    fun retryBox64TestJson(): String =
        onRetryBox64TestJson()

    @JavascriptInterface
    fun retryWineTestJson(): String =
        onRetryWineTestJson()

    @JavascriptInterface
    fun verifyRuntimeFilesJson(): String =
        onVerifyRuntimeFilesJson()

    @JavascriptInterface
    fun clearRuntimeCache(): Boolean =
        onClearRuntimeCache()

    @JavascriptInterface
    fun getRuntimeLogsJson(): String =
        onGetRuntimeLogsJson()

    @JavascriptInterface
    fun launchWindowsExe(exePath: String): String =
        onLaunchWindowsExe(exePath)

    @JavascriptInterface
    fun inspectWindowsPackageJson(packagePath: String): String =
        onInspectWindowsPackageJson(packagePath)

    @JavascriptInterface
    fun installWindowsPackageJson(packagePath: String, installId: String, mode: String): String =
        onInstallWindowsPackageJson(packagePath, installId, mode)

    @JavascriptInterface
    fun startWindowsInstallAsync(packagePath: String, installId: String, mode: String): Boolean =
        onStartWindowsInstallAsync(packagePath, installId, mode)

    @JavascriptInterface
    fun cancelWindowsInstall(installId: String): Boolean =
        onCancelWindowsInstall(installId)

    @JavascriptInterface
    fun cancelSafStaging(ref: String): Boolean =
        onCancelSafStaging(ref)

    @JavascriptInterface
    fun getInstalledWindowsAppsJson(): String =
        onGetInstalledWindowsAppsJson()

    // --- Android 10+ Storage Access Framework (SAF) & ContentResolver Staging ---

    @JavascriptInterface
    fun pickWindowsPackageDocument(): Boolean =
        onPickWindowsPackageDocument()

    @JavascriptInterface
    fun pickSafFolderTree(): Boolean =
        onPickSafFolderTree()

    @JavascriptInterface
    fun pickDownloadsFolderTree(): Boolean =
        onPickDownloadsFolderTree()

    @JavascriptInterface
    fun createSafDocument(suggestedName: String, mimeType: String): Boolean =
        onCreateSafDocument(suggestedName, mimeType)

    @JavascriptInterface
    fun listPersistedSafUrisJson(): String =
        onListPersistedSafUrisJson()

    @JavascriptInterface
    fun listSafFolderEntriesJson(treeUri: String): String =
        onListSafFolderEntriesJson(treeUri)

    @JavascriptInterface
    fun safCreateFolderJson(parentTreeUri: String, folderName: String): String =
        onSafCreateFolderJson(parentTreeUri, folderName)

    @JavascriptInterface
    fun safRenameDocumentJson(docUri: String, newName: String): String =
        onSafRenameDocumentJson(docUri, newName)

    @JavascriptInterface
    fun safDeleteDocumentJson(docUri: String): String =
        onSafDeleteDocumentJson(docUri)

    @JavascriptInterface
    fun safCopyDocumentJson(sourceUri: String, destParentTreeUri: String, targetName: String): String =
        onSafCopyDocumentJson(sourceUri, destParentTreeUri, targetName)

    @JavascriptInterface
    fun safMoveDocumentJson(sourceUri: String, sourceParentUri: String, destParentTreeUri: String): String =
        onSafMoveDocumentJson(sourceUri, sourceParentUri, destParentTreeUri)

    @JavascriptInterface
    fun safReadDocumentTextJson(docUri: String, maxBytes: Int): String =
        onSafReadDocumentTextJson(docUri, maxBytes)

    @JavascriptInterface
    fun safOpenDocumentExternal(docUri: String, mimeType: String): Boolean =
        onSafOpenDocumentExternal(docUri, mimeType)

    @JavascriptInterface
    fun getSafOnboardingStateJson(): String =
        onGetSafOnboardingStateJson()

    @JavascriptInterface
    fun saveSafOnboardingStateJson(stateJson: String): Boolean =
        onSaveSafOnboardingStateJson(stateJson)

    @JavascriptInterface
    fun stageWindowsPackageJson(uriOrPath: String): String =
        onStageWindowsPackageJson(uriOrPath)

    @JavascriptInterface
    fun releasePersistedSafUri(uriString: String): Boolean =
        onReleasePersistedSafUri(uriString)

    @JavascriptInterface
    fun resetAllSafPermissions(): Boolean =
        onResetAllSafPermissions()

    @JavascriptInterface
    fun cleanupStagedWindowsPackages(): Int =
        onCleanupStagedWindowsPackages()

    @JavascriptInterface
    fun storageGetLocationsJson(): String =
        onStorageGetLocationsJson()

    @JavascriptInterface
    fun storageQueryMediaStoreJson(category: String, query: String, sortBy: String, ascending: Boolean, limit: Int): String =
        onStorageQueryMediaStoreJson(category, query, sortBy, ascending, limit)

    @JavascriptInterface
    fun storageQueryDownloadsJson(query: String, sortBy: String, ascending: Boolean): String =
        onStorageQueryDownloadsJson(query, sortBy, ascending)

    @JavascriptInterface
    fun storageListAppPrivateJson(area: String, subPath: String, query: String, sortBy: String, ascending: Boolean): String =
        onStorageListAppPrivateJson(area, subPath, query, sortBy, ascending)

    @JavascriptInterface
    fun storageCreateAppPrivateFolderJson(area: String, subPath: String, name: String): String =
        onStorageCreateAppPrivateFolderJson(area, subPath, name)

    @JavascriptInterface
    fun storageDeleteAppPrivateJson(area: String, relPath: String): String =
        onStorageDeleteAppPrivateJson(area, relPath)

    @JavascriptInterface
    fun storageClearAppCacheJson(): String =
        onStorageClearAppCacheJson()

    @JavascriptInterface
    fun storageRequestMediaPermission(): Boolean =
        onStorageRequestMediaPermission()

    @JavascriptInterface
    fun storageGetMediaPermissionStatusJson(): String =
        onStorageGetMediaPermissionStatusJson()

    @JavascriptInterface
    fun storageGetUsageJson(): String =
        onStorageGetUsageJson()

    @JavascriptInterface
    fun storageGetDetailedPermissionsJson(): String =
        onStorageGetDetailedPermissionsJson()

    @JavascriptInterface
    fun storageDeleteMediaUriJson(uri: String): String =
        onStorageDeleteMediaUriJson(uri)

    @JavascriptInterface
    fun launchAndroidAppMode(packageName: String): String =
        when (val outcome = androidAppLauncher.launch(packageName)) {
            is com.nexora.system.apps.LaunchOutcome.LaunchedNative ->
                if (outcome.windowMode == com.nexora.system.apps.AndroidLaunchWindowMode.FREEFORM) {
                    "freeform"
                } else {
                    "fullscreen"
                }
            is com.nexora.system.apps.LaunchOutcome.NotInstalled -> "not_installed"
            is com.nexora.system.apps.LaunchOutcome.LaunchFailed -> "failed"
        }

    @JavascriptInterface
    fun launchAndroidApp(packageName: String): Boolean =
        launchAndroidAppMode(packageName).let { it == "freeform" || it == "fullscreen" }

    // --- Isolated Chromium-based Android System WebView Browser Engine ---

    @JavascriptInterface
    fun isNativeBrowserSupported(): Boolean = isNativeBrowserAvailable()

    @JavascriptInterface
    fun browserSyncViewport(
        tabId: String,
        url: String,
        xCss: Float,
        yCss: Float,
        widthCss: Float,
        heightCss: Float,
        visible: Boolean,
        desktopMode: Boolean,
        zoomPercent: Int,
        cookiesEnabled: Boolean,
    ): Boolean = onBrowserSyncViewport(
        tabId,
        url,
        xCss,
        yCss,
        widthCss,
        heightCss,
        visible,
        desktopMode,
        zoomPercent,
        cookiesEnabled,
    )

    @JavascriptInterface
    fun browserNavigate(tabId: String, url: String): Boolean =
        onBrowserNavigate(tabId, url)

    @JavascriptInterface
    fun floatingWebNavigate(tabId: String, url: String): Boolean =
        onFloatingWebNavigate(tabId, url)

    @JavascriptInterface
    fun browserOpenInChrome(url: String): Boolean =
        onBrowserOpenInChrome(url)

    @JavascriptInterface
    fun browserBack(tabId: String): Boolean =
        onBrowserBack(tabId)

    @JavascriptInterface
    fun browserForward(tabId: String): Boolean =
        onBrowserForward(tabId)

    @JavascriptInterface
    fun browserReload(tabId: String): Boolean =
        onBrowserReload(tabId)

    @JavascriptInterface
    fun browserStop(tabId: String): Boolean =
        onBrowserStop(tabId)

    @JavascriptInterface
    fun browserCloseTab(tabId: String): Boolean =
        onBrowserCloseTab(tabId)

    @JavascriptInterface
    fun browserHideAll(): Boolean =
        onBrowserHideAll()

    @JavascriptInterface
    fun browserSetZoom(tabId: String, zoomPercent: Int): Boolean =
        onBrowserSetZoom(tabId, zoomPercent)

    @JavascriptInterface
    fun browserSetDesktopMode(tabId: String, desktopMode: Boolean): Boolean =
        onBrowserSetDesktopMode(tabId, desktopMode)

    @JavascriptInterface
    fun browserSetForceDesktopUserAgent(tabId: String, forceDesktopUa: Boolean): Boolean =
        onBrowserSetForceDesktopUserAgent(tabId, forceDesktopUa)

    @JavascriptInterface
    fun browserSetDesktopViewportWidth(tabId: String, widthPx: Int): Boolean =
        onBrowserSetDesktopViewportWidth(tabId, widthPx)

    @JavascriptInterface
    fun browserSetDefaultDesktopConfig(
        desktopMode: Boolean,
        forceDesktopUa: Boolean,
        viewportWidthPx: Int,
        zoomPercent: Int,
    ): Boolean = onBrowserSetDefaultDesktopConfig(desktopMode, forceDesktopUa, viewportWidthPx, zoomPercent)

    @JavascriptInterface
    fun browserSetCookiesEnabled(enabled: Boolean): Boolean =
        onBrowserSetCookiesEnabled(enabled)

    @JavascriptInterface
    fun browserSetYouTubeCompatCookies(enabled: Boolean): Boolean =
        onBrowserSetYouTubeCompatCookies(enabled)

    @JavascriptInterface
    fun browserClearData(clearCache: Boolean, clearCookies: Boolean, clearHistory: Boolean): Boolean =
        onBrowserClearData(clearCache, clearCookies, clearHistory)

    @JavascriptInterface
    fun browserClearCacheOnly(): Boolean =
        onBrowserClearCacheOnly()

    @JavascriptInterface
    fun browserGetDiagnosticsJson(): String =
        onBrowserGetDiagnosticsJson()

    @JavascriptInterface
    fun browserDiagnose(): String =
        onBrowserDiagnose()

    @JavascriptInterface
    fun browserRepair(tabId: String): Boolean =
        onBrowserRepair(tabId)

    @JavascriptInterface
    fun browserOpenWebViewUpdates(): Boolean =
        onBrowserOpenWebViewUpdates()

    @JavascriptInterface
    fun browserGetDownloadsJson(): String =
        onBrowserGetDownloadsJson()

    @JavascriptInterface
    fun browserStartDownload(url: String, fileName: String, mimeType: String): Boolean =
        onBrowserStartDownload(url, fileName, mimeType)

    @JavascriptInterface
    fun browserOpenDownload(downloadId: Long): Boolean =
        onBrowserOpenDownload(downloadId)

    @JavascriptInterface
    fun browserCancelDownload(downloadId: Long): Boolean =
        onBrowserCancelDownload(downloadId)

    // --- Universal Android App Library & Floating Windows Engine ---

    @JavascriptInterface
    fun getInstalledAndroidAppsJson(): String =
        onGetInstalledAndroidAppsJson()

    @JavascriptInterface
    fun launchAndroidAppWithOptions(
        packageName: String,
        mode: String,
        xPx: Int,
        yPx: Int,
        widthPx: Int,
        heightPx: Int,
    ): String = onLaunchAndroidAppWithOptions(packageName, mode, xPx, yPx, widthPx, heightPx)

    @JavascriptInterface
    fun getAndroidFloatingSessionsJson(): String =
        onGetAndroidFloatingSessionsJson()

    @JavascriptInterface
    fun updateAndroidFloatingSession(
        packageName: String,
        action: String,
        xPx: Int,
        yPx: Int,
        widthPx: Int,
        heightPx: Int,
    ): Boolean = onUpdateAndroidFloatingSession(packageName, action, xPx, yPx, widthPx, heightPx)

    @JavascriptInterface
    fun openAndroidAppSettings(packageName: String): Boolean =
        onOpenAndroidAppSettings(packageName)

    // --- Advanced Gamepad Mapping System (official InputDevice APIs & optional overlay) ---

    @JavascriptInterface
    fun getConnectedGamepadsJson(): String =
        onGetConnectedGamepadsJson()

    @JavascriptInterface
    fun getGamepadCapabilitiesJson(): String =
        onGetGamepadCapabilitiesJson()

    @JavascriptInterface
    fun getGamepadProfilesJson(): String =
        onGetGamepadProfilesJson()

    @JavascriptInterface
    fun saveGamepadProfileJson(profileJson: String): Boolean =
        onSaveGamepadProfileJson(profileJson)

    @JavascriptInterface
    fun resetGamepadProfile(profileId: String): Boolean =
        onResetGamepadProfile(profileId)

    @JavascriptInterface
    fun setActiveGamepadProfile(profileId: String): Boolean =
        onSetActiveGamepadProfile(profileId)

    @JavascriptInterface
    fun startGamepadOverlay(profileId: String): Boolean =
        if (windowCompat.canDrawOverlays()) onStartGamepadOverlay(profileId) else false

    @JavascriptInterface
    fun stopGamepadOverlay(): Boolean =
        onStopGamepadOverlay()

    @JavascriptInterface
    fun isGamepadOverlayRunning(): Boolean =
        onIsGamepadOverlayRunning()

    // --- NEXORA Game Booster 1.0 (official Android telemetry, safe internal cleanup, settings shortcuts) ---

    @JavascriptInterface
    fun getGameBoosterTelemetryJson(): String =
        onGetGameBoosterTelemetryJson()

    @JavascriptInterface
    fun optimizeNexoraMemoryJson(): String =
        onOptimizeNexoraMemoryJson()

    @JavascriptInterface
    fun openSystemSettings(target: String): Boolean =
        onOpenSystemSettings(target)

    // --- Auto APK Architecture Detection & Verified PackageInstaller Handoff ---

    @JavascriptInterface
    fun getAutoApkDetectionJson(): String =
        onGetAutoApkDetectionJson()

    @JavascriptInterface
    fun downloadAndInstallAutoApk(
        downloadUrl: String,
        fileName: String,
        expectedAbi: String,
        expectedSha256: String,
    ): String = onDownloadAndInstallAutoApk(downloadUrl, fileName, expectedAbi, expectedSha256)

    @JavascriptInterface
    fun launchNexoraApp(): Boolean =
        onLaunchNexoraApp()

    // --- OTA Auto-Update System (GitHub Releases + SHA-256 + Signer Parity + PackageInstaller) ---

    @JavascriptInterface
    fun otaGetAppInfoJson(): String =
        onOtaGetAppInfoJson()

    @JavascriptInterface
    fun otaGetPrefsJson(): String =
        onOtaGetPrefsJson()

    @JavascriptInterface
    fun otaSavePrefsJson(prefsJson: String): Boolean =
        onOtaSavePrefsJson(prefsJson)

    @JavascriptInterface
    fun otaCheckForUpdates(channel: String): Boolean =
        onOtaCheckForUpdates(channel)

    @JavascriptInterface
    fun otaStartDownload(updateJson: String): Boolean =
        onOtaStartDownload(updateJson)

    @JavascriptInterface
    fun otaPauseDownload(): Boolean =
        onOtaPauseDownload()

    @JavascriptInterface
    fun otaResumeDownload(): Boolean =
        onOtaResumeDownload()

    @JavascriptInterface
    fun otaCancelDownload(): Boolean =
        onOtaCancelDownload()

    @JavascriptInterface
    fun otaVerifyAndInstall(expectedSha256: String, expectedSizeBytes: Long): Boolean =
        onOtaVerifyAndInstall(expectedSha256, expectedSizeBytes)

    @JavascriptInterface
    fun otaCanRequestPackageInstalls(): Boolean =
        onOtaCanRequestPackageInstalls()

    @JavascriptInterface
    fun otaOpenInstallUnknownAppsSettings(): Boolean =
        onOtaOpenInstallUnknownAppsSettings()

    @JavascriptInterface
    fun xgameGetInstalledGamesJson(): String =
        onXgameGetInstalledGamesJson()

    @JavascriptInterface
    fun xgameGetExtendedTelemetryJson(): String =
        onXgameGetExtendedTelemetryJson()

    @JavascriptInterface
    fun xgameSetOverlayEnabled(enabled: Boolean): Boolean =
        onXgameSetOverlayEnabled(enabled)

    @JavascriptInterface
    fun xgameIsOverlayRunning(): Boolean =
        onXgameIsOverlayRunning()

    @JavascriptInterface
    fun xgameSetMediaVolumePercent(percent: Int): Boolean =
        onXgameSetMediaVolumePercent(percent)

    @JavascriptInterface
    fun xgameSetWindowBrightnessPercent(percent: Int): Boolean =
        onXgameSetWindowBrightnessPercent(percent)

    @JavascriptInterface
    fun xgameGetDndAccessStatus(): Boolean =
        onXgameGetDndAccessStatus()

    @JavascriptInterface
    fun xgameMeasureNetworkLatencyJson(): String =
        onXgameMeasureNetworkLatencyJson()

    @JavascriptInterface
    fun xgameReturnToNexora(): Boolean =
        onXgameReturnToNexora()

    @JavascriptInterface
    fun keymapperGetInputDevicesJson(): String =
        onKeymapperGetInputDevicesJson()

    @JavascriptInterface
    fun keymapperGetProfilesJson(): String =
        onKeymapperGetProfilesJson()

    @JavascriptInterface
    fun keymapperSaveProfilesJson(rawJson: String): Boolean =
        onKeymapperSaveProfilesJson(rawJson)

    @JavascriptInterface
    fun keymapperUpsertProfileJson(profileJson: String): Boolean =
        onKeymapperUpsertProfileJson(profileJson)

    @JavascriptInterface
    fun keymapperDeleteProfile(profileId: String): Boolean =
        onKeymapperDeleteProfile(profileId)

    @JavascriptInterface
    fun keymapperGetActiveProfileId(): String =
        onKeymapperGetActiveProfileId()

    @JavascriptInterface
    fun keymapperSetActiveProfileId(profileId: String): Boolean =
        onKeymapperSetActiveProfileId(profileId)

    @JavascriptInterface
    fun keymapperIsAccessibilityEnabled(): Boolean =
        onKeymapperIsAccessibilityEnabled()

    @JavascriptInterface
    fun keymapperOpenAccessibilitySettings(): Boolean =
        onKeymapperOpenAccessibilitySettings()

    @JavascriptInterface
    fun keymapperSetArmed(armed: Boolean): Boolean =
        onKeymapperSetArmed(armed)

    @JavascriptInterface
    fun keymapperEmergencyStop(): Boolean =
        onKeymapperEmergencyStop()

    @JavascriptInterface
    fun keymapperSetOverlayEnabled(enabled: Boolean, profileName: String): Boolean =
        onKeymapperSetOverlayEnabled(enabled, profileName)

    @JavascriptInterface
    fun keymapperIsOverlayRunning(): Boolean =
        onKeymapperIsOverlayRunning()

    @JavascriptInterface
    fun keymapperGetCompatibilityJson(): String =
        onKeymapperGetCompatibilityJson()

    @JavascriptInterface
    fun keymapperHasOverlayPermission(): Boolean =
        onKeymapperHasOverlayPermission()

    @JavascriptInterface
    fun keymapperOpenOverlaySettings(): Boolean =
        onKeymapperOpenOverlaySettings()

    @JavascriptInterface
    fun keymapperUpdateOverlayConfigJson(profileJson: String): Boolean =
        onKeymapperUpdateOverlayConfigJson(profileJson)

    @JavascriptInterface
    fun keymapperSetOverlayEditMode(editing: Boolean): Boolean =
        onKeymapperSetOverlayEditMode(editing)

    @JavascriptInterface
    fun keymapperSetOverlayLocked(locked: Boolean): Boolean =
        onKeymapperSetOverlayLocked(locked)

    @JavascriptInterface
    fun pshubGetPpssppStatusJson(): String =
        onPshubGetPpssppStatusJson()

    @JavascriptInterface
    fun pshubRetryCoreInitJson(): String =
        onPshubRetryCoreInitJson()

    @JavascriptInterface
    fun pshubScanFilesJson(): String =
        onPshubScanFilesJson()

    @JavascriptInterface
    fun pshubVerifyJniJson(): String =
        onPshubVerifyJniJson()

    @JavascriptInterface
    fun pshubVerifyAssetsJson(): String =
        onPshubVerifyAssetsJson()

    @JavascriptInterface
    fun pshubRepairAssetsJson(): String =
        onPshubRepairAssetsJson()

    @JavascriptInterface
    fun pshubRestartCoreJson(): String =
        onPshubRestartCoreJson()

    @JavascriptInterface
    fun pshubValidateCoreJson(): String =
        onPshubValidateCoreJson()

    @JavascriptInterface
    fun pshubRunLaunchTestJson(): String =
        onPshubRunLaunchTestJson()

    @JavascriptInterface
    fun pshubLaunchGameUriJson(uri: String, preferredPackage: String): String =
        onPshubLaunchGameUriJson(uri, preferredPackage.ifBlank { null })

    @JavascriptInterface
    fun pshubOpenOfficialInstall(preferPlayStore: Boolean): Boolean =
        onPshubOpenOfficialInstall(preferPlayStore)

    @JavascriptInterface
    fun pshubOpenPpssppSettings(): Boolean =
        onPshubOpenPpssppSettings()

    @JavascriptInterface
    fun pshubOpenSafFolderPicker(): Boolean =
        onPshubOpenSafFolderPicker()

    @JavascriptInterface
    fun pshubRescanLastFolder(): Boolean =
        onPshubRescanLastFolder()

    @JavascriptInterface
    fun pshubGetLibraryJson(): String =
        onPshubGetLibraryJson()

    @JavascriptInterface
    fun pshubSaveLibraryJson(rawJson: String): Boolean =
        onPshubSaveLibraryJson(rawJson)

    @JavascriptInterface
    fun pshubGetSettingsJson(): String =
        onPshubGetSettingsJson()

    @JavascriptInterface
    fun pshubSaveSettingsJson(rawJson: String): Boolean =
        onPshubSaveSettingsJson(rawJson)

    @JavascriptInterface
    fun pshubApplyPresetJson(presetId: String): String =
        onPshubApplyPresetJson(presetId)

    @JavascriptInterface
    fun pshubGetControllerProfileJson(): String =
        onPshubGetControllerProfileJson()

    @JavascriptInterface
    fun pshubSaveControllerProfileJson(rawJson: String): Boolean =
        onPshubSaveControllerProfileJson(rawJson)

    @JavascriptInterface
    fun pshubGetSaveOverviewJson(): String =
        onPshubGetSaveOverviewJson()

    @JavascriptInterface
    fun pshubDeleteSaveState(fileName: String): Boolean =
        onPshubDeleteSaveState(fileName)

    @JavascriptInterface
    fun pshubRequestBackupSaf(): Boolean =
        onPshubRequestBackupSaf()

    @JavascriptInterface
    fun pshubRequestRestoreSaf(): Boolean =
        onPshubRequestRestoreSaf()
}
`,
  },
];
