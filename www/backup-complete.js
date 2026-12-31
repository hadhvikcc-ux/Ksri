/* ============================================================
   Ksri complete backup stores — www/backup-complete.js
   (docs/BACKUP_COMPLETE.md)

   The chat backup in app.js (backupBuild / backupCollectExport /
   backupValidate, format 'ksri-backup', version 1) carries chats
   plus local notes/todos/events/reminders. It deliberately does
   NOT carry the small per-feature localStorage stores that live
   outside ksri_v1, so restoring on a new phone used to lose
   Learning progress, Maths progress, stickers and the rest.
   This module is the missing piece: it collects those stores so
   the coordinator can attach them to the same backup object as
   `backup.stores`, and merges them back on restore.

   It does not change the backup format or version: `stores` is
   an additive field inside the existing version-1 object.
   Old backups simply have no `stores` field; collect/merge/
   applyMerge all treat that as "nothing extra to restore",
   never as an error. (Coordinator note: backupValidate rebuilds
   the backup through backupBuild, which drops unknown fields —
   so the coordinator must carry `stores` around validation
   itself; see docs/BACKUP_COMPLETE.md.)

   Merge rule — never overwrite newer data. There are no
   per-item timestamps on most of these stores, so "newer" is
   approximated conservatively and idempotently (restoring the
   same file twice changes nothing the second time):
   - objects union by key (done / bookmarks / practiceDays /
     completedById maps keep every id from both sides);
   - numbers keep the max (best scores, streak counts,
     attempts, speedBest) — max, not sum, so a re-restore
     cannot double-count;
   - booleans OR (a lesson done on either phone stays done);
   - arrays union, de-duplicated by id (or chatId+msgId,
     number, text), same-id items merged field by field
     (a mastered Maths mistake stays mastered);
   - strings keep the existing value when there is one,
     unless the containing object carries a newer updatedAt
     (dictation/writing drafts), in which case the newer
     draft's text wins and checklist ticks still union;
   - SM-2 cards (ease/repetitions/…) and test results
     (score/total) are taken whole from the newer/better
     side instead of mixing fields from two attempts;
   - unknown or mismatched shapes keep the existing value
     whenever one is present. Incoming data only fills gaps.
   Settings are the strictest case: existing settings always
   win, incoming settings only fill keys this phone does not
   have, and secrets are stripped from the incoming side
   (below) while this phone's own settings stay untouched.

   Settings / secrets: app.js never exports settings because
   state.settings holds the App Lock PIN (appLockPin) in
   plaintext. collect() therefore only includes settings when
   the coordinator explicitly hands them over via deps, and
   even then sanitizeSettings() strips every PIN / password /
   token / lock key recursively before anything is stored in
   the backup. A backup made with this module can never carry
   the App Lock PIN, and restoring one can never set or change
   a PIN on the receiving phone.

   Load order: before app.js (like global-search.js). No DOM,
   no Firestore, no app globals needed; storage is injectable
   for tests.

   Browser:  window.KsriBackupComplete
   Node:     const BC = require('./backup-complete.js')
   ============================================================ */
