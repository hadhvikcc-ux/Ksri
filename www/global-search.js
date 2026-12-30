/* ============================================================
   Ksri global search — www/global-search.js
   (docs/GLOBAL_SEARCH.md)

   A pure search engine over data the coordinator hands it, plus
   HTML-string render helpers. It reads no app state, no
   Firestore and no DOM at search time, so it is testable in
   Node and cannot break chat rendering.

   Why it exists: the existing chat-list search
   (toggleGlobalSearch/chatMatches in app.js) only narrows the
   chat list — it never shows the matching messages. In-chat
   search (onInChatSearchInput) searches one open chat, locally
   plus a bounded server scan. This module is the missing
   middle: one query across every chat and channel whose
   messages are already loaded on this phone, newest first,
   with a snippet around the match. Tapping a result is the
   coordinator's job (data-action attributes, see below);
   for chats it should call the existing
   jumpToMessage(chatId, messageId), which already loads
   history context and highlights the message.

   Honest scope (COPY.scope, shown in the UI): this searches
   messages loaded on this phone only. Very old history that
   has not been loaded (loadOlderMessages / in-chat server
   scan) will not appear, and this module never pretends
   otherwise. It performs no network or Firestore reads.

   Privacy: locked chats are EXCLUDED unless the caller passes
   { includeLocked: true } (coordinator: only when
   state.unlocked). Showing locked message text in search
   results would defeat the lock. Deleted, deleted-for-me
   (_hiddenForMe), view-once and the synthetic 'preview'
   message are always excluded. Archived chats ARE searched
   (result.chatArchived marks them), matching how archived
   chats remain readable in the app.

   Data shapes accepted (the app's real shapes, audited
   2026-12-20):
   - chats: [{ id, name, isGroup, archived, locked, messages? }]
     (state.chats; messages embedded as app.js keeps them)
   - messagesByChat: { chatId: [message, ...] } — optional;
     merged with chat.messages and de-duplicated by id, so the
     coordinator may pass either or both.
   - message: { id, from: 'me'|name, senderId?, text, time (ms),
     type: 'text'|'image'|'video'|'voice'|'file'|'poll'|…,
     fileName, fileKind, deleted, _hiddenForMe, viewOnce,
     sticker, poll: { question, options: [{text}] } }
     (mapRealMessage / msg() in app.js)
   - channels: [{ _id|id, name }] (sanitizeChannel in
     channels.js)
   - channelPosts: { channelId: [post, ...] } or a flat array
     of posts each carrying channelId. Post:
     { _id|id, authorName, type: 'text'|'photo'|'voice'|'poll',
     text, voiceSecs, poll, createdAtMs | createdAt | time }
     (sanitizePost in channels.js; raw Firestore timestamps
     with toMillis()/seconds are also understood.)
   Only channels/posts the caller passes are searched — this
   module cannot see channels whose posts were never loaded,
   and the scope copy says so.

   Filters: 'all' | 'text' | 'media' | 'links'.
   - all:   any message/post whose text, file name or poll
            text matches the query.
   - text:  matching messages that are not media (captions on
            media are found under all/media, not here).
   - media: image/video/voice/file messages (channel photo/
            voice posts). Stickers are not media here, matching
            localChatMedia in app.js. With an empty query this
            browses recent media; with a query the caption or
            file name must also match.
   - links: messages whose text contains an http(s):// or
            www. link (same detection as localChatMedia).
            Empty query browses recent links.
   Empty query with 'all'/'text' returns no results (there is
   nothing to match); the render helpers show the scope note.

   Matching is a case-insensitive substring match. There is no
   stemming, fuzzy matching or ranking beyond recency: results
   are newest first, ties broken by id so output is
   deterministic. Results are bounded (default 100, hard cap
   500); searchAllDetailed reports total/truncated so the UI
   can say "showing newest 100 of N" truthfully.

   Render helpers return HTML strings using existing app
   classes (menu-item, search-result, chip, muted…) and
   data-action attributes for coordinator wiring — no inline
   onclick, no new CSS needed:
     data-action="global-search-open"
       data-kind="message"     data-chat-id data-message-id
       data-kind="channel-post" data-channel-id data-post-id
         (data-message-id also carries the post id)
     data-action="global-search-filter" data-filter="all|…"
   All user text is escaped before interpolation, including in
   the <mark>-highlighted snippet (escape segments, then wrap).

   Load order: before app.js (like connection.js). App globals
   (esc/todayLabel/nowTime) are read at call time via window.*
   with local fallbacks, so Node tests need no app.

   Browser:  window.KsriGlobalSearch
   Node:     const GS = require('./global-search.js')
   ============================================================ */
