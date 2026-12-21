/* ============================================================
   Ksri readiness check — www/readiness.js
   (docs/READINESS.md)

   One screen that answers "is this phone set up so Ksri
   actually works?" — app build vs the latest known build,
   connection, notification permission, battery optimisation,
   Do Not Disturb, the background listener, username, and how
   old the last backup is. Each check is a row:
   { key, label, status, detail, fixLabel, fixAction } with
   status 'green' | 'amber' | 'unknown'. render() turns rows
   into HTML with fix buttons (data-action, coordinator
   wires); checklistText() turns them into shareable plain
   text for "send this to whoever is helping you".

   Honesty rules (the point of this module):
   - 'unknown' means Ksri could not tell. It is never rendered
     as a pass, and the screen says so. A check the app cannot
     perform must not silently become a green tick.
   - Battery optimisation, Do Not Disturb and the background
     listener CANNOT be detected or changed from inside the
     WebView. Those rows are 'unknown' unless the coordinator
     passes a real boolean it obtained natively
     (deps.batteryOptimised / deps.dndOn /
     deps.backgroundListener). Their copy is detect/guide
     only: it tells the user where in Android Settings to
     look, and states plainly that Ksri cannot change the
     setting for them. No fake "Fix" that does nothing — the
     button opens the guide, and is labelled as a guide.
   - Notification permission is read from
     Notification.permission only when that API actually
     exists; otherwise 'unknown' (in the installed app the
     coordinator should pass the native permission state as
     deps.notificationPermission, because the WebView value
     may not reflect the Android 13+ runtime permission).
   - Build status compares the installed build with the
     latest build the updater has actually seen
     (deps.currentBuild / deps.latestBuild, i.e.
     updateState in app.js). If the latest is not known yet
     the row is 'unknown' with a "Check for updates" fix —
     never "up to date" on no evidence, matching
     www/connection.js's rule for "Connected".
   - Backup age comes from deps.lastBackupAt (the
     coordinator passes the auto-backup lastSuccessAt, or a
     manual-backup time if it tracks one). No timestamp
     passed at all (undefined) is 'unknown'; an explicit
     null/0 means "none recorded" and is amber. A backup is
     only as good as its age, so >7 days is amber even
     though a backup exists.

   This module reads no app state, no Firestore and no DOM.
   Everything it knows arrives via deps (plus the one guarded
   Notification.permission read). It performs no fixes
   itself: fixAction strings are for the coordinator's
   delegated click handler.

   Load order: before app.js (like connection.js). App
   globals (esc) are read at call time via window.* with a
   local fallback, so Node tests need no app.

   Browser:  window.KsriReadiness
   Node:     const RD = require('./readiness.js')
   ============================================================ */
