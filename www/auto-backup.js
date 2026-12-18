/* Ksri — Automatic scheduled backups (Settings → Chat backup).
 *
 * WHAT THIS IS, HONESTLY: there is no background scheduler here.
 * Android will not reliably wake a closed app without FCM / exact
 * alarms / a native WorkManager job, and Ksri has none of those for
 * this. So an auto-backup runs when the user OPENS Ksri (or brings
 * it back to the foreground) after the scheduled time — never while
 * Ksri is closed or the phone is off, and the UI says exactly that.
 * One local notification is scheduled for a few hours after each
 * slot: if the backup already ran it has been cancelled/rescheduled
 * by then; if Ksri was never opened, it reminds the user to open
 * Ksri so the backup can run. Tapping it just opens the app, which
 * is what triggers the due-check.
 *
 * The backup itself is the manual export, reused exactly:
 * window.backupCollectExport() builds the same 'ksri-backup' v1
 * object (every real chat paged fresh from Firestore, 500/page),
 * window.backupEncryptText() makes the same AES-GCM-256 + PBKDF2
 * envelope when a password is configured, and the file lands in
 * Documents/Ksri like a manual "Save to Documents/Ksri". Restore
 * needs no changes: same format, same password prompt. The only
 * differences are the file name (ksri-auto-backup-…), writing via a
 * temp file + rename so a partial write never replaces the last
 * good backup, and rotation that deletes older AUTO-backup files
 * beyond the keep-last-N count (manual backups are never touched).
 *
 * PASSWORD: a manual export password is typed per export and never
 * stored, so it cannot be reused unattended. Auto-backup therefore
 * has its own explicit choice, made before it can be turned on:
 *   - 'encrypted': the user sets an auto-backup password once. It
 *     is NEVER stored in plaintext. It is wrapped (AES-GCM) with a
 *     non-extractable WebCrypto key kept in IndexedDB; only the
 *     ciphertext sits in localStorage. That stops a casual read of
 *     localStorage (or a copied settings dump) from revealing it,
 *     but it is NOT a hardware keystore: anyone who can unlock the
 *     phone and run code as Ksri could unwrap it. The password's
 *     real job is protecting the backup FILE once it leaves the
 *     phone. The UI says this in plain words. (The App Lock PIN is
 *     not reused: it is 4 digits and stored in plaintext in ksri_v1,
 *     so deriving anything from it would be weaker, not stronger.)
 *   - 'none': the user explicitly chooses unencrypted auto-backups
 *     after a warning. Anyone who gets the file can read the chats.
 *   - 'unset' (default): auto-backup cannot be turned on and
 *     "Back up now" refuses. If a stored password ever fails to
 *     unwrap, the run FAILS — it never silently falls back to a
 *     plain file.
 *
 * QUOTA: every run re-reads every message of every real chat from
 * Firestore, exactly like a manual export (reads ≈ total messages).
 * Daily therefore costs roughly 7× the reads of weekly against the
 * free Spark quota; the card says so. Failed runs are throttled to
 * one attempt per 30 minutes so opening the app repeatedly while
 * offline cannot hammer the quota.
 *
 * Settings/status persist under localStorage 'ksri_auto_backup'
 * (like ksri_daily_word), NOT in state.settings: this module loads
 * before app.js, and password material must never ride along in
 * ksri_v1. Nothing here is exported in a backup file.
 *
 * Integration (coordinator): load before app.js; app.js must
 * publish backupCollectExport, backupEncryptText, esc, ic and
 * openModal on window (KSRI_HANDLERS) and bridge backupBusy like
 * currentChatId, or the mutual exclusion with a manual export is
 * lost in the bundled preview. See docs/AUTO_BACKUP.md.
 *
 * Browser: window.KsriAutoBackup (+ inline-onclick handlers)
 * Node:    const A = require('./auto-backup.js')  (pure logic)
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_auto_backup';
  var REMINDER_ID = 760001;      /* cleanup 730001, calls 740000+, daily word 750000+ */
  var FAILURE_NOTIF_ID = 760002;
  var REMINDER_GRACE_MS = 3 * 60 * 60 * 1000;  /* remind 3h after the slot */
  var RETRY_THROTTLE_MS = 30 * 60 * 1000;      /* min gap after a failed attempt */
  var DEFAULT_TIME = '02:00';
  var DEFAULT_KEEP = 4;
  var WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function pad(n) { return ('0' + n).slice(-2); }
  function appFn(name) {
    try { return (global && typeof global[name] === 'function') ? global[name] : null; }
    catch (e) { return null; }
  }
  function esc(s) {
    var f = appFn('esc');
    if (f) return f(s);
    return String(s == null ? '' : s).replace(/[&<>\"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name) { var f = appFn('ic'); return f ? f(name) : ''; }
  function toast(msg) { var f = appFn('toast'); if (f) f(msg); }
  function toastError(msg) { var f = appFn('toastError') || appFn('toast'); if (f) f(msg); }
  function plainError(err, fallback) {
    var f = appFn('plainError');
    if (f) { try { return f(err, fallback); } catch (e) { /* fall through */ } }
    return (err && err.message) || fallback || 'Something went wrong.';
  }
  function formatSize(bytes) {
    var f = appFn('formatFileSize');
    if (f) { try { return f(bytes); } catch (e) { /* fall through */ } }
    var n = Number(bytes) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }
  function dateLabel(ms) {
    if (!ms) return '';
    try { return new Date(ms).toLocaleString(); } catch (e) { return ''; }
  }
  function byteLength(text) {
    try {
      if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text).length;
    } catch (e) { /* fall through */ }
    try { return unescape(encodeURIComponent(text)).length; } catch (e) { return String(text).length; }
  }
  function plugin(name) {
    var f = appFn('getCapacitorPlugin');
    if (f) { try { var p = f(name); if (p) return p; } catch (e) { /* ignore */ } }
    try {
      var cap = global && global.Capacitor;
      if (cap && cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
      if (cap && cap.registerPlugin) return cap.registerPlugin(name);
    } catch (e) { /* ignore */ }
    return null;
  }
  function isNative() {
    var f = appFn('isNativeApp');
    if (f) { try { return !!f(); } catch (e) { /* fall through */ } }
    try {
      var cap = global && global.Capacitor;
      return !!(cap && cap.isNativePlatform && cap.isNativePlatform());
    } catch (e) { return false; }
  }
  function storage() {
    try { return (global && global.localStorage) || null; } catch (e) { return null; }
  }

  /* ---------------- settings (pure normalise + persistence) ---------------- */

  function defaultSettings() {
    return {
      version: 1, on: false, freq: 'daily', weekday: 0, time: DEFAULT_TIME,
      keep: DEFAULT_KEEP, passwordMode: 'unset', pwWrapped: null,
      anchorAt: 0,          /* slots at/before this never trigger (enable/schedule change) */
      lastAttemptAt: 0, lastSuccessAt: 0, lastFile: '', lastSize: 0,
      lastError: '', lastErrorAt: 0, failures: 0, lastNote: ''
    };
  }
  function normalizeSettings(raw) {
    var s = defaultSettings();
    if (!isObj(raw)) return s;
    s.on = !!raw.on;
    s.freq = raw.freq === 'weekly' ? 'weekly' : 'daily';
    var wd = parseInt(raw.weekday, 10);
    s.weekday = (isFinite(wd) && wd >= 0 && wd <= 6) ? wd : 0;
    if (typeof raw.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(raw.time)) s.time = raw.time;
    var keep = parseInt(raw.keep, 10);
    s.keep = isFinite(keep) ? Math.min(10, Math.max(1, keep)) : DEFAULT_KEEP;
    s.passwordMode = (raw.passwordMode === 'encrypted' || raw.passwordMode === 'none')
      ? raw.passwordMode : 'unset';
    if (isObj(raw.pwWrapped) && typeof raw.pwWrapped.iv === 'string' &&
        typeof raw.pwWrapped.data === 'string' && raw.pwWrapped.data) {
      s.pwWrapped = { iv: raw.pwWrapped.iv, data: raw.pwWrapped.data };
    }
    ['anchorAt', 'lastAttemptAt', 'lastSuccessAt', 'lastSize', 'lastErrorAt', 'failures'].forEach(function (k) {
      var v = Number(raw[k]);
      s[k] = (isFinite(v) && v > 0) ? v : 0;
    });
    s.lastFile = typeof raw.lastFile === 'string' ? raw.lastFile.slice(0, 200) : '';
    s.lastError = typeof raw.lastError === 'string' ? raw.lastError.slice(0, 300) : '';
    s.lastNote = typeof raw.lastNote === 'string' ? raw.lastNote.slice(0, 300) : '';
    return s;
  }
  function loadSettings() {
    var ls = storage();
    if (!ls) return defaultSettings();
    try {
      var raw = ls.getItem(STORAGE_KEY);
      return normalizeSettings(raw ? JSON.parse(raw) : null);
    } catch (e) { return defaultSettings(); }
  }
  function saveSettings(s) {
    var ls = storage();
    if (!ls) return false;
    try { ls.setItem(STORAGE_KEY, JSON.stringify(normalizeSettings(s))); return true; }
    catch (e) { return false; }
  }

  /* ---------------- scheduling (pure) ----------------
   * A "slot" is the scheduled local time on a scheduled day.
   * Due = the latest slot is after the anchor (when the schedule
   * was set) and after the last success, and the failure throttle
   * has passed. Missed slots collapse into ONE catch-up run. */

  function parseTime(time) {
    var p = String(time || DEFAULT_TIME).split(':');
    var h = parseInt(p[0], 10), m = parseInt(p[1], 10);
    return { hour: isFinite(h) ? Math.min(23, Math.max(0, h)) : 2,
             minute: isFinite(m) ? Math.min(59, Math.max(0, m)) : 0 };
  }
  function slotOnDay(s, baseDate, dayOffset) {
    var t = parseTime(s.time);
    return new Date(baseDate.getFullYear(), baseDate.getMonth(),
      baseDate.getDate() + (dayOffset || 0), t.hour, t.minute, 0, 0).getTime();
  }
  function latestSlotMs(s, nowMs) {
    var now = new Date(nowMs);
    if (s.freq !== 'weekly') {
      var today = slotOnDay(s, now, 0);
      return today <= nowMs ? today : slotOnDay(s, now, -1);
    }
    var back = (now.getDay() - s.weekday + 7) % 7;
    var cand = slotOnDay(s, now, -back);
    return cand <= nowMs ? cand : slotOnDay(s, now, -back - 7);
  }
  function nextSlotMs(s, nowMs) {
    var now = new Date(nowMs);
    if (s.freq !== 'weekly') {
      var today = slotOnDay(s, now, 0);
      return today > nowMs ? today : slotOnDay(s, now, 1);
    }
    var fwd = (s.weekday - now.getDay() + 7) % 7;
    var cand = slotOnDay(s, now, fwd);
    return cand > nowMs ? cand : slotOnDay(s, now, fwd + 7);
  }
  function dueInfo(s, nowMs) {
    var latest = latestSlotMs(s, nowMs);
    var next = nextSlotMs(s, nowMs);
    var info = { due: false, reason: 'off', latestSlot: latest, nextSlot: next };
    if (!s.on) return info;
    if (latest <= (s.anchorAt || 0)) { info.reason = 'before-anchor'; return info; }
    if (latest <= (s.lastSuccessAt || 0)) { info.reason = 'already-done'; return info; }
    if (s.lastAttemptAt && nowMs - s.lastAttemptAt < RETRY_THROTTLE_MS &&
        s.lastAttemptAt >= latest) {
      info.reason = 'throttled';
      info.retryAt = s.lastAttemptAt + RETRY_THROTTLE_MS;
      return info;
    }
    info.due = true; info.reason = 'due';
    return info;
  }
  /* When the overdue reminder should fire, or null. After a run
   * this is re-armed for the next slot; while a slot is unmet it
   * is slot+grace (or a few hours from now if that already passed
   * and the run just failed). */
  function reminderMs(s, nowMs) {
    if (!s.on) return null;
    var info = dueInfo(s, nowMs);
    var unmet = info.latestSlot > (s.anchorAt || 0) && info.latestSlot > (s.lastSuccessAt || 0);
    if (unmet) return Math.max(info.latestSlot + REMINDER_GRACE_MS, nowMs + REMINDER_GRACE_MS);
    return info.nextSlot + REMINDER_GRACE_MS;
  }

  /* ---------------- file naming + rotation (pure) ---------------- */

  var AUTO_RE = /^ksri-auto-backup-(\d{8})-(\d{4})(?:-(\d+))?(-encrypted)?\.json$/;
  var AUTO_TMP_RE = /^\.ksri-auto-backup-.*\.tmp$/;
  function fileNameFor(date, encrypted, suffix) {
    var d = date instanceof Date ? date : new Date(date);
    return 'ksri-auto-backup-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
      '-' + pad(d.getHours()) + pad(d.getMinutes()) +
      (suffix ? '-' + suffix : '') + (encrypted ? '-encrypted' : '') + '.json';
  }
  function isAutoBackupFile(name) { return AUTO_RE.test(String(name || '')); }
  function isAutoTempFile(name) { return AUTO_TMP_RE.test(String(name || '')); }
  function autoNameKey(name) {
    var m = AUTO_RE.exec(String(name || ''));
    if (!m) return '';
    /* Sortable: date+time, then same-minute suffix (no suffix = first). */
    return m[1] + m[2] + '-' + pad(parseInt(m[3] || '1', 10));
  }
  /* planRotation(names, keep, protectName) -> {keep:[], remove:[]}
   * Only auto-backup names are ever considered; manual backups and
   * everything else in Documents/Ksri are invisible here. The file
   * just written is always kept, even if the phone clock moved. */
  function planRotation(names, keep, protectName) {
    var autos = (names || []).map(String).filter(isAutoBackupFile);
    autos.sort(function (a, b) {
      var ka = autoNameKey(a), kb = autoNameKey(b);
      return ka < kb ? 1 : ka > kb ? -1 : (a < b ? 1 : -1);
    });
    var n = Math.min(10, Math.max(1, parseInt(keep, 10) || DEFAULT_KEEP));
    var keepList = [];
    if (protectName && autos.indexOf(protectName) !== -1) keepList.push(protectName);
    autos.forEach(function (name) {
      if (keepList.length < n && keepList.indexOf(name) === -1) keepList.push(name);
    });
    return {
      keep: keepList,
      remove: autos.filter(function (name) { return keepList.indexOf(name) === -1; })
    };
  }

  /* ---------------- password decision (pure) ---------------- */

  function passwordDecision(s) {
    if (s.passwordMode === 'encrypted') {
      if (s.pwWrapped) return { action: 'encrypt', ok: true };
      return { action: 'block', ok: false,
        error: 'Auto-backup is set to use a password, but no password is saved on this phone. ' +
          'Set one in Chat backup → Automatic backup. No backup was made.' };
    }
    if (s.passwordMode === 'none') return { action: 'plain', ok: true };
    return { action: 'block', ok: false,
      error: 'Choose first whether automatic backups use a password or not, ' +
        'in Chat backup → Automatic backup. No backup was made.' };
  }
  function validateEnable(s, native) {
    if (!native) {
      return { ok: false, error: 'Automatic backup needs the installed Android app — ' +
        'it saves into Documents/Ksri, which the web version cannot do. ' +
        'You can still export a backup manually.' };
    }
    var d = passwordDecision(s);
    if (!d.ok) return { ok: false, error: d.error };
    return { ok: true };
  }

  /* Fold a run result into settings (pure; caller persists). */
  function applyResult(s, result, nowMs) {
    var out = normalizeSettings(s);
    out.lastAttemptAt = nowMs;
    if (result && result.ok) {
      out.lastSuccessAt = nowMs;
      out.lastFile = result.fileName || '';
      out.lastSize = result.size || 0;
      out.lastError = ''; out.lastErrorAt = 0; out.failures = 0;
      out.lastNote = result.note || '';
    } else {
      out.lastError = String((result && result.error) || 'Auto-backup failed.').slice(0, 300);
      out.lastErrorAt = nowMs;
      out.failures = (out.failures || 0) + 1;
      out.lastNote = '';
    }
    return out;
  }

  /* ---------------- stored-password wrapping ----------------
   * AES-GCM with a non-extractable key in IndexedDB; only the
   * ciphertext is in localStorage. See the header for exactly
   * what this does and does not protect against. */

  function subtle() {
    try {
      var c = global && global.crypto;
      return (c && c.subtle) ? c : null;
    } catch (e) { return null; }
  }
  function bytesToB64(bytes) {
    var bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }
  function b64ToBytes(b64) {
    var bin = atob(String(b64 || ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }
  function textToBytes(text) {
    if (typeof TextEncoder !== 'undefined') return new TextEncoder().encode(text);
    var utf8 = unescape(encodeURIComponent(text));
    var bytes = new Uint8Array(utf8.length);
    for (var i = 0; i < utf8.length; i++) bytes[i] = utf8.charCodeAt(i);
    return bytes;
  }
  function bytesToText(bytes) {
    if (typeof TextDecoder !== 'undefined') return new TextDecoder().decode(bytes);
    var bin = '';
    for (var i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(bin));
  }
  /* Wrap/unwrap with an explicit key — separated so tests can
   * round-trip with a throwaway key and no IndexedDB. */
  function wrapWithKey(key, password) {
    var c = subtle();
    if (!c) return Promise.reject(new Error('Password protection is not available on this device.'));
    var iv = c.getRandomValues(new Uint8Array(12));
    return c.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, textToBytes(password))
      .then(function (cipher) {
        return { iv: bytesToB64(iv), data: bytesToB64(new Uint8Array(cipher)) };
      });
  }
  function unwrapWithKey(key, wrapped) {
    var c = subtle();
    if (!c || !wrapped) {
      return Promise.reject(new Error('The saved auto-backup password could not be read on this phone.'));
    }
    var iv, data;
    try { iv = b64ToBytes(wrapped.iv); data = b64ToBytes(wrapped.data); }
    catch (e) {
      return Promise.reject(new Error('The saved auto-backup password is damaged. Set it again in Chat backup → Automatic backup.'));
    }
    return c.subtle.decrypt({ name: 'AES-GCM', iv: iv }, key, data)
      .then(function (plain) { return bytesToText(new Uint8Array(plain)); })
      .catch(function () {
        var e = new Error('The saved auto-backup password could not be unlocked on this phone. ' +
          'Set it again in Chat backup → Automatic backup. No backup was made.');
        e.code = 'pw-unwrap';
        throw e;
      });
  }
  var wrapKeyPromise = null;
  function getWrapKey() {
    if (wrapKeyPromise) return wrapKeyPromise;
    var c = subtle();
    if (!c || typeof indexedDB === 'undefined') {
      return Promise.reject(new Error('Saving an auto-backup password is not available on this device.'));
    }
    wrapKeyPromise = new Promise(function (resolve, reject) {
      var open = indexedDB.open('ksri-auto-backup', 1);
      open.onupgradeneeded = function () {
        try { open.result.createObjectStore('keys'); } catch (e) { /* exists */ }
      };
      open.onerror = function () { reject(new Error('Could not open secure storage on this phone.')); };
      open.onsuccess = function () {
        var db = open.result;
        var tx = db.transaction('keys', 'readwrite');
        var store = tx.objectStore('keys');
        var get = store.get('wrapKey');
        get.onerror = function () { reject(new Error('Could not read secure storage on this phone.')); };
        get.onsuccess = function () {
          if (get.result) { resolve(get.result); return; }
          c.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
            .then(function (key) {
              try { store.put(key, 'wrapKey'); } catch (e) { /* key still usable this session */ }
              resolve(key);
            }, reject);
        };
      };
    }).catch(function (err) { wrapKeyPromise = null; throw err; });
    return wrapKeyPromise;
  }
  function storePassword(password) {
    return getWrapKey().then(function (key) { return wrapWithKey(key, password); });
  }
  function readStoredPassword(s) {
    return getWrapKey().then(function (key) { return unwrapWithKey(key, s.pwWrapped); });
  }

  /* ---------------- local notifications ----------------
   * Same pattern as the daily word / cleanup reminder: fixed ids,
   * cancel-first, check-only permission except on the explicit
   * turn-on tap. A denied permission never blocks the backup
   * itself — it only means no reminder/failure notification. */

  function notifPermission(ask) {
    var p = plugin('LocalNotifications');
    if (!p) return Promise.resolve(false);
    var check = p.checkPermissions ? p.checkPermissions() : Promise.resolve({ display: 'prompt' });
    return Promise.resolve(check).then(function (res) {
      if (res && res.display === 'granted') return true;
      if (!ask || !p.requestPermissions) return false;
      return Promise.resolve(p.requestPermissions()).then(function (r2) {
        return !!(r2 && r2.display === 'granted');
      });
    }).catch(function () { return false; });
  }
  function cancelReminder() {
    var p = plugin('LocalNotifications');
    if (!p || !p.cancel) return Promise.resolve();
    return Promise.resolve(p.cancel({ notifications: [{ id: REMINDER_ID }] }))
      .catch(function () { /* tray unavailable */ });
  }
  function scheduleReminder() {
    var s = loadSettings();
    var at = reminderMs(s, Date.now());
    var p = plugin('LocalNotifications');
    if (!p || !p.schedule) return Promise.resolve(false);
    if (!at) return cancelReminder().then(function () { return false; });
    return notifPermission(false).then(function (granted) {
      if (!granted) return cancelReminder().then(function () { return false; });
      return cancelReminder().then(function () {
        return p.schedule({ notifications: [{
          id: REMINDER_ID,
          title: 'Automatic backup is due',
          body: 'Open Ksri and keep it open for a moment — your automatic backup runs when Ksri opens.',
          schedule: { at: new Date(at), allowWhileIdle: true },
          isExactNotification: false,
          extra: { kind: 'auto-backup' }
        }] });
      }).then(function () { return true; });
    }).catch(function () { return false; });
  }
  function notifyFailure(message) {
    var p = plugin('LocalNotifications');
    if (!p || !p.schedule) return Promise.resolve(false);
    return notifPermission(false).then(function (granted) {
      if (!granted) return false;
      return p.schedule({ notifications: [{
        id: FAILURE_NOTIF_ID,
        title: 'Automatic backup did not finish',
        body: String(message || 'Open Ksri → Settings → Chat backup for details.').slice(0, 180),
        extra: { kind: 'auto-backup' }
      }] }).then(function () { return true; });
    }).catch(function () { return false; });
  }

  /* ---------------- execution ---------------- */

  var runInFlight = null;
  var retryTimer = null;

  function signedIn() {
    try { return !!(global.KsriFirebase && global.KsriFirebase.user); }
    catch (e) { return false; }
  }
  function setStatusLine(text) {
    try {
      var el = global.document && global.document.getElementById('auto-backup-status');
      if (el) el.textContent = text;
    } catch (e) { /* card not on screen */ }
  }
  function refreshCardIfOpen() {
    try {
      var doc = global.document;
      if (!doc || !doc.getElementById('auto-backup-card')) return;
      /* Never wipe a password the user is typing in either form. */
      var fields = ['backup-password', 'backup-password2', 'auto-backup-pw', 'auto-backup-pw2'];
      for (var i = 0; i < fields.length; i++) {
        var el = doc.getElementById(fields[i]);
        if (el && el.value) return;
      }
      var open = appFn('openBackup');
      if (open) open();
    } catch (e) { /* ignore */ }
  }
  function armRetryTimer() {
    if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
    var s = loadSettings();
    if (!s.on) return;
    /* While Ksri stays open, retry once the throttle passes (e.g.
     * the connection comes back). Closing Ksri cancels this —
     * the next open checks again, which is the stated behaviour. */
    retryTimer = setTimeout(function () {
      retryTimer = null;
      maybeAutoBackup('retry');
    }, RETRY_THROTTLE_MS + 1000);
    if (retryTimer && retryTimer.unref) retryTimer.unref();  /* Node tests */
  }

  function uniqueFinalName(fs, baseName) {
    /* Same-minute runs (Back up now twice) get -2, -3, … instead
     * of overwriting the backup made a moment ago. */
    var stem = baseName.replace(/(-encrypted)?\.json$/, '');
    var enc = /-encrypted\.json$/.test(baseName);
    var tryName = function (suffix) {
      var name = stem + (suffix ? '-' + suffix : '') + (enc ? '-encrypted' : '') + '.json';
      return Promise.resolve(fs.stat({ path: 'Ksri/' + name, directory: 'DOCUMENTS' }))
        .then(function () { return tryName((suffix || 1) + 1); })
        .catch(function () { return name; });
    };
    if (!fs.stat) return Promise.resolve(baseName);
    return tryName(0);
  }
  function writeAtomically(fs, text, encrypted) {
    if (!fs.writeFile || !fs.rename) {
      return Promise.reject(new Error('File saving is not available in this build.'));
    }
    var expected = byteLength(text);
    return uniqueFinalName(fs, fileNameFor(new Date(), encrypted)).then(function (finalName) {
      var tmpName = '.ksri-auto-backup-' + Date.now() + '.tmp';
      var cleanup = function () {
        if (!fs.deleteFile) return Promise.resolve();
        return Promise.resolve(fs.deleteFile({ path: 'Ksri/' + tmpName, directory: 'DOCUMENTS' }))
          .catch(function () { /* already gone */ });
      };
      return Promise.resolve(fs.writeFile({
        path: 'Ksri/' + tmpName, data: text, directory: 'DOCUMENTS',
        recursive: true, encoding: 'utf8'
      })).then(function () {
        if (!fs.stat) return null;
        return fs.stat({ path: 'Ksri/' + tmpName, directory: 'DOCUMENTS' }).then(function (st) {
          var size = st && Number(st.size);
          if (!size || size !== expected) {
            throw new Error('The backup file did not finish writing, so it was thrown away. ' +
              'Your previous backup is untouched.');
          }
          return null;
        });
      }).then(function () {
        return fs.rename({
          from: 'Ksri/' + tmpName, to: 'Ksri/' + finalName,
          directory: 'DOCUMENTS', toDirectory: 'DOCUMENTS'
        });
      }).then(function () {
        return { fileName: finalName, size: expected };
      }).catch(function (err) {
        return cleanup().then(function () {
          if (err && /did not finish writing/.test(err.message || '')) throw err;
          var e = new Error('Could not save the backup into Documents/Ksri on this phone. ' +
            'No new backup was made; your previous backup is untouched.');
          e.code = 'write-failed';
          throw e;
        });
      });
    });
  }
  function rotate(fs, keep, protectName) {
    if (!fs.readdir || !fs.deleteFile) {
      return Promise.resolve('Old auto-backups could not be cleaned up in this build.');
    }
    return Promise.resolve(fs.readdir({ path: 'Ksri', directory: 'DOCUMENTS' }))
      .then(function (res) {
        var names = ((res && res.files) || []).map(function (f) {
          return typeof f === 'string' ? f : (f && f.name) || '';
        }).filter(Boolean);
        var plan = planRotation(names, keep, protectName);
        var staleTmp = names.filter(isAutoTempFile);
        var failed = 0;
        var chain = Promise.resolve();
        plan.remove.concat(staleTmp).forEach(function (name) {
          chain = chain.then(function () {
            return Promise.resolve(fs.deleteFile({ path: 'Ksri/' + name, directory: 'DOCUMENTS' }))
              .catch(function () { failed++; });
          });
        });
        return chain.then(function () {
          return failed
            ? failed + ' old auto-backup file(s) could not be deleted — check Documents/Ksri.'
            : '';
        });
      })
      .catch(function () {
        return 'Old auto-backups could not be listed, so none were deleted.';
      });
  }

  /* runAutoBackup('due'|'manual') -> Promise<result>
   * Never rejects: every outcome is folded into persisted status. */
  function runAutoBackup(reason) {
    if (runInFlight) return runInFlight;
    var manual = reason === 'manual';
    var s = loadSettings();
    var fail = function (message) {
      var result = { ok: false, error: message };
      saveSettings(applyResult(loadSettings(), result, Date.now()));
      setStatusLine(statusText(loadSettings()));
      if (manual) toastError(message);
      else notifyFailure(message);
      armRetryTimer();
      refreshCardIfOpen();
      return scheduleReminder().then(function () { return result; });
    };
    if (!isNative()) {
      return Promise.resolve(fail('Automatic backup needs the installed Android app — ' +
        'it saves into Documents/Ksri. No backup was made.'));
    }
    var decision = passwordDecision(s);
    if (!decision.ok) return Promise.resolve(fail(decision.error));
    var collect = appFn('backupCollectExport');
    var encrypt = appFn('backupEncryptText');
    if (!collect || (decision.action === 'encrypt' && !encrypt)) {
      return Promise.resolve(fail('The backup engine is not available in this build. No backup was made.'));
    }
    if (global.backupBusy) {
      /* A manual export/restore is running. Not a failure: do not
       * record an attempt, do not notify; the next check retries. */
      if (manual) toastError('Another backup or restore is already running — wait for it to finish.');
      return Promise.resolve({ ok: false, skipped: 'backup-busy' });
    }
    var fs = plugin('Filesystem');
    if (!fs) return Promise.resolve(fail('File saving is not available in this build. No backup was made.'));

    global.backupBusy = true;  /* mutual exclusion with manual export/restore */
    setStatusLine('Automatic backup running — keep Ksri open until it finishes…');
    var release = function () { global.backupBusy = false; runInFlight = null; };

    runInFlight = Promise.resolve()
      .then(function () { return collect(function () { /* silent: no modal hijack */ }); })
      .then(function (built) {
        if (built && built.fromCacheChats && built.fromCacheChats.length) {
          /* Read from the offline copy: recent messages may be
           * missing. A manual export warns and lets the user
           * decide; unattended, writing it would silently replace
           * a complete backup with an incomplete one. Fail and
           * retry instead. */
          var e = new Error('Ksri could not reach the server, so chats were read from the ' +
            'offline copy and recent messages may be missing. No backup was made — ' +
            'it will try again next time Ksri opens with a connection.');
          e.code = 'offline-copy';
          throw e;
        }
        var text = JSON.stringify(built.backup, null, 2);
        var note = '';
        if (built && built.truncatedChats && built.truncatedChats.length) {
          note = 'Only the first part of these very long chats could be read: ' +
            built.truncatedChats.join(', ') + '.';
        }
        if (decision.action !== 'encrypt') {
          return { text: text, encrypted: false, note: note };
        }
        return readStoredPassword(loadSettings())
          .then(function (password) { return encrypt(text, password); })
          .then(function (envelope) {
            return { text: JSON.stringify(envelope, null, 2), encrypted: true, note: note };
          });
      })
      .then(function (file) {
        return writeAtomically(fs, file.text, file.encrypted)
          .then(function (written) {
            return rotate(fs, loadSettings().keep, written.fileName)
              .then(function (rotationWarning) {
                return { written: written, note: [file.note, rotationWarning].filter(Boolean).join(' ') };
              });
          });
      })
      .then(function (done) {
        var result = { ok: true, fileName: done.written.fileName,
          size: done.written.size, note: done.note };
        saveSettings(applyResult(loadSettings(), result, Date.now()));
        release();
        setStatusLine(statusText(loadSettings()));
        if (manual) {
          toast('Auto-backup saved: ' + result.fileName + ' (' + formatSize(result.size) + ')');
        }
        refreshCardIfOpen();
        return scheduleReminder().then(function () { return result; });
      })
      .catch(function (err) {
        release();
        return fail(plainError(err, 'Automatic backup failed. No backup was made.'));
      });
    return runInFlight;
  }

  /* Due-check entry point for enterApp / foreground / unlock.
   * Cheap when off or not due; never prompts, never toasts. */
  function maybeAutoBackup(reason) {
    try {
      var s = loadSettings();
      if (!s.on) return Promise.resolve({ ok: false, skipped: 'off' });
      if (!signedIn()) return Promise.resolve({ ok: false, skipped: 'signed-out' });
      var needsUnlock = appFn('appLockNeedsUnlock');
      if (needsUnlock && needsUnlock()) {
        return Promise.resolve({ ok: false, skipped: 'locked' });
      }
      if (global.document && global.document.hidden) {
        return Promise.resolve({ ok: false, skipped: 'hidden' });
      }
      if (reason === 'enter') scheduleReminder();
      var info = dueInfo(s, Date.now());
      if (!info.due) {
        if (info.reason === 'throttled') armRetryTimer();
        return Promise.resolve({ ok: false, skipped: info.reason, nextSlot: info.nextSlot });
      }
      return runAutoBackup('due');
    } catch (e) {
      return Promise.resolve({ ok: false, skipped: 'error' });
    }
  }

  /* ---------------- UI (Chat backup screen card) ---------------- */

  function statusText(s) {
    if (runInFlight) return 'Automatic backup running — keep Ksri open until it finishes…';
    var parts = [];
    if (s.lastSuccessAt) {
      parts.push('Last auto-backup: ' + dateLabel(s.lastSuccessAt) +
        (s.lastFile ? ' · ' + s.lastFile : '') +
        (s.lastSize ? ' · ' + formatSize(s.lastSize) : ''));
    } else {
      parts.push('No automatic backup has run yet.');
    }
    if (s.lastNote) parts.push(s.lastNote);
    if (s.lastError) {
      parts.push('Last attempt failed' +
        (s.lastErrorAt ? ' (' + dateLabel(s.lastErrorAt) + ')' : '') + ': ' + s.lastError);
    }
    return parts.join(' ');
  }
  function nextText(s) {
    if (!s.on) return '';
    var info = dueInfo(s, Date.now());
    if (info.due) return 'Due now — it runs next time Ksri opens (or tap Back up now).';
    if (info.reason === 'throttled') {
      return 'Will try again after ' + dateLabel(info.retryAt) + ' while Ksri is open, ' +
        'or next time Ksri opens after that.';
    }
    return 'Next scheduled: ' + dateLabel(info.nextSlot) +
      ' — it runs when you open Ksri after that time.';
  }
  function autoBackupCardHtml() {
    var s = loadSettings();
    var native = isNative();
    var decision = passwordDecision(s);
    var keepOptions = '';
    for (var k = 1; k <= 10; k++) {
      keepOptions += '<option value="' + k + '"' + (s.keep === k ? ' selected' : '') + '>' + k + '</option>';
    }
    var weekdayOptions = WEEKDAYS.map(function (name, i) {
      return '<option value="' + i + '"' + (s.weekday === i ? ' selected' : '') + '>' + name + '</option>';
    }).join('');
    var html = '<div class="auto-backup-card" id="auto-backup-card">' +
      '<div class="t">' + ic('database') + ' Automatic backup: ' + (s.on ? 'on' : 'off') + '</div>' +
      '<div class="m">Runs when you open Ksri after the scheduled time. ' +
      'It cannot run while Ksri is closed or the phone is off — if it is overdue, ' +
      'Ksri can remind you to open the app. Keep Ksri open until a run finishes.</div>' +
      '<div class="m">Saves to <b>Documents/Ksri</b> (the same folder as a manual backup), ' +
      'keeping the newest ' + s.keep + ' automatic backup' + (s.keep === 1 ? '' : 's') +
      ' and deleting older automatic ones. Manual backups are never deleted. ' +
      'Restore an automatic backup with the restore picker above, exactly like a manual one.</div>' +
      '<div class="m">Each run re-reads every chat from the server, like a manual export, ' +
      'so daily uses about 7× more of your free Firebase quota than weekly.</div>';
    if (!native) {
      html += '<div class="m"><b>Automatic backup needs the installed Android app.</b> ' +
        'Manual export above still works here.</div>';
    }
    html += '<div class="auto-backup-controls">' +
      '<button class="btn-outline" onclick="toggleAutoBackup()">' +
      (s.on ? 'Turn off automatic backup' : 'Turn on automatic backup') + '</button>' +
      '<label>How often <select id="auto-backup-freq" onchange="setAutoBackupFreq(this.value)">' +
      '<option value="daily"' + (s.freq === 'daily' ? ' selected' : '') + '>Daily</option>' +
      '<option value="weekly"' + (s.freq === 'weekly' ? ' selected' : '') + '>Weekly</option>' +
      '</select></label>' +
      (s.freq === 'weekly'
        ? '<label>Day <select id="auto-backup-weekday" onchange="setAutoBackupWeekday(this.value)">' +
          weekdayOptions + '</select></label>'
        : '') +
      '<label>Time <input id="auto-backup-time" type="time" value="' + esc(s.time) +
      '" onchange="setAutoBackupTime(this.value)"></label>' +
      '<label>Keep last <select id="auto-backup-keep" onchange="setAutoBackupKeep(this.value)">' +
      keepOptions + '</select></label>' +
      '</div>';
    /* Password choice — required before turning on. */
    html += '<label style="margin-top:12px">Password for automatic backups</label>' +
      '<select id="auto-backup-pw-mode" onchange="setAutoBackupPasswordMode(this.value)">' +
      '<option value="unset"' + (s.passwordMode === 'unset' ? ' selected' : '') +
      '>Choose…</option>' +
      '<option value="encrypted"' + (s.passwordMode === 'encrypted' ? ' selected' : '') +
      '>Protect with a password (recommended)</option>' +
      '<option value="none"' + (s.passwordMode === 'none' ? ' selected' : '') +
      '>No password</option></select>';
    if (s.passwordMode === 'none') {
      html += '<div class="backup-note backup-warn">' + ic('lock') +
        '<span>Automatic backups will <b>not</b> be password-protected. Anyone who gets ' +
        'one of these files can read your private chats.</span></div>';
    } else if (s.passwordMode === 'encrypted') {
      html += '<div class="m">' + (s.pwWrapped
        ? 'A password is saved on this phone, scrambled so it is not stored in plain text. ' +
          'Ksri uses it without asking each time, so anyone who can unlock this phone and ' +
          'open Ksri could still get at your backups — the password mainly protects the ' +
          'backup file if it is copied off the phone. You will need this password to ' +
          'restore; if you forget it, encrypted automatic backups can never be opened.'
        : 'Set a password (at least 6 characters). It is saved on this phone in scrambled ' +
          'form — never in plain text — so Ksri can use it without asking each time. ' +
          'You will need it to restore; if you forget it, encrypted automatic backups ' +
          'can never be opened.') + '</div>' +
        '<input id="auto-backup-pw" type="password" autocomplete="new-password" placeholder="' +
        (s.pwWrapped ? 'New password (to change it)' : 'Auto-backup password') + '">' +
        '<input id="auto-backup-pw2" type="password" autocomplete="new-password" placeholder="Repeat it">' +
        '<div class="auto-backup-controls">' +
        '<button class="btn-outline" onclick="saveAutoBackupPassword()">' +
        (s.pwWrapped ? 'Change password' : 'Save password') + '</button>' +
        (s.pwWrapped
          ? '<button class="btn-outline" onclick="clearAutoBackupPassword()">Remove saved password</button>'
          : '') +
        '</div>';
    } else {
      html += '<div class="m">Choose a password option before turning automatic backup on. ' +
        'A password you type for a manual export is never saved, so automatic backups ' +
        'need their own choice.</div>';
    }
    if (s.on && !decision.ok) {
      html += '<div class="m"><b>' + esc(decision.error) + '</b></div>';
    }
    html += '<div class="m" id="auto-backup-status">' + esc(statusText(s)) + '</div>' +
      (s.on ? '<div class="m">' + esc(nextText(s)) + '</div>' : '') +
      '<div class="auto-backup-controls">' +
      '<button class="btn-outline" onclick="autoBackupNow()">Back up now</button>' +
      '</div></div>';
    return html;
  }

  /* After any settings change: an ON state must always be valid.
   * If a change breaks validity (password removed, mode unset…),
   * turn OFF and say why — never drift into plain/unconfigured. */
  function enforceValid(s, quiet) {
    if (s.on) {
      var v = validateEnable(s, isNative());
      if (!v.ok) {
        s.on = false;
        if (!quiet) toastError('Automatic backup turned off: ' + v.error);
      }
    }
    saveSettings(s);
    scheduleReminder();
    return s;
  }
  function rerender() { refreshCardIfOpen(); }
  /* confirmModal replaces the backup modal; reopen it after Yes. */
  function reopenBackup() {
    var open = appFn('openBackup');
    if (open) open(); else rerender();
  }

  function toggleAutoBackup() {
    var s = loadSettings();
    if (s.on) {
      s.on = false;
      saveSettings(s);
      cancelReminder();
      if (retryTimer) { clearTimeout(retryTimer); retryTimer = null; }
      toast('Automatic backup off');
      rerender();
      return;
    }
    var v = validateEnable(s, isNative());
    if (!v.ok) { toastError(v.error); rerender(); return; }
    s.on = true;
    s.anchorAt = Date.now();  /* first run is the next slot, not an instant quota hit */
    saveSettings(s);
    toast('Automatic backup on — next: ' + dateLabel(nextSlotMs(s, Date.now())) +
      ', when you open Ksri after that time.');
    /* Explicit tap: the one place we may ask for notification
     * permission (for the overdue reminder). Denial is fine. */
    notifPermission(true).then(function () { return scheduleReminder(); });
    rerender();
  }
  function scheduleChanged(s) {
    s.anchorAt = Date.now();  /* a new schedule starts at its next slot */
    enforceValid(s, true);
    rerender();
  }
  function setAutoBackupFreq(value) {
    var s = loadSettings();
    s.freq = value === 'weekly' ? 'weekly' : 'daily';
    scheduleChanged(s);
  }
  function setAutoBackupWeekday(value) {
    var s = loadSettings();
    var wd = parseInt(value, 10);
    if (isFinite(wd) && wd >= 0 && wd <= 6) s.weekday = wd;
    scheduleChanged(s);
  }
  function setAutoBackupTime(value) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''))) {
      toastError('Pick a valid time for automatic backup.');
      rerender();
      return;
    }
    var s = loadSettings();
    s.time = value;
    scheduleChanged(s);
  }
  function setAutoBackupKeep(value) {
    var s = loadSettings();
    var keep = parseInt(value, 10);
    if (isFinite(keep)) s.keep = Math.min(10, Math.max(1, keep));
    saveSettings(s);
    rerender();
  }
  function setAutoBackupPasswordMode(value) {
    var s = loadSettings();
    var mode = (value === 'encrypted' || value === 'none') ? value : 'unset';
    if (mode === 'none' && s.on && s.passwordMode !== 'none') {
      var confirm = appFn('confirmModal');
      if (confirm) {
        confirm('Automatic backups will no longer be password-protected. ' +
          'Anyone who gets one of these files can read your private chats. Continue?',
          function () {
            var s2 = loadSettings();
            s2.passwordMode = 'none';
            enforceValid(s2);
            reopenBackup();
          });
        rerender();  /* reset the select until confirmed */
        return;
      }
    }
    s.passwordMode = mode;
    enforceValid(s);
    rerender();
  }
  function saveAutoBackupPassword() {
    var doc = global.document;
    var pw = doc && doc.getElementById('auto-backup-pw');
    var pw2 = doc && doc.getElementById('auto-backup-pw2');
    var password = pw ? pw.value : '';
    if (!password || password.length < 6) {
      toastError('Use a password of at least 6 characters.');
      return;
    }
    if (password !== (pw2 ? pw2.value : '')) {
      toastError('The two passwords do not match.');
      return;
    }
    storePassword(password).then(function (wrapped) {
      var s = loadSettings();
      s.passwordMode = 'encrypted';
      s.pwWrapped = wrapped;
      saveSettings(s);
      if (pw) pw.value = '';
      if (pw2) pw2.value = '';
      toast('Auto-backup password saved on this phone. Keep it somewhere safe — ' +
        'you will need it to restore.');
      rerender();
    }).catch(function (err) {
      toastError(plainError(err, 'Could not save the auto-backup password on this phone.'));
    });
  }
  function clearAutoBackupPassword() {
    var apply = function () {
      var s = loadSettings();
      s.pwWrapped = null;
      s.passwordMode = 'unset';
      enforceValid(s);  /* turns auto-backup off if it was on */
      toast('Saved auto-backup password removed. Existing encrypted backups ' +
        'still need that password to restore.');
      reopenBackup();
    };
    var confirm = appFn('confirmModal');
    if (confirm) {
      confirm('Remove the saved auto-backup password? Automatic backup will turn off ' +
        'until you choose a password option again. Backups already made still need ' +
        'that password to restore.', apply);
    } else apply();
  }
  function autoBackupNow() { return runAutoBackup('manual'); }

  /* ---------------- export ---------------- */

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    REMINDER_ID: REMINDER_ID,
    FAILURE_NOTIF_ID: FAILURE_NOTIF_ID,
    REMINDER_GRACE_MS: REMINDER_GRACE_MS,
    RETRY_THROTTLE_MS: RETRY_THROTTLE_MS,
    defaultSettings: defaultSettings,
    normalizeSettings: normalizeSettings,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    latestSlotMs: latestSlotMs,
    nextSlotMs: nextSlotMs,
    dueInfo: dueInfo,
    reminderMs: reminderMs,
    fileNameFor: fileNameFor,
    isAutoBackupFile: isAutoBackupFile,
    isAutoTempFile: isAutoTempFile,
    planRotation: planRotation,
    passwordDecision: passwordDecision,
    validateEnable: validateEnable,
    applyResult: applyResult,
    statusText: statusText,
    nextText: nextText,
    cardHtml: autoBackupCardHtml,
    runAutoBackup: runAutoBackup,
    maybeAutoBackup: maybeAutoBackup,
    scheduleReminder: scheduleReminder,
    /* test seams */
    _wrapWithKey: wrapWithKey,
    _unwrapWithKey: unwrapWithKey
  };
  if (global) {
    global.KsriAutoBackup = api;
    /* Inline onclick handlers (card HTML above). */
    global.autoBackupCardHtml = autoBackupCardHtml;
    global.toggleAutoBackup = toggleAutoBackup;
    global.setAutoBackupFreq = setAutoBackupFreq;
    global.setAutoBackupWeekday = setAutoBackupWeekday;
    global.setAutoBackupTime = setAutoBackupTime;
    global.setAutoBackupKeep = setAutoBackupKeep;
    global.setAutoBackupPasswordMode = setAutoBackupPasswordMode;
    global.saveAutoBackupPassword = saveAutoBackupPassword;
    global.clearAutoBackupPassword = clearAutoBackupPassword;
    global.autoBackupNow = autoBackupNow;
    global.maybeAutoBackup = maybeAutoBackup;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
