package com.hadhvik.ksri.screenshare

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.graphics.Bitmap
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.hardware.display.VirtualDisplay
import android.media.Image
import android.media.ImageReader
import android.media.projection.MediaProjection
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.util.DisplayMetrics
import android.view.WindowManager
import androidx.core.app.NotificationCompat
import java.io.ByteArrayOutputStream

/**
 * Foreground service that owns the MediaProjection.
 *
 * Flow (Android 14+ requires this exact order):
 *   1. The plugin starts this service FIRST, as a foreground service
 *      of type mediaProjection.
 *   2. Only then does the service call getMediaProjection() — calling
 *      it without the service running throws a SecurityException.
 *   3. The projection renders into a VirtualDisplay backed by an
 *      ImageReader; each new frame is downscaled and JPEG-compressed
 *      on a background thread and handed to [onFrame] as bytes.
 *
 * The service runs in the app process. It stops itself when the
 * projection ends (user revokes it from the system UI), when the app
 * is swiped away ([onTaskRemoved]), or when the plugin calls
 * stopService — every path releases the VirtualDisplay, the
 * ImageReader and the MediaProjection, and fires [onStopped].
 */
class ScreenShareService : Service() {

    companion object {
        private const val NOTIF_ID = 2001
        private const val CHANNEL_ID = "ksri-screen-share"

        /** True while a projection is up (set on the service thread). */
        @Volatile
        var isRunning: Boolean = false
            private set

        /** Size of the frames being produced (0 x 0 when not running). */
        @Volatile
        var currentWidth: Int = 0
            private set

        @Volatile
        var currentHeight: Int = 0
            private set

        /** Set by the plugin before the service starts; invoked with
         *  each JPEG frame (service reader thread — the plugin posts
         *  it to the main thread before notifying the page). */
        @Volatile
        var onFrame: ((ByteArray) -> Unit)? = null

        /** Invoked on the main thread when the capture has fully
         *  stopped (any cause). The plugin forwards it to the page
         *  as the "captureStopped" event. */
        @Volatile
        var onStopped: (() -> Unit)? = null
    }

    private var mediaProjection: MediaProjection? = null
    private var virtualDisplay: VirtualDisplay? = null
    private var imageReader: ImageReader? = null
    private var readerThread: HandlerThread? = null
    private var maxWidth = 640
    private var quality = 60
    private var minFrameIntervalMs = 80L
    private var lastFrameAt = 0L
    private var stopped = false
    private val mainHandler = Handler(Looper.getMainLooper())

