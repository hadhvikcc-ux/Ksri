# Lazy on-demand modules (caretaker, 2026-12-22/23)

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

Added 2026-12-23, the QR trio:

- `qrcode-gen.js` + `jsqr.js` + `qr-add.js` (~94 KB) — load on
  first QR open (Settings/New chat QR code, group invite QR,
  Scan invite QR) via `ensureQrModules()` in `www/app.js`,
  which loads the three in parallel; `qr-add.js` reads the
  encoder/decoder globals at call time. Shims in `app.js`
  cover `openQrAdd`, `openMyQr`, `openGroupInviteQr` and
  `openQrScanner`; once loaded, `qr-add.js` overwrites those
  globals itself. Invite deep links do not need the trio
  (`joinGroupWithLink` lives in `app.js`), and the
  `ksri://add` payload is only read by the scanner/paste
  flows inside `qr-add.js`. The back-button path already
  guarded `qrStopCamera` with a window check. Share contact
  card preloads the trio alongside `export-contact.js` so
  the card keeps its QR code even when opened before any QR
  screen; if only the QR files fail, the card still opens
  without a code instead of not opening at all.

That is ~224 KB + ~94 KB off startup, on top of the Learning data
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
blank those messages until first open.

Added 2026-12-27 (caretaker): `learning-practice.js`
(~36 KB) — the flashcards/quiz/bookmarks/daily-word engine
now rides along with the learning data in
`ensureLearningData()` (failure-tolerant: the hub still opens
without it, the Practice screen offers Retry, and bookmark /
IELTS add-to-practice taps load-then-apply instead of doing
nothing). The two cold-start readers that kept it eager —
the Learn-button dot and the home-screen widget streak — now
read `ksri_learning_practice_v1` directly via
`practiceStreakSummary()` in `www/app.js`, which mirrors the
engine's `streakInfo` for `current`/`practicedToday` (local
dates, invalid keys ignored, yesterday grace, object- or
array-form `practiceDays`); tests pin the equivalence. The
widget also keeps its last cached word if the engine has not
loaded, instead of blanking. Daily-plan and complete-backup
already read the same key directly, so they are untouched.
Phone proof needed: cold start (Learn dot correct before
opening Learn; widget streak correct), then open Learn →
Flashcards, quiz & streak, bookmark a phrase, and check the
daily-word card shows today's word.

Phone proof needed: cold start to chats; open each of
Scan document, Chat storage, Export chat, Share contact
card and Create video once (brief loading toast, then the
tool works as before); back button from Chat storage.
For the QR trio (build 156): after a cold start, open
Settings → QR code (brief loading toast, then My QR code +
scan/paste work as before), group invite QR, Scan invite
QR, and Share contact card before any QR screen (card must
still show its QR code).

Added 2026-12-23 (improvement sprint): `readiness.js`
(~20 KB, loads on Settings → Family readiness check),
`daily-plan.js` (~28 KB, loads on Learning hub open; the hub
shows a loading card, then re-renders with Today's plan) and
`learning-record.js` (~20 KB, rides along with the learning
data in `ensureLearningData()`, failure-tolerant so the hub
still opens without record panels). ~68 KB more off cold
start. Same sprint: global-search typing is debounced
(140 ms, clearing is immediate) and the archived chat list
is no longer rebuilt while hidden. See
docs/IMPROVEMENT_BACKLOG.md for the ranked queue.

Added 2026-12-28 (caretaker): `auto-backup.js` (~48 KB) and
`reminders.js` (~36 KB) are deferred, not on-demand only —
both must run startup checks, so `scheduleDeferredModules()`
in `www/app.js` loads them just after first render
(`requestIdleCallback`, 2.5 s timeout fallback / 1.2 s timer)
and then runs the exact startup work: reminders
reschedule/consume-pending/check-due plus a chat-list
re-render for folder-chip counts, and the auto-backup
due-check (`maybeAutoBackup('enter')`). Any tap that needs
them sooner loads-then-applies: message-reminder picker and
Settings → Message reminders (shim `openMessageReminders`),
Settings itself (count shows "Loading…" then re-renders),
Chat backup (auto-backup card shows "Loading auto-backup…"
then refreshes only if that screen is still open; a load
failure says so plainly), reminder notification taps, and
unlock/foreground auto-backup checks (shim `maybeAutoBackup`,
overwritten by the module once loaded). ~84 KB off cold-start
parse. Phone proof needed: cold start to chats (folder chips
gain counts within a couple of seconds), long-press a message
→ Remind me, Settings → Message reminders count, Settings →
Chat backup auto-backup card appears.

Added 2026-12-29 (caretaker): `username.js` (~33 KB) and
`call-links.js` (~37 KB) are deferred like auto-backup/reminders
— they idle-load just after first render via
`scheduleDeferredModules()`, so ~70 KB more is off cold-start
parse. Neither renders chat bodies or previews. Display of an
already-claimed @handle does not wait for the module:
`cachedUsernameHandle()` in `www/app.js` reads the
server-confirmed handle cached on the local profile (shape
check only, never a claim check; an explicit other-person
value never falls back to my own handle), and the Settings /
Edit-profile / profile / readiness surfaces use it. Early taps
load-then-apply: Settings → Username and Edit profile
(`openUsernameSettings` shim), Calls → Call link and group
Call link (`openCallLinks` shim), New chat @username search
(never falls through to phone/email search; a load failure
says so in the results box), Share link inside a call-link
call, and both call-link start-race fallbacks
(`startOrJoinCallLink`). The QR trio load also brings
`username.js` (failure-tolerant) so My QR / Share contact card
keep the @handle even before the idle load. Phone proof
needed: cold start to chats; Settings shows your @username;
New chat search `@…`; Calls → Call link opens; group info →
Call link opens.
