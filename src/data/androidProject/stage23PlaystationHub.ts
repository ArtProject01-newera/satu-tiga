import type { SourceFileEntry } from '../types';

export const stage23PlaystationHubFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspNativeBridge.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Bridge ABI-safe untuk core native PPSSPP (libppsspp_jni.so) hasil kompilasi source resmi hrydgard/ppsspp di GitHub Actions. Tanpa stub/dummy .so dan tanpa Box64/Box86.',
    content: `package com.nexora.system.pshub

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.ParcelFileDescriptor
import android.os.Process
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Bridge native in-process untuk core PPSSPP resmi (GPL-2.0-or-later).
 *
 * Prinsip keamanan & kejujuran:
 * 1. Hanya memuat libppsspp_jni.so sesuai ABI proses (tidak pernah memuat 64-bit pada proses 32-bit).
 * 2. Tidak pernah membuat/memakai dummy .so atau berpura-pura core aktif jika library tidak ada.
 * 3. Tidak pernah meluncurkan aplikasi PPSSPP eksternal melalui Intent.
 */
object PspNativeBridge {
    const val PPSSPP_NATIVE_LIB = "ppsspp_jni"
    const val PPSSPP_PINNED_VERSION = "v1.18.1"
    const val PPSSPP_UPSTREAM_REPO = "https://github.com/hrydgard/ppsspp"
    const val PPSSPP_LICENSE = "GPL-2.0-or-later"
    const val PPSSPP_EMBEDDED_ACTIVITY_CLASS = "org.ppsspp.ppsspp.PpssppActivity"
    const val PPSSPP_NATIVE_APP_CLASS = "org.ppsspp.ppsspp.NativeApp"

    val ALLOWED_ABIS = setOf("arm64-v8a", "armeabi-v7a")

    @Volatile
    private var loadAttempted = false

    @Volatile
    private var libraryLoaded = false

    @Volatile
    private var loadedAbi: String? = null

    @Volatile
    private var loadError: String? = null

    data class CoreStatus(
        val coreAvailable: Boolean,
        val coreMode: String,
        val coreVersion: String,
        val loadedAbi: String?,
        val deviceAbi: String,
        val is64BitProcess: Boolean,
        val supportedAbis: List<String>,
        val vulkanSupported: Boolean,
        val gles3Supported: Boolean,
        val nativeBindingPresent: Boolean,
        val embeddedActivityPresent: Boolean,
        val runtimeAssetsPresent: Boolean,
        val reason: String?,
        val license: String,
        val upstreamRepo: String,
    )

    fun detectProcessAbi(): String {
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val is64Bit = Process.is64Bit()
        return if (is64Bit) {
            abis.firstOrNull { it == "arm64-v8a" } ?: abis.firstOrNull() ?: "unknown"
        } else {
            // Jangan pernah memilih ABI 64-bit pada proses 32-bit.
            abis.firstOrNull { it == "armeabi-v7a" } ?: abis.firstOrNull { !it.contains("64") } ?: "unknown"
        }
    }

    @Synchronized
    fun ensureCoreLoaded(): Boolean {
        if (loadAttempted) return libraryLoaded
        loadAttempted = true

        val processAbi = detectProcessAbi()
        if (processAbi !in ALLOWED_ABIS) {
            libraryLoaded = false
            loadError = "ABI perangkat ($processAbi) tidak termasuk target resmi NEXORA (arm64-v8a / armeabi-v7a)."
            return false
        }

        // Pengaman ketat: tolak mismatch 64-bit vs 32-bit sebelum memanggil System.loadLibrary.
        if (!Process.is64Bit() && processAbi == "arm64-v8a") {
            libraryLoaded = false
            loadError = "Ditolak: proses 32-bit tidak boleh memuat library arm64-v8a."
            return false
        }

        return try {
            System.loadLibrary(PPSSPP_NATIVE_LIB)
            libraryLoaded = true
            loadedAbi = processAbi
            loadError = null
            true
        } catch (err: UnsatisfiedLinkError) {
            libraryLoaded = false
            loadedAbi = null
            loadError = err.message ?: "libppsspp_jni.so belum dikemas ke dalam APK ini."
            false
        } catch (err: SecurityException) {
            libraryLoaded = false
            loadedAbi = null
            loadError = err.message ?: "Izin pemuatan library native ditolak."
            false
        }
    }

    fun isVulkanSupported(context: Context): Boolean {
        return runCatching {
            context.packageManager.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL)
        }.getOrDefault(false)
    }

    fun isGles3Supported(context: Context): Boolean {
        return runCatching {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager ?: return false
            am.deviceConfigurationInfo.reqGlEsVersion >= 0x00030000
        }.getOrDefault(false)
    }

    fun hasClass(className: String): Boolean {
        return runCatching {
            Class.forName(className, false, PspNativeBridge::class.java.classLoader)
            true
        }.getOrDefault(false)
    }

    fun getPspRootDir(context: Context): File {
        val dir = File(context.filesDir, "ppsspp/PSP")
        if (!dir.exists()) dir.mkdirs()
        File(dir, "SYSTEM").mkdirs()
        File(dir, "SAVEDATA").mkdirs()
        File(dir, "PPSSPP_STATE").mkdirs()
        return dir
    }

    fun hasRuntimeAssets(context: Context): Boolean {
        return runCatching {
            val list = context.assets.list("ppsspp")
            !list.isNullOrEmpty()
        }.getOrDefault(false)
    }

    fun probeStatus(context: Context): CoreStatus {
        val loaded = ensureCoreLoaded()
        val bindingPresent = hasClass(PPSSPP_NATIVE_APP_CLASS)
        val embeddedActivity = hasClass(PPSSPP_EMBEDDED_ACTIVITY_CLASS)
        val assetsPresent = hasRuntimeAssets(context)
        val available = loaded && bindingPresent && assetsPresent
        val reason = when {
            available -> null
            !loaded -> "native_core_not_bundled"
            !bindingPresent -> "native_jni_binding_missing"
            !assetsPresent -> "ppsspp_assets_missing"
            else -> "unavailable"
        }

        return CoreStatus(
            coreAvailable = available,
            coreMode = "integrated",
            coreVersion = PPSSPP_PINNED_VERSION,
            loadedAbi = if (loaded) loadedAbi else null,
            deviceAbi = detectProcessAbi(),
            is64BitProcess = Process.is64Bit(),
            supportedAbis = Build.SUPPORTED_ABIS?.toList().orEmpty(),
            vulkanSupported = isVulkanSupported(context),
            gles3Supported = isGles3Supported(context),
            nativeBindingPresent = bindingPresent,
            embeddedActivityPresent = embeddedActivity,
            runtimeAssetsPresent = assetsPresent,
            reason = reason,
            license = PPSSPP_LICENSE,
            upstreamRepo = PPSSPP_UPSTREAM_REPO,
        )
    }

    fun getStatusJson(context: Context): String {
        val status = probeStatus(context)
        val abiArr = JSONArray().apply { status.supportedAbis.forEach { put(it) } }
        return JSONObject()
            .put("installed", status.coreAvailable)
            .put("coreAvailable", status.coreAvailable)
            .put("coreMode", status.coreMode)
            .put("coreVersion", status.coreVersion)
            .put("loadedAbi", status.loadedAbi ?: JSONObject.NULL)
            .put("deviceAbi", status.deviceAbi)
            .put("is64BitProcess", status.is64BitProcess)
            .put("packageName", context.packageName)
            .put(
                "edition",
                if (status.coreAvailable) "PPSSPP Integrated (\${status.coreVersion})"
                else "Core Belum Dikompilasi"
            )
            .put("versionName", status.coreVersion)
            .put("supportedAbis", abiArr)
            .put("vulkanSupported", status.vulkanSupported)
            .put("gles3Supported", status.gles3Supported)
            .put("nativeBindingPresent", status.nativeBindingPresent)
            .put("embeddedActivityPresent", status.embeddedActivityPresent)
            .put("runtimeAssetsPresent", status.runtimeAssetsPresent)
            .put("reason", status.reason ?: JSONObject.NULL)
            .put("detail", loadError ?: JSONObject.NULL)
            .put("license", status.license)
            .put("upstreamRepo", status.upstreamRepo)
            .put("officialSiteUrl", PPSSPP_UPSTREAM_REPO)
            .put("androidSdk", Build.VERSION.SDK_INT)
            .toString()
    }

    /**
     * Membuka SAF URI dalam mode baca saja tanpa menyalin ISO besar atau
     * memakai path hardcoded /storage/emulated/0/.
     */
    fun openReadOnlyFd(context: Context, uri: Uri): ParcelFileDescriptor? {
        return runCatching {
            context.contentResolver.openFileDescriptor(uri, "r")
        }.getOrNull()
    }

    /**
     * Mengirim perintah pesan ringan ke org.ppsspp.ppsspp.NativeApp.sendMessage
     * jika binding JNI resmi PPSSPP sudah dikompilasi ke dalam APK ini.
     */
    fun sendNativeMessage(key: String, value: String): Boolean {
        if (!ensureCoreLoaded()) return false
        return runCatching {
            val cls = Class.forName(PPSSPP_NATIVE_APP_CLASS)
            val method = cls.getMethod("sendMessage", String::class.java, String::class.java)
            method.invoke(null, key, value)
            true
        }.getOrDefault(false)
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspEmulatorConfig.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Generator & penulis konfigurasi ppsspp.ini nyata untuk emulator PSP terintegrasi (preset performa, grafis, texture scaling, compatibility, audio, auto-save, dan kontrol virtual).',
    content: `package com.nexora.system.pshub

