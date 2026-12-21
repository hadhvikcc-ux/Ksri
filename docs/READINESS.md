# Readiness check (www/readiness.js)

One screen answering "is this phone set up so Ksri actually
works?" — build vs latest, connection, notification permission,
battery optimisation, Do Not Disturb, background listening,
username, and last-backup age. Pure row builder + HTML-string
render + shareable plain-text checklist; it reads no app state,
no Firestore and no DOM, and performs no fixes itself.

## Why / what existed before (audit, 2026-12-21)

The pieces existed, scattered, and some did not exist at all:

- **Build**: `updateState` in `app.js` (`currentBuild` from the
  native `KsriUpdater` plugin, `latestBuild` from the rolling
  GitHub "latest" release, `checkForUpdates(manual)` /
  `openUpdateSettings()`). Shown in Settings → Software updates,
  nowhere else.
- **Connection**: `KsriFirebase.connectionState()` +
  `www/connection.js` (banner, Settings row, `openModeInfo`
  modal, `ksriReconnect()`). Honest already: "Checking
  connection…" until the server answers.
- **Notifications**: no single place states whether the
  permission is granted. Reminders/calls each cope locally.
- **Battery optimisation / Do Not Disturb / background
  listener**: not detectable from the WebView, and nothing in
  the app guides the user through them — yet they are the usual
  reason calls do not ring while Ksri is closed (force-stop and
  battery optimisation are already called out in
  `www/reminders.js`'s honest limits).
- **Username**: `KsriUsername.myHandle()` / `settingsValue()`
  (`www/username.js`), Settings row + `openUsernameSettings()`.
- **Backup**: auto-backup settings carry `lastSuccessAt`
  (`www/auto-backup.js`, shown on the Chat backup card via
  `openBackup()`); manual backups leave no timestamp the UI
  summarises.

When something "doesn't work" (no ring, late messages, old
build), there was no one place to look, and nothing shareable to
send to whoever is helping.

## Honest scope

Shown in the UI (`COPY.scope`, rendered by `render()`):

> What Ksri can check on this phone, and what it cannot.
> "Not checked" means Ksri could not tell — it is not a pass.

Rules the module enforces:

- Statuses are only `green` (checked, OK), `amber` (checked,
  needs attention) or `unknown` (could not check). `unknown` is
  never rendered as a pass, in HTML or in the checklist (`[?]`).
- **Battery / DND / background are detect/guide only.** They
  cannot be detected or changed from inside the WebView, so
  those rows are `unknown` unless the coordinator passes a real
  boolean obtained natively. Their copy says where in Android
  Settings to look and states "Detect/guide only: Ksri cannot
  detect or change this from inside the app." The button is
  labelled "How to check", never a fake "Fix".
- **Build** is `unknown` until the latest build is actually
  known — never "up to date" on no evidence (the same rule
  `connection.js` applies to "Connected").
- **Notifications** come from `deps.notificationPermission`
  when provided, else `Notification.permission` only if that API
  really exists, else `unknown`. In the installed app the
  WebView value may not reflect the Android 13+ runtime
  permission — the coordinator should pass the native state.
- **Backup**: no timestamp passed (`undefined`) is `unknown`;
  an explicit `null`/`0` means "none recorded" and is `amber`.
  A backup older than 7 days is `amber` even though one exists;
  over 30 days the copy says so.
- **Username**: `undefined` is `unknown` (not checked);
  `''`/`null` is `amber` (none claimed). Copy repeats that a
  username is a unique name, not a verified badge.

## API — `window.KsriReadiness` (Node: `require`)

```js
var rows = KsriReadiness.buildRows(deps);   // [{key,label,status,detail,fixLabel,fixAction}]
element.innerHTML = KsriReadiness.render(deps);        // or render({rows})
var text = KsriReadiness.checklistText(rows);          // shareable plain text
```

`deps` (all optional; aliases in brackets):

```js
{
  currentBuild, latestBuild,     // numbers [or updateState: {currentBuild, latestBuild}]
  connectionState,               // {state:'connected'|'reconnecting'|'offline'|'unknown', pendingWrites} or the state string
  notificationPermission,        // 'granted'|'denied'|'default' (true/false also accepted)
  batteryOptimised,              // boolean: true = optimisation ON = amber [batteryOptimizationOn]
  dndOn,                         // boolean: true = DND on = amber [doNotDisturbOn]
  backgroundListener,            // boolean: true = running = green [backgroundListenerRunning]
  username,                      // '@handle' | 'handle' | '' | null; omit = not checked
  lastBackupAt,                  // ms | Date | ISO string; null/0 = none; omit = not checked [lastAutoBackupAt]
  now                            // ms clock override (tests)
}
```

Rows, in display order:

| key | label | green | amber | unknown | fixAction |
|---|---|---|---|---|---|
| `build` | App build | latest ≤ current | latest > current | either unknown | `readiness-update` / `readiness-check-updates` |
| `connection` | Connection | `connected` | `offline` / `reconnecting` | missing/`unknown` | `readiness-reconnect` |
| `notifications` | Notifications | `granted` | `denied` / `default` | no API, nothing passed | `readiness-notifications` |
| `battery` | Battery optimisation | `batteryOptimised === false` | `=== true` | not passed | `readiness-battery-guide` |
| `dnd` | Do Not Disturb | `dndOn === false` | `=== true` | not passed | `readiness-dnd-guide` |
| `background` | Background listening | `backgroundListener === true` | `=== false` | not passed | `readiness-background-guide` |
| `username` | Username | handle present | `''`/`null` | omitted | `readiness-username` |
| `backup` | Last backup | ≤ 7 days old | none, or > 7 days | omitted | `readiness-backup` |

`fixLabel`/`fixAction` are `null` on green rows (nothing to
fix). Detail strings carry the specifics: build numbers, pending
write count, `@handle`, backup age (`3 days ago`), and the
Android Settings path for guide-only rows.

`checklistText(rowsOrDeps)` accepts rows or a deps object and
returns plain text, e.g.:

```
Ksri readiness check

[OK] App build — Build 148 installed — the latest known build is 148.
[!] Notifications — Notification permission is off — …
[?] Battery optimisation — If Android battery optimisation is on …
…
"?" means Ksri could not check it on this phone — it is not a pass. …
```

No HTML, no markup — safe to paste into any chat. (It contains
the username and build number; sharing is the user's tap, via
the coordinator's share handler.)

## Render (HTML string, existing CSS classes)

- Scope note, a truthful summary line ("5 OK · 1 to check · 2 not
  checked"), one row per check: label, status word
  (`OK` / `Check` / `Not checked`), detail, and a fix/guide
  button when the row has one.
- Buttons are `data-action` only, no inline `onclick`: the row's
  `fixAction` plus `data-readiness-key`, and a final
  `data-action="readiness-share"` ("Share checklist") button.
- All interpolated text is escaped (username included).
  Classes reused: `menu-item`, `chip`, `btn-outline`, `muted`,
  `small`, `tiny`; `readiness-*` classes (incl.
  `readiness-green|amber|unknown`) are styling hooks if a status
  dot/colour is wanted. No new CSS is required — status is
  already stated in words, not colour alone.

## Integration hooks needed (coordinator)

1. **Script tag** in `index.html` before `app.js` (like
   `connection.js` / `global-search.js`).
2. **Screen + entry point**: e.g. Settings → Readiness check.
   Assemble deps from the real sources at open time (and
   re-render after a fix action returns):

   ```js
   KsriReadiness.render({
     updateState: updateState,   // or currentBuild/latestBuild from it
     connectionState: window.KsriFirebase && KsriFirebase.connectionState(),
     notificationPermission: /* native permission state if available;
                                omit to fall back to Notification.permission */,
     // batteryOptimised / dndOn / backgroundListener: omit unless a
     // native plugin can really report them — omitted = honest
     // 'unknown' + guide. Never guess a boolean.
     username: window.KsriUsername ? KsriUsername.myHandle() : undefined,
     lastBackupAt: window.KsriAutoBackup
       ? (KsriAutoBackup.loadSettings().lastSuccessAt || null)
       : undefined
   })
   ```

   Notes: `myHandle()` returns `''` when none is claimed (→
   amber, correct). `lastSuccessAt` is `0` when no auto-backup
   has run; pass `|| null` so it reads "No backup recorded"
   rather than "not checked" — but if manual backups exist that
   this timestamp does not cover, the detail would understate
   it; either track a manual-backup time too and pass the newer,
   or accept and document that the row tracks auto-backup.
   For a fresher build row, call `checkForUpdates(false)` /
   `refreshInstalledVersion()` before rendering, or the row may
   sit at `unknown` ("has not checked yet") — which is honest,
   but a check on open is friendlier. Likewise the connection
   row is only as fresh as the last `connectionState()`.
3. **Fix-button wiring** (one delegated click listener):
   - `readiness-update` → `openUpdateSettings()` (existing;
     it also re-checks). `readiness-check-updates` →
     `checkForUpdates(true)` then re-render, or
     `openUpdateSettings()`.
   - `readiness-reconnect` → `ksriReconnect()` (existing global
     from `connection.js`; its toast already reports the proved
     outcome), then re-render.
   - `readiness-notifications` → if the native permission can
     be requested in-app, request it and re-render; otherwise
     show the guide (the detail already contains the Settings
     path — a modal repeating it with the exact taps is enough).
     Do not claim permission was granted until re-read.
   - `readiness-battery-guide` / `readiness-dnd-guide` /
     `readiness-background-guide` → guide modal with the exact
     Android Settings taps for this phone. Guide only: there is
     no in-app fix, and the button must not imply one. (If a
     native deep-link to the battery-optimisation screen is
     added later, it still only opens Settings — keep the copy.)
   - `readiness-username` → `openUsernameSettings()` (existing,
     `www/username.js`).
   - `readiness-backup` → `openBackup()` (existing).
   - `readiness-share` → share `checklistText(buildRows(deps))`
     via the existing share path (Capacitor Share / clipboard
     fallback with an honest toast).
4. **Tests** to add (coordinator): every row's
   green/amber/unknown transitions, build comparison incl.
   latest < current, notification fallback when `Notification`
   is absent, guide-only rows unknown without booleans and
   carrying the detect/guide wording, username
   undefined-vs-empty, backup undefined-vs-null and the 7/30-day
   boundaries, `checklistText` marks and footer, XSS escaping
   (e.g. a hostile username), summary counts. Node-requireable,
   no app globals (in Node there is no `Notification`, which is
   exactly the unknown path).

## Limits (state these, do not paper over them)

- Battery optimisation, Do Not Disturb and background listening
  are **guide-only** without native reporting. On a stock build
  they will read "Not checked" with instructions — that is the
  truthful state, not a bug to hide by defaulting them green.
- Notification permission via `Notification.permission` is the
  WebView's view; it may disagree with the Android runtime
  permission in the installed app. Pass the native state when
  available, and treat the fallback as indicative.
- The build row knows only the latest build the updater has
  seen this session (or whenever `latestBuild` was last set);
  a newer release published since is invisible until a check
  runs. "Latest known build" wording keeps that honest.
- Backup age tracks the timestamp passed in (auto-backup
  `lastSuccessAt` by default). It says nothing about whether
  that backup file still exists or restores cleanly.
- The checklist is a snapshot. Connection, DND and permission
  states can change the moment after it is shared.

## Phone proof needed

Open Readiness on the installed app: build row matches Settings →
Software updates; connection row matches the banner/Settings
value (toggle airplane mode → amber Offline, Reconnect button
behaves like the existing one); notifications row matches
Android Settings → Apps → Ksri → Notifications (deny → amber
with the guide); battery/DND/background read "Not checked" with
guide copy (unless native booleans were wired — then flip the
Android setting and confirm the row follows); username row shows
the claimed `@handle` or the claim prompt; backup row age matches
the Chat backup card. Share checklist → plain text with
`[OK]`/`[!]`/`[?]` arrives intact in another app.
