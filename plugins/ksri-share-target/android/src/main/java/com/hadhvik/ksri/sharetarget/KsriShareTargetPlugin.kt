package com.hadhvik.ksri.sharetarget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import android.util.Log
import android.webkit.MimeTypeMap
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.security.MessageDigest
import java.util.UUID
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * KsriShareTarget — Ksri in the Android share sheet.
 *
 * The plugin manifest declares an activity-alias
 * (com.hadhvik.ksri.sharetarget.KsriShareTargetAlias, label
 * "Ksri") targeting the Capacitor MainActivity (singleTask) for
 * ACTION_SEND / ACTION_SEND_MULTIPLE with an explicit MIME list
 * (text, image/video/audio, PDF, common documents/archives — not
 * a blanket star/star, see the manifest). So:
 *   - share while Ksri is closed: the activity cold-starts with
 *     the share intent; load() captures it.
 *   - share while Ksri is open/backgrounded: singleTask delivers
 *     onNewIntent; handleOnNewIntent captures it and, once any
 *     files are copied, emits `shareReceived`.
 *
 * Capture means COPY, immediately: the read grant on a shared
 * content Uri is temporary (it dies with the sending task /
 * process), so every EXTRA_STREAM Uri is copied on a background
 * thread straight away into cacheDir/shared/<shareId>/ under a
 * sanitised file name. The pending share's metadata is persisted
 * in SharedPreferences, so a cold start — or the process dying
 * after capture but before the page reads it — still leaves the
 * share waiting for getPendingShare(). A share nobody consumes
 * (user cancels the picker in the page, or never opens Ksri)
 * leaves only that cache copy: it is deleted by clearShare(),
 * replaced by the next share, or pruned once it is over 24h old.
 * Nothing is ever written outside the app cache, and the
 * original file is never touched.
 *
 * Duplicate delivery is the trap here, and it is handled three
 * ways (see captureIntent): Capacitor's BridgeActivity calls
 * onNewIntent(getIntent()) right after creating the bridge, so a
 * cold share is delivered TWICE (load() + handleOnNewIntent);
 * activity recreation (rotation, process-death restore) delivers
 * the original launch intent again, even after the page already
 * consumed and cleared that share; and the system can re-deliver
 * a warm intent. A SHA-256 fingerprint of the intent (action,
 * type, text, subject, stream Uris) plus timestamps dedupe all
 * three, with one honest trade-off: re-sharing byte-identical
 * content as a COLD start within 24h of clearing the first copy
 * is treated as a recreation re-delivery and ignored (a warm
 * re-share of the same content, seconds later, works normally —
 * only the cold path uses the long tombstone window).
 *
 * JS API (www/app.js):
 *   getPendingShare() -> Promise<{ share: Share | null }>
 *       The one pending share, if any. Waits for an in-progress
 *       file copy to finish first, so `files` is never a
 *       half-copied list. Does NOT consume the share — call
 *       clearShare() once it has been sent or cancelled.
 *   clearShare({ id }) -> Promise<{ cleared: boolean }>
 *       Deletes the copied files and the pending state, but
 *       only if `id` is the current pending share (a stale id
 *       from an older event clears nothing and resolves
 *       { cleared: false }).
 *   addListener('shareReceived', ({ share }) => ...)
 *       Warm shares only (a cold share is read via
 *       getPendingShare() on startup). Retained until the first
 *       listener attaches, so the page MUST dedupe by share.id
 *       if it both listens and polls getPendingShare() — the
 *       same share can legitimately arrive through both.
 *
 *   Share = {
 *     id: string,            // UUID, for clearShare + dedupe
 *     receivedAt: number,    // epoch milliseconds
 *     text: string | null,   // EXTRA_TEXT
 *     subject: string | null,// EXTRA_SUBJECT (or EXTRA_TITLE)
 *     mimeType: string | null, // the intent's type, e.g. image/star
 *     files: [{ name, type, size, path }]
 *       // name: sanitised display name; type: per-file MIME
 *       // (ContentResolver, intent type as fallback, else
 *       // application/octet-stream); size: bytes actually
 *       // copied; path: absolute path of the cache copy.
 *   }
 *
 * HONEST LIMITS: at most [MAX_FILES] files per share are copied
 * (extras are dropped and logged); a file whose provider refuses
 * the read is skipped (the rest of the share still arrives); if
 * the process dies DURING the copy the share is lost — the grant
 * cannot be re-acquired — and the half-copied pending entry is
 * discarded on the next load rather than handed to the page.
 * App shortcuts / direct-share targets are deliberately NOT
 * included: static shortcuts need an android.app.shortcuts
 * meta-data resource on the launcher activity and direct-share
 * (per-chat) targets additionally need the page to publish
 * dynamic shortcuts with matching categories — neither is a
 * manifest-only add-on, and the alias above already puts Ksri
 * in the share sheet.
 */
