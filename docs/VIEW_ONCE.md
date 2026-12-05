# View-once photos and videos

Send a photo or video that can be seen exactly once, then disappears
from both phones. 1:1 chats only in v1.

## Sending

- Pick a photo (📎 → image) or a video (📎 → video): a preview opens
  with a circled **1 — View once** toggle. Off by default, so a normal
  send is unchanged. Tap **Send**.
- Photos go inline as a compressed data URL, exactly like a normal
  photo. Videos always travel **direct phone-to-phone (P2P)** — never
  inline, never Firebase Storage — and need the peer online right now:
  if they are offline, the send is refused plainly ("View-once video
  needs them online right now.").
- Groups refuse plainly: "View-once photos and videos work in 1:1
  chats for now."
- Message fields: `type` image/video, `viewOnce: true`,
  `viewOnceState: 'unopened'`.

## Receiving

- An unopened view-once message renders as a **"Tap to view once"**
  placeholder — no thumbnail, no auto-play, no Save button. The sender
  sees "View-once photo/video — sent" and cannot re-open it.
- A view-once video shows an Accept prompt first ("wants to send you
  a view-once video"); while it is arriving the bubble shows the
  transfer progress, and tapping before it arrives says so plainly.
- Tapping opens it once in a full-screen viewer. **Closing the viewer
  spends the one view** — however it closes (Close button, backdrop
  tap, Android Back). The message becomes "Viewed once" on both
  phones: the viewer's phone updates the Firestore message doc
  (`viewOnceState: 'viewed'`, media fields deleted with
  `deleteField`), the live listener flips the sender's copy, the local
  copy drops the media, and any received P2P blob URL is revoked.

## Enforcement (what can never happen)

- Never auto-saved: `attachmentOf()` excludes view-once messages, so
  the Documents/Ksri auto-save never touches them — including the
  P2P receive path, which skips its durable copy entirely.
- Never persisted locally: `save()` strips the media fields before
  writing localStorage, and `exportBackup()` strips them from the
  backup file.
- Never saved or forwarded by hand: the message menu hides Save for
  view-once messages, and `saveSharedPhoto` / `saveSharedFile` /
  `forwardMessage` refuse them plainly.
- Never a thumbnail after viewing: a viewed message renders only the
  "Viewed once" placeholder — the media is gone from Firestore, from
  local state, and from the session blob store.

## Honest limitation: screenshots

Screenshot detection is **not** implemented. Android/WebView cannot
reliably tell the app when a screenshot (or screen recording) was
taken, so a determined recipient can still capture the screen during
the one view. View-once stops casual re-viewing, saving and
forwarding — it does not stop screenshots.
