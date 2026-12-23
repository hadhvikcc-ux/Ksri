/* ============================================================
   Ksri Outbox — www/outbox.js
   (docs/OUTBOX.md)

   A send ledger for messages Ksri has tried (or is trying) to
   send, plus the HTML for an Outbox screen that lists what is
   still queued or has failed, grouped by chat, with
   Retry / Edit / Discard buttons for the coordinator to wire.

   Why it exists: until now the only "waiting" signal was the
   aggregate pending-writes count from firebase.js
   (connectionState().pendingWrites, rendered by
   www/connection.js as "N changes waiting"). That count is a
   single number for every queued Firestore write — messages,
   edits, reactions, receipts — with no way to see WHICH
   message is stuck, in which chat, or since when. This module
   is the per-message half: the coordinator records each send
   here before/when it starts, marks it sent when the write is
   acknowledged, and marks it failed (with the error code)
   when the send promise rejects. What is left in the ledger
   is exactly what still needs attention.

   Honest limits (also in COPY, shown in the UI):
   - The ledger only knows about sends recorded through
     record(). Sends from before this module was wired in, and
     non-message writes (edits, reactions, read receipts),
     never appear here. That is why render() shows the legacy
     aggregate pending count (deps.pendingCount) SEPARATELY,
     labelled as a total that may overlap this list — the two
     numbers must never be added together or presented as one.
   - This module does not send, retry or edit anything itself.
     The buttons carry data-action attributes; the coordinator
     performs the actual resend (retryData() hands it what it
     needs, including the clientMsgId so a resend can reuse
     extra.clientMessageId in KsriFirebase.sendChatMessage and
     stay idempotent instead of duplicating the message).
   - Edit only makes sense for text. Non-text entries (photo,
     voice, file…) get Retry/Discard only; their preview is a
     label, not editable content. The original media bytes are
     NOT stored in the ledger (see below), so retrying a media
     send is only possible while the coordinator still holds
     the payload — after an app restart a media entry can be
     shown and discarded, but honestly cannot be resent from
     here, and the coordinator's Retry handler must say so.
   - Direct (P2P) file transfers are session-only state in
     app.js (p2pTransfers). render() can display them when the
     coordinator passes deps.transfers, but this module does
     not track or persist them; a transfer that died with the
     app is not listed.

   Privacy / storage: entries persist in localStorage under
   ksri_outbox_v1, capped at 200. Only a short text preview
   (max 200 chars), the chat id/name, kind, timestamps and the
   client message id are stored — never media data URLs, file
   bytes or message bodies beyond the preview. Even so, a
   preview is message text on the phone: the coordinator
   should not render this screen behind the App Lock / a
   locked chat without the same unlock it requires elsewhere.
   When the cap is hit the oldest FAILED entries are dropped
   first, then the oldest queued — a dropped entry is gone
   from the ledger (the message itself, if Firestore queued
   it, still syncs; only this record is lost).

   Ledger failures never throw: every public function is
   wrapped so corrupt storage, a full quota, private-mode
   localStorage or a malformed entry can at worst lose ledger
   records, never break sending. If persistence fails the
   ledger keeps working in memory for the session.

   Load order: before app.js (like connection.js). App globals
   (esc) are read at call time via window.* with a local
   fallback, so Node tests need no app.

   Browser:  window.KsriOutbox
   Node:     const OB = require('./outbox.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORE_KEY = 'ksri_outbox_v1';
  var MAX_ENTRIES = 200;
  var MAX_PREVIEW = 200;
  var MAX_TEXT = 8000; /* full resend text, not just the preview */
  var MAX_NAME = 80;
  var MAX_KIND = 32;
  var MAX_ERROR = 80;

  var COPY = {
    title: 'Outbox',
    scope: 'Messages recorded here that have not been ' +
      'confirmed sent yet. Sends from before the Outbox ' +
      'existed, and other queued changes (edits, reactions, ' +
      'receipts), are not listed one by one.',
    empty: 'Nothing waiting — every recorded message has ' +
      'been confirmed sent.',
    queued: 'Queued',
    failed: 'Failed',
    retry: 'Retry',
    edit: 'Edit',
    discard: 'Discard',
    transfersTitle: 'Direct file transfers',
    transfersEmpty: 'No direct file transfers running.',
    transfersNote: 'Direct transfers run phone-to-phone ' +
      'while both phones are online. They are not saved if ' +
      'Ksri closes.',
    pendingTitle: 'Also waiting to sync',
    pendingOne: '1 change waiting in total.',
    pendingMany: '{n} changes waiting in total.',
    pendingNone: 'No other changes are waiting to sync.',
    pendingNote: 'This older total counts every queued ' +
      'change together — messages, edits, reactions and ' +
      'receipts — so it cannot be split per chat, and it may ' +
      'already include items listed above. Do not add the ' +
      'two numbers together.'
  };

  var KIND_LABELS = {
    text: 'Message', photo: 'Photo', image: 'Photo',
    video: 'Video', voice: 'Voice message', audio: 'Voice message',
    file: 'File', sticker: 'Sticker', poll: 'Poll',
    location: 'Live location', contact: 'Contact card',
    other: 'Message'
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }
  function clean(v, max) {
    var s = str(v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : 0;
  }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function nowMs() {
    try { return Date.now(); } catch (e) { return 0; }
  }

  var idCounter = 0;
  function newId() {
    idCounter += 1;
    var rand = '';
    try {
      rand = Math.random().toString(36).slice(2, 8);
    } catch (e) { rand = 'x'; }
    return 'ob_' + nowMs().toString(36) + '_' + idCounter + rand;
  }

  function kindOf(v) {
    var k = clean(v, MAX_KIND).toLowerCase();
    return k || 'text';
  }
  function kindLabel(kind) {
    return KIND_LABELS[kindOf(kind)] || 'Message';
  }
  function isTextKind(kind) {
    var k = kindOf(kind);
    return k === 'text' || k === 'other';
  }

  /* ---------------- pure helpers (exported for tests) ---------------- */

  /* _ageLabel(createdAtMs, nowMs?) -> 'just now' | '5m ago' |
     '2h ago' | '3d ago' | '' for an unusable timestamp.
     Accepts an entry object too ({createdAt}). A timestamp in
     the future (clock skew) reads 'just now', never negative. */
  function _ageLabel(createdAt, now) {
    var ts = isObj(createdAt) ? num(createdAt.createdAt) : num(createdAt);
    if (!ts) return '';
    var ref = num(now) || nowMs();
    var diff = ref - ts;
    if (diff < 60 * 1000) return 'just now';
    var mins = Math.floor(diff / 60000);
    if (mins < 60) return mins + 'm ago';
    var hours = Math.floor(mins / 60);
    if (hours < 24) return hours + 'h ago';
    var days = Math.floor(hours / 24);
    if (days < 30) return days + 'd ago';
    var months = Math.floor(days / 30);
    if (months < 12) return months + 'mo ago';
    return Math.floor(months / 12) + 'y ago';
  }

  /* Normalise one raw entry (from record(), storage, or a
     caller-supplied list) into the ledger shape, or null when
     it has no chat to belong to. Never throws. */
  function sanitizeEntry(raw) {
    try {
      if (!isObj(raw)) return null;
      var chatId = clean(raw.chatId, 200);
      if (!chatId) return null;
      var createdAt = num(raw.createdAt) || nowMs();
      var status = raw.status === 'failed' ? 'failed' : 'queued';
      /* Full text for an exact resend (improvement sprint
         2026-12-23): the 200-char preview alone silently
         truncated long failed messages on Retry. Legacy
         entries recorded before this have preview only —
         flagged so the UI can warn instead of truncating
         silently. */
      var hasFullText = typeof raw.text === 'string' && raw.text.length > 0;
      var fullText = hasFullText ? str(raw.text).slice(0, MAX_TEXT) : '';
      return {
        id: clean(raw.id, 200) || newId(),
        chatId: chatId,
        chatName: clean(raw.chatName, MAX_NAME) || 'Chat',
        kind: kindOf(raw.kind),
        text: fullText,
        textTruncated: hasFullText && raw.text.length > MAX_TEXT,
        previewOnly: !hasFullText,
        replyTo: clean(raw.replyTo, 200),
        textPreview: clean(raw.textPreview != null
          ? raw.textPreview : raw.text, MAX_PREVIEW),
        clientMsgId: clean(raw.clientMsgId != null
          ? raw.clientMsgId : raw.clientMessageId, 200),
        status: status,
        errorCode: status === 'failed'
          ? clean(raw.errorCode, MAX_ERROR) : '',
        attempts: Math.max(1, Math.floor(num(raw.attempts)) || 1),
        createdAt: createdAt,
        updatedAt: num(raw.updatedAt) || createdAt
      };
    } catch (e) { return null; }
  }

  function sanitizeList(list) {
    var out = [];
    var seen = {};
    (Array.isArray(list) ? list : []).forEach(function (raw) {
      var e = sanitizeEntry(raw);
      if (!e || seen[e.id]) return;
      seen[e.id] = true;
      out.push(e);
    });
    out.sort(function (a, b) {
      if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
      return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
    });
    return capList(out);
  }

  /* Cap at MAX_ENTRIES, dropping oldest failed first, then
     oldest queued. Input is oldest-first. */
  function capList(list) {
    var out = list.slice();
    while (out.length > MAX_ENTRIES) {
      var idx = -1;
      for (var i = 0; i < out.length; i++) {
        if (out[i].status === 'failed') { idx = i; break; }
      }
      out.splice(idx === -1 ? 0 : idx, 1);
    }
    return out;
  }

  /* _groupByChat(entries) -> [{ chatId, chatName, entries,
     queued, failed, oldestAt, newestAt }]
     Pure: takes any entry-shaped array, sanitises it, groups
     by chat. Entries inside a group stay oldest-first (send
     order). Groups with failures come first (they need the
     user), then by newest activity. */
  function _groupByChat(entries) {
    var groups = [];
    var byChat = {};
    sanitizeList(entries).forEach(function (e) {
      var g = byChat[e.chatId];
      if (!g) {
        g = byChat[e.chatId] = {
          chatId: e.chatId, chatName: e.chatName, entries: [],
          queued: 0, failed: 0, oldestAt: e.createdAt,
          newestAt: e.createdAt
        };
        groups.push(g);
      }
      g.entries.push(e);
      if (e.chatName && e.chatName !== 'Chat') g.chatName = e.chatName;
      if (e.status === 'failed') g.failed += 1; else g.queued += 1;
      if (e.createdAt < g.oldestAt) g.oldestAt = e.createdAt;
      if (e.createdAt > g.newestAt) g.newestAt = e.createdAt;
    });
    groups.sort(function (a, b) {
      var af = a.failed > 0 ? 1 : 0;
      var bf = b.failed > 0 ? 1 : 0;
      if (af !== bf) return bf - af;
      if (b.newestAt !== a.newestAt) return b.newestAt - a.newestAt;
      return a.chatName.localeCompare(b.chatName);
    });
    return groups;
  }

  /* ---------------- storage (never throws) ---------------- */

  var memory = null;      /* in-memory ledger; null = not loaded yet */
  var storageOverride;    /* tests: _setStorageForTest */

  function storage() {
    if (storageOverride !== undefined) return storageOverride;
    try {
      if (typeof localStorage !== 'undefined' && localStorage) {
        return localStorage;
      }
    } catch (e) { /* private mode etc. — memory only */ }
    return null;
  }

  function load() {
    if (memory) return memory;
    memory = [];
    try {
      var s = storage();
      if (s) {
        var raw = s.getItem(STORE_KEY);
        if (raw) memory = sanitizeList(JSON.parse(raw));
      }
    } catch (e) { memory = []; }
    return memory;
  }

  function persist() {
    try {
      var s = storage();
      if (s) s.setItem(STORE_KEY, JSON.stringify(memory || []));
    } catch (e) { /* quota/private mode: session memory still works */ }
  }

  function save(list) {
    memory = capList(list.slice());
    persist();
    return memory;
  }

  function findIndex(list, idOrClientMsgId) {
    var key = str(idOrClientMsgId);
    if (!key) return -1;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === key || list[i].clientMsgId === key) return i;
    }
    return -1;
  }

  function copyEntry(e) {
    return e ? sanitizeEntry(JSON.parse(JSON.stringify(e))) : null;
  }

  /* ---------------- ledger API ----------------
     Every function is failure-proof: on any internal error it
     returns a neutral value (null / false / []) instead of
     throwing into the send path. */

  /* record({chatId, chatName, kind, textPreview, clientMsgId})
     -> ledger id, or null when the entry is unusable.
     Recording the same clientMsgId again does not duplicate:
     it refreshes the existing entry back to 'queued' (a new
     send attempt) and returns its id. */
  function record(entry) {
    try {
      var e = sanitizeEntry(entry);
      if (!e) return null;
      var list = load().slice();
      var idx = e.clientMsgId ? findIndex(list, e.clientMsgId) : -1;
      if (idx !== -1) {
        var prev = list[idx];
        prev.chatName = e.chatName;
        prev.kind = e.kind;
        if (e.textPreview) prev.textPreview = e.textPreview;
        if (e.text) { prev.text = e.text; prev.textTruncated = e.textTruncated; prev.previewOnly = false; }
        if (e.replyTo) prev.replyTo = e.replyTo;
        if (prev.status === 'failed') prev.attempts += 1;
        prev.status = 'queued';
        prev.errorCode = '';
        prev.updatedAt = nowMs();
        save(list);
        return prev.id;
      }
      e.status = 'queued';
      e.errorCode = '';
      save(list.concat([e]));
      return e.id;
    } catch (err) { return null; }
  }

  /* markSent(idOrClientMsgId) -> true if an entry was cleared.
     A confirmed send leaves the ledger entirely: the Outbox
     lists only what still needs attention. */
  function markSent(idOrClientMsgId) {
    try {
      var list = load().slice();
      var idx = findIndex(list, idOrClientMsgId);
      if (idx === -1) return false;
      list.splice(idx, 1);
      save(list);
      return true;
    } catch (e) { return false; }
  }

  /* markFailed(id, errorCode) -> true if found. The id may be
     the ledger id or the clientMsgId. errorCode is the short
     machine code (e.g. 'permission-denied'), shown verbatim. */
  function markFailed(id, errorCode) {
    try {
      var list = load().slice();
      var idx = findIndex(list, id);
      if (idx === -1) return false;
      list[idx].status = 'failed';
      list[idx].errorCode = clean(
        isObj(errorCode) ? (errorCode.code || errorCode.message)
          : errorCode, MAX_ERROR);
      list[idx].updatedAt = nowMs();
      save(list);
      return true;
    } catch (e) { return false; }
  }

  /* markRetrying(id) -> true if found. Call when a Retry tap
     starts a new attempt: back to 'queued', attempts + 1,
     error cleared. (retryData() alone is a pure read.) */
  function markRetrying(id) {
    try {
      var list = load().slice();
      var idx = findIndex(list, id);
      if (idx === -1) return false;
      list[idx].status = 'queued';
      list[idx].errorCode = '';
      list[idx].attempts += 1;
      list[idx].updatedAt = nowMs();
      save(list);
      return true;
    } catch (e) { return false; }
  }

  /* list() -> copies of every ledger entry, oldest first. */
  function list() {
    try {
      return load().map(copyEntry).filter(Boolean);
    } catch (e) { return []; }
  }

  /* discard(id) -> true if an entry was removed. Discarding
     only removes the ledger record; it cannot unsend or
     cancel a write Firestore has already queued — the
     coordinator's confirm copy must not promise that. */
  function discard(id) {
    try {
      var entries = load().slice();
      var idx = findIndex(entries, id);
      if (idx === -1) return false;
      entries.splice(idx, 1);
      save(entries);
      return true;
    } catch (e) { return false; }
  }

  /* retryData(id) -> a copy of the entry (id, chatId, chatName,
     kind, textPreview, clientMsgId, status, attempts,
     createdAt) or null. Pure read, no state change. For text,
     `text` is the full message as recorded (cap MAX_TEXT;
     textTruncated flags longer), replyTo is preserved, and
     previewOnly marks legacy entries that only kept the
     200-char preview. Reuse clientMsgId as
     extra.clientMessageId so the resend is idempotent. */
  function retryData(id) {
    try {
      var entries = load();
      var idx = findIndex(entries, id);
      return idx === -1 ? null : copyEntry(entries[idx]);
    } catch (e) { return null; }
  }

  function counts() {
    try {
      var c = { queued: 0, failed: 0, total: 0 };
      load().forEach(function (e) {
        c.total += 1;
        if (e.status === 'failed') c.failed += 1; else c.queued += 1;
      });
      return c;
    } catch (e) { return { queued: 0, failed: 0, total: 0 }; }
  }

  /* ---------------- P2P transfer display ----------------
     Accepts deps.transfers as an array of transfer-shaped
     objects or as app.js's p2pTransfers map
     (transferId -> {chatId, peerName, role, meta:{fileName,
     fileSize}, sentBytes, received, ended}). Display only. */

  function normalizeTransfers(transfers) {
    var rows = [];
    try {
      var items = [];
      if (Array.isArray(transfers)) {
        items = transfers.map(function (t) {
          return { key: isObj(t) ? (t.transferId || t.id) : '', t: t };
        });
      } else if (isObj(transfers)) {
        items = Object.keys(transfers).map(function (k) {
          return { key: k, t: transfers[k] };
        });
      }
      items.forEach(function (item) {
        var t = item.t;
        if (!isObj(t) || t.ended) return;
        var meta = isObj(t.meta) ? t.meta : {};
        var total = num(t.totalBytes) || num(t.fileSize) ||
          num(meta.fileSize);
        var done = num(t.sentBytes) || num(t.receivedBytes) ||
          num(t.received) || num(t.doneBytes);
        var pct = num(t.pct) || num(t.uploadPct) || num(t.progress);
        if (!pct && total > 0) pct = Math.round((done / total) * 100);
        pct = Math.max(0, Math.min(100, Math.round(pct)));
        var direction = str(t.direction || t.role).toLowerCase();
        rows.push({
          id: clean(t.transferId || t.id || item.key, 200),
          chatId: clean(t.chatId, 200),
          peerName: clean(t.peerName || t.chatName, MAX_NAME),
          fileName: clean(t.fileName || meta.fileName, 120) || 'File',
          status: clean(t.status, 40),
          direction: direction === 'receiver' || direction === 'receiving'
            ? 'Receiving' : 'Sending',
          pct: pct,
          hasPct: total > 0 || pct > 0
        });
      });
    } catch (e) { return []; }
    return rows;
  }

  function transfersHtml(transfers) {
    var rows = normalizeTransfers(transfers);
    var html = '<h4 class="outbox-transfers-title">' +
      esc(COPY.transfersTitle) + '</h4>' +
      '<p class="muted tiny">' + esc(COPY.transfersNote) + '</p>';
    if (!rows.length) {
      return html + '<p class="muted small">' +
        esc(COPY.transfersEmpty) + '</p>';
    }
    return html + rows.map(function (r) {
      var status = r.status
        ? r.direction + ' · ' + r.status : r.direction;
      return '<div class="menu-item outbox-transfer">' +
        '<b>' + esc(r.fileName) + '</b>' +
        (r.peerName
          ? ' <span class="muted tiny">' +
            (r.direction === 'Receiving' ? 'from ' : 'to ') +
            esc(r.peerName) + '</span>' : '') + '<br>' +
        '<span class="muted small">' + esc(status) +
        (r.hasPct ? ' · ' + r.pct + '%' : '') + '</span>' +
        (r.hasPct
          ? '<div class="upload-progress"><i style="width:' +
            r.pct + '%"></i></div>' : '') +
        '</div>';
    }).join('');
  }

  /* ---------------- render ---------------- */

  function entryHtml(e, now) {
    var failed = e.status === 'failed';
    var preview = e.textPreview || kindLabel(e.kind);
    var meta = [kindLabel(e.kind), failed ? COPY.failed : COPY.queued];
    var age = _ageLabel(e.createdAt, now);
    if (age) meta.push(age);
    if (e.attempts > 1) meta.push('tried ' + e.attempts + ' times');
    if (failed && e.errorCode) meta.push(e.errorCode);
    var attrs = ' data-outbox-id="' + esc(e.id) + '"' +
      ' data-chat-id="' + esc(e.chatId) + '"' +
      (e.clientMsgId
        ? ' data-client-msg-id="' + esc(e.clientMsgId) + '"' : '');
    return '<div class="menu-item outbox-entry' +
      (failed ? ' outbox-failed' : ' outbox-queued') + '">' +
      '<span>' + esc(preview) + '</span><br>' +
      '<span class="muted small">' + esc(meta.join(' · ')) + '</span>' +
      '<div class="outbox-actions">' +
      '<button class="chip" data-action="outbox-retry"' + attrs +
      '>' + esc(COPY.retry) + '</button>' +
      (isTextKind(e.kind)
        ? '<button class="chip" data-action="outbox-edit"' + attrs +
          '>' + esc(COPY.edit) + '</button>' : '') +
      '<button class="chip" data-action="outbox-discard"' + attrs +
      '>' + esc(COPY.discard) + '</button>' +
      '</div></div>';
  }

  function pendingHtml(pendingCount) {
    var n = Math.max(0, Math.floor(num(pendingCount)));
    var line = n === 0 ? COPY.pendingNone
      : n === 1 ? COPY.pendingOne
        : COPY.pendingMany.replace('{n}', String(n));
    return '<h4 class="outbox-pending-title">' +
      esc(COPY.pendingTitle) + '</h4>' +
      '<p class="small">' + esc(line) + '</p>' +
      '<p class="muted tiny">' + esc(COPY.pendingNote) + '</p>';
  }

  /* render(deps?) -> HTML string for the Outbox screen body.
     deps: {
       entries,      // optional override (tests); default list()
       now,          // optional ms clock for age labels
       pendingCount, // optional legacy aggregate (number);
                     // shown separately when provided
       transfers     // optional array or p2pTransfers map;
                     // section shown only when provided
     }
     Buttons are data-action only — no inline onclick; the
     coordinator wires one delegated listener:
       outbox-retry / outbox-edit / outbox-discard
       (+ data-outbox-id, data-chat-id, data-client-msg-id) */
  function render(deps) {
    try {
      var d = isObj(deps) ? deps : {};
      var now = num(d.now) || nowMs();
      var entries = Array.isArray(d.entries) ? d.entries : list();
      var groups = _groupByChat(entries);
      var html = '<div class="outbox-screen">' +
        '<p class="muted tiny outbox-scope">' + esc(COPY.scope) +
        '</p>';
      if (!groups.length) {
        html += '<p class="muted small" style="padding:10px 14px">' +
          esc(COPY.empty) + '</p>';
      } else {
        html += groups.map(function (g) {
          var summary = [];
          if (g.queued) summary.push(g.queued + ' queued');
          if (g.failed) summary.push(g.failed + ' failed');
          return '<h4 class="outbox-chat">' + esc(g.chatName) +
            ' <span class="muted tiny">' +
            esc(summary.join(' · ')) + '</span></h4>' +
            g.entries.map(function (e) {
              return entryHtml(e, now);
            }).join('');
        }).join('');
      }
      if (d.transfers !== undefined && d.transfers !== null) {
        html += transfersHtml(d.transfers);
      }
      if (d.pendingCount !== undefined && d.pendingCount !== null &&
          isFinite(Number(d.pendingCount))) {
        html += pendingHtml(d.pendingCount);
      }
      return html + '</div>';
    } catch (e) {
      return '<div class="outbox-screen"><p class="muted small">' +
        'The Outbox could not be shown.</p></div>';
    }
  }

  var api = {
    COPY: COPY,
    STORE_KEY: STORE_KEY,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_PREVIEW: MAX_PREVIEW,
    MAX_TEXT: MAX_TEXT,
    record: record,
    markSent: markSent,
    markFailed: markFailed,
    markRetrying: markRetrying,
    list: list,
    discard: discard,
    retryData: retryData,
    counts: counts,
    render: render,
    kindLabel: kindLabel,
    esc: esc,
    _ageLabel: _ageLabel,
    _groupByChat: _groupByChat,
    _sanitizeEntry: sanitizeEntry,
    _normalizeTransfers: normalizeTransfers,
    /* Test seam: inject a {getItem,setItem} storage (or null
       for memory-only) and reset the in-memory ledger. */
    _setStorageForTest: function (s) {
      storageOverride = s;
      memory = null;
    },
    _resetForTest: function () { memory = null; }
  };
  global.KsriOutbox = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
