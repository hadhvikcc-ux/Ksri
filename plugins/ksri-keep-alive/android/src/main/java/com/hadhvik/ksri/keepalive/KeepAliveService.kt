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
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.util.Log
import androidx.core.app.NotificationCompat
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.DocumentChange
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.ListenerRegistration
import org.json.JSONArray
import org.json.JSONObject

/**
 * Foreground service that keeps Ksri listening while the app is
 * backgrounded, so calls / messages arrive without opening the
 * app — without FCM push and without the Blaze plan.
 *
 * TWO listeners, on purpose:
 * 1. The page's Firestore listeners (www/app.js) while the WebView
 *    is alive — messages, calls, ringtone, local notifications.
 * 2. This service's OWN native Firestore listeners. They live in
 *    the service process, so they survive the WebView being
 *    destroyed when the app is swiped away:
 *    a. `calls` (to == myUid, status == 'ringing') — a call
 *       arriving while the app is closed raises a full-screen
 *       incoming-call notification that opens the app, and the
 *       page's listener takes the call over from there. The
 *       service never does WebRTC itself.
 *       FRESHNESS GATE: only a doc created in the last 90s can
 *       notify. A caller whose app died mid-ring leaves the doc
 *       'ringing' forever, and without the gate every service
 *       restart re-rang for that dead call — the phantom
 *       "Incoming video call" notifications reported 2026-12-16.
 *       The caller stops ringing at 45s, so 90s is generous.
 *       Notified call ids are also remembered in SharedPreferences
 *       for 10 minutes, so a restart inside the freshness window
 *       does not ring twice for the same call. The tray
 *       notification is withdrawn the moment the call leaves
 *       'ringing' (answered / declined / ended) and self-expires
 *       after 60s regardless — it is never left sitting in the
 *       tray looking like a live call.
 *    b. `chats` (participants array-contains myUid) — a new
 *       lastMessageId from someone else raises a message
 *       notification (sender name + snippet), same dedupe rule
 *       as the page's maybeNotifyChatMessage. The native side
 *       never notifies for my own messages, and never while the
 *       app is in the foreground — the page owns that case, and
 *       a second notification would double-notify.
 *    c. `calls` outcomes (to == myUid, status in connected /
 *       ended / declined) — a call that was seen ringing while
 *       backgrounded and then ends without ever connecting
 *       raises one "Missed call from <name>" notification.
 *       Answered and declined calls never do.
 *    d. `groupCalls` (participants array-contains myUid, status
 *       == 'ringing') — a group call arriving while the app is
 *       closed raises the same full-screen incoming-call
 *       notification, titled with the group's name, and the
 *       page's invite listener takes it over from there. Without
 *       this, a group call with the app closed never rang at
 *       all: the page's invite listener only runs while the
 *       WebView is alive, and this service only watched `calls`.
 *       Same phantom guard as (a), plus the page's own filters
 *       the native side used to skip: never notify the host
 *       about their own call, and never notify a member whose
 *       state is no longer 'ringing' (already declined / left /
 *       joined) — a dead host leaves the doc 'ringing' forever,
 *       so those used to re-ring on every restart too. Group
 *       freshness window is 10 minutes: joining a live group
 *       call a few minutes late is a feature, ringing for
 *       yesterday's dead one is not.
 *    e. `groupCalls` outcomes (participants array-contains
 *       myUid, status == 'ended') — a group call that was seen
 *       ringing while backgrounded and then ends while my member
 *       state is still 'ringing' raises one "Missed group call
 *       in <name>" notification. Joined, declined and left
 *       members never do.
 *
 * Per-chat notification prefs (mute duration, tone, vibrate) are
 * LOCAL-only: the page stores them in localStorage, never in the
 * chat doc — so the page mirrors them into SharedPreferences via
 * the plugin's setChatNotificationPrefs (syncChatNotifPrefsToNative
 * in www/app.js), and the message path below honours them while
 * the app is closed: a chat muted always (mutedUntil == -1) or
 * until a future time raises NO closed-app message notification
 * (an expired mute notifies again), and the tone/vibrate choice
 * picks the notification channel. Calls are NOT muted by this —
 * a muted chat's call still rings, matching the page. A chat with
 * no mirrored pref keeps the original behaviour exactly (the
 * ksri-messages channel, default sound, no vibration).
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
 *   the service. The first time the app opens it asks for the
 *   battery-optimization exemption and Do Not Disturb access
 *   (promptSystemAccess in the plugin) — the Settings row still
 *   tells the user to turn battery optimization off for Ksri as
 *   the fallback. OnePlus auto-start has no standard API and
 *   cannot be toggled by code; if the service is ever killed
 *   despite the exemption, that is the remaining manual step.
 *   Without the exemption, calls may not wake the phone.
 * - After a reboot the service restarts itself (BootReceiver) only
 *   if "Keep Ksri running" was left on — and only after the app
 *   has been opened once since install, so the plugin could record
 *   the setting.
 * - The message and outcome listeners treat their first snapshot
 *   as the baseline: a message or call outcome from while the
 *   service was down (force-stopped, battery-killed, not yet
 *   restarted) is never retro-notified, and a missed call is only
 *   reported if the service saw it ringing while backgrounded.
 *   The RINGING listeners deliberately use the freshness gate
 *   instead of a baseline: a service that restarts while a real
 *   call is ringing must still ring for it, and a stale 'ringing'
 *   doc must never ring again. Freshness does both.
 */
class KeepAliveService : Service() {

