/* Ksri — Family expense splitter.
 *
 * A shared expense tracker ("Goa trip", "Home expenses") that lives
 * INSIDE a group or DM chat, modelled on polls and shared lists:
 * each splitter is one message in chats/{id}/messages with
 * type 'expenseSplit', and all shared state sits in ONE custom
 * field, `expenseSplit`, updated by any participant through
 * KsriFirebase.updateMessageFields. No new Firestore collection
 * and no rules change: the message-update rule only protects a
 * denylist of fields (text, type, senderId, createdAt, …), so
 * `expenseSplit` is writable by non-senders exactly like `poll`
 * votes and `groupList` items. This works under both the old and
 * the new rules.
 *
 *   type: 'expenseSplit'
 *   expenseSplit: { v, title, currency, entries: {…}, names: {…} }
 *
 * `text` carries a human-readable summary ("🧾 Goa trip — expense
 * split (INR)") so old builds, chat-list previews, notifications,
 * search and backups all show something sane. The summary is
 * written once at creation; only the sender may edit `text`, and
 * this module never rewrites it.
 *
 * Money is ALWAYS integer minor units (paise/cents). No float ever
 * touches a balance: amounts typed by people are parsed from the
 * string straight to integer paise (parseAmountToPaise), equal
 * splits hand the indivisible remainder paise out deterministically
 * (first participants in sorted-uid order get +1), and custom
 * shares must sum to the amount exactly or the entry is refused.
 * Balances therefore always sum to exactly zero.
 *
 * Entry kinds:
 *   expense    — paidBy fronted amountPaise; shares say who owes
 *                what part of it. Net effect: paidBy += amount,
 *                each share uid -= their share.
 *   settlement — "X paid Y back": paidBy is X, shares is the single
 *                entry {Y: amount}. The SAME formula applies
 *                (X += amount, Y -= amount), which is exactly how
 *                a payback moves both balances toward zero.
 * "Mark settled" simply adds a settlement entry; nothing is
 * deleted or rewritten, so the history stays honest.
 *
 * This is TRACKING ONLY. Ksri never moves money, has no payment
 * integration, and every screen that records a settlement says so.
 *
 * Concurrency: entries are a MAP keyed by id, and every update
 * writes only the touched entry via a dotted field path
 * ('expenseSplit.entries.<id>'). Two people adding expenses at the
 * same moment therefore both survive — there is no whole-splitter
 * last-write-wins. Two people editing the SAME entry in the same
 * moment resolve last-write-wins for that one entry (its history
 * array travels with the winning write). Deleted entries are
 * tombstones (deleted: true), so a delete racing an edit cannot
 * resurrect the entry on other phones. Dotted-path updates also
 * queue offline under Firestore persistence.
 *
 * Only-admins groups: creating a splitter and adding / editing /
 * deleting an expense or settlement are all SENDS, so they go
 * through guardCanSend like a poll or a list (admins only in an
 * only-admins group; not in a blocked DM). Viewing balances and
 * settle-up suggestions is always open to anyone who can see the
 * chat. The UI says this where it applies.
 *
 * Load order: this file loads BEFORE app.js (like group-lists.js).
 * It must not touch app globals at load time; every app global
 * (state, getChat, esc, ic, toast, openModal, guardCanSend,
 * myUid, groupPeerName, …) is read at call time via window.*.
 * Inline onclick handlers are published on window at the bottom.
 *
 * Browser:  window.KsriExpenses (+ window.openExpenseSplit …)
 * Node:     const EX = require('./expenses.js')  (pure functions)
 */
