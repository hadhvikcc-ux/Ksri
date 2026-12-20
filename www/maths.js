/* Ksri Maths Learning (www/maths.js) — engine + UI.
   Lazy-loaded with www/maths-content.js on first open from the
   Learning hub, so cold start never parses maths data (build 145
   lazy-load pattern preserved). Content is authored for Ksri,
   aligned to Indian school (NCERT) topic names; it is not copied
   textbook text. "Short videos" are in-app animated visual lessons:
   pure code/SVG step-by-step animations with play/pause, captions
   and Listen narration via the shared native-TTS path — no video
   files, no hosting, fully offline. Infographics are SVG/CSS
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
  var quiz = null;       /* {title, qs, i, score, answered, key} */
  var speed = null;      /* {left, score, q, timer} */
  var player = null;     /* {title, steps, i, playing, timer, visual} */
  var abacus = [0, 0, 0, 0]; /* thousands..ones, each 0-9 */
  var abacusTarget = null;
  var finger9 = 7, fingerA = 7, fingerB = 8, tableN = 9, tableSel = null;

  function progress() {
    try { var p = JSON.parse(localStorage.getItem('ksri_maths_progress_v1') || 'null'); return (p && typeof p === 'object') ? p : { done: {}, tests: {} }; }
    catch (e) { return { done: {}, tests: {} }; }
  }
  function saveProgress(p) { try { localStorage.setItem('ksri_maths_progress_v1', JSON.stringify(p)); } catch (e) { /* ignore */ } }

  function cls(n) { var cs = data().classes; for (var i = 0; i < cs.length; i++) if (cs[i].class === n) return cs[i]; return null; }
  function topicById(id) {
    var cs = data().classes;
    for (var i = 0; i < cs.length; i++) { var ts = cs[i].topics || []; for (var j = 0; j < ts.length; j++) if (ts[j].id === id) return { cls: cs[i], topic: ts[j] }; }
    return null;
  }
  function trickById(id) { var ts = data().tricks; for (var i = 0; i < ts.length; i++) if (ts[i].id === id) return ts[i]; return null; }

  /* ---------- SVG visual diagrams (eye-friendly palette) ---------- */
  var C = ['#2e7d6b', '#c96f4a', '#3d6e9e', '#8a6db8', '#b8860b'];
  function svgWrap(inner, label) {
    return '<svg class="maths-svg" viewBox="0 0 320 170" role="img" aria-label="' + esc(label || 'maths diagram') + '">' + inner + '</svg>';
  }
  function txt(x, y, s, size, fill, anchor) {
    return '<text x="' + x + '" y="' + y + '" font-size="' + (size || 13) + '" fill="' + (fill || 'currentColor') + '" text-anchor="' + (anchor || 'middle') + '" font-family="inherit">' + esc(s) + '</text>';
  }
  function visualSvg(v, stepIdx) {
    if (!v) return '';
    var labels = v.labels || [];
    var L = function (i, d) { return labels[i] != null ? String(labels[i]) : d; };
    var hi = (stepIdx == null) ? -1 : stepIdx % 3;
    var op = function (i) { return (hi === -1 || hi === i) ? '1' : '0.35'; };
    var s = '';
    switch (v.type) {
      case 'numberline':
        s = '<line x1="20" y1="90" x2="300" y2="90" stroke="' + C[0] + '" stroke-width="3"/>';
        for (var i = 0; i <= 10; i++) { var x = 20 + i * 28; s += '<line x1="' + x + '" y1="82" x2="' + x + '" y2="98" stroke="' + C[0] + '" stroke-width="2"/>' + txt(x, 118, String(i), 12); }
        s += '<circle cx="' + (20 + 7 * 28) + '" cy="90" r="10" fill="' + C[1] + '" opacity="' + op(0) + '"/>' + txt(216, 62, L(0, 'jump →'), 14, C[1]);
        s += txt(160, 150, L(1, 'count forward to add, back to subtract'), 12);
        break;
      case 'fraction': {
        var parts = 4;
        for (var f = 0; f < parts; f++) s += '<rect x="' + (30 + f * 65) + '" y="45" width="60" height="70" rx="8" fill="' + (f < 3 ? C[0] : 'none') + '" stroke="' + C[0] + '" stroke-width="2" opacity="' + op(f % 3) + '"/>';
        s += txt(160, 140, L(0, '3 out of 4 equal parts = 3/4'), 14, C[0]) + txt(160, 30, L(1, 'equal parts matter!'), 13);
        break;
      }
      case 'shapes':
        s += '<circle cx="70" cy="80" r="42" fill="' + C[2] + '" opacity="' + op(0) + '"/>' + txt(70, 145, L(0, 'circle'), 13);
        s += '<rect x="140" y="38" width="84" height="84" rx="6" fill="' + C[1] + '" opacity="' + op(1) + '"/>' + txt(182, 145, L(1, 'square'), 13);
        s += '<path d="M270 38 L312 122 L228 122 Z" fill="' + C[0] + '" opacity="' + op(2) + '"/>' + txt(270, 145, L(2, 'triangle'), 13);
        break;
      case 'bars': {
        var vals = [50, 85, 35, 65];
        for (var b = 0; b < 4; b++) { var h = vals[b]; s += '<rect x="' + (35 + b * 72) + '" y="' + (130 - h) + '" width="48" height="' + h + '" rx="5" fill="' + C[b % C.length] + '" opacity="' + op(b % 3) + '"/>' + txt(59 + b * 72, 148, L(b, 'ABCD'[b]), 12) + txt(59 + b * 72, 122 - h, String(h), 12); }
        s += '<line x1="20" y1="130" x2="305" y2="130" stroke="currentColor" stroke-width="2"/>';
        break;
      }
      case 'pie': {
        var cx = 110, cy = 85, r = 62;
        function slice(a0, a1, fill, o) {
          var x0 = cx + r * Math.cos(a0), y0 = cy + r * Math.sin(a0), x1 = cx + r * Math.cos(a1), y1 = cy + r * Math.sin(a1);
          return '<path d="M' + cx + ' ' + cy + ' L' + x0.toFixed(1) + ' ' + y0.toFixed(1) + ' A' + r + ' ' + r + ' 0 ' + (a1 - a0 > Math.PI ? 1 : 0) + ' 1 ' + x1.toFixed(1) + ' ' + y1.toFixed(1) + ' Z" fill="' + fill + '" opacity="' + o + '"/>';
        }
        s = slice(-Math.PI / 2, Math.PI / 2, C[0], op(0)) + slice(Math.PI / 2, Math.PI * 1.1, C[1], op(1)) + slice(Math.PI * 1.1, Math.PI * 1.5, C[2], op(2));
        s += txt(235, 60, L(0, '50%'), 15, C[0]) + txt(235, 92, L(1, '30%'), 15, C[1]) + txt(235, 124, L(2, '20%'), 15, C[2]);
        break;
      }
      case 'triangle':
        s = '<path d="M60 135 L260 135 L60 35 Z" fill="' + C[2] + '" opacity="0.25" stroke="' + C[2] + '" stroke-width="3"/>';
        s += '<rect x="60" y="115" width="20" height="20" fill="none" stroke="' + C[1] + '" stroke-width="2"/>';
        s += txt(160, 155, L(0, 'base'), 14) + txt(38, 90, L(1, 'height'), 14) + txt(175, 75, L(2, 'hypotenuse'), 14, C[1]);
        break;
      case 'graph':
        s = '<line x1="45" y1="140" x2="300" y2="140" stroke="currentColor" stroke-width="2"/><line x1="45" y1="140" x2="45" y2="20" stroke="currentColor" stroke-width="2"/>';
        s += '<path d="M45 140 Q140 130 185 85 T300 25" fill="none" stroke="' + C[1] + '" stroke-width="3.5"/>';
        s += '<circle cx="185" cy="85" r="6" fill="' + C[0] + '" opacity="' + op(0) + '"/>' + txt(185, 68, L(0, 'point (x, y)'), 13, C[0]);
        s += txt(290, 158, L(1, 'x →'), 13) + txt(28, 30, L(2, 'y ↑'), 13);
        break;
      case 'placevalue': {
        var heads = [L(0, 'Thousands'), L(1, 'Hundreds'), L(2, 'Tens'), L(3, 'Ones')];
        var digits = ['4', '7', '2', '5'];
        for (var p = 0; p < 4; p++) {
          s += '<rect x="' + (18 + p * 74) + '" y="35" width="66" height="80" rx="10" fill="' + C[p % C.length] + '" opacity="' + (hi === -1 ? '0.9' : op(p % 3)) + '"/>';
          s += txt(51 + p * 74, 88, digits[p], 34, '#fff') + txt(51 + p * 74, 140, heads[p], 11);
        }
        s += txt(160, 24, '4,725', 16, C[1]);
        break;
      }
      case 'balance':
        s = '<line x1="160" y1="30" x2="160" y2="130" stroke="currentColor" stroke-width="4"/><line x1="45" y1="55" x2="275" y2="55" stroke="' + C[0] + '" stroke-width="4"/>';
        s += '<path d="M20 95 Q45 115 70 95" fill="none" stroke="' + C[1] + '" stroke-width="3"/><path d="M250 95 Q275 115 300 95" fill="none" stroke="' + C[1] + '" stroke-width="3"/>';
        s += '<line x1="45" y1="55" x2="25" y2="95" stroke="currentColor"/><line x1="45" y1="55" x2="65" y2="95" stroke="currentColor"/><line x1="275" y1="55" x2="255" y2="95" stroke="currentColor"/><line x1="275" y1="55" x2="295" y2="95" stroke="currentColor"/>';
        s += txt(45, 88, L(0, 'x + 3'), 15, C[1]) + txt(275, 88, L(1, '10'), 15, C[1]) + txt(160, 155, L(2, 'both sides stay equal'), 13);
        break;
      case 'grid': {
        for (var gy = 0; gy < 4; gy++) for (var gx = 0; gx < 6; gx++)
          s += '<rect x="' + (45 + gx * 38) + '" y="' + (25 + gy * 28) + '" width="34" height="24" rx="4" fill="' + C[(gx + gy) % C.length] + '" opacity="' + (hi === -1 ? '0.75' : op((gx + gy) % 3)) + '"/>';
        s += txt(160, 158, L(0, '6 × 4 = 24 squares'), 14, C[0]);
        break;
      }
      case 'clock':
        s = '<circle cx="160" cy="85" r="62" fill="none" stroke="' + C[2] + '" stroke-width="4"/>';
        for (var ck = 0; ck < 12; ck++) { var a = ck * Math.PI / 6; s += txt(160 + 48 * Math.sin(a), 90 - 48 * Math.cos(a), String(ck === 0 ? 12 : ck), 12); }
        s += '<line x1="160" y1="85" x2="185" y2="55" stroke="' + C[1] + '" stroke-width="5"/><line x1="160" y1="85" x2="160" y2="35" stroke="' + C[0] + '" stroke-width="3"/>';
        s += txt(160, 163, L(0, 'short hand = hour, long hand = minutes'), 12);
        break;
      case 'angles':
        s = '<line x1="60" y1="130" x2="290" y2="130" stroke="' + C[0] + '" stroke-width="3.5"/><line x1="60" y1="130" x2="215" y2="35" stroke="' + C[1] + '" stroke-width="3.5"/>';
        s += '<path d="M115 130 A55 55 0 0 0 98 92" fill="none" stroke="' + C[2] + '" stroke-width="3"/>';
        s += txt(135, 118, L(0, 'angle'), 15, C[2]) + txt(245, 45, L(1, 'arm'), 13) + txt(255, 148, L(2, 'arm'), 13);
        break;
      default:
        s = txt(160, 85, L(0, 'Maths'), 20, C[0]);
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
  function go(v) { stack.push(view); view = v; render(); }
  function stopTimers() {
    if (player && player.timer) { clearInterval(player.timer); player.timer = null; player.playing = false; }
    if (speed && speed.timer) { clearInterval(speed.timer); speed.timer = null; }
  }

  /* ---------- views ---------- */
  function homeHtml() {
    var d = data(), p = progress();
    var totalTopics = d.classes.reduce(function (n, c) { return n + (c.topics || []).length; }, 0);
    var doneN = Object.keys(p.done || {}).length;
    var h = head('Maths Learning', 'Class 1–12 · tricks · abacus · tests') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="t">Maths, made visual</div>' +
      '<div class="m">Authored lessons aligned to Indian school (NCERT) topics — concepts with diagrams, formula purpose, real-life use, animated lessons with narration, infographics and tests. Works fully offline. ' +
      doneN + ' of ' + totalTopics + ' topics marked complete.</div></div>';
    h += '<div class="micro-label">Classes 1–12</div>';
    h += d.classes.map(function (c) {
      var cd = (c.topics || []).filter(function (t) { return p.done[t.id]; }).length;
      return row(c.title, (c.blurb || '') + ' · ' + (c.topics || []).length + ' topics · ' + cd + ' done', 'mathsOpenClass(' + c.class + ')');
    }).join('');
    h += '<div class="micro-label">Smart tricks & speed maths</div>';
    h += row('Smart tricks', d.tricks.length + ' tricks — tables, multiplication, division, fingers, abacus, speed maths', 'mathsOpenTricks()');
    h += row('Abacus simulator', 'Tap the beads — learn place value by hand', "mathsOpenTool('abacus')");
    h += row('Finger calculations', '9s table and 6–10 multiplication on your fingers', "mathsOpenTool('finger')");
    h += row('Tables explorer', 'See the pattern inside every table 2–20', "mathsOpenTool('tables')");
    h += '<div class="micro-label">Understand & practise</div>';
    h += row('Infographics', 'Where maths works in daily life — visual cards', 'mathsOpenInfos()');
    h += row('Speed maths challenge', '60 seconds of mental arithmetic', 'mathsStartSpeed()');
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
    return h + '</div>';
  }
  function topicHtml(found) {
    var t = found.topic, p = progress(), done = !!p.done[t.id];
    var h = head(t.title, found.cls.title) + '<div class="learn-body">';
    h += '<div class="maths-visual">' + visualSvg(t.visual) + '</div>';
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

  /* ---------- animated lesson player ("short video") ---------- */
  function playerHtml() {
    var p = player, step = p.steps[p.i];
    var pct = Math.round((p.i + 1) / p.steps.length * 100);
    var h = head(p.title, 'Animated lesson · step ' + (p.i + 1) + ' of ' + p.steps.length) + '<div class="learn-body">';
    h += '<div class="maths-visual maths-anim">' + visualSvg(p.visual, p.i) + '</div>';
    h += '<div class="learn-progress"><div class="learn-progress-fill" style="width:' + pct + '%"></div></div>';
    h += '<div class="maths-caption">' + esc(step) + '</div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-primary" onclick="mathsPlayerToggle()">' + (p.playing ? '⏸ Pause' : '▶ Play') + '</button>' +
      '<button class="btn-outline" onclick="mathsPlayerStep(-1)">← Back</button>' +
      '<button class="btn-outline" onclick="mathsPlayerStep(1)">Next →</button>' +
      '<button class="btn-outline" onclick="mathsPlayerRestart()">↺ Restart</button>' +
      '<button class="btn-outline" onclick="mathsPlayerListen()">' + ic('volume') + ' Listen</button></div>';
    h += '<div class="learn-entry"><div class="s">Animated visual lesson made in the app — works offline, no video file needed.</div></div></div>';
    return h;
  }
  function startPlayer(title, steps, visual) {
    stopTimers();
    player = { title: title, steps: steps.filter(Boolean), i: 0, playing: true, timer: null, visual: visual };
    go({ name: 'player' });
    player.timer = setInterval(function () {
      if (!player || view.name !== 'player') return;
      if (player.i < player.steps.length - 1) { player.i++; render(); }
      else { player.playing = false; clearInterval(player.timer); player.timer = null; render(); }
    }, 3200);
  }

  /* ---------- tests ---------- */
  function shuffle(a) { a = a.slice(); for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function startQuiz(title, qs, key) {
    quiz = { title: title, qs: shuffle(qs), i: 0, score: 0, answered: -1, key: key };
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
      return head(q.title, 'Result') + '<div class="learn-body"><div class="maths-formula">Score: ' + q.score + ' / ' + q.qs.length + '</div>' +
        '<div class="learn-entry"><div class="m">' + (q.score === q.qs.length ? 'Perfect — every answer right!' : q.score >= q.qs.length * 0.7 ? 'Strong work. Review the explanations you missed.' : 'Good start — revisit the topics and try again.') + '</div></div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="mathsBack()">Done</button></div></div>';
    }
    var cur = q.qs[q.i];
    var h = head(q.title, 'Question ' + (q.i + 1) + ' of ' + q.qs.length + ' · score ' + q.score) + '<div class="learn-body">';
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

  /* ---------- render + public API ---------- */
  function render() {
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
      default: h = homeHtml();
    }
    e.innerHTML = h;
  }
  var api = {
    active: false,
    open: function () { api.active = true; view = { name: 'home' }; stack = []; render(); },
    render: render,
    back: function () {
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
    var t = f.topic, steps = [t.title + ' — ' + t.concept];
    if (t.formula) { steps.push('The formula: ' + t.formula.text); steps.push('Why it exists: ' + t.formula.purpose); steps.push('Real-life use: ' + t.formula.real); }
    if (t.example) { steps.push('Example: ' + t.example.q); (t.example.steps || []).forEach(function (s) { steps.push(s); }); }
    if (t.mistake) steps.push('Watch out: ' + t.mistake);
    startPlayer(t.title, steps, t.visual);
  };
  W.mathsPlayTrick = function (id) {
    var t = trickById(id); if (!t) return;
    startPlayer(t.title, [t.title, t.how, 'Example: ' + t.example, 'Why it works: ' + t.why], { type: 'grid', labels: [t.example] });
  };
  W.mathsPlayerToggle = function () {
    if (!player) return;
    if (player.playing) { stopTimers(); render(); return; }
    if (player.i >= player.steps.length - 1) player.i = 0;
    player.playing = true; render();
    player.timer = setInterval(function () {
      if (!player || view.name !== 'player') return;
      if (player.i < player.steps.length - 1) { player.i++; render(); }
      else stopTimers(), render();
    }, 3200);
  };
  W.mathsPlayerStep = function (d) {
    if (!player) return; stopTimers();
    player.i = Math.max(0, Math.min(player.steps.length - 1, player.i + d)); render();
  };
  W.mathsPlayerRestart = function () { if (!player) return; stopTimers(); player.i = 0; render(); };
  W.mathsPlayerListen = function () { if (player && W.speakLearningText) W.speakLearningText(player.steps.join(' ')); };
  W.mathsStartClassTest = function (n) {
    var c = cls(n); if (!c) return;
    var qs = [];
    (c.topics || []).forEach(function (t) { (t.quiz || []).forEach(function (q) { qs.push(q); }); });
    startQuiz(c.title + ' test', qs, 'class-' + n);
  };
  W.mathsStartTopicTest = function (id) {
    var f = topicById(id); if (!f) return;
    startQuiz(f.topic.title + ' — mini test', f.topic.quiz || [], null);
  };
  W.mathsTrickQuiz = function (id) {
    var t = trickById(id); if (!t || !t.quiz) return;
    startQuiz(t.title, [t.quiz], null);
  };
  W.mathsAnswer = function (i) {
    if (!quiz || quiz.answered >= 0) return;
    quiz.answered = i;
    if (i === quiz.qs[quiz.i].answer) quiz.score++;
    render();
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
})();
