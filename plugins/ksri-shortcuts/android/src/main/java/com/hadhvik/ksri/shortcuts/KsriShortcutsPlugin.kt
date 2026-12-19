package com.hadhvik.ksri.shortcuts

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Rect
import android.graphics.Typeface
import android.graphics.drawable.Icon
import android.os.Build
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.security.MessageDigest
import java.util.UUID

/**
 * KsriShortcuts — long-press launcher shortcuts + per-chat
 * direct-share targets.
 *
 * Why a NEW plugin instead of extending ksri-share-target:
 * share-target owns one proven job (the ACTION_SEND alias, the
 * immediate cache copy, its duplicate-delivery tombstones) and
 * this feature must not put that at risk. Shortcuts own a
 * different surface — the android.app.shortcuts meta-data merged
 * onto MainActivity (static Learn / Scan shortcuts + the
 * share-target declaration in res/xml/ksri_shortcuts.xml) and
 * the dynamic shortcuts published through ShortcutManager (the
 * group-call shortcut + up to [MAX_SHARE_TARGETS] direct-share
 * chat targets). The two plugins meet only in the page: a
 * direct-share tap delivers ONE intent that ksri-share-target
 * captures as a share and this plugin captures as a preselected
 * chat, and www/app.js joins them in the existing share picker.
 * Neither plugin imports or edits the other.
 *
 * JS API (www/app.js):
 *   publishShortcuts({ showChatNames,
 *                      family: { chatId, label, longLabel } | null,
 *                      shareTargets: [{ chatId, label, initials,
 *                                       color }] })
 *       -> { published, familyPublished, shareTargetCount,
 *            maxShortcutCount, rateLimited }
 *       Full-set replace of every dynamic shortcut (the page
 *       sends the whole desired set; stale chats disappear).
 *       Native re-validates everything: at most
 *       [MAX_SHARE_TARGETS] share targets, labels capped,
 *       duplicates dropped, and when showChatNames is false the
 *       share targets are dropped and the group-call label is
 *       forced generic HERE too, so a page bug cannot leak a
 *       chat name onto the home screen / share sheet.
 *   clearShortcuts() -> { cleared }
 *       Remove every dynamic shortcut, disable any pinned
 *       copies (sign-out / privacy off), forget the id->chat
 *       map and any pending tap. Static Learn/Scan stay: they
 *       name no chat.
 *   consumePendingShortcutAction()
 *       -> { id, action, chatId, receivedAt }
 *       The one unconsumed launcher-shortcut tap, consumed by
 *       reading: action is "learn" | "scan" | "family-call"
 *       (chatId set only for family-call), or action=null.
 *   consumePendingDirectShare()
 *       -> { id, chatId, receivedAt }
 *       The chat a direct-share tap preselected, consumed by
 *       reading; chatId=null when the share was a plain Ksri
 *       share. The page only applies it to a share captured at
 *       about the same time, so a stale stash can never
 *       preselect a later, unrelated share.
 *   getShortcutInfo()
 *       -> { maxShortcutCount, dynamicCount, shareTargetCount }
 *       What the system currently holds (Settings diagnostics).
 *   addListener('shortcutAction', ({ id, action, chatId,
 *                                    receivedAt }) => ...)
 *       Warm launcher taps only (a cold tap is read via
 *       consumePendingShortcutAction() on startup). Retained
 *       until the first listener attaches; dedupe by id.
 *   addListener('directShareTarget', ({ id, chatId,
 *                                       receivedAt }) => ...)
 *       Warm direct-share taps. Retained likewise.
 *
 * Publishing uses setDynamicShortcuts (atomic full-set replace,
 * rank-ordered) rather than one pushDynamicShortcut per chat:
 * push evicts the oldest shortcut when the per-activity cap is
 * hit, which could silently evict the group-call shortcut, and
 * it cannot remove chats that fell out of the recent set. The
 * cap is real — getMaxShortcutCountPerActivity() counts static
 * + dynamic together and is often 4-5 — so publish tries the
 * full set first (sharing shortcuts excluded from the launcher
 * surface may not count against it on newer Android) and, if
 * the system refuses with IllegalArgumentException, retries
 * dropping share targets from the end (least recent first),
 * keeping the group call. The page is told how many share
 * targets actually landed; nothing claims four when the phone
 * only took two.
 *
 * Sharing shortcuts are excluded from the launcher surface
 * (API 32+, ShortcutInfo.SURFACE_LAUNCHER): chat names belong
 * in the share sheet, not duplicated into the long-press menu
 * next to Learn/Scan. On older Android they may also appear
 * on long-press; the privacy setting withdraws them either
 * way. They are deliberately NOT long-lived/conversation
 * shortcuts: a long-lived shortcut survives removal as a
 * cached target, which would fight the privacy setting and
 * sign-out. Removing them here removes them.
 *
 * Tap capture follows the ksri-widget / ksri-share-target
 * pattern (cold duplicate delivery, recreation replay, warm
 * re-delivery), with one deliberate difference: the tombstone
 * is SHORT ([TOMBSTONE_MS]). A static Learn intent is byte-
 * identical on every tap, so a 12h tombstone would eat genuine
 * repeat taps; instead, a replay more than two minutes after
 * the tap simply navigates again (annoying at worst — Learn,
 * Scan and opening a chat are all harmless to repeat), while
 * the duplicate deliveries that actually happen (seconds
 * apart) are still deduped. The group-call intent carries the
 * publish timestamp, so its fingerprint rotates whenever the
 * page republishes.
 *
 * Shortcut ids never contain a chatId: share ids are a SHA-256
 * prefix of the chatId and the id->chat map lives in this
 * app's private SharedPreferences. Labels DO name chats —
 * that is the feature — which is why the page explains it in
 * Settings and offers the off switch, locked/archived/restored
 * chats are never published, and sign-out clears everything.
 *
 * No androidx imports, so no androidx dependency is declared;
 * getActivity() is deliberately not used (its AppCompatActivity
 * return type is not on this module's compile classpath) — the
 * plugin Context IS the activity.
 *
 * HONEST LIMITS: launchers that do not support app shortcuts,
 * and share sheets that do not surface direct-share targets,
 * simply show nothing extra; in-app behaviour is unchanged.
 * Unproven until long-pressed / shared-to on the phone (see
 * docs/SHORTCUTS.md). CI is the end-to-end compile proof; the
 * Kotlin is compile-checked standalone and the manifest merger
 * is run locally before pushing.
 */
