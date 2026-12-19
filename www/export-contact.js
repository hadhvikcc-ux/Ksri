/* Ksri — Export chat + share contact card (docs/EXPORT_CONTACT_CARD.md).
 *
 * Client-only, no Firestore rules change, no new permission:
 *
 * EXPORT CHAT: one chat (DM, group, Notes to Self or a restored
 * copy) as a readable plain-text file, handed to the Android share
 * sheet, saved to Documents/Ksri, or downloaded on web. A warning
 * dialog comes first: the file is NOT encrypted and anyone who
 * gets it can read it. Media is never embedded — photos, videos,
 * voice notes and files appear as placeholders with their file
 * name when one is known. View-once media is a placeholder with
 * no caption. Messages deleted for everyone, and messages deleted
 * for me, are left out entirely (their text is not resurrected).
 *
 * History scope, stated in the dialog AND in the file header:
 * for a real chat Ksri pages backwards through Firestore history
 * with the existing loadOlderMessages cursor (500 a page), merged
 * with what is already loaded on this phone, up to EXPORT_MAX
 * messages (the newest ones). If the cap is hit, or fetching
 * older history fails part-way, the header says exactly that —
 * the file never claims to be complete when it is not. Local
 * chats export the messages on this phone.
 *
 * CONTACT CARD: share a person (name + @username only when they
 * have claimed one + their ksri://add QR code, the same payload
 * My QR code uses, built by www/qr-add.js) into the open chat as
 * a QR image message with a text caption, or out through the
 * system share sheet. No phone/email is ever put on a card: only
 * fields that already exist on the profile, and the username
 * line is omitted entirely when there is no username. Sending
 * into a chat goes through the ordinary sendChatMessage image
 * path (type 'image' + dataUrl + caption text), so older builds
 * see a photo with a caption and no rules change is needed. If
 * the QR image cannot be drawn on this device, the card is sent
 * as text only and the caption says so.
 *
 * Load order: before app.js (like call-links.js). No app globals
 * are touched at load time; esc/ic/toast/openModal/getChat/… are
 * read at call time via window.*.
 *
 * Browser:  window.KsriExportContact (+ window.openExportChat …)
 * Node:     const EC = require('./export-contact.js')  (pure fns)
 */
