# Home-screen widget

A 4×2 Android home-screen widget: today's daily word + meaning,
the learning streak, and up to four quick-contact buttons
(initials circle + name). Pure native plugin
(`plugins/ksri-widget`), no new permission, no Firestore rules
change, no on-device AI. The page owns the data; the widget only
mirrors and displays it.

## Files

| File | What |
| --- | --- |
| `plugins/ksri-widget/android/src/main/java/com/hadhvik/ksri/widget/KsriWidgetPlugin.kt` | Capacitor plugin `KsriWidget`: page API + widget-tap capture (load/handleOnNewIntent, persisted pending action, dedupe). |
| `plugins/ksri-widget/android/src/main/java/com/hadhvik/ksri/widget/KsriHomeWidgetProvider.kt` | `AppWidgetProvider`: RemoteViews rendering + tap PendingIntents. |
| `plugins/ksri-widget/android/src/main/java/com/hadhvik/ksri/widget/KsriWidgetStore.kt` | SharedPreferences mirror (`ksri_widget`), validation, re-render trigger, placed-widget count. |
| `plugins/ksri-widget/android/src/main/AndroidManifest.xml` | Only the widget receiver (`APPWIDGET_UPDATE` + provider meta-data). No permissions. |
| `plugins/ksri-widget/android/src/main/res/layout/ksri_widget_home.xml` | RemoteViews layout (LinearLayout/TextView only). |
| `plugins/ksri-widget/android/src/main/res/xml/ksri_widget_info.xml` | Widget info: 4×2 target, resize bounds, `updatePeriodMillis=0` (see Update triggers). |
| `plugins/ksri-widget/android/src/main/res/drawable/ksri_widget_*.xml` | Card + contact-circle shape drawables (fixed colours, readable on any wallpaper, light or dark launcher). |
| `plugins/ksri-widget/android/src/main/res/values/ksri_widget_strings.xml` | Label, description, empty-state and streak copy. |
| `plugins/ksri-widget/index.js`, `package.json`, `android/build.gradle`, `README.md` | Package wiring, modelled on `ksri-dialer`. |
| `www/app.js` (coordinator) | Settings UI (choose up to 4 quick contacts), `setWidgetData` pushes, tap routing. Not part of the plugin. |

