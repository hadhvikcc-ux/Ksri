/* Ksri — Message reminders & smart folders.
 *
 * MESSAGE REMINDERS: long-press a message → "Remind me" → in
 * 1 hour, tomorrow morning (9:00 AM local, next calendar day), or a
 * custom date/time. The reminder is a LOCAL notification on this
 * phone only (@capacitor/local-notifications, the scheduled-call /
 * group-event pattern) — no FCM, no server, nobody else is told.
 * Notification ids live in the 770000 band (cleanup 730001, call
 * reminders 740000+, daily word 750000+, group events 760000+), one
 * fixed id per reminder so re-setting replaces instead of stacking.
 * Entries persist in localStorage under ksri_message_reminders_v1
 * and are rescheduled on every app entry, so they survive restart
 * and reboot (the plugin keeps the alarm; the reschedule also
 * refreshes the privacy wording below). One reminder per message,
 * at most MAX_REMINDERS (50) at once.
 *
 * Honest limits, stated in the UI: if Ksri is force-stopped,
 * Android will not deliver the notification until Ksri is opened
 * again (then it is due in Settings → Message reminders). Battery
 * optimisation may delay it a little. With no plugin (web/preview)
 * or notification permission denied, the reminder is still stored
 * and fires in-app when Ksri is open — the toast says which.
 *
 * Privacy: there is no notification-content setting in Ksri, so the
 * rule is: sender/chat + preview are shown UNLESS the App Lock is
 * on or the chat itself is locked, in which case the notification
 * is generic ("You have a message reminder in Ksri"). The body is
 * recomputed on every reschedule (app entry, App Lock or chat-lock
 * toggle), so turning a lock on hides previews from then on.
 * An explicit reminder fires even if message notifications are
 * turned off in Settings — the user asked for this one by name.
 *
 * Tap routing: extra.kind = 'message-reminder'. A tap before
 * sign-in finishes, or while the App Lock (or that chat's lock) is
 * up, is stashed and replayed after unlock — never navigated
 * behind a lock (the widget-tap pattern). A live message jumps via
 * jumpToMessage (history paging + highlight). A deleted message
 * lands in the chat with an honest toast; a gone chat clears the
 * reminder with an honest toast. Deleting a message (for me or
 * for everyone, on this phone) cancels its reminder; a remote
 * delete-for-everyone is only seen on tap, which then lands in
 * the chat and says the message was deleted.
 *
 * SMART FOLDERS: the chat-list chips (All / Unread / Personal /
 * Work / Groups) with real counts. Counts are chats per folder
 * over the visible base: archived chats never count or appear
 * (they live in the Archived section below, unfiltered, as
 * before), demo chats do not count in real mode, and locked chats
 * do not count while locked chats are hidden (the Locked chats
 * row carries its own count — chip counts must not leak them).
 * Search narrows within the selected folder; counts themselves
 * ignore the search text. The selection persists in state.folder
 * and the active chip is re-synced on every render, so a restart
 * restores both. There is no Favourites chip: Ksri has no
 * chat-favourite concept (pinned is pinning, starred is
 * per-message), and relabelling either would be a fake feature.
 *
 * Load order: before app.js (like group-lists.js). App globals are
 * read at call time via window.*; inline handlers are published
 * below.
 *
 * Browser:  window.KsriReminders (+ window.openMessageReminders …)
 * Node:     const MR = require('./reminders.js')  (pure functions)
 */
