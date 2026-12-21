/* ============================================================
   Ksri Daily Plan — "Today's 10 minutes" (www/daily-plan.js)
   docs/DAILY_PLAN.md

   A small rule-based plan for the Learning hub. It invents
   nothing and generates nothing: it only COUNTS what is
   already waiting in the existing on-phone progress stores
   and turns those counts into a short ordered checklist —

     1. due English SM-2 flashcards
        (ksri_learning_practice_v1 .cards, dueAt <= now)
     2. maths mistake retries
        (ksri_maths_progress_v1 .mistakes, not mastered)
     3. due maths formula cards
        (ksri_maths_progress_v1 .cards, dueAt <= now)
     4. one dictation sentence (marker step)
     5. the daily word (marker step)

   Each step is capped so the whole plan stays around ten
   minutes; anything over a cap simply stays due for
   tomorrow and the step says so. estimatedMinutes is an
   ESTIMATE from fixed per-item allowances (see MINUTES),
   never a promise — the UI copy says "about".

   This module owns exactly one storage key,
   ksri_daily_plan_v1:
     { version: 1, lastDoneDate: 'YYYY-MM-DD' | null,
       streak: <int>, doneSteps: { 'YYYY-MM-DD': [kind…] } }
   A day counts towards the streak when the learner ticks
   at least one step done that day (markStepDone). Ticking
   is self-reported — this module cannot see inside the
   flashcard/maths/dictation screens, so it never claims a
   step was verified. The other stores are read-only here.

   Lazy-load friendly: nothing is read or computed at load
   time, there are no dependencies, and every storage read
   is guarded — corrupt or unavailable storage yields an
   honest empty/short plan, never a crash. render(deps)
   returns an HTML string for the hub card; its buttons
   carry data-action attributes for the parent (app.js) to
   wire to the existing screens. No inline handlers.

   Browser:  window.KsriDailyPlan
   Node:     const DP = require('./daily-plan.js')  (tests)
   ============================================================ */
