package com.hadhvik.ksri.widget

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.util.Log
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.util.UUID

/**
 * KsriWidget — the page side of the Ksri home-screen widget
 * (daily word + meaning, learning streak, up to four
 * quick-contact buttons; rendering lives in
 * KsriHomeWidgetProvider, shared state in KsriWidgetStore).
 *
 * Why a new tiny plugin instead of extending an existing one:
 * none of the existing plugins own the home screen, and the
 * widget's manifest receiver + resources should live in one
 * small, auditable place. The receiver name is ours and
 * distinct (com.hadhvik.ksri.widget.KsriHomeWidgetProvider) —
 * re-declaring an existing component name is what broke
 * Android builds #125-#127. No permissions are declared: a
 * widget needs none.
 *
 * JS API (www/app.js):
 *   setWidgetData({ word, meaning, streak,
 *                   contacts: [{ chatId, name, initials }] })
 *       -> { saved, contactCount, widgetCount }
 *       Full-set mirror: persist to SharedPreferences and
 *       re-render every placed widget. Values are re-validated
 *       natively (length caps, at most 4 contacts, entries
 *       without chatId/name dropped, initials derived when
 *       missing). widgetCount is how many widgets are placed
 *       (0 = user has not added one yet).
 *   getWidgetData()
 *       -> { hasData, word, meaning, streak, contacts,
 *            updatedAt, widgetCount }
 *       Exactly what the widget currently shows (hasData=false
 *       before the first push / after a clear).
 *   clearWidgetData() -> { cleared, widgetCount }
 *       Forget the mirror and re-render to the empty state
 *       (sign-out / reset). Does not remove placed widgets —
 *       only the user can do that, from the launcher.
 *   consumePendingWidgetAction()
 *       -> { id, action, chatId, receivedAt }
 *       The one unconsumed widget tap, consumed by reading:
 *       action is "learning" | "setup" | "chat" (chatId set
 *       only for "chat"), or action=null when there is none.
 *       Call once on startup; warm taps also arrive via the
 *       'widgetAction' listener event with the same payload —
 *       dedupe by id if the page does both (a tap can
 *       legitimately arrive through both), and still call
 *       consumePendingWidgetAction() after handling an event
 *       so the pending copy is cleared.
 *   addListener('widgetAction', ({ id, action, chatId,
 *                                 receivedAt }) => ...)
 *       Warm taps only (a cold tap is read via
 *       consumePendingWidgetAction() on startup). Retained
 *       until the first listener attaches.
 *
 * Tap capture follows the ksri-share-target pattern, because
 * the traps are the same: a cold tap's launch intent is
 * delivered twice (load() + BridgeActivity re-delivering it
 * through handleOnNewIntent), and activity recreation /
 * process-death restore replays the original launch intent
 * long after the page consumed that tap. Handling:
 *   - load() captures the launch intent (cold), the first
 *     handleOnNewIntent is treated as its re-delivery and
 *     never emits; later ones are genuine warm taps and emit.
 *   - A tap is fingerprinted (action + chatId + the widget
 *     render timestamp extra). An identical tap already
 *     pending is kept as-is (no second emit); an identical
 *     COLD tap within [TOMBSTONE_MS] of the last capture is a
 *     replay and ignored. Every setWidgetData re-render
 *     rotates the render timestamp, so a genuine tap after
 *     the page has run since the last tap always has a fresh
 *     fingerprint — the page pushing on every app open (the
 *     intended wiring) makes the tombstone invisible. The
 *     honest trade-off, same shape as share-target's: force-
 *     stop Ksri, tap the same widget target again within 12h
 *     without the page having re-rendered in between, and
 *     Ksri opens but does not navigate.
 *   - A warm re-delivery within [WARM_DEDUPE_MS] of capture
 *     is a system duplicate; a genuine identical re-tap after
 *     that window captures fresh.
 *   - The pending tap is persisted, so process death between
 *     tap and page startup does not lose it; it expires after
 *     [PENDING_TTL_MS] so a stale tap never navigates the
 *     user somewhere unexpected on a later launch.
 *
 * A contact tap only OPENS that chat (the page decides what
 * "ready to call" means); nothing here places a call, sends a
 * message, or touches Firestore. No androidx imports, so no
 * androidx dependency is declared; getActivity() is
 * deliberately not used (its AppCompatActivity return type is
 * not on this module's compile classpath) — the plugin Context
 * IS the activity.
 *
 * HONEST LIMITS: unproven until a widget is placed and tapped
 * on the phone (launcher variance is real — see
 * docs/HOME_WIDGET.md). CI is the end-to-end compile proof;
 * the Kotlin is compile-checked standalone and the manifest
 * merger is run locally before pushing.
 */
