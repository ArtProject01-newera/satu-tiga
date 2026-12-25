import type { SourceFileEntry } from '../types';

export const stage16RealBrowserFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/browser/NexoraBrowserEngine.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Engine Chromium-based Android System WebView terisolasi untuk Browser desktop internal NEXORA (multi-tab, DownloadManager, SAF file upload, fullscreen video, zoom, desktop/mobile mode, SSL ketat, tanpa JavaScript bridge pada halaman web eksternal).',
    content: `package com.nexora.desktop.browser

import android.annotation.SuppressLint
import android.app.Activity
import android.app.DownloadManager
import android.content.Context
import android.content.Intent
import android.database.Cursor
import android.net.Uri
import android.net.http.SslError
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.CookieManager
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
import com.nexora.system.logging.NexoraLogger
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import kotlin.math.roundToInt

/**
 * Isolated Chromium-based Android System WebView manager for NEXORA's internal desktop browser.
 *
 * Security invariants:
 * - ZERO addJavascriptInterface bridges are ever attached to guest web WebViews.
 * - SSL certificate errors ALWAYS call handler.cancel() (never handler.proceed()).
 * - Only http:// and https:// URLs are permitted; javascript:, data:, file:, content:, vbscript: are rejected.
 * - Local file access and cross-origin file access are strictly disabled.
 * - Third-party cookies are disabled; first-party cookie state respects user settings.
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
    private var customVideoView: View? = null
    private var customVideoCallback: WebChromeClient.CustomViewCallback? = null

    private data class TabSession(
        val id: String,
        val webView: WebView,
        var desktopMode: Boolean = true,
        var zoomPercent: Int = 100,
        var lastUrl: String = "",
    )

    private data class TrackedDownload(
        val downloadId: Long,
        val url: String,
        val fileName: String,
        val mimeType: String,
        val startedAt: Long,
    )

    private val defaultMobileUserAgent: String by lazy {
        runCatching { WebSettings.getDefaultUserAgent(activity) }
            .getOrDefault(FALLBACK_MOBILE_UA)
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
            applyUserAgent(session, desktopMode)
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
            lp.width = targetW
            lp.height = targetH
            lp.leftMargin = leftPx
            lp.topMargin = topPx
            browserContainer.layoutParams = lp

            showOnlyTab(session)
            browserContainer.visibility = View.VISIBLE

            val sanitized = sanitizeWebUrl(url)
            if (sanitized != null && session.lastUrl != sanitized) {
                session.lastUrl = sanitized
                session.webView.loadUrl(sanitized)
            }
        }
        return true
    }

    fun navigate(tabId: String, rawUrl: String): Boolean {
        val sanitized = sanitizeWebUrl(rawUrl) ?: return false
        mainHandler.post {
            val session = getOrCreateTab(tabId, desktopMode = true, zoomPercent = 100)
            session.lastUrl = sanitized
            session.webView.loadUrl(sanitized)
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
            tabs[tabId]?.webView?.reload()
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
        }
        return true
    }

    fun setDesktopMode(tabId: String, desktopMode: Boolean): Boolean {
        mainHandler.post {
            val session = tabs[tabId] ?: return@post
            val changed = session.desktopMode != desktopMode
            applyUserAgent(session, desktopMode)
            if (changed && session.lastUrl.isNotEmpty()) {
                session.webView.reload()
            }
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

    private fun applyUserAgent(session: TabSession, desktopMode: Boolean) {
        session.desktopMode = desktopMode
        session.webView.settings.userAgentString = if (desktopMode) {
            DESKTOP_USER_AGENT
        } else {
            defaultMobileUserAgent
        }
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
                javaScriptCanOpenWindowsAutomatically = false
                setSupportMultipleWindows(false)
                mediaPlaybackRequiresUserGesture = false
                loadWithOverviewMode = true
                useWideViewPort = true
                setSupportZoom(true)
                builtInZoomControls = true
                displayZoomControls = false
                mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
                cacheMode = WebSettings.LOAD_DEFAULT
                textZoom = zoomPercent.coerceIn(50, 200)
                userAgentString = if (desktopMode) DESKTOP_USER_AGENT else defaultMobileUserAgent
            }

            // Strictly NO addJavascriptInterface on untrusted guest web pages!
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
                    // Allow only http(s); block javascript:, data:, file:, content:, vbscript:, intent:
                    return !isAllowedWebUrl(url)
                }

                override fun onPageStarted(view: WebView, url: String?, favicon: android.graphics.Bitmap?) {
                    super.onPageStarted(view, url, favicon)
                    val safeUrl = url.orEmpty()
                    tabs[tabId]?.lastUrl = safeUrl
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
                    emitEvent(
                        JSONObject()
                            .put("type", "loadFinished")
                            .put("tabId", tabId)
                            .put("url", url.orEmpty())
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
                    // Strictly reject invalid SSL certificates — NEVER call handler.proceed()
                    handler.cancel()
                    emitEvent(
                        JSONObject()
                            .put("type", "loadError")
                            .put("tabId", tabId)
                            .put("errorCode", error.primaryError)
                            .put("description", "Sertifikat SSL situs tidak valid atau tidak tepercaya. Koneksi dibatalkan demi keamanan.")
                            .put("failingUrl", error.url.orEmpty())
                    )
                }
            }
        }

        val session = TabSession(
            id = tabId,
            webView = wv,
            desktopMode = desktopMode,
            zoomPercent = zoomPercent.coerceIn(50, 200),
        )
        tabs[tabId] = session
        browserContainer.addView(wv)
        return session
    }

    private fun emitEvent(payload: JSONObject) {
        onEventJson(payload.toString())
    }

    companion object {
        private const val MAX_OPEN_TABS = 8
        private const val DESKTOP_USER_AGENT =
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
        private const val FALLBACK_MOBILE_UA =
            "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36"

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
