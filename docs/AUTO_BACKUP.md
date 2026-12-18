# Automatic scheduled backups

Settings → Chat backup → **Automatic backup** (off by default): daily or
weekly at a chosen time, keep-last-N (1–10, default 4) rotation in
**Documents/Ksri**, optional password, last-run status, and a
**Back up now** test button. Module: `www/auto-backup.js`
(`window.KsriAutoBackup`); settings/status in localStorage
`ksri_auto_backup` (not `state.settings`, so password material never
rides in `ksri_v1` and nothing here is exported in a backup).

## Scheduling honesty (the design, stated in the UI verbatim)

> Runs when you open Ksri after the scheduled time. It cannot run
> while Ksri is closed or the phone is off — if it is overdue, Ksri
> can remind you to open the app. Keep Ksri open until a run finishes.

There is no background execution: no FCM, no exact-alarm permission,
no WorkManager job exists in the current plugins, and adding native
machinery for this was not done. Instead:

- A due-check runs on app entry, on return to foreground, and after
  App Lock unlock. Missed slots collapse into **one** catch-up run.
- One local notification (id `760001`, `extra.kind: 'auto-backup'`)
  is armed for 3 hours after each slot, cancel-first like the daily
  word. If the backup ran, it has been cancelled/re-armed; if Ksri
  was never opened, it reminds the user to open Ksri. Tapping it
  opens the app, which is what triggers the run. Permission is asked
  only on the turn-on tap (and via the enter-app gate, hook 6);
  denial never blocks backups, it only removes the reminder.
- A failed run records the reason in the card, posts a failure
  notification (id `760002`) if permission is already granted, and
  retries at most once per 30 minutes (timer while Ksri stays open,
  otherwise next open) so offline re-opens cannot hammer quota.
- Enabling, or changing frequency/day/time, anchors the schedule:
  the first run is the **next** slot, never an instant export.

## Reuse of the manual export (files are indistinguishable)

- `backupCollectExport()` builds the backup: same `ksri-backup` v1
  object, every real chat paged fresh from Firestore (500/page),
  Notes to Self / restored copies / notes / tasks / events /
  reminders, no settings, no scheduled messages, no view-once media.
- `backupEncryptText(text, password)` makes the encrypted envelope:
  same AES-GCM-256 + PBKDF2-SHA256 (210k) self-describing format.
- Same JSON serialisation (`JSON.stringify(..., null, 2)`), same
  folder (`Documents/Ksri` via Filesystem `DOCUMENTS`, `Ksri/…`,
  `recursive: true, encoding: 'utf8'`).
- Name: `ksri-auto-backup-YYYYMMDD-HHmm[-2][-encrypted].json`
  (manual: `ksri-backup-…`). Restore is unchanged — the existing
  picker/password prompt opens these files as-is.
- Mutual exclusion: a run sets `backupBusy` (manual export/restore
  refuse while it runs) and refuses to start while a manual
  export/restore is running (skipped, not recorded as a failure).
- Differences, deliberately: written to `.ksri-auto-backup-*.tmp`
  then size-verified and renamed, so a partial write never replaces
  the last good backup; rotation deletes only files matching the
  auto-backup name pattern beyond keep-N (manual backups are never
  touched, stale temp files are cleaned); if chats were read from
  the offline cache (`fromCacheChats`), the run **fails** instead of
  writing a possibly-incomplete file (a manual export warns and lets
  the user decide — unattended, there is nobody to decide);
  truncated very-long chats are written with the same caveat as
  manual, recorded in the status line.

## Password design and its trade-off

A manual export password is typed per export and never stored, so it
cannot be reused unattended. Auto-backup requires its own explicit
choice before it can turn on: **password**, **no password** (with a
warning; switching to it while on asks for confirmation), or
**unset** (default — cannot turn on, Back up now refuses). Removing
the saved password turns auto-backup off. If a saved password ever
fails to unlock, the run fails — it never falls back to plain.

The saved password is never stored in plaintext: it is wrapped with
AES-GCM under a **non-extractable WebCrypto key in IndexedDB**
(`ksri-auto-backup` DB); only ciphertext sits in localStorage. That
stops a casual localStorage read or a copied settings dump revealing
it, but it is **not** a hardware keystore — anyone who can unlock
the phone and run code as Ksri could unwrap it. The password's real
job is protecting the backup file once it leaves the phone; the UI
says so. The App Lock PIN is not reused: it is 4 digits and stored
in plaintext in `ksri_v1`. There is no secure-storage/Keystore
plugin in `package.json`; adding one is a separate decision. If
IndexedDB/WebCrypto is unavailable, saving a password fails honestly
and encrypted mode cannot be enabled. Forgotten password = encrypted
auto-backups can never be opened (stated in UI).

