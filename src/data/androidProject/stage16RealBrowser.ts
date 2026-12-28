import type { SourceFileEntry } from '../types';

export const stage16RealBrowserFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Engine Chromium-based Android System WebView terisolasi untuk Browser desktop internal NEXORA (multi-tab WebView terpisah, DownloadManager, SAF file upload, fullscreen video, popup/target=_blank, permission dialog, favicon, zoom, desktop/mobile mode, SSL ketat, tanpa JavaScript bridge pada halaman web eksternal).',
    content: `package com.nexora.desktop.browser

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.database.Cursor
import android.graphics.Bitmap
import android.net.Uri
import android.net.http.SslError
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.Message
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
import android.webkit.RenderProcessGoneDetail
import android.webkit.SslErrorHandler
import android.webkit.URLUtil
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebStorage
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import com.nexora.system.logging.NexoraLogger
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import kotlin.math.roundToInt

/**
 * Isolated Chromium-based Android System WebView manager for NEXORA's internal desktop browser.
 *
 * Security invariants:
 * - ZERO JavaScript bridge interfaces are ever attached to guest web WebViews.
 * - SSL certificate errors ALWAYS call handler.cancel() and never proceed on invalid certs.
 * - Only http:// and https:// URLs are permitted; javascript:, data:, file:, content:, vbscript:, intent: are rejected.
 * - Local file access and cross-origin file access are strictly disabled.
 * - Third-party cookies are disabled; first-party cookie state respects user settings.
 * - Popup / target=_blank links require a user gesture and open as a new tab inside NEXORA (never Chrome).
 * - Website permissions (camera, microphone, DRM, MIDI, geolocation) require explicit user approval via dialog.
 * - Downloads use Android DownloadManager into public Downloads/ without WRITE_EXTERNAL_STORAGE (API 29+).
 */
class NexoraBrowserEngine(
    private val activity: Activity,
    private val browserContainer: FrameLayout,
    private val fullscreenContainer: FrameLayout,
    private val onEventJson: (String) -> Unit,
    private val onRequestFileChooser: (ValueCallback<Array<Uri>>?, WebChromeClient.FileChooserParams?) -> Boolean,
) {
    private val mainHandler = Handler(Looper.getMainLooper())
    private val tabs = LinkedHashMap<String, TabSession>()
    private val trackedDownloads = LinkedHashMap<Long, TrackedDownload>()

    private var activeTabId: String? = null
    private var cookiesEnabled: Boolean = true
    private var youtubeCompatCookiesEnabled: Boolean = true
    private var defaultDesktopMode: Boolean = true
    private var defaultForceDesktopUserAgent: Boolean = true
    private var defaultDesktopViewportWidth: Int = DEFAULT_DESKTOP_VIEWPORT_WIDTH
    private var defaultZoomPercent: Int = 100
    private var customVideoView: View? = null
    private var customVideoCallback: WebChromeClient.CustomViewCallback? = null
    private var wasBrowserContainerVisibleBeforeFs: Boolean = false
    private var wasKeepScreenOnBeforeFs: Boolean = false
    private val compatManager = YouTubeCompatibilityManager(activity)
    private var lastPlaybackError: String? = null
    private var lastPlaybackErrorCategory: String? = null
    private val pendingRecoveries = HashMap<String, Runnable>()

    private data class TabSession(
        val id: String,
        val webView: WebView,
        var desktopMode: Boolean = true,
        var forceDesktopUserAgent: Boolean = true,
        var desktopViewportWidth: Int = DEFAULT_DESKTOP_VIEWPORT_WIDTH,
        var zoomPercent: Int = 100,
        var lastAppliedInitialScale: Int = -1,
        var lastViewportWidthPx: Int = 0,
        var requestedUrl: String = "",
        var currentUrl: String = "",
        var lastSyncedSpaUrl: String = "",
        var hasLoadedInitialUrl: Boolean = false,
        var isMediaPlaying: Boolean = false,
        var lastPlaybackPositionSec: Int = 0,
        var codecFallbackAttempted: Boolean = false,
        var codecFallbackMode: String = "native",
        var stream403Count: Int = 0,
        var recoveryAttempts: Int = 0,
    )

    private data class TrackedDownload(
        val downloadId: Long,
        val url: String,
        val fileName: String,
        val mimeType: String,
        val startedAt: Long,
    )

    private val rawSystemUserAgent: String by lazy {
        runCatching { WebSettings.getDefaultUserAgent(activity) }
            .getOrDefault(FALLBACK_MOBILE_UA)
    }

    private val effectiveMobileUserAgent: String by lazy {
        // Remove "; wv" token while keeping the real installed Chromium version.
        rawSystemUserAgent.replace("; wv)", ")").replace("; wv;", ";")
    }

    private val effectiveDesktopUserAgent: String by lazy {
        // Use Linux x86_64 desktop identity matching Android's Linux kernel and actual Chromium version.
        val chromeFullVersion = Regex("Chrome/([0-9.]+)").find(rawSystemUserAgent)?.groupValues?.getOrNull(1)
        val major = chromeFullVersion?.substringBefore(".")?.toIntOrNull() ?: 0
        if (major >= 100 && chromeFullVersion != null) {
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/\${chromeFullVersion} Safari/537.36"
        } else {
            DESKTOP_CHROME_LINUX_UA
        }
    }

    private val desktopChromeMajorVersion: String by lazy {
        Regex("Chrome/([0-9]+)").find(effectiveDesktopUserAgent)?.groupValues?.getOrNull(1) ?: "131"
    }

    private val desktopChromeFullVersion: String by lazy {
        Regex("Chrome/([0-9.]+)").find(effectiveDesktopUserAgent)?.groupValues?.getOrNull(1) ?: "131.0.0.0"
    }

    private val desktopRequestHeaders: Map<String, String> by lazy {
        mapOf(
            "Sec-CH-UA" to "\\"Chromium\\";v=\\"\$desktopChromeMajorVersion\\", \\"Google Chrome\\";v=\\"\$desktopChromeMajorVersion\\", \\"Not?A_Brand\\";v=\\"99\\"",
            "Sec-CH-UA-Mobile" to "?0",
            "Sec-CH-UA-Platform" to "\\"Linux\\"",
            "Sec-CH-UA-Platform-Version" to "\\"6.1.0\\"",
            "Sec-CH-UA-Model" to "\\"\\"",
        )
    }

    fun isFullscreenVideoActive(): Boolean = customVideoView != null

    @Suppress("DEPRECATION")
    private fun setVideoFullscreenSystemBars(entering: Boolean) {
        val window = activity.window ?: return
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.R) {
            runCatching {
                window.insetsController?.apply {
                    systemBarsBehavior =
                        android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    if (entering) {
                        hide(android.view.WindowInsets.Type.systemBars())
                    } else {
                        hide(android.view.WindowInsets.Type.navigationBars() or android.view.WindowInsets.Type.statusBars())
                    }
                }
            }
            runCatching {
                WindowCompat.getInsetsController(window, window.decorView).apply {
                    systemBarsBehavior =
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                    hide(WindowInsetsCompat.Type.systemBars())
                }
            }
        } else {
            runCatching {
                window.decorView.systemUiVisibility =
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY or
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
                    View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or
                    View.SYSTEM_UI_FLAG_HIDE_NAVIGATION or
                    View.SYSTEM_UI_FLAG_FULLSCREEN
            }
        }
    }

    fun exitFullscreenVideo(): Boolean {
        val view = customVideoView ?: return false
        fullscreenContainer.removeView(view)
        fullscreenContainer.visibility = View.GONE
        customVideoView = null
        if (wasBrowserContainerVisibleBeforeFs) {
            browserContainer.visibility = View.VISIBLE
        }
        if (!wasKeepScreenOnBeforeFs) {
            activity.window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        }
        setVideoFullscreenSystemBars(entering = false)
        val cb = customVideoCallback
        customVideoCallback = null
        cb?.onCustomViewHidden()
        emitEvent(
            JSONObject()
                .put("type", "fullscreenChanged")
                .put("fullscreen", false)
        )
        return true
    }

    fun syncViewport(
        tabId: String,
        url: String,
        xCss: Float,
        yCss: Float,
        widthCss: Float,
        heightCss: Float,
        visible: Boolean,
        desktopMode: Boolean,
        zoomPercent: Int,
        cookiesAllowed: Boolean,
    ): Boolean {
        if (!visible || !isAllowedWebUrl(url) || widthCss < 20f || heightCss < 20f) {
            hideAll()
            return true
        }
        mainHandler.post {
            cookiesEnabled = cookiesAllowed
            val session = getOrCreateTab(tabId, desktopMode, zoomPercent)
            val prevUseDesktopUa = shouldUseDesktopUa(session)
            val modeChanged = session.desktopMode != desktopMode
            session.desktopMode = desktopMode
            if (desktopMode) {
                session.forceDesktopUserAgent = defaultForceDesktopUserAgent
                session.desktopViewportWidth = defaultDesktopViewportWidth
            }
            val nextUseDesktopUa = shouldUseDesktopUa(session)
            val uaChanged = prevUseDesktopUa != nextUseDesktopUa
            applyUserAgent(session)
            applyZoom(session, zoomPercent)
            applyScopedCookiePolicy(session.webView, session.currentUrl.ifEmpty { url })

            val density = activity.resources.displayMetrics.density.coerceAtLeast(1f)
            val rootW = (browserContainer.parent as? View)?.width ?: activity.resources.displayMetrics.widthPixels
            val rootH = (browserContainer.parent as? View)?.height ?: activity.resources.displayMetrics.heightPixels

            val leftPx = (xCss * density).roundToInt().coerceIn(0, (rootW - 1).coerceAtLeast(0))
            val topPx = (yCss * density).roundToInt().coerceIn(0, (rootH - 1).coerceAtLeast(0))
            val targetW = (widthCss * density).roundToInt().coerceIn(1, (rootW - leftPx).coerceAtLeast(1))
            val targetH = (heightCss * density).roundToInt().coerceIn(1, (rootH - topPx).coerceAtLeast(1))

            val lp = (browserContainer.layoutParams as? FrameLayout.LayoutParams)
                ?: FrameLayout.LayoutParams(targetW, targetH)
            if (lp.width != targetW || lp.height != targetH || lp.leftMargin != leftPx || lp.topMargin != topPx) {
                lp.width = targetW
                lp.height = targetH
                lp.leftMargin = leftPx
                lp.topMargin = topPx
                browserContainer.layoutParams = lp
            }

            applyDesktopViewportSettings(session, targetW)
            applyRendererPriority(session, important = true)
            showOnlyTab(session)
            browserContainer.visibility = View.VISIBLE

            // Protect active video sessions: syncViewport is strictly for layout geometry.
            // Manual URL navigations go through floatingWebNavigate() / navigate() so layout
            // syncs, resizes, and fullscreen toggles NEVER reload an active video.
            val sanitized = sanitizeWebUrl(url)
            val effectiveUrl = sanitized?.let { rewriteUrlForDesktopMode(it, desktopMode) }
            val mediaActive = isFullscreenVideoActive() || session.isMediaPlaying
            if (effectiveUrl != null && !session.hasLoadedInitialUrl) {
                session.hasLoadedInitialUrl = true
                session.requestedUrl = effectiveUrl
                session.currentUrl = effectiveUrl
                session.lastSyncedSpaUrl = effectiveUrl
                loadWithDesktopAwareHeaders(session, effectiveUrl)
            } else if ((uaChanged || modeChanged) && session.currentUrl.isNotEmpty() && !mediaActive) {
                val rewritten = rewriteUrlForDesktopMode(session.currentUrl, desktopMode)
                session.requestedUrl = rewritten
                session.currentUrl = rewritten
                loadWithDesktopAwareHeaders(session, rewritten)
            } else if (desktopMode && session.hasLoadedInitialUrl && session.lastViewportWidthPx != targetW && !mediaActive) {
                session.lastViewportWidthPx = targetW
                injectDesktopViewportScript(session, dispatchResize = true)
            }
        }
        return true
    }

    /**
     * Explicit manual navigation entry point separated from automatic viewport layout syncs.
     * Prevents layout changes, window drags, or fullscreen toggles from reloading active video.
     */
    fun floatingWebNavigate(tabId: String, rawUrl: String): Boolean {
        val sanitized = sanitizeWebUrl(rawUrl) ?: return false
        mainHandler.post {
            val session = getOrCreateTab(tabId, desktopMode = defaultDesktopMode, zoomPercent = defaultZoomPercent)
            val effectiveUrl = rewriteUrlForDesktopMode(sanitized, session.desktopMode)
            val videoChanged = !isSameVideoUrl(session.currentUrl, effectiveUrl)
            if (videoChanged) {
                session.codecFallbackAttempted = false
                session.codecFallbackMode = "native"
                session.stream403Count = 0
                session.recoveryAttempts = 0
                session.lastPlaybackPositionSec = 0
            }
            applyUserAgent(session)
            applyDesktopViewportSettings(session)
            applyRendererPriority(session, important = true)
            session.hasLoadedInitialUrl = true
            session.requestedUrl = effectiveUrl
            session.currentUrl = effectiveUrl
            session.lastSyncedSpaUrl = effectiveUrl
            loadWithDesktopAwareHeaders(session, effectiveUrl)
        }
        return true
    }

    fun navigate(tabId: String, rawUrl: String): Boolean = floatingWebNavigate(tabId, rawUrl)

    fun openInChrome(rawUrl: String): Boolean {
        val validUrl = sanitizeWebUrl(rawUrl) ?: return false
        return runCatching {
            val chromeIntent = Intent(Intent.ACTION_VIEW, Uri.parse(validUrl)).apply {
                setPackage("com.android.chrome")
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (chromeIntent.resolveActivity(activity.packageManager) != null) {
                activity.startActivity(chromeIntent)
                true
            } else {
                val fallback = Intent(Intent.ACTION_VIEW, Uri.parse(validUrl)).apply {
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                if (fallback.resolveActivity(activity.packageManager) != null) {
                    activity.startActivity(fallback)
                    true
                } else {
                    false
                }
            }
        }.getOrDefault(false)
    }

    fun goBack(tabId: String): Boolean {
        mainHandler.post {
            val wv = tabs[tabId]?.webView ?: return@post
            if (wv.canGoBack()) wv.goBack()
        }
        return true
    }

    fun goForward(tabId: String): Boolean {
        mainHandler.post {
            val wv = tabs[tabId]?.webView ?: return@post
            if (wv.canGoForward()) wv.goForward()
        }
        return true
    }

    fun reload(tabId: String): Boolean {
        mainHandler.post {
            val session = tabs[tabId] ?: return@post
            applyUserAgent(session)
            applyDesktopViewportSettings(session)
            val current = session.webView.url
            val target = if (current.isNullOrBlank()) session.requestedUrl else current
            if (target.isNotEmpty()) {
                val rewritten = rewriteUrlForDesktopMode(target, session.desktopMode)
                if (rewritten != current || shouldUseDesktopUa(session)) {
                    loadWithDesktopAwareHeaders(session, rewritten)
                } else {
                    session.webView.reload()
                }
            } else {
                session.webView.reload()
            }
        }
        return true
    }

    fun stop(tabId: String): Boolean {
        mainHandler.post {
            tabs[tabId]?.webView?.stopLoading()
        }
        return true
    }

    fun setZoom(tabId: String, zoomPercent: Int): Boolean {
        val clamped = zoomPercent.coerceIn(50, 200)
        mainHandler.post {
            val session = tabs[tabId] ?: return@post
            applyZoom(session, clamped)
            applyDesktopViewportSettings(session)
            if (session.desktopMode && session.hasLoadedInitialUrl) {
                injectDesktopViewportScript(session)
            }
        }
        return true
    }

    fun setDesktopMode(tabId: String, desktopMode: Boolean): Boolean {
        mainHandler.post {
            val session = tabs[tabId] ?: return@post
            val changed = session.desktopMode != desktopMode
            session.desktopMode = desktopMode
            applyUserAgent(session)
            applyDesktopViewportSettings(session)
            if (changed && session.hasLoadedInitialUrl) {
                val baseUrl = session.webView.url ?: session.currentUrl
                if (baseUrl.isNotEmpty()) {
                    val rewritten = rewriteUrlForDesktopMode(baseUrl, desktopMode)
                    session.requestedUrl = rewritten
                    session.currentUrl = rewritten
                    loadWithDesktopAwareHeaders(session, rewritten)
                } else {
                    session.webView.reload()
                }
            }
        }
        return true
    }

    fun setForceDesktopUserAgent(tabId: String, forceDesktopUa: Boolean): Boolean {
        mainHandler.post {
            val session = tabs[tabId] ?: return@post
            val changed = session.forceDesktopUserAgent != forceDesktopUa
            session.forceDesktopUserAgent = forceDesktopUa
            applyUserAgent(session)
            if (changed && session.hasLoadedInitialUrl) {
                val baseUrl = session.webView.url ?: session.currentUrl
                if (baseUrl.isNotEmpty()) {
                    loadWithDesktopAwareHeaders(session, baseUrl)
                } else {
                    session.webView.reload()
                }
            }
        }
        return true
    }

    fun setDesktopViewportWidth(tabId: String, widthPx: Int): Boolean {
        val clamped = widthPx.coerceIn(MIN_DESKTOP_VIEWPORT_WIDTH, MAX_DESKTOP_VIEWPORT_WIDTH)
        mainHandler.post {
            defaultDesktopViewportWidth = clamped
            val session = tabs[tabId] ?: return@post
            val changed = session.desktopViewportWidth != clamped
            session.desktopViewportWidth = clamped
            applyDesktopViewportSettings(session)
            if (session.desktopMode && session.hasLoadedInitialUrl) {
                injectDesktopViewportScript(session)
                if (changed) {
                    session.webView.reload()
                }
            }
        }
        return true
    }

    fun setDefaultDesktopConfig(
        desktopMode: Boolean,
        forceDesktopUa: Boolean,
        viewportWidthPx: Int,
        zoomPercent: Int,
    ): Boolean {
        val clampedWidth = viewportWidthPx.coerceIn(MIN_DESKTOP_VIEWPORT_WIDTH, MAX_DESKTOP_VIEWPORT_WIDTH)
        val clampedZoom = zoomPercent.coerceIn(50, 200)
        mainHandler.post {
            defaultDesktopMode = desktopMode
            defaultForceDesktopUserAgent = forceDesktopUa
            defaultDesktopViewportWidth = clampedWidth
            defaultZoomPercent = clampedZoom
        }
        return true
    }

    fun setCookiesEnabled(enabled: Boolean): Boolean {
        mainHandler.post {
            cookiesEnabled = enabled
            val cm = CookieManager.getInstance()
            cm.setAcceptCookie(enabled)
            tabs.values.forEach { applyScopedCookiePolicy(it.webView, it.currentUrl) }
            cm.flush()
        }
        return true
    }

    fun setYouTubeCompatCookies(enabled: Boolean): Boolean {
        mainHandler.post {
            youtubeCompatCookiesEnabled = enabled
            val cm = CookieManager.getInstance()
            tabs.values.forEach { applyScopedCookiePolicy(it.webView, it.currentUrl) }
            cm.flush()
        }
        return true
    }

    fun clearBrowsingData(clearCache: Boolean, clearCookies: Boolean, clearHistory: Boolean): Boolean {
        mainHandler.post {
            tabs.values.forEach { session ->
                if (clearCache) session.webView.clearCache(true)
                if (clearHistory) session.webView.clearHistory()
            }
            if (clearCookies) {
                val cm = CookieManager.getInstance()
                cm.removeAllCookies(null)
                cm.flush()
                WebStorage.getInstance().deleteAllData()
            }
        }
        return true
    }

    /** Clears HTTP cache only — NEVER deletes login cookies, sessions, or user storage. */
    fun clearCacheOnly(): Boolean = clearBrowsingData(clearCache = true, clearCookies = false, clearHistory = false)

    fun getDiagnosticsJson(): String {
        val activeSession = activeTabId?.let { tabs[it] }
        return compatManager.buildDiagnosticsJson(
            webView = activeSession?.webView,
            cookiesEnabled = cookiesEnabled,
            youtubeCompatCookiesEnabled = youtubeCompatCookiesEnabled,
            lastError = lastPlaybackError,
            lastErrorCategory = lastPlaybackErrorCategory,
            recoveryAttempts = activeSession?.recoveryAttempts ?: 0,
        ).toString()
    }

    fun diagnoseBrowser(): String {
        val json = getDiagnosticsJson()
        emitEvent(
            JSONObject()
                .put("type", "diagnosticsUpdated")
                .put("report", JSONObject(json))
        )
        return json
    }

    fun repairBrowser(tabId: String): Boolean {
        mainHandler.post {
            val session = tabs[tabId] ?: activeTabId?.let { tabs[it] } ?: return@post
            pendingRecoveries.remove(session.id)?.let { mainHandler.removeCallbacks(it) }
            session.recoveryAttempts = 0
            lastPlaybackError = null
            lastPlaybackErrorCategory = null
            applyHardwareLayerIfSupported(session.webView)
            applyUserAgent(session)
            applyScopedCookiePolicy(session.webView, session.currentUrl)
            runCatching { CookieManager.getInstance().flush() }
            val current = session.webView.url?.takeIf { isAllowedWebUrl(it) } ?: session.currentUrl
            if (current.isNotEmpty()) {
                capturePlaybackTimeAndReload(session, current)
            } else {
                session.webView.reload()
            }
            diagnoseBrowser()
        }
        return true
    }

    fun openWebViewUpdates(): Boolean = compatManager.openWebViewUpdatesInStore()

    fun closeTab(tabId: String): Boolean {
        mainHandler.post {
            val removed = tabs.remove(tabId) ?: return@post
            browserContainer.removeView(removed.webView)
            removed.webView.stopLoading()
            removed.webView.destroy()
            if (activeTabId == tabId) {
                activeTabId = null
                browserContainer.visibility = View.GONE
            }
        }
        return true
    }

    fun hideAll(): Boolean {
        mainHandler.post {
            browserContainer.visibility = View.GONE
        }
        return true
    }

    fun startDownload(rawUrl: String, requestedFileName: String, requestedMimeType: String): Boolean {
        val validUrl = sanitizeWebUrl(rawUrl) ?: return false
        return runCatching {
            val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return false
            val safeMime = requestedMimeType.ifBlank { "application/octet-stream" }
            val guessed = if (requestedFileName.isNotBlank()) {
                requestedFileName
            } else {
                URLUtil.guessFileName(validUrl, null, safeMime)
            }
            val safeFileName = sanitizeFileName(guessed)

            val request = DownloadManager.Request(Uri.parse(validUrl)).apply {
                setTitle(safeFileName)
                setDescription("Unduhan NEXORA Browser")
                setMimeType(safeMime)
                setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                setAllowedOverMetered(true)
                setAllowedOverRoaming(true)
                setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, safeFileName)
                CookieManager.getInstance().getCookie(validUrl)?.takeIf { it.isNotBlank() }?.let { cookie ->
                    addRequestHeader("Cookie", cookie)
                }
            }
            val id = dm.enqueue(request)
            trackedDownloads[id] = TrackedDownload(
                downloadId = id,
                url = validUrl,
                fileName = safeFileName,
                mimeType = safeMime,
                startedAt = System.currentTimeMillis(),
            )
            emitEvent(
                JSONObject()
                    .put("type", "downloadsChanged")
                    .put("downloads", buildDownloadsJsonArray())
            )
            true
        }.getOrElse { err ->
            NexoraLogger.error("BrowserDownload", "Gagal memulai unduhan", err)
            false
        }
    }

    fun getDownloadsJson(): String = buildDownloadsJsonArray().toString()

    fun openDownload(downloadId: Long): Boolean {
        if (downloadId <= 0L) return false
        return runCatching {
            val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return false
            val uri = dm.getUriForDownloadedFile(downloadId) ?: return false
            val mime = dm.getMimeTypeForDownloadedFile(downloadId) ?: "*/*"
            val viewIntent = Intent(Intent.ACTION_VIEW).apply {
                setDataAndType(uri, mime)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (viewIntent.resolveActivity(activity.packageManager) != null) {
                activity.startActivity(viewIntent)
                true
            } else {
                false
            }
        }.getOrDefault(false)
    }

    fun cancelDownload(downloadId: Long): Boolean {
        if (downloadId <= 0L) return false
        return runCatching {
            val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return false
            dm.remove(downloadId)
            trackedDownloads.remove(downloadId)
            true
        }.getOrDefault(false)
    }

    fun pauseAll() {
        mainHandler.post {
            runCatching { CookieManager.getInstance().flush() }
            tabs.values.forEach { session ->
                // Preserve active fullscreen video surface during transient focus shifts
                if (customVideoView == null || session.id != activeTabId) {
                    session.webView.onPause()
                }
            }
        }
    }

    fun resumeAll() {
        mainHandler.post {
            tabs.values.forEach { it.webView.onResume() }
        }
    }

    fun trimMemory() {
        mainHandler.post {
            tabs.values.forEach { session ->
                if (session.id != activeTabId) {
                    session.webView.clearCache(false)
                }
            }
        }
    }

    fun destroyAll() {
        pendingRecoveries.values.forEach { mainHandler.removeCallbacks(it) }
        pendingRecoveries.clear()
        exitFullscreenVideo()
        runCatching { CookieManager.getInstance().flush() }
        tabs.values.forEach { session ->
            browserContainer.removeView(session.webView)
            session.webView.stopLoading()
            session.webView.destroy()
        }
        tabs.clear()
        activeTabId = null
        browserContainer.visibility = View.GONE
    }

    private fun buildDownloadsJsonArray(): JSONArray {
        val arr = JSONArray()
        val dm = activity.getSystemService(Context.DOWNLOAD_SERVICE) as? DownloadManager ?: return arr

        for ((id, item) in trackedDownloads) {
            var statusLabel = "queued"
            var bytesDown = 0L
            var bytesTotal = 0L
            var errorMsg: String? = null

            val cursor: Cursor? = runCatching {
                dm.query(DownloadManager.Query().setFilterById(id))
            }.getOrNull()

            cursor?.use { c ->
                if (c.moveToFirst()) {
                    val statusIdx = c.getColumnIndex(DownloadManager.COLUMN_STATUS)
                    val downIdx = c.getColumnIndex(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR)
                    val totalIdx = c.getColumnIndex(DownloadManager.COLUMN_TOTAL_SIZE_BYTES)
                    val reasonIdx = c.getColumnIndex(DownloadManager.COLUMN_REASON)
                    if (downIdx >= 0) bytesDown = c.getLong(downIdx).coerceAtLeast(0L)
                    if (totalIdx >= 0) bytesTotal = c.getLong(totalIdx).coerceAtLeast(0L)
                    val status = if (statusIdx >= 0) c.getInt(statusIdx) else DownloadManager.STATUS_PENDING
                    when (status) {
                        DownloadManager.STATUS_PENDING, DownloadManager.STATUS_PAUSED -> statusLabel = "queued"
                        DownloadManager.STATUS_RUNNING -> statusLabel = "running"
                        DownloadManager.STATUS_SUCCESSFUL -> statusLabel = "completed"
                        DownloadManager.STATUS_FAILED -> {
                            statusLabel = "failed"
                            val reason = if (reasonIdx >= 0) c.getInt(reasonIdx) else 0
                            errorMsg = "Download gagal (kode $reason)"
                        }
                    }
                }
            }

            val pct = when {
                statusLabel == "completed" -> 100
                bytesTotal > 0L -> ((bytesDown * 100L) / bytesTotal).toInt().coerceIn(0, 100)
                else -> 0
            }

            val obj = JSONObject()
                .put("id", "dl-$id")
                .put("downloadId", id)
                .put("fileName", item.fileName)
                .put("url", item.url)
                .put("mimeType", item.mimeType)
                .put("status", statusLabel)
                .put("progressPercent", pct)
                .put("bytesDownloaded", bytesDown)
                .put("bytesTotal", bytesTotal)
                .put("startedAt", item.startedAt)
            if (errorMsg != null) {
                obj.put("error", errorMsg)
            }
            arr.put(obj)
        }
        return arr
    }

    private fun showOnlyTab(active: TabSession) {
        activeTabId = active.id
        for (session in tabs.values) {
            session.webView.visibility = if (session.id == active.id) View.VISIBLE else View.GONE
        }
    }

    private fun shouldUseDesktopUa(session: TabSession): Boolean =
        session.desktopMode || session.forceDesktopUserAgent

    private fun applyRendererPriority(session: TabSession, important: Boolean) {
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.O) {
            runCatching {
                val policy = if (important || session.isMediaPlaying || isFullscreenVideoActive()) {
                    WebView.RENDERER_PRIORITY_IMPORTANT
                } else {
                    WebView.RENDERER_PRIORITY_BOUND
                }
                session.webView.setRendererPriorityPolicy(policy, false)
            }
        }
    }

    private fun isSameVideoUrl(a: String, b: String): Boolean {
        if (a == b) return true
        val ua = runCatching { Uri.parse(a) }.getOrNull() ?: return false
        val ub = runCatching { Uri.parse(b) }.getOrNull() ?: return false
        if (!compatManager.isYouTubeCompatOrigin(a) || !compatManager.isYouTubeCompatOrigin(b)) return false
        return ua.path == ub.path &&
            ua.getQueryParameter("v") == ub.getQueryParameter("v") &&
            ua.getQueryParameter("list") == ub.getQueryParameter("list")
    }

    private fun applyUserAgent(session: TabSession) {
        val useDesktop = shouldUseDesktopUa(session)
        session.webView.settings.userAgentString = if (useDesktop) {
            effectiveDesktopUserAgent
        } else {
            effectiveMobileUserAgent
        }
        runCatching {
            if (WebViewFeature.isFeatureSupported(WebViewFeature.USER_AGENT_METADATA)) {
                val metadata: UserAgentMetadata = if (useDesktop) {
                    UserAgentMetadata.Builder()
                        .setMobile(false)
                        .setPlatform("Linux")
                        .setPlatformVersion("6.1.0")
                        .setArchitecture("x86")
                        .setBitness(64)
                        .setModel("")
                        .setWow64(false)
                        .setFullVersion(desktopChromeFullVersion)
                        .build()
                } else {
                    // AndroidX WebKit 1.12.1 declares setUserAgentMetadata as @NonNull.
                    // Pass an empty Builder().build() instance to reset desktop overrides without fabricating values.
                    UserAgentMetadata.Builder().build()
                }
                WebSettingsCompat.setUserAgentMetadata(session.webView.settings, metadata)
            }
        }
    }

    private fun applyDesktopViewportSettings(session: TabSession, containerWidthPx: Int = 0) {
        val settings = session.webView.settings
        settings.useWideViewPort = true
        settings.loadWithOverviewMode = true
        settings.layoutAlgorithm = WebSettings.LayoutAlgorithm.TEXT_AUTOSIZING
        if (session.desktopMode) {
            // Never alter initialScale while video playback or fullscreen is active.
            if (session.isMediaPlaying || isFullscreenVideoActive()) return
            val viewW = containerWidthPx
                .takeIf { it > 0 }
                ?: session.webView.width.takeIf { it > 0 }
                ?: browserContainer.width.takeIf { it > 0 }
                ?: activity.resources.displayMetrics.widthPixels
            val desktopW = session.desktopViewportWidth.coerceIn(MIN_DESKTOP_VIEWPORT_WIDTH, MAX_DESKTOP_VIEWPORT_WIDTH)
            val baseFitScale = (viewW.toFloat() / desktopW.toFloat()) * 100f
            val finalScale = (baseFitScale * (session.zoomPercent / 100f)).roundToInt().coerceIn(25, 250)
            if (session.lastAppliedInitialScale != finalScale) {
                session.lastAppliedInitialScale = finalScale
                session.webView.setInitialScale(finalScale)
            }
        } else if (session.lastAppliedInitialScale != 0 && !session.isMediaPlaying && !isFullscreenVideoActive()) {
            session.lastAppliedInitialScale = 0
            session.webView.setInitialScale(0)
        }
    }

    private fun loadWithDesktopAwareHeaders(session: TabSession, url: String) {
        if (shouldUseDesktopUa(session)) {
            session.webView.loadUrl(url, desktopRequestHeaders)
        } else {
            session.webView.loadUrl(url)
        }
    }

    private fun injectDesktopViewportScript(session: TabSession, dispatchResize: Boolean = false) {
        if (!session.desktopMode) return
        val desktopW = session.desktopViewportWidth.coerceIn(MIN_DESKTOP_VIEWPORT_WIDTH, MAX_DESKTOP_VIEWPORT_WIDTH)
        val viewW = session.webView.width.takeIf { it > 0 } ?: activity.resources.displayMetrics.widthPixels
        val fitScale = ((viewW.toFloat() / desktopW.toFloat()) * (session.zoomPercent / 100f))
            .coerceIn(0.25f, 2.5f)
        val scaleStr = String.format(Locale.US, "%.3f", fitScale)
        val useDesktopUa = shouldUseDesktopUa(session)
        val majorVer = desktopChromeMajorVersion
        val fullVer = desktopChromeFullVersion
        val preferCompatCodec = session.codecFallbackMode == "h264_vp9_8bit"
        val allowResize = dispatchResize && !session.isMediaPlaying && !isFullscreenVideoActive()
        val emitResizeJs = if (allowResize) "window.dispatchEvent(new Event('resize'));" else ""

        // Keep YouTube player 100% native: ZERO hooks on MediaSource or MSE APIs.
        val js = """
            (function() {
              try {
                var targetContent = 'width=$desktopW, initial-scale=$scaleStr, minimum-scale=0.1, maximum-scale=5.0, user-scalable=yes';
                function enforceMeta() {
                  var head = document.head || document.getElementsByTagName('head')[0];
                  if (!head) return;
                  var metas = document.querySelectorAll('meta[name="viewport"]');
                  var meta = metas.length > 0 ? metas[0] : document.createElement('meta');
                  meta.setAttribute('name', 'viewport');
                  if (meta.getAttribute('content') !== targetContent) {
                    meta.setAttribute('content', targetContent);
                  }
                  if (!meta.parentNode) head.appendChild(meta);
                  for (var i = 1; i < metas.length; i++) {
                    metas[i].parentNode && metas[i].parentNode.removeChild(metas[i]);
                  }
                }
                enforceMeta();
                if (!window.__nexoraDesktopVpObserver && document.head) {
                  var pendingRaf = 0;
                  window.__nexoraDesktopVpObserver = new MutationObserver(function() {
                    if (pendingRaf) return;
                    pendingRaf = requestAnimationFrame(function() {
                      pendingRaf = 0;
                      enforceMeta();
                    });
                  });
                  window.__nexoraDesktopVpObserver.observe(document.head, {
                    childList: true,
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['content']
                  });
                }
                if ($useDesktopUa && !window.__nexoraDesktopUaPatched) {
                  window.__nexoraDesktopUaPatched = true;
                  try {
                    Object.defineProperty(navigator, 'platform', { get: function() { return 'Linux x86_64'; }, configurable: true });
                  } catch (_) {}
                  try {
                    if (navigator.userAgentData) {
                      var brands = [
                        { brand: 'Chromium', version: '$majorVer' },
                        { brand: 'Google Chrome', version: '$majorVer' },
                        { brand: 'Not?A_Brand', version: '99' }
                      ];
                      Object.defineProperty(navigator, 'userAgentData', {
                        get: function() {
                          return {
                            brands: brands,
                            mobile: false,
                            platform: 'Linux',
                            getHighEntropyValues: function() {
                              return Promise.resolve({
                                architecture: 'x86',
                                bitness: '64',
                                brands: brands,
                                fullVersionList: brands.map(function(b){ return { brand: b.brand, version: '$fullVer' }; }),
                                mobile: false,
                                model: '',
                                platform: 'Linux',
                                platformVersion: '6.1.0',
                                uaFullVersion: '$fullVer',
                                wow64: false
                              });
                            },
                            toJSON: function() {
                              return { brands: brands, mobile: false, platform: 'Linux' };
                            }
                          };
                        },
                        configurable: true
                      });
                    }
                  } catch (_) {}
                }
                window.__nexoraCompatCodecMode = $preferCompatCodec ? 'h264_vp9_8bit' : 'native';
                if (!window.__nexoraYtMonitorAttached) {
                  window.__nexoraYtMonitorAttached = true;
                  var lastReportedUrl = '';
                  var lastReportedSec = -1;
                  function emitMedia(payload) {
                    try {
                      console.info('__NEXORA_MEDIA__:' + JSON.stringify(payload));
                    } catch (_) {}
                  }
                  function reportSpaUrl() {
                    var href = String(location.href || '');
                    if (href && href !== lastReportedUrl) {
                      lastReportedUrl = href;
                      emitMedia({ kind: 'spaUrl', url: href });
                    }
                  }
                  function bindVideo(v) {
                    if (!v || v.__nexoraBound) return;
                    v.__nexoraBound = true;
                    v.addEventListener('playing', function() {
                      emitMedia({ kind: 'state', playing: true, time: Math.floor(v.currentTime || 0), url: String(location.href || '') });
                    }, { passive: true });
                    v.addEventListener('pause', function() {
                      emitMedia({ kind: 'state', playing: false, time: Math.floor(v.currentTime || 0), url: String(location.href || '') });
                    }, { passive: true });
                    v.addEventListener('ended', function() {
                      emitMedia({ kind: 'state', playing: false, time: Math.floor(v.currentTime || 0), url: String(location.href || '') });
                    }, { passive: true });
                    v.addEventListener('timeupdate', function() {
                      var t = Math.floor(v.currentTime || 0);
                      if (Math.abs(t - lastReportedSec) >= 5) {
                        lastReportedSec = t;
                        emitMedia({ kind: 'time', playing: !v.paused && !v.ended, time: t, url: String(location.href || '') });
                      }
                    }, { passive: true });
                    v.addEventListener('error', function() {
                      var err = v.error;
                      var code = err ? err.code : 0;
                      var msg = err && err.message ? String(err.message) : '';
                      emitMedia({ kind: 'videoError', code: code, message: msg, time: Math.floor(v.currentTime || 0), url: String(location.href || '') });
                    }, { passive: true });
                  }
                  document.querySelectorAll('video').forEach(bindVideo);
                  var mo = new MutationObserver(function() {
                    document.querySelectorAll('video').forEach(bindVideo);
                    reportSpaUrl();
                  });
                  if (document.documentElement) {
                    mo.observe(document.documentElement, { childList: true, subtree: true });
                  }
                  window.addEventListener('yt-navigate-finish', reportSpaUrl, { passive: true });
                  window.addEventListener('popstate', reportSpaUrl, { passive: true });
                  reportSpaUrl();
                }
                $emitResizeJs
              } catch (_) {}
            })();
        """.trimIndent()
        runCatching { session.webView.evaluateJavascript(js, null) }
    }

    private fun handleConsoleMediaMessage(session: TabSession, message: String): Boolean {
        val prefix = "__NEXORA_MEDIA__:"
        if (!message.startsWith(prefix)) return false
        val jsonStr = message.removePrefix(prefix)
        runCatching {
            val obj = JSONObject(jsonStr)
            val kind = obj.optString("kind")
            val reportedUrl = obj.optString("url")
            if (reportedUrl.isNotBlank() && isAllowedWebUrl(reportedUrl) && reportedUrl != session.lastSyncedSpaUrl) {
                session.lastSyncedSpaUrl = reportedUrl
                session.currentUrl = reportedUrl
                emitEvent(
                    JSONObject()
                        .put("type", "urlChanged")
                        .put("tabId", session.id)
                        .put("url", reportedUrl)
                        .put("canGoBack", session.webView.canGoBack())
                        .put("canGoForward", session.webView.canGoForward())
                )
            }
            when (kind) {
                "state", "time" -> {
                    val playing = obj.optBoolean("playing", session.isMediaPlaying)
                    val sec = obj.optInt("time", session.lastPlaybackPositionSec).coerceAtLeast(0)
                    session.isMediaPlaying = playing
                    if (sec > 0) session.lastPlaybackPositionSec = sec
                    applyRendererPriority(session, important = playing || session.id == activeTabId)
                    if (kind == "state") {
                        emitEvent(
                            JSONObject()
                                .put("type", "mediaPlaybackChanged")
                                .put("tabId", session.id)
                                .put("playing", playing)
                                .put("positionSec", session.lastPlaybackPositionSec)
                        )
                    }
                }
                "videoError" -> {
                    val code = obj.optInt("code", 0)
                    val errMsg = obj.optString("message")
                    val sec = obj.optInt("time", session.lastPlaybackPositionSec).coerceAtLeast(0)
                    if (sec > 0) session.lastPlaybackPositionSec = sec
                    session.isMediaPlaying = false
                    val isCodecOrDecode = code == 3 || code == 4 ||
                        errMsg.contains("decode", ignoreCase = true) ||
                        errMsg.contains("codec", ignoreCase = true) ||
                        errMsg.contains("av01", ignoreCase = true) ||
                        errMsg.contains("vp09", ignoreCase = true)
                    val failingUrl = reportedUrl.takeIf { isAllowedWebUrl(it) } ?: session.currentUrl
                    if (isCodecOrDecode && !session.codecFallbackAttempted && isAllowedWebUrl(failingUrl)) {
                        session.codecFallbackAttempted = true
                        session.codecFallbackMode = "h264_vp9_8bit"
                        val resumeUrl = compatManager.appendTimestampIfYouTubeWatch(failingUrl, session.lastPlaybackPositionSec)
                        emitEvent(
                            JSONObject()
                                .put("type", "codecFallbackAttempt")
                                .put("tabId", session.id)
                                .put("mode", "h264_vp9_8bit")
                                .put("positionSec", session.lastPlaybackPositionSec)
                                .put("url", resumeUrl)
                        )
                        session.currentUrl = resumeUrl
                        session.requestedUrl = resumeUrl
                        loadWithDesktopAwareHeaders(session, resumeUrl)
                    } else if (session.stream403Count > 0) {
                        val info = compatManager.classifyError(403, "HTTP 403 Forbidden stream error", false, false)
                        lastPlaybackError = info.userMessage
                        lastPlaybackErrorCategory = info.category
                        emitEvent(
                            JSONObject()
                                .put("type", "loadError")
                                .put("tabId", session.id)
                                .put("errorCode", 403)
                                .put("errorCategory", info.category)
                                .put("description", info.userMessage)
                                .put("suggestion", info.suggestion)
                                .put("failingUrl", compatManager.appendTimestampIfYouTubeWatch(failingUrl, session.lastPlaybackPositionSec))
                                .put("openInChromeSuggested", true)
                        )
                    } else {
                        val info = compatManager.classifyError(code, "MEDIA_ERR_DECODE $errMsg", false, false)
                        lastPlaybackError = info.userMessage
                        lastPlaybackErrorCategory = info.category
                        emitEvent(
                            JSONObject()
                                .put("type", "loadError")
                                .put("tabId", session.id)
                                .put("errorCode", code)
                                .put("errorCategory", info.category)
                                .put("description", info.userMessage)
                                .put("suggestion", info.suggestion)
                                .put("failingUrl", compatManager.appendTimestampIfYouTubeWatch(failingUrl, session.lastPlaybackPositionSec))
                                .put("openInChromeSuggested", true)
                        )
                    }
                }
            }
        }
        return true
    }

    private fun applyZoom(session: TabSession, zoomPercent: Int) {
        val clamped = zoomPercent.coerceIn(50, 200)
        session.zoomPercent = clamped
        session.webView.settings.textZoom = clamped
    }

    private fun applyHardwareLayerIfSupported(webView: WebView) {
        runCatching {
            val flags = activity.window?.attributes?.flags ?: 0
            if ((flags and WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED) != 0) {
                webView.setLayerType(View.LAYER_TYPE_HARDWARE, null)
            }
        }
    }

    private fun applyCookiePolicy(webView: WebView, enabled: Boolean) {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(enabled)
        cm.setAcceptThirdPartyCookies(webView, false)
    }

    private fun applyScopedCookiePolicy(webView: WebView, url: String) {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(cookiesEnabled)
        val allowThirdParty =
            cookiesEnabled &&
            youtubeCompatCookiesEnabled &&
            compatManager.isYouTubeCompatOrigin(url)
        cm.setAcceptThirdPartyCookies(webView, allowThirdParty)
    }

    private fun capturePlaybackTimeAndReload(session: TabSession, fallbackUrl: String) {
        val js = "(function(){var v=document.querySelector('video');return v&&isFinite(v.currentTime)?Math.floor(v.currentTime):0;})();"
        runCatching {
            session.webView.evaluateJavascript(js) { raw ->
                val sec = raw?.trim()?.toIntOrNull() ?: 0
                val targetUrl = compatManager.appendTimestampIfYouTubeWatch(fallbackUrl, sec)
                session.currentUrl = targetUrl
                session.requestedUrl = targetUrl
                loadWithDesktopAwareHeaders(session, targetUrl)
            }
        }.onFailure {
            loadWithDesktopAwareHeaders(session, fallbackUrl)
        }
    }

    private fun scheduleAutoRecovery(
        session: TabSession,
        failingUrl: String,
        category: String,
        userMessage: String,
    ) {
        lastPlaybackError = userMessage
        lastPlaybackErrorCategory = category
        if (!compatManager.canAutoRecover(session.recoveryAttempts, category)) {
            return
        }
        val attempt = session.recoveryAttempts
        session.recoveryAttempts = attempt + 1
        val delayMs = compatManager.computeBackoffMs(attempt)
        pendingRecoveries.remove(session.id)?.let { mainHandler.removeCallbacks(it) }
        val task = Runnable {
            pendingRecoveries.remove(session.id)
            if (tabs[session.id] == null) return@Runnable
            emitEvent(
                JSONObject()
                    .put("type", "recoveryAttempt")
                    .put("tabId", session.id)
                    .put("attempt", attempt + 1)
                    .put("maxAttempts", YouTubeCompatibilityManager.MAX_RETRIES)
                    .put("category", category)
            )
            applyScopedCookiePolicy(session.webView, failingUrl)
            capturePlaybackTimeAndReload(session, failingUrl)
        }
        pendingRecoveries[session.id] = task
        mainHandler.postDelayed(task, delayMs)
    }

    private fun hasAndroidPermission(permission: String): Boolean {
        return ContextCompat.checkSelfPermission(activity, permission) == PackageManager.PERMISSION_GRANTED
    }

    private fun handleWebsitePermissionRequest(request: PermissionRequest) {
        val originLabel = formatOriginLabel(request.origin?.toString().orEmpty())
        val supported = mutableListOf<String>()
        val labels = mutableListOf<String>()

        for (res in request.resources.orEmpty()) {
            when (res) {
                PermissionRequest.RESOURCE_VIDEO_CAPTURE -> {
                    if (hasAndroidPermission(Manifest.permission.CAMERA)) {
                        supported.add(res)
                        labels.add("Kamera")
                    }
                }
                PermissionRequest.RESOURCE_AUDIO_CAPTURE -> {
                    if (hasAndroidPermission(Manifest.permission.RECORD_AUDIO)) {
                        supported.add(res)
                        labels.add("Mikrofon")
                    }
                }
                PermissionRequest.RESOURCE_PROTECTED_MEDIA_ID -> {
                    supported.add(res)
                    labels.add("Konten media terproteksi (DRM)")
                }
                PermissionRequest.RESOURCE_MIDI_SYSEX -> {
                    supported.add(res)
                    labels.add("Perangkat MIDI")
                }
            }
        }

        if (supported.isEmpty() || activity.isFinishing || activity.isDestroyed) {
            request.deny()
            return
        }

        val resolved = AtomicBoolean(false)
        mainHandler.post {
            if (activity.isFinishing || activity.isDestroyed) {
                if (resolved.compareAndSet(false, true)) request.deny()
                return@post
            }
            val summary = labels.distinct().joinToString(", ")
            AlertDialog.Builder(activity)
                .setTitle("Permintaan Izin Situs")
                .setMessage("Situs $originLabel meminta akses ke: $summary.")
                .setPositiveButton("Izinkan") { _, _ ->
                    if (resolved.compareAndSet(false, true)) {
                        request.grant(supported.distinct().toTypedArray())
                    }
                }
                .setNegativeButton("Tolak") { _, _ ->
                    if (resolved.compareAndSet(false, true)) {
                        request.deny()
                    }
                }
                .setOnCancelListener {
                    if (resolved.compareAndSet(false, true)) {
                        request.deny()
                    }
                }
                .show()
        }
    }

    private fun handleGeolocationPrompt(
        origin: String?,
        callback: GeolocationPermissions.Callback?,
    ) {
        if (callback == null) return
        val hasFine = hasAndroidPermission(Manifest.permission.ACCESS_FINE_LOCATION)
        val hasCoarse = hasAndroidPermission(Manifest.permission.ACCESS_COARSE_LOCATION)
        if ((!hasFine && !hasCoarse) || origin.isNullOrBlank() || activity.isFinishing || activity.isDestroyed) {
            callback.invoke(origin, false, false)
            return
        }

        val originLabel = formatOriginLabel(origin)
        val resolved = AtomicBoolean(false)
        mainHandler.post {
            if (activity.isFinishing || activity.isDestroyed) {
                if (resolved.compareAndSet(false, true)) callback.invoke(origin, false, false)
                return@post
            }
            AlertDialog.Builder(activity)
                .setTitle("Permintaan Lokasi")
                .setMessage("Situs $originLabel meminta akses lokasi perangkat untuk sesi ini.")
                .setPositiveButton("Izinkan") { _, _ ->
                    if (resolved.compareAndSet(false, true)) {
                        callback.invoke(origin, true, false)
                    }
                }
                .setNegativeButton("Tolak") { _, _ ->
                    if (resolved.compareAndSet(false, true)) {
                        callback.invoke(origin, false, false)
                    }
                }
                .setOnCancelListener {
                    if (resolved.compareAndSet(false, true)) {
                        callback.invoke(origin, false, false)
                    }
                }
                .show()
        }
    }

    private fun encodeFaviconDataUrl(icon: Bitmap?): String? {
        if (icon == null || icon.isRecycled) return null
        return runCatching {
            val scaled = if (icon.width > 32 || icon.height > 32) {
                Bitmap.createScaledBitmap(icon, 32, 32, true)
            } else {
                icon
            }
            val out = ByteArrayOutputStream()
            scaled.compress(Bitmap.CompressFormat.PNG, 90, out)
            val bytes = out.toByteArray()
            if (scaled !== icon) scaled.recycle()
            if (bytes.isEmpty() || bytes.size > MAX_FAVICON_BYTES) return null
            "data:image/png;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
        }.getOrNull()
    }

    private fun mapSslErrorMessage(primaryError: Int): String {
        return when (primaryError) {
            SslError.SSL_EXPIRED -> "Sertifikat SSL situs sudah kedaluwarsa. Koneksi dibatalkan demi keamanan."
            SslError.SSL_IDMISMATCH -> "Nama domain tidak cocok dengan sertifikat SSL situs. Koneksi dibatalkan demi keamanan."
            SslError.SSL_NOTYETVALID -> "Sertifikat SSL situs belum berlaku. Koneksi dibatalkan demi keamanan."
            SslError.SSL_UNTRUSTED -> "Otoritas sertifikat SSL situs tidak tepercaya. Koneksi dibatalkan demi keamanan."
            SslError.SSL_DATE_INVALID -> "Tanggal sertifikat SSL tidak valid. Koneksi dibatalkan demi keamanan."
            else -> "Sertifikat SSL situs tidak valid atau tidak tepercaya. Koneksi dibatalkan demi keamanan."
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun handlePopupWindow(
        sourceTabId: String,
        isUserGesture: Boolean,
        resultMsg: Message?,
    ): Boolean {
        if (!isUserGesture || resultMsg == null) return false
        val transport = resultMsg.obj as? WebView.WebViewTransport ?: return false

        val destroyed = AtomicBoolean(false)
        val transientWebView = WebView(activity)
        val cleanup = {
            if (destroyed.compareAndSet(false, true)) {
                transientWebView.stopLoading()
                transientWebView.destroy()
            }
        }

        transientWebView.settings.apply {
            javaScriptEnabled = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
        }
        transientWebView.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                val targetUrl = sanitizeWebUrl(request.url?.toString().orEmpty())
                if (targetUrl != null) {
                    emitEvent(
                        JSONObject()
                            .put("type", "newTabRequested")
                            .put("fromTabId", sourceTabId)
                            .put("url", targetUrl)
                    )
                }
                mainHandler.post { cleanup() }
                return true
            }

            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                val targetUrl = sanitizeWebUrl(url.orEmpty())
                if (targetUrl != null) {
                    emitEvent(
                        JSONObject()
                            .put("type", "newTabRequested")
                            .put("fromTabId", sourceTabId)
                            .put("url", targetUrl)
                    )
                }
                mainHandler.post { cleanup() }
            }
        }

        transport.webView = transientWebView
        resultMsg.sendToTarget()
        // Guard against leaking transient popup WebView if the page never navigates.
        mainHandler.postDelayed({ cleanup() }, 5000L)
        return true
    }

    @SuppressLint("SetJavaScriptEnabled")
    private fun getOrCreateTab(tabId: String, desktopMode: Boolean, zoomPercent: Int): TabSession {
        tabs[tabId]?.let { return it }

        // Enforce cap to prevent unbounded RAM usage when many tabs are opened
        if (tabs.size >= MAX_OPEN_TABS) {
            val oldestKey = tabs.keys.firstOrNull { it != activeTabId }
            if (oldestKey != null) {
                tabs.remove(oldestKey)?.let { old ->
                    browserContainer.removeView(old.webView)
                    old.webView.stopLoading()
                    old.webView.destroy()
                }
            }
        }

        val wv = WebView(activity).apply {
            layoutParams = FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
            )
            visibility = View.GONE
            isFocusable = true
            isFocusableInTouchMode = true
            overScrollMode = View.OVER_SCROLL_IF_CONTENT_SCROLLS

            settings.apply {
                javaScriptEnabled = true
                domStorageEnabled = true
                databaseEnabled = true
                allowFileAccess = false
                allowContentAccess = false
                @Suppress("DEPRECATION")
                allowFileAccessFromFileURLs = false
                @Suppress("DEPRECATION")
                allowUniversalAccessFromFileURLs = false
                javaScriptCanOpenWindowsAutomatically = true
                setSupportMultipleWindows(true)
                mediaPlaybackRequiresUserGesture = false
                loadWithOverviewMode = true
                useWideViewPort = true
                setSupportZoom(true)
                builtInZoomControls = true
                displayZoomControls = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                textZoom = zoomPercent.coerceIn(50, 200)
                userAgentString = if (desktopMode || defaultForceDesktopUserAgent) {
                    effectiveDesktopUserAgent
                } else {
                    effectiveMobileUserAgent
                }
            }

            // Strictly ZERO JS bridge interfaces on untrusted guest web pages!
            applyHardwareLayerIfSupported(this)
            applyCookiePolicy(this, cookiesEnabled)

            setDownloadListener { downloadUrl, _, contentDisposition, mimeType, _ ->
                if (isAllowedWebUrl(downloadUrl)) {
                    val fileName = URLUtil.guessFileName(downloadUrl, contentDisposition, mimeType)
                    startDownload(downloadUrl, fileName, mimeType.orEmpty())
                }
            }

            webChromeClient = object : WebChromeClient() {
                override fun onConsoleMessage(consoleMessage: android.webkit.ConsoleMessage?): Boolean {
                    val msg = consoleMessage?.message().orEmpty()
                    val session = tabs[tabId]
                    if (session != null && msg.startsWith("__NEXORA_MEDIA__:")) {
                        return handleConsoleMediaMessage(session, msg)
                    }
                    return super.onConsoleMessage(consoleMessage)
                }

                override fun onProgressChanged(view: WebView?, newProgress: Int) {
                    emitEvent(
                        JSONObject()
                            .put("type", "progressChanged")
                            .put("tabId", tabId)
                            .put("progress", newProgress)
                    )
                }

                override fun onReceivedTitle(view: WebView?, title: String?) {
                    if (!title.isNullOrBlank()) {
                        emitEvent(
                            JSONObject()
                                .put("type", "titleChanged")
                                .put("tabId", tabId)
                                .put("title", title)
                        )
                    }
                }

                override fun onReceivedIcon(view: WebView?, icon: Bitmap?) {
                    val dataUrl = encodeFaviconDataUrl(icon) ?: return
                    emitEvent(
                        JSONObject()
                            .put("type", "faviconChanged")
                            .put("tabId", tabId)
                            .put("favicon", dataUrl)
                    )
                }

                override fun onCreateWindow(
                    view: WebView?,
                    isDialog: Boolean,
                    isUserGesture: Boolean,
                    resultMsg: Message?,
                ): Boolean = handlePopupWindow(tabId, isUserGesture, resultMsg)

                override fun onPermissionRequest(request: PermissionRequest?) {
                    if (request != null) {
                        handleWebsitePermissionRequest(request)
                    }
                }

                override fun onGeolocationPermissionsShowPrompt(
                    origin: String?,
                    callback: GeolocationPermissions.Callback?,
                ) {
                    handleGeolocationPrompt(origin, callback)
                }

                override fun onShowFileChooser(
                    view: WebView?,
                    filePathCallback: ValueCallback<Array<Uri>>?,
                    fileChooserParams: FileChooserParams?
                ): Boolean = onRequestFileChooser(filePathCallback, fileChooserParams)

                override fun onShowCustomView(view: View?, callback: CustomViewCallback?) {
                    if (view == null) return
                    if (customVideoView != null) {
                        callback?.onCustomViewHidden()
                        return
                    }
                    wasBrowserContainerVisibleBeforeFs = browserContainer.visibility == View.VISIBLE
                    wasKeepScreenOnBeforeFs =
                        ((activity.window?.attributes?.flags ?: 0) and WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) != 0
                    customVideoView = view
                    customVideoCallback = callback
                    browserContainer.visibility = View.GONE
                    fullscreenContainer.removeAllViews()
                    fullscreenContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    fullscreenContainer.visibility = View.VISIBLE
                    activity.window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
                    setVideoFullscreenSystemBars(entering = true)
                    emitEvent(
                        JSONObject()
                            .put("type", "fullscreenChanged")
                            .put("fullscreen", true)
                    )
                }

                override fun onHideCustomView() {
                    exitFullscreenVideo()
                }
            }

            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(
                    view: WebView,
                    request: WebResourceRequest
                ): Boolean {
                    val url = request.url?.toString().orEmpty()
                    // Keep all http(s) navigation & redirects inside NEXORA WebView (never launch Chrome).
                    // Block javascript:, data:, file:, content:, vbscript:, intent:, and custom schemes.
                    if (!isAllowedWebUrl(url)) return true
                    val session = tabs[tabId]
                    if (session != null && request.isForMainFrame && session.desktopMode) {
                        val rewritten = rewriteUrlForDesktopMode(url, true)
                        if (rewritten != url) {
                            session.requestedUrl = rewritten
                            session.currentUrl = rewritten
                            loadWithDesktopAwareHeaders(session, rewritten)
                            return true
                        }
                    }
                    return false
                }

                override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    val safeUrl = url.orEmpty()
                    tabs[tabId]?.let { session ->
                        session.currentUrl = safeUrl
                        session.hasLoadedInitialUrl = true
                        applyScopedCookiePolicy(view, safeUrl)
                        if (session.desktopMode) {
                            applyDesktopViewportSettings(session)
                            injectDesktopViewportScript(session)
                        }
                    }
                    emitEvent(
                        JSONObject()
                            .put("type", "urlChanged")
                            .put("tabId", tabId)
                            .put("url", safeUrl)
                            .put("canGoBack", view.canGoBack())
                            .put("canGoForward", view.canGoForward())
                    )
                }

                override fun onPageCommitVisible(view: WebView, url: String?) {
                    super.onPageCommitVisible(view, url)
                    tabs[tabId]?.let { session ->
                        if (session.desktopMode) {
                            injectDesktopViewportScript(session)
                        }
                    }
                }

                override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                    super.doUpdateVisitedHistory(view, url, isReload)
                    val safeUrl = url.orEmpty()
                    if (!isAllowedWebUrl(safeUrl)) return
                    tabs[tabId]?.let { session ->
                        if (safeUrl == session.lastSyncedSpaUrl && !isReload) return
                        session.lastSyncedSpaUrl = safeUrl
                        session.currentUrl = safeUrl
                    }
                    emitEvent(
                        JSONObject()
                            .put("type", "urlChanged")
                            .put("tabId", tabId)
                            .put("url", safeUrl)
                            .put("canGoBack", view.canGoBack())
                            .put("canGoForward", view.canGoForward())
                    )
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    val safeUrl = url.orEmpty()
                    tabs[tabId]?.let { session ->
                        session.currentUrl = safeUrl
                        session.recoveryAttempts = 0
                        pendingRecoveries.remove(session.id)?.let { mainHandler.removeCallbacks(it) }
                        applyScopedCookiePolicy(view, safeUrl)
                        if (session.desktopMode) {
                            applyDesktopViewportSettings(session)
                            injectDesktopViewportScript(session)
                        }
                    }
                    runCatching { CookieManager.getInstance().flush() }
                    emitEvent(
                        JSONObject()
                            .put("type", "loadFinished")
                            .put("tabId", tabId)
                            .put("url", safeUrl)
                            .put("canGoBack", view.canGoBack())
                            .put("canGoForward", view.canGoForward())
                    )
                }

                override fun onReceivedError(
                    view: WebView,
                    request: WebResourceRequest,
                    error: WebResourceError
                ) {
                    super.onReceivedError(view, request, error)
                    if (!request.isForMainFrame) return
                    val desc = error.description?.toString().orEmpty()
                    val failUrl = request.url?.toString().orEmpty()
                    val info = compatManager.classifyError(error.errorCode, desc, false, false)
                    lastPlaybackError = info.userMessage
                    lastPlaybackErrorCategory = info.category
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCode", error.errorCode)
                            .put("errorCategory", info.category)
                            .put("description", info.userMessage)
                            .put("suggestion", info.suggestion)
                            .put("failingUrl", failUrl)
                    )
                    tabs[tabId]?.let { session ->
                        if (isAllowedWebUrl(failUrl)) {
                            scheduleAutoRecovery(session, failUrl, info.category, info.userMessage)
                        }
                    }
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: WebResourceResponse
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    val failUrl = request.url?.toString().orEmpty()
                    val statusCode = errorResponse.statusCode
                    val isVideoStream403 = statusCode == 403 && (
                        request.isForMainFrame ||
                        failUrl.contains("googlevideo.com", ignoreCase = true) ||
                        failUrl.contains("videoplayback", ignoreCase = true)
                    )
                    if (isVideoStream403) {
                        tabs[tabId]?.let { session ->
                            session.stream403Count += 1
                            if (request.isForMainFrame) {
                                val info = compatManager.classifyError(403, "HTTP 403 Forbidden stream", false, false)
                                lastPlaybackError = info.userMessage
                                lastPlaybackErrorCategory = info.category
                                emitEvent(
                                    JSONObject()
                                        .put("type", "loadError")
                                        .put("tabId", tabId)
                                        .put("errorCode", 403)
                                        .put("errorCategory", info.category)
                                        .put("description", info.userMessage)
                                        .put("suggestion", info.suggestion)
                                        .put("failingUrl", compatManager.appendTimestampIfYouTubeWatch(session.currentUrl.ifBlank { failUrl }, session.lastPlaybackPositionSec))
                                        .put("openInChromeSuggested", true)
                                )
                            }
                        }
                        return
                    }
                    if (!request.isForMainFrame) return
                    if (statusCode >= 500) {
                        val msg = "Server mengembalikan HTTP \$statusCode"
                        val info = compatManager.classifyError(statusCode, msg, false, false)
                        lastPlaybackError = info.userMessage
                        lastPlaybackErrorCategory = info.category
                        emitEvent(
                            JSONObject()
                                .put("type", "loadError")
                                .put("tabId", tabId)
                                .put("errorCode", statusCode)
                                .put("errorCategory", info.category)
                                .put("description", info.userMessage)
                                .put("suggestion", info.suggestion)
                                .put("failingUrl", failUrl)
                        )
                    }
                }

                override fun onReceivedSslError(
                    view: WebView,
                    handler: SslErrorHandler,
                    error: SslError
                ) {
                    handler.cancel()
                    val msg = mapSslErrorMessage(error.primaryError)
                    lastPlaybackError = msg
                    lastPlaybackErrorCategory = "SSL_ERROR"
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCode", error.primaryError)
                            .put("errorCategory", "SSL_ERROR")
                            .put("isSslError", true)
                            .put("description", msg)
                            .put("failingUrl", error.url.orEmpty())
                    )
                }

                override fun onRenderProcessGone(
                    view: WebView,
                    detail: RenderProcessGoneDetail
                ): Boolean {
                    val crashed = runCatching { detail.didCrash() }.getOrDefault(false)
                    NexoraLogger.error("Browser", "Tab renderer gone (tab=$tabId, crashed=$crashed)")
                    val info = compatManager.classifyError(0, "Renderer stopped", false, true)
                    lastPlaybackError = info.userMessage
                    lastPlaybackErrorCategory = info.category
                    val savedUrl = tabs[tabId]?.currentUrl.orEmpty()
                    val savedDesktopMode = tabs[tabId]?.desktopMode ?: defaultDesktopMode
                    val savedZoom = tabs[tabId]?.zoomPercent ?: defaultZoomPercent
                    pendingRecoveries.remove(tabId)?.let { mainHandler.removeCallbacks(it) }
                    runCatching {
                        browserContainer.removeView(view)
                        view.destroy()
                    }
                    tabs.remove(tabId)
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCategory", info.category)
                            .put("description", info.userMessage)
                            .put("suggestion", info.suggestion)
                            .put("failingUrl", savedUrl)
                    )
                    if (isAllowedWebUrl(savedUrl)) {
                        val recreated = getOrCreateTab(tabId, savedDesktopMode, savedZoom)
                        recreated.currentUrl = savedUrl
                        recreated.hasLoadedInitialUrl = true
                        loadWithDesktopAwareHeaders(recreated, savedUrl)
                    }
                    return true
                }
            }
        }

        val session = TabSession(
            id = tabId,
            webView = wv,
            desktopMode = desktopMode,
            forceDesktopUserAgent = defaultForceDesktopUserAgent,
            desktopViewportWidth = defaultDesktopViewportWidth,
            zoomPercent = zoomPercent.coerceIn(50, 200),
        )
        applyUserAgent(session)
        applyDesktopViewportSettings(session)
        tabs[tabId] = session
        browserContainer.addView(wv)
        return session
    }

    private fun emitEvent(payload: JSONObject) {
        onEventJson(payload.toString())
    }

    companion object {
        private const val MAX_OPEN_TABS = 8
        private const val MAX_FAVICON_BYTES = 16_384
        const val DEFAULT_DESKTOP_VIEWPORT_WIDTH = 1280
        const val MIN_DESKTOP_VIEWPORT_WIDTH = 1280
        const val MAX_DESKTOP_VIEWPORT_WIDTH = 2560
        const val DESKTOP_CHROME_LINUX_UA =
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        private const val FALLBACK_MOBILE_UA =
            "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"

        fun rewriteUrlForDesktopMode(rawUrl: String, desktopMode: Boolean): String {
            if (!desktopMode) return rawUrl
            val parsed = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return rawUrl
            val scheme = parsed.scheme?.lowercase(Locale.US) ?: return rawUrl
            if (scheme != "https" && scheme != "http") return rawUrl
            val host = parsed.host?.lowercase(Locale.US) ?: return rawUrl
            val nextHost = when {
                host == "m.youtube.com" || host == "music.m.youtube.com" -> "www.youtube.com"
                host == "m.facebook.com" || host == "touch.facebook.com" || host == "mbasic.facebook.com" -> "www.facebook.com"
                host == "m.wikipedia.org" -> "www.wikipedia.org"
                host.endsWith(".m.wikipedia.org") -> host.replace(".m.wikipedia.org", ".wikipedia.org")
                host == "mobile.twitter.com" -> "twitter.com"
                else -> host
            }
            if (nextHost == host) return rawUrl
            val builder = parsed.buildUpon().authority(nextHost)
            if (nextHost == "www.youtube.com" && parsed.getQueryParameter("persist_app") == null) {
                builder.appendQueryParameter("persist_app", "0")
            }
            return builder.build().toString()
        }

        fun isAllowedWebUrl(raw: String): Boolean {
            val trimmed = raw.trim().lowercase(Locale.US)
            return trimmed.startsWith("https://") || trimmed.startsWith("http://")
        }

        fun sanitizeWebUrl(raw: String): String? {
            val trimmed = raw.trim()
            if (!isAllowedWebUrl(trimmed)) return null
            val parsed = runCatching { Uri.parse(trimmed) }.getOrNull() ?: return null
            val scheme = parsed.scheme?.lowercase(Locale.US) ?: return null
            if (scheme != "https" && scheme != "http") return null
            if (parsed.host.isNullOrBlank()) return null
            return parsed.toString()
        }

        fun formatOriginLabel(raw: String): String {
            val parsed = runCatching { Uri.parse(raw) }.getOrNull()
            return parsed?.host?.takeIf { it.isNotBlank() } ?: raw.take(80)
        }

        fun sanitizeFileName(raw: String): String {
            val stripped = raw
                .replace('\\u0000', '_')
                .replace('/', '_')
                .replace('\\\\', '_')
                .replace("..", "_")
                .replace(Regex("[\\r\\n\\t:*?\\"<>|]"), "_")
                .trim()
            return stripped.ifBlank { "download_\${System.currentTimeMillis()}.bin" }.take(120)
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/browser/YouTubeCompatibilityManager.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Modul diagnostik kompatibilitas YouTube jangka panjang: memeriksa versi & provider Android System WebView, ketersediaan codec perangkat keras/lunak nyata via MediaCodecList, status jaringan ConnectivityManager, sesi cookie aman, klasifikasi error playback, dan pemulihan otomatis exponential backoff tanpa menghapus sesi login atau memodifikasi DRM/respons YouTube.',
    content: `package com.nexora.desktop.browser

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.MediaCodecList
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.WebView
import androidx.webkit.WebViewCompat
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.min
import kotlin.math.pow