@CapacitorPlugin(name = "KsriShortcuts")
class KsriShortcutsPlugin : Plugin() {

    companion object {
        private const val TAG = "KsriShortcuts"
        private const val PREFS_NAME = "ksri_shortcuts"
        private const val PREF_PENDING_ACTION_JSON = "pending_action_json"
        private const val PREF_PENDING_ACTION_FP = "pending_action_fingerprint"
        private const val PREF_LAST_ACTION_FP = "last_action_fingerprint"
        private const val PREF_LAST_ACTION_AT = "last_action_fingerprint_at"
        private const val PREF_PENDING_SHARE_JSON = "pending_direct_share_json"
        private const val PREF_SHARE_ID_MAP = "share_id_to_chat_json"
        private const val PREF_PUBLISHED_IDS = "published_shortcut_ids"

        /** Static-shortcut intent actions (res/xml/ksri_shortcuts.xml). */
        const val ACTION_LEARN_INTENT = "com.hadhvik.ksri.action.SHORTCUT_LEARN"
        const val ACTION_SCAN_INTENT = "com.hadhvik.ksri.action.SHORTCUT_SCAN"
        /** Dynamic group-call shortcut intent action. */
        const val ACTION_FAMILY_CALL_INTENT = "com.hadhvik.ksri.action.SHORTCUT_FAMILY_CALL"
        /** Must match the <category> in the share-target declaration. */
        const val SHARE_TARGET_CATEGORY = "com.hadhvik.ksri.category.SHARE_TARGET"
        const val FAMILY_SHORTCUT_ID = "ksri-family-call"
        private const val EXTRA_CHAT = "ksri_shortcut_chat"
        private const val EXTRA_PUBLISHED_AT = "ksri_shortcut_published_at"
        /** Intent.EXTRA_SHORTCUT_ID's value, spelled out so the
            read works on every API level we ship to. */
        private const val EXTRA_SHORTCUT_ID = "android.intent.extra.shortcut.ID"

        const val MAX_SHARE_TARGETS = 4
        private const val MAX_LABEL_LENGTH = 40
        private const val MAX_LONG_LABEL_LENGTH = 60
        private const val MAX_CHAT_ID_LENGTH = 200
        private const val MAX_INITIALS_LENGTH = 3
        /** Cold-replay tombstone (see class doc: deliberately short). */
        private const val TOMBSTONE_MS = 2L * 60L * 1000L
        /** Warm duplicate-delivery window. */
        private const val WARM_DEDUPE_MS = 5_000L
        /** An unconsumed tap / preselection older than this is dropped. */
        private const val PENDING_TTL_MS = 30L * 60L * 1000L
        private const val GENERIC_FAMILY_LABEL = "Group call"
        private const val GENERIC_FAMILY_LONG_LABEL = "Call your group"
    }

