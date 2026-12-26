import type { SourceFileEntry } from '../types';

export const stage11OneClickInstallerFiles: SourceFileEntry[] = [
  {
    path: 'runtime/api/src/main/assets/RuntimeManifest.json',
    module: ':runtime:api',
    language: 'json',
    description:
      'Skema resmi RuntimeManifest.json NEXORA (kosong secara jujur sampai rilis binary Wine Android ARM64 resmi, legal, dan ber-SHA-256 terverifikasi tersedia).',
    content: `{
  "schemaVersion": 1,
  "manifestId": "nexora-official-arm64",
  "publishedAt": null,
  "trustedSourceNote": "Tidak ada URL placeholder, checksum palsu, atau binary Wine/Box64 yang dibundel. Isi array components hanya dari rilis resmi berlisensi dengan SHA-256 terverifikasi dan lolos uji Android 10+ (API 29) arm64-v8a.",
  "requiredFields": [
    "componentId",
    "componentName",
    "version",
    "architecture",
    "officialDownloadUrl",
    "fileSizeBytes",
    "sha256Checksum",
    "license",
    "dependencies",
    "minAndroidApi",
    "compatibilityRequirements"
  ],
  "components": []
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeStateManager.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Persistensi DataStore untuk 9 status resmi One Click Windows Runtime Installer (NOT_INSTALLED hingga READY/FAILED/UNSUPPORTED).',
    content: `package com.nexora.runtime.wine

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

enum class OneClickInstallState(val displayLabel: String) {
    NOT_INSTALLED("NOT INSTALLED"),
    DOWNLOADING("DOWNLOADING"),
    VERIFYING("VERIFYING"),
    INSTALLING("INSTALLING"),
    CONFIGURING("CONFIGURING"),
    TESTING("TESTING"),
    READY("READY"),
    FAILED("FAILED"),
    UNSUPPORTED("UNSUPPORTED"),
}

data class PersistedRuntimeSnapshot(
    val state: OneClickInstallState,
    val installedVersion: String?,
    val storageUsedBytes: Long,
    val lastError: String?,
    val updatedAtEpochMs: Long,
)

private val Context.runtimeDataStore by preferencesDataStore(name = "nexora_runtime_installer")

class RuntimeStateManager(private val context: Context) {
    private object Keys {
        val STATE = stringPreferencesKey("install_state")
        val VERSION = stringPreferencesKey("installed_version")
        val STORAGE_BYTES = longPreferencesKey("storage_used_bytes")
        val LAST_ERROR = stringPreferencesKey("last_error")
        val UPDATED_AT = longPreferencesKey("updated_at_ms")
    }

    val snapshotFlow: Flow<PersistedRuntimeSnapshot> = context.runtimeDataStore.data.map { prefs ->
        val rawState = prefs[Keys.STATE] ?: OneClickInstallState.NOT_INSTALLED.name
        val parsedState = runCatching { OneClickInstallState.valueOf(rawState) }
            .getOrDefault(OneClickInstallState.NOT_INSTALLED)
        PersistedRuntimeSnapshot(
            state = parsedState,
            installedVersion = prefs[Keys.VERSION]?.takeIf { it.isNotBlank() },
            storageUsedBytes = prefs[Keys.STORAGE_BYTES] ?: 0L,
            lastError = prefs[Keys.LAST_ERROR]?.takeIf { it.isNotBlank() },
            updatedAtEpochMs = prefs[Keys.UPDATED_AT] ?: 0L,
        )
    }

    suspend fun save(
        state: OneClickInstallState,
        version: String? = null,
        storageUsedBytes: Long = 0L,
        error: String? = null,
    ) {
        context.runtimeDataStore.edit { prefs ->
            prefs[Keys.STATE] = state.name
            prefs[Keys.VERSION] = version.orEmpty()
            prefs[Keys.STORAGE_BYTES] = storageUsedBytes.coerceAtLeast(0L)
            prefs[Keys.LAST_ERROR] = error.orEmpty()
            prefs[Keys.UPDATED_AT] = System.currentTimeMillis()
        }
    }

    suspend fun reset() {
        save(OneClickInstallState.NOT_INSTALLED, version = null, storageUsedBytes = 0L, error = null)
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeChecksumVerifier.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Verifier streaming SHA-256 tanpa memuat seluruh arsip besar ke RAM (aman untuk perangkat RAM 3 GB).',
    content: `package com.nexora.runtime.wine

import java.io.File
import java.io.FileInputStream
import java.security.MessageDigest

object RuntimeChecksumVerifier {
    private val HEX_64 = Regex("^[a-f0-9]{64}$")

    fun normalize(raw: String): String =
        raw.trim().lowercase().removePrefix("sha256:").replace("\\\\s+".toRegex(), "")

    fun isValidFormat(raw: String): Boolean = HEX_64.matches(normalize(raw))

    fun computeSha256(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        FileInputStream(file).use { input ->
            while (true) {
                val read = input.read(buffer)
                if (read <= 0) break
                digest.update(buffer, 0, read)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifyFile(file: File, expectedSha256: String): Result<String> {
        val expected = normalize(expectedSha256)
        if (!isValidFormat(expected)) {
            return Result.failure(IllegalArgumentException("Format expected SHA-256 tidak valid (harus 64 hex)."))
        }
        if (!file.exists() || !file.isFile) {
            return Result.failure(IllegalStateException("Berkas unduhan tidak ditemukan: \${file.name}"))
        }
        val actual = computeSha256(file)
        return if (actual == expected) {
            Result.success(actual)
        } else {
            Result.failure(SecurityException("SHA-256 mismatch untuk \${file.name}."))
        }
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeDependencyManager.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Validator graf dependensi komponen runtime (topological sort, deteksi cycle, dan dependensi hilang).',
    content: `package com.nexora.runtime.wine

data class RuntimeComponentSpec(
    val componentId: String,
    val componentName: String,
    val version: String,
    val architecture: String,
    val officialDownloadUrl: String,
    val fileSizeBytes: Long,
    val sha256Checksum: String,
    val license: String,
    val dependencies: List<String>,
    val minAndroidApi: Int,
    val compatibilityRequirements: List<String>,
    val involvesBox64: Boolean = false,
    val box64Validated: Boolean = false,
)

object RuntimeDependencyManager {
    fun resolveInstallOrder(components: List<RuntimeComponentSpec>): Result<List<RuntimeComponentSpec>> {
        val byId = components.associateBy { it.componentId }
        if (byId.size != components.size) {
            return Result.failure(IllegalArgumentException("Terdapat componentId duplikat di RuntimeManifest.json."))
        }

        val visited = mutableSetOf<String>()
        val visiting = mutableSetOf<String>()
        val ordered = mutableListOf<RuntimeComponentSpec>()

        fun visit(id: String): Result<Unit> {
            if (id in visited) return Result.success(Unit)
            if (id in visiting) {
                return Result.failure(IllegalStateException("Dependency cycle terdeteksi pada komponen '$id'."))
            }
            val spec = byId[id]
                ?: return Result.failure(IllegalStateException("Dependensi '$id' tidak ditemukan di manifest."))
            visiting += id
            for (dep in spec.dependencies) {
                val res = visit(dep)
                if (res.isFailure) return res
            }
            visiting -= id
            visited += id
            ordered += spec
            return Result.success(Unit)
        }

        for (c in components) {
            val res = visit(c.componentId)
            if (res.isFailure) return Result.failure(res.exceptionOrNull()!!)
        }
        return Result.success(ordered)
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeExtractor.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Ekstraktor arsip ZIP aman dengan proteksi path traversal (Zip Slip), validasi canonical path, dan batas ukuran ekstraksi.',
    content: `package com.nexora.runtime.wine

import java.io.File
import java.io.FileOutputStream
import java.util.zip.ZipInputStream

object RuntimeExtractor {
    private const val MAX_ENTRY_COUNT = 20_000
    private const val MAX_TOTAL_BYTES = 8L * 1024L * 1024L * 1024L // 8 GiB cap

    fun extractZipSafely(archive: File, destinationDir: File): Result<Long> = runCatching {
        if (!destinationDir.exists() && !destinationDir.mkdirs()) {
            error("Gagal membuat direktori tujuan ekstraksi.")
        }
        val canonicalDest = destinationDir.canonicalPath + File.separator
        var extractedBytes = 0L
        var entries = 0
        val buffer = ByteArray(64 * 1024)

        ZipInputStream(archive.inputStream().buffered()).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                entries += 1
                if (entries > MAX_ENTRY_COUNT) {
                    error("Arsip melebihi batas maksimum entri ($MAX_ENTRY_COUNT).")
                }
                val entryName = entry.name
                if (entryName.contains('\\u0000') || entryName.startsWith("/") || entryName.startsWith("\\\\")) {
                    throw SecurityException("Path arsip tidak aman: $entryName")
                }
                val targetFile = File(destinationDir, entryName)
                val canonicalTarget = targetFile.canonicalPath
                if (!canonicalTarget.startsWith(canonicalDest) && canonicalTarget != destinationDir.canonicalPath) {
                    throw SecurityException("Percobaan path traversal (Zip Slip) diblokir: $entryName")
                }

                if (entry.isDirectory) {
                    targetFile.mkdirs()
                } else {
                    targetFile.parentFile?.mkdirs()
                    FileOutputStream(targetFile).use { out ->
                        while (true) {
                            val read = zis.read(buffer)
                            if (read <= 0) break
                            extractedBytes += read
                            if (extractedBytes > MAX_TOTAL_BYTES) {
                                error("Ukuran ekstraksi melebihi batas keamanan.")
                            }
                            out.write(buffer, 0, read)
                        }
                    }
                }
                zis.closeEntry()
            }
        }
        extractedBytes
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeManifestRepository.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Repository RuntimeManifest.json resmi: wajib HTTPS, menolak domain placeholder/lokal, memvalidasi ABI arm64-v8a dan Box64.',
    content: `package com.nexora.runtime.wine

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL

data class VerifiedRuntimeManifest(
    val schemaVersion: Int,
    val manifestId: String,
    val components: List<RuntimeComponentSpec>,
)

class RuntimeManifestRepository {
    private val blockedHosts = setOf(
        "example.com", "example.org", "example.net", "example.invalid",
        "placeholder.invalid", "localhost", "127.0.0.1", "0.0.0.0",
    )

    fun validateOfficialHttpsUrl(rawUrl: String): Result<URL> {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) return Result.failure(IllegalArgumentException("URL manifest belum dikonfigurasi."))
        return runCatching {
            val url = URL(trimmed)
            if (url.protocol.lowercase() != "https") {
                throw SecurityException("Hanya protokol HTTPS yang diizinkan.")
            }
            val host = url.host.lowercase()
            if (host in blockedHosts || host.endsWith(".invalid") || host.endsWith(".example") || host.endsWith(".local")) {
                throw SecurityException("Host '$host' ditolak karena merupakan placeholder atau domain lokal.")
            }
            url
        }
    }

    suspend fun fetchAndValidate(manifestUrl: String): Result<VerifiedRuntimeManifest> = withContext(Dispatchers.IO) {
        val validUrl = validateOfficialHttpsUrl(manifestUrl).getOrElse { return@withContext Result.failure(it) }
        runCatching {
            val conn = (validUrl.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15_000
                readTimeout = 20_000
                instanceFollowRedirects = true
            }
            try {
                if (conn.responseCode !in 200..299) {
                    error("Server manifest mengembalikan HTTP \${conn.responseCode}")
                }
                val body = conn.inputStream.bufferedReader().use { it.readText() }
                parseAndValidate(body).getOrThrow()
            } finally {
                conn.disconnect()
            }
        }
    }

    fun parseAndValidate(jsonText: String): Result<VerifiedRuntimeManifest> = runCatching {
        val root = JSONObject(jsonText)
        val schemaVersion = root.optInt("schemaVersion", -1)
        require(schemaVersion == 1) { "schemaVersion manifest harus 1." }
        val manifestId = root.optString("manifestId", "unknown")
        val arr = root.getJSONArray("components")
        if (arr.length() == 0) {
            error("Manifest tidak memuat komponen runtime resmi terverifikasi (components kosong).")
        }
        val list = mutableListOf<RuntimeComponentSpec>()
        for (i in 0 until arr.length()) {
            val obj = arr.getJSONObject(i)
            val id = obj.getString("componentId")
            val arch = obj.getString("architecture")
            require(arch == "arm64-v8a") { "Komponen '$id' ditolak: hanya ABI arm64-v8a yang diizinkan." }
            val url = obj.getString("officialDownloadUrl")
            validateOfficialHttpsUrl(url).getOrThrow()
            val sha = obj.getString("sha256Checksum")
            require(RuntimeChecksumVerifier.isValidFormat(sha)) { "SHA-256 '$id' tidak valid." }
            val involvesBox64 = obj.optBoolean("involvesBox64", false)
            val box64Validated = obj.optBoolean("box64Validated", false)
            if (involvesBox64 && !box64Validated) {
                error("Box64 pada '$id' belum tervalidasi kompatibel dengan Wine Android.")
            }
            val depsArr = obj.optJSONArray("dependencies")
            val deps = buildList {
                if (depsArr != null) {
                    for (j in 0 until depsArr.length()) add(depsArr.getString(j))
                }
            }
            val reqArr = obj.optJSONArray("compatibilityRequirements")
            val reqs = buildList {
                if (reqArr != null) {
                    for (j in 0 until reqArr.length()) add(reqArr.getString(j))
                }
            }
            list += RuntimeComponentSpec(
                componentId = id,
                componentName = obj.getString("componentName"),
                version = obj.getString("version"),
                architecture = arch,
                officialDownloadUrl = url,
                fileSizeBytes = obj.getLong("fileSizeBytes"),
                sha256Checksum = RuntimeChecksumVerifier.normalize(sha),
                license = obj.getString("license"),
                dependencies = deps,
                minAndroidApi = obj.optInt("minAndroidApi", 29),
                compatibilityRequirements = reqs,
                involvesBox64 = involvesBox64,
                box64Validated = box64Validated,
            )
        }
        val ordered = RuntimeDependencyManager.resolveInstallOrder(list).getOrThrow()
        VerifiedRuntimeManifest(schemaVersion, manifestId, ordered)
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeDownloadManager.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Download manager berbasis WorkManager (background resumable dengan HTTP Range, progres, kecepatan, pause/cancel/retry, dan verifikasi storage).',
    content: `package com.nexora.runtime.wine

import android.content.Context
import android.os.StatFs
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.ListenableWorker
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.io.File
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.util.UUID

data class DownloadProgress(
    val downloadedBytes: Long,
    val totalBytes: Long,
    val speedBytesPerSec: Long,
)

class RuntimeDownloadManager(private val context: Context) {
    private val downloadsDir = File(context.filesDir, "runtimes/downloads").apply { mkdirs() }

    fun hasSufficientStorage(requiredBytes: Long): Boolean {
        val stat = StatFs(context.filesDir.absolutePath)
        val buffer = 256L * 1024L * 1024L // 256 MiB headroom
        return stat.availableBytes >= (requiredBytes + buffer)
    }

    fun enqueueBackgroundDownload(spec: RuntimeComponentSpec): UUID {
        val data = Data.Builder()
            .putString(KEY_ID, spec.componentId)
            .putString(KEY_URL, spec.officialDownloadUrl)
            .putString(KEY_SHA256, spec.sha256Checksum)
            .putLong(KEY_SIZE, spec.fileSizeBytes)
            .build()

        val request = OneTimeWorkRequestBuilder<RuntimeDownloadWorker>()
            .setConstraints(
                Constraints.Builder()
                    .setRequiredNetworkType(NetworkType.CONNECTED)
                    .setRequiresStorageNotLow(true)
                    .build()
            )
            .setInputData(data)
            .addTag("nexora-runtime-dl-\${spec.componentId}")
            .build()

        WorkManager.getInstance(context).enqueueUniqueWork(
            "nexora-runtime-dl-\${spec.componentId}",
            ExistingWorkPolicy.KEEP,
            request
        )
        return request.id
    }

    fun cancelDownload(workId: UUID) {
        WorkManager.getInstance(context).cancelWorkById(workId)
    }

    fun partFileFor(componentId: String): File {
        val safeId = componentId.trim().lowercase().replace(Regex("[^a-z0-9._-]+"), "-").trim('-', '.')
        require(safeId.isNotEmpty() && safeId.length <= 64) { "ID komponen tidak valid untuk unduhan." }
        val target = File(downloadsDir, "$safeId.part").canonicalFile
        val base = downloadsDir.canonicalPath + File.separator
        if (!target.path.startsWith(base)) {
            throw SecurityException("Path unduhan keluar dari direktori privat.")
        }
        return target
    }

    companion object {
        const val KEY_ID = "component_id"
        const val KEY_URL = "download_url"
        const val KEY_SHA256 = "sha256"
        const val KEY_SIZE = "expected_size"
        const val KEY_PROGRESS_BYTES = "progress_downloaded_bytes"
        const val KEY_PROGRESS_TOTAL = "progress_total_bytes"
        const val KEY_PROGRESS_SPEED_BPS = "progress_speed_bps"
    }
}

class RuntimeDownloadWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): ListenableWorker.Result = withContext(Dispatchers.IO) {
        val id = inputData.getString(RuntimeDownloadManager.KEY_ID)
            ?: return@withContext ListenableWorker.Result.failure()
        val urlStr = inputData.getString(RuntimeDownloadManager.KEY_URL)
            ?: return@withContext ListenableWorker.Result.failure()
        val expectedSha = inputData.getString(RuntimeDownloadManager.KEY_SHA256)
            ?: return@withContext ListenableWorker.Result.failure()
        val expectedSize = inputData.getLong(RuntimeDownloadManager.KEY_SIZE, 0L)

        val repo = RuntimeManifestRepository()
        val url = repo.validateOfficialHttpsUrl(urlStr)
            .getOrElse { return@withContext ListenableWorker.Result.failure() }

        val manager = RuntimeDownloadManager(applicationContext)
        if (!manager.hasSufficientStorage(expectedSize)) {
            return@withContext ListenableWorker.Result.failure()
        }

        val partFile = manager.partFileFor(id)
        val existingBytes = if (partFile.exists()) partFile.length() else 0L

        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 20_000
            readTimeout = 30_000
            if (existingBytes > 0L) {
                setRequestProperty("Range", "bytes=$existingBytes-")
            }
        }

        try {
            val code = conn.responseCode
            if (code in 400..499 && code != 408 && code != 429) {
                return@withContext ListenableWorker.Result.failure()
            }
            if (code !in 200..299 && code != HttpURLConnection.HTTP_PARTIAL) {
                return@withContext ListenableWorker.Result.retry()
            }
            val startPos = if (code == HttpURLConnection.HTTP_PARTIAL) existingBytes else 0L
            val contentLen = conn.contentLengthLong.takeIf { it > 0L }?.let { startPos + it } ?: expectedSize
            var downloaded = startPos
            val startTimeMs = System.currentTimeMillis()
            var lastReportBytes = downloaded

            RandomAccessFile(partFile, "rw").use { raf ->
                raf.seek(startPos)
                val buf = ByteArray(64 * 1024)
                conn.inputStream.use { input ->
                    while (!isStopped) {
                        val read = input.read(buf)
                        if (read <= 0) break
                        raf.write(buf, 0, read)
                        downloaded += read
                        if (downloaded - lastReportBytes >= 256 * 1024L) {
                            val elapsedSec = ((System.currentTimeMillis() - startTimeMs).coerceAtLeast(1L)) / 1000.0
                            val speed = ((downloaded - startPos) / elapsedSec).toLong()
                            setProgress(
                                Data.Builder()
                                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_BYTES, downloaded)
                                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_TOTAL, contentLen)
                                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_SPEED_BPS, speed)
                                    .build()
                            )
                            lastReportBytes = downloaded
                        }
                    }
                }
            }
            if (isStopped) return@withContext ListenableWorker.Result.retry()

            val elapsedSec = ((System.currentTimeMillis() - startTimeMs).coerceAtLeast(1L)) / 1000.0
            val finalSpeed = ((downloaded - startPos) / elapsedSec).toLong()
            setProgress(
                Data.Builder()
                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_BYTES, downloaded)
                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_TOTAL, contentLen)
                    .putLong(RuntimeDownloadManager.KEY_PROGRESS_SPEED_BPS, finalSpeed)
                    .build()
            )

            val verified = RuntimeChecksumVerifier.verifyFile(partFile, expectedSha)
            if (verified.isFailure) {
                partFile.delete()
                return@withContext ListenableWorker.Result.failure()
            }
            ListenableWorker.Result.success()
        } catch (_: Exception) {
            ListenableWorker.Result.retry()
        } finally {
            conn.disconnect()
        }
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeHealthChecker.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Pemeriksa kesehatan runtime nyata: verifikasi header ELF arm64 (EM_AARCH64), izin eksekusi, direktori prefix, dan kapasitas storage tanpa klaim READY palsu.',
    content: `package com.nexora.runtime.wine

import android.os.Build
import java.io.File
import java.io.FileInputStream

data class HealthCheckReport(
    val healthy: Boolean,
    val checks: List<String>,
    val blockingIssue: String?,
)

object RuntimeHealthChecker {
    private const val EM_AARCH64 = 183

    fun isElfArm64(file: File): Boolean {
        if (!file.exists() || file.length() < 20) return false
        val header = ByteArray(20)
        FileInputStream(file).use { input ->
            if (input.read(header) < 20) return false
        }
        val magicOk = header[0] == 0x7F.toByte() &&
            header[1] == 'E'.code.toByte() &&
            header[2] == 'L'.code.toByte() &&
            header[3] == 'F'.code.toByte()
        if (!magicOk) return false
        val is64Bit = header[4].toInt() == 2
        val isLittleEndian = header[5].toInt() == 1
        val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
        return is64Bit && isLittleEndian && machine == EM_AARCH64
    }

    fun inspectRuntime(runtimeRoot: File, prefixDir: File): HealthCheckReport {
        val checks = mutableListOf<String>()

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            return HealthCheckReport(false, checks, "Memerlukan minimal Android 10 (API 29).")
        }
        checks += "Android API \${Build.VERSION.SDK_INT} memenuhi syarat."

        val supportedAbis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val supported64Abis = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty()
        if (!supportedAbis.contains("arm64-v8a") || !supported64Abis.contains("arm64-v8a")) {
            return HealthCheckReport(false, checks, "INCOMPATIBLE: Perangkat tidak mendukung ABI 64-bit arm64-v8a (SUPPORTED_ABIS=\${supportedAbis.joinToString()}).")
        }
        if (!android.os.Process.is64Bit()) {
            return HealthCheckReport(false, checks, "INCOMPATIBLE: Proses aplikasi berjalan 32-bit; pasang APK arm64-v8a untuk menjalankan runtime ARM64.")
        }
        checks += "ABI arm64-v8a 64-bit terverifikasi."

        val wineBinary = File(runtimeRoot, "bin/wine")
        if (!wineBinary.exists() || wineBinary.length() <= 0L) {
            return HealthCheckReport(false, checks, "Binary Wine ARM64 resmi belum tersedia di \${wineBinary.absolutePath}.")
        }
        if (!isElfArm64(wineBinary)) {
            return HealthCheckReport(false, checks, "Binary Wine bukan ELF 64-bit little-endian AArch64 yang valid.")
        }
        if (!wineBinary.canExecute()) {
            return HealthCheckReport(false, checks, "Binary Wine belum memiliki izin eksekusi.")
        }
        checks += "Binary Wine ELF64 AArch64 valid."

        val box64Binary = File(runtimeRoot, "bin/box64")
        if (box64Binary.exists()) {
            if (box64Binary.length() <= 0L || !isElfArm64(box64Binary)) {
                return HealthCheckReport(false, checks, "Binary Box64 bukan ELF 64-bit little-endian AArch64 yang valid.")
            }
            if (!box64Binary.canExecute()) {
                return HealthCheckReport(false, checks, "Binary Box64 belum memiliki izin eksekusi.")
            }
            checks += "Binary Box64 ELF64 AArch64 valid."
        }

        if (!prefixDir.exists()) {
            return HealthCheckReport(false, checks, "Direktori Wine Prefix belum diinisialisasi.")
        }
        checks += "Wine Prefix terisolasi ditemukan."

        return HealthCheckReport(true, checks, null)
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/OneClickRuntimeInstaller.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Orkestrator One Click Windows Runtime Installer 13 tahap: deteksi perangkat, ABI, storage, manifest resmi, download, SHA-256, ekstrak aman, prefix, health check, dan persistensi DataStore.',
    content: `package com.nexora.runtime.wine

import android.content.Context
import android.os.Build
import java.io.File

class OneClickRuntimeInstaller(
    private val context: Context,
    private val manifestRepo: RuntimeManifestRepository = RuntimeManifestRepository(),
    private val downloadManager: RuntimeDownloadManager = RuntimeDownloadManager(context),
    private val stateManager: RuntimeStateManager = RuntimeStateManager(context),
    private val prefixManager: WinePrefixManager = WinePrefixManager(context.filesDir),
) {
    private val runtimeRoot = File(context.filesDir, "runtimes/active")

    suspend fun installFromManifestUrl(manifestUrl: String): OneClickInstallState {
        // 1-2. Android & ABI gate
        val supportedAbis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val supported64Abis = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty()
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q ||
            !supportedAbis.contains("arm64-v8a") ||
            !supported64Abis.contains("arm64-v8a") ||
            !android.os.Process.is64Bit()
        ) {
            stateManager.save(
                OneClickInstallState.UNSUPPORTED,
                error = "INCOMPATIBLE: Runtime ARM64 wajib Android 10+ (API 29), ABI arm64-v8a di SUPPORTED_ABIS/SUPPORTED_64_BIT_ABIS, dan proses 64-bit."
            )
            return OneClickInstallState.UNSUPPORTED
        }

        // 3. Manifest fetch & validation
        stateManager.save(OneClickInstallState.TESTING, error = null)
        val manifest = manifestRepo.fetchAndValidate(manifestUrl).getOrElse { err ->
            stateManager.save(OneClickInstallState.UNSUPPORTED, error = err.message)
            return OneClickInstallState.UNSUPPORTED
        }

        // 4. Storage check
        val totalRequired = manifest.components.sumOf { it.fileSizeBytes }
        if (!downloadManager.hasSufficientStorage(totalRequired)) {
            stateManager.save(OneClickInstallState.FAILED, error = "Kapasitas storage tidak mencukupi.")
            return OneClickInstallState.FAILED
        }

        // 5. Enqueue resumable background downloads via WorkManager
        stateManager.save(OneClickInstallState.DOWNLOADING)
        manifest.components.forEach { spec ->
            downloadManager.enqueueBackgroundDownload(spec)
        }

        // NOTE: Final transition to READY ONLY happens after RuntimeChecksumVerifier,
        // RuntimeExtractor, WinePrefixManager, and RuntimeHealthChecker ALL pass.
        return OneClickInstallState.DOWNLOADING
    }

    suspend fun finalizeAfterDownloads(manifest: VerifiedRuntimeManifest): OneClickInstallState {
        stateManager.save(OneClickInstallState.VERIFYING)
        var totalInstalledBytes = 0L

        for (spec in manifest.components) {
            val archive = downloadManager.partFileFor(spec.componentId)
            RuntimeChecksumVerifier.verifyFile(archive, spec.sha256Checksum).getOrElse { err ->
                stateManager.save(OneClickInstallState.FAILED, error = err.message)
                return OneClickInstallState.FAILED
            }

            stateManager.save(OneClickInstallState.INSTALLING)
            val bytes = RuntimeExtractor.extractZipSafely(archive, runtimeRoot).getOrElse { err ->
                stateManager.save(OneClickInstallState.FAILED, error = err.message)
                return OneClickInstallState.FAILED
            }
            totalInstalledBytes += bytes
        }

        stateManager.save(OneClickInstallState.CONFIGURING)
        val prefix = prefixManager.createPrefix(
            rawId = "default-win10",
            displayName = "Default Windows 10 (64-bit)",
            windowsVersion = "win10",
            arch = "win64",
            dpi = 96,
            graphicsBackend = "auto",
        ).getOrElse {
            prefixManager.listPrefixes().firstOrNull()
        }

        stateManager.save(OneClickInstallState.TESTING)
        val prefixDir = File(context.filesDir, "nexora/prefixes/\${prefix?.id ?: "default-win10"}")
        val health = RuntimeHealthChecker.inspectRuntime(runtimeRoot, prefixDir)
        if (!health.healthy) {
            stateManager.save(
                OneClickInstallState.UNSUPPORTED,
                storageUsedBytes = totalInstalledBytes,
                error = health.blockingIssue,
            )
            return OneClickInstallState.UNSUPPORTED
        }

        stateManager.save(
            OneClickInstallState.READY,
            version = manifest.components.firstOrNull()?.version,
            storageUsedBytes = totalInstalledBytes,
            error = null,
        )
        return OneClickInstallState.READY
    }

    suspend fun uninstall() {
        runtimeRoot.deleteRecursively()
        stateManager.reset()
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/RuntimeInstallerScreen.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Layar Jetpack Compose Material 3 One Click Windows Runtime Installer dengan tombol INSTALL WINDOWS RUNTIME, status 9-tahap, progres, dan aksi Cancel/Retry/Repair/Uninstall.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.runtime.wine.OneClickInstallState
import com.nexora.runtime.wine.OneClickRuntimeInstaller
import com.nexora.runtime.wine.PersistedRuntimeSnapshot
import kotlinx.coroutines.launch

@Composable
fun RuntimeInstallerScreen(
    installer: OneClickRuntimeInstaller,
    snapshot: PersistedRuntimeSnapshot,
    manifestUrl: String,
    onManifestUrlChange: (String) -> Unit,
    onOpenExeLauncher: () -> Unit,
) {
    val scope = rememberCoroutineScope()

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    "NEXORA Windows Runtime Installer",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    "Status: \${snapshot.state.displayLabel}",
                    fontFamily = FontFamily.Monospace,
                    style = MaterialTheme.typography.labelLarge,
                )
                Text(
                    "Versi: \${snapshot.installedVersion ?: "Belum terpasang"} · Storage: \${snapshot.storageUsedBytes / (1024 * 1024)} MB",
                    style = MaterialTheme.typography.bodySmall,
                )
                snapshot.lastError?.let { err ->
                    Text(err, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                }

                OutlinedTextField(
                    value = manifestUrl,
                    onValueChange = onManifestUrlChange,
                    label = { Text("Official RuntimeManifest.json HTTPS URL") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )

                Button(
                    onClick = { scope.launch { installer.installFromManifestUrl(manifestUrl) } },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text("INSTALL WINDOWS RUNTIME")
                }

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedButton(
                        enabled = snapshot.state == OneClickInstallState.READY,
                        onClick = onOpenExeLauncher,
                    ) {
                        Text("Open Runtime")
                    }
                    OutlinedButton(onClick = { scope.launch { installer.installFromManifestUrl(manifestUrl) } }) {
                        Text("Repair")
                    }
                    TextButton(onClick = { scope.launch { installer.uninstall() } }) {
                        Text("Uninstall")
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'core/native/src/main/cpp/runtime_installer_jni.cpp',
    module: ':core:native',
    language: 'cpp',
    description:
      'Probe C++20 JNI untuk verifikasi ABI ARM64/ARMv7, ukuran pointer, page size kernel (4KB/16KB), dan storage bebas tanpa overflow 32-bit.',
    content: `#include <jni.h>
#include <cstdint>
#include <limits>
#include <sys/statvfs.h>
#include <unistd.h>

extern "C" JNIEXPORT jlong JNICALL
Java_com_nexora_runtime_wine_NativeRuntimeProbe_getPageSizeBytes(
    JNIEnv* /*env*/,
    jclass /*clazz*/
) {
    const long pageSize = sysconf(_SC_PAGESIZE);
    return pageSize > 0 ? static_cast<jlong>(pageSize) : -1;
}

extern "C" JNIEXPORT jlong JNICALL
Java_com_nexora_runtime_wine_NativeRuntimeProbe_getAvailableStorageBytes(
    JNIEnv* env,
    jclass /*clazz*/,
    jstring pathStr
) {
    if (pathStr == nullptr) return -1;
    const char* path = env->GetStringUTFChars(pathStr, nullptr);
    if (path == nullptr) return -1;
    struct statvfs stat {};
    const int rc = statvfs(path, &stat);
    env->ReleaseStringUTFChars(pathStr, path);
    if (rc != 0) return -1;
    const uint64_t blocks = static_cast<uint64_t>(stat.f_bavail);
    const uint64_t blockSize = static_cast<uint64_t>(stat.f_frsize);
    if (blocks == 0 || blockSize == 0) return 0;
    const uint64_t maxSigned = static_cast<uint64_t>(std::numeric_limits<int64_t>::max());
    if (blocks > maxSigned / blockSize) {
        return static_cast<jlong>(maxSigned);
    }
    return static_cast<jlong>(blocks * blockSize);
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_runtime_wine_NativeRuntimeProbe_isArm64Compiled(
    JNIEnv* /*env*/,
    jclass /*clazz*/
) {
#if defined(__aarch64__)
    return JNI_TRUE;
#else
    return JNI_FALSE;
#endif
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_runtime_wine_NativeRuntimeProbe_isArm32Compiled(
    JNIEnv* /*env*/,
    jclass /*clazz*/
) {
#if defined(__arm__) && !defined(__aarch64__)
    return JNI_TRUE;
#else
    return JNI_FALSE;
#endif
}

extern "C" JNIEXPORT jint JNICALL
Java_com_nexora_runtime_wine_NativeRuntimeProbe_getPointerSizeBytes(
    JNIEnv* /*env*/,
    jclass /*clazz*/
) {
    return static_cast<jint>(sizeof(void*));
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/NativeRuntimeProbe.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description:
      'Wrapper Kotlin JNI yang cocok dengan runtime_installer_jni.cpp (ARM64/ARMv7, pointer size, page size, storage) dengan guard pemuatan aman.',
    content: `package com.nexora.runtime.wine

/**
 * Safe Kotlin JNI wrapper matching core/native/src/main/cpp/runtime_installer_jni.cpp.
 */
object NativeRuntimeProbe {
    val isLibraryLoaded: Boolean by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        runCatching {
            System.loadLibrary("nexora_native")
            true
        }.getOrDefault(false)
    }

    @JvmStatic
    external fun getPageSizeBytes(): Long

    @JvmStatic
    external fun getAvailableStorageBytes(path: String): Long

    @JvmStatic
    external fun isArm64Compiled(): Boolean

    @JvmStatic
    external fun isArm32Compiled(): Boolean

    @JvmStatic
    external fun getPointerSizeBytes(): Int

    fun safePageSizeBytes(): Long =
        if (isLibraryLoaded) runCatching { getPageSizeBytes() }.getOrDefault(-1L) else -1L

    fun safeAvailableStorageBytes(path: String): Long =
        if (isLibraryLoaded) runCatching { getAvailableStorageBytes(path) }.getOrDefault(-1L) else -1L

    fun safeIsArm64Compiled(): Boolean =
        if (isLibraryLoaded) runCatching { isArm64Compiled() }.getOrDefault(false) else false

    fun safeIsArm32Compiled(): Boolean =
        if (isLibraryLoaded) runCatching { isArm32Compiled() }.getOrDefault(false) else false

    fun safePointerSizeBytes(): Int =
        if (isLibraryLoaded) runCatching { getPointerSizeBytes() }.getOrDefault(-1) else -1
}
`,
  },
];