class YouTubeCompatibilityManager(private val activity: Activity) {

    data class ErrorInfo(
        val category: String,
        val userMessage: String,
        val suggestion: String,
    )

    fun isYouTubeCompatOrigin(rawUrl: String): Boolean {
        if (rawUrl.isBlank()) return false
        val parsed = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return false
        val scheme = parsed.scheme?.lowercase(Locale.US) ?: return false
        if (scheme != "https" && scheme != "http") return false
        val host = parsed.host?.lowercase(Locale.US) ?: return false
        return TRUSTED_HOSTS.any { allowed -> host == allowed || host.endsWith(".\$allowed") }
    }

    fun appendTimestampIfYouTubeWatch(rawUrl: String, seconds: Int): String {
        if (seconds < 2 || !isYouTubeCompatOrigin(rawUrl)) return rawUrl
        val parsed = runCatching { Uri.parse(rawUrl) }.getOrNull() ?: return rawUrl
        val path = parsed.path.orEmpty()
        if (!path.startsWith("/watch") || parsed.getQueryParameter("v").isNullOrBlank()) return rawUrl
        return parsed.buildUpon()
            .clearQuery()
            .apply {
                for (name in parsed.queryParameterNames) {
                    if (name == "t") continue
                    parsed.getQueryParameter(name)?.let { appendQueryParameter(name, it) }
                }
                appendQueryParameter("t", "\${seconds}s")
            }
            .build()
            .toString()
    }