(function (global) {
  'use strict';

  /* ---------------- constants ---------------- */

  var STORE_KEY = 'ksri_message_reminders_v1';
  var ID_BASE = 770000; /* cleanup 730001, calls 740000+, daily word
                           750000+, group events 760000+ */
  var ID_SPAN = 9000;   /* 770000–778999, clear of every other band */
  var MAX_REMINDERS = 50;
  var MAX_PREVIEW = 120;
  var PRUNE_AFTER_MS = 7 * 24 * 3600000; /* due entries kept a week */
  var FOLDERS = [
    { id: 'all', label: 'All' },
    { id: 'unread', label: 'Unread' },
    { id: 'personal', label: 'Personal' },
    { id: 'work', label: 'Work' },
    { id: 'groups', label: 'Groups' }
  ];

  /* ---------------- small pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function fail(error) { return { ok: false, error: error }; }

  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtClock(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    return (h % 12 || 12) + ':' + m + ' ' + (h >= 12 ? 'pm' : 'am');
  }
  /* "today 7:02 pm" / "tomorrow 9:00 am" / "Sat 20 Dec, 9:00 am" */
  function fmtWhen(ts, now) {
    if (!ts) return '';
    var d = new Date(ts), n = new Date(now || Date.now());
    var day = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diff = Math.round((day(d) - day(n)) / 86400000);
    if (diff === 0) return 'today ' + fmtClock(ts);
    if (diff === 1) return 'tomorrow ' + fmtClock(ts);
    if (diff === -1) return 'yesterday ' + fmtClock(ts);
    return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] +
      (d.getFullYear() !== n.getFullYear() ? ' ' + d.getFullYear() : '') +
      ', ' + fmtClock(ts);
  }

  /* ---------------- reminder timing (pure) ---------------- */

  function inOneHour(now) { return (now || Date.now()) + 3600000; }
  /* Tomorrow morning = 9:00 AM local on the next calendar day,
     whatever the current time is. */
  function tomorrowMorning(now) {
    var d = new Date(now || Date.now());
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    return d.getTime();
  }
  /* A datetime-local value ("2026-12-20T09:30") in local time. */
  function parseCustom(value, now) {
    var at = new Date(String(value || '')).getTime();
    if (!at || isNaN(at)) return fail('Pick a date and time for the reminder.');
    if (at <= (now || Date.now())) {
      return fail('That time has already passed — pick a future date and time.');
    }
    return { ok: true, at: at };
  }

  /* ---------------- reminder entries (pure) ---------------- */

  function previewOf(m) {
    if (!m) return 'Message';
    if (m.deleted) return 'Deleted message';
    var text = cleanText(m.text, MAX_PREVIEW);
    if (m.type === 'image') return text && text !== 'Photo' ? 'Photo · ' + text : 'Photo';
    if (m.type === 'video') return 'Video' + (text ? ' · ' + text : '');
    if (m.type === 'voice') return text || 'Voice message';
    if (m.type === 'file') return cleanText(m.fileName, MAX_PREVIEW) || text || 'File';
    if (m.type === 'poll') return 'Poll' + (m.poll && m.poll.question ? ': ' + cleanText(m.poll.question, 80) : '');
    return text || 'Message';
  }
  function senderOf(chat, m) {
    if (!m) return '';
    if (m.from === 'me') return 'You';
    if (chat && chat.isGroup) return cleanText(m.from, 60) || 'Someone';
    return cleanText((chat && chat.name) || m.from, 60);
  }
  /* Notification title/body. hideContent (App Lock on, or the chat
     is locked) keeps sender and preview off the lock screen. */
  function notifContent(entry, hideContent) {
    if (hideContent) {
      return {
        title: 'Ksri reminder',
        body: 'You have a message reminder in Ksri. Tap to open it.'
      };
    }
    var who = entry.sender || entry.chatName || 'Ksri';
    var where = entry.chatName && entry.chatName !== who
      ? ' in ' + entry.chatName : '';
    return {
      title: 'Reminder: ' + who + where,
      body: (entry.preview || 'Message') + ' — tap to open the message.'
    };
  }
  function notifIdFor(key, taken) {
    var h = 0, s = String(key || '');
    for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) % ID_SPAN;
    var id = ID_BASE + h;
    var guard = 0;
    while ((taken || []).indexOf(id) !== -1 && guard++ < ID_SPAN) {
      id = ID_BASE + ((id - ID_BASE + 1) % ID_SPAN);
    }
    return id;
  }
  function sanitizeEntry(raw) {
    if (!isObj(raw)) return null;
    var chatId = String(raw.chatId || ''), msgId = String(raw.msgId || '');
    var at = Number(raw.at);
    if (!chatId || !msgId || !isFinite(at) || at <= 0) return null;
    return {
      id: String(raw.id || (chatId + ':' + msgId)),
      chatId: chatId,
      msgId: msgId,
      chatName: cleanText(raw.chatName, 80),
      sender: cleanText(raw.sender, 60),
      preview: cleanText(raw.preview, MAX_PREVIEW) || 'Message',
      at: Math.round(at),
      notifId: Number(raw.notifId) > 0 ? Math.round(Number(raw.notifId)) : 0,
      native: !!raw.native,
      fired: !!raw.fired,
      createdAt: Number(raw.createdAt) > 0 ? Math.round(Number(raw.createdAt)) : 0
    };
  }
  function sanitizeList(raw) {
    if (!Array.isArray(raw)) return [];
    var seen = {}, out = [];
    raw.forEach(function (r) {
      var e = sanitizeEntry(r);
      if (!e) return;
      var key = e.chatId + ':' + e.msgId;
      if (seen[key]) return; /* one reminder per message */
      seen[key] = true;
      out.push(e);
    });
    return out.slice(0, MAX_REMINDERS);
  }
  /* Insert or replace (same chat+message) under the cap. Pure:
     returns the new list, never mutates the old one. */
  function planSet(list, entry) {
    var clean = sanitizeList(list);
    var e = sanitizeEntry(entry);
    if (!e) return fail('That reminder could not be set.');
    var idx = -1;
    clean.forEach(function (x, i) {
      if (x.chatId === e.chatId && x.msgId === e.msgId) idx = i;
    });
    if (idx === -1 && clean.length >= MAX_REMINDERS) {
      return fail('You already have ' + MAX_REMINDERS + ' message reminders — ' +
        'cancel one in Settings → Message reminders first.');
    }
    var taken = clean.filter(function (x, i) { return i !== idx; })
      .map(function (x) { return x.notifId; }).filter(Boolean);
    if (idx !== -1) { e.id = clean[idx].id; e.notifId = clean[idx].notifId; }
    if (!e.notifId || taken.indexOf(e.notifId) !== -1) {
      e.notifId = notifIdFor(e.chatId + ':' + e.msgId, taken);
    }
    if (idx === -1) clean.push(e); else clean[idx] = e;
    clean.sort(function (a, b) { return a.at - b.at; });
    return { ok: true, list: clean, entry: e, replaced: idx !== -1 };
  }
  /* Drop entries due more than a week ago (tapped/cancelled ones
     are removed at once; this only sweeps ignored ones). */
  function pruneList(list, now) {
    var cutoff = (now || Date.now()) - PRUNE_AFTER_MS;
    return sanitizeList(list).filter(function (e) { return e.at >= cutoff; });
  }

  /* ---------------- smart folders (pure) ---------------- */

  function normalizeFolder(f) {
    var ok = FOLDERS.some(function (x) { return x.id === f; });
    return ok ? f : 'all';
  }
  function folderLabel(f) {
    var hit = FOLDERS.filter(function (x) { return x.id === f; })[0];
    return hit ? hit.label : 'All';
  }
  function chatInFolder(chat, folder) {
    if (!chat) return false;
    if (folder === 'unread') return (chat.unread || 0) > 0 || !!chat.markedUnread;
    if (folder === 'personal') return chat.folder === 'personal';
    if (folder === 'work') return chat.folder === 'work';
    if (folder === 'groups') return !!chat.isGroup;
    return true; /* all */
  }
  /* The base every folder works on: archived chats are never in a
     folder (the Archived section below the list is separate and
     unfiltered), and in real mode only real chats (plus Notes and
     restored copies) exist. Locked chats stay in the base so the
     Locked chats row can count them; counts exclude them while
     hidden (see folderCounts). */
  function baseChats(chats, opts) {
    var o = opts || {};
    return (Array.isArray(chats) ? chats : []).filter(function (c) {
      if (!c || c.archived) return false;
      if (o.realMode && !(c.real || c.isNotes || c.restored)) return false;
      return true;
    });
  }
  function filterFolderChats(chats, folder, opts) {
    var f = normalizeFolder(folder);
    return baseChats(chats, opts).filter(function (c) { return chatInFolder(c, f); });
  }
  /* Real counts per chip. Locked chats do not count while locked
     chats are hidden — a chip must not leak how much is behind
     the PIN. Search text never changes the counts. */
  function folderCounts(chats, opts) {
    var o = opts || {};
    var base = baseChats(chats, o).filter(function (c) {
      return !(c.locked && !o.unlocked);
    });
    var counts = {};
    FOLDERS.forEach(function (f) {
      counts[f.id] = base.filter(function (c) { return chatInFolder(c, f.id); }).length;
    });
    return counts;
  }
  function emptyStateText(folder, query) {
    var f = normalizeFolder(folder);
    var q = cleanText(query, 60);
    if (q) {
      /* The query is user input going into innerHTML — escape it. */
      var safeQ = q.replace(/[&<>\"]/g, function (c) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
      });
      return 'No chats match “' + safeQ + '”' +
        (f === 'all' ? '.' : ' in ' + folderLabel(f) + '.') +
        '<br>Archived chats are below, unfiltered.';
    }
    if (f === 'unread') return 'No unread chats — you are all caught up.';
    if (f === 'groups') return 'No group chats yet.<br>Tap ＋ to start a new chat or group.';
    if (f === 'personal') return 'No personal chats here yet.';
    if (f === 'work') return 'No work chats here yet.';
    return 'No chats here yet.<br>Tap ＋ to start a new chat.';
  }

  /* ---------------- app access (browser only) ---------------- */

  function appFn(name) {
    var fn = global && global[name];
    return typeof fn === 'function' ? fn : null;
  }
  function escHtml(s) {
    var esc = appFn('esc');
    if (esc) return esc(s);
    return String(s == null ? '' : s).replace(/[&<>\"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function icon(name) { var ic = appFn('ic'); return ic ? ic(name) : ''; }
  function attrId(id) { return escHtml(String(id || '')).replace(/'/g, '&#39;'); }
  function toastMsg(msg) { var t = appFn('toast'); if (t) t(msg); }
  function toastErr(msg) { var t = appFn('toastError') || appFn('toast'); if (t) t(msg); }
  function appState() { return (global && global.state) || null; }
  function chatById(id) {
    var getChat = appFn('getChat');
    if (getChat) return getChat(id) || null;
    var st = appState();
    return st ? (st.chats || []).filter(function (c) { return c.id === id; })[0] || null : null;
  }
  function currentChat() {
    return global ? chatById(global.currentChatId) : null;
  }
  function el(id) {
    return (typeof document !== 'undefined' && document.getElementById)
      ? document.getElementById(id) : null;
  }
  function notifPlugin() {
    var get = appFn('getCapacitorPlugin');
    return get ? get('LocalNotifications') : null;
  }
  function hideContentFor(chat) {
    var lockOn = appFn('appLockEnabled');
    if (lockOn && lockOn()) return true;
    return !!(chat && chat.locked);
  }

  /* ---------------- store ---------------- */

  function loadList() {
    try {
      var raw = (typeof localStorage !== 'undefined')
        ? localStorage.getItem(STORE_KEY) : null;
      return sanitizeList(raw ? JSON.parse(raw) : []);
    } catch (e) { return []; }
  }
  function saveList(list) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORE_KEY, JSON.stringify(sanitizeList(list)));
      }
    } catch (e) { /* storage full/unavailable — session still works */ }
  }
  function list() {
    return loadList().slice().sort(function (a, b) { return a.at - b.at; });
  }
  function count() { return loadList().length; }
  function forMessage(chatId, msgId) {
    return loadList().filter(function (e) {
      return e.chatId === chatId && e.msgId === msgId;
    })[0] || null;
  }

  /* ---------------- native scheduling ---------------- */

  function scheduleNative(entry, plugin) {
    var chat = chatById(entry.chatId);
    var content = notifContent(entry, hideContentFor(chat));
    var cancelFirst = plugin.cancel
      ? Promise.resolve(plugin.cancel({ notifications: [{ id: entry.notifId }] }))
          .catch(function () { /* nothing pending */ })
      : Promise.resolve();
    return cancelFirst.then(function () {
      return plugin.schedule({ notifications: [{
        id: entry.notifId,
        title: content.title,
        body: content.body,
        schedule: { at: new Date(entry.at), allowWhileIdle: true },
        isExactNotification: false,
        extra: {
          kind: 'message-reminder', reminderId: entry.id,
          chatId: entry.chatId, msgId: entry.msgId
        }
      }] });
    });
  }
  function cancelNative(entry) {
    var plugin = notifPlugin();
    if (!plugin || !plugin.cancel || !entry || !entry.notifId) return;
    try {
      var r = plugin.cancel({ notifications: [{ id: entry.notifId }] });
      if (r && r.catch) r.catch(function () { /* already gone */ });
    } catch (e) { /* ignore */ }
  }
  /* Resolves 'granted' | 'denied' | 'none' (no plugin). Asks when
     the system would prompt — the user set a reminder by name, or
     already has reminders pending from before a reinstall. */
  function ensurePermission(plugin, ask) {
    if (!plugin) return Promise.resolve('none');
    var check = plugin.checkPermissions
      ? plugin.checkPermissions() : Promise.resolve({ display: 'prompt' });
    return Promise.resolve(check).then(function (res) {
      if (res && res.display === 'granted') return 'granted';
      if (res && res.display === 'denied') return 'denied';
      if (ask === false) return 'denied'; /* check-only (lock toggles) */
      return Promise.resolve(plugin.requestPermissions()).then(function (r2) {
        return r2 && r2.display === 'granted' ? 'granted' : 'denied';
      });
    }).catch(function () { return 'denied'; });
  }

  /* Set (or replace) the reminder for one message. Always stored;
     native scheduling is attempted and the result says honestly
     whether a system notification will fire or only the in-app
     fallback (web/preview, or permission denied). */
  function setForMessage(chat, m, at) {
    if (!chat || !m) return Promise.resolve(fail('That message is no longer available.'));
    if (!at || at <= Date.now()) {
      return Promise.resolve(fail('Pick a future date and time — nothing was set.'));
    }
    var plan = planSet(loadList(), {
      chatId: chat.id, msgId: m.id,
      chatName: chat.name || '', sender: senderOf(chat, m),
      preview: previewOf(m), at: at,
      native: false, fired: false, createdAt: Date.now()
    });
    if (!plan.ok) return Promise.resolve(plan);
    var entry = plan.entry;
    var register = appFn('registerNotifTapListener');
    if (register) register();
    var plugin = notifPlugin();
    return ensurePermission(plugin).then(function (perm) {
      if (perm !== 'granted') return { native: false, perm: perm };
      return scheduleNative(entry, plugin).then(function () {
        return { native: true, perm: perm };
      }).catch(function () { return { native: false, perm: 'error' }; });
    }).then(function (res) {
      entry.native = res.native;
      entry.fired = false;
      var again = planSet(loadList(), entry);
      saveList(again.ok ? again.list : plan.list);
      return { ok: true, entry: entry, native: res.native, perm: res.perm, replaced: plan.replaced };
    });
  }

  function removeEntry(entry) {
    saveList(loadList().filter(function (e) { return e.id !== entry.id; }));
    cancelNative(entry);
  }
  function cancelById(id) {
    var entry = loadList().filter(function (e) { return e.id === id; })[0];
    if (entry) removeEntry(entry);
    return !!entry;
  }
  /* Deleting the message on this phone cancels its reminder. */
  function cancelForMessage(chatId, msgId) {
    var entry = forMessage(chatId, msgId);
    if (entry) removeEntry(entry);
    return !!entry;
  }

  /* Boot / lock-toggle reconciliation: migrate legacy in-app
     message reminders (state.reminders entries with a msgId and no
     planner kind), prune long-due entries, and reschedule every
     future one — which also refreshes the privacy wording after
     an App Lock or chat-lock change. Entries that cannot be
     scheduled natively stay stored for the in-app fallback. */
  function migrateLegacy() {
    var st = appState();
    if (!st || !Array.isArray(st.reminders)) return 0;
    var now = Date.now(), moved = 0;
    var keep = [];
    st.reminders.forEach(function (r) {
      var isLegacyMsg = r && !r.kind && r.msgId && r.chatId && !r.dismissed;
      if (isLegacyMsg && r.at > now && !forMessage(r.chatId, r.msgId)) {
        var chat = chatById(r.chatId);
        var plan = planSet(loadList(), {
          chatId: r.chatId, msgId: r.msgId,
          chatName: chat ? chat.name : '', sender: '',
          preview: cleanText(r.text, MAX_PREVIEW) || 'Message',
          at: r.at, native: false, fired: false, createdAt: now
        });
        if (plan.ok) { saveList(plan.list); moved++; return; }
      }
      if (isLegacyMsg && r.at > now && forMessage(r.chatId, r.msgId)) return;
      keep.push(r);
    });
    if (moved || keep.length !== st.reminders.length) {
      st.reminders = keep;
      var save = appFn('save');
      if (save) save();
    }
    return moved;
  }
  function rescheduleAll(askPermission) {
    migrateLegacy();
    var now = Date.now();
    var entries = pruneList(loadList(), now);
    saveList(entries);
    var future = entries.filter(function (e) { return e.at > now; });
    if (!future.length) return Promise.resolve(0);
    var register = appFn('registerNotifTapListener');
    if (register) register();
    var plugin = notifPlugin();
    return ensurePermission(plugin, askPermission).then(function (perm) {
      if (perm !== 'granted') {
        entries.forEach(function (e) { e.native = false; });
        saveList(entries);
        return 0;
      }
      return Promise.all(future.map(function (e) {
        return scheduleNative(e, plugin).then(function () {
          e.native = true; return 1;
        }).catch(function () { e.native = false; return 0; });
      })).then(function (oks) {
        saveList(entries);
        return oks.reduce(function (s, n) { return s + n; }, 0);
      });
    });
  }
  /* In-app fallback firing, from the existing 20s reminder check
     and on app entry. Native entries are left to the OS; these
     fire once, as a toast, and stay due in the list until opened
     or cancelled. */
  function checkDue(now) {
    /* Never toast a preview over the App Lock: defer until unlock
       (unlockAppLock calls checkDue again). */
    var needsUnlock = appFn('appLockNeedsUnlock');
    if (needsUnlock && needsUnlock()) return 0;
    var at = now || Date.now();
    var entries = loadList();
    var changed = false, firedNow = [];
    entries.forEach(function (e) {
      if (!e.native && !e.fired && e.at <= at) {
        e.fired = true; changed = true; firedNow.push(e);
      }
    });
    if (changed) saveList(entries);
    firedNow.forEach(function (e) {
      toastMsg('⏰ Reminder' + (e.chatName ? ' · ' + e.chatName : '') +
        ': ' + e.preview.slice(0, 60) +
        ' — open it in Settings → Message reminders');
    });
    return firedNow.length;
  }

  /* ---------------- picker + list UI ---------------- */

  var pickerCtx = null; /* { chatId, msgId } while the picker is open */
  function openRemindPicker(chat, m) {
    if (!chat || !m) return;
    pickerCtx = { chatId: chat.id, msgId: m.id };
    var existing = forMessage(chat.id, m.id);
    var plugin = notifPlugin();
    var html = '<h3>' + icon('bell') + ' Remind me</h3>' +
      '<p class="muted small">“' + escHtml(previewOf(m).slice(0, 80)) + '”' +
      (chat.name ? ' · ' + escHtml(chat.name) : '') + '<br>' +
      'Ksri reminds <b>you, on this phone only</b> — nobody else is notified. ' +
      (plugin
        ? 'Battery optimisation may delay it a little, and if Ksri is force-stopped ' +
          'Android will not deliver it until you open Ksri again.'
        : 'In this browser the reminder can only fire while Ksri is open — ' +
          'the installed Android app delivers it as a notification.') +
      (hideContentFor(chat)
        ? '<br>Because a lock is on, the notification will not show the sender or the message.'
        : '') + '</p>' +
      (existing
        ? '<p class="small">' + icon('bell') + ' Reminder set for <b>' +
          escHtml(fmtWhen(existing.at)) + '</b>. Picking a new time replaces it.</p>'
        : '') +
      '<button class="menu-item" onclick="setMessageReminderChoice(\'hour\')">' +
        icon('clock') + ' In 1 hour</button>' +
      '<button class="menu-item" onclick="setMessageReminderChoice(\'tomorrow\')">' +
        icon('sun') + ' Tomorrow morning (9:00 AM)</button>' +
      '<label>Custom date &amp; time</label>' +
      '<input id="msg-rem-custom" type="datetime-local">' +
      '<button class="menu-item" onclick="setMessageReminderCustom()">' +
        icon('calendar') + ' Set custom reminder</button>' +
      (existing
        ? '<button class="menu-item danger" onclick="cancelMessageReminder(\'' +
          attrId(existing.id) + '\')">' + icon('bell-off') + ' Cancel this reminder</button>'
        : '') +
      '<button class="menu-item" onclick="openMessageReminders()">' +
        icon('bell') + ' All message reminders (' + count() + ')</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>';
    var open = appFn('openModal');
    if (open) open(html);
  }
  function pickerMessage() {
    if (!pickerCtx) return null;
    var chat = chatById(pickerCtx.chatId);
    if (!chat) return null;
    var m = (chat.messages || []).filter(function (x) {
      return x.id === pickerCtx.msgId;
    })[0];
    return m ? { chat: chat, m: m } : null;
  }
  function finishSet(at) {
    var ctx = pickerMessage();
    if (!ctx) { toastErr('That message is no longer available — no reminder was set.'); return Promise.resolve(false); }
    return setForMessage(ctx.chat, ctx.m, at).then(function (res) {
      if (!res.ok) { toastErr(res.error); return false; }
      var close = appFn('closeModal');
      if (close) close();
      var when = fmtWhen(res.entry.at);
      if (res.native) {
        toastMsg('Reminder set for ' + when + ' — on this phone only 🔔');
      } else if (res.perm === 'none') {
        toastMsg('Reminder set for ' + when + ' — in this browser it fires only while Ksri is open');
      } else if (res.perm === 'error') {
        toastMsg('Reminder set for ' + when + ' — Ksri could not schedule the notification, ' +
          'so it will remind you in-app when you open Ksri');
      } else {
        toastMsg('Reminder set for ' + when + ' — notifications are off for Ksri, ' +
          'so it will remind you in-app when you open Ksri');
      }
      return true;
    });
  }
  function setMessageReminderChoice(choice) {
    var now = Date.now();
    return finishSet(choice === 'tomorrow' ? tomorrowMorning(now) : inOneHour(now));
  }
  function setMessageReminderCustom() {
    var input = el('msg-rem-custom');
    var parsed = parseCustom(input ? input.value : '', Date.now());
    if (!parsed.ok) { toastErr(parsed.error); return Promise.resolve(false); }
    return finishSet(parsed.at);
  }
  function cancelMessageReminder(id) {
    if (cancelById(id)) toastMsg('Message reminder cancelled');
    openMessageReminders();
  }
  function remindersListHtml(now) {
    var entries = list();
    if (!entries.length) {
      return '<p class="muted small">No message reminders. Long-press any message → ' +
        'Remind me, and it will appear here.</p>';
    }
    return entries.map(function (e) {
      var due = e.at <= (now || Date.now());
      return '<div class="settings-row"><div><div class="lbl">' + icon('bell') + ' ' +
        escHtml(e.preview) + '</div>' +
        '<div class="val">' + escHtml(e.sender || e.chatName || 'Ksri') +
        (e.chatName && e.sender && e.chatName !== e.sender ? ' · ' + escHtml(e.chatName) : '') +
        ' · ' + (due ? 'Due — ' : '') + escHtml(fmtWhen(e.at, now)) +
        (e.native ? '' : ' · in-app only') + '</div></div>' +
        '<div style="display:flex;gap:4px">' +
        '<button class="btn-link" style="width:auto;margin:0" onclick="openMessageReminderById(\'' +
          attrId(e.id) + '\')">Open</button>' +
        '<button class="btn-link" style="width:auto;margin:0" onclick="cancelMessageReminder(\'' +
          attrId(e.id) + '\')">Cancel</button></div></div>';
    }).join('');
  }
  function openMessageReminders() {
    var html = '<h3>' + icon('bell') + ' Message reminders</h3>' +
      '<p class="muted small">On this phone only — nobody else is notified. ' +
      'Tap a notification (or Open here) to jump to the message. ' +
      'If Ksri is force-stopped, Android will not deliver a reminder until ' +
      'you open Ksri again; it then shows here as due.</p>' +
      '<div id="msg-rem-list">' + remindersListHtml() + '</div>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
    var open = appFn('openModal');
    if (open) open(html);
  }

  /* ---------------- tap routing ---------------- */

  var pendingTap = null; /* stashed behind sign-in / a lock */
  function openMessageReminder(extra) {
    if (!extra) return Promise.resolve(false);
    var st = appState();
    var needsUnlock = appFn('appLockNeedsUnlock');
    if (!st || !st.user || (needsUnlock && needsUnlock())) {
      /* Never navigate behind sign-in or the App Lock: stash and
         replay after entry/unlock (the widget-tap pattern). */
      pendingTap = {
        reminderId: extra.reminderId || '', chatId: extra.chatId || '',
        msgId: extra.msgId || ''
      };
      var showLock = appFn('showAppLock');
      if (st && st.user && needsUnlock && needsUnlock() && showLock) showLock();
      return Promise.resolve(false);
    }
    var entry = loadList().filter(function (e) {
      return (extra.reminderId && e.id === extra.reminderId) ||
        (e.chatId === extra.chatId && e.msgId === extra.msgId);
    })[0] || null;
    var chatId = (entry && entry.chatId) || extra.chatId;
    var msgId = (entry && entry.msgId) || extra.msgId;
    var chat = chatId ? chatById(chatId) : null;
    var close = appFn('closeModal');
    if (close) close();
    if (!chat) {
      if (entry) removeEntry(entry);
      toastMsg('That chat is no longer on this phone — reminder cleared.');
      return Promise.resolve(false);
    }
    if (chat.locked && !(st && st.unlocked)) {
      /* Behind the chat lock too: stash, ask for the PIN, replay
         from checkUnlockPin. The reminder is not consumed yet. */
      pendingTap = {
        reminderId: entry ? entry.id : (extra.reminderId || ''),
        chatId: chatId, msgId: msgId
      };
      var unlock = appFn('unlockLockedChats');
      if (unlock) unlock();
      return Promise.resolve(false);
    }
    /* A due reminder is consumed by opening it; opening early from
       the list keeps it set for its time. */
    if (entry && entry.at <= Date.now() + 60000) removeEntry(entry);
    var m = (chat.messages || []).filter(function (x) { return x.id === msgId; })[0];
    var openChat = appFn('openChat');
    if (m && m.deleted) {
      if (openChat) openChat(chat.id);
      toastMsg('That message was deleted — opened the chat instead.');
      return Promise.resolve(true);
    }
    var jump = appFn('jumpToMessage');
    if (!jump) {
      if (openChat) openChat(chat.id);
      return Promise.resolve(true);
    }
    return Promise.resolve(jump(chat.id, msgId)).then(function (ok) {
      if (!ok) {
        if (openChat) openChat(chat.id);
        toastMsg('That message is no longer available — opened the chat instead.');
      }
      return !!ok;
    }).catch(function () {
      if (openChat) openChat(chat.id);
      toastMsg('That message is no longer available — opened the chat instead.');
      return false;
    });
  }
  function openMessageReminderById(id) {
    var entry = loadList().filter(function (e) { return e.id === id; })[0];
    if (!entry) { openMessageReminders(); return Promise.resolve(false); }
    return openMessageReminder({
      reminderId: entry.id, chatId: entry.chatId, msgId: entry.msgId
    });
  }
  function consumePending() {
    if (!pendingTap) return Promise.resolve(false);
    var st = appState();
    var needsUnlock = appFn('appLockNeedsUnlock');
    if (!st || !st.user || (needsUnlock && needsUnlock())) {
      return Promise.resolve(false); /* still stashed */
    }
    var tap = pendingTap;
    pendingTap = null;
    return openMessageReminder(tap);
  }
  function hasPending() { return !!pendingTap; }

  /* ---------------- folder chips ---------------- */

  /* Rewrite the chip labels with counts and re-sync the active
     chip from the persisted selection (a restart restores both). */
  function renderFolderChips(counts, active) {
    if (typeof document === 'undefined' || !document.querySelectorAll) return;
    var chips;
    try { chips = document.querySelectorAll('#folder-chips .chip'); }
    catch (e) { return; }
    if (!chips || !chips.forEach) return;
    var f = normalizeFolder(active);
    chips.forEach(function (chip) {
      var id = chip.dataset && chip.dataset.folder;
      if (!id) return;
      var n = counts && typeof counts[id] === 'number' ? counts[id] : 0;
      chip.innerHTML = escHtml(folderLabel(id)) +
        ' <span class="chip-count">' + n + '</span>';
      if (chip.classList && chip.classList.toggle) {
        chip.classList.toggle('active', id === f);
      }
    });
  }

  var api = {
    STORE_KEY: STORE_KEY,
    ID_BASE: ID_BASE,
    MAX_REMINDERS: MAX_REMINDERS,
    FOLDERS: FOLDERS,
    inOneHour: inOneHour,
    tomorrowMorning: tomorrowMorning,
    parseCustom: parseCustom,
    previewOf: previewOf,
    senderOf: senderOf,
    notifContent: notifContent,
    notifIdFor: notifIdFor,
    sanitizeEntry: sanitizeEntry,
    sanitizeList: sanitizeList,
    planSet: planSet,
    pruneList: pruneList,
    fmtWhen: fmtWhen,
    normalizeFolder: normalizeFolder,
    folderLabel: folderLabel,
    chatInFolder: chatInFolder,
    baseChats: baseChats,
    filterFolderChats: filterFolderChats,
    folderCounts: folderCounts,
    emptyStateText: emptyStateText,
    list: list,
    count: count,
    forMessage: forMessage,
    setForMessage: setForMessage,
    cancelById: cancelById,
    cancelForMessage: cancelForMessage,
    migrateLegacy: migrateLegacy,
    rescheduleAll: rescheduleAll,
    checkDue: checkDue,
    openRemindPicker: openRemindPicker,
    remindersListHtml: remindersListHtml,
    openMessageReminders: openMessageReminders,
    openMessageReminder: openMessageReminder,
    consumePending: consumePending,
    hasPending: hasPending,
    renderFolderChips: renderFolderChips
  };

  if (global) {
    global.KsriReminders = api;
    /* Inline onclick handlers (app.js convention: globals). */
    global.setMessageReminderChoice = setMessageReminderChoice;
    global.setMessageReminderCustom = setMessageReminderCustom;
    global.cancelMessageReminder = cancelMessageReminder;
    global.openMessageReminders = openMessageReminders;
    global.openMessageReminderById = openMessageReminderById;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