    companion object {
        const val TAG = "KsriKeepAlive"
        private const val NOTIF_ID = 2002
        private const val CHANNEL_ID = "ksri-keep-alive"
        private const val CALL_NOTIF_ID = 2003
        private const val CALL_CHANNEL_ID = "ksri-incoming-call"
        private const val MSG_NOTIF_ID_BASE = 2100
        private const val MSG_CHANNEL_ID = "ksri-messages"
        private const val MISSED_CALL_NOTIF_ID = 2004
        private const val MISSED_CALL_CHANNEL_ID = "ksri-missed-call"
        private const val PREFS_NAME = "ksri_keep_alive"
        private const val PREF_ENABLED = "keep_alive_enabled"
        private const val PREF_NOTIF_MESSAGES = "notif_messages"
        private const val PREF_NOTIF_CALLS = "notif_calls"
        private const val PREF_CALL_CHANNEL_DND_BYPASS = "call_channel_dnd_bypass"
        private const val PREF_NOTIFIED_CALLS = "notified_call_ids"
        private const val PREF_CHAT_NOTIF_PREFS = "chat_notif_prefs_json"
        /** Tone values the page sends (openChatNotifOptions in
            www/app.js). Anything else normalises to "default". */
        val CHAT_TONES = setOf("default", "chime", "pop", "silent")
        /** A 1:1 caller rings for 45s then writes 'ended'; a doc
            older than this still saying 'ringing' is a dead call
            (caller app killed mid-ring) and must never notify. */
        private const val RING_FRESH_MS = 90_000L
        /** Group calls stay joinable for minutes, so their window
            is wider — but a dead host's doc also says 'ringing'
            forever, so it is not unbounded. */
        private const val GROUP_RING_FRESH_MS = 600_000L
        /** How long a notified call id is remembered across service
            restarts, so the same call never rings twice. */
        private const val NOTIFIED_REMEMBER_MS = 600_000L
        /** The incoming-call tray row self-expires after this long
            even if every withdrawal path misses (e.g. the process
            died while it was showing). */
        private const val CALL_NOTIF_TIMEOUT_MS = 60_000L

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

        /** The JS Settings toggles (notifMessagesOn / notifCallsOn in
            www/app.js) are mirrored here by the plugin — the native
            side cannot read WebView localStorage. Default on, like
            the JS side, so an older install that never mirrored
            still notifies. */
        fun isNotifMessagesEnabled(context: Context): Boolean {
            return try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(PREF_NOTIF_MESSAGES, true)
            } catch (e: Exception) {
                true
            }
        }

