/* Ksri — Status upgrades: pure helpers.
 *
 * Text statuses (coloured background + font), "Close friends"
 * visibility, and status view receipts ("seen by"). This file is
 * PURE: no DOM, no app globals, no Firebase at load time — app.js
 * renders, firebase.js writes, firestore.rules enforces. Keeping
 * every decision that can be a pure function here means the
 * privacy semantics are testable in Node and stated in one place
 * (see docs/STATUS_UPGRADES.md).
 *
 * The bg/font ids below are an ALLOWLIST shared by three places
 * that must agree: this file, the inline validation in
 * firebase.js postStatus, and firestore.rules. A status doc only
 * ever stores ids ('sunset', 'serif'); CSS is rebuilt from this
 * table on the viewing phone, so a hostile or corrupted doc can
 * never inject arbitrary CSS — unknown ids fall back to the
 * defaults. If you add an id here, add it in the other two places
 * too (and republish the rules) or posts using it will be refused.
 *
 * Browser:  window.KsriStatusUpgrades
 * Node:     const SU = require('./status-upgrades.js')
 */
(function (global) {
  'use strict';

  /* ---------------- constants ---------------- */

  var STATUS_VISIBILITIES = ['Everyone', 'My contacts', 'Close friends', 'Nobody'];
  var DEFAULT_VISIBILITY = 'Everyone';
  var MAX_VISIBLE_TO = 500;    /* matches postStatus + rules caps */
  var MAX_CLOSE_FRIENDS = 500;
  var MAX_VIEWER_NAME = 100;   /* matches the views rule cap */
  var MAX_TEXT_STATUS = 500;   /* matches the statuses rule cap */

  /* Named backgrounds: gradients and solids, pure CSS values (no
     assets). `css` is a background value, `color` the text colour
     that stays readable on it. */
  var TEXT_STATUS_BACKGROUNDS = [
    { id: 'teal',     name: 'Teal',     css: 'linear-gradient(135deg,#075e54,#128c7e)', color: '#ffffff' },
    { id: 'sunset',   name: 'Sunset',   css: 'linear-gradient(135deg,#f83600,#f9d423)', color: '#ffffff' },
    { id: 'violet',   name: 'Violet',   css: 'linear-gradient(135deg,#41295a,#8e2de2)', color: '#ffffff' },
    { id: 'rose',     name: 'Rose',     css: 'linear-gradient(135deg,#ee9ca7,#ffdde1)', color: '#5b2333' },
    { id: 'ocean',    name: 'Ocean',    css: 'linear-gradient(135deg,#1a2980,#26d0ce)', color: '#ffffff' },
    { id: 'forest',   name: 'Forest',   css: 'linear-gradient(135deg,#134e5e,#71b280)', color: '#ffffff' },
    { id: 'amber',    name: 'Amber',    css: '#f5b041',                                  color: '#4a2c00' },
    { id: 'crimson',  name: 'Crimson',  css: '#b03a2e',                                  color: '#ffffff' },
    { id: 'slate',    name: 'Slate',    css: '#2e4053',                                  color: '#ffffff' },
    { id: 'midnight', name: 'Midnight', css: 'linear-gradient(135deg,#0f2027,#2c5364)', color: '#ffffff' }
  ];
  var DEFAULT_BG = 'teal';

  /* Font styles: system font stacks only (no downloads, works
     offline). */
  var TEXT_STATUS_FONTS = [
    { id: 'classic', name: 'Classic', fontFamily: "-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif", fontWeight: '600', letterSpacing: '0' },
    { id: 'serif',   name: 'Serif',   fontFamily: "Georgia,'Times New Roman',serif",                            fontWeight: '600', letterSpacing: '0' },
    { id: 'rounded', name: 'Rounded', fontFamily: "'Comic Sans MS','Chalkboard SE','Segoe UI Rounded',sans-serif", fontWeight: '700', letterSpacing: '0.01em' },
    { id: 'mono',    name: 'Mono',    fontFamily: "'Courier New',Courier,monospace",                            fontWeight: '700', letterSpacing: '0.02em' }
  ];
  var DEFAULT_FONT = 'classic';

  /* Honest copy, in one place so every screen says the same true
     thing. Receipts are best-effort by design: a view is only
     recorded when the VIEWER's read receipts are on, the write
     reaches Firestore, and the rules allow it — so the owner list
     is "recorded views", never a complete list of everyone who
     saw the status. */
  var STATUS_COPY = {
    receiptsOffNote: 'Your read receipts are off, so your view of this status will not be recorded.',
    receiptsOnNote: 'The person who posted this status can see that you viewed it.',
    ownerViewsNote: 'Only recorded views are shown. People with read receipts off, or who viewed while offline, may not appear.',
    noViewsYet: 'No recorded views yet.',
    viewsUnavailable: 'View list is not available yet — it needs the latest Firestore rules to be published.',
    closeFriendsNote: 'Only your close friends can see this status. The list is taken as it is when you post; changing it later does not change who can see statuses you already posted.',
    closeFriendsEmpty: 'Your close friends list is empty, so nobody else will see this status. Add close friends first.',
    closeFriendsPrivacyNote: 'Your close friends list is saved on your Ksri profile, which other signed-in Ksri users can read. Do not put anyone on it whom you need to keep secret.',
    textStatusNote: 'Text status — pick a background and font.',
    rulesPendingNote: 'Close friends statuses and view lists need the latest Firestore rules to be published before they work.'
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function cleanName(v) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > MAX_VIEWER_NAME ? s.slice(0, MAX_VIEWER_NAME).trim() : s;
  }
  /* Deduped list of non-empty uid strings, capped. `excludeUid`
     (usually your own uid) is dropped — you are never your own
     audience. Non-strings and blanks are ignored, never coerced. */
  function sanitizeUidList(raw, cap, excludeUid) {
    var out = [];
    var max = (typeof cap === 'number' && cap > 0) ? cap : MAX_VISIBLE_TO;
    (Array.isArray(raw) ? raw : []).forEach(function (u) {
      if (typeof u === 'string' && u && u !== excludeUid &&
          out.indexOf(u) === -1 && out.length < max) out.push(u);
    });
    return out;
  }
  function sanitizeCloseFriends(raw, myUid) {
    return sanitizeUidList(raw, MAX_CLOSE_FRIENDS, myUid || null);
  }

  /* ---------------- visibility ---------------- */

  /* Canonical visibility, accepting the spellings older builds /
     settings may hold. Unknown values fall back to `fallback`
     when that is itself valid, else 'Everyone' — the same
     fallback postStatus has always used. Callers who must never
     widen an audience should pass fallback 'Nobody'. */
  function normalizeStatusVisibility(v, fallback) {
    var s = String(v == null ? '' : v).trim().toLowerCase()
      .replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
    if (s === 'everyone') return 'Everyone';
    if (s === 'my contacts' || s === 'contacts') return 'My contacts';
    if (s === 'close friends' || s === 'closefriends') return 'Close friends';
    if (s === 'nobody' || s === 'only me') return 'Nobody';
    if (STATUS_VISIBILITIES.indexOf(fallback) !== -1) return fallback;
    return DEFAULT_VISIBILITY;
  }
  function isCloseFriendsVisibility(v) {
    return normalizeStatusVisibility(v, 'Nobody') === 'Close friends';
  }

  /* The visibleTo snapshot to store on a status posted with this
     visibility. 'Everyone' and 'Nobody' need no list (the rules
     decide from visibility alone); 'My contacts' snapshots the DM
     contacts and 'Close friends' snapshots the close-friends
     list, both AS OF POSTING — later list changes do not widen
     or narrow an already-posted status (it expires in 24h).
     opts: { contacts: [uid], closeFriends: [uid], myUid } */
  function audienceFor(visibility, opts) {
    var o = isObj(opts) ? opts : {};
    var vis = normalizeStatusVisibility(visibility);
    if (vis === 'My contacts') return sanitizeUidList(o.contacts, MAX_VISIBLE_TO, o.myUid || null);
    if (vis === 'Close friends') return sanitizeUidList(o.closeFriends, MAX_VISIBLE_TO, o.myUid || null);
    return [];
  }

  /* ---------------- text status style ---------------- */

  function backgroundById(id) {
    for (var i = 0; i < TEXT_STATUS_BACKGROUNDS.length; i++) {
      if (TEXT_STATUS_BACKGROUNDS[i].id === id) return TEXT_STATUS_BACKGROUNDS[i];
    }
    return null;
  }
  function fontById(id) {
    for (var i = 0; i < TEXT_STATUS_FONTS.length; i++) {
      if (TEXT_STATUS_FONTS[i].id === id) return TEXT_STATUS_FONTS[i];
    }
    return null;
  }
  /* { bg, font } (aliases background/fontId accepted) ->
     { kind: 'text', bg, font } with only allowlisted ids;
     anything unknown becomes the default. This is the exact
     shape postStatus accepts as opts.style. */
  function sanitizeTextStatusStyle(style) {
    var s = isObj(style) ? style : {};
    var bg = backgroundById(s.bg || s.background) ? (s.bg || s.background) : DEFAULT_BG;
    var font = fontById(s.font || s.fontId) ? (s.font || s.fontId) : DEFAULT_FONT;
    return { kind: 'text', bg: bg, font: font };
  }
  /* Inline style attribute VALUE built only from the allowlist
     tables above (never from doc fields directly), so it is safe
     to drop into style="…" — the caller still escapes the status
     TEXT itself. Accepts a style {bg,font} or a status doc. */
  function textStatusStyleAttr(styleOrStatus) {
    var s = sanitizeTextStatusStyle(styleOrStatus);
    var bg = backgroundById(s.bg);
    var font = fontById(s.font);
    return 'background:' + bg.css + ';color:' + bg.color +
      ';font-family:' + font.fontFamily +
      ';font-weight:' + font.fontWeight +
      ';letter-spacing:' + font.letterSpacing;
  }

  /* 'text' | 'photo' for a status doc. New docs carry statusKind;
     older docs are inferred: a dataUrl means photo, otherwise it
     was a text-only status. A doc claiming kind 'text' is text
     even if a stray dataUrl rides along (postStatus nulls it). */
  function statusKind(s) {
    if (!isObj(s)) return 'text';
    if (s.statusKind === 'text' || s.statusKind === 'photo') return s.statusKind;
    if (s.kind === 'text' || s.kind === 'photo') return s.kind;
    return (typeof s.dataUrl === 'string' && s.dataUrl) ? 'photo' : 'text';
  }
  function isTextStatus(s) { return statusKind(s) === 'text'; }
  function isPhotoStatus(s) { return statusKind(s) === 'photo'; }

  /* ---------------- view receipts ---------------- */

  /* Whether viewing this status should record a view. Your own
     status never records; read receipts off means no record —
     the same switch that hides blue ticks. `readReceipts`
     undefined counts as on (the app default). Accepts
     { mine } or { isMine } / { own }. */
  function canRecordView(opts) {
    var o = isObj(opts) ? opts : {};
    if (o.mine || o.isMine || o.own) return false;
    return o.readReceipts !== false;
  }

  /* Epoch ms from the shapes a view timestamp arrives in: number,
     Date, Firestore Timestamp (toMillis()), or a plain
     { seconds, nanoseconds } (backup/restore). 0 = unknown. */
  function viewerAtMs(v) {
    if (typeof v === 'number' && isFinite(v) && v > 0) return Math.round(v);
    if (v && typeof v.toMillis === 'function') {
      try { var ms = v.toMillis(); return (typeof ms === 'number' && ms > 0) ? Math.round(ms) : 0; }
      catch (e) { return 0; }
    }
    if (v instanceof Date) { var t = v.getTime(); return t > 0 ? t : 0; }
    if (isObj(v) && typeof v.seconds === 'number') {
      return Math.round(v.seconds * 1000 + (Number(v.nanoseconds) || 0) / 1e6);
    }
    return 0;
  }

  /* Raw views (array of docs from listenToStatusViews, or a
     uid -> doc map) -> [{ uid, name, at }] newest first.
     Duplicates keep the latest view; nameless viewers show as
     'Ksri user'; unknown times (0) sort last. */
  function sanitizeViewers(raw) {
    var entries = [];
    if (Array.isArray(raw)) {
      raw.forEach(function (d) { if (isObj(d)) entries.push(d); });
    } else if (isObj(raw)) {
      Object.keys(raw).forEach(function (uid) {
        var d = raw[uid];
        if (isObj(d)) { var copy = {}; for (var k in d) copy[k] = d[k]; if (!copy.uid) copy.uid = uid; entries.push(copy); }
      });
    }
    var byUid = {};
    entries.forEach(function (d) {
      var uid = (typeof d.uid === 'string' && d.uid) ? d.uid
        : (typeof d._id === 'string' && d._id) ? d._id
        : (typeof d.id === 'string' && d.id) ? d.id : '';
      if (!uid) return;
      var at = viewerAtMs(d.at != null ? d.at : (d.viewedAt != null ? d.viewedAt : d.createdAt));
      var name = cleanName(d.name || d.displayName) || 'Ksri user';
      var prev = byUid[uid];
      if (!prev || at >= prev.at) byUid[uid] = { uid: uid, name: name, at: at };
    });
    return Object.keys(byUid).map(function (uid) { return byUid[uid]; })
      .sort(function (a, b) {
        return (b.at - a.at) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
      });
  }

  /* { count, names, label } for the owner's "seen by" line.
     `label` is honest about what the count is: recorded views. */
  function viewerSummary(raw) {
    var viewers = sanitizeViewers(raw);
    var names = viewers.map(function (v) { return v.name; });
    var label = viewers.length === 0 ? STATUS_COPY.noViewsYet
      : 'Seen by ' + viewers.length + (viewers.length === 1 ? ' person' : ' people');
    return { count: viewers.length, names: names, viewers: viewers, label: label };
  }
  function viewerSummaryText(raw) { return viewerSummary(raw).label; }

  /* ---------------- export ---------------- */

  var api = {
    STATUS_VISIBILITIES: STATUS_VISIBILITIES,
    DEFAULT_VISIBILITY: DEFAULT_VISIBILITY,
    MAX_VISIBLE_TO: MAX_VISIBLE_TO,
    MAX_CLOSE_FRIENDS: MAX_CLOSE_FRIENDS,
    MAX_VIEWER_NAME: MAX_VIEWER_NAME,
    MAX_TEXT_STATUS: MAX_TEXT_STATUS,
    TEXT_STATUS_BACKGROUNDS: TEXT_STATUS_BACKGROUNDS,
    TEXT_STATUS_FONTS: TEXT_STATUS_FONTS,
    DEFAULT_BG: DEFAULT_BG,
    DEFAULT_FONT: DEFAULT_FONT,
    STATUS_COPY: STATUS_COPY,
    sanitizeUidList: sanitizeUidList,
    sanitizeCloseFriends: sanitizeCloseFriends,
    normalizeStatusVisibility: normalizeStatusVisibility,
    isCloseFriendsVisibility: isCloseFriendsVisibility,
    audienceFor: audienceFor,
    backgroundById: backgroundById,
    fontById: fontById,
    sanitizeTextStatusStyle: sanitizeTextStatusStyle,
    textStatusStyleAttr: textStatusStyleAttr,
    statusKind: statusKind,
    isTextStatus: isTextStatus,
    isPhotoStatus: isPhotoStatus,
    canRecordView: canRecordView,
    sanitizeViewers: sanitizeViewers,
    viewerSummary: viewerSummary,
    viewerSummaryText: viewerSummaryText
  };

  if (global) global.KsriStatusUpgrades = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
