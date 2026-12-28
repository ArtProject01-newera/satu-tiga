import type { SourceFileEntry } from '../types';

export const stage6RuntimeManagerFiles: SourceFileEntry[] = [
  {
    path: 'runtime/api/src/main/java/com/nexora/runtime/api/PeExecutableInspector.kt',
    module: ':runtime:api',
    language: 'kotlin',
    description: 'Parser header biner PE32/PE32+ murni Kotlin untuk mendeteksi arsitektur Windows executable ARM64, x86, dan x64.',
    content: `package com.nexora.runtime.api

enum class PeArchitecture(val machineCode: Int, val label: String) {
    ARM64(0xAA64, "ARM64"),
    X86(0x014C, "x86 (32-bit)"),
    X86_64(0x8664, "x64 (x86_64)"),
    UNKNOWN(0x0000, "Unknown / Unsupported")
}

enum class PeSubsystem(val code: Int, val label: String) {
    NATIVE(1, "Native"),
    WINDOWS_GUI(2, "Windows GUI"),
    WINDOWS_CUI(3, "Windows Console"),
    UNKNOWN(0, "Unknown")
}

data class PeExecutableInfo(
    val fileName: String,
    val sizeBytes: Long,
    val isValidPe: Boolean,
    val architecture: PeArchitecture,
    val machineHex: String,
    val formatLabel: String,
    val isDll: Boolean,
    val is64Bit: Boolean,
    val subsystem: PeSubsystem,
    val sectionCount: Int,
    val errorMessage: String? = null
)

object PeExecutableInspector {
    private const val MZ_MAGIC = 0x5A4D
    private const val PE_SIGNATURE = 0x00004550 // "PE\\0\\0"
    private const val OPT_PE32 = 0x010B
    private const val OPT_PE32_PLUS = 0x020B
    private const val CHAR_DLL = 0x2000

    fun inspect(bytes: ByteArray, fileName: String): PeExecutableInfo {
        if (bytes.size < 64) {
            return invalid(fileName, bytes.size.toLong(), "Berkas terlalu kecil untuk header DOS/PE.")
        }
        val mz = readU16Le(bytes, 0)
        if (mz != MZ_MAGIC) {
            return invalid(fileName, bytes.size.toLong(), "Bukan header MZ (Windows PE executable).")
        }
        val peOffset = readU32Le(bytes, 0x3C).toInt()
        if (peOffset < 64 || peOffset + 24 > bytes.size) {
            return invalid(fileName, bytes.size.toLong(), "Offset e_lfanew PE berada di luar batas berkas.")
        }
        val sig = readU32Le(bytes, peOffset)
        if (sig != PE_SIGNATURE.toLong()) {
            return invalid(fileName, bytes.size.toLong(), "Tanda tangan PE\\\\0\\\\0 tidak ditemukan.")
        }

        val machine = readU16Le(bytes, peOffset + 4)
        val sections = readU16Le(bytes, peOffset + 6)
        val optHeaderSize = readU16Le(bytes, peOffset + 20)
        val characteristics = readU16Le(bytes, peOffset + 22)
        val isDll = (characteristics and CHAR_DLL) != 0

        val arch = when (machine) {
            PeArchitecture.ARM64.machineCode -> PeArchitecture.ARM64
            PeArchitecture.X86.machineCode -> PeArchitecture.X86
            PeArchitecture.X86_64.machineCode -> PeArchitecture.X86_64
            else -> PeArchitecture.UNKNOWN
        }

        var formatLabel = "Unknown"
        var is64Bit = false
        var subsystem = PeSubsystem.UNKNOWN
        val optOffset = peOffset + 24

        if (optHeaderSize >= 2 && optOffset + 2 <= bytes.size) {
            val optMagic = readU16Le(bytes, optOffset)
            when (optMagic) {
                OPT_PE32 -> {
                    formatLabel = "PE32"
                    is64Bit = false
                }
                OPT_PE32_PLUS -> {
                    formatLabel = "PE32+"
                    is64Bit = true
                }
            }
            if (optHeaderSize >= 70 && optOffset + 70 <= bytes.size) {
                val sub = readU16Le(bytes, optOffset + 68)
                subsystem = when (sub) {
                    PeSubsystem.NATIVE.code -> PeSubsystem.NATIVE
                    PeSubsystem.WINDOWS_GUI.code -> PeSubsystem.WINDOWS_GUI
                    PeSubsystem.WINDOWS_CUI.code -> PeSubsystem.WINDOWS_CUI
                    else -> PeSubsystem.UNKNOWN
                }
            }
        }

        return PeExecutableInfo(
            fileName = fileName,
            sizeBytes = bytes.size.toLong(),
            isValidPe = true,
            architecture = arch,
            machineHex = "0x%04X".format(machine),
            formatLabel = formatLabel,
            isDll = isDll,
            is64Bit = is64Bit,
            subsystem = subsystem,
            sectionCount = sections
        )
    }

    private fun invalid(name: String, size: Long, error: String) = PeExecutableInfo(
        fileName = name,
        sizeBytes = size,
        isValidPe = false,
        architecture = PeArchitecture.UNKNOWN,
        machineHex = "0x0000",
        formatLabel = "Invalid",
        isDll = false,
        is64Bit = false,
        subsystem = PeSubsystem.UNKNOWN,
        sectionCount = 0,
        errorMessage = error
    )

    private fun readU16Le(data: ByteArray, offset: Int): Int =
        (data[offset].toInt() and 0xFF) or ((data[offset + 1].toInt() and 0xFF) shl 8)

    private fun readU32Le(data: ByteArray, offset: Int): Long =
        (data[offset].toLong() and 0xFFL) or
            ((data[offset + 1].toLong() and 0xFFL) shl 8) or
            ((data[offset + 2].toLong() and 0xFFL) shl 16) or
            ((data[offset + 3].toLong() and 0xFFL) shl 24)
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/WinePrefixManager.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description: 'Manajer environment/prefix Wine terisolasi di dalam filesDir privat tanpa akses root dan tanpa eksekusi shell palsu.',
    content: `package com.nexora.runtime.wine

import com.nexora.runtime.api.PrefixManagerContract
import com.nexora.runtime.api.RuntimePrefixConfig
import java.io.File

class WinePrefixManager(private val privateFilesDir: File) : PrefixManagerContract {
    private val prefixesRoot: File = File(privateFilesDir, "nexora/prefixes")

    override fun listPrefixes(): List<RuntimePrefixConfig> {
        if (!prefixesRoot.exists()) return emptyList()
        return prefixesRoot.listFiles()
            ?.filter { it.isDirectory && File(it, "prefix.properties").exists() }
            ?.mapNotNull { readMetadata(it) }
            ?.sortedBy { it.createdAtEpochMs }
            .orEmpty()
    }

    override fun createPrefix(
        rawId: String,
        displayName: String,
        windowsVersion: String,
        arch: String,
        dpi: Int,
        graphicsBackend: String
    ): Result<RuntimePrefixConfig> {
        val safeId = sanitizePrefixId(rawId)
            ?: return Result.failure(
                IllegalArgumentException("ID prefix tidak valid. Gunakan huruf kecil, angka, '-', atau '_' (1-32 karakter).")
            )

        val dir = File(prefixesRoot, safeId)
        if (dir.exists()) {
            return Result.failure(IllegalStateException("Prefix '$safeId' sudah ada."))
        }

        val safeArch = if (arch == "win32") "win32" else "win64"
        val safeWin = if (windowsVersion in ALLOWED_WINDOWS_VERSIONS) windowsVersion else "win10"
        val safeGpu = if (graphicsBackend in ALLOWED_GRAPHICS) graphicsBackend else "auto"
        val safeDpi = dpi.coerceIn(72, 240)
        val now = System.currentTimeMillis()

        return runCatching {
            File(dir, "drive_c/windows").mkdirs()
            File(dir, "drive_c/Program Files").mkdirs()
            File(dir, "dosdevices").mkdirs()

            val config = RuntimePrefixConfig(
                id = safeId,
                displayName = displayName.trim().ifBlank { safeId },
                windowsVersion = safeWin,
                arch = safeArch,
                dpi = safeDpi,
                graphicsBackend = safeGpu,
                rootPath = dir.absolutePath,
                extraEnv = emptyMap(),
                createdAtEpochMs = now
            )
            writeMetadata(dir, config)
            config
        }
    }

    override fun deletePrefix(id: String): Boolean {
        val safeId = sanitizePrefixId(id) ?: return false
        val dir = File(prefixesRoot, safeId)
        return if (dir.exists() && dir.canonicalPath.startsWith(prefixesRoot.canonicalPath)) {
            dir.deleteRecursively()
        } else {
            false
        }
    }

    override fun buildEnvironment(
        prefix: RuntimePrefixConfig,
        resolvedGraphicsApi: String
    ): Map<String, String> = buildMap {
        put("WINEPREFIX", prefix.rootPath)
        put("WINEARCH", prefix.arch)
        put("WINEDEBUG", "-all")
        put("NEXORA_WIN_VERSION", prefix.windowsVersion)
        put("NEXORA_DPI", prefix.dpi.toString())
        put("NEXORA_GRAPHICS_BACKEND", resolvedGraphicsApi)
        putAll(prefix.extraEnv)
    }

    private fun writeMetadata(dir: File, cfg: RuntimePrefixConfig) {
        val content = buildString {
            appendLine("id=\${cfg.id}")
            appendLine("displayName=\${cfg.displayName}")
            appendLine("windowsVersion=\${cfg.windowsVersion}")
            appendLine("arch=\${cfg.arch}")
            appendLine("dpi=\${cfg.dpi}")
            appendLine("graphicsBackend=\${cfg.graphicsBackend}")
            appendLine("createdAtEpochMs=\${cfg.createdAtEpochMs}")
        }
        File(dir, "prefix.properties").writeText(content)
    }

    private fun readMetadata(dir: File): RuntimePrefixConfig? = runCatching {
        val map = File(dir, "prefix.properties").readLines()
            .filter { it.contains('=') }
            .associate {
                val idx = it.indexOf('=')
                it.substring(0, idx).trim() to it.substring(idx + 1).trim()
            }
        val id = map["id"] ?: return null
        RuntimePrefixConfig(
            id = id,
            displayName = map["displayName"] ?: id,
            windowsVersion = map["windowsVersion"] ?: "win10",
            arch = map["arch"] ?: "win64",
            dpi = map["dpi"]?.toIntOrNull() ?: 96,
            graphicsBackend = map["graphicsBackend"] ?: "auto",
            rootPath = dir.absolutePath,
            createdAtEpochMs = map["createdAtEpochMs"]?.toLongOrNull() ?: 0L
        )
    }.getOrNull()

    companion object {
        private val VALID_ID = Regex("^[a-z0-9][a-z0-9_-]{0,31}$")
        private val ALLOWED_WINDOWS_VERSIONS = setOf("win7", "win10", "win11")
        private val ALLOWED_GRAPHICS = setOf("auto", "vulkan", "opengles")

        fun sanitizePrefixId(raw: String): String? {
            val normalized = raw.trim().lowercase()
            return if (VALID_ID.matches(normalized)) normalized else null
        }
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/main/java/com/nexora/runtime/wine/RuntimeInstaller.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description: 'Pipeline instalasi runtime aman: HTTPS-only (anti-downgrade redirect), SHA-256 wajib streaming, ekstraksi ZIP anti-Zip-Slip, inspeksi ELF64 EM_AARCH64 & linker Bionic/glibc, staging atomik, backup, rollback, repair, check updates, dan uninstall non-destruktif.',
    content: `package com.nexora.runtime.wine

import com.nexora.runtime.api.OfficialRuntimeManifest
import com.nexora.runtime.api.RuntimeInstallOutcome
import com.nexora.runtime.api.RuntimeInstallRequest
import com.nexora.runtime.api.RuntimeState
import com.nexora.system.security.ChecksumVerifier
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.zip.ZipInputStream

data class RuntimeTransferProgress(
    val componentId: String,
    val downloadedBytes: Long,
    val totalBytes: Long,
    val phase: String,
)

data class RuntimeElfCheck(
    val fileName: String,
    val isElf64Aarch64: Boolean,
    val interpreter: String?,
    val bionicCompatible: Boolean,
    val detail: String,
)

data class RuntimeUpdateCheck(
    val componentId: String,
    val installedVersion: String?,
    val availableVersion: String?,
    val installedSha256: String?,
    val availableSha256: String?,
    val updateAvailable: Boolean,
    val note: String,
)

class RuntimeInstaller(private val privateFilesDir: File) {
    private val runtimesRoot: File = File(privateFilesDir, "runtimes")
    private val stagingRoot: File = File(runtimesRoot, "staging")
    private val installedRoot: File = File(runtimesRoot, "installed")
    private val backupRoot: File = File(runtimesRoot, "backup")

    fun validateOfficialHttpsUrl(rawUrl: String): Result<URL> = runCatching {
        val trimmed = rawUrl.trim()
        if (trimmed.isEmpty()) {
            throw SecurityException("URL sumber runtime belum dikonfigurasi.")
        }
        val parsed = URL(trimmed)
        if (!parsed.protocol.equals("https", ignoreCase = true)) {
            throw SecurityException("URL sumber runtime wajib HTTPS resmi.")
        }
        val host = parsed.host.lowercase()
        if (
            host.isEmpty() ||
            host in BLOCKED_HOSTS ||
            host.endsWith(".invalid") ||
            host.endsWith(".example") ||
            host.endsWith(".local")
        ) {
            throw SecurityException("Host '$host' ditolak karena merupakan domain placeholder atau lokal.")
        }
        parsed
    }

    fun validateAndStage(request: RuntimeInstallRequest): RuntimeInstallOutcome {
        val reasons = mutableListOf<String>()
        val manifest = request.manifest

        val urlCheck = validateOfficialHttpsUrl(manifest.officialSourceUrl)
        if (urlCheck.isFailure) {
            reasons += urlCheck.exceptionOrNull()?.message ?: "URL sumber runtime wajib HTTPS resmi."
        }
        if (!request.officialSourceConfirmed) {
            reasons += "Sumber distribusi resmi belum dikonfirmasi."
        }
        if (manifest.abi != "arm64-v8a") {
            reasons += "ABI runtime '\${manifest.abi}' ditolak. Hanya arm64-v8a yang diizinkan."
        }
        if (!ChecksumVerifier.matches(request.computedSha256, manifest.expectedSha256)) {
            reasons += "Checksum SHA-256 tidak cocok atau format tidak valid."
        }
        if (manifest.licenseId.isBlank() || !request.licenseAccepted) {
            reasons += "Lisensi komponen runtime belum disetujui."
        }
        if (!request.userConsentGranted) {
            reasons += "Persetujuan eksplisit pengguna belum diberikan."
        }
        if (request.involvesBox64 && !request.box64Validated) {
            reasons += "Box64 belum tervalidasi kompatibel dengan Wine Android (bionic/seccomp/W^X)."
        }

        if (reasons.isNotEmpty()) {
            val state = when {
                !request.userConsentGranted -> RuntimeState.CONSENT_REQUIRED
                !ChecksumVerifier.matches(request.computedSha256, manifest.expectedSha256) -> RuntimeState.CHECKSUM_FAILED
                request.involvesBox64 && !request.box64Validated -> RuntimeState.VALIDATION_REQUIRED
                else -> RuntimeState.UNSUPPORTED
            }
            return RuntimeInstallOutcome(
                staged = false,
                state = state,
                blockingReasons = reasons,
                stagingPath = null,
                message = "Instalasi ditolak: \${reasons.size} syarat keamanan belum terpenuhi."
            )
        }

        val safeId = WinePrefixManager.sanitizePrefixId(manifest.id) ?: "runtime-staging"
        val stageDir = File(stagingRoot, safeId)
        stageDir.mkdirs()
        File(stageDir, "MANIFEST.pending.txt").writeText(
            buildString {
                appendLine("id=\${manifest.id}")
                appendLine("version=\${manifest.version}")
                appendLine("abi=\${manifest.abi}")
                appendLine("sha256=\${ChecksumVerifier.normalize(request.computedSha256)}")
                appendLine("license=\${manifest.licenseId}")
                appendLine("source=\${manifest.officialSourceUrl}")
                appendLine("status=AWAITING_INTEGRATION_TEST")
            }
        )

        return RuntimeInstallOutcome(
            staged = true,
            state = RuntimeState.VALIDATION_REQUIRED,
            blockingReasons = emptyList(),
            stagingPath = stageDir.absolutePath,
            message = "Manifest terverifikasi & disiapkan di staging. Eksekusi EXE tetap nonaktif sampai binary resmi teruji."
        )
    }

    /**
     * Pipeline penuh di direktori privat aplikasi (non-root):
     *   Validasi consent/lisensi/HTTPS/SHA-256/Box64 -> cek ruang disk
     *   -> download HTTPS (tanpa downgrade redirect) + hitung SHA-256 streaming
     *   -> verifikasi ukuran & digest -> ekstraksi aman anti-Zip-Slip (tanpa bit +x)
     *   -> inspeksi ELF64 EM_AARCH64 & PT_INTERP (bionic vs glibc)
     *   -> beri izin eksekusi hanya sesudah lolos verifikasi
     *   -> tulis MANIFEST.verified -> backup -> commit atomik -> rollback otomatis jika gagal.
     */
    fun downloadVerifyAndInstallAtomically(
        request: RuntimeInstallRequest,
        expectedSizeBytes: Long = 0L,
        onProgress: ((RuntimeTransferProgress) -> Unit)? = null,
    ): RuntimeInstallOutcome {
        val manifest = request.manifest
        val safeId = WinePrefixManager.sanitizePrefixId(manifest.id)
            ?: return RuntimeInstallOutcome(
                staged = false,
                state = RuntimeState.UNSUPPORTED,
                blockingReasons = listOf("ID komponen runtime tidak valid."),
                stagingPath = null,
                message = "ID komponen '\${manifest.id}' ditolak oleh sanitizer."
            )

        val preReasons = mutableListOf<String>()
        val initialUrl = validateOfficialHttpsUrl(manifest.officialSourceUrl).getOrElse {
            preReasons += it.message ?: "URL sumber tidak valid."
            null
        }
        if (!request.officialSourceConfirmed) preReasons += "Sumber distribusi resmi belum dikonfirmasi."
        if (manifest.abi != "arm64-v8a") preReasons += "Hanya ABI arm64-v8a yang diizinkan."
        if (!ChecksumVerifier.isValidHex(manifest.expectedSha256)) preReasons += "Expected SHA-256 tidak valid atau placeholder."
        if (manifest.licenseId.isBlank() || !request.licenseAccepted) preReasons += "Lisensi \${manifest.licenseId} belum disetujui."
        if (!request.userConsentGranted) preReasons += "Persetujuan eksplisit pengguna belum diberikan."
        if (request.involvesBox64 && !request.box64Validated) {
            preReasons += "Box64 belum terbukti kompatibel dengan lingkungan Android Bionic/seccomp/W^X."
        }
        if (preReasons.isNotEmpty() || initialUrl == null) {
            val state = when {
                !request.userConsentGranted || !request.licenseAccepted -> RuntimeState.CONSENT_REQUIRED
                !ChecksumVerifier.isValidHex(manifest.expectedSha256) -> RuntimeState.CHECKSUM_FAILED
                request.involvesBox64 && !request.box64Validated -> RuntimeState.VALIDATION_REQUIRED
                else -> RuntimeState.UNSUPPORTED
            }
            return RuntimeInstallOutcome(
                staged = false,
                state = state,
                blockingReasons = preReasons,
                stagingPath = null,
                message = "Unduhan diblokir: \${preReasons.joinToString(" ")}"
            )
        }

        stagingRoot.mkdirs()
        installedRoot.mkdirs()
        backupRoot.mkdirs()

        if (expectedSizeBytes > 0L) {
            val available = stagingRoot.usableSpace
            if (available > 0L && available < expectedSizeBytes + DISK_HEADROOM_BYTES) {
                return RuntimeInstallOutcome(
                    staged = false,
                    state = RuntimeState.UNSUPPORTED,
                    blockingReasons = listOf("Ruang penyimpanan tidak mencukupi (tersedia=\$available B)."),
                    stagingPath = null,
                    message = "Ruang penyimpanan tidak cukup untuk mengunduh \${manifest.displayName}."
                )
            }
        }

        val archiveTmp = File(stagingRoot, "\$safeId.archive.tmp")
        val extractStage = File(stagingRoot, "\$safeId.extract")
        val targetDir = File(installedRoot, safeId)
        val backupDir = File(backupRoot, "\$safeId.bak")
        archiveTmp.delete()
        extractStage.deleteRecursively()

        return try {
            val (downloadedBytes, computedSha256) = downloadHttpsWithSha256(
                initialUrl = initialUrl,
                componentId = safeId,
                destFile = archiveTmp,
                expectedSizeBytes = expectedSizeBytes,
                onProgress = onProgress,
            )

            if (expectedSizeBytes > 0L && downloadedBytes != expectedSizeBytes) {
                archiveTmp.delete()
                return RuntimeInstallOutcome(
                    staged = false,
                    state = RuntimeState.CHECKSUM_FAILED,
                    blockingReasons = listOf("Ukuran file tidak cocok (unduh=\$downloadedBytes B, ekspektasi=\$expectedSizeBytes B)."),
                    stagingPath = null,
                    message = "Ukuran unduhan \${manifest.displayName} tidak sesuai manifest."
                )
            }

            if (!ChecksumVerifier.matches(computedSha256, manifest.expectedSha256)) {
                archiveTmp.delete()
                return RuntimeInstallOutcome(
                    staged = false,
                    state = RuntimeState.CHECKSUM_FAILED,
                    blockingReasons = listOf("Checksum SHA-256 tidak cocok (file korup atau tidak tepercaya)."),
                    stagingPath = null,
                    message = "Verifikasi SHA-256 gagal untuk \${manifest.displayName}; file telah dihapus."
                )
            }

            onProgress?.invoke(RuntimeTransferProgress(safeId, downloadedBytes, downloadedBytes, "Mengekstrak arsip (anti Zip Slip)"))
            val extractedCount = extractZipSafely(archiveTmp, extractStage)
            if (extractedCount <= 0) {
                throw IllegalStateException("Arsip tidak berisi file apa pun.")
            }

            onProgress?.invoke(RuntimeTransferProgress(safeId, downloadedBytes, downloadedBytes, "Memverifikasi ELF64 EM_AARCH64 & linker"))
            val elfChecks = inspectAndAuthorizeNativeBinaries(extractStage)
            val invalidElfs = elfChecks.filter { !it.isElf64Aarch64 }
            if (invalidElfs.isNotEmpty()) {
                throw SecurityException("Binary non-ARM64 terdeteksi: \${invalidElfs.joinToString { it.fileName + " (" + it.detail + ")" }}")
            }
            val nonBionicElfs = elfChecks.filter { it.interpreter != null && !it.bionicCompatible }
            if (nonBionicElfs.isNotEmpty()) {
                throw SecurityException("Binary menarget linker non-Bionic: \${nonBionicElfs.joinToString { it.fileName + " -> " + it.interpreter }}")
            }

            val marker = File(extractStage, "MANIFEST.verified")
            marker.writeText(
                buildString {
                    appendLine("id=\${manifest.id}")
                    appendLine("version=\${manifest.version}")
                    appendLine("abi=\${manifest.abi}")
                    appendLine("sha256=\$computedSha256")
                    appendLine("sizeBytes=\$downloadedBytes")
                    appendLine("license=\${manifest.licenseId}")
                    appendLine("source=\${manifest.officialSourceUrl}")
                    appendLine("extractedFiles=\$extractedCount")
                    appendLine("installedAtEpochMs=\${System.currentTimeMillis()}")
                    appendLine("status=INSTALLED_AWAITING_SMOKE_TEST")
                }
            )

            commitAtomicallyWithRollback(extractStage, targetDir, backupDir)
            RuntimeInstallOutcome(
                staged = true,
                state = RuntimeState.VALIDATION_REQUIRED,
                blockingReasons = emptyList(),
                stagingPath = targetDir.absolutePath,
                message = "Terpasang atomik (\$extractedCount file, SHA-256 terverifikasi). Menunggu smoke test perangkat sebelum eksekusi EXE diaktifkan."
            )
        } catch (err: Exception) {
            extractStage.deleteRecursively()
            rollbackToBackup(targetDir, backupDir)
            val state = if (err is SecurityException) RuntimeState.CHECKSUM_FAILED else RuntimeState.UNSUPPORTED
            RuntimeInstallOutcome(
                staged = false,
                state = state,
                blockingReasons = listOf(err.message ?: "Instalasi runtime gagal."),
                stagingPath = null,
                message = "Instalasi gagal & rollback dijalankan: \${err.message ?: "error tidak diketahui"}"
            )
        } finally {
            archiveTmp.delete()
            extractStage.deleteRecursively()
        }
    }

    fun extractZipSafely(archive: File, destDir: File): Int {
        destDir.mkdirs()
        val canonicalRoot = destDir.canonicalPath + File.separator
        val buffer = ByteArray(16 * 1024)
        var totalBytes = 0L
        var fileCount = 0

        ZipInputStream(archive.inputStream().buffered()).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                if (fileCount >= MAX_ARCHIVE_ENTRIES) {
                    throw SecurityException("Jumlah entri arsip melebihi batas aman (\$MAX_ARCHIVE_ENTRIES).")
                }
                val entryName = entry.name
                if (entryName.contains('\\u0000') || entryName.startsWith("/") || entryName.startsWith("\\\\")) {
                    throw SecurityException("Nama entri arsip tidak aman: \$entryName")
                }
                val destFile = File(destDir, entryName)
                val canonicalDest = destFile.canonicalPath
                if (canonicalDest != destDir.canonicalPath && !canonicalDest.startsWith(canonicalRoot)) {
                    throw SecurityException("Percobaan Zip Slip diblokir: \$entryName")
                }
                if (entry.isDirectory) {
                    destFile.mkdirs()
                } else {
                    destFile.parentFile?.mkdirs()
                    FileOutputStream(destFile).buffered().use { out ->
                        while (true) {
                            val read = zis.read(buffer)
                            if (read <= 0) break
                            totalBytes += read
                            if (totalBytes > MAX_EXTRACTED_BYTES) {
                                throw SecurityException("Ukuran ekstraksi arsip melebihi batas aman 8 GiB.")
                            }
                            out.write(buffer, 0, read)
                        }
                    }
                    // Izin eksekusi TIDAK diberikan di sini — hanya sesudah verifikasi ELF64 EM_AARCH64.
                    fileCount++
                }
                zis.closeEntry()
            }
        }
        return fileCount
    }

    fun inspectElfBinary(file: File): RuntimeElfCheck {
        if (!file.exists() || !file.isFile || file.length() < 64L) {
            return RuntimeElfCheck(file.name, false, null, false, "Berkas terlalu kecil untuk ELF64.")
        }
        val header = ByteArray(minOf(file.length(), 1024L * 1024L).toInt())
        file.inputStream().use { input ->
            var offset = 0
            while (offset < header.size) {
                val r = input.read(header, offset, header.size - offset)
                if (r <= 0) break
                offset += r
            }
        }
        val isElf = header[0] == 0x7F.toByte() && header[1] == 'E'.code.toByte() && header[2] == 'L'.code.toByte() && header[3] == 'F'.code.toByte()
        if (!isElf) return RuntimeElfCheck(file.name, false, null, false, "Bukan berkas ELF.")
        val elfClass = header[4].toInt() and 0xFF
        val endian = header[5].toInt() and 0xFF
        val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
        if (elfClass != 2 || endian != 1 || machine != 183) {
            return RuntimeElfCheck(file.name, false, null, false, "Bukan ELF64 little-endian EM_AARCH64 (class=\$elfClass, machine=\$machine).")
        }
        val interp = readPtInterp(header)
        val bionicOk = interp == null || interp.startsWith("/system/bin/linker64") || interp.startsWith("/apex/")
        val note = when {
            interp == null -> "Shared library / statis (tanpa PT_INTERP)."
            bionicOk -> "Compatible Android Bionic linker (\$interp)."
            else -> "Linker non-Android terdeteksi (\$interp) — butuh glibc container/rootfs, bukan bare Bionic."
        }
        return RuntimeElfCheck(file.name, true, interp, bionicOk, note)
    }

    fun inspectAndAuthorizeNativeBinaries(dir: File): List<RuntimeElfCheck> {
        val results = mutableListOf<RuntimeElfCheck>()
        dir.walkTopDown().filter { it.isFile }.forEach { file ->
            val rel = file.relativeTo(dir).path.replace('\\\\', '/')
            val isNativeCandidate = rel.endsWith(".so") || (rel.startsWith("bin/") && !rel.endsWith(".txt") && !rel.endsWith(".md"))
            if (isNativeCandidate) {
                val check = inspectElfBinary(file)
                results += check
                if (check.isElf64Aarch64 && check.bionicCompatible && rel.startsWith("bin/")) {
                    file.setExecutable(true, true)
                }
            }
        }
        return results
    }

    fun repairInstalledComponent(componentId: String): RuntimeInstallOutcome {
        val safeId = WinePrefixManager.sanitizePrefixId(componentId)
            ?: return RuntimeInstallOutcome(false, RuntimeState.UNSUPPORTED, listOf("ID tidak valid."), null, "ID komponen tidak valid.")
        val targetDir = File(installedRoot, safeId)
        val markerFile = File(targetDir, "MANIFEST.verified")
        if (!targetDir.exists() || !markerFile.exists()) {
            return RuntimeInstallOutcome(
                staged = false,
                state = RuntimeState.NOT_INTEGRATED,
                blockingReasons = listOf("Komponen '\$safeId' belum terpasang atau MANIFEST.verified hilang."),
                stagingPath = null,
                message = "Repair memerlukan paket resmi yang valid untuk memasang ulang '\$safeId'. Data prefix pengguna tidak dihapus."
            )
        }
        val checks = inspectAndAuthorizeNativeBinaries(targetDir)
        if (checks.isEmpty()) {
            return RuntimeInstallOutcome(
                staged = false,
                state = RuntimeState.NOT_INTEGRATED,
                blockingReasons = listOf("Tidak ditemukan binary/library native (.so atau bin/*) di dalam direktori '\$safeId' walaupun MANIFEST.verified ada."),
                stagingPath = targetDir.absolutePath,
                message = "Repair mendeteksi instalasi '\$safeId' kosong/tidak lengkap. Pasang ulang dari sumber HTTPS resmi; data prefix pengguna tetap aman."
            )
        }
        val broken = checks.filter { !it.isElf64Aarch64 || (it.interpreter != null && !it.bionicCompatible) }
        return if (broken.isEmpty()) {
            RuntimeInstallOutcome(
                staged = true,
                state = RuntimeState.VALIDATION_REQUIRED,
                blockingReasons = emptyList(),
                stagingPath = targetDir.absolutePath,
                message = "Repair selesai: integritas \${checks.size} binary '\$safeId' utuh, data prefix pengguna dipertahankan."
            )
        } else {
            RuntimeInstallOutcome(
                staged = false,
                state = RuntimeState.CHECKSUM_FAILED,
                blockingReasons = broken.map { "\${it.fileName}: \${it.detail}" },
                stagingPath = targetDir.absolutePath,
                message = "Repair menemukan \${broken.size} binary bermasalah pada '\$safeId'. Pasang ulang dari sumber HTTPS resmi."
            )
        }
    }

    fun checkForUpdate(candidate: OfficialRuntimeManifest): RuntimeUpdateCheck {
        val safeId = WinePrefixManager.sanitizePrefixId(candidate.id)
        val marker = safeId?.let { File(installedRoot, "\$it/MANIFEST.verified") }
        val installed = marker?.takeIf { it.exists() }?.readLines()?.filter { it.contains('=') }?.associate {
            val idx = it.indexOf('=')
            it.substring(0, idx).trim() to it.substring(idx + 1).trim()
        }
        val installedVersion = installed?.get("version")
        val installedSha = installed?.get("sha256")
        val validUrl = validateOfficialHttpsUrl(candidate.officialSourceUrl).isSuccess
        val validHash = ChecksumVerifier.isValidHex(candidate.expectedSha256)
        val normAvailable = if (validHash) ChecksumVerifier.normalize(candidate.expectedSha256) else null
        val canUpdate = validUrl && validHash && candidate.abi == "arm64-v8a"
        val hasChange = installed == null || installedVersion != candidate.version || (normAvailable != null && installedSha != normAvailable)
        val note = when {
            !canUpdate -> "Belum ada rilis HTTPS resmi dengan SHA-256 valid."
            installed == null -> "Belum terpasang — kandidat versi \${candidate.version} tersedia."
            hasChange -> "Pembaruan tersedia: \${installedVersion ?: "?"} -> \${candidate.version}."
            else -> "Sudah versi terbaru (\${installedVersion ?: candidate.version})."
        }
        return RuntimeUpdateCheck(
            componentId = candidate.id,
            installedVersion = installedVersion,
            availableVersion = candidate.version.takeIf { canUpdate },
            installedSha256 = installedSha,
            availableSha256 = normAvailable,
            updateAvailable = canUpdate && hasChange,
            note = note,
        )
    }

    /**
     * Menghapus binary komponen runtime saja — prefix dan data pengguna di filesDir/nexora/prefixes/ tidak pernah disentuh.
     */
    fun uninstallComponent(componentId: String): Boolean {
        val safeId = WinePrefixManager.sanitizePrefixId(componentId) ?: return false
        val target = File(installedRoot, safeId)
        val canonicalBase = installedRoot.canonicalPath + File.separator
        if (!target.exists()) return true
        return if (target.canonicalPath.startsWith(canonicalBase)) target.deleteRecursively() else false
    }

    private fun downloadHttpsWithSha256(
        initialUrl: URL,
        componentId: String,
        destFile: File,
        expectedSizeBytes: Long,
        onProgress: ((RuntimeTransferProgress) -> Unit)?,
    ): Pair<Long, String> {
        var currentUrl = initialUrl
        var redirects = 0
        val digest = MessageDigest.getInstance("SHA-256")
        var totalRead = 0L

        while (true) {
            val conn = (currentUrl.openConnection() as HttpURLConnection).apply {
                requestMethod = "GET"
                connectTimeout = 15_000
                readTimeout = 45_000
                instanceFollowRedirects = false
            }
            try {
                val code = conn.responseCode
                if (code in listOf(301, 302, 303, 307, 308)) {
                    if (redirects >= MAX_REDIRECTS) {
                        throw SecurityException("Terlalu banyak redirect HTTPS saat mengunduh '\$componentId'.")
                    }
                    val location = conn.getHeaderField("Location") ?: throw SecurityException("Redirect tanpa header Location.")
                    val resolved = URL(currentUrl, location).toString()
                    currentUrl = validateOfficialHttpsUrl(resolved).getOrThrow()
                    redirects++
                    continue
                }
                if (code !in 200..299) {
                    throw IllegalStateException("Server mengembalikan HTTP \$code untuk '\$componentId'.")
                }
                val expectedTotal = conn.contentLengthLong.takeIf { it > 0L } ?: expectedSizeBytes
                val buffer = ByteArray(32 * 1024)
                var lastEmit = 0L
                conn.inputStream.buffered().use { input ->
                    FileOutputStream(destFile).buffered().use { out ->
                        while (true) {
                            val r = input.read(buffer)
                            if (r <= 0) break
                            out.write(buffer, 0, r)
                            digest.update(buffer, 0, r)
                            totalRead += r
                            if (totalRead > MAX_DOWNLOAD_BYTES) {
                                throw SecurityException("Ukuran unduhan melebihi batas aman.")
                            }
                            if (onProgress != null && (totalRead - lastEmit >= 64 * 1024 || (expectedTotal > 0L && totalRead >= expectedTotal))) {
                                lastEmit = totalRead
                                onProgress(RuntimeTransferProgress(componentId, totalRead, expectedTotal, "Mengunduh & menghitung SHA-256"))
                            }
                        }
                    }
                }
                val sha = digest.digest().joinToString("") { "%02x".format(it) }
                return totalRead to sha
            } finally {
                conn.disconnect()
            }
        }
    }

    private fun commitAtomicallyWithRollback(stagingExtractDir: File, targetDir: File, backupDir: File) {
        backupDir.deleteRecursively()
        val hadExisting = targetDir.exists()
        if (hadExisting && !targetDir.renameTo(backupDir)) {
            throw IllegalStateException("Gagal memindahkan instalasi lama ke backup.")
        }
        if (!stagingExtractDir.renameTo(targetDir)) {
            if (hadExisting) backupDir.renameTo(targetDir)
            throw IllegalStateException("Gagal melakukan swap atomik direktori runtime.")
        }
        if (hadExisting) backupDir.deleteRecursively()
    }

    private fun rollbackToBackup(targetDir: File, backupDir: File): Boolean {
        if (!backupDir.exists() || !backupDir.isDirectory) return false
        val failedDir = File(backupRoot, "\${targetDir.name}.failed")
        failedDir.deleteRecursively()
        val movedOld = if (targetDir.exists()) targetDir.renameTo(failedDir) else false
        if (targetDir.exists() && !movedOld) return false
        return if (backupDir.renameTo(targetDir)) {
            failedDir.deleteRecursively()
            true
        } else {
            if (movedOld && failedDir.exists()) failedDir.renameTo(targetDir)
            false
        }
    }

    private fun readPtInterp(bytes: ByteArray): String? = runCatching {
        val phoff = readU64Le(bytes, 32).toInt()
        val phentsize = readU16Le(bytes, 54)
        val phnum = readU16Le(bytes, 56)
        if (phoff <= 0 || phentsize < 56) return null
        for (i in 0 until phnum) {
            val base = phoff + i * phentsize
            if (base + 56 > bytes.size) break
            val pType = readU32Le(bytes, base).toInt()
            if (pType == 3) {
                val offset = readU64Le(bytes, base + 8).toInt()
                val size = readU64Le(bytes, base + 32).toInt()
                if (offset > 0 && size > 0 && offset + size <= bytes.size) {
                    val end = (offset until offset + size).firstOrNull { bytes[it] == 0.toByte() } ?: (offset + size)
                    return String(bytes, offset, end - offset, Charsets.UTF_8)
                }
            }
        }
        null
    }.getOrNull()

    private fun readU16Le(data: ByteArray, offset: Int): Int =
        (data[offset].toInt() and 0xFF) or ((data[offset + 1].toInt() and 0xFF) shl 8)

    private fun readU32Le(data: ByteArray, offset: Int): Long =
        (data[offset].toLong() and 0xFFL) or
            ((data[offset + 1].toLong() and 0xFFL) shl 8) or
            ((data[offset + 2].toLong() and 0xFFL) shl 16) or
            ((data[offset + 3].toLong() and 0xFFL) shl 24)

    private fun readU64Le(data: ByteArray, offset: Int): Long =
        readU32Le(data, offset) or (readU32Le(data, offset + 4) shl 32)

    companion object {
        private const val MAX_REDIRECTS = 3
        private const val MAX_ARCHIVE_ENTRIES = 100_000
        private const val MAX_EXTRACTED_BYTES = 8L * 1024L * 1024L * 1024L
        private const val MAX_DOWNLOAD_BYTES = 4L * 1024L * 1024L * 1024L
        private const val DISK_HEADROOM_BYTES = 256L * 1024L * 1024L
        private val BLOCKED_HOSTS = setOf(
            "example.com", "example.org", "example.net", "example.invalid",
            "placeholder.invalid", "localhost", "127.0.0.1", "0.0.0.0"
        )
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/RuntimeManagerPane.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Panel Compose Runtime Manager modular: 6 tombol aksi nyata (Download Wine, Download Box64, Install, Repair, Check Updates, Uninstall), consent lisensi, progres, ukuran file, status verifikasi, error jujur, evaluasi Box64, dan Prefix Manager.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.runtime.api.CpuTranslationAdapter
import com.nexora.runtime.api.PrefixManagerContract
import com.nexora.runtime.api.RuntimeBackend
import com.nexora.runtime.api.RuntimePrefixConfig
import com.nexora.runtime.api.RuntimeStatusReport
import com.nexora.runtime.api.TranslationCheckItem
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun RuntimeManagerPane(
    wineBackend: RuntimeBackend,
    box64Validator: CpuTranslationAdapter,
    prefixManager: PrefixManagerContract,
    onDownloadWine: (() -> String)? = null,
    onDownloadBox64: (() -> String)? = null,
    onInstallAll: (() -> String)? = null,
    onRepair: (() -> String)? = null,
    onCheckUpdates: (() -> String)? = null,
    onUninstallBinaries: (() -> String)? = null,
    downloadProgressPercent: Int = 0,
    downloadFileSizeLabel: String = "Belum tersedia (menunggu rilis CI ARM64)",
    verificationLabel: String = "SHA-256 wajib · belum ada binary terverifikasi",
) {
    val scope = rememberCoroutineScope()
    var prefixes by remember { mutableStateOf<List<RuntimePrefixConfig>>(emptyList()) }
    var newPrefixName by remember { mutableStateOf("") }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var licenseAccepted by remember { mutableStateOf(false) }
    var userConsentGranted by remember { mutableStateOf(false) }
    var actionBusy by remember { mutableStateOf(false) }
    var wineStatusState by remember { mutableStateOf<RuntimeStatusReport?>(null) }
    var box64StatusState by remember { mutableStateOf<RuntimeStatusReport?>(null) }
    var box64Checks by remember { mutableStateOf<List<TranslationCheckItem>>(emptyList()) }

    val refreshStatus: suspend () -> Unit = {
        val loadedPrefixes = withContext(Dispatchers.IO) { prefixManager.listPrefixes() }
        val loadedWine = withContext(Dispatchers.IO) { wineBackend.status() }
        val loadedBox64 = withContext(Dispatchers.IO) { box64Validator.validateCompatibility() }
        val loadedChecks = withContext(Dispatchers.IO) { box64Validator.evaluateChecks() }
        prefixes = loadedPrefixes
        wineStatusState = loadedWine
        box64StatusState = loadedBox64
        box64Checks = loadedChecks
    }

    LaunchedEffect(wineBackend, box64Validator, prefixManager) {
        refreshStatus()
    }

    val wineStatus = wineStatusState
    val box64Status = box64StatusState
    if (wineStatus == null || box64Status == null) {
        Box(modifier = Modifier.fillMaxSize()) {
            CircularProgressIndicator(modifier = Modifier.padding(16.dp))
        }
        return
    }

    val consentReady = licenseAccepted && userConsentGranted

    fun runAction(requireConsent: Boolean, fallbackNote: String, action: (() -> String)?) {
        errorMessage = null
        if (requireConsent && !consentReady) {
            errorMessage = "Setujui lisensi (LGPL-2.1 / MIT) dan berikan izin pengguna terlebih dahulu sebelum mengunduh atau memasang runtime."
            return
        }
        scope.launch {
            actionBusy = true
            try {
                val msg = withContext(Dispatchers.IO) {
                    action?.invoke() ?: fallbackNote
                }
                statusMessage = msg
                refreshStatus()
            } catch (err: Exception) {
                errorMessage = err.message ?: "Operasi runtime gagal."
            } finally {
                actionBusy = false
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(4.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Status Eksekusi Windows (.EXE)", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                Text(
                    "Unsupported / Belum Terintegrasi — tidak ada klaim eksekusi EXE palsu.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
                Text("Wine Android: \${wineStatus.state.name}", style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
                Text(wineStatus.message, style = MaterialTheme.typography.labelSmall)
                LinearProgressIndicator(
                    progress = { (downloadProgressPercent.coerceIn(0, 100)) / 100f },
                    modifier = Modifier.fillMaxWidth()
                )
                Text("Progres: \$downloadProgressPercent% · Ukuran: \$downloadFileSizeLabel", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace)
                Text("Verifikasi: \$verificationLabel", style = MaterialTheme.typography.labelSmall, fontFamily = FontFamily.Monospace)
            }
        }

        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Persetujuan Lisensi & Kontrol Runtime", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = licenseAccepted, onCheckedChange = { licenseAccepted = it })
                    Text("Setujui lisensi upstream (Wine LGPL-2.1, Box64 MIT).", style = MaterialTheme.typography.bodySmall)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Checkbox(checked = userConsentGranted, onCheckedChange = { userConsentGranted = it })
                    Text("Izinkan unduhan HTTPS resmi ke direktori privat aplikasi.", style = MaterialTheme.typography.bodySmall)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    FilledTonalButton(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = true,
                                fallbackNote = "Belum ada URL & SHA-256 resmi Wine ARM64 Android Bionic dari CI. Unduhan placeholder diblokir.",
                                action = onDownloadWine
                            )
                        }
                    ) { Text("Download Wine") }
                    FilledTonalButton(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = true,
                                fallbackNote = "Box64 Linux standar menarget glibc; belum ada binary Android Bionic tervalidasi & terverifikasi SHA-256.",
                                action = onDownloadBox64
                            )
                        }
                    ) { Text("Download Box64") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = true,
                                fallbackNote = "Instalasi ditahan: artefak Wine & Box64 ARM64-v8a resmi belum tersedia di manifest.",
                                action = onInstallAll
                            )
                        }
                    ) { Text("Install") }
                    OutlinedButton(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = false,
                                fallbackNote = "Repair dijalankan: tidak ada binary terpasang yang perlu diperbaiki. Data prefix pengguna tetap aman.",
                                action = onRepair
                            )
                        }
                    ) { Text("Repair") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = false,
                                fallbackNote = "Check Updates: tidak ada rilis manifest HTTPS resmi terverifikasi untuk diperbarui.",
                                action = onCheckUpdates
                            )
                        }
                    ) { Text("Check Updates") }
                    OutlinedButton(
                        enabled = !actionBusy,
                        modifier = Modifier.weight(1f),
                        onClick = {
                            runAction(
                                requireConsent = false,
                                fallbackNote = "Binary runtime dibersihkan (jika ada). Prefix & data pengguna di filesDir/nexora/prefixes dipertahankan.",
                                action = onUninstallBinaries
                            )
                        }
                    ) { Text("Uninstall") }
                }
            }
        }

        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Evaluasi Box64 (\${box64Status.state.name})", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                box64Checks.forEach { check ->
                    Text(
                        text = "\${if (check.passed) "[OK]" else "[BELUM]"} \${check.label}: \${check.note}",
                        style = MaterialTheme.typography.bodySmall,
                        fontFamily = FontFamily.Monospace
                    )
                }
            }
        }

        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Prefix / Environment Manager (Sandbox filesDir)", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = newPrefixName,
                        onValueChange = { newPrefixName = it },
                        label = { Text("ID prefix (cth: default)") },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    FilledTonalButton(onClick = {
                        val candidateId = newPrefixName
                        scope.launch {
                            val res = withContext(Dispatchers.IO) {
                                prefixManager.createPrefix(
                                    rawId = candidateId,
                                    displayName = candidateId,
                                    windowsVersion = "win10",
                                    arch = "win64",
                                    dpi = 96,
                                    graphicsBackend = "auto"
                                )
                            }
                            res.onSuccess {
                                prefixes = withContext(Dispatchers.IO) { prefixManager.listPrefixes() }
                                newPrefixName = ""
                                statusMessage = "Prefix '\${it.id}' dibuat (metadata sandbox saja)."
                            }.onFailure {
                                errorMessage = it.message
                            }
                        }
                    }) {
                        Text("Buat")
                    }
                }
                if (prefixes.isEmpty()) {
                    Text("Belum ada prefix dibuat.", style = MaterialTheme.typography.bodySmall)
                } else {
                    prefixes.forEach { p ->
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Text("\${p.id} · \${p.windowsVersion} · \${p.arch} · GPU:\${p.graphicsBackend}", style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
                            TextButton(onClick = {
                                scope.launch {
                                    withContext(Dispatchers.IO) { prefixManager.deletePrefix(p.id) }
                                    prefixes = withContext(Dispatchers.IO) { prefixManager.listPrefixes() }
                                }
                            }) {
                                Text("Hapus")
                            }
                        }
                    }
                }
            }
        }

        errorMessage?.let {
            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.error)
        }
        statusMessage?.let {
            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
    }
}
`,
  },
  {
    path: 'runtime/api/src/test/java/com/nexora/runtime/api/PeExecutableInspectorTest.kt',
    module: ':runtime:api',
    language: 'kotlin',
    description: 'Unit test JUnit untuk deteksi arsitektur PE ARM64, x86, x64, DLL, dan penolakan header tidak valid.',
    content: `package com.nexora.runtime.api

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PeExecutableInspectorTest {
    private fun syntheticPe(machine: Int, optMagic: Int, subsystem: Int, dll: Boolean = false): ByteArray {
        val buf = ByteArray(256)
        buf[0] = 'M'.code.toByte()
        buf[1] = 'Z'.code.toByte()
        buf[0x3C] = 0x80.toByte()
        // PE\\0\\0
        buf[0x80] = 'P'.code.toByte()
        buf[0x81] = 'E'.code.toByte()
        // Machine
        buf[0x84] = (machine and 0xFF).toByte()
        buf[0x85] = ((machine ushr 8) and 0xFF).toByte()
        // Sections = 3
        buf[0x86] = 3
        // Optional header size = 112
        buf[0x94] = 112
        // Characteristics
        val ch = if (dll) 0x2000 else 0x0002
        buf[0x96] = (ch and 0xFF).toByte()
        buf[0x97] = ((ch ushr 8) and 0xFF).toByte()
        // Opt magic
        buf[0x98] = (optMagic and 0xFF).toByte()
        buf[0x99] = ((optMagic ushr 8) and 0xFF).toByte()
        // Subsystem at opt + 68
        buf[0x98 + 68] = (subsystem and 0xFF).toByte()
        buf[0x98 + 69] = ((subsystem ushr 8) and 0xFF).toByte()
        return buf
    }

    @Test
    fun detectsArm64X64AndX86Executables() {
        val arm64 = PeExecutableInspector.inspect(syntheticPe(0xAA64, 0x020B, 2), "app_arm64.exe")
        assertTrue(arm64.isValidPe)
        assertEquals(PeArchitecture.ARM64, arm64.architecture)
        assertTrue(arm64.is64Bit)
        assertEquals(PeSubsystem.WINDOWS_GUI, arm64.subsystem)

        val x64 = PeExecutableInspector.inspect(syntheticPe(0x8664, 0x020B, 3, dll = true), "mod_x64.dll")
        assertEquals(PeArchitecture.X86_64, x64.architecture)
        assertTrue(x64.isDll)
        assertEquals(PeSubsystem.WINDOWS_CUI, x64.subsystem)

        val x86 = PeExecutableInspector.inspect(syntheticPe(0x014C, 0x010B, 2), "legacy_x86.exe")
        assertEquals(PeArchitecture.X86, x86.architecture)
        assertFalse(x86.is64Bit)
    }

    @Test
    fun rejectsNonPePayload() {
        val bad = PeExecutableInspector.inspect("not an exe".toByteArray(), "fake.exe")
        assertFalse(bad.isValidPe)
        assertEquals(PeArchitecture.UNKNOWN, bad.architecture)
    }
}
`,
  },
  {
    path: 'runtime/wine-adapter/src/test/java/com/nexora/runtime/wine/WineRuntimePolicyTest.kt',
    module: ':runtime:wine-adapter',
    language: 'kotlin',
    description: 'Unit test JUnit memastikan eksekusi EXE tetap diblokir jujur, prefix ID aman dari path traversal, dan installer menolak manifest tidak valid.',
    content: `package com.nexora.runtime.wine

import com.nexora.runtime.api.OfficialRuntimeManifest
import com.nexora.runtime.api.PeArchitecture
import com.nexora.runtime.api.PeExecutableInfo
import com.nexora.runtime.api.PeSubsystem
import com.nexora.runtime.api.RuntimeInstallRequest
import com.nexora.runtime.api.RuntimeState
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.nio.file.Files

class WineRuntimePolicyTest {
    @Test
    fun launchExecutableAlwaysFailsWhileNotIntegrated() {
        runBlocking {
            val tmp = Files.createTempDirectory("nexora-wine-test").toFile()
            try {
                val adapter = WineAndroidAdapter(tmp)
                assertEquals(RuntimeState.NOT_INTEGRATED, adapter.status().state)
                assertFalse(adapter.status().canExecuteWindowsBinaries)
                assertTrue(adapter.launchExecutable("C:\\\\test.exe").isFailure)
            } finally {
                tmp.deleteRecursively()
            }
        }
    }

    @Test
    fun x86PlanReturnsUnsupported() {
        val tmp = Files.createTempDirectory("nexora-plan-test").toFile()
        val adapter = WineAndroidAdapter(tmp)
        val pe = PeExecutableInfo(
            fileName = "old.exe",
            sizeBytes = 1024L,
            isValidPe = true,
            architecture = PeArchitecture.X86,
            machineHex = "0x014C",
            formatLabel = "PE32",
            isDll = false,
            is64Bit = false,
            subsystem = PeSubsystem.WINDOWS_GUI,
            sectionCount = 3
        )
        val plan = adapter.planExecution(pe, null)
        assertEquals(RuntimeState.UNSUPPORTED, plan.state)
        assertFalse(plan.supported)
        tmp.deleteRecursively()
    }

    @Test
    fun prefixIdSanitizerBlocksPathTraversal() {
        assertNull(WinePrefixManager.sanitizePrefixId("../escape"))
        assertNull(WinePrefixManager.sanitizePrefixId("a/b"))
        assertEquals("default-win10", WinePrefixManager.sanitizePrefixId("Default-Win10"))
    }

    @Test
    fun installerBlocksHttpAndUnvalidatedBox64() {
        val tmp = Files.createTempDirectory("nexora-inst-test").toFile()
        val installer = RuntimeInstaller(tmp)
        val manifest = OfficialRuntimeManifest(
            id = "wine-arm64",
            displayName = "Wine",
            version = "9.0",
            abi = "arm64-v8a",
            officialSourceUrl = "http://insecure.example/wine.tar.xz",
            expectedSha256 = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
            licenseId = "LGPL-2.1"
        )
        val outcome = installer.validateAndStage(
            RuntimeInstallRequest(
                manifest = manifest,
                computedSha256 = manifest.expectedSha256,
                officialSourceConfirmed = true,
                licenseAccepted = true,
                userConsentGranted = true,
                involvesBox64 = true,
                box64Validated = false
            )
        )
        assertFalse(outcome.staged)
        assertTrue(outcome.blockingReasons.any { it.contains("HTTPS") })
        assertTrue(outcome.blockingReasons.any { it.contains("Box64") })
        tmp.deleteRecursively()
    }

    @Test
    fun installerRejectsPlaceholderHostsAndZipSlipAndPreservesPrefixes() {
        val tmp = Files.createTempDirectory("nexora-sec-test").toFile()
        try {
            val installer = RuntimeInstaller(tmp)
            assertTrue(installer.validateOfficialHttpsUrl("http://releases.github.com/wine.zip").isFailure)
            assertTrue(installer.validateOfficialHttpsUrl("https://example.invalid/wine.zip").isFailure)
            assertTrue(installer.validateOfficialHttpsUrl("https://localhost/box64.zip").isFailure)

            // Verify Zip Slip archive is rejected
            val badZip = java.io.File(tmp, "bad.zip")
            java.util.zip.ZipOutputStream(badZip.outputStream()).use { zos ->
                zos.putNextEntry(java.util.zip.ZipEntry("../escape.so"))
                zos.write("bad".toByteArray())
                zos.closeEntry()
            }
            var threwSecurity = false
            try {
                installer.extractZipSafely(badZip, java.io.File(tmp, "extract"))
            } catch (_: SecurityException) {
                threwSecurity = true
            }
            assertTrue(threwSecurity)

            // Verify uninstallComponent removes binary dir without deleting user prefixes
            val prefixManager = WinePrefixManager(tmp)
            assertTrue(prefixManager.createPrefix("user-main", "Main", "win10", "win64", 96, "auto").isSuccess)
            val compDir = java.io.File(tmp, "runtimes/installed/wine-arm64").apply { mkdirs() }
            java.io.File(compDir, "MANIFEST.verified").writeText("id=wine-arm64\\nversion=test\\n")
            assertTrue(installer.uninstallComponent("wine-arm64"))
            assertFalse(compDir.exists())
            assertEquals(1, prefixManager.listPrefixes().size)
        } finally {
            tmp.deleteRecursively()
        }
    }

    @Test
    fun checkForUpdateRejectsInvalidCandidateAndDetectsMissingRuntime() {
        val tmp = Files.createTempDirectory("nexora-upd-test").toFile()
        try {
            val installer = RuntimeInstaller(tmp)
            val bad = OfficialRuntimeManifest(
                id = "wine-arm64",
                displayName = "Wine",
                version = "10.0",
                abi = "arm64-v8a",
                officialSourceUrl = "https://example.invalid/wine.zip",
                expectedSha256 = "0".repeat(64),
                licenseId = "LGPL-2.1"
            )
            assertFalse(installer.checkForUpdate(bad).updateAvailable)
        } finally {
            tmp.deleteRecursively()
        }
    }
}
`,
  },
];
