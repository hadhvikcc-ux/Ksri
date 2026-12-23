# Outbox (www/outbox.js)

A per-message **send ledger**: what Ksri has tried to send that is
not yet confirmed sent, grouped by chat, with Retry / Edit /
Discard. Pure ledger + HTML-string render; it sends nothing
itself and reads no app state, no Firestore and no DOM.

## Why / what existed before (audit, 2026-12-21)

- The only "waiting" signal was the aggregate pending-writes
  count from `www/firebase.js`
  (`KsriFirebase.connectionState().pendingWrites`, rendered by
  `www/connection.js` as "N changes waiting"). It counts every
  queued Firestore write — messages, edits, reactions, receipts —
  as one number. It cannot say which message is stuck, in which
  chat, or since when.
- Send paths in `app.js` call
  `KsriFirebase.sendChatMessage(chatId, text, extra)` and toast on
  rejection (`sendMessage`, `sendPhoto`, `sendSticker`,
  `sendFileMessage`, `finishVoiceNote`, poll/forward/location
  sends, …). After the toast, a failed message left no durable,
  inspectable record on the phone.
- `sendChatMessage` already supports a caller-pinned id:
  `extra.clientMessageId` (must match
  `/^[A-Za-z0-9_-]{8,128}$/`; `uid()` in app.js qualifies). A
  resend reusing the same id is idempotent — the resilient-write
  layer checks `alreadyLanded` instead of duplicating. The Outbox
  stores that id as `clientMsgId` so Retry can reuse it.
- Direct (P2P) file transfers are session-only state in `app.js`
  (`p2pTransfers`, transferId → `{chatId, peerName, role,
  meta:{fileName, fileSize}, sentBytes, received, ended}`).
  `render()` can display them; it does not track them.

## Honest scope

Shown in the UI (`COPY.scope`, rendered by `render()`):

> Messages recorded here that have not been confirmed sent yet.
> Sends from before the Outbox existed, and other queued changes
> (edits, reactions, receipts), are not listed one by one.

That is literally true: the ledger knows only what `record()` was
told. The legacy aggregate count is therefore shown **separately**
(`deps.pendingCount`, `COPY.pendingNote`): it may already include
items listed above, so the two numbers must never be added
together or merged into one total.

## API — `window.KsriOutbox` (Node: `require`)

```js
var id = KsriOutbox.record({ chatId, chatName, kind, textPreview, clientMsgId });
KsriOutbox.markSent(idOrClientMsgId);   // confirmed -> leaves the ledger
KsriOutbox.markFailed(id, errorCode);   // id or clientMsgId; code shown verbatim
KsriOutbox.markRetrying(id);            // Retry tapped: queued, attempts + 1
KsriOutbox.list();                      // copies, oldest first
KsriOutbox.discard(id);                 // remove the record only (see Limits)
var data = KsriOutbox.retryData(id);    // copy for resend/edit, or null
KsriOutbox.counts();                    // {queued, failed, total}
KsriOutbox.render(deps);                // HTML string (below)
```

Entry shape (what `list()` / `retryData()` return):

```js
{
  id,            // ledger id ('ob_…'), stable across retries
  chatId, chatName,
  kind,          // 'text'|'photo'|'voice'|'file'|'video'|'sticker'|'poll'|…
  textPreview,   // max 200 chars; for text this is the message text (truncated)
  clientMsgId,   // caller-pinned message id, '' if none was given
  status,        // 'queued' | 'failed'
  errorCode,     // '' unless failed, e.g. 'permission-denied'
  attempts,      // 1 for the first try
  createdAt, updatedAt  // ms
}
```

Semantics worth knowing:

- **Never throws.** Every public function catches internally and
  returns a neutral value (`null` / `false` / `[]`). Corrupt
  storage, a full quota or private-mode `localStorage` can lose
  ledger records; it can never break sending. If persistence
  fails, the ledger keeps working in memory for the session.
- **Persistence**: `localStorage` key `ksri_outbox_v1`, JSON
  array, **cap 200**. At the cap, oldest **failed** entries drop
  first, then oldest queued. A dropped entry loses only its
  record — a write Firestore already queued still syncs.
- **`record()` is idempotent per `clientMsgId`**: recording the
  same `clientMsgId` again refreshes the existing entry back to
  `queued` (attempts + 1 if it had failed) and returns the same
  ledger id. No duplicates from a double-tap or a retry that
  re-records.
- **`markSent()` removes the entry.** The Outbox lists only what
  still needs attention; there is no "sent history" here.
- **`retryData()` is a pure read** — it changes nothing. Pair it
  with `markRetrying(id)` when the resend actually starts.
- **Only a preview is stored** (≤200 chars, whitespace-collapsed),
  plus chat id/name, kind, timestamps and the client message id.
  Never media data URLs or file bytes. A preview is still message
  text on the phone — see Privacy below.