(function (global) {
  'use strict';

  /* The per-feature stores outside ksri_v1, in summary order.
     ksri_elder_mode_v1 is owned by www/elder-mode.js. */
  var STORES = [
    'ksri_learning_progress',
    'ksri_learning_practice_v1',
    'ksri_maths_progress_v1',
    'ksri_dictation_v1',
    'ksri_stickers_v1',
    'ksri_message_reminders_v1',
    'ksri_dial_recents_v1',
    'ksri_elder_mode_v1',
    'ksri_ielts_dictionary_v1',
    'ksri_pm_course_v1',
    'ksri_daily_plan_v1',
    'ksri_abacus_v1',
    'ksri_us_vocabulary_v1',
    'ksri_ai_course_v1',
    'ksri_fde_course_v1',
    'ksri_ai_engineer_v1',
    'ksri_city_theme_v1',
    'ksri_profile_photo_v1',
    'ksri_birthdays_v1'
  ];

  var LABELS = {
    ksri_learning_progress: 'English course progress',
    ksri_learning_practice_v1: 'Learning practice & bookmarks',
    ksri_maths_progress_v1: 'Maths progress',
    ksri_dictation_v1: 'Dictation & writing drafts',
    ksri_stickers_v1: 'Sticker packs',
    ksri_message_reminders_v1: 'Message reminders',
    ksri_dial_recents_v1: 'Dial-pad recent numbers',
    ksri_elder_mode_v1: 'Elder mode setting',
    ksri_ielts_dictionary_v1: 'IELTS dictionary bookmarks & quiz',
    ksri_pm_course_v1: 'Product Management course progress',
    ksri_daily_plan_v1: 'Daily learning plan & streak',
    ksri_abacus_v1: 'Abacus course & quick-tricks progress',
    ksri_us_vocabulary_v1: 'US Vocabulary bookmarks & quiz',
    ksri_ai_course_v1: 'AI Agents & GenAI course progress',
    ksri_fde_course_v1: 'Forward Deployed Engineer course progress',
    ksri_ai_engineer_v1: 'AI Engineer Mastery progress & mastered concepts',
    ksri_city_theme_v1: 'Matte finish theme setting',
    ksri_profile_photo_v1: 'Profile photo (this phone copy)',
    ksri_birthdays_v1: 'Birthday reminders',
    settings: 'App settings (never your App Lock PIN)'
  };

  /* Pseudo-key under which sanitized settings travel inside
     `stores`. It is not a localStorage key; applyMerge folds it
     back into ksri_v1 (or hands it to deps.applySettings). */
  var SETTINGS_KEY = 'settings';
  /* Hard ceiling per restored store (improvement sprint
     2026-12-23): a crafted/corrupt backup must not merge an
     arbitrarily large object into localStorage and exhaust
     quota for every later save. Real stores are far below
     this; an oversized one is refused and reported. */
  var MAX_STORE_BYTES = 768 * 1024;
  var STATE_KEY = 'ksri_v1';

  /* Caps the owning features enforce; a merged store must not
     exceed them (the owners also re-sanitize on load). */
  var CAPS = {
    ksri_dial_recents_v1: 12,        /* DIAL_RECENTS_MAX in app.js */
    ksri_message_reminders_v1: 50    /* MAX_REMINDERS in reminders.js */
  };

  var COPY = {
    included: 'Included',
    notIncluded: 'Not in this backup',
    none: 'This backup has no extra app data (it was made by an ' +
      'older version of Ksri) — chats, notes and tasks still ' +
      'restore as before.',
    mergeNote: 'Restoring merges this data with what is already ' +
      'on this phone — progress is never lowered and nothing ' +
      'already here is wiped.'
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }
  function has(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* Deep clone of JSON-shaped data; undefined stays undefined.
     Anything not JSON-shaped (functions etc.) is dropped by the
     round-trip, which is what we want for backup data. */
  function clone(v) {
    if (v === undefined) return undefined;
    try { return JSON.parse(JSON.stringify(v)); }
    catch (e) { return undefined; }
  }

  function storageOf(deps) {
    var d = isObj(deps) ? deps : {};
    if (d.storage && typeof d.storage.getItem === 'function') return d.storage;
    if (d.localStorage && typeof d.localStorage.getItem === 'function') {
      return d.localStorage;
    }
    try {
      if (global && global.localStorage) return global.localStorage;
    } catch (e) { /* blocked storage */ }
    try {
      if (typeof localStorage !== 'undefined') return localStorage;
    } catch (e) { /* blocked storage */ }
    return null;
  }

  function readRaw(deps, key) {
    var d = isObj(deps) ? deps : {};
    try {
      if (typeof d.getItem === 'function') return d.getItem(key);
      var store = storageOf(d);
      return store ? store.getItem(key) : null;
    } catch (e) { return null; }
  }

  /* Parsed value of one store, or undefined when absent/corrupt.
     A corrupt store is reported as not present rather than
     exported as garbage or crashing the backup. */
  function readParsed(deps, key) {
    var raw = readRaw(deps, key);
    if (raw == null) return undefined;
    if (typeof raw !== 'string') return clone(raw); /* mock storage */
    if (!raw) return undefined;
    try { return JSON.parse(raw); } catch (e) { return undefined; }
  }

  /* ---------------- settings sanitising ---------------- */

  /* Keys that must never travel in a backup file, at any depth.
     appLockPin is the known one (state.settings, app.js seed);
     the pattern also covers future lock/password/token fields. */
  var SECRET_KEY_RE = /pin|password|passwd|secret|token|credential|applock|lockpin/i;

  function sanitizeSettings(settings) {
    if (!isObj(settings)) return null;
    var out = {};
    Object.keys(settings).forEach(function (k) {
      if (SECRET_KEY_RE.test(k)) return;
      var v = settings[k];
      if (isObj(v)) {
        var nested = sanitizeSettings(v);
        if (nested) out[k] = nested;
      } else if (Array.isArray(v)) {
        out[k] = v.map(function (item) {
          return isObj(item) ? sanitizeSettings(item) : clone(item);
        }).filter(function (item) { return item !== undefined; });
      } else if (v !== undefined && typeof v !== 'function') {
        out[k] = v;
      }
    });
    return out;
  }

  /* Settings the coordinator explicitly provided, or null.
     Accepted dep shapes: deps.settings, deps.state.settings,
     deps.getSettings(), deps.ksri_v1 (object or JSON string).
     Deliberately NOT read from storage unprompted: exporting
     settings is the coordinator's explicit choice. */
  function settingsFromDeps(deps) {
    var d = isObj(deps) ? deps : {};
    var candidate = null;
    if (isObj(d.settings)) candidate = d.settings;
    else if (isObj(d.state) && isObj(d.state.settings)) {
      candidate = d.state.settings;
    } else if (typeof d.getSettings === 'function') {
      try { candidate = d.getSettings(); } catch (e) { candidate = null; }
    } else if (d.ksri_v1 != null) {
      var parsed = d.ksri_v1;
      if (typeof parsed === 'string') {
        try { parsed = JSON.parse(parsed); } catch (e) { parsed = null; }
      }
      if (isObj(parsed) && isObj(parsed.settings)) candidate = parsed.settings;
      else if (isObj(parsed)) candidate = parsed;
    }
    return isObj(candidate) ? sanitizeSettings(candidate) : null;
  }

  /* ---------------- collect (export side) ---------------- */

  function summaryEntry(key, present) {
    return { key: key, label: LABELS[key] || key, present: !!present };
  }

  /* collect(deps?) -> { stores: {key: parsed}, summary: [...] }
     Reads each STORES key from deps.storage / deps.getItem /
     localStorage. Absent or corrupt stores are omitted from
     `stores` and marked present:false in the summary — a phone
     that never opened Maths simply has no maths store to back
     up, and the summary says so honestly.
     Settings are included (as stores.settings, sanitized) only
     when deps provide them; see settingsFromDeps. */
  function collect(deps) {
    var stores = {};
    var summary = [];
    STORES.forEach(function (key) {
      var parsed = readParsed(deps, key);
      var present = parsed !== undefined && parsed !== null;
      if (present) stores[key] = parsed;
      summary.push(summaryEntry(key, present));
    });
    var settings = settingsFromDeps(deps);
    if (settings) {
      stores[SETTINGS_KEY] = settings;
      summary.push(summaryEntry(SETTINGS_KEY, true));
    }
    return { stores: stores, summary: summary };
  }

  /* Attach collected stores to a backup object built by app.js
     (backupBuild's `backup`, app:'ksri-backup', version:1).
     Returns { backup, summary }; the backup is mutated in
     place (it is a fresh export object) and also returned. */
  function attachToBackup(backup, deps) {
    var collected = collect(deps);
    if (isObj(backup)) backup.stores = collected.stores;
    return { backup: backup, summary: collected.summary };
  }

  /* The stores map inside an incoming backup / collect result /
     bare stores map. Old backups (no `stores` field) and junk
     input yield {} — absence is normal, never an error. */
  function storesFromBackup(incoming) {
    if (!isObj(incoming)) return {};
    if (isObj(incoming.stores)) return incoming.stores;
    /* A bare {key: parsed} map: accept only known keys so a
       whole backup object passed by mistake is not misread. */
    var out = {};
    var known = STORES.concat([SETTINGS_KEY]);
    known.forEach(function (key) {
      if (has(incoming, key)) out[key] = incoming[key];
    });
    return out;
  }

  /* Summary for an incoming backup/stores map, e.g. to show in
     the restore confirmation before anything is written. */
  function summaryFor(incoming) {
    var stores = storesFromBackup(incoming);
    var summary = STORES.map(function (key) {
      return summaryEntry(key, has(stores, key) && stores[key] != null);
    });
    if (has(stores, SETTINGS_KEY) && stores[SETTINGS_KEY] != null) {
      summary.push(summaryEntry(SETTINGS_KEY, true));
    }
    return summary;
  }

  /* ---------------- merge (pure) ---------------- */

  function isCard(v) {
    return isObj(v) && typeof v.ease === 'number' &&
      typeof v.repetitions === 'number';
  }
  function isTestResult(v) {
    return isObj(v) && typeof v.score === 'number' &&
      typeof v.total === 'number';
  }

  /* Identity of an array item for de-duplication, or null when
     the item has no stable identity (then its JSON is used). */
  function itemIdentity(item) {
    if (!isObj(item)) return 'v:' + JSON.stringify(item);
    if (item.id != null && item.id !== '') return 'id:' + str(item.id);
    if (item._id != null && item._id !== '') return 'id:' + str(item._id);
    if (item.chatId && item.msgId) {
      return 'msg:' + str(item.chatId) + ':' + str(item.msgId);
    }
    if (item.number) return 'num:' + str(item.number); /* dial recents */
    if (typeof item.text === 'string' && item.text) return 'text:' + item.text;
    if (typeof item.q === 'string' && item.q) return 'q:' + item.q;
    return 'json:' + JSON.stringify(item);
  }

  function mergeArrays(existing, incoming, preferIncomingStrings) {
    var out = [];
    var indexByIdentity = {};
    function add(item, isIncoming) {
      var identity = itemIdentity(item);
      if (has(indexByIdentity, identity)) {
        var i = indexByIdentity[identity];
        out[i] = isIncoming
          ? mergeValue(out[i], item, preferIncomingStrings, (depth || 0) + 1)
          : out[i];
        return;
      }
      indexByIdentity[identity] = out.length;
      out.push(clone(item));
    }
    existing.forEach(function (item) { add(item, false); });
    incoming.forEach(function (item) { add(item, true); });
    return out;
  }

  /* mergeValue(existing, incoming, preferIncomingStrings)
     The recursive heart of mergeInto. Pure: inputs are never
     mutated and the result shares no references with them. */
  function mergeValue(existing, incoming, preferIncomingStrings, depth) {
    if ((depth || 0) > 12) return clone(existing); /* crafted nesting */
    if (incoming === undefined) return clone(existing);
    if (existing === undefined) return clone(incoming);
    if (existing === null) return clone(incoming);
    if (incoming === null) return clone(existing);

    if (typeof existing === 'number' && typeof incoming === 'number') {
      if (!isFinite(existing)) return incoming;
      if (!isFinite(incoming)) return existing;
      return Math.max(existing, incoming); /* scores / streaks / counts */
    }
    if (typeof existing === 'boolean' && typeof incoming === 'boolean') {
      return existing || incoming; /* done / bookmarks stay done */
    }
    if (typeof existing === 'string' && typeof incoming === 'string') {
      if (preferIncomingStrings) return incoming || existing;
      return existing || incoming;
    }
    if (Array.isArray(existing) && Array.isArray(incoming)) {
      return mergeArrays(existing, incoming, preferIncomingStrings);
    }
    if (isObj(existing) && isObj(incoming)) {
      /* SM-2 card: take the more recently reviewed card whole;
         mixing ease from one phone with interval from another
         would corrupt the schedule. Ties keep existing. */
      if (isCard(existing) && isCard(incoming)) {
        var eAt = Number(existing.lastReviewedAt) || 0;
        var iAt = Number(incoming.lastReviewedAt) || 0;
        if (iAt > eAt) return clone(incoming);
        if (eAt > iAt) return clone(existing);
        return clone(
          (Number(incoming.repetitions) || 0) >
          (Number(existing.repetitions) || 0) ? incoming : existing);
      }
      /* Test result: the better score wins whole, so score and
         total always come from the same attempt. */
      if (isTestResult(existing) && isTestResult(incoming)) {
        if (incoming.score > existing.score) return clone(incoming);
        if (existing.score > incoming.score) return clone(existing);
        return clone((Number(incoming.at) || 0) >
          (Number(existing.at) || 0) ? incoming : existing);
      }
      /* A newer updatedAt (writing drafts) makes the incoming
         strings the current ones; numbers/booleans/objects
         still merge by the rules above, so checklist ticks
         from both sides survive. */
      var prefer = preferIncomingStrings;
      if (typeof existing.updatedAt === 'number' &&
          typeof incoming.updatedAt === 'number') {
        prefer = incoming.updatedAt > existing.updatedAt;
      }
      var out = {};
      var keys = {};
      Object.keys(existing).forEach(function (k) { keys[k] = true; });
      Object.keys(incoming).forEach(function (k) { keys[k] = true; });
      Object.keys(keys).forEach(function (k) {
        out[k] = mergeValue(existing[k], incoming[k], prefer, (depth || 0) + 1);
      });
      return out;
    }
    /* Unknown / mismatched shapes: never overwrite what this
       phone already has. */
    return clone(existing);
  }

  /* Settings merge: existing always wins, incoming only fills
     keys this phone lacks entirely. Only the INCOMING side is
     sanitized, so a hand-edited backup cannot plant a PIN.
     The existing side is this phone's own settings and is
     preserved verbatim — sanitizing it here would delete the
     phone's own App Lock PIN when the merged settings are
     written back. (collect() sanitizes before export, so a
     merged result is never what leaves the phone.) */
  function mergeSettings(existing, incoming) {
    var inc = sanitizeSettings(incoming);
    if (!isObj(existing)) return inc;
    var out = clone(existing) || {};
    if (!inc) return out;
    Object.keys(inc).forEach(function (k) {
      if (!has(out, k)) { out[k] = inc[k]; return; }
      if (isObj(out[k]) && isObj(inc[k])) {
        out[k] = mergeSettings(out[k], inc[k]);
      }
      /* Scalars and arrays already set on this phone stay. */
    });
    return out;
  }

  function capStore(key, value) {
    if (key === 'ksri_dial_recents_v1' && Array.isArray(value)) {
      /* Most recent first, like recordDialRecent keeps it. */
      return value.slice().sort(function (a, b) {
        return (Number(b && b.at) || 0) - (Number(a && a.at) || 0);
      }).slice(0, CAPS[key]);
    }
    if (key === 'ksri_message_reminders_v1' && Array.isArray(value)) {
      return value.slice().sort(function (a, b) {
        return (Number(a && a.at) || 0) - (Number(b && b.at) || 0);
      }).slice(0, CAPS[key]);
    }
    if (key === 'ksri_stickers_v1' && isObj(value)) {
      /* Mirror sanitizeStickerStore's caps (10 packs / 30 a
         pack / 24 recent); the app re-sanitizes on load too. */
      var out = clone(value);
      if (Array.isArray(out.packs)) {
        out.packs = out.packs.slice(0, 10).map(function (p) {
          if (isObj(p) && Array.isArray(p.stickers)) {
            p.stickers = p.stickers.slice(0, 30);
          }
          return p;
        });
      }
      if (Array.isArray(out.recent)) out.recent = out.recent.slice(0, 24);
      return out;
    }
    return value;
  }

  /* mergeInto(existingParsedByKey, incoming) -> merged map
     Pure. `incoming` may be a whole backup object, a collect()
     result, a bare stores map, or an old backup with no stores
     (then the result is just a clone of existing). Only known
     store keys (plus settings) are merged; unknown keys in
     either side are ignored rather than written to storage. */
  function mergeInto(existingParsedByKey, incoming) {
    var existing = isObj(existingParsedByKey) ? existingParsedByKey : {};
    var incomingStores = storesFromBackup(incoming);
    var merged = {};
    STORES.forEach(function (key) {
      if (!has(existing, key) && !has(incomingStores, key)) return;
      merged[key] = capStore(key,
        mergeValue(existing[key], incomingStores[key], false));
    });
    if (has(existing, SETTINGS_KEY) || has(incomingStores, SETTINGS_KEY)) {
      merged[SETTINGS_KEY] = mergeSettings(
        existing[SETTINGS_KEY], incomingStores[SETTINGS_KEY]);
    }
    return merged;
  }

  /* ---------------- apply (restore side) ---------------- */

  /* Current parsed stores from storage, for mergeInto. */
  function readExisting(deps) {
    var existing = {};
    STORES.forEach(function (key) {
      var parsed = readParsed(deps, key);
      if (parsed !== undefined && parsed !== null) existing[key] = parsed;
    });
    return existing;
  }

  function writeParsed(deps, key, value) {
    var d = isObj(deps) ? deps : {};
    try {
      var text = JSON.stringify(value);
      if (typeof d.setItem === 'function') d.setItem(key, text);
      else {
        var store = storageOf(d);
        if (!store) return false;
        store.setItem(key, text);
      }
      /* Read back: a full/blocked store must not be reported
         as restored (same honesty rule as backupVerifyPersisted). */
      return readRaw(d, key) === text;
    } catch (e) { return false; }
  }

  /* Fold merged settings into ksri_v1. Returns false when there
     is no readable ksri_v1 to fold into — inventing a whole app
     state here would be far worse than skipping settings. The
     coordinator should prefer deps.applySettings(settings),
     which can merge into live state and save() properly (the
     state-storage mirror also only sees save() writes). */
  function applySettingsToState(deps, settings) {
    var d = isObj(deps) ? deps : {};
    if (typeof d.applySettings === 'function') {
      try { return d.applySettings(clone(settings)) !== false; }
      catch (e) { return false; }
    }
    var state = readParsed(d, STATE_KEY);
    if (!isObj(state)) return false;
    state.settings = mergeSettings(state.settings, settings);
    return writeParsed(d, STATE_KEY, state);
  }

  /* applyMerge(incoming, deps?) -> summary
     Merges the incoming stores with what is on this phone and
     writes the result to localStorage (deps.storage /
     deps.setItem for tests). Only stores actually present in
     the incoming backup are written; untouched stores are left
     exactly as they were. Each summary entry gains `applied`:
     true only when the write was verified by reading it back.
     An old backup without stores applies nothing and returns
     an all-absent summary — not an error. */
  function applyMerge(incoming, deps) {
    var incomingStores = storesFromBackup(incoming);
    var merged = mergeInto(readExisting(deps), incomingStores);
    var summary = [];
    STORES.forEach(function (key) {
      var present = has(incomingStores, key) && incomingStores[key] != null;
      var entry = summaryEntry(key, present);
      if (present) {
        var serialized = '';
        try { serialized = JSON.stringify(merged[key]) || ''; } catch (e) { serialized = ''; }
        if (!serialized || serialized.length > MAX_STORE_BYTES) {
          entry.applied = false;
          entry.tooLarge = true;
        } else {
          entry.applied = writeParsed(deps, key, merged[key]);
        }
      } else entry.applied = false;
      summary.push(entry);
    });
    if (has(incomingStores, SETTINGS_KEY) &&
        incomingStores[SETTINGS_KEY] != null) {
      var entry = summaryEntry(SETTINGS_KEY, true);
      entry.applied = applySettingsToState(deps, merged[SETTINGS_KEY]);
      summary.push(entry);
    }
    return summary;
  }

  /* ---------------- render helper ---------------- */

  /* summaryHtml(summaryOrCollectOrBackup)
     Rows in the existing backup-list style for the export /
     restore confirmation modals. All text escaped. */
  function summaryHtml(input) {
    var summary = Array.isArray(input) ? input
      : (isObj(input) && Array.isArray(input.summary) ? input.summary
        : summaryFor(input));
    var anyPresent = summary.some(function (e) { return e && e.present; });
    if (!anyPresent) {
      return '<p class="muted small">' + esc(COPY.none) + '</p>';
    }
    var rows = summary.map(function (e) {
      if (!e) return '';
      return '<div><span><b>' + esc(e.label || e.key || '') + '</b> — ' +
        esc(e.present ? COPY.included : COPY.notIncluded) +
        '</span></div>';
    }).join('');
    return '<div class="backup-list backup-stores">' + rows + '</div>' +
      '<p class="muted small">' + esc(COPY.mergeNote) + '</p>';
  }

  var api = {
    STORES: STORES.slice(),
    LABELS: clone(LABELS),
    SETTINGS_KEY: SETTINGS_KEY,
    STATE_KEY: STATE_KEY,
    COPY: COPY,
    MAX_STORE_BYTES: MAX_STORE_BYTES,
    collect: collect,
    attachToBackup: attachToBackup,
    storesFromBackup: storesFromBackup,
    summaryFor: summaryFor,
    mergeInto: mergeInto,
    mergeValue: function (existing, incoming) {
      return mergeValue(existing, incoming, false);
    },
    mergeSettings: mergeSettings,
    sanitizeSettings: sanitizeSettings,
    applyMerge: applyMerge,
    summaryHtml: summaryHtml,
    esc: esc
  };
  global.KsriBackupComplete = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
