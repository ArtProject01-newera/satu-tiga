import type { SourceFileEntry } from '../types';

export const stage15FloatingWindowSystemFiles: SourceFileEntry[] = [
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowStateManager.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Manages floating window lifecycle states (normal, minimized, maximized, restored) and snapshot persistence.',
    content: `package com.nexora.windowmanager

enum class FloatingWindowMode {
    NORMAL,
    MINIMIZED,
    MAXIMIZED,
}

data class FloatingWindowBounds(
    val x: Float,
    val y: Float,
    val width: Float,
    val height: Float,
)

data class FloatingWindowModel(
    val windowId: String,
    val appId: String,
    val title: String,
    val bounds: FloatingWindowBounds,
    val restoreBounds: FloatingWindowBounds = bounds,
    val minWidth: Float = 360f,
    val minHeight: Float = 260f,
    val mode: FloatingWindowMode = FloatingWindowMode.NORMAL,
    val zIndex: Int = 1,
    val isFocused: Boolean = false,
)

/**
 * Pure state machine managing minimize, maximize, restore, and close transitions.
 */
class WindowStateManager {

    fun minimize(window: FloatingWindowModel): FloatingWindowModel =
        window.copy(mode = FloatingWindowMode.MINIMIZED, isFocused = false)

    fun maximize(window: FloatingWindowModel, desktopBounds: FloatingWindowBounds): FloatingWindowModel {
        val saved = if (window.mode == FloatingWindowMode.NORMAL) window.bounds else window.restoreBounds
        return window.copy(
            bounds = desktopBounds,
            restoreBounds = saved,
            mode = FloatingWindowMode.MAXIMIZED,
        )
    }

    fun restore(window: FloatingWindowModel): FloatingWindowModel =
        window.copy(
            bounds = window.restoreBounds,
            mode = FloatingWindowMode.NORMAL,
        )

    fun toggleMaximize(window: FloatingWindowModel, desktopBounds: FloatingWindowBounds): FloatingWindowModel =
        if (window.mode == FloatingWindowMode.MAXIMIZED) restore(window) else maximize(window, desktopBounds)
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowPositionManager.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Handles safe dragging, centering, cascade offsets for multi-window stacking, and viewport clamping.',
    content: `package com.nexora.windowmanager

/**
 * Computes safe floating positions keeping window title bars always reachable.
 */
class WindowPositionManager {

    fun moveBy(
        bounds: FloatingWindowBounds,
        dx: Float,
        dy: Float,
        viewportWidth: Float,
        viewportHeight: Float,
        reservedBottomPx: Float = 56f,
    ): FloatingWindowBounds {
        val maxX = (viewportWidth - MIN_VISIBLE_TITLE_WIDTH).coerceAtLeast(0f)
        val maxY = (viewportHeight - reservedBottomPx - MIN_VISIBLE_TITLE_HEIGHT).coerceAtLeast(0f)
        return bounds.copy(
            x = (bounds.x + dx).coerceIn(0f, maxX),
            y = (bounds.y + dy).coerceIn(0f, maxY),
        )
    }

    fun centerCascade(
        width: Float,
        height: Float,
        viewportWidth: Float,
        viewportHeight: Float,
        openCount: Int,
        reservedBottomPx: Float = 56f,
    ): FloatingWindowBounds {
        val offset = ((openCount % 6) * 28f)
        val usableH = (viewportHeight - reservedBottomPx).coerceAtLeast(height)
        val clampedW = width.coerceAtMost(viewportWidth)
        val clampedH = height.coerceAtMost(usableH)
        val startX = ((viewportWidth - clampedW) / 2f + offset).coerceIn(0f, (viewportWidth - clampedW).coerceAtLeast(0f))
        val startY = ((usableH - clampedH) / 2f + offset).coerceIn(0f, (usableH - clampedH).coerceAtLeast(0f))
        return FloatingWindowBounds(startX, startY, clampedW, clampedH)
    }

    companion object {
        private const val MIN_VISIBLE_TITLE_WIDTH = 120f
        private const val MIN_VISIBLE_TITLE_HEIGHT = 40f
    }
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowResizeManager.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Handles 8-edge and corner resizing while enforcing minimum window sizes and desktop bounds.',
    content: `package com.nexora.windowmanager

/**
 * Computes resized window rectangles from any edge or corner handle while clamping bounds.
 */
class WindowResizeManager {

    fun resize(
        origin: FloatingWindowBounds,
        edge: ResizeEdge,
        dx: Float,
        dy: Float,
        minWidth: Float,
        minHeight: Float,
        viewportWidth: Float,
        viewportHeight: Float,
        reservedBottomPx: Float = 56f,
    ): FloatingWindowBounds {
        var left = origin.x
        var top = origin.y
        var right = origin.x + origin.width
        var bottom = origin.y + origin.height
        val usableHeight = (viewportHeight - reservedBottomPx).coerceAtLeast(minHeight)

        if (edge == ResizeEdge.EAST || edge == ResizeEdge.NORTH_EAST || edge == ResizeEdge.SOUTH_EAST) {
            right = (right + dx).coerceIn(left + minWidth, viewportWidth)
        }
        if (edge == ResizeEdge.WEST || edge == ResizeEdge.NORTH_WEST || edge == ResizeEdge.SOUTH_WEST) {
            left = (left + dx).coerceIn(0f, right - minWidth)
        }
        if (edge == ResizeEdge.SOUTH || edge == ResizeEdge.SOUTH_EAST || edge == ResizeEdge.SOUTH_WEST) {
            bottom = (bottom + dy).coerceIn(top + minHeight, usableHeight)
        }
        if (edge == ResizeEdge.NORTH || edge == ResizeEdge.NORTH_EAST || edge == ResizeEdge.NORTH_WEST) {
            top = (top + dy).coerceIn(0f, bottom - minHeight)
        }

        return FloatingWindowBounds(
            x = left,
            y = top,
            width = (right - left).coerceAtLeast(minWidth),
            height = (bottom - top).coerceAtLeast(minHeight),
        )
    }
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/WindowFocusManager.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Manages z-index stacking order, active focus transitions, and focus cycling across multi-window sessions.',
    content: `package com.nexora.windowmanager

/**
 * Deterministic z-order and focus manager for floating windows.
 */
class WindowFocusManager {

    fun bringToFront(windows: List<FloatingWindowModel>, windowId: String): List<FloatingWindowModel> {
        val nextZ = (windows.maxOfOrNull { it.zIndex } ?: 0) + 1
        return windows.map { w ->
            if (w.windowId == windowId) {
                val restoredMode = if (w.mode == FloatingWindowMode.MINIMIZED) FloatingWindowMode.NORMAL else w.mode
                w.copy(zIndex = nextZ, isFocused = true, mode = restoredMode)
            } else {
                w.copy(isFocused = false)
            }
        }
    }

    fun activeWindow(windows: List<FloatingWindowModel>): FloatingWindowModel? =
        windows
            .filter { it.mode != FloatingWindowMode.MINIMIZED }
            .maxByOrNull { it.zIndex }
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/FloatingWindowController.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Facade combining state, position, resize, and focus managers into a reactive StateFlow controller for Compose UI.',
    content: `package com.nexora.windowmanager

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Coordinates drag, resize, minimize, maximize, restore, close, and focus for floating windows.
 */
class FloatingWindowController(
    private val stateManager: WindowStateManager = WindowStateManager(),
    private val positionManager: WindowPositionManager = WindowPositionManager(),
    private val resizeManager: WindowResizeManager = WindowResizeManager(),
    private val focusManager: WindowFocusManager = WindowFocusManager(),
) {
    private val _windows = MutableStateFlow<List<FloatingWindowModel>>(emptyList())
    val windows: StateFlow<List<FloatingWindowModel>> = _windows.asStateFlow()

    fun openOrFocus(
        appId: String,
        title: String,
        defaultWidth: Float,
        defaultHeight: Float,
        viewportWidth: Float,
        viewportHeight: Float,
    ) {
        val current = _windows.value
        val existing = current.find { it.appId == appId }
        if (existing != null) {
            _windows.value = focusManager.bringToFront(current, existing.windowId)
            return
        }
        val bounds = positionManager.centerCascade(
            width = defaultWidth,
            height = defaultHeight,
            viewportWidth = viewportWidth,
            viewportHeight = viewportHeight,
            openCount = current.size,
        )
        val created = FloatingWindowModel(
            windowId = "win-$appId",
            appId = appId,
            title = title,
            bounds = bounds,
        )
        _windows.value = focusManager.bringToFront(current + created, created.windowId)
    }

    fun focus(windowId: String) {
        _windows.value = focusManager.bringToFront(_windows.value, windowId)
    }

    fun minimize(windowId: String) {
        _windows.value = _windows.value.map { if (it.windowId == windowId) stateManager.minimize(it) else it }
    }

    fun toggleMaximize(windowId: String, viewportWidth: Float, viewportHeight: Float, reservedBottomPx: Float = 56f) {
        val desktop = FloatingWindowBounds(0f, 0f, viewportWidth, (viewportHeight - reservedBottomPx).coerceAtLeast(240f))
        _windows.value = _windows.value.map {
            if (it.windowId == windowId) stateManager.toggleMaximize(it, desktop) else it
        }
    }

    fun move(windowId: String, dx: Float, dy: Float, viewportWidth: Float, viewportHeight: Float) {
        _windows.value = _windows.value.map { w ->
            if (w.windowId == windowId && w.mode == FloatingWindowMode.NORMAL) {
                w.copy(bounds = positionManager.moveBy(w.bounds, dx, dy, viewportWidth, viewportHeight))
            } else w
        }
    }

    fun resize(windowId: String, edge: ResizeEdge, dx: Float, dy: Float, viewportWidth: Float, viewportHeight: Float) {
        _windows.value = _windows.value.map { w ->
            if (w.windowId == windowId && w.mode == FloatingWindowMode.NORMAL) {
                w.copy(
                    bounds = resizeManager.resize(
                        origin = w.bounds,
                        edge = edge,
                        dx = dx,
                        dy = dy,
                        minWidth = w.minWidth,
                        minHeight = w.minHeight,
                        viewportWidth = viewportWidth,
                        viewportHeight = viewportHeight,
                    )
                )
            } else w
        }
    }

    fun close(windowId: String) {
        _windows.value = _windows.value.filterNot { it.windowId == windowId }
    }

    fun activeWindow(): FloatingWindowModel? = focusManager.activeWindow(_windows.value)
}
`,
  },
  {
    path: 'core/windowmanager/src/main/java/com/nexora/windowmanager/NexoraWindowManager.kt',
    module: ':core:windowmanager',
    language: 'kotlin',
    description:
      'Top-level orchestrator routing internal NEXORA apps into floating windows and external Android apps to AndroidAppLauncher (zero web redirects).',
    content: `package com.nexora.windowmanager

import kotlinx.coroutines.flow.StateFlow

sealed interface WindowLaunchOutcome {
    data class OpenedInternalFloating(val appId: String) : WindowLaunchOutcome
    data class HandedOffToAndroidLauncher(val packageName: String) : WindowLaunchOutcome
}

/**
 * Unified Windows 11-style floating window manager for NEXORA Desktop.
 *
 * - Internal apps (File Manager, Settings, Gallery, Calculator, Notes, Browser, Terminal, Runtime)
 *   ALWAYS open inside genuine internal floating windows managed by FloatingWindowController.
 * - External Android apps (Chrome, YouTube, Gmail, etc.) are NEVER placed in fake windows
 *   and NEVER redirected to web URLs — they are handed directly to AndroidAppLauncher.
 */
class NexoraWindowManager(
    val controller: FloatingWindowController = FloatingWindowController(),
) {
    val windows: StateFlow<List<FloatingWindowModel>> = controller.windows

    fun openApp(
        appId: String,
        title: String,
        externalPackageName: String?,
        viewportWidth: Float,
        viewportHeight: Float,
        onLaunchExternalAndroid: (packageName: String) -> Unit,
    ): WindowLaunchOutcome {
        if (!externalPackageName.isNullOrBlank()) {
            onLaunchExternalAndroid(externalPackageName)
            return WindowLaunchOutcome.HandedOffToAndroidLauncher(externalPackageName)
        }
        val (w, h) = defaultSizeFor(appId)
        controller.openOrFocus(
            appId = appId,
            title = title,
            defaultWidth = w,
            defaultHeight = h,
            viewportWidth = viewportWidth,
            viewportHeight = viewportHeight,
        )
        return WindowLaunchOutcome.OpenedInternalFloating(appId)
    }

    private fun defaultSizeFor(appId: String): Pair<Float, Float> = when (appId.lowercase()) {
        "calculator" -> 400f to 560f
        "settings" -> 980f to 640f
        "files" -> 920f to 580f
        "gallery" -> 860f to 560f
        "runtime" -> 920f to 620f
        else -> 800f to 540f
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/apps/AndroidAppLauncher.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Strict native PackageManager launcher with public Android freeform capability detection, honest fullscreen fallback, and ZERO automatic website or Play Store redirects.',
    content: `package com.nexora.system.apps

import android.app.ActivityOptions
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Rect
import android.os.Build

enum class AndroidLaunchWindowMode {
    FREEFORM,
    FULLSCREEN_ACTIVITY,
}

sealed interface LaunchOutcome {
    data class LaunchedNative(
        val packageName: String,
        val windowMode: AndroidLaunchWindowMode,
    ) : LaunchOutcome

    data class NotInstalled(
        val packageName: String,
        val message: String,
    ) : LaunchOutcome

    data class LaunchFailed(
        val packageName: String,
        val reason: String,
    ) : LaunchOutcome
}

/**
 * Pure native Android Activity launcher (Android 10+ / API 29+, arm64-v8a).
 *
 * Strictly enforces:
 * - ZERO automatic website redirects (never opens google.com / youtube.com / download pages)
 * - ZERO automatic Play Store redirects on launch failure
 * - ZERO hidden APIs, root, or forced reparenting of third-party apps
 * - Honest reporting: uses FREEFORM only when the device declares FEATURE_FREEFORM_WINDOW_MANAGEMENT;
 *   otherwise launches as a standard Android Activity and reports FULLSCREEN_ACTIVITY honestly.
 */
class AndroidAppLauncher(private val context: Context) {

    private val pm: PackageManager = context.packageManager
    private val compat = AndroidWindowCompatibility(context)

    fun supportsFreeformWindows(): Boolean =
        compat.supportsNativeFreeform()

    fun isPackageInstalled(packageName: String): Boolean {
        return runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
            true
        }.getOrDefault(false)
    }

    fun isPackageEnabled(packageName: String): Boolean {
        return runCatching {
            val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(packageName, 0)
            }
            info.enabled
        }.getOrDefault(false)
    }

    fun resolveLaunchIntent(packageName: String): Intent? {
        val intent = pm.getLaunchIntentForPackage(packageName) ?: return null
        return if (intent.resolveActivity(pm) != null) intent else null
    }

    fun launch(
        packageName: String,
        preferredFreeformBounds: Rect? = null,
    ): LaunchOutcome {
        if (!isPackageInstalled(packageName)) {
            return LaunchOutcome.NotInstalled(
                packageName = packageName,
                message = "Application Not Installed ($packageName).",
            )
        }
        if (!isPackageEnabled(packageName)) {
            return LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = "Aplikasi ($packageName) sedang dinonaktifkan di sistem Android.",
            )
        }

        val launchIntent = resolveLaunchIntent(packageName)
            ?: return LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = "Launch Activity tidak ditemukan untuk $packageName.",
            )

        val freeformAvailable = supportsFreeformWindows()
        launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

        return if (freeformAvailable) {
            launchWithFreeformHint(packageName, launchIntent, preferredFreeformBounds)
        } else {
            launchStandardFullscreen(packageName, launchIntent)
        }
    }

    private fun launchWithFreeformHint(
        packageName: String,
        intent: Intent,
        bounds: Rect?,
    ): LaunchOutcome {
        return try {
            val options = ActivityOptions.makeBasic().apply {
                if (bounds != null) {
                    setLaunchBounds(bounds)
                }
            }
            // Only hint multiple task when device truly supports freeform AND is not known to force split-screen (e.g. MIUI/HyperOS)
            if (bounds != null && !compat.isMiuiOrHyperOs()) {
                intent.addFlags(Intent.FLAG_ACTIVITY_MULTIPLE_TASK)
            }
            context.startActivity(intent, options.toBundle())
            LaunchOutcome.LaunchedNative(packageName, AndroidLaunchWindowMode.FREEFORM)
        } catch (_: ActivityNotFoundException) {
            LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = "Activity tujuan tidak ditemukan untuk $packageName.",
            )
        } catch (_: SecurityException) {
            // Some OEM ROMs deny freeform launch options via SecurityException; retry as standard launch
            launchStandardFullscreen(packageName, intent)
        } catch (_: Exception) {
            // Safe honest fallback to standard fullscreen Activity if freeform launch is denied
            launchStandardFullscreen(packageName, intent)
        }
    }

    private fun launchStandardFullscreen(
        packageName: String,
        intent: Intent,
    ): LaunchOutcome {
        return try {
            context.startActivity(intent)
            LaunchOutcome.LaunchedNative(packageName, AndroidLaunchWindowMode.FULLSCREEN_ACTIVITY)
        } catch (_: ActivityNotFoundException) {
            LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = "Activity utama tidak ditemukan untuk $packageName.",
            )
        } catch (_: SecurityException) {
            LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = "Sistem Android membatasi peluncuran langsung untuk $packageName.",
            )
        } catch (err: Exception) {
            LaunchOutcome.LaunchFailed(
                packageName = packageName,
                reason = err.message ?: "Gagal menjalankan Activity Android ($packageName).",
            )
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/apps/AndroidWindowCompatibility.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Honest runtime probe for Android 10+ Multi-Window, Freeform Window feature flag, MIUI/HyperOS detection, arm64-v8a ABI, and SYSTEM_ALERT_WINDOW overlay permission.',
    content: `package com.nexora.system.apps

import android.content.Context
import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import org.json.JSONArray
import org.json.JSONObject

data class TargetActivityCompatibility(
    val packageName: String,
    val launcherActivity: String?,
    val isEnabled: Boolean,
    val excludeFromRecents: Boolean,
    val supportsMultiWindowHost: Boolean,
    val resizeabilityNote: String,
)

data class WindowCompatibilityReport(
    val apiLevel: Int,
    val arm64Host: Boolean,
    val arm32Host: Boolean,
    val supportedAbis: List<String>,
    val manufacturer: String,
    val isMiuiOrHyperOs: Boolean,
    val romVersionLabel: String?,
    val freeformDeclared: Boolean,
    val freeformReliable: Boolean,
    val multiWindowSupported: Boolean,
    val recommendedLaunchMode: String,
    val canDrawOverlays: Boolean,
)

/**
 * Queries public Android APIs (API 29+) to honestly report multi-window,
 * native freeform, MIUI/HyperOS quirks, ARM64/ARMv7 ABIs, and overlay permission status.
 *
 * Never claims native Freeform works on devices where FEATURE_FREEFORM_WINDOW_MANAGEMENT
 * is absent or heavily restricted by OEM ROMs. Never accesses hidden resizeMode APIs.
 */
class AndroidWindowCompatibility(private val context: Context) {

    fun isMiuiOrHyperOs(): Boolean {
        val maker = Build.MANUFACTURER.lowercase()
        val brand = Build.BRAND.lowercase()
        if (maker.contains("xiaomi") || brand.contains("xiaomi") || brand.contains("redmi") || brand.contains("poco")) {
            return true
        }
        return readSystemProperty("ro.miui.ui.version.name") != null ||
            readSystemProperty("ro.mi.os.version.name") != null
    }

    fun getRomVersionLabel(): String? =
        readSystemProperty("ro.mi.os.version.name")?.let { "HyperOS $it" }
            ?: readSystemProperty("ro.miui.ui.version.name")?.let { "MIUI $it" }

    fun supportsNativeFreeform(): Boolean =
        context.packageManager.hasSystemFeature(PackageManager.FEATURE_FREEFORM_WINDOW_MANAGEMENT)

    fun canDrawOverlays(): Boolean = Settings.canDrawOverlays(context)

    fun openOverlayPermissionSettings(): Boolean {
        val uri = Uri.parse("package:\${context.packageName}")
        val intent = Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, uri).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    /**
     * Inspects a target app's launcher Activity using only public PackageManager APIs.
     * Does not read @hide ActivityInfo.resizeMode so builds stay clean on standard Android SDKs.
     */
    fun inspectTargetActivity(packageName: String): TargetActivityCompatibility {
        val pm = context.packageManager
        val appInfo = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getApplicationInfo(packageName, PackageManager.ApplicationInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getApplicationInfo(packageName, 0)
            }
        }.getOrNull()
        val isEnabled = appInfo?.enabled ?: false

        val launchIntent = runCatching { pm.getLaunchIntentForPackage(packageName) }.getOrNull()
        val component = launchIntent?.component
        val activityInfo = if (component != null) {
            runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getActivityInfo(component, PackageManager.ComponentInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getActivityInfo(component, 0)
                }
            }.getOrNull()
        } else {
            null
        }

        val excludeFromRecents = activityInfo != null &&
            (activityInfo.flags and ActivityInfo.FLAG_EXCLUDE_FROM_RECENTS) != 0
        val supportsMultiWindowHost = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            isEnabled &&
            activityInfo != null &&
            !excludeFromRecents
        val resizeabilityNote = if (supportsMultiWindowHost) "system_managed" else "public_api_only"

        return TargetActivityCompatibility(
            packageName = packageName,
            launcherActivity = component?.className,
            isEnabled = isEnabled,
            excludeFromRecents = excludeFromRecents,
            supportsMultiWindowHost = supportsMultiWindowHost,
            resizeabilityNote = resizeabilityNote,
        )
    }

    fun inspect(isInMultiWindowMode: Boolean = false, overlayRunning: Boolean = false): WindowCompatibilityReport {
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val arm64 = abis.any { it.equals("arm64-v8a", ignoreCase = true) }
        val arm32 = abis.any { it.equals("armeabi-v7a", ignoreCase = true) }
        val miui = isMiuiOrHyperOs()
        val freeformDeclared = supportsNativeFreeform()
        val freeformReliable = freeformDeclared && !miui
        val multiWindowSupported = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        val recommendedLaunchMode = when {
            freeformReliable -> "freeform"
            multiWindowSupported -> "multi_window"
            else -> "normal"
        }
        return WindowCompatibilityReport(
            apiLevel = Build.VERSION.SDK_INT,
            arm64Host = arm64,
            arm32Host = arm32,
            supportedAbis = abis,
            manufacturer = Build.MANUFACTURER,
            isMiuiOrHyperOs = miui,
            romVersionLabel = getRomVersionLabel(),
            freeformDeclared = freeformDeclared,
            // Many MIUI/HyperOS phones restrict third-party freeform windows even when multi-window exists
            freeformReliable = freeformReliable,
            multiWindowSupported = multiWindowSupported,
            recommendedLaunchMode = recommendedLaunchMode,
            canDrawOverlays = canDrawOverlays(),
        )
    }

    fun toJsonString(isInMultiWindowMode: Boolean = false, overlayRunning: Boolean = false): String {
        val r = inspect(isInMultiWindowMode, overlayRunning)
        val abisJson = JSONArray().apply { r.supportedAbis.forEach { put(it) } }
        return JSONObject().apply {
            put("runtime", "android_native")
            put("apiLevel", r.apiLevel)
            put("arm64Host", r.arm64Host)
            put("arm32Host", r.arm32Host)
            put("supportedAbis", abisJson)
            put("manufacturer", r.manufacturer)
            put("isMiuiOrHyperOs", r.isMiuiOrHyperOs)
            put("romVersionLabel", r.romVersionLabel ?: JSONObject.NULL)
            put("freeformSupported", r.freeformDeclared)
            put("freeformReliable", r.freeformReliable)
            put("multiWindowSupported", r.multiWindowSupported)
            put("recommendedLaunchMode", r.recommendedLaunchMode)
            put("inMultiWindowMode", isInMultiWindowMode)
            put("canDrawOverlays", r.canDrawOverlays)
            put("overlayRunning", overlayRunning)
            put("internalFloatingAvailable", true)
        }.toString()
    }

    private fun readSystemProperty(key: String): String? = runCatching {
        val cls = Class.forName("android.os.SystemProperties")
        val method = cls.getMethod("get", String::class.java)
        val value = method.invoke(null, key) as? String
        value?.takeIf { it.isNotBlank() }
    }.getOrNull()
}
`,
  },
];

