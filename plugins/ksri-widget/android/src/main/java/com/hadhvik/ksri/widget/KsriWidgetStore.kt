package com.hadhvik.ksri.widget

import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.util.Log
import org.json.JSONArray
import org.json.JSONObject

/**
 * Shared state for the Ksri home-screen widget: the data the page
 * last pushed via KsriWidgetPlugin.setWidgetData, persisted in
 * SharedPreferences so KsriHomeWidgetProvider can render it while
 * the app process is dead (the normal widget case — the launcher
 * asks for RemoteViews, no Ksri code has run since the last push).
 *
 * One JSON blob under one key, replaced wholesale on every push
 * (the page always sends the full word/streak/contact set, the
 * same full-set-mirror pattern as ksri-keep-alive's
 * setChatNotificationPrefs). Nothing here talks to Firestore or
 * the network: the page owns the daily word, the streak and the
 * contact choice; this store only mirrors what it was given, so
 * the widget can never show data the page did not send.
 *
 * Validation lives here, not only in JS, because the values end
 * up in RemoteViews text and in a launch-intent extra: lengths
 * are capped, contacts without a chatId or a name are dropped,
 * duplicate chatIds keep the first entry, and at most
 * [MAX_CONTACTS] contacts survive. Initials are derived from the
 * name when the page does not send usable ones.
 */
object KsriWidgetStore {

    const val TAG = "KsriWidget"

    /** Intent extras the widget puts on the Ksri launch intent.
        The page never reads these directly — KsriWidgetPlugin
        captures them (load / handleOnNewIntent) and hands them
        to JS as a pending action; the extras are the contract
        between the widget and the plugin. */
    const val EXTRA_ACTION = "ksri_widget_action"
    const val EXTRA_CHAT = "ksri_widget_chat"
    /** Render timestamp of the widget that was tapped. It makes
        each re-render's tap fingerprint distinct, which is what
        lets the plugin tell a genuine cold tap apart from an
        activity-recreation replay of an old launch intent (see
        KsriWidgetPlugin.captureIntent). */
    const val EXTRA_TAP_AT = "ksri_widget_tap_at"

    const val ACTION_LEARNING = "learning"
    const val ACTION_SETUP = "setup"
    /** Not an EXTRA_ACTION value: a contact tap carries only
        EXTRA_CHAT, and the plugin reports it to JS as "chat". */
    const val ACTION_CHAT = "chat"

    const val MAX_CONTACTS = 4

    private const val PREFS_NAME = "ksri_widget"
    private const val PREF_DATA_JSON = "widget_data_json"

    private const val MAX_WORD_LENGTH = 80
    private const val MAX_MEANING_LENGTH = 240
    private const val MAX_NAME_LENGTH = 40
    private const val MAX_CHAT_ID_LENGTH = 200
    private const val MAX_INITIALS_LENGTH = 3
    private const val MAX_STREAK = 100_000

    data class WidgetContact(
        val chatId: String,
        val name: String,
        val initials: String
    )

    /**
     * [hasData] is false until the page's first setWidgetData
     * (or after clearWidgetData): the provider renders the
     * "Open Ksri to set up your widget" empty state then, and
     * taps route to setup instead of Learning.
     */
    data class WidgetData(
        val hasData: Boolean,
        val word: String,
        val meaning: String,
        val streak: Int,
        val contacts: List<WidgetContact>,
        val updatedAt: Long
    )

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    /** Validate/normalise one page push into storable data. */
    fun normalize(
        word: String?,
        meaning: String?,
        streak: Int?,
        rawContacts: JSONArray?,
        now: Long = System.currentTimeMillis()
    ): WidgetData {
        return WidgetData(
            hasData = true,
            word = clean(word, MAX_WORD_LENGTH),
            meaning = clean(meaning, MAX_MEANING_LENGTH),
            streak = (streak ?: 0).coerceIn(0, MAX_STREAK),
            contacts = normalizeContacts(rawContacts),
            updatedAt = now
        )
    }

    fun normalizeContacts(raw: JSONArray?): List<WidgetContact> {
        if (raw == null) return emptyList()
        val contacts = mutableListOf<WidgetContact>()
        val seen = mutableSetOf<String>()
        for (i in 0 until raw.length()) {
            if (contacts.size >= MAX_CONTACTS) break
            val entry = raw.optJSONObject(i) ?: continue
            val chatId = clean(entry.optString("chatId"), MAX_CHAT_ID_LENGTH)
            val name = clean(entry.optString("name"), MAX_NAME_LENGTH)
            // A button with no chat to open, or no label to show,
            // is worse than no button: drop it. Duplicates keep
            // the first occurrence (the page's ordering is the
            // user's ordering).
            if (chatId.isEmpty() || name.isEmpty()) continue
            if (!seen.add(chatId)) continue
            val initials = clean(entry.optString("initials"), MAX_INITIALS_LENGTH)
                .uppercase()
                .ifEmpty { deriveInitials(name) }
            contacts.add(WidgetContact(chatId, name, initials))
        }
        return contacts
    }