    fun canAutoRecover(attemptCount: Int, category: String): Boolean {
        if (attemptCount >= MAX_RETRIES) return false
        return category != "SSL_ERROR" &&
            category != "CODEC_UNSUPPORTED" &&
            category != "STREAM_FORBIDDEN_403" &&
            category != "WEBVIEW_OUTDATED"
    }

    fun computeBackoffMs(attemptIndex: Int): Long {
        val safeAttempt = attemptIndex.coerceIn(0, MAX_RETRIES)
        return (BASE_BACKOFF_MS * 2.0.pow(safeAttempt.toDouble())).toLong()
    }

    fun getNetworkStatus(): String {
        val cm = activity.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return "UNKNOWN"
        val network = cm.activeNetwork ?: return "OFFLINE"
        val caps = cm.getNetworkCapabilities(network) ?: return "OFFLINE"
        if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)) return "OFFLINE"
        return if (caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)) "ONLINE" else "UNVALIDATED"
    }

    fun classifyError(
        errorCode: Int,
        rawDescription: String,
        isSslError: Boolean,
        isRendererCrash: Boolean,
    ): ErrorInfo {
        if (isSslError) {
            return ErrorInfo(
                category = "SSL_ERROR",
                userMessage = "Sertifikat SSL/TLS tidak valid — koneksi diblokir demi keamanan.",
                suggestion = "Periksa tanggal perangkat dan jaringan Wi-Fi Anda.",
            )
        }
        if (isRendererCrash) {
            return ErrorInfo(
                category = "RENDERER_CRASH",
                userMessage = "Renderer Android System WebView berhenti karena memori rendah.",
                suggestion = "NEXORA memulihkan tab secara otomatis tanpa menghapus login Anda.",
            )
        }
        val desc = rawDescription.lowercase(Locale.US)
        val net = getNetworkStatus()
        if (net == "OFFLINE" || desc.contains("err_internet_disconnected")) {
            return ErrorInfo(
                category = "NETWORK_OFFLINE",
                userMessage = "Perangkat sedang offline atau jaringan terputus.",
                suggestion = "Periksa Wi-Fi/data seluler lalu ulangi pemutaran.",
            )
        }
        if (desc.contains("host_lookup") || desc.contains("name_not_resolved") || errorCode == -2) {
            return ErrorInfo(
                category = "DNS_OR_HOST",
                userMessage = "Server tidak dapat ditemukan (DNS/Host Lookup gagal).",
                suggestion = "Tunggu jaringan stabil lalu coba Repair Browser.",
            )
        }
        if (desc.contains("timeout") || desc.contains("timed_out") || errorCode == -8) {
            return ErrorInfo(
                category = "TIMEOUT",
                userMessage = "Waktu tunggu koneksi habis saat memuat video.",
                suggestion = "Pemulihan otomatis akan mencoba ulang dengan backoff.",
            )
        }
        if (errorCode == 403 || desc.contains("403") || desc.contains("forbidden")) {
            return ErrorInfo(
                category = "STREAM_FORBIDDEN_403",
                userMessage = "Stream video ditolak server (HTTP 403) atau token stream habis.",
                suggestion = "Coba muat ulang dari detik terakhir atau buka di Chrome.",
            )
        }
        if (
            desc.contains("codec") ||
            desc.contains("decode") ||
            desc.contains("media_err_decode") ||
            desc.contains("av01") ||
            desc.contains("vp09.02") ||
            desc.contains("10-bit")
        ) {
            return ErrorInfo(
                category = "CODEC_UNSUPPORTED",
                userMessage = "Format atau codec video (AV1/VP9 10-bit) gagal didekode.",
                suggestion = "Mencoba fallback H.264/VP9 8-bit satu kali dari detik terakhir, atau buka di Chrome.",
            )
        }
        if (errorCode in 500..599) {
            return ErrorInfo(
                category = "HTTP_SERVER_ERROR",
                userMessage = "Server mengalami gangguan (HTTP \$errorCode).",
                suggestion = "Coba muat ulang kembali beberapa saat lagi.",
            )
        }
        return ErrorInfo(
            category = "UNKNOWN_PLAYBACK_ERROR",
            userMessage = rawDescription.ifBlank { "Gagal memuat halaman video." },
            suggestion = "Jalankan Diagnose Browser untuk memeriksa WebView, codec, dan jaringan.",
        )
    }

    fun probeCodecs(): JSONObject {
        var h264 = false
        var vp9 = false
        var av1 = false
        var hevc = false
        var aac = false
        var opus = false
        val hwCodecs = LinkedHashSet<String>()
        runCatching {
            val list = MediaCodecList(MediaCodecList.REGULAR_CODECS)
            for (info in list.codecInfos) {
                if (info.isEncoder) continue
                val isHw = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    info.isHardwareAccelerated
                } else {
                    !info.name.lowercase(Locale.US).startsWith("omx.google.")
                }
                for (type in info.supportedTypes) {
                    when (type.lowercase(Locale.US)) {
                        "video/avc" -> {
                            h264 = true
                            if (isHw) hwCodecs.add("H.264")
                        }
                        "video/x-vnd.on2.vp9" -> {
                            vp9 = true
                            if (isHw) hwCodecs.add("VP9")
                        }
                        "video/av01" -> {
                            av1 = true
                            if (isHw) hwCodecs.add("AV1")
                        }
                        "video/hevc" -> {
                            hevc = true
                            if (isHw) hwCodecs.add("HEVC")
                        }
                        "audio/mp4a-latm" -> aac = true
                        "audio/opus" -> opus = true
                    }
                }
            }
        }
        return JSONObject()
            .put("h264", h264)
            .put("vp9", vp9)
            .put("av1", av1)
            .put("hevc", hevc)
            .put("aac", aac)
            .put("opus", opus)
            .put("hardwareAcceleratedCodecs", JSONArray(hwCodecs.toList()))
    }

    fun buildDiagnosticsJson(
        webView: WebView?,
        cookiesEnabled: Boolean,
        youtubeCompatCookiesEnabled: Boolean,
        lastError: String?,
        lastErrorCategory: String?,
        recoveryAttempts: Int,
    ): JSONObject {
        val pkg = runCatching { WebViewCompat.getCurrentWebViewPackage(activity) }.getOrNull()
        val provider = pkg?.packageName ?: "com.google.android.webview"
        val versionName = pkg?.versionName ?: "Unknown"
        val major = Regex("^(\\\\d+)").find(versionName)?.groupValues?.getOrNull(1)?.toIntOrNull() ?: 0
        val outdated = major in 1 until MIN_RECOMMENDED_WEBVIEW_MAJOR
        val net = getNetworkStatus()
        val codecs = probeCodecs()
        val hwAccel = (activity.window?.attributes?.flags ?: 0) and
            WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED != 0
        val hasYtCookie = runCatching {
            val raw = CookieManager.getInstance().getCookie("https://www.youtube.com")
            !raw.isNullOrBlank()
        }.getOrDefault(false)

        val recommendations = JSONArray()
        if (outdated) {
            recommendations.put("Perbarui Android System WebView (versi saat ini \$versionName) melalui Play Store.")
        }
        if (net == "OFFLINE") {
            recommendations.put("Perangkat offline — periksa koneksi internet sebelum memutar video.")
        }
        if (!cookiesEnabled) {
            recommendations.put("Cookies sedang mati — aktifkan agar login & pemutaran YouTube berjalan stabil.")
        }
        if (!codecs.optBoolean("h264") && !codecs.optBoolean("vp9")) {
            recommendations.put("Decoder H.264/VP9 tidak terdeteksi — pemutaran video mungkin terbatas.")
        }

        val status = when {
            outdated || !cookiesEnabled || net == "OFFLINE" -> "WARNING"
            else -> "OK"
        }

        return JSONObject()
            .put("source", "android_native")
            .put("checkedAtIso", java.time.Instant.now().toString())
            .put("androidVersion", "Android \${Build.VERSION.RELEASE} (API \${Build.VERSION.SDK_INT})")
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("webViewVersion", versionName)
            .put("webViewProvider", provider)
            .put("webViewOutdated", outdated)
            .put("browserEngineStatus", status)
            .put("javascriptEnabled", webView?.settings?.javaScriptEnabled ?: true)
            .put("cookiesEnabled", cookiesEnabled)
            .put("youtubeCompatCookiesEnabled", youtubeCompatCookiesEnabled)
            .put("hasYouTubeSessionCookie", hasYtCookie)
            .put("hardwareAcceleration", hwAccel && (webView?.isHardwareAccelerated ?: hwAccel))
            .put("networkStatus", net)
            .put("codecs", codecs)
            .put("lastPlaybackError", lastError ?: JSONObject.NULL)
            .put("lastPlaybackErrorCategory", lastErrorCategory ?: JSONObject.NULL)
            .put("recoveryAttempts", min(recoveryAttempts, MAX_RETRIES))
            .put("maxRecoveryAttempts", MAX_RETRIES)
            .put("recommendations", recommendations)
    }

    fun openWebViewUpdatesInStore(): Boolean {
        val pkg = runCatching { WebViewCompat.getCurrentWebViewPackage(activity)?.packageName }.getOrNull()
            ?: "com.google.android.webview"
        return runCatching {
            val market = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=\$pkg")).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (market.resolveActivity(activity.packageManager) != null) {
                activity.startActivity(market)
                true
            } else {
                val web = Intent(
                    Intent.ACTION_VIEW,
                    Uri.parse("https://play.google.com/store/apps/details?id=\$pkg")
                ).apply { addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) }
                activity.startActivity(web)
                true
            }
        }.getOrDefault(false)
    }

    companion object {
        const val MAX_RETRIES = 3
        const val BASE_BACKOFF_MS = 1500L
        const val MIN_RECOMMENDED_WEBVIEW_MAJOR = 105
        private val TRUSTED_HOSTS = listOf(
            "youtube.com",
            "www.youtube.com",
            "m.youtube.com",
            "music.youtube.com",
            "youtu.be",
            "youtube-nocookie.com",
            "www.youtube-nocookie.com",
            "accounts.google.com",
            "consent.youtube.com",
            "myaccount.google.com",
        )
    }
}
`,
  },
];