(function (global) {
  'use strict';

  /* ---------------- constants ---------------- */

  var TYPE = 'expenseSplit';
  var FIELD = 'expenseSplit';
  var DATA_VERSION = 1;
  var MAX_TITLE = 80;
  var MAX_NOTE = 120;
  var MAX_CATEGORY = 30;
  var MAX_NAME = 80;
  var MAX_ENTRIES = 300;        /* per splitter, tombstones included */
  var MAX_PARTICIPANTS = 64;    /* per entry */
  var MAX_HISTORY = 20;         /* per entry, oldest dropped */
  var MAX_SUMMARY = 160;
  /* ₹1 crore / $10 million in minor units — far above any family
     expense, far below any integer-precision worry. */
  var MAX_AMOUNT_PAISE = 1000000000;
  var CURRENCIES = {
    INR: { symbol: '₹', label: 'INR (₹)', locale: 'en-IN' },
    USD: { symbol: '$', label: 'USD ($)', locale: 'en-US' },
    EUR: { symbol: '€', label: 'EUR (€)', locale: 'en-US' },
    GBP: { symbol: '£', label: 'GBP (£)', locale: 'en-US' },
    AED: { symbol: 'AED ', label: 'AED (د.إ)', locale: 'en-US' }
  };
  var CURRENCY_CODES = ['INR', 'USD', 'EUR', 'GBP', 'AED'];
  var CATEGORIES = ['Food', 'Travel', 'Home', 'Bills', 'Shopping',
    'Health', 'Fun', 'Other'];
  var HISTORY_ACTIONS = ['added', 'edited', 'deleted', 'settlement'];
  /* Dotted Firestore field paths only allow [A-Za-z0-9_] segments
     unquoted, so entry ids and uids used as map keys must match. */
  var SAFE_KEY = /^[A-Za-z0-9_]{1,64}$/;
  var DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

  /* ---------------- small pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function clone(v) { return v == null ? v : JSON.parse(JSON.stringify(v)); }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function cleanTs(v) {
    var n = Number(v);
    return isFinite(n) && n > 0 ? Math.round(n) : 0;
  }
  function cleanUid(v) {
    var s = String(v == null ? '' : v);
    return SAFE_KEY.test(s) ? s : '';
  }
  function actorOf(actor) {
    var a = isObj(actor) ? actor : {};
    return {
      uid: cleanUid(a.uid) || 'me',
      name: cleanText(a.name, MAX_NAME) || 'You'
    };
  }
  /* A person reference may arrive as {uid,name}, a bare uid string,
     or split fields (paidByUid/paidByName) handled by callers. */
  function personOf(v, fallbackName) {
    if (isObj(v)) {
      return { uid: cleanUid(v.uid), name: cleanText(v.name, MAX_NAME) || fallbackName || '' };
    }
    return { uid: cleanUid(v), name: fallbackName || '' };
  }
  var idCounter = 0;
  function newEntryId(now) {
    idCounter = (idCounter + 1) % 46656;
    return 'e' + (now || Date.now()).toString(36) +
      Math.random().toString(36).slice(2, 8).replace(/[^a-z0-9]/g, 'x') +
      idCounter.toString(36);
  }
  function fail(error) { return { ok: false, error: error }; }
  function done(data, patch) { return { ok: true, data: data, patch: patch || {} }; }
  function validDateStr(s) {
    if (!DATE_RE.test(String(s || ''))) return '';
    var p = String(s).split('-');
    var d = new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
    if (d.getFullYear() !== Number(p[0]) || d.getMonth() !== Number(p[1]) - 1 ||
        d.getDate() !== Number(p[2])) return '';
    return String(s);
  }
  function todayStr(now) {
    var d = new Date(now || Date.now());
    var p = function (x) { return ('0' + x).slice(-2); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function fmtDateStr(s) {
    if (!validDateStr(s)) return '';
    var p = s.split('-');
    return Number(p[2]) + ' ' + MONTHS[Number(p[1]) - 1] + ' ' + p[0];
  }
  function fmtWhen(ts, now) {
    if (!ts) return '';
    var d = new Date(ts), n = new Date(now || Date.now());
    var startOf = function (x) { return new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(); };
    var diffDays = Math.round((startOf(n) - startOf(d)) / 86400000);
    var h = d.getHours(), m = ('0' + d.getMinutes()).slice(-2);
    var clock = (h % 12 || 12) + ':' + m + ' ' + (h >= 12 ? 'pm' : 'am');
    if (diffDays === 0) return 'today ' + clock;
    if (diffDays === 1) return 'yesterday ' + clock;
    var base = d.getDate() + ' ' + MONTHS[d.getMonth()];
    if (d.getFullYear() !== n.getFullYear()) base += ' ' + d.getFullYear();
    return base + ', ' + clock;
  }

  /* ---------------- money: parse, format, split ---------------- */

  /* "1,200" / "1200.5" / "₹1,200.50" / "Rs. 500" -> integer paise.
     Parsed from the string, never via float multiplication, so
     0.1-style amounts cannot drift. Returns null for anything that
     is not a plain positive amount with at most 2 decimal places. */
  function parseAmountToPaise(input) {
    if (typeof input === 'number') {
      if (!isFinite(input) || input <= 0) return null;
      input = String(input);
    }
    var s = String(input == null ? '' : input).trim()
      .replace(/^(₹|\$|€|£|Rs\.?|INR|USD|EUR|GBP|AED)\s*/i, '')
      .replace(/,/g, '')
      .replace(/\s+/g, '');
    if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
    var parts = s.split('.');
    var whole = Number(parts[0]);
    var frac = parts[1] ? Number((parts[1] + '0').slice(0, 2)) : 0;
    var paise = whole * 100 + frac;
    if (!isFinite(paise) || paise <= 0 || paise > MAX_AMOUNT_PAISE) return null;
    return paise;
  }
  function groupDigits(n, locale) {
    try {
      return n.toLocaleString(locale || 'en-US');
    } catch (e) {
      return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    }
  }
  /* 120050 paise INR -> "₹1,200.50"; whole amounts drop the ".00".
     Negative balances keep the sign outside: "-₹250". */
  function formatMoney(paise, currency) {
    var cur = CURRENCIES[currency] || CURRENCIES.INR;
    var n = Math.round(Number(paise) || 0);
    var sign = n < 0 ? '-' : '';
    var abs = Math.abs(n);
    var whole = Math.floor(abs / 100);
    var frac = abs % 100;
    return sign + cur.symbol + groupDigits(whole, cur.locale) +
      (frac ? '.' + ('0' + frac).slice(-2) : '');
  }
  /* Equal split with a deterministic remainder: everyone gets
     floor(amount / n); the leftover paise (amount % n, always < n)
     go one each to the first participants in SORTED-uid order.
     Same inputs -> same shares on every phone, and shares always
     sum to the amount exactly. Duplicate/unsafe uids are dropped. */
  function equalShares(amountPaise, uids) {
    var amount = Math.round(Number(amountPaise) || 0);
    var seen = {}, list = [];
    (Array.isArray(uids) ? uids : []).forEach(function (u) {
      var uid = cleanUid(isObj(u) ? u.uid : u);
      if (uid && !seen[uid]) { seen[uid] = true; list.push(uid); }
    });
    list.sort();
    var shares = {};
    if (amount <= 0 || !list.length) return shares;
    var base = Math.floor(amount / list.length);
    var remainder = amount - base * list.length;
    list.forEach(function (uid, i) {
      shares[uid] = base + (i < remainder ? 1 : 0);
    });
    return shares;
  }
  /* Validate a custom shares map against an amount. Shares may be
     zero (included but owes nothing) but never negative, never
     fractional, and must sum to the amount to the paise. */
  function validateShares(shares, amountPaise) {
    if (!isObj(shares)) return fail('Enter how much each person owes.');
    var keys = Object.keys(shares);
    if (!keys.length) return fail('Pick at least one person to split with.');
    if (keys.length > MAX_PARTICIPANTS) {
      return fail('Too many people on one expense (max ' + MAX_PARTICIPANTS + ').');
    }
    var clean = {}, sum = 0;
    for (var i = 0; i < keys.length; i++) {
      var uid = keys[i];
      if (!SAFE_KEY.test(uid)) return fail('One of the people could not be identified.');
      var v = shares[uid];
      if (typeof v !== 'number' || !isFinite(v) || Math.round(v) !== v ||
          v < 0 || v > MAX_AMOUNT_PAISE) {
        return fail('Each share must be a whole amount of paise, zero or more.');
      }
      clean[uid] = v;
      sum += v;
    }
    if (sum !== amountPaise) {
      return fail('Shares add up to ' + formatMoney(sum) + ' but the expense is ' +
        formatMoney(amountPaise) + ' — they must match exactly.');
    }
    return { ok: true, shares: clean };
  }

  /* ---------------- sanitising untrusted data ----------------
     Message fields come from other phones (and, via backups, from
     files). Everything rendered or written back passes through
     here first: bounded lengths, safe map keys, integer money, and
     shares that sum exactly — an entry that fails is dropped, not
     repaired, because inventing numbers would corrupt balances. */

  function sanitizeHistory(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (h) {
      if (!isObj(h) || HISTORY_ACTIONS.indexOf(h.action) === -1) return;
      out.push({
        byUid: cleanUid(h.byUid),
        byName: cleanText(h.byName, MAX_NAME),
        at: cleanTs(h.at),
        action: h.action,
        summary: cleanText(h.summary, MAX_SUMMARY)
      });
    });
    return out.slice(-MAX_HISTORY);
  }
  function sanitizeEntry(raw, id) {
    if (!isObj(raw) || !SAFE_KEY.test(id)) return null;
    if (raw.kind !== 'expense' && raw.kind !== 'settlement') return null;
    var amount = raw.amountPaise;
    if (typeof amount !== 'number' || !isFinite(amount) ||
        Math.round(amount) !== amount || amount <= 0 || amount > MAX_AMOUNT_PAISE) {
      return null;
    }
    var paidByUid = cleanUid(raw.paidByUid);
    if (!paidByUid) return null;
    var checked = validateShares(raw.shares, amount);
    if (!checked.ok) return null;
    if (raw.kind === 'settlement' && Object.keys(checked.shares).length !== 1) return null;
    var createdAt = cleanTs(raw.createdAt);
    return {
      kind: raw.kind,
      amountPaise: amount,
      paidByUid: paidByUid,
      paidByName: cleanText(raw.paidByName, MAX_NAME),
      shares: checked.shares,
      note: cleanText(raw.note, MAX_NOTE),
      category: cleanText(raw.category, MAX_CATEGORY) ||
        (raw.kind === 'settlement' ? 'Settlement' : 'Other'),
      date: validDateStr(raw.date),
      createdByUid: cleanUid(raw.createdByUid),
      createdByName: cleanText(raw.createdByName, MAX_NAME),
      createdAt: createdAt,
      editedByUid: cleanUid(raw.editedByUid),
      editedByName: cleanText(raw.editedByName, MAX_NAME),
      editedAt: cleanTs(raw.editedAt),
      deleted: !!raw.deleted,
      deletedByUid: cleanUid(raw.deletedByUid),
      deletedByName: cleanText(raw.deletedByName, MAX_NAME),
      deletedAt: cleanTs(raw.deletedAt),
      updatedAt: cleanTs(raw.updatedAt) || createdAt,
      history: sanitizeHistory(raw.history)
    };
  }
  function sanitizeExpenseSplit(raw) {
    if (!isObj(raw)) return null;
    var title = cleanText(raw.title, MAX_TITLE);
    if (!title) return null;
    var entries = {}, count = 0;
    if (isObj(raw.entries)) {
      Object.keys(raw.entries).sort().forEach(function (id) {
        if (count >= MAX_ENTRIES) return;
        var entry = sanitizeEntry(raw.entries[id], id);
        if (entry) { entries[id] = entry; count++; }
      });
    }
    var names = {};
    if (isObj(raw.names)) {
      Object.keys(raw.names).sort().slice(0, 256).forEach(function (uid) {
        if (!SAFE_KEY.test(uid)) return;
        var name = cleanText(raw.names[uid], MAX_NAME);
        if (name) names[uid] = name;
      });
    }
    return {
      v: DATA_VERSION,
      title: title,
      currency: CURRENCY_CODES.indexOf(raw.currency) !== -1 ? raw.currency : 'INR',
      entries: entries,
      names: names,
      createdByUid: cleanUid(raw.createdByUid),
      createdByName: cleanText(raw.createdByName, MAX_NAME),
      createdAt: cleanTs(raw.createdAt),
      updatedAt: cleanTs(raw.updatedAt),
      updatedByUid: cleanUid(raw.updatedByUid),
      updatedByName: cleanText(raw.updatedByName, MAX_NAME)
    };
  }

  /* ---------------- pure operations ----------------
     Every operation takes sanitised data + options and returns
     { ok, data, patch } where `data` is the NEW full value (for
     the optimistic local render) and `patch` is the dotted-path
     update for Firestore (only the entries/names that changed).
     Inputs are never mutated. Permission checks live in the UI
     layer; these enforce data rules (caps, exact shares, …). */

  function visibleEntries(data) {
    if (!data || !isObj(data.entries)) return [];
    return Object.keys(data.entries)
      .map(function (id) { var e = clone(data.entries[id]); e.id = id; return e; })
      .filter(function (e) { return !e.deleted; })
      .sort(function (a, b) {
        return ((b.date || '') < (a.date || '') ? -1 : (b.date || '') > (a.date || '') ? 1 : 0) ||
          (b.createdAt - a.createdAt) ||
          (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
      });
  }
  function totals(data) {
    var t = { totalPaise: 0, settledPaise: 0, expenseCount: 0, settlementCount: 0 };
    visibleEntries(data).forEach(function (e) {
      if (e.kind === 'expense') { t.totalPaise += e.amountPaise; t.expenseCount++; }
      else { t.settledPaise += e.amountPaise; t.settlementCount++; }
    });
    return t;
  }
  function stampUpdated(data, actor, now, patch) {
    data.updatedAt = now;
    data.updatedByUid = actor.uid;
    data.updatedByName = actor.name;
    patch[FIELD + '.updatedAt'] = now;
    patch[FIELD + '.updatedByUid'] = actor.uid;
    patch[FIELD + '.updatedByName'] = actor.name;
  }
  /* Record display names for everyone an entry touches, so balances
     can name people who only ever appear inside shares. Written as
     one dotted path per uid, so concurrent adds cannot clobber
     each other's names. */
  function stampNames(data, patch, people) {
    (people || []).forEach(function (p) {
      if (p && p.uid && p.name && data.names[p.uid] !== p.name) {
        data.names[p.uid] = p.name;
        patch[FIELD + '.names.' + p.uid] = p.name;
      }
    });
  }
  function pushHistory(entry, actor, now, action, summary) {
    entry.history = (entry.history || []).concat([{
      byUid: actor.uid, byName: actor.name, at: now,
      action: action, summary: cleanText(summary, MAX_SUMMARY)
    }]).slice(-MAX_HISTORY);
  }
  function entrySummary(entry, currency) {
    var money = formatMoney(entry.amountPaise, currency);
    if (entry.kind === 'settlement') {
      var toUid = Object.keys(entry.shares)[0];
      return money + ' paid back' + (entry.note ? ' — ' + entry.note : '') +
        ' (to ' + toUid + ')';
    }
    return money + (entry.note ? ' — ' + entry.note : '') +
      ' (' + entry.category + ', split ' +
      Object.keys(entry.shares).length + ' ways)';
  }
  function checkAmount(amountPaise) {
    var amount = amountPaise;
    if (typeof amount !== 'number' || !isFinite(amount) ||
        Math.round(amount) !== amount || amount <= 0) {
      return fail('Enter an amount above zero.');
    }
    if (amount > MAX_AMOUNT_PAISE) {
      return fail('That amount is too large for one expense (max ' +
        formatMoney(MAX_AMOUNT_PAISE) + ').');
    }
    return { ok: true, amountPaise: amount };
  }
  function checkRoom(data) {
    if (Object.keys(data.entries).length >= MAX_ENTRIES) {
      return fail('This splitter is full (' + MAX_ENTRIES +
        ' entries). Start a new splitter for more.');
    }
    return null;
  }
  function freshId(data, opts, now) {
    var id = opts.id ? String(opts.id) : '';
    if (!SAFE_KEY.test(id) || data.entries[id]) id = newEntryId(now);
    while (data.entries[id]) id = newEntryId(now);
    return id;
  }
  /* opts: { title, currency, actor, now } */
  function createExpenseSplit(opts) {
    opts = opts || {};
    var actor = actorOf(opts.actor);
    var now = cleanTs(opts.now) || Date.now();
    var title = cleanText(opts.title, MAX_TITLE);
    if (!title) return fail('Give the splitter a name first.');
    var currency = CURRENCY_CODES.indexOf(opts.currency) !== -1 ? opts.currency : 'INR';
    var names = {};
    names[actor.uid] = actor.name;
    return done({
      v: DATA_VERSION, title: title, currency: currency,
      entries: {}, names: names,
      createdByUid: actor.uid, createdByName: actor.name, createdAt: now,
      updatedAt: now, updatedByUid: actor.uid, updatedByName: actor.name
    }, {});
  }
  function expenseSummaryText(data) {
    return '🧾 ' + data.title + ' — expense split (' + data.currency + ')';
  }
  /* Shared validation for add/edit expense fields. `base` is the
     existing entry on edit (fields not supplied keep its values),
     or null on add. Returns { ok, fields, people } or a failure. */
  function expenseFields(data, opts, base, now) {
    var amountRaw = opts.amountPaise != null ? opts.amountPaise
      : (base ? base.amountPaise : null);
    var amountCheck = checkAmount(amountRaw);
    if (!amountCheck.ok) return amountCheck;
    var amount = amountCheck.amountPaise;

    var paidBy = opts.paidBy != null ? personOf(opts.paidBy)
      : (opts.paidByUid != null
        ? { uid: cleanUid(opts.paidByUid), name: cleanText(opts.paidByName, MAX_NAME) }
        : (base ? { uid: base.paidByUid, name: base.paidByName } : { uid: '', name: '' }));
    if (!paidBy.uid) return fail('Pick who paid.');

    /* Participants may be [uid] or [{uid,name}]; names also arrive
       via opts.participantNames {uid:name}. */
    var people = [paidBy];
    var participantUids = null;
    if (Array.isArray(opts.participants)) {
      participantUids = [];
      var seen = {};
      opts.participants.forEach(function (p) {
        var person = personOf(p);
        if (person.uid && !seen[person.uid]) {
          seen[person.uid] = true;
          participantUids.push(person.uid);
          if (person.name) people.push(person);
        }
      });
    }
    if (isObj(opts.participantNames)) {
      Object.keys(opts.participantNames).forEach(function (uid) {
        var name = cleanText(opts.participantNames[uid], MAX_NAME);
        if (SAFE_KEY.test(uid) && name) people.push({ uid: uid, name: name });
      });
    }

    var shares;
    if (opts.shares != null) {
      var checked = validateShares(opts.shares, amount);
      if (!checked.ok) return checked;
      shares = checked.shares;
    } else if (participantUids) {
      if (!participantUids.length) return fail('Pick at least one person to split with.');
      if (participantUids.length > MAX_PARTICIPANTS) {
        return fail('Too many people on one expense (max ' + MAX_PARTICIPANTS + ').');
      }
      shares = equalShares(amount, participantUids);
    } else if (base && amount === base.amountPaise) {
      shares = clone(base.shares);
    } else if (base) {
      /* Amount changed but nobody re-picked people: re-split
         equally among the existing share holders. */
      shares = equalShares(amount, Object.keys(base.shares));
    } else {
      return fail('Pick at least one person to split with.');
    }

    var date = opts.date != null ? validDateStr(opts.date)
      : (base ? base.date : todayStr(now));
    if (opts.date != null && opts.date !== '' && !date) {
      return fail('Pick a valid date.');
    }
    return {
      ok: true,
      people: people,
      fields: {
        amountPaise: amount,
        paidByUid: paidBy.uid,
        paidByName: paidBy.name || (data.names[paidBy.uid] || ''),
        shares: shares,
        note: opts.note != null ? cleanText(opts.note, MAX_NOTE)
          : (base ? base.note : ''),
        category: cleanText(opts.category != null ? opts.category
          : (base ? base.category : 'Other'), MAX_CATEGORY) || 'Other',
        date: date || todayStr(now)
      }
    };
  }
  /* opts: { amountPaise, paidBy:{uid,name}|paidByUid/Name,
     participants:[uid|{uid,name}], shares?, participantNames?,
     note, category, date, actor, now, id? } */
  function addExpense(data, opts) {
    opts = opts || {};
    if (!data) return fail('This splitter could not be read.');
    var actor = actorOf(opts.actor);
    var now = cleanTs(opts.now) || Date.now();
    var full = checkRoom(data);
    if (full) return full;
    var checked = expenseFields(data, opts, null, now);
    if (!checked.ok) return checked;
    var next = clone(data);
    var id = freshId(next, opts, now);
    var entry = checked.fields;
    entry.kind = 'expense';
    entry.createdByUid = actor.uid;
    entry.createdByName = actor.name;
    entry.createdAt = now;
    entry.editedByUid = ''; entry.editedByName = ''; entry.editedAt = 0;
    entry.deleted = false;
    entry.deletedByUid = ''; entry.deletedByName = ''; entry.deletedAt = 0;
    entry.updatedAt = now;
    entry.history = [];
    pushHistory(entry, actor, now, 'added',
      'Added ' + entrySummary(entry, data.currency));
    next.entries[id] = entry;
    var patch = {};
    patch[FIELD + '.entries.' + id] = clone(entry);
    stampNames(next, patch, checked.people.concat([actor]));
    stampUpdated(next, actor, now, patch);
    var res = done(next, patch);
    res.entryId = id;
    return res;
  }
  /* changes: any of amountPaise, paidBy/paidByUid, participants,
     shares, note, category, date. Settlements are not edited —
     delete the settlement and record a new one, so the payback
     history stays truthful. */
  function editExpense(data, entryId, changes, actorRaw, nowRaw) {
    changes = changes || {};
    if (!data || !isObj(data.entries) || !data.entries[entryId] ||
        data.entries[entryId].deleted) {
      return fail('That expense is no longer here.');
    }
    var base = data.entries[entryId];
    if (base.kind !== 'expense') {
      return fail('Settlements cannot be edited — delete it and record a new one.');
    }
    var actor = actorOf(actorRaw || changes.actor);
    var now = cleanTs(nowRaw || changes.now) || Date.now();
    var checked = expenseFields(data, changes, base, now);
    if (!checked.ok) return checked;
    var next = clone(data);
    var entry = next.entries[entryId];
    var before = entrySummary(entry, data.currency);
    Object.keys(checked.fields).forEach(function (k) { entry[k] = checked.fields[k]; });
    entry.editedByUid = actor.uid;
    entry.editedByName = actor.name;
    entry.editedAt = now;
    entry.updatedAt = now;
    pushHistory(entry, actor, now, 'edited',
      'Edited: ' + before + ' → ' + entrySummary(entry, data.currency));
    var patch = {};
    patch[FIELD + '.entries.' + entryId] = clone(entry);
    stampNames(next, patch, checked.people.concat([actor]));
    stampUpdated(next, actor, now, patch);
    var res = done(next, patch);
    res.entryId = entryId;
    return res;
  }
  /* Tombstone delete for either kind (deleting a settlement is how
     a mistaken "Mark settled" is undone). The entry, with its
     history, stays in the map so a racing edit cannot resurrect
     it; balances simply stop counting it. */
  function deleteExpense(data, entryId, actorRaw, nowRaw) {
    if (!data || !isObj(data.entries) || !data.entries[entryId] ||
        data.entries[entryId].deleted) {
      return fail('That entry is no longer here.');
    }
    var actor = actorOf(actorRaw);
    var now = cleanTs(nowRaw) || Date.now();
    var next = clone(data);
    var entry = next.entries[entryId];
    entry.deleted = true;
    entry.deletedByUid = actor.uid;
    entry.deletedByName = actor.name;
    entry.deletedAt = now;
    entry.updatedAt = now;
    pushHistory(entry, actor, now, 'deleted',
      'Deleted ' + entrySummary(entry, data.currency));
    var patch = {};
    patch[FIELD + '.entries.' + entryId] = clone(entry);
    stampNames(next, patch, [actor]);
    stampUpdated(next, actor, now, patch);
    var res = done(next, patch);
    res.entryId = entryId;
    return res;
  }
  /* opts: { from:{uid,name}|fromUid/fromName, to:{uid,name}|toUid/
     toName, amountPaise, note, date, actor, now, id? }
     Records that `from` paid `to` back OUTSIDE Ksri. */
  function addSettlement(data, opts) {
    opts = opts || {};
    if (!data) return fail('This splitter could not be read.');
    var actor = actorOf(opts.actor);
    var now = cleanTs(opts.now) || Date.now();
    var full = checkRoom(data);
    if (full) return full;
    var amountCheck = checkAmount(opts.amountPaise);
    if (!amountCheck.ok) return amountCheck;
    var from = opts.from != null ? personOf(opts.from)
      : { uid: cleanUid(opts.fromUid), name: cleanText(opts.fromName, MAX_NAME) };
    var to = opts.to != null ? personOf(opts.to)
      : { uid: cleanUid(opts.toUid), name: cleanText(opts.toName, MAX_NAME) };
    if (!from.uid || !to.uid) return fail('Pick who paid whom.');
    if (from.uid === to.uid) return fail('A person cannot settle with themselves.');
    var date = opts.date != null ? validDateStr(opts.date) : todayStr(now);
    if (opts.date != null && opts.date !== '' && !date) return fail('Pick a valid date.');
    var shares = {};
    shares[to.uid] = amountCheck.amountPaise;
    var next = clone(data);
    var id = freshId(next, opts, now);
    var entry = {
      kind: 'settlement',
      amountPaise: amountCheck.amountPaise,
      paidByUid: from.uid,
      paidByName: from.name || (data.names[from.uid] || ''),
      shares: shares,
      note: cleanText(opts.note, MAX_NOTE),
      category: 'Settlement',
      date: date || todayStr(now),
      createdByUid: actor.uid,
      createdByName: actor.name,
      createdAt: now,
      editedByUid: '', editedByName: '', editedAt: 0,
      deleted: false,
      deletedByUid: '', deletedByName: '', deletedAt: 0,
      updatedAt: now,
      history: []
    };
    pushHistory(entry, actor, now, 'settlement',
      'Recorded settlement of ' + formatMoney(entry.amountPaise, data.currency) +
      ' from ' + (entry.paidByName || from.uid) + ' to ' +
      (to.name || data.names[to.uid] || to.uid));
    next.entries[id] = entry;
    var patch = {};
    patch[FIELD + '.entries.' + id] = clone(entry);
    stampNames(next, patch, [from, to, actor]);
    stampUpdated(next, actor, now, patch);
    var res = done(next, patch);
    res.entryId = id;
    return res;
  }

  /* ---------------- balances & settle-up ---------------- */

  function nameFor(data, uid, lookup) {
    if (lookup) {
      var looked = typeof lookup === 'function' ? lookup(uid) : lookup[uid];
      if (looked) return cleanText(looked, MAX_NAME);
    }
    return (data && data.names && data.names[uid]) || 'Ksri user';
  }
  /* Net per person over all live entries: paid − owed. Positive =
     the group owes them; negative = they owe the group. Everyone
     who appears in any entry is listed (even at zero, so "all
     settled" is visible). Sorted biggest creditor first, then
     name, then uid — deterministic on every phone. The nets
     always sum to exactly 0 because every entry's shares sum to
     its amount. `nameLookup` may be a function(uid) or a map. */
  function balances(data, nameLookup) {
    var net = {}, seen = {};
    visibleEntries(data).forEach(function (e) {
      seen[e.paidByUid] = true;
      net[e.paidByUid] = (net[e.paidByUid] || 0) + e.amountPaise;
      Object.keys(e.shares).forEach(function (uid) {
        seen[uid] = true;
        net[uid] = (net[uid] || 0) - e.shares[uid];
      });
    });
    return Object.keys(seen).map(function (uid) {
      return { uid: uid, name: nameFor(data, uid, nameLookup), netPaise: net[uid] || 0 };
    }).sort(function (a, b) {
      return (b.netPaise - a.netPaise) ||
        (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) ||
        (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
    });
  }
  /* Greedy minimised settle-up: repeatedly match the largest
     debtor with the largest creditor for min(|debt|, credit).
     Each transaction zeroes at least one person, so n people with
     non-zero balances need at most n−1 payments. Ties break by
     uid, so every phone suggests the same payments. */
  function settleUp(data, nameLookup) {
    var debtors = [], creditors = [];
    balances(data, nameLookup).forEach(function (b) {
      if (b.netPaise < 0) debtors.push({ uid: b.uid, name: b.name, left: -b.netPaise });
      else if (b.netPaise > 0) creditors.push({ uid: b.uid, name: b.name, left: b.netPaise });
    });
    var byAmount = function (a, b) {
      return (b.left - a.left) || (a.uid < b.uid ? -1 : a.uid > b.uid ? 1 : 0);
    };
    var out = [];
    while (debtors.length && creditors.length) {
      debtors.sort(byAmount);
      creditors.sort(byAmount);
      var d = debtors[0], c = creditors[0];
      var amount = Math.min(d.left, c.left);
      out.push({
        fromUid: d.uid, fromName: d.name,
        toUid: c.uid, toName: c.name,
        amountPaise: amount
      });
      d.left -= amount;
      c.left -= amount;
      if (!d.left) debtors.shift();
      if (!c.left) creditors.shift();
    }
    return out;
  }
  /* Merge two copies (stale local vs listener's latest): per entry
     the newer updatedAt wins; a tombstone wins ties so deletes
     cannot resurrect. Names union, newer copy winning conflicts.
     The dotted-path writes make this a safety net, not the main
     sync path. */
  function mergeExpenseSplit(a, b) {
    var left = sanitizeExpenseSplit(a), right = sanitizeExpenseSplit(b);
    if (!left) return right;
    if (!right) return left;
    var newer = right.updatedAt >= left.updatedAt ? right : left;
    var merged = clone(newer);
    merged.entries = {};
    var ids = {};
    Object.keys(left.entries).forEach(function (id) { ids[id] = true; });
    Object.keys(right.entries).forEach(function (id) { ids[id] = true; });
    Object.keys(ids).forEach(function (id) {
      var x = left.entries[id], y = right.entries[id];
      if (!x) { merged.entries[id] = clone(y); return; }
      if (!y) { merged.entries[id] = clone(x); return; }
      if (y.updatedAt > x.updatedAt) merged.entries[id] = clone(y);
      else if (x.updatedAt > y.updatedAt) merged.entries[id] = clone(x);
      else merged.entries[id] = clone(x.deleted ? x : (y.deleted ? y : x));
    });
    merged.names = clone(left.names);
    Object.keys(right.names).forEach(function (uid) {
      if (newer === right || !merged.names[uid]) merged.names[uid] = right.names[uid];
    });
    return merged;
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
  function chatById(chatId) {
    var getChat = appFn('getChat');
    return getChat ? (getChat(chatId) || null) : null;
  }
  function currentChat() {
    if (!global) return null;
    return chatById(global.currentChatId);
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

  /* Who is in this chat, as [{uid,name}] with me first. Real group:
     chat.participants uids, names from the app's groupPeerName /
     realUserCache. Real DM: me + chat.otherUid. Local chats (Notes
     to Self, demo): me, plus demo member names slugged to safe
     local uids so the splitter still works offline in demo data. */
  function membersOf(chat) {
    var me = myActor();
    var out = [{ uid: me.uid, name: me.name }];
    var seen = {};
    seen[me.uid] = true;
    function add(uid, name) {
      uid = cleanUid(uid);
      if (!uid || seen[uid]) return;
      seen[uid] = true;
      out.push({ uid: uid, name: cleanText(name, MAX_NAME) || 'Ksri user' });
    }
    if (!chat) return out;
    var groupPeerName = appFn('groupPeerName');
    function liveName(uid) {
      if (groupPeerName) {
        try {
          var n = groupPeerName(uid);
          /* groupPeerName falls back to a truncated uid; prefer a
             stored snapshot over showing raw uid fragments. */
          if (n && n !== uid && uid.indexOf(n) !== 0) return n;
        } catch (e) { /* fall through */ }
      }
      var cache = global && global.realUserCache;
      var p = cache && cache[uid];
      if (p && p.displayName) return p.displayName;
      return '';
    }
    if (chat.real && chat.isGroup && Array.isArray(chat.participants)) {
      chat.participants.forEach(function (uid) { add(uid, liveName(uid)); });
    } else if (chat.real && chat.otherUid) {
      add(chat.otherUid, liveName(chat.otherUid) || chat.name);
    } else if (Array.isArray(chat.members)) {
      chat.members.forEach(function (name) {
        if (!name || name === 'You') return;
        var slug = 'local_' + String(name).toLowerCase()
          .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
        add(slug, name);
      });
    } else if (!chat.isNotes && chat.name) {
      var slug2 = 'local_' + String(chat.name).toLowerCase()
        .replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
      add(slug2, chat.name);
    }
    return out;
  }
  /* Live names win over snapshots for people still in the chat;
     snapshots keep naming people who left the group. */
  function nameLookupFor(chat, data) {
    var live = {};
    membersOf(chat).forEach(function (m) { live[m.uid] = m.name; });
    return function (uid) {
      return live[uid] || (data && data.names && data.names[uid]) || '';
    };
  }
  function displayName(uid, name, me) {
    if (uid && me && uid === me.uid) return 'You';
    return name || 'Ksri user';
  }

  /* Permissions in one place. Viewing is open to anyone who can
     see the chat (including only-admins members and restored
     read-only copies). Every write — create, add, edit, delete,
     settle — is a send and goes through guardCanSend. */
  function permissions(chat, m) {
    var me = myActor();
    var restored = !!(chat && chat.restored);
    var sendBlockedReason = appFn('sendBlockedReason');
    var sendReason = (!restored && sendBlockedReason && chat)
      ? sendBlockedReason(chat) : null;
    var isGroupAdmin = appFn('isGroupAdmin');
    var admin = !!(chat && chat.isGroup && isGroupAdmin && isGroupAdmin(chat));
    return {
      me: me,
      restored: restored,
      admin: admin,
      onlyAdminsBlock: !!(chat && chat.real && chat.isGroup &&
        chat.onlyAdminsCanMessage && !admin),
      sendReason: sendReason,
      canView: true,
      canWrite: !restored && !sendReason
    };
  }
  function guardWrite(chat) {
    var restoredChatGuard = appFn('restoredChatGuard');
    if (restoredChatGuard && restoredChatGuard(chat)) return false;
    var guardCanSend = appFn('guardCanSend');
    if (guardCanSend && !guardCanSend(chat)) return false;
    return true;
  }

  /* Apply a pure-operation result: optimistic local render first,
     then the dotted-path Firestore update. Offline, Firestore
     persistence queues the write — the toast says it will sync,
     never that it has. If the server later refuses (rules,
     membership), the optimistic change is undone on this phone
     (only if nothing newer has replaced it) and said plainly. */
  function commit(chat, m, result, successToast) {
    if (!result || !result.ok) {
      toastErr((result && result.error) || 'That change could not be made.');
      return false;
    }
    var before = m[FIELD];
    m[FIELD] = result.data;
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
            if (JSON.stringify(m[FIELD]) === optimisticJson) {
              m[FIELD] = before;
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
        m[FIELD] = before;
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

  /* Post a new splitter message. Real chats go to Firestore (the
     live listener echoes the card back); local chats (Notes to
     Self) push a local message exactly like a local poll. */
  function postMessage(chat, data) {
    if (isRealChat(chat)) {
      var extra = { type: TYPE };
      extra[FIELD] = data;
      return global.KsriFirebase.sendChatMessage(chat.id, expenseSummaryText(data), extra)
        .then(function (id) { return typeof id === 'string' ? id : null; });
    }
    var msgFn = appFn('msg');
    var pushMessage = appFn('pushMessage');
    if (!msgFn || !pushMessage) return Promise.reject(new Error('not ready'));
    var extraLocal = { type: TYPE, ticks: 1 };
    extraLocal[FIELD] = data;
    var m = msgFn('me', expenseSummaryText(data), 0, extraLocal);
    pushMessage(chat, m);
    saveApp();
    renderAppMessages();
    renderAppChats();
    return Promise.resolve(m.id);
  }
  function postError(chat, err) {
    var isPermissionDenied = appFn('isPermissionDenied');
    var plainError = appFn('plainError');
    if (isPermissionDenied && isPermissionDenied(err) && chat && !chat.isGroup) {
      toastErr('Splitter not posted — this person may have blocked you.');
    } else if (isPermissionDenied && isPermissionDenied(err) && chat && chat.isGroup) {
      toastErr('Splitter not posted — only admins can send messages in this group.');
    } else {
      toastErr('Could not post the splitter' +
        (plainError ? ': ' + plainError(err) : '.'));
    }
  }
  function context(chatId, msgId) {
    var chat = chatId ? chatById(chatId) : currentChat();
    if (!chat) return null;
    var m = findMessage(chat, msgId);
    if (!m || m.type !== TYPE) return null;
    var data = sanitizeExpenseSplit(m[FIELD]);
    if (!data) { toastErr('This splitter could not be read — update Ksri to use it.'); return null; }
    return { chat: chat, m: m, data: data };
  }

  /* ---------------- rendering: chat card + preview ----------------
     expenseMessageHtml(chat, m) is the hook app.js calls from
     messageHtml; it returns null for other message types. All
     user text is escaped; ids in onclick are attribute-escaped.
     Reuses the gl-* card classes from group lists. */

  function myBalanceLine(data, chat, me) {
    var mine = balances(data, nameLookupFor(chat, data))
      .filter(function (b) { return b.uid === me.uid; })[0];
    if (!mine || !mine.netPaise) return 'You are all settled up';
    return mine.netPaise > 0
      ? 'You are owed ' + formatMoney(mine.netPaise, data.currency)
      : 'You owe ' + formatMoney(-mine.netPaise, data.currency);
  }
  function expenseMessageHtml(chat, m) {
    if (!m || m.deleted || m.type !== TYPE) return null;
    var data = sanitizeExpenseSplit(m[FIELD]);
    if (!data) {
      return '<b>' + escHtml(m.text || 'Expense split') + '</b>' +
        '<div class="tiny muted">Update Ksri to use this expense split together.</div>';
    }
    var p = permissions(chat, m);
    var t = totals(data);
    var suggestions = settleUp(data, nameLookupFor(chat, data));
    var cid = attrId(chat && chat.id), mid = attrId(m.id);
    var html = '<div class="gl-card">';
    html += '<div class="gl-head"><b>' + icon('chart') + ' ' + escHtml(data.title) + '</b>' +
      '<span class="gl-chip">' + escHtml(data.currency) + '</span></div>';
    html += '<div class="tiny muted">Expense split · tracking only, no payments in Ksri' +
      (data.createdByName
        ? ' · started by ' + escHtml(displayName(data.createdByUid, data.createdByName, p.me))
        : '') + '</div>';
    html += '<div style="margin-top:6px"><b>' +
      escHtml(formatMoney(t.totalPaise, data.currency)) + '</b> spent · ' +
      t.expenseCount + ' expense' + (t.expenseCount === 1 ? '' : 's') +
      (t.settlementCount ? ' · ' + t.settlementCount + ' settlement' +
        (t.settlementCount === 1 ? '' : 's') : '') + '</div>';
    html += '<div>' + escHtml(myBalanceLine(data, chat, p.me)) + '</div>';
    if (suggestions.length) {
      var s = suggestions[0];
      html += '<div class="tiny muted">Next settle-up: ' +
        escHtml(displayName(s.fromUid, s.fromName, p.me)) + ' pays ' +
        escHtml(displayName(s.toUid, s.toName, p.me)) + ' ' +
        escHtml(formatMoney(s.amountPaise, data.currency)) +
        (suggestions.length > 1
          ? ' (+' + (suggestions.length - 1) + ' more)' : '') + '</div>';
    }
    html += '<div class="gl-event-actions">' +
      '<button class="btn-link gl-action" onclick="event.stopPropagation();openExpenseSplit(\'' +
      cid + '\',\'' + mid + '\')">' + icon('users') + ' View balances</button>' +
      (p.canWrite
        ? '<button class="btn-link gl-action" onclick="event.stopPropagation();addExpensePrompt(\'' +
          cid + '\',\'' + mid + '\')">' + icon('plus') + ' Add expense</button>'
        : '') +
      '</div>';
    if (p.onlyAdminsBlock) {
      html += '<div class="tiny muted">Only admins can add expenses in this group — everyone can view balances.</div>';
    } else if (p.sendReason) {
      html += '<div class="tiny muted">' + escHtml(p.sendReason) + '</div>';
    }
    html += '</div>';
    return html;
  }
  /* Chat-list preview line (app.js hook in chatRow). */
  function expensePreview(m) {
    if (!m || m.type !== TYPE) return null;
    var data = sanitizeExpenseSplit(m[FIELD]);
    if (!data) return escHtml(m.text || 'Expense split');
    var t = totals(data);
    return icon('chart') + ' ' + escHtml(data.title) + ' · ' +
      escHtml(formatMoney(t.totalPaise, data.currency)) + ' spent';
  }

  /* ---------------- creator ---------------- */

  function onlyAdminsNote(chat) {
    if (chat && chat.real && chat.isGroup && chat.onlyAdminsCanMessage) {
      return '<p class="muted small">' + icon('shield') +
        ' Only admins can send messages in this group, so only admins can start a splitter ' +
        'or add expenses. Everyone can view balances.</p>';
    }
    return '';
  }
  function openExpenseSplitCreator(chatId) {
    var chat = chatId ? chatById(chatId) : currentChat();
    if (!chat) return;
    if (!guardWrite(chat)) return;
    var options = CURRENCY_CODES.map(function (code) {
      return '<option value="' + code + '"' + (code === 'INR' ? ' selected' : '') + '>' +
        escHtml(CURRENCIES[code].label) + '</option>';
    }).join('');
    openAppModal('<h3>' + icon('chart') + ' New expense split</h3>' +
      '<p class="muted small">Track shared expenses with everyone in ' + escHtml(chat.name) +
      '. Ksri works out who owes whom — <b>tracking only: no money moves in Ksri</b>, ' +
      'you settle up outside the app and record it here.</p>' +
      onlyAdminsNote(chat) +
      '<label>Name</label><input id="ex-new-title" type="text" placeholder="e.g. Goa trip, Home expenses">' +
      '<label>Currency</label><select id="ex-new-currency">' + options + '</select>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveExpenseSplit(\'' + attrId(chat.id) +
      '\')">Post splitter</button></div>');
    setTimeout(function () { var i = el('ex-new-title'); if (i && i.focus) i.focus(); }, 50);
  }
  function saveExpenseSplit(chatId) {
    var chat = chatId ? chatById(chatId) : currentChat();
    if (!chat) return;
    if (!guardWrite(chat)) return;
    var result = createExpenseSplit({
      title: el('ex-new-title') ? el('ex-new-title').value : '',
      currency: el('ex-new-currency') ? el('ex-new-currency').value : 'INR',
      actor: myActor(), now: Date.now()
    });
    if (!result.ok) { toastMsg(result.error); return; }
    closeAppModal();
    postMessage(chat, result.data)
      .then(function () { renderAppChats(); toastMsg('Expense split posted 🧾'); })
      .catch(function (err) { postError(chat, err); });
  }

  /* ---------------- overview modal ---------------- */

  function balanceRowsHtml(ctx) {
    var p = permissions(ctx.chat, ctx.m);
    var list = balances(ctx.data, nameLookupFor(ctx.chat, ctx.data));
    if (!list.length) {
      return '<p class="muted small">No expenses yet — balances appear here as soon as someone adds one.</p>';
    }
    return list.map(function (b) {
      var label = !b.netPaise ? 'settled up'
        : b.netPaise > 0 ? 'is owed ' + formatMoney(b.netPaise, ctx.data.currency)
        : 'owes ' + formatMoney(-b.netPaise, ctx.data.currency);
      var color = !b.netPaise ? 'var(--muted)'
        : b.netPaise > 0 ? 'var(--green)' : 'var(--danger)';
      return '<div class="settings-row" style="padding-left:0;padding-right:0">' +
        '<div style="flex:1;min-width:0"><div class="lbl">' +
        escHtml(displayName(b.uid, b.name, p.me)) + '</div></div>' +
        '<div style="color:' + color + ';font-weight:600">' + escHtml(label) + '</div></div>';
    }).join('');
  }
  function settleRowsHtml(ctx) {
    var p = permissions(ctx.chat, ctx.m);
    var suggestions = settleUp(ctx.data, nameLookupFor(ctx.chat, ctx.data));
    if (!suggestions.length) {
      return totals(ctx.data).expenseCount
        ? '<p class="muted small">Everyone is settled up 🎉</p>' : '';
    }
    var cid = attrId(ctx.chat.id), mid = attrId(ctx.m.id);
    var html = '<h3 style="margin-top:12px">Settle up</h3>' +
      '<p class="muted small">Fewest payments to clear every balance. Pay outside Ksri ' +
      '(cash, UPI, bank — your choice), then tap Mark settled to record it here. ' +
      'Ksri itself never moves money.</p>';
    html += suggestions.map(function (s) {
      return '<div class="settings-row" style="padding-left:0;padding-right:0">' +
        '<div style="flex:1;min-width:0"><div class="lbl">' +
        escHtml(displayName(s.fromUid, s.fromName, p.me)) + ' pays ' +
        escHtml(displayName(s.toUid, s.toName, p.me)) + '</div>' +
        '<div class="val">' + escHtml(formatMoney(s.amountPaise, ctx.data.currency)) + '</div></div>' +
        (p.canWrite
          ? '<button class="btn-link" style="width:auto;margin:0" ' +
            'onclick="markExpenseSettled(\'' + cid + '\',\'' + mid + '\',\'' +
            attrId(s.fromUid) + '\',\'' + attrId(s.toUid) + '\',' + s.amountPaise +
            ')">Mark settled</button>'
          : '') +
        '</div>';
    }).join('');
    return html;
  }
  function entryRowsHtml(ctx) {
    var p = permissions(ctx.chat, ctx.m);
    var entries = visibleEntries(ctx.data);
    if (!entries.length) return '';
    var lookup = nameLookupFor(ctx.chat, ctx.data);
    var cid = attrId(ctx.chat.id), mid = attrId(ctx.m.id);
    var html = '<h3 style="margin-top:12px">Entries</h3>';
    html += entries.map(function (e) {
      var title, detail;
      if (e.kind === 'settlement') {
        var toUid = Object.keys(e.shares)[0];
        title = displayName(e.paidByUid, lookup(e.paidByUid) || e.paidByName, p.me) +
          ' paid ' + displayName(toUid, lookup(toUid), p.me) + ' back';
        detail = 'Settlement · ' + formatMoney(e.amountPaise, ctx.data.currency);
      } else {
        title = e.note || e.category;
        var splitNames = Object.keys(e.shares).sort().map(function (uid) {
          return displayName(uid, lookup(uid), p.me) + ' ' +
            formatMoney(e.shares[uid], ctx.data.currency);
        }).join(', ');
        detail = formatMoney(e.amountPaise, ctx.data.currency) + ' paid by ' +
          displayName(e.paidByUid, lookup(e.paidByUid) || e.paidByName, p.me) +
          ' · ' + e.category + ' · split: ' + splitNames;
      }
      var meta = (e.date ? fmtDateStr(e.date) : fmtWhen(e.createdAt)) +
        (e.createdByName ? ' · added by ' +
          displayName(e.createdByUid, e.createdByName, p.me) : '') +
        (e.editedAt ? ' · edited by ' +
          displayName(e.editedByUid, e.editedByName, p.me) + ' ' + fmtWhen(e.editedAt) : '') +
        (e.history.length > 1 ? ' · ' + e.history.length + ' changes recorded' : '');
      return '<div class="gl-item"><div class="gl-item-body">' +
        '<span class="gl-item-text"><b>' + escHtml(title) + '</b></span>' +
        '<span class="gl-item-meta">' + escHtml(detail) + '</span>' +
        '<span class="gl-item-meta">' + escHtml(meta) + '</span></div>' +
        (p.canWrite && e.kind === 'expense'
          ? '<button class="gl-icon-btn" title="Edit expense" ' +
            'onclick="editExpensePrompt(\'' + cid + '\',\'' + mid + '\',\'' +
            attrId(e.id) + '\')">' + icon('edit') + '</button>'
          : '') +
        (p.canWrite
          ? '<button class="gl-icon-btn" title="Delete entry" ' +
            'onclick="deleteExpensePrompt(\'' + cid + '\',\'' + mid + '\',\'' +
            attrId(e.id) + '\')">' + icon('trash') + '</button>'
          : '') +
        '</div>';
    }).join('');
    return html;
  }
  function openExpenseSplit(chatId, msgId) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    var p = permissions(ctx.chat, ctx.m);
    var t = totals(ctx.data);
    var cid = attrId(ctx.chat.id), mid = attrId(ctx.m.id);
    var html = '<h3>' + icon('chart') + ' ' + escHtml(ctx.data.title) + '</h3>' +
      '<p class="muted small">' + escHtml(formatMoney(t.totalPaise, ctx.data.currency)) +
      ' spent across ' + t.expenseCount + ' expense' + (t.expenseCount === 1 ? '' : 's') +
      ' · tracking only — Ksri never moves money.</p>' +
      onlyAdminsNote(ctx.chat) +
      (p.sendReason && !p.onlyAdminsBlock
        ? '<p class="muted small">' + escHtml(p.sendReason) + ' You can still view balances.</p>'
        : '') +
      '<h3 style="margin-top:10px">Balances</h3>' + balanceRowsHtml(ctx) +
      settleRowsHtml(ctx) +
      entryRowsHtml(ctx);
    if (p.canWrite) {
      html += '<button class="btn-primary" onclick="addExpensePrompt(\'' + cid +
        '\',\'' + mid + '\')">' + icon('plus') + ' Add expense</button>';
    }
    html += '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
    openAppModal(html);
  }

  /* ---------------- add / edit expense form ----------------
     One form for both. People come from membersOf(chat) merged
     with anyone already on the entry being edited (they may have
     left the group). Equal mode splits among ticked people;
     custom mode takes a typed share per ticked person and the
     pure layer refuses unless they sum exactly. */

  function formPeople(ctx, entry) {
    var people = membersOf(ctx.chat);
    var seen = {};
    people.forEach(function (person) { seen[person.uid] = true; });
    var lookup = nameLookupFor(ctx.chat, ctx.data);
    function add(uid) {
      if (uid && !seen[uid]) {
        seen[uid] = true;
        people.push({ uid: uid, name: lookup(uid) || 'Ksri user' });
      }
    }
    if (entry) {
      add(entry.paidByUid);
      Object.keys(entry.shares).forEach(add);
    }
    return people;
  }
  function expenseFormHtml(ctx, entry) {
    var p = permissions(ctx.chat, ctx.m);
    var people = formPeople(ctx, entry);
    var cid = attrId(ctx.chat.id), mid = attrId(ctx.m.id);
    var entryId = entry ? entry.id : '';
    var paidByUid = entry ? entry.paidByUid : p.me.uid;
    var amountValue = entry ? (entry.amountPaise / 100).toFixed(2).replace(/\.00$/, '') : '';
    var custom = false;
    if (entry) {
      var equal = equalShares(entry.amountPaise, Object.keys(entry.shares));
      custom = Object.keys(entry.shares).some(function (uid) {
        return equal[uid] !== entry.shares[uid];
      });
    }
    var paidOptions = people.map(function (person) {
      return '<option value="' + attrId(person.uid) + '"' +
        (person.uid === paidByUid ? ' selected' : '') + '>' +
        escHtml(displayName(person.uid, person.name, p.me)) + '</option>';
    }).join('');
    var categoryOptions = CATEGORIES.map(function (c) {
      var selected = entry ? entry.category === c : c === 'Food';
      return '<option value="' + escHtml(c) + '"' + (selected ? ' selected' : '') + '>' +
        escHtml(c) + '</option>';
    }).join('');
    var peopleRows = people.map(function (person) {
      var ticked = entry ? entry.shares[person.uid] != null : true;
      var shareValue = entry && entry.shares[person.uid] != null
        ? (entry.shares[person.uid] / 100).toFixed(2).replace(/\.00$/, '') : '';
      return '<div class="settings-row" style="padding-left:0;padding-right:0">' +
        '<label style="flex:1;min-width:0;display:flex;gap:8px;align-items:center;margin:0">' +
        '<input type="checkbox" class="ex-participant" value="' + attrId(person.uid) + '"' +
        (ticked ? ' checked' : '') +
        ' onchange="expenseParticipantToggled(\'' + attrId(person.uid) + '\')"> ' +
        escHtml(displayName(person.uid, person.name, p.me)) + '</label>' +
        '<input id="ex-share-' + attrId(person.uid) + '" class="ex-share" type="text" ' +
        'inputmode="decimal" placeholder="0" value="' + escHtml(shareValue) + '" ' +
        'style="width:110px;padding:8px 10px;' + (custom && ticked ? '' : 'display:none') + '">' +
        '</div>';
    }).join('');
    return '<h3>' + icon('chart') + ' ' + (entry ? 'Edit expense' : 'Add expense') +
      ' — ' + escHtml(ctx.data.title) + '</h3>' +
      '<p class="muted small">Tracking only: this records who paid and who owes — ' +
      'no money moves in Ksri.</p>' +
      '<label>Amount (' + escHtml(ctx.data.currency) + ')</label>' +
      '<input id="ex-amount" type="text" inputmode="decimal" placeholder="e.g. 1,200" value="' +
      escHtml(amountValue) + '">' +
      '<label>Paid by</label><select id="ex-paid-by">' + paidOptions + '</select>' +
      '<label>Split</label>' +
      '<div style="display:flex;gap:14px;flex-wrap:wrap">' +
      '<label style="margin:0"><input type="radio" name="ex-mode" value="equal"' +
      (custom ? '' : ' checked') + ' onchange="expenseFormModeChanged()"> Equally</label>' +
      '<label style="margin:0"><input type="radio" name="ex-mode" value="custom"' +
      (custom ? ' checked' : '') + ' onchange="expenseFormModeChanged()"> Custom shares</label>' +
      '</div>' +
      '<label>Split between</label>' + peopleRows +
      '<p class="muted small" id="ex-custom-note" style="' + (custom ? '' : 'display:none') +
      '">Type each person\'s share — they must add up to the full amount exactly.</p>' +
      '<label>Note (optional)</label>' +
      '<input id="ex-note" type="text" maxlength="' + MAX_NOTE +
      '" placeholder="e.g. Dinner at the dhaba" value="' +
      escHtml(entry ? entry.note : '') + '">' +
      '<label>Category</label><select id="ex-category">' + categoryOptions + '</select>' +
      '<label>Date</label><input id="ex-date" type="date" value="' +
      escHtml(entry && entry.date ? entry.date : todayStr(Date.now())) + '">' +
      '<div class="modal-actions">' +
      '<button class="btn-outline" onclick="openExpenseSplit(\'' + cid + '\',\'' + mid +
      '\')">Back</button>' +
      '<button class="btn-primary" onclick="saveExpenseEntry(\'' + cid + '\',\'' + mid +
      '\',\'' + attrId(entryId) + '\')">' + (entry ? 'Save changes' : 'Add expense') +
      '</button></div>';
  }
  function addExpensePrompt(chatId, msgId) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    if (!guardWrite(ctx.chat)) return;
    openAppModal(expenseFormHtml(ctx, null));
    setTimeout(function () { var i = el('ex-amount'); if (i && i.focus) i.focus(); }, 50);
  }
  function editExpensePrompt(chatId, msgId, entryId) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    if (!guardWrite(ctx.chat)) return;
    var entry = ctx.data.entries[entryId];
    if (!entry || entry.deleted || entry.kind !== 'expense') {
      toastErr('That expense is no longer here.');
      return;
    }
    var withId = clone(entry);
    withId.id = entryId;
    openAppModal(expenseFormHtml(ctx, withId));
  }
  function expenseFormModeChanged() {
    var custom = false;
    if (typeof document !== 'undefined' && document.querySelector) {
      var picked = document.querySelector('input[name="ex-mode"]:checked');
      custom = !!(picked && picked.value === 'custom');
    }
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      Array.prototype.forEach.call(
        document.querySelectorAll('.ex-participant'), function (box) {
          var input = el('ex-share-' + box.value);
          if (input) input.style.display = custom && box.checked ? '' : 'none';
        });
    }
    var note = el('ex-custom-note');
    if (note) note.style.display = custom ? '' : 'none';
  }
  function expenseParticipantToggled(uid) {
    var custom = false;
    if (typeof document !== 'undefined' && document.querySelector) {
      var picked = document.querySelector('input[name="ex-mode"]:checked');
      custom = !!(picked && picked.value === 'custom');
      var box = document.querySelector('.ex-participant[value="' + uid + '"]');
      var input = el('ex-share-' + uid);
      if (input) input.style.display = custom && box && box.checked ? '' : 'none';
    }
  }
  function saveExpenseEntry(chatId, msgId, entryId) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    if (!guardWrite(ctx.chat)) return;
    var amountPaise = parseAmountToPaise(el('ex-amount') ? el('ex-amount').value : '');
    if (amountPaise == null) {
      toastErr('Enter a valid amount, like 1200 or 1,200.50.');
      return;
    }
    var people = formPeople(ctx, entryId ? ctx.data.entries[entryId] : null);
    var nameOf = {};
    people.forEach(function (person) { nameOf[person.uid] = person.name; });
    var paidByUid = el('ex-paid-by') ? el('ex-paid-by').value : '';
    var ticked = [];
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      Array.prototype.forEach.call(
        document.querySelectorAll('.ex-participant:checked'), function (box) {
          ticked.push(box.value);
        });
    }
    if (!ticked.length) { toastErr('Tick at least one person to split with.'); return; }
    var custom = false;
    if (typeof document !== 'undefined' && document.querySelector) {
      var picked = document.querySelector('input[name="ex-mode"]:checked');
      custom = !!(picked && picked.value === 'custom');
    }
    var opts = {
      amountPaise: amountPaise,
      paidBy: { uid: paidByUid, name: nameOf[paidByUid] || '' },
      participants: ticked.map(function (uid) {
        return { uid: uid, name: nameOf[uid] || '' };
      }),
      note: el('ex-note') ? el('ex-note').value : '',
      category: el('ex-category') ? el('ex-category').value : 'Other',
      date: el('ex-date') ? el('ex-date').value : '',
      actor: myActor(), now: Date.now()
    };
    if (custom) {
      var shares = {}, bad = null;
      ticked.forEach(function (uid) {
        var input = el('ex-share-' + uid);
        var raw = input ? String(input.value || '').trim() : '';
        if (raw === '' || raw === '0') { shares[uid] = 0; return; }
        var paise = parseAmountToPaise(raw);
        if (paise == null) bad = nameOf[uid] || 'Someone';
        else shares[uid] = paise;
      });
      if (bad) {
        toastErr('Enter a valid share for ' + bad + ', like 300 or 300.50.');
        return;
      }
      opts.shares = shares;
    }
    var result = entryId
      ? editExpense(ctx.data, entryId, opts, opts.actor, opts.now)
      : addExpense(ctx.data, opts);
    if (!result.ok) { toastErr(result.error); return; }
    if (commit(ctx.chat, ctx.m, result,
        entryId ? 'Expense updated' : 'Expense added')) {
      openExpenseSplit(chatId, msgId);
    }
  }

  /* ---------------- settle / delete actions ---------------- */

  function markExpenseSettled(chatId, msgId, fromUid, toUid, amountPaise) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    if (!guardWrite(ctx.chat)) return;
    var p = permissions(ctx.chat, ctx.m);
    var lookup = nameLookupFor(ctx.chat, ctx.data);
    var fromName = lookup(fromUid) || '', toName = lookup(toUid) || '';
    var doSettle = function () {
      var fresh = context(chatId, msgId);
      if (!fresh) return;
      var result = addSettlement(fresh.data, {
        from: { uid: fromUid, name: fromName },
        to: { uid: toUid, name: toName },
        amountPaise: amountPaise,
        actor: myActor(), now: Date.now()
      });
      if (!result.ok) { toastErr(result.error); return; }
      if (commit(fresh.chat, fresh.m, result, 'Settlement recorded')) {
        openExpenseSplit(chatId, msgId);
      }
    };
    var confirmModal = appFn('confirmModal');
    if (confirmModal) {
      confirmModal('Record that ' + displayName(fromUid, fromName, p.me) + ' paid ' +
        displayName(toUid, toName, p.me) + ' ' +
        formatMoney(amountPaise, ctx.data.currency) + ' back? ' +
        'This only records it in Ksri — no money moves in the app.', doSettle);
    } else {
      doSettle();
    }
  }
  function deleteExpensePrompt(chatId, msgId, entryId) {
    var ctx = context(chatId, msgId);
    if (!ctx) return;
    if (!guardWrite(ctx.chat)) return;
    var entry = ctx.data.entries[entryId];
    if (!entry || entry.deleted) { toastErr('That entry is no longer here.'); return; }
    var what = entry.kind === 'settlement' ? 'this settlement' : 'this expense';
    var doDelete = function () {
      var fresh = context(chatId, msgId);
      if (!fresh) return;
      var result = deleteExpense(fresh.data, entryId, myActor(), Date.now());
      if (!result.ok) { toastErr(result.error); return; }
      if (commit(fresh.chat, fresh.m, result, 'Entry deleted')) {
        openExpenseSplit(chatId, msgId);
      }
    };
    var confirmModal = appFn('confirmModal');
    if (confirmModal) {
      confirmModal('Delete ' + what + ' (' +
        formatMoney(entry.amountPaise, ctx.data.currency) +
        ')? Balances update for everyone, and the deletion stays in the entry history.',
        doDelete);
    } else {
      doDelete();
    }
  }

  /* ---------------- export + onclick globals ---------------- */

  var api = {
    TYPE: TYPE,
    FIELD: FIELD,
    CURRENCIES: CURRENCIES,
    CURRENCY_CODES: CURRENCY_CODES,
    CATEGORIES: CATEGORIES,
    MAX_ENTRIES: MAX_ENTRIES,
    MAX_AMOUNT_PAISE: MAX_AMOUNT_PAISE,
    sanitizeExpenseSplit: sanitizeExpenseSplit,
    createExpenseSplit: createExpenseSplit,
    addExpense: addExpense,
    editExpense: editExpense,
    deleteExpense: deleteExpense,
    addSettlement: addSettlement,
    balances: balances,
    settleUp: settleUp,
    formatMoney: formatMoney,
    parseAmountToPaise: parseAmountToPaise,
    equalShares: equalShares,
    validateShares: validateShares,
    visibleEntries: visibleEntries,
    totals: totals,
    mergeExpenseSplit: mergeExpenseSplit,
    expenseSummaryText: expenseSummaryText,
    expensePreview: expensePreview,
    expenseMessageHtml: expenseMessageHtml,
    membersOf: membersOf,
    permissions: permissions
  };

  if (global) {
    global.KsriExpenses = api;
    /* Inline onclick handlers (app.js convention: globals). */
    global.openExpenseSplitCreator = openExpenseSplitCreator;
    global.saveExpenseSplit = saveExpenseSplit;
    global.openExpenseSplit = openExpenseSplit;
    global.addExpensePrompt = addExpensePrompt;
    global.editExpensePrompt = editExpensePrompt;
    global.saveExpenseEntry = saveExpenseEntry;
    global.deleteExpensePrompt = deleteExpensePrompt;
    global.markExpenseSettled = markExpenseSettled;
    global.expenseFormModeChanged = expenseFormModeChanged;
    global.expenseParticipantToggled = expenseParticipantToggled;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
