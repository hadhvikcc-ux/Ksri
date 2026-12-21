# Complete backup stores (www/backup-complete.js)

The chat backup carries chats, notes, tasks, events and
reminders — but the per-feature data that lives in its own
localStorage keys outside `ksri_v1` (Learning progress, Maths
progress, stickers, …) was not in the file, so a restore on a
new phone lost it. This module collects those stores so they
travel inside the **same** backup object as an additive
`stores` field, and merges them back on restore without ever
lowering progress already on the phone.

Format is unchanged: `app: 'ksri-backup'`, `version: 1`
(`BACKUP_FORMAT` / `BACKUP_VERSION` in `app.js`). Old backups
have no `stores` field; every entry point treats that as
"nothing extra", never as an error, and the UI copy says so.

## Stores

`KsriBackupComplete.STORES` (summary order):

| Key | Label | Owner / shape |
|---|---|---|
| `ksri_learning_progress` | English course progress | app.js `learningProgress()` — `{lessonId: true}` |
| `ksri_learning_practice_v1` | Learning practice & bookmarks | learning-practice.js — `{version, cards, bookmarks, practiceDays}` |
| `ksri_maths_progress_v1` | Maths progress | maths.js — `{done, tests, speedBest, mistakes, cards}` |
| `ksri_dictation_v1` | Dictation & writing drafts | learning-dictation.js — `{version, dictation, writing}` |
| `ksri_stickers_v1` | Sticker packs | app.js sticker store — `{packs, recent}` |
| `ksri_message_reminders_v1` | Message reminders | reminders.js — `[{id, chatId, msgId, at, …}]` |
| `ksri_dial_recents_v1` | Dial-pad recent numbers | app.js — `[{number, name, at}]` |
| `ksri_elder_mode_v1` | Elder mode setting | elder-mode.js — `{enabled}` |

Plus a pseudo-key `settings` (not a localStorage key) when the
coordinator explicitly provides settings — see Secrets.

## API — `window.KsriBackupComplete` (Node: `require`)

```js
var collected = KsriBackupComplete.collect(deps?);
// -> { stores: {key: parsed, …},
//      summary: [{key, label, present}, …] }
```

- Reads each store from `deps.storage` / `deps.getItem`, else
  `localStorage`. Absent **or corrupt** stores are omitted and
  marked `present: false` — never exported as garbage.
- Settings are included as `stores.settings` **only** when
  deps provide them: `deps.settings`, `deps.state.settings`,
  `deps.getSettings()`, or `deps.ksri_v1` (object/JSON string).
  They are never read from storage unprompted.

```js
var merged = KsriBackupComplete.mergeInto(existingParsedByKey, incoming);
```

Pure (inputs never mutated, result shares no references).
`incoming` may be a whole backup object, a `collect()` result,
a bare stores map, or an old backup without `stores` (result:
clone of existing). Unknown keys are ignored, so a hand-edited
file cannot write arbitrary localStorage keys.

```js
var summary = KsriBackupComplete.applyMerge(incoming, deps?);
// -> [{key, label, present, applied}, …]
```

Merges incoming stores with what is on this phone and writes
only the stores actually present in the backup. `applied` is
true only when the write was verified by reading it back (a
full store is reported, not hidden). `deps.storage` /
`deps.setItem` inject storage for tests;
`deps.applySettings(settings)` overrides how settings are
folded in (preferred — see Integration).

Helpers: `attachToBackup(backup, deps)` → `{backup, summary}`
(sets `backup.stores`), `storesFromBackup(incoming)` → stores
map or `{}`, `summaryFor(incoming)`, `summaryHtml(summary |
collectResult | backup)` (existing `backup-list` row style),
`sanitizeSettings`, `mergeSettings`, `mergeValue`, `LABELS`,
`COPY`.

## Merge rules — never overwrite newer

There are no per-item timestamps on most stores, so "newer" is
approximated conservatively. The merge is **idempotent**:
restoring the same file twice changes nothing the second time.

- Objects union by key — `done` / `bookmarks` / `practiceDays`
  / `completedById` keep every id from both phones.
- Numbers keep the **max** — best scores, `speedBest`,
  attempts, streak counts. Max, not sum, so a re-restore
  cannot double-count attempts.
- Booleans OR — a lesson/topic done on either phone stays
  done; a mastered Maths mistake stays mastered.
- Arrays union, de-duplicated by `id` (else `chatId+msgId`,
  dial `number`, `text`, `q`, else JSON). Same-id items merge
  field by field under these same rules.
- Strings keep the existing value — **unless** the containing
  object has a newer `updatedAt` (writing drafts): then the
  newer draft text wins and checklist ticks still union.
