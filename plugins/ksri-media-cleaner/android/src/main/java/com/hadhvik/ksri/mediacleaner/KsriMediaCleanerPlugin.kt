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
import android.media.MediaMetadataRetriever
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
import java.util.Locale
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
// Same routing for the one batch delete-approval dialog
// (createDeleteRequest) used only by KsriDelete-empty.
private const val DELETE_REQUEST_CODE = 4712

/**
 * KsriMediaCleaner — photo-cleanup tools for Ksri.
 *
 * The user asked for a button that "clears the similar duplicate
 * images automatically, compares them and finds the best one and
 * keeps the best one in the folder and the rest should go to
 * delete folder", scanning ALL phone photos, then chose "build
 * all" of five more cleanup tools. Settings -> Clean up photos
 * is now a hub: duplicate images, KsriDelete review, blurry
 * photos, screenshots, biggest files, video duplicates. This
 * plugin is the native half; grouping / best-pick / filtering /
 * UI live in www/app.js (openPhotoCleanup and friends). Every
 * tool is review-first; except KsriDelete-empty, tools only
 * MOVE items into Pictures/KsriDelete.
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
 *  - moveToDeleteFolder({ items }): moves images/videos into
 *    Pictures/KsriDelete. Two modes:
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
 *  - Hub tools: cleanupSummary / listDeleteFolder /
 *    listScreenshots / listBiggest are metadata queries;
 *    scanBlur (Laplacian-variance blur score, cached) and
 *    scanVideos (frame dHash, cached) stream "cleanupBatch"
 *    events like scanImages. restoreFromDeleteFolder moves
 *    KsriDelete items back to Pictures/Movies (original folder
 *    is not tracked). deleteFromDeleteFolder is the ONLY
 *    permanent-delete path, fenced by re-verifying every item's
 *    live row is inside Pictures/KsriDelete before deleting:
 *    dialog-free with All-files access, otherwise one batch
 *    createDeleteRequest dialog on Android 11+.
 *
 * JS API (see www/app.js, openPhotoCleanup):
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
 *   moveToDeleteFolder({ items: [{ id, kind }] })  (or { ids })
 *       -> Promise<{ moved, movedItems,
 *                    failed: [{ id, kind, reason }],
 *                    cancelled, mode }>
 *   checkVideoAccess() / requestVideoAccess() -> { state, sdk }
 *   cleanupSummary() -> Promise<{ deleteCount, deleteBytes,
 *       screenshotCount, screenshotBytes, biggestBytes }>
 *   listDeleteFolder() / listScreenshots()
 *       -> Promise<{ items, totalBytes }>
 *   listBiggest({ limit }) -> Promise<{ items }>
 *   scanBlur() / scanVideos() -> like scanImages, streaming
 *       "cleanupBatch" events; blur items add `blur`, video
 *       items add frame `hash` + `duration`
 *   listChatMedia() -> chat-app photos/videos with `chatApp`
 *   storageDashboard() -> metadata-only totals, top folders
 *       and years, reclaimable piles (no decoding)
 *   scanBurst() -> items add `burst` = "dHash:blurScore"
 *   scanExposure() -> items add `exposure` =
 *       "meanLuminance,darkFraction,brightFraction"
 *   listBiggestVideos({ limit }) -> largest videos (compressor)
 *   listDownloads() -> Download-folder files, All-files only
 *   moveDownloadsToDeleteFolder({ names }) -> like move summary
 *   restoreFromDeleteFolder({ items }) -> like moveToDeleteFolder
 *   deleteFromDeleteFolder({ items })
 *       -> Promise<{ deleted, deletedItems, failed,
 *                    cancelled, mode }>
 * Events:
 *   "scanBatch" { items: [...], scanned, total }
 *     item = { id, kind, name, path, size, width, height,
 *              dateTaken, dateAdded, hash }
 *   "cleanupBatch" { tool, items, scanned, total }
 *
 * HONEST LIMITS — do not claim otherwise: none of this is proven
 * until it runs on the phone (permission dialogs, real gallery
 * scans, approval/delete dialogs, actual moves/deletes, gallery
 * sync). dHash catches resized / recompressed / re-saved copies;
 * a cropped or heavily edited copy may not group even at the
 * loosest JS sensitivity. Blur score is a heuristic (dark or
 * intentionally soft photos score low too) and its threshold
 * needs real-photo proof; screenshot detection depends on the
 * phone's folder/name conventions; video frame hashes may
 * disagree for re-encoded copies. Partial access (Android 14+
 * "Select photos") scans only the selected media, and the UI
 * says so prominently.
 */