Folder choice: fixed **Documents/Ksri**, stated plainly. No SAF
folder picker exists in the current plugins (Filesystem has no
picker; media-cleaner's all-files access is for photos), so none is
offered.

Quota: every run re-reads every message of every real chat
(reads ≈ total messages), like a manual export. Daily ≈ 7× weekly
against the free Spark quota; the card says so.

## Integration hooks (coordinator)

1. **Script tag** — `www/index.html`, immediately before `app.js`
   (after `learning-practice.js`):
   ```html
   <script src="auto-backup.js"></script>
   ```
2. **Publish app globals** — `www/app.js` `KSRI_HANDLERS` (near
   `backupDeliver: backupDeliver,`): the bundled preview scopes
   app.js, so without these the module cannot reach the export
   engine:
   ```js
   backupCollectExport: backupCollectExport,
   backupEncryptText: backupEncryptText,
   esc: esc,
   ic: ic,
   openModal: openModal,
   ```
   (`toast`, `toastError`, `getCapacitorPlugin`, `formatFileSize`,
   `plainError`, `appLockNeedsUnlock`, `confirmModal`, `openBackup`
   are already published; `isNativeApp` is not, and the module
   falls back to `Capacitor.isNativePlatform()`.)
   Also bridge `backupBusy` next to the existing `currentChatId`
   bridge at the end of app.js, or mutual exclusion is lost in the
   bundled preview:
   ```js
   if (!('backupBusy' in window)) {
     try {
       Object.defineProperty(window, 'backupBusy', {
         configurable: true, enumerable: true,
         get: function () { return backupBusy; },
         set: function (v) { backupBusy = v; }
       });
     } catch (e) { /* ignore */ }
   }
   ```
3. **Card UI** — in `openBackup()`, between the Export button line
   (`'<button class="btn-primary" onclick="exportBackup()">…' +`)
   and the Restore label line:
   ```js
   (window.autoBackupCardHtml ? autoBackupCardHtml() : '') +
   ```
4. **Due-check hooks** — `enterApp()`, after `refreshDailyWordSchedule();`:
   ```js
   if (window.maybeAutoBackup) maybeAutoBackup('enter');
   ```
   Foreground: in the `visibilitychange` handler, extend the else
   branch: `else { startPresenceHeartbeat(); appLockCameForeground(); maybeResumeUpdateInstall(); if (window.maybeAutoBackup) maybeAutoBackup('foreground'); }`
   Unlock: at the end of `unlockAppLock()`:
   ```js
   if (window.maybeAutoBackup) maybeAutoBackup('unlock');
   ```
   (The check itself refuses while locked/signed-out/hidden/off.)
5. **Notification tap** (optional, one branch in
   `registerNotifTapListener` before the `chatId` branch):
   ```js
   else if (x && x.kind === 'auto-backup' && state.user) openBackup();
   ```
   Without it, tapping still opens Ksri and the due-check runs.
6. **Permission gate** (optional): in `requestNotifPermissionOnEnter`,
   add `&& !(window.KsriAutoBackup && KsriAutoBackup.loadSettings().on)`
   to the early-return condition, so the reminder permission is
   requested on entry even if message/call notifications are off.
7. **Erase-all** (optional but recommended): in `clearAllData()`,
   after `localStorage.removeItem(KEY);` add
   `try { localStorage.removeItem('ksri_auto_backup'); } catch (e) {}`
   (the wrapped password and schedule otherwise survive an erase;
   the IndexedDB wrap key alone reveals nothing).
8. **CSS** — append to `www/styles.css` after the `.backup-check`
   rules:
   ```css
   .auto-backup-card{border:1px solid var(--border); border-radius:14px; padding:14px; margin:14px 0}
   .auto-backup-card .t{font-weight:600; font-size:var(--fs-17); display:flex; gap:8px; align-items:center}
   .auto-backup-card .t .ic{width:18px; height:18px; color:var(--green)}
   .auto-backup-card .m{color:var(--muted); font-size:14px; margin-top:6px; line-height:1.45}
   .auto-backup-controls{display:flex; gap:10px; flex-wrap:wrap; align-items:center; margin-top:12px}
   .auto-backup-controls label{display:flex; align-items:center; gap:8px; margin:0; font-size:14px; color:var(--muted)}
   .auto-backup-controls select,.auto-backup-controls input{width:auto; padding:8px 10px}
   .auto-backup-controls .btn-outline{margin:0}
   ```

## Phone proof still needed

- Enable (password and no-password), set a time a few minutes ahead,
  close Ksri, wait past it: reminder arrives ~3h later (or shorten
  by testing the slot), opening Ksri runs the backup; file appears
  in Documents/Ksri; status line shows time/size.
- Rotation on the real folder: keep=2, Back up now three times
  (same minute gets `-2`), oldest auto file deleted, a manual
  `ksri-backup-*.json` in the same folder untouched.
- Encrypted auto-backup restores via the existing picker + password;
  wrong password rejected; removing the saved password turns
  auto-backup off.
- Offline at due time: run fails with the offline-copy message, no
  new file, failure notification (if permitted), retry after
  reconnecting/next open; previous backup intact.
- Documents/Ksri not writable on the phone (scoped storage): honest
  failure status, previous backup intact — auto-backup cannot fall
  back to the share sheet unattended.
- App Lock on: no run behind the lock; runs after unlock.
- IndexedDB wrap key survives app update/restart on the real
  WebView (password still unlocks after reboot).
