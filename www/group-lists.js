/* Ksri — Shared group lists & events.
 *
 * A shared list ("Shopping", "Trip packing") and a group event
 * ("Dinner, Sat 7 pm — RSVP") that live INSIDE a chat, modelled on
 * polls: each is one message in chats/{id}/messages with a special
 * type, and all shared state sits in ONE custom field on that
 * message, updated by any participant through
 * KsriFirebase.updateMessageFields. No new Firestore collection and
 * no rules change: the build-131 message-update rule only protects
 * a denylist of fields (text, type, senderId, createdAt, …), so
 * `groupList` / `groupEvent` are writable by non-senders exactly
 * like `poll` votes were under the old rules. This works under
 * both the old and the new rules.
 *
 *   type: 'groupList'   groupList:  { v, title, closed, items: {…} }
 *   type: 'groupEvent'  groupEvent: { v, title, startsAt, rsvps: {…} }
 *
 * `text` carries a human-readable summary ("📋 Shopping — shared
 * list (3 items)") so old builds (≤132), chat-list previews,
 * notifications, search and backups all show something sane. The
 * summary is written once at creation and can go stale if the list
 * is renamed or the event moves — only the sender may edit `text`,
 * and this module never rewrites it (see docs/GROUP_LISTS_EVENTS.md).
 *
 * Concurrency: items and RSVPs are MAPS keyed by id, and every
 * update writes only the touched entry via a dotted field path
 * ('groupList.items.<id>', 'groupEvent.rsvps.<uid>'). Two people
 * ticking different items at the same moment therefore both win —
 * there is no whole-list last-write-wins. Two people changing the
 * SAME item (or the same RSVP) in the same moment resolve
 * last-write-wins for that one entry, with who/when taken from the
 * winning write. Deleted items are tombstones (deleted: true), so
 * a delete racing a tick cannot resurrect the item on other phones.
 * Dotted-path updates also queue offline under Firestore
 * persistence, unlike transactions, which need a connection.
 *
 * Only-admins groups: creating a list/event is a send, so it goes
 * through guardCanSend like a poll (admins only). Ticking an item
 * and RSVPing are participation, like poll votes and reactions, so
 * every member may do them. Adding/deleting items, renaming,
 * closing, clearing, editing or cancelling are content changes and
 * follow the send rule. The UI says this where it applies.
 *
 * Event reminders are LOCAL notifications on this phone only
 * (@capacitor/local-notifications, the scheduled-call-reminder /
 * daily-word pattern). Nobody else is notified by your reminder;
 * each person sets their own. Entries persist in localStorage
 * under ksri_group_event_reminders_v1, separate from app state.
 *
 * Load order: this file loads BEFORE app.js (like
 * learning-practice.js). It must not touch app globals at load
 * time; every app global (state, getChat, esc, ic, toast,
 * openModal, guardCanSend, …) is read at call time via window.*.
 * Inline onclick handlers are published on window at the bottom.
 *
 * Browser:  window.KsriGroupLists (+ window.openGroupListCreator …)
 * Node:     const GL = require('./group-lists.js')  (pure functions)
 */
