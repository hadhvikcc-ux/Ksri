package com.hadhvik.ksri.videoexport

import android.content.ContentUris
import android.content.ContentValues
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.media.MediaMetadataRetriever
import android.media.MediaScannerConnection
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.os.Handler
import android.os.Looper
import android.os.StatFs
import android.os.storage.StorageManager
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
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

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
        if (compressState == "running") {
            call.reject("A video compression is already running — wait for it to finish.")
            return
        }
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
            compressJob?.transformer?.cancel()
        } catch (e: Exception) {
            // Nothing to cancel, or already finished.
        }
        try {
            activeTransformer?.cancel()
        } catch (e: Exception) {
            // Nothing to cancel, or already finished.
        }
        super.handleOnDestroy()
    }

    // ==================================================================
    // VIDEO COMPRESSOR (Clean up photos -> Video compressor)
    // ------------------------------------------------------------------
    // compress({ id, maxShortSide, videoBitrate })
    //   -> Promise<{ id, compressedId, name, path, size, originalSize,
    //                savedBytes, smaller, durationMs,
    //                originalDurationMs, width, height }>
    // compressProgress() -> Promise<{ progress, state, id }>
    //   state: idle | running | done | error | cancelled. Poll while
    //   a compression runs (same contract as progress() above).
    // cancelCompress() -> Promise<{ cancelling }>
    //
    // Why here and not in ksri-media-cleaner: this plugin already
    // carries Media3 Transformer (the editor export above), while
    // the media-cleaner deliberately imports no androidx classes.
    // The storyboard export() above exposes no resolution cap or
    // bitrate, so compression is a separate method with its own
    // state; the two never run at once (one encoder at a time).
    //
    // Safety contract (JS in www/app.js orchestrates the rest):
    //  - The input is a MediaStore video id from the cleaner's
    //    biggest-videos list. The live row is re-queried here and
    //    anything already in Pictures/KsriDelete is refused.
    //  - Transformer writes a temp file in the app cache. The copy
    //    is VERIFIED before it is published anywhere: it must exist,
    //    be non-empty, decode (MediaMetadataRetriever), and its
    //    duration must match the original within tolerance
    //    (max(1.5s, 2%)). Any failure deletes only our temp file
    //    and rejects with a plain message — the original is never
    //    touched by this method at all.
    //  - Only after verification is the copy published, as
    //    "<original base> (compressed).mp4" in the SAME folder as
    //    the original when Android allows it (direct file write
    //    with All-files access; MediaStore insert with the
    //    original's RELATIVE_PATH without it). Collisions
    //    auto-rename ("... (compressed) (1).mp4"); nothing is ever
    //    overwritten. If the same folder refuses the copy (some
    //    folders, e.g. other apps' Android/media dirs, do), it
    //    falls back to Movies/KsriCompressed and the returned
    //    name/path say exactly where it landed — JS shows that.
    //  - Moving the ORIGINAL to Pictures/KsriDelete is a separate,
    //    later, explicit user tap handled by ksri-media-cleaner.
    //    Nothing here deletes or moves user media.
    // ==================================================================

    private data class CompressRow(
        val id: Long,
        val displayName: String,
        val relativePath: String,
        val volumeName: String?,
        val dataPath: String?,
        val size: Long,
        val dateTaken: Long
    )

    private class CompressJob(
        val call: PluginCall,
        val row: CompressRow,
        val tempFile: File,
        val originalDurationMs: Long
    ) {
        val finished = AtomicBoolean(false)
        @Volatile var transformer: Transformer? = null
    }

    @Volatile private var compressJob: CompressJob? = null
    @Volatile private var compressState = "idle"
    @Volatile private var compressFraction = 0f
    @Volatile private var compressCancelled = false

    @PluginMethod
    fun compress(call: PluginCall) {
        if (progressState == "running") {
            call.reject("A video export is already running — wait for it to finish.")
            return
        }
        if (compressJob != null && compressState == "running") {
            call.reject("A compression is already running — wait for it to finish.")
            return
        }
        if (Build.VERSION.SDK_INT < 29) {
            call.reject("Video compression needs Android 10 or later.")
            return
        }
        val id = when (val v = call.getData().opt("id")) {
            is Number -> v.toLong()
            is String -> v.toLongOrNull() ?: 0L
            else -> 0L
        }
        val maxShortSide = call.getInt("maxShortSide") ?: 720
        val videoBitrate = call.getInt("videoBitrate") ?: 4_000_000
        if (id <= 0L) {
            call.reject("That video could not be found.")
            return
        }
        if (maxShortSide !in 240..2160 || videoBitrate !in 300_000..20_000_000) {
            call.reject("That quality setting is not supported.")
            return
        }
        val row = queryCompressRow(id)
        if (row == null) {
            call.reject("Android could not find this video in the gallery index. The original was not touched.")
            return
        }
        if (isKsriDeletePath(row.relativePath)) {
            call.reject("This video is already in the Delete folder, so it was not compressed.")
            return
        }
        val uri = ContentUris.withAppendedId(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id
        )
        val info = retrieverInfo(uri, null)
        val originalDurationMs = info?.durationMs ?: 0L
        if (originalDurationMs <= 0L) {
            call.reject("Ksri could not read this video's length, so it was not compressed. The original was not touched.")
            return
        }
        // The temp copy lives in the app cache until verified and
        // published; refuse up front rather than filling the phone
        // mid-encode. Estimate from the target bitrate + audio.
        val estimatedBytes =
            (videoBitrate.toLong() + 160_000L) * originalDurationMs / 8_000L
        val freeBytes = try {
            StatFs(context.cacheDir.absolutePath).availableBytes
        } catch (e: Exception) {
            Long.MAX_VALUE
        }
        if (freeBytes < estimatedBytes + 32L * 1024 * 1024) {
            call.reject("Not enough free space to compress this video safely. Free some space and try again — the original was not touched.")
            return
        }

        val tempFile = File(
            context.cacheDir, "ksri-compress-$id-${System.currentTimeMillis()}.mp4"
        )
        val job = CompressJob(call, row, tempFile, originalDurationMs)
        val mediaItem = MediaItem.Builder().setUri(uri).build()
        val itemBuilder = EditedMediaItem.Builder(mediaItem)
        // Cap the SHORT side (720p means 720x1280 portrait /
        // 1280x720 landscape), preserving aspect. Only when the
        // source is actually bigger — never upscale. Display dims
        // account for rotation metadata.
        val shortSide = if (info != null && info.width > 0 && info.height > 0) {
            minOf(info.width, info.height)
        } else 0
        if (shortSide > maxShortSide) {
            itemBuilder.setEffects(
                Effects(
                    emptyList(),
                    listOf(Presentation.createForShortSide(maxShortSide))
                )
            )
        }
        val encoderFactory = DefaultEncoderFactory.Builder(context)
            .setRequestedVideoEncoderSettings(
                VideoEncoderSettings.Builder().setBitrate(videoBitrate).build()
            )
            .setEnableFallback(true)
            .build()
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .setEncoderFactory(encoderFactory)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, result: ExportResult) {
                    finishCompressSuccess(job)
                }

                override fun onError(
                    composition: Composition,
                    result: ExportResult,
                    exception: ExportException
                ) {
                    finishCompressError(job, exception)
                }
            })
            .build()
        job.transformer = transformer
        try {
            call.setKeepAlive(true)
        } catch (e: Exception) {
            // Best-effort, as in export() above.
        }
        compressJob = job
        compressCancelled = false
        compressFraction = 0f
        compressState = "running"
        try {
            transformer.start(itemBuilder.build(), tempFile.absolutePath)
        } catch (e: Exception) {
            finishCompressError(job, e)
        }
    }

    @PluginMethod
    fun compressProgress(call: PluginCall) {
        val job = compressJob
        if (job != null && compressState == "running") {
            try {
                val holder = ProgressHolder()
                val state = job.transformer?.getProgress(holder)
                if (state == Transformer.PROGRESS_STATE_AVAILABLE) {
                    compressFraction = holder.progress.coerceIn(0, 100) / 100f
                }
            } catch (e: Exception) {
                // Progress is best-effort; a failed poll never rejects.
            }
        }
        val result = JSObject()
            .put("progress", compressFraction.toDouble())
            .put("state", compressState)
        if (job != null) result.put("id", job.row.id)
        call.resolve(result)
    }

    @PluginMethod
    fun cancelCompress(call: PluginCall) {
        val job = compressJob
        val cancelling = job != null && compressState == "running"
        if (cancelling) {
            compressCancelled = true
            try {
                job.transformer?.cancel()
            } catch (e: Exception) {
                // The watchdog below still settles the call.
            }
            // Transformer.cancel() is expected to report through
            // onError, but never leave the JS promise hanging if a
            // device encoder swallows it: settle as cancelled after
            // a grace period if nothing else finished the job. The
            // job's finished flag makes double-settling impossible.
            mainHandler.postDelayed({
                if (!job.finished.get() && compressJob === job) {
                    finishCompressCancelled(job)
                }
            }, 3000L)
        }
        call.resolve(JSObject().put("cancelling", cancelling))
    }

    private fun finishCompressCancelled(job: CompressJob) {
        if (!job.finished.compareAndSet(false, true)) return
        compressState = "cancelled"
        if (compressJob === job) compressJob = null
        try {
            job.tempFile.delete()
        } catch (e: Exception) {
            // Our own temp file; best-effort cleanup.
        }
        mainHandler.post {
            job.call.reject("Compression cancelled — the original was not touched.")
        }
    }

    private fun finishCompressError(job: CompressJob, error: Exception) {
        if (compressCancelled) {
            finishCompressCancelled(job)
            return
        }
        if (!job.finished.compareAndSet(false, true)) return
        compressState = "error"
        if (compressJob === job) compressJob = null
        try {
            job.tempFile.delete()
        } catch (e: Exception) {
            // Our own temp file; best-effort cleanup.
        }
        val detail = error.message?.takeIf { it.isNotBlank() }
            ?: "this video could not be encoded on this phone"
        val causeText = error.cause?.message?.takeIf { it.isNotBlank() && it != detail }
        val message = "Compression failed: " +
            (if (causeText != null) "$detail — $causeText" else detail) +
            ". The original was not touched."
        mainHandler.post { job.call.reject(message) }
    }

    private fun finishCompressSuccess(job: CompressJob) {
        if (compressCancelled) {
            finishCompressCancelled(job)
            return
        }
        if (!job.finished.compareAndSet(false, true)) return
        // Verify + publish off the main thread (file copy of a
        // potentially large video), then settle the call.
        Thread {
            try {
                val temp = job.tempFile
                if (!temp.isFile || temp.length() <= 0L) {
                    throw IllegalStateException("the compressed copy was empty")
                }
                val info = retrieverInfo(null, temp)
                    ?: throw IllegalStateException("the compressed copy could not be read back")
                if (info.durationMs <= 0L || info.width <= 0 || info.height <= 0) {
                    throw IllegalStateException("the compressed copy could not be verified")
                }
                val tolerance = maxOf(1500L, job.originalDurationMs * 2L / 100L)
                if (kotlin.math.abs(info.durationMs - job.originalDurationMs) > tolerance) {
                    throw IllegalStateException(
                        "the compressed copy's length did not match the original"
                    )
                }
                val published = publishCompressedCopy(temp, job.row)
                var originalSize = job.row.size
                if (originalSize <= 0L) {
                    val dir = originalFolderDir(job.row)
                    val originalFile = if (dir != null && job.row.displayName.isNotBlank()) {
                        File(dir, job.row.displayName)
                    } else null
                    if (originalFile != null && originalFile.isFile) {
                        originalSize = originalFile.length()
                    }
                }
                compressFraction = 1f
                compressState = "done"
                if (compressJob === job) compressJob = null
                val out = JSObject()
                    .put("id", job.row.id)
                    .put("compressedId", published.id)
                    .put("name", published.name)
                    .put("path", published.relativePath)
                    .put("size", published.size)
                    .put("originalSize", originalSize)
                    .put("savedBytes", originalSize - published.size)
                    .put("smaller", published.size < originalSize)
                    .put("durationMs", info.durationMs)
                    .put("originalDurationMs", job.originalDurationMs)
                    .put("width", info.width)
                    .put("height", info.height)
                mainHandler.post { job.call.resolve(out) }
            } catch (e: Exception) {
                compressState = "error"
                if (compressJob === job) compressJob = null
                val detail = e.message?.takeIf { it.isNotBlank() }
                    ?: "the compressed copy could not be saved"
                mainHandler.post {
                    job.call.reject(
                        "Compression failed: $detail. The original was not touched."
                    )
                }
            } finally {
                try {
                    job.tempFile.delete()
                } catch (e: Exception) {
                    // Our own temp file; best-effort cleanup.
                }
            }
        }.start()
    }

    private data class PublishedCopy(
        val id: Long,
        val name: String,
        val relativePath: String,
        val size: Long
    )

    private data class RetrieverInfo(
        val durationMs: Long,
        val width: Int,
        val height: Int
    )

    /** Duration + display dimensions (rotation applied) for a
     *  content URI or a plain file; null when unreadable. */
    private fun retrieverInfo(uri: Uri?, file: File?): RetrieverInfo? {
        val retriever = MediaMetadataRetriever()
        return try {
            if (file != null) retriever.setDataSource(file.absolutePath)
            else if (uri != null) retriever.setDataSource(context, uri)
            else return null
            val duration = retriever.extractMetadata(
                MediaMetadataRetriever.METADATA_KEY_DURATION
            )?.toLongOrNull() ?: 0L
            var width = retriever.extractMetadata(
                MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH
            )?.toIntOrNull() ?: 0
            var height = retriever.extractMetadata(
                MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT
            )?.toIntOrNull() ?: 0
            val rotation = retriever.extractMetadata(
                MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION
            )?.toIntOrNull() ?: 0
            if (rotation == 90 || rotation == 270) {
                val swap = width
                width = height
                height = swap
            }
            RetrieverInfo(duration, width, height)
        } catch (e: Exception) {
            null
        } finally {
            try {
                retriever.release()
            } catch (e: Exception) {
                // Nothing to release cleanly; the info stands.
            }
        }
    }

    private fun queryCompressRow(id: Long): CompressRow? {
        val projection = mutableListOf(
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.SIZE,
            MediaStore.Video.Media.RELATIVE_PATH,
            MediaStore.Video.Media.VOLUME_NAME,
            MediaStore.Video.Media.DATE_TAKEN
        )
        @Suppress("DEPRECATION")
        projection.add(MediaStore.Video.Media.DATA)
        val uri = ContentUris.withAppendedId(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI, id
        )
        var cursor = try {
            context.contentResolver.query(uri, projection.toTypedArray(), null, null, null)
        } catch (e: Exception) {
            null
        }
        if (cursor == null) {
            // DATA can be unavailable/redacted; relative path +
            // volume + name is the primary locator anyway.
            @Suppress("DEPRECATION")
            projection.remove(MediaStore.Video.Media.DATA)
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
            fun long(column: String): Long {
                val index = c.getColumnIndex(column)
                return if (index >= 0 && !c.isNull(index)) c.getLong(index) else 0L
            }
            return CompressRow(
                id = id,
                displayName = text(MediaStore.Video.Media.DISPLAY_NAME) ?: "",
                relativePath = text(MediaStore.Video.Media.RELATIVE_PATH) ?: "",
                volumeName = text(MediaStore.Video.Media.VOLUME_NAME),
                dataPath = text(MediaStore.Video.Media.DATA),
                size = long(MediaStore.Video.Media.SIZE),
                dateTaken = long(MediaStore.Video.Media.DATE_TAKEN)
            )
        }
    }

    private fun isKsriDeletePath(path: String): Boolean {
        val p = path.replace('\\', '/').trim('/').lowercase()
        val target = "pictures/ksridelete"
        return p == target || p.endsWith("/$target") || p.contains("/$target/")
    }

    private fun compressedNameFor(originalName: String): String {
        val safe = File(originalName).name.ifBlank { "video.mp4" }
        val dot = safe.lastIndexOf('.')
        val base = if (dot > 0) safe.substring(0, dot) else safe
        return "$base (compressed).mp4"
    }

    /** Publish the verified temp copy next to the original when
     *  Android allows it, else Movies/KsriCompressed. Never
     *  overwrites: collisions auto-rename. Throws only when both
     *  destinations refused — the caller reports that honestly and
     *  the original remains untouched either way. */
    private fun publishCompressedCopy(temp: File, row: CompressRow): PublishedCopy {
        val wantedName = compressedNameFor(row.displayName)
        val originalFolder = row.relativePath.trim('/')
        // 1) All-files access: direct file write in the original's
        //    own folder on its own volume.
        if (hasAllFilesAccessForCompress()) {
            val destDir = originalFolderDir(row)
            if (destDir != null) {
                val dest = uniqueCompressDestination(destDir, wantedName)
                if (dest != null && copyFileVerified(temp, dest)) {
                    scanCompressPaths(listOf(dest.absolutePath))
                    return PublishedCopy(
                        id = mediaIdForPath(dest.absolutePath),
                        name = dest.name,
                        relativePath = originalFolder,
                        size = dest.length()
                    )
                }
            }
        }
        // 2) MediaStore insert into the original's folder. Some
        //    folders refuse new media from another app; that is a
        //    fallback trigger, not a failure of the compression.
        if (originalFolder.isNotBlank() && !isKsriDeletePath(originalFolder)) {
            try {
                return insertCompressedCopy(temp, row, wantedName, originalFolder)
            } catch (e: Exception) {
                // Fall through to Movies/KsriCompressed below.
            }
        }
        // 3) Deterministic fallback the UI can name plainly.
        return insertCompressedCopy(temp, row, wantedName, "Movies/KsriCompressed")
    }

    private fun insertCompressedCopy(
        temp: File,
        row: CompressRow,
        wantedName: String,
        relativePath: String
    ): PublishedCopy {
        val resolver = context.contentResolver
        val values = ContentValues().apply {
            put(MediaStore.Video.Media.DISPLAY_NAME, wantedName)
            put(MediaStore.Video.Media.MIME_TYPE, "video/mp4")
            put(MediaStore.Video.Media.RELATIVE_PATH, relativePath)
            put(MediaStore.Video.Media.IS_PENDING, 1)
            if (row.dateTaken > 0) {
                put(MediaStore.Video.Media.DATE_TAKEN, row.dateTaken)
            }
        }
        val uri = resolver.insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values)
            ?: throw IllegalStateException("Android would not save the compressed copy")
        try {
            resolver.openOutputStream(uri)?.use { out ->
                FileInputStream(temp).use { input -> input.copyTo(out) }
            } ?: throw IllegalStateException("Android would not save the compressed copy")
            val done = ContentValues().apply {
                put(MediaStore.Video.Media.IS_PENDING, 0)
            }
            resolver.update(uri, done, null, null)
        } catch (e: Exception) {
            // Remove only the pending row we just created.
            try {
                resolver.delete(uri, null, null)
            } catch (ignored: Exception) {
            }
            throw e
        }
        // The provider may have auto-renamed on collision; report
        // the name/path it actually used.
        var actualName = wantedName
        var actualPath = relativePath
        var actualSize = temp.length()
        try {
            resolver.query(
                uri,
                arrayOf(
                    MediaStore.Video.Media.DISPLAY_NAME,
                    MediaStore.Video.Media.RELATIVE_PATH,
                    MediaStore.Video.Media.SIZE
                ),
                null, null, null
            )?.use { c ->
                if (c.moveToFirst()) {
                    c.getString(0)?.takeIf { it.isNotBlank() }?.let { actualName = it }
                    c.getString(1)?.takeIf { it.isNotBlank() }?.let {
                        actualPath = it.trim('/')
                    }
                    val size = c.getLong(2)
                    if (size > 0) actualSize = size
                }
            }
        } catch (e: Exception) {
            // The copy is saved; the wanted name/path is the best
            // honest report available.
        }
        return PublishedCopy(
            id = try {
                ContentUris.parseId(uri)
            } catch (e: Exception) {
                0L
            },
            name = actualName,
            relativePath = actualPath,
            size = actualSize
        )
    }

    private fun hasAllFilesAccessForCompress(): Boolean {
        return Build.VERSION.SDK_INT >= 30 && try {
            Environment.isExternalStorageManager()
        } catch (e: Exception) {
            false
        }
    }

    /** The original's folder as a File, via volume + relative path
     *  (DATA alone can be redacted; it is only the fallback). */
    private fun originalFolderDir(row: CompressRow): File? {
        val relative = row.relativePath.trim('/')
        val root = compressVolumeRoot(row.volumeName)
        if (root != null && relative.isNotBlank() &&
            relative.split('/').none { it == ".." || it == "." }
        ) {
            val dir = File(root, relative)
            if (dir.isDirectory) return dir
        }
        val dataPath = row.dataPath
        if (!dataPath.isNullOrBlank()) {
            val parent = File(dataPath).parentFile
            if (parent != null && parent.isDirectory) return parent
        }
        return null
    }

    private fun compressVolumeRoot(volumeName: String?): File? {
        if (Build.VERSION.SDK_INT >= 30) {
            try {
                val manager =
                    context.getSystemService(Context.STORAGE_SERVICE) as? StorageManager
                val volumes = manager?.storageVolumes ?: emptyList()
                val match = when {
                    volumeName.isNullOrBlank() ||
                        volumeName == MediaStore.VOLUME_EXTERNAL_PRIMARY ->
                        volumes.firstOrNull { it.isPrimary }
                    else -> volumes.firstOrNull {
                        it.uuid?.equals(volumeName, ignoreCase = true) == true ||
                            it.directory?.name.equals(volumeName, ignoreCase = true)
                    }
                }
                match?.directory?.let { return it }
            } catch (e: Exception) {
                // Fall through to the primary-volume fallback.
            }
        }
        return if (volumeName.isNullOrBlank() ||
            volumeName == MediaStore.VOLUME_EXTERNAL_PRIMARY
        ) {
            @Suppress("DEPRECATION")
            try {
                Environment.getExternalStorageDirectory()
            } catch (e: Exception) {
                null
            }
        } else null
    }

    /** "name (compressed).mp4", then "name (compressed) (1).mp4",
     *  ... — an existing file (or a stale MediaStore row claiming
     *  the path) is never overwritten. */
    private fun uniqueCompressDestination(destDir: File, wantedName: String): File? {
        val dot = wantedName.lastIndexOf('.')
        val base = if (dot > 0) wantedName.substring(0, dot) else wantedName
        val extension = if (dot > 0) wantedName.substring(dot) else ""
        for (counter in 0..9999) {
            val name = if (counter == 0) wantedName else "$base ($counter)$extension"
            val candidate = File(destDir, name)
            if (!candidate.exists() && mediaIdForPath(candidate.absolutePath) == 0L) {
                return candidate
            }
        }
        return null
    }

    private fun mediaIdForPath(path: String): Long {
        return try {
            @Suppress("DEPRECATION")
            val cursor = context.contentResolver.query(
                MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
                arrayOf(MediaStore.Video.Media._ID),
                "${MediaStore.Video.Media.DATA} = ?",
                arrayOf(path),
                null
            )
            cursor?.use { if (it.moveToFirst()) it.getLong(0) else 0L } ?: 0L
        } catch (e: Exception) {
            0L
        }
    }

    /** Copy temp -> dest (dest is a fresh unique name), verifying
     *  the size matches exactly. On any failure only the partial
     *  destination we created is removed; the temp copy survives
     *  for the MediaStore fallback. */
    private fun copyFileVerified(source: File, dest: File): Boolean {
        return try {
            FileInputStream(source).use { input ->
                FileOutputStream(dest).use { output ->
                    val buffer = ByteArray(128 * 1024)
                    while (true) {
                        val read = input.read(buffer)
                        if (read <= 0) break
                        output.write(buffer, 0, read)
                    }
                    output.flush()
                    try {
                        output.channel.force(true)
                    } catch (e: Exception) {
                        // Size check below still applies.
                    }
                }
            }
            if (!dest.isFile || dest.length() != source.length()) {
                try {
                    dest.delete()
                } catch (ignored: Exception) {
                }
                false
            } else true
        } catch (e: Exception) {
            try {
                if (dest.exists()) dest.delete()
            } catch (ignored: Exception) {
            }
            false
        }
    }

    private fun scanCompressPaths(paths: List<String>) {
        if (paths.isEmpty()) return
        val latch = CountDownLatch(paths.size)
        try {
            MediaScannerConnection.scanFile(
                context, paths.toTypedArray(), null
            ) { _, _ -> latch.countDown() }
            latch.await(30, TimeUnit.SECONDS)
        } catch (e: Exception) {
            // The file is in place either way; the gallery index
            // catches up on its own scan.
        }
    }
    // ================= end VIDEO COMPRESSOR =================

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