import android.content.Context
import org.json.JSONObject
import java.io.File

/**
 * Menerjemahkan konfigurasi JSON dari UI NEXORA PLAYSTATION HUB menjadi
 * file PSP/SYSTEM/ppsspp.ini nyata di penyimpanan privat aplikasi.
 */
object PspEmulatorConfig {

    data class ConfigValues(
        val preset: String = "balanced",
        val renderingResolution: Int = 2,
        val frameskipping: Int = 0,
        val autoFrameskip: Boolean = true,
        val textureFiltering: String = "Auto",
        val anisotropicFiltering: Int = 4,
        val textureScalingLevel: Int = 1,
        val textureScalingType: String = "xBRZ",
        val deposterize: Boolean = false,
        val vsyncEnabled: Boolean = true,
        val renderingBackend: String = "Vulkan",
        val displayScaling: String = "Fit",
        val bufferedRendering: Boolean = true,
        val softwareSkinning: Boolean = true,
        val lazyTextureCaching: Boolean = false,
        val splineBezierQuality: Int = 2,
        val audioEnabled: Boolean = true,
        val audioVolume: Int = 85,
        val audioBackend: String = "Auto",
        val audioLatency: String = "Medium",
        val saveStateSlot: Int = 0,
        val autoSaveState: Boolean = false,
        val showFpsCounter: Boolean = true,
        val hideTouchControls: Boolean = false,
        val touchOpacityPct: Int = 70,
        val touchLayout: String = "standard",
        val analogSensitivity: Float = 1.0f,
        val deadzonePct: Int = 12,
        val vibrationEnabled: Boolean = true,
    )

    fun parseConfig(rawJson: String?, vulkanSupported: Boolean): ConfigValues {
        val obj = runCatching {
            if (rawJson.isNullOrBlank()) JSONObject() else JSONObject(rawJson)
        }.getOrDefault(JSONObject())

        val requestedBackend = obj.optString("renderingBackend", "Vulkan")
        val safeBackend = if (requestedBackend == "Vulkan" && !vulkanSupported) "OpenGL" else requestedBackend

        return ConfigValues(
            preset = obj.optString("preset", "balanced"),
            renderingResolution = obj.optInt("renderingResolution", 2).coerceIn(1, 4),
            frameskipping = obj.optInt("frameskipping", 0).coerceIn(0, 5),
            autoFrameskip = obj.optBoolean("autoFrameskip", true),
            textureFiltering = obj.optString("textureFiltering", "Auto"),
            anisotropicFiltering = obj.optInt("anisotropicFiltering", 4),
            textureScalingLevel = obj.optInt("textureScalingLevel", 1).coerceIn(1, 5),
            textureScalingType = obj.optString("textureScalingType", "xBRZ"),
            deposterize = obj.optBoolean("deposterize", false),
            vsyncEnabled = obj.optBoolean("vsyncEnabled", true),
            renderingBackend = safeBackend,
            displayScaling = obj.optString("displayScaling", "Fit"),
            bufferedRendering = obj.optBoolean("bufferedRendering", true),
            softwareSkinning = obj.optBoolean("softwareSkinning", true),
            lazyTextureCaching = obj.optBoolean("lazyTextureCaching", false),
            splineBezierQuality = obj.optInt("splineBezierQuality", 2).coerceIn(0, 2),
            audioEnabled = obj.optBoolean("audioEnabled", true),
            audioVolume = obj.optInt("audioVolume", 85).coerceIn(0, 100),
            audioBackend = obj.optString("audioBackend", "Auto"),
            audioLatency = obj.optString("audioLatency", "Medium"),
            saveStateSlot = obj.optInt("saveStateSlot", 0).coerceIn(0, 4),
            autoSaveState = obj.optBoolean("autoSaveState", false),
            showFpsCounter = obj.optBoolean("showFpsCounter", true),
            hideTouchControls = obj.optBoolean("hideTouchControls", false),
            touchOpacityPct = obj.optInt("touchOpacityPct", 70).coerceIn(10, 100),
            touchLayout = obj.optString("touchLayout", "standard"),
            analogSensitivity = obj.optDouble("analogSensitivity", 1.0).toFloat().coerceIn(0.5f, 2.0f),
            deadzonePct = obj.optInt("deadzonePct", 12).coerceIn(0, 40),
            vibrationEnabled = obj.optBoolean("vibrationEnabled", true),
        )
    }

    fun applyPresetToJson(rawJson: String?, presetId: String): String {
        val obj = runCatching {
            if (rawJson.isNullOrBlank()) JSONObject() else JSONObject(rawJson)
        }.getOrDefault(JSONObject())

        when (presetId) {
            "battery_saver" -> obj
                .put("preset", "battery_saver")
                .put("renderingResolution", 1)
                .put("frameskipping", 1)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Nearest")
                .put("anisotropicFiltering", 0)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", true)
                .put("splineBezierQuality", 0)

            "performance" -> obj
                .put("preset", "performance")
                .put("renderingResolution", 1)
                .put("frameskipping", 1)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Linear")
                .put("anisotropicFiltering", 0)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", false)
                .put("bufferedRendering", false)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", true)
                .put("splineBezierQuality", 0)

            "high_graphics" -> obj
                .put("preset", "high_graphics")
                .put("renderingResolution", 3)
                .put("frameskipping", 0)
                .put("autoFrameskip", false)
                .put("textureFiltering", "Linear")
                .put("anisotropicFiltering", 16)
                .put("textureScalingLevel", 2)
                .put("textureScalingType", "xBRZ")
                .put("deposterize", true)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", false)
                .put("splineBezierQuality", 2)

            else -> obj
                .put("preset", "balanced")
                .put("renderingResolution", 2)
                .put("frameskipping", 0)
                .put("autoFrameskip", true)
                .put("textureFiltering", "Auto")
                .put("anisotropicFiltering", 4)
                .put("textureScalingLevel", 1)
                .put("deposterize", false)
                .put("vsyncEnabled", true)
                .put("bufferedRendering", true)
                .put("softwareSkinning", true)
                .put("lazyTextureCaching", false)
                .put("splineBezierQuality", 1)
        }
        return obj.toString()
    }

