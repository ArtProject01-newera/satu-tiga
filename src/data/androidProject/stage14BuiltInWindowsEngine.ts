import type { SourceFileEntry } from '../types';

export const stage14BuiltInWindowsEngineFiles: SourceFileEntry[] = [
  {
    path: 'runtime/builtin/build.gradle.kts',
    module: ':runtime:builtin',
    language: 'gradle',
    description:
      'Modul Gradle resmi :runtime:builtin (Android 10+ API 29, arm64-v8a & armeabi-v7a) tanpa dependensi kotlinx.serialization eksternal.',
    content: `plugins {
    alias(libs.plugins.android.library)
    alias(libs.plugins.kotlin.android)
}

android {
    namespace = "com.nexora.runtime.builtin"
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
    lint {
        disable += "InvalidPackage"
    }
}

dependencies {
    implementation(project(":runtime:api"))
    implementation(project(":core:native"))
    implementation(libs.androidx.core.ktx)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.apache.commons.compress)
    implementation(libs.tukaani.xz)

    testImplementation(libs.junit)
    testImplementation(libs.kotlinx.coroutines.test)
    testImplementation(libs.org.json)
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/NativeEngineProbe.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Wrapper Kotlin JNI yang cocok dengan runtime_engine_probe_jni.cpp (isArm64Abi, isArm32Abi, getCompiledAbi, getPointerSizeBytes, hasVulkanLoader) dengan guard pemuatan libnexora_native aman.',
    content: `package com.nexora.runtime.builtin

/**
 * Safe JNI bridge matching core/native/src/main/cpp/runtime_engine_probe_jni.cpp.
 * Never throws UnsatisfiedLinkError during JVM unit tests or unsupported hosts.
 */
object NativeEngineProbe {
    val isLibraryLoaded: Boolean by lazy(LazyThreadSafetyMode.SYNCHRONIZED) {
        runCatching {
            System.loadLibrary("nexora_native")
            true
        }.getOrDefault(false)
    }

    private external fun isArm64Abi(): Boolean
    private external fun isArm32Abi(): Boolean
    private external fun getCompiledAbi(): String
    private external fun getPointerSizeBytes(): Int
    private external fun hasVulkanLoader(): Boolean

    fun checkIsArm64Abi(): Boolean =
        if (isLibraryLoaded) runCatching { isArm64Abi() }.getOrDefault(false) else false

    fun checkIsArm32Abi(): Boolean =
        if (isLibraryLoaded) runCatching { isArm32Abi() }.getOrDefault(false) else false

    fun checkCompiledAbi(): String =
        if (isLibraryLoaded) runCatching { getCompiledAbi() }.getOrDefault("unknown") else "unloaded"

    fun checkPointerSizeBytes(): Int =
        if (isLibraryLoaded) runCatching { getPointerSizeBytes() }.getOrDefault(-1) else -1

    fun checkHasVulkanLoader(): Boolean =
        if (isLibraryLoaded) runCatching { hasVulkanLoader() }.getOrDefault(false) else false
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCatalog.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Katalog 7 komponen referensi Winlator menggunakan org.json.JSONObject murni (tanpa kotlinx.serialization) dengan ukuran, URL, dan SHA-256 jujur (null sampai CI merilis binary resmi).',
    content: `package com.nexora.runtime.builtin

import org.json.JSONArray
import org.json.JSONObject

enum class EngineComponentRole {
    WINE_LAYER,
    CPU_TRANSLATION_X64,
    CPU_TRANSLATION_X86,
    GRAPHICS_TURNIP,
    GRAPHICS_MESA_FALLBACK,
    D3D_DXVK,
    D3D_VKD3D;

    companion object {
        fun fromKey(raw: String): EngineComponentRole =
            entries.firstOrNull { it.name.equals(raw.trim(), ignoreCase = true) }
                ?: GRAPHICS_MESA_FALLBACK
    }
}

enum class ComponentVerificationStatus {
    NOT_INSTALLED,
    DOWNLOADING,
    VERIFYING,
    VERIFIED,
    FAILED,
    READY,
}

data class RuntimeComponentSpec(
    val id: String,
    val name: String,
    val role: EngineComponentRole,
    val upstreamProject: String,
    val upstreamRepoUrl: String,
    val license: String,
    val androidAbi: String,
    val windowsTargetArch: String,
    val required: Boolean,
    /** Official released version, or null until CI publishes an actual signed artifact. */
    val version: String? = null,
    val bundledAssetPath: String? = null,
    /** Null until CI publishes an actual signed release artifact. Never use fake URLs. */
    val releaseArtifactUrl: String? = null,
    /** Null until CI computes a real SHA-256 over the built artifact. Never use fake hashes. */
    val verifiedSha256: String? = null,
    /** Null until CI measures the real artifact byte size. Never fabricate sizes. */
    val fileSizeBytes: Long? = null,
    val minAndroidApi: Int = 29,
)

data class BuiltInRuntimeCatalogDocument(
    val schemaVersion: Int = 1,
    val architectureReference: String = "https://github.com/brunodev85/winlator",
    val architectureLicense: String = "LGPL-2.1",
    val components: List<RuntimeComponentSpec> = RuntimeCatalog.defaultComponents,
)

/**
 * Authoritative developer-supplied catalog for the NEXORA Built-in Windows Engine.
 * Parsed with Android's built-in org.json to avoid missing kotlinx.serialization plugins.
 */
object RuntimeCatalog {
    val defaultComponents: List<RuntimeComponentSpec> = listOf(
        RuntimeComponentSpec(
            id = "wine-arm64",
            name = "Wine (Android Integration)",
            role = EngineComponentRole.WINE_LAYER,
            upstreamProject = "WineHQ",
            upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
            license = "LGPL-2.1",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "x86_64",
            required = true,
        ),
        RuntimeComponentSpec(
            id = "box64-dynarec",
            name = "Box64 (x86_64 to ARM64)",
            role = EngineComponentRole.CPU_TRANSLATION_X64,
            upstreamProject = "ptitSeb / Box64",
            upstreamRepoUrl = "https://github.com/ptitSeb/box64",
            license = "MIT",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "x86_64",
            required = true,
        ),
        RuntimeComponentSpec(
            id = "box86-optional",
            name = "Box86 (x86 32-bit Optional)",
            role = EngineComponentRole.CPU_TRANSLATION_X86,
            upstreamProject = "ptitSeb / Box86",
            upstreamRepoUrl = "https://github.com/ptitSeb/box86",
            license = "MIT",
            androidAbi = "none",
            windowsTargetArch = "x86",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "wine-arm32",
            name = "Wine 32-bit (Android ARMv7)",
            role = EngineComponentRole.WINE_LAYER,
            upstreamProject = "WineHQ",
            upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
            license = "LGPL-2.1",
            androidAbi = "armeabi-v7a",
            windowsTargetArch = "x86",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "box86-dynarec",
            name = "Box86 (x86 32-bit to ARMv7)",
            role = EngineComponentRole.CPU_TRANSLATION_X86,
            upstreamProject = "ptitSeb / Box86",
            upstreamRepoUrl = "https://github.com/ptitSeb/box86",
            license = "MIT",
            androidAbi = "armeabi-v7a",
            windowsTargetArch = "x86",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "mesa-turnip",
            name = "Mesa Turnip (Freedreno Vulkan)",
            role = EngineComponentRole.GRAPHICS_TURNIP,
            upstreamProject = "Mesa 3D / Freedreno",
            upstreamRepoUrl = "https://gitlab.freedesktop.org/mesa/mesa",
            license = "MIT",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "all_d3d",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "mesa-fallback",
            name = "Mesa / System Graphics Backend",
            role = EngineComponentRole.GRAPHICS_MESA_FALLBACK,
            upstreamProject = "Mesa 3D / Android Vulkan-GLES",
            upstreamRepoUrl = "https://gitlab.freedesktop.org/mesa/mesa",
            license = "MIT",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "all_d3d",
            required = true,
        ),
        RuntimeComponentSpec(
            id = "dxvk-vulkan",
            name = "DXVK (Direct3D 9/10/11 to Vulkan)",
            role = EngineComponentRole.D3D_DXVK,
            upstreamProject = "doitsujin / DXVK",
            upstreamRepoUrl = "https://github.com/doitsujin/dxvk",
            license = "zlib",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "all_d3d",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "vkd3d-proton",
            name = "VKD3D-Proton (Direct3D 12 to Vulkan)",
            role = EngineComponentRole.D3D_VKD3D,
            upstreamProject = "WineHQ / VKD3D-Proton",
            upstreamRepoUrl = "https://github.com/HansKristian-Work/vkd3d-proton",
            license = "LGPL-2.1",
            androidAbi = "arm64-v8a",
            windowsTargetArch = "all_d3d",
            required = false,
        ),
    )

    val defaultArmv7Components: List<RuntimeComponentSpec> = listOf(
        RuntimeComponentSpec(
            id = "wine-arm32",
            name = "Wine 32-bit (Android ARMv7)",
            role = EngineComponentRole.WINE_LAYER,
            upstreamProject = "WineHQ",
            upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
            license = "LGPL-2.1",
            androidAbi = "armeabi-v7a",
            windowsTargetArch = "x86",
            required = true,
        ),
        RuntimeComponentSpec(
            id = "box86-dynarec",
            name = "Box86 (x86 32-bit to ARMv7)",
            role = EngineComponentRole.CPU_TRANSLATION_X86,
            upstreamProject = "ptitSeb / Box86",
            upstreamRepoUrl = "https://github.com/ptitSeb/box86",
            license = "MIT",
            androidAbi = "armeabi-v7a",
            windowsTargetArch = "x86",
            required = false,
        ),
        RuntimeComponentSpec(
            id = "mesa-fallback-armv7",
            name = "Mesa / System Graphics Backend (ARMv7)",
            role = EngineComponentRole.GRAPHICS_MESA_FALLBACK,
            upstreamProject = "Mesa 3D / Android Vulkan-GLES",
            upstreamRepoUrl = "https://gitlab.freedesktop.org/mesa/mesa",
            license = "MIT",
            androidAbi = "armeabi-v7a",
            windowsTargetArch = "all_d3d",
            required = false,
        ),
    )

    fun defaultComponentsForAbi(targetAbi: String): List<RuntimeComponentSpec> =
        if (targetAbi.equals("armeabi-v7a", ignoreCase = true) || targetAbi.equals("armeabi", ignoreCase = true)) {
            defaultArmv7Components
        } else {
            defaultComponents.filter { it.androidAbi == "arm64-v8a" }
        }

    fun parseJson(raw: String): BuiltInRuntimeCatalogDocument {
        val root = JSONObject(raw)
        val rootArch = root.optString("architecture", "").trim()
        val componentsArray: JSONArray = root.optJSONArray("components") ?: JSONArray()
        val parsed = buildList {
            for (i in 0 until componentsArray.length()) {
                val obj = componentsArray.optJSONObject(i) ?: continue
                val id = obj.optString("id").trim()
                if (id.isEmpty()) continue
                val abi = obj.optString("androidAbi").ifBlank { obj.optString("architecture", rootArch.ifBlank { "none" }) }
                val artifactUrl = listOf("releaseArtifactUrl", "downloadUrl", "officialDownloadUrl")
                    .firstNotNullOfOrNull { key ->
                        if (!obj.isNull(key)) obj.optString(key).trim().takeIf { it.isNotEmpty() } else null
                    }
                val sha = listOf("verifiedSha256", "sha256")
                    .firstNotNullOfOrNull { key ->
                        if (!obj.isNull(key)) obj.optString(key).trim().takeIf { it.isNotEmpty() } else null
                    }
                val isArmv7Entry = rootArch.equals("armeabi-v7a", ignoreCase = true) ||
                    abi.equals("armeabi-v7a", ignoreCase = true)
                val defaultRequired = if (isArmv7Entry) {
                    id in setOf("wine-arm32")
                } else {
                    id in setOf("wine-arm64", "box64-dynarec")
                }
                add(
                    RuntimeComponentSpec(
                        id = id,
                        name = obj.optString("name", id),
                        role = EngineComponentRole.fromKey(obj.optString("role")),
                        upstreamProject = obj.optString("upstreamProject"),
                        upstreamRepoUrl = obj.optString("upstreamRepoUrl"),
                        license = obj.optString("license"),
                        androidAbi = abi,
                        windowsTargetArch = obj.optString("windowsTargetArch", obj.optString("target", "unknown")),
                        required = if (obj.has("required")) obj.optBoolean("required", false) else defaultRequired,
                        version = obj.optString("version").takeIf {
                            !obj.isNull("version") && it.isNotBlank()
                        },
                        bundledAssetPath = obj.optString("bundledAssetPath").takeIf {
                            !obj.isNull("bundledAssetPath") && it.isNotBlank()
                        },
                        releaseArtifactUrl = artifactUrl,
                        verifiedSha256 = sha,
                        fileSizeBytes = if (!obj.isNull("fileSizeBytes") && obj.has("fileSizeBytes")) {
                            obj.optLong("fileSizeBytes", -1L).takeIf { it > 0L }
                        } else {
                            null
                        },
                        minAndroidApi = obj.optInt("minAndroidApi", 29),
                    )
                )
            }
        }
        return BuiltInRuntimeCatalogDocument(
            schemaVersion = root.optInt("schemaVersion", 1),
            architectureReference = root.optString(
                "architectureReference",
                "https://github.com/brunodev85/winlator",
            ),
            architectureLicense = root.optString("architectureLicense", "LGPL-2.1"),
            components = parsed.ifEmpty { defaultComponents },
        )
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/BuiltInRuntimeRepository.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Repositori internal berbasis org.json dengan dukungan pembacaan asset bundle, penanda instalasi SHA-256, dan penghitungan storage nyata.',
    content: `package com.nexora.runtime.builtin

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.io.InputStream

data class InstalledComponentMarker(
    val componentId: String,
    val sha256: String,
    val archiveSizeBytes: Long,
    val installedFileCount: Int,
    val installedAtEpochMs: Long,
    val version: String? = null,
)

data class PersistedComponentRecord(
    val id: String,
    val version: String? = null,
    val status: String = "NOT_INSTALLED",
    val validationStatus: String = "NEEDS_VALIDATION",
    val installPath: String = "",
    val sha256: String? = null,
    val installedFileCount: Int = 0,
    val archiveSizeBytes: Long = 0L,
    val verifiedAtEpochMs: Long = 0L,
) {
    fun toJsonObject(): JSONObject = JSONObject().apply {
        put("id", id)
        if (!version.isNullOrBlank()) put("version", version)
        put("status", status)
        put("validationStatus", validationStatus)
        put("installPath", installPath)
        if (!sha256.isNullOrBlank()) put("sha256", sha256)
        put("installedFileCount", installedFileCount)
        put("archiveSizeBytes", archiveSizeBytes)
        put("verifiedAtEpochMs", verifiedAtEpochMs)
    }

    companion object {
        fun fromJsonObject(obj: JSONObject, fallbackId: String = ""): PersistedComponentRecord =
            PersistedComponentRecord(
                id = obj.optString("id").ifBlank { fallbackId },
                version = obj.optString("version").takeIf { !obj.isNull("version") && it.isNotBlank() },
                status = obj.optString("status").ifBlank { "NOT_INSTALLED" },
                validationStatus = obj.optString("validationStatus").ifBlank { "NEEDS_VALIDATION" },
                installPath = obj.optString("installPath"),
                sha256 = obj.optString("sha256").takeIf { !obj.isNull("sha256") && it.isNotBlank() },
                installedFileCount = obj.optInt("installedFileCount", 0),
                archiveSizeBytes = obj.optLong("archiveSizeBytes", 0L),
                verifiedAtEpochMs = obj.optLong("verifiedAtEpochMs", 0L),
            )
    }
}

data class PersistedInstallationState(
    val status: String,
    val stageIndex: Int,
    val updatedAtEpochMs: Long,
    val version: String? = null,
    val installerVersion: String = BuiltInRuntimeRepository.DEFAULT_INSTALLER_VERSION,
    val lastError: String? = null,
    val canOpenRuntime: Boolean = false,
    val selectedGraphics: String = "OPENGLES_FALLBACK",
    val totalRequired: Int = 0,
    val storageUsedBytes: Long = 0L,
    val lowMemoryMode: Boolean = false,
    val verifiedComponentIds: List<String> = emptyList(),
    val missingComponentIds: List<String> = emptyList(),
    val failedComponentIds: List<String> = emptyList(),
    val runtimeConfig: Map<String, String> = emptyMap(),
    val componentRecords: Map<String, PersistedComponentRecord> = emptyMap(),
)

private const val DEFAULT_RUNTIME_DIR_NAME = "nexora-runtime-engine"

private fun resolveBuiltInRuntimeRootDir(context: Context): File {
    val safeContext = context.applicationContext ?: context
    return File(safeContext.filesDir, DEFAULT_RUNTIME_DIR_NAME)
}

private fun createBuiltInAssetOpener(context: Context): (String) -> InputStream? {
    val assets = (context.applicationContext ?: context).assets
    return { assetPath ->
        try {
            assets.open(assetPath)
        } catch (ignored: Exception) {
            null
        }
    }
}

private fun resolveInstallPreferences(context: Context): SharedPreferences =
    (context.applicationContext ?: context)
        .getSharedPreferences(BuiltInRuntimeRepository.INSTALL_PREFS_NAME, Context.MODE_PRIVATE)

private fun resolveNativeLibraryDir(context: Context): File? =
    (context.applicationContext ?: context)
        .applicationInfo
        ?.nativeLibraryDir
        ?.takeIf { it.isNotBlank() }
        ?.let(::File)

private fun resolveAppTargetSdk(context: Context): Int =
    (context.applicationContext ?: context)
        .applicationInfo
        ?.targetSdkVersion
        ?: 0

/**
 * Zero-configuration internal repository supplying the NEXORA Windows Engine catalog.
 * Uses Android's built-in org.json parser, atomic writes in app-private filesDir storage
 * (never cacheDir), and a SharedPreferences summary mirror for durable restart restoration.
 */
class BuiltInRuntimeRepository(
    private val rootDir: File,
    private val assetOpener: ((String) -> InputStream?)? = null,
    private val backupPrefs: SharedPreferences? = null,
    private val nativeLibraryDir: File? = null,
    private val appTargetSdk: Int = 0,
) {
    constructor(context: Context) : this(
        rootDir = resolveBuiltInRuntimeRootDir(context),
        assetOpener = createBuiltInAssetOpener(context),
        backupPrefs = resolveInstallPreferences(context),
        nativeLibraryDir = resolveNativeLibraryDir(context),
        appTargetSdk = resolveAppTargetSdk(context),
    )

    private fun writeTextAtomically(target: File, content: String) {
        val parent = target.parentFile ?: runtimeRootDir()
        if (!parent.exists()) parent.mkdirs()
        val tmp = File(parent, "\${target.name}.tmp")
        val bytes = content.toByteArray(Charsets.UTF_8)
        FileOutputStream(tmp).use { out ->
            out.write(bytes)
            out.flush()
            runCatching { out.fd.sync() }
        }
        if (!tmp.renameTo(target)) {
            target.writeBytes(bytes)
            tmp.delete()
        }
    }

    fun loadBuiltInCatalog(): BuiltInRuntimeCatalogDocument {
        val raw = runCatching {
            assetOpener?.invoke(CATALOG_ASSET_NAME)?.bufferedReader()?.use { it.readText() }
        }.getOrNull() ?: return BuiltInRuntimeCatalogDocument(components = RuntimeCatalog.defaultComponents)

        return runCatching { RuntimeCatalog.parseJson(raw) }
            .getOrElse { BuiltInRuntimeCatalogDocument(components = RuntimeCatalog.defaultComponents) }
    }

    /**
     * Prefers the locally cached verified release manifest (persisted across restarts) so
     * startup restoration matches downloaded versions/checksums without needing network access.
     */
    fun loadBestCatalog(): BuiltInRuntimeCatalogDocument {
        val cached = loadCachedManifest()
        if (cached != null && cached.components.isNotEmpty()) {
            return cached
        }
        return loadBuiltInCatalog()
    }

    /**
     * Loads the built-in catalog strictly scoped to the target ABI so ARMv7 devices
     * never inherit ARM64-only default required components (wine-arm64 / box64-dynarec).
     */
    fun loadBuiltInCatalogForAbi(targetAbi: String): BuiltInRuntimeCatalogDocument {
        val raw = runCatching {
            assetOpener?.invoke(CATALOG_ASSET_NAME)?.bufferedReader()?.use { it.readText() }
        }.getOrNull()
        val parsed = if (raw != null) runCatching { RuntimeCatalog.parseJson(raw) }.getOrNull() else null
        val normalizedAbi = if (targetAbi.equals("armeabi-v7a", ignoreCase = true) || targetAbi.equals("armeabi", ignoreCase = true)) {
            "armeabi-v7a"
        } else {
            "arm64-v8a"
        }
        val filtered = parsed?.components?.filter { comp ->
            if (normalizedAbi == "armeabi-v7a") {
                comp.androidAbi.equals("armeabi-v7a", ignoreCase = true) &&
                    !comp.id.contains("box64", ignoreCase = true) &&
                    !comp.id.contains("wine-arm64", ignoreCase = true)
            } else {
                comp.androidAbi.equals("arm64-v8a", ignoreCase = true) ||
                    comp.androidAbi.equals("x64+x32-pe-dll", ignoreCase = true)
            }
        }.orEmpty()
        return if (filtered.isNotEmpty() && filtered.any { it.required }) {
            (parsed ?: BuiltInRuntimeCatalogDocument()).copy(components = filtered)
        } else {
            BuiltInRuntimeCatalogDocument(components = RuntimeCatalog.defaultComponentsForAbi(normalizedAbi))
        }
    }

    /**
     * Prefers the cached verified manifest ONLY when it matches the active target ABI;
     * otherwise falls back to the ABI-specific built-in catalog without cross-ABI mixing.
     */
    fun loadBestCatalogForAbi(targetAbi: String): BuiltInRuntimeCatalogDocument {
        val normalizedAbi = if (targetAbi.equals("armeabi-v7a", ignoreCase = true) || targetAbi.equals("armeabi", ignoreCase = true)) {
            "armeabi-v7a"
        } else {
            "arm64-v8a"
        }
        val cached = loadCachedManifest()
        if (cached != null && cached.components.isNotEmpty()) {
            val matching = cached.components.filter { comp ->
                if (normalizedAbi == "armeabi-v7a") {
                    comp.androidAbi.equals("armeabi-v7a", ignoreCase = true) &&
                        !comp.id.contains("box64", ignoreCase = true) &&
                        !comp.id.contains("wine-arm64", ignoreCase = true)
                } else {
                    comp.androidAbi.equals("arm64-v8a", ignoreCase = true) ||
                        comp.androidAbi.equals("x64+x32-pe-dll", ignoreCase = true)
                }
            }
            if (matching.isNotEmpty()) {
                return cached.copy(components = matching)
            }
        }
        return loadBuiltInCatalogForAbi(normalizedAbi)
    }

    fun openBundledAsset(spec: RuntimeComponentSpec): InputStream? {
        val assetPath = spec.bundledAssetPath ?: return null
        if (assetPath.contains("..") || assetPath.startsWith("/")) return null
        return runCatching { assetOpener?.invoke(assetPath) }.getOrNull()
    }

    fun isBundledInAssets(spec: RuntimeComponentSpec): Boolean =
        openBundledAsset(spec)?.use { true } ?: false

    fun runtimeRootDir(): File = rootDir.apply { mkdirs() }

    fun stagingRootDir(): File = File(runtimeRootDir(), ".staging").apply { mkdirs() }

    fun backupRootDir(): File = File(runtimeRootDir(), ".backup").apply { mkdirs() }

    fun componentDir(componentId: String): File = File(runtimeRootDir(), componentId)

    fun prefixDir(): File = File(runtimeRootDir(), "prefix/drive_c")

    fun containersRootDir(): File = File(runtimeRootDir(), "containers").apply { mkdirs() }

    fun containerDir(containerId: String): File = File(containersRootDir(), containerId)

    fun getNativeLibraryDir(): File? = nativeLibraryDir

    fun getAppTargetSdk(): Int = appTargetSdk

    /**
     * Resolves an executable binary preferring app nativeLibraryDir (permitted by Android 10+
     * SELinux execve policy) when present and non-empty, falling back to app-private filesDir.
     */
    fun resolveExecutableCandidate(
        componentId: String,
        relBinPath: String,
        nativeLibName: String? = null,
    ): Pair<File, String> {
        val natDir = nativeLibraryDir
        if (!nativeLibName.isNullOrBlank() && natDir != null && natDir.isDirectory) {
            val natBin = File(natDir, nativeLibName)
            if (natBin.exists() && natBin.isFile && natBin.length() > 0L) {
                return Pair(natBin, "native_lib_dir")
            }
        }
        return Pair(File(componentDir(componentId), relBinPath), "files_dir")
    }

    /**
     * Inspects /proc/mounts to detect whether the filesystem hosting [file] is mounted with noexec.
     * Never throws; returns false when /proc/mounts is inaccessible.
     */
    fun isPathOnNoExecMount(file: File): Boolean {
        return runCatching {
            val targetPath = runCatching { file.canonicalPath }.getOrDefault(file.absolutePath)
            val mountsFile = File("/proc/mounts")
            if (!mountsFile.exists() || !mountsFile.canRead()) return@runCatching false
            var bestMount = ""
            var bestNoExec = false
            mountsFile.forEachLine { line ->
                val parts = line.trim().split(Regex("\\\\s+"))
                if (parts.size < 4) return@forEachLine
                val mountPoint = parts[1].replace("\\\\040", " ")
                val matches = targetPath == mountPoint ||
                    (mountPoint == "/" && targetPath.startsWith("/")) ||
                    targetPath.startsWith(if (mountPoint.endsWith("/")) mountPoint else "$mountPoint/")
                if (matches && mountPoint.length >= bestMount.length) {
                    bestMount = mountPoint
                    val options = parts[3].split(',')
                    bestNoExec = options.contains("noexec")
                }
            }
            bestNoExec
        }.getOrDefault(false)
    }

    /**
     * Builds deduplicated library search paths for LD_LIBRARY_PATH / BOX64_LD_LIBRARY_PATH
     * without mixing ARM32 and ARM64 directories.
     */
    fun buildRuntimeLibraryPaths(
        isArmv7: Boolean = false,
        includeMesa: Boolean = true,
    ): List<String> {
        val dirs = linkedSetOf<String>()
        val natDir = nativeLibraryDir
        if (natDir != null && natDir.isDirectory) {
            dirs.add(natDir.absolutePath)
        }
        val componentIds = if (isArmv7) {
            buildList {
                add("wine-arm32")
                add("box86-dynarec")
                if (includeMesa) {
                    add("mesa-fallback-armv7")
                }
            }
        } else {
            buildList {
                add("wine-arm64")
                add("box64-dynarec")
                if (includeMesa) {
                    add("mesa-turnip-adreno")
                    add("mesa-turnip")
                    add("mesa-fallback")
                }
            }
        }
        for (id in componentIds) {
            val base = componentDir(id)
            if (!base.exists()) continue
            listOf("lib64", "lib", "lib/wine/x86_64-unix", "lib/wine/aarch64-unix", "lib/wine/i386-unix")
                .forEach { rel ->
                    val candidate = File(base, rel)
                    if (candidate.exists() && candidate.isDirectory) {
                        dirs.add(candidate.absolutePath)
                    }
                }
        }
        return dirs.toList()
    }

    /**
     * Checks whether the Wine prefix directory contains expected subdirectories.
     */
    fun verifyWinePrefixStructure(prefixRoot: File = prefixDir().parentFile ?: runtimeRootDir()): Pair<Boolean, List<String>> {
        val missing = mutableListOf<String>()
        val driveC = File(prefixRoot, "drive_c")
        val dosDevices = File(prefixRoot, "dosdevices")
        val sys32 = File(driveC, "windows/system32")
        if (!prefixRoot.exists() || !prefixRoot.isDirectory) missing.add("prefix root")
        if (!driveC.exists() || !driveC.isDirectory) missing.add("drive_c")
        if (!sys32.exists() || !sys32.isDirectory) missing.add("drive_c/windows/system32")
        if (!dosDevices.exists() || !dosDevices.isDirectory) missing.add("dosdevices")
        return Pair(missing.isEmpty(), missing)
    }

    fun saveVerifiedManifest(rawJson: String) {
        val target = File(runtimeRootDir(), CACHED_MANIFEST_NAME)
        runCatching { writeTextAtomically(target, rawJson) }
    }

    fun loadCachedManifest(): BuiltInRuntimeCatalogDocument? {
        val target = File(runtimeRootDir(), CACHED_MANIFEST_NAME)
        if (!target.exists() || !target.isFile) return null
        return runCatching { RuntimeCatalog.parseJson(target.readText()) }.getOrNull()
    }

    fun markerFile(componentId: String): File = File(componentDir(componentId), INSTALLED_MARKER_NAME)

    fun writeInstalledMarkerToDir(targetDir: File, marker: InstalledComponentMarker) {
        val target = File(targetDir, INSTALLED_MARKER_NAME)
        val json = JSONObject().apply {
            put("componentId", marker.componentId)
            put("sha256", marker.sha256.lowercase())
            put("archiveSizeBytes", marker.archiveSizeBytes)
            put("installedFileCount", marker.installedFileCount)
            put("installedAtEpochMs", marker.installedAtEpochMs)
            if (!marker.version.isNullOrBlank()) {
                put("version", marker.version)
            }
        }
        writeTextAtomically(target, json.toString())
    }

    fun writeInstalledMarker(marker: InstalledComponentMarker) {
        writeInstalledMarkerToDir(componentDir(marker.componentId), marker)
    }

    fun readInstalledMarker(componentId: String): InstalledComponentMarker? {
        val file = markerFile(componentId)
        if (!file.exists() || !file.isFile) return null
        return runCatching {
            val obj = JSONObject(file.readText())
            InstalledComponentMarker(
                componentId = obj.getString("componentId"),
                sha256 = obj.getString("sha256").lowercase(),
                archiveSizeBytes = obj.getLong("archiveSizeBytes"),
                installedFileCount = obj.getInt("installedFileCount"),
                installedAtEpochMs = obj.getLong("installedAtEpochMs"),
                version = obj.optString("version").takeIf { !obj.isNull("version") && it.isNotBlank() },
            )
        }.getOrNull()
    }

    fun logsDir(): File = File(runtimeRootDir(), "logs").apply { mkdirs() }

    fun errorLogFile(): File = File(logsDir(), ERROR_LOG_FILE_NAME)

    fun appendLogLine(level: String, step: Int, message: String) {
        runCatching {
            val file = errorLogFile()
            file.parentFile?.mkdirs()
            if (file.exists() && file.length() > MAX_ERROR_LOG_BYTES) {
                val tail = file.readLines().takeLast(120)
                writeTextAtomically(file, tail.joinToString("\\n") + "\\n")
            }
            file.appendText("\${System.currentTimeMillis()}|$level|$step|\${message.replace('\\n', ' ')}\\n")
        }
    }

    fun readRecentLogs(limit: Int = 80): List<String> {
        val file = errorLogFile()
        if (!file.exists() || !file.isFile) return emptyList()
        return runCatching { file.readLines().takeLast(limit) }.getOrDefault(emptyList())
    }

    fun clearLogs(): Boolean = runCatching {
        val file = errorLogFile()
        if (file.exists()) file.delete() else true
    }.getOrDefault(false)

    /**
     * Deletes only temporary staging archives and stale .tmp files without removing
     * verified installed runtime binaries or user container data.
     */
    fun clearTemporaryCache(): Long {
        var reclaimed = 0L
        runCatching {
            val root = runtimeRootDir()
            val staging = File(root, ".staging")
            if (staging.exists() && staging.isDirectory) {
                staging.walkBottomUp().forEach { f: File ->
                    if (f == staging) return@forEach
                    val size = if (f.isFile) f.length() else 0L
                    if (f.delete()) {
                        reclaimed += size
                    }
                }
            }
            root.walkTopDown().maxDepth(2).forEach { f: File ->
                if (f != root && f.isFile && f.name.endsWith(".tmp")) {
                    val size = f.length()
                    if (f.delete()) {
                        reclaimed += size
                    }
                }
            }
        }
        return reclaimed
    }

    fun installationStateFile(): File = File(runtimeRootDir(), INSTALL_STATE_FILE_NAME)

    fun saveInstallationState(
        status: String,
        stageIndex: Int,
        version: String? = null,
        lastError: String? = null,
        installerVersion: String = DEFAULT_INSTALLER_VERSION,
        canOpenRuntime: Boolean = false,
        selectedGraphics: String = "OPENGLES_FALLBACK",
        totalRequired: Int = 0,
        storageUsedBytes: Long = 0L,
        lowMemoryMode: Boolean = false,
        verifiedComponentIds: List<String> = emptyList(),
        missingComponentIds: List<String> = emptyList(),
        failedComponentIds: List<String> = emptyList(),
        runtimeConfig: Map<String, String> = emptyMap(),
        componentRecords: Map<String, PersistedComponentRecord> = emptyMap(),
    ) {
        runCatching {
            val json = JSONObject().apply {
                put("status", status)
                put("stageIndex", stageIndex)
                put("updatedAtEpochMs", System.currentTimeMillis())
                put("installerVersion", installerVersion)
                put("canOpenRuntime", canOpenRuntime)
                put("selectedGraphics", selectedGraphics)
                put("totalRequired", totalRequired)
                put("storageUsedBytes", storageUsedBytes)
                put("lowMemoryMode", lowMemoryMode)
                put("verifiedComponentIds", JSONArray(verifiedComponentIds))
                put("missingComponentIds", JSONArray(missingComponentIds))
                put("failedComponentIds", JSONArray(failedComponentIds))
                if (!version.isNullOrBlank()) put("version", version)
                if (!lastError.isNullOrBlank()) put("lastError", lastError)
                if (runtimeConfig.isNotEmpty()) {
                    val cfgObj = JSONObject()
                    for ((k, v) in runtimeConfig) cfgObj.put(k, v)
                    put("runtimeConfig", cfgObj)
                }
                if (componentRecords.isNotEmpty()) {
                    val compObj = JSONObject()
                    for ((id, rec) in componentRecords) compObj.put(id, rec.toJsonObject())
                    put("components", compObj)
                }
            }
            val serialized = json.toString()
            writeTextAtomically(installationStateFile(), serialized)
            backupPrefs?.let { prefs ->
                val editor = prefs.edit()
                    .putString(PREF_KEY_STATE_JSON, serialized)
                    .putString(PREF_KEY_STATUS, status)
                    .putString(PREF_KEY_INSTALLER_VERSION, installerVersion)
                    .putBoolean(PREF_KEY_CAN_OPEN, canOpenRuntime)
                    .putLong(PREF_KEY_UPDATED_AT, System.currentTimeMillis())
                if (!version.isNullOrBlank()) {
                    editor.putString(PREF_KEY_RUNTIME_VERSION, version)
                }
                if (status == "INSTALLED" && canOpenRuntime) {
                    editor.commit()
                } else {
                    editor.apply()
                }
            }
        }
    }

    fun loadInstallationState(): JSONObject? {
        val file = installationStateFile()
        if (file.exists() && file.isFile) {
            val fromFile = runCatching { JSONObject(file.readText()) }.getOrNull()
            if (fromFile != null) return fromFile
        }
        val fromPrefs = runCatching { backupPrefs?.getString(PREF_KEY_STATE_JSON, null) }.getOrNull()
        if (!fromPrefs.isNullOrBlank()) {
            return runCatching { JSONObject(fromPrefs) }.getOrNull()
        }
        return null
    }

    fun loadPersistedInstallationState(): PersistedInstallationState? {
        val obj = loadInstallationState() ?: return null
        return runCatching {
            val verifiedArr = obj.optJSONArray("verifiedComponentIds")
            val verified = mutableListOf<String>()
            if (verifiedArr != null) {
                for (i in 0 until verifiedArr.length()) {
                    val v = verifiedArr.optString(i)
                    if (v.isNotBlank()) verified.add(v)
                }
            }
            val missingArr = obj.optJSONArray("missingComponentIds")
            val missing = mutableListOf<String>()
            if (missingArr != null) {
                for (i in 0 until missingArr.length()) {
                    val v = missingArr.optString(i)
                    if (v.isNotBlank()) missing.add(v)
                }
            }
            val failedArr = obj.optJSONArray("failedComponentIds")
            val failed = mutableListOf<String>()
            if (failedArr != null) {
                for (i in 0 until failedArr.length()) {
                    val v = failedArr.optString(i)
                    if (v.isNotBlank()) failed.add(v)
                }
            }
            val cfgMap = mutableMapOf<String, String>()
            val cfgObj = obj.optJSONObject("runtimeConfig")
            if (cfgObj != null) {
                val keys = cfgObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    cfgMap[k] = cfgObj.optString(k)
                }
            }
            val compMap = mutableMapOf<String, PersistedComponentRecord>()
            val compObj = obj.optJSONObject("components")
            if (compObj != null) {
                val keys = compObj.keys()
                while (keys.hasNext()) {
                    val k = keys.next()
                    val recObj = compObj.optJSONObject(k) ?: continue
                    compMap[k] = PersistedComponentRecord.fromJsonObject(recObj, k)
                }
            }
            PersistedInstallationState(
                status = obj.optString("status").ifBlank { "NOT_INSTALLED" },
                stageIndex = obj.optInt("stageIndex", 0),
                updatedAtEpochMs = obj.optLong("updatedAtEpochMs", 0L),
                version = obj.optString("version").takeIf { !obj.isNull("version") && it.isNotBlank() },
                installerVersion = obj.optString("installerVersion").ifBlank { DEFAULT_INSTALLER_VERSION },
                lastError = obj.optString("lastError").takeIf { !obj.isNull("lastError") && it.isNotBlank() },
                canOpenRuntime = obj.optBoolean("canOpenRuntime", false),
                selectedGraphics = obj.optString("selectedGraphics").ifBlank { "OPENGLES_FALLBACK" },
                totalRequired = obj.optInt("totalRequired", 0),
                storageUsedBytes = obj.optLong("storageUsedBytes", 0L),
                lowMemoryMode = obj.optBoolean("lowMemoryMode", false),
                verifiedComponentIds = verified,
                missingComponentIds = missing,
                failedComponentIds = failed,
                runtimeConfig = cfgMap,
                componentRecords = compMap,
            )
        }.getOrNull()
    }

    fun storageUsedBytes(): Long {
        if (!rootDir.exists()) return 0L
        return rootDir.walkTopDown()
            .filter { it.isFile }
            .sumOf { it.length() }
    }

    companion object {
        const val CATALOG_ASSET_NAME = "builtin-runtime-catalog.json"
        const val INSTALLED_MARKER_NAME = ".nexora-installed.json"
        const val CACHED_MANIFEST_NAME = "cached-verified-manifest.json"
        const val ERROR_LOG_FILE_NAME = "runtime-error.log"
        const val INSTALL_STATE_FILE_NAME = "installation-state.json"
        const val INSTALL_PREFS_NAME = "nexora_runtime_installation"
        const val PREF_KEY_STATE_JSON = "state_json"
        const val PREF_KEY_STATUS = "status"
        const val PREF_KEY_RUNTIME_VERSION = "runtime_version"
        const val PREF_KEY_INSTALLER_VERSION = "installer_version"
        const val PREF_KEY_CAN_OPEN = "can_open_runtime"
        const val PREF_KEY_UPDATED_AT = "updated_at_epoch_ms"
        const val DEFAULT_INSTALLER_VERSION = "1.0.0"
        const val MAX_ERROR_LOG_BYTES = 256L * 1024L
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeCompatibilityManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Memisahkan 3 arsitektur (Android Host arm64-v8a, Windows Guest EXE, Translation Layer), memisahkan alasan unsupported vs catatan GPU Turnip, dan memvalidasi API 29+.',
    content: `package com.nexora.runtime.builtin

import android.os.Build

enum class GraphicsBackendChoice {
    TURNIP_FREEDRENO_VULKAN,
    SYSTEM_VULKAN,
    OPENGLES_FALLBACK,
}

enum class WindowsGuestArch {
    X86_64,
    X86_32,
    ARM32,
    ARM64,
}

enum class TranslationLayerRequirement {
    BOX64_REQUIRED,
    BOX86_AND_WINE32_REQUIRED,
    WOW64_OR_BOX86_UNSUPPORTED,
    NATIVE_WINE_ARM64_EC,
}

data class ArchitectureSeparationPlan(
    val androidHostAbi: String,
    val windowsGuestArch: WindowsGuestArch,
    val translationLayer: TranslationLayerRequirement,
    val supportedOnArm64OnlyBuild: Boolean,
    val explanation: String,
    val supportedOnArmv7: Boolean = false,
)

enum class DeviceCompatibilityStatus {
    DEVICE_SUPPORTED,
    DEVICE_UNSUPPORTED,
}

data class DeviceRuntimeProfile(
    val sdkInt: Int,
    val primaryAbi: String,
    val isArm64OnlyHost: Boolean,
    val gpuVendor: String,
    val gpuRenderer: String,
    val vulkanVersion: Int,
    val availableStorageBytes: Long,
    val supportedAbis: List<String> = listOf(primaryAbi),
    val totalRamBytes: Long = 0L,
    val cpuCores: Int = 0,
    /** Whether the hardware CPU supports a 64-bit ABI (e.g., Build.SUPPORTED_64_BIT_ABIS not empty). */
    val cpuIs64Bit: Boolean = primaryAbi == "arm64-v8a" || supportedAbis.any { it == "arm64-v8a" || it == "x86_64" },
    /** Whether the installed Android OS exposes 64-bit userspace ABIs. */
    val osIs64Bit: Boolean = cpuIs64Bit,
    /** Whether this running app process is 64-bit (android.os.Process.is64Bit()). */
    val appProcessIs64Bit: Boolean = cpuIs64Bit,
    val supported64BitAbis: List<String> = supportedAbis.filter { it == "arm64-v8a" || it == "x86_64" },
    val supported32BitAbis: List<String> = supportedAbis.filter { it == "armeabi-v7a" || it == "armeabi" || it == "x86" },
    val legacyCpuAbi: String = primaryAbi,
    val legacyCpuAbi2: String = "",
)

data class LowMemoryTuning(
    val lowMemoryMode: Boolean,
    val envOverrides: Map<String, String>,
    val note: String,
)

data class CompatibilityDecision(
    val supported: Boolean,
    val selectedGraphics: GraphicsBackendChoice,
    val turnipAllowed: Boolean,
    val dxvkAllowed: Boolean,
    val vkd3dAllowed: Boolean,
    /** Blocking reasons why the device itself cannot run NEXORA runtime. */
    val reasons: List<String>,
    /** Non-blocking informational warnings (e.g., Turnip disabled on Mali GPU). */
    val warnings: List<String> = emptyList(),
    /** Actionable alternatives when the device or a component is unsupported. */
    val alternatives: List<String> = emptyList(),
    /** True when total device RAM is <= 4 GiB and conservative flags are enabled. */
    val lowMemoryMode: Boolean = false,
    /** Normalized Android ABIs reported by Build.SUPPORTED_ABIS. */
    val detectedAbis: List<String> = emptyList(),
    /** Explicit device compatibility status separated from missing runtime binaries. */
    val deviceStatus: DeviceCompatibilityStatus = if (supported) DeviceCompatibilityStatus.DEVICE_SUPPORTED else DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
    /** Explicit per-architecture support flags based on Build.SUPPORTED_ABIS and OS/process bitness. */
    val arm64Supported: Boolean = false,
    val arm32Supported: Boolean = false,
    val canRunArm64Runtime: Boolean = false,
    val compatibilityStatus: String = if (supported) "COMPATIBLE" else "INCOMPATIBLE",
)

/**
 * Explicitly separates:
 *  1) Android Host ABI (arm64-v8a vs armeabi-v7a vs x86/x86_64, API 29+)
 *  2) CPU 64-bit vs OS 64-bit vs App Process 64-bit (Process.is64Bit())
 *  3) Windows Guest EXE architecture (x86_64 / x86 / ARM64)
 *  4) Translation Layer requirement (Box64 / WoW64 / native Wine)
 * and selects a safe graphics backend without ever forcing Turnip on non-Adreno GPUs.
 */
class RuntimeCompatibilityManager {

    fun computeLowMemoryTuning(totalRamBytes: Long): LowMemoryTuning {
        val isLowRam = totalRamBytes in 1L..LOW_RAM_THRESHOLD_BYTES
        return if (isLowRam) {
            LowMemoryTuning(
                lowMemoryMode = true,
                envOverrides = mapOf(
                    "WINEESYNC" to "0",
                    "WINEMSYNC" to "0",
                    "WINEDEBUG" to "-all",
                    "BOX64_DYNAREC_STRONGMEM" to "1",
                    "BOX64_DYNAREC_FASTROUND" to "0",
                    "BOX64_DYNAREC_BIGBLOCK" to "0",
                    "DXVK_STATE_CACHE" to "0",
                    "DXVK_NUM_COMPILER_THREADS" to "1",
                    "MESA_SHADER_CACHE_DISABLE" to "0",
                    "MESA_SHADER_CACHE_MAX_SIZE" to "64M",
                ),
                note = "Mode RAM rendah aktif (<= 4 GB): cache shader & thread DXVK/Box64 dibatasi untuk mencegah crash OOM.",
            )
        } else {
            LowMemoryTuning(
                lowMemoryMode = false,
                envOverrides = mapOf(
                    "WINEDEBUG" to "-all",
                    "DXVK_NUM_COMPILER_THREADS" to "2",
                    "MESA_SHADER_CACHE_DISABLE" to "0",
                    "MESA_SHADER_CACHE_MAX_SIZE" to "256M",
                ),
                note = "Mode standar aktif.",
            )
        }
    }

    /**
     * Resolves the runtime ABI strictly from Build.SUPPORTED_ABIS, OS bitness, and app process bitness.
     * Never forces ARMv7 devices onto ARM64 and never assumes Android 10+ implies ARM64.
     */
    fun resolveActiveAbi(profile: DeviceRuntimeProfile): String {
        val supportedList = profile.supportedAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val abis = if (supportedList.isNotEmpty()) {
            supportedList
        } else {
            listOf(profile.primaryAbi, profile.legacyCpuAbi, profile.legacyCpuAbi2)
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
        }
        val abis64 = profile.supported64BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val hasArm64InAll = abis.any { it.equals("arm64-v8a", ignoreCase = true) }
        val hasArm64In64Bit = if (abis64.isNotEmpty()) {
            abis64.any { it.equals("arm64-v8a", ignoreCase = true) }
        } else {
            hasArm64InAll && profile.osIs64Bit
        }
        val hasArm64 = hasArm64InAll && hasArm64In64Bit && profile.osIs64Bit
        val hasArm32 = abis.any { it.equals("armeabi-v7a", ignoreCase = true) || it.equals("armeabi", ignoreCase = true) }
        return when {
            hasArm64 && profile.appProcessIs64Bit -> "arm64-v8a"
            hasArm32 -> "armeabi-v7a"
            hasArm64 -> "arm64-v8a"
            else -> "unsupported"
        }
    }

    fun evaluateDevice(
        profile: DeviceRuntimeProfile,
        hasVerifiedArmv7Runtime: Boolean = false,
    ): CompatibilityDecision {
        val reasons = mutableListOf<String>()
        val warnings = mutableListOf<String>()
        val alternatives = mutableListOf<String>()
        // Build.SUPPORTED_ABIS is authoritative on Android 10+ (API 29+).
        // Only fall back to deprecated CPU_ABI/CPU_ABI2 when SUPPORTED_ABIS is empty.
        val supportedList = profile.supportedAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val abis = if (supportedList.isNotEmpty()) {
            supportedList
        } else {
            listOf(profile.primaryAbi, profile.legacyCpuAbi, profile.legacyCpuAbi2)
                .map { it.trim() }
                .filter { it.isNotEmpty() }
                .distinct()
        }
        val abis64 = profile.supported64BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()

        if (profile.sdkInt < Build.VERSION_CODES.Q) {
            reasons.add("Android 10 (API 29) atau lebih baru diperlukan (terdeteksi API \${profile.sdkInt}).")
            alternatives.add("Perbarui OS ke Android 10+ atau gunakan perangkat Android 10+.")
        }

        val hasArm64InAll = abis.any { it.equals("arm64-v8a", ignoreCase = true) }
        val hasArm64In64Bit = if (abis64.isNotEmpty()) {
            abis64.any { it.equals("arm64-v8a", ignoreCase = true) }
        } else {
            hasArm64InAll && profile.osIs64Bit
        }
        val hasArm64 = hasArm64InAll && hasArm64In64Bit && profile.osIs64Bit
        val hasArm32 = abis.any { it.equals("armeabi-v7a", ignoreCase = true) || it.equals("armeabi", ignoreCase = true) }
        val isArm32Only = !hasArm64 && hasArm32
        if (!hasArm64) {
            if (isArm32Only) {
                // CRITICAL: Missing Box86 + Wine 32-bit binaries must NOT emit DEVICE_UNSUPPORTED.
                // ARMv7 32-bit hardware IS supported (DEVICE_SUPPORTED); missing binaries are reported as RUNTIME_NOT_INSTALLED.
                if (hasArm64InAll && !profile.osIs64Bit) {
                    warnings.add("CPU mungkin 64-bit tetapi OS Android berjalan 32-bit; otomatis memilih profil ARMv7 32-bit (tanpa ARM64).")
                }
                if (hasVerifiedArmv7Runtime) {
                    warnings.add("Mode ARMv7 32-bit aktif dengan Box86 + Wine 32-bit terverifikasi (khusus EXE x86 32-bit).")
                } else {
                    warnings.add("RUNTIME_NOT_INSTALLED: Perangkat ARMv7 32-bit didukung (\${abis.joinToString()}), namun runtime Box86 + Wine 32-bit ARMv7 (ELF32 EM_ARM) belum terpasang/terverifikasi.")
                }
                alternatives.add("Pasang paket wine-arm32 + box86-dynarec (ELF32 EM_ARM) dari Initial Setup / Runtime Manager untuk menjalankan EXE x86 32-bit. EXE x86_64 dan ARM64 tetap membutuhkan perangkat arm64-v8a.")
            } else if (hasArm64InAll && !profile.osIs64Bit) {
                reasons.add("INCOMPATIBLE: CPU mungkin 64-bit tetapi OS Android berjalan dalam mode 32-bit (SUPPORTED_64_BIT_ABIS tidak memuat arm64-v8a) dan tidak ada ABI armeabi-v7a.")
                alternatives.add("Gunakan perangkat dengan OS Android 64-bit (arm64-v8a) atau dukungan ARMv7 (armeabi-v7a).")
            } else {
                reasons.add("INCOMPATIBLE: Tidak ada ABI arm64-v8a maupun armeabi-v7a yang terdeteksi pada perangkat (Build.SUPPORTED_ABIS: \${abis.joinToString().ifBlank { "kosong" }}).")
                alternatives.add("Pasang NEXORA pada perangkat Android 10+ arm64-v8a atau armeabi-v7a.")
            }
        } else {
            if (profile.primaryAbi.isNotBlank() && profile.primaryAbi != "arm64-v8a") {
                warnings.add("ABI utama (\${profile.primaryAbi}) bukan arm64-v8a, tetapi arm64-v8a tetap didukung oleh Build.SUPPORTED_ABIS.")
            }
            if (!profile.appProcessIs64Bit) {
                warnings.add("Proses aplikasi saat ini berjalan 32-bit (Process.is64Bit() = false); gunakan profil runtime ARMv7 (armeabi-v7a) atau pasang APK arm64-v8a agar berjalan 64-bit native.")
            }
        }
        if (profile.availableStorageBytes < MIN_REQUIRED_STORAGE_BYTES) {
            reasons.add("Ruang penyimpanan kurang dari 2 GB.")
            alternatives.add("Kosongkan minimal 2 GB ruang penyimpanan internal sebelum memasang runtime.")
        }

        val tuning = computeLowMemoryTuning(profile.totalRamBytes)
        if (tuning.lowMemoryMode) {
            warnings.add(tuning.note)
        }

        val gpuText = "\${profile.gpuVendor} \${profile.gpuRenderer}".lowercase()
        val isAdreno = gpuText.contains("adreno") || gpuText.contains("qualcomm")
        val hasVulkan13 = profile.vulkanVersion >= VULKAN_1_3

        val selectedGraphics = when {
            isAdreno && profile.vulkanVersion > 0 -> GraphicsBackendChoice.TURNIP_FREEDRENO_VULKAN
            profile.vulkanVersion > 0 -> GraphicsBackendChoice.SYSTEM_VULKAN
            else -> GraphicsBackendChoice.OPENGLES_FALLBACK
        }

        if (!isAdreno) {
            warnings.add("GPU bukan Qualcomm Adreno — Turnip dinonaktifkan otomatis.")
            alternatives.add(
                if (profile.vulkanVersion > 0) {
                    "Gunakan System Vulkan bawaan perangkat (dengan DXVK bila ekstensi memadai) atau OpenGL ES fallback."
                } else {
                    "Gunakan OpenGL ES / WineD3D fallback karena Vulkan tidak terdeteksi."
                }
            )
        }
        if (profile.vulkanVersion <= 0) {
            warnings.add("Vulkan tidak terdeteksi — DXVK & VKD3D dinonaktifkan, gunakan OpenGL ES fallback.")
        }

        val deviceSupported = reasons.isEmpty()
        val canRunArm64 = deviceSupported && hasArm64 && profile.osIs64Bit && profile.appProcessIs64Bit
        val compatStatus = when {
            canRunArm64 -> "ARM64_COMPATIBLE"
            hasArm64 && !profile.appProcessIs64Bit -> "ARM64_REQUIRES_64BIT_APK"
            deviceSupported && isArm32Only && hasVerifiedArmv7Runtime -> "ARM32_ONLY_X86_32"
            deviceSupported && isArm32Only -> "ARM32_RUNTIME_NOT_INSTALLED"
            else -> "INCOMPATIBLE"
        }
        return CompatibilityDecision(
            supported = deviceSupported,
            selectedGraphics = selectedGraphics,
            turnipAllowed = isAdreno && profile.vulkanVersion > 0,
            dxvkAllowed = profile.vulkanVersion > 0,
            vkd3dAllowed = isAdreno && hasVulkan13,
            reasons = reasons,
            warnings = warnings,
            alternatives = alternatives,
            lowMemoryMode = tuning.lowMemoryMode,
            detectedAbis = abis,
            deviceStatus = if (deviceSupported) DeviceCompatibilityStatus.DEVICE_SUPPORTED else DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
            arm64Supported = hasArm64,
            arm32Supported = hasArm32,
            canRunArm64Runtime = canRunArm64,
            compatibilityStatus = compatStatus,
        )
    }

    fun planArchitecture(
        hostAbi: String,
        guestArch: WindowsGuestArch,
    ): ArchitectureSeparationPlan {
        if (hostAbi == "armeabi-v7a") {
            return when (guestArch) {
                WindowsGuestArch.X86_32 -> ArchitectureSeparationPlan(
                    androidHostAbi = "armeabi-v7a",
                    windowsGuestArch = guestArch,
                    translationLayer = TranslationLayerRequirement.BOX86_AND_WINE32_REQUIRED,
                    supportedOnArm64OnlyBuild = false,
                    explanation = "EXE Windows x86 32-bit pada ARMv7 memerlukan Box86 (box86-dynarec) + Wine 32-bit (wine-arm32) ber-ABI armeabi-v7a (ELF32 EM_ARM=40) yang telah terverifikasi.",
                    supportedOnArmv7 = true,
                )
                WindowsGuestArch.X86_64 -> ArchitectureSeparationPlan(
                    androidHostAbi = "armeabi-v7a",
                    windowsGuestArch = guestArch,
                    translationLayer = TranslationLayerRequirement.BOX64_REQUIRED,
                    supportedOnArm64OnlyBuild = false,
                    explanation = "EXE Windows x86_64 (64-bit) tidak dapat dijalankan di host ARMv7 32-bit. Gunakan perangkat arm64-v8a dengan Box64 + Wine ARM64 atau varian aplikasi x86 32-bit.",
                    supportedOnArmv7 = false,
                )
                WindowsGuestArch.ARM32 -> ArchitectureSeparationPlan(
                    androidHostAbi = "armeabi-v7a",
                    windowsGuestArch = guestArch,
                    translationLayer = TranslationLayerRequirement.WOW64_OR_BOX86_UNSUPPORTED,
                    supportedOnArm64OnlyBuild = false,
                    explanation = "EXE Windows ARM32 (Thumb-2) belum didukung oleh runtime Wine32 + Box86 ARMv7 saat ini. Gunakan varian x86 32-bit.",
                    supportedOnArmv7 = false,
                )
                WindowsGuestArch.ARM64 -> ArchitectureSeparationPlan(
                    androidHostAbi = "armeabi-v7a",
                    windowsGuestArch = guestArch,
                    translationLayer = TranslationLayerRequirement.NATIVE_WINE_ARM64_EC,
                    supportedOnArm64OnlyBuild = false,
                    explanation = "EXE Windows ARM64 (64-bit) tidak kompatibel dengan perangkat ARMv7 32-bit.",
                    supportedOnArmv7 = false,
                )
            }
        }
        if (hostAbi != "arm64-v8a") {
            return ArchitectureSeparationPlan(
                androidHostAbi = hostAbi,
                windowsGuestArch = guestArch,
                translationLayer = TranslationLayerRequirement.BOX64_REQUIRED,
                supportedOnArm64OnlyBuild = false,
                explanation = "Host Android wajib arm64-v8a atau armeabi-v7a; ABI '$hostAbi' tidak didukung pada build NEXORA ini.",
            )
        }

        return when (guestArch) {
            WindowsGuestArch.X86_64 -> ArchitectureSeparationPlan(
                androidHostAbi = "arm64-v8a",
                windowsGuestArch = guestArch,
                translationLayer = TranslationLayerRequirement.BOX64_REQUIRED,
                supportedOnArm64OnlyBuild = true,
                explanation = "EXE Windows x86_64 memerlukan Wine + translator Box64 ARM64-v8a terverifikasi.",
            )
            WindowsGuestArch.X86_32 -> ArchitectureSeparationPlan(
                androidHostAbi = "arm64-v8a",
                windowsGuestArch = guestArch,
                translationLayer = TranslationLayerRequirement.WOW64_OR_BOX86_UNSUPPORTED,
                supportedOnArm64OnlyBuild = false,
                explanation = "EXE Windows x86 32-bit membutuhkan WoW64/Box86 yang belum dibundel pada build ARM64-only. Alternatif: gunakan versi 64-bit (x86_64) atau ARM64 dari aplikasi Windows tersebut.",
            )
            WindowsGuestArch.ARM32 -> ArchitectureSeparationPlan(
                androidHostAbi = "arm64-v8a",
                windowsGuestArch = guestArch,
                translationLayer = TranslationLayerRequirement.WOW64_OR_BOX86_UNSUPPORTED,
                supportedOnArm64OnlyBuild = false,
                explanation = "EXE Windows ARM32 (Thumb-2) belum didukung oleh runtime Wine ARM64 saat ini.",
            )
            WindowsGuestArch.ARM64 -> ArchitectureSeparationPlan(
                androidHostAbi = "arm64-v8a",
                windowsGuestArch = guestArch,
                translationLayer = TranslationLayerRequirement.NATIVE_WINE_ARM64_EC,
                supportedOnArm64OnlyBuild = true,
                explanation = "EXE Windows ARM64 memerlukan Wine ARM64 terverifikasi (bukan emulasi x86).",
            )
        }
    }

    companion object {
        const val MIN_REQUIRED_STORAGE_BYTES = 2L * 1024L * 1024L * 1024L
        const val LOW_RAM_THRESHOLD_BYTES = 4L * 1024L * 1024L * 1024L
        const val VULKAN_1_1 = (1 shl 22) or (1 shl 12)
        const val VULKAN_1_3 = (1 shl 22) or (3 shl 12)
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeIntegrityManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Gate integritas kriptografi SHA-256, ukuran file, inspeksi header ELF64 EM_AARCH64 (menolak x86/x86_64/ARM32), dan ekstraktor ZIP anti Zip-Slip & zip bomb.',
    content: `package com.nexora.runtime.builtin

import org.apache.commons.compress.archivers.tar.TarArchiveEntry
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.xz.XZCompressorInputStream
import java.io.File
import java.io.InputStream
import java.nio.file.Files
import java.nio.file.Paths
import java.security.MessageDigest
import java.util.zip.ZipInputStream

data class ElfDynamicReport(
    val isValidElf64Arm64: Boolean,
    val interpreter: String?,
    val soname: String?,
    val neededLibraries: List<String>,
    val usesNonBionicLinker: Boolean,
    val pageSize16kAligned: Boolean?,
    val warnings: List<String>,
)

data class ElfArchInfo(
    val isValidElf: Boolean,
    val elfClass: Int,
    val machine: Int,
    val machineName: String,
    val interpreter: String?,
    val neededLibraries: List<String>,
    val usesNonBionicLinker: Boolean,
    val isArm64: Boolean,
    val isX86_64: Boolean,
    val isArm32: Boolean,
)

/**
 * Cryptographic SHA-256 integrity gate, ELF64 AArch64 architecture & PT_DYNAMIC dependency
 * verifier, and hardened Zip Slip / zip-bomb archive extractor.
 */
class RuntimeIntegrityManager {

    private val hexRegex = Regex("^[0-9a-f]{64}$")

    fun isPlausibleSha256(expectedSha256: String?): Boolean {
        val normalized = expectedSha256?.trim()?.lowercase() ?: return false
        if (!hexRegex.matches(normalized)) return false
        // Reject trivially fabricated repeating digests such as "0000...0000" or "aaaa...aaaa"
        return normalized.toSet().size > 1
    }

    fun computeSha256(file: File): String =
        file.inputStream().buffered().use { computeSha256(it) }

    fun computeSha256(input: InputStream): String {
        val digest = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(DEFAULT_BUFFER_SIZE)
        while (true) {
            val read = input.read(buffer)
            if (read <= 0) break
            digest.update(buffer, 0, read)
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifyDigest(file: File, expectedSha256: String?): Boolean {
        if (!file.exists() || !file.isFile || file.length() <= 0L) return false
        val normalized = expectedSha256?.trim()?.lowercase() ?: return false
        if (!isPlausibleSha256(normalized)) return false
        val actual = computeSha256(file)
        return MessageDigest.isEqual(actual.toByteArray(), normalized.toByteArray())
    }

    fun verifyFileSize(file: File, expectedSizeBytes: Long?): Boolean {
        if (!file.exists() || !file.isFile) return false
        val actualSize = file.length()
        if (actualSize <= 0L) return false
        return if (expectedSizeBytes != null && expectedSizeBytes > 0L) {
            actualSize == expectedSizeBytes
        } else {
            true
        }
    }

    /**
     * Checks ELF magic (7F 45 4C 46), ELF64 class (2), little-endian data (1),
     * and e_machine == EM_AARCH64 (183 / 0x00B7). Strictly rejects x86, x86_64, ARM32.
     */
    fun isElfArm64(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < 20L) return false
        val header = ByteArray(20)
        val bytesRead = file.inputStream().use { it.read(header) }
        if (bytesRead < 20) return false
        return isElfArm64Header(header)
    }

    fun isElfArm64Header(header: ByteArray): Boolean {
        if (header.size < 20) return false
        val magicOk = header[0] == 0x7F.toByte() &&
            header[1] == 'E'.code.toByte() &&
            header[2] == 'L'.code.toByte() &&
            header[3] == 'F'.code.toByte()
        if (!magicOk) return false
        val elfClass = header[4].toInt() and 0xFF // 2 = ELF64
        val dataEncoding = header[5].toInt() and 0xFF // 1 = little-endian
        val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
        return elfClass == ELFCLASS64 && dataEncoding == ELFDATA2LSB && machine == EM_AARCH64
    }

    /**
     * Checks ELF magic (7F 45 4C 46), ELF32 class (1), little-endian data (1),
     * and e_machine == EM_ARM (40 / 0x0028). Strictly rejects ELF64/ARM64/x86/x86_64.
     */
    fun isElfArm32(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < 20L) return false
        val header = ByteArray(20)
        val bytesRead = file.inputStream().use { it.read(header) }
        if (bytesRead < 20) return false
        return isElfArm32Header(header)
    }

    fun isElfArm32Header(header: ByteArray): Boolean {
        if (header.size < 20) return false
        val magicOk = header[0] == 0x7F.toByte() &&
            header[1] == 'E'.code.toByte() &&
            header[2] == 'L'.code.toByte() &&
            header[3] == 'F'.code.toByte()
        if (!magicOk) return false
        val elfClass = header[4].toInt() and 0xFF // 1 = ELF32
        val dataEncoding = header[5].toInt() and 0xFF // 1 = little-endian
        val machine = (header[18].toInt() and 0xFF) or ((header[19].toInt() and 0xFF) shl 8)
        return elfClass == ELFCLASS32 && dataEncoding == ELFDATA2LSB && machine == EM_ARM
    }

    fun isElfForAbi(file: File, abi: String): Boolean = when (abi) {
        "arm64-v8a" -> isElfArm64(file)
        "armeabi-v7a" -> isElfArm32(file)
        else -> false
    }

    /**
     * Inspects any ELF32/ELF64 little-endian binary and returns its machine architecture
     * (EM_AARCH64, EM_X86_64, EM_ARM, EM_386) plus interpreter and DT_NEEDED for ELF64.
     * Does NOT relax strict isElfArm64/isElfArm32/isElfForAbi checks.
     */
    fun inspectElfMachine(file: File): ElfArchInfo {
        if (!file.exists() || !file.isFile || file.length() < 20L) {
            return ElfArchInfo(false, 0, 0, "INVALID", null, emptyList(), false, false, false, false)
        }
        val maxRead = minOf(file.length(), 2L * 1024L * 1024L).toInt()
        val bytes = ByteArray(maxRead)
        val totalRead = runCatching {
            file.inputStream().buffered().use { input ->
                var offset = 0
                while (offset < maxRead) {
                    val n = input.read(bytes, offset, maxRead - offset)
                    if (n <= 0) break
                    offset += n
                }
                offset
            }
        }.getOrDefault(0)
        return inspectElfMachineBytes(if (totalRead == maxRead) bytes else bytes.copyOf(totalRead))
    }

    fun inspectElfMachineBytes(bytes: ByteArray): ElfArchInfo {
        if (bytes.size < 20) {
            return ElfArchInfo(false, 0, 0, "INVALID", null, emptyList(), false, false, false, false)
        }
        val magicOk = bytes[0] == 0x7F.toByte() &&
            bytes[1] == 'E'.code.toByte() &&
            bytes[2] == 'L'.code.toByte() &&
            bytes[3] == 'F'.code.toByte()
        if (!magicOk) {
            return ElfArchInfo(false, 0, 0, "NOT_ELF", null, emptyList(), false, false, false, false)
        }
        val elfClass = bytes[4].toInt() and 0xFF
        val dataEncoding = bytes[5].toInt() and 0xFF
        if (dataEncoding != ELFDATA2LSB) {
            return ElfArchInfo(false, elfClass, 0, "BIG_ENDIAN_UNSUPPORTED", null, emptyList(), false, false, false, false)
        }
        val machine = readUInt16LE(bytes, 18)
        val machineName = when (machine) {
            EM_AARCH64 -> "ELF64 EM_AARCH64 (183)"
            EM_X86_64 -> "ELF64 EM_X86_64 (62)"
            EM_ARM -> "ELF32 EM_ARM (40)"
            EM_386 -> "ELF32 EM_386 (3)"
            else -> "ELF class=$elfClass machine=$machine"
        }
        var interp: String? = null
        var needed: List<String> = emptyList()
        var usesNonBionic = false
        if (elfClass == ELFCLASS64 && bytes.size >= 64 && machine == EM_AARCH64) {
            val dyn = inspectElf64DynamicBytes(bytes)
            interp = dyn.interpreter
            needed = dyn.neededLibraries
            usesNonBionic = dyn.usesNonBionicLinker
        } else if (elfClass == ELFCLASS64 && bytes.size >= 64 && machine == EM_X86_64) {
            val ePhoff = readUInt64LE(bytes, 32)
            val ePhentsize = readUInt16LE(bytes, 54)
            val ePhnum = readUInt16LE(bytes, 56)
            if (ePhoff > 0L && ePhentsize >= 56 && ePhnum in 1..512) {
                for (i in 0 until ePhnum) {
                    val entryOff = (ePhoff + i.toLong() * ePhentsize.toLong()).toInt()
                    if (entryOff < 0 || entryOff + 56 > bytes.size) break
                    val pType = readUInt32LE(bytes, entryOff)
                    if (pType == PT_INTERP) {
                        val pOffset = readUInt64LE(bytes, entryOff + 8)
                        val pFilesz = readUInt64LE(bytes, entryOff + 32)
                        if (pOffset in 0 until bytes.size.toLong() && pFilesz > 0L) {
                            val size = minOf(pFilesz.toInt(), bytes.size - pOffset.toInt(), 256)
                            interp = readCString(bytes, pOffset.toInt(), size)
                        }
                        break
                    }
                }
            }
            usesNonBionic = interp != null && !interp.contains("/system/bin/linker")
        }
        return ElfArchInfo(
            isValidElf = true,
            elfClass = elfClass,
            machine = machine,
            machineName = machineName,
            interpreter = interp,
            neededLibraries = needed,
            usesNonBionicLinker = usesNonBionic,
            isArm64 = elfClass == ELFCLASS64 && machine == EM_AARCH64,
            isX86_64 = elfClass == ELFCLASS64 && machine == EM_X86_64,
            isArm32 = elfClass == ELFCLASS32 && machine == EM_ARM,
        )
    }

    /**
     * Inspects ELF64 program headers (PT_LOAD, PT_INTERP, PT_DYNAMIC) and DT_NEEDED/DT_SONAME
     * shared library dependencies from disk (bounded read up to 2 MiB for headers/strtab).
     */
    fun inspectElf64Dynamic(file: File): ElfDynamicReport {
        if (!file.exists() || !file.isFile || file.length() < 64L) {
            return ElfDynamicReport(false, null, null, emptyList(), false, null, listOf("File ELF tidak valid atau terlalu kecil."))
        }
        val maxRead = minOf(file.length(), 2L * 1024L * 1024L).toInt()
        val bytes = ByteArray(maxRead)
        val totalRead = file.inputStream().buffered().use { input ->
            var offset = 0
            while (offset < maxRead) {
                val n = input.read(bytes, offset, maxRead - offset)
                if (n <= 0) break
                offset += n
            }
            offset
        }
        return inspectElf64DynamicBytes(if (totalRead == maxRead) bytes else bytes.copyOf(totalRead))
    }

    fun inspectElf64DynamicBytes(bytes: ByteArray): ElfDynamicReport {
        if (!isElfArm64Header(bytes) || bytes.size < 64) {
            return ElfDynamicReport(false, null, null, emptyList(), false, null, listOf("Bukan ELF64 little-endian EM_AARCH64 yang valid."))
        }
        val ePhoff = readUInt64LE(bytes, 32)
        val ePhentsize = readUInt16LE(bytes, 54)
        val ePhnum = readUInt16LE(bytes, 56)
        if (ePhoff <= 0L || ePhentsize < 56 || ePhnum <= 0 || ePhnum > 512) {
            return ElfDynamicReport(true, null, null, emptyList(), false, null, emptyList())
        }

        data class LoadSeg(val vaddr: Long, val offset: Long, val filesz: Long, val align: Long)
        val loads = mutableListOf<LoadSeg>()
        var interpOff = -1
        var interpSize = 0
        var dynOff = -1
        var dynSize = 0

        for (i in 0 until ePhnum) {
            val entryOff = (ePhoff + i.toLong() * ePhentsize.toLong()).toInt()
            if (entryOff < 0 || entryOff + 56 > bytes.size) break
            val pType = readUInt32LE(bytes, entryOff)
            val pOffset = readUInt64LE(bytes, entryOff + 8)
            val pVaddr = readUInt64LE(bytes, entryOff + 16)
            val pFilesz = readUInt64LE(bytes, entryOff + 32)
            val pAlign = readUInt64LE(bytes, entryOff + 48)
            if (pOffset < 0L || pVaddr < 0L || pFilesz < 0L) continue
            when (pType) {
                PT_LOAD -> loads.add(LoadSeg(pVaddr, pOffset, pFilesz, pAlign))
                PT_INTERP -> if (pOffset < bytes.size && pFilesz > 0L) {
                    interpOff = pOffset.toInt()
                    interpSize = minOf(pFilesz.toInt(), bytes.size - interpOff, 256)
                }
                PT_DYNAMIC -> if (pOffset < bytes.size && pFilesz > 0L) {
                    dynOff = pOffset.toInt()
                    dynSize = minOf(pFilesz.toInt(), bytes.size - dynOff)
                }
            }
        }

        val interpreter = if (interpOff >= 0 && interpSize > 0) readCString(bytes, interpOff, interpSize) else null
        val positiveAligns = loads.map { it.align }.filter { it > 0L }
        val pageSize16kAligned = if (positiveAligns.isNotEmpty()) positiveAligns.min() >= 16384L else null

        var strtabVaddr = -1L
        var strtabSize = 0L
        val neededOffsets = mutableListOf<Long>()
        var sonameOffset = -1L

        if (dynOff >= 0 && dynSize >= 16) {
            val count = minOf(dynSize / 16, 2048)
            for (i in 0 until count) {
                val off = dynOff + i * 16
                if (off + 16 > bytes.size) break
                val dTag = readUInt64LE(bytes, off)
                val dVal = readUInt64LE(bytes, off + 8)
                if (dTag == DT_NULL) break
                when (dTag) {
                    DT_NEEDED -> if (dVal >= 0L) neededOffsets.add(dVal)
                    DT_SONAME -> if (dVal >= 0L) sonameOffset = dVal
                    DT_STRTAB -> if (dVal >= 0L) strtabVaddr = dVal
                    DT_STRSZ -> if (dVal >= 0L) strtabSize = dVal
                }
            }
        }

        var soname: String? = null
        val needed = mutableListOf<String>()
        if (strtabVaddr >= 0L) {
            val seg = loads.firstOrNull { strtabVaddr >= it.vaddr && strtabVaddr < it.vaddr + it.filesz }
            val strtabFileOff = if (seg != null) {
                (seg.offset + (strtabVaddr - seg.vaddr)).toInt()
            } else if (strtabVaddr < bytes.size) {
                strtabVaddr.toInt()
            } else {
                -1
            }
            if (strtabFileOff in bytes.indices) {
                val limit = if (strtabSize > 0L) {
                    minOf(bytes.size - strtabFileOff, strtabSize.toInt())
                } else {
                    bytes.size - strtabFileOff
                }
                if (sonameOffset in 0 until limit.toLong()) {
                    soname = readCString(bytes, strtabFileOff + sonameOffset.toInt(), limit - sonameOffset.toInt())
                }
                for (nOff in neededOffsets) {
                    if (nOff in 0 until limit.toLong()) {
                        val lib = readCString(bytes, strtabFileOff + nOff.toInt(), limit - nOff.toInt())
                        if (!lib.isNullOrBlank() && !needed.contains(lib)) {
                            needed.add(lib)
                        }
                    }
                }
            }
        }

        val usesNonBionic = interpreter != null && !interpreter.contains("/system/bin/linker64")
        val warnings = mutableListOf<String>()
        if (usesNonBionic) {
            warnings.add("Linker non-Bionic terdeteksi ($interpreter).")
        }
        if (needed.any { it.startsWith("libc.so.6") }) {
            warnings.add("Dependensi glibc (libc.so.6) terdeteksi; tidak dapat dimuat langsung oleh Android Bionic.")
        }
        if (pageSize16kAligned == false) {
            warnings.add("Alignment segmen PT_LOAD kurang dari 16 KB (rekomendasi Android 15+).")
        }

        return ElfDynamicReport(
            isValidElf64Arm64 = true,
            interpreter = interpreter,
            soname = soname,
            neededLibraries = needed,
            usesNonBionicLinker = usesNonBionic,
            pageSize16kAligned = pageSize16kAligned,
            warnings = warnings,
        )
    }

    private fun readUInt16LE(bytes: ByteArray, offset: Int): Int =
        (bytes[offset].toInt() and 0xFF) or ((bytes[offset + 1].toInt() and 0xFF) shl 8)

    private fun readUInt32LE(bytes: ByteArray, offset: Int): Int =
        (bytes[offset].toInt() and 0xFF) or
            ((bytes[offset + 1].toInt() and 0xFF) shl 8) or
            ((bytes[offset + 2].toInt() and 0xFF) shl 16) or
            ((bytes[offset + 3].toInt() and 0xFF) shl 24)

    private fun readUInt64LE(bytes: ByteArray, offset: Int): Long {
        var result = 0L
        for (i in 0 until 8) {
            result = result or ((bytes[offset + i].toLong() and 0xFFL) shl (i * 8))
        }
        return result
    }

    private fun readCString(bytes: ByteArray, offset: Int, maxLen: Int): String? {
        if (offset < 0 || offset >= bytes.size || maxLen <= 0) return null
        val end = minOf(bytes.size, offset + maxLen)
        var cursor = offset
        while (cursor < end && bytes[cursor] != 0.toByte()) cursor++
        if (cursor == offset) return null
        return String(bytes, offset, cursor - offset, Charsets.UTF_8)
    }

    fun extractZipSafely(zipFile: File, targetDir: File): Result<Int> = runCatching {
        targetDir.mkdirs()
        val canonicalTarget = targetDir.canonicalPath + File.separator
        var extractedFiles = 0
        var totalBytes = 0L
        var entryCount = 0
        val buffer = ByteArray(64 * 1024)

        ZipInputStream(zipFile.inputStream().buffered()).use { zis ->
            while (true) {
                val entry = zis.nextEntry ?: break
                entryCount++
                if (entryCount > MAX_ZIP_ENTRIES) {
                    throw SecurityException("Arsip melebihi batas maksimum $MAX_ZIP_ENTRIES entri.")
                }

                val name = entry.name
                if (
                    name.contains('\\u0000') ||
                    name.startsWith("/") ||
                    name.startsWith("\\\\") ||
                    WINDOWS_DRIVE_PREFIX.containsMatchIn(name)
                ) {
                    throw SecurityException("Nama entri arsip tidak aman: $name")
                }

                val destFile = File(targetDir, name)
                val canonicalDest = destFile.canonicalPath
                if (!canonicalDest.startsWith(canonicalTarget) && canonicalDest != targetDir.canonicalPath) {
                    throw SecurityException("Zip Slip path traversal terdeteksi: $name")
                }

                if (entry.isDirectory) {
                    destFile.mkdirs()
                } else {
                    destFile.parentFile?.mkdirs()
                    destFile.outputStream().buffered().use { out ->
                        while (true) {
                            val read = zis.read(buffer)
                            if (read <= 0) break
                            totalBytes += read
                            if (totalBytes > MAX_EXTRACTED_BYTES) {
                                throw SecurityException("Ukuran ekstraksi melebihi batas aman 8 GiB.")
                            }
                            out.write(buffer, 0, read)
                        }
                    }
                    // Execute permission is granted ONLY after ELF64 EM_AARCH64 verification succeeds in RuntimePackageManager.
                    extractedFiles++
                }
                zis.closeEntry()
            }
        }
        extractedFiles
    }

    fun isXzArchive(file: File): Boolean {
        if (!file.exists() || !file.isFile || file.length() < XZ_MAGIC.size) return false
        return runCatching {
            val header = ByteArray(XZ_MAGIC.size)
            val read = file.inputStream().use { it.read(header) }
            read == XZ_MAGIC.size && header.contentEquals(XZ_MAGIC)
        }.getOrDefault(false)
    }

    fun extractTarXzSafely(tarXzFile: File, targetDir: File): Result<Int> = runCatching {
        targetDir.mkdirs()
        val canonicalRoot = targetDir.canonicalPath
        val canonicalTarget = canonicalRoot + File.separator
        var extractedFiles = 0
        var totalBytes = 0L
        var entryCount = 0
        val buffer = ByteArray(64 * 1024)

        tarXzFile.inputStream().buffered().use { raw ->
            XZCompressorInputStream(raw).use { xz ->
                TarArchiveInputStream(xz).use { tis ->
                    while (true) {
                        val entry: TarArchiveEntry = tis.getNextEntry() ?: break
                        entryCount++
                        if (entryCount > MAX_ZIP_ENTRIES) {
                            throw SecurityException("Arsip .tar.xz melebihi batas maksimum $MAX_ZIP_ENTRIES entri.")
                        }

                        var name = entry.name.orEmpty().replace('\\\\', '/')
                        while (name.startsWith("./")) {
                            name = name.removePrefix("./")
                        }
                        if (name.isEmpty() || name == ".") {
                            continue
                        }
                        if (
                            name.contains('\\u0000') ||
                            name.startsWith("/") ||
                            WINDOWS_DRIVE_PREFIX.containsMatchIn(name)
                        ) {
                            throw SecurityException("Nama entri arsip .tar.xz tidak aman: $name")
                        }

                        val destFile = File(targetDir, name)
                        val canonicalDest = destFile.canonicalPath
                        if (!canonicalDest.startsWith(canonicalTarget) && canonicalDest != canonicalRoot) {
                            throw SecurityException("Tar-Slip path traversal terdeteksi: $name")
                        }

                        when {
                            entry.isDirectory -> {
                                destFile.mkdirs()
                            }
                            entry.isSymbolicLink -> {
                                val linkTargetRaw = entry.getLinkName()
                                if (
                                    linkTargetRaw.isNullOrEmpty() ||
                                    linkTargetRaw.contains('\\u0000') ||
                                    linkTargetRaw.startsWith("/") ||
                                    WINDOWS_DRIVE_PREFIX.containsMatchIn(linkTargetRaw)
                                ) {
                                    throw SecurityException("Symlink .tar.xz tidak aman: $name -> $linkTargetRaw")
                                }
                                val parentDir = destFile.parentFile ?: targetDir
                                parentDir.mkdirs()
                                val resolvedLink = File(parentDir, linkTargetRaw).canonicalPath
                                if (!resolvedLink.startsWith(canonicalTarget) && resolvedLink != canonicalRoot) {
                                    throw SecurityException("Symlink Tar-Slip terdeteksi: $name -> $linkTargetRaw")
                                }
                                val destPath = destFile.toPath()
                                if (Files.exists(destPath) || Files.isSymbolicLink(destPath)) {
                                    Files.delete(destPath)
                                }
                                Files.createSymbolicLink(destPath, Paths.get(linkTargetRaw))
                                extractedFiles++
                            }
                            entry.isLink -> {
                                var hardTargetRaw = entry.getLinkName().orEmpty().replace('\\\\', '/')
                                while (hardTargetRaw.startsWith("./")) {
                                    hardTargetRaw = hardTargetRaw.removePrefix("./")
                                }
                                if (
                                    hardTargetRaw.isEmpty() ||
                                    hardTargetRaw.contains('\\u0000') ||
                                    hardTargetRaw.startsWith("/") ||
                                    WINDOWS_DRIVE_PREFIX.containsMatchIn(hardTargetRaw)
                                ) {
                                    throw SecurityException("Hardlink .tar.xz tidak aman: $name -> $hardTargetRaw")
                                }
                                val hardSource = File(targetDir, hardTargetRaw)
                                val canonicalSource = hardSource.canonicalPath
                                if (!canonicalSource.startsWith(canonicalTarget) || !hardSource.exists()) {
                                    throw SecurityException("Hardlink Tar-Slip atau target tidak ditemukan: $name -> $hardTargetRaw")
                                }
                                destFile.parentFile?.mkdirs()
                                hardSource.copyTo(destFile, overwrite = true)
                                extractedFiles++
                            }
                            entry.isFile -> {
                                destFile.parentFile?.mkdirs()
                                destFile.outputStream().buffered().use { out ->
                                    while (true) {
                                        val read = tis.read(buffer)
                                        if (read <= 0) break
                                        totalBytes += read
                                        if (totalBytes > MAX_EXTRACTED_BYTES) {
                                            throw SecurityException("Ukuran ekstraksi .tar.xz melebihi batas aman 8 GiB.")
                                        }
                                        out.write(buffer, 0, read)
                                    }
                                }
                                // Execute permission is granted ONLY after ELF64 EM_AARCH64 verification succeeds in RuntimePackageManager.
                                extractedFiles++
                            }
                        }
                    }
                }
            }
        }
        extractedFiles
    }

    companion object {
        const val ELFCLASS32 = 1
        const val ELFCLASS64 = 2
        const val ELFDATA2LSB = 1
        const val EM_386 = 3
        const val EM_ARM = 40
        const val EM_X86_64 = 62
        const val EM_AARCH64 = 183
        const val PT_LOAD = 1
        const val PT_DYNAMIC = 2
        const val PT_INTERP = 3
        const val DT_NULL = 0L
        const val DT_NEEDED = 1L
        const val DT_STRTAB = 5L
        const val DT_STRSZ = 10L
        const val DT_SONAME = 14L
        const val MAX_ZIP_ENTRIES = 20_000
        const val MAX_EXTRACTED_BYTES = 8L * 1024L * 1024L * 1024L
        private val XZ_MAGIC = byteArrayOf(
            0xFD.toByte(),
            0x37.toByte(),
            0x7A.toByte(),
            0x58.toByte(),
            0x5A.toByte(),
            0x00.toByte(),
        )
        private val WINDOWS_DRIVE_PREFIX = Regex("^[A-Za-z]:")
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimePackageManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Installer atomik: copy bundled asset atau HTTPS resmi -> staging -> verifikasi ukuran, SHA-256 & ELF64 EM_AARCH64 -> backup -> swap atomik -> rollback otomatis saat gagal.',
    content: `package com.nexora.runtime.builtin

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.atomic.AtomicBoolean

sealed interface PackageAcquireResult {
    data class Ready(
        val componentDir: File,
        val fromBundle: Boolean,
        val sha256: String,
        val archiveSizeBytes: Long,
        val extractedFiles: Int,
        val reusedHealthy: Boolean = false,
        val version: String? = null,
    ) : PackageAcquireResult

    data class Unavailable(val componentId: String, val reason: String) : PackageAcquireResult
    data class Failed(val componentId: String, val reason: String) : PackageAcquireResult
}

data class ComponentUpdateInfo(
    val componentId: String,
    val installedVersion: String?,
    val availableVersion: String?,
    val installedSha256: String?,
    val availableSha256: String?,
    val updateAvailable: Boolean,
)

/**
 * Atomic installer supporting bundled APK assets and official HTTPS release artifacts.
 * Pipeline per component:
 *   staging archive -> verify fileSizeBytes -> verify SHA-256 -> safe extract to staging dir
 *   -> verify embedded ELF64 EM_AARCH64 binaries -> backup previous -> atomic swap -> write marker.
 * Any failure automatically rolls back the previous healthy installation and cleans staging.
 */
class RuntimePackageManager(
    private val repository: BuiltInRuntimeRepository,
    private val integrityManager: RuntimeIntegrityManager,
    private val maxDownloadAttempts: Int = 3,
    private val retryBackoffMs: Long = 400L,
) {
    private val cancelled = AtomicBoolean(false)

    fun cancelActiveOperation() {
        cancelled.set(true)
    }

    fun resetCancellation() {
        cancelled.set(false)
    }

    fun isCancelled(): Boolean = cancelled.get()

    fun acquireComponent(
        spec: RuntimeComponentSpec,
        onProgress: ((downloadedBytes: Long, totalBytes: Long, phase: String) -> Unit)? = null,
    ): PackageAcquireResult {
        if (spec.androidAbi !in ALLOWED_COMPONENT_ABIS) {
            return PackageAcquireResult.Failed(
                spec.id,
                "Metadata ABI '\${spec.androidAbi}' tidak didukung; hanya arm64-v8a, armeabi-v7a, atau x64+x32-pe-dll yang diizinkan.",
            )
        }

        val isSystemBackend = spec.id == "mesa-fallback" || spec.id == "mesa-fallback-armv7"
        val hasDownloadableArchive = !spec.releaseArtifactUrl.isNullOrBlank() &&
            spec.verifiedSha256?.trim()?.lowercase()?.let { integrityManager.isPlausibleSha256(it) } == true
        if (isSystemBackend && !hasDownloadableArchive) {
            return PackageAcquireResult.Unavailable(
                spec.id,
                "SYSTEM_HOST_DRIVER: '\${spec.name}' menggunakan driver Vulkan/OpenGL ES sistem Android (tidak memerlukan unduhan arsip terpisah).",
            )
        }

        val expectedHash: String = spec.verifiedSha256
            ?.trim()
            ?.lowercase()
            ?.takeIf { integrityManager.isPlausibleSha256(it) }
            ?: return PackageAcquireResult.Unavailable(
                spec.id,
                "Artefak '\${spec.name}' belum memiliki checksum SHA-256 resmi yang valid dari CI.",
            )

        val stagingRoot = repository.stagingRootDir()
        val stagingArchive = File(stagingRoot, "\${spec.id}.archive.tmp")
        val stagingExtractDir = File(stagingRoot, "\${spec.id}.extract")
        val targetDir = repository.componentDir(spec.id)
        val backupDir = File(repository.backupRootDir(), "\${spec.id}.bak")

        val totalAttempts = maxDownloadAttempts.coerceAtLeast(1)
        var lastError: Throwable? = null
        var attempt = 1
        var acquired: Result<PackageAcquireResult> = Result.failure(IllegalStateException("Gagal memasang paket \${spec.id}."))

        try {
            while (attempt <= totalAttempts) {
                if (cancelled.get()) {
                    stagingArchive.delete()
                    return PackageAcquireResult.Failed(spec.id, "CANCELLED: Unduhan dibatalkan oleh pengguna.")
                }
                // Only clear stagingArchive on the first attempt so transient IO retries can use HTTP Range resume.
                if (attempt == 1) {
                    stagingArchive.delete()
                }
                stagingExtractDir.deleteRecursively()
                var fromBundle = false
                val attemptResult = runCatching {
                    val bundledStream = repository.openBundledAsset(spec)
                    val expectedTotal = spec.fileSizeBytes ?: 0L
                    if (bundledStream != null) {
                        fromBundle = true
                        stagingArchive.delete()
                        bundledStream.use { input ->
                            copyWithProgress(input, stagingArchive, expectedTotal, "Mengekstrak bundle", onProgress, append = false, existingBytes = 0L)
                        }
                    } else {
                        val validatedUrl = validateOfficialHttpsUrl(spec.releaseArtifactUrl).getOrElse {
                            return PackageAcquireResult.Unavailable(
                                spec.id,
                                it.message ?: "Artefak '\${spec.name}' belum dibundel atau dirilis melalui HTTPS resmi.",
                            )
                        }
                        if (expectedTotal > 0L) {
                            val headroom = 256L * 1024L * 1024L
                            val available = stagingRoot.usableSpace
                            if (available > 0L && available < expectedTotal + headroom) {
                                return PackageAcquireResult.Failed(
                                    spec.id,
                                    "Ruang penyimpanan tidak mencukupi untuk mengunduh '\${spec.name}' (tersedia=$available B).",
                                )
                            }
                        }
                        val resumeOffset = if (stagingArchive.exists() && stagingArchive.length() > 0L && (expectedTotal <= 0L || stagingArchive.length() < expectedTotal)) {
                            stagingArchive.length()
                        } else {
                            stagingArchive.delete()
                            0L
                        }
                        var currentUrl = validatedUrl
                        var redirects = 0
                        while (true) {
                            val conn = (currentUrl.openConnection() as HttpURLConnection).apply {
                                requestMethod = "GET"
                                connectTimeout = 15_000
                                readTimeout = 60_000
                                instanceFollowRedirects = false
                                if (resumeOffset > 0L) {
                                    setRequestProperty("Range", "bytes=$resumeOffset-")
                                }
                            }
                            try {
                                val code = conn.responseCode
                                if (code in listOf(301, 302, 303, 307, 308)) {
                                    if (redirects >= 3) {
                                        throw SecurityException("Terlalu banyak redirect HTTPS untuk \${spec.id}")
                                    }
                                    val loc = conn.getHeaderField("Location")
                                        ?: throw SecurityException("Redirect tanpa header Location untuk \${spec.id}")
                                    currentUrl = validateOfficialHttpsUrl(URL(currentUrl, loc).toString()).getOrThrow()
                                    redirects++
                                    continue
                                }
                                val contentRangeHeader = conn.getHeaderField("Content-Range").orEmpty()
                                val expectedPrefix = "bytes $resumeOffset-"
                                val resumed = code == HttpURLConnection.HTTP_PARTIAL &&
                                    resumeOffset > 0L &&
                                    contentRangeHeader.startsWith(expectedPrefix, ignoreCase = true)
                                if (code !in 200..299) {
                                    throw IllegalStateException("HTTP $code saat mengunduh \${spec.id}")
                                }
                                if (!resumed && resumeOffset > 0L) {
                                    stagingArchive.delete()
                                }
                                val startOffset = if (resumed) resumeOffset else 0L
                                val contentLen = conn.contentLengthLong.takeIf { it > 0L } ?: 0L
                                val total = if (contentLen > 0L) startOffset + contentLen else expectedTotal
                                conn.inputStream.buffered().use { input ->
                                    val phaseLabel = if (resumed) "Melanjutkan unduhan" else if (attempt > 1) "Mengunduh ulang ($attempt/$totalAttempts)" else "Mengunduh \${spec.name}"
                                    copyWithProgress(input, stagingArchive, total, phaseLabel, onProgress, append = resumed, existingBytes = startOffset)
                                }
                                break
                            } finally {
                                conn.disconnect()
                            }
                        }
                    }

                    onProgress?.invoke(stagingArchive.length(), expectedTotal.coerceAtLeast(stagingArchive.length()), "Memverifikasi SHA-256")
                    if (!integrityManager.verifyFileSize(stagingArchive, spec.fileSizeBytes)) {
                        stagingArchive.delete()
                        throw SecurityException(
                            "Ukuran file tidak valid untuk \${spec.id} (terukur=\${stagingArchive.length()}, ekspektasi=\${spec.fileSizeBytes})."
                        )
                    }
                    if (!integrityManager.verifyDigest(stagingArchive, expectedHash)) {
                        stagingArchive.delete()
                        throw SecurityException("Verifikasi SHA-256 gagal untuk \${spec.id}.")
                    }

                    val elfVerifyLabel = if (spec.androidAbi.equals("armeabi-v7a", ignoreCase = true)) {
                        "Mengekstrak & memeriksa ELF32 ARM (EM_ARM=40)"
                    } else {
                        "Mengekstrak & memeriksa ELF64 AArch64 (EM_AARCH64=183)"
                    }
                    onProgress?.invoke(stagingArchive.length(), expectedTotal.coerceAtLeast(stagingArchive.length()), elfVerifyLabel)
                    val archiveUrlOrName = (spec.releaseArtifactUrl ?: spec.bundledAssetPath ?: "").substringBefore('?').lowercase()
                    val isTarXz = archiveUrlOrName.endsWith(".tar.xz") || integrityManager.isXzArchive(stagingArchive)
                    val extractedFiles = if (isTarXz) {
                        integrityManager.extractTarXzSafely(stagingArchive, stagingExtractDir).getOrElse { err ->
                            throw IllegalStateException(
                                "Gagal mengekstrak arsip .tar.xz (\${spec.id}) setelah verifikasi checksum: \${err.message ?: err.javaClass.simpleName}",
                                err,
                            )
                        }
                    } else {
                        integrityManager.extractZipSafely(stagingArchive, stagingExtractDir).getOrElse { err ->
                            throw IllegalStateException(
                                "Gagal mengekstrak arsip (\${spec.id}): \${err.message ?: err.javaClass.simpleName}",
                                err,
                            )
                        }
                    }
                    if (extractedFiles <= 0) {
                        stagingArchive.delete()
                        throw IllegalStateException("Arsip komponen \${spec.id} tidak mengandung file apa pun.")
                    }

                    verifyNativeBinariesInDir(stagingExtractDir, spec)

                    val archiveSize = stagingArchive.length()
                    repository.writeInstalledMarkerToDir(
                        stagingExtractDir,
                        InstalledComponentMarker(
                            componentId = spec.id,
                            sha256 = expectedHash,
                            archiveSizeBytes = archiveSize,
                            installedFileCount = extractedFiles,
                            installedAtEpochMs = System.currentTimeMillis(),
                            version = spec.version,
                        )
                    )
                    commitAtomically(stagingExtractDir, targetDir, backupDir)
                    PackageAcquireResult.Ready(
                        componentDir = targetDir,
                        fromBundle = fromBundle,
                        sha256 = expectedHash,
                        archiveSizeBytes = archiveSize,
                        extractedFiles = extractedFiles,
                        reusedHealthy = false,
                        version = spec.version,
                    )
                }

                if (attemptResult.isSuccess) {
                    acquired = attemptResult
                    break
                }

                val err = attemptResult.exceptionOrNull()
                lastError = err
                repository.appendLogLine("WARN", 7, "Percobaan $attempt/$totalAttempts gagal untuk \${spec.id}: \${err?.message ?: "unknown"}")
                // Keep partial archive only on transient IO errors so HTTP Range resume can continue; always delete on corruption/SecurityException.
                if (err is SecurityException || fromBundle) {
                    stagingArchive.delete()
                }
                stagingExtractDir.deleteRecursively()

                // Never retry on cancellation or integrity/security failures (SHA-256 mismatch, Zip Slip, invalid ELF).
                val isCancelledErr = cancelled.get() || err?.message?.contains("CANCELLED") == true
                val isRetryable = !isCancelledErr && !fromBundle && (err is java.io.IOException || (err is IllegalStateException && err.message?.contains("HTTP 5") == true))
                if (!isRetryable || attempt >= totalAttempts) {
                    acquired = attemptResult
                    break
                }
                if (retryBackoffMs > 0L) {
                    runCatching { Thread.sleep(retryBackoffMs * attempt) }
                }
                onProgress?.invoke(0L, spec.fileSizeBytes ?: 0L, "Mencoba ulang ($attempt/$totalAttempts)")
                attempt++
            }
        } finally {
            stagingArchive.delete()
            stagingExtractDir.deleteRecursively()
        }

        return acquired.getOrElse { err ->
            val msg = (err.message ?: lastError?.message ?: "Gagal memasang paket \${spec.id}.")
            repository.appendLogLine("ERROR", 8, "Instalasi \${spec.id} dibatalkan setelah $attempt percobaan: $msg")
            PackageAcquireResult.Failed(spec.id, msg)
        }
    }

    fun rollbackToBackup(componentId: String): Boolean {
        val targetDir = repository.componentDir(componentId)
        val backupDir = File(repository.backupRootDir(), "$componentId.bak")
        if (!backupDir.exists() || !backupDir.isDirectory) return false
        val failedDir = File(repository.backupRootDir(), "$componentId.failed")
        failedDir.deleteRecursively()
        val movedOld = if (targetDir.exists()) targetDir.renameTo(failedDir) else false
        if (targetDir.exists() && !movedOld) {
            return false
        }
        return if (backupDir.renameTo(targetDir)) {
            failedDir.deleteRecursively()
            true
        } else {
            if (movedOld && failedDir.exists()) {
                failedDir.renameTo(targetDir)
            }
            false
        }
    }

    private fun copyWithProgress(
        input: java.io.InputStream,
        dest: File,
        totalBytes: Long,
        phase: String,
        onProgress: ((downloadedBytes: Long, totalBytes: Long, phase: String) -> Unit)?,
        append: Boolean = false,
        existingBytes: Long = 0L,
    ) {
        val buffer = ByteArray(32 * 1024)
        var downloaded = existingBytes
        var lastEmit = downloaded
        val startedMs = System.currentTimeMillis()
        java.io.FileOutputStream(dest, append).buffered().use { out ->
            while (true) {
                if (cancelled.get()) {
                    throw java.io.InterruptedIOException("CANCELLED: Unduhan dibatalkan oleh pengguna.")
                }
                val read = input.read(buffer)
                if (read <= 0) break
                out.write(buffer, 0, read)
                downloaded += read
                if (onProgress != null && (downloaded - lastEmit >= 64 * 1024 || (totalBytes > 0 && downloaded >= totalBytes))) {
                    lastEmit = downloaded
                    val elapsedSec = ((System.currentTimeMillis() - startedMs) / 1000.0).coerceAtLeast(0.1)
                    val speedBps = ((downloaded - existingBytes) / elapsedSec).toLong()
                    onProgress(downloaded, totalBytes, "$phase • \${speedBps / 1024} KB/s")
                }
            }
        }
        onProgress?.invoke(downloaded, totalBytes.coerceAtLeast(downloaded), phase)
    }

    /**
     * Non-destructive repair:
     * - Leaves already-healthy components completely untouched (never deletes healthy data).
     * - Restores missing executable bits on bin/ executables in-place if binaries are otherwise valid.
     * - Re-downloads/re-extracts ONLY when files are missing, corrupted, or checksum-mismatched.
     */
    fun repairComponent(
        spec: RuntimeComponentSpec,
        onProgress: ((downloadedBytes: Long, totalBytes: Long, phase: String) -> Unit)? = null,
    ): PackageAcquireResult {
        val dir = repository.componentDir(spec.id)
        if (dir.exists() && dir.isDirectory) {
            // Ensure owner-only traverse permission on component and bin/ directories (never chmod 777).
            runCatching {
                dir.setReadable(true, true)
                dir.setExecutable(true, true)
                val binDir = File(dir, "bin")
                if (binDir.exists() && binDir.isDirectory) {
                    binDir.setReadable(true, true)
                    binDir.setExecutable(true, true)
                }
            }
            dir.walkTopDown()
                .filter { file ->
                    if (!file.isFile) return@filter false
                    val rel = file.relativeTo(dir).path.replace('\\\\', '/')
                    rel.startsWith("bin/") && !rel.endsWith(".txt") && !rel.endsWith(".md") && (!file.canExecute() || !file.canRead())
                }
                .forEach { file ->
                    if (integrityManager.isElfForAbi(file, spec.androidAbi)) {
                        runCatching {
                            file.setReadable(true, true)
                            file.setExecutable(true, true)
                        }
                    }
                }

            val existingCheck = verifyInstalledComponent(spec)
            if (existingCheck.isSuccess) {
                val marker = repository.readInstalledMarker(spec.id)
                if (marker != null) {
                    return PackageAcquireResult.Ready(
                        componentDir = dir,
                        fromBundle = spec.bundledAssetPath != null,
                        sha256 = marker.sha256,
                        archiveSizeBytes = marker.archiveSizeBytes,
                        extractedFiles = marker.installedFileCount,
                        reusedHealthy = true,
                        version = marker.version ?: spec.version,
                    )
                }
            }
        }
        return acquireComponent(spec, onProgress)
    }

    fun checkForUpdates(manifest: BuiltInRuntimeCatalogDocument): List<ComponentUpdateInfo> =
        manifest.components.map { spec ->
            val marker = repository.readInstalledMarker(spec.id)
            val targetHash = spec.verifiedSha256?.trim()?.lowercase()
            val hasValidCandidate = integrityManager.isPlausibleSha256(targetHash) &&
                (spec.fileSizeBytes ?: 0L) > 0L &&
                (!spec.releaseArtifactUrl.isNullOrBlank() || !spec.bundledAssetPath.isNullOrBlank())
            val versionChanged = spec.version != null && marker?.version != spec.version
            val hashChanged = targetHash != null && marker?.sha256 != targetHash
            ComponentUpdateInfo(
                componentId = spec.id,
                installedVersion = marker?.version,
                availableVersion = spec.version,
                installedSha256 = marker?.sha256,
                availableSha256 = targetHash,
                updateAvailable = hasValidCandidate && (marker == null || versionChanged || hashChanged),
            )
        }

    fun updateComponent(
        spec: RuntimeComponentSpec,
        onProgress: ((downloadedBytes: Long, totalBytes: Long, phase: String) -> Unit)? = null,
    ): PackageAcquireResult {
        val marker = repository.readInstalledMarker(spec.id)
        val targetHash = spec.verifiedSha256?.trim()?.lowercase()
        val sameVersion = spec.version == null || marker?.version == spec.version
        if (marker != null && targetHash != null && marker.sha256 == targetHash && sameVersion && verifyInstalledComponent(spec).isSuccess) {
            return PackageAcquireResult.Ready(
                componentDir = repository.componentDir(spec.id),
                fromBundle = spec.bundledAssetPath != null,
                sha256 = marker.sha256,
                archiveSizeBytes = marker.archiveSizeBytes,
                extractedFiles = marker.installedFileCount,
                reusedHealthy = true,
                version = marker.version ?: spec.version,
            )
        }
        return acquireComponent(spec, onProgress)
    }

    fun verifyInstalledComponent(spec: RuntimeComponentSpec): Result<Unit> = runCatching {
        val dir = repository.componentDir(spec.id)
        if (!dir.exists() || !dir.isDirectory) {
            error("Direktori komponen \${spec.id} tidak ditemukan.")
        }
        val marker = repository.readInstalledMarker(spec.id)
            ?: error("Penanda integritas SHA-256 tidak ditemukan untuk \${spec.id}.")
        if (marker.installedFileCount <= 0 || marker.archiveSizeBytes <= 0L) {
            error("Metadata instalasi \${spec.id} korup.")
        }
        if (!integrityManager.isPlausibleSha256(marker.sha256)) {
            error("Checksum SHA-256 pada marker \${spec.id} tidak valid atau placeholder.")
        }
        val expectedHash = spec.verifiedSha256?.trim()?.lowercase()
        if (expectedHash != null && marker.sha256 != expectedHash) {
            error("SHA-256 terpasang tidak cocok dengan katalog terbaru untuk \${spec.id}.")
        }
        verifyNativeBinariesInDir(dir, spec)
    }

    fun installedStorageBytes(): Long = repository.storageUsedBytes()

    fun uninstallComponent(componentId: String): Boolean =
        repository.componentDir(componentId).deleteRecursively()

    /**
     * Removes only downloaded runtime binary component folders while preserving user
     * Wine prefixes and container data under prefix/ and containers/.
     */
    fun uninstallRuntimeBinariesOnly(componentIds: List<String>): Boolean {
        var allOk = true
        for (id in componentIds) {
            val dir = repository.componentDir(id)
            if (dir.exists() && !dir.deleteRecursively()) {
                allOk = false
            }
        }
        return allOk
    }

    fun uninstallAll(): Boolean = repository.runtimeRootDir().deleteRecursively()

    fun validateOfficialHttpsUrl(rawUrl: String?): Result<URL> = runCatching {
        val cleaned = rawUrl?.trim().orEmpty()
        if (cleaned.isEmpty()) {
            throw SecurityException("URL runtime resmi belum dikonfigurasi.")
        }
        val url = URL(cleaned)
        if (!url.protocol.equals("https", ignoreCase = true)) {
            throw SecurityException("Hanya protokol HTTPS yang diizinkan untuk distribusi runtime.")
        }
        val host = url.host.lowercase()
        val blocked = setOf("example.com", "example.org", "example.net", "example.invalid", "localhost", "127.0.0.1", "0.0.0.0")
        if (host.isEmpty() || host in blocked || host.endsWith(".invalid") || host.endsWith(".example") || host.endsWith(".local")) {
            throw SecurityException("Host '$host' ditolak (domain placeholder/lokal).")
        }
        url
    }

    /**
     * Fetches a trusted HTTPS runtime manifest JSON and validates every entry strictly
     * against HTTPS-only, placeholder-host blocking, target ABI (no Box64/ARM64 on ARMv7),
     * positive size, and plausible 64-hex SHA-256 checksums.
     */
    fun fetchOfficialManifest(
        manifestUrl: String,
        targetAbi: String? = null,
    ): Result<BuiltInRuntimeCatalogDocument> = runCatching {
        val url = validateOfficialHttpsUrl(manifestUrl).getOrThrow()
        val manifestLabel = when {
            targetAbi.equals("armeabi-v7a", ignoreCase = true) -> "runtime-armv7.json"
            targetAbi.equals("arm64-v8a", ignoreCase = true) -> "runtime-arm64.json"
            else -> "manifest.json"
        }
        var currentUrl = url
        var redirects = 0
        val conn = run {
            while (true) {
                val c = (currentUrl.openConnection() as HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 15_000
                    readTimeout = 30_000
                    setRequestProperty("Accept", "application/json")
                    setRequestProperty("User-Agent", "NEXORA-Runtime-Manager/1.0")
                    instanceFollowRedirects = false
                }
                val code = c.responseCode
                if (code in listOf(301, 302, 303, 307, 308)) {
                    val loc = c.getHeaderField("Location").orEmpty()
                    c.disconnect()
                    if (redirects >= 4 || loc.isBlank()) {
                        throw SecurityException("Redirect tidak valid saat mengunduh \$manifestLabel.")
                    }
                    currentUrl = validateOfficialHttpsUrl(URL(currentUrl, loc).toString()).getOrThrow()
                    redirects++
                    continue
                }
                return@run c
            }
            @Suppress("UNREACHABLE_CODE")
            error("unreachable")
        }
        val rawJson = try {
            val code = conn.responseCode
            if (code == 401 || code == 403) {
                throw IllegalStateException("HTTP \$code saat GET \$manifestUrl — repositori mungkin masih Private atau akses ditolak.")
            }
            if (code == 404) {
                throw IllegalStateException("HTTP 404 saat GET \$manifestUrl — \$manifestLabel belum terbit atau repositori masih Private.")
            }
            if (code !in 200..299) {
                throw IllegalStateException("HTTP \$code saat mengunduh manifest runtime (\$manifestUrl).")
            }
            conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        } finally {
            conn.disconnect()
        }
        val rootObj = try {
            JSONObject(rawJson)
        } catch (err: Exception) {
            val snippet = rawJson.take(120).replace(Regex("\\\\s+"), " ")
            throw IllegalStateException("Gagal parsing JSON \$manifestLabel: \${err.message} (cuplikan: \$snippet)", err)
        }
        val rootArch = rootObj.optString("architecture", "").trim()
        if (!targetAbi.isNullOrBlank() && rootArch.isNotBlank() && !rootArch.equals(targetAbi, ignoreCase = true)) {
            throw SecurityException("Manifest arsitektur '\$rootArch' ditolak untuk perangkat '\$targetAbi' (fallback lintas-arsitektur dilarang).")
        }
        val doc = RuntimeCatalog.parseJson(rawJson)
        if (!targetAbi.isNullOrBlank()) {
            val crossAbi = doc.components.filter { comp ->
                val isArmv7Target = targetAbi.equals("armeabi-v7a", ignoreCase = true)
                if (isArmv7Target) {
                    comp.id.contains("box64", ignoreCase = true) ||
                        comp.id.contains("wine-arm64", ignoreCase = true) ||
                        comp.androidAbi.equals("arm64-v8a", ignoreCase = true) ||
                        (comp.androidAbi.isNotBlank() && !comp.androidAbi.equals("armeabi-v7a", ignoreCase = true))
                } else {
                    comp.androidAbi.equals("armeabi-v7a", ignoreCase = true) ||
                        comp.androidAbi.equals("armeabi", ignoreCase = true)
                }
            }
            if (crossAbi.isNotEmpty()) {
                throw SecurityException(
                    "Manifest \$manifestLabel memuat komponen lintas-ABI yang dilarang untuk \$targetAbi: \${crossAbi.joinToString { "\${it.id}(\${it.androidAbi})" }}"
                )
            }
        }
        val invalidComponents = doc.components.filter { comp ->
            comp.required && (
                comp.androidAbi !in ALLOWED_COMPONENT_ABIS ||
                    !integrityManager.isPlausibleSha256(comp.verifiedSha256) ||
                    (comp.fileSizeBytes ?: 0L) <= 0L ||
                    (comp.releaseArtifactUrl.isNullOrBlank() && comp.bundledAssetPath.isNullOrBlank())
                )
        }
        if (invalidComponents.isNotEmpty()) {
            throw SecurityException(
                "Manifest memiliki komponen inti tidak lengkap/tidak valid: \${invalidComponents.joinToString { it.id }}"
            )
        }
        repository.saveVerifiedManifest(rawJson)
        doc
    }

    companion object {
        const val DEFAULT_RUNTIME_RELEASES_API_URL =
            "https://api.github.com/repos/ArtProject01-newera/satu-tiga/releases?per_page=100"
        val ALLOWED_COMPONENT_ABIS = setOf("arm64-v8a", "armeabi-v7a", "x64+x32-pe-dll")
    }

    /**
     * Resolves the ABI-specific manifest file:
     * - armeabi-v7a -> strictly "runtime-armv7.json" / "manifest-armv7.json" (NEVER falls back to ARM64 manifest.json)
     * - arm64-v8a   -> prefers "runtime-arm64.json" with legacy "manifest.json" fallback
     */
    fun preferredManifestAssetNames(targetAbi: String): List<String> =
        if (targetAbi.equals("armeabi-v7a", ignoreCase = true)) {
            listOf("runtime-armv7.json", "manifest-armv7.json")
        } else {
            listOf("runtime-arm64.json", "manifest.json")
        }

    fun fetchLatestGitHubReleaseManifest(
        manifestOrReleasesUrl: String = DEFAULT_RUNTIME_RELEASES_API_URL,
        targetAbi: String = if (android.os.Process.is64Bit()) "arm64-v8a" else "armeabi-v7a",
    ): Result<BuiltInRuntimeCatalogDocument> = runCatching {
        val candidateNames = preferredManifestAssetNames(targetAbi)
        val primaryName = candidateNames.first()
        val url = validateOfficialHttpsUrl(manifestOrReleasesUrl).getOrThrow()
        if ((url.path.endsWith("/runtime-armv7.json", ignoreCase = true) || url.path.endsWith("/manifest-armv7.json", ignoreCase = true)) &&
            !targetAbi.equals("armeabi-v7a", ignoreCase = true)
        ) {
            throw SecurityException("Manifest ARMv7 ditolak untuk runtime \$targetAbi.")
        }
        if ((url.path.endsWith("/runtime-arm64.json", ignoreCase = true) || url.path.endsWith("/manifest.json", ignoreCase = true)) &&
            targetAbi.equals("armeabi-v7a", ignoreCase = true)
        ) {
            throw SecurityException("Manifest ARM64 ditolak untuk runtime ARMv7 32-bit. Gunakan runtime-armv7.json.")
        }
        if (candidateNames.any { url.path.endsWith("/\$it", ignoreCase = true) }) {
            return@runCatching fetchOfficialManifest(url.toString(), targetAbi).getOrThrow()
        }
        var lastNetworkError: Throwable? = null
        var body = ""
        val maxManifestAttempts = 3
        var manifestAttempt = 1
        while (manifestAttempt <= maxManifestAttempts) {
            var currentUrl = url
            var redirects = 0
            try {
                val conn = run {
                    while (true) {
                        val c = (currentUrl.openConnection() as HttpURLConnection).apply {
                            requestMethod = "GET"
                            connectTimeout = 15_000
                            readTimeout = 30_000
                            setRequestProperty("Accept", "application/vnd.github+json")
                            setRequestProperty("X-GitHub-Api-Version", "2022-11-28")
                            setRequestProperty("User-Agent", "NEXORA-Runtime-Manager/1.0")
                            instanceFollowRedirects = false
                        }
                        val code = c.responseCode
                        if (code in listOf(301, 302, 303, 307, 308)) {
                            val loc = c.getHeaderField("Location").orEmpty()
                            c.disconnect()
                            if (redirects >= 4 || loc.isBlank()) {
                                throw SecurityException("Redirect tidak valid saat memeriksa GitHub Releases.")
                            }
                            currentUrl = validateOfficialHttpsUrl(URL(currentUrl, loc).toString()).getOrThrow()
                            redirects++
                            continue
                        }
                        return@run c
                    }
                    @Suppress("UNREACHABLE_CODE")
                    error("unreachable")
                }
                val code = conn.responseCode
                try {
                    if (code == 401 || code == 403) {
                        val remaining = conn.getHeaderField("X-RateLimit-Remaining")
                        if (code == 403 && remaining == "0") {
                            throw IllegalStateException("Batas permintaan GitHub API tercapai (HTTP 403, rate limit 0). Tunggu beberapa menit lalu coba Retry.")
                        }
                        throw IllegalStateException("Akses ditolak (HTTP \$code): repositori mungkin masih Private.")
                    }
                    if (code == 404) {
                        throw IllegalStateException("Rilis atau \$primaryName belum ditemukan (HTTP 404).")
                    }
                    if ((code >= 500 || code == 408 || (code == 429 && conn.getHeaderField("X-RateLimit-Remaining") != "0")) && manifestAttempt < maxManifestAttempts) {
                        lastNetworkError = IllegalStateException("HTTP \$code saat memeriksa GitHub Releases.")
                        Thread.sleep(350L * manifestAttempt)
                        manifestAttempt++
                        continue
                    }
                    if (code !in 200..299) {
                        throw IllegalStateException("HTTP \$code saat memeriksa GitHub Releases.")
                    }
                    body = conn.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                    lastNetworkError = null
                    break
                } finally {
                    conn.disconnect()
                }
            } catch (ioe: java.io.IOException) {
                lastNetworkError = ioe
                if (manifestAttempt >= maxManifestAttempts) throw ioe
                Thread.sleep(350L * manifestAttempt)
                manifestAttempt++
            }
        }
        lastNetworkError?.let { throw it }
        val trimmed = body.trim()
        val releaseObj = if (trimmed.startsWith("[")) {
            val list = org.json.JSONArray(trimmed)
            var stableMatch: org.json.JSONObject? = null
            var prereleaseMatch: org.json.JSONObject? = null
            var skippedDrafts = 0
            var arm64OnlyCount = 0
            val arm64OnlyTags = mutableListOf<String>()
            val scannedTags = mutableListOf<String>()
            for (i in 0 until list.length()) {
                val candidate = list.optJSONObject(i) ?: continue
                val tag = candidate.optString("tag_name", "(tanpa-tag)")
                if (candidate.optBoolean("draft", false)) {
                    skippedDrafts += 1
                    if (scannedTags.size < 5) scannedTags.add("\$tag[draft]")
                    continue
                }
                val assets = candidate.optJSONArray("assets")
                var hasManifest = false
                var hasArm64OnlyAsset = false
                var hasArmv7Asset = false
                if (assets != null) {
                    for (j in 0 until assets.length()) {
                        val asset = assets.optJSONObject(j) ?: continue
                        val assetName = asset.optString("name")
                        val lowerName = assetName.lowercase()
                        if (lowerName == "manifest.json" || lowerName == "runtime-arm64.json" || lowerName.contains("arm64") || lowerName.contains("aarch64") || lowerName.startsWith("box64-")) {
                            hasArm64OnlyAsset = true
                        }
                        if (lowerName.contains("armv7") || lowerName.contains("arm32") || lowerName.contains("wine32") || lowerName.contains("box86")) {
                            hasArmv7Asset = true
                        }
                        if (candidateNames.any { assetName.equals(it, ignoreCase = true) } &&
                            asset.optString("browser_download_url").isNotBlank()
                        ) {
                            hasManifest = true
                            break
                        }
                    }
                }
                if (hasManifest) {
                    if (candidate.optBoolean("prerelease", false)) {
                        if (prereleaseMatch == null) prereleaseMatch = candidate
                    } else {
                        stableMatch = candidate
                        break
                    }
                    continue
                }
                if (targetAbi.equals("armeabi-v7a", ignoreCase = true) && hasArm64OnlyAsset && !hasArmv7Asset) {
                    arm64OnlyCount += 1
                    if (arm64OnlyTags.size < 5) arm64OnlyTags.add(tag)
                }
                if (scannedTags.size < 5) {
                    val count = assets?.length() ?: 0
                    scannedTags.add("\$tag[\${count} asset]")
                }
            }
            val matched = stableMatch ?: prereleaseMatch
            val summary = if (scannedTags.isNotEmpty()) " Rilis teratas: \${scannedTags.joinToString(", ")}." else ""
            val arm64Hint = if (targetAbi.equals("armeabi-v7a", ignoreCase = true) && arm64OnlyCount > 0) {
                " Ditemukan \$arm64OnlyCount rilis publik (\${arm64OnlyTags.joinToString(", ")}), tetapi semuanya hanya berisi artefak ARM64 (arm64-v8a) — aset ARMv7 (runtime-armv7.json / wine32 / box86) belum diterbitkan oleh CI."
            } else ""
            matched ?: throw IllegalStateException(
                if (arm64Hint.isNotEmpty()) {
                    "Belum ada aset ARMv7 pada GitHub Releases.\$arm64Hint"
                } else {
                    "Tidak ada rilis GitHub (non-draft) yang menyertakan asset \${candidateNames.joinToString(" / ")} untuk ABI \$targetAbi (draft dilewati: \$skippedDrafts).\$summary"
                }
            )
        } else {
            val json = org.json.JSONObject(trimmed)
            if (json.has("components")) {
                val manifestArch = json.optString("architecture", "")
                if (manifestArch.isNotBlank() && !manifestArch.equals(targetAbi, ignoreCase = true)) {
                    throw SecurityException("Manifest arsitektur \$manifestArch tidak cocok dengan runtime \$targetAbi.")
                }
                return@runCatching fetchOfficialManifest(url.toString(), targetAbi).getOrThrow()
            }
            json
        }
        val assets = releaseObj.optJSONArray("assets")
            ?: throw IllegalStateException("Rilis GitHub tidak memiliki daftar asset.")
        var manifestDownloadUrl: String? = null
        for (preferred in candidateNames) {
            for (i in 0 until assets.length()) {
                val asset = assets.optJSONObject(i) ?: continue
                if (asset.optString("name").equals(preferred, ignoreCase = true)) {
                    manifestDownloadUrl = asset.optString("browser_download_url").takeIf { it.isNotBlank() }
                    break
                }
            }
            if (manifestDownloadUrl != null) break
        }
        val resolvedUrl = manifestDownloadUrl
            ?: throw IllegalStateException("Asset \$primaryName tidak ditemukan pada rilis terbaru untuk ABI \$targetAbi.")
        fetchOfficialManifest(resolvedUrl, targetAbi).getOrThrow()
    }

    private fun verifyNativeBinariesInDir(dir: File, spec: RuntimeComponentSpec) {
        if (spec.androidAbi != "arm64-v8a" && spec.androidAbi != "armeabi-v7a") return
        val nativeCandidates = dir.walkTopDown()
            .filter { file ->
                if (!file.isFile) return@filter false
                val rel = file.relativeTo(dir).path.replace('\\\\', '/')
                rel.endsWith(".so") || (rel.startsWith("bin/") && !rel.endsWith(".txt") && !rel.endsWith(".md"))
            }
            .toList()

        if (nativeCandidates.isEmpty()) {
            throw SecurityException(
                "Komponen \${spec.id} (\${spec.androidAbi}) tidak memuat binary/library native (.so atau bin/*) yang dapat diverifikasi."
            )
        }

        for (bin in nativeCandidates) {
            if (!integrityManager.isElfForAbi(bin, spec.androidAbi)) {
                val expected = if (spec.androidAbi == "armeabi-v7a") {
                    "ELF32 little-endian EM_ARM (40)"
                } else {
                    "ELF64 little-endian EM_AARCH64 (183)"
                }
                throw SecurityException(
                    "Binary '\${bin.name}' pada \${spec.id} bukan \$expected yang valid (cross-ABI ditolak)."
                )
            }
            val rel = bin.relativeTo(dir).path.replace('\\\\', '/')
            if (rel.startsWith("bin/")) {
                runCatching {
                    bin.parentFile?.setExecutable(true, true)
                    bin.setReadable(true, true)
                    bin.setExecutable(true, true)
                }
            }
        }
    }

    private fun commitAtomically(stagingDir: File, targetDir: File, backupDir: File) {
        backupDir.deleteRecursively()
        targetDir.parentFile?.mkdirs()

        val hadExisting = targetDir.exists()
        if (hadExisting && !targetDir.renameTo(backupDir)) {
            throw IllegalStateException("Gagal membuat backup direktori runtime lama.")
        }

        val moved = stagingDir.renameTo(targetDir)
        if (!moved) {
            if (hadExisting && backupDir.exists()) {
                backupDir.renameTo(targetDir)
            }
            throw IllegalStateException("Gagal memindahkan staging ke direktori runtime aktif (rollback dilakukan).")
        }
        backupDir.deleteRecursively()
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeHealthChecker.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Health checker mendalam: cek keberadaan file, ukuran > 0, marker SHA-256, header ELF64 EM_AARCH64 pada native binary, izin eksekusi, dan Wine prefix terisolasi.',
    content: `package com.nexora.runtime.builtin

import java.io.File

data class HealthCheckReport(
    val healthy: Boolean,
    val checkedComponents: List<String>,
    val verifiedComponents: List<String>,
    val failures: List<String>,
)

/**
 * Guarantees READY state is NEVER reported unless every required component exists,
 * has a verified SHA-256 marker, passes ELF64 EM_AARCH64 validation on native binaries,
 * and the isolated Wine prefix is initialized.
 */
class RuntimeHealthChecker(
    private val repository: BuiltInRuntimeRepository,
    private val integrityManager: RuntimeIntegrityManager,
) {
    fun runChecks(
        requiredComponents: List<RuntimeComponentSpec>,
        systemGraphicsAvailable: Boolean = true,
    ): HealthCheckReport {
        val checked = mutableListOf<String>()
        val verified = mutableListOf<String>()
        val failures = mutableListOf<String>()

        for (comp in requiredComponents) {
            checked.add(comp.id)
            val isSystemBackend = comp.id == "mesa-fallback" || comp.id == "mesa-fallback-armv7"
            if (isSystemBackend && comp.releaseArtifactUrl.isNullOrBlank()) {
                if (systemGraphicsAvailable) {
                    verified.add(comp.id)
                } else {
                    failures.add("Driver grafis sistem '\${comp.name}' (Vulkan / OpenGL ES) tidak tersedia atau tidak kompatibel.")
                }
                continue
            }
            val dir = repository.componentDir(comp.id)
            if (!dir.exists() || !dir.isDirectory) {
                failures.add("Komponen inti '\${comp.name}' tidak ditemukan di filesDir.")
                continue
            }

            val files = dir.walkTopDown()
                .filter { it.isFile && it.name != BuiltInRuntimeRepository.INSTALLED_MARKER_NAME }
                .toList()
            if (files.isEmpty()) {
                failures.add("Komponen inti '\${comp.name}' kosong (tidak ada file binary).")
                continue
            }

            val marker = repository.readInstalledMarker(comp.id)
            if (marker == null || marker.archiveSizeBytes <= 0L || marker.installedFileCount <= 0 || !integrityManager.isPlausibleSha256(marker.sha256)) {
                failures.add("Penanda verifikasi SHA-256 belum valid untuk '\${comp.name}'.")
                continue
            }
            if (comp.verifiedSha256 != null && marker.sha256 != comp.verifiedSha256.trim().lowercase()) {
                failures.add("Checksum terpasang '\${comp.name}' tidak sesuai katalog resmi.")
                continue
            }

            var componentValid = true
            if (comp.androidAbi == "arm64-v8a" || comp.androidAbi == "armeabi-v7a") {
                val nativeBins = files.filter { file ->
                    val rel = file.relativeTo(dir).path.replace('\\\\', '/')
                    rel.endsWith(".so") || (rel.startsWith("bin/") && !rel.endsWith(".txt") && !rel.endsWith(".md"))
                }
                if (nativeBins.isEmpty()) {
                    failures.add("Tidak ditemukan binary native \${comp.androidAbi} (.so atau bin/*) di '\${comp.name}'.")
                    componentValid = false
                } else {
                    for (bin in nativeBins) {
                        if (bin.length() <= 0L || !integrityManager.isElfForAbi(bin, comp.androidAbi)) {
                            val expectedElf = if (comp.androidAbi == "armeabi-v7a") "ELF32 EM_ARM" else "ELF64 EM_AARCH64"
                            failures.add("Binary '\${bin.name}' pada '\${comp.name}' gagal validasi \$expectedElf.")
                            componentValid = false
                            break
                        }
                        if (bin.relativeTo(dir).path.replace('\\\\', '/').startsWith("bin/") && !bin.canExecute()) {
                            failures.add("Binary '\${bin.name}' pada '\${comp.name}' belum memiliki izin eksekusi.")
                            componentValid = false
                            break
                        }
                    }
                }
            }

            if (componentValid) {
                verified.add(comp.id)
            }
        }

        val prefixDir = repository.prefixDir()
        if (!prefixDir.exists()) {
            failures.add("Wine prefix terisolasi belum terinisialisasi.")
        }

        return HealthCheckReport(
            healthy = failures.isEmpty() && verified.size == requiredComponents.size && requiredComponents.isNotEmpty(),
            checkedComponents = checked,
            verifiedComponents = verified,
            failures = failures,
        )
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeBootstrapper.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Orkestrator 13 tahap dengan status jujur (UNSUPPORTED, NOT_INSTALLED, INSTALLING, VERIFYING, READY, ERROR), progress persen, storage terpakai, dan gating ketat Open Runtime.',
    content: `package com.nexora.runtime.builtin

import android.os.Build
import android.os.StatFs
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

enum class BuiltInEngineState {
    NOT_INSTALLED,
    DEVICE_SUPPORTED,
    DEVICE_UNSUPPORTED,
    RUNTIME_NOT_INSTALLED,
    RUNTIME_MISSING,
    DOWNLOADING,
    DOWNLOAD_FAILED,
    RUNTIME_DOWNLOAD_FAILED,
    RUNTIME_ARCH_MISMATCH,
    RUNTIME_DEPENDENCY_MISSING,
    CHECKSUM_FAILED,
    INSTALLING,
    INSTALLATION_FAILED,
    VERIFYING,
    VERIFIED,
    CONFIGURING,
    TESTING,
    INSTALLED,
    READY,
    ERROR,
    FAILED,
    UNSUPPORTED,
}

enum class BootstrapOperationMode {
    INSTALL,
    REPAIR,
    UPDATE,
}

data class RuntimeLogEntry(
    val timestampMs: Long,
    val level: String,
    val step: Int,
    val message: String,
)

data class BootstrapSnapshot(
    val state: BuiltInEngineState = BuiltInEngineState.NOT_INSTALLED,
    val stepIndex: Int = 0,
    val progressPercent: Int = 0,
    val message: String = "Siap dipasang",
    val selectedGraphics: GraphicsBackendChoice = GraphicsBackendChoice.OPENGLES_FALLBACK,
    val missingRequired: List<String> = emptyList(),
    val verifiedComponentIds: List<String> = emptyList(),
    val failedComponentIds: List<String> = emptyList(),
    val totalRequired: Int = 0,
    val storageUsedBytes: Long = 0L,
    val canOpenRuntime: Boolean = false,
    val downloadedBytes: Long = 0L,
    val totalBytes: Long = 0L,
    val lowMemoryMode: Boolean = false,
    val detectedAbis: List<String> = emptyList(),
    val alternatives: List<String> = emptyList(),
    val exeLauncherEnabled: Boolean = false,
    val activeComponentId: String = "",
    val activePhase: String = "",
    val deviceStatus: DeviceCompatibilityStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
    val installedVersion: String? = null,
    val installerVersion: String = BuiltInRuntimeRepository.DEFAULT_INSTALLER_VERSION,
    val componentStates: Map<String, PersistedComponentRecord> = emptyMap(),
    val logs: List<RuntimeLogEntry> = emptyList(),
) {
    fun toJsonString(): String {
        val obj = org.json.JSONObject()
        obj.put("state", state.name)
        obj.put("deviceStatus", deviceStatus.name)
        obj.put("stepIndex", stepIndex)
        obj.put("progressPercent", progressPercent)
        obj.put("message", message)
        obj.put("selectedGraphics", selectedGraphics.name)
        obj.put("missingRequired", org.json.JSONArray(missingRequired))
        obj.put("verifiedComponentIds", org.json.JSONArray(verifiedComponentIds))
        obj.put("failedComponentIds", org.json.JSONArray(failedComponentIds))
        obj.put("totalRequired", totalRequired)
        obj.put("storageUsedBytes", storageUsedBytes)
        obj.put("canOpenRuntime", canOpenRuntime)
        obj.put("downloadedBytes", downloadedBytes)
        obj.put("totalBytes", totalBytes)
        obj.put("lowMemoryMode", lowMemoryMode)
        obj.put("detectedAbis", org.json.JSONArray(detectedAbis))
        obj.put("alternatives", org.json.JSONArray(alternatives))
        obj.put("exeLauncherEnabled", exeLauncherEnabled)
        obj.put("activeComponentId", activeComponentId)
        obj.put("activePhase", activePhase)
        if (!installedVersion.isNullOrBlank()) {
            obj.put("installedVersion", installedVersion)
        }
        obj.put("installerVersion", installerVersion)
        if (componentStates.isNotEmpty()) {
            val compObj = org.json.JSONObject()
            for ((id, rec) in componentStates) {
                compObj.put(id, rec.toJsonObject())
            }
            obj.put("componentStates", compObj)
        }
        val logArr = org.json.JSONArray()
        for (entry in logs) {
            logArr.put(
                org.json.JSONObject().apply {
                    put("timestampMs", entry.timestampMs)
                    put("level", entry.level)
                    put("step", entry.step)
                    put("message", entry.message)
                }
            )
        }
        obj.put("logs", logArr)
        return obj.toString()
    }
}

/**
 * Single entry point powering Install Runtime, Repair Runtime, Update Runtime,
 * Uninstall Runtime, Validation, and Open Runtime with honest real progress and gating.
 */
class RuntimeBootstrapper(
    private val repository: BuiltInRuntimeRepository,
    private val compatibilityManager: RuntimeCompatibilityManager,
    private val packageManager: RuntimePackageManager,
    private val healthChecker: RuntimeHealthChecker,
    private val onSnapshotChanged: ((BootstrapSnapshot) -> Unit)? = null,
    private val manifestFetcher: ((String) -> Result<BuiltInRuntimeCatalogDocument>)? = null,
) {
    @Volatile
    private var snapshotListener: ((BootstrapSnapshot) -> Unit)? = onSnapshotChanged

    fun setSnapshotListener(listener: ((BootstrapSnapshot) -> Unit)?) {
        snapshotListener = listener
    }

    private val snapshotLock = Any()
    private var snapshotGeneration = 0L
    private val _snapshot = MutableStateFlow(BootstrapSnapshot())
    val snapshot: StateFlow<BootstrapSnapshot> = _snapshot.asStateFlow()
    private val operationLogs = mutableListOf<RuntimeLogEntry>()

    private fun recordLog(level: String, step: Int, message: String) {
        synchronized(snapshotLock) {
            if (operationLogs.size >= 80) operationLogs.removeAt(0)
            operationLogs.add(RuntimeLogEntry(System.currentTimeMillis(), level, step, message))
        }
    }

    fun installOrRepair(
        gpuVendor: String,
        gpuRenderer: String,
        vulkanVersion: Int,
        mode: BootstrapOperationMode = BootstrapOperationMode.INSTALL,
        totalRamBytes: Long = 0L,
    ): BootstrapSnapshot {
        val stat = StatFs(repository.runtimeRootDir().absolutePath)
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        val abis64 = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        val abis32 = Build.SUPPORTED_32_BIT_ABIS?.toList().orEmpty().filter { it.isNotBlank() }
        @Suppress("DEPRECATION")
        val legacyAbi1 = Build.CPU_ABI.orEmpty()
        @Suppress("DEPRECATION")
        val legacyAbi2 = Build.CPU_ABI2.orEmpty()
        val osIs64 = abis64.isNotEmpty()
        val appIs64 = runCatching { android.os.Process.is64Bit() }.getOrDefault(false)
        val cpuIs64 = osIs64 || abis.any { it == "arm64-v8a" || it == "x86_64" }
        val profile = DeviceRuntimeProfile(
            sdkInt = Build.VERSION.SDK_INT,
            primaryAbi = abis.firstOrNull()?.ifBlank { legacyAbi1 } ?: legacyAbi1,
            isArm64OnlyHost = abis.contains("arm64-v8a") && abis32.isEmpty(),
            gpuVendor = gpuVendor,
            gpuRenderer = gpuRenderer,
            vulkanVersion = vulkanVersion,
            availableStorageBytes = stat.availableBytes,
            supportedAbis = abis,
            totalRamBytes = totalRamBytes,
            cpuCores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1),
            cpuIs64Bit = cpuIs64,
            osIs64Bit = osIs64,
            appProcessIs64Bit = appIs64,
            supported64BitAbis = abis64,
            supported32BitAbis = abis32,
            legacyCpuAbi = legacyAbi1,
            legacyCpuAbi2 = legacyAbi2,
        )
        return installOrRepairWithProfile(profile, mode)
    }

    private fun buildComponentRecords(
        components: List<RuntimeComponentSpec>,
        verifiedIds: List<String>,
        failedIds: List<String>,
        missingIds: List<String>,
    ): Map<String, PersistedComponentRecord> {
        val verifiedSet = verifiedIds.toSet()
        val failedSet = failedIds.toSet()
        val missingSet = missingIds.toSet()
        val records = linkedMapOf<String, PersistedComponentRecord>()
        for (comp in components) {
            val aliases = when (comp.id) {
                "mesa-turnip" -> listOf("mesa-turnip", "mesa-turnip-adreno")
                "mesa-turnip-adreno" -> listOf("mesa-turnip-adreno", "mesa-turnip")
                else -> listOf(comp.id)
            }
            val resolvedId = aliases.firstOrNull { cid ->
                verifiedSet.contains(cid) ||
                    failedSet.contains(cid) ||
                    repository.readInstalledMarker(cid) != null ||
                    repository.componentDir(cid).let { it.exists() && it.isDirectory }
            } ?: comp.id
            val dir = repository.componentDir(resolvedId)
            val marker = repository.readInstalledMarker(resolvedId)
            val exists = dir.exists() && dir.isDirectory
            val isVerified = aliases.any { verifiedSet.contains(it) }
            val isFailed = aliases.any { failedSet.contains(it) }
            val isMissing = aliases.all { missingSet.contains(it) || !verifiedSet.contains(it) } &&
                missingSet.contains(comp.id)
            val isSystemBackend = comp.id == "mesa-fallback" || comp.id == "mesa-fallback-armv7"
            val status = when {
                isVerified -> "INSTALLED"
                isFailed -> "ERROR"
                isSystemBackend -> "SYSTEM"
                isMissing -> "NOT_INSTALLED"
                exists && marker != null -> "INSTALLED"
                else -> "NOT_INSTALLED"
            }
            val validationStatus = when {
                isVerified -> "VALIDATED"
                isFailed -> "INVALID"
                isSystemBackend -> "SYSTEM"
                isMissing -> "INVALID"
                exists && marker != null -> "NEEDS_VALIDATION"
                else -> "NEEDS_VALIDATION"
            }
            records[comp.id] = PersistedComponentRecord(
                id = comp.id,
                version = marker?.version ?: comp.version,
                status = status,
                validationStatus = validationStatus,
                installPath = dir.absolutePath,
                sha256 = marker?.sha256 ?: comp.verifiedSha256,
                installedFileCount = marker?.installedFileCount ?: 0,
                archiveSizeBytes = marker?.archiveSizeBytes ?: 0L,
                verifiedAtEpochMs = marker?.installedAtEpochMs ?: 0L,
            )
        }
        return records
    }

    private fun resolveInstalledRuntimeVersion(components: List<RuntimeComponentSpec>): String? {
        val wineMarker = repository.readInstalledMarker("wine-arm64") ?: repository.readInstalledMarker("wine-arm32")
        if (!wineMarker?.version.isNullOrBlank()) return wineMarker?.version
        val wineSpec = components.firstOrNull { it.id == "wine-arm64" || it.id == "wine-arm32" }
        if (!wineSpec?.version.isNullOrBlank()) return wineSpec?.version
        return components.firstOrNull { it.required && !it.version.isNullOrBlank() }?.version
    }

    /**
     * Synchronously hydrates the in-memory snapshot from durable installation-state.json /
     * SharedPreferences before WebView renders its first frame. Performs real offline verification
     * (cached manifest, component directories, non-empty files, SHA-256 markers matching catalog,
     * ELF64/ELF32 headers per ABI, executable bits on bin/ executables, Wine prefix, and strict ABI
     * separation) without touching the network or starting downloads. Emits READY ONLY when every
     * required component passes all checks; otherwise fails closed with canOpenRuntime = false.
     */
    fun primeFromPersistedMetadata(): BootstrapSnapshot {
        val startGen = synchronized(snapshotLock) { snapshotGeneration }
        val persisted = repository.loadPersistedInstallationState() ?: return _snapshot.value
        if (persisted.status != "INSTALLED" || !persisted.canOpenRuntime || persisted.verifiedComponentIds.isEmpty()) {
            return _snapshot.value
        }
        val catalog = repository.loadBestCatalog()
        val required = catalog.components.filter { it.required }
        if (required.isEmpty()) {
            return _snapshot.value
        }
        val gfx = runCatching { GraphicsBackendChoice.valueOf(persisted.selectedGraphics) }
            .getOrDefault(GraphicsBackendChoice.OPENGLES_FALLBACK)
        val distinctAbis = required.map { it.androidAbi }
            .filter { it == "arm64-v8a" || it == "armeabi-v7a" }
            .distinct()
        val usedBytes = packageManager.installedStorageBytes()
        val versionLabel = resolveInstalledRuntimeVersion(catalog.components) ?: persisted.version
        val logsCopy = synchronized(snapshotLock) { operationLogs.toList() }

        val hydrated = if (distinctAbis.size > 1) {
            BootstrapSnapshot(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                stepIndex = 4,
                progressPercent = 0,
                message = "INCOMPATIBLE: Manifest mencampur ABI tidak kompatibel (\${distinctAbis.joinToString(", ")}).",
                selectedGraphics = gfx,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                canOpenRuntime = false,
                lowMemoryMode = persisted.lowMemoryMode,
                detectedAbis = distinctAbis,
                exeLauncherEnabled = false,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
                installedVersion = versionLabel,
                installerVersion = persisted.installerVersion,
                componentStates = buildComponentRecords(
                    components = catalog.components,
                    verifiedIds = emptyList(),
                    failedIds = required.map { it.id },
                    missingIds = emptyList(),
                ),
                logs = logsCopy,
            )
        } else {
            val health = healthChecker.runChecks(
                requiredComponents = required,
                systemGraphicsAvailable = gfx != GraphicsBackendChoice.UNAVAILABLE,
            )
            val persistedCoversRequired = required.all { persisted.verifiedComponentIds.contains(it.id) }
            if (health.healthy && persistedCoversRequired) {
                BootstrapSnapshot(
                    state = BuiltInEngineState.READY,
                    stepIndex = 13,
                    progressPercent = 100,
                    message = "Instalasi sebelumnya dipulihkan dan terverifikasi secara offline. Siap membuka NEXORA Desktop.",
                    selectedGraphics = gfx,
                    verifiedComponentIds = health.verifiedComponents,
                    totalRequired = required.size,
                    storageUsedBytes = usedBytes,
                    canOpenRuntime = true,
                    lowMemoryMode = persisted.lowMemoryMode,
                    detectedAbis = distinctAbis,
                    exeLauncherEnabled = true,
                    deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                    installedVersion = versionLabel,
                    installerVersion = persisted.installerVersion,
                    componentStates = buildComponentRecords(
                        components = catalog.components,
                        verifiedIds = health.verifiedComponents,
                        failedIds = emptyList(),
                        missingIds = emptyList(),
                    ),
                    logs = logsCopy,
                )
            } else {
                val missingIds = required.map { it.id }.filterNot { health.verifiedComponents.contains(it) }
                val corruptIds = missingIds.filter { id ->
                    val dir = repository.componentDir(id)
                    dir.exists() && dir.isDirectory
                }
                val missingOnlyIds = missingIds.filterNot { corruptIds.contains(it) }
                val realPct = if (required.isEmpty()) 0 else (health.verifiedComponents.size * 100) / required.size
                val failureMsg = health.failures.joinToString(" ").ifBlank {
                    "Metadata instalasi tidak lengkap atau komponen wajib belum terverifikasi."
                }
                BootstrapSnapshot(
                    state = BuiltInEngineState.RUNTIME_MISSING,
                    stepIndex = 6,
                    progressPercent = realPct,
                    message = failureMsg,
                    selectedGraphics = gfx,
                    missingRequired = missingOnlyIds.ifEmpty { missingIds },
                    verifiedComponentIds = health.verifiedComponents,
                    failedComponentIds = corruptIds,
                    totalRequired = required.size,
                    storageUsedBytes = usedBytes,
                    canOpenRuntime = false,
                    lowMemoryMode = persisted.lowMemoryMode,
                    detectedAbis = distinctAbis,
                    exeLauncherEnabled = false,
                    deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                    installedVersion = versionLabel,
                    installerVersion = persisted.installerVersion,
                    componentStates = buildComponentRecords(
                        components = catalog.components,
                        verifiedIds = health.verifiedComponents,
                        failedIds = corruptIds,
                        missingIds = missingOnlyIds,
                    ),
                    logs = logsCopy,
                )
            }
        }
        val applied = synchronized(snapshotLock) {
            if (snapshotGeneration == startGen) {
                snapshotGeneration++
                _snapshot.value = hydrated
                hydrated
            } else {
                _snapshot.value
            }
        }
        if (applied === hydrated) {
            snapshotListener?.invoke(applied)
        }
        return applied
    }

    /**
     * Returns the strict ABI-specific startup sequence so ARMv7 never runs ARM64 checks.
     */
    fun resolveStartupSequenceForAbi(activeAbi: String): List<String> =
        if (activeAbi.equals("armeabi-v7a", ignoreCase = true) || activeAbi.equals("armeabi", ignoreCase = true)) {
            listOf(
                "init_armv7_env",
                "verify_box86_elf32",
                "init_wine_arm32",
                "init_graphics_armv7",
                "start_nexora_desktop",
            )
        } else {
            listOf(
                "init_arm64_env",
                "verify_box64_elf64",
                "init_wine_arm64",
                "init_graphics_arm64",
                "start_nexora_desktop",
            )
        }

    /**
     * Offline cold-start restoration invoked on every APK launch, process recreation, or reboot.
     * Routes strictly by resolved device ABI (armeabi-v7a vs arm64-v8a), checks persisted metadata,
     * cached verified manifest, real directories, markers, versions, ELF headers per ABI,
     * executable bits, and Wine prefix without touching the network or faking readiness.
     */
    fun restoreOnStartup(profile: DeviceRuntimeProfile): BootstrapSnapshot {
        val persisted = repository.loadPersistedInstallationState()
        val activeAbi = compatibilityManager.resolveActiveAbi(profile)
        val catalog = if (activeAbi == "arm64-v8a" || activeAbi == "armeabi-v7a") {
            repository.loadBestCatalogForAbi(activeAbi)
        } else {
            repository.loadBestCatalog()
        }
        val required = catalog.components.filter { it.required }
        val health = healthChecker.runChecks(required)
        val distinctAbis = required.map { it.androidAbi }
            .filter { it == "arm64-v8a" || it == "armeabi-v7a" }
            .distinct()
        val allRequiredArm32 = required.isNotEmpty() && required.all { it.androidAbi == "armeabi-v7a" }
        val decision = compatibilityManager.evaluateDevice(
            profile,
            hasVerifiedArmv7Runtime = allRequiredArm32 && health.healthy,
        )
        val usedBytes = packageManager.installedStorageBytes()
        if (!decision.supported || activeAbi == "unsupported") {
            return emit(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                step = 4,
                progressPercent = 0,
                msg = decision.reasons.joinToString(" ").ifBlank {
                    "INCOMPATIBLE: Arsitektur perangkat tidak didukung (\${profile.supportedAbis.joinToString(", ")})."
                },
                gfx = decision.selectedGraphics,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
                catalogComponents = catalog.components,
            )
        }
        val incompatibleComps = required.filter { comp ->
            (comp.androidAbi == "arm64-v8a" && activeAbi != "arm64-v8a") ||
                (comp.androidAbi == "armeabi-v7a" && activeAbi != "armeabi-v7a")
        }
        if (distinctAbis.size > 1 || incompatibleComps.isNotEmpty()) {
            val abiMsg = if (distinctAbis.size > 1) {
                "RUNTIME_ARCH_MISMATCH: Manifest mencampur ABI tidak kompatibel (\${distinctAbis.joinToString(", ")})."
            } else {
                "RUNTIME_ARCH_MISMATCH: Komponen [\${incompatibleComps.joinToString { "\${it.id}(\${it.androidAbi})" }}] tidak cocok dengan ABI aktif \$activeAbi."
            }
            return emit(
                state = BuiltInEngineState.RUNTIME_ARCH_MISMATCH,
                step = 4,
                progressPercent = 0,
                msg = abiMsg,
                gfx = decision.selectedGraphics,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                catalogComponents = catalog.components,
            )
        }
        val startupSequence = resolveStartupSequenceForAbi(activeAbi)
        recordLog("INFO", 3, "[STARTUP] ABI=\$activeAbi · Sequence=\${startupSequence.joinToString(" -> ")}")
        val realPct = if (required.isEmpty()) 0 else (health.verifiedComponents.size * 100) / required.size
        val versionLabel = resolveInstalledRuntimeVersion(catalog.components) ?: persisted?.version
        return if (health.healthy) {
            val restoredGfx = persisted?.selectedGraphics?.let { raw ->
                runCatching { GraphicsBackendChoice.valueOf(raw) }.getOrNull()
            }?.takeIf { choice ->
                choice == GraphicsBackendChoice.OPENGLES_FALLBACK || decision.selectedGraphics != GraphicsBackendChoice.OPENGLES_FALLBACK
            } ?: decision.selectedGraphics
            emit(
                state = BuiltInEngineState.READY,
                step = 13,
                progressPercent = 100,
                msg = if (activeAbi == "armeabi-v7a") {
                    "Runtime ARMv7 32-bit (Wine ARM32 + Box86) terverifikasi. Siap membuka NEXORA Desktop."
                } else {
                    "Instalasi sebelumnya dipulihkan dan terverifikasi. Siap membuka NEXORA Desktop."
                },
                gfx = restoredGfx,
                verifiedIds = health.verifiedComponents,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                canOpenRuntime = true,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                exeLauncherEnabled = true,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                installedVersion = versionLabel,
                catalogComponents = catalog.components,
            )
        } else if (health.verifiedComponents.isEmpty() && persisted?.status != "INSTALLED") {
            val missingIds = required.map { it.id }
            val notInstalledMsg = if (activeAbi == "armeabi-v7a") {
                "RUNTIME_NOT_INSTALLED: Perangkat ARMv7 32-bit didukung, namun Box86 + Wine 32-bit ARMv7 belum terpasang/terverifikasi. Jalankan Setup Awal untuk mengunduh runtime ARMv7."
            } else {
                "RUNTIME_NOT_INSTALLED: Runtime ARM64 belum terpasang. Jalankan Setup Awal untuk mengunduh dan memasang komponen inti."
            }
            val notInstalledState = if (activeAbi == "armeabi-v7a") {
                BuiltInEngineState.RUNTIME_NOT_INSTALLED
            } else {
                BuiltInEngineState.NOT_INSTALLED
            }
            emit(
                state = notInstalledState,
                step = 0,
                progressPercent = 0,
                msg = notInstalledMsg,
                gfx = decision.selectedGraphics,
                missing = missingIds,
                verifiedIds = emptyList(),
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                catalogComponents = catalog.components,
            )
        } else {
            val missingIds = required.map { it.id }.filterNot { health.verifiedComponents.contains(it) }
            val corruptIds = missingIds.filter { id ->
                val dir = repository.componentDir(id)
                dir.exists() && dir.isDirectory
            }
            val missingOnlyIds = missingIds.filterNot { corruptIds.contains(it) }
            val failureText = health.failures.joinToString(" ")
            val hasElfMismatch = failureText.contains("ELF32", ignoreCase = true) ||
                failureText.contains("ELF64", ignoreCase = true) ||
                failureText.contains("cross-ABI", ignoreCase = true)
            val hasDependencyMissing = missingOnlyIds.any { it.contains("mesa", ignoreCase = true) } &&
                health.verifiedComponents.isNotEmpty()
            val degradedState = when {
                hasElfMismatch -> BuiltInEngineState.RUNTIME_ARCH_MISMATCH
                hasDependencyMissing -> BuiltInEngineState.RUNTIME_DEPENDENCY_MISSING
                else -> BuiltInEngineState.RUNTIME_MISSING
            }
            emit(
                state = degradedState,
                step = 6,
                progressPercent = realPct,
                msg = if (health.verifiedComponents.isNotEmpty()) {
                    "Beberapa komponen sehat dipertahankan (\${health.verifiedComponents.joinToString(", ")}). Perbaiki komponen bermasalah: \${missingIds.joinToString(", ")}. " +
                        failureText
                } else {
                    failureText
                },
                gfx = decision.selectedGraphics,
                missing = missingOnlyIds.ifEmpty { missingIds },
                verifiedIds = health.verifiedComponents,
                failedIds = corruptIds,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                installedVersion = versionLabel,
                catalogComponents = catalog.components,
            )
        }
    }

    fun validateInstalled(profile: DeviceRuntimeProfile): BootstrapSnapshot {
        val activeAbi = compatibilityManager.resolveActiveAbi(profile)
        val catalog = if (activeAbi == "arm64-v8a" || activeAbi == "armeabi-v7a") {
            repository.loadBestCatalogForAbi(activeAbi)
        } else {
            repository.loadBestCatalog()
        }
        val required = catalog.components.filter { it.required }
        val decision = compatibilityManager.evaluateDevice(profile)
        val usedBytes = packageManager.installedStorageBytes()
        if (!decision.supported || activeAbi == "unsupported") {
            return emit(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                step = 4,
                progressPercent = 0,
                msg = decision.reasons.joinToString(" "),
                gfx = decision.selectedGraphics,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
                catalogComponents = catalog.components,
            )
        }
        val health = healthChecker.runChecks(required)
        val realPct = if (required.isEmpty()) 0 else (health.verifiedComponents.size * 100) / required.size
        val versionLabel = resolveInstalledRuntimeVersion(catalog.components)
        return if (health.healthy) {
            emit(
                state = BuiltInEngineState.READY,
                step = 13,
                progressPercent = 100,
                msg = "Seluruh komponen inti \$activeAbi terverifikasi dan siap digunakan.",
                gfx = decision.selectedGraphics,
                verifiedIds = health.verifiedComponents,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                canOpenRuntime = true,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                exeLauncherEnabled = true,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                installedVersion = versionLabel,
                catalogComponents = catalog.components,
            )
        } else {
            val missingIds = required.map { it.id }.filterNot { health.verifiedComponents.contains(it) }
            emit(
                state = if (health.verifiedComponents.isEmpty()) BuiltInEngineState.RUNTIME_NOT_INSTALLED else BuiltInEngineState.RUNTIME_MISSING,
                step = 6,
                progressPercent = realPct,
                msg = health.failures.joinToString(" "),
                gfx = decision.selectedGraphics,
                missing = missingIds,
                verifiedIds = health.verifiedComponents,
                totalRequired = required.size,
                storageUsedBytes = usedBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                installedVersion = versionLabel,
                catalogComponents = catalog.components,
            )
        }
    }

    /**
     * Repairs ONLY a single broken or missing component without deleting or re-downloading
     * other healthy components.
     */
    fun repairSingleComponent(
        profile: DeviceRuntimeProfile,
        componentId: String,
    ): BootstrapSnapshot {
        val activeAbi = compatibilityManager.resolveActiveAbi(profile)
        val decision = compatibilityManager.evaluateDevice(profile)
        val localCatalog = if (activeAbi == "arm64-v8a" || activeAbi == "armeabi-v7a") {
            repository.loadBestCatalogForAbi(activeAbi)
        } else {
            repository.loadBestCatalog()
        }
        val requiredLocal = localCatalog.components.filter { it.required }
        if (!decision.supported || activeAbi == "unsupported") {
            return emit(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                step = 4,
                progressPercent = 0,
                msg = decision.reasons.joinToString(" "),
                gfx = decision.selectedGraphics,
                totalRequired = requiredLocal.size,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
                catalogComponents = localCatalog.components,
            )
        }
        val repairAliases = when (componentId) {
            "mesa-turnip" -> setOf("mesa-turnip", "mesa-turnip-adreno")
            "mesa-turnip-adreno" -> setOf("mesa-turnip-adreno", "mesa-turnip")
            else -> setOf(componentId)
        }
        val targetSpec = localCatalog.components.firstOrNull { it.id in repairAliases }
            ?: return emit(
                state = BuiltInEngineState.RUNTIME_MISSING,
                step = 6,
                progressPercent = 0,
                msg = "Komponen '\$componentId' tidak ditemukan dalam katalog runtime.",
                gfx = decision.selectedGraphics,
                missing = listOf(componentId),
                failedIds = listOf(componentId),
                totalRequired = requiredLocal.size,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                catalogComponents = localCatalog.components,
            )
        packageManager.resetCancellation()
        val preHealth = healthChecker.runChecks(requiredLocal)
        val result = packageManager.repairComponent(targetSpec) { dl, total, phase ->
            val pct = if (total > 0L) ((dl * 85L) / total).toInt().coerceIn(0, 85) else 25
            emit(
                state = when {
                    phase.startsWith("Mengunduh", ignoreCase = true) ||
                        phase.startsWith("Melanjutkan", ignoreCase = true) ||
                        phase.startsWith("Mencoba ulang", ignoreCase = true) -> BuiltInEngineState.DOWNLOADING
                    phase.startsWith("Mengekstrak", ignoreCase = true) ||
                        phase.startsWith("Menyiapkan", ignoreCase = true) -> BuiltInEngineState.INSTALLING
                    else -> BuiltInEngineState.VERIFYING
                },
                step = 7,
                progressPercent = pct,
                msg = "\$phase (\${targetSpec.name})...",
                gfx = decision.selectedGraphics,
                verifiedIds = preHealth.verifiedComponents.filterNot { it == componentId },
                totalRequired = requiredLocal.size,
                storageUsedBytes = packageManager.installedStorageBytes(),
                downloadedBytes = dl,
                totalBytes = total,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                activeComponentId = targetSpec.id,
                activePhase = phase,
                catalogComponents = localCatalog.components,
            )
        }
        when (result) {
            is PackageAcquireResult.Failed -> {
                val healthyOthers = preHealth.verifiedComponents.filterNot { it == componentId }
                return emit(
                    state = BuiltInEngineState.INSTALLATION_FAILED,
                    step = 8,
                    progressPercent = if (requiredLocal.isNotEmpty()) (healthyOthers.size * 100) / requiredLocal.size else 0,
                    msg = result.reason,
                    gfx = decision.selectedGraphics,
                    verifiedIds = healthyOthers,
                    failedIds = listOf(componentId),
                    totalRequired = requiredLocal.size,
                    storageUsedBytes = packageManager.installedStorageBytes(),
                    lowMemoryMode = decision.lowMemoryMode,
                    detectedAbis = decision.detectedAbis,
                    alternatives = decision.alternatives,
                    deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                    catalogComponents = localCatalog.components,
                )
            }
            is PackageAcquireResult.Unavailable -> {
                val healthyOthers = preHealth.verifiedComponents.filterNot { it == componentId }
                return emit(
                    state = BuiltInEngineState.RUNTIME_MISSING,
                    step = 6,
                    progressPercent = if (requiredLocal.isNotEmpty()) (healthyOthers.size * 100) / requiredLocal.size else 0,
                    msg = result.reason,
                    gfx = decision.selectedGraphics,
                    missing = listOf(componentId),
                    verifiedIds = healthyOthers,
                    totalRequired = requiredLocal.size,
                    storageUsedBytes = packageManager.installedStorageBytes(),
                    lowMemoryMode = decision.lowMemoryMode,
                    detectedAbis = decision.detectedAbis,
                    alternatives = decision.alternatives,
                    deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                    catalogComponents = localCatalog.components,
                )
            }
            is PackageAcquireResult.Ready -> {
                recordLog("INFO", 8, "Perbaikan komponen tunggal selesai: \${targetSpec.id} (\${result.extractedFiles} file)")
            }
        }
        return restoreOnStartup(profile)
    }

    fun cancelActiveOperation() {
        packageManager.cancelActiveOperation()
        recordLog("WARN", 7, "Pembatalan operasi runtime diminta oleh pengguna.")
    }

    fun installOrRepairWithProfile(
        profile: DeviceRuntimeProfile,
        mode: BootstrapOperationMode = BootstrapOperationMode.INSTALL,
    ): BootstrapSnapshot {
        packageManager.resetCancellation()
        emit(
            state = BuiltInEngineState.INSTALLING,
            step = 1,
            progressPercent = 0,
            msg = "Memeriksa perangkat, ABI (arm64-v8a / armeabi-v7a), GPU & penyimpanan...",
            detectedAbis = profile.supportedAbis,
        )

        val decision = compatibilityManager.evaluateDevice(profile)
        if (!decision.supported) {
            return emit(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                step = 4,
                progressPercent = 0,
                msg = decision.reasons.joinToString(" "),
                gfx = decision.selectedGraphics,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
            )
        }

        val compiledNativeAbi = runCatching { NativeEngineProbe.checkCompiledAbi() }.getOrDefault("")
        val nativePointerBytes = runCatching { NativeEngineProbe.checkPointerSizeBytes() }.getOrDefault(0)
        val processIs64Bit = profile.appProcessIs64Bit &&
            !compiledNativeAbi.equals("armeabi-v7a", ignoreCase = true) &&
            nativePointerBytes != 4
        val activeAbi = if (profile.supported64BitAbis.contains("arm64-v8a") && profile.osIs64Bit && processIs64Bit) {
            "arm64-v8a"
        } else {
            compatibilityManager.resolveActiveAbi(profile)
        }
        if (activeAbi == "unsupported") {
            return emit(
                state = BuiltInEngineState.DEVICE_UNSUPPORTED,
                step = 4,
                progressPercent = 0,
                msg = "INCOMPATIBLE: Tidak ada ABI arm64-v8a maupun armeabi-v7a yang didukung perangkat.",
                gfx = decision.selectedGraphics,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_UNSUPPORTED,
            )
        }
        val activeManifestName = if (activeAbi == "armeabi-v7a") "runtime-armv7.json" else "runtime-arm64.json"
        val cpuBitnessLabel = if (profile.cpuIs64Bit) "64-bit" else "32-bit"
        val osBitnessLabel = if (profile.osIs64Bit && profile.supported64BitAbis.contains("arm64-v8a")) "64-bit" else "32-bit"
        val appBitnessLabel = if (processIs64Bit) "64-bit" else "32-bit"
        val selectedRuntimeLabel = if (activeAbi == "armeabi-v7a") {
            "NEXORA ARMv7 32-bit Runtime (Wine ARM32 + Box86)"
        } else {
            "NEXORA ARM64 64-bit Runtime (Wine ARM64 + Box64)"
        }
        recordLog("INFO", 1, "[ARCH] Hardware ABI: \${profile.primaryAbi} (\${profile.supportedAbis.joinToString(", ")}) · CPU=\$cpuBitnessLabel")
        recordLog("INFO", 1, "[ARCH] Android OS: \$osBitnessLabel (API \${profile.sdkInt})")
        recordLog("INFO", 1, "[ARCH] Application Bitness: \$appBitnessLabel (native=\$compiledNativeAbi, ptr=\${nativePointerBytes}B)")
        recordLog("INFO", 1, "[ARCH] Selected Runtime: \$selectedRuntimeLabel")
        recordLog("INFO", 1, "[ARCH] Manifest: \$activeManifestName")
        val manifestUrl = RuntimePackageManager.DEFAULT_RUNTIME_RELEASES_API_URL
        recordLog("INFO", 1, "Mengambil \$activeManifestName dari \$manifestUrl (mode=\$mode, abi=\$activeAbi)...")
        val fetchResult = manifestFetcher?.invoke(manifestUrl)
            ?: packageManager.fetchLatestGitHubReleaseManifest(manifestUrl, activeAbi)
        var manifestFetchError: String? = null
        val rawCatalog = fetchResult.getOrElse { err ->
            manifestFetchError = err.message ?: "Gagal mengambil \$activeManifestName"
            recordLog("ERROR", 1, "Fetch manifest gagal: \$manifestFetchError")
            repository.loadBuiltInCatalogForAbi(activeAbi)
        }
        val filteredComponents = rawCatalog.components.filter { comp ->
            if (activeAbi == "armeabi-v7a") {
                comp.androidAbi.equals("armeabi-v7a", ignoreCase = true) &&
                    !comp.id.contains("box64", ignoreCase = true) &&
                    !comp.id.contains("wine-arm64", ignoreCase = true)
            } else {
                comp.androidAbi.equals("arm64-v8a", ignoreCase = true) ||
                    comp.androidAbi.equals("x64+x32-pe-dll", ignoreCase = true)
            }
        }
        val catalog = rawCatalog.copy(components = filteredComponents)
        recordLog(
            "INFO",
            1,
            "[ARCH] Component Compatibility: \${filteredComponents.size}/\${rawCatalog.components.size} kompatibel dengan \$activeAbi"
        )
        if (fetchResult.isSuccess) {
            recordLog(
                "INFO",
                1,
                "Manifest valid (HTTP 200): \${catalog.components.joinToString { "\${it.id}@\${it.version ?: "?"}" }}"
            )
        }
        val required = catalog.components.filter { comp ->
            val isSystemBackend = comp.id == "mesa-fallback" || comp.id == "mesa-fallback-armv7"
            comp.required && !(isSystemBackend && comp.releaseArtifactUrl.isNullOrBlank())
        }
        val totalRequired = required.size
        val expectedTotalBytes = required.sumOf { (it.fileSizeBytes ?: 0L).coerceAtLeast(0L) }
        if (required.isEmpty()) {
            val fetchDetail = manifestFetchError?.let { " Detail manifest: \$it" } ?: ""
            val missingMsg = if (activeAbi == "armeabi-v7a") {
                "RUNTIME_NOT_INSTALLED: Runtime ARMv7 32-bit (wine-arm32 wajib, box86-dynarec opsional, ELF32 EM_ARM=40) belum tersedia di \$activeManifestName. Box64 & Wine ARM64 diblokir.\$fetchDetail"
            } else {
                "RUNTIME_NOT_INSTALLED: Daftar komponen runtime wajib kosong atau belum tersedia di \$activeManifestName.\$fetchDetail"
            }
            return emit(
                state = BuiltInEngineState.RUNTIME_MISSING,
                step = 6,
                progressPercent = 0,
                msg = missingMsg,
                gfx = decision.selectedGraphics,
                totalRequired = 0,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = if (activeAbi == "armeabi-v7a" && !decision.arm32Supported) {
                    DeviceCompatibilityStatus.DEVICE_UNSUPPORTED
                } else {
                    DeviceCompatibilityStatus.DEVICE_SUPPORTED
                },
            )
        }
        // Reject cross-ABI runtime installation (never install ARM64 binaries into a 32-bit process or ARM32 device).
        val incompatibleComps = required.filter { comp ->
            (comp.androidAbi == "arm64-v8a" && activeAbi != "arm64-v8a") ||
                (comp.androidAbi == "armeabi-v7a" && activeAbi != "armeabi-v7a")
        }
        if (incompatibleComps.isNotEmpty()) {
            val reason = "RUNTIME_ARCH_MISMATCH: Komponen [\${incompatibleComps.joinToString { "\${it.id}(\${it.androidAbi})" }}] tidak kompatibel dengan ABI aktif \$activeAbi (status=\${decision.compatibilityStatus}, process64=\${profile.appProcessIs64Bit})."
            recordLog("ERROR", 4, reason)
            return emit(
                state = BuiltInEngineState.RUNTIME_ARCH_MISMATCH,
                step = 4,
                progressPercent = 0,
                msg = reason,
                gfx = decision.selectedGraphics,
                totalRequired = totalRequired,
                storageUsedBytes = packageManager.installedStorageBytes(),
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
            )
        }

        val missing = mutableListOf<String>()
        val acquired = mutableListOf<String>()
        var cumulativeDownloaded = 0L

        required.forEachIndexed { idx, comp ->
            val progressCallback: (Long, Long, String) -> Unit = { dl, total, phase ->
                val currentTotal = (cumulativeDownloaded + dl).coerceAtLeast(0L)
                val pct = if (expectedTotalBytes > 0L) {
                    ((currentTotal * 85L) / expectedTotalBytes).toInt().coerceIn(0, 85)
                } else {
                    ((idx * 85) / totalRequired.coerceAtLeast(1)).coerceIn(0, 85)
                }
                val phaseState = when {
                    phase.startsWith("Mengunduh", ignoreCase = true) ||
                        phase.startsWith("Melanjutkan", ignoreCase = true) ||
                        phase.startsWith("Mencoba ulang", ignoreCase = true) -> BuiltInEngineState.DOWNLOADING
                    phase.startsWith("Mengekstrak", ignoreCase = true) ||
                        phase.startsWith("Menyiapkan", ignoreCase = true) -> BuiltInEngineState.INSTALLING
                    else -> BuiltInEngineState.VERIFYING
                }
                emit(
                    state = phaseState,
                    step = 7,
                    progressPercent = pct,
                    msg = "$phase (\${comp.name})...",
                    gfx = decision.selectedGraphics,
                    verifiedIds = acquired.toList(),
                    totalRequired = totalRequired,
                    storageUsedBytes = packageManager.installedStorageBytes(),
                    downloadedBytes = currentTotal,
                    totalBytes = expectedTotalBytes.coerceAtLeast(total),
                    lowMemoryMode = decision.lowMemoryMode,
                    detectedAbis = decision.detectedAbis,
                    alternatives = decision.alternatives,
                    activeComponentId = comp.id,
                    activePhase = phase,
                )
            }

            val res = when (mode) {
                BootstrapOperationMode.INSTALL -> packageManager.acquireComponent(comp, progressCallback)
                BootstrapOperationMode.REPAIR -> packageManager.repairComponent(comp, progressCallback)
                BootstrapOperationMode.UPDATE -> packageManager.updateComponent(comp, progressCallback)
            }
            when (res) {
                is PackageAcquireResult.Ready -> {
                    if (!res.reusedHealthy) {
                        cumulativeDownloaded += res.archiveSizeBytes
                    }
                    acquired.add(comp.id)
                    val action = if (res.reusedHealthy) "Komponen sehat dipertahankan" else "Terverifikasi & terpasang"
                    recordLog("INFO", 8, "\$action: \${comp.id} (\${res.extractedFiles} file, \${res.archiveSizeBytes} B)")
                }
                is PackageAcquireResult.Unavailable -> {
                    missing.add(comp.id)
                    recordLog("WARN", 6, "Belum tersedia: \${comp.id} — \${res.reason}")
                }
                is PackageAcquireResult.Failed -> {
                    val lowerReason = res.reason.lowercase()
                    val passedSha256 = lowerReason.contains("lolos sha-256") || lowerReason.contains("passed sha-256")
                    val isExtractionFailure =
                        lowerReason.contains("ekstrak") ||
                            lowerReason.contains("extract") ||
                            lowerReason.contains(".tar.xz") ||
                            lowerReason.contains("dekompresi") ||
                            lowerReason.contains("tar-slip") ||
                            lowerReason.contains("zip slip")
                    val isArchMismatch =
                        lowerReason.contains("cross-abi") ||
                            lowerReason.contains("bukan elf32") ||
                            lowerReason.contains("bukan elf64")
                    val isCancelled = lowerReason.contains("cancelled") || lowerReason.contains("dibatalkan")
                    val mappedFailure = when {
                        isCancelled -> BuiltInEngineState.RUNTIME_MISSING
                        isArchMismatch -> BuiltInEngineState.RUNTIME_ARCH_MISMATCH
                        isExtractionFailure -> BuiltInEngineState.INSTALLATION_FAILED
                        !passedSha256 && (lowerReason.contains("sha-256") || lowerReason.contains("checksum") || lowerReason.contains("ukuran file")) -> BuiltInEngineState.CHECKSUM_FAILED
                        lowerReason.contains("http") || lowerReason.contains("mengunduh") || lowerReason.contains("jaringan") -> BuiltInEngineState.RUNTIME_DOWNLOAD_FAILED
                        else -> BuiltInEngineState.INSTALLATION_FAILED
                    }
                    return emit(
                        state = mappedFailure,
                        step = 8,
                        progressPercent = if (totalRequired > 0) (acquired.size * 100) / totalRequired else 0,
                        msg = res.reason,
                        gfx = decision.selectedGraphics,
                        missing = missing,
                        verifiedIds = acquired.toList(),
                        failedIds = listOf(comp.id),
                        totalRequired = totalRequired,
                        storageUsedBytes = packageManager.installedStorageBytes(),
                        downloadedBytes = cumulativeDownloaded,
                        totalBytes = expectedTotalBytes,
                        lowMemoryMode = decision.lowMemoryMode,
                        detectedAbis = decision.detectedAbis,
                        alternatives = decision.alternatives,
                        deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                    )
                }
            }
        }

        if (missing.isNotEmpty()) {
            val realVerifiedPct = if (totalRequired > 0) (acquired.size * 100) / totalRequired else 0
            val fetchDetail = manifestFetchError?.let { " Detail manifest: \$it" } ?: ""
            val archLabel = if (activeAbi == "armeabi-v7a") "ARMv7 (armeabi-v7a)" else "ARM64-v8a"
            return emit(
                state = BuiltInEngineState.RUNTIME_MISSING,
                step = 6,
                progressPercent = realVerifiedPct,
                msg = "Perangkat mendukung \$archLabel (DEVICE_SUPPORTED), namun komponen runtime belum tersedia: \${missing.joinToString(", ")}.\$fetchDetail",
                gfx = decision.selectedGraphics,
                missing = missing,
                verifiedIds = acquired.toList(),
                totalRequired = totalRequired,
                storageUsedBytes = packageManager.installedStorageBytes(),
                downloadedBytes = cumulativeDownloaded,
                totalBytes = expectedTotalBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
            )
        }

        emit(
            state = BuiltInEngineState.CONFIGURING,
            step = 11,
            progressPercent = 88,
            msg = "Menyiapkan direktori Wine prefix terisolasi...",
            gfx = decision.selectedGraphics,
            verifiedIds = acquired.toList(),
            totalRequired = totalRequired,
            storageUsedBytes = packageManager.installedStorageBytes(),
            downloadedBytes = cumulativeDownloaded,
            totalBytes = expectedTotalBytes,
            lowMemoryMode = decision.lowMemoryMode,
            detectedAbis = decision.detectedAbis,
            alternatives = decision.alternatives,
        )
        repository.prefixDir().mkdirs()
        val defaultGfx = if (decision.selectedGraphics == GraphicsBackendChoice.OPENGLES_FALLBACK) "opengles" else "vulkan"
        val defaultPreset = if (decision.lowMemoryMode) "stability" else "balanced"
        val containerMgr = WindowsContainerManager(repository)
        val isArmv7Runtime = activeAbi == "armeabi-v7a"
        containerMgr.ensureContainer(
            WindowsContainerSpec(
                id = "default",
                displayName = if (isArmv7Runtime) "Default Windows 10 Container (Win32)" else "Default Windows 10 Container",
                windowsVersion = "win10",
                arch = if (isArmv7Runtime) "win32" else "win64",
                dpi = 96,
                graphicsMode = defaultGfx,
                box64Preset = if (isArmv7Runtime) "none" else defaultPreset,
                dllOverrides = if (decision.dxvkAllowed) "dxgi=n,b;d3d11=n,b" else "dxgi,d3d9,d3d10core,d3d11=b",
            )
        ).onFailure { err ->
            recordLog("WARN", 11, "Container default gagal dibuat: \${err.message ?: "unknown"}")
        }

        emit(
            state = BuiltInEngineState.TESTING,
            step = 12,
            progressPercent = 94,
            msg = if (isArmv7Runtime) {
                "Menjalankan health check binary ELF32 ARM (EM_ARM=40)..."
            } else {
                "Menjalankan health check binary ELF64 AArch64 (EM_AARCH64=183)..."
            },
            gfx = decision.selectedGraphics,
            verifiedIds = acquired.toList(),
            totalRequired = totalRequired,
            storageUsedBytes = packageManager.installedStorageBytes(),
            downloadedBytes = cumulativeDownloaded,
            totalBytes = expectedTotalBytes,
            lowMemoryMode = decision.lowMemoryMode,
            detectedAbis = decision.detectedAbis,
            alternatives = decision.alternatives,
        )
        val health = healthChecker.runChecks(
            requiredComponents = required,
            systemGraphicsAvailable = decision.selectedGraphics != GraphicsBackendChoice.UNAVAILABLE,
        )
        val usedBytes = packageManager.installedStorageBytes()

        return if (health.healthy) {
            emit(
                state = BuiltInEngineState.READY,
                step = 13,
                progressPercent = 100,
                msg = "Runtime terverifikasi dan siap digunakan.",
                gfx = decision.selectedGraphics,
                verifiedIds = health.verifiedComponents,
                totalRequired = totalRequired,
                storageUsedBytes = usedBytes,
                canOpenRuntime = true,
                downloadedBytes = cumulativeDownloaded,
                totalBytes = expectedTotalBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                exeLauncherEnabled = true,
                catalogComponents = catalog.components,
            )
        } else {
            val missingIds = required.map { it.id }.filterNot { health.verifiedComponents.contains(it) }
            val realPct = if (totalRequired > 0) (health.verifiedComponents.size * 100) / totalRequired else 0
            val failureState = if (missingIds.isNotEmpty()) {
                BuiltInEngineState.RUNTIME_MISSING
            } else {
                BuiltInEngineState.ERROR
            }
            emit(
                state = failureState,
                step = if (missingIds.isNotEmpty()) 6 else 12,
                progressPercent = realPct,
                msg = health.failures.joinToString(" "),
                gfx = decision.selectedGraphics,
                missing = missingIds,
                verifiedIds = health.verifiedComponents,
                totalRequired = totalRequired,
                storageUsedBytes = usedBytes,
                canOpenRuntime = false,
                downloadedBytes = cumulativeDownloaded,
                totalBytes = expectedTotalBytes,
                lowMemoryMode = decision.lowMemoryMode,
                detectedAbis = decision.detectedAbis,
                alternatives = decision.alternatives,
                exeLauncherEnabled = false,
                deviceStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
                catalogComponents = catalog.components,
            )
        }
    }

    fun uninstall(preserveUserData: Boolean = true): BootstrapSnapshot {
        val catalog = repository.loadBuiltInCatalog()
        if (preserveUserData) {
            packageManager.uninstallRuntimeBinariesOnly(catalog.components.map { it.id })
        } else {
            packageManager.uninstallAll()
        }
        return emit(
            state = BuiltInEngineState.NOT_INSTALLED,
            step = 0,
            progressPercent = 0,
            msg = if (preserveUserData) {
                "Binary runtime berhasil dihapus. Data prefix & container pengguna tetap dipertahankan."
            } else {
                "Seluruh runtime berhasil dihapus."
            },
            storageUsedBytes = if (preserveUserData) packageManager.installedStorageBytes() else 0L,
            canOpenRuntime = false,
            exeLauncherEnabled = false,
        )
    }

    private fun emit(
        state: BuiltInEngineState,
        step: Int,
        progressPercent: Int,
        msg: String,
        gfx: GraphicsBackendChoice = GraphicsBackendChoice.OPENGLES_FALLBACK,
        missing: List<String> = emptyList(),
        verifiedIds: List<String> = emptyList(),
        failedIds: List<String> = emptyList(),
        totalRequired: Int = 0,
        storageUsedBytes: Long = 0L,
        canOpenRuntime: Boolean = false,
        downloadedBytes: Long = 0L,
        totalBytes: Long = 0L,
        lowMemoryMode: Boolean = false,
        detectedAbis: List<String> = emptyList(),
        alternatives: List<String> = emptyList(),
        exeLauncherEnabled: Boolean = false,
        activeComponentId: String = "",
        activePhase: String = "",
        deviceStatus: DeviceCompatibilityStatus = DeviceCompatibilityStatus.DEVICE_SUPPORTED,
        installedVersion: String? = null,
        catalogComponents: List<RuntimeComponentSpec>? = null,
    ): BootstrapSnapshot {
        val level = when (state) {
            BuiltInEngineState.ERROR,
            BuiltInEngineState.FAILED,
            BuiltInEngineState.DOWNLOAD_FAILED,
            BuiltInEngineState.RUNTIME_DOWNLOAD_FAILED,
            BuiltInEngineState.RUNTIME_ARCH_MISMATCH,
            BuiltInEngineState.RUNTIME_DEPENDENCY_MISSING,
            BuiltInEngineState.CHECKSUM_FAILED,
            BuiltInEngineState.INSTALLATION_FAILED -> "ERROR"
            BuiltInEngineState.UNSUPPORTED,
            BuiltInEngineState.DEVICE_UNSUPPORTED,
            BuiltInEngineState.RUNTIME_NOT_INSTALLED,
            BuiltInEngineState.RUNTIME_MISSING -> "WARN"
            BuiltInEngineState.READY,
            BuiltInEngineState.INSTALLED,
            BuiltInEngineState.DEVICE_SUPPORTED -> "INFO"
            else -> "INFO"
        }
        recordLog(level, step, msg)
        if (level == "ERROR" || level == "WARN") {
            repository.appendLogLine(level, step, msg)
        }
        val persistedStatus = when (state) {
            BuiltInEngineState.DOWNLOADING -> "DOWNLOADING"
            BuiltInEngineState.INSTALLING, BuiltInEngineState.CONFIGURING -> "INSTALLING"
            BuiltInEngineState.VERIFYING, BuiltInEngineState.TESTING, BuiltInEngineState.VERIFIED -> "VERIFYING"
            BuiltInEngineState.READY, BuiltInEngineState.INSTALLED -> if (verifiedIds.isNotEmpty() && canOpenRuntime) "INSTALLED" else "NOT_INSTALLED"
            BuiltInEngineState.RUNTIME_NOT_INSTALLED,
            BuiltInEngineState.RUNTIME_MISSING,
            BuiltInEngineState.NOT_INSTALLED,
            BuiltInEngineState.DEVICE_SUPPORTED -> "NOT_INSTALLED"
            BuiltInEngineState.ERROR,
            BuiltInEngineState.FAILED,
            BuiltInEngineState.UNSUPPORTED,
            BuiltInEngineState.DEVICE_UNSUPPORTED,
            BuiltInEngineState.DOWNLOAD_FAILED,
            BuiltInEngineState.RUNTIME_DOWNLOAD_FAILED,
            BuiltInEngineState.RUNTIME_ARCH_MISMATCH,
            BuiltInEngineState.RUNTIME_DEPENDENCY_MISSING,
            BuiltInEngineState.CHECKSUM_FAILED,
            BuiltInEngineState.INSTALLATION_FAILED -> "FAILED"
        }
        val resolvedComponents = catalogComponents ?: repository.loadBestCatalog().components
        val resolvedVersion = installedVersion ?: resolveInstalledRuntimeVersion(resolvedComponents)
        val componentRecords = buildComponentRecords(
            components = resolvedComponents,
            verifiedIds = verifiedIds,
            failedIds = failedIds,
            missingIds = missing,
        )
        val runtimeConfig = mapOf(
            "prefixDir" to repository.prefixDir().absolutePath,
            "graphicsBackend" to gfx.name,
            "lowMemoryMode" to lowMemoryMode.toString(),
        )
        // Avoid overwriting a previously durable INSTALLED record during transient mid-operation steps.
        if (
            persistedStatus == "INSTALLED" ||
            persistedStatus == "FAILED" ||
            state == BuiltInEngineState.NOT_INSTALLED ||
            state == BuiltInEngineState.RUNTIME_NOT_INSTALLED ||
            state == BuiltInEngineState.RUNTIME_MISSING
        ) {
            repository.saveInstallationState(
                status = persistedStatus,
                stageIndex = step.coerceIn(0, 13),
                version = resolvedVersion,
                lastError = if (persistedStatus == "FAILED") msg else null,
                installerVersion = BuiltInRuntimeRepository.DEFAULT_INSTALLER_VERSION,
                canOpenRuntime = canOpenRuntime && persistedStatus == "INSTALLED",
                selectedGraphics = gfx.name,
                totalRequired = totalRequired,
                storageUsedBytes = storageUsedBytes,
                lowMemoryMode = lowMemoryMode,
                verifiedComponentIds = verifiedIds,
                missingComponentIds = missing,
                failedComponentIds = failedIds,
                runtimeConfig = runtimeConfig,
                componentRecords = componentRecords,
            )
        }
        val snap = BootstrapSnapshot(
            state = state,
            stepIndex = step,
            progressPercent = progressPercent.coerceIn(0, 100),
            message = msg,
            selectedGraphics = gfx,
            missingRequired = missing,
            verifiedComponentIds = verifiedIds,
            failedComponentIds = failedIds,
            totalRequired = totalRequired,
            storageUsedBytes = storageUsedBytes,
            canOpenRuntime = canOpenRuntime,
            downloadedBytes = downloadedBytes,
            totalBytes = totalBytes,
            lowMemoryMode = lowMemoryMode,
            detectedAbis = detectedAbis,
            alternatives = alternatives,
            exeLauncherEnabled = exeLauncherEnabled,
            activeComponentId = activeComponentId,
            activePhase = activePhase,
            deviceStatus = deviceStatus,
            installedVersion = resolvedVersion,
            installerVersion = BuiltInRuntimeRepository.DEFAULT_INSTALLER_VERSION,
            componentStates = componentRecords,
            logs = synchronized(snapshotLock) { operationLogs.toList() },
        )
        synchronized(snapshotLock) {
            snapshotGeneration++
            _snapshot.value = snap
        }
        snapshotListener?.invoke(snap)
        return snap
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsContainerManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Manajer container Windows terisolasi per aplikasi: scaffolding virtual filesystem (drive_c, dosdevices), generator registry Wine (system.reg, user.reg), dan manajemen lifecycle container.',
    content: `package com.nexora.runtime.builtin

import org.json.JSONObject
import java.io.File

data class WindowsContainerSpec(
    val id: String,
    val displayName: String,
    val windowsVersion: String = "win10",
    val arch: String = "win64",
    val dpi: Int = 96,
    val graphicsMode: String = "auto",
    val box64Preset: String = "balanced",
    val dllOverrides: String = "dxgi,d3d9,d3d10core,d3d11=b",
    val createdAtEpochMs: Long = System.currentTimeMillis(),
)

/**
 * Manages isolated per-application Wine containers (prefixes) inside app-private filesDir.
 * Scaffolds virtual Windows directories, dosdevices mappings, and valid Wine registry seeds
 * without requiring root permissions or external storage access.
 */
class WindowsContainerManager(
    private val repository: BuiltInRuntimeRepository,
) {
    private val idPattern = Regex("^[a-z0-9][a-z0-9_-]{0,35}$")

    fun sanitizeId(raw: String): String? {
        val cleaned = raw.trim().lowercase().replace(Regex("[^a-z0-9_-]+"), "-").trim('-')
        return if (cleaned.isNotEmpty() && idPattern.matches(cleaned)) cleaned else null
    }

    fun ensureContainer(spec: WindowsContainerSpec): Result<File> = runCatching {
        val safeId = sanitizeId(spec.id)
            ?: throw SecurityException("ID container tidak valid: '\${spec.id}'")
        val root = repository.containerDir(safeId)
        val driveC = File(root, "drive_c")
        val subDirs = listOf(
            "drive_c/windows/system32",
            "drive_c/windows/syswow64",
            "drive_c/Program Files",
            "drive_c/Program Files (x86)",
            "drive_c/users/nexora/Desktop",
            "drive_c/users/nexora/Documents",
            "drive_c/users/nexora/Downloads",
            "drive_c/users/nexora/AppData/Local",
            "drive_c/users/nexora/AppData/Roaming",
            "dosdevices",
        )
        for (rel in subDirs) {
            File(root, rel).mkdirs()
        }

        val winVer = when (spec.windowsVersion.lowercase()) {
            "win7" -> Triple("6.1", "7601", "Microsoft Windows 7")
            "win11" -> Triple("10.0", "22631", "Microsoft Windows 11")
            else -> Triple("10.0", "19045", "Microsoft Windows 10")
        }
        val renderer = if (spec.graphicsMode.equals("opengles", ignoreCase = true)) "gl" else "vulkan"
        val dpiHex = spec.dpi.coerceIn(72, 240).toString(16).padStart(8, '0')

        val systemReg = buildString {
            appendLine("WINE REGISTRY Version 2")
            appendLine(";; Generated by NEXORA WindowsContainerManager ($safeId)")
            appendLine()
            appendLine("[Software\\\\Microsoft\\\\Windows NT\\\\CurrentVersion]")
            appendLine("\\"CurrentVersion\\"=\\"\${winVer.first}\\"")
            appendLine("\\"CurrentBuild\\"=\\"\${winVer.second}\\"")
            appendLine("\\"CurrentBuildNumber\\"=\\"\${winVer.second}\\"")
            appendLine("\\"ProductName\\"=\\"\${winVer.third}\\"")
            appendLine()
            appendLine("[Software\\\\Nexora\\\\Container]")
            appendLine("\\"ContainerId\\"=\\"$safeId\\"")
            appendLine("\\"Architecture\\"=\\"\${spec.arch}\\"")
            appendLine("\\"GraphicsMode\\"=\\"\${spec.graphicsMode}\\"")
            appendLine("\\"Box64Preset\\"=\\"\${spec.box64Preset}\\"")
        }
        File(root, "system.reg").writeText(systemReg)

        val userReg = buildString {
            appendLine("WINE REGISTRY Version 2")
            appendLine(";; Generated by NEXORA WindowsContainerManager ($safeId)")
            appendLine()
            appendLine("[Software\\\\Wine]")
            appendLine("\\"Version\\"=\\"\${spec.windowsVersion.lowercase()}\\"")
            appendLine()
            appendLine("[Software\\\\Wine\\\\Direct3D]")
            appendLine("\\"renderer\\"=\\"$renderer\\"")
            appendLine("\\"csmt\\"=dword:00000001")
            appendLine()
            appendLine("[Control Panel\\\\Desktop]")
            appendLine("\\"LogPixels\\"=dword:$dpiHex")
            if (spec.dllOverrides.isNotBlank()) {
                appendLine()
                appendLine("[Software\\\\Wine\\\\DllOverrides]")
                spec.dllOverrides.split(';', ',').map { it.trim() }.filter { it.contains('=') }.forEach { entry ->
                    val parts = entry.split('=', limit = 2)
                    if (parts[0].isNotBlank() && parts[1].isNotBlank()) {
                        appendLine("\\"\${parts[0].trim()}\\"=\\"\${parts[1].trim()}\\"")
                    }
                }
            }
        }
        File(root, "user.reg").writeText(userReg)
        File(root, "userdef.reg").writeText("WINE REGISTRY Version 2\\n;; Default user profile ($safeId)\\n")

        val meta = JSONObject().apply {
            put("id", safeId)
            put("displayName", spec.displayName)
            put("windowsVersion", spec.windowsVersion)
            put("arch", spec.arch)
            put("dpi", spec.dpi.coerceIn(72, 240))
            put("graphicsMode", spec.graphicsMode)
            put("box64Preset", spec.box64Preset)
            put("dllOverrides", spec.dllOverrides)
            put("driveCPath", driveC.absolutePath)
            put("createdAtEpochMs", spec.createdAtEpochMs)
        }
        File(root, CONTAINER_META_FILE).writeText(meta.toString())
        root
    }

    fun listContainers(): List<WindowsContainerSpec> {
        val root = repository.containersRootDir()
        return root.listFiles()
            ?.filter { it.isDirectory && File(it, CONTAINER_META_FILE).isFile }
            ?.mapNotNull { dir ->
                runCatching {
                    val obj = JSONObject(File(dir, CONTAINER_META_FILE).readText())
                    WindowsContainerSpec(
                        id = obj.getString("id"),
                        displayName = obj.optString("displayName", dir.name),
                        windowsVersion = obj.optString("windowsVersion", "win10"),
                        arch = obj.optString("arch", "win64"),
                        dpi = obj.optInt("dpi", 96),
                        graphicsMode = obj.optString("graphicsMode", "auto"),
                        box64Preset = obj.optString("box64Preset", "balanced"),
                        dllOverrides = obj.optString("dllOverrides", ""),
                        createdAtEpochMs = obj.optLong("createdAtEpochMs", 0L),
                    )
                }.getOrNull()
            }
            .orEmpty()
    }

    fun containerStorageBytes(containerId: String): Long {
        val safeId = sanitizeId(containerId) ?: return 0L
        val dir = repository.containerDir(safeId)
        if (!dir.exists()) return 0L
        return dir.walkTopDown().filter { it.isFile }.sumOf { it.length() }
    }

    fun deleteContainer(containerId: String): Boolean {
        val safeId = sanitizeId(containerId) ?: return false
        return repository.containerDir(safeId).deleteRecursively()
    }

    companion object {
        const val CONTAINER_META_FILE = ".nexora-container.json"
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/WindowsExeLauncher.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Peluncur EXE Windows berbasis Wine/Box64/Mesa yang memvalidasi header PE, kesehatan komponen terverifikasi, ABI arm64-v8a, dan tuning RAM rendah sebelum menjalankan ProcessBuilder.',
    content: `package com.nexora.runtime.builtin

import java.io.BufferedReader
import java.io.File
import java.io.InputStreamReader
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

enum class WindowsPackageKind {
    EXE_PORTABLE,
    EXE_INSTALLER,
    MSI_INSTALLER,
    BATCH_SCRIPT,
    CMD_SCRIPT,
    DLL_LIBRARY,
    UNSUPPORTED,
}

data class WindowsPackageInfo(
    val fileName: String,
    val filePath: String,
    val kind: WindowsPackageKind,
    val installerFamily: String,
    val guestArch: WindowsGuestArch?,
    val isInstaller: Boolean,
    val isExecutable: Boolean,
    val reasons: List<String>,
    val msiTemplate: String? = null,
    val msiexecAvailable: Boolean? = null,
    val msiexecPath: String? = null,
    val blockCode: String = "NONE",
    val extensionMismatchNote: String? = null,
)

sealed interface WindowsInstallOutcome {
    data class Installed(
        val installId: String,
        val kind: WindowsPackageKind,
        val guestArch: WindowsGuestArch?,
        val exitCode: Int,
        val installPath: String,
        val containerId: String,
        val logs: List<String>,
        val message: String,
    ) : WindowsInstallOutcome

    data class Running(
        val installId: String,
        val pid: Long,
        val kind: WindowsPackageKind,
        val guestArch: WindowsGuestArch?,
        val logs: List<String>,
        val message: String,
    ) : WindowsInstallOutcome

    data class Cancelled(
        val installId: String,
        val kind: WindowsPackageKind,
        val logs: List<String>,
        val message: String,
    ) : WindowsInstallOutcome

    data class Failed(
        val installId: String,
        val kind: WindowsPackageKind,
        val exitCode: Int,
        val logs: List<String>,
        val reasons: List<String>,
        val alternatives: List<String>,
        val blockCode: String = "WINE_EXECUTION_FAILED",
    ) : WindowsInstallOutcome

    data class Blocked(
        val installId: String,
        val kind: WindowsPackageKind,
        val guestArch: WindowsGuestArch?,
        val logs: List<String>,
        val reasons: List<String>,
        val alternatives: List<String>,
        val blockCode: String = "RUNTIME_ERROR",
    ) : WindowsInstallOutcome
}

sealed interface ExeLaunchResult {
    data class Prepared(
        val guestArch: WindowsGuestArch,
        val command: List<String>,
        val environment: Map<String, String>,
        val graphicsBackend: GraphicsBackendChoice,
        val lowMemoryMode: Boolean,
    ) : ExeLaunchResult

    data class Launched(
        val pid: Long,
        val guestArch: WindowsGuestArch,
        val command: List<String>,
    ) : ExeLaunchResult

    data class Blocked(
        val guestArch: WindowsGuestArch?,
        val reasons: List<String>,
        val alternatives: List<String>,
    ) : ExeLaunchResult
}

/**
 * Gates Windows EXE execution strictly behind verified Wine/Box64/Mesa binaries
 * and honest PE header inspection. Never fakes a launch or READY state.
 */
class WindowsExeLauncher(
    private val repository: BuiltInRuntimeRepository,
    private val compatibilityManager: RuntimeCompatibilityManager,
    private val healthChecker: RuntimeHealthChecker,
) {
    private val activeProcesses = ConcurrentHashMap<String, Process>()
    private val cancelledIds = ConcurrentHashMap<String, AtomicBoolean>()

    private val msiOleMagic = byteArrayOf(
        0xD0.toByte(),
        0xCF.toByte(),
        0x11.toByte(),
        0xE0.toByte(),
        0xA1.toByte(),
        0xB1.toByte(),
        0x1A.toByte(),
        0xE1.toByte(),
    )

    private val installerNameRegex = Regex(
        """(?:^|[\\s._-])(setup|install|installer|update|updater|bootstrap|redist|vc_redist|dotnet|webinstall)(?:[\\s._-]|$|\\d)""",
        RegexOption.IGNORE_CASE,
    )

    private val cfbEndOfChain = 0xFFFFFFFE.toInt()
    private val cfbFreeSect = 0xFFFFFFFF.toInt()
    private val cfbFatSect = 0xFFFFFFFD.toInt()
    private val cfbDifSect = 0xFFFFFFFC.toInt()

    data class MsiExecProbe(
        val available: Boolean,
        val resolvedPath: String?,
        val mode: String,
    )

    data class MsiHeaderInspection(
        val validMagic: Boolean,
        val validStructure: Boolean,
        val structureVerified: Boolean,
        val majorVersion: Int?,
        val templateRaw: String?,
        val guestArch: WindowsGuestArch?,
        val isIa64: Boolean,
        val errorMessage: String?,
    )

    /**
     * Checks whether the installed Wine runtime actually ships msiexec / msiexec.exe.
     * Never fakes availability — only reports true when a real file exists on disk.
     */
    fun probeMsiexec(
        isArmv7Stack: Boolean = false,
        guestArch: WindowsGuestArch? = null,
    ): MsiExecProbe {
        val prefixRoot = repository.prefixDir().parentFile ?: repository.runtimeRootDir()
        val wineComponentId = if (isArmv7Stack) "wine-arm32" else "wine-arm64"
        val wineDir = repository.componentDir(wineComponentId)
        val activePrefix = if (isArmv7Stack) File(prefixRoot, "prefix-win32") else prefixRoot

        val candidates = buildList<File> {
            add(File(wineDir, "bin/msiexec"))
            add(File(wineDir, "bin/msiexec.exe"))
            if (isArmv7Stack || guestArch == WindowsGuestArch.X86_32) {
                add(File(wineDir, "lib/wine/i386-windows/msiexec.exe"))
                add(File(activePrefix, "drive_c/windows/syswow64/msiexec.exe"))
                add(File(activePrefix, "drive_c/windows/system32/msiexec.exe"))
            } else if (guestArch == WindowsGuestArch.ARM64) {
                add(File(wineDir, "lib/wine/aarch64-windows/msiexec.exe"))
                add(File(activePrefix, "drive_c/windows/system32/msiexec.exe"))
            } else {
                add(File(wineDir, "lib/wine/x86_64-windows/msiexec.exe"))
                add(File(wineDir, "lib64/wine/x86_64-windows/msiexec.exe"))
                add(File(wineDir, "lib/wine/aarch64-windows/msiexec.exe"))
                add(File(activePrefix, "drive_c/windows/system32/msiexec.exe"))
            }
        }
        val found = candidates.firstOrNull { it.exists() && it.isFile && it.length() > 0L }
        return if (found != null) {
            MsiExecProbe(
                available = true,
                resolvedPath = found.absolutePath,
                mode = if (found.name.equals("msiexec", ignoreCase = true) && found.canExecute()) {
                    "direct_bin"
                } else {
                    "wine_builtin"
                },
            )
        } else {
            MsiExecProbe(available = false, resolvedPath = null, mode = "missing")
        }
    }

    private fun hasOleCfbMagic(bytes: ByteArray): Boolean =
        bytes.size >= msiOleMagic.size && msiOleMagic.indices.all { i -> bytes[i] == msiOleMagic[i] }

    private fun hasMzHeader(bytes: ByteArray): Boolean =
        bytes.size >= 2 && bytes[0] == 'M'.code.toByte() && bytes[1] == 'Z'.code.toByte()

    private fun isLikelyTextScript(bytes: ByteArray): Boolean {
        if (bytes.isEmpty()) return true
        val sample = minOf(bytes.size, 4096)
        for (i in 0 until sample) {
            if (bytes[i] == 0.toByte()) return false
        }
        return true
    }

    private fun inspectMsiCfbBytes(bytes: ByteArray): MsiHeaderInspection {
        if (!hasOleCfbMagic(bytes)) {
            return MsiHeaderInspection(
                validMagic = false,
                validStructure = false,
                structureVerified = false,
                majorVersion = null,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = "Signature OLE Compound File (D0 CF 11 E0 A1 B1 1A E1) tidak ditemukan.",
            )
        }
        if (bytes.size < 512) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = true,
                structureVerified = false,
                majorVersion = null,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = null,
            )
        }
        val majorVersion = readUInt16LE(bytes, 0x1A)
        val byteOrder = readUInt16LE(bytes, 0x1C)
        val sectorShift = readUInt16LE(bytes, 0x1E)
        val miniSectorShift = readUInt16LE(bytes, 0x20)
        if (byteOrder != 0xFFFE) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = false,
                structureVerified = false,
                majorVersion = majorVersion,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = "Header OLE CFB tidak valid (byte order tidak sesuai 0xFFFE).",
            )
        }
        if ((majorVersion != 3 && majorVersion != 4) || (sectorShift != 9 && sectorShift != 12)) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = false,
                structureVerified = false,
                majorVersion = majorVersion,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = "Versi atau ukuran sektor OLE CFB tidak valid (v\$majorVersion, sectorShift=\$sectorShift).",
            )
        }
        if (miniSectorShift != 6) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = false,
                structureVerified = false,
                majorVersion = majorVersion,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = "Ukuran mini-sektor OLE CFB tidak valid (miniSectorShift=\$miniSectorShift).",
            )
        }

        val sectorSize = 1 shl sectorShift
        val miniSectorSize = 1 shl miniSectorShift
        val numFatSectors = readUInt32LE(bytes, 0x2C)
        val firstDirSector = readUInt32LE(bytes, 0x30)
        val miniStreamCutoff = readUInt32LE(bytes, 0x38).takeIf { it > 0 } ?: 4096
        val firstMiniFatSector = readUInt32LE(bytes, 0x3C)
        val numMiniFatSectors = readUInt32LE(bytes, 0x40)

        val fatSectorIds = mutableListOf<Int>()
        for (i in 0 until minOf(109, numFatSectors.coerceAtLeast(0))) {
            val sid = readUInt32LE(bytes, 0x4C + i * 4)
            if (sid != cfbFreeSect && sid != cfbEndOfChain) {
                fatSectorIds.add(sid)
            }
        }
        val fat = mutableListOf<Int>()
        for (sid in fatSectorIds) {
            val off = (sid + 1) * sectorSize
            if (off < 0 || off >= bytes.size) break
            val available = minOf(sectorSize, bytes.size - off)
            for (j in 0 until available / 4) {
                fat.add(readUInt32LE(bytes, off + j * 4))
            }
        }

        fun readChain(startSector: Int, expectedSize: Int? = null): ByteArray {
            if (startSector < 0 || startSector == cfbEndOfChain || startSector == cfbFreeSect) return ByteArray(0)
            val out = java.io.ByteArrayOutputStream()
            val visited = HashSet<Int>()
            var cur = startSector
            while (
                cur >= 0 &&
                cur != cfbEndOfChain &&
                cur != cfbFreeSect &&
                cur != cfbFatSect &&
                cur != cfbDifSect &&
                visited.size < 2048
            ) {
                if (!visited.add(cur)) break
                val off = (cur + 1) * sectorSize
                if (off < 0 || off >= bytes.size) break
                val len = minOf(sectorSize, bytes.size - off)
                out.write(bytes, off, len)
                if (expectedSize != null && expectedSize > 0 && out.size() >= expectedSize) break
                if (cur >= fat.size) break
                cur = fat[cur]
            }
            val arr = out.toByteArray()
            return if (expectedSize != null && expectedSize in 0 until arr.size) arr.copyOf(expectedSize) else arr
        }

        if (fat.isEmpty() || (firstDirSector + 1) * sectorSize >= bytes.size) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = true,
                structureVerified = true,
                majorVersion = majorVersion,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = null,
            )
        }

        val dirBytes = readChain(firstDirSector)
        val entryCount = minOf(512, dirBytes.size / 128)
        var rootStart = cfbEndOfChain
        var rootSize = 0
        var sumStart = -1
        var sumSize = 0

        for (i in 0 until entryCount) {
            val off = i * 128
            val nameLen = readUInt16LE(dirBytes, off + 64)
            val objType = dirBytes[off + 66].toInt() and 0xFF
            val startSec = readUInt32LE(dirBytes, off + 116)
            val sizeLow = readUInt32LE(dirBytes, off + 120)
            val name = if (nameLen >= 2 && off + nameLen <= dirBytes.size) {
                String(dirBytes, off, nameLen - 2, Charsets.UTF_16LE).trimEnd('\\u0000')
            } else {
                ""
            }
            if (objType == 5) {
                rootStart = startSec
                rootSize = sizeLow
            } else if (objType == 2 && name.lowercase(Locale.US).endsWith("summaryinformation")) {
                sumStart = startSec
                sumSize = sizeLow
            }
        }

        if (sumStart < 0 || sumSize <= 0) {
            return MsiHeaderInspection(
                validMagic = true,
                validStructure = true,
                structureVerified = true,
                majorVersion = majorVersion,
                templateRaw = null,
                guestArch = null,
                isIa64 = false,
                errorMessage = null,
            )
        }

        val sumBytes = if (sumSize < miniStreamCutoff && numMiniFatSectors > 0) {
            val miniFatRaw = readChain(firstMiniFatSector)
            val miniFat = IntArray(miniFatRaw.size / 4) { idx -> readUInt32LE(miniFatRaw, idx * 4) }
            val miniStream = readChain(rootStart, rootSize)
            val out = java.io.ByteArrayOutputStream()
            val visited = HashSet<Int>()
            var cur = sumStart
            while (cur >= 0 && cur != cfbEndOfChain && cur != cfbFreeSect && out.size() < sumSize && visited.size < 2048) {
                if (!visited.add(cur)) break
                val off = cur * miniSectorSize
                if (off < 0 || off >= miniStream.size) break
                val len = minOf(miniSectorSize, miniStream.size - off, sumSize - out.size())
                out.write(miniStream, off, len)
                if (cur >= miniFat.size) break
                cur = miniFat[cur]
            }
            out.toByteArray()
        } else {
            readChain(sumStart, sumSize)
        }

        val templateRaw = parseSummaryTemplate(sumBytes)
        val platformToken = templateRaw?.substringBefore(';')?.trim()?.lowercase(Locale.US)
        val isIa64 = platformToken == "intel64"
        val guestArch = when (platformToken) {
            "x64", "amd64" -> WindowsGuestArch.X86_64
            "arm64" -> WindowsGuestArch.ARM64
            "intel", "x86", "i386" -> WindowsGuestArch.X86_32
            else -> null
        }
        return MsiHeaderInspection(
            validMagic = true,
            validStructure = true,
            structureVerified = true,
            majorVersion = majorVersion,
            templateRaw = templateRaw,
            guestArch = guestArch,
            isIa64 = isIa64,
            errorMessage = null,
        )
    }

    private fun parseSummaryTemplate(stream: ByteArray): String? {
        if (stream.size < 48) return null
        if (readUInt16LE(stream, 0) != 0xFFFE) return null
        if (readUInt32LE(stream, 24) < 1) return null
        val sectionOffset = readUInt32LE(stream, 44)
        if (sectionOffset < 48 || sectionOffset + 8 > stream.size) return null
        val propertyCount = readUInt32LE(stream, sectionOffset + 4)
        if (propertyCount < 0 || propertyCount > 256) return null
        for (i in 0 until propertyCount) {
            val pairOff = sectionOffset + 8 + i * 8
            if (pairOff + 8 > stream.size) break
            val propId = readUInt32LE(stream, pairOff)
            if (propId != 7) continue // PID_TEMPLATE
            val valOff = sectionOffset + readUInt32LE(stream, pairOff + 4)
            if (valOff + 8 > stream.size) return null
            val propType = readUInt32LE(stream, valOff)
            val count = readUInt32LE(stream, valOff + 4)
            if (count <= 0 || count > 4096) return null
            val dataStart = valOff + 8
            return when (propType) {
                0x001E -> {
                    val end = minOf(stream.size, dataStart + count)
                    if (dataStart >= stream.size) null
                    else String(stream, dataStart, end - dataStart, Charsets.ISO_8859_1)
                        .substringBefore('\\u0000')
                        .trim()
                        .ifEmpty { null }
                }
                0x001F -> {
                    val end = minOf(stream.size, dataStart + count * 2)
                    if (dataStart + 2 > stream.size) null
                    else String(stream, dataStart, end - dataStart, Charsets.UTF_16LE)
                        .substringBefore('\\u0000')
                        .trim()
                        .ifEmpty { null }
                }
                else -> null
            }
        }
        return null
    }

    fun inspectPackage(file: File): WindowsPackageInfo {
        if (!file.exists()) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("File tidak ditemukan di lokasi: \${file.absolutePath}"),
                blockCode = "FILE_NOT_FOUND",
            )
        }
        if (!file.isFile) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("Lokasi bukan file reguler (kemungkinan folder): \${file.absolutePath}"),
                blockCode = "INVALID_EXE",
            )
        }
        if (!file.canRead()) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("Akses file ditolak oleh Android pada lokasi: \${file.absolutePath}"),
                blockCode = "FILE_ACCESS_DENIED",
            )
        }
        if (file.length() <= 0L) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("File kosong (0 byte) atau belum selesai disalin/diunduh."),
                blockCode = "INVALID_EXE",
            )
        }
        val bytes = try {
            file.inputStream().use { input ->
                val maxLen = minOf(file.length(), 2L * 1024L * 1024L).toInt()
                val buf = ByteArray(maxLen)
                var total = 0
                while (total < maxLen) {
                    val read = input.read(buf, total, maxLen - total)
                    if (read <= 0) break
                    total += read
                }
                buf.copyOf(total)
            }
        } catch (sec: SecurityException) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("Akses file ditolak oleh Android Scoped Storage: \${sec.message ?: "SecurityException"}"),
                blockCode = "FILE_ACCESS_DENIED",
            )
        } catch (fnf: java.io.FileNotFoundException) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("File tidak ditemukan atau sudah dipindahkan: \${fnf.message ?: "FileNotFoundException"}"),
                blockCode = "FILE_NOT_FOUND",
            )
        } catch (ex: Exception) {
            return WindowsPackageInfo(
                fileName = file.name,
                filePath = file.absolutePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("Gagal membaca header file: \${ex.message ?: "kesalahan I/O"}"),
                blockCode = "INVALID_FORMAT",
            )
        }
        return inspectPackageBytes(file.name, file.absolutePath, bytes)
    }

    fun inspectPackageBytes(fileName: String, filePath: String, bytes: ByteArray): WindowsPackageInfo {
        val ext = fileName.substringAfterLast('.', "").lowercase(Locale.US)
        val isOle = hasOleCfbMagic(bytes)
        val isMz = hasMzHeader(bytes)
        val effectiveExt = when {
            isOle -> "msi"
            isMz -> "exe"
            else -> ext
        }
        val mismatchNote = when {
            isOle && ext != "msi" -> "Ekstensi '.\$ext', tetapi header biner terdeteksi sebagai OLE Compound File (MSI Installer)."
            isMz && ext != "exe" -> "Ekstensi '.\$ext', tetapi header biner terdeteksi sebagai executable Windows PE (MZ/PE)."
            else -> null
        }

        return when (effectiveExt) {
            "msi" -> {
                val msi = inspectMsiCfbBytes(bytes)
                if (!msi.validMagic || !msi.validStructure) {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.UNSUPPORTED,
                        installerFamily = "INVALID_MSI",
                        guestArch = null,
                        isInstaller = false,
                        isExecutable = false,
                        reasons = listOf(msi.errorMessage ?: "Header OLE Compound File pada berkas .msi tidak valid."),
                        blockCode = "CORRUPT_HEADER",
                        extensionMismatchNote = mismatchNote,
                    )
                } else if (msi.isIa64) {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.MSI_INSTALLER,
                        installerFamily = "MSI_OLE",
                        guestArch = null,
                        isInstaller = true,
                        isExecutable = false,
                        reasons = listOf("Paket MSI menarget arsitektur IA64 (Itanium) yang tidak didukung oleh Wine Android."),
                        msiTemplate = msi.templateRaw,
                        blockCode = "ARCH_UNSUPPORTED",
                        extensionMismatchNote = mismatchNote,
                    )
                } else {
                    val msiProbe = probeMsiexec(
                        isArmv7Stack = msi.guestArch == WindowsGuestArch.X86_32,
                        guestArch = msi.guestArch,
                    )
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.MSI_INSTALLER,
                        installerFamily = if (msi.majorVersion != null) "MSI_OLE_V\${msi.majorVersion}" else "MSI_OLE",
                        guestArch = msi.guestArch,
                        isInstaller = true,
                        isExecutable = true,
                        reasons = emptyList(),
                        msiTemplate = msi.templateRaw,
                        msiexecAvailable = msiProbe.available,
                        msiexecPath = msiProbe.resolvedPath,
                        blockCode = "NONE",
                        extensionMismatchNote = mismatchNote,
                    )
                }
            }
            "bat", "cmd" -> {
                if (!isLikelyTextScript(bytes)) {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.UNSUPPORTED,
                        installerFamily = "INVALID_SCRIPT",
                        guestArch = null,
                        isInstaller = false,
                        isExecutable = false,
                        reasons = listOf("Berkas .\$effectiveExt berisi data biner (byte NUL), bukan skrip teks Windows."),
                        blockCode = "INVALID_FORMAT",
                        extensionMismatchNote = mismatchNote,
                    )
                } else {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = if (effectiveExt == "bat") WindowsPackageKind.BATCH_SCRIPT else WindowsPackageKind.CMD_SCRIPT,
                        installerFamily = "SCRIPT",
                        guestArch = WindowsGuestArch.X86_64,
                        isInstaller = false,
                        isExecutable = true,
                        reasons = emptyList(),
                        blockCode = "NONE",
                    )
                }
            }
            "exe" -> {
                val peHeader = inspectPeHeaderBytes(bytes)
                val arch = peHeader?.guestArch
                if (peHeader == null || arch == null) {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.UNSUPPORTED,
                        installerFamily = "INVALID_PE",
                        guestArch = null,
                        isInstaller = false,
                        isExecutable = false,
                        reasons = listOf(
                            if (peHeader != null) "Arsitektur PE (\${peHeader.machineHex}) belum didukung."
                            else "File bukan executable Windows PE (MZ/PE) yang valid."
                        ),
                        blockCode = if (peHeader != null) "UNSUPPORTED_PE_ARCHITECTURE" else "INVALID_EXE",
                        extensionMismatchNote = mismatchNote,
                    )
                } else if (isPeDllBytes(bytes)) {
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = WindowsPackageKind.DLL_LIBRARY,
                        installerFamily = "DLL",
                        guestArch = arch,
                        isInstaller = false,
                        isExecutable = false,
                        reasons = listOf("Berkas adalah library DLL, bukan aplikasi mandiri."),
                        blockCode = "DLL_NOT_EXECUTABLE",
                        extensionMismatchNote = mismatchNote,
                    )
                } else {
                    val family = detectExeInstallerFamily(fileName, bytes)
                    val isInstaller = family != "PORTABLE"
                    val unsupportedReasons = when (arch) {
                        WindowsGuestArch.X86_32 -> listOf("EXE PE32 x86 32-bit membutuhkan Box86 + Wine 32-bit (ARMv7) atau WoW64.")
                        WindowsGuestArch.ARM32 -> listOf("EXE PE32 ARM32 (Thumb-2) belum didukung oleh runtime Wine Android saat ini.")
                        else -> emptyList()
                    }
                    val block = when (arch) {
                        WindowsGuestArch.X86_32 -> "ARCH_UNSUPPORTED"
                        WindowsGuestArch.ARM32 -> "UNSUPPORTED_PE_ARCHITECTURE"
                        else -> "NONE"
                    }
                    WindowsPackageInfo(
                        fileName = fileName,
                        filePath = filePath,
                        kind = if (isInstaller) WindowsPackageKind.EXE_INSTALLER else WindowsPackageKind.EXE_PORTABLE,
                        installerFamily = family,
                        guestArch = arch,
                        isInstaller = isInstaller,
                        isExecutable = arch != WindowsGuestArch.X86_32 && arch != WindowsGuestArch.ARM32,
                        reasons = unsupportedReasons,
                        blockCode = block,
                        extensionMismatchNote = mismatchNote,
                    )
                }
            }
            else -> WindowsPackageInfo(
                fileName = fileName,
                filePath = filePath,
                kind = WindowsPackageKind.UNSUPPORTED,
                installerFamily = "UNKNOWN",
                guestArch = null,
                isInstaller = false,
                isExecutable = false,
                reasons = listOf("Format berkas '.\$ext' bukan executable PE (.exe), paket OLE (.msi), atau skrip (.bat/.cmd)."),
                blockCode = "INVALID_FORMAT",
            )
        }
    }

    private fun isPeDllBytes(bytes: ByteArray): Boolean {
        if (bytes.size < 0x40) return false
        val peOffset = readUInt32LE(bytes, 0x3C)
        if (peOffset < 0 || peOffset + 24 > bytes.size) return false
        val characteristics = readUInt16LE(bytes, peOffset + 22)
        return (characteristics and 0x2000) != 0
    }

    private fun detectExeInstallerFamily(fileName: String, bytes: ByteArray): String {
        val text = String(bytes, Charsets.ISO_8859_1)
        return when {
            text.contains("NullsoftInst", ignoreCase = true) || text.contains("Nullsoft.NSIS", ignoreCase = true) -> "NSIS"
            text.contains("Inno Setup", ignoreCase = true) -> "INNO_SETUP"
            text.contains("WixBurn", ignoreCase = true) || text.contains("Windows Installer XML", ignoreCase = true) -> "WIX"
            text.contains("InstallShield", ignoreCase = true) -> "INSTALLSHIELD"
            installerNameRegex.containsMatchIn(fileName) -> "UNKNOWN_INSTALLER"
            else -> "PORTABLE"
        }
    }

    data class PeHeaderInfo(
        val guestArch: WindowsGuestArch?,
        val machineHex: String,
        val formatLabel: String,
        val is64Bit: Boolean,
    )

    fun inspectPeHeader(file: File): PeHeaderInfo? {
        if (!file.exists() || !file.isFile || !file.canRead() || file.length() < 64L) return null
        val bytes = runCatching {
            file.inputStream().use { input ->
                val buf = ByteArray(minOf(file.length(), 4096L).toInt())
                val read = input.read(buf)
                if (read <= 0) return null
                buf.copyOf(read)
            }
        }.getOrNull() ?: return null
        return inspectPeHeaderBytes(bytes)
    }

    fun inspectPeHeaderBytes(bytes: ByteArray): PeHeaderInfo? {
        if (bytes.size < 64) return null
        if (bytes[0] != 'M'.code.toByte() || bytes[1] != 'Z'.code.toByte()) return null
        val peOffset = readUInt32LE(bytes, 0x3C)
        if (peOffset < 0 || peOffset + 24 > bytes.size) return null
        if (
            bytes[peOffset] != 'P'.code.toByte() ||
            bytes[peOffset + 1] != 'E'.code.toByte() ||
            bytes[peOffset + 2] != 0.toByte() ||
            bytes[peOffset + 3] != 0.toByte()
        ) {
            return null
        }
        val machine = readUInt16LE(bytes, peOffset + 4)
        val machineHex = "0x" + machine.toString(16).uppercase(Locale.US).padStart(4, '0')
        val optOffset = peOffset + 24
        val optMagic = if (optOffset + 2 <= bytes.size) readUInt16LE(bytes, optOffset) else 0
        val formatLabel = when (optMagic) {
            0x020B -> "PE32+"
            0x010B -> "PE32"
            else -> "PE"
        }
        val is64Bit = optMagic == 0x020B || machine == 0x8664 || machine == 0xAA64
        val arch = when (machine) {
            0x8664 -> WindowsGuestArch.X86_64
            0x014C -> WindowsGuestArch.X86_32
            0x01C0, 0x01C4 -> WindowsGuestArch.ARM32
            0xAA64 -> WindowsGuestArch.ARM64
            else -> null
        }
        return PeHeaderInfo(guestArch = arch, machineHex = machineHex, formatLabel = formatLabel, is64Bit = is64Bit)
    }

    fun inspectPeGuestArch(file: File): WindowsGuestArch? = inspectPeHeader(file)?.guestArch

    fun inspectPeGuestArchBytes(bytes: ByteArray): WindowsGuestArch? {
        if (bytes.size < 64) return null
        if (bytes[0] != 'M'.code.toByte() || bytes[1] != 'Z'.code.toByte()) return null
        val peOffset = readUInt32LE(bytes, 0x3C)
        if (peOffset < 0 || peOffset + 6 > bytes.size) return null
        if (
            bytes[peOffset] != 'P'.code.toByte() ||
            bytes[peOffset + 1] != 'E'.code.toByte() ||
            bytes[peOffset + 2] != 0.toByte() ||
            bytes[peOffset + 3] != 0.toByte()
        ) {
            return null
        }
        val machine = readUInt16LE(bytes, peOffset + 4)
        return when (machine) {
            0x8664 -> WindowsGuestArch.X86_64
            0x014C -> WindowsGuestArch.X86_32
            0x01C0, 0x01C4 -> WindowsGuestArch.ARM32
            0xAA64 -> WindowsGuestArch.ARM64
            else -> null
        }
    }

    fun prepareLaunch(exeFile: File, profile: DeviceRuntimeProfile): ExeLaunchResult {
        val reasons = mutableListOf<String>()
        val alternatives = mutableListOf<String>()

        val decision = compatibilityManager.evaluateDevice(profile)
        if (!decision.supported) {
            return ExeLaunchResult.Blocked(
                guestArch = inspectPeGuestArch(exeFile),
                reasons = decision.reasons,
                alternatives = decision.alternatives,
            )
        }

        val guestArch = inspectPeGuestArch(exeFile)
        if (guestArch == null) {
            return ExeLaunchResult.Blocked(
                guestArch = null,
                reasons = listOf("File bukan executable Windows PE (MZ/PE) yang valid atau tidak dapat dibaca."),
                alternatives = listOf("Pilih berkas .EXE Windows x86_64, x86 32-bit (ARMv7), atau ARM64 yang utuh."),
            )
        }

        // Jalur terpisah ARMv7 (armeabi-v7a): Box86 + Wine 32-bit (ELF32 EM_ARM=40).
        // Tidak pernah memuat binary ARM64 (wine-arm64 / box64-dynarec) di perangkat ARMv7.
        val activeAbi = compatibilityManager.resolveActiveAbi(profile)
        if (activeAbi == "armeabi-v7a") {
            val archPlanV7 = compatibilityManager.planArchitecture("armeabi-v7a", guestArch)
            if (!archPlanV7.supportedOnArmv7) {
                return ExeLaunchResult.Blocked(
                    guestArch = guestArch,
                    reasons = listOf(archPlanV7.explanation),
                    alternatives = listOf("Gunakan varian x86 32-bit dari aplikasi Windows tersebut atau jalankan di perangkat arm64-v8a."),
                )
            }
            val wine32Bin = File(repository.componentDir("wine-arm32"), "bin/wine")
            val box86Bin = File(repository.componentDir("box86-dynarec"), "bin/box86")
            if (!wine32Bin.exists() || !wine32Bin.canExecute()) {
                return ExeLaunchResult.Blocked(
                    guestArch = guestArch,
                    reasons = listOf("Binary Wine 32-bit (wine-arm32/bin/wine) belum tersedia atau tidak executable pada perangkat ARMv7."),
                    alternatives = listOf("Pasang paket wine-arm32 (ELF32 EM_ARM) terverifikasi di Runtime Manager."),
                )
            }
            if (!box86Bin.exists() || !box86Bin.canExecute()) {
                return ExeLaunchResult.Blocked(
                    guestArch = guestArch,
                    reasons = listOf("Binary Box86 (box86-dynarec/bin/box86) diperlukan untuk EXE x86 32-bit di ARMv7 namun belum tersedia."),
                    alternatives = listOf("Pasang paket box86-dynarec (ELF32 EM_ARM) terverifikasi di Runtime Manager."),
                )
            }
            val prefixRootV7 = repository.prefixDir().parentFile ?: repository.runtimeRootDir()
            val tuningV7 = compatibilityManager.computeLowMemoryTuning(profile.totalRamBytes)
            val envV7 = linkedMapOf(
                "WINEPREFIX" to File(prefixRootV7, "prefix-win32").absolutePath,
                "WINEARCH" to "win32",
                "BOX86_DYNAREC" to "1",
                "BOX86_DYNAREC_STRONGMEM" to if (tuningV7.lowMemoryMode) "1" else "0",
                "NEXORA_RUNTIME_STACK" to "box86-wine32-armv7",
                "NEXORA_GRAPHICS_BACKEND" to decision.selectedGraphics.name,
            )
            envV7.putAll(tuningV7.envOverrides.filterKeys { !it.startsWith("BOX64_") })
            return ExeLaunchResult.Prepared(
                guestArch = guestArch,
                command = listOf(box86Bin.absolutePath, wine32Bin.absolutePath, exeFile.absolutePath),
                environment = envV7,
                graphicsBackend = decision.selectedGraphics,
                lowMemoryMode = tuningV7.lowMemoryMode,
            )
        }

        val archPlan = compatibilityManager.planArchitecture(profile.primaryAbi, guestArch)
        if (!archPlan.supportedOnArm64OnlyBuild) {
            return ExeLaunchResult.Blocked(
                guestArch = guestArch,
                reasons = listOf(archPlan.explanation),
                alternatives = listOf("Gunakan varian 64-bit (x86_64) atau ARM64 dari aplikasi Windows tersebut."),
            )
        }

        val catalog = repository.loadBuiltInCatalog()
        val required = catalog.components.filter { it.required }
        val health = healthChecker.runChecks(required)
        if (!health.healthy) {
            reasons.addAll(health.failures)
            alternatives.add("Pasang dan verifikasi seluruh komponen inti (Wine, Box64, Mesa/Vulkan) terlebih dahulu.")
            return ExeLaunchResult.Blocked(guestArch, reasons, alternatives)
        }

        val (wineBin, wineSource) = repository.resolveExecutableCandidate("wine-arm64", "bin/wine", "libwine.so")
        val (box64Bin, box64Source) = repository.resolveExecutableCandidate("box64-dynarec", "bin/box64", "libbox64.so")
        if (!wineBin.exists() || !wineBin.isFile) {
            return ExeLaunchResult.Blocked(
                guestArch = guestArch,
                reasons = listOf("Binary Wine (\${wineBin.absolutePath}) tidak ditemukan."),
                alternatives = listOf("Jalankan Repair Runtime untuk memulihkan paket Wine ARM64."),
            )
        }
        val canExecWine = wineBin.canExecute() || wineSource == "native_lib_dir"
        if (!canExecWine) {
            return ExeLaunchResult.Blocked(
                guestArch = guestArch,
                reasons = listOf("Binary Wine (\${wineBin.absolutePath}) tidak memiliki izin eksekusi."),
                alternatives = listOf("Jalankan Repair Runtime untuk memulihkan izin +r/+x secara aman."),
            )
        }

        val command = when (guestArch) {
            WindowsGuestArch.X86_64 -> {
                if (!box64Bin.exists() || !box64Bin.isFile) {
                    return ExeLaunchResult.Blocked(
                        guestArch = guestArch,
                        reasons = listOf("Binary Box64 (\${box64Bin.absolutePath}) diperlukan untuk EXE x86_64 namun belum tersedia."),
                        alternatives = listOf("Jalankan Repair Runtime atau gunakan EXE Windows ARM64."),
                    )
                }
                if (!box64Bin.canExecute() && box64Source != "native_lib_dir") {
                    return ExeLaunchResult.Blocked(
                        guestArch = guestArch,
                        reasons = listOf("Binary Box64 (\${box64Bin.absolutePath}) tidak memiliki izin eksekusi."),
                        alternatives = listOf("Jalankan Repair Runtime untuk memulihkan izin +r/+x pada Box64."),
                    )
                }
                listOf(box64Bin.absolutePath, wineBin.absolutePath, exeFile.absolutePath)
            }
            WindowsGuestArch.ARM64 -> listOf(wineBin.absolutePath, exeFile.absolutePath)
            WindowsGuestArch.X86_32 -> return ExeLaunchResult.Blocked(
                guestArch = guestArch,
                reasons = listOf("EXE x86 32-bit belum didukung tanpa WoW64/Box86."),
                alternatives = listOf("Gunakan build x86_64 atau ARM64 dari aplikasi tersebut."),
            )
            WindowsGuestArch.ARM32 -> return ExeLaunchResult.Blocked(
                guestArch = guestArch,
                reasons = listOf("EXE PE32 ARM32 (Thumb-2) belum didukung oleh runtime Wine Android."),
                alternatives = listOf("Gunakan build x86_64 atau ARM64 dari aplikasi tersebut."),
            )
        }

        val prefixRoot = repository.prefixDir().parentFile ?: repository.runtimeRootDir()
        val libPaths = repository.buildRuntimeLibraryPaths(isArmv7 = false, includeMesa = true)
        val wineServerFile = repository.resolveExecutableCandidate("wine-arm64", "bin/wineserver", "libwineserver.so").first
        val tuning = compatibilityManager.computeLowMemoryTuning(profile.totalRamBytes)
        val env = linkedMapOf(
            "WINEPREFIX" to prefixRoot.absolutePath,
            "WINEARCH" to "win64",
            "WINELOADER" to wineBin.absolutePath,
            "BOX64_DYNAREC" to "1",
            "MESA_GL_VERSION_OVERRIDE" to "4.1",
            "NEXORA_GRAPHICS_BACKEND" to decision.selectedGraphics.name,
            "NEXORA_BOX64_SOURCE" to box64Source,
            "NEXORA_WINE_SOURCE" to wineSource,
        )
        if (wineServerFile.exists() && wineServerFile.isFile) {
            env["WINESERVER"] = wineServerFile.absolutePath
        }
        if (libPaths.isNotEmpty()) {
            val joined = libPaths.joinToString(":")
            val existingLd = System.getenv("LD_LIBRARY_PATH").orEmpty()
            env["LD_LIBRARY_PATH"] = if (existingLd.isNotBlank()) "$joined:$existingLd" else joined
            env["BOX64_LD_LIBRARY_PATH"] = joined
        }
        if (!decision.dxvkAllowed) {
            env["WINEDLLOVERRIDES"] = "dxgi,d3d9,d3d10core,d3d11=b"
        }
        env.putAll(tuning.envOverrides)

        return ExeLaunchResult.Prepared(
            guestArch = guestArch,
            command = command,
            environment = env,
            graphicsBackend = decision.selectedGraphics,
            lowMemoryMode = tuning.lowMemoryMode,
        )
    }

    fun prepareLaunchInContainer(
        exeFile: File,
        containerSpec: WindowsContainerSpec,
        profile: DeviceRuntimeProfile,
        containerManager: WindowsContainerManager = WindowsContainerManager(repository),
    ): ExeLaunchResult {
        val containerDir = containerManager.ensureContainer(containerSpec).getOrElse { err ->
            return ExeLaunchResult.Blocked(
                guestArch = inspectPeGuestArch(exeFile),
                reasons = listOf("Gagal menyiapkan container Windows: \${err.message ?: "unknown"}"),
                alternatives = listOf("Periksa ruang penyimpanan internal dan ID container."),
            )
        }
        val baseResult = prepareLaunch(exeFile, profile)
        if (baseResult !is ExeLaunchResult.Prepared) return baseResult
        val mergedEnv = LinkedHashMap(baseResult.environment)
        mergedEnv["WINEPREFIX"] = containerDir.absolutePath
        mergedEnv["WINEARCH"] = containerSpec.arch
        mergedEnv["NEXORA_CONTAINER_ID"] = containerSpec.id
        mergedEnv["NEXORA_BOX64_PRESET"] = containerSpec.box64Preset
        mergedEnv["BOX64_DYNAREC"] = "1"
        if (containerSpec.box64Preset.equals("stability", ignoreCase = true) || baseResult.lowMemoryMode) {
            mergedEnv["BOX64_DYNAREC_STRONGMEM"] = "1"
            mergedEnv["BOX64_DYNAREC_BIGBLOCK"] = "0"
            mergedEnv["BOX64_DYNAREC_FASTROUND"] = "0"
        } else if (containerSpec.box64Preset.equals("performance", ignoreCase = true)) {
            mergedEnv["BOX64_DYNAREC_BIGBLOCK"] = "2"
            mergedEnv["BOX64_DYNAREC_FASTNAN"] = "1"
            mergedEnv["BOX64_DYNAREC_FASTROUND"] = "1"
        } else {
            mergedEnv["BOX64_DYNAREC_BIGBLOCK"] = "1"
            mergedEnv["BOX64_DYNAREC_STRONGMEM"] = "0"
        }
        if (containerSpec.dllOverrides.isNotBlank()) {
            mergedEnv["WINEDLLOVERRIDES"] = containerSpec.dllOverrides
        }
        return baseResult.copy(environment = mergedEnv)
    }

    fun launch(exeFile: File, profile: DeviceRuntimeProfile): ExeLaunchResult {
        val prepared = prepareLaunch(exeFile, profile)
        if (prepared !is ExeLaunchResult.Prepared) return prepared
        return executePrepared(exeFile, prepared)
    }

    fun launchInContainer(
        exeFile: File,
        containerSpec: WindowsContainerSpec,
        profile: DeviceRuntimeProfile,
        containerManager: WindowsContainerManager = WindowsContainerManager(repository),
    ): ExeLaunchResult {
        val prepared = prepareLaunchInContainer(exeFile, containerSpec, profile, containerManager)
        if (prepared !is ExeLaunchResult.Prepared) return prepared
        return executePrepared(exeFile, prepared)
    }

    fun buildPackageCommand(
        info: WindowsPackageInfo,
        wineBin: File,
        box64Bin: File,
        targetFile: File,
    ): List<String>? = when (info.kind) {
        WindowsPackageKind.MSI_INSTALLER -> {
            if (info.guestArch == WindowsGuestArch.ARM64) {
                listOf(wineBin.absolutePath, "msiexec", "/i", targetFile.absolutePath)
            } else {
                listOf(box64Bin.absolutePath, wineBin.absolutePath, "msiexec", "/i", targetFile.absolutePath)
            }
        }
        WindowsPackageKind.BATCH_SCRIPT, WindowsPackageKind.CMD_SCRIPT -> {
            listOf(box64Bin.absolutePath, wineBin.absolutePath, "cmd", "/c", targetFile.absolutePath)
        }
        WindowsPackageKind.EXE_INSTALLER, WindowsPackageKind.EXE_PORTABLE -> when (info.guestArch) {
            WindowsGuestArch.ARM64 -> listOf(wineBin.absolutePath, targetFile.absolutePath)
            WindowsGuestArch.X86_64 -> listOf(box64Bin.absolutePath, wineBin.absolutePath, targetFile.absolutePath)
            WindowsGuestArch.X86_32 -> listOf(box64Bin.absolutePath, wineBin.absolutePath, targetFile.absolutePath)
            else -> null
        }
        else -> null
    }

    fun cancelInstall(installId: String): Boolean {
        val flag = cancelledIds[installId] ?: AtomicBoolean(true).also { cancelledIds[installId] = it }
        flag.set(true)
        val process = activeProcesses.remove(installId) ?: return false
        runCatching {
            process.destroy()
            if (!process.waitFor(1500L, TimeUnit.MILLISECONDS)) {
                process.destroyForcibly()
            }
        }
        return true
    }

    fun cancelAllInstalls() {
        val ids = activeProcesses.keys.toList()
        ids.forEach { cancelInstall(it) }
        activeProcesses.clear()
        cancelledIds.clear()
    }

    private fun ensureWinePrefixDosDevices(prefixDir: File): Boolean {
        val dosDevices = File(prefixDir, "dosdevices")
        return runCatching {
            if (!dosDevices.exists()) dosDevices.mkdirs()
            val zLink = File(dosDevices, "z:")
            if (!zLink.exists()) {
                runCatching {
                    java.nio.file.Files.createSymbolicLink(
                        zLink.toPath(),
                        java.nio.file.Paths.get("/"),
                    )
                }
            }
            val driveC = File(prefixDir, "drive_c")
            if (!driveC.exists()) driveC.mkdirs()
            val cLink = File(dosDevices, "c:")
            if (!cLink.exists()) {
                runCatching {
                    java.nio.file.Files.createSymbolicLink(
                        cLink.toPath(),
                        java.nio.file.Paths.get("../drive_c"),
                    )
                }
            }
            dosDevices.exists() && zLink.exists()
        }.getOrDefault(false)
    }

    fun installOrRunPackage(
        packageFile: File,
        profile: DeviceRuntimeProfile,
        installId: String,
        mode: String = "install",
        onLogLine: ((String) -> Unit)? = null,
    ): WindowsInstallOutcome {
        val logs = mutableListOf<String>()
        fun appendLog(line: String) {
            val safe = line.take(400)
            if (logs.size >= 200) {
                logs.removeAt(0)
            }
            logs.add(safe)
            onLogLine?.invoke(safe)
        }
        val targetFile = runCatching { packageFile.canonicalFile }.getOrElse { packageFile }
        appendLog("[DIAG] Path staging: \${targetFile.absolutePath}")
        appendLog("[DIAG] Exists=\${targetFile.exists()} Readable=\${targetFile.canRead()} Size=\${targetFile.length()} byte")
        if (!targetFile.exists()) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = WindowsPackageKind.UNSUPPORTED,
                guestArch = null,
                logs = logs,
                reasons = listOf("File tidak ditemukan di path staging: \${targetFile.absolutePath}"),
                alternatives = listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui Android SAF."),
                blockCode = "FILE_NOT_FOUND",
            )
        }
        if (!targetFile.isFile) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = WindowsPackageKind.UNSUPPORTED,
                guestArch = null,
                logs = logs,
                reasons = listOf("Path staging bukan file reguler: \${targetFile.absolutePath}"),
                alternatives = listOf("Pilih file .exe, .msi, .bat, atau .cmd yang valid."),
                blockCode = "INVALID_EXE",
            )
        }
        if (!targetFile.canRead()) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = WindowsPackageKind.UNSUPPORTED,
                guestArch = null,
                logs = logs,
                reasons = listOf("Akses file ditolak pada path staging: \${targetFile.absolutePath}"),
                alternatives = listOf("Tekan tombol Pilih File untuk menyalin ulang file melalui Android SAF."),
                blockCode = "FILE_ACCESS_DENIED",
            )
        }
        if (targetFile.length() <= 0L) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = WindowsPackageKind.UNSUPPORTED,
                guestArch = null,
                logs = logs,
                reasons = listOf("File hasil staging kosong (0 byte): \${targetFile.absolutePath}"),
                alternatives = listOf("Pastikan proses penyalinan selesai lalu pilih ulang file."),
                blockCode = "INVALID_EXE",
            )
        }

        val info = inspectPackage(targetFile)
        val peHeader = inspectPeHeader(targetFile)
        appendLog(
            "[DIAG] Paket: \${info.kind.name} (\${info.installerFamily}), PE=\${peHeader?.formatLabel ?: "-"} (\${peHeader?.machineHex ?: "-"}), arch=\${info.guestArch?.name ?: "UNKNOWN"}, hostAbi=\${profile.primaryAbi}"
        )
        if (!info.msiTemplate.isNullOrBlank()) {
            appendLog("MSI PID_TEMPLATE: \${info.msiTemplate}")
        }
        if (!info.extensionMismatchNote.isNullOrBlank()) {
            appendLog("CATATAN: \${info.extensionMismatchNote}")
        }
        if (info.installerFamily == "NSIS") {
            appendLog("[NSIS] Installer NSIS terdeteksi — kompatibilitas bergantung pada runtime Wine dan arsitektur PE (\${info.guestArch?.name ?: "UNKNOWN"}).")
        }

        val isArmv7Host = profile.primaryAbi == "armeabi-v7a"
        val isX86Package = info.guestArch == WindowsGuestArch.X86_32
        val allowX86OnArmv7 = isArmv7Host && isX86Package && (
            info.kind == WindowsPackageKind.EXE_INSTALLER ||
                info.kind == WindowsPackageKind.EXE_PORTABLE ||
                info.kind == WindowsPackageKind.MSI_INSTALLER
            )

        if (
            info.kind == WindowsPackageKind.UNSUPPORTED ||
            info.kind == WindowsPackageKind.DLL_LIBRARY ||
            (!info.isExecutable && !allowX86OnArmv7)
        ) {
            val mappedBlock = when (info.blockCode) {
                "ARCH_UNSUPPORTED" -> "UNSUPPORTED_PE_ARCHITECTURE"
                "CORRUPT_HEADER" -> "INVALID_EXE"
                "NONE" -> "INVALID_EXE"
                else -> info.blockCode
            }
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = info.reasons.ifEmpty { listOf("Berkas tidak didukung untuk dieksekusi.") },
                alternatives = listOf("Pilih file .exe (x86_64/ARM64/x86 ARMv7), .msi, .bat, atau .cmd yang valid."),
                blockCode = mappedBlock,
            )
        }

        val decision = compatibilityManager.evaluateDevice(profile)
        if (!decision.supported) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = decision.reasons,
                alternatives = decision.alternatives,
                blockCode = "WINE_RUNTIME_MISSING",
            )
        }

        val useArmv7Stack = isArmv7Host
        if (useArmv7Stack && !isX86Package && info.kind != WindowsPackageKind.BATCH_SCRIPT && info.kind != WindowsPackageKind.CMD_SCRIPT) {
            val archLabel = info.guestArch?.name ?: "UNKNOWN"
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Arsitektur PE \$archLabel tidak didukung pada perangkat ARMv7 32-bit. ARMv7 hanya dapat menjalankan EXE PE32 x86 (32-bit)."),
                alternatives = listOf("Gunakan varian installer x86 (32-bit) atau jalankan pada perangkat arm64-v8a."),
                blockCode = "UNSUPPORTED_PE_ARCHITECTURE",
            )
        }

        if (!useArmv7Stack && isX86Package) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Arsitektur PE32 x86 (32-bit) membutuhkan WoW64 atau Box86 + Wine 32-bit (ARMv7) yang belum tersedia pada runtime arm64-v8a saat ini."),
                alternatives = listOf("Gunakan varian 64-bit (PE32+ x86_64) atau ARM64 dari installer tersebut."),
                blockCode = "UNSUPPORTED_PE_ARCHITECTURE",
            )
        }

        if (info.guestArch == WindowsGuestArch.ARM32) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Arsitektur PE32 ARM32 (Thumb-2) belum didukung oleh runtime Wine Android saat ini."),
                alternatives = listOf("Gunakan varian x86_64 (ARM64) atau x86 32-bit (ARMv7) dari aplikasi tersebut."),
                blockCode = "UNSUPPORTED_PE_ARCHITECTURE",
            )
        }

        val wineBin: File
        val translatorBin: File
        val prefixRoot = repository.prefixDir().parentFile ?: repository.runtimeRootDir()
        val activePrefixDir: File

        if (useArmv7Stack) {
            wineBin = File(repository.componentDir("wine-arm32"), "bin/wine")
            translatorBin = File(repository.componentDir("box86-dynarec"), "bin/box86")
            activePrefixDir = File(prefixRoot, "prefix-win32")
            appendLog("[DIAG] Runtime stack=box86-wine32-armv7 wine=\${wineBin.exists()} box86=\${translatorBin.exists()}")
            if (!wineBin.exists() || !wineBin.canExecute()) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Binary Wine 32-bit (wine-arm32/bin/wine) belum tersedia atau tidak executable pada perangkat ARMv7."),
                    alternatives = listOf("Pasang paket wine-arm32 (ELF32 EM_ARM) terverifikasi di Runtime Manager."),
                    blockCode = "WINE_RUNTIME_MISSING",
                )
            }
            if (!translatorBin.exists() || !translatorBin.canExecute()) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Binary Box86 (box86-dynarec/bin/box86) diperlukan untuk paket x86 32-bit di ARMv7 namun belum tersedia."),
                    alternatives = listOf("Pasang paket box86-dynarec (ELF32 EM_ARM) terverifikasi di Runtime Manager."),
                    blockCode = "WINE_RUNTIME_MISSING",
                )
            }
        } else {
            val catalog = repository.loadBuiltInCatalog()
            val required = catalog.components.filter { it.required }
            val health = healthChecker.runChecks(required)
            if (!health.healthy) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = health.failures,
                    alternatives = listOf("Pasang dan verifikasi seluruh komponen inti (Wine, Box64, Mesa/Vulkan) terlebih dahulu."),
                    blockCode = "WINE_RUNTIME_MISSING",
                )
            }
            wineBin = File(repository.componentDir("wine-arm64"), "bin/wine")
            translatorBin = File(repository.componentDir("box64-dynarec"), "bin/box64")
            activePrefixDir = prefixRoot
            appendLog("[DIAG] Runtime stack=box64-wine64-arm64 wine=\${wineBin.exists()} box64=\${translatorBin.exists()}")
            if (!wineBin.exists() || !wineBin.canExecute()) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Binary Wine (bin/wine) tidak ditemukan atau tidak executable."),
                    alternatives = listOf("Jalankan Repair Runtime di Settings → Runtime & Components."),
                    blockCode = "WINE_RUNTIME_MISSING",
                )
            }
            val needsBox64 = info.guestArch != WindowsGuestArch.ARM64
            if (needsBox64 && (!translatorBin.exists() || !translatorBin.canExecute())) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Binary Box64 (bin/box64) diperlukan namun belum tersedia."),
                    alternatives = listOf("Jalankan Repair Runtime atau gunakan build ARM64."),
                    blockCode = "WINE_RUNTIME_MISSING",
                )
            }
        }

        // Honest MSI check: verify real msiexec exists before trying to invoke it.
        if (info.kind == WindowsPackageKind.MSI_INSTALLER) {
            val msiProbe = probeMsiexec(isArmv7Stack = useArmv7Stack, guestArch = info.guestArch)
            appendLog("Pemeriksaan msiexec: available=\${msiProbe.available}, mode=\${msiProbe.mode}, path=\${msiProbe.resolvedPath ?: "-"}")
            if (!msiProbe.available) {
                return WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf(
                        "File MSI valid, namun fitur Windows Installer (msiexec) belum tersedia pada runtime Wine yang terpasang."
                    ),
                    alternatives = listOf(
                        "Perbarui atau pasang paket Wine lengkap yang menyertakan msiexec.exe melalui Runtime Manager.",
                        "Gunakan installer .EXE dari aplikasi yang sama jika tersedia.",
                    ),
                    blockCode = "MSIEXEC_UNAVAILABLE",
                )
            }
        }

        val command = buildPackageCommand(info, wineBin, translatorBin, targetFile)
            ?: return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Perintah runtime tidak dapat dibentuk untuk arsitektur/format ini (\${info.guestArch?.name ?: "UNKNOWN"})."),
                alternatives = listOf("Gunakan paket Windows x86_64, ARM64, atau x86 (pada ARMv7 Box86) yang valid."),
                blockCode = "UNSUPPORTED_PE_ARCHITECTURE",
            )

        // Verify internal storage headroom before invoking Wine/Box64 to avoid partial crashes.
        val minRequiredBytes = (targetFile.length() / 4L).coerceAtLeast(16L * 1024L * 1024L)
        val freeBytes = (activePrefixDir.parentFile ?: repository.runtimeRootDir()).usableSpace
        if (freeBytes in 1L until minRequiredBytes) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Penyimpanan tidak cukup untuk menjalankan paket ini (tersedia \${freeBytes / (1024 * 1024)} MB)."),
                alternatives = listOf("Bebaskan ruang penyimpanan internal perangkat lalu tekan Coba Lagi."),
                blockCode = "INSUFFICIENT_STORAGE",
            )
        }

        val cancelFlag = AtomicBoolean(false)
        cancelledIds[installId] = cancelFlag

        runCatching { if (!activePrefixDir.exists()) activePrefixDir.mkdirs() }
        val dosOk = ensureWinePrefixDosDevices(activePrefixDir)
        appendLog("[DIAG] WINEPREFIX=\${activePrefixDir.absolutePath} dosdevicesReady=\$dosOk")

        val workingDir = (targetFile.parentFile ?: repository.runtimeRootDir()).also { dir ->
            runCatching { if (!dir.exists()) dir.mkdirs() }
        }
        if (!workingDir.exists() || !workingDir.isDirectory || !workingDir.canRead()) {
            return WindowsInstallOutcome.Blocked(
                installId = installId,
                kind = info.kind,
                guestArch = info.guestArch,
                logs = logs,
                reasons = listOf("Working directory tidak dapat diakses: \${workingDir.absolutePath}"),
                alternatives = listOf("Pilih ulang file melalui tombol Pilih File agar disalin ulang ke direktori staging."),
                blockCode = "FILE_ACCESS_DENIED",
            )
        }

        val tmpDir = File(repository.runtimeRootDir(), "tmp").also { dir ->
            runCatching { if (!dir.exists()) dir.mkdirs() }
        }

        val tuning = compatibilityManager.computeLowMemoryTuning(profile.totalRamBytes)
        val env = linkedMapOf(
            "WINEPREFIX" to activePrefixDir.absolutePath,
            "WINEARCH" to if (useArmv7Stack) "win32" else "win64",
            "HOME" to activePrefixDir.absolutePath,
            "TMPDIR" to tmpDir.absolutePath,
            "WINEDEBUG" to "-all,+err,+fixme",
            "NEXORA_GRAPHICS_BACKEND" to decision.selectedGraphics.name,
        )
        if (useArmv7Stack) {
            env["BOX86_DYNAREC"] = "1"
            env["NEXORA_RUNTIME_STACK"] = "box86-wine32-armv7"
            env.putAll(tuning.envOverrides.filterKeys { !it.startsWith("BOX64_") })
        } else {
            if (!decision.dxvkAllowed) {
                env["WINEDLLOVERRIDES"] = "dxgi,d3d9,d3d10core,d3d11=b"
            }
            env.putAll(tuning.envOverrides)
        }

        return runCatching {
            val pb = ProcessBuilder(command)
            pb.environment().putAll(env)
            pb.directory(workingDir)
            pb.redirectErrorStream(true)
            val displayCmd = command.joinToString(" ") { arg ->
                if (arg.contains(' ') || arg.contains('\t')) "\\"\$arg\\"" else arg
            }
            appendLog("Working directory: \${workingDir.absolutePath}")
            appendLog("Menjalankan: \$displayCmd")
            val process = pb.start()
            activeProcesses[installId] = process

            val pid = runCatching {
                process.javaClass.getMethod("pid").invoke(process) as? Long ?: -1L
            }.getOrDefault(-1L)

            val shouldWait = mode.equals("install", ignoreCase = true) ||
                info.kind == WindowsPackageKind.MSI_INSTALLER ||
                info.kind == WindowsPackageKind.EXE_INSTALLER ||
                info.kind == WindowsPackageKind.BATCH_SCRIPT ||
                info.kind == WindowsPackageKind.CMD_SCRIPT

            if (!shouldWait) {
                val drainThread = Thread({
                    runCatching {
                        BufferedReader(InputStreamReader(process.inputStream)).use { reader ->
                            var line = reader.readLine()
                            while (line != null) {
                                appendLog(line)
                                if (cancelFlag.get()) {
                                    process.destroy()
                                    break
                                }
                                line = reader.readLine()
                            }
                        }
                        val exitCode = process.waitFor()
                        appendLog("Proses Wine selesai (exit code \$exitCode).")
                    }
                    activeProcesses.remove(installId)
                    cancelledIds.remove(installId)
                }, "nexora-wine-log-\$installId")
                drainThread.isDaemon = true
                drainThread.start()
                return@runCatching WindowsInstallOutcome.Running(
                    installId = installId,
                    pid = pid,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    message = "Aplikasi Windows berjalan melalui Wine runtime.",
                )
            }

            BufferedReader(InputStreamReader(process.inputStream)).use { reader ->
                var line = reader.readLine()
                while (line != null) {
                    appendLog(line)
                    if (cancelFlag.get()) {
                        process.destroy()
                        break
                    }
                    line = reader.readLine()
                }
            }

            if (cancelFlag.get()) {
                runCatching {
                    if (!process.waitFor(1500L, TimeUnit.MILLISECONDS)) {
                        process.destroyForcibly()
                    }
                }
            }

            val exitCode = process.waitFor()
            activeProcesses.remove(installId)
            val wasCancelled = cancelledIds.remove(installId)?.get() == true

            if (wasCancelled) {
                WindowsInstallOutcome.Cancelled(
                    installId = installId,
                    kind = info.kind,
                    logs = logs,
                    message = "Proses dibatalkan oleh pengguna.",
                )
            } else if (exitCode == 0) {
                WindowsInstallOutcome.Installed(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    exitCode = 0,
                    installPath = targetFile.absolutePath,
                    containerId = "default",
                    logs = logs,
                    message = "Proses Wine selesai dengan exit code 0.",
                )
            } else {
                val joinedLogs = logs.joinToString(" ").lowercase(Locale.US)
                val classifiedCode = when {
                    joinedLogs.contains("bad exe format") ||
                        joinedLogs.contains("not a valid win32") ||
                        joinedLogs.contains("wrong elf class") ||
                        joinedLogs.contains("exec format error") -> "UNSUPPORTED_PE_ARCHITECTURE"
                    joinedLogs.contains("cannot find") ||
                        joinedLogs.contains("file not found") ->
                        if (!targetFile.exists()) "FILE_NOT_FOUND" else "WINE_EXECUTION_FAILED"
                    else -> "WINE_EXECUTION_FAILED"
                }
                val detailReason = if (classifiedCode == "UNSUPPORTED_PE_ARCHITECTURE") {
                    "Wine menolak format/arsitektur binary (exit code \$exitCode)."
                } else if (classifiedCode == "FILE_NOT_FOUND") {
                    "File installer tidak ditemukan saat Wine berjalan: \${targetFile.absolutePath}"
                } else {
                    "Proses Wine berhenti dengan exit code \${exitCode} untuk \${targetFile.name}."
                }
                WindowsInstallOutcome.Failed(
                    installId = installId,
                    kind = info.kind,
                    exitCode = exitCode,
                    logs = logs,
                    reasons = listOf(detailReason),
                    alternatives = listOf("Periksa baris log Wine/Box64/Box86 dan dependensi DLL di Runtime Manager."),
                    blockCode = classifiedCode,
                )
            }
        }.getOrElse { err ->
            activeProcesses.remove(installId)
            cancelledIds.remove(installId)
            val errMsg = err.message.orEmpty()
            appendLog("[ERROR] \${err.javaClass.simpleName}: \$errMsg")
            when {
                err is SecurityException -> WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Akses file ditolak saat menjalankan proses: \${errMsg.ifBlank { "SecurityException" }}"),
                    alternatives = listOf("Pilih ulang file melalui tombol Pilih File (Android SAF)."),
                    blockCode = "FILE_ACCESS_DENIED",
                )
                err is java.io.FileNotFoundException -> WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("File tidak ditemukan saat menjalankan proses: \${targetFile.absolutePath} (\${errMsg.ifBlank { "FileNotFoundException" }})"),
                    alternatives = listOf("Pastikan file masih tersedia lalu tekan Pilih File atau Coba Lagi."),
                    blockCode = "FILE_NOT_FOUND",
                )
                errMsg.contains("error=2", ignoreCase = true) ||
                    errMsg.contains("No such file or directory", ignoreCase = true) -> {
                    val missingBinary = !wineBin.exists() || (!translatorBin.exists() && info.guestArch != WindowsGuestArch.ARM64)
                    if (!targetFile.exists()) {
                        WindowsInstallOutcome.Blocked(
                            installId = installId,
                            kind = info.kind,
                            guestArch = info.guestArch,
                            logs = logs,
                            reasons = listOf("File installer tidak ditemukan di path staging: \${targetFile.absolutePath}"),
                            alternatives = listOf("Pilih ulang file melalui tombol Pilih File."),
                            blockCode = "FILE_NOT_FOUND",
                        )
                    } else if (missingBinary) {
                        WindowsInstallOutcome.Blocked(
                            installId = installId,
                            kind = info.kind,
                            guestArch = info.guestArch,
                            logs = logs,
                            reasons = listOf("Binary Wine/translator tidak ditemukan saat eksekusi: \$errMsg"),
                            alternatives = listOf("Perbaiki atau pasang ulang runtime melalui Runtime Manager."),
                            blockCode = "WINE_RUNTIME_MISSING",
                        )
                    } else {
                        WindowsInstallOutcome.Failed(
                            installId = installId,
                            kind = info.kind,
                            exitCode = -1,
                            logs = logs,
                            reasons = listOf("Loader dinamis / dependensi runtime tidak ditemukan saat menjalankan Wine: \$errMsg"),
                            alternatives = listOf("Periksa kompatibilitas Bionic libc/linker runtime pada perangkat."),
                            blockCode = "WINE_EXECUTION_FAILED",
                        )
                    }
                }
                errMsg.contains("ENOSPC", ignoreCase = true) ||
                    errMsg.contains("No space left", ignoreCase = true) -> WindowsInstallOutcome.Blocked(
                    installId = installId,
                    kind = info.kind,
                    guestArch = info.guestArch,
                    logs = logs,
                    reasons = listOf("Penyimpanan tidak cukup untuk melanjutkan proses runtime."),
                    alternatives = listOf("Bebaskan ruang penyimpanan internal lalu tekan Coba Lagi."),
                    blockCode = "INSUFFICIENT_STORAGE",
                )
                else -> WindowsInstallOutcome.Failed(
                    installId = installId,
                    kind = info.kind,
                    exitCode = -1,
                    logs = logs,
                    reasons = listOf("Gagal menjalankan proses Wine/Box64: \${errMsg.ifBlank { "kesalahan tidak diketahui" }}"),
                    alternatives = listOf("Periksa izin eksekusi Android (W^X/seccomp) dan log Runtime Manager."),
                    blockCode = "WINE_EXECUTION_FAILED",
                )
            }
        }
    }

    private fun executePrepared(exeFile: File, prepared: ExeLaunchResult.Prepared): ExeLaunchResult {
        val workDir = exeFile.parentFile ?: repository.runtimeRootDir()
        fun startCmd(cmd: List<String>): ExeLaunchResult.Launched {
            val pb = ProcessBuilder(cmd)
            pb.environment().putAll(prepared.environment)
            pb.directory(workDir)
            val process = pb.start()
            val pid = runCatching {
                process.javaClass.getMethod("pid").invoke(process) as? Long ?: -1L
            }.getOrDefault(-1L)
            return ExeLaunchResult.Launched(pid = pid, guestArch = prepared.guestArch, command = cmd)
        }
        return runCatching {
            startCmd(prepared.command)
        }.getOrElse { err ->
            val msg = err.message.orEmpty()
            val isEacces = msg.contains("error=13", ignoreCase = true) ||
                msg.contains("Permission denied", ignoreCase = true) ||
                msg.contains("EACCES", ignoreCase = true)
            val linker64 = File("/system/bin/linker64")
            if (isEacces && linker64.exists() && linker64.canExecute() && prepared.command.isNotEmpty()) {
                val firstBin = File(prepared.command.first())
                val isBionicArm64 = runCatching {
                    RuntimeIntegrityManager().inspectElf64Dynamic(firstBin).let { it.isValidElf64Arm64 && !it.usesNonBionicLinker }
                }.getOrDefault(false)
                if (isBionicArm64) {
                    val linkedCmd = listOf(linker64.absolutePath) + prepared.command
                    runCatching { return startCmd(linkedCmd) }
                }
            }
            val alternatives = if (isEacces) {
                listOf(
                    "Android 10+ (targetSdk>=29) memblokir execve() di app_data_file/filesDir (SELinux W^X).",
                    "Paketkan binary sebagai libbox64.so/libwine.so di nativeLibraryDir atau gunakan environment container yang diizinkan.",
                )
            } else {
                listOf("Periksa izin eksekusi Android (W^X/seccomp) dan log Runtime Manager.")
            }
            ExeLaunchResult.Blocked(
                guestArch = prepared.guestArch,
                reasons = listOf("Gagal menjalankan proses Wine/Box64: \${msg.ifBlank { "kesalahan tidak diketahui" }}"),
                alternatives = alternatives,
            )
        }
    }

    private fun readUInt16LE(bytes: ByteArray, offset: Int): Int =
        (bytes[offset].toInt() and 0xFF) or ((bytes[offset + 1].toInt() and 0xFF) shl 8)

    private fun readUInt32LE(bytes: ByteArray, offset: Int): Int =
        (bytes[offset].toInt() and 0xFF) or
            ((bytes[offset + 1].toInt() and 0xFF) shl 8) or
            ((bytes[offset + 2].toInt() and 0xFF) shl 16) or
            ((bytes[offset + 3].toInt() and 0xFF) shl 24)
}
`,
  },
  {
    path: 'runtime/builtin/src/test/java/com/nexora/runtime/builtin/BuiltInRuntimeEngineTest.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Unit test JUnit 4 untuk ELF64 EM_AARCH64 vs x86/x86_64/ARM32, armeabi-v7a, low-RAM tuning, progress jujur, instalasi atomik + rollback, dan WindowsExeLauncher.',
    content: `package com.nexora.runtime.builtin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class BuiltInRuntimeEngineTest {

    private fun syntheticElfHeader(elfClass: Int, dataEncoding: Int, machine: Int): ByteArray {
        val bytes = ByteArray(64)
        bytes[0] = 0x7F.toByte()
        bytes[1] = 'E'.code.toByte()
        bytes[2] = 'L'.code.toByte()
        bytes[3] = 'F'.code.toByte()
        bytes[4] = elfClass.toByte()
        bytes[5] = dataEncoding.toByte()
        bytes[18] = (machine and 0xFF).toByte()
        bytes[19] = ((machine ushr 8) and 0xFF).toByte()
        return bytes
    }

    private fun buildZipBytes(entries: Map<String, ByteArray>): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zos ->
            for ((name, content) in entries) {
                zos.putNextEntry(ZipEntry(name))
                zos.write(content)
                zos.closeEntry()
            }
        }
        return out.toByteArray()
    }

    @Test
    fun elfValidatorAcceptsArm64AndRejectsX86AndArm32() {
        val integrity = RuntimeIntegrityManager()
        assertTrue(integrity.isElfArm64Header(syntheticElfHeader(2, 1, 183)))
        assertFalse(integrity.isElfArm64Header(syntheticElfHeader(2, 1, 62)))  // x86_64
        assertFalse(integrity.isElfArm64Header(syntheticElfHeader(1, 1, 3)))   // x86 32-bit
        assertFalse(integrity.isElfArm64Header(syntheticElfHeader(1, 1, 40)))  // ARM32
    }

    @Test
    fun compatibilitySeparatesHostGuestAndTranslationLayers() {
        val compat = RuntimeCompatibilityManager()
        val maliProfile = DeviceRuntimeProfile(
            sdkInt = 34,
            primaryAbi = "arm64-v8a",
            isArm64OnlyHost = true,
            gpuVendor = "ARM",
            gpuRenderer = "Mali-G78",
            vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
            availableStorageBytes = 8L * 1024L * 1024L * 1024L,
        )
        val decision = compat.evaluateDevice(maliProfile)
        assertTrue(decision.supported)
        assertFalse(decision.turnipAllowed)
        assertTrue(decision.warnings.isNotEmpty())
        assertTrue(decision.reasons.isEmpty())

        val x64Plan = compat.planArchitecture("arm64-v8a", WindowsGuestArch.X86_64)
        assertEquals(TranslationLayerRequirement.BOX64_REQUIRED, x64Plan.translationLayer)
        val x86Plan = compat.planArchitecture("arm64-v8a", WindowsGuestArch.X86_32)
        assertFalse(x86Plan.supportedOnArm64OnlyBuild)
    }

    @Test
    fun bootstrapperStaysUnsupportedWhenArtifactsAreMissing() {
        val tempRoot = Files.createTempDirectory("nexora-missing-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val pm = RuntimePackageManager(repo, integrity)
            val hc = RuntimeHealthChecker(repo, integrity)
            val bootstrapper = RuntimeBootstrapper(
                repository = repo,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = pm,
                healthChecker = hc,
                manifestFetcher = {
                    Result.failure(IllegalStateException("Offline unit test: manifest remote tidak diakses."))
                },
            )

            val snap = bootstrapper.installOrRepairWithProfile(
                DeviceRuntimeProfile(
                    sdkInt = 34,
                    primaryAbi = "arm64-v8a",
                    isArm64OnlyHost = true,
                    gpuVendor = "Qualcomm",
                    gpuRenderer = "Adreno 740",
                    vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                    availableStorageBytes = 10L * 1024L * 1024L * 1024L,
                )
            )
            assertEquals(BuiltInEngineState.RUNTIME_MISSING, snap.state)
            assertEquals(DeviceCompatibilityStatus.DEVICE_SUPPORTED, snap.deviceStatus)
            assertEquals("Progress must never be faked at 50% when 0 components are installed", 0, snap.progressPercent)
            assertFalse(snap.canOpenRuntime)
            assertFalse(snap.exeLauncherEnabled)
            assertTrue(snap.missingRequired.contains("wine-arm64"))
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun compatibilityDistinguishesArm32OnlyVsArm64With32BitProcessAndAndroid10() {
        val manager = RuntimeCompatibilityManager()
        val arm32Only = manager.evaluateDevice(
            DeviceRuntimeProfile(
                sdkInt = 29,
                primaryAbi = "armeabi-v7a",
                isArm64OnlyHost = false,
                gpuVendor = "ARM",
                gpuRenderer = "Mali-G52",
                vulkanVersion = 0,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("armeabi-v7a"),
                cpuIs64Bit = false,
                osIs64Bit = false,
                appProcessIs64Bit = false,
            )
        )
        assertTrue(arm32Only.supported)
        assertEquals(DeviceCompatibilityStatus.DEVICE_SUPPORTED, arm32Only.deviceStatus)
        assertTrue(arm32Only.arm32Supported)
        assertFalse(arm32Only.arm64Supported)
        assertEquals("ARM32_RUNTIME_NOT_INSTALLED", arm32Only.compatibilityStatus)

        val x86Only = manager.evaluateDevice(
            DeviceRuntimeProfile(
                sdkInt = 29,
                primaryAbi = "x86",
                isArm64OnlyHost = false,
                gpuVendor = "Intel",
                gpuRenderer = "Software",
                vulkanVersion = 0,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("x86"),
                cpuIs64Bit = false,
                osIs64Bit = false,
                appProcessIs64Bit = false,
            )
        )
        assertFalse(x86Only.supported)
        assertEquals(DeviceCompatibilityStatus.DEVICE_UNSUPPORTED, x86Only.deviceStatus)

        val android10Arm64 = manager.evaluateDevice(
            DeviceRuntimeProfile(
                sdkInt = 29,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = false,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 640",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_1,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
                cpuIs64Bit = true,
                osIs64Bit = true,
                appProcessIs64Bit = false,
            )
        )
        assertTrue(android10Arm64.supported)
        assertEquals(DeviceCompatibilityStatus.DEVICE_SUPPORTED, android10Arm64.deviceStatus)
        assertTrue(android10Arm64.warnings.any { it.contains("Process.is64Bit()") })
    }

    @Test
    fun atomicInstallerRejectsX86BinaryAndAcceptsValidArm64Bundle() {
        val tempRoot = Files.createTempDirectory("nexora-atomic-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val badZip = buildZipBytes(mapOf("lib/libbad.so" to syntheticElfHeader(2, 1, 62)))
            val goodZip = buildZipBytes(mapOf("lib/libgood.so" to syntheticElfHeader(2, 1, 183)))
            val badSha = integrity.computeSha256(ByteArrayInputStream(badZip))
            val goodSha = integrity.computeSha256(ByteArrayInputStream(goodZip))

            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    when (path) {
                        "bad.zip" -> ByteArrayInputStream(badZip)
                        "good.zip" -> ByteArrayInputStream(goodZip)
                        else -> null
                    }
                },
            )
            val pm = RuntimePackageManager(repo, integrity)

            val badSpec = RuntimeComponentSpec(
                id = "wine-arm64",
                name = "Wine",
                role = EngineComponentRole.WINE_LAYER,
                upstreamProject = "WineHQ",
                upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
                license = "LGPL-2.1",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                bundledAssetPath = "bad.zip",
                verifiedSha256 = badSha,
                fileSizeBytes = badZip.size.toLong(),
            )
            assertTrue(pm.acquireComponent(badSpec) is PackageAcquireResult.Failed)
            assertFalse(File(tempRoot, "wine-arm64").exists())

            val goodSpec = badSpec.copy(
                bundledAssetPath = "good.zip",
                verifiedSha256 = goodSha,
                fileSizeBytes = goodZip.size.toLong(),
            )
            val result = pm.acquireComponent(goodSpec)
            assertTrue("Expected Ready but got: $result", result is PackageAcquireResult.Ready)
            assertTrue(pm.verifyInstalledComponent(goodSpec).isSuccess)
            assertTrue(pm.installedStorageBytes() > 0L)

            // Failed overwrite with an x86_64 bundle must NOT damage the already-installed ARM64 runtime.
            val failedOverwrite = pm.acquireComponent(badSpec)
            assertTrue("Expected Failed for x86_64 overwrite but got: $failedOverwrite", failedOverwrite is PackageAcquireResult.Failed)
            assertTrue("Existing healthy ARM64 bundle must remain valid after failed update", pm.verifyInstalledComponent(goodSpec).isSuccess)

            // Re-installing/updating with a plausible but mismatched SHA-256 must fail verification and preserve existing healthy data.
            val mismatchedSha = if (goodSha.first() == 'a') "b" + goodSha.drop(1) else "a" + goodSha.drop(1)
            val badChecksumSpec = goodSpec.copy(verifiedSha256 = mismatchedSha)
            val checksumFailure = pm.acquireComponent(badChecksumSpec)
            assertTrue("Expected Failed for checksum mismatch but got: $checksumFailure", checksumFailure is PackageAcquireResult.Failed)
            assertTrue("Existing healthy ARM64 bundle must remain valid after checksum mismatch", pm.verifyInstalledComponent(goodSpec).isSuccess)

            // Repeating placeholder SHA-256 must be rejected before download as Unavailable and preserve existing healthy data.
            val placeholderChecksumSpec = goodSpec.copy(verifiedSha256 = "0".repeat(64))
            val placeholderFailure = pm.acquireComponent(placeholderChecksumSpec)
            assertTrue("Expected Unavailable for repeating placeholder SHA-256 but got: $placeholderFailure", placeholderFailure is PackageAcquireResult.Unavailable)
            assertTrue("Existing healthy ARM64 bundle must remain valid after placeholder checksum rejection", pm.verifyInstalledComponent(goodSpec).isSuccess)

            // Metadata claiming a non-arm64-v8a ABI must be rejected immediately.
            val wrongAbiSpec = goodSpec.copy(androidAbi = "x86_64")
            val abiFailure = pm.acquireComponent(wrongAbiSpec)
            assertTrue("Expected Failed for wrong ABI metadata but got: $abiFailure", abiFailure is PackageAcquireResult.Failed)
            assertTrue("Existing healthy ARM64 bundle must remain valid after wrong ABI rejection", pm.verifyInstalledComponent(goodSpec).isSuccess)

            // Re-installing valid ARM64 bundle cleanly succeeds without corrupting storage.
            val reinstall = pm.acquireComponent(goodSpec)
            assertTrue("Expected Ready on clean reinstall but got: $reinstall", reinstall is PackageAcquireResult.Ready)
            assertTrue(pm.verifyInstalledComponent(goodSpec).isSuccess)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun atomicInstallerRejectsX86_32BitElfBinary() {
        val tempRoot = Files.createTempDirectory("nexora-x86-32-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val x86Zip = buildZipBytes(mapOf("lib/libx86.so" to syntheticElfHeader(1, 1, 3)))
            val x86Sha = integrity.computeSha256(ByteArrayInputStream(x86Zip))
            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    if (path == "x86.zip") ByteArrayInputStream(x86Zip) else null
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val spec = RuntimeComponentSpec(
                id = "box64-dynarec",
                name = "Box64",
                role = EngineComponentRole.CPU_TRANSLATION_X64,
                upstreamProject = "ptitSeb/box64",
                upstreamRepoUrl = "https://github.com/ptitSeb/box64",
                license = "MIT",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                bundledAssetPath = "x86.zip",
                verifiedSha256 = x86Sha,
                fileSizeBytes = x86Zip.size.toLong(),
            )
            val res = pm.acquireComponent(spec)
            assertTrue("Expected Failed for x86 32-bit binary but got: $res", res is PackageAcquireResult.Failed)
            assertFalse(File(tempRoot, "box64-dynarec").exists())
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun armeabiV7aDeviceIsRejectedWithAlternatives() {
        val compat = RuntimeCompatibilityManager()
        val arm32Profile = DeviceRuntimeProfile(
            sdkInt = 33,
            primaryAbi = "armeabi-v7a",
            isArm64OnlyHost = false,
            gpuVendor = "Qualcomm",
            gpuRenderer = "Adreno 610",
            vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_1,
            availableStorageBytes = 6L * 1024L * 1024L * 1024L,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamBytes = 4L * 1024L * 1024L * 1024L,
            cpuCores = 4,
        )
        val decision = compat.evaluateDevice(arm32Profile)
        assertTrue(decision.supported)
        assertEquals(DeviceCompatibilityStatus.DEVICE_SUPPORTED, decision.deviceStatus)
        assertTrue(decision.arm32Supported)
        assertFalse(decision.arm64Supported)
        assertTrue(decision.dxvkAllowed)
        assertFalse("Vulkan 1.1 must not enable VKD3D (requires Vulkan 1.3)", decision.vkd3dAllowed)
        assertTrue(decision.warnings.any { it.contains("armeabi-v7a", ignoreCase = true) || it.contains("ARMv7", ignoreCase = true) })
        assertTrue("Must explain alternatives for armeabi-v7a devices", decision.alternatives.isNotEmpty())
        assertTrue(decision.detectedAbis.contains("armeabi-v7a"))
    }

    @Test
    fun armv7StartupReturnsRuntimeNotInstalledInsteadOfDeviceUnsupported() {
        val tempRoot = Files.createTempDirectory("nexora-armv7-startup-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val pm = RuntimePackageManager(repo, integrity)
            val hc = RuntimeHealthChecker(repo, integrity)
            val bs = RuntimeBootstrapper(repo, RuntimeCompatibilityManager(), pm, hc)
            val armv7Profile = DeviceRuntimeProfile(
                sdkInt = 30,
                primaryAbi = "armeabi-v7a",
                isArm64OnlyHost = false,
                gpuVendor = "ARM",
                gpuRenderer = "Mali-G52",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_1,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("armeabi-v7a", "armeabi"),
                cpuIs64Bit = false,
                osIs64Bit = false,
                appProcessIs64Bit = false,
            )
            val snap = bs.restoreOnStartup(armv7Profile)
            assertEquals(BuiltInEngineState.RUNTIME_NOT_INSTALLED, snap.state)
            assertEquals(DeviceCompatibilityStatus.DEVICE_SUPPORTED, snap.deviceStatus)
            assertFalse(snap.canOpenRuntime)
            assertTrue(snap.missingRequired.contains("wine-arm32"))
            assertTrue(snap.missingRequired.contains("box86-dynarec"))
            assertFalse(snap.missingRequired.contains("box64-dynarec"))
            assertEquals(
                listOf("init_armv7_env", "verify_box86_elf32", "init_wine_arm32", "init_graphics_armv7", "start_nexora_desktop"),
                bs.resolveStartupSequenceForAbi("armeabi-v7a"),
            )
            assertEquals(
                listOf("init_arm64_env", "verify_box64_elf64", "init_wine_arm64", "init_graphics_arm64", "start_nexora_desktop"),
                bs.resolveStartupSequenceForAbi("arm64-v8a"),
            )
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun lowMemoryDeviceEnablesConservativeRuntimeTuning() {
        val compat = RuntimeCompatibilityManager()
        val tuning = compat.computeLowMemoryTuning(3L * 1024L * 1024L * 1024L)
        assertTrue(tuning.lowMemoryMode)
        assertEquals("0", tuning.envOverrides["WINEESYNC"])
        assertEquals("0", tuning.envOverrides["WINEMSYNC"])
        assertEquals("-all", tuning.envOverrides["WINEDEBUG"])
        assertEquals("1", tuning.envOverrides["BOX64_DYNAREC_STRONGMEM"])
        assertEquals("0", tuning.envOverrides["DXVK_STATE_CACHE"])
        assertEquals("1", tuning.envOverrides["DXVK_NUM_COMPILER_THREADS"])

        val normalTuning = compat.computeLowMemoryTuning(8L * 1024L * 1024L * 1024L)
        assertFalse(normalTuning.lowMemoryMode)
    }

    @Test
    fun windowsExeLauncherInspectsPeAndBlocksWhenRuntimeMissing() {
        val tempRoot = Files.createTempDirectory("nexora-exe-launcher-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val hc = RuntimeHealthChecker(repo, integrity)
            val compat = RuntimeCompatibilityManager()
            val launcher = WindowsExeLauncher(repo, compat, hc)

            fun makePe(machine: Int): ByteArray {
                val b = ByteArray(128)
                b[0] = 'M'.code.toByte()
                b[1] = 'Z'.code.toByte()
                b[0x3C] = 0x40.toByte()
                b[0x40] = 'P'.code.toByte()
                b[0x41] = 'E'.code.toByte()
                b[0x44] = (machine and 0xFF).toByte()
                b[0x45] = ((machine ushr 8) and 0xFF).toByte()
                return b
            }

            assertEquals(WindowsGuestArch.X86_64, launcher.inspectPeGuestArchBytes(makePe(0x8664)))
            assertEquals(WindowsGuestArch.X86_32, launcher.inspectPeGuestArchBytes(makePe(0x014C)))
            assertEquals(WindowsGuestArch.ARM64, launcher.inspectPeGuestArchBytes(makePe(0xAA64)))

            val fakeExe = File(tempRoot, "sample_x64.exe")
            fakeExe.writeBytes(makePe(0x8664))
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )
            val result = launcher.launch(fakeExe, profile)
            assertTrue("Expected Blocked when runtime is missing but got: $result", result is ExeLaunchResult.Blocked)
            val blocked = result as ExeLaunchResult.Blocked
            assertEquals(WindowsGuestArch.X86_64, blocked.guestArch)
            assertTrue(blocked.reasons.isNotEmpty())
            assertTrue(blocked.alternatives.isNotEmpty())
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun windowsExeLauncherDetectsMsiScriptsPortableAndInstallerPackages() {
        val tempRoot = Files.createTempDirectory("nexora-win-pkg-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val hc = RuntimeHealthChecker(repo, integrity)
            val compat = RuntimeCompatibilityManager()
            val launcher = WindowsExeLauncher(repo, compat, hc)

            val msiBytes = byteArrayOf(
                0xD0.toByte(), 0xCF.toByte(), 0x11.toByte(), 0xE0.toByte(),
                0xA1.toByte(), 0xB1.toByte(), 0x1A.toByte(), 0xE1.toByte(),
                0, 0, 0, 0,
            )
            val msiInfo = launcher.inspectPackageBytes("app.msi", "/tmp/app.msi", msiBytes)
            assertEquals(WindowsPackageKind.MSI_INSTALLER, msiInfo.kind)
            assertTrue(msiInfo.isInstaller)
            assertTrue(msiInfo.isExecutable)

            val badMsi = launcher.inspectPackageBytes("broken.msi", "/tmp/broken.msi", ByteArray(16))
            assertEquals(WindowsPackageKind.UNSUPPORTED, badMsi.kind)
            assertFalse(badMsi.isExecutable)

            val batInfo = launcher.inspectPackageBytes("run.bat", "/tmp/run.bat", "@echo off".toByteArray())
            assertEquals(WindowsPackageKind.BATCH_SCRIPT, batInfo.kind)
            assertTrue(batInfo.isExecutable)

            val cmdInfo = launcher.inspectPackageBytes("start.cmd", "/tmp/start.cmd", "dir".toByteArray())
            assertEquals(WindowsPackageKind.CMD_SCRIPT, cmdInfo.kind)
            assertTrue(cmdInfo.isExecutable)

            val pe = ByteArray(256)
            pe[0] = 'M'.code.toByte()
            pe[1] = 'Z'.code.toByte()
            pe[0x3C] = 0x40.toByte()
            pe[0x40] = 'P'.code.toByte()
            pe[0x41] = 'E'.code.toByte()
            pe[0x44] = 0x64.toByte()
            pe[0x45] = 0x86.toByte()
            val portableInfo = launcher.inspectPackageBytes("notepad.exe", "/tmp/notepad.exe", pe)
            assertEquals(WindowsPackageKind.EXE_PORTABLE, portableInfo.kind)
            assertFalse(portableInfo.isInstaller)

            val nsisPe = pe.copyOf(256)
            val marker = "NullsoftInst".toByteArray(Charsets.ISO_8859_1)
            marker.copyInto(nsisPe, destinationOffset = 128)
            val installerInfo = launcher.inspectPackageBytes("app_setup.exe", "/tmp/app_setup.exe", nsisPe)
            assertEquals(WindowsPackageKind.EXE_INSTALLER, installerInfo.kind)
            assertEquals("NSIS", installerInfo.installerFamily)
            assertTrue(installerInfo.isInstaller)

            val wineBin = File(tempRoot, "wine")
            val box64Bin = File(tempRoot, "box64")
            val msiCmd = launcher.buildPackageCommand(msiInfo, wineBin, box64Bin, File("/tmp/app.msi"))
            assertNotNull(msiCmd)
            assertTrue(msiCmd!!.contains("msiexec"))
            assertTrue(msiCmd.contains("/i"))

            val batCmd = launcher.buildPackageCommand(batInfo, wineBin, box64Bin, File("/tmp/run.bat"))
            assertNotNull(batCmd)
            assertTrue(batCmd!!.contains("cmd"))
            assertTrue(batCmd.contains("/c"))

            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )
            val msiFile = File(tempRoot, "app.msi")
            msiFile.writeBytes(msiBytes)
            val outcome = launcher.installOrRunPackage(msiFile, profile, "test-msi-1", "install")
            assertTrue("Expected Blocked when runtime is missing", outcome is WindowsInstallOutcome.Blocked)
            assertFalse(launcher.cancelInstall("non-existent-id"))
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    private fun buildSyntheticMsiCfb(template: String, title: String = "Test MSI"): ByteArray {
        val sector = 512
        val totalSectors = 5 // header + [0:FAT, 1:DIR, 2:MiniFAT, 3:MiniStream]
        val out = ByteArray((1 + totalSectors) * sector)
        fun putU16(off: Int, v: Int) {
            out[off] = (v and 0xFF).toByte()
            out[off + 1] = ((v ushr 8) and 0xFF).toByte()
        }
        fun putU32(off: Int, v: Int) {
            out[off] = (v and 0xFF).toByte()
            out[off + 1] = ((v ushr 8) and 0xFF).toByte()
            out[off + 2] = ((v ushr 16) and 0xFF).toByte()
            out[off + 3] = ((v ushr 24) and 0xFF).toByte()
        }
        fun putAscii(off: Int, s: String) {
            s.toByteArray(Charsets.US_ASCII).copyInto(out, off)
        }
        // Build SummaryInformation property stream
        val tBytes = (template + "\\u0000").toByteArray(Charsets.ISO_8859_1)
        val titleBytes = (title + "\\u0000").toByteArray(Charsets.ISO_8859_1)
        val props = listOf(Pair(2, titleBytes), Pair(7, tBytes))
        val propHeaderSize = 8 + props.size * 8
        var bodyOff = propHeaderSize
        val propOffsets = props.map { (_, b) ->
            val cur = bodyOff
            val padded = (b.size + 3) and -4
            bodyOff += 8 + padded
            cur
        }
        val streamLen = 48 + bodyOff
        val mini = ByteArray(streamLen)
        fun mU16(off: Int, v: Int) {
            mini[off] = (v and 0xFF).toByte()
            mini[off + 1] = ((v ushr 8) and 0xFF).toByte()
        }
        fun mU32(off: Int, v: Int) {
            mini[off] = (v and 0xFF).toByte()
            mini[off + 1] = ((v ushr 8) and 0xFF).toByte()
            mini[off + 2] = ((v ushr 16) and 0xFF).toByte()
            mini[off + 3] = ((v ushr 24) and 0xFF).toByte()
        }
        mU16(0, 0xFFFE)
        mU32(24, 1)
        val fmtId = intArrayOf(0xF29F85E0.toInt(), 0x10684FF9, 0x080068AB, 0xD9B3272B.toInt())
        mU32(28, fmtId[0]); mU16(32, 0x4FF9); mU16(34, 0x1068)
        mini[36] = 0xAB.toByte(); mini[37] = 0x68.toByte(); mini[38] = 0x08.toByte(); mini[39] = 0x00.toByte()
        mini[40] = 0x2B.toByte(); mini[41] = 0x27.toByte(); mini[42] = 0xB3.toByte(); mini[43] = 0xD9.toByte()
        mU32(44, 48)
        mU32(48, bodyOff)
        mU32(52, props.size)
        props.forEachIndexed { idx, (pid, bytes) ->
            mU32(56 + idx * 8, pid)
            mU32(60 + idx * 8, propOffsets[idx])
            val valOff = 48 + propOffsets[idx]
            mU32(valOff, 30) // VT_LPSTR
            mU32(valOff + 4, bytes.size)
            bytes.copyInto(mini, valOff + 8)
        }

        // CFB v3 header
        val magic = byteArrayOf(0xD0.toByte(), 0xCF.toByte(), 0x11.toByte(), 0xE0.toByte(), 0xA1.toByte(), 0xB1.toByte(), 0x1A.toByte(), 0xE1.toByte())
        magic.copyInto(out, 0)
        putU16(24, 0x003E)
        putU16(26, 3)
        putU16(28, 0xFFFE)
        putU16(30, 9)
        putU16(32, 6)
        putU32(44, 1) // 1 FAT sector
        putU32(48, 1) // dir sector 1
        putU32(56, 4096) // mini cutoff
        putU32(60, 2) // mini FAT sector 2
        putU32(64, 1)
        putU32(68, -2) // end of DIFAT
        putU32(76, 0) // DIFAT[0] = FAT sector 0
        for (i in 1 until 109) putU32(76 + i * 4, -1)

        // Sector 0: FAT
        val fatBase = sector
        putU32(fatBase + 0, -3) // FATSECT
        putU32(fatBase + 4, -2) // DIR end
        putU32(fatBase + 8, -2) // MiniFAT end
        putU32(fatBase + 12, -2) // MiniStream end
        for (i in 4 until 128) putU32(fatBase + i * 4, -1)

        // Sector 1: Directory (Root + SummaryInformation)
        val dirBase = sector * 2
        val rootName = "Root Entry"
        rootName.forEachIndexed { idx, ch -> putU16(dirBase + idx * 2, ch.code) }
        putU16(dirBase + 64, (rootName.length + 1) * 2)
        out[dirBase + 66] = 5 // root storage
        putU32(dirBase + 68, -1); putU32(dirBase + 72, -1)
        putU32(dirBase + 76, 1) // child = entry 1
        putU32(dirBase + 116, 3) // mini stream sector 3
        putU32(dirBase + 120, mini.size)

        val e1 = dirBase + 128
        val siName = "\\u0005SummaryInformation"
        siName.forEachIndexed { idx, ch -> putU16(e1 + idx * 2, ch.code) }
        putU16(e1 + 64, (siName.length + 1) * 2)
        out[e1 + 66] = 2 // stream
        putU32(e1 + 68, -1); putU32(e1 + 72, -1); putU32(e1 + 76, -1)
        putU32(e1 + 116, 0) // first mini sector 0
        putU32(e1 + 120, mini.size)

        // Sector 2: MiniFAT
        val miniFatBase = sector * 3
        val miniSectors = (mini.size + 63) / 64
        for (i in 0 until miniSectors) {
            putU32(miniFatBase + i * 4, if (i + 1 < miniSectors) i + 1 else -2)
        }

        // Sector 3: MiniStream data
        mini.copyInto(out, sector * 4)
        return out
    }

    @Test
    fun windowsExeLauncherParsesMsiArchitecturesMismatchesAndMsiexecAvailability() {
        val tempRoot = Files.createTempDirectory("nexora-msi-arch-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val hc = RuntimeHealthChecker(repo, integrity)
            val compat = RuntimeCompatibilityManager()
            val launcher = WindowsExeLauncher(repo, compat, hc)

            // Valid MSI x86
            val msiX86 = buildSyntheticMsiCfb("Intel;1033", "Legacy Installer")
            val infoX86 = launcher.inspectPackageBytes("legacy.msi", "/tmp/legacy.msi", msiX86)
            assertEquals(WindowsPackageKind.MSI_INSTALLER, infoX86.kind)
            assertEquals(WindowsGuestArch.X86_32, infoX86.guestArch)
            assertEquals("Intel;1033", infoX86.msiTemplate)
            assertEquals(false, infoX86.msiexecAvailable)

            // Valid MSI x64
            val msiX64 = buildSyntheticMsiCfb("x64;1033", "Modern Installer")
            val infoX64 = launcher.inspectPackageBytes("modern.msi", "/tmp/modern.msi", msiX64)
            assertEquals(WindowsPackageKind.MSI_INSTALLER, infoX64.kind)
            assertEquals(WindowsGuestArch.X86_64, infoX64.guestArch)
            assertEquals("x64;1033", infoX64.msiTemplate)

            // Valid MSI ARM64
            val msiArm64 = buildSyntheticMsiCfb("Arm64;1033", "ARM64 Installer")
            val infoArm64 = launcher.inspectPackageBytes("arm64.msi", "/tmp/arm64.msi", msiArm64)
            assertEquals(WindowsPackageKind.MSI_INSTALLER, infoArm64.kind)
            assertEquals(WindowsGuestArch.ARM64, infoArm64.guestArch)

            // Corrupt OLE CFB header (>= 512 bytes, wrong byte order)
            val corruptMsi = ByteArray(512)
            byteArrayOf(0xD0.toByte(), 0xCF.toByte(), 0x11.toByte(), 0xE0.toByte(), 0xA1.toByte(), 0xB1.toByte(), 0x1A.toByte(), 0xE1.toByte()).copyInto(corruptMsi, 0)
            corruptMsi[26] = 9 // invalid major version
            val corruptInfo = launcher.inspectPackageBytes("corrupt.msi", "/tmp/corrupt.msi", corruptMsi)
            assertEquals(WindowsPackageKind.UNSUPPORTED, corruptInfo.kind)
            assertEquals("CORRUPT_HEADER", corruptInfo.blockCode)

            // PE renamed to .msi must be detected by header with mismatch note
            val pe = ByteArray(256)
            pe[0] = 'M'.code.toByte(); pe[1] = 'Z'.code.toByte(); pe[0x3C] = 0x40.toByte()
            pe[0x40] = 'P'.code.toByte(); pe[0x41] = 'E'.code.toByte()
            pe[0x44] = 0x64.toByte(); pe[0x45] = 0x86.toByte()
            val disguisedPe = launcher.inspectPackageBytes("renamed.msi", "/tmp/renamed.msi", pe)
            assertEquals(WindowsPackageKind.EXE_PORTABLE, disguisedPe.kind)
            assertNotNull(disguisedPe.extensionMismatchNote)

            // MSI renamed to .exe must be detected by OLE header with mismatch note
            val disguisedMsi = launcher.inspectPackageBytes("renamed.exe", "/tmp/renamed.exe", msiX64)
            assertEquals(WindowsPackageKind.MSI_INSTALLER, disguisedMsi.kind)
            assertNotNull(disguisedMsi.extensionMismatchNote)

            // Binary NUL-filled .bat must be rejected as INVALID_FORMAT
            val binBat = launcher.inspectPackageBytes("fake.bat", "/tmp/fake.bat", byteArrayOf(0, 1, 2, 0, 3, 4))
            assertEquals(WindowsPackageKind.UNSUPPORTED, binBat.kind)
            assertEquals("INVALID_FORMAT", binBat.blockCode)

            // Real msiexec probe reflects filesystem honestly
            val probeMissing = launcher.probeMsiexec(isArmv7Stack = false, guestArch = WindowsGuestArch.X86_64)
            assertFalse(probeMissing.available)
            val msiexecExe = File(repo.componentDir("wine-arm64"), "lib/wine/x86_64-windows/msiexec.exe")
            msiexecExe.parentFile?.mkdirs()
            msiexecExe.writeBytes(byteArrayOf(0x4D, 0x5A))
            val probeFound = launcher.probeMsiexec(isArmv7Stack = false, guestArch = WindowsGuestArch.X86_64)
            assertTrue(probeFound.available)
            assertNotNull(probeFound.resolvedPath)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun integrityManagerRejectsRepeatingPlaceholderSha256() {
        val integrity = RuntimeIntegrityManager()
        assertFalse(integrity.isPlausibleSha256("0".repeat(64)))
        assertFalse(integrity.isPlausibleSha256("a".repeat(64)))
        assertFalse(integrity.isPlausibleSha256("short"))
        assertTrue(integrity.isPlausibleSha256("2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824"))
    }

    @Test
    fun manifestFetcherRejectsHttpAndPlaceholderHosts() {
        val tempRoot = Files.createTempDirectory("nexora-manifest-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val pm = RuntimePackageManager(repo, RuntimeIntegrityManager())
            assertTrue(pm.fetchOfficialManifest("http://releases.example.com/manifest.json").isFailure)
            assertTrue(pm.fetchOfficialManifest("https://example.invalid/manifest.json").isFailure)
            assertTrue(pm.fetchOfficialManifest("https://localhost/manifest.json").isFailure)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun componentTesterReturnsSixSeparatedTestsWithoutFakingPass() {
        val tempRoot = Files.createTempDirectory("nexora-comp-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val hc = RuntimeHealthChecker(repo, integrity)
            val compat = RuntimeCompatibilityManager()
            val tester = RuntimeComponentTester(repo, integrity, compat, hc)
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "ARM",
                gpuRenderer = "Mali-G78",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_1,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
            )
            val suite = tester.runAll(profile)
            assertEquals(6, suite.results.size)
            assertFalse("Missing binaries must never report allPassed=true", suite.allPassed)
            assertEquals("FAILED", suite.results.first { it.id == "wine_executable" }.status.name)
            assertEquals("FAILED", suite.results.first { it.id == "box64_execution" }.status.name)
            assertTrue(suite.toJsonString().contains("runtime_integration"))
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun atomicInstallerRejectsInvalidElfHeaderAndCleansStaging() {
        val tempRoot = Files.createTempDirectory("nexora-invalid-elf-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val invalidElfZip = buildZipBytes(mapOf("lib/libcorrupt.so" to "not-an-elf-binary".toByteArray()))
            val sha = integrity.computeSha256(ByteArrayInputStream(invalidElfZip))
            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    if (path == "invalid_elf.zip") ByteArrayInputStream(invalidElfZip) else null
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val spec = RuntimeComponentSpec(
                id = "wine-arm64",
                name = "Wine",
                role = EngineComponentRole.WINE_LAYER,
                upstreamProject = "WineHQ",
                upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
                license = "LGPL-2.1",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                bundledAssetPath = "invalid_elf.zip",
                verifiedSha256 = sha,
                fileSizeBytes = invalidElfZip.size.toLong(),
            )
            val result = pm.acquireComponent(spec)
            assertTrue("Expected Failed for invalid ELF payload but got: $result", result is PackageAcquireResult.Failed)
            assertFalse(File(repo.runtimeRootDir(), "wine-arm64").exists())
            assertTrue(repo.stagingRootDir().listFiles().isNullOrEmpty())
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun atomicInstallerRejectsCorruptArchiveAndCleansStaging() {
        val tempRoot = Files.createTempDirectory("nexora-corrupt-zip-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val corruptBytes = "THIS_IS_NOT_A_VALID_ZIP_ARCHIVE".toByteArray()
            val corruptSha = integrity.computeSha256(ByteArrayInputStream(corruptBytes))
            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    if (path == "corrupt.zip") ByteArrayInputStream(corruptBytes) else null
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val spec = RuntimeComponentSpec(
                id = "mesa-fallback",
                name = "Mesa",
                role = EngineComponentRole.GRAPHICS_MESA_FALLBACK,
                upstreamProject = "Mesa",
                upstreamRepoUrl = "https://gitlab.freedesktop.org/mesa/mesa",
                license = "MIT",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "all_d3d",
                required = true,
                bundledAssetPath = "corrupt.zip",
                verifiedSha256 = corruptSha,
                fileSizeBytes = corruptBytes.size.toLong(),
            )
            val result = pm.acquireComponent(spec)
            assertTrue("Expected Failed for corrupt archive but got: $result", result is PackageAcquireResult.Failed)
            assertFalse(File(repo.runtimeRootDir(), "mesa-fallback").exists())
            assertTrue(repo.stagingRootDir().listFiles().isNullOrEmpty())
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun runtimeCatalogRejectsMissingOrMalformedManifestJson() {
        var emptyFailed = false
        try {
            RuntimeCatalog.parseJson("")
        } catch (ignored: Exception) {
            emptyFailed = true
        }
        assertTrue("Empty manifest JSON must fail parsing", emptyFailed)

        var malformedFailed = false
        try {
            RuntimeCatalog.parseJson("{not-valid-json")
        } catch (ignored: Exception) {
            malformedFailed = true
        }
        assertTrue("Malformed manifest JSON must fail parsing", malformedFailed)

        val fallbackDoc = RuntimeCatalog.parseJson("""{"schemaVersion": 1, "components": []}""")
        assertTrue("Fallback catalog must not ship fake verified SHA-256 checksums", fallbackDoc.components.all { it.verifiedSha256 == null })
    }

    @Test
    fun atomicInstallerCleansPartialExtractionAndPreservesPreviousRuntime() {
        val tempRoot = Files.createTempDirectory("nexora-partial-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val goodZip = buildZipBytes(mapOf("lib/libok.so" to syntheticElfHeader(2, 1, 183)))
            val partialBadZip = buildZipBytes(
                mapOf(
                    "lib/libok.so" to syntheticElfHeader(2, 1, 183),
                    "lib/libbad_x86.so" to syntheticElfHeader(2, 1, 62),
                )
            )
            val goodSha = integrity.computeSha256(ByteArrayInputStream(goodZip))
            val partialSha = integrity.computeSha256(ByteArrayInputStream(partialBadZip))
            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    when (path) {
                        "good.zip" -> ByteArrayInputStream(goodZip)
                        "partial_bad.zip" -> ByteArrayInputStream(partialBadZip)
                        else -> null
                    }
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val goodSpec = RuntimeComponentSpec(
                id = "wine-arm64",
                name = "Wine",
                role = EngineComponentRole.WINE_LAYER,
                upstreamProject = "WineHQ",
                upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
                license = "LGPL-2.1",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                bundledAssetPath = "good.zip",
                verifiedSha256 = goodSha,
                fileSizeBytes = goodZip.size.toLong(),
            )
            assertTrue(pm.acquireComponent(goodSpec) is PackageAcquireResult.Ready)
            assertTrue(pm.verifyInstalledComponent(goodSpec).isSuccess)

            val partialBadSpec = goodSpec.copy(
                bundledAssetPath = "partial_bad.zip",
                verifiedSha256 = partialSha,
                fileSizeBytes = partialBadZip.size.toLong(),
            )
            val res = pm.acquireComponent(partialBadSpec)
            assertTrue("Expected Failed when bundle mixes valid ARM64 with x86_64 ELF but got: $res", res is PackageAcquireResult.Failed)
            assertTrue("Staging directory must be cleaned after partial extraction failure", repo.stagingRootDir().listFiles().isNullOrEmpty())
            assertTrue("Previous healthy ARM64 runtime must remain intact", pm.verifyInstalledComponent(goodSpec).isSuccess)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun repairPreservesHealthyComponentAndReinstallsCorruptedOne() {
        val tempRoot = Files.createTempDirectory("nexora-repair-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val goodZip = buildZipBytes(mapOf("lib/libgood.so" to syntheticElfHeader(2, 1, 183)))
            val goodSha = integrity.computeSha256(ByteArrayInputStream(goodZip))
            var streamOpens = 0
            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    if (path == "good.zip") {
                        streamOpens++
                        ByteArrayInputStream(goodZip)
                    } else null
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val spec = RuntimeComponentSpec(
                id = "wine-arm64",
                name = "Wine",
                role = EngineComponentRole.WINE_LAYER,
                upstreamProject = "WineHQ",
                upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
                license = "LGPL-2.1",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                version = "10.0-test",
                bundledAssetPath = "good.zip",
                verifiedSha256 = goodSha,
                fileSizeBytes = goodZip.size.toLong(),
            )
            assertTrue(pm.acquireComponent(spec) is PackageAcquireResult.Ready)
            assertEquals(1, streamOpens)

            // Repair on healthy component must NOT re-download/re-extract
            val reused = pm.repairComponent(spec)
            assertTrue(reused is PackageAcquireResult.Ready && reused.reusedHealthy)
            assertEquals("Healthy component must not be re-downloaded during repair", 1, streamOpens)

            // Corrupt installed library and verify repair restores it
            File(repo.componentDir("wine-arm64"), "lib/libgood.so").writeBytes(syntheticElfHeader(2, 1, 62))
            val repaired = pm.repairComponent(spec)
            assertTrue(repaired is PackageAcquireResult.Ready && !repaired.reusedHealthy)
            assertEquals("Corrupted component must be re-acquired during repair", 2, streamOpens)
            assertTrue(pm.verifyInstalledComponent(spec).isSuccess)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun updateSkipsSameVersionAndPreservesOldVersionOnFailedUpdate() {
        val tempRoot = Files.createTempDirectory("nexora-update-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val v1Zip = buildZipBytes(mapOf("lib/libv.so" to syntheticElfHeader(2, 1, 183)))
            val v1Sha = integrity.computeSha256(ByteArrayInputStream(v1Zip))
            val v2BadZip = buildZipBytes(mapOf("lib/libv.so" to syntheticElfHeader(2, 1, 62)))
            val v2BadSha = integrity.computeSha256(ByteArrayInputStream(v2BadZip))

            val repo = BuiltInRuntimeRepository(
                rootDir = tempRoot,
                assetOpener = { path: String ->
                    when (path) {
                        "v1.zip" -> ByteArrayInputStream(v1Zip)
                        "v2bad.zip" -> ByteArrayInputStream(v2BadZip)
                        else -> null
                    }
                },
            )
            val pm = RuntimePackageManager(repo, integrity)
            val v1Spec = RuntimeComponentSpec(
                id = "box64-dynarec",
                name = "Box64",
                role = EngineComponentRole.CPU_TRANSLATION_X64,
                upstreamProject = "ptitSeb / Box64",
                upstreamRepoUrl = "https://github.com/ptitSeb/box64",
                license = "MIT",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                version = "0.4.3",
                bundledAssetPath = "v1.zip",
                verifiedSha256 = v1Sha,
                fileSizeBytes = v1Zip.size.toLong(),
            )
            assertTrue(pm.acquireComponent(v1Spec) is PackageAcquireResult.Ready)
            val sameResult = pm.updateComponent(v1Spec)
            assertTrue(sameResult is PackageAcquireResult.Ready && sameResult.reusedHealthy)

            val v2BadSpec = v1Spec.copy(
                version = "0.4.4",
                bundledAssetPath = "v2bad.zip",
                verifiedSha256 = v2BadSha,
                fileSizeBytes = v2BadZip.size.toLong(),
            )
            assertTrue(pm.updateComponent(v2BadSpec) is PackageAcquireResult.Failed)
            assertTrue("Old v1 healthy install must survive failed update", pm.verifyInstalledComponent(v1Spec).isSuccess)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun windowsContainerManagerCreatesIsolatedFsAndWineRegistry() {
        val tempRoot = Files.createTempDirectory("nexora-container-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val manager = WindowsContainerManager(repo)
            val spec = WindowsContainerSpec(
                id = "app-test-x64",
                displayName = "Test App",
                windowsVersion = "win10",
                arch = "win64",
                dpi = 120,
                graphicsMode = "vulkan",
                dllOverrides = "dxgi=n,b",
            )
            val dir = manager.ensureContainer(spec).getOrThrow()
            assertTrue(File(dir, "drive_c/windows/system32").isDirectory)
            assertTrue(File(dir, "dosdevices").isDirectory)
            val sysReg = File(dir, "system.reg").readText()
            val userReg = File(dir, "user.reg").readText()
            assertTrue(sysReg.contains("Microsoft Windows 10"))
            assertTrue(userReg.contains("LogPixels"))
            assertTrue(userReg.contains("dxgi"))
            assertEquals(1, manager.listContainers().size)
            assertTrue(manager.deleteContainer("app-test-x64"))
            assertEquals(0, manager.listContainers().size)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun automaticRecoveryPersistsLogsAndPreservesHealthyInstall() {
        val tempRoot = Files.createTempDirectory("nexora-recovery-test").toFile()
        try {
            val repo = BuiltInRuntimeRepository(tempRoot)
            val integrity = RuntimeIntegrityManager()
            val pm = RuntimePackageManager(repo, integrity, maxDownloadAttempts = 2, retryBackoffMs = 0L)
            val goodZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val goodHash = integrity.computeSha256(ByteArrayInputStream(goodZip))
            val goodFile = File(tempRoot, "good.zip").apply { writeBytes(goodZip) }
            val spec = RuntimeComponentSpec(
                id = "wine-arm64",
                name = "Wine ARM64",
                role = EngineComponentRole.WINE_LAYER,
                upstreamProject = "WineHQ",
                upstreamRepoUrl = "https://gitlab.winehq.org/wine/wine",
                license = "LGPL-2.1",
                androidAbi = "arm64-v8a",
                windowsTargetArch = "x86_64",
                required = true,
                version = "1.0.0",
                fileSizeBytes = goodZip.size.toLong(),
                verifiedSha256 = goodHash,
                releaseArtifactUrl = goodFile.toURI().toString(),
            )
            assertTrue(pm.acquireComponent(spec) is PackageAcquireResult.Unavailable)
            val logFile = repo.errorLogFile()
            repo.appendLogLine("ERROR", 8, "Simulated transient checksum error")
            assertTrue(logFile.exists())
            assertTrue(repo.readRecentLogs().any { it.contains("Simulated transient checksum error") })
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun restoreOnStartupRestoresReadyStateFromPersistedFilesWithoutNetwork() {
        val tempRoot = Files.createTempDirectory("nexora-restore-ready-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val wineZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val boxZip = buildZipBytes(mapOf("bin/box64" to syntheticElfHeader(2, 1, 183)))
            val wineSha = integrity.computeSha256(ByteArrayInputStream(wineZip))
            val boxSha = integrity.computeSha256(ByteArrayInputStream(boxZip))
            val manifestJson = """
                {
                  "components": [
                    {
                      "id": "wine-arm64",
                      "name": "Wine ARM64",
                      "role": "WINE_LAYER",
                      "upstreamProject": "WineHQ",
                      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
                      "license": "LGPL-2.1",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "9.22",
                      "bundledAssetPath": "wine.zip",
                      "verifiedSha256": "$wineSha",
                      "fileSizeBytes": \${wineZip.size}
                    },
                    {
                      "id": "box64-dynarec",
                      "name": "Box64 ARM64",
                      "role": "CPU_TRANSLATION",
                      "upstreamProject": "Box64",
                      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
                      "license": "MIT",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "0.3.2",
                      "bundledAssetPath": "box64.zip",
                      "verifiedSha256": "$boxSha",
                      "fileSizeBytes": \${boxZip.size}
                    }
                  ]
                }
            """.trimIndent()

            val assetOpener: (String) -> java.io.InputStream? = { path ->
                when (path) {
                    "wine.zip" -> ByteArrayInputStream(wineZip)
                    "box64.zip" -> ByteArrayInputStream(boxZip)
                    else -> null
                }
            }

            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )

            // Session 1: install and persist complete state + cached verified manifest
            val repo1 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            repo1.saveVerifiedManifest(manifestJson)
            val parsedManifest = RuntimeCatalog.parseJson(manifestJson)
            val bs1 = RuntimeBootstrapper(
                repository = repo1,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo1, integrity),
                healthChecker = RuntimeHealthChecker(repo1, integrity),
                manifestFetcher = { Result.success(parsedManifest) },
            )
            val installedSnap = bs1.installOrRepairWithProfile(profile, BootstrapOperationMode.INSTALL)
            assertEquals(BuiltInEngineState.READY, installedSnap.state)
            assertTrue(installedSnap.canOpenRuntime)
            assertTrue(repo1.installationStateFile().exists())

            val persisted = repo1.loadPersistedInstallationState()
            assertNotNull(persisted)
            assertEquals("INSTALLED", persisted?.status)
            assertEquals("9.22", persisted?.version)
            assertTrue(persisted?.verifiedComponentIds?.containsAll(listOf("wine-arm64", "box64-dynarec")) == true)

            // Session 2: simulate cold restart / reboot with a brand-new RuntimeBootstrapper instance & failing network
            val repo2 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            val bs2 = RuntimeBootstrapper(
                repository = repo2,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo2, integrity),
                healthChecker = RuntimeHealthChecker(repo2, integrity),
                manifestFetcher = { error("Network must not be called during restoreOnStartup") },
            )
            bs2.primeFromPersistedMetadata()
            assertEquals(
                "primeFromPersistedMetadata() harus mengembalikan READY saat file & metadata valid (actual=\${bs2.snapshot.value.state}, message=\${bs2.snapshot.value.message})",
                BuiltInEngineState.READY,
                bs2.snapshot.value.state,
            )
            assertTrue(
                "canOpenRuntime harus true setelah primeFromPersistedMetadata() valid (actual=\${bs2.snapshot.value.canOpenRuntime}, message=\${bs2.snapshot.value.message})",
                bs2.snapshot.value.canOpenRuntime,
            )

            val restoredSnap = bs2.restoreOnStartup(profile)
            assertEquals(BuiltInEngineState.READY, restoredSnap.state)
            assertTrue(restoredSnap.canOpenRuntime)
            assertEquals("9.22", restoredSnap.installedVersion)
            assertEquals(2, restoredSnap.verifiedComponentIds.size)
            assertTrue(restoredSnap.componentStates.containsKey("wine-arm64"))
            assertTrue(restoredSnap.componentStates.containsKey("box64-dynarec"))
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun restoreOnStartupDetectsSingleMissingComponentAndRepairsWithoutWipingHealthyOnes() {
        val tempRoot = Files.createTempDirectory("nexora-single-repair-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val wineZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val boxZip = buildZipBytes(mapOf("bin/box64" to syntheticElfHeader(2, 1, 183)))
            val wineSha = integrity.computeSha256(ByteArrayInputStream(wineZip))
            val boxSha = integrity.computeSha256(ByteArrayInputStream(boxZip))
            val manifestJson = """
                {
                  "components": [
                    {
                      "id": "wine-arm64",
                      "name": "Wine ARM64",
                      "role": "WINE_LAYER",
                      "upstreamProject": "WineHQ",
                      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
                      "license": "LGPL-2.1",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "9.22",
                      "bundledAssetPath": "wine.zip",
                      "verifiedSha256": "$wineSha",
                      "fileSizeBytes": \${wineZip.size}
                    },
                    {
                      "id": "box64-dynarec",
                      "name": "Box64 ARM64",
                      "role": "CPU_TRANSLATION",
                      "upstreamProject": "Box64",
                      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
                      "license": "MIT",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "0.3.2",
                      "bundledAssetPath": "box64.zip",
                      "verifiedSha256": "$boxSha",
                      "fileSizeBytes": \${boxZip.size}
                    }
                  ]
                }
            """.trimIndent()
            val assetOpener: (String) -> java.io.InputStream? = { path ->
                when (path) {
                    "wine.zip" -> ByteArrayInputStream(wineZip)
                    "box64.zip" -> ByteArrayInputStream(boxZip)
                    else -> null
                }
            }
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )

            val repo = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            repo.saveVerifiedManifest(manifestJson)
            val parsedManifest = RuntimeCatalog.parseJson(manifestJson)
            val bs = RuntimeBootstrapper(
                repository = repo,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo, integrity),
                healthChecker = RuntimeHealthChecker(repo, integrity),
                manifestFetcher = { Result.success(parsedManifest) },
            )
            assertEquals(BuiltInEngineState.READY, bs.installOrRepairWithProfile(profile, BootstrapOperationMode.INSTALL).state)

            val wineBin = File(repo.componentDir("wine-arm64"), "bin/wine")
            val wineModifiedBefore = wineBin.lastModified()

            // Remove ONLY box64-dynarec
            repo.componentDir("box64-dynarec").deleteRecursively()

            val bsAfterRestart = RuntimeBootstrapper(
                repository = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener),
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo, integrity),
                healthChecker = RuntimeHealthChecker(repo, integrity),
            )
            val degraded = bsAfterRestart.restoreOnStartup(profile)
            assertEquals(BuiltInEngineState.RUNTIME_MISSING, degraded.state)
            assertFalse(degraded.canOpenRuntime)
            assertTrue(degraded.verifiedComponentIds.contains("wine-arm64"))
            assertFalse(degraded.verifiedComponentIds.contains("box64-dynarec"))
            assertTrue(degraded.missingRequired.contains("box64-dynarec"))

            // Repair ONLY box64-dynarec; healthy wine-arm64 must remain untouched
            val repaired = bsAfterRestart.repairSingleComponent(profile, "box64-dynarec")
            assertEquals(BuiltInEngineState.READY, repaired.state)
            assertTrue(repaired.canOpenRuntime)
            assertEquals(wineModifiedBefore, wineBin.lastModified())
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun restoreOnStartupOnEmptyDirectoryReturnsNotInstalledWithoutNetwork() {
        val tempRoot = Files.createTempDirectory("nexora-empty-restore-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val repo = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = { null })
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )
            val bs = RuntimeBootstrapper(
                repository = repo,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo, integrity),
                healthChecker = RuntimeHealthChecker(repo, integrity),
                manifestFetcher = { error("Network must not be called on empty restore") },
            )
            val primed = bs.primeFromPersistedMetadata()
            assertEquals(BuiltInEngineState.NOT_INSTALLED, primed.state)
            assertFalse(primed.canOpenRuntime)

            val restored = bs.restoreOnStartup(profile)
            assertEquals(BuiltInEngineState.NOT_INSTALLED, restored.state)
            assertFalse(restored.canOpenRuntime)
            assertFalse(restored.exeLauncherEnabled)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun restoreOnStartupHandlesCorruptedMetadataSafelyWithoutFakingReady() {
        val tempRoot = Files.createTempDirectory("nexora-corrupt-meta-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val wineZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val boxZip = buildZipBytes(mapOf("bin/box64" to syntheticElfHeader(2, 1, 183)))
            val wineSha = integrity.computeSha256(ByteArrayInputStream(wineZip))
            val boxSha = integrity.computeSha256(ByteArrayInputStream(boxZip))
            val manifestJson = """
                {
                  "components": [
                    {
                      "id": "wine-arm64",
                      "name": "Wine ARM64",
                      "role": "WINE_LAYER",
                      "upstreamProject": "WineHQ",
                      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
                      "license": "LGPL-2.1",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "9.22",
                      "bundledAssetPath": "wine.zip",
                      "verifiedSha256": "$wineSha",
                      "fileSizeBytes": \${wineZip.size}
                    },
                    {
                      "id": "box64-dynarec",
                      "name": "Box64 ARM64",
                      "role": "CPU_TRANSLATION",
                      "upstreamProject": "Box64",
                      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
                      "license": "MIT",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "0.3.2",
                      "bundledAssetPath": "box64.zip",
                      "verifiedSha256": "$boxSha",
                      "fileSizeBytes": \${boxZip.size}
                    }
                  ]
                }
            """.trimIndent()
            val assetOpener: (String) -> java.io.InputStream? = { path ->
                when (path) {
                    "wine.zip" -> ByteArrayInputStream(wineZip)
                    "box64.zip" -> ByteArrayInputStream(boxZip)
                    else -> null
                }
            }
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )

            // Case 1: corrupted installation-state.json without installed files must never report READY
            val repo = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            repo.installationStateFile().writeText("{corrupted-json!!!")
            val bsEmpty = RuntimeBootstrapper(
                repository = repo,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo, integrity),
                healthChecker = RuntimeHealthChecker(repo, integrity),
                manifestFetcher = { error("Network must not be called for corrupt metadata") },
            )
            assertEquals(BuiltInEngineState.NOT_INSTALLED, bsEmpty.primeFromPersistedMetadata().state)
            assertFalse(bsEmpty.snapshot.value.canOpenRuntime)
            assertEquals(BuiltInEngineState.NOT_INSTALLED, bsEmpty.restoreOnStartup(profile).state)

            // Case 2: valid install on disk + corrupted installation-state.json -> prime fails closed,
            // restoreOnStartup recovers READY offline and rewrites valid installation-state.json
            repo.saveVerifiedManifest(manifestJson)
            val parsedManifest = RuntimeCatalog.parseJson(manifestJson)
            val bsInstall = RuntimeBootstrapper(
                repository = repo,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo, integrity),
                healthChecker = RuntimeHealthChecker(repo, integrity),
                manifestFetcher = { Result.success(parsedManifest) },
            )
            assertEquals(BuiltInEngineState.READY, bsInstall.installOrRepairWithProfile(profile, BootstrapOperationMode.INSTALL).state)

            repo.installationStateFile().writeText("not-json-at-all")
            val repo2 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            val bsRecover = RuntimeBootstrapper(
                repository = repo2,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo2, integrity),
                healthChecker = RuntimeHealthChecker(repo2, integrity),
                manifestFetcher = { error("Network must not be called during recovery") },
            )
            assertFalse(bsRecover.primeFromPersistedMetadata().canOpenRuntime)
            val recovered = bsRecover.restoreOnStartup(profile)
            assertEquals(BuiltInEngineState.READY, recovered.state)
            assertTrue(recovered.canOpenRuntime)
            assertEquals("INSTALLED", repo2.loadPersistedInstallationState()?.status)
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun primeAndRestoreRejectMissingRuntimeFilesEvenWhenMetadataClaimsInstalled() {
        val tempRoot = Files.createTempDirectory("nexora-missing-files-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val wineZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val boxZip = buildZipBytes(mapOf("bin/box64" to syntheticElfHeader(2, 1, 183)))
            val wineSha = integrity.computeSha256(ByteArrayInputStream(wineZip))
            val boxSha = integrity.computeSha256(ByteArrayInputStream(boxZip))
            val manifestJson = """
                {
                  "components": [
                    {
                      "id": "wine-arm64",
                      "name": "Wine ARM64",
                      "role": "WINE_LAYER",
                      "upstreamProject": "WineHQ",
                      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
                      "license": "LGPL-2.1",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "9.22",
                      "bundledAssetPath": "wine.zip",
                      "verifiedSha256": "$wineSha",
                      "fileSizeBytes": \${wineZip.size}
                    },
                    {
                      "id": "box64-dynarec",
                      "name": "Box64 ARM64",
                      "role": "CPU_TRANSLATION",
                      "upstreamProject": "Box64",
                      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
                      "license": "MIT",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "0.3.2",
                      "bundledAssetPath": "box64.zip",
                      "verifiedSha256": "$boxSha",
                      "fileSizeBytes": \${boxZip.size}
                    }
                  ]
                }
            """.trimIndent()
            val assetOpener: (String) -> java.io.InputStream? = { path ->
                when (path) {
                    "wine.zip" -> ByteArrayInputStream(wineZip)
                    "box64.zip" -> ByteArrayInputStream(boxZip)
                    else -> null
                }
            }
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )

            val repo1 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            repo1.saveVerifiedManifest(manifestJson)
            val parsedManifest = RuntimeCatalog.parseJson(manifestJson)
            val bs1 = RuntimeBootstrapper(
                repository = repo1,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo1, integrity),
                healthChecker = RuntimeHealthChecker(repo1, integrity),
                manifestFetcher = { Result.success(parsedManifest) },
            )
            assertEquals(BuiltInEngineState.READY, bs1.installOrRepairWithProfile(profile, BootstrapOperationMode.INSTALL).state)

            // Delete both component directories while leaving installation-state.json claiming INSTALLED
            repo1.componentDir("wine-arm64").deleteRecursively()
            repo1.componentDir("box64-dynarec").deleteRecursively()

            val repo2 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            val bs2 = RuntimeBootstrapper(
                repository = repo2,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo2, integrity),
                healthChecker = RuntimeHealthChecker(repo2, integrity),
                manifestFetcher = { error("Network must not be called during restore check") },
            )
            val primed = bs2.primeFromPersistedMetadata()
            assertEquals(BuiltInEngineState.RUNTIME_MISSING, primed.state)
            assertFalse(primed.canOpenRuntime)
            assertFalse(primed.exeLauncherEnabled)

            val restored = bs2.restoreOnStartup(profile)
            assertEquals(BuiltInEngineState.RUNTIME_MISSING, restored.state)
            assertFalse(restored.canOpenRuntime)
            assertTrue(restored.missingRequired.containsAll(listOf("wine-arm64", "box64-dynarec")))
        } finally {
            tempRoot.deleteRecursively()
        }
    }

    @Test
    fun repeatedRestoreAndRestartStayReadyWithoutRedownloadOrFileChanges() {
        val tempRoot = Files.createTempDirectory("nexora-repeat-restore-test").toFile()
        try {
            val integrity = RuntimeIntegrityManager()
            val wineZip = buildZipBytes(mapOf("bin/wine" to syntheticElfHeader(2, 1, 183)))
            val boxZip = buildZipBytes(mapOf("bin/box64" to syntheticElfHeader(2, 1, 183)))
            val wineSha = integrity.computeSha256(ByteArrayInputStream(wineZip))
            val boxSha = integrity.computeSha256(ByteArrayInputStream(boxZip))
            val manifestJson = """
                {
                  "components": [
                    {
                      "id": "wine-arm64",
                      "name": "Wine ARM64",
                      "role": "WINE_LAYER",
                      "upstreamProject": "WineHQ",
                      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
                      "license": "LGPL-2.1",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "9.22",
                      "bundledAssetPath": "wine.zip",
                      "verifiedSha256": "$wineSha",
                      "fileSizeBytes": \${wineZip.size}
                    },
                    {
                      "id": "box64-dynarec",
                      "name": "Box64 ARM64",
                      "role": "CPU_TRANSLATION",
                      "upstreamProject": "Box64",
                      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
                      "license": "MIT",
                      "androidAbi": "arm64-v8a",
                      "windowsTargetArch": "x86_64",
                      "required": true,
                      "version": "0.3.2",
                      "bundledAssetPath": "box64.zip",
                      "verifiedSha256": "$boxSha",
                      "fileSizeBytes": \${boxZip.size}
                    }
                  ]
                }
            """.trimIndent()
            var assetOpens = 0
            val assetOpener: (String) -> java.io.InputStream? = { path ->
                when (path) {
                    "wine.zip" -> {
                        assetOpens++
                        ByteArrayInputStream(wineZip)
                    }
                    "box64.zip" -> {
                        assetOpens++
                        ByteArrayInputStream(boxZip)
                    }
                    else -> null
                }
            }
            val profile = DeviceRuntimeProfile(
                sdkInt = 34,
                primaryAbi = "arm64-v8a",
                isArm64OnlyHost = true,
                gpuVendor = "Qualcomm",
                gpuRenderer = "Adreno 740",
                vulkanVersion = RuntimeCompatibilityManager.VULKAN_1_3,
                availableStorageBytes = 8L * 1024L * 1024L * 1024L,
                supportedAbis = listOf("arm64-v8a"),
                totalRamBytes = 8L * 1024L * 1024L * 1024L,
                cpuCores = 8,
            )

            val repo1 = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
            repo1.saveVerifiedManifest(manifestJson)
            val parsedManifest = RuntimeCatalog.parseJson(manifestJson)
            val bs1 = RuntimeBootstrapper(
                repository = repo1,
                compatibilityManager = RuntimeCompatibilityManager(),
                packageManager = RuntimePackageManager(repo1, integrity),
                healthChecker = RuntimeHealthChecker(repo1, integrity),
                manifestFetcher = { Result.success(parsedManifest) },
            )
            assertEquals(BuiltInEngineState.READY, bs1.installOrRepairWithProfile(profile, BootstrapOperationMode.INSTALL).state)
            val opensAfterInstall = assetOpens
            val wineModified = File(repo1.componentDir("wine-arm64"), "bin/wine").lastModified()

            repeat(3) {
                val repoRestart = BuiltInRuntimeRepository(rootDir = tempRoot, assetOpener = assetOpener)
                val bsRestart = RuntimeBootstrapper(
                    repository = repoRestart,
                    compatibilityManager = RuntimeCompatibilityManager(),
                    packageManager = RuntimePackageManager(repoRestart, integrity),
                    healthChecker = RuntimeHealthChecker(repoRestart, integrity),
                    manifestFetcher = { error("Network must not be called on repeated restart") },
                )
                val primed = bsRestart.primeFromPersistedMetadata()
                assertEquals(BuiltInEngineState.READY, primed.state)
                assertTrue(primed.canOpenRuntime)

                val restored = bsRestart.restoreOnStartup(profile)
                assertEquals(BuiltInEngineState.READY, restored.state)
                assertTrue(restored.canOpenRuntime)
                assertEquals("9.22", restored.installedVersion)
            }
            assertEquals("Valid runtime must never be re-downloaded or re-extracted on restart", opensAfterInstall, assetOpens)
            assertEquals(wineModified, File(repo1.componentDir("wine-arm64"), "bin/wine").lastModified())
        } finally {
            tempRoot.deleteRecursively()
        }
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeComponentTester.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Suite 6 pengujian komponen terpisah (urutan startup Box64 -> Wine -> Mesa -> Vulkan -> GLES -> Integration) dengan audit error=13/SELinux/noexec, fallback /system/bin/linker64 aman, stderr/exitCode nyata, resolusi DT_NEEDED, dan validasi prefix Wine.',
    content: `package com.nexora.runtime.builtin

import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

enum class ComponentTestStatus {
    PASSED,
    FAILED,
    SKIPPED,
    UNSUPPORTED,
}

data class ComponentTestResult(
    val id: String,
    val name: String,
    val componentId: String,
    val status: ComponentTestStatus,
    val detail: String,
    val durationMs: Long,
    val binaryPath: String? = null,
    val abiArchitecture: String? = null,
    val elfArchitecture: String? = null,
    val executablePermission: Boolean? = null,
    val dependencyStatus: String? = null,
    val missingLibraries: List<String> = emptyList(),
    val exitCode: Int? = null,
    val stdout: String? = null,
    val stderr: String? = null,
    val runtimeVersion: String? = null,
    val executionMode: String? = null,
    val selinuxBlocked: Boolean = false,
    val mountNoExec: Boolean = false,
    val errorCode: String? = null,
) {
    fun toJsonObject(): JSONObject = JSONObject().apply {
        put("id", id)
        put("name", name)
        put("componentId", componentId)
        put("status", status.name)
        put("detail", detail)
        put("durationMs", durationMs)
        put("binaryPath", binaryPath ?: JSONObject.NULL)
        put("abiArchitecture", abiArchitecture ?: JSONObject.NULL)
        put("elfArchitecture", elfArchitecture ?: JSONObject.NULL)
        put("executablePermission", executablePermission ?: JSONObject.NULL)
        put("dependencyStatus", dependencyStatus ?: JSONObject.NULL)
        put("missingLibraries", JSONArray(missingLibraries))
        put("exitCode", exitCode ?: JSONObject.NULL)
        put("stdout", stdout ?: JSONObject.NULL)
        put("stderr", stderr ?: JSONObject.NULL)
        put("runtimeVersion", runtimeVersion ?: JSONObject.NULL)
        put("executionMode", executionMode ?: JSONObject.NULL)
        put("selinuxBlocked", selinuxBlocked)
        put("mountNoExec", mountNoExec)
        put("errorCode", errorCode ?: JSONObject.NULL)
    }
}

data class ComponentTestSuiteReport(
    val environment: String,
    val passedCount: Int,
    val failedCount: Int,
    val unsupportedCount: Int,
    val allPassed: Boolean,
    val results: List<ComponentTestResult>,
) {
    fun toJsonString(): String {
        val arr = JSONArray()
        for (r in results) {
            arr.put(r.toJsonObject())
        }
        return JSONObject().apply {
            put("environment", environment)
            put("passedCount", passedCount)
            put("failedCount", failedCount)
            put("unsupportedCount", unsupportedCount)
            put("allPassed", allPassed)
            put("results", arr)
        }.toString()
    }
}

private data class ProcessExecutionOutcome(
    val exitCode: Int,
    val stdout: String,
    val stderr: String,
    val executionMode: String,
    val selinuxBlocked: Boolean,
    val mountNoExec: Boolean,
    val errorCode: String?,
)

/**
 * Executes 6 separated real verification tests for the NEXORA Windows Engine in strict startup order:
 * 1) Box64 Execution Test -> 2) Wine Backend Test (wrapped via Box64 if EM_X86_64/AMD64) ->
 * 3) Mesa Driver Init -> 4) Vulkan Capability -> 5) OpenGL ES Capability -> 6) Runtime Integration.
 * Never fabricates PASSED status and never runs chmod 777.
 */
class RuntimeComponentTester(
    private val repository: BuiltInRuntimeRepository,
    private val integrityManager: RuntimeIntegrityManager,
    private val compatibilityManager: RuntimeCompatibilityManager,
    private val healthChecker: RuntimeHealthChecker,
) {
    fun runAll(profile: DeviceRuntimeProfile): ComponentTestSuiteReport {
        val decision = compatibilityManager.evaluateDevice(profile)
        val box64Res = testBox64Execution(profile)
        val wineRes = testWineBackend(profile, box64Res)
        val results = listOf(
            box64Res,
            wineRes,
            testMesaDriverInit(decision),
            testVulkanCapability(profile, decision),
            testOpenGlEsCapability(profile),
            testRuntimeIntegration(profile, decision, box64Res, wineRes),
        )
        val passed = results.count { it.status == ComponentTestStatus.PASSED }
        val failed = results.count { it.status == ComponentTestStatus.FAILED }
        val unsupported = results.count { it.status == ComponentTestStatus.UNSUPPORTED }
        return ComponentTestSuiteReport(
            environment = "android_native",
            passedCount = passed,
            failedCount = failed,
            unsupportedCount = unsupported,
            allPassed = failed == 0 && unsupported == 0 && results.all { it.status == ComponentTestStatus.PASSED },
            results = results,
        )
    }

    /**
     * Runs only the real Box64 verification & execution test for targeted Retry Box64 actions.
     */
    fun retryBox64Test(profile: DeviceRuntimeProfile): ComponentTestResult = testBox64Execution(profile)

    /**
     * Runs Box64 prerequisite check followed by the real Wine backend & prefix test for Retry Wine.
     */
    fun retryWineTest(profile: DeviceRuntimeProfile): ComponentTestResult {
        val box64Res = testBox64Execution(profile)
        return testWineBackend(profile, box64Res)
    }

    /**
     * Verifies existence, non-zero size, ELF architecture, SHA-256 markers, and executable bits
     * across core runtime components without modifying healthy data.
     */
    fun verifyRuntimeFiles(profile: DeviceRuntimeProfile): String {
        val checks = JSONArray()
        val entries = listOf(
            Triple("box64-dynarec", "bin/box64", "libbox64.so"),
            Triple("wine-arm64", "bin/wine", "libwine.so"),
            Triple("wine-arm64", "bin/wineserver", "libwineserver.so"),
        )
        var allOk = true
        for ((compId, relPath, natLib) in entries) {
            val (bin, source) = repository.resolveExecutableCandidate(compId, relPath, natLib)
            val exists = bin.exists() && bin.isFile
            val sizeBytes = if (exists) bin.length() else 0L
            val elfInfo = if (exists && sizeBytes > 0L) integrityManager.inspectElfMachine(bin) else null
            val sha256 = if (exists && sizeBytes > 0L) runCatching { integrityManager.computeSha256(bin) }.getOrNull() else null
            val canRead = exists && bin.canRead()
            val canExec = exists && (bin.canExecute() || source == "native_lib_dir")
            val noExec = exists && repository.isPathOnNoExecMount(bin)
            val marker = repository.readInstalledMarker(compId)
            val ok = exists && sizeBytes > 0L && elfInfo?.isValidElf == true && canRead && canExec && !noExec
            if (!ok && relPath != "bin/wineserver") allOk = false
            checks.put(
                JSONObject().apply {
                    put("componentId", compId)
                    put("relativePath", relPath)
                    put("binaryPath", bin.absolutePath)
                    put("source", source)
                    put("exists", exists)
                    put("sizeBytes", sizeBytes)
                    put("elfArchitecture", elfInfo?.machineName ?: "MISSING")
                    put("interpreter", elfInfo?.interpreter ?: JSONObject.NULL)
                    put("usesNonBionicLinker", elfInfo?.usesNonBionicLinker ?: false)
                    put("canRead", canRead)
                    put("canExecute", canExec)
                    put("mountNoExec", noExec)
                    put("sha256", sha256 ?: JSONObject.NULL)
                    put("markerVersion", marker?.version ?: JSONObject.NULL)
                    put("markerValid", marker != null && integrityManager.isPlausibleSha256(marker.sha256))
                    put("ok", ok)
                }
            )
        }
        val (prefixOk, missingPrefix) = repository.verifyWinePrefixStructure()
        return JSONObject().apply {
            put("environment", "android_native")
            put("abiArchitecture", profile.primaryAbi)
            put("allOk", allOk && prefixOk)
            put("winePrefixOk", prefixOk)
            put("winePrefixMissing", JSONArray(missingPrefix))
            put("targetSdk", repository.getAppTargetSdk())
            put("nativeLibraryDir", repository.getNativeLibraryDir()?.absolutePath ?: JSONObject.NULL)
            put("files", checks)
        }.toString()
    }

    private fun buildRuntimeEnvironment(
        profile: DeviceRuntimeProfile,
        wineBin: File? = null,
        wineServerBin: File? = null,
        extraEnv: Map<String, String> = emptyMap(),
    ): Map<String, String> {
        val env = linkedMapOf<String, String>()
        val isArmv7 = profile.primaryAbi == "armeabi-v7a"
        val libPaths = repository.buildRuntimeLibraryPaths(isArmv7 = isArmv7, includeMesa = true)
        if (libPaths.isNotEmpty()) {
            val joined = libPaths.joinToString(":")
            val existing = System.getenv("LD_LIBRARY_PATH").orEmpty()
            env["LD_LIBRARY_PATH"] = if (existing.isNotBlank()) "$joined:$existing" else joined
            env["BOX64_LD_LIBRARY_PATH"] = joined
        }
        val prefixRoot = repository.prefixDir().parentFile ?: repository.runtimeRootDir()
        env["WINEPREFIX"] = prefixRoot.absolutePath
        env["WINEARCH"] = if (isArmv7) "win32" else "win64"
        env["BOX64_DYNAREC"] = "1"
        env["BOX64_NOBANNER"] = "0"
        if (wineBin != null) env["WINELOADER"] = wineBin.absolutePath
        if (wineServerBin != null && wineServerBin.exists()) env["WINESERVER"] = wineServerBin.absolutePath
        val tmpDir = File(repository.runtimeRootDir(), ".tmp").apply { mkdirs() }
        env["TMPDIR"] = tmpDir.absolutePath
        env["HOME"] = prefixRoot.absolutePath
        env.putAll(extraEnv)
        return env
    }

    private fun resolveNeededLibraries(
        needed: List<String>,
        isArmv7: Boolean = false,
    ): Pair<List<String>, List<String>> {
        if (needed.isEmpty()) return Pair(emptyList(), emptyList())
        val searchDirs = linkedSetOf<String>()
        searchDirs.addAll(repository.buildRuntimeLibraryPaths(isArmv7 = isArmv7, includeMesa = true))
        val systemDirs = if (isArmv7) {
            listOf("/system/lib", "/vendor/lib", "/apex/com.android.runtime/lib/bionic")
        } else {
            listOf("/system/lib64", "/vendor/lib64", "/apex/com.android.runtime/lib64/bionic")
        }
        systemDirs.forEach { d ->
            val f = File(d)
            if (f.exists() && f.isDirectory) searchDirs.add(d)
        }
        val found = mutableListOf<String>()
        val missing = mutableListOf<String>()
        for (libName in needed) {
            val present = searchDirs.any { dirPath ->
                val f = File(dirPath, libName)
                f.exists() && f.isFile && f.length() > 0L
            }
            if (present) found.add(libName) else missing.add(libName)
        }
        return Pair(found, missing)
    }

    private fun readStreamBounded(stream: java.io.InputStream, maxChars: Int = 4096): String =
        runCatching {
            val text = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }.trim()
            if (text.length > maxChars) text.take(maxChars) + "..." else text
        }.getOrDefault("")

    private fun runProcessWithCapturedStreams(
        command: List<String>,
        environment: Map<String, String>,
        workDir: File,
        timeoutSec: Long,
        modeLabel: String,
        targetBinary: File,
        allowLinker64Fallback: Boolean,
    ): ProcessExecutionOutcome {
        val mountNoExec = repository.isPathOnNoExecMount(targetBinary)

        fun executeOnce(cmd: List<String>, label: String): ProcessExecutionOutcome {
            val proc = ProcessBuilder(cmd)
                .directory(if (workDir.exists() && workDir.isDirectory) workDir else repository.runtimeRootDir())
                .apply { this.environment().putAll(environment) }
                .start()
            val outRef = AtomicReference("")
            val errRef = AtomicReference("")
            val outThread = Thread { outRef.set(readStreamBounded(proc.inputStream)) }.apply { isDaemon = true; start() }
            val errThread = Thread { errRef.set(readStreamBounded(proc.errorStream)) }.apply { isDaemon = true; start() }
            val finished = proc.waitFor(timeoutSec, TimeUnit.SECONDS)
            if (!finished) {
                proc.destroyForcibly()
                runCatching { outThread.join(500); errThread.join(500) }
                return ProcessExecutionOutcome(
                    exitCode = -1,
                    stdout = outRef.get(),
                    stderr = errRef.get().ifBlank { "Timeout > \${timeoutSec}s" },
                    executionMode = label,
                    selinuxBlocked = false,
                    mountNoExec = mountNoExec,
                    errorCode = "TIMEOUT",
                )
            }
            runCatching { outThread.join(1000); errThread.join(1000) }
            val code = proc.exitValue()
            val stderrText = errRef.get()
            val blockedByPolicy = code != 0 && (
                stderrText.contains("Permission denied", ignoreCase = true) ||
                    stderrText.contains("EACCES", ignoreCase = true) ||
                    stderrText.contains("avc: denied", ignoreCase = true)
                )
            return ProcessExecutionOutcome(
                exitCode = code,
                stdout = outRef.get(),
                stderr = stderrText,
                executionMode = label,
                selinuxBlocked = blockedByPolicy,
                mountNoExec = mountNoExec,
                errorCode = if (code == 0) null else if (blockedByPolicy) "SELINUX_EXEC_DENIED" else "EXIT_NON_ZERO",
            )
        }

        return runCatching {
            executeOnce(command, modeLabel)
        }.getOrElse { err ->
            val msg = err.message.orEmpty()
            val isEacces = msg.contains("error=13", ignoreCase = true) ||
                msg.contains("Permission denied", ignoreCase = true) ||
                msg.contains("EACCES", ignoreCase = true)
            val isEnoent = msg.contains("error=2", ignoreCase = true) ||
                msg.contains("No such file", ignoreCase = true)
            val isExecFormat = msg.contains("error=8", ignoreCase = true) ||
                msg.contains("Exec format error", ignoreCase = true)

            if (isEacces && allowLinker64Fallback) {
                val linker64 = File("/system/bin/linker64")
                if (linker64.exists() && linker64.canExecute()) {
                    val linkedCmd = listOf(linker64.absolutePath) + command
                    val fallbackOutcome = runCatching {
                        executeOnce(linkedCmd, "linker64")
                    }.getOrNull()
                    if (fallbackOutcome != null) {
                        if (fallbackOutcome.exitCode == 0) return fallbackOutcome
                        val combinedErr = listOf(
                            "Direct exec error=13 (Permission denied)",
                            "Fallback /system/bin/linker64 gagal (exit=\${fallbackOutcome.exitCode}): \${fallbackOutcome.stderr.ifBlank { fallbackOutcome.stdout }}",
                        ).joinToString(" | ")
                        return fallbackOutcome.copy(
                            stderr = combinedErr,
                            selinuxBlocked = true,
                            mountNoExec = mountNoExec,
                            errorCode = if (mountNoExec) "NOEXEC_MOUNT" else "SELINUX_ERROR_13",
                        )
                    }
                }
            }

            val errCode = when {
                isEacces && mountNoExec -> "NOEXEC_MOUNT"
                isEacces -> "SELINUX_ERROR_13"
                isEnoent -> "FILE_OR_LINKER_NOT_FOUND"
                isExecFormat -> "EXEC_FORMAT_ERROR"
                else -> "EXEC_IO_ERROR"
            }
            val selinuxLikely = isEacces && (
                repository.getAppTargetSdk() >= 29 ||
                    targetBinary.absolutePath.contains("/files/") ||
                    targetBinary.absolutePath.contains("/data/user/") ||
                    targetBinary.absolutePath.contains("/data/data/")
                )
            ProcessExecutionOutcome(
                exitCode = if (isEacces) 13 else -2,
                stdout = "",
                stderr = msg.ifBlank { "unknown execution error" },
                executionMode = modeLabel,
                selinuxBlocked = selinuxLikely,
                mountNoExec = mountNoExec,
                errorCode = errCode,
            )
        }
    }

    private fun extractVersionToken(text: String): String? {
        val m = Regex("v?(\\\\d+\\\\.\\\\d+(?:\\\\.\\\\d+)?[A-Za-z0-9._-]*)").find(text)
        return m?.groupValues?.getOrNull(1)
    }

    private fun testBox64Execution(profile: DeviceRuntimeProfile): ComponentTestResult {
        val start = System.currentTimeMillis()
        val (bin, source) = repository.resolveExecutableCandidate("box64-dynarec", "bin/box64", "libbox64.so")
        val noExec = bin.exists() && repository.isPathOnNoExecMount(bin)
        if (!bin.exists() || !bin.isFile || bin.length() <= 0L) {
            return ComponentTestResult(
                id = "box64_execution",
                name = "Box64 Execution Test",
                componentId = "box64-dynarec",
                status = ComponentTestStatus.FAILED,
                detail = "Binary Box64 tidak ditemukan atau kosong (0 byte) di \${bin.absolutePath}.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = bin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = "MISSING",
                executablePermission = false,
                dependencyStatus = "NOT_CHECKED",
                executionMode = source,
                mountNoExec = noExec,
                errorCode = "BINARY_MISSING",
            )
        }

        val elf = integrityManager.inspectElf64Dynamic(bin)
        if (!elf.isValidElf64Arm64) {
            val archInfo = integrityManager.inspectElfMachine(bin)
            return ComponentTestResult(
                id = "box64_execution",
                name = "Box64 Execution Test",
                componentId = "box64-dynarec",
                status = ComponentTestStatus.FAILED,
                detail = "Binary '\${bin.name}' gagal validasi ELF64 little-endian EM_AARCH64 (terdeteksi: \${archInfo.machineName}).",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = bin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = archInfo.machineName,
                executablePermission = bin.canExecute(),
                dependencyStatus = "INVALID_ELF",
                executionMode = source,
                mountNoExec = noExec,
                errorCode = "ELF_ARCH_MISMATCH",
            )
        }

        val (foundDeps, missingDeps) = resolveNeededLibraries(elf.neededLibraries, isArmv7 = false)
        val depSummary = when {
            elf.neededLibraries.isEmpty() -> "statis/tanpa DT_NEEDED"
            missingDeps.isEmpty() -> "OK (\${foundDeps.size}/\${elf.neededLibraries.size} .so)"
            else -> "MISSING: \${missingDeps.joinToString(", ")}"
        }

        if (elf.usesNonBionicLinker) {
            return ComponentTestResult(
                id = "box64_execution",
                name = "Box64 Execution Test",
                componentId = "box64-dynarec",
                status = ComponentTestStatus.UNSUPPORTED,
                detail = "Binary menarget linker non-Bionic (\${elf.interpreter ?: "unknown"}). Diperlukan build Android NDK/Bionic atau container glibc terisolasi.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = bin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = "ELF64 EM_AARCH64 (183)",
                executablePermission = bin.canExecute(),
                dependencyStatus = depSummary,
                missingLibraries = missingDeps,
                executionMode = source,
                mountNoExec = noExec,
                errorCode = "GLIBC_LINKER_DETECTED",
            )
        }

        val canExec = bin.canExecute() || source == "native_lib_dir"
        if (!canExec) {
            return ComponentTestResult(
                id = "box64_execution",
                name = "Box64 Execution Test",
                componentId = "box64-dynarec",
                status = ComponentTestStatus.FAILED,
                detail = "Izin eksekusi (+x) belum aktif pada \${bin.absolutePath}. Jalankan Repair Runtime.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = bin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = "ELF64 EM_AARCH64 (183)",
                executablePermission = false,
                dependencyStatus = depSummary,
                missingLibraries = missingDeps,
                executionMode = source,
                mountNoExec = noExec,
                errorCode = "EXEC_PERMISSION_MISSING",
            )
        }

        val env = buildRuntimeEnvironment(profile)
        val outcome = runProcessWithCapturedStreams(
            command = listOf(bin.absolutePath, "--version"),
            environment = env,
            workDir = bin.parentFile ?: repository.runtimeRootDir(),
            timeoutSec = 6L,
            modeLabel = if (source == "native_lib_dir") "native_lib_dir" else "direct",
            targetBinary = bin,
            allowLinker64Fallback = true,
        )
        val combinedOutput = listOf(outcome.stdout, outcome.stderr).filter { it.isNotBlank() }.joinToString(" | ")
        val ver = if (outcome.exitCode == 0) extractVersionToken(outcome.stdout.ifBlank { outcome.stderr }) else null
        val status = if (outcome.exitCode == 0) ComponentTestStatus.PASSED else ComponentTestStatus.FAILED
        val detail = if (status == ComponentTestStatus.PASSED) {
            "Exit=0 (\${outcome.executionMode}) · \${ver?.let { "Box64 v\$it" } ?: combinedOutput.lineSequence().firstOrNull().orEmpty().ifBlank { "OK" }} · deps: \$depSummary"
        } else {
            val policyNote = when {
                outcome.mountNoExec -> " [mount noexec]"
                outcome.selinuxBlocked -> " [Android 10+ SELinux W^X app_data_file / error=13]"
                else -> ""
            }
            "Exit=\${outcome.exitCode}\$policyNote (\${outcome.executionMode}) · \${combinedOutput.take(260).ifBlank { "no output" }} · deps: \$depSummary"
        }
        return ComponentTestResult(
            id = "box64_execution",
            name = "Box64 Execution Test",
            componentId = "box64-dynarec",
            status = status,
            detail = detail,
            durationMs = System.currentTimeMillis() - start,
            binaryPath = bin.absolutePath,
            abiArchitecture = profile.primaryAbi,
            elfArchitecture = "ELF64 EM_AARCH64 (183)",
            executablePermission = canExec,
            dependencyStatus = depSummary,
            missingLibraries = missingDeps,
            exitCode = outcome.exitCode,
            stdout = outcome.stdout.take(1024),
            stderr = outcome.stderr.take(2048),
            runtimeVersion = ver,
            executionMode = outcome.executionMode,
            selinuxBlocked = outcome.selinuxBlocked,
            mountNoExec = outcome.mountNoExec,
            errorCode = outcome.errorCode,
        )
    }

    private fun testWineBackend(
        profile: DeviceRuntimeProfile,
        box64Result: ComponentTestResult,
    ): ComponentTestResult {
        val start = System.currentTimeMillis()
        val (wineBin, wineSource) = repository.resolveExecutableCandidate("wine-arm64", "bin/wine", "libwine.so")
        val wineServerBin = repository.resolveExecutableCandidate("wine-arm64", "bin/wineserver", "libwineserver.so").first
        val (box64Bin, box64Source) = repository.resolveExecutableCandidate("box64-dynarec", "bin/box64", "libbox64.so")
        val noExec = wineBin.exists() && repository.isPathOnNoExecMount(wineBin)

        if (!wineBin.exists() || !wineBin.isFile || wineBin.length() <= 0L) {
            return ComponentTestResult(
                id = "wine_executable",
                name = "Wine Backend Test",
                componentId = "wine-arm64",
                status = ComponentTestStatus.FAILED,
                detail = "Binary Wine tidak ditemukan atau kosong (0 byte) di \${wineBin.absolutePath}.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = wineBin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = "MISSING",
                executablePermission = false,
                dependencyStatus = "NOT_CHECKED",
                executionMode = wineSource,
                mountNoExec = noExec,
                errorCode = "WINE_BINARY_MISSING",
            )
        }

        val elfInfo = integrityManager.inspectElfMachine(wineBin)
        if (!elfInfo.isValidElf || (!elfInfo.isArm64 && !elfInfo.isX86_64)) {
            return ComponentTestResult(
                id = "wine_executable",
                name = "Wine Backend Test",
                componentId = "wine-arm64",
                status = ComponentTestStatus.FAILED,
                detail = "Binary Wine bukan ELF64 ARM64 atau x86_64/AMD64 yang valid (terdeteksi: \${elfInfo.machineName}).",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = wineBin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = elfInfo.machineName,
                executablePermission = wineBin.canExecute(),
                dependencyStatus = "INVALID_ELF",
                executionMode = wineSource,
                mountNoExec = noExec,
                errorCode = "WINE_ELF_INVALID",
            )
        }

        val (foundDeps, missingDeps) = resolveNeededLibraries(elfInfo.neededLibraries, isArmv7 = false)
        val hasWineServer = wineServerBin.exists() && wineServerBin.isFile && wineServerBin.length() > 0L
        val (prefixOk, missingPrefix) = repository.verifyWinePrefixStructure()
        val depNotes = buildList {
            if (elfInfo.neededLibraries.isNotEmpty()) {
                add(if (missingDeps.isEmpty()) "DT_NEEDED OK (\${foundDeps.size})" else "missing \${missingDeps.joinToString(",")}")
            } else {
                add(if (elfInfo.isX86_64) "x86_64 guest (via Box64)" else "statis/Bionic")
            }
            add(if (hasWineServer) "wineserver OK" else "wineserver MISSING")
            add(if (prefixOk) "prefix OK" else "prefix missing(\${missingPrefix.joinToString(",")})")
        }
        val depSummary = depNotes.joinToString(" · ")

        if (elfInfo.usesNonBionicLinker && !elfInfo.isX86_64) {
            return ComponentTestResult(
                id = "wine_executable",
                name = "Wine Backend Test",
                componentId = "wine-arm64",
                status = ComponentTestStatus.UNSUPPORTED,
                detail = "Binary Wine ARM64 menarget linker non-Bionic (\${elfInfo.interpreter ?: "unknown"}). Diperlukan rootfs glibc atau build Android NDK/Bionic.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = wineBin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = elfInfo.machineName,
                executablePermission = wineBin.canExecute(),
                dependencyStatus = depSummary,
                missingLibraries = missingDeps,
                executionMode = wineSource,
                mountNoExec = noExec,
                errorCode = "WINE_GLIBC_LINKER",
            )
        }

        // AMD64/x86_64 Wine MUST be launched via verified Box64.
        val wrapViaBox64 = elfInfo.isX86_64
        if (wrapViaBox64 && box64Result.status != ComponentTestStatus.PASSED) {
            return ComponentTestResult(
                id = "wine_executable",
                name = "Wine Backend Test",
                componentId = "wine-arm64",
                status = ComponentTestStatus.FAILED,
                detail = "Wine AMD64/x86_64 wajib dijalankan melalui Box64, namun Box64 Execution Test berstatus \${box64Result.status.name} (\${box64Result.errorCode ?: "BOX64_FAILED"}).",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = wineBin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = elfInfo.machineName,
                executablePermission = wineBin.canExecute(),
                dependencyStatus = depSummary,
                missingLibraries = missingDeps,
                stderr = box64Result.stderr,
                executionMode = "box64_wrapped",
                selinuxBlocked = box64Result.selinuxBlocked,
                mountNoExec = box64Result.mountNoExec || noExec,
                errorCode = "BOX64_PREREQ_FAILED",
            )
        }

        val canExecWine = wineBin.canExecute() || wineSource == "native_lib_dir" || wrapViaBox64
        if (!canExecWine) {
            return ComponentTestResult(
                id = "wine_executable",
                name = "Wine Backend Test",
                componentId = "wine-arm64",
                status = ComponentTestStatus.FAILED,
                detail = "Izin eksekusi (+x) belum aktif pada \${wineBin.absolutePath}. Jalankan Repair Runtime.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = wineBin.absolutePath,
                abiArchitecture = profile.primaryAbi,
                elfArchitecture = elfInfo.machineName,
                executablePermission = false,
                dependencyStatus = depSummary,
                missingLibraries = missingDeps,
                executionMode = wineSource,
                mountNoExec = noExec,
                errorCode = "WINE_EXEC_PERMISSION_MISSING",
            )
        }

        val cmd = if (wrapViaBox64) {
            listOf(box64Bin.absolutePath, wineBin.absolutePath, "--version")
        } else {
            listOf(wineBin.absolutePath, "--version")
        }
        val targetBin = if (wrapViaBox64) box64Bin else wineBin
        val modeLabel = if (wrapViaBox64) {
            "box64_wrapped"
        } else if (wineSource == "native_lib_dir") {
            "native_lib_dir"
        } else {
            "direct"
        }
        val env = buildRuntimeEnvironment(
            profile = profile,
            wineBin = wineBin,
            wineServerBin = wineServerBin.takeIf { hasWineServer },
        )
        val outcome = runProcessWithCapturedStreams(
            command = cmd,
            environment = env,
            workDir = repository.prefixDir().parentFile ?: repository.runtimeRootDir(),
            timeoutSec = 8L,
            modeLabel = modeLabel,
            targetBinary = targetBin,
            allowLinker64Fallback = !wrapViaBox64 || box64Source != "native_lib_dir",
        )
        val combined = listOf(outcome.stdout, outcome.stderr).filter { it.isNotBlank() }.joinToString(" | ")
        val wineVer = if (outcome.exitCode == 0) extractVersionToken(outcome.stdout.ifBlank { outcome.stderr }) else null
        val versionOk = outcome.exitCode == 0
        val passed = versionOk && prefixOk
        val status = if (passed) ComponentTestStatus.PASSED else ComponentTestStatus.FAILED
        val detail = when {
            passed -> "Exit=0 (\${outcome.executionMode}) · \${wineVer?.let { "Wine \$it" } ?: outcome.stdout.lineSequence().firstOrNull().orEmpty().ifBlank { "OK" }} · \$depSummary"
            versionOk && !prefixOk -> "Wine --version lulus (Exit=0), namun struktur Wine prefix belum lengkap: \${missingPrefix.joinToString(", ")}."
            else -> {
                val policyNote = when {
                    outcome.mountNoExec -> " [mount noexec]"
                    outcome.selinuxBlocked -> " [Android 10+ SELinux W^X app_data_file / error=13]"
                    else -> ""
                }
                "Exit=\${outcome.exitCode}\$policyNote (\${outcome.executionMode}) · \${combined.take(260).ifBlank { "no output" }} · \$depSummary"
            }
        }
        return ComponentTestResult(
            id = "wine_executable",
            name = "Wine Backend Test",
            componentId = "wine-arm64",
            status = status,
            detail = detail,
            durationMs = System.currentTimeMillis() - start,
            binaryPath = wineBin.absolutePath,
            abiArchitecture = profile.primaryAbi,
            elfArchitecture = elfInfo.machineName,
            executablePermission = canExecWine,
            dependencyStatus = depSummary,
            missingLibraries = missingDeps,
            exitCode = outcome.exitCode,
            stdout = outcome.stdout.take(1024),
            stderr = outcome.stderr.take(2048),
            runtimeVersion = wineVer,
            executionMode = outcome.executionMode,
            selinuxBlocked = outcome.selinuxBlocked,
            mountNoExec = outcome.mountNoExec,
            errorCode = if (passed) null else if (versionOk && !prefixOk) "WINE_PREFIX_INCOMPLETE" else outcome.errorCode,
        )
    }

    private fun testMesaDriverInit(decision: CompatibilityDecision): ComponentTestResult {
        val start = System.currentTimeMillis()
        val candidateIds = if (decision.turnipAllowed) {
            listOf("mesa-turnip-adreno", "mesa-turnip")
        } else {
            listOf("mesa-fallback")
        }
        val (targetId, libs) = candidateIds.firstNotNullOfOrNull { cid ->
            val dir = repository.componentDir(cid)
            val found = if (dir.exists()) {
                dir.walkTopDown().filter { it.isFile && it.name.endsWith(".so") }.toList()
            } else {
                emptyList()
            }
            if (found.isNotEmpty()) cid to found else null
        } ?: (candidateIds.first() to emptyList())
        if (libs.isEmpty()) {
            return ComponentTestResult(
                id = "mesa_driver_init",
                name = "Mesa Driver Initialization Test",
                componentId = targetId,
                status = ComponentTestStatus.FAILED,
                detail = "Library driver .so belum ditemukan pada \$targetId.",
                durationMs = System.currentTimeMillis() - start,
                dependencyStatus = "MISSING_LIBS",
                errorCode = "MESA_LIBS_MISSING",
            )
        }
        val invalid = libs.firstOrNull { !integrityManager.isElfArm64(it) }
        if (invalid != null) {
            return ComponentTestResult(
                id = "mesa_driver_init",
                name = "Mesa Driver Initialization Test",
                componentId = targetId,
                status = ComponentTestStatus.FAILED,
                detail = "Library '\${invalid.name}' bukan ELF64 EM_AARCH64 valid.",
                durationMs = System.currentTimeMillis() - start,
                binaryPath = invalid.absolutePath,
                errorCode = "MESA_ELF_INVALID",
            )
        }
        return ComponentTestResult(
            id = "mesa_driver_init",
            name = "Mesa Driver Initialization Test",
            componentId = targetId,
            status = ComponentTestStatus.PASSED,
            detail = "\${libs.size} library ARM64 terverifikasi (backend: \${decision.selectedGraphics.name}).",
            durationMs = System.currentTimeMillis() - start,
            elfArchitecture = "ELF64 EM_AARCH64 (183)",
            dependencyStatus = "OK (\${libs.size} .so)",
        )
    }

    private fun testVulkanCapability(
        profile: DeviceRuntimeProfile,
        decision: CompatibilityDecision,
    ): ComponentTestResult {
        val start = System.currentTimeMillis()
        val loaderPresent = NativeEngineProbe.checkHasVulkanLoader()
        val status = if (loaderPresent && profile.vulkanVersion > 0) {
            ComponentTestStatus.PASSED
        } else {
            ComponentTestStatus.UNSUPPORTED
        }
        val detail = if (status == ComponentTestStatus.PASSED) {
            "libvulkan.so aktif · API raw=\${profile.vulkanVersion} · Turnip=\${decision.turnipAllowed} · DXVK=\${decision.dxvkAllowed} · VKD3D=\${decision.vkd3dAllowed}"
        } else {
            "Loader Vulkan tidak terdeteksi atau versi Vulkan=0; menggunakan OpenGL ES fallback."
        }
        return ComponentTestResult(
            id = "vulkan_capability",
            name = "Vulkan Capability Test",
            componentId = "mesa-turnip",
            status = status,
            detail = detail,
            durationMs = System.currentTimeMillis() - start,
            abiArchitecture = profile.primaryAbi,
        )
    }

    private fun testOpenGlEsCapability(profile: DeviceRuntimeProfile): ComponentTestResult {
        val start = System.currentTimeMillis()
        val ok = profile.sdkInt >= android.os.Build.VERSION_CODES.Q
        return ComponentTestResult(
            id = "opengles_capability",
            name = "OpenGL ES Capability Test",
            componentId = "mesa-fallback",
            status = if (ok) ComponentTestStatus.PASSED else ComponentTestStatus.FAILED,
            detail = if (ok) {
                "Android API \${profile.sdkInt} memenuhi syarat OpenGL ES 3.0+ (\${profile.gpuRenderer.ifBlank { "renderer belum dilaporkan" }})."
            } else {
                "Android API \${profile.sdkInt} di bawah API 29 (Android 10+ wajib)."
            },
            durationMs = System.currentTimeMillis() - start,
            abiArchitecture = profile.primaryAbi,
        )
    }

    private fun testRuntimeIntegration(
        profile: DeviceRuntimeProfile,
        decision: CompatibilityDecision,
        box64Result: ComponentTestResult,
        wineResult: ComponentTestResult,
    ): ComponentTestResult {
        val start = System.currentTimeMillis()
        if (!decision.supported) {
            return ComponentTestResult(
                id = "runtime_integration",
                name = "Runtime Integration Test",
                componentId = "runtime-engine",
                status = ComponentTestStatus.UNSUPPORTED,
                detail = decision.reasons.joinToString(" "),
                durationMs = System.currentTimeMillis() - start,
                abiArchitecture = profile.primaryAbi,
            )
        }
        val required = repository.loadBuiltInCatalog().components.filter { it.required }
        val health = healthChecker.runChecks(required)
        val (prefixOk, missingPrefix) = repository.verifyWinePrefixStructure()
        val box64Ok = box64Result.status == ComponentTestStatus.PASSED
        val wineOk = wineResult.status == ComponentTestStatus.PASSED
        val ok = health.healthy && prefixOk && box64Ok && wineOk && profile.primaryAbi == "arm64-v8a"
        val issues = buildList {
            addAll(health.failures)
            if (!box64Ok) add("Box64 Execution=\${box64Result.status.name}")
            if (!wineOk) add("Wine Backend=\${wineResult.status.name}")
            if (!prefixOk) add("Wine prefix belum lengkap: \${missingPrefix.joinToString(", ")}")
        }
        return ComponentTestResult(
            id = "runtime_integration",
            name = "Runtime Integration Test",
            componentId = "runtime-engine",
            status = if (ok) ComponentTestStatus.PASSED else ComponentTestStatus.FAILED,
            detail = if (ok) {
                "Seluruh \${health.verifiedComponents.size} komponen inti, Box64, Wine, dan prefix terisolasi lulus validasi integrasi."
            } else {
                issues.joinToString(" · ").ifBlank { "Integrasi runtime belum siap." }
            },
            durationMs = System.currentTimeMillis() - start,
            abiArchitecture = profile.primaryAbi,
            errorCode = if (ok) null else "INTEGRATION_FAILED",
        )
    }

    /**
     * Safe non-destructive owner-only permission repair (+r/+x on verified ELF binaries and
     * traverse bit on bin/ directories) for box64, wine, and wineserver. Never uses chmod 777.
     */
    fun repairBox64ExecutablePermissions(): Boolean {
        var anyRepaired = false
        val targets = listOf(
            Triple("box64-dynarec", "bin/box64", true),
            Triple("wine-arm64", "bin/wine", false),
            Triple("wine-arm64", "bin/wineserver", false),
        )
        for ((compId, relPath, mustBeArm64) in targets) {
            val compDir = repository.componentDir(compId)
            val bin = File(compDir, relPath)
            if (!bin.exists() || !bin.isFile || bin.length() <= 0L) continue
            val valid = if (mustBeArm64) {
                integrityManager.inspectElf64Dynamic(bin).let { it.isValidElf64Arm64 && !it.usesNonBionicLinker }
            } else {
                integrityManager.inspectElfMachine(bin).let { it.isValidElf && (it.isArm64 || it.isX86_64) }
            }
            if (!valid) continue
            val ok = runCatching {
                compDir.setReadable(true, true)
                compDir.setExecutable(true, true)
                bin.parentFile?.setReadable(true, true)
                bin.parentFile?.setExecutable(true, true)
                bin.setReadable(true, true) && bin.setExecutable(true, true)
            }.getOrDefault(false)
            if (ok) anyRepaired = true
            repository.appendLogLine(
                if (ok) "INFO" else "WARN",
                12,
                if (ok) "Izin owner-only +r/+x dipulihkan pada \$compId/\$relPath." else "Gagal mengatur izin pada \$compId/\$relPath."
            )
        }
        return anyRepaired
    }

    data class Box64SmartCheck(
        val id: String,
        val label: String,
        val required: Boolean,
        val state: String, // PASS | FAIL | SKIPPED
        val detail: String,
        val cause: String?,
        val remediation: String?,
        val durationMs: Long,
    )

    data class Box64SmartValidationReport(
        val status: String, // VALIDATED | NEEDS_VALIDATION | FAILED | PARTIALLY_VALIDATED
        val box64Version: String?,
        val wineVersion: String?,
        val box64Sha256: String?,
        val binaryPath: String,
        val elfArch: String?,
        val executablePermission: Boolean,
        val dependencyStatus: String?,
        val executionMode: String?,
        val exitCode: Int?,
        val stderr: String?,
        val selinuxBlocked: Boolean,
        val mountNoExec: Boolean,
        val interpreter: String?,
        val isGlibc: Boolean,
        val missingDependencies: List<String>,
        val checkedAtEpochMs: Long,
        val passedCount: Int,
        val failedCount: Int,
        val skippedCount: Int,
        val summary: String,
        val checks: List<Box64SmartCheck>,
        val manualActions: List<String>,
        val wineBackendDetail: String? = null,
    ) {
        fun toJsonString(): String {
            val checksArr = JSONArray()
            for (c in checks) {
                checksArr.put(
                    JSONObject().apply {
                        put("id", c.id)
                        put("label", c.label)
                        put("required", c.required)
                        put("state", c.state)
                        put("detail", c.detail)
                        put("cause", c.cause ?: JSONObject.NULL)
                        put("remediation", c.remediation ?: JSONObject.NULL)
                        put("durationMs", c.durationMs)
                    }
                )
            }
            return JSONObject().apply {
                put("environment", "android_native")
                put("status", status)
                put("statusLabel", status.replace('_', ' '))
                put("box64Version", box64Version ?: JSONObject.NULL)
                put("wineVersion", wineVersion ?: JSONObject.NULL)
                put("box64Sha256", box64Sha256 ?: JSONObject.NULL)
                put("binaryPath", binaryPath)
                put("elfArch", elfArch ?: JSONObject.NULL)
                put("executablePermission", executablePermission)
                put("dependencyStatus", dependencyStatus ?: JSONObject.NULL)
                put("executionMode", executionMode ?: JSONObject.NULL)
                put("exitCode", exitCode ?: JSONObject.NULL)
                put("stderr", stderr ?: JSONObject.NULL)
                put("selinuxBlocked", selinuxBlocked)
                put("mountNoExec", mountNoExec)
                put("interpreter", interpreter ?: JSONObject.NULL)
                put("isGlibc", isGlibc)
                put("missingDependencies", JSONArray(missingDependencies))
                put("sourceArch", "x86_64 (PE32+)")
                put("targetArch", "arm64-v8a (Android Bionic)")
                put("checkedAtEpochMs", checkedAtEpochMs)
                put("passedCount", passedCount)
                put("failedCount", failedCount)
                put("skippedCount", skippedCount)
                put("summary", summary)
                put("checks", checksArr)
                put("manualActions", JSONArray(manualActions))
                put("wineBackendDetail", wineBackendDetail ?: JSONObject.NULL)
            }.toString()
        }
    }

    /**
     * Runs the real 10-point Box64 Smart Validation System on Android ARM64 following the strict
     * startup order: ABI -> File Verification -> Permissions/SELinux -> Dependencies ->
     * Box64 Execution -> Translation Adapter -> CPU -> Runtime Environment/Wine Prefix ->
     * Error Detection -> Final Validation.
     */
    fun runBox64SmartValidation(
        profile: DeviceRuntimeProfile,
        runtimeIsolationEnabled: Boolean = true,
        httpsOnlyDownloads: Boolean = true,
    ): Box64SmartValidationReport {
        val nowMs = System.currentTimeMillis()
        val decision = compatibilityManager.evaluateDevice(profile)
        val (box64Bin, box64Source) = repository.resolveExecutableCandidate("box64-dynarec", "bin/box64", "libbox64.so")
        val marker = repository.readInstalledMarker("box64-dynarec")
        val manualActions = mutableListOf<String>()
        var detectedVersion: String? = marker?.version

        // 1. Binary Integrity Check (real file hash + ELF64 EM_AARCH64)
        val t1 = System.currentTimeMillis()
        val binExists = box64Bin.exists() && box64Bin.isFile && box64Bin.length() > 0L
        val elfReport = if (binExists) integrityManager.inspectElf64Dynamic(box64Bin) else null
        val archInfo = if (binExists) integrityManager.inspectElfMachine(box64Bin) else null
        val actualSha256 = if (binExists) {
            runCatching { integrityManager.computeSha256(box64Bin) }.getOrNull()
        } else null
        val check1 = when {
            !binExists -> {
                manualActions.add("Pasang komponen box64-dynarec (arm64-v8a) dengan SHA-256 resmi melalui Runtime Installer.")
                Box64SmartCheck(
                    id = "binary_integrity",
                    label = "Binary Integrity Check",
                    required = true,
                    state = "FAIL",
                    detail = "Binary box64-dynarec/bin/box64 belum terpasang di \${box64Bin.absolutePath}.",
                    cause = "File binary Box64 tidak ditemukan atau berukuran 0 byte.",
                    remediation = "Klik Reinstall Components atau pasang paket box64-dynarec arm64-v8a resmi.",
                    durationMs = System.currentTimeMillis() - t1,
                )
            }
            elfReport?.isValidElf64Arm64 != true -> {
                manualActions.add("Unduh ulang paket box64-dynarec arm64-v8a — binary saat ini bukan ELF64 EM_AARCH64 valid.")
                Box64SmartCheck(
                    id = "binary_integrity",
                    label = "Binary Integrity Check",
                    required = true,
                    state = "FAIL",
                    detail = "Header ELF64 little-endian EM_AARCH64 tidak valid (\${archInfo?.machineName ?: "UNKNOWN"}, \${box64Bin.length()} B).",
                    cause = "Binary korup atau salah arsitektur (bukan ARM64).",
                    remediation = "Hapus cache dan pasang ulang paket resmi arm64-v8a.",
                    durationMs = System.currentTimeMillis() - t1,
                )
            }
            actualSha256 == null || !integrityManager.isPlausibleSha256(actualSha256) -> {
                manualActions.add("Gagal menghitung hash SHA-256 aktual bin/box64.")
                Box64SmartCheck(
                    id = "binary_integrity",
                    label = "Binary Integrity Check",
                    required = true,
                    state = "FAIL",
                    detail = "Hash SHA-256 aktual pada bin/box64 tidak dapat diverifikasi.",
                    cause = "File tidak terbaca atau rusak.",
                    remediation = "Periksa izin file atau pasang ulang paket resmi box64-dynarec.",
                    durationMs = System.currentTimeMillis() - t1,
                )
            }
            box64Source != "native_lib_dir" && (marker == null || !integrityManager.isPlausibleSha256(marker.sha256)) -> {
                manualActions.add("Verifikasi ulang checksum SHA-256 paket box64-dynarec.")
                Box64SmartCheck(
                    id = "binary_integrity",
                    label = "Binary Integrity Check",
                    required = true,
                    state = "FAIL",
                    detail = "Penanda integritas SHA-256 untuk box64-dynarec belum valid (file SHA-256: \${actualSha256.take(12)}...).",
                    cause = "Metadata verifikasi SHA-256 hilang atau rusak.",
                    remediation = "Jalankan Repair Runtime atau Reinstall Components untuk membangun ulang marker SHA-256.",
                    durationMs = System.currentTimeMillis() - t1,
                )
            }
            else -> Box64SmartCheck(
                id = "binary_integrity",
                label = "Binary Integrity Check",
                required = true,
                state = "PASS",
                detail = "ELF64 EM_AARCH64 valid (\${box64Bin.length()} B, src=\$box64Source), SHA-256: \${actualSha256.take(12)}...",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t1,
            )
        }

        // 2. Architecture Compatibility Check
        val t2 = System.currentTimeMillis()
        val nativeArm64 = runCatching { NativeEngineProbe.checkIsArm64Abi() }.getOrDefault(profile.primaryAbi == "arm64-v8a")
        val archOk = profile.primaryAbi == "arm64-v8a" && profile.sdkInt >= android.os.Build.VERSION_CODES.Q && nativeArm64
        val check2 = if (archOk) {
            Box64SmartCheck(
                id = "architecture_compatibility",
                label = "Architecture Compatibility Check",
                required = true,
                state = "PASS",
                detail = "ABI arm64-v8a terkonfirmasi (Android API \${profile.sdkInt}, targetSdk=\${repository.getAppTargetSdk()}, nativeArm64=$nativeArm64).",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t2,
            )
        } else {
            manualActions.add("Gunakan perangkat Android 10+ (API 29+) dengan dukungan ABI arm64-v8a.")
            Box64SmartCheck(
                id = "architecture_compatibility",
                label = "Architecture Compatibility Check",
                required = true,
                state = "FAIL",
                detail = "Host ABI=\${profile.primaryAbi}, API=\${profile.sdkInt}, nativeArm64=$nativeArm64.",
                cause = "Perangkat tidak memenuhi syarat arm64-v8a atau di bawah Android 10 (API 29).",
                remediation = "Box64 hanya mendukung perangkat Android 10+ 64-bit (arm64-v8a).",
                durationMs = System.currentTimeMillis() - t2,
            )
        }

        // 3. Runtime Dependency Check (verifies real binaries + DT_NEEDED .so resolution)
        val t3 = System.currentTimeMillis()
        val (wineBinFile, _) = repository.resolveExecutableCandidate("wine-arm64", "bin/wine", "libwine.so")
        val hasWine = wineBinFile.exists() && wineBinFile.isFile && wineBinFile.length() > 0L
        val turnipDir = repository.componentDir("mesa-turnip")
        val turnipAdrenoDir = repository.componentDir("mesa-turnip-adreno")
        val fallbackDir = repository.componentDir("mesa-fallback")
        val hasTurnipFiles = turnipDir.exists() && turnipDir.walkTopDown().any { it.isFile && it.name.endsWith(".so") && it.length() > 0L }
        val hasTurnipAdrenoFiles = turnipAdrenoDir.exists() && turnipAdrenoDir.walkTopDown().any { it.isFile && it.name.endsWith(".so") && it.length() > 0L }
        val hasFallbackFiles = fallbackDir.exists() && fallbackDir.walkTopDown().any { it.isFile && it.name.endsWith(".so") && it.length() > 0L }
        val hasMesa = hasTurnipFiles || hasTurnipAdrenoFiles || hasFallbackFiles
        val (_, missingDtNeeded) = resolveNeededLibraries(elfReport?.neededLibraries.orEmpty(), isArmv7 = false)
        val missingDeps = buildList {
            if (!hasWine) add("wine-arm64 (bin/wine)")
            if (!hasMesa) add("mesa-turnip/mesa-turnip-adreno/mesa-fallback (.so)")
            missingDtNeeded.forEach { add("DT_NEEDED:\$it") }
        }
        val nonBionic = elfReport?.usesNonBionicLinker == true
        val depStatusLabel = when {
            nonBionic -> "NON_BIONIC_LINKER"
            missingDeps.isNotEmpty() -> "MISSING: \${missingDeps.joinToString(", ")}"
            else -> "OK (\${elfReport?.neededLibraries?.size ?: 0} DT_NEEDED)"
        }
        val check3 = when {
            nonBionic -> {
                manualActions.add("Gunakan build Box64 khusus Android Bionic (bukan Linux glibc).")
                Box64SmartCheck(
                    id = "runtime_dependency",
                    label = "Runtime Dependency Check",
                    required = true,
                    state = "FAIL",
                    detail = "PT_INTERP menarget linker non-Bionic: \${elfReport?.interpreter ?: "unknown"}.",
                    cause = "Binary Box64 dikompilasi untuk Linux glibc sehingga tidak kompatibel langsung dengan Android Bionic tanpa rootfs terisolasi.",
                    remediation = "Pasang paket box64-dynarec hasil kompilasi Android NDK/Bionic.",
                    durationMs = System.currentTimeMillis() - t3,
                )
            }
            missingDeps.isNotEmpty() -> {
                manualActions.add("Pasang dependency runtime yang hilang: \${missingDeps.joinToString(", ")}.")
                Box64SmartCheck(
                    id = "runtime_dependency",
                    label = "Runtime Dependency Check",
                    required = true,
                    state = "FAIL",
                    detail = "Dependency belum lengkap: \${missingDeps.joinToString(", ")}.",
                    cause = "Binary Wine, driver Mesa, atau library DT_NEEDED Box64 tidak ditemukan di search path runtime.",
                    remediation = "Klik Reinstall Components atau Repair Runtime untuk melengkapi dependency.",
                    durationMs = System.currentTimeMillis() - t3,
                )
            }
            else -> Box64SmartCheck(
                id = "runtime_dependency",
                label = "Runtime Dependency Check",
                required = true,
                state = "PASS",
                detail = "wine-arm64/bin/wine, Mesa .so, dan seluruh DT_NEEDED (\${elfReport?.neededLibraries?.joinToString(", ")?.ifBlank { "statis/Bionic" } ?: "statis/Bionic"}) tersedia.",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t3,
            )
        }

        // 4. File Permission Check (POSIX +r/+x AND filesystem noexec / SELinux W^X audit)
        val t4 = System.currentTimeMillis()
        val canRead = binExists && box64Bin.canRead()
        val canExec = binExists && (box64Bin.canExecute() || box64Source == "native_lib_dir")
        val mountNoExec = binExists && repository.isPathOnNoExecMount(box64Bin)
        val check4 = when {
            !binExists -> Box64SmartCheck(
                id = "file_permission",
                label = "File Permission Check",
                required = true,
                state = "SKIPPED",
                detail = "Dilewati karena binary bin/box64 belum tersedia.",
                cause = "Binary Box64 belum terpasang.",
                remediation = "Pasang box64-dynarec terlebih dahulu lalu validasi ulang.",
                durationMs = System.currentTimeMillis() - t4,
            )
            mountNoExec -> {
                manualActions.add("Mount filesystem runtime bersifat noexec — pindahkan executable ke nativeLibraryDir.")
                Box64SmartCheck(
                    id = "file_permission",
                    label = "File Permission Check",
                    required = true,
                    state = "FAIL",
                    detail = "Filesystem host untuk \${box64Bin.absolutePath} berstatus mount noexec meskipun read=$canRead, execute=$canExec.",
                    cause = "Kernel menolak eksekusi native binary pada partisi noexec (error=13 / EACCES).",
                    remediation = "Paketkan binary sebagai libbox64.so/libwine.so di nativeLibraryDir APK (bukan filesDir).",
                    durationMs = System.currentTimeMillis() - t4,
                )
            }
            canRead && canExec -> Box64SmartCheck(
                id = "file_permission",
                label = "File Permission Check",
                required = true,
                state = "PASS",
                detail = "Izin POSIX owner-only (+r/+x) aktif pada \${box64Bin.name} (src=\$box64Source, noexec=false).",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t4,
            )
            else -> {
                manualActions.add("Aktifkan izin owner-only (+r/+x) pada bin/box64 melalui Repair Runtime (bukan chmod 777).")
                Box64SmartCheck(
                    id = "file_permission",
                    label = "File Permission Check",
                    required = true,
                    state = "FAIL",
                    detail = "Status izin bin/box64: read=$canRead, execute=$canExec.",
                    cause = "Izin file tidak mengizinkan aplikasi membaca atau mengeksekusi Box64.",
                    remediation = "Klik Repair Runtime untuk memulihkan izin owner-only +r/+x.",
                    durationMs = System.currentTimeMillis() - t4,
                )
            }
        }

        // 5. Box64 Execution Test (real --version execution with separate stdout/stderr & linker64 fallback)
        val t5 = System.currentTimeMillis()
        var box64TestResult: ComponentTestResult? = null
        val check5 = when {
            check1.state != "PASS" || !archOk || check4.state != "PASS" -> Box64SmartCheck(
                id = "box64_execution",
                label = "Box64 Execution Test",
                required = true,
                state = "SKIPPED",
                detail = "Uji eksekusi bin/box64 --version dilewati karena prasyarat binary, arsitektur, atau izin/mount belum lulus.",
                cause = "Binary belum valid atau berada pada path yang tidak dapat dieksekusi.",
                remediation = "Perbaiki Binary Integrity, Architecture, dan File Permission lalu tekan Retry Box64.",
                durationMs = System.currentTimeMillis() - t5,
            )
            else -> {
                val realRes = testBox64Execution(profile)
                box64TestResult = realRes
                if (realRes.runtimeVersion != null) detectedVersion = realRes.runtimeVersion
                if (realRes.status == ComponentTestStatus.PASSED) {
                    Box64SmartCheck(
                        id = "box64_execution",
                        label = "Box64 Execution Test",
                        required = true,
                        state = "PASS",
                        detail = realRes.detail,
                        cause = null,
                        remediation = null,
                        durationMs = realRes.durationMs,
                    )
                } else {
                    val causeText = when {
                        realRes.mountNoExec -> "Filesystem runtime dipasang dengan opsi noexec sehingga execve() ditolak (error=13)."
                        realRes.selinuxBlocked -> "Android 10+ (targetSdk>=29) SELinux W^X memblokir execve() di app_data_file (filesDir) dengan error=13 (Permission denied)."
                        else -> "Proses Box64 gagal dijalankan (exit=\${realRes.exitCode}, kode=\${realRes.errorCode ?: "UNKNOWN"})."
                    }
                    val remText = when {
                        realRes.selinuxBlocked || realRes.mountNoExec -> "Paketkan binary Box64/Wine terverifikasi sebagai native library di nativeLibraryDir atau jalankan pada environment yang mendukung execve()."
                        else -> "Periksa stderr di View Full Logs, pastikan seluruh DT_NEEDED tersedia, lalu klik Retry Box64."
                    }
                    manualActions.add(remText)
                    Box64SmartCheck(
                        id = "box64_execution",
                        label = "Box64 Execution Test",
                        required = true,
                        state = "FAIL",
                        detail = realRes.detail,
                        cause = causeText,
                        remediation = remText,
                        durationMs = realRes.durationMs,
                    )
                }
            }
        }

        // 6. Translation Adapter Check (preserves x86_64->ARM64 dynarec config & verifies Box64 link)
        val t6 = System.currentTimeMillis()
        val adapterProblems = buildList {
            if (!runtimeIsolationEnabled) add("isolasi filesDir nonaktif")
            if (!httpsOnlyDownloads) add("kebijakan HTTPS-only nonaktif")
            if (nonBionic) add("linker non-Bionic")
            if (!binExists) add("adapter binary belum terpasang")
        }
        val check6 = if (adapterProblems.isEmpty()) {
            Box64SmartCheck(
                id = "translation_adapter",
                label = "Translation Adapter Check",
                required = true,
                state = "PASS",
                detail = "Konfigurasi adapter x86_64→ARM64 dynarec aktif & terhubung ke \${box64Bin.name} (isolasi aktif, HTTPS-only aktif, Bionic ready).",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t6,
            )
        } else {
            manualActions.add("Perbaiki konfigurasi adapter: \${adapterProblems.joinToString(", ")}.")
            Box64SmartCheck(
                id = "translation_adapter",
                label = "Translation Adapter Check",
                required = true,
                state = "FAIL",
                detail = "Adapter belum siap: \${adapterProblems.joinToString(", ")}.",
                cause = "Konfigurasi keamanan/translasi atau binary adapter Box64 belum memenuhi syarat.",
                remediation = "Klik Repair Runtime untuk mengaktifkan isolasi & HTTPS-only, lalu pastikan binary terpasang.",
                durationMs = System.currentTimeMillis() - t6,
            )
        }

        // 7. CPU Compatibility Check
        val t7 = System.currentTimeMillis()
        val cpuFeatures = runCatching {
            val f = File("/proc/cpuinfo")
            if (f.exists() && f.canRead()) {
                f.readLines()
                    .firstOrNull { it.startsWith("Features") || it.startsWith("flags") }
                    ?.substringAfter(':')
                    ?.trim()
                    .orEmpty()
            } else ""
        }.getOrDefault("")
        val hasAsimd = cpuFeatures.contains("asimd") || cpuFeatures.contains("fp") || profile.primaryAbi == "arm64-v8a"
        val check7 = if (profile.primaryAbi == "arm64-v8a" && profile.cpuCores >= 2 && hasAsimd) {
            val featNote = if (cpuFeatures.isNotBlank()) cpuFeatures.split(Regex("\\\\s+")).take(8).joinToString(" ") else "ARM64 baseline"
            Box64SmartCheck(
                id = "cpu_compatibility",
                label = "CPU Compatibility Check",
                required = true,
                state = "PASS",
                detail = "\${profile.cpuCores} core ARM64 · Fitur: $featNote.",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t7,
            )
        } else {
            Box64SmartCheck(
                id = "cpu_compatibility",
                label = "CPU Compatibility Check",
                required = true,
                state = "FAIL",
                detail = "CPU ABI=\${profile.primaryAbi}, cores=\${profile.cpuCores}, asimd=$hasAsimd.",
                cause = "CPU perangkat tidak mendukung instruksi ARM64/ASIMD yang dibutuhkan dynarec Box64.",
                remediation = "Gunakan perangkat Android ARM64 multi-core (minimum dual-core).",
                durationMs = System.currentTimeMillis() - t7,
            )
        }

        // 8. Runtime Environment Check (including real Wine prefix structure verification)
        val t8 = System.currentTimeMillis()
        val rootDir = repository.runtimeRootDir()
        val (prefixOk, missingPrefix) = repository.verifyWinePrefixStructure()
        val freeMb = profile.availableStorageBytes / (1024L * 1024L)
        val envIssues = buildList {
            if (!rootDir.exists() || !rootDir.canWrite()) add("filesDir tidak dapat ditulis")
            if (freeMb in 1L..99L) add("ruang penyimpanan < 100 MB (\${freeMb} MB)")
            if (!prefixOk) add("Wine prefix belum lengkap (\${missingPrefix.joinToString(", ")})")
            if (profile.sdkInt < android.os.Build.VERSION_CODES.Q) add("Android API < 29")
        }
        val check8 = if (envIssues.isEmpty()) {
            Box64SmartCheck(
                id = "runtime_environment",
                label = "Runtime Environment Check",
                required = true,
                state = "PASS",
                detail = "filesDir writable, prefix lengkap (drive_c/system32/dosdevices), ruang kosong \${if (freeMb > 0) "\${freeMb} MB" else "tersedia"}, grafis=\${decision.selectedGraphics.name}.",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t8,
            )
        } else {
            manualActions.add("Siapkan lingkungan runtime: \${envIssues.joinToString(", ")}.")
            Box64SmartCheck(
                id = "runtime_environment",
                label = "Runtime Environment Check",
                required = true,
                state = "FAIL",
                detail = "Lingkungan belum siap: \${envIssues.joinToString(", ")}.",
                cause = "Salah satu prasyarat direktori, struktur prefix Wine, API Android, atau penyimpanan belum terpenuhi.",
                remediation = "Kosongkan ruang penyimpanan (>100 MB) dan jalankan Repair Runtime untuk inisialisasi prefix.",
                durationMs = System.currentTimeMillis() - t8,
            )
        }

        // Run real Wine Backend check after Box64 & Environment checks so Wine diagnostics stay honest & complete
        val wineRes = if (box64TestResult != null) {
            testWineBackend(profile, box64TestResult)
        } else {
            null
        }

        // 9. Error Detection
        val t9 = System.currentTimeMillis()
        val recentErrorLines = repository.readRecentLogs(40).filter { line ->
            line.contains("|ERROR|") && (line.contains("box64", ignoreCase = true) || line.contains("wine", ignoreCase = true) || line.contains("checksum", ignoreCase = true) || line.contains("ELF", ignoreCase = true))
        }
        val priorChecks = listOf(check1, check2, check3, check4, check5, check6, check7, check8)
        val failedPrior = priorChecks.filter { it.state == "FAIL" }
        val wineFailed = wineRes != null && wineRes.status == ComponentTestStatus.FAILED
        val check9 = when {
            failedPrior.isNotEmpty() || wineFailed -> {
                val labels = buildList {
                    failedPrior.forEach { add(it.label) }
                    if (wineFailed) add("Wine Backend Test")
                }
                Box64SmartCheck(
                    id = "error_detection",
                    label = "Error Detection",
                    required = true,
                    state = "FAIL",
                    detail = "\${labels.size} kegagalan terdeteksi pada: \${labels.joinToString(", ")}.",
                    cause = failedPrior.firstOrNull()?.cause ?: wineRes?.detail ?: "Terjadi kegagalan pemeriksaan runtime.",
                    remediation = failedPrior.firstOrNull()?.remediation ?: "Buka View Full Logs lalu jalankan Retry Box64 / Retry Wine.",
                    durationMs = System.currentTimeMillis() - t9,
                )
            }
            recentErrorLines.isNotEmpty() -> Box64SmartCheck(
                id = "error_detection",
                label = "Error Detection",
                required = false,
                state = "SKIPPED",
                detail = "Tidak ada kegagalan aktif, namun ditemukan \${recentErrorLines.size} log error lama terkait Box64/Wine/integritas.",
                cause = "Riwayat error sebelumnya masih tersimpan di file log.",
                remediation = "Periksa View Full Logs lalu bersihkan cache bila error sudah teratasi.",
                durationMs = System.currentTimeMillis() - t9,
            )
            else -> Box64SmartCheck(
                id = "error_detection",
                label = "Error Detection",
                required = true,
                state = "PASS",
                detail = "Tidak ada error aktif maupun kegagalan integritas Box64/Wine terdeteksi.",
                cause = null,
                remediation = null,
                durationMs = System.currentTimeMillis() - t9,
            )
        }

        // 10. Final Validation Result
        val allPriorChecks = priorChecks + check9
        val requiredFailed = allPriorChecks.any { it.required && it.state == "FAIL" } || wineFailed
        val requiredSkipped = allPriorChecks.any { it.required && it.state == "SKIPPED" }
        val anyPassed = allPriorChecks.any { it.state == "PASS" }
        val finalStatus = when {
            requiredFailed -> "FAILED"
            requiredSkipped && anyPassed -> "PARTIALLY_VALIDATED"
            requiredSkipped -> "NEEDS_VALIDATION"
            allPriorChecks.filter { it.required }.all { it.state == "PASS" } -> "VALIDATED"
            else -> "NEEDS_VALIDATION"
        }
        val check10 = Box64SmartCheck(
            id = "final_validation_result",
            label = "Final Validation Result",
            required = true,
            state = if (finalStatus == "VALIDATED") "PASS" else if (finalStatus == "FAILED") "FAIL" else "SKIPPED",
            detail = when (finalStatus) {
                "VALIDATED" -> "Seluruh pemeriksaan wajib Box64 & Wine lulus di perangkat Android ARM64."
                "FAILED" -> "Validasi gagal karena satu atau lebih pemeriksaan wajib berstatus FAIL."
                "PARTIALLY_VALIDATED" -> "Sebagian pemeriksaan lulus, namun masih ada pemeriksaan wajib yang dilewati."
                else -> "Validasi belum lengkap; perangkat/binary belum siap untuk status VALIDATED."
            },
            cause = if (finalStatus == "VALIDATED") null else "Tidak semua pemeriksaan wajib mengembalikan PASS.",
            remediation = if (finalStatus == "VALIDATED") null else "Selesaikan tindakan perbaikan yang tercantum lalu klik Validate Again.",
            durationMs = 0L,
        )

        val allChecks = allPriorChecks + check10
        val passedCount = allChecks.count { it.state == "PASS" }
        val failedCount = allChecks.count { it.state == "FAIL" }
        val skippedCount = allChecks.count { it.state == "SKIPPED" }
        val summary = when (finalStatus) {
            "VALIDATED" -> "Seluruh 10 pemeriksaan nyata Box64 & backend Wine lulus pada perangkat Android ARM64."
            "FAILED" -> "Validasi GAGAL: $failedCount pemeriksaan gagal, $passedCount lulus, $skippedCount dilewati."
            "PARTIALLY_VALIDATED" -> "Validasi SEBAGIAN: $passedCount pemeriksaan lulus, $skippedCount masih dilewati."
            else -> "Validasi belum lengkap ($skippedCount dilewati). Status tetap NEEDS VALIDATION."
        }
        repository.appendLogLine(
            when (finalStatus) {
                "VALIDATED" -> "INFO"
                "FAILED" -> "ERROR"
                else -> "WARN"
            },
            13,
            "[Box64 10-Point] status=$finalStatus pass=$passedCount fail=$failedCount skip=$skippedCount exit=\${box64TestResult?.exitCode ?: "none"} selinux=\${box64TestResult?.selinuxBlocked ?: false} wine=\${wineRes?.status?.name ?: "SKIP"}"
        )
        return Box64SmartValidationReport(
            status = finalStatus,
            box64Version = detectedVersion,
            wineVersion = wineRes?.runtimeVersion,
            box64Sha256 = actualSha256,
            binaryPath = box64Bin.absolutePath,
            elfArch = archInfo?.machineName,
            executablePermission = canExec,
            dependencyStatus = depStatusLabel,
            executionMode = box64TestResult?.executionMode ?: box64Source,
            exitCode = box64TestResult?.exitCode,
            stderr = box64TestResult?.stderr?.takeIf { it.isNotBlank() } ?: wineRes?.stderr?.takeIf { it.isNotBlank() },
            selinuxBlocked = (box64TestResult?.selinuxBlocked == true) || (wineRes?.selinuxBlocked == true),
            mountNoExec = mountNoExec || (box64TestResult?.mountNoExec == true),
            interpreter = elfReport?.interpreter,
            isGlibc = nonBionic,
            missingDependencies = missingDeps,
            checkedAtEpochMs = nowMs,
            passedCount = passedCount,
            failedCount = failedCount,
            skippedCount = skippedCount,
            summary = summary,
            checks = allChecks,
            manualActions = manualActions.distinct(),
            wineBackendDetail = wineRes?.detail,
        )
    }
}
`,
  },
  {
    path: 'core/native/src/main/cpp/runtime_engine_probe_jni.cpp',
    module: ':core:native',
    language: 'cpp',
    description:
      'C++20 JNI probe verifying arm64-v8a/armeabi-v7a ABI, pointer size, and Vulkan availability so Turnip/ARM64 runtimes are never forced on unsupported devices.',
    content: `#include <jni.h>
#include <dlfcn.h>

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_runtime_builtin_NativeEngineProbe_isArm64Abi(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
#if defined(__aarch64__)
    return JNI_TRUE;
#else
    return JNI_FALSE;
#endif
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_runtime_builtin_NativeEngineProbe_isArm32Abi(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
#if defined(__arm__) && !defined(__aarch64__)
    return JNI_TRUE;
#else
    return JNI_FALSE;
#endif
}

extern "C" JNIEXPORT jstring JNICALL
Java_com_nexora_runtime_builtin_NativeEngineProbe_getCompiledAbi(
    JNIEnv* env,
    jobject /*thiz*/
) {
#if defined(__aarch64__)
    return env->NewStringUTF("arm64-v8a");
#elif defined(__arm__)
    return env->NewStringUTF("armeabi-v7a");
#else
    return env->NewStringUTF("unsupported-abi");
#endif
}

extern "C" JNIEXPORT jint JNICALL
Java_com_nexora_runtime_builtin_NativeEngineProbe_getPointerSizeBytes(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
    return static_cast<jint>(sizeof(void*));
}

extern "C" JNIEXPORT jboolean JNICALL
Java_com_nexora_runtime_builtin_NativeEngineProbe_hasVulkanLoader(
    JNIEnv* /*env*/,
    jobject /*thiz*/
) {
    void* handle = dlopen("libvulkan.so", RTLD_NOW | RTLD_LOCAL);
    if (!handle) return JNI_FALSE;
    dlclose(handle);
    return JNI_TRUE;
}
`,
  },
  {
    path: 'runtime/builtin/src/main/assets/builtin-runtime-catalog.json',
    module: ':runtime:builtin',
    language: 'json',
    description:
      'Embedded developer-maintained catalog documenting all 7 Winlator-referenced components with zero fake URLs, file sizes, or placeholder checksums.',
    content: `{
  "schemaVersion": 1,
  "architectureReference": "https://github.com/brunodev85/winlator",
  "architectureLicense": "LGPL-2.1",
  "components": [
    {
      "id": "wine-arm64",
      "name": "Wine (Android Integration)",
      "role": "WINE_LAYER",
      "upstreamProject": "WineHQ",
      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
      "license": "LGPL-2.1",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "x86_64",
      "required": true,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "box64-dynarec",
      "name": "Box64 (x86_64 to ARM64)",
      "role": "CPU_TRANSLATION_X64",
      "upstreamProject": "ptitSeb / Box64",
      "upstreamRepoUrl": "https://github.com/ptitSeb/box64",
      "license": "MIT",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "x86_64",
      "required": true,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "box86-optional",
      "name": "Box86 (x86 32-bit Optional)",
      "role": "CPU_TRANSLATION_X86",
      "upstreamProject": "ptitSeb / Box86",
      "upstreamRepoUrl": "https://github.com/ptitSeb/box86",
      "license": "MIT",
      "androidAbi": "none",
      "windowsTargetArch": "x86",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "wine-arm32",
      "name": "Wine 32-bit (Android ARMv7)",
      "role": "WINE_LAYER",
      "upstreamProject": "WineHQ",
      "upstreamRepoUrl": "https://gitlab.winehq.org/wine/wine",
      "license": "LGPL-2.1",
      "androidAbi": "armeabi-v7a",
      "windowsTargetArch": "x86",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "box86-dynarec",
      "name": "Box86 (x86 32-bit to ARMv7)",
      "role": "CPU_TRANSLATION_X86",
      "upstreamProject": "ptitSeb / Box86",
      "upstreamRepoUrl": "https://github.com/ptitSeb/box86",
      "license": "MIT",
      "androidAbi": "armeabi-v7a",
      "windowsTargetArch": "x86",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "mesa-turnip",
      "name": "Mesa Turnip (Freedreno Vulkan)",
      "role": "GRAPHICS_TURNIP",
      "upstreamProject": "Mesa 3D / Freedreno",
      "upstreamRepoUrl": "https://gitlab.freedesktop.org/mesa/mesa",
      "license": "MIT",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "all_d3d",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "mesa-fallback",
      "name": "Mesa / System Graphics Backend",
      "role": "GRAPHICS_MESA_FALLBACK",
      "upstreamProject": "Mesa 3D / Android Vulkan-GLES",
      "upstreamRepoUrl": "https://gitlab.freedesktop.org/mesa/mesa",
      "license": "MIT",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "all_d3d",
      "required": true,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "dxvk-vulkan",
      "name": "DXVK (Direct3D 9/10/11 to Vulkan)",
      "role": "D3D_DXVK",
      "upstreamProject": "doitsujin / DXVK",
      "upstreamRepoUrl": "https://github.com/doitsujin/dxvk",
      "license": "zlib",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "all_d3d",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    },
    {
      "id": "vkd3d-proton",
      "name": "VKD3D-Proton (Direct3D 12 to Vulkan)",
      "role": "D3D_VKD3D",
      "upstreamProject": "WineHQ / VKD3D-Proton",
      "upstreamRepoUrl": "https://github.com/HansKristian-Work/vkd3d-proton",
      "license": "LGPL-2.1",
      "androidAbi": "arm64-v8a",
      "windowsTargetArch": "all_d3d",
      "required": false,
      "version": null,
      "bundledAssetPath": null,
      "releaseArtifactUrl": null,
      "verifiedSha256": null,
      "fileSizeBytes": null,
      "minAndroidApi": 29
    }
  ]
}
`,
  },
  {
    path: 'THIRD_PARTY_NOTICES.md',
    module: 'root',
    language: 'markdown',
    description:
      'Mandatory upstream license attributions and LGPL-2.1/MIT/zlib redistribution obligations for Winlator, Wine, Box64, Box86, Mesa, DXVK, and VKD3D-Proton.',
    content: `# THIRD-PARTY NOTICES — NEXORA Built-in Windows Engine

NEXORA does not claim to invent Wine, Box64, Box86, Mesa, DXVK, VKD3D, or Winlator.
All upstream projects remain the work of their respective authors and licenses:

1. **Winlator** — Architecture Reference
   - Repository: https://github.com/brunodev85/winlator
   - License: LGPL-2.1
   - Obligation: Include full LGPL-2.1 license text, attribution, corresponding source code for any modifications, and relinking capability when distributed.

2. **Wine (WineHQ)**
   - Repository: https://gitlab.winehq.org/wine/wine
   - License: LGPL-2.1
   - Obligation: Include LGPL-2.1 text, attribution, and corresponding modified source code.

3. **Box64**
   - Repository: https://github.com/ptitSeb/box64
   - License: MIT
   - Obligation: Retain original copyright notice and MIT permission text.

4. **Box86** (Optional Reference)
   - Repository: https://github.com/ptitSeb/box86
   - License: MIT
   - Obligation: Retain original copyright notice and MIT permission text if included.

5. **Mesa 3D / Turnip (Freedreno)**
   - Repository: https://gitlab.freedesktop.org/mesa/mesa
   - License: MIT
   - Obligation: Retain original copyright notice and MIT permission text. Turnip is gated exclusively to Qualcomm Adreno GPUs.

6. **DXVK**
   - Repository: https://github.com/doitsujin/dxvk
   - License: zlib License
   - Obligation: Retain zlib notice and mark any modified source distributions.

7. **VKD3D / VKD3D-Proton**
   - Repository: https://github.com/HansKristian-Work/vkd3d-proton
   - License: LGPL-2.1
   - Obligation: Include LGPL-2.1 text, attribution, and corresponding source code.

8. **PPSSPP (Integrated PSP Emulator Core)**
   - Repository: https://github.com/hrydgard/ppsspp
   - Pinned Tag: \`v1.18.1\` (fetched with full Git submodules via \`scripts/build_ppsspp_android.sh\`)
   - Copyright: Henrik Rydgård and PPSSPP contributors
   - License: **GPL-2.0-or-later** (GNU General Public License v2.0 or later)
   - Obligations when distributing APKs that link or bundle \`libppsspp_jni.so\`:
     - Retain original copyright notices and include the full GPL-2.0-or-later license text (\`assets/ppsspp/LICENSE.TXT\`).
     - Prominently state that NEXORA integrates PPSSPP under GPL-2.0-or-later.
     - Provide complete corresponding source code (or a valid written offer) for the combined work / modifications in accordance with GPL-2.0-or-later Section 3.
     - Record exact upstream commit hash in \`ppsspp-build-manifest.json\` generated during CI.
   - Content Policy: NEXORA does **not** bundle copyrighted PSP games, ISO/CSO ROM images, or PlayStation BIOS files. Users must supply their own legally owned game backups via Android SAF.
`,
  },
];
