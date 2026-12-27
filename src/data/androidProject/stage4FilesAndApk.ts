import type { SourceFileEntry } from '../types';

export const stage4FilesAndApkFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/apk/ApkArm64Inspector.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Inspektor APK ARM64 berbasis ZipInputStream + PackageManager.getPackageArchiveInfo (API 29-35 safe) + SHA-256.',
    content: `package com.nexora.system.apk

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import com.nexora.system.security.ChecksumVerifier
import java.io.File
import java.io.InputStream
import java.util.zip.ZipInputStream

enum class ApkArm64Status {
    ARM64_ONLY,
    MULTI_ABI_WITH_ARM64,
    NO_NATIVE_LIBS,
    INCOMPATIBLE_ABI,
    INVALID_ARCHIVE
}

data class ApkNativeLibraryEntry(
    val path: String,
    val abi: String,
    val sizeBytes: Long
)

data class ApkInspectionReport(
    val displayName: String,
    val sizeBytes: Long,
    val sha256: String,
    val isZipSignatureValid: Boolean,
    val hasAndroidManifest: Boolean,
    val hasResourcesArsc: Boolean,
    val dexCount: Int,
    val packageName: String?,
    val versionName: String?,
    val versionCode: Long?,
    val minSdkVersion: Int?,
    val targetSdkVersion: Int?,
    val requestedPermissions: List<String>,
    val declaredAbis: List<String>,
    val nativeLibraries: List<ApkNativeLibraryEntry>,
    val v1SignatureEntries: List<String>,
    val arm64Status: ApkArm64Status,
    val arm64Compliant: Boolean,
    val notes: List<String>,
    val blockingErrors: List<String>
)

class ApkArm64Inspector(private val context: Context? = null) {

    fun inspectFromUri(uri: Uri, displayName: String): Result<ApkInspectionReport> = runCatching {
        val ctx = context ?: error("Context diperlukan untuk membaca URI SAF.")
        val tempFile = File.createTempFile("nexora_apk_probe_", ".apk", ctx.cacheDir)
        try {
            val input = ctx.contentResolver.openInputStream(uri)
                ?: error("Tidak dapat membuka stream berkas melalui Storage Access Framework.")
            input.use { src ->
                tempFile.outputStream().use { dst -> src.copyTo(dst) }
            }
            val sha256 = tempFile.inputStream().use { ChecksumVerifier.computeSha256(it) }
            val archiveMeta = readArchiveInfo(ctx, tempFile.absolutePath)
            val report = inspectZipStream(
                input = tempFile.inputStream(),
                displayName = displayName,
                sizeBytes = tempFile.length(),
                sha256 = sha256,
                headerBytes = tempFile.inputStream().use { stream ->
                    ByteArray(4).also { stream.read(it) }
                }
            )
            val pkg = archiveMeta
            val pkgMinSdk = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                pkg?.applicationInfo?.minSdkVersion
            } else null
            val pkgVersionCode = if (pkg != null) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) pkg.longVersionCode
                else @Suppress("DEPRECATION") pkg.versionCode.toLong()
            } else null

            report.copy(
                packageName = pkg?.packageName,
                versionName = pkg?.versionName,
                versionCode = pkgVersionCode,
                minSdkVersion = pkgMinSdk,
                targetSdkVersion = pkg?.applicationInfo?.targetSdkVersion,
                requestedPermissions = pkg?.requestedPermissions?.toList().orEmpty()
            )
        } finally {
            runCatching { tempFile.delete() }
        }
    }

    /**
     * Pure JVM inspection path (safe to unit-test without Robolectric/Android framework).
     */
    fun inspectZipStream(
        input: InputStream,
        displayName: String,
        sizeBytes: Long,
        sha256: String,
        headerBytes: ByteArray
    ): ApkInspectionReport {
        val isZip = headerBytes.size >= 4 &&
            headerBytes[0] == 0x50.toByte() &&
            headerBytes[1] == 0x4B.toByte() &&
            ((headerBytes[2] == 0x03.toByte() && headerBytes[3] == 0x04.toByte()) ||
                (headerBytes[2] == 0x05.toByte() && headerBytes[3] == 0x06.toByte()))

        if (!isZip) {
            return ApkInspectionReport(
                displayName = displayName,
                sizeBytes = sizeBytes,
                sha256 = sha256,
                isZipSignatureValid = false,
                hasAndroidManifest = false,
                hasResourcesArsc = false,
                dexCount = 0,
                packageName = null,
                versionName = null,
                versionCode = null,
                minSdkVersion = null,
                targetSdkVersion = null,
                requestedPermissions = emptyList(),
                declaredAbis = emptyList(),
                nativeLibraries = emptyList(),
                v1SignatureEntries = emptyList(),
                arm64Status = ApkArm64Status.INVALID_ARCHIVE,
                arm64Compliant = false,
                notes = emptyList(),
                blockingErrors = listOf(
                    "Magic bytes bukan arsip ZIP/APK valid (diharapkan PK 03 04)."
                )
            )
        }

        var hasManifest = false
        var hasResources = false
        var dexCount = 0
        val nativeLibs = mutableListOf<ApkNativeLibraryEntry>()
        val abis = linkedSetOf<String>()
        val v1Sigs = mutableListOf<String>()
        val blocking = mutableListOf<String>()
        val notes = mutableListOf<String>()

        try {
            ZipInputStream(input).use { zis ->
                var entry = zis.nextEntry
                while (entry != null) {
                    val name = entry.name
                    if (!entry.isDirectory) {
                        when {
                            name == "AndroidManifest.xml" -> hasManifest = true
                            name == "resources.arsc" -> hasResources = true
                            name.matches(Regex("^classes[0-9]*\\\\.dex$")) -> dexCount++
                            name.startsWith("lib/") && name.endsWith(".so") -> {
                                val parts = name.split("/")
                                if (parts.size >= 3) {
                                    val abi = parts[1]
                                    abis += abi
                                    val measuredSize = if (entry.size >= 0) entry.size else 0L
                                    nativeLibs += ApkNativeLibraryEntry(
                                        path = name,
                                        abi = abi,
                                        sizeBytes = measuredSize
                                    )
                                }
                            }
                            name.startsWith("META-INF/") &&
                                (name.endsWith(".RSA") || name.endsWith(".DSA") ||
                                    name.endsWith(".EC") || name.endsWith(".SF")) -> {
                                v1Sigs += name
                            }
                        }
                    }
                    zis.closeEntry()
                    entry = zis.nextEntry
                }
            }
        } catch (ex: Exception) {
            blocking += "Gagal membaca struktur ZIP APK: \${ex.message ?: "arsip rusak"}."
            return ApkInspectionReport(
                displayName = displayName,
                sizeBytes = sizeBytes,
                sha256 = sha256,
                isZipSignatureValid = true,
                hasAndroidManifest = hasManifest,
                hasResourcesArsc = hasResources,
                dexCount = dexCount,
                packageName = null,
                versionName = null,
                versionCode = null,
                minSdkVersion = null,
                targetSdkVersion = null,
                requestedPermissions = emptyList(),
                declaredAbis = abis.toList().sorted(),
                nativeLibraries = nativeLibs,
                v1SignatureEntries = v1Sigs,
                arm64Status = ApkArm64Status.INVALID_ARCHIVE,
                arm64Compliant = false,
                notes = notes,
                blockingErrors = blocking
            )
        }

        if (!hasManifest) {
            blocking += "AndroidManifest.xml tidak ditemukan di dalam arsip APK."
        }
        if (dexCount == 0) {
            notes += "Tidak ada berkas classes*.dex (mungkin resource-only atau split APK)."
        }

        val hasArm64 = abis.contains("arm64-v8a")
        val hasArm32 = abis.contains("armeabi-v7a")
        val foreignAbis = abis.filter { it != "arm64-v8a" }

        val status = when {
            !hasManifest -> ApkArm64Status.INVALID_ARCHIVE
            abis.isEmpty() -> {
                notes += "Tidak ada native library (.so); APK DEX/resource murni kompatibel dengan ARM64 & ARMv7."
                ApkArm64Status.NO_NATIVE_LIBS
            }
            hasArm64 && foreignAbis.isEmpty() -> {
                notes += "Hanya berisi native library arm64-v8a (patuh kebijakan ARM64 NEXORA)."
                ApkArm64Status.ARM64_ONLY
            }
            hasArm64 && foreignAbis.isNotEmpty() -> {
                notes += "APK multi-ABI terdeteksi (\${foreignAbis.joinToString(", ")} ikut disertakan)."
                ApkArm64Status.MULTI_ABI_WITH_ARM64
            }
            hasArm32 -> {
                notes += "APK 32-bit armeabi-v7a terdeteksi: dapat berjalan pada perangkat ARMv7, namun fitur Wine/Box64 memerlukan arm64-v8a."
                blocking += "APK tidak menyediakan lib/arm64-v8a/ (hanya ditemukan: \${foreignAbis.joinToString(", ")})."
                ApkArm64Status.INCOMPATIBLE_ABI
            }
            else -> {
                blocking += "APK tidak menyediakan lib/arm64-v8a/ (hanya ditemukan: \${foreignAbis.joinToString(", ")})."
                ApkArm64Status.INCOMPATIBLE_ABI
            }
        }

        if (v1Sigs.isEmpty()) {
            notes += "Tidak ditemukan blok tanda tangan V1 (META-INF); validasi V2/V3/V4 dilakukan oleh PackageInstaller Android."
        }

        val compliant = blocking.isEmpty() &&
            status != ApkArm64Status.INVALID_ARCHIVE &&
            status != ApkArm64Status.INCOMPATIBLE_ABI

        return ApkInspectionReport(
            displayName = displayName,
            sizeBytes = sizeBytes,
            sha256 = sha256,
            isZipSignatureValid = true,
            hasAndroidManifest = hasManifest,
            hasResourcesArsc = hasResources,
            dexCount = dexCount,
            packageName = null,
            versionName = null,
            versionCode = null,
            minSdkVersion = null,
            targetSdkVersion = null,
            requestedPermissions = emptyList(),
            declaredAbis = abis.toList().sorted(),
            nativeLibraries = nativeLibs.sortedBy { it.path },
            v1SignatureEntries = v1Sigs.sorted(),
            arm64Status = status,
            arm64Compliant = compliant,
            notes = notes,
            blockingErrors = blocking
        )
    }

    private fun readArchiveInfo(context: Context, archivePath: String): PackageInfo? {
        val pm = context.packageManager
        return runCatching {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                pm.getPackageArchiveInfo(
                    archivePath,
                    PackageManager.PackageInfoFlags.of(PackageManager.GET_PERMISSIONS.toLong())
                )
            } else {
                @Suppress("DEPRECATION")
                pm.getPackageArchiveInfo(archivePath, PackageManager.GET_PERMISSIONS)
            }
        }.getOrNull()
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/SafFileExplorerPane.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'File Explorer Compose berbasis Storage Access Framework dengan navigasi breadcrumb, pencarian, sorting, metadata, dan error recovery.',
    content: `package com.nexora.desktop.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.InsertDriveFile
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.nexora.system.files.SafEntry
import com.nexora.system.files.SafFileManager
import com.nexora.system.files.SafFileMetadata
import com.nexora.system.files.SafResult
import com.nexora.system.files.SafSortField
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private data class SafCrumb(val label: String, val uri: Uri)

