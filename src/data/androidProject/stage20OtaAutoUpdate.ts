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
    description: 'Mesin OTA Auto Update Android 10+ (GitHub Releases update.json, download Range pause/resume, verifikasi SHA-256 + packageName + signing certificate, instalasi via PackageInstaller resmi dengan dialog konfirmasi sistem).',
    content: `package com.nexora.desktop.ota

import android.content.Context
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageInstaller
import android.content.pm.PackageManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.os.StatFs
import androidx.core.content.FileProvider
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
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.InetAddress
import java.net.URI
import java.net.URL
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Production OTA Auto-Update Manager for NEXORA Android 10+ (minSdk 29).
 *
 * Security & reliability invariants:
 * - HTTPS-only allowlist restricted to GitHub Releases hosts.
 * - Canonical path confinement strictly inside filesDir/ota_updates.
 * - StatFs free-space check with 32 MB reserve before/during APK download.
 * - Atomic flush + fsync + rename from .apk.part to final .apk on completion.
 * - Mandatory pre-install verification: size, ZIP magic, SHA-256, packageName,
 *   signing certificate SHA-256 parity with installed app, and anti-downgrade check.
 * - Uses official Android PackageInstaller Session API with mandatory user confirmation
 *   dialog (never attempts silent install or bypasses system security prompts).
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
                                    .put("message", "Memasang pembaruan NEXORA via Android PackageInstaller...")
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
                                    .put("message", "Pembaruan berhasil dipasang. Data pengguna tetap aman.")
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
            .toString()
    }

    fun getPrefsJson(): String = JSONObject()
        .put("autoCheckUpdates", prefs.getBoolean(KEY_AUTO_CHECK, true))
        .put("channel", normalizeChannel(prefs.getString(KEY_CHANNEL, "stable")))
        .put("lastCheckedAt", prefs.getString(KEY_LAST_CHECKED, "") ?: "")
        .put("dismissedVersionCode", prefs.getLong(KEY_DISMISSED_VERSION, -1L))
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
                .put("message", "Memeriksa pembaruan terbaru dari GitHub Releases...")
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

        val apiUrl = if (channel == "beta") {
            "https://api.github.com/repos/$GITHUB_REPO/releases?per_page=15"
        } else {
            "https://api.github.com/repos/$GITHUB_REPO/releases/latest"
        }

        val releaseResponse = httpGetResponse(apiUrl, accept = "application/vnd.github+json")
        if (releaseResponse == null) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NETWORK_ERROR")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Gagal menghubungi server pembaruan GitHub Releases. Coba beberapa saat lagi.")
            )
            return
        }

        val (statusCode, body, _) = releaseResponse
        if (statusCode == 404) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NOT_FOUND")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put(
                        "message",
                        if (channel == "stable") {
                            "Belum ada GitHub Release publik (stable) yang diterbitkan. Jalankan workflow NEXORA Release / OTA Release dengan Create GitHub Release aktif."
                        } else {
                            "Belum ada GitHub Release publik pada kanal beta."
                        }
                    )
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
                    .put("message", "Batas permintaan GitHub Releases API tercapai sementara (HTTP $statusCode). Coba lagi nanti.")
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
                    .put("message", "Server pembaruan mengembalikan status HTTP $statusCode.")
            )
            return
        }

        val releaseObj = runCatching {
            if (channel == "beta") {
                val arr = JSONArray(body)
                var chosen: JSONObject? = null
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    // Strict channel separation: beta ONLY accepts published prereleases
                    if (item.optBoolean("draft", false)) continue
                    if (item.optBoolean("prerelease", false)) {
                        chosen = item
                        break
                    }
                }
                chosen
            } else {
                val candidate = JSONObject(body)
                // Strict channel separation: stable ONLY accepts non-draft, non-prerelease
                if (candidate.optBoolean("draft", false) || candidate.optBoolean("prerelease", false)) {
                    null
                } else {
                    candidate
                }
            }
        }.getOrNull()

        if (releaseObj == null) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "NOT_FOUND")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put(
                        "message",
                        if (channel == "beta") {
                            "Belum ada rilis prarilis (beta) yang dipublikasikan pada repositori."
                        } else {
                            "Belum ada rilis stabil (non-draft, non-prerelease) yang dipublikasikan pada repositori."
                        }
                    )
            )
            return
        }

        val (parsedUpdate, resolveErrorCode, resolveErrorMsg) = resolveUpdateMetadataFromRelease(releaseObj, channel)
        if (parsedUpdate == null) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", resolveErrorCode)
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", resolveErrorMsg)
            )
            return
        }

        val remoteCode = parsedUpdate.optLong("versionCode", 0L)
        if (remoteCode <= 0L) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "INVALID_METADATA")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Metadata rilis memiliki versionCode yang tidak valid.")
            )
            return
        }
        if (parsedUpdate.has("sizeBytes") && parsedUpdate.optLong("sizeBytes", 0L) <= 0L) {
            emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "error")
                    .put("errorCode", "INVALID_APK")
                    .put("channel", channel)
                    .put("lastCheckedAt", nowIso)
                    .put("message", "Ukuran aset APK pada rilis tidak valid (0 byte).")
            )
            return
        }

        val pkgInfo = getInstalledPackageInfo()
        val installedCode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            pkgInfo?.longVersionCode ?: 1L
        } else {
            @Suppress("DEPRECATION")
            (pkgInfo?.versionCode?.toLong() ?: 1L)
        }
        val installedName = pkgInfo?.versionName ?: "0.0.0"
        val remoteName = parsedUpdate.optString("versionName", "0.0.0")
        val relation = when {
            remoteCode > installedCode -> "upgrade"
            remoteCode < installedCode -> "downgrade"
            else -> {
                val sem = compareSemver(remoteName, installedName)
                when {
                    sem > 0 -> "upgrade"
                    sem < 0 -> "downgrade"
                    else -> "same"
                }
            }
        }

        currentUpdateJson = parsedUpdate
        when (relation) {
            "upgrade" -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "update_available")
                    .put("channel", channel)
                    .put("versionRelation", "upgrade")
                    .put("lastCheckedAt", nowIso)
                    .put("update", parsedUpdate)
                    .put("message", "NEXORA $remoteName (code $remoteCode) tersedia untuk diunduh.")
            )
            "downgrade" -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "up_to_date")
                    .put("channel", channel)
                    .put("versionRelation", "downgrade")
                    .put("lastCheckedAt", nowIso)
                    .put("update", parsedUpdate)
                    .put(
                        "message",
                        "Peringatan: versi di server ($remoteName, code $remoteCode) lebih lama dari aplikasi terpasang ($installedName, code $installedCode)."
                    )
            )
            else -> emitEvent(
                JSONObject()
                    .put("type", "check")
                    .put("phase", "up_to_date")
                    .put("channel", channel)
                    .put("versionRelation", "same")
                    .put("lastCheckedAt", nowIso)
                    .put("update", parsedUpdate)
                    .put("message", "Sudah Versi Terbaru ($installedName, code $installedCode).")
            )
        }
    }

    private fun resolveUpdateMetadataFromRelease(
        releaseObj: JSONObject,
        channel: String,
    ): Triple<JSONObject?, String, String> {
        val assets = releaseObj.optJSONArray("assets") ?: JSONArray()
        val primaryAbi = Build.SUPPORTED_ABIS?.firstOrNull() ?: "arm64-v8a"
        val preferArm32 = primaryAbi.equals("armeabi-v7a", ignoreCase = true) ||
            primaryAbi.equals("armeabi", ignoreCase = true)

        var updateJsonUrl: String? = null
        var shaSumsUrl: String? = null
        var anyApkAsset = false
        val validApkAssets = mutableListOf<JSONObject>()
        val allAssets = mutableListOf<JSONObject>()

        for (i in 0 until assets.length()) {
            val asset = assets.optJSONObject(i) ?: continue
            allAssets.add(asset)
            val name = asset.optString("name", "")
            val url = asset.optString("browser_download_url", "")
            if (name.endsWith(".apk", ignoreCase = true)) anyApkAsset = true
            if (!isAllowedDownloadUrl(url)) continue
            when {
                name.equals("update.json", ignoreCase = true) -> updateJsonUrl = url
                name.equals("SHA256SUMS.txt", ignoreCase = true) -> shaSumsUrl = url
                isReleaseApkAsset(asset) -> validApkAssets.add(asset)
            }
        }

        // Preferred path: real update.json attached to GitHub Release
        if (updateJsonUrl != null) {
            val resp = httpGetResponse(updateJsonUrl, accept = "application/json")
            if (resp != null && resp.first in 200..299 && resp.second.isNotBlank() &&
                !resp.third.lowercase(Locale.US).contains("text/html")
            ) {
                val meta = runCatching { JSONObject(resp.second) }.getOrNull()
                if (meta != null && meta.has("versionName") && meta.has("versionCode") && meta.has("downloadUrl")) {
                    val codeVal = meta.optLong("versionCode", 0L)
                    val abiAssets = meta.optJSONObject("assets")
                    val abiKey = if (preferArm32) "armeabi-v7a" else "arm64-v8a"
                    val abiEntry = abiAssets?.optJSONObject(abiKey)
                    val chosenUrl = abiEntry?.optString("downloadUrl").takeIf { !it.isNullOrBlank() }
                        ?: meta.optString("downloadUrl")
                    if (codeVal > 0L && isAllowedDownloadUrl(chosenUrl)) {
                        meta.put("downloadUrl", chosenUrl)
                        if (abiEntry != null) {
                            if (abiEntry.has("sha256")) meta.put("sha256", abiEntry.optString("sha256"))
                            if (abiEntry.has("sizeBytes")) meta.put("sizeBytes", abiEntry.optLong("sizeBytes"))
                            if (abiEntry.has("fileName")) meta.put("fileName", abiEntry.optString("fileName"))
                        }
                        // Hydrate missing sizeBytes/publishedAt/releaseName/htmlUrl from real GitHub Release API
                        val metaFileName = meta.optString("fileName", "")
                        val matchedAsset = allAssets.firstOrNull {
                            it.optString("browser_download_url", "") == chosenUrl
                        } ?: if (metaFileName.isNotBlank()) {
                            allAssets.firstOrNull { it.optString("name", "").equals(metaFileName, ignoreCase = true) }
                        } else null
                        if (meta.optLong("sizeBytes", 0L) <= 0L && matchedAsset != null && matchedAsset.optLong("size", 0L) > 0L) {
                            meta.put("sizeBytes", matchedAsset.optLong("size", 0L))
                        }
                        if (meta.optString("publishedAt", "").isBlank()) {
                            val pub = releaseObj.optString("published_at", "")
                            if (pub.isNotBlank()) meta.put("publishedAt", pub)
                        }
                        if (meta.optString("releaseName", "").isBlank()) {
                            val rName = releaseObj.optString("name", "")
                            if (rName.isNotBlank()) meta.put("releaseName", rName)
                        }
                        if (meta.optString("htmlUrl", "").isBlank()) {
                            val htmlUrl = releaseObj.optString("html_url", "")
                            if (isAllowedDownloadUrl(htmlUrl)) meta.put("htmlUrl", htmlUrl)
                        }
                        // Enforce strict channel consistency with actual GitHub Release flag
                        meta.put("channel", if (releaseObj.optBoolean("prerelease", false)) "beta" else "stable")
                        if (!meta.has("selectedAbi")) meta.put("selectedAbi", abiKey)
                        return Triple(meta, "", "")
                    }
                }
            }
        }

        // Fallback path: derive metadata strictly from real GitHub Release APK assets + SHA256SUMS.txt
        val selectedPair = selectReleaseApkAsset(validApkAssets, preferArm32)
        if (selectedPair == null) {
            return if (anyApkAsset) {
                Triple(
                    null,
                    "ABI_MISMATCH",
                    "Rilis ditemukan, tetapi belum menyediakan APK yang valid dan kompatibel untuk arsitektur $primaryAbi (ukuran > 0 byte)."
                )
            } else {
                Triple(
                    null,
                    "INVALID_METADATA",
                    "Rilis ditemukan namun belum menyertakan file APK maupun update.json."
                )
            }
        }

        val (selectedAsset, selectedAbi) = selectedPair
        val downloadUrl = selectedAsset.optString("browser_download_url", "")
        if (!isAllowedDownloadUrl(downloadUrl)) {
            return Triple(null, "BLOCKED_URL", "URL aset APK tidak valid atau bukan HTTPS GitHub resmi.")
        }
        val fileName = selectedAsset.optString("name", "NEXORA.apk")
        val sizeBytes = selectedAsset.optLong("size", 0L)
        if (sizeBytes <= 0L) {
            return Triple(null, "INVALID_APK", "Ukuran aset APK ($fileName) tidak valid (0 byte).")
        }
        val tagName = releaseObj.optString("tag_name", "").trim().removePrefix("v").removePrefix("V")
        val inferredCode = estimateVersionCodeFromTag(tagName)
        if (tagName.isBlank() || inferredCode <= 0L) {
            return Triple(null, "INVALID_METADATA", "Tag versi rilis tidak valid untuk pembaruan aplikasi.")
        }
        val sha256 = shaSumsUrl?.let { fetchSha256ForFile(it, fileName) } ?: ""

        val changelogArr = JSONArray()
        val bodyText = releaseObj.optString("body", "")
        bodyText.lines().forEach { line ->
            val trimmed = line.trim().removePrefix("-").removePrefix("*").trim()
            if (trimmed.isNotEmpty() && !trimmed.startsWith("#") && changelogArr.length() < 8) {
                changelogArr.put(trimmed)
            }
        }
        if (changelogArr.length() == 0) {
            changelogArr.put("Pembaruan stabilitas dan perbaikan bug NEXORA.")
        }

        val meta = JSONObject()
            .put("versionName", tagName)
            .put("versionCode", inferredCode)
            .put("downloadUrl", downloadUrl)
            .put("fileName", fileName)
            .put("sizeBytes", sizeBytes)
            .put("sha256", sha256)
            .put("changelog", changelogArr)
            .put("mandatory", false)
            .put("minSupportedVersion", 1)
            .put("channel", if (releaseObj.optBoolean("prerelease", false)) "beta" else "stable")
            .put("selectedAbi", selectedAbi)
            .put("publishedAt", releaseObj.optString("published_at", ""))
            .put("releaseName", releaseObj.optString("name", ""))
            .put("htmlUrl", releaseObj.optString("html_url", ""))
        return Triple(meta, "", "")
    }

    private fun isValidApkContentType(contentType: String): Boolean {
        if (contentType.isBlank()) return true
        val ct = contentType.lowercase(Locale.US)
        if (ct.contains("text/html")) return false
        return ct.contains("application/vnd.android.package-archive") ||
            ct.contains("application/octet-stream") ||
            ct.contains("binary/octet-stream") ||
            ct.contains("application/zip")
    }

    private fun isReleaseApkAsset(asset: JSONObject): Boolean {
        val name = asset.optString("name", "")
        val lower = name.lowercase(Locale.US)
        if (!lower.endsWith(".apk")) return false
        if (lower.contains("-debug") || lower.contains("unsigned")) return false
        val url = asset.optString("browser_download_url", "")
        if (!isAllowedDownloadUrl(url)) return false
        if (asset.optLong("size", 0L) <= 0L) return false
        if (!isValidApkContentType(asset.optString("content_type", ""))) return false
        return true
    }

    private fun selectReleaseApkAsset(
        validApks: List<JSONObject>,
        preferArm32: Boolean,
    ): Pair<JSONObject, String>? {
        if (validApks.isEmpty()) return null
        val universal = validApks.firstOrNull {
            it.optString("name", "").contains("universal", ignoreCase = true)
        }
        if (preferArm32) {
            val exact = validApks.firstOrNull {
                it.optString("name", "").equals("app-armv7-release.apk", ignoreCase = true)
            }
            val matched = exact ?: validApks.firstOrNull {
                val n = it.optString("name", "").lowercase(Locale.US)
                n.contains("armv7") || n.contains("armeabi-v7a") || n.contains("32bit")
            }
            if (matched != null) return matched to "armeabi-v7a"
            if (universal != null) return universal to "universal"
            return null
        }
        val exact = validApks.firstOrNull {
            it.optString("name", "").equals("app-arm64-release.apk", ignoreCase = true)
        }
        val matched = exact ?: validApks.firstOrNull {
            val n = it.optString("name", "").lowercase(Locale.US)
            n.contains("arm64") || n.contains("aarch64")
        }
        if (matched != null) return matched to "arm64-v8a"
        if (universal != null) return universal to "universal"
        val nonArm32Fallback = validApks.firstOrNull {
            val n = it.optString("name", "").lowercase(Locale.US)
            !n.contains("armv7") && !n.contains("armeabi-v7a") && !n.contains("32bit")
        }
        return nonArm32Fallback?.let { it to "universal" }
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
                .ifBlank { "nexora-update.apk" }
            safeFileInOtaDir("$fileName.part")?.delete()
        }
        emitEvent(
            JSONObject()
                .put("type", "download")
                .put("phase", "cancelled")
                .put("message", "Unduhan pembaruan dibatalkan.")
        )
        return true
    }

    private fun downloadUpdateInternal(update: JSONObject, resetPart: Boolean) {
        val downloadUrl = update.optString("downloadUrl", "")
        if (!isAllowedDownloadUrl(downloadUrl)) {
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", "BLOCKED_URL")
                    .put("message", "URL unduhan ditolak: wajib HTTPS resmi dari GitHub Releases.")
            )
            return
        }

        val versionName = update.optString("versionName", "update")
        val rawFileName = update.optString("fileName", "NEXORA-$versionName.apk")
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

        // Reuse already-downloaded valid APK if size, ZIP magic, and SHA-256 match
        if (!resetPart && finalFile.exists() && finalFile.length() > 0L && expectedSha.length == 64) {
            val sizeOk = expectedSize <= 0L || finalFile.length() == expectedSize
            val cachedMagic = ByteArray(4)
            val cachedMagicLen = runCatching {
                FileInputStream(finalFile).use { it.read(cachedMagic) }
            }.getOrDefault(0)
            val cachedIsZip = cachedMagicLen == 4 &&
                cachedMagic[0] == 0x50.toByte() && cachedMagic[1] == 0x4B.toByte() &&
                cachedMagic[2] == 0x03.toByte() && cachedMagic[3] == 0x04.toByte()
            val cachedSha = if (sizeOk && cachedIsZip) computeFileSha256(finalFile) else null
            if (sizeOk && cachedIsZip && cachedSha != null && cachedSha.equals(expectedSha, ignoreCase = true)) {
                stagedApkFile = finalFile
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "downloaded")
                        .put("downloadedBytes", finalFile.length())
                        .put("totalBytes", finalFile.length())
                        .put("percent", 100)
                        .put("speedBytesPerSec", 0L)
                        .put("reused", true)
                        .put("fileName", finalFile.name)
                        .put("message", "File APK terverifikasi sudah ada secara lokal. Melewati unduhan ulang...")
                )
                verifyAndInstallInternal(finalFile, expectedSha, expectedSize, expectedSigner)
                return
            }
        }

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
                    .put("message", "Ruang penyimpanan tidak cukup untuk mengunduh pembaruan.")
            )
            return
        }

        if (resetPart && partFile.exists()) {
            partFile.delete()
        }

        val existingBytes = if (partFile.exists()) partFile.length() else 0L
        var conn: HttpURLConnection? = null
        try {
            conn = openValidatedHttpsConnection(downloadUrl) {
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
            if (code !in 200..299 && !isResuming) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "DOWNLOAD_FAILED")
                        .put("message", "Unduhan APK gagal (HTTP $code). Silakan coba lagi.")
                )
                return
            }

            val respContentType = conn.contentType.orEmpty().lowercase(Locale.US)
            if (respContentType.contains("text/html")) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "INVALID_APK")
                        .put("message", "Server mengembalikan halaman HTML, bukan file APK yang valid.")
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

            if (totalBytes > 0L && queryAvailableStorageBytes() < (totalBytes - downloaded) + STORAGE_SAFETY_RESERVE_BYTES) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "INSUFFICIENT_STORAGE")
                        .put("message", "Ruang penyimpanan tidak cukup saat menyiapkan unduhan APK.")
                )
                return
            }

            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "downloading")
                    .put("downloadedBytes", downloaded)
                    .put("totalBytes", totalBytes)
                    .put("percent", if (totalBytes > 0L) ((downloaded * 100L) / totalBytes).toInt().coerceIn(0, 100) else 0)
                    .put("speedBytesPerSec", 0L)
                    .put("resumed", isResuming)
                    .put("message", if (isResuming) "Melanjutkan unduhan APK..." else "Mengunduh pembaruan APK...")
            )

            RandomAccessFile(partFile, "rw").use { raf ->
                if (isResuming) {
                    raf.seek(existingBytes)
                } else {
                    raf.setLength(0L)
                }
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
                        if (downloaded == 0L && buffer[0] == '<'.code.toByte()) {
                            partFile.delete()
                            emitEvent(
                                JSONObject()
                                    .put("type", "download")
                                    .put("phase", "error")
                                    .put("errorCode", "INVALID_APK")
                                    .put("message", "Respons unduhan berupa HTML/teks, bukan arsip APK.")
                            )
                            return
                        }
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
                                    .put("message", "Mengunduh pembaruan ($pct%)...")
                            )
                            lastEmitTime = now
                            bytesSinceEmit = 0L
                        }
                    }
                }
                raf.fd.sync()
            }

            if (downloaded <= 0L || (expectedSize > 0L && downloaded != expectedSize)) {
                partFile.delete()
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "DOWNLOAD_FAILED")
                        .put("message", "Ukuran file unduhan tidak sesuai atau terputus. Silakan coba lagi.")
                )
                return
            }

            if (finalFile.exists()) finalFile.delete()
            if (!partFile.renameTo(finalFile)) {
                emitEvent(
                    JSONObject()
                        .put("type", "download")
                        .put("phase", "error")
                        .put("errorCode", "IO_ERROR")
                        .put("message", "Gagal menyimpan file APK akhir di penyimpanan internal.")
                )
                return
            }

            stagedApkFile = finalFile
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "downloaded")
                    .put("downloadedBytes", downloaded)
                    .put("totalBytes", downloaded)
                    .put("percent", 100)
                    .put("speedBytesPerSec", 0L)
                    .put("fileName", finalFile.name)
                    .put("message", "Unduhan selesai. Memulai verifikasi keamanan APK...")
            )

            // Automatically run strict verification immediately after download completes
            verifyAndInstallInternal(finalFile, expectedSha, expectedSize, expectedSigner)
        } catch (err: Exception) {
            NexoraLogger.error("OTA", "Kesalahan unduhan OTA", err)
            val errorCode = if (!isNetworkConnected()) "OFFLINE" else "DOWNLOAD_FAILED"
            emitEvent(
                JSONObject()
                    .put("type", "download")
                    .put("phase", "error")
                    .put("errorCode", errorCode)
                    .put("message", err.message ?: "Unduhan APK gagal karena gangguan jaringan.")
            )
        } finally {
            conn?.disconnect()
        }
    }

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
                .put("message", "Memverifikasi SHA-256, arsip APK, package name, dan tanda tangan digital...")
        )

        if (!apkFile.exists() || apkFile.length() <= 0L) {
            emitVerifyFailure("INVALID_APK", "File APK tidak ditemukan atau kosong (0 byte).")
            return
        }

        if (expectedSizeBytes > 0L && apkFile.length() != expectedSizeBytes) {
            apkFile.delete()
            emitVerifyFailure("SIZE_MISMATCH", "Ukuran file APK tidak cocok dengan metadata rilis.")
            return
        }

        // 1. ZIP/APK magic bytes check
        val magic = ByteArray(4)
        val readMagic = runCatching {
            FileInputStream(apkFile).use { it.read(magic) }
        }.getOrDefault(0)
        val isZip = readMagic == 4 &&
            magic[0] == 0x50.toByte() && magic[1] == 0x4B.toByte() &&
            magic[2] == 0x03.toByte() && magic[3] == 0x04.toByte()
        if (!isZip) {
            apkFile.delete()
            emitVerifyFailure("INVALID_APK", "File yang diunduh bukan arsip APK yang valid.")
            return
        }

        // 2. Mandatory SHA-256 verification (fail-closed if missing or mismatch)
        val normalizedExpectedSha = expectedSha256.trim().lowercase(Locale.US)
        if (normalizedExpectedSha.length != 64) {
            apkFile.delete()
            emitVerifyFailure(
                "SHA256_MISSING",
                "Digest SHA-256 tidak tersedia pada metadata rilis. Demi keamanan, instalasi dibatalkan."
            )
            return
        }
        val actualSha = computeFileSha256(apkFile)
        if (actualSha == null || !actualSha.equals(normalizedExpectedSha, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure(
                "SHA256_MISMATCH",
                "Verifikasi SHA-256 gagal! File mungkin rusak atau dimodifikasi dan telah dihapus."
            )
            return
        }

        // 3. Valid Android APK archive + packageName + signing cert parity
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
                "Package name APK (\${archiveInfo.packageName}) tidak cocok dengan aplikasi terpasang (\${context.packageName})."
            )
            return
        }

        val installedCert = getInstalledSigningCertSha256()
        val archiveCert = extractSigningCertSha256(archiveInfo)
        val normalizedExpectedSigner = expectedSignerSha256.trim().replace(":", "").lowercase(Locale.US)
        if (archiveCert.isNullOrBlank()) {
            apkFile.delete()
            emitVerifyFailure("SIGNATURE_INVALID", "Sertifikat tanda tangan APK tidak valid atau tidak ditemukan.")
            return
        }
        if (!installedCert.isNullOrBlank() && !archiveCert.equals(installedCert, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure(
                "SIGNATURE_MISMATCH",
                "Tanda tangan digital APK berbeda dengan aplikasi terpasang. Pembaruan ditolak untuk melindungi data Anda."
            )
            return
        }
        if (normalizedExpectedSigner.isNotBlank() && !archiveCert.equals(normalizedExpectedSigner, ignoreCase = true)) {
            apkFile.delete()
            emitVerifyFailure(
                "SIGNATURE_MISMATCH",
                "Tanda tangan digital APK tidak sesuai dengan metadata rilis resmi."
            )
            return
        }

        // 4. Prevent downgrade over installed versionCode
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
            emitVerifyFailure(
                "DOWNGRADE_BLOCKED",
                "Versi APK ($archiveCode) lebih lama dari versi terpasang ($installedCode)."
            )
            return
        }

        emitEvent(
            JSONObject()
                .put("type", "verify")
                .put("phase", "verified")
                .put("sha256", actualSha)
                .put("signatureSha256", archiveCert)
                .put("packageName", archiveInfo.packageName)
                .put("message", "Verifikasi SHA-256 & tanda tangan digital lolos.")
        )

        // 5. Check Install Unknown Apps permission before invoking PackageInstaller
        if (!installerManager.canRequestPackageInstalls()) {
            emitEvent(
                JSONObject()
                    .put("type", "install")
                    .put("phase", "permission_required")
                    .put("errorCode", "INSTALL_PERMISSION_REQUIRED")
                    .put("message", "Aktifkan izin 'Install unknown apps' untuk NEXORA agar Android dapat memasang pembaruan.")
            )
            return
        }

        // 6. Launch official Android PackageInstaller Session (shows system confirmation dialog)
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

    private fun httpGetString(rawUrl: String, accept: String): Pair<Int, String>? {
        val resp = httpGetResponse(rawUrl, accept) ?: return null
        return resp.first to resp.second
    }

    private fun httpGetResponse(rawUrl: String, accept: String): Triple<Int, String, String>? {
        val conn = openValidatedHttpsConnection(rawUrl) {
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
        configure: HttpURLConnection.() -> Unit = {},
    ): HttpURLConnection? {
        if (!isAllowedDownloadUrl(rawUrl)) return null
        var current = rawUrl
        var redirects = 0
        while (redirects < MAX_REDIRECTS) {
            val conn = (URL(current).openConnection() as? HttpURLConnection) ?: return null
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 15_000
            conn.readTimeout = 30_000
            conn.setRequestProperty("User-Agent", "NEXORA-Android-OTA/1.0")
            conn.configure()
            conn.connect()
            val code = conn.responseCode
            if (code in listOf(301, 302, 303, 307, 308)) {
                val location = conn.getHeaderField("Location").orEmpty()
                conn.disconnect()
                if (location.isBlank() || !isAllowedDownloadUrl(location)) return null
                current = location
                redirects++
                continue
            }
            return conn
        }
        return null
    }

    private fun fetchSha256ForFile(shaSumsUrl: String, fileName: String): String {
        val resp = httpGetString(shaSumsUrl, accept = "text/plain") ?: return ""
        if (resp.first !in 200..299) return ""
        resp.second.lines().forEach { line ->
            val parts = line.trim().split(Regex("\\\\s+"))
            if (parts.size >= 2) {
                val digest = parts[0].trim().lowercase(Locale.US)
                val target = parts[1].trim().removePrefix("*").substringAfterLast('/')
                if (target.equals(fileName, ignoreCase = true) && digest.length == 64) {
                    return digest
                }
            }
        }
        return ""
    }

    private fun isAllowedDownloadUrl(rawUrl: String): Boolean {
        val uri = runCatching { URI(rawUrl) }.getOrNull() ?: return false
        if (!uri.scheme.equals("https", ignoreCase = true)) return false
        val host = uri.host?.lowercase(Locale.US) ?: return false
        if (host == "localhost" || host == "127.0.0.1" || host == "::1") return false
        val allowed = ALLOWED_HOSTS.any { it == host }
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

    private fun estimateVersionCodeFromTag(tag: String): Long {
        val parts = tag.substringBefore('-').split('.').map { it.toIntOrNull() ?: 0 }
        val major = parts.getOrElse(0) { 0 }.toLong()
        val minor = parts.getOrElse(1) { 0 }.toLong()
        val patch = parts.getOrElse(2) { 0 }.toLong()
        return major * 10_000L + minor * 100L + patch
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
        private const val OTA_DIR_NAME = "ota_updates"
        private const val PREFS_NAME = "nexora_ota_prefs"
        private const val KEY_AUTO_CHECK = "auto_check_updates"
        private const val KEY_CHANNEL = "update_channel"
        private const val KEY_LAST_CHECKED = "last_checked_at"
        private const val KEY_DISMISSED_VERSION = "dismissed_version_code"
        private const val STORAGE_SAFETY_RESERVE_BYTES = 32L * 1024L * 1024L
        private const val STALE_MAX_AGE_MS = 7L * 24L * 60L * 60L * 1000L
        private const val MAX_REDIRECTS = 5
        private val ALLOWED_HOSTS = setOf(
            "api.github.com",
            "github.com",
            "objects.githubusercontent.com",
            "release-assets.githubusercontent.com",
        )
    }
}
`,
  },
];