    private val lock = Any()
    /** True from load() until the first handleOnNewIntent. That
        first call is BridgeActivity re-delivering the launch
        intent (load() already captured it), NOT a warm tap —
        it must follow cold-start rules and never emit. */
    private var initialDeliveryPending = true

    override fun load() {
        super.load()
        synchronized(lock) { initialDeliveryPending = true }
        try {
            val activity = context as? Activity
            val intent = activity?.intent
            if (intent != null) captureIntent(intent, initialDelivery = true)
        } catch (e: Exception) {
            Log.w(TAG, "Could not capture the launch shortcut intent: " +
                (e.message ?: "unknown error"))
        }
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        val initial = synchronized(lock) {
            val wasInitial = initialDeliveryPending
            initialDeliveryPending = false
            wasInitial
        }
        try {
            captureIntent(intent, initialDelivery = initial)
        } catch (e: Exception) {
            Log.w(TAG, "Could not capture the shortcut intent: " +
                (e.message ?: "unknown error"))
        }
    }

    // ---------- publishing ----------

    @PluginMethod
    fun publishShortcuts(call: PluginCall) {
        try {
            val showChatNames = call.getBoolean("showChatNames", true) != false
            val family = normalizeFamily(call.getObject("family"), showChatNames)
            val targets = if (showChatNames) {
                normalizeShareTargets(call.getArray("shareTargets"))
            } else {
                // Privacy off-switch, enforced natively as well as
                // in the page: no chat-named target is published.
                emptyList()
            }
            val result = publish(family, targets)
            call.resolve(result)
        } catch (e: Exception) {
            Log.w(TAG, "publishShortcuts failed: " + (e.message ?: "unknown error"))
            call.resolve(
                JSObject()
                    .put("published", false)
                    .put("familyPublished", false)
                    .put("shareTargetCount", 0)
                    .put("maxShortcutCount", maxShortcutCount())
                    .put("rateLimited", false)
            )
        }
    }