(function (global) {
  'use strict';

  var EXPORT_MAX = 5000;      /* newest messages kept in one file */
  var EXPORT_PAGE = 500;      /* loadOlderMessages page size */
  var CARD_QR_PIXELS = 512;   /* QR PNG edge sent into a chat */

  var COPY = {
    plainWarning: 'This file is plain text — it is not encrypted ' +
      'and anyone who gets the file can read the whole chat. ' +
      'Only share it with people you trust.',
    mediaNote: 'Photos, videos, voice notes and files are not ' +
      'included — they appear as placeholders (with the file ' +
      'name when Ksri knows it).',
    deletedNote: 'Messages deleted for everyone, and messages ' +
      'deleted for you, are left out.',
    realScope: 'Ksri will fetch this chat\u2019s history page by ' +
      'page, up to the newest ' + EXPORT_MAX.toLocaleString('en-IN') +
      ' messages. If older messages cannot be fetched, or the ' +
      'chat is longer than that, the file itself says so at the top.',
    localScope: 'This chat lives on this phone, so the file ' +
      'contains the messages on this phone.',
    cardNote: 'The card shows their name' +
      ' and @username (only if they have one) with a QR code ' +
      'anyone can scan in Ksri to start a chat with them. ' +
      'No phone number or email is included.',
    cardTextOnly: '(QR image could not be created on this ' +
      'device — paste the code below into Ksri \u2192 QR code ' +
      '\u2192 Paste a code instead.)'
  };

  /* ---------------- app-global accessors (call time) ---------------- */
  function esc(s) {
    if (typeof global.esc === 'function') return global.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function ic(name) {
    if (typeof global.ic === 'function') return global.ic(name);
    return '';
  }
  function toast(msg) { if (typeof global.toast === 'function') global.toast(msg); }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }
  function openModal(html) {
    if (typeof global.openModal === 'function') global.openModal(html);
  }
  function closeModal() {
    if (typeof global.closeModal === 'function') global.closeModal();
  }
  function getChat(id) {
    return (typeof global.getChat === 'function') ? global.getChat(id) : null;
  }
  function myUid() {
    if (typeof global.myUid === 'function') {
      try { return global.myUid(); } catch (e) { /* fall through */ }
    }
    var F = global.KsriFirebase;
    return (F && F.user && F.user.uid) || null;
  }
  function appState() { return global.state || null; }
  function plainError(err, fallback) {
    if (typeof global.plainError === 'function') {
      try { return global.plainError(err, fallback); } catch (e) { /* fall */ }
    }
    return (err && err.message) || fallback || 'Something went wrong.';
  }
  function isNative() {
    var cap = global.Capacitor;
    return !!(cap && cap.isNativePlatform && cap.isNativePlatform());
  }
  function plugin(name) {
    if (typeof global.getCapacitorPlugin === 'function') {
      try { return global.getCapacitorPlugin(name); } catch (e) { return null; }
    }
    var cap = global.Capacitor;
    if (!cap) return null;
    if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
    if (cap.registerPlugin) {
      try { return cap.registerPlugin(name); } catch (e) { return null; }
    }
    return null;
  }

  /* ---------------- pure helpers: export format ---------------- */

  function pad2(n) { return ('0' + n).slice(-2); }
  /* Local timestamp, unambiguous and sortable: 2026-12-19 17:55 */
  function stampLabel(ms) {
    var d = new Date(ms);
    if (!isFinite(d.getTime())) return 'date unknown';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' +
      pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' +
      pad2(d.getMinutes());
  }
  function exportFileName(chatName, whenMs) {
    var base = String(chatName || 'chat')
      .replace(/[^A-Za-z0-9 _-]/g, '').trim().replace(/\s+/g, '-')
      .slice(0, 40) || 'chat';
    var d = new Date(whenMs || Date.now());
    return 'ksri-chat-' + base + '-' + d.getFullYear() +
      pad2(d.getMonth() + 1) + pad2(d.getDate()) + '-' +
      pad2(d.getHours()) + pad2(d.getMinutes()) + '.txt';
  }
  function fmtSecs(secs) {
    var s = Math.max(0, Math.round(Number(secs) || 0));
    return Math.floor(s / 60) + ':' + pad2(s % 60);
  }

  /* One message -> its export body (no timestamp/sender prefix).
     Returns null for messages that must not appear at all:
     deleted, deleted-for-me, hidden, or the list preview stub. */
  function messageBody(m) {
    if (!m || m.id === 'preview' || m.deleted || m._hiddenForMe) return null;
    var text = String(m.text || '').trim();
    if (m.viewOnce) return '[View-once media — not included]';
    switch (m.type) {
      case 'image':
        return (m.sticker ? '[Sticker]' : '[Photo]') +
          (text && text !== 'Photo' && text !== 'Sticker' ? ' ' + text : '');
      case 'video':
        return '[Video' + (m.fileName ? ': ' + m.fileName : '') + ']' +
          (text && text !== 'Video' ? ' ' + text : '');
      case 'voice':
        return '[Voice message' +
          (m.voiceSecs ? ' ' + fmtSecs(m.voiceSecs) : '') + ']';
      case 'file':
        return '[File' + (m.fileName ? ': ' + m.fileName : '') + ']' +
          (text && text !== m.fileName ? ' ' + text : '');
      case 'poll': {
        var q = (m.poll && m.poll.question) || text || '';
        var opts = (m.poll && Array.isArray(m.poll.options))
          ? m.poll.options.map(function (o) {
              return '  - ' + (o && o.text ? o.text : '') +
                ' (' + ((o && o.votes) || 0) + ' votes)';
            }).join('\n') : '';
        return '[Poll] ' + q + (opts ? '\n' + opts : '');
      }
      case 'groupList': {
        var gl = m.groupList || {};
        var items = Array.isArray(gl.items) ? gl.items.map(function (it) {
          return '  - ' + ((it && it.done) ? '[x] ' : '[ ] ') +
            ((it && it.text) || '');
        }).join('\n') : '';
        return '[Shared list] ' + (gl.title || text || '') +
          (items ? '\n' + items : '');
      }
      case 'groupEvent': {
        var ge = m.groupEvent || {};
        return '[Event] ' + (ge.title || text || '') +
          (ge.at ? ' — ' + stampLabel(ge.at) : '');
      }
      case 'expenseSplit': {
        var es = m.expenseSplit || {};
        return '[Expense split] ' + (es.title || text || '') +
          (es.amount ? ' — ' + es.amount : '');
      }
      case 'live-location':
        return '[Live location was shared]';
      default:
        return text || null;
    }
  }

  /* Sender label for one message. nameFor(uid) may resolve a
     profile name; loaded messages already carry `from`. */
  function senderLabel(m, opts) {
    opts = opts || {};
    if (m.senderId && opts.myUid && m.senderId === opts.myUid) {
      return opts.myName || 'You';
    }
    if (m.from === 'me') return opts.myName || 'You';
    if (m.senderId && typeof opts.nameFor === 'function') {
      var n = opts.nameFor(m.senderId);
      if (n) return n;
    }
    if (m.from && m.from !== 'other' && m.from !== '…') return m.from;
    if (opts.chatName && !opts.isGroup) return opts.chatName;
    return 'Ksri user';
  }

  /* The whole file. opts: { chatName, isGroup, exportedAtMs,
     scopeNote, myUid, myName, nameFor } — scopeNote is written
     verbatim into the header so the file states its own limits. */
  function formatChatExport(messages, opts) {
    opts = opts || {};
    var sorted = (messages || []).slice().sort(function (a, b) {
      return ((a.time || 0) - (b.time || 0)) ||
        String(a.id || '').localeCompare(String(b.id || ''));
    });
    var lines = [];
    var included = 0;
    sorted.forEach(function (m) {
      var body = messageBody(m);
      if (body === null) return;
      included++;
      lines.push('[' + stampLabel(m.time) + '] ' +
        senderLabel(m, opts) + ': ' + body);
    });
    var header = [
      'Ksri chat export — ' + (opts.chatName || 'Chat') +
        (opts.isGroup ? ' (group)' : ''),
      'Exported ' + stampLabel(opts.exportedAtMs || Date.now()) +
        ' · ' + included + ' message' + (included === 1 ? '' : 's'),
      'Scope: ' + (opts.scopeNote || 'Messages loaded on this phone.'),
      'This is a plain-text file. Anyone who has it can read it. ' +
        'Media is shown as placeholders and is not included.',
      ''
    ];
    return {
      text: header.concat(lines).join('\n') + '\n',
      included: included
    };
  }

  /* Map a raw Firestore message doc (loadOlderMessages shape) to
     the loaded-message shape the formatter reads. */
  function mapRawMessage(d, me) {
    if (!d) return null;
    var t = 0;
    if (d.createdAt && typeof d.createdAt.toMillis === 'function') {
      t = d.createdAt.toMillis();
    } else if (typeof d.createdAt === 'number') t = d.createdAt;
    else if (d.createdAt && typeof d.createdAt.seconds === 'number') {
      t = d.createdAt.seconds * 1000;
    }
    var m = {
      id: d._id || d.id || '',
      senderId: d.senderId || null,
      from: (me && d.senderId === me) ? 'me' : null,
      text: d.deleted ? '' : (d.text || ''),
      time: t,
      type: d.type || 'text',
      deleted: !!d.deleted,
      fileName: d.fileName || null,
      voiceSecs: d.voiceSecs || null,
      viewOnce: !!d.viewOnce,
      sticker: !!d.sticker,
      poll: d.poll || null,
      groupList: d.groupList || null,
      groupEvent: d.groupEvent || null,
      expenseSplit: d.expenseSplit || null
    };
    if (me && Array.isArray(d.deletedFor) &&
        d.deletedFor.indexOf(me) !== -1) m._hiddenForMe = true;
    return m;
  }

  /* ---------------- pure helpers: contact card ---------------- */

  var USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
  function cleanUsername(u) {
    var h = String(u == null ? '' : u).trim().replace(/^@/, '').toLowerCase();
    if (!USERNAME_RE.test(h) || /_$/.test(h) || /__/.test(h)) return '';
    return h;
  }
  /* Normalise a contact from any source (listUsers profile, chat
     otherUid, my own profile). Only real fields survive: uid,
     name, username ('' when none). Never phone/email. */
  function normalizeContact(raw) {
    if (!raw || !raw.uid) return null;
    var name = String(raw.displayName || raw.name || '').trim().slice(0, 60);
    return {
      uid: String(raw.uid),
      name: name || 'Ksri user',
      username: cleanUsername(raw.username)
    };
  }
  function cardPayload(contact) {
    var c = normalizeContact(contact);
    if (!c) return null;
    if (global.KsriQrAdd &&
        typeof global.KsriQrAdd.buildAddPayload === 'function') {
      return global.KsriQrAdd.buildAddPayload(
        c.uid, c.name, '', c.username);
    }
    /* qr-add.js not loaded (should not happen): same v1 shape,
       no contact field ever. */
    var payload = 'ksri://add/v1/' + c.uid + '?n=' +
      encodeURIComponent(c.name);
    if (c.username) payload += '&u=' + c.username;
    return payload;
  }
  /* The card as readable text (caption / share-sheet text). The
     @username line exists only when a username exists. */
  function contactCardText(contact, opts) {
    var c = normalizeContact(contact);
    if (!c) return '';
    opts = opts || {};
    var lines = ['Ksri contact card', c.name];
    if (c.username) lines.push('@' + c.username);
    if (opts.textOnly) lines.push(COPY.cardTextOnly);
    lines.push('Scan the QR code in Ksri to start a chat, or ' +
      'paste this code in Ksri \u2192 QR code \u2192 Paste a code:');
    lines.push(cardPayload(c) || '');
    return lines.join('\n');
  }
  /* Draw the QR modules to a PNG data URL with the existing
     encoder (www/qrcode-gen.js). Returns null when canvas or the
     encoder is unavailable — callers then send text only and
     say so, never a fake QR. */
  function cardQrPngDataUrl(contact) {
    var payload = cardPayload(contact);
    if (!payload || !global.KsriQrGen || !global.document ||
        typeof global.document.createElement !== 'function') return null;
    var qr = null;
    var levels = ['Q', 'M', 'L'];
    for (var i = 0; i < levels.length && !qr; i++) {
      try { qr = global.KsriQrGen.encode(payload, { ecLevel: levels[i] }); }
      catch (e) { qr = null; }
    }
    if (!qr || !qr.modules) return null;
    try {
      var quiet = 4;
      var cells = qr.size + quiet * 2;
      var scale = Math.max(1, Math.floor(CARD_QR_PIXELS / cells));
      var edge = cells * scale;
      var canvas = global.document.createElement('canvas');
      canvas.width = edge;
      canvas.height = edge;
      var ctx2 = canvas.getContext && canvas.getContext('2d');
      if (!ctx2 || typeof canvas.toDataURL !== 'function') return null;
      ctx2.fillStyle = '#ffffff';
      ctx2.fillRect(0, 0, edge, edge);
      ctx2.fillStyle = '#000000';
      for (var y = 0; y < qr.size; y++) {
        for (var x = 0; x < qr.size; x++) {
          if (qr.modules[y][x]) {
            ctx2.fillRect((x + quiet) * scale, (y + quiet) * scale,
              scale, scale);
          }
        }
      }
      var url = canvas.toDataURL('image/png');
      return (url && url.indexOf('data:image/png') === 0) ? url : null;
    } catch (e) { return null; }
  }
  function cardQrSvg(contact) {
    var payload = cardPayload(contact);
    if (!payload || !global.KsriQrGen) return null;
    var levels = ['Q', 'M', 'L'];
    for (var i = 0; i < levels.length; i++) {
      try {
        var qr = global.KsriQrGen.encode(payload, { ecLevel: levels[i] });
        return global.KsriQrGen.toSvg(qr, { quiet: 4 });
      } catch (e) { /* next level down */ }
    }
    return null;
  }

  /* ---------------- export flow ---------------- */

  var exportBusy = false;

  function loadedMessages(chat) {
    return (chat.messages || []).filter(function (m) {
      return m && m.id && m.id !== 'preview' && !m._hiddenForMe;
    });
  }

  function openExportChat(chatId) {
    var chat = getChat(chatId);
    if (!chat) return;
    var scope = chat.real ? COPY.realScope : COPY.localScope;
    var native = isNative();
    openModal('<h3>' + ic('download') + ' Export chat</h3>' +
      '<p class="small">Export <b>' + esc(chat.name || 'this chat') +
      '</b> as a readable text file.</p>' +
      '<p class="small"><b>Plain-text warning:</b> ' +
      esc(COPY.plainWarning) + '</p>' +
      '<p class="muted small">' + esc(scope) + '</p>' +
      '<p class="muted small">' + esc(COPY.mediaNote) + ' ' +
      esc(COPY.deletedNote) + '</p>' +
      (native
        ? '<button class="btn-primary" onclick="doExportChat(\'' +
            esc(chat.id) + '\',\'share\')">' + ic('forward') +
            ' Share file…</button>' +
          '<button class="btn-outline" style="width:100%" ' +
            'onclick="doExportChat(\'' + esc(chat.id) +
            '\',\'documents\')">' + ic('download') +
            ' Save to Documents/Ksri</button>'
        : '<button class="btn-primary" onclick="doExportChat(\'' +
            esc(chat.id) + '\',\'download\')">' + ic('download') +
            ' Download text file</button>') +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="closeModal()">Cancel</button>');
  }

  /* Collect messages + an honest scope note. Real chats page
     backwards from now; whatever is loaded merges in (it covers
     just-sent messages whose server timestamp is still pending).
     Fetch failure never blocks the export: the file then holds
     what this phone has, and the header says fetching failed. */
  function collectExportMessages(chat, onProgress) {
    var me = myUid();
    var byId = {};
    loadedMessages(chat).forEach(function (m) { byId[m.id] = m; });
    var loadedCount = Object.keys(byId).length;
    var F = global.KsriFirebase;
    if (!chat.real || !F || typeof F.loadOlderMessages !== 'function') {
      return Promise.resolve({
        messages: Object.keys(byId).map(function (id) { return byId[id]; }),
        scopeNote: chat.real
          ? 'Only the ' + loadedCount + ' messages loaded on this ' +
            'phone — older history could not be fetched here.'
          : 'All ' + loadedCount + ' messages in this chat on ' +
            'this phone.'
      });
    }
    var cursor = { time: Date.now() + 60000 };
    var fetched = 0;
    var truncated = false;
    var fetchFailed = false;
    function page() {
      if (Object.keys(byId).length >= EXPORT_MAX) {
        truncated = true;
        return Promise.resolve();
      }
      return F.loadOlderMessages(chat.id, cursor, EXPORT_PAGE)
        .then(function (res) {
          var docs = (res && res.docs) || [];
          var oldest = null;
          docs.forEach(function (d) {
            var m = mapRawMessage(d, me);
            if (!m || !m.id) return;
            fetched++;
            if (!byId[m.id]) byId[m.id] = m;
            if (!oldest || m.time < oldest.time) oldest = m;
          });
          if (onProgress) onProgress(Object.keys(byId).length);
          if (!docs.length || !res.hasMoreOlder) return undefined;
          if (Object.keys(byId).length >= EXPORT_MAX) {
            truncated = true;
            return undefined;
          }
          if (!oldest) return undefined;
          cursor = { id: oldest.id, time: oldest.time };
          return page();
        })
        .catch(function () { fetchFailed = true; });
    }
    return page().then(function () {
      var messages = Object.keys(byId).map(function (id) { return byId[id]; });
      messages.sort(function (a, b) {
        return ((a.time || 0) - (b.time || 0)) ||
          String(a.id).localeCompare(String(b.id));
      });
      if (messages.length > EXPORT_MAX) {
        messages = messages.slice(messages.length - EXPORT_MAX);
        truncated = true;
      }
      var scopeNote;
      if (truncated) {
        scopeNote = 'The newest ' + EXPORT_MAX.toLocaleString('en-IN') +
          ' messages. This chat is longer — older messages are ' +
          'not in this file.';
      } else if (fetchFailed && fetched === 0) {
        scopeNote = 'Only the ' + loadedCount + ' messages loaded ' +
          'on this phone — fetching older history failed (check ' +
          'your connection and export again for the full chat).';
      } else if (fetchFailed) {
        scopeNote = 'History fetched page by page until fetching ' +
          'failed, plus messages loaded on this phone. Older ' +
          'messages may be missing — export again when online ' +
          'for the full chat.';
      } else {
        scopeNote = 'Full chat history fetched from Ksri, plus ' +
          'any messages loaded on this phone.';
      }
      return { messages: messages, scopeNote: scopeNote };
    });
  }

  function deliverExportFile(fileName, text, mode) {
    if (mode === 'download' || !isNative()) {
      var blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      var a = global.document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fileName;
      if (global.document.body && global.document.body.appendChild) {
        global.document.body.appendChild(a);
        a.click();
        global.document.body.removeChild(a);
      } else a.click();
      return Promise.resolve('downloaded');
    }
    var Filesystem = plugin('Filesystem');
    if (!Filesystem) {
      return Promise.reject(new Error(
        'File saving is not available in this build.'));
    }
    if (mode === 'share') {
      var Share = plugin('Share');
      if (!Share) {
        return Promise.reject(new Error(
          'Sharing is not available in this build.'));
      }
      return Filesystem.writeFile({
        path: fileName, data: text, directory: 'CACHE', encoding: 'utf8'
      }).then(function (res) {
        return Share.share({
          title: 'Ksri chat export', files: [res.uri],
          dialogTitle: 'Save or send this chat export'
        });
      }).then(function () { return 'shared'; })
        .catch(function () {
          throw new Error('Sharing did not finish — the file ' +
            'was not shared. You can save it to Documents/Ksri instead.');
        });
    }
    return Filesystem.writeFile({
      path: 'Ksri/' + fileName, data: text, directory: 'DOCUMENTS',
      recursive: true, encoding: 'utf8'
    }).then(function () { return 'Documents/Ksri'; })
      .catch(function () {
        /* Scoped storage can refuse Documents: hand the file to
           the share sheet instead, and say exactly that. */
        var Share2 = plugin('Share');
        if (!Share2) {
          throw new Error('Could not save to Documents/Ksri on this phone.');
        }
        return Filesystem.writeFile({
          path: fileName, data: text, directory: 'CACHE', encoding: 'utf8'
        }).then(function (res) {
          return Share2.share({
            title: 'Ksri chat export', files: [res.uri],
            dialogTitle: 'Save your chat export'
          });
        }).then(function () {
          return 'shared (Documents/Ksri was not writable)';
        });
      });
  }

  function doExportChat(chatId, mode) {
    var chat = getChat(chatId);
    if (!chat || exportBusy) return Promise.resolve(false);
    exportBusy = true;
    openModal('<h3>' + ic('download') + ' Export chat</h3>' +
      '<p class="small" id="export-progress">Reading messages…</p>' +
      '<p class="muted small">' + esc(COPY.plainWarning) + '</p>');
    return collectExportMessages(chat, function (n) {
      var el = global.document &&
        global.document.getElementById('export-progress');
      if (el) el.textContent = 'Reading messages… ' + n + ' so far';
    }).then(function (collected) {
      var st = appState();
      var built = formatChatExport(collected.messages, {
        chatName: chat.name || 'Chat',
        isGroup: !!chat.isGroup,
        exportedAtMs: Date.now(),
        scopeNote: collected.scopeNote,
        myUid: myUid(),
        myName: (st && st.user && st.user.name) || 'You',
        nameFor: function (uid) {
          if (typeof global.ksriSenderName === 'function') {
            try { return global.ksriSenderName(chat, uid); }
            catch (e) { return null; }
          }
          if (!chat.isGroup && chat.otherUid === uid) return chat.name;
          if (typeof global.groupPeerName === 'function') {
            try { return global.groupPeerName(uid); }
            catch (e) { return null; }
          }
          return null;
        }
      });
      var fileName = exportFileName(chat.name, Date.now());
      return deliverExportFile(fileName, built.text, mode)
        .then(function (where) {
          exportBusy = false;
          openModal('<h3>' + ic('check') + ' Chat exported</h3>' +
            '<p class="small"><b>' + esc(fileName) + '</b>' +
            (where === 'Documents/Ksri'
              ? ' is in your <b>Documents/Ksri</b> folder.' : '') +
            '<br>' + built.included + ' messages · ' +
            esc(collected.scopeNote) +
            '<br>Plain text — anyone with the file can read it.</p>' +
            '<button class="btn-primary" onclick="closeModal()">Done</button>');
          return true;
        });
    }).catch(function (err) {
      exportBusy = false;
      openModal('<h3>' + ic('download') + ' Export chat</h3>' +
        '<p class="error">' +
        esc(plainError(err, 'Could not export this chat.')) + '</p>' +
        '<div class="modal-actions">' +
        '<button class="btn-outline" onclick="closeModal()">Close</button>' +
        '<button class="btn-primary" onclick="openExportChat(\'' +
        esc(chat.id) + '\')">Try again</button></div>');
      return false;
    });
  }

  /* ---------------- contact-card flow ---------------- */

  var cardState = null; /* { chatId, contacts: {uid: contact} } */

  function myContact() {
    var st = appState();
    var handle = '';
    if (global.KsriUsername &&
        typeof global.KsriUsername.myHandle === 'function') {
      try { handle = global.KsriUsername.myHandle() || ''; }
      catch (e) { handle = ''; }
    }
    if (!handle && st && st.user) handle = st.user.username || '';
    return normalizeContact({
      uid: myUid(),
      name: (st && st.user && st.user.name) || 'You',
      username: handle
    });
  }

  /* Picker: my own card first, then people on Ksri (the same
     listUsers source the group/member pickers use). */
  function openShareContactCard(chatId) {
    var chat = getChat(chatId);
    if (!chat) return Promise.resolve(false);
    if (chat.restored) {
      toast('This is a restored backup copy on this phone only — ' +
        'open the original chat to message.');
      return Promise.resolve(false);
    }
    cardState = { chatId: chatId, contacts: {} };
    var mine = myContact();
    if (mine) cardState.contacts[mine.uid] = mine;
    openModal('<h3>' + ic('user') + ' Share contact card</h3>' +
      '<p class="muted small">Loading people…</p>');
    var F = global.KsriFirebase;
    var load = (chat.real && F && typeof F.listUsers === 'function')
      ? F.listUsers(30).catch(function () { return []; })
      : Promise.resolve([]);
    return load.then(function (users) {
      (users || []).forEach(function (u) {
        var c = normalizeContact(u);
        if (c && c.uid !== myUid()) cardState.contacts[c.uid] = c;
      });
      /* The DM partner is always offerable, even past the list cap. */
      if (chat.real && !chat.isGroup && chat.otherUid &&
          !cardState.contacts[chat.otherUid]) {
        cardState.contacts[chat.otherUid] = normalizeContact({
          uid: chat.otherUid, name: chat.name, username: ''
        });
      }
      renderCardPicker(chat);
      return true;
    });
  }

  function renderCardPicker(chat) {
    var contacts = Object.keys(cardState.contacts).map(function (uid) {
      return cardState.contacts[uid];
    });
    var me = myUid();
    contacts.sort(function (a, b) {
      if (a.uid === me) return -1;
      if (b.uid === me) return 1;
      return a.name.localeCompare(b.name);
    });
    var rows = contacts.map(function (c) {
      return '<button class="menu-item" onclick="openContactCard(\'' +
        esc(c.uid) + '\')">' + ic('user') + ' ' +
        esc(c.uid === me ? 'My card (' + c.name + ')' : c.name) +
        (c.username ? ' <span class="muted small">@' +
          esc(c.username) + '</span>' : '') + '</button>';
    }).join('');
    openModal('<h3>' + ic('user') + ' Share contact card</h3>' +
      '<p class="muted small">Pick whose card to share into ' +
      esc(chat.name || 'this chat') + '. ' + esc(COPY.cardNote) + '</p>' +
      (rows || '<p class="muted small">No contacts available yet.</p>') +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="closeModal()">Cancel</button>');
  }

  /* Card preview with Send / Share actions. Also reachable from
     contact info for one person (chatId = that DM). */
  function openContactCard(uid, chatId) {
    if (!cardState) cardState = { chatId: chatId || null, contacts: {} };
    if (chatId) cardState.chatId = chatId;
    var contact = cardState.contacts[uid] || null;
    if (!contact && uid === myUid()) contact = myContact();
    if (!contact) {
      var chat = cardState.chatId ? getChat(cardState.chatId) : null;
      if (chat && chat.otherUid === uid) {
        contact = normalizeContact(
          { uid: uid, name: chat.name, username: '' });
        /* Username from the live profile when app.js exposes it. */
        if (typeof global.ksriProfileUsername === 'function') {
          try {
            contact.username = cleanUsername(
              global.ksriProfileUsername(uid));
          } catch (e) { /* stays '' — omitted honestly */ }
        }
      }
    }
    if (!contact || !cardPayload(contact)) {
      toastError('That contact is not available.');
      return;
    }
    cardState.contacts[uid] = contact;
    var svg = cardQrSvg(contact);
    var chat2 = cardState.chatId ? getChat(cardState.chatId) : null;
    openModal('<h3>' + ic('user') + ' Contact card</h3>' +
      '<div style="text-align:center">' +
      '<div class="lbl"><b>' + esc(contact.name) + '</b></div>' +
      (contact.username
        ? '<div class="val muted small">@' + esc(contact.username) + '</div>'
        : '') +
      (svg
        ? '<div class="qr-card" style="max-width:240px;margin:10px auto">' +
          svg + '</div>'
        : '<p class="muted small">' + esc(COPY.cardTextOnly) + '</p>') +
      '</div>' +
      '<p class="muted small">' + esc(COPY.cardNote) + '</p>' +
      (chat2 && !chat2.restored
        ? '<button class="btn-primary" onclick="sendContactCard(\'' +
          esc(uid) + '\')">' + ic('forward') + ' Send to ' +
          esc(chat2.name || 'this chat') + '</button>'
        : '') +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="shareContactCardSheet(\'' + esc(uid) + '\')">' +
      ic('forward') + ' Share via…</button>' +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="closeModal()">Cancel</button>');
  }

  function sendContactCard(uid) {
    var contact = cardState && cardState.contacts[uid];
    var chat = cardState && cardState.chatId
      ? getChat(cardState.chatId) : null;
    if (!contact || !chat) return Promise.resolve(false);
    if (typeof global.guardCanSend === 'function' &&
        !global.guardCanSend(chat)) return Promise.resolve(false);
    var png = cardQrPngDataUrl(contact);
    var text = contactCardText(contact, { textOnly: !png });
    var F = global.KsriFirebase;
    var done = function () {
      closeModal();
      toast('Contact card sent');
      return true;
    };
    var fail = function (err) {
      toastError('Could not send the contact card: ' +
        plainError(err, 'try again.'));
      return false;
    };
    if (chat.real && F && typeof F.sendChatMessage === 'function') {
      var extra = png ? { type: 'image', dataUrl: png } : {};
      return F.sendChatMessage(chat.id, text, extra)
        .then(done).catch(fail);
    }
    /* Local chat (Notes to Self / on-phone): keep the card here. */
    if (typeof global.pushLocalCardMessage === 'function') {
      global.pushLocalCardMessage(chat, text, png);
      return Promise.resolve(done());
    }
    toastError('Contact cards need a real chat — sign in first.');
    return Promise.resolve(false);
  }

  function shareContactCardSheet(uid) {
    var contact = cardState && cardState.contacts[uid];
    if (!contact) return Promise.resolve(false);
    var png = cardQrPngDataUrl(contact);
    var text = contactCardText(contact, { textOnly: !png });
    if (isNative()) {
      var Filesystem = plugin('Filesystem');
      var Share = plugin('Share');
      if (Filesystem && Share && png) {
        var base64 = png.split(',')[1] || '';
        var fileName = 'ksri-contact-' +
          (contact.username || contact.name.replace(/\s+/g, '-')
            .toLowerCase()) + '.png';
        return Filesystem.writeFile({
          path: fileName, data: base64, directory: 'CACHE'
        }).then(function (res) {
          return Share.share({
            title: 'Ksri contact card', text: text,
            files: [res.uri], dialogTitle: 'Share contact card'
          });
        }).then(function () { closeModal(); return true; })
          .catch(function () {
            toastError('Sharing did not finish — the card was not shared.');
            return false;
          });
      }
      if (Share) {
        return Share.share({ title: 'Ksri contact card', text: text })
          .then(function () { closeModal(); return true; })
          .catch(function () { return false; });
      }
    }
    if (global.navigator && typeof global.navigator.share === 'function') {
      return global.navigator.share({ text: text })
        .then(function () { closeModal(); return true; })
        .catch(function () { return false; });
    }
    if (global.navigator && global.navigator.clipboard &&
        global.navigator.clipboard.writeText) {
      return global.navigator.clipboard.writeText(text)
        .then(function () {
          toast('Contact card copied — paste it anywhere');
          closeModal();
          return true;
        }).catch(function () { toast(text); return false; });
    }
    toast(text);
    return Promise.resolve(false);
  }

  var api = {
    COPY: COPY,
    EXPORT_MAX: EXPORT_MAX,
    EXPORT_PAGE: EXPORT_PAGE,
    stampLabel: stampLabel,
    exportFileName: exportFileName,
    messageBody: messageBody,
    senderLabel: senderLabel,
    formatChatExport: formatChatExport,
    mapRawMessage: mapRawMessage,
    collectExportMessages: collectExportMessages,
    cleanUsername: cleanUsername,
    normalizeContact: normalizeContact,
    cardPayload: cardPayload,
    contactCardText: contactCardText,
    cardQrPngDataUrl: cardQrPngDataUrl,
    cardQrSvg: cardQrSvg,
    myContact: myContact,
    openExportChat: openExportChat,
    doExportChat: doExportChat,
    openShareContactCard: openShareContactCard,
    openContactCard: openContactCard,
    sendContactCard: sendContactCard,
    shareContactCardSheet: shareContactCardSheet,
    _setCardStateForTest: function (s) { cardState = s; },
    _getCardStateForTest: function () { return cardState; }
  };
  global.KsriExportContact = api;
  global.openExportChat = openExportChat;
  global.doExportChat = doExportChat;
  global.openShareContactCard = openShareContactCard;
  global.openContactCard = openContactCard;
  global.sendContactCard = sendContactCard;
  global.shareContactCardSheet = shareContactCardSheet;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