        fun setNotifMessagesEnabled(context: Context, enabled: Boolean) {
            try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putBoolean(PREF_NOTIF_MESSAGES, enabled).apply()
            } catch (e: Exception) {
                // A lost preference only affects closed-app notifying.
            }
        }

        fun isNotifCallsEnabled(context: Context): Boolean {
            return try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(PREF_NOTIF_CALLS, true)
            } catch (e: Exception) {
                true
            }
        }

        fun setNotifCallsEnabled(context: Context, enabled: Boolean) {
            try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putBoolean(PREF_NOTIF_CALLS, enabled).apply()
            } catch (e: Exception) {
                // A lost preference only affects closed-app notifying.
            }
        }

        /** True once the incoming-call channel was recreated with
            DND bypass (see showCallNotification). A channel's
            settings are locked once it exists, so a phone upgrading
            from an older build needs the old channel deleted and
            recreated once instead of keeping a stale no-bypass
            channel forever. */
        fun isCallChannelDndBypassApplied(context: Context): Boolean {
            return try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getBoolean(PREF_CALL_CHANNEL_DND_BYPASS, false)
            } catch (e: Exception) {
                false
            }
        }

        fun setCallChannelDndBypassApplied(context: Context) {
            try {
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putBoolean(PREF_CALL_CHANNEL_DND_BYPASS, true).apply()
            } catch (e: Exception) {
                // Next call re-attempts the recreate; harmless.
            }
        }

        /** One chat's mirrored notification preference. mutedUntil
            is epoch milliseconds, 0 = not muted, -1 = muted always
            (the page's encoding — setChatMute in www/app.js). */
        data class ChatNotifPref(
            val id: String,
            val mutedUntil: Long,
            val tone: String,
            val vibrate: Boolean
        ) {
            fun isMutedAt(now: Long): Boolean =
                mutedUntil < 0 || mutedUntil > now
        }

        /** Validate/normalise the page's chat list: entries with
            no usable id are dropped, unknown tones become
            "default", a missing vibrate means true (the page's
            default), duplicate ids keep the last entry. */
        fun normalizeChatNotificationPrefs(raw: JSONArray?): List<ChatNotifPref> {
            if (raw == null) return emptyList()
            val byId = LinkedHashMap<String, ChatNotifPref>()
            for (i in 0 until raw.length()) {
                val entry = raw.optJSONObject(i) ?: continue
                val id = entry.optString("id").trim()
                if (id.isEmpty()) continue
                val tone = entry.optString("tone", "default").lowercase()
                byId[id] = ChatNotifPref(
                    id = id,
                    mutedUntil = entry.optLong("mutedUntil", 0L),
                    tone = if (tone in CHAT_TONES) tone else "default",
                    vibrate = entry.optBoolean("vibrate", true)
                )
                if (byId.size >= 1000) break
            }
            return byId.values.toList()
        }

        /** Replace the whole mirrored set (the page always sends
            every real chat, so a chat missing from the list has
            no pref and keeps the original behaviour). Persisted
            as JSON in the same SharedPreferences the service
            already reads its toggles from. */
        fun setChatNotificationPrefs(context: Context, prefs: List<ChatNotifPref>) {
            try {
                val array = JSONArray()
                for (pref in prefs) {
                    array.put(
                        JSONObject()
                            .put("id", pref.id)
                            .put("mutedUntil", pref.mutedUntil)
                            .put("tone", pref.tone)
                            .put("vibrate", pref.vibrate)
                    )
                }
                context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit().putString(PREF_CHAT_NOTIF_PREFS, array.toString()).apply()
            } catch (e: Exception) {
                // A lost mirror only affects closed-app notifying;
                // the page re-syncs on the next change / start.
            }
        }

        /** The mirrored pref for one chat, or null if the page
            never sent one. Parsed on each message notification —
            infrequent, and always fresh after a re-sync. */
        fun chatNotificationPref(context: Context, chatId: String): ChatNotifPref? {
            return try {
                val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .getString(PREF_CHAT_NOTIF_PREFS, null) ?: return null
                normalizeChatNotificationPrefs(JSONArray(raw))
                    .firstOrNull { it.id == chatId }
            } catch (e: Exception) {
                null
            }
        }

        /** True while this chat's closed-app message notification
            must be suppressed: muted always (mutedUntil == -1, any
            negative value) or muted until a future time. An
            expired mute (mutedUntil <= now) notifies again. */
        fun isChatMuted(context: Context, chatId: String, now: Long = System.currentTimeMillis()): Boolean {
            return chatNotificationPref(context, chatId)?.isMutedAt(now) == true
        }

        /** Vibration pattern per tone choice (used only when the
            chat's vibrate is on). Silent+vibrate gets a longer
            pattern — vibration is the only alert there. */
        fun messageVibrationPattern(tone: String): LongArray = when (tone) {
            "chime" -> longArrayOf(0, 150, 80, 150, 80, 250)
            "pop" -> longArrayOf(0, 80)
            "silent" -> longArrayOf(0, 250, 100, 250)
            else -> longArrayOf(0, 200, 100, 200)
        }

        /** Cached (chime, pop) system-sound picks for this
            process; a channel's sound locks at creation anyway,
            so re-picking mid-process would only make the
            pre-channel builder fallback disagree with the
            channel. */
        @Volatile
        private var cachedSystemToneUris: Pair<Uri, Uri>? = null

        /**
         * Sound URI for a tone choice. Default (and any unknown
         * tone) is the system default notification sound.
         * Chime/Pop use two distinct BUILT-IN notification
         * sounds picked from the device's own list — no bundled
         * audio files, so the exact sounds vary by device/OEM.
         * Selection prefers titles that sound like the name
         * (chime/bell/ding… vs pop/click/drop…), then any
         * built-in that is not the current default; the two
         * picks are always different from each other when the
         * device offers at least one non-default sound, and
         * each falls back to the default notification sound
         * when nothing suitable exists or the list cannot be
         * read. Only sounds the device actually lists are ever
         * returned, so a chosen built-in is present by
         * construction.
         */
        fun messageToneSoundUri(context: Context, tone: String): Uri {
            val defaultUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION)
            if (tone != "chime" && tone != "pop") return defaultUri
            val picks = cachedSystemToneUris ?: synchronized(this) {
                cachedSystemToneUris ?: pickSystemToneUris(context, defaultUri)
                    .also { cachedSystemToneUris = it }
            }
            return if (tone == "chime") picks.first else picks.second
        }

        /** Pick the (chime, pop) pair from the device's built-in
            notification sounds; see messageToneSoundUri. */
        private fun pickSystemToneUris(context: Context, defaultUri: Uri): Pair<Uri, Uri> {
            return try {
                val actualDefault = try {
                    RingtoneManager.getActualDefaultRingtoneUri(
                        context, RingtoneManager.TYPE_NOTIFICATION
                    )
                } catch (e: Exception) {
                    null
                }
                val manager = RingtoneManager(context)
                manager.setType(RingtoneManager.TYPE_NOTIFICATION)
                val cursor = manager.cursor
                val sounds = mutableListOf<Pair<String, Uri>>()
                try {
                    var position = 0
                    while (cursor.moveToNext()) {
                        val uri = manager.getRingtoneUri(position)
                        val title = try {
                            cursor.getString(RingtoneManager.TITLE_COLUMN_INDEX) ?: ""
                        } catch (e: Exception) {
                            ""
                        }
                        if (uri != null &&
                            uri != actualDefault &&
                            sounds.none { it.second == uri }
                        ) {
                            sounds.add(title.lowercase() to uri)
                        }
                        position++
                    }
                } finally {
                    cursor.close()
                }
                fun firstMatching(keywords: List<String>, exclude: Uri?): Uri? =
                    sounds.firstOrNull { (title, uri) ->
                        uri != exclude && keywords.any { title.contains(it) }
                    }?.second
                val chime = firstMatching(
                    listOf("chime", "bell", "ding", "glass", "crystal", "harp", "twinkle"),
                    null
                ) ?: sounds.firstOrNull()?.second
                val pop = firstMatching(
                    listOf("pop", "click", "drop", "bubble", "knock", "tap", "blip", "tick"),
                    chime
                ) ?: sounds.firstOrNull { it.second != chime }?.second
                (chime ?: defaultUri) to (pop ?: defaultUri)
            } catch (e: Exception) {
                defaultUri to defaultUri
            }
        }

        /** Channel id for a tone/vibrate combination. A channel's
            sound and vibration lock once it exists, so each
            combination needs its own channel — changing a chat's
            tone simply posts to a different channel. The
            default/no-vibrate combination keeps the original
            ksri-messages channel, so chats with no mirrored pref
            (and any channel settings the user already made) are
            untouched. */
        fun messageChannelId(tone: String, vibrate: Boolean): String {
            return if (tone == "default" && !vibrate) MSG_CHANNEL_ID
            else "ksri-messages-" + tone + if (vibrate) "-vibrate" else "-novibrate"
        }

        /** Create (idempotently) the message channel for one
            tone/vibrate combination and return its id. Silent
            means no sound but the tray row still posts (default
            importance: no heads-up peek either); chime/pop play
            two distinct built-in system notification sounds
            (see messageToneSoundUri — no bundled audio, exact
            sounds vary by device); default is the system
            default notification sound. Channels are created
            lazily — only combinations actually used ever appear
            in Android's per-app notification settings — and, as
            with every channel, settings the user changes there
            afterwards win over these defaults. */
        fun ensureMessageChannel(context: Context, tone: String, vibrate: Boolean): String {
            val channelId = messageChannelId(tone, vibrate)
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return channelId
            try {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                val name = when (tone) {
                    "chime" -> "Messages · Chime"
                    "pop" -> "Messages · Pop"
                    "silent" -> "Messages · Silent"
                    else -> "Messages"
                } + if (vibrate) " (vibrate)" else ""
                val channel = NotificationChannel(
                    channelId,
                    name,
                    if (tone == "silent") NotificationManager.IMPORTANCE_DEFAULT
                    else NotificationManager.IMPORTANCE_HIGH
                )
                channel.description = "Notifies for new Ksri messages while the app is closed"
                val audioAttributes = AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
                try {
                    when (tone) {
                        "silent" -> channel.setSound(null, null)
                        else -> channel.setSound(
                            messageToneSoundUri(context, tone),
                            audioAttributes
                        )
                    }
                } catch (e: Exception) {
                    // Channel keeps its default sound.
                }
                channel.enableVibration(vibrate)
                if (vibrate) channel.vibrationPattern = messageVibrationPattern(tone)
                nm.createNotificationChannel(channel)
            } catch (e: Exception) {
                Log.w(TAG, "Could not create the message channel $channelId: " + (e.message ?: "unknown error"))
            }
            return channelId
        }

        /** Create the channels for every combination in a freshly
            mirrored pref set, so they exist (and are visible in
            system settings) before the first closed-app message
            needs one. */
        fun ensureMessageChannels(context: Context, prefs: List<ChatNotifPref>) {
            val combos = prefs.map { it.tone to it.vibrate }.toSet()
            for ((tone, vibrate) in combos) ensureMessageChannel(context, tone, vibrate)
        }
    }

    private var authListener: FirebaseAuth.AuthStateListener? = null
    private var callsListener: ListenerRegistration? = null
    private var chatsListener: ListenerRegistration? = null
    private var callOutcomeListener: ListenerRegistration? = null
    private var currentListenUid: String? = null
    private val notifiedCallIds = mutableSetOf<String>()
    /** chatId -> lastMessageId already seen (same dedupe rule as the
        page's lastSeenChatMsg in www/app.js). */
    private val lastSeenMsgByChat = mutableMapOf<String, String>()
    private var chatsBaselineDone = false
    /** Call ids that rang while the app was backgrounded — only
        these can later become a missed-call notification. */
    private val ringingWhileBackgrounded = mutableSetOf<String>()
    private val notifiedMissedCallIds = mutableSetOf<String>()
    private var callOutcomeBaselineDone = false
    private var groupCallsListener: ListenerRegistration? = null
    private var groupCallOutcomeListener: ListenerRegistration? = null
    private val notifiedGroupCallIds = mutableSetOf<String>()
    /** Which call/group-call id the CALL_NOTIF_ID tray row currently
        shows, so it can be withdrawn the moment that call stops
        ringing instead of sitting in the tray like a live call. */
    @Volatile
    private var shownCallNotifForId: String? = null
    private val notifiedPrefsLock = Any()
    /** Group call ids that rang while the app was backgrounded —
        only these can later become a missed-group-call
        notification. */
    private val ringingGroupWhileBackgrounded = mutableSetOf<String>()
    private val notifiedMissedGroupCallIds = mutableSetOf<String>()
    private var groupCallOutcomeBaselineDone = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (isRunning) return START_STICKY
        startForegroundWithType()
        isRunning = true
        startNativeWatching()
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
     * Native watching. Firebase Auth restores its session
     * asynchronously after a process restart, so currentUser may be
     * null when the service starts — the AuthStateListener waits for
     * the real user instead of guessing. Signing out detaches all
     * three listeners, so a signed-out account is never listened for.
     */
    private fun startNativeWatching() {
        try {
            val auth = FirebaseAuth.getInstance()
            val listener = FirebaseAuth.AuthStateListener { firebaseAuth ->
                val user = firebaseAuth.currentUser
                if (user != null) {
                    startCallsListener(user.uid)
                    startChatsListener(user.uid)
                    startCallOutcomeListener(user.uid)
                    startGroupCallsListener(user.uid)
                    startGroupCallOutcomeListener(user.uid)
                } else {
                    stopNativeListeners()
                }
            }
            authListener = listener
            auth.addAuthStateListener(listener)
        } catch (e: Exception) {
            Log.w(TAG, "Native watching unavailable: " + (e.message ?: "unknown error"))
        }
    }

    /** Stops the ringing-call, message, call-outcome, group-call
        and group-call-outcome listeners together and forgets which
        user they watched. */
    private fun stopNativeListeners() {
        stopCallsListener()
        stopChatsListener()
        stopCallOutcomeListener()
        stopGroupCallsListener()
        stopGroupCallOutcomeListener()
        currentListenUid = null
    }

    /**
     * True while a 'ringing' doc is young enough to be a live call.
     * createdAt is a server timestamp written by createCall /
     * createGroupCall, so a doc the callee can see always carries
     * it; a missing one cannot be proven stale, so it counts as
     * fresh (waking for a real call matters more than the
     * hypothetical). A negative age (phone clock behind the
     * server) also counts as fresh.
     */
    private fun isFreshRingingDoc(doc: DocumentSnapshot, maxAgeMs: Long): Boolean {
        val createdMs = try {
            doc.getTimestamp("createdAt")?.toDate()?.time
        } catch (e: Exception) {
            null
        } ?: return true
        return System.currentTimeMillis() - createdMs <= maxAgeMs
    }

    /** Call/group ids already rung for, remembered across service
        restarts (in-memory dedupe alone re-rang after every
        restart inside the freshness window). Entries older than
        NOTIFIED_REMEMBER_MS are pruned on every access. */
    private fun wasNotifiedPersisted(callId: String): Boolean {
        synchronized(notifiedPrefsLock) {
            val now = System.currentTimeMillis()
            val entries = readNotifiedEntries(now)
            return entries.any { it.first == callId }
        }
    }

    private fun recordNotifiedPersisted(callId: String) {
        synchronized(notifiedPrefsLock) {
            val now = System.currentTimeMillis()
            val entries = readNotifiedEntries(now).filter { it.first != callId } + (callId to now)
            try {
                getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                    .edit()
                    .putStringSet(PREF_NOTIFIED_CALLS, entries.map { it.first + ":" + it.second }.toSet())
                    .apply()
            } catch (e: Exception) {
                // A lost record only risks one repeat ring.
            }
        }
    }

    /** Caller holds notifiedPrefsLock. */
    private fun readNotifiedEntries(now: Long): List<Pair<String, Long>> {
        return try {
            val raw = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getStringSet(PREF_NOTIFIED_CALLS, emptySet()) ?: emptySet()
            raw.mapNotNull { entry ->
                val sep = entry.lastIndexOf(':')
                if (sep <= 0) null
                else {
                    val at = entry.substring(sep + 1).toLongOrNull()
                    if (at == null || now - at > NOTIFIED_REMEMBER_MS) null
                    else entry.substring(0, sep) to at
                }
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    /** Withdraw the incoming-call tray row if it is showing this
        call — it must never outlive the ringing it announced. */
    private fun cancelCallNotificationIfShowing(callId: String) {
        if (shownCallNotifForId != callId) return
        shownCallNotifForId = null
        try {
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            nm.cancel(CALL_NOTIF_ID)
        } catch (e: Exception) {
            // Already gone — the 60s timeout is the backstop.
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
                    val shownWasLive = shownCallNotifForId != null && notifiedCallIds.contains(shownCallNotifForId)
                    notifiedCallIds.retainAll(liveIds)
                    // The call the tray row announces stopped ringing:
                    // withdraw the row now, don't leave a phantom
                    // "Incoming call" sitting in the tray.
                    val shownId = shownCallNotifForId
                    if (shownWasLive && shownId != null && !liveIds.contains(shownId)) {
                        cancelCallNotificationIfShowing(shownId)
                    }
                    for (doc in docs) {
                        if (notifiedCallIds.add(doc.id)) {
                            // Freshness gate: a doc still 'ringing'
                            // long after the caller gave up (their
                            // app died mid-ring, so 'ended' was never
                            // written) is a dead call. Notifying for
                            // it on every service restart was the
                            // phantom video-call notification.
                            if (!isFreshRingingDoc(doc, RING_FRESH_MS)) continue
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
        notifiedCallIds.clear()
    }

    /**
     * Group-call watch: the same query the page uses
     * (www/firebase.js listenForIncomingGroupCalls) — group calls
     * I participate in that are still ringing. The Firestore
     * rules already allow a participant to read, so no rules
     * change is needed. Without this, a group call with the app
     * closed never rang at all: the page's invite listener only
     * runs while the WebView is alive, and this service only
     * watched `calls` (1:1).
     */
    private fun startGroupCallsListener(uid: String) {
        if (currentListenUid == uid && groupCallsListener != null) return
        stopGroupCallsListener()
        try {
            groupCallsListener = FirebaseFirestore.getInstance()
                .collection("groupCalls")
                .whereArrayContains("participants", uid)
                .whereEqualTo("status", "ringing")
                .addSnapshotListener { snapshot, error ->
                    if (error != null) {
                        Log.w(TAG, "Incoming group-call listen failed: " + (error.message ?: "unknown error"))
                        return@addSnapshotListener
                    }
                    val docs = snapshot?.documents ?: return@addSnapshotListener
                    // Docs that left `ringing` (ended) drop out of
                    // the set, so a later re-ring of the same call
                    // id can notify again.
                    val liveIds = docs.map { it.id }.toSet()
                    val shownWasLive = shownCallNotifForId != null && notifiedGroupCallIds.contains(shownCallNotifForId)
                    notifiedGroupCallIds.retainAll(liveIds)
                    // The group call the tray row announces stopped
                    // ringing: withdraw the row (same rule as 1:1).
                    val shownId = shownCallNotifForId
                    if (shownWasLive && shownId != null && !liveIds.contains(shownId)) {
                        cancelCallNotificationIfShowing(shownId)
                    }
                    for (doc in docs) {
                        if (notifiedGroupCallIds.add(doc.id)) {
                            // The page's own filters, which the native
                            // side used to skip: never ring the host
                            // for their own call, and never ring a
                            // member who already declined / left /
                            // joined. A dead host leaves the doc
                            // 'ringing' forever, so without these the
                            // same dead call re-rang on every restart.
                            if (doc.getString("hostUid") == uid) continue
                            val members = doc.get("members") as? Map<*, *>
                            if (members?.get(uid) != "ringing") continue
                            if (!isFreshRingingDoc(doc, GROUP_RING_FRESH_MS)) continue
                            onRingingGroupCall(doc.id, doc.getString("groupName"), doc.getString("type"))
                        }
                    }
                }
        } catch (e: Exception) {
            Log.w(TAG, "Could not start the incoming group-call listener: " + (e.message ?: "unknown error"))
        }
    }

    private fun stopGroupCallsListener() {
        try {
            groupCallsListener?.remove()
        } catch (e: Exception) {
            // Already gone — nothing to stop.
        }
        groupCallsListener = null
        notifiedGroupCallIds.clear()
    }

    /**
     * A group call ringing while the app is closed: the same
     * full-screen call notification as a 1:1 call, titled with
     * the group name (the doc's groupName, plain fallback).
     * Tapping it opens the app and the page's invite listener
     * shows the Join prompt — the service hands the call over,
     * it never joins it. The doc's `type` ("video"/"voice")
     * picks the notification text, same as the 1:1 path.
     */
    private fun onRingingGroupCall(groupCallId: String, groupName: String?, type: String?) {
        // A re-ring of the same call id may produce a fresh
        // missed-group-call notification later — clear the
        // once-guard (the ringing listener's retainAll already
        // allows a second ring).
        notifiedMissedGroupCallIds.remove(groupCallId)
        // Only a call that rang while the app was backgrounded can
        // later become a missed call the service reports: while
        // the app is in the foreground the page owns the call.
        if (!isAppInForeground()) ringingGroupWhileBackgrounded.add(groupCallId)
        // Already rung for this call in a previous service life
        // (restart inside the freshness window): the missed-call
        // bookkeeping above still counts, but do not ring twice.
        if (wasNotifiedPersisted(groupCallId)) return
        showCallNotification(groupCallId, type, if (!groupName.isNullOrBlank()) groupName else "Group call")
    }

    private fun stopChatsListener() {
        try {
            chatsListener?.remove()
        } catch (e: Exception) {
            // Already gone — nothing to stop.
        }
        chatsListener = null
        lastSeenMsgByChat.clear()
        chatsBaselineDone = false
    }

    private fun stopCallOutcomeListener() {
        try {
            callOutcomeListener?.remove()
        } catch (e: Exception) {
            // Already gone — nothing to stop.
        }
        callOutcomeListener = null
        ringingWhileBackgrounded.clear()
        notifiedMissedCallIds.clear()
        callOutcomeBaselineDone = false
    }

    /**
     * Group-call outcome watch, for missed group calls — mirrors
     * the 1:1 outcome listener. Group calls have no 'connected'
     * status (the doc stays 'ringing' while live and flips
     * straight to 'ended'), so the query only watches 'ended'.
     * Both filters are equality filters, so no composite index is
     * needed, and the groupCalls read rule already allows a
     * participant — no rules change.
     *
     * First snapshot is the baseline. Later, a doc that turns
     * 'ended' while its id is in ringingGroupWhileBackgrounded
     * AND my member state is still 'ringing' — I never joined,
     * declined or left — notifies once as a missed group call. A
     * doc can arrive as ADDED (ringing -> ended, it was never in
     * this query) or MODIFIED.
     */
    private fun startGroupCallOutcomeListener(uid: String) {
        if (currentListenUid == uid && groupCallOutcomeListener != null) return
        stopGroupCallOutcomeListener()
        try {
            groupCallOutcomeListener = FirebaseFirestore.getInstance()
                .collection("groupCalls")
                .whereArrayContains("participants", uid)
                .whereIn("status", listOf("ended"))
                .addSnapshotListener { snapshot, error ->
                    if (error != null) {
                        Log.w(TAG, "Group-call outcome listen failed: " + (error.message ?: "unknown error"))
                        return@addSnapshotListener
                    }
                    val changes = snapshot?.documentChanges ?: return@addSnapshotListener
                    if (!groupCallOutcomeBaselineDone) {
                        groupCallOutcomeBaselineDone = true
                        return@addSnapshotListener
                    }
                    for (change in changes) {
                        if (change.type != DocumentChange.Type.ADDED && change.type != DocumentChange.Type.MODIFIED) continue
                        val doc = change.document
                        if (doc.getString("status") != "ended") continue
                        // The group call ended: withdraw its
                        // incoming-call tray row if still showing.
                        cancelCallNotificationIfShowing(doc.id)
                        val members = doc.get("members") as? Map<*, *>
                        val myState = members?.get(uid) as? String
                        if (myState != "ringing") continue
                        if (ringingGroupWhileBackgrounded.remove(doc.id) && notifiedMissedGroupCallIds.add(doc.id)) {
                            onMissedGroupCall(doc.id, doc.getString("groupName"))
                        }
                    }
                }
        } catch (e: Exception) {
            Log.w(TAG, "Could not start the group-call outcome listener: " + (e.message ?: "unknown error"))
        }
    }

    private fun stopGroupCallOutcomeListener() {
        try {
            groupCallOutcomeListener?.remove()
        } catch (e: Exception) {
            // Already gone — nothing to stop.
        }
        groupCallOutcomeListener = null
        ringingGroupWhileBackgrounded.clear()
        notifiedMissedGroupCallIds.clear()
        groupCallOutcomeBaselineDone = false
    }

    /**
     * Missed group call: the same tray row as a missed 1:1 call,
     * titled with the group name. Tapping it opens the app.
     */
    private fun onMissedGroupCall(groupCallId: String, groupName: String?) {
        showMissedCallNotification(
            groupCallId,
            if (!groupName.isNullOrBlank()) "Missed group call in $groupName" else "Missed group call"
        )
    }

    /**
     * Best-effort caller name: one read of users/{from}. Any failure
     * (no doc, no permission, offline) falls back to the plain
     * "Incoming Ksri call" — the notification must never depend on
     * the name lookup succeeding.
     */
    private fun onRingingCall(callId: String, fromUid: String?, type: String?) {
        // A re-ring of the same call id may produce a fresh
        // missed-call notification later — clear the once-guard (the
        // ringing listener's retainAll already allows a second ring).
        notifiedMissedCallIds.remove(callId)
        // Only a call that rang while the app was backgrounded can
        // later become a missed call the service reports: while the
        // app is in the foreground the page owns the call and logs
        // its own Missed entry in the Calls list.
        if (!isAppInForeground()) ringingWhileBackgrounded.add(callId)
        // Already rung for this call in a previous service life
        // (restart inside the freshness window): the missed-call
        // bookkeeping above still counts, but do not ring twice.
        if (wasNotifiedPersisted(callId)) return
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
        // The JS Settings toggle for call notifications is mirrored
        // into SharedPreferences (see setNotifCallsEnabled) — the
        // native side must honour a user who turned calls off.
        if (!isNotifCallsEnabled(this)) return
        // The caller-name lookup is async: the call may have ended
        // (or been answered) while it ran. Only post while the doc
        // is still in a ringing listener's live set — posting after
        // the call ended is exactly the phantom tray row.
        if (!notifiedCallIds.contains(callId) && !notifiedGroupCallIds.contains(callId)) return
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
                // Do Not Disturb: calls must ring through once the
                // user grants DND access (asked on first launch —
                // promptSystemAccess in the plugin). setBypassDnd is
                // honoured only with that grant. Calls only: the
                // message and missed-call channels deliberately do
                // NOT bypass — every message buzzing through DND is
                // not wanted. A channel's settings lock once it
                // exists, so a phone upgrading from an older build
                // gets the old channel deleted and recreated once
                // (flagged in prefs) instead of keeping a stale
                // no-bypass channel forever.
                channel.setBypassDnd(true)
                if (!isCallChannelDndBypassApplied(this)) {
                    nm.deleteNotificationChannel(CALL_CHANNEL_ID)
                    setCallChannelDndBypassApplied(this)
                }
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
                // Self-expire: even if every withdrawal path misses
                // (process died while showing), the row cannot sit
                // in the tray looking like a live call.
                .setTimeoutAfter(CALL_NOTIF_TIMEOUT_MS)
                .build()
            nm.notify(CALL_NOTIF_ID, notification)
            shownCallNotifForId = callId
            // Remember across restarts only once actually posted:
            // recording earlier would suppress a legit ring after
            // a restart for a call that was never shown.
            recordNotifiedPersisted(callId)
        } catch (e: Exception) {
            Log.w(TAG, "Could not show the incoming-call notification for $callId: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * Native message watch: the same query as the page's
     * listenToMyChats (www/firebase.js) — chats I participate in,
     * array-contains only, no orderBy (that combination needs a
     * composite Firestore index this project does not have). The
     * chat read rule already allows a participant to read, so no
     * rules change is needed.
     *
     * Same dedupe rule as the page's maybeNotifyChatMessage: the
     * first snapshot is the baseline (everything in it is old), and
     * later only a NEW lastMessageId from someone else notifies.
     * Per-chat mute IS respected: the page mirrors mutedUntil into
     * SharedPreferences (setChatNotificationPrefs), so a chat
     * muted always or until a future time raises no closed-app
     * message notification; the dedupe above has already recorded
     * the message, so it does not retro-notify after unmuting.
     */
    private fun startChatsListener(uid: String) {
        if (currentListenUid == uid && chatsListener != null) return
        stopChatsListener()
        try {
            chatsListener = FirebaseFirestore.getInstance()
                .collection("chats")
                .whereArrayContains("participants", uid)
                .addSnapshotListener { snapshot, error ->
                    if (error != null) {
                        Log.w(TAG, "Message listen failed: " + (error.message ?: "unknown error"))
                        return@addSnapshotListener
                    }
                    val docs = snapshot?.documents ?: return@addSnapshotListener
                    if (!chatsBaselineDone) {
                        for (doc in docs) {
                            doc.getString("lastMessageId")?.let { lastSeenMsgByChat[doc.id] = it }
                        }
                        chatsBaselineDone = true
                        return@addSnapshotListener
                    }
                    val liveIds = docs.map { it.id }.toSet()
                    lastSeenMsgByChat.keys.retainAll(liveIds)
                    for (doc in docs) {
                        val msgId = doc.getString("lastMessageId") ?: continue
                        val prev = lastSeenMsgByChat[doc.id]
                        lastSeenMsgByChat[doc.id] = msgId
                        if (prev == msgId) continue
                        val fromUid = doc.getString("lastMessageBy") ?: continue
                        if (fromUid == uid) continue
                        onNewChatMessage(doc.id, fromUid, doc.getString("type"), doc.getString("name"), doc.getString("lastMessage"))
                    }
                }
        } catch (e: Exception) {
            Log.w(TAG, "Could not start the message listener: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * Best-effort sender name, same pattern as onRingingCall: one
     * read of users/{from}, plain fallback — the notification must
     * never depend on the name lookup succeeding.
     */
    private fun onNewChatMessage(chatId: String, fromUid: String, type: String?, chatName: String?, snippet: String?) {
        // Muted chat: no closed-app message notification at all
        // (and no sender-name lookup wasted on one).
        // showMessageNotification checks again, in case the mute
        // changed while the lookup ran.
        if (isChatMuted(this, chatId)) return
        try {
            FirebaseFirestore.getInstance().collection("users").document(fromUid).get()
                .addOnCompleteListener { task ->
                    val name = if (task.isSuccessful) task.result?.getString("displayName") else null
                    showMessageNotification(chatId, type, chatName, name, snippet)
                }
        } catch (e: Exception) {
            showMessageNotification(chatId, type, chatName, null, snippet)
        }
    }

    /**
     * Message notification while the app is closed: one tray row
     * per chat (a newer message in the same chat replaces the older
     * row), tapping it opens the app. Group chats show the chat
     * name with "sender: text"; a DM shows the sender's name as the
     * title. Skipped while the app is in the foreground (the page
     * owns that case), when message notifications are off, and
     * while the chat is muted (mutedUntil == -1 or in the future;
     * an expired mute notifies). The chat's mirrored tone/vibrate
     * choice picks the channel (see ensureMessageChannel); a chat
     * with no mirrored pref keeps the original ksri-messages
     * channel, default sound, no vibration. Silent still posts
     * the tray row, just with no sound.
     */
    private fun showMessageNotification(chatId: String, type: String?, chatName: String?, senderName: String?, snippet: String?) {
        if (isAppInForeground()) return
        if (!isNotifMessagesEnabled(this)) return
        val pref = chatNotificationPref(this, chatId)
        if (pref != null && pref.isMutedAt(System.currentTimeMillis())) return
        val tone = pref?.tone ?: "default"
        val vibrate = pref?.vibrate ?: false
        try {
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            val channelId = ensureMessageChannel(this, tone, vibrate)
            // Same null-guard as the keep-alive notification:
            // getLaunchIntentForPackage() is @Nullable.
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            val pi = launch?.let {
                PendingIntent.getActivity(
                    this, 1002, it,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }
            val text = (snippet ?: "").replace(Regex("\\s+"), " ").trim().take(120).ifEmpty { "New message" }
            val isGroup = type == "group"
            val title = if (isGroup) {
                if (!chatName.isNullOrBlank()) chatName else "Group"
            } else {
                if (!senderName.isNullOrBlank()) senderName else "Ksri"
            }
            val body = if (isGroup) {
                (if (!senderName.isNullOrBlank()) "$senderName: " else "") + text
            } else {
                text
            }
            val builder = NotificationCompat.Builder(this, channelId)
                .setContentTitle(title)
                .setContentText(body)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setPriority(
                    if (tone == "silent") NotificationCompat.PRIORITY_DEFAULT
                    else NotificationCompat.PRIORITY_HIGH
                )
                .setContentIntent(pi)
                .setAutoCancel(true)
            // On Android 8+ the channel governs sound/vibration;
            // these builder values are the pre-channel fallback
            // (minSdk is 26, so they are belt-and-braces only).
            if (vibrate) builder.setVibrate(messageVibrationPattern(tone))
            if (tone != "silent") {
                try {
                    builder.setSound(messageToneSoundUri(this, tone))
                } catch (e: Exception) {
                    // Notification keeps its default sound.
                }
            }
            val notification: Notification = builder
                .build()
            // One tray row per chat, so two chats do not overwrite
            // each other; the id is stable per chat so a newer
            // message in the same chat replaces the older row.
            val notifId = MSG_NOTIF_ID_BASE + ((chatId.hashCode() and 0x7fffffff) % 50)
            nm.notify(notifId, notification)
        } catch (e: Exception) {
            Log.w(TAG, "Could not show the message notification for $chatId: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * Call-outcome watch, for missed calls. The ringing listener
     * only sees calls while they ring — a call that ends leaves it
     * without saying how. This second listener watches the same
     * calls' outcomes (connected / ended / declined; 'connected'
     * must be in the set, or a call answered and then ended would
     * look exactly like one that was never answered). All three are
     * equality filters on one query, so no composite index is
     * needed, and the call read rule already allows from/to — no
     * rules change.
     *
     * First snapshot is the baseline: calls already ended before
     * this session are history. Later, a doc that turns 'ended'
     * while its id is in ringingWhileBackgrounded — seen ringing
     * while backgrounded, never connected — notifies once as a
     * missed call. 'connected' or 'declined' clears the id without
     * notifying. A doc can arrive as ADDED (ringing -> ended, it
     * was never in this query) or MODIFIED (connected -> ended, it
     * was), so both change types are handled.
     */
    private fun startCallOutcomeListener(uid: String) {
        if (currentListenUid == uid && callOutcomeListener != null) return
        stopCallOutcomeListener()
        try {
            callOutcomeListener = FirebaseFirestore.getInstance()
                .collection("calls")
                .whereEqualTo("to", uid)
                .whereIn("status", listOf("connected", "ended", "declined"))
                .addSnapshotListener { snapshot, error ->
                    if (error != null) {
                        Log.w(TAG, "Call-outcome listen failed: " + (error.message ?: "unknown error"))
                        return@addSnapshotListener
                    }
                    val changes = snapshot?.documentChanges ?: return@addSnapshotListener
                    if (!callOutcomeBaselineDone) {
                        callOutcomeBaselineDone = true
                        return@addSnapshotListener
                    }
                    for (change in changes) {
                        if (change.type != DocumentChange.Type.ADDED && change.type != DocumentChange.Type.MODIFIED) continue
                        val doc = change.document
                        val callId = doc.id
                        // Any outcome withdraws the incoming-call
                        // tray row for this call (answered, declined
                        // or ended — it is no longer ringing).
                        cancelCallNotificationIfShowing(callId)
                        when (doc.getString("status")) {
                            "connected" -> ringingWhileBackgrounded.remove(callId)
                            "declined" -> ringingWhileBackgrounded.remove(callId)
                            "ended" -> {
                                if (ringingWhileBackgrounded.remove(callId) && notifiedMissedCallIds.add(callId)) {
                                    onMissedCall(callId, doc.getString("from"))
                                }
                            }
                        }
                    }
                }
        } catch (e: Exception) {
            Log.w(TAG, "Could not start the call-outcome listener: " + (e.message ?: "unknown error"))
        }
    }

    /**
     * Best-effort caller name, same pattern as onRingingCall — the
     * notification must never depend on the name lookup succeeding.
     */
    private fun onMissedCall(callId: String, fromUid: String?) {
        if (fromUid.isNullOrEmpty()) {
            showMissedCallNotification(callId, "Missed call")
            return
        }
        try {
            FirebaseFirestore.getInstance().collection("users").document(fromUid).get()
                .addOnCompleteListener { task ->
                    val name = if (task.isSuccessful) task.result?.getString("displayName") else null
                    showMissedCallNotification(callId, if (!name.isNullOrBlank()) "Missed call from $name" else "Missed call")
                }
        } catch (e: Exception) {
            showMissedCallNotification(callId, "Missed call")
        }
    }

    /**
     * Missed-call notification: a call that rang while the app was
     * backgrounded and ended unanswered. Skipped while the app is
     * in the foreground (the page logs its own Missed entry there)
     * and when call notifications are off. Tapping it opens the app.
     */
    private fun showMissedCallNotification(callId: String, text: String) {
        if (isAppInForeground()) return
        if (!isNotifCallsEnabled(this)) return
        try {
            val nm = getSystemService(NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val channel = NotificationChannel(
                    MISSED_CALL_CHANNEL_ID,
                    "Missed calls",
                    NotificationManager.IMPORTANCE_HIGH
                )
                channel.description = "Notifies for Ksri calls that rang while the app was closed and were not answered"
                nm.createNotificationChannel(channel)
            }
            // Same null-guard as the keep-alive notification:
            // getLaunchIntentForPackage() is @Nullable.
            val launch = packageManager.getLaunchIntentForPackage(packageName)
            val pi = launch?.let {
                PendingIntent.getActivity(
                    this, 1003, it,
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
            }
            val notification: Notification = NotificationCompat.Builder(this, MISSED_CALL_CHANNEL_ID)
                .setContentTitle(text)
                .setContentText("Tap to open Ksri")
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(pi)
                .setAutoCancel(true)
                .build()
            nm.notify(MISSED_CALL_NOTIF_ID, notification)
        } catch (e: Exception) {
            Log.w(TAG, "Could not show the missed-call notification for $callId: " + (e.message ?: "unknown error"))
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
        stopNativeListeners()
        // Never leave an incoming-call row behind when the service
        // stops (toggle off / logout): nobody is watching the call
        // any more, so the row would be a phantom.
        val shownId = shownCallNotifForId
        if (shownId != null) cancelCallNotificationIfShowing(shownId)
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
