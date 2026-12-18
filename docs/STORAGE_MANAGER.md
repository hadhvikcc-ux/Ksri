# Per-chat storage manager

Settings → **Chat storage** (`www/storage-manager.js`, loaded before
`app.js`): chats listed biggest-first by media Ksri can measure on
this phone, with a photos / videos / files / voice-notes breakdown.
Drill into a chat to select items (or all of a type) and clear them
review-first. The screen is built by the module itself (a
`#storage-screen` div reusing the cleanup-hub classes); no markup in
`index.html` is needed beyond the script tag.

## What the numbers mean (honesty model)

Every media message can have up to three distinct copies, and the UI
names each one instead of blending them into a fake total:

| Copy | Source | Size shown | Counted as phone storage? | Clearing it |
| --- | --- | --- | --- | --- |
| Inline (in-app) | `dataUrl` inside the message in `state.chats` / `ksri_v1` | dataUrl string length (exact stored size) | Yes, when the message is loaded locally | **Delete for me** — message removed from this phone, marked `deletedFor` in Firestore |
| Saved file | `Documents/Ksri`, listed via Capacitor Filesystem `readdir`, matched to a message by exact saved name + exact size, unique on both sides | File size from the listing (exact) | Yes | **Move to `Pictures/KsriDelete`** for review |
| Remote / not saved | `fileUrl` (Storage) or direct-transfer file with no saved copy found | Declared `fileSize` | **No** — shown for information only | Nothing to move; message can still be deleted for me |
| Found in older history | Explicit per-chat scan via `KsriFirebase.loadChatMedia` | Inline string length / declared size | **No** — labelled separately | Delete for me; saved copy moves if matched |

Scope limits stated in the UI:

- The list covers media in chats Ksri has **loaded** (real chats
  persist the newest 200 messages per chat; older pages loaded this
  session count too) plus saved files matched in `Documents/Ksri`.
  Older media is not counted until the user taps **Load older**
  inside a chat. Each tap reuses the gallery's bounded scan: 60
  matches, at most 600 messages examined, resumable cursor, one kind
  (photos/videos/files) at a time — never a full-history read per
  chat, and never automatic. Scanned dataUrls are measured then
  stripped so a scan does not pin tens of MB in memory.
- Voice notes cannot be scanned for older history
  (`loadChatMedia` has no voice kind); only loaded ones count, and
  the Voice tab says so.
- Saved-file matching is deliberately conservative: exact name +
  exact size + unique claimant. `photo.jpg`-style name clashes and
  files whose message is not loaded go to a separate
  **"Documents/Ksri — not matched to a loaded chat"** pile instead of
  being guessed into a chat. `ksri-backup-*` files are excluded
  entirely. A file Ksri recorded saving (`ksri_saved_files`) that
  cannot be located in the listing is shown as an estimate with no
  move offered.
- View-once media, deleted messages and deleted-for-me messages are
  excluded. Stickers count as photos. Audio files count as files;
  "voice notes" means `type:'voice'` only.
- Results are cached in memory for 5 minutes (inventory, gallery
  match list, access states) with a Refresh button; returning from
  Android Settings re-checks access automatically. Nothing is
  persisted, so stale sizes cannot outlive the session.

## Clearing: two separate, labelled actions

The confirm screen separates the two consequences and gives each its
own button, so moving saved files never silently deletes messages
and vice versa:

1. **Move saved files to `Pictures/KsriDelete`** (review-first,
   move-only; permanent delete stays inside KsriDelete review).
   - A saved photo/video matched in the gallery (media-cleaner
     `listBiggest({limit:200})`, exact name+size, Ksri folder in the
     path, unique) moves through the existing
     `moveToDeleteFolder({items})` machinery: **automatic** with
     All-files access on, **one Android approval dialog** with it
     off. Per-item failures and dialog cancellation are reported.
   - Other saved files (PDFs, ZIPs, big direct-transfer files,
     media outside the gallery top-200) move by a verified
     Filesystem rename `Documents/Ksri/<name>` →
     `Pictures/KsriDelete/<name>` (collision-safe naming, destination
     size verified, source confirmed gone). This needs All-files
     access; without it those items are listed as **blocked** with
     the enable flow offered — never silently skipped.
   - The message stays in the chat; only the saved copy moves.
     Selection is kept after a move so the inline copy can be
     removed in a second step without reselecting.
2. **Delete messages for me** — removes the selected messages from
   this phone and writes `deletedFor` via
   `KsriFirebase.deleteMessageForMe` (same fire-and-sync pattern as
   the existing message menu; a late sync failure toasts). This is
   the only way to free the inline copy. It deletes the whole
   message including its caption, and the confirm screen says so.

Truthfulness invariants:

