/* Ksri Maths Learning (www/maths.js) — engine + UI.
   Lazy-loaded with www/maths-content.js on first open from the
   Learning hub, so cold start never parses maths data (build 145
   lazy-load pattern preserved). Content is authored for Ksri,
   aligned to Indian school (NCERT) topic names; it is not copied
   textbook text. "Short videos" are in-app animated visual lessons:
   pure code/SVG step-by-step animations with play/pause, captions
   and Listen narration via the shared native-TTS path — no video
   files, no hosting, fully offline. Classes are interactive
   (2026-12-21): every topic has a slider/stepper concept explorer,
   try-it-yourself checks inside its animated lesson, and guided
   step-by-step practice checked per step. Infographics are SVG/CSS
   practical-understanding cards. Progress lives in its own
   localStorage key; English learning progress is untouched. */
(function () {
  'use strict';
  var W = (typeof window !== 'undefined') ? window : {};
  function esc(s) { return W.esc ? W.esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ic(n) { return W.ic ? W.ic(n) : ''; }
  function toast(m) { if (W.toast) W.toast(m); }
  function data() { return W.KSRI_MATHS || { classes: [], tricks: [], infographics: [] }; }
  function el() { return document.getElementById('learning-screen'); }

  var view = { name: 'home' };
  var stack = [];
  var quiz = null;       /* {title, qs, i, score, answered, key, note, mistakesAdded} */
  var retry = null;      /* Mistake Notebook retry session {queue, i, options, answer, answered, mastered} */
  var flash = null;      /* formula flashcard session {queue, i, flipped, reviewed, againCounts, classN} */
  var speed = null;      /* {left, score, q, timer} */
  var player = null;     /* {title, steps, i, playing, timer, visual} */
  var abacus = [0, 0, 0, 0]; /* thousands..ones, each 0-9 */
  var abacusTarget = null;
  var finger9 = 7, fingerA = 7, fingerB = 8, tableN = 9, tableSel = null;

  function progress() {
    try { var p = JSON.parse(localStorage.getItem('ksri_maths_progress_v1') || 'null'); return (p && typeof p === 'object') ? p : { done: {}, tests: {} }; }
    catch (e) { return { done: {}, tests: {} }; }
  }
  var saveWarned = false;
  /* A failed write must never look like saved progress: warn once
     per failure streak (caretaker 2026-12-26, backlog save-honesty
     round 2, same pattern as PM/IELTS in build 160). */
  function saveProgress(p) {
    try { localStorage.setItem('ksri_maths_progress_v1', JSON.stringify(p)); saveWarned = false; return true; }
    catch (e) {
      if (!saveWarned) { saveWarned = true; toast('Maths progress could not be saved on this phone (storage full or blocked) — it may be lost when you leave.'); }
      return false;
    }
  }

  function cls(n) { var cs = data().classes; for (var i = 0; i < cs.length; i++) if (cs[i].class === n) return cs[i]; return null; }
  function topicById(id) {
    var cs = data().classes;
    for (var i = 0; i < cs.length; i++) { var ts = cs[i].topics || []; for (var j = 0; j < ts.length; j++) if (ts[j].id === id) return { cls: cs[i], topic: ts[j] }; }
    return null;
  }
  function trickById(id) { var ts = data().tricks; for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i]; return null; }

  /* ---------- Mistake Notebook + formula flashcards (progress) ----------
     Both extend ksri_maths_progress_v1 compatibly: old progress
     ({done, tests, speedBest}) loads unchanged and the new keys are
     only written when a feature is first used.
       mistakes: [{id, q, options, answer, correct, why,
                   ref:{kind:'topic'|'trick', id, title},
                   source:'mini'|'class'|'trick'|'practice',
                   at, retries, wrongs, mastered, masteredAt}]
       cards:    {topicId: {ease, intervalDays, repetitions, dueAt,
                   lastReviewedAt, lapses}} — same card shape and
                   SM-2 variant as www/learning-practice.js, but
                   stored maths-locally so English practice is
                   untouched. */
  function hashStr(s) {
    var h = 5381; s = String(s);
    for (var i = 0; i < s.length; i++) h = (((h << 5) + h) + s.charCodeAt(i)) >>> 0;
    return h.toString(36);
  }
  function mistakesList(p) {
    if (!p || !Array.isArray(p.mistakes)) return [];
    return p.mistakes.filter(function (m) {
      return m && typeof m.q === 'string' && Array.isArray(m.options) && m.options.length >= 2 &&
        typeof m.answer === 'number' && m.options[m.answer] != null;
    });
  }
  function activeMistakes(p) { return mistakesList(p || progress()).filter(function (m) { return !m.mastered; }); }
  function collectMistake(q) {
    if (!q || typeof q.q !== 'string' || !Array.isArray(q.options) || q.options[q.answer] == null) return false;
    var ref = (q._ref && q._ref.id) ? q._ref : { kind: 'topic', id: 'unknown', title: quiz ? quiz.title : 'Maths' };
    var id = 'm-' + hashStr(ref.kind + '|' + ref.id + '|' + q.q);
    var p = progress(), list = mistakesList(p), now = Date.now();
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id && !list[i].mastered) {
        list[i].at = now; list[i].wrongs = (list[i].wrongs || 1) + 1;
        list[i].options = q.options.slice(); list[i].answer = q.answer;
        list[i].correct = String(q.options[q.answer]); list[i].why = q.why || '';
        p.mistakes = list; saveProgress(p); return true;
      }
    }
    list.push({
      id: id, q: q.q, options: q.options.map(String), answer: q.answer,
      correct: String(q.options[q.answer]), why: q.why || '',
      ref: { kind: ref.kind, id: ref.id, title: ref.title || ref.id },
      source: q._source || 'mini', at: now, retries: 0, wrongs: 1, mastered: false, masteredAt: null
    });
    /* Cap growth: drop oldest mastered first, then oldest overall. */
    while (list.length > 200) {
      var drop = -1;
      for (var j = 0; j < list.length; j++) if (list[j].mastered) { drop = j; break; }
      list.splice(drop === -1 ? 0 : drop, 1);
    }
    p.mistakes = list; saveProgress(p); return true;
  }
  function annotate(qs, ref, source) {
    return (qs || []).map(function (q) {
      var c = {}; for (var k in q) c[k] = q[k];
      c._ref = ref; c._source = source; return c;
    });
  }
  /* SM-2 variant mirrored from www/learning-practice.js schedule():
     again = due in 10 min, ease −0.20, reps reset, lapse if learned;
     hard 1d/3d/×1.2 ease −0.15; good 1d/6d/×ease; easy 4d/10d/
     ×ease×1.3 ease +0.15. Ease starts 2.5, clamped [1.3, 2.8]. */
  var DAY_MS = 24 * 60 * 60 * 1000;
  function scheduleCard(prev, grade, now) {
    var t = now || Date.now();
    var ease = prev ? prev.ease : 2.5, reps = prev ? prev.repetitions : 0;
    var interval = prev ? prev.intervalDays : 0, lapses = prev ? prev.lapses : 0, dueAt;
    if (grade === 'again') {
      if (prev && reps > 0) lapses += 1;
      reps = 0; interval = 0; ease = Math.max(1.3, Math.min(2.8, ease - 0.20));
      dueAt = t + 10 * 60 * 1000;
    } else {
      if (grade === 'hard') {
        interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.max(interval + 1, Math.round(interval * 1.2));
        ease = Math.max(1.3, Math.min(2.8, ease - 0.15));
      } else if (grade === 'easy') {
        interval = reps === 0 ? 4 : reps === 1 ? 10 : Math.round(interval * ease * 1.3);
        ease = Math.max(1.3, Math.min(2.8, ease + 0.15));
      } else { /* good */
        interval = reps === 0 ? 1 : reps === 1 ? 6 : Math.round(interval * ease);
      }
      reps += 1; interval = Math.max(1, interval); dueAt = t + interval * DAY_MS;
    }
    return {
      ease: Math.round(ease * 100) / 100, intervalDays: interval, repetitions: reps,
      dueAt: dueAt, lastReviewedAt: t, lapses: lapses
    };
  }
  function formulaDeck(classN) {
    var out = [];
    data().classes.forEach(function (c) {
      if (classN && c.class !== classN) return;
      (c.topics || []).forEach(function (t) {
        if (t.formula && t.formula.text) out.push({ id: t.id, cls: c, topic: t });
      });
    });
    return out;
  }
  function cardStats(classN) {
    var p = progress(), cards = (p.cards && typeof p.cards === 'object') ? p.cards : {};
    var deck = formulaDeck(classN), now = Date.now(), due = 0, fresh = 0, reviewed = 0;
    deck.forEach(function (d) {
      var c = cards[d.id];
      if (!c) fresh++;
      else { reviewed++; if (c.dueAt <= now) due++; }
    });
    return { total: deck.length, due: due, fresh: fresh, reviewed: reviewed };
  }

  /* ---------- SVG visual diagrams (eye-friendly palette) ----------
     Richer scene illustrations: soft gradients, rounded shapes,
     larger labels on pills, and — inside the animated player —
     staggered pop / rise / draw-on / grow motion so each step
     visibly builds the picture. Static pages (topic, infographic)
     get the same illustrations without the motion classes. */
  var C = ['#2e7d6b', '#c96f4a', '#3d6e9e', '#8a6db8', '#b8860b'];
  var GRAD = [
    ['#3fa08a', '#256b5a'], ['#e08a5f', '#b85a38'], ['#5b8ab5', '#33597e'],
    ['#a58ac9', '#6f549c'], ['#d9a441', '#9c7414']
  ];
  function svgDefs() {
    var s = '<defs>';
    for (var i = 0; i < GRAD.length; i++)
      s += '<linearGradient id="mg' + i + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + GRAD[i][0] + '"/><stop offset="1" stop-color="' + GRAD[i][1] + '"/></linearGradient>';
    return s + '</defs>';
  }
  function svgWrap(inner, label) {
    return '<svg class="maths-svg" viewBox="0 0 320 190" role="img" aria-label="' + esc(label || 'maths diagram') + '">' + svgDefs() + inner + '</svg>';
  }
  function txt(x, y, s, size, fill, anchor, weight) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 13) + '" fill="' + (fill || 'currentColor') +
      '" text-anchor="' + (anchor || 'middle') + '" font-family="inherit"' + (weight ? ' font-weight="' + weight + '"' : '') + '>' + esc(s) + '</text>';
  }
  function pill(x, y, s, fill, cls) {
    s = String(s); if (s.length > 36) s = s.slice(0, 35) + '…';
    var w = Math.min(300, Math.max(34, s.length * 7.4 + 18));
    return '<g' + (cls || '') + '><rect x="' + (x - w / 2) + '" y="' + (y - 13) + '" width="' + w + '" height="24" rx="12" fill="' + fill + '"/>' +
      txt(x, y + 4, s, 12.5, '#fff', 'middle', '700') + '</g>';
  }
  function visualSvg(v, stepIdx, animate, frac) {
    if (!v) return '';
    var labels = v.labels || [];
    var L = function (i, d) { return labels[i] != null ? String(labels[i]) : d; };
    var hi = (stepIdx == null) ? -1 : stepIdx % 3;
    var f = (frac == null) ? (hi === -1 ? 1 : (hi + 1) / 3) : Math.max(0, Math.min(1, frac));
    /* animation class + stagger, only inside the player */
    var A = function (cls, delay) {
      return animate ? ' class="' + cls + '" style="animation-delay:' + (delay || 0) + 'ms"' : '';
    };
    var dim = function (i) { return (hi === -1 || hi === i) ? '1' : '0.45'; };
    var s = '';
    switch (v.type) {
      case 'numberline': {
        s = '<line x1="24" y1="105" x2="296" y2="105" stroke="' + C[0] + '" stroke-width="3.5" stroke-linecap="round"' + A('mp-draw') + '/>';
        s += '<path d="M296 105 l-11 -6 v12 Z" fill="' + C[0] + '"/>';
        for (var i = 0; i <= 10; i++) {
          var x = 24 + i * 27;
          s += '<g' + A('mp-pop', i * 45) + '><line x1="' + x + '" y1="96" x2="' + x + '" y2="114" stroke="' + C[0] + '" stroke-width="2.5" stroke-linecap="round"/>' +
            txt(x, 136, String(i), 13, 'currentColor', 'middle', i % 5 === 0 ? '700' : '') + '</g>';
        }
        var mx = 24 + Math.round(f * 10) * 27;
        s += '<path d="M51 88 Q ' + ((51 + mx) / 2) + ' ' + (88 - Math.max(26, (mx - 51) / 3)) + ' ' + mx + ' 88" fill="none" stroke="' + C[1] + '" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"' + A('mp-fade', 350) + '/>';
        s += '<g' + A('mp-pop', 450) + '><circle cx="' + mx + '" cy="105" r="17" fill="none" stroke="' + C[1] + '" stroke-width="2.5" opacity="0.55"/>' +
          '<circle cx="' + mx + '" cy="105" r="11" fill="url(#mg1)"/>' + txt(mx, 110, String(Math.round(f * 10)), 12, '#fff', 'middle', '800') + '</g>';
        s += pill(160, 34, L(0, 'jump forward to add'), C[1], A('mp-rise', 150));
        s += txt(160, 168, L(1, 'count back to subtract'), 13, 'currentColor');
        break;
      }
      case 'fraction': {
        var parts = 4, filled = 3;
        for (var fr = 0; fr < parts; fr++)
          s += '<rect x="' + (28 + fr * 67) + '" y="52" width="60" height="74" rx="12" fill="' + (fr < filled ? 'url(#mg0)' : 'none') +
            '" stroke="' + C[0] + '" stroke-width="2.5" opacity="' + dim(fr % 3) + '"' + A('mp-grow', fr * 140) + '/>';
        s += txt(160, 42, L(1, 'equal parts matter!'), 14, 'currentColor', 'middle', '700');
        s += '<g' + A('mp-pop', 600) + '>' + txt(160, 158, '3', 24, C[0], 'end', '800') +
          '<line x1="166" y1="150" x2="186" y2="150" stroke="' + C[0] + '" stroke-width="3" stroke-linecap="round"/>' +
          txt(192, 158, '4', 24, C[0], 'start', '800') + '</g>';
        s += txt(160, 182, L(0, '3 out of 4 equal parts'), 13);
        break;
      }
      case 'shapes':
        s += '<g' + A('mp-pop', 0) + ' opacity="' + dim(0) + '"><circle cx="62" cy="88" r="44" fill="url(#mg2)"/>' +
          '<circle cx="48" cy="72" r="13" fill="#fff" opacity="0.28"/></g>' + pill(62, 158, L(0, 'circle'), C[2], A('mp-rise', 250));
        s += '<g' + A('mp-pop', 160) + ' opacity="' + dim(1) + '"><rect x="122" y="44" width="88" height="88" rx="14" fill="url(#mg1)"/>' +
          '<rect x="136" y="56" width="30" height="22" rx="8" fill="#fff" opacity="0.25"/></g>' + pill(166, 158, L(1, 'square'), C[1], A('mp-rise', 400));
        s += '<g' + A('mp-pop', 320) + ' opacity="' + dim(2) + '"><path d="M262 40 L306 132 L218 132 Z" fill="url(#mg0)" stroke-linejoin="round"/></g>' +
          pill(262, 158, L(2, 'triangle'), C[0], A('mp-rise', 550));
        break;
      case 'bars': {
        var vals = [52, 92, 38, 70];
        for (var gl = 0; gl < 4; gl++)
          s += '<line x1="26" y1="' + (140 - gl * 32) + '" x2="300" y2="' + (140 - gl * 32) + '" stroke="currentColor" stroke-width="1" opacity="0.14"/>';
        for (var b = 0; b < 4; b++) {
          var bh = vals[b];
          s += '<rect x="' + (40 + b * 68) + '" y="' + (140 - bh) + '" width="46" height="' + bh + '" rx="9" fill="url(#mg' + (b % 5) + ')" opacity="' + dim(b % 3) + '"' + A('mp-grow', b * 150) + '/>';
          s += '<g' + A('mp-fade', 350 + b * 150) + '>' + txt(63 + b * 68, 132 - bh, String(bh), 14, C[b % C.length], 'middle', '800') +
            txt(63 + b * 68, 162, L(b, 'ABCD'[b]), 13, 'currentColor', 'middle', '700') + '</g>';
        }
        s += '<line x1="24" y1="140" x2="302" y2="140" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>';
        break;
      }
      case 'pie': {
        var cx = 102, cy = 95, r = 68;
        function slice(a0, a1, gi, o, delay) {
          var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
          return '<path d="M' + cx + ' ' + cy + ' L' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' +
            (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Z" fill="url(#mg' + gi + ')" stroke="#fff" stroke-width="2.5" opacity="' + o + '"' + A('mp-pop', delay) + '/>';
        }
        s = slice(-Math.PI / 2, Math.PI / 2, 0, dim(0), 0) + slice(Math.PI / 2, Math.PI * 1.1, 1, dim(1), 200) + slice(Math.PI * 1.1, Math.PI * 1.5, 2, dim(2), 400);
        var leg = [[L(0, '50%'), C[0]], [L(1, '30%'), C[1]], [L(2, '20%'), C[2]]];
        for (var li = 0; li < 3; li++)
          s += '<g' + A('mp-rise', 300 + li * 160) + '><circle cx="205" cy="' + (58 + li * 38) + '" r="8" fill="' + leg[li][1] + '"/>' +
            txt(222, 64 + li * 38, leg[li][0], 16, 'currentColor', 'start', '700') + '</g>';
        break;
      }
      case 'triangle':
        s = '<path d="M66 148 L268 148 L66 42 Z" fill="url(#mg2)" opacity="0.32"/>';
        s += '<path d="M66 148 L268 148 L66 42 Z" fill="none" stroke="' + C[2] + '" stroke-width="4" stroke-linejoin="round"' + A('mp-draw') + '/>';
        s += '<path d="M66 124 h24 v24" fill="none" stroke="' + C[1] + '" stroke-width="3"' + A('mp-fade', 700) + '/>';
        s += pill(167, 172, L(0, 'base'), C[2], A('mp-rise', 500));
        s += pill(40, 95, L(1, 'height'), C[0], A('mp-rise', 650));
        s += '<g' + A('mp-fade', 800) + '>' + txt(190, 78, L(2, 'hypotenuse'), 15, C[1], 'middle', '800') + '</g>';
        break;
      case 'graph': {
        for (var gx2 = 0; gx2 < 6; gx2++)
          s += '<line x1="' + (52 + gx2 * 48) + '" y1="24" x2="' + (52 + gx2 * 48) + '" y2="150" stroke="currentColor" stroke-width="1" opacity="0.12"/>';
        for (var gy2 = 0; gy2 < 4; gy2++)
          s += '<line x1="52" y1="' + (150 - gy2 * 42) + '" x2="300" y2="' + (150 - gy2 * 42) + '" stroke="currentColor" stroke-width="1" opacity="0.12"/>';
        s += '<line x1="52" y1="150" x2="300" y2="150" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>' +
          '<line x1="52" y1="150" x2="52" y2="22" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>';
        s += '<path d="M52 148 Q150 140 198 92 T298 30" fill="none" stroke="' + C[1] + '" stroke-width="4.5" stroke-linecap="round"' + A('mp-draw') + '/>';
        var px = 52 + f * 246, py = 148 - f * f * 118;
        s += '<g' + A('mp-pop', 650) + '><circle cx="' + px.toFixed(0) + '" cy="' + py.toFixed(0) + '" r="15" fill="none" stroke="' + C[0] + '" stroke-width="2.5" opacity="0.55"/>' +
          '<circle cx="' + px.toFixed(0) + '" cy="' + py.toFixed(0) + '" r="8" fill="url(#mg0)" stroke="#fff" stroke-width="2"/></g>';
        s += pill(198, 62, L(0, 'point (x, y)'), C[0], A('mp-rise', 800));
        s += txt(292, 172, L(1, 'x →'), 14, 'currentColor', 'middle', '700') + txt(34, 34, L(2, 'y ↑'), 14, 'currentColor', 'middle', '700');
        break;
      }
      case 'placevalue': {
        var heads = [L(0, 'Thousands'), L(1, 'Hundreds'), L(2, 'Tens'), L(3, 'Ones')];
        var digits = ['4', '7', '2', '5'];
        s += '<g' + A('mp-rise', 0) + '>' + txt(160, 30, '4,725', 24, C[1], 'middle', '800') + '</g>';
        for (var p = 0; p < 4; p++) {
          s += '<g' + A('mp-pop', 150 + p * 160) + ' opacity="' + (hi === -1 ? '1' : dim(p % 3)) + '">' +
            '<rect x="' + (16 + p * 74) + '" y="48" width="66" height="84" rx="14" fill="url(#mg' + (p % 5) + ')"/>' +
            '<rect x="' + (26 + p * 74) + '" y="58" width="26" height="18" rx="7" fill="#fff" opacity="0.25"/>' +
            txt(49 + p * 74, 104, digits[p], 38, '#fff', 'middle', '800') + '</g>';
          s += txt(49 + p * 74, 156, heads[p], 11.5, 'currentColor', 'middle', '700');
        }
        break;
      }
      case 'balance':
        s = '<line x1="160" y1="34" x2="160" y2="142" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>' +
          '<path d="M128 158 h64" stroke="currentColor" stroke-width="6" stroke-linecap="round"/>' +
          '<circle cx="160" cy="34" r="9" fill="url(#mg1)"/>';
        s += '<g' + (animate ? ' class="mp-tilt" style="transform-origin:160px 52px"' : '') + '>' +
          '<line x1="44" y1="52" x2="276" y2="52" stroke="' + C[0] + '" stroke-width="5" stroke-linecap="round"/>' +
          '<line x1="44" y1="52" x2="22" y2="96" stroke="currentColor" stroke-width="2"/><line x1="44" y1="52" x2="66" y2="96" stroke="currentColor" stroke-width="2"/>' +
          '<line x1="276" y1="52" x2="254" y2="96" stroke="currentColor" stroke-width="2"/><line x1="276" y1="52" x2="298" y2="96" stroke="currentColor" stroke-width="2"/>' +
          '<path d="M14 96 Q44 122 74 96 Z" fill="url(#mg1)"/><path d="M246 96 Q276 122 306 96 Z" fill="url(#mg2)"/>' +
          txt(44, 90, L(0, 'x + 3'), 16, C[1], 'middle', '800') + txt(276, 90, L(1, '10'), 16, C[2], 'middle', '800') + '</g>';
        s += pill(160, 180, L(2, 'both sides stay equal'), C[0], A('mp-rise', 500));
        break;
      case 'grid': {
        for (var gy = 0; gy < 4; gy++) for (var gx = 0; gx < 6; gx++)
          s += '<rect x="' + (44 + gx * 40) + '" y="' + (22 + gy * 30) + '" width="35" height="25" rx="6" fill="url(#mg' + ((gx + gy) % 5) + ')" opacity="' +
            (hi === -1 ? '0.92' : dim((gx + gy) % 3)) + '"' + A('mp-pop', (gx + gy) * 55) + '/>';
        s += pill(160, 168, L(0, '6 × 4 = 24 squares'), C[0], A('mp-rise', 650));
        break;
      }
      case 'clock': {
        s = '<circle cx="160" cy="92" r="70" fill="url(#mg2)" opacity="0.16"/>' +
          '<circle cx="160" cy="92" r="70" fill="none" stroke="' + C[2] + '" stroke-width="5"/>';
        for (var ck = 0; ck < 12; ck++) {
          var a = ck * Math.PI / 6;
          s += '<g' + A('mp-pop', ck * 40) + '>' + txt(160 + 54 * Math.sin(a), 98 - 54 * Math.cos(a), String(ck === 0 ? 12 : ck), 14, 'currentColor', 'middle', ck % 3 === 0 ? '800' : '') + '</g>';
        }
        s += '<g' + (animate ? ' class="mp-hand" style="transform-origin:160px 92px"' : '') + '>' +
          '<line x1="160" y1="92" x2="160" y2="40" stroke="' + C[0] + '" stroke-width="4" stroke-linecap="round"/></g>';
        s += '<line x1="160" y1="92" x2="192" y2="66" stroke="' + C[1] + '" stroke-width="6" stroke-linecap="round"/>' +
          '<circle cx="160" cy="92" r="7" fill="url(#mg1)" stroke="#fff" stroke-width="2"/>';
        s += txt(160, 182, L(0, 'short hand = hour · long hand = minutes'), 12.5);
        break;
      }
      case 'angles':
        s = '<line x1="56" y1="148" x2="296" y2="148" stroke="' + C[0] + '" stroke-width="4.5" stroke-linecap="round"' + A('mp-draw') + '/>';
        s += '<g' + (animate ? ' class="mp-sweep" style="transform-origin:56px 148px"' : '') + '>' +
          '<line x1="56" y1="148" x2="222" y2="42" stroke="' + C[1] + '" stroke-width="4.5" stroke-linecap="round"/></g>';
        s += '<path d="M56 148 L126 148 A70 70 0 0 0 104 102 Z" fill="url(#mg2)" opacity="0.35"/>' +
          '<path d="M126 148 A70 70 0 0 0 104 102" fill="none" stroke="' + C[2] + '" stroke-width="3.5"' + A('mp-draw') + '/>';
        s += pill(140, 128, L(0, 'angle'), C[2], A('mp-rise', 600));
        s += txt(248, 52, L(1, 'arm'), 14, 'currentColor', 'middle', '700') + txt(262, 168, L(2, 'arm'), 14, 'currentColor', 'middle', '700');
        break;
      case 'fingers': {
        for (var fg = 1; fg <= 10; fg++) {
          var fx = 18 + (fg - 1) * 30, folded = fg === 7;
          var fh = folded ? 46 : 92 + (fg % 3) * 10;
          s += '<g' + A('mp-rise', fg * 60) + '><rect x="' + fx + '" y="' + (150 - fh) + '" width="23" height="' + fh + '" rx="11" fill="' +
            (folded ? 'url(#mg1)' : 'url(#mg2)') + '" opacity="' + (folded ? '1' : '0.85') + '"/>' +
            txt(fx + 11.5, 168, String(fg), 11.5, folded ? C[1] : 'currentColor', 'middle', '800') + '</g>';
        }
        s += pill(160, 26, L(0, 'fold finger 7 → 6 tens, 3 ones'), C[1], A('mp-rise', 200));
        break;
      }
      case 'abacus': {
        var rods = [0, 3, 7, 5];
        s += '<rect x="34" y="26" width="252" height="128" rx="16" fill="none" stroke="' + C[3] + '" stroke-width="4"/>' +
          '<line x1="34" y1="78" x2="286" y2="78" stroke="' + C[3] + '" stroke-width="4"/>';
        for (var rd = 0; rd < 4; rd++) {
          var rx = 72 + rd * 59, dv = rods[rd];
          s += '<line x1="' + rx + '" y1="26" x2="' + rx + '" y2="154" stroke="currentColor" stroke-width="2" opacity="0.35"/>';
          s += '<g' + A('mp-pop', rd * 160) + '><ellipse cx="' + rx + '" cy="' + (dv >= 5 ? 62 : 44) + '" rx="19" ry="12" fill="url(#mg1)"/></g>';
          for (var bd = 0; bd < 4; bd++)
            s += '<g' + A('mp-pop', rd * 160 + 80 + bd * 60) + '><ellipse cx="' + rx + '" cy="' + (bd < dv % 5 ? 92 + bd * 15 : 146 - (3 - bd) * 15) + '" rx="19" ry="8" fill="url(#mg0)" opacity="' + (bd < dv % 5 ? '1' : '0.4') + '"/></g>';
          s += txt(rx, 176, String(dv), 15, C[3], 'middle', '800');
        }
        break;
      }
      case 'objects': {
        var n = 3 + Math.round(f * 7);
        for (var ob = 0; ob < 10; ob++) {
          var ox = 44 + (ob % 5) * 58, oy = ob < 5 ? 62 : 122;
          s += '<g' + A('mp-pop', ob * 90) + ' opacity="' + (ob < n ? '1' : '0.22') + '">' +
            '<circle cx="' + ox + '" cy="' + oy + '" r="21" fill="url(#mg' + (ob % 5) + ')"/>' +
            '<circle cx="' + (ox - 7) + '" cy="' + (oy - 8) + '" r="6" fill="#fff" opacity="0.35"/>' +
            txt(ox, oy + 5, String(ob + 1), 13, '#fff', 'middle', '800') + '</g>';
        }
        s += pill(160, 172, L(0, 'count one by one'), C[0], A('mp-rise', 500));
        break;
      }
      default:
        s = '<g' + A('mp-pop', 0) + '><circle cx="160" cy="88" r="52" fill="url(#mg0)"/>' +
          txt(160, 104, '∑', 46, '#fff', 'middle', '800') + '</g>' + pill(160, 166, L(0, 'Maths'), C[0], A('mp-rise', 300));
    }
    return svgWrap(s, v.type + ' diagram');
  }

  /* ---------- shared chrome ---------- */
  function head(title, sub) {
    return '<header class="learn-head"><button class="icon-btn" onclick="mathsBack()">' + ic('back') + '</button>' +
      '<div class="learn-head-info"><b>' + esc(title) + '</b>' + (sub ? '<span class="muted small">' + esc(sub) + '</span>' : '') + '</div></header>';
  }
  function row(name, sub, onclick) {
    return '<div class="row" onclick="' + onclick + '"><div class="avatar maths-avatar">∑</div>' +
      '<div class="body"><div class="top"><span class="name">' + esc(name) + '</span></div>' +
      '<div class="sub">' + esc(sub) + '</div></div><span>›</span></div>';
  }
  function badgeRow(name, sub, badge, onclick) {
    return '<div class="row" onclick="' + onclick + '"><div class="avatar maths-avatar">∑</div>' +
      '<div class="body"><div class="top"><span class="name">' + esc(name) + '</span></div>' +
      '<div class="sub">' + esc(sub) + '</div></div>' +
      (badge ? '<span class="maths-chip">' + esc(badge) + '</span>' : '') + '<span>›</span></div>';
  }
  function go(v) { stack.push(view); view = v; render(); }
  function stopTimers() {
    if (player && player.timer) { clearTimeout(player.timer); player.timer = null; player.playing = false; }
    if (speed && speed.timer) { clearInterval(speed.timer); speed.timer = null; }
  }

  /* ---------- views ---------- */
  function homeHtml() {
    var d = data(), p = progress();
    var totalTopics = d.classes.reduce(function (n, c) { return n + (c.topics || []).length; }, 0);
    var doneN = Object.keys(p.done || {}).length;
    var h = head('Maths Learning', 'Class 1–12 · tricks · abacus · tests') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="t">Maths, made visual</div>' +
      '<div class="m">Interactive classes: every topic has a hands-on explorer (drag the sliders), try-it-yourself checks inside its animated lesson, and guided step-by-step practice — plus concepts with diagrams, formula purpose, real-life use, narration, infographics and tests. Works fully offline. ' +
      doneN + ' of ' + totalTopics + ' topics marked complete.</div></div>';
    h += '<div class="micro-label">Classes 1–12</div>';
    h += d.classes.map(function (c) {
      var cd = (c.topics || []).filter(function (t) { return p.done[t.id]; }).length;
      return row(c.title, (c.blurb || '') + ' · ' + (c.topics || []).length + ' topics · ' + cd + ' done', 'mathsOpenClass(' + c.class + ')');
    }).join('');
    h += '<div class="micro-label">Smart tricks & speed maths</div>';
    h += row('Smart tricks', d.tricks.length + ' tricks — tables, multiplication, division, fingers, abacus, speed maths', 'mathsOpenTricks()');
    h += '<div class="micro-label">Abacus complete course</div>';
    h += row('Abacus — complete course', '8 levels · 32 animated bead lessons · small & big friends · anzan', "mathsOpenAbacus('home')");
    h += row('Quick multiplication & division tricks', '32 tricks — ×11, near-100, ÷25, divisibility & more, with practice', "mathsOpenAbacus('tricks')");
    h += row('Abacus simulator', 'Tap the beads — learn place value by hand', "mathsOpenTool('abacus')");
    h += row('Finger calculations', '9s table and 6–10 multiplication on your fingers', "mathsOpenTool('finger')");
    h += row('Tables explorer', 'See the pattern inside every table 2–20', "mathsOpenTool('tables')");
    h += '<div class="micro-label">Understand & practise</div>';
    h += row('Infographics', 'Where maths works in daily life — visual cards', 'mathsOpenInfos()');
    h += row('Speed maths challenge', '60 seconds of mental arithmetic', 'mathsStartSpeed()');
    h += '<div class="micro-label">Revise & fix mistakes</div>';
    var activeN = activeMistakes(p).length;
    h += badgeRow('Mistake Notebook',
      activeN ? 'Wrong answers from tests, saved to retry until right' : 'Wrong answers from tests collect here automatically',
      activeN ? activeN + ' to retry' : '', 'mathsOpenNotebook()');
    var cs = cardStats(null);
    h += badgeRow('Formula flashcards',
      cs.total + ' formula cards · ' + cs.due + ' due · ' + cs.fresh + ' new — spaced repetition',
      cs.due ? cs.due + ' due' : '', 'mathsOpenCards(0)');
    h += '</div>';
    return h;
  }
  function classHtml(c) {
    var p = progress();
    var best = (p.tests || {})['class-' + c.class];
    var h = head(c.title, c.blurb || '') + '<div class="learn-body">';
    h += (c.topics || []).map(function (t) {
      return row((p.done[t.id] ? '✓ ' : '') + t.title, t.formula ? t.formula.text : '', "mathsOpenTopic('" + t.id + "')");
    }).join('');
    h += '<div class="micro-label">Test yourself</div>';
    h += row(c.title + ' test', (c.topics || []).length * 3 + ' questions with explanations' + (best ? ' · best ' + best.score + '/' + best.total : ''), 'mathsStartClassTest(' + c.class + ')');
    var cs = cardStats(c.class);
    h += badgeRow(c.title + ' formula flashcards', cs.total + ' cards · ' + cs.due + ' due · ' + cs.fresh + ' new',
      cs.due ? cs.due + ' due' : '', 'mathsOpenCards(' + c.class + ')');
    return h + '</div>';
  }
  function topicHtml(found) {
    var t = found.topic, p = progress(), done = !!p.done[t.id];
    var h = head(t.title, found.cls.title) + '<div class="learn-body">';
    h += '<div class="maths-visual">' + visualSvg(t.visual) + '</div>';
    h += explorerHtml(found);
    h += '<div class="micro-label">Concept</div><div class="learn-entry"><div class="m" style="font-size:15px">' + esc(t.concept) + '</div></div>';
    if (t.formula) {
      h += '<div class="micro-label">Formula / key rule</div><div class="maths-formula">' + esc(t.formula.text) + '</div>';
      h += '<div class="learn-entry"><div class="t">Why this formula exists</div><div class="m">' + esc(t.formula.purpose) + '</div>' +
        '<div class="t" style="margin-top:8px">Real-life use</div><div class="m">' + esc(t.formula.real) + '</div></div>';
    }
    if (t.example) {
      h += '<div class="micro-label">Worked example</div><div class="learn-entry"><div class="t">' + esc(t.example.q) + '</div>' +
        (t.example.steps || []).map(function (s, i) { return '<div class="m">' + (i + 1) + '. ' + esc(s) + '</div>'; }).join('') + '</div>';
    }
    if (t.mistake) h += '<div class="micro-label">Common mistake</div><div class="learn-entry"><div class="m">⚠ ' + esc(t.mistake) + '</div></div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-primary" onclick="mathsPlayTopic(\'' + t.id + '\')">▶ Animated lesson</button>' +
      '<button class="btn-outline" onclick="mathsListenTopic(\'' + t.id + '\')">' + ic('volume') + ' Listen</button>' +
      '<button class="btn-outline" onclick="mathsStartTopicTest(\'' + t.id + '\')">Mini test (3)</button>' +
      '<button class="btn-outline" onclick="mathsStartPractice(\'' + t.id + '\')">' +
      (isDrillOnly(t.id) ? 'Formula drill (10)' : 'Generated practice (10)') + '</button>' +
      '<button class="btn-outline" onclick="mathsStartGuided(\'' + t.id + '\')">✏️ Guided practice</button>' +
      '<button class="btn-outline" onclick="mathsToggleDone(\'' + t.id + '\')">' + (done ? '✓ Completed — undo' : 'Mark complete') + '</button></div>';
    return h + '</div>';
  }
  function tricksHtml() {
    var cats = [];
    data().tricks.forEach(function (t) { if (cats.indexOf(t.category) === -1) cats.push(t.category); });
    var h = head('Smart tricks', 'Speed maths · fingers · abacus · shortcuts') + '<div class="learn-body">';
    cats.forEach(function (cat) {
      h += '<div class="micro-label">' + esc(cat) + '</div>';
      h += data().tricks.filter(function (t) { return t.category === cat; }).map(function (t) {
        return row(t.title, t.example, "mathsOpenTrick('" + t.id + "')");
      }).join('');
    });
    return h + '</div>';
  }
  function trickHtml(t) {
    var h = head(t.title, t.category) + '<div class="learn-body">';
    h += '<div class="micro-label">How it works</div><div class="learn-entry"><div class="m" style="font-size:15px">' + esc(t.how) + '</div></div>';
    h += '<div class="micro-label">Example</div><div class="maths-formula">' + esc(t.example) + '</div>';
    h += '<div class="micro-label">Why it works</div><div class="learn-entry"><div class="m">' + esc(t.why) + '</div></div>';
    h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsPlayTrick(\'' + t.id + '\')">▶ Animated lesson</button>' +
      '<button class="btn-outline" onclick="mathsTrickQuiz(\'' + t.id + '\')">Try one question</button></div>';
    return h + '</div>';
  }
  function infosHtml() {
    var h = head('Infographics', 'Maths in daily life') + '<div class="learn-body">';
    h += data().infographics.map(function (i) { return row(i.title, i.real, "mathsOpenInfo('" + i.id + "')"); }).join('');
    return h + '</div>';
  }
  function infoHtml(info) {
    var h = head(info.title, 'Infographic') + '<div class="learn-body">';
    h += '<div class="maths-visual">' + visualSvg({ type: info.visual, labels: info.points }) + '</div>';
    h += info.points.map(function (pt) { return '<div class="learn-entry"><div class="m" style="font-size:15px">• ' + esc(pt) + '</div></div>'; }).join('');
    h += '<div class="micro-label">In real life</div><div class="learn-entry"><div class="m">' + esc(info.real) + '</div></div></div>';
    return h;
  }

  /* ---------- interactive tools ---------- */
  function abacusValue() { return abacus[0] * 1000 + abacus[1] * 100 + abacus[2] * 10 + abacus[3]; }
  function abacusHtml() {
    var names = ['Thousands', 'Hundreds', 'Tens', 'Ones'];
    var h = head('Abacus simulator', 'Tap beads to move them') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="m">Each rod is a place. The top bead is worth 5, each bottom bead is worth 1. Beads count only when pushed towards the middle bar. Tap a bead to move it and the ones with it.</div></div>';
    h += '<div class="maths-abacus">';
    for (var r = 0; r < 4; r++) {
      var d = abacus[r], upper = d >= 5, lower = d % 5;
      h += '<div class="maths-rod"><div class="maths-rod-name">' + names[r] + '</div>';
      h += '<button class="maths-bead upper' + (upper ? ' on' : '') + '" onclick="mathsAbacusTap(' + r + ',5)" aria-label="five bead">' + (upper ? '5' : '') + '</button>';
      h += '<div class="maths-bar"></div>';
      for (var b = 1; b <= 4; b++) h += '<button class="maths-bead' + (b <= lower ? ' on' : '') + '" onclick="mathsAbacusTap(' + r + ',' + b + ')" aria-label="one bead ' + b + '"></button>';
      h += '<div class="maths-rod-digit">' + d + '</div></div>';
    }
    h += '</div>';
    h += '<div class="maths-formula">Number: ' + abacusValue().toLocaleString('en-IN') + '</div>';
    if (abacusTarget != null) {
      h += '<div class="learn-entry"><div class="t">Challenge: make ' + abacusTarget.toLocaleString('en-IN') + '</div>' +
        (abacusValue() === abacusTarget ? '<div class="m">✓ Correct — well done!</div>' : '<div class="m">Keep tapping beads…</div>') + '</div>';
    }
    h += '<div class="maths-actions"><button class="btn-outline" onclick="mathsAbacusClear()">Clear</button>' +
      '<button class="btn-outline" onclick="mathsAbacusChallenge()">New challenge</button>' +
      '<button class="btn-outline" onclick="mathsOpenTricks()">Abacus tricks</button></div></div>';
    return h;
  }
  function fingerHtml() {
    var left = finger9 - 1, right = 10 - finger9;
    var h = head('Finger calculations', 'Your hands are a calculator') + '<div class="learn-body">';
    h += '<div class="micro-label">9s table on fingers</div>';
    h += '<div class="learn-entry"><div class="m">Hold both hands up. For 9 × n, fold finger n (counting from the left). Fingers left of the fold are the tens, fingers right are the ones.</div></div>';
    h += '<div class="maths-fingers">';
    for (var f = 1; f <= 10; f++) h += '<button class="maths-finger' + (f === finger9 ? ' folded' : '') + '" onclick="mathsFinger9(' + f + ')">' + f + '</button>';
    h += '</div>';
    h += '<div class="maths-formula">9 × ' + finger9 + ' = ' + left + ' tens + ' + right + ' ones = ' + (9 * finger9) + '</div>';
    h += '<div class="micro-label">Multiply 6–10 on fingers</div>';
    h += '<div class="learn-entry"><div class="m">For a × b (both 6–10): fold (a−5) fingers on one hand and (b−5) on the other. Folded fingers together × 10, plus unfolded × unfolded.</div></div>';
    h += '<div class="maths-actions">' + [6, 7, 8, 9, 10].map(function (n) {
      return '<button class="btn-outline' + (fingerA === n ? ' maths-sel' : '') + '" onclick="mathsFingerAB(' + n + ',' + fingerB + ')">' + n + '</button>';
    }).join('') + '</div><div class="maths-actions">' + [6, 7, 8, 9, 10].map(function (n) {
      return '<button class="btn-outline' + (fingerB === n ? ' maths-sel' : '') + '" onclick="mathsFingerAB(' + fingerA + ',' + n + ')">' + n + '</button>';
    }).join('') + '</div>';
    var folded = (fingerA - 5) + (fingerB - 5), openA = 10 - fingerA, openB = 10 - fingerB;
    h += '<div class="maths-formula">' + fingerA + ' × ' + fingerB + ' = ' + folded + '×10 + ' + openA + '×' + openB + ' = ' + (folded * 10) + ' + ' + (openA * openB) + ' = ' + (fingerA * fingerB) + '</div>';
    return h + '</div>';
  }
  function tablesHtml() {
    var h = head('Tables explorer', 'Patterns inside tables') + '<div class="learn-body">';
    h += '<div class="maths-actions">' + [2, 3, 4, 5, 6, 7, 8, 9, 11, 12, 15, 20].map(function (n) {
      return '<button class="btn-outline' + (tableN === n ? ' maths-sel' : '') + '" onclick="mathsTable(' + n + ')">' + n + '</button>';
    }).join('') + '</div>';
    h += '<div class="maths-table">';
    for (var i = 1; i <= 20; i++) {
      h += '<button class="maths-cell' + (tableSel === i ? ' sel' : '') + '" onclick="mathsTableCell(' + i + ')">' +
        tableN + '×' + i + '<b>' + (tableN * i) + '</b></button>';
    }
    h += '</div>';
    var note = tableN === 9 ? 'Pattern: digits of every answer add to 9 (18→1+8=9, 27→2+7=9…). Tens go up, ones come down.'
      : tableN === 11 ? 'Pattern: up to 9 the digits repeat (33, 44, 55…). Beyond that, add the digits and put the sum in the middle.'
      : tableN === 5 ? 'Pattern: answers end in 5, 0, 5, 0… and 5 × n is half of 10 × n.'
      : 'Pattern: each answer grows by ' + tableN + '. Even/odd and last-digit patterns repeat — tap cells to compare.';
    h += '<div class="learn-entry"><div class="m">' + esc(note) + '</div></div></div>';
    return h;
  }

  /* ---------- animated lesson player ("short video") ----------
     A stage card with a kind chip (Idea / Formula / Why / Real life /
     Example / Working / Watch out), the animated scene, a large
     caption, progress dots + bar, and clear transport controls.
     Step time follows caption length; speed is adjustable. */
  var KIND = {
    concept: '💡 Idea', formula: '∑ Formula', why: 'Why it exists', real: 'Real life',
    example: 'Example', work: 'Working', mistake: '⚠ Watch out', how: 'How it works', step: 'Step', check: '✋ Try it yourself'
  };
  function stepMs(text) {
    var base = 2400 + String(text || '').length * 30;
    return Math.max(2800, Math.min(7500, base)) / (player && player.speed ? player.speed : 1);
  }
  function playerHtml() {
    var p = player, step = p.steps[p.i];
    var pct = Math.round((p.i + 1) / p.steps.length * 100);
    var frac = p.steps.length > 1 ? p.i / (p.steps.length - 1) : 1;
    var h = head(p.title, 'Animated lesson') + '<div class="learn-body">';
    h += '<div class="maths-stage kind-' + step.k + '">' +
      '<div class="maths-stage-top"><span class="maths-chip">' + esc(KIND[step.k] || KIND.step) + '</span>' +
      '<span class="maths-stage-count">' + (p.i + 1) + ' / ' + p.steps.length + '</span></div>' +
      '<div class="maths-scene">' + visualSvg(p.visual, p.i, true, frac) + '</div>';
    if (step.k === 'formula' && p.formula)
      h += '<div class="maths-stage-formula">' + esc(p.formula) + '</div>';
    h += '<div class="maths-caption2">' + esc(step.t) + '</div></div>';
    if (step.k === 'check' && step.q) {
      var picked = p.checks[p.i];
      h += '<div class="maths-check"><div class="micro-label">✋ Try it yourself — tap an answer</div>' +
        '<div class="learn-entry"><div class="t" style="font-size:18px">' + esc(step.q.q) + '</div></div>' +
        step.q.options.map(function (o, oi) {
          var cls = 'maths-option';
          if (picked != null) { if (oi === step.q.answer) cls += ' right'; else if (oi === picked) cls += ' wrong'; }
          return '<button class="' + cls + '" onclick="mathsCheckAnswer(' + oi + ')">' + esc(o) + '</button>';
        }).join('');
      if (picked != null) {
        h += '<div class="learn-entry"><div class="m">' + (picked === step.q.answer
          ? '✓ Correct — well done. '
          : '✗ Not quite — hint: ' + esc(step.q.why || 're-read the step above and try the idea again.') + ' ') +
          (picked === step.q.answer ? esc(step.q.why || '') : 'Saved to your Mistake Notebook to retry later.') + '</div></div>' +
          '<div class="maths-actions"><button class="btn-primary" onclick="mathsPlayerStep(1)">Continue lesson ›</button></div>';
      } else {
        h += '<div class="learn-entry"><div class="m">The lesson pauses here until you answer.</div></div>';
      }
      h += '</div>';
    }
    h += '<div class="maths-dots">' + p.steps.map(function (_, i) {
      return '<button class="maths-dot' + (i === p.i ? ' on' : i < p.i ? ' done' : '') +
        '" onclick="mathsPlayerGo(' + i + ')" aria-label="Go to step ' + (i + 1) + '"></button>';
    }).join('') + '</div>';
    h += '<div class="learn-progress"><div class="learn-progress-fill" style="width:' + pct + '%"></div></div>';
    h += '<div class="maths-controls">' +
      '<button class="maths-ctrl" onclick="mathsPlayerRestart()" aria-label="Restart">↺</button>' +
      '<button class="maths-ctrl" onclick="mathsPlayerStep(-1)" aria-label="Previous step">⏮</button>' +
      '<button class="maths-play" onclick="mathsPlayerToggle()" aria-label="' + (p.playing ? 'Pause' : 'Play') + '">' + (p.playing ? '❙❙' : '▶') + '</button>' +
      '<button class="maths-ctrl" onclick="mathsPlayerStep(1)" aria-label="Next step">⏭</button>' +
      '<button class="maths-ctrl" onclick="mathsPlayerListen()" aria-label="Listen">' + ic('volume') + '</button></div>';
    h += '<div class="maths-speedrow"><span>Speed</span>' + [0.75, 1, 1.5].map(function (sp) {
      return '<button class="maths-speed' + (p.speed === sp ? ' on' : '') + '" onclick="mathsPlayerSpeed(' + sp + ')">' + sp + '×</button>';
    }).join('') + '</div>';
    h += '<div class="learn-entry"><div class="s">Animated visual lesson made in the app — works offline, no video file needed.</div></div></div>';
    return h;
  }
  function playerAtCheck() {
    return !!(player && player.steps[player.i] && player.steps[player.i].k === 'check' &&
      player.checks[player.i] == null);
  }
  function scheduleStep() {
    if (!player) return;
    if (playerAtCheck()) { player.playing = false; if (player.timer) { clearTimeout(player.timer); player.timer = null; } return; }
    if (player.timer) { clearTimeout(player.timer); player.timer = null; }
    if (!player.playing) return;
    player.timer = setTimeout(function () {
      if (!player || view.name !== 'player' || !player.playing) return;
      if (player.i < player.steps.length - 1) { player.i++; if (playerAtCheck()) player.playing = false; render(); scheduleStep(); }
      else { player.playing = false; player.timer = null; render(); }
    }, stepMs(player.steps[player.i].t));
  }
  function startPlayer(title, steps, visual, formula, topicId) {
    stopTimers();
    player = {
      title: title, i: 0, playing: true, timer: null, visual: visual, formula: formula || null, speed: 1,
      checks: {}, topicId: topicId || null,
      steps: steps.filter(function (s) { return s && (s.t || s); }).map(function (s) {
        return (typeof s === 'string') ? { k: 'step', t: s } : s;
      })
    };
    go({ name: 'player' });
    scheduleStep();
  }

  /* ---------- tests ---------- */
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function startQuiz(title, qs, key, note) {
    quiz = { title: title, qs: shuffle(qs), i: 0, score: 0, answered: -1, key: key, note: note || '', mistakesAdded: 0 };
    go({ name: 'quiz' });
  }
  function quizHtml() {
    var q = quiz;
    if (q.i >= q.qs.length) {
      var p = progress();
      if (q.key) {
        var prev = (p.tests || {})[q.key];
        if (!prev || q.score > prev.score) { p.tests = p.tests || {}; p.tests[q.key] = { score: q.score, total: q.qs.length, at: Date.now() }; saveProgress(p); }
      }
      var activeN = activeMistakes().length;
      return head(q.title, 'Result') + '<div class="learn-body"><div class="maths-formula">Score: ' + q.score + ' / ' + q.qs.length + '</div>' +
        '<div class="learn-entry"><div class="m">' + (q.score === q.qs.length ? 'Perfect — every answer right!' : q.score >= q.qs.length * 0.7 ? 'Strong work. Review the explanations you missed.' : 'Good start — revisit the topics and try again.') + '</div>' +
        (q.mistakesAdded ? '<div class="m">' + q.mistakesAdded + ' wrong answer' + (q.mistakesAdded === 1 ? '' : 's') +
          ' saved to your Mistake Notebook to retry until right.</div>' : '') + '</div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsBack()">Done</button>' +
        (activeN ? '<button class="btn-outline" onclick="mathsOpenNotebook()">Mistake Notebook (' + activeN + ')</button>' : '') +
        '</div></div>';
    }
    var cur = q.qs[q.i];
    var h = head(q.title, 'Question ' + (q.i + 1) + ' of ' + q.qs.length + ' · score ' + q.score) + '<div class="learn-body">';
    if (q.note && q.i === 0 && q.answered < 0)
      h += '<div class="learn-entry"><div class="m">' + esc(q.note) + '</div></div>';
    h += '<div class="learn-entry"><div class="t" style="font-size:18px">' + esc(cur.q) + '</div></div>';
    h += cur.options.map(function (o, i) {
      var cls = 'maths-option';
      if (q.answered >= 0) { if (i === cur.answer) cls += ' right'; else if (i === q.answered) cls += ' wrong'; }
      return '<button class="' + cls + '" onclick="mathsAnswer(' + i + ')">' + esc(o) + '</button>';
    }).join('');
    if (q.answered >= 0) {
      h += '<div class="learn-entry"><div class="m">' + (q.answered === cur.answer ? '✓ Correct. ' : '✗ Not quite. ') + esc(cur.why || '') + '</div></div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsNextQ()">' + (q.i === q.qs.length - 1 ? 'See result' : 'Next question') + '</button></div>';
    }
    return h + '</div>';
  }
  function genSpeedQ() {
    var kind = Math.floor(Math.random() * 4), a, b, ans, sym;
    if (kind === 0) { a = 12 + Math.floor(Math.random() * 88); b = 12 + Math.floor(Math.random() * 88); ans = a + b; sym = '+'; }
    else if (kind === 1) { a = 30 + Math.floor(Math.random() * 90); b = 11 + Math.floor(Math.random() * (a - 12)); ans = a - b; sym = '−'; }
    else if (kind === 2) { a = 3 + Math.floor(Math.random() * 13); b = 3 + Math.floor(Math.random() * 10); ans = a * b; sym = '×'; }
    else { b = 3 + Math.floor(Math.random() * 10); ans = 3 + Math.floor(Math.random() * 12); a = b * ans; sym = '÷'; }
    var opts = [ans];
    while (opts.length < 4) { var d = ans + [1, -1, 2, -2, 10, -10, 3][Math.floor(Math.random() * 7)]; if (d >= 0 && opts.indexOf(d) === -1) opts.push(d); }
    opts = shuffle(opts);
    return { q: a + ' ' + sym + ' ' + b + ' = ?', options: opts.map(String), answer: opts.indexOf(ans) };
  }
  function speedHtml() {
    var s = speed;
    var h = head('Speed maths challenge', '60 seconds · mental arithmetic') + '<div class="learn-body">';
    if (!s || s.left <= 0) {
      var best = progress().speedBest || 0;
      if (s && s.score > best) { var p = progress(); p.speedBest = s.score; saveProgress(p); best = s.score; }
      h += (s ? '<div class="maths-formula">You scored ' + s.score + '</div>' : '<div class="learn-entry"><div class="m">Answer as many as you can in 60 seconds. Addition, subtraction, multiplication and division — generated fresh, answers checked exactly.</div></div>');
      h += '<div class="learn-entry"><div class="m">Best score: ' + best + '</div></div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsStartSpeed()">▶ Start 60 seconds</button></div></div>';
      return h;
    }
    h += '<div class="maths-formula">⏱ ' + s.left + 's · Score ' + s.score + '</div>';
    h += '<div class="learn-entry"><div class="t" style="font-size:22px;text-align:center">' + esc(s.q.q) + '</div></div>';
    h += s.q.options.map(function (o, i) { return '<button class="maths-option" onclick="mathsSpeedAnswer(' + i + ')">' + esc(o) + '</button>'; }).join('');
    return h + '</div>';
  }

  /* ---------- Mistake Notebook ---------- */
  var SOURCE_LABEL = { mini: 'mini test', class: 'class test', trick: 'trick quiz', practice: 'generated practice', lesson: 'interactive lesson check', guided: 'guided practice', abacus: 'abacus & quick tricks' };
  function dateLabel(at) {
    try { return new Date(at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }); }
    catch (e) { return ''; }
  }
  function notebookHtml() {
    var list = mistakesList(progress());
    var active = list.filter(function (m) { return !m.mastered; });
    var masteredN = list.length - active.length;
    var h = head('Mistake Notebook', active.length + ' to retry' + (masteredN ? ' · ' + masteredN + ' mastered' : '')) +
      '<div class="learn-body">';
    if (!active.length) {
      h += '<div class="learn-entry"><div class="t">No mistakes waiting 🎉</div>' +
        '<div class="m">When you answer a question wrong in a topic mini test, class test, trick quiz or generated practice, ' +
        'it is saved here automatically with the correct answer and explanation, so you can retry it until you get it right.' +
        (masteredN ? ' You have already mastered ' + masteredN + ' saved mistake' + (masteredN === 1 ? '' : 's') + '.' : '') +
        '</div></div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsBack()">Back to Maths</button>' +
        '<button class="btn-outline" onclick="mathsOpenCards(0)">Formula flashcards</button></div></div>';
      return h;
    }
    h += '<div class="learn-entry"><div class="m">Retry re-asks each question with the options reshuffled. ' +
      'Get it right and it is marked mastered; get it wrong and it comes back again in the same session.</div></div>';
    h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsStartNotebookRetry()">▶ Retry all ' +
      active.length + '</button></div>';
    h += active.map(function (m) {
      var refBtn = '';
      if (m.ref && m.ref.kind === 'topic' && topicById(m.ref.id))
        refBtn = '<button class="btn-outline" onclick="mathsOpenTopic(\'' + m.ref.id + '\')">Open topic</button>';
      else if (m.ref && m.ref.kind === 'trick' && trickById(m.ref.id))
        refBtn = '<button class="btn-outline" onclick="mathsOpenTrick(\'' + m.ref.id + '\')">Open trick</button>';
      else if (m.ref && (m.ref.kind === 'abacus-level' || m.ref.kind === 'abacus-trick'))
        refBtn = '<button class="btn-outline" onclick="mathsOpenAbacus(\'home\')">Open abacus course</button>';
      return '<div class="learn-entry"><div class="t">' + esc(m.q) + '</div>' +
        '<div class="m">Correct answer: <b>' + esc(m.correct) + '</b></div>' +
        (m.why ? '<div class="m">' + esc(m.why) + '</div>' : '') +
        '<div class="m">' + esc(m.ref ? m.ref.title : '') + ' · ' + esc(SOURCE_LABEL[m.source] || m.source || 'test') +
        (m.at ? ' · ' + esc(dateLabel(m.at)) : '') + ' · retried ' + (m.retries || 0) + '×</div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsRetryMistake(\'' + m.id + '\')">Retry</button>' +
        refBtn + '<button class="btn-outline" onclick="mathsRemoveMistake(\'' + m.id + '\')">Remove</button></div></div>';
    }).join('');
    return h + '</div>';
  }
  function mistakeById(id) {
    var list = mistakesList(progress());
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function setupRetryQ() {
    var m = mistakeById(retry.queue[retry.i]);
    if (!m) { retry.options = []; retry.answer = 0; retry.answered = -1; return; }
    var idx = shuffle(m.options.map(function (_, i) { return i; }));
    retry.options = idx.map(function (i) { return m.options[i]; });
    retry.answer = idx.indexOf(m.answer);
    retry.answered = -1;
  }
  function startRetry(ids) {
    if (!ids.length) { toast('No mistakes to retry'); return; }
    retry = { queue: ids.slice(), i: 0, options: [], answer: 0, answered: -1, mastered: 0 };
    setupRetryQ();
    if (view.name === 'retry') render(); else go({ name: 'retry' });
  }
  function retryHtml() {
    var r = retry;
    if (!r || r.i >= r.queue.length) {
      var left = activeMistakes().length;
      return head('Mistake Notebook', 'Retry session') + '<div class="learn-body">' +
        '<div class="maths-formula">' + (r && r.mastered ? r.mastered + ' mastered ✓' : 'Session done') + '</div>' +
        '<div class="learn-entry"><div class="m">' + (left
          ? left + ' mistake' + (left === 1 ? ' is' : 's are') + ' still waiting in your notebook.'
          : 'Your notebook is clear — every saved mistake is mastered.') + '</div></div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsBack()">Done</button>' +
        (left ? '<button class="btn-outline" onclick="mathsStartNotebookRetry()">Retry remaining (' + left + ')</button>' : '') +
        '</div></div>';
    }
    var m = mistakeById(r.queue[r.i]);
    if (!m) return head('Mistake Notebook', 'Retry') + '<div class="learn-body">' +
      '<div class="learn-entry"><div class="m">That mistake is no longer in your notebook.</div></div>' +
      '<div class="maths-actions"><button class="btn-primary" onclick="mathsRetryNext()">Next</button></div></div>';
    var h = head('Retry mistakes', r.mastered + ' mastered · ' + (r.queue.length - r.i) + ' left in this session') +
      '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="m">' + esc(m.ref ? m.ref.title : '') + '</div>' +
      '<div class="t" style="font-size:18px">' + esc(m.q) + '</div></div>';
    h += r.options.map(function (o, i) {
      var cls = 'maths-option';
      if (r.answered >= 0) { if (i === r.answer) cls += ' right'; else if (i === r.answered) cls += ' wrong'; }
      return '<button class="' + cls + '" onclick="mathsRetryAnswer(' + i + ')">' + esc(o) + '</button>';
    }).join('');
    if (r.answered >= 0) {
      var right = r.answered === r.answer;
      h += '<div class="learn-entry"><div class="m">' + (right
        ? '✓ Correct — marked mastered and removed from your retry list. '
        : '✗ Not yet — this one will come back again in this session. Correct answer: ' + esc(m.correct) + '. ') +
        esc(m.why || '') + '</div></div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsRetryNext()">' +
        (r.i >= r.queue.length - 1 ? 'See result' : 'Next question') + '</button></div>';
    }
    return h + '</div>';
  }

  /* ---------- Formula flashcards (SM-2) ---------- */
  function cardsHtml(classN) {
    var st = cardStats(classN);
    var title = classN ? (cls(classN) ? cls(classN).title + ' formula flashcards' : 'Formula flashcards') : 'Formula flashcards';
    var h = head(title, st.total + ' cards · ' + st.due + ' due · ' + st.fresh + ' new') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="m">Every topic’s formula / key rule as a flashcard. ' +
      'Recall it, flip the card, then grade yourself — spaced repetition (SM-2, the same scheduling as English flashcards) ' +
      'brings each card back just before you would forget it. Sessions are up to 20 cards: due cards first, then new ones.</div></div>';
    h += '<div class="maths-formula">' + st.due + ' due · ' + st.fresh + ' new · ' + st.reviewed + ' reviewed</div>';
    if (st.due + st.fresh > 0) {
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsStartCards(' + (classN || 0) + ')">' +
        '▶ Start review (' + Math.min(20, st.due + st.fresh) + ' cards)</button></div>';
    } else {
      var p = progress(), cards = p.cards || {}, nextDue = null;
      formulaDeck(classN).forEach(function (d) {
        var c = cards[d.id];
        if (c && (nextDue == null || c.dueAt < nextDue)) nextDue = c.dueAt;
      });
      h += '<div class="learn-entry"><div class="m">Nothing due right now' +
        (nextDue ? ' — next card is due ' + esc(dateLabel(nextDue)) : '') +
        '. You can still review ahead; grading still reschedules each card honestly.</div></div>';
      h += '<div class="maths-actions"><button class="btn-outline" onclick="mathsStartCards(' + (classN || 0) + ',1)">' +
        'Review ahead anyway</button></div>';
    }
    if (!classN) {
      h += '<div class="micro-label">By class</div>';
      h += data().classes.map(function (c) {
        var s = cardStats(c.class);
        return badgeRow(c.title, s.total + ' cards · ' + s.due + ' due · ' + s.fresh + ' new',
          s.due ? s.due + ' due' : '', 'mathsOpenCards(' + c.class + ')');
      }).join('');
    } else {
      var cards2 = progress().cards || {}, now = Date.now();
      h += '<div class="micro-label">Cards in this deck</div>';
      h += formulaDeck(classN).map(function (d) {
        var c = cards2[d.id];
        var status = !c ? 'New' : c.dueAt <= now ? 'Due now' : 'Due ' + dateLabel(c.dueAt);
        return row(d.topic.title, d.topic.formula.text + ' · ' + status, "mathsOpenTopic('" + d.id + "')");
      }).join('');
    }
    return h + '</div>';
  }
  function cardSessionHtml() {
    var f = flash;
    if (!f || f.i >= f.queue.length) {
      var st = cardStats(f ? f.classN : 0);
      return head('Formula flashcards', 'Session done') + '<div class="learn-body">' +
        '<div class="maths-formula">' + (f ? f.reviewed : 0) + ' cards reviewed ✓</div>' +
        '<div class="learn-entry"><div class="m">' + st.due + ' due · ' + st.fresh + ' new remaining in this deck. ' +
        'Cards you graded Again come back in about 10 minutes; Good and Easy push them days ahead.</div></div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsBack()">Done</button>' +
        (st.due + st.fresh > 0
          ? '<button class="btn-outline" onclick="mathsStartCards(' + (f ? f.classN : 0) + ')">Review more</button>' : '') +
        '</div></div>';
    }
    var found = topicById(f.queue[f.i]);
    if (!found) return head('Formula flashcards', '') + '<div class="learn-body">' +
      '<div class="maths-actions"><button class="btn-primary" onclick="mathsCardGrade(\'good\')">Skip card</button></div></div>';
    var t = found.topic;
    var h = head('Formula flashcards', 'Card ' + (f.i + 1) + ' of ' + f.queue.length + ' · ' + f.reviewed + ' reviewed') +
      '<div class="learn-body">';
    h += '<div class="learn-entry"><span class="maths-chip">' + esc(found.cls.title) + '</span>' +
      '<div class="t" style="font-size:20px;margin-top:8px">' + esc(t.title) + '</div>' +
      '<div class="m">Recall the formula / key rule for this topic' + (f.flipped ? ':' : ', then flip the card.') + '</div></div>';
    if (!f.flipped) {
      h += '<div class="maths-formula">?</div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsCardFlip()">Flip card</button></div>';
    } else {
      var prev = (progress().cards || {})[t.id] || null;
      var hint = function (grade) {
        var s = scheduleCard(prev, grade);
        return grade === 'again' ? '10 min' : s.intervalDays + 'd';
      };
      h += '<div class="maths-formula">' + esc(t.formula.text) + '</div>';
      h += '<div class="learn-entry"><div class="t">Why this formula exists</div><div class="m">' + esc(t.formula.purpose) + '</div>' +
        '<div class="t" style="margin-top:8px">Real-life use</div><div class="m">' + esc(t.formula.real) + '</div></div>';
      h += '<div class="micro-label">How well did you recall it?</div><div class="maths-actions">' +
        '<button class="btn-outline" onclick="mathsCardGrade(\'again\')">Again · ' + hint('again') + '</button>' +
        '<button class="btn-outline" onclick="mathsCardGrade(\'hard\')">Hard · ' + hint('hard') + '</button>' +
        '<button class="btn-primary" onclick="mathsCardGrade(\'good\')">Good · ' + hint('good') + '</button>' +
        '<button class="btn-outline" onclick="mathsCardGrade(\'easy\')">Easy · ' + hint('easy') + '</button></div>';
    }
    return h + '</div>';
  }

  /* ---------- Generated practice ----------
     Per-topic questions generated from class/level patterns with
     answers computed exactly in code (never hardcoded). A seeded
     RNG makes a session reproducible for a given seed; each new
     session uses a fresh seed, so numbers change every time.
     Topics whose core is a proof/condition rather than a computable
     pattern get a clearly labelled formula drill instead, generated
     from the topic's own formula, purpose, real-life use and common
     mistake in the authored content. Every generated session also
     mixes in 2 formula-recall questions. */
  var DRILL_ONLY = { 'c9-triangles-congruence': 1, 'c12-continuity-differentiability': 1, 'c12-differential-equations': 1 };
  function isDrillOnly(id) { return !!DRILL_ONLY[id]; }
  function fmt(n) {
    if (typeof n === 'string') return n;
    var r = Math.round(n * 10000) / 10000;
    return String(r).replace('-', '−');
  }
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { var t = a % b; a = b; b = t; } return a || 1; }
  function lcm(a, b) { return a / gcd(a, b) * b; }
  function fact(n) { var r = 1; for (var i = 2; i <= n; i++) r *= i; return r; }
  function choose(n, r) { var v = 1; for (var i = 1; i <= r; i++) v = v * (n - r + i) / i; return Math.round(v); }
  function fracStr(a, b) {
    if (b < 0) { a = -a; b = -b; }
    var g = gcd(a, b); a /= g; b /= g;
    return b === 1 ? fmt(a) : fmt(a) + '/' + b;
  }
  function makeGen(seed) {
    var a = (seed >>> 0) || 1;
    function rnd() {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      var t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    }
    return {
      rnd: rnd,
      ri: function (lo, hi) { return lo + Math.floor(rnd() * (hi - lo + 1)); },
      pick: function (arr) { return arr[Math.floor(rnd() * arr.length)]; },
      shuffle: function (arr) {
        arr = arr.slice();
        for (var i = arr.length - 1; i > 0; i--) { var j = Math.floor(rnd() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t; }
        return arr;
      }
    };
  }
  /* Distractors around a numeric answer; min (optional) keeps them
     non-negative for young classes. Always returns >=3 distinct. */
  function dAround(ans, step, min) {
    step = step || 1;
    var cands = [ans + step, ans - step, ans + 2 * step, ans - 2 * step, ans + 3 * step, ans + 10 * step, ans - 3 * step, ans + 5 * step];
    var out = [];
    cands.forEach(function (c) {
      c = Math.round(c * 10000) / 10000;
      if (c !== ans && out.indexOf(c) === -1 && (min == null || c >= min)) out.push(c);
    });
    var k = 4;
    while (out.length < 3) { var c2 = ans + k * step; if (out.indexOf(c2) === -1) out.push(c2); k++; }
    return out;
  }
  function mcq(g, q, correct, distractors, why) {
    var correctStr = fmt(correct), seen = {}, ds = [];
    seen[correctStr] = 1;
    (distractors || []).forEach(function (d) {
      var s = fmt(d);
      if (!seen[s]) { seen[s] = 1; ds.push(s); }
    });
    if (ds.length < 3 && typeof correct === 'number')
      dAround(correct, 1).forEach(function (d) { var s = fmt(d); if (!seen[s] && ds.length < 3) { seen[s] = 1; ds.push(s); } });
    if (ds.length < 3) {
      /* Pad by shifting the last number in the correct string
         (e.g. a unit answer whose distractors collided). */
      var m = correctStr.match(/^(.*?)(\d+(?:\.\d+)?)([^\d]*)$/);
      if (m) [1, -1, 2, 10].forEach(function (off) {
        var s = m[1] + fmt(parseFloat(m[2]) + off) + m[3];
        if (!seen[s] && ds.length < 3) { seen[s] = 1; ds.push(s); }
      });
    }
    var options = g.shuffle([correctStr].concat(ds.slice(0, 3)));
    return { q: q, options: options, answer: options.indexOf(correctStr), why: why };
  }
  var TRIPLES = [[3, 4, 5], [6, 8, 10], [5, 12, 13], [8, 15, 17], [9, 12, 15], [12, 16, 20], [7, 24, 25]];
  var GEN = {
    /* Class 1 */
    'c1-counting': function (g, v) {
      var n = g.ri(4, 96);
      if (v % 3 === 0) return mcq(g, 'Which number comes just after ' + n + '?', n + 1, dAround(n + 1, 1, 0), 'Counting forward: ' + n + ', then ' + (n + 1) + '.');
      if (v % 3 === 1) return mcq(g, 'Which number comes just before ' + n + '?', n - 1, dAround(n - 1, 1, 0), 'Counting back one from ' + n + ' gives ' + (n - 1) + '.');
      return mcq(g, 'What is missing? ' + n + ', ' + (n + 1) + ', ?, ' + (n + 3), n + 2, dAround(n + 2, 1, 0), 'Numbers go up by 1: ' + n + ', ' + (n + 1) + ', ' + (n + 2) + ', ' + (n + 3) + '.');
    },
    'c1-addition': function (g, v) {
      var a = g.ri(2, 15), b = g.ri(2, 12);
      if (v % 2) return mcq(g, '? + ' + b + ' = ' + (a + b) + '. What is ?', a, dAround(a, 1, 0), (a + b) + ' − ' + b + ' = ' + a + ', so ' + a + ' + ' + b + ' = ' + (a + b) + '.');
      return mcq(g, a + ' + ' + b + ' = ?', a + b, dAround(a + b, 1, 0), 'Count on ' + b + ' from ' + a + ' to reach ' + (a + b) + '.');
    },
    'c1-subtraction': function (g, v) {
      var a = g.ri(6, 20), b = g.ri(2, a - 1);
      if (v % 2) return mcq(g, a + ' − ? = ' + (a - b) + '. What is ?', b, dAround(b, 1, 0), a + ' − ' + (a - b) + ' = ' + b + ', so ' + a + ' − ' + b + ' = ' + (a - b) + '.');
      return mcq(g, a + ' − ' + b + ' = ?', a - b, dAround(a - b, 1, 0), 'Take ' + b + ' away from ' + a + ' and ' + (a - b) + ' are left.');
    },
    'c1-shapes': function (g, v) {
      var shapes = [['triangle', 3], ['square', 4], ['rectangle', 4], ['pentagon', 5], ['hexagon', 6]];
      var s = g.pick(shapes);
      if (v % 5 === 0) return mcq(g, 'How many sides does a ' + s[0] + ' have?', s[1], dAround(s[1], 1, 0), 'Count the straight edges of a ' + s[0] + ': ' + s[1] + '.');
      if (v % 5 === 1) return mcq(g, 'How many corners (vertices) does a ' + s[0] + ' have?', s[1], dAround(s[1], 1, 0),
        'A ' + s[0] + ' has as many corners as sides: ' + s[1] + '.');
      if (v % 5 === 2) { var bySides = shapes.filter(function (x) { return x[1] === s[1]; })[0];
        return mcq(g, 'Which shape has ' + s[1] + ' sides?', bySides[0],
          shapes.filter(function (x) { return x[1] !== s[1]; }).map(function (x) { return x[0]; }).concat(['circle']),
          'A ' + bySides[0] + ' has ' + s[1] + ' straight sides.'); }
      if (v % 5 === 3) return mcq(g, 'How many straight sides does a circle have?', 0, [1, 2, 4],
        'A circle is one curved edge — it has no straight sides or corners.');
      return mcq(g, 'Which shape has 4 equal sides?', 'square', ['triangle', 'rectangle', 'circle', 'pentagon'], 'A square has 4 sides, all equal. A rectangle’s opposite sides are equal, but not all four.');
    },
    'c1-length': function (g, v) {
      var n = g.ri(4, 28), m = n + g.ri(2, 9);
      if (v % 2) return mcq(g, 'Which is longer: ' + n + ' cm or ' + m + ' cm?', m + ' cm', [n + ' cm', 'Both are equal', 'Cannot say'], m + ' is greater than ' + n + ', so ' + m + ' cm is longer.');
      return mcq(g, 'A pencil starts at the 0 mark of a ruler and ends at the ' + n + ' cm mark. How long is it?', n + ' cm',
        [(n + 1) + ' cm', (n - 1) + ' cm', (n + 2) + ' cm'], 'Start at 0 and read the end mark: ' + n + ' cm.');
    },
    'c1-time-money': function (g, v) {
      if (v % 3 === 0) { var a = g.pick([5, 10, 20]), b = g.pick([1, 2, 5, 10]);
        return mcq(g, '₹' + a + ' + ₹' + b + ' = ?', '₹' + (a + b), ['₹' + (a + b + 5), '₹' + Math.abs(a - b), '₹' + (a + b + 10)], 'Add the rupees: ' + a + ' + ' + b + ' = ' + (a + b) + '.'); }
      if (v % 3 === 1) { var h = g.ri(1, 12);
        return mcq(g, 'The short hand of a clock points at ' + h + ' and the long hand at 12. What time is it?', h + ' o’clock',
          [((h % 12) + 1) + ' o’clock', (h === 1 ? 12 : h - 1) + ' o’clock', 'Half past ' + h], 'Short hand on ' + h + ' and long hand on 12 means exactly ' + h + ' o’clock.'); }
      var c = g.pick([3, 4, 6, 7, 8, 9]);
      return mcq(g, 'You pay ₹10 for a ₹' + c + ' pencil. How much change do you get?', '₹' + (10 - c),
        ['₹' + (10 - c + 1), '₹' + c, '₹' + (10 - c + 2)], '10 − ' + c + ' = ' + (10 - c) + ' rupees change.');
    },
    /* Class 2 */
    'c2-place-value': function (g, v) {
      var t = g.ri(2, 9), o = g.ri(0, 9), n = t * 10 + o;
      if (v % 3 === 0) return mcq(g, 'In ' + n + ', what is the value of the digit ' + t + '?', t * 10, [t, t * 100, o * 10], t + ' is in the tens place, so its value is ' + t + ' × 10 = ' + (t * 10) + '.');
      if (v % 3 === 1) return mcq(g, 'Which number is ' + t + ' tens and ' + o + ' ones?', n, dAround(n, 1, 0), t + ' tens = ' + (t * 10) + ', plus ' + o + ' ones = ' + n + '.');
      return mcq(g, n + ' = ?', (t * 10) + ' + ' + o, [t + ' + ' + o, (t * 10) + ' + ' + (o + 1), (o * 10) + ' + ' + t], n + ' is ' + t + ' tens (' + (t * 10) + ') and ' + o + ' ones.');
    },
    'c2-addition-carry': function (g, v) {
      var a = g.ri(15, 79), bOnes = g.ri(11 - (a % 10), 9), b = g.ri(1, 8) * 10 + bOnes;
      if (v % 2) return mcq(g, 'In ' + a + ' + ' + b + ', the ones add to ' + ((a % 10) + bOnes) + '. What digit is carried to the tens?', 1, [0, 2, (a % 10) + bOnes],
        (a % 10) + ' + ' + bOnes + ' = ' + ((a % 10) + bOnes) + ': write ' + (((a % 10) + bOnes) % 10) + ', carry 1 ten.');
      return mcq(g, a + ' + ' + b + ' = ?', a + b, dAround(a + b, 1, 0), 'Ones: ' + (a % 10) + ' + ' + bOnes + ' = ' + ((a % 10) + bOnes) + ' (write ' + (((a % 10) + bOnes) % 10) + ', carry 1). Total ' + (a + b) + '.');
    },
    'c2-subtraction-borrow': function (g, v) {
      var aT = g.ri(4, 9), aO = g.ri(0, 6), bO = g.ri(aO + 1, 9), bT = g.ri(1, aT - 1);
      var a = aT * 10 + aO, b = bT * 10 + bO;
      return mcq(g, a + ' − ' + b + ' = ?', a - b, dAround(a - b, 1, 0),
        'Ones: ' + aO + ' is smaller than ' + bO + ', so borrow a ten: ' + (aO + 10) + ' − ' + bO + ' = ' + (aO + 10 - bO) + '. Answer ' + (a - b) + '.');
    },
    'c2-multiplication-intro': function (g, v) {
      var a = g.ri(2, 5), b = g.ri(2, 10);
      if (v % 2) { var parts = []; for (var i = 0; i < a; i++) parts.push(b);
        return mcq(g, parts.join(' + ') + ' = ? (as multiplication)', a + ' × ' + b + ' = ' + (a * b),
          [b + ' × ' + b + ' = ' + (b * b), a + ' × ' + a + ' = ' + (a * a), a + ' + ' + b + ' = ' + (a + b)],
          'Adding ' + b + ' a total of ' + a + ' times is ' + a + ' × ' + b + ' = ' + (a * b) + '.'); }
      return mcq(g, a + ' × ' + b + ' = ?', a * b, dAround(a * b, a, 0), a + ' groups of ' + b + ' make ' + (a * b) + '.');
    },
    'c2-fractions-half-quarter': function (g, v) {
      if (v % 2) { var n = g.ri(2, 12) * 4;
        return mcq(g, 'One quarter of ' + n + ' is?', n / 4, [n / 2, n / 4 + 2, n / 4 + 4], 'Quarter means divide by 4: ' + n + ' ÷ 4 = ' + (n / 4) + '.'); }
      var m = g.ri(3, 30) * 2;
      return mcq(g, 'Half of ' + m + ' is?', m / 2, [m / 2 + 2, m / 2 - 2, m / 4], 'Half means divide by 2: ' + m + ' ÷ 2 = ' + (m / 2) + '.');
    },
    'c2-patterns': function (g, v) {
      var start = g.ri(2, 30), step = g.pick([2, 3, 4, 5, 10]);
      var seq = [start, start + step, start + 2 * step, start + 3 * step];
      return mcq(g, 'What comes next? ' + seq.join(', ') + ', ?', start + 4 * step, dAround(start + 4 * step, 1, 0),
        'The rule is add ' + step + ' each time, so next is ' + (start + 3 * step) + ' + ' + step + ' = ' + (start + 4 * step) + '.');
    },
    /* Class 3 */
    'c3-four-digit': function (g, v) {
      var d = [g.ri(1, 9), g.ri(0, 9), g.ri(0, 9), g.ri(0, 9)], n = d[0] * 1000 + d[1] * 100 + d[2] * 10 + d[3];
      var places = [['thousands', 1000], ['hundreds', 100], ['tens', 10], ['ones', 1]], pi = g.ri(0, 3);
      if (v % 2) return mcq(g, 'In ' + n.toLocaleString('en-IN') + ', what is the value of the ' + places[pi][0] + ' digit?', d[pi] * places[pi][1],
        [d[pi], d[pi] * places[pi][1] * 10, d[pi] * (places[pi][1] / 10 || 1)], 'The ' + places[pi][0] + ' digit is ' + d[pi] + ', worth ' + d[pi] + ' × ' + places[pi][1] + ' = ' + (d[pi] * places[pi][1]) + '.');
      return mcq(g, n.toLocaleString('en-IN') + ' written in expanded form is?',
        (d[0] * 1000) + ' + ' + (d[1] * 100) + ' + ' + (d[2] * 10) + ' + ' + d[3],
        [(d[0] * 100) + ' + ' + (d[1] * 10) + ' + ' + d[2] + ' + ' + d[3],
         (d[0] * 1000) + ' + ' + (d[1] * 100) + ' + ' + (d[2] * 10) + ' + ' + ((d[3] + 1) % 10),
         d[0] + ' + ' + d[1] + ' + ' + d[2] + ' + ' + d[3]],
        'Each digit times its place value: ' + (d[0] * 1000) + ' + ' + (d[1] * 100) + ' + ' + (d[2] * 10) + ' + ' + d[3] + '.');
    },
    'c3-multiplication': function (g, v) {
      if (v % 3 === 2) { var n = g.ri(12, 99), k = g.pick([10, 100]);
        return mcq(g, n + ' × ' + k + ' = ?', n * k, [n * k / 10, n * k * 10, n + k], 'Multiplying by ' + k + ' shifts every digit ' + (k === 10 ? 'one place' : 'two places') + ' left: ' + (n * k) + '.'); }
      var a = g.ri(12, 49), b = g.ri(3, 9), t = Math.floor(a / 10) * 10, o = a % 10;
      return mcq(g, a + ' × ' + b + ' = ?', a * b, dAround(a * b, b, 0),
        'Split ' + a + ' into ' + t + ' + ' + o + ': ' + (t * b) + ' + ' + (o * b) + ' = ' + (a * b) + '.');
    },
    'c3-division-intro': function (g, v) {
      var b = g.ri(2, 9), ans = g.ri(2, 12), a = b * ans;
      if (v % 2) return mcq(g, a + ' ÷ ? = ' + ans + '. What is ?', b, dAround(b, 1, 0), 'Because ' + b + ' × ' + ans + ' = ' + a + ', the missing divisor is ' + b + '.');
      return mcq(g, a + ' ÷ ' + b + ' = ?', ans, dAround(ans, 1, 0), 'Division undoes multiplication: ' + b + ' × ' + ans + ' = ' + a + ', so ' + a + ' ÷ ' + b + ' = ' + ans + '.');
    },
    'c3-fractions': function (g, v) {
      var den = g.pick([2, 3, 4, 5, 6, 8]), num = g.ri(1, den - 1);
      if (v % 3 === 0) return mcq(g, 'In the fraction ' + num + '/' + den + ', the denominator is?', den, [num, den + num, den - num],
        'The denominator (bottom number) is ' + den + ' — the number of equal parts.');
      if (v % 3 === 1) { var whole = den * g.ri(2, 9);
        return mcq(g, num + '/' + den + ' of ' + whole + ' is?', whole / den * num, [whole / den, whole / den * num + den, whole - num],
          'One part is ' + whole + ' ÷ ' + den + ' = ' + (whole / den) + '; ' + num + ' parts make ' + (whole / den * num) + '.'); }
      return mcq(g, 'A shape is split into ' + den + ' equal parts and ' + num + ' are shaded. What fraction is shaded?',
        num + '/' + den, [den + '/' + num, num + '/' + (den + 1), (den - num) + '/' + den],
        'Shaded parts over total equal parts: ' + num + '/' + den + '.');
    },
    'c3-geometry-symmetry': function (g, v) {
      var items = [['square', 4], ['rectangle (not a square)', 2], ['equilateral triangle', 3], ['regular pentagon', 5], ['regular hexagon', 6]];
      var it = g.pick(items);
      if (v % 4 === 0) return mcq(g, 'How many lines of symmetry does a circle have?', 'Infinitely many', ['1', '2', '4'],
        'Any line through the centre folds a circle exactly in half, so there are infinitely many.');
      if (v % 4 === 1) { var reg = g.pick([['equilateral triangle', 3], ['square', 4], ['regular pentagon', 5], ['regular hexagon', 6], ['regular octagon', 8]]);
        return mcq(g, 'A ' + reg[0] + ' has how many sides?', reg[1], dAround(reg[1], 1, 0),
          'A ' + reg[0] + ' has ' + reg[1] + ' equal sides (and ' + reg[1] + ' lines of symmetry).'); }
      if (v % 4 === 2) return mcq(g, 'Which shape has exactly 2 lines of symmetry?', 'rectangle (not a square)',
        ['square', 'equilateral triangle', 'circle', 'regular pentagon'],
        'A non-square rectangle folds in half vertically and horizontally only: 2 lines.');
      return mcq(g, 'How many lines of symmetry does a ' + it[0] + ' have?', it[1], dAround(it[1], 1, 0),
        'A ' + it[0] + ' folds exactly onto itself along ' + it[1] + ' lines.');
    },
    'c3-weight-capacity': function (g, v) {
      if (v % 3 === 0) { var kg = g.ri(2, 9);
        return mcq(g, kg + ' kg = ? g', kg * 1000, [kg * 100, kg * 10, kg * 1000 + 100], '1 kg = 1000 g, so ' + kg + ' kg = ' + (kg * 1000) + ' g.'); }
      if (v % 3 === 1) { var l = g.ri(2, 8);
        return mcq(g, l + ' litres = ? ml', l * 1000, [l * 100, l * 1000 + 500, l * 10], '1 litre = 1000 ml, so ' + l + ' litres = ' + (l * 1000) + ' ml.'); }
      var a = g.ri(2, 7) * 500, b = g.ri(1, 9) * 100;
      return mcq(g, a + ' g + ' + b + ' g = ? g', a + b, dAround(a + b, 100, 0), a + ' + ' + b + ' = ' + (a + b) + ' grams.');
    },
    /* Class 4 */
    'c4-large-numbers': function (g, v) {
      var n = g.ri(2, 9);
      if (v % 3 === 0) return mcq(g, n + ' lakh = ?', (n * 100000).toLocaleString('en-IN'),
        [(n * 10000).toLocaleString('en-IN'), (n * 1000000).toLocaleString('en-IN'), (n * 1000).toLocaleString('en-IN')],
        '1 lakh = 1,00,000 (five zeros), so ' + n + ' lakh = ' + (n * 100000).toLocaleString('en-IN') + '.');
      if (v % 3 === 1) return mcq(g, 'How many zeros are there in 1 crore (1,00,00,000)?', 7, [5, 6, 8],
        '1 crore = 100 lakh = 1,00,00,000, which has seven zeros.');
      var d = g.ri(2, 9), rest = g.ri(10000, 99999), num = d * 100000 + rest;
      return mcq(g, 'In ' + num.toLocaleString('en-IN') + ', the lakh digit is?', d, dAround(d, 1, 0),
        'Indian grouping puts the lakh digit first here: ' + d + ' lakh and ' + rest.toLocaleString('en-IN') + ' more.');
    },
    'c4-factors-multiples': function (g, v) {
      var a = g.ri(3, 12), b = g.ri(3, 12), n = a * b;
      if (v % 3 === 0) return mcq(g, 'Which of these is a factor of ' + n + '?', a,
        [a + 1, a + 2, a + 3, a + 4, n + a, n + 1, a * 2 + 1, n - 1].filter(function (x) { return x > 0 && x !== a && n % x !== 0; }),
        a + ' × ' + b + ' = ' + n + ', so ' + a + ' divides ' + n + ' exactly.');
      if (v % 3 === 1) return mcq(g, 'Which of these is a multiple of ' + a + '?', a * (b + 1),
        [a * b + 1, a * b - 1, a * b + 2, a + b + 1, a * (b + 1) + 1, a * (b + 1) - 1].filter(function (x) { return x > 0 && x % a !== 0; }),
        a + ' × ' + (b + 1) + ' = ' + (a * (b + 1)) + ', so it is a multiple of ' + a + '.');
      return mcq(g, 'The smallest multiple of ' + a + ' (other than 0) is?', a, [a * 2, 1, a + 1], a + ' × 1 = ' + a + ' is its first multiple.');
    },
    'c4-equivalent-fractions': function (g, v) {
      var den = g.pick([2, 3, 4, 5, 6]), num = g.ri(1, den - 1), k = g.ri(2, 5);
      if (v % 2) return mcq(g, 'Simplify ' + (num * k) + '/' + (den * k) + ' to its lowest terms.', fracStr(num, den),
        [fracStr(num + 1, den), fracStr(num, den + 1), (num * k) + '/' + den],
        'Divide top and bottom by ' + k + ': ' + num + '/' + den + ' (already in lowest terms: ' + fracStr(num, den) + ').');
      return mcq(g, 'Which fraction is equivalent to ' + num + '/' + den + '?', (num * k) + '/' + (den * k),
        [(num * k) + '/' + den, num + '/' + (den * k), (num + k) + '/' + (den + k)],
        'Multiply top and bottom by ' + k + ': ' + num + '/' + den + ' = ' + (num * k) + '/' + (den * k) + '.');
    },
    'c4-decimals-intro': function (g, v) {
      var t = g.ri(1, 9);
      if (v % 3 === 0) return mcq(g, '0.' + t + ' as a fraction is?', fracStr(t, 10), [t + '/100', '10/' + t, fracStr(t + 1, 10)],
        '0.' + t + ' is ' + t + ' tenths = ' + t + '/10' + (fracStr(t, 10) !== t + '/10' ? ' = ' + fracStr(t, 10) : '') + '.');
      if (v % 3 === 1) { var a = g.ri(1, 8);
        return mcq(g, 'Which is greater: 0.' + a + ' or 0.' + (a + 1) + '?', '0.' + (a + 1), ['0.' + a, 'They are equal', 'Cannot say'],
          (a + 1) + ' tenths is more than ' + a + ' tenths.'); }
      var w = g.ri(1, 9);
      return mcq(g, 'In ' + w + '.' + t + ', the digit ' + t + ' is in which place?', 'Tenths place', ['Ones place', 'Hundredths place', 'Tens place'],
        'The first digit after the decimal point counts tenths.');
    },
    'c4-perimeter-area': function (g, v) {
      var l = g.ri(4, 15), b = g.ri(3, 12);
      if (v % 3 === 0) return mcq(g, 'A rectangle is ' + l + ' cm by ' + b + ' cm. Its perimeter is?', (2 * (l + b)) + ' cm',
        [(l * b) + ' cm', (l + b) + ' cm', (2 * (l + b) + 2) + ' cm'], 'Perimeter = 2 × (' + l + ' + ' + b + ') = ' + (2 * (l + b)) + ' cm.');
      if (v % 3 === 1) return mcq(g, 'A rectangle is ' + l + ' cm by ' + b + ' cm. Its area is?', (l * b) + ' cm²',
        [(2 * (l + b)) + ' cm²', (l * b + l) + ' cm²', (l + b) + ' cm²'], 'Area = length × breadth = ' + l + ' × ' + b + ' = ' + (l * b) + ' cm².');
      var s = g.ri(3, 14);
      return mcq(g, 'A square has side ' + s + ' cm. Its perimeter is?', (4 * s) + ' cm', [(s * s) + ' cm', (2 * s) + ' cm', (4 * s + 4) + ' cm'],
        'Four equal sides: 4 × ' + s + ' = ' + (4 * s) + ' cm.');
    },
    'c4-data-pictograph': function (g, v) {
      var pics = g.ri(3, 9), val = g.pick([2, 5, 10, 20]);
      if (v % 2) return mcq(g, 'Each picture stands for ' + val + ' students. How many pictures show ' + (pics * val) + ' students?', pics,
        dAround(pics, 1, 0), (pics * val) + ' ÷ ' + val + ' = ' + pics + ' pictures.');
      return mcq(g, 'Each picture stands for ' + val + ' students. A row has ' + pics + ' pictures. How many students is that?', pics * val,
        dAround(pics * val, val, 0), 'Total = pictures × value of one picture = ' + pics + ' × ' + val + ' = ' + (pics * val) + '.');
    },
    /* Class 5 */
    'c5-fractions-operations': function (g, v) {
      var den = g.pick([5, 6, 7, 8, 9, 10, 12]), a = g.ri(1, den - 2), b = g.ri(1, den - a - 1);
      if (v % 3 === 0) return mcq(g, a + '/' + den + ' + ' + b + '/' + den + ' = ?', fracStr(a + b, den),
        [fracStr(a + b, den * 2), fracStr(a + b + 1, den), fracStr(a * b, den)],
        'Same denominator: add the numerators, (' + a + ' + ' + b + ')/' + den + ' = ' + fracStr(a + b, den) + '.');
      if (v % 3 === 1) { var x = g.ri(2, den - 1), y = g.ri(1, x - 1);
        return mcq(g, x + '/' + den + ' − ' + y + '/' + den + ' = ?', fracStr(x - y, den),
          [fracStr(x - y, den * 2), fracStr(x - y + 1, den), fracStr(x + y, den)],
          'Same denominator: subtract the numerators, (' + x + ' − ' + y + ')/' + den + ' = ' + fracStr(x - y, den) + '.'); }
      var whole = den * g.ri(2, 8);
      return mcq(g, a + '/' + den + ' of ' + whole + ' is?', whole / den * a, [whole / den, whole / den * a + den, whole - a],
        whole + ' ÷ ' + den + ' = ' + (whole / den) + ' per part; ' + a + ' parts = ' + (whole / den * a) + '.');
    },
    'c5-decimals': function (g, v) {
      if (v % 3 === 0) { var a = g.ri(11, 89) / 10, b = g.ri(11, 89) / 10, s = Math.round((a + b) * 10) / 10;
        return mcq(g, fmt(a) + ' + ' + fmt(b) + ' = ?', s, dAround(s, 0.1), 'Line up the decimal points and add: ' + fmt(a) + ' + ' + fmt(b) + ' = ' + fmt(s) + '.'); }
      if (v % 3 === 1) { var n = g.ri(12, 987) / 100;
        return mcq(g, fmt(n) + ' × 10 = ?', Math.round(n * 1000) / 100, [n, Math.round(n * 10000) / 100, Math.round(n * 10) / 100],
          'Multiplying by 10 moves the decimal point one place right: ' + fmt(Math.round(n * 1000) / 100) + '.'); }
      var w = g.ri(1, 9), t = g.ri(0, 9), h = g.ri(1, 9);
      return mcq(g, 'In ' + w + '.' + t + h + ', what is the value of the digit ' + h + '?', h + '/100',
        [h + '/10', String(h), h + '/1000'], h + ' is in the hundredths place, worth ' + h + '/100.');
    },
    'c5-percentage-intro': function (g, v) {
      var pct = g.pick([10, 20, 25, 50, 75]), whole = g.pick([40, 80, 120, 200, 400]);
      if (v % 2) return mcq(g, (whole * pct / 100) + ' out of ' + whole + ' is what percentage?', pct + '%',
        [(pct + 5) + '%', (pct - 5) + '%', (100 - pct) + '%'],
        'Percentage = (part ÷ whole) × 100 = (' + (whole * pct / 100) + ' ÷ ' + whole + ') × 100 = ' + pct + '%.');
      return mcq(g, pct + '% of ' + whole + ' is?', whole * pct / 100, dAround(whole * pct / 100, whole / 20, 0),
        pct + '% means ' + pct + '/100, and ' + pct + '/100 × ' + whole + ' = ' + (whole * pct / 100) + '.');
    },
    'c5-area-perimeter': function (g, v) {
      var l = g.ri(5, 18), b = g.ri(4, 14);
      if (v % 3 === 0) return mcq(g, 'A triangle has base ' + (l * 2) + ' cm and height ' + b + ' cm. Its area is?', (l * b) + ' cm²',
        [(2 * l * b) + ' cm²', (l * b + b) + ' cm²', (l + b) + ' cm²'], 'Area = ½ × base × height = ½ × ' + (l * 2) + ' × ' + b + ' = ' + (l * b) + ' cm².');
      if (v % 3 === 1) return mcq(g, 'A rectangle is ' + l + ' m by ' + b + ' m. Fencing all around it needs how much fence?', (2 * (l + b)) + ' m',
        [(l * b) + ' m', (l + b) + ' m', (2 * l + b) + ' m'], 'Fencing follows the perimeter: 2 × (' + l + ' + ' + b + ') = ' + (2 * (l + b)) + ' m.');
      var s = g.ri(4, 15);
      return mcq(g, 'A square tile has side ' + s + ' cm. Its area is?', (s * s) + ' cm²', [(4 * s) + ' cm²', (s * s + s) + ' cm²', (2 * s) + ' cm²'],
        'Area of a square = side × side = ' + s + ' × ' + s + ' = ' + (s * s) + ' cm².');
    },
    'c5-volume-intro': function (g, v) {
      var l = g.ri(3, 12), b = g.ri(2, 9), h = g.ri(2, 8);
      if (v % 3 === 0) return mcq(g, 'A cube has edge ' + l + ' cm. Its volume is?', (l * l * l) + ' cm³',
        [(6 * l * l) + ' cm³', (l * l) + ' cm³', (l * l * l + l) + ' cm³'], 'Volume of a cube = edge³ = ' + l + '³ = ' + (l * l * l) + ' cm³.');
      if (v % 3 === 1) return mcq(g, 'A box of volume ' + (l * b * h) + ' cm³ has base ' + l + ' cm by ' + b + ' cm. Its height is?', h + ' cm',
        [(h + 1) + ' cm', (h + 2) + ' cm', (l + b) + ' cm'], 'Height = volume ÷ (length × breadth) = ' + (l * b * h) + ' ÷ ' + (l * b) + ' = ' + h + ' cm.');
      return mcq(g, 'A cuboid is ' + l + ' cm × ' + b + ' cm × ' + h + ' cm. Its volume is?', (l * b * h) + ' cm³',
        [(l * b + h) + ' cm³', (2 * (l * b + b * h + l * h)) + ' cm³', (l * b * h + l) + ' cm³'],
        'Volume = length × breadth × height = ' + l + ' × ' + b + ' × ' + h + ' = ' + (l * b * h) + ' cm³.');
    },
    'c5-averages': function (g, v) {
      var avg = g.ri(8, 40), d1 = g.ri(1, 6), d2 = g.ri(1, 6);
      var vals = [avg - d1, avg + d1, avg - d2, avg + d2];
      if (v % 3 === 0) return mcq(g, 'The average of ' + vals.join(', ') + ' is?', avg, dAround(avg, 1, 0),
        'Sum = ' + (avg * 4) + '; average = ' + (avg * 4) + ' ÷ 4 = ' + avg + '.');
      if (v % 3 === 1) { var n = g.pick([4, 5, 6, 8]);
        return mcq(g, 'The average of ' + n + ' numbers is ' + avg + '. Their total is?', avg * n, dAround(avg * n, n, 0),
          'Total = average × count = ' + avg + ' × ' + n + ' = ' + (avg * n) + '.'); }
      var known = [avg - d1, avg + d2, avg - d2], missing = avg * 4 - (known[0] + known[1] + known[2]);
      return mcq(g, 'Four numbers average ' + avg + '. Three are ' + known.join(', ') + '. The fourth is?', missing,
        dAround(missing, 1, 0), 'Total needed = 4 × ' + avg + ' = ' + (avg * 4) + '; ' + (avg * 4) + ' − ' + (known[0] + known[1] + known[2]) + ' = ' + missing + '.');
    },
    /* Class 6 */
    'c6-integers': function (g, v) {
      var a = g.ri(3, 25), b = g.ri(2, 20);
      if (v % 4 === 0) return mcq(g, '−' + a + ' + ' + b + ' = ?', b - a, dAround(b - a, 1), 'Start at −' + a + ' and move ' + b + ' steps right: ' + fmt(b - a) + '.');
      if (v % 4 === 1) return mcq(g, '−' + a + ' − ' + b + ' = ?', -(a + b), dAround(-(a + b), 1), 'Start at −' + a + ' and move ' + b + ' more steps left: ' + fmt(-(a + b)) + '.');
      if (v % 4 === 2) { var x = g.ri(3, 12), y = g.ri(3, 12);
        return mcq(g, '(−' + x + ') × (−' + y + ') = ?', x * y, [-(x * y), x * y + x, x + y], 'Negative × negative is positive: ' + x + ' × ' + y + ' = ' + (x * y) + '.'); }
      return mcq(g, 'Which integer is the greatest?', '−' + Math.min(a, b), ['−' + Math.max(a, b), '−' + (Math.max(a, b) + 5), '−' + (Math.min(a, b) + Math.max(a, b))],
        'On the number line, −' + Math.min(a, b) + ' is furthest right (closest to zero), so it is greatest.');
    },
    'c6-hcf-lcm': function (g, v) {
      var pairs = [[12, 18], [8, 12], [15, 20], [9, 12], [16, 24], [10, 15], [14, 21], [18, 27]];
      var p = g.pick(pairs), h = gcd(p[0], p[1]), l = lcm(p[0], p[1]);
      if (v % 3 === 0) return mcq(g, 'HCF of ' + p[0] + ' and ' + p[1] + ' is?', h, dAround(h, 1, 1), 'The largest number dividing both ' + p[0] + ' and ' + p[1] + ' is ' + h + '.');
      if (v % 3 === 1) return mcq(g, 'LCM of ' + p[0] + ' and ' + p[1] + ' is?', l, [p[0] * p[1], l + p[0], l - h], 'The smallest common multiple of ' + p[0] + ' and ' + p[1] + ' is ' + l + '.');
      return mcq(g, 'Two numbers have HCF ' + h + ' and LCM ' + l + '. Their product is?', h * l, [h + l, l - h, h * l / 2],
        'HCF × LCM = product of the numbers = ' + h + ' × ' + l + ' = ' + (h * l) + '.');
    },
    'c6-ratio-proportion': function (g, v) {
      var a = g.ri(2, 9), b = g.ri(2, 9); if (a === b) b++;
      var k = g.ri(2, 6);
      if (v % 3 === 0) { var gg = gcd(a * k, b * k);
        return mcq(g, 'The ratio ' + (a * k) + ' : ' + (b * k) + ' in simplest form is?', (a * k / gg) + ' : ' + (b * k / gg),
          [(a * k / gg + 1) + ' : ' + (b * k / gg), (b * k / gg) + ' : ' + (a * k / gg), a + ' : ' + (b + 1)],
          'Divide both sides by ' + gg + ': ' + (a * k / gg) + ' : ' + (b * k / gg) + '.'); }
      if (v % 3 === 1) return mcq(g, 'If ' + a + ' : ' + b + ' = ' + (a * k) + ' : ?, then ? is?', b * k, dAround(b * k, 1, 0),
        'Cross-multiply: ? = ' + b + ' × ' + (a * k) + ' ÷ ' + a + ' = ' + (b * k) + '.');
      var total = (a + b) * k * 10;
      return mcq(g, '₹' + total + ' is shared in the ratio ' + a + ' : ' + b + '. The first share is?', '₹' + (a * k * 10),
        ['₹' + (b * k * 10), '₹' + (a * k * 10 + 10), '₹' + (total / 2)],
        'There are ' + (a + b) + ' parts of ₹' + (k * 10) + '; the first share is ' + a + ' × ₹' + (k * 10) + ' = ₹' + (a * k * 10) + '.');
    },
    'c6-algebra-variables': function (g, v) {
      var a = g.ri(2, 9), b = g.ri(1, 12), x = g.ri(2, 9);
      if (v % 3 === 0) return mcq(g, 'In the expression ' + a + 'x + ' + b + ', the coefficient of x is?', a, [b, a + b, 1],
        'The number multiplying x is ' + a + ', so the coefficient is ' + a + '.');
      if (v % 3 === 1) return mcq(g, 'If x = ' + x + ', then ' + a + 'x + ' + b + ' equals?', a * x + b, dAround(a * x + b, a, 0),
        a + ' × ' + x + ' + ' + b + ' = ' + (a * x) + ' + ' + b + ' = ' + (a * x + b) + '.');
      return mcq(g, 'In ' + a + 'x + ' + b + ', the constant term is?', b, [a, a + b, x], b + ' does not multiply a variable, so it is the constant.');
    },
    'c6-angles-triangles': function (g, v) {
      if (v % 3 === 0) { var a = g.ri(25, 80), b = g.ri(25, 150 - a);
        return mcq(g, 'Two angles of a triangle are ' + a + '° and ' + b + '°. The third angle is?', (180 - a - b) + '°',
          [(180 - a - b + 10) + '°', (90 - Math.abs(a - b)) + '°', (a + b) + '°'],
          'Angles in a triangle sum to 180°: 180 − ' + a + ' − ' + b + ' = ' + (180 - a - b) + '°.'); }
      if (v % 3 === 1) { var c = g.ri(15, 75);
        return mcq(g, 'The complement of ' + c + '° is?', (90 - c) + '°', [(180 - c) + '°', (90 - c + 10) + '°', c + '°'],
          'Complementary angles sum to 90°: 90 − ' + c + ' = ' + (90 - c) + '°.'); }
      var s = g.ri(95, 170);
      return mcq(g, 'The supplement of ' + s + '° is?', (180 - s) + '°', [(90 - (s - 90)) + '°', (180 - s + 10) + '°', (s - 90) + '°'].filter(function (d) { return d !== (180 - s) + '°'; }).concat([(180 - s + 20) + '°']),
        'Supplementary angles sum to 180°: 180 − ' + s + ' = ' + (180 - s) + '°.');
    },
    'c6-data-bar-graph': function (g, v) {
      var scale = g.pick([2, 5, 10, 20]), bars = g.ri(3, 12), bars2 = bars + g.ri(1, 6);
      if (v % 3 === 0) return mcq(g, 'On a bar graph 1 unit = ' + scale + ' students. A bar is ' + bars + ' units tall. How many students?', bars * scale,
        dAround(bars * scale, scale, 0), 'Value = height × scale = ' + bars + ' × ' + scale + ' = ' + (bars * scale) + '.');
      if (v % 3 === 1) return mcq(g, 'A bar of height ' + bars + ' units represents ' + (bars * scale) + '. The scale (value per unit) is?', scale,
        [scale * 2, scale + 1, bars], 'Scale = value ÷ height = ' + (bars * scale) + ' ÷ ' + bars + ' = ' + scale + '.');
      return mcq(g, 'Two bars are ' + bars + ' and ' + bars2 + ' units tall, with 1 unit = ' + scale + '. The difference in values is?',
        (bars2 - bars) * scale, [(bars2 + bars) * scale, (bars2 - bars) * scale + scale, bars2 - bars],
        'Difference = (' + bars2 + ' − ' + bars + ') × ' + scale + ' = ' + ((bars2 - bars) * scale) + '.');
    }
  };

  /* Class 7 */
  GEN['c7-rational-numbers'] = function (g, v) {
    if (v % 3 === 0) { var b = g.pick([3, 4, 5, 6]), d = g.pick([2, 3, 4, 5]); if (d === b) d++;
      var a = g.ri(1, b - 1), c = g.ri(1, d - 1);
      return mcq(g, a + '/' + b + ' + ' + c + '/' + d + ' = ?', fracStr(a * d + c * b, b * d),
        [fracStr(a + c, b + d), fracStr(a * d + c * b, b + d), fracStr(a + c, b * d), fracStr(a * d - c * b, b * d)],
        'Common denominator ' + (b * d) + ': (' + (a * d) + ' + ' + (c * b) + ')/' + (b * d) + ' = ' + fracStr(a * d + c * b, b * d) + '.'); }
    if (v % 3 === 1) { var p = g.ri(2, 9), q = g.ri(2, 9);
      return mcq(g, 'The reciprocal of ' + p + '/' + q + ' is?', fracStr(q, p),
        [fracStr(p, q), fracStr(-q, p), fracStr(q + 1, p), fracStr(q, p + 1)],
        'Flip numerator and denominator: ' + q + '/' + p + (fracStr(q, p) !== q + '/' + p ? ' = ' + fracStr(q, p) : '') + '.'); }
    var x = g.ri(2, 15), y = g.ri(2, 15); if (x === y) y++;
    return mcq(g, 'Which rational number is greater?', '−' + Math.min(x, y) + '/10',
      ['−' + Math.max(x, y) + '/10', '−' + (Math.max(x, y) + 3) + '/10', '−' + (x + y) + '/10'],
      'Negative numbers closer to zero are greater: −' + Math.min(x, y) + '/10 > −' + Math.max(x, y) + '/10.');
  };
  GEN['c7-percentage-profit-loss'] = function (g, v) {
    var cp = g.pick([200, 400, 500, 800, 1000]), pct = g.pick([5, 10, 15, 20, 25]), profit = cp * pct / 100;
    if (v % 3 === 0) return mcq(g, 'An article bought for ₹' + cp + ' is sold for ₹' + (cp + profit) + '. The profit percentage is?', pct + '%',
      [(pct + 5) + '%', (pct - 5) + '%', (pct * 2) + '%', (100 - pct) + '%'],
      'Profit = ₹' + profit + '; profit % = (' + profit + ' ÷ ' + cp + ') × 100 = ' + pct + '%.');
    if (v % 3 === 1) return mcq(g, 'Cost price ₹' + cp + ', profit ' + pct + '%. The selling price is?', '₹' + (cp + profit),
      ['₹' + (cp - profit), '₹' + (cp + profit + 50), '₹' + profit, '₹' + (cp + profit * 2)],
      'Profit = ' + pct + '% of ₹' + cp + ' = ₹' + profit + '; SP = ₹' + cp + ' + ₹' + profit + ' = ₹' + (cp + profit) + '.');
    var mp = g.pick([500, 800, 1000, 2000]), disc = g.pick([10, 20, 25, 50]);
    return mcq(g, 'Marked price ₹' + mp + ' with ' + disc + '% discount. You pay?', '₹' + (mp - mp * disc / 100),
      ['₹' + (mp * disc / 100), '₹' + (mp - mp * disc / 100 + 50), '₹' + mp, '₹' + (mp - mp * disc / 200)],
      'Discount = ' + disc + '% of ₹' + mp + ' = ₹' + (mp * disc / 100) + '; pay ₹' + mp + ' − ₹' + (mp * disc / 100) + ' = ₹' + (mp - mp * disc / 100) + '.');
  };
  GEN['c7-simple-interest'] = function (g, v) {
    var P = g.pick([1000, 2000, 5000, 10000]), R = g.pick([4, 5, 6, 8, 10]), T = g.ri(2, 5), si = P * R * T / 100;
    if (v % 3 === 0) return mcq(g, 'Simple interest on ₹' + P + ' at ' + R + '% per year for ' + T + ' years is?', '₹' + si,
      ['₹' + (si + P * R / 100), '₹' + (P + si), '₹' + (si / T), '₹' + (si * 2)],
      'SI = (P × R × T) ÷ 100 = (' + P + ' × ' + R + ' × ' + T + ') ÷ 100 = ₹' + si + '.');
    if (v % 3 === 1) return mcq(g, '₹' + P + ' at ' + R + '% simple interest for ' + T + ' years grows to?', '₹' + (P + si),
      ['₹' + si, '₹' + (P + si + 100), '₹' + (P * 2), '₹' + (P + si / T)],
      'SI = ₹' + si + ', so amount = ₹' + P + ' + ₹' + si + ' = ₹' + (P + si) + '.');
    return mcq(g, 'Simple interest of ₹' + si + ' on ₹' + P + ' over ' + T + ' years means the yearly rate is?', R + '%',
      [(R + 2) + '%', (R - 1) + '%', (R * T) + '%', (R + 5) + '%'],
      'R = (SI × 100) ÷ (P × T) = (' + si + ' × 100) ÷ (' + P + ' × ' + T + ') = ' + R + '%.');
  };
  GEN['c7-algebraic-expressions'] = function (g, v) {
    var a = g.ri(2, 9), b = g.ri(2, 9), c = g.ri(1, 12), x = g.ri(2, 8);
    if (v % 3 === 0) return mcq(g, a + 'x + ' + b + 'x simplifies to?', (a + b) + 'x',
      [(a * b) + 'x', (a + b) + 'x²', Math.abs(a - b) + 'x', (a + b + 1) + 'x'],
      'Like terms add: (' + a + ' + ' + b + ')x = ' + (a + b) + 'x.');
    if (v % 3 === 1) return mcq(g, 'If x = ' + x + ', then ' + a + 'x − ' + c + ' equals?', a * x - c, dAround(a * x - c, a),
      a + ' × ' + x + ' − ' + c + ' = ' + (a * x) + ' − ' + c + ' = ' + fmt(a * x - c) + '.');
    return mcq(g, 'How many terms are in ' + a + 'x² + ' + b + 'x + ' + c + '?', 3, [1, 2, 4],
      'Terms are separated by + signs: ' + a + 'x², ' + b + 'x and ' + c + ' — three terms.');
  };
  GEN['c7-triangle-pythagoras'] = function (g, v) {
    var t = g.pick(TRIPLES);
    if (v % 3 === 0) return mcq(g, 'A right triangle has legs ' + t[0] + ' cm and ' + t[1] + ' cm. The hypotenuse is?', t[2] + ' cm',
      [(t[0] + t[1]) + ' cm', (t[2] + 1) + ' cm', (t[2] - 1) + ' cm', (t[1] + 2) + ' cm'],
      'Hypotenuse² = ' + t[0] + '² + ' + t[1] + '² = ' + (t[0] * t[0] + t[1] * t[1]) + ' = ' + t[2] + '², so it is ' + t[2] + ' cm.');
    if (v % 3 === 1) return mcq(g, 'A right triangle has hypotenuse ' + t[2] + ' cm and one leg ' + t[0] + ' cm. The other leg is?', t[1] + ' cm',
      [(t[2] - t[0]) + ' cm', (t[1] + 1) + ' cm', (t[1] - 1) + ' cm', t[0] + ' cm'],
      'Other leg² = ' + t[2] + '² − ' + t[0] + '² = ' + (t[2] * t[2] - t[0] * t[0]) + ' = ' + t[1] + '², so ' + t[1] + ' cm.');
    var a = g.ri(30, 80), b = g.ri(30, 140 - a);
    return mcq(g, 'The exterior angle at the third vertex of a triangle with other angles ' + a + '° and ' + b + '° is?', (a + b) + '°',
      [(180 - a - b) + '°', (a + b + 10) + '°', Math.abs(a - b) + '°', (a + b - 10) + '°'],
      'An exterior angle equals the sum of the two opposite interior angles: ' + a + ' + ' + b + ' = ' + (a + b) + '°.');
  };
  GEN['c7-probability-intro'] = function (g, v) {
    if (v % 3 === 0) { var fav = g.ri(1, 5);
      return mcq(g, 'A fair die is rolled. P(getting a number ≤ ' + fav + ') is?', fracStr(fav, 6),
        [fracStr(fav, 5), fracStr(6 - fav, 6), fracStr(fav + 1, 6), fracStr(fav, 7)],
        fav + ' favourable outcomes out of 6: ' + fav + '/6 = ' + fracStr(fav, 6) + '.'); }
    if (v % 3 === 1) { var red = g.ri(2, 7), blue = g.ri(2, 7), tot = red + blue;
      return mcq(g, 'A bag has ' + red + ' red and ' + blue + ' blue balls. P(red) is?', fracStr(red, tot),
        [fracStr(blue, tot), fracStr(red, blue), fracStr(red + 1, tot), fracStr(red, tot + 1)],
        'P(red) = favourable ÷ total = ' + red + '/' + tot + ' = ' + fracStr(red, tot) + '.'); }
    var p = g.pick([[1, 4], [1, 3], [2, 5], [3, 8], [1, 6]]);
    return mcq(g, 'If P(event) = ' + p[0] + '/' + p[1] + ', then P(not the event) is?', fracStr(p[1] - p[0], p[1]),
      [fracStr(p[0], p[1]), fracStr(p[1] - p[0], p[0]), fracStr(p[1] - p[0] + 1, p[1]), '1'],
      'Probabilities of an event and its opposite sum to 1: 1 − ' + p[0] + '/' + p[1] + ' = ' + fracStr(p[1] - p[0], p[1]) + '.');
  };
  /* Class 8 */
  GEN['c8-squares-cubes-roots'] = function (g, v) {
    var n = g.ri(6, 25);
    if (v % 4 === 0) return mcq(g, n + '² = ?', n * n, dAround(n * n, n, 0), n + ' × ' + n + ' = ' + (n * n) + '.');
    if (v % 4 === 1) return mcq(g, '√' + (n * n) + ' = ?', n, dAround(n, 1, 0), 'Because ' + n + '² = ' + (n * n) + ', √' + (n * n) + ' = ' + n + '.');
    var c = g.ri(3, 10);
    if (v % 4 === 2) return mcq(g, c + '³ = ?', c * c * c, [c * c, c * 3, c * c * c + c * c], c + ' × ' + c + ' × ' + c + ' = ' + (c * c * c) + '.');
    return mcq(g, 'The cube root of ' + (c * c * c) + ' is?', c, dAround(c, 1, 0), 'Because ' + c + '³ = ' + (c * c * c) + ', its cube root is ' + c + '.');
  };
  GEN['c8-exponents'] = function (g, v) {
    var m = g.ri(2, 7), n = g.ri(2, 7), a = g.pick([2, 3, 5, 10, 'x', 'a']);
    if (v % 4 === 0) return mcq(g, a + 'ᵐ × ' + a + 'ⁿ with m = ' + m + ', n = ' + n + ' equals ' + a + ' raised to?', m + n, dAround(m + n, 1, 0),
      'Multiplying powers of the same base adds exponents: ' + m + ' + ' + n + ' = ' + (m + n) + '.');
    if (v % 4 === 1) { var e = g.ri(3, 8);
      return mcq(g, '2^' + e + ' = ?', Math.pow(2, e), [2 * e, Math.pow(2, e) / 2, Math.pow(2, e) * 2], '2 multiplied by itself ' + e + ' times is ' + Math.pow(2, e) + '.'); }
    if (v % 4 === 2) return mcq(g, '(' + a + '^' + m + ')^' + n + ' = ' + a + ' raised to?', m * n, [m + n, m * n + m, Math.abs(m - n)],
      'A power of a power multiplies exponents: ' + m + ' × ' + n + ' = ' + (m * n) + '.');
    var base = g.ri(2, 99);
    return mcq(g, base + '^0 = ?', 1, [0, base, 'Undefined'], 'Any non-zero number to the power 0 equals 1.');
  };
  GEN['c8-linear-equations'] = function (g, v) {
    var a = g.ri(2, 9), x = g.ri(2, 15), b = g.ri(1, 20), c = a * x + b;
    if (v % 3 === 0) return mcq(g, 'Solve ' + a + 'x + ' + b + ' = ' + c + '.', 'x = ' + x,
      ['x = ' + (x + 1), 'x = ' + (x - 1), 'x = ' + (x + a), 'x = ' + c],
      'x = (' + c + ' − ' + b + ') ÷ ' + a + ' = ' + (c - b) + ' ÷ ' + a + ' = ' + x + '.');
    if (v % 3 === 1) return mcq(g, 'Solve ' + a + 'x = ' + (a * x) + '.', 'x = ' + x,
      ['x = ' + (a * x - a), 'x = ' + (x + 2), 'x = ' + a, 'x = ' + (x - 1)],
      'Divide both sides by ' + a + ': x = ' + (a * x) + ' ÷ ' + a + ' = ' + x + '.');
    return mcq(g, 'Solve x/' + a + ' + ' + b + ' = ' + (x + b) + '.', 'x = ' + (a * x),
      ['x = ' + x, 'x = ' + (a * x + a), 'x = ' + (a * (x + b)), 'x = ' + (a * x - a)],
      'x/' + a + ' = ' + (x + b) + ' − ' + b + ' = ' + x + ', so x = ' + a + ' × ' + x + ' = ' + (a * x) + '.');
  };
  GEN['c8-quadrilaterals'] = function (g, v) {
    if (v % 3 === 0) { var a = g.ri(60, 120), b = g.ri(60, 120), c = g.ri(50, 300 - a - b);
      return mcq(g, 'Three angles of a quadrilateral are ' + a + '°, ' + b + '° and ' + c + '°. The fourth is?', (360 - a - b - c) + '°',
        [(360 - a - b - c + 10) + '°', (180 - c) + '°', (360 - a - b - c - 10) + '°', (a + b + c - 180) + '°'],
        'Interior angles of a quadrilateral sum to 360°: 360 − ' + a + ' − ' + b + ' − ' + c + ' = ' + (360 - a - b - c) + '°.'); }
    if (v % 3 === 1) { var s = g.pick([5, 6, 7, 8, 10]);
      return mcq(g, 'The sum of interior angles of a polygon with ' + s + ' sides is?', ((s - 2) * 180) + '°',
        [(s * 180) + '°', ((s - 1) * 180) + '°', ((s - 2) * 90) + '°', '360°'],
        'Sum = (n − 2) × 180° = ' + (s - 2) + ' × 180° = ' + ((s - 2) * 180) + '°.'); }
    var ang = g.ri(50, 130);
    return mcq(g, 'One angle of a parallelogram is ' + ang + '°. The opposite angle is?', ang + '°',
      [(180 - ang) + '°', (90) + '°', (ang + 10) + '°', (360 - ang) + '°'],
      'Opposite angles of a parallelogram are equal, so it is also ' + ang + '°.');
  };
  GEN['c8-mensuration-surface-volume'] = function (g, v) {
    var a = g.ri(3, 12);
    if (v % 4 === 0) return mcq(g, 'A cube has edge ' + a + ' cm. Its total surface area is?', (6 * a * a) + ' cm²',
      [(a * a * a) + ' cm²', (4 * a * a) + ' cm²', (6 * a) + ' cm²', (6 * a * a + a) + ' cm²'],
      'Surface area of a cube = 6a² = 6 × ' + (a * a) + ' = ' + (6 * a * a) + ' cm².');
    if (v % 4 === 1) return mcq(g, 'A cube has edge ' + a + ' cm. Its volume is?', (a * a * a) + ' cm³',
      [(6 * a * a) + ' cm³', (a * a) + ' cm³', (3 * a) + ' cm³', (a * a * a + a * a) + ' cm³'],
      'Volume of a cube = a³ = ' + a + '³ = ' + (a * a * a) + ' cm³.');
    if (v % 4 === 2) { var l = g.ri(4, 12), b = g.ri(3, 9), h = g.ri(2, 8);
      return mcq(g, 'A cuboid is ' + l + ' × ' + b + ' × ' + h + ' cm. Its volume is?', (l * b * h) + ' cm³',
        [(2 * (l * b + b * h + l * h)) + ' cm³', (l * b + h) + ' cm³', (l * b * h + l) + ' cm³', (l + b + h) + ' cm³'],
        'Volume = l × b × h = ' + l + ' × ' + b + ' × ' + h + ' = ' + (l * b * h) + ' cm³.'); }
    var r = g.pick([7, 14, 21]);
    return mcq(g, 'A circle has radius ' + r + ' cm. Using π = 22/7, its circumference is?', (2 * 22 / 7 * r) + ' cm',
      [(22 / 7 * r) + ' cm', (22 / 7 * r * r) + ' cm', (2 * r) + ' cm', (2 * 22 / 7 * r + 22) + ' cm'],
      'Circumference = 2πr = 2 × 22/7 × ' + r + ' = ' + (2 * 22 / 7 * r) + ' cm.');
  };
  GEN['c8-direct-inverse-proportion'] = function (g, v) {
    if (v % 2) { var w = g.pick([4, 5, 6, 8, 10]), days = g.ri(6, 20), w2 = w * 2;
      return mcq(g, w + ' workers finish a job in ' + days + ' days. ' + w2 + ' workers (same speed) take?', (days / 2) + ' days',
        [(days * 2) + ' days', days + ' days', (days / 2 + 2) + ' days', (days - 2) + ' days'],
        'Workers × days is constant (inverse proportion): ' + w + ' × ' + days + ' = ' + w2 + ' × ? so ? = ' + (days / 2) + ' days.'); }
    var n = g.ri(3, 9), price = g.pick([20, 25, 40, 50]), k = g.ri(2, 5);
    return mcq(g, n + ' notebooks cost ₹' + (n * price) + '. ' + (n * k) + ' notebooks cost?', '₹' + (n * k * price),
      ['₹' + (n * price * (k - 1)), '₹' + (n * k * price + price), '₹' + (n * price + k * price), '₹' + (k * price)],
      'Direct proportion: each costs ₹' + price + ', so ' + (n * k) + ' cost ₹' + (n * k * price) + '.');
  };
  /* Class 9 */
  GEN['c9-polynomials'] = function (g, v) {
    var a = g.ri(1, 4), b = g.ri(1, 9), c = g.ri(1, 12), x = g.ri(1, 5);
    var p = a * x * x + b * x + c, poly = (a === 1 ? '' : a) + 'x² + ' + b + 'x + ' + c;
    if (v % 3 === 0) return mcq(g, 'If p(x) = ' + poly + ', then p(' + x + ') is?', p, dAround(p, x * x, 0),
      'p(' + x + ') = ' + a + '×' + (x * x) + ' + ' + b + '×' + x + ' + ' + c + ' = ' + p + '.');
    if (v % 3 === 1) return mcq(g, 'The degree of the polynomial ' + poly + ' is?', 2, [1, 3, a],
      'The highest power of x is 2, so the degree is 2.');
    return mcq(g, 'If p(x) = ' + poly + ', then p(0) is?', c, [a, b, a + b + c],
      'Putting x = 0 leaves only the constant term: ' + c + '.');
  };
  GEN['c9-coordinate-geometry'] = function (g, v) {
    var x = g.ri(1, 9) * g.pick([1, -1]), y = g.ri(1, 9) * g.pick([1, -1]);
    var quad = x > 0 ? (y > 0 ? 'Quadrant I' : 'Quadrant IV') : (y > 0 ? 'Quadrant II' : 'Quadrant III');
    if (v % 3 === 0) return mcq(g, 'The point (' + fmt(x) + ', ' + fmt(y) + ') lies in?', quad,
      ['Quadrant I', 'Quadrant II', 'Quadrant III', 'Quadrant IV'].filter(function (q) { return q !== quad; }),
      'x is ' + (x > 0 ? 'positive' : 'negative') + ' and y is ' + (y > 0 ? 'positive' : 'negative') + ', which is ' + quad + '.');
    if (v % 3 === 1) return mcq(g, 'The distance of the point (' + fmt(x) + ', ' + fmt(y) + ') from the x-axis is?', Math.abs(y),
      [Math.abs(x), Math.abs(x) + Math.abs(y), 0], 'Distance from the x-axis is |y| = ' + Math.abs(y) + '.');
    return mcq(g, 'A point on the y-axis always has x-coordinate?', 0, [1, 'Equal to its y-coordinate', 'Cannot say'],
      'Every point on the y-axis is of the form (0, y).');
  };
  GEN['c9-linear-equations-two-variables'] = function (g, v) {
    var a = g.ri(1, 5), b = g.ri(1, 5), x = g.ri(1, 8), y = g.ri(1, 8), c = a * x + b * y;
    var eq = (a === 1 ? '' : a) + 'x + ' + (b === 1 ? '' : b) + 'y = ' + c;
    if (v % 3 === 0) return mcq(g, 'For ' + eq + ', when x = ' + x + ', y is?', y, dAround(y, 1, 0),
      b + 'y = ' + c + ' − ' + a + '×' + x + ' = ' + (b * y) + ', so y = ' + y + '.');
    if (v % 3 === 1) return mcq(g, 'Which pair (x, y) satisfies ' + eq + '?', '(' + x + ', ' + y + ')',
      ['(' + (x + 1) + ', ' + y + ')', '(' + x + ', ' + (y + 1) + ')', '(' + y + ', ' + x + ')', '(0, ' + c + ')'].filter(function (s) { return s !== '(' + x + ', ' + y + ')'; }),
      a + '×' + x + ' + ' + b + '×' + y + ' = ' + (a * x) + ' + ' + (b * y) + ' = ' + c + '. ✓');
    var xi = g.ri(2, 9), aa = g.ri(1, 4);
    return mcq(g, 'The line ' + (aa === 1 ? '' : aa) + 'x + y = ' + (aa * xi) + ' crosses the x-axis at x = ?', xi,
      dAround(xi, 1, 0), 'On the x-axis y = 0, so ' + aa + 'x = ' + (aa * xi) + ' and x = ' + xi + '.');
  };
  GEN['c9-circles'] = function (g, v) {
    var ang = g.ri(20, 80);
    if (v % 3 === 0) return mcq(g, 'An angle at the circumference is ' + ang + '°. The angle at the centre on the same chord is?', (2 * ang) + '°',
      [ang + '°', (180 - ang) + '°', (2 * ang + 10) + '°', (ang / 2) + '°'],
      'Angle at centre = 2 × angle at circumference = 2 × ' + ang + '° = ' + (2 * ang) + '°.');
    if (v % 3 === 1) { var r = g.pick([7, 14, 21, 28]);
      return mcq(g, 'A circle has radius ' + r + ' cm. Using π = 22/7, its area is?', (22 / 7 * r * r) + ' cm²',
        [(2 * 22 / 7 * r) + ' cm²', (22 / 7 * r) + ' cm²', (r * r) + ' cm²', (22 / 7 * r * r + 44) + ' cm²'],
        'Area = πr² = 22/7 × ' + r + ' × ' + r + ' = ' + (22 / 7 * r * r) + ' cm².'); }
    var d = g.ri(6, 30) * 2;
    return mcq(g, 'A circle has diameter ' + d + ' cm. Its radius is?', (d / 2) + ' cm',
      [d + ' cm', (d / 2 + 2) + ' cm', (d * 2) + ' cm', (d / 2 - 1) + ' cm'],
      'Radius = diameter ÷ 2 = ' + d + ' ÷ 2 = ' + (d / 2) + ' cm.');
  };
  GEN['c9-surface-area-volume-heron'] = function (g, v) {
    var t = g.pick([[3, 4, 5], [6, 8, 10], [5, 12, 13], [9, 12, 15]]);
    if (v % 3 === 0) { var s = (t[0] + t[1] + t[2]) / 2;
      return mcq(g, 'A triangle has sides ' + t.join(', ') + ' cm. Its semi-perimeter s is?', s + ' cm',
        [(s * 2) + ' cm', (s + 1) + ' cm', (s - 1) + ' cm', (t[0] + t[1]) + ' cm'],
        's = (a + b + c)/2 = ' + (t[0] + t[1] + t[2]) + '/2 = ' + s + ' cm.'); }
    if (v % 3 === 1) { var area = t[0] * t[1] / 2;
      return mcq(g, 'Using Heron’s formula, the area of a triangle with sides ' + t.join(', ') + ' cm is?', area + ' cm²',
        [(area * 2) + ' cm²', (area + t[0]) + ' cm²', (t[0] + t[1] + t[2]) + ' cm²', (area - 1) + ' cm²'],
        's = ' + ((t[0] + t[1] + t[2]) / 2) + '; area = √[s(s−a)(s−b)(s−c)] = ' + area + ' cm² (it is right-angled: ½ × ' + t[0] + ' × ' + t[1] + ').'); }
    var a = g.ri(3, 10);
    return mcq(g, 'A cube of edge ' + a + ' cm has total surface area?', (6 * a * a) + ' cm²',
      [(a * a * a) + ' cm²', (4 * a * a) + ' cm²', (6 * a) + ' cm²', (6 * a * a + 6) + ' cm²'],
      'Surface area = 6a² = 6 × ' + (a * a) + ' = ' + (6 * a * a) + ' cm².');
  };
  /* Class 10 */
  GEN['c10-real-numbers-hcf'] = function (g, v) {
    var pairs = [[26, 39], [36, 48], [24, 36], [45, 60], [28, 42], [54, 72], [35, 49]];
    var p = g.pick(pairs), h = gcd(p[0], p[1]), l = lcm(p[0], p[1]);
    if (v % 3 === 0) return mcq(g, 'HCF of ' + p[0] + ' and ' + p[1] + ' (by prime factorisation) is?', h, dAround(h, 1, 1),
      'The common prime factors of ' + p[0] + ' and ' + p[1] + ' multiply to ' + h + '.');
    if (v % 3 === 1) return mcq(g, 'LCM of ' + p[0] + ' and ' + p[1] + ' is?', l, [p[0] * p[1], l + h, l - h],
      'LCM = (' + p[0] + ' × ' + p[1] + ') ÷ HCF = ' + (p[0] * p[1]) + ' ÷ ' + h + ' = ' + l + '.');
    return mcq(g, 'If HCF × LCM = ' + (h * l) + ' and one number is ' + p[0] + ' with HCF ' + h + ', the LCM is?', l,
      [l + p[0], h * l / p[1] + h, p[1] * 2], 'LCM = (HCF × LCM) ÷ HCF = ' + (h * l) + ' ÷ ' + h + ' = ' + l + '.');
  };
  GEN['c10-quadratic-equations'] = function (g, v) {
    var r1 = g.ri(1, 9), r2 = g.ri(1, 9); if (r1 === r2) r2++;
    var b = -(r1 + r2), c = r1 * r2;
    var eq = 'x² − ' + (r1 + r2) + 'x + ' + c + ' = 0';
    if (v % 3 === 0) return mcq(g, 'The roots of ' + eq + ' are?', r1 + ' and ' + r2,
      [(r1 + 1) + ' and ' + r2, r1 + ' and ' + (r2 + 1), '−' + r1 + ' and −' + r2, (r1 + r2) + ' and ' + c],
      'Factorise: (x − ' + r1 + ')(x − ' + r2 + ') = 0, so x = ' + r1 + ' or x = ' + r2 + '.');
    if (v % 3 === 1) return mcq(g, 'For ' + eq + ', the discriminant b² − 4ac is?', b * b - 4 * c,
      dAround(b * b - 4 * c, 4), 'b² − 4ac = ' + (b * b) + ' − ' + (4 * c) + ' = ' + (b * b - 4 * c) + ' (= (' + r1 + ' − ' + r2 + ')²).');
    return mcq(g, 'The sum of the roots of ' + eq + ' is?', r1 + r2, [c, Math.abs(r1 - r2), r1 * r2 + 1],
      'Sum of roots = −b/a = ' + (r1 + r2) + ' (indeed ' + r1 + ' + ' + r2 + ').');
  };
  GEN['c10-arithmetic-progressions'] = function (g, v) {
    var a = g.ri(2, 20), d = g.ri(2, 9), n = g.ri(5, 15);
    if (v % 3 === 0) return mcq(g, 'An AP has first term ' + a + ' and common difference ' + d + '. Its ' + n + 'th term is?', a + (n - 1) * d,
      dAround(a + (n - 1) * d, d, 0), 'aₙ = a + (n−1)d = ' + a + ' + ' + (n - 1) + '×' + d + ' = ' + (a + (n - 1) * d) + '.');
    if (v % 3 === 1) { var m = g.ri(4, 10), sum = m / 2 * (2 * a + (m - 1) * d);
      return mcq(g, 'The sum of the first ' + m + ' terms of the AP ' + a + ', ' + (a + d) + ', ' + (a + 2 * d) + ', … is?', sum,
        dAround(sum, m, 0), 'Sₙ = n/2 × (2a + (n−1)d) = ' + m + '/2 × (' + (2 * a) + ' + ' + ((m - 1) * d) + ') = ' + sum + '.'); }
    return mcq(g, 'What is missing in this AP? ' + a + ', ' + (a + d) + ', ?, ' + (a + 3 * d), a + 2 * d,
      dAround(a + 2 * d, 1, 0), 'Each term adds ' + d + ', so the missing term is ' + (a + d) + ' + ' + d + ' = ' + (a + 2 * d) + '.');
  };
  GEN['c10-trigonometry-intro'] = function (g, v) {
    var t = g.pick(TRIPLES);
    if (v % 3 === 0) return mcq(g, 'In a right triangle, the side opposite angle θ is ' + t[0] + ' and the hypotenuse is ' + t[2] + '. sin θ is?', fracStr(t[0], t[2]),
      [fracStr(t[1], t[2]), fracStr(t[0], t[1]), fracStr(t[2], t[0]), fracStr(t[0] + 1, t[2])],
      'sin θ = opposite/hypotenuse = ' + t[0] + '/' + t[2] + ' = ' + fracStr(t[0], t[2]) + '.');
    if (v % 3 === 1) return mcq(g, 'In a right triangle, adjacent side ' + t[1] + ', opposite side ' + t[0] + '. tan θ is?', fracStr(t[0], t[1]),
      [fracStr(t[1], t[0]), fracStr(t[0], t[2]), fracStr(t[1], t[2]), fracStr(t[0] + 1, t[1])],
      'tan θ = opposite/adjacent = ' + t[0] + '/' + t[1] + ' = ' + fracStr(t[0], t[1]) + '.');
    var ang = g.pick([20, 30, 40, 50, 60, 70]);
    return mcq(g, 'sin ' + ang + '° equals cos of which angle?', (90 - ang) + '°',
      [ang + '°', (180 - ang) + '°', (90 - ang + 10) + '°', (ang / 2) + '°'],
      'sin θ = cos(90° − θ), so sin ' + ang + '° = cos ' + (90 - ang) + '°.');
  };
  GEN['c10-coordinate-geometry-distance-section'] = function (g, v) {
    var t = g.pick(TRIPLES), x1 = g.ri(0, 6), y1 = g.ri(0, 6);
    if (v % 3 === 0) return mcq(g, 'The distance between (' + x1 + ', ' + y1 + ') and (' + (x1 + t[0]) + ', ' + (y1 + t[1]) + ') is?', t[2],
      dAround(t[2], 1, 0), 'Distance = √(' + t[0] + '² + ' + t[1] + '²) = √' + (t[2] * t[2]) + ' = ' + t[2] + '.');
    if (v % 3 === 1) { var x2 = x1 + g.ri(1, 6) * 2, y2 = y1 + g.ri(1, 6) * 2;
      return mcq(g, 'The midpoint of (' + x1 + ', ' + y1 + ') and (' + x2 + ', ' + y2 + ') is?',
        '(' + ((x1 + x2) / 2) + ', ' + ((y1 + y2) / 2) + ')',
        ['(' + (x2 - x1) + ', ' + (y2 - y1) + ')', '(' + ((x1 + x2) / 2 + 1) + ', ' + ((y1 + y2) / 2) + ')',
         '(' + ((x1 + x2) / 2) + ', ' + ((y1 + y2) / 2 + 1) + ')', '(' + (x1 + x2) + ', ' + (y1 + y2) + ')'],
        'Midpoint averages the coordinates: ((' + x1 + '+' + x2 + ')/2, (' + y1 + '+' + y2 + ')/2).'); }
    return mcq(g, 'The distance of the point (' + t[0] + ', ' + t[1] + ') from the origin is?', t[2], dAround(t[2], 1, 0),
      'Distance = √(' + t[0] + '² + ' + t[1] + '²) = ' + t[2] + '.');
  };
  GEN['c10-probability'] = function (g, v) {
    if (v % 3 === 0) { var kings = 4;
      return mcq(g, 'One card is drawn from a well-shuffled pack of 52. P(a king) is?', fracStr(kings, 52),
        [fracStr(1, 52), fracStr(13, 52), fracStr(4, 13), fracStr(12, 52)],
        'There are 4 kings out of 52 cards: 4/52 = ' + fracStr(4, 52) + '.'); }
    if (v % 3 === 1) { var fav = g.ri(2, 5);
      return mcq(g, 'Two coins are tossed. P(at least one head) is?', '3/4', ['1/4', '1/2', '2/4', '1'],
        'Outcomes HH, HT, TH, TT: three of the four have a head, so 3/4.'); }
    var red = g.ri(3, 8), tot = red + g.ri(3, 8);
    return mcq(g, 'A bag has ' + tot + ' balls, ' + red + ' of them red. P(not red) is?', fracStr(tot - red, tot),
      [fracStr(red, tot), fracStr(tot - red, red), fracStr(tot - red + 1, tot), '1'],
      'Not-red balls = ' + tot + ' − ' + red + ' = ' + (tot - red) + ', so P = ' + (tot - red) + '/' + tot + ' = ' + fracStr(tot - red, tot) + '.');
  };
  /* Class 11 */
  GEN['c11-sets'] = function (g, v) {
    var inter = g.ri(2, 9), onlyA = g.ri(3, 12), onlyB = g.ri(3, 12);
    var nA = onlyA + inter, nB = onlyB + inter, union = onlyA + onlyB + inter;
    if (v % 3 === 0) return mcq(g, 'n(A) = ' + nA + ', n(B) = ' + nB + ', n(A ∩ B) = ' + inter + '. n(A ∪ B) is?', union,
      [nA + nB, union + inter, union - inter, nA + nB + inter],
      'n(A ∪ B) = n(A) + n(B) − n(A ∩ B) = ' + nA + ' + ' + nB + ' − ' + inter + ' = ' + union + '.');
    if (v % 3 === 1) { var n = g.ri(3, 8);
      return mcq(g, 'A set has ' + n + ' elements. How many subsets does it have?', Math.pow(2, n),
        [n * n, Math.pow(2, n) - 1, n * 2, Math.pow(2, n) + n],
        'Each element is in or out: 2^' + n + ' = ' + Math.pow(2, n) + ' subsets.'); }
    return mcq(g, 'n(A ∪ B) = ' + union + ', n(A) = ' + nA + ', n(B) = ' + nB + '. n(A ∩ B) is?', inter,
      dAround(inter, 1, 0), 'n(A ∩ B) = n(A) + n(B) − n(A ∪ B) = ' + nA + ' + ' + nB + ' − ' + union + ' = ' + inter + '.');
  };
  GEN['c11-trigonometric-functions'] = function (g, v) {
    var vals = [['sin 30°', '1/2'], ['cos 60°', '1/2'], ['tan 45°', '1'], ['sin 90°', '1'], ['cos 0°', '1'],
      ['sin 0°', '0'], ['cos 90°', '0'], ['sin 60°', '√3/2'], ['cos 30°', '√3/2'], ['tan 30°', '1/√3']];
    var it = g.pick(vals);
    if (v % 3 === 0) return mcq(g, it[0] + ' equals?', it[1],
      ['0', '1/2', '1', '√3/2', '1/√3', '√3'].filter(function (s) { return s !== it[1]; }),
      'Standard angle value: ' + it[0] + ' = ' + it[1] + '.');
    if (v % 3 === 1) return mcq(g, '180° in radians is?', 'π', ['π/2', '2π', 'π/4', '3π/2'],
      'π radians = 180°, so 180° = π radians.');
    return mcq(g, 'The period of sin x (after which its graph repeats) is?', '2π', ['π', 'π/2', '4π', '360'],
      'Sine and cosine repeat every 2π radians (360°).');
  };
  GEN['c11-permutations-combinations'] = function (g, v) {
    var n = g.ri(5, 10), r = g.ri(2, 3);
    if (v % 3 === 0) return mcq(g, 'ⁿCᵣ with n = ' + n + ', r = ' + r + ' equals?', choose(n, r),
      [choose(n, r) + n, fact(n) / fact(n - r), choose(n, r) - 1, choose(n + 1, r)],
      'ⁿCᵣ = n!/(r!(n−r)!) = ' + choose(n, r) + ' (order does not matter).');
    if (v % 3 === 1) { var p = fact(n) / fact(n - r);
      return mcq(g, 'ⁿPᵣ with n = ' + n + ', r = ' + r + ' equals?', p,
        [choose(n, r), p + n, Math.pow(n, r), p - n],
        'ⁿPᵣ = n!/(n−r)! = ' + p + ' (order matters).'); }
    var k = g.ri(4, 7);
    return mcq(g, k + ' distinct books can be arranged on a shelf in how many ways?', fact(k),
      [k * k, fact(k) - k, Math.pow(2, k), fact(k - 1)],
      k + '! = ' + fact(k) + ' arrangements.');
  };
  GEN['c11-binomial-theorem'] = function (g, v) {
    var n = g.ri(4, 9), r = g.ri(1, n - 1);
    if (v % 3 === 0) return mcq(g, 'The coefficient of x^' + r + ' in (1 + x)^' + n + ' is?', choose(n, r),
      [choose(n, r) + n, choose(n, r - 1), Math.pow(n, r), choose(n, r) - 1],
      'In (1 + x)ⁿ the coefficient of xʳ is ⁿCᵣ = ' + choose(n, r) + '.');
    if (v % 3 === 1) return mcq(g, 'The expansion of (a + b)^' + n + ' has how many terms?', n + 1, [n, 2 * n, n + 2],
      'Powers run from a^' + n + ' down to b^' + n + ': ' + (n + 1) + ' terms.');
    var a = g.ri(2, 9), b = g.ri(2, 9);
    return mcq(g, '(' + a + ' + ' + b + ')² expanded by the binomial theorem, the middle term 2ab equals?', 2 * a * b,
      [a * b, a * a + b * b, 2 * a * b + a, (a + b) * (a + b)],
      '(a + b)² = a² + 2ab + b²; 2 × ' + a + ' × ' + b + ' = ' + (2 * a * b) + '.');
  };
  GEN['c11-limits-derivatives-intro'] = function (g, v) {
    var a = g.ri(2, 6), n = g.ri(2, 5), x = g.ri(1, 3);
    if (v % 3 === 0) return mcq(g, 'd/dx (' + a + 'x^' + n + ') at x = ' + x + ' equals?', a * n * Math.pow(x, n - 1),
      [a * Math.pow(x, n), a * n * Math.pow(x, n), n * Math.pow(x, n - 1), a * n * Math.pow(x, n - 1) + a],
      'Derivative is ' + (a * n) + 'x^' + (n - 1) + '; at x = ' + x + ' that is ' + (a * n) + ' × ' + Math.pow(x, n - 1) + ' = ' + (a * n * Math.pow(x, n - 1)) + '.');
    if (v % 3 === 1) { var c = g.ri(1, 9);
      return mcq(g, 'lim (x→' + x + ') of (x² + ' + c + ') equals?', x * x + c, dAround(x * x + c, 1, 0),
        'A polynomial’s limit is its value: ' + x + '² + ' + c + ' = ' + (x * x + c) + '.'); }
    return mcq(g, 'd/dx (' + a + 'x^' + n + ') equals?', (a * n) + 'x^' + (n - 1),
      [a + 'x^' + (n - 1), (a * n) + 'x^' + n, n + 'x^' + (n - 1), (a * n) + 'x^' + (n - 1) + ' + C'],
      'Power rule: bring the power down and reduce it by 1: ' + a + ' × ' + n + ' x^' + (n - 1) + '.');
  };
  GEN['c11-statistics-mean-variance'] = function (g, v) {
    var mean = g.ri(6, 20), d = g.ri(1, 5);
    var vals = [mean - d, mean + d, mean - 2 * d, mean + 2 * d, mean];
    var variance = (d * d + d * d + 4 * d * d + 4 * d * d) / 5;
    if (v % 3 === 0) return mcq(g, 'The mean of ' + vals.join(', ') + ' is?', mean, dAround(mean, 1, 0),
      'Sum = ' + (mean * 5) + '; mean = ' + (mean * 5) + ' ÷ 5 = ' + mean + '.');
    if (v % 3 === 1) return mcq(g, 'For data ' + vals.join(', ') + ' (mean ' + mean + '), the variance is?', variance,
      [variance + d, variance * 2, d * d, variance - 1],
      'Squared deviations: ' + (d * d) + ', ' + (d * d) + ', ' + (4 * d * d) + ', ' + (4 * d * d) + ', 0 — average = ' + variance + '.');
    var sorted = vals.slice().sort(function (p, q) { return p - q; });
    return mcq(g, 'The median of ' + vals.join(', ') + ' is?', sorted[2], [mean === sorted[2] ? sorted[1] : mean, sorted[1], sorted[3]],
      'In order: ' + sorted.join(', ') + ' — the middle value is ' + sorted[2] + '.');
  };
  /* Class 12 */
  GEN['c12-matrices-determinants'] = function (g, v) {
    var a = g.ri(1, 9), b = g.ri(1, 9), c = g.ri(1, 9), d = g.ri(1, 9);
    if (v % 3 === 0) return mcq(g, 'The determinant |' + a + ' ' + b + '; ' + c + ' ' + d + '| equals?', a * d - b * c,
      [a * d + b * c, a * c - b * d, a * d - b * c + a, (a + d) - (b + c)],
      'Determinant = ad − bc = ' + (a * d) + ' − ' + (b * c) + ' = ' + fmt(a * d - b * c) + '.');
    if (v % 3 === 1) { var e = g.ri(1, 9);
      return mcq(g, 'If A = [' + a + ' ' + b + '; ' + c + ' ' + d + '] and B has top-left entry ' + e + ', the top-left entry of A + B is?', a + e,
        dAround(a + e, 1, 0), 'Matrices add entry by entry: ' + a + ' + ' + e + ' = ' + (a + e) + '.'); }
    var rows = g.ri(2, 5), cols = g.ri(2, 5);
    return mcq(g, 'A matrix of order ' + rows + ' × ' + cols + ' has how many entries?', rows * cols,
      [rows + cols, rows * cols + rows, Math.max(rows, cols), rows * cols - 1],
      rows + ' rows × ' + cols + ' columns = ' + (rows * cols) + ' entries.');
  };
  GEN['c12-applications-derivatives'] = function (g, v) {
    var a = g.ri(2, 9), x = g.ri(1, 6);
    if (v % 3 === 0) return mcq(g, 'For f(x) = x² − ' + (2 * a) + 'x, f′(x) = 0 when x is?', a, dAround(a, 1, 0),
      'f′(x) = 2x − ' + (2 * a) + ' = 0 gives x = ' + a + ' (the turning point).');
    if (v % 3 === 1) return mcq(g, 'The slope of y = x² at x = ' + x + ' is?', 2 * x, [x * x, x, 2 * x + 2],
      'dy/dx = 2x; at x = ' + x + ' the slope is ' + (2 * x) + '.');
    return mcq(g, 'f(x) = x² − ' + (2 * a) + 'x has its minimum value at x = ' + a + '. That minimum value is?', -(a * a),
      [a * a, 0, -(a * a) + a, -2 * a],
      'f(' + a + ') = ' + (a * a) + ' − ' + (2 * a * a) + ' = ' + fmt(-(a * a)) + '.');
  };
  GEN['c12-integrals'] = function (g, v) {
    var a = g.ri(2, 6), n = g.ri(1, 5);
    if (v % 3 === 0) return mcq(g, '∫' + a + 'x^' + n + ' dx equals?', fracStr(a, n + 1) + 'x^' + (n + 1) + ' + C',
      [a + 'x^' + (n + 1) + ' + C', fracStr(a, n + 1) + 'x^' + n + ' + C', (a * n) + 'x^' + (n - 1) + ' + C', fracStr(a, n) + 'x^' + (n + 1) + ' + C'],
      'Increase the power by 1 and divide by the new power: ' + a + '/' + (n + 1) + ' x^' + (n + 1) + ' + C.');
    if (v % 3 === 1) { var k = g.ri(2, 8);
      return mcq(g, '∫₀^' + k + ' x dx equals?', fracStr(k * k, 2),
        [String(k * k), fracStr(k * k, 2) + ' + C', String(k), fracStr(k * k + 2, 2)],
        'Antiderivative x²/2 from 0 to ' + k + ': ' + (k * k) + '/2 − 0 = ' + fracStr(k * k, 2) + ' (no +C in a definite integral).'); }
    return mcq(g, '∫' + a + ' dx equals?', a + 'x + C', [a + ' + C', 'x + C', a + 'x² + C', '0'],
      'The derivative of ' + a + 'x is ' + a + ', so ∫' + a + ' dx = ' + a + 'x + C.');
  };
  GEN['c12-probability-bayes'] = function (g, v) {
    if (v % 3 === 0) { var both = g.ri(2, 9), bOnly = g.ri(2, 9);
      return mcq(g, 'P(A ∩ B) = ' + both + '/50 and P(B) = ' + (both + bOnly) + '/50. P(A|B) is?', fracStr(both, both + bOnly),
        [fracStr(both, 50), fracStr(bOnly, both + bOnly), fracStr(both + bOnly, 50), fracStr(both, bOnly)],
        'P(A|B) = P(A ∩ B)/P(B) = (' + both + '/50) ÷ (' + (both + bOnly) + '/50) = ' + fracStr(both, both + bOnly) + '.'); }
    if (v % 3 === 1) {
      /* Bayes with counts: 100 items, prior split, true/false positives */
      var sick = g.pick([20, 30]), tp = sick * 9 / 10, fp = (100 - sick) / 10;
      return mcq(g, 'Of 100 people, ' + sick + ' have a condition. A test is positive for ' + tp + ' of them and for ' +
        fp + ' of the healthy people. Given a positive test, P(has the condition) is?', fracStr(tp, tp + fp),
        [fracStr(tp, 100), fracStr(fp, tp + fp), fracStr(sick, 100), fracStr(tp, sick)],
        'Bayes: positives total ' + tp + ' + ' + fp + ' = ' + (tp + fp) + '; ' + tp + ' of them truly have it: ' + fracStr(tp, tp + fp) + '.');
    }
    var p = g.pick([[3, 10], [1, 4], [2, 5], [7, 20]]);
    return mcq(g, 'If P(A) = ' + p[0] + '/' + p[1] + ', then P(not A) is?', fracStr(p[1] - p[0], p[1]),
      [fracStr(p[0], p[1]), fracStr(p[1] - p[0], p[0]), '1', fracStr(p[1] - p[0] - 1, p[1])],
      'P(not A) = 1 − P(A) = 1 − ' + p[0] + '/' + p[1] + ' = ' + fracStr(p[1] - p[0], p[1]) + '.');
  };

  /* Formula drill: generated from the topic's own authored formula,
     purpose, real-life use and common mistake, with distractors
     from other topics of the same class. Correct by construction. */
  function formulaDrillQ(g, found, v) {
    var t = found.topic, others = (found.cls.topics || []).filter(function (o) { return o.id !== t.id && o.formula; });
    var pick3 = function (field) {
      return g.shuffle(others).slice(0, 3).map(function (o) { return field(o); });
    };
    var kind = v % 10;
    if (kind === 0) return mcq(g, 'Which is the formula / key rule for “' + t.title + '”?', t.formula.text,
      pick3(function (o) { return o.formula.text; }), t.title + ': ' + t.formula.text + '. ' + t.formula.purpose);
    if (kind === 1) return mcq(g, 'The rule “' + t.formula.text + '” belongs to which topic?', t.title,
      pick3(function (o) { return o.title; }), 'That is the key rule of ' + t.title + ' (' + found.cls.title + ').');
    if (kind === 2) return mcq(g, 'Why does the formula for “' + t.title + '” exist?', t.formula.purpose,
      pick3(function (o) { return o.formula.purpose; }), t.formula.text + ' — ' + t.formula.purpose);
    if (kind === 3) return mcq(g, 'Where is “' + t.title + '” used in real life?', t.formula.real,
      pick3(function (o) { return o.formula.real; }), t.title + ' in real life: ' + t.formula.real);
    if (kind === 4) return mcq(g, 'Which is a common mistake in “' + t.title + '”?', t.mistake,
      pick3(function (o) { return o.mistake; }), 'Watch out: ' + t.mistake);
    if (kind === 5) return mcq(g, 'Which topic’s formula exists for this reason: “' + t.formula.purpose + '”', t.title,
      pick3(function (o) { return o.title; }), 'That is why the ' + t.title + ' formula (' + t.formula.text + ') exists.');
    if (kind === 6) return mcq(g, '“' + t.formula.real + '” is a real-life use of which topic?', t.title,
      pick3(function (o) { return o.title; }), t.title + ' is used for: ' + t.formula.real);
    if (kind === 7) return mcq(g, 'Which topic warns about this mistake: “' + t.mistake + '”', t.title,
      pick3(function (o) { return o.title; }), 'That warning belongs to ' + t.title + '.');
    if (kind === 8 && t.example) return mcq(g, 'Which worked example belongs to “' + t.title + '”?', t.example.q,
      pick3(function (o) { return o.example ? o.example.q : o.title; }),
      'From ' + t.title + ': ' + t.example.q + ' ' + ((t.example.steps || [])[0] || ''));
    return mcq(g, 'Which concept is this? “' + t.concept + '”', t.title,
      pick3(function (o) { return o.title; }), 'That describes ' + t.title + ' (' + found.cls.title + ').');
  }
  /* generatePractice(topicId, count, seed) -> questions[]
     Deterministic for a given seed. Generated topics: count-2
     pattern questions + 2 formula-recall questions. Drill-only
     topics: all formula drill. No duplicate question text in a
     session where the pattern space allows it. */
  function generatePractice(topicId, count, seed) {
    var found = topicById(topicId);
    if (!found) return [];
    count = count || 10;
    var g = makeGen(seed == null ? (Date.now() ^ parseInt(hashStr(topicId), 36)) : seed);
    var drill = isDrillOnly(topicId) || !GEN[topicId];
    var qs = [], seen = {}, guard = 0;
    while (qs.length < count && guard < count * 60) {
      guard++;
      var i = qs.length, q;
      if (drill || i >= count - 2) q = formulaDrillQ(g, found, i + guard);
      else q = GEN[topicId](g, i + guard);
      if (!q) continue;
      /* Prefer unique question text; small pattern spaces (e.g.
         shape sides) may repeat a question rather than return a
         short session. */
      if (seen[q.q] && guard < count * 20) continue;
      seen[q.q] = 1; qs.push(q);
    }
    return qs;
  }

  /* ---------- Interactive classes (2026-12-21, hadhvik: "Maths
     classes must be interactive") ----------
     Every one of the 72 topics gets hands-on interaction, not just
     reading/watching:
       1. A concept explorer on the topic page — sliders plus big
          − / + stepper buttons (drag or tap) that change the SVG
          visual and the worked readout instantly. Explorers are
          reusable schematic templates mapped by concept kind (the
          UI says so plainly); each topic seeds its own starting
          numbers from its id, so no two topics open identically.
       2. Try-it-yourself checks inside the animated lesson — the
          player pauses at two check steps, the learner taps an
          answer, gets instant right/wrong feedback with a hint,
          then continues. Wrong checks land in the Mistake Notebook.
       3. Guided step-by-step practice — enter each step of the
          working, checked individually, with a hint button; a step
          missed twice is saved to the Mistake Notebook.
     All pure code/SVG, offline, lazy-loaded with this file, no AI,
     no handwriting. Progress keys/ids/content are unchanged. */
  var explorer = null; /* {topicId, kind, vals:{a,b,c,d}} */
  var guided = null;   /* {topicId, title, problem, steps, i, attempts, hintShown, feedback, done, collected} */

  function explorerKindFor(found) {
    var id = found.topic.id;
    var byId = {
      'c1-counting': 'numberline', 'c1-addition': 'barsum', 'c1-subtraction': 'barsum',
      'c1-shapes': 'polygon', 'c1-length': 'measure', 'c1-time-money': 'clock',
      'c2-place-value': 'placevalue', 'c2-addition-carry': 'placevalue',
      'c2-subtraction-borrow': 'placevalue', 'c2-multiplication-intro': 'array',
      'c2-fractions-half-quarter': 'fraction', 'c2-patterns': 'sequence',
      'c3-four-digit': 'placevalue', 'c3-multiplication': 'array',
      'c3-division-intro': 'array', 'c3-fractions': 'fraction',
      'c3-geometry-symmetry': 'polygon', 'c3-weight-capacity': 'measure',
      'c4-large-numbers': 'placevalue', 'c4-factors-multiples': 'hcf',
      'c4-equivalent-fractions': 'fraction', 'c4-decimals-intro': 'decimal',
      'c4-perimeter-area': 'rectangle', 'c4-data-pictograph': 'barsmean',
      'c5-fractions-operations': 'fraction', 'c5-decimals': 'decimal',
      'c5-percentage-intro': 'percent', 'c5-area-perimeter': 'rectangle',
      'c5-volume-intro': 'volume', 'c5-averages': 'barsmean',
      'c6-integers': 'numberline', 'c6-hcf-lcm': 'hcf', 'c6-ratio-proportion': 'ratio',
      'c6-algebra-variables': 'substitute', 'c6-angles-triangles': 'angle',
      'c6-data-bar-graph': 'barsmean',
      'c7-rational-numbers': 'fraction', 'c7-percentage-profit-loss': 'percent',
      'c7-simple-interest': 'interest', 'c7-algebraic-expressions': 'substitute',
      'c7-triangle-pythagoras': 'trianglelegs', 'c7-probability-intro': 'probability',
      'c8-squares-cubes-roots': 'power', 'c8-exponents': 'power',
      'c8-linear-equations': 'balance', 'c8-quadrilaterals': 'polygon',
      'c8-mensuration-surface-volume': 'volume', 'c8-direct-inverse-proportion': 'ratio',
      'c9-polynomials': 'parabola', 'c9-coordinate-geometry': 'point',
      'c9-linear-equations-two-variables': 'graphline', 'c9-triangles-congruence': 'angle',
      'c9-circles': 'circle', 'c9-surface-area-volume-heron': 'trianglelegs',
      'c10-real-numbers-hcf': 'hcf', 'c10-quadratic-equations': 'parabola',
      'c10-arithmetic-progressions': 'sequence', 'c10-trigonometry-intro': 'angle',
      'c10-coordinate-geometry-distance-section': 'point', 'c10-probability': 'probability',
      'c11-sets': 'sets', 'c11-trigonometric-functions': 'angle',
      'c11-permutations-combinations': 'choose', 'c11-binomial-theorem': 'choose',
      'c11-limits-derivatives-intro': 'tangent', 'c11-statistics-mean-variance': 'barsmean',
      'c12-matrices-determinants': 'matrix', 'c12-continuity-differentiability': 'graphline',
      'c12-applications-derivatives': 'tangent', 'c12-integrals': 'integral',
      'c12-differential-equations': 'graphline', 'c12-probability-bayes': 'probability'
    };
    if (byId[id]) return byId[id];
    var vt = found.topic.visual && found.topic.visual.type;
    return { numberline: 'numberline', fraction: 'fraction', shapes: 'polygon',
      bars: 'barsmean', pie: 'probability', triangle: 'angle', graph: 'graphline',
      placevalue: 'placevalue', balance: 'balance', grid: 'array', clock: 'clock' }[vt] || 'array';
  }

  /* Control definitions per explorer kind: [key, label, min, max, step] */
  var EXPLORER_CONTROLS = {
    fraction: [['a', 'Numerator (shaded parts)', 0, 12, 1], ['b', 'Denominator (equal parts)', 1, 12, 1]],
    numberline: [['a', 'Start at', -10, 10, 1], ['b', 'Jump (right + / left −)', -10, 10, 1]],
    barsum: [['a', 'First group', 0, 20, 1], ['b', 'Second group', 0, 20, 1]],
    percent: [['a', 'Percent (%)', 0, 100, 5], ['b', 'Whole amount (₹)', 20, 500, 20]],
    interest: [['a', 'Principal (₹)', 500, 10000, 500], ['b', 'Rate (% per year)', 1, 15, 1], ['c', 'Years', 1, 10, 1]],
    ratio: [['a', 'First part', 1, 10, 1], ['b', 'Second part', 1, 10, 1], ['c', 'Total to share (₹)', 30, 600, 30]],
    probability: [['a', 'Favourable outcomes', 0, 20, 1], ['b', 'Other outcomes', 0, 20, 1]],
    angle: [['a', 'Angle (degrees)', 0, 180, 5]],
    trianglelegs: [['a', 'Base leg', 1, 12, 1], ['b', 'Height leg', 1, 12, 1]],
    circle: [['a', 'Radius', 1, 14, 1]],
    polygon: [['a', 'Number of sides', 3, 12, 1]],
    rectangle: [['a', 'Length', 1, 20, 1], ['b', 'Breadth', 1, 20, 1]],
    volume: [['a', 'Length', 1, 12, 1], ['b', 'Breadth', 1, 12, 1], ['c', 'Height', 1, 12, 1]],
    placevalue: [['a', 'Thousands digit', 0, 9, 1], ['b', 'Hundreds digit', 0, 9, 1], ['c', 'Tens digit', 0, 9, 1], ['d', 'Ones digit', 0, 9, 1]],
    array: [['a', 'Rows', 1, 12, 1], ['b', 'In each row', 1, 12, 1]],
    sequence: [['a', 'First term', 0, 30, 1], ['b', 'Step (difference)', 1, 12, 1], ['c', 'Which term (n)', 1, 15, 1]],
    decimal: [['a', 'Tenths (0.1 steps)', 0, 50, 1]],
    clock: [['a', 'Hour', 1, 12, 1], ['b', 'Minutes', 0, 55, 5]],
    measure: [['a', 'Kilograms / litres', 0, 10, 1], ['b', 'Extra grams / ml', 0, 900, 100]],
    hcf: [['a', 'First number', 2, 36, 1], ['b', 'Second number', 2, 36, 1]],
    barsmean: [['a', 'First value', 0, 50, 1], ['b', 'Second value', 0, 50, 1], ['c', 'Third value', 0, 50, 1]],
    substitute: [['a', 'Value of x', 0, 12, 1], ['b', 'Multiplier of x', 1, 9, 1], ['c', 'Constant added', 0, 20, 1]],
    balance: [['a', 'Multiplier of x', 1, 9, 1], ['b', 'Added to ax', 0, 20, 1], ['c', 'Right side total', 5, 80, 1]],
    graphline: [['a', 'Slope (m)', -3, 3, 1], ['b', 'Intercept (c)', -5, 5, 1]],
    parabola: [['a', 'Coefficient a (shape)', -3, 3, 1], ['b', 'Shift right (h)', -4, 4, 1]],
    point: [['a', 'x coordinate', -6, 6, 1], ['b', 'y coordinate', -6, 6, 1]],
    power: [['a', 'Base', 2, 12, 1], ['b', 'Exponent', 0, 5, 1]],
    choose: [['a', 'Items (n)', 2, 12, 1], ['b', 'Choose (r)', 0, 12, 1]],
    sets: [['a', 'In set A only', 0, 20, 1], ['b', 'In both A and B', 0, 20, 1], ['c', 'In set B only', 0, 20, 1]],
    tangent: [['a', 'Point x on y = x²', -4, 4, 1]],
    integral: [['a', 'Width (to x =)', 1, 6, 1], ['b', 'Height of line', 1, 8, 1]],
    matrix: [['a', 'Top-left (a)', -5, 9, 1], ['b', 'Top-right (b)', -5, 9, 1], ['c', 'Bottom-left (c)', -5, 9, 1], ['d', 'Bottom-right (d)', -5, 9, 1]]
  };
  var EXPLORER_TITLES = {
    fraction: 'Fraction bar explorer', numberline: 'Number-line jump explorer',
    barsum: 'Joining-groups explorer', percent: 'Percentage bar explorer',
    interest: 'Simple-interest explorer', ratio: 'Ratio mixer explorer',
    probability: 'Probability explorer', angle: 'Angle sweep explorer',
    trianglelegs: 'Right-triangle explorer', circle: 'Circle explorer',
    polygon: 'Shape explorer', rectangle: 'Rectangle explorer',
    volume: 'Box volume explorer', placevalue: 'Place-value blocks explorer',
    array: 'Array explorer', sequence: 'Pattern / sequence explorer',
    decimal: 'Decimal number-line explorer', clock: 'Clock explorer',
    measure: 'Measurement explorer', hcf: 'HCF & LCM explorer',
    barsmean: 'Bar chart & average explorer', substitute: 'Substitute-x explorer',
    balance: 'Balance equation explorer', graphline: 'Graph explorer (y = mx + c)',
    parabola: 'Parabola explorer', point: 'Coordinate point explorer',
    power: 'Powers explorer', choose: 'Choosing explorer (nCr)',
    sets: 'Venn diagram explorer', tangent: 'Slope explorer (derivative)',
    integral: 'Area-under-graph explorer (integral)', matrix: 'Determinant explorer'
  };

  function explorerInit(found) {
    var kind = explorerKindFor(found);
    var ctrls = EXPLORER_CONTROLS[kind] || EXPLORER_CONTROLS.array;
    /* Deterministic per-topic starting numbers from the topic id. */
    var g = makeGen(parseInt(hashStr(found.topic.id), 36) || 7);
    var vals = {};
    ctrls.forEach(function (c) {
      var span = Math.floor((c[3] - c[2]) / c[4]);
      vals[c[0]] = c[2] + g.ri(0, span) * c[4];
    });
    /* Keep starting values sensible, not edge cases. */
    if (kind === 'fraction') { vals.b = Math.max(2, vals.b); vals.a = Math.min(vals.a, vals.b); }
    if (kind === 'probability' && vals.a + vals.b === 0) vals.a = 3;
    if (kind === 'parabola' && vals.a === 0) vals.a = 1;
    if (kind === 'choose') vals.b = Math.min(vals.b, vals.a);
    if (kind === 'placevalue' && vals.a === 0) vals.a = 1 + (g.ri(0, 8));
    explorer = { topicId: found.topic.id, kind: kind, vals: vals };
    return explorer;
  }
  function explorerFor(found) {
    if (!explorer || explorer.topicId !== found.topic.id) explorerInit(found);
    return explorer;
  }
  function exClamp(kind, key, value) {
    var ctrls = EXPLORER_CONTROLS[kind] || [];
    for (var i = 0; i < ctrls.length; i++) {
      if (ctrls[i][0] !== key) continue;
      var v = Math.round(value / ctrls[i][4]) * ctrls[i][4];
      return Math.max(ctrls[i][2], Math.min(ctrls[i][3], v));
    }
    return value;
  }

  /* Explorer visuals: schematic SVG per concept kind, redrawn from
     the live slider values. Readouts are computed exactly. */
  function explorerScene(kind, v) {
    var s = '', i;
    function bar(x, y, w, h, gi) {
      return '<rect x="' + x + '" y="' + y + '" width="' + Math.max(0, w) + '" height="' + h + '" rx="8" fill="url(#mg' + gi + ')"/>';
    }
    switch (kind) {
      case 'fraction': {
        var den = Math.max(1, v.b), num = Math.min(v.a, den), bw = 272 / den;
        for (i = 0; i < den; i++)
          s += '<rect x="' + (24 + i * bw).toFixed(1) + '" y="48" width="' + Math.max(4, bw - 4).toFixed(1) +
            '" height="72" rx="8" fill="' + (i < num ? 'url(#mg0)' : 'none') + '" stroke="' + C[0] + '" stroke-width="2.5"/>';
        s += pill(160, 152, num + ' out of ' + den + ' equal parts', C[0]);
        break;
      }
      case 'numberline': case 'decimal': {
        var start = kind === 'decimal' ? 0 : v.a, jump = kind === 'decimal' ? v.a / 10 : v.b;
        var lo = kind === 'decimal' ? 0 : -10, hi = kind === 'decimal' ? 5 : 10;
        var X = function (n) { return 28 + (n - lo) / (hi - lo) * 264; };
        s = '<line x1="24" y1="105" x2="296" y2="105" stroke="' + C[0] + '" stroke-width="3.5" stroke-linecap="round"/>';
        for (i = lo; i <= hi; i += (kind === 'decimal' ? 1 : 2))
          s += '<line x1="' + X(i) + '" y1="96" x2="' + X(i) + '" y2="114" stroke="' + C[0] + '" stroke-width="2.5"/>' + txt(X(i), 138, String(i), 12);
        var end = start + jump;
        s += '<path d="M' + X(start) + ' 88 Q ' + ((X(start) + X(end)) / 2) + ' 40 ' + X(end) + ' 88" fill="none" stroke="' + C[1] + '" stroke-width="3" stroke-dasharray="1 7" stroke-linecap="round"/>';
        s += '<circle cx="' + X(start) + '" cy="105" r="10" fill="url(#mg2)"/>' + txt(X(start), 110, fmt(start), 11, '#fff', 'middle', '800');
        s += '<circle cx="' + X(end) + '" cy="105" r="12" fill="url(#mg1)"/>' + txt(X(end), 110, fmt(end), 11, '#fff', 'middle', '800');
        s += pill(160, 168, kind === 'decimal' ? 'point at ' + fmt(end) : fmt(start) + ' jump ' + fmt(jump) + ' → ' + fmt(end), C[1]);
        break;
      }
      case 'percent': case 'probability': case 'ratio': {
        var frac, label;
        if (kind === 'percent') { frac = v.a / 100; label = v.a + '% of ₹' + v.b + ' = ₹' + fmt(v.a * v.b / 100); }
        else if (kind === 'probability') {
          var tot = Math.max(1, v.a + v.b); frac = v.a / tot;
          label = 'P = ' + v.a + '/' + tot + ' = ' + fracStr(v.a, tot) + ' ≈ ' + Math.round(frac * 100) + '%';
        } else {
          var parts = v.a + v.b; frac = v.a / parts;
          label = v.a + ' : ' + v.b + ' of ₹' + v.c + ' → ₹' + fmt(v.c * v.a / parts) + ' and ₹' + fmt(v.c * v.b / parts);
        }
        s = '<rect x="24" y="58" width="272" height="56" rx="14" fill="none" stroke="' + C[0] + '" stroke-width="2.5"/>' +
          bar(24, 58, 272 * Math.max(0, Math.min(1, frac)), 56, 0) +
          txt(160, 94, Math.round(frac * 100) + '%', 20, frac > 0.18 ? '#fff' : C[0], 'middle', '800') +
          pill(160, 152, label, C[0]);
        break;
      }
      case 'angle': case 'trianglelegs': {
        if (kind === 'angle') {
          var rad = v.a * Math.PI / 180, ex = 56 + 210 * Math.cos(rad), ey = 150 - 210 * Math.sin(rad);
          var kindName = v.a === 0 ? 'zero angle' : v.a < 90 ? 'acute' : v.a === 90 ? 'right angle' : v.a < 180 ? 'obtuse' : 'straight angle';
          s = '<line x1="56" y1="150" x2="296" y2="150" stroke="' + C[0] + '" stroke-width="4.5" stroke-linecap="round"/>' +
            '<line x1="56" y1="150" x2="' + ex.toFixed(0) + '" y2="' + Math.max(16, ey).toFixed(0) + '" stroke="' + C[1] + '" stroke-width="4.5" stroke-linecap="round"/>' +
            '<path d="M126 150 A70 70 0 0 0 ' + (56 + 70 * Math.cos(rad)).toFixed(0) + ' ' + (150 - 70 * Math.sin(rad)).toFixed(0) + '" fill="none" stroke="' + C[2] + '" stroke-width="3.5"/>' +
            pill(190, 96, v.a + '° · ' + kindName, C[2]);
        } else {
          var hyp = Math.sqrt(v.a * v.a + v.b * v.b);
          var bw2 = 30 + v.a * 16, bh2 = 20 + v.b * 9;
          s = '<path d="M56 150 L' + (56 + bw2) + ' 150 L56 ' + (150 - bh2) + ' Z" fill="url(#mg2)" opacity="0.35"/>' +
            '<path d="M56 150 L' + (56 + bw2) + ' 150 L56 ' + (150 - bh2) + ' Z" fill="none" stroke="' + C[2] + '" stroke-width="4" stroke-linejoin="round"/>' +
            pill(56 + bw2 / 2, 172, 'base ' + v.a, C[2]) + pill(36, 150 - bh2 / 2, '' + v.b, C[0]) +
            txt(120 + bw2 / 3, 150 - bh2 / 2, 'hyp ≈ ' + fmt(Math.round(hyp * 100) / 100), 15, C[1], 'middle', '800');
        }
        break;
      }
      case 'circle': {
        var r = 12 + v.a * 4;
        s = '<circle cx="130" cy="92" r="' + r + '" fill="url(#mg2)" opacity="0.3"/>' +
          '<circle cx="130" cy="92" r="' + r + '" fill="none" stroke="' + C[2] + '" stroke-width="4"/>' +
          '<line x1="130" y1="92" x2="' + (130 + r) + '" y2="92" stroke="' + C[1] + '" stroke-width="3.5"/>' +
          txt(130 + r / 2, 82, 'r = ' + v.a, 14, C[1], 'middle', '800') +
          txt(248, 70, 'C ≈ ' + fmt(Math.round(2 * Math.PI * v.a * 10) / 10), 15, C[0], 'middle', '800') +
          txt(248, 98, 'A ≈ ' + fmt(Math.round(Math.PI * v.a * v.a * 10) / 10), 15, C[0], 'middle', '800');
        break;
      }
      case 'polygon': {
        var pts = [];
        for (i = 0; i < v.a; i++) {
          var an = -Math.PI / 2 + i * 2 * Math.PI / v.a;
          pts.push((160 + 62 * Math.cos(an)).toFixed(0) + ',' + (88 + 62 * Math.sin(an)).toFixed(0));
        }
        s = '<polygon points="' + pts.join(' ') + '" fill="url(#mg0)" opacity="0.85" stroke="' + C[0] + '" stroke-width="3" stroke-linejoin="round"/>' +
          pill(160, 172, v.a + ' sides · angle sum ' + ((v.a - 2) * 180) + '°', C[0]);
        break;
      }
      case 'rectangle': case 'volume': {
        var rw = 40 + v.a * 11, rh = 26 + v.b * 6;
        s = '<rect x="' + (160 - rw / 2) + '" y="' + (92 - rh / 2) + '" width="' + rw + '" height="' + rh + '" rx="8" fill="url(#mg1)" opacity="0.85"/>' +
          txt(160, 98, v.a + ' × ' + v.b, 17, '#fff', 'middle', '800');
        if (kind === 'volume')
          s += '<path d="M' + (160 + rw / 2) + ' ' + (92 - rh / 2) + ' l26 -18 v' + rh + ' l-26 18 Z" fill="url(#mg2)" opacity="0.7"/>' +
            pill(160, 172, 'volume = ' + v.a + '×' + v.b + '×' + v.c + ' = ' + (v.a * v.b * v.c), C[2]);
        else
          s += pill(160, 172, 'area ' + (v.a * v.b) + ' · perimeter ' + (2 * (v.a + v.b)), C[1]);
        break;
      }
      case 'placevalue': {
        var digits = [v.a, v.b, v.c, v.d], heads = ['Thousands', 'Hundreds', 'Tens', 'Ones'];
        var num = v.a * 1000 + v.b * 100 + v.c * 10 + v.d;
        s = txt(160, 28, num.toLocaleString('en-IN') + ' = ' + (v.a * 1000) + ' + ' + (v.b * 100) + ' + ' + (v.c * 10) + ' + ' + v.d, 15, C[1], 'middle', '800');
        for (i = 0; i < 4; i++)
          s += '<rect x="' + (16 + i * 74) + '" y="44" width="66" height="80" rx="14" fill="url(#mg' + (i % 5) + ')"/>' +
            txt(49 + i * 74, 98, String(digits[i]), 36, '#fff', 'middle', '800') +
            txt(49 + i * 74, 148, heads[i], 11.5, 'currentColor', 'middle', '700');
        break;
      }
      case 'array': case 'choose': case 'matrix': case 'power': {
        if (kind === 'array') {
          var cell = Math.min(34, 250 / v.b, 118 / v.a);
          for (var ry = 0; ry < v.a; ry++) for (var rx = 0; rx < v.b; rx++)
            s += '<rect x="' + (160 - v.b * cell / 2 + rx * cell + 2).toFixed(0) + '" y="' + (24 + ry * cell + 2).toFixed(0) +
              '" width="' + (cell - 4).toFixed(0) + '" height="' + (cell - 4).toFixed(0) + '" rx="5" fill="url(#mg' + ((rx + ry) % 5) + ')"/>';
          s += pill(160, 168, v.a + ' rows × ' + v.b + ' = ' + (v.a * v.b), C[0]);
        } else if (kind === 'choose') {
          var rr = Math.min(v.b, v.a);
          s = txt(160, 78, v.a + 'C' + rr, 40, C[0], 'middle', '800') +
            pill(160, 128, '= ' + choose(v.a, rr) + ' ways to choose ' + rr + ' from ' + v.a, C[1]);
        } else if (kind === 'matrix') {
          s = txt(160, 62, '| ' + v.a + '  ' + v.b + ' |', 26, C[2], 'middle', '800') +
            txt(160, 102, '| ' + v.c + '  ' + v.d + ' |', 26, C[2], 'middle', '800') +
            pill(160, 148, 'det = ' + v.a + '×' + v.d + ' − ' + v.b + '×' + v.c + ' = ' + (v.a * v.d - v.b * v.c), C[1]);
        } else {
          s = txt(160, 82, v.a + '^' + v.b + ' = ' + Math.pow(v.a, v.b), 30, C[0], 'middle', '800') +
            pill(160, 132, v.b === 0 ? 'anything^0 = 1' : v.a + ' multiplied by itself ' + v.b + ' time' + (v.b === 1 ? '' : 's'), C[1]);
        }
        break;
      }
      case 'barsum': case 'barsmean': case 'hcf': {
        var vals = kind === 'barsmean' ? [v.a, v.b, v.c] : [v.a, v.b];
        var max = Math.max.apply(null, vals.concat([1]));
        vals.forEach(function (val, bi) {
          var bh3 = 12 + val / max * 96;
          s += bar(52 + bi * 84, 140 - bh3, 56, bh3, bi % 5) + txt(80 + bi * 84, 130 - bh3, String(val), 15, C[bi % C.length], 'middle', '800');
        });
        s += '<line x1="24" y1="140" x2="300" y2="140" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>';
        if (kind === 'barsum') s += pill(160, 168, v.a + ' + ' + v.b + ' = ' + (v.a + v.b) + ' · difference ' + Math.abs(v.a - v.b), C[0]);
        else if (kind === 'barsmean') {
          var mean = (v.a + v.b + v.c) / 3;
          s += pill(160, 168, 'total ' + (v.a + v.b + v.c) + ' · average ' + fmt(Math.round(mean * 100) / 100), C[0]);
        } else s += pill(160, 168, 'HCF ' + gcd(v.a, v.b) + ' · LCM ' + lcm(v.a, v.b), C[0]);
        break;
      }
      case 'sequence': {
        var terms = [];
        for (i = 0; i < 5; i++) terms.push(v.a + i * v.b);
        s = terms.map(function (t, ti) {
          return '<circle cx="' + (44 + ti * 58) + '" cy="82" r="24" fill="url(#mg' + (ti % 5) + ')"/>' +
            txt(44 + ti * 58, 88, String(t), 15, '#fff', 'middle', '800');
        }).join('') + pill(160, 150, 'term ' + v.c + ' = ' + v.a + ' + ' + (v.c - 1) + '×' + v.b + ' = ' + (v.a + (v.c - 1) * v.b), C[1]);
        break;
      }
      case 'clock': {
        var hr = (v.a % 12) + v.b / 60, ha = hr * Math.PI / 6, ma = v.b / 60 * 2 * Math.PI;
        s = '<circle cx="160" cy="92" r="68" fill="none" stroke="' + C[2] + '" stroke-width="5"/>';
        for (i = 0; i < 12; i++) {
          var ca = i * Math.PI / 6;
          s += txt(160 + 52 * Math.sin(ca), 98 - 52 * Math.cos(ca), String(i === 0 ? 12 : i), 13, 'currentColor', 'middle', i % 3 === 0 ? '800' : '');
        }
        s += '<line x1="160" y1="92" x2="' + (160 + 36 * Math.sin(ha)).toFixed(0) + '" y2="' + (92 - 36 * Math.cos(ha)).toFixed(0) + '" stroke="' + C[1] + '" stroke-width="6" stroke-linecap="round"/>' +
          '<line x1="160" y1="92" x2="' + (160 + 54 * Math.sin(ma)).toFixed(0) + '" y2="' + (92 - 54 * Math.cos(ma)).toFixed(0) + '" stroke="' + C[0] + '" stroke-width="4" stroke-linecap="round"/>' +
          '<circle cx="160" cy="92" r="6" fill="url(#mg1)"/>' +
          pill(160, 180, v.a + ':' + (v.b < 10 ? '0' : '') + v.b, C[2]);
        break;
      }
      case 'measure': {
        var total = v.a * 1000 + v.b;
        s = bar(24, 62, 272 * Math.min(1, total / 10900), 48, 0) +
          '<rect x="24" y="62" width="272" height="48" rx="12" fill="none" stroke="' + C[0] + '" stroke-width="2.5"/>' +
          pill(160, 148, v.a + ' kg/L + ' + v.b + ' g/ml = ' + total.toLocaleString('en-IN') + ' g/ml', C[0]);
        break;
      }
      case 'substitute': case 'balance': {
        if (kind === 'substitute')
          s = txt(160, 74, v.b + 'x + ' + v.c, 30, C[2], 'middle', '800') +
            pill(160, 128, 'x = ' + v.a + ' → ' + v.b + '×' + v.a + ' + ' + v.c + ' = ' + (v.b * v.a + v.c), C[1]);
        else {
          var xv = (v.c - v.b) / v.a;
          s = '<line x1="160" y1="30" x2="160" y2="128" stroke="currentColor" stroke-width="5" stroke-linecap="round"/>' +
            '<line x1="44" y1="48" x2="276" y2="48" stroke="' + C[0] + '" stroke-width="5" stroke-linecap="round"/>' +
            '<path d="M14 92 Q44 118 74 92 Z" fill="url(#mg1)"/><path d="M246 92 Q276 118 306 92 Z" fill="url(#mg2)"/>' +
            txt(44, 86, v.a + 'x+' + v.b, 15, C[1], 'middle', '800') + txt(276, 86, String(v.c), 15, C[2], 'middle', '800') +
            pill(160, 158, 'x = (' + v.c + ' − ' + v.b + ') ÷ ' + v.a + ' = ' + fmt(Math.round(xv * 100) / 100), C[0]);
        }
        break;
      }
      case 'interest': {
        var si = v.a * v.b * v.c / 100;
        s = bar(24, 52, 272 * Math.min(1, v.a / 10000), 34, 2) + txt(24, 44, 'Principal ₹' + v.a.toLocaleString('en-IN'), 13, C[2], 'start', '700') +
          bar(24, 108, 272 * Math.min(1, si / 10000), 34, 1) + txt(24, 100, 'Interest ₹' + fmt(si), 13, C[1], 'start', '700') +
          pill(160, 170, 'SI = P×R×T÷100 · amount ₹' + fmt(v.a + si), C[0]);
        break;
      }
      case 'graphline': case 'parabola': case 'point': case 'tangent': case 'integral': {
        var GX = function (x) { return 160 + x * 34; }, GY = function (y) { return 96 - y * 15; };
        s = '<line x1="28" y1="96" x2="300" y2="96" stroke="currentColor" stroke-width="2" opacity="0.6"/>' +
          '<line x1="160" y1="14" x2="160" y2="168" stroke="currentColor" stroke-width="2" opacity="0.6"/>';
        var pts2 = [];
        for (var gx = -4; gx <= 4; gx += 0.25) {
          var gy;
          if (kind === 'graphline') gy = v.a * gx + v.b;
          else if (kind === 'parabola') gy = (v.a || 1) * (gx - v.b) * (gx - v.b) / 2 - 2;
          else if (kind === 'tangent') gy = gx * gx / 3;
          else if (kind === 'integral') gy = v.b * gx / Math.max(1, v.a);
          else gy = null;
          if (gy != null && gy >= -5 && gy <= 5.4) pts2.push(GX(gx).toFixed(0) + ',' + GY(gy).toFixed(0));
        }
        if (pts2.length > 1)
          s += '<polyline points="' + pts2.join(' ') + '" fill="none" stroke="' + C[1] + '" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>';
        if (kind === 'graphline') s += pill(160, 182, 'y = ' + v.a + 'x + ' + v.b + ' · slope ' + v.a + ', crosses y at ' + v.b, C[1]);
        else if (kind === 'parabola') s += pill(160, 182, 'y = ' + (v.a || 1) + '(x − ' + v.b + ')² · vertex at x = ' + v.b, C[1]);
        else if (kind === 'point') {
          var quad = v.a > 0 && v.b > 0 ? 'Quadrant I' : v.a < 0 && v.b > 0 ? 'Quadrant II' :
            v.a < 0 && v.b < 0 ? 'Quadrant III' : v.a > 0 && v.b < 0 ? 'Quadrant IV' : 'on an axis';
          s += '<circle cx="' + GX(v.a) + '" cy="' + GY(v.b * 0.55) + '" r="10" fill="url(#mg1)"/>' +
            pill(160, 182, '(' + v.a + ', ' + v.b + ') · ' + quad + ' · distance from origin ≈ ' +
              fmt(Math.round(Math.sqrt(v.a * v.a + v.b * v.b) * 100) / 100), C[1]);
        } else if (kind === 'tangent') {
          var slope = 2 * v.a / 3;
          s += '<circle cx="' + GX(v.a) + '" cy="' + GY(v.a * v.a / 3) + '" r="9" fill="url(#mg0)"/>' +
            '<line x1="' + GX(v.a - 1.6) + '" y1="' + GY(v.a * v.a / 3 - slope * 1.6) + '" x2="' + GX(v.a + 1.6) +
            '" y2="' + GY(v.a * v.a / 3 + slope * 1.6) + '" stroke="' + C[0] + '" stroke-width="3.5" stroke-linecap="round"/>' +
            pill(160, 182, 'slope at x = ' + v.a + ' is ≈ ' + fmt(Math.round(slope * 100) / 100) + ' (steeper = faster change)', C[0]);
        } else {
          s += '<path d="M' + GX(0) + ' ' + GY(0) + ' L' + GX(v.a * 0.62) + ' ' + GY(0) + ' L' + GX(v.a * 0.62) + ' ' +
            GY(v.b) + ' Z" fill="url(#mg0)" opacity="0.45"/>' +
            pill(160, 182, 'area under line to x = ' + v.a + ' ≈ ½×' + v.a + '×' + v.b + ' = ' + fmt(v.a * v.b / 2), C[0]);
        }
        break;
      }
      case 'sets': {
        s = '<circle cx="122" cy="88" r="58" fill="url(#mg2)" opacity="0.4"/>' +
          '<circle cx="198" cy="88" r="58" fill="url(#mg1)" opacity="0.4"/>' +
          txt(92, 94, String(v.a), 20, C[2], 'middle', '800') +
          txt(160, 94, String(v.b), 20, C[0], 'middle', '800') +
          txt(228, 94, String(v.c), 20, C[1], 'middle', '800') +
          txt(92, 42, 'A', 15, C[2], 'middle', '800') + txt(228, 42, 'B', 15, C[1], 'middle', '800') +
          pill(160, 170, '|A ∪ B| = ' + (v.a + v.b + v.c) + ' · |A ∩ B| = ' + v.b, C[0]);
        break;
      }
      default:
        s = pill(160, 96, 'Move the sliders', C[0]);
    }
    return svgWrap(s, EXPLORER_TITLES[kind] || 'interactive explorer');
  }
  function explorerReadout(kind, v) {
    switch (kind) {
      case 'fraction': return v.a + '/' + v.b + (v.a <= v.b ? ' = ' + fracStr(v.a, v.b) : ' (more than one whole!)') +
        ' ≈ ' + fmt(Math.round(v.a / v.b * 100) / 100) + ' — drag the numerator and denominator and watch the bar.';
      case 'angle': return 'sin ' + v.a + '° ≈ ' + fmt(Math.round(Math.sin(v.a * Math.PI / 180) * 1000) / 1000) +
        ' · cos ' + v.a + '° ≈ ' + fmt(Math.round(Math.cos(v.a * Math.PI / 180) * 1000) / 1000) +
        ' · complement ' + (90 - v.a) + '° · supplement ' + (180 - v.a) + '°.';
      case 'polygon': return 'Each interior angle of a regular ' + v.a + '-gon = ' + ((v.a - 2) * 180) + '° ÷ ' + v.a +
        ' = ' + fmt(Math.round((v.a - 2) * 180 / v.a * 10) / 10) + '°.';
      case 'choose': return v.a + 'C' + Math.min(v.b, v.a) + ' = ' + v.a + '! ÷ (' + Math.min(v.b, v.a) + '! × ' +
        (v.a - Math.min(v.b, v.a)) + '!) = ' + choose(v.a, Math.min(v.b, v.a)) + '.';
      case 'decimal': return fmt(v.a / 10) + ' = ' + fracStr(v.a, 10) + ' — ' + v.a + ' tenths.';
      default: return 'Move a slider or tap − / + and watch the picture and numbers change together.';
    }
  }
  function explorerLiveHtml(found) {
    var ex = explorerFor(found);
    return '<div class="maths-visual">' + explorerScene(ex.kind, ex.vals) + '</div>' +
      '<div class="maths-explorer-readout" aria-live="polite">' + esc(explorerReadout(ex.kind, ex.vals)) + '</div>';
  }
  function toolLinkFor(found) {
    var id = found.topic.id, kind = explorerKindFor(found);
    if (kind === 'placevalue' || id === 'c1-addition' || id === 'c1-subtraction' || kind === 'decimal')
      return { tool: 'abacus', label: 'Try it on the abacus' };
    if (id.indexOf('multiplication') !== -1 || id === 'c2-patterns' || id === 'c4-factors-multiples')
      return { tool: 'tables', label: 'Open the tables explorer' };
    if (kind === 'array') return { tool: 'finger', label: 'Try finger calculations' };
    return null;
  }
  function explorerHtml(found) {
    var ex = explorerFor(found);
    var ctrls = EXPLORER_CONTROLS[ex.kind] || [];
    var h = '<div class="micro-label">Try it yourself — interactive explorer</div>' +
      '<div class="maths-explorer" data-explorer-kind="' + esc(ex.kind) + '">' +
      '<div class="maths-explorer-title">' + esc(EXPLORER_TITLES[ex.kind] || 'Explorer') + '</div>' +
      '<div id="maths-explorer-live">' + explorerLiveHtml(found) + '</div>';
    ctrls.forEach(function (c) {
      h += '<div class="maths-ctrl-row"><label for="maths-exp-' + c[0] + '">' + esc(c[1]) +
        ': <b id="maths-exp-val-' + c[0] + '">' + ex.vals[c[0]] + '</b></label>' +
        '<div class="maths-ctrl-inputs">' +
        '<button class="maths-stepper" onclick="mathsExplorerStep(\'' + c[0] + '\',-1)" aria-label="Decrease ' + esc(c[1]) + '">−</button>' +
        '<input type="range" id="maths-exp-' + c[0] + '" min="' + c[2] + '" max="' + c[3] + '" step="' + c[4] +
        '" value="' + ex.vals[c[0]] + '" oninput="mathsExplorerSet(\'' + c[0] + '\',this.value)" aria-label="' + esc(c[1]) + '">' +
        '<button class="maths-stepper" onclick="mathsExplorerStep(\'' + c[0] + '\',1)" aria-label="Increase ' + esc(c[1]) + '">+</button>' +
        '</div></div>';
    });
    var link = toolLinkFor(found);
    h += '<div class="maths-actions"><button class="btn-primary" onclick="mathsStartGuided(\'' + found.topic.id +
      '\')">✏️ Guided practice — step by step</button>' +
      (link ? '<button class="btn-outline" onclick="mathsOpenTool(\'' + link.tool + '\')">' + esc(link.label) + '</button>' : '') +
      '</div>' +
      '<div class="maths-explorer-note">Schematic explorer for this concept kind, with this topic’s own starting numbers — ' +
      'drag the sliders or tap − / +. Works offline; no handwriting or AI.</div></div>';
    return h;
  }
  function refreshExplorer() {
    var found = explorer ? topicById(explorer.topicId) : null;
    if (!found) return;
    var live = document.getElementById('maths-explorer-live');
    if (!live) { render(); return; } /* fake-DOM/tests: full re-render */
    live.innerHTML = explorerLiveHtml(found);
    (EXPLORER_CONTROLS[explorer.kind] || []).forEach(function (c) {
      var valEl = document.getElementById('maths-exp-val-' + c[0]);
      if (valEl) valEl.textContent = String(explorer.vals[c[0]]);
      var slider = document.getElementById('maths-exp-' + c[0]);
      if (slider && Number(slider.value) !== explorer.vals[c[0]]) slider.value = explorer.vals[c[0]];
    });
  }

  /* ---------- Guided step-by-step practice ----------
     One problem per session, built from the topic's concept kind
     with fresh numbers; the learner types each step of the working
     and each step is checked on its own. Hint button per step; a
     step missed twice (or revealed) is saved to the Mistake
     Notebook with the full working as its explanation. */
  function guidedProblem(found, seed) {
    var kind = explorerKindFor(found);
    var g = makeGen(seed == null ? (Date.now() ^ parseInt(hashStr(found.topic.id), 36)) : seed);
    var S = function (prompt, answer, hint) { return { prompt: prompt, answer: answer, hint: hint }; };
    switch (kind) {
      case 'fraction': {
        var den = g.pick([2, 3, 4, 5, 6, 8]), num = g.ri(1, den - 1), whole = den * g.ri(3, 12);
        return { problem: 'Find ' + num + '/' + den + ' of ' + whole + '.', steps: [
          S('Step 1: one part is ' + whole + ' ÷ ' + den + ' = ?', whole / den, 'Divide the whole by the denominator.'),
          S('Step 2: ' + num + ' parts = ' + (whole / den) + ' × ' + num + ' = ?', whole / den * num, 'Multiply one part by the numerator.')] };
      }
      case 'percent': {
        var pct = g.pick([10, 20, 25, 30, 40, 50, 75]), amt = g.pick([200, 400, 500, 800, 1000]);
        return { problem: 'Find ' + pct + '% of ₹' + amt + '.', steps: [
          S('Step 1: 1% of ₹' + amt + ' = ₹' + amt + ' ÷ 100 = ?', amt / 100, 'Percent means out of 100.'),
          S('Step 2: ' + pct + '% = ' + (amt / 100) + ' × ' + pct + ' = ?', amt * pct / 100, 'Multiply 1% by the percent number.')] };
      }
      case 'interest': {
        var P = g.pick([1000, 2000, 5000]), R = g.pick([5, 6, 8, 10]), T = g.ri(2, 4);
        return { problem: 'Simple interest on ₹' + P + ' at ' + R + '% per year for ' + T + ' years.', steps: [
          S('Step 1: one year’s interest = ' + P + ' × ' + R + ' ÷ 100 = ?', P * R / 100, 'SI for 1 year = P × R ÷ 100.'),
          S('Step 2: for ' + T + ' years = ' + (P * R / 100) + ' × ' + T + ' = ?', P * R * T / 100, 'Multiply by the number of years.'),
          S('Step 3: total amount = ' + P + ' + ' + (P * R * T / 100) + ' = ?', P + P * R * T / 100, 'Amount = principal + interest.')] };
      }
      case 'ratio': {
        var a = g.ri(2, 7), b = g.ri(2, 7), unit = g.pick([10, 20, 50]), total = (a + b) * unit;
        return { problem: 'Share ₹' + total + ' in the ratio ' + a + ' : ' + b + '. Find the first share.', steps: [
          S('Step 1: total parts = ' + a + ' + ' + b + ' = ?', a + b, 'Add both sides of the ratio.'),
          S('Step 2: one part = ₹' + total + ' ÷ ' + (a + b) + ' = ?', unit, 'Divide the total by the number of parts.'),
          S('Step 3: first share = ' + a + ' × ₹' + unit + ' = ?', a * unit, 'Multiply one part by the first ratio number.')] };
      }
      case 'balance': case 'substitute': {
        var m = g.ri(2, 9), x = g.ri(3, 14), cst = g.ri(2, 20), tot = m * x + cst;
        return { problem: 'Solve ' + m + 'x + ' + cst + ' = ' + tot + '.', steps: [
          S('Step 1: subtract ' + cst + ' from both sides: ' + m + 'x = ' + tot + ' − ' + cst + ' = ?', tot - cst, 'Undo the + ' + cst + ' first.'),
          S('Step 2: divide by ' + m + ': x = ' + (tot - cst) + ' ÷ ' + m + ' = ?', x, 'Undo the multiplication by ' + m + '.')] };
      }
      case 'rectangle': {
        var l = g.ri(5, 18), br = g.ri(3, 14);
        return { problem: 'A rectangle is ' + l + ' cm by ' + br + ' cm. Find its perimeter, then its area.', steps: [
          S('Step 1: length + breadth = ' + l + ' + ' + br + ' = ?', l + br, 'Perimeter is twice this sum.'),
          S('Step 2: perimeter = 2 × ' + (l + br) + ' = ? cm', 2 * (l + br), 'Double the sum from step 1.'),
          S('Step 3: area = ' + l + ' × ' + br + ' = ? cm²', l * br, 'Area = length × breadth.')] };
      }
      case 'volume': {
        var vl = g.ri(3, 10), vb = g.ri(2, 8), vh = g.ri(2, 7);
        return { problem: 'A box is ' + vl + ' cm × ' + vb + ' cm × ' + vh + ' cm. Find its volume.', steps: [
          S('Step 1: base area = ' + vl + ' × ' + vb + ' = ?', vl * vb, 'Length × breadth first.'),
          S('Step 2: volume = ' + (vl * vb) + ' × ' + vh + ' = ? cm³', vl * vb * vh, 'Multiply the base by the height.')] };
      }
      case 'trianglelegs': {
        var tr = g.pick(TRIPLES);
        return { problem: 'A right triangle has legs ' + tr[0] + ' cm and ' + tr[1] + ' cm. Find the hypotenuse (Pythagoras).', steps: [
          S('Step 1: ' + tr[0] + '² = ?', tr[0] * tr[0], 'Square the first leg.'),
          S('Step 2: ' + tr[1] + '² = ?', tr[1] * tr[1], 'Square the second leg.'),
          S('Step 3: add them: ' + (tr[0] * tr[0]) + ' + ' + (tr[1] * tr[1]) + ' = ?', tr[2] * tr[2], 'Hypotenuse² = sum of the squares.'),
          S('Step 4: hypotenuse = √' + (tr[2] * tr[2]) + ' = ? cm', tr[2], 'Which number squared gives ' + (tr[2] * tr[2]) + '?')] };
      }
      case 'angle': {
        var a1 = g.ri(25, 80), a2 = g.ri(25, 140 - a1);
        return { problem: 'Two angles of a triangle are ' + a1 + '° and ' + a2 + '°. Find the third angle.', steps: [
          S('Step 1: ' + a1 + ' + ' + a2 + ' = ?', a1 + a2, 'Add the two known angles.'),
          S('Step 2: third angle = 180 − ' + (a1 + a2) + ' = ?°', 180 - a1 - a2, 'Angles in a triangle sum to 180°.')] };
      }
      case 'circle': {
        var r = g.ri(3, 14);
        return { problem: 'A circle has radius ' + r + ' cm. Find its circumference (use π ≈ 3.14).', steps: [
          S('Step 1: 2 × radius = 2 × ' + r + ' = ?', 2 * r, 'Circumference = 2πr — start with 2r.'),
          S('Step 2: circumference ≈ ' + (2 * r) + ' × 3.14 = ? cm', Math.round(2 * r * 3.14 * 100) / 100, 'Multiply by π ≈ 3.14.')] };
      }
      case 'polygon': {
        var n = g.ri(5, 10);
        return { problem: 'Find the sum of interior angles of a ' + n + '-sided polygon.', steps: [
          S('Step 1: n − 2 = ' + n + ' − 2 = ?', n - 2, 'The formula is (n − 2) × 180°.'),
          S('Step 2: (' + (n - 2) + ') × 180 = ?°', (n - 2) * 180, 'Multiply by 180.')] };
      }
      case 'placevalue': {
        var t = g.ri(2, 9), o = g.ri(0, 9), hnd = g.ri(1, 9);
        return { problem: 'A number has ' + hnd + ' hundreds, ' + t + ' tens and ' + o + ' ones. Write it in expanded form, step by step.', steps: [
          S('Step 1: ' + hnd + ' hundreds = ' + hnd + ' × 100 = ?', hnd * 100, 'Hundreds are worth 100 each.'),
          S('Step 2: ' + t + ' tens = ' + t + ' × 10 = ?', t * 10, 'Tens are worth 10 each.'),
          S('Step 3: the number = ' + (hnd * 100) + ' + ' + (t * 10) + ' + ' + o + ' = ?', hnd * 100 + t * 10 + o, 'Add hundreds + tens + ones.')] };
      }
      case 'array': {
        var rows = g.ri(3, 9), cols = g.ri(11, 19), tens = Math.floor(cols / 10) * 10, ones = cols % 10;
        return { problem: 'Work out ' + rows + ' × ' + cols + ' by splitting ' + cols + ' into ' + tens + ' + ' + ones + '.', steps: [
          S('Step 1: ' + rows + ' × ' + tens + ' = ?', rows * tens, 'Multiply by the tens part.'),
          S('Step 2: ' + rows + ' × ' + ones + ' = ?', rows * ones, 'Multiply by the ones part.'),
          S('Step 3: add: ' + (rows * tens) + ' + ' + (rows * ones) + ' = ?', rows * cols, 'Add the two partial products.')] };
      }
      case 'sequence': {
        var first = g.ri(2, 20), diff = g.ri(2, 9), nth = g.ri(5, 12);
        return { problem: 'A pattern starts ' + first + ', ' + (first + diff) + ', ' + (first + 2 * diff) + ', … Find term ' + nth + '.', steps: [
          S('Step 1: the step (difference) is ' + (first + diff) + ' − ' + first + ' = ?', diff, 'Subtract consecutive terms.'),
          S('Step 2: jumps to term ' + nth + ' = ' + nth + ' − 1 = ?', nth - 1, 'Term 1 needs 0 jumps.'),
          S('Step 3: term ' + nth + ' = ' + first + ' + ' + (nth - 1) + ' × ' + diff + ' = ?', first + (nth - 1) * diff, 'First term + jumps × step.')] };
      }
      case 'probability': {
        var fav = g.ri(2, 8), other = g.ri(2, 8);
        return { problem: 'A bag has ' + fav + ' red and ' + other + ' blue balls. What is P(red) as a percentage?', steps: [
          S('Step 1: total balls = ' + fav + ' + ' + other + ' = ?', fav + other, 'Add favourable and other outcomes.'),
          S('Step 2: P(red) = ' + fav + ' ÷ ' + (fav + other) + ' × 100 = ?%', Math.round(fav / (fav + other) * 10000) / 100, 'Favourable ÷ total, then × 100 for percent.')] };
      }
      case 'barsmean': {
        var avg = g.ri(8, 30), d1 = g.ri(1, 6), d2 = g.ri(1, 6);
        var vals = [avg - d1, avg + d1, avg - d2, avg + d2];
        return { problem: 'Find the average of ' + vals.join(', ') + '.', steps: [
          S('Step 1: total = ' + vals.join(' + ') + ' = ?', avg * 4, 'Add all four values.'),
          S('Step 2: average = ' + (avg * 4) + ' ÷ 4 = ?', avg, 'Divide the total by how many values there are.')] };
      }
      case 'barsum': {
        var ba = g.ri(6, 18), bb = g.ri(4, 15);
        return { problem: 'You have ' + ba + ' pencils and get ' + bb + ' more. How many altogether — then how many after giving away ' + bb + '?', steps: [
          S('Step 1: ' + ba + ' + ' + bb + ' = ?', ba + bb, 'Count on from the bigger number.'),
          S('Step 2: ' + (ba + bb) + ' − ' + bb + ' = ?', ba, 'Taking away what you added brings you back.')] };
      }
      case 'numberline': {
        var st = g.ri(-6, 6), jp = g.ri(3, 9);
        return { problem: 'Start at ' + st + ' on the number line. Jump +' + jp + ', then jump −' + jp + '.', steps: [
          S('Step 1: ' + st + ' + ' + jp + ' = ?', st + jp, 'Jumping right adds.'),
          S('Step 2: ' + (st + jp) + ' − ' + jp + ' = ?', st, 'Jumping back the same distance returns to the start.')] };
      }
      case 'decimal': {
        var dt = g.ri(11, 48);
        return { problem: 'Write ' + dt + ' tenths as a decimal, then add 0.5.', steps: [
          S('Step 1: ' + dt + ' tenths = ' + dt + ' ÷ 10 = ?', dt / 10, 'Tenths go in the first decimal place.'),
          S('Step 2: ' + fmt(dt / 10) + ' + 0.5 = ?', (dt + 5) / 10, 'Line up the decimal points and add.')] };
      }
      case 'clock': {
        var hr = g.ri(1, 9), mn = g.pick([10, 15, 20, 30, 40, 45]);
        return { problem: 'How many minutes are there in ' + hr + ' hours and ' + mn + ' minutes?', steps: [
          S('Step 1: ' + hr + ' hours = ' + hr + ' × 60 = ? minutes', hr * 60, 'One hour is 60 minutes.'),
          S('Step 2: add ' + mn + ': ' + (hr * 60) + ' + ' + mn + ' = ? minutes', hr * 60 + mn, 'Add the extra minutes.')] };
      }
      case 'measure': {
        var kg = g.ri(2, 9), gr = g.pick([100, 250, 500, 750]);
        return { problem: 'Convert ' + kg + ' kg ' + gr + ' g into grams.', steps: [
          S('Step 1: ' + kg + ' kg = ' + kg + ' × 1000 = ? g', kg * 1000, 'One kilogram is 1000 grams.'),
          S('Step 2: add ' + gr + ' g: ' + (kg * 1000) + ' + ' + gr + ' = ? g', kg * 1000 + gr, 'Add the extra grams.')] };
      }
      case 'hcf': {
        var pair = g.pick([[12, 18], [8, 12], [15, 20], [16, 24], [14, 21]]);
        var hh = gcd(pair[0], pair[1]);
        return { problem: 'The HCF of ' + pair[0] + ' and ' + pair[1] + ' is ' + hh + '. Find their LCM using HCF × LCM = product.', steps: [
          S('Step 1: product = ' + pair[0] + ' × ' + pair[1] + ' = ?', pair[0] * pair[1], 'Multiply the two numbers.'),
          S('Step 2: LCM = ' + (pair[0] * pair[1]) + ' ÷ ' + hh + ' = ?', pair[0] * pair[1] / hh, 'Divide the product by the HCF.')] };
      }
      case 'power': {
        var base = g.ri(2, 9), exp = g.ri(2, 4);
        var steps = [S('Step 1: ' + base + '² = ' + base + ' × ' + base + ' = ?', base * base, 'Square means multiply by itself once.')];
        var acc = base * base;
        for (var ei = 3; ei <= exp; ei++) {
          steps.push(S('Step ' + (ei - 1) + ': × ' + base + ' again: ' + acc + ' × ' + base + ' = ?', acc * base, 'Each extra power multiplies by ' + base + ' once more.'));
          acc *= base;
        }
        return { problem: 'Work out ' + base + '^' + exp + ' step by step.', steps: steps };
      }
      case 'graphline': case 'parabola': {
        var mm = g.ri(2, 5), cc = g.ri(1, 9), xv2 = g.ri(2, 8);
        return { problem: 'For y = ' + mm + 'x + ' + cc + ', find y when x = ' + xv2 + '.', steps: [
          S('Step 1: ' + mm + 'x = ' + mm + ' × ' + xv2 + ' = ?', mm * xv2, 'Substitute x, multiply first.'),
          S('Step 2: y = ' + (mm * xv2) + ' + ' + cc + ' = ?', mm * xv2 + cc, 'Then add the intercept.')] };
      }
      case 'point': {
        var px = g.ri(1, 8), py = g.ri(1, 8);
        return { problem: 'Find the squared distance from the origin to (' + px + ', ' + py + '), then the distance if it is whole.', steps: [
          S('Step 1: x² + y² = ' + px + '² + ' + py + '² = ?', px * px + py * py, 'Square each coordinate and add (Pythagoras).'),
          S('Step 2: distance ≈ √' + (px * px + py * py) + ' ≈ ? (2 decimal places)', Math.round(Math.sqrt(px * px + py * py) * 100) / 100, 'Take the square root; round to 2 decimals.')] };
      }
      case 'choose': {
        var cn = g.ri(5, 9), cr = 2;
        return { problem: 'How many ways can you choose ' + cr + ' from ' + cn + ' (' + cn + 'C' + cr + ')?', steps: [
          S('Step 1: ' + cn + ' × ' + (cn - 1) + ' = ?', cn * (cn - 1), 'nC2 = n × (n−1) ÷ 2.'),
          S('Step 2: divide by 2: ' + (cn * (cn - 1)) + ' ÷ 2 = ?', cn * (cn - 1) / 2, 'Order does not matter, so halve it.')] };
      }
      case 'sets': {
        var sa = g.ri(4, 15), sb = g.ri(4, 15), both = g.ri(1, 4);
        return { problem: '|A| = ' + sa + ', |B| = ' + sb + ' and |A ∩ B| = ' + both + '. Find |A ∪ B|.', steps: [
          S('Step 1: |A| + |B| = ' + sa + ' + ' + sb + ' = ?', sa + sb, 'Add both sets (the overlap is counted twice).'),
          S('Step 2: subtract the overlap: ' + (sa + sb) + ' − ' + both + ' = ?', sa + sb - both, 'Inclusion–exclusion: subtract |A ∩ B| once.')] };
      }
      case 'tangent': {
        var tx = g.ri(2, 7);
        return { problem: 'For y = x², the derivative is dy/dx = 2x. Find the slope at x = ' + tx + '.', steps: [
          S('Step 1: slope formula value = 2 × ' + tx + ' = ?', 2 * tx, 'Substitute x into 2x.'),
          S('Step 2: y at x = ' + tx + ' is ' + tx + '² = ?', tx * tx, 'The point is (' + tx + ', ' + (tx * tx) + ') with that slope.')] };
      }
      case 'integral': {
        var iw = g.ri(2, 6), ih = g.ri(3, 9);
        return { problem: 'Estimate the area under a straight line forming a triangle of base ' + iw + ' and height ' + ih + ' (the integral idea).', steps: [
          S('Step 1: base × height = ' + iw + ' × ' + ih + ' = ?', iw * ih, 'Area of the rectangle first.'),
          S('Step 2: triangle area = ½ × ' + (iw * ih) + ' = ?', iw * ih / 2, 'The area under the line is half the rectangle.')] };
      }
      case 'matrix': {
        var ma = g.ri(1, 6), mb = g.ri(1, 5), mc = g.ri(1, 5), md = g.ri(1, 6);
        return { problem: 'Find the determinant of | ' + ma + ' ' + mb + ' ; ' + mc + ' ' + md + ' |.', steps: [
          S('Step 1: a × d = ' + ma + ' × ' + md + ' = ?', ma * md, 'Multiply the main diagonal.'),
          S('Step 2: b × c = ' + mb + ' × ' + mc + ' = ?', mb * mc, 'Multiply the other diagonal.'),
          S('Step 3: det = ' + (ma * md) + ' − ' + (mb * mc) + ' = ?', ma * md - mb * mc, 'Determinant = ad − bc.')] };
      }
      default: {
        var ga = g.ri(12, 48), gb = g.ri(3, 9);
        return { problem: 'Work out ' + ga + ' × ' + gb + ' by splitting ' + ga + '.', steps: [
          S('Step 1: ' + (Math.floor(ga / 10) * 10) + ' × ' + gb + ' = ?', Math.floor(ga / 10) * 10 * gb, 'Tens part first.'),
          S('Step 2: ' + (ga % 10) + ' × ' + gb + ' = ?', (ga % 10) * gb, 'Ones part next.'),
          S('Step 3: add them = ?', ga * gb, 'Add the partial products.')] };
      }
    }
  }
  function guidedHtml() {
    var gd = guided;
    if (!gd) return head('Guided practice', '') + '<div class="learn-body"></div>';
    var h = head('Guided practice', gd.title) + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="t" style="font-size:18px">' + esc(gd.problem) + '</div>' +
      '<div class="m">Type each step of the working — every step is checked on its own. Use the hint if you are stuck.</div></div>';
    gd.steps.forEach(function (st, i) {
      if (i < gd.i || gd.done)
        h += '<div class="learn-entry maths-guided-done"><div class="m">✓ ' + esc(st.prompt) + ' <b>' + fmt(st.answer) + '</b></div></div>';
    });
    if (gd.done) {
      h += '<div class="maths-formula">Finished ✓ — every step correct.</div>' +
        (gd.collected ? '<div class="learn-entry"><div class="m">A step you missed twice was saved to your Mistake Notebook to retry later.</div></div>' : '') +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsStartGuided(\'' + gd.topicId + '\')">Another problem</button>' +
        '<button class="btn-outline" onclick="mathsBack()">Back to topic</button></div></div>';
      return h;
    }
    var cur = gd.steps[gd.i];
    h += '<div class="micro-label">Step ' + (gd.i + 1) + ' of ' + gd.steps.length + '</div>';
    h += '<div class="learn-entry"><div class="t" style="font-size:17px">' + esc(cur.prompt) + '</div></div>';
    if (gd.feedback)
      h += '<div class="learn-entry ' + (gd.feedbackRight ? 'maths-feedback-right' : 'maths-feedback-wrong') +
        '"><div class="m">' + esc(gd.feedback) + '</div></div>';
    if (gd.hintShown)
      h += '<div class="learn-entry"><div class="m">💡 Hint: ' + esc(cur.hint) + '</div></div>';
    h += '<div class="maths-guided-inputrow">' +
      '<input type="number" inputmode="decimal" step="any" id="maths-guided-input" class="maths-guided-input" ' +
      'placeholder="Your answer" aria-label="Your answer for this step">' +
      '<button class="btn-primary" onclick="mathsGuidedCheck(document.getElementById(\'maths-guided-input\').value)">Check step</button></div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-outline" onclick="mathsGuidedHint()">💡 Hint</button>' +
      '<button class="btn-outline" onclick="mathsGuidedReveal()">Show this step</button></div></div>';
    return h;
  }
  function guidedCollect(step) {
    if (!guided || guided.collectedStep === guided.i) return;
    guided.collectedStep = guided.i;
    var found = topicById(guided.topicId);
    var correct = fmt(step.answer);
    var entered = guided.lastEntered != null ? fmt(guided.lastEntered) : fmt(step.answer + 1);
    var opts = [correct, entered, fmt(step.answer + 1), fmt(step.answer - 1)];
    var seen = {}, uniq = [];
    opts.forEach(function (o) { if (!seen[o]) { seen[o] = 1; uniq.push(o); } });
    var k = 2;
    while (uniq.length < 4) { var extra = fmt(step.answer + k); if (!seen[extra]) { seen[extra] = 1; uniq.push(extra); } k++; }
    var q = {
      q: guided.problem + ' — ' + step.prompt, options: uniq, answer: 0,
      why: 'Hint: ' + step.hint + ' Correct step answer: ' + correct + '.',
      _ref: { kind: 'topic', id: guided.topicId, title: found ? found.topic.title : guided.title },
      _source: 'guided'
    };
    if (collectMistake(q)) guided.collected = true;
  }

  /* ---------- render + public API ---------- */
  function render() {
    if (W.KsriAbacus && W.KsriAbacus.active) { W.KsriAbacus.render(); return; }
    var e = el(); if (!e) return;
    var h;
    switch (view.name) {
      case 'class': h = classHtml(cls(view.n)); break;
      case 'topic': h = topicHtml(topicById(view.id)); break;
      case 'tricks': h = tricksHtml(); break;
      case 'trick': h = trickHtml(trickById(view.id)); break;
      case 'infos': h = infosHtml(); break;
      case 'info': h = infoHtml(data().infographics.filter(function (i) { return i.id === view.id; })[0]); break;
      case 'abacus': h = abacusHtml(); break;
      case 'finger': h = fingerHtml(); break;
      case 'tables': h = tablesHtml(); break;
      case 'player': h = playerHtml(); break;
      case 'quiz': h = quizHtml(); break;
      case 'speed': h = speedHtml(); break;
      case 'notebook': h = notebookHtml(); break;
      case 'retry': h = retryHtml(); break;
      case 'cards': h = cardsHtml(view.n); break;
      case 'cardSession': h = cardSessionHtml(); break;
      case 'guided': h = guidedHtml(); break;
      default: h = homeHtml();
    }
    e.innerHTML = h;
  }
  var api = {
    active: false,
    open: function () { api.active = true; view = { name: 'home' }; stack = []; render(); },
    render: render,
    /* Exposed for tests/coordinator checks; UI uses the handlers. */
    generatePractice: generatePractice,
    explorerKind: function (id) { var f = topicById(id); return f ? explorerKindFor(f) : null; },
    guidedProblem: function (id, seed) { var f = topicById(id); return f ? guidedProblem(f, seed) : null; },
    guidedState: function () { return guided; },
    isDrillOnly: isDrillOnly,
    mistakeCount: function () { return activeMistakes().length; },
    addMistake: collectMistake,
    saveProgress: saveProgress,
    cardStats: cardStats,
    scheduleCard: scheduleCard,
    back: function () {
      if (W.KsriAbacus && W.KsriAbacus.active) {
        if (W.KsriAbacus.back()) return true;
        render(); return true; /* back to maths home, stay in maths */
      }
      stopTimers();
      if (W.stopLearningSpeech) { try { W.stopLearningSpeech(); } catch (e) { /* ignore */ } }
      if (stack.length) { view = stack.pop(); render(); return true; }
      api.active = false; return false;
    }
  };
  W.KsriMaths = api;

  /* Inline handlers (global, like the rest of the app). */
  W.mathsBack = function () { if (!api.back() && W.renderLearningHub) W.renderLearningHub(); };
  W.mathsOpenClass = function (n) { if (cls(n)) go({ name: 'class', n: n }); };
  W.mathsOpenTopic = function (id) { if (topicById(id)) go({ name: 'topic', id: id }); };
  W.mathsOpenTricks = function () { go({ name: 'tricks' }); };
  W.mathsOpenTrick = function (id) { if (trickById(id)) go({ name: 'trick', id: id }); };
  W.mathsOpenInfos = function () { go({ name: 'infos' }); };
  W.mathsOpenInfo = function (id) { go({ name: 'info', id: id }); };
  W.mathsOpenTool = function (name) { go({ name: name }); };
  /* Abacus complete course + quick tricks (www/abacus-tricks.js)
     lazy-loads on first open; cold start and maths home never
     parse it until tapped. While active it owns the screen;
     back/render delegate to it above. */
  var abacusPromise = null;
  W.mathsOpenAbacus = function (target) {
    if (W.KsriAbacus) { W.KsriAbacus.open(target); return; }
    toast('Loading abacus course…');
    if (!abacusPromise) {
      abacusPromise = new Promise(function (resolve, reject) {
        var sc = document.createElement('script');
        sc.src = 'abacus-tricks.js'; sc.onload = resolve; sc.onerror = reject;
        (document.head || document.body).appendChild(sc);
      }).catch(function (e) { abacusPromise = null; throw e; });
    }
    abacusPromise.then(function () {
      if (W.KsriAbacus) W.KsriAbacus.open(target);
    }, function () { toast('Could not load the abacus course — close and reopen Ksri, then try again'); });
  };
  W.mathsToggleDone = function (id) {
    var p = progress(); p.done = p.done || {};
    if (p.done[id]) delete p.done[id]; else p.done[id] = true;
    saveProgress(p); render();
  };
  W.mathsListenTopic = function (id) {
    var f = topicById(id); if (!f || !W.speakLearningText) return;
    var t = f.topic;
    W.speakLearningText(t.title + '. ' + t.concept + (t.formula ? ' Formula: ' + t.formula.text + '. Why it exists: ' + t.formula.purpose + ' Real-life use: ' + t.formula.real : ''));
  };
  W.mathsPlayTopic = function (id) {
    var f = topicById(id); if (!f) return;
    var t = f.topic, steps = [{ k: 'concept', t: t.concept }];
    /* Two try-it-yourself checks pause the lesson: one from the
       topic quiz after the formula, one generated (fresh numbers)
       after the worked example. Wrong answers go to the Mistake
       Notebook via mathsCheckAnswer. */
    var seed = parseInt(hashStr(t.id), 36) || 7;
    var check1 = t.quiz && t.quiz.length ? t.quiz[seed % t.quiz.length] : null;
    var gen = generatePractice(t.id, 10, seed + 101);
    var check2 = null;
    for (var gi = 0; gi < gen.length; gi++) {
      if (!check1 || gen[gi].q !== check1.q) { check2 = gen[gi]; break; }
    }
    if (!check2 && t.quiz && t.quiz.length > 1) check2 = t.quiz[(seed + 1) % t.quiz.length];
    if (t.formula) {
      steps.push({ k: 'formula', t: 'The formula: ' + t.formula.text });
      steps.push({ k: 'why', t: t.formula.purpose });
      steps.push({ k: 'real', t: t.formula.real });
    }
    if (check1) steps.push({ k: 'check', t: 'Pause and try one yourself before the worked example.', q: check1 });
    if (t.example) {
      steps.push({ k: 'example', t: t.example.q });
      (t.example.steps || []).forEach(function (s) { steps.push({ k: 'work', t: s }); });
    }
    if (check2) steps.push({ k: 'check', t: 'One more try-it-yourself check with fresh numbers.', q: check2 });
    if (t.mistake) steps.push({ k: 'mistake', t: t.mistake });
    startPlayer(t.title, steps, t.visual, t.formula ? t.formula.text : null, t.id);
  };
  W.mathsPlayTrick = function (id) {
    var t = trickById(id); if (!t) return;
    var vis = { 't-9s-finger-table': 'fingers', 't-finger-multiplication-6-10': 'fingers',
      't-abacus-bead-values': 'abacus', 't-abacus-addition': 'abacus', 't-abacus-subtraction': 'abacus',
      't-percentage-swap': 'pie', 't-division-by-5-25': 'fraction', 't-doubling-halving': 'bars',
      't-speed-addition-left-to-right': 'numberline' }[t.id] || 'grid';
    var trickSteps = [
      { k: 'concept', t: t.title }, { k: 'how', t: t.how },
      { k: 'example', t: 'Example: ' + t.example }
    ];
    if (t.quiz) trickSteps.push({ k: 'check', t: 'Try the trick yourself.', q: t.quiz });
    trickSteps.push({ k: 'why', t: t.why });
    startPlayer(t.title, trickSteps, { type: vis, labels: vis === 'grid' ? [t.example] : [] }, t.example);
  };
  W.mathsPlayerToggle = function () {
    if (!player) return;
    if (playerAtCheck()) { toast('Answer the try-it-yourself check to continue'); render(); return; }
    if (player.playing) { stopTimers(); render(); return; }
    if (player.i >= player.steps.length - 1) player.i = 0;
    player.playing = true; render(); scheduleStep();
  };
  W.mathsPlayerStep = function (d) {
    if (!player) return; stopTimers();
    player.i = Math.max(0, Math.min(player.steps.length - 1, player.i + d)); render();
  };
  W.mathsPlayerGo = function (i) {
    if (!player) return; stopTimers();
    player.i = Math.max(0, Math.min(player.steps.length - 1, i)); render();
  };
  W.mathsPlayerSpeed = function (sp) {
    if (!player) return;
    player.speed = sp; render();
    if (player.playing) scheduleStep();
  };
  W.mathsPlayerRestart = function () {
    if (!player) return; stopTimers();
    player.i = 0; player.playing = true; render(); scheduleStep();
  };
  W.mathsPlayerListen = function () {
    if (player && W.speakLearningText)
      W.speakLearningText(player.title + '. ' + player.steps.map(function (s) { return s.t; }).join(' '));
  };
  W.mathsStartClassTest = function (n) {
    var c = cls(n); if (!c) return;
    var qs = [];
    (c.topics || []).forEach(function (t) {
      qs = qs.concat(annotate(t.quiz, { kind: 'topic', id: t.id, title: t.title }, 'class'));
    });
    startQuiz(c.title + ' test', qs, 'class-' + n);
  };
  W.mathsStartTopicTest = function (id) {
    var f = topicById(id); if (!f) return;
    startQuiz(f.topic.title + ' — mini test',
      annotate(f.topic.quiz, { kind: 'topic', id: f.topic.id, title: f.topic.title }, 'mini'), null);
  };
  W.mathsTrickQuiz = function (id) {
    var t = trickById(id); if (!t || !t.quiz) return;
    startQuiz(t.title, annotate([t.quiz], { kind: 'trick', id: t.id, title: t.title }, 'trick'), null);
  };
  W.mathsStartPractice = function (id) {
    var f = topicById(id); if (!f) return;
    var drill = isDrillOnly(id) || !GEN[id];
    var qs = annotate(generatePractice(id, 10),
      { kind: 'topic', id: f.topic.id, title: f.topic.title }, 'practice');
    if (!qs.length) { toast('Practice is not available for this topic yet'); return; }
    startQuiz((drill ? 'Formula drill — ' : 'Generated practice — ') + f.topic.title, qs, null,
      drill
        ? 'Formula drill: questions generated from this topic’s formula, purpose, real-life use and common mistake in the app content. Wrong answers are saved to your Mistake Notebook.'
        : 'Generated practice: fresh numbers every session, answers computed exactly in the app, plus 2 formula-recall questions at the end. Wrong answers are saved to your Mistake Notebook.');
  };
  W.mathsAnswer = function (i) {
    if (!quiz || quiz.answered >= 0) return;
    quiz.answered = i;
    var cur = quiz.qs[quiz.i];
    if (i === cur.answer) quiz.score++;
    else if (collectMistake(cur)) quiz.mistakesAdded++;
    render();
  };
  /* Mistake Notebook handlers */
  W.mathsOpenNotebook = function () { go({ name: 'notebook' }); };
  W.mathsStartNotebookRetry = function () {
    startRetry(activeMistakes().map(function (m) { return m.id; }));
  };
  W.mathsRetryMistake = function (id) { if (mistakeById(id)) startRetry([id]); };
  W.mathsRemoveMistake = function (id) {
    var p = progress();
    p.mistakes = mistakesList(p).filter(function (m) { return m.id !== id; });
    saveProgress(p); render();
  };
  W.mathsRetryAnswer = function (i) {
    if (!retry || retry.answered >= 0 || retry.i >= retry.queue.length) return;
    retry.answered = i;
    var id = retry.queue[retry.i], p = progress(), list = mistakesList(p);
    for (var j = 0; j < list.length; j++) {
      if (list[j].id !== id) continue;
      list[j].retries = (list[j].retries || 0) + 1;
      if (i === retry.answer) {
        list[j].mastered = true; list[j].masteredAt = Date.now(); retry.mastered++;
      } else {
        list[j].wrongs = (list[j].wrongs || 1) + 1;
        retry.queue.push(id); /* retry-until-right within the session */
      }
      break;
    }
    p.mistakes = list; saveProgress(p); render();
  };
  W.mathsRetryNext = function () {
    if (!retry) return;
    retry.i++;
    if (retry.i < retry.queue.length) setupRetryQ();
    render();
  };
  /* Formula flashcard handlers */
  W.mathsOpenCards = function (n) { go({ name: 'cards', n: n || 0 }); };
  W.mathsStartCards = function (classN, ahead) {
    var p = progress(), cards = (p.cards && typeof p.cards === 'object') ? p.cards : {};
    var now = Date.now(), due = [], fresh = [], all = [];
    formulaDeck(classN || 0).forEach(function (d) {
      var c = cards[d.id];
      all.push(d.id);
      if (!c) fresh.push(d.id);
      else if (c.dueAt <= now) due.push(d.id);
    });
    due.sort(function (x, y) { return cards[x].dueAt - cards[y].dueAt; });
    var queue = due.concat(fresh).slice(0, 20);
    if (!queue.length && ahead) {
      queue = all.slice().sort(function (x, y) {
        return ((cards[x] && cards[x].dueAt) || 0) - ((cards[y] && cards[y].dueAt) || 0);
      }).slice(0, 20);
    }
    if (!queue.length) { toast('No cards due right now'); return; }
    flash = { queue: queue, i: 0, flipped: false, reviewed: 0, againCounts: {}, classN: classN || 0 };
    if (view.name === 'cardSession') render(); else go({ name: 'cardSession' });
  };
  W.mathsCardFlip = function () { if (flash) { flash.flipped = true; render(); } };
  W.mathsCardGrade = function (grade) {
    if (!flash || flash.i >= flash.queue.length) return;
    if (['again', 'hard', 'good', 'easy'].indexOf(grade) === -1) return;
    var id = flash.queue[flash.i], p = progress();
    p.cards = (p.cards && typeof p.cards === 'object') ? p.cards : {};
    p.cards[id] = scheduleCard(p.cards[id] || null, grade);
    saveProgress(p);
    flash.reviewed++;
    if (grade === 'again') {
      flash.againCounts[id] = (flash.againCounts[id] || 0) + 1;
      /* Relearn in-session, capped so a session always ends; the
         card is still due again in ~10 minutes either way. */
      if (flash.againCounts[id] <= 2) flash.queue.push(id);
    }
    flash.i++; flash.flipped = false; render();
  };
  W.mathsNextQ = function () { if (!quiz) return; quiz.i++; quiz.answered = -1; render(); };
  W.mathsStartSpeed = function () {
    stopTimers();
    speed = { left: 60, score: 0, q: genSpeedQ(), timer: null };
    if (view.name !== 'speed') go({ name: 'speed' }); else render();
    speed.timer = setInterval(function () {
      if (!speed) return;
      speed.left--;
      if (speed.left <= 0) { clearInterval(speed.timer); speed.timer = null; }
      if (view.name === 'speed') render();
    }, 1000);
  };
  W.mathsSpeedAnswer = function (i) {
    if (!speed || speed.left <= 0) return;
    if (i === speed.q.answer) speed.score++;
    speed.q = genSpeedQ(); render();
  };
  W.mathsAbacusTap = function (rod, bead) {
    var d = abacus[rod];
    if (bead === 5) abacus[rod] = d >= 5 ? d - 5 : d + 5;
    else { var lower = d % 5; abacus[rod] = (d - lower) + (lower >= bead ? bead - 1 : bead); }
    render();
  };
  W.mathsAbacusClear = function () { abacus = [0, 0, 0, 0]; render(); };
  W.mathsAbacusChallenge = function () { abacusTarget = 100 + Math.floor(Math.random() * 9900); abacus = [0, 0, 0, 0]; render(); };
  W.mathsFinger9 = function (n) { finger9 = n; render(); };
  W.mathsFingerAB = function (a, b) { fingerA = a; fingerB = b; render(); };
  W.mathsTable = function (n) { tableN = n; tableSel = null; render(); };
  W.mathsTableCell = function (i) { tableSel = i; render(); };
  /* Interactive explorer / lesson-check / guided handlers */
  W.mathsExplorerSet = function (key, value) {
    if (!explorer) return;
    var num = Number(value);
    if (!isFinite(num)) return;
    explorer.vals[key] = exClamp(explorer.kind, key, num);
    if (explorer.kind === 'choose') explorer.vals.b = Math.min(explorer.vals.b, explorer.vals.a);
    refreshExplorer();
  };
  W.mathsExplorerStep = function (key, dir) {
    if (!explorer) return;
    var ctrls = EXPLORER_CONTROLS[explorer.kind] || [];
    for (var i = 0; i < ctrls.length; i++)
      if (ctrls[i][0] === key) { W.mathsExplorerSet(key, explorer.vals[key] + dir * ctrls[i][4]); return; }
  };
  W.mathsCheckAnswer = function (i) {
    if (!player || !playerAtCheck()) return;
    var step = player.steps[player.i];
    player.checks[player.i] = i;
    if (i !== step.q.answer && player.topicId) {
      var f = topicById(player.topicId);
      var q = {}; for (var k in step.q) q[k] = step.q[k];
      q._ref = { kind: 'topic', id: player.topicId, title: f ? f.topic.title : player.title };
      q._source = 'lesson';
      collectMistake(q);
    }
    render();
  };
  W.mathsStartGuided = function (id) {
    var f = topicById(id); if (!f) return;
    var prob = guidedProblem(f);
    guided = {
      topicId: id, title: f.topic.title, problem: prob.problem, steps: prob.steps,
      i: 0, attempts: 0, hintShown: false, feedback: '', feedbackRight: false,
      done: false, collected: false, collectedStep: -1, lastEntered: null
    };
    if (view.name === 'guided') render(); else go({ name: 'guided' });
  };
  W.mathsGuidedHint = function () { if (guided) { guided.hintShown = true; render(); } };
  W.mathsGuidedReveal = function () {
    if (!guided || guided.done) return;
    guidedCollect(guided.steps[guided.i]);
    guided.feedback = 'This step is ' + fmt(guided.steps[guided.i].answer) + ' — saved to your Mistake Notebook. Next step:';
    guided.feedbackRight = false;
    guided.i++; guided.attempts = 0; guided.hintShown = false;
    if (guided.i >= guided.steps.length) guided.done = true;
    render();
  };
  W.mathsGuidedCheck = function (value) {
    if (!guided || guided.done) return;
    var num = Number(String(value == null ? '' : value).replace(/[,₹%°]/g, '').trim());
    var step = guided.steps[guided.i];
    if (!isFinite(num) || String(value).trim() === '') {
      guided.feedback = 'Type a number for this step, then tap Check step.';
      guided.feedbackRight = false; render(); return;
    }
    guided.lastEntered = num;
    if (Math.abs(num - step.answer) <= 0.011) {
      guided.feedback = '✓ Correct — ' + fmt(step.answer) + '.';
      guided.feedbackRight = true;
      guided.i++; guided.attempts = 0; guided.hintShown = false;
      if (guided.i >= guided.steps.length) guided.done = true;
    } else {
      guided.attempts++;
      guided.hintShown = true;
      if (guided.attempts >= 2) {
        guidedCollect(step);
        guided.feedback = '✗ Not yet — hint shown below. This step was saved to your Mistake Notebook; keep trying or tap Show this step.';
      } else {
        guided.feedback = '✗ Not quite — check the hint below and try this step again.';
      }
      guided.feedbackRight = false;
    }
    render();
  };
})();