@CapacitorPlugin(name = "KsriShareTarget")
class KsriShareTargetPlugin : Plugin() {

    companion object {
        private const val TAG = "KsriShareTarget"
        private const val PREFS_NAME = "ksri_share_target"
        private const val PREF_PENDING_JSON = "pending_share_json"
        private const val PREF_PENDING_COMPLETE = "pending_share_complete"
        private const val PREF_PENDING_FINGERPRINT = "pending_share_fingerprint"
        private const val PREF_LAST_FINGERPRINT = "last_share_fingerprint"
        private const val PREF_LAST_FINGERPRINT_AT = "last_share_fingerprint_at"
        /** Unconsumed shares (and orphaned cache copies) older
            than this are pruned; the same window is the cold-path
            tombstone that stops a cleared share resurrecting on
            activity recreation. */
        private const val PRUNE_AFTER_MS = 24L * 60L * 60L * 1000L
        /** A warm intent re-delivered inside this window is a
            duplicate, not a new share. A genuine identical
            re-share takes longer than this (chooser round trip),
            so it is captured as a fresh share. */
        private const val WARM_DEDUPE_MS = 5_000L
        private const val MAX_FILES = 100
        private const val MAX_NAME_LENGTH = 120
    }

    /** One in-progress file copy. clearShare() / a newer share
        cancels it; getPendingShare() waits on its latch. */
    private class CopyJob(val id: String) {
        val latch = CountDownLatch(1)
        @Volatile var cancelled: Boolean = false
    }

    private val lock = Any()
    /** True from load() until the first handleOnNewIntent. That
        first call is BridgeActivity re-delivering the launch
        intent (load() already captured it), NOT a warm share —
        it must follow cold-start rules and never emit. */
    private var initialDeliveryPending = true
    private var copyJob: CopyJob? = null
    /** Fingerprint of an incomplete pending share discarded in
        load() (process died mid-copy). If the launch intent is
        that same share, recapturing it is a recovery, not a
        duplicate, so the tombstone check lets it through. */
    private var recoveredIncompleteFingerprint: String? = null

    override fun load() {
        super.load()
        synchronized(lock) { initialDeliveryPending = true }
        try {
            pruneOldShares()
            discardIncompletePending()
            // The plugin Context IS the activity (Bridge is built
            // with it); getActivity() is deliberately not used —
            // its AppCompatActivity return type is not on this
            // module's compile classpath (same rule as ksri-pip).
            val activity = context as? Activity
            val intent = activity?.intent
            if (intent != null) captureIntent(intent, initialDelivery = true)
        } catch (e: Exception) {
            Log.w(TAG, "Could not capture the launch share intent: " + (e.message ?: "unknown error"))
        }
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        val initial = synchronized(lock) {
            val wasInitial = initialDeliveryPending
            initialDeliveryPending = false
            wasInitial
        }
        try {
            captureIntent(intent, initialDelivery = initial)
        } catch (e: Exception) {
            Log.w(TAG, "Could not capture the share intent: " + (e.message ?: "unknown error"))
        }
    }

    @PluginMethod
    fun getPendingShare(call: PluginCall) {
        // Resolve off the calling thread: if a copy is still
        // running (large video shared a second ago), wait for it
        // so the page never sees a half-copied file list. The
        // copy thread always counts the latch down, even on
        // failure or cancellation; the timeout is only a backstop
        // against a provider stream that never returns.
        Thread {
            try {
                val job = synchronized(lock) { copyJob }
                job?.latch?.await(30, TimeUnit.MINUTES)
                pruneOldShares()
                val share = synchronized(lock) {
                    val pending = readPendingLocked()
                    when {
                        pending == null -> null
                        isPendingCompleteLocked() -> pending
                        copyJob != null -> pending // timed out mid-copy: hand over what exists
                        else -> {
                            // Incomplete with no copy running in
                            // this process: the copy died with a
                            // previous process. Never hand the
                            // page broken file paths.
                            clearPendingLocked(deleteFiles = true)
                            null
                        }
                    }
                }
                val result = JSObject()
                if (share == null) {
                    result.put("share", JSONObject.NULL)
                } else {
                    result.put("share", JSObject(share.toString()))
                }
                call.resolve(result)
            } catch (e: Exception) {
                Log.w(TAG, "getPendingShare failed: " + (e.message ?: "unknown error"))
                call.resolve(JSObject().put("share", JSONObject.NULL))
            }
        }.start()
    }

