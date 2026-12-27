import type { SourceFileEntry } from '../types';

export const stage20OtaAutoUpdateFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/res/xml/nexora_file_paths.xml',
    module: ':app',
    language: 'xml',
    description: 'FileProvider paths khusus direktori internal OTA updates (tanpa membuka penyimpanan eksternal).',
    content: `<?xml version="1.0" encoding="utf-8"?>
<paths xmlns:android="http://schemas.android.com/apk/res/android">
    <files-path
        name="ota_updates"
        path="ota_updates/" />
</paths>
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ota/NexoraOtaUpdateManager.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Mesin Debug OTA Updater Android 10+ berbasis GitHub Actions Artifacts melalui backend proxy aman (tanpa GitHub Releases, tanpa PAT di APK, verifikasi SHA-256 + applicationId + signing cert + versionCode, dan instalasi PackageInstaller resmi).',
    content: `package com.nexora.desktop.ota

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.StatFs
import androidx.core.content.FileProvider
import com.nexora.desktop.BuildConfig
import com.nexora.system.apk.ApkInstallStateBus
import com.nexora.system.apk.ApkPackageInstallerManager
import com.nexora.system.apk.InstallSessionState
import com.nexora.system.logging.NexoraLogger
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.launch
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

/**
 * NEXORA Debug OTA Updater Manager (GitHub Actions Artifacts — No GitHub Releases).
 *
 * Security & reliability invariants:
 * - Zero GitHub Personal Access Tokens stored inside APK source, resources, or BuildConfig.
 * - Uses a configured HTTPS backend proxy (/api/ota/latest-debug & /api/ota/download/:id)
 *   or read-only GitHub Actions API listing (metadata only; downloads require backend auth).
 * - Uses GitHub Actions Artifacts only (no GitHub Releases API, no Git tags required).
 * - Canonical path confinement strictly inside filesDir/ota_updates (zip-slip protected).
 * - Mandatory pre-install verification: size, ZIP/APK magic, SHA-256, applicationId,
 *   signing certificate SHA-256 parity with installed app, and anti-downgrade versionCode.
 * - Official Android PackageInstaller Session API (preserves user data, no silent install).
 */