@CapacitorPlugin(name = "KsriWidget")
class KsriWidgetPlugin : Plugin() {

    companion object {
        private const val PREFS_NAME = "ksri_widget"
        private const val PREF_PENDING_JSON = "pending_action_json"
        private const val PREF_PENDING_FINGERPRINT = "pending_action_fingerprint"
        private const val PREF_LAST_FINGERPRINT = "last_action_fingerprint"
        private const val PREF_LAST_FINGERPRINT_AT = "last_action_fingerprint_at"
        /** Cold-replay tombstone window (see class doc). */
        private const val TOMBSTONE_MS = 12L * 60L * 60L * 1000L
        /** Warm duplicate-delivery window (see class doc). */
        private const val WARM_DEDUPE_MS = 5_000L
        /** An unconsumed tap older than this is dropped. */
        private const val PENDING_TTL_MS = 30L * 60L * 1000L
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
            // The plugin Context IS the activity (Bridge is built
            // with it); getActivity() is deliberately not used —
            // its AppCompatActivity return type is not on this
            // module's compile classpath (same rule as ksri-pip).
            val activity = context as? Activity
            val intent = activity?.intent
            if (intent != null) captureIntent(intent, initialDelivery = true)
        } catch (e: Exception) {
            Log.w(
                KsriWidgetStore.TAG,
                "Could not capture the launch widget intent: " +
                    (e.message ?: "unknown error")
            )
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
            Log.w(
                KsriWidgetStore.TAG,
                "Could not capture the widget intent: " +
                    (e.message ?: "unknown error")
            )
        }
    }

    @PluginMethod
    fun setWidgetData(call: PluginCall) {
        val data = KsriWidgetStore.normalize(
            word = call.getString("word"),
            meaning = call.getString("meaning"),
            streak = call.getInt("streak"),
            rawContacts = call.getArray("contacts")
        )
        KsriWidgetStore.save(context, data)
        call.resolve(
            JSObject()
                .put("saved", true)
                .put("contactCount", data.contacts.size)
                .put("widgetCount", KsriWidgetStore.placedWidgetCount(context))
        )
    }

    @PluginMethod
    fun getWidgetData(call: PluginCall) {
        val data = KsriWidgetStore.read(context)
        val result = JSObject(KsriWidgetStore.toJson(data).toString())
        result.put("widgetCount", KsriWidgetStore.placedWidgetCount(context))
        call.resolve(result)
    }

    @PluginMethod
    fun clearWidgetData(call: PluginCall) {
        KsriWidgetStore.clear(context)
        call.resolve(
            JSObject()
                .put("cleared", true)
                .put("widgetCount", KsriWidgetStore.placedWidgetCount(context))
        )
    }

    @PluginMethod
    fun consumePendingWidgetAction(call: PluginCall) {
        val now = System.currentTimeMillis()
        val pending = synchronized(lock) {
            pruneExpiredPendingLocked(now)
            val current = readPendingLocked()
            if (current != null) {
                prefs().edit()
                    .remove(PREF_PENDING_JSON)
                    .remove(PREF_PENDING_FINGERPRINT)
                    .apply()
            }
            current
        }
        call.resolve(actionPayload(pending))
    }

    /**
     * Capture one launch intent if it is a widget tap; anything
     * else (launcher, share, notification) is ignored. See the
     * class doc for the duplicate-delivery rules.
     */
    private fun captureIntent(intent: Intent, initialDelivery: Boolean) {
        val chatId = intent.getStringExtra(KsriWidgetStore.EXTRA_CHAT)
            ?.trim()?.takeIf { it.isNotEmpty() }
        val actionExtra = intent.getStringExtra(KsriWidgetStore.EXTRA_ACTION)
            ?.trim()?.lowercase()
        val action = when {
            chatId != null -> KsriWidgetStore.ACTION_CHAT
            actionExtra == KsriWidgetStore.ACTION_LEARNING ->
                KsriWidgetStore.ACTION_LEARNING
            actionExtra == KsriWidgetStore.ACTION_SETUP ->
                KsriWidgetStore.ACTION_SETUP
            else -> return
        }
        val tapAt = intent.getLongExtra(KsriWidgetStore.EXTRA_TAP_AT, 0L)
        val fingerprint = action + "|" + (chatId ?: "") + "|" + tapAt
        val now = System.currentTimeMillis()

        var emit: JSONObject? = null
        synchronized(lock) {
            pruneExpiredPendingLocked(now)
            val pending = readPendingLocked()
            val pendingFingerprint = prefs().getString(PREF_PENDING_FINGERPRINT, null)
            // The same tap is already pending (cold duplicate
            // delivery, recreation, or an identical re-tap the
            // page has not consumed yet): keep the existing
            // copy, do not emit again.
            if (pending != null && pendingFingerprint == fingerprint) return
            val lastFingerprint = prefs().getString(PREF_LAST_FINGERPRINT, null)
            val lastAt = prefs().getLong(PREF_LAST_FINGERPRINT_AT, 0L)
            if (fingerprint == lastFingerprint && pending == null) {
                if (initialDelivery) {
                    // Cold re-delivery of a tap already dealt
                    // with (activity recreation / process-death
                    // restore replays the launch intent).
                    if (now - lastAt < TOMBSTONE_MS) return
                } else if (now - lastAt < WARM_DEDUPE_MS) {
                    // Warm duplicate delivery moments after the
                    // tap was consumed. A genuine identical
                    // re-tap arrives later than this and falls
                    // through to a fresh capture.
                    return
                }
            }
            val captured = JSONObject()
                .put("id", UUID.randomUUID().toString())
                .put("action", action)
                .put("chatId", chatId ?: JSONObject.NULL)
                .put("receivedAt", now)
            // Persist before emitting: if the process dies
            // before the page reads it, the tap is still waiting
            // for consumePendingWidgetAction() on next launch.
            // A newer tap replaces an unconsumed older one.
            prefs().edit()
                .putString(PREF_PENDING_JSON, captured.toString())
                .putString(PREF_PENDING_FINGERPRINT, fingerprint)
                .putString(PREF_LAST_FINGERPRINT, fingerprint)
                .putLong(PREF_LAST_FINGERPRINT_AT, now)
                .apply()
            if (!initialDelivery) emit = captured
        }
        emit?.let { emitWidgetAction(it) }
    }

    private fun emitWidgetAction(action: JSONObject) {
        try {
            // Retained until consumed: a warm tap can arrive
            // while the page is reloading and has not re-attached
            // its listener yet. The page dedupes by id against
            // consumePendingWidgetAction().
            notifyListeners("widgetAction", actionPayload(action), true)
        } catch (e: Exception) {
            Log.w(
                KsriWidgetStore.TAG,
                "Could not emit widgetAction: " + (e.message ?: "unknown error")
            )
        }
    }

    /** One payload shape for the event and the consume call;
        a null pending action resolves action/chatId as null. */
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

    private fun prefs() = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun readPendingLocked(): JSONObject? {
        val raw = prefs().getString(PREF_PENDING_JSON, null) ?: return null
        return try {
            JSONObject(raw)
        } catch (e: Exception) {
            null
        }
    }

    private fun pruneExpiredPendingLocked(now: Long) {
        val pending = readPendingLocked() ?: return
        val receivedAt = pending.optLong("receivedAt", 0L)
        if (receivedAt <= 0L || now - receivedAt > PENDING_TTL_MS) {
            prefs().edit()
                .remove(PREF_PENDING_JSON)
                .remove(PREF_PENDING_FINGERPRINT)
                .apply()
        }
    }
}