    @PluginMethod
    fun clearShare(call: PluginCall) {
        val id = call.getString("id")
        if (id.isNullOrBlank()) {
            call.reject("clearShare needs the share id.")
            return
        }
        var cleared = false
        synchronized(lock) {
            val pending = readPendingLocked()
            if (pending != null && pending.optString("id") == id) {
                // Cancel any copy still running for it; the copy
                // thread notices, deletes its partial file, and
                // its final cleanup removes the directory again
                // if it recreated anything after this delete.
                copyJob?.let { if (it.id == id) it.cancelled = true }
                clearPendingLocked(deleteFiles = true)
                // Refresh the tombstone timestamp: recreation
                // re-delivery is most likely soon after the user
                // dealt with the share, whenever that was.
                prefs().edit()
                    .putLong(PREF_LAST_FINGERPRINT_AT, System.currentTimeMillis())
                    .apply()
                cleared = true
            }
        }
        call.resolve(JSObject().put("cleared", cleared))
    }

    /**
     * Capture one share intent: dedupe, persist the pending
     * metadata, copy the files (background thread), emit on warm
     * delivery once the copy is done. Non-share intents (launcher,
     * deep links, notification taps) are ignored.
     */
    private fun captureIntent(intent: Intent, initialDelivery: Boolean) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_SEND && action != Intent.ACTION_SEND_MULTIPLE) return
        val text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT)?.toString()?.takeIf { it.isNotBlank() }
        val subject = (intent.getStringExtra(Intent.EXTRA_SUBJECT)
            ?: intent.getStringExtra(Intent.EXTRA_TITLE))?.takeIf { it.isNotBlank() }
        val mimeType = intent.type?.lowercase()
        val uris = extractStreamUris(intent)
        if (text == null && subject == null && uris.isEmpty()) return
        val fingerprint = fingerprint(action, mimeType, text, subject, uris)
        val now = System.currentTimeMillis()

        var job: CopyJob? = null
        var shareJson: JSONObject? = null
        synchronized(lock) {
            pruneExpiredPendingLocked(now)
            val pending = readPendingLocked()
            val pendingFingerprint = prefs().getString(PREF_PENDING_FINGERPRINT, null)
            // The same share is already pending (cold duplicate
            // delivery, recreation, or an identical re-share the
            // page has not consumed yet): keep the existing copy,
            // do not copy again, do not emit again.
            if (pending != null && pendingFingerprint == fingerprint) return
            val lastFingerprint = prefs().getString(PREF_LAST_FINGERPRINT, null)
            val lastAt = prefs().getLong(PREF_LAST_FINGERPRINT_AT, 0L)
            if (fingerprint == lastFingerprint && pending == null) {
                if (initialDelivery) {
                    // Cold re-delivery of a share already dealt
                    // with (activity recreation / process-death
                    // restore replays the launch intent). The
                    // one exception is recovering a copy that
                    // died with the previous process.
                    if (now - lastAt < PRUNE_AFTER_MS &&
                        fingerprint != recoveredIncompleteFingerprint
                    ) return
                } else if (now - lastAt < WARM_DEDUPE_MS) {
                    // Warm duplicate delivery moments after the
                    // share was cleared. A genuine identical
                    // re-share arrives later than this and falls
                    // through to a fresh capture.
                    return
                }
            }
            // A newer share replaces an unconsumed older one:
            // cancel its copy and delete its cache files, so at
            // most one share's copies ever sit in the cache.
            copyJob?.cancelled = true
            copyJob = null
            if (pending != null) clearPendingLocked(deleteFiles = true)

            val id = UUID.randomUUID().toString()
            val share = JSONObject()
                .put("id", id)
                .put("receivedAt", now)
                .put("text", text ?: JSONObject.NULL)
                .put("subject", subject ?: JSONObject.NULL)
                .put("mimeType", mimeType ?: JSONObject.NULL)
                .put("files", JSONArray())
            // Persist BEFORE copying: if the process dies after
            // capture but before the page reads, the share (and
            // its cache copies) is still there on next launch.
            // complete=false marks "copy still running / died".
            prefs().edit()
                .putString(PREF_PENDING_JSON, share.toString())
                .putBoolean(PREF_PENDING_COMPLETE, uris.isEmpty())
                .putString(PREF_PENDING_FINGERPRINT, fingerprint)
                .putString(PREF_LAST_FINGERPRINT, fingerprint)
                .putLong(PREF_LAST_FINGERPRINT_AT, now)
                .apply()
            shareJson = share
            if (uris.isNotEmpty()) {
                job = CopyJob(id)
                copyJob = job
            }
        }
        val share = shareJson ?: return
        val copy = job
        if (copy == null) {
            // Text/subject-only share: complete immediately.
            if (!initialDelivery) emitShareReceived(share)
            return
        }
        // Copy NOW, on a background thread: the Uri grant is
        // temporary, and copying on the main thread would freeze
        // the app for a large video.
        val appContext = context.applicationContext
        Thread {
            try {
                val files = JSONArray()
                val usedNames = mutableSetOf<String>()
                for ((index, uri) in uris.withIndex()) {
                    if (copy.cancelled) break
                    val copied = copyOneFile(appContext, copy, uri, index, mimeType, usedNames)
                    if (copied != null) files.put(copied)
                }
                var emit: JSONObject? = null
                synchronized(lock) {
                    val pending = readPendingLocked()
                    val stillCurrent = !copy.cancelled && copyJob === copy &&
                        pending != null && pending.optString("id") == copy.id
                    if (!stillCurrent) {
                        // Superseded by a newer share or cleared
                        // while copying: remove whatever landed.
                        deleteShareDir(copy.id)
                    } else if (files.length() == 0 && text == null && subject == null) {
                        // Every file read failed and there is no
                        // text either: nothing to offer the page.
                        clearPendingLocked(deleteFiles = true)
                    } else {
                        pending.put("files", files)
                        prefs().edit()
                            .putString(PREF_PENDING_JSON, pending.toString())
                            .putBoolean(PREF_PENDING_COMPLETE, true)
                            .apply()
                        if (!initialDelivery) emit = pending
                    }
                    if (copyJob === copy) copyJob = null
                }
                emit?.let { emitShareReceived(it) }
            } catch (e: Exception) {
                Log.w(TAG, "Share copy failed: " + (e.message ?: "unknown error"))
            } finally {
                copy.latch.countDown()
            }
        }.start()
    }

    private fun emitShareReceived(share: JSONObject) {
        try {
            // Retained until consumed: a warm share can arrive
            // while the page is reloading and has not re-attached
            // its listener yet. The page dedupes by share.id
            // against getPendingShare().
            notifyListeners(
                "shareReceived",
                JSObject().put("share", JSObject(share.toString())),
                true
            )
        } catch (e: Exception) {
            Log.w(TAG, "Could not emit shareReceived: " + (e.message ?: "unknown error"))
        }
    }

    /** EXTRA_STREAM (single or list), plus any ClipData Uris the
        sender attached instead/alongside, plus a content/file
        intent data Uri. Deduped, order preserved, capped. */
    private fun extractStreamUris(intent: Intent): List<Uri> {
        val uris = mutableListOf<Uri>()
        fun add(uri: Uri?) {
            if (uri != null && uris.none { it.toString() == uri.toString() }) uris.add(uri)
        }
        // Read the shape the action promises first, then the
        // other shape as a fallback: some senders put a single
        // Uri in a SEND_MULTIPLE intent (or a one-item list in a
        // SEND). Each read gets its own try — a wrong-shaped
        // extra can throw instead of returning null, and that
        // must not block the fallback read.
        fun readList() {
            val list: ArrayList<Uri>? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM)
            }
            list?.forEach { add(it) }
        }
        fun readSingle() {
            val single: Uri? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
            } else {
                @Suppress("DEPRECATION")
                intent.getParcelableExtra(Intent.EXTRA_STREAM)
            }
            add(single)
        }
        val reads = if (intent.action == Intent.ACTION_SEND_MULTIPLE) {
            listOf(::readList, ::readSingle)
        } else {
            listOf(::readSingle, ::readList)
        }
        for (read in reads) {
            if (uris.isNotEmpty()) break
            try {
                read()
            } catch (e: Exception) {
                Log.w(TAG, "Could not read EXTRA_STREAM: " + (e.message ?: "unknown error"))
            }
        }
        try {
            val clip = intent.clipData
            if (clip != null) {
                for (i in 0 until clip.itemCount) add(clip.getItemAt(i).uri)
            }
        } catch (e: Exception) {
            // ClipData is a bonus source; EXTRA_STREAM already read.
        }
        val data = intent.data
        if (data != null && (data.scheme == "content" || data.scheme == "file")) add(data)
        if (uris.size > MAX_FILES) {
            Log.w(TAG, "Share carried " + uris.size + " files; copying the first " + MAX_FILES)
            return uris.subList(0, MAX_FILES)
        }
        return uris
    }

    /** Copy one shared Uri into cacheDir/shared/<id>/. Returns
        the file entry {name,type,size,path}, or null if the read
        failed or the copy was cancelled (partial file deleted). */
    private fun copyOneFile(
        appContext: Context,
        job: CopyJob,
        uri: Uri,
        index: Int,
        intentMimeType: String?,
        usedNames: MutableSet<String>
    ): JSONObject? {
        val resolver = appContext.contentResolver
        val type = try {
            resolver.getType(uri)
        } catch (e: Exception) {
            null
        } ?: intentMimeType?.takeIf { !it.endsWith("/*") }
            ?: "application/octet-stream"
        val displayName = queryDisplayName(appContext, uri)
        val name = uniqueName(sanitizeName(displayName, index, type), usedNames)
        val dir = File(sharedRoot(appContext), job.id)
        val dest = File(dir, name)
        return try {
            if (!dir.exists()) dir.mkdirs()
            val input = resolver.openInputStream(uri)
                ?: throw IllegalStateException("provider returned no stream")
            var size = 0L
            input.use { stream ->
                FileOutputStream(dest).use { out ->
                    val buffer = ByteArray(64 * 1024)
                    while (true) {
                        if (job.cancelled) break
                        val read = stream.read(buffer)
                        if (read < 0) break
                        out.write(buffer, 0, read)
                        size += read
                    }
                }
            }
            if (job.cancelled) {
                dest.delete()
                null
            } else {
                JSONObject()
                    .put("name", name)
                    .put("type", type)
                    .put("size", size)
                    .put("path", dest.absolutePath)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not copy shared file " + (displayName ?: uri.toString()) +
                ": " + (e.message ?: "unknown error"))
            try {
                dest.delete()
            } catch (ignored: Exception) {
                // The 24h prune is the backstop.
            }
            null
        }
    }

    private fun queryDisplayName(appContext: Context, uri: Uri): String? {
        return try {
            appContext.contentResolver.query(
                uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null
            )?.use { cursor ->
                if (cursor.moveToFirst()) {
                    val col = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                    if (col >= 0) cursor.getString(col) else null
                } else null
            }
        } catch (e: Exception) {
            null
        }
    }

    /** A name safe to use as a plain file name inside the share
        directory: no path separators or control characters, no
        leading dots, length-capped keeping the extension. A
        sender-supplied name must never be able to escape the
        cache directory ("../../etc"). */
    private fun sanitizeName(displayName: String?, index: Int, type: String): String {
        var name = (displayName ?: "")
            .substringAfterLast('/')
            .substringAfterLast('\\')
            .replace(Regex("[\\u0000-\\u001F\\u007F/:*?\"<>|]"), "_")
            .trim()
            .trim('.', ' ')
        if (name.isEmpty()) {
            val ext = MimeTypeMap.getSingleton().getExtensionFromMimeType(type)
            name = "shared-" + (index + 1) + if (!ext.isNullOrBlank()) "." + ext else ""
        }
        if (name.length > MAX_NAME_LENGTH) {
            val dot = name.lastIndexOf('.')
            name = if (dot > 0 && name.length - dot <= 11) {
                name.substring(0, MAX_NAME_LENGTH - (name.length - dot)) + name.substring(dot)
            } else {
                name.substring(0, MAX_NAME_LENGTH)
            }
        }
        return name
    }

    private fun uniqueName(name: String, usedNames: MutableSet<String>): String {
        if (usedNames.add(name.lowercase())) return name
        val dot = name.lastIndexOf('.')
        val base = if (dot > 0) name.substring(0, dot) else name
        val ext = if (dot > 0) name.substring(dot) else ""
        var n = 2
        while (true) {
            val candidate = base + " (" + n + ")" + ext
            if (usedNames.add(candidate.lowercase())) return candidate
            n++
        }
    }

    private fun fingerprint(
        action: String,
        mimeType: String?,
        text: String?,
        subject: String?,
        uris: List<Uri>
    ): String {
        val material = buildString {
            append(action).append('\n')
            append(mimeType ?: "").append('\n')
            append(text ?: "").append('\n')
            append(subject ?: "").append('\n')
            uris.forEach { append(it.toString()).append('\n') }
        }
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(material.toByteArray(Charsets.UTF_8))
        return digest.joinToString("") { "%02x".format(it) }
    }

    // ---------- pending state / pruning ----------

    private fun prefs() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun sharedRoot(appContext: Context): File = File(appContext.cacheDir, "shared")

    private fun deleteShareDir(id: String) {
        try {
            File(sharedRoot(context.applicationContext), id).deleteRecursively()
        } catch (e: Exception) {
            // The 24h prune is the backstop.
        }
    }

    /** Caller holds [lock]. */
    private fun readPendingLocked(): JSONObject? {
        val raw = prefs().getString(PREF_PENDING_JSON, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (e: Exception) {
            null
        }
    }

    /** Caller holds [lock]. */
    private fun isPendingCompleteLocked(): Boolean =
        prefs().getBoolean(PREF_PENDING_COMPLETE, false)

    /** Caller holds [lock]. Removes pending metadata and,
        optionally, its copied files. The last-fingerprint
        tombstone is deliberately kept. */
    private fun clearPendingLocked(deleteFiles: Boolean) {
        val pending = readPendingLocked()
        prefs().edit()
            .remove(PREF_PENDING_JSON)
            .remove(PREF_PENDING_COMPLETE)
            .remove(PREF_PENDING_FINGERPRINT)
            .apply()
        if (deleteFiles && pending != null) {
            val id = pending.optString("id")
            if (id.isNotBlank()) deleteShareDir(id)
        }
    }

    /** Caller holds [lock]. */
    private fun pruneExpiredPendingLocked(now: Long) {
        val pending = readPendingLocked() ?: return
        val receivedAt = pending.optLong("receivedAt", 0L)
        if (receivedAt > 0 && now - receivedAt > PRUNE_AFTER_MS) {
            copyJob?.cancelled = true
            copyJob = null
            clearPendingLocked(deleteFiles = true)
        }
    }

    /** Drop a pending share whose copy never completed and is
        not running in this process (it died with a previous
        process; the Uri grant is gone, so it cannot resume).
        Remembers its fingerprint so load() can recapture the
        same launch intent as a recovery. */
    private fun discardIncompletePending() {
        synchronized(lock) {
            val pending = readPendingLocked() ?: return
            if (!isPendingCompleteLocked() && copyJob == null) {
                recoveredIncompleteFingerprint =
                    prefs().getString(PREF_PENDING_FINGERPRINT, null)
                clearPendingLocked(deleteFiles = true)
            }
        }
    }

    /** Prune the expired pending share and any orphaned cache
        directories over 24h old (cancelled shares whose delete
        failed, copies from a dead process, …). The current
        pending share's directory is never pruned here. */
    private fun pruneOldShares() {
        try {
            val now = System.currentTimeMillis()
            val pendingId = synchronized(lock) {
                pruneExpiredPendingLocked(now)
                readPendingLocked()?.optString("id")
            }
            val root = sharedRoot(context.applicationContext)
            val children = root.listFiles() ?: return
            for (child in children) {
                if (child.name == pendingId) continue
                if (now - child.lastModified() > PRUNE_AFTER_MS) {
                    child.deleteRecursively()
                }
            }
        } catch (e: Exception) {
            Log.w(TAG, "Share prune failed: " + (e.message ?: "unknown error"))
        }
    }
}
