/* Ksri — Learning practice engine (pure local, works offline, no AI).
 *
 * Flashcards (SM-2 spaced repetition), a deterministic daily quiz,
 * streaks, bookmarks and search over the Learning hub content.
 * This file is only the engine: it renders nothing and touches no
 * other storage. The UI in app.js owns rendering and decides when
 * to call saveState().
 *
 * Browser:  window.KsriLearningPractice
 * Node:     const P = require('./learning-practice.js')  (for tests)
 *
 * Typical integration:
 *   var P = window.KsriLearningPractice;
 *   var items = P.buildItems({
 *     content: window.KSRI_LEARNING_CONTENT,   // { categories: [...] }
 *     course:  window.KSRI_LEARNING_COURSE,    // { stages: [...] }
 *     extras:  learningUpdates()               // fetched updates shape
 *   });
 *   // or simply P.buildItems() — reads the two globals above and,
 *   // if present, the fetched extras saved under ksri_learning_updates.
 *   var state = P.loadState();
 *   state = P.schedule(state, itemId, 'good');       // SM-2 grade
 *   state = P.recordPracticeDay(state);              // streak day
 *   P.saveState(state);
 *
 * State (persisted under ksri_learning_practice_v1, separate from
 * ksri_learning_progress, which this file never reads or writes):
 *   {
 *     version: 1,
 *     cards:        { [itemId]: { ease, intervalDays, repetitions,
 *                                 dueAt, lastReviewedAt, lapses } },
 *     bookmarks:    { [itemId]: true },
 *     practiceDays: { 'YYYY-MM-DD': true }   // local dates
 *   }
 * All state-changing functions return a NEW state object and never
 * mutate the one passed in, so the caller can diff or discard.
 *
 * Item (everything buildItems returns, and what the other functions
 * expect):
 *   { id, kind, term, meaning, example, sourceLabel, speakText }
 * kind is one of: phrase, idiom, word, expression, ladder, telugu,
 * hindi, course — or whatever kind a caller-supplied item carries.
 */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_learning_practice_v1';
  var UPDATES_KEY = 'ksri_learning_updates'; // read-only, no-arg buildItems only
  var STATE_VERSION = 1;
  var DAY_MS = 24 * 60 * 60 * 1000;
  var AGAIN_DELAY_MS = 10 * 60 * 1000; // 'again' comes back in 10 minutes
  var MIN_EASE = 1.3;
  var MAX_EASE = 2.8;
  var DEFAULT_EASE = 2.5;
  var LADDER_LEVELS = ['A1', 'B1', 'B2', 'C1', 'C2'];

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function asArray(v) { return Array.isArray(v) ? v : []; }
  function str(v) { return typeof v === 'string' ? v.trim() : ''; }
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : Number(v);
    return isFinite(n) ? n : fallback;
  }
  function clamp(n, lo, hi) { return Math.min(hi, Math.max(lo, n)); }
  function round2(n) { return Math.round(n * 100) / 100; }

  /* Lowercase, strip accents, collapse whitespace — for matching,
     dedupe and search. Keeps non-Latin scripts (Telugu/Hindi) intact. */
  function fold(s) {
    var out = String(s == null ? '' : s).toLowerCase();
    try { out = out.normalize('NFD').replace(/[\u0300-\u036f]/g, ''); } catch (e) { /* old WebView */ }
    return out.replace(/\s+/g, ' ').trim();
  }

  function slug(s) {
    var out = fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    if (out.length > 48) out = out.slice(0, 48).replace(/-+$/, '');
    return out || 'item';
  }

  /* FNV-1a hash, base36. Stable across runs/devices — used for item
     ids and for seeding the daily quiz. No Math.random anywhere. */
  function hash(s) {
    var h = 0x811c9dc5;
    var text = String(s);
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36);
  }

  /* Deterministic PRNG (mulberry32) seeded from a string. */
  function rngFromSeed(seedText) {
    var a = parseInt(hash(seedText), 36) >>> 0;
    return function () {
      a = (a + 0x6D2B79F5) >>> 0;
      var t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function shuffled(list, rng) {
    var out = list.slice();
    for (var i = out.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }

  /* ---------------- dates (local timezone) ---------------- */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  /* dateKey(date?) -> 'YYYY-MM-DD' in the LOCAL timezone.
     Accepts a Date, epoch ms, an ISO/date string, or nothing (now).
     A valid 'YYYY-MM-DD' string is returned as-is. */
  function dateKey(input) {
    if (typeof input === 'string' && isDateKey(input)) return input;
    var d = input == null ? new Date()
      : input instanceof Date ? input
      : new Date(input);
    if (isNaN(d.getTime())) throw new TypeError('dateKey: invalid date: ' + input);
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function isDateKey(s) {
    if (typeof s !== 'string') return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var y = +m[1], mo = +m[2], da = +m[3];
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return false;
    var d = new Date(Date.UTC(y, mo - 1, da));
    return d.getUTCFullYear() === y && d.getUTCMonth() === mo - 1 && d.getUTCDate() === da;
  }

  /* Shift a date key by whole days. Done in UTC so DST never
     produces a 23/25-hour "day". */
  function addDays(key, days) {
    var p = key.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + days));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function toMs(now) {
    if (now == null) return Date.now();
    if (now instanceof Date) return now.getTime();
    if (typeof now === 'number') return now;
    var t = new Date(now).getTime();
    if (isNaN(t)) throw new TypeError('invalid time: ' + now);
    return t;
  }

  /* ---------------- items ---------------- */

  /* normalizeItem(raw, defaults?) -> item | null
     Accepts already-normalized items and the loose shapes used in
     Ksri content: {title|term|letter|word, meaning|hint, example,
     source}. Returns null when there is no usable term or meaning. */
  function normalizeItem(raw, defaults) {
    if (!isObj(raw)) return null;
    var d = isObj(defaults) ? defaults : {};
    var term = str(raw.term) || str(raw.title) || str(raw.letter) || str(raw.word) || str(d.term);
    var meaning = str(raw.meaning) || str(raw.definition) || str(raw.hint) || str(d.meaning);
    if (!term || !meaning) return null;
    var kind = str(raw.kind) || str(d.kind) || 'item';
    var example = str(raw.example) || str(d.example);
    var sourceLabel = str(raw.sourceLabel) || str(d.sourceLabel) || str(raw.source);
    var id = str(raw.id) || str(d.id) ||
      kind + ':' + slug(term) + ':' + hash(fold(term) + '|' + fold(meaning));
    return {
      id: id,
      kind: kind,
      term: term,
      meaning: meaning,
      example: example,
      sourceLabel: sourceLabel,
      speakText: str(raw.speakText) || str(d.speakText) || term
    };
  }

  var CATEGORY_KIND = {
    phrases: 'phrase', idioms: 'idiom', words: 'word', expressions: 'expression'
  };
  var CATEGORY_TITLE = {
    phrases: 'Advanced Phrases', idioms: 'Idioms',
    words: 'Advanced Words', expressions: 'Advanced Expressions',
    telugu: 'Telugu Letters', hindi: 'Hindi Letters'
  };

  function entryItem(entry, kind, sourceLabel) {
    var label = sourceLabel;
    if (entry && str(entry.source)) label = label ? label + ' · ' + str(entry.source) : str(entry.source);
    return normalizeItem(entry, { kind: kind, sourceLabel: label });
  }

  function ladderItem(row, themeTitle) {
    var words = asArray(row).map(str).filter(Boolean);
    if (words.length < 2) return null;
    var progression = words.map(function (w, i) {
      return (LADDER_LEVELS[i] || 'L' + (i + 1)) + ' ' + w;
    }).join(' → ');
    var upgrades = words.slice(1).map(function (w, i) {
      return (LADDER_LEVELS[i + 1] || 'L' + (i + 2)) + ' ' + w;
    }).join(' · ');
    return {
      id: 'ladder:' + slug(words[0]) + ':' + hash(words.map(fold).join('|')),
      kind: 'ladder',
      term: words[0],
      meaning: 'Upgrade: ' + upgrades,
      example: progression,
      sourceLabel: 'Vocabulary Upgrade' + (themeTitle ? ' · ' + themeTitle : ''),
      speakText: words.join(', ')
    };
  }

  function letterItem(entry, kind, sourceLabel, levelId) {
    if (!isObj(entry) || !str(entry.letter)) return null;
    var roman = str(entry.roman);
    var name = str(entry.name);
    var hint = str(entry.hint);
    var meaningParts = [];
    if (roman) meaningParts.push(roman);
    if (name && fold(name) !== fold(roman)) meaningParts.push(name);
    var meaning = meaningParts.join(' — ');
    if (hint) meaning = meaning ? meaning + '. ' + hint : hint;
    if (!meaning) return null;
    return {
      id: kind + ':' + slug(levelId || kind) + ':' + slug(roman || entry.letter) +
        ':' + hash(entry.letter + '|' + roman),
      kind: kind,
      term: str(entry.letter),
      meaning: meaning,
      example: str(entry.example),
      sourceLabel: sourceLabel,
      speakText: str(entry.letter)
    };
  }

  function addCategory(items, cat) {
    if (!isObj(cat)) return;
    var catId = str(cat.id);
    var title = str(cat.title) || CATEGORY_TITLE[catId] || catId;
    var kind = CATEGORY_KIND[catId] || catId || 'item';

    asArray(cat.entries).forEach(function (e) {
      var it = entryItem(e, kind, title);
      if (it) items.push(it);
    });

    /* Vocabulary Upgrade: themes of [A1,B1,B2,C1,C2] rows. One item
       per ladder: term is the A1 word, meaning is the upgrade path. */
    asArray(cat.themes).forEach(function (theme) {
      if (!isObj(theme)) return;
      asArray(theme.rows).forEach(function (row) {
        var it = ladderItem(row, str(theme.title));
        if (it) items.push(it);
      });
    });

    /* Telugu / Hindi letters: levels of {letter,name,roman,hint,example}. */
    asArray(cat.levels).forEach(function (level) {
      if (!isObj(level)) return;
      var label = title + (str(level.title) ? ' · ' + str(level.title) : '');
      asArray(level.entries).forEach(function (e) {
        var it = letterItem(e, kind, label, str(level.id));
        if (it) items.push(it);
      });
    });
    /* Conversations and meeting-etiquette categories carry no
       term/meaning pairs, so they intentionally produce no items. */
  }

  function addCourse(items, course) {
    var stages = Array.isArray(course) ? course
      : isObj(course) ? (asArray(course.stages).length ? course.stages : asArray(course.modules))
      : [];
    stages.forEach(function (stage) {
      if (!isObj(stage)) return;
      asArray(stage.lessons).forEach(function (lesson) {
        if (!isObj(lesson)) return;
        var label = [str(stage.title), str(lesson.title)].filter(Boolean).join(' · ') || 'Course';
        asArray(lesson.items).forEach(function (entry) {
          if (!isObj(entry)) return;
          var term = str(entry.term) || str(entry.title);
          var meaning = str(entry.meaning);
          if (!term || !meaning) return;
          items.push({
            id: 'course:' + slug(str(lesson.id) || label) + ':' + slug(term) +
              ':' + hash(fold(term) + '|' + fold(meaning)),
            kind: 'course',
            term: term,
            meaning: meaning,
            example: str(entry.example),
            sourceLabel: label,
            speakText: term
          });
        });
      });
    });
  }

  /* Fetched extras, in the shape app.js stores under
     ksri_learning_updates (and content/learning-updates.json):
       { english: { phrases: [{title,meaning,example,source?}], ... },
         telugu: [{letter,name,roman,hint,example}], hindi: [...] }
     Also accepts a flat { phrases: [...] } map or a plain array of
     entry/normalized items. */
  function addExtras(items, extras) {
    if (Array.isArray(extras)) {
      extras.forEach(function (e) {
        var it = normalizeItem(e, { sourceLabel: 'New from updates' });
        if (it) items.push(it);
      });
      return;
    }
    if (!isObj(extras)) return;
    var english = isObj(extras.english) ? extras.english : extras;
    Object.keys(CATEGORY_KIND).forEach(function (catId) {
      asArray(english[catId]).forEach(function (e) {
        var it = entryItem(e, CATEGORY_KIND[catId],
          CATEGORY_TITLE[catId] + ' · New from updates');
        if (it) items.push(it);
      });
    });
    ['telugu', 'hindi'].forEach(function (catId) {
      asArray(extras[catId]).forEach(function (e) {
        var it = letterItem(e, catId,
          CATEGORY_TITLE[catId] + ' · More Practice — New Words', catId + '-more-practice');
        if (it) items.push(it);
      });
    });
  }

  function storedExtras() {
    try {
      var ls = global && global.localStorage;
      if (!ls) return null;
      var raw = ls.getItem(UPDATES_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) { return null; }
  }

  /* buildItems(sources?) -> item[]
     sources may be:
       - omitted: uses window.KSRI_LEARNING_CONTENT +
         window.KSRI_LEARNING_COURSE + stored fetched extras.
       - an array: already-normalized (or loose) items.
       - { content, course, extras, items, categories, ladders/themes }
         content: KSRI_LEARNING_CONTENT or its categories array
         course:  KSRI_LEARNING_COURSE or its stages array
         extras:  fetched-updates shape (see addExtras)
         items:   already-normalized items to include as-is
         categories / themes: raw category / ladder-theme arrays
     Ids are stable (kind + slug + content hash), so the same content
     always yields the same id on every phone and after updates.
     Duplicates are dropped: first by id, then by identical
     kind + term + meaning (e.g. a course item repeating a list entry
     word-for-word). Input order is preserved. */
  function buildItems(sources) {
    var items = [];
    if (sources == null) {
      sources = {
        content: global && global.KSRI_LEARNING_CONTENT,
        course: global && global.KSRI_LEARNING_COURSE,
        extras: storedExtras()
      };
    }
    if (Array.isArray(sources)) {
      sources.forEach(function (e) {
        var it = normalizeItem(e);
        if (it) items.push(it);
      });
    } else if (isObj(sources)) {
      var categories = Array.isArray(sources.categories) ? sources.categories
        : isObj(sources.content) ? asArray(sources.content.categories)
        : Array.isArray(sources.content) ? sources.content : [];
      categories.forEach(function (cat) { addCategory(items, cat); });

      var themes = asArray(sources.themes).length ? sources.themes : asArray(sources.ladders);
      themes.forEach(function (theme) {
        if (Array.isArray(theme)) { /* a bare ladder row */
          var row = ladderItem(theme, '');
          if (row) items.push(row);
        } else if (isObj(theme)) {
          asArray(theme.rows).forEach(function (r) {
            var it = ladderItem(r, str(theme.title));
            if (it) items.push(it);
          });
        }
      });

      addCourse(items, sources.course);
      addExtras(items, sources.extras);
      asArray(sources.items).forEach(function (e) {
        var it = normalizeItem(e);
        if (it) items.push(it);
      });
    }

    var seenIds = {}, seenContent = {}, out = [];
    items.forEach(function (it) {
      var contentKey = it.kind + '|' + fold(it.term) + '|' + fold(it.meaning);
      if (seenIds[it.id] || seenContent[contentKey]) return;
      seenIds[it.id] = true;
      seenContent[contentKey] = true;
      out.push(it);
    });
    return out;
  }

  /* ---------------- state ---------------- */

  function emptyState() {
    return { version: STATE_VERSION, cards: {}, bookmarks: {}, practiceDays: {} };
  }

  function sanitizeCard(raw) {
    if (!isObj(raw)) return null;
    var dueAt = num(raw.dueAt, NaN);
    if (!isFinite(dueAt)) return null;
    return {
      ease: round2(clamp(num(raw.ease, DEFAULT_EASE), MIN_EASE, MAX_EASE)),
      intervalDays: Math.max(0, num(raw.intervalDays, 0)),
      repetitions: Math.max(0, Math.floor(num(raw.repetitions, 0))),
      dueAt: dueAt,
      lastReviewedAt: isFinite(num(raw.lastReviewedAt, NaN)) ? num(raw.lastReviewedAt, 0) : null,
      lapses: Math.max(0, Math.floor(num(raw.lapses, 0)))
    };
  }

  /* normalizeState(raw) -> state. Tolerant: accepts a JSON string,
     null, partial/older shapes, bookmarks/practiceDays as arrays.
     Never throws; anything unusable is dropped, not guessed. */
  function normalizeState(raw) {
    var state = emptyState();
    var data = raw;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return state; }
    }
    if (!isObj(data)) return state;
    if (isObj(data.cards)) {
      Object.keys(data.cards).forEach(function (id) {
        var card = sanitizeCard(data.cards[id]);
        if (card) state.cards[id] = card;
      });
    }
    var marks = Array.isArray(data.bookmarks) ? data.bookmarks
      : isObj(data.bookmarks) ? Object.keys(data.bookmarks).filter(function (k) { return data.bookmarks[k]; })
      : [];
    marks.forEach(function (id) { if (typeof id === 'string' && id) state.bookmarks[id] = true; });
    var days = Array.isArray(data.practiceDays) ? data.practiceDays
      : isObj(data.practiceDays) ? Object.keys(data.practiceDays).filter(function (k) { return data.practiceDays[k]; })
      : [];
    days.forEach(function (k) { if (isDateKey(k)) state.practiceDays[k] = true; });
    return state;
  }

  function cloneState(state) {
    var s = normalizeState(state);
    var cards = {};
    Object.keys(s.cards).forEach(function (id) {
      var c = s.cards[id];
      cards[id] = {
        ease: c.ease, intervalDays: c.intervalDays, repetitions: c.repetitions,
        dueAt: c.dueAt, lastReviewedAt: c.lastReviewedAt, lapses: c.lapses
      };
    });
    var bookmarks = {}, days = {};
    Object.keys(s.bookmarks).forEach(function (id) { bookmarks[id] = true; });
    Object.keys(s.practiceDays).forEach(function (k) { days[k] = true; });
    return { version: STATE_VERSION, cards: cards, bookmarks: bookmarks, practiceDays: days };
  }

  function defaultStorage() {
    try { return (global && global.localStorage) || null; } catch (e) { return null; }
  }

  /* loadState(storage?) -> state. storage defaults to localStorage;
     pass a {getItem,setItem} stub in tests. Never throws: missing,
     corrupt or unavailable storage yields a fresh empty state. */
  function loadState(storage) {
    var store = storage || defaultStorage();
    if (!store) return emptyState();
    try { return normalizeState(store.getItem(STORAGE_KEY)); }
    catch (e) { return emptyState(); }
  }

  /* saveState(state, storage?) -> true if written, false otherwise
     (no storage, quota, private mode). Never throws. */
  function saveState(state, storage) {
    var store = storage || defaultStorage();
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)));
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- SM-2 scheduling ---------------- */

  var GRADES = { again: 0, hard: 1, good: 2, easy: 3 };

  function gradeValue(grade) {
    if (typeof grade === 'string' && grade.toLowerCase() in GRADES) {
      return GRADES[grade.toLowerCase()];
    }
    if (typeof grade === 'number' && grade >= 0 && grade <= 3 && Math.floor(grade) === grade) {
      return grade;
    }
    throw new TypeError("grade must be 'again'|'hard'|'good'|'easy' or 0-3, got: " + grade);
  }

  /* getCard(state, itemId) -> card copy | null (never reviewed). */
  function getCard(state, itemId) {
    var s = normalizeState(state);
    var c = s.cards[itemId];
    return c ? {
      ease: c.ease, intervalDays: c.intervalDays, repetitions: c.repetitions,
      dueAt: c.dueAt, lastReviewedAt: c.lastReviewedAt, lapses: c.lapses
    } : null;
  }

  /* schedule(state, itemId, grade, now?) -> NEW state.
     grade: 'again'|'hard'|'good'|'easy' or 0|1|2|3. now: Date|ms|ISO
     (default: current time). The updated card is at
     result.cards[itemId] = { ease, intervalDays, repetitions,
     dueAt, lastReviewedAt, lapses } (times are epoch ms).
     Deterministic SM-2 variant, no randomness:
       again: repetitions reset to 0, due again in 10 minutes,
              ease -0.20, lapses +1 if it had been learned before.
       hard:  interval 1d, then 3d, then previous x1.2; ease -0.15.
       good:  interval 1d, then 6d, then previous x ease.
       easy:  interval 4d, then 10d, then previous x ease x1.3;
              ease +0.15.
     Ease starts at 2.5 and is clamped to [1.3, 2.8]. */
  function schedule(state, itemId, grade, now) {
    if (typeof itemId !== 'string' || !itemId) throw new TypeError('schedule: itemId required');
    var g = gradeValue(grade);
    var t = toMs(now);
    var next = cloneState(state);
    var prev = next.cards[itemId] || null;
    var ease = prev ? prev.ease : DEFAULT_EASE;
    var reps = prev ? prev.repetitions : 0;
    var interval = prev ? prev.intervalDays : 0;
    var lapses = prev ? prev.lapses : 0;
    var dueAt;

    if (g === 0) {
      if (prev && reps > 0) lapses += 1;
      reps = 0;
      interval = 0;
      ease = clamp(ease - 0.20, MIN_EASE, MAX_EASE);
      dueAt = t + AGAIN_DELAY_MS;
    } else {
      if (g === 1) {
        interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * 1.2));
        ease = clamp(ease - 0.15, MIN_EASE, MAX_EASE);
      } else if (g === 2) {
        interval = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(interval * ease);
      } else {
        interval = reps === 0 ? 4 : reps === 1 ? 10 : Math.round(interval * ease * 1.3);
        ease = clamp(ease + 0.15, MIN_EASE, MAX_EASE);
      }
      reps += 1;
      interval = Math.max(1, interval);
      dueAt = t + interval * DAY_MS;
    }

    next.cards[itemId] = {
      ease: round2(ease),
      intervalDays: interval,
      repetitions: reps,
      dueAt: dueAt,
      lastReviewedAt: t,
      lapses: lapses
    };
    return next;
  }

  function limitList(list, limit) {
    if (limit == null) return list;
    var n = Math.max(0, Math.floor(num(limit, list.length)));
    return list.slice(0, n);
  }

  /* dueItems(items, state, now?, limit?) -> items whose card is due
     (dueAt <= now), most overdue first, ties broken by id so the
     order is deterministic. */
  function dueItems(items, state, now, limit) {
    var t = toMs(now);
    var s = normalizeState(state);
    var due = asArray(items).filter(function (it) {
      var c = it && s.cards[it.id];
      return !!c && c.dueAt <= t;
    });
    due.sort(function (a, b) {
      var diff = s.cards[a.id].dueAt - s.cards[b.id].dueAt;
      return diff !== 0 ? diff : (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    });
    return limitList(due, limit);
  }

  /* newItems(items, state, limit?) -> never-reviewed items, in the
     order given (so the caller controls introduction order). */
  function newItems(items, state, limit) {
    var s = normalizeState(state);
    return limitList(asArray(items).filter(function (it) {
      return !!it && !s.cards[it.id];
    }), limit);
  }

  /* stats(items, state, now?) -> { total, reviewed, due, newCount, bookmarked } */
  function stats(items, state, now) {
    var list = asArray(items);
    var s = normalizeState(state);
    var t = toMs(now);
    var reviewed = 0, due = 0, bookmarked = 0;
    list.forEach(function (it) {
      if (!it) return;
      var c = s.cards[it.id];
      if (c) { reviewed += 1; if (c.dueAt <= t) due += 1; }
      if (s.bookmarks[it.id]) bookmarked += 1;
    });
    return {
      total: list.length, reviewed: reviewed, due: due,
      newCount: list.length - reviewed, bookmarked: bookmarked
    };
  }

  /* ---------------- daily quiz ---------------- */

  /* dailyQuiz(items, state, dateKey?, count=10) -> questions[]
     Each question: { itemId, kind, prompt, options[4], correctIndex,
     explanation } — show options, compare the tap with correctIndex,
     then show explanation as immediate feedback.
     Deterministic: seeded only by the local date key and the item
     ids, so the same items on the same day always produce the exact
     same quiz across reloads — including after answering, which is
     why `state` is accepted for API symmetry but deliberately NOT
     used to pick questions (progress must not reshuffle today's
     quiz). Kinds are mixed round-robin. Distractors prefer the same
     kind, option texts are always distinct, and prompt direction
     alternates between term->meaning and meaning->term. Returns
     fewer than count questions only if the pool is too small to
     build 4 distinct options. */
  function dailyQuiz(items, state, day, count) {
    var key = dateKey(day == null ? undefined : day);
    var wanted = count == null ? 10 : Math.max(0, Math.floor(num(count, 10)));
    if (!wanted) return [];

    var seen = {}, pool = [];
    asArray(items).forEach(function (raw) {
      var it = normalizeItem(raw);
      if (it && !seen[it.id]) { seen[it.id] = true; pool.push(it); }
    });
    if (pool.length < 4) return [];
    /* Sort by id first so input order cannot change the quiz. */
    pool.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });

    var rng = rngFromSeed('ksri-quiz:' + key);

    var byKind = {}, kinds = [];
    pool.forEach(function (it) {
      if (!byKind[it.kind]) { byKind[it.kind] = []; kinds.push(it.kind); }
      byKind[it.kind].push(it);
    });
    kinds.sort();
    kinds.forEach(function (k) { byKind[k] = shuffled(byKind[k], rng); });

    /* Round-robin across kinds for a mixed quiz. */
    var picked = [], round = 0;
    while (picked.length < wanted) {
      var progressed = false;
      for (var i = 0; i < kinds.length && picked.length < wanted; i++) {
        var group = byKind[kinds[i]];
        if (round < group.length) { picked.push(group[round]); progressed = true; }
      }
      if (!progressed) break;
      round += 1;
    }

    var questions = [];
    picked.forEach(function (item, qi) {
      var askMeaning = qi % 2 === 0; /* alternate direction */
      var field = askMeaning ? 'meaning' : 'term';
      var correctText = item[field];
      var used = {};
      used[fold(correctText)] = true;

      var sameKind = shuffled(pool.filter(function (it) {
        return it.kind === item.kind && it.id !== item.id;
      }), rng);
      var others = shuffled(pool.filter(function (it) {
        return it.kind !== item.kind;
      }), rng);

      var options = [correctText];
      sameKind.concat(others).forEach(function (cand) {
        if (options.length >= 4) return;
        var text = cand[field];
        if (!text || used[fold(text)]) return;
        used[fold(text)] = true;
        options.push(text);
      });
      if (options.length < 4) return; /* cannot make a fair question */

      options = shuffled(options, rng);
      var prompt;
      if (askMeaning) {
        prompt = item.kind === 'ladder'
          ? 'What is the upgraded vocabulary for “' + item.term + '”?'
          : 'What does “' + item.term + '” mean?';
      } else {
        prompt = item.kind === 'ladder'
          ? 'Which word upgrades like this: ' + item.meaning.replace(/^Upgrade:\s*/, '') + '?'
          : 'Which one means: ' + item.meaning;
      }
      questions.push({
        itemId: item.id,
        kind: item.kind,
        prompt: prompt,
        options: options,
        correctIndex: options.indexOf(correctText),
        explanation: item.term + ' — ' + item.meaning +
          (item.example
            ? (/[.!?…]$/.test(item.meaning) ? ' ' : '. ') + 'Example: ' + item.example
            : '')
      });
    });
    return questions;
  }

  /* ---------------- daily word ---------------- */

  /* The daily-word pool: English words, phrases, idioms and
     expressions (bundled lists + fetched extras) plus Vocabulary
     Upgrade ladders. Course items and Telugu/Hindi letters are
     practice material, not a "word of the day", so they are left
     out. Sorted by id so input order cannot change the pick. */
  var DAILY_WORD_KINDS = { phrase: true, idiom: true, word: true, expression: true, ladder: true };

  /* Cached per items-array identity: callers pass a fresh array
     when content changes (app.js rebuilds its practice cache after
     an update), and scheduling 14 days reuses one pool build. */
  var dailyWordPoolCache = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;

  function dailyWordPool(items) {
    if (dailyWordPoolCache && Array.isArray(items) && dailyWordPoolCache.has(items)) {
      return dailyWordPoolCache.get(items);
    }
    var seen = {}, pool = [];
    asArray(items).forEach(function (raw) {
      var it = normalizeItem(raw);
      if (!it || !DAILY_WORD_KINDS[it.kind] || seen[it.id]) return;
      seen[it.id] = true;
      pool.push(it);
    });
    pool.sort(function (a, b) { return a.id < b.id ? -1 : a.id > b.id ? 1 : 0; });
    if (dailyWordPoolCache && Array.isArray(items)) dailyWordPoolCache.set(items, pool);
    return pool;
  }

  function gcd(a, b) { while (b) { var t = a % b; a = b; b = t; } return a; }

  /* dailyWord(items, dateKey?) -> item | null
     Deterministic per local date: the same pool on the same day
     always gives the same item, on every phone and after reloads.
     The pick walks the id-sorted pool in steps of a stride that is
     coprime with the pool size, so consecutive days never repeat
     and every item appears exactly once before any repeat (a full
     cycle of pool-size days). The stride/offset derive only from
     the pool size, so fetching new extras (a bigger pool) starts a
     fresh rotation — already-scheduled notifications keep the word
     they were scheduled with. */
  function dailyWord(items, day) {
    var pool = dailyWordPool(items);
    if (!pool.length) return null;
    if (pool.length === 1) return pool[0];
    var key = dateKey(day == null ? undefined : day);
    var p = key.split('-');
    var epochDay = Math.floor(Date.UTC(+p[0], +p[1] - 1, +p[2]) / DAY_MS);
    var n = pool.length;
    var stride = 1 + (parseInt(hash('ksri-daily-word-stride:' + n), 36) % (n - 1));
    while (gcd(stride, n) !== 1) stride = stride % (n - 1) + 1;
    var offset = parseInt(hash('ksri-daily-word-offset:' + n), 36) % n;
    var index = ((offset + epochDay * stride) % n + n) % n;
    return pool[index];
  }

  /* ---------------- streak ---------------- */

  /* recordPracticeDay(state, dateKey?) -> NEW state with that local
     day marked as practised (default: today). Recording the same
     day twice changes nothing. */
  function recordPracticeDay(state, day) {
    var key = dateKey(day == null ? undefined : day);
    var next = cloneState(state);
    next.practiceDays[key] = true;
    return next;
  }

  /* streakInfo(state, todayKey?) ->
       { current, longest, totalDays, lastPracticeDay, practicedToday }
     Honest consecutive-local-day counting: `current` is the run of
     consecutive days ending at the most recent practice day, but it
     only counts while that day is today or yesterday — yesterday is
     the one-day grace so the streak does not read as broken before
     today's practice; after a full missed day current is 0. */
  function streakInfo(state, today) {
    var s = normalizeState(state);
    var todayKey = dateKey(today == null ? undefined : today);
    var days = Object.keys(s.practiceDays).sort();
    var totalDays = days.length;
    var last = totalDays ? days[totalDays - 1] : null;

    var longest = 0, run = 0, prev = null;
    days.forEach(function (k) {
      run = prev && addDays(prev, 1) === k ? run + 1 : 1;
      if (run > longest) longest = run;
      prev = k;
    });

    var current = 0;
    if (last && (last === todayKey || last === addDays(todayKey, -1))) {
      var cursor = last;
      while (s.practiceDays[cursor]) {
        current += 1;
        cursor = addDays(cursor, -1);
      }
    }
    return {
      current: current,
      longest: longest,
      totalDays: totalDays,
      lastPracticeDay: last,
      practicedToday: !!s.practiceDays[todayKey]
    };
  }

  /* ---------------- bookmarks ---------------- */

  function toggleBookmark(state, itemId) {
    if (typeof itemId !== 'string' || !itemId) throw new TypeError('toggleBookmark: itemId required');
    var next = cloneState(state);
    if (next.bookmarks[itemId]) delete next.bookmarks[itemId];
    else next.bookmarks[itemId] = true;
    return next;
  }

  function isBookmarked(state, itemId) {
    return !!normalizeState(state).bookmarks[itemId];
  }

  /* listBookmarks(state, items?) -> bookmarked ids, or, when items
     are passed, the matching item objects in item order (ids whose
     item no longer exists are skipped in that form). */
  function listBookmarks(state, items) {
    var s = normalizeState(state);
    if (!Array.isArray(items)) return Object.keys(s.bookmarks);
    return items.filter(function (it) { return !!it && !!s.bookmarks[it.id]; });
  }

  function bookmarkedItems(items, state) { return listBookmarks(state, items); }

  /* ---------------- search ---------------- */

  /* search(items, query, limit=20) -> ranked items.
     Case/accent-insensitive substring match over term, meaning,
     example and sourceLabel. Every whitespace-separated token must
     match somewhere; ranking prefers exact term, then term prefix,
     term substring, meaning, example, source. Ties keep input
     order. Empty query returns []. */
  function search(items, query, limit) {
    var tokens = fold(query).split(' ').filter(Boolean);
    if (!tokens.length) return [];
    var max = limit == null ? 20 : Math.max(0, Math.floor(num(limit, 20)));
    if (!max) return [];
    var scored = [];
    asArray(items).forEach(function (it, index) {
      if (!it) return;
      var term = fold(it.term), meaning = fold(it.meaning);
      var example = fold(it.example), source = fold(it.sourceLabel);
      var score = 0;
      for (var i = 0; i < tokens.length; i++) {
        var tok = tokens[i];
        if (term === tok) score += 100;
        else if (term.indexOf(tok) === 0) score += 80;
        else if (term.indexOf(tok) !== -1) score += 60;
        else if (meaning.indexOf(tok) !== -1) score += 40;
        else if (example.indexOf(tok) !== -1) score += 20;
        else if (source.indexOf(tok) !== -1) score += 10;
        else return; /* every token must match */
      }
      scored.push({ item: it, score: score, index: index });
    });
    scored.sort(function (a, b) {
      return b.score - a.score || a.index - b.index;
    });
    return scored.slice(0, max).map(function (s) { return s.item; });
  }

  /* ---------------- export ---------------- */

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    STATE_VERSION: STATE_VERSION,
    GRADES: GRADES,
    buildItems: buildItems,
    normalizeItem: normalizeItem,
    emptyState: emptyState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    schedule: schedule,
    getCard: getCard,
    dueItems: dueItems,
    newItems: newItems,
    stats: stats,
    dailyQuiz: dailyQuiz,
    dailyWord: dailyWord,
    dailyWordPool: dailyWordPool,
    recordPracticeDay: recordPracticeDay,
    streakInfo: streakInfo,
    toggleBookmark: toggleBookmark,
    isBookmarked: isBookmarked,
    listBookmarks: listBookmarks,
    bookmarkedItems: bookmarkedItems,
    search: search,
    dateKey: dateKey
  };

  if (global) global.KsriLearningPractice = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
