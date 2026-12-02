package com.hadhvik.ksri.keepalive

import android.app.ActivityManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.RingtoneManager
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration

/**
 * Foreground service that keeps Ksri listening while the app is
 * backgrounded, so calls / messages arrive without opening the
 * app — without FCM push and without the Blaze plan.
 *
 * TWO listeners, on purpose:
 * 1. The page's Firestore listeners (www/app.js) while the WebView
 *    is alive — messages, calls, ringtone, local notifications.
 * 2. This service's OWN native Firestore listener on the `calls`
 *    collection (same query as the page: to == myUid, status ==
 *    'ringing'). It lives in the service process, so it survives
 *    the WebView being destroyed when the app is swiped away: a
 *    call arriving while the app is closed raises a full-screen
 *    incoming-call notification that opens the app, and the page's
 *    listener takes the call over from there. The service never
 *    does WebRTC itself.
 *
 * The service stops only when the page asks (Settings toggle off,
 * or logout) — never on its own, and never when the WebView is
 * destroyed (handleOnDestroy in the plugin deliberately leaves it
 * running: backgrounding the app destroys nothing, and the service
 * is the whole point).
 *
 * HONEST LIMITS — do not claim otherwise:
 * - A force-stop (Settings > Apps > Ksri > Force stop) kills the
 *   service and Android will NOT restart it until the user opens
 *   the app again. No code can bypass that.
 * - Aggressive battery optimization (OnePlus especially) can kill
 *   the service. The Settings row tells the user to turn battery
 *   optimization off for Ksri; without it, calls may not wake the
 *   phone.
 * - After a reboot the service restarts itself (BootReceiver) only
 *   if "Keep Ksri running" was left on — and only after the app
 *   has been opened once since install, so the plugin could record
 *   the setting.
 */
class KeepAliveService : Service() {

    companion object {
        const val TAG = "KsriKeepAlive"
        private const val NOTIF_ID = 2002
        private const val CHANNEL_ID = "ksri-keep-alive"
        private const val CALL_NOTIF_ID = 2003
        private const val CALL_CHANNEL_ID = "ksri-incoming-call"
        private const val PREFS_NAME = "ksri_keep_alive"
        private const val PREF_ENABLED = "keep_alive_enabled"

        /** True while the service is up. */
        @Volatile
        var isRunning: Boolean = false
            private set

        /** The plugin mirrors the "Keep Ksri running" setting here so
            the boot receiver can decide without the WebView. */
        fun isKeepAliveEnabled(context: Context): Boolean {
            return try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(PREF_ENABLED, false)
            } catch (e: Exception) {
                false
            }
        }