    @PluginMethod
    fun clearShortcuts(call: PluginCall) {
        try {
            val manager = shortcutManager()
            val knownIds = synchronized(lock) { readPublishedIdsLocked() }
            if (manager != null) {
                // Disable first so any PINNED copies (dragged to
                // the home screen) stop opening chats and show
                // the disabled message; then remove the dynamic
                // set itself (unconditionally — prefs could have
                // lost the id list while shortcuts still exist).
                // Only the user can delete a pinned icon, but it
                // must not keep a chat name working.
                if (knownIds.isNotEmpty()) {
                    try {
                        manager.disableShortcuts(
                            knownIds,
                            context.getString(R.string.ksri_shortcut_disabled)
                        )
                    } catch (e: Exception) {
                        Log.w(TAG, "disableShortcuts failed: " + (e.message ?: "unknown"))
                    }
                }
                try {
                    manager.removeAllDynamicShortcuts()
                } catch (e: Exception) {
                    Log.w(TAG, "removeAllDynamicShortcuts failed: " + (e.message ?: "unknown"))
                }
            }
            synchronized(lock) {
                prefs().edit()
                    .remove(PREF_PUBLISHED_IDS)
                    .remove(PREF_SHARE_ID_MAP)
                    .remove(PREF_PENDING_ACTION_JSON)
                    .remove(PREF_PENDING_ACTION_FP)
                    .remove(PREF_PENDING_SHARE_JSON)
                    .apply()
            }
            call.resolve(JSObject().put("cleared", true))
        } catch (e: Exception) {
            Log.w(TAG, "clearShortcuts failed: " + (e.message ?: "unknown error"))
            call.resolve(JSObject().put("cleared", false))
        }
    }

    @PluginMethod
    fun getShortcutInfo(call: PluginCall) {
        val manager = shortcutManager()
        var dynamicCount = 0
        var shareCount = 0
        try {
            val dynamic = manager?.dynamicShortcuts ?: emptyList()
            dynamicCount = dynamic.size
            shareCount = dynamic.count {
                it.categories?.contains(SHARE_TARGET_CATEGORY) == true
            }
        } catch (e: Exception) {
            Log.w(TAG, "getShortcutInfo failed: " + (e.message ?: "unknown error"))
        }
        call.resolve(
            JSObject()
                .put("maxShortcutCount", maxShortcutCount())
                .put("dynamicCount", dynamicCount)
                .put("shareTargetCount", shareCount)
        )
    }

    private data class FamilyShortcut(val chatId: String, val label: String, val longLabel: String)
    private data class ShareTarget(
        val chatId: String,
        val label: String,
        val initials: String,
        val color: Int
    )

    private fun normalizeFamily(raw: JSONObject?, showChatNames: Boolean): FamilyShortcut? {
        if (raw == null) return null
        val chatId = clean(raw.optString("chatId"), MAX_CHAT_ID_LENGTH)
        if (chatId.isEmpty()) return null
        if (!showChatNames) {
            // The shortcut still works; it just names no chat.
            return FamilyShortcut(chatId, GENERIC_FAMILY_LABEL, GENERIC_FAMILY_LONG_LABEL)
        }
        val label = clean(raw.optString("label"), MAX_LABEL_LENGTH)
            .ifEmpty { GENERIC_FAMILY_LABEL }
        val longLabel = clean(raw.optString("longLabel"), MAX_LONG_LABEL_LENGTH)
            .ifEmpty { label }
        return FamilyShortcut(chatId, label, longLabel)
    }

    private fun normalizeShareTargets(raw: JSONArray?): List<ShareTarget> {
        if (raw == null) return emptyList()
        val targets = mutableListOf<ShareTarget>()
        val seen = mutableSetOf<String>()
        for (i in 0 until raw.length()) {
            if (targets.size >= MAX_SHARE_TARGETS) break
            val entry = raw.optJSONObject(i) ?: continue
            val chatId = clean(entry.optString("chatId"), MAX_CHAT_ID_LENGTH)
            val label = clean(entry.optString("label"), MAX_LABEL_LENGTH)
            // A target with no chat to preselect, or no name to
            // show, is worse than no target: drop it. Duplicates
            // keep the first (page order = recency order).
            if (chatId.isEmpty() || label.isEmpty()) continue
            if (!seen.add(chatId)) continue
            val initials = clean(entry.optString("initials"), MAX_INITIALS_LENGTH)
                .uppercase()
                .ifEmpty { deriveInitials(label) }
            targets.add(ShareTarget(chatId, label, initials, parseColor(entry.optString("color"))))
        }
        return targets
    }

