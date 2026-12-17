package com.hadhvik.ksri.keepalive

import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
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
 *   setChatNotificationPrefs({ chats }) -> Promise<{ count }>
 *       Mirror every real chat's notification preference —
 *       chats: [{ id, mutedUntil, tone, vibrate }] with
 *       mutedUntil epoch ms (0 = not muted, -1 = muted always),
 *       tone "default" | "chime" | "pop" | "silent", vibrate
 *       boolean — into SharedPreferences as JSON, replacing the
 *       previous set. The service then suppresses closed-app
 *       message notifications for muted chats (expired mutes
 *       notify again; calls still ring) and posts each chat's
 *       messages to the channel for its tone/vibrate choice.
 *       (www/app.js syncChatNotifPrefsToNative calls this on
 *       every mute/tone change.)
 *   promptSystemAccess() -> Promise<{ batteryPrompted, dndOpened }>
 *       First launch after install: Android cannot grant the
 *       battery-optimization exemption or Do Not Disturb access
 *       silently — each needs one user tap. This fires both
 *       prompts in one flow (battery dialog first, then the DND
 *       settings page), but only for the ones still missing —
 *       each grant is checked first and never re-asked. The page
 *       calls it at most once per cold start (see
 *       maybePromptSystemAccess in www/app.js). The DND prompt
 *       opens the system settings page, not a one-tap dialog —
 *       that is the only way Android offers it.
 */
@CapacitorPlugin(name = "KsriKeepAlive")
class KsriKeepAlivePlugin : Plugin() {

    companion object {
        private const val TAG = "KsriKeepAlive"
    }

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

    @PluginMethod
    fun setChatNotificationPrefs(call: PluginCall) {
        // Full-set mirror: the page sends every real chat each
        // time (syncChatNotifPrefsToNative in www/app.js), so
        // this replaces the stored set wholesale — a chat absent
        // from the list has no pref and keeps the original
        // closed-app behaviour. Entries are validated/normalised
        // in the service (unknown tone -> "default", missing
        // vibrate -> true, id-less entries dropped), persisted
        // as JSON for the closed-app message path, and the
        // tone/vibrate channels they need are created now so
        // they exist before the first closed-app message.
        val prefs = KeepAliveService.normalizeChatNotificationPrefs(call.getArray("chats"))
        KeepAliveService.setChatNotificationPrefs(context, prefs)
        KeepAliveService.ensureMessageChannels(context, prefs)
        call.resolve(JSObject().put("count", prefs.size))
    }

    @PluginMethod
    fun promptSystemAccess(call: PluginCall) {
        // First launch after install: ask for the two system
        // grants that keep calls ringing while the app is closed
        // — the battery-optimization exemption (without it OnePlus
        // kills the service) and Do Not Disturb access (without it
        // the call channel cannot ring through DND). Each grant is
        // checked first, so an already-granted one is never
        // re-asked; a denied one is only re-asked on the next cold
        // start, never twice in one session — the page guards that
        // (maybePromptSystemAccess in www/app.js). Both intents
        // fire back to back from this one call: the DND settings
        // page lands on top of the battery dialog, and backing out
        // of it reveals the battery dialog underneath, so the user
        // meets them in order (battery first) and returns to the
        // app after both. The grants themselves are asynchronous —
        // the user decides after this call resolves — so the result
        // only says what was prompted, not what was granted.
        var batteryPrompted = false
        var dndOpened = false
        try {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            if (!pm.isIgnoringBatteryOptimizations(context.packageName)) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:" + context.packageName)
                }
                startSystemAccessActivity(intent)
                batteryPrompted = true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not prompt for the battery exemption: " + (e.message ?: "unknown error"))
        }
        try {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (!nm.isNotificationPolicyAccessGranted()) {
                val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
                startSystemAccessActivity(intent)
                dndOpened = true
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not open the Do Not Disturb access page: " + (e.message ?: "unknown error"))
        }
        call.resolve(
            JSObject()
                .put("batteryPrompted", batteryPrompted)
                .put("dndOpened", dndOpened)
        )
    }

    private fun startSystemAccessActivity(intent: Intent) {
        // Always via the application context with a new task: the
        // plugin's activity is an AppCompatActivity and touching it
        // here would drag the fragment supertype into the compile,
        // and a startActivity from a non-activity context without
        // this flag throws. A new task is right for a system page
        // anyway — backing out of it returns to the app.
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        context.startActivity(intent)
    }

    override fun handleOnDestroy() {
        // The WebView is going away — but the keep-alive service is
        // MEANT to outlive the page while the app is backgrounded,
        // so do NOT stop it here. It stops only from the Settings
        // toggle or logout, or when the system kills the process.
        super.handleOnDestroy()
    }
}
