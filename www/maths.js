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

  /* ---------- animated lesson player ("short video") ----------
     A stage card with a kind chip (Idea / Formula / Why / Real life /
     Example / Working / Watch out), the animated scene, a large
     caption, progress dots + bar, and clear transport controls.
     Step time follows caption length; speed is adjustable. */
  var KIND = {
    concept: '💡 Idea', formula: '∑ Formula', why: 'Why it exists', real: 'Real life',
    example: 'Example', work: 'Working', mistake: '⚠ Watch out', how: 'How it works', step: 'Step'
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
  function scheduleStep() {
    if (!player) return;
    if (player.timer) { clearTimeout(player.timer); player.timer = null; }
    if (!player.playing) return;
    player.timer = setTimeout(function () {
      if (!player || view.name !== 'player' || !player.playing) return;
      if (player.i < player.steps.length - 1) { player.i++; render(); scheduleStep(); }
      else { player.playing = false; player.timer = null; render(); }
    }, stepMs(player.steps[player.i].t));
  }
  function startPlayer(title, steps, visual, formula) {
    stopTimers();
    player = {
      title: title, i: 0, playing: true, timer: null, visual: visual, formula: formula || null, speed: 1,
      steps: steps.filter(function (s) { return s && (s.t || s); }).map(function (s) {
        return (typeof s === 'string') ? { k: 'step', t: s } : s;
      })
    };
    go({ name: 'player' });
    scheduleStep();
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
    var t = f.topic, steps = [{ k: 'concept', t: t.concept }];
    if (t.formula) {
      steps.push({ k: 'formula', t: 'The formula: ' + t.formula.text });
      steps.push({ k: 'why', t: t.formula.purpose });
      steps.push({ k: 'real', t: t.formula.real });
    }
    if (t.example) {
      steps.push({ k: 'example', t: t.example.q });
      (t.example.steps || []).forEach(function (s) { steps.push({ k: 'work', t: s }); });
    }
    if (t.mistake) steps.push({ k: 'mistake', t: t.mistake });
    startPlayer(t.title, steps, t.visual, t.formula ? t.formula.text : null);
  };
  W.mathsPlayTrick = function (id) {
    var t = trickById(id); if (!t) return;
    var vis = { 't-9s-finger-table': 'fingers', 't-finger-multiplication-6-10': 'fingers',
      't-abacus-bead-values': 'abacus', 't-abacus-addition': 'abacus', 't-abacus-subtraction': 'abacus',
      't-percentage-swap': 'pie', 't-division-by-5-25': 'fraction', 't-doubling-halving': 'bars',
      't-speed-addition-left-to-right': 'numberline' }[t.id] || 'grid';
    startPlayer(t.title, [
      { k: 'concept', t: t.title }, { k: 'how', t: t.how },
      { k: 'example', t: 'Example: ' + t.example }, { k: 'why', t: t.why }
    ], { type: vis, labels: vis === 'grid' ? [t.example] : [] }, t.example);
  };
  W.mathsPlayerToggle = function () {
    if (!player) return;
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