    /** Persist [data] and re-render every placed widget. */
    fun save(context: Context, data: WidgetData) {
        try {
            prefs(context).edit()
                .putString(PREF_DATA_JSON, toJson(data).toString())
                .apply()
        } catch (e: Exception) {
            Log.w(TAG, "Could not persist widget data: " + (e.message ?: "unknown error"))
        }
        updateAllWidgets(context)
    }

    /** Forget the pushed data (sign-out, user reset) and
        re-render every placed widget back to the empty state.
        A pending tap action is deliberately left alone — it is
        short-lived and the page decides what to do with it. */
    fun clear(context: Context) {
        try {
            prefs(context).edit().remove(PREF_DATA_JSON).apply()
        } catch (e: Exception) {
            Log.w(TAG, "Could not clear widget data: " + (e.message ?: "unknown error"))
        }
        updateAllWidgets(context)
    }

    /** The last pushed data, or the empty state if the page has
        never pushed (or the stored blob is unreadable — a corrupt
        mirror must degrade to the setup prompt, never crash the
        launcher's widget host). */
    fun read(context: Context): WidgetData {
        val raw = try {
            prefs(context).getString(PREF_DATA_JSON, null)
        } catch (e: Exception) {
            null
        } ?: return emptyData()
        return try {
            val json = JSONObject(raw)
            // Re-normalise on read as well: the blob is ours, but
            // an older build's shape must not reach RemoteViews
            // unchecked.
            normalize(
                word = json.optString("word"),
                meaning = json.optString("meaning"),
                streak = json.optInt("streak", 0),
                rawContacts = json.optJSONArray("contacts"),
                now = json.optLong("updatedAt", 0L)
            )
        } catch (e: Exception) {
            Log.w(TAG, "Stored widget data unreadable, showing empty state")
            emptyData()
        }
    }

    fun emptyData(): WidgetData = WidgetData(
        hasData = false,
        word = "",
        meaning = "",
        streak = 0,
        contacts = emptyList(),
        updatedAt = 0L
    )

    fun toJson(data: WidgetData): JSONObject {
        val contacts = JSONArray()
        for (contact in data.contacts) {
            contacts.put(
                JSONObject()
                    .put("chatId", contact.chatId)
                    .put("name", contact.name)
                    .put("initials", contact.initials)
            )
        }
        return JSONObject()
            .put("hasData", data.hasData)
            .put("word", data.word)
            .put("meaning", data.meaning)
            .put("streak", data.streak)
            .put("contacts", contacts)
            .put("updatedAt", data.updatedAt)
    }

    /** How many Ksri widgets are currently placed on a home
        screen (0 before the user adds one). The page uses this
        to decide whether its Settings copy should say "add the
        widget" or "widget is live". */
    fun placedWidgetCount(context: Context): Int {
        return try {
            val manager = AppWidgetManager.getInstance(context)
            manager.getAppWidgetIds(
                ComponentName(context, KsriHomeWidgetProvider::class.java)
            ).size
        } catch (e: Exception) {
            0
        }
    }

    /**
     * Re-render every placed widget from the stored data. This —
     * plus the system's own APPWIDGET_UPDATE when a widget is
     * placed, resized or the launcher restarts — is the ONLY
     * update trigger: updatePeriodMillis is 0 (see
     * res/xml/ksri_widget_info.xml), so nothing wakes the app on
     * a timer to re-render data only the page can change.
     */
    fun updateAllWidgets(context: Context) {
        try {
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(
                ComponentName(context, KsriHomeWidgetProvider::class.java)
            )
            if (ids.isEmpty()) return
            val data = read(context)
            for (id in ids) {
                manager.updateAppWidget(
                    id,
                    KsriHomeWidgetProvider.buildRemoteViews(context, data)
                )
            }
        } catch (e: Exception) {
            // A failed render leaves the previous RemoteViews in
            // place; the next push or placement retries. Never
            // let widget rendering break the page call that
            // triggered it.
            Log.w(TAG, "Widget update failed: " + (e.message ?: "unknown error"))
        }
    }

    private fun clean(raw: String?, maxLength: Int): String {
        // Collapse whitespace runs (a meaning with newlines would
        // break the two-line layout) and cap the length.
        val collapsed = (raw ?: "").replace(Regex("\\s+"), " ").trim()
        return if (collapsed.length <= maxLength) collapsed
        else collapsed.substring(0, maxLength).trim()
    }

    private fun deriveInitials(name: String): String {
        val parts = name.split(" ").filter { it.isNotEmpty() }
        val initials = when {
            parts.isEmpty() -> "?"
            parts.size == 1 -> parts[0].take(1)
            else -> parts[0].take(1) + parts[1].take(1)
        }
        return initials.uppercase()
    }
}