(function (global) {
  'use strict';

  var STORAGE_KEY = 'ksri_daily_plan_v1';
  var PRACTICE_KEY = 'ksri_learning_practice_v1'; /* read-only */
  var MATHS_KEY = 'ksri_maths_progress_v1';       /* read-only */
  var STATE_VERSION = 1;
  var KEEP_DAYS = 90; /* doneSteps history kept; older pruned */

  /* Step kinds, in plan order. Stored in doneSteps, so keep
     these strings stable. */
  var KINDS = ['flashcards', 'maths-mistakes', 'formula-cards',
    'dictation', 'daily-word'];

  /* Caps: the most of each kind one day's plan asks for.
     8 + 5 + 6 + 1 + 1 at the allowances below ≈ 10 min. */
  var CAPS = {
    'flashcards': 8,
    'maths-mistakes': 5,
    'formula-cards': 6,
    'dictation': 1,
    'daily-word': 1
  };

  /* Estimated minutes per item. Allowances, not timings:
     a flashcard grade, a mistake retry, a formula recall,
     one listen-type-check sentence, reading the daily word. */
  var MINUTES = {
    'flashcards': 0.4,
    'maths-mistakes': 0.5,
    'formula-cards': 0.33,
    'dictation': 1.5,
    'daily-word': 0.8
  };

  var ACTIONS = {
    'flashcards': 'open-flashcards',
    'maths-mistakes': 'open-maths-mistakes',
    'formula-cards': 'open-formula-cards',
    'dictation': 'open-dictation',
    'daily-word': 'open-daily-word'
  };

  var ICONS = {
    'flashcards': 'refresh',
    'maths-mistakes': 'check-square',
    'formula-cards': 'book',
    'dictation': 'volume',
    'daily-word': 'star'
  };

  /* ---------------- small helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function str(v) { return v == null ? '' : String(v); }
  function trim(v) { return str(v).trim(); }
  function num(v, fallback) {
    var n = typeof v === 'number' ? v : Number(v);
    return isFinite(n) ? n : fallback;
  }
  function count0(v) { return Math.max(0, Math.floor(num(v, 0))); }
  function round1(n) { return Math.round(n * 10) / 10; }
  function plural(n, one, many) { return n === 1 ? one : many; }

  function esc(s) {
    if (global && typeof global.esc === 'function') {
      try { return global.esc(s); } catch (e) { /* fall through */ }
    }
    return str(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;',
        '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ic(name) {
    try {
      return (global && typeof global.ic === 'function') ? global.ic(name) : '';
    } catch (e) { return ''; }
  }

  /* ---------------- dates (local timezone) ---------------- */

  function pad2(n) { return (n < 10 ? '0' : '') + n; }

  function _isDateKey(s) {
    if (typeof s !== 'string') return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return false;
    var y = +m[1], mo = +m[2], da = +m[3];
    if (mo < 1 || mo > 12 || da < 1 || da > 31) return false;
    var d = new Date(Date.UTC(y, mo - 1, da));
    return d.getUTCFullYear() === y && d.getUTCMonth() === mo - 1 &&
      d.getUTCDate() === da;
  }

  /* _todayKey(input?) -> 'YYYY-MM-DD' in the LOCAL timezone.
     Accepts a Date, epoch ms, an ISO/date string, a valid
     date key (returned as-is), or nothing (now). Unlike
     learning-practice.js dateKey this never throws: an
     unusable input falls back to today, because a hub card
     must render even if a caller passes something odd. */
  function _todayKey(input) {
    if (typeof input === 'string' && _isDateKey(input)) return input;
    /* A date-key-shaped but impossible date (2026-02-30) must
       not roll over into March — fall back to today. */
    if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input)) {
      input = null;
    }
    var d = input == null ? new Date()
      : input instanceof Date ? input
      : new Date(input);
    if (isNaN(d.getTime())) d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' +
      pad2(d.getDate());
  }

  /* Shift a date key by whole days, in UTC so DST never
     produces a 23/25-hour "day". Invalid key -> returned
     unchanged (callers only pass keys they validated). */
  function _addDays(key, days) {
    if (!_isDateKey(key)) return key;
    var p = key.split('-');
    var d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + days));
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' +
      pad2(d.getUTCDate());
  }

  function toMs(now) {
    if (now == null) return Date.now();
    if (now instanceof Date) return now.getTime();
    if (typeof now === 'number' && isFinite(now)) return now;
    if (typeof now === 'string' && _isDateKey(now)) {
      var p = now.split('-');
      return new Date(+p[0], +p[1] - 1, +p[2], 12).getTime();
    }
    var t = new Date(now).getTime();
    return isNaN(t) ? Date.now() : t;
  }

  /* deps may carry the clock as now / date / today. */
  function depsNow(deps) {
    if (!isObj(deps)) return Date.now();
    if (deps.now != null) return toMs(deps.now);
    if (deps.date != null) return toMs(deps.date);
    if (deps.today != null) return toMs(deps.today);
    return Date.now();
  }

  /* ---------------- storage (all guarded) ---------------- */

  function storageOf(deps) {
    if (isObj(deps) && deps.storage) return deps.storage;
    try {
      return (global && global.localStorage) ||
        (typeof localStorage !== 'undefined' ? localStorage : null);
    } catch (e) { return null; }
  }

  function readJson(store, key) {
    if (!store) return null;
    try {
      var raw = store.getItem(key);
      if (!raw) return null;
      var v = typeof raw === 'string' ? JSON.parse(raw) : raw;
      return isObj(v) ? v : null;
    } catch (e) { return null; }
  }

  function emptyState() {
    return { version: STATE_VERSION, lastDoneDate: null, streak: 0,
      doneSteps: {} };
  }

  /* normalizeState(raw) -> state. Tolerant of a JSON string,
     null, partial/older shapes. Never throws; anything
     unusable is dropped, not guessed. doneSteps arrays are
     de-duplicated and capped so a corrupt value cannot grow
     the stored state without bound. */
  function normalizeState(raw) {
    var state = emptyState();
    var data = raw;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (e) { return state; }
    }
    if (!isObj(data)) return state;
    if (_isDateKey(data.lastDoneDate)) state.lastDoneDate = data.lastDoneDate;
    state.streak = count0(data.streak);
    if (isObj(data.doneSteps)) {
      Object.keys(data.doneSteps).forEach(function (day) {
        if (!_isDateKey(day) || !Array.isArray(data.doneSteps[day])) return;
        var seen = {}, kinds = [];
        data.doneSteps[day].forEach(function (k) {
          var kind = trim(k);
          if (!kind || kind.length > 40 || seen[kind]) return;
          seen[kind] = true;
          kinds.push(kind);
        });
        if (kinds.length) state.doneSteps[day] = kinds.slice(0, 20);
      });
    }
    /* A lastDoneDate with no streak still means one done day. */
    if (state.lastDoneDate && state.streak < 1) state.streak = 1;
    return state;
  }

  /* loadState(depsOrStorage?) — accepts {storage} deps, a
     bare {getItem,setItem} stub, or nothing (localStorage). */
  function loadState(deps) {
    var store = (deps && typeof deps.getItem === 'function')
      ? deps : storageOf(deps);
    return normalizeState(readJson(store, STORAGE_KEY));
  }

  /* saveState(state, depsOrStorage?) -> true if written.
     Never throws (quota / private mode -> false). */
  function saveState(state, deps) {
    var store = (deps && typeof deps.setItem === 'function')
      ? deps : storageOf(deps);
    if (!store) return false;
    try {
      store.setItem(STORAGE_KEY, JSON.stringify(normalizeState(state)));
      return true;
    } catch (e) { return false; }
  }

  /* ---------------- streak ---------------- */

  /* _nextStreak(state, todayKey) -> int. Pure.
     The streak a day would have if a step is ticked done on
     todayKey, given the stored {lastDoneDate, streak}:
       lastDoneDate is today     -> unchanged (at least 1)
       lastDoneDate is yesterday -> streak + 1
       older / never             -> 1 (a fresh start)
       in the future (clock moved backwards) -> unchanged;
         a streak is never punished for the clock. */
  function _nextStreak(state, todayKey) {
    var s = normalizeState(state);
    var today = _todayKey(todayKey);
    if (!s.lastDoneDate) return 1;
    if (s.lastDoneDate === today) return Math.max(1, s.streak);
    if (s.lastDoneDate === _addDays(today, -1)) return s.streak + 1;
    if (s.lastDoneDate > today) return Math.max(1, s.streak);
    return 1;
  }

  /* Consecutive done days ending at `endKey`, from doneSteps
     alone. Fallback when lastDoneDate/streak were lost but
     the per-day ticks survive. */
  function runEndingAt(doneSteps, endKey) {
    var n = 0, cursor = endKey;
    while (doneSteps[cursor] && doneSteps[cursor].length) {
      n += 1;
      cursor = _addDays(cursor, -1);
    }
    return n;
  }

  /* streakInfo(deps?) ->
       { streak, current, lastDoneDate, doneToday,
         doneStepsToday: [kind…], atRisk }
     deps: { now|date|today, storage, state }.
     Honest today/yesterday logic: the streak is current
     while the last done day is today or yesterday —
     yesterday is the one-day grace so it does not read as
     broken before today's practice. After a full missed
     day current is 0 (atRisk is true exactly in the
     yesterday-but-not-today case). `streak` and `current`
     are the same number, under both names. */
  function streakInfo(deps) {
    var d = isObj(deps) ? deps : {};
    var state = d.state != null ? normalizeState(d.state) : loadState(d);
    var today = _todayKey(depsNow(d));
    var yesterday = _addDays(today, -1);
    var doneToday = !!(state.doneSteps[today] &&
      state.doneSteps[today].length) || state.lastDoneDate === today;

    var current = 0;
    if (state.lastDoneDate === today || state.lastDoneDate === yesterday ||
        (state.lastDoneDate && state.lastDoneDate > today)) {
      current = Math.max(1, state.streak);
    }
    /* Self-heal from the per-day ticks if they show a longer
       live run than the stored counter (partial corruption). */
    var derived = runEndingAt(state.doneSteps,
      state.doneSteps[today] ? today : yesterday);
    if (derived > current) current = derived;

    return {
      streak: current,
      current: current,
      lastDoneDate: state.lastDoneDate,
      doneToday: doneToday,
      doneStepsToday: (state.doneSteps[today] || []).slice(),
      atRisk: !doneToday && current > 0 &&
        (state.lastDoneDate === yesterday ||
          !!(state.doneSteps[yesterday] && state.doneSteps[yesterday].length))
    };
  }

  /* markStepDone(kind, deps?) -> { kind, date, doneSteps,
       streak, alreadyDone, saved }
     Records the tick for today, advances the streak via
     _nextStreak (first tick of the day only — ticking more
     steps the same day never inflates it), prunes tick
     history older than KEEP_DAYS, and persists. deps:
     { now|date|today, storage }. An empty kind is ignored
     (alreadyDone/saved false, state untouched). */
  function markStepDone(kind, deps) {
    var d = isObj(deps) ? deps : {};
    var k = trim(kind).slice(0, 40);
    var today = _todayKey(depsNow(d));
    var state = loadState(d);
    if (!k) {
      return { kind: k, date: today, doneSteps: [], streak: streakInfo(d).current,
        alreadyDone: false, saved: false };
    }
    var kinds = state.doneSteps[today] || [];
    var alreadyDone = kinds.indexOf(k) !== -1;
    if (!alreadyDone) kinds = kinds.concat([k]);
    state.doneSteps[today] = kinds;
    if (!state.lastDoneDate || state.lastDoneDate < today) {
      state.streak = _nextStreak(state, today);
      state.lastDoneDate = today;
    }
    var cutoff = _addDays(today, -KEEP_DAYS);
    Object.keys(state.doneSteps).forEach(function (day) {
      if (day < cutoff) delete state.doneSteps[day];
    });
    var saved = saveState(state, d);
    return {
      kind: k,
      date: today,
      doneSteps: kinds.slice(),
      streak: streakInfo({ state: state, now: depsNow(d) }).current,
      alreadyDone: alreadyDone,
      saved: saved
    };
  }

  /* ---------------- counting what is waiting ---------------- */

  /* A caller-supplied count/list, normalised:
       number            -> that count
       array             -> its length (elements with a
                            numeric dueAt in the future are
                            excluded — they are not due)
       {count|due|total} -> that number
       {items|list}      -> as array
       boolean           -> 1 / 0
     Returns null when the value says nothing, so the caller
     can fall back to reading storage. */
  function suppliedCount(value, nowMs) {
    if (value == null) return null;
    if (typeof value === 'number') return count0(value);
    if (typeof value === 'boolean') return value ? 1 : 0;
    if (Array.isArray(value)) {
      return value.filter(function (item) {
        if (!item) return false;
        var dueAt = isObj(item)
          ? (typeof item.dueAt === 'number' ? item.dueAt
            : isObj(item.card) && typeof item.card.dueAt === 'number'
              ? item.card.dueAt : null)
          : null;
        return dueAt == null || dueAt <= nowMs;
      }).length;
    }
    if (isObj(value)) {
      if (Array.isArray(value.items)) return suppliedCount(value.items, nowMs);
      if (Array.isArray(value.list)) return suppliedCount(value.list, nowMs);
      var keys = ['count', 'due', 'total', 'dueCount'];
      for (var i = 0; i < keys.length; i++) {
        if (typeof value[keys[i]] === 'number') return count0(value[keys[i]]);
      }
    }
    return null;
  }

  function firstSupplied(deps, names, nowMs) {
    for (var i = 0; i < names.length; i++) {
      if (deps[names[i]] !== undefined) {
        var n = suppliedCount(deps[names[i]], nowMs);
        if (n != null) return n;
      }
    }
    return null;
  }

  /* Due cards in a {id: {dueAt,…}} map (both the English
     practice store and the maths formula store use it).
     Never-reviewed items have no card and are NOT counted:
     this step is reviews that are due, honestly labelled. */
  function dueInCardMap(cards, nowMs) {
    if (!isObj(cards)) return 0;
    var n = 0;
    Object.keys(cards).forEach(function (id) {
      var c = cards[id];
      if (isObj(c) && typeof c.dueAt === 'number' && c.dueAt <= nowMs) n += 1;
    });
    return n;
  }

  /* Active maths mistakes, mirroring maths.js mistakesList:
     a real question with options and an answer, not yet
     mastered. */
  function activeMistakes(list) {
    if (!Array.isArray(list)) return [];
    return list.filter(function (m) {
      return isObj(m) && !m.mastered && typeof m.q === 'string' &&
        Array.isArray(m.options) && m.options.length >= 2 &&
        typeof m.answer === 'number' && m.options[m.answer] != null;
    });
  }

  function uniqueTexts(texts, max) {
    var seen = {}, out = [];
    texts.forEach(function (t) {
      var s = trim(t);
      if (!s || seen[s] || out.length >= max) return;
      seen[s] = true;
      out.push(s);
    });
    return out;
  }

  /* ---------------- the plan ---------------- */

  /* buildPlan(deps?) -> {
       date, title, steps: [{ kind, label, detail, action,
         count, total, estimatedMinutes, done }…],
       estimatedMinutes, estimateNote, doneCount, allDone }
     deps (all optional):
       now | date | today   clock (Date | ms | date key)
       storage              {getItem,setItem} stub
       dueCards             English due count/list
                            (aliases: flashcardsDue, dueCount)
       mathsMistakes        mistake count/list
                            (aliases: mistakes, mistakeCount)
       formulaDue           formula due count/list
                            (aliases: formulaCards, formulaCount)
       dailyWord            {term,…} | 'term' | false to omit
       dictation            {source,…} | false to omit
                            (a sentence's text is never shown)
       include              {dictation:false, 'daily-word':false}
       caps                 per-kind cap overrides
       state / doneSteps    tick state override (tests)
     Anything not supplied is read from the existing stores.
     Zero-count review steps are omitted; the two marker
     steps are always present unless explicitly omitted, so
     a quiet day still has a short honest plan. */
  function buildPlan(deps) {
    var d = isObj(deps) ? deps : {};
    var nowMs = depsNow(d);
    var today = _todayKey(nowMs);
    var store = storageOf(d);
    var caps = {};
    KINDS.forEach(function (k) {
      caps[k] = isObj(d.caps) && d.caps[k] != null
        ? count0(d.caps[k]) : CAPS[k];
    });
    var include = isObj(d.include) ? d.include : {};

    var practice = null, maths = null;
    function practiceStore() {
      if (practice === null) practice = readJson(store, PRACTICE_KEY) || {};
      return practice;
    }
    function mathsStore() {
      if (maths === null) maths = readJson(store, MATHS_KEY) || {};
      return maths;
    }

    var dueTotal = firstSupplied(d,
      ['dueCards', 'flashcardsDue', 'dueCount'], nowMs);
    if (dueTotal == null) dueTotal = dueInCardMap(practiceStore().cards, nowMs);

    var mistakeTotal = firstSupplied(d,
      ['mathsMistakes', 'mistakes', 'mistakeCount'], nowMs);
    var mistakeTopics = [];
    if (mistakeTotal == null) {
      var active = activeMistakes(mathsStore().mistakes);
      mistakeTotal = active.length;
      mistakeTopics = uniqueTexts(active.map(function (m) {
        return isObj(m.ref) ? m.ref.title : '';
      }), 3);
    } else if (Array.isArray(d.mathsMistakes) || Array.isArray(d.mistakes)) {
      var supplied = Array.isArray(d.mathsMistakes) ? d.mathsMistakes : d.mistakes;
      mistakeTopics = uniqueTexts(supplied.map(function (m) {
        return isObj(m) && isObj(m.ref) ? m.ref.title : '';
      }), 3);
    }

    var formulaTotal = firstSupplied(d,
      ['formulaDue', 'formulaCards', 'formulaCount'], nowMs);
    if (formulaTotal == null) {
      formulaTotal = dueInCardMap(mathsStore().cards, nowMs);
    }

    var dueTerms = [];
    if (Array.isArray(d.dueCards)) {
      dueTerms = uniqueTexts(d.dueCards.map(function (item) {
        return isObj(item) ? (item.term || item.title || '') : '';
      }), 3);
    }

    var state = d.state != null ? normalizeState(d.state) : loadState(d);
    var doneKinds = Array.isArray(d.doneSteps) ? d.doneSteps
      : (state.doneSteps[today] || []);

    var steps = [];
    function addStep(kind, total, label, detail) {
      var count = Math.min(total, caps[kind]);
      if (count <= 0) return;
      steps.push({
        kind: kind,
        label: label(count, total),
        detail: detail(count, total),
        action: ACTIONS[kind],
        count: count,
        total: total,
        estimatedMinutes: round1(count * MINUTES[kind]),
        done: doneKinds.indexOf(kind) !== -1
      });
    }
    function overCapNote(count, total) {
      return total > count
        ? ' ' + total + ' are waiting in total — the rest stay due for tomorrow.'
        : '';
    }

    addStep('flashcards', dueTotal,
      function (count) {
        return 'Review ' + count + ' due ' +
          plural(count, 'flashcard', 'flashcards');
      },
      function (count, total) {
        return 'English spaced-repetition cards that are due now.' +
          (dueTerms.length ? ' Starts with: ' + dueTerms.join(', ') + '.' : '') +
          overCapNote(count, total);
      });

    addStep('maths-mistakes', mistakeTotal,
      function (count) {
        return 'Retry ' + count + ' maths ' +
          plural(count, 'mistake', 'mistakes');
      },
      function (count, total) {
        return 'Questions you got wrong before — retry until right.' +
          (mistakeTopics.length
            ? ' From: ' + mistakeTopics.join(', ') + '.' : '') +
          overCapNote(count, total);
      });

    addStep('formula-cards', formulaTotal,
      function (count) {
        return 'Review ' + count + ' due formula ' +
          plural(count, 'card', 'cards');
      },
      function (count, total) {
        return 'Maths formula flashcards that are due now.' +
          overCapNote(count, total);
      });

    if (d.dictation !== false && include.dictation !== false) {
      var dictSource = isObj(d.dictation)
        ? trim(d.dictation.source || d.dictation.label) : '';
      addStep('dictation', 1,
        function () { return 'Dictation: 1 sentence'; },
        function () {
          return 'Listen, type what you hear, then check it word by word.' +
            (dictSource ? ' From: ' + dictSource + '.' : '');
        });
    }

    if (d.dailyWord !== false && include['daily-word'] !== false) {
      var wordTerm = typeof d.dailyWord === 'string' ? trim(d.dailyWord)
        : isObj(d.dailyWord) ? trim(d.dailyWord.term || d.dailyWord.title) : '';
      addStep('daily-word', 1,
        function () { return 'Daily word'; },
        function () {
          return wordTerm
            ? 'Today’s word is “' + wordTerm + '” — tap to see what it means.'
            : 'See today’s word and what it means.';
        });
    }

    var estimated = round1(steps.reduce(function (sum, s) {
      return sum + s.estimatedMinutes;
    }, 0));
    var doneCount = steps.filter(function (s) { return s.done; }).length;

    return {
      date: today,
      title: 'Today’s 10 minutes',
      steps: steps,
      estimatedMinutes: estimated,
      estimateNote: steps.length
        ? 'About ' + Math.max(1, Math.round(estimated)) + ' min (estimate)'
        : 'Nothing due today',
      doneCount: doneCount,
      allDone: steps.length > 0 && doneCount === steps.length
    };
  }

  /* ---------------- hub card HTML ---------------- */

  /* render(deps?) -> HTML string for the Learning hub card.
     Same deps as buildPlan, plus:
       plan    a prebuilt buildPlan() result
       streak  a prebuilt streakInfo() result
       title   card title override
     Buttons (parent wires these; no inline handlers):
       data-action="daily-plan-open" data-kind data-step-action
       data-action="daily-plan-done" data-kind   (tick a step)
     Uses the hub's existing classes (learn-entry, t/m/s,
     btn-outline, micro-label) so no new CSS is needed.
     Every dynamic string is escaped. */
  function render(deps) {
    var d = isObj(deps) ? deps : {};
    var plan = isObj(d.plan) && Array.isArray(d.plan.steps)
      ? d.plan : buildPlan(d);
    var info = isObj(d.streak) ? d.streak : streakInfo(d);
    var current = count0(info.current != null ? info.current : info.streak);
    var title = trim(d.title) || plan.title || 'Today’s 10 minutes';

    var streakLine;
    if (plan.allDone) {
      streakLine = '✓ All steps done today' +
        (current ? ' · 🔥 ' + current + '-day streak' : '') + '.';
    } else if (current > 0 && info.atRisk) {
      streakLine = '🔥 ' + current + '-day streak — tick a step today to keep it.';
    } else if (current > 0) {
      streakLine = '🔥 ' + current + '-day streak.';
    } else {
      streakLine = 'Tick a step done to start your streak.';
    }

    var meta = (plan.estimateNote ||
      (plan.steps.length ? 'About 10 min (estimate)' : 'Nothing due today')) +
      ' · ' + plan.doneCount + ' of ' + plan.steps.length + ' steps done';

    var body;
    if (!plan.steps.length) {
      body = '<div class="m">Nothing is due today. New flashcards, ' +
        'mistakes and formula cards will appear here as they come due.</div>';
    } else {
      body = plan.steps.map(function (step) {
        var kind = trim(step.kind);
        var icon = ic(ICONS[kind] || 'book');
        var mark = step.done ? '✓' : '○';
        return '<div class="daily-plan-step" data-kind="' + esc(kind) + '"' +
          ' style="display:flex;gap:10px;align-items:flex-start;' +
          'padding:8px 0;border-top:1px solid var(--border,rgba(0,0,0,.08))">' +
          '<span aria-hidden="true" style="min-width:20px;text-align:center">' +
          mark + '</span>' +
          '<div style="flex:1;min-width:0">' +
          '<div class="t">' + (icon ? icon + ' ' : '') + esc(step.label) +
          (step.done ? ' ✓' : '') + '</div>' +
          '<div class="m">' + esc(step.detail) + '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">' +
          '<button class="btn-outline" style="margin:0" ' +
          'data-action="daily-plan-open" data-kind="' + esc(kind) + '" ' +
          'data-step-action="' + esc(step.action || ACTIONS[kind] || '') + '">' +
          (step.done ? 'Open again' : 'Open') + '</button>' +
          (step.done ? ''
            : '<button class="btn-outline" style="margin:0" ' +
              'data-action="daily-plan-done" data-kind="' + esc(kind) + '">' +
              '✓ Mark done</button>') +
          '</div></div></div>';
      }).join('');
    }

    return '<div class="micro-label">Daily plan</div>' +
      '<div class="learn-entry daily-plan-card">' +
      '<div class="t">' + esc(title) + '</div>' +
      '<div class="m">' + esc(meta) + '</div>' +
      '<div class="s">' + esc(streakLine) + '</div>' +
      body +
      '<div class="s" style="margin-top:8px">Times are estimates. ' +
      'Ticking a step is your own record — Ksri does not check it.</div>' +
      '</div>';
  }

  /* ---------------- export ---------------- */

  var api = {
    STORAGE_KEY: STORAGE_KEY,
    PRACTICE_KEY: PRACTICE_KEY,
    MATHS_KEY: MATHS_KEY,
    STATE_VERSION: STATE_VERSION,
    KINDS: KINDS.slice(),
    CAPS: CAPS,
    MINUTES: MINUTES,
    ACTIONS: ACTIONS,
    buildPlan: buildPlan,
    render: render,
    markStepDone: markStepDone,
    streakInfo: streakInfo,
    loadState: loadState,
    saveState: saveState,
    normalizeState: normalizeState,
    emptyState: emptyState,
    _todayKey: _todayKey,
    _nextStreak: _nextStreak,
    _addDays: _addDays,
    _isDateKey: _isDateKey
  };

  if (global) global.KsriDailyPlan = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window
  : typeof globalThis !== 'undefined' ? globalThis : this);
