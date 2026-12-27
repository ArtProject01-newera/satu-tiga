import type { SourceFileEntry } from '../types';

export const stage21XGameEngineFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/gaming/NexoraXGameManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Native Android 10+ gaming manager untuk NEXORA X-GAME: deteksi game via PackageManager (CATEGORY_GAME, tanpa QUERY_ALL_PACKAGES), telemetri RAM/baterai/suhu/jaringan/GPU, kontrol volume/kecerahan jendela resmi, cek izin DND, dan pengukuran latensi HTTPS.',
    content: `package com.nexora.system.gaming

import android.Manifest
import android.app.Activity
import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.drawable.BitmapDrawable
import android.graphics.drawable.Drawable
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.provider.Settings
import android.util.Base64
import com.nexora.system.logging.NexoraLogger
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale

/**
 * Official Android 10+ (API 29+) helper for NEXORA X-GAME.
 *
 * Strictly avoids root, fake overclocking, fake RAM boosting, silent notification
 * blocking, or QUERY_ALL_PACKAGES. Uses only standard Android APIs declared in
 * AndroidManifest.xml.
 */
class NexoraXGameManager(private val context: Context) {

    fun scanInstalledGamesJson(): String {
        val pm = context.packageManager
        val launcherIntent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val resolved = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.queryIntentActivities(
                    launcherIntent,
                    PackageManager.ResolveInfoFlags.of(0L)
                )
            } else {
                @Suppress("DEPRECATION")
                pm.queryIntentActivities(launcherIntent, 0)
            }
        }.getOrDefault(emptyList())

        val seen = mutableSetOf<String>()
        val results = JSONArray()

        for (ri in resolved) {
            val ai = ri.activityInfo?.applicationInfo ?: continue
            val pkg = ai.packageName ?: continue
            if (pkg == context.packageName || !seen.add(pkg)) continue

            val isGameCategory = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ai.category == ApplicationInfo.CATEGORY_GAME
            } else {
                @Suppress("DEPRECATION")
                (ai.flags and ApplicationInfo.FLAG_IS_GAME) != 0
            }
            val label = runCatching { ri.loadLabel(pm)?.toString().orEmpty() }.getOrDefault(pkg)
            val heuristicGame = KNOWN_GAME_PREFIXES.any { pkg.lowercase(Locale.US).startsWith(it) }
            if (!isGameCategory && !heuristicGame) continue

            val pkgInfo = runCatching {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0L))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(pkg, 0)
                }
            }.getOrNull()

            val iconBase64 = runCatching { encodeDrawableToDataUrl(ri.loadIcon(pm)) }.getOrNull()

            results.put(
                JSONObject()
                    .put("packageName", pkg)
                    .put("label", label.ifBlank { pkg })
                    .put("versionName", pkgInfo?.versionName ?: JSONObject.NULL)
                    .put("isGameCategory", isGameCategory)
                    .put("isEnabled", ai.enabled)
                    .put("installTimeMs", pkgInfo?.firstInstallTime ?: 0L)
                    .put("iconDataUrl", iconBase64 ?: JSONObject.NULL)
            )
        }
        return results.toString()
    }

    fun getExtendedTelemetryJson(): String {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val cfg = am?.deviceConfigurationInfo

        val batteryIntent = runCatching {
            context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val batteryPct = if (level >= 0 && scale > 0) ((level * 100f) / scale).toInt() else -1
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val charging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        val rawTemp = batteryIntent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE) ?: Int.MIN_VALUE
        val batteryTempC = if (rawTemp != Int.MIN_VALUE && rawTemp > -500 && rawTemp < 1200) {
            rawTemp / 10.0
        } else null

        var netOnline = false
        var netType = "Offline"
        var netMetered: Boolean? = null
        var downlinkKbps: Int? = null
        var uplinkKbps: Int? = null

        val hasNetworkStatePermission = context.checkSelfPermission(
            Manifest.permission.ACCESS_NETWORK_STATE
        ) == PackageManager.PERMISSION_GRANTED

        if (!hasNetworkStatePermission) {
            netType = "Unavailable (ACCESS_NETWORK_STATE)"
        } else {
            try {
                val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
                val network = cm?.activeNetwork
                val caps = if (cm != null && network != null) cm.getNetworkCapabilities(network) else null
                if (caps != null) {
                    netOnline = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
                    netType = when {
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "Wi-Fi"
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "Ethernet"
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "Cellular"
                        caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "VPN"
                        else -> "Online"
                    }
                    netMetered = !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)
                    downlinkKbps = caps.linkDownstreamBandwidthKbps.takeIf { it > 0 }
                    uplinkKbps = caps.linkUpstreamBandwidthKbps.takeIf { it > 0 }
                }
            } catch (sec: SecurityException) {
                NexoraLogger.warn("XGameTelemetry", "ACCESS_NETWORK_STATE ditolak saat membaca status jaringan: \${sec.message}")
                netOnline = false
                netType = "Unavailable (ACCESS_NETWORK_STATE)"
            } catch (ex: RuntimeException) {
                NexoraLogger.warn("XGameTelemetry", "Gagal membaca status jaringan: \${ex.message}")
                netOnline = false
                netType = "Unavailable"
            }
        }

        val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val volumePercent = if (audio != null) {
            val maxVol = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val curVol = audio.getStreamVolume(AudioManager.STREAM_MUSIC).coerceIn(0, maxVol)
            ((curVol * 100f) / maxVol).toInt()
        } else null

        val abis = JSONArray(Build.SUPPORTED_ABIS?.toList().orEmpty())
        val primaryAbi = Build.SUPPORTED_ABIS?.firstOrNull() ?: "arm64-v8a"
        val hasVulkan = context.packageManager.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL)
        val glesVersion = cfg?.glEsVersion ?: "N/A"

        return JSONObject()
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("primaryAbi", primaryAbi)
            .put("supportedAbis", abis)
            .put("cpuCores", Runtime.getRuntime().availableProcessors().coerceAtLeast(1))
            .put("cpuUsagePercent", JSONObject.NULL)
            .put("ramTotalBytes", memInfo.totalMem.coerceAtLeast(0L))
            .put("ramAvailBytes", memInfo.availMem.coerceAtLeast(0L))
            .put("lowMemory", memInfo.lowMemory)
            .put("batteryPercent", if (batteryPct >= 0) batteryPct else JSONObject.NULL)
            .put("batteryCharging", charging)
            .put("batteryTempC", batteryTempC ?: JSONObject.NULL)
            .put("deviceTempC", JSONObject.NULL)
            .put("networkOnline", netOnline)
            .put("networkType", netType)
            .put("networkMetered", netMetered ?: JSONObject.NULL)
            .put("networkDownlinkKbps", downlinkKbps ?: JSONObject.NULL)
            .put("networkUplinkKbps", uplinkKbps ?: JSONObject.NULL)
            .put("glesVersion", glesVersion)
            .put("vulkanSupported", hasVulkan)
            .put("volumePercent", volumePercent ?: JSONObject.NULL)
            .put("dndAccessGranted", hasDndAccess())
            .toString()
    }

    fun hasDndAccess(): Boolean = runCatching {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
        nm?.isNotificationPolicyAccessGranted ?: false
    }.getOrDefault(false)

    fun setMediaVolumePercent(percent: Int): Boolean = runCatching {
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
        val clamped = percent.coerceIn(0, 100)
        val maxVol = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val target = ((clamped / 100f) * maxVol).toInt().coerceIn(0, maxVol)
        audio.setStreamVolume(AudioManager.STREAM_MUSIC, target, 0)
        true
    }.getOrDefault(false)

    fun setWindowBrightnessPercent(activity: Activity, percent: Int): Boolean = runCatching {
        val clamped = percent.coerceIn(10, 100)
        activity.runOnUiThread {
            val lp = activity.window.attributes
            lp.screenBrightness = clamped / 100f
            activity.window.attributes = lp
        }
        true
    }.getOrDefault(false)

    fun measureNetworkLatencyJson(): String {
        val startMs = System.nanoTime()
        return runCatching {
            val url = URL("https://api.github.com/zen")
            val conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "HEAD"
                connectTimeout = 4000
                readTimeout = 4000
                instanceFollowRedirects = false
                setRequestProperty("User-Agent", "NEXORA-XGame-Latency/1.0")
            }
            conn.connect()
            val code = conn.responseCode
            conn.disconnect()
            val rttMs = ((System.nanoTime() - startMs) / 1_000_000L).coerceAtLeast(1L)
            JSONObject()
                .put("ok", code in 200..399)
                .put("rttMs", rttMs)
                .put("statusCode", code)
                .put("endpoint", "api.github.com")
                .toString()
        }.getOrElse { err ->
            NexoraLogger.warn("XGame", "Pengukuran latensi gagal: \${err.message}")
            JSONObject()
                .put("ok", false)
                .put("rttMs", JSONObject.NULL)
                .put("message", err.message ?: "Tidak dapat mengukur latensi jaringan.")
                .toString()
        }
    }

    fun openDndSettings(): Boolean = runCatching {
        val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        context.startActivity(intent)
        true
    }.getOrDefault(false)

    private fun encodeDrawableToDataUrl(drawable: Drawable?): String? {
        drawable ?: return null
        val size = 96
        val bitmap = if (drawable is BitmapDrawable && drawable.bitmap != null) {
            Bitmap.createScaledBitmap(drawable.bitmap, size, size, true)
        } else {
            val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bmp)
            drawable.setBounds(0, 0, canvas.width, canvas.height)
            drawable.draw(canvas)
            bmp
        }
        val out = ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 85, out)
        val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
        return "data:image/png;base64,$b64"
    }

    companion object {
        private val KNOWN_GAME_PREFIXES = listOf(
            "com.mobile.legends",
            "com.mihoyo.",
            "com.cognosphere.",
            "com.mojang.",
            "com.roblox.",
            "com.dts.freefire",
            "com.tencent.ig",
            "com.pubg.",
            "com.activision.callofduty",
            "com.garena.",
            "com.supercell.",
            "com.epicgames.",
            "com.valvesoftware.",
            "com.riotgames.",
            "com.ea.game.",
        )
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/gaming/XGameAssistantOverlayService.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Floating overlay opsional NEXORA X-GAME Assistant menggunakan TYPE_APPLICATION_OVERLAY (hanya aktif setelah izin eksplisit SYSTEM_ALERT_WINDOW dari pengguna).',
    content: `package com.nexora.desktop.gaming

