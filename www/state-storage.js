/* Ksri — App-state storage hardening (localStorage + IndexedDB mirror).
 *
 * WHY THIS EXISTS
 * The whole app state (settings incl. App Lock PIN, notes, todos,
 * events, reminders, chats with inline media dataUrls, statuses,
 * calls, ...) is one JSON string in localStorage under 'ksri_v1'
 * (www/app.js: KEY, load() ~line 542, save() ~line 479). localStorage
 * is synchronous and small (typically ~5-10 MB per origin in a
 * WebView): when it fills, save() catches the quota error and toasts
 * "Storage full — some media was not saved", i.e. the newest state
 * silently does not persist. IndexedDB has a far larger quota and is
 * the natural home for this blob — but it is ASYNC, and Ksri's boot
 * is synchronous: `var state = load() || seed()` runs at script-eval
 * time and the next ~60 lines harden/normalise that object before
 * anything else runs. Swapping boot to async IDB in one step is the
 * single highest regression risk in the app.
 *
 * THE SAFEST DESIGN (what this module implements — "Phase 1")
 * localStorage stays AUTHORITATIVE and synchronous, exactly as today.
 * IndexedDB becomes a VERIFIED MIRROR:
 *   1. migrateFromLocalStorage() copies the localStorage value into
 *      IDB, reads it back, and only marks it "migrated" if the
 *      read-back is byte-identical (exact string equality) and
 *      parses as JSON. The localStorage copy is NEVER deleted by
 *      this module — it stays as backup/fallback.
 *   2. saveState() writes the localStorage mirror FIRST and
 *      synchronously (so every existing caller keeps today's
 *      "persisted before save() returns" semantics), then writes IDB
 *      debounced/async. If the mirror no longer fits (quota), the
 *      IDB write happens immediately and the meta record notes
 *      mirrorOk:false, so the IDB copy is known-newer.
 *   3. loadState() prefers IDB only when migration was verified AND
 *      the IDB value parses AND it is not known-stale. If the two
 *      copies have DIVERGED (e.g. some code path still wrote
 *      localStorage directly, bypassing saveState), localStorage
 *      wins — unless the meta record proves the mirror is the stale
 *      one (mirrorOk:false). A stale IDB copy must never overwrite
 *      newer local data. Boot itself does NOT need to change at all
 *      in Phase 1: app.js can keep its synchronous load().
 *   4. Nothing here runs on module load: no auto-migration, no
 *      auto-write, no timers until the coordinator calls the API.
 *      Default behaviour is therefore unchanged until integration
 *      opts in, and even then unchanged until a migration verifies.
 * Phase 2 (IDB-primary with an async boot gate) is designed in
 * docs/STATE_STORAGE.md and deliberately NOT implemented here.
 *
 * CORRUPTION RULES (never overwrite a good copy with corrupt data)
 *   - A value that does not JSON-parse (or is empty / 'null' / not an
 *     object, for object keys) is refused by saveState and by
 *     migration; the existing copies are left untouched.
 *   - If the IDB copy is corrupt but localStorage parses, loadState
 *     falls back to localStorage and reports source + reason.
 *   - If localStorage is corrupt but a verified IDB copy parses,
 *     loadState returns the IDB copy (this is the recovery path the
 *     mirror exists for). It does not rewrite localStorage by
 *     itself; the coordinator decides (repairLocalMirror() is
 *     provided for that explicit step).
 *
 * HONEST LIMITS
 *   - The mirror is only as fresh as the last saveState() call. Code
 *     that writes localStorage 'ksri_v1' directly bypasses it;
 *     health()/loadState() detect that as divergence, they cannot
 *     prevent it. Route save() through saveState() (one line).
 *   - Debounced IDB writes can be lost if the app is killed inside
 *     the debounce window; the localStorage mirror (written first,
 *     synchronously) still has the data, and divergence detection
 *     keeps load correct. flush() on pagehide/visibilitychange
 *     shrinks the window; it cannot close it on a hard kill.
 *   - navigator.storage.estimate() is ORIGIN-wide (it includes
 *     Firestore's own IndexedDB), not Ksri-state-only. health()
 *     labels it as such; idbBytes is the measured envelope size.
 *   - exportBackup() is a STATE-ONLY emergency copy (settings, PIN,
 *     notes, local chats...). It is NOT the full chat backup
 *     (Settings -> Chat backup) and it is sensitive: it contains the
 *     App Lock PIN in plaintext, exactly as ksri_v1 does today.
 *   - Blob downloads may not land in Documents/Ksri inside the
 *     Capacitor WebView; exportBackup returns the JSON string too so
 *     the coordinator can route it through the existing backup
 *     file-writing path.
 *
 * This file loads BEFORE app.js. It references no app globals at
 * load time and publishes only window.KsriStateStorage.
 * Pure helpers + injectable storage backends are exported for Node
 * tests: const S = require('./state-storage.js').
 */
