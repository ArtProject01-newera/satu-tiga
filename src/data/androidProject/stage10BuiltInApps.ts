import type { SourceFileEntry } from '../types';

export const stage10BuiltInAppsFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/apps/BuiltInAppRegistry.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Registry aplikasi bawaan NEXORA: tepat 18 aplikasi di Start Menu, 4 shortcut desktop utama, dan pemisahan modul teknis ke backend/Advanced Settings.',
    content: `package com.nexora.desktop.apps

enum class AppSourceType {
    INTERNAL,
    ANDROID_INTENT,
}

data class BuiltInAppDescriptor(
    val id: String,
    val title: String,
    val category: String,
    val sourceType: AppSourceType,
    val showInStartMenu: Boolean,
    val showOnDesktop: Boolean,
    val pinnedOnTaskbar: Boolean = false,
    val androidPackage: String? = null,
    val webFallbackUrl: String? = null,
)

/**
 * NEXORA Built-In Applications Registry (Android 10+ / API 29+, arm64-v8a only).
 *
 * Strictly excludes developer/runtime/GPU/CI/APK/debug tools from Desktop and Start Menu.
 * Technical modules remain accessible through backend services or Advanced Settings.
 */
object BuiltInAppRegistry {

    val startMenuApps: List<BuiltInAppDescriptor> = listOf(
        BuiltInAppDescriptor("camera", "Camera", "Media", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("chrome", "Chrome", "Internet", AppSourceType.ANDROID_INTENT, showInStartMenu = true, showOnDesktop = true, pinnedOnTaskbar = true, androidPackage = "com.android.chrome", webFallbackUrl = "https://www.google.com/chrome/"),
        BuiltInAppDescriptor("clock", "Clock", "Utilities", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("settings", "Settings", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false, pinnedOnTaskbar = true),
        BuiltInAppDescriptor("themes", "Themes", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("playstore", "Play Store", "Internet", AppSourceType.ANDROID_INTENT, showInStartMenu = true, showOnDesktop = false, androidPackage = "com.android.vending", webFallbackUrl = "https://play.google.com/store"),
        BuiltInAppDescriptor("gmail", "Gmail", "Internet", AppSourceType.ANDROID_INTENT, showInStartMenu = true, showOnDesktop = false, androidPackage = "com.google.android.gm", webFallbackUrl = "https://mail.google.com/"),
        BuiltInAppDescriptor("youtube", "YouTube", "Media", AppSourceType.ANDROID_INTENT, showInStartMenu = true, showOnDesktop = false, androidPackage = "com.google.android.youtube", webFallbackUrl = "https://www.youtube.com/"),
        BuiltInAppDescriptor("files", "File Manager", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false, pinnedOnTaskbar = true),
        BuiltInAppDescriptor("gallery", "Gallery", "Media", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("feedback", "Services & Feedback", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("calendar", "Calendar", "Productivity", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("recorder", "Recorder", "Media", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("outlook", "Outlook", "Productivity", AppSourceType.ANDROID_INTENT, showInStartMenu = true, showOnDesktop = false, androidPackage = "com.microsoft.office.outlook", webFallbackUrl = "https://outlook.live.com/"),
        BuiltInAppDescriptor("calculator", "Calculator", "Utilities", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("notes", "Notes", "Productivity", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("weather", "Weather", "Utilities", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
        BuiltInAppDescriptor("scanner", "Scanner", "Utilities", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = false),
    )

    const val DESKTOP_SHORTCUTS_VERSION: Int = 3

    val desktopShortcuts: List<BuiltInAppDescriptor> = listOf(
        BuiltInAppDescriptor("thispc", "This PC", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("files", "File Explorer", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true, pinnedOnTaskbar = true),
        BuiltInAppDescriptor("settings", "Settings", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true, pinnedOnTaskbar = true),
        BuiltInAppDescriptor("controlpanel", "Control Panel", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("recycle", "Recycle Bin", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("taskmanager", "Task Manager", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("terminal", "Terminal", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("appstore", "App Store", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
        BuiltInAppDescriptor("browser", "Browser", "Internet", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true, pinnedOnTaskbar = true),
        BuiltInAppDescriptor("uninstaller", "Uninstaller", "System", AppSourceType.INTERNAL, showInStartMenu = true, showOnDesktop = true),
    )

    val desktopIconIds: Set<String> = desktopShortcuts.map { it.id }.toSet()

    /**
     * Non-canonical desktop shortcuts to remove during migration.
     * Excludes canonical desktop IDs ("files", "settings") and removes "chrome"
     * from the desktop (replaced by internal "browser") while keeping Chrome in Start Menu.
     */
    val legacyDeveloperDesktopIds: Set<String> = setOf(
        "runtime",
        "apk",
        "gpu",
        "sysinfo",
        "roadmap",
        "chrome",
    )

    val defaultTaskbarIds: List<String> = listOf("files", "browser", "settings")

    val hiddenDeveloperIds: Set<String> = setOf(
        "runtime",
        "gpu",
        "architecture",
        "apk",
        "sysinfo",
        "roadmap",
        "debug",
    )
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/apps/AndroidAppLauncher.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Peluncur aplikasi eksternal Android menggunakan PackageManager, Intent eksplisit, fallback Play Store resmi, dan persistensi DataStore.',
    content: `package com.nexora.system.apps

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build

