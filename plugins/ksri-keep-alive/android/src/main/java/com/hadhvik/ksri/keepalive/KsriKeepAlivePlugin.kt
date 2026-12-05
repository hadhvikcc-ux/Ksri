package com.hadhvik.ksri.keepalive

import android.content.Intent
import android.os.Build
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * KsriKeepAlive — keeps Ksri listening while backgrounded.
 *
 * Ksri's notifications are LOCAL only: they fire while the app
 * process is alive. Pressing home or switching apps backgrounds
 * the process, and Android may suspend or kill it — then calls and
 * messages stop arriving until the app is opened again. This
 * plugin starts [KeepAliveService] as a foreground service, which
 * holds the process at foreground priority, so the page's Firestore
 * listeners, local notifications and ringtone keep working while
 * backgrounded. A persistent "Ksri is running" notification is
 * shown (Android requires it for foreground services); tapping it
 * reopens the app.
 *
 * The service ALSO watches for incoming calls itself (native
 * Firestore listener on `calls`, same query as the page), so a
 * call arriving while the app is swiped away or closed still
 * raises a full-screen incoming-call notification that opens the
 * app — the page's listener takes the call over from there. It
 * watches messages the same way (native listener on `chats`,
 * same dedupe rule as the page) and reports a call that rang
 * while backgrounded and ended unanswered as a missed call. No
 * FCM push, no Blaze plan, no server: the same free Firebase the
 * app already uses.
 *
 * HONEST LIMITS — do not claim otherwise: a force-stop kills the
 * service and Android will not restart it until the app is opened
 * again; aggressive battery optimization (OnePlus especially) can
 * kill it too, so the Settings row tells the user to turn battery
 * optimization off for Ksri.
 *
 * JS API (see www/app.js, maybeStartKeepAlive / toggleKeepAlive):
 *   start() -> Promise<{ alreadyRunning }>
 *       Starts the service (no-op if it is already up).
 *   stop() -> Promise<void>
 *       Stops the service and removes its notification.
 *   isRunning() -> Promise<{ running }>
 *   setNotifMessages({ enabled }) -> Promise<void>
 *   setNotifCalls({ enabled }) -> Promise<void>
 *       Mirror the Settings message / call notification toggles
 *       into SharedPreferences, so the service can honour them
 *       while the app is closed — it cannot read the WebView's
 *       localStorage. (www/app.js syncNotifPrefsToNative calls
 *       these from the toggles and when the service starts.)
 */
@CapacitorPlugin(name = "KsriKeepAlive")
class KsriKeepAlivePlugin : Plugin() {

    @PluginMethod
    fun start(call: PluginCall) {
        // Mirror the setting for the boot receiver: at boot the
        // WebView does not exist, so the receiver reads this flag to
        // decide whether to restart the service.
        KeepAliveService.setKeepAliveEnabled(context, true)
        if (KeepAliveService.isRunning) {
            call.resolve(JSObject().put("alreadyRunning", true))
            return
        }
        val svc = Intent(context, KeepAliveService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc)
            } else {
                @Suppress("DEPRECATION")
                context.startService(svc)
            }
        } catch (e: Exception) {
            call.reject("Could not start the background service: " + (e.message ?: "unknown error"))
            return
        }
        call.resolve(JSObject().put("alreadyRunning", false))
    }

    @PluginMethod
    fun stop(call: PluginCall) {
        KeepAliveService.setKeepAliveEnabled(context, false)
        try {
            context.stopService(Intent(context, KeepAliveService::class.java))
        } catch (e: Exception) {
            // The service was never started — nothing to stop.
        }
        call.resolve()
    }

    @PluginMethod
    fun isRunning(call: PluginCall) {
        call.resolve(JSObject().put("running", KeepAliveService.isRunning))
    }

    @PluginMethod
    fun setNotifMessages(call: PluginCall) {
        KeepAliveService.setNotifMessagesEnabled(context, call.getBoolean("enabled", true) == true)
        call.resolve()
    }

    @PluginMethod
    fun setNotifCalls(call: PluginCall) {
        KeepAliveService.setNotifCallsEnabled(context, call.getBoolean("enabled", true) == true)
        call.resolve()
    }

    override fun handleOnDestroy() {
        // The WebView is going away — but the keep-alive service is
        // MEANT to outlive the page while the app is backgrounded,
        // so do NOT stop it here. It stops only from the Settings
        // toggle or logout, or when the system kills the process.
        super.handleOnDestroy()
    }
}
