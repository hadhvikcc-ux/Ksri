/* Ksri — Real Channels.
 *
 * WhatsApp-style broadcast channels, backed by Firestore — the
 * replacement for the fake local Channels removed on 2026-12-17
 * (invented followers). Nothing here is seeded, simulated or
 * counted locally: a channel exists only as a channels/{id} doc,
 * a follower only as a channels/{id}/followers/{uid} doc, and the
 * follower count shown in a channel is the number of those docs
 * delivered by the live listener. (The channel doc also carries a
 * `followers` uid array, written in the SAME batch as the follower
 * doc, because the read rule and the "my channels" query need a
 * resource.data field to prove — the same shape as chat
 * participants. List rows show that array's length; the channel
 * screen counts the docs themselves. When the follower list is
 * private and you are not an admin, the rules will not let you
 * list the docs, so the count there is the array length — the
 * mirror written atomically with each follow/unfollow.)
 *
 * Placement: a Channels section on the Status (Updates) tab, below
 * the status lists — the pill nav is not crowded further. Opening
 * a channel (or Discover) uses a full-screen overlay in the
 * learning-screen pattern.
 *
 * Until the updated firestore.rules are published, every channel
 * read/write is denied by the live rules (there is no channels
 * match). The UI then shows one honest state — "Channels need the
 * latest Firestore rules published" — with a Retry button. No
 * channel, follower or post is ever faked to fill the gap, and
 * chats/calls/status/groups are untouched either way.
 *
 * Only admins post (enforced in the rules, not just hidden here).
 * Followers react and vote in polls; each reaction/vote is stored
 * under the voter's own uid on the post doc, and the rules only
 * let you change your own entry, so counts are real. There are
 * deliberately NO view counts: counting views truthfully would
 * mean recording every viewer (a receipts/privacy choice per
 * viewer, like status seen-by), and a number that silently misses
 * people would be a fake metric. Media is inline only, under the
 * same ~900k stored-char budget as chat photos (no Storage on the
 * free plan, and P2P transfer needs a single online peer, which a
 * broadcast audience is not) — oversized media is refused plainly.
 *
 * Load order: before app.js (like expenses.js). No app globals are
 * touched at load time; esc/ic/toast/openModal/myUid/… are read at
 * call time via window.*. Inline onclick handlers are published
 * on window at the bottom.
 *
 * Browser:  window.KsriChannels (+ window.openChannel …)
 * Node:     const CH = require('./channels.js')  (pure functions)
 * See docs/CHANNELS.md for the data model and rules contract.
 */