- Clearing affects **only this phone**; other people keep their
  copies. The wording is pinned in tests.
- **Delete-for-everyone is not offered**: the existing path only
  flags `deleted:true` and blanks the text — it does not strip the
  media bytes from the Firestore doc — so presenting it as storage
  clearing would be untrue.
- No space is claimed freed for remote/scanned copies; the
  delete-for-me section only totals inline bytes actually held
  locally. Android/Firestore caches may retain bytes until the OS
  reclaims them; the UI says "about … of Ksri app data".
- Offline: the local list still works; older-history scans and
  delete-for-me sync report failure honestly instead of faking.
  Without the Android app (web), saved files cannot be listed and
  the screen says so; inline sizes and delete-for-me still work.

## Entry point

**Primary: a Settings row** next to "Clean up photos" — this is
where users look for storage (WhatsApp's Manage storage lives in
Settings), and it works even where the cleanup hub cannot (the hub
is Android-only; chat storage still shows inline sizes and
delete-for-me on web). A secondary card in the Clean up photos hub
is optional; if added it must close the hub first (both are
full-screen overlays at the same z-index).

## Integration hooks (exact)

1. `www/index.html`, before `app.js` (after `learning-practice.js`):

   ```html
   <script src="storage-manager.js"></script>
   ```

2. `www/app.js` `renderSettings()`, immediately before the
   "Clean up photos" row:

   ```js
   row(ic('database') + ' Chat storage', 'See which chats use space on this phone and clear media', 'openStorageManager()') +
   ```

3. `www/app.js` `handleBackButton()`, before the `dupClean` check:

   ```js
   if (typeof storageManagerIsOpen === 'function' && storageManagerIsOpen()) { storageManagerBack(); return; }
   ```

4. Optional hub card in `renderCleanupHub()` (after the tool groups,
   before `cleanupReminderHtml()`):

   ```js
   '<button class="cleanup-card" onclick="closeDupCleaner();openStorageManager()">' +
   '<span class="cleanup-card-icon">' + ic('database') + '</span>' +
   '<span class="cleanup-card-text"><span class="t">Chat storage</span>' +
   '<span class="m">Which Ksri chats use space on this phone, biggest first</span></span></button>' +
   ```

5. `www/styles.css` (append; everything else reuses existing
   cleanup/learn/chip/button classes):

   ```css
   /* Per-chat storage manager (www/storage-manager.js): reuses the
      cleanup hub card/row language; only alignment tweaks are new. */
   .storage-screen .cleanup-row{align-items:flex-start}
   .storage-screen .btn-outline{margin-right:8px}
   .storage-screen button[disabled]{opacity:.45}
   ```

No plugin, manifest, rules or package changes. No new permissions:
photo access is only *checked* (never requested) to build the
gallery match list, and All-files access is only offered through
the existing deep link when a move needs it.

## Known limitations / phone proof needed

- **Gallery match coverage**: `listBiggest` is capped at 200
  items, so a saved photo/video outside the phone's top 200 falls
  back to the All-files rename (or blocked). A future native
  `listKsriSavedFiles`/`moveKsriSavedFiles` in ksri-media-cleaner
  (fenced to `Documents/Ksri`, same two move modes) would remove
  both the cap and the rename path. Not built here: this feature
  was scoped to JS only.
- **Rename ghost risk**: moving an image/video by raw rename
  (All-files path) may leave a stale MediaStore row pointing at
  `Documents/Ksri` until Android rescans — the media-cleaner move
  is preferred whenever a gallery match exists for exactly this
  reason. Verify on the phone: gallery before/after, no ghost
  entries, file present in `Pictures/KsriDelete`, KsriDelete
  review lists moved photos/videos (non-media is reviewed in the
  Files app, as with Downloads cleanup).
- **Numbers vs reality**: compare the measured total and per-chat
  piles against Android Settings → Apps → Ksri storage and the
  `Documents/Ksri` folder size; confirm auto-saved photos really
  land in `Documents/Ksri` with the expected names/sizes (name
  clashes like repeated `photo.jpg` overwrites will show up as the
  unmatched pile), and that `Documents/Ksri` images appear in
  MediaStore with a `Documents/Ksri/` relative path.
- **Move modes**: approval-dialog move with All-files off
  (including declining it), automatic move with it on, blocked
  non-media move → enable All-files → Refresh → move succeeds.
- **Delete-for-me**: cleared inline photo disappears from the chat
  on this phone only, stays on the other phone, does not reappear
  after reopening the chat or restarting the app; offline clear
  syncs later.
- **Older scan**: counts/sizes grow per tap, "reached the start"
  at the end, quota-friendly (≤600 examined per tap), voice tab
  note shown.
