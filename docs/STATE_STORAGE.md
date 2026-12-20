# App-state storage hardening (localStorage + IndexedDB mirror)

Module: `www/state-storage.js` (`window.KsriStateStorage`), **not yet
integrated** — nothing loads it, nothing calls it, default behaviour
is unchanged. This doc is the audit, the design, and the exact
integration the coordinator should do. Safety over completeness
throughout: this is the highest-regression-risk area in the app.

## Audit: how state storage works today (2026-12-20)

- One blob: `var KEY = 'ksri_v1'` (app.js:12). The whole state —
  `user`, `settings` (including `appLockPin` in plaintext),
  `lockPin`, `notes`, `scheduled`, `reminders`, `events`, `todos`,
  `chats` (messages with inline media `dataUrl`s), `statuses`,
  `calls`, `deletedChats`, `broadcasts`, `blockedUsers`, `reports`
  (seed shape app.js:560–613).
- **Boot is synchronous.** `var state = load() || seed();`
  (app.js:614) runs at script-eval time; `load()` (app.js:542) is
  `JSON.parse(localStorage.getItem(KEY))` with demo/AI seed purges,
  returning `null` on any error. The next ~60 lines harden shapes
  and normalise settings against that object before anything else
  runs. There is no async init gate before `state` is used.
- **Save is synchronous and whole-blob.** `save()` (app.js:479)
  strips pending-upload bubbles, strips view-once media, trims real
  chats to the newest 200 messages, then
  `localStorage.setItem(KEY, JSON.stringify(state))` in a try/catch
  that toasts *"Storage full — some media was not saved"* on quota.
  `save()` is called from ~141 places; some flows rely on
  persisted-before-return (e.g. `backupVerifyPersisted` re-reads
  localStorage to prove a restore landed, app.js:~16413).
- Size risk is real: inline media dataUrls inside chats are what
  grows `ksri_v1` toward the WebView localStorage ceiling
  (typically ~5–10 MB per origin, all keys together). When it hits,
  today's failure mode is the newest state silently not persisting.
- Other `ksri_*` keys are small and separate by design
  (`ksri_stickers_v1`, `ksri_voice_prefs`, `ksri_learning_progress`,
  `ksri_learning_updates`, `ksri_maths_progress_v1`,
  `ksri_daily_word`, `ksri_widget_word`, `ksri_dial_recents_v1`,
  `ksri_saved_files`, `ksri_auto_backup`, update-check keys, …).
  They are **out of scope** here; only `ksri_v1` needs the larger
  store. (The API is key-generic if that ever changes.)
- IndexedDB already exists in the app for other purposes
  (`ksri-auto-backup` key-wrap DB, learning-record audio) — separate
  databases, no conflict with the new `ksri-state` DB.
- `clearAllData()` (app.js:~16426) removes `ksri_v1` +
  `ksri_auto_backup` and reloads. **Integration must also clear the
  IDB mirror**, or erased data resurrects on a later load.

## Design chosen: verified mirror, localStorage authoritative (Phase 1)

Rejected alternatives, and why:

1. **Async IDB-primary boot now.** Requires gating all of app.js
   top-level state hardening + first paint + auth on an IDB read.
   Any IDB slowness/failure becomes a boot failure. Too big a blast
   radius for one change.
2. **Boot from localStorage, then swap in IDB state if its timestamp
   is newer.** The live `state` object identity is captured by
   closures and already rendered/mutated by the time IDB answers;
   swapping it (or merging) can resurrect deleted items, drop
   just-typed drafts, and fight Firestore listeners. Timestamps
   across two write paths (plus clock changes) cannot prove
   freshness. This is the stale-overwrite trap; not doing it.
3. **Chosen — Phase 1 mirror.** localStorage stays authoritative
   and synchronous; IDB holds a *verified* mirror that (a) proves
   the larger store works on this phone, (b) becomes the only home
   for new state the moment the localStorage mirror hits quota,
   (c) is the recovery copy if localStorage corrupts, and (d) makes
   Phase 2 a small, gated step later instead of a leap.