sealed interface LaunchOutcome {
    data class LaunchedNative(val packageName: String) : LaunchOutcome
    data class OpenedPlayStoreFallback(val packageName: String) : LaunchOutcome
    data class OpenedWebFallback(val url: String) : LaunchOutcome
    data class Unavailable(val packageName: String, val reason: String) : LaunchOutcome
}

/**
 * Detects installed Android packages via PackageManager (no fake apps or duplicate shortcuts).
 * Requires Android 10+ (API 29) and <queries> entries on Android 11+ (API 30+).
 */
class AndroidAppLauncher(private val context: Context) {

    fun isPackageInstalled(packageName: String): Boolean {
        return try {
            val pm = context.packageManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        } catch (_: PackageManager.NameNotFoundException) {
            false
        }
    }

    fun launchOrFallback(
        packageName: String,
        webFallbackUrl: String? = null,
        allowWebFallback: Boolean = false,
    ): LaunchOutcome {
        val pm = context.packageManager
        if (!packageName.contains('.')) {
            return LaunchOutcome.Unavailable(
                packageName,
                "ID internal NEXORA tidak boleh diarahkan ke Intent eksternal atau Chrome."
            )
        }
        val launchIntent = pm.getLaunchIntentForPackage(packageName)
        if (launchIntent != null) {
            launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            return runCatching {
                context.startActivity(launchIntent)
                LaunchOutcome.LaunchedNative(packageName)
            }.getOrElse { error ->
                LaunchOutcome.Unavailable(packageName, error.message ?: "Gagal menjalankan Intent.")
            }
        }

        // Honest Play Store install flow if external app is not installed
        val marketIntent = Intent(
            Intent.ACTION_VIEW,
            Uri.parse("market://details?id=$packageName")
        ).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        if (allowWebFallback && marketIntent.resolveActivity(pm) != null) {
            return runCatching {
                context.startActivity(marketIntent)
                LaunchOutcome.OpenedPlayStoreFallback(packageName)
            }.getOrElse {
                LaunchOutcome.Unavailable(packageName, "Play Store tidak tersedia.")
            }
        }

        if (allowWebFallback && !webFallbackUrl.isNullOrBlank() && webFallbackUrl.startsWith("https://")) {
            val webIntent = Intent(Intent.ACTION_VIEW, Uri.parse(webFallbackUrl)).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (webIntent.resolveActivity(pm) != null) {
                context.startActivity(webIntent)
                return LaunchOutcome.OpenedWebFallback(webFallbackUrl)
            }
        }

        return LaunchOutcome.Unavailable(
            packageName,
            "Aplikasi belum terinstal dan tidak ada handler Play Store/browser."
        )
    }

    fun requestSystemUninstall(packageName: String): Boolean {
        val intent = Intent(Intent.ACTION_DELETE).apply {
            data = Uri.parse("package:$packageName")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return if (intent.resolveActivity(context.packageManager) != null) {
            context.startActivity(intent)
            true
        } else {
            false
        }
    }
}
`,
  },
];