- SM-2 cards (`ease`/`repetitions`/…) are taken whole from
  the more recently reviewed side; test results
  (`score`/`total`) whole from the better score, so fields
  from two attempts are never mixed.
- Unknown or mismatched shapes keep the existing value
  whenever one is present; incoming data only fills gaps.
- Owner caps are re-applied: dial recents 12 (newest first),
  message reminders 50, sticker packs 10 / 30 per pack /
  24 recent. Owners also re-sanitize on load.

Known approximations, stated plainly: a reminder rescheduled
to an *earlier* time on the other phone keeps the later `at`
(numbers max); a deleted bookmark/draft/sticker reappears if
the other phone still has it (union has no tombstones — the
same trade-off as the existing restored-chat merge).

## Secrets — settings and the App Lock PIN

`app.js` never exports settings because `state.settings`
holds `appLockPin` in plaintext. This module keeps that
guarantee while still backing up harmless preferences:

- `sanitizeSettings` strips every key matching
  `pin|password|passwd|secret|token|credential|applock|lockpin`
  recursively before settings enter a backup. A backup made
  with this module **cannot carry the App Lock PIN**.
- On restore, only the *incoming* settings are sanitized (a
  hand-edited file cannot plant a PIN); this phone's existing
  settings — including its own PIN — are preserved verbatim,
  and incoming values only fill keys this phone lacks
  entirely. Restoring can never set, change or delete a PIN,
  and can never widen `closeFriends` (existing array wins).

## Integration (coordinator, app.js)

Load `backup-complete.js` before `app.js` in `index.html`
(like `global-search.js`).

Export — `backupCollectExport` (app.js) builds via
`backupBuild`; `exportBackup` stringifies `built.backup` into
`backupPendingExport.text`, and `backupDeliver` encrypts that
text if a password is set. So stores must be attached
**before** stringifying, ideally inside `backupCollectExport`
so auto-backup (auto-backup.js calls `backupCollectExport`)
gets them too:

```js
var attached = window.KsriBackupComplete.attachToBackup(
  built.backup, { settings: state.settings });
built.storesSummary = attached.summary;
```

Show `summaryHtml(built.storesSummary)` in
`backupShowExportSummary`. Note the file grows by the sticker
store (up to ~1.5M chars) — the existing size line covers it.

Restore — ⚠️ `backupValidate` rebuilds the backup through
`backupBuild`, which **drops unknown fields**, so
`parsed.backup.stores` will be gone. Carry the raw stores
around validation in `backupHandleRestoreText` /
`backupUnlock` (after decrypt, before/at parse):

```js
var rawStores = window.KsriBackupComplete.storesFromBackup(
  JSON.parse(text));            // {} for old backups
// …existing backupParseText flow…
backupPendingRestore = parsed;
backupPendingRestore.stores = rawStores;
```

Show `summaryHtml(rawStores)` in `backupShowRestoreSummary`.
In `confirmBackupRestore`, after the existing chat/local
merge succeeds (and inside the same rollback story — apply
stores only once the chat restore is verified persisted):

```js
var storeSummary = window.KsriBackupComplete.applyMerge(
  { stores: pending.stores }, {
    applySettings: function (settings) {
      // fill-missing already done by the module; merge into
      // live state so save() + state-storage mirror agree
      Object.keys(settings).forEach(function (k) {
        if (!(k in state.settings)) state.settings[k] = settings[k];
      });
      save(); applyTheme(); applyFontSize();
      return true;
    }
  });
```

Then refresh the owners' caches/views: `loadStickerStore(true)`
(sticker cache), `window.KsriReminders.rescheduleAll()`
(restored reminders must be re-armed; long-due ones prune),
`window.KsriElderMode.apply()`, and re-render settings /
Learning hub if open. Maths/dictation/practice/learning
progress are read fresh from localStorage by their owners.
Report any `applied: false` rows honestly in the result modal
instead of claiming a complete restore.

Without `deps.applySettings`, `applyMerge` folds settings
directly into the stored `ksri_v1` JSON — correct on disk,
but live `state.settings` and the state-storage mirror will
overwrite it on the next `save()`, hence the callback above.

## Limits

- Only the eight stores above + sanitized settings. Other
  keys (auto-backup settings, daily word, learning updates,
  voice prefs, resume positions) are deliberately out of
  scope for this wave.
- No tombstones: deletions do not propagate (see above).
- Sticker images travel as their stored data URLs; a backup
  with many stickers is a bigger file, and restoring onto a
  nearly-full phone can fail per-store — `applied` says which.
