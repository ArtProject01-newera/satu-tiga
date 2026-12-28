import type { SourceFileEntry } from '../types';

export const dataAndSystemFiles: SourceFileEntry[] = [
  {
    path: 'core/data/build.gradle.kts',
    module: ':core:data',
    language: 'gradle',
    description: 'Modul Room Database dan DataStore Preferences.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.ksp)
}

android {
    namespace = "com.nexora.data"
    compileSdk = 35
    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    api(libs.androidx.room.runtime)
    api(libs.androidx.room.ktx)
    ksp(libs.androidx.room.compiler)
    implementation(libs.androidx.datastore.preferences)
    implementation(libs.kotlinx.coroutines.android)

    testImplementation(libs.junit)
    androidTestImplementation(libs.androidx.junit)
    androidTestImplementation(libs.androidx.room.testing)
}
`,
  },
  {
    path: 'core/data/src/main/java/com/nexora/data/NexoraDatabase.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'Room DB untuk layout ikon desktop, catatan manifest runtime, dan log APK.',
    content: `package com.nexora.data

import android.content.Context
import androidx.room.*
import kotlinx.coroutines.flow.Flow

@Entity(tableName = "desktop_icons")
data class DesktopIconEntity(
    @PrimaryKey val appId: String,
    val label: String,
    val gridCol: Int,
    val gridRow: Int
)

@Entity(tableName = "runtime_records")
data class RuntimeRecordEntity(
    @PrimaryKey val runtimeId: String,
    val displayName: String,
    val version: String,
    val abi: String,
    val expectedSha256: String,
    val verifiedSha256: String?,
    val officialSourceUrl: String,
    val licenseAccepted: Boolean,
    val userConsentGranted: Boolean,
    val state: String,
    val updatedAtEpochMs: Long
)

@Entity(tableName = "window_states")
data class WindowStateEntity(
    @PrimaryKey val id: String,
    val appId: String,
    val title: String,
    val x: Float,
    val y: Float,
    val width: Float,
    val height: Float,
    val restoreX: Float,
    val restoreY: Float,
    val restoreWidth: Float,
    val restoreHeight: Float,
    val isMinimized: Boolean,
    val snapZone: String,
    val zIndex: Int,
    val lifecycleState: String,
    val updatedAtEpochMs: Long
)

@Entity(tableName = "apk_install_history")
data class ApkInstallHistoryEntity(
    @PrimaryKey val id: String,
    val fileName: String,
    val packageName: String,
    val versionLabel: String,
    val sha256: String,
    val arm64Status: String,
    val installStatus: String,
    val statusMessage: String,
    val updatedAtEpochMs: Long
)

@Dao
interface DesktopIconDao {
    @Query("SELECT * FROM desktop_icons ORDER BY gridRow, gridCol")
    fun observeAll(): Flow<List<DesktopIconEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(icons: List<DesktopIconEntity>)

    @Query("DELETE FROM desktop_icons WHERE appId IN (:appIds)")
    suspend fun deleteByIds(appIds: List<String>)
}

@Dao
interface RuntimeRecordDao {
    @Query("SELECT * FROM runtime_records ORDER BY displayName")
    fun observeAll(): Flow<List<RuntimeRecordEntity>>

    @Query("SELECT * FROM runtime_records WHERE runtimeId = :runtimeId LIMIT 1")
    suspend fun getById(runtimeId: String): RuntimeRecordEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(record: RuntimeRecordEntity)

    @Query("DELETE FROM runtime_records WHERE runtimeId = :runtimeId")
    suspend fun deleteById(runtimeId: String)

    @Query("DELETE FROM runtime_records")
    suspend fun deleteAll()
}

@Dao
interface WindowStateDao {
    @Query("SELECT * FROM window_states ORDER BY zIndex ASC")
    fun observeAll(): Flow<List<WindowStateEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertAll(states: List<WindowStateEntity>)

    @Query("DELETE FROM window_states WHERE id = :id")
    suspend fun deleteById(id: String)

    @Query("DELETE FROM window_states")
    suspend fun deleteAll()
}

@Dao
interface ApkInstallHistoryDao {
    @Query("SELECT * FROM apk_install_history ORDER BY updatedAtEpochMs DESC LIMIT 50")
    fun observeRecent(): Flow<List<ApkInstallHistoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsert(entry: ApkInstallHistoryEntity)

    @Query("DELETE FROM apk_install_history")
    suspend fun clearAll()
}

@Database(
    entities = [
        DesktopIconEntity::class,
        RuntimeRecordEntity::class,
        WindowStateEntity::class,
        ApkInstallHistoryEntity::class
    ],
    version = 4,
    exportSchema = false
)
abstract class NexoraDatabase : RoomDatabase() {
    abstract fun desktopIconDao(): DesktopIconDao
    abstract fun runtimeRecordDao(): RuntimeRecordDao
    abstract fun windowStateDao(): WindowStateDao
    abstract fun apkInstallHistoryDao(): ApkInstallHistoryDao

    companion object {
        @Volatile private var instance: NexoraDatabase? = null

        val MIGRATION_1_2 = object : androidx.room.migration.Migration(1, 2) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS window_states (
                        id TEXT NOT NULL PRIMARY KEY,
                        appId TEXT NOT NULL,
                        title TEXT NOT NULL,
                        x REAL NOT NULL,
                        y REAL NOT NULL,
                        width REAL NOT NULL,
                        height REAL NOT NULL,
                        restoreX REAL NOT NULL,
                        restoreY REAL NOT NULL,
                        restoreWidth REAL NOT NULL,
                        restoreHeight REAL NOT NULL,
                        isMinimized INTEGER NOT NULL,
                        snapZone TEXT NOT NULL,
                        zIndex INTEGER NOT NULL,
                        lifecycleState TEXT NOT NULL,
                        updatedAtEpochMs INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
            }
        }

        val MIGRATION_2_3 = object : androidx.room.migration.Migration(2, 3) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                db.execSQL(
                    """
                    CREATE TABLE IF NOT EXISTS apk_install_history (
                        id TEXT NOT NULL PRIMARY KEY,
                        fileName TEXT NOT NULL,
                        packageName TEXT NOT NULL,
                        versionLabel TEXT NOT NULL,
                        sha256 TEXT NOT NULL,
                        arm64Status TEXT NOT NULL,
                        installStatus TEXT NOT NULL,
                        statusMessage TEXT NOT NULL,
                        updatedAtEpochMs INTEGER NOT NULL
                    )
                    """.trimIndent()
                )
            }
        }

        val MIGRATION_3_4 = object : androidx.room.migration.Migration(3, 4) {
            override fun migrate(db: androidx.sqlite.db.SupportSQLiteDatabase) {
                // Non-destructive desktop shortcut migration: remove legacy developer icons only,
                // keep all other tables untouched, and preserve positions of valid user icons.
                db.execSQL(
                    "DELETE FROM desktop_icons WHERE appId IN ('files', 'runtime', 'apk', 'gpu', 'sysinfo', 'settings', 'roadmap')"
                )
                db.execSQL("INSERT OR IGNORE INTO desktop_icons (appId, label, gridCol, gridRow) VALUES ('thispc', 'This PC', 0, 0)")
                db.execSQL("INSERT OR IGNORE INTO desktop_icons (appId, label, gridCol, gridRow) VALUES ('uninstaller', 'Uninstaller', 0, 1)")
                db.execSQL("INSERT OR IGNORE INTO desktop_icons (appId, label, gridCol, gridRow) VALUES ('chrome', 'Chrome', 0, 2)")
                db.execSQL("INSERT OR IGNORE INTO desktop_icons (appId, label, gridCol, gridRow) VALUES ('recycle', 'Recycle Bin', 0, 3)")
            }
        }

        fun getInstance(context: Context): NexoraDatabase =
            instance ?: synchronized(this) {
                instance ?: Room.databaseBuilder(
                    context.applicationContext,
                    NexoraDatabase::class.java,
                    "nexora.db"
                )
                    .addMigrations(MIGRATION_1_2, MIGRATION_2_3, MIGRATION_3_4)
                    .build()
                    .also { instance = it }
            }
    }
}
`,
  },
  {
    path: 'core/data/src/main/java/com/nexora/data/NexoraPreferences.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'DataStore Preferences untuk tema, wallpaper, alignment taskbar, dan preferensi backend grafis.',
    content: `package com.nexora.data

import android.content.Context
import androidx.datastore.preferences.core.booleanPreferencesKey
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.intPreferencesKey
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.nexoraDataStore by preferencesDataStore(name = "nexora_settings")

data class DesktopPreferencesModel(
    val darkTheme: Boolean = true,
    val wallpaperId: String = "dusk",
    val taskbarCentered: Boolean = true,
    val graphicsPreference: String = "auto",
    val desktopShortcutsVersion: Int = 1
)

class NexoraPreferences(private val context: Context) {
    private object Keys {
        val DARK_THEME = booleanPreferencesKey("dark_theme")
        val WALLPAPER_ID = stringPreferencesKey("wallpaper_id")
        val TASKBAR_CENTERED = booleanPreferencesKey("taskbar_centered")
        val GRAPHICS_PREFERENCE = stringPreferencesKey("graphics_preference")
        val DESKTOP_SHORTCUTS_VERSION = intPreferencesKey("desktop_shortcuts_version")
    }

    val preferences: Flow<DesktopPreferencesModel> = context.nexoraDataStore.data.map { p ->
        DesktopPreferencesModel(
            darkTheme = p[Keys.DARK_THEME] ?: true,
            wallpaperId = p[Keys.WALLPAPER_ID] ?: "dusk",
            taskbarCentered = p[Keys.TASKBAR_CENTERED] ?: true,
            graphicsPreference = p[Keys.GRAPHICS_PREFERENCE] ?: "auto",
            desktopShortcutsVersion = p[Keys.DESKTOP_SHORTCUTS_VERSION] ?: 1
        )
    }

    suspend fun updateDarkTheme(enabled: Boolean) {
        context.nexoraDataStore.edit { it[Keys.DARK_THEME] = enabled }
    }

    suspend fun updateWallpaper(wallpaperId: String) {
        context.nexoraDataStore.edit { it[Keys.WALLPAPER_ID] = wallpaperId }
    }

    suspend fun updateTaskbarCentered(enabled: Boolean) {
        context.nexoraDataStore.edit { it[Keys.TASKBAR_CENTERED] = enabled }
    }

    suspend fun updateGraphicsPreference(mode: String) {
        val normalized = when (mode.lowercase()) {
            "vulkan", "opengles" -> mode.lowercase()
            else -> "auto"
        }
        context.nexoraDataStore.edit { it[Keys.GRAPHICS_PREFERENCE] = normalized }
    }