    /**
     * Replace the whole dynamic set. Tries the full set, then
     * sheds share targets from the end while the system refuses
     * for exceeding the per-activity cap (see class doc). The
     * group call is shed last.
     */
    private fun publish(family: FamilyShortcut?, targets: List<ShareTarget>): JSObject {
        val manager = shortcutManager()
            ?: return JSObject()
                .put("published", false)
                .put("familyPublished", false)
                .put("shareTargetCount", 0)
                .put("maxShortcutCount", 0)
                .put("rateLimited", false)
        val now = System.currentTimeMillis()
        var shareCount = targets.size
        var includeFamily = family != null
        while (true) {
            val shortcuts = mutableListOf<ShortcutInfo>()
            if (includeFamily && family != null) shortcuts.add(familyShortcutInfo(family, now))
            val kept = targets.take(shareCount)
            kept.forEachIndexed { index, target ->
                shortcuts.add(shareShortcutInfo(target, index + 1))
            }
            try {
                val ok = manager.setDynamicShortcuts(shortcuts)
                if (!ok) {
                    // Rate-limited (can happen for background
                    // publishes). Report honestly; the page
                    // retries on the next app open / chat change
                    // and does not mark this set as published.
                    return JSObject()
                        .put("published", false)
                        .put("familyPublished", false)
                        .put("shareTargetCount", 0)
                        .put("maxShortcutCount", maxShortcutCount())
                        .put("rateLimited", true)
                }
                rememberPublished(includeFamily, kept)
                return JSObject()
                    .put("published", true)
                    .put("familyPublished", includeFamily)
                    .put("shareTargetCount", kept.size)
                    .put("maxShortcutCount", maxShortcutCount())
                    .put("rateLimited", false)
            } catch (e: IllegalArgumentException) {
                // Per-activity cap exceeded (static Learn/Scan
                // count against it too). Shed the least-recent
                // share target and retry; the group call goes
                // only if even it alone does not fit.
                when {
                    shareCount > 0 -> shareCount--
                    includeFamily -> includeFamily = false
                    else -> {
                        Log.w(TAG, "No dynamic shortcut fits this launcher: " +
                            (e.message ?: "cap exceeded"))
                        rememberPublished(false, emptyList())
                        return JSObject()
                            .put("published", true)
                            .put("familyPublished", false)
                            .put("shareTargetCount", 0)
                            .put("maxShortcutCount", maxShortcutCount())
                            .put("rateLimited", false)
                    }
                }
            }
        }
    }

    private fun familyShortcutInfo(family: FamilyShortcut, publishedAt: Long): ShortcutInfo {
        val intent = Intent(ACTION_FAMILY_CALL_INTENT)
            .setComponent(ComponentName(context.packageName, MAIN_ACTIVITY))
            .putExtra(EXTRA_CHAT, family.chatId)
            .putExtra(EXTRA_PUBLISHED_AT, publishedAt)
        return ShortcutInfo.Builder(context, FAMILY_SHORTCUT_ID)
            .setShortLabel(family.label)
            .setLongLabel(family.longLabel)
            .setIcon(Icon.createWithResource(context, R.drawable.ksri_shortcut_call))
            .setIntent(intent)
            .setRank(0)
            .build()
    }

    private fun shareShortcutInfo(target: ShareTarget, rank: Int): ShortcutInfo {
        // The intent is what a long-press / pinned tap would
        // launch; a share-sheet tap instead delivers the SEND
        // intent + EXTRA_SHORTCUT_ID to MainActivity (the
        // share-target declaration's targetClass). Pointing this
        // intent at the same chat keeps both routes honest: a
        // pinned chat shortcut opens that chat ready to call.
        val intent = Intent(ACTION_FAMILY_CALL_INTENT)
            .setComponent(ComponentName(context.packageName, MAIN_ACTIVITY))
            .putExtra(EXTRA_CHAT, target.chatId)
        val builder = ShortcutInfo.Builder(context, shareShortcutId(target.chatId))
            .setShortLabel(target.label)
            .setLongLabel(target.label)
            .setIcon(Icon.createWithBitmap(initialsBitmap(target)))
            .setIntent(intent)
            .setCategories(setOf(SHARE_TARGET_CATEGORY))
            .setRank(rank)
        if (Build.VERSION.SDK_INT >= 32) {
            // Chat names in the share sheet, not duplicated into
            // the long-press menu (see class doc).
            builder.setExcludedFromSurfaces(ShortcutInfo.SURFACE_LAUNCHER)
        }
        return builder.build()
    }

