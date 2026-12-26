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
    private val getRuntimeDeviceReportProvider: () -> String = { "{}" },
    private val getRuntimeSnapshotProvider: () -> String = { "{}" },
    private val onInstallBuiltInRuntime: () -> Boolean = { false },
    private val onRepairBuiltInRuntime: () -> Boolean = { false },
    private val onUpdateBuiltInRuntime: () -> Boolean = { false },
    private val onUninstallBuiltInRuntime: () -> Boolean = { false },
    private val onValidateBuiltInRuntime: () -> Boolean = { false },
    private val onDownloadComponentRuntime: (String) -> Boolean = { false },
    private val onRunComponentTestsJson: () -> String = {
        """{"environment":"android_native","passedCount":0,"failedCount":0,"unsupportedCount":0,"allPassed":false,"results":[]}"""
    },
    private val onRunBox64ValidationJson: () -> String = {
        """{"environment":"android_native","status":"NEEDS_VALIDATION","statusLabel":"NEEDS VALIDATION","passedCount":0,"failedCount":0,"skippedCount":10,"summary":"Box64 validator belum terhubung.","checks":[],"manualActions":[]}"""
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
    private val onCancelWindowsInstall: (String) -> Boolean = { false },
    private val onGetInstalledWindowsAppsJson: () -> String = { "[]" },
    private val isNativeBrowserAvailable: () -> Boolean = { false },
    private val onBrowserSyncViewport: (String, String, Float, Float, Float, Float, Boolean, Boolean, Int, Boolean) -> Boolean = { _, _, _, _, _, _, _, _, _, _ -> false },
    private val onBrowserNavigate: (String, String) -> Boolean = { _, _ -> false },
    private val onBrowserBack: (String) -> Boolean = { false },
    private val onBrowserForward: (String) -> Boolean = { false },
    private val onBrowserReload: (String) -> Boolean = { false },
    private val onBrowserStop: (String) -> Boolean = { false },
    private val onBrowserCloseTab: (String) -> Boolean = { false },
    private val onBrowserHideAll: () -> Boolean = { false },
    private val onBrowserSetZoom: (String, Int) -> Boolean = { _, _ -> false },
    private val onBrowserSetDesktopMode: (String, Boolean) -> Boolean = { _, _ -> false },
    private val onBrowserSetCookiesEnabled: (Boolean) -> Boolean = { false },
    private val onBrowserClearData: (Boolean, Boolean, Boolean) -> Boolean = { _, _, _ -> false },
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
    fun runComponentTestsJson(): String =
        onRunComponentTestsJson()

    @JavascriptInterface
    fun runBox64ValidationJson(): String =
        onRunBox64ValidationJson()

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
    fun cancelWindowsInstall(installId: String): Boolean =
        onCancelWindowsInstall(installId)

    @JavascriptInterface
    fun getInstalledWindowsAppsJson(): String =
        onGetInstalledWindowsAppsJson()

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
    fun browserSetCookiesEnabled(enabled: Boolean): Boolean =
        onBrowserSetCookiesEnabled(enabled)

    @JavascriptInterface
    fun browserClearData(clearCache: Boolean, clearCookies: Boolean, clearHistory: Boolean): Boolean =
        onBrowserClearData(clearCache, clearCookies, clearHistory)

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
}
`,
  },
];
