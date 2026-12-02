package com.hadhvik.ksri.keepalive

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.util.Log

/**
 * Restarts the keep-alive service after a phone reboot, so Ksri
 * keeps watching for incoming calls before the user opens the app
 * — the service's own native Firestore listener is what rings a
 * call while the app is closed.
 *
 * Only when the user left "Keep Ksri running" on: the plugin
 * mirrors that setting into SharedPreferences (see
 * KeepAliveService.setKeepAliveEnabled), and the receiver checks
 * it here, because the WebView (and its localStorage setting) does
 * not exist at boot time. A signed-out or opted-out user is never
 * listened for.
 *
 * Starting a foreground service from the BOOT_COMPLETED broadcast
 * is one of Android's allowed cases for startForegroundService
 * (background-start restrictions exempt the boot broadcast), so
 * this does not need an activity to be open.
 *
 * Honest limit: a force-stop also stops this receiver until the
 * user opens the app again — Android blocks that for every app.
 */
class BootReceiver : BroadcastReceiver() {

    override fun onReceive(context: Context, intent: Intent?) {
        if (intent?.action != Intent.ACTION_BOOT_COMPLETED) return
        if (!KeepAliveService.isKeepAliveEnabled(context)) return
        val svc = Intent(context, KeepAliveService::class.java)
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(svc)
            } else {
                @Suppress("DEPRECATION")
                context.startService(svc)
            }
        } catch (e: Exception) {
            Log.w(KeepAliveService.TAG, "Could not restart the background service after boot: " + (e.message ?: "unknown error"))
        }
    }
}