(function (global) {
  'use strict';

  /* ---------------- constants ---------------- */

  var MAX_NAME = 100;
  var MAX_DESCRIPTION = 500;
  var MAX_POST_TEXT = 2000;
  var MAX_POLL_QUESTION = 300;
  var MAX_POLL_OPTION = 120;
  var MIN_POLL_OPTIONS = 2;
  var MAX_POLL_OPTIONS = 6;
  /* Stored data-URL chars, matching the chat photo budget and the
     rules cap. ~675 KB of decoded media. */
  var MAX_MEDIA_CHARS = 900000;
  var MAX_ICON_CHARS = 150000;
  var REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
  var COLORS = ['#BC6C4A', '#128C7E', '#7C4DFF', '#FF7043',
    '#29B6F6', '#EC407A', '#FFA000', '#00ACC1'];
  var VISIBILITIES = ['public', 'private'];
  var POST_TYPES = ['text', 'photo', 'voice', 'poll'];
  var LOCAL_KEY = 'ksri_channels_local'; /* { muted: {id:1}, seen: {id:ms} } */

  var COPY = {
    rulesPending: 'Channels need the latest Firestore rules published before they work. ' +
      'Nothing is shown until then — Ksri does not invent channels or followers.',
    rulesPendingShort: 'Channels need the latest Firestore rules published first.',
    signIn: 'Sign in to use channels.',
    onlyAdminsPost: 'Only admins can post in this channel.',
    followToReact: 'Follow this channel to react and vote.',
    privateList: 'The follower list is private — only admins can see who follows.',
    noChannelsYet: 'You do not follow any channels yet. Discover public channels, ' +
      'join a private one with an invite link, or create your own.',
    noPublicYet: 'No public channels yet. When someone creates one, it will appear here.',
    ownerNotCounted: 'The channel owner is an admin, not counted as a follower.',
    muteNote: 'Muted channels are marked and sorted last on this phone. ' +
      'Ksri has no push notifications for channels, so muting only affects this list.',
    deleteChannel: 'Delete this channel for everyone? Its posts will no longer be visible to anyone. This cannot be undone.',
    blockedOwner: 'You blocked the owner of this channel, so it is hidden here. Unblock them to see it again.'
  };

  /* ---------------- pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function cleanText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function cleanBody(v, max) {
    var s = String(v == null ? '' : v).replace(/\r\n/g, '\n').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function uidList(v) {
    var out = [];
    (Array.isArray(v) ? v : []).forEach(function (u) {
      if (typeof u === 'string' && u && out.indexOf(u) === -1) out.push(u);
    });
    return out;
  }
  function tsMs(v) {
    if (!v) return 0;
    if (typeof v === 'number') return v;
    if (typeof v.toMillis === 'function') return v.toMillis() || 0;
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    return 0;
  }
  function validColor(v) {
    return COLORS.indexOf(v) !== -1 ? v : COLORS[0];
  }
  function validIcon(v) {
    return (typeof v === 'string' && v.length <= MAX_ICON_CHARS &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) ? v : null;
  }
  function channelInitials(name) {
    var parts = cleanText(name, MAX_NAME).split(' ').filter(Boolean);
    if (!parts.length) return '?';
    return parts.slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }

  /* Validate/normalise create+edit input. Returns { ok, data } or
     { ok:false, error } with the exact sentence for the user. */
  function sanitizeChannelInput(input) {
    var o = isObj(input) ? input : {};
    var name = cleanText(o.name, MAX_NAME);
    if (!name) return { ok: false, error: 'Give the channel a name.' };
    return {
      ok: true,
      data: {
        name: name,
        description: cleanBody(o.description, MAX_DESCRIPTION),
        icon: validIcon(o.icon),
        color: validColor(o.color),
        visibility: o.visibility === 'private' ? 'private' : 'public',
        followerListVisible: o.followerListVisible !== false
      }
    };
  }

  function sanitizeChannel(raw) {
    if (!isObj(raw) || !raw._id) return null;
    return {
      _id: String(raw._id),
      name: cleanText(raw.name, MAX_NAME) || 'Channel',
      description: cleanBody(raw.description, MAX_DESCRIPTION),
      icon: validIcon(raw.icon),
      color: validColor(raw.color),
      visibility: raw.visibility === 'private' ? 'private' : 'public',
      ownerUid: typeof raw.ownerUid === 'string' ? raw.ownerUid : '',
      admins: uidList(raw.admins),
      followers: uidList(raw.followers),
      followerListVisible: raw.followerListVisible !== false,
      lastPostPreview: cleanText(raw.lastPostPreview, 160),
      lastPostAtMs: tsMs(raw.lastPostAt),
      updatedAtMs: tsMs(raw.updatedAt),
      createdAtMs: tsMs(raw.createdAt)
    };
  }

  function isChannelAdmin(channel, uid) {
    return !!(channel && uid && channel.admins.indexOf(uid) !== -1);
  }
  function isChannelOwner(channel, uid) {
    return !!(channel && uid && channel.ownerUid === uid);
  }
  function isFollower(channel, uid) {
    return !!(channel && uid && channel.followers.indexOf(uid) !== -1);
  }
  /* Posting is admin-only by design (and by rules). */
  function canPost(channel, uid) { return isChannelAdmin(channel, uid); }
  /* Reacting/voting needs a real follow (or admin) — a passer-by
     reading a public channel cannot inflate counts. */
  function canInteract(channel, uid) {
    return isChannelAdmin(channel, uid) || isFollower(channel, uid);
  }
  function canReadChannel(channel, uid) {
    if (!channel || !uid) return false;
    return channel.visibility === 'public' ||
      isChannelAdmin(channel, uid) || isFollower(channel, uid);
  }

  /* The count in a channel screen: follower DOCS when the listener
     delivered them; the atomically-mirrored array length when the
     list is private to this viewer. Never a stored counter field. */
  function followerCount(channel, followerDocs) {
    if (Array.isArray(followerDocs)) return followerDocs.length;
    return channel ? channel.followers.length : 0;
  }
  function followerCountLabel(n) {
    return n + (n === 1 ? ' follower' : ' followers');
  }

  function sanitizePoll(raw) {
    if (!isObj(raw)) return null;
    var question = cleanText(raw.question, MAX_POLL_QUESTION);
    var options = [];
    (Array.isArray(raw.options) ? raw.options : []).forEach(function (o) {
      var t = cleanText(isObj(o) ? o.text : o, MAX_POLL_OPTION);
      if (t && options.length < MAX_POLL_OPTIONS) options.push({ text: t });
    });
    if (!question || options.length < MIN_POLL_OPTIONS) return null;
    return { question: question, options: options };
  }

  /* Validate a post before it is written. Media size is checked on
     the stored string, exactly like chat photos. */
  function sanitizePostInput(input) {
    var o = isObj(input) ? input : {};
    var type = POST_TYPES.indexOf(o.type) !== -1 ? o.type : 'text';
    var text = cleanBody(o.text, MAX_POST_TEXT);
    var dataUrl = typeof o.dataUrl === 'string' ? o.dataUrl : null;
    if (type === 'text') {
      if (!text) return { ok: false, error: 'Write something first.' };
      return { ok: true, data: { type: type, text: text, dataUrl: null, voiceSecs: null, poll: null } };
    }
    if (type === 'photo') {
      if (!dataUrl || !/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
        return { ok: false, error: 'That photo could not be read. Try another one.' };
      }
      if (dataUrl.length > MAX_MEDIA_CHARS) {
        return { ok: false, error: 'That photo is too large for a channel post (over ~675 KB after compression). Try a smaller photo.' };
      }
      return { ok: true, data: { type: type, text: text, dataUrl: dataUrl, voiceSecs: null, poll: null } };
    }
    if (type === 'voice') {
      /* Android WebView MediaRecorder reports e.g.
         audio/webm;codecs=opus, so FileReader produces
         data:audio/webm;codecs=opus;base64,... — which neither
         this check nor the rules regex accepts, so every voice
         post would be refused. Strip MIME parameters; the audio
         bytes are unchanged and playback is unaffected. */
      if (dataUrl) {
        dataUrl = dataUrl.replace(
          /^data:(audio\/[a-z0-9.+-]+);[^,]*;base64,/i, 'data:$1;base64,');
      }
      if (!dataUrl || !/^data:audio\/(mpeg|wav|ogg|mp4|webm|x-wav);base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
        return { ok: false, error: 'That voice note could not be recorded. Try again.' };
      }
      if (dataUrl.length > MAX_MEDIA_CHARS) {
        return { ok: false, error: 'That voice note is too long for a channel post. Record a shorter one.' };
      }
      var secs = Math.max(0, Math.min(600, Math.round(Number(o.voiceSecs) || 0)));
      return { ok: true, data: { type: type, text: text, dataUrl: dataUrl, voiceSecs: secs, poll: null } };
    }
    var poll = sanitizePoll(o.poll);
    if (!poll) return { ok: false, error: 'A poll needs a question and at least two options.' };
    return { ok: true, data: { type: 'poll', text: text, dataUrl: null, voiceSecs: null, poll: poll } };
  }

  function sanitizePost(raw) {
    if (!isObj(raw) || !raw._id) return null;
    var type = POST_TYPES.indexOf(raw.type) !== -1 ? raw.type : 'text';
    return {
      _id: String(raw._id),
      authorUid: typeof raw.authorUid === 'string' ? raw.authorUid : '',
      authorName: cleanText(raw.authorName, 100),
      type: type,
      text: cleanBody(raw.text, MAX_POST_TEXT),
      dataUrl: typeof raw.dataUrl === 'string' ? raw.dataUrl : null,
      voiceSecs: typeof raw.voiceSecs === 'number' ? raw.voiceSecs : null,
      poll: type === 'poll' ? sanitizePoll(raw.poll) : null,
      pollVotes: isObj(raw.pollVotes) ? raw.pollVotes : {},
      reactions: isObj(raw.reactions) ? raw.reactions : {},
      createdAtMs: tsMs(raw.createdAt)
    };
  }

  /* Reaction counts from the per-uid map — only allowlisted emoji
     count, so a junk value written by a modified client is ignored
     rather than displayed. */
  function reactionSummary(post, myUid) {
    var counts = {};
    var mine = null;
    Object.keys((post && post.reactions) || {}).forEach(function (uid) {
      var e = post.reactions[uid];
      if (REACTIONS.indexOf(e) === -1) return;
      counts[e] = (counts[e] || 0) + 1;
      if (uid === myUid) mine = e;
    });
    return {
      mine: mine,
      total: Object.keys(counts).reduce(function (s, e) { return s + counts[e]; }, 0),
      counts: REACTIONS.filter(function (e) { return counts[e]; })
        .map(function (e) { return { emoji: e, count: counts[e] }; })
    };
  }

  /* Poll results from the per-uid vote map. One uid = one vote;
     out-of-range or non-integer votes are ignored. */
  function pollResults(post, myUid) {
    var poll = post && post.poll;
    if (!poll) return null;
    var counts = poll.options.map(function () { return 0; });
    var mine = null;
    Object.keys(post.pollVotes || {}).forEach(function (uid) {
      var v = post.pollVotes[uid];
      if (typeof v !== 'number' || v % 1 !== 0 || v < 0 || v >= counts.length) return;
      counts[v]++;
      if (uid === myUid) mine = v;
    });
    var total = counts.reduce(function (s, n) { return s + n; }, 0);
    return {
      question: poll.question,
      total: total,
      mine: mine,
      options: poll.options.map(function (o, i) {
        return {
          text: o.text, votes: counts[i],
          pct: total ? Math.round(counts[i] * 100 / total) : 0
        };
      })
    };
  }

  /* Invite links: ksri://channel/<channelId>/<token>, the group
     invite shape with its own path so the two never cross. */
  function channelInviteLink(channelId, token) {
    return 'ksri://channel/' + encodeURIComponent(channelId) + '/' +
      encodeURIComponent(token);
  }
  function parseChannelInviteLink(text) {
    var m = String(text || '').match(
      /(?:ksri:\/\/channel\/|https?:\/\/[^\s]*?\/channel\/)([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]{16,128})/i);
    if (!m) return null;
    try {
      return { channelId: decodeURIComponent(m[1]), token: decodeURIComponent(m[2]) };
    } catch (e) {
      return { channelId: m[1], token: m[2] };
    }
  }
  function generateChannelToken() {
    var c = (typeof crypto !== 'undefined' && crypto) ||
      (global && global.crypto);
    if (!c || !c.getRandomValues) return null;
    var bytes = new Uint8Array(16); /* 128-bit, like group invites */
    c.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += ('0' + bytes[i].toString(16)).slice(-2);
    }
    return out;
  }

  function searchChannels(list, query) {
    var q = cleanText(query, 100).toLowerCase();
    var rows = (list || []).filter(Boolean);
    if (!q) return rows.slice();
    return rows.filter(function (c) {
      return c.name.toLowerCase().indexOf(q) !== -1 ||
        (c.description || '').toLowerCase().indexOf(q) !== -1;
    });
  }
  /* Newest activity first; muted last (local preference only). */
  function sortChannels(list, muted) {
    return (list || []).filter(Boolean).slice().sort(function (a, b) {
      var ma = muted && muted[a._id] ? 1 : 0;
      var mb = muted && muted[b._id] ? 1 : 0;
      if (ma !== mb) return ma - mb;
      var ta = a.lastPostAtMs || a.updatedAtMs || a.createdAtMs || 0;
      var tb = b.lastPostAtMs || b.updatedAtMs || b.createdAtMs || 0;
      if (tb !== ta) return tb - ta;
      return a.name.localeCompare(b.name);
    });
  }
  function mergeChannels(lists) {
    var byId = {};
    (lists || []).forEach(function (list) {
      (list || []).forEach(function (raw) {
        var c = sanitizeChannel(raw);
        if (c) byId[c._id] = c;
      });
    });
    return Object.keys(byId).map(function (id) { return byId[id]; });
  }
  function isPermissionDenied(err) {
    var s = String((err && (err.code || err.message)) || err || '');
    return /permission-denied|missing or insufficient permissions/i.test(s);
  }
  /* Truthful write-error classification: a rules/access denial,
     a transport failure, a quota exhaustion and an auth expiry
     are different problems with different next steps, and the
     real error code rides along in a details suffix so a
     screenshot is diagnosable. */
  function classifyChannelError(err) {
    var code = String((err && err.code) || '');
    var bare = code.replace(/^firestore\//, '');
    var details = code ? ' (Details: ' + code + ')' : '';
    if (isPermissionDenied(err)) {
      return { kind: 'denied', code: code, details: details,
        message: 'You may not have access, or the channel owner ' +
          'may have blocked you.' };
    }
    if (code === 'channel/unconfirmed' || code === 'ksri/unconfirmed') {
      return { kind: 'unconfirmed', code: code, details: details,
        message: 'Ksri could not confirm this reached the server. ' +
          'It may still go through — wait a moment and check ' +
          'before trying again. Trying again will not duplicate it.' };
    }
    if (bare === 'unavailable' || bare === 'deadline-exceeded') {
      return { kind: 'offline', code: code, details: details,
        message: 'Ksri could not reach its server just now, even ' +
          'though the phone looks connected. Wait a moment and ' +
          'try again.' };
    }
    if (bare === 'aborted') {
      return { kind: 'conflict', code: code, details: details,
        message: 'That clashed with another update and was ' +
          'rolled back. Try again.' };
    }
    if (bare === 'resource-exhausted') {
      return { kind: 'quota', code: code, details: details,
        message: 'Ksri has hit today\'s free server limit, so ' +
          'this cannot go through right now. Try again later today.' };
    }
    if (bare === 'unauthenticated' || bare.indexOf('auth/') === 0) {
      return { kind: 'auth', code: code, details: details,
        message: 'Your sign-in needs refreshing. Sign out and ' +
          'back in, then try again.' };
    }
    if (bare === 'failed-precondition') {
      return { kind: 'precondition', code: code, details: details,
        message: 'Ksri\'s local storage is in a bad state for ' +
          'this. Fully close Ksri, reopen it, and try again.' };
    }
    return { kind: 'unknown', code: code, details: details,
      message: plainError(err) };
  }
  function postPreview(post) {
    if (!post) return '';
    if (post.type === 'photo') return post.text || 'Photo';
    if (post.type === 'voice') return post.text || 'Voice note';
    if (post.type === 'poll') return post.poll ? post.poll.question : 'Poll';
    return post.text || '';
  }

  /* ---------------- app-global accessors ---------------- */

  function appFn(name) {
    return (global && typeof global[name] === 'function') ? global[name] : null;
  }
  function esc(s) {
    var f = appFn('esc');
    if (f) return f(s);
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name) {
    var f = appFn('ic');
    return f ? f(name) : '';
  }
  function toast(msg) { var f = appFn('toast'); if (f) f(msg); }
  function toastError(msg) {
    var f = appFn('toastError') || appFn('toast');
    if (f) f(msg);
  }
  function plainError(err) {
    var f = appFn('plainError');
    return f ? f(err) : 'Something went wrong. Please try again.';
  }
  function myUid() {
    var f = appFn('myUid');
    if (f) return f();
    var fb = global && global.KsriFirebase;
    return (fb && fb.user) ? fb.user.uid : null;
  }
  function myName() {
    var st = global && global.state;
    return (st && st.user && st.user.name) || 'Ksri user';
  }
  function isBlocked(uid) {
    var f = appFn('isBlockedUid');
    return !!(f && uid && f(uid));
  }
  function fb() { return (global && global.KsriFirebase) || null; }
  function el(id) {
    return (typeof document !== 'undefined' && document.getElementById)
      ? document.getElementById(id) : null;
  }
  function whenLabel(ms) {
    if (!ms) return '';
    var f = appFn('todayLabel');
    var t = appFn('nowTime');
    return ((f ? f(ms) : '') + (t ? ' ' + t(ms) : '')).trim();
  }

  /* ---------------- local mute / seen state ---------------- */

  function loadLocal() {
    try {
      var raw = (typeof localStorage !== 'undefined')
        ? localStorage.getItem(LOCAL_KEY) : null;
      var v = raw ? JSON.parse(raw) : null;
      return {
        muted: isObj(v && v.muted) ? v.muted : {},
        seen: isObj(v && v.seen) ? v.seen : {}
      };
    } catch (e) { return { muted: {}, seen: {} }; }
  }
  function saveLocal(v) {
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(LOCAL_KEY, JSON.stringify(v));
      }
    } catch (e) { /* mute/seen are conveniences, never block */ }
  }
  function isMuted(id) { return !!loadLocal().muted[id]; }
  function setMuted(id, on) {
    var v = loadLocal();
    if (on) v.muted[id] = 1; else delete v.muted[id];
    saveLocal(v);
  }
  function markSeen(id, ms) {
    var v = loadLocal();
    v.seen[id] = Math.max(v.seen[id] || 0, ms || Date.now());
    saveLocal(v);
  }
  function hasUnseen(channel) {
    if (!channel || !channel.lastPostAtMs || isMuted(channel._id)) return false;
    return channel.lastPostAtMs > (loadLocal().seen[channel._id] || 0);
  }

  /* ---------------- UI state ---------------- */

  var ui = {
    started: false,
    loading: true,
    rulesPending: false,
    loadError: null,
    mine: [],            /* channels I admin or follow */
    publicList: null,    /* discovery, loaded on demand */
    publicError: null,
    discoverQuery: '',
    view: null,          /* { kind:'discover' } | { kind:'channel', id } */
    channel: null,       /* open channel doc (sanitised) */
    posts: [],
    postsError: null,
    followerDocs: null,  /* null = list not readable by me */
    invite: undefined,   /* undefined=not loaded, null=none, {token} */
    unsubs: []
  };
  var createDraft = { color: COLORS[0], icon: null };
  var editDraft = { color: COLORS[0], icon: undefined };
  var voiceRec = null;

  function stopListeners() {
    ui.unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
    ui.unsubs = [];
    ui.started = false;
  }

  function noteError(err) {
    if (isPermissionDenied(err)) ui.rulesPending = true;
    return err;
  }
  function writeError(err, what) {
    noteError(err);
    var classified = classifyChannelError(err);
    if (classified.kind === 'denied') {
      toastError(what + ' ' + (ui.rulesPending && !ui.mine.length && !ui.channel
        ? COPY.rulesPendingShort
        : classified.message) + classified.details);
    } else {
      toastError(what + ' ' + classified.message + classified.details);
    }
    renderChannelsSection();
    if (ui.view) renderChannelsScreen();
  }

  /* Start the "my channels" listeners once (lazily, when the
     Status tab first renders the section — no quota spent for
     people who never open Updates). */
  function ensureStarted() {
    if (ui.started) return true;
    var F = fb();
    if (!F || !F.user || !F.listenToMyChannels) return false;
    ui.started = true;
    ui.loading = true;
    try {
      var unsub = F.listenToMyChannels(function (docs, err) {
        ui.loading = false;
        if (err) {
          noteError(err);
          ui.loadError = err;
          ui.mine = [];
        } else {
          ui.rulesPending = false;
          ui.loadError = null;
          ui.mine = mergeChannels([docs]);
          if (ui.channel) {
            var fresh = ui.mine.filter(function (c) {
              return c._id === ui.channel._id;
            })[0];
            if (fresh) ui.channel = fresh;
          }
        }
        renderChannelsSection();
        if (ui.view && ui.view.kind === 'channel') renderChannelsScreen();
      });
      if (typeof unsub === 'function') ui.unsubs.push(unsub);
    } catch (e) {
      ui.loading = false;
      noteError(e);
      ui.loadError = e;
    }
    return true;
  }
  function retryChannels() {
    stopListeners();
    ui.rulesPending = false;
    ui.loadError = null;
    ui.publicList = null;
    ensureStarted();
    renderChannelsSection();
    if (ui.view && ui.view.kind === 'discover') loadPublicChannels();
  }

  /* ---------------- section on the Status tab ---------------- */

  function channelAvatarHtml(channel, cls) {
    if (channel.icon) {
      return '<div class="avatar ch-avatar ' + (cls || '') + '">' +
        '<img src="' + channel.icon + '" alt=""></div>';
    }
    return '<div class="avatar ch-avatar ' + (cls || '') +
      '" style="background:' + channel.color + '">' +
      esc(channelInitials(channel.name)) + '</div>';
  }
  function channelRowHtml(channel) {
    var me = myUid();
    var role = isChannelAdmin(channel, me) ? 'Admin'
      : isFollower(channel, me) ? 'Following' : 'Public';
    var sub = channel.lastPostPreview ||
      (channel.description || (channel.visibility === 'private'
        ? 'Private channel' : 'Public channel'));
    return '<div class="row ch-row" onclick="openChannel(\'' + esc(channel._id) + '\')">' +
      channelAvatarHtml(channel) +
      '<div class="body"><div class="top"><span class="name">' + esc(channel.name) +
      (isMuted(channel._id) ? ' ' + ic('bell-off') : '') +
      (hasUnseen(channel) ? ' <i class="ch-dot" title="New posts"></i>' : '') +
      '</span><span class="time">' + esc(role) + '</span></div>' +
      '<div class="sub">' + esc(sub) + '</div></div></div>';
  }
  function visibleMine() {
    return sortChannels(ui.mine.filter(function (c) {
      return !isBlocked(c.ownerUid) || isChannelAdmin(c, myUid());
    }), loadLocal().muted);
  }


  /* Duplicate-channel cleanup plan (2026-12-19: repeated Create
     taps before idempotent create each made a real channel).
     Owner-only, same name+description+visibility, keep the
     oldest. Only duplicates with no posts and no followers are
     deletable here; anything with content or an audience is
     skipped and must be deleted manually from channel info. */
  function planDuplicateCleanup(channels, uid) {
    var groups = {};
    (Array.isArray(channels) ? channels : []).forEach(function (c) {
      if (!c || !uid || c.ownerUid !== uid) return;
      var key = c.name + '\u0000' + c.description + '\u0000' + c.visibility;
      if (!groups[key]) groups[key] = [];
      groups[key].push(c);
    });
    var deletable = [], skipped = [], keepers = [];
    Object.keys(groups).forEach(function (key) {
      var list = groups[key].slice().sort(function (a, b) {
        return (a.createdAtMs || 0) - (b.createdAtMs || 0) ||
          (a._id < b._id ? -1 : 1);
      });
      if (list.length < 2) return;
      keepers.push(list[0]);
      list.slice(1).forEach(function (c) {
        if (!c.lastPostAtMs && !(c.followers && c.followers.length)) {
          deletable.push(c);
        } else {
          skipped.push(c);
        }
      });
    });
    return { deletable: deletable, skipped: skipped, keepers: keepers };
  }
  function renderChannelsSection() {
    var host = el('channels-section');
    if (!host) return;
    var F = fb();
    var head = '<div class="ch-section-head"><h3 class="section-title" style="padding:0">' +
      ic('megaphone') + ' Channels</h3>' +
      '<span class="ch-section-actions">' +
      '<button class="btn-outline ch-small-btn" onclick="openChannelsDiscover()">' +
      ic('search') + ' Discover</button>' +
      '<button class="btn-outline ch-small-btn" onclick="openChannelCreate()">' +
      ic('plus') + ' Create</button></span></div>';
    if (!F || !F.user) {
      host.innerHTML = head + '<p class="muted small ch-pad">' + esc(COPY.signIn) + '</p>';
      return;
    }
    ensureStarted();
    if (ui.rulesPending) {
      host.innerHTML = head +
        '<div class="ch-banner">' + ic('info') + '<div>' + esc(COPY.rulesPending) +
        '<div style="margin-top:8px"><button class="btn-outline ch-small-btn" ' +
        'onclick="retryChannels()">Retry</button></div></div></div>';
      return;
    }
    if (ui.loading && !ui.mine.length) {
      host.innerHTML = head + '<p class="muted small ch-pad">Loading channels…</p>';
      return;
    }
    if (ui.loadError && !ui.mine.length) {
      host.innerHTML = head + '<p class="muted small ch-pad">Could not load channels: ' +
        esc(plainError(ui.loadError)) +
        ' <button class="btn-link" style="width:auto;display:inline" ' +
        'onclick="retryChannels()">Retry</button></p>';
      return;
    }
    var rows = visibleMine();
    var dupPlan = planDuplicateCleanup(ui.mine, myUid());
    var dupBanner = dupPlan.deletable.length
      ? '<div class="ch-banner">' + ic('info') + '<div>You have ' +
        dupPlan.deletable.length + ' duplicate channel' +
        (dupPlan.deletable.length === 1 ? '' : 's') +
        ' you own (same name and description, no posts or followers). ' +
        'The oldest copy is kept.' +
        '<div style="margin-top:8px"><button class="btn-outline ch-small-btn" ' +
        'onclick="cleanupDuplicateChannelsUi()">Delete ' +
        dupPlan.deletable.length + ' duplicate' +
        (dupPlan.deletable.length === 1 ? '' : 's') +
        '</button></div></div></div>'
      : '';
    host.innerHTML = head + dupBanner + (rows.length
      ? '<div class="list">' + rows.map(channelRowHtml).join('') + '</div>'
      : '<p class="muted small ch-pad">' + esc(COPY.noChannelsYet) + '</p>');
  }

  /* ---------------- overlay screen ---------------- */

  function openChannelsScreen(view) {
    ui.view = view;
    var host = el('channels-screen');
    if (!host) return;
    host.classList.remove('hidden');
    renderChannelsScreen();
  }
  function closeChannelsScreen() {
    stopChannelListeners();
    ui.view = null;
    ui.channel = null;
    var host = el('channels-screen');
    if (host) { host.classList.add('hidden'); host.innerHTML = ''; }
    renderChannelsSection();
  }
  function renderChannelsScreen() {
    var host = el('channels-screen');
    if (!host || !ui.view) return;
    /* Preserve an in-progress composer draft across live updates. */
    var draftEl = el('ch-composer-input');
    var draft = draftEl ? draftEl.value : null;
    host.innerHTML = ui.view.kind === 'discover'
      ? discoverHtml() : channelHtml();
    if (draft !== null) {
      var again = el('ch-composer-input');
      if (again) again.value = draft;
    }
  }

  /* ---------------- discovery ---------------- */

  function openChannelsDiscover() {
    ensureStarted();
    openChannelsScreen({ kind: 'discover' });
    loadPublicChannels();
  }
  function loadPublicChannels() {
    var F = fb();
    if (!F || !F.user || !F.listenToPublicChannels) {
      ui.publicError = new Error(COPY.signIn);
      renderChannelsScreen();
      return;
    }
    if (ui.publicUnsub) return; /* one live discovery listener */
    try {
      ui.publicUnsub = F.listenToPublicChannels(function (docs, err) {
        if (err) {
          noteError(err);
          ui.publicError = err;
          ui.publicList = [];
        } else {
          ui.rulesPending = false;
          ui.publicError = null;
          ui.publicList = mergeChannels([docs]);
        }
        if (ui.view && ui.view.kind === 'discover') renderChannelsScreen();
        renderChannelsSection();
      });
    } catch (e) {
      noteError(e);
      ui.publicError = e;
      ui.publicList = [];
      renderChannelsScreen();
    }
  }
  function channelDiscoverSearch(value) {
    ui.discoverQuery = String(value || '');
    var host = el('ch-discover-list');
    if (host) host.innerHTML = discoverListHtml();
  }
  function discoverListHtml() {
    if (ui.rulesPending) {
      return '<div class="ch-banner">' + ic('info') + '<div>' +
        esc(COPY.rulesPending) + '</div></div>';
    }
    if (ui.publicList === null) {
      return '<p class="muted small ch-pad">Loading public channels…</p>';
    }
    if (ui.publicError) {
      return '<p class="muted small ch-pad">Could not load public channels: ' +
        esc(plainError(ui.publicError)) + '</p>';
    }
    var me = myUid();
    var rows = searchChannels(sortChannels(ui.publicList.filter(function (c) {
      return !isBlocked(c.ownerUid) || isChannelAdmin(c, me);
    }), loadLocal().muted), ui.discoverQuery);
    if (!rows.length) {
      return '<p class="muted small ch-pad">' +
        esc(ui.discoverQuery ? 'No public channels match that search.'
          : COPY.noPublicYet) + '</p>';
    }
    return rows.map(function (c) {
      var following = isFollower(c, me);
      var admin = isChannelAdmin(c, me);
      return '<div class="row ch-row" onclick="openChannel(\'' + esc(c._id) + '\')">' +
        channelAvatarHtml(c) +
        '<div class="body"><div class="top"><span class="name">' + esc(c.name) +
        '</span><span class="time">' +
        esc(followerCountLabel(c.followers.length)) + '</span></div>' +
        '<div class="sub">' + esc(c.description || c.lastPostPreview || 'Public channel') +
        '</div></div>' +
        (admin ? '<span class="ch-tag">Admin</span>'
          : following ? '<span class="ch-tag">Following</span>'
          : '<button class="btn-outline ch-small-btn" onclick="event.stopPropagation();' +
            'followChannelUi(\'' + esc(c._id) + '\')">Follow</button>') +
        '</div>';
    }).join('');
  }
  function discoverHtml() {
    return '<div class="ch-head"><button class="icon-btn" onclick="closeChannelsScreen()">' +
      ic('back') + '</button><div class="ch-head-body"><b>Discover channels</b>' +
      '<div class="muted small">Public channels anyone on Ksri can follow</div></div>' +
      '<button class="btn-outline ch-small-btn" onclick="openChannelCreate()">' +
      ic('plus') + ' Create</button></div>' +
      '<div class="ch-search"><input id="ch-discover-search" type="text" ' +
      'placeholder="Search public channels…" value="' + esc(ui.discoverQuery) +
      '" oninput="channelDiscoverSearch(this.value)"></div>' +
      '<div id="ch-discover-list" class="list">' + discoverListHtml() + '</div>' +
      '<h3 class="section-title">Private channel</h3>' +
      '<div class="ch-pad"><p class="muted small">Private channels are invite-only. ' +
      'Paste an invite link from a channel admin to follow one.</p>' +
      '<input id="ch-invite-input" type="text" placeholder="ksri://channel/…">' +
      '<button class="btn-primary" onclick="submitChannelInviteJoin()">Join with invite link</button></div>';
  }

  /* ---------------- one channel ---------------- */

  var channelUnsubs = [];
  function stopChannelListeners() {
    channelUnsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
    channelUnsubs = [];
  }
  function openChannel(id) {
    ensureStarted();
    stopChannelListeners();
    ui.channel = ui.mine.filter(function (c) { return c._id === id; })[0] ||
      (ui.publicList || []).filter(function (c) { return c._id === id; })[0] || null;
    ui.posts = [];
    ui.postsError = null;
    ui.followerDocs = null;
    ui.invite = undefined;
    openChannelsScreen({ kind: 'channel', id: id });
    var F = fb();
    if (!F || !F.user) return;
    if (F.listenToChannel) {
      channelUnsubs.push(F.listenToChannel(id, function (doc, err) {
        if (err) {
          noteError(err);
          if (!ui.channel) ui.postsError = err;
        } else if (doc) {
          ui.rulesPending = false;
          ui.channel = sanitizeChannel(doc);
          markSeen(id, ui.channel.lastPostAtMs || Date.now());
        } else if (!err) {
          ui.channel = null;
          ui.postsError = new Error('This channel no longer exists.');
        }
        renderChannelsScreen();
      }));
    }
    if (F.listenToChannelPosts) {
      channelUnsubs.push(F.listenToChannelPosts(id, function (docs, err) {
        if (err) {
          noteError(err);
          ui.postsError = err;
          ui.posts = [];
        } else {
          ui.postsError = null;
          ui.posts = (docs || []).map(sanitizePost).filter(Boolean)
            .sort(function (a, b) { return a.createdAtMs - b.createdAtMs; });
          if (ui.channel) markSeen(id, ui.channel.lastPostAtMs || Date.now());
        }
        renderChannelsScreen();
      }));
    }
    listenFollowers(id);
  }
  function listenFollowers(id) {
    var F = fb();
    if (!F || !F.listenToChannelFollowers) return;
    /* Only list follower docs when the rules will allow it: the
       list is visible, or I am an admin. Otherwise the count is
       the mirrored array length and no doomed query is run. The
       channel doc may not have loaded yet — retry once it does. */
    var c = ui.channel;
    if (c && !c.followerListVisible && !isChannelAdmin(c, myUid())) {
      ui.followerDocs = null;
      return;
    }
    channelUnsubs.push(F.listenToChannelFollowers(id, function (docs, err) {
      if (err) {
        /* A private list denies the query; that is the setting
           working, not an error to show. Rules-pending is already
           surfaced by the my-channels listener. */
        ui.followerDocs = null;
      } else {
        ui.followerDocs = (docs || []).filter(function (d) { return d && d.uid; });
      }
      renderChannelsScreen();
    }));
  }

  function postHtml(channel, post) {
    var me = myUid();
    var interact = canInteract(channel, me);
    var body = '';
    if (post.type === 'photo') {
      var src = null;
      var safe = appFn('safeMediaSrc');
      if (safe) src = safe(post.dataUrl, 'image');
      body = src
        ? '<img class="ch-post-img" src="' + src + '" alt="Channel photo">'
        : '<p class="muted small">Photo unavailable.</p>';
      if (post.text) body += '<p class="ch-post-text">' + esc(post.text) + '</p>';
    } else if (post.type === 'voice') {
      var asrc = null;
      var safeA = appFn('safeMediaSrc');
      if (safeA) asrc = safeA(post.dataUrl, 'audio');
      body = asrc
        ? '<audio class="ch-post-audio" controls preload="none" src="' + asrc + '"></audio>' +
          (post.voiceSecs ? '<span class="muted small"> ' + post.voiceSecs + 's</span>' : '')
        : '<p class="muted small">Voice note unavailable.</p>';
      if (post.text) body += '<p class="ch-post-text">' + esc(post.text) + '</p>';
    } else if (post.type === 'poll' && post.poll) {
      var res = pollResults(post, me);
      body = '<p class="ch-post-text"><b>' + ic('chart') + ' ' + esc(res.question) + '</b></p>' +
        res.options.map(function (o, i) {
          var mine = res.mine === i;
          return '<button class="ch-poll-opt' + (mine ? ' mine' : '') + '"' +
            (interact ? ' onclick="voteChannelPollUi(\'' + esc(channel._id) + '\',\'' +
              esc(post._id) + '\',' + i + ')"' : ' disabled') + '>' +
            '<span class="ch-poll-label">' + esc(o.text) + (mine ? ' ✓' : '') + '</span>' +
            '<span class="ch-poll-bar"><i style="width:' + o.pct + '%"></i></span>' +
            '<span class="muted small">' + o.votes + ' · ' + o.pct + '%</span></button>';
        }).join('') +
        '<p class="muted small">' + res.total + (res.total === 1 ? ' vote' : ' votes') +
        (interact ? ' · tap again to remove your vote' : '') + '</p>';
      if (post.text) body += '<p class="ch-post-text">' + esc(post.text) + '</p>';
    } else {
      body = '<p class="ch-post-text">' + esc(post.text) + '</p>';
    }
    var summary = reactionSummary(post, me);
    var reactRow = '<div class="ch-reactions">' + REACTIONS.map(function (e) {
      var found = summary.counts.filter(function (x) { return x.emoji === e; })[0];
      var n = found ? found.count : 0;
      return '<button class="ch-react' + (summary.mine === e ? ' mine' : '') + '"' +
        (interact
          ? ' onclick="reactChannelPost(\'' + esc(channel._id) + '\',\'' +
            esc(post._id) + '\',\'' + e + '\')"'
          : ' disabled') +
        ' title="React ' + e + '">' + e + (n ? ' ' + n : '') + '</button>';
    }).join('') + '</div>';
    var adminTools = isChannelAdmin(channel, me)
      ? '<button class="ch-icon-btn" title="Delete post" onclick="deleteChannelPostUi(\'' +
        esc(channel._id) + '\',\'' + esc(post._id) + '\')">' + ic('trash') + '</button>'
      : '';
    return '<article class="ch-post"><div class="ch-post-head">' +
      channelAvatarHtml(channel, 'sm') +
      '<div class="ch-head-body"><b>' + esc(channel.name) + '</b>' +
      '<div class="muted small">' + esc(post.authorName || 'Admin') +
      (post.createdAtMs ? ' · ' + esc(whenLabel(post.createdAtMs)) : '') +
      '</div></div>' + adminTools + '</div>' + body + reactRow + '</article>';
  }

  function channelHtml() {
    var c = ui.channel;
    var back = '<div class="ch-head"><button class="icon-btn" ' +
      'onclick="closeChannelsScreen()">' + ic('back') + '</button>';
    if (!c) {
      var msg = ui.rulesPending ? COPY.rulesPending
        : ui.postsError ? plainError(ui.postsError)
        : 'Loading channel…';
      return back + '<div class="ch-head-body"><b>Channel</b></div></div>' +
        '<p class="muted small ch-pad">' + esc(msg) + '</p>';
    }
    var me = myUid();
    if (isBlocked(c.ownerUid) && !isChannelAdmin(c, me)) {
      return back + '<div class="ch-head-body"><b>' + esc(c.name) + '</b></div></div>' +
        '<p class="muted small ch-pad">' + esc(COPY.blockedOwner) + '</p>';
    }
    var admin = isChannelAdmin(c, me);
    var following = isFollower(c, me);
    var count = followerCount(c, ui.followerDocs);
    var head = back + channelAvatarHtml(c) +
      '<div class="ch-head-body" onclick="openChannelInfo()"><b>' + esc(c.name) + '</b>' +
      '<div class="muted small">' + esc(followerCountLabel(count)) + ' · ' +
      (c.visibility === 'private' ? 'Private' : 'Public') +
      (admin ? ' · You are an admin' : '') + '</div></div>' +
      '<button class="icon-btn" title="' + (isMuted(c._id) ? 'Unmute' : 'Mute') +
      '" onclick="toggleChannelMute(\'' + esc(c._id) + '\')">' +
      ic(isMuted(c._id) ? 'bell-off' : 'bell') + '</button>' +
      '<button class="icon-btn" title="Channel info" onclick="openChannelInfo()">' +
      ic('info') + '</button></div>';
    var followBar = admin ? ''
      : '<div class="ch-follow-bar">' + (following
        ? '<span class="muted small">You follow this channel.</span>' +
          '<button class="btn-outline ch-small-btn" onclick="unfollowChannelUi(\'' +
          esc(c._id) + '\')">Unfollow</button>'
        : '<span class="muted small">' + (c.visibility === 'private'
            ? 'Private channel — you were invited.'
            : 'Follow to react, vote and see new posts in Updates.') + '</span>' +
          '<button class="btn-primary ch-small-btn" style="width:auto;margin:0" ' +
          'onclick="followChannelUi(\'' + esc(c._id) + '\')">Follow</button>') +
        '</div>';
    var desc = c.description
      ? '<p class="ch-desc">' + esc(c.description) + '</p>' : '';
    var postsHtml;
    if (ui.postsError && !ui.posts.length) {
      postsHtml = '<p class="muted small ch-pad">' +
        esc(ui.rulesPending ? COPY.rulesPending
          : 'Could not load posts: ' + plainError(ui.postsError)) + '</p>';
    } else if (!ui.posts.length) {
      postsHtml = '<p class="muted small ch-pad">' + (admin
        ? 'No posts yet. Post the first update below.'
        : 'No posts yet.') + '</p>';
    } else {
      postsHtml = ui.posts.map(function (p) { return postHtml(c, p); }).join('');
    }
    var composer = admin
      ? '<div class="ch-composer"><input id="ch-composer-input" type="text" ' +
        'placeholder="Post to ' + esc(c.name) + '…" maxlength="' + MAX_POST_TEXT + '" ' +
        'onkeydown="if(event.key===\'Enter\')channelPostText()">' +
        '<button class="icon-btn" title="Photo" onclick="document.getElementById(\'ch-photo-input\').click()">' +
        ic('image') + '</button>' +
        '<input id="ch-photo-input" type="file" accept="image/*" class="hidden" ' +
        'onchange="channelAttachPhoto(event)">' +
        '<button class="icon-btn" title="Voice note" id="ch-voice-btn" ' +
        'onclick="channelVoiceToggle()">' + ic('mic') + '</button>' +
        '<button class="icon-btn" title="Poll" onclick="openChannelPollCreator()">' +
        ic('chart') + '</button>' +
        '<button class="send-btn" title="Post" onclick="channelPostText()">' +
        ic('send') + '</button></div>' +
        '<p class="muted tiny ch-pad">' + esc(COPY.onlyAdminsPost) +
        ' Photos and voice notes are stored inline (about 675 KB max).</p>'
      : '<p class="muted small ch-pad">' + esc(COPY.onlyAdminsPost) +
        (canInteract(c, me) ? '' : ' ' + esc(COPY.followToReact)) + '</p>';
    return head + followBar + desc +
      '<div class="ch-posts">' + postsHtml + '</div>' + composer;
  }

  /* ---------------- follow / unfollow / mute ---------------- */

  function followChannelUi(id) {
    var F = fb();
    if (!F || !F.user || !F.followChannel) { toastError(COPY.signIn); return Promise.resolve(false); }
    return F.followChannel(id, myName()).then(function () {
      toast('Following channel');
      renderChannelsSection();
      if (ui.view) renderChannelsScreen();
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not follow this channel.');
      return false;
    });
  }
  function unfollowChannelUi(id) {
    var F = fb();
    if (!F || !F.user || !F.unfollowChannel) { toastError(COPY.signIn); return Promise.resolve(false); }
    return F.unfollowChannel(id).then(function () {
      toast('Unfollowed channel');
      renderChannelsSection();
      if (ui.view) renderChannelsScreen();
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not unfollow this channel.');
      return false;
    });
  }
  function toggleChannelMute(id) {
    var on = !isMuted(id);
    setMuted(id, on);
    toast(on ? 'Channel muted on this phone' : 'Channel unmuted');
    renderChannelsSection();
    if (ui.view) renderChannelsScreen();
  }

  /* ---------------- create / edit / delete ---------------- */

  function colorSwatchesHtml(selected, handler) {
    return '<div class="ch-swatches">' + COLORS.map(function (col) {
      return '<button type="button" class="ch-swatch' +
        (selected === col ? ' sel' : '') + '" style="background:' + col +
        '" title="Channel colour" onclick="' + handler + '(\'' + col + '\')"></button>';
    }).join('') + '</div>';
  }
  function openChannelCreate() {
    var F = fb();
    if (!F || !F.user) { toastError(COPY.signIn); return; }
    if (ui.rulesPending) { toastError(COPY.rulesPendingShort); return; }
    createDraft = { color: COLORS[0], icon: null, channelId: null };
    renderChannelCreate();
  }
  function renderChannelCreate(keep) {
    var openModal = appFn('openModal');
    if (!openModal) return;
    var name = keep && el('ch-create-name') ? el('ch-create-name').value : '';
    var desc = keep && el('ch-create-desc') ? el('ch-create-desc').value : '';
    openModal('<h3>' + ic('megaphone') + ' Create channel</h3>' +
      '<p class="muted small">Only admins post. Followers can react and vote. ' +
      esc(COPY.ownerNotCounted) + '</p>' +
      '<label>Channel name</label><input id="ch-create-name" type="text" maxlength="' +
      MAX_NAME + '" placeholder="e.g. Family updates" value="' + esc(name) + '">' +
      '<label>Description (optional)</label><input id="ch-create-desc" type="text" maxlength="' +
      MAX_DESCRIPTION + '" placeholder="What is this channel about?" value="' + esc(desc) + '">' +
      '<label>Colour (used with the channel initials)</label>' +
      colorSwatchesHtml(createDraft.color, 'setChannelCreateColor') +
      '<label>Icon photo (optional, replaces initials)</label>' +
      '<input id="ch-create-icon" type="file" accept="image/*" onchange="channelCreateIconPicked(event)">' +
      (createDraft.icon ? '<p class="muted small">Icon photo ready.</p>' : '') +
      '<label>Who can find and follow it?</label>' +
      '<select id="ch-create-visibility">' +
      '<option value="public">Public — listed in Discover, anyone can follow</option>' +
      '<option value="private">Private — invite link only</option></select>' +
      '<label class="ch-check"><input id="ch-create-list" type="checkbox" checked> ' +
      'Followers can see the follower list</label>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveChannelCreate()">Create channel</button></div>');
  }
  function setChannelCreateColor(col) {
    createDraft.color = validColor(col);
    renderChannelCreate(true);
  }
  function pickIcon(file, done) {
    if (!file) { done(null); return; }
    var reader = new FileReader();
    reader.onload = function () {
      var raw = String(reader.result || '');
      var compress = appFn('compressAvatarDataUrl');
      if (compress) {
        compress(raw, function (dataUrl) { done(validIcon(dataUrl)); });
      } else {
        done(validIcon(raw));
      }
    };
    reader.onerror = function () { done(null); };
    reader.readAsDataURL(file);
  }
  function channelCreateIconPicked(ev) {
    var file = ev && ev.target && ev.target.files && ev.target.files[0];
    pickIcon(file, function (icon) {
      createDraft.icon = icon;
      if (!icon) toastError('That icon photo is too large or could not be read.');
      renderChannelCreate(true);
    });
  }
  var createInFlight = false;
  function saveChannelCreate() {
    var F = fb();
    if (createInFlight) { toast('Creating the channel…'); return Promise.resolve(false); }
    if (!F || !F.user || !F.createChannel) { toastError(COPY.signIn); return Promise.resolve(false); }
    var checked = sanitizeChannelInput({
      name: el('ch-create-name') ? el('ch-create-name').value : '',
      description: el('ch-create-desc') ? el('ch-create-desc').value : '',
      icon: createDraft.icon,
      color: createDraft.color,
      visibility: el('ch-create-visibility') ? el('ch-create-visibility').value : 'public',
      followerListVisible: el('ch-create-list') ? el('ch-create-list').checked : true
    });
    if (!checked.ok) { toastError(checked.error); return Promise.resolve(false); }
    createInFlight = true;
    toast('Creating the channel…');
    /* One id per create attempt, kept across an unconfirmed
       timeout, so tapping Create again after a wedged
       connection can never duplicate the channel. */
    return F.createChannel(checked.data, createDraft.channelId || undefined)
      .then(function (id) {
      createInFlight = false;
      createDraft.channelId = null;
      var closeModal = appFn('closeModal');
      if (closeModal) closeModal();
      toast('Channel created');
      openChannel(id);
      if (checked.data.visibility === 'private') {
        toast('Create an invite link from channel info so people can follow.');
      }
      return true;
    }).catch(function (err) {
      createInFlight = false;
      if (err && err.channelId) createDraft.channelId = err.channelId;
      writeError(err, 'Could not create the channel.');
      return false;
    });
  }

  function openChannelInfo() {
    var c = ui.channel;
    var openModal = appFn('openModal');
    if (!c || !openModal) return;
    var me = myUid();
    var admin = isChannelAdmin(c, me);
    var owner = isChannelOwner(c, me);
    var count = followerCount(c, ui.followerDocs);
    var followerRows = '';
    if (Array.isArray(ui.followerDocs)) {
      followerRows = ui.followerDocs.length
        ? ui.followerDocs.map(function (d) {
            var nm = cleanText(d.displayName, 100) || 'Ksri user';
            var isAdmin = c.admins.indexOf(d.uid) !== -1;
            return '<div class="settings-row"><div style="flex:1;min-width:0">' +
              '<div class="lbl">' + esc(nm) + (isAdmin ? ' · Admin' : '') + '</div>' +
              '<div class="val">Following' +
              (d.joinedAt ? ' since ' + esc(whenLabel(tsMs(d.joinedAt))) : '') +
              '</div></div>' +
              (owner && !isAdmin
                ? '<button class="btn-link" style="width:auto;margin:0" ' +
                  'onclick="promoteChannelAdmin(\'' + esc(d.uid) + '\')">Make admin</button>'
                : owner && isAdmin && d.uid !== c.ownerUid
                ? '<button class="btn-link" style="width:auto;margin:0" ' +
                  'onclick="demoteChannelAdmin(\'' + esc(d.uid) + '\')">Remove admin</button>'
                : '') + '</div>';
          }).join('')
        : '<p class="muted small">No followers yet.</p>';
    } else {
      followerRows = '<p class="muted small">' + esc(COPY.privateList) + '</p>';
    }
    openModal('<h3>' + ic('megaphone') + ' ' + esc(c.name) + '</h3>' +
      (c.description ? '<p class="small">' + esc(c.description) + '</p>' : '') +
      '<p class="muted small">' + esc(followerCountLabel(count)) + ' · ' +
      (c.visibility === 'private' ? 'Private (invite only)' : 'Public') +
      ' · ' + esc(COPY.ownerNotCounted) + '</p>' +
      '<p class="muted small">' + esc(COPY.muteNote) + '</p>' +
      '<button class="menu-item" onclick="toggleChannelMute(\'' + esc(c._id) + '\');openChannelInfo()">' +
      ic(isMuted(c._id) ? 'bell' : 'bell-off') + ' ' +
      (isMuted(c._id) ? 'Unmute channel' : 'Mute channel') + '</button>' +
      (admin
        ? '<button class="menu-item" onclick="openChannelEdit()">' + ic('edit') +
          ' Edit channel</button>' +
          (c.visibility === 'private'
            ? '<button class="menu-item" onclick="openChannelInvite()">' + ic('link') +
              ' Invite link</button>'
            : '')
        : '') +
      '<h3 class="section-title" style="padding-left:0">Followers</h3>' + followerRows +
      (owner
        ? '<button class="btn-danger-outline" onclick="deleteChannelUi()">' +
          ic('trash') + ' Delete channel</button>'
        : '') +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
  }
  function openChannelEdit() {
    var c = ui.channel;
    if (!c || !isChannelAdmin(c, myUid())) {
      toastError('Only admins can edit this channel.');
      return;
    }
    editDraft = { color: c.color, icon: undefined };
    renderChannelEdit();
  }
  function renderChannelEdit(keep) {
    var c = ui.channel;
    var openModal = appFn('openModal');
    if (!c || !openModal) return;
    var name = keep && el('ch-edit-name') ? el('ch-edit-name').value : c.name;
    var desc = keep && el('ch-edit-desc') ? el('ch-edit-desc').value : c.description;
    openModal('<h3>' + ic('edit') + ' Edit channel</h3>' +
      '<label>Channel name</label><input id="ch-edit-name" type="text" maxlength="' +
      MAX_NAME + '" value="' + esc(name) + '">' +
      '<label>Description</label><input id="ch-edit-desc" type="text" maxlength="' +
      MAX_DESCRIPTION + '" value="' + esc(desc) + '">' +
      '<label>Colour</label>' + colorSwatchesHtml(editDraft.color, 'setChannelEditColor') +
      '<label>Icon photo (optional)</label>' +
      '<input id="ch-edit-icon" type="file" accept="image/*" onchange="channelEditIconPicked(event)">' +
      (c.icon || editDraft.icon
        ? '<button class="btn-link" onclick="clearChannelEditIcon()">Remove icon photo (use initials)</button>'
        : '') +
      '<label>Who can find and follow it?</label><select id="ch-edit-visibility">' +
      '<option value="public"' + (c.visibility === 'public' ? ' selected' : '') +
      '>Public — listed in Discover</option>' +
      '<option value="private"' + (c.visibility === 'private' ? ' selected' : '') +
      '>Private — invite link only (current followers keep access)</option></select>' +
      '<label class="ch-check"><input id="ch-edit-list" type="checkbox"' +
      (c.followerListVisible ? ' checked' : '') +
      '> Followers can see the follower list</label>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="openChannelInfo()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveChannelEdit()">Save</button></div>');
  }
  function setChannelEditColor(col) {
    editDraft.color = validColor(col);
    renderChannelEdit(true);
  }
  function channelEditIconPicked(ev) {
    var file = ev && ev.target && ev.target.files && ev.target.files[0];
    pickIcon(file, function (icon) {
      editDraft.icon = icon;
      if (!icon) toastError('That icon photo is too large or could not be read.');
      renderChannelEdit(true);
    });
  }
  function clearChannelEditIcon() {
    editDraft.icon = null;
    renderChannelEdit(true);
  }
  function saveChannelEdit() {
    var c = ui.channel;
    var F = fb();
    if (!c || !F || !F.updateChannelSettings) return Promise.resolve(false);
    var checked = sanitizeChannelInput({
      name: el('ch-edit-name') ? el('ch-edit-name').value : '',
      description: el('ch-edit-desc') ? el('ch-edit-desc').value : '',
      icon: editDraft.icon === undefined ? c.icon : editDraft.icon,
      color: editDraft.color,
      visibility: el('ch-edit-visibility') ? el('ch-edit-visibility').value : c.visibility,
      followerListVisible: el('ch-edit-list') ? el('ch-edit-list').checked : true
    });
    if (!checked.ok) { toastError(checked.error); return Promise.resolve(false); }
    return F.updateChannelSettings(c._id, checked.data).then(function () {
      ui.channel = sanitizeChannel(Object.assign({}, c, checked.data, { _id: c._id }));
      toast('Channel updated');
      /* The follower-list setting may now allow (or stop) listing. */
      stopChannelListeners();
      openChannel(c._id);
      openChannelInfo();
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not update the channel.');
      return false;
    });
  }

  var dupCleanupInFlight = false;
  function cleanupDuplicateChannelsUi() {
    var F = fb();
    if (dupCleanupInFlight) { toast('Deleting duplicates…'); return Promise.resolve(false); }
    if (!F || !F.user || !F.deleteChannel) {
      toastError(COPY.signIn); return Promise.resolve(false);
    }
    var plan = planDuplicateCleanup(ui.mine, myUid());
    if (!plan.deletable.length) {
      toast('No empty duplicate channels to delete.');
      return Promise.resolve(false);
    }
    var names = plan.keepers.map(function (c) { return c.name; })
      .filter(function (n, i, a) { return a.indexOf(n) === i; });
    var msg = 'Delete ' + plan.deletable.length + ' duplicate channel' +
      (plan.deletable.length === 1 ? '' : 's') + ' (' + names.join(', ') +
      ')? The oldest copy of each is kept. Only duplicates with no ' +
      'posts and no followers are deleted' +
      (plan.skipped.length
        ? '; ' + plan.skipped.length + ' duplicate' +
          (plan.skipped.length === 1 ? '' : 's') +
          ' with posts or followers will be skipped'
        : '') +
      '. This cannot be undone.';
    var doCleanup = function () {
      dupCleanupInFlight = true;
      var total = plan.deletable.length;
      var deleted = 0, failed = 0, unconfirmed = 0, firstErr = null;
      toast('Deleting ' + total + ' duplicate' +
        (total === 1 ? '' : 's') + '…');
      /* Independent concurrent deletes: one hung/failed delete
         must never block the rest (the old sequential chain
         stuck forever on the first wedged ack). Each delete is
         timeout-wrapped in firebase.js; already-gone counts as
         deleted (Firestore delete is idempotent). */
      var jobs = plan.deletable.map(function (c) {
        return F.deleteChannel(c._id).then(function () {
          deleted++;
          ui.mine = ui.mine.filter(function (x) { return x._id !== c._id; });
        }, function (err) {
          if (err && err.code === 'channel/unconfirmed') {
            unconfirmed++;
            ui.mine = ui.mine.filter(function (x) { return x._id !== c._id; });
          } else {
            failed++;
            if (!firstErr) firstErr = err;
          }
        }).then(function () {
          toast('Deleting duplicates… ' +
            (deleted + failed + unconfirmed) + ' of ' + total);
          renderChannelsSection();
        });
      });
      return Promise.all(jobs).then(function () {
        dupCleanupInFlight = false;
        var parts = [];
        if (deleted) parts.push('Deleted ' + deleted + ' duplicate' +
          (deleted === 1 ? '' : 's'));
        if (unconfirmed) parts.push(unconfirmed +
          ' not confirmed yet — they should disappear once the ' +
          'connection catches up; tapping Delete again is safe');
        if (failed) {
          var cls = classifyChannelError(firstErr);
          parts.push(failed + ' could not be deleted: ' +
            cls.message + cls.details);
        }
        toast(parts.join('. ') + '.');
        renderChannelsSection();
        return deleted > 0 || unconfirmed > 0;
      }, function () {
        dupCleanupInFlight = false;
        renderChannelsSection();
        return false;
      });
    };
    var confirm = appFn('confirmModal');
    if (confirm) { confirm(msg, doCleanup); return Promise.resolve(true); }
    return doCleanup();
  }
  function deleteChannelUi() {
    var c = ui.channel;
    var F = fb();
    if (!c || !isChannelOwner(c, myUid())) {
      toastError('Only the channel owner can delete the channel.');
      return Promise.resolve(false);
    }
    var confirm = appFn('confirmModal');
    var doDelete = function () {
      return F.deleteChannel(c._id).then(function () {
        var closeModal = appFn('closeModal');
        if (closeModal) closeModal();
        toast('Channel deleted');
        closeChannelsScreen();
        return true;
      }).catch(function (err) {
        if (err && err.code === 'channel/unconfirmed') {
          var closeModal2 = appFn('closeModal');
          if (closeModal2) closeModal2();
          toast('Delete not confirmed yet — the channel should ' +
            'disappear once the connection catches up.');
          closeChannelsScreen();
          return true;
        }
        writeError(err, 'Could not delete the channel.');
        return false;
      });
    };
    if (confirm) { confirm(COPY.deleteChannel, doDelete); return Promise.resolve(true); }
    return doDelete();
  }
  function setChannelAdmins(nextAdmins, doneMsg) {
    var c = ui.channel;
    var F = fb();
    if (!c || !F || !F.setChannelAdmins) return Promise.resolve(false);
    return F.setChannelAdmins(c._id, nextAdmins).then(function () {
      ui.channel.admins = nextAdmins;
      toast(doneMsg);
      openChannelInfo();
      renderChannelsScreen();
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not change admins.');
      return false;
    });
  }
  function promoteChannelAdmin(uid) {
    var c = ui.channel;
    if (!c || !isChannelOwner(c, myUid())) {
      toastError('Only the channel owner can make admins.');
      return Promise.resolve(false);
    }
    if (c.followers.indexOf(uid) === -1) {
      toastError('Only a follower can become an admin.');
      return Promise.resolve(false);
    }
    return setChannelAdmins(uidList(c.admins.concat([uid])), 'Admin added');
  }
  function demoteChannelAdmin(uid) {
    var c = ui.channel;
    if (!c || !isChannelOwner(c, myUid()) || uid === c.ownerUid) {
      toastError('The channel owner stays an admin.');
      return Promise.resolve(false);
    }
    return setChannelAdmins(
      c.admins.filter(function (u) { return u !== uid; }), 'Admin removed');
  }

  /* ---------------- invite link (private channels) ---------------- */

  function openChannelInvite() {
    var c = ui.channel;
    var F = fb();
    var openModal = appFn('openModal');
    if (!c || !openModal) return;
    if (!isChannelAdmin(c, myUid())) {
      toastError('Only admins can manage the invite link.');
      return;
    }
    openModal('<h3>' + ic('link') + ' Invite link — ' + esc(c.name) + '</h3>' +
      '<p class="muted small">Loading…</p>');
    if (!F || !F.getChannelInvite) { toastError(COPY.signIn); return; }
    F.getChannelInvite(c._id).then(function (invite) {
      ui.invite = invite || null;
      renderChannelInvite();
    }).catch(function (err) {
      noteError(err);
      openModal('<h3>' + ic('link') + ' Invite link</h3><p class="error">' +
        esc(isPermissionDenied(err) ? COPY.rulesPending
          : 'Could not load the invite link: ' + plainError(err)) + '</p>' +
        '<button class="btn-outline" style="width:100%" onclick="openChannelInfo()">Back</button>');
    });
  }
  function renderChannelInvite() {
    var c = ui.channel;
    var openModal = appFn('openModal');
    if (!c || !openModal) return;
    var link = ui.invite && ui.invite.token
      ? channelInviteLink(c._id, ui.invite.token) : null;
    openModal('<h3>' + ic('link') + ' Invite link — ' + esc(c.name) + '</h3>' +
      (link
        ? '<p class="small">Anyone with this link can follow this private channel. ' +
          'They paste it in Ksri under Updates → Channels → Discover → Private channel.</p>' +
          '<p class="small" style="word-break:break-all"><b>' + esc(link) + '</b></p>' +
          '<button class="btn-primary" onclick="copyChannelInviteLink()">Copy invite link</button>' +
          '<button class="btn-outline" style="width:100%" onclick="resetChannelInviteLink()">Reset link (old link stops working)</button>' +
          '<button class="btn-danger-outline" onclick="revokeChannelInviteLink()">Revoke link</button>'
        : '<p class="muted small">No invite link yet. Create one so people can follow ' +
          'this private channel.</p>' +
          '<button class="btn-primary" onclick="createChannelInviteLink()">Create invite link</button>') +
      '<button class="btn-outline" style="width:100%" onclick="openChannelInfo()">Back</button>');
  }
  function saveChannelInvite(token, doneMsg) {
    var c = ui.channel;
    var F = fb();
    if (!c || !F || !F.setChannelInvite) return Promise.resolve(false);
    return F.setChannelInvite(c._id, { token: token }).then(function () {
      ui.invite = token ? { token: token } : null;
      toast(doneMsg);
      renderChannelInvite();
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not save the invite link.');
      return false;
    });
  }
  function createChannelInviteLink() {
    var token = generateChannelToken();
    if (!token) { toastError('This device cannot create a secure invite link.'); return Promise.resolve(false); }
    return saveChannelInvite(token, 'Invite link created');
  }
  function resetChannelInviteLink() {
    var token = generateChannelToken();
    if (!token) { toastError('This device cannot create a secure invite link.'); return Promise.resolve(false); }
    return saveChannelInvite(token, 'Invite link reset — the old link no longer works');
  }
  function revokeChannelInviteLink() {
    return saveChannelInvite(null, 'Invite link revoked');
  }
  function copyChannelInviteLink() {
    var c = ui.channel;
    if (!c || !ui.invite || !ui.invite.token) { toast('Create an invite link first'); return; }
    var text = 'Follow my Ksri channel "' + c.name + '": open Ksri → Updates → ' +
      'Channels → Discover → Private channel, and paste this link:\n' +
      channelInviteLink(c._id, ui.invite.token);
    if (typeof navigator !== 'undefined' && navigator.clipboard &&
        navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        toast('Invite link copied');
      }).catch(function () { toast('Invite link: ' + text); });
    } else if (typeof navigator !== 'undefined' && navigator.share) {
      navigator.share({ text: text }).catch(function () { /* cancelled */ });
    } else {
      toast('Invite link: ' + text);
    }
  }
  function submitChannelInviteJoin() {
    var input = el('ch-invite-input');
    return joinChannelWithInvite(input ? input.value : '');
  }
  function joinChannelWithInvite(text) {
    var parsed = parseChannelInviteLink(text);
    if (!parsed) {
      toastError('That does not look like a Ksri channel invite link. Paste the whole ksri://channel/… link.');
      return Promise.resolve(false);
    }
    var F = fb();
    if (!F || !F.user || !F.requestChannelJoin || !F.followChannel) {
      toastError(COPY.signIn);
      return Promise.resolve(false);
    }
    var already = ui.mine.filter(function (c) { return c._id === parsed.channelId; })[0];
    if (already && canInteract(already, myUid())) {
      openChannel(parsed.channelId);
      toast('You already follow this channel');
      return Promise.resolve(true);
    }
    /* The join-request doc proves the token to the rules; the
       follow batch then succeeds only while that token is current.
       A private channel's name stays hidden until the follow lands
       — the rules do not let a non-follower read the channel doc. */
    return F.requestChannelJoin(parsed.channelId, parsed.token, myName())
      .then(function () { return F.followChannel(parsed.channelId, myName()); })
      .then(function () {
        toast('You now follow this channel');
        openChannel(parsed.channelId);
        return true;
      }).catch(function (err) {
        noteError(err);
        if (isPermissionDenied(err)) {
          toastError('That invite link did not work. It may have been reset or revoked, ' +
            'the channel owner may have blocked you, or Channels may need the latest ' +
            'Firestore rules published.');
        } else {
          toastError('Could not join: ' + plainError(err));
        }
        return false;
      });
  }

  /* ---------------- posting (admins only) ---------------- */

  function guardCanPost() {
    var c = ui.channel;
    if (!c) return false;
    if (!canPost(c, myUid())) {
      toastError(COPY.onlyAdminsPost);
      return false;
    }
    return true;
  }
  var postInFlight = false;
  function publishPost(input) {
    var c = ui.channel;
    var F = fb();
    if (postInFlight) { toast('Posting…'); return Promise.resolve(false); }
    if (!guardCanPost()) return Promise.resolve(false);
    var checked = sanitizePostInput(input);
    if (!checked.ok) { toastError(checked.error); return Promise.resolve(false); }
    if (!F || !F.createChannelPost) { toastError(COPY.signIn); return Promise.resolve(false); }
    var data = checked.data;
    data.authorName = myName();
    postInFlight = true;
    return F.createChannelPost(c._id, data).then(function () {
      postInFlight = false;
      var inputEl = el('ch-composer-input');
      if (inputEl) inputEl.value = '';
      toast('Posted to ' + c.name);
      return true;
    }).catch(function (err) {
      postInFlight = false;
      writeError(err, 'Could not post.');
      return false;
    });
  }
  function channelPostText() {
    var input = el('ch-composer-input');
    return publishPost({ type: 'text', text: input ? input.value : '' });
  }
  function channelAttachPhoto(ev) {
    if (!guardCanPost()) return;
    var file = ev && ev.target && ev.target.files && ev.target.files[0];
    if (ev && ev.target) ev.target.value = '';
    if (!file) return;
    var caption = el('ch-composer-input') ? el('ch-composer-input').value : '';
    var reader = new FileReader();
    reader.onload = function () {
      var raw = String(reader.result || '');
      var compress = appFn('compressImageDataUrl');
      var done = function (dataUrl) {
        publishPost({ type: 'photo', text: caption, dataUrl: dataUrl });
      };
      if (compress) compress(raw, done); else done(raw);
    };
    reader.onerror = function () { toastError('That photo could not be read.'); };
    reader.readAsDataURL(file);
  }
  function channelVoiceToggle() {
    if (!guardCanPost()) return Promise.resolve(false);
    if (voiceRec) {
      var rec = voiceRec;
      voiceRec = null;
      try { rec.recorder.stop(); } catch (e) { /* already stopped */ }
      return Promise.resolve(true);
    }
    if (typeof MediaRecorder === 'undefined' ||
        typeof navigator === 'undefined' || !navigator.mediaDevices ||
        !navigator.mediaDevices.getUserMedia) {
      toastError('Voice recording is not available in this WebView — use the installed app.');
      return Promise.resolve(false);
    }
    return navigator.mediaDevices.getUserMedia({ audio: true }).then(function (stream) {
      var chunks = [];
      var recorder;
      try {
        recorder = new MediaRecorder(stream, { audioBitsPerSecond: 32000 });
      } catch (e) {
        recorder = new MediaRecorder(stream);
      }
      var started = Date.now();
      voiceRec = { recorder: recorder, stream: stream };
      recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) chunks.push(e.data);
      };
      recorder.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var btn = el('ch-voice-btn');
        if (btn) btn.classList.remove('ch-recording');
        var blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' });
        var secs = Math.round((Date.now() - started) / 1000);
        var reader = new FileReader();
        reader.onload = function () {
          publishPost({
            type: 'voice',
            text: el('ch-composer-input') ? el('ch-composer-input').value : '',
            dataUrl: String(reader.result || ''),
            voiceSecs: secs
          });
        };
        reader.readAsDataURL(blob);
      };
      recorder.start();
      var btn = el('ch-voice-btn');
      if (btn) btn.classList.add('ch-recording');
      toast('Recording voice note — tap the mic again to post it.');
      return true;
    }).catch(function () {
      toastError('Microphone permission is needed to record a voice note.');
      return false;
    });
  }
  function openChannelPollCreator() {
    if (!guardCanPost()) return;
    var openModal = appFn('openModal');
    if (!openModal) return;
    var inputs = '';
    for (var i = 1; i <= 4; i++) {
      inputs += '<label>Option ' + i + (i > 2 ? ' (optional)' : '') + '</label>' +
        '<input class="ch-poll-opt-input" type="text" maxlength="' +
        MAX_POLL_OPTION + '" placeholder="Option ' + i + '">';
    }
    openModal('<h3>' + ic('chart') + ' Channel poll</h3>' +
      '<p class="muted small">Followers vote once each; counts come from their ' +
      'recorded votes.</p>' +
      '<label>Question</label><input id="ch-poll-q" type="text" maxlength="' +
      MAX_POLL_QUESTION + '" placeholder="e.g. When should we meet?">' + inputs +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="saveChannelPoll()">Post poll</button></div>');
  }
  function saveChannelPoll() {
    var q = el('ch-poll-q') ? el('ch-poll-q').value : '';
    var opts = [];
    if (typeof document !== 'undefined' && document.querySelectorAll) {
      var nodes = document.querySelectorAll('.ch-poll-opt-input');
      for (var i = 0; i < nodes.length; i++) opts.push(nodes[i].value);
    }
    return publishPost({
      type: 'poll', text: '',
      poll: { question: q, options: opts.filter(function (o) { return cleanText(o, MAX_POLL_OPTION); }) }
    }).then(function (ok) {
      if (ok) {
        var closeModal = appFn('closeModal');
        if (closeModal) closeModal();
      }
      return ok;
    });
  }
  function deleteChannelPostUi(channelId, postId) {
    var c = ui.channel;
    var F = fb();
    if (!c || !isChannelAdmin(c, myUid())) {
      toastError('Only admins can delete channel posts.');
      return Promise.resolve(false);
    }
    var confirm = appFn('confirmModal');
    var doDelete = function () {
      return F.deleteChannelPost(channelId, postId).then(function () {
        ui.posts = ui.posts.filter(function (p) { return p._id !== postId; });
        renderChannelsScreen();
        toast('Post deleted');
        return true;
      }).catch(function (err) {
        writeError(err, 'Could not delete the post.');
        return false;
      });
    };
    if (confirm) { confirm('Delete this post for everyone?', doDelete); return Promise.resolve(true); }
    return doDelete();
  }

  /* ---------------- reactions & poll votes ---------------- */

  function reactChannelPost(channelId, postId, emoji) {
    var c = ui.channel;
    var F = fb();
    if (REACTIONS.indexOf(emoji) === -1) return Promise.resolve(false);
    if (!c || !canInteract(c, myUid())) {
      toastError(COPY.followToReact);
      return Promise.resolve(false);
    }
    var post = ui.posts.filter(function (p) { return p._id === postId; })[0];
    var mine = post ? reactionSummary(post, myUid()).mine : null;
    var next = mine === emoji ? null : emoji; /* tap again to remove */
    return F.reactToChannelPost(channelId, postId, next).then(function () {
      if (post) {
        if (next) post.reactions[myUid()] = next;
        else delete post.reactions[myUid()];
        renderChannelsScreen();
      }
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not react.');
      return false;
    });
  }
  function voteChannelPollUi(channelId, postId, idx) {
    var c = ui.channel;
    var F = fb();
    if (!c || !canInteract(c, myUid())) {
      toastError(COPY.followToReact);
      return Promise.resolve(false);
    }
    var post = ui.posts.filter(function (p) { return p._id === postId; })[0];
    var res = post ? pollResults(post, myUid()) : null;
    var next = res && res.mine === idx ? null : idx;
    return F.voteChannelPoll(channelId, postId, next).then(function () {
      if (post) {
        if (next === null) delete post.pollVotes[myUid()];
        else post.pollVotes[myUid()] = next;
        renderChannelsScreen();
      }
      return true;
    }).catch(function (err) {
      writeError(err, 'Could not vote.');
      return false;
    });
  }

  /* ---------------- exports ---------------- */

  var api = {
    COPY: COPY,
    REACTIONS: REACTIONS,
    COLORS: COLORS,
    MAX_MEDIA_CHARS: MAX_MEDIA_CHARS,
    sanitizeChannelInput: sanitizeChannelInput,
    sanitizeChannel: sanitizeChannel,
    sanitizePostInput: sanitizePostInput,
    classifyChannelError: classifyChannelError,
    planDuplicateCleanup: planDuplicateCleanup,
    sanitizePost: sanitizePost,
    sanitizePoll: sanitizePoll,
    isChannelAdmin: isChannelAdmin,
    isChannelOwner: isChannelOwner,
    isFollower: isFollower,
    canPost: canPost,
    canInteract: canInteract,
    canReadChannel: canReadChannel,
    followerCount: followerCount,
    followerCountLabel: followerCountLabel,
    reactionSummary: reactionSummary,
    pollResults: pollResults,
    channelInviteLink: channelInviteLink,
    parseChannelInviteLink: parseChannelInviteLink,
    searchChannels: searchChannels,
    sortChannels: sortChannels,
    mergeChannels: mergeChannels,
    channelInitials: channelInitials,
    postPreview: postPreview,
    renderChannelsSection: renderChannelsSection,
    _ui: ui
  };

  if (global) {
    global.KsriChannels = api;
    /* Inline onclick handlers (app.js convention: globals). */
    global.renderChannelsSection = renderChannelsSection;
    global.retryChannels = retryChannels;
    global.openChannelsDiscover = openChannelsDiscover;
    global.closeChannelsScreen = closeChannelsScreen;
    global.channelDiscoverSearch = channelDiscoverSearch;
    global.openChannel = openChannel;
    global.openChannelCreate = openChannelCreate;
    global.setChannelCreateColor = setChannelCreateColor;
    global.channelCreateIconPicked = channelCreateIconPicked;
    global.saveChannelCreate = saveChannelCreate;
    global.openChannelInfo = openChannelInfo;
    global.openChannelEdit = openChannelEdit;
    global.setChannelEditColor = setChannelEditColor;
    global.channelEditIconPicked = channelEditIconPicked;
    global.clearChannelEditIcon = clearChannelEditIcon;
    global.saveChannelEdit = saveChannelEdit;
    global.deleteChannelUi = deleteChannelUi;
    global.cleanupDuplicateChannelsUi = cleanupDuplicateChannelsUi;
    global.promoteChannelAdmin = promoteChannelAdmin;
    global.demoteChannelAdmin = demoteChannelAdmin;
    global.openChannelInvite = openChannelInvite;
    global.createChannelInviteLink = createChannelInviteLink;
    global.resetChannelInviteLink = resetChannelInviteLink;
    global.revokeChannelInviteLink = revokeChannelInviteLink;
    global.copyChannelInviteLink = copyChannelInviteLink;
    global.submitChannelInviteJoin = submitChannelInviteJoin;
    global.joinChannelWithInvite = joinChannelWithInvite;
    global.followChannelUi = followChannelUi;
    global.unfollowChannelUi = unfollowChannelUi;
    global.toggleChannelMute = toggleChannelMute;
    global.channelPostText = channelPostText;
    global.channelAttachPhoto = channelAttachPhoto;
    global.channelVoiceToggle = channelVoiceToggle;
    global.openChannelPollCreator = openChannelPollCreator;
    global.saveChannelPoll = saveChannelPoll;
    global.deleteChannelPostUi = deleteChannelPostUi;
    global.reactChannelPost = reactChannelPost;
    global.voteChannelPollUi = voteChannelPollUi;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
