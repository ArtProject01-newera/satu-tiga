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
        val packageName = explicitPackageName ?: EXTERNAL_PACKAGES[appId.lowercase()]
        return if (packageName != null) {
            launchAndroidApp(packageName)
        } else {
            launchInternalApp(appId)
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
    private val onLaunchWindowsExe: (String) -> String = {
        """{"status":"blocked","reasons":["Native EXE launcher belum terhubung."],"alternatives":["Jalankan pada APK Android 10+ arm64-v8a."]}"""
    },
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
    fun launchWindowsExe(exePath: String): String =
        onLaunchWindowsExe(exePath)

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
}
`,
  },
];
