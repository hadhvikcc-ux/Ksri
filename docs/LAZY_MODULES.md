# Lazy on-demand modules (caretaker, 2026-12-22)

Four tools that are only used when opened no longer parse on
every cold start:

- `doc-scanner.js` (~97 KB) — loads on Scan document
  (chat menu, Settings, widget/shortcut scan action).
- `storage-manager.js` (~63 KB) — loads on Settings →
  Chat storage.
- `export-contact.js` (~36 KB) — loads on Export chat /
  Share contact card.
- `video-editor.js` (~28 KB) — loads on Create video
  from photos.

That is ~224 KB off startup, on top of the Learning data
(~637 KB), Maths (~341 KB) and dictation lazy loads. The
files ship inside the app, so loading stays fully offline;
first open shows a short "Loading…" toast, and a load
failure says so plainly and can be retried by tapping again
(the cached promise is cleared on failure).

How: `ensureLazyModule(src, globalName)` in `www/app.js`
injects the bundled script once and caches one shared
promise per file. Entry points that already lived in
`app.js` (scanner, video editor) load-then-retry
themselves. Entry names the module itself publishes
(`openStorageManager`, `openExportChat`,
`openShareContactCard`) have shims in `app.js` that
delegate through the module API (`window.KsriStorageManager`
/ `window.KsriExportContact`); once loaded, the module
overwrites those globals with its own functions. The back
button already guarded `storageManagerIsOpen` with a
`typeof` check, so it is safe before the module loads.

Deliberately still eager: modules that render message
bodies or chat-list previews (`expenses.js`,
`group-lists.js`, `channels.js`) — lazy-loading them would
blank those messages until first open. QR add/scan
(`qrcode-gen.js` + `jsqr.js` + `qr-add.js`, ~94 KB) is the
next candidate; it needs the same shim treatment plus a
check of invite deep links.

Phone proof needed: cold start to chats; open each of
Scan document, Chat storage, Export chat, Share contact
card and Create video once (brief loading toast, then the
tool works as before); back button from Chat storage.