(function (global) {
  'use strict';

  /* ---------------- constants ---------------- */

  var LIST_TYPE = 'groupList';
  var EVENT_TYPE = 'groupEvent';
  var DATA_VERSION = 1;
  var MAX_TITLE = 80;
  var MAX_ITEM_TEXT = 200;
  var MAX_ITEMS = 200;          /* per list; keeps the doc far under 1 MB */
  var MAX_INITIAL_ITEMS = 50;
  var MAX_PLACE = 120;
  var MAX_NOTE = 300;
  var MAX_NAME = 80;
  var REMINDER_STORE_KEY = 'ksri_group_event_reminders_v1';
  var REMINDER_ID_BASE = 760000; /* call reminders 740000, daily word 750000 */
  var REMINDER_LEADS = [
    { mins: 0, label: 'At the start' },
    { mins: 15, label: '15 minutes before' },
    { mins: 60, label: '1 hour before' },
    { mins: 1440, label: '1 day before' }
  ];
  var RSVP_STATUSES = ['yes', 'no', 'maybe'];
  /* Dotted Firestore field paths only allow [A-Za-z0-9_] segments
     unquoted, so item ids and uids used as map keys must match. */
  var SAFE_KEY = /^[A-Za-z0-9_]{1,64}$/;

  /* ---------------- small pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function cleanMultiline(v, max) {
    var s = String(v == null ? '' : v).replace(/\r\n?/g, '\n').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function cleanTs(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  function actorOf(actor) {
    var a = isObj(actor) ? actor : {};
    return {
      uid: SAFE_KEY.test(String(a.uid || '')) ? String(a.uid) : 'me',
      name: cleanText(a.name, MAX_NAME) || 'You'
    };
  }
  var idCounter = 0;
  function newItemId(now) {
    idCounter = (idCounter + 1) % 46656;
    return 'i' + (now || Date.now()).toString(36) +
      Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, 'x') +
      idCounter.toString(36);
  }
  function fail(error) { return { ok: false, error: error }; }
  function done(data, patch) { return { ok: true, data: data, patch: patch || {} }; }

  var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtClock(ts) {
    var d = new Date(ts);
    var h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    var ap = h >= 12 ? 'pm' : 'am';
    return (h % 12 || 12) + ':' + m + ' ' + ap;
  }
  /* "Sat 20 Dec 2026, 7:00 pm" — local time on the viewing phone.
     startsAt is an epoch instant, so members in other timezones see
     the same moment in their own local time. */
  function fmtEventWhen(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return DAYS[d.getDay()] + ' ' + d.getDate() + ' ' + MONTHS[d.getMonth()] +
      ' ' + d.getFullYear() + ', ' + fmtClock(ts);
  }
  /* "today 7:02 pm" / "yesterday 9:15 am" / "12 Dec, 4:30 pm" */
  function fmtWhen(ts, now) {
    if (!ts) return '';
    var d = new Date(ts), n = new Date(now || Date.now());
    var startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diffDays = Math.round((startOf(n) - startOf(d)) / 86400000);
    if (diffDays === 0) return 'today ' + fmtClock(ts);
    if (diffDays === 1) return 'yesterday ' + fmtClock(ts);
    var base = d.getDate() + ' ' + MONTHS[d.getMonth()];
    if (d.getFullYear() !== n.getFullYear()) base += ' ' + d.getFullYear();
    return base + ', ' + fmtClock(ts);
  }
  /* datetime-local input value for an epoch instant (local time). */
  function toLocalInputValue(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var p = function (x) { return ('0' + x).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) +
      'T' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------------- sanitising untrusted data ----------------
     Message fields come from other phones (and, via backups, from
     files). Everything rendered or written back passes through
     here first: bounded lengths, safe map keys, finite numbers. */

  function sanitizeItem(raw, id) {
    if (!isObj(raw) || !SAFE_KEY.test(id)) return null;
    var text = cleanText(raw.text, MAX_ITEM_TEXT);
    if (!text) return null;
    var addedAt = cleanTs(raw.addedAt);
    return {
      text: text,
      done: !!raw.done,
      doneByUid: SAFE_KEY.test(String(raw.doneByUid || '')) ? String(raw.doneByUid) : '',
      doneByName: cleanText(raw.doneByName, MAX_NAME),
      doneAt: cleanTs(raw.doneAt),
      addedByUid: SAFE_KEY.test(String(raw.addedByUid || '')) ? String(raw.addedByUid) : '',
      addedByName: cleanText(raw.addedByName, MAX_NAME),
      addedAt: addedAt,
      deleted: !!raw.deleted,
      deletedByUid: SAFE_KEY.test(String(raw.deletedByUid || '')) ? String(raw.deletedByUid) : '',
      deletedByName: cleanText(raw.deletedByName, MAX_NAME),
      deletedAt: cleanTs(raw.deletedAt),
      updatedAt: cleanTs(raw.updatedAt) || addedAt
    };
  }
  function sanitizeGroupList(raw) {
    if (!isObj(raw)) return null;
    var title = cleanText(raw.title, MAX_TITLE);
    if (!title) return null;
    var items = {};
    var count = 0;
    if (isObj(raw.items)) {
      Object.keys(raw.items).sort().forEach(function (id) {
        if (count >= MAX_ITEMS) return;
        var item = sanitizeItem(raw.items[id], id);
        if (item) { items[id] = item; count++; }
      });
    }
    return {
      v: DATA_VERSION,
      title: title,
      closed: !!raw.closed,
      closedByUid: SAFE_KEY.test(String(raw.closedByUid || '')) ? String(raw.closedByUid) : '',
      closedByName: cleanText(raw.closedByName, MAX_NAME),
      closedAt: cleanTs(raw.closedAt),
      createdByName: cleanText(raw.createdByName, MAX_NAME),
      items: items,
      metaUpdatedAt: cleanTs(raw.metaUpdatedAt),
      updatedAt: cleanTs(raw.updatedAt),
      updatedByUid: SAFE_KEY.test(String(raw.updatedByUid || '')) ? String(raw.updatedByUid) : '',
      updatedByName: cleanText(raw.updatedByName, MAX_NAME)
    };
  }
  function sanitizeRsvp(raw) {
    if (!isObj(raw) || RSVP_STATUSES.indexOf(raw.status) === -1) return null;
    return {
      status: raw.status,
      name: cleanText(raw.name, MAX_NAME) || 'Ksri user',
      at: cleanTs(raw.at)
    };
  }
  function sanitizeGroupEvent(raw) {
    if (!isObj(raw)) return null;
    var title = cleanText(raw.title, MAX_TITLE);
    var startsAt = cleanTs(raw.startsAt);
    if (!title || !startsAt) return null;
    var rsvps = {};
    if (isObj(raw.rsvps)) {
      Object.keys(raw.rsvps).forEach(function (uid) {
        if (!SAFE_KEY.test(uid)) return;
        var r = sanitizeRsvp(raw.rsvps[uid]);
        if (r) rsvps[uid] = r;
      });
    }
    return {
      v: DATA_VERSION,
      title: title,
      startsAt: startsAt,
      place: cleanText(raw.place, MAX_PLACE),
      note: cleanMultiline(raw.note, MAX_NOTE),
      cancelled: !!raw.cancelled,
      cancelledByUid: SAFE_KEY.test(String(raw.cancelledByUid || '')) ? String(raw.cancelledByUid) : '',
      cancelledByName: cleanText(raw.cancelledByName, MAX_NAME),
      cancelledAt: cleanTs(raw.cancelledAt),
      createdByName: cleanText(raw.createdByName, MAX_NAME),
      rsvps: rsvps,
      metaUpdatedAt: cleanTs(raw.metaUpdatedAt),
      updatedAt: cleanTs(raw.updatedAt),
      updatedByUid: SAFE_KEY.test(String(raw.updatedByUid || '')) ? String(raw.updatedByUid) : '',
      updatedByName: cleanText(raw.updatedByName, MAX_NAME)
    };
  }

  /* ---------------- list: pure operations ----------------
     Every operation takes sanitised data + actor + now and returns
     { ok, data, patch } where `data` is the NEW full value (for the
     optimistic local render) and `patch` is the dotted-path update
     for Firestore (only the entries that changed). Inputs are never
     mutated. Permission checks live in the UI layer; these enforce
     data rules (closed list, caps, unknown item). */

  function visibleItems(data) {
    if (!data || !isObj(data.items)) return [];
    return Object.keys(data.items)
      .map(function (id) { var it = data.items[id]; it = clone(it); it.id = id; return it; })
      .filter(function (it) { return !it.deleted; })
      .sort(function (a, b) {
        return (a.addedAt - b.addedAt) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      });
  }
  function listProgress(data) {
    var items = visibleItems(data);
    var doneCount = items.filter(function (it) { return it.done; }).length;
    return { total: items.length, done: doneCount, open: items.length - doneCount };
  }
  function stampUpdated(data, actor, now, patch, field) {
    data.updatedAt = now;
    data.updatedByUid = actor.uid;
    data.updatedByName = actor.name;
    patch[field + '.updatedAt'] = now;
    patch[field + '.updatedByUid'] = actor.uid;
    patch[field + '.updatedByName'] = actor.name;
  }
  function makeItem(text, actor, now) {
    return {
      text: text, done: false, doneByUid: '', doneByName: '', doneAt: 0,
      addedByUid: actor.uid, addedByName: actor.name, addedAt: now,
      deleted: false, deletedByUid: '', deletedByName: '', deletedAt: 0,
      updatedAt: now
    };
  }
  /* opts: { title, itemTexts: [..], actor, now, idGen? } */
  function createListData(opts) {
    opts = opts || {};
    var actor = actorOf(opts.actor);
    var now = cleanTs(opts.now) || Date.now();
    var title = cleanText(opts.title, MAX_TITLE);
    if (!title) return fail('Give the list a name first.');
    var texts = (Array.isArray(opts.itemTexts) ? opts.itemTexts : [])
      .map(function (t) { return cleanText(t, MAX_ITEM_TEXT); })
      .filter(Boolean)
      .slice(0, MAX_INITIAL_ITEMS);
    var items = {};
    texts.forEach(function (text, i) {
      var id = opts.idGen ? String(opts.idGen(i)) : newItemId(now + i);
      if (!SAFE_KEY.test(id) || items[id]) id = newItemId(now + i);
      /* Stagger addedAt by index so the typed order survives sorting. */
      items[id] = makeItem(text, actor, now + i);
    });
    return done({
      v: DATA_VERSION, title: title, closed: false,
      closedByUid: '', closedByName: '', closedAt: 0,
      createdByName: actor.name, items: items,
      metaUpdatedAt: now, updatedAt: now,
      updatedByUid: actor.uid, updatedByName: actor.name
    }, {});
  }
  function addListItem(data, text, actorRaw, nowRaw, idGen) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This list could not be read.');
    if (data.closed) return fail('This list is closed — reopen it to add items.');
    var clean = cleanText(text, MAX_ITEM_TEXT);
    if (!clean) return fail('Type the item first.');
    if (listProgress(data).total >= MAX_ITEMS) {
      return fail('This list is full (' + MAX_ITEMS + ' items). Start a new list for more.');
    }
    var next = clone(data);
    var id = idGen ? String(idGen()) : newItemId(now);
    if (!SAFE_KEY.test(id) || next.items[id]) id = newItemId(now);
    next.items[id] = makeItem(clean, actor, now);
    var patch = {};
    patch['groupList.items.' + id] = clone(next.items[id]);
    stampUpdated(next, actor, now, patch, 'groupList');
    var res = done(next, patch);
    res.itemId = id;
    return res;
  }
  function toggleListItem(data, itemId, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data || !isObj(data.items) || !data.items[itemId] || data.items[itemId].deleted) {
      return fail('That item is no longer on the list.');
    }
    if (data.closed) return fail('This list is closed.');
    var next = clone(data);
    var item = next.items[itemId];
    item.done = !item.done;
    if (item.done) {
      item.doneByUid = actor.uid; item.doneByName = actor.name; item.doneAt = now;
    } else {
      item.doneByUid = ''; item.doneByName = ''; item.doneAt = 0;
    }
    item.updatedAt = now;
    var patch = {};
    patch['groupList.items.' + itemId] = clone(item);
    stampUpdated(next, actor, now, patch, 'groupList');
    return done(next, patch);
  }
  function tombstone(item, actor, now) {
    item.deleted = true;
    item.deletedByUid = actor.uid;
    item.deletedByName = actor.name;
    item.deletedAt = now;
    item.updatedAt = now;
  }
  function deleteListItem(data, itemId, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data || !isObj(data.items) || !data.items[itemId] || data.items[itemId].deleted) {
      return fail('That item is no longer on the list.');
    }
    if (data.closed) return fail('This list is closed — reopen it to change items.');
    var next = clone(data);
    tombstone(next.items[itemId], actor, now);
    var patch = {};
    patch['groupList.items.' + itemId] = clone(next.items[itemId]);
    stampUpdated(next, actor, now, patch, 'groupList');
    return done(next, patch);
  }
  function clearCompletedItems(data, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This list could not be read.');
    if (data.closed) return fail('This list is closed — reopen it to change items.');
    var next = clone(data);
    var patch = {};
    var cleared = 0;
    Object.keys(next.items).forEach(function (id) {
      var item = next.items[id];
      if (item.done && !item.deleted) {
        tombstone(item, actor, now);
        patch['groupList.items.' + id] = clone(item);
        cleared++;
      }
    });
    if (!cleared) return fail('Nothing ticked off yet — tick items first, then clear them.');
    stampUpdated(next, actor, now, patch, 'groupList');
    var res = done(next, patch);
    res.cleared = cleared;
    return res;
  }
  function renameList(data, title, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This list could not be read.');
    var clean = cleanText(title, MAX_TITLE);
    if (!clean) return fail('Give the list a name first.');
    var next = clone(data);
    next.title = clean;
    next.metaUpdatedAt = now;
    var patch = { 'groupList.title': clean, 'groupList.metaUpdatedAt': now };
    stampUpdated(next, actor, now, patch, 'groupList');
    return done(next, patch);
  }
  function setListClosed(data, closed, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This list could not be read.');
    var next = clone(data);
    next.closed = !!closed;
    next.closedByUid = closed ? actor.uid : '';
    next.closedByName = closed ? actor.name : '';
    next.closedAt = closed ? now : 0;
    next.metaUpdatedAt = now;
    var patch = {
      'groupList.closed': next.closed,
      'groupList.closedByUid': next.closedByUid,
      'groupList.closedByName': next.closedByName,
      'groupList.closedAt': next.closedAt,
      'groupList.metaUpdatedAt': now
    };
    stampUpdated(next, actor, now, patch, 'groupList');
    return done(next, patch);
  }
  /* Merge two copies of a list (e.g. a stale local copy with the
     listener's latest): per item, the newer updatedAt wins; a
     tombstone wins ties so deletes cannot resurrect. Title/closed
     follow the newer metaUpdatedAt. The dotted-path writes make
     this a safety net rather than the main sync path. */
  function mergeListData(a, b) {
    var left = sanitizeGroupList(a), right = sanitizeGroupList(b);
    if (!left) return right;
    if (!right) return left;
    var metaWinner = right.metaUpdatedAt >= left.metaUpdatedAt ? right : left;
    var merged = clone(metaWinner);
    merged.items = {};
    var ids = {};
    Object.keys(left.items).forEach(function (id) { ids[id] = true; });
    Object.keys(right.items).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var x = left.items[id], y = right.items[id];
      if (!x) { merged.items[id] = clone(y); return; }
      if (!y) { merged.items[id] = clone(x); return; }
      if (y.updatedAt > x.updatedAt) merged.items[id] = clone(y);
      else if (x.updatedAt > y.updatedAt) merged.items[id] = clone(x);
      else merged.items[id] = clone(x.deleted ? x : (y.deleted ? y : x));
    });
    var updWinner = right.updatedAt >= left.updatedAt ? right : left;
    merged.updatedAt = updWinner.updatedAt;
    merged.updatedByUid = updWinner.updatedByUid;
    merged.updatedByName = updWinner.updatedByName;
    return merged;
  }
  function listSummaryText(data) {
    var p = listProgress(data);
    return '📋 ' + data.title + ' — shared list (' +
      p.total + ' item' + (p.total === 1 ? '' : 's') + ')';
  }

  /* ---------------- event: pure operations ---------------- */

  /* opts: { title, startsAt, place, note, actor, now } */
  function createEventData(opts) {
    opts = opts || {};
    var actor = actorOf(opts.actor);
    var now = cleanTs(opts.now) || Date.now();
    var title = cleanText(opts.title, MAX_TITLE);
    if (!title) return fail('Give the event a title first.');
    var startsAt = cleanTs(opts.startsAt);
    if (!startsAt) return fail('Pick a date and time for the event.');
    if (startsAt <= now) return fail('Pick a future date and time — that time has already passed.');
    return done({
      v: DATA_VERSION, title: title, startsAt: startsAt,
      place: cleanText(opts.place, MAX_PLACE),
      note: cleanMultiline(opts.note, MAX_NOTE),
      cancelled: false, cancelledByUid: '', cancelledByName: '', cancelledAt: 0,
      createdByName: actor.name, rsvps: {},
      metaUpdatedAt: now, updatedAt: now,
      updatedByUid: actor.uid, updatedByName: actor.name
    }, {});
  }
  function rsvpEvent(data, status, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This event could not be read.');
    if (RSVP_STATUSES.indexOf(status) === -1) return fail('Pick Yes, No or Maybe.');
    if (data.cancelled) return fail('This event was cancelled.');
    if (data.startsAt <= now) return fail('This event has already happened.');
    var next = clone(data);
    /* Tapping your current answer again clears it. A cleared RSVP
       is written as a tombstone status the sanitiser drops, because
       dotted-path updates cannot delete a map key without
       deleteField(); other phones simply stop showing you. */
    var current = next.rsvps[actor.uid];
    var cleared = !!(current && current.status === status);
    var entry = cleared
      ? { status: 'cleared', name: actor.name, at: now }
      : { status: status, name: actor.name, at: now };
    /* Keep the tombstone in the local copy too, so local data has
       exactly the Firestore shape and merges cannot resurrect the
       cleared RSVP. Sanitisers/tally ignore 'cleared'. */
    next.rsvps[actor.uid] = entry;
    var patch = {};
    patch['groupEvent.rsvps.' + actor.uid] = entry;
    stampUpdated(next, actor, now, patch, 'groupEvent');
    var res = done(next, patch);
    res.cleared = cleared;
    return res;
  }
  function editEventData(data, fields, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This event could not be read.');
    if (data.cancelled) return fail('This event was cancelled — create a new one instead.');
    fields = fields || {};
    var title = cleanText(fields.title, MAX_TITLE);
    if (!title) return fail('Give the event a title first.');
    var startsAt = cleanTs(fields.startsAt);
    if (!startsAt) return fail('Pick a date and time for the event.');
    if (startsAt <= now) return fail('Pick a future date and time — that time has already passed.');
    var next = clone(data);
    next.title = title;
    next.startsAt = startsAt;
    next.place = cleanText(fields.place, MAX_PLACE);
    next.note = cleanMultiline(fields.note, MAX_NOTE);
    next.metaUpdatedAt = now;
    var patch = {
      'groupEvent.title': next.title,
      'groupEvent.startsAt': next.startsAt,
      'groupEvent.place': next.place,
      'groupEvent.note': next.note,
      'groupEvent.metaUpdatedAt': now
    };
    stampUpdated(next, actor, now, patch, 'groupEvent');
    return done(next, patch);
  }
  function cancelEventData(data, actorRaw, nowRaw) {
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This event could not be read.');
    if (data.cancelled) return fail('This event is already cancelled.');
    var next = clone(data);
    next.cancelled = true;
    next.cancelledByUid = actor.uid;
    next.cancelledByName = actor.name;
    next.cancelledAt = now;
    next.metaUpdatedAt = now;
    var patch = {
      'groupEvent.cancelled': true,
      'groupEvent.cancelledByUid': actor.uid,
      'groupEvent.cancelledByName': actor.name,
      'groupEvent.cancelledAt': now,
      'groupEvent.metaUpdatedAt': now
    };
    stampUpdated(next, actor, now, patch, 'groupEvent');
    return done(next, patch);
  }
  function rsvpTally(data) {
    var tally = { yes: [], no: [], maybe: [], counts: { yes: 0, no: 0, maybe: 0 } };
    if (!data || !isObj(data.rsvps)) return tally;
    Object.keys(data.rsvps).forEach(function (uid) {
      var r = data.rsvps[uid];
      if (!r || RSVP_STATUSES.indexOf(r.status) === -1) return;
      tally[r.status].push({ uid: uid, name: r.name || 'Ksri user', at: r.at || 0 });
    });
    RSVP_STATUSES.forEach(function (s) {
      tally[s].sort(function (a, b) { return a.at - b.at; });
      tally.counts[s] = tally[s].length;
    });
    return tally;
  }
  function mergeEventData(a, b) {
    var left = sanitizeGroupEvent(a), right = sanitizeGroupEvent(b);
    if (!left) return right;
    if (!right) return left;
    var metaWinner = right.metaUpdatedAt >= left.metaUpdatedAt ? right : left;
    var merged = clone(metaWinner);
    merged.rsvps = {};
    /* Compare the RAW entries so a newer "cleared" tombstone beats
       an older Yes instead of resurrecting it. */
    var rawLeft = isObj(a.rsvps) ? a.rsvps : {};
    var rawRight = isObj(b.rsvps) ? b.rsvps : {};
    var uids = {};
    Object.keys(rawLeft).forEach(function (u) { uids[u] = true; });
    Object.keys(rawRight).forEach(function (u) { uids[u] = true; });
    Object.keys(uids).forEach(function (uid) {
      if (!SAFE_KEY.test(uid)) return;
      var x = rawLeft[uid], y = rawRight[uid];
      var winner = !x ? y : !y ? x
        : (cleanTs(y.at) >= cleanTs(x.at) ? y : x);
      var clean = sanitizeRsvp(winner);
      if (clean) merged.rsvps[uid] = clean;
    });
    var updWinner = right.updatedAt >= left.updatedAt ? right : left;
    merged.updatedAt = updWinner.updatedAt;
    merged.updatedByUid = updWinner.updatedByUid;
    merged.updatedByName = updWinner.updatedByName;
    return merged;
  }
  function eventSummaryText(data) {
    return '📅 ' + data.title + ' — ' + fmtEventWhen(data.startsAt) +
      (data.place ? ' · ' + data.place : '');
  }
  function isPastEvent(data, now) {
    return !!data && data.startsAt <= (now || Date.now());
  }

  /* ---------------- reminders: pure planning ---------------- */

  function leadLabel(mins) {
    var found = REMINDER_LEADS.filter(function (l) { return l.mins === mins; })[0];
    return found ? found.label : mins + ' minutes before';
  }
  /* When the local notification should fire. If the chosen lead
     time has already passed but the event has not (event in
     30 minutes, lead 1 hour), remind in about a minute instead of
     refusing — and say so (immediate: true). */
  function reminderPlan(data, leadMins, nowRaw) {
    var now = cleanTs(nowRaw) || Date.now();
    if (!data) return fail('This event could not be read.');
    if (data.cancelled) return fail('This event was cancelled, so no reminder was set.');
    if (data.startsAt <= now) return fail('This event has already happened, so no reminder was set.');
    var lead = Number(leadMins);
    if (!isFinite(lead) || lead < 0) lead = 60;
    var at = data.startsAt - lead * 60000;
    var immediate = false;
    if (at <= now) { at = now + 60000; immediate = true; }
    return { ok: true, at: at, leadMins: lead, immediate: immediate };
  }
  function reminderKey(chatId, msgId) { return String(chatId) + ':' + String(msgId); }
  function reminderNotifId(chatId, msgId, taken) {
    var s = reminderKey(chatId, msgId);
    var h = 0;
    for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) % 90000;
    var id = REMINDER_ID_BASE + h;
    var used = taken || [];
    while (used.indexOf(id) !== -1) id++;
    return id;
  }
  function loadReminders() {
    try {
      var raw = (typeof localStorage !== 'undefined')
        ? localStorage.getItem(REMINDER_STORE_KEY) : null;
      var parsed = raw ? JSON.parse(raw) : null;
      return isObj(parsed) ? parsed : {};
    } catch (e) { return {}; }
  }
  function saveReminders(map) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(REMINDER_STORE_KEY, JSON.stringify(map || {}));
      }
    } catch (e) { /* storage full/unavailable — reminder still scheduled */ }
  }
  function getReminder(chatId, msgId) {
    return loadReminders()[reminderKey(chatId, msgId)] || null;
  }

  /* ---------------- app-global access (call time only) ---------------- */

  function appFn(name) {
    var fn = global && global[name];
    return typeof fn === 'function' ? fn : null;
  }
  function escHtml(s) {
    var esc = appFn('esc');
    if (esc) return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function icon(name) {
    var ic = appFn('ic');
    return ic ? ic(name) : '';
  }
  function attrId(id) { return escHtml(String(id || '')).replace(/'/g, '&#39;'); }
  function toastMsg(msg) { var t = appFn('toast'); if (t) t(msg); }
  function toastErr(msg) {
    var t = appFn('toastError') || appFn('toast');
    if (t) t(msg);
  }
  function currentChat() {
    var getChat = appFn('getChat');
    if (!getChat || !global) return null;
    return getChat(global.currentChatId) || null;
  }
  function chatById(chatId) {
    var getChat = appFn('getChat');
    return getChat ? (getChat(chatId) || null) : null;
  }
  function myActor() {
    var uid = null;
    var myUid = appFn('myUid');
    if (myUid) { try { uid = myUid(); } catch (e) { uid = null; } }
    var name = '';
    if (global && global.state && global.state.user) name = global.state.user.name || '';
    return actorOf({ uid: uid || 'me', name: name || 'You' });
  }
  function isRealChat(chat) {
    return !!(chat && chat.real && global && global.firebaseReady &&
      global.KsriFirebase && global.KsriFirebase.updateMessageFields);
  }
  function saveApp() { var s = appFn('save'); if (s) s(); }
  function renderAppMessages() { var r = appFn('renderMessages'); if (r) r(); }
  function renderAppChats() { var r = appFn('renderChats'); if (r) r(); }
  function closeAppModal() { var c = appFn('closeModal'); if (c) c(); }
  function openAppModal(html) { var o = appFn('openModal'); if (o) o(html); }
  function el(id) {
    return (typeof document !== 'undefined' && document.getElementById)
      ? document.getElementById(id) : null;
  }
  function findMessage(chat, mid) {
    if (!chat || !Array.isArray(chat.messages)) return null;
    return chat.messages.filter(function (m) { return m && m.id === mid; })[0] || null;
  }
  function isOffline() {
    return typeof navigator !== 'undefined' && navigator && navigator.onLine === false;
  }

  /* Who may do what, in one place. `chat`/`m` are the app's local
     shapes. Decisions (also in docs/GROUP_LISTS_EVENTS.md):
       create            = a send: guardCanSend (blocked DM no;
                           only-admins group: admins only)
       tick / RSVP       = participation (poll vote): every member,
                           including only-admins non-admins; not in a
                           blocked DM (mirrors reactions), not in a
                           restored read-only copy
       add/delete item,  = content: same send rule as create, plus
       rename/close/       delete is limited to the item's adder,
       clear, edit/cancel  the list/event creator, or a group admin;
                           rename/close/clear/edit/cancel are creator
                           or group admin only
       reminder          = local to this phone: anyone who can see
                           the event may set their own            */
  function permissions(chat, m) {
    var me = myActor();
    var restored = !!(chat && chat.restored);
    var isBlockedUid = appFn('isBlockedUid');
    var blockedDm = !!(chat && chat.real && !chat.isGroup && chat.otherUid &&
      isBlockedUid && isBlockedUid(chat.otherUid));
    var isGroupAdmin = appFn('isGroupAdmin');
    var admin = !!(chat && chat.isGroup && isGroupAdmin && isGroupAdmin(chat));
    var onlyAdminsBlock = !!(chat && chat.real && chat.isGroup &&
      chat.onlyAdminsCanMessage && !admin);
    var sendBlockedReason = appFn('sendBlockedReason');
    var sendReason = (!restored && sendBlockedReason && chat)
      ? sendBlockedReason(chat) : null;
    var creator = !!(m && (m.from === 'me' ||
      (m.senderId && me.uid !== 'me' && m.senderId === me.uid)));
    var participate = !restored && !blockedDm;
    return {
      me: me,
      restored: restored,
      blockedDm: blockedDm,
      admin: admin,
      creator: creator,
      onlyAdminsBlock: onlyAdminsBlock,
      sendReason: sendReason,
      canCreate: !restored && !sendReason,
      canParticipate: participate,
      canAddItem: participate && !onlyAdminsBlock,
      canManage: participate && !onlyAdminsBlock && (creator || admin),
      canDeleteItem: function (item) {
        return participate && !onlyAdminsBlock &&
          (creator || admin || (item && item.addedByUid === me.uid));
      }
    };
  }
  function guardCreate(chat) {
    var restoredChatGuard = appFn('restoredChatGuard');
    if (restoredChatGuard && restoredChatGuard(chat)) return false;
    var guardCanSend = appFn('guardCanSend');
    if (guardCanSend && !guardCanSend(chat)) return false;
    return true;
  }
  function guardParticipate(chat) {
    var restoredChatGuard = appFn('restoredChatGuard');
    if (restoredChatGuard && restoredChatGuard(chat)) return false;
    var p = permissions(chat, null);
    if (p.blockedDm) {
      toastErr('You blocked ' + (chat.name || 'this person') + ' — unblock them to take part.');
      return false;
    }
    return true;
  }
  function guardContent(chat, m, manageOnly) {
    if (!guardParticipate(chat)) return false;
    var p = permissions(chat, m);
    if (p.onlyAdminsBlock) {
      toastErr('Only admins can change lists and events in this group. You can still tick items and RSVP.');
      return false;
    }
    if (manageOnly && !p.canManage) {
      toastErr('Only the person who created this' + (chat.isGroup ? ', or a group admin,' : '') + ' can change it.');
      return false;
    }
    return true;
  }

  /* Apply a pure-operation result: optimistic local render first,
     then the dotted-path Firestore update. Offline, Firestore
     persistence queues the write — the toast says it will sync,
     never that it has. If the server later refuses (rules,
     membership), the optimistic change is undone on this phone
     (only if nothing newer has replaced it) and said plainly. */
  function commit(chat, m, field, result, successToast) {
    if (!result || !result.ok) {
      toastErr((result && result.error) || 'That change could not be made.');
      return false;
    }
    var before = m[field];
    m[field] = result.data;
    saveApp();
    renderAppMessages();
    if (isRealChat(chat)) {
      if (isOffline()) toastMsg('Saved on this phone — will sync when you are back online.');
      else if (successToast) toastMsg(successToast);
      var optimisticJson = JSON.stringify(result.data);
      try {
        var write = global.KsriFirebase.updateMessageFields(chat.id, m.id, result.patch);
        if (write && write.catch) {
          write.catch(function (err) {
            if (JSON.stringify(m[field]) === optimisticJson) {
              m[field] = before;
              saveApp();
              renderAppMessages();
            }
            var isPermissionDenied = appFn('isPermissionDenied');
            var plainError = appFn('plainError');
            if (isPermissionDenied && isPermissionDenied(err)) {
              toastErr('That change was not allowed in this chat, so it was undone on this phone.');
            } else {
              toastErr('That change could not sync, so it was undone on this phone' +
                (plainError ? ': ' + plainError(err) : '.'));
            }
          });
        }
      } catch (e) {
        m[field] = before;
        saveApp();
        renderAppMessages();
        toastErr('That change could not be sent, so it was undone on this phone.');
        return false;
      }
    } else if (successToast) {
      toastMsg(successToast);
    }
    return true;
  }

  /* Post a new list/event message. Real chats go to Firestore (the
     live listener echoes the card back); local chats (Notes to
     Self) push a local message exactly like a local poll. Returns
     a promise of the new message id when known (real chats need
     the optional sendChatMessage return-value hook; without it the
     id is unknown until the echo, and callers must cope). */
  function postMessage(chat, type, field, data, summary) {
    if (isRealChat(chat)) {
      var extra = { type: type };
      extra[field] = data;
      return global.KsriFirebase.sendChatMessage(chat.id, summary, extra)
        .then(function (id) { return typeof id === 'string' ? id : null; });
    }
    var msgFn = appFn('msg');
    var pushMessage = appFn('pushMessage');
    if (!msgFn || !pushMessage) return Promise.reject(new Error('not ready'));
    var extraLocal = { type: type, ticks: 1 };
    extraLocal[field] = data;
    var m = msgFn('me', summary, 0, extraLocal);
    pushMessage(chat, m);
    saveApp();
    renderAppMessages();
    renderAppChats();
    return Promise.resolve(m.id);
  }
  function postError(chat, err, what) {
    var isPermissionDenied = appFn('isPermissionDenied');
    var plainError = appFn('plainError');
    if (isPermissionDenied && isPermissionDenied(err) && chat && !chat.isGroup) {
      toastErr(what + ' not posted — this person may have blocked you.');
    } else if (isPermissionDenied && isPermissionDenied(err) && chat && chat.isGroup) {
      toastErr(what + ' not posted — only admins can send messages in this group.');
    } else {
      toastErr('Could not post ' + what.toLowerCase() +
        (plainError ? ': ' + plainError(err) : '.'));
    }
  }

  /* ---------------- rendering ----------------
     groupListsMessageHtml(chat, m) is the one hook app.js calls
     from messageHtml; it returns null for other message types so
     the existing switch is untouched for everything else. All
     user text is escaped; ids in onclick are attribute-escaped. */

  var addDrafts = {}; /* msgId -> half-typed new item, survives re-renders */
  function groupListDraft(mid, value) { addDrafts[mid] = String(value || ''); }

  function displayName(uid, storedName, me) {
    if (uid && me && uid === me.uid) return 'You';
    return storedName || 'Ksri user';
  }
  function fallbackHtml(m, what) {
    return '<b>' + escHtml(m.text || what) + '</b>' +
      '<div class="tiny muted">Update Ksri to use this ' + what + ' together.</div>';
  }

  function groupListHtml(chat, m) {
    var data = sanitizeGroupList(m.groupList);
    if (!data) return fallbackHtml(m, 'shared list');
    var p = permissions(chat, m);
    var prog = listProgress(data);
    var items = visibleItems(data);
    var pct = prog.total ? Math.round(prog.done / prog.total * 100) : 0;
    var html = '<div class="gl-card">';
    html += '<div class="gl-head"><b>' + icon('check-square') + ' ' + escHtml(data.title) + '</b>' +
      (data.closed ? '<span class="gl-chip">Closed</span>' : '') +
      '<button class="gl-icon-btn" title="List options" onclick="event.stopPropagation();groupListMenu(\'' +
      attrId(m.id) + '\')">' + icon('dots') + '</button></div>';
    html += '<div class="gl-progress"><i style="width:' + pct + '%"></i></div>' +
      '<div class="tiny muted">' + prog.done + ' of ' + prog.total + ' done' +
      (data.createdByName ? ' · started by ' + escHtml(displayName(m.senderId, data.createdByName, p.me)) : '') +
      (data.closed && data.closedByName
        ? ' · closed by ' + escHtml(displayName(data.closedByUid, data.closedByName, p.me))
        : '') + '</div>';
    if (!items.length) {
      html += '<div class="gl-empty">No items yet' +
        (p.canAddItem && !data.closed ? ' — add the first one below.' : '.') + '</div>';
    }
    items.forEach(function (item) {
      var canTick = p.canParticipate && !data.closed;
      var meta = item.done
        ? 'Ticked by ' + displayName(item.doneByUid, item.doneByName, p.me) +
          (item.doneAt ? ' · ' + fmtWhen(item.doneAt) : '')
        : (item.addedByName
          ? 'Added by ' + displayName(item.addedByUid, item.addedByName, p.me)
          : '');
      html += '<div class="gl-item' + (item.done ? ' done' : '') + '">' +
        '<button class="gl-tick" ' + (canTick ? '' : 'disabled ') +
        'title="' + (item.done ? 'Untick' : 'Tick off') + '" ' +
        'onclick="event.stopPropagation();groupListToggleItem(\'' + attrId(m.id) + '\',\'' +
        attrId(item.id) + '\')"><span class="gl-box">' + (item.done ? '✓' : '') + '</span></button>' +
        '<div class="gl-item-body"><span class="gl-item-text">' + escHtml(item.text) + '</span>' +
        (meta ? '<span class="gl-item-meta">' + escHtml(meta) + '</span>' : '') + '</div>' +
        (!data.closed && p.canDeleteItem(item)
          ? '<button class="gl-icon-btn" title="Remove item" ' +
            'onclick="event.stopPropagation();groupListDeleteItem(\'' + attrId(m.id) + '\',\'' +
            attrId(item.id) + '\')">' + icon('x') + '</button>'
          : '') +
        '</div>';
    });
    if (!data.closed && p.canAddItem) {
      html += '<div class="gl-add">' +
        '<input id="gl-add-' + attrId(m.id) + '" type="text" placeholder="Add an item…" ' +
        'value="' + escHtml(addDrafts[m.id] || '') + '" ' +
        'oninput="groupListDraft(\'' + attrId(m.id) + '\',this.value)" ' +
        'onkeydown="if(event.key===\'Enter\')groupListAddItem(\'' + attrId(m.id) + '\')" ' +
        'onclick="event.stopPropagation()">' +
        '<button class="gl-add-btn" onclick="event.stopPropagation();groupListAddItem(\'' +
        attrId(m.id) + '\')">' + icon('plus') + ' Add</button></div>';
    }
    if (p.onlyAdminsBlock && !data.closed) {
      html += '<div class="tiny muted">Only admins can add items in this group — everyone can tick them off.</div>';
    }
    if (p.blockedDm) {
      html += '<div class="tiny muted">You blocked this person — unblock them to take part.</div>';
    }
    html += '</div>';
    return html;
  }

  function groupEventHtml(chat, m) {
    var data = sanitizeGroupEvent(m.groupEvent);
    if (!data) return fallbackHtml(m, 'event');
    var p = permissions(chat, m);
    var tally = rsvpTally(data);
    var mine = data.rsvps[p.me.uid] ? data.rsvps[p.me.uid].status : null;
    var past = isPastEvent(data);
    var reminder = getReminder(chat.id, m.id);
    var html = '<div class="gl-card gl-event' + (data.cancelled ? ' cancelled' : '') + '">';
    html += '<div class="gl-head"><b>' + icon('calendar') + ' ' + escHtml(data.title) + '</b>' +
      (data.cancelled ? '<span class="gl-chip danger">Cancelled</span>'
        : past ? '<span class="gl-chip">Past event</span>' : '') + '</div>';
    html += '<div class="gl-event-when">' + icon('clock') + ' ' + escHtml(fmtEventWhen(data.startsAt)) + '</div>';
    if (data.place) html += '<div class="gl-event-place">' + icon('pin') + ' ' + escHtml(data.place) + '</div>';
    if (data.note) html += '<div class="gl-event-note">' + escHtml(data.note).replace(/\n/g, '<br>') + '</div>';
    html += '<div class="tiny muted">' +
      (data.createdByName ? 'Created by ' + escHtml(displayName(m.senderId, data.createdByName, p.me)) + ' · ' : '') +
      'RSVPs update live for everyone in this chat</div>';
    if (data.cancelled) {
      html += '<div class="gl-empty">Cancelled' +
        (data.cancelledByName ? ' by ' + escHtml(displayName(data.cancelledByUid, data.cancelledByName, p.me)) : '') +
        (data.cancelledAt ? ' · ' + escHtml(fmtWhen(data.cancelledAt)) : '') + '</div>';
    } else if (!past) {
      var canRsvp = p.canParticipate;
      html += '<div class="gl-rsvp-row">' + RSVP_STATUSES.map(function (s) {
        var label = s === 'yes' ? 'Yes' : s === 'no' ? 'No' : 'Maybe';
        return '<button class="gl-rsvp' + (mine === s ? ' mine' : '') + '" ' +
          (canRsvp ? '' : 'disabled ') +
          'onclick="event.stopPropagation();groupEventRsvp(\'' + attrId(m.id) + '\',\'' + s + '\')">' +
          label + ' · ' + tally.counts[s] + '</button>';
      }).join('') + '</div>';
      if (p.onlyAdminsBlock) {
        html += '<div class="tiny muted">Only admins can send messages in this group — everyone can still RSVP.</div>';
      }
      if (p.blockedDm) {
        html += '<div class="tiny muted">You blocked this person — unblock them to RSVP.</div>';
      }
    }
    RSVP_STATUSES.forEach(function (s) {
      if (!tally[s].length) return;
      var label = s === 'yes' ? 'Yes' : s === 'no' ? 'No' : 'Maybe';
      var names = tally[s].map(function (r) {
        return displayName(r.uid, r.name, p.me);
      }).join(', ');
      html += '<div class="gl-rsvp-names"><b>' + label + ':</b> ' + escHtml(names) + '</div>';
    });
    if (!data.cancelled && !past) {
      html += '<div class="gl-event-actions">' +
        '<button class="btn-link gl-action" onclick="event.stopPropagation();groupEventReminderPrompt(\'' +
        attrId(m.id) + '\')">' + icon(reminder ? 'bell' : 'bell-off') + ' ' +
        (reminder ? 'Reminder set · ' + escHtml(leadLabel(reminder.leadMins).toLowerCase())
          : 'Remind me') + '</button>' +
        (p.canManage
          ? '<button class="btn-link gl-action" onclick="event.stopPropagation();groupEventEditPrompt(\'' +
            attrId(m.id) + '\')">' + icon('edit') + ' Edit</button>' +
            '<button class="btn-link gl-action danger" onclick="event.stopPropagation();groupEventCancelPrompt(\'' +
            attrId(m.id) + '\')">' + icon('x-circle') + ' Cancel event</button>'
          : '') +
        '</div>';
    }
    html += '</div>';
    return html;
  }

  function groupListsMessageHtml(chat, m) {
    if (!m || m.deleted) return null;
    if (m.type === LIST_TYPE) return groupListHtml(chat, m);
    if (m.type === EVENT_TYPE) return groupEventHtml(chat, m);
    return null;
  }
  /* Chat-list preview line (optional app.js hook in chatRow). */
  function groupListsPreview(m) {
    if (!m) return null;
    if (m.type === LIST_TYPE) {
      var data = sanitizeGroupList(m.groupList);
      if (!data) return escHtml(m.text || 'Shared list');
      var prog = listProgress(data);
      return icon('check-square') + ' ' + escHtml(data.title) +
        ' · ' + prog.done + '/' + prog.total + ' done';
    }
    if (m.type === EVENT_TYPE) {
      var ev = sanitizeGroupEvent(m.groupEvent);
      if (!ev) return escHtml(m.text || 'Event');
      return icon('calendar') + ' ' + escHtml(ev.title) + ' · ' +
        escHtml(fmtEventWhen(ev.startsAt)) + (ev.cancelled ? ' · cancelled' : '');
    }
    return null;
  }

  /* ---------------- creators ---------------- */

  function onlyAdminsNote(chat) {
    if (chat && chat.real && chat.isGroup && chat.onlyAdminsCanMessage) {
      return '<p class="muted small">' + icon('shield') +
        ' Only admins can send messages in this group, so only admins can start lists and events. ' +
        'Everyone can still tick items and RSVP.</p>';
    }
    return '';
  }
  function openGroupListsMenu() {
    var chat = currentChat();
    if (!chat) return;
    var restoredChatGuard = appFn('restoredChatGuard');
    if (restoredChatGuard && restoredChatGuard(chat)) return;
    /* The menu itself always opens — an only-admins member (or a
       blocked DM) can still reach the overview and tick/RSVP on
       existing cards; only creating is gated, with the reason
       shown instead of the buttons. */
    var p = permissions(chat, null);
    openAppModal('<h3>' + icon('check-square') + ' Lists &amp; events</h3>' +
      '<p class="muted small">Shared with everyone in ' + escHtml(chat.name) +
      ' — ticks and RSVPs update live on every phone.</p>' + onlyAdminsNote(chat) +
      (p.blockedDm
        ? '<p class="muted small">You blocked this person — unblock them to start a list or event.</p>'
        : '') +
      (p.canCreate
        ? '<button class="menu-item" onclick="openGroupListCreator()">' + icon('check-square') + ' New shared list</button>' +
          '<button class="menu-item" onclick="openGroupEventCreator()">' + icon('calendar') + ' New event</button>'
        : '') +
      '<button class="menu-item" onclick="openGroupListsOverview()">' + icon('clock') + ' Lists &amp; events in this chat</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>');
  }
  function openGroupListCreator() {
    var chat = currentChat();
    if (!chat) return;
    if (!guardCreate(chat)) return;
    openAppModal('<h3>' + icon('check-square') + ' New shared list</h3>' +
      '<p class="muted small">Everyone in ' + escHtml(chat.name) +
      ' can add items and tick them off. Each tick shows who did it and when.</p>' +
      onlyAdminsNote(chat) +
      '<label>List name</label><input id="gl-new-title" type="text" placeholder="e.g. Shopping">' +
      '<label>Items (one per line, optional)</label>' +
      '<textarea id="gl-new-items" rows="4" placeholder="Milk&#10;Eggs&#10;Rice"></textarea>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveGroupList()">Post list</button></div>');
    setTimeout(function () { var i = el('gl-new-title'); if (i && i.focus) i.focus(); }, 50);
  }
  function saveGroupList() {
    var chat = currentChat();
    if (!chat) return;
    if (!guardCreate(chat)) return;
    var title = el('gl-new-title') ? el('gl-new-title').value : '';
    var lines = el('gl-new-items') ? String(el('gl-new-items').value || '').split('\n') : [];
    var result = createListData({ title: title, itemTexts: lines, actor: myActor(), now: Date.now() });
    if (!result.ok) { toastMsg(result.error); return; }
    closeAppModal();
    postMessage(chat, LIST_TYPE, 'groupList', result.data, listSummaryText(result.data))
      .then(function () { renderAppChats(); })
      .catch(function (err) { postError(chat, err, 'List'); });
  }
  function openGroupEventCreator() {
    var chat = currentChat();
    if (!chat) return;
    if (!guardCreate(chat)) return;
    var leadOptions = '<option value="-1">No reminder</option>' + REMINDER_LEADS.map(function (l) {
      return '<option value="' + l.mins + '"' + (l.mins === 60 ? ' selected' : '') + '>' +
        escHtml(l.label) + '</option>';
    }).join('');
    openAppModal('<h3>' + icon('calendar') + ' New event</h3>' +
      '<p class="muted small">Everyone in ' + escHtml(chat.name) +
      ' can RSVP Yes, No or Maybe, and the answers update live.</p>' +
      onlyAdminsNote(chat) +
      '<label>Title</label><input id="ge-new-title" type="text" placeholder="e.g. Family dinner">' +
      '<label>Date and time</label><input id="ge-new-when" type="datetime-local">' +
      '<label>Place (optional)</label><input id="ge-new-place" type="text" placeholder="e.g. Home">' +
      '<label>Note (optional)</label><textarea id="ge-new-note" rows="2" placeholder="Anything people should know"></textarea>' +
      '<label>Remind me (on this phone only)</label><select id="ge-new-lead">' + leadOptions + '</select>' +
      '<p class="muted small">Your reminder reaches only this phone — nobody else is notified by it. ' +
      'Each person can set their own reminder from the event card.</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveGroupEvent()">Post event</button></div>');
    setTimeout(function () { var i = el('ge-new-title'); if (i && i.focus) i.focus(); }, 50);
  }
  function saveGroupEvent() {
    var chat = currentChat();
    if (!chat) return;
    if (!guardCreate(chat)) return;
    var when = el('ge-new-when') ? new Date(el('ge-new-when').value).getTime() : 0;
    var lead = el('ge-new-lead') ? Number(el('ge-new-lead').value) : -1;
    var result = createEventData({
      title: el('ge-new-title') ? el('ge-new-title').value : '',
      startsAt: when,
      place: el('ge-new-place') ? el('ge-new-place').value : '',
      note: el('ge-new-note') ? el('ge-new-note').value : '',
      actor: myActor(), now: Date.now()
    });
    if (!result.ok) { toastMsg(result.error); return; }
    closeAppModal();
    postMessage(chat, EVENT_TYPE, 'groupEvent', result.data, eventSummaryText(result.data))
      .then(function (msgId) {
        renderAppChats();
        if (lead >= 0) {
          if (msgId) {
            scheduleEventReminder(chat, msgId, result.data, lead, true);
          } else {
            /* sendChatMessage did not return the id (optional hook
               not integrated): the card appears via the listener,
               and Remind me on the card sets it in one tap. */
            toastMsg('Event posted — tap “Remind me” on the event card to set your reminder.');
          }
        }
      })
      .catch(function (err) { postError(chat, err, 'Event'); });
  }

  /* ---------------- list actions ---------------- */

  function listContext(mid) {
    var chat = currentChat();
    if (!chat) return null;
    var m = findMessage(chat, mid);
    if (!m || m.type !== LIST_TYPE) return null;
    var data = sanitizeGroupList(m.groupList);
    if (!data) { toastErr('This list could not be read — update Ksri to use it.'); return null; }
    return { chat: chat, m: m, data: data };
  }
  function groupListToggleItem(mid, itemId) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardParticipate(ctx.chat)) return;
    commit(ctx.chat, ctx.m, 'groupList',
      toggleListItem(ctx.data, itemId, myActor(), Date.now()), null);
  }
  function groupListAddItem(mid) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, false)) return;
    var input = el('gl-add-' + mid);
    var text = input ? input.value : (addDrafts[mid] || '');
    var result = addListItem(ctx.data, text, myActor(), Date.now());
    if (result.ok) delete addDrafts[mid];
    commit(ctx.chat, ctx.m, 'groupList', result, null);
  }
  function groupListDeleteItem(mid, itemId) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, false)) return;
    var p = permissions(ctx.chat, ctx.m);
    var item = ctx.data.items[itemId];
    if (!p.canDeleteItem(item)) {
      toastErr('Only the person who added this item' +
        (ctx.chat.isGroup ? ', the list creator, or a group admin' : ' or the list creator') +
        ' can remove it.');
      return;
    }
    commit(ctx.chat, ctx.m, 'groupList',
      deleteListItem(ctx.data, itemId, myActor(), Date.now()), 'Item removed');
  }
  function groupListMenu(mid) {
    var ctx = listContext(mid);
    if (!ctx) return;
    var p = permissions(ctx.chat, ctx.m);
    var prog = listProgress(ctx.data);
    var html = '<h3>' + icon('check-square') + ' ' + escHtml(ctx.data.title) + '</h3>' +
      '<p class="muted small">' + prog.done + ' of ' + prog.total + ' done' +
      (ctx.data.closed ? ' · closed' : '') + '</p>';
    if (p.canManage) {
      html += '<label>Rename list</label>' +
        '<input id="gl-rename" type="text" value="' + escHtml(ctx.data.title) + '">' +
        '<button class="btn-outline" style="width:100%" onclick="groupListSaveRename(\'' +
        attrId(mid) + '\')">Save name</button>';
      if (prog.done && !ctx.data.closed) {
        html += '<button class="menu-item" onclick="groupListClearCompleted(\'' + attrId(mid) + '\')">' +
          icon('trash') + ' Clear ' + prog.done + ' ticked item' + (prog.done === 1 ? '' : 's') + '</button>';
      }
      html += ctx.data.closed
        ? '<button class="menu-item" onclick="groupListSetClosed(\'' + attrId(mid) + '\',false)">' +
          icon('unlock') + ' Reopen list</button>'
        : '<button class="menu-item" onclick="groupListSetClosed(\'' + attrId(mid) + '\',true)">' +
          icon('lock') + ' Close list (no more changes)</button>';
    } else if (p.onlyAdminsBlock) {
      html += '<p class="muted small">Only admins can change this list in this group — everyone can tick items off.</p>';
    } else {
      html += '<p class="muted small">Only the person who created this list' +
        (ctx.chat.isGroup ? ', or a group admin,' : '') +
        ' can rename, clear or close it. Everyone can add and tick items.</p>';
    }
    html += '<button class="menu-item" onclick="openGroupListsOverview()">' +
      icon('clock') + ' All lists &amp; events in this chat</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
    openAppModal(html);
  }
  function groupListSaveRename(mid) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    var title = el('gl-rename') ? el('gl-rename').value : '';
    var result = renameList(ctx.data, title, myActor(), Date.now());
    if (commit(ctx.chat, ctx.m, 'groupList', result, 'List renamed')) closeAppModal();
  }
  function groupListClearCompleted(mid) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    var result = clearCompletedItems(ctx.data, myActor(), Date.now());
    if (commit(ctx.chat, ctx.m, 'groupList', result,
      result.ok ? 'Cleared ' + result.cleared + ' ticked item' + (result.cleared === 1 ? '' : 's') : null)) {
      closeAppModal();
    }
  }
  function groupListSetClosed(mid, closed) {
    var ctx = listContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    var result = setListClosed(ctx.data, !!closed, myActor(), Date.now());
    if (commit(ctx.chat, ctx.m, 'groupList', result,
      closed ? 'List closed' : 'List reopened')) closeAppModal();
  }

  /* ---------------- event actions ---------------- */

  function eventContext(mid) {
    var chat = currentChat();
    if (!chat) return null;
    var m = findMessage(chat, mid);
    if (!m || m.type !== EVENT_TYPE) return null;
    var data = sanitizeGroupEvent(m.groupEvent);
    if (!data) { toastErr('This event could not be read — update Ksri to use it.'); return null; }
    return { chat: chat, m: m, data: data };
  }
  function groupEventRsvp(mid, status) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    if (!guardParticipate(ctx.chat)) return;
    var result = rsvpEvent(ctx.data, status, myActor(), Date.now());
    commit(ctx.chat, ctx.m, 'groupEvent', result,
      result.ok ? (result.cleared ? 'RSVP cleared'
        : 'RSVP saved: ' + (status === 'yes' ? 'Yes' : status === 'no' ? 'No' : 'Maybe')) : null);
  }
  function groupEventEditPrompt(mid) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    openAppModal('<h3>' + icon('calendar') + ' Edit event</h3>' +
      '<label>Title</label><input id="ge-edit-title" type="text" value="' + escHtml(ctx.data.title) + '">' +
      '<label>Date and time</label><input id="ge-edit-when" type="datetime-local" value="' +
      escHtml(toLocalInputValue(ctx.data.startsAt)) + '">' +
      '<label>Place (optional)</label><input id="ge-edit-place" type="text" value="' + escHtml(ctx.data.place) + '">' +
      '<label>Note (optional)</label><textarea id="ge-edit-note" rows="2">' + escHtml(ctx.data.note) + '</textarea>' +
      '<p class="muted small">RSVPs stay as they are. Reminders on other phones update when they next open this chat.</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveGroupEventEdit(\'' + attrId(mid) + '\')">Save changes</button></div>');
  }
  function saveGroupEventEdit(mid) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    var result = editEventData(ctx.data, {
      title: el('ge-edit-title') ? el('ge-edit-title').value : '',
      startsAt: el('ge-edit-when') ? new Date(el('ge-edit-when').value).getTime() : 0,
      place: el('ge-edit-place') ? el('ge-edit-place').value : '',
      note: el('ge-edit-note') ? el('ge-edit-note').value : ''
    }, myActor(), Date.now());
    if (commit(ctx.chat, ctx.m, 'groupEvent', result, 'Event updated')) {
      closeAppModal();
      refreshEventReminder(ctx.chat, mid, result.data);
    }
  }
  function groupEventCancelPrompt(mid) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    if (!guardContent(ctx.chat, ctx.m, true)) return;
    var doCancel = function () {
      var fresh = eventContext(mid);
      if (!fresh) return;
      var result = cancelEventData(fresh.data, myActor(), Date.now());
      if (commit(fresh.chat, fresh.m, 'groupEvent', result, 'Event cancelled')) {
        cancelEventReminder(fresh.chat.id, mid, true);
      }
    };
    var confirmModal = appFn('confirmModal');
    if (confirmModal) {
      confirmModal('Cancel “' + ctx.data.title + '”? Everyone in this chat will see it as cancelled. ' +
        'Reminders on other phones clear when they next open this chat.', doCancel);
    } else {
      doCancel();
    }
  }

  /* ---------------- event reminders (this phone only) ----------------
     Same pattern as scheduled call reminders: permission checked
     then requested, nothing stored unless scheduling succeeded,
     fixed notification id per event so re-setting replaces rather
     than duplicates. */

  function notifPlugin() {
    var getCapacitorPlugin = appFn('getCapacitorPlugin');
    return getCapacitorPlugin ? getCapacitorPlugin('LocalNotifications') : null;
  }
  function groupEventReminderPrompt(mid) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    var restoredChatGuard = appFn('restoredChatGuard');
    if (restoredChatGuard && restoredChatGuard(ctx.chat)) return;
    var existing = getReminder(ctx.chat.id, mid);
    var plugin = notifPlugin();
    var html = '<h3>' + icon('bell') + ' Remind me</h3>' +
      '<p class="muted small"><b>' + escHtml(ctx.data.title) + '</b> · ' +
      escHtml(fmtEventWhen(ctx.data.startsAt)) + '<br>' +
      'Ksri reminds <b>you, on this phone only</b> — nobody else is notified by your reminder. ' +
      'Each person sets their own from the event card. Battery optimisation may delay it a little.</p>';
    if (!plugin) {
      html += '<p class="muted small">Event reminders need the installed Android app — nothing can be scheduled here.</p>';
    } else {
      html += REMINDER_LEADS.map(function (l) {
        return '<button class="menu-item" onclick="setGroupEventReminder(\'' + attrId(mid) + '\',' +
          l.mins + ')">' + icon('bell') + ' ' + escHtml(l.label) +
          (existing && existing.leadMins === l.mins ? ' · current' : '') + '</button>';
      }).join('');
      if (existing) {
        html += '<button class="menu-item danger" onclick="cancelGroupEventReminder(\'' +
          attrId(mid) + '\')">' + icon('bell-off') + ' Turn off my reminder</button>';
      }
    }
    html += '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
    openAppModal(html);
  }
  function setGroupEventReminder(mid, leadMins) {
    var ctx = eventContext(mid);
    if (!ctx) return;
    scheduleEventReminder(ctx.chat, mid, ctx.data, Number(leadMins), false);
  }
  /* quiet=true: no modal reopening (used right after posting). */
  function scheduleEventReminder(chat, msgId, data, leadMins, quiet) {
    var plan = reminderPlan(data, leadMins, Date.now());
    if (!plan.ok) { toastErr(plan.error); return Promise.resolve(false); }
    var plugin = notifPlugin();
    if (!plugin) {
      toastErr('Event reminders need the installed Android app — no reminder was set.');
      return Promise.resolve(false);
    }
    var registerNotifTapListener = appFn('registerNotifTapListener');
    if (registerNotifTapListener) registerNotifTapListener();
    var reminders = loadReminders();
    var key = reminderKey(chat.id, msgId);
    var existing = reminders[key];
    var taken = Object.keys(reminders)
      .filter(function (k) { return k !== key; })
      .map(function (k) { return reminders[k].notifId; });
    var notifId = existing && existing.notifId
      ? existing.notifId : reminderNotifId(chat.id, msgId, taken);
    var entry = {
      chatId: chat.id, msgId: msgId, notifId: notifId,
      leadMins: plan.leadMins, at: plan.at,
      startsAt: data.startsAt, title: data.title
    };
    var check = plugin.checkPermissions
      ? plugin.checkPermissions() : Promise.resolve({ display: 'prompt' });
    return Promise.resolve(check).then(function (res) {
      if (res && res.display === 'granted') return res;
      return plugin.requestPermissions();
    }).then(function (res) {
      if (!res || res.display !== 'granted') {
        toastErr('Notification permission was not granted, so no reminder was set. ' +
          'Allow notifications for Ksri in Android Settings, then set it again.');
        return null;
      }
      /* Cancel first: re-setting the same event replaces its one
         notification instead of stacking a second one. */
      var cancelFirst = plugin.cancel
        ? Promise.resolve(plugin.cancel({ notifications: [{ id: notifId }] }))
            .catch(function () { /* nothing pending */ })
        : Promise.resolve();
      return cancelFirst.then(function () {
        return plugin.schedule({ notifications: [{
          id: notifId,
          title: 'Event: ' + data.title,
          body: fmtEventWhen(data.startsAt) +
            (data.place ? ' · ' + data.place : '') +
            ' — in ' + (chat.name || 'your chat') + '. Tap to open the chat.',
          schedule: { at: new Date(plan.at), allowWhileIdle: true },
          isExactNotification: false,
          extra: { kind: 'group-event', chatId: chat.id, msgId: msgId }
        }] });
      });
    }).then(function (scheduled) {
      if (!scheduled) return false;
      var map = loadReminders();
      map[key] = entry;
      saveReminders(map);
      if (!quiet) closeAppModal();
      renderAppMessages();
      toastMsg(plan.immediate
        ? 'Reminder set — it will arrive in about a minute, on this phone only 🔔'
        : 'Reminder set for ' + leadLabel(plan.leadMins).toLowerCase() + ' — on this phone only 🔔');
      return true;
    }).catch(function () {
      toastErr('Could not set the reminder — nothing was scheduled. Please try again.');
      return false;
    });
  }
  function cancelEventReminder(chatId, msgId, silent) {
    var map = loadReminders();
    var key = reminderKey(chatId, msgId);
    var entry = map[key];
    if (entry) {
      delete map[key];
      saveReminders(map);
      var plugin = notifPlugin();
      if (plugin && plugin.cancel && entry.notifId) {
        try {
          var r = plugin.cancel({ notifications: [{ id: entry.notifId }] });
          if (r && r.catch) r.catch(function () { /* already gone */ });
        } catch (e) { /* ignore */ }
      }
    }
    if (!silent) {
      closeAppModal();
      renderAppMessages();
      toastMsg('Reminder off');
    }
  }
  function cancelGroupEventReminder(mid) {
    var chat = currentChat();
    if (!chat) return;
    cancelEventReminder(chat.id, mid, false);
  }
  /* The event moved/was renamed on this phone: keep my reminder in
     step with the same lead time. */
  function refreshEventReminder(chat, msgId, data) {
    var existing = getReminder(chat.id, msgId);
    if (!existing) return;
    if (!data || data.cancelled || isPastEvent(data)) {
      cancelEventReminder(chat.id, msgId, true);
      return;
    }
    if (existing.startsAt !== data.startsAt || existing.title !== data.title) {
      scheduleEventReminder(chat, msgId, data, existing.leadMins, true);
    }
  }
  /* Called (via the integration hook) after the message listener
     merges a chat, and when the overview opens: reminders for
     events that were edited or cancelled on ANOTHER phone are
     rescheduled/cleared here. A reminder whose message is not in
     the loaded window is left alone — it may simply be older
     history, and cancelling it would lose a real reminder. */
  var reminderRefreshInFlight = {};
  function refreshGroupEventRemindersForChat(chat) {
    if (!chat || reminderRefreshInFlight[chat.id]) return;
    var map = loadReminders();
    var keys = Object.keys(map).filter(function (k) { return map[k].chatId === chat.id; });
    if (!keys.length) return;
    reminderRefreshInFlight[chat.id] = true;
    try {
      keys.forEach(function (key) {
        var entry = map[key];
        var m = findMessage(chat, entry.msgId);
        if (!m) return;
        if (m.deleted || m.type !== EVENT_TYPE) {
          cancelEventReminder(chat.id, entry.msgId, true);
          return;
        }
        var data = sanitizeGroupEvent(m.groupEvent);
        if (!data) return;
        refreshEventReminder(chat, entry.msgId, data);
      });
    } finally {
      delete reminderRefreshInFlight[chat.id];
    }
  }
  /* Notification tap (integration hook in registerNotifTapListener):
     the reminder has fired, so it clears; the chat opens on the
     event card. */
  function openGroupEventReminder(extra) {
    if (!extra || !extra.chatId) return;
    cancelEventReminder(extra.chatId, extra.msgId, true);
    var chat = chatById(extra.chatId);
    if (!chat) { toastMsg('That chat is no longer on this phone — reminder cleared.'); return; }
    var jumpToMessage = appFn('jumpToMessage');
    if (extra.msgId && jumpToMessage) { jumpToMessage(extra.chatId, extra.msgId); return; }
    var openChat = appFn('openChat');
    if (openChat) openChat(extra.chatId);
  }

  /* ---------------- overview ---------------- */

  function collectListsAndEvents(chat) {
    var lists = [], events = [];
    (chat && Array.isArray(chat.messages) ? chat.messages : []).forEach(function (m) {
      if (!m || m.deleted || m._hiddenForMe) return;
      if (m.type === LIST_TYPE) {
        var data = sanitizeGroupList(m.groupList);
        if (data) lists.push({ m: m, data: data });
      } else if (m.type === EVENT_TYPE) {
        var ev = sanitizeGroupEvent(m.groupEvent);
        if (ev) events.push({ m: m, data: ev });
      }
    });
    lists.sort(function (a, b) {
      return (a.data.closed - b.data.closed) || (b.m.time - a.m.time);
    });
    var now = Date.now();
    events.sort(function (a, b) {
      var aDone = a.data.cancelled || a.data.startsAt <= now;
      var bDone = b.data.cancelled || b.data.startsAt <= now;
      if (aDone !== bDone) return aDone ? 1 : -1;
      return aDone ? b.data.startsAt - a.data.startsAt
        : a.data.startsAt - b.data.startsAt;
    });
    return { lists: lists, events: events };
  }
  function openGroupListsOverview(chatId) {
    var chat = chatId ? chatById(chatId) : currentChat();
    if (!chat) return;
    refreshGroupEventRemindersForChat(chat);
    var found = collectListsAndEvents(chat);
    var p = permissions(chat, null);
    var jump = function (mid) {
      return 'onclick="closeModal();jumpToMessage(\'' + attrId(chat.id) + '\',\'' + attrId(mid) + '\')"';
    };
    var html = '<h3>' + icon('check-square') + ' Lists &amp; events</h3>' +
      '<p class="muted small">In ' + escHtml(chat.name) +
      ', from the messages loaded on this phone. Tap one to jump to it in the chat.</p>';
    html += '<h3 style="margin-top:10px">Shared lists</h3>';
    html += found.lists.length ? found.lists.map(function (entry) {
      var prog = listProgress(entry.data);
      return '<button class="menu-item" ' + jump(entry.m.id) + '>' + icon('check-square') + ' ' +
        escHtml(entry.data.title) + ' <span class="muted small">· ' + prog.done + '/' + prog.total +
        ' done' + (entry.data.closed ? ' · closed' : '') + '</span></button>';
    }).join('') : '<p class="muted small">No shared lists here yet.</p>';
    html += '<h3 style="margin-top:10px">Events</h3>';
    html += found.events.length ? found.events.map(function (entry) {
      var tally = rsvpTally(entry.data);
      var state = entry.data.cancelled ? ' · cancelled'
        : isPastEvent(entry.data) ? ' · past' : '';
      return '<button class="menu-item" ' + jump(entry.m.id) + '>' + icon('calendar') + ' ' +
        escHtml(entry.data.title) + ' <span class="muted small">· ' +
        escHtml(fmtEventWhen(entry.data.startsAt)) + state +
        ' · ' + tally.counts.yes + ' yes</span></button>';
    }).join('') : '<p class="muted small">No events here yet.</p>';
    if (p.canCreate && global && global.currentChatId === chat.id) {
      html += '<button class="menu-item" onclick="openGroupListCreator()">' +
        icon('plus') + ' New shared list</button>' +
        '<button class="menu-item" onclick="openGroupEventCreator()">' +
        icon('plus') + ' New event</button>';
    } else if (p.canCreate) {
      /* Overview opened from the chat list / info: creators act on
         the open chat, so route through opening this one first. */
      html += '<button class="menu-item" onclick="closeModal();openChat(\'' + attrId(chat.id) + '\')">' +
        icon('plus') + ' Open chat to add a list or event</button>';
    } else if (p.onlyAdminsBlock) {
      html += '<p class="muted small">Only admins can start lists and events in this group — ' +
        'everyone can tick items and RSVP.</p>';
    }
    html += '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
    openAppModal(html);
  }

  /* ---------------- export + onclick globals ---------------- */

  var api = {
    LIST_TYPE: LIST_TYPE,
    EVENT_TYPE: EVENT_TYPE,
    MAX_ITEMS: MAX_ITEMS,
    REMINDER_LEADS: REMINDER_LEADS,
    REMINDER_STORE_KEY: REMINDER_STORE_KEY,
    sanitizeGroupList: sanitizeGroupList,
    sanitizeGroupEvent: sanitizeGroupEvent,
    createListData: createListData,
    addListItem: addListItem,
    toggleListItem: toggleListItem,
    deleteListItem: deleteListItem,
    clearCompletedItems: clearCompletedItems,
    renameList: renameList,
    setListClosed: setListClosed,
    visibleItems: visibleItems,
    listProgress: listProgress,
    mergeListData: mergeListData,
    listSummaryText: listSummaryText,
    createEventData: createEventData,
    rsvpEvent: rsvpEvent,
    editEventData: editEventData,
    cancelEventData: cancelEventData,
    rsvpTally: rsvpTally,
    mergeEventData: mergeEventData,
    eventSummaryText: eventSummaryText,
    isPastEvent: isPastEvent,
    reminderPlan: reminderPlan,
    reminderNotifId: reminderNotifId,
    leadLabel: leadLabel,
    fmtEventWhen: fmtEventWhen,
    fmtWhen: fmtWhen,
    toLocalInputValue: toLocalInputValue,
    permissions: permissions,
    groupListsMessageHtml: groupListsMessageHtml,
    groupListHtml: groupListHtml,
    groupEventHtml: groupEventHtml,
    groupListsPreview: groupListsPreview,
    collectListsAndEvents: collectListsAndEvents,
    refreshGroupEventRemindersForChat: refreshGroupEventRemindersForChat,
    openGroupEventReminder: openGroupEventReminder,
    getReminder: getReminder
  };

  if (global) {
    global.KsriGroupLists = api;
    /* Inline onclick handlers (app.js convention: globals). */
    global.openGroupListsMenu = openGroupListsMenu;
    global.openGroupListCreator = openGroupListCreator;
    global.saveGroupList = saveGroupList;
    global.openGroupEventCreator = openGroupEventCreator;
    global.saveGroupEvent = saveGroupEvent;
    global.openGroupListsOverview = openGroupListsOverview;
    global.groupListDraft = groupListDraft;
    global.groupListToggleItem = groupListToggleItem;
    global.groupListAddItem = groupListAddItem;
    global.groupListDeleteItem = groupListDeleteItem;
    global.groupListMenu = groupListMenu;
    global.groupListSaveRename = groupListSaveRename;
    global.groupListClearCompleted = groupListClearCompleted;
    global.groupListSetClosed = groupListSetClosed;
    global.groupEventRsvp = groupEventRsvp;
    global.groupEventEditPrompt = groupEventEditPrompt;
    global.saveGroupEventEdit = saveGroupEventEdit;
    global.groupEventCancelPrompt = groupEventCancelPrompt;
    global.groupEventReminderPrompt = groupEventReminderPrompt;
    global.setGroupEventReminder = setGroupEventReminder;
    global.cancelGroupEventReminder = cancelGroupEventReminder;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