    /** Persist which ids are live (for disable-on-clear) and the
        share id -> chatId map (for EXTRA_SHORTCUT_ID routing).
        Ids removed by this publish are disabled so pinned copies
        of a chat that fell out of the set / was hidden stop
        working instead of lingering with its name. */
    private fun rememberPublished(familyPublished: Boolean, kept: List<ShareTarget>) {
        val newIds = mutableListOf<String>()
        if (familyPublished) newIds.add(FAMILY_SHORTCUT_ID)
        val map = JSONObject()
        for (target in kept) {
            val id = shareShortcutId(target.chatId)
            newIds.add(id)
            map.put(id, target.chatId)
        }
        val removed = synchronized(lock) {
            val old = readPublishedIdsLocked()
            prefs().edit()
                .putString(PREF_PUBLISHED_IDS, JSONArray(newIds).toString())
                .putString(PREF_SHARE_ID_MAP, map.toString())
                .apply()
            old.filter { it !in newIds }
        }
        if (removed.isNotEmpty()) {
            try {
                shortcutManager()?.disableShortcuts(
                    removed,
                    context.getString(R.string.ksri_shortcut_disabled)
                )
            } catch (e: Exception) {
                Log.w(TAG, "disableShortcuts(removed) failed: " + (e.message ?: "unknown"))
            }
        }
    }

    /** Opaque, stable id for a chat's share target. Stable so
        the system can rank/pin it across publishes; opaque so
        the chatId itself never leaves the app in an id. */
    private fun shareShortcutId(chatId: String): String {
        val digest = MessageDigest.getInstance("SHA-256")
            .digest(chatId.toByteArray(Charsets.UTF_8))
        return "ksri-share-" + digest.joinToString("") { "%02x".format(it) }.take(16)
    }