        fun setKeepAliveEnabled(context: Context, enabled: Boolean) {
            try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putBoolean(PREF_ENABLED, enabled).apply()
            } catch (e: Exception) {
                // A lost preference only affects the boot restart.
            }
        }
    }

    private var authListener: FirebaseAuth.AuthStateListener? = null
    private var callsListener: ListenerRegistration? = null
    private var currentListenUid: String? = null
    private val notifiedCallIds = mutableSetOf<String>()

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (isRunning) return START_STICKY
        startForegroundWithType()
        isRunning = true
        startCallWatching()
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

    /**
     * Native incoming-call watch. Firebase Auth restores its session
     * asynchronously after a process restart, so currentUser may be
     * null when the service starts — the AuthStateListener waits for
     * the real user instead of guessing. Signing out detaches the
     * call listener, so a signed-out account is never listened for.
     */
    private fun startCallWatching() {
        try {
            val auth = FirebaseAuth.getInstance()
            val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
                val user = firebaseAuth.currentUser
                if (user != null) {
                    startCallsListener(user.uid)
                } else {
                    stopCallsListener()
                }
            }
            authListener = listener
            auth.addAuthStateListener(listener)
        } catch (e: Exception) {
            Log.w(TAG, "Call watching unavailable: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * The same query the page uses (www/firebase.js
     * listenForIncomingCalls): calls addressed to me that are still
     * ringing. The Firestore rules already allow this read for
     * from/to, so no rules change is needed.
     */
    private fun startCallsListener(uid: String) {
        if (currentListenUid == uid && callsListener != null) return
        stopCallsListener()
        currentListenUid = uid
        notifiedCallIds.clear()
        try {
            callsListener = FirebaseFirestore.getInstance()
                .collection("calls")
                .whereEqualTo("to", uid)
                .whereEqualTo("status", "ringing")
                .addSnapshotListener { snapshot, error ->
                    if (error != null) {
                        Log.w(TAG, "Incoming-call listen failed: " + (error.message ?: "unknown error"))
                        return@addSnapshotListener
                    }
                    val docs = snapshot?.documents ?: return@addSnapshotListener
                    // Docs that left `ringing` (answered / declined /
                    // ended) drop out of the set, so a later re-ring
                    // of the same call id can notify again.
                    val liveIds = docs.map { it.id }.toSet()
                    notifiedCallIds.retainAll(liveIds)
                    for (doc in docs) {
                        if (notifiedCallIds.add(doc.id)) {
                            onRingingCall(doc.id, doc.getString("from"), doc.getString("type"))
                        }
                    }
                }
        } catch (e: Exception) {
            Log.w(TAG, "Could not start the incoming-call listener: " + (e.message ?: "unknown error"))
        }
    }

    private fun stopCallsListener() {
        try {
            callsListener?.remove()
        } catch (e: Exception) {
            // Already gone — nothing to stop.
        }
        callsListener = null
        currentListenUid = null
        notifiedCallIds.clear()
    }

    /**
     * Best-effort caller name: one read of users/{from}. Any failure
     * (no doc, no permission, offline) falls back to the plain
     * "Incoming Ksri call" — the notification must never depend on
     * the name lookup succeeding.
     */
    private fun onRingingCall(callId: String, fromUid: String?, type: String?) {
        if (fromUid.isNullOrEmpty()) {
            showCallNotification(callId, type, "Incoming Ksri call")
            return
        }
        try {
            FirebaseFirestore.getInstance().collection("users").document(fromUid).get()
                .addOnCompleteListener { task ->
                    val name = if (task.isSuccessful) task.result?.getString("displayName") else null
                    showCallNotification(callId, type, if (!name.isNullOrBlank()) name else "Incoming Ksri call")
                }
        } catch (e: Exception) {
            showCallNotification(callId, type, "Incoming Ksri call")
        }
    }

    /**
     * Full-screen incoming-call notification: high-importance call
     * channel with a ringtone + vibration, CATEGORY_CALL and a
     * full-screen intent, so it wakes the screen like a phone call
     * even when the app is closed. Tapping it opens the app; the
     * page's own incoming-call listener then shows the prompt and
     * rings — the service hands the call over, it never answers it.
     * Skipped while the app is in the foreground: the page already
     * rings there, and a second notification would double-ring.
     */
    private fun showCallNotification(callId: String, type: String?, callerName: String) {
        if (isAppInForeground()) return
        try {
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    CALL_CHANNEL_ID,
                    "Incoming calls",
                    NotificationManager.IMPORTANCE_HIGH
                )
                channel.description = "Rings for incoming Ksri calls while the app is closed"
                try {
                    channel.setSound(RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE), null)
                } catch (e: Exception) {
                    // Channel keeps its default sound.
                }
                channel.enableVibration(true)
                channel.vibrationPattern = longArrayOf(0, 400, 400, 400, 400, 2000)
                nm.createNotificationChannel(channel)
            }
            // Same null-guard as the keep-alive notification:
            // getLaunchIntentForPackage() is @Nullable.
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            val pi = launch?.let {
                PendingIntent.getActivity(
                    this, 1001, it,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }
            val isVideo = type == "video"
            val notification: Notification = NotificationCompat.Builder(this, CALL_CHANNEL_ID)
                .setContentTitle(callerName)
                .setContentText(if (isVideo) "Incoming video call — tap to answer" else "Incoming voice call — tap to answer")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setFullScreenIntent(pi, true)
                .setAutoCancel(true)
                .build()
            nm.notify(CALL_NOTIF_ID, notification)
        } catch (e: Exception) {
            Log.w(TAG, "Could not show the incoming-call notification for $callId: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * True while Ksri itself is the foreground app. Only the app's
     * own processes are visible to getRunningAppProcesses, which is
     * exactly what this check needs.
     */
    private fun isAppInForeground(): Boolean {
        return try {
            val am = getSystemService(ACTIVITY_SERVICE) as ActivityManager
            val procs = am.runningAppProcesses ?: return false
            procs.any { it.processName == packageName && it.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND }
        } catch (e: Exception) {
            false
        }
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // The app was swiped away from recents: the WebView (and its
        // listeners) is gone, but the service deliberately SURVIVES —
        // its native call listener is now the way a call rings, and
        // tapping the notification reopens the app (listening resumes).
        // Do NOT stop itself here.
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        stopCallsListener()
        try {
            val listener = authListener
            if (listener != null) FirebaseAuth.getInstance().removeAuthStateListener(listener)
        } catch (e: Exception) {
            // Auth already gone — nothing to detach.
        }
        authListener = null
        isRunning = false
        super.onDestroy()
    }
}
