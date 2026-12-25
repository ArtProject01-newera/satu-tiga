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
    description: 'Verifikasi instalasi runtime resmi: HTTPS-only, SHA-256 wajib, ABI arm64-v8a, lisensi, consent pengguna, dan isolasi Box64.',
    content: `package com.nexora.runtime.wine

import com.nexora.runtime.api.RuntimeInstallOutcome
import com.nexora.runtime.api.RuntimeInstallRequest
import com.nexora.runtime.api.RuntimeState
import com.nexora.system.security.ChecksumVerifier
import java.io.File

class RuntimeInstaller(private val privateFilesDir: File) {

    fun validateAndStage(request: RuntimeInstallRequest): RuntimeInstallOutcome {
        val reasons = mutableListOf<String>()
        val manifest = request.manifest

        if (!manifest.officialSourceUrl.trim().lowercase().startsWith("https://")) {
            reasons += "URL sumber runtime wajib HTTPS resmi."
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
        val stageDir = File(privateFilesDir, "runtimes/staging/$safeId")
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
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/RuntimeManagerPane.kt',
    module: ':app',
    language: 'kotlin',
    description: 'Panel Compose Runtime Manager modular: status backend jujur, evaluasi Box64, Prefix Manager terisolasi, dan detektor arsitektur PE ARM64/x86/x64.',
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
    prefixManager: PrefixManagerContract
) {
    val scope = rememberCoroutineScope()
    var prefixes by remember { mutableStateOf<List<RuntimePrefixConfig>>(emptyList()) }
    var newPrefixName by remember { mutableStateOf("") }
    var statusMessage by remember { mutableStateOf<String?>(null) }
    var wineStatusState by remember { mutableStateOf<RuntimeStatusReport?>(null) }
    var box64StatusState by remember { mutableStateOf<RuntimeStatusReport?>(null) }
    var box64Checks by remember { mutableStateOf<List<TranslationCheckItem>>(emptyList()) }

    LaunchedEffect(wineBackend, box64Validator, prefixManager) {
        val loadedPrefixes = withContext(Dispatchers.IO) { prefixManager.listPrefixes() }
        val loadedWine = withContext(Dispatchers.IO) { wineBackend.status() }
        val loadedBox64 = withContext(Dispatchers.IO) { box64Validator.validateCompatibility() }
        val loadedChecks = withContext(Dispatchers.IO) { box64Validator.evaluateChecks() }
        prefixes = loadedPrefixes
        wineStatusState = loadedWine
        box64StatusState = loadedBox64
        box64Checks = loadedChecks
    }

    val wineStatus = wineStatusState
    val box64Status = box64StatusState
    if (wineStatus == null || box64Status == null) {
        Box(modifier = Modifier.fillMaxSize()) {
            CircularProgressIndicator(modifier = Modifier.padding(16.dp))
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
        ElevatedCard(modifier = Modifier.fillMaxWidth()) {
            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text("Status Eksekusi Windows (.EXE)", fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge)
                Text(
                    "Unsupported / Belum Terintegrasi — tidak ada klaim eksekusi EXE palsu.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error
                )
                Text("Wine Android: \${wineStatus.state.name}", style = MaterialTheme.typography.bodySmall, fontFamily = FontFamily.Monospace)
                Text(wineStatus.message, style = MaterialTheme.typography.labelSmall)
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
                                statusMessage = it.message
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
}
`,
  },
];