    private fun initialsBitmap(target: ShareTarget): Bitmap {
        val size = 192
        val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val circle = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = target.color }
        canvas.drawCircle(size / 2f, size / 2f, size / 2f, circle)
        val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.WHITE
            textSize = if (target.initials.length > 1) 76f else 92f
            typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val bounds = Rect()
        text.getTextBounds(target.initials, 0, target.initials.length, bounds)
        canvas.drawText(
            target.initials,
            size / 2f,
            size / 2f - bounds.exactCenterY(),
            text
        )
        return bitmap
    }

    // ---------- tap capture ----------

    @PluginMethod
    fun consumePendingShortcutAction(call: PluginCall) {
        val now = System.currentTimeMillis()
        val pending = synchronized(lock) {
            pruneExpiredLocked(now)
            val current = readJsonLocked(PREF_PENDING_ACTION_JSON)
            if (current != null) {
                prefs().edit()
                    .remove(PREF_PENDING_ACTION_JSON)
                    .remove(PREF_PENDING_ACTION_FP)
                    .apply()
            }
            current
        }
        call.resolve(actionPayload(pending))
    }

    @PluginMethod
    fun consumePendingDirectShare(call: PluginCall) {
        val now = System.currentTimeMillis()
        val pending = synchronized(lock) {
            pruneExpiredLocked(now)
            val current = readJsonLocked(PREF_PENDING_SHARE_JSON)
            if (current != null) {
                prefs().edit().remove(PREF_PENDING_SHARE_JSON).apply()
            }
            current
        }
        call.resolve(directSharePayload(pending))
    }

    /**
     * Capture one launch intent if it is a shortcut tap or a
     * direct-share tap; anything else (launcher, plain share,
     * notification, widget) is ignored. See the class doc for
     * the duplicate-delivery rules.
     */
    private fun captureIntent(intent: Intent, initialDelivery: Boolean) {
        // Direct-share tap: the SEND intent itself, carrying the
        // tapped shortcut's id. ksri-share-target captures the
        // content from this same intent; we only stash which
        // chat to preselect. No tombstone here: re-sharing to
        // the same chat is a genuine repeat, and the page only
        // applies the stash to a share captured at about the
        // same time (a recreation replay's stash matches no
        // fresh share and expires).
        val shortcutId = intent.getStringExtra(EXTRA_SHORTCUT_ID)?.trim()
        if (!shortcutId.isNullOrEmpty() &&
            (intent.action == Intent.ACTION_SEND ||
                intent.action == Intent.ACTION_SEND_MULTIPLE)
        ) {
            captureDirectShare(shortcutId, initialDelivery)
            return
        }
        val chatId = intent.getStringExtra(EXTRA_CHAT)?.trim()?.takeIf { it.isNotEmpty() }
        val action = when (intent.action) {
            ACTION_LEARN_INTENT -> "learn"
            ACTION_SCAN_INTENT -> "scan"
            ACTION_FAMILY_CALL_INTENT -> if (chatId != null) "family-call" else return
            else -> return
        }
        val publishedAt = intent.getLongExtra(EXTRA_PUBLISHED_AT, 0L)
        val fingerprint = action + "|" + (chatId ?: "") + "|" + publishedAt
        val now = System.currentTimeMillis()

        var emit: JSONObject? = null
        synchronized(lock) {
            pruneExpiredLocked(now)
            val pending = readJsonLocked(PREF_PENDING_ACTION_JSON)
            val pendingFp = prefs().getString(PREF_PENDING_ACTION_FP, null)
            if (pending != null && pendingFp == fingerprint) return
            val lastFp = prefs().getString(PREF_LAST_ACTION_FP, null)
            val lastAt = prefs().getLong(PREF_LAST_ACTION_AT, 0L)
            if (fingerprint == lastFp && pending == null) {
                if (initialDelivery) {
                    if (now - lastAt < TOMBSTONE_MS) return
                } else if (now - lastAt < WARM_DEDUPE_MS) {
                    return
                }
            }
            val captured = JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("action", action)
                .put("chatId", chatId ?: JSONObject.NULL)
                .put("receivedAt", now)
            // Persist before emitting: process death between tap
            // and page startup must not lose the tap.
            prefs().edit()
                .putString(PREF_PENDING_ACTION_JSON, captured.toString())
                .putString(PREF_PENDING_ACTION_FP, fingerprint)
                .putString(PREF_LAST_ACTION_FP, fingerprint)
                .putLong(PREF_LAST_ACTION_AT, now)
                .apply()
            if (!initialDelivery) emit = captured
        }
        // Usage reporting helps the launcher / share sheet rank
        // this shortcut; best-effort only.
        try {
            shortcutManager()?.reportShortcutUsed(
                when (action) {
                    "learn" -> "ksri-learn"
                    "scan" -> "ksri-scan"
                    else -> FAMILY_SHORTCUT_ID
                }
            )
        } catch (e: Exception) {
            // Ranking is a nicety, never a failure.
        }
        emit?.let { emitEvent("shortcutAction", actionPayload(it)) }
    }

    private fun captureDirectShare(shortcutId: String, initialDelivery: Boolean) {
        val now = System.currentTimeMillis()
        var emit: JSONObject? = null
        synchronized(lock) {
            pruneExpiredLocked(now)
            val map = readJsonLocked(PREF_SHARE_ID_MAP)
            val chatId = map?.optString(shortcutId)?.takeIf { it.isNotEmpty() }
                ?: return // unknown/stale id: plain share picker, no preselect
            val captured = JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("chatId", chatId)
                .put("receivedAt", now)
            prefs().edit()
                .putString(PREF_PENDING_SHARE_JSON, captured.toString())
                .apply()
            if (!initialDelivery) emit = captured
        }
        try {
            shortcutManager()?.reportShortcutUsed(shortcutId)
        } catch (e: Exception) {
            // Ranking is a nicety, never a failure.
        }
        emit?.let { emitEvent("directShareTarget", directSharePayload(it)) }
    }

    private fun emitEvent(name: String, payload: JSObject) {
        try {
            // Retained until consumed: a warm tap can arrive
            // while the page is reloading and has not re-attached
            // its listener yet. The page dedupes by id against
            // the consume calls.
            notifyListeners(name, payload, true)
        } catch (e: Exception) {
            Log.w(TAG, "Could not emit $name: " + (e.message ?: "unknown error"))
        }
    }

    private fun actionPayload(pending: JSONObject?): JSObject {
        if (pending == null) {
            return JSObject()
                .put("id", JSONObject.NULL)
                .put("action", JSONObject.NULL)
                .put("chatId", JSONObject.NULL)
                .put("receivedAt", 0L)
        }
        return JSObject()
            .put("id", pending.optString("id"))
            .put("action", pending.optString("action"))
            .put(
                "chatId",
                if (pending.isNull("chatId")) JSONObject.NULL
                else pending.optString("chatId")
            )
            .put("receivedAt", pending.optLong("receivedAt", 0L))
    }

    private fun directSharePayload(pending: JSONObject?): JSObject {
        if (pending == null) {
            return JSObject()
                .put("id", JSONObject.NULL)
                .put("chatId", JSONObject.NULL)
                .put("receivedAt", 0L)
        }
        return JSObject()
            .put("id", pending.optString("id"))
            .put("chatId", pending.optString("chatId"))
            .put("receivedAt", pending.optLong("receivedAt", 0L))
    }

    // ---------- helpers ----------

    private fun shortcutManager(): ShortcutManager? =
        context.getSystemService(ShortcutManager::class.java)

    private fun maxShortcutCount(): Int = try {
        shortcutManager()?.maxShortcutCountPerActivity ?: 0
    } catch (e: Exception) {
        0
    }

    private fun prefs() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /** Caller holds [lock]. */
    private fun readJsonLocked(key: String): JSONObject? {
        val raw = prefs().getString(key, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (e: Exception) {
            null
        }
    }

    /** Caller holds [lock]. */
    private fun readPublishedIdsLocked(): List<String> {
        val raw = prefs().getString(PREF_PUBLISHED_IDS, null) ?: return emptyList()
        return try {
            val array = JSONArray(raw)
            (0 until array.length()).mapNotNull {
                array.optString(it).takeIf { id -> id.isNotEmpty() }
            }
        } catch (e: Exception) {
            emptyList()
        }
    }

    /** Caller holds [lock]. Drop stale pending tap/preselection
        so neither can navigate/preselect on a much later launch. */
    private fun pruneExpiredLocked(now: Long) {
        val action = readJsonLocked(PREF_PENDING_ACTION_JSON)
        if (action != null && now - action.optLong("receivedAt", 0L) > PENDING_TTL_MS) {
            prefs().edit()
                .remove(PREF_PENDING_ACTION_JSON)
                .remove(PREF_PENDING_ACTION_FP)
                .apply()
        }
        val share = readJsonLocked(PREF_PENDING_SHARE_JSON)
        if (share != null && now - share.optLong("receivedAt", 0L) > PENDING_TTL_MS) {
            prefs().edit().remove(PREF_PENDING_SHARE_JSON).apply()
        }
    }

    private fun clean(value: String?, maxLength: Int): String =
        (value ?: "").trim().replace(Regex("\\s+"), " ").take(maxLength)

    private fun deriveInitials(name: String): String =
        name.split(" ").filter { it.isNotEmpty() }
            .take(2).joinToString("") { it.first().uppercase() }
            .ifEmpty { "K" }

    private fun parseColor(raw: String?): Int {
        val value = (raw ?: "").trim()
        if (!Regex("^#[0-9A-Fa-f]{6}$").matches(value)) return Color.parseColor("#BC6C4A")
        return try {
            Color.parseColor(value)
        } catch (e: Exception) {
            Color.parseColor("#BC6C4A")
        }
    }
}

private const val MAIN_ACTIVITY = "com.hadhvik.ksri.MainActivity"
