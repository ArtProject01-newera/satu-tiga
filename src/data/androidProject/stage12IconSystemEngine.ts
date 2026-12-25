import type { SourceFileEntry } from '../types';

export const stage12IconSystemEngineFiles: SourceFileEntry[] = [
  {
    path: 'core/ui/src/main/java/com/nexora/ui/icons/IconCacheManager.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Thread-safe LRU ImageBitmap cache keyed by packageName + versionCode with safe memory limits for 3 GB RAM devices.',
    content: `package com.nexora.ui.icons

import android.util.LruCache
import androidx.compose.ui.graphics.ImageBitmap
import java.util.concurrent.ConcurrentHashMap

/**
 * Thread-safe LRU cache for resolved application icons.
 * Key format: "<source>:<identifier>:v<versionCode>@<targetPx>"
 *
 * Budget defaults to 12 MB so NEXORA stays light on entry-level
 * Android 10+ (API 29) arm64-v8a devices with 3 GB RAM.
 */
class IconCacheManager(
    maxMemoryBytes: Int = DEFAULT_CACHE_BUDGET_BYTES,
) {
    private val keyIndex = ConcurrentHashMap.newKeySet<String>()

    private val lruCache = object : LruCache<String, ImageBitmap>(maxMemoryBytes) {
        override fun sizeOf(key: String, value: ImageBitmap): Int {
            // Estimate 4 bytes per pixel (ARGB_8888).
            return (value.width * value.height * 4).coerceAtLeast(1024)
        }

        override fun entryRemoved(
            evicted: Boolean,
            key: String,
            oldValue: ImageBitmap,
            newValue: ImageBitmap?,
        ) {
            if (newValue == null) {
                keyIndex.remove(key)
            }
        }
    }

    fun get(key: String): ImageBitmap? = lruCache.get(key)

    fun put(key: String, bitmap: ImageBitmap) {
        keyIndex.add(key)
        lruCache.put(key, bitmap)
    }

    fun invalidatePackage(packageName: String) {
        val prefix = "pkg:$packageName:"
        val matchingKeys = keyIndex.filter { it.startsWith(prefix) }
        matchingKeys.forEach { key ->
            lruCache.remove(key)
            keyIndex.remove(key)
        }
    }

    fun clear() {
        lruCache.evictAll()
        keyIndex.clear()
    }

    fun trimForLowMemory() {
        lruCache.trimToSize(lruCache.maxSize() / 2)
    }

    fun currentSizeBytes(): Int = lruCache.size()

    companion object {
        const val DEFAULT_CACHE_BUDGET_BYTES = 12 * 1024 * 1024

        fun packageKey(packageName: String, versionCode: Long, targetPx: Int): String =
            "pkg:$packageName:v$versionCode@$targetPx"

        fun assetKey(group: String, id: String, targetPx: Int): String =
            "$group:$id@$targetPx"
    }
}
`,
  },
  {
    path: 'core/ui/src/main/java/com/nexora/ui/icons/AdaptiveIconRenderer.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Renders AdaptiveIconDrawable (foreground + background) and legacy Drawable icons to crisp ImageBitmap without cropping or distortion.',
    content: `package com.nexora.ui.icons

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Path
import android.graphics.RectF
import android.graphics.drawable.AdaptiveIconDrawable
import android.graphics.drawable.Drawable
import android.os.Build
import android.util.DisplayMetrics
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import kotlin.math.roundToInt

enum class IconMaskShape {
    NONE,
    SQUIRCLE,
    ROUNDED_SQUARE,
    CIRCLE,
}

/**
 * High-resolution icon renderer supporting:
 * - Android AdaptiveIconDrawable (API 26+, minSdk 29 guaranteed)
 * - Legacy bitmap/vector Drawables
 * - Density-aware scaling without aspect-ratio distortion or cropping
 */
object AdaptiveIconRenderer {

    /**
     * Picks the highest available density bucket for crisp rendering on high-DPI displays.
     */
    fun preferredDensity(context: Context): Int {
        val deviceDensity = context.resources.displayMetrics.densityDpi
        return maxOf(deviceDensity, DisplayMetrics.DENSITY_XXXHIGH)
    }

    fun renderToImageBitmap(
        drawable: Drawable,
        targetSizePx: Int,
        maskShape: IconMaskShape = IconMaskShape.ROUNDED_SQUARE,
    ): ImageBitmap {
        val safeSize = targetSizePx.coerceIn(48, 256)
        val bitmap = Bitmap.createBitmap(safeSize, safeSize, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && drawable is AdaptiveIconDrawable) {
            renderAdaptiveIcon(canvas, drawable, safeSize, maskShape)
        } else {
            renderLegacyDrawable(canvas, drawable, safeSize)
        }

        return bitmap.asImageBitmap()
    }

    private fun renderAdaptiveIcon(
        canvas: Canvas,
        adaptive: AdaptiveIconDrawable,
        size: Int,
        maskShape: IconMaskShape,
    ) {
        val saveCount = canvas.save()
        if (maskShape != IconMaskShape.NONE) {
            canvas.clipPath(buildMaskPath(size.toFloat(), maskShape))
        }

        // Expand slightly inside safe zone (72/108 ratio) so foreground artwork is never clipped.
        val inset = (-size * 0.25f).roundToInt()
        val full = size - inset

        adaptive.background?.let { bg ->
            bg.setBounds(inset, inset, full, full)
            bg.draw(canvas)
        }
        adaptive.foreground?.let { fg ->
            fg.setBounds(inset, inset, full, full)
            fg.draw(canvas)
        }

        canvas.restoreToCount(saveCount)
    }

    private fun renderLegacyDrawable(
        canvas: Canvas,
        drawable: Drawable,
        size: Int,
    ) {
        val intrinsicW = drawable.intrinsicWidth.takeIf { it > 0 } ?: size
        val intrinsicH = drawable.intrinsicHeight.takeIf { it > 0 } ?: size

        // Preserve original aspect ratio centered inside the transparent square canvas.
        val scale = minOf(size.toFloat() / intrinsicW.toFloat(), size.toFloat() / intrinsicH.toFloat())
        val drawW = (intrinsicW * scale).roundToInt().coerceAtLeast(1)
        val drawH = (intrinsicH * scale).roundToInt().coerceAtLeast(1)
        val left = (size - drawW) / 2
        val top = (size - drawH) / 2

        drawable.setBounds(left, top, left + drawW, top + drawH)
        drawable.draw(canvas)
    }

    private fun buildMaskPath(size: Float, shape: IconMaskShape): Path {
        val rect = RectF(0f, 0f, size, size)
        return Path().apply {
            when (shape) {
                IconMaskShape.CIRCLE -> addOval(rect, Path.Direction.CW)
                IconMaskShape.SQUIRCLE -> {
                    val radius = size * 0.26f
                    addRoundRect(rect, radius, radius, Path.Direction.CW)
                }
                IconMaskShape.ROUNDED_SQUARE -> {
                    val radius = size * 0.22f
                    addRoundRect(rect, radius, radius, Path.Direction.CW)
                }
                IconMaskShape.NONE -> addRect(rect, Path.Direction.CW)
            }
        }
    }
}
`,
  },
  {
    path: 'core/ui/src/main/java/com/nexora/ui/icons/AndroidPackageIconProvider.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Loads authentic application icons from Android PackageManager with adaptive/legacy support and live BroadcastReceiver cache invalidation.',
    content: `package com.nexora.ui.icons

import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.os.Build
import androidx.compose.ui.graphics.ImageBitmap
import androidx.core.content.ContextCompat

data class AndroidIconLoadResult(
    val packageName: String,
    val isInstalled: Boolean,
    val versionCode: Long,
    val icon: ImageBitmap?,
    val isAdaptive: Boolean,
)

/**
 * Loads authentic installed Android app icons directly from PackageManager.
 * Preserves official app colors, shapes, logos, and adaptive icon layers.
 */
class AndroidPackageIconProvider(
    private val context: Context,
    private val cacheManager: IconCacheManager,
) {
    private val pm: PackageManager = context.packageManager
    private var receiverRegistered = false

    private val packageChangeReceiver = object : BroadcastReceiver() {
        override fun onReceive(ctx: Context, intent: Intent) {
            val pkg = intent.data?.schemeSpecificPart ?: return
            when (intent.action) {
                Intent.ACTION_PACKAGE_ADDED,
                Intent.ACTION_PACKAGE_REMOVED,
                Intent.ACTION_PACKAGE_REPLACED,
                -> cacheManager.invalidatePackage(pkg)
            }
        }
    }

    fun registerPackageObserver() {
        if (receiverRegistered) return
        val filter = IntentFilter().apply {
            addAction(Intent.ACTION_PACKAGE_ADDED)
            addAction(Intent.ACTION_PACKAGE_REMOVED)
            addAction(Intent.ACTION_PACKAGE_REPLACED)
            addDataScheme("package")
        }
        ContextCompat.registerReceiver(
            context,
            packageChangeReceiver,
            filter,
            ContextCompat.RECEIVER_NOT_EXPORTED
        )
        receiverRegistered = true
    }

    fun unregisterPackageObserver() {
        if (!receiverRegistered) return
        runCatching { context.unregisterReceiver(packageChangeReceiver) }
        receiverRegistered = false
    }

    fun loadIcon(
        packageName: String,
        targetSizePx: Int = 192,
        activityComponent: ComponentName? = null,
    ): AndroidIconLoadResult {
        val packageInfo = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageInfo(packageName, PackageManager.PackageInfoFlags.of(0))
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageInfo(packageName, 0)
            }
        }.getOrNull() ?: return AndroidIconLoadResult(
            packageName = packageName,
            isInstalled = false,
            versionCode = -1L,
            icon = null,
            isAdaptive = false,
        )

        val versionCode = packageInfo.longVersionCode
        val cacheKey = IconCacheManager.packageKey(packageName, versionCode, targetSizePx)
        cacheManager.get(cacheKey)?.let { cached ->
            return AndroidIconLoadResult(
                packageName = packageName,
                isInstalled = true,
                versionCode = versionCode,
                icon = cached,
                isAdaptive = true,
            )
        }

        val drawable = runCatching {
            val preferredActivity = activityComponent ?: pm.getLaunchIntentForPackage(packageName)?.component
            if (preferredActivity != null) {
                pm.getActivityIcon(preferredActivity)
            } else {
                pm.getApplicationIcon(packageName)
            }
        }.getOrElse {
            runCatching { pm.getApplicationIcon(packageName) }.getOrNull()
        } ?: return AndroidIconLoadResult(
            packageName = packageName,
            isInstalled = true,
            versionCode = versionCode,
            icon = null,
            isAdaptive = false,
        )

        val isAdaptive = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            drawable is android.graphics.drawable.AdaptiveIconDrawable
        val rendered = AdaptiveIconRenderer.renderToImageBitmap(
            drawable = drawable,
            targetSizePx = targetSizePx,
            maskShape = if (isAdaptive) IconMaskShape.SQUIRCLE else IconMaskShape.NONE,
        )
        cacheManager.put(cacheKey, rendered)

        return AndroidIconLoadResult(
            packageName = packageName,
            isInstalled = true,
            versionCode = versionCode,
            icon = rendered,
            isAdaptive = isAdaptive,
        )
    }

    companion object {
        /** Verified official Android package IDs supported out of the box. */
        val KNOWN_ANDROID_PACKAGES: Map<String, String> = mapOf(
            "chrome" to "com.android.chrome",
            "gmail" to "com.google.android.gm",
            "youtube" to "com.google.android.youtube",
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
    path: 'core/ui/src/main/java/com/nexora/ui/icons/BuiltInIconRegistry.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Dedicated transparent vector drawable registry for all 12 NEXORA internal built-in applications.',
    content: `package com.nexora.ui.icons

import androidx.annotation.DrawableRes

data class BuiltInIconSpec(
    val appId: String,
    val label: String,
    val drawableName: String,
    @DrawableRes val fallbackResId: Int = 0,
)

/**
 * Registry of dedicated cohesive icons for NEXORA internal apps.
 * Never reuses generic gradient squares, emojis, or duplicate glyphs.
 */
object BuiltInIconRegistry {
    val entries: Map<String, BuiltInIconSpec> = linkedMapOf(
        "files" to BuiltInIconSpec("files", "File Manager", "ic_nexora_file_manager"),
        "gallery" to BuiltInIconSpec("gallery", "Gallery", "ic_nexora_gallery"),
        "notes" to BuiltInIconSpec("notes", "Notes", "ic_nexora_notes"),
        "calculator" to BuiltInIconSpec("calculator", "Calculator", "ic_nexora_calculator"),
        "clock" to BuiltInIconSpec("clock", "Clock", "ic_nexora_clock"),
        "recorder" to BuiltInIconSpec("recorder", "Recorder", "ic_nexora_recorder"),
        "camera" to BuiltInIconSpec("camera", "Camera", "ic_nexora_camera"),
        "scanner" to BuiltInIconSpec("scanner", "Scanner", "ic_nexora_scanner"),
        "themes" to BuiltInIconSpec("themes", "Themes", "ic_nexora_themes"),
        "weather" to BuiltInIconSpec("weather", "Weather", "ic_nexora_weather"),
        "uninstaller" to BuiltInIconSpec("uninstaller", "Uninstaller", "ic_nexora_uninstaller"),
        "feedback" to BuiltInIconSpec("feedback", "Services & Feedback", "ic_nexora_feedback"),
    )

    fun lookup(appId: String): BuiltInIconSpec? = entries[appId.lowercase()]
}
`,
  },
  {
    path: 'core/ui/src/main/java/com/nexora/ui/icons/WindowsIconRegistry.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Windows Fluent-style open-source icon registry mapping all 15 Windows system and utility applications.',
    content: `package com.nexora.ui.icons

/**
 * Maps Windows-style system and desktop utility identifiers to licensed
 * transparent-background Fluent/open-source vector drawable assets.
 */
data class WindowsIconSpec(
    val id: String,
    val displayName: String,
    val assetPath: String,
    val licenseNote: String = "Licensed open-source / Fluent-inspired vector asset",
)

object WindowsIconRegistry {
    val entries: Map<String, WindowsIconSpec> = linkedMapOf(
        "thispc" to WindowsIconSpec("thispc", "This PC", "icons/windows/this_pc.xml"),
        "file_explorer" to WindowsIconSpec("file_explorer", "File Explorer", "icons/windows/file_explorer.xml"),
        "recycle" to WindowsIconSpec("recycle", "Recycle Bin", "icons/windows/recycle_bin.xml"),
        "control_panel" to WindowsIconSpec("control_panel", "Control Panel", "icons/windows/control_panel.xml"),
        "task_manager" to WindowsIconSpec("task_manager", "Task Manager", "icons/windows/task_manager.xml"),
        "notepad" to WindowsIconSpec("notepad", "Notepad", "icons/windows/notepad.xml"),
        "calculator" to WindowsIconSpec("calculator", "Calculator", "icons/windows/calculator.xml"),
        "paint" to WindowsIconSpec("paint", "Paint", "icons/windows/paint.xml"),
        "settings" to WindowsIconSpec("settings", "Settings", "icons/windows/settings.xml"),
        "cmd" to WindowsIconSpec("cmd", "Command Prompt", "icons/windows/command_prompt.xml"),
        "powershell" to WindowsIconSpec("powershell", "PowerShell", "icons/windows/powershell.xml"),
        "photos" to WindowsIconSpec("photos", "Photos", "icons/windows/photos.xml"),
        "media_player" to WindowsIconSpec("media_player", "Media Player", "icons/windows/media_player.xml"),
        "calendar" to WindowsIconSpec("calendar", "Calendar", "icons/windows/calendar.xml"),
        "clock" to WindowsIconSpec("clock", "Clock", "icons/windows/clock.xml"),
    )

    fun lookup(id: String): WindowsIconSpec? = entries[id.lowercase()]
}
`,
  },
  {
    path: 'core/ui/src/main/java/com/nexora/ui/icons/AppIconManager.kt',
    module: ':core:ui',
    language: 'kotlin',
    description:
      'Unified icon resolver orchestrating PackageManager icons, Windows Fluent icons, NEXORA internal icons, and LRU caching.',
    content: `package com.nexora.ui.icons

import android.content.Context
import androidx.compose.ui.graphics.ImageBitmap
import androidx.core.content.ContextCompat

sealed interface ResolvedAppIcon {
    data class BitmapIcon(
        val bitmap: ImageBitmap,
        val source: IconSource,
        val isInstalled: Boolean = true,
    ) : ResolvedAppIcon

    data class ResourceAsset(
        val drawableName: String,
        val source: IconSource,
        val isInstalled: Boolean = true,
    ) : ResolvedAppIcon

    data class Unavailable(
        val appId: String,
        val packageName: String?,
        val reason: String,
    ) : ResolvedAppIcon
}

enum class IconSource {
    ANDROID_PACKAGE_MANAGER,
    WINDOWS_FLUENT_REGISTRY,
    NEXORA_BUILTIN_REGISTRY,
}

/**
 * Single entry point for Desktop, Start Menu, Taskbar, Search, Window Switcher,
 * Settings, and File Manager to resolve crisp transparent application icons.
 */
class AppIconManager(
    private val context: Context,
    val cacheManager: IconCacheManager = IconCacheManager(),
) {
    private val packageIconProvider = AndroidPackageIconProvider(context, cacheManager)

    fun start() {
        packageIconProvider.registerPackageObserver()
    }

    fun stop() {
        packageIconProvider.unregisterPackageObserver()
    }

    fun onTrimMemory() {
        cacheManager.trimForLowMemory()
    }

    fun resolveAppIcon(
        appId: String,
        explicitPackageName: String? = null,
        targetSizePx: Int = 192,
    ): ResolvedAppIcon {
        val packageName = explicitPackageName
            ?: AndroidPackageIconProvider.KNOWN_ANDROID_PACKAGES[appId.lowercase()]

        // 1. Original installed Android app icon via PackageManager (highest priority)
        if (packageName != null) {
            val result = packageIconProvider.loadIcon(packageName, targetSizePx)
            if (result.isInstalled && result.icon != null) {
                return ResolvedAppIcon.BitmapIcon(
                    bitmap = result.icon,
                    source = IconSource.ANDROID_PACKAGE_MANAGER,
                    isInstalled = true,
                )
            }
            if (!result.isInstalled) {
                return ResolvedAppIcon.Unavailable(
                    appId = appId,
                    packageName = packageName,
                    reason = "Aplikasi belum terinstal di perangkat ($packageName)",
                )
            }
        }

        // 2. Windows Fluent-style system icons
        WindowsIconRegistry.lookup(appId)?.let { win ->
            resolveLocalDrawable(win.id, "win", win.assetPath, targetSizePx)?.let { bmp ->
                return ResolvedAppIcon.BitmapIcon(bmp, IconSource.WINDOWS_FLUENT_REGISTRY)
            }
            return ResolvedAppIcon.ResourceAsset(win.assetPath, IconSource.WINDOWS_FLUENT_REGISTRY)
        }

        // 3. Dedicated NEXORA built-in internal app icons
        BuiltInIconRegistry.lookup(appId)?.let { builtIn ->
            resolveLocalDrawable(builtIn.appId, "builtin", builtIn.drawableName, targetSizePx)?.let { bmp ->
                return ResolvedAppIcon.BitmapIcon(bmp, IconSource.NEXORA_BUILTIN_REGISTRY)
            }
            return ResolvedAppIcon.ResourceAsset(builtIn.drawableName, IconSource.NEXORA_BUILTIN_REGISTRY)
        }

        return ResolvedAppIcon.Unavailable(
            appId = appId,
            packageName = packageName,
            reason = "Ikon resmi tidak tersedia untuk $appId",
        )
    }

    private fun resolveLocalDrawable(
        id: String,
        group: String,
        resourceName: String,
        targetSizePx: Int,
    ): ImageBitmap? {
        val cacheKey = IconCacheManager.assetKey(group, id, targetSizePx)
        cacheManager.get(cacheKey)?.let { return it }

        val cleanName = resourceName.substringAfterLast('/').removeSuffix(".xml")
        val resId = context.resources.getIdentifier(cleanName, "drawable", context.packageName)
        if (resId == 0) return null

        val drawable = ContextCompat.getDrawable(context, resId) ?: return null
        val bitmap = AdaptiveIconRenderer.renderToImageBitmap(
            drawable = drawable,
            targetSizePx = targetSizePx,
            maskShape = IconMaskShape.NONE,
        )
        cacheManager.put(cacheKey, bitmap)
        return bitmap
    }
}
`,
  },
];
