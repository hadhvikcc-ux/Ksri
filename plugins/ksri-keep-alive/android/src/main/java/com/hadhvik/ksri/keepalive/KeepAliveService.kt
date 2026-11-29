package com.hadhvik.ksri.keepalive

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat

/**
 * Foreground service that keeps Ksri's process alive while the app
 * is backgrounded, so the page's Firestore listeners keep running
 * and calls / messages arrive with their local notifications and
 * ringtone — without opening the app and without FCM push.
 *
 * The service itself does no listening: it only holds the process
 * at foreground priority. The listening is the page's job (the
 * Firestore listeners in www/app.js). That is also the honest
 * limit: swiping the app away from recents destroys the WebView,
 * so the listeners stop; the service and its notification survive
 * (START_STICKY restarts it if the system kills the process), and
 * tapping the notification reopens the app, which resumes
 * listening. Fully-closed-app calls need FCM push (Blaze plan).
 *
 * The service stops only when the page asks (Settings toggle off,
 * or logout) — never on its own, and never when the WebView is
 * destroyed (handleOnDestroy in the plugin deliberately leaves it
 * running: backgrounding the app destroys nothing, and the service
 * is the whole point).
 */
class KeepAliveService : Service() {

    companion object {
        private const val NOTIF_ID = 2002
        private const val CHANNEL_ID = "ksri-keep-alive"

        /** True while the service is up. */
        @Volatile
        var isRunning: Boolean = false
            private set
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (isRunning) return START_STICKY
        startForegroundWithType()
        isRunning = true
        return START_STICKY
    }

    private fun startForegroundWithType() {
        val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Ksri background",
                NotificationManager.IMPORTANCE_LOW
            )
            channel.description = "Shown while Ksri keeps listening for calls and messages in the background"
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
            .setContentTitle("Ksri is running")
            .setContentText("Listening for calls and messages — tap to open")
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentIntent(pi)
            .setOngoing(true)
            .build()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            startForeground(
                NOTIF_ID, notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
            )
        } else {
            @Suppress("DEPRECATION")
            startForeground(NOTIF_ID, notification)
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // The app was swiped away from recents: the WebView (and its
        // listeners) is gone, but the service deliberately SURVIVES —
        // its notification is the way back in (tap reopens the app
        // and listening resumes). Do NOT stop itself here.
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        isRunning = false
        super.onDestroy()
    }
}
