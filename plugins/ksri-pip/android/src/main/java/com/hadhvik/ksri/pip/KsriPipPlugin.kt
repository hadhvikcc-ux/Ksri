package com.hadhvik.ksri.pip

import android.app.Activity
import android.app.PictureInPictureParams
import android.os.Build
import android.util.Rational
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * KsriPip — Android picture-in-picture for Ksri video calls.
 *
 * The in-app floating call window (#call-float) only lives inside
 * Ksri. To keep the call visible over the home screen or another
 * app, this plugin enters native picture-in-picture: the whole
 * activity shrinks to a small window (the WebView keeps running,
 * so the call and its media keep going), and the page's body.pip
 * CSS hides everything but the video. Tapping the system PiP
 * expand control brings the full app back; the page polls isInPip()
 * once a second while in PiP to notice that and restore the normal
 * layout (see www/app.js, startPipPoll).
 *
 * Capacitor has NO PiP lifecycle hook (no
 * onPictureInPictureModeChanged in Plugin or BridgeActivity), so
 * there is no event to listen for — polling is the only way the
 * page learns PiP ended. Entering PiP is explicit (the pop-out
 * button on the floated call): there is NO auto-enter on Home,
 * because android:autoEnterPictureInPicture would float the whole
 * app on every Home press, even outside a call.
 *
 * The Activity behind this plugin's Context: Plugin.getActivity()
 * is deliberately NOT used — it returns BridgeActivity, whose
 * AppCompatActivity supertype chain is not on this module's
 * compile classpath (the same reason the screen-share plugin
 * avoids it). The plugin's Context IS the activity (Bridge is
 * built with the activity — see BridgeActivity), so a cast to the
 * framework Activity type compiles against android.jar alone and
 * succeeds at runtime. The cast is safe (as?), so a non-activity
 * context just reports "no activity" instead of crashing.
 *
 * The activity also needs android:supportsPictureInPicture="true"
 * — merged onto the app's MainActivity from this plugin's own
 * AndroidManifest.xml (the Capacitor template does not declare
 * it). The template already declares the configChanges PiP needs
 * (screenSize, smallestScreenSize, screenLayout, orientation), so
 * nothing else is required. No workflow change is needed.
 *
 * No androidx imports here, so no androidx dependency is declared
 * (the keep-alive plugin needs one only because it imports
 * NotificationCompat).
 *
 * JS API (see www/app.js, getPipPlugin / enterPipFromFloat):
 *   isSupported() -> Promise<{ supported }>   (Android 8 / API 26+)
 *   isInPip() -> Promise<{ inPip }>
 *   enterPip() -> Promise<{ entered, reason? }>
 *
 * HONEST LIMITS — do not claim otherwise: PiP is unproven until
 * the user taps the pop-out button on a real call on the phone
 * (a full local assembleDebug is not possible in this sandbox;
 * CI is the end-to-end proof). Closing the PiP window with its
 * system X button finishes the activity, which ends the call —
 * that is standard Android PiP behaviour. Pressing Home without
 * entering PiP backgrounds the app as before; PiP is the only way
 * a call survives over other apps.
 */
@CapacitorPlugin(name = "KsriPip")
class KsriPipPlugin : Plugin() {

    @PluginMethod
    fun isSupported(call: PluginCall) {
        // PiP needs API 26+. The manifest attribute cannot be read
        // from here, so this reports the API level only; enterPip()
        // reports the real result, and JS falls back to the in-app
        // float when it fails.
        call.resolve(JSObject().put("supported", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O))
    }

    @PluginMethod
    fun isInPip(call: PluginCall) {
        val activity = activityOrNull()
        val inPip = activity != null &&
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
            activity.isInPictureInPictureMode
        call.resolve(JSObject().put("inPip", inPip))
    }

    @PluginMethod
    fun enterPip(call: PluginCall) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            call.resolve(JSObject().put("entered", false).put("reason", "Picture-in-picture needs Android 8 or later."))
            return
        }
        val activity = activityOrNull()
        if (activity == null) {
            call.resolve(JSObject().put("entered", false).put("reason", "No activity to float."))
            return
        }
        val params = PictureInPictureParams.Builder()
            .setAspectRatio(Rational(16, 9))
            .build()
        val entered = try {
            activity.enterPictureInPictureMode(params)
        } catch (e: Exception) {
            false
        }
        call.resolve(JSObject().put("entered", entered))
    }

    private fun activityOrNull(): Activity? {
        return try {
            context as? Activity
        } catch (e: Exception) {
            null
        }
    }
}