Every resource name carries the `ksri_widget_` prefix and the
receiver name is distinct
(`com.hadhvik.ksri.widget.KsriHomeWidgetProvider`), so the
manifest merger and resource linker have nothing to clash with
(the builds #125–#127 lesson). The plugin imports no androidx
classes and declares no androidx dependency; `getActivity()` is
not used (the plugin Context is the activity).

## What the widget shows

- Header: `KSRI` left, streak, and an explicit labelled
  **Learn** button chip right (added 2026-12-19 at the user's
  request; a header chip rather than a new row or a second
  widget variant, so the widget keeps its 4×2 height and
  already-placed widgets and chosen contacts are untouched).
  The Learn button opens the Learning hub — the same
  `learning` action as the word tap, with its own
  PendingIntent; in the never-set-up empty state it routes to
  setup like every other tap there. There is also a labelled
  **Learn** button in the app's bottom pill navigation
  (book icon + "Learn", dot badge when today has no recorded
  practice) opening the same hub; the Today entry and Settings
  row remain.
- Daily word (one line, ellipsised) and its meaning (two lines,
  ellipsised).
- Up to four quick contacts: initials circle over a one-line
  name. Unused slots disappear; fewer contacts stretch wider.

### Empty states

| State | Shows | Tap goes to |
| --- | --- | --- |
| Never set up (placed before the first `setWidgetData`, or after `clearWidgetData`) | "Open Ksri to set up your widget" + "Your daily word, streak and quick contacts will appear here." No streak, no contact row. | Setup (`ksri_widget_action=setup`) |
| Data pushed, no contacts chosen | Word, meaning, streak, plus "Add quick contacts in Ksri Settings" hint instead of the contact row. | Word/streak → Learning; hint → setup |
| Data pushed, no word | "Ksri Learning" + "Open Ksri to see today's word." (streak and contacts still show) | Learning |
| Normal | Word, meaning, streak, contacts. | Word/streak → Learning; contact → that chat |

## Tap routing (intent-extras contract)

Taps fire the package launch intent (MainActivity is
`singleTask`: warm tap → `onNewIntent`, cold tap → cold start)
with these extras, which `KsriWidgetPlugin` captures — the page
never reads the intent itself:

| Extra | Values |
| --- | --- |
| `ksri_widget_action` | `learning` (word/streak/header) or `setup` (empty state / contacts hint). Absent on contact taps. |
| `ksri_widget_chat` | `<chatId>` on contact taps only. The page opens that chat ready to call; the widget never places a call. |
| `ksri_widget_tap_at` | Render timestamp (epoch ms) of the tapped widget render. Internal: tap fingerprinting for replay protection. |

PendingIntents are `FLAG_UPDATE_CURRENT | FLAG_IMMUTABLE` with a
distinct request code (7100 learning, 7101 setup, 7110–7113
contact slots) and a distinct data Uri (`ksri-widget://…`) per
target, because PendingIntent identity ignores extras — without
that, the four contact buttons would collapse into one.

The page receives a tap as `{ id, action, chatId, receivedAt }`
with `action` = `"learning" | "setup" | "chat"` (`chatId` only
for `"chat"`):

- **Cold tap** (Ksri was closed): read once on startup via
  `consumePendingWidgetAction()` (consumed by reading;
  `action: null` when there is none).
- **Warm tap** (Ksri already open): `addListener('widgetAction',
  …)`, retained until the first listener attaches.
- A tap can legitimately arrive through both — dedupe by `id`,
  and still call `consumePendingWidgetAction()` after handling
  an event so the pending copy is cleared. An unconsumed tap is
  persisted (survives process death) and expires after 30
  minutes, so a stale tap never navigates unexpectedly.

Duplicate delivery is handled the ksri-share-target way: a cold
tap's launch intent arrives twice (load + BridgeActivity
re-delivery) and activity recreation replays it later. Taps are
fingerprinted (action + chatId + render timestamp); an identical
cold tap within 12 hours of capture is treated as a replay and
ignored, and a warm duplicate within 5 seconds is dropped. Every
`setWidgetData` re-render rotates the render timestamp, so with
the page pushing on every app open (the intended wiring) a
genuine tap always has a fresh fingerprint. Honest trade-off:
force-stop Ksri, tap the same target again within 12 hours
without the page re-rendering in between, and Ksri opens but
does not navigate.

## JS API (coordinator wiring in www/app.js)

```js
const widget = getCapacitorPlugin('KsriWidget'); // null on web/preview

await widget.setWidgetData({
  word: 'Serendipity',
  meaning: 'Finding something good without looking for it.',
  streak: 5,
  contacts: [ // up to 4; order is display order
    { chatId: '…', name: 'Chandu', initials: 'C' },
    { chatId: '…', name: 'Reenuu', initials: 'R' }
  ]
});
// -> { saved: true, contactCount: 2, widgetCount: 1 }

await widget.getWidgetData();
// -> { hasData, word, meaning, streak, contacts, updatedAt, widgetCount }

await widget.clearWidgetData();          // sign-out / reset
// -> { cleared: true, widgetCount: 1 }

await widget.consumePendingWidgetAction(); // once on startup
// -> { id, action: 'learning'|'setup'|'chat'|null, chatId, receivedAt }

widget.addListener('widgetAction', ({ id, action, chatId }) => { … });
```

Native re-validation on every push: word ≤ 80 chars, meaning
≤ 240, name ≤ 40, chatId ≤ 200, initials ≤ 3 (derived from the
name when missing), streak clamped to 0–100000, whitespace
collapsed, contacts without chatId/name dropped, duplicate
chatIds keep the first, at most 4 contacts. `widgetCount` is the
number of placed widgets — Settings copy can say "add the
widget" when it is 0 and "widget is live" when it is not. There
is no API to place a widget programmatically (Android does not
allow it for a normal app); the user adds it from the launcher.

## Update triggers — and the midnight honesty

The widget re-renders when, and only when:

1. The page calls `setWidgetData` / `clearWidgetData`
   (immediate re-render of every placed widget).
2. The system sends `APPWIDGET_UPDATE`: widget placed, resized,
   launcher restarted, phone rebooted.

`updatePeriodMillis` is **0** — no periodic update, no alarm.
That is deliberate: the daily word, streak and contacts are
computed by the page, and the provider has no word list or
streak source of its own, so a timer (Android enforces a
30-minute minimum and batches inexactly) or an alarm could only
wake the app to re-render the identical stored mirror. It would
buy nothing except battery drain and OEM-alarm variance.

