# Elder mode (www/elder-mode.js)

One switch for older / low-vision users: extra-large text,
big tap targets, high contrast, a simplified home screen, and
read-aloud for messages. It is a CSS mode over the existing
app, not a separate elder UI — every screen, chat and setting
stays where it was, just bigger and plainer.

## What it changes

- **Text:** 22px base (the app's Font size setting tops out
  at 18px), the `--fs-*` scale bumped, `.small`/`.tiny`
  raised to 18/16px so captions and timestamps stay readable.
  Long labels wrap to two lines; that is intended.
- **Tap targets:** buttons, menu items, settings rows, chat
  rows, chips, icon buttons and inputs get `min-height: 56px`;
  nav pills also `min-width: 56px`. The settings toggle switch
  itself grows.
- **Contrast:** theme variables overridden to near-black on
  white (light) or white on black (`body.dark.elder-mode`),
  muted text and borders strengthened, focus outlines 3px.
  A chat wallpaper/bubble colour the user picked is not
  repainted beyond the text variables.
- **Simplified home:** elements the coordinator tags with
  `data-elder-hide` get `display: none` while the mode is on.
  **Hidden, never removed** — nodes, state and listeners all
  survive toggling, so turning Elder mode off restores the
  exact same screen.
- **Read aloud:** a message can be spoken through the same
  speech path Learning uses (below).

## Persistence

Own localStorage key `ksri_elder_mode_v1` holding
`{enabled: true|false}` — separate from `ksri_v1` like the
sticker store, so toggling never re-serialises every chat.
The key is in `backup-complete.js`'s store list, so the
setting travels in a complete backup; after a restore the
coordinator calls `KsriElderMode.apply()`.

On load in a browser the module applies the persisted setting
immediately (retrying on `DOMContentLoaded` if `<body>` does
not exist yet), so a restart comes up already in Elder mode.
In Node it is inert until called with injected deps.

## API — `window.KsriElderMode` (Node: `require`)

```js
KsriElderMode.isEnabled(deps?)        // -> boolean (corrupt/absent = off)
KsriElderMode.setEnabled(on, deps?)   // persist {enabled} + apply -> boolean
KsriElderMode.toggle(deps?)           // -> boolean
KsriElderMode.apply(deps?)            // toggle body.elder-mode; inject
                                      // the one <style> once -> boolean
KsriElderMode.renderToggle(enabled?)  // settings-row HTML string
KsriElderMode.readAloud(text, deps?)  // -> boolean, honest false
```

`deps.storage` / `deps.document` inject storage/DOM for tests.

`apply()` injects a single `<style id="ksri-elder-mode-style">`
whose rules are all scoped under `body.elder-mode`; turning
the mode off removes only the body class. No app CSS file is
edited. Sizes are absolute px, so the Font size setting
(which sets `documentElement.style.fontSize`) cannot shrink
Elder mode back down.

`renderToggle()` returns a `.settings-row` with the app's
existing `.toggle` switch, `role="switch"`, `aria-checked`,
and `data-action="elder-mode-toggle"` — no inline `onclick`,
matching the global-search module pattern. The coordinator
wires the click (delegated) or its own handler:

```js
// in renderSettings() (app.js), e.g. after the Font size row:
+ (window.KsriElderMode ? window.KsriElderMode.renderToggle() : '')
// handler:
function toggleElderMode() {
  var on = window.KsriElderMode.toggle();
  renderSettings();
  toast(on ? 'Elder mode on — bigger text and buttons'
           : 'Elder mode off');
}
```

## Simplified home — what to tag

Tag non-essential navigation with `data-elder-hide` in
`index.html`; keep Chats, Calls and Settings visible (Settings
is how the mode is turned back off). Suggested first pass on
the `#space-pill` nav: Status, Calendar, Tasks and Learn pills
(`data-tab="status|calendar|tasks"`, `#pill-learn`), plus any
header icon buttons the coordinator judges non-essential.
Nothing is hidden until tagged — the module ships the
mechanism, the coordinator owns the choice, and hidden
features remain fully usable from elsewhere in the app.

## Read aloud

```js
var ok = KsriElderMode.readAloud(messageText, {
  speak: speakLearningText   // app.js: native TTS first,
});                          // WebView second, toast last
if (!ok) toast(KsriElderMode.COPY.noAudio);
```

- `deps.speak` is preferred: `speakLearningText` (app.js)
  already owns the native-TTS-first order — this phone's
  WebView has no usable `speechSynthesis` — and its own
  honest toast when no engine exists. A provided `speak` that
  does not throw / return `false` counts as handed off.
- Without `deps.speak`, `window.speechSynthesis` is tried
  directly (rate 0.9, `en-US` default; `deps.rate`/`deps.lang`
  override). No synth, no utterance constructor, an empty
  voice list, or empty text all return `false` — the module
  never pretends speech happened, and the caller shows the
  toast (`COPY.noAudio`).

Integration point: `openMessageMenu(mid)` in app.js (the
long-press / context-menu message options) — add a
"Read aloud" `menu-item` when the message has text (and
ideally only when Elder mode is on, to keep the menu short
for everyone else):

```js
(m.text && window.KsriElderMode && window.KsriElderMode.isEnabled()
  ? '<button class="menu-item" onclick="readMessageAloud(\'' + mid + '\')">'
    + ic('volume') + ' Read aloud</button>' : '')
// readMessageAloud: look the message up like copyMessage(),
// closeModal(), then KsriElderMode.readAloud(m.text,
//   { speak: speakLearningText }) with the toast on false.
```

Note `speakLearningText` re-renders the Learning hub on
start/end; outside the hub that re-render is harmless but the
coordinator should confirm it does not disturb the open chat
on device, or pass a thinner speak wrapper around
`getLearningTtsPlugin()` if it does.

## Integration checklist (coordinator)

1. Load `elder-mode.js` before `app.js` in `index.html`
   (like `global-search.js`). It self-applies on load.
2. Add `renderToggle()` to `renderSettings()` + the toggle
   handler above.
3. Tag non-essential nav with `data-elder-hide` in
   `index.html` (suggestions above).
4. Add the Read aloud item to `openMessageMenu(mid)`.
5. After a complete-backup restore, call
   `KsriElderMode.apply()` (the setting may have arrived in
   the backup) and re-render settings.

## Limits, stated plainly

- CSS scaling of the existing layout, not a redesigned elder
  UI: dense screens (photo cleanup, storage manager) get
  bigger text and targets but keep their structure.
- Contrast overrides cover the theme variables; images,
  stickers and user wallpapers are unchanged.
- Read aloud depends on a speech engine existing on the
  device; when none does, it says so instead of failing
  silently.
- Elder mode is per-phone (localStorage), not synced to the
  account; it travels only via complete backup.

## Contrast + keyboard (caretaker 2026-12-24)
Elder mode overrides the accent colour for contrast: light
`--green:#8A4A2B` (~6.8:1 on white, was ~3.9:1 for the brand
accent) and dark `--green:#B95A38` (~4.6:1 against both white
button text and the black page). Ratios are asserted in
tests. The settings switch (role="switch") toggles with
Enter/Space as well as tap, with focus restored after the
settings re-render and a visible focus ring.
