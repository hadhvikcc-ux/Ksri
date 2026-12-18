# ksri-widget — home-screen widget

Android home-screen widget showing **today's daily word +
meaning**, the **learning streak**, and up to **four
quick-contact buttons** (initials circle + name). Design,
setup steps, update honesty and phone-proof checklist:
`docs/HOME_WIDGET.md`.

## How it works

1. The page pushes the full widget state with
   `setWidgetData(...)` (on app open, on day change while
   open, and whenever the streak or chosen contacts change).
   The plugin validates it, mirrors it into SharedPreferences
   (`ksri_widget`), and re-renders every placed widget.
2. `KsriHomeWidgetProvider` renders RemoteViews (text + XML
   shape drawables, no bitmaps) from that mirror only — no
   network, no Firestore, no word list — so the widget works
   with the app process dead and can never show data the page
   did not push.
3. Taps open Ksri (package launch intent; MainActivity is
   singleTask, so warm taps arrive as `onNewIntent`, cold taps
   cold-start it) with extras the plugin captures for the
   page:
   - word / streak / header → `ksri_widget_action=learning`
   - contact button → `ksri_widget_chat=<chatId>` (the page
     opens that chat ready to call — the widget never places
     a call itself)
   - empty state / "add contacts" hint →
     `ksri_widget_action=setup`
   - every tap also carries `ksri_widget_tap_at=<render time>`
     (tap fingerprinting; see the plugin class doc).

   PendingIntents are `FLAG_IMMUTABLE` with a distinct request
   code and data Uri per tap target, so the four contact slots
   cannot collapse into one another (PendingIntent identity
   ignores extras).

There is **no periodic update** (`updatePeriodMillis=0`): the
data is computed by the page, so a timer could only re-render
the same mirror while waking the app. After midnight the
widget shows yesterday's word until Ksri is next opened —
stated honestly in `docs/HOME_WIDGET.md`.

## JS API (www/app.js)

- `getCapacitorPlugin('KsriWidget')` — plugin presence (never
  user-agent sniffing); absent on web/preview.
- `setWidgetData({ word, meaning, streak, contacts })` →
  `{ saved, contactCount, widgetCount }`. `contacts` is up to
  four `{ chatId, name, initials }`; entries without a chatId
  or name are dropped natively, initials are derived from the
  name when missing, lengths are capped. `widgetCount` is how
  many widgets are placed (0 = not added yet).
- `getWidgetData()` → `{ hasData, word, meaning, streak,
  contacts, updatedAt, widgetCount }` — exactly what the
  widget currently shows.
- `clearWidgetData()` → `{ cleared, widgetCount }` — forget
  the mirror, re-render to the empty state (sign-out/reset).
  Placed widgets are not removed; only the user can do that.
- `consumePendingWidgetAction()` → `{ id, action, chatId,
  receivedAt }` — the one unconsumed widget tap, consumed by
  reading; `action` is `"learning" | "setup" | "chat"`
  (`chatId` only for `"chat"`), or `null` when there is none.
  Call once on startup.
- `addListener('widgetAction', ...)` — warm taps, same
  payload, retained until the first listener attaches. Dedupe
  by `id` against the startup consume, and still call
  `consumePendingWidgetAction()` after handling an event so
  the pending copy is cleared.

Empty states: before the first push (or after a clear) the
widget reads "Open Ksri to set up your widget" and every tap
routes to setup; with data but no contacts it shows the word
and streak plus an "Add quick contacts in Ksri Settings"
hint (setup tap); with data but no word it shows "Ksri
Learning / Open Ksri to see today's word." (Learning tap).

## Native side

- `KsriWidgetPlugin.kt` — page API + tap capture
  (load/handleOnNewIntent, persisted pending action,
  duplicate-delivery dedupe — the ksri-share-target pattern).
  No androidx imports, so no androidx dependency is declared;
  `getActivity()` is deliberately not used (its
  AppCompatActivity return type is not on this module's
  compile classpath) — the plugin Context is the activity.
- `KsriHomeWidgetProvider.kt` — AppWidgetProvider +
  RemoteViews rendering and tap PendingIntents.
- `KsriWidgetStore.kt` — SharedPreferences mirror,
  validation, re-render trigger.
- `AndroidManifest.xml` — only the widget receiver
  (`com.hadhvik.ksri.widget.KsriHomeWidgetProvider`, exported,
  `APPWIDGET_UPDATE` + `android.appwidget.provider`
  meta-data). No permissions, no other components, so nothing
  for the manifest merger to clash with; no workflow change
  is needed (the workflow already triggers on `plugins/**`).
- `res/` — layout, widget-info XML, shape drawables, strings;
  every resource name carries the `ksri_widget_` prefix.

## Honest limits

- Unproven until a widget is placed and tapped on the phone:
  picker presence, sizing/resizing on the actual launcher,
  cold and warm tap routing, empty states. CI is the
  end-to-end compile proof; Kotlin is compile-checked
  standalone and the manifest merger is run locally before
  pushing.
- No midnight refresh: yesterday's word stays until Ksri is
  opened and the page pushes (see above). No alarm is set —
  an alarm could not fetch today's word anyway, since the
  word list lives in the page.
- Launcher variance is real: some OEM launchers size,
  preview or refresh widgets differently, and a few restrict
  widgets for apps in restricted battery modes. The widget
  degrades to its last rendered state, never to a crash.
- Force-stop Ksri and tap the same widget target again within
  12 hours without the page re-rendering in between, and Ksri
  opens but does not navigate (replay protection; the page
  pushing on every open makes this invisible in normal use).