The honest cost, which the Settings copy should not hide:
**after midnight the widget still shows yesterday's word (and
streak) until Ksri is next opened** and the page pushes fresh
data. The intended page wiring keeps that window small:

- Push on every app open / sign-in (also rotates the tap
  fingerprint).
- Push when the streak changes (practice completed) and when
  the chosen quick contacts change.
- Push on day change while the app is open (a timer to the next
  midnight, or a check on visibility resume — the daily-word
  notification scheduling already computes day boundaries).
- `clearWidgetData` on sign-out, so a signed-out phone's widget
  returns to the setup prompt instead of showing the previous
  user's word and contacts.

If a true midnight refresh is ever wanted, it needs the page to
pre-push tomorrow's word (an optional `nextWord`/`wordDate`
extension to `setWidgetData`) plus a provider-side date check —
not an alarm. That is a separate decision, not silently bundled
here.

## Setup steps for the user

1. Long-press an empty area of the home screen.
2. Tap **Widgets**.
3. Find **Ksri** in the list (description: "Today's word, your
   learning streak and quick contacts").
4. Long-press the Ksri widget and drag it onto the home screen;
   resize if wanted (designed 4×2, resizable).
5. If it says "Open Ksri to set up your widget", tap it — Ksri
   opens at widget setup. Pick up to four quick contacts in
   Settings; the word and streak fill in automatically.

Exact wording and gestures vary by launcher (OnePlus/OxygenOS,
Pixel, Samsung One UI all differ slightly); the long-press →
Widgets route exists on all of them. Some launchers also offer
the widget through a long-press on the Ksri app icon.

## Limitations

- **Launcher variance is real.** Sizing, cell snapping, picker
  preview (Android 12+ `previewLayout`; older launchers may show
  a generic preview), resize behaviour and refresh timing differ
  by OEM. A few launchers restrict widgets for apps in
  restricted battery modes; the widget then shows its last
  rendered state rather than crashing. Nothing here can force a
  launcher to behave.
- **No midnight refresh** (see above): yesterday's word until
  Ksri is opened.
- **Text only.** RemoteViews with text and XML shapes — no
  contact photos (initials instead), no animations, no
  scrolling meaning (two lines, ellipsised).
- **Contact tap opens the chat; it does not call.** Calling
  stays an explicit in-app tap.
- **Placed widgets cannot be removed by the app** — only by the
  user, from the launcher. `clearWidgetData` only returns them
  to the empty state.
- **Replay-protection trade-off** (see Tap routing): a same-
  target cold tap within 12 hours after a force-stop, with no
  page re-render in between, opens Ksri without navigating.
- The widget shows whatever the page last pushed, including
  after the user is removed from a chat or a contact is renamed,
  until the next push. The page should re-push when chats or
  contact names change, and must tolerate a `chatId` that no
  longer resolves when a tap arrives (open the chat list with a
  toast rather than failing silently).

## Phone proof (still needed)

Nothing here is proven until it runs on the phone. Checklist:

1. Update to the build containing the widget; long-press home
   screen → Widgets → Ksri is listed with its description and
   preview; place it (4×2) and resize it smaller/larger.
2. Before opening Ksri (or after sign-out): widget shows "Open
   Ksri to set up your widget"; tapping it cold-opens Ksri at
   widget setup.
3. Open Ksri, choose quick contacts in Settings: widget fills
   with today's word, meaning, streak and the chosen contacts
   without re-placing it. `widgetCount` in Settings reflects
   placement.
4. Tap the word with Ksri closed → opens at Learning. Tap the
   word with Ksri open in the background → comes forward at
   Learning. Same for the streak.
5. Tap each contact button (closed and warm) → opens that exact
   chat, ready to call, no call placed. Reorder/replace contacts
   in Settings → buttons update and still open the right chats.
6. Remove all quick contacts → hint shows; hint tap opens setup.
   Sign out → widget returns to the setup prompt.
7. Complete practice so the streak changes → widget streak
   updates. Leave the widget overnight without opening Ksri →
   confirm yesterday's word is still shown in the morning (the
   stated limit), then open Ksri → today's word appears.
8. Reboot the phone → widget still renders and taps still route.
   Force-stop Ksri → tap a contact → Ksri cold-opens at that
   chat.