    fun buildIniContent(cfg: ConfigValues): String {
        val backendCode = if (cfg.renderingBackend == "Vulkan") 3 else 0
        val filterCode = when (cfg.textureFiltering) {
            "Nearest" -> 2
            "Linear" -> 3
            else -> 1
        }
        val afLevel = when (cfg.anisotropicFiltering) {
            0 -> 0
            2 -> 1
            4 -> 2
            8 -> 3
            else -> 4
        }
        val texScaleTypeCode = when (cfg.textureScalingType) {
            "Hybrid" -> 1
            "Bicubic" -> 2
            "HybridBicubic" -> 3
            else -> 0 // xBRZ
        }
        val audioBackendCode = when (cfg.audioBackend) {
            "OpenSL ES" -> 1
            "AAudio" -> 2
            else -> 0
        }
        val audioLatencyCode = when (cfg.audioLatency) {
            "Low" -> 0
            "High" -> 2
            else -> 1
        }
        val globalVolume = Math.round(cfg.audioVolume * 0.1f).coerceIn(0, 10)
        val deadzoneValue = String.format(java.util.Locale.US, "%.2f", cfg.deadzonePct / 100.0)
        val sensitivityValue = String.format(java.util.Locale.US, "%.2f", cfg.analogSensitivity)

        return buildString {
            appendLine("# Generated by NEXORA Integrated PSP Emulator (PPSSPP GPL-2.0-or-later)")
            appendLine("# Preset: \${cfg.preset}")
            appendLine("[Graphics]")
            appendLine("GraphicsBackend = $backendCode (\${cfg.renderingBackend})")
            appendLine("InternalResolution = \${cfg.renderingResolution}")
            appendLine("RenderingMode = \${if (cfg.bufferedRendering) 1 else 0}")
            appendLine("FrameSkip = \${cfg.frameskipping}")
            appendLine("AutoFrameSkip = \${if (cfg.autoFrameskip) "True" else "False"}")
            appendLine("TextureFiltering = $filterCode")
            appendLine("AnisotropyLevel = $afLevel")
            appendLine("TexScalingLevel = \${cfg.textureScalingLevel}")
            appendLine("TexScalingType = $texScaleTypeCode")
            appendLine("TexDeposterize = \${if (cfg.deposterize) "True" else "False"}")
            appendLine("VSyncInterval = \${if (cfg.vsyncEnabled) "True" else "False"}")
            appendLine("SoftwareSkinning = \${if (cfg.softwareSkinning) "True" else "False"}")
            appendLine("LazyTextureCaching = \${if (cfg.lazyTextureCaching) "True" else "False"}")
            appendLine("SplineBezierQuality = \${cfg.splineBezierQuality}")
            appendLine("ShowFPSCounter = \${if (cfg.showFpsCounter) 1 else 0}")
            appendLine("DisplayStretch = \${if (cfg.displayScaling == "Stretch") "True" else "False"}")
            appendLine()
            appendLine("[Sound]")
            appendLine("Enable = \${if (cfg.audioEnabled) "True" else "False"}")
            appendLine("GlobalVolume = $globalVolume")
            appendLine("AudioBackend = $audioBackendCode")
            appendLine("AudioLatency = $audioLatencyCode")
            appendLine()
            appendLine("[Control]")
            appendLine("ShowTouchControls = \${if (cfg.hideTouchControls) "False" else "True"}")
            appendLine("TouchButtonOpacity = \${cfg.touchOpacityPct}")
            appendLine("AnalogDeadzone = $deadzoneValue")
            appendLine("AnalogSensitivity = $sensitivityValue")
            appendLine("HapticFeedback = \${if (cfg.vibrationEnabled) "True" else "False"}")
            appendLine()
            appendLine("[General]")
            appendLine("StateSlot = \${cfg.saveStateSlot}")
            appendLine("AutoLoadSaveState = \${if (cfg.autoSaveState) 1 else 0}")
        }
    }