    private val projectionCallback = object : MediaProjection.Callback() {
        override fun onStop() {
            // The user revoked the projection from the system UI.
            mainHandler.post { stopCapture() }
        }
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (isRunning) return START_STICKY
        val resultCode = intent?.getIntExtra("resultCode", 0) ?: 0
        val data: Intent? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            intent?.getParcelableExtra("data", Intent::class.java)
        } else {
            @Suppress("DEPRECATION")
            intent?.getParcelableExtra("data")
        }
        maxWidth = intent?.getIntExtra("maxWidth", 640) ?: 640
        quality = (intent?.getIntExtra("quality", 60) ?: 60).coerceIn(10, 90)
        val fps = intent?.getIntExtra("fps", 12) ?: 12
        minFrameIntervalMs = if (fps > 0) 1000L / fps else 80L
        if (resultCode == 0 || data == null) {
            stopSelf()
            return START_NOT_STICKY
        }
        // Foreground FIRST — Android 14+ refuses getMediaProjection()
        // unless a mediaProjection-typed foreground service is
        // already running.
        startForegroundWithType()
        val projection = try {
            val mpm = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            mpm.getMediaProjection(resultCode, data)
        } catch (e: Exception) {
            null
        } ?: run {
            stopSelf()
            return START_NOT_STICKY
        }
        mediaProjection = projection
        projection.registerCallback(projectionCallback, mainHandler)
        stopped = false
        // isRunning goes true only AFTER startCapture has set
        // currentWidth/currentHeight and created the VirtualDisplay:
        // the plugin polls isRunning and then reads the size, and
        // resolving with 0x0 made the page fall back to a wrong-size
        // canvas for the first share.
        startCapture(projection)
        isRunning = true
        return START_STICKY
    }

    private fun startForegroundWithType() {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Ksri screen sharing",
                NotificationManager.IMPORTANCE_LOW
            )
            channel.description = "Shown while Ksri shares your screen in a call"
            nm.createNotificationChannel(channel)
        }
        // getLaunchIntentForPackage() is @Nullable, and
        // PendingIntent.getActivity() requires a non-null Intent — a
        // direct pass is a Kotlin compile error. (In practice the app
        // always has a launch intent; a null just means no tap action.)
        val launch = packageManager.getLaunchIntentForPackage(packageName)
        val pi = launch?.let {
            PendingIntent.getActivity(
                this, 0, it,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )
        }
        val notification: Notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("Ksri is sharing your screen")
            .setContentText("Tap to return to the call")
            .setSmallIcon(android.R.drawable.ic_menu_share)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID, notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            )
        } else {
            @Suppress("DEPRECATION")
            startForeground(NOTIF_ID, notification)
        }
    }

    private fun startCapture(projection: MediaProjection) {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        val screenW = metrics.widthPixels
        val screenH = metrics.heightPixels
        // Downscale to maxWidth, keeping the aspect ratio: a 1080p
        // phone screen at full size would be ~1 MB per JPEG frame,
        // far too much for the JS bridge at 12 fps.
        val targetW = maxWidth.coerceAtMost(screenW).coerceAtLeast(160)
        val targetH = ((screenH.toLong() * targetW) / screenW).toInt().coerceAtLeast(1)
        currentWidth = targetW
        currentHeight = targetH
        val thread = HandlerThread("ksri-screen-reader").also { it.start() }
        readerThread = thread
        val reader = ImageReader.newInstance(targetW, targetH, PixelFormat.RGBA_8888, 2)
        imageReader = reader
        reader.setOnImageAvailableListener({ r ->
            // ALWAYS acquire, even when throttling. Returning early
            // without acquiring leaves the image in the reader's
            // queue; with maxImages=2 the queue fills after two
            // throttled frames, the VirtualDisplay producer stalls,
            // no new image ever becomes available, and this listener
            // never fires again — the share froze on its first frame
            // (reported on the phone 2026-12-16). acquireLatestImage
            // also discards any older queued frames, so the queue
            // can never back up.
            val image = try {
                r.acquireLatestImage()
            } catch (e: Exception) {
                null
            } ?: return@setOnImageAvailableListener
            val now = System.currentTimeMillis()
            // Throttle to the requested fps and never queue frames:
            // a slow encode just drops a frame instead of lagging.
            // (Encode runs synchronously on this reader thread, so
            // callbacks are serialised and no "encoding" flag is
            // needed — a callback queued during a slow encode just
            // acquires the latest frame when it runs.)
            if (now - lastFrameAt < minFrameIntervalMs) {
                try { image.close() } catch (e: Exception) { /* ignore */ }
                return@setOnImageAvailableListener
            }
            lastFrameAt = now
            try {
                val jpeg = imageToJpeg(image, targetW, targetH)
                if (jpeg != null) onFrame?.invoke(jpeg)
            } catch (e: Exception) {
                // A bad frame must never kill the capture loop.
            } finally {
                try { image.close() } catch (e: Exception) { /* ignore */ }
            }
        }, Handler(thread.looper))
        virtualDisplay = projection.createVirtualDisplay(
            "KsriScreenShare", targetW, targetH, metrics.densityDpi,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_AUTO_MIRROR, reader.surface, null, null
        )
    }

    private fun imageToJpeg(image: Image, width: Int, height: Int): ByteArray? {
        val plane = image.planes[0]
        val buffer = plane.buffer
        val pixelStride = plane.pixelStride
        val rowStride = plane.rowStride
        val rowPadding = rowStride - pixelStride * width
        val bitmap = Bitmap.createBitmap(
            width + rowPadding / pixelStride, height, Bitmap.Config.ARGB_8888
        )
        bitmap.copyPixelsFromBuffer(buffer)
        val cropped = if (rowPadding == 0) bitmap
            else Bitmap.createBitmap(bitmap, 0, 0, width, height)
        val out = ByteArrayOutputStream()
        val ok = cropped.compress(Bitmap.CompressFormat.JPEG, quality, out)
        if (cropped !== bitmap) cropped.recycle()
        bitmap.recycle()
        return if (ok) out.toByteArray() else null
    }

    /** Release everything, in order. Safe to call twice. */
    private fun stopCapture() {
        if (stopped) return
        stopped = true
        try { virtualDisplay?.release() } catch (e: Exception) { /* ignore */ }
        virtualDisplay = null
        try { imageReader?.close() } catch (e: Exception) { /* ignore */ }
        imageReader = null
        try { mediaProjection?.unregisterCallback(projectionCallback) } catch (e: Exception) { /* ignore */ }
        try { mediaProjection?.stop() } catch (e: Exception) { /* ignore */ }
        mediaProjection = null
        try { readerThread?.quitSafely() } catch (e: Exception) { /* ignore */ }
        readerThread = null
        isRunning = false
        currentWidth = 0
        currentHeight = 0
        mainHandler.post { onStopped?.invoke() }
        try { stopForeground(STOP_FOREGROUND_REMOVE) } catch (e: Exception) { /* ignore */ }
        stopSelf()
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // The app was swiped away from recents: never leave a
        // projection running with no app to stop it.
        stopCapture()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        stopCapture()
        super.onDestroy()
    }
}