(function (global) {
  'use strict';

  var BACKUP_FRESH_MS = 7 * 24 * 3600000;   /* green up to a week */
  var BACKUP_STALE_MS = 30 * 24 * 3600000;  /* wording escalates */

  var COPY = {
    title: 'Readiness check',
    scope: 'What Ksri can check on this phone, and what it ' +
      'cannot. “Not checked” means Ksri could not tell — it ' +
      'is not a pass.',
    green: 'OK',
    amber: 'Check',
    unknown: 'Not checked',
    summary: '{green} OK · {amber} to check · {unknown} not checked',
    share: 'Share checklist',
    guideOnly: 'Detect/guide only: Ksri cannot detect or ' +
      'change this from inside the app.',
    checklistTitle: 'Ksri readiness check',
    checklistFooter: '“?” means Ksri could not check it on ' +
      'this phone — it is not a pass. Battery, Do Not ' +
      'Disturb and background settings can only be checked ' +
      'in Android Settings; Ksri cannot change them.'
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }
  function clean(v, max) {
    var s = str(v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function nowMs(deps) {
    var n = Number(deps && deps.now);
    if (isFinite(n) && n > 0) return n;
    try { return Date.now(); } catch (e) { return 0; }
  }

  /* A usable build number, or null. Build numbers are the
     CI run numbers (versionCode), plain positive integers. */
  function buildNum(v) {
    var n = Math.floor(Number(v));
    return isFinite(n) && n > 0 ? n : null;
  }

  /* Milliseconds from a number, Date, or ISO string; 0 when
     unusable. */
  function tsMs(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (v && typeof v.getTime === 'function') {
      var t = v.getTime();
      return isFinite(t) ? t : 0;
    }
    if (typeof v === 'string' && v) {
      var parsed = Date.parse(v);
      return isFinite(parsed) ? parsed : 0;
    }
    return 0;
  }

  function ageLabel(ts, now) {
    var diff = now - ts;
    if (diff < 60 * 1000) return 'just now';
    var mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + 'm ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h ago';
    var days = Math.floor(hours / 24);
    if (days < 30) return days + (days === 1 ? ' day ago' : ' days ago');
    var months = Math.floor(days / 30);
    if (months < 12) return months + (months === 1 ? ' month ago' : ' months ago');
    var years = Math.floor(months / 12);
    return years + (years === 1 ? ' year ago' : ' years ago');
  }

  function row(key, label, status, detail, fixLabel, fixAction) {
    return {
      key: key, label: label, status: status, detail: detail,
      fixLabel: fixLabel || null, fixAction: fixAction || null
    };
  }

  /* First defined value among alias keys. */
  function pick(deps, keys) {
    for (var i = 0; i < keys.length; i++) {
      if (deps[keys[i]] !== undefined) return deps[keys[i]];
    }
    return undefined;
  }

  /* ---------------- the checks ---------------- */

  function buildRow(deps) {
    var upd = isObj(deps.updateState) ? deps.updateState : {};
    var current = buildNum(pick(deps, ['currentBuild', 'build']) != null
      ? pick(deps, ['currentBuild', 'build']) : upd.currentBuild);
    var latest = buildNum(pick(deps, ['latestBuild', 'latest']) != null
      ? pick(deps, ['latestBuild', 'latest']) : upd.latestBuild);
    if (current && latest) {
      if (latest > current) {
        return row('build', 'App build', 'amber',
          'Build ' + current + ' installed — build ' + latest +
            ' is available.',
          'Update Ksri', 'readiness-update');
      }
      return row('build', 'App build', 'green',
        'Build ' + current + ' installed — the latest known ' +
          'build is ' + latest + '.', null, null);
    }
    if (current) {
      return row('build', 'App build', 'unknown',
        'Build ' + current + ' installed. Ksri has not ' +
          'checked for a newer build yet in this session.',
        'Check for updates', 'readiness-check-updates');
    }
    return row('build', 'App build', 'unknown',
      'Ksri could not read the installed build number ' +
        '(this is normal in a browser preview).',
      'Check for updates', 'readiness-check-updates');
  }

  function connectionRow(deps) {
    var c = deps.connectionState;
    var state = isObj(c) ? str(c.state) : str(c);
    var pending = isObj(c)
      ? Math.max(0, Math.floor(Number(c.pendingWrites) || 0)) : 0;
    var waiting = pending
      ? ' ' + pending + (pending === 1
          ? ' change is' : ' changes are') +
        ' waiting to sync.'
      : '';
    if (state === 'connected') {
      return row('connection', 'Connection', 'green',
        'Connected — Ksri reached its server.' + waiting,
        null, null);
    }
    if (state === 'offline') {
      return row('connection', 'Connection', 'amber',
        'Offline. Changes are saved on this phone and will ' +
          'sync when the connection returns.' + waiting,
        'Reconnect', 'readiness-reconnect');
    }
    if (state === 'reconnecting') {
      return row('connection', 'Connection', 'amber',
        'Reconnecting — Ksri is trying to reach its server.' +
          waiting,
        'Reconnect', 'readiness-reconnect');
    }
    return row('connection', 'Connection', 'unknown',
      'Ksri has not heard back from its server yet in this ' +
        'session.' + waiting,
      'Reconnect', 'readiness-reconnect');
  }

  function notificationRow(deps) {
    var perm = pick(deps, ['notificationPermission', 'notifications']);
    if (perm === true) perm = 'granted';
    if (perm === false) perm = 'denied';
    if (perm === undefined || perm === null || perm === '') {
      try {
        var N = global && global.Notification;
        perm = (N && typeof N.permission === 'string')
          ? N.permission : null;
      } catch (e) { perm = null; }
    }
    perm = str(perm).toLowerCase();
    if (perm === 'granted') {
      return row('notifications', 'Notifications', 'green',
        'Notification permission is granted, so message and ' +
          'call alerts can appear.', null, null);
    }
    if (perm === 'denied') {
      return row('notifications', 'Notifications', 'amber',
        'Notification permission is off — Ksri cannot alert ' +
          'you about messages or calls. Allow notifications ' +
          'for Ksri in Android Settings → Apps → Ksri → ' +
          'Notifications.',
        'How to allow', 'readiness-notifications');
    }
    if (perm === 'default') {
      return row('notifications', 'Notifications', 'amber',
        'Notification permission has not been granted yet, ' +
          'so alerts may not appear.',
        'Allow notifications', 'readiness-notifications');
    }
    return row('notifications', 'Notifications', 'unknown',
      'Ksri cannot read the notification permission here. ' +
        'Check Android Settings → Apps → Ksri → ' +
        'Notifications and make sure they are allowed.',
      'How to check', 'readiness-notifications');
  }

  /* Battery / DND / background: unknown unless the
     coordinator passes a real boolean. Guide copy only. */
  function batteryRow(deps) {
    var v = pick(deps, ['batteryOptimised', 'batteryOptimizationOn',
      'batteryOptimized']);
    if (v === true) {
      return row('battery', 'Battery optimisation', 'amber',
        'Battery optimisation is on for Ksri, so Android may ' +
          'delay messages and calls while the app is closed. ' +
          'Set Ksri to “Unrestricted” in Android Settings → ' +
          'Apps → Ksri → Battery. ' + COPY.guideOnly,
        'How to check', 'readiness-battery-guide');
    }
    if (v === false) {
      return row('battery', 'Battery optimisation', 'green',
        'Ksri is exempt from battery optimisation, so ' +
          'Android should not delay it in the background.',
        null, null);
    }
    return row('battery', 'Battery optimisation', 'unknown',
      'If Android battery optimisation is on for Ksri, ' +
        'messages and calls can arrive late while the app is ' +
        'closed. Check Android Settings → Apps → Ksri → ' +
        'Battery and choose “Unrestricted”. ' + COPY.guideOnly,
      'How to check', 'readiness-battery-guide');
  }

  function dndRow(deps) {
    var v = pick(deps, ['dndOn', 'doNotDisturbOn', 'doNotDisturb']);
    if (v === true) {
      return row('dnd', 'Do Not Disturb', 'amber',
        'Do Not Disturb is on, so Ksri alerts and ringing ' +
          'may be silenced. Add Ksri as an exception, or turn ' +
          'Do Not Disturb off, in Android Settings → Sound → ' +
          'Do Not Disturb. ' + COPY.guideOnly,
        'How to check', 'readiness-dnd-guide');
    }
    if (v === false) {
      return row('dnd', 'Do Not Disturb', 'green',
        'Do Not Disturb is off, so Ksri can ring and alert ' +
          'normally.', null, null);
    }
    return row('dnd', 'Do Not Disturb', 'unknown',
      'If Do Not Disturb is on, Ksri alerts and ringing may ' +
        'be silenced. Check Android Settings → Sound → Do ' +
        'Not Disturb and allow Ksri as an exception. ' +
        COPY.guideOnly,
      'How to check', 'readiness-dnd-guide');
  }

  function backgroundRow(deps) {
    var v = pick(deps, ['backgroundListener',
      'backgroundListenerRunning', 'backgroundRunning']);
    if (v === true) {
      return row('background', 'Background listening', 'green',
        'Ksri’s background listener is running, so calls and ' +
          'messages can arrive while the app is closed.',
        null, null);
    }
    if (v === false) {
      return row('background', 'Background listening', 'amber',
        'Ksri’s background listener is not running, so calls ' +
          'may not ring while the app is closed. Open Ksri ' +
          'once, and check Android Settings → Apps → Ksri → ' +
          'Battery is “Unrestricted”. Force-stopping Ksri ' +
          'stops background listening until it is opened ' +
          'again. ' + COPY.guideOnly,
        'How to check', 'readiness-background-guide');
    }
    return row('background', 'Background listening', 'unknown',
      'Ksri cannot confirm from here that it can listen in ' +
        'the background. Force-stopping Ksri stops calls ' +
        'ringing while closed until it is opened again; ' +
        'battery optimisation can delay them. ' + COPY.guideOnly,
      'How to check', 'readiness-background-guide');
  }

  function usernameRow(deps) {
    if (deps.username === undefined) {
      return row('username', 'Username', 'unknown',
        'Ksri has not checked your username in this session.',
        'Check username', 'readiness-username');
    }
    var handle = clean(deps.username, 40).replace(/^@+/, '');
    if (handle) {
      return row('username', 'Username', 'green',
        'Your username is @' + handle +
          ' — people can find you by it.', null, null);
    }
    return row('username', 'Username', 'amber',
      'No username claimed yet. A username lets people find ' +
        'you by @name instead of phone or email. It is only ' +
        'a unique name, not a verified badge.',
      'Claim a username', 'readiness-username');
  }

  function backupRow(deps) {
    var raw = pick(deps, ['lastBackupAt', 'lastAutoBackupAt',
      'backupAt']);
    if (raw === undefined) {
      return row('backup', 'Last backup', 'unknown',
        'Ksri has not checked when the last backup was made.',
        'Open backup', 'readiness-backup');
    }
    var ts = tsMs(raw);
    if (!ts) {
      return row('backup', 'Last backup', 'amber',
        'No backup recorded. If this phone is lost or Ksri ' +
          'is uninstalled, chats kept only on this phone go ' +
          'with it.',
        'Back up now', 'readiness-backup');
    }
    var now = nowMs(deps);
    var age = ageLabel(ts, now);
    if (now - ts <= BACKUP_FRESH_MS) {
      return row('backup', 'Last backup', 'green',
        'Last backup ' + age + '.', null, null);
    }
    return row('backup', 'Last backup', 'amber',
      'Last backup ' + age + ' — anything newer exists only ' +
        'on this phone.' +
        (now - ts > BACKUP_STALE_MS
          ? ' That is over a month old.' : ''),
      'Back up now', 'readiness-backup');
  }

  /* buildRows(deps) -> [row, ...] in display order.
     deps (all optional; missing = honest 'unknown' where the
     distinction matters — see docs/READINESS.md):
       currentBuild, latestBuild   (or updateState:{...})
       connectionState             {state, pendingWrites} | string
       notificationPermission      'granted'|'denied'|'default'
       batteryOptimised            boolean (true = optimised = bad)
       dndOn                       boolean (true = DND on = bad)
       backgroundListener          boolean (true = running = good)
       username                    '@handle' | 'handle' | '' | null
       lastBackupAt                ms | Date | ISO | null (none)
       now                         ms clock override (tests) */
  function buildRows(deps) {
    var d = isObj(deps) ? deps : {};
    return [
      buildRow(d),
      connectionRow(d),
      notificationRow(d),
      batteryRow(d),
      dndRow(d),
      backgroundRow(d),
      usernameRow(d),
      backupRow(d)
    ];
  }

  /* ---------------- plain-text checklist ---------------- */

  var STATUS_MARK = { green: '[OK]', amber: '[!]', unknown: '[?]' };

  function sanitizeRows(rows) {
    return (Array.isArray(rows) ? rows : []).filter(isObj)
      .map(function (r) {
        var status = ['green', 'amber', 'unknown']
          .indexOf(r.status) !== -1 ? r.status : 'unknown';
        return row(clean(r.key, 40), clean(r.label, 80) || 'Check',
          status, clean(r.detail, 500),
          r.fixLabel ? clean(r.fixLabel, 60) : null,
          r.fixAction ? clean(r.fixAction, 60) : null);
      });
  }

  /* checklistText(rows) -> shareable plain text. Accepts the
     rows from buildRows(), or a deps object (rows are built
     first). No HTML, no markup — safe to paste anywhere. */
  function checklistText(rowsOrDeps) {
    var rows = Array.isArray(rowsOrDeps)
      ? sanitizeRows(rowsOrDeps) : buildRows(rowsOrDeps);
    var lines = [COPY.checklistTitle, ''];
    rows.forEach(function (r) {
      lines.push(STATUS_MARK[r.status] + ' ' + r.label +
        (r.detail ? ' — ' + r.detail : ''));
    });
    lines.push('', COPY.checklistFooter);
    return lines.join('\n');
  }

  /* ---------------- render ---------------- */

  function rowHtml(r) {
    return '<div class="menu-item readiness-row readiness-' +
      esc(r.status) + '">' +
      '<b>' + esc(r.label) + '</b> ' +
      '<span class="muted tiny readiness-status">' +
      esc(COPY[r.status] || COPY.unknown) + '</span><br>' +
      '<span class="muted small">' + esc(r.detail) + '</span>' +
      (r.fixLabel && r.fixAction
        ? '<div class="readiness-actions">' +
          '<button class="chip" data-action="' + esc(r.fixAction) +
          '" data-readiness-key="' + esc(r.key) + '">' +
          esc(r.fixLabel) + '</button></div>'
        : '') +
      '</div>';
  }

  /* render(deps) -> HTML string for the readiness screen
     body. deps as buildRows(), plus optional deps.rows to
     render pre-built rows. Fix buttons carry
     data-action="<fixAction>" + data-readiness-key; the
     share button is data-action="readiness-share". No inline
     onclick — the coordinator wires one delegated listener. */
  function render(deps) {
    var d = isObj(deps) ? deps : {};
    var rows = Array.isArray(d.rows)
      ? sanitizeRows(d.rows) : buildRows(d);
    var counts = { green: 0, amber: 0, unknown: 0 };
    rows.forEach(function (r) { counts[r.status] += 1; });
    var summary = COPY.summary
      .replace('{green}', String(counts.green))
      .replace('{amber}', String(counts.amber))
      .replace('{unknown}', String(counts.unknown));
    return '<div class="readiness-screen">' +
      '<p class="muted tiny readiness-scope">' + esc(COPY.scope) +
      '</p>' +
      '<p class="small readiness-summary">' + esc(summary) + '</p>' +
      rows.map(rowHtml).join('') +
      '<div class="readiness-actions">' +
      '<button class="btn-outline" data-action="readiness-share">' +
      esc(COPY.share) + '</button></div>' +
      '</div>';
  }

  var api = {
    COPY: COPY,
    BACKUP_FRESH_MS: BACKUP_FRESH_MS,
    BACKUP_STALE_MS: BACKUP_STALE_MS,
    buildRows: buildRows,
    render: render,
    checklistText: checklistText,
    esc: esc,
    _ageLabel: ageLabel,
    _sanitizeRows: sanitizeRows
  };
  global.KsriReadiness = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
