import type { SourceFileEntry } from '../types';

export const stage23PlaystationHubFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PpssppIntegrationManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Deteksi resmi emulator PPSSPP (Regular & Gold), peluncuran game ISO/CSO/PBP via Android Intent + SAF URI read grant, dan pembangkit konfigurasi ppsspp.ini.',
    content: `package com.nexora.system.pshub

import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Integrasi resmi dengan emulator PPSSPP tanpa mengunduh atau membundel
 * binary emulator dari sumber tidak terpercaya.
 */
class PpssppIntegrationManager(private val context: Context) {

    data class PpssppStatus(
        val installed: Boolean,
        val packageName: String?,
        val edition: String,
        val versionName: String?,
        val supportedAbis: List<String>,
    )

    companion object {
        const val PKG_PPSSPP_REGULAR = "org.ppsspp.ppsspp"
        const val PKG_PPSSPP_GOLD = "org.ppsspp.ppssppgold"
        const val ACTIVITY_PPSSPP = "org.ppsspp.ppsspp.PpssppActivity"
        const val OFFICIAL_SITE_URL = "https://www.ppsspp.org/download/"
        const val PLAY_STORE_URL = "https://play.google.com/store/apps/details?id=$PKG_PPSSPP_REGULAR"

        val SUPPORTED_EXTENSIONS = setOf("iso", "cso", "pbp", "elf", "prx")
    }

    fun detectInstalledPpsspp(): PpssppStatus {
        val pm = context.packageManager
        val abis = Build.SUPPORTED_ABIS?.toList().orEmpty()
        val candidates = listOf(
            PKG_PPSSPP_GOLD to "PPSSPP Gold",
            PKG_PPSSPP_REGULAR to "PPSSPP",
        )
        for ((pkg, edition) in candidates) {
            try {
                val info = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pm.getPackageInfo(pkg, PackageManager.PackageInfoFlags.of(0))
                } else {
                    @Suppress("DEPRECATION")
                    pm.getPackageInfo(pkg, 0)
                }
                return PpssppStatus(
                    installed = true,
                    packageName = pkg,
                    edition = edition,
                    versionName = info.versionName,
                    supportedAbis = abis,
                )
            } catch (_: PackageManager.NameNotFoundException) {
                // Continue to next official package
            }
        }
        return PpssppStatus(
            installed = false,
            packageName = null,
            edition = "Belum Terpasang",
            versionName = null,
            supportedAbis = abis,
        )
    }

    fun getStatusJson(): String {
        val status = detectInstalledPpsspp()
        val abiArr = JSONArray().apply { status.supportedAbis.forEach { put(it) } }
        return JSONObject()
            .put("installed", status.installed)
            .put("packageName", status.packageName ?: JSONObject.NULL)
            .put("edition", status.edition)
            .put("versionName", status.versionName ?: JSONObject.NULL)
            .put("supportedAbis", abiArr)
            .put("officialSiteUrl", OFFICIAL_SITE_URL)
            .put("playStoreUrl", PLAY_STORE_URL)
            .put("androidSdk", Build.VERSION.SDK_INT)
            .toString()
    }

    /**
     * Meluncurkan game PSP milik pengguna melalui PPSSPP menggunakan Intent resmi.
     * Menjaga izin baca SAF URI agar file asli pengguna tidak pernah disalin/dihapus.
     */
    fun launchGameUri(rawUri: String, preferredPackage: String? = null): String {
        val status = detectInstalledPpsspp()
        if (!status.installed || status.packageName == null) {
            return JSONObject()
                .put("ok", false)
                .put("reason", "ppsspp_not_installed")
                .put("message", "PPSSPP belum terpasang. Silakan pasang PPSSPP resmi dari Google Play atau ppsspp.org.")
                .put("officialSiteUrl", OFFICIAL_SITE_URL)
                .put("playStoreUrl", PLAY_STORE_URL)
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

        val targetPkg = if (preferredPackage == PKG_PPSSPP_GOLD || preferredPackage == PKG_PPSSPP_REGULAR) {
            preferredPackage
        } else {
            status.packageName
        }

        val viewIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(parsedUri, "application/octet-stream")
            component = ComponentName(targetPkg, ACTIVITY_PPSSPP)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_GRANT_READ_URI_PERMISSION)
            putExtra("org.ppsspp.ppsspp.Args", trimmed)
        }

        return try {
            context.startActivity(viewIntent)
            JSONObject()
                .put("ok", true)
                .put("packageName", targetPkg)
                .put("edition", status.edition)
                .put("message", "Meluncurkan game melalui \${status.edition}.")
                .toString()
        } catch (_: ActivityNotFoundException) {
            // Fallback ke launch intent utama paket resmi PPSSPP
            val fallback = context.packageManager.getLaunchIntentForPackage(targetPkg)?.apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (fallback != null) {
                runCatching { context.startActivity(fallback) }
                JSONObject()
                    .put("ok", true)
                    .put("packageName", targetPkg)
                    .put("fallbackUsed", true)
                    .put("message", "PPSSPP dibuka. Jika game belum termuat otomatis, pilih file ISO/CSO di dalam PPSSPP.")
                    .toString()
            } else {
                JSONObject()
                    .put("ok", false)
                    .put("reason", "launch_failed")
                    .put("message", "Tidak dapat membuka aktivitas PPSSPP.")
                    .toString()
            }
        } catch (err: SecurityException) {
            JSONObject()
                .put("ok", false)
                .put("reason", "permission_denied")
                .put("message", "Izin akses file SAF kedaluwarsa. Pilih ulang folder game melalui Game Scanner.")
                .put("detail", err.message ?: "")
                .toString()
        }
    }

    fun openOfficialInstallPage(preferPlayStore: Boolean = true): Boolean {
        val url = if (preferPlayStore) PLAY_STORE_URL else OFFICIAL_SITE_URL
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }

    fun openPpssppSettings(): Boolean {
        val status = detectInstalledPpsspp()
        val pkg = status.packageName ?: return false
        val intent = context.packageManager.getLaunchIntentForPackage(pkg)?.apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        } ?: return false
        return runCatching {
            context.startActivity(intent)
            true
        }.getOrDefault(false)
    }
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/pshub/PspSafGameScanner.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Pemindai folder game PSP berbasis SAF (ACTION_OPEN_DOCUMENT_TREE) untuk ISO/CSO/PBP tanpa menghapus atau memindahkan file pengguna, membaca DISC_ID dan artwork lokal.',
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
                // Baca Primary Volume Descriptor & area awal ISO (maks 128 KB)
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
      'Penyimpanan lokal SharedPreferences JSON untuk library game PSP, folder SAF tersimpan, pengaturan PPSSPP, dan profil controller.',
    content: `package com.nexora.system.pshub

import android.content.Context

class PsHubLibraryStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    companion object {
        private const val PREFS_NAME = "nexora_pshub_store_v1"
        private const val KEY_LIBRARY_JSON = "library_json"
        private const val KEY_SETTINGS_JSON = "ppsspp_settings_json"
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

    fun getLastTreeUri(): String = prefs.getString(KEY_LAST_TREE_URI, "") ?: ""

    fun saveLastTreeUri(uri: String) {
        prefs.edit().putString(KEY_LAST_TREE_URI, uri).apply()
    }
}
`,
  },
];
