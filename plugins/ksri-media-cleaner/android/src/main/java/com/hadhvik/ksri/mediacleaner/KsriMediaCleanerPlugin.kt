package com.hadhvik.ksri.mediacleaner

import android.Manifest
import android.app.Activity
import android.app.RecoverableSecurityException
import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.storage.StorageManager
import android.provider.MediaStore
import android.provider.Settings
import android.util.Base64
import android.util.Size
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

// Request code for the MediaStore write-approval dialog
// (createWriteRequest on Android 11+, RecoverableSecurityException
// consent on Android 10). Declared in @CapacitorPlugin below so the
// Capacitor bridge routes the activity result back to this plugin's
// handleOnActivityResult. Picked well away from Capacitor's own
// internal codes.
private const val WRITE_REQUEST_CODE = 4711

/**
 * KsriMediaCleaner — duplicate-image cleaner for Ksri.
 *
 * The user asked for a button that "clears the similar duplicate
 * images automatically, compares them and finds the best one and
 * keeps the best one in the folder and the rest should go to
 * delete folder", scanning ALL phone photos. This plugin is the
 * native half; grouping / best-pick / UI live in www/app.js
 * (openDupCleaner and friends).
 *
 * What it does:
 *  - Photo access: READ_MEDIA_IMAGES on Android 13+ (with
 *    READ_MEDIA_VISUAL_USER_SELECTED declared so Android 14+ offers
 *    partial "Select photos" access), READ_EXTERNAL_STORAGE on
 *    Android 12 and below. checkPhotoAccess/requestPhotoAccess
 *    report one honest state: granted / partial / prompt / denied.
 *    Partial access is a first-class state: the UI warns that only
 *    some photos are visible (so duplicates can be missed) and
 *    offers "Allow all photos" (re-request) plus a deep link to
 *    the app's system settings (openAppSettings). Android cannot
 *    silently grant ownership of other apps' media. Optional
 *    All-files access (MANAGE_EXTERNAL_STORAGE, Android 11+) is
 *    separate: the user may deliberately grant it once in Android
 *    Settings to enable dialog-free automatic moves; the cleaner
 *    remains fully usable without it.
 *  - scanImages(): queries MediaStore for every image on the phone
 *    (images only, never videos), EXCLUDING anything already in
 *    Pictures/KsriDelete so a re-scan never re-groups copies that
 *    were already moved. Each image gets a 64-bit dHash perceptual
 *    hash (decode small, scale to 9x8 grayscale, compare adjacent
 *    pixels) returned as a 16-char hex string. Results stream to
 *    JS in "scanBatch" events so a gallery of thousands shows live
 *    progress instead of one giant blocking reply; hashing runs on
 *    a thread pool sized to the phone. Images Android cannot
 *    decode get hash=null and are counted as skipped — JS never
 *    groups them, and the UI reports the skipped count.
 *  - Hash cache: decoding is the slow part of a scan, so hashes
 *    persist in app-private storage keyed by media id + modified
 *    time + size. A repeat scan of an unchanged gallery is mostly
 *    a MediaStore query + cache lookups; only new/changed photos
 *    are decoded. The cache file is versioned (a hashing change
 *    invalidates it wholesale) and capped with least-recently-seen
 *    eviction, so it cannot grow without bound.
 *  - Orientation: EXIF rotation is applied on every decode path
 *    (loadThumbnail does it natively; the sampled-decode fallback
 *    reads ExifInterface and rotates), so a rotated copy hashes
 *    like the original instead of missing its group.
 *  - getThumbnails({ ids }): small JPEG data URIs for just the
 *    images the results screen shows (fetching thumbnails for the
 *    whole gallery up front would push megabytes of base64 across
 *    the bridge for pictures that turn out not to be duplicates).
 *  - moveToDeleteFolder({ ids }): moves images into
 *    Pictures/KsriDelete. NOTHING IS EVER PERMANENTLY DELETED —
 *    there is deliberately no MediaStore delete/trash call anywhere
 *    in this plugin. Two modes:
 *      Automatic (All-files access granted): direct file moves with
 *      no system dialog. Same-volume Pictures/KsriDelete is used
 *      where possible so a rename normally suffices; if rename is
 *      impossible, the file is copied to a temporary destination,
 *      size-verified, renamed into place, and only then is the
 *      source file removed. Existing destination files are never
 *      overwritten — collisions auto-rename ("name (1).jpg").
 *      MediaStore is then reconciled (row RELATIVE_PATH /
 *      DISPLAY_NAME update, MediaScannerConnection fallback, and
 *      verification) so the gallery shows the duplicate under
 *      KsriDelete with no ghost at the old location.
 *      Approval (All-files access off): updating RELATIVE_PATH.
 *      Media Ksri owns moves silently; media other apps own needs
 *      the system write-approval dialog: on Android 11+ the WHOLE
 *      batch goes through exactly ONE MediaStore.createWriteRequest
 *      dialog (items that cannot join it come back as per-item
 *      failures with reasons, never as extra prompts). Android 10
 *      only offers per-item consent (RecoverableSecurityException).
 *      Android 9 and below cannot move via RELATIVE_PATH, so those
 *      ids come back as honest per-item failures.
 *    Every outcome is reported per id: moved / failed-with-reason /
 *    cancelled, plus the mode that ran.
 *
 * The Activity behind this plugin's Context: Plugin.getActivity()
 * is deliberately NOT used — it returns AppCompatActivity, whose
 * supertype chain is not on this module's compile classpath (the
 * same reason the PiP and screen-share plugins avoid it). The
 * plugin's Context IS the activity, so a cast to the framework
 * Activity type compiles against android.jar alone and succeeds at
 * runtime; the cast is safe (as?), so a non-activity context just
 * reports failure instead of crashing. No androidx imports, so no
 * androidx dependency is declared.
 *
 * JS API (see www/app.js, openDupCleaner):
 *   checkPhotoAccess()   -> Promise<{ state, sdk }>
 *   requestPhotoAccess() -> Promise<{ state, sdk }>
 *   openAppSettings()    -> Promise<{ opened }>
 *   checkAllFilesAccess() -> Promise<{ granted, supported, sdk }>
 *   openAllFilesAccessSettings()
 *       -> Promise<{ opened, granted, supported, sdk }>
 *   scanImages()         -> Promise<{ total, scanned, skipped,
 *                                     cached, cancelled }>
 *   cancelScan()         -> Promise<void>
 *   getThumbnails({ ids }) -> Promise<{ thumbnails: { id: dataUri } }>
 *   moveToDeleteFolder({ ids })
 *       -> Promise<{ moved: [id], failed: [{ id, reason }],
 *                    cancelled, mode }>
 * Events:
 *   "scanBatch" { items: [...], scanned, total }
 *     item = { id, path, size, width, height,
 *              dateTaken, dateAdded, hash }
 *
 * HONEST LIMITS — do not claim otherwise: none of this is proven
 * until it runs on the phone (permission dialog, a real gallery
 * scan, the write-approval dialog, actual moves). dHash catches
 * resized / recompressed / re-saved copies of the same photo; a
 * cropped or heavily edited copy hashes differently and may not
 * group even at the loosest JS sensitivity. Partial photo access
 * (Android 14+ "Select photos") scans only the selected photos,
 * and the UI says so prominently.
 */
@CapacitorPlugin(
    name = "KsriMediaCleaner",
    requestCodes = [WRITE_REQUEST_CODE],
    permissions = [
        Permission(strings = [Manifest.permission.READ_MEDIA_IMAGES], alias = "photos"),
        Permission(strings = [Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED], alias = "photosPartial"),
        Permission(strings = [Manifest.permission.READ_EXTERNAL_STORAGE], alias = "storage")
    ]
)
class KsriMediaCleanerPlugin : Plugin() {

