package com.hadhvik.ksri.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.Log
import android.view.View
import android.widget.RemoteViews

/**
 * KsriHomeWidgetProvider — the Android home-screen widget:
 * today's daily word + meaning, the learning streak, and up to
 * four quick-contact buttons (initials circle + name).
 *
 * Rendering is RemoteViews only (text + XML shape drawables, no
 * bitmaps): the launcher process inflates
 * res/layout/ksri_widget_home.xml and applies the text,
 * visibility and click PendingIntents built here. Data comes
 * from KsriWidgetStore (SharedPreferences mirrored by the page
 * via KsriWidgetPlugin.setWidgetData) — this provider never
 * touches the network, Firestore or the word list, so it works
 * with the app process dead and cannot show anything the page
 * did not push.
 *
 * Taps open Ksri (the package launch intent — MainActivity is
 * singleTask, so a tap while Ksri is open arrives as
 * onNewIntent, a tap while it is closed cold-starts it) with
 * extras KsriWidgetPlugin captures for the page:
 *   word / streak / header -> ksri_widget_action=learning
 *   contact button         -> ksri_widget_chat=<chatId>
 *                             (the page opens that chat, ready
 *                             to call — the widget never places
 *                             a call itself)
 *   empty state / hint     -> ksri_widget_action=setup
 * plus ksri_widget_tap_at=<render time> on every tap (see
 * KsriWidgetStore.EXTRA_TAP_AT). PendingIntents are IMMUTABLE
 * with a distinct request code (and data Uri) per tap target,
 * so the four contact slots can never collapse into one another
 * — PendingIntent identity ignores extras, which is exactly the
 * trap distinct codes avoid.
 *
 * Updates: onUpdate fires when a widget is placed/resized or
 * the launcher restarts; KsriWidgetStore.updateAllWidgets
 * re-renders after every page push. updatePeriodMillis is 0 —
 * no timer wakes the app to re-render data only the page can
 * change (see res/xml/ksri_widget_info.xml and
 * docs/HOME_WIDGET.md for the honest day-rollover limit).
 */
class KsriHomeWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray
    ) {
        val data = KsriWidgetStore.read(context)
        for (id in appWidgetIds) {
            try {
                appWidgetManager.updateAppWidget(id, buildRemoteViews(context, data))
            } catch (e: Exception) {
                Log.w(
                    KsriWidgetStore.TAG,
                    "Widget render failed: " + (e.message ?: "unknown error")
                )
            }
        }
    }

    companion object {

        // Distinct request codes per tap target. Values are
        // arbitrary but must not collide with other Ksri
        // PendingIntents that share the launch-intent component
        // (keep-alive's notifications use 0 and call-derived
        // codes); the per-target data Uri below is a second,
        // independent separator.
        private const val REQUEST_LEARNING = 7100
        private const val REQUEST_SETUP = 7101
        private const val REQUEST_LEARN_BUTTON = 7102
        private const val REQUEST_CONTACT_BASE = 7110

        private val CONTACT_SLOT_IDS = intArrayOf(
            R.id.ksri_widget_contact_1,
            R.id.ksri_widget_contact_2,
            R.id.ksri_widget_contact_3,
            R.id.ksri_widget_contact_4
        )
        private val CONTACT_INITIALS_IDS = intArrayOf(
            R.id.ksri_widget_contact_initials_1,
            R.id.ksri_widget_contact_initials_2,
            R.id.ksri_widget_contact_initials_3,
            R.id.ksri_widget_contact_initials_4
        )
        private val CONTACT_NAME_IDS = intArrayOf(
            R.id.ksri_widget_contact_name_1,
            R.id.ksri_widget_contact_name_2,
            R.id.ksri_widget_contact_name_3,
            R.id.ksri_widget_contact_name_4
        )

        fun buildRemoteViews(
            context: Context,
            data: KsriWidgetStore.WidgetData
        ): RemoteViews {
            val views = RemoteViews(context.packageName, R.layout.ksri_widget_home)
            // One render timestamp for every tap target in this
            // render: re-rendering (which the page does on every
            // app open) rotates it, so the plugin can tell a
            // fresh tap from a replayed launch intent.
            val tapAt = System.currentTimeMillis()

            val learningTap = tapIntent(
                context, REQUEST_LEARNING, "learning",
                action = KsriWidgetStore.ACTION_LEARNING, chatId = null, tapAt = tapAt
            )
            val setupTap = tapIntent(
                context, REQUEST_SETUP, "setup",
                action = KsriWidgetStore.ACTION_SETUP, chatId = null, tapAt = tapAt
            )
            // Explicit Learn button in the header: same learning
            // action as the word tap, distinct PendingIntent so
            // it can never collapse into another target.
            val learnButtonTap = tapIntent(
                context, REQUEST_LEARN_BUTTON, "learn-button",
                action = KsriWidgetStore.ACTION_LEARNING, chatId = null, tapAt = tapAt
            )

            if (!data.hasData) {
                // Never set up (fresh install, or after
                // clearWidgetData): one clear prompt, every tap
                // routes to setup, no contact row at all.
                views.setTextViewText(
                    R.id.ksri_widget_word,
                    context.getString(R.string.ksri_widget_empty_title)
                )
                views.setTextViewText(
                    R.id.ksri_widget_meaning,
                    context.getString(R.string.ksri_widget_empty_body)
                )
                views.setTextViewText(R.id.ksri_widget_streak, "")
                views.setViewVisibility(R.id.ksri_widget_contacts_row, View.GONE)
                views.setViewVisibility(R.id.ksri_widget_contacts_hint, View.GONE)
                setMainTap(views, setupTap)
                // Learn button too: signed out / never set up,
                // setup is the honest destination.
                if (setupTap != null) {
                    views.setOnClickPendingIntent(R.id.ksri_widget_learn, setupTap)
                }
                return views
            }

            views.setTextViewText(
                R.id.ksri_widget_word,
                data.word.ifEmpty {
                    context.getString(R.string.ksri_widget_no_word_title)
                }
            )
            views.setTextViewText(
                R.id.ksri_widget_meaning,
                data.meaning.ifEmpty {
                    context.getString(R.string.ksri_widget_no_word_body)
                }
            )
            views.setTextViewText(
                R.id.ksri_widget_streak,
                when {
                    data.streak <= 0 ->
                        context.getString(R.string.ksri_widget_streak_none)
                    data.streak == 1 ->
                        context.getString(R.string.ksri_widget_streak_one)
                    else -> context.getString(
                        R.string.ksri_widget_streak_days, data.streak
                    )
                }
            )
            setMainTap(views, learningTap)
            if (learnButtonTap != null) {
                views.setOnClickPendingIntent(R.id.ksri_widget_learn, learnButtonTap)
            }

            if (data.contacts.isEmpty()) {
                views.setViewVisibility(R.id.ksri_widget_contacts_row, View.GONE)
                views.setViewVisibility(R.id.ksri_widget_contacts_hint, View.VISIBLE)
                if (setupTap != null) {
                    views.setOnClickPendingIntent(
                        R.id.ksri_widget_contacts_hint, setupTap
                    )
                }
            } else {
                views.setViewVisibility(R.id.ksri_widget_contacts_row, View.VISIBLE)
                views.setViewVisibility(R.id.ksri_widget_contacts_hint, View.GONE)
                for (slot in CONTACT_SLOT_IDS.indices) {
                    val contact = data.contacts.getOrNull(slot)
                    if (contact == null) {
                        views.setViewVisibility(CONTACT_SLOT_IDS[slot], View.GONE)
                        continue
                    }
                    views.setViewVisibility(CONTACT_SLOT_IDS[slot], View.VISIBLE)
                    views.setTextViewText(CONTACT_INITIALS_IDS[slot], contact.initials)
                    views.setTextViewText(CONTACT_NAME_IDS[slot], contact.name)
                    val contactTap = tapIntent(
                        context,
                        REQUEST_CONTACT_BASE + slot,
                        "chat/" + slot,
                        action = null,
                        chatId = contact.chatId,
                        tapAt = tapAt
                    )
                    if (contactTap != null) {
                        views.setOnClickPendingIntent(CONTACT_SLOT_IDS[slot], contactTap)
                    }
                }
            }
            return views
        }

        /** The whole word/streak area shares one tap target; the
            contact slots and hint override it with their own. */
        private fun setMainTap(views: RemoteViews, tap: PendingIntent?) {
            if (tap == null) return
            views.setOnClickPendingIntent(R.id.ksri_widget_root, tap)
            views.setOnClickPendingIntent(R.id.ksri_widget_header, tap)
            views.setOnClickPendingIntent(R.id.ksri_widget_word, tap)
            views.setOnClickPendingIntent(R.id.ksri_widget_meaning, tap)
            views.setOnClickPendingIntent(R.id.ksri_widget_streak, tap)
        }

        /**
         * A tap PendingIntent into Ksri. The base intent is the
         * package launch intent (the keep-alive pattern — no
         * hard-coded generated activity class); the explicit
         * MainActivity fallback only runs if the package somehow
         * has no launch intent, where a dead widget tap would be
         * worse than naming the class the share-target manifest
         * already names. Returns null only if even that fails,
         * leaving the widget visible but untappable rather than
         * crashing the render.
         */
        private fun tapIntent(
            context: Context,
            requestCode: Int,
            target: String,
            action: String?,
            chatId: String?,
            tapAt: Long
        ): PendingIntent? {
            return try {
                val launch = context.packageManager
                    .getLaunchIntentForPackage(context.packageName)
                    ?: Intent().setClassName(
                        context.packageName, "com.hadhvik.ksri.MainActivity"
                    )
                launch.apply {
                    // Identity separator per target (extras are
                    // ignored by PendingIntent equality); the
                    // explicit component means no intent filter
                    // ever has to match this Uri.
                    data = Uri.parse("ksri-widget://$target")
                    addFlags(
                        Intent.FLAG_ACTIVITY_NEW_TASK or
                            Intent.FLAG_ACTIVITY_CLEAR_TOP
                    )
                    if (action != null) {
                        putExtra(KsriWidgetStore.EXTRA_ACTION, action)
                    }
                    if (chatId != null) {
                        putExtra(KsriWidgetStore.EXTRA_CHAT, chatId)
                    }
                    putExtra(KsriWidgetStore.EXTRA_TAP_AT, tapAt)
                }
                PendingIntent.getActivity(
                    context,
                    requestCode,
                    launch,
                    PendingIntent.FLAG_UPDATE_CURRENT or
                        PendingIntent.FLAG_IMMUTABLE
                )
            } catch (e: Exception) {
                Log.w(
                    KsriWidgetStore.TAG,
                    "Could not build widget tap intent: " +
                        (e.message ?: "unknown error")
                )
                null
            }
        }
    }
}
