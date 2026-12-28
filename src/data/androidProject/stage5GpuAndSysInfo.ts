import type { SourceFileEntry } from '../types';

export const stage5GpuAndSysInfoFiles: SourceFileEntry[] = [
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/GpuManagerPane.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Panel Compose GPU Manager: Auto/Vulkan/OpenGL ES selector persisten via DataStore, detail Vulkan & GLES, compatibility checks, dan log diagnostik jujur.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.system.gpu.DiagnosticSeverity
import com.nexora.system.gpu.GpuCapabilities
import com.nexora.system.gpu.GpuDetector
import com.nexora.system.gpu.GraphicsApi
import com.nexora.system.gpu.GraphicsPreference
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun GpuManagerPane(
    gpuDetector: GpuDetector,
    selectedPreferenceKey: String,
    onPreferenceChanged: (String) -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val preference = remember(selectedPreferenceKey) {
        GraphicsPreference.fromKey(selectedPreferenceKey)
    }
    var refreshNonce by remember { mutableIntStateOf(0) }
    var extraMessage by remember { mutableStateOf<String?>(null) }
    var capabilitiesState by remember { mutableStateOf<GpuCapabilities?>(null) }

    LaunchedEffect(preference, refreshNonce) {
        capabilitiesState = withContext(Dispatchers.IO) {
            gpuDetector.detect(preference)
        }
    }

    val capabilities = capabilitiesState ?: run {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(4.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "GPU Manager (C++20 JNI)",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = capabilities.summary(),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            FilledTonalButton(onClick = {
                refreshNonce += 1
                extraMessage = "Probing GPU dijalankan ulang."
            }) {
                Text("Uji Ulang")
            }
        }

        // Pilihan Preferensi Grafis
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text("Kebijakan Pemilihan Backend", style = MaterialTheme.typography.labelMedium)
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                GraphicsPreference.entries.forEach { mode ->
                    FilterChip(
                        selected = preference == mode,
                        onClick = {
                            onPreferenceChanged(mode.storageKey)
                            extraMessage = "Preferensi disimpan: \${mode.displayLabel}"
                        },
                        label = {
                            Text(
                                when (mode) {
                                    GraphicsPreference.AUTO -> "Auto"
                                    GraphicsPreference.VULKAN -> "Vulkan"
                                    GraphicsPreference.OPENGL_ES -> "OpenGL ES"
                                },
                                maxLines = 1
                            )
                        }
                    )
                }
            }
            Text(
                text = capabilities.selectionReason,
                style = MaterialTheme.typography.bodySmall,
                color = when (capabilities.selectedApi) {
                    GraphicsApi.VULKAN -> MaterialTheme.colorScheme.primary
                    GraphicsApi.OPENGL_ES -> MaterialTheme.colorScheme.tertiary
                    GraphicsApi.UNKNOWN -> MaterialTheme.colorScheme.error
                }
            )
        }

        // Kartu Vulkan
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text("Vulkan Probe (libvulkan.so)", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                val vk = capabilities.vulkanInfo
                if (capabilities.vulkanAvailable) {
                    InfoLine("API Version", GpuDetector.formatVulkanVersion(vk.apiVersionRaw))
                    InfoLine("Vendor", "\${vk.vendor} (\${vk.vendorHex})")
                    InfoLine("Renderer", vk.renderer.ifBlank { "-" })
                    InfoLine("Tipe Device", vk.deviceType)
                    InfoLine("Device Count", vk.deviceCount.toString())
                    InfoLine("Queue Flags", "Graphics=\${vk.hasGraphicsQueue} · Compute=\${vk.hasComputeQueue}")
                } else {
                    Text(
                        text = vk.error.ifBlank { "Driver Vulkan tidak terdeteksi — tidak diklaim tersedia." },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        }

        // Kartu OpenGL ES
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(
                modifier = Modifier.padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Text("OpenGL ES Fallback (EGL)", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                val gl = capabilities.glesInfo
                if (capabilities.glesFallbackAvailable) {
                    InfoLine("Versi", gl.version.ifBlank { "ES \${gl.major}.\${gl.minor}" })
                    InfoLine("Vendor", gl.vendor.ifBlank { "-" })
                    InfoLine("Renderer", gl.renderer.ifBlank { "-" })
                    InfoLine("GLSL", gl.shadingLanguageVersion.ifBlank { "-" })
                } else {
                    Text(
                        text = gl.error.ifBlank { "Konteks OpenGL ES tidak terdeteksi pada perangkat." },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.error
                    )
                }
            }
        }

        // Checklist Kompatibilitas GPU
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Pemeriksaan Kompatibilitas", style = MaterialTheme.typography.labelMedium)
            capabilities.compatibilityChecks.forEach { check ->
                Text(
                    text = "\${if (check.passed) "[OK]" else "[BELUM]"} \${check.label}: \${check.detail}",
                    style = MaterialTheme.typography.bodySmall,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        // Log Diagnostik
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Log Diagnostik", style = MaterialTheme.typography.labelMedium)
                TextButton(onClick = {
                    val dump = capabilities.logs.joinToString("\\n") { "[\${it.severity.name}] \${it.message}" }
                    clipboard.setText(AnnotatedString(dump))
                    extraMessage = "Log GPU disalin ke clipboard."
                }) {
                    Text("Salin Log")
                }
            }
            capabilities.logs.forEach { entry ->
                val color = when (entry.severity) {
                    DiagnosticSeverity.ERROR -> MaterialTheme.colorScheme.error
                    DiagnosticSeverity.WARN -> MaterialTheme.colorScheme.tertiary
                    DiagnosticSeverity.INFO -> MaterialTheme.colorScheme.onSurfaceVariant
                }
                Text(
                    text = "[\${entry.severity.name}] \${entry.message}",
                    style = MaterialTheme.typography.labelSmall,
                    fontFamily = FontFamily.Monospace,
                    color = color
                )
            }
        }

        extraMessage?.let {
            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun InfoLine(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/SystemInfoPane.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Panel Compose System Information: CPU ABI/features JNI, RAM, storage StatFs, checklist kompatibilitas perangkat, dan ekspor laporan diagnostik.',
    content: `package com.nexora.desktop.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.nexora.system.gpu.GpuCapabilities
import com.nexora.system.gpu.GpuDetector
import com.nexora.system.gpu.GraphicsApi
import com.nexora.system.gpu.GraphicsPreference
import com.nexora.system.info.CheckStatus
import com.nexora.system.info.CompatibilityEvaluator
import com.nexora.system.info.SystemInfoProvider
import com.nexora.system.info.SystemSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

@Composable
fun SystemInfoPane(
    systemInfoProvider: SystemInfoProvider,
    gpuDetector: GpuDetector,
    graphicsPreferenceKey: String
) {
    val clipboard = LocalClipboardManager.current
    var refreshNonce by remember { mutableIntStateOf(0) }
    var copiedMessage by remember { mutableStateOf<String?>(null) }
    var snapshotState by remember { mutableStateOf<SystemSnapshot?>(null) }
    var gpuState by remember { mutableStateOf<GpuCapabilities?>(null) }

    LaunchedEffect(graphicsPreferenceKey, refreshNonce) {
        val loaded = withContext(Dispatchers.IO) {
            val sys = systemInfoProvider.snapshot()
            val g = gpuDetector.detect(GraphicsPreference.fromKey(graphicsPreferenceKey))
            sys to g
        }
        snapshotState = loaded.first
        gpuState = loaded.second
    }

    val snapshot = snapshotState
    val gpu = gpuState
    if (snapshot == null || gpu == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }
    val compatibility = remember(snapshot, gpu) {
        CompatibilityEvaluator.evaluate(
            sdkInt = snapshot.sdkInt,
            supportedAbis = snapshot.supportedAbis,
            totalRamMb = snapshot.totalRamMb,
            availableStorageMb = snapshot.availableStorageMb,
            gpuConfirmed = gpu.selectedApi != GraphicsApi.UNKNOWN,
            gpuSummary = gpu.summary(),
            supported64BitAbis = snapshot.supported64BitAbis,
            appProcessIs64Bit = snapshot.processIs64Bit
        )
    }

    val ramUsedFraction = if (snapshot.totalRamMb > 0L) {
        ((snapshot.totalRamMb - snapshot.availableRamMb).toFloat() / snapshot.totalRamMb.toFloat()).coerceIn(0f, 1f)
    } else 0f

    val storageUsedFraction = if (snapshot.totalStorageMb > 0L) {
        (snapshot.usedStorageMb.toFloat() / snapshot.totalStorageMb.toFloat()).coerceIn(0f, 1f)
    } else 0f

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(4.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "\${snapshot.manufacturer} \${snapshot.model}".trim().ifBlank { "Perangkat Android" },
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "Android \${snapshot.androidVersion} (API \${snapshot.sdkInt}) · \${snapshot.primaryAbi}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                TextButton(onClick = {
                    val report = systemInfoProvider.formatDiagnosticReport(snapshot, gpu)
                    clipboard.setText(AnnotatedString(report))
                    copiedMessage = "Laporan diagnostik disalin."
                }) {
                    Text("Salin Laporan")
                }
                FilledTonalButton(onClick = {
                    refreshNonce += 1
                    copiedMessage = "Data perangkat diperbarui."
                }) {
                    Text("Segarkan")
                }
            }
        }

        // CPU & ABI
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("CPU & ABI", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                SysRow("Primary ABI", snapshot.primaryAbi)
                SysRow("Supported ABIs", snapshot.supportedAbis.joinToString(", "))
                SysRow("64-bit ABIs", snapshot.supported64BitAbis.joinToString(", ").ifBlank { "Tidak ada" })
                SysRow("Process Bitness", if (snapshot.processIs64Bit) "64-bit" else "32-bit")
                SysRow("SoC / Hardware", "\${snapshot.hardware} (\${snapshot.board})")
                SysRow("CPU Cores", snapshot.cpuCoreCount.toString())
                SysRow("Fitur JNI", snapshot.cpuFeaturesSummary)
            }
        }

        // RAM & Storage
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Memori & Penyimpanan Internal", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    SysRow("RAM Bebas / Total", "\${snapshot.availableRamMb} MB / \${snapshot.totalRamMb} MB")
                    LinearProgressIndicator(progress = { ramUsedFraction }, modifier = Modifier.fillMaxWidth())
                    if (snapshot.lowMemory) {
                        Text(
                            "Peringatan: kondisi memori perangkat sedang rendah (lowMemory=true).",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error
                        )
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    SysRow("Storage Bebas / Total", "\${snapshot.availableStorageMb} MB / \${snapshot.totalStorageMb} MB")
                    LinearProgressIndicator(progress = { storageUsedFraction }, modifier = Modifier.fillMaxWidth())
                }
            }
        }

        // GPU Ringkas
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Status Grafis", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                SysRow("Preferensi", gpu.preference.displayLabel)
                SysRow("Backend Aktif", gpu.selectedApi.name)
                SysRow("Fallback", if (gpu.fallbackUsed) "Ya" else "Tidak")
                SysRow("Ringkasan", gpu.summary())
            }
        }

        // Kompatibilitas
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(
                text = if (compatibility.allRequiredPassed) "Uji Kompatibilitas: Syarat Wajib Terpenuhi" else "Uji Kompatibilitas: Syarat Wajib Belum Terpenuhi",
                style = MaterialTheme.typography.labelMedium,
                color = if (compatibility.allRequiredPassed) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error
            )
            compatibility.checks.forEach { check ->
                val prefix = when (check.status) {
                    CheckStatus.PASS -> "[PASS]"
                    CheckStatus.WARN -> "[WARN]"
                    CheckStatus.FAIL -> "[FAIL]"
                }
                Text(
                    text = "$prefix \${check.label}: \${check.detail}",
                    style = MaterialTheme.typography.bodySmall,
                    fontFamily = FontFamily.Monospace
                )
            }
        }

        copiedMessage?.let {
            Text(it, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary)
        }
    }
}

@Composable
private fun SysRow(label: String, value: String) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/gpu/GpuSelectorTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JUnit untuk pemilihan backend grafis Auto/Vulkan/OpenGL ES, fallback eksplisit, dan larangan klaim driver palsu.',
    content: `package com.nexora.system.gpu

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GpuSelectorTest {
    private val validVulkan = VulkanProbeInfo(
        libLoaded = true,
        instanceOk = true,
        apiVersionRaw = (1 shl 22) or (3 shl 12),
        deviceCount = 1,
        hasGraphicsQueue = true,
        vendor = "Qualcomm",
        vendorHex = "0x5143",
        renderer = "Adreno (TM) 740"
    )

    private val validGles = GlesProbeInfo(
        libLoaded = true,
        contextOk = true,
        major = 3,
        minor = 2,
        vendor = "Qualcomm",
        renderer = "Adreno (TM) 740",
        version = "OpenGL ES 3.2"
    )

    @Test
    fun autoPrefersVulkanWhenAvailable() {
        val result = GpuDetector.selectBackend(GraphicsPreference.AUTO, validVulkan, validGles)
        assertEquals(GraphicsApi.VULKAN, result.selectedApi)
        assertFalse(result.fallbackUsed)
        assertEquals("1.3.0", GpuDetector.formatVulkanVersion(result.vulkanVersionRaw))
    }

    @Test
    fun autoFallsBackToOpenGlEsWhenVulkanMissing() {
        val missingVk = VulkanProbeInfo(error = "libvulkan.so tidak ditemukan")
        val result = GpuDetector.selectBackend(GraphicsPreference.AUTO, missingVk, validGles)
        assertEquals(GraphicsApi.OPENGL_ES, result.selectedApi)
        assertTrue(result.fallbackUsed)
    }

    @Test
    fun preferVulkanFallsBackWithReasonWhenInstanceFails() {
        val failedVk = VulkanProbeInfo(libLoaded = true, instanceOk = false, error = "vkCreateInstance gagal")
        val result = GpuDetector.selectBackend(GraphicsPreference.VULKAN, failedVk, validGles)
        assertEquals(GraphicsApi.OPENGL_ES, result.selectedApi)
        assertTrue(result.fallbackUsed)
        assertTrue(result.selectionReason.contains("vkCreateInstance gagal"))
    }

    @Test
    fun returnsUnknownWhenNoDriverDetected() {
        val result = GpuDetector.selectBackend(
            GraphicsPreference.AUTO,
            VulkanProbeInfo(error = "libvulkan.so hilang"),
            GlesProbeInfo(error = "eglInitialize gagal")
        )
        assertEquals(GraphicsApi.UNKNOWN, result.selectedApi)
        assertFalse(result.vulkanAvailable)
        assertFalse(result.glesFallbackAvailable)
    }

    @Test
    fun preferOpenGlEsSelectsGlesDirectly() {
        val result = GpuDetector.selectBackend(GraphicsPreference.OPENGL_ES, validVulkan, validGles)
        assertEquals(GraphicsApi.OPENGL_ES, result.selectedApi)
        assertFalse(result.fallbackUsed)
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/info/CompatibilityEvaluatorTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JUnit untuk CompatibilityEvaluator Dual-ABI (arm64-v8a & armeabi-v7a), process bitness, APK ABI, dan ketersediaan runtime native.',
    content: `package com.nexora.system.info

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class CompatibilityEvaluatorTest {
    @Test
    fun compliantArm64DevicePassesAllRequiredChecks() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 8192L,
            availableStorageMb = 24000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0"
        )
        assertTrue(report.allRequiredPassed)
        assertEquals("arm64-v8a", report.recommendedAbi)
        assertTrue(report.checks.all { it.status == CheckStatus.PASS })
    }

    @Test
    fun apiBelow29FailsRequiredCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 28,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 6144L,
            availableStorageMb = 8000L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.2"
        )
        assertFalse(report.allRequiredPassed)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "sdk" }.status)
    }

    @Test
    fun missingArm64AbiFailsRequiredCheck() {
        // Dual-ABI policy: perangkat tanpa arm64-v8a tetapi memiliki armeabi-v7a tetap lulus gate ABI
        // dengan rekomendasi ARMv7 32-bit; gagal total hanya bila kedua ABI (arm64-v8a & armeabi-v7a) absen.
        val armv7Only = CompatibilityEvaluator.evaluate(
            sdkInt = 31,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = false,
            gpuSummary = "Tidak terdeteksi"
        )
        assertTrue(armv7Only.allRequiredPassed)
        assertEquals("armeabi-v7a", armv7Only.recommendedAbi)
        assertFalse(armv7Only.supportsArm64Profile)
        assertTrue(armv7Only.supportsArm32Profile)
        assertEquals(CheckStatus.PASS, armv7Only.checks.first { it.id == "abi" }.status)
        assertEquals(CheckStatus.WARN, armv7Only.checks.first { it.id == "gpu" }.status)
        assertTrue(armv7Only.checks.first { it.id == "abi" }.detail.contains("bukan ARM64"))

        val unsupportedOnly = CompatibilityEvaluator.evaluate(
            sdkInt = 31,
            supportedAbis = listOf("x86"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = false,
            gpuSummary = "Tidak terdeteksi"
        )
        assertFalse(unsupportedOnly.allRequiredPassed)
        assertNull(unsupportedOnly.recommendedAbi)
        assertFalse(unsupportedOnly.supportsArm64Profile)
        assertFalse(unsupportedOnly.supportsArm32Profile)
        assertEquals(CheckStatus.FAIL, unsupportedOnly.checks.first { it.id == "abi" }.status)
        assertEquals(CheckStatus.WARN, unsupportedOnly.checks.first { it.id == "gpu" }.status)
    }

    @Test
    fun armV7UnavailableOnArm64OnlyDevice() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0"
        )
        assertTrue(report.allRequiredPassed)
        assertTrue(report.supportsArm64Profile)
        assertFalse(report.supportsArm32Profile)
        assertEquals("arm64-v8a", report.recommendedAbi)
    }

    @Test
    fun arm64RuntimeUnavailableFailsRequiredCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0",
            apkAbi = "arm64-v8a",
            nativeLibraryAbi = "arm64-v8a",
            runtimeAbi = "arm64-v8a",
            runtimeNativeAvailable = false
        )
        assertFalse(report.allRequiredPassed)
        assertTrue(report.supportsArm64Profile)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "runtime" }.status)
    }

    @Test
    fun armV7WithAllArm32DependenciesAvailablePassesRuntimeCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 30,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.0",
            apkAbi = "armeabi-v7a",
            nativeLibraryAbi = "armeabi-v7a",
            runtimeAbi = "armeabi-v7a",
            runtimeNativeAvailable = true
        )
        assertTrue(report.allRequiredPassed)
        assertEquals("armeabi-v7a", report.recommendedAbi)
        assertFalse(report.supportsArm64Profile)
        assertTrue(report.supportsArm32Profile)
        assertEquals(CheckStatus.PASS, report.checks.first { it.id == "runtime" }.status)
    }

    @Test
    fun armV7WithMissingNativeDependenciesFailsRuntimeCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 30,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.0",
            apkAbi = "armeabi-v7a",
            nativeLibraryAbi = "armeabi-v7a",
            runtimeAbi = "armeabi-v7a",
            runtimeNativeAvailable = false
        )
        assertFalse(report.allRequiredPassed)
        assertEquals(CheckStatus.PASS, report.checks.first { it.id == "abi" }.status)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "runtime" }.status)
    }

    @Test
    fun bothAbisAvailableSelectsArm64WithoutMisdetection() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0",
            supported64BitAbis = listOf("arm64-v8a"),
            appProcessIs64Bit = true,
            apkAbi = "arm64-v8a",
            nativeLibraryAbi = "arm64-v8a",
            runtimeAbi = "arm64-v8a",
            runtimeNativeAvailable = true
        )
        assertTrue(report.allRequiredPassed)
        assertTrue(report.supportsArm64Profile)
        assertTrue(report.supportsArm32Profile)
        assertEquals("arm64-v8a", report.recommendedAbi)
        assertTrue(report.checks.first { it.id == "abi" }.detail.contains("arm64-v8a 64-bit"))
        assertEquals(CheckStatus.PASS, report.checks.first { it.id == "runtime" }.status)
    }

    @Test
    fun bothAbisMissingFailsRequiredAbiCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 33,
            supportedAbis = emptyList(),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.1"
        )
        assertFalse(report.allRequiredPassed)
        assertNull(report.recommendedAbi)
        assertFalse(report.supportsArm64Profile)
        assertFalse(report.supportsArm32Profile)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "abi" }.status)
    }

    @Test
    fun arm64CpuWith32BitAppProcessSelectsArmV7Safely() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 33,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            totalRamMb = 6144L,
            availableStorageMb = 8000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.1.0",
            supported64BitAbis = listOf("arm64-v8a"),
            appProcessIs64Bit = false
        )
        assertTrue(report.allRequiredPassed)
        assertFalse(report.supportsArm64Profile)
        assertTrue(report.supportsArm32Profile)
        assertEquals("armeabi-v7a", report.recommendedAbi)
        assertEquals(CheckStatus.PASS, report.checks.first { it.id == "abi" }.status)
        assertTrue(report.checks.first { it.id == "abi" }.detail.contains("32-bit"))
    }

    @Test
    fun arm64CpuOnlyWith32BitProcessAndNoArm32FailsAbiCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 33,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 6144L,
            availableStorageMb = 8000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.1.0",
            supported64BitAbis = listOf("arm64-v8a"),
            appProcessIs64Bit = false
        )
        assertFalse(report.allRequiredPassed)
        assertNull(report.recommendedAbi)
        assertFalse(report.supportsArm64Profile)
        assertFalse(report.supportsArm32Profile)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "abi" }.status)
        assertTrue(report.checks.first { it.id == "abi" }.detail.contains("tanpa dukungan armeabi-v7a"))
    }

    @Test
    fun runtimeAbiMismatchWithDeviceFailsRequiredCheck() {
        val arm64OnArmv7 = CompatibilityEvaluator.evaluate(
            sdkInt = 31,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.0",
            runtimeAbi = "arm64-v8a",
            runtimeNativeAvailable = true
        )
        assertFalse(arm64OnArmv7.allRequiredPassed)
        assertEquals(CheckStatus.FAIL, arm64OnArmv7.checks.first { it.id == "runtime" }.status)

        val armv7OnArm64Only = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0",
            runtimeAbi = "armeabi-v7a",
            runtimeNativeAvailable = true
        )
        assertFalse(armv7OnArm64Only.allRequiredPassed)
        assertEquals(CheckStatus.FAIL, armv7OnArm64Only.checks.first { it.id == "runtime" }.status)
    }

    @Test
    fun appAbiAndRuntimeAbiMismatchFailsRequiredCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0",
            supported64BitAbis = listOf("arm64-v8a"),
            appProcessIs64Bit = true,
            apkAbi = "arm64-v8a",
            runtimeAbi = "armeabi-v7a",
            runtimeNativeAvailable = true
        )
        assertFalse(report.allRequiredPassed)
        val runtimeCheck = report.checks.first { it.id == "runtime" }
        assertEquals(CheckStatus.FAIL, runtimeCheck.status)
        assertTrue(runtimeCheck.detail.contains("berbeda"))
    }

    @Test
    fun nativeLibraryAbiMismatchFailsRequiredCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 34,
            supportedAbis = listOf("arm64-v8a", "armeabi-v7a"),
            totalRamMb = 8192L,
            availableStorageMb = 16000L,
            gpuConfirmed = true,
            gpuSummary = "Vulkan 1.3.0",
            supported64BitAbis = listOf("arm64-v8a"),
            appProcessIs64Bit = true,
            apkAbi = "arm64-v8a",
            nativeLibraryAbi = "armeabi-v7a",
            runtimeAbi = "arm64-v8a",
            runtimeNativeAvailable = true
        )
        assertFalse(report.allRequiredPassed)
        val runtimeCheck = report.checks.first { it.id == "runtime" }
        assertEquals(CheckStatus.FAIL, runtimeCheck.status)
        assertTrue(runtimeCheck.detail.contains("Native library ABI"))
    }

    @Test
    fun apkAbiMismatchWithDeviceFailsRequiredCheck() {
        val report = CompatibilityEvaluator.evaluate(
            sdkInt = 31,
            supportedAbis = listOf("armeabi-v7a"),
            totalRamMb = 4096L,
            availableStorageMb = 4096L,
            gpuConfirmed = true,
            gpuSummary = "OpenGL ES 3.0",
            apkAbi = "arm64-v8a"
        )
        assertFalse(report.allRequiredPassed)
        assertEquals(CheckStatus.FAIL, report.checks.first { it.id == "runtime" }.status)
    }
}
`,
  },
];