(function (global) {
  'use strict';

  var DB_NAME = 'ksri-state';
  var DB_VERSION = 1;
  var STORE_NAME = 'kv';
  var DEFAULT_KEY = 'ksri_v1';
  var META_PREFIX = '__meta__:';
  var ENVELOPE_VERSION = 1;
  var DEFAULT_DEBOUNCE_MS = 800;
  var DEFAULT_TIMEOUT_MS = 8000;
  var OPEN_TIMEOUT_MS = 5000;
  /* localStorage in WebViews is typically ~5-10 MB per origin for ALL
     keys together. Above ~4 MB for ksri_v1 alone the mirror is at
     real risk; health() flags it, it does not block anything. */
  var LOCAL_RISK_BYTES = 4 * 1024 * 1024;

  var BACKUP_FIRST_TEXT =
    'Before moving Ksri data to the larger on-phone store, take a ' +
    'backup first: Settings → Chat backup → Back up now. The move ' +
    'keeps your current copy as a fallback and changes nothing if ' +
    'it cannot verify the new copy — but a backup you hold is the ' +
    'only copy that survives losing the phone.';

  /* ---------------- configuration / injection ---------------- */

  var config = {
    onError: null,        /* function(info) — IDB/quota/corruption events */
    onQuota: null,        /* function(info) — localStorage mirror full */
    debounceMs: DEFAULT_DEBOUNCE_MS,
    timeoutMs: DEFAULT_TIMEOUT_MS,
    mirror: true,         /* keep writing the localStorage mirror */
    localStorage: null,   /* injected fake (tests) */
    indexedDB: null       /* injected fake (tests) */
  };

  function configure(opts) {
    if (!opts || typeof opts !== 'object') return api;
    ['onError', 'onQuota'].forEach(function (k) {
      if (opts[k] === null || typeof opts[k] === 'function') config[k] = opts[k];
    });
    if (typeof opts.debounceMs === 'number' && opts.debounceMs >= 0) config.debounceMs = opts.debounceMs;
    if (typeof opts.timeoutMs === 'number' && opts.timeoutMs > 0) config.timeoutMs = opts.timeoutMs;
    if (typeof opts.mirror === 'boolean') config.mirror = opts.mirror;
    if ('localStorage' in opts) config.localStorage = opts.localStorage || null;
    if ('indexedDB' in opts) { config.indexedDB = opts.indexedDB || null; resetDbCache(); }
    return api;
  }

  function reportError(info) {
    /* Callbacks are coordinator code; a throwing callback must never
       break a save. Swallow deliberately. */
    try { if (config.onError) config.onError(info); } catch (e) { /* ignore */ }
    if (info && info.kind === 'local-quota') {
      try { if (config.onQuota) config.onQuota(info); } catch (e) { /* ignore */ }
    }
  }

  function localStore() {
    if (config.localStorage) return config.localStorage;
    try {
      if (typeof global.localStorage !== 'undefined' && global.localStorage) return global.localStorage;
    } catch (e) { /* access itself can throw in some WebViews */ }
    return null;
  }

  function idbFactory() {
    if (config.indexedDB) return config.indexedDB;
    try {
      if (typeof global.indexedDB !== 'undefined' && global.indexedDB) return global.indexedDB;
    } catch (e) { /* ignore */ }
    return null;
  }

  function isIdbAvailable() { return !!idbFactory(); }

  function isLocalAvailable() {
    var ls = localStore();
    if (!ls) return false;
    try { ls.getItem('__ksri_probe__'); return true; } catch (e) { return false; }
  }

  /* ---------------- pure helpers (Node-testable) ---------------- */

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* UTF-8 byte length estimate. TextEncoder when available; the
     encodeURIComponent trick otherwise. Labelled an estimate in UI:
     localStorage quota accounting is UTF-16-ish and engine-specific,
     so no number here is exact quota consumption. */
  function byteLength(str) {
    if (typeof str !== 'string') return 0;
    try {
      if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(str).length;
    } catch (e) { /* fall through */ }
    try { return unescape(encodeURIComponent(str)).length; } catch (e) { return str.length; }
  }

  /* FNV-1a 32-bit over UTF-16 code units. Divergence detection only —
     NOT a security hash. Two copies are "identical" only on exact
     string equality; the hash is a cheap summary for meta/health. */
  function hashRaw(str) {
    var h = 0x811c9dc5;
    var s = typeof str === 'string' ? str : '';
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return ('0000000' + h.toString(16)).slice(-8);
  }

  function formatBytes(n) {
    if (typeof n !== 'number' || !isFinite(n) || n < 0) return 'unknown';
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(2) + ' MB';
    return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }

  /* Parse guard. Returns {ok, value, reason}. For app state the
     value must be a plain object: 'null', arrays and scalars are
     treated as corrupt for ksri_v1-shaped keys (opts.allowNonObject
     relaxes that for generic keys). */
  function parseGuard(raw, opts) {
    opts = opts || {};
    if (typeof raw !== 'string' || raw === '') return { ok: false, value: null, reason: 'empty' };
    var value;
    try { value = JSON.parse(raw); } catch (e) { return { ok: false, value: null, reason: 'json-parse' }; }
    if (!opts.allowNonObject && (!value || typeof value !== 'object' || Array.isArray(value))) {
      return { ok: false, value: null, reason: 'not-an-object' };
    }
    return { ok: true, value: value, reason: null };
  }

  function buildEnvelope(key, raw, seq, savedAt) {
    return {
      v: ENVELOPE_VERSION,
      key: key,
      raw: raw,
      bytes: byteLength(raw),
      hash: hashRaw(raw),
      seq: seq,
      savedAt: savedAt
    };
  }

  function validateEnvelope(env, key) {
    if (!env || typeof env !== 'object') return { ok: false, reason: 'no-envelope' };
    if (env.v !== ENVELOPE_VERSION) return { ok: false, reason: 'envelope-version' };
    if (key && env.key !== key) return { ok: false, reason: 'envelope-key-mismatch' };
    if (typeof env.raw !== 'string' || env.raw === '') return { ok: false, reason: 'envelope-empty' };
    if (env.hash && env.hash !== hashRaw(env.raw)) return { ok: false, reason: 'envelope-hash-mismatch' };
    var parsed = parseGuard(env.raw);
    if (!parsed.ok) return { ok: false, reason: 'envelope-' + parsed.reason };
    return { ok: true, reason: null, value: parsed.value };
  }

  /* The load decision, pure and testable. Inputs describe both
     copies; output names the winner and why. Rules, in order:
       1. Neither copy usable            -> none.
       2. Only one copy usable           -> that copy (recovery).
       3. Both usable and identical      -> IDB if migrated, else
                                            local (same bytes either
                                            way; source is cosmetic).
       4. Both usable, DIVERGED:
            - meta proves mirror is stale (mirrorOk === false, set
              when a saveState mirror write hit quota) -> IDB.
            - caller explicitly trusts IDB (Phase 2, all writes
              routed through saveState) -> IDB.
            - otherwise -> localStorage. A direct localStorage write
              that bypassed saveState is newer than the mirror by
              construction; preferring IDB here would resurrect
              stale state over newer data. Safety over preference. */
  function decideLoadSource(input) {
    input = input || {};
    var localOk = !!input.localOk, idbOk = !!input.idbOk;
    if (!localOk && !idbOk) return { source: 'none', reason: input.localPresent || input.idbPresent ? 'both-unusable' : 'no-data' };
    if (localOk && !idbOk) return { source: 'localStorage', reason: input.idbPresent ? 'idb-unusable-fallback' : 'idb-absent' };
    if (!localOk && idbOk) return { source: 'idb', reason: input.localPresent ? 'local-unusable-recovery' : 'local-absent' };
    if (input.identical) {
      return input.migrated
        ? { source: 'idb', reason: 'verified-identical' }
        : { source: 'localStorage', reason: 'identical-not-migrated' };
    }
    if (input.mirrorOk === false) return { source: 'idb', reason: 'mirror-known-stale' };
    if (input.trustIdbWhenDiverged) return { source: 'idb', reason: 'caller-trusts-idb' };
    return { source: 'localStorage', reason: 'diverged-local-authoritative' };
  }

  /* ---------------- IndexedDB wrapper ----------------
     Promise-based, no dependencies. Every operation has a timeout:
     a wedged/blocked IDB (another tab holding an upgrade, a sick
     WebView) must degrade to localStorage, never hang boot or a
     save. Writes resolve on transaction COMPLETE, not request
     success — request success alone is not durability. */

  var dbPromise = null;
  var lastError = null; /* {kind, message, at, key} — for health() */

  function noteError(kind, err, key) {
    lastError = {
      kind: kind,
      message: String((err && (err.message || err.name)) || err || kind),
      at: Date.now(),
      key: key || null
    };
    return lastError;
  }

  function withTimeout(promise, ms, kind) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      var timer = setTimeout(function () {
        if (settled) return; settled = true;
        reject(new Error(kind + ' timed out after ' + ms + 'ms'));
      }, ms);
      promise.then(function (v) {
        if (settled) return; settled = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (settled) return; settled = true; clearTimeout(timer); reject(e);
      });
    });
  }

  function resetDbCache() { dbPromise = null; }

  function openDb() {
    if (dbPromise) return dbPromise;
    var factory = idbFactory();
    if (!factory) return Promise.reject(new Error('IndexedDB not available'));
    var p = new Promise(function (resolve, reject) {
      var req;
      try { req = factory.open(DB_NAME, DB_VERSION); }
      catch (e) { reject(e); return; }
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = function () {
        var db = req.result;
        /* If another context upgrades the DB later, close politely
           instead of blocking it forever. */
        db.onversionchange = function () { try { db.close(); } catch (e) { /* ignore */ } resetDbCache(); };
        db.onclose = function () { resetDbCache(); };
        resolve(db);
      };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('IndexedDB open blocked')); };
    });
    dbPromise = withTimeout(p, OPEN_TIMEOUT_MS, 'idb-open').then(function (db) { return db; }, function (e) {
      resetDbCache(); /* a failed open must not poison every retry */
      throw e;
    });
    return dbPromise;
  }

  /* Run fn(store) inside one transaction; resolve with fn's request
     result (or fn's return value) only after tx completes for
     readwrite. fn may issue several requests (value + meta in one
     atomic transaction). */
  function idbTx(mode, fn, kind) {
    var work = openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx;
        try { tx = db.transaction(STORE_NAME, mode); }
        catch (e) { reject(e); return; }
        var result;
        var failed = null;
        /* Resolve only when BOTH the transaction has completed
           (durability) AND fn's promise has settled (the result).
           Either can arrive first; resolving on tx-complete alone
           can hand back undefined. */
        var txDone = false, fnDone = false;
        function maybeResolve() {
          if (!txDone || !fnDone) return;
          if (failed) reject(failed); else resolve(result);
        }
        tx.oncomplete = function () { txDone = true; maybeResolve(); };
        tx.onerror = function () { failed = tx.error || new Error(kind + ' transaction failed'); };
        tx.onabort = function () { reject(failed || tx.error || new Error(kind + ' transaction aborted')); };
        try {
          var store = tx.objectStore(STORE_NAME);
          var out = fn(store, function (v) { result = v; });
          if (out && typeof out.then === 'function') {
            out.then(function (v) { result = v; fnDone = true; maybeResolve(); }, function (e) {
              failed = e; fnDone = true;
              try { tx.abort(); } catch (e2) { reject(e); }
            });
          } else {
            fnDone = true;
          }
        } catch (e) {
          failed = e;
          try { tx.abort(); } catch (e2) { reject(e); }
        }
      });
    });
    return withTimeout(work, config.timeoutMs, kind || 'idb-op');
  }

  function requestToPromise(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB request failed')); };
    });
  }

  function idbGet(key) {
    return idbTx('readonly', function (store) {
      return requestToPromise(store.get(key));
    }, 'idb-get').then(function (v) { return typeof v === 'undefined' ? null : v; });
  }

  function idbSet(key, value) {
    return idbTx('readwrite', function (store) {
      return requestToPromise(store.put(value, key));
    }, 'idb-set').then(function () { return true; });
  }

  function idbDelete(key) {
    return idbTx('readwrite', function (store) {
      return requestToPromise(store.delete(key));
    }, 'idb-delete').then(function () { return true; });
  }

  /* Value + meta in ONE transaction: a crash between the two writes
     can never leave a migrated flag pointing at a missing/stale
     value, or a new value with meta claiming the old one. */
  function idbSetPair(key, envelope, meta) {
    return idbTx('readwrite', function (store) {
      var a = requestToPromise(store.put(envelope, key));
      var b = requestToPromise(store.put(meta, META_PREFIX + key));
      return Promise.all([a, b]);
    }, 'idb-set-pair').then(function () { return true; });
  }

  function idbGetPair(key) {
    return idbTx('readonly', function (store) {
      var a = requestToPromise(store.get(key));
      var b = requestToPromise(store.get(META_PREFIX + key));
      return Promise.all([a, b]).then(function (r) {
        return {
          envelope: typeof r[0] === 'undefined' ? null : r[0],
          meta: typeof r[1] === 'undefined' ? null : r[1]
        };
      });
    }, 'idb-get-pair');
  }

  /* ---------------- localStorage access (guarded) ---------------- */

  function localGet(key) {
    var ls = localStore();
    if (!ls) return { ok: false, raw: null, reason: 'localstorage-unavailable' };
    try {
      var raw = ls.getItem(key);
      return { ok: true, raw: typeof raw === 'string' ? raw : null, reason: null };
    } catch (e) {
      noteError('local-read', e, key);
      return { ok: false, raw: null, reason: 'local-read-failed' };
    }
  }

  function localSet(key, raw) {
    var ls = localStore();
    if (!ls) return { ok: false, reason: 'localstorage-unavailable', quota: false };
    try {
      ls.setItem(key, raw);
      return { ok: true, reason: null, quota: false };
    } catch (e) {
      var name = (e && e.name) || '';
      var quota = name === 'QuotaExceededError' || name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        (e && (e.code === 22 || e.code === 1014));
      noteError(quota ? 'local-quota' : 'local-write', e, key);
      return { ok: false, reason: quota ? 'quota' : 'local-write-failed', quota: quota };
    }
  }

  /* ---------------- sequence numbers ----------------
     seq is the freshness order for IDB writes (savedAt is wall-clock
     and can jump; seq only moves forward within a key). Seeded from
     meta on first use so a restart does not reuse low numbers. */
  var seqByKey = {};
  var metaCache = {}; /* key -> last known meta (best effort) */

  function nextSeq(key, knownMeta) {
    var base = seqByKey[key] || 0;
    if (knownMeta && typeof knownMeta.seq === 'number' && knownMeta.seq > base) base = knownMeta.seq;
    seqByKey[key] = base + 1;
    return seqByKey[key];
  }

  function buildMeta(key, fields) {
    var prev = metaCache[key] || {};
    var meta = {
      v: ENVELOPE_VERSION,
      key: key,
      migrated: !!prev.migrated,
      migratedAt: prev.migratedAt || null,
      verifiedAt: prev.verifiedAt || null,
      mirrorOk: prev.mirrorOk !== false,
      seq: prev.seq || 0,
      savedAt: prev.savedAt || null,
      bytes: prev.bytes || 0,
      hash: prev.hash || null
    };
    Object.keys(fields || {}).forEach(function (k) { meta[k] = fields[k]; });
    metaCache[key] = meta;
    return meta;
  }

  /* ---------------- migration ----------------
     Copy localStorage -> IDB, read back, verify byte-identical +
     JSON-parses, only then is the migrated flag true. The flag and
     value land in one transaction, but the flag is only TRUSTED
     after read-back verification: if verification fails we roll the
     flag back to false (best effort) and report failure. The
     localStorage copy is never deleted here. Any failure leaves
     localStorage authoritative and the app exactly as it was. */
  function migrateFromLocalStorage(key, opts) {
    key = key || DEFAULT_KEY;
    opts = opts || {};
    var started = Date.now();
    function fail(reason, extra) {
      var r = { ok: false, key: key, reason: reason, migrated: false, durationMs: Date.now() - started };
      Object.keys(extra || {}).forEach(function (k) { r[k] = extra[k]; });
      noteError('migrate', new Error(reason), key);
      reportError({ kind: 'migrate-failed', key: key, reason: reason });
      return r;
    }
    if (!isIdbAvailable()) return Promise.resolve(fail('idb-unavailable'));
    var local = localGet(key);
    if (!local.ok) return Promise.resolve(fail(local.reason));
    if (local.raw == null) return Promise.resolve(fail('no-local-value')); /* fresh install: nothing to move */
    var parsed = parseGuard(local.raw, opts);
    if (!parsed.ok) {
      /* Never copy corrupt data over a possibly-good IDB copy. */
      return Promise.resolve(fail('local-corrupt-' + parsed.reason));
    }
    var raw = local.raw;
    return idbGetPair(key).then(function (pair) {
      var existing = validateEnvelope(pair.envelope, key);
      if (pair.meta && pair.meta.migrated && existing.ok && pair.envelope.raw === raw) {
        metaCache[key] = pair.meta;
        return {
          ok: true, key: key, already: true, migrated: true,
          bytes: byteLength(raw), hash: hashRaw(raw),
          durationMs: Date.now() - started
        };
      }
      /* Diverged or first migration: localStorage is authoritative,
         so (re)writing IDB from it is the safe direction. */
      var seq = nextSeq(key, pair.meta);
      var now = Date.now();
      var envelope = buildEnvelope(key, raw, seq, now);
      var meta = buildMeta(key, {
        migrated: true, migratedAt: now, verifiedAt: now,
        mirrorOk: true, seq: seq, savedAt: now,
        bytes: envelope.bytes, hash: envelope.hash
      });
      if (pair.meta) { meta.migratedAt = pair.meta.migratedAt || now; }
      return idbSetPair(key, envelope, meta).then(function () {
        return idbGetPair(key); /* fresh read-back, separate tx */
      }).then(function (back) {
        var check = validateEnvelope(back.envelope, key);
        var identical = !!(back.envelope && back.envelope.raw === raw);
        if (!identical || !check.ok || !back.meta || back.meta.migrated !== true) {
          var reason = !identical ? 'verify-mismatch' : ('verify-' + (check.reason || 'meta'));
          /* Roll the flag back so nothing trusts this copy. The
             value itself is left in place (harmless, untrusted);
             deleting it could destroy the only copy if localStorage
             dies in the same moment. */
          var rollback = buildMeta(key, { migrated: false, verifiedAt: null });
          return idbSet(META_PREFIX + key, rollback).then(function () {
            return fail(reason);
          }, function () { return fail(reason + '-rollback-failed'); });
        }
        metaCache[key] = back.meta;
        return {
          ok: true, key: key, already: false, migrated: true,
          bytes: envelope.bytes, hash: envelope.hash, seq: seq,
          durationMs: Date.now() - started
        };
      });
    }).then(null, function (e) {
      noteError('migrate', e, key);
      return fail('idb-error: ' + String((e && (e.message || e.name)) || e));
    });
  }

  /* Explicitly un-trust the IDB copy (keeps the bytes). Rollback path
     if anything about the mirror looks wrong on the phone. */
  function rollbackMigration(key) {
    key = key || DEFAULT_KEY;
    if (!isIdbAvailable()) return Promise.resolve({ ok: false, key: key, reason: 'idb-unavailable' });
    return idbGetPair(key).then(function (pair) {
      var meta = buildMeta(key, {
        migrated: false, verifiedAt: null,
        seq: pair.meta ? pair.meta.seq : 0,
        savedAt: pair.meta ? pair.meta.savedAt : null,
        bytes: pair.meta ? pair.meta.bytes : 0,
        hash: pair.meta ? pair.meta.hash : null,
        mirrorOk: pair.meta ? pair.meta.mirrorOk !== false : true
      });
      return idbSet(META_PREFIX + key, meta).then(function () {
        return { ok: true, key: key, migrated: false };
      });
    }).then(null, function (e) {
      noteError('rollback', e, key);
      return { ok: false, key: key, reason: 'idb-error: ' + String((e && (e.message || e.name)) || e) };
    });
  }

  /* Delete the IDB copy + meta. REQUIRED integration for
     clearAllData(): erasing localStorage while a verified IDB
     mirror survives would resurrect erased data on a later load. */
  function clearIdbCopy(key) {
    key = key || DEFAULT_KEY;
    delete pendingByKey[key];
    if (!isIdbAvailable()) return Promise.resolve({ ok: false, key: key, reason: 'idb-unavailable' });
    return idbTx('readwrite', function (store) {
      var a = requestToPromise(store.delete(key));
      var b = requestToPromise(store.delete(META_PREFIX + key));
      return Promise.all([a, b]);
    }, 'idb-clear').then(function () {
      delete metaCache[key];
      return { ok: true, key: key };
    }).then(null, function (e) {
      noteError('clear-idb', e, key);
      return { ok: false, key: key, reason: 'idb-error: ' + String((e && (e.message || e.name)) || e) };
    });
  }

  /* ---------------- load ---------------- */

  /* Synchronous boot-compatible read: exactly today's load()
     semantics (localStorage, parse-guarded), no IDB, no surprises.
     Provided so the coordinator can swap load()'s internals without
     changing boot timing; keeping app.js load() as-is is equally
     fine in Phase 1. */
  function loadStateSync(key, opts) {
    key = key || DEFAULT_KEY;
    var local = localGet(key);
    if (!local.ok || local.raw == null) {
      return { ok: false, key: key, source: 'none', raw: null, value: null, reason: local.reason || 'no-data' };
    }
    var parsed = parseGuard(local.raw, opts);
    if (!parsed.ok) {
      return { ok: false, key: key, source: 'none', raw: local.raw, value: null, reason: 'local-corrupt-' + parsed.reason };
    }
    return { ok: true, key: key, source: 'localStorage', raw: local.raw, value: parsed.value, reason: null };
  }

  /* Async load with mirror awareness. Never rejects, never throws.
     Result: {ok, key, source, raw, value, migrated, diverged,
     reason, meta}. See decideLoadSource for the preference rules.
     NOTE: in Phase 1 this is for Settings/health/recovery and for
     verifying the mirror — boot should keep using the synchronous
     localStorage load (docs/STATE_STORAGE.md explains why swapping
     the live state object after boot is unsafe). */
  function loadState(key, opts) {
    key = key || DEFAULT_KEY;
    opts = opts || {};
    var local = localGet(key);
    var localParsed = local.raw != null ? parseGuard(local.raw, opts) : { ok: false, value: null, reason: 'no-data' };
    function finish(pair, idbError) {
      var env = pair ? pair.envelope : null;
      var meta = pair ? pair.meta : null;
      if (meta) metaCache[key] = meta;
      var envCheck = validateEnvelope(env, key);
      var decision = decideLoadSource({
        localPresent: local.raw != null,
        localOk: localParsed.ok,
        idbPresent: !!env,
        idbOk: envCheck.ok,
        identical: !!(envCheck.ok && localParsed.ok && env.raw === local.raw),
        migrated: !!(meta && meta.migrated),
        mirrorOk: meta ? meta.mirrorOk !== false : true,
        trustIdbWhenDiverged: !!opts.trustIdbWhenDiverged
      });
      var diverged = !!(envCheck.ok && localParsed.ok && env.raw !== local.raw);
      var base = {
        key: key, migrated: !!(meta && meta.migrated), diverged: diverged,
        reason: decision.reason, meta: meta || null,
        idbError: idbError || null
      };
      if (decision.source === 'idb') {
        base.ok = true; base.source = 'idb'; base.raw = env.raw; base.value = envCheck.value;
      } else if (decision.source === 'localStorage') {
        base.ok = true; base.source = 'localStorage'; base.raw = local.raw; base.value = localParsed.value;
      } else {
        base.ok = false; base.source = 'none'; base.raw = null; base.value = null;
      }
      return base;
    }
    if (!isIdbAvailable()) return Promise.resolve(finish(null, 'idb-unavailable'));
    return idbGetPair(key).then(function (pair) { return finish(pair, null); }, function (e) {
      noteError('load-idb', e, key);
      return finish(null, String((e && (e.message || e.name)) || e));
    });
  }

  /* Explicit repair: write a verified IDB copy back into
     localStorage (e.g. local copy corrupt, IDB recovered). Separate
     from loadState on purpose — loads must not mutate storage. */
  function repairLocalMirror(key) {
    key = key || DEFAULT_KEY;
    return loadState(key).then(function (r) {
      if (!r.ok || r.source !== 'idb') {
        return { ok: false, key: key, reason: 'no-verified-idb-copy', source: r.source };
      }
      var w = localSet(key, r.raw);
      return { ok: w.ok, key: key, reason: w.reason, bytes: byteLength(r.raw) };
    });
  }

  /* ---------------- save ----------------
     saveState(key, valueOrRaw, opts)
       valueOrRaw: the state object, OR the exact JSON string
       (preferred from app.js save(): it already serialised after
       stripping pending/view-once/trimming — pass that string so
       the persisted bytes are identical to today's).
     Order of writes is the safety story:
       1. Validate (parse guard) — corrupt/empty refused, existing
          copies untouched.
       2. localStorage mirror FIRST, synchronously (unless
          config.mirror=false or opts.mirror=false). Existing
          callers keep "persisted before return" semantics.
       3. IDB write debounced (coalesced per key, latest wins) —
          or immediately if the mirror failed on quota, because
          then IDB is the only place the new state exists.
     Returns synchronously: {ok, key, localOk, mirrorOk, quota,
     idbScheduled, reason, done:Promise<finalResult>}. Never throws;
     quota/IDB failures are reported via configure({onError,onQuota})
     and in the result. `ok` means at least one durable copy holds
     the new value (or the IDB write is scheduled after a good
     mirror write — see done for the final IDB outcome). */
  var pendingByKey = {}; /* key -> {raw, seq, mirrorOk, timer, waiters[]} */
  var flushHooksInstalled = false;

  function installFlushHooks() {
    /* Installed lazily on first saveState: importing this module
       alone changes no behaviour. flush() on hide is best-effort —
       the browser may still kill the page mid-transaction; the
       synchronous localStorage mirror is the real safety net. */
    if (flushHooksInstalled) return;
    flushHooksInstalled = true;
    try {
      if (global.document && global.document.addEventListener) {
        global.document.addEventListener('visibilitychange', function () {
          if (global.document.hidden) flush();
        });
      }
      if (global.addEventListener) {
        global.addEventListener('pagehide', function () { flush(); });
      }
    } catch (e) { /* hooks are best-effort */ }
  }

  function writeIdbNow(key, raw, seq, mirrorOk) {
    var now = Date.now();
    var envelope = buildEnvelope(key, raw, seq, now);
    var fields = {
      seq: seq, savedAt: now, bytes: envelope.bytes,
      hash: envelope.hash, mirrorOk: mirrorOk
    };
    /* Preserve migrated/verifiedAt from cache; if we have never read
       meta this session, read it first so a save cannot accidentally
       clear a verified migration flag. */
    var prepare = metaCache[key]
      ? Promise.resolve(metaCache[key])
      : idbGet(META_PREFIX + key).then(function (m) { if (m) metaCache[key] = m; return m; }, function () { return null; });
    return prepare.then(function () {
      var meta = buildMeta(key, fields);
      return idbSetPair(key, envelope, meta).then(function () {
        return { ok: true, key: key, idbOk: true, seq: seq, bytes: envelope.bytes, mirrorOk: mirrorOk };
      });
    }).then(null, function (e) {
      noteError('save-idb', e, key);
      reportError({ kind: 'idb-write-failed', key: key, message: String((e && (e.message || e.name)) || e) });
      return { ok: false, key: key, idbOk: false, seq: seq, reason: 'idb-error: ' + String((e && (e.message || e.name)) || e) };
    });
  }

  function scheduleIdbWrite(key, raw, seq, mirrorOk, immediate) {
    installFlushHooks();
    var existing = pendingByKey[key];
    if (existing && existing.timer) clearTimeout(existing.timer);
    var waiters = existing ? existing.waiters : [];
    var entry = { raw: raw, seq: seq, mirrorOk: mirrorOk, timer: null, waiters: waiters };
    pendingByKey[key] = entry;
    var done = new Promise(function (resolve) { waiters.push(resolve); });
    function run() {
      if (pendingByKey[key] === entry) delete pendingByKey[key];
      writeIdbNow(key, entry.raw, entry.seq, entry.mirrorOk).then(function (r) {
        entry.waiters.forEach(function (w) { w(r); });
      });
    }
    entry.run = run;
    if (immediate || config.debounceMs === 0) {
      /* Still async (IDB always is), just not debounced. */
      entry.timer = setTimeout(run, 0);
    } else {
      entry.timer = setTimeout(run, config.debounceMs);
    }
    return done;
  }

  /* Force any debounced IDB writes now. Returns a promise for the
     final results; safe to call with nothing pending. */
  function flush(key) {
    var keys = key ? [key] : Object.keys(pendingByKey);
    var jobs = [];
    keys.forEach(function (k) {
      var entry = pendingByKey[k];
      if (!entry) return;
      if (entry.timer) clearTimeout(entry.timer);
      jobs.push(new Promise(function (resolve) { entry.waiters.push(resolve); }));
      entry.run();
    });
    return Promise.all(jobs).then(function (results) {
      return { ok: results.every(function (r) { return r.ok; }), results: results };
    });
  }

  function pendingCount() { return Object.keys(pendingByKey).length; }

  function saveState(key, valueOrRaw, opts) {
    key = key || DEFAULT_KEY;
    opts = opts || {};
    var raw;
    if (typeof valueOrRaw === 'string') {
      raw = valueOrRaw;
    } else {
      try { raw = JSON.stringify(valueOrRaw); }
      catch (e) {
        noteError('save-serialise', e, key);
        reportError({ kind: 'serialise-failed', key: key });
        return { ok: false, key: key, localOk: false, mirrorOk: false, quota: false, idbScheduled: false, reason: 'serialise-failed', done: Promise.resolve({ ok: false, key: key, reason: 'serialise-failed' }) };
      }
    }
    var parsed = parseGuard(raw, opts);
    if (!parsed.ok && !opts.allowCorrupt) {
      /* Refuse: writing this would destroy the last good copy in
         BOTH stores. This is the corrupt-overwrite guard. */
      noteError('save-refused-corrupt', new Error(parsed.reason), key);
      reportError({ kind: 'save-refused-corrupt', key: key, reason: parsed.reason });
      return { ok: false, key: key, localOk: false, mirrorOk: false, quota: false, idbScheduled: false, reason: 'refused-corrupt-' + parsed.reason, done: Promise.resolve({ ok: false, key: key, reason: 'refused-corrupt-' + parsed.reason }) };
    }
    var wantMirror = config.mirror && opts.mirror !== false;
    var local = wantMirror ? localSet(key, raw) : { ok: false, reason: 'mirror-off', quota: false };
    var mirrorOk = wantMirror ? local.ok : false;
    if (wantMirror && !local.ok) {
      reportError({ kind: local.quota ? 'local-quota' : 'local-write-failed', key: key, reason: local.reason, bytes: byteLength(raw) });
    }
    var idbScheduled = false;
    var done;
    if (isIdbAvailable() && opts.idb !== false) {
      var seq = nextSeq(key, metaCache[key]);
      /* Mirror failed (quota) or mirror off: IDB is the only home
         for this value — write now, do not debounce. Meta records
         mirrorOk:false so loadState knows IDB is newer. */
      done = scheduleIdbWrite(key, raw, seq, mirrorOk, !mirrorOk);
      idbScheduled = true;
    } else {
      done = Promise.resolve({ ok: local.ok, key: key, idbOk: false, reason: 'idb-unavailable' });
      if (!local.ok) noteError('save-no-backend', new Error(local.reason || 'no backend'), key);
    }
    return {
      ok: local.ok || idbScheduled,
      key: key,
      localOk: local.ok,
      mirrorOk: mirrorOk,
      quota: !!local.quota,
      idbScheduled: idbScheduled,
      reason: local.ok ? null : local.reason,
      bytes: byteLength(raw),
      done: done
    };
  }

  /* ---------------- health ----------------
     For a Settings indicator. Never rejects. quota/usage are
     ORIGIN-wide estimates (navigator.storage.estimate) — they
     include Firestore's IndexedDB and every other store on the
     origin; the UI must not present them as "Ksri state size".
     localBytes/idbBytes are the measured ksri_v1 copies. */
  function health(key) {
    key = key || DEFAULT_KEY;
    var local = localGet(key);
    var localParsed = local.raw != null ? parseGuard(local.raw) : { ok: false, reason: 'no-data' };
    var out = {
      key: key,
      backend: 'localStorage',
      idbAvailable: isIdbAvailable(),
      localAvailable: isLocalAvailable(),
      migrated: false,
      diverged: false,
      mirrorOk: true,
      localPresent: local.raw != null,
      localOk: localParsed.ok,
      localBytes: local.raw != null ? byteLength(local.raw) : 0,
      localRisk: false,
      idbPresent: false,
      idbOk: false,
      idbBytes: null,
      seq: null,
      lastSavedAt: null,
      migratedAt: null,
      verifiedAt: null,
      quota: null,
      usage: null,
      persisted: null,
      pendingWrites: pendingCount(),
      lastError: lastError
    };
    out.localRisk = out.localBytes >= LOCAL_RISK_BYTES;
    var estimateJob = Promise.resolve(null);
    try {
      if (global.navigator && global.navigator.storage && global.navigator.storage.estimate) {
        estimateJob = global.navigator.storage.estimate().then(function (e) { return e; }, function () { return null; });
      }
    } catch (e) { /* estimate is optional */ }
    var persistedJob = Promise.resolve(null);
    try {
      if (global.navigator && global.navigator.storage && global.navigator.storage.persisted) {
        persistedJob = global.navigator.storage.persisted().then(function (v) { return v; }, function () { return null; });
      }
    } catch (e) { /* optional */ }
    var pairJob = out.idbAvailable
      ? idbGetPair(key).then(function (p) { return p; }, function (e) {
          noteError('health-idb', e, key);
          out.lastError = lastError;
          return null;
        })
      : Promise.resolve(null);
    return Promise.all([pairJob, estimateJob, persistedJob]).then(function (r) {
      var pair = r[0], estimate = r[1];
      if (estimate) {
        out.quota = typeof estimate.quota === 'number' ? estimate.quota : null;
        out.usage = typeof estimate.usage === 'number' ? estimate.usage : null;
      }
      out.persisted = r[2];
      if (pair && pair.envelope) {
        out.idbPresent = true;
        var check = validateEnvelope(pair.envelope, key);
        out.idbOk = check.ok;
        out.idbBytes = typeof pair.envelope.bytes === 'number'
          ? pair.envelope.bytes
          : (typeof pair.envelope.raw === 'string' ? byteLength(pair.envelope.raw) : null);
        out.diverged = !!(check.ok && localParsed.ok && pair.envelope.raw !== local.raw);
      }
      if (pair && pair.meta) {
        metaCache[key] = pair.meta;
        out.migrated = !!pair.meta.migrated;
        out.mirrorOk = pair.meta.mirrorOk !== false;
        out.seq = typeof pair.meta.seq === 'number' ? pair.meta.seq : null;
        out.lastSavedAt = pair.meta.savedAt || null;
        out.migratedAt = pair.meta.migratedAt || null;
        out.verifiedAt = pair.meta.verifiedAt || null;
      }
      if (out.migrated && out.idbOk && !out.mirrorOk) out.backend = 'idb-primary-mirror-stale';
      else if (out.migrated && out.idbOk) out.backend = 'localStorage+idb-mirror';
      else if (out.idbPresent) out.backend = 'localStorage+idb-unverified';
      else out.backend = 'localStorage';
      out.lastError = lastError;
      return out;
    });
  }

  function renderHealthHtml(h) {
    if (!h || typeof h !== 'object') return '<div class="state-storage-health">Storage status unavailable.</div>';
    var lines = [];
    if (!h.localPresent && !h.idbPresent) {
      lines.push('No saved app data on this phone yet.');
    } else if (h.backend === 'idb-primary-mirror-stale') {
      lines.push('App data is saved in the larger on-phone store. The older copy no longer fits, so it is kept only as it was — new data lives in the larger store.');
    } else if (h.backend === 'localStorage+idb-mirror') {
      lines.push('App data is saved in the larger on-phone store, with the original copy kept as a fallback.');
    } else if (h.backend === 'localStorage+idb-unverified') {
      lines.push('App data is in the original store. A copy exists in the larger store but has not been verified, so it is not trusted yet.');
    } else {
      lines.push('App data is in the original on-phone store' + (h.idbAvailable ? '.' : ' (the larger store is not available on this device).'));
    }
    if (h.localPresent) lines.push('Original copy: ' + formatBytes(h.localBytes) + (h.localOk ? '' : ' — WARNING: this copy cannot be read'));
    if (h.idbPresent) lines.push('Larger-store copy: ' + formatBytes(h.idbBytes) + (h.idbOk ? '' : ' — WARNING: this copy cannot be read'));
    if (h.diverged && h.mirrorOk) {
      lines.push('The two copies differ; the original copy is treated as current until they are re-synced.');
    }
    if (h.localRisk && h.backend === 'localStorage') {
      lines.push('This is getting close to the original store\'s size limit. Moving to the larger store is recommended — back up first.');
    }
    if (h.quota != null) {
      lines.push('Phone storage for this app (all stores together, estimate): ' +
        formatBytes(h.usage) + ' used of ' + formatBytes(h.quota) + '.');
    }
    if (h.lastError) {
      lines.push('Last storage problem: ' + h.lastError.kind + ' — ' + h.lastError.message);
    }
    return '<div class="state-storage-health">' + lines.map(function (l) {
      return '<div>' + esc(l) + '</div>';
    }).join('') + '</div>';
  }

  function migrationAdviceHtml() {
    return '<div class="state-storage-advice"><p>' + esc(BACKUP_FIRST_TEXT) + '</p></div>';
  }

  /* ---------------- backup export (state-only) ----------------
     Returns {ok, filename, json, bytes, downloaded, reason}.
     Downloads via Blob when the environment supports it and
     opts.download !== false; always returns the JSON string so the
     coordinator can save it via the existing Documents/Ksri backup
     path (Blob downloads are unreliable in the Capacitor WebView).
     The wrapper is labelled state-only and sensitive on purpose:
     it contains settings + App Lock PIN + local notes/chats, and
     it is NOT a restorable full chat backup. */
  function exportBackup(stateObjOrRaw, opts) {
    opts = opts || {};
    var key = opts.key || DEFAULT_KEY;
    var state = null;
    if (typeof stateObjOrRaw === 'string') {
      var parsed = parseGuard(stateObjOrRaw);
      if (!parsed.ok) return { ok: false, reason: 'corrupt-' + parsed.reason, json: null, downloaded: false };
      state = parsed.value;
    } else if (stateObjOrRaw && typeof stateObjOrRaw === 'object' && !Array.isArray(stateObjOrRaw)) {
      state = stateObjOrRaw;
    } else {
      /* No object handed in: fall back to the stored copy, IDB
         recovery included, via the async path the caller can await
         through .done. Synchronous fields stay empty. */
      var done = loadState(key).then(function (r) {
        if (!r.ok) return { ok: false, reason: r.reason, json: null, downloaded: false };
        return exportBackup(r.value, opts);
      });
      return { ok: false, reason: 'async-load-required', json: null, downloaded: false, done: done };
    }
    var payload = {
      format: 'ksri-state-backup',
      version: 1,
      kind: 'state-only-emergency-copy',
      warning: 'Contains settings, App Lock PIN, notes and local chat state. Keep private. This is not a full chat backup.',
      exportedAt: new Date().toISOString(),
      key: key,
      state: state
    };
    var json;
    try { json = JSON.stringify(payload, null, 2); }
    catch (e) { return { ok: false, reason: 'serialise-failed', json: null, downloaded: false }; }
    var stamp = payload.exportedAt.replace(/[:.]/g, '-').slice(0, 19);
    var filename = 'ksri-state-backup-' + stamp + '.json';
    var downloaded = false;
    if (opts.download !== false) {
      try {
        if (typeof Blob !== 'undefined' && global.document && global.URL && global.URL.createObjectURL) {
          var url = global.URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          var a = global.document.createElement('a');
          a.href = url;
          a.download = filename;
          global.document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(function () { try { global.URL.revokeObjectURL(url); } catch (e) { /* ignore */ } }, 4000);
          downloaded = true;
        }
      } catch (e) {
        noteError('export-download', e, key);
        downloaded = false; /* json is still returned */
      }
    }
    return { ok: true, filename: filename, json: json, bytes: byteLength(json), downloaded: downloaded, reason: null };
  }

  function verifyBackupJson(json) {
    if (typeof json !== 'string' || json === '') return { ok: false, reason: 'empty' };
    var parsed;
    try { parsed = JSON.parse(json); } catch (e) { return { ok: false, reason: 'json-parse' }; }
    if (!parsed || parsed.format !== 'ksri-state-backup') return { ok: false, reason: 'not-a-state-backup' };
    if (!parsed.state || typeof parsed.state !== 'object' || Array.isArray(parsed.state)) {
      return { ok: false, reason: 'no-state-object' };
    }
    return { ok: true, reason: null, key: parsed.key || DEFAULT_KEY, exportedAt: parsed.exportedAt || null };
  }

  /* ---------------- public API ---------------- */

  var api = {
    DB_NAME: DB_NAME,
    STORE_NAME: STORE_NAME,
    DEFAULT_KEY: DEFAULT_KEY,
    BACKUP_FIRST_TEXT: BACKUP_FIRST_TEXT,
    configure: configure,
    isIdbAvailable: isIdbAvailable,
    isLocalAvailable: isLocalAvailable,
    /* IDB wrapper (generic kv; keys are caller-chosen) */
    idbGet: idbGet,
    idbSet: idbSet,
    idbDelete: idbDelete,
    /* state API */
    migrateFromLocalStorage: migrateFromLocalStorage,
    rollbackMigration: rollbackMigration,
    clearIdbCopy: clearIdbCopy,
    loadState: loadState,
    loadStateSync: loadStateSync,
    saveState: saveState,
    flush: flush,
    pendingCount: pendingCount,
    repairLocalMirror: repairLocalMirror,
    health: health,
    renderHealthHtml: renderHealthHtml,
    migrationAdviceHtml: migrationAdviceHtml,
    exportBackup: exportBackup,
    verifyBackupJson: verifyBackupJson,
    /* pure helpers for tests */
    byteLength: byteLength,
    hashRaw: hashRaw,
    formatBytes: formatBytes,
    parseGuard: parseGuard,
    buildEnvelope: buildEnvelope,
    validateEnvelope: validateEnvelope,
    decideLoadSource: decideLoadSource,
    esc: esc
  };

  global.KsriStateStorage = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