    fun writeToPspSystemDir(context: Context, rawSettingsJson: String?): File? {
        return runCatching {
            val pspRoot = PspNativeBridge.getPspRootDir(context)
            val iniFile = File(pspRoot, "SYSTEM/ppsspp.ini")
            val cfg = parseConfig(rawSettingsJson, PspNativeBridge.isVulkanSupported(context))
            iniFile.writeText(buildIniContent(cfg), Charsets.UTF_8)
            iniFile
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspSaveManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Manajer Save State (slot 1–5), Save Data (PSP/SAVEDATA), Auto Save, serta Backup & Restore ZIP berbasis SAF dengan proteksi Zip-Slip.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.net.Uri
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Mengelola seluruh data simpanan PSP milik pengguna di penyimpanan internal
 * aplikasi (filesDir/ppsspp/PSP/) dan backup/restore aman lewat SAF URI.
 */
class PspSaveManager(private val context: Context) {

    companion object {
        private const val MAX_RESTORE_BYTES = 512L * 1024L * 1024L
        private const val MAX_RESTORE_ENTRIES = 2000
    }

    private fun pspRoot(): File = PspNativeBridge.getPspRootDir(context)

    fun listSaveOverviewJson(): String {
        val root = pspRoot()
        val stateDir = File(root, "PPSSPP_STATE")
        val saveDataDir = File(root, "SAVEDATA")

        val stateArr = JSONArray()
        stateDir.listFiles()?.sortedByDescending { it.lastModified() }?.forEach { f ->
            if (f.isFile && (f.name.endsWith(".ppst") || f.name.endsWith(".jpg"))) {
                stateArr.put(
                    JSONObject()
                        .put("name", f.name)
                        .put("sizeBytes", f.length())
                        .put("updatedAtMs", f.lastModified())
                )
            }
        }

        val dataArr = JSONArray()
        saveDataDir.listFiles()?.sortedByDescending { it.lastModified() }?.forEach { dir ->
            if (dir.isDirectory) {
                val totalBytes = dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
                dataArr.put(
                    JSONObject()
                        .put("folderName", dir.name)
                        .put("sizeBytes", totalBytes)
                        .put("updatedAtMs", dir.lastModified())
                )
            }
        }

        return JSONObject()
            .put("ok", true)
            .put("saveStates", stateArr)
            .put("saveDataFolders", dataArr)
            .put("storagePath", root.absolutePath)
            .toString()
    }

    fun backupToSafUri(destUri: Uri): String {
        return try {
            val root = pspRoot()
            val folders = listOf("PPSSPP_STATE", "SAVEDATA", "SYSTEM")
            var fileCount = 0
            context.contentResolver.openOutputStream(destUri)?.use { os ->
                ZipOutputStream(BufferedOutputStream(os)).use { zos ->
                    for (folder in folders) {
                        val baseDir = File(root, folder)
                        if (!baseDir.exists()) continue
                        baseDir.walkTopDown().filter { it.isFile }.forEach { file ->
                            val relPath = "\$folder/\${file.relativeTo(baseDir).path.replace('\\\\', '/')}"
                            val entry = ZipEntry(relPath)
                            zos.putNextEntry(entry)
                            FileInputStream(file).use { fis -> fis.copyTo(zos) }
                            zos.closeEntry()
                            fileCount++
                        }
                    }
                }
            } ?: return JSONObject()
                .put("ok", false)
                .put("message", "Tidak dapat membuka lokasi backup SAF.")
                .toString()

            JSONObject()
                .put("ok", true)
                .put("fileCount", fileCount)
                .put("message", "Backup selesai ($fileCount file disimpan).")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("message", "Gagal membuat backup save data: \${err.message ?: "kesalahan I/O"}")
                .toString()
        }
    }

    /**
     * Memulihkan arsip backup ZIP save data dengan perlindungan Zip-Slip,
     * batas jumlah file, dan batas ukuran ekstraksi.
     */
    fun restoreFromSafUri(srcUri: Uri): String {
        return try {
            val root = pspRoot().canonicalFile
            var totalBytes = 0L
            var entryCount = 0
            val allowedRoots = setOf("PPSSPP_STATE", "SAVEDATA", "SYSTEM")

            context.contentResolver.openInputStream(srcUri)?.use { ins ->
                ZipInputStream(BufferedInputStream(ins)).use { zis ->
                    var entry = zis.nextEntry
                    while (entry != null) {
                        if (!entry.isDirectory) {
                            entryCount++
                            if (entryCount > MAX_RESTORE_ENTRIES) {
                                throw SecurityException("Arsip backup melebihi batas jumlah file.")
                            }
                            val cleanName = entry.name.replace('\\\\', '/').trimStart('/')
                            val topFolder = cleanName.substringBefore('/')
                            if (topFolder !in allowedRoots || cleanName.contains("..")) {
                                zis.closeEntry()
                                entry = zis.nextEntry
                                continue
                            }
                            val target = File(root, cleanName).canonicalFile
                            if (!target.path.startsWith(root.path + File.separator)) {
                                throw SecurityException("Entri arsip tidak valid (path traversal).")
                            }
                            target.parentFile?.mkdirs()
                            FileOutputStream(target).use { fos ->
                                val buf = ByteArray(8192)
                                while (true) {
                                    val r = zis.read(buf)
                                    if (r <= 0) break
                                    totalBytes += r
                                    if (totalBytes > MAX_RESTORE_BYTES) {
                                        throw SecurityException("Ukuran backup melebihi batas keamanan 512 MB.")
                                    }
                                    fos.write(buf, 0, r)
                                }
                            }
                        }
                        zis.closeEntry()
                        entry = zis.nextEntry
                    }
                }
            } ?: return JSONObject()
                .put("ok", false)
                .put("message", "Tidak dapat membaca file backup SAF.")
                .toString()

            JSONObject()
                .put("ok", true)
                .put("restoredFiles", entryCount)
                .put("message", "Restore selesai ($entryCount file dipulihkan).")
                .toString()
        } catch (err: SecurityException) {
            JSONObject()
                .put("ok", false)
                .put("message", err.message ?: "File backup ditolak oleh validasi keamanan.")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("message", "Gagal memulihkan backup: \${err.message ?: "arsip rusak"}")
                .toString()
        }
    }

    fun deleteSaveState(fileName: String): Boolean {
        if (fileName.contains('/') || fileName.contains('\\\\') || fileName.contains("..")) return false
        val file = File(File(pspRoot(), "PPSSPP_STATE"), fileName)
        return file.isFile && file.delete()
    }

    fun computeSha256(file: File): String? {
        return runCatching {
            val md = MessageDigest.getInstance("SHA-256")
            FileInputStream(file).use { fis ->
                val buf = ByteArray(8192)
                while (true) {
                    val r = fis.read(buf)
                    if (r <= 0) break
                    md.update(buf, 0, r)
                }
            }
            md.digest().joinToString("") { "%02x".format(it) }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PpssppIntegrationManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Manajer peluncuran emulator PSP terintegrasi (in-process) melalui PspEmulatorActivity tanpa Intent aplikasi eksternal PPSSPP.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import org.json.JSONObject

/**
 * Mengelola status dan peluncuran game PSP secara in-process di dalam NEXORA.
 * TIDAK menjalankan aplikasi PPSSPP eksternal via Intent.
 */
class PpssppIntegrationManager(private val context: Context) {

    data class PpssppStatus(
        val installed: Boolean,
        val packageName: String?,
        val edition: String,
        val versionName: String?,
        val supportedAbis: List<String>,
        val loadedAbi: String?,
        val vulkanSupported: Boolean,
        val gles3Supported: Boolean,
    )

    companion object {
        const val INTEGRATED_ACTIVITY_CLASS = "com.nexora.desktop.psp.PspEmulatorActivity"
        const val EXTRA_GAME_URI = "nexora.psp.GAME_URI"
        const val EXTRA_GAME_TITLE = "nexora.psp.GAME_TITLE"
        const val EXTRA_GAME_ID = "nexora.psp.GAME_ID"
        const val EXTRA_SETTINGS_JSON = "nexora.psp.SETTINGS_JSON"
        const val UPSTREAM_REPO_URL = PspNativeBridge.PPSSPP_UPSTREAM_REPO

        val SUPPORTED_EXTENSIONS = setOf("iso", "cso", "pbp", "elf", "prx")
    }

    fun detectInstalledPpsspp(): PpssppStatus {
        val core = PspNativeBridge.probeStatus(context)
        return PpssppStatus(
            installed = core.coreAvailable,
            packageName = context.packageName,
            edition = if (core.coreAvailable) {
                "PPSSPP Integrated (\${core.coreVersion})"
            } else {
                "Core Belum Dikompilasi"
            },
            versionName = core.coreVersion,
            supportedAbis = core.supportedAbis,
            loadedAbi = core.loadedAbi,
            vulkanSupported = core.vulkanSupported,
            gles3Supported = core.gles3Supported,
        )
    }

    fun getStatusJson(): String = PspNativeBridge.getStatusJson(context)

    /**
     * Meluncurkan game PSP milik pengguna di dalam proses NEXORA (PspEmulatorActivity).
     * Jika libppsspp_jni.so belum dikompilasi ke APK ini, mengembalikan status jujur
     * tanpa membuka aplikasi eksternal dan tanpa simulasi palsu.
     */
    fun launchGameUri(
        rawUri: String,
        gameTitle: String? = null,
        gameId: String? = null,
        settingsJson: String? = null,
    ): String {
        val core = PspNativeBridge.probeStatus(context)
        if (!core.coreAvailable) {
            return JSONObject()
                .put("ok", false)
                .put("reason", core.reason ?: "native_core_not_bundled")
                .put(
                    "message",
                    "Core native PPSSPP (\${core.coreVersion}) belum dikemas pada APK ini. " +
                        "Jalankan workflow GitHub Actions 'NEXORA PSP Emulator Build' untuk mengompilasi " +
                        "libppsspp_jni.so untuk arm64-v8a & armeabi-v7a."
                )
                .put("deviceAbi", core.deviceAbi)
                .put("upstreamRepo", UPSTREAM_REPO_URL)
                .toString()
        }

        val trimmed = rawUri.trim()
        if (trimmed.isEmpty()) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "invalid_uri")
                .put("message", "URI game kosong. Pindai ulang folder game melalui SAF.")
                .toString()
        }

        val parsedUri = runCatching { Uri.parse(trimmed) }.getOrNull()
        val scheme = parsedUri?.scheme?.lowercase().orEmpty()
        if (parsedUri == null || (scheme != "content" && scheme != "file")) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "unsupported_scheme")
                .put("message", "Gunakan file game dari pemilih folder SAF (skema content://).")
                .toString()
        }

        // Tulis ppsspp.ini nyata sebelum masuk ke Activity emulator.
        val iniFile = PspEmulatorConfig.writeToPspSystemDir(context, settingsJson)

        val intent = Intent().apply {
            setClassName(context.packageName, INTEGRATED_ACTIVITY_CLASS)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            putExtra(EXTRA_GAME_URI, trimmed)
            putExtra(EXTRA_GAME_TITLE, gameTitle ?: "PSP Game")
            putExtra(EXTRA_GAME_ID, gameId ?: "")
            putExtra(EXTRA_SETTINGS_JSON, settingsJson ?: "{}")
            data = parsedUri
        }

        return try {
            context.startActivity(intent)
            JSONObject()
                .put("ok", true)
                .put("coreMode", "integrated")
                .put("loadedAbi", core.loadedAbi ?: JSONObject.NULL)
                .put("iniWritten", iniFile?.absolutePath ?: JSONObject.NULL)
                .put("message", "Membuka \${gameTitle ?: "game PSP"} di emulator terintegrasi NEXORA.")
                .toString()
        } catch (err: Exception) {
            JSONObject()
                .put("ok", false)
                .put("reason", "launch_failed")
                .put("message", "Gagal membuka PspEmulatorActivity: \${err.message ?: "tidak tersedia"}")
                .toString()
        }
    }

    fun openSourceRepository(): Boolean {
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(UPSTREAM_REPO_URL)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun openCoreSettings(): Boolean {
        val core = PspNativeBridge.probeStatus(context)
        if (!core.coreAvailable) return false
        return runCatching {
            val intent = Intent().apply {
                setClassName(context.packageName, INTEGRATED_ACTIVITY_CLASS)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                putExtra("nexora.psp.OPEN_MENU_ONLY", true)
            }
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun getAndroidApiLevel(): Int = Build.VERSION.SDK_INT
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspSafGameScanner.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Pemindai folder game PSP berbasis SAF (ACTION_OPEN_DOCUMENT_TREE) untuk ISO/CSO/PBP/ELF/PRX tanpa menghapus atau memindahkan file pengguna, membaca DISC_ID dan artwork lokal.',
    content: `package com.nexora.system.pshub

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.Locale

/**
 * Scanner SAF aman untuk Android 10+ (API 29+). Tidak pernah menggunakan
 * hardcoded path /storage/emulated/0/ dan tidak pernah memodifikasi file asli.
 */
class PspSafGameScanner(private val context: Context) {

    companion object {
        private const val MAX_SCAN_DEPTH = 4
        private const val MAX_GAMES = 250
        private const val MAX_COVER_BYTES = 256 * 1024
        private val DISC_ID_REGEX = Regex("(?:^|[^A-Za-z0-9])((?:ULUS|ULES|UCUS|UCES|ULJM|NPJH|NPUG|NPUH|NPEG|NPEZ|NPUZ|UCAS|ULAS)-?\\\\d{5})(?=[^A-Za-z0-9]|$)", RegexOption.IGNORE_CASE)
    }

    fun takePersistablePermission(treeUri: Uri, flags: Int): Boolean {
        val readFlag = flags and Intent.FLAG_GRANT_READ_URI_PERMISSION
        val effectiveFlag = if (readFlag != 0) readFlag else Intent.FLAG_GRANT_READ_URI_PERMISSION
        return runCatching {
            context.contentResolver.takePersistableUriPermission(treeUri, effectiveFlag)
            true
        }.getOrDefault(false)
    }

    fun scanFolderTreeJson(treeUri: Uri, persisted: Boolean): String {
        val games = mutableListOf<JSONObject>()
        val coversByStem = mutableMapOf<String, Uri>()
        val rawFiles = mutableListOf<Triple<Uri, String, Long>>()
        val seenDuplicateKeys = mutableSetOf<String>()
        var duplicateCount = 0

        try {
            val rootDocId = DocumentsContract.getTreeDocumentId(treeUri)
            collectEntries(treeUri, rootDocId, 0, rawFiles, coversByStem)
        } catch (err: SecurityException) {
            return JSONObject()
                .put("ok", false)
                .put("status", "permission_denied")
                .put("message", "Izin folder SAF ditolak atau dicabut. Pilih ulang folder game.")
                .put("detail", err.message ?: "")
                .toString()
        } catch (err: Exception) {
            return JSONObject()
                .put("ok", false)
                .put("status", "scan_error")
                .put("message", "Gagal memindai folder game.")
                .put("detail", err.message ?: "")
                .toString()
        }

        for ((fileUri, displayName, sizeBytes) in rawFiles) {
            if (games.size >= MAX_GAMES) break
            val ext = displayName.substringAfterLast('.', "").lowercase(Locale.ROOT)
            if (ext !in PpssppIntegrationManager.SUPPORTED_EXTENSIONS) continue

            val stem = displayName.substringBeforeLast('.', displayName)
            val normalizedTitle = stem.replace('_', ' ').replace(Regex("\\\\s+"), " ").trim()
            val headerDiscId = readIsoDiscId(fileUri, ext)
            val fallbackDiscId = DISC_ID_REGEX.find(displayName)?.groupValues?.getOrNull(1)?.uppercase(Locale.ROOT)?.replace("-", "")
            val gameId = headerDiscId ?: fallbackDiscId ?: ""

            val dupKey = if (gameId.isNotEmpty()) "id:$gameId" else "fs:\${normalizedTitle.lowercase(Locale.ROOT)}:$sizeBytes"
            val isDuplicate = !seenDuplicateKeys.add(dupKey)
            if (isDuplicate) duplicateCount++

            val coverUri = coversByStem[stem.lowercase(Locale.ROOT)]
            val coverDataUrl = coverUri?.let { readCoverDataUrl(it) }

            games.add(
                JSONObject()
                    .put("uri", fileUri.toString())
                    .put("fileName", displayName)
                    .put("title", normalizedTitle)
                    .put("gameId", if (gameId.isNotEmpty()) gameId else JSONObject.NULL)
                    .put("format", ext.uppercase(Locale.ROOT))
                    .put("sizeBytes", sizeBytes)
                    .put("isDuplicate", isDuplicate)
                    .put("coverDataUrl", coverDataUrl ?: JSONObject.NULL)
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("status", "completed")
            .put("treeUri", treeUri.toString())
            .put("persisted", persisted)
            .put("totalScanned", games.size)
            .put("duplicateCount", duplicateCount)
            .put("games", JSONArray(games))
            .toString()
    }

    private fun collectEntries(
        treeUri: Uri,
        parentDocId: String,
        depth: Int,
        outGames: MutableList<Triple<Uri, String, Long>>,
        outCovers: MutableMap<String, Uri>,
    ) {
        if (depth > MAX_SCAN_DEPTH || outGames.size >= MAX_GAMES * 2) return
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val projection = arrayOf(
            DocumentsContract.Document.COLUMN_DOCUMENT_ID,
            DocumentsContract.Document.COLUMN_DISPLAY_NAME,
            DocumentsContract.Document.COLUMN_MIME_TYPE,
            DocumentsContract.Document.COLUMN_SIZE,
        )
        context.contentResolver.query(childrenUri, projection, null, null, null)?.use { cursor ->
            val idIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DOCUMENT_ID)
            val nameIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_DISPLAY_NAME)
            val mimeIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_MIME_TYPE)
            val sizeIdx = cursor.getColumnIndexOrThrow(DocumentsContract.Document.COLUMN_SIZE)
            while (cursor.moveToNext()) {
                val docId = cursor.getString(idIdx) ?: continue
                val name = cursor.getString(nameIdx) ?: continue
                val mime = cursor.getString(mimeIdx) ?: ""
                val size = if (cursor.isNull(sizeIdx)) 0L else cursor.getLong(sizeIdx)
                val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
                if (mime == DocumentsContract.Document.MIME_TYPE_DIR) {
                    collectEntries(treeUri, docId, depth + 1, outGames, outCovers)
                } else {
                    val ext = name.substringAfterLast('.', "").lowercase(Locale.ROOT)
                    if (ext in setOf("png", "jpg", "jpeg", "webp")) {
                        val stem = name.substringBeforeLast('.', name).lowercase(Locale.ROOT)
                        outCovers.putIfAbsent(stem, docUri)
                    } else if (ext in PpssppIntegrationManager.SUPPORTED_EXTENSIONS) {
                        outGames.add(Triple(docUri, name, size))
                    }
                }
            }
        }
    }

    private fun readIsoDiscId(uri: Uri, ext: String): String? {
        if (ext != "iso") return null
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val buf = ByteArray(128 * 1024)
                var readTotal = 0
                while (readTotal < buf.size) {
                    val r = stream.read(buf, readTotal, buf.size - readTotal)
                    if (r <= 0) break
                    readTotal += r
                }
                val text = String(buf, 0, readTotal, Charsets.ISO_8859_1)
                DISC_ID_REGEX.find(text)?.groupValues?.getOrNull(1)?.uppercase(Locale.ROOT)?.replace("-", "")
            }
        }.getOrNull()
    }

    private fun readCoverDataUrl(uri: Uri): String? {
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { stream ->
                val out = ByteArrayOutputStream()
                val tmp = ByteArray(8192)
                var total = 0
                while (true) {
                    val r = stream.read(tmp)
                    if (r <= 0) break
                    total += r
                    if (total > MAX_COVER_BYTES) return null
                    out.write(tmp, 0, r)
                }
                val mime = context.contentResolver.getType(uri) ?: "image/png"
                val b64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                "data:$mime;base64,$b64"
            }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PsHubLibraryStore.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Penyimpanan lokal SharedPreferences JSON untuk library game PSP, folder SAF tersimpan, pengaturan emulator terintegrasi, dan profil controller.',
    content: `package com.nexora.system.pshub

import android.content.Context

class PsHubLibraryStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    companion object {
        private const val PREFS_NAME = "nexora_pshub_store_v1"
        private const val KEY_LIBRARY_JSON = "library_json"
        private const val KEY_SETTINGS_JSON = "ppsspp_settings_json"
        private const val KEY_CONTROLLER_JSON = "ppsspp_controller_json"
        private const val KEY_LAST_TREE_URI = "last_tree_uri"
    }

    fun getLibraryJson(): String = prefs.getString(KEY_LIBRARY_JSON, "[]") ?: "[]"

    fun saveLibraryJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_LIBRARY_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getSettingsJson(): String = prefs.getString(KEY_SETTINGS_JSON, "{}") ?: "{}"

    fun saveSettingsJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_SETTINGS_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getControllerProfileJson(): String = prefs.getString(KEY_CONTROLLER_JSON, "{}") ?: "{}"

    fun saveControllerProfileJson(rawJson: String): Boolean {
        return runCatching {
            prefs.edit().putString(KEY_CONTROLLER_JSON, rawJson).apply()
            true
        }.getOrDefault(false)
    }

    fun getLastTreeUri(): String = prefs.getString(KEY_LAST_TREE_URI, "") ?: ""

    fun saveLastTreeUri(uri: String) {
        prefs.edit().putString(KEY_LAST_TREE_URI, uri).apply()
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/psp/PspEmulatorActivity.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'Activity fullscreen in-process untuk menjalankan core PPSSPP native (libppsspp_jni.so) di dalam proses NEXORA, lengkap dengan Virtual Controller, Gamepad mapping, dan Overlay HUD Save/Load State.',
    content: `package com.nexora.desktop.psp

import android.content.Intent
import android.graphics.Color
import android.net.Uri
import android.os.Bundle
import android.view.Gravity
import android.view.KeyEvent
import android.view.MotionEvent
import android.view.SurfaceHolder
import android.view.SurfaceView
import android.view.View
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import com.nexora.system.pshub.PpssppIntegrationManager
import com.nexora.system.pshub.PspEmulatorConfig
import com.nexora.system.pshub.PspNativeBridge
import com.nexora.system.pshub.PsHubLibraryStore

/**
 * Host Activity fullscreen in-process untuk emulator PSP terintegrasi NEXORA.
 *
 * Saat libppsspp_jni.so dan org.ppsspp.ppsspp.PpssppActivity dikemas dari
 * workflow GitHub Actions 'NEXORA PSP Emulator Build', Activity ini menulis
 * ppsspp.ini dan meneruskan kontrol/URI game ke core native di dalam proses
 * yang sama (tanpa Intent ke aplikasi PPSSPP eksternal).
 *
 * Jika library native belum tersedia di APK ini, menampilkan status jujur
 * dan tidak pernah mensimulasikan frame emulator palsu.
 */
class PspEmulatorActivity : ComponentActivity(), SurfaceHolder.Callback {

    private lateinit var store: PsHubLibraryStore
    private lateinit var config: PspEmulatorConfig.ConfigValues
    private var gameUri: Uri? = null
    private var gameTitle: String = "PSP Game"
    private var touchControlsVisible: Boolean = true
    private var hudOverlay: LinearLayout? = null
    private var touchLayer: FrameLayout? = null
    private var surfaceView: SurfaceView? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        WindowInsetsControllerCompat(window, window.decorView).apply {
            hide(WindowInsetsCompat.Type.systemBars())
            systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        }

        store = PsHubLibraryStore(this)
        val settingsJson = intent.getStringExtra(PpssppIntegrationManager.EXTRA_SETTINGS_JSON)
            ?: store.getSettingsJson()
        config = PspEmulatorConfig.parseConfig(settingsJson, PspNativeBridge.isVulkanSupported(this))
        touchControlsVisible = !config.hideTouchControls
        gameTitle = intent.getStringExtra(PpssppIntegrationManager.EXTRA_GAME_TITLE) ?: "PSP Game"
        gameUri = intent.getStringExtra(PpssppIntegrationManager.EXTRA_GAME_URI)
            ?.takeIf { it.isNotBlank() }
            ?.let { runCatching { Uri.parse(it) }.getOrNull() }
            ?: intent.data

        val coreStatus = PspNativeBridge.probeStatus(this)
        if (!coreStatus.coreAvailable) {
            setContentView(buildHonestUnavailableView(coreStatus))
            return
        }

        // Pastikan ppsspp.ini terbaru ditulis sebelum core dimulai.
        PspEmulatorConfig.writeToPspSystemDir(this, settingsJson)

        val root = FrameLayout(this).apply {
            setBackgroundColor(Color.parseColor("#040818"))
        }

        val sv = SurfaceView(this).apply {
            holder.addCallback(this@PspEmulatorActivity)
        }
        surfaceView = sv
        root.addView(
            sv,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        // Overlay Virtual Controller (dapat disembunyikan pengguna).
        val controls = buildVirtualControlsLayer()
        touchLayer = controls
        controls.visibility = if (touchControlsVisible) View.VISIBLE else View.GONE
        root.addView(
            controls,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT
            )
        )

        // Tombol kecil NEXORA Overlay di pojok atas.
        val menuToggle = Button(this).apply {
            text = "NEXORA"
            textSize = 11f
            setTextColor(Color.WHITE)
            setBackgroundColor(Color.argb(170, 12, 34, 84))
            setOnClickListener {
                hudOverlay?.visibility = if (hudOverlay?.visibility == View.VISIBLE) View.GONE else View.VISIBLE
            }
        }
        root.addView(
            menuToggle,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.TOP or Gravity.CENTER_HORIZONTAL
            ).apply { topMargin = 16 }
        )

        val hud = buildQuickHudOverlay(coreStatus.loadedAbi ?: coreStatus.deviceAbi)
        hudOverlay = hud
        hud.visibility = View.GONE
        root.addView(
            hud,
            FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.WRAP_CONTENT,
                FrameLayout.LayoutParams.WRAP_CONTENT,
                Gravity.CENTER
            )
        )

        setContentView(root)

        // Jika PpssppActivity tertanam in-process dari source resmi GPL-2.0-or-later,
        // teruskan URI game dengan READ grant di dalam package NEXORA yang sama.
        if (coreStatus.embeddedActivityPresent && gameUri != null &&
            !intent.getBooleanExtra("nexora.psp.OPEN_MENU_ONLY", false)
        ) {
            runCatching {
                val inner = Intent().apply {
                    setClassName(packageName, PspNativeBridge.PPSSPP_EMBEDDED_ACTIVITY_CLASS)
                    action = Intent.ACTION_VIEW
                    setDataAndType(gameUri, "application/octet-stream")
                    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                    putExtra("org.ppsspp.ppsspp.Args", gameUri.toString())
                }
                startActivity(inner)
            }
        }
    }

    private fun buildHonestUnavailableView(status: PspNativeBridge.CoreStatus): View {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            gravity = Gravity.CENTER
            setBackgroundColor(Color.parseColor("#040818"))
            setPadding(48, 48, 48, 48)

            addView(TextView(context).apply {
                text = "NEXORA Integrated PSP Core Belum Dikompilasi"
                textSize = 20f
                setTextColor(Color.WHITE)
                gravity = Gravity.CENTER
            })
            addView(TextView(context).apply {
                text = buildString {
                    appendLine()
                    appendLine("Game: $gameTitle")
                    appendLine("ABI Proses: \${status.deviceAbi} (\${if (status.is64BitProcess) "64-bit" else "32-bit"})")
                    appendLine("Vulkan: \${if (status.vulkanSupported) "Didukung" else "Tidak tersedia"} · GLES 3.0: \${if (status.gles3Supported) "Ya" else "Tidak"}")
                    appendLine("Alasan: \${status.reason ?: "native_core_not_bundled"}")
                    appendLine()
                    appendLine("Tidak ada emulator palsu atau Intent PPSSPP eksternal yang dijalankan.")
                    appendLine("Jalankan GitHub Actions 'NEXORA PSP Emulator Build' untuk mengompilasi")
                    appendLine("libppsspp_jni.so (\${status.coreVersion}) bagi arm64-v8a dan armeabi-v7a.")
                }
                textSize = 13f
                setTextColor(Color.parseColor("#CBD5E1"))
                gravity = Gravity.CENTER
            })
            addView(Button(context).apply {
                text = "Kembali ke PlayStation Hub"
                setOnClickListener { finish() }
            })
        }
    }

    private fun buildVirtualControlsLayer(): FrameLayout {
        val alpha = (config.touchOpacityPct / 100f).coerceIn(0.1f, 1f)
        return FrameLayout(this).apply {
            val dpad = TextView(context).apply {
                text = "D-PAD"
                setTextColor(Color.argb((alpha * 220).toInt(), 224, 242, 254))
                setBackgroundColor(Color.argb((alpha * 80).toInt(), 14, 116, 144))
                setPadding(40, 40, 40, 40)
            }
            addView(
                dpad,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.START
                ).apply { leftMargin = 40; bottomMargin = 48 }
            )

            val face = TextView(context).apply {
                text = "△ □ ○ ×"
                setTextColor(Color.argb((alpha * 220).toInt(), 224, 242, 254))
                setBackgroundColor(Color.argb((alpha * 80).toInt(), 59, 130, 246))
                setPadding(36, 36, 36, 36)
            }
            addView(
                face,
                FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    FrameLayout.LayoutParams.WRAP_CONTENT,
                    Gravity.BOTTOM or Gravity.END
                ).apply { rightMargin = 40; bottomMargin = 48 }
            )
        }
    }

    private fun buildQuickHudOverlay(activeAbi: String): LinearLayout {
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(235, 6, 16, 43))
            setPadding(32, 24, 32, 24)

            addView(TextView(context).apply {
                text = "$gameTitle · ABI: $activeAbi"
                setTextColor(Color.WHITE)
                textSize = 14f
            })
            addView(Button(context).apply {
                text = "Save State (Slot \${config.saveStateSlot + 1})"
                setOnClickListener {
                    PspNativeBridge.sendNativeMessage("savestate_save", config.saveStateSlot.toString())
                }
            })
            addView(Button(context).apply {
                text = "Load State (Slot \${config.saveStateSlot + 1})"
                setOnClickListener {
                    PspNativeBridge.sendNativeMessage("savestate_load", config.saveStateSlot.toString())
                }
            })
            addView(Button(context).apply {
                text = "Tampilkan / Sembunyikan Kontrol Sentuh"
                setOnClickListener {
                    touchControlsVisible = !touchControlsVisible
                    touchLayer?.visibility = if (touchControlsVisible) View.VISIBLE else View.GONE
                }
            })
            addView(Button(context).apply {
                text = "Lanjutkan"
                setOnClickListener { hudOverlay?.visibility = View.GONE }
            })
            addView(Button(context).apply {
                text = "Keluar ke Hub"
                setOnClickListener { finish() }
            })
        }
    }

    override fun surfaceCreated(holder: SurfaceHolder) {
        PspNativeBridge.sendNativeMessage("surface_created", gameUri?.toString() ?: "")
    }

    override fun surfaceChanged(holder: SurfaceHolder, format: Int, width: Int, height: Int) {
        PspNativeBridge.sendNativeMessage("surface_resized", "\${width}x\${height}")
    }

    override fun surfaceDestroyed(holder: SurfaceHolder) {
        PspNativeBridge.sendNativeMessage("surface_destroyed", "")
    }

    override fun onKeyDown(keyCode: Int, event: KeyEvent?): Boolean {
        if (event != null && PspNativeBridge.sendNativeMessage("key_down", keyCode.toString())) {
            return true
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent?): Boolean {
        if (event != null && PspNativeBridge.sendNativeMessage("key_up", keyCode.toString())) {
            return true
        }
        return super.onKeyUp(keyCode, event)
    }

    override fun onGenericMotionEvent(event: MotionEvent?): Boolean {
        if (event != null) {
            val deadzone = config.deadzonePct / 100f
            val x = event.getAxisValue(MotionEvent.AXIS_X)
            val y = event.getAxisValue(MotionEvent.AXIS_Y)
            val fx = if (kotlin.math.abs(x) < deadzone) 0f else (x * config.analogSensitivity).coerceIn(-1f, 1f)
            val fy = if (kotlin.math.abs(y) < deadzone) 0f else (y * config.analogSensitivity).coerceIn(-1f, 1f)
            PspNativeBridge.sendNativeMessage("analog_axis", "\${fx},\${fy}")
        }
        return super.onGenericMotionEvent(event)
    }

    override fun onPause() {
        super.onPause()
        if (config.autoSaveState) {
            PspNativeBridge.sendNativeMessage("savestate_save", config.saveStateSlot.toString())
        }
        PspNativeBridge.sendNativeMessage("pause", "")
    }

    override fun onResume() {
        super.onResume()
        PspNativeBridge.sendNativeMessage("resume", "")
    }
}
`,
  },
  {
    path: 'scripts/build_ppsspp_android.sh',
    module: 'scripts',
    language: 'bash',
    description:
      'Skrip build CI resmi untuk mengambil source PPSSPP ter-pin (hrydgard/ppsspp + submodules), mengompilasi libppsspp_jni.so untuk arm64-v8a & armeabi-v7a dengan NDK r27c + CMake 3.22.1, serta mengemas aset runtime non-berhak-cipta.',
    content: `#!/usr/bin/env bash
set -euo pipefail

# Build resmi PPSSPP native core (GPL-2.0-or-later) untuk NEXORA Android.
# Wajib dijalankan pada host Linux dengan Android NDK r27c + CMake 3.22.1 + git.
# TIDAK mengemas game komersial, ISO/CSO, atau file BIOS apa pun.

PROJECT_DIR="\${1:?Usage: build_ppsspp_android.sh <PROJECT_DIR> [PPSSPP_REF]}"
PPSSPP_REF="\${2:-v1.18.1}"
PPSSPP_REPO="https://github.com/hrydgard/ppsspp.git"
WORK_DIR="\${PPSSPP_WORK_DIR:-/tmp/nexora-ppsspp-src}"
OUT_REPORT_DIR="\${PPSSPP_REPORT_DIR:-\${PROJECT_DIR}/build/ppsspp-reports}"

NDK_HOME="\${ANDROID_NDK_HOME:-\${ANDROID_HOME:-}/ndk/27.2.12479018}"
CMAKE_BIN="\${CMAKE_BIN:-\${ANDROID_HOME:-}/cmake/3.22.1/bin/cmake}"
NINJA_BIN="\${NINJA_BIN:-\${ANDROID_HOME:-}/cmake/3.22.1/bin/ninja}"

if [ ! -d "\$NDK_HOME" ]; then
  echo "ERROR: Android NDK r27c tidak ditemukan di \$NDK_HOME" >&2
  exit 1
fi
if [ ! -x "\$CMAKE_BIN" ]; then
  CMAKE_BIN="\$(command -v cmake || true)"
fi
if [ -z "\$CMAKE_BIN" ]; then
  echo "ERROR: CMake 3.22.1 tidak ditemukan." >&2
  exit 1
fi
if [ ! -x "\$NINJA_BIN" ]; then
  NINJA_BIN="\$(command -v ninja || true)"
fi

mkdir -p "\$OUT_REPORT_DIR" "\$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a" "\$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a" "\$PROJECT_DIR/app/src/main/assets/ppsspp"

if [ ! -d "\$WORK_DIR/.git" ]; then
  echo "==> Cloning official PPSSPP (\$PPSSPP_REF) with submodules..."
  git clone --branch "\$PPSSPP_REF" --depth 1 "\$PPSSPP_REPO" "\$WORK_DIR"
else
  echo "==> Updating cached PPSSPP source to \$PPSSPP_REF..."
  git -C "\$WORK_DIR" fetch --depth 1 origin "refs/tags/\$PPSSPP_REF:refs/tags/\$PPSSPP_REF" || true
  git -C "\$WORK_DIR" checkout --force "\$PPSSPP_REF"
fi

git -C "\$WORK_DIR" submodule sync --recursive
git -C "\$WORK_DIR" submodule update --init --recursive --depth 1

PPSSPP_COMMIT="\$(git -C "\$WORK_DIR" rev-parse HEAD)"
echo "PPSSPP pinned ref=\$PPSSPP_REF commit=\$PPSSPP_COMMIT"

build_abi() {
  local ABI="\$1"
  local BUILD_DIR="\${WORK_DIR}/build-nexora-\${ABI}"
  local LD_ALIGN_FLAG="-Wl,-z,max-page-size=4096"
  if [ "\$ABI" = "arm64-v8a" ]; then
    LD_ALIGN_FLAG="-Wl,-z,max-page-size=16384"
  fi

  echo "==> Configuring PPSSPP for ABI=\$ABI (minSdk 29, Vulkan + OpenGL ES)..."
  local GENERATOR_ARGS=()
  if [ -n "\$NINJA_BIN" ]; then
    GENERATOR_ARGS=(-G "Ninja" "-DCMAKE_MAKE_PROGRAM=\$NINJA_BIN")
  fi

  "\$CMAKE_BIN" -S "\$WORK_DIR" -B "\$BUILD_DIR" \
    "\${GENERATOR_ARGS[@]}" \
    -DCMAKE_TOOLCHAIN_FILE="\$NDK_HOME/build/cmake/android.toolchain.cmake" \
    -DANDROID_ABI="\$ABI" \
    -DANDROID_PLATFORM=android-29 \
    -DANDROID_STL=c++_shared \
    -DCMAKE_BUILD_TYPE=Release \
    -DCMAKE_SHARED_LINKER_FLAGS="\$LD_ALIGN_FLAG" \
    -DUSING_QT_UI=OFF \
    -DBUILD_TESTING=OFF \
    -DVULKAN=ON \
    -DOPENGLES=ON \
    -DUSING_GLES2=ON \
    -DHEADLESS=OFF \
    -DUNITTEST=OFF

  echo "==> Compiling ppsspp_jni for ABI=\$ABI..."
  "\$CMAKE_BIN" --build "\$BUILD_DIR" --target ppsspp_jni --parallel "\$(nproc)"

  local SO_FILE
  SO_FILE="\$(find "\$BUILD_DIR" -name "libppsspp_jni.so" -type f | head -n1 || true)"
  if [ -z "\$SO_FILE" ] || [ ! -s "\$SO_FILE" ]; then
    echo "ERROR: libppsspp_jni.so tidak dihasilkan untuk ABI \$ABI" >&2
    exit 1
  fi

  cp "\$SO_FILE" "\$PROJECT_DIR/app/src/main/jniLibs/\$ABI/libppsspp_jni.so"
  echo "Staged libppsspp_jni.so for \$ABI: \$(ls -lh "\$PROJECT_DIR/app/src/main/jniLibs/\$ABI/libppsspp_jni.so")"
}

build_abi "arm64-v8a"
build_abi "armeabi-v7a"

# Validasi ELF class berbeda antara ARM64 (ELF64 AArch64) dan ARMv7 (ELF32 ARM)
READELF="\${NDK_HOME}/toolchains/llvm/prebuilt/linux-x86_64/bin/llvm-readelf"
ARM64_SO="\$PROJECT_DIR/app/src/main/jniLibs/arm64-v8a/libppsspp_jni.so"
ARM32_SO="\$PROJECT_DIR/app/src/main/jniLibs/armeabi-v7a/libppsspp_jni.so"

"\$READELF" -h "\$ARM64_SO" > "\$OUT_REPORT_DIR/elf-ppsspp-arm64.txt"
"\$READELF" -h "\$ARM32_SO" > "\$OUT_REPORT_DIR/elf-ppsspp-armv7.txt"

grep -q "ELF64" "\$OUT_REPORT_DIR/elf-ppsspp-arm64.txt"
grep -q "AArch64" "\$OUT_REPORT_DIR/elf-ppsspp-arm64.txt"
grep -q "ELF32" "\$OUT_REPORT_DIR/elf-ppsspp-armv7.txt"
grep -qE "ARM$" "\$OUT_REPORT_DIR/elf-ppsspp-armv7.txt"

SHA64="\$(sha256sum "\$ARM64_SO" | awk '{print \$1}')"
SHA32="\$(sha256sum "\$ARM32_SO" | awk '{print \$1}')"
if [ "\$SHA64" = "\$SHA32" ]; then
  echo "ERROR: libppsspp_jni.so untuk arm64-v8a dan armeabi-v7a identik!" >&2
  exit 1
fi

# Salin runtime assets resmi PPSSPP (tanpa file game/BIOS)
rm -rf "\$PROJECT_DIR/app/src/main/assets/ppsspp"
mkdir -p "\$PROJECT_DIR/app/src/main/assets/ppsspp"
cp -R "\$WORK_DIR/assets/." "\$PROJECT_DIR/app/src/main/assets/ppsspp/"

# Blokir file game atau BIOS bila ada
if find "\$PROJECT_DIR/app/src/main/assets/ppsspp" \\( -iname "*.iso" -o -iname "*.cso" -o -iname "*.pbp" -o -iname "*bios*" \\) | grep -q .; then
  echo "ERROR: Terdeteksi file game/BIOS terlarang di dalam aset PPSSPP!" >&2
  exit 1
fi

# Salin file lisensi GPL-2.0-or-later resmi dari PPSSPP
if [ -f "\$WORK_DIR/LICENSE.TXT" ]; then
  cp "\$WORK_DIR/LICENSE.TXT" "\$OUT_REPORT_DIR/PPSSPP_LICENSE.TXT"
  cp "\$WORK_DIR/LICENSE.TXT" "\$PROJECT_DIR/app/src/main/assets/ppsspp/LICENSE.TXT"
fi

cat > "\$OUT_REPORT_DIR/ppsspp-build-manifest.json" <<JSON
{
  "repository": "\$PPSSPP_REPO",
  "pinnedRef": "\$PPSSPP_REF",
  "commit": "\$PPSSPP_COMMIT",
  "license": "GPL-2.0-or-later",
  "minSdk": 29,
  "ndk": "27.2.12479018",
  "cmake": "3.22.1",
  "arm64Sha256": "\$SHA64",
  "armv7Sha256": "\$SHA32",
  "distinctAbis": true
}
JSON

echo "PASS: PPSSPP dual-ABI native core staged cleanly (ref=\$PPSSPP_REF commit=\$PPSSPP_COMMIT)."
`,
  },
];