@Composable
fun SafFileExplorerPane(
    safFileManager: SafFileManager,
    onInspectApk: (Uri, String) -> Unit
) {
    val scope = rememberCoroutineScope()
    val dateFmt = remember { DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm") }

    var breadcrumbs by remember { mutableStateOf<List<SafCrumb>>(emptyList()) }
    var entries by remember { mutableStateOf<List<SafEntry>>(emptyList()) }
    var selectedMetadata by remember { mutableStateOf<SafFileMetadata?>(null) }
    var searchQuery by remember { mutableStateOf("") }
    var recursiveSearch by remember { mutableStateOf(false) }
    var sortField by remember { mutableStateOf(SafSortField.NAME) }
    var sortAscending by remember { mutableStateOf(true) }
    var isLoading by remember { mutableStateOf(false) }
    var errorBanner by remember { mutableStateOf<String?>(null) }
    var isStorageError by remember { mutableStateOf(false) }

    val currentFolder = breadcrumbs.lastOrNull()

    fun formatInsufficientStorage(err: SafResult.InsufficientStorage): String {
        val base = err.reason.ifBlank { "Ruang penyimpanan tidak mencukupi untuk operasi ini." }
        return if (err.requiredBytes > 0L && err.availableBytes >= 0L) {
            "Penyimpanan tidak mencukupi: $base (butuh \${err.requiredBytes} B, tersedia \${err.availableBytes} B). Kosongkan ruang atau pilih lokasi penyimpanan lain."
        } else {
            "Penyimpanan tidak mencukupi: $base Kosongkan ruang atau pilih lokasi penyimpanan lain."
        }
    }

    fun loadFolder(folderUri: Uri) {
        isLoading = true
        errorBanner = null
        isStorageError = false
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                safFileManager.listDirectory(folderUri, sortField, sortAscending)
            }
            when (result) {
                is SafResult.Success -> entries = result.value
                is SafResult.PermissionDenied -> errorBanner = "Izin SAF ditolak: \${result.reason}"
                is SafResult.NotFound -> errorBanner = "Folder tidak ditemukan: \${result.reason}"
                is SafResult.InsufficientStorage -> {
                    isStorageError = true
                    errorBanner = formatInsufficientStorage(result)
                }
                is SafResult.IoError -> errorBanner = "Gagal membaca folder: \${result.reason}"
            }
            isLoading = false
        }
    }

    fun runSearch(query: String) {
        val root = currentFolder?.uri ?: return
        if (query.isBlank()) {
            loadFolder(root)
            return
        }
        isLoading = true
        errorBanner = null
        isStorageError = false
        scope.launch {
            val result = withContext(Dispatchers.IO) {
                if (recursiveSearch) {
                    safFileManager.searchRecursive(root, query)
                } else {
                    when (val list = safFileManager.listDirectory(root, sortField, sortAscending)) {
                        is SafResult.Success -> SafResult.Success(
                            list.value.filter { it.name.contains(query, ignoreCase = true) }
                        )
                        else -> list
                    }
                }
            }
            when (result) {
                is SafResult.Success -> entries = result.value
                is SafResult.PermissionDenied -> errorBanner = "Izin SAF dicabut: \${result.reason}"
                is SafResult.NotFound -> errorBanner = result.reason
                is SafResult.InsufficientStorage -> {
                    isStorageError = true
                    errorBanner = formatInsufficientStorage(result)
                }
                is SafResult.IoError -> errorBanner = result.reason
            }
            isLoading = false
        }
    }

    val folderPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocumentTree()
    ) { uri ->
        if (uri != null) {
            safFileManager.takePersistableReadPermission(uri)
            val label = uri.lastPathSegment?.substringAfterLast(':') ?: "Root SAF"
            breadcrumbs = listOf(SafCrumb(label, uri))
            selectedMetadata = null
            searchQuery = ""
            loadFolder(uri)
        }
    }

    LaunchedEffect(sortField, sortAscending) {
        val activeUri = currentFolder?.uri
        if (activeUri != null && searchQuery.isBlank()) {
            loadFolder(activeUri)
        }
    }

    Column(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        // Toolbar SAF & Navigasi
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            IconButton(
                enabled = breadcrumbs.size > 1,
                onClick = {
                    val parent = breadcrumbs.dropLast(1)
                    breadcrumbs = parent
                    selectedMetadata = null
                    parent.lastOrNull()?.let { loadFolder(it.uri) }
                }
            ) {
                Icon(Icons.Rounded.ArrowBack, contentDescription = "Folder sebelumnya")
            }
            FilledTonalButton(onClick = { folderPicker.launch(null) }) {
                Icon(Icons.Rounded.CreateNewFolder, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (breadcrumbs.isEmpty()) "Pilih Folder SAF" else "Ganti Folder")
            }
            Spacer(Modifier.weight(1f))
            if (currentFolder != null) {
                IconButton(onClick = { loadFolder(currentFolder.uri) }) {
                    Icon(Icons.Rounded.Refresh, contentDescription = "Muat ulang")
                }
            }
        }

        // Breadcrumb Trail
        if (breadcrumbs.isNotEmpty()) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                breadcrumbs.forEachIndexed { index, crumb ->
                    TextButton(
                        onClick = {
                            val next = breadcrumbs.take(index + 1)
                            breadcrumbs = next
                            selectedMetadata = null
                            loadFolder(crumb.uri)
                        },
                        contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                    ) {
                        Text(crumb.label, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                    if (index < breadcrumbs.lastIndex) {
                        Text("/", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }

        // Search & Sort Controls
        if (currentFolder != null) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = searchQuery,
                    onValueChange = {
                        searchQuery = it
                        runSearch(it)
                    },
                    placeholder = { Text("Cari nama file...") },
                    singleLine = true,
                    modifier = Modifier.weight(1f)
                )
                FilterChip(
                    selected = recursiveSearch,
                    onClick = {
                        recursiveSearch = !recursiveSearch
                        if (searchQuery.isNotBlank()) runSearch(searchQuery)
                    },
                    label = { Text("Subfolder") }
                )
            }

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                SafSortField.entries.forEach { field ->
                    FilterChip(
                        selected = sortField == field,
                        onClick = {
                            if (sortField == field) sortAscending = !sortAscending
                            else {
                                sortField = field
                                sortAscending = true
                            }
                        },
                        label = {
                            val dir = if (sortField == field) {
                                if (sortAscending) " ↑" else " ↓"
                            } else ""
                            Text("\${field.displayLabel}$dir")
                        }
                    )
                }
            }
        }

        // Error Recovery Banner
        errorBanner?.let { message ->
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Icon(Icons.Rounded.Warning, contentDescription = null)
                    Text(message, modifier = Modifier.weight(1f), style = MaterialTheme.typography.bodySmall)
                    TextButton(onClick = { folderPicker.launch(null) }) {
                        Text(if (isStorageError) "Pilih Lokasi Lain" else "Beri Izin Ulang")
                    }
                }
            }
        }

        if (isLoading) {
            LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
        }

        // Directory List
        LazyColumn(
            modifier = Modifier.weight(1f).fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            items(entries, key = { it.uri.toString() }) { entry ->
                Surface(
                    shape = MaterialTheme.shapes.small,
                    tonalElevation = if (selectedMetadata?.uri == entry.uri) 4.dp else 0.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable {
                            if (entry.isDirectory) {
                                breadcrumbs = breadcrumbs + SafCrumb(entry.name, entry.uri)
                                selectedMetadata = null
                                searchQuery = ""
                                loadFolder(entry.uri)
                            } else {
                                scope.launch {
                                    val meta = withContext(Dispatchers.IO) {
                                        safFileManager.readMetadata(entry.uri)
                                    }
                                    when (meta) {
                                        is SafResult.Success -> {
                                            isStorageError = false
                                            selectedMetadata = meta.value
                                        }
                                        is SafResult.PermissionDenied -> {
                                            isStorageError = false
                                            errorBanner = "Izin SAF ditolak: \${meta.reason}"
                                        }
                                        is SafResult.NotFound -> {
                                            isStorageError = false
                                            errorBanner = "File tidak ditemukan: \${meta.reason}"
                                        }
                                        is SafResult.InsufficientStorage -> {
                                            isStorageError = true
                                            errorBanner = formatInsufficientStorage(meta)
                                        }
                                        is SafResult.IoError -> {
                                            isStorageError = false
                                            errorBanner = "Gagal membaca metadata: \${meta.reason}"
                                        }
                                    }
                                }
                            }
                        }
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Icon(
                            imageVector = when {
                                entry.isDirectory -> Icons.Rounded.Folder
                                entry.isApk -> Icons.Rounded.Android
                                else -> Icons.AutoMirrored.Rounded.InsertDriveFile
                            },
                            contentDescription = null
                        )
                        Column(modifier = Modifier.weight(1f)) {
                            Text(entry.name, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                text = if (entry.isDirectory) "Folder" else "\${entry.sizeBytes} B · \${entry.mimeType ?: "unknown"}",
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        if (entry.isApk) {
                            TextButton(onClick = { onInspectApk(entry.uri, entry.name) }) {
                                Text("Inspeksi APK")
                            }
                        }
                    }
                }
            }
        }

        // File Metadata Details Inspector
        selectedMetadata?.let { meta ->
            Surface(
                tonalElevation = 2.dp,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(10.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(meta.name, style = MaterialTheme.typography.titleSmall)
                    Text(
                        "Ukuran: \${meta.sizeBytes} B · MIME: \${meta.mimeType ?: "-"} · Izin: \${if (meta.canRead) "Baca" else "Tertolak"}",
                        style = MaterialTheme.typography.labelSmall,
                        fontFamily = FontFamily.Monospace
                    )
                    if (meta.lastModifiedEpochMs > 0L) {
                        val formatted = Instant.ofEpochMilli(meta.lastModifiedEpochMs)
                            .atZone(ZoneId.systemDefault())
                            .format(dateFmt)
                        Text("Diubah: $formatted", style = MaterialTheme.typography.labelSmall)
                    }
                    if (meta.isApk) {
                        Button(onClick = { onInspectApk(meta.uri, meta.name) }) {
                            Text("Buka di APK Manager")
                        }
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'app/src/main/java/com/nexora/desktop/ui/ApkManagerPane.kt',
    module: ':app',
    language: 'kotlin',
    description:
      'APK Manager Compose: inspeksi ARM64, permission unknown sources, PackageInstaller session API dengan persetujuan user wajib, dan riwayat Room v3.',
    content: `package com.nexora.desktop.ui

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.unit.dp
import com.nexora.data.ApkInstallHistoryEntity
import com.nexora.system.apk.ApkArm64Inspector
import com.nexora.system.apk.ApkInstallStateBus
import com.nexora.system.apk.ApkInspectionReport
import com.nexora.system.apk.ApkPackageInstallerManager
import com.nexora.system.apk.InstallSessionState
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun ApkManagerPane(
    apkManager: ApkPackageInstallerManager,
    apkInspector: ApkArm64Inspector,
    history: List<ApkInstallHistoryEntity>,
    pendingApkUri: Pair<Uri, String>?,
    onClearPendingApk: () -> Unit,
    onRecordHistory: (ApkInstallHistoryEntity) -> Unit
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val installState by ApkInstallStateBus.state.collectAsState()

    var selectedUri by remember { mutableStateOf<Uri?>(null) }
    var selectedName by remember { mutableStateOf("") }
    var report by remember { mutableStateOf<ApkInspectionReport?>(null) }
    var inspectError by remember { mutableStateOf<String?>(null) }
    var isInspecting by remember { mutableStateOf(false) }
    var hasInstallPermission by remember { mutableStateOf(apkManager.canRequestPackageInstalls()) }

    fun inspectUri(uri: Uri, name: String) {
        selectedUri = uri
        selectedName = name
        inspectError = null
        report = null
        isInspecting = true
        scope.launch {
            val res = withContext(Dispatchers.IO) {
                apkInspector.inspectFromUri(uri, name)
            }
            res.onSuccess { rep ->
                report = rep
                onRecordHistory(
                    ApkInstallHistoryEntity(
                        id = "\${rep.sha256.take(12)}-\${System.currentTimeMillis()}",
                        fileName = rep.displayName,
                        packageName = rep.packageName ?: "unknown",
                        versionLabel = rep.versionName ?: "-",
                        sha256 = rep.sha256,
                        arm64Status = rep.arm64Status.name,
                        installStatus = if (rep.arm64Compliant) "INSPECTED_COMPLIANT" else "BLOCKED_POLICY",
                        statusMessage = rep.blockingErrors.firstOrNull() ?: rep.notes.firstOrNull().orEmpty(),
                        updatedAtEpochMs = System.currentTimeMillis()
                    )
                )
            }.onFailure { err ->
                inspectError = err.message ?: "Gagal memeriksa berkas APK."
            }
            isInspecting = false
        }
    }

    LaunchedEffect(pendingApkUri) {
        if (pendingApkUri != null) {
            inspectUri(pendingApkUri.first, pendingApkUri.second)
            onClearPendingApk()
        }
    }

    val apkPicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            val label = uri.lastPathSegment?.substringAfterLast('/') ?: "selected.apk"
            inspectUri(uri, label)
        }
    }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.StartActivityForResult()
    ) {
        hasInstallPermission = apkManager.canRequestPackageInstalls()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        // Permission & Consent Guarantee Card
        item {
            Surface(
                tonalElevation = 2.dp,
                shape = MaterialTheme.shapes.medium,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(
                    modifier = Modifier.padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        "PackageInstaller Resmi (Persetujuan Sistem Wajib)",
                        style = MaterialTheme.typography.titleSmall
                    )
                    Text(
                        "NEXORA selalu meneruskan STATUS_PENDING_USER_ACTION kepada dialog resmi Android dan tidak pernah melewati persetujuan instalasi pengguna.",
                        style = MaterialTheme.typography.bodySmall
                    )
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            if (hasInstallPermission) "Izin Sumber Tak Dikenal: Diberikan"
                            else "Izin Sumber Tak Dikenal: Diperlukan",
                            style = MaterialTheme.typography.labelMedium
                        )
                        if (!hasInstallPermission) {
                            TextButton(onClick = {
                                val intent = apkManager.buildUnknownSourcesSettingsIntent()
                                if (intent != null) permissionLauncher.launch(intent)
                            }) {
                                Text("Buka Setelan Izin")
                            }
                        }
                    }
                }
            }
        }

        // Picker Action
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Button(onClick = {
                    apkPicker.launch(
                        arrayOf(
                            "application/vnd.android.package-archive",
                            "application/octet-stream",
                            "*/*"
                        )
                    )
                }) {
                    Icon(Icons.Rounded.FileOpen, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text("Pilih Berkas .APK via SAF")
                }
                if (selectedUri != null) {
                    OutlinedButton(onClick = {
                        hasInstallPermission = apkManager.canRequestPackageInstalls()
                        inspectUri(selectedUri!!, selectedName)
                    }) {
                        Text("Periksa Ulang")
                    }
                }
            }
        }

        if (isInspecting) {
            item { LinearProgressIndicator(modifier = Modifier.fillMaxWidth()) }
        }

        // Inspect Error Recovery
        inspectError?.let { msg ->
            item {
                Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text("Gagal Inspeksi APK", style = MaterialTheme.typography.labelLarge)
                        Text(msg, style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
        }

        // Inspection Report
        report?.let { rep ->
            item {
                Surface(
                    tonalElevation = 1.dp,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(
                        modifier = Modifier.padding(12.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(rep.displayName, style = MaterialTheme.typography.titleSmall)
                        Text(
                            "Status ARM64: \${rep.arm64Status.name} · DEX: \${rep.dexCount} · Ukuran: \${rep.sizeBytes} B",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace
                        )
                        if (rep.packageName != null) {
                            Text(
                                "Package: \${rep.packageName} v\${rep.versionName ?: "-"} (minSdk=\${rep.minSdkVersion ?: "?"}, targetSdk=\${rep.targetSdkVersion ?: "?"})",
                                style = MaterialTheme.typography.labelSmall,
                                fontFamily = FontFamily.Monospace
                            )
                        }
                        Text(
                            "SHA-256: \${rep.sha256}",
                            style = MaterialTheme.typography.labelSmall,
                            fontFamily = FontFamily.Monospace
                        )
                        if (rep.declaredAbis.isNotEmpty()) {
                            Text(
                                "ABI Terdeteksi: \${rep.declaredAbis.joinToString(", ")}",
                                style = MaterialTheme.typography.labelSmall
                            )
                        }
                        rep.blockingErrors.forEach { err ->
                            Text("Diblokir: $err", color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall)
                        }
                        rep.notes.forEach { note ->
                            Text("- $note", style = MaterialTheme.typography.bodySmall)
                        }

                        if (rep.arm64Compliant && selectedUri != null) {
                            Button(
                                enabled = hasInstallPermission,
                                onClick = {
                                    apkManager.startInstallSession(
                                        apkUri = selectedUri!!,
                                        displayName = rep.displayName,
                                        inspector = apkInspector
                                    )
                                }
                            ) {
                                Text("Mulai Sesi PackageInstaller")
                            }
                        }
                    }
                }
            }
        }

        // Live Install Session Status & Error Recovery
        item {
            when (val st = installState) {
                is InstallSessionState.Idle -> Unit
                is InstallSessionState.Inspecting -> Text("Memeriksa pre-flight APK ARM64...")
                is InstallSessionState.Blocked -> Text(
                    "Diblokir sebelum sesi dimulai: \${st.reason}",
                    color = MaterialTheme.colorScheme.error
                )
                is InstallSessionState.CreatingSession -> Text("Membuat sesi PackageInstaller...")
                is InstallSessionState.Streaming -> Column {
                    Text("Mengirim stream APK ke PackageInstaller (\${st.bytesCopied} B)...")
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                }
                is InstallSessionState.AwaitingUserConsent -> Surface(
                    tonalElevation = 3.dp,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text("Menunggu Persetujuan Instalasi Android (Sesi #\${st.sessionId})")
                        Text(st.message, style = MaterialTheme.typography.bodySmall)
                        TextButton(onClick = { apkManager.abandonSession(st.sessionId) }) {
                            Text("Batalkan Sesi")
                        }
                    }
                }
                is InstallSessionState.Installing -> Text("Android sedang memasang paket (Sesi #\${st.sessionId})...")
                is InstallSessionState.Succeeded -> Text("Instalasi berhasil: \${st.packageName ?: "Sesi #\${st.sessionId}"}")
                is InstallSessionState.Failed -> Surface(
                    color = MaterialTheme.colorScheme.errorContainer,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.padding(10.dp)) {
                        Text("Instalasi Gagal (Kode \${st.statusCode})")
                        Text(st.message, style = MaterialTheme.typography.bodySmall)
                        Text("Pemulihan: \${st.recoveryHint}", style = MaterialTheme.typography.labelSmall)
                        TextButton(onClick = {
                            if (st.sessionId >= 0) apkManager.abandonSession(st.sessionId)
                            ApkInstallStateBus.reset()
                        }) {
                            Text("Reset Status & Coba Lagi")
                        }
                    }
                }
            }
        }

        // Persistent History from Room v3
        if (history.isNotEmpty()) {
            item {
                Text("Riwayat Inspeksi & Instalasi", style = MaterialTheme.typography.titleSmall)
            }
            items(history, key = { it.id }) { item ->
                Surface(tonalElevation = 1.dp, modifier = Modifier.fillMaxWidth()) {
                    Column(modifier = Modifier.padding(8.dp)) {
                        Text("\${item.fileName} · \${item.arm64Status}", style = MaterialTheme.typography.labelMedium)
                        Text("\${item.installStatus} · \${item.packageName}", style = MaterialTheme.typography.labelSmall)
                    }
                }
            }
        }
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/apk/ApkArm64InspectorTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JVM untuk inspeksi APK ARM64, deteksi ABI asing, arsip rusak, dan recovery hint PackageInstaller.',
    content: `package com.nexora.system.apk

import android.content.pm.PackageInstaller
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

class ApkArm64InspectorTest {
    private val inspector = ApkArm64Inspector(context = null)

    private fun buildZip(entries: Map<String, ByteArray>): ByteArray {
        val out = ByteArrayOutputStream()
        ZipOutputStream(out).use { zos ->
            entries.forEach { (name, bytes) ->
                zos.putNextEntry(ZipEntry(name))
                zos.write(bytes)
                zos.closeEntry()
            }
        }
        return out.toByteArray()
    }

    @Test
    fun acceptsArm64OnlyApk() {
        val zip = buildZip(
            mapOf(
                "AndroidManifest.xml" to byteArrayOf(1, 2, 3),
                "classes.dex" to byteArrayOf(4, 5, 6),
                "resources.arsc" to byteArrayOf(7, 8, 9),
                "lib/arm64-v8a/libnexora.so" to byteArrayOf(10, 11),
                "META-INF/CERT.RSA" to byteArrayOf(12, 13)
            )
        )
        val report = inspector.inspectZipStream(
            input = ByteArrayInputStream(zip),
            displayName = "nexora-arm64.apk",
            sizeBytes = zip.size.toLong(),
            sha256 = "a".repeat(64),
            headerBytes = zip.copyOf(4)
        )
        assertTrue(report.arm64Compliant)
        assertEquals(ApkArm64Status.ARM64_ONLY, report.arm64Status)
        assertEquals(listOf("arm64-v8a"), report.declaredAbis)
        assertEquals(1, report.dexCount)
    }

    @Test
    fun rejectsIncompatibleX86OnlyApk() {
        val zip = buildZip(
            mapOf(
                "AndroidManifest.xml" to byteArrayOf(1),
                "classes.dex" to byteArrayOf(2),
                "lib/x86_64/liblegacy.so" to byteArrayOf(3)
            )
        )
        val report = inspector.inspectZipStream(
            input = ByteArrayInputStream(zip),
            displayName = "legacy-x64.apk",
            sizeBytes = zip.size.toLong(),
            sha256 = "b".repeat(64),
            headerBytes = zip.copyOf(4)
        )
        assertFalse(report.arm64Compliant)
        assertEquals(ApkArm64Status.INCOMPATIBLE_ABI, report.arm64Status)
        assertTrue(report.blockingErrors.isNotEmpty())
    }

    @Test
    fun notesArmv7ApkRequiresArm64ForWindowsRuntime() {
        val zip = buildZip(
            mapOf(
                "AndroidManifest.xml" to byteArrayOf(1),
                "classes.dex" to byteArrayOf(2),
                "lib/armeabi-v7a/libnexora_native.so" to byteArrayOf(3)
            )
        )
        val report = inspector.inspectZipStream(
            input = ByteArrayInputStream(zip),
            displayName = "nexora-armv7.apk",
            sizeBytes = zip.size.toLong(),
            sha256 = "d".repeat(64),
            headerBytes = zip.copyOf(4)
        )
        assertFalse(report.arm64Compliant)
        assertEquals(ApkArm64Status.INCOMPATIBLE_ABI, report.arm64Status)
        assertTrue(report.notes.any { it.contains("armeabi-v7a") && it.contains("arm64-v8a") })
    }

    @Test
    fun rejectsPeExecutableWithInvalidArchive() {
        val fakeExe = byteArrayOf(0x4D, 0x5A, 0x90.toByte(), 0x00)
        val report = inspector.inspectZipStream(
            input = ByteArrayInputStream(fakeExe),
            displayName = "installer.exe",
            sizeBytes = fakeExe.size.toLong(),
            sha256 = "c".repeat(64),
            headerBytes = fakeExe
        )
        assertFalse(report.isZipSignatureValid)
        assertFalse(report.arm64Compliant)
        assertEquals(ApkArm64Status.INVALID_ARCHIVE, report.arm64Status)
    }

    @Test
    fun mapsPackageInstallerFailureCodesToRecoveryHints() {
        val hint = ApkPackageInstallerManager.mapStatusToRecoveryHint(
            PackageInstaller.STATUS_FAILURE_CONFLICT
        )
        assertTrue(hint.contains("signature") || hint.contains("tanda tangan", ignoreCase = true))
    }
}
`,
  },
  {
    path: 'core/system/src/test/java/com/nexora/system/files/SafFileSortingAndSearchTest.kt',
    module: ':core:system',
    language: 'kotlin',
    description: 'Unit test JVM untuk sorting directory-first dan deteksi ekstensi APK pada SafFileManager.',
    content: `package com.nexora.system.files

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class SafFileSortingAndSearchTest {
    @Test
    fun directoriesAlwaysPrecedesFilesAcrossSortFields() {
        val sample = listOf(
            SafSortableItem("zebra.apk", false, 5000L, 100L, "apk"),
            SafSortableItem("Downloads", true, 0L, 50L, ""),
            SafSortableItem("alpha.txt", false, 120L, 300L, "txt"),
            SafSortableItem("APKs", true, 0L, 200L, "")
        )

        val byName = SafFileManager.sortItems(sample, SafSortField.NAME, ascending = true)
        assertEquals(listOf("APKs", "Downloads", "alpha.txt", "zebra.apk"), byName.map { it.name })

        val bySizeDesc = SafFileManager.sortItems(sample, SafSortField.SIZE, ascending = false)
        assertTrue(bySizeDesc[0].isDirectory)
        assertTrue(bySizeDesc[1].isDirectory)
        assertEquals("zebra.apk", bySizeDesc[2].name)

        val byDateDesc = SafFileManager.sortItems(sample, SafSortField.DATE, ascending = false)
        assertEquals("APKs", byDateDesc[0].name)
        assertEquals("alpha.txt", byDateDesc[2].name)
    }
}
`,
  },
];