class NexoraOtaUpdateManager(
    private val context: Context,
    private val onEventJson: (String) -> Unit,
) {
    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    private val installerManager = ApkPackageInstallerManager(context)
    private val executor = Executors.newSingleThreadExecutor()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private var busJob: Job? = null

    private val isPaused = AtomicBoolean(false)
    private val isCancelled = AtomicBoolean(false)
    private val isDownloading = AtomicBoolean(false)

    @Volatile
    private var currentUpdateJson: JSONObject? = null

    @Volatile
    private var stagedApkFile: File? = null

    @Volatile
    private var activeInstallSessionId: Int = -1

    init {
        observeInstallBus()
    }

    private fun resolveProxyBaseUrl(): String {
        val fromPrefs = prefs.getString(KEY_PROXY_URL, "").orEmpty().trim()
        val fromBuild = runCatching { BuildConfig.NEXORA_OTA_PROXY_URL }.getOrDefault("").trim()
        val raw = if (fromPrefs.isNotBlank()) fromPrefs else fromBuild
        return raw.trimEnd('/')
    }

    private fun observeInstallBus() {
        busJob?.cancel()
        busJob = scope.launch {
            ApkInstallStateBus.state.collectLatest { state ->
                when (state) {
                    is InstallSessionState.AwaitingUserConsent -> {
                        if (activeInstallSessionId == -1 || state.sessionId == activeInstallSessionId) {
                            emitEvent(
                                JSONObject()
                                    .put("type", "install")
                                    .put("phase", "awaiting_confirmation")
                                    .put("sessionId", state.sessionId)
                                    .put("message", state.message)
                            )
                        }
                    }
                    is InstallSessionState.Installing -> {
                        if (activeInstallSessionId == -1 || state.sessionId == activeInstallSessionId) {
                            emitEvent(
                                JSONObject()
                                    .put("type", "install")
                                    .put("phase", "installing")
                                    .put("sessionId", state.sessionId)
                                    .put("message", "Memasang Debug APK via Android PackageInstaller...")
                            )
                        }
                    }
                    is InstallSessionState.Succeeded -> {
                        if (activeInstallSessionId == -1 || state.sessionId == activeInstallSessionId) {
                            activeInstallSessionId = -1
                            emitEvent(
                                JSONObject()
                                    .put("type", "install")
                                    .put("phase", "installed")
                                    .put("sessionId", state.sessionId)
                                    .put("packageName", state.packageName ?: context.packageName)
                                    .put("message", "Debug Update berhasil dipasang. Data pengguna tetap aman.")
                            )
                        }
                    }
                    is InstallSessionState.Failed -> {
                        if (activeInstallSessionId == -1 || state.sessionId == activeInstallSessionId) {
                            activeInstallSessionId = -1
                            val isCancelledByUser = state.statusCode == PackageInstaller.STATUS_FAILURE_ABORTED
                            emitEvent(
                                JSONObject()
                                    .put("type", "install")
                                    .put("phase", if (isCancelledByUser) "install_cancelled" else "install_failed")
                                    .put("sessionId", state.sessionId)
                                    .put("statusCode", state.statusCode)
                                    .put("errorCode", if (isCancelledByUser) "INSTALL_CANCELLED" else "INSTALL_FAILED")
                                    .put("message", state.message)
                                    .put("recoveryHint", state.recoveryHint)
                            )
                        }
                    }
                    is InstallSessionState.Blocked -> {
                        emitEvent(
                            JSONObject()
                                .put("type", "install")
                                .put("phase", "install_failed")
                                .put("errorCode", "INSTALL_BLOCKED")
                                .put("message", state.reason)
                        )
                    }
                    else -> Unit
                }
            }
        }
    }

    private fun otaDir(): File = File(context.filesDir, OTA_DIR_NAME).apply {
        if (!exists()) mkdirs()
    }

    private fun safeFileInOtaDir(fileName: String): File? {
        val clean = fileName.substringAfterLast('/').substringAfterLast('\\\\')
            .replace(Regex("[^A-Za-z0-9._-]"), "_")
            .take(120)
            .ifBlank { return null }
        val dir = otaDir()
        val candidate = File(dir, clean)
        val dirCanon = runCatching { dir.canonicalPath }.getOrNull() ?: return null
        val fileCanon = runCatching { candidate.canonicalPath }.getOrNull() ?: return null
        return if (fileCanon.startsWith(dirCanon + File.separator)) candidate else null
    }

    fun cleanupStalePartFiles(): Int {
        var removed = 0
        runCatching {
            val cutoff = System.currentTimeMillis() - STALE_MAX_AGE_MS
            otaDir().listFiles()?.forEach { file ->
                if (file.isFile && (file.name.endsWith(".part") || file.lastModified() < cutoff)) {
                    if (file.delete()) removed++
                }
            }
        }
        return removed
    }

    fun getAppInfoJson(): String {
        val pkgInfo = getInstalledPackageInfo()
        val versionCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo?.longVersionCode ?: 1L
        } else {
            @Suppress("DEPRECATION")
            (pkgInfo?.versionCode?.toLong() ?: 1L)
        }
        val versionName = pkgInfo?.versionName ?: "0.0.0"
        val certSha256 = getInstalledSigningCertSha256() ?: ""
        val primaryAbi = Build.SUPPORTED_ABIS?.firstOrNull() ?: "arm64-v8a"
        val availableBytes = queryAvailableStorageBytes()
        return JSONObject()
            .put("packageName", context.packageName)
            .put("versionName", versionName)
            .put("versionCode", versionCode)
            .put("primaryAbi", primaryAbi)
            .put("supportedAbis", JSONArray(Build.SUPPORTED_ABIS?.toList().orEmpty()))
            .put("signingCertSha256", certSha256)
            .put("availableStorageBytes", availableBytes)
            .put("canRequestPackageInstalls", installerManager.canRequestPackageInstalls())
            .put("repository", GITHUB_REPO)
            .put("proxyUrl", resolveProxyBaseUrl())
            .toString()
    }

    fun getPrefsJson(): String = JSONObject()
        .put("autoCheckUpdates", prefs.getBoolean(KEY_AUTO_CHECK, true))
        .put("channel", normalizeChannel(prefs.getString(KEY_CHANNEL, "stable")))
        .put("lastCheckedAt", prefs.getString(KEY_LAST_CHECKED, "") ?: "")
        .put("dismissedVersionCode", prefs.getLong(KEY_DISMISSED_VERSION, -1L))
        .put("dismissedBuildNumber", prefs.getLong(KEY_DISMISSED_BUILD, -1L))
        .put("proxyUrl", prefs.getString(KEY_PROXY_URL, "") ?: "")
        .toString()

    fun savePrefsJson(rawJson: String): Boolean = runCatching {
        val obj = JSONObject(rawJson)
        val editor = prefs.edit()
        if (obj.has("autoCheckUpdates")) {
            editor.putBoolean(KEY_AUTO_CHECK, obj.optBoolean("autoCheckUpdates", true))
        }
        if (obj.has("channel")) {
            editor.putString(KEY_CHANNEL, normalizeChannel(obj.optString("channel", "stable")))
        }
        if (obj.has("lastCheckedAt")) {
            editor.putString(KEY_LAST_CHECKED, obj.optString("lastCheckedAt", ""))
        }
        if (obj.has("dismissedVersionCode")) {
            editor.putLong(KEY_DISMISSED_VERSION, obj.optLong("dismissedVersionCode", -1L))
        }
        if (obj.has("dismissedBuildNumber")) {
            editor.putLong(KEY_DISMISSED_BUILD, obj.optLong("dismissedBuildNumber", -1L))
        }
        if (obj.has("proxyUrl")) {
            val rawUrl = obj.optString("proxyUrl", "").trim()
            if (rawUrl.isBlank() || isAllowedHttpsProxyUrl(rawUrl)) {
                editor.putString(KEY_PROXY_URL, rawUrl)
            }
        }
        editor.apply()
        true
    }.getOrDefault(false)

    fun canRequestPackageInstalls(): Boolean = installerManager.canRequestPackageInstalls()

    fun openInstallUnknownAppsSettings(): Boolean = runCatching {
        val intent = installerManager.buildUnknownSourcesSettingsIntent() ?: return false
        context.startActivity(intent)
        true
    }.getOrElse { err ->
        NexoraLogger.warn("OTA", "Gagal membuka pengaturan sumber tidak dikenal: \${err.message}")
        false
    }

    fun checkForUpdatesAsync(requestedChannel: String? = null): Boolean {
        if (executor.isShutdown) return false
        val channel = normalizeChannel(requestedChannel ?: prefs.getString(KEY_CHANNEL, "stable"))
        executor.execute {
            checkForUpdatesInternal(channel)
        }
        return true
    }

    private fun checkForUpdatesInternal(channel: String) {
        val nowIso = java.time.Instant.now().toString()
        prefs.edit().putString(KEY_LAST_CHECKED, nowIso).apply()

        emitEvent(
            JSONObject()
                .put("type", "check")
                .put("phase", "checking")
                .put("channel", channel)
                .put("lastCheckedAt", nowIso)
                .put("message", "Memeriksa Debug Build terbaru dari GitHub Actions Artifacts...")
        )

        if (!isNetworkConnected()) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "OFFLINE")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Tidak ada koneksi internet. Periksa Wi-Fi atau data seluler Anda lalu coba lagi.")
            )
            return
        }

        val primaryAbi = Build.SUPPORTED_ABIS?.firstOrNull() ?: "arm64-v8a"
        val abiKey = if (primaryAbi.lowercase(Locale.US).contains("v7")) "armeabi-v7a" else "arm64-v8a"
        val proxyBase = resolveProxyBaseUrl()

        if (proxyBase.isBlank()) {
            // Read-only fallback: verify whether an artifact run exists without storing any PAT in APK
            checkDirectActionsListingOnly(channel, abiKey, nowIso)
            return
        }

        val endpoint = "$proxyBase/api/ota/latest-debug?abi=$abiKey"
        val resp = httpGetResponse(endpoint, accept = "application/json", allowedProxyBase = proxyBase)
        if (resp == null) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NETWORK_ERROR")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Gagal menghubungi backend proxy Debug OTA.")
            )
            return
        }

        val (statusCode, body, _) = resp
        if (statusCode == 404) {
            val errObj = runCatching { JSONObject(body) }.getOrNull()
            val errCode = if (errObj?.optString("errorCode") == "ARTIFACT_EXPIRED") "ARTIFACT_EXPIRED" else "NOT_FOUND"
            val msg = errObj?.optString("message").takeIf { !it.isNullOrBlank() } ?: "Debug Build belum tersedia"
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", errCode)
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", msg)
            )
            return
        }
        if (statusCode == 401) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "AUTH_REQUIRED")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Autentikasi GitHub Actions diperlukan di backend proxy (jangan simpan PAT di APK).")
            )
            return
        }
        if (statusCode == 403 || statusCode == 429) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "RATE_LIMITED")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Batas permintaan GitHub Actions API tercapai (HTTP $statusCode).")
            )
            return
        }
        if (statusCode !in 200..299 || body.isBlank()) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NETWORK_ERROR")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Backend proxy Debug OTA mengembalikan HTTP $statusCode.")
            )
            return
        }

        val payload = runCatching { JSONObject(body) }.getOrNull()
        if (payload == null || !payload.optBoolean("available", false)) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NOT_FOUND")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", payload?.optString("message").takeIf { !it.isNullOrBlank() } ?: "Debug Build belum tersedia")
            )
            return
        }

        if (payload.optBoolean("downloadAuthRequired", false) && payload.optLong("versionCode", 0L) <= 0L) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "AUTH_REQUIRED")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", payload.optString("message", "Server proxy memerlukan GITHUB_TOKEN untuk membaca version.json dan mengunduh APK."))
            )
            return
        }

        val versionName = payload.optString("versionName", "").trim()
        val versionCode = payload.optLong("versionCode", 0L)
        val buildNumber = payload.optLong("buildNumber", 0L)
        if (versionName.isBlank() || versionCode <= 0L || buildNumber <= 0L || COMMIT_SHA_REGEX.matches(versionName)) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "INVALID_METADATA")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Metadata version.json dari artifact tidak valid.")
            )
            return
        }

        val rawDl = payload.optString("downloadUrl", "").trim()
        val resolvedDl = if (rawDl.startsWith("/api/ota/download/")) "$proxyBase$rawDl" else rawDl
        if (!isAllowedDownloadUrl(resolvedDl, proxyBase)) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "BLOCKED_URL")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "URL unduhan artifact tidak valid atau bukan HTTPS yang diizinkan.")
            )
            return
        }
        payload.put("downloadUrl", resolvedDl)
        payload.put("selectedAbi", abiKey)
        payload.put("source", "github_actions_artifacts")

        val pkgInfo = getInstalledPackageInfo()
        val installedCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo?.longVersionCode ?: 1L
        } else {
            @Suppress("DEPRECATION")
            (pkgInfo?.versionCode?.toLong() ?: 1L)
        }
        val installedName = pkgInfo?.versionName ?: "0.0.0"
        val relation = when {
            versionCode > installedCode -> "upgrade"
            versionCode < installedCode -> "downgrade"
            else -> {
                val sem = compareSemver(versionName, installedName)
                when {
                    sem > 0 -> "upgrade"
                    sem < 0 -> "downgrade"
                    else -> "same"
                }
            }
        }

        currentUpdateJson = payload
        when (relation) {
            "upgrade" -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "update_available")
                    .put("channel", channel)
                    .put("versionRelation", "upgrade")
                    .put("lastCheckedAt", nowIso)
                    .put("update", payload)
                    .put("message", "Debug Build $versionName (Build #$buildNumber, code $versionCode) tersedia.")
            )
            "downgrade" -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "up_to_date")
                    .put("channel", channel)
                    .put("versionRelation", "downgrade")
                    .put("lastCheckedAt", nowIso)
                    .put("update", payload)
                    .put("message", "Peringatan: Debug Build di artifact ($versionName, code $versionCode) lebih lama dari aplikasi terpasang.")
            )
            else -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "up_to_date")
                    .put("channel", channel)
                    .put("versionRelation", "same")
                    .put("lastCheckedAt", nowIso)
                    .put("update", payload)
                    .put("message", "Sudah menggunakan Debug Build terbaru ($versionName, code $versionCode, Build #$buildNumber).")
            )
        }
    }

    private fun checkDirectActionsListingOnly(channel: String, abiKey: String, nowIso: String) {
        val runsUrl = "https://api.github.com/repos/$GITHUB_REPO/actions/workflows/$DEBUG_WORKFLOW_FILE/runs?status=completed&per_page=10"
        val resp = httpGetResponse(runsUrl, accept = "application/vnd.github+json", allowedProxyBase = null)
        if (resp == null || resp.first == 404) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NOT_FOUND")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Debug Build belum tersedia")
            )
            return
        }
        if (resp.first == 403 || resp.first == 429) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "RATE_LIMITED")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Batas permintaan GitHub Actions API tercapai (HTTP \${resp.first}).")
            )
            return
        }
        emitEvent(
            JSONObject()
                .put("type", "check")
                .put("phase", "error")
                .put("errorCode", "AUTH_REQUIRED")
                .put("channel", channel)
                .put("lastCheckedAt", nowIso)
                .put(
                    "message",
                    "Konfigurasikan URL backend proxy (NEXORA_OTA_PROXY_URL) untuk membaca version.json dan mengunduh artifact $abiKey dengan aman tanpa menaruh token GitHub di APK."
                )
        )
    }

    fun startDownloadAsync(updateRawJson: String): Boolean {
        if (executor.isShutdown) return false
        val parsed = runCatching { JSONObject(updateRawJson) }.getOrNull() ?: currentUpdateJson ?: return false
        currentUpdateJson = parsed
        isPaused.set(false)
        isCancelled.set(false)
        if (isDownloading.getAndSet(true)) return true
        executor.execute {
            try {
                downloadUpdateInternal(parsed, resetPart = false)
            } finally {
                isDownloading.set(false)
            }
        }
        return true
    }

    fun pauseDownload(): Boolean {
        if (!isDownloading.get()) return false
        isPaused.set(true)
        emitEvent(
            JSONObject()
                .put("type", "download")
                .put("phase", "paused")
                .put("message", "Unduhan dijeda.")
        )
        return true
    }

    fun resumeDownload(): Boolean {
        val update = currentUpdateJson ?: return false
        if (executor.isShutdown) return false
        isPaused.set(false)
        isCancelled.set(false)
        if (isDownloading.getAndSet(true)) return true
        executor.execute {
            try {
                downloadUpdateInternal(update, resetPart = false)
            } finally {
                isDownloading.set(false)
            }
        }
        return true
    }

    fun cancelDownload(): Boolean {
        isCancelled.set(true)
        isPaused.set(false)
        runCatching {
            val fileName = currentUpdateJson?.optString("fileName").orEmpty()
                .ifBlank { "NEXORA-debug.apk" }
            safeFileInOtaDir("$fileName.part")?.delete()
        }
        emitEvent(
            JSONObject()
                .put("type", "download")
                .put("phase", "cancelled")
                .put("message", "Unduhan Debug Update dibatalkan.")
        )
        return true
    }

    private fun downloadUpdateInternal(update: JSONObject, resetPart: Boolean) {
        val proxyBase = resolveProxyBaseUrl()
        val rawUrl = update.optString("downloadUrl", "").trim()
        val downloadUrl = if (rawUrl.startsWith("/api/ota/download/") && proxyBase.isNotBlank()) {
            "$proxyBase$rawUrl"
        } else {
            rawUrl
        }
        if (!isAllowedDownloadUrl(downloadUrl, proxyBase.ifBlank { null })) {
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", "BLOCKED_URL")
                    .put("message", "URL unduhan ditolak: wajib melalui HTTPS backend proxy atau host GitHub Actions resmi.")
            )
            return
        }

        val rawFileName = update.optString("fileName", "NEXORA-debug.apk")
        val finalFile = safeFileInOtaDir(rawFileName)
        val partFile = safeFileInOtaDir("$rawFileName.part")
        if (finalFile == null || partFile == null) {
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", "INVALID_PATH")
                    .put("message", "Nama file APK tidak valid.")
            )
            return
        }

        val expectedSize = update.optLong("sizeBytes", 0L).coerceAtLeast(0L)
        val expectedSha = update.optString("sha256", "").trim().lowercase(Locale.US)
        val expectedSigner = update.optString("signatureSha256", "")

        val freeBytes = queryAvailableStorageBytes()
        val requiredBytes = expectedSize + STORAGE_SAFETY_RESERVE_BYTES
        if (expectedSize > 0L && freeBytes < requiredBytes) {
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", "INSUFFICIENT_STORAGE")
                    .put("availableBytes", freeBytes)
                    .put("requiredBytes", requiredBytes)
                    .put("message", "Ruang penyimpanan tidak cukup untuk mengunduh Debug APK.")
            )
            return
        }

        if (resetPart && partFile.exists()) partFile.delete()
        val existingBytes = if (partFile.exists()) partFile.length() else 0L
        var conn: HttpURLConnection? = null
        try {
            conn = openValidatedHttpsConnection(downloadUrl, proxyBase.ifBlank { null }) {
                if (existingBytes > 0L) {
                    setRequestProperty("Range", "bytes=$existingBytes-")
                }
            }
            if (conn == null) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", if (isNetworkConnected()) "BLOCKED_URL" else "OFFLINE")
                        .put("message", "Tidak dapat terhubung ke server unduhan HTTPS yang valid.")
                )
                return
            }

            val code = conn.responseCode
            val isResuming = code == HttpURLConnection.HTTP_PARTIAL && existingBytes > 0L
            if (code == 401) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "AUTH_REQUIRED")
                        .put("message", "Server proxy memerlukan autentikasi GitHub Actions untuk mengunduh artifact.")
                )
                return
            }
            if (code == 410) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "ARTIFACT_EXPIRED")
                        .put("message", "Artifact Debug Build sudah kedaluwarsa. Jalankan ulang workflow NEXORA Debug OTA Build.")
                )
                return
            }
            if (code !in 200..299 && !isResuming) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "DOWNLOAD_FAILED")
                        .put("message", "Unduhan Debug APK gagal (HTTP $code).")
                )
                return
            }

            val contentType = conn.contentType.orEmpty().lowercase(Locale.US)
            if (contentType.contains("text/html")) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "INVALID_APK")
                        .put("message", "Server mengembalikan HTML, bukan file APK debug.")
                )
                return
            }

            val contentLength = conn.contentLengthLong.coerceAtLeast(0L)
            val totalBytes = when {
                isResuming && contentLength > 0L -> existingBytes + contentLength
                expectedSize > 0L -> expectedSize
                else -> contentLength
            }
            var downloaded = if (isResuming) existingBytes else 0L

            RandomAccessFile(partFile, "rw").use { raf ->
                if (isResuming) raf.seek(existingBytes) else raf.setLength(0L)
                val buffer = ByteArray(32 * 1024)
                var lastEmitTime = System.currentTimeMillis()
                var bytesSinceEmit = 0L

                conn.inputStream.use { input ->
                    while (true) {
                        if (isCancelled.get()) {
                            raf.fd.sync()
                            partFile.delete()
                            return
                        }
                        if (isPaused.get()) {
                            raf.fd.sync()
                            emitEvent(
                                JSONObject()
                                    .put("type", "download")
                                    .put("phase", "paused")
                                    .put("downloadedBytes", downloaded)
                                    .put("totalBytes", totalBytes)
                                    .put("percent", if (totalBytes > 0L) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else 0)
                                    .put("message", "Unduhan dijeda pada \${formatMb(downloaded)}.")
                            )
                            return
                        }
                        val read = input.read(buffer)
                        if (read <= 0) break
                        raf.write(buffer, 0, read)
                        downloaded += read
                        bytesSinceEmit += read

                        val now = System.currentTimeMillis()
                        val elapsed = now - lastEmitTime
                        if (elapsed >= 250L) {
                            val speed = if (elapsed > 0L) (bytesSinceEmit * 1000L) / elapsed else 0L
                            val pct = if (totalBytes > 0L) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else 0
                            emitEvent(
                                JSONObject()
                                    .put("type", "download")
                                    .put("phase", "downloading")
                                    .put("downloadedBytes", downloaded)
                                    .put("totalBytes", totalBytes)
                                    .put("percent", pct)
                                    .put("speedBytesPerSec", speed)
                                    .put("message", "Mengunduh Debug APK ($pct%)...")
                            )
                            lastEmitTime = now
                            bytesSinceEmit = 0L
                        }
                    }
                }
                raf.fd.sync()
            }

            if (downloaded <= 0L) {
                partFile.delete()
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "DOWNLOAD_FAILED")
                        .put("message", "File unduhan kosong atau terputus.")
                )
                return
            }

            if (finalFile.exists()) finalFile.delete()
            if (contentType.contains("application/zip")) {
                val extracted = extractApkFromZipArtifact(partFile, finalFile)
                partFile.delete()
                if (!extracted) {
                    emitVerifyFailure("INVALID_APK", "Arsip artifact tidak berisi APK debug yang valid.")
                    return
                }
            } else if (!partFile.renameTo(finalFile)) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "IO_ERROR")
                        .put("message", "Gagal menyimpan file APK debug di penyimpanan internal.")
                )
                return
            }

            stagedApkFile = finalFile
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "downloaded")
                    .put("downloadedBytes", finalFile.length())
                    .put("totalBytes", finalFile.length())
                    .put("percent", 100)
                    .put("speedBytesPerSec", 0L)
                    .put("fileName", finalFile.name)
                    .put("message", "Unduhan selesai. Memverifikasi checksum & tanda tangan APK...")
            )

            verifyAndInstallInternal(finalFile, expectedSha, expectedSize, expectedSigner)
        } catch (err: Exception) {
            NexoraLogger.error("OTA", "Kesalahan unduhan Debug OTA", err)
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", if (!isNetworkConnected()) "OFFLINE" else "DOWNLOAD_FAILED")
                    .put("message", err.message ?: "Unduhan Debug APK gagal karena gangguan jaringan.")
            )
        } finally {
            conn?.disconnect()
        }
    }

    private fun extractApkFromZipArtifact(zipFile: File, targetApk: File): Boolean = runCatching {
        val dirCanon = otaDir().canonicalPath
        val outCanon = targetApk.canonicalPath
        if (!outCanon.startsWith(dirCanon + File.separator)) return false
        ZipInputStream(FileInputStream(zipFile)).use { zis ->
            var entry = zis.nextEntry
            while (entry != null) {
                val baseName = entry.name.substringAfterLast('/')
                if (!entry.isDirectory && baseName.endsWith(".apk", ignoreCase = true) && !entry.name.contains("..")) {
                    FileOutputStream(targetApk).use { out ->
                        zis.copyTo(out)
                        out.fd.sync()
                    }
                    return@runCatching targetApk.exists() && targetApk.length() > 0L
                }
                entry = zis.nextEntry
            }
        }
        false
    }.getOrDefault(false)

    fun verifyAndInstallAsync(expectedSha256: String, expectedSizeBytes: Long): Boolean {
        val file = stagedApkFile ?: return false
        if (executor.isShutdown) return false
        val expectedSigner = currentUpdateJson?.optString("signatureSha256", "") ?: ""
        executor.execute {
            verifyAndInstallInternal(file, expectedSha256, expectedSizeBytes, expectedSigner)
        }
        return true
    }

    private fun verifyAndInstallInternal(
        apkFile: File,
        expectedSha256: String,
        expectedSizeBytes: Long,
        expectedSignerSha256: String,
    ) {
        emitEvent(
            JSONObject()
                .put("type", "verify")
                .put("phase", "verifying")
                .put("message", "Memverifikasi ukuran, SHA-256, applicationId, signing certificate, dan versionCode...")
        )

        if (!apkFile.exists() || apkFile.length() <= 0L) {
            emitVerifyFailure("INVALID_APK", "File APK tidak ditemukan atau kosong (0 byte).")
            return
        }
        if (expectedSizeBytes > 0L && apkFile.length() != expectedSizeBytes) {
            apkFile.delete()
            emitVerifyFailure("SIZE_MISMATCH", "Ukuran file APK tidak sesuai dengan metadata version.json.")
            return
        }

        val magic = ByteArray(4)
        val readMagic = runCatching { FileInputStream(apkFile).use { it.read(magic) } }.getOrDefault(0)
        val isZip = readMagic == 4 &&
            magic[0] == 0x50.toByte() && magic[1] == 0x4B.toByte() &&
            magic[2] == 0x03.toByte() && magic[3] == 0x04.toByte()
        if (!isZip) {
            apkFile.delete()
            emitVerifyFailure("INVALID_APK", "File yang diunduh bukan arsip APK yang valid.")
            return
        }

        val normalizedExpectedSha = expectedSha256.trim().lowercase(Locale.US)
        if (normalizedExpectedSha.length != 64) {
            apkFile.delete()
            emitVerifyFailure("SHA256_MISSING", "Checksum SHA-256 tidak tersedia di version.json. Instalasi dibatalkan.")
            return
        }
        val actualSha = computeFileSha256(apkFile)
        if (actualSha == null || !actualSha.equals(normalizedExpectedSha, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure("SHA256_MISMATCH", "Verifikasi SHA-256 gagal! File dihapus demi keamanan.")
            return
        }

        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION")
            PackageManager.GET_SIGNATURES
        }
        val archiveInfo = runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                context.packageManager.getPackageArchiveInfo(
                    apkFile.absolutePath,
                    PackageManager.PackageInfoFlags.of(flags.toLong())
                )
            } else {
                @Suppress("DEPRECATION")
                context.packageManager.getPackageArchiveInfo(apkFile.absolutePath, flags)
            }
        }.getOrNull()

        if (archiveInfo == null) {
            apkFile.delete()
            emitVerifyFailure("INVALID_APK", "Arsip APK tidak dapat dibaca oleh Android PackageManager.")
            return
        }
        if (archiveInfo.packageName != context.packageName) {
            apkFile.delete()
            emitVerifyFailure(
                "PACKAGE_MISMATCH",
                "applicationId APK (\${archiveInfo.packageName}) tidak cocok dengan aplikasi terpasang (\${context.packageName})."
            )
            return
        }

        val installedCert = getInstalledSigningCertSha256()
        val archiveCert = extractSigningCertSha256(archiveInfo)
        val normalizedExpectedSigner = expectedSignerSha256.trim().replace(":", "").lowercase(Locale.US)
        if (archiveCert.isNullOrBlank()) {
            apkFile.delete()
            emitVerifyFailure("SIGNATURE_MISMATCH", "Sertifikat tanda tangan APK tidak valid.")
            return
        }
        if (!installedCert.isNullOrBlank() && !archiveCert.equals(installedCert, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure("SIGNATURE_MISMATCH", "Signing certificate APK berbeda dengan aplikasi terpasang. Pembaruan ditolak.")
            return
        }
        if (normalizedExpectedSigner.isNotBlank() && !archiveCert.equals(normalizedExpectedSigner, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure("SIGNATURE_MISMATCH", "Signing certificate APK tidak cocok dengan build-info.json.")
            return
        }

        val installedCode = getInstalledPackageInfo()?.let {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) it.longVersionCode
            else {
                @Suppress("DEPRECATION")
                it.versionCode.toLong()
            }
        } ?: 0L
        val archiveCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            archiveInfo.longVersionCode
        } else {
            @Suppress("DEPRECATION")
            archiveInfo.versionCode.toLong()
        }
        if (archiveCode < installedCode) {
            apkFile.delete()
            emitVerifyFailure("DOWNGRADE_BLOCKED", "versionCode APK ($archiveCode) lebih lama dari versi terpasang ($installedCode).")
            return
        }

        emitEvent(
            JSONObject()
                .put("type", "verify")
                .put("phase", "verified")
                .put("sha256", actualSha)
                .put("signatureSha256", archiveCert)
                .put("packageName", archiveInfo.packageName)
                .put("message", "Verifikasi keamanan APK debug lolos.")
        )

        if (!installerManager.canRequestPackageInstalls()) {
            emitEvent(
                JSONObject()
                    .put("type", "install")
                    .put("phase", "permission_required")
                    .put("errorCode", "INSTALL_PERMISSION_REQUIRED")
                    .put("message", "Aktifkan izin 'Install unknown apps' untuk NEXORA agar Android dapat memasang Debug Update.")
            )
            return
        }

        val contentUri = runCatching {
            FileProvider.getUriForFile(context, "\${context.packageName}.fileprovider", apkFile)
        }.getOrElse {
            emitVerifyFailure("FILE_PROVIDER_ERROR", "Gagal menyiapkan URI aman untuk installer Android.")
            return
        }

        val installResult = installerManager.startInstallSession(
            apkUri = contentUri,
            displayName = apkFile.name,
            inspector = null
        )
        installResult.fold(
            onSuccess = { sessionId ->
                activeInstallSessionId = sessionId
                emitEvent(
                    JSONObject()
                        .put("type", "install")
                        .put("phase", "awaiting_confirmation")
                        .put("sessionId", sessionId)
                        .put("message", "Konfirmasikan pemasangan pada dialog resmi sistem Android.")
                )
            },
            onFailure = { err ->
                emitEvent(
                    JSONObject()
                        .put("type", "install")
                        .put("phase", "install_failed")
                        .put("errorCode", "INSTALL_FAILED")
                        .put("message", err.message ?: "Gagal memulai sesi PackageInstaller Android.")
                )
            }
        )
    }

    private fun emitVerifyFailure(errorCode: String, message: String) {
        emitEvent(
            JSONObject()
                .put("type", "verify")
                .put("phase", "error")
                .put("errorCode", errorCode)
                .put("message", message)
        )
    }

    private fun emitEvent(obj: JSONObject) {
        runCatching { onEventJson(obj.toString()) }
    }

    private fun getInstalledPackageInfo(): PackageInfo? = runCatching {
        val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            PackageManager.GET_SIGNING_CERTIFICATES
        } else {
            @Suppress("DEPRECATION")
            PackageManager.GET_SIGNATURES
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            context.packageManager.getPackageInfo(
                context.packageName,
                PackageManager.PackageInfoFlags.of(flags.toLong())
            )
        } else {
            @Suppress("DEPRECATION")
            context.packageManager.getPackageInfo(context.packageName, flags)
        }
    }.getOrNull()

    private fun getInstalledSigningCertSha256(): String? =
        getInstalledPackageInfo()?.let { extractSigningCertSha256(it) }

    private fun extractSigningCertSha256(info: PackageInfo): String? = runCatching {
        val sigBytes: ByteArray? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            val signingInfo = info.signingInfo ?: return null
            val signers = if (signingInfo.hasMultipleSigners()) {
                signingInfo.apkContentsSigners
            } else {
                signingInfo.signingCertificateHistory
            }
            signers?.firstOrNull()?.toByteArray()
        } else {
            @Suppress("DEPRECATION")
            info.signatures?.firstOrNull()?.toByteArray()
        }
        sigBytes ?: return null
        val digest = MessageDigest.getInstance("SHA-256").digest(sigBytes)
        digest.joinToString("") { "%02x".format(it) }
    }.getOrNull()

    private fun computeFileSha256(file: File): String? = runCatching {
        val md = MessageDigest.getInstance("SHA-256")
        FileInputStream(file).use { input ->
            val buf = ByteArray(16 * 1024)
            var read = input.read(buf)
            while (read > 0) {
                md.update(buf, 0, read)
                read = input.read(buf)
            }
        }
        md.digest().joinToString("") { "%02x".format(it) }
    }.getOrNull()

    private fun queryAvailableStorageBytes(): Long = runCatching {
        StatFs(otaDir().absolutePath).availableBytes
    }.getOrDefault(0L)

    private fun isNetworkConnected(): Boolean = runCatching {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) &&
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)
    }.getOrDefault(false)

    private fun httpGetResponse(
        rawUrl: String,
        accept: String,
        allowedProxyBase: String?,
    ): Triple<Int, String, String>? {
        val conn = openValidatedHttpsConnection(rawUrl, allowedProxyBase) {
            setRequestProperty("Accept", accept)
        } ?: return null
        return try {
            val code = conn.responseCode
            val contentType = conn.contentType.orEmpty()
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            Triple(code, body, contentType)
        } catch (_: Exception) {
            null
        } finally {
            conn.disconnect()
        }
    }

    private fun openValidatedHttpsConnection(
        rawUrl: String,
        allowedProxyBase: String?,
        configure: HttpURLConnection.() -> Unit = {},
    ): HttpURLConnection? {
        if (!isAllowedDownloadUrl(rawUrl, allowedProxyBase)) return null
        var current = rawUrl
        var redirects = 0
        while (redirects < MAX_REDIRECTS) {
            val conn = (URL(current).openConnection() as? HttpURLConnection) ?: return null
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("User-Agent", "NEXORA-Debug-OTA/2.0")
            conn.configure()
            conn.connect()
            val code = conn.responseCode
            if (code in listOf(301, 302, 303, 307, 308)) {
                val location = conn.getHeaderField("Location").orEmpty()
                conn.disconnect()
                if (location.isBlank() || !isAllowedDownloadUrl(location, allowedProxyBase)) return null
                current = location
                redirects++
                continue
            }
            return conn
        }
        return null
    }

    private fun isAllowedHttpsProxyUrl(rawUrl: String): Boolean {
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return false
        if (!uri.scheme.equals("https", ignoreCase = true)) return false
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (host == "localhost" || host == "127.0.0.1" || host == "::1") return false
        return true
    }

    private fun isAllowedDownloadUrl(rawUrl: String, allowedProxyBase: String?): Boolean {
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return false
        if (!uri.scheme.equals("https", ignoreCase = true)) return false
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (host == "localhost" || host == "127.0.0.1" || host == "::1") return false
        val proxyHost = allowedProxyBase?.let {
            runCatching { URI(it).host?.lowercase(Locale.US) }.getOrNull()
        }
        val allowed = (proxyHost != null && host == proxyHost) ||
            ALLOWED_HOSTS.any { it == host } ||
            host.endsWith(".actions.githubusercontent.com") ||
            host.endsWith(".githubusercontent.com") ||
            (host.startsWith("productionresultssa") && host.endsWith(".blob.core.windows.net"))
        if (!allowed) return false
        val resolved = runCatching { InetAddress.getByName(host) }.getOrNull()
        if (resolved != null && (resolved.isLoopbackAddress || resolved.isSiteLocalAddress || resolved.isLinkLocalAddress)) {
            return false
        }
        return true
    }

    private fun normalizeChannel(raw: String?): String =
        if (raw.equals("beta", ignoreCase = true)) "beta" else "stable"

    private fun compareSemver(a: String, b: String): Int {
        val pa = a.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val pb = b.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val maxLen = maxOf(pa.size, pb.size)
        for (i in 0 until maxLen) {
            val va = pa.getOrElse(i) { 0 }
            val vb = pb.getOrElse(i) { 0 }
            if (va != vb) return va.compareTo(vb)
        }
        return 0
    }

    private fun formatMb(bytes: Long): String =
        String.format(Locale.US, "%.1f MB", bytes.toDouble() / (1024.0 * 1024.0))

    fun dispose() {
        isCancelled.set(true)
        busJob?.cancel()
        scope.cancel()
        executor.shutdownNow()
    }

    companion object {
        const val GITHUB_REPO = "ArtProject01-newera/satu-tiga"
        private const val DEBUG_WORKFLOW_FILE = "nexora-debug-ota.yml"
        private const val OTA_DIR_NAME = "ota_updates"
        private const val PREFS_NAME = "nexora_ota_debug_prefs"
        private const val KEY_AUTO_CHECK = "auto_check_updates"
        private const val KEY_CHANNEL = "update_channel"
        private const val KEY_LAST_CHECKED = "last_checked_at"
        private const val KEY_DISMISSED_VERSION = "dismissed_version_code"
        private const val KEY_DISMISSED_BUILD = "dismissed_build_number"
        private const val KEY_PROXY_URL = "ota_proxy_url"
        private const val STORAGE_SAFETY_RESERVE_BYTES = 32L * 1024L * 1024L
        private const val STALE_MAX_AGE_MS = 7L * 24L * 60L * 60L * 1000L
        private const val MAX_REDIRECTS = 5
        private val COMMIT_SHA_REGEX = Regex("^[0-9a-f]{7,40}$", RegexOption.IGNORE_CASE)
        private val ALLOWED_HOSTS = setOf(
            "api.github.com",
            "github.com",
            "objects.githubusercontent.com",
            "pipelines.actions.githubusercontent.com",
            "productionresultssa0.blob.core.windows.net",
        )
    }
}
`,
  },
];