import android.app.ActivityManager
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.provider.Settings
import android.util.TypedValue
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import com.nexora.desktop.MainActivity
import com.nexora.system.logging.NexoraLogger

/**
 * Optional floating Gaming Assistant overlay for NEXORA X-GAME.
 * Requires explicit user consent via Settings.canDrawOverlays(this).
 */
class XGameAssistantOverlayService : Service() {

    private var windowManager: WindowManager? = null
    private var overlayView: View? = null
    private var statsView: TextView? = null
    private var layoutParams: WindowManager.LayoutParams? = null
    private val handler = Handler(Looper.getMainLooper())

    private val ticker = object : Runnable {
        override fun run() {
            updateLiveStats()
            handler.postDelayed(this, 2500L)
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            stopSelf()
            return START_NOT_STICKY
        }
        if (!Settings.canDrawOverlays(this)) {
            NexoraLogger.warn("XGameOverlay", "Izin SYSTEM_ALERT_WINDOW belum aktif.")
            isRunning = false
            stopSelf()
            return START_NOT_STICKY
        }
        if (overlayView == null) {
            attachFloatingPanel()
        }
        return START_STICKY
    }

    private fun attachFloatingPanel() {
        val wm = getSystemService(Context.WINDOW_SERVICE) as? WindowManager ?: run {
            stopSelf()
            return
        }
        windowManager = wm

        val overlayType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
        } else {
            @Suppress("DEPRECATION")
            WindowManager.LayoutParams.TYPE_PHONE
        }

