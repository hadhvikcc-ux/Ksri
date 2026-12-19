# Pinned messages

Up to **3 messages pinned per real chat or group**, WhatsApp-style:
long-press a message → **Pin message** / **Unpin message**, a pinned
banner under the chat header shows the pinned messages, and tapping
one jumps to it. Any member of the chat can pin and unpin (pinning is
not sending, so members of an only-admins-can-message group can pin
too). Pinned messages sync to every member's phone through the chat
document.

## Data model

`chats/{chatId}.pinned` is a list of at most 3 entries:

```text
{ id, by, at, kind }
```

- `id` — the message id.
- `by` — uid of who pinned it (informational; the pinner may later
  leave the group, and unpinning must still work).
- `at` — client milliseconds when it was pinned.
- `kind` — a snapshot of the message kind (`text`, `image`, `video`,
  `voice`, `file`, `poll`, `groupList`, `groupEvent`,
  `expenseSplit`, `live-location`, `sticker`) used only for the
  banner label while the message itself loads.

**No text preview is stored.** The banner resolves the live message —
the loaded copy when it is in the history window, otherwise one
bounded `getChatMessage` read per pin, rechecked after a minute
while the chat stays open — so edits show current text
and a message **deleted for everyone** (or deleted for me) shows
"This pinned message is unavailable" instead of leaking its old text
from a snapshot. Until that read lands the banner shows a generic
"Pinned photo — loading…" label, never guessed content.

Locally the list is `chat.pinnedMessages`; `chat.pinned` remains the
older, unrelated chat-list pin (pin a whole chat to the top).

## Behaviour

- Long-press (or double-tap) a message → Pin/Unpin in the message
  menu. Deleted and view-once messages cannot be pinned; a pinned
  message that is later deleted can still be unpinned from the menu
  or the banner's ✕.
- Pinning a 4th message is refused plainly: "You can pin up to 3
  messages in a chat. Unpin one first."
- The banner shows one row per pin (sender + preview) under the chat
  header; tapping a row reuses `jumpToMessage`, which loads history
  context for an older pin and highlights it. A pushpin mark also
  shows in the pinned bubble's meta line.
- Pin/unpin first re-reads the chat doc (`getChatDoc`) so the new
  list is computed from the freshest server state, then writes
  through the resilient path (15s timeout, one transport retry,
  classified errors with a Details code — see
  docs/CONNECTION_RESILIENCE.md). Local state changes only on the
  server ack. An unconfirmed (timed-out) write says it is saved on
  this phone and may still go through; the chat listener delivers it
  if it lands.
- Two members pinning in the same moment is last-write-wins on the
  list; the fresh read makes that window small, and the loser sees
  the winner's list arrive through the listener. There is no
  transaction here — the same trade-off as reactions/typing on the
  chat doc.

## Rules (firestore.rules)

- `pinnedUpdate()` branch on `chats/{chatId}`: a participant may
  change only `pinned` (+ `updatedAt`), the list is shape-checked
  (max 3 entries, entry keys exactly `{id, by, at, kind}`, id/by
  strings capped at 128, `at` a positive number, `kind` in the
  allowlist, ids unique), and a person blocked by the other DM
  participant cannot pin in that DM.
- Ordinary participant updates (typing, last-message preview) may
  **not** touch `pinned`, so the shape check cannot be bypassed
  through that branch.
- Chat creation may not seed pins (`pinned` absent or `[]`).

## Before the updated rules are published

The live rules (1,243 lines, published 2026-12-19) do not name the
`pinned` field in their ordinary-update branch, so a pin write from
this build **may already succeed** there — client-capped at 3, just
without the server shape check. That is stated, not hidden: nothing
in the UI claims the rules are published. If a pin write is denied
instead (for example a blocked DM), the toast says pinning needs the
updated Firestore rules published first, with the Details code, and
no local pin is faked. Publishing this repo's `firestore.rules`
(one paste, covering pinned messages + call links together) turns on
the server shape check; the client behaviour is identical either way.

## Phone proof steps

After updating to a build with this change (and, for the shape
check, after publishing the updated rules):

1. Open a real DM, long-press a message → **Pin message**. Toast
   "Message pinned", banner appears under the header with the
   message text, pushpin mark in the bubble.
2. On the second phone, open the same chat: the same banner is
   there. Tap it — the chat jumps to and highlights the message.
3. Pin two more (3 total), then try a 4th: refused with the
   up-to-3 message, nothing changes.
4. Pin a message older than the loaded history (scroll far back
   first, or pin, then send 100+ messages): reopening the chat
   shows the banner preview after a moment, and tapping it loads
   the context and highlights the message.
5. Delete a pinned message for everyone: both phones' banners show
   "This pinned message is unavailable", never the old text.
   Unpin it from the banner ✕.
6. In a group, have another member pin and unpin: your banner
   updates live without reopening the chat.