### Invariants

- Module load does **nothing**: no auto-migration, no writes, no
  timers (flush hooks install lazily on first `saveState`).
- Migration never deletes the localStorage copy. Ever, in this
  build. It stays as backup/fallback.
- `migrated` is trusted only after read-back verification:
  exact string equality (byte-identical) **and** JSON parses.
  Value + meta are written in **one IDB transaction** (atomic);
  verification failure rolls the flag back to `false` (best effort)
  and reports `{ok:false, reason}`. Any failure leaves
  localStorage authoritative and the app exactly as it was.
- Corrupt/empty/non-object values are refused by both migration
  and `saveState` — a good copy is never overwritten with corrupt
  data in either store.
- `saveState` writes the localStorage mirror **first,
  synchronously** (preserving every caller's current semantics),
  then IDB debounced (800 ms, coalesced per key, latest wins).
  Mirror quota failure ⇒ IDB write is immediate (not debounced)
  and meta records `mirrorOk:false`.
- `loadState` preference (`decideLoadSource`, pure + testable):
  IDB only if migrated-verified, parses, and not known-stale.
  **Diverged copies ⇒ localStorage wins** (a direct localStorage
  write bypassing `saveState` is newer than the mirror by
  construction) — *unless* meta proves the mirror is stale
  (`mirrorOk:false`, set on quota) or the caller explicitly passes
  `trustIdbWhenDiverged` (Phase 2 only). One copy corrupt ⇒ the
  other is the recovery path. Loads never mutate storage;
  `repairLocalMirror()` is the explicit write-back step.
- Nothing throws into the app. Every API resolves/returns a result
  object; quota/IDB/corruption events go to
  `configure({onError, onQuota})` callbacks (guarded try/catch).
- Every IDB operation has a timeout (open 5 s, ops 8 s default);
  a wedged/blocked IDB degrades to localStorage, never hangs.
  Writes resolve on transaction **complete**, not request success.
- Freshness inside IDB is a per-key monotonic `seq` (seeded from
  meta across restarts); `savedAt` wall-clock is informational
  only — clock jumps cannot reorder writes.

### Storage layout

- DB `ksri-state` v1, store `kv`.
- `ksri_v1` → envelope `{v:1, key, raw, bytes, hash, seq, savedAt}`
  where `raw` is the exact JSON string (same bytes as localStorage;
  no format change to `ksri_v1` itself).
- `__meta__:ksri_v1` → `{v:1, key, migrated, migratedAt,
  verifiedAt, mirrorOk, seq, savedAt, bytes, hash}`.
- `hash` is FNV-1a — divergence summary only, not security.
  Identity is always exact string equality.

## API (`window.KsriStateStorage`)

| Call | Returns | Notes |
|---|---|---|
| `configure({onError,onQuota,debounceMs,timeoutMs,mirror,localStorage,indexedDB})` | api | Injection points are for Node tests |
| `isIdbAvailable()` / `isLocalAvailable()` | bool | Sync feature-detect |
| `idbGet/idbSet/idbDelete(key[,value])` | Promise | Generic kv wrapper, timeouts, tx-complete writes |
| `migrateFromLocalStorage(key?)` | Promise `{ok, already?, bytes, hash, reason?}` | Verify-then-flag; never deletes local; idempotent; diverged ⇒ re-copy from local (safe direction) |
| `rollbackMigration(key?)` | Promise `{ok}` | Un-trust IDB copy, keep bytes |
| `clearIdbCopy(key?)` | Promise `{ok}` | **Required in `clearAllData()`** |
| `loadStateSync(key?)` | `{ok,source,raw,value,reason}` | Today's boot semantics, parse-guarded; optional drop-in for `load()` internals |
| `loadState(key?, {trustIdbWhenDiverged})` | Promise `{ok,source,raw,value,migrated,diverged,reason,meta}` | Settings/health/recovery in Phase 1 — **not** a boot swap |
| `saveState(key, rawStringOrObject)` | sync `{ok,localOk,mirrorOk,quota,idbScheduled,bytes,done:Promise}` | Mirror first sync, IDB debounced; pass the exact string `save()` already serialised |
| `flush(key?)` / `pendingCount()` | Promise / number | Force debounced writes (pagehide/visibility hooks auto-install on first save) |
| `repairLocalMirror(key?)` | Promise `{ok}` | Explicit IDB→localStorage write-back after recovery |
| `health(key?)` | Promise `{backend,migrated,diverged,mirrorOk,localBytes,idbBytes,quota,usage,persisted,seq,lastSavedAt,lastError,…}` | `quota/usage` are **origin-wide** estimates (incl. Firestore IDB) — label as such |
| `renderHealthHtml(health)` | HTML string | Escaped, plain language, no fake precision |
| `migrationAdviceHtml()` / `BACKUP_FIRST_TEXT` | HTML / text | "Back up first" gate copy |
| `exportBackup(stateObjOrRaw, {download,key})` | `{ok,filename,json,bytes,downloaded}` (+`done` if it must load first) | **State-only** emergency copy, sensitive (contains PIN); Blob download + returned string |
| `verifyBackupJson(json)` | `{ok,reason}` | Parse/format guard |
| Pure helpers | `byteLength, hashRaw, formatBytes, parseGuard, buildEnvelope, validateEnvelope, decideLoadSource, esc` | Node-testable |

`backend` values: `localStorage`,
`localStorage+idb-unverified`, `localStorage+idb-mirror`,
`idb-primary-mirror-stale` (mirror hit quota; IDB is the live copy).

## Integration plan (coordinator; minimal app.js change)

1. **index.html**: add `<script src="state-storage.js"></script>`
   before `app.js` (with the other modules). No other change.
   Behaviour is still identical — nothing calls it yet.
2. **Route `save()`** (the one functional line). In `save()`,
   replace
   `try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { toast('Storage full — some media was not saved'); }`
   with a guarded call that passes the **already-stripped/trimmed**
   serialisation, falling back to today's exact line if the module
   is absent:
   ```js
   var rawState = JSON.stringify(state);
   if (window.KsriStateStorage) {
     var r = window.KsriStateStorage.saveState(KEY, rawState);
     if (!r.ok) toast('Storage full — some media was not saved');
   } else {
     try { localStorage.setItem(KEY, rawState); }
     catch (e) { toast('Storage full — some media was not saved'); }
   }
   ```
   Note the toast semantics improve honestly: mirror-quota with a
   good IDB write no longer claims data was lost (`r.ok` true);
   surface that case once via `configure({onQuota})` in Settings
   health instead of toasting on every save. Keep the strip/trim/
   restore logic around it untouched.
3. **Boot: change nothing.** Keep synchronous `load()`. Do not swap
   state after boot (see rejected alternative 2). Optionally swap
   `load()` internals for `loadStateSync(KEY)` — same timing, same
   result; only do it if tests cover it.
4. **Settings UI** (suggested home: near Chat storage / Chat
   backup): render `health()` via `renderHealthHtml()`, show
   `migrationAdviceHtml()` above a **"Move to larger store"**
   button that calls `migrateFromLocalStorage(KEY)` and reports
   the result truthfully (verified + bytes, or the exact failure
   reason with "nothing was changed"). Gate the button behind the
   backup-first copy; offer `exportBackup(state)` and/or route to
   the existing Chat backup. Re-running migration is safe
   (idempotent / re-syncs from local).
5. **`clearAllData()`**: also `KsriStateStorage.clearIdbCopy(KEY)`
   before reload (await it in the confirm callback). Same for any
   future "erase" path. Restore flows already go through `save()`,
   so they re-mirror automatically once step 2 lands.
6. **Tests**: pure helpers + injected fakes
   (`configure({localStorage: fake, indexedDB: fake})`) cover
   migration verify/rollback, divergence decision matrix, quota
   path (`mirrorOk:false` ⇒ IDB wins), corrupt-refusal, health
   rendering. A fake IDB needs `open/transaction/objectStore`
   with get/put/delete requests + tx `oncomplete`.

### Phase 2 (later, separate decision — not in this module)

Only after Phase 1 has run verified on the phone: set a
`ksri_state_idb_primary` flag **after** a verified migration, and
on the *next* boot, if the flag is set, hold first paint behind a
bounded async init (e.g. existing boot-loading screen, hard timeout
falling back to synchronous localStorage load) that loads via
`loadState(KEY, {trustIdbWhenDiverged:true})` **before** `state` is
hardened/used — which means restructuring app.js top-level state
setup into an init function. That restructure, not the storage, is
the risky part; it needs its own wave + phone proof. Until then
the mirror + quota escape hatch already removes the data-loss
failure mode.

## Risks and honest limits

- **Bypass writes**: any direct `localStorage.setItem('ksri_v1', …)`
  outside `save()` makes the mirror stale. Today `save()` is the
  only writer of `KEY` (audit grep); keep it that way. Divergence
  is detected and local wins, so the failure mode is "mirror
  useless", never "stale data resurrected".
- **Debounce window**: kill the app within 800 ms of a save and the
  IDB copy lags; the synchronous mirror has the data and divergence
  handling keeps load correct. `flush()` on pagehide/hidden shrinks
  but cannot close this on a hard kill. When the mirror is full
  (the case where IDB matters most) writes are immediate, not
  debounced.
- **Both copies, same phone**: this is quota/corruption hardening,
  not backup. Phone loss, app-data clear, or WebView storage
  eviction can take both. `navigator.storage.persisted()` is
  reported in health; requesting persistence is a coordinator
  decision (browser may prompt/deny). Real backup remains Chat
  backup to Documents/Ksri.
- **Estimate honesty**: `navigator.storage.estimate()` is
  origin-wide (Firestore's IDB included); `localBytes`/`idbBytes`
  are measured UTF-8 sizes of the two copies, and localStorage
  quota accounting is engine-specific — treat all of it as
  approximate. Health copy says so.
- **exportBackup sensitivity**: state-only JSON containing the App
  Lock PIN and local chats, unencrypted. Blob download may not
  land in Documents/Ksri in the Capacitor WebView — the returned
  string lets the coordinator save via the existing backup path.
  It is not restorable by the current restore flow; label it an
  emergency copy, never "backup" without the qualifier.
- **IDB availability**: feature-detected per call; private-mode /
  sick-WebView failures degrade to today's behaviour with the
  reason in `health().lastError`. No FCM/Blaze/native code involved.
- **Not proven on phone**: module logic is Node-smoke-tested with
  fakes (migration, divergence, quota, corruption, rollback,
  clear, export). Real WebView IDB behaviour, quota numbers, and
  the Settings flow need on-phone proof after integration.

## Phone test checklist (after integration)

1. Cold open: app boots exactly as before (no delay, chats intact).
2. Settings health shows `localStorage` backend + sizes; run
   "Move to larger store" after a Chat backup → verified message,
   backend becomes `localStorage+idb-mirror`, sizes match.
3. Send/receive messages, change a setting, force-stop, reopen:
   everything present; health shows no divergence.
4. Airplane mode + edits + reopen: still consistent (mirror is
   local; Firestore offline behaviour unchanged).
5. Erase all data → reopen: fresh state, health shows no copies
   (proves `clearIdbCopy` wiring; erased data must not return).
6. (If reproducible) near-full storage: save still succeeds via
   IDB, health shows `idb-primary-mirror-stale`, no false
   "media was not saved" toast.