    suspend fun updateDesktopShortcutsVersion(version: Int) {
        context.nexoraDataStore.edit { it[Keys.DESKTOP_SHORTCUTS_VERSION] = version }
    }
}
`,
  },
  {
    path: 'core/system/build.gradle.kts',
    module: ':core:system',
    language: 'gradle',
    description: 'Modul layanan sistem Android: GPU, SAF, PackageInstaller, SHA-256, logger.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.system"
    compileSdk = 35
    defaultConfig {
        minSdk = 29
        ndk {
            abiFilters.clear()
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    implementation(project(":core:native"))
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.documentfile)
    implementation(libs.kotlinx.coroutines.android)
    testImplementation(libs.junit)
}
`,
  },
  {
    path: 'core/system/src/main/AndroidManifest.xml',
    module: ':core:system',
    language: 'xml',
    description: 'Manifest modul library :core:system yang mendeklarasikan izin ACCESS_NETWORK_STATE untuk ConnectivityManager di NexoraXGameManager.',
    content: `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">
    <!-- Required by NexoraXGameManager ConnectivityManager.getActiveNetwork / getNetworkCapabilities -->
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
</manifest>
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/security/ChecksumVerifier.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Verifikator SHA-256 streaming untuk arsip runtime dan file APK.',
    content: `package com.nexora.system.security

import java.io.InputStream
import java.security.MessageDigest

object ChecksumVerifier {
    private val HEX_64 = Regex("^[a-f0-9]{64}$")

    fun normalize(sha256: String): String =
        sha256.trim().lowercase().removePrefix("sha256:").replace(" ", "")

    fun isValidHex(sha256: String): Boolean {
        val normalized = normalize(sha256)
        return HEX_64.matches(normalized) && normalized.toSet().size > 1
    }

    fun computeSha256(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(16 * 1024)
        var read = input.read(buffer)
        while (read > 0) {
            digest.update(buffer, 0, read)
            read = input.read(buffer)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun matches(actualSha256: String, expectedSha256: String): Boolean {
        val a = normalize(actualSha256)
        val e = normalize(expectedSha256)
        return isValidHex(a) && isValidHex(e) && MessageDigest.isEqual(a.toByteArray(), e.toByteArray())
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/gpu/GpuDetector.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'GPU Manager lengkap: Auto/Vulkan/OpenGL ES selection, fallback eksplisit, parsing JSON JNI, compatibility check, dan log diagnostik jujur.',
    content: `package com.nexora.system.gpu

import com.nexora.nativecore.NexoraNativeBridge
import com.nexora.system.logging.NexoraLogger
import org.json.JSONObject

enum class GraphicsPreference(val storageKey: String, val displayLabel: String) {
    AUTO("auto", "Auto (Vulkan → OpenGL ES)"),
    VULKAN("vulkan", "Prefer Vulkan"),
    OPENGL_ES("opengles", "OpenGL ES");

    companion object {
        fun fromKey(key: String?): GraphicsPreference = when (key?.lowercase()) {
            "vulkan" -> VULKAN
            "opengles" -> OPENGL_ES
            else -> AUTO
        }
    }
}

enum class GraphicsApi { VULKAN, OPENGL_ES, UNKNOWN }

enum class DiagnosticSeverity { INFO, WARN, ERROR }

data class GpuDiagnosticEntry(
    val severity: DiagnosticSeverity,
    val message: String
)

data class VulkanProbeInfo(
    val libLoaded: Boolean = false,
    val instanceOk: Boolean = false,
    val apiVersionRaw: Int = 0,
    val driverVersionRaw: Int = 0,
    val deviceCount: Int = 0,
    val hasGraphicsQueue: Boolean = false,
    val hasComputeQueue: Boolean = false,
    val vendor: String = "",
    val vendorHex: String = "",
    val renderer: String = "",
    val deviceType: String = "UNKNOWN",
    val error: String = ""
) {
    val isUsable: Boolean
        get() = libLoaded && instanceOk && deviceCount > 0 && hasGraphicsQueue
}

data class GlesProbeInfo(
    val libLoaded: Boolean = false,
    val contextOk: Boolean = false,
    val major: Int = 0,
    val minor: Int = 0,
    val vendor: String = "",
    val renderer: String = "",
    val version: String = "",
    val shadingLanguageVersion: String = "",
    val error: String = ""
) {
    val isUsable: Boolean
        get() = libLoaded && contextOk && major >= 2
}

data class GpuCompatibilityCheck(
    val id: String,
    val label: String,
    val passed: Boolean,
    val detail: String
)

data class GpuCapabilities(
    val preference: GraphicsPreference,
    val selectedApi: GraphicsApi,
    val fallbackUsed: Boolean,
    val selectionReason: String,
    val vulkanAvailable: Boolean,
    val vulkanVersionRaw: Int,
    val vulkanInfo: VulkanProbeInfo,
    val glesFallbackAvailable: Boolean,
    val glesInfo: GlesProbeInfo,
    val compatibilityChecks: List<GpuCompatibilityCheck>,
    val logs: List<GpuDiagnosticEntry>,
    val nativeNote: String
) {
    fun summary(): String = when (selectedApi) {
        GraphicsApi.VULKAN -> {
            val ver = GpuDetector.formatVulkanVersion(vulkanVersionRaw)
            val gpuName = vulkanInfo.renderer.ifBlank { "Vulkan GPU" }
            "Vulkan $ver ($gpuName)"
        }
        GraphicsApi.OPENGL_ES -> {
            val prefix = if (fallbackUsed) "OpenGL ES fallback" else "OpenGL ES"
            "$prefix \${glesInfo.major}.\${glesInfo.minor} (\${glesInfo.renderer.ifBlank { "EGL" }})"
        }
        GraphicsApi.UNKNOWN -> "Driver grafis belum terdeteksi — tidak ada backend aktif"
    }
}

class GpuDetector {
    fun detect(preference: GraphicsPreference = GraphicsPreference.AUTO): GpuCapabilities {
        if (!NexoraNativeBridge.isLibraryLoaded()) {
            val err = "libnexora_native.so belum dimuat pada proses ini"
            NexoraLogger.warn("GpuDetector", err)
            return selectBackend(
                preference = preference,
                vulkan = VulkanProbeInfo(error = err),
                gles = GlesProbeInfo(error = err),
                nativeLogs = listOf(GpuDiagnosticEntry(DiagnosticSeverity.ERROR, err))
            )
        }

        val jsonText = runCatching { NexoraNativeBridge.probeGpuDetailsJson() }
            .onFailure { NexoraLogger.error("GpuDetector", "JNI probeGpuDetailsJson gagal", it) }
            .getOrNull()

        if (jsonText.isNullOrBlank()) {
            val msg = "Hasil probing native kosong atau tidak valid"
            return selectBackend(
                preference = preference,
                vulkan = VulkanProbeInfo(error = msg),
                gles = GlesProbeInfo(error = msg),
                nativeLogs = listOf(GpuDiagnosticEntry(DiagnosticSeverity.WARN, msg))
            )
        }

        return runCatching {
            val root = JSONObject(jsonText)
            val vkObj = root.optJSONObject("vulkan") ?: JSONObject()
            val glObj = root.optJSONObject("gles") ?: JSONObject()
            val logArr = root.optJSONArray("logs")

            val vk = VulkanProbeInfo(
                libLoaded = vkObj.optBoolean("libLoaded", false),
                instanceOk = vkObj.optBoolean("instanceOk", false),
                apiVersionRaw = vkObj.optInt("apiVersionRaw", 0),
                driverVersionRaw = vkObj.optInt("driverVersionRaw", 0),
                deviceCount = vkObj.optInt("deviceCount", 0),
                hasGraphicsQueue = vkObj.optBoolean("hasGraphicsQueue", false),
                hasComputeQueue = vkObj.optBoolean("hasComputeQueue", false),
                vendor = vkObj.optString("vendor", ""),
                vendorHex = vkObj.optString("vendorHex", ""),
                renderer = vkObj.optString("renderer", ""),
                deviceType = vkObj.optString("deviceType", "UNKNOWN"),
                error = vkObj.optString("error", "")
            )
            val gl = GlesProbeInfo(
                libLoaded = glObj.optBoolean("libLoaded", false),
                contextOk = glObj.optBoolean("contextOk", false),
                major = glObj.optInt("major", 0),
                minor = glObj.optInt("minor", 0),
                vendor = glObj.optString("vendor", ""),
                renderer = glObj.optString("renderer", ""),
                version = glObj.optString("version", ""),
                shadingLanguageVersion = glObj.optString("shadingLanguageVersion", ""),
                error = glObj.optString("error", "")
            )
            val parsedLogs = buildList {
                if (logArr != null) {
                    for (i in 0 until logArr.length()) {
                        val line = logArr.optString(i)
                        val severity = when {
                            line.startsWith("ERROR:") -> DiagnosticSeverity.ERROR
                            line.startsWith("WARN:") -> DiagnosticSeverity.WARN
                            else -> DiagnosticSeverity.INFO
                        }
                        add(GpuDiagnosticEntry(severity, line.removePrefix("INFO: ").removePrefix("WARN: ").removePrefix("ERROR: ")))
                    }
                }
            }
            selectBackend(preference, vk, gl, parsedLogs)
        }.getOrElse { ex ->
            val msg = "Gagal mengurai JSON GPU probe: \${ex.message}"
            NexoraLogger.error("GpuDetector", msg, ex)
            selectBackend(
                preference = preference,
                vulkan = VulkanProbeInfo(error = msg),
                gles = GlesProbeInfo(error = msg),
                nativeLogs = listOf(GpuDiagnosticEntry(DiagnosticSeverity.ERROR, msg))
            )
        }
    }

    companion object {
        fun formatVulkanVersion(raw: Int): String {
            if (raw <= 0) return "Tidak terdeteksi"
            val major = (raw ushr 22) and 0x7F
            val minor = (raw ushr 12) and 0x3FF
            val patch = raw and 0xFFF
            return "$major.$minor.$patch"
        }

        fun selectBackend(
            preference: GraphicsPreference,
            vulkan: VulkanProbeInfo,
            gles: GlesProbeInfo,
            nativeLogs: List<GpuDiagnosticEntry> = emptyList()
        ): GpuCapabilities {
            val logs = nativeLogs.toMutableList()
            val vkOk = vulkan.isUsable
            val glOk = gles.isUsable

            var selected = GraphicsApi.UNKNOWN
            var fallback = false
            var reason: String

            when (preference) {
                GraphicsPreference.AUTO -> when {
                    vkOk -> {
                        selected = GraphicsApi.VULKAN
                        reason = "Auto memilih Vulkan \${formatVulkanVersion(vulkan.apiVersionRaw)} sebagai prioritas utama."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.INFO, reason)
                    }
                    glOk -> {
                        selected = GraphicsApi.OPENGL_ES
                        fallback = true
                        reason = "Vulkan tidak tersedia atau gagal inisialisasi; otomatis fallback ke OpenGL ES \${gles.major}.\${gles.minor}."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.WARN, reason)
                    }
                    else -> {
                        reason = "Tidak ada driver Vulkan maupun OpenGL ES yang terverifikasi pada perangkat."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.ERROR, reason)
                    }
                }

                GraphicsPreference.VULKAN -> when {
                    vkOk -> {
                        selected = GraphicsApi.VULKAN
                        reason = "Preferensi Vulkan aktif dan physical device terverifikasi."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.INFO, reason)
                    }
                    glOk -> {
                        selected = GraphicsApi.OPENGL_ES
                        fallback = true
                        val errPart = vulkan.error.ifBlank { "driver Vulkan tidak memenuhi syarat" }
                        reason = "Vulkan diminta namun gagal ($errPart); fallback aman ke OpenGL ES \${gles.major}.\${gles.minor}."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.WARN, reason)
                    }
                    else -> {
                        reason = "Vulkan dan OpenGL ES keduanya tidak terdeteksi."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.ERROR, reason)
                    }
                }

                GraphicsPreference.OPENGL_ES -> when {
                    glOk -> {
                        selected = GraphicsApi.OPENGL_ES
                        reason = "Preferensi OpenGL ES aktif (\${gles.major}.\${gles.minor})."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.INFO, reason)
                    }
                    else -> {
                        reason = "OpenGL ES diminta namun konteks EGL/GLES gagal diinisialisasi."
                        logs += GpuDiagnosticEntry(DiagnosticSeverity.ERROR, reason)
                    }
                }
            }

            val checks = listOf(
                GpuCompatibilityCheck(
                    id = "vk_lib",
                    label = "Library Vulkan (libvulkan.so)",
                    passed = vulkan.libLoaded,
                    detail = if (vulkan.libLoaded) "Dimuat dinamis via dlopen" else vulkan.error.ifBlank { "Tidak ditemukan" }
                ),
                GpuCompatibilityCheck(
                    id = "vk_device",
                    label = "Vulkan Physical Device & Queue",
                    passed = vkOk,
                    detail = if (vkOk) "\${vulkan.renderer} · API \${formatVulkanVersion(vulkan.apiVersionRaw)}" else "Perangkat Vulkan belum terdeteksi"
                ),
                GpuCompatibilityCheck(
                    id = "gles_ctx",
                    label = "OpenGL ES Fallback (EGL pbuffer)",
                    passed = glOk,
                    detail = if (glOk) "ES \${gles.major}.\${gles.minor} · \${gles.renderer}" else gles.error.ifBlank { "Konteks GLES tidak tersedia" }
                ),
                GpuCompatibilityCheck(
                    id = "backend_ready",
                    label = "Backend Grafis Aktif Terkonfirmasi",
                    passed = selected != GraphicsApi.UNKNOWN,
                    detail = reason
                )
            )

            return GpuCapabilities(
                preference = preference,
                selectedApi = selected,
                fallbackUsed = fallback,
                selectionReason = reason,
                vulkanAvailable = vkOk,
                vulkanVersionRaw = vulkan.apiVersionRaw,
                vulkanInfo = vulkan,
                glesFallbackAvailable = glOk,
                glesInfo = gles,
                compatibilityChecks = checks,
                logs = logs,
                nativeNote = if (vkOk) "Vulkan terverifikasi via dlopen + vkCreateInstance" else if (glOk) "OpenGL ES terverifikasi via EGL pbuffer" else "Tidak ada driver terdeteksi"
            )
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/files/SafFileManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Akses direktori & dokumen Storage Access Framework (Android 10+): ACTION_OPEN_DOCUMENT, ACTION_OPEN_DOCUMENT_TREE, ContentResolver streaming, persistable URI permission, atomic staging, StatFs check, sorting, recursive search, metadata, dan error recovery.',
    content: `package com.nexora.system.files

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.StatFs
import android.provider.DocumentsContract
import android.provider.OpenableColumns
import androidx.documentfile.provider.DocumentFile
import com.nexora.system.logging.NexoraLogger
import org.json.JSONObject
import java.io.File
import java.io.FileNotFoundException
import java.io.IOException
import java.security.MessageDigest
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.zip.ZipInputStream

enum class SafSortField(val displayLabel: String) {
    NAME("Nama"),
    SIZE("Ukuran"),
    DATE("Tanggal"),
    TYPE("Tipe")
}

data class SafSortableItem(
    val name: String,
    val isDirectory: Boolean,
    val sizeBytes: Long,
    val lastModifiedEpochMs: Long,
    val extension: String
)

data class SafEntry(
    val name: String,
    val uri: Uri,
    val isDirectory: Boolean,
    val sizeBytes: Long,
    val lastModifiedEpochMs: Long,
    val mimeType: String?,
    val extension: String,
    val isApk: Boolean,
    val isWindowsPackage: Boolean = false
)

data class SafFileMetadata(
    val name: String,
    val uri: Uri,
    val isDirectory: Boolean,
    val sizeBytes: Long,
    val lastModifiedEpochMs: Long,
    val mimeType: String?,
    val extension: String,
    val canRead: Boolean,
    val canWrite: Boolean,
    val isApk: Boolean,
    val isWindowsPackage: Boolean = false
)

data class SafStagedFile(
    val uri: Uri,
    val displayName: String,
    val sourceSizeBytes: Long,
    val stagedFile: File,
    val stagedSizeBytes: Long,
    val sha256: String,
    val reusedExisting: Boolean,
    val persistedPermission: Boolean
)

sealed class SafResult<out T> {
    data class Success<T>(val value: T) : SafResult<T>()
    data class PermissionDenied(val reason: String) : SafResult<Nothing>()
    data class NotFound(val reason: String) : SafResult<Nothing>()
    data class InsufficientStorage(
        val requiredBytes: Long,
        val availableBytes: Long,
        val reason: String
    ) : SafResult<Nothing>()
    data class IoError(val reason: String) : SafResult<Nothing>()
}

class SafFileManager(private val context: Context) {

    private val prefs by lazy {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    }

    fun buildOpenDocumentIntent(
        mimeTypes: Array<String> = arrayOf("*/*"),
        allowMultiple: Boolean = false
    ): Intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = if (mimeTypes.size == 1) mimeTypes[0] else "*/*"
        if (mimeTypes.size > 1) {
            putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes)
        }
        putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }

    /**
     * Opens Android 10–15+ SAF picker defaulting to Downloads (API 26+) for Windows packages
     * (.exe, .msi, .zip, .bat, .cmd) via official Storage Access Framework (zero special permissions).
     * Uses wildcard primary MIME type (all types) because Android document providers often report
     * generic MIME types for .exe/.msi files.
     */
    fun buildOpenWindowsDocumentIntent(
        allowMultiple: Boolean = false,
        includeInitialDownloadsHint: Boolean = true
    ): Intent =
        Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            // Keep wildcard type WITHOUT mixing "*/*" inside EXTRA_MIME_TYPES so Android 10-15
            // DocumentsUI / HyperOS / OneUI never hide or gray out .exe/.msi files in Downloads.
            type = "*/*"
            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, allowMultiple)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            if (includeInitialDownloadsHint && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                runCatching {
                    val downloadsInitialUri = DocumentsContract.buildDocumentUri(
                        "com.android.externalstorage.documents",
                        "primary:Download"
                    )
                    putExtra(DocumentsContract.EXTRA_INITIAL_URI, downloadsInitialUri)
                }
            }
        }

    fun buildCreateDocumentIntent(
        suggestedName: String,
        mimeType: String = "text/plain"
    ): Intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
        addCategory(Intent.CATEGORY_OPENABLE)
        type = mimeType.ifBlank { "text/plain" }
        putExtra(Intent.EXTRA_TITLE, suggestedName.ifBlank { "nexora-document.txt" })
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
        addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
    }

    fun buildOpenDocumentTreeIntent(initialUri: Uri? = null): Intent =
        Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION)
            addFlags(Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
            if (initialUri != null && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                putExtra(DocumentsContract.EXTRA_INITIAL_URI, initialUri)
            }
        }

    fun buildDownloadsTreeIntent(): Intent {
        val downloadsInitialUri = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            DocumentsContract.buildDocumentUri(
                "com.android.externalstorage.documents",
                "primary:Download"
            )
        } else null
        return buildOpenDocumentTreeIntent(downloadsInitialUri)
    }

    fun takePersistableReadPermission(uri: Uri, intentFlags: Int = 0): Boolean {
        return takePersistablePermission(uri, intentFlags)
    }

    fun isTreeUriSafe(uri: Uri): Boolean = runCatching {
        DocumentsContract.isTreeUri(uri)
    }.getOrElse {
        uri.toString().contains("/tree/")
    }

    fun isUriStillReadable(uri: Uri): Boolean = runCatching {
        if (!uri.scheme.equals("content", ignoreCase = true)) return@runCatching false
        context.contentResolver.openInputStream(uri)?.use { true } ?: false
    }.getOrDefault(false)

    fun takePersistablePermission(uri: Uri, intentFlags: Int = 0): Boolean {
        val flagMask = if (intentFlags != 0 && (intentFlags and Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION) == 0) {
            // Provider did not advertise persistable grant; still attempt read-only persist safely
            Intent.FLAG_GRANT_READ_URI_PERMISSION
        } else if (isTreeUriSafe(uri)) {
            Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        } else {
            Intent.FLAG_GRANT_READ_URI_PERMISSION
        }
        val persisted = try {
            context.contentResolver.takePersistableUriPermission(uri, flagMask)
            hasPersistedReadPermission(uri)
        } catch (_: SecurityException) {
            try {
                context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                hasPersistedReadPermission(uri)
            } catch (err: SecurityException) {
                NexoraLogger.warn("SafFileManager", "SecurityException persistable permission: \${err.message}")
                false
            } catch (err: IllegalArgumentException) {
                NexoraLogger.warn("SafFileManager", "IllegalArgumentException persistable permission: \${err.message}")
                false
            }
        } catch (err: IllegalArgumentException) {
            NexoraLogger.warn("SafFileManager", "Provider tidak mendukung persistable URI: \${err.message}")
            false
        }
        if (persisted) {
            val isTree = isTreeUriSafe(uri)
            val isDl = isTree && isDownloadsTreeUri(uri)
            val editor = prefs.edit()
                .putLong("granted_\${uri.toString().hashCode()}", System.currentTimeMillis())
            if (isTree) {
                // Only save folder TREE URIs into KEY_PRIMARY_TREE_URI — never overwrite with a single file doc URI!
                editor.putBoolean(KEY_ONBOARDING_COMPLETED, true)
                    .putBoolean(KEY_ONBOARDING_SKIPPED, false)
                    .putString(KEY_PRIMARY_TREE_URI, uri.toString())
                if (isDl) editor.putString(KEY_DOWNLOADS_TREE_URI, uri.toString())
            } else {
                editor.putString("last_document_uri", uri.toString())
            }
            editor.apply()
        }
        return persisted
    }

    fun hasPersistedReadPermission(uri: Uri): Boolean = runCatching {
        context.contentResolver.persistedUriPermissions.any {
            it.isReadPermission && it.uri == uri
        }
    }.getOrDefault(false)

    fun hasPersistedWritePermission(uri: Uri): Boolean = runCatching {
        context.contentResolver.persistedUriPermissions.any {
            it.isWritePermission && it.uri == uri
        }
    }.getOrDefault(false)

    fun releasePersistablePermission(treeUri: Uri) {
        val rwFlags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        runCatching {
            context.contentResolver.releasePersistableUriPermission(treeUri, rwFlags)
        }.onFailure {
            runCatching {
                context.contentResolver.releasePersistableUriPermission(treeUri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        }
        val editor = prefs.edit()
        if (prefs.getString(KEY_PRIMARY_TREE_URI, null) == treeUri.toString()) {
            editor.remove(KEY_PRIMARY_TREE_URI)
        }
        if (prefs.getString(KEY_DOWNLOADS_TREE_URI, null) == treeUri.toString()) {
            editor.remove(KEY_DOWNLOADS_TREE_URI)
        }
        editor.apply()
    }

    fun resetAllPermissions(): Boolean = runCatching {
        listPersistedReadUris().forEach { uri -> releasePersistablePermission(uri) }
        prefs.edit().clear().apply()
        true
    }.getOrDefault(false)

    fun getOnboardingStateJson(): String = JSONObject()
        .put("completed", prefs.getBoolean(KEY_ONBOARDING_COMPLETED, false))
        .put("skipped", prefs.getBoolean(KEY_ONBOARDING_SKIPPED, false))
        .put("lastCheckedAtMs", System.currentTimeMillis())
        .put("primaryFolderUri", prefs.getString(KEY_PRIMARY_TREE_URI, null) ?: JSONObject.NULL)
        .put("downloadsFolderUri", prefs.getString(KEY_DOWNLOADS_TREE_URI, null) ?: JSONObject.NULL)
        .toString()

    fun saveOnboardingStateJson(rawJson: String): Boolean = runCatching {
        val obj = JSONObject(rawJson)
        val editor = prefs.edit()
            .putBoolean(KEY_ONBOARDING_COMPLETED, obj.optBoolean("completed", false))
            .putBoolean(KEY_ONBOARDING_SKIPPED, obj.optBoolean("skipped", false))
        val primary = obj.optString("primaryFolderUri", "")
        if (primary.isNotBlank() && primary != "null") editor.putString(KEY_PRIMARY_TREE_URI, primary)
        else if (obj.has("primaryFolderUri") && obj.isNull("primaryFolderUri")) editor.remove(KEY_PRIMARY_TREE_URI)
        val dl = obj.optString("downloadsFolderUri", "")
        if (dl.isNotBlank() && dl != "null") editor.putString(KEY_DOWNLOADS_TREE_URI, dl)
        else if (obj.has("downloadsFolderUri") && obj.isNull("downloadsFolderUri")) editor.remove(KEY_DOWNLOADS_TREE_URI)
        editor.apply()
        true
    }.getOrDefault(false)

    fun isDownloadsTreeUri(uri: Uri): Boolean {
        val raw = uri.toString().lowercase(Locale.US)
        return raw.contains("com.android.providers.downloads") ||
            raw.contains("%3adownload") ||
            raw.contains(":download") ||
            raw.endsWith("/download") ||
            raw.endsWith("/downloads")
    }

    fun getGrantedTimestampMs(uri: Uri): Long =
        prefs.getLong("granted_\${uri.toString().hashCode()}", 0L)

    fun listPersistedReadUris(): List<Uri> =
        runCatching {
            context.contentResolver.persistedUriPermissions
                .filter { it.isReadPermission }
                .map { it.uri }
        }.getOrDefault(emptyList())

    fun createFolder(parentTreeUri: Uri, folderName: String): SafResult<SafEntry> {
        val clean = sanitizeEntryName(folderName)
            ?: return SafResult.IoError("Nama folder tidak valid.")
        return try {
            val parent = DocumentFile.fromTreeUri(context, parentTreeUri)
                ?: return SafResult.NotFound("Folder induk SAF tidak ditemukan.")
            if (!parent.canWrite()) {
                return SafResult.PermissionDenied("Izin tulis tidak tersedia untuk folder ini.")
            }
            val existing = parent.findFile(clean)
            if (existing != null) {
                return SafResult.IoError("Folder '$clean' sudah ada.")
            }
            val created = parent.createDirectory(clean)
                ?: return SafResult.IoError("DocumentFile gagal membuat folder '$clean'.")
            SafResult.Success(
                SafEntry(
                    name = created.name ?: clean,
                    uri = created.uri,
                    isDirectory = true,
                    sizeBytes = 0L,
                    lastModifiedEpochMs = created.lastModified(),
                    mimeType = DocumentsContract.Document.MIME_TYPE_DIR,
                    extension = "",
                    isApk = false
                )
            )
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Izin tulis folder ditolak oleh Android.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal membuat folder baru.")
        }
    }

    fun renameDocument(docUri: Uri, newName: String): SafResult<SafEntry> {
        val clean = sanitizeEntryName(newName)
            ?: return SafResult.IoError("Nama baru tidak valid.")
        return try {
            val doc = DocumentFile.fromSingleUri(context, docUri)
                ?: DocumentFile.fromTreeUri(context, docUri)
                ?: return SafResult.NotFound("File atau folder tidak ditemukan.")
            if (!doc.canWrite()) {
                return SafResult.PermissionDenied("Izin ubah nama tidak tersedia pada dokumen ini.")
            }
            val renamed = doc.renameTo(clean)
            if (!renamed) {
                return SafResult.IoError("Gagal mengganti nama menjadi '$clean'.")
            }
            val ext = clean.substringAfterLast('.', "").lowercase(Locale.US)
            SafResult.Success(
                SafEntry(
                    name = doc.name ?: clean,
                    uri = doc.uri,
                    isDirectory = doc.isDirectory,
                    sizeBytes = doc.length(),
                    lastModifiedEpochMs = doc.lastModified(),
                    mimeType = doc.type,
                    extension = if (doc.isDirectory) "" else ext,
                    isApk = !doc.isDirectory && ext == "apk"
                )
            )
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Izin ganti nama ditolak.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal mengganti nama dokumen.")
        }
    }

    fun deleteDocument(docUri: Uri): SafResult<Boolean> {
        return try {
            val doc = DocumentFile.fromSingleUri(context, docUri)
                ?: DocumentFile.fromTreeUri(context, docUri)
                ?: return SafResult.NotFound("File atau folder tidak ditemukan.")
            if (!doc.canWrite()) {
                return SafResult.PermissionDenied("Izin hapus tidak tersedia untuk item ini.")
            }
            if (doc.delete()) SafResult.Success(true)
            else SafResult.IoError("Gagal menghapus item melalui DocumentFile.")
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Izin hapus ditolak oleh Android.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal menghapus item.")
        }
    }

    fun copyDocument(sourceUri: Uri, destParentTreeUri: Uri, requestedName: String = ""): SafResult<SafEntry> {
        return try {
            val source = DocumentFile.fromSingleUri(context, sourceUri)
                ?: DocumentFile.fromTreeUri(context, sourceUri)
                ?: return SafResult.NotFound("Item sumber tidak ditemukan.")
            val destParent = DocumentFile.fromTreeUri(context, destParentTreeUri)
                ?: return SafResult.NotFound("Folder tujuan SAF tidak ditemukan.")
            if (!source.canRead()) return SafResult.PermissionDenied("Izin baca sumber dicabut.")
            if (!destParent.canWrite()) return SafResult.PermissionDenied("Folder tujuan tidak memiliki izin tulis.")
            val targetName = sanitizeEntryName(requestedName.ifBlank { source.name ?: "salinan" })
                ?: (source.name ?: "salinan")
            if (source.isDirectory) {
                val createdDir = copyDirectoryRecursive(source, destParent, targetName)
                    ?: return SafResult.IoError("Gagal menyalin folder '$targetName'.")
                return SafResult.Success(
                    SafEntry(
                        name = createdDir.name ?: targetName,
                        uri = createdDir.uri,
                        isDirectory = true,
                        sizeBytes = 0L,
                        lastModifiedEpochMs = createdDir.lastModified(),
                        mimeType = DocumentsContract.Document.MIME_TYPE_DIR,
                        extension = "",
                        isApk = false
                    )
                )
            }
            val mime = source.type ?: context.contentResolver.getType(sourceUri) ?: "application/octet-stream"
            val createdFile = destParent.createFile(mime, targetName)
                ?: return SafResult.IoError("Gagal membuat file tujuan di folder '$targetName'.")
            val input = context.contentResolver.openInputStream(sourceUri)
                ?: return SafResult.PermissionDenied("ContentResolver gagal membuka file sumber.")
            val output = context.contentResolver.openOutputStream(createdFile.uri)
                ?: return SafResult.PermissionDenied("ContentResolver gagal menulis file tujuan.")
            input.use { src -> output.use { dst -> src.copyTo(dst, 64 * 1024) } }
            val ext = (createdFile.name ?: targetName).substringAfterLast('.', "").lowercase(Locale.US)
            SafResult.Success(
                SafEntry(
                    name = createdFile.name ?: targetName,
                    uri = createdFile.uri,
                    isDirectory = false,
                    sizeBytes = createdFile.length(),
                    lastModifiedEpochMs = createdFile.lastModified(),
                    mimeType = createdFile.type ?: mime,
                    extension = ext,
                    isApk = ext == "apk"
                )
            )
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Izin salin ditolak oleh Android Scoped Storage.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal menyalin item.")
        }
    }

    private fun copyDirectoryRecursive(src: DocumentFile, destParent: DocumentFile, name: String): DocumentFile? {
        val targetDir = destParent.createDirectory(name) ?: return null
        for (child in runCatching { src.listFiles() }.getOrDefault(emptyArray())) {
            val childName = child.name ?: continue
            if (child.isDirectory) {
                copyDirectoryRecursive(child, targetDir, childName)
            } else {
                val mime = child.type ?: "application/octet-stream"
                val outDoc = targetDir.createFile(mime, childName) ?: continue
                runCatching {
                    context.contentResolver.openInputStream(child.uri)?.use { i ->
                        context.contentResolver.openOutputStream(outDoc.uri)?.use { o ->
                            i.copyTo(o, 64 * 1024)
                        }
                    }
                }
            }
        }
        return targetDir
    }

    fun moveDocument(sourceUri: Uri, sourceParentUri: Uri?, destParentTreeUri: Uri): SafResult<SafEntry> {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && sourceParentUri != null) {
            val movedUri = runCatching {
                DocumentsContract.moveDocument(
                    context.contentResolver,
                    sourceUri,
                    sourceParentUri,
                    destParentTreeUri
                )
            }.getOrNull()
            if (movedUri != null) {
                val doc = DocumentFile.fromSingleUri(context, movedUri)
                val name = doc?.name ?: movedUri.lastPathSegment?.substringAfterLast('/') ?: "item"
                val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
                return SafResult.Success(
                    SafEntry(
                        name = name,
                        uri = movedUri,
                        isDirectory = doc?.isDirectory ?: false,
                        sizeBytes = doc?.length() ?: 0L,
                        lastModifiedEpochMs = doc?.lastModified() ?: 0L,
                        mimeType = doc?.type,
                        extension = if (doc?.isDirectory == true) "" else ext,
                        isApk = ext == "apk"
                    )
                )
            }
        }
        // Fallback: safe ContentResolver copy + delete original
        val copied = copyDocument(sourceUri, destParentTreeUri)
        if (copied is SafResult.Success) {
            deleteDocument(sourceUri)
        }
        return copied
    }

    fun readDocumentText(docUri: Uri, maxBytes: Int = 128 * 1024): SafResult<String> {
        return try {
            val stream = context.contentResolver.openInputStream(docUri)
                ?: return SafResult.PermissionDenied("Tidak dapat membuka aliran file melalui ContentResolver.")
            stream.use { input ->
                val buf = ByteArray(maxBytes.coerceIn(1024, 512 * 1024))
                val read = input.read(buf)
                val text = if (read > 0) String(buf, 0, read, Charsets.UTF_8) else ""
                SafResult.Success(text)
            }
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Izin baca file ditolak.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal membaca isi file teks.")
        }
    }

    private fun sanitizeEntryName(raw: String): String? {
        val clean = raw.trim()
        if (clean.isEmpty() || clean == "." || clean == "..") return null
        if (clean.contains('/') || clean.contains('\\\\') || clean.any { it.code < 32 }) return null
        return clean.take(200)
    }

    fun listDirectory(
        directoryUri: Uri,
        sortBy: SafSortField = SafSortField.NAME,
        ascending: Boolean = true
    ): SafResult<List<SafEntry>> {
        return try {
            val doc = DocumentFile.fromTreeUri(context, directoryUri)
                ?: DocumentFile.fromSingleUri(context, directoryUri)
                ?: return SafResult.NotFound("Folder tidak ditemukan atau URI SAF tidak valid.")

            if (!doc.exists()) {
                return SafResult.NotFound("Folder tidak ditemukan di penyimpanan perangkat.")
            }
            if (!doc.canRead()) {
                return SafResult.PermissionDenied("Akses file ditolak. Izin baca untuk folder ini telah dicabut.")
            }

            val raw = doc.listFiles().map { file ->
                val name = file.name ?: "unnamed"
                val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
                SafEntry(
                    name = name,
                    uri = file.uri,
                    isDirectory = file.isDirectory,
                    sizeBytes = file.length(),
                    lastModifiedEpochMs = file.lastModified(),
                    mimeType = file.type,
                    extension = ext,
                    isApk = !file.isDirectory && (
                        ext == "apk" || file.type == "application/vnd.android.package-archive"
                    ),
                    isWindowsPackage = !file.isDirectory && isWindowsPackageExtension(ext)
                )
            }
            SafResult.Success(sortEntries(raw, sortBy, ascending))
        } catch (sec: SecurityException) {
            NexoraLogger.error("SafFileManager", "SecurityException saat membaca folder SAF", sec)
            SafResult.PermissionDenied(sec.message ?: "Akses file ditolak oleh sistem Android.")
        } catch (fnf: FileNotFoundException) {
            NexoraLogger.error("SafFileManager", "FileNotFoundException saat membaca folder SAF", fnf)
            SafResult.NotFound(fnf.message ?: "File tidak ditemukan atau folder telah dipindahkan.")
        } catch (ex: Exception) {
            NexoraLogger.error("SafFileManager", "Kesalahan membaca folder SAF", ex)
            SafResult.IoError(ex.message ?: "Gagal membaca isi direktori.")
        }
    }

    fun searchRecursive(
        rootUri: Uri,
        query: String,
        maxDepth: Int = 4,
        maxResults: Int = 100
    ): SafResult<List<SafEntry>> {
        val needle = query.trim()
        if (needle.isEmpty()) return listDirectory(rootUri)

        return try {
            val root = DocumentFile.fromTreeUri(context, rootUri)
                ?: return SafResult.NotFound("Root folder SAF tidak ditemukan.")
            if (!root.canRead()) {
                return SafResult.PermissionDenied("Akses file ditolak. Izin baca root folder SAF dicabut.")
            }
            val matches = mutableListOf<SafEntry>()

            fun walk(dir: DocumentFile, depth: Int) {
                if (depth > maxDepth || matches.size >= maxResults) return
                val children = runCatching { dir.listFiles() }.getOrDefault(emptyArray())
                for (child in children) {
                    if (matches.size >= maxResults) break
                    val name = child.name ?: continue
                    val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
                    if (name.contains(needle, ignoreCase = true)) {
                        matches += SafEntry(
                            name = name,
                            uri = child.uri,
                            isDirectory = child.isDirectory,
                            sizeBytes = child.length(),
                            lastModifiedEpochMs = child.lastModified(),
                            mimeType = child.type,
                            extension = ext,
                            isApk = !child.isDirectory && ext == "apk",
                            isWindowsPackage = !child.isDirectory && isWindowsPackageExtension(ext)
                        )
                    }
                    if (child.isDirectory) {
                        walk(child, depth + 1)
                    }
                }
            }

            walk(root, 0)
            SafResult.Success(sortEntries(matches, SafSortField.NAME, true))
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Akses file ditolak saat mencari subfolder.")
        } catch (fnf: FileNotFoundException) {
            SafResult.NotFound(fnf.message ?: "File tidak ditemukan saat mencari subfolder.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal melakukan pencarian subfolder.")
        }
    }

    fun readMetadata(fileUri: Uri): SafResult<SafFileMetadata> {
        return try {
            if (!fileUri.scheme.equals("content", ignoreCase = true)) {
                return SafResult.PermissionDenied("Hanya URI SAF content:// yang diizinkan tanpa path hardcoded.")
            }
            var queriedName: String? = null
            var queriedSize = -1L
            runCatching {
                context.contentResolver.query(
                    fileUri,
                    arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE),
                    null,
                    null,
                    null
                )?.use { cursor ->
                    if (cursor.moveToFirst()) {
                        val nameIdx = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                        val sizeIdx = cursor.getColumnIndex(OpenableColumns.SIZE)
                        if (nameIdx >= 0 && !cursor.isNull(nameIdx)) {
                            queriedName = cursor.getString(nameIdx)
                        }
                        if (sizeIdx >= 0 && !cursor.isNull(sizeIdx)) {
                            queriedSize = cursor.getLong(sizeIdx)
                        }
                    }
                }
            }

            val doc = runCatching { DocumentFile.fromSingleUri(context, fileUri) }.getOrNull()
            val name = queriedName?.takeIf { it.isNotBlank() }
                ?: doc?.name?.takeIf { it.isNotBlank() }
                ?: fileUri.lastPathSegment?.substringAfterLast('/')?.takeIf { it.isNotBlank() }
                ?: "unnamed"
            val sizeBytes = when {
                queriedSize >= 0L -> queriedSize
                doc != null -> doc.length().coerceAtLeast(0L)
                else -> 0L
            }
            if (doc != null && !doc.exists() && queriedName == null) {
                return SafResult.NotFound("File tidak ditemukan atau sudah dipindahkan/dihapus.")
            }
            val mime = runCatching { context.contentResolver.getType(fileUri) }.getOrNull()
                ?: doc?.type
            val ext = name.substringAfterLast('.', "").lowercase(Locale.US)
            // Android 10-15 DownloadsProvider/third-party providers often report DocumentFile.canRead()=false
            // even when ContentResolver.openInputStream(uri) succeeds; keep authoritative check at openInputStream().
            val canRead = (doc?.canRead() == true) || (queriedName != null) || isUriStillReadable(fileUri)
            SafResult.Success(
                SafFileMetadata(
                    name = name,
                    uri = fileUri,
                    isDirectory = doc?.isDirectory ?: false,
                    sizeBytes = sizeBytes,
                    lastModifiedEpochMs = doc?.lastModified() ?: 0L,
                    mimeType = mime,
                    extension = ext,
                    canRead = canRead,
                    canWrite = doc?.canWrite() ?: false,
                    isApk = !(doc?.isDirectory ?: false) && (
                        ext == "apk" || mime == "application/vnd.android.package-archive"
                    ),
                    isWindowsPackage = !(doc?.isDirectory ?: false) && isWindowsPackageExtension(ext)
                )
            )
        } catch (sec: SecurityException) {
            SafResult.PermissionDenied(sec.message ?: "Akses file ditolak oleh Android.")
        } catch (fnf: FileNotFoundException) {
            SafResult.NotFound(fnf.message ?: "File tidak ditemukan.")
        } catch (ex: Exception) {
            SafResult.IoError(ex.message ?: "Gagal membaca metadata berkas.")
        }
    }

    fun findFileByNameInPersistedTrees(fileName: String, maxDepth: Int = 2): Uri? {
        val needle = fileName.trim().substringAfterLast('/').substringAfterLast('\\\\')
        if (needle.isEmpty()) return null
        for (treeUri in listPersistedReadUris().filter { isTreeUriSafe(it) }) {
            val found = runCatching {
                val root = DocumentFile.fromTreeUri(context, treeUri) ?: return@runCatching null
                if (!root.exists() || !root.canRead()) return@runCatching null
                fun walk(dir: DocumentFile, depth: Int): Uri? {
                    if (depth > maxDepth) return null
                    val children = runCatching { dir.listFiles() }.getOrDefault(emptyArray())
                    for (child in children) {
                        if (!child.isDirectory && child.name.equals(needle, ignoreCase = true)) {
                            return child.uri
                        }
                        if (child.isDirectory) {
                            val nested = walk(child, depth + 1)
                            if (nested != null) return nested
                        }
                    }
                    return null
                }
                walk(root, 0)
            }.getOrNull()
            if (found != null) return found
        }
        return null
    }

    fun getAvailableStorageBytes(dir: File): Long = runCatching {
        if (!dir.exists()) dir.mkdirs()
        val stat = StatFs(dir.absolutePath)
        stat.availableBytes.coerceAtLeast(0L)
    }.getOrDefault(0L)

    /**
     * Streams a SAF content:// URI through ContentResolver into NEXORA's isolated internal staging
     * directory. Never deletes or modifies the user's original file, never relies on hardcoded
     * /storage/emulated/0 paths, handles long filenames safely, verifies storage space via StatFs,
     * avoids duplicating identical already-staged files, and writes atomically via a .part file.
     */
    fun stageDocumentToInternal(
        uri: Uri,
        targetDir: File,
        minReserveBytes: Long = 32L * 1024L * 1024L,
        onProgress: ((String, Long, Long) -> Unit)? = null,
        cancelFlag: AtomicBoolean? = null
    ): SafResult<SafStagedFile> {
        if (!uri.scheme.equals("content", ignoreCase = true)) {
            return SafResult.PermissionDenied("Akses file ditolak: hanya URI SAF content:// yang diizinkan.")
        }
        if (!targetDir.exists() && !targetDir.mkdirs()) {
            return SafResult.IoError("Gagal menyiapkan direktori internal NEXORA untuk menyalin file.")
        }

        val metadata = when (val meta = readMetadata(uri)) {
            is SafResult.Success -> meta.value
            is SafResult.PermissionDenied -> return meta
            is SafResult.NotFound -> return meta
            is SafResult.InsufficientStorage -> return meta
            is SafResult.IoError -> return meta
        }

        if (metadata.isDirectory) {
            return SafResult.IoError("Lokasi yang dipilih adalah folder, bukan file executable.")
        }
        // Proceed to ContentResolver.openInputStream() as the authoritative readability check
        // so valid Downloads/provider URIs where DocumentFile.canRead() is false are not falsely rejected.

        val uriHash = sha256Hex(uri.toString().toByteArray(Charsets.UTF_8)).take(12)
        val safeName = sanitizeAndShortenFileName(metadata.name, uriHash, maxBytes = 180)
        val destFile = File(targetDir, safeName)
        val metaFile = File(targetDir, "\$safeName.meta")

        // Ensure canonical path stays strictly inside targetDir.
        val canonicalTarget = runCatching { targetDir.canonicalPath }.getOrElse {
            return SafResult.IoError("Direktori internal tidak dapat diverifikasi.")
        }
        val canonicalDest = runCatching { destFile.canonicalPath }.getOrElse {
            return SafResult.IoError("Nama file tujuan tidak valid.")
        }
        if (!canonicalDest.startsWith(canonicalTarget + File.separator)) {
            return SafResult.PermissionDenied("Akses file ditolak: nama file keluar dari direktori internal.")
        }

        // Reuse existing identical staged file to avoid unnecessary duplication.
        if (destFile.exists() && destFile.isFile && destFile.canRead() && destFile.length() > 0L && metaFile.exists()) {
            val saved = runCatching { JSONObject(metaFile.readText(Charsets.UTF_8)) }.getOrNull()
            val savedUri = saved?.optString("uri").orEmpty()
            val savedSize = saved?.optLong("sizeBytes", -1L) ?: -1L
            val savedSha = saved?.optString("sha256").orEmpty()
            val sizeMatches = metadata.sizeBytes <= 0L || (savedSize == metadata.sizeBytes && destFile.length() == metadata.sizeBytes)
            if (savedUri == uri.toString() && sizeMatches && savedSha.length == 64) {
                onProgress?.invoke("File siap dibuka.", destFile.length(), destFile.length())
                return SafResult.Success(
                    SafStagedFile(
                        uri = uri,
                        displayName = metadata.name,
                        sourceSizeBytes = metadata.sizeBytes,
                        stagedFile = destFile,
                        stagedSizeBytes = destFile.length(),
                        sha256 = savedSha,
                        reusedExisting = true,
                        persistedPermission = hasPersistedReadPermission(uri)
                    )
                )
            }
        }

        // Check StatFs free space before copying (with safety reserve).
        val availableBytes = getAvailableStorageBytes(targetDir)
        val requiredBytes = if (metadata.sizeBytes > 0L) metadata.sizeBytes + minReserveBytes else minReserveBytes
        if (availableBytes in 1 until requiredBytes) {
            return SafResult.InsufficientStorage(
                requiredBytes = requiredBytes,
                availableBytes = availableBytes,
                reason = "Penyimpanan tidak cukup. Dibutuhkan minimal \${formatBytesSimple(requiredBytes)}, tersedia \${formatBytesSimple(availableBytes)}."
            )
        }

        val partFile = File(targetDir, "\$safeName.part")
        if (partFile.exists()) {
            runCatching { partFile.delete() }
        }

        onProgress?.invoke("Sedang membaca file.", 0L, metadata.sizeBytes)

        val digest = MessageDigest.getInstance("SHA-256")
        var totalCopied = 0L
        return try {
            val inputStream = context.contentResolver.openInputStream(uri)
                ?: return SafResult.PermissionDenied("Akses file ditolak: ContentResolver tidak dapat membuka aliran data URI.")

            inputStream.use { input ->
                java.io.FileOutputStream(partFile).use { output ->
                    val buffer = ByteArray(64 * 1024)
                    var read = input.read(buffer)
                    var lastSpaceCheck = 0L
                    var lastProgressMs = 0L
                    var lastProgressBytes = 0L
                    onProgress?.invoke("Sedang menyalin file.", 0L, metadata.sizeBytes)
                    while (read >= 0) {
                        if (cancelFlag?.get() == true) {
                            throw IOException("CANCELLED: Penyalinan file dibatalkan oleh pengguna.")
                        }
                        if (read > 0) {
                            totalCopied += read
                            if (totalCopied - lastSpaceCheck >= 8L * 1024L * 1024L) {
                                lastSpaceCheck = totalCopied
                                val remain = getAvailableStorageBytes(targetDir)
                                if (remain in 1 until (minReserveBytes / 2L)) {
                                    throw IOException("ENOSPC: Penyimpanan tidak cukup saat menyalin file.")
                                }
                            }
                            digest.update(buffer, 0, read)
                            output.write(buffer, 0, read)
                            val nowMs = System.currentTimeMillis()
                            if (nowMs - lastProgressMs >= 150L || totalCopied - lastProgressBytes >= 2L * 1024L * 1024L) {
                                lastProgressMs = nowMs
                                lastProgressBytes = totalCopied
                                onProgress?.invoke("Sedang menyalin file.", totalCopied, metadata.sizeBytes)
                            }
                        }
                        read = input.read(buffer)
                    }
                    output.flush()
                    runCatching { output.fd.sync() }
                }
            }

            if (totalCopied <= 0L) {
                runCatching { partFile.delete() }
                return SafResult.IoError("COPY_FAILED: File kosong (0 byte) atau gagal dibaca sepenuhnya dari ContentResolver.")
            }

            if (metadata.sizeBytes > 0L && totalCopied != metadata.sizeBytes) {
                runCatching { partFile.delete() }
                return SafResult.IoError("COPY_FAILED: Integritas salinan tidak cocok (terbaca \$totalCopied dari \${metadata.sizeBytes} byte).")
            }

            if (destFile.exists()) {
                runCatching { destFile.delete() }
            }
            if (!partFile.renameTo(destFile)) {
                runCatching { partFile.copyTo(destFile, overwrite = true) }
                runCatching { partFile.delete() }
            }
            if (!destFile.exists() || !destFile.isFile) {
                return SafResult.IoError("COPY_FAILED: File hasil salinan tidak ditemukan setelah dipindahkan ke direktori staging: \${destFile.absolutePath}")
            }
            if (!destFile.canRead()) {
                return SafResult.PermissionDenied("Akses file ditolak: salinan internal tidak dapat dibaca: \${destFile.absolutePath}")
            }
            if (destFile.length() <= 0L || destFile.length() != totalCopied) {
                return SafResult.IoError("COPY_FAILED: Verifikasi ukuran salinan gagal di direktori internal (\${destFile.length()} dari \$totalCopied byte).")
            }

            val sha256 = digest.digest().joinToString("") { b -> "%02x".format(b) }
            runCatching {
                val metaJson = JSONObject()
                    .put("uri", uri.toString())
                    .put("displayName", metadata.name)
                    .put("sizeBytes", totalCopied)
                    .put("sha256", sha256)
                    .put("stagedAtMs", System.currentTimeMillis())
                metaFile.writeText(metaJson.toString(), Charsets.UTF_8)
            }

            onProgress?.invoke("File siap dibuka.", totalCopied, totalCopied)
            SafResult.Success(
                SafStagedFile(
                    uri = uri,
                    displayName = metadata.name,
                    sourceSizeBytes = metadata.sizeBytes,
                    stagedFile = destFile,
                    stagedSizeBytes = totalCopied,
                    sha256 = sha256,
                    reusedExisting = false,
                    persistedPermission = hasPersistedReadPermission(uri)
                )
            )
        } catch (sec: SecurityException) {
            runCatching { partFile.delete() }
            NexoraLogger.error("SafFileManager", "SecurityException saat menyalin file SAF", sec)
            SafResult.PermissionDenied("Akses file ditolak oleh Android Scoped Storage: \${sec.message ?: "SecurityException"}")
        } catch (fnf: FileNotFoundException) {
            runCatching { partFile.delete() }
            NexoraLogger.error("SafFileManager", "FileNotFoundException saat menyalin file SAF", fnf)
            SafResult.NotFound("File tidak ditemukan atau telah dihapus/dipindahkan: \${fnf.message ?: "FileNotFoundException"}")
        } catch (io: IOException) {
            runCatching { partFile.delete() }
            val msg = io.message.orEmpty()
            if (msg.startsWith("CANCELLED:")) {
                SafResult.IoError(msg)
            } else if (msg.contains("ENOSPC", ignoreCase = true) || msg.contains("No space left", ignoreCase = true)) {
                val avail = getAvailableStorageBytes(targetDir)
                SafResult.InsufficientStorage(
                    requiredBytes = requiredBytes,
                    availableBytes = avail,
                    reason = "Penyimpanan tidak cukup untuk menyalin file ke direktori internal NEXORA."
                )
            } else {
                NexoraLogger.error("SafFileManager", "IOException saat menyalin file SAF", io)
                SafResult.IoError("COPY_FAILED: Gagal membaca atau menyalin file: \${msg.ifBlank { "kesalahan I/O" }}")
            }
        } catch (ex: Exception) {
            runCatching { partFile.delete() }
            NexoraLogger.error("SafFileManager", "Kesalahan tidak terduga saat staging SAF", ex)
            SafResult.IoError("COPY_FAILED: \${ex.message ?: "Gagal menyalin file ke direktori internal."}")
        }
    }

    /**
     * Safely extracts a staged .zip package containing a Windows installer/executable (.exe/.msi/.bat/.cmd)
     * using streaming ZipInputStream with Zip Slip protection, size limits, and cancellation support.
     */
    fun extractZipWindowsPackage(
        zipFile: File,
        stagingRootDir: File,
        cancelFlag: AtomicBoolean? = null,
        maxTotalExtractedBytes: Long = 2L * 1024L * 1024L * 1024L,
        maxEntries: Int = 512
    ): SafResult<File> {
        val outDirName = "zip_" + sha256Hex(zipFile.name.toByteArray(Charsets.UTF_8)).take(12)
        val outDir = File(stagingRootDir, outDirName)
        val canonicalRoot = runCatching { outDir.canonicalPath }.getOrElse {
            return SafResult.IoError("Direktori ekstraksi ZIP tidak valid.")
        }
        val availableBytes = getAvailableStorageBytes(stagingRootDir)
        val minNeeded = (zipFile.length() * 2L).coerceAtLeast(32L * 1024L * 1024L)
        if (availableBytes in 1L until minNeeded) {
            return SafResult.InsufficientStorage(
                requiredBytes = minNeeded,
                availableBytes = availableBytes,
                reason = "Penyimpanan tidak cukup untuk mengekstrak arsip ZIP (tersedia \${formatBytesSimple(availableBytes)})."
            )
        }
        if (outDir.exists()) runCatching { outDir.deleteRecursively() }
        if (!outDir.mkdirs()) {
            return SafResult.IoError("Gagal membuat direktori ekstraksi internal untuk arsip ZIP.")
        }

        val candidates = mutableListOf<File>()
        var totalExtracted = 0L
        var entryCount = 0
        return try {
            ZipInputStream(zipFile.inputStream().buffered(64 * 1024)).use { zis ->
                val buf = ByteArray(64 * 1024)
                var entry = zis.nextEntry
                while (entry != null) {
                    if (cancelFlag?.get() == true) {
                        throw IOException("CANCELLED: Ekstraksi ZIP dibatalkan oleh pengguna.")
                    }
                    entryCount++
                    if (entryCount > maxEntries) {
                        throw IOException("Arsip ZIP memiliki terlalu banyak berkas (> \$maxEntries).")
                    }
                    val target = File(outDir, entry.name)
                    val canonicalTarget = target.canonicalPath
                    if (!canonicalTarget.startsWith(canonicalRoot + File.separator)) {
                        throw SecurityException("Entri ZIP tidak aman (Zip Slip terdeteksi): \${entry.name}")
                    }
                    if (entry.isDirectory) {
                        target.mkdirs()
                    } else {
                        target.parentFile?.mkdirs()
                        java.io.FileOutputStream(target).use { out ->
                            var read = zis.read(buf)
                            while (read >= 0) {
                                if (cancelFlag?.get() == true) {
                                    throw IOException("CANCELLED: Ekstraksi ZIP dibatalkan oleh pengguna.")
                                }
                                if (read > 0) {
                                    totalExtracted += read
                                    if (totalExtracted > maxTotalExtractedBytes) {
                                        throw IOException("Ukuran ekstraksi ZIP melebihi batas aman (2 GB).")
                                    }
                                    out.write(buf, 0, read)
                                }
                                read = zis.read(buf)
                            }
                            out.flush()
                            runCatching { out.fd.sync() }
                        }
                        val ext = target.name.substringAfterLast('.', "").lowercase(Locale.US)
                        if (target.length() > 0L && (ext == "exe" || ext == "msi" || ext == "bat" || ext == "cmd")) {
                            candidates.add(target)
                        }
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }
            if (candidates.isEmpty()) {
                return SafResult.IoError("Arsip ZIP tidak berisi file executable Windows (.exe, .msi, .bat, atau .cmd).")
            }
            val preferred = candidates.firstOrNull {
                val n = it.name.lowercase(Locale.US)
                n.contains("setup") || n.contains("install")
            } ?: candidates.firstOrNull { it.extension.equals("exe", ignoreCase = true) }
                ?: candidates.firstOrNull { it.extension.equals("msi", ignoreCase = true) }
                ?: candidates.first()
            SafResult.Success(preferred)
        } catch (sec: SecurityException) {
            runCatching { outDir.deleteRecursively() }
            SafResult.PermissionDenied(sec.message ?: "Arsip ZIP ditolak oleh pemeriksaan keamanan.")
        } catch (io: IOException) {
            runCatching { outDir.deleteRecursively() }
            val msg = io.message.orEmpty()
            SafResult.IoError(if (msg.startsWith("CANCELLED:")) msg else "Gagal mengekstrak arsip ZIP: \${msg.ifBlank { "arsip rusak" }}")
        }
    }

    /**
     * Safely removes leftover .part temp files and prunes old unused staged copies beyond the
     * age or total size budget. Never touches original user files outside targetDir.
     */
    fun cleanupStaleStagedFiles(
        targetDir: File,
        maxAgeMs: Long = 7L * 24L * 3600L * 1000L,
        maxTotalBytes: Long = 1024L * 1024L * 1024L
    ): Int {
        if (!targetDir.exists() || !targetDir.isDirectory) return 0
        var removed = 0
        val now = System.currentTimeMillis()
        val children = targetDir.listFiles().orEmpty()

        // Always delete interrupted .part temp files.
        for (file in children) {
            if (file.isFile && file.name.endsWith(".part")) {
                if (runCatching { file.delete() }.getOrDefault(false)) removed++
            }
        }

        // Remove expired data files (+ paired .meta sidecars).
        val remaining = targetDir.listFiles().orEmpty()
            .filter { it.isFile && !it.name.endsWith(".meta") && !it.name.endsWith(".part") }
            .sortedBy { it.lastModified() }
            .toMutableList()

        val iter = remaining.iterator()
        while (iter.hasNext()) {
            val file = iter.next()
            if (now - file.lastModified() > maxAgeMs) {
                runCatching { File(targetDir, "\${file.name}.meta").delete() }
                if (runCatching { file.delete() }.getOrDefault(false)) removed++
                iter.remove()
            }
        }

        var totalBytes = remaining.sumOf { it.length().coerceAtLeast(0L) }
        for (file in remaining) {
            if (totalBytes <= maxTotalBytes) break
            val size = file.length().coerceAtLeast(0L)
            runCatching { File(targetDir, "\${file.name}.meta").delete() }
            if (runCatching { file.delete() }.getOrDefault(false)) {
                totalBytes -= size
                removed++
            }
        }
        return removed
    }

    companion object {
        private const val PREFS_NAME = "nexora_saf_prefs"
        private const val KEY_ONBOARDING_COMPLETED = "onboarding_completed"
        private const val KEY_ONBOARDING_SKIPPED = "onboarding_skipped"
        private const val KEY_PRIMARY_TREE_URI = "primary_tree_uri"
        private const val KEY_DOWNLOADS_TREE_URI = "downloads_tree_uri"

        fun isWindowsPackageExtension(ext: String): Boolean {
            val normalized = ext.lowercase(Locale.US)
            return normalized == "exe" || normalized == "msi" || normalized == "bat" || normalized == "cmd" || normalized == "zip"
        }

        fun sanitizeAndShortenFileName(
            rawName: String,
            hashTag: String,
            maxBytes: Int = 180
        ): String {
            val baseLeaf = rawName.replace('\\\\', '/').substringAfterLast('/').trim()
                .replace(Regex("[\\\\u0000-\\\\u001F]"), "")
            val rawDot = baseLeaf.lastIndexOf('.')
            val rawExt = if (rawDot > 0 && rawDot < baseLeaf.length - 1) {
                baseLeaf.substring(rawDot)
                    .replace(Regex("[^A-Za-z0-9.]"), "")
                    .take(12)
                    .let { if (it.startsWith(".") && it.length > 1) it else "" }
            } else {
                ""
            }
            val rawStemInput = if (rawExt.isNotEmpty()) baseLeaf.substring(0, rawDot) else baseLeaf
            val rawStem = rawStemInput
                .replace(Regex("[^A-Za-z0-9._-]"), "_")
                .trim('.', '_')
                .ifBlank { "package" }
            val safeTag = hashTag.replace(Regex("[^A-Za-z0-9]"), "").take(12).ifEmpty { "saf" }
            val suffix = "_\$safeTag\$rawExt"
            val maxStemBytes = (maxBytes - suffix.toByteArray(Charsets.UTF_8).size).coerceAtLeast(16)

            val stemBuilder = StringBuilder()
            var used = 0
            for (ch in rawStem) {
                val chBytes = ch.toString().toByteArray(Charsets.UTF_8).size
                if (used + chBytes > maxStemBytes) break
                stemBuilder.append(ch)
                used += chBytes
            }
            val finalStem = stemBuilder.toString().trim('.', '_').ifBlank { "package" }
            return "\$finalStem\$suffix"
        }

        private fun sha256Hex(bytes: ByteArray): String =
            MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { b -> "%02x".format(b) }

        private fun formatBytesSimple(bytes: Long): String {
            if (bytes < 1024L) return "\$bytes B"
            val kb = bytes / 1024.0
            if (kb < 1024.0) return String.format(Locale.US, "%.1f KB", kb)
            val mb = kb / 1024.0
            if (mb < 1024.0) return String.format(Locale.US, "%.1f MB", mb)
            return String.format(Locale.US, "%.2f GB", mb / 1024.0)
        }

        fun sortEntries(
            entries: List<SafEntry>,
            sortBy: SafSortField,
            ascending: Boolean
        ): List<SafEntry> {
            val comparator = compareBy<SafEntry> {
                when (sortBy) {
                    SafSortField.NAME -> it.name.lowercase(Locale.US)
                    SafSortField.SIZE -> it.sizeBytes
                    SafSortField.DATE -> it.lastModifiedEpochMs
                    SafSortField.TYPE -> it.extension.lowercase(Locale.US)
                }
            }.thenBy { it.name.lowercase(Locale.US) }

            val ordered = if (ascending) entries.sortedWith(comparator)
            else entries.sortedWith(comparator.reversed())
            return ordered.sortedByDescending { it.isDirectory }
        }

        fun sortItems(
            items: List<SafSortableItem>,
            sortBy: SafSortField,
            ascending: Boolean
        ): List<SafSortableItem> {
            val comparator = compareBy<SafSortableItem> {
                when (sortBy) {
                    SafSortField.NAME -> it.name.lowercase(Locale.US)
                    SafSortField.SIZE -> it.sizeBytes
                    SafSortField.DATE -> it.lastModifiedEpochMs
                    SafSortField.TYPE -> it.extension.lowercase(Locale.US)
                }
            }.thenBy { it.name.lowercase(Locale.US) }

            val ordered = if (ascending) items.sortedWith(comparator)
            else items.sortedWith(comparator.reversed())
            return ordered.sortedByDescending { it.isDirectory }
        }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/apk/ApkPackageInstallerManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Instalasi APK resmi berbasis Android PackageInstaller Session API + pre-flight ARM64 + permission check + wajib persetujuan sistem.',
    content: `package com.nexora.system.apk

import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageInstaller
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.nexora.system.logging.NexoraLogger
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

sealed class InstallSessionState {
    data object Idle : InstallSessionState()
    data object Inspecting : InstallSessionState()
    data class Blocked(val reason: String) : InstallSessionState()
    data object CreatingSession : InstallSessionState()
    data class Streaming(val sessionId: Int, val bytesCopied: Long) : InstallSessionState()
    data class AwaitingUserConsent(val sessionId: Int, val message: String) : InstallSessionState()
    data class Installing(val sessionId: Int) : InstallSessionState()
    data class Succeeded(val sessionId: Int, val packageName: String?) : InstallSessionState()
    data class Failed(
        val sessionId: Int,
        val statusCode: Int,
        val message: String,
        val recoveryHint: String
    ) : InstallSessionState()
}

object ApkInstallStateBus {
    private val _state = MutableStateFlow<InstallSessionState>(InstallSessionState.Idle)
    val state: StateFlow<InstallSessionState> = _state.asStateFlow()

    fun update(next: InstallSessionState) {
        _state.value = next
    }

    fun reset() {
        _state.value = InstallSessionState.Idle
    }
}

class ApkPackageInstallerManager(private val context: Context) {

    fun canRequestPackageInstalls(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.packageManager.canRequestPackageInstalls()
        } else {
            true
        }

    fun buildUnknownSourcesSettingsIntent(): Intent? =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:\${context.packageName}")
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        } else {
            null
        }

    fun abandonSession(sessionId: Int) {
        runCatching {
            context.packageManager.packageInstaller.abandonSession(sessionId)
            NexoraLogger.info("ApkInstaller", "Sesi PackageInstaller #$sessionId dibatalkan.")
        }.onFailure {
            NexoraLogger.warn("ApkInstaller", "Gagal membatalkan sesi #$sessionId: \${it.message}")
        }
    }

    fun getActiveSessions(): List<PackageInstaller.SessionInfo> =
        runCatching { context.packageManager.packageInstaller.mySessions }.getOrDefault(emptyList())

    fun startInstallSession(
        apkUri: Uri,
        displayName: String,
        inspector: ApkArm64Inspector? = null
    ): Result<Int> {
        if (!canRequestPackageInstalls()) {
            val msg = "Izin REQUEST_INSTALL_PACKAGES belum diberikan oleh pengguna."
            ApkInstallStateBus.update(InstallSessionState.Blocked(msg))
            return Result.failure(SecurityException(msg))
        }

        if (inspector != null) {
            ApkInstallStateBus.update(InstallSessionState.Inspecting)
            val preflight = inspector.inspectFromUri(apkUri, displayName)
            val report = preflight.getOrElse { err ->
                val msg = err.message ?: "Gagal memeriksa APK sebelum sesi instalasi."
                ApkInstallStateBus.update(InstallSessionState.Blocked(msg))
                return Result.failure(err)
            }
            if (!report.arm64Compliant) {
                val reason = report.blockingErrors.firstOrNull()
                    ?: "APK tidak memenuhi kebijakan ABI NEXORA (arm64-v8a / armeabi-v7a)."
                ApkInstallStateBus.update(InstallSessionState.Blocked(reason))
                return Result.failure(IllegalArgumentException(reason))
            }
        }

        var createdSessionId = -1
        return runCatching {
            ApkInstallStateBus.update(InstallSessionState.CreatingSession)
            val installer = context.packageManager.packageInstaller
            val params = PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL).apply {
                setAppLabel(displayName)
            }
            val sessionId = installer.createSession(params)
            createdSessionId = sessionId

            installer.openSession(sessionId).use { session ->
                val input = context.contentResolver.openInputStream(apkUri)
                    ?: error("Tidak dapat membuka stream APK melalui SAF.")
                input.use { src ->
                    session.openWrite(displayName, 0, -1).use { out ->
                        val buffer = ByteArray(16 * 1024)
                        var total = 0L
                        var read = src.read(buffer)
                        while (read > 0) {
                            out.write(buffer, 0, read)
                            total += read
                            ApkInstallStateBus.update(InstallSessionState.Streaming(sessionId, total))
                            read = src.read(buffer)
                        }
                        session.fsync(out)
                    }
                }

                val intent = Intent(context, PackageInstallResultReceiver::class.java).apply {
                    putExtra(PackageInstaller.EXTRA_SESSION_ID, sessionId)
                }
                val mutabilityFlag = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    PendingIntent.FLAG_MUTABLE
                } else {
                    0
                }
                val pendingIntent = PendingIntent.getBroadcast(
                    context,
                    sessionId,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT or mutabilityFlag
                )
                ApkInstallStateBus.update(InstallSessionState.Installing(sessionId))
                session.commit(pendingIntent.intentSender)
            }
            sessionId
        }.onFailure { err ->
            if (createdSessionId >= 0) {
                abandonSession(createdSessionId)
            }
            NexoraLogger.error("ApkInstaller", "Gagal memulai sesi PackageInstaller", err)
            ApkInstallStateBus.update(
                InstallSessionState.Failed(
                    sessionId = createdSessionId,
                    statusCode = PackageInstaller.STATUS_FAILURE,
                    message = err.message ?: "Stream instalasi terputus.",
                    recoveryHint = mapStatusToRecoveryHint(PackageInstaller.STATUS_FAILURE)
                )
            )
        }
    }

    companion object {
        fun mapStatusToRecoveryHint(statusCode: Int): String = when (statusCode) {
            PackageInstaller.STATUS_PENDING_USER_ACTION ->
                "Lanjutkan konfirmasi instalasi pada dialog resmi sistem Android."
            PackageInstaller.STATUS_FAILURE_ABORTED ->
                "Instalasi dibatalkan. Anda dapat memulai ulang sesi PackageInstaller kapan saja."
            PackageInstaller.STATUS_FAILURE_BLOCKED ->
                "Periksa izin sumber tak dikenal (REQUEST_INSTALL_PACKAGES) atau kebijakan keamanan perangkat."
            PackageInstaller.STATUS_FAILURE_CONFLICT ->
                "Konflik tanda tangan (signature) dengan paket yang sudah terpasang. Copot versi lama bila aman."
            PackageInstaller.STATUS_FAILURE_INCOMPATIBLE ->
                "APK tidak kompatibel dengan ABI perangkat (arm64-v8a / armeabi-v7a) atau versi Android (API 29+)."
            PackageInstaller.STATUS_FAILURE_INVALID ->
                "Arsip APK rusak atau tanda tangan V2/V3 tidak valid. Verifikasi ulang SHA-256."
            PackageInstaller.STATUS_FAILURE_STORAGE ->
                "Ruang penyimpanan perangkat tidak mencukupi. Kosongkan ruang lalu coba lagi."
            else ->
                "Periksa izin berkas SAF dan log NEXORA/ApkInstaller sebelum mencoba ulang."
        }
    }
}

class PackageInstallResultReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val sessionId = intent.getIntExtra(PackageInstaller.EXTRA_SESSION_ID, -1)
        val status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE)
        val message = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE).orEmpty()
        val packageName = intent.getStringExtra(PackageInstaller.EXTRA_PACKAGE_NAME)

        when (status) {
            PackageInstaller.STATUS_PENDING_USER_ACTION -> {
                // Wajib meneruskan dialog persetujuan Android — tidak pernah dilewati.
                val confirmIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    intent.getParcelableExtra(Intent.EXTRA_INTENT)
                }
                ApkInstallStateBus.update(
                    InstallSessionState.AwaitingUserConsent(
                        sessionId = sessionId,
                        message = "Dialog konfirmasi sistem Android dibuka. Tinjau izin lalu setujui atau batalkan."
                    )
                )
                if (confirmIntent != null) {
                    confirmIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    runCatching { context.startActivity(confirmIntent) }.onFailure { err ->
                        NexoraLogger.error("ApkInstaller", "Gagal membuka dialog konfirmasi Android", err)
                        ApkInstallStateBus.update(
                            InstallSessionState.Failed(
                                sessionId = sessionId,
                                statusCode = PackageInstaller.STATUS_FAILURE,
                                message = "Tidak dapat membuka dialog konfirmasi sistem: \${err.message}",
                                recoveryHint = ApkPackageInstallerManager.mapStatusToRecoveryHint(PackageInstaller.STATUS_FAILURE)
                            )
                        )
                    }
                }
            }
            PackageInstaller.STATUS_SUCCESS -> {
                NexoraLogger.info("ApkInstaller", "Instalasi sukses: $packageName (sesi #$sessionId)")
                ApkInstallStateBus.update(InstallSessionState.Succeeded(sessionId, packageName))
            }
            else -> {
                val hint = ApkPackageInstallerManager.mapStatusToRecoveryHint(status)
                NexoraLogger.warn("ApkInstaller", "Instalasi gagal ($status): $message")
                ApkInstallStateBus.update(
                    InstallSessionState.Failed(
                        sessionId = sessionId,
                        statusCode = status,
                        message = message.ifBlank { "Instalasi ditolak oleh Android PackageInstaller." },
                        recoveryHint = hint
                    )
                )
            }
        }
    }
}
`,
  },
  {
    path: 'core/data/src/main/java/com/nexora/data/repository/DesktopRepository.kt',
    module: ':core:data',
    language: 'kotlin',
    description: 'Repository sederhana untuk abstraksi Room & DataStore di DI container.',
    content: `package com.nexora.data.repository

import com.nexora.data.ApkInstallHistoryEntity
import com.nexora.data.DesktopIconEntity
import com.nexora.data.DesktopPreferencesModel
import com.nexora.data.NexoraDatabase
import com.nexora.data.NexoraPreferences
import com.nexora.data.RuntimeRecordEntity
import com.nexora.data.WindowStateEntity
import kotlinx.coroutines.flow.Flow

interface DesktopRepository {
    val preferences: Flow<DesktopPreferencesModel>
    val desktopIcons: Flow<List<DesktopIconEntity>>
    val runtimeRecords: Flow<List<RuntimeRecordEntity>>
    val windowStates: Flow<List<WindowStateEntity>>
    val apkInstallHistory: Flow<List<ApkInstallHistoryEntity>>
    suspend fun saveIcons(icons: List<DesktopIconEntity>)
    suspend fun removeIcons(appIds: List<String>)
    suspend fun saveRuntimeRecord(record: RuntimeRecordEntity)
    suspend fun getRuntimeRecord(runtimeId: String): RuntimeRecordEntity?
    suspend fun deleteRuntimeRecord(runtimeId: String)
    suspend fun clearRuntimeRecords()
    suspend fun saveWindowStates(states: List<WindowStateEntity>)
    suspend fun deleteWindowState(id: String)
    suspend fun recordApkInstall(entry: ApkInstallHistoryEntity)
    suspend fun clearApkInstallHistory()
    suspend fun setDarkTheme(enabled: Boolean)
    suspend fun setWallpaper(wallpaperId: String)
    suspend fun setTaskbarCentered(enabled: Boolean)
    suspend fun setGraphicsPreference(mode: String)
    suspend fun setDesktopShortcutsVersion(version: Int)
}

class DefaultDesktopRepository(
    private val database: NexoraDatabase,
    private val dataStore: NexoraPreferences
) : DesktopRepository {
    override val preferences: Flow<DesktopPreferencesModel> = dataStore.preferences
    override val desktopIcons: Flow<List<DesktopIconEntity>> = database.desktopIconDao().observeAll()
    override val runtimeRecords: Flow<List<RuntimeRecordEntity>> = database.runtimeRecordDao().observeAll()
    override val windowStates: Flow<List<WindowStateEntity>> = database.windowStateDao().observeAll()
    override val apkInstallHistory: Flow<List<ApkInstallHistoryEntity>> =
        database.apkInstallHistoryDao().observeRecent()

    override suspend fun saveIcons(icons: List<DesktopIconEntity>) {
        database.desktopIconDao().upsertAll(icons)
    }

    override suspend fun removeIcons(appIds: List<String>) {
        if (appIds.isNotEmpty()) {
            database.desktopIconDao().deleteByIds(appIds)
        }
    }

    override suspend fun saveRuntimeRecord(record: RuntimeRecordEntity) {
        database.runtimeRecordDao().upsert(record)
    }

    override suspend fun getRuntimeRecord(runtimeId: String): RuntimeRecordEntity? =
        database.runtimeRecordDao().getById(runtimeId)

    override suspend fun deleteRuntimeRecord(runtimeId: String) {
        database.runtimeRecordDao().deleteById(runtimeId)
    }

    override suspend fun clearRuntimeRecords() {
        database.runtimeRecordDao().deleteAll()
    }

    override suspend fun saveWindowStates(states: List<WindowStateEntity>) {
        database.windowStateDao().upsertAll(states)
    }

    override suspend fun deleteWindowState(id: String) {
        database.windowStateDao().deleteById(id)
    }

    override suspend fun recordApkInstall(entry: ApkInstallHistoryEntity) {
        database.apkInstallHistoryDao().upsert(entry)
    }

    override suspend fun clearApkInstallHistory() {
        database.apkInstallHistoryDao().clearAll()
    }

    override suspend fun setDarkTheme(enabled: Boolean) {
        dataStore.updateDarkTheme(enabled)
    }

    override suspend fun setWallpaper(wallpaperId: String) {
        dataStore.updateWallpaper(wallpaperId)
    }

    override suspend fun setTaskbarCentered(enabled: Boolean) {
        dataStore.updateTaskbarCentered(enabled)
    }

    override suspend fun setGraphicsPreference(mode: String) {
        dataStore.updateGraphicsPreference(mode)
    }

    override suspend fun setDesktopShortcutsVersion(version: Int) {
        dataStore.updateDesktopShortcutsVersion(version)
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/info/SystemInfoProvider.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Penyedia informasi perangkat Android 10+ lengkap: CPU ABI & fitur JNI, RAM, storage (StatFs), evaluasi kompatibilitas, dan ekspor laporan diagnostik.',
    content: `package com.nexora.system.info

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.StatFs
import com.nexora.nativecore.NexoraNativeBridge
import com.nexora.system.gpu.GpuCapabilities

enum class CheckStatus { PASS, WARN, FAIL }

data class DeviceCompatibilityCheck(
    val id: String,
    val label: String,
    val status: CheckStatus,
    val detail: String
)

data class DeviceCompatibilityReport(
    val allRequiredPassed: Boolean,
    val checks: List<DeviceCompatibilityCheck>,
    val recommendedAbi: String? = null,
    val supportsArm64Profile: Boolean = false,
    val supportsArm32Profile: Boolean = false
)

data class SystemSnapshot(
    val manufacturer: String,
    val model: String,
    val hardware: String,
    val board: String,
    val androidVersion: String,
    val sdkInt: Int,
    val primaryAbi: String,
    val supportedAbis: List<String>,
    val supported64BitAbis: List<String>,
    val cpuCoreCount: Int,
    val cpuFeaturesSummary: String,
    val cpuNativeDetailsJson: String,
    val totalRamMb: Long,
    val availableRamMb: Long,
    val lowMemory: Boolean,
    val ramThresholdMb: Long,
    val totalStorageMb: Long,
    val availableStorageMb: Long,
    val usedStorageMb: Long,
    val isArm64OnlyCompliant: Boolean,
    val processIs64Bit: Boolean = supported64BitAbis.contains("arm64-v8a")
)

object CompatibilityEvaluator {
    const val MIN_SDK_REQUIRED = 29
    const val RECOMMENDED_RAM_MB = 4096L
    const val RECOMMENDED_FREE_STORAGE_MB = 2048L

    fun evaluate(
        sdkInt: Int,
        supportedAbis: List<String>,
        totalRamMb: Long,
        availableStorageMb: Long,
        gpuConfirmed: Boolean,
        gpuSummary: String,
        supported64BitAbis: List<String> = supportedAbis.filter { it == "arm64-v8a" || it == "x86_64" },
        appProcessIs64Bit: Boolean = supported64BitAbis.contains("arm64-v8a"),
        apkAbi: String? = null,
        runtimeAbi: String? = null,
        runtimeNativeAvailable: Boolean? = null,
        nativeLibraryAbi: String? = null
    ): DeviceCompatibilityReport {
        val cpuHasArm64 = supportedAbis.contains("arm64-v8a")
        val cpuHasArm32 = supportedAbis.contains("armeabi-v7a")
        val osHas64 = supported64BitAbis.contains("arm64-v8a")
        val hasArm64Process = cpuHasArm64 && osHas64 && appProcessIs64Bit
        val recommendedAbi = when {
            hasArm64Process -> "arm64-v8a"
            cpuHasArm32 -> "armeabi-v7a"
            else -> null
        }

        val checks = mutableListOf(
            DeviceCompatibilityCheck(
                id = "sdk",
                label = "Versi Android (minSdk 29)",
                status = if (sdkInt >= MIN_SDK_REQUIRED) CheckStatus.PASS else CheckStatus.FAIL,
                detail = if (sdkInt >= MIN_SDK_REQUIRED) "API \$sdkInt memenuhi syarat Android 10+" else "API \$sdkInt di bawah minimum API 29"
            ),
            DeviceCompatibilityCheck(
                id = "abi",
                label = "Arsitektur CPU (Dual-Arch ARM64 / ARMv7)",
                status = if (recommendedAbi != null) CheckStatus.PASS else CheckStatus.FAIL,
                detail = when {
                    hasArm64Process -> "Mendukung arm64-v8a 64-bit penuh (CPU=\${supportedAbis.joinToString()}, proses=64-bit)"
                    cpuHasArm64 && !osHas64 && cpuHasArm32 -> "OS Android 32-bit pada CPU ARM64; profil ARM64 tidak aktif, otomatis dialihkan ke runtime ARMv7 (armeabi-v7a, proses=32-bit)"
                    cpuHasArm64 && !appProcessIs64Bit && cpuHasArm32 -> "CPU mendukung arm64-v8a namun proses aplikasi 32-bit (Process.is64Bit()=false); profil ARM64 tidak aktif, dialihkan aman ke ARMv7 (armeabi-v7a)"
                    cpuHasArm64 && !appProcessIs64Bit -> "INCOMPATIBLE: CPU arm64-v8a berjalan sebagai proses 32-bit tanpa dukungan armeabi-v7a"
                    cpuHasArm64 && !osHas64 -> "INCOMPATIBLE: CPU arm64-v8a pada OS non-64-bit tanpa dukungan armeabi-v7a"
                    cpuHasArm32 -> "Mendukung profil ARMv7 32-bit (armeabi-v7a) saja — bukan ARM64; memerlukan dependency ARM32 lengkap (ELF32 EM_ARM=40)"
                    else -> "INCOMPATIBLE: ABI arm64-v8a maupun armeabi-v7a tidak ditemukan"
                }
            ),
            DeviceCompatibilityCheck(
                id = "ram",
                label = "Kapasitas RAM",
                status = when {
                    totalRamMb >= RECOMMENDED_RAM_MB -> CheckStatus.PASS
                    totalRamMb >= 2048L -> CheckStatus.WARN
                    else -> CheckStatus.FAIL
                },
                detail = "\$totalRamMb MB terdeteksi (rekomendasi >= \$RECOMMENDED_RAM_MB MB)"
            ),
            DeviceCompatibilityCheck(
                id = "storage",
                label = "Ruang Penyimpanan Kosong",
                status = when {
                    availableStorageMb >= RECOMMENDED_FREE_STORAGE_MB -> CheckStatus.PASS
                    availableStorageMb >= 512L -> CheckStatus.WARN
                    else -> CheckStatus.FAIL
                },
                detail = "\$availableStorageMb MB tersedia (rekomendasi >= \$RECOMMENDED_FREE_STORAGE_MB MB)"
            ),
            DeviceCompatibilityCheck(
                id = "gpu",
                label = "Driver GPU (Vulkan / OpenGL ES)",
                status = if (gpuConfirmed) CheckStatus.PASS else CheckStatus.WARN,
                detail = gpuSummary
            )
        )

        val runtimeIssues = mutableListOf<String>()
        if (apkAbi != null) {
            when (apkAbi) {
                "arm64-v8a" -> {
                    if (!cpuHasArm64 || !osHas64) {
                        runtimeIssues += "APK ABI arm64-v8a tidak kompatibel dengan perangkat (\${supportedAbis.joinToString().ifBlank { "none" }})"
                    } else if (!appProcessIs64Bit && cpuHasArm32) {
                        runtimeIssues += "APK ABI arm64-v8a berbeda dengan proses 32-bit saat ini (Process.is64Bit()=false)"
                    }
                }
                "armeabi-v7a" -> {
                    if (!cpuHasArm32) {
                        runtimeIssues += "APK ABI armeabi-v7a tidak didukung perangkat (\${supportedAbis.joinToString().ifBlank { "none" }})"
                    }
                }
                else -> runtimeIssues += "APK ABI tidak didukung kebijakan dual-ABI NEXORA: \$apkAbi"
            }
        }
        if (runtimeAbi != null) {
            when (runtimeAbi) {
                "arm64-v8a" -> {
                    if (!hasArm64Process) {
                        runtimeIssues += "Runtime arm64-v8a tidak boleh dipaksa berjalan pada perangkat/proses 32-bit (recommended=\${recommendedAbi ?: "none"})"
                    }
                }
                "armeabi-v7a" -> {
                    if (!cpuHasArm32) {
                        runtimeIssues += "Runtime armeabi-v7a tidak cocok dengan ABI perangkat (\${supportedAbis.joinToString().ifBlank { "none" }})"
                    }
                }
                else -> runtimeIssues += "Runtime ABI tidak didukung: \$runtimeAbi"
            }
        }
        if (apkAbi != null && runtimeAbi != null && apkAbi != runtimeAbi) {
            runtimeIssues += "ABI aplikasi (\$apkAbi) berbeda dengan ABI runtime (\$runtimeAbi)"
        }
        if (nativeLibraryAbi != null) {
            when (nativeLibraryAbi) {
                "arm64-v8a" -> {
                    if (!hasArm64Process) {
                        runtimeIssues += "Native library ABI arm64-v8a tidak kompatibel dengan proses/perangkat saat ini"
                    }
                }
                "armeabi-v7a" -> {
                    if (!cpuHasArm32) {
                        runtimeIssues += "Native library ABI armeabi-v7a tidak didukung perangkat (\${supportedAbis.joinToString().ifBlank { "none" }})"
                    }
                }
                else -> runtimeIssues += "Native library ABI tidak didukung kebijakan dual-ABI NEXORA: \$nativeLibraryAbi"
            }
            if (apkAbi != null && nativeLibraryAbi != apkAbi) {
                runtimeIssues += "Native library ABI (\$nativeLibraryAbi) berbeda dengan APK ABI (\$apkAbi)"
            }
            if (runtimeAbi != null && nativeLibraryAbi != runtimeAbi) {
                runtimeIssues += "Native library ABI (\$nativeLibraryAbi) berbeda dengan runtime ABI (\$runtimeAbi)"
            }
        }
        if (runtimeNativeAvailable == false) {
            val targetLabel = runtimeAbi ?: nativeLibraryAbi ?: recommendedAbi ?: "unknown"
            runtimeIssues += "Binary native runtime untuk \$targetLabel belum tersedia; jangan nyatakan runtime siap"
        }

        if (apkAbi != null || runtimeAbi != null || nativeLibraryAbi != null || runtimeNativeAvailable != null) {
            val detailText = if (runtimeIssues.isEmpty()) {
                val targetLabel = runtimeAbi ?: nativeLibraryAbi ?: apkAbi ?: recommendedAbi ?: "unknown"
                val availLabel = if (runtimeNativeAvailable == true) "seluruh dependency native tersedia" else "kompatibel (ketersediaan binary belum dicek)"
                "Target \$targetLabel cocok dengan perangkat (\$availLabel)"
            } else {
                runtimeIssues.joinToString("; ")
            }
            checks += DeviceCompatibilityCheck(
                id = "runtime",
                label = "Kesesuaian APK, Native Library & Runtime",
                status = if (runtimeIssues.isEmpty()) CheckStatus.PASS else CheckStatus.FAIL,
                detail = detailText
            )
        }

        val requiredOk = checks.none { (it.id == "sdk" || it.id == "abi" || it.id == "runtime") && it.status == CheckStatus.FAIL }
        return DeviceCompatibilityReport(
            allRequiredPassed = requiredOk,
            checks = checks,
            recommendedAbi = recommendedAbi,
            supportsArm64Profile = hasArm64Process,
            supportsArm32Profile = cpuHasArm32
        )
    }
}

class SystemInfoProvider(private val context: Context) {
    fun snapshot(): SystemSnapshot {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        am?.getMemoryInfo(memInfo)

        val (totalStorageMb, availStorageMb) = runCatching {
            val stat = StatFs(context.filesDir.absolutePath)
            val total = stat.totalBytes / (1024L * 1024L)
            val avail = stat.availableBytes / (1024L * 1024L)
            total to avail
        }.getOrDefault(0L to 0L)

        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val abis64 = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty()
        val primary = abis.firstOrNull() ?: "unknown"
        val isProcess64 = runCatching { android.os.Process.is64Bit() }.getOrDefault(false)
        val cpuSummary = if (NexoraNativeBridge.isLibraryLoaded()) {
            runCatching { NexoraNativeBridge.getCpuSummary() }.getOrDefault("native-probe-error")
        } else {
            "native-lib-not-loaded"
        }
        val cpuJson = if (NexoraNativeBridge.isLibraryLoaded()) {
            runCatching { NexoraNativeBridge.probeCpuDetailsJson() }.getOrDefault("")
        } else {
            ""
        }

        return SystemSnapshot(
            manufacturer = Build.MANUFACTURER.orEmpty(),
            model = Build.MODEL.orEmpty(),
            hardware = Build.HARDWARE.orEmpty(),
            board = Build.BOARD.orEmpty(),
            androidVersion = Build.VERSION.RELEASE.orEmpty(),
            sdkInt = Build.VERSION.SDK_INT,
            primaryAbi = primary,
            supportedAbis = abis,
            supported64BitAbis = abis64,
            cpuCoreCount = Runtime.getRuntime().availableProcessors(),
            cpuFeaturesSummary = cpuSummary,
            cpuNativeDetailsJson = cpuJson,
            totalRamMb = memInfo.totalMem / (1024L * 1024L),
            availableRamMb = memInfo.availMem / (1024L * 1024L),
            lowMemory = memInfo.lowMemory,
            ramThresholdMb = memInfo.threshold / (1024L * 1024L),
            totalStorageMb = totalStorageMb,
            availableStorageMb = availStorageMb,
            usedStorageMb = (totalStorageMb - availStorageMb).coerceAtLeast(0L),
            isArm64OnlyCompliant = abis.contains("arm64-v8a") &&
                abis64.contains("arm64-v8a") &&
                isProcess64,
            processIs64Bit = isProcess64
        )
    }

    fun formatDiagnosticReport(snapshot: SystemSnapshot, gpu: GpuCapabilities): String = buildString {
        appendLine("=== NEXORA Device Diagnostic Report ===")
        appendLine("Perangkat : \${snapshot.manufacturer} \${snapshot.model} (\${snapshot.hardware}/\${snapshot.board})")
        appendLine("Android   : \${snapshot.androidVersion} (API \${snapshot.sdkInt})")
        appendLine("CPU ABI   : \${snapshot.primaryAbi} | \${snapshot.supportedAbis.joinToString()} (64-bit: \${snapshot.supported64BitAbis.joinToString().ifBlank { "none" }})")
        appendLine("Proses    : \${if (snapshot.processIs64Bit) "64-bit" else "32-bit"}")
        appendLine("CPU Cores : \${snapshot.cpuCoreCount} | \${snapshot.cpuFeaturesSummary}")
        appendLine("RAM       : \${snapshot.availableRamMb} MB bebas / \${snapshot.totalRamMb} MB total (lowMemory=\${snapshot.lowMemory})")
        appendLine("Storage   : \${snapshot.availableStorageMb} MB bebas / \${snapshot.totalStorageMb} MB total")
        appendLine("GPU Pref  : \${gpu.preference.displayLabel}")
        appendLine("GPU Aktif : \${gpu.selectedApi.name} (fallback=\${gpu.fallbackUsed}) - \${gpu.summary()}")
        appendLine("Catatan   : \${gpu.selectionReason}")
        appendLine("--- Log Diagnostik GPU ---")
        gpu.logs.forEach { appendLine("[\${it.severity.name}] \${it.message}") }
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/logging/NexoraLogger.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Wrapper logging terstruktur untuk diagnostik sistem dan runtime.',
    content: `package com.nexora.system.logging

import android.util.Log
import java.util.ArrayDeque

object NexoraLogger {
    private const val PREFIX = "NEXORA"
    private const val MAX_BUFFER_ENTRIES = 200
    private val buffer = ArrayDeque<String>(MAX_BUFFER_ENTRIES)

    @Synchronized
    private fun record(level: String, tag: String, message: String) {
        if (buffer.size >= MAX_BUFFER_ENTRIES) {
            buffer.removeFirst()
        }
        buffer.addLast("[$level][$tag] $message")
    }

    @Synchronized
    fun recentEntries(): List<String> = buffer.toList()

    @Synchronized
    fun trimBuffer() {
        while (buffer.size > 50) {
            buffer.removeFirst()
        }
    }

    fun info(tag: String, message: String) {
        record("I", tag, message)
        Log.i("$PREFIX/$tag", message)
    }

    fun warn(tag: String, message: String) {
        record("W", tag, message)
        Log.w("$PREFIX/$tag", message)
    }

    fun error(tag: String, message: String, throwable: Throwable? = null) {
        record("E", tag, message + (throwable?.message?.let { " ($it)" } ?: ""))
        Log.e("$PREFIX/$tag", message, throwable)
    }
}
`,
  },
];
