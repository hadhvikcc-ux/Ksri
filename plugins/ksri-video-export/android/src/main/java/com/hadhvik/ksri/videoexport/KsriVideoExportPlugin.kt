package com.hadhvik.ksri.videoexport

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.provider.MediaStore
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.BitmapOverlay
import androidx.media3.effect.Crop
import androidx.media3.effect.OverlayEffect
import androidx.media3.effect.Presentation
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileInputStream

/**
 * KsriVideoExport — Media3 Transformer MP4 export for the Ksri AI
 * video editor (www/video-editor.js).
 *
 * The JS editor builds a *storyboard* from the user's own photos
 * and clips (Ken Burns moves, transitions, captions, background
 * music) and previews it in the WebView. This plugin renders that
 * storyboard to a real MP4 on the device — no server, no cloud
 * video generation — and saves it to Documents/Ksri, from where
 * the JS side offers "Send to chat".
 *
 * JS API (see www/video-editor.js):
 *   export({ storyboard, outputName })
 *       -> Promise<{ fileName, path, uri, durationMs,
 *                    musicIncluded, fileSizeBytes }>
 *       Resolves only when the export has finished. The call is
 *       held open with setKeepAlive(true) until Transformer's
 *       onCompleted / onError fires; the export itself runs on
 *       Transformer's own background threads.
 *   progress() -> Promise<{ progress, state }>
 *       Poll this while an export runs. Capacitor PluginCall has
 *       no push channel, so there is no progress event — the page
 *       polls (e.g. every 500 ms). `progress` is 0..1, `state` is
 *       one of "idle" | "running" | "done" | "error".
 *
 * Input contract (storyboard JSON):
 *   { id, title, aspect, mood,
 *     music: { name, src } | null,
 *     shots: [{ id, mediaId, kind: 'photo'|'video', src,
 *               durationMs, move, transition, caption, textStyle,
 *               trimStartMs?, trimEndMs? }],
 *     totalMs }
 *   - `src` must be a file://, content://, http(s):// URI or an
 *     absolute file path (or a Capacitor
 *     "_capacitor_file_/" URI). A data: URI cannot be opened by
 *     Media3 — such a shot is skipped, never fatal.
 *   - `aspect` is "W:H" (e.g. "9:16", "16:9", "1:1"). Every shot
 *     is presented into that aspect with
 *     LAYOUT_SCALE_TO_FIT_WITH_CROP (full-bleed, like the preview).
 *
 * Degrade, never fail: Media3 Transformer does not support every
 * cinematic effect the preview shows. Each unsupported effect
 * degrades to the closest supported one (see README.md — the
 * effect degradation table). Every shot is pre-validated before
 * Transformer.start (file exists, non-empty, and a photo that
 * actually decodes) — a bad shot is skipped with a plain reason
 * instead of failing the whole export, and the success payload
 * reports the skipped shots. If no shot survives, the export
 * rejects with the specific reason for the first bad shot, never
 * a bare "Asset loader error". Rejections are plain messages,
 * never stack traces.
 *
 * No getActivity() is used anywhere: it returns BridgeActivity,
 * whose AppCompatActivity supertype chain is not on this module's
 * compile classpath (the same reason the screen-share and PiP
 * plugins avoid it). This plugin needs no Activity at all —
 * Transformer only needs a Context.
 *
 * No storage permission is declared: the MP4 is written to
 * Documents/Ksri through MediaStore (no permission needed on
 * modern Android for the app's own files there). Transformer
 * writes to a temp file in the app cache first (it needs a plain
 * file path), which is then published to MediaStore on success
 * and deleted either way.
 *
 * HONEST LIMITS — do not claim otherwise: the export is unproven
 * until CI builds it and the user exports a real storyboard on
 * the phone; Transformer behaviour (especially still-image
 * durations and mixed portrait/landscape inputs) varies by
 * device encoder. Crossfades are NOT supported by Transformer
 * at all (official Composition docs list "Crossfading video or
 * audio tracks" under current limitations), so every transition
 * degrades to a hard cut — see README.md.
 */
@OptIn(UnstableApi::class)
@CapacitorPlugin(name = "KsriVideoExport")
class KsriVideoExportPlugin : Plugin() {

