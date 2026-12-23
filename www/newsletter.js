/* ============================================================
   Ksri Newsletter — www/newsletter.js
   (docs/NEWSLETTER.md)

   A separate News button in the floating pill opens a daily
   newsletter screen built from three public sources hadhvik
   named: TLDR AI, AI Secret and The Rundown Tech. Each item
   is a headline plus ONE short paragraph, the source name
   and time, a Listen button (shared speech controls) and a
   "Read original" link. A calendar month grid browses past
   days saved on the phone; search covers the saved archive.

   How the news arrives (honest route): the module fetches
   each source's PUBLIC RSS feed on open (and on Refresh):
     TLDR AI          https://tldr.tech/api/rss/ai
     AI Secret        https://aisecret.us/rss/
     The Rundown Tech https://rss.beehiiv.com/feeds/ctnE3y0pqX.xml
   No login, no paywall bypass — only what the publishers
   put in their public feeds. If a feed refuses the app's
   direct request (some sites block cross-origin reads),
   the same public feed is retried through a public feed
   proxy (api.allorigins.win, then api.rss2json.com); only
   the feed address is sent there. If every route fails,
   that source is shown as unavailable with a Retry button
   and the saved archive is shown with its last-updated
   time. News is never invented.

   Summaries are EXTRACTIVE, made by code from the feed text
   itself (first meaningful paragraph / "The Rundown:" line,
   condensed to a short paragraph). There is no on-device
   AI and no AI-written summary; the screen labels them
   "condensed from the source". TLDR AI's feed carries only
   each issue's headline list, so its card names the issue's
   topics and links to the full issue — stated on the card.
   Sponsor sections in The Rundown Tech are skipped.

   The feeds carry recent past issues too, so a refresh
   backfills the calendar archive. Items are cached on the
   phone by date under ksri_newsletter_v1 (own key, capped
   at 90 days), so past days read offline. The archive is
   deliberately NOT in the complete backup: it can be
   re-fetched, and it would bloat every backup file.

   Lazy-loaded on first open (cold start unaffected).
   Wiring: mount(container, opts) with delegated
   click/input listeners inside the container (data-action
   attributes; no inline onclick). opts: { speak, toast,
   openLink, storage, fetchFn, now, autoRefresh }.

   Browser:  window.KsriNewsletter
   Node:     const N = require('./newsletter.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_newsletter_v1';
  var MAX_DAYS = 90;
  var MAX_ITEMS_PER_DAY = 30;
  var MAX_ISSUES_PER_SOURCE = 21;
  var MAX_STORIES_PER_ISSUE = 6;
  var SUMMARY_MAX = 320;

  var SOURCES = [
    { id: 'tldr-ai', name: 'TLDR AI', kind: 'tldr',
      feed: 'https://tldr.tech/api/rss/ai', site: 'https://tldr.tech/ai' },
    { id: 'ai-secret', name: 'AI Secret', kind: 'post',
      feed: 'https://aisecret.us/rss/', site: 'https://aisecret.us/' },
    { id: 'rundown-tech', name: 'The Rundown Tech', kind: 'rundown',
      feed: 'https://rss.beehiiv.com/feeds/ctnE3y0pqX.xml',
      site: 'https://tech.therundown.ai/' }
  ];

  var COPY = {
    condensed: 'Short summaries condensed automatically from each ' +
      'source\u2019s public feed \u2014 not AI-written. Tap ' +
      '\u201CRead original\u201D for the full story.',
    tldrNote: 'TLDR AI\u2019s feed lists each issue\u2019s topics; ' +
      'open the original for its full brief.',
    unavailable: 'Could not reach this source. Your saved days ' +
      'below still work offline.',
    offline: 'Showing saved news. Connect to the internet and ' +
      'tap Refresh for today\u2019s issues.',
    emptyDay: 'No saved newsletter for this day yet. Newsletters ' +
      'publish on weekdays, so weekends and holidays may stay empty.',
    archiveNote: 'Saved on this phone for up to 90 days.'
  };

  /* ---------------- small helpers ---------------- */

  function str(v) { return v == null ? '' : String(v); }
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }

  function esc(s) {
    if (global && typeof global.esc === 'function') return global.esc(s);
    return str(s).replace(/[&<>\"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function decodeEntities(s) {
    return str(s)
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/&#x([0-9a-fA-F]+);/g, function (m, h) {
        try { return String.fromCodePoint(parseInt(h, 16)); }
        catch (e) { return m; }
      })
      .replace(/&#(\d+);/g, function (m, d) {
        try { return String.fromCodePoint(parseInt(d, 10)); }
        catch (e) { return m; }
      })
      .replace(/&nbsp;/gi, ' ')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&#39;/g, "'")
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&amp;/gi, '&');
  }

  /* HTML -> plain text. Block ends become spaces so sentences
     from neighbouring paragraphs do not fuse together. */
  function stripTags(html) {
    return decodeEntities(str(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<\/(p|div|li|h[1-6]|tr|blockquote)>/gi, ' ')
      .replace(/<[^>]+>/g, ' '))
      .replace(/\s+/g, ' ')
      .trim();
  }

  function stripEmoji(s) {
    return str(s)
      .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /* One short paragraph: whole sentences up to the cap, never
     a mid-word cut. Extractive only — the words are the
     source's own, shortened. */
  function condense(text, max) {
    var clean = stripTags(text);
    var cap = max || SUMMARY_MAX;
    if (clean.length <= cap) return clean;
    var sentences = clean.match(/[^.!?]+[.!?]+["\u201D']?\s*/g) || [];
    var out = '';
    for (var i = 0; i < sentences.length; i++) {
      if ((out + sentences[i]).length > cap) break;
      out += sentences[i];
    }
    out = out.trim();
    if (out.length >= 80) return out;
    var cut = clean.slice(0, cap);
    var lastSpace = cut.lastIndexOf(' ');
    return (lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim() + '\u2026';
  }

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* Local calendar date key for a timestamp (the phone's day,
     which is the day the reader experiences). */
  function dateKey(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' +
      pad2(d.getDate());
  }

  function parseDateKey(key) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str(key));
    if (!m) return null;
    return { y: +m[1], m: +m[2] - 1, d: +m[3] };
  }

  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday',
    'Friday', 'Saturday'];

  function prettyDate(key, todayKey) {
    var p = parseDateKey(key);
    if (!p) return key;
    var d = new Date(p.y, p.m, p.d);
    var label = DAYS[d.getDay()] + ', ' + p.d + ' ' + MONTHS[p.m] +
      ' ' + p.y;
    if (key === todayKey) return 'Today \u00B7 ' + label;
    return label;
  }

  function timeLabel(ts) {
    var d = new Date(ts);
    if (isNaN(d.getTime())) return '';
    var h = d.getHours();
    var suffix = h >= 12 ? 'pm' : 'am';
    var h12 = h % 12 || 12;
    return h12 + ':' + pad2(d.getMinutes()) + ' ' + suffix;
  }

  function slugId(sourceId, link, headline) {
    var base = sourceId + '|' + link + '|' + headline;
    var hash = 0;
    for (var i = 0; i < base.length; i++) {
      hash = ((hash << 5) - hash + base.charCodeAt(i)) | 0;
    }
    return sourceId + ':' + (hash >>> 0).toString(36);
  }

  /* ---------------- feed parsing ---------------- */

  function tagText(block, tag) {
    var re = new RegExp('<' + tag + '(?:\\s[^>]*)?>([\\s\\S]*?)</' +
      tag + '>', 'i');
    var m = re.exec(block);
    return m ? decodeEntities(m[1]).trim() : '';
  }

  function itemLink(block) {
    var link = tagText(block, 'link');
    if (link) return link;
    var m = /<link[^>]*href=["']([^"']+)["']/i.exec(block);
    if (m) return decodeEntities(m[1]).trim();
    var guid = tagText(block, 'guid');
    return /^https?:\/\//i.test(guid) ? guid : '';
  }

  /* Raw feed entries: { title, link, ts, description, content }.
     Regex-based so the same parser runs in Node tests and the
     WebView; feeds are machine-generated RSS 2.0. */
  function parseFeedEntries(xml) {
    var text = str(xml);
    var blocks = text.match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) ||
      text.match(/<entry(?:\s[^>]*)?>[\s\S]*?<\/entry>/gi) || [];
    var entries = [];
    blocks.forEach(function (block) {
      var title = stripTags(tagText(block, 'title'));
      var link = itemLink(block);
      if (!title || !link) return;
      var dateText = tagText(block, 'pubDate') ||
        tagText(block, 'published') || tagText(block, 'updated') ||
        tagText(block, 'dc:date');
      var ts = Date.parse(dateText);
      entries.push({
        title: title,
        link: link,
        ts: isNaN(ts) ? 0 : ts,
        description: tagText(block, 'description') ||
          tagText(block, 'summary'),
        content: tagText(block, 'content:encoded') ||
          tagText(block, 'content')
      });
    });
    return entries;
  }

  /* The Rundown Tech: each issue's stories are <h4> headings
     under <h6> section labels, each followed by a
     "The Rundown: ..." paragraph. Sponsor sections
     ("TOGETHER WITH ...", "PRESENTED BY ...") are skipped. */
  function rundownStories(html) {
    var stories = [];
    var sections = str(html).split(/<h6[^>]*>/i);
    sections.forEach(function (section) {
      var labelEnd = section.indexOf('</h6>');
      var label = labelEnd >= 0
        ? stripTags(section.slice(0, labelEnd)).toUpperCase() : '';
      if (/TOGETHER WITH|PRESENTED BY|SPONSORED/.test(label)) return;
      var body = labelEnd >= 0 ? section.slice(labelEnd + 5) : section;
      var re = /<h4[^>]*>([\s\S]*?)<\/h4>([\s\S]*?)(?=<h4[^>]*>|<h3[^>]*>|$)/gi;
      var m;
      while ((m = re.exec(body)) !== null &&
             stories.length < MAX_STORIES_PER_ISSUE) {
        var headline = stripEmoji(stripTags(m[1]));
        if (!headline) continue;
        var href = /href=["']([^"']+)["']/i.exec(m[1]);
        var para = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(m[2]);
        var summary = para ? condense(stripTags(para[1])
          .replace(/^The Rundown:\s*/i, '')) : '';
        if (!summary) continue;
        stories.push({
          headline: headline,
          summary: summary,
          link: href ? decodeEntities(href[1]) : ''
        });
      }
    });
    return stories;
  }

  /* AI Secret / generic post: first meaningful paragraphs,
     skipping greetings and sign-offs. */
  function postSummary(entry) {
    var fromDesc = condense(entry.description);
    if (fromDesc.length >= 80) return fromDesc;
    var paras = str(entry.content).match(/<p[^>]*>[\s\S]*?<\/p>/gi) || [];
    var picked = [];
    for (var i = 0; i < paras.length && picked.join(' ').length < SUMMARY_MAX; i++) {
      var t = stripTags(paras[i]);
      if (t.length < 40) continue;
      if (/^(hi|hello|welcome|good morning|dear)\b/i.test(t)) continue;
      if (/unsubscribe|join (free|now)|sign up/i.test(t)) continue;
      picked.push(t);
      if (picked.join(' ').length >= 160) break;
    }
    return condense(picked.join(' ') || fromDesc);
  }

  /* One feed entry -> zero or more news items for its date. */
  function entryToItems(source, entry) {
    if (!entry.ts) return [];
    var date = dateKey(entry.ts);
    if (!date) return [];
    function make(headline, summary, link) {
      return {
        id: slugId(source.id, link || entry.link, headline),
        source: source.id,
        sourceName: source.name,
        headline: headline,
        summary: summary,
        link: link || entry.link,
        issueLink: entry.link,
        date: date,
        ts: entry.ts
      };
    }
    if (source.kind === 'rundown') {
      var stories = rundownStories(entry.content || entry.description);
      if (stories.length) {
        return stories.map(function (s) {
          return make(s.headline, s.summary, s.link || entry.link);
        });
      }
      /* Fall through to a single issue card if the layout
         changes — honest, never blank. */
    }
    if (source.kind === 'tldr') {
      var topics = entry.title.split(',').map(function (t) {
        return stripEmoji(t);
      }).filter(Boolean);
      var headline = topics.slice(0, 2).join(', ') +
        (topics.length > 2 ? ' and more' : '');
      var summary = 'In this issue: ' + topics.join('; ') +
        '. Open the original for the full TLDR AI brief.';
      return [make(headline || entry.title, condense(summary, 360),
        entry.link)];
    }
    var sum = postSummary(entry);
    if (!sum) return [];
    return [make(stripEmoji(entry.title), sum, entry.link)];
  }

  function entriesToItems(source, entries) {
    var items = [];
    entries.slice(0, MAX_ISSUES_PER_SOURCE).forEach(function (entry) {
      entryToItems(source, entry).forEach(function (item) {
        items.push(item);
      });
    });
    return items;
  }

  /* rss2json fallback shape -> same entries. */
  function rss2jsonEntries(json) {
    var data = isObj(json) ? json : null;
    if (!data || !Array.isArray(data.items)) return [];
    return data.items.map(function (it) {
      var ts = Date.parse(str(it.pubDate));
      return {
        title: stripTags(it.title),
        link: str(it.link),
        ts: isNaN(ts) ? 0 : ts,
        description: str(it.description),
        content: str(it.content)
      };
    }).filter(function (e) { return e.title && e.link; });
  }

  /* ---------------- archive state ---------------- */

  function emptyState() {
    return { days: {}, lastRefresh: 0, sourceStatus: {}, read: {} };
  }

  function normalizeState(raw) {
    var state = emptyState();
    if (!isObj(raw)) return state;
    if (isObj(raw.days)) {
      Object.keys(raw.days).forEach(function (key) {
        if (!parseDateKey(key)) return;
        var day = raw.days[key];
        var items = isObj(day) && Array.isArray(day.items)
          ? day.items.filter(function (it) {
              return isObj(it) && it.headline && it.summary && it.link;
            }).slice(0, MAX_ITEMS_PER_DAY).map(function (it) {
              /* Bound stored field sizes: a corrupt archive
                 must not bloat localStorage forever. */
              var copy = {};
              Object.keys(it).forEach(function (k) { copy[k] = it[k]; });
              copy.headline = str(it.headline).slice(0, 300);
              copy.summary = str(it.summary).slice(0, 600);
              copy.link = str(it.link).slice(0, 500);
              return copy;
            }) : [];
        if (items.length) state.days[key] = { items: items };
      });
    }
    state.lastRefresh = Number(raw.lastRefresh) || 0;
    if (isObj(raw.sourceStatus)) state.sourceStatus = raw.sourceStatus;
    if (isObj(raw.read)) {
      /* Prune read marks to items still in the archive, so
         the map cannot grow for the life of the install. */
      var liveIds = {};
      Object.keys(state.days).forEach(function (date) {
        state.days[date].items.forEach(function (it) { liveIds[it.id] = true; });
      });
      Object.keys(raw.read).forEach(function (id) {
        if (liveIds[id]) state.read[id] = true;
      });
    }
    return state;
  }

  /* Merge freshly fetched items: for each date+source the
     fresh copy replaces the saved one; other sources and
     days are kept. Prunes beyond MAX_DAYS (oldest first). */
  function mergeItems(state, items) {
    var next = normalizeState(state);
    var touched = {};
    items.forEach(function (item) {
      touched[item.date + '|' + item.source] = true;
    });
    Object.keys(next.days).forEach(function (date) {
      next.days[date].items = next.days[date].items.filter(function (it) {
        return !touched[date + '|' + it.source];
      });
      if (!next.days[date].items.length) delete next.days[date];
    });
    items.forEach(function (item) {
      if (!next.days[item.date]) next.days[item.date] = { items: [] };
      var list = next.days[item.date].items;
      if (!list.some(function (it) { return it.id === item.id; }) &&
          list.length < MAX_ITEMS_PER_DAY) {
        list.push(item);
      }
    });
    var dates = Object.keys(next.days).sort();
    while (dates.length > MAX_DAYS) {
      delete next.days[dates.shift()];
    }
    return next;
  }

  function latestDate(state) {
    var dates = Object.keys(state.days).sort();
    return dates.length ? dates[dates.length - 1] : '';
  }

  function searchArchive(state, query) {
    var q = str(query).trim().toLowerCase();
    if (!q) return [];
    var results = [];
    Object.keys(state.days).sort().reverse().forEach(function (date) {
      state.days[date].items.forEach(function (item) {
        var hay = (item.headline + ' ' + item.summary + ' ' +
          item.sourceName).toLowerCase();
        if (hay.indexOf(q) >= 0) results.push(item);
      });
    });
    return results.slice(0, 50);
  }

  /* Month grid: array of weeks, each 7 cells
     { key, day, inMonth, hasItems, isToday, isSelected }. */
  function calendarGrid(year, month, state, todayKey, selectedKey) {
    var first = new Date(year, month, 1);
    var start = new Date(year, month, 1 - first.getDay());
    var weeks = [];
    for (var w = 0; w < 6; w++) {
      var week = [];
      for (var d = 0; d < 7; d++) {
        var date = new Date(start.getFullYear(), start.getMonth(),
          start.getDate() + w * 7 + d);
        var key = dateKey(date.getTime());
        week.push({
          key: key,
          day: date.getDate(),
          inMonth: date.getMonth() === month,
          hasItems: !!(state && state.days[key]),
          isToday: key === todayKey,
          isSelected: key === selectedKey
        });
      }
      weeks.push(week);
      var last = week[6];
      var lp = parseDateKey(last.key);
      if (lp && lp.m !== month && w >= 3) break;
    }
    return weeks;
  }

  /* ---------------- fetching ---------------- */

  function feedRoutes(source) {
    return [
      { url: source.feed, kind: 'xml' },
      { url: 'https://api.allorigins.win/raw?url=' +
          encodeURIComponent(source.feed), kind: 'xml' },
      { url: 'https://api.rss2json.com/v1/api.json?rss_url=' +
          encodeURIComponent(source.feed), kind: 'json' }
    ];
  }

  function fetchText(fetchFn, url) {
    var attempt;
    try {
      attempt = fetchFn(url);
    } catch (e) {
      return Promise.reject(e);
    }
    return Promise.resolve(attempt).then(function (res) {
      if (!res || res.ok === false) {
        throw new Error('feed request failed');
      }
      if (typeof res.text === 'function') return res.text();
      return str(res);
    });
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (!done) { done = true; reject(new Error('timed out')); }
      }, ms);
      promise.then(function (v) {
        if (!done) { done = true; clearTimeout(timer); resolve(v); }
      }, function (e) {
        if (!done) { done = true; clearTimeout(timer); reject(e); }
      });
    });
  }

  /* Try direct, then public proxies. Resolves
     { items, route } or rejects when every route fails. */
  function fetchSource(source, fetchFn) {
    var routes = feedRoutes(source);
    function tryRoute(i) {
      if (i >= routes.length) {
        return Promise.reject(new Error(source.name + ' unavailable'));
      }
      return withTimeout(fetchText(fetchFn, routes[i].url), 20000)
        .then(function (text) {
          var entries;
          if (routes[i].kind === 'json') {
            entries = rss2jsonEntries(JSON.parse(text));
          } else {
            entries = parseFeedEntries(text);
          }
          var items = entriesToItems(source, entries);
          if (!items.length) throw new Error('no items in feed');
          return { items: items, route: i === 0 ? 'direct' : 'proxy' };
        })
        .catch(function () { return tryRoute(i + 1); });
    }
    return tryRoute(0);
  }

  /* ---------------- rendering ---------------- */

  function itemHtml(item, read) {
    return '<article class="news-card' + (read ? ' news-read' : '') +
      '" data-news-id="' + esc(item.id) + '">' +
      '<div class="news-card-head">' +
        (read ? '' : '<span class="news-dot" aria-label="Unread"></span>') +
        '<h4 class="news-headline">' + esc(item.headline) + '</h4>' +
      '</div>' +
      '<p class="news-summary">' + esc(item.summary) + '</p>' +
      '<p class="news-meta">' + esc(item.sourceName) +
        (item.ts ? ' \u00B7 ' + esc(timeLabel(item.ts)) : '') + '</p>' +
      '<div class="news-actions">' +
        '<button class="news-btn" data-action="news-listen" data-id="' +
          esc(item.id) + '">Listen</button>' +
        '<button class="news-btn news-btn-primary" ' +
          'data-action="news-open" data-id="' + esc(item.id) +
          '">Read original</button>' +
      '</div></article>';
  }

  function sourceStatusHtml(state) {
    return '<div class="news-sources">' + SOURCES.map(function (s) {
      var st = state.sourceStatus[s.id];
      var label = s.name;
      if (st && st.ok) label += ' \u2713';
      else if (st) label += ' \u2014 unavailable';
      return '<span class="news-source-chip' +
        (st && !st.ok ? ' news-source-down' : '') + '">' +
        esc(label) + '</span>';
    }).join('') + '</div>';
  }

  /* ---------------- mount ---------------- */

  function defaultStorage() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : null;
    } catch (e) { return null; }
  }

  function loadState(storage) {
    try {
      var raw = storage && storage.getItem(STORAGE_KEY);
      return normalizeState(raw ? JSON.parse(raw) : null);
    } catch (e) { return emptyState(); }
  }

  function saveState(storage, state) {
    if (!storage) return;
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      /* Quota: drop the oldest half of the archive and retry
         once, so today still saves. */
      try {
        var dates = Object.keys(state.days).sort();
        dates.slice(0, Math.ceil(dates.length / 2)).forEach(function (d) {
          delete state.days[d];
        });
        storage.setItem(STORAGE_KEY, JSON.stringify(state));
      } catch (e2) { /* archive stays in memory for this session */ }
    }
  }

  function mount(container, opts) {
    opts = opts || {};
    var storage = opts.storage || defaultStorage();
    var fetchFn = opts.fetchFn ||
      (typeof fetch !== 'undefined' ? fetch : null);
    var nowFn = opts.now || function () { return Date.now(); };
    var state = loadState(storage);
    var todayKey = dateKey(nowFn());
    var today = parseDateKey(todayKey);
    var view = {
      mode: 'day',
      date: state.days[todayKey] ? todayKey
        : (latestDate(state) || todayKey),
      calYear: today ? today.y : 2026,
      calMonth: today ? today.m : 0,
      query: '',
      refreshing: false,
      message: ''
    };
    var destroyed = false;

    function findItem(id) {
      var found = null;
      Object.keys(state.days).forEach(function (date) {
        state.days[date].items.forEach(function (it) {
          if (it.id === id) found = it;
        });
      });
      return found;
    }

    function markRead(id) {
      if (!state.read[id]) {
        state.read[id] = true;
        saveState(storage, state);
      }
    }

    function dayHtml() {
      var day = state.days[view.date];
      var html = '<h3 class="news-date">' +
        esc(prettyDate(view.date, todayKey)) + '</h3>';
      if (!day || !day.items.length) {
        html += '<p class="muted news-empty">' + esc(COPY.emptyDay) +
          '</p>';
        var latest = latestDate(state);
        if (latest && latest !== view.date) {
          html += '<button class="news-btn" data-action="news-day" ' +
            'data-id="' + esc(latest) + '">Open latest saved day (' +
            esc(prettyDate(latest, todayKey)) + ')</button>';
        }
        return html;
      }
      SOURCES.forEach(function (source) {
        var items = day.items.filter(function (it) {
          return it.source === source.id;
        });
        if (!items.length) return;
        html += '<h4 class="news-source-title">' + esc(source.name) +
          '</h4>';
        if (source.kind === 'tldr') {
          html += '<p class="muted small news-note">' +
            esc(COPY.tldrNote) + '</p>';
        }
        items.forEach(function (item) {
          html += itemHtml(item, !!state.read[item.id]);
        });
      });
      return html;
    }

    function calendarHtml() {
      var weeks = calendarGrid(view.calYear, view.calMonth, state,
        todayKey, view.date);
      var html = '<div class="news-cal-head">' +
        '<button class="news-btn" data-action="news-cal-prev" ' +
          'aria-label="Previous month">\u2039</button>' +
        '<b>' + esc(MONTHS[view.calMonth] + ' ' + view.calYear) +
          '</b>' +
        '<button class="news-btn" data-action="news-cal-next" ' +
          'aria-label="Next month">\u203A</button></div>' +
        '<div class="news-cal-grid" role="grid">';
      ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(function (d) {
        html += '<span class="news-cal-dow">' + d + '</span>';
      });
      weeks.forEach(function (week) {
        week.forEach(function (cell) {
          html += '<button class="news-cal-day' +
            (cell.inMonth ? '' : ' news-cal-out') +
            (cell.isToday ? ' news-cal-today' : '') +
            (cell.isSelected ? ' news-cal-selected' : '') +
            '" data-action="news-day" data-id="' + esc(cell.key) +
            '" aria-label="' + esc(prettyDate(cell.key, todayKey)) +
            '">' + cell.day +
            (cell.hasItems ? '<span class="news-cal-dot"></span>' : '') +
            '</button>';
        });
      });
      html += '</div><p class="muted small news-note">' +
        esc(COPY.archiveNote) +
        ' A dot means that day\u2019s newsletter is saved.</p>';
      return html;
    }

    function searchHtml() {
      var results = searchArchive(state, view.query);
      if (!view.query.trim()) {
        return '<p class="muted news-empty">Search headlines and ' +
          'summaries across every saved day.</p>';
      }
      if (!results.length) {
        return '<p class="muted news-empty">No saved news matches ' +
          '\u201C' + esc(view.query) + '\u201D.</p>';
      }
      var html = '';
      var lastDate = '';
      results.forEach(function (item) {
        if (item.date !== lastDate) {
          lastDate = item.date;
          html += '<h4 class="news-source-title">' +
            esc(prettyDate(item.date, todayKey)) + '</h4>';
        }
        html += itemHtml(item, !!state.read[item.id]);
      });
      return html;
    }

    function render() {
      if (destroyed || !container) return;
      var updated = state.lastRefresh
        ? 'Last updated ' + prettyDate(dateKey(state.lastRefresh),
            todayKey).replace(/^Today \u00B7 /, 'today ') +
          ' at ' + timeLabel(state.lastRefresh)
        : 'Not updated yet on this phone';
      var anyDown = SOURCES.some(function (s) {
        var st = state.sourceStatus[s.id];
        return st && !st.ok;
      });
      var html =
        '<div class="news-toolbar">' +
          '<button class="news-btn' +
            (view.mode === 'day' && view.date === todayKey
              ? ' news-btn-primary' : '') +
            '" data-action="news-today">Today</button>' +
          '<button class="news-btn' +
            (view.mode === 'calendar' ? ' news-btn-primary' : '') +
            '" data-action="news-calendar">Calendar</button>' +
          '<button class="news-btn" data-action="news-refresh"' +
            (view.refreshing ? ' disabled' : '') + '>' +
            (view.refreshing ? 'Refreshing\u2026' : 'Refresh') +
          '</button>' +
        '</div>' +
        '<input class="news-search" type="search" ' +
          'placeholder="Search saved news" aria-label="Search saved news" ' +
          'data-role="news-search" value="' + esc(view.query) + '">' +
        '<p class="muted small news-updated">' + esc(updated) +
          (view.refreshing ? ' \u00B7 fetching today\u2019s issues\u2026'
            : '') + '</p>' +
        sourceStatusHtml(state) +
        (view.message
          ? '<p class="news-message">' + esc(view.message) + '</p>'
          : '') +
        (anyDown && !view.refreshing
          ? '<p class="muted small news-note">' + esc(COPY.offline) +
            '</p>' : '') +
        '<div data-role="news-results">' +
          (view.mode === 'calendar' ? calendarHtml()
            : view.mode === 'search' ? searchHtml() : dayHtml()) +
        '</div>' +
        '<p class="muted small news-foot">' + esc(COPY.condensed) +
          '</p>';
      container.innerHTML = html;
    }

    function refresh() {
      if (view.refreshing || destroyed) return Promise.resolve(false);
      if (!fetchFn) {
        view.message = COPY.offline;
        render();
        return Promise.resolve(false);
      }
      view.refreshing = true;
      view.message = '';
      render();
      var jobs = SOURCES.map(function (source) {
        return fetchSource(source, fetchFn).then(function (result) {
          return { source: source, ok: true, items: result.items, route: result.route };
        }, function () {
          return { source: source, ok: false, items: [] };
        });
      });
      return Promise.all(jobs).then(function (settled) {
        var results = settled.map(function (r) { return r.ok; });
        /* Merge into the CURRENT persisted state, not this
           mount's snapshot: if the reader closed and reopened
           during a slow fetch, the newer mount's archive and
           read marks must not be overwritten by this stale
           instance (improvement sprint 2026-12-23). */
        var fresh = loadState(storage);
        var allItems = [];
        settled.forEach(function (r) {
          allItems = allItems.concat(r.items || []);
          fresh.sourceStatus[r.source.id] = r.ok
            ? { ok: true, at: nowFn(), route: r.route }
            : { ok: false, at: nowFn() };
        });
        state = mergeItems(fresh, allItems);
        state.sourceStatus = fresh.sourceStatus;
        view.refreshing = false;
        if (results.some(Boolean)) {
          state.lastRefresh = nowFn();
          if (!state.days[view.date] && view.mode === 'day') {
            view.date = state.days[todayKey] ? todayKey
              : (latestDate(state) || view.date);
          }
        } else {
          view.message = COPY.offline;
        }
        saveState(storage, state);
        /* Do not wipe a search the reader is typing. */
        var active = typeof document !== 'undefined' &&
          document.activeElement;
        if (!(active && active.getAttribute &&
              active.getAttribute('data-role') === 'news-search')) {
          render();
        }
        return results.some(Boolean);
      });
    }

    function onClick(e) {
      var btn = e && e.target && e.target.closest
        ? e.target.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      if (action === 'news-today') {
        view.mode = 'day'; view.date = todayKey; view.query = '';
        render();
      } else if (action === 'news-calendar') {
        view.mode = 'calendar';
        var p = parseDateKey(view.date);
        if (p) { view.calYear = p.y; view.calMonth = p.m; }
        render();
      } else if (action === 'news-cal-prev' ||
                 action === 'news-cal-next') {
        var delta = action === 'news-cal-prev' ? -1 : 1;
        var d = new Date(view.calYear, view.calMonth + delta, 1);
        view.calYear = d.getFullYear();
        view.calMonth = d.getMonth();
        render();
      } else if (action === 'news-day' && id) {
        view.mode = 'day'; view.date = id; view.query = '';
        render();
      } else if (action === 'news-refresh') {
        refresh();
      } else if (action === 'news-listen' && id) {
        var item = findItem(id);
        if (item && opts.speak) {
          markRead(id);
          opts.speak(item.headline + '. ' + item.summary,
            item.sourceName);
          render();
        }
      } else if (action === 'news-open' && id) {
        var openItem = findItem(id);
        if (openItem) {
          markRead(id);
          render();
          if (opts.openLink) opts.openLink(openItem.link);
        }
      }
    }

    function onInput(e) {
      var target = e && e.target;
      if (!target || !target.getAttribute ||
          target.getAttribute('data-role') !== 'news-search') return;
      view.query = str(target.value);
      view.mode = view.query.trim() ? 'search' : 'day';
      var box = container.querySelector &&
        container.querySelector('[data-role="news-results"]');
      if (box) {
        box.innerHTML = view.mode === 'search' ? searchHtml() : dayHtml();
      } else {
        render();
      }
    }

    if (container && container.addEventListener) {
      container.addEventListener('click', onClick);
      container.addEventListener('input', onInput);
    }
    render();
    /* Daily refresh means daily: reopening later the same day
       shows the saved issue without refetching every open.
       The Refresh button always fetches. */
    var refreshedToday = state.lastRefresh &&
      dateKey(state.lastRefresh) === todayKey && !!state.days[todayKey];
    if (opts.autoRefresh !== false && !refreshedToday) refresh();

    return {
      refresh: refresh,
      back: function () {
        if (view.mode !== 'day') {
          view.mode = 'day'; view.query = '';
          render();
          return true;
        }
        return false;
      },
      getState: function () { return state; },
      getView: function () { return view; },
      destroy: function () {
        destroyed = true;
        if (container && container.removeEventListener) {
          container.removeEventListener('click', onClick);
          container.removeEventListener('input', onInput);
        }
      }
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    SOURCES: SOURCES,
    COPY: COPY,
    MAX_DAYS: MAX_DAYS,
    condense: condense,
    stripTags: stripTags,
    dateKey: dateKey,
    prettyDate: prettyDate,
    parseFeedEntries: parseFeedEntries,
    rundownStories: rundownStories,
    entriesToItems: entriesToItems,
    rss2jsonEntries: rss2jsonEntries,
    feedRoutes: feedRoutes,
    fetchSource: fetchSource,
    emptyState: emptyState,
    normalizeState: normalizeState,
    mergeItems: mergeItems,
    latestDate: latestDate,
    searchArchive: searchArchive,
    calendarGrid: calendarGrid,
    itemHtml: itemHtml,
    loadState: loadState,
    saveState: saveState,
    mount: mount
  };

  if (global) global.KsriNewsletter = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