- Pure helpers exported for tests: `_ageLabel(createdAtMs, nowMs?)`
  (`just now` / `5m ago` / `2h ago` / `3d ago` / `2mo ago` /
  `1y ago`, `''` for unusable input, future = `just now`) and
  `_groupByChat(entries)` →
  `[{chatId, chatName, entries, queued, failed, oldestAt, newestAt}]`
  (entries oldest-first inside a group; groups with failures
  first, then newest activity). Also `kindLabel`, `COPY`,
  `STORE_KEY`, `MAX_ENTRIES`, and the test seams
  `_setStorageForTest(storageOrNull)` / `_resetForTest()`.

## Render (HTML string, existing CSS classes)

```js
element.innerHTML = KsriOutbox.render({
  pendingCount: KsriFirebase.connectionState().pendingWrites,
  transfers: p2pTransfers        // optional; omit to hide the section
  // entries: [...],             // optional override (tests)
  // now: Date.now()             // optional clock override (tests)
});
```

- Queued/failed entries grouped per chat (chat name + "N queued ·
  M failed"), each with preview, kind, status, age, attempt count
  when > 1, and the error code when failed.
- Buttons are `data-action` only, no inline `onclick`:
  `outbox-retry` / `outbox-edit` / `outbox-discard`, each with
  `data-outbox-id`, `data-chat-id` and (when known)
  `data-client-msg-id`. **Edit is rendered for text entries
  only** — a photo/voice/file preview is a label, not editable
  content.
- **P2P section** appears only when `deps.transfers` is provided
  (array, or the `p2pTransfers` map as-is). Each live transfer
  shows file name, peer, Sending/Receiving (+ status) and percent
  with the existing `upload-progress` bar. Ended transfers are
  skipped. Provided-but-empty shows "No direct file transfers
  running." plus the honest note that transfers are not saved if
  Ksri closes. There are deliberately no transfer buttons — this
  module has no cancel/open handler to offer truthfully.
- **Legacy pending count** appears only when `deps.pendingCount`
  is a finite number, in its own "Also waiting to sync" section
  with the do-not-add note. Pass `connectionState().pendingWrites`
  (0 included — the section then truthfully says nothing else is
  waiting).
- All user text (chat name, preview, error code, file/peer names)
  is escaped before interpolation, including in attributes.
  Classes reused: `menu-item`, `chip`, `muted`, `small`, `tiny`,
  `upload-progress`; `outbox-*` classes are styling hooks. No new
  CSS is required.

## Integration hooks needed (coordinator)

1. **Script tag** in `index.html` before `app.js` (like
   `connection.js` / `global-search.js`).
2. **Record on send.** The clean way is one small wrapper in
   `app.js` used by the real-mode send paths, so every path is
   covered once instead of editing a dozen call sites:

   ```js
   function outboxSend(chat, kind, preview, text, extra) {
     extra = extra || {};
     if (!extra.clientMessageId) extra.clientMessageId = uid();
     var obId = window.KsriOutbox && KsriOutbox.record({
       chatId: chat.id, chatName: chat.name, kind: kind,
       textPreview: preview, clientMsgId: extra.clientMessageId });
     return window.KsriFirebase.sendChatMessage(chat.id, text, extra)
       .then(function (mid) { if (obId) KsriOutbox.markSent(obId); return mid; })
       .catch(function (e) {
         // 'ksri/unconfirmed' = timed out, write may still land /
         // is queued in Firestore: leave it 'queued', do not call
         // it failed. Definitive errors are failures.
         if (obId && (!e || e.code !== 'ksri/unconfirmed'))
           KsriOutbox.markFailed(obId, (e && e.code) || 'send-failed');
         throw e;   // existing toast handling stays in charge
       });
   }
   ```

   Send paths to route through it (real mode only; local/demo
   sends have nothing to confirm): `sendMessage` (kind `text`),
   `sendPhoto` (`photo`), `sendSticker` (`sticker`),
   `sendFileMessage` (`file`/`video` — note its P2P callers
   `startP2pFileSendTo` / `startP2pGroupSend` write the message
   before the bytes move, so the ledger entry tracks the message
   write, and the transfer itself shows via `deps.transfers`),
   `finishVoiceNote`'s send (`voice`), and the smaller
   `sendChatMessage` sites (poll, forward, live location,
   `sendFloatMessage`, `sendCaptionText`, group-list/expense/
   contact-card modules) as far as practical. System messages
   (group add/remove notices) are a judgement call — recording
   them is harmless, skipping them keeps the Outbox about the
   user's own messages; say which in the UI scope if they are
   skipped. **Do not** record before `guardCanSend(chat)` passes,
   or blocked sends will haunt the Outbox.
3. **Reconcile on message load.** A `ksri/unconfirmed` send that
   lands later (or after a restart, from Firestore's persisted
   mutation queue) never resolves the original promise in this
   session, so its entry would sit `queued` forever. When chat
   messages are mapped (`mapRealMessage` / the message listener),
   call `KsriOutbox.markSent(message.id)` for own messages — the
   id equals the pinned `clientMsgId`, and `markSent` is a cheap
   no-op when nothing matches. Guard it so it only runs for
   messages from me, and batch it if the listener maps many.
4. **Screen + entry point**: e.g. Settings → Outbox (with a
   `counts()` badge when failed > 0), rendering
   `KsriOutbox.render({pendingCount, transfers: p2pTransfers})`
   and re-rendering on open and after every action. Respect the
   App Lock / locked chats: previews are message text, so do not
   show this screen behind a lock the user has not passed. (A
   stricter option: pass only entries for unlocked chats via
   `deps.entries`.)
5. **Button wiring** (one delegated click listener):
   - `outbox-retry` → `retryData(id)`; if the chat is gone, toast
     honestly and offer Discard. For text: `markRetrying(id)`,
     resend with `extra.clientMessageId = data.clientMsgId`
     (idempotent — if the original actually landed, no duplicate),
     then `markSent` / `markFailed` as in the wrapper. For
     non-text: the payload is not in the ledger, so retry is only
     possible if the coordinator still holds it in memory;
     otherwise toast that the file/photo must be attached again —
     never pretend a resend happened.
   - `outbox-edit` → open the chat (`openChat(data-chat-id)`) with
     the composer prefilled from `retryData(id).textPreview`, and
     `discard(id)` once the user sends the edited text (or
     immediately, if the confirm copy says the queued original is
     being replaced — note Discard cannot cancel a write Firestore
     already queued, so an unconfirmed original may still land;
     the copy must not promise otherwise).
   - `outbox-discard` → confirm first ("Remove this from the
     Outbox? If Ksri already queued it, it may still be sent when
     the connection returns."), then `discard(id)` + re-render.
6. **Tests** to add (coordinator): record/markSent/markFailed/
   discard/retryData round-trip, `clientMsgId` de-duplication,
   cap eviction (failed first), corrupt-storage tolerance,
   `_ageLabel` boundaries, `_groupByChat` ordering/counts, XSS
   escaping in preview/chat name, pending-count section shown
   separately, transfers from both array and `p2pTransfers`-map
   shapes, Edit absent for non-text. Node-requireable, no app
   globals; use `_setStorageForTest` for persistence tests.

## Limits (state these, do not paper over them)

- Recorded sends only. Pre-Outbox sends and non-message writes
  (edits, reactions, receipts, typing) never appear; the legacy
  aggregate count is the only signal for them, shown separately.
- Text preview is capped at 200 chars. Retrying/editing a longer
  text message from `textPreview` alone would send a truncated
  message — the coordinator must resend from its own full copy
  (or refuse honestly) when the original was longer. If that
  matters, raise `MAX_PREVIEW` deliberately and accept the
  storage/privacy cost; do not silently store full bodies.
- Media payloads are not stored. After a restart, a queued/failed
  photo/voice/file entry can be seen and discarded, but not
  resent from the Outbox.
- Discard removes the record, not a queued Firestore write. An
  unconfirmed message may still land after Discard/Edit.
- Cap 200 with oldest-failed-first eviction: under a long offline
  stretch with heavy sending, the oldest records are lost (the
  writes themselves still sync via Firestore's queue).
- P2P display is a snapshot of session state passed in by the
  coordinator; it does not update itself, and transfers from a
  previous session are gone.

## Phone proof needed

Go offline (airplane mode), send a text → Outbox shows it queued
under the chat with age ticking; the "Also waiting to sync" total
shows separately. Back online → message lands, entry disappears
(reconcile path). Send to a chat that will refuse (e.g. admin-only
group as non-admin) → entry shows Failed + `permission-denied`;
Retry re-attempts without duplicating; Edit opens the chat with
the text prefilled; Discard asks first, then removes. Start a
direct file transfer → Outbox shows it with percent while it
runs. Kill and reopen Ksri with a queued entry → it is still
listed.

## Update 2026-12-23 (improvement sprint)

Entries now record the FULL message text (cap 8,000 chars,
`textTruncated` flags longer), the reply-to id, and the
client message id. Every real text send carries a client
message id (`extra.clientMessageId`), and Retry/Edit reuses
it, so a resend overwrites the same Firestore document
instead of duplicating a message whose original write landed
unconfirmed. Retry/Edit never overwrites an existing draft
in that chat (plain error, draft kept), marks the entry
retrying, and the entry clears when the resend confirms.
Legacy entries recorded before this kept only the 200-char
preview (`previewOnly`); retrying one warns to check the
message is complete instead of truncating silently.