        val params = WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT,
            WindowManager.LayoutParams.WRAP_CONTENT,
            overlayType,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or
                WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT
        ).apply {
            gravity = Gravity.TOP or Gravity.START
            x = dp(12)
            y = dp(96)
        }
        layoutParams = params

        val root = LinearLayout(this).apply {
            orientation = LinearLayout.HORIZONTAL
            gravity = Gravity.CENTER_VERTICAL
            setPadding(dp(12), dp(8), dp(10), dp(8))
            background = GradientDrawable().apply {
                shape = GradientDrawable.RECTANGLE
                cornerRadius = dp(18).toFloat()
                setColor(Color.parseColor("#E8090B1A"))
                setStroke(dp(1), Color.parseColor("#B3A855F7"))
            }
            elevation = dp(12).toFloat()
        }

        val badge = TextView(this).apply {
            text = "X-GAME"
            setTextColor(Color.parseColor("#C084FC"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setPadding(0, 0, dp(8), 0)
            setOnClickListener { reopenNexora() }
        }

        val stats = TextView(this).apply {
            text = "RAM — · BAT —"
            setTextColor(Color.parseColor("#E2E8F0"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 11f)
            setPadding(0, 0, dp(8), 0)
        }
        statsView = stats

        val closeBtn = TextView(this).apply {
            text = "✕"
            setTextColor(Color.parseColor("#94A3B8"))
            setTextSize(TypedValue.COMPLEX_UNIT_SP, 12f)
            setPadding(dp(6), dp(2), dp(4), dp(2))
            setOnClickListener { stopSelf() }
        }

        root.addView(badge)
        root.addView(stats)
        root.addView(closeBtn)

        var startX = 0
        var startY = 0
        var touchX = 0f
        var touchY = 0f

        root.setOnTouchListener { _, event ->
            val lp = layoutParams ?: return@setOnTouchListener false
            when (event.action) {
                MotionEvent.ACTION_DOWN -> {
                    startX = lp.x
                    startY = lp.y
                    touchX = event.rawX
                    touchY = event.rawY
                    true
                }
                MotionEvent.ACTION_MOVE -> {
                    lp.x = startX + (event.rawX - touchX).toInt()
                    lp.y = startY + (event.rawY - touchY).toInt()
                    runCatching { wm.updateViewLayout(root, lp) }
                    true
                }
                else -> false
            }
        }

        runCatching {
            wm.addView(root, params)
            overlayView = root
            isRunning = true
            handler.post(ticker)
        }.onFailure { err ->
            NexoraLogger.error("XGameOverlay", "Gagal menampilkan overlay X-GAME", err)
            isRunning = false
            stopSelf()
        }
    }

    private fun updateLiveStats() {
        val am = getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)
        val ramPct = if (memInfo.totalMem > 0L) {
            (((memInfo.totalMem - memInfo.availMem) * 100L) / memInfo.totalMem).toInt()
        } else null

        val battIntent = runCatching {
            registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        }.getOrNull()
        val lvl = battIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scl = battIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, -1) ?: -1
        val battPct = if (lvl >= 0 && scl > 0) ((lvl * 100f) / scl).toInt() else null

        statsView?.text = "RAM \${ramPct?.let { "$it%" } ?: "N/A"} · BAT \${battPct?.let { "$it%" } ?: "N/A"}"
    }

    private fun reopenNexora() {
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(
                Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP or
                    Intent.FLAG_ACTIVITY_REORDER_TO_FRONT
            )
        }
        runCatching { startActivity(intent) }
    }

    private fun dp(value: Int): Int =
        TypedValue.applyDimension(
            TypedValue.COMPLEX_UNIT_DIP,
            value.toFloat(),
            resources.displayMetrics
        ).toInt()

    override fun onDestroy() {
        handler.removeCallbacks(ticker)
        overlayView?.let { v ->
            runCatching { windowManager?.removeView(v) }
        }
        overlayView = null
        statsView = null
        windowManager = null
        layoutParams = null
        isRunning = false
        super.onDestroy()
    }

    companion object {
        private const val ACTION_STOP = "com.nexora.desktop.gaming.XGAME_OVERLAY_STOP"

        @Volatile
        var isRunning: Boolean = false
            private set

        fun start(context: Context): Boolean {
            if (!Settings.canDrawOverlays(context)) return false
            val intent = Intent(context, XGameAssistantOverlayService::class.java)
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }

        fun stop(context: Context): Boolean {
            val intent = Intent(context, XGameAssistantOverlayService::class.java).apply {
                action = ACTION_STOP
            }
            return runCatching {
                context.startService(intent)
                true
            }.getOrDefault(false)
        }
    }
}
`,
  },
];
