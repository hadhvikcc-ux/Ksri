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
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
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
import java.util.concurrent.Executors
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
 *  - scanImages(): queries MediaStore for every image on the phone
 *    (images only, never videos), EXCLUDING anything already in
 *    Pictures/KsriDelete so a re-scan never re-groups copies that
 *    were already moved. Each image gets a 64-bit dHash perceptual
 *    hash (decode small, scale to 9x8 grayscale, compare adjacent
 *    pixels) returned as a 16-char hex string. Results stream to
 *    JS in "scanBatch" events so a gallery of thousands shows live
 *    progress instead of one giant blocking reply; hashing runs on
 *    a small thread pool. Images Android cannot decode get
 *    hash=null and are counted as skipped — JS never groups them.
 *  - getThumbnails({ ids }): small JPEG data URIs for just the
 *    images the results screen shows (fetching thumbnails for the
 *    whole gallery up front would push megabytes of base64 across
 *    the bridge for pictures that turn out not to be duplicates).
 *  - moveToDeleteFolder({ ids }): moves images into
 *    Pictures/KsriDelete by updating their MediaStore
 *    RELATIVE_PATH. NOTHING IS EVER PERMANENTLY DELETED — there is
 *    deliberately no delete/trash call anywhere in this plugin.
 *    Media Ksri owns moves silently; media other apps own needs
 *    the system write-approval dialog on Android 11+
 *    (MediaStore.createWriteRequest, one dialog for the batch) or
 *    per-item consent on Android 10 (RecoverableSecurityException).
 *    Android 9 and below cannot move via RELATIVE_PATH, so those
 *    ids come back as honest per-item failures. Every outcome is
 *    reported per id: moved / failed-with-reason / cancelled.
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
 *   scanImages()         -> Promise<{ total, scanned, skipped, cancelled }>
 *   cancelScan()         -> Promise<void>
 *   getThumbnails({ ids }) -> Promise<{ thumbnails: { id: dataUri } }>
 *   moveToDeleteFolder({ ids })
 *       -> Promise<{ moved: [id], failed: [{ id, reason }], cancelled }>
 * Events:
 *   "scanBatch" { items: [...], scanned, total }
 *     item = { id, name, path, size, width, height,
 *              dateTaken, dateAdded, hash }
 *
 * HONEST LIMITS — do not claim otherwise: none of this is proven
 * until it runs on the phone (permission dialog, a real gallery
 * scan, the write-approval dialog, actual moves). dHash catches
 * resized / recompressed / re-saved copies of the same photo; a
 * cropped or heavily edited copy hashes differently and will not
 * group. A copy whose EXIF rotation was baked in differently from
 * the original may also miss. Partial photo access (Android 14+
 * "Select photos") scans only the selected photos, and the UI
 * says so.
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
        private const val BATCH_SIZE = 100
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
        val alias = if (Build.VERSION.SDK_INT >= 33) "photos" else "storage"
        requestPermissionForAlias(alias, call, "photoAccessCallback")
    }

    @PermissionCallback
    private fun photoAccessCallback(call: PluginCall?) {
        call?.resolve(accessState())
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
        val dateAdded: Long
    )

    private fun runScan(call: PluginCall) {
        val rows = queryImages()
        val total = rows.size
        val scanned = AtomicInteger(0)
        val skipped = AtomicInteger(0)
        val batch = mutableListOf<JSObject>()
        val batchLock = Any()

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

        // Hash on a small pool: loadThumbnail is I/O + decode, so a
        // few threads cut a big gallery's scan time a lot without
        // holding many bitmaps at once (each is tiny).
        val pool = Executors.newFixedThreadPool(4)
        try {
            val futures = rows.map { row ->
                pool.submit {
                    if (!scanCancelled.get()) {
                        val hash = try {
                            perceptualHash(row.id)
                        } catch (e: Exception) {
                            null
                        }
                        if (hash == null) skipped.incrementAndGet()
                        val item = JSObject()
                            .put("id", row.id)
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
        call.resolve(
            JSObject()
                .put("total", total)
                .put("scanned", scanned.get())
                .put("skipped", skipped.get())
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
            MediaStore.Images.Media.DATE_ADDED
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
            val nameCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DISPLAY_NAME)
            val sizeCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.SIZE)
            val widthCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.WIDTH)
            val heightCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.HEIGHT)
            val addedCol = c.getColumnIndexOrThrow(MediaStore.Images.Media.DATE_ADDED)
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
                        name = c.getString(nameCol) ?: "",
                        path = path,
                        size = c.getLong(sizeCol),
                        width = c.getInt(widthCol),
                        height = c.getInt(heightCol),
                        dateTaken = if (takenCol >= 0) c.getLong(takenCol) else 0L,
                        // DATE_ADDED is seconds; DATE_TAKEN is ms.
                        // Normalise both to ms for JS.
                        dateAdded = c.getLong(addedCol) * 1000L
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
       far apart. JS groups hashes within a small Hamming distance
       (DUP_HASH_MAX_DISTANCE in www/app.js). */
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
       side. Android 10+ loadThumbnail uses the system's cached
       thumbnails (fast, orientation-aware); older Android decodes
       with inSampleSize. Returns null for anything undecodable. */
    private fun decodeSmall(id: Long, maxDim: Int): Bitmap? {
        val uri = ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, id)
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                return context.contentResolver.loadThumbnail(uri, Size(maxDim, maxDim), null)
            } catch (e: Exception) {
                // Fall through to a manual decode below.
            }
        }
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        context.contentResolver.openInputStream(uri)?.use { input ->
            BitmapFactory.decodeStream(input, null, bounds)
        } ?: return null
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) return null
        var sample = 1
        while (bounds.outWidth / (sample * 2) >= maxDim && bounds.outHeight / (sample * 2) >= maxDim) {
            sample *= 2
        }
        val opts = BitmapFactory.Options().apply { inSampleSize = sample }
        return context.contentResolver.openInputStream(uri)?.use { input ->
            BitmapFactory.decodeStream(input, null, opts)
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
        val ids = readIds(call)
        if (ids.isEmpty()) {
            call.resolve(moveSummary(emptyList(), emptyList(), false))
            return
        }
        if (!moveRunning.compareAndSet(false, true)) {
            call.reject("A move is already in progress.")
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

    /* First pass, on a background thread: try to move everything
       directly. Media Ksri owns moves silently; media other apps
       own throws SecurityException and needs the system approval
       dialog. Whatever is left over goes through that dialog. */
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
                // One system dialog approves the whole batch.
                val uris = needsApproval.map {
                    ContentUris.withAppendedId(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, it)
                }
                val pendingIntent = MediaStore.createWriteRequest(context.contentResolver, uris)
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
            // Android 11+ batch approval.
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
        cancelled: Boolean
    ) {
        pendingMoveCall = null
        pendingMoved = mutableListOf()
        pendingFailed = mutableListOf()
        pendingBatchIds = emptyList()
        pendingConsentQueue = mutableListOf()
        moveRunning.set(false)
        call.resolve(moveSummary(moved, failed, cancelled))
    }

    private fun moveSummary(
        moved: List<Long>,
        failed: List<Pair<Long, String>>,
        cancelled: Boolean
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
