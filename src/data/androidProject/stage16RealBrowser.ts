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
import android.webkit.CookieManager
import android.webkit.GeolocationPermissions
import android.webkit.PermissionRequest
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
import androidx.webkit.UserAgentMetadata
import androidx.webkit.WebSettingsCompat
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
    private var defaultDesktopMode: Boolean = true
    private var defaultForceDesktopUserAgent: Boolean = true
    private var defaultDesktopViewportWidth: Int = DEFAULT_DESKTOP_VIEWPORT_WIDTH
    private var defaultZoomPercent: Int = 100
    private var customVideoView: View? = null
    private var customVideoCallback: WebChromeClient.CustomViewCallback? = null

    private data class TabSession(
        val id: String,
        val webView: WebView,
        var desktopMode: Boolean = true,
        var forceDesktopUserAgent: Boolean = true,
        var desktopViewportWidth: Int = DEFAULT_DESKTOP_VIEWPORT_WIDTH,
        var zoomPercent: Int = 100,
        var lastAppliedInitialScale: Int = -1,
        var requestedUrl: String = "",
        var currentUrl: String = "",
        var hasLoadedInitialUrl: Boolean = false,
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
        // Use Chrome Windows 11 desktop User-Agent (never Android/Mobile UA in Desktop Mode).
        val chromeFullVersion = Regex("Chrome/([0-9.]+)").find(rawSystemUserAgent)?.groupValues?.getOrNull(1)
        val major = chromeFullVersion?.substringBefore(".")?.toIntOrNull() ?: 0
        if (major >= 131 && chromeFullVersion != null) {
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/\${chromeFullVersion} Safari/537.36"
        } else {
            DESKTOP_CHROME_WIN11_UA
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
            "Sec-CH-UA-Platform" to "\\"Windows\\"",
            "Sec-CH-UA-Platform-Version" to "\\"15.0.0\\"",
            "Sec-CH-UA-Model" to "\\"\\"",
        )
    }

    fun isFullscreenVideoActive(): Boolean = customVideoView != null

    fun exitFullscreenVideo(): Boolean {
        val view = customVideoView ?: return false
        fullscreenContainer.removeView(view)
        fullscreenContainer.visibility = View.GONE
        customVideoView = null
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
            applyCookiePolicy(session.webView, cookiesAllowed)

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
            showOnlyTab(session)
            browserContainer.visibility = View.VISIBLE

            // Only trigger loadUrl from syncViewport when this tab has never loaded its initial URL.
            // Subsequent navigations happen explicitly via navigate() to avoid redirect reload loops.
            val sanitized = sanitizeWebUrl(url)
            val effectiveUrl = sanitized?.let { rewriteUrlForDesktopMode(it, desktopMode) }
            if (effectiveUrl != null && !session.hasLoadedInitialUrl) {
                session.hasLoadedInitialUrl = true
                session.requestedUrl = effectiveUrl
                session.currentUrl = effectiveUrl
                loadWithDesktopAwareHeaders(session, effectiveUrl)
            } else if ((uaChanged || modeChanged) && session.currentUrl.isNotEmpty()) {
                val rewritten = rewriteUrlForDesktopMode(session.currentUrl, desktopMode)
                session.requestedUrl = rewritten
                session.currentUrl = rewritten
                loadWithDesktopAwareHeaders(session, rewritten)
            } else if (desktopMode && session.hasLoadedInitialUrl) {
                injectDesktopViewportScript(session)
            }
        }
        return true
    }

    fun navigate(tabId: String, rawUrl: String): Boolean {
        val sanitized = sanitizeWebUrl(rawUrl) ?: return false
        mainHandler.post {
            val session = getOrCreateTab(tabId, desktopMode = defaultDesktopMode, zoomPercent = defaultZoomPercent)
            val effectiveUrl = rewriteUrlForDesktopMode(sanitized, session.desktopMode)
            applyUserAgent(session)
            applyDesktopViewportSettings(session)
            session.hasLoadedInitialUrl = true
            session.requestedUrl = effectiveUrl
            session.currentUrl = effectiveUrl
            loadWithDesktopAwareHeaders(session, effectiveUrl)
        }
        return true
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
            tabs.values.forEach { applyCookiePolicy(it.webView, enabled) }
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
            tabs.values.forEach { it.webView.onPause() }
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
                        .setPlatform("Windows")
                        .setPlatformVersion("15.0.0")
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
        } else if (session.lastAppliedInitialScale != 0) {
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

    private fun injectDesktopViewportScript(session: TabSession) {
        if (!session.desktopMode) return
        val desktopW = session.desktopViewportWidth.coerceIn(MIN_DESKTOP_VIEWPORT_WIDTH, MAX_DESKTOP_VIEWPORT_WIDTH)
        val viewW = session.webView.width.takeIf { it > 0 } ?: activity.resources.displayMetrics.widthPixels
        val fitScale = ((viewW.toFloat() / desktopW.toFloat()) * (session.zoomPercent / 100f))
            .coerceIn(0.25f, 2.5f)
        val scaleStr = String.format(Locale.US, "%.3f", fitScale)
        val useDesktopUa = shouldUseDesktopUa(session)
        val majorVer = desktopChromeMajorVersion
        val fullVer = desktopChromeFullVersion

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
                  window.__nexoraDesktopVpObserver = new MutationObserver(function() {
                    enforceMeta();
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
                    Object.defineProperty(navigator, 'platform', { get: function() { return 'Win32'; }, configurable: true });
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
                            platform: 'Windows',
                            getHighEntropyValues: function() {
                              return Promise.resolve({
                                architecture: 'x86',
                                bitness: '64',
                                brands: brands,
                                fullVersionList: brands.map(function(b){ return { brand: b.brand, version: '$fullVer' }; }),
                                mobile: false,
                                model: '',
                                platform: 'Windows',
                                platformVersion: '15.0.0',
                                uaFullVersion: '$fullVer',
                                wow64: false
                              });
                            },
                            toJSON: function() {
                              return { brands: brands, mobile: false, platform: 'Windows' };
                            }
                          };
                        },
                        configurable: true
                      });
                    }
                  } catch (_) {}
                }
                window.dispatchEvent(new Event('resize'));
              } catch (_) {}
            })();
        """.trimIndent()
        runCatching { session.webView.evaluateJavascript(js, null) }
    }

    private fun applyZoom(session: TabSession, zoomPercent: Int) {
        val clamped = zoomPercent.coerceIn(50, 200)
        session.zoomPercent = clamped
        session.webView.settings.textZoom = clamped
    }

    private fun applyCookiePolicy(webView: WebView, enabled: Boolean) {
        val cm = CookieManager.getInstance()
        cm.setAcceptCookie(enabled)
        cm.setAcceptThirdPartyCookies(webView, false)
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
                databaseEnabled = false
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
            applyCookiePolicy(this, cookiesEnabled)

            setDownloadListener { downloadUrl, _, contentDisposition, mimeType, _ ->
                if (isAllowedWebUrl(downloadUrl)) {
                    val fileName = URLUtil.guessFileName(downloadUrl, contentDisposition, mimeType)
                    startDownload(downloadUrl, fileName, mimeType.orEmpty())
                }
            }

            webChromeClient = object : WebChromeClient() {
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
                    customVideoView = view
                    customVideoCallback = callback
                    fullscreenContainer.removeAllViews()
                    fullscreenContainer.addView(
                        view,
                        FrameLayout.LayoutParams(
                            ViewGroup.LayoutParams.MATCH_PARENT,
                            ViewGroup.LayoutParams.MATCH_PARENT
                        )
                    )
                    fullscreenContainer.visibility = View.VISIBLE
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
                    tabs[tabId]?.currentUrl = safeUrl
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
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCode", error.errorCode)
                            .put("description", error.description?.toString().orEmpty())
                            .put("failingUrl", request.url?.toString().orEmpty())
                    )
                }

                override fun onReceivedHttpError(
                    view: WebView,
                    request: WebResourceRequest,
                    errorResponse: WebResourceResponse
                ) {
                    super.onReceivedHttpError(view, request, errorResponse)
                    if (!request.isForMainFrame) return
                    if (errorResponse.statusCode >= 500) {
                        emitEvent(
                            JSONObject()
                                .put("type", "loadError")
                                .put("tabId", tabId)
                                .put("errorCode", errorResponse.statusCode)
                                .put("description", "Server mengembalikan HTTP \${errorResponse.statusCode}")
                                .put("failingUrl", request.url?.toString().orEmpty())
                        )
                    }
                }

                override fun onReceivedSslError(
                    view: WebView,
                    handler: SslErrorHandler,
                    error: SslError
                ) {
                    handler.cancel()
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCode", error.primaryError)
                            .put("isSslError", true)
                            .put("description", mapSslErrorMessage(error.primaryError))
                            .put("failingUrl", error.url.orEmpty())
                    )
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
        const val DESKTOP_CHROME_WIN11_UA =
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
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
];
