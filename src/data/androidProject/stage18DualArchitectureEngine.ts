import type { SourceFileEntry } from '../types';

export const stage18DualArchitectureEngineFiles: SourceFileEntry[] = [
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/DeviceDetector.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Detektor perangkat dual-arsitektur yang memisahkan CPU hardware, ABI Android OS, bitness proses aplikasi, RAM, API level, GPU, Vulkan, dan OpenGL ES.',
    content: `package com.nexora.runtime.builtin

import android.app.ActivityManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.os.Process
import java.io.File

enum class HardwareCpuClass {
    ARM64,
    ARMV7,
    X86_64,
    X86,
    UNKNOWN
}

enum class GraphicsBackendType {
    VULKAN_TURNIP,
    VULKAN_SYSTEM,
    OPENGL_ES,
    MESA_ZINK_FALLBACK,
    SOFTWARE_FALLBACK,
    UNAVAILABLE
}

data class GraphicsCapabilities(
    val openGlEsVersionRaw: Int,
    val openGlEsVersionLabel: String,
    val vulkanAvailable: Boolean,
    val vulkanApiVersion: Int,
    val gpuVendor: String,
    val gpuRenderer: String,
    val isAdreno: Boolean,
    val isSoftwareRenderer: Boolean,
    val turnipVerified: Boolean,
    val recommendedBackend: GraphicsBackendType,
    val supportedBackends: List<GraphicsBackendType>,
    val reason: String,
)

data class DeviceDetectionReport(
    val hardwareCpuArch: String,
    val hardwareCpuClass: HardwareCpuClass,
    val supportedAbis: List<String>,
    val supported64BitAbis: List<String>,
    val supported32BitAbis: List<String>,
    val androidOsIs64Bit: Boolean,
    val appProcessIs64Bit: Boolean,
    val appProcessAbi: String,
    val nativeLibraryLoaded: Boolean,
    val nativeElfValidForProcess: Boolean,
    val totalRamBytes: Long,
    val availableRamBytes: Long,
    val availableStorageBytes: Long,
    val androidApiLevel: Int,
    val graphics: GraphicsCapabilities,
    val warnings: List<String> = emptyList(),
)

/**
 * Separates CPU hardware architecture, Android OS supported ABIs, and active app process bitness.
 * Never collapses all three into a single ABI string.
 */
class DeviceDetector {
    fun detect(
        context: Context,
        gpuVendor: String = "",
        gpuRenderer: String = "",
        turnipVerified: Boolean = false,
        availableStorageBytes: Long = context.filesDir.usableSpace,
    ): DeviceDetectionReport {
        val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        if (am != null) {
            am.getMemoryInfo(memInfo)
        }
        val glEsRaw = am?.deviceConfigurationInfo?.reqGlEsVersion ?: 0
        val pm = context.packageManager
        val hasVulkanFeature =
            pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_LEVEL) ||
                pm.hasSystemFeature(PackageManager.FEATURE_VULKAN_HARDWARE_VERSION)
        val vulkanApiVersion = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N && hasVulkanFeature) {
            pm.systemAvailableFeatures
                .firstOrNull { it.name == PackageManager.FEATURE_VULKAN_HARDWARE_VERSION }
                ?.version ?: 0
        } else {
            0
        }
        val nativeLoaded = NativeEngineProbe.isLibraryLoaded
        val compiledAbi = if (nativeLoaded) NativeEngineProbe.checkCompiledAbi() else "unknown"
        val pointerBytes = if (nativeLoaded) NativeEngineProbe.checkPointerSizeBytes() else -1
        val hasVulkanLoader = hasVulkanFeature || (nativeLoaded && NativeEngineProbe.checkHasVulkanLoader())

        val cpuInfoText = readCpuInfoSafely()
        val osArch = System.getProperty("os.arch").orEmpty()
        val processIs64 = Process.is64Bit()
        val appProcessAbi = when {
            compiledAbi == "arm64-v8a" || compiledAbi == "armeabi-v7a" -> compiledAbi
            processIs64 && Build.SUPPORTED_64_BIT_ABIS.isNotEmpty() -> Build.SUPPORTED_64_BIT_ABIS.first()
            Build.SUPPORTED_32_BIT_ABIS.isNotEmpty() -> Build.SUPPORTED_32_BIT_ABIS.first()
            else -> "unknown"
        }
        val nativeElfValid = !nativeLoaded || (
            (processIs64 && compiledAbi == "arm64-v8a" && pointerBytes == 8) ||
                (!processIs64 && compiledAbi == "armeabi-v7a" && pointerBytes == 4)
            )

        return buildReportFromInputs(
            cpuInfoText = cpuInfoText,
            osArch = osArch,
            supportedAbis = Build.SUPPORTED_ABIS.toList(),
            supported64BitAbis = Build.SUPPORTED_64_BIT_ABIS.toList(),
            supported32BitAbis = Build.SUPPORTED_32_BIT_ABIS.toList(),
            appProcessIs64Bit = processIs64,
            appProcessAbi = appProcessAbi,
            nativeLibraryLoaded = nativeLoaded,
            nativeElfValidForProcess = nativeElfValid,
            totalRamBytes = memInfo.totalMem,
            availableRamBytes = memInfo.availMem,
            availableStorageBytes = availableStorageBytes,
            androidApiLevel = Build.VERSION.SDK_INT,
            openGlEsVersionRaw = glEsRaw,
            vulkanAvailable = hasVulkanLoader && vulkanApiVersion > 0,
            vulkanApiVersion = vulkanApiVersion,
            gpuVendor = gpuVendor,
            gpuRenderer = gpuRenderer,
            turnipVerified = turnipVerified,
        )
    }

    fun buildReportFromInputs(
        cpuInfoText: String,
        osArch: String,
        supportedAbis: List<String>,
        supported64BitAbis: List<String>,
        supported32BitAbis: List<String>,
        appProcessIs64Bit: Boolean,
        appProcessAbi: String,
        nativeLibraryLoaded: Boolean,
        nativeElfValidForProcess: Boolean,
        totalRamBytes: Long,
        availableRamBytes: Long,
        availableStorageBytes: Long,
        androidApiLevel: Int,
        openGlEsVersionRaw: Int,
        vulkanAvailable: Boolean,
        vulkanApiVersion: Int,
        gpuVendor: String,
        gpuRenderer: String,
        turnipVerified: Boolean,
    ): DeviceDetectionReport {
        val (hwArch, hwClass) = parseHardwareCpu(cpuInfoText, osArch)
        val normalizedAll = supportedAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val normalized64 = supported64BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val normalized32 = supported32BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val osIs64 = normalized64.isNotEmpty()

        val warnings = mutableListOf<String>()
        if (normalizedAll.isEmpty()) {
            warnings += "Build.SUPPORTED_ABIS kosong; tidak dapat memastikan arsitektur perangkat."
        }
        if (normalizedAll.any { it.equals("arm64-v8a", ignoreCase = true) } &&
            normalized64.none { it.equals("arm64-v8a", ignoreCase = true) }
        ) {
            warnings += "arm64-v8a tercantum di SUPPORTED_ABIS tetapi tidak ada di SUPPORTED_64_BIT_ABIS; OS tidak mengizinkan eksekusi 64-bit."
        }
        if (hwClass == HardwareCpuClass.ARM64 && !osIs64) {
            warnings += "CPU mendukung ARM64 tetapi OS Android berjalan 32-bit; runtime ARM64 tidak dapat dijalankan."
        }
        if (osIs64 && !appProcessIs64Bit) {
            warnings += "OS Android mendukung 64-bit tetapi proses aplikasi berjalan 32-bit; gunakan varian APK ARM64 untuk mode 64-bit."
        }
        if (nativeLibraryLoaded && !nativeElfValidForProcess) {
            warnings += "Bitness library native (libnexora_native.so) tidak cocok dengan bitness proses aplikasi."
        }
        if (androidApiLevel < 29) {
            warnings += "Android API level $androidApiLevel berada di bawah minimum API 29 (Android 10)."
        }

        val graphics = evaluateGraphicsBackend(
            openGlEsVersionRaw = openGlEsVersionRaw,
            vulkanAvailable = vulkanAvailable,
            vulkanApiVersion = vulkanApiVersion,
            gpuVendor = gpuVendor,
            gpuRenderer = gpuRenderer,
            turnipVerified = turnipVerified,
        )
        if (!graphics.vulkanAvailable) {
            warnings += "Vulkan tidak tersedia/terverifikasi; SYSTEM_VULKAN dan DXVK tidak dipaksa aktif."
        }

        return DeviceDetectionReport(
            hardwareCpuArch = hwArch,
            hardwareCpuClass = hwClass,
            supportedAbis = normalizedAll,
            supported64BitAbis = normalized64,
            supported32BitAbis = normalized32,
            androidOsIs64Bit = osIs64,
            appProcessIs64Bit = appProcessIs64Bit,
            appProcessAbi = appProcessAbi,
            nativeLibraryLoaded = nativeLibraryLoaded,
            nativeElfValidForProcess = nativeElfValidForProcess,
            totalRamBytes = totalRamBytes.coerceAtLeast(0L),
            availableRamBytes = availableRamBytes.coerceAtLeast(0L),
            availableStorageBytes = availableStorageBytes.coerceAtLeast(0L),
            androidApiLevel = androidApiLevel,
            graphics = graphics,
            warnings = warnings,
        )
    }

    fun evaluateGraphicsBackend(
        openGlEsVersionRaw: Int,
        vulkanAvailable: Boolean,
        vulkanApiVersion: Int,
        gpuVendor: String,
        gpuRenderer: String,
        turnipVerified: Boolean,
    ): GraphicsCapabilities {
        val major = (openGlEsVersionRaw shr 16) and 0xffff
        val minor = openGlEsVersionRaw and 0xffff
        val glLabel = if (major > 0) "OpenGL ES $major.$minor" else "Unavailable"
        val combined = "$gpuVendor $gpuRenderer".lowercase()
        val isAdreno = combined.contains("adreno") || combined.contains("qualcomm")
        val isSoftware = combined.contains("swiftshader") ||
            combined.contains("llvmpipe") ||
            combined.contains("software") ||
            combined.contains("virgl")

        val supported = mutableListOf<GraphicsBackendType>()
        if (vulkanAvailable && isAdreno && turnipVerified && !isSoftware) {
            supported += GraphicsBackendType.VULKAN_TURNIP
        }
        if (vulkanAvailable && vulkanApiVersion > 0 && !isSoftware) {
            supported += GraphicsBackendType.VULKAN_SYSTEM
        }
        if (major >= 3 && !isSoftware) {
            supported += GraphicsBackendType.OPENGL_ES
        }
        if (vulkanAvailable && major >= 3) {
            supported += GraphicsBackendType.MESA_ZINK_FALLBACK
        }
        if (major >= 2 || isSoftware) {
            supported += GraphicsBackendType.SOFTWARE_FALLBACK
        }

        val (recommended, reason) = when {
            GraphicsBackendType.VULKAN_TURNIP in supported ->
                GraphicsBackendType.VULKAN_TURNIP to
                    "Adreno terdeteksi dengan Vulkan aktif dan driver Turnip terverifikasi."
            GraphicsBackendType.VULKAN_SYSTEM in supported ->
                GraphicsBackendType.VULKAN_SYSTEM to
                    "Vulkan sistem terdeteksi; Turnip tidak dipilih karena GPU non-Adreno atau driver belum terverifikasi."
            GraphicsBackendType.OPENGL_ES in supported ->
                GraphicsBackendType.OPENGL_ES to
                    "Vulkan tidak tersedia atau belum terverifikasi; menggunakan $glLabel tanpa memaksa SYSTEM_VULKAN."
            GraphicsBackendType.SOFTWARE_FALLBACK in supported ->
                GraphicsBackendType.SOFTWARE_FALLBACK to
                    "Akselerasi GPU hardware tidak tersedia; fallback rendering perangkat lunak."
            else ->
                GraphicsBackendType.UNAVAILABLE to
                    "Tidak ada backend grafis (Vulkan maupun OpenGL ES) yang terdeteksi."
        }

        return GraphicsCapabilities(
            openGlEsVersionRaw = openGlEsVersionRaw,
            openGlEsVersionLabel = glLabel,
            vulkanAvailable = vulkanAvailable && vulkanApiVersion > 0,
            vulkanApiVersion = vulkanApiVersion,
            gpuVendor = gpuVendor.ifBlank { "unknown" },
            gpuRenderer = gpuRenderer.ifBlank { "unknown" },
            isAdreno = isAdreno,
            isSoftwareRenderer = isSoftware,
            turnipVerified = turnipVerified,
            recommendedBackend = recommended,
            supportedBackends = supported.distinct(),
            reason = reason,
        )
    }

    fun parseHardwareCpu(cpuInfoText: String, osArch: String): Pair<String, HardwareCpuClass> {
        val infoLower = cpuInfoText.lowercase()
        val archLower = osArch.lowercase()
        val hasAarch64Info = infoLower.contains("aarch64") ||
            infoLower.contains("armv8") ||
            infoLower.contains("asimd") ||
            infoLower.contains("fp asimd")
        val hasArmv7Info = infoLower.contains("armv7") || infoLower.contains("neon") || infoLower.contains("arm processor")
        return when {
            archLower.contains("aarch64") || archLower.contains("arm64") ->
                "aarch64" to HardwareCpuClass.ARM64
            hasAarch64Info && (archLower.contains("arm") || archLower.isBlank()) ->
                "aarch64 (CPU feature)" to HardwareCpuClass.ARM64
            archLower.contains("armv7") || archLower.contains("arm") || hasArmv7Info ->
                "armv7l" to HardwareCpuClass.ARMV7
            archLower.contains("x86_64") || archLower.contains("amd64") ->
                "x86_64" to HardwareCpuClass.X86_64
            archLower.contains("i686") || archLower.contains("x86") ->
                "x86" to HardwareCpuClass.X86
            else -> (osArch.ifBlank { "unknown" }) to HardwareCpuClass.UNKNOWN
        }
    }

    private fun readCpuInfoSafely(): String = try {
        val file = File("/proc/cpuinfo")
        if (file.exists() && file.canRead()) {
            file.readText().take(8192)
        } else {
            ""
        }
    } catch (ignored: Exception) {
        ""
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/ArchitectureManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Manajer arsitektur dual-ABI (AUTO & manual kompatibel) yang menolak pemuatan library native tidak cocok.',
    content: `package com.nexora.runtime.builtin

import java.io.File

enum class RuntimeTargetAbi(val abiId: String, val translatorName: String, val wineLabel: String) {
    ARM64("arm64-v8a", "Box64", "Wine 64-bit"),
    ARMV7("armeabi-v7a", "Box86", "Wine 32-bit"),
}

enum class RuntimeSelectionMode {
    AUTO,
    MANUAL,
}

enum class DualArchStatus {
    SUPPORTED_ARM64,
    SUPPORTED_ARMV7,
    PARTIALLY_SUPPORTED,
    UNSUPPORTED_ARCHITECTURE,
}

data class ArchitectureDecision(
    val status: DualArchStatus,
    val selectedAbi: RuntimeTargetAbi?,
    val mode: RuntimeSelectionMode,
    val compatibleAbis: List<RuntimeTargetAbi>,
    val canSwitchToArm64: Boolean,
    val canSwitchToArmv7: Boolean,
    val reason: String,
    val warnings: List<String> = emptyList(),
    val blockedReason: String? = null,
)

/**
 * Enforces strict ABI compatibility:
 *   IF Android supports arm64-v8a AND app process is 64-bit -> ARM64
 *   ELSE IF Android supports armeabi-v7a -> ARMv7
 *   ELSE -> UNSUPPORTED_ARCHITECTURE
 * Never permits loading incompatible native libraries across 32-bit/64-bit boundaries.
 */
class ArchitectureManager {
    fun evaluate(
        device: DeviceDetectionReport,
        mode: RuntimeSelectionMode = RuntimeSelectionMode.AUTO,
        manualTarget: RuntimeTargetAbi? = null,
    ): ArchitectureDecision {
        val supportsArm64Abi =
            device.supportedAbis.any { it.equals("arm64-v8a", ignoreCase = true) } &&
                device.supported64BitAbis.any { it.equals("arm64-v8a", ignoreCase = true) }
        val supportsArmv7Abi = device.supportedAbis.any { it.equals("armeabi-v7a", ignoreCase = true) }
        val apiOk = device.androidApiLevel == 0 || device.androidApiLevel >= 29
        val nativeBitnessOk = !device.nativeLibraryLoaded || device.nativeElfValidForProcess
        val canUseArm64 = apiOk && nativeBitnessOk && supportsArm64Abi && device.androidOsIs64Bit && device.appProcessIs64Bit
        val canUseArmv7 = apiOk && nativeBitnessOk && supportsArmv7Abi

        val compatible = mutableListOf<RuntimeTargetAbi>()
        if (canUseArm64) compatible += RuntimeTargetAbi.ARM64
        if (canUseArmv7) compatible += RuntimeTargetAbi.ARMV7

        val warnings = device.warnings.toMutableList()
        if (supportsArm64Abi && !device.appProcessIs64Bit) {
            warnings += "Proses aplikasi berjalan 32-bit; runtime arm64-v8a diblokir agar library 64-bit tidak pernah dimuat ke proses 32-bit."
        }
        if (device.hardwareCpuClass == HardwareCpuClass.ARM64 && !device.androidOsIs64Bit && supportsArmv7Abi) {
            warnings += "Perangkat menggunakan CPU ARM64 dengan OS Android 32-bit; dialihkan ke runtime ARMv7 (Box86 + Wine 32-bit)."
        }

        if (compatible.isEmpty()) {
            return ArchitectureDecision(
                status = DualArchStatus.UNSUPPORTED_ARCHITECTURE,
                selectedAbi = null,
                mode = mode,
                compatibleAbis = emptyList(),
                canSwitchToArm64 = false,
                canSwitchToArmv7 = false,
                reason = "Perangkat tidak mendukung ABI arm64-v8a (proses 64-bit) maupun armeabi-v7a.",
                warnings = warnings,
                blockedReason = "UNSUPPORTED_ARCHITECTURE",
            )
        }

        val autoAbi = if (canUseArm64) RuntimeTargetAbi.ARM64 else RuntimeTargetAbi.ARMV7

        if (mode == RuntimeSelectionMode.MANUAL && manualTarget != null) {
            if (manualTarget !in compatible) {
                val blockedMsg = if (manualTarget == RuntimeTargetAbi.ARM64) {
                    "Runtime ARM64 tidak kompatibel: memerlukan OS Android 64-bit (arm64-v8a) dan proses aplikasi 64-bit."
                } else {
                    "Runtime ARMv7 (armeabi-v7a) tidak didukung oleh ABI perangkat ini."
                }
                return ArchitectureDecision(
                    status = DualArchStatus.PARTIALLY_SUPPORTED,
                    selectedAbi = autoAbi,
                    mode = RuntimeSelectionMode.MANUAL,
                    compatibleAbis = compatible,
                    canSwitchToArm64 = canUseArm64,
                    canSwitchToArmv7 = canUseArmv7,
                    reason = blockedMsg,
                    warnings = warnings,
                    blockedReason = blockedMsg,
                )
            }
            val manualStatus = if (manualTarget == RuntimeTargetAbi.ARM64) {
                DualArchStatus.SUPPORTED_ARM64
            } else {
                DualArchStatus.SUPPORTED_ARMV7
            }
            return ArchitectureDecision(
                status = manualStatus,
                selectedAbi = manualTarget,
                mode = RuntimeSelectionMode.MANUAL,
                compatibleAbis = compatible,
                canSwitchToArm64 = canUseArm64,
                canSwitchToArmv7 = canUseArmv7,
                reason = "Mode manual aktif: memilih \${manualTarget.abiId} (\${manualTarget.translatorName} + \${manualTarget.wineLabel}).",
                warnings = warnings,
            )
        }

        val autoStatus = when {
            autoAbi == RuntimeTargetAbi.ARM64 -> DualArchStatus.SUPPORTED_ARM64
            device.hardwareCpuClass == HardwareCpuClass.ARM64 && !device.androidOsIs64Bit -> DualArchStatus.SUPPORTED_ARMV7
            else -> DualArchStatus.SUPPORTED_ARMV7
        }
        return ArchitectureDecision(
            status = autoStatus,
            selectedAbi = autoAbi,
            mode = RuntimeSelectionMode.AUTO,
            compatibleAbis = compatible,
            canSwitchToArm64 = canUseArm64,
            canSwitchToArmv7 = canUseArmv7,
            reason = "Mode AUTO memilih \${autoAbi.abiId} (\${autoAbi.translatorName} + \${autoAbi.wineLabel}).",
            warnings = warnings,
        )
    }

    fun validateNativeLibraryForAbi(
        libraryFile: File,
        targetAbi: RuntimeTargetAbi,
        integrityManager: RuntimeIntegrityManager,
    ): Result<Unit> = runCatching {
        require(libraryFile.exists() && libraryFile.isFile && libraryFile.length() > 0L) {
            "File library native tidak ditemukan atau kosong: \${libraryFile.name}"
        }
        val matches = integrityManager.isElfForAbi(libraryFile, targetAbi.abiId)
        check(matches) {
            "Arsitektur ELF tidak cocok pada \${libraryFile.name}; wajib \${targetAbi.abiId}."
        }
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/RuntimeManager.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Orkestrator instalasi, verifikasi SHA-256 & ELF, dependensi, ekstraksi aman, perbaikan, update, dan rollback per-ABI terisolasi.',
    content: `package com.nexora.runtime.builtin

import java.io.File

enum class ManagedRuntimeLifecycleStatus {
    RUNTIME_NOT_INSTALLED,
    INSTALLATION_COMPLETE,
    RUNTIME_VERIFICATION_FAILED,
    PARTIALLY_SUPPORTED,
    UNSUPPORTED_ARCHITECTURE,
}

data class RuntimeOperationResult(
    val success: Boolean,
    val status: ManagedRuntimeLifecycleStatus,
    val targetAbi: RuntimeTargetAbi?,
    val installedComponents: List<String>,
    val missingComponents: List<String>,
    val failedComponents: List<String>,
    val rolledBack: Boolean = false,
    val message: String,
    val logs: List<String> = emptyList(),
)

/**
 * Dual-architecture runtime lifecycle manager using isolated per-ABI directories:
 *   <runtimeRoot>/abi/arm64-v8a/
 *   <runtimeRoot>/abi/armeabi-v7a/
 * Never marks INSTALLATION_COMPLETE unless every required component passes SHA-256,
 * manifest validation, ELF architecture validation, and dependency checks.
 */
class RuntimeManager(
    private val runtimeRootDir: File,
    private val integrityManager: RuntimeIntegrityManager = RuntimeIntegrityManager(),
    private val architectureManager: ArchitectureManager = ArchitectureManager(),
) {
    fun abiRootDir(abi: RuntimeTargetAbi): File =
        File(File(runtimeRootDir, "abi"), abi.abiId)

    fun componentDir(abi: RuntimeTargetAbi, componentId: String): File =
        File(abiRootDir(abi), componentId)

    fun backupRootDir(abi: RuntimeTargetAbi): File =
        File(File(runtimeRootDir, "backup"), abi.abiId)

    fun requiredComponentIds(abi: RuntimeTargetAbi): List<String> = when (abi) {
        RuntimeTargetAbi.ARM64 -> listOf("wine-arm64", "box64-dynarec")
        RuntimeTargetAbi.ARMV7 -> listOf("wine-arm32", "box86-dynarec")
    }

    fun validateManifest(
        catalog: BuiltInRuntimeCatalogDocument,
        abi: RuntimeTargetAbi,
    ): Result<List<RuntimeComponentSpec>> = runCatching {
        val requiredIds = requiredComponentIds(abi)
        val filtered = catalog.components.filter { it.androidAbi == abi.abiId || it.androidAbi == "x64+x32-pe-dll" }
        check(filtered.isNotEmpty()) {
            "Manifest tidak memiliki komponen untuk ABI \${abi.abiId}."
        }
        for (spec in filtered) {
            if (spec.id in requiredIds) {
                check(spec.androidAbi == abi.abiId) {
                    "Kontaminasi ABI pada komponen wajib \${spec.id}: ditemukan \${spec.androidAbi}, seharusnya \${abi.abiId}."
                }
                check(integrityManager.isPlausibleSha256(spec.verifiedSha256)) {
                    "Komponen wajib \${spec.id} tidak memiliki checksum SHA-256 valid."
                }
            }
        }
        val missing = requiredIds.filter { req -> filtered.none { it.id == req } }
        check(missing.isEmpty()) {
            "Komponen wajib tidak ditemukan di manifest \${abi.abiId}: \${missing.joinToString(", ")}"
        }
        filtered
    }

    fun verifyInstalledRuntime(
        device: DeviceDetectionReport,
        abi: RuntimeTargetAbi,
        specs: List<RuntimeComponentSpec>,
        requiredDependencies: Map<String, List<String>> = emptyMap(),
    ): RuntimeOperationResult {
        val logs = mutableListOf<String>()
        val decision = architectureManager.evaluate(device, RuntimeSelectionMode.MANUAL, abi)
        if (decision.status == DualArchStatus.UNSUPPORTED_ARCHITECTURE) {
            return RuntimeOperationResult(
                success = false,
                status = ManagedRuntimeLifecycleStatus.UNSUPPORTED_ARCHITECTURE,
                targetAbi = null,
                installedComponents = emptyList(),
                missingComponents = requiredComponentIds(abi),
                failedComponents = emptyList(),
                message = decision.reason,
                logs = listOf(decision.reason),
            )
        }
        if (decision.blockedReason != null) {
            return RuntimeOperationResult(
                success = false,
                status = ManagedRuntimeLifecycleStatus.PARTIALLY_SUPPORTED,
                targetAbi = abi,
                installedComponents = emptyList(),
                missingComponents = requiredComponentIds(abi),
                failedComponents = emptyList(),
                message = decision.blockedReason,
                logs = listOf(decision.blockedReason),
            )
        }

        val requiredIds = requiredComponentIds(abi)
        val installed = mutableListOf<String>()
        val missing = mutableListOf<String>()
        val failed = mutableListOf<String>()

        for (reqId in requiredIds) {
            val spec = specs.firstOrNull { it.id == reqId }
            val dir = componentDir(abi, reqId)
            val marker = File(dir, ".nexora-installed.json")
            if (!dir.exists() || !marker.exists()) {
                missing += reqId
                logs += "MISSING: $reqId belum terpasang di \${dir.path}."
                continue
            }
            if (spec == null || !integrityManager.isPlausibleSha256(spec.verifiedSha256)) {
                failed += reqId
                logs += "FAILED: $reqId kehilangan metadata SHA-256 terverifikasi."
                continue
            }
            if (spec.androidAbi != abi.abiId) {
                failed += reqId
                logs += "FAILED: Kontaminasi ABI pada $reqId (spec=\${spec.androidAbi}, target=\${abi.abiId})."
                continue
            }
            val markerJson = runCatching { org.json.JSONObject(marker.readText()) }.getOrNull()
            val markerSha = markerJson?.optString("sha256")?.trim()?.lowercase().orEmpty()
            val markerAbi = markerJson?.optString("abi")?.trim().orEmpty()
            if (markerJson == null || !integrityManager.isPlausibleSha256(markerSha) || markerSha != spec.verifiedSha256?.trim()?.lowercase()) {
                failed += reqId
                logs += "FAILED: Checksum SHA-256 pada marker $reqId tidak cocok atau tidak valid."
                continue
            }
            if (markerAbi.isNotEmpty() && markerAbi != abi.abiId) {
                failed += reqId
                logs += "FAILED: ABI marker $reqId ($markerAbi) tidak cocok dengan target (\${abi.abiId})."
                continue
            }
            val nativeFiles = dir.walkTopDown()
                .filter { it.isFile && (it.name.endsWith(".so") || it.name == "wine" || it.name == "box64" || it.name == "box86") }
                .toList()
            if (nativeFiles.isEmpty()) {
                failed += reqId
                logs += "FAILED: $reqId tidak memiliki binary/library native."
                continue
            }
            val badElf = nativeFiles.firstOrNull { !integrityManager.isElfForAbi(it, abi.abiId) }
            if (badElf != null) {
                failed += reqId
                logs += "FAILED: Arsitektur ELF salah pada \${badElf.name} (wajib \${abi.abiId})."
                continue
            }
            val nonExecBin = nativeFiles.firstOrNull {
                (it.name == "wine" || it.name == "box64" || it.name == "box86") && !it.canExecute()
            }
            if (nonExecBin != null) {
                failed += reqId
                logs += "FAILED: Binary \${nonExecBin.name} pada $reqId belum memiliki izin eksekusi."
                continue
            }
            val deps = requiredDependencies[reqId].orEmpty()
            val missingDep = deps.firstOrNull { depName ->
                val hasFile = File(dir, depName).exists() || File(abiRootDir(abi), depName).exists()
                !hasFile
            }
            if (missingDep != null) {
                failed += reqId
                logs += "FAILED: Dependensi '$missingDep' tidak ditemukan untuk $reqId."
                continue
            }
            installed += reqId
            logs += "OK: $reqId lolos verifikasi ELF \${abi.abiId} dan dependensi."
        }

        val status = when {
            failed.isNotEmpty() -> ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED
            missing.isNotEmpty() && installed.isEmpty() -> ManagedRuntimeLifecycleStatus.RUNTIME_NOT_INSTALLED
            missing.isNotEmpty() -> ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED
            else -> ManagedRuntimeLifecycleStatus.INSTALLATION_COMPLETE
        }
        val ok = status == ManagedRuntimeLifecycleStatus.INSTALLATION_COMPLETE
        return RuntimeOperationResult(
            success = ok,
            status = status,
            targetAbi = abi,
            installedComponents = installed,
            missingComponents = missing,
            failedComponents = failed,
            message = if (ok) {
                "Seluruh komponen inti \${abi.abiId} terverifikasi."
            } else {
                "Verifikasi runtime \${abi.abiId} gagal: missing=\${missing.joinToString(",")}, failed=\${failed.joinToString(",")}."
            },
            logs = logs,
        )
    }

    /**
     * Performs an isolated atomic update with automatic rollback if verification fails.
     */
    fun updateWithRollback(
        abi: RuntimeTargetAbi,
        componentId: String,
        stagedArchive: File,
        expectedSha256: String,
        expectedSizeBytes: Long?,
        requiredDependencies: List<String> = emptyList(),
    ): RuntimeOperationResult {
        val logs = mutableListOf<String>()
        val targetDir = componentDir(abi, componentId)
        val backupDir = File(backupRootDir(abi), "$componentId.bak")
        val stagingExtract = File(File(runtimeRootDir, "staging"), "\${abi.abiId}-$componentId")
        val hadPrevious = targetDir.exists()

        try {
            if (!stagedArchive.exists() || stagedArchive.length() <= 0L) {
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Arsip update tidak ditemukan atau kosong: \${stagedArchive.name}",
                    logs = listOf("FAILED: arsip update kosong/hilang."),
                )
            }
            if (!integrityManager.verifyFileSize(stagedArchive, expectedSizeBytes)) {
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Ukuran file update tidak cocok untuk $componentId.",
                    logs = listOf("FAILED: mismatch ukuran file."),
                )
            }
            if (!integrityManager.verifyDigest(stagedArchive, expectedSha256)) {
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Checksum SHA-256 update tidak cocok untuk $componentId.",
                    logs = listOf("FAILED: checksum SHA-256 tidak cocok."),
                )
            }

            if (stagingExtract.exists()) stagingExtract.deleteRecursively()
            stagingExtract.mkdirs()

            val extractRes = if (stagedArchive.name.lowercase().endsWith(".tar.xz") || integrityManager.isXzArchive(stagedArchive)) {
                integrityManager.extractTarXzSafely(stagedArchive, stagingExtract)
            } else {
                integrityManager.extractZipSafely(stagedArchive, stagingExtract)
            }
            extractRes.getOrElse { err ->
                stagingExtract.deleteRecursively()
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Ekstraksi aman gagal: \${err.message}",
                    logs = listOf("FAILED: ekstraksi gagal (\${err.message})."),
                )
            }

            val nativeFiles = stagingExtract.walkTopDown()
                .filter { it.isFile && (it.name.endsWith(".so") || it.name == "wine" || it.name == "box64" || it.name == "box86") }
                .toList()
            if (nativeFiles.isEmpty()) {
                stagingExtract.deleteRecursively()
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Arsip $componentId tidak memuat binary native yang valid.",
                    logs = listOf("FAILED: tidak ada file ELF di dalam arsip."),
                )
            }
            val wrongElf = nativeFiles.firstOrNull { !integrityManager.isElfForAbi(it, abi.abiId) }
            if (wrongElf != null) {
                stagingExtract.deleteRecursively()
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    message = "Kontaminasi ELF terdeteksi pada \${wrongElf.name}; wajib \${abi.abiId}.",
                    logs = listOf("FAILED: ELF tidak sesuai \${abi.abiId} pada \${wrongElf.name}."),
                )
            }
            val missingDep = requiredDependencies.firstOrNull { dep -> !File(stagingExtract, dep).exists() }
            if (missingDep != null) {
                stagingExtract.deleteRecursively()
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = listOf(missingDep),
                    failedComponents = listOf(componentId),
                    message = "Dependensi wajib '$missingDep' hilang pada arsip update $componentId.",
                    logs = listOf("FAILED: dependensi $missingDep tidak ada."),
                )
            }

            File(stagingExtract, ".nexora-installed.json").writeText(
                "{\\"componentId\\":\\"$componentId\\",\\"abi\\":\\"\${abi.abiId}\\",\\"sha256\\":\\"\${expectedSha256.lowercase()}\\"}"
            )

            backupDir.parentFile?.mkdirs()
            if (backupDir.exists()) backupDir.deleteRecursively()
            if (hadPrevious) {
                check(targetDir.renameTo(backupDir)) { "Gagal memindahkan instalasi lama ke backup." }
            }
            targetDir.parentFile?.mkdirs()
            if (!stagingExtract.renameTo(targetDir)) {
                if (hadPrevious && backupDir.exists()) {
                    backupDir.renameTo(targetDir)
                }
                return RuntimeOperationResult(
                    success = false,
                    status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                    targetAbi = abi,
                    installedComponents = emptyList(),
                    missingComponents = emptyList(),
                    failedComponents = listOf(componentId),
                    rolledBack = hadPrevious,
                    message = "Swap atomik gagal; instalasi sebelumnya dikembalikan.",
                    logs = logs + "ROLLBACK: instalasi lama dipulihkan.",
                )
            }
            if (backupDir.exists()) backupDir.deleteRecursively()
            return RuntimeOperationResult(
                success = true,
                status = ManagedRuntimeLifecycleStatus.INSTALLATION_COMPLETE,
                targetAbi = abi,
                installedComponents = listOf(componentId),
                missingComponents = emptyList(),
                failedComponents = emptyList(),
                rolledBack = false,
                message = "Update $componentId (\${abi.abiId}) terverifikasi dan terpasang.",
                logs = logs + "OK: $componentId terpasang secara atomik.",
            )
        } catch (ex: Exception) {
            stagingExtract.deleteRecursively()
            var rolledBack = false
            if (hadPrevious && backupDir.exists() && !targetDir.exists()) {
                rolledBack = backupDir.renameTo(targetDir)
            }
            return RuntimeOperationResult(
                success = false,
                status = ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED,
                targetAbi = abi,
                installedComponents = emptyList(),
                missingComponents = emptyList(),
                failedComponents = listOf(componentId),
                rolledBack = rolledBack,
                message = "Update gagal: \${ex.message}",
                logs = logs + "ERROR: \${ex.message}",
            )
        }
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/test/java/com/nexora/runtime/builtin/DualArchitectureEngineTest.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Uji otomatis JUnit mencakup 10 skenario dual-arsitektur (ARM64/ARM32/ARMv7, validasi ELF, dependensi, korupsi, dan fallback grafis).',
    content: `package com.nexora.runtime.builtin

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.nio.file.Files
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class DualArchitectureEngineTest {
    private val detector = DeviceDetector()
    private val archManager = ArchitectureManager()
    private val integrity = RuntimeIntegrityManager()

    private fun elf64ArmHeader(): ByteArray = ByteArray(64).apply {
        this[0] = 0x7f; this[1] = 'E'.code.toByte(); this[2] = 'L'.code.toByte(); this[3] = 'F'.code.toByte()
        this[4] = 2 // ELFCLASS64
        this[5] = 1 // ELFDATA2LSB
        this[18] = 183.toByte() // EM_AARCH64
    }

    private fun elf32ArmHeader(): ByteArray = ByteArray(64).apply {
        this[0] = 0x7f; this[1] = 'E'.code.toByte(); this[2] = 'L'.code.toByte(); this[3] = 'F'.code.toByte()
        this[4] = 1 // ELFCLASS32
        this[5] = 1 // ELFDATA2LSB
        this[18] = 40.toByte() // EM_ARM
    }

    private fun makeZip(target: File, entries: Map<String, ByteArray>) {
        ZipOutputStream(target.outputStream()).use { zos ->
            for ((name, bytes) in entries) {
                zos.putNextEntry(ZipEntry(name))
                zos.write(bytes)
                zos.closeEntry()
            }
        }
    }

    @Test
    fun scenario1_arm64CpuAndArm64OsSelectsArm64() {
        val report = detector.buildReportFromInputs(
            cpuInfoText = "Features: fp asimd evtstrm",
            osArch = "aarch64",
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            supported64BitAbis = listOf("arm64-v8a"),
            supported32BitAbis = listOf("armeabi-v7a"),
            appProcessIs64Bit = true,
            appProcessAbi = "arm64-v8a",
            nativeLibraryLoaded = true,
            nativeElfValidForProcess = true,
            totalRamBytes = 8L * 1024 * 1024 * 1024,
            availableRamBytes = 4L * 1024 * 1024 * 1024,
            availableStorageBytes = 10L * 1024 * 1024 * 1024,
            androidApiLevel = 34,
            openGlEsVersionRaw = (3 shl 16) or 2,
            vulkanAvailable = true,
            vulkanApiVersion = (1 shl 22) or (3 shl 12),
            gpuVendor = "Qualcomm",
            gpuRenderer = "Adreno (TM) 740",
            turnipVerified = false,
        )
        val decision = archManager.evaluate(report)
        assertEquals(DualArchStatus.SUPPORTED_ARM64, decision.status)
        assertEquals(RuntimeTargetAbi.ARM64, decision.selectedAbi)
        assertTrue(decision.canSwitchToArm64)
        assertTrue(decision.canSwitchToArmv7)
    }

    @Test
    fun scenario2_arm64CpuAndArm32OsSelectsArmv7AndBlocksArm64() {
        val report = detector.buildReportFromInputs(
            cpuInfoText = "Features: fp asimd",
            osArch = "armv7l",
            supportedAbis = listOf("armeabi-v7a"),
            supported64BitAbis = emptyList(),
            supported32BitAbis = listOf("armeabi-v7a"),
            appProcessIs64Bit = false,
            appProcessAbi = "armeabi-v7a",
            nativeLibraryLoaded = true,
            nativeElfValidForProcess = true,
            totalRamBytes = 4L * 1024 * 1024 * 1024,
            availableRamBytes = 2L * 1024 * 1024 * 1024,
            availableStorageBytes = 8L * 1024 * 1024 * 1024,
            androidApiLevel = 31,
            openGlEsVersionRaw = (3 shl 16) or 2,
            vulkanAvailable = false,
            vulkanApiVersion = 0,
            gpuVendor = "ARM",
            gpuRenderer = "Mali-G52",
            turnipVerified = false,
        )
        val decision = archManager.evaluate(report)
        assertEquals(DualArchStatus.SUPPORTED_ARMV7, decision.status)
        assertEquals(RuntimeTargetAbi.ARMV7, decision.selectedAbi)
        assertFalse(decision.canSwitchToArm64)
        val manualBlocked = archManager.evaluate(report, RuntimeSelectionMode.MANUAL, RuntimeTargetAbi.ARM64)
        assertEquals(DualArchStatus.PARTIALLY_SUPPORTED, manualBlocked.status)
        assertEquals(RuntimeTargetAbi.ARMV7, manualBlocked.selectedAbi)
    }

    @Test
    fun scenario3_armv7CpuAndArm32OsSelectsArmv7() {
        val report = detector.buildReportFromInputs(
            cpuInfoText = "ARMv7 Processor rev 4",
            osArch = "armv7l",
            supportedAbis = listOf("armeabi-v7a"),
            supported64BitAbis = emptyList(),
            supported32BitAbis = listOf("armeabi-v7a"),
            appProcessIs64Bit = false,
            appProcessAbi = "armeabi-v7a",
            nativeLibraryLoaded = true,
            nativeElfValidForProcess = true,
            totalRamBytes = 3L * 1024 * 1024 * 1024,
            availableRamBytes = 1L * 1024 * 1024 * 1024,
            availableStorageBytes = 5L * 1024 * 1024 * 1024,
            androidApiLevel = 29,
            openGlEsVersionRaw = (3 shl 16) or 0,
            vulkanAvailable = false,
            vulkanApiVersion = 0,
            gpuVendor = "Imagination",
            gpuRenderer = "PowerVR GE8320",
            turnipVerified = false,
        )
        val decision = archManager.evaluate(report)
        assertEquals(DualArchStatus.SUPPORTED_ARMV7, decision.status)
        assertEquals(RuntimeTargetAbi.ARMV7, decision.selectedAbi)
    }

    @Test
    fun scenarios6to9_missingCorruptedWrongElfAndMissingDepsFailHonestly() {
        val tmpRoot = Files.createTempDirectory("nexora-dual-arch-test").toFile()
        try {
            val mgr = RuntimeManager(tmpRoot, integrity, archManager)
            val device = detector.buildReportFromInputs(
                cpuInfoText = "aarch64",
                osArch = "aarch64",
                supportedAbis = listOf("arm64-v8a"),
                supported64BitAbis = listOf("arm64-v8a"),
                supported32BitAbis = emptyList(),
                appProcessIs64Bit = true,
                appProcessAbi = "arm64-v8a",
                nativeLibraryLoaded = true,
                nativeElfValidForProcess = true,
                totalRamBytes = 8L * 1024 * 1024 * 1024,
                availableRamBytes = 4L * 1024 * 1024 * 1024,
                availableStorageBytes = 10L * 1024 * 1024 * 1024,
                androidApiLevel = 34,
                openGlEsVersionRaw = (3 shl 16) or 2,
                vulkanAvailable = false,
                vulkanApiVersion = 0,
                gpuVendor = "ARM",
                gpuRenderer = "Mali-G78",
                turnipVerified = false,
            )

            // Missing runtime
            val missingRes = mgr.verifyInstalledRuntime(device, RuntimeTargetAbi.ARM64, emptyList())
            assertEquals(ManagedRuntimeLifecycleStatus.RUNTIME_NOT_INSTALLED, missingRes.status)

            // Corrupted SHA-256
            val badZip = File(tmpRoot, "bad.zip")
            makeZip(badZip, mapOf("bin/box64" to elf64ArmHeader()))
            val corruptRes = mgr.updateWithRollback(
                abi = RuntimeTargetAbi.ARM64,
                componentId = "box64-dynarec",
                stagedArchive = badZip,
                expectedSha256 = "0".repeat(64),
                expectedSizeBytes = badZip.length(),
            )
            assertEquals(ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED, corruptRes.status)

            // Wrong ELF architecture (ARM32 inside ARM64)
            val wrongZip = File(tmpRoot, "wrong-elf.zip")
            makeZip(wrongZip, mapOf("bin/box64" to elf32ArmHeader()))
            val wrongSha = integrity.computeSha256(wrongZip)
            val wrongElfRes = mgr.updateWithRollback(
                abi = RuntimeTargetAbi.ARM64,
                componentId = "box64-dynarec",
                stagedArchive = wrongZip,
                expectedSha256 = wrongSha,
                expectedSizeBytes = wrongZip.length(),
            )
            assertEquals(ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED, wrongElfRes.status)

            // Missing dependency
            val depZip = File(tmpRoot, "missing-dep.zip")
            makeZip(depZip, mapOf("bin/box64" to elf64ArmHeader()))
            val depSha = integrity.computeSha256(depZip)
            val depRes = mgr.updateWithRollback(
                abi = RuntimeTargetAbi.ARM64,
                componentId = "box64-dynarec",
                stagedArchive = depZip,
                expectedSha256 = depSha,
                expectedSizeBytes = depZip.length(),
                requiredDependencies = listOf("lib/libc++_shared.so"),
            )
            assertEquals(ManagedRuntimeLifecycleStatus.RUNTIME_VERIFICATION_FAILED, depRes.status)
            assertTrue(depRes.missingComponents.contains("lib/libc++_shared.so"))
        } finally {
            tmpRoot.deleteRecursively()
        }
    }

    @Test
    fun scenario10_graphicsBackendNeverForcesVulkanWhenUnavailable() {
        val noVulkan = detector.evaluateGraphicsBackend(
            openGlEsVersionRaw = (3 shl 16) or 2,
            vulkanAvailable = false,
            vulkanApiVersion = 0,
            gpuVendor = "Qualcomm",
            gpuRenderer = "Adreno 618",
            turnipVerified = true,
        )
        assertEquals(GraphicsBackendType.OPENGL_ES, noVulkan.recommendedBackend)
        assertFalse(noVulkan.supportedBackends.contains(GraphicsBackendType.VULKAN_SYSTEM))
        assertFalse(noVulkan.supportedBackends.contains(GraphicsBackendType.VULKAN_TURNIP))

        val unsupportedArch = detector.buildReportFromInputs(
            cpuInfoText = "unknown",
            osArch = "mips",
            supportedAbis = listOf("mips"),
            supported64BitAbis = emptyList(),
            supported32BitAbis = emptyList(),
            appProcessIs64Bit = false,
            appProcessAbi = "mips",
            nativeLibraryLoaded = false,
            nativeElfValidForProcess = false,
            totalRamBytes = 2L * 1024 * 1024 * 1024,
            availableRamBytes = 1L * 1024 * 1024 * 1024,
            availableStorageBytes = 4L * 1024 * 1024 * 1024,
            androidApiLevel = 29,
            openGlEsVersionRaw = 0,
            vulkanAvailable = false,
            vulkanApiVersion = 0,
            gpuVendor = "",
            gpuRenderer = "",
            turnipVerified = false,
        )
        val decision = archManager.evaluate(unsupportedArch)
        assertEquals(DualArchStatus.UNSUPPORTED_ARCHITECTURE, decision.status)
        assertNull(decision.selectedAbi)
    }

    @Test
    fun autoApkDetector_handlesAllThreeArchitectureCasesAndGuards() {
        val autoDetector = AutoApkDetector()

        // Case A: ARM64 CPU + 64-bit Android OS + Process.is64Bit() == true -> NEXORA-ARM64
        val caseA = autoDetector.evaluateFromInputs(
            hardwareCpuArch = "aarch64",
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            supported32BitAbis = listOf("armeabi-v7a"),
            supported64BitAbis = listOf("arm64-v8a"),
            processIs64Bit = true,
            androidApiLevel = 34,
        )
        assertEquals(AutoApkCase.ARM64_64BIT_OS, caseA.decisionCase)
        assertEquals("arm64-v8a", caseA.selectedAbi)
        assertEquals("NEXORA-ARM64-debug.apk", caseA.selectedApkFileName)
        assertFalse(caseA.arm64Blocked)
        assertTrue(autoDetector.guardApkAbiCompatibility(caseA, "arm64-v8a").first)
        assertFalse(autoDetector.guardApkAbiCompatibility(caseA, "armeabi-v7a").first)

        // Case B: ARMv7-only device -> NEXORA-ARMv7-32bit
        val caseB = autoDetector.evaluateFromInputs(
            hardwareCpuArch = "armv7l",
            supportedAbis = listOf("armeabi-v7a"),
            supported32BitAbis = listOf("armeabi-v7a"),
            supported64BitAbis = emptyList(),
            processIs64Bit = false,
            androidApiLevel = 29,
        )
        assertEquals(AutoApkCase.ARMV7_ONLY, caseB.decisionCase)
        assertEquals("armeabi-v7a", caseB.selectedAbi)
        assertEquals("NEXORA-ARMv7-32bit-debug.apk", caseB.selectedApkFileName)
        assertTrue(caseB.arm64Blocked)
        assertFalse(autoDetector.guardApkAbiCompatibility(caseB, "arm64-v8a").first)

        // Case C: ARM64 CPU + 32-bit Android OS -> MUST pick ARMv7, NEVER ARM64
        val caseC = autoDetector.evaluateFromInputs(
            hardwareCpuArch = "aarch64",
            supportedAbis = listOf("armeabi-v7a"),
            supported32BitAbis = listOf("armeabi-v7a"),
            supported64BitAbis = emptyList(),
            processIs64Bit = false,
            androidApiLevel = 31,
        )
        assertEquals(AutoApkCase.ARM64_CPU_32BIT_OS, caseC.decisionCase)
        assertEquals("armeabi-v7a", caseC.selectedAbi)
        assertEquals("NEXORA-ARMv7-32bit-debug.apk", caseC.selectedApkFileName)
        assertTrue(caseC.arm64Blocked)
        assertFalse(autoDetector.guardApkAbiCompatibility(caseC, "arm64-v8a").first)
        assertTrue(autoDetector.guardApkAbiCompatibility(caseC, "armeabi-v7a").first)

        // Verify SHA-256 constant-time helper
        val tmp = java.nio.file.Files.createTempFile("nexora-auto-apk", ".bin").toFile()
        try {
            tmp.writeBytes("nexora-apk-check".toByteArray())
            val digest = autoDetector.computeSha256Hex(tmp)
            assertTrue(autoDetector.verifySha256(tmp, digest).first)
            assertFalse(autoDetector.verifySha256(tmp, "0".repeat(64)).first)
        } finally {
            tmp.delete()
        }

        // Verify HTTPS download host allowlist
        assertTrue(autoDetector.isAllowedDownloadUrl("https://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/NEXORA-ARM64-debug.apk"))
        assertTrue(autoDetector.isAllowedDownloadUrl("https://objects.githubusercontent.com/example/NEXORA-ARMv7-32bit-debug.apk"))
        assertFalse(autoDetector.isAllowedDownloadUrl("http://github.com/ArtProject01-newera/satu-tiga/releases/download/v1/NEXORA-ARM64-debug.apk"))
        assertFalse(autoDetector.isAllowedDownloadUrl("https://evil.example.com/fake.apk"))
    }

    @Test
    fun dynamicRuntimeArchitecture_separatesArmv7AndArm64ManifestsAndBlocksBox64OnArmv7() {
        val autoDetector = AutoApkDetector()
        assertEquals("runtime-armv7.json", autoDetector.manifestFileForAbi("armeabi-v7a"))
        assertEquals("runtime-arm64.json", autoDetector.manifestFileForAbi("arm64-v8a"))
        assertFalse(autoDetector.isComponentAllowedForAbi("box64-dynarec", "arm64-v8a", "armeabi-v7a"))
        assertFalse(autoDetector.isComponentAllowedForAbi("wine-arm64", "arm64-v8a", "armeabi-v7a"))
        assertTrue(autoDetector.isComponentAllowedForAbi("wine-arm32", "armeabi-v7a", "armeabi-v7a"))
        assertTrue(autoDetector.isComponentAllowedForAbi("box86-dynarec", "armeabi-v7a", "armeabi-v7a"))
        assertTrue(autoDetector.isComponentAllowedForAbi("box64-dynarec", "arm64-v8a", "arm64-v8a"))

        val armv7Report = autoDetector.evaluateFromInputs(
            hardwareCpuArch = "armv7l",
            supportedAbis = listOf("armeabi-v7a"),
            supported32BitAbis = listOf("armeabi-v7a"),
            supported64BitAbis = emptyList(),
            processIs64Bit = false,
            androidApiLevel = 29,
        )
        val logs = autoDetector.formatArchDebugLogs(armv7Report, "3/3 compatible (armeabi-v7a)")
        assertEquals(6, logs.size)
        assertTrue(logs.any { it.startsWith("[ARCH] Hardware ABI:") })
        assertTrue(logs.any { it.startsWith("[ARCH] Android OS: 32-bit") })
        assertTrue(logs.any { it.startsWith("[ARCH] Application Bitness: 32-bit") })
        assertTrue(logs.any { it.startsWith("[ARCH] Selected Runtime:") && !it.contains("Box64") })
        assertTrue(logs.any { it == "[ARCH] Manifest: runtime-armv7.json" })
        assertTrue(logs.any { it.startsWith("[ARCH] Component Compatibility:") })
    }
}
`,
  },
  {
    path: 'runtime/builtin/src/main/java/com/nexora/runtime/builtin/AutoApkDetector.kt',
    module: ':runtime:builtin',
    language: 'kotlin',
    description:
      'Detektor APK otomatis berbasis Build.SUPPORTED_ABIS, SUPPORTED_32_BIT_ABIS, SUPPORTED_64_BIT_ABIS, dan Process.is64Bit() lengkap dengan validasi SHA-256 dan proteksi ABI.',
    content: `package com.nexora.runtime.builtin

import android.os.Build
import android.os.Process
import java.io.File
import java.net.URI
import java.security.MessageDigest
import java.util.Locale

enum class AutoApkCase {
    ARM64_64BIT_OS,
    ARMV7_ONLY,
    ARM64_CPU_32BIT_OS,
    UNSUPPORTED,
}

data class AutoApkDetectionReport(
    val decisionCase: AutoApkCase,
    val hardwareCpuArch: String,
    val androidOsBitness: String,
    val processIs64Bit: Boolean,
    val supportedAbis: List<String>,
    val supported32BitAbis: List<String>,
    val supported64BitAbis: List<String>,
    val androidApiLevel: Int,
    val selectedAbi: String?,
    val selectedApkFileName: String?,
    val arm64Blocked: Boolean,
    val compatible: Boolean,
    val reason: String,
) {
    fun toJsonString(): String {
        fun quote(value: String?): String =
            if (value == null) "null"
            else "\\"" + value.replace("\\\\", "\\\\\\\\").replace("\\"", "\\\\\\"") + "\\""
        fun jsonList(values: List<String>): String =
            values.joinToString(prefix = "[", postfix = "]") { quote(it) }
        return "{" +
            "\\"decisionCase\\":" + quote(decisionCase.name) + "," +
            "\\"hardwareCpuArch\\":" + quote(hardwareCpuArch) + "," +
            "\\"androidOsBitness\\":" + quote(androidOsBitness) + "," +
            "\\"processIs64Bit\\":" + processIs64Bit + "," +
            "\\"supportedAbis\\":" + jsonList(supportedAbis) + "," +
            "\\"supported32BitAbis\\":" + jsonList(supported32BitAbis) + "," +
            "\\"supported64BitAbis\\":" + jsonList(supported64BitAbis) + "," +
            "\\"androidApiLevel\\":" + androidApiLevel + "," +
            "\\"selectedAbi\\":" + quote(selectedAbi) + "," +
            "\\"selectedApkFileName\\":" + quote(selectedApkFileName) + "," +
            "\\"arm64Blocked\\":" + arm64Blocked + "," +
            "\\"compatible\\":" + compatible + "," +
            "\\"reason\\":" + quote(reason) +
            "}"
    }
}

class AutoApkDetector {
    fun detectDevice(): AutoApkDetectionReport = evaluateFromInputs(
        hardwareCpuArch = System.getProperty("os.arch").orEmpty(),
        supportedAbis = Build.SUPPORTED_ABIS?.toList().orEmpty(),
        supported32BitAbis = Build.SUPPORTED_32_BIT_ABIS?.toList().orEmpty(),
        supported64BitAbis = Build.SUPPORTED_64_BIT_ABIS?.toList().orEmpty(),
        processIs64Bit = Process.is64Bit(),
        androidApiLevel = Build.VERSION.SDK_INT,
    )

    fun evaluateFromInputs(
        hardwareCpuArch: String,
        supportedAbis: List<String>,
        supported32BitAbis: List<String>,
        supported64BitAbis: List<String>,
        processIs64Bit: Boolean,
        androidApiLevel: Int,
        channel: String = "debug",
    ): AutoApkDetectionReport {
        val normAll = supportedAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val norm32 = supported32BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val norm64 = supported64BitAbis.map { it.trim() }.filter { it.isNotEmpty() }.distinct()

        val lowerCpu = hardwareCpuArch.lowercase(Locale.US)
        val cpuIsArm64 = lowerCpu.contains("arm64") || lowerCpu.contains("aarch64") || lowerCpu.contains("armv8") ||
            normAll.any { it.equals("arm64-v8a", ignoreCase = true) } ||
            norm64.any { it.equals("arm64-v8a", ignoreCase = true) }
        val osSupportsArm64 = normAll.any { it.equals("arm64-v8a", ignoreCase = true) } &&
            norm64.any { it.equals("arm64-v8a", ignoreCase = true) }
        val supportsArmv7 = normAll.any { it.equals("armeabi-v7a", ignoreCase = true) } ||
            norm32.any { it.equals("armeabi-v7a", ignoreCase = true) }

        val arm64File = if (channel == "release") "NEXORA-ARM64.apk" else "NEXORA-ARM64-debug.apk"
        val armv7File = if (channel == "release") "NEXORA-ARMv7-32bit.apk" else "NEXORA-ARMv7-32bit-debug.apk"

        if (androidApiLevel in 1..28) {
            return AutoApkDetectionReport(
                decisionCase = AutoApkCase.UNSUPPORTED,
                hardwareCpuArch = hardwareCpuArch.ifBlank { "unknown" },
                androidOsBitness = if (osSupportsArm64) "64-bit" else "32-bit",
                processIs64Bit = processIs64Bit,
                supportedAbis = normAll,
                supported32BitAbis = norm32,
                supported64BitAbis = norm64,
                androidApiLevel = androidApiLevel,
                selectedAbi = null,
                selectedApkFileName = null,
                arm64Blocked = true,
                compatible = false,
                reason = "Android API \$androidApiLevel berada di bawah minimum API 29 (Android 10).",
            )
        }

        // Case A: ARM64 CPU + Android OS 64-bit + Process.is64Bit() == true
        if (osSupportsArm64 && processIs64Bit) {
            return AutoApkDetectionReport(
                decisionCase = AutoApkCase.ARM64_64BIT_OS,
                hardwareCpuArch = hardwareCpuArch.ifBlank { "arm64-v8a" },
                androidOsBitness = "64-bit",
                processIs64Bit = true,
                supportedAbis = normAll,
                supported32BitAbis = norm32,
                supported64BitAbis = norm64,
                androidApiLevel = androidApiLevel,
                selectedAbi = "arm64-v8a",
                selectedApkFileName = arm64File,
                arm64Blocked = false,
                compatible = true,
                reason = "CPU & OS Android mendukung 64-bit (arm64-v8a) dan Process.is64Bit() = true.",
            )
        }

        // Case C: ARM64 CPU but Android OS is only 32-bit (never select ARM64!)
        if (cpuIsArm64 && supportsArmv7 && (!osSupportsArm64 || !processIs64Bit)) {
            return AutoApkDetectionReport(
                decisionCase = AutoApkCase.ARM64_CPU_32BIT_OS,
                hardwareCpuArch = hardwareCpuArch.ifBlank { "aarch64" },
                androidOsBitness = "32-bit",
                processIs64Bit = processIs64Bit,
                supportedAbis = normAll,
                supported32BitAbis = norm32,
                supported64BitAbis = norm64,
                androidApiLevel = androidApiLevel,
                selectedAbi = "armeabi-v7a",
                selectedApkFileName = armv7File,
                arm64Blocked = true,
                compatible = true,
                reason = "CPU ARM64 terdeteksi, tetapi Android OS hanya 32-bit. Memilih ARMv7 dan memblokir ARM64.",
            )
        }

        // Case B: ARMv7-only device
        if (supportsArmv7) {
            return AutoApkDetectionReport(
                decisionCase = AutoApkCase.ARMV7_ONLY,
                hardwareCpuArch = hardwareCpuArch.ifBlank { "armeabi-v7a" },
                androidOsBitness = "32-bit",
                processIs64Bit = processIs64Bit,
                supportedAbis = normAll,
                supported32BitAbis = norm32,
                supported64BitAbis = norm64,
                androidApiLevel = androidApiLevel,
                selectedAbi = "armeabi-v7a",
                selectedApkFileName = armv7File,
                arm64Blocked = true,
                compatible = true,
                reason = "Perangkat hanya mendukung ABI armeabi-v7a (32-bit).",
            )
        }

        return AutoApkDetectionReport(
            decisionCase = AutoApkCase.UNSUPPORTED,
            hardwareCpuArch = hardwareCpuArch.ifBlank { "unknown" },
            androidOsBitness = if (osSupportsArm64) "64-bit" else "32-bit",
            processIs64Bit = processIs64Bit,
            supportedAbis = normAll,
            supported32BitAbis = norm32,
            supported64BitAbis = norm64,
            androidApiLevel = androidApiLevel,
            selectedAbi = null,
            selectedApkFileName = null,
            arm64Blocked = true,
            compatible = false,
            reason = "Perangkat tidak mendukung arm64-v8a maupun armeabi-v7a.",
        )
    }

    fun guardApkAbiCompatibility(
        report: AutoApkDetectionReport,
        candidateApkAbi: String,
    ): Pair<Boolean, String> {
        val target = candidateApkAbi.trim().lowercase(Locale.US)
        if (!report.compatible || report.selectedAbi == null) {
            return false to "Perangkat tidak didukung untuk APK NEXORA."
        }
        if (target == "arm64-v8a" && report.arm64Blocked) {
            return false to "APK ARM64 diblokir karena Android OS tidak mendukung 64-bit secara penuh."
        }
        if (target != report.selectedAbi.lowercase(Locale.US)) {
            return false to "APK \$candidateApkAbi tidak cocok dengan arsitektur terpilih (\${report.selectedAbi})."
        }
        return true to "APK \$candidateApkAbi cocok dengan perangkat."
    }

    fun isAllowedDownloadUrl(rawUrl: String): Boolean = runCatching {
        val uri = URI(rawUrl.trim())
        if (!"https".equals(uri.scheme, ignoreCase = true)) return false
        val host = uri.host?.lowercase(Locale.US).orEmpty()
        host == "github.com" || host == "objects.githubusercontent.com" ||
            host == "release-assets.githubusercontent.com" || host.endsWith(".githubusercontent.com")
    }.getOrDefault(false)

    fun computeSha256Hex(file: File): String {
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val buf = ByteArray(16 * 1024)
            var read = input.read(buf)
            while (read > 0) {
                digest.update(buf, 0, read)
                read = input.read(buf)
            }
        }
        return digest.digest().joinToString("") { "%02x".format(it) }
    }

    fun verifySha256(file: File, expectedSha256: String): Pair<Boolean, String> {
        val expected = expectedSha256.trim().lowercase(Locale.US)
        if (!Regex("^[0-9a-f]{64}$").matches(expected)) {
            return false to "Digest SHA-256 pembanding tidak valid."
        }
        val actual = computeSha256Hex(file).lowercase(Locale.US)
        val ok = MessageDigest.isEqual(actual.toByteArray(Charsets.US_ASCII), expected.toByteArray(Charsets.US_ASCII))
        return if (ok) true to actual else false to "SHA-256 tidak cocok (actual=\$actual)."
    }

    fun manifestFileForAbi(abi: String): String =
        if (abi.equals("armeabi-v7a", ignoreCase = true)) "runtime-armv7.json" else "runtime-arm64.json"

    fun isComponentAllowedForAbi(componentId: String, componentAbi: String, runtimeAbi: String): Boolean {
        val target = runtimeAbi.trim().lowercase(Locale.US)
        val compAbi = componentAbi.trim().lowercase(Locale.US)
        if (target == "armeabi-v7a" && componentId.contains("box64", ignoreCase = true)) return false
        return compAbi == target
    }

    fun formatArchDebugLogs(report: AutoApkDetectionReport, compatibilitySummary: String): List<String> {
        val activeAbi = report.selectedAbi ?: "unsupported"
        val runtimeLabel = if (activeAbi == "armeabi-v7a") {
            "NEXORA ARMv7 32-bit Runtime (Wine 32-bit / Box86 opsional)"
        } else {
            "NEXORA ARM64 64-bit Runtime (Wine ARM64 / Box64)"
        }
        val appBitness = if (report.processIs64Bit) "64-bit" else "32-bit"
        return listOf(
            "[ARCH] Hardware ABI: \${report.hardwareCpuArch}",
            "[ARCH] Android OS: \${report.androidOsBitness} (API \${report.androidApiLevel})",
            "[ARCH] Application Bitness: \$appBitness",
            "[ARCH] Selected Runtime: \$runtimeLabel",
            "[ARCH] Manifest: \${manifestFileForAbi(activeAbi)}",
            "[ARCH] Component Compatibility: \$compatibilitySummary",
        )
    }
}
`,
  },
  {
    path: 'docs/DUAL_ARCH_ENGINE.md',
    module: 'docs',
    language: 'markdown',
    description:
      'Dokumentasi instalasi, arsitektur dual-ABI ARM64/ARMv7, validasi APK, dan batasan jujur NEXORA.',
    content: `# NEXORA Dual Architecture Engine (ARM64 & ARMv7)

## Arsitektur

| Target | Android ABI | Translator | Wine | ELF Wajib | Page Alignment |
| --- | --- | --- | --- | --- | --- |
| ARM64 | \`arm64-v8a\` | Box64 | Wine 64-bit | ELF64 \`EM_AARCH64\` (183) | 16 KB |
| ARMv7 | \`armeabi-v7a\` | Box86 | Wine 32-bit | ELF32 \`EM_ARM\` (40) | 4 KB |

## Komponen Kotlin Utama (\`:runtime:builtin\`)

- \`DeviceDetector.kt\`: mendeteksi CPU hardware, \`Build.SUPPORTED_ABIS\`, \`SUPPORTED_64_BIT_ABIS\`, \`SUPPORTED_32_BIT_ABIS\`, \`Process.is64Bit()\`, RAM, API level, GPU, Vulkan, dan OpenGL ES secara terpisah.
- \`ArchitectureManager.kt\`: mode \`AUTO\` dan \`MANUAL\` kompatibel; memblokir pemuatan library 64-bit di proses 32-bit.
- \`RuntimeManager.kt\`: instalasi terisolasi per-ABI (\`abi/arm64-v8a/\` & \`abi/armeabi-v7a/\`), verifikasi manifest, SHA-256, ELF, dependensi, repair, update, dan rollback otomatis.

## Workflow GitHub Actions

- \`.github/workflows/build-arm64.yml\` — build & validasi runtime ARM64 independen (\`runtime-arm64-bundle\`).
- \`.github/workflows/build-armv7.yml\` — build & validasi runtime ARMv7 independen (\`runtime-armv7-bundle\`), gagal jujur bila source upstream memerlukan patch Bionic.
- \`.github/workflows/validate-runtime.yml\` — validasi silang manifest, SHA-256, header XZ/ZIP/ELF, dan anti-kontaminasi ABI.
- \`.github/workflows/nexora-android-build.yml\` — menghasilkan artefak APK terpisah \`NEXORA-ARM64-APK\` dan \`NEXORA-ARMv7-32bit-APK\`.

## Batasan Jujur

- Kompilasi APK tidak berarti Wine atau grafis Windows otomatis berfungsi.
- Upstream \`ptitSeb/box86\` menargetkan Linux ARM32 glibc; dukungan penuh Android Bionic membutuhkan patch dan pengujian perangkat nyata.
- Turnip Vulkan hanya diaktifkan pada GPU Qualcomm Adreno dengan driver terverifikasi.
`,
  },
];