    companion object {
        // The delete folder duplicates are moved into, relative to
        // the storage root. JS mirrors this in DUP_DELETE_PATH
        // (www/app.js) for its own exclusion check — keep in sync.
        const val DELETE_RELATIVE_PATH = "Pictures/KsriDelete"
        private const val PREFS = "ksri_media_cleaner"
        private const val PREF_ASKED = "photo_perm_asked"
        private const val BATCH_SIZE = 200
        // Hash cache (see loadHashCache). The version in the file
        // header must bump whenever the hash computation changes,
        // so stale hashes from an older method are never reused:
        // v2 = EXIF-orientation-consistent decode on every path.
        private const val CACHE_FILE = "ksri-dup-hash-cache.tsv"
        private const val CACHE_HEADER = "#ksri-dup-hash-cache v2"
        private const val MAX_CACHE_ENTRIES = 60000
    }

    private val mainHandler = Handler(Looper.getMainLooper())
    private val scanRunning = AtomicBoolean(false)
    private val scanCancelled = AtomicBoolean(false)
    private val moveRunning = AtomicBoolean(false)

    // State for a move that is waiting on the system approval
    // dialog. Only one move runs at a time (moveRunning), so plain
    // fields are safe; they are written before the dialog launches
    // and read in handleOnActivityResult.
    private var pendingMoveCall: PluginCall? = null
    private var pendingMoved = mutableListOf<Long>()
    private var pendingFailed = mutableListOf<Pair<Long, String>>()
    // Android 11+: ids covered by the one batch write request.
    private var pendingBatchIds = listOf<Long>()
    // Android 10: (id, consent intent sender) pairs still to ask.
    private var pendingConsentQueue = mutableListOf<Pair<Long, android.content.IntentSender>>()

    /* ---------------- photo access ---------------- */

    @PluginMethod
    fun checkPhotoAccess(call: PluginCall) {
        call.resolve(accessState())
    }

    @PluginMethod
    fun requestPhotoAccess(call: PluginCall) {
        // Remember we asked, so a later check can tell "never asked"
        // (prompt) apart from "asked and refused" (denied) — Android
        // itself does not expose that distinction.
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(PREF_ASKED, true).apply()
        // Android 13+ asks for the media-images permission (on 14+
        // the dialog also offers partial access because
        // READ_MEDIA_VISUAL_USER_SELECTED is declared); older
        // Android asks for the legacy storage permission. Capacitor
        // runs the dialog and calls photoAccessCallback with this
        // same call, which we resolve with the fresh state.
        // Re-requesting while access is PARTIAL is the supported
        // Android 14+ upgrade path: the system dialog offers
        // "Allow all" / "Select more photos" instead of silently
        // doing nothing.
        val alias = if (Build.VERSION.SDK_INT >= 33) "photos" else "storage"
        requestPermissionForAlias(alias, call, "photoAccessCallback")
    }

    @PermissionCallback
    private fun photoAccessCallback(call: PluginCall?) {
        call?.resolve(accessState())
    }

