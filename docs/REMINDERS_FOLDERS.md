# Message reminders & smart folders

Two features, one module: `www/reminders.js` (`window.KsriReminders`,
loaded before `app.js`). No Firestore change, no rules change, no new
plugin — reminders are local to this phone, folders are a view over
chats already on this phone.

## Message reminders

Long-press a message → **Remind me** →

- **In 1 hour**
- **Tomorrow morning (9:00 AM)** — 9:00 AM local time on the next
  calendar day, whatever the current time is
- **Custom date & time** — a `datetime-local` picker; a past time is
  refused plainly and nothing is set

One reminder per message (picking a new time replaces the old one,
same notification id), at most **50** at once; the 51st is refused
with a pointer to the list. The list lives in
**Settings → Message reminders** (also reachable from the picker):
preview, sender/chat, when, **Open** (jumps to the message; opening
early keeps the reminder set) and **Cancel**. A due reminder opened
from the notification or the list is consumed.

### How it fires

- A **local notification** (`@capacitor/local-notifications`), the
  scheduled-call / group-event pattern. No FCM, no server, nobody
  else is notified. Notification ids are in the **770000 band**
  (770000–778999; cleanup 730001, call reminders 740000+, daily word
  750000+, group events 760000+), one fixed id per reminder.
- Entries persist in `localStorage` under `ksri_message_reminders_v1`
  and are **rescheduled on every app entry**, so they survive restart
  and reboot. Rescheduling also refreshes the privacy wording below.
  Legacy in-app message reminders (old `state.reminders` entries) are
  migrated into the store on entry. Due entries are kept for a week,
  then swept.
- **Force-stop:** if Ksri is force-stopped, Android will not deliver
  the notification until Ksri is opened again; it then shows as due
  in the list. The picker and list say this. Battery optimisation may
  delay delivery a little.
- **No plugin (web/preview) or permission denied:** the reminder is
  still stored and fires **in-app** (toast + due in the list) when
  Ksri is open. The confirmation toast says which will happen — it
  never promises a notification that cannot arrive. An explicit
  reminder fires even if *Message notifications* is off in Settings;
  the user asked for this one by name.

### Privacy

Ksri has no notification-content setting, so the rule is: sender/chat
+ message preview are shown **unless the App Lock is on or that chat
is locked**, in which case the notification is generic
("You have a message reminder in Ksri"). The body is recomputed on
app entry and whenever the App Lock or a chat lock is toggled, so
turning a lock on hides previews from then on.

### Tap routing

`extra.kind = 'message-reminder'`. A tap that cold-starts the app
before sign-in finishes, or lands while the App Lock (or that chat's
lock) is up, is **stashed and replayed after unlock** — never
navigated behind a lock (the widget-tap pattern). A live message
jumps via the existing `jumpToMessage` (history paging + highlight).
Honest fallbacks:

- Message deleted (for everyone, seen on tap): lands in the chat,
  toast says the message was deleted.
- Message no longer available / not loadable: lands in the chat,
  toast says so.
- Chat gone: reminder cleared, toast says the chat is no longer on
  this phone.
- Deleting a message **on this phone** (for me or for everyone)
  cancels its reminder immediately. A remote delete-for-everyone is
  only detected on tap (above) — the already-scheduled notification
  still carries its preview snapshot unless a lock hides it.

## Smart folders

The chat-list chips — **All / Unread / Personal / Work / Groups** —
now carry **real counts** (chats per folder), and the selected chip
is restored after restart (selection persists in `state.folder`; the
active chip is re-synced on every render, which also fixes the old
"All looks selected after restart" mismatch). An unknown saved
folder falls back to All.

Interaction rules:

- **Archived** chats never enter a folder or its count — an archived
  unread chat does not resurrect into Unread. The Archived section
  below the list is separate and unfiltered by folder or search, as
  before.
- **Search** narrows within the selected folder; counts themselves
  ignore the search text (they are folder sizes).
- **Locked** chats do not count while locked chats are hidden (the
  Locked chats row carries its own count — chips must not leak what
  is behind the PIN). Unlocked, they count and list normally; while
  hidden, the collapsed Locked row still reflects the folder/search.
- **Real mode:** only real chats (plus Notes to Self and restored
  backup copies) count or list, as before.
- **Unread** counts chats with unread messages, including
  mark-as-unread chats. Counts are chats, not messages, consistently
  across chips.
- Empty states are per folder ("No unread chats — you are all caught
  up.") and per search ("No chats match "x" in Work. Archived chats
  are below, unfiltered.").
- **No Favourites chip:** Ksri has no chat-favourite concept — pinned
  is pinning and starred is per-message. Relabelling either as
  Favourites would be a fake feature, so it is skipped.

## Phone proof still needed

- Set a 1-hour (or custom near-term) reminder, background Ksri, and
  confirm the notification arrives with sender + preview, and that
  tapping it jumps to the message highlighted.
- With App Lock on: confirm the notification is generic, and the tap
  asks for the PIN first, then lands on the message.
- Force-stop Ksri before a reminder is due: confirm nothing arrives
  while force-stopped, and it shows as due after reopening.
- Chip counts against the real chat list (archived unread excluded,
  locked excluded while hidden), and the selected chip surviving an
  app restart.
