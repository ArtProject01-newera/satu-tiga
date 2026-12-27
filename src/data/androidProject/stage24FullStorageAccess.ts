import type { SourceFileEntry } from '../types';

export const stage24FullStorageAccessFiles: SourceFileEntry[] = [
  {
    path: 'core/system/src/main/java/com/nexora/system/files/MediaStoreManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Android MediaStore API manager for reading images, videos, audio, and Downloads (API 29+) with version-aware runtime permissions and parameterized queries.',
    content: `package com.nexora.system.files

import android.Manifest
import android.content.ContentUris
import android.content.Context
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.MediaStore
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject

/**
 * Official MediaStore reader compliant with Android 10–15+ Scoped Storage.
 * - Never requests MANAGE_EXTERNAL_STORAGE.
 * - Uses API 33+ granular READ_MEDIA_* permissions or READ_EXTERNAL_STORAGE (maxSdkVersion 32).
 * - Uses parameterized selectionArgs to prevent query injection.
 */
class MediaStoreManager(private val context: Context) {

    fun getRequiredMediaPermissions(): Array<String> =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            arrayOf(
                Manifest.permission.READ_MEDIA_IMAGES,
                Manifest.permission.READ_MEDIA_VIDEO,
                Manifest.permission.READ_MEDIA_AUDIO,
            )
        } else {
            arrayOf(Manifest.permission.READ_EXTERNAL_STORAGE)
        }

    fun hasImagePermission(): Boolean = isGranted(
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_IMAGES
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
    )

    fun hasVideoPermission(): Boolean = isGranted(
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_VIDEO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
    )

    fun hasAudioPermission(): Boolean = isGranted(
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            Manifest.permission.READ_MEDIA_AUDIO
        } else {
            Manifest.permission.READ_EXTERNAL_STORAGE
        }
    )

    fun getPermissionStatusJson(): String {
        val obj = JSONObject()
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("usesManageExternalStorage", false)
            .put("imagesGranted", hasImagePermission())
            .put("videoGranted", hasVideoPermission())
            .put("audioGranted", hasAudioPermission())
            .put("downloadsViaMediaStoreSupported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
            .put("checkedAtMs", System.currentTimeMillis())
        return obj.toString()
    }

    fun queryCategoryJson(
        category: String,
        searchQuery: String = "",
        sortBy: String = "date",
        ascending: Boolean = false,
        limit: Int = 250,
    ): String {
        val norm = category.trim().lowercase()
        val safeLimit = limit.coerceIn(1, 1000)

        val (collectionUri, requiresPerm, hasPerm) = when (norm) {
            "images", "pictures", "dcim" -> Triple(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                true,
                hasImagePermission(),
            )
            "video", "videos", "movies" -> Triple(
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                true,
                hasVideoPermission(),
            )
            "audio", "music" -> Triple(
                MediaStore.Audio.Media.EXTERNAL_CONTENT_URI,
                true,
                hasAudioPermission(),
            )
            "downloads" -> {
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
                    return errorJson(
                        errorCode = "UNSUPPORTED_OPERATION",
                        message = "MediaStore.Downloads memerlukan Android 10 (API 29) ke atas. Gunakan SAF Pilih Folder Downloads.",
                    )
                }
                Triple(MediaStore.Downloads.EXTERNAL_CONTENT_URI, false, true)
            }
            "recent" -> {
                if (!hasImagePermission() && !hasVideoPermission() && !hasAudioPermission()) {
                    return errorJson(
                        errorCode = "PERMISSION_DENIED",
                        message = "Izin media diperlukan untuk membaca file terbaru. Berikan izin atau pilih folder via SAF.",
                    )
                }
                return queryRecentMediaJson(searchQuery, safeLimit)
            }
            else -> return errorJson(
                errorCode = "UNSUPPORTED_OPERATION",
                message = "Kategori MediaStore tidak dikenali: $category",
            )
        }

        if (requiresPerm && !hasPerm) {
            return errorJson(
                errorCode = "PERMISSION_DENIED",
                message = "Izin akses media untuk kategori '$norm' belum diberikan.",
            )
        }

        return runQueryToJson(collectionUri, norm, searchQuery, sortBy, ascending, safeLimit)
    }

    fun queryDownloadsJson(
        searchQuery: String = "",
        sortBy: String = "date",
        ascending: Boolean = false,
        limit: Int = 250,
    ): String = queryCategoryJson("downloads", searchQuery, sortBy, ascending, limit)

    fun deleteMediaUriJson(uriString: String): String {
        val uri = runCatching { Uri.parse(uriString.trim()) }.getOrNull()
            ?: return errorJson("FILE_NOT_FOUND", "URI media tidak valid.")
        if (uri.scheme != "content") {
            return errorJson("PERMISSION_DENIED", "Hanya URI content:// MediaStore yang diizinkan.")
        }
        return try {
            val rows = context.contentResolver.delete(uri, null, null)
            if (rows > 0) {
                JSONObject()
                    .put("ok", true)
                    .put("deletedCount", rows)
                    .put("message", "File berhasil dihapus.")
                    .toString()
            } else {
                errorJson("FILE_NOT_FOUND", "File tidak ditemukan atau sudah dihapus.")
            }
        } catch (sec: SecurityException) {
            errorJson(
                "PERMISSION_DENIED",
                sec.message ?: "Android menolak penghapusan file ini (gunakan SAF untuk folder milik Anda).",
            )
        } catch (ex: Exception) {
            errorJson("WRITE_FAILED", ex.message ?: "Gagal menghapus file media.")
        }
    }

    private fun queryRecentMediaJson(searchQuery: String, limit: Int): String {
        val combined = mutableListOf<JSONObject>()
        val sources = mutableListOf<Pair<String, Uri>>()
        if (hasImagePermission()) sources += "pictures" to MediaStore.Images.Media.EXTERNAL_CONTENT_URI
        if (hasVideoPermission()) sources += "videos" to MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        if (hasAudioPermission()) sources += "music" to MediaStore.Audio.Media.EXTERNAL_CONTENT_URI
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            sources += "downloads" to MediaStore.Downloads.EXTERNAL_CONTENT_URI
        }

        val perSourceLimit = (limit / sources.size.coerceAtLeast(1)).coerceAtLeast(15)
        for ((cat, uri) in sources) {
            val resultObj = JSONObject(runQueryToJson(uri, cat, searchQuery, "date", false, perSourceLimit))
            if (resultObj.optBoolean("ok")) {
                val arr = resultObj.optJSONArray("entries") ?: JSONArray()
                for (i in 0 until arr.length()) {
                    arr.optJSONObject(i)?.let { combined += it }
                }
            }
        }
        combined.sortByDescending { it.optLong("lastModifiedMs", 0L) }
        val entries = JSONArray()
        for (item in combined.take(limit)) entries.put(item)
        return JSONObject()
            .put("ok", true)
            .put("source", "mediastore")
            .put("category", "recent")
            .put("checkedAtMs", System.currentTimeMillis())
            .put("entries", entries)
            .toString()
    }

    private fun runQueryToJson(
        collectionUri: Uri,
        category: String,
        searchQuery: String,
        sortBy: String,
        ascending: Boolean,
        limit: Int,
    ): String {
        val hasRelPath = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
        val projection = buildList {
            add(MediaStore.MediaColumns._ID)
            add(MediaStore.MediaColumns.DISPLAY_NAME)
            add(MediaStore.MediaColumns.MIME_TYPE)
            add(MediaStore.MediaColumns.SIZE)
            add(MediaStore.MediaColumns.DATE_MODIFIED)
            if (hasRelPath) add(MediaStore.MediaColumns.RELATIVE_PATH)
        }.toTypedArray()

        val q = searchQuery.trim()
        val selection = buildSelection(q, category, hasRelPath)
        val selectionArgs = buildSelectionArgs(q, category, hasRelPath)
        val sortColumn = when (sortBy.lowercase()) {
            "name" -> MediaStore.MediaColumns.DISPLAY_NAME
            "size" -> MediaStore.MediaColumns.SIZE
            "type" -> MediaStore.MediaColumns.MIME_TYPE
            else -> MediaStore.MediaColumns.DATE_MODIFIED
        }
        val sortOrder = "$sortColumn \${if (ascending) "ASC" else "DESC"}"

        val entries = JSONArray()
        return try {
            context.contentResolver.query(
                collectionUri,
                projection,
                selection,
                selectionArgs,
                sortOrder,
            )?.use { cursor ->
                val idIdx = cursor.getColumnIndexOrThrow(MediaStore.MediaColumns._ID)
                val nameIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME)
                val mimeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.MIME_TYPE)
                val sizeIdx = cursor.getColumnIndex(MediaStore.MediaColumns.SIZE)
                val modIdx = cursor.getColumnIndex(MediaStore.MediaColumns.DATE_MODIFIED)
                val relIdx = if (hasRelPath) cursor.getColumnIndex(MediaStore.MediaColumns.RELATIVE_PATH) else -1

                var count = 0
                while (cursor.moveToNext() && count < limit) {
                    val id = cursor.getLong(idIdx)
                    val itemUri = ContentUris.withAppendedId(collectionUri, id)
                    val displayName = if (nameIdx >= 0) cursor.getString(nameIdx) ?: "file_$id" else "file_$id"
                    val mimeType = if (mimeIdx >= 0) cursor.getString(mimeIdx) ?: "application/octet-stream" else "application/octet-stream"
                    val sizeBytes = if (sizeIdx >= 0) cursor.getLong(sizeIdx).coerceAtLeast(0L) else 0L
                    val modifiedSec = if (modIdx >= 0) cursor.getLong(modIdx).coerceAtLeast(0L) else 0L
                    val relativePath = if (relIdx >= 0) cursor.getString(relIdx) ?: "" else ""

                    entries.put(
                        JSONObject()
                            .put("uri", itemUri.toString())
                            .put("name", displayName)
                            .put("isDirectory", false)
                            .put("sizeBytes", sizeBytes)
                            .put("mimeType", mimeType)
                            .put("lastModifiedMs", modifiedSec * 1000L)
                            .put("relativePath", relativePath)
                            .put("category", category)
                            .put("source", "mediastore")
                            .put("canRead", true)
                            .put("canWrite", false)
                    )
                    count++
                }
            }
            JSONObject()
                .put("ok", true)
                .put("source", "mediastore")
                .put("category", category)
                .put("checkedAtMs", System.currentTimeMillis())
                .put("entries", entries)
                .toString()
        } catch (sec: SecurityException) {
            errorJson("PERMISSION_DENIED", sec.message ?: "Izin membaca MediaStore ditolak oleh Android.")
        } catch (ex: Exception) {
            errorJson("READ_FAILED", ex.message ?: "Gagal membaca daftar MediaStore.")
        }
    }

    private fun buildSelection(query: String, category: String, hasRelPath: Boolean): String? {
        val clauses = mutableListOf<String>()
        if (query.isNotEmpty()) {
            clauses += "\${MediaStore.MediaColumns.DISPLAY_NAME} LIKE ?"
        }
        if (category == "dcim" && hasRelPath) {
            clauses += "\${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?"
        }
        return if (clauses.isEmpty()) null else clauses.joinToString(" AND ")
    }

    private fun buildSelectionArgs(query: String, category: String, hasRelPath: Boolean): Array<String>? {
        val args = mutableListOf<String>()
        if (query.isNotEmpty()) args += "%$query%"
        if (category == "dcim" && hasRelPath) args += "DCIM%"
        return if (args.isEmpty()) null else args.toTypedArray()
    }

    private fun isGranted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED

    private fun errorJson(errorCode: String, message: String): String =
        JSONObject()
            .put("ok", false)
            .put("errorCode", errorCode)
            .put("message", message)
            .put("checkedAtMs", System.currentTimeMillis())
            .put("entries", JSONArray())
            .toString()
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/files/AppPrivateStorageManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Safely confined manager for NEXORA internal app storage (filesDir, cacheDir, config, tmp) with canonical path containment checks.',
    content: `package com.nexora.system.files

import android.content.Context
import android.os.StatFs
import android.webkit.MimeTypeMap
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Manages NEXORA's own private storage ONLY (filesDir, cacheDir, config, tmp).
 * Never touches shared external storage paths and enforces strict canonical containment.
 */
class AppPrivateStorageManager(private val context: Context) {

    enum class PrivateArea(val id: String, val label: String) {
        FILES("files", "App Files"),
        CACHE("cache", "App Cache"),
        CONFIG("config", "App Config"),
        TEMP("tmp", "Temporary Files"),
        ;

        companion object {
            fun fromId(raw: String): PrivateArea =
                entries.firstOrNull { it.id.equals(raw.trim(), ignoreCase = true) } ?: FILES
        }
    }

    private fun resolveAreaRoot(area: PrivateArea): File {
        val dir = when (area) {
            PrivateArea.FILES -> context.filesDir
            PrivateArea.CACHE -> context.cacheDir
            PrivateArea.CONFIG -> File(context.filesDir, "config")
            PrivateArea.TEMP -> File(context.cacheDir, "tmp")
        }
        if (!dir.exists()) dir.mkdirs()
        return dir
    }

    private fun resolveConfinedChild(root: File, relativePath: String): File? {
        val clean = relativePath.trim().replace('\\\\', '/').trimStart('/')
        if (clean.isEmpty()) return root
        if (clean.contains('\\u0000')) return null
        val segments = clean.split('/').filter { it.isNotEmpty() }
        if (segments.any { it == "." || it == ".." }) return null

        val rootCanonical = runCatching { root.canonicalPath }.getOrNull() ?: return null
        val target = File(root, segments.joinToString("/"))
        val targetCanonical = runCatching { target.canonicalPath }.getOrNull() ?: return null
        val inside = targetCanonical == rootCanonical || targetCanonical.startsWith(rootCanonical + File.separator)
        return if (inside) target else null
    }

    private fun sanitizeName(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed == "." || trimmed == "..") return null
        if (trimmed.any { it == '/' || it == '\\\\' || it == '\\u0000' || it.code < 32 }) return null
        return trimmed.take(160)
    }

    fun listEntriesJson(
        areaId: String,
        subPath: String = "",
        searchQuery: String = "",
        sortBy: String = "name",
        ascending: Boolean = true,
    ): String {
        val area = PrivateArea.fromId(areaId)
        val root = resolveAreaRoot(area)
        val targetDir = resolveConfinedChild(root, subPath)
            ?: return errorJson("PERMISSION_DENIED", "Path berada di luar ruang penyimpanan privat aplikasi.")

        if (!targetDir.exists()) {
            return errorJson("FOLDER_UNAVAILABLE", "Folder privat tidak ditemukan atau telah dihapus.")
        }
        if (!targetDir.isDirectory) {
            return errorJson("UNSUPPORTED_OPERATION", "Target bukan sebuah direktori.")
        }

        val query = searchQuery.trim().lowercase()
        val children = try {
            targetDir.listFiles().orEmpty()
        } catch (sec: SecurityException) {
            return errorJson("PERMISSION_DENIED", sec.message ?: "Akses folder privat ditolak.")
        }

        val filtered = children.filter { file ->
            query.isEmpty() || file.name.lowercase().contains(query)
        }

        val comparator = when (sortBy.lowercase()) {
            "size" -> compareBy<File> { !it.isDirectory }.thenBy { it.length() }
            "date" -> compareBy<File> { !it.isDirectory }.thenBy { it.lastModified() }
            "type" -> compareBy<File> { !it.isDirectory }.thenBy { it.extension.lowercase() }
            else -> compareBy<File> { !it.isDirectory }.thenBy { it.name.lowercase() }
        }
        val sorted = if (ascending) filtered.sortedWith(comparator) else filtered.sortedWith(comparator.reversed())

        val rootCanonical = root.canonicalPath
        val entries = JSONArray()
        for (item in sorted) {
            val rel = runCatching {
                item.canonicalPath.removePrefix(rootCanonical).trimStart(File.separatorChar).replace(File.separatorChar, '/')
            }.getOrDefault(item.name)
            val ext = item.extension.lowercase()
            val mime = if (item.isDirectory) {
                "vnd.android.document/directory"
            } else {
                MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
            }
            entries.put(
                JSONObject()
                    .put("uri", "nexora-private://\${area.id}/$rel")
                    .put("relativePath", rel)
                    .put("name", item.name)
                    .put("isDirectory", item.isDirectory)
                    .put("sizeBytes", if (item.isDirectory) 0L else item.length().coerceAtLeast(0L))
                    .put("mimeType", mime)
                    .put("lastModifiedMs", item.lastModified().coerceAtLeast(0L))
                    .put("source", "app_private")
                    .put("canRead", item.canRead())
                    .put("canWrite", item.canWrite())
            )
        }

        return JSONObject()
            .put("ok", true)
            .put("source", "app_private")
            .put("area", area.id)
            .put("label", area.label)
            .put("subPath", subPath.trim().trimStart('/'))
            .put("checkedAtMs", System.currentTimeMillis())
            .put("entries", entries)
            .toString()
    }

    fun createFolderJson(areaId: String, subPath: String, rawName: String): String {
        val name = sanitizeName(rawName)
            ?: return errorJson("INVALID_NAME", "Nama folder mengandung karakter terlarang.")
        val area = PrivateArea.fromId(areaId)
        val root = resolveAreaRoot(area)
        val parent = resolveConfinedChild(root, subPath)
            ?: return errorJson("PERMISSION_DENIED", "Folder tujuan berada di luar penyimpanan privat.")
        if (getAvailableBytes(root) < 64L * 1024L) {
            return errorJson("STORAGE_FULL", "Ruang penyimpanan internal perangkat penuh.")
        }
        val dest = File(parent, name)
        if (dest.exists()) {
            return errorJson("WRITE_FAILED", "Folder '$name' sudah ada.")
        }
        return if (dest.mkdir()) {
            JSONObject().put("ok", true).put("name", name).put("message", "Folder berhasil dibuat.").toString()
        } else {
            errorJson("WRITE_FAILED", "Gagal membuat folder privat '$name'.")
        }
    }

    fun deleteEntryJson(areaId: String, relativePath: String): String {
        val area = PrivateArea.fromId(areaId)
        val root = resolveAreaRoot(area)
        val target = resolveConfinedChild(root, relativePath)
            ?: return errorJson("PERMISSION_DENIED", "Target berada di luar penyimpanan privat.")
        if (target.canonicalPath == root.canonicalPath) {
            return errorJson("UNSUPPORTED_OPERATION", "Direktori root privat tidak boleh dihapus.")
        }
        if (!target.exists()) {
            return errorJson("FILE_NOT_FOUND", "File atau folder tidak ditemukan.")
        }
        val ok = target.deleteRecursively()
        return if (ok) {
            JSONObject().put("ok", true).put("message", "Item berhasil dihapus.").toString()
        } else {
            errorJson("WRITE_FAILED", "Gagal menghapus item dari penyimpanan privat.")
        }
    }

    fun clearCacheJson(): String {
        val cacheDir = resolveAreaRoot(PrivateArea.CACHE)
        var freed = 0L
        cacheDir.listFiles().orEmpty().forEach { child ->
            freed += directorySizeBytes(child)
            child.deleteRecursively()
        }
        return JSONObject()
            .put("ok", true)
            .put("freedBytes", freed)
            .put("message", "Cache internal berhasil dibersihkan.")
            .toString()
    }

    fun getUsageJson(): String {
        val stats = runCatching { StatFs(context.filesDir.absolutePath) }.getOrNull()
        val total = stats?.totalBytes ?: 0L
        val available = stats?.availableBytes ?: 0L
        val used = (total - available).coerceAtLeast(0L)
        return JSONObject()
            .put("totalBytes", total)
            .put("availableBytes", available)
            .put("usedBytes", used)
            .put("appFilesBytes", directorySizeBytes(resolveAreaRoot(PrivateArea.FILES)))
            .put("appCacheBytes", directorySizeBytes(resolveAreaRoot(PrivateArea.CACHE)))
            .put("appConfigBytes", directorySizeBytes(resolveAreaRoot(PrivateArea.CONFIG)))
            .put("appTempBytes", directorySizeBytes(resolveAreaRoot(PrivateArea.TEMP)))
            .put("checkedAtMs", System.currentTimeMillis())
            .toString()
    }

    private fun getAvailableBytes(dir: File): Long =
        runCatching { StatFs(dir.absolutePath).availableBytes }.getOrDefault(0L)

    private fun directorySizeBytes(file: File): Long {
        if (!file.exists()) return 0L
        if (file.isFile) return file.length().coerceAtLeast(0L)
        return file.listFiles().orEmpty().sumOf { directorySizeBytes(it) }
    }

    private fun errorJson(errorCode: String, message: String): String =
        JSONObject()
            .put("ok", false)
            .put("errorCode", errorCode)
            .put("message", message)
            .put("entries", JSONArray())
            .toString()
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/files/StorageLocationsRepository.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Reports real accessible Android storage locations across SAF, MediaStore, and App Private Storage without promising restricted Android/data or Android/obb access.',
    content: `package com.nexora.system.files

import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import androidx.documentfile.provider.DocumentFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * Single source of truth for accessible storage locations on Android 10–15+.
 * - Supports optional user-enabled All Files Access (MANAGE_EXTERNAL_STORAGE) opened from Android Settings.
 * - Keeps SAF, MediaStore, and App Private Storage working seamlessly when All Files Access is off.
 */
class StorageLocationsRepository(
    private val context: Context,
    private val safFileManager: SafFileManager,
    private val mediaStoreManager: MediaStoreManager,
    private val appPrivateStorageManager: AppPrivateStorageManager,
    private val allFilesStorageManager: AllFilesStorageManager? = null,
) {

    private data class FolderSnapshot(
        val uri: String,
        val name: String,
        val isDirectory: Boolean,
        val isDownloads: Boolean,
        val accessible: Boolean,
        val canRead: Boolean,
        val canWrite: Boolean,
        val persisted: Boolean,
        val errorReason: String?,
    )

    private fun readPersistedSnapshots(): List<FolderSnapshot> =
        safFileManager.listPersistedReadUris().map { uri -> buildSnapshot(uri) }

    private fun buildSnapshot(uri: Uri): FolderSnapshot {
        val uriStr = uri.toString()
        val canRead = safFileManager.hasPersistedReadPermission(uri)
        val canWrite = safFileManager.hasPersistedWritePermission(uri)
        val doc = runCatching { DocumentFile.fromTreeUri(context, uri) }.getOrNull()
        val exists = doc?.exists() == true
        val readable = canRead && exists && doc?.canRead() == true
        val name = doc?.name?.takeIf { it.isNotBlank() }
            ?: Uri.decode(uri.lastPathSegment ?: uriStr).substringAfterLast(':').substringAfterLast('/').ifBlank { "Folder SAF" }
        val isDownloads = name.equals("Download", true) ||
            name.equals("Downloads", true) ||
            uriStr.contains("downloads.documents", true) ||
            uriStr.contains("primary%3ADownload", true) ||
            uriStr.contains("primary:Download", true)
        val errReason = when {
            !canRead -> "Izin URI persisten dicabut atau kedaluwarsa."
            doc == null || !exists -> "Folder tidak lagi tersedia atau dipindahkan."
            !readable -> "Android menolak pembacaan folder ini."
            else -> null
        }
        return FolderSnapshot(
            uri = uriStr,
            name = name,
            isDirectory = doc?.isDirectory ?: true,
            isDownloads = isDownloads,
            accessible = readable,
            canRead = readable,
            canWrite = readable && canWrite && (doc?.canWrite() == true),
            persisted = true,
            errorReason = errReason,
        )
    }

    fun getLocationsJson(): String {
        val checkedAt = System.currentTimeMillis()
        val persisted = readPersistedSnapshots()
        val locations = JSONArray()

        fun findSafMatch(predicate: (FolderSnapshot) -> Boolean): FolderSnapshot? =
            persisted.firstOrNull { predicate(it) }

        val downloadsSaf = findSafMatch { it.isDownloads || it.name.equals("Download", true) || it.name.equals("Downloads", true) }
        val documentsSaf = findSafMatch { it.name.equals("Documents", true) || it.uri.contains("Documents", true) }
        val internalSaf = findSafMatch { it.uri.endsWith("primary%3A") || it.uri.endsWith("primary:") }
        val androidMediaSaf = findSafMatch { it.uri.contains("Android%2Fmedia", true) || it.uri.contains("Android/media", true) }

        val allFilesGranted = allFilesStorageManager?.hasAllFilesAccess() == true

        locations.put(
            JSONObject()
                .put("id", "internal")
                .put("label", "Internal Storage")
                .put("backend", if (allFilesGranted) "all_files" else "saf")
                .put("accessible", allFilesGranted || internalSaf?.accessible == true)
                .put("requiresPermission", !allFilesGranted && internalSaf?.accessible != true)
                .put("relativePath", "")
                .put("uri", internalSaf?.uri ?: "")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    internalSaf?.accessible == true -> "Terhubung via SAF"
                    else -> "Aktifkan Akses semua file di Pengaturan atau pilih via SAF"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "downloads")
                .put("label", "Downloads")
                .put("backend", when {
                    allFilesGranted -> "all_files"
                    downloadsSaf?.accessible == true -> "saf"
                    else -> "mediastore"
                })
                .put("accessible", allFilesGranted || downloadsSaf?.accessible == true || Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q)
                .put("requiresPermission", false)
                .put("relativePath", "Download")
                .put("uri", downloadsSaf?.uri ?: "")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    downloadsSaf?.accessible == true -> "SAF permanen aktif"
                    Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q -> "Tersedia via MediaStore Downloads"
                    else -> "Pilih folder Downloads via SAF"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "documents")
                .put("label", "Documents")
                .put("backend", if (allFilesGranted) "all_files" else "saf")
                .put("accessible", allFilesGranted || documentsSaf?.accessible == true)
                .put("requiresPermission", !allFilesGranted && documentsSaf?.accessible != true)
                .put("relativePath", "Documents")
                .put("uri", documentsSaf?.uri ?: "")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    documentsSaf?.accessible == true -> "Terhubung via SAF"
                    else -> "Aktifkan Akses semua file atau pilih via SAF"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "pictures")
                .put("label", "Pictures")
                .put("backend", if (allFilesGranted) "all_files" else "mediastore")
                .put("accessible", allFilesGranted || mediaStoreManager.hasImagePermission())
                .put("requiresPermission", !allFilesGranted && !mediaStoreManager.hasImagePermission())
                .put("relativePath", "Pictures")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    mediaStoreManager.hasImagePermission() -> "Akses MediaStore aktif"
                    else -> "Izin Baca Gambar diperlukan"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "movies")
                .put("label", "Movies / Videos")
                .put("backend", if (allFilesGranted) "all_files" else "mediastore")
                .put("accessible", allFilesGranted || mediaStoreManager.hasVideoPermission())
                .put("requiresPermission", !allFilesGranted && !mediaStoreManager.hasVideoPermission())
                .put("relativePath", "Movies")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    mediaStoreManager.hasVideoPermission() -> "Akses MediaStore aktif"
                    else -> "Izin Baca Video diperlukan"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "music")
                .put("label", "Music / Audio")
                .put("backend", if (allFilesGranted) "all_files" else "mediastore")
                .put("accessible", allFilesGranted || mediaStoreManager.hasAudioPermission())
                .put("requiresPermission", !allFilesGranted && !mediaStoreManager.hasAudioPermission())
                .put("relativePath", "Music")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    mediaStoreManager.hasAudioPermission() -> "Akses MediaStore aktif"
                    else -> "Izin Baca Audio diperlukan"
                })
        )

        locations.put(
            JSONObject()
                .put("id", "dcim")
                .put("label", "DCIM")
                .put("backend", if (allFilesGranted) "all_files" else "mediastore")
                .put("accessible", allFilesGranted || mediaStoreManager.hasImagePermission())
                .put("requiresPermission", !allFilesGranted && !mediaStoreManager.hasImagePermission())
                .put("relativePath", "DCIM")
                .put("statusNote", when {
                    allFilesGranted -> "Akses semua file aktif"
                    mediaStoreManager.hasImagePermission() -> "Foto kamera via MediaStore"
                    else -> "Izin Baca Gambar diperlukan"
                })
        )

        val androidMediaReadable = allFilesGranted || androidMediaSaf?.accessible == true || canReadAndroidMediaAppDir()
        if (androidMediaReadable) {
            locations.put(
                JSONObject()
                    .put("id", "android_media")
                    .put("label", "Android/media")
                    .put("backend", when {
                        allFilesGranted -> "all_files"
                        androidMediaSaf?.accessible == true -> "saf"
                        else -> "app_private"
                    })
                    .put("accessible", true)
                    .put("requiresPermission", false)
                    .put("relativePath", "Android/media")
                    .put("uri", androidMediaSaf?.uri ?: "")
                    .put("statusNote", when {
                        allFilesGranted -> "Akses semua file aktif"
                        androidMediaSaf?.accessible == true -> "Diizinkan via SAF"
                        else -> "Folder media milik NEXORA saja"
                    })
            )
        }

        locations.put(
            JSONObject()
                .put("id", "app_storage")
                .put("label", "App Storage")
                .put("backend", "app_private")
                .put("accessible", true)
                .put("requiresPermission", false)
                .put("statusNote", "filesDir, cacheDir, config & tmp")
        )

        val userFolders = JSONArray()
        for (folder in persisted) {
            userFolders.put(
                JSONObject()
                    .put("uri", folder.uri)
                    .put("name", folder.name)
                    .put("isDownloads", folder.isDownloads)
                    .put("accessible", folder.accessible)
                    .put("canRead", folder.canRead)
                    .put("canWrite", folder.canWrite)
                    .put("persisted", folder.persisted)
                    .put("errorCode", if (folder.accessible) "" else "URI_EXPIRED")
                    .put("errorReason", folder.errorReason ?: "")
            )
        }

        val restricted = JSONArray()
            .put(JSONObject().put("path", "Android/data").put("reason", "Dibatasi oleh Android 11+ Scoped Storage tanpa izin khusus."))
            .put(JSONObject().put("path", "Android/obb").put("reason", "Dibatasi oleh Android 11+ Scoped Storage tanpa izin khusus."))

        val allFilesStatusJson = allFilesStorageManager?.getStatusJson()
            ?: """{"supported":true,"granted":false,"apiLevel":\${Build.VERSION.SDK_INT},"rootPath":"","canOpenSettings":false,"message":"AllFilesStorageManager belum terhubung."}"""

        return JSONObject()
            .put("ok", true)
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("usesManageExternalStorage", true)
            .put("allFilesAccess", JSONObject(allFilesStatusJson))
            .put("checkedAtMs", checkedAt)
            .put("locations", locations)
            .put("userFolders", userFolders)
            .put("restrictedPaths", restricted)
            .put("usage", JSONObject(allFilesStorageManager?.getUsageJson() ?: appPrivateStorageManager.getUsageJson()))
            .toString()
    }

    fun getDetailedPermissionsJson(): String {
        val checkedAt = System.currentTimeMillis()
        val persisted = readPersistedSnapshots()
        val foldersArr = JSONArray()
        for (folder in persisted) {
            foldersArr.put(
                JSONObject()
                    .put("uri", folder.uri)
                    .put("name", folder.name)
                    .put("isDirectory", folder.isDirectory)
                    .put("isDownloads", folder.isDownloads)
                    .put("accessible", folder.accessible)
                    .put("canRead", folder.canRead)
                    .put("canWrite", folder.canWrite)
                    .put("persisted", folder.persisted)
                    .put("lastCheckedAtMs", checkedAt)
                    .put("accessStatus", when {
                        !folder.accessible -> "revoked"
                        folder.canRead && folder.canWrite -> "read_write"
                        folder.canRead -> "read_only"
                        else -> "denied"
                    })
                    .put("errorCode", if (folder.accessible) "" else "URI_EXPIRED")
                    .put("errorReason", folder.errorReason ?: "")
            )
        }
        val allFilesStatusJson = allFilesStorageManager?.getStatusJson()
            ?: """{"supported":true,"granted":false,"apiLevel":\${Build.VERSION.SDK_INT},"rootPath":"","canOpenSettings":false,"message":"AllFilesStorageManager belum terhubung."}"""

        return JSONObject()
            .put("ok", true)
            .put("sdkInt", Build.VERSION.SDK_INT)
            .put("lastCheckedAtMs", checkedAt)
            .put("usesManageExternalStorage", true)
            .put("allFilesAccess", JSONObject(allFilesStatusJson))
            .put("mediaStore", JSONObject(mediaStoreManager.getPermissionStatusJson()))
            .put("folders", foldersArr)
            .toString()
    }

    private fun canReadAndroidMediaAppDir(): Boolean = runCatching {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            context.externalMediaDirs.any { dir: File? -> dir != null && dir.exists() && dir.canRead() }
        } else {
            false
        }
    }.getOrDefault(false)

    @Suppress("unused")
    private fun isEmulatedPrimaryMounted(): Boolean =
        Environment.getExternalStorageState() == Environment.MEDIA_MOUNTED
}
`,
  },
  {
    path: 'core/system/src/main/java/com/nexora/system/files/AllFilesStorageManager.kt',
    module: ':core:system',
    language: 'kotlin',
    description:
      'Manages user-enabled Android 11+ All Files Access (MANAGE_EXTERNAL_STORAGE) via Settings and safely lists/reads/manages device storage files with canonical path confinement.',
    content: `package com.nexora.system.files

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import android.webkit.MimeTypeMap
import androidx.core.content.ContextCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.util.Locale

/**
 * Provides full device file browsing when the user explicitly enables
 * "Akses semua file" (MANAGE_EXTERNAL_STORAGE) in Android Settings.
 * All file paths are strictly confined via canonicalPath inside external storage root.
 */
class AllFilesStorageManager(private val context: Context) {

    fun hasAllFilesAccess(): Boolean =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            runCatching { Environment.isExternalStorageManager() }.getOrDefault(false)
        } else {
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.READ_EXTERNAL_STORAGE
            ) == PackageManager.PERMISSION_GRANTED
        }

    fun getStorageRoot(): File = Environment.getExternalStorageDirectory()

    fun getStatusJson(): String {
        val granted = hasAllFilesAccess()
        val rootPath = runCatching { getStorageRoot().absolutePath }.getOrDefault("")
        val message = when {
            granted -> "Akses semua file aktif. NEXORA dapat membaca seluruh file penyimpanan internal perangkat."
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ->
                "Aktifkan 'Akses semua file' untuk NEXORA di Pengaturan Android agar seluruh folder HP dapat dilihat di File Manager."
            else ->
                "Berikan izin akses penyimpanan agar NEXORA dapat membaca file perangkat."
        }
        return JSONObject()
            .put("supported", true)
            .put("granted", granted)
            .put("apiLevel", Build.VERSION.SDK_INT)
            .put("rootPath", rootPath)
            .put("canOpenSettings", Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            .put("message", message)
            .toString()
    }

    fun openAllFilesAccessSettings(hostContext: Context = context): Boolean {
        val packageUri = Uri.parse("package:\${hostContext.packageName}")
        val candidates = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            listOf(
                Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, packageUri),
                Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION),
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri),
            )
        } else {
            listOf(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri))
        }
        for (intent in candidates) {
            if (hostContext !is Activity) {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            val started = runCatching {
                hostContext.startActivity(intent)
                true
            }.getOrDefault(false)
            if (started) return true
        }
        return false
    }

    private fun resolveSafeChild(relativePath: String): File? = runCatching {
        val root = getStorageRoot().canonicalFile
        val normalized = relativePath
            .replace('\\\\', '/')
            .trim()
            .trimStart('/')
        if (normalized.contains('\\u0000')) return@runCatching null
        if (normalized.isEmpty()) return@runCatching root
        val candidate = File(root, normalized).canonicalFile
        if (candidate.path == root.path || candidate.path.startsWith(root.path + File.separator)) {
            candidate
        } else {
            null
        }
    }.getOrNull()

    private fun toRelativePath(file: File): String {
        val rootPath = getStorageRoot().canonicalPath
        val targetPath = file.canonicalPath
        return when {
            targetPath == rootPath -> ""
            targetPath.startsWith(rootPath + File.separator) ->
                targetPath.removePrefix(rootPath + File.separator).replace(File.separatorChar, '/')
            else -> ""
        }
    }

    private fun sanitizeName(raw: String): String? {
        val trimmed = raw.trim()
        if (trimmed.isEmpty() || trimmed == "." || trimmed == "..") return null
        if (trimmed.contains('/') || trimmed.contains('\\\\') || trimmed.contains('\\u0000')) return null
        return trimmed
    }

    fun listDirectoryJson(
        relativePath: String = "",
        query: String = "",
        sortBy: String = "name",
        ascending: Boolean = true,
    ): String {
        if (!hasAllFilesAccess()) {
            return errorJson(
                "PERMISSION_DENIED",
                "Akses semua file belum diaktifkan. Aktifkan NEXORA di Pengaturan → Akses semua file."
            )
        }
        val target = resolveSafeChild(relativePath)
            ?: return errorJson("PERMISSION_DENIED", "Path penyimpanan tidak valid atau berada di luar ruang penyimpanan.")
        if (!target.exists()) {
            return errorJson("FOLDER_UNAVAILABLE", "Folder tidak ditemukan: $relativePath")
        }
        if (!target.isDirectory) {
            return errorJson("FOLDER_UNAVAILABLE", "Path yang dipilih bukan folder: $relativePath")
        }
        val rawChildren = runCatching { target.listFiles() }.getOrNull()
            ?: return errorJson(
                "PERMISSION_DENIED",
                "Sistem Android menolak pembacaan folder ini (misalnya Android/data atau Android/obb)."
            )
        val needle = query.trim().lowercase(Locale.ROOT)
        val filtered = rawChildren.filter { file ->
            needle.isEmpty() || file.name.lowercase(Locale.ROOT).contains(needle)
        }
        val sorted = when (sortBy.lowercase(Locale.ROOT)) {
            "size" -> filtered.sortedWith(
                compareByDescending<File> { it.isDirectory }.thenBy { if (ascending) it.length() else -it.length() }
            )
            "date", "modified" -> filtered.sortedWith(
                compareByDescending<File> { it.isDirectory }.thenBy { if (ascending) it.lastModified() else -it.lastModified() }
            )
            else -> filtered.sortedWith(
                compareByDescending<File> { it.isDirectory }.thenBy {
                    val key = it.name.lowercase(Locale.ROOT)
                    if (ascending) key else ""
                }
            ).let { list ->
                if (!ascending && sortBy.equals("name", ignoreCase = true)) {
                    val dirs = list.filter { it.isDirectory }.sortedByDescending { it.name.lowercase(Locale.ROOT) }
                    val files = list.filter { !it.isDirectory }.sortedByDescending { it.name.lowercase(Locale.ROOT) }
                    dirs + files
                } else {
                    list
                }
            }
        }
        val arr = JSONArray()
        for (file in sorted) {
            val rel = runCatching { toRelativePath(file) }.getOrDefault(file.name)
            val ext = if (file.isDirectory) "" else file.extension.lowercase(Locale.ROOT)
            val mime = if (file.isDirectory) {
                "vnd.android.document/directory"
            } else {
                MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream"
            }
            arr.put(
                JSONObject()
                    .put("id", "device:$rel")
                    .put("name", file.name)
                    .put("relativePath", rel)
                    .put("path", file.absolutePath)
                    .put("isDirectory", file.isDirectory)
                    .put("sizeBytes", if (file.isDirectory) 0L else file.length())
                    .put("lastModified", file.lastModified())
                    .put("extension", ext)
                    .put("mimeType", mime)
                    .put("source", "all_files")
                    .put("isReadable", file.canRead())
                    .put("isWritable", file.canWrite())
            )
        }
        val curRel = runCatching { toRelativePath(target) }.getOrDefault("")
        val parentRel = if (curRel.isEmpty()) "" else curRel.substringBeforeLast('/', "")
        return JSONObject()
            .put("ok", true)
            .put("path", curRel)
            .put("parentPath", parentRel)
            .put("rootPath", getStorageRoot().absolutePath)
            .put("totalCount", arr.length())
            .put("entries", arr)
            .toString()
    }

    fun readTextJson(relativePath: String, maxBytes: Int = 262144): String {
        if (!hasAllFilesAccess()) {
            return errorJson("PERMISSION_DENIED", "Akses semua file belum diaktifkan.")
        }
        val file = resolveSafeChild(relativePath)
            ?: return errorJson("PERMISSION_DENIED", "Path file tidak valid.")
        if (!file.exists() || !file.isFile) {
            return errorJson("FILE_NOT_FOUND", "File tidak ditemukan: $relativePath")
        }
        return runCatching {
            val bytes = file.inputStream().use { input ->
                val cap = maxBytes.coerceIn(1024, 1024 * 1024)
                val buf = ByteArray(cap)
                var total = 0
                while (total < cap) {
                    val read = input.read(buf, total, cap - total)
                    if (read <= 0) break
                    total += read
                }
                buf.copyOf(total)
            }
            val truncated = file.length() > bytes.size
            JSONObject()
                .put("ok", true)
                .put("name", file.name)
                .put("relativePath", toRelativePath(file))
                .put("sizeBytes", file.length())
                .put("truncated", truncated)
                .put("content", String(bytes, Charsets.UTF_8))
                .toString()
        }.getOrElse { err ->
            errorJson("READ_FAILED", err.message ?: "Gagal membaca file.")
        }
    }

    fun createFolderJson(parentRelPath: String, rawName: String): String {
        if (!hasAllFilesAccess()) {
            return errorJson("PERMISSION_DENIED", "Akses semua file belum diaktifkan.")
        }
        val name = sanitizeName(rawName)
            ?: return errorJson("INVALID_NAME", "Nama folder tidak valid.")
        val parent = resolveSafeChild(parentRelPath)
            ?: return errorJson("PERMISSION_DENIED", "Folder tujuan tidak valid.")
        if (!parent.exists() || !parent.isDirectory) {
            return errorJson("FOLDER_UNAVAILABLE", "Folder tujuan tidak ditemukan.")
        }
        val target = File(parent, name)
        if (target.exists()) {
            return errorJson("ALREADY_EXISTS", "Folder '$name' sudah ada.")
        }
        return if (runCatching { target.mkdirs() }.getOrDefault(false)) {
            JSONObject()
                .put("ok", true)
                .put("relativePath", toRelativePath(target))
                .put("name", target.name)
                .toString()
        } else {
            errorJson("WRITE_FAILED", "Gagal membuat folder '$name'.")
        }
    }

    fun renameEntryJson(relativePath: String, newRawName: String): String {
        if (!hasAllFilesAccess()) {
            return errorJson("PERMISSION_DENIED", "Akses semua file belum diaktifkan.")
        }
        val newName = sanitizeName(newRawName)
            ?: return errorJson("INVALID_NAME", "Nama baru tidak valid.")
        val target = resolveSafeChild(relativePath)
            ?: return errorJson("PERMISSION_DENIED", "Path tidak valid.")
        val root = getStorageRoot().canonicalFile
        if (target.canonicalPath == root.path) {
            return errorJson("PERMISSION_DENIED", "Root penyimpanan tidak dapat diubah namanya.")
        }
        if (!target.exists()) {
            return errorJson("FILE_NOT_FOUND", "File atau folder tidak ditemukan.")
        }
        val parent = target.parentFile
            ?: return errorJson("WRITE_FAILED", "Folder induk tidak tersedia.")
        val dest = File(parent, newName)
        if (dest.exists()) {
            return errorJson("ALREADY_EXISTS", "Nama '$newName' sudah digunakan.")
        }
        return if (runCatching { target.renameTo(dest) }.getOrDefault(false)) {
            JSONObject()
                .put("ok", true)
                .put("relativePath", toRelativePath(dest))
                .put("name", dest.name)
                .toString()
        } else {
            errorJson("WRITE_FAILED", "Gagal mengganti nama ke '$newName'.")
        }
    }

    fun deleteEntryJson(relativePath: String): String {
        if (!hasAllFilesAccess()) {
            return errorJson("PERMISSION_DENIED", "Akses semua file belum diaktifkan.")
        }
        val target = resolveSafeChild(relativePath)
            ?: return errorJson("PERMISSION_DENIED", "Path tidak valid.")
        val root = getStorageRoot().canonicalFile
        if (target.canonicalPath == root.path) {
            return errorJson("PERMISSION_DENIED", "Root penyimpanan tidak dapat dihapus.")
        }
        if (!target.exists()) {
            return errorJson("FILE_NOT_FOUND", "File atau folder tidak ditemukan.")
        }
        val deleted = runCatching {
            if (target.isDirectory) target.deleteRecursively() else target.delete()
        }.getOrDefault(false)
        return if (deleted) {
            JSONObject().put("ok", true).toString()
        } else {
            errorJson("WRITE_FAILED", "Gagal menghapus item.")
        }
    }

    fun getUsageJson(): String = runCatching {
        val stat = StatFs(getStorageRoot().absolutePath)
        val total = stat.totalBytes
        val avail = stat.availableBytes
        val used = (total - avail).coerceAtLeast(0L)
        JSONObject()
            .put("totalBytes", total)
            .put("availableBytes", avail)
            .put("usedBytes", used)
            .toString()
    }.getOrElse {
        JSONObject()
            .put("totalBytes", 0L)
            .put("availableBytes", 0L)
            .put("usedBytes", 0L)
            .toString()
    }

    private fun errorJson(errorCode: String, message: String): String =
        JSONObject()
            .put("ok", false)
            .put("errorCode", errorCode)
            .put("message", message)
            .put("entries", JSONArray())
            .toString()
}
`,
  },
];
