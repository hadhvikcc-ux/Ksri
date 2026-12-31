# Learning batch 7 + render coalescing + profile listener scoping

Built 2026-12-31 (hadhvik chose recommendations 1, 2 and 3 only;
Channels/Status listener deferral was not built). No Firestore
rules change, no native change, no new permission.

## Learning update batch 7 (`content/learning-updates.json`)

Version **6 → 7**, `updated` 2026-12-31. Appended **78 authored
items** in the same composition as batches 2–6:

- 12 phrases, 12 idioms, 12 words, 12 expressions
  (`title` + `meaning` + `example`, no `source` label — authored
  reference material, levels approximate)
- 15 Telugu practice words, 15 Hindi practice words
  (`letter` + `name: "Practice word"` + `roman` + `hint` +
  `example`, example = syllable breakdown). Telugu and Hindi
  cover the same 15 everyday meanings (library, office, bank,
  park, beach, island, desert, snow, thunder, lightning,
  rainbow, shadow, festival, wedding, birthday).

File totals are now 82 in each English list and 105 Telugu /
105 Hindi — **538 items** in total (was 460).

Duplicate-freedom is checked mechanically in the batch-7 test
(normalised, token-sequence containment either direction,
single-word token check) against the bundled lists, Vocabulary
Upgrade ladders, course item terms and batches 1–6, plus
internally within batch 7; script words are checked against
bundled levels and batches 1–6. Four first-draft candidates
collided by containment and were replaced before merging.

Merge behaviour (real `learningMergeUpdates` from `www/app.js`):

- Phone that already fetched batches 1–6 (460 items, version 6):
  tapping Update adds exactly **78** ("Added 78 new items to
  your lists."), stored version rises to 7; a repeat tap adds 0
  ("Already up to date — no new items.").
- Fresh phone: adds all **538**, stored version 7; repeat adds 0.

Pushing `content/learning-updates.json` makes batch 7 fetchable
via the Update button immediately, before the app update lands —
same as earlier batches.

## Chat-list render coalescing (`www/app.js`)

- Async sources (profile updates, chat-list snapshots, message
  snapshots, the one-time profile fallback) now call
  `scheduleRenderChats()`, which collapses a burst into one
  render on the next animation frame (`setTimeout` fallback).
  Direct user actions still call `renderChats()` synchronously.
- Signature-skip unchanged rows: `chatRowCached` keys each row
  by a signature of everything the row can display (name, colour,
  photo hash, pin/lock, unread, mute, draft, online, blocked,
  last-message fields, displayed time). Unchanged rows reuse
  their HTML; an unchanged whole list (and locked/archived
  sections) skips the `innerHTML` assignment entirely.
- Hidden Chats tab updates only the unread badge (plus the
  signature-deduped shortcuts); rows, folder chips and Today are
  not built. Switching back to Chats renders fully, so order,
  unread counts and presence are correct on return.
- Each chat's last message is precomputed once per render
  instead of being rescanned in every sort comparison and row.

No behaviour change: same order (pinned, then last-message
time), same previews/ticks/badges, same folder/search filtering.

## Profile listener scoping (`www/app.js`)

- 1:1 contacts stay subscribed all session — chat-list
  name/photo, online dot, header last-seen and statuses read
  them, unchanged.
- Group members are subscribed only while that group chat or
  its info modal is open (`syncProfileScope` on open, leave,
  info open and modal close), and unsubscribed on leave. A uid
  who is also a 1:1 contact keeps the 1:1 subscription.
- A group notification no longer subscribes an unknown sender;
  the cached name or `groupPeerName` is used, never a raw uid.
- Cached profiles stay in `realUserCache`, so sender names
  still resolve after leaving. Reopening re-subscribes and the
  listener fires immediately with the current profile, so a
  rename/photo made meanwhile lands on open; a rename while the
  group is open still updates sender names live.

## Phone proof steps

1. Learning hub → **Update** on a batch-6 phone: "Added 78 new
   items to your lists." Tap again: "Already up to date — no
   new items." New items appear under "New from updates" /
   "More Practice".
2. Chats: order, unread badges, online dots and previews look
   as before; new messages move chats to the top; switching to
   another tab and back shows the current list and badge.
3. Open a group: member names/photos show in messages and
   Group info; a member renaming themselves while it is open
   updates live. Leave and reopen: names still correct.
4. 1:1 chat header still shows name, photo and online/last
   seen; calls still ring and connect as before.
