package com.hadhvik.ksri.screenshare

import android.app.Activity
import android.content.Intent
import android.media.projection.MediaProjectionManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.util.Base64
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * KsriScreenShare — real screen capture for the installed Android
 * app. The WebView has no getDisplayMedia, so the page cannot capture
 * the screen itself; this plugin does it natively and pushes JPEG
 * frames to the page as "screenFrame" events, which the JS side
 * paints onto a canvas and turns into a video track
 * (canvas.captureStream) for the existing replaceTrack call path.
 *
 * JS API (see www/app.js, startNativeScreenCapture):
 *   startCapture({ maxWidth, quality, fps })
 *       -> Promise<{ width, height, alreadyRunning }>
 *       Raises the system MediaProjection consent dialog. Resolves
 *       once the foreground service is up and frames are flowing.
 *       Rejects with "Screen capture was cancelled." when the user
 *       declines the dialog.
 *   stopCapture() -> Promise<void>
 *       Stops the service, the MediaProjection and the frame loop.
 *   isCapturing() -> Promise<{ capturing }>
 * Events:
 *   "screenFrame" { data: base64 JPEG } — ~12 fps, downscaled.
 *   "captureStopped" {} — the projection ended (revoked, or the
 *       service stopped); the page must stop its canvas track.
 */
@CapacitorPlugin(name = "KsriScreenShare")
class KsriScreenSharePlugin : Plugin() {

    private val mainHandler = Handler(Looper.getMainLooper())
    private var pendingCall: PluginCall? = null
    private var pendingMaxWidth = 640
    private var pendingQuality = 60
    private var pendingFps = 12

    @PluginMethod
    fun startCapture(call: PluginCall) {
        val maxWidth = call.getInt("maxWidth", 640) ?: 640
        val quality = call.getInt("quality", 60) ?: 60
        val fps = call.getInt("fps", 12) ?: 12
        // Already capturing (e.g. a second Share tap while sharing):
        // just report the running size instead of asking again.
        if (ScreenShareService.isRunning) {
            call.resolve(
                JSObject()
                    .put("width", ScreenShareService.currentWidth)
                    .put("height", ScreenShareService.currentHeight)
                    .put("alreadyRunning", true)
            )
            return
        }
        // Any Context can fetch the MediaProjectionManager. Using
        // getContext() (not getActivity()) matters for compilation:
        // getActivity() returns AppCompatActivity, whose supertype
        // chain (FragmentActivity, ...) would have to be on this
        // module's compile classpath — the Capacitor library declares
        // appcompat/fragment as `implementation`, so they are NOT
        // visible here. A Context needs none of that.
        val mpm = context.getSystemService(MediaProjectionManager::class.java)
        if (mpm == null) {
            call.reject("Screen capture is not available on this device.")
            return
        }
        pendingCall = call
        pendingMaxWidth = maxWidth
        pendingQuality = quality
        pendingFps = fps
        // The system consent dialog ("Start recording or casting
        // with Ksri?"). The answer arrives in handleScreenCaptureResult.
        val intent = mpm.createScreenCaptureIntent()
        startActivityForResult(call, intent, "handleScreenCaptureResult")
    }

    @ActivityCallback
    private fun handleScreenCaptureResult(call: PluginCall?, result: ActivityResult?) {
        val pending = pendingCall
        pendingCall = null
        if (pending == null) return
        if (call == null || result == null || result.resultCode != Activity.RESULT_OK || result.data == null) {
            pending.reject("Screen capture was cancelled.")
            return
        }
        // Wire frame delivery BEFORE the service starts so the first
        // frames are not lost. Frames arrive on the service thread;
        // they are posted to the main thread before notifyListeners.
        ScreenShareService.onFrame = { jpeg ->
            val base64 = Base64.encodeToString(jpeg, Base64.NO_WRAP)
            mainHandler.post {
                notifyListeners("screenFrame", JSObject().put("data", base64))
            }
        }
        ScreenShareService.onStopped = {
            mainHandler.post {
                notifyListeners("captureStopped", JSObject())
            }
        }
        // Start the foreground service BEFORE getMediaProjection():
        // Android 14+ throws unless the mediaProjection-typed service
        // is already running (the service calls getMediaProjection
        // itself, in onStartCommand).
        val svc = Intent(context, ScreenShareService::class.java)
        svc.putExtra("resultCode", result.resultCode)
        svc.putExtra("data", result.data)
        svc.putExtra("maxWidth", pendingMaxWidth)
        svc.putExtra("quality", pendingQuality)
        svc.putExtra("fps", pendingFps)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            context.startForegroundService(svc)
        } else {
            @Suppress("DEPRECATION")
            context.startService(svc)
        }
        // The service sets isRunning once the VirtualDisplay is up
        // (normally within a frame or two); wait for it before
        // resolving, so the page never paints a 0x0 canvas.
        waitForServiceStart(pending, 0)
    }

    private fun waitForServiceStart(call: PluginCall, tries: Int) {
        if (ScreenShareService.isRunning) {
            call.resolve(
                JSObject()
                    .put("width", ScreenShareService.currentWidth)
                    .put("height", ScreenShareService.currentHeight)
                    .put("alreadyRunning", false)
            )
            return
        }
        if (tries >= 50) {
            ScreenShareService.onFrame = null
            ScreenShareService.onStopped = null
            call.reject("Screen capture did not start.")
            return
        }
        mainHandler.postDelayed({ waitForServiceStart(call, tries + 1) }, 100)
    }

    @PluginMethod
    fun stopCapture(call: PluginCall) {
        stopCaptureInternal()
        call.resolve()
    }

    @PluginMethod
    fun isCapturing(call: PluginCall) {
        call.resolve(JSObject().put("capturing", ScreenShareService.isRunning))
    }

    private fun stopCaptureInternal() {
        ScreenShareService.onFrame = null
        ScreenShareService.onStopped = null
        try {
            context.stopService(Intent(context, ScreenShareService::class.java))
        } catch (e: Exception) {
            // The service was never started — nothing to stop.
        }
    }

    override fun handleOnDestroy() {
        // The WebView is going away: never leave a projection
        // running with no page to stop it.
        stopCaptureInternal()
        super.handleOnDestroy()
    }
}