    /* Deep-link to Ksri's page in Android Settings, where photo
       access can be upgraded to "Allow all" even when the runtime
       dialog no longer appears (denied twice, or partial access
       the re-prompt did not upgrade). JS re-checks the access
       state when the app returns to the foreground. */
    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val opened = try {
            val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.fromParts("package", context.packageName, null)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            context.startActivity(intent)
            true
        } catch (e: Exception) {
            false
        }
        call.resolve(JSObject().put("opened", opened))
    }

    /* Optional All-files access (Android 11+ special access). It is
       never required: without it, moves use the one-dialog approval
       flow. With it, moves are direct file operations and need no
       dialog. Declaring MANAGE_EXTERNAL_STORAGE does not grant it;
       only the user can turn it on in Android Settings. */
    @PluginMethod
    fun checkAllFilesAccess(call: PluginCall) {
        call.resolve(allFilesAccessState())
    }

    @PluginMethod
    fun openAllFilesAccessSettings(call: PluginCall) {
        var opened = false
        if (Build.VERSION.SDK_INT >= 30) {
            opened = try {
                val intent = Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION).apply {
                    data = Uri.fromParts("package", context.packageName, null)
                    addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                }
                context.startActivity(intent)
                true
            } catch (e: Exception) {
                // Some OEM builds do not expose the per-app page.
                // Fall back to Android's general All-files-access list,
                // where Ksri can still be selected.
                try {
                    val fallback = Intent(Settings.ACTION_MANAGE_ALL_FILES_ACCESS_PERMISSION).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    context.startActivity(fallback)
                    true
                } catch (fallbackError: Exception) {
                    false
                }
            }
        }
        val state = allFilesAccessState()
        state.put("opened", opened)
        call.resolve(state)
    }

    private fun hasAllFilesAccess(): Boolean {
        return Build.VERSION.SDK_INT >= 30 && try {
            Environment.isExternalStorageManager()
        } catch (e: Exception) {
            false
        }
    }

    private fun allFilesAccessState(): JSObject {
        return JSObject()
            .put("granted", hasAllFilesAccess())
            .put("supported", Build.VERSION.SDK_INT >= 30)
            .put("sdk", Build.VERSION.SDK_INT)
    }

    private fun accessState(): JSObject {
        val sdk = Build.VERSION.SDK_INT
        val asked = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean(PREF_ASKED, false)
        val state = when {
            sdk >= 33 && hasPerm(Manifest.permission.READ_MEDIA_IMAGES) -> "granted"
            sdk >= 34 && hasPerm(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> "partial"
            sdk <= 32 && hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE) -> "granted"
            asked -> "denied"
            else -> "prompt"
        }
        return JSObject().put("state", state).put("sdk", sdk)
    }

    private fun hasPerm(perm: String): Boolean {
        return try {
            context.checkSelfPermission(perm) == PackageManager.PERMISSION_GRANTED
        } catch (e: Exception) {
            false
        }
    }

    /* ---------------- hash cache ---------------- */

    private data class CacheEntry(
        val dateModified: Long,
        val size: Long,
        @Volatile var lastSeen: Long,
        val hash: String
    )

    /* Load the persistent hash cache: one TSV line per photo,
       id / dateModified / size / lastSeen / hash. A photo reuses
       its cached hash only when id AND modified time AND size all
       match, so an edited or replaced photo is always re-hashed.
       (DATE_MODIFIED has one-second granularity; a same-second,
       same-size replacement would false-hit — vanishingly rare,
       and the worst case is one photo grouping by its old hash.)
       Any problem — missing file, old version header, malformed
       lines — just means a colder cache, never a failed scan. */
    private fun loadHashCache(): ConcurrentHashMap<Long, CacheEntry> {
        val cache = ConcurrentHashMap<Long, CacheEntry>()
        try {
            val file = File(context.filesDir, CACHE_FILE)
            if (!file.isFile) return cache
            file.bufferedReader().useLines { lines ->
                var first = true
                for (line in lines) {
                    if (first) {
                        first = false
                        if (line.trim() != CACHE_HEADER) return cache
                        continue
                    }
                    val parts = line.split('\t')
                    if (parts.size != 5) continue
                    val id = parts[0].toLongOrNull() ?: continue
                    val modified = parts[1].toLongOrNull() ?: continue
                    val size = parts[2].toLongOrNull() ?: continue
                    val seen = parts[3].toLongOrNull() ?: continue
                    val hash = parts[4]
                    if (hash.length != 16) continue
                    cache[id] = CacheEntry(modified, size, seen, hash)
                }
            }
        } catch (e: Exception) {
            // Cold cache; the scan still works, just slower.
        }
        return cache
    }

    /* Persist the merged cache. Entries from earlier scans are
       kept (a partial-access scan must not throw away hashes for
       photos it could not see), but the file is capped: past
       MAX_CACHE_ENTRIES the least-recently-seen entries are
       evicted, so deleted photos' entries age out instead of
       accumulating forever. Written via a temp file + rename so
       a crash mid-write cannot corrupt the previous cache. */
    private fun saveHashCache(cache: ConcurrentHashMap<Long, CacheEntry>) {
        try {
            var entries = cache.entries.map { it.key to it.value }
            if (entries.size > MAX_CACHE_ENTRIES) {
                entries = entries.sortedByDescending { it.second.lastSeen }
                    .take(MAX_CACHE_ENTRIES)
            }
            val tmp = File(context.filesDir, "$CACHE_FILE.tmp")
            tmp.bufferedWriter().use { out ->
                out.write(CACHE_HEADER)
                out.newLine()
                for ((id, entry) in entries) {
                    out.write(
                        "$id\t${entry.dateModified}\t${entry.size}" +
                            "\t${entry.lastSeen}\t${entry.hash}"
                    )
                    out.newLine()
                }
            }
            val dest = File(context.filesDir, CACHE_FILE)
            if (!tmp.renameTo(dest)) {
                tmp.copyTo(dest, overwrite = true)
                tmp.delete()
            }
        } catch (e: Exception) {
            // Cache is an optimisation; failing to save it must
            // never fail the scan the user asked for.
        }
    }

    /* ---------------- scan ---------------- */

    @PluginMethod
    fun scanImages(call: PluginCall) {
        if (!scanRunning.compareAndSet(false, true)) {
            call.reject("A scan is already running.")
            return
        }
        scanCancelled.set(false)
        Thread {
            try {
                runScan(call)
            } catch (e: Exception) {
                call.reject("Could not scan your photos: " + (e.message ?: "unknown error"))
            } finally {
                scanRunning.set(false)
            }
        }.start()
    }

    @PluginMethod
    fun cancelScan(call: PluginCall) {
        scanCancelled.set(true)
        call.resolve()
    }

    private data class ImageRow(
        val id: Long,
        val path: String,
        val size: Long,
        val width: Int,
        val height: Int,
        val dateTaken: Long,
        val dateAdded: Long,
        val dateModified: Long
    )

    private fun runScan(call: PluginCall) {
        val rows = queryImages()
        val total = rows.size
        val scanned = AtomicInteger(0)
        val skipped = AtomicInteger(0)
        val cachedCount = AtomicInteger(0)
        val batch = mutableListOf<JSObject>()
        val batchLock = Any()
        val cache = loadHashCache()
        val now = System.currentTimeMillis()

        fun emitBatch(force: Boolean) {
            val items: List<JSObject>
            synchronized(batchLock) {
                if (batch.isEmpty() || (!force && batch.size < BATCH_SIZE)) return
                items = ArrayList(batch)
                batch.clear()
            }
            val arr = JSArray()
            for (item in items) arr.put(item)
            val payload = JSObject()
                .put("items", arr)
                .put("scanned", scanned.get())
                .put("total", total)
            // Events are delivered on the main thread, the same way
            // the screen-share plugin posts its frames.
            mainHandler.post { notifyListeners("scanBatch", payload) }
        }

        // Hash on a pool sized to the phone: loadThumbnail is
        // I/O + decode, so more threads cut a big gallery's first
        // scan a lot; each bitmap is tiny, so memory stays bounded.
        // Cache hits skip decode entirely, which is what makes
        // repeat scans fast.
        val threads = Runtime.getRuntime().availableProcessors().coerceIn(4, 8)
        val pool = Executors.newFixedThreadPool(threads)
        try {
            val futures = rows.map { row ->
                pool.submit {
                    if (!scanCancelled.get()) {
                        val hit = cache[row.id]
                        val hash: String?
                        if (hit != null && hit.dateModified == row.dateModified && hit.size == row.size) {
                            hit.lastSeen = now
                            cachedCount.incrementAndGet()
                            hash = hit.hash
                        } else {
                            hash = try {
                                perceptualHash(row.id)
                            } catch (e: Exception) {
                                null
                            }
                            if (hash != null) {
                                cache[row.id] = CacheEntry(row.dateModified, row.size, now, hash)
                            }
                        }
                        if (hash == null) skipped.incrementAndGet()
                        val item = JSObject()
                            .put("id", row.id)
                            .put("path", row.path)
                            .put("size", row.size)
                            .put("width", row.width)
                            .put("height", row.height)
                            .put("dateTaken", row.dateTaken)
                            .put("dateAdded", row.dateAdded)
                        if (hash != null) item.put("hash", hash)
                        synchronized(batchLock) { batch.add(item) }
                        scanned.incrementAndGet()
                        emitBatch(false)
                    }
                }
            }
            for (f in futures) {
                try { f.get() } catch (e: Exception) { /* per-item errors already counted */ }
            }
        } finally {
            pool.shutdown()
        }
        emitBatch(true)
        // Save even after a cancel: hashes computed so far are
        // valid and make the next scan faster.
        saveHashCache(cache)
        call.resolve(
            JSObject()
                .put("total", total)
                .put("scanned", scanned.get())
                .put("skipped", skipped.get())
                .put("cached", cachedCount.get())
                .put("cancelled", scanCancelled.get())
        )
    }

    private fun queryImages(): List<ImageRow> {
        val sdk = Build.VERSION.SDK_INT
        val projection = mutableListOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.WIDTH,
            MediaStore.Images.Media.HEIGHT,
            MediaStore.Images.Media.DATE_ADDED,
            MediaStore.Images.Media.DATE_MODIFIED
        )
        if (sdk >= 29) {
            projection.add(MediaStore.Images.Media.RELATIVE_PATH)
            projection.add(MediaStore.Images.Media.DATE_TAKEN)
        } else {
            @Suppress("DEPRECATION")
            projection.add(MediaStore.Images.Media.DATA)
        }
        // Exclude the delete folder in the query itself (JS checks
        // again): re-running the cleaner must never re-group copies
        // that were already moved there for review. Trashed and
        // still-being-written (pending) items are not real gallery
        // photos either.
        val selectionParts = mutableListOf<String>()
        if (sdk >= 29) {
            selectionParts.add(
                "(${MediaStore.Images.Media.RELATIVE_PATH} IS NULL OR (" +
                    "${MediaStore.Images.Media.RELATIVE_PATH} != ? AND " +
                    "${MediaStore.Images.Media.RELATIVE_PATH} != ? AND " +
                    "${MediaStore.Images.Media.RELATIVE_PATH} NOT LIKE ?))"
            )
            selectionParts.add("${MediaStore.Images.Media.IS_PENDING} = 0")
        }
        if (sdk >= 30) {
            selectionParts.add("${MediaStore.Images.Media.IS_TRASHED} = 0")
        }
        val selection = if (selectionParts.isEmpty()) null else selectionParts.joinToString(" AND ")
        val selectionArgs = if (sdk >= 29) arrayOf(
            DELETE_RELATIVE_PATH,
            "$DELETE_RELATIVE_PATH/",
            "$DELETE_RELATIVE_PATH/%"
        ) else null

        val rows = mutableListOf<ImageRow>()
        val cursor = context.contentResolver.query(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            projection.toTypedArray(),
            selection,
            selectionArgs,
            MediaStore.Images.Media._ID + " ASC"
        ) ?: return rows
        cursor.use { c ->
            val idCol = c.getColumnIndexOrThrow(MediaStore.Images.Media._ID)
            val sizeCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
            val widthCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
            val heightCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)
            val addedCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
            val modifiedCol = c.getColumnIndex(MediaStore.Images.Media.DATE_MODIFIED)
            val pathCol = if (sdk >= 29) c.getColumnIndex(MediaStore.Images.Media.RELATIVE_PATH) else -1
            @Suppress("DEPRECATION")
            val dataCol = if (sdk < 29) c.getColumnIndex(MediaStore.Images.Media.DATA) else -1
            val takenCol = if (sdk >= 29) c.getColumnIndex(MediaStore.Images.Media.DATE_TAKEN) else -1
            while (c.moveToNext()) {
                val path = when {
                    pathCol >= 0 -> c.getString(pathCol) ?: ""
                    dataCol >= 0 -> folderOf(c.getString(dataCol) ?: "")
                    else -> ""
                }
                // Belt and braces for old Android (no RELATIVE_PATH
                // to filter on) and any path the SQL missed.
                if (isDeleteFolderPath(path)) continue
                rows.add(
                    ImageRow(
                        id = c.getLong(idCol),
                        path = path,
                        size = c.getLong(sizeCol),
                        width = c.getInt(widthCol),
                        height = c.getInt(heightCol),
                        dateTaken = if (takenCol >= 0) c.getLong(takenCol) else 0L,
                        // DATE_ADDED is seconds; DATE_TAKEN is ms.
                        // Normalise both to ms for JS.
                        dateAdded = c.getLong(addedCol) * 1000L,
                        // DATE_MODIFIED is seconds; only ever
                        // compared for equality (cache key), so no
                        // normalisation needed.
                        dateModified = if (modifiedCol >= 0) c.getLong(modifiedCol) else 0L
                    )
                )
            }
        }
        return rows
    }

    private fun folderOf(dataPath: String): String {
        val slash = dataPath.lastIndexOf('/')
        return if (slash > 0) dataPath.substring(0, slash) else ""
    }

    private fun isDeleteFolderPath(path: String): Boolean {
        val p = path.replace('\\', '/').trim('/').lowercase()
        val target = DELETE_RELATIVE_PATH.lowercase()
        return p == target || p.endsWith("/$target") || p.contains("/$target/")
    }

    /* dHash: scale to 9x8 grayscale, one bit per adjacent-pixel
       comparison (left brighter than right), 64 bits as hex.
       Resized / recompressed / re-saved copies of the same photo
       land within a few bits of each other; different photos land
       far apart. JS groups hashes within a sensitivity threshold
       (DUP_SENSITIVITY_LEVELS in www/app.js). */
    private fun perceptualHash(id: Long): String? {
        val bmp = decodeSmall(id, 64) ?: return null
        try {
            val small = Bitmap.createScaledBitmap(bmp, 9, 8, true)
            try {
                val pixels = IntArray(9 * 8)
                small.getPixels(pixels, 0, 9, 0, 0, 9, 8)
                var bits = 0L
                var bit = 63
                for (y in 0 until 8) {
                    for (x in 0 until 8) {
                        if (luminance(pixels[y * 9 + x]) > luminance(pixels[y * 9 + x + 1])) {
                            bits = bits or (1L shl bit)
                        }
                        bit--
                    }
                }
                return java.lang.Long.toUnsignedString(bits, 16).padStart(16, '0')
            } finally {
                if (small !== bmp) small.recycle()
            }
        } finally {
            bmp.recycle()
        }
    }

    private fun luminance(pixel: Int): Int {
        val r = (pixel shr 16) and 0xFF
        val g = (pixel shr 8) and 0xFF
        val b = pixel and 0xFF
        // Integer Rec. 601 luma, close enough for a hash.
        return (r * 299 + g * 587 + b * 114) / 1000
    }

    /* Decode an image downscaled to about maxDim px on its long
       side, EXIF orientation applied on every path so a rotated
       copy hashes (and thumbnails) like the original:
        1. Android 10+ loadThumbnail — system cached thumbnails,
           already orientation-aware.
        2. Sampled BitmapFactory decode + manual EXIF rotation.
        3. Sampled decode via file descriptor — some providers /
           formats fail the stream path but decode this way.
       Only when all three fail is the image counted as skipped.
       Returns null for anything undecodable. */
    private fun decodeSmall(id: Long, maxDim: Int): Bitmap? {
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                return context.contentResolver.loadThumbnail(uri, Size(maxDim, maxDim), null)
            } catch (e: Exception) {
                // Fall through to a manual decode below.
            }
        }
        sampledDecode(uri, maxDim)?.let { return applyExifOrientation(uri, it) }
        sampledDecodeFd(uri, maxDim)?.let { return applyExifOrientation(uri, it) }
        return null
    }

    private fun sampleSize(width: Int, height: Int, maxDim: Int): Int {
        var sample = 1
        while (width / (sample * 2) >= maxDim && height / (sample * 2) >= maxDim) {
            sample *= 2
        }
        return sample
    }

    private fun sampledDecode(uri: Uri, maxDim: Int): Bitmap? {
        return try {
            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            context.contentResolver.openInputStream(uri)?.use { input ->
                BitmapFactory.decodeStream(input, null, bounds)
            } ?: return null
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
            val opts = BitmapFactory.Options().apply {
                inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxDim)
            }
            context.contentResolver.openInputStream(uri)?.use { input ->
                BitmapFactory.decodeStream(input, null, opts)
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun sampledDecodeFd(uri: Uri, maxDim: Int): Bitmap? {
        return try {
            context.contentResolver.openFileDescriptor(uri, "r")?.use { pfd ->
                val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
                BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, bounds)
                if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
                val opts = BitmapFactory.Options().apply {
                    inSampleSize = sampleSize(bounds.outWidth, bounds.outHeight, maxDim)
                }
                BitmapFactory.decodeFileDescriptor(pfd.fileDescriptor, null, opts)
            }
        } catch (e: Exception) {
            null
        }
    }

    /* BitmapFactory ignores EXIF orientation; loadThumbnail does
       not. Without this, the same photo decoded through the
       fallback path (rotated) hashes completely differently from
       the original and never groups. Mirrored orientations
       (front-camera selfies) are flipped as well as rotated. */
    private fun applyExifOrientation(uri: Uri, bmp: Bitmap): Bitmap {
        val orientation = try {
            context.contentResolver.openInputStream(uri)?.use { input ->
                ExifInterface(input).getAttributeInt(
                    ExifInterface.TAG_ORIENTATION,
                    ExifInterface.ORIENTATION_NORMAL
                )
            } ?: ExifInterface.ORIENTATION_NORMAL
        } catch (e: Exception) {
            ExifInterface.ORIENTATION_NORMAL
        }
        val matrix = Matrix()
        when (orientation) {
            ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
            ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
            ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.postScale(-1f, 1f)
            ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.postScale(1f, -1f)
            ExifInterface.ORIENTATION_TRANSPOSE -> {
                matrix.postRotate(90f); matrix.postScale(-1f, 1f)
            }
            ExifInterface.ORIENTATION_TRANSVERSE -> {
                matrix.postRotate(270f); matrix.postScale(-1f, 1f)
            }
            else -> return bmp
        }
        return try {
            val rotated = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, matrix, true)
            if (rotated !== bmp) bmp.recycle()
            rotated
        } catch (e: Exception) {
            bmp
        }
    }

    /* ---------------- thumbnails ---------------- */

    @PluginMethod
    fun getThumbnails(call: PluginCall) {
        val ids = readIds(call)
        Thread {
            val thumbs = JSObject()
            for (id in ids) {
                try {
                    val bmp = decodeSmall(id, 160) ?: continue
                    try {
                        val out = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 65, out)
                        val base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                        thumbs.put(id.toString(), "data:image/jpeg;base64,$base64")
                    } finally {
                        bmp.recycle()
                    }
                } catch (e: Exception) {
                    // No thumbnail for this one; JS shows a placeholder.
                }
            }
            call.resolve(JSObject().put("thumbnails", thumbs))
        }.start()
    }

    /* ---------------- move to delete folder ---------------- */

    @PluginMethod
    fun moveToDeleteFolder(call: PluginCall) {
        // Dedupe defensively: the same id twice would otherwise be
        // moved once and then reported failed on the second pass.
        val ids = readIds(call).distinct()
        if (ids.isEmpty()) {
            call.resolve(moveSummary(
                emptyList(), emptyList(), false,
                if (hasAllFilesAccess()) "automatic" else "approval"
            ))
            return
        }
        if (!moveRunning.compareAndSet(false, true)) {
            call.reject("A move is already in progress.")
            return
        }
        if (hasAllFilesAccess()) {
            // The user deliberately enabled All-files access: move by
            // direct file operations, with no approval dialog. The
            // keeper is never sent by JS and is never touched here;
            // only these duplicate ids are processed.
            Thread {
                try {
                    startAutomaticMove(call, ids)
                } catch (e: Exception) {
                    finishMove(
                        call, emptyList(),
                        ids.map { it to (e.message ?: "Move failed.") },
                        false, "automatic"
                    )
                }
            }.start()
            return
        }
        if (Build.VERSION.SDK_INT < 29) {
            // RELATIVE_PATH (and with it, moving media by updating
            // MediaStore) arrived in Android 10. Older Android would
            // need raw file renames under legacy storage rules —
            // report honestly instead of risking the user's files.
            moveRunning.set(false)
            val failed = ids.map { it to "Moving photos needs Android 10 or later." }
            call.resolve(moveSummary(emptyList(), failed, false))
            return
        }
        Thread {
            try {
                startMove(call, ids)
            } catch (e: Exception) {
                finishMove(call, emptyList(), ids.map { it to (e.message ?: "Move failed.") }, false)
            }
        }.start()
    }

    /* ---------------- automatic move (All-files access) ---------------- */

    private data class MoveRow(
        val id: Long,
        val displayName: String,
        val relativePath: String,
        val volumeName: String?,
        val dataPath: String?,
        val size: Long,
        val mimeType: String?
    )

    private data class ResolvedMoveFile(val source: File, val volumeRoot: File)

    private data class MovedFile(
        val id: Long,
        val sourcePath: String,
        var destFile: File,
        val size: Long,
        val mimeType: String?,
        // True when a verified copy reached KsriDelete but the
        // original could not be removed: sync must index the copy
        // without stealing the original's MediaStore row.
        val preserveSourceRow: Boolean = false
    )

    private data class AutomaticMoveOutcome(
        val movedFile: MovedFile?,
        val failure: String?
    )

    private class MoveFailure(
        message: String,
        val destVerified: Boolean = false,
        val preserveSourceRow: Boolean = false
    ) : Exception(message)

    /* Dialog-free move used only when the user has deliberately
       granted All-files access. JS sends duplicate ids only; the
       keeper is never in this list and is never touched. Each file
       is moved into Pictures/KsriDelete on its own volume where
       that volume can be identified (so a rename normally suffices
       and SD-card photos stay on the SD card), collisions
       auto-rename instead of overwriting, and MediaStore is
       reconciled and verified afterwards. Per-item failures are
       reported with plain reasons; nothing is silently skipped. */
    private fun startAutomaticMove(call: PluginCall, ids: List<Long>) {
        val candidates = mutableListOf<MovedFile>()
        val candidateFailures = mutableMapOf<Long, String>()
        val failed = mutableListOf<Pair<Long, String>>()
        for ((index, id) in ids.withIndex()) {
            if (!hasAllFilesAccess()) {
                val remaining = ids.drop(index)
                if (candidates.isEmpty() && failed.isEmpty()) {
                    // Access was turned off before anything moved:
                    // fall back to the ordinary approval flow.
                    startMove(call, ids)
                    return
                }
                failed.addAll(remaining.map {
                    it to "All-files access was turned off before this photo could be moved."
                })
                break
            }
            try {
                val outcome = processAutomaticMove(id)
                outcome.movedFile?.let { candidates.add(it) }
                if (outcome.failure != null) {
                    if (outcome.movedFile != null) candidateFailures[id] = outcome.failure
                    else failed.add(id to outcome.failure)
                }
            } catch (e: MoveFailure) {
                failed.add(id to (e.message ?: "Move failed."))
            } catch (e: Exception) {
                failed.add(id to (e.message ?: "Move failed."))
            }
        }
        val syncResults = syncMovedFiles(candidates)
        val moved = mutableListOf<Long>()
        for (job in candidates) {
            val syncFailure = syncResults[job.id]
            val moveFailure = candidateFailures[job.id]
            when {
                moveFailure != null && syncFailure != null ->
                    failed.add(job.id to "$moveFailure $syncFailure")
                moveFailure != null -> failed.add(job.id to moveFailure)
                syncFailure != null -> failed.add(job.id to syncFailure)
                else -> moved.add(job.id)
            }
        }
        finishMove(call, moved, failed, false, "automatic")
    }

    private fun processAutomaticMove(id: Long): AutomaticMoveOutcome {
        val row = queryMoveRow(id)
            ?: throw MoveFailure("Android could not find this photo in the gallery index.")
        if (isDeleteFolderPath(row.relativePath)) {
            throw MoveFailure("This photo is already in the Delete folder.")
        }
        val resolved = resolveMoveFile(row)
        val source = resolved.source
        if (!source.isFile) {
            throw MoveFailure("Could not find this photo's file on storage.")
        }
        val sourceCanonical = try { source.canonicalFile } catch (e: Exception) { source.absoluteFile }
        if (sourceCanonical.path.replace('\\', '/').lowercase()
                .contains("/${DELETE_RELATIVE_PATH.lowercase()}/")
        ) {
            throw MoveFailure("This photo is already in the Delete folder.")
        }
        val destDir = File(resolved.volumeRoot, DELETE_RELATIVE_PATH)
        if (destDir.exists() && !destDir.isDirectory) {
            throw MoveFailure("Pictures/KsriDelete exists but is not a folder.")
        }
        if (!destDir.isDirectory && !destDir.mkdirs() && !destDir.isDirectory) {
            throw MoveFailure("Could not create the Pictures/KsriDelete folder.")
        }
        val destDirCanonical = try { destDir.canonicalFile } catch (e: Exception) { destDir.absoluteFile }
        val sourceParent = sourceCanonical.parentFile
        if (sourceParent != null && sourceParent == destDirCanonical) {
            throw MoveFailure("This photo is already in the Delete folder.")
        }
        val displayName = row.displayName.ifBlank { source.name }
        val dest = uniqueDestination(destDir, displayName, id)
        if (sourceCanonical == (try { dest.canonicalFile } catch (e: Exception) { dest.absoluteFile })) {
            throw MoveFailure("This photo is already in the Delete folder.")
        }
        val size = source.length()
        return try {
            moveFileVerified(source, dest, id)
            AutomaticMoveOutcome(
                MovedFile(id, sourceCanonical.absolutePath, dest, size, row.mimeType),
                null
            )
        } catch (e: MoveFailure) {
            if (e.destVerified && dest.isFile && dest.length() == size) {
                // The verified copy is in KsriDelete even though the
                // move as a whole failed (usually the original could
                // not be removed). Still sync it so the gallery shows
                // the copy, while reporting the item as failed.
                AutomaticMoveOutcome(
                    MovedFile(
                        id, sourceCanonical.absolutePath, dest, size, row.mimeType,
                        preserveSourceRow = e.preserveSourceRow
                    ),
                    e.message ?: "Move failed."
                )
            } else {
                throw e
            }
        }
    }

    private fun queryMoveRow(id: Long): MoveRow? {
        val projection = mutableListOf(
            MediaStore.Images.Media._ID,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.SIZE,
            MediaStore.Images.Media.MIME_TYPE
        )
        if (Build.VERSION.SDK_INT >= 29) {
            projection.add(MediaStore.Images.Media.RELATIVE_PATH)
            projection.add(MediaStore.Images.Media.VOLUME_NAME)
        }
        @Suppress("DEPRECATION")
        projection.add(MediaStore.Images.Media.DATA)
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        var cursor = try {
            context.contentResolver.query(uri, projection.toTypedArray(), null, null, null)
        } catch (e: Exception) {
            null
        }
        if (cursor == null) {
            // DATA can be unavailable/redacted on some Android
            // builds; volume + relative path + display name is the
            // primary locator anyway, so retry without it.
            @Suppress("DEPRECATION")
            projection.remove(MediaStore.Images.Media.DATA)
            cursor = try {
                context.contentResolver.query(uri, projection.toTypedArray(), null, null, null)
            } catch (e: Exception) {
                null
            }
        }
        cursor ?: return null
        cursor.use { c ->
            if (!c.moveToFirst()) return null
            fun text(column: String): String? {
                val index = c.getColumnIndex(column)
                return if (index >= 0 && !c.isNull(index)) c.getString(index) else null
            }
            val sizeIndex = c.getColumnIndex(MediaStore.Images.Media.SIZE)
            return MoveRow(
                id = id,
                displayName = text(MediaStore.Images.Media.DISPLAY_NAME) ?: "",
                relativePath = if (Build.VERSION.SDK_INT >= 29) {
                    text(MediaStore.Images.Media.RELATIVE_PATH) ?: ""
                } else "",
                volumeName = if (Build.VERSION.SDK_INT >= 29) {
                    text(MediaStore.Images.Media.VOLUME_NAME)
                } else null,
                dataPath = text(MediaStore.Images.Media.DATA),
                size = if (sizeIndex >= 0 && !c.isNull(sizeIndex)) c.getLong(sizeIndex) else 0L,
                mimeType = text(MediaStore.Images.Media.MIME_TYPE)
            )
        }
    }

    /* Locate the real file without trusting DATA alone: DATA can be
       redacted for other apps' media, while VOLUME_NAME +
       RELATIVE_PATH + DISPLAY_NAME reconstructs the path on the
       correct volume (primary or SD/OTG). DATA is the fallback, and
       the volume root is inferred from it so the destination stays
       on the same volume where possible. */
    private fun resolveMoveFile(row: MoveRow): ResolvedMoveFile {
        val candidates = mutableListOf<ResolvedMoveFile>()
        val volumeRoot = volumeRootFor(row.volumeName)
        val relativeSegments = row.relativePath.trim('/').split('/')
        val safeRelative = relativeSegments.none { it == ".." || it == "." }
        if (volumeRoot != null && row.displayName.isNotBlank() &&
            row.displayName == File(row.displayName).name && safeRelative
        ) {
            val relative = row.relativePath.trim('/')
            val folder = if (relative.isBlank()) volumeRoot else File(volumeRoot, relative)
            candidates.add(ResolvedMoveFile(File(folder, row.displayName), volumeRoot))
        }
        val dataPath = row.dataPath
        if (!dataPath.isNullOrBlank()) {
            val dataFile = File(dataPath)
            val root = inferVolumeRoot(dataFile, row) ?: volumeRoot ?: primaryVolumeRoot()
            if (root != null) candidates.add(ResolvedMoveFile(dataFile, root))
        }
        for (candidate in candidates) {
            if (candidate.source.isFile) return candidate
        }
        if (candidates.isNotEmpty()) return candidates.first()
        throw MoveFailure("Could not locate this photo's file on storage.")
    }

    private fun volumeRootFor(volumeName: String?): File? {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val manager = context.getSystemService(Context.STORAGE_SERVICE) as? StorageManager
                val volumes = manager?.storageVolumes ?: emptyList()
                val match = when {
                    volumeName.isNullOrBlank() || volumeName == MediaStore.VOLUME_EXTERNAL_PRIMARY ->
                        volumes.firstOrNull { it.isPrimary }
                    else -> volumes.firstOrNull {
                        it.uuid?.equals(volumeName, ignoreCase = true) == true ||
                            it.directory?.name.equals(volumeName, ignoreCase = true)
                    }
                }
                match?.directory?.let { return it }
            } catch (e: Exception) {
                // Fall through to the primary-volume fallback below.
            }
        }
        return if (volumeName.isNullOrBlank() || volumeName == MediaStore.VOLUME_EXTERNAL_PRIMARY) {
            primaryVolumeRoot()
        } else null
    }

    private fun primaryVolumeRoot(): File? {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val manager = context.getSystemService(Context.STORAGE_SERVICE) as? StorageManager
                manager?.storageVolumes?.firstOrNull { it.isPrimary }?.directory?.let { return it }
            } catch (e: Exception) {
                // Fall through to Environment below.
            }
        }
        @Suppress("DEPRECATION")
        return try { Environment.getExternalStorageDirectory() } catch (e: Exception) { null }
    }

    private fun inferVolumeRoot(dataFile: File, row: MoveRow): File? {
        val path = try { dataFile.canonicalPath } catch (e: Exception) { dataFile.absolutePath }
        val relative = row.relativePath.trim('/')
        if (relative.isNotBlank() && row.displayName.isNotBlank()) {
            val suffix = "/$relative/${row.displayName}"
            if (path.endsWith(suffix)) {
                val rootPath = path.dropLast(suffix.length)
                return File(if (rootPath.isBlank()) "/" else rootPath)
            }
        }
        val primary = primaryVolumeRoot() ?: return null
        val primaryPath = try { primary.canonicalPath } catch (e: Exception) { primary.absolutePath }
        return if (path == primaryPath || path.startsWith("$primaryPath/")) primary else null
    }

    /* Never overwrite: "photo.jpg", then "photo (1).jpg",
       "photo (2).jpg", ... A name is also skipped when a stale
       MediaStore row still claims that destination path, so the
       row update afterwards cannot collide with a ghost entry. */
    private fun uniqueDestination(destDir: File, displayName: String, excludeId: Long): File {
        val safeName = File(displayName).name.ifBlank { "photo.jpg" }
        val dot = safeName.lastIndexOf('.')
        val base = if (dot > 0) safeName.substring(0, dot) else safeName
        val extension = if (dot > 0) safeName.substring(dot) else ""
        for (counter in 0..9999) {
            val name = if (counter == 0) safeName else "$base ($counter)$extension"
            val candidate = File(destDir, name)
            if (!candidate.exists() && !mediaPathTaken(candidate.absolutePath, excludeId)) {
                return candidate
            }
        }
        throw MoveFailure("Could not find an unused name in the Delete folder.")
    }

    private fun mediaPathTaken(path: String, excludeId: Long): Boolean {
        return try {
            @Suppress("DEPRECATION")
            val cursor = context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                arrayOf(MediaStore.Images.Media._ID),
                "${MediaStore.Images.Media.DATA} = ? AND ${MediaStore.Images.Media._ID} != ?",
                arrayOf(path, excludeId.toString()),
                null
            )
            cursor?.use { it.moveToFirst() } ?: false
        } catch (e: Exception) {
            false
        }
    }

    /* Rename where possible. If rename fails (cross-volume or a
       filesystem that refuses), copy to a temporary file inside the
       destination folder, verify its size matches the source
       exactly, rename it into place, and only then remove the
       source file — the verified copy in KsriDelete is the
       surviving file. A failed/incomplete copy leaves the source
       untouched and removes only our own temporary file. */
    private fun moveFileVerified(source: File, dest: File, id: Long) {
        val sourceLength = source.length()
        val lastModified = source.lastModified()
        if (source.renameTo(dest)) {
            if (dest.isFile && dest.length() == sourceLength && !source.exists()) {
                if (lastModified > 0) dest.setLastModified(lastModified)
                return
            }
            if (dest.isFile && dest.length() == sourceLength && source.exists()) {
                if (source.delete()) return
                throw MoveFailure(
                    "Copied to the Delete folder, but the original could not be removed; both copies were left in place.",
                    destVerified = true,
                    preserveSourceRow = true
                )
            }
            throw MoveFailure("Android would not move this photo.")
        }
        if (dest.exists()) {
            throw MoveFailure("A file with the same name appeared in the Delete folder; nothing was overwritten.")
        }
        val destDir = dest.parentFile
            ?: throw MoveFailure("Could not find the Delete folder.")
        var temp = File(destDir, ".ksri-move-$id-${System.nanoTime()}.tmp")
        var attempt = 0
        while (temp.exists() && attempt < 100) {
            attempt++
            temp = File(destDir, ".ksri-move-$id-${System.nanoTime()}-$attempt.tmp")
        }
        try {
            FileInputStream(source).use { input ->
                FileOutputStream(temp).use { output ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                    }
                    output.flush()
                    try { output.channel.force(true) } catch (e: Exception) { /* size check below still applies */ }
                }
            }
            if (!temp.isFile || temp.length() != sourceLength) {
                throw MoveFailure("The copy into the Delete folder was incomplete, so the original was left untouched.")
            }
            if (lastModified > 0) temp.setLastModified(lastModified)
            if (!temp.renameTo(dest)) {
                throw MoveFailure("Could not finish moving this photo into the Delete folder; the original was left untouched.")
            }
            if (!dest.isFile || dest.length() != sourceLength) {
                throw MoveFailure("The copy in the Delete folder could not be verified; check both copies before deleting anything.")
            }
            if (lastModified > 0) dest.setLastModified(lastModified)
            if (source.exists() && !source.delete()) {
                throw MoveFailure(
                    "Copied to the Delete folder, but the original could not be removed; both copies were left in place.",
                    destVerified = true,
                    preserveSourceRow = true
                )
            }
        } catch (e: Exception) {
            // Only ever clean up our own temporary copy, never the
            // user's source photo or an existing destination file.
            try { if (temp.exists()) temp.delete() } catch (ignored: Exception) { }
            if (e is MoveFailure) throw e
            throw MoveFailure(e.message ?: "Could not move this photo.")
        }
    }

    /* Reconcile MediaStore after raw file moves. First update the
       existing row's RELATIVE_PATH / DISPLAY_NAME (the supported
       columns for a move; DATA is not used for updates), which
       preserves the media id and metadata. If the provider does
       not accept or reflect that after a raw move, fall back to
       MediaScannerConnection on both the new and old paths — the
       file-manager reconciliation path: the new path is indexed
       under KsriDelete and the missing old path's ghost entry is
       removed. Every job is verified by re-querying; an unverified
       sync is reported as a per-item failure with the file's actual
       location stated, never silently claimed as moved. */
    private fun syncMovedFiles(jobs: List<MovedFile>): Map<Long, String?> {
        if (jobs.isEmpty()) return emptyMap()
        val results = mutableMapOf<Long, String?>()
        val unsynced = mutableListOf<MovedFile>()
        for (job in jobs) {
            if (job.preserveSourceRow) {
                // A verified copy is in KsriDelete but the original
                // remains: index the copy via the scanner without
                // stealing the original's row.
                unsynced.add(job)
            } else if (verifyMovedRow(job) || (updateMovedRow(job) && verifyMovedRow(job))) {
                results[job.id] = null
            } else {
                unsynced.add(job)
            }
        }
        if (unsynced.isNotEmpty()) {
            scanMovedPaths(unsynced)
            for (job in unsynced) {
                results[job.id] = if (verifyMovedRow(job)) null else
                    "Photo was moved to $DELETE_RELATIVE_PATH, but Android's gallery index could not be updated."
            }
        }
        return results
    }

    private fun updateMovedRow(job: MovedFile): Boolean {
        return try {
            val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, job.id)
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.RELATIVE_PATH, DELETE_RELATIVE_PATH)
                put(MediaStore.Images.Media.DISPLAY_NAME, job.destFile.name)
                put(MediaStore.Images.Media.SIZE, job.destFile.length())
                put(
                    MediaStore.Images.Media.DATE_MODIFIED,
                    (job.destFile.lastModified() / 1000L).coerceAtLeast(0L)
                )
                if (!job.mimeType.isNullOrBlank()) {
                    put(MediaStore.Images.Media.MIME_TYPE, job.mimeType)
                }
            }
            context.contentResolver.update(uri, values, null, null) > 0
        } catch (e: Exception) {
            // Includes SecurityException if access was revoked
            // mid-move: automatic mode never falls back to a dialog;
            // the scanner path below is tried instead.
            false
        }
    }

    private data class RowLocation(val dataPath: String?, val relativePath: String, val displayName: String)

    private fun queryRowLocation(id: Long): RowLocation? {
        val projection = mutableListOf(
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.RELATIVE_PATH
        )
        @Suppress("DEPRECATION")
        projection.add(MediaStore.Images.Media.DATA)
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        var cursor = try {
            context.contentResolver.query(uri, projection.toTypedArray(), null, null, null)
        } catch (e: Exception) {
            null
        }
        if (cursor == null) {
            @Suppress("DEPRECATION")
            projection.remove(MediaStore.Images.Media.DATA)
            cursor = try {
                context.contentResolver.query(uri, projection.toTypedArray(), null, null, null)
            } catch (e: Exception) {
                null
            }
        }
        cursor ?: return null
        cursor.use { c ->
            if (!c.moveToFirst()) return null
            fun text(column: String): String? {
                val index = c.getColumnIndex(column)
                return if (index >= 0 && !c.isNull(index)) c.getString(index) else null
            }
            return RowLocation(
                dataPath = text(MediaStore.Images.Media.DATA),
                relativePath = text(MediaStore.Images.Media.RELATIVE_PATH) ?: "",
                displayName = text(MediaStore.Images.Media.DISPLAY_NAME) ?: ""
            )
        }
    }

    private fun verifyMovedRow(job: MovedFile): Boolean {
        if (job.preserveSourceRow) {
            return mediaPathExists(job.destFile.absolutePath)
        }
        val row = queryRowLocation(job.id)
        if (row == null) {
            // The old row is gone; synced only if the destination
            // file itself is indexed (scanner created its row).
            return mediaPathExists(job.destFile.absolutePath)
        }
        val relative = row.relativePath.trim('/').lowercase()
        if (relative == DELETE_RELATIVE_PATH.lowercase()) {
            if (row.displayName == job.destFile.name) return true
            // The provider may have auto-renamed on update. Accept
            // only if that renamed file really is our moved copy.
            val renamed = File(job.destFile.parentFile, row.displayName)
            if (renamed.isFile && renamed.length() == job.size) {
                job.destFile = renamed
                return true
            }
        }
        return row.dataPath == job.destFile.absolutePath
    }

    private fun mediaPathExists(path: String): Boolean {
        return try {
            @Suppress("DEPRECATION")
            val cursor = context.contentResolver.query(
                MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                arrayOf(MediaStore.Images.Media._ID),
                "${MediaStore.Images.Media.DATA} = ?",
                arrayOf(path),
                null
            )
            cursor?.use { it.moveToFirst() } ?: false
        } catch (e: Exception) {
            // DATA may be unavailable; destination files always live
            // under Pictures/KsriDelete, so relative path + display
            // name is an equivalent index check there.
            try {
                val marker = "/$DELETE_RELATIVE_PATH/"
                val index = path.lowercase().lastIndexOf(marker.lowercase())
                if (index < 0) return false
                val displayName = path.substring(index + marker.length)
                val cursor = context.contentResolver.query(
                    MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
                    arrayOf(MediaStore.Images.Media._ID),
                    "(${MediaStore.Images.Media.RELATIVE_PATH} = ? OR " +
                        "${MediaStore.Images.Media.RELATIVE_PATH} = ?) AND " +
                        "${MediaStore.Images.Media.DISPLAY_NAME} = ?",
                    arrayOf(DELETE_RELATIVE_PATH, "$DELETE_RELATIVE_PATH/", displayName),
                    null
                )
                cursor?.use { it.moveToFirst() } ?: false
            } catch (fallbackError: Exception) {
                false
            }
        }
    }

    private fun scanMovedPaths(jobs: List<MovedFile>) {
        val paths = jobs.flatMap { listOf(it.destFile.absolutePath, it.sourcePath) }.distinct()
        if (paths.isEmpty()) return
        val latch = CountDownLatch(paths.size)
        try {
            MediaScannerConnection.scanFile(
                context,
                paths.toTypedArray(),
                null
            ) { _, _ -> latch.countDown() }
            // Bounded wait: verification afterwards decides success,
            // so a slow scanner becomes an honest per-item failure
            // rather than a hung move.
            latch.await(30, TimeUnit.SECONDS)
        } catch (e: Exception) {
            // Verification below reports the outcome per item.
        }
    }

    /* First pass, on a background thread: try to move everything
       directly. Media Ksri owns moves silently; media other apps
       own throws SecurityException and needs the system approval
       dialog. On Android 11+ EVERYTHING left over goes into ONE
       createWriteRequest batch — exactly one dialog for the whole
       move, and anything that cannot join the batch is reported
       as failed with a reason instead of prompting again. (Only
       Android 10, which has no batch API, consents per item.) */
    private fun startMove(call: PluginCall, ids: List<Long>) {
        val moved = mutableListOf<Long>()
        val failed = mutableListOf<Pair<Long, String>>()
        val needsApproval = mutableListOf<Long>()
        val consentQueue = mutableListOf<Pair<Long, android.content.IntentSender>>()
        for (id in ids) {
            try {
                if (updateRelativePath(id)) moved.add(id)
                else failed.add(id to "Android would not move this photo.")
            } catch (e: SecurityException) {
                if (Build.VERSION.SDK_INT == 29 && e is RecoverableSecurityException) {
                    // Android 10: consent is per item.
                    consentQueue.add(id to e.userAction.actionIntent.intentSender)
                } else {
                    // Android 11+: one batch write-request dialog
                    // covers all of these, whatever the exact
                    // SecurityException subtype thrown.
                    needsApproval.add(id)
                }
            } catch (e: Exception) {
                failed.add(id to (e.message ?: "Move failed."))
            }
        }
        when {
            needsApproval.isNotEmpty() && Build.VERSION.SDK_INT >= 30 -> {
                // One system dialog approves the whole batch. If
                // building that request itself fails, the batch is
                // reported failed with the reason — what already
                // moved silently still counts as moved, and no
                // second prompt is attempted.
                val pendingIntent = try {
                    val uris = needsApproval.map {
                        ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, it)
                    }
                    MediaStore.createWriteRequest(context.contentResolver, uris)
                } catch (e: Exception) {
                    val allFailed = failed + needsApproval.map {
                        it to ("Android could not prepare the approval dialog: " +
                            (e.message ?: "unknown error"))
                    }
                    finishMove(call, moved, allFailed, false)
                    return
                }
                pendingMoveCall = call
                pendingMoved = moved
                pendingFailed = failed
                pendingBatchIds = needsApproval
                pendingConsentQueue = mutableListOf()
                launchApproval(pendingIntent.intentSender) {
                    // No activity to show the dialog from: report the
                    // batch as failed, keep what already moved.
                    val allFailed = failed + needsApproval.map { it to "Could not show the Android approval dialog." }
                    finishMove(call, moved, allFailed, false)
                }
            }
            consentQueue.isNotEmpty() -> {
                pendingMoveCall = call
                pendingMoved = moved
                pendingFailed = failed
                pendingBatchIds = emptyList()
                pendingConsentQueue = consentQueue
                launchNextConsent()
            }
            else -> finishMove(call, moved, failed, false)
        }
    }

    private fun updateRelativePath(id: Long): Boolean {
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        val values = ContentValues().apply {
            put(MediaStore.Images.Media.RELATIVE_PATH, DELETE_RELATIVE_PATH)
        }
        return context.contentResolver.update(uri, values, null, null) > 0
    }

    private fun launchApproval(sender: android.content.IntentSender, onNoActivity: () -> Unit) {
        mainHandler.post {
            val activity = activityOrNull()
            if (activity == null) {
                onNoActivity()
                return@post
            }
            try {
                activity.startIntentSenderForResult(sender, WRITE_REQUEST_CODE, null, 0, 0, 0)
            } catch (e: Exception) {
                onNoActivity()
            }
        }
    }

    private fun launchNextConsent() {
        val next = pendingConsentQueue.firstOrNull()
        if (next == null) {
            val call = pendingMoveCall ?: return
            finishMove(call, pendingMoved, pendingFailed, false)
            return
        }
        launchApproval(next.second) {
            val call = pendingMoveCall ?: return@launchApproval
            val rest = pendingConsentQueue.map { it.first to "Could not show the Android approval dialog." }
            finishMove(call, pendingMoved, pendingFailed + rest, false)
        }
    }

    /* The write-approval dialog is launched with
       startIntentSenderForResult (createWriteRequest returns a
       PendingIntent, not an Intent), so its result cannot come
       back through Capacitor's startActivityForResult +
       @ActivityCallback path, which only takes Intents. The bridge
       routes raw request codes declared in @CapacitorPlugin to
       this override (verified in Capacitor 8.6.3's Bridge). The
       override is deprecated upstream, but if a future Capacitor
       removes it this stops compiling — a loud CI failure, not a
       silent hang on the phone. */
    @Suppress("DEPRECATION")
    override fun handleOnActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.handleOnActivityResult(requestCode, resultCode, data)
        if (requestCode != WRITE_REQUEST_CODE) return
        val call = pendingMoveCall ?: return
        val approved = resultCode == Activity.RESULT_OK
        if (pendingBatchIds.isNotEmpty()) {
            // Android 11+ batch approval — the one and only dialog
            // for this move. Items that still refuse afterwards are
            // reported failed; they are never re-prompted.
            val batch = pendingBatchIds
            pendingBatchIds = emptyList()
            if (!approved) {
                val failed = pendingFailed + batch.map { it to "Approval declined." }
                finishMove(call, pendingMoved, failed, true)
                return
            }
            Thread {
                val moved = ArrayList(pendingMoved)
                val failed = ArrayList(pendingFailed)
                for (id in batch) {
                    try {
                        if (updateRelativePath(id)) moved.add(id)
                        else failed.add(id to "Android would not move this photo.")
                    } catch (e: Exception) {
                        failed.add(id to (e.message ?: "Move failed."))
                    }
                }
                finishMove(call, moved, failed, false)
            }.start()
            return
        }
        if (pendingConsentQueue.isNotEmpty()) {
            // Android 10 per-item consent.
            val (id, _) = pendingConsentQueue.removeAt(0)
            if (!approved) {
                // The user said no: stop asking. Everything still
                // queued counts as declined, not silently retried.
                val rest = pendingConsentQueue.map { it.first to "Approval declined." }
                pendingConsentQueue = mutableListOf()
                finishMove(call, pendingMoved, pendingFailed + (id to "Approval declined.") + rest, true)
                return
            }
            Thread {
                try {
                    if (updateRelativePath(id)) pendingMoved.add(id)
                    else pendingFailed.add(id to "Android would not move this photo.")
                } catch (e: Exception) {
                    pendingFailed.add(id to (e.message ?: "Move failed."))
                }
                launchNextConsent()
            }.start()
        }
    }

    private fun finishMove(
        call: PluginCall,
        moved: List<Long>,
        failed: List<Pair<Long, String>>,
        cancelled: Boolean,
        mode: String = "approval"
    ) {
        pendingMoveCall = null
        pendingMoved = mutableListOf()
        pendingFailed = mutableListOf()
        pendingBatchIds = emptyList()
        pendingConsentQueue = mutableListOf()
        moveRunning.set(false)
        call.resolve(moveSummary(moved, failed, cancelled, mode))
    }

    private fun moveSummary(
        moved: List<Long>,
        failed: List<Pair<Long, String>>,
        cancelled: Boolean,
        mode: String = "approval"
    ): JSObject {
        val movedArr = JSArray()
        for (id in moved) movedArr.put(id)
        val failedArr = JSArray()
        for ((id, reason) in failed) {
            failedArr.put(JSObject().put("id", id).put("reason", reason))
        }
        return JSObject()
            .put("moved", movedArr)
            .put("failed", failedArr)
            .put("cancelled", cancelled)
            .put("mode", mode)
    }

    private fun readIds(call: PluginCall): List<Long> {
        val arr = call.getArray("ids") ?: return emptyList()
        val ids = mutableListOf<Long>()
        for (i in 0 until arr.length()) {
            // JS numbers arrive as Integer/Long/Double depending on
            // size; MediaStore ids are longs.
            when (val v = arr.opt(i)) {
                is Number -> ids.add(v.toLong())
                is String -> v.toLongOrNull()?.let { ids.add(it) }
            }
        }
        return ids
    }

    private fun activityOrNull(): Activity? {
        return try {
            context as? Activity
        } catch (e: Exception) {
            null
        }
    }
}