@CapacitorPlugin(
    name = "KsriMediaCleaner",
    requestCodes = [WRITE_REQUEST_CODE, DELETE_REQUEST_CODE],
    permissions = [
        Permission(strings = [Manifest.permission.READ_MEDIA_IMAGES], alias = "photos"),
        Permission(strings = [Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED], alias = "photosPartial"),
        Permission(strings = [Manifest.permission.READ_EXTERNAL_STORAGE], alias = "storage"),
        Permission(strings = [Manifest.permission.READ_MEDIA_VIDEO], alias = "videos")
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
        private const val PREF_VIDEO_ASKED = "video_perm_asked"
        private const val BATCH_SIZE = 200
        // Hash cache (see loadHashCache). The version in the file
        // header must bump whenever the hash computation changes,
        // so stale hashes from an older method are never reused:
        // v2 = EXIF-orientation-consistent decode on every path.
        private const val CACHE_FILE = "ksri-dup-hash-cache.tsv"
        private const val CACHE_HEADER = "#ksri-dup-hash-cache v2"
        private const val MAX_CACHE_ENTRIES = 60000
        // Blur-score and video-frame-hash caches reuse the hash
        // cache format (id/modified/size/seen/value); blur values
        // are decimal scores, video values are dHash hex like
        // image hashes. Separate files so neither invalidates the
        // image hash cache.
        private const val BLUR_CACHE_FILE = "ksri-blur-cache.tsv"
        private const val BLUR_CACHE_HEADER = "#ksri-blur-cache v1"
        private const val VIDEO_CACHE_FILE = "ksri-video-hash-cache.tsv"
        private const val VIDEO_CACHE_HEADER = "#ksri-video-hash-cache v1"
        // Brightness cache: value is "mean,darkFraction,brightFraction"
        // over a 128px decode. Burst cache: "dHash:blurScore" so a
        // burst scan reuses one combined lookup, while its value
        // builder still consults the image-hash and blur caches.
        private const val EXPOSURE_CACHE_FILE = "ksri-exposure-cache.tsv"
        private const val EXPOSURE_CACHE_HEADER = "#ksri-exposure-cache v1"
        private const val BURST_CACHE_FILE = "ksri-burst-cache.tsv"
        private const val BURST_CACHE_HEADER = "#ksri-burst-cache v1"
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
    private var pendingMoved = mutableListOf<MediaRef>()
    private var pendingFailed = mutableListOf<Pair<MediaRef, String>>()
    // Android 11+: items covered by the one batch write request.
    private var pendingBatchRefs = listOf<MediaRef>()
    // Android 10: (item, consent intent sender) pairs still to ask.
    private var pendingConsentQueue =
        mutableListOf<Pair<MediaRef, android.content.IntentSender>>()
    // Destination folder per pending item (KsriDelete for cleanup
    // moves, Pictures/Movies for restore), kept across the dialog.
    private var pendingDestPaths = mapOf<MediaRef, String>()
    // Same one-dialog pattern for permanent delete from KsriDelete
    // (the only permanent-delete path in the plugin).
    private var pendingDeleteCall: PluginCall? = null
    private var pendingDeleted = mutableListOf<MediaRef>()
    private var pendingDeleteFailed = mutableListOf<Pair<MediaRef, String>>()
    private var pendingDeleteBatchRefs = listOf<MediaRef>()
    private var pendingDeleteConsentQueue =
        mutableListOf<Pair<MediaRef, android.content.IntentSender>>()

    /* One media item: images and videos live in different
       MediaStore collections but share column names, so most of
       the machinery below is parameterised by this ref. */
    private data class MediaRef(val id: Long, val isVideo: Boolean) {
        val kind: String get() = if (isVideo) "video" else "image"
    }

    private fun collectionUri(isVideo: Boolean): Uri {
        return if (isVideo) MediaStore.Video.Media.EXTERNAL_CONTENT_URI
        else MediaStore.Images.Media.EXTERNAL_CONTENT_URI
    }

    private fun itemUri(ref: MediaRef): Uri {
        return ContentUris.withAppendedId(collectionUri(ref.isVideo), ref.id)
    }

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

    /* Video access mirrors photo access (READ_MEDIA_VIDEO on
       Android 13+, partial "Select photos and videos" on 14+,
       legacy storage below). The video/biggest/delete-folder
       tools need it to see videos at all; without it they degrade
       to images-only and the UI says so. */
    @PluginMethod
    fun checkVideoAccess(call: PluginCall) {
        call.resolve(videoAccessState())
    }

    @PluginMethod
    fun requestVideoAccess(call: PluginCall) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .edit().putBoolean(PREF_VIDEO_ASKED, true).apply()
        val alias = if (Build.VERSION.SDK_INT >= 33) "videos" else "storage"
        requestPermissionForAlias(alias, call, "videoAccessCallback")
    }

    @PermissionCallback
    private fun videoAccessCallback(call: PluginCall?) {
        call?.resolve(videoAccessState())
    }

    private fun videoAccessState(): JSObject {
        val sdk = Build.VERSION.SDK_INT
        val asked = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            .getBoolean(PREF_VIDEO_ASKED, false)
        val state = when {
            sdk >= 33 && hasPerm(Manifest.permission.READ_MEDIA_VIDEO) -> "granted"
            sdk >= 34 && hasPerm(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED) -> "partial"
            sdk <= 32 && hasPerm(Manifest.permission.READ_EXTERNAL_STORAGE) -> "granted"
            asked -> "denied"
            else -> "prompt"
        }
        return JSObject().put("state", state).put("sdk", sdk)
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
    private fun loadHashCache(): ConcurrentHashMap<Long, CacheEntry> =
        loadValueCache(CACHE_FILE, CACHE_HEADER) { it.length == 16 }

    private fun loadValueCache(
        fileName: String,
        header: String,
        validValue: (String) -> Boolean
    ): ConcurrentHashMap<Long, CacheEntry> {
        val cache = ConcurrentHashMap<Long, CacheEntry>()
        try {
            val file = File(context.filesDir, fileName)
            if (!file.isFile) return cache
            file.bufferedReader().useLines { lines ->
                var first = true
                for (line in lines) {
                    if (first) {
                        first = false
                        if (line.trim() != header) return cache
                        continue
                    }
                    val parts = line.split('\t')
                    if (parts.size != 5) continue
                    val id = parts[0].toLongOrNull() ?: continue
                    val modified = parts[1].toLongOrNull() ?: continue
                    val size = parts[2].toLongOrNull() ?: continue
                    val seen = parts[3].toLongOrNull() ?: continue
                    val hash = parts[4]
                    if (!validValue(hash)) continue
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
    private fun saveHashCache(cache: ConcurrentHashMap<Long, CacheEntry>) =
        saveValueCache(cache, CACHE_FILE, CACHE_HEADER)

    private fun saveValueCache(
        cache: ConcurrentHashMap<Long, CacheEntry>,
        fileName: String,
        header: String
    ) {
        try {
            var entries = cache.entries.map { it.key to it.value }
            if (entries.size > MAX_CACHE_ENTRIES) {
                entries = entries.sortedByDescending { it.second.lastSeen }
                    .take(MAX_CACHE_ENTRIES)
            }
            val tmp = File(context.filesDir, "$fileName.tmp")
            tmp.bufferedWriter().use { out ->
                out.write(header)
                out.newLine()
                for ((id, entry) in entries) {
                    out.write(
                        "$id\t${entry.dateModified}\t${entry.size}" +
                            "\t${entry.lastSeen}\t${entry.hash}"
                    )
                    out.newLine()
                }
            }
            val dest = File(context.filesDir, fileName)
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
        val name: String,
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
                            .put("kind", "image")
                            .put("name", row.name)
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
            MediaStore.Images.Media.DISPLAY_NAME,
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
            val nameCol = c.getColumnIndex(MediaStore.Images.Media.DISPLAY_NAME)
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
                        name = if (nameCol >= 0) c.getString(nameCol) ?: "" else "",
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
        return hashBitmap(bmp)
    }

    /* Video frame hash: same dHash over a representative frame
       (system thumbnail, or a mid-video frame via the retriever).
       Copies of the same video land within a few bits; JS also
       requires duration and aspect ratio to agree, so duration
       alone never groups different videos. */
    private fun videoFrameHash(id: Long, durationMs: Long): String? {
        val bmp = decodeSmall(id, 64, isVideo = true, durationMs = durationMs) ?: return null
        return hashBitmap(bmp)
    }

    private fun hashBitmap(bmp: Bitmap): String? {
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
    private fun decodeSmall(
        id: Long,
        maxDim: Int,
        isVideo: Boolean = false,
        durationMs: Long = 0L
    ): Bitmap? {
        val uri = ContentUris.withAppendedId(collectionUri(isVideo), id)
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                return context.contentResolver.loadThumbnail(uri, Size(maxDim, maxDim), null)
            } catch (e: Exception) {
                // Fall through to a manual decode below.
            }
        }
        if (isVideo) {
            // Pre-Android-10 (or thumbnail failure): pull a frame
            // from the middle of the video — the first frame is
            // often black or a fade-in and hashes like nothing.
            return videoFrameBitmap(uri, durationMs, maxDim)
        }
        sampledDecode(uri, maxDim)?.let { return applyExifOrientation(uri, it) }
        sampledDecodeFd(uri, maxDim)?.let { return applyExifOrientation(uri, it) }
        return null
    }

    private fun videoFrameBitmap(uri: Uri, durationMs: Long, maxDim: Int): Bitmap? {
        var retriever: MediaMetadataRetriever? = null
        return try {
            retriever = MediaMetadataRetriever()
            retriever.setDataSource(context, uri)
            val atUs = if (durationMs > 0) durationMs * 500L else 0L // halfway, in µs
            val frame = retriever.getFrameAtTime(atUs, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: retriever.getFrameAtTime(0L, MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
                ?: return null
            val scale = maxDim.toFloat() / maxOf(frame.width, frame.height).coerceAtLeast(1)
            if (scale >= 1f) frame else {
                val scaled = Bitmap.createScaledBitmap(
                    frame,
                    (frame.width * scale).toInt().coerceAtLeast(1),
                    (frame.height * scale).toInt().coerceAtLeast(1),
                    true
                )
                if (scaled !== frame) frame.recycle()
                scaled
            }
        } catch (e: Exception) {
            null
        } finally {
            try { retriever?.release() } catch (e: Exception) { /* ignore */ }
        }
    }

    /* Blur score: variance of the Laplacian (edge energy) over a
       256px grayscale decode. Sharp, detailed photos score in
       the hundreds or more; out-of-focus or shaky shots have
       little edge energy and score low. It is a heuristic, not
       proof: dark, foggy or intentionally soft photos also score
       low, which is why the UI is review-first with a
       conservative default threshold and the blurriest first. */
    private fun blurScore(id: Long): Double? {
        val bmp = decodeSmall(id, 256) ?: return null
        try {
            val w = bmp.width
            val h = bmp.height
            if (w < 3 || h < 3) return null
            val pixels = IntArray(w * h)
            bmp.getPixels(pixels, 0, w, 0, 0, w, h)
            val gray = IntArray(w * h) { luminance(pixels[it]) }
            var sum = 0.0
            var sumSq = 0.0
            var count = 0L
            for (y in 1 until h - 1) {
                val row = y * w
                for (x in 1 until w - 1) {
                    val i = row + x
                    val lap = (gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] -
                        4 * gray[i]).toDouble()
                    sum += lap
                    sumSq += lap * lap
                    count++
                }
            }
            if (count == 0L) return null
            val mean = sum / count
            val variance = sumSq / count - mean * mean
            return if (variance.isFinite() && variance >= 0) variance else null
        } finally {
            bmp.recycle()
        }
    }

    /* Brightness analysis for the dark/overexposed finder: mean
       luminance plus the fraction of near-black (<=16) and
       near-white (>=240) pixels over a 128px decode. Mean alone
       misses a mostly-black frame with one bright window (and the
       reverse), so JS classifies on mean OR extreme-pixel
       fraction. Genuine night photos will appear as dark — the UI
       is review-first and says so. */
    private fun brightnessScore(id: Long): String? {
        val bmp = decodeSmall(id, 128) ?: return null
        try {
            val w = bmp.width
            val h = bmp.height
            if (w < 1 || h < 1) return null
            val pixels = IntArray(w * h)
            bmp.getPixels(pixels, 0, w, 0, 0, w, h)
            var sum = 0L
            var dark = 0L
            var bright = 0L
            for (pixel in pixels) {
                val lum = luminance(pixel)
                sum += lum
                if (lum <= 16) dark++
                if (lum >= 240) bright++
            }
            val count = pixels.size.toDouble()
            return String.format(
                Locale.US, "%.2f,%.4f,%.4f",
                sum / count, dark / count, bright / count
            )
        } finally {
            bmp.recycle()
        }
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

    /* ---------------- cleanup tools: listing & scans ----------------
       The hub tools beyond duplicate images. Listing tools
       (KsriDelete review, screenshots, biggest files, summary)
       are metadata queries only — no decoding. Scan tools
       (blurry photos, video duplicates) decode per item on a
       thread pool, stream "cleanupBatch" events tagged with the
       tool name, and cache their scores/hashes like the image
       hash cache so repeat scans are fast. Everything except
       KsriDelete-empty only ever MOVES items into KsriDelete
       through moveToDeleteFolder below. */

    private data class MediaRowFull(
        val id: Long,
        val isVideo: Boolean,
        val name: String,
        val path: String,
        val size: Long,
        val width: Int,
        val height: Int,
        val dateTaken: Long,
        val dateAdded: Long,
        val dateModified: Long,
        val duration: Long
    ) {
        fun toJS(): JSObject {
            return JSObject()
                .put("id", id)
                .put("kind", if (isVideo) "video" else "image")
                .put("name", name)
                .put("path", path)
                .put("size", size)
                .put("width", width)
                .put("height", height)
                .put("dateTaken", dateTaken)
                .put("dateAdded", dateAdded)
                .put("duration", duration)
        }
    }

    /* Metadata query over one collection. onlyDeleteFolder limits
       to Pictures/KsriDelete (the review tool); otherwise the
       delete folder is excluded (every other tool), matching the
       duplicate scan. Trashed/pending items are never listed. */
    private fun queryMedia(
        isVideo: Boolean,
        onlyDeleteFolder: Boolean,
        limit: Int = 0,
        orderBySizeDesc: Boolean = false
    ): List<MediaRowFull> {
        val sdk = Build.VERSION.SDK_INT
        val projection = mutableListOf(
            MediaStore.MediaColumns._ID,
            MediaStore.MediaColumns.DISPLAY_NAME,
            MediaStore.MediaColumns.SIZE,
            MediaStore.MediaColumns.WIDTH,
            MediaStore.MediaColumns.HEIGHT,
            MediaStore.MediaColumns.DATE_ADDED,
            MediaStore.MediaColumns.DATE_MODIFIED
        )
        if (sdk >= 29) {
            projection.add(MediaStore.MediaColumns.RELATIVE_PATH)
            projection.add(MediaStore.MediaColumns.DATE_TAKEN)
        } else {
            @Suppress("DEPRECATION")
            projection.add(MediaStore.MediaColumns.DATA)
        }
        if (isVideo && sdk >= 29) projection.add(MediaStore.Video.Media.DURATION)
        val selectionParts = mutableListOf<String>()
        if (sdk >= 29) {
            if (onlyDeleteFolder) {
                selectionParts.add(
                    "(${MediaStore.MediaColumns.RELATIVE_PATH} = ? OR " +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} = ? OR " +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} LIKE ?)"
                )
            } else {
                selectionParts.add(
                    "(${MediaStore.MediaColumns.RELATIVE_PATH} IS NULL OR (" +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} != ? AND " +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} != ? AND " +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} NOT LIKE ?))"
                )
            }
            selectionParts.add("${MediaStore.MediaColumns.IS_PENDING} = 0")
        }
        if (sdk >= 30) selectionParts.add("${MediaStore.MediaColumns.IS_TRASHED} = 0")
        val selection = if (selectionParts.isEmpty()) null
            else selectionParts.joinToString(" AND ")
        val selectionArgs = if (sdk >= 29) arrayOf(
            DELETE_RELATIVE_PATH, "$DELETE_RELATIVE_PATH/", "$DELETE_RELATIVE_PATH/%"
        ) else null
        var sort = if (orderBySizeDesc) "${MediaStore.MediaColumns.SIZE} DESC"
            else "${MediaStore.MediaColumns._ID} ASC"
        if (limit > 0) sort += " LIMIT $limit"
        val rows = mutableListOf<MediaRowFull>()
        val cursor = try {
            context.contentResolver.query(
                collectionUri(isVideo), projection.toTypedArray(),
                selection, selectionArgs, sort
            )
        } catch (e: Exception) {
            null
        } ?: return rows
        cursor.use { c ->
            fun col(name: String) = c.getColumnIndex(name)
            val idCol = col(MediaStore.MediaColumns._ID)
            val nameCol = col(MediaStore.MediaColumns.DISPLAY_NAME)
            val sizeCol = col(MediaStore.MediaColumns.SIZE)
            val widthCol = col(MediaStore.MediaColumns.WIDTH)
            val heightCol = col(MediaStore.MediaColumns.HEIGHT)
            val addedCol = col(MediaStore.MediaColumns.DATE_ADDED)
            val modifiedCol = col(MediaStore.MediaColumns.DATE_MODIFIED)
            val pathCol = if (sdk >= 29) col(MediaStore.MediaColumns.RELATIVE_PATH) else -1
            @Suppress("DEPRECATION")
            val dataCol = if (sdk < 29) col(MediaStore.MediaColumns.DATA) else -1
            val takenCol = if (sdk >= 29) col(MediaStore.MediaColumns.DATE_TAKEN) else -1
            val durationCol = if (isVideo && sdk >= 29) col(MediaStore.Video.Media.DURATION) else -1
            while (c.moveToNext()) {
                val path = when {
                    pathCol >= 0 -> c.getString(pathCol) ?: ""
                    dataCol >= 0 -> folderOf(c.getString(dataCol) ?: "")
                    else -> ""
                }
                val inDelete = isDeleteFolderPath(path)
                if (onlyDeleteFolder != inDelete && sdk < 29) continue
                if (!onlyDeleteFolder && inDelete) continue
                if (onlyDeleteFolder && !inDelete) continue
                rows.add(
                    MediaRowFull(
                        id = c.getLong(idCol),
                        isVideo = isVideo,
                        name = if (nameCol >= 0) c.getString(nameCol) ?: "" else "",
                        path = path,
                        size = if (sizeCol >= 0) c.getLong(sizeCol) else 0L,
                        width = if (widthCol >= 0) c.getInt(widthCol) else 0,
                        height = if (heightCol >= 0) c.getInt(heightCol) else 0,
                        dateTaken = if (takenCol >= 0) c.getLong(takenCol) else 0L,
                        dateAdded = if (addedCol >= 0) c.getLong(addedCol) * 1000L else 0L,
                        dateModified = if (modifiedCol >= 0) c.getLong(modifiedCol) else 0L,
                        duration = if (durationCol >= 0) c.getLong(durationCol) else 0L
                    )
                )
            }
        }
        return rows
    }

    /* Screenshot detection, mirrored in JS (isScreenshotItem in
       www/app.js — keep the two in sync; JS re-checks every item
       this returns). Folder names cover the common OEM layouts
       (Pictures/Screenshots, DCIM/Screenshots, ScreenCapture…);
       file names cover Screenshot_2024…, Screen_Shot…, etc. */
    private fun isScreenshot(name: String, path: String): Boolean {
        val segments = path.replace('\\', '/').lowercase().split('/')
            .map { it.replace(" ", "").replace("_", "").replace("-", "") }
        if (segments.any {
                it == "screenshots" || it == "screenshot" ||
                    it == "screencapture" || it == "screencaptures" ||
                    it == "screenrecordings" && name.lowercase().endsWith(".png")
            }) return true
        val n = name.lowercase()
        return n.startsWith("screenshot") || n.startsWith("screen_shot") ||
            n.startsWith("screen-shot") || n.startsWith("screen shot") ||
            n.startsWith("screencapture") || n.startsWith("screen_capture")
    }


    /* Chat-app media detection, mirrored in JS (chatAppForItem in
       www/app.js — keep in sync; JS re-checks every item). Exact
       folder-segment sequences only, so lookalikes such as
       "WhatsApp Images Old" or "MyWhatsApp" never match. Covered:
       WhatsApp + WhatsApp Business (current Android/media layout
       and the legacy WhatsApp/Media + Pictures/WhatsApp layouts),
       Telegram, Signal, Messenger, Instagram, Snapchat, Discord
       (Pictures/Movies app folders plus their Android/media
       layouts where those are standard). Other apps' private
       folders are not guessed at. */
    private fun chatAppFor(name: String, path: String): String? {
        val seg = path.replace('\\', '/').lowercase().split('/')
            .map { it.trim() }.filter { it.isNotEmpty() }
        fun hasSeq(vararg seq: String): Boolean {
            if (seq.size > seg.size) return false
            for (start in 0..seg.size - seq.size) {
                var ok = true
                for (i in seq.indices) if (seg[start + i] != seq[i]) { ok = false; break }
                if (ok) return true
            }
            return false
        }
        return when {
            hasSeq("android", "media", "com.whatsapp.w4b") ||
                hasSeq("whatsapp business", "media") -> "WhatsApp Business"
            hasSeq("android", "media", "com.whatsapp", "whatsapp", "media") ||
                hasSeq("whatsapp", "media", "whatsapp images") ||
                hasSeq("whatsapp", "media", "whatsapp video") ||
                hasSeq("whatsapp", "media", "whatsapp animated gifs") ||
                hasSeq("pictures", "whatsapp") ||
                hasSeq("movies", "whatsapp") -> "WhatsApp"
            hasSeq("android", "media", "org.telegram.messenger") ||
                hasSeq("android", "media", "org.thunderdog.challegram") ||
                hasSeq("pictures", "telegram") ||
                hasSeq("movies", "telegram") ||
                hasSeq("telegram", "telegram images") ||
                hasSeq("telegram", "telegram video") -> "Telegram"
            hasSeq("android", "media", "org.thoughtcrime.securesms") ||
                hasSeq("pictures", "signal") ||
                hasSeq("movies", "signal") -> "Signal"
            hasSeq("android", "media", "com.facebook.orca") ||
                hasSeq("pictures", "messenger") ||
                hasSeq("movies", "messenger") -> "Messenger"
            hasSeq("android", "media", "com.instagram.android") ||
                hasSeq("pictures", "instagram") ||
                hasSeq("movies", "instagram") ||
                hasSeq("dcim", "instagram") -> "Instagram"
            hasSeq("pictures", "snapchat") ||
                hasSeq("movies", "snapchat") -> "Snapchat"
            hasSeq("pictures", "discord") ||
                hasSeq("movies", "discord") -> "Discord"
            else -> null
        }
    }

    @PluginMethod
    fun listChatMedia(call: PluginCall) {
        Thread {
            try {
                val items = (queryMedia(false, false) + queryMedia(true, false))
                    .mapNotNull { row ->
                        val app = chatAppFor(row.name, row.path) ?: return@mapNotNull null
                        row.toJS().put("chatApp", app)
                    }
                val arr = JSArray()
                for (item in items) arr.put(item)
                call.resolve(JSObject().put("items", arr))
            } catch (e: Exception) {
                call.reject("Could not list chat-app media: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    /* Storage dashboard: metadata aggregation only — no image is
       decoded, and only totals/top lists cross the bridge, so it
       opens fast even on a huge gallery. Totals include
       KsriDelete (it still occupies space); folder/year lists
       exclude it so reclaimable piles are not double-counted. */
    @PluginMethod
    fun storageDashboard(call: PluginCall) {
        Thread {
            try {
                val images = queryMedia(false, false)
                val videos = queryMedia(true, false)
                val deleteItems = queryMedia(false, true) + queryMedia(true, true)
                val library = images + videos
                val screenshots = images.filter { isScreenshot(it.name, it.path) }
                val chat = library.filter { chatAppFor(it.name, it.path) != null }
                fun aggregate(rows: List<MediaRowFull>, key: (MediaRowFull) -> String): JSArray {
                    val byKey = mutableMapOf<String, LongArray>() // count, bytes
                    for (row in rows) {
                        val entry = byKey.getOrPut(key(row)) { longArrayOf(0L, 0L) }
                        entry[0]++
                        entry[1] += row.size
                    }
                    val arr = JSArray()
                    byKey.entries.sortedByDescending { it.value[1] }.take(8).forEach { (name, v) ->
                        arr.put(
                            JSObject().put("name", name)
                                .put("count", v[0]).put("bytes", v[1])
                        )
                    }
                    return arr
                }
                val calendar = java.util.Calendar.getInstance()
                fun yearOf(row: MediaRowFull): String {
                    val time = maxOf(row.dateTaken, row.dateAdded)
                    if (time <= 0) return "Unknown year"
                    calendar.timeInMillis = time
                    return calendar.get(java.util.Calendar.YEAR).toString()
                }
                call.resolve(
                    JSObject()
                        .put("imageCount", images.size)
                        .put("imageBytes", images.sumOf { it.size })
                        .put("videoCount", videos.size)
                        .put("videoBytes", videos.sumOf { it.size })
                        .put("totalCount", library.size + deleteItems.size)
                        .put("totalBytes", library.sumOf { it.size } + deleteItems.sumOf { it.size })
                        .put("deleteCount", deleteItems.size)
                        .put("deleteBytes", deleteItems.sumOf { it.size })
                        .put("screenshotCount", screenshots.size)
                        .put("screenshotBytes", screenshots.sumOf { it.size })
                        .put("chatCount", chat.size)
                        .put("chatBytes", chat.sumOf { it.size })
                        .put("biggestBytes", library.maxOfOrNull { it.size } ?: 0L)
                        .put("folders", aggregate(library) {
                            it.path.trim('/').ifEmpty { "(root)" }
                        })
                        .put("years", aggregate(library) { yearOf(it) })
                )
            } catch (e: Exception) {
                call.reject("Could not summarise storage: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    /* Cheap hub counts: metadata queries only, no decoding.
       Videos are included only when video access lets us see
       them; the UI wording reflects the visible library. */
    @PluginMethod
    fun cleanupSummary(call: PluginCall) {
        Thread {
            try {
                val deleteItems = queryMedia(false, true) + queryMedia(true, true)
                val screenshots = queryMedia(false, false)
                    .filter { isScreenshot(it.name, it.path) }
                val biggest = (queryMedia(false, false, 1, true) +
                    queryMedia(true, false, 1, true)).maxOfOrNull { it.size } ?: 0L
                val chat = (queryMedia(false, false) + queryMedia(true, false))
                    .filter { chatAppFor(it.name, it.path) != null }
                /* Compressor + downloads hub counts. Downloads are
                   only countable with All-files access; without it
                   downloadsAvailable=false and the card says so
                   instead of showing a misleading zero. */
                val biggestVideo = queryMedia(true, false, 1, true)
                    .maxOfOrNull { it.size } ?: 0L
                val downloadsAvailable = hasAllFilesAccess()
                val downloadEntries = if (downloadsAvailable) {
                    listDownloadEntries().first
                } else emptyList()
                call.resolve(
                    JSObject()
                        .put("deleteCount", deleteItems.size)
                        .put("deleteBytes", deleteItems.sumOf { it.size })
                        .put("screenshotCount", screenshots.size)
                        .put("screenshotBytes", screenshots.sumOf { it.size })
                        .put("biggestBytes", biggest)
                        .put("chatCount", chat.size)
                        .put("chatBytes", chat.sumOf { it.size })
                        .put("biggestVideoBytes", biggestVideo)
                        .put("downloadsAvailable", downloadsAvailable)
                        .put("downloadsCount", downloadEntries.size)
                        .put("downloadsBytes", downloadEntries.sumOf { it.size })
                )
            } catch (e: Exception) {
                call.reject("Could not summarise your photos: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    @PluginMethod
    fun listDeleteFolder(call: PluginCall) {
        Thread {
            try {
                val items = (queryMedia(false, true) + queryMedia(true, true))
                    .sortedByDescending { maxOf(it.dateTaken, it.dateAdded) }
                val arr = JSArray()
                for (item in items) arr.put(item.toJS())
                call.resolve(
                    JSObject()
                        .put("items", arr)
                        .put("totalBytes", items.sumOf { it.size })
                )
            } catch (e: Exception) {
                call.reject("Could not list the Delete folder: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    @PluginMethod
    fun listScreenshots(call: PluginCall) {
        Thread {
            try {
                val items = queryMedia(false, false)
                    .filter { isScreenshot(it.name, it.path) }
                    .sortedByDescending { maxOf(it.dateTaken, it.dateAdded) }
                val arr = JSArray()
                for (item in items) arr.put(item.toJS())
                call.resolve(
                    JSObject()
                        .put("items", arr)
                        .put("totalBytes", items.sumOf { it.size })
                )
            } catch (e: Exception) {
                call.reject("Could not list screenshots: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    @PluginMethod
    fun listBiggest(call: PluginCall) {
        val limit = (call.getInt("limit") ?: 100).coerceIn(1, 200)
        Thread {
            try {
                val items = (queryMedia(false, false, limit, true) +
                    queryMedia(true, false, limit, true))
                    .sortedByDescending { it.size }
                    .take(limit)
                val arr = JSArray()
                for (item in items) arr.put(item.toJS())
                call.resolve(JSObject().put("items", arr))
            } catch (e: Exception) {
                call.reject("Could not list your biggest files: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    /* ---------------- video compressor list + downloads cleanup ----
       Added for the Video compressor and Downloads cleanup hub
       tools (www/app.js). Compression itself lives in
       ksri-video-export (it already carries Media3 Transformer;
       this plugin stays androidx-free). This plugin supplies the
       biggest-videos list the compressor picks from, and the
       Download-folder listing/move, which need the All-files
       state and move machinery owned here. */

    /* Largest videos first, KsriDelete excluded — the compressor's
       pick list (same metadata shape as listBiggest). */
    @PluginMethod
    fun listBiggestVideos(call: PluginCall) {
        val limit = (call.getInt("limit") ?: 100).coerceIn(1, 200)
        Thread {
            try {
                val items = queryMedia(true, false, limit, true)
                    .sortedByDescending { it.size }
                    .take(limit)
                val arr = JSArray()
                for (item in items) arr.put(item.toJS())
                call.resolve(JSObject().put("items", arr))
            } catch (e: Exception) {
                call.reject("Could not list your biggest videos: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    /* Downloads cleanup. Scope is STRICTLY the primary shared
       storage Download folder, top level only: subdirectories are
       skipped (counted, never entered), hidden dotfiles are
       skipped, and symlinks whose real target leaves the folder
       are skipped — nothing outside Download can be listed or
       moved by this tool. Android's standard folder is "Download"
       (Environment.DIRECTORY_DOWNLOADS); some file managers label
       it "Downloads", so if Download does not exist but a
       Downloads folder does, that one is used and named in the
       result. If both exist, only Download is used.
       Listing/moving arbitrary files (APKs, PDFs, ZIPs...) needs
       All-files access: the MediaStore write-approval dialog only
       covers media items, and non-media files cannot be listed
       reliably without it. Without the grant this resolves
       available=false (never a misleading empty list) and the UI
       explains + offers the enable flow. */
    private fun downloadFolder(): File? {
        val root = primaryVolumeRoot() ?: return null
        @Suppress("DEPRECATION")
        val standard = File(root, Environment.DIRECTORY_DOWNLOADS)
        if (standard.isDirectory) return standard
        val alias = File(root, "Downloads")
        if (alias.isDirectory) return alias
        return standard
    }

    private data class DownloadEntry(
        val file: File,
        val name: String,
        val size: Long,
        val modifiedMs: Long
    )

    /* Top-level regular files directly inside the Download folder.
       Returns (entries, skippedDirectories, skippedOther). */
    private fun listDownloadEntries(): Triple<List<DownloadEntry>, Int, Int> {
        val dir = downloadFolder() ?: return Triple(emptyList(), 0, 0)
        if (!dir.isDirectory) return Triple(emptyList(), 0, 0)
        val dirCanonical = try {
            dir.canonicalFile
        } catch (e: Exception) {
            dir.absoluteFile
        }
        val children = try {
            dir.listFiles()
        } catch (e: Exception) {
            null
        } ?: return Triple(emptyList(), 0, 0)
        val entries = mutableListOf<DownloadEntry>()
        var skippedDirs = 0
        var skippedOther = 0
        for (child in children) {
            try {
                if (child.isDirectory) {
                    skippedDirs++
                    continue
                }
                if (!child.isFile || child.name.startsWith(".")) {
                    skippedOther++
                    continue
                }
                // Symlink fence: the real file must live directly
                // in the Download folder.
                val canonical = try {
                    child.canonicalFile
                } catch (e: Exception) {
                    child.absoluteFile
                }
                if (canonical.parentFile != dirCanonical) {
                    skippedOther++
                    continue
                }
                entries.add(
                    DownloadEntry(
                        file = canonical,
                        name = child.name,
                        size = canonical.length(),
                        modifiedMs = canonical.lastModified()
                    )
                )
            } catch (e: Exception) {
                skippedOther++
            }
        }
        return Triple(entries, skippedDirs, skippedOther)
    }

    @PluginMethod
    fun listDownloads(call: PluginCall) {
        Thread {
            try {
                val folder = downloadFolder()
                if (!hasAllFilesAccess()) {
                    call.resolve(
                        JSObject()
                            .put("available", false)
                            .put("supported", Build.VERSION.SDK_INT >= 30)
                            .put("folder", folder?.name ?: "Download")
                            .put("items", JSArray())
                            .put("totalCount", 0)
                            .put("totalBytes", 0L)
                    )
                    return@Thread
                }
                val (entries, skippedDirs, skippedOther) = listDownloadEntries()
                val sorted = entries.sortedByDescending { it.size }
                // Cap what crosses the bridge; totals still cover
                // every file so the header never understates.
                val cap = 5000
                val shown = sorted.take(cap)
                val arr = JSArray()
                shown.forEachIndexed { index, entry ->
                    val dot = entry.name.lastIndexOf('.')
                    arr.put(
                        JSObject()
                            .put("id", index)
                            .put("kind", "download")
                            .put("name", entry.name)
                            .put("path", folder?.name ?: "Download")
                            .put("size", entry.size)
                            .put("dateAdded", entry.modifiedMs)
                            .put("dateTaken", 0L)
                            .put(
                                "ext",
                                if (dot > 0) entry.name.substring(dot + 1).lowercase()
                                else ""
                            )
                    )
                }
                call.resolve(
                    JSObject()
                        .put("available", true)
                        .put("supported", true)
                        .put("folder", folder?.name ?: "Download")
                        .put("items", arr)
                        .put("totalCount", entries.size)
                        .put("totalBytes", entries.sumOf { it.size })
                        .put("truncated", sorted.size > cap)
                        .put("skippedDirectories", skippedDirs)
                        .put("skippedOther", skippedOther)
                )
            } catch (e: Exception) {
                call.reject("Could not list your Download folder: " + (e.message ?: "unknown error"))
            }
        }.start()
    }

    /* Move selected Download files into Pictures/KsriDelete.
       All-files access is required (see listDownloads); without
       it every item comes back failed with that reason — the
       approval-dialog mode cannot move non-media files and is
       never pretended to. Each name is re-validated here: plain
       file name only, real file directly inside the Download
       folder. Destination collisions auto-rename via
       uniqueDestination, the move itself is moveFileVerified
       (rename, else verified copy then remove source), and
       MediaStore is scanned afterwards so media files do not
       leave ghosts. Note: KsriDelete review lists photos/videos
       only, so non-media files moved here are reviewed in the
       Files app at Pictures/KsriDelete — the UI says so plainly.
       Nothing is permanently deleted. */
    @PluginMethod
    fun moveDownloadsToDeleteFolder(call: PluginCall) {
        val names = mutableListOf<String>()
        val arr = call.getArray("names")
        if (arr != null) {
            for (i in 0 until arr.length()) {
                arr.optString(i)?.takeIf { it.isNotBlank() }?.let { names.add(it) }
            }
        }
        val distinctNames = names.distinct()
        if (distinctNames.isEmpty()) {
            call.resolve(downloadMoveSummary(emptyList(), emptyList()))
            return
        }
        if (!hasAllFilesAccess()) {
            val reason = "Downloads cleanup needs All-files access, because " +
                "Android's approval dialog only covers photos and videos."
            call.resolve(
                downloadMoveSummary(
                    emptyList(),
                    distinctNames.map { it to reason },
                    mode = "unavailable"
                )
            )
            return
        }
        if (!moveRunning.compareAndSet(false, true)) {
            call.reject("A move is already in progress.")
            return
        }
        Thread {
            val moved = mutableListOf<String>()
            val failed = mutableListOf<Pair<String, String>>()
            try {
                val dir = downloadFolder()
                val root = primaryVolumeRoot()
                if (dir == null || !dir.isDirectory || root == null) {
                    failed.addAll(distinctNames.map {
                        it to "Android could not find the Download folder."
                    })
                } else {
                    val dirCanonical = try {
                        dir.canonicalFile
                    } catch (e: Exception) {
                        dir.absoluteFile
                    }
                    val destDir = File(root, DELETE_RELATIVE_PATH)
                    if (destDir.exists() && !destDir.isDirectory) {
                        failed.addAll(distinctNames.map {
                            it to "$DELETE_RELATIVE_PATH exists but is not a folder."
                        })
                    } else if (!destDir.isDirectory && !destDir.mkdirs() &&
                        !destDir.isDirectory
                    ) {
                        failed.addAll(distinctNames.map {
                            it to "Could not create the $DELETE_RELATIVE_PATH folder."
                        })
                    } else {
                        val scanPaths = mutableListOf<String>()
                        for (name in distinctNames) {
                            try {
                                if (!hasAllFilesAccess()) {
                                    failed.add(
                                        name to "All-files access was turned off before this file could be moved."
                                    )
                                    continue
                                }
                                // Name fence: a plain file name, no
                                // separators, no dotfiles, and the
                                // real file directly in Download.
                                if (name != File(name).name || name.startsWith(".")) {
                                    failed.add(name to "This file name was not accepted.")
                                    continue
                                }
                                val source = File(dir, name)
                                val canonical = try {
                                    source.canonicalFile
                                } catch (e: Exception) {
                                    source.absoluteFile
                                }
                                if (canonical.parentFile != dirCanonical || !canonical.isFile) {
                                    failed.add(name to "This file is no longer in the Download folder.")
                                    continue
                                }
                                val dest = uniqueDestination(
                                    destDir, name, MediaRef(-1L, false)
                                )
                                moveFileVerified(canonical, dest, name.hashCode().toLong())
                                moved.add(name)
                                scanPaths.add(canonical.absolutePath)
                                scanPaths.add(dest.absolutePath)
                            } catch (e: MoveFailure) {
                                failed.add(name to (e.message ?: "Move failed."))
                            } catch (e: Exception) {
                                failed.add(name to (e.message ?: "Move failed."))
                            }
                        }
                        if (scanPaths.isNotEmpty()) scanPaths(scanPaths.distinct())
                    }
                }
            } catch (e: Exception) {
                val remaining = distinctNames.filter {
                    it !in moved && failed.none { f -> f.first == it }
                }
                failed.addAll(remaining.map { it to (e.message ?: "Move failed.") })
            } finally {
                moveRunning.set(false)
            }
            call.resolve(downloadMoveSummary(moved, failed))
        }.start()
    }

    private fun downloadMoveSummary(
        moved: List<String>,
        failed: List<Pair<String, String>>,
        mode: String = "automatic"
    ): JSObject {
        val movedArr = JSArray()
        for (name in moved) movedArr.put(name)
        val failedArr = JSArray()
        for ((name, reason) in failed) {
            failedArr.put(JSObject().put("name", name).put("reason", reason))
        }
        return JSObject()
            .put("movedNames", movedArr)
            .put("failed", failedArr)
            .put("cancelled", false)
            .put("mode", mode)
    }
    /* ---------------- end compressor list + downloads -------------- */

    /* Shared streaming scan for blur + video duplicates: decode
       work on a thread pool, batched "cleanupBatch" events with
       live progress, cancellable via cancelScan, scores/hashes
       cached so repeat scans mostly hit the cache. `valueFor`
       returns the extra field to attach (blur score / frame
       hash) or null when the item could not be read. */
    private fun runCleanupScan(
        call: PluginCall,
        tool: String,
        rows: List<MediaRowFull>,
        cacheFile: String,
        cacheHeader: String,
        validValue: (String) -> Boolean,
        field: String,
        numericField: Boolean,
        valueFor: (MediaRowFull) -> String?
    ) {
        val total = rows.size
        val scanned = AtomicInteger(0)
        val skipped = AtomicInteger(0)
        val cachedCount = AtomicInteger(0)
        val batch = mutableListOf<JSObject>()
        val batchLock = Any()
        val cache = loadValueCache(cacheFile, cacheHeader, validValue)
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
                .put("tool", tool)
                .put("items", arr)
                .put("scanned", scanned.get())
                .put("total", total)
            mainHandler.post { notifyListeners("cleanupBatch", payload) }
        }
        val threads = Runtime.getRuntime().availableProcessors().coerceIn(4, 8)
        val pool = Executors.newFixedThreadPool(threads)
        try {
            val futures = rows.map { row ->
                pool.submit {
                    if (!scanCancelled.get()) {
                        val hit = cache[row.id]
                        val value: String?
                        if (hit != null && hit.dateModified == row.dateModified &&
                            hit.size == row.size
                        ) {
                            hit.lastSeen = now
                            cachedCount.incrementAndGet()
                            value = hit.hash
                        } else {
                            value = try { valueFor(row) } catch (e: Exception) { null }
                            if (value != null) {
                                cache[row.id] =
                                    CacheEntry(row.dateModified, row.size, now, value)
                            }
                        }
                        if (value == null) skipped.incrementAndGet()
                        val item = row.toJS()
                        if (value != null) {
                            if (numericField) item.put(field, value.toDoubleOrNull() ?: 0.0)
                            else item.put(field, value)
                        }
                        synchronized(batchLock) { batch.add(item) }
                        scanned.incrementAndGet()
                        emitBatch(false)
                    }
                }
            }
            for (f in futures) {
                try { f.get() } catch (e: Exception) { /* counted per item */ }
            }
        } finally {
            pool.shutdown()
        }
        emitBatch(true)
        saveValueCache(cache, cacheFile, cacheHeader)
        call.resolve(
            JSObject()
                .put("total", total)
                .put("scanned", scanned.get())
                .put("skipped", skipped.get())
                .put("cached", cachedCount.get())
                .put("cancelled", scanCancelled.get())
        )
    }

    private fun startCleanupScan(call: PluginCall, tool: String, body: () -> Unit) {
        if (!scanRunning.compareAndSet(false, true)) {
            call.reject("A scan is already running.")
            return
        }
        scanCancelled.set(false)
        Thread {
            try {
                body()
            } catch (e: Exception) {
                call.reject("Could not scan: " + (e.message ?: "unknown error"))
            } finally {
                scanRunning.set(false)
            }
        }.start()
    }

    @PluginMethod
    fun scanBlur(call: PluginCall) {
        startCleanupScan(call, "blur") {
            runCleanupScan(
                call, "blur", queryMedia(false, false),
                BLUR_CACHE_FILE, BLUR_CACHE_HEADER,
                { it.toDoubleOrNull() != null }, "blur", true
            ) { row -> blurScore(row.id)?.let { String.format(Locale.US, "%.3f", it) } }
        }
    }

    @PluginMethod
    fun scanVideos(call: PluginCall) {
        startCleanupScan(call, "videos") {
            runCleanupScan(
                call, "videos", queryMedia(true, false),
                VIDEO_CACHE_FILE, VIDEO_CACHE_HEADER,
                { it.length == 16 }, "hash", false
            ) { row -> videoFrameHash(row.id, row.duration) }
        }
    }

    @PluginMethod
    fun scanExposure(call: PluginCall) {
        startCleanupScan(call, "dark") {
            runCleanupScan(
                call, "dark", queryMedia(false, false),
                EXPOSURE_CACHE_FILE, EXPOSURE_CACHE_HEADER,
                { it.matches(Regex("""\d+(\.\d+)?,\d+(\.\d+)?,\d+(\.\d+)?""")) },
                "exposure", false
            ) { row -> brightnessScore(row.id) }
        }
    }

    /* Burst scan: every photo needs BOTH its dHash (similarity)
       and blur score (sharpness ranking). The combined value is
       cached as "hash:blur"; on a miss the existing image-hash
       and blur caches are consulted first, so running Duplicate
       images or Blurry photos beforehand makes this scan mostly
       cache hits. JS groups only time-close AND hash-similar
       shots and keeps the sharpest. */
    @PluginMethod
    fun scanBurst(call: PluginCall) {
        startCleanupScan(call, "burst") {
            val hashCache = loadHashCache()
            val blurCache = loadValueCache(BLUR_CACHE_FILE, BLUR_CACHE_HEADER) {
                it.toDoubleOrNull() != null
            }
            val now = System.currentTimeMillis()
            runCleanupScan(
                call, "burst", queryMedia(false, false),
                BURST_CACHE_FILE, BURST_CACHE_HEADER,
                { it.matches(Regex("""[0-9a-f]{16}:\d+(\.\d+)?""")) },
                "burst", false
            ) { row ->
                val hashHit = hashCache[row.id]
                val hash = if (hashHit != null &&
                    hashHit.dateModified == row.dateModified && hashHit.size == row.size
                ) {
                    hashHit.lastSeen = now
                    hashHit.hash
                } else {
                    perceptualHash(row.id)?.also {
                        hashCache[row.id] = CacheEntry(row.dateModified, row.size, now, it)
                    }
                } ?: return@runCleanupScan null
                val blurHit = blurCache[row.id]
                val blur = if (blurHit != null &&
                    blurHit.dateModified == row.dateModified && blurHit.size == row.size
                ) {
                    blurHit.lastSeen = now
                    blurHit.hash
                } else {
                    blurScore(row.id)?.let { String.format(Locale.US, "%.3f", it) }?.also {
                        blurCache[row.id] = CacheEntry(row.dateModified, row.size, now, it)
                    }
                } ?: return@runCleanupScan null
                "$hash:$blur"
            }
            saveHashCache(hashCache)
            saveValueCache(blurCache, BLUR_CACHE_FILE, BLUR_CACHE_HEADER)
        }
    }

    /* ---------------- thumbnails ---------------- */

    @PluginMethod
    fun getThumbnails(call: PluginCall) {
        val refs = readRefs(call)
        Thread {
            val thumbs = JSObject()
            for (ref in refs) {
                try {
                    val bmp = decodeSmall(ref.id, 160, ref.isVideo) ?: continue
                    try {
                        val out = ByteArrayOutputStream()
                        bmp.compress(Bitmap.CompressFormat.JPEG, 65, out)
                        val base64 = Base64.encodeToString(out.toByteArray(), Base64.NO_WRAP)
                        thumbs.put("${ref.kind}:${ref.id}", "data:image/jpeg;base64,$base64")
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
        startMoveRefs(
            call, readRefs(call).distinct(),
            destFor = { DELETE_RELATIVE_PATH },
            guard = { row ->
                if (isDeleteFolderPath(row.relativePath)) {
                    "This item is already in the Delete folder."
                } else null
            },
            destLabel = "the Delete folder"
        )
    }

    /* Restore from KsriDelete back to Pictures (photos) or
       Movies (videos). The original folder is not tracked, so
       restore cannot put items back exactly where they came
       from — the UI says so plainly. Only items actually inside
       KsriDelete can be restored. */
    @PluginMethod
    fun restoreFromDeleteFolder(call: PluginCall) {
        startMoveRefs(
            call, readRefs(call).distinct(),
            destFor = { ref -> if (ref.isVideo) "Movies" else "Pictures" },
            guard = { row ->
                if (!isDeleteFolderPath(row.relativePath)) {
                    "This item is not in the Delete folder, so it was not restored."
                } else null
            },
            destLabel = "Pictures/Movies"
        )
    }

    /* Shared move entry: automatic direct-file moves when
       All-files access is on, one batch approval dialog when it
       is off. `guard` is checked against the live MediaStore row
       before anything moves (already-in-delete for cleanup
       moves, must-be-in-delete for restore). */
    private fun startMoveRefs(
        call: PluginCall,
        refs: List<MediaRef>,
        destFor: (MediaRef) -> String,
        guard: (MoveRow) -> String?,
        destLabel: String
    ) {
        if (refs.isEmpty()) {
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
            Thread {
                try {
                    startAutomaticMove(call, refs, destFor, guard, destLabel)
                } catch (e: Exception) {
                    finishMove(
                        call, emptyList(),
                        refs.map { it to (e.message ?: "Move failed.") },
                        false, "automatic"
                    )
                }
            }.start()
            return
        }
        if (Build.VERSION.SDK_INT < 29) {
            moveRunning.set(false)
            val failed = refs.map { it to "Moving media needs Android 10 or later." }
            call.resolve(moveSummary(emptyList(), failed, false))
            return
        }
        Thread {
            try {
                startMove(call, refs, destFor, guard)
            } catch (e: Exception) {
                finishMove(call, emptyList(), refs.map { it to (e.message ?: "Move failed.") }, false)
            }
        }.start()
    }

    /* ---------------- automatic move (All-files access) ---------------- */

    private data class MoveRow(
        val id: Long,
        val isVideo: Boolean,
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
        val isVideo: Boolean,
        val sourcePath: String,
        var destFile: File,
        val destRelativePath: String,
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
    private fun startAutomaticMove(
        call: PluginCall,
        refs: List<MediaRef>,
        destFor: (MediaRef) -> String,
        guard: (MoveRow) -> String?,
        destLabel: String
    ) {
        val candidates = mutableListOf<MovedFile>()
        val candidateFailures = mutableMapOf<MediaRef, String>()
        val failed = mutableListOf<Pair<MediaRef, String>>()
        for ((index, ref) in refs.withIndex()) {
            if (!hasAllFilesAccess()) {
                val remaining = refs.drop(index)
                if (candidates.isEmpty() && failed.isEmpty()) {
                    // Access was turned off before anything moved:
                    // fall back to the ordinary approval flow.
                    startMove(call, refs, destFor, guard)
                    return
                }
                failed.addAll(remaining.map {
                    it to "All-files access was turned off before this item could be moved."
                })
                break
            }
            try {
                val outcome = processAutomaticMove(ref, destFor(ref), guard, destLabel)
                outcome.movedFile?.let { candidates.add(it) }
                if (outcome.failure != null) {
                    if (outcome.movedFile != null) candidateFailures[ref] = outcome.failure
                    else failed.add(ref to outcome.failure)
                }
            } catch (e: MoveFailure) {
                failed.add(ref to (e.message ?: "Move failed."))
            } catch (e: Exception) {
                failed.add(ref to (e.message ?: "Move failed."))
            }
        }
        val syncResults = syncMovedFiles(candidates)
        val moved = mutableListOf<MediaRef>()
        for (job in candidates) {
            val ref = MediaRef(job.id, job.isVideo)
            val syncFailure = syncResults[ref]
            val moveFailure = candidateFailures[ref]
            when {
                moveFailure != null && syncFailure != null ->
                    failed.add(ref to "$moveFailure $syncFailure")
                moveFailure != null -> failed.add(ref to moveFailure)
                syncFailure != null -> failed.add(ref to syncFailure)
                else -> moved.add(ref)
            }
        }
        finishMove(call, moved, failed, false, "automatic")
    }

    private fun processAutomaticMove(
        ref: MediaRef,
        destRelativePath: String,
        guard: (MoveRow) -> String?,
        destLabel: String
    ): AutomaticMoveOutcome {
        val id = ref.id
        val row = queryMoveRow(ref)
            ?: throw MoveFailure("Android could not find this item in the gallery index.")
        guard(row)?.let { throw MoveFailure(it) }
        val resolved = resolveMoveFile(row)
        val source = resolved.source
        if (!source.isFile) {
            throw MoveFailure("Could not find this item's file on storage.")
        }
        val sourceCanonical = try { source.canonicalFile } catch (e: Exception) { source.absoluteFile }
        val destDir = File(resolved.volumeRoot, destRelativePath)
        if (destDir.exists() && !destDir.isDirectory) {
            throw MoveFailure("$destRelativePath exists but is not a folder.")
        }
        if (!destDir.isDirectory && !destDir.mkdirs() && !destDir.isDirectory) {
            throw MoveFailure("Could not create the $destRelativePath folder.")
        }
        val destDirCanonical = try { destDir.canonicalFile } catch (e: Exception) { destDir.absoluteFile }
        val sourceParent = sourceCanonical.parentFile
        if (sourceParent != null && sourceParent == destDirCanonical) {
            throw MoveFailure("This item is already in $destLabel.")
        }
        val displayName = row.displayName.ifBlank { source.name }
        val dest = uniqueDestination(destDir, displayName, ref)
        if (sourceCanonical == (try { dest.canonicalFile } catch (e: Exception) { dest.absoluteFile })) {
            throw MoveFailure("This item is already in $destLabel.")
        }
        val size = source.length()
        return try {
            moveFileVerified(source, dest, id)
            AutomaticMoveOutcome(
                MovedFile(id, ref.isVideo, sourceCanonical.absolutePath, dest,
                    destRelativePath, size, row.mimeType),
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
                        id, ref.isVideo, sourceCanonical.absolutePath, dest,
                        destRelativePath, size, row.mimeType,
                        preserveSourceRow = e.preserveSourceRow
                    ),
                    e.message ?: "Move failed."
                )
            } else {
                throw e
            }
        }
    }

    private fun queryMoveRow(ref: MediaRef): MoveRow? {
        val id = ref.id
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
        val uri = itemUri(ref)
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
                isVideo = ref.isVideo,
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
    private fun uniqueDestination(destDir: File, displayName: String, exclude: MediaRef): File {
        val safeName = File(displayName).name.ifBlank { "photo.jpg" }
        val dot = safeName.lastIndexOf('.')
        val base = if (dot > 0) safeName.substring(0, dot) else safeName
        val extension = if (dot > 0) safeName.substring(dot) else ""
        for (counter in 0..9999) {
            val name = if (counter == 0) safeName else "$base ($counter)$extension"
            val candidate = File(destDir, name)
            if (!candidate.exists() && !mediaPathTaken(candidate.absolutePath, exclude)) {
                return candidate
            }
        }
        throw MoveFailure("Could not find an unused name in the Delete folder.")
    }

    private fun mediaPathTaken(path: String, exclude: MediaRef): Boolean {
        return try {
            @Suppress("DEPRECATION")
            val cursor = context.contentResolver.query(
                collectionUri(exclude.isVideo),
                arrayOf(MediaStore.MediaColumns._ID),
                "${MediaStore.MediaColumns.DATA} = ? AND ${MediaStore.MediaColumns._ID} != ?",
                arrayOf(path, exclude.id.toString()),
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
    private fun syncMovedFiles(jobs: List<MovedFile>): Map<MediaRef, String?> {
        if (jobs.isEmpty()) return emptyMap()
        val results = mutableMapOf<MediaRef, String?>()
        val unsynced = mutableListOf<MovedFile>()
        for (job in jobs) {
            if (job.preserveSourceRow) {
                // A verified copy is in KsriDelete but the original
                // remains: index the copy via the scanner without
                // stealing the original's row.
                unsynced.add(job)
            } else if (verifyMovedRow(job) || (updateMovedRow(job) && verifyMovedRow(job))) {
                results[MediaRef(job.id, job.isVideo)] = null
            } else {
                unsynced.add(job)
            }
        }
        if (unsynced.isNotEmpty()) {
            scanMovedPaths(unsynced)
            for (job in unsynced) {
                results[MediaRef(job.id, job.isVideo)] =
                    if (verifyMovedRow(job)) null else
                    "Item was moved to ${job.destRelativePath}, but Android's gallery index could not be updated."
            }
        }
        return results
    }

    private fun updateMovedRow(job: MovedFile): Boolean {
        return try {
            val uri = itemUri(MediaRef(job.id, job.isVideo))
            val values = ContentValues().apply {
                put(MediaStore.Images.Media.RELATIVE_PATH, job.destRelativePath)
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

    private fun queryRowLocation(ref: MediaRef): RowLocation? {
        val projection = mutableListOf(
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.RELATIVE_PATH
        )
        @Suppress("DEPRECATION")
        projection.add(MediaStore.Images.Media.DATA)
        val uri = itemUri(ref)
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
            return mediaPathExists(job.destFile.absolutePath, job.isVideo, job.destRelativePath)
        }
        val row = queryRowLocation(MediaRef(job.id, job.isVideo))
        if (row == null) {
            // The old row is gone; synced only if the destination
            // file itself is indexed (scanner created its row).
            return mediaPathExists(job.destFile.absolutePath, job.isVideo, job.destRelativePath)
        }
        val relative = row.relativePath.trim('/').lowercase()
        if (relative == job.destRelativePath.lowercase()) {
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

    private fun mediaPathExists(path: String, isVideo: Boolean, destRelativePath: String): Boolean {
        return try {
            @Suppress("DEPRECATION")
            val cursor = context.contentResolver.query(
                collectionUri(isVideo),
                arrayOf(MediaStore.MediaColumns._ID),
                "${MediaStore.MediaColumns.DATA} = ?",
                arrayOf(path),
                null
            )
            cursor?.use { it.moveToFirst() } ?: false
        } catch (e: Exception) {
            // DATA may be unavailable; destination files live
            // under a known relative path, so relative path +
            // display name is an equivalent index check there.
            try {
                val marker = "/$destRelativePath/"
                val index = path.lowercase().lastIndexOf(marker.lowercase())
                if (index < 0) return false
                val displayName = path.substring(index + marker.length)
                val cursor = context.contentResolver.query(
                    collectionUri(isVideo),
                    arrayOf(MediaStore.MediaColumns._ID),
                    "(${MediaStore.MediaColumns.RELATIVE_PATH} = ? OR " +
                        "${MediaStore.MediaColumns.RELATIVE_PATH} = ?) AND " +
                        "${MediaStore.MediaColumns.DISPLAY_NAME} = ?",
                    arrayOf(destRelativePath, "$destRelativePath/", displayName),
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
    private fun startMove(
        call: PluginCall,
        refs: List<MediaRef>,
        destFor: (MediaRef) -> String,
        guard: (MoveRow) -> String?
    ) {
        val moved = mutableListOf<MediaRef>()
        val failed = mutableListOf<Pair<MediaRef, String>>()
        val needsApproval = mutableListOf<MediaRef>()
        val consentQueue = mutableListOf<Pair<MediaRef, android.content.IntentSender>>()
        for (ref in refs) {
            // Guard against the live row first (already in the
            // Delete folder / not in it for restore), so the
            // approval dialog only ever covers movable items.
            val row = queryMoveRow(ref)
            if (row == null) {
                failed.add(ref to "Android could not find this item in the gallery index.")
                continue
            }
            val guardFailure = guard(row)
            if (guardFailure != null) {
                failed.add(ref to guardFailure)
                continue
            }
            try {
                if (updateRelativePath(ref, destFor(ref))) moved.add(ref)
                else failed.add(ref to "Android would not move this item.")
            } catch (e: SecurityException) {
                if (Build.VERSION.SDK_INT == 29 && e is RecoverableSecurityException) {
                    consentQueue.add(ref to e.userAction.actionIntent.intentSender)
                } else {
                    needsApproval.add(ref)
                }
            } catch (e: Exception) {
                failed.add(ref to (e.message ?: "Move failed."))
            }
        }
        when {
            needsApproval.isNotEmpty() && Build.VERSION.SDK_INT >= 30 -> {
                val pendingIntent = try {
                    val uris = needsApproval.map { itemUri(it) }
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
                pendingBatchRefs = needsApproval
                pendingDestPaths = needsApproval.associateWith { destFor(it) }
                pendingConsentQueue = mutableListOf()
                launchApproval(pendingIntent.intentSender) {
                    val allFailed = failed + needsApproval.map { it to "Could not show the Android approval dialog." }
                    finishMove(call, moved, allFailed, false)
                }
            }
            consentQueue.isNotEmpty() -> {
                pendingMoveCall = call
                pendingMoved = moved
                pendingFailed = failed
                pendingBatchRefs = emptyList()
                pendingDestPaths = consentQueue.associate { it.first to destFor(it.first) }
                pendingConsentQueue = consentQueue
                launchNextConsent()
            }
            else -> finishMove(call, moved, failed, false)
        }
    }

    private fun updateRelativePath(ref: MediaRef, destRelativePath: String): Boolean {
        val values = ContentValues().apply {
            put(MediaStore.MediaColumns.RELATIVE_PATH, destRelativePath)
        }
        return context.contentResolver.update(itemUri(ref), values, null, null) > 0
    }

    private fun launchApproval(
        sender: android.content.IntentSender,
        requestCode: Int = WRITE_REQUEST_CODE,
        onNoActivity: () -> Unit
    ) {
        mainHandler.post {
            val activity = activityOrNull()
            if (activity == null) {
                onNoActivity()
                return@post
            }
            try {
                activity.startIntentSenderForResult(sender, requestCode, null, 0, 0, 0)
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
        val approved = resultCode == Activity.RESULT_OK
        if (requestCode == DELETE_REQUEST_CODE) {
            handleDeleteResult(approved)
            return
        }
        if (requestCode != WRITE_REQUEST_CODE) return
        val call = pendingMoveCall ?: return
        if (pendingBatchRefs.isNotEmpty()) {
            // Android 11+ batch approval — the one and only dialog
            // for this move. Items that still refuse afterwards are
            // reported failed; they are never re-prompted.
            val batch = pendingBatchRefs
            pendingBatchRefs = emptyList()
            if (!approved) {
                val failed = pendingFailed + batch.map { it to "Approval declined." }
                finishMove(call, pendingMoved, failed, true)
                return
            }
            Thread {
                val moved = ArrayList(pendingMoved)
                val failed = ArrayList(pendingFailed)
                for (ref in batch) {
                    try {
                        val dest = pendingDestPaths[ref] ?: DELETE_RELATIVE_PATH
                        if (updateRelativePath(ref, dest)) moved.add(ref)
                        else failed.add(ref to "Android would not move this item.")
                    } catch (e: Exception) {
                        failed.add(ref to (e.message ?: "Move failed."))
                    }
                }
                finishMove(call, moved, failed, false)
            }.start()
            return
        }
        if (pendingConsentQueue.isNotEmpty()) {
            // Android 10 per-item consent.
            val (ref, _) = pendingConsentQueue.removeAt(0)
            if (!approved) {
                val rest = pendingConsentQueue.map { it.first to "Approval declined." }
                pendingConsentQueue = mutableListOf()
                finishMove(call, pendingMoved, pendingFailed + (ref to "Approval declined.") + rest, true)
                return
            }
            Thread {
                try {
                    val dest = pendingDestPaths[ref] ?: DELETE_RELATIVE_PATH
                    if (updateRelativePath(ref, dest)) pendingMoved.add(ref)
                    else pendingFailed.add(ref to "Android would not move this item.")
                } catch (e: Exception) {
                    pendingFailed.add(ref to (e.message ?: "Move failed."))
                }
                launchNextConsent()
            }.start()
        }
    }

    /* ---------------- permanent delete (KsriDelete only) ----------------
       The ONLY permanent-delete path in the plugin, and it is
       fenced: every item is re-verified against its live
       MediaStore row to actually be inside Pictures/KsriDelete
       before any delete is attempted, whatever JS sent. JS shows
       the items and requires an explicit confirmation first.
       All-files access on: direct file delete + row removal, no
       dialog. Off: owned items delete silently, the rest go
       through ONE batch createDeleteRequest dialog on Android
       11+ (per-item consent on Android 10, honest failure below).
       Per-item deleted/failed reporting, never silent. */

    @PluginMethod
    fun deleteFromDeleteFolder(call: PluginCall) {
        val refs = readRefs(call).distinct()
        if (refs.isEmpty()) {
            call.resolve(deleteSummary(
                emptyList(), emptyList(), false,
                if (hasAllFilesAccess()) "automatic" else "approval"
            ))
            return
        }
        if (!moveRunning.compareAndSet(false, true)) {
            call.reject("Another move or delete is already in progress.")
            return
        }
        Thread {
            try {
                if (hasAllFilesAccess()) startAutomaticDelete(call, refs)
                else startApprovalDelete(call, refs)
            } catch (e: Exception) {
                finishDelete(
                    call, emptyList(),
                    refs.map { it to (e.message ?: "Delete failed.") },
                    false, if (hasAllFilesAccess()) "automatic" else "approval"
                )
            }
        }.start()
    }

    /* Fence check shared by both delete modes: the live row must
       place the item inside KsriDelete. Returns a failure reason
       or null when the item may be deleted. */
    private fun deleteGuard(ref: MediaRef): Pair<MoveRow?, String?> {
        val row = queryMoveRow(ref)
            ?: return null to "Android could not find this item in the gallery index."
        if (!isDeleteFolderPath(row.relativePath)) {
            return row to "This item is not in the Delete folder, so it was not deleted."
        }
        return row to null
    }

    private fun startAutomaticDelete(call: PluginCall, refs: List<MediaRef>) {
        val deleted = mutableListOf<MediaRef>()
        val failed = mutableListOf<Pair<MediaRef, String>>()
        for (ref in refs) {
            try {
                val (row, guardFailure) = deleteGuard(ref)
                if (guardFailure != null || row == null) {
                    failed.add(ref to (guardFailure ?: "Delete failed."))
                    continue
                }
                val resolved = try { resolveMoveFile(row) } catch (e: Exception) { null }
                val file = resolved?.source
                var fileGone = file == null || !file.exists()
                if (!fileGone && file != null) {
                    fileGone = try { file.delete() } catch (e: Exception) { false }
                }
                if (!fileGone) {
                    failed.add(ref to "Android would not delete this file.")
                    continue
                }
                // Remove the gallery row too, then verify: a ghost
                // entry pointing at a deleted file is a failure the
                // user should hear about, not a silent success.
                try { context.contentResolver.delete(itemUri(ref), null, null) }
                catch (e: Exception) { /* scanner fallback below */ }
                if (file != null) scanPaths(listOf(file.absolutePath))
                if (queryMoveRow(ref) == null) deleted.add(ref)
                else failed.add(ref to "File deleted, but Android's gallery index still lists it.")
            } catch (e: Exception) {
                failed.add(ref to (e.message ?: "Delete failed."))
            }
        }
        finishDelete(call, deleted, failed, false, "automatic")
    }

    private fun startApprovalDelete(call: PluginCall, refs: List<MediaRef>) {
        val deleted = mutableListOf<MediaRef>()
        val failed = mutableListOf<Pair<MediaRef, String>>()
        val needsApproval = mutableListOf<MediaRef>()
        val consentQueue = mutableListOf<Pair<MediaRef, android.content.IntentSender>>()
        for (ref in refs) {
            val (_, guardFailure) = deleteGuard(ref)
            if (guardFailure != null) {
                failed.add(ref to guardFailure)
                continue
            }
            try {
                if (context.contentResolver.delete(itemUri(ref), null, null) > 0) {
                    deleted.add(ref)
                } else {
                    failed.add(ref to "Android would not delete this item.")
                }
            } catch (e: SecurityException) {
                when {
                    Build.VERSION.SDK_INT >= 30 -> needsApproval.add(ref)
                    Build.VERSION.SDK_INT == 29 && e is RecoverableSecurityException ->
                        consentQueue.add(ref to e.userAction.actionIntent.intentSender)
                    else -> failed.add(ref to
                        "Permanent delete needs Android 11 or later, or All-files access.")
                }
            } catch (e: Exception) {
                failed.add(ref to (e.message ?: "Delete failed."))
            }
        }
        when {
            needsApproval.isNotEmpty() && Build.VERSION.SDK_INT >= 30 -> {
                val pendingIntent = try {
                    MediaStore.createDeleteRequest(
                        context.contentResolver, needsApproval.map { itemUri(it) }
                    )
                } catch (e: Exception) {
                    finishDelete(
                        call, deleted,
                        failed + needsApproval.map {
                            it to ("Android could not prepare the delete dialog: " +
                                (e.message ?: "unknown error"))
                        },
                        false, "approval"
                    )
                    return
                }
                pendingDeleteCall = call
                pendingDeleted = deleted
                pendingDeleteFailed = failed
                pendingDeleteBatchRefs = needsApproval
                pendingDeleteConsentQueue = mutableListOf()
                launchApproval(pendingIntent.intentSender, DELETE_REQUEST_CODE) {
                    finishDelete(
                        call, deleted,
                        failed + needsApproval.map {
                            it to "Could not show the Android delete dialog."
                        },
                        false, "approval"
                    )
                }
            }
            consentQueue.isNotEmpty() -> {
                pendingDeleteCall = call
                pendingDeleted = deleted
                pendingDeleteFailed = failed
                pendingDeleteBatchRefs = emptyList()
                pendingDeleteConsentQueue = consentQueue
                launchNextDeleteConsent()
            }
            else -> finishDelete(call, deleted, failed, false, "approval")
        }
    }

    private fun launchNextDeleteConsent() {
        val next = pendingDeleteConsentQueue.firstOrNull()
        if (next == null) {
            val call = pendingDeleteCall ?: return
            finishDelete(call, pendingDeleted, pendingDeleteFailed, false, "approval")
            return
        }
        launchApproval(next.second, DELETE_REQUEST_CODE) {
            val call = pendingDeleteCall ?: return@launchApproval
            val rest = pendingDeleteConsentQueue.map {
                it.first to "Could not show the Android delete dialog."
            }
            finishDelete(call, pendingDeleted, pendingDeleteFailed + rest, false, "approval")
        }
    }

    private fun handleDeleteResult(approved: Boolean) {
        val call = pendingDeleteCall ?: return
        if (pendingDeleteBatchRefs.isNotEmpty()) {
            val batch = pendingDeleteBatchRefs
            pendingDeleteBatchRefs = emptyList()
            if (!approved) {
                finishDelete(
                    call, pendingDeleted,
                    pendingDeleteFailed + batch.map { it to "Delete declined." },
                    true, "approval"
                )
                return
            }
            Thread {
                val deleted = ArrayList(pendingDeleted)
                val failed = ArrayList(pendingDeleteFailed)
                for (ref in batch) {
                    // Re-verify the fence after the dialog too:
                    // approval covers these items in KsriDelete,
                    // nothing that moved in the meantime.
                    val (_, guardFailure) = deleteGuard(ref)
                    if (guardFailure != null) {
                        failed.add(ref to guardFailure)
                        continue
                    }
                    try {
                        if (context.contentResolver.delete(itemUri(ref), null, null) > 0) {
                            deleted.add(ref)
                        } else {
                            failed.add(ref to "Android would not delete this item.")
                        }
                    } catch (e: Exception) {
                        failed.add(ref to (e.message ?: "Delete failed."))
                    }
                }
                finishDelete(call, deleted, failed, false, "approval")
            }.start()
            return
        }
        if (pendingDeleteConsentQueue.isNotEmpty()) {
            val (ref, _) = pendingDeleteConsentQueue.removeAt(0)
            if (!approved) {
                val rest = pendingDeleteConsentQueue.map { it.first to "Delete declined." }
                pendingDeleteConsentQueue = mutableListOf()
                finishDelete(
                    call, pendingDeleted,
                    pendingDeleteFailed + (ref to "Delete declined.") + rest,
                    true, "approval"
                )
                return
            }
            Thread {
                val (_, guardFailure) = deleteGuard(ref)
                if (guardFailure != null) {
                    pendingDeleteFailed.add(ref to guardFailure)
                } else {
                    try {
                        if (context.contentResolver.delete(itemUri(ref), null, null) > 0) {
                            pendingDeleted.add(ref)
                        } else {
                            pendingDeleteFailed.add(ref to "Android would not delete this item.")
                        }
                    } catch (e: Exception) {
                        pendingDeleteFailed.add(ref to (e.message ?: "Delete failed."))
                    }
                }
                launchNextDeleteConsent()
            }.start()
        }
    }

    private fun scanPaths(paths: List<String>) {
        if (paths.isEmpty()) return
        val latch = CountDownLatch(paths.size)
        try {
            MediaScannerConnection.scanFile(context, paths.toTypedArray(), null) { _, _ ->
                latch.countDown()
            }
            latch.await(30, TimeUnit.SECONDS)
        } catch (e: Exception) {
            // Verification by re-query decides the reported outcome.
        }
    }

    private fun finishDelete(
        call: PluginCall,
        deleted: List<MediaRef>,
        failed: List<Pair<MediaRef, String>>,
        cancelled: Boolean,
        mode: String
    ) {
        pendingDeleteCall = null
        pendingDeleted = mutableListOf()
        pendingDeleteFailed = mutableListOf()
        pendingDeleteBatchRefs = emptyList()
        pendingDeleteConsentQueue = mutableListOf()
        moveRunning.set(false)
        call.resolve(deleteSummary(deleted, failed, cancelled, mode))
    }

    private fun deleteSummary(
        deleted: List<MediaRef>,
        failed: List<Pair<MediaRef, String>>,
        cancelled: Boolean,
        mode: String
    ): JSObject {
        val deletedArr = JSArray()
        val deletedItems = JSArray()
        for (ref in deleted) {
            deletedArr.put(ref.id)
            deletedItems.put(JSObject().put("id", ref.id).put("kind", ref.kind))
        }
        val failedArr = JSArray()
        for ((ref, reason) in failed) {
            failedArr.put(
                JSObject().put("id", ref.id).put("kind", ref.kind).put("reason", reason)
            )
        }
        return JSObject()
            .put("deleted", deletedArr)
            .put("deletedItems", deletedItems)
            .put("failed", failedArr)
            .put("cancelled", cancelled)
            .put("mode", mode)
    }

    private fun finishMove(
        call: PluginCall,
        moved: List<MediaRef>,
        failed: List<Pair<MediaRef, String>>,
        cancelled: Boolean,
        mode: String = "approval"
    ) {
        pendingMoveCall = null
        pendingMoved = mutableListOf()
        pendingFailed = mutableListOf()
        pendingBatchRefs = emptyList()
        pendingConsentQueue = mutableListOf()
        pendingDestPaths = emptyMap()
        moveRunning.set(false)
        call.resolve(moveSummary(moved, failed, cancelled, mode))
    }

    private fun moveSummary(
        moved: List<MediaRef>,
        failed: List<Pair<MediaRef, String>>,
        cancelled: Boolean,
        mode: String = "approval"
    ): JSObject {
        val movedArr = JSArray()
        val movedItems = JSArray()
        for (ref in moved) {
            movedArr.put(ref.id)
            movedItems.put(JSObject().put("id", ref.id).put("kind", ref.kind))
        }
        val failedArr = JSArray()
        for ((ref, reason) in failed) {
            failedArr.put(
                JSObject().put("id", ref.id).put("kind", ref.kind).put("reason", reason)
            )
        }
        return JSObject()
            .put("moved", movedArr)
            .put("movedItems", movedItems)
            .put("failed", failedArr)
            .put("cancelled", cancelled)
            .put("mode", mode)
    }

    /* Items arrive as { items: [{ id, kind }] } for the mixed
       image/video tools; the original duplicate flow sends
       { ids: [...] } (images). Both are accepted everywhere. */
    private fun readRefs(call: PluginCall): List<MediaRef> {
        val refs = mutableListOf<MediaRef>()
        val items = call.getArray("items")
        if (items != null) {
            for (i in 0 until items.length()) {
                val obj = items.optJSONObject(i) ?: continue
                val id = when (val v = obj.opt("id")) {
                    is Number -> v.toLong()
                    is String -> v.toLongOrNull()
                    else -> null
                } ?: continue
                refs.add(MediaRef(id, obj.optString("kind") == "video"))
            }
        }
        for (id in readIds(call)) refs.add(MediaRef(id, false))
        return refs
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
