/* ============================================================
   Ksri IELTS Dictionary — C1/C2 (www/ielts-dictionary.js)
   docs/IELTS_DICTIONARY.md

   A lazy-loaded Learning hub dictionary of authored IELTS
   C1/C2 vocabulary across ten IELTS topics. The word data
   lives in www/ielts-dictionary-data.js (compact arrays) and
   both files load only when the dictionary is first opened,
   so cold start is unaffected and everything works offline
   after install.

   Honesty: every meaning and example was authored for Ksri
   in plain words — nothing is copied from a dictionary or
   publication. CEFR levels are approximate and this is not
   an official IELTS word list; the UI says so plainly.

   Features: instant search (word or meaning), A–Z browse,
   filter by level (C1/C2) and topic, word detail card with
   synonyms, collocation and word family, Listen through the
   injected native-TTS-first speak function, bookmarks, a
   daily IELTS word, "Add to practice" (hands a snapshot to
   the coordinator, which feeds the existing SM-2 practice
   engine), and a multiple-choice quiz (word→meaning and
   meaning→word) whose wrong answers are bookmarked and
   added to practice. No AI judgement anywhere.

   Progress (bookmarks, added-to-practice snapshots, quiz
   totals) lives in localStorage under
   ksri_ielts_dictionary_v1, its own key; course progress
   and practice state are never touched directly. The key
   is in the complete-backup store list
   (www/backup-complete.js).

   Wiring: mount(container, opts) renders into a coordinator-
   owned element and wires delegated click/input listeners
   INSIDE that container (data-action attributes; no inline
   onclick). opts: { data, speak, addToPractice, toast,
   storage }. addToPractice(snapshot) is called with
   {id, kind, term, meaning, example, sourceLabel} for the
   practice engine; the snapshot is also kept in this
   module's own store so app.js can rebuild the practice
   pool without loading the dictionary data.

   Browser:  window.KsriIeltsDictionary
   Node:     const D = require('./ielts-dictionary.js')
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_ielts_dictionary_v1';
  var PAGE_SIZE = 60;
  var QUIZ_COUNT = 10;

  var COPY = {
    title: 'IELTS Dictionary — C1/C2',
    honesty: 'Authored for Ksri in plain words — not copied from any ' +
      'dictionary and not an official IELTS list. C1/C2 levels are approximate.',
    searchPlaceholder: 'Search a word or meaning…',
    dailyTitle: 'IELTS word of the day',
    quizTitle: 'IELTS word quiz',
    quizBlurb: '10 questions, word to meaning and meaning to word. ' +
      'Wrong answers are bookmarked and added to your practice.',
    addedNote: 'In your practice bookmarks',
    addLabel: 'Add to practice',
    listenLabel: 'Listen',
    noResults: 'No words match. Try a shorter search or clear the filters.'
  };

  var POS_LABEL = {
    n: 'noun', v: 'verb', adj: 'adjective', adv: 'adverb',
    noun: 'noun', verb: 'verb', adjective: 'adjective', adverb: 'adverb'
  };

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }
  function esc(s) {
    return str(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function fold(s) {
    var out = str(s).toLowerCase();
    try { out = out.normalize('NFD').replace(/[̀-ͯ]/g, ''); } catch (e) { /* old WebView */ }
    return out.replace(/\s+/g, ' ').trim();
  }
  function slug(s) {
    return fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'word';
  }

  /* ---------------- data ---------------- */

  /* normalize(data) -> { topics: [{id,label}], entries: [...] }
     Accepts the compact shipped shape
       { topics: [[id,label],...],
         words: [[w,pos,level,topicIdx,meaning,example,syn,coll,family],...] }
     and plain object entries (tests / future content). Entries
     are sorted A–Z by word; ids are stable ('ielts:<slug>'). */
  function normalize(data) {
    var topics = [];
    var topicLabel = {};
    var rawTopics = isObj(data) && Array.isArray(data.topics) ? data.topics : [];
    rawTopics.forEach(function (t) {
      var id = Array.isArray(t) ? str(t[0]) : str(t && t.id);
      var label = Array.isArray(t) ? str(t[1] || t[0]) : str(t && (t.label || t.id));
      if (!id) return;
      topics.push({ id: id, label: label || id });
      topicLabel[id] = label || id;
    });
    var rawWords = isObj(data) && Array.isArray(data.words) ? data.words
      : Array.isArray(data) ? data : [];
    var entries = [];
    var seen = {};
    rawWords.forEach(function (r) {
      var e;
      if (Array.isArray(r)) {
        var topic = topics[Number(r[3])] || { id: '', label: '' };
        e = {
          w: str(r[0]), pos: POS_LABEL[str(r[1])] || str(r[1]),
          level: str(r[2]), topic: topic.id, topicLabel: topic.label,
          meaning: str(r[4]), example: str(r[5]), syn: str(r[6]),
          coll: str(r[7]), family: str(r[8])
        };
      } else if (isObj(r)) {
        e = {
          w: str(r.w || r.word), pos: POS_LABEL[str(r.pos)] || str(r.pos),
          level: str(r.level), topic: str(r.topic),
          topicLabel: topicLabel[str(r.topic)] || str(r.topic),
          meaning: str(r.meaning), example: str(r.example),
          syn: str(r.syn), coll: str(r.coll), family: str(r.family)
        };
      } else return;
      if (!e.w || !e.meaning) return;
      e.id = 'ielts:' + slug(e.w);
      if (seen[e.id]) return;
      seen[e.id] = true;
      entries.push(e);
    });
    entries.sort(function (a, b) {
      var x = fold(a.w), y = fold(b.w);
      return x < y ? -1 : x > y ? 1 : 0;
    });
    return { topics: topics, entries: entries };
  }

  function counts(entries) {
    var out = { total: entries.length, C1: 0, C2: 0, byTopic: {} };
    entries.forEach(function (e) {
      if (e.level === 'C1') out.C1++;
      else if (e.level === 'C2') out.C2++;
      out.byTopic[e.topic] = (out.byTopic[e.topic] || 0) + 1;
    });
    return out;
  }

  /* searchEntries(entries, query, filters) -> matching entries.
     filters: { level: ''|'C1'|'C2', topic: ''|topicId,
                letter: ''|'A'..'Z', bookmarksOnly: bool,
                bookmarks: {id:true} }
     Query matches word prefix first, then word substring, then
     meaning/synonym substring; within a rank A–Z order holds. */
  function searchEntries(entries, query, filters) {
    var f = isObj(filters) ? filters : {};
    var q = fold(query);
    var letter = str(f.letter).toUpperCase();
    var ranked = [];
    (entries || []).forEach(function (e) {
      if (f.level && e.level !== f.level) return;
      if (f.topic && e.topic !== f.topic) return;
      if (letter && fold(e.w).charAt(0).toUpperCase() !== letter) return;
      if (f.bookmarksOnly && !(f.bookmarks && f.bookmarks[e.id])) return;
      var rank = 0;
      if (q) {
        var w = fold(e.w);
        if (w.indexOf(q) === 0) rank = 0;
        else if (w.indexOf(q) !== -1) rank = 1;
        else if (fold(e.meaning).indexOf(q) !== -1 ||
                 fold(e.syn).indexOf(q) !== -1 ||
                 fold(e.coll).indexOf(q) !== -1) rank = 2;
        else return;
      }
      ranked.push({ e: e, rank: rank });
    });
    ranked.sort(function (a, b) { return a.rank - b.rank; });
    return ranked.map(function (r) { return r.e; });
  }

  /* localDateKey(date?) -> YYYY-MM-DD in the phone's own
     timezone, so the daily word rolls at local midnight
     (the UTC key rolled it at 05:30 IST). */
  function localDateKey(date) {
    var d = date instanceof Date ? date : new Date();
    var mm = ('0' + (d.getMonth() + 1)).slice(-2);
    var dd = ('0' + d.getDate()).slice(-2);
    return d.getFullYear() + '-' + mm + '-' + dd;
  }

  /* dailyEntry(entries, dateKey) -> deterministic word of the day. */
  function dailyEntry(entries, dateKey) {
    if (!entries || !entries.length) return null;
    var s = str(dateKey) || localDateKey();
    var h = 0;
    for (var i = 0; i < s.length; i++) h = ((h * 31) + s.charCodeAt(i)) >>> 0;
    return entries[h % entries.length];
  }

  /* ---------------- quiz ---------------- */

  function rngFromSeed(seedText) {
    var h = 2166136261;
    var s = str(seedText);
    for (var i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return function () {
      h = Math.imul(h ^ (h >>> 15), 2246822519);
      h ^= h >>> 13;
      return ((h >>> 0) % 100000) / 100000;
    };
  }

  /* makeQuiz(entries, opts) -> [{entry, mode, options:[{id,label}], answerId}]
     mode alternates 'word-meaning' / 'meaning-word'. Distractors
     prefer the same topic, then the same level. Deterministic for
     a given seed (tests); the UI seeds with the current time. */
  function makeQuiz(entries, opts) {
    var o = isObj(opts) ? opts : {};
    var count = Math.max(1, Math.min(30, Number(o.count) || QUIZ_COUNT));
    var pool = (entries || []).slice();
    if (o.level) pool = pool.filter(function (e) { return e.level === o.level; });
    if (o.topic) pool = pool.filter(function (e) { return e.topic === o.topic; });
    if (pool.length < 4) pool = (entries || []).slice();
    if (pool.length < 4) return [];
    var rng = typeof o.rng === 'function' ? o.rng : rngFromSeed(o.seed || 'ielts');
    var shuffled = pool.slice();
    for (var i = shuffled.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
    }
    var picked = shuffled.slice(0, Math.min(count, shuffled.length));
    return picked.map(function (entry, idx) {
      var mode = idx % 2 === 0 ? 'word-meaning' : 'meaning-word';
      var sameTopic = pool.filter(function (e) {
        return e.id !== entry.id && e.topic === entry.topic;
      });
      var rest = pool.filter(function (e) {
        return e.id !== entry.id && e.topic !== entry.topic;
      });
      var distractors = [];
      var guard = 0;
      while (distractors.length < 3 && guard++ < 200) {
        var src = (sameTopic.length && rng() < 0.75) ? sameTopic : rest;
        if (!src.length) src = sameTopic.length ? sameTopic : rest;
        if (!src.length) break;
        var cand = src[Math.floor(rng() * src.length)];
        if (distractors.some(function (d) { return d.id === cand.id; })) continue;
        /* A distractor must not share the correct label. */
        var label = mode === 'word-meaning' ? cand.meaning : cand.w;
        var correctLabel = mode === 'word-meaning' ? entry.meaning : entry.w;
        if (fold(label) === fold(correctLabel)) continue;
        if (distractors.some(function (d) {
          return fold(mode === 'word-meaning' ? d.meaning : d.w) === fold(label);
        })) continue;
        distractors.push(cand);
      }
      var options = distractors.concat([entry]).map(function (e) {
        return { id: e.id, label: mode === 'word-meaning' ? e.meaning : e.w };
      });
      for (var k = options.length - 1; k > 0; k--) {
        var m = Math.floor(rng() * (k + 1));
        var t2 = options[k]; options[k] = options[m]; options[m] = t2;
      }
      return { entry: entry, mode: mode, options: options, answerId: entry.id };
    });
  }

  /* ---------------- state ---------------- */

  function emptyState() {
    return {
      version: 1,
      bookmarks: {},
      addedItems: [],
      quiz: { attempts: 0, correct: 0, total: 0, best: 0 }
    };
  }
  function normalizeState(raw) {
    var data = raw;
    if (typeof raw === 'string') {
      try { data = JSON.parse(raw); } catch (e) { data = null; }
    }
    var st = emptyState();
    if (!isObj(data)) return st;
    if (isObj(data.bookmarks)) {
      Object.keys(data.bookmarks).forEach(function (k) {
        if (data.bookmarks[k]) st.bookmarks[k] = true;
      });
    }
    if (Array.isArray(data.addedItems)) {
      var seen = {};
      data.addedItems.forEach(function (it) {
        if (!isObj(it) || !str(it.id) || !str(it.term) || !str(it.meaning)) return;
        if (seen[it.id]) return;
        seen[it.id] = true;
        st.addedItems.push({
          id: str(it.id), kind: str(it.kind) || 'ielts-word',
          term: str(it.term), meaning: str(it.meaning),
          example: str(it.example), sourceLabel: str(it.sourceLabel)
        });
      });
    }
    if (isObj(data.quiz)) {
      ['attempts', 'correct', 'total', 'best'].forEach(function (k) {
        var n = Number(data.quiz[k]);
        st.quiz[k] = isFinite(n) && n > 0 ? Math.floor(n) : 0;
      });
    }
    return st;
  }
  function storageOf(opts) {
    if (opts && opts.storage && typeof opts.storage.getItem === 'function') {
      return opts.storage;
    }
    try { return (global && global.localStorage) || null; } catch (e) { return null; }
  }
  function loadState(opts) {
    var store = storageOf(opts);
    if (!store) return emptyState();
    try { return normalizeState(store.getItem(STORAGE_KEY)); }
    catch (e) { return emptyState(); }
  }
  function saveState(state, opts) {
    var store = storageOf(opts);
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)));
      return true;
    } catch (e) { return false; }
  }

  /* Snapshot handed to the SM-2 practice engine (and kept in
     addedItems so the practice pool survives restarts without
     loading the dictionary data). */
  function practiceSnapshot(entry) {
    return {
      id: entry.id,
      kind: 'ielts-word',
      term: entry.w,
      meaning: entry.meaning,
      example: entry.example,
      sourceLabel: 'IELTS Dictionary · ' + entry.level +
        (entry.topicLabel ? ' · ' + entry.topicLabel : '')
    };
  }

  /* ---------------- rendering ---------------- */

  function levelChip(e) {
    return '<span class="ielts-level ielts-level-' + esc(e.level.toLowerCase()) + '">' +
      esc(e.level) + '</span>';
  }
  function entryRowHtml(e, state) {
    var marked = state && state.bookmarks[e.id];
    return '<button type="button" class="ielts-row" data-action="ielts-open" data-id="' +
      esc(e.id) + '"' + (marked ? ' aria-label="' + esc(e.w) + ', bookmarked"' : '') +
      '><span class="ielts-row-main"><span class="ielts-row-word">' +
      esc(e.w) + '</span> ' + levelChip(e) +
      '<span class="ielts-row-pos">' + esc(e.pos) + '</span>' +
      '<span class="ielts-row-meaning">' + esc(e.meaning) + '</span></span>' +
      '<span class="ielts-row-star" aria-hidden="true">' + (marked ? '★' : '☆') +
      '</span></button>';
  }
  function detailHtml(e, state) {
    var marked = state && state.bookmarks[e.id];
    var added = state && state.addedItems.some(function (it) { return it.id === e.id; });
    return '<div class="ielts-detail">' +
      '<div class="ielts-detail-word">' + esc(e.w) + ' ' + levelChip(e) + '</div>' +
      '<div class="ielts-detail-meta">' + esc(e.pos) +
      (e.topicLabel ? ' · ' + esc(e.topicLabel) : '') + '</div>' +
      '<div class="ielts-detail-meaning">' + esc(e.meaning) + '</div>' +
      '<div class="ielts-detail-example">“' + esc(e.example) + '”</div>' +
      (e.coll ? '<div class="ielts-detail-line"><b>Use it like this:</b> ' +
        esc(e.coll) + '</div>' : '') +
      (e.syn ? '<div class="ielts-detail-line"><b>Similar words:</b> ' +
        esc(e.syn) + '</div>' : '') +
      (e.family ? '<div class="ielts-detail-line"><b>Word family:</b> ' +
        esc(e.family) + '</div>' : '') +
      '<div class="ielts-actions">' +
      '<button type="button" class="btn-outline ielts-btn" data-action="ielts-listen" data-id="' +
      esc(e.id) + '">🔊 ' + COPY.listenLabel + '</button>' +
      '<button type="button" class="btn-outline ielts-btn" data-action="ielts-bookmark" data-id="' +
      esc(e.id) + '" aria-pressed="' + (marked ? 'true' : 'false') +
      '" aria-label="' + (marked ? 'Bookmarked: ' : 'Bookmark: ') + esc(e.w) +
      '">' + (marked ? '★ Bookmarked' : '☆ Bookmark') + '</button>' +
      (added
        ? '<span class="ielts-added">✓ ' + COPY.addedNote + '</span>'
        : '<button type="button" class="btn-outline ielts-btn" data-action="ielts-add-practice" data-id="' +
          esc(e.id) + '">＋ ' + COPY.addLabel + '</button>') +
      '</div></div>';
  }

  /* mount(container, opts) -> controller {destroy, render, getState}
     opts: { data, speak(text), addToPractice(snapshot), toast(msg),
             storage, today (YYYY-MM-DD, tests) } */
  function mount(container, opts) {
    var o = isObj(opts) ? opts : {};
    var norm = normalize(o.data ||
      (global && global.KSRI_IELTS_DICTIONARY) || { topics: [], words: [] });
    var entries = norm.entries;
    var byId = {};
    entries.forEach(function (e) { byId[e.id] = e; });
    var state = loadState(o);
    var view = {
      screen: 'list', query: '', level: '', topic: '', letter: '',
      bookmarksOnly: false, shown: PAGE_SIZE, detailId: null, quiz: null
    };
    var destroyed = false;

    var saveWarned = false;
    function persist() {
      var ok = saveState(state, o);
      if (!ok && !saveWarned) {
        saveWarned = true;
        toast('Progress could not be saved on this phone (storage full or blocked) — bookmarks and quiz scores may be lost when you leave.');
      }
      if (ok) saveWarned = false;
      return ok;
    }
    function toast(msg) { if (typeof o.toast === 'function') o.toast(msg); }
    function speak(text) {
      if (typeof o.speak === 'function') { o.speak(text); return; }
      toast('Listen is not available right now.');
    }
    function addToPractice(entry, silent) {
      var snap = practiceSnapshot(entry);
      if (!state.addedItems.some(function (it) { return it.id === snap.id; })) {
        state.addedItems.push(snap);
        persist();
      }
      if (typeof o.addToPractice === 'function') {
        try { o.addToPractice(snap); } catch (e) { /* coordinator guard */ }
      }
      if (!silent) toast('Added “' + entry.w + '” to practice — find it under Practice → Bookmarks.');
    }

    function filtered() {
      return searchEntries(entries, view.query, {
        level: view.level, topic: view.topic, letter: view.letter,
        bookmarksOnly: view.bookmarksOnly, bookmarks: state.bookmarks
      });
    }

    function chipsHtml() {
      var c = counts(entries);
      var chip = function (action, value, label, active) {
        return '<button type="button" class="ielts-chip' + (active ? ' active' : '') +
          '" data-action="' + action + '" data-value="' + esc(value) +
          '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
          esc(label) + '</button>';
      };
      var html = '<div class="ielts-chips">' +
        chip('ielts-level', '', 'All levels', !view.level) +
        chip('ielts-level', 'C1', 'C1 · ' + c.C1, view.level === 'C1') +
        chip('ielts-level', 'C2', 'C2 · ' + c.C2, view.level === 'C2') +
        chip('ielts-bookmarks', '', '★ Bookmarks', view.bookmarksOnly) +
        '</div><div class="ielts-chips">' +
        chip('ielts-topic', '', 'All topics', !view.topic) +
        norm.topics.map(function (t) {
          return chip('ielts-topic', t.id, t.label, view.topic === t.id);
        }).join('') + '</div>';
      var letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
      html += '<div class="ielts-chips ielts-letters">' +
        chip('ielts-letter', '', 'A–Z', !view.letter) +
        letters.map(function (L) {
          return chip('ielts-letter', L, L, view.letter === L);
        }).join('') + '</div>';
      return html;
    }

    function resultsHtml() {
      var list = filtered();
      if (!list.length) return '<p class="muted ielts-empty">' + COPY.noResults + '</p>';
      var shown = list.slice(0, view.shown);
      var html = '<div class="ielts-count muted small">' + list.length +
        ' word(s)' + (list.length > shown.length
          ? ' · showing ' + shown.length : '') + '</div>' +
        shown.map(function (e) { return entryRowHtml(e, state); }).join('');
      if (list.length > shown.length) {
        html += '<button type="button" class="btn-outline ielts-more" ' +
          'data-action="ielts-more">Show more words</button>';
      }
      return html;
    }

    function listHtml() {
      var daily = dailyEntry(entries, o.today);
      var c = counts(entries);
      return '<div class="ielts-home">' +
        '<p class="muted small ielts-honesty">' + c.total + ' words · ' +
        COPY.honesty + '</p>' +
        (daily
          ? '<div class="ielts-daily"><div class="micro-label">' + COPY.dailyTitle +
            '</div>' + entryRowHtml(daily, state) + '</div>'
          : '') +
        '<button type="button" class="btn-primary ielts-quiz-start" data-action="ielts-quiz-start">' +
        COPY.quizTitle + ' · ' + QUIZ_COUNT + ' questions</button>' +
        (state.quiz.attempts
          ? '<p class="muted small">Quiz so far: ' + state.quiz.correct + '/' +
            state.quiz.total + ' correct · best ' + state.quiz.best + '/' +
            QUIZ_COUNT + '</p>'
          : '<p class="muted small">' + COPY.quizBlurb + '</p>') +
        '<input type="search" class="ielts-search" data-role="search" ' +
        'aria-label="Search IELTS words" placeholder="' + esc(COPY.searchPlaceholder) + '" value="' +
        esc(view.query) + '" autocomplete="off">' +
        chipsHtml() +
        '<div data-role="results">' + resultsHtml() + '</div></div>';
    }

    function quizHtml() {
      var q = view.quiz;
      if (!q) return listHtml();
      if (q.index >= q.questions.length) {
        return '<div class="ielts-quiz"><div class="learn-entry">' +
          '<div class="t">✓ Quiz complete</div>' +
          '<div class="m">You scored ' + q.score + ' of ' + q.questions.length + '.' +
          (q.wrong.length
            ? ' The ' + q.wrong.length + ' word(s) you missed are bookmarked ' +
              'and added to your practice bookmarks.'
            : ' Perfect — nothing to revise.') +
          '</div></div>' +
          '<button type="button" class="btn-primary ielts-btn" data-action="ielts-quiz-start">Play again</button> ' +
          '<button type="button" class="btn-outline ielts-btn" data-action="ielts-quiz-exit">Back to dictionary</button></div>';
      }
      var cur = q.questions[q.index];
      var prompt = cur.mode === 'word-meaning'
        ? 'What does “' + cur.entry.w + '” mean?'
        : 'Which word means: ' + cur.entry.meaning + '?';
      var html = '<div class="ielts-quiz">' +
        '<div class="muted small">Question ' + (q.index + 1) + ' of ' +
        q.questions.length + ' · score ' + q.score + '</div>' +
        '<div class="ielts-quiz-prompt">' + esc(prompt) + '</div>';
      html += cur.options.map(function (opt) {
        var cls = 'ielts-option';
        var disabled = '';
        if (q.answered) {
          disabled = ' disabled';
          if (opt.id === cur.answerId) cls += ' right';
          else if (opt.id === q.answered) cls += ' wrong';
        }
        return '<button type="button" class="' + cls + '" data-action="ielts-quiz-answer" ' +
          'data-id="' + esc(opt.id) + '"' + disabled + '>' + esc(opt.label) + '</button>';
      }).join('');
      if (q.answered) {
        var right = q.answered === cur.answerId;
        html += '<div class="ielts-quiz-feedback ' + (right ? 'right' : 'wrong') + '">' +
          (right ? '✓ Correct. ' : '✗ Not quite. ') +
          '<b>' + esc(cur.entry.w) + '</b> — ' + esc(cur.entry.meaning) +
          '<div class="ielts-detail-example">“' + esc(cur.entry.example) + '”</div></div>' +
          '<button type="button" class="btn-primary ielts-btn" data-action="ielts-quiz-next">' +
          (q.index + 1 >= q.questions.length ? 'See result' : 'Next question') +
          '</button>';
      }
      html += '<div><button type="button" class="btn-outline ielts-btn" ' +
        'data-action="ielts-quiz-exit">Stop quiz</button></div></div>';
      return html;
    }

    function render() {
      if (destroyed || !container) return;
      if (view.screen === 'detail' && byId[view.detailId]) {
        container.innerHTML =
          '<button type="button" class="btn-outline ielts-btn" data-action="ielts-back-list">' +
          '← All words</button>' + detailHtml(byId[view.detailId], state);
      } else if (view.screen === 'quiz') {
        container.innerHTML = quizHtml();
      } else {
        view.screen = 'list';
        container.innerHTML = listHtml();
      }
    }
    function renderResults() {
      if (destroyed || !container || typeof container.querySelector !== 'function') {
        render(); return;
      }
      var box = container.querySelector('[data-role="results"]');
      if (box) box.innerHTML = resultsHtml();
      else render();
    }

    function startQuiz() {
      var questions = makeQuiz(entries, {
        count: QUIZ_COUNT,
        level: view.level, topic: view.topic,
        seed: 'ielts-' + Date.now() + '-' + Math.random()
      });
      if (!questions.length) { toast('Not enough words for a quiz yet.'); return; }
      view.quiz = { questions: questions, index: 0, score: 0, answered: null, wrong: [] };
      view.screen = 'quiz';
      render();
    }
    function answerQuiz(id) {
      var q = view.quiz;
      if (!q || q.answered) return;
      var cur = q.questions[q.index];
      if (!cur) return;
      q.answered = id;
      if (id === cur.answerId) q.score++;
      else {
        q.wrong.push(cur.entry);
        state.bookmarks[cur.entry.id] = true;
        addToPractice(cur.entry, true);
        persist();
      }
      render();
    }
    function nextQuiz() {
      var q = view.quiz;
      if (!q) return;
      q.index++;
      q.answered = null;
      if (q.index >= q.questions.length) {
        state.quiz.attempts++;
        state.quiz.correct += q.score;
        state.quiz.total += q.questions.length;
        if (q.score > state.quiz.best) state.quiz.best = q.score;
        persist();
      }
      render();
    }

    function onClick(ev) {
      var t = ev && ev.target;
      var btn = t && typeof t.closest === 'function'
        ? t.closest('[data-action]') : null;
      if (!btn) return;
      var action = btn.getAttribute('data-action');
      var id = btn.getAttribute('data-id');
      var value = btn.getAttribute('data-value');
      if (action === 'ielts-open' && byId[id]) {
        view.detailId = id; view.screen = 'detail'; render();
      } else if (action === 'ielts-back-list') {
        view.screen = 'list'; view.detailId = null; render();
      } else if (action === 'ielts-listen' && byId[id]) {
        speak(byId[id].w + '. ' + byId[id].example);
      } else if (action === 'ielts-bookmark' && byId[id]) {
        if (state.bookmarks[id]) delete state.bookmarks[id];
        else state.bookmarks[id] = true;
        persist(); render();
      } else if (action === 'ielts-add-practice' && byId[id]) {
        addToPractice(byId[id], false); render();
      } else if (action === 'ielts-level') {
        view.level = value || ''; view.shown = PAGE_SIZE; render();
      } else if (action === 'ielts-topic') {
        view.topic = value || ''; view.shown = PAGE_SIZE; render();
      } else if (action === 'ielts-letter') {
        view.letter = value || ''; view.shown = PAGE_SIZE; render();
      } else if (action === 'ielts-bookmarks') {
        view.bookmarksOnly = !view.bookmarksOnly; view.shown = PAGE_SIZE; render();
      } else if (action === 'ielts-more') {
        view.shown += PAGE_SIZE; renderResults();
      } else if (action === 'ielts-quiz-start') {
        startQuiz();
      } else if (action === 'ielts-quiz-answer') {
        answerQuiz(id);
      } else if (action === 'ielts-quiz-next') {
        nextQuiz();
      } else if (action === 'ielts-quiz-exit') {
        view.quiz = null; view.screen = 'list'; render();
      }
    }
    function onInput(ev) {
      var t = ev && ev.target;
      if (!t || t.getAttribute('data-role') !== 'search') return;
      view.query = t.value || '';
      view.shown = PAGE_SIZE;
      renderResults();
    }

    if (container && typeof container.addEventListener === 'function') {
      container.addEventListener('click', onClick);
      container.addEventListener('input', onInput);
    }
    render();

    return {
      render: render,
      getState: function () { return state; },
      getView: function () { return view; },
      entries: entries,
      /* Back-button handling for the coordinator: true when the
         press was consumed inside the dictionary. */
      back: function () {
        if (view.screen === 'detail' || view.screen === 'quiz') {
          view.screen = 'list'; view.detailId = null; view.quiz = null;
          render();
          return true;
        }
        return false;
      },
      destroy: function () {
        destroyed = true;
        if (container && typeof container.removeEventListener === 'function') {
          container.removeEventListener('click', onClick);
          container.removeEventListener('input', onInput);
        }
      }
    };
  }

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    COPY: COPY,
    normalize: normalize,
    counts: counts,
    searchEntries: searchEntries,
    dailyEntry: dailyEntry,
    localDateKey: localDateKey,
    makeQuiz: makeQuiz,
    emptyState: emptyState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    practiceSnapshot: practiceSnapshot,
    entryRowHtml: entryRowHtml,
    detailHtml: detailHtml,
    mount: mount
  };

  if (global) global.KsriIeltsDictionary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : this);
