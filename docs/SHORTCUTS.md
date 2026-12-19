# App shortcuts & direct share

Long-press the Ksri icon and Android can offer shortcuts straight
into the app; share from another app and your recent chats can
appear in the share sheet. This is the `ksri-shortcuts` plugin
plus the page wiring in `www/app.js`. The existing Share-to-Ksri
flow (`ksri-share-target`) is untouched — direct share routes
into its picker, preselected.

## What the user sees

**Long-press the Ksri icon:**

- **Learn** — opens the Learning hub. *(Static shortcut.)*
- **Family call** — opens the Family group ready to call (tap
  the phone/video icon; nothing dials by itself). If there is no
  Family group, the most recent group is used and the label says
  so honestly, e.g. "Office call". If there is no group at all,
  no call shortcut is published. *(Dynamic shortcut.)*
- **Scan document** — opens the document scanner. *(Static.)*

**Share from another app:** up to **4** chats — the Family group
first, then the most recent chats — appear as direct-share
targets (initials disc + chat name). Tapping one opens Ksri's
existing share picker with that chat highlighted and first.
**Nothing is sent until the user taps the chat** (and then the
usual composer/Send step still applies). Cancelling behaves
exactly like cancelling a plain Ksri share.

**Settings → App shortcuts & direct share** explains all of this
and has the privacy switch (below).

## Privacy

Chat names on the long-press menu and in the share sheet are
visible to anyone holding the phone, even before Ksri is
unlocked — that is how Android shortcuts work, and the Settings
screen says so plainly.

- **Show chat names** (default on): turning it off withdraws
  every direct-share target immediately and makes the call
  shortcut generic ("Group call"). Learn and Scan document name
  no chat and stay either way. The off state is enforced in the
  native plugin as well as the page, so a page bug cannot leak a
  name. Pinned copies of withdrawn shortcuts are disabled (the
  icon stays until the user removes it, but tapping it explains
  instead of opening the chat).
- **Locked, archived, restored (read-only backup) and blocked
  chats are never published**, whatever the setting.
- **Sign-out clears** every dynamic shortcut and the
  shortcut→chat map. Static Learn/Scan remain.
- Shortcut ids never contain a chat id (they are a hash prefix);
  the id→chat map lives in the app's private storage.
- Sharing shortcuts are **not** long-lived/conversation
  shortcuts: a long-lived shortcut survives removal as a cached
  target, which would fight the privacy switch and sign-out.
  Removing them here removes them.
- On Android 12+ the share targets are excluded from the
  launcher surface, so chat names appear in the share sheet
  only, not duplicated into the long-press menu. On older
  Android they may also appear on long-press.

## App lock

Shortcut taps never navigate behind the app lock: the tap is
stashed and replayed after unlock (same pattern as widget taps,
dedupe mark after the lock check). A tap before sign-in is
stashed and replayed on entering the app. A direct-share tap
opens the share picker preselected; with the lock on, the lock
overlay covers it until unlock, exactly like a plain share.

## How it works

Android only reads shortcut definitions from an
`android.app.shortcuts` meta-data element on the MAIN/LAUNCHER
activity, so the plugin's library manifest merges that one
meta-data child onto `MainActivity` (the same merge shape
`ksri-pip` uses) — no MainActivity attribute is re-declared, no
new component, no permission. `res/xml/ksri_shortcuts.xml`
declares the two static shortcuts (each with its own intent
action, so routing does not depend on intent extras surviving
the launcher) and the `share-target` declaration (category
`com.hadhvik.ksri.category.SHARE_TARGET`, MIME list mirroring
the share alias) that makes direct-share targets possible.

The page publishes the dynamic set (group call + up to 4 share
targets) with `publishShortcuts(...)` on app open, on
foreground, and whenever chat activity changes the set
(signature-deduped) — **no background polling**, so after a
rename or a new most-recent chat the sheet catches up the next
time Ksri is opened or used. Publishing is an atomic
`setDynamicShortcuts` replace (rank-ordered; stale chats
disappear) rather than one `pushDynamicShortcut` per chat,
because push evicts the oldest shortcut at the per-activity
cap and cannot remove chats that fell out of the set.

**The cap is real:** `getMaxShortcutCountPerActivity()` counts
static + dynamic together and is often 4–5. Publish tries the
full set first (launcher-excluded sharing shortcuts may not
count on newer Android); if the system refuses, it retries
dropping share targets from the end (least recent first),
keeping the group call, and reports how many actually landed.
Settings shows this phone's cap and how many chats are
currently in the sheet. Rate-limited publishes report honestly
and retry on the next app open / chat change.

A direct-share tap delivers one SEND intent carrying
`EXTRA_SHORTCUT_ID`: `ksri-share-target` captures the content
exactly as for a plain share, `ksri-shortcuts` stashes the
preselected chat, and the page joins them in the picker. The
preselection only applies to a share captured at about the same
time (both plugins capture the same intent), so a stale stash
can never preselect a later, unrelated share; it also expires
after 30 minutes. Whichever plugin reaches the page first, the
picker ends up preselected (a late preselection re-renders the
open picker, keeping any caption typed).

Duplicate delivery (cold-start double delivery, activity
recreation replaying the launch intent, warm re-delivery) is
deduped like the widget's, with one deliberate difference: the
cold-replay tombstone is **2 minutes**, not 12 hours, because a
static Learn intent is identical on every tap and a long
tombstone would eat genuine repeat taps. The trade-off: a
recreation replay more than 2 minutes after a tap navigates
again (Learn / Scan / opening a chat are harmless to repeat),
and force-stopping Ksri and re-tapping the same shortcut within
2 minutes opens Ksri without navigating.

## Honest limits

- Launchers that do not support app shortcuts, and share sheets
  that do not surface direct-share targets, simply show nothing
  extra; in-app behaviour is unchanged.
- How many share targets actually land depends on the phone's
  shortcut cap (see above) — 4 is the ceiling we ask for, not a
  promise. The share sheet also ranks targets itself, so order
  there is Android's, not ours.
- Targets refresh on app open / chat activity only. A chat that
  becomes most-recent while Ksri is closed appears after Ksri is
  next opened.
- A pinned chat shortcut whose chat was hidden/removed is
  disabled with an explanation; only the user can delete the
  pinned icon. Re-publishing the same chat should re-enable it —
  unproven until tried on the phone.
- Unproven until it runs on the phone (CI is the end-to-end
  build proof).

## Phone proof checklist

1. Install the build, open Ksri once (publishes the set), then
   long-press the Ksri icon on the OnePlus launcher: **Learn**,
   **Family call** (or the honest group label) and **Scan
   document** appear; each opens the right place. Repeat with
   Ksri already open in the background, and again after
   swiping Ksri away (cold start).
2. With the app lock on: long-press → Learn. The lock must come
   first; after unlocking, the Learning hub opens. Same for
   Family call (group opens, ready to call, no auto-dial).
3. Share a photo from Gallery: recent chats (Family first)
   appear as direct-share targets. Tap one: the share picker
   opens with that chat highlighted and first; tap it, send,
   and the photo arrives. Share again via plain **Ksri**: no
   chat is preselected.
4. Settings → App shortcuts & direct share: turn **Show chat
   names** off. Share sheet targets disappear, long-press shows
   "Group call" (no group name), Learn/Scan remain. Turn it
   back on: targets return.
5. Lock a chat that was a share target, reopen Ksri, share
   again: the locked chat is gone from the sheet.
6. Sign out: long-press shows only Learn/Scan; no chat targets
   in the share sheet.