(function (global) {
  'use strict';

  var FILTERS = ['all', 'text', 'media', 'links'];
  var DEFAULT_LIMIT = 100;
  var MAX_LIMIT = 500;
  var SNIPPET_BEFORE = 60;
  var SNIPPET_AFTER = 80;

  var COPY = {
    scope: 'Searches messages loaded on this phone. Very old ' +
      'history that has not been loaded yet may not appear — ' +
      'open a chat and search inside it to look further back.',
    scopeShort: 'Messages loaded on this phone only — very old ' +
      'unloaded history may not appear.',
    placeholder: 'Search messages, media and links…',
    emptyQuery: 'Type to search across your chats and channels.',
    noResults: 'No loaded messages match. Very old history ' +
      'that has not been loaded on this phone will not appear.',
    truncated: 'Showing the newest {shown} of {total} matches.',
    filters: { all: 'All', text: 'Text', media: 'Media', links: 'Links' },
    mediaLabels: {
      image: 'Photo', video: 'Video', voice: 'Voice message',
      file: 'File'
    }
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalizeFilter(filter) {
    if (isObj(filter)) filter = filter.filter;
    var f = str(filter).toLowerCase();
    return FILTERS.indexOf(f) !== -1 ? f : 'all';
  }

  function normalizeLimit(v) {
    var n = Math.floor(Number(v));
    if (!isFinite(n) || n <= 0) return DEFAULT_LIMIT;
    return Math.min(n, MAX_LIMIT);
  }

  /* Milliseconds from the shapes the app actually stores:
     message.time (ms number), post.createdAtMs, or a raw
     Firestore timestamp ({toMillis()} / {seconds}). */
  function tsMs(v) {
    if (typeof v === 'number' && isFinite(v)) return v;
    if (v && typeof v.toMillis === 'function') {
      var ms = v.toMillis();
      return (typeof ms === 'number' && isFinite(ms)) ? ms : 0;
    }
    if (v && typeof v.seconds === 'number') return v.seconds * 1000;
    return 0;
  }

  var LINK_RE = /(https?:\/\/|www\.)[^\s<>"']+/i;
  function hasLink(text) { return LINK_RE.test(str(text)); }
  function extractLinks(text) {
    var found = str(text).match(/(https?:\/\/|www\.)[^\s<>"']+/gi);
    return found || [];
  }

  /* Media kind for a chat message or channel post, or null.
     Mirrors localChatMedia in app.js: image (not sticker),
     video, voice, and files of any fileKind. Channel posts use
     type 'photo'/'voice'. */
  function mediaKindOf(m) {
    if (!isObj(m)) return null;
    var type = str(m.type).toLowerCase();
    var kind = str(m.fileKind).toLowerCase();
    if (type === 'image' || type === 'photo') {
      return m.sticker ? null : 'image';
    }
    if (type === 'video') return 'video';
    if (type === 'voice' || type === 'audio') return 'voice';
    if (type === 'file') {
      if (kind === 'image') return 'image';
      if (kind === 'video') return 'video';
      if (kind === 'audio') return 'voice';
      return 'file';
    }
    return null;
  }
  function isMediaMessage(m) { return mediaKindOf(m) !== null; }

  /* Searchable fields of a message/post, in match-priority
     order. Poll question/options are searchable text. */
  function searchFields(m) {
    var fields = [];
    if (str(m.text)) fields.push({ field: 'text', text: str(m.text) });
    if (str(m.fileName)) {
      fields.push({ field: 'fileName', text: str(m.fileName) });
    }
    if (isObj(m.poll)) {
      var parts = [str(m.poll.question)];
      (Array.isArray(m.poll.options) ? m.poll.options : [])
        .forEach(function (o) { parts.push(str(isObj(o) ? o.text : o)); });
      var pollText = parts.filter(Boolean).join(' · ');
      if (pollText) fields.push({ field: 'poll', text: pollText });
    }
    return fields;
  }

  /* Plain-text snippet with match context. Returns the snippet
     plus where the match sits inside it (for <mark> rendering
     without re-searching). Whitespace is collapsed so a
     multi-line message renders as one result row, like the
     in-chat search rows. */
  function makeSnippet(text, query) {
    var flat = str(text).replace(/\s+/g, ' ').trim();
    var q = str(query).trim();
    if (!q) {
      var head = flat.slice(0, SNIPPET_BEFORE + SNIPPET_AFTER);
      return {
        snippet: head + (flat.length > head.length ? '…' : ''),
        matchStart: -1, matchLength: 0
      };
    }
    var idx = flat.toLowerCase().indexOf(q.toLowerCase());
    if (idx === -1) {
      var h = flat.slice(0, SNIPPET_BEFORE + SNIPPET_AFTER);
      return {
        snippet: h + (flat.length > h.length ? '…' : ''),
        matchStart: -1, matchLength: 0
      };
    }
    var start = Math.max(0, idx - SNIPPET_BEFORE);
    var end = Math.min(flat.length, idx + q.length + SNIPPET_AFTER);
    var prefix = start > 0 ? '…' : '';
    var suffix = end < flat.length ? '…' : '';
    return {
      snippet: prefix + flat.slice(start, end) + suffix,
      matchStart: prefix.length + (idx - start),
      matchLength: q.length
    };
  }

  /* Escaped snippet HTML with the match wrapped in <mark>.
     Segments are escaped separately, so message text can never
     inject markup through the highlight. */
  function snippetHtml(result) {
    var s = str(result && result.snippet);
    var start = result ? result.matchStart : -1;
    var len = result ? result.matchLength : 0;
    if (typeof start !== 'number' || start < 0 || !len ||
        start + len > s.length) {
      return esc(s);
    }
    return esc(s.slice(0, start)) + '<mark>' +
      esc(s.slice(start, start + len)) + '</mark>' +
      esc(s.slice(start + len));
  }

  function senderNameOf(m) {
    if (m.from === 'me') return 'You';
    if (str(m.from) && m.from !== 'other') return str(m.from);
    if (str(m.senderName)) return str(m.senderName);
    if (str(m.authorName)) return str(m.authorName);
    return 'Ksri user';
  }

  function displayTextOf(m, mediaKind) {
    var fields = searchFields(m);
    if (fields.length) return fields[0];
    if (mediaKind) {
      return { field: 'media', text: COPY.mediaLabels[mediaKind] || 'Media' };
    }
    return { field: 'text', text: '' };
  }

  function excludedMessage(m) {
    return !isObj(m) || !m.id || m.id === 'preview' ||
      !!m.deleted || !!m._hiddenForMe || !!m.viewOnce;
  }

  /* Does one message/post belong in this filter+query?
     Returns { field, text } of the matching/display field, or
     null. Empty query only browses media/links. */
  function matchMessage(m, q, filter) {
    var mediaKind = mediaKindOf(m);
    var link = hasLink(m.text);
    if (filter === 'media' && !mediaKind) return null;
    if (filter === 'links' && !link) return null;
    if (filter === 'text' && mediaKind) return null;
    if (!q) {
      if (filter === 'media' || filter === 'links') {
        return displayTextOf(m, mediaKind);
      }
      return null;
    }
    var ql = q.toLowerCase();
    var fields = searchFields(m);
    for (var i = 0; i < fields.length; i++) {
      if (fields[i].text.toLowerCase().indexOf(ql) !== -1) {
        return fields[i];
      }
    }
    return null;
  }

  function toResult(kind, container, m, matched, filter) {
    var mediaKind = mediaKindOf(m);
    var snip = makeSnippet(matched.text, matched.query);
    var r = {
      kind: kind, /* 'message' | 'channel-post' */
      messageId: str(m.id || m._id),
      snippet: snip.snippet,
      matchStart: snip.matchStart,
      matchLength: snip.matchLength,
      matchField: matched.field,
      timestamp: tsMs(m.time != null ? m.time
        : (m.createdAtMs != null ? m.createdAtMs : m.createdAt)),
      senderName: senderNameOf(m),
      mediaKind: mediaKind,
      hasLink: hasLink(m.text),
      type: str(m.type) || 'text'
    };
    if (kind === 'message') {
      r.chatId = str(container.id);
      r.chatName = str(container.name) || 'Chat';
      r.containerName = r.chatName;
      r.chatArchived = !!container.archived;
      r.isGroup = !!container.isGroup;
    } else {
      r.channelId = str(container._id || container.id);
      r.channelName = str(container.name) || 'Channel';
      r.containerName = r.channelName;
      r.postId = r.messageId;
    }
    return r;
  }

  /* ---------------- the search ---------------- */

  /* searchAllDetailed(data, query, filterOrOptions)
     filterOrOptions: 'all'|'text'|'media'|'links' or
     { filter, limit, includeLocked }.
     Returns { results, total, truncated, query, filter, scope }.
     `total` counts every match before the limit is applied. */
  function searchAllDetailed(data, query, filterOrOptions) {
    var opts = isObj(filterOrOptions) ? filterOrOptions : {};
    var filter = normalizeFilter(filterOrOptions);
    var limit = normalizeLimit(opts.limit);
    var includeLocked = !!opts.includeLocked;
    var q = str(query).trim();
    var d = isObj(data) ? data : {};
    var results = [];

    /* --- chats --- */
    var chats = Array.isArray(d.chats) ? d.chats : [];
    var byChat = isObj(d.messagesByChat) ? d.messagesByChat : {};
    var seenChatIds = {};
    chats.forEach(function (chat) {
      if (!isObj(chat) || !chat.id) return;
      seenChatIds[str(chat.id)] = true;
      if (chat.locked && !includeLocked) return;
      var seenMsg = {};
      var lists = [];
      if (Array.isArray(byChat[chat.id])) lists.push(byChat[chat.id]);
      if (Array.isArray(chat.messages)) lists.push(chat.messages);
      lists.forEach(function (list) {
        list.forEach(function (m) {
          if (excludedMessage(m) || seenMsg[str(m.id)]) return;
          seenMsg[str(m.id)] = true;
          var matched = matchMessage(m, q, filter);
          if (!matched) return;
          matched.query = q;
          results.push(toResult('message', chat, m, matched, filter));
        });
      });
    });
    /* messagesByChat entries for chats not in `chats` are
       ignored on purpose: without the chat we cannot show a
       name, honour its lock, or jump to it. */

    /* --- channels --- */
    var channels = Array.isArray(d.channels) ? d.channels : [];
    var channelById = {};
    channels.forEach(function (c) {
      if (isObj(c) && (c._id || c.id)) channelById[str(c._id || c.id)] = c;
    });
    var postsByChannel = {};
    if (Array.isArray(d.channelPosts)) {
      d.channelPosts.forEach(function (p) {
        if (!isObj(p) || !p.channelId) return;
        var cid = str(p.channelId);
        if (!postsByChannel[cid]) postsByChannel[cid] = [];
        postsByChannel[cid].push(p);
      });
    } else if (isObj(d.channelPosts)) {
      postsByChannel = d.channelPosts;
    }
    Object.keys(postsByChannel).forEach(function (cid) {
      var channel = channelById[cid];
      if (!channel) return; /* unknown channel: cannot open it */
      var list = Array.isArray(postsByChannel[cid])
        ? postsByChannel[cid] : [];
      var seenPost = {};
      list.forEach(function (p) {
        if (!isObj(p) || !(p._id || p.id) || p.deleted) return;
        var pid = str(p._id || p.id);
        if (seenPost[pid]) return;
        seenPost[pid] = true;
        var matched = matchMessage(p, q, filter);
        if (!matched) return;
        matched.query = q;
        results.push(toResult('channel-post', channel, p, matched, filter));
      });
    });

    /* Newest first; id tie-break keeps order deterministic. */
    results.sort(function (a, b) {
      if (b.timestamp !== a.timestamp) return b.timestamp - a.timestamp;
      return str(b.messageId).localeCompare(str(a.messageId));
    });

    var total = results.length;
    return {
      results: results.slice(0, limit),
      total: total,
      truncated: total > limit,
      limit: limit,
      query: q,
      filter: filter,
      scope: COPY.scope
    };
  }

  /* searchAll(data, query, filter) -> [result, ...]
     The spec'd entry point. Use searchAllDetailed when the UI
     needs total/truncated for an honest "showing X of Y". */
  function searchAll(data, query, filter) {
    return searchAllDetailed(data, query, filter).results;
  }

  /* ---------------- render helpers ---------------- */

  function whenLabel(ms) {
    if (!ms) return '';
    var day = (global && typeof global.todayLabel === 'function')
      ? global.todayLabel(ms) : '';
    var time = (global && typeof global.nowTime === 'function')
      ? global.nowTime(ms) : '';
    /* Compact: "Today 4:28 pm" / "Yesterday 9:54 pm" /
       "29/11/26" — the full "29/11/2026 10:35 pm" pushed
       result rows off the right edge on hadhvik's phone. */
    if (day === 'Today' || day === 'Yesterday') {
      return (day + ' ' + str(time)).trim();
    }
    try {
      var d = new Date(ms);
      var p = function (n) { return ('0' + n).slice(-2); };
      return p(d.getDate()) + '/' + p(d.getMonth() + 1) + '/' +
        String(d.getFullYear()).slice(-2);
    } catch (e) { return str(day); }
  }

  function kindLabel(r) {
    if (r.mediaKind) return COPY.mediaLabels[r.mediaKind] || 'Media';
    if (r.hasLink) return 'Link';
    if (r.type === 'poll') return 'Poll';
    return '';
  }

  function resultRowHtml(r) {
    if (!isObj(r)) return '';
    var isPost = r.kind === 'channel-post';
    var label = kindLabel(r);
    return '<button class="menu-item search-result global-search-result" ' +
      'data-action="global-search-open" data-kind="' + esc(r.kind) + '"' +
      (isPost
        ? ' data-channel-id="' + esc(r.channelId) +
          '" data-post-id="' + esc(r.postId || r.messageId) + '"'
        : ' data-chat-id="' + esc(r.chatId) + '"') +
      ' data-message-id="' + esc(r.messageId) + '">' +
      '<span class="gs-top"><b class="gs-name">' +
      esc(r.containerName || '') + '</b>' +
      (isPost ? '<span class="muted tiny gs-tag">Channel</span>' : '') +
      (r.chatArchived ? '<span class="muted tiny gs-tag">Archived</span>' : '') +
      '<span class="muted tiny gs-when">' +
      esc(whenLabel(r.timestamp)) + '</span></span>' +
      '<span class="muted small gs-sub">' + esc(r.senderName || '') +
      (label ? ' · ' + esc(label) : '') + '</span>' +
      '<span class="gs-snippet">' + snippetHtml(r) + '</span></button>';
  }

  function filterChipsHtml(activeFilter) {
    var active = normalizeFilter(activeFilter);
    return '<div class="global-search-filters" role="tablist">' +
      FILTERS.map(function (f) {
        return '<button class="chip' + (f === active ? ' active' : '') +
          '" data-action="global-search-filter" data-filter="' + f +
          '" role="tab" aria-selected="' + (f === active) + '">' +
          esc(COPY.filters[f]) + '</button>';
      }).join('') + '</div>';
  }

  function scopeHtml() {
    return '<p class="muted tiny global-search-scope">' +
      esc(COPY.scope) + '</p>';
  }

  /* resultsHtml(resultsOrDetailed, opts?)
     Accepts the array from searchAll or the object from
     searchAllDetailed. opts: { query, filter } for empty-state
     copy when a bare array is passed. */
  function resultsHtml(resultsOrDetailed, opts) {
    var o = isObj(opts) ? opts : {};
    var detailed = isObj(resultsOrDetailed) &&
      Array.isArray(resultsOrDetailed.results)
      ? resultsOrDetailed : null;
    var results = detailed ? detailed.results
      : (Array.isArray(resultsOrDetailed) ? resultsOrDetailed : []);
    var query = detailed ? detailed.query : str(o.query).trim();
    var filter = normalizeFilter(detailed ? detailed.filter : o.filter);
    var html = scopeHtml();
    if (!results.length) {
      var msg = (!query && (filter === 'all' || filter === 'text'))
        ? COPY.emptyQuery : COPY.noResults;
      return html + '<p class="muted small" style="padding:10px 14px">' +
        esc(msg) + '</p>';
    }
    if (detailed && detailed.truncated) {
      html += '<p class="muted tiny" style="padding:8px 14px 0">' +
        esc(COPY.truncated
          .replace('{shown}', String(results.length))
          .replace('{total}', String(detailed.total))) + '</p>';
    }
    return html + results.map(resultRowHtml).join('');
  }

  /* Whole panel (chips + results) for a coordinator-owned
     container. The search input itself stays coordinator-owned
     so focus/caret handling matches the existing chat search. */
  function panelHtml(detailed) {
    var d = isObj(detailed) ? detailed : { results: [], filter: 'all' };
    return filterChipsHtml(d.filter) + resultsHtml(d);
  }

  var api = {
    COPY: COPY,
    FILTERS: FILTERS.slice(),
    DEFAULT_LIMIT: DEFAULT_LIMIT,
    MAX_LIMIT: MAX_LIMIT,
    searchAll: searchAll,
    searchAllDetailed: searchAllDetailed,
    normalizeFilter: normalizeFilter,
    mediaKindOf: mediaKindOf,
    isMediaMessage: isMediaMessage,
    hasLink: hasLink,
    extractLinks: extractLinks,
    makeSnippet: makeSnippet,
    snippetHtml: snippetHtml,
    resultRowHtml: resultRowHtml,
    resultsHtml: resultsHtml,
    filterChipsHtml: filterChipsHtml,
    scopeHtml: scopeHtml,
    panelHtml: panelHtml,
    esc: esc
  };
  global.KsriGlobalSearch = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
