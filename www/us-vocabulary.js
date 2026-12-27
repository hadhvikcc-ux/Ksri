/* ============================================================
   Ksri US Vocabulary (www/us-vocabulary.js)
   docs/US_VOCABULARY.md

   Lazy-loaded Learning hub collection of 600 authored
   American English words and phrases across six categories.
   Data lives in www/us-vocabulary-data.js; both files load
   only on first open, so cold start is unaffected and it
   works offline after install.

   Honesty: meanings and examples authored for Ksri in plain
   words, nothing copied from a dictionary. Levels are
   approximate; the UI says so plainly.
   American spellings and usage throughout; register
   (formal / neutral / informal / slang) is labelled.

   Features: search, category + A-Z + bookmark filters,
   detail card (pronunciation respelling, synonyms,
   collocation, register), Listen via injected speak
   (native TTS first, pause/stop bar), daily US word,
   flashcards, 10-question quiz (wrong answers bookmarked
   and added to practice), Add to practice snapshots for
   the SM-2 engine. Progress in ksri_us_vocabulary_v1,
   in the complete-backup store list.
   ============================================================ */
(function (global) {
  'use strict';
  var STORAGE_KEY = 'ksri_us_vocabulary_v1';
  var PAGE_SIZE = 60;
  var QUIZ_COUNT = 10;
  var HONESTY = 'Authored for Ksri in plain words — not copied from any dictionary. ' +
    'American spelling and usage; levels approximate.';

  function str(v) { return v == null ? '' : String(v); }
  function esc(s) {
    return str(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function wordId(w) {
    return 'usv-' + str(w && w.word).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }
  function categories(data) {
    var order = [], counts = {};
    (data || []).forEach(function (w) {
      if (!counts[w.category]) { counts[w.category] = 0; order.push(w.category); }
      counts[w.category]++;
    });
    return order.map(function (c) { return { name: c, count: counts[c] }; });
  }
  function filterWords(data, opts) {
    opts = opts || {};
    var q = str(opts.query).trim().toLowerCase();
    return (data || []).filter(function (w) {
      if (opts.category && w.category !== opts.category) return false;
      if (opts.letter && str(w.word).charAt(0).toUpperCase() !== opts.letter) return false;
      if (opts.bookmarksOnly && !(opts.bookmarks || {})[wordId(w)]) return false;
      if (!q) return true;
      return (w.word + ' ' + w.meaning + ' ' + (w.synonyms || []).join(' '))
        .toLowerCase().indexOf(q) !== -1;
    });
  }
  function dailyWord(data, date) {
    if (!data || !data.length) return null;
    var d = date || new Date();
    var key = d.getFullYear() * 372 + (d.getMonth() + 1) * 31 + d.getDate();
    return data[key % data.length];
  }
  /* Deterministic quiz: seedable so tests can pin it. */
  function buildQuiz(data, seed) {
    var pool = (data || []).slice();
    var s = (seed == null ? Math.floor(Math.random() * 1e9) : seed) >>> 0;
    function rnd() { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }
    for (var i = pool.length - 1; i > 0; i--) {
      var j = Math.floor(rnd() * (i + 1));
      var t = pool[i]; pool[i] = pool[j]; pool[j] = t;
    }
    return pool.slice(0, Math.min(QUIZ_COUNT, pool.length)).map(function (w, qi) {
      var wrong = [];
      for (var k = 0; k < pool.length && wrong.length < 3; k++) {
        var cand = pool[(qi * 7 + k * 13 + 5) % pool.length];
        if (cand !== w && wrong.indexOf(cand.meaning) === -1) wrong.push(cand.meaning);
      }
      var options = wrong.concat([w.meaning]);
      for (var m = options.length - 1; m > 0; m--) {
        var n = Math.floor(rnd() * (m + 1));
        var tmp = options[m]; options[m] = options[n]; options[n] = tmp;
      }
      return { word: w, options: options, answer: options.indexOf(w.meaning) };
    });
  }

  function mount(container, opts) {
    opts = opts || {};
    var data = opts.data || global.KSRI_US_VOCABULARY || [];
    var storage = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    var state = { bookmarks: {}, addedItems: [], quizTaken: 0, quizCorrect: 0 };
    try {
      var raw = storage && storage.getItem(STORAGE_KEY);
      if (raw) { var p = JSON.parse(raw); if (p && typeof p === 'object') state = Object.assign(state, p); }
    } catch (e) { /* fresh state */ }
    if (!state.bookmarks || typeof state.bookmarks !== 'object') state.bookmarks = {};
    if (!Array.isArray(state.addedItems)) state.addedItems = [];
    var saveWarned = false;
    function save() {
      try {
        if (storage) storage.setItem(STORAGE_KEY, JSON.stringify(state));
        saveWarned = false;
        return true;
      } catch (e) {
        if (!saveWarned) {
          saveWarned = true;
          if (opts.toast) opts.toast('Could not save US Vocabulary progress on this phone — storage may be full.');
        }
        return false;
      }
    }
    var view = { mode: 'list', query: '', category: '', letter: '', bookmarksOnly: false,
      shown: PAGE_SIZE, detail: null, quiz: null, quizIdx: 0, quizScore: 0, quizPicked: -1,
      cardIdx: 0, cardFlipped: false };
    var destroyed = false;

    function snapshot(w) {
      return { id: wordId(w), kind: 'us-vocab', term: w.word, meaning: w.meaning,
        example: w.example, sourceLabel: 'US Vocabulary' };
    }
    function addToPractice(w) {
      var snap = snapshot(w);
      if (!state.addedItems.some(function (x) { return x.id === snap.id; })) {
        state.addedItems.push(snap);
      }
      state.bookmarks[snap.id] = true;
      save();
      if (opts.addToPractice) opts.addToPractice(snap);
    }
    function speakWord(w) {
      if (opts.speak) opts.speak(w.word + '. ' + w.meaning + '. ' + w.example, w.word);
    }
    function detailHtml(w) {
      var id = wordId(w);
      var marked = !!state.bookmarks[id];
      return '<div class="learn-entry"><div class="t">' + esc(w.word) +
        ' <span class="muted small">' + esc(w.pos) + ' · ' + esc(w.pron) + '</span></div>' +
        '<div class="m">' + esc(w.meaning) + '</div>' +
        '<div class="s">“' + esc(w.example) + '”</div>' +
        '<div class="s">Synonyms: ' + esc((w.synonyms || []).join(', ')) + '</div>' +
        '<div class="s">Collocation: ' + esc(w.collocation) + ' · ' + esc(w.category) +
        ' · Register: ' + esc(w.register) + '</div>' +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">' +
        '<button class="btn-outline" style="margin:0" data-action="listen" data-id="' + id + '">Listen</button>' +
        '<button class="btn-outline" style="margin:0" data-action="bookmark" data-id="' + id + '">' +
        (marked ? '★ Bookmarked' : '☆ Bookmark') + '</button>' +
        '<button class="btn-outline" style="margin:0" data-action="practice" data-id="' + id + '">Add to practice</button>' +
        '</div></div>';
    }
    function byId(id) {
      for (var i = 0; i < data.length; i++) if (wordId(data[i]) === id) return data[i];
      return null;
    }
    function render() {
      if (destroyed) return;
      var html = '<p class="muted small">' + esc(HONESTY) + '</p>';
      if (view.mode === 'detail' && view.detail) {
        html += detailHtml(view.detail) +
          '<button class="btn-outline" data-action="back-list">‹ All words</button>';
      } else if (view.mode === 'cards') {
        var cards = filterWords(data, view);
        var w = cards.length ? cards[view.cardIdx % cards.length] : null;
        html += '<div class="micro-label">Flashcards' + (view.category ? ' · ' + esc(view.category) : '') + '</div>';
        if (!w) html += '<p class="muted">No words match the current filters.</p>';
        else {
          html += '<div class="learn-entry" data-action="flip" style="cursor:pointer;min-height:120px">' +
            '<div class="t" style="font-size:1.3em">' + esc(w.word) + '</div>' +
            '<div class="s">' + esc(w.pos) + ' · ' + esc(w.pron) + ' · tap to ' + (view.cardFlipped ? 'hide' : 'reveal') + '</div>' +
            (view.cardFlipped ? '<div class="m">' + esc(w.meaning) + '</div><div class="s">“' + esc(w.example) + '”</div>' : '') +
            '</div><div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button class="btn-outline" style="margin:0" data-action="card-prev">‹ Previous</button>' +
            '<button class="btn-outline" style="margin:0" data-action="card-next">Next ›</button>' +
            '<button class="btn-outline" style="margin:0" data-action="listen" data-id="' + wordId(w) + '">Listen</button>' +
            '<button class="btn-outline" style="margin:0" data-action="back-list">Done</button></div>' +
            '<p class="muted small">Card ' + ((view.cardIdx % cards.length) + 1) + ' of ' + cards.length + '</p>';
        }
      } else if (view.mode === 'quiz') {
        if (!view.quiz) view.quiz = buildQuiz(data);
        if (view.quizIdx >= view.quiz.length) {
          html += '<div class="learn-entry"><div class="t">Quiz complete</div>' +
            '<div class="m">You scored ' + view.quizScore + ' of ' + view.quiz.length + '.</div>' +
            '<div class="s">Wrong answers were bookmarked and added to your practice.</div></div>' +
            '<button class="btn-primary" data-action="quiz-again">New quiz</button> ' +
            '<button class="btn-outline" data-action="back-list">All words</button>';
        } else {
          var q = view.quiz[view.quizIdx];
          html += '<div class="micro-label">US word quiz · ' + (view.quizIdx + 1) + ' of ' + view.quiz.length + '</div>' +
            '<div class="learn-entry"><div class="t">What does “' + esc(q.word.word) + '” mean?</div></div>' +
            q.options.map(function (o, i) {
              var mark = '';
              if (view.quizPicked >= 0) {
                if (i === q.answer) mark = ' ✓';
                else if (i === view.quizPicked) mark = ' ✗';
              }
              return '<button class="btn-outline" style="display:block;width:100%;text-align:left;margin:6px 0" ' +
                'data-action="quiz-pick" data-idx="' + i + '">' + esc(o) + mark + '</button>';
            }).join('') +
            (view.quizPicked >= 0
              ? '<p class="muted small">“' + esc(q.word.example) + '”</p>' +
                '<button class="btn-primary" data-action="quiz-next">Next</button>'
              : '');
        }
      } else {
        var daily = dailyWord(data);
        if (daily) {
          html += '<div class="micro-label">US word of the day</div>' + detailHtml(daily);
        }
        html += '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0">' +
          '<button class="btn-outline" style="margin:0" data-action="open-cards">Flashcards</button>' +
          '<button class="btn-outline" style="margin:0" data-action="open-quiz">Quiz · 10 questions</button>' +
          '<button class="btn-outline" style="margin:0" data-action="toggle-bookmarks">' +
          (view.bookmarksOnly ? '★ Bookmarks only' : '☆ Bookmarks only') + '</button></div>' +
          '<input id="usv-search" type="text" placeholder="Search a word or meaning…" value="' +
          esc(view.query) + '" style="width:100%;margin:4px 0 8px" aria-label="Search US vocabulary">' +
          '<div class="c2-chips">' +
          '<button class="c2-chip' + (view.category ? '' : ' active') + '" data-action="cat" data-cat="">All · ' + data.length + '</button>' +
          categories(data).map(function (c) {
            return '<button class="c2-chip' + (view.category === c.name ? ' active' : '') +
              '" data-action="cat" data-cat="' + esc(c.name) + '">' + esc(c.name) + ' · ' + c.count + '</button>';
          }).join('') + '</div>' +
          '<div class="c2-chips">' +
          '<button class="c2-chip' + (view.letter ? '' : ' active') + '" data-action="letter" data-letter="">A–Z</button>' +
          'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(function (L) {
            return '<button class="c2-chip' + (view.letter === L ? ' active' : '') +
              '" data-action="letter" data-letter="' + L + '">' + L + '</button>';
          }).join('') + '</div>';
        var list = filterWords(data, Object.assign({}, view, { bookmarks: state.bookmarks }));
        html += '<p class="muted small">' + list.length + ' word' + (list.length === 1 ? '' : 's') + '</p>';
        if (!list.length) html += '<p class="muted">No words match. Try a shorter search or clear the filters.</p>';
        html += list.slice(0, view.shown).map(function (w) {
          var id = wordId(w);
          return '<div class="learn-entry" data-action="open" data-id="' + id + '" style="cursor:pointer">' +
            '<div class="t">' + esc(w.word) + (state.bookmarks[id] ? ' ★' : '') +
            ' <span class="muted small">' + esc(w.pos) + ' · ' + esc(w.register) + '</span></div>' +
            '<div class="m">' + esc(w.meaning) + '</div></div>';
        }).join('');
        if (list.length > view.shown) {
          html += '<button class="btn-outline" data-action="more">Show more (' +
            (list.length - view.shown) + ' remaining)</button>';
        }
      }
      container.innerHTML = html;
      var search = container.querySelector ? container.querySelector('#usv-search') : null;
      if (search && view.query) {
        search.focus();
        if (search.setSelectionRange) search.setSelectionRange(search.value.length, search.value.length);
      }
    }
    function onClick(e) {
      var t = e.target;
      while (t && t !== container && !(t.getAttribute && t.getAttribute('data-action'))) t = t.parentNode;
      if (!t || t === container) return;
      var action = t.getAttribute('data-action');
      var id = t.getAttribute('data-id');
      if (action === 'open') { view.detail = byId(id); view.mode = 'detail'; }
      else if (action === 'back-list') { view.mode = 'list'; view.detail = null; view.quiz = null; }
      else if (action === 'listen') { var w1 = byId(id); if (w1) speakWord(w1); return; }
      else if (action === 'bookmark') {
        if (state.bookmarks[id]) delete state.bookmarks[id]; else state.bookmarks[id] = true;
        save();
      } else if (action === 'practice') {
        var w2 = byId(id);
        if (w2) { addToPractice(w2); if (opts.toast) opts.toast('Added to your practice bookmarks'); }
      } else if (action === 'cat') { view.category = t.getAttribute('data-cat') || ''; view.shown = PAGE_SIZE; view.cardIdx = 0; }
      else if (action === 'letter') { view.letter = t.getAttribute('data-letter') || ''; view.shown = PAGE_SIZE; }
      else if (action === 'toggle-bookmarks') { view.bookmarksOnly = !view.bookmarksOnly; view.shown = PAGE_SIZE; }
      else if (action === 'more') { view.shown += PAGE_SIZE; }
      else if (action === 'open-cards') { view.mode = 'cards'; view.cardIdx = 0; view.cardFlipped = false; }
      else if (action === 'flip') { view.cardFlipped = !view.cardFlipped; }
      else if (action === 'card-next') { view.cardIdx++; view.cardFlipped = false; }
      else if (action === 'card-prev') { view.cardIdx = Math.max(0, view.cardIdx - 1); view.cardFlipped = false; }
      else if (action === 'open-quiz') { view.mode = 'quiz'; view.quiz = buildQuiz(data); view.quizIdx = 0; view.quizScore = 0; view.quizPicked = -1; }
      else if (action === 'quiz-again') { view.quiz = buildQuiz(data); view.quizIdx = 0; view.quizScore = 0; view.quizPicked = -1; }
      else if (action === 'quiz-pick') {
        if (view.quizPicked >= 0) return;
        view.quizPicked = parseInt(t.getAttribute('data-idx'), 10);
        var q = view.quiz[view.quizIdx];
        state.quizTaken++;
        if (view.quizPicked === q.answer) { view.quizScore++; state.quizCorrect++; }
        else addToPractice(q.word);
        save();
      } else if (action === 'quiz-next') { view.quizIdx++; view.quizPicked = -1; }
      else return;
      render();
    }
    function onInput(e) {
      if (e.target && e.target.id === 'usv-search') {
        view.query = e.target.value || '';
        view.shown = PAGE_SIZE;
        render();
      }
    }
    container.addEventListener('click', onClick);
    container.addEventListener('input', onInput);
    render();
    return {
      back: function () {
        if (view.mode !== 'list') { view.mode = 'list'; view.detail = null; view.quiz = null; render(); return true; }
        return false;
      },
      destroy: function () {
        destroyed = true;
        container.removeEventListener('click', onClick);
        container.removeEventListener('input', onInput);
      },
      _state: function () { return state; },
      _view: function () { return view; }
    };
  }

  var api = { mount: mount, STORAGE_KEY: STORAGE_KEY,
    _test: { wordId: wordId, categories: categories, filterWords: filterWords,
      dailyWord: dailyWord, buildQuiz: buildQuiz, HONESTY: HONESTY } };
  global.KsriUsVocabulary = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