    companion object {
        private const val EXPORT_DIR = "Ksri" // under Documents/
        private const val PHOTO_FRAME_RATE = 30
        private const val CAPTION_BITMAP_LONG_EDGE = 1280
    }

    @Volatile private var progressFraction = 0f
    @Volatile private var progressState = "idle" // idle | running | done | error
    @Volatile private var activeTransformer: Transformer? = null
    @Volatile private var pendingCall: PluginCall? = null
    @Volatile private var pendingTempFile: File? = null
    @Volatile private var pendingSkipped: List<JSObject>? = null
    @Volatile private var pendingFileName = ""
    @Volatile private var pendingDurationMs = 0L
    @Volatile private var pendingMusicIncluded = false
    @Volatile private var lastError: String? = null

    private val mainHandler = Handler(Looper.getMainLooper())

    // ------------------------------------------------------------------
    // export({ storyboard, outputName })
    // ------------------------------------------------------------------
    @PluginMethod
    fun export(call: PluginCall) {
        if (activeTransformer != null && progressState == "running") {
            call.reject("An export is already running — wait for it to finish.")
            return
        }
        val storyboard = call.getObject("storyboard")
        val shots = try {
            storyboard?.getJSONArray("shots")
        } catch (e: Exception) {
            null
        }
        if (storyboard == null || shots == null || shots.length() == 0) {
            call.reject("Add at least one photo or clip first.")
            return
        }

        val aspectRatio = parseAspect(storyboard.optString("aspect", "9:16"))
        val totalMs = storyboard.optLong("totalMs", 0L)
        val fileName = sanitizeFileName(
            call.getString("outputName")
                ?: "Ksri-${storyboard.optString("id", System.currentTimeMillis().toString())}.mp4"
        )

        // One EditedMediaItem per shot, in storyboard order.
        // Every shot is pre-validated BEFORE Transformer.start:
        // a file that does not exist, is empty, or (for photos)
        // does not decode is skipped with a plain reason instead
        // of letting Media3 fail the whole export with a bare
        // "Asset loader error" once it starts.
        val items = ArrayList<EditedMediaItem>()
        val skipped = ArrayList<JSObject>()
        var shotsDurationMs = 0L
        for (i in 0 until shots.length()) {
            val shot = try {
                shots.getJSONObject(i)
            } catch (e: Exception) {
                null
            } ?: continue
            val kind = shot.optString("kind", "photo")
            val src = shot.optString("src", "")
            val uri = resolveUri(src)
            if (uri == null) {
                // data: URIs and unparseable srcs never reach
                // Media3 — record why instead of failing silently.
                skipped.add(skipEntry(i, kind, if (src.trim().startsWith("data:")) "could not be prepared for export" else "could not be opened"))
                continue
            }
            val badReason = validateShotAsset(uri, kind)
            if (badReason != null) {
                skipped.add(skipEntry(i, kind, badReason))
                continue
            }
            val durationMs = shot.optLong("durationMs", 0L).coerceAtLeast(0L)
            val item = try {
                buildShotItem(uri, shot, durationMs, aspectRatio)
            } catch (e: Exception) {
                // One bad shot must not kill the export.
                null
            }
            if (item == null) {
                skipped.add(skipEntry(i, kind, "could not be prepared for export"))
                continue
            }
            items.add(item)
            shotsDurationMs += if (durationMs > 0) durationMs else estimatedShotMs(shot)
        }
        if (items.isEmpty()) {
            // Nothing survived pre-validation: refuse with the
            // specific reason for the first bad shot, not a
            // generic "could not open" message.
            val first = skipped.firstOrNull()
            val specific = if (first != null) {
                skipUserMessage(
                    first.optString("kind", "photo"),
                    first.optString("reason", "could not be opened")
                )
            } else {
                "Could not open any of the photos or clips."
            }
            call.reject("Export failed: $specific")
            return
        }
        val durationMs = if (totalMs > 0) totalMs else shotsDurationMs

        // Background music: a second, looping audio-only sequence
        // mixed under the video sequence. This is the Composition
        // API's documented way to add a background track (see
        // developer.android.com/media/media3/transformer/composition).
        // An unresolvable music file degrades to video-only.
        var musicIncluded = false
        var musicSequence: EditedMediaItemSequence? = null
        val music = try {
            storyboard.optJSONObject("music")
        } catch (e: Exception) {
            null
        }
        val musicUri = if (music != null) resolveUri(music.optString("src", "")) else null
        if (musicUri != null) {
            try {
                val musicItem = EditedMediaItem.Builder(MediaItem.fromUri(musicUri)).build()
                musicSequence = EditedMediaItemSequence.withAudioFrom(listOf(musicItem))
                    .buildUpon()
                    .setIsLooping(true)
                    .build()
                musicIncluded = true
            } catch (e: Exception) {
                musicSequence = null
                musicIncluded = false
            }
        }

        val videoSequence = EditedMediaItemSequence.withAudioAndVideoFrom(items)
        val composition = if (musicSequence != null) {
            Composition.Builder(videoSequence, musicSequence).build()
        } else {
            Composition.Builder(videoSequence).build()
        }

        val tempFile = File(context.cacheDir, "ksri-export-${System.currentTimeMillis()}.mp4")
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, result: ExportResult) {
                    finishExportSuccess(tempFile, fileName, durationMs, musicIncluded, result)
                }

