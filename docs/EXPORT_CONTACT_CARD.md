# Export chat + share contact card

Client-only (`www/export-contact.js`, loaded before `app.js`).
No Firestore rules change, no new permission, no native change.

## Export chat

Entry points: chat menu (⋮ in a chat) → **Export chat**, and
Contact/Group info → **Export chat**. Restored backup copies can
be exported too (menu only).

- A **plain-text warning dialog** comes first: the file is not
  encrypted and anyone who gets it can read the whole chat. The
  dialog also states the scope and that media is not included.
- Delivery: Android share sheet (**Share file…**), save to
  **Documents/Ksri** (with an honest share-sheet fallback if
  scoped storage refuses Documents), or a browser download on web.
  File name: `ksri-chat-<name>-YYYYMMDD-HHMM.txt`.
- Format: header (chat name, exported time, message count,
  **scope**, plain-text notice), then chronological lines
  `[YYYY-MM-DD HH:MM] Sender: body` in local time.
- Media is never embedded: `[Photo]`, `[Video: name]`,
  `[Voice message 0:42]`, `[File: name]`, `[Sticker]`,
  `[View-once media — not included]` (no caption), polls with
  options/votes, shared lists, events, expense splits and live
  location as readable placeholders. Captions are kept where
  they exist.
- Messages **deleted for everyone** and **deleted for me** are
  left out entirely — export never resurrects deleted text.

### History scope (honest)

- Real chat (DM or group): Ksri pages backwards through
  Firestore history with the existing `loadOlderMessages` cursor
  (500 messages a page), merged with what is already loaded on
  this phone (covers just-sent messages), up to the **newest
  5,000 messages**. Progress shows in the dialog.
- If the chat is longer than 5,000, the file header says it
  holds the newest 5,000 and older messages are not included.
- If fetching older history fails (offline/wedged connection),
  the export still happens with what this phone has, and the
  header says fetching failed and older messages may be missing.
  It never claims completeness it did not achieve.
- Local chats (Notes to Self, restored copies): the messages on
  this phone; the header says so.

## Share contact card

Entry points: chat menu → **Share contact card** (pick a person,
your own card first), and Contact/Group info → **Share contact
card**. The card preview shows name, @username when one exists,
and the QR code, with **Send to <chat>** and **Share via…**.

- Card contents: **name + @username (only if claimed) + QR**.
  The QR is the existing `ksri://add/v1/<uid>?n=…[&u=…]` payload
  built by `www/qr-add.js` (`buildAddPayload`) and drawn with
  the existing encoder (`www/qrcode-gen.js`). **No phone number
  or email is ever included**, and the username line is omitted
  entirely when the person has no username — nothing is invented.
- Sending into a chat uses the ordinary message path: an image
  message (QR PNG, 512px) whose caption is the readable card
  text including the paste-able `ksri://add/…` code. Older
  builds see a photo with a caption; no rules change needed.
  Blocked / only-admins chats are refused by the same
  `guardCanSend` check as every other send.
- If the QR image cannot be drawn on this device, the card is
  sent as text only and the caption says the QR image could not
  be created and to paste the code instead — never a fake QR.
- **Share via…** uses the Android share sheet with the QR PNG
  file + card text (text only if the PNG cannot be made), the
  web share sheet, or clipboard copy as the last fallback.
- The picker lists people from the same `listUsers(30)` source
  as the group/member pickers; in a DM the partner is always
  offerable even past that cap. A restored copy cannot send
  cards (read-only, stated plainly).

## Phone proof steps

1. Open a real DM → ⋮ → **Export chat**: the plain-text warning
   and scope text show. **Share file…** → save it somewhere;
   open the `.txt`: header with scope, chronological
   `[date time] Name: message` lines, photos as `[Photo]`.
2. Export a long group (or scroll history first): the progress
   count rises past the loaded window; the header scope matches
   what happened. Repeat in aeroplane mode: the file still
   exports what is loaded and the header says fetching failed.
3. Delete a message for everyone, export again: its text is
   nowhere in the file.
4. In a chat → ⋮ → **Share contact card** → pick a person with
   a username: preview shows name, @username and QR. **Send**:
   the other phone sees the QR image + caption; scanning it (or
   pasting the code via QR code → Paste a code) opens the
   add-contact confirm for that person.
5. Pick a person **without** a username: no @ line anywhere —
   preview, caption or payload.
6. **Share via…** from the preview: the Android share sheet
   offers the QR image + text to other apps.