                override fun onError(
                    composition: Composition,
                    result: ExportResult,
                    exception: ExportException
                ) {
                    finishExportError(tempFile, exception)
                }
            })
            .build()

        // Hold this call open until the listener fires. Capacitor
        // plugin methods run on the main thread; Transformer.start
        // returns immediately and does the work on its own threads.
        try {
            call.setKeepAlive(true)
        } catch (e: Exception) {
            // setKeepAlive is best-effort; without it the bridge may
            // still deliver the late resolve on most versions.
        }
        pendingCall = call
        pendingTempFile = tempFile
        pendingSkipped = skipped
        pendingFileName = fileName
        pendingDurationMs = durationMs
        pendingMusicIncluded = musicIncluded
        progressFraction = 0f
        progressState = "running"
        lastError = null
        activeTransformer = transformer
        try {
            transformer.start(composition, tempFile.absolutePath)
        } catch (e: Exception) {
            finishExportError(tempFile, e)
        }
    }

    // ------------------------------------------------------------------
    // progress() — poll while an export runs
    // ------------------------------------------------------------------
    @PluginMethod
    fun progress(call: PluginCall) {
        val transformer = activeTransformer
        if (transformer != null && progressState == "running") {
            try {
                val holder = ProgressHolder()
                val state = transformer.getProgress(holder)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    progressFraction = (holder.progress.coerceIn(0, 100)) / 100f
                }
            } catch (e: Exception) {
                // Progress is best-effort; a failed poll must not
                // reject — the export itself is unaffected.
            }
        }
        val result = JSObject()
            .put("progress", progressFraction.toDouble())
            .put("state", progressState)
        lastError?.let { result.put("error", it) }
        call.resolve(result)
    }

    override fun handleOnDestroy() {
        try {
            activeTransformer?.cancel()
        } catch (e: Exception) {
            // Nothing to cancel, or already finished.
        }
        super.handleOnDestroy()
    }

    // ------------------------------------------------------------------
    // Per-shot EditedMediaItem
    // ------------------------------------------------------------------
    private fun buildShotItem(
        uri: Uri,
        shot: org.json.JSONObject,
        durationMs: Long,
        aspectRatio: Float
    ): EditedMediaItem {
        val kind = shot.optString("kind", "photo")
        val mediaBuilder = MediaItem.Builder().setUri(uri)
        // Explicit MIME type: Media3 detects images from the
        // MediaItem MIME type first, then (content: only) the
        // resolver type, then the path extension. Setting it here
        // covers content:// URIs whose resolver returns null and
        // extensions Media3 does not map.
        mimeTypeForUri(uri)?.let { mediaBuilder.setMimeType(it) }

        // Video trim: only when the storyboard carries a trim range.
        val trimStartMs = shot.optLong("trimStartMs", 0L)
        val trimEndMs = shot.optLong("trimEndMs", 0L)
        if (kind == "video" && (trimStartMs > 0 || trimEndMs > 0)) {
            val clipping = MediaItem.ClippingConfiguration.Builder()
            if (trimStartMs > 0) clipping.setStartPositionMs(trimStartMs)
            if (trimEndMs > trimStartMs) clipping.setEndPositionMs(trimEndMs)
            mediaBuilder.setClippingConfiguration(clipping.build())
        }

        val builder = EditedMediaItem.Builder(mediaBuilder.build())
        if (kind == "photo") {
            // Still images have no inherent duration: Transformer
            // needs an explicit duration + frame rate (official
            // Transformations guide, "Image input").
            val photoMs = if (durationMs > 0) durationMs else 3000L
            builder.setDurationUs(photoMs * 1000L)
            builder.setFrameRate(PHOTO_FRAME_RATE)
            builder.setRemoveAudio(true)
        }

        val videoEffects = ArrayList<Effect>()
        // Output aspect first: full-bleed crop into the storyboard
        // aspect, matching the JS preview.
        videoEffects.add(
            Presentation.createForAspectRatio(
                aspectRatio,
                Presentation.LAYOUT_SCALE_TO_FIT_WITH_CROP
            )
        )
        // Ken Burns move — static closest equivalent (see README:
        // Transformer has no built-in animated zoom/pan).
        when (shot.optString("move", "static")) {
            "zoom-in" -> videoEffects.add(
                ScaleAndRotateTransformation.Builder().setScale(1.15f, 1.15f).build()
            )
            "dolly" -> videoEffects.add(
                ScaleAndRotateTransformation.Builder().setScale(1.25f, 1.25f).build()
            )
            "zoom-out" -> {
                // No-op by design: scaling below 1.0 would shrink
                // the frame into letterbox bars. Static full frame.
            }
            // Pan is a static off-centre crop: Crop takes NDC
            // edges (-1..1); a 1.6-wide window is 80% of the frame.
            // pan-left shows the right 80% (the end frame of a
            // leftward pan), pan-right the left 80%.
            "pan-left" -> videoEffects.add(Crop(-0.6f, 1.0f, -1f, 1f))
            "pan-right" -> videoEffects.add(Crop(-1.0f, 0.6f, -1f, 1f))
            else -> { /* "static" / unknown — no move effect */ }
        }
        // Caption: white text on a dark scrim, bottom-centre, drawn
        // onto a full-frame transparent bitmap and overlaid with
        // OverlayEffect + BitmapOverlay (see README).
        val caption = shot.optString("caption", "")
        if (caption.isNotBlank()) {
            captionBitmap(caption, aspectRatio)?.let { bitmap ->
                videoEffects.add(
                    OverlayEffect(listOf(BitmapOverlay.createStaticBitmapOverlay(bitmap)))
                )
            }
        }
        // NOTE: `transition` is intentionally NOT applied here.
        // Transformer lists crossfading as unsupported, so every
        // transition degrades to a hard cut — see README.md.
        if (videoEffects.isNotEmpty()) {
            builder.setEffects(
                // Effects lives in androidx.media3.transformer in
                // 1.11.1, not androidx.media3.common — the common
                // package has no Effects class.
                Effects(emptyList(), videoEffects)
            )
        }
        return builder.build()
    }

    // ------------------------------------------------------------------
    // Completion — always back on the main thread, plain messages only
    // ------------------------------------------------------------------
    private fun finishExportSuccess(
        tempFile: File,
        fileName: String,
        durationMs: Long,
        musicIncluded: Boolean,
        result: ExportResult
    ) {
        val call = pendingCall
        val skipped = pendingSkipped
        activeTransformer = null
        pendingCall = null
        pendingTempFile = null
        pendingSkipped = null
        mainHandler.post {
            try {
                val (path, uri) = publishToMediaStore(tempFile, fileName)
                progressFraction = 1f
                progressState = "done"
                val out = JSObject()
                    .put("fileName", fileName)
                    .put("path", path)
                    .put("uri", uri)
                    .put("durationMs", durationMs)
                    .put("musicIncluded", musicIncluded)
                    .put("fileSizeBytes", result.fileSizeBytes)
                if (!skipped.isNullOrEmpty()) {
                    out.put("skippedShots", org.json.JSONArray(skipped))
                }
                call?.resolve(out)
            } catch (e: Exception) {
                progressState = "error"
                lastError = "Export finished but the video could not be saved to Documents/Ksri."
                call?.reject(lastError)
            } finally {
                try {
                    tempFile.delete()
                } catch (e: Exception) {
                    // Temp cleanup is best-effort.
                }
            }
        }
    }

    private fun finishExportError(tempFile: File, error: Exception) {
        val call = pendingCall
        activeTransformer = null
        pendingCall = null
        pendingTempFile = null
        pendingSkipped = null
        // Plain message only — never a stack trace or exception class.
        // Include the underlying cause (one level) when it says
        // something the top message does not; Media3's bare
        // "Asset loader error" carries no detail at all, so a bare
        // one gets a plain clarification instead of going out alone.
        val message = exportErrorMessage(error)
        progressState = "error"
        lastError = message
        mainHandler.post {
            call?.reject(message)
            try {
                tempFile.delete()
            } catch (e: Exception) {
                // Temp cleanup is best-effort.
            }
        }
    }

    /** One plain "Export failed: …" sentence from a Transformer (or
     *  start-time) failure. The cause is appended once, in plain
     *  words, when it adds information the top message lacks. */
    private fun exportErrorMessage(error: Exception): String {
        val detail = error.message?.takeIf { it.isNotBlank() }
            ?: "the video could not be encoded on this device."
        val causeText = error.cause?.message?.takeIf { it.isNotBlank() && it != detail }
        val clarified = if (causeText != null) {
            "$detail — $causeText"
        } else if (detail == "Asset loader error") {
            "$detail — a photo or clip in this story could not be read"
        } else {
            detail
        }
        return "Export failed: $clarified"
    }

    // ------------------------------------------------------------------
    // MediaStore publish — Documents/Ksri, no storage permission
    // ------------------------------------------------------------------
    /**
     * Returns (display path, content URI string). API 29+ uses
     * MediaStore with RELATIVE_PATH Documents/Ksri; API 26–28
     * (below RELATIVE_PATH) writes the public Documents dir
     * directly and notifies the media scanner.
     */
    private fun publishToMediaStore(tempFile: File, fileName: String): Pair<String, String> {
        val resolver = context.contentResolver
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val values = ContentValues().apply {
                put(MediaStore.Video.Media.DISPLAY_NAME, fileName)
                put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
                put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/$EXPORT_DIR")
                put(MediaStore.Video.Media.IS_PENDING, 1)
            }
            val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
                ?: throw IllegalStateException("MediaStore insert returned null")
            try {
                resolver.openOutputStream(uri)?.use { out ->
                    FileInputStream(tempFile).use { input -> input.copyTo(out) }
                } ?: throw IllegalStateException("Could not open MediaStore output stream")
                ContentValues().apply { put(MediaStore.Video.Media.IS_PENDING, 0) }
                    .let { done -> resolver.update(uri, done, null, null) }
            } catch (e: Exception) {
                try {
                    resolver.delete(uri, null, null)
                } catch (ignored: Exception) {
                }
                throw e
            }
            @Suppress("DEPRECATION")
            val path = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                "$EXPORT_DIR/$fileName"
            ).absolutePath
            return Pair(path, uri.toString())
        } else {
            @Suppress("DEPRECATION")
            val dir = File(
                Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS),
                EXPORT_DIR
            )
            if (!dir.exists()) dir.mkdirs()
            val dest = File(dir, fileName)
            FileInputStream(tempFile).use { input ->
                dest.outputStream().use { out -> input.copyTo(out) }
            }
            MediaScannerConnection.scanFile(
                context, arrayOf(dest.absolutePath), arrayOf("video/mp4"), null
            )
            return Pair(dest.absolutePath, Uri.fromFile(dest).toString())
        }
    }

    // ------------------------------------------------------------------
    // Helpers
    // ------------------------------------------------------------------
    /** "9:16" -> 0.5625f. Anything unparseable falls back to 9:16. */
    private fun parseAspect(aspect: String): Float {
        return try {
            val parts = aspect.split(":")
            if (parts.size == 2) {
                val w = parts[0].trim().toFloat()
                val h = parts[1].trim().toFloat()
                if (w > 0 && h > 0) w / h else 9f / 16f
            } else {
                9f / 16f
            }
        } catch (e: Exception) {
            9f / 16f
        }
    }

    private fun sanitizeFileName(name: String): String {
        val clean = name.trim().replace(Regex("[^A-Za-z0-9._-]"), "_")
            .trim('_', '.').ifEmpty { "Ksri-video" }
        return if (clean.endsWith(".mp4", ignoreCase = true)) clean else "$clean.mp4"
    }

    // ------------------------------------------------------------------
    // Shot pre-validation + MIME types
    // ------------------------------------------------------------------
    /** MIME type for a shot URI, from the path extension (photos
     *  and clips), falling back to the ContentResolver type for
     *  content:// URIs. Null when unknown — Media3 then decides
     *  for itself. Plain string literals, no MimeTypes constants
     *  to get wrong. */
    private fun mimeTypeForUri(uri: Uri): String? {
        val ext = uri.path?.substringAfterLast('.', "")?.lowercase().orEmpty()
        val byExt = when (ext) {
            "jpg", "jpeg" -> "image/jpeg"
            "png" -> "image/png"
            "webp" -> "image/webp"
            "heic", "heif" -> "image/heic"
            "gif" -> "image/gif"
            "mp4", "m4v" -> "video/mp4"
            "mov" -> "video/quicktime"
            "webm" -> "video/webm"
            "mkv" -> "video/x-matroska"
            "3gp" -> "video/3gpp"
            else -> null
        }
        if (byExt != null) return byExt
        if (uri.scheme == "content") {
            return try {
                context.contentResolver.getType(uri)?.takeIf { it.isNotBlank() }
            } catch (e: Exception) {
                null
            }
        }
        return null
    }

    /** Pre-validation for one shot, run before Transformer.start.
     *  Returns null when the asset looks usable, otherwise a short
     *  plain reason ("file not found", "file is empty",
     *  "photo could not be decoded", "could not be opened").
     *  http(s):// assets are not checked here — a network probe
     *  would be slow and unreliable, so the loader tries them. */
    private fun validateShotAsset(uri: Uri, kind: String): String? {
        return try {
            when (uri.scheme) {
                "file" -> {
                    val file = File(uri.path ?: return "could not be opened")
                    if (!file.exists()) return "file not found"
                    if (file.length() == 0L) return "file is empty"
                    if (kind == "photo") {
                        var ok = false
                        try {
                            FileInputStream(file).use { ok = photoDecodes(it) }
                        } catch (e: Exception) {
                            return "could not be opened"
                        }
                        if (!ok) return "photo could not be decoded"
                    }
                    null
                }
                "content" -> {
                    val stream = try {
                        context.contentResolver.openInputStream(uri)
                    } catch (e: Exception) {
                        null
                    } ?: return "could not be opened"
                    if (kind == "photo") {
                        val ok = try {
                            photoDecodes(stream)
                        } finally {
                            try { stream.close() } catch (ignored: Exception) { }
                        }
                        if (!ok) return "photo could not be decoded"
                        null
                    } else {
                        // Video: one readable byte proves the asset
                        // is there and non-empty.
                        try {
                            if (stream.read() < 0) "file is empty" else null
                        } catch (e: Exception) {
                            "could not be opened"
                        } finally {
                            try { stream.close() } catch (ignored: Exception) { }
                        }
                    }
                }
                else -> null // http(s) and anything else: let the loader try.
            }
        } catch (e: Exception) {
            "could not be opened"
        }
    }

    /** True when the stream holds a decodable image (bounds only —
     *  the pixels are never decoded here). */
    private fun photoDecodes(stream: java.io.InputStream): Boolean {
        return try {
            val opts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeStream(stream, null, opts)
            opts.outWidth > 0 && opts.outHeight > 0
        } catch (e: Exception) {
            false
        }
    }

    private fun skipEntry(index: Int, kind: String, reason: String): JSObject {
        return JSObject().put("index", index).put("kind", kind).put("reason", reason)
    }

    /** Plain user-facing sentence for the first skipped shot, used
     *  when nothing survives pre-validation. */
    private fun skipUserMessage(kind: String, reason: String): String {
        val what = if (kind == "video") "The clip" else "The photo"
        val other = if (kind == "video") "clip" else "photo"
        return when (reason) {
            "file not found" -> "$what could not be found — it may have been deleted. Try a different $other."
            "file is empty" -> "$what file is empty and cannot be used. Try a different $other."
            "photo could not be decoded" -> "The photo could not be read — it may be damaged or in a format this phone cannot decode. Try a different photo."
            "could not be prepared for export" -> "$what could not be prepared for export. Try a different $other."
            else -> "$what could not be opened. Try a different $other."
        }
    }

    /**
     * Resolves a JS-side `src` to a Uri Media3 can open, or null
     * if it cannot be opened (caller skips that shot / music).
     * data: URIs are not supported by Media3 and return null.
     */
    private fun resolveUri(src: String?): Uri? {
        val s = src?.trim().orEmpty()
        if (s.isEmpty() || s.startsWith("data:")) return null
        return try {
            when {
                s.startsWith("content://") || s.startsWith("file://") ||
                    s.startsWith("http://") || s.startsWith("https://") -> Uri.parse(s)
                s.contains("_capacitor_file_/") ->
                    Uri.fromFile(File(s.substringAfter("_capacitor_file_/")))
                s.startsWith("/") -> Uri.fromFile(File(s))
                else -> {
                    val file = File(s)
                    if (file.exists()) Uri.fromFile(file) else null
                }
            }
        } catch (e: Exception) {
            null
        }
    }

    /** Fallback duration for a video shot with no durationMs. */
    private fun estimatedShotMs(shot: org.json.JSONObject): Long {
        val trimStart = shot.optLong("trimStartMs", 0L)
        val trimEnd = shot.optLong("trimEndMs", 0L)
        return if (trimEnd > trimStart) trimEnd - trimStart else 0L
    }

    /**
     * Draws a caption onto a full-frame transparent bitmap (long
     * edge 1280px, sized to the storyboard aspect): white bold
     * text, bottom-centre, on a dark rounded scrim. Full-frame so
     * placement does not depend on overlay anchoring defaults.
     * Returns null if the text cannot be drawn.
     */
    private fun captionBitmap(caption: String, aspectRatio: Float): Bitmap? {
        return try {
            val width: Int
            val height: Int
            if (aspectRatio >= 1f) {
                width = CAPTION_BITMAP_LONG_EDGE
                height = (CAPTION_BITMAP_LONG_EDGE / aspectRatio).toInt().coerceAtLeast(240)
            } else {
                height = CAPTION_BITMAP_LONG_EDGE
                width = (CAPTION_BITMAP_LONG_EDGE * aspectRatio).toInt().coerceAtLeast(240)
            }
            val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
            val canvas = Canvas(bitmap)
            val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.WHITE
                textSize = (width * 0.052f).coerceIn(28f, 64f)
                typeface = Typeface.DEFAULT_BOLD
                textAlign = Paint.Align.CENTER
            }
            // Word-wrap to the frame width (max 3 lines).
            val maxLineWidth = width * 0.86f
            val lines = ArrayList<String>()
            var rest = caption.trim()
            while (rest.isNotEmpty() && lines.size < 3) {
                var take = paint.breakText(rest, true, maxLineWidth, null)
                if (take <= 0) take = rest.length
                // Prefer a word boundary.
                if (take < rest.length) {
                    val space = rest.lastIndexOf(' ', take)
                    if (space > 0) take = space
                }
                lines.add(rest.substring(0, take).trim())
                rest = rest.substring(take).trim()
            }
            if (lines.isEmpty()) return null
            val lineHeight = paint.fontSpacing
            val blockHeight = lineHeight * lines.size
            val bottomMargin = height * 0.08f
            val blockTop = height - bottomMargin - blockHeight
            val scrim = RectF(
                width * 0.05f, blockTop - lineHeight * 0.35f,
                width * 0.95f, height - bottomMargin + lineHeight * 0.45f
            )
            val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(150, 0, 0, 0)
            }
            canvas.drawRoundRect(scrim, 28f, 28f, scrimPaint)
            val baselineTop = blockTop - paint.ascent()
            lines.forEachIndexed { index, line ->
                canvas.drawText(line, width / 2f, baselineTop + index * lineHeight, paint)
            }
            bitmap
        } catch (e: Exception) {
            null
        }
    }
}
