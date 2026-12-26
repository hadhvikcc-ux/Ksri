/* Ksri Abacus complete course + quick multiplication/division
   tricks (www/abacus-tricks.js). Lazy-loaded from Maths Learning
   on first open, so cold start never parses it. Authored for
   Ksri in own words; near-base methods are labelled Vedic-style.
   Animated lessons move soroban beads step by step (1 heaven
   bead worth 5 + 4 earth beads worth 1 per rod); every bead
   state and every trick answer is computed exactly in code.
   Progress: ksri_abacus_v1 (in complete-backup stores). Wrong
   practice answers go to the Maths Mistake Notebook. */
(function () {
  'use strict';
  var W = (typeof window !== 'undefined') ? window : {};
  function esc(s) { return W.esc ? W.esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function ic(n) { return W.ic ? W.ic(n) : ''; }
  function toast(m) { if (W.toast) W.toast(m); }
  function el() { return document.getElementById('learning-screen'); }
  function fmt(n) {
    if (typeof n !== 'number' || !isFinite(n)) return String(n);
    var r = Math.round(n * 1000) / 1000;
    return (r % 1 === 0) ? r.toLocaleString('en-IN') : String(r);
  }
  function rng(seed) {
    var s = (seed == null ? Math.floor(Math.random() * 1e9) : seed) >>> 0 || 1;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function ri(r, lo, hi) { return lo + Math.floor(r() * (hi - lo + 1)); }
  function pick(r, arr) { return arr[Math.floor(r() * arr.length)]; }

  /* ================= bead arithmetic ================= */
  var LESSON_RODS = 7, SIM_RODS = 13;
  function digitsOf(value, rods) {
    var out = [], v = Math.max(0, Math.round(value));
    for (var i = 0; i < rods; i++) { out.unshift(v % 10); v = Math.floor(v / 10); }
    return out;
  }
  function digitsValue(digits) {
    var v = 0;
    for (var i = 0; i < digits.length; i++) v = v * 10 + digits[i];
    return v;
  }
  var PLACES = ['ones', 'tens', 'hundreds', 'thousands', 'ten-thousands', 'lakh', 'ten-lakh', 'crore', 'ten-crore', 'arab', 'ten-arab', 'kharab', 'ten-kharab'];
  function placeName(rods, pos) { return PLACES[rods - 1 - pos] || 'rod'; }
  function isDirectAdd(x, d) {
    if (d === 5) return x < 5;
    if (d < 5) return (x % 5) + d <= 4;
    return x < 5 && (x % 5) + (d - 5) <= 4;
  }
  function isDirectSub(x, d) {
    if (d === 5) return x >= 5;
    if (d < 5) return (x % 5) >= d;
    return x >= 5 && (x % 5) >= d - 5;
  }
  /* Add digit d at rod pos of state (mutated), pushing teaching
     steps {cap, digits, hi}. Handles direct / small friend
     (complement of 5) / big friend (complement of 10) /
     combined, with carries cascading left. */
  function addDigit(state, pos, d, steps, rods) {
    if (!d || pos < 0) return;
    var x = state[pos], place = placeName(rods, pos);
    if (x + d < 10) {
      state[pos] = x + d;
      var cap;
      if (isDirectAdd(x, d)) cap = 'Direct: on the ' + place + ' rod, ' + x + ' + ' + d + ' = ' + (x + d) + '. Move the beads straight to the bar.';
      else cap = 'Small friend: ' + x + ' + ' + d + ' needs the 5-bead. Add 5, take away ' + (5 - d) + ' (5 − ' + d + ' = ' + (5 - d) + '). ' + place + ' rod shows ' + (x + d) + '.';
      steps.push({ cap: cap, digits: state.slice(), hi: pos });
      return;
    }
    var sub = 10 - d, combined = (x >= 5) !== ((x - sub) >= 5);
    steps.push({ cap: (combined ? 'Combined friend' : 'Big friend') + ': ' + x + ' + ' + d + ' crosses 10 on the ' + place + ' rod. Carry 1 to the next rod, then take away ' + sub + ' (10 − ' + d + ' = ' + sub + ')' + (combined ? ' — taking away ' + sub + ' also crosses the 5-bead, so both friends work together.' : '.'),
      digits: state.slice(), hi: pos });
    addDigit(state, pos - 1, 1, steps, rods);
    state[pos] = x - sub;
    steps.push({ cap: 'Now take ' + sub + ' away from the ' + place + ' rod: ' + x + ' − ' + sub + ' = ' + (x - sub) + '. Running total is on the beads.',
      digits: state.slice(), hi: pos });
  }
  function subDigit(state, pos, d, steps, rods) {
    if (!d || pos < 0) return;
    var x = state[pos], place = placeName(rods, pos);
    if (x >= d) {
      state[pos] = x - d;
      var cap;
      if (isDirectSub(x, d)) cap = 'Direct: on the ' + place + ' rod, ' + x + ' − ' + d + ' = ' + (x - d) + '. Move the beads straight away from the bar.';
      else cap = 'Small friend: ' + x + ' − ' + d + ' needs earth beads you do not have. Take away 5, give back ' + (5 - d) + ' (5 − ' + d + ' = ' + (5 - d) + '). ' + place + ' rod shows ' + (x - d) + '.';
      steps.push({ cap: cap, digits: state.slice(), hi: pos });
      return;
    }
    var add = 10 - d, combined = (x >= 5) !== ((x + add) >= 5);
    steps.push({ cap: (combined ? 'Combined friend' : 'Big friend') + ': ' + x + ' − ' + d + ' does not fit on the ' + place + ' rod. Borrow 1 from the next rod, then add ' + add + ' (10 − ' + d + ' = ' + add + ')' + (combined ? ' — adding ' + add + ' also crosses the 5-bead.' : '.'),
      digits: state.slice(), hi: pos });
    subDigit(state, pos - 1, 1, steps, rods);
    state[pos] = x + add;
    steps.push({ cap: 'Now add ' + add + ' on the ' + place + ' rod: ' + x + ' + ' + add + ' = ' + (x + add) + '.',
      digits: state.slice(), hi: pos });
  }
  function addSteps(a, b, rods) {
    rods = rods || LESSON_RODS;
    var state = digitsOf(a, rods), steps = [{ cap: 'Set ' + fmt(a) + ' on the abacus. Beads count only when they touch the middle bar.', digits: state.slice(), hi: -1 }];
    var bd = digitsOf(b, rods);
    for (var pos = 0; pos < rods; pos++) if (bd[pos]) addDigit(state, pos, bd[pos], steps, rods);
    steps.push({ cap: 'Read the beads: ' + fmt(a) + ' + ' + fmt(b) + ' = ' + fmt(digitsValue(state)) + '. ✓', digits: state.slice(), hi: -1 });
    return steps;
  }
  function subSteps(a, b, rods) {
    rods = rods || LESSON_RODS;
    var state = digitsOf(a, rods), steps = [{ cap: 'Set ' + fmt(a) + ' on the abacus.', digits: state.slice(), hi: -1 }];
    var bd = digitsOf(b, rods);
    for (var pos = 0; pos < rods; pos++) if (bd[pos]) subDigit(state, pos, bd[pos], steps, rods);
    steps.push({ cap: 'Read the beads: ' + fmt(a) + ' − ' + fmt(b) + ' = ' + fmt(digitsValue(state)) + '. ✓', digits: state.slice(), hi: -1 });
    return steps;
  }
  function mulSteps(a, b, rods) {
    rods = rods || LESSON_RODS;
    var steps = [{ cap: 'Multiplication on the abacus is repeated addition by place. We build ' + fmt(a) + ' × ' + fmt(b) + ' part by part and keep the running total on the beads.', digits: digitsOf(0, rods), hi: -1 }];
    var bd = String(b).split('').map(Number), total = 0;
    bd.forEach(function (d, i) {
      var placeVal = Math.pow(10, bd.length - 1 - i), part = a * d * placeVal;
      if (!part) { steps.push({ cap: 'Digit 0 in ' + fmt(b) + ' adds nothing — skip this place.', digits: digitsOf(total, rods), hi: -1 }); return; }
      total += part;
      steps.push({ cap: fmt(a) + ' × ' + d + (placeVal > 1 ? ' × ' + fmt(placeVal) : '') + ' = ' + fmt(part) + '. Add it to the beads — running total ' + fmt(total) + '.',
        digits: digitsOf(total, rods), hi: rods - 1 - (bd.length - 1 - i) });
    });
    steps.push({ cap: 'Read the beads: ' + fmt(a) + ' × ' + fmt(b) + ' = ' + fmt(total) + '. ✓', digits: digitsOf(total, rods), hi: -1 });
    return steps;
  }
  function divSteps(a, b, rods) {
    rods = rods || LESSON_RODS;
    var q = Math.floor(a / b), rem = a - q * b;
    var steps = [{ cap: 'Division asks: how many groups of ' + fmt(b) + ' fit in ' + fmt(a) + '? We build the answer digit by digit and watch the remainder shrink.', digits: digitsOf(a, rods), hi: -1 }];
    var qd = String(q).split('').map(Number), built = 0, left = a;
    qd.forEach(function (d, i) {
      var placeVal = Math.pow(10, qd.length - 1 - i), take = d * placeVal * b;
      built += d * placeVal; left -= take;
      steps.push({ cap: 'Try ' + fmt(d * placeVal) + ' groups: ' + fmt(d * placeVal) + ' × ' + fmt(b) + ' = ' + fmt(take) + '. Subtract — ' + fmt(left) + ' left. Answer so far: ' + fmt(built) + '.',
        digits: digitsOf(left, rods), hi: rods - 1 - (qd.length - 1 - i) });
    });
    steps.push({ cap: fmt(a) + ' ÷ ' + fmt(b) + ' = ' + fmt(q) + (rem ? ' remainder ' + fmt(rem) : ' exactly') + '. Check: ' + fmt(q) + ' × ' + fmt(b) + (rem ? ' + ' + fmt(rem) : '') + ' = ' + fmt(a) + '. ✓',
      digits: digitsOf(q, rods), hi: -1 });
    return steps;
  }
  function conceptSteps(caps, values, rods) {
    rods = rods || LESSON_RODS;
    return caps.map(function (cap, i) {
      return { cap: cap, digits: digitsOf(values[Math.min(i, values.length - 1)] || 0, rods), hi: -1 };
    });
  }

  /* ================= course data =================
     Lesson kinds: concept (scripted bead states), add, sub,
     mul, div (steps computed exactly by the engines above). */
  function L(id, title, goal, kind, a, b, caps, values) {
    return { id: id, title: title, goal: goal, kind: kind, a: a, b: b, caps: caps, values: values };
  }
  var LEVELS = [
    { id: 'ab-l1', n: 1, title: 'Foundations', blurb: 'Parts, bead values, reading & writing numbers', lessons: [
      L('ab-1-1', 'Parts of the abacus', 'Name every part and what it does', 'concept', 0, 0, [
        'This is a soroban-style abacus. The frame holds vertical rods; the horizontal bar across the middle is the reckoning bar.',
        'Above the bar on each rod sits ONE heaven bead, worth 5. Below the bar sit FOUR earth beads, worth 1 each.',
        'Beads count only when they touch the bar. Heaven bead down + 2 earth beads up = 7 on this rod.',
        'The dot on the bar marks the units rod. Rods to its left are tens, hundreds, thousands… and to its right, decimals.'],
        [0, 0, 7, 7]),
      L('ab-1-2', 'Bead values 0–9', 'Show every digit with beads', 'concept', 0, 0, [
        'Earth beads alone make 1, 2, 3, 4 — push that many up to the bar.',
        'The heaven bead alone is 5. Heaven + earth beads make 6, 7, 8, 9.',
        'Watch: 9 is heaven bead down and all four earth beads up. Every digit 0–9 fits on one rod — never more.',
        'Clearing means pushing heaven beads up and earth beads down, away from the bar. Always start from clear.'],
        [4, 9, 9, 0]),
      L('ab-1-3', 'Reading numbers', 'Read any number off the beads', 'concept', 0, 0, [
        'Read rod by rod from the left. This shows 3 thousands, 4 hundreds, 0 tens, 8 ones.',
        'So the number is 3,408. The empty tens rod is the zero — never skip it.',
        'Now 52,716: five ten-thousands, 2 thousands, 7 hundreds, 1 ten, 6 ones.',
        'Indian grouping helps: 52,716 is fifty-two thousand seven hundred sixteen.'],
        [3408, 3408, 52716, 52716]),
      L('ab-1-4', 'Writing numbers & place value', 'Set any number on the beads', 'concept', 0, 0, [
        'To set 6,205: 6 on the thousands rod (heaven + 1 earth), 2 hundreds, 0 tens, 5 ones (heaven bead only).',
        'Each rod is worth ten times the rod on its right. Moving one rod left multiplies by 10.',
        'Set 90,040 — notice the zeros keep the 9 in the ten-thousands place and the 4 in the tens.',
        'Practise below: the simulator checks the number you set. Speed comes from setting without counting beads.'],
        [6205, 6205, 90040, 90040]) ] },
    { id: 'ab-l2', n: 2, title: 'Direct addition & subtraction', blurb: 'Moves that need no friends', lessons: [
      L('ab-2-1', 'Direct addition', 'Add when beads are free to move', 'add', 23, 41),
      L('ab-2-2', 'Direct subtraction', 'Subtract when beads are there to remove', 'sub', 87, 35),
      L('ab-2-3', 'Two-digit direct sums', 'Work rod by rod, left to right', 'add', 342, 215),
      L('ab-2-4', 'Checking by inverse', 'Add back to prove a subtraction', 'sub', 968, 426) ] },
    { id: 'ab-l3', n: 3, title: 'Small friends (complements of 5)', blurb: '+4 = +5−1, +3 = +5−2 …', lessons: [
      L('ab-3-1', 'Meet the small friends', 'Pairs that make 5: 1+4, 2+3', 'concept', 0, 0, [
        'Small friends are pairs that add to 5: 1 and 4, 2 and 3. They rescue you when earth beads run out.',
        'On a rod showing 3, adding 4 directly is impossible — only 1 earth bead is free.',
        'Use the friend: +4 = +5 −1. Heaven bead down, one earth bead away. 3 + 4 = 7.',
        'Memorise both ways: +1 = +5−4, +2 = +5−3, +3 = +5−2, +4 = +5−1.'],
        [3, 3, 7, 7]),
      L('ab-3-2', 'Adding 4 and 3', 'Use +5−1 and +5−2', 'add', 34, 43),
      L('ab-3-3', 'Adding 2 and 1', 'Use +5−3 and +5−4', 'add', 223, 121),
      L('ab-3-4', 'Subtracting with small friends', '−4 = −5+1, −3 = −5+2', 'sub', 77, 34) ] },
    { id: 'ab-l4', n: 4, title: 'Big friends (complements of 10)', blurb: '+9 = +10−1, +8 = +10−2 …', lessons: [
      L('ab-4-1', 'Meet the big friends', 'Pairs that make 10', 'concept', 0, 0, [
        'Big friends add to 10: 1+9, 2+8, 3+7, 4+6, 5+5. They rescue you when a rod overflows past 9.',
        'Rod shows 8; adding 5 would make 13 — too big for one rod.',
        'Use the friend: +5 = +10 −5. Carry 1 to the next rod, take 5 away here. 8 + 5 = 13.',
        'Rule: whenever x + d crosses 10, carry 1 left and subtract (10 − d) on this rod.'],
        [8, 8, 13, 13]),
      L('ab-4-2', 'Adding 9 and 8', 'Carry 1, subtract 1 or 2', 'add', 59, 98),
      L('ab-4-3', 'Adding 7, 6 and 5', 'Carry 1, subtract 3, 4 or 5', 'add', 467, 765),
      L('ab-4-4', 'Subtracting with big friends', 'Borrow 1, add the complement', 'sub', 142, 87) ] },
    { id: 'ab-l5', n: 5, title: 'Combined friends & speed', blurb: 'Both friends together, longer chains', lessons: [
      L('ab-5-1', 'Combined addition', 'Big friend + small friend in one move', 'add', 66, 68),
      L('ab-5-2', 'Combined subtraction', 'Borrow and cross the 5-bead', 'sub', 134, 76),
      L('ab-5-3', 'Three-digit chains', 'Add three numbers without clearing', 'add', 458, 379),
      L('ab-5-4', 'Money sums', 'Real-life addition with paise-style care', 'add', 1275, 2486) ] },
    { id: 'ab-l6', n: 6, title: 'Multiplication on the abacus', blurb: 'Partial products on the beads', lessons: [
      L('ab-6-1', 'Times a 1-digit number', 'Build the answer part by part', 'mul', 234, 6),
      L('ab-6-2', 'Two-digit × one-digit, faster', 'Tens first, then ones', 'mul', 87, 9),
      L('ab-6-3', 'Two-digit × two-digit', 'Four partial products, one total', 'mul', 46, 37),
      L('ab-6-4', 'Checking multiplication', 'Estimate first, then exact', 'mul', 125, 48) ] },
    { id: 'ab-l7', n: 7, title: 'Division on the abacus', blurb: 'Groups, remainders, checking', lessons: [
      L('ab-7-1', 'Divide by a 1-digit number', 'Build the quotient digit by digit', 'div', 936, 8),
      L('ab-7-2', 'Division with remainder', 'What is left over, honestly', 'div', 745, 6),
      L('ab-7-3', 'Divide by a 2-digit number', 'Estimate, multiply, subtract', 'div', 1296, 24),
      L('ab-7-4', 'Checking division', 'Quotient × divisor + remainder', 'div', 2875, 25) ] },
    { id: 'ab-l8', n: 8, title: 'Decimals & mental abacus (anzan)', blurb: 'Decimal rod, visualisation training', lessons: [
      L('ab-8-1', 'The decimal point rod', 'Tenths and hundredths on beads', 'concept', 0, 0, [
        'Choose a rod as units — the dot on the bar. Rods right of it are tenths, hundredths, thousandths.',
        'With units here, this reads 12.75: 1 ten, 2 ones, 7 tenths, 5 hundredths.',
        'Adding decimals is the same bead work — just line up the units rod and never move it mid-sum.',
        'Money is decimals: ₹45.50 + ₹12.75. Practise in the level practice below.'],
        [1275, 1275, 1275, 5825]),
      L('ab-8-2', 'Adding decimals', 'Same friends, decimal places', 'add', 457, 286),
      L('ab-8-3', 'Mental abacus (anzan)', 'See beads in your mind', 'concept', 0, 0, [
        'Anzan means calculating on an abacus you only imagine. First master the real beads — speed follows.',
        'Flash practice: a number appears briefly, then hides. Picture its beads, then type it.',
        'Start with 2 digits, then 3, then chains of additions you hold in the picture.',
        'Short daily practice beats long rare sessions. Use the timed challenge for this level.'],
        [47, 47, 0, 0]),
      L('ab-8-4', 'Anzan addition chains', 'Hold the running total as a picture', 'add', 386, 257) ] }
  ];
  function lessonSteps(lesson) {
    if (lesson.kind === 'add') return addSteps(lesson.a, lesson.b);
    if (lesson.kind === 'sub') return subSteps(lesson.a, lesson.b);
    if (lesson.kind === 'mul') return mulSteps(lesson.a, lesson.b);
    if (lesson.kind === 'div') return divSteps(lesson.a, lesson.b);
    return conceptSteps(lesson.caps, lesson.values);
  }

  /* ================= quick tricks =================
     Each generator returns {q, answer, expected, steps} where
     answer is produced by the trick method and expected by
     direct arithmetic — tests assert they always agree. */
  function T(id, cat, title, how, why, gen) {
    return { id: id, cat: cat, title: title, how: how, why: why, gen: gen };
  }
  var TRICKS = [
    /* ---- multiplication ---- */
    T('qt-mul-11', 'Quick multiplication', 'Multiply by 11', 'For a 2-digit number: write the digits apart and put their sum in the middle (carry if the sum is 10+).', '11 = 10 + 1, so n×11 = n×10 + n; the middle digit is the sum of neighbours.', function (r) {
      var n = ri(r, 12, 99), a = Math.floor(n / 10), b = n % 10, s = a + b;
      var ans = s < 10 ? a * 100 + s * 10 + b : (a + 1) * 100 + (s - 10) * 10 + b;
      return { q: n + ' × 11', answer: ans, expected: n * 11, steps: [n + ' × 11: digits ' + a + ' and ' + b + ', sum = ' + s + (s >= 10 ? ' (carry 1 to the left)' : '') + '.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-9', 'Quick multiplication', 'Multiply by 9, 99, 999', '×9 = ×10 − n. ×99 = ×100 − n. ×999 = ×1000 − n.', '9, 99, 999 are each 1 less than a power of ten.', function (r) {
      var k = pick(r, [9, 99, 999]), n = ri(r, 13, k === 9 ? 98 : 87), base = k + 1;
      return { q: n + ' × ' + k, answer: n * base - n, expected: n * k, steps: [n + ' × ' + k + ' = ' + n + ' × ' + base + ' − ' + n + ' = ' + fmt(n * base) + ' − ' + n + '.', 'Answer: ' + fmt(n * k) + '.'] };
    }),
    T('qt-mul-5', 'Quick multiplication', 'Multiply by 5', '×5 = ×10 ÷ 2. Add a zero, then halve.', '5 = 10 ÷ 2.', function (r) {
      var n = ri(r, 14, 486);
      return { q: n + ' × 5', answer: (n * 10) / 2, expected: n * 5, steps: [n + ' × 10 = ' + fmt(n * 10) + ', halve it: ' + fmt(n * 10) + ' ÷ 2.', 'Answer: ' + fmt(n * 5) + '.'] };
    }),
    T('qt-mul-25', 'Quick multiplication', 'Multiply by 25', '×25 = ×100 ÷ 4. Add two zeros, quarter it.', '25 = 100 ÷ 4.', function (r) {
      var n = ri(r, 12, 164);
      return { q: n + ' × 25', answer: (n * 100) / 4, expected: n * 25, steps: [n + ' × 100 = ' + fmt(n * 100) + ', divide by 4.', 'Answer: ' + fmt(n * 25) + '.'] };
    }),
    T('qt-mul-125', 'Quick multiplication', 'Multiply by 125', '×125 = ×1000 ÷ 8. Add three zeros, halve three times.', '125 = 1000 ÷ 8.', function (r) {
      var n = ri(r, 12, 96);
      return { q: n + ' × 125', answer: (n * 1000) / 8, expected: n * 125, steps: [n + ' × 1000 = ' + fmt(n * 1000) + ', halve three times (÷8): ' + fmt(n * 500) + ' → ' + fmt(n * 250) + ' → ' + fmt(n * 125) + '.', 'Answer: ' + fmt(n * 125) + '.'] };
    }),
    T('qt-mul-15', 'Quick multiplication', 'Multiply by 15', '×15 = ×10 + half of that. Or ×30 ÷ 2.', '15 = 10 + 5, and 5 is half of 10.', function (r) {
      var n = ri(r, 12, 148);
      return { q: n + ' × 15', answer: n * 10 + n * 5, expected: n * 15, steps: [n + ' × 10 = ' + fmt(n * 10) + '; half is ' + fmt(n * 5) + '; add: ' + fmt(n * 10) + ' + ' + fmt(n * 5) + '.', 'Answer: ' + fmt(n * 15) + '.'] };
    }),
    T('qt-mul-12-19', 'Quick multiplication', 'Multiply by 12–19', 'n × (10+k) = n×10 + n×k. For 2-digit × teen: add ones×… keep it as two easy parts.', 'Splitting the teen into 10 + k uses the distributive law.', function (r) {
      var n = ri(r, 13, 89), k = ri(r, 2, 9), m = 10 + k;
      return { q: n + ' × ' + m, answer: n * 10 + n * k, expected: n * m, steps: [n + ' × ' + m + ' = ' + n + ' × 10 + ' + n + ' × ' + k + ' = ' + fmt(n * 10) + ' + ' + fmt(n * k) + '.', 'Answer: ' + fmt(n * m) + '.'] };
    }),
    T('qt-mul-near100', 'Quick multiplication', 'Near 100 (Vedic-style)', 'Both numbers near 100: write deficits below 100, cross-subtract, multiply deficits for the last two digits.', 'Authored Vedic-style base method: (100−a)(100−b) = 100(100−a−b) + ab.', function (r) {
      var a = ri(r, 2, 14), b = ri(r, 2, 14), x = 100 - a, y = 100 - b;
      var ans = (x - b) * 100 + a * b;
      return { q: x + ' × ' + y, answer: ans, expected: x * y, steps: ['Deficits from 100: ' + a + ' and ' + b + '. Cross-subtract: ' + x + ' − ' + b + ' = ' + (x - b) + '.', 'Multiply deficits: ' + a + ' × ' + b + ' = ' + (a * b) + ' (last two digits, pad with 0 if needed).', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-near1000', 'Quick multiplication', 'Near 1000 (Vedic-style)', 'Same base idea with 1000: cross-subtract deficits, deficit product fills the last three digits.', 'Authored Vedic-style base method with base 1000.', function (r) {
      var a = ri(r, 3, 28), b = ri(r, 3, 28), x = 1000 - a, y = 1000 - b;
      var ans = (x - b) * 1000 + a * b;
      return { q: x + ' × ' + y, answer: ans, expected: x * y, steps: ['Deficits: ' + a + ' and ' + b + '. Cross-subtract: ' + x + ' − ' + b + ' = ' + (x - b) + '.', 'Deficit product ' + a + ' × ' + b + ' = ' + (a * b) + ' fills three digits.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-sq5', 'Quick multiplication', 'Square numbers ending in 5', 'For n5: multiply n × (n+1), then write 25 after it. 65² → 6×7=42 → 4225.', '(10n+5)² = 100n(n+1) + 25.', function (r) {
      var n = ri(r, 2, 19), x = n * 10 + 5, ans = n * (n + 1) * 100 + 25;
      return { q: x + '²', answer: ans, expected: x * x, steps: [x + '²: ' + n + ' × ' + (n + 1) + ' = ' + (n * (n + 1)) + ', write 25 after it.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-sq-base', 'Quick multiplication', 'Square near a base (Vedic-style)', 'Near 50 or 100: (base+d)² = base² + 2·base·d + d² — one easy line.', 'Authored Vedic-style expansion of (base + d)².', function (r) {
      var base = pick(r, [50, 100]), d = ri(r, 2, 12) * pick(r, [1, -1]), x = base + d;
      var ans = base * base + 2 * base * d + d * d;
      return { q: x + '²', answer: ans, expected: x * x, steps: [x + ' = ' + base + (d >= 0 ? ' + ' : ' − ') + Math.abs(d) + '. Square: ' + fmt(base * base) + (d >= 0 ? ' + ' : ' − ') + fmt(Math.abs(2 * base * d)) + ' + ' + (d * d) + '.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-double-half', 'Quick multiplication', 'Doubling & halving', 'Halve one number, double the other, repeat until easy. 16 × 35 → 8 × 70 → 4 × 140.', 'The product stays the same: (a÷2)(b×2) = ab.', function (r) {
      var a = pick(r, [12, 14, 16, 18, 24, 28, 32, 36, 44, 48]), b = ri(r, 15, 85);
      var a1 = a / 2, b1 = b * 2;
      return { q: a + ' × ' + b, answer: a1 * b1, expected: a * b, steps: ['Halve ' + a + ' → ' + a1 + ', double ' + b + ' → ' + b1 + '.', a1 + ' × ' + b1 + ' = ' + fmt(a1 * b1) + '.', 'Answer: ' + fmt(a * b) + '.'] };
    }),
    T('qt-mul-cross', 'Quick multiplication', 'Cross-multiply 2-digit × 2-digit', 'Ones×ones, cross products added, tens×tens — carry as you go.', 'It is (10a+b)(10c+d) expanded in columns.', function (r) {
      var x = ri(r, 23, 89), y = ri(r, 23, 89);
      var a = Math.floor(x / 10), b = x % 10, c = Math.floor(y / 10), d = y % 10;
      var ans = a * c * 100 + (a * d + b * c) * 10 + b * d;
      return { q: x + ' × ' + y, answer: ans, expected: x * y, steps: ['Ones: ' + b + '×' + d + ' = ' + (b * d) + '. Cross: ' + a + '×' + d + ' + ' + b + '×' + c + ' = ' + (a * d + b * c) + '. Tens: ' + a + '×' + c + ' = ' + (a * c) + '.', 'Combine with carries: ' + fmt(a * c * 100) + ' + ' + fmt((a * d + b * c) * 10) + ' + ' + (b * d) + '.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-101', 'Quick multiplication', 'Multiply by 101 / 1001', '×101: write the number twice (pad to 2 digits). 47 × 101 = 4747.', '101 = 100 + 1, so the number repeats in hundreds.', function (r) {
      var n = ri(r, 12, 98);
      return { q: n + ' × 101', answer: n * 100 + n, expected: n * 101, steps: [n + ' × 101 = ' + n + '00 + ' + n + '.', 'Answer: ' + fmt(n * 101) + ' — the number written twice.'] };
    }),
    T('qt-mul-percent', 'Quick multiplication', 'Percentages fast', '10% is ÷10, 5% is half of that, 1% is ÷100. Build any percent from parts. Swap trick: a% of b = b% of a.', 'Percent means per hundred; swapping works because a×b÷100 is symmetric.', function (r) {
      var p = pick(r, [5, 10, 15, 20, 25, 40, 60, 75]), n = ri(r, 4, 60) * 20;
      var ans = n * p / 100;
      return { q: p + '% of ' + n, answer: ans, expected: n * p / 100, steps: ['10% of ' + n + ' = ' + (n / 10) + '. Build ' + p + '% from 10%, 5% and 1% parts — or swap: ' + p + '% of ' + n + ' = ' + n + '% of ' + p + '.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    T('qt-mul-4-8', 'Quick multiplication', 'Multiply by 4 and 8', '×4 = double, double. ×8 = double three times.', '4 = 2² and 8 = 2³.', function (r) {
      var n = ri(r, 23, 247), k = pick(r, [4, 8]);
      var chain = [n * 2, n * 4]; if (k === 8) chain.push(n * 8);
      return { q: n + ' × ' + k, answer: chain[chain.length - 1], expected: n * k, steps: ['Double repeatedly: ' + n + ' → ' + chain.map(fmt).join(' → ') + '.', 'Answer: ' + fmt(n * k) + '.'] };
    }),
    T('qt-mul-3digit-11', 'Quick multiplication', 'Three-digit × 11', 'Keep first and last digits; middle digits are neighbour sums (carry left).', 'Same neighbour-sum idea as 2-digit ×11, extended.', function (r) {
      var n = ri(r, 123, 789);
      return { q: n + ' × 11', answer: n * 10 + n, expected: n * 11, steps: [n + ' × 11 = ' + fmt(n * 10) + ' + ' + n + ' — or neighbour sums digit by digit.', 'Answer: ' + fmt(n * 11) + '.'] };
    }),
    T('qt-mul-diff-sq', 'Quick multiplication', 'Difference of squares', 'Numbers equally far from a round middle: (m−d)(m+d) = m² − d². 48 × 52 = 50² − 2².', '(m−d)(m+d) = m² − d².', function (r) {
      var m = pick(r, [50, 60, 100, 200]), d = ri(r, 2, 12);
      var ans = m * m - d * d;
      return { q: (m - d) + ' × ' + (m + d), answer: ans, expected: (m - d) * (m + d), steps: ['Middle is ' + m + ', distance ' + d + ': ' + m + '² − ' + d + '² = ' + fmt(m * m) + ' − ' + (d * d) + '.', 'Answer: ' + fmt(ans) + '.'] };
    }),
    /* ---- division ---- */
    T('qt-div-5', 'Quick division', 'Divide by 5', '÷5 = ×2 ÷ 10. Double it, move the decimal one place.', '5 = 10 ÷ 2, so dividing by 5 is multiplying by 2/10.', function (r) {
      var n = ri(r, 23, 487);
      return { q: n + ' ÷ 5', answer: (n * 2) / 10, expected: n / 5, steps: [n + ' × 2 = ' + (n * 2) + ', then ÷10 → ' + fmt(n / 5) + '.', 'Answer: ' + fmt(n / 5) + '.'] };
    }),
    T('qt-div-25', 'Quick division', 'Divide by 25', '÷25 = ×4 ÷ 100.', '25 = 100 ÷ 4.', function (r) {
      var n = ri(r, 13, 96) * 25 + pick(r, [0, 0, 25, 50]);
      return { q: fmt(n) + ' ÷ 25', answer: (n * 4) / 100, expected: n / 25, steps: [fmt(n) + ' × 4 = ' + fmt(n * 4) + ', then ÷100.', 'Answer: ' + fmt(n / 25) + '.'] };
    }),
    T('qt-div-50', 'Quick division', 'Divide by 50', '÷50 = ×2 ÷ 100.', '50 = 100 ÷ 2.', function (r) {
      var n = ri(r, 14, 98) * 50;
      return { q: fmt(n) + ' ÷ 50', answer: (n * 2) / 100, expected: n / 50, steps: [fmt(n) + ' × 2 = ' + fmt(n * 2) + ', then ÷100.', 'Answer: ' + fmt(n / 50) + '.'] };
    }),
    T('qt-div-125', 'Quick division', 'Divide by 125', '÷125 = ×8 ÷ 1000.', '125 = 1000 ÷ 8.', function (r) {
      var n = ri(r, 12, 88) * 125;
      return { q: fmt(n) + ' ÷ 125', answer: (n * 8) / 1000, expected: n / 125, steps: [fmt(n) + ' × 8 = ' + fmt(n * 8) + ', then ÷1000.', 'Answer: ' + fmt(n / 125) + '.'] };
    }),
    T('qt-div-9', 'Quick division', 'Divide by 9 & digit sums', 'Digit sum tells divisibility by 9 (and 3). Quotient digits build from running sums.', 'A number and its digit sum leave the same remainder on division by 9.', function (r) {
      var q = ri(r, 23, 98), n = q * 9;
      var ds = String(n).split('').reduce(function (s, c) { return s + Number(c); }, 0);
      return { q: n + ' ÷ 9', answer: q, expected: n / 9, steps: ['Digit sum of ' + n + ' is ' + ds + ' — divisible by 9, so ' + n + ' is too.', n + ' ÷ 9: think ' + n + ' ÷ 10 ≈ ' + Math.floor(n / 10) + ', adjust up. Exact answer below.', 'Answer: ' + q + '.'] };
    }),
    T('qt-div-4-8', 'Quick division', 'Divide by 4 and 8', '÷4 = halve, halve. ÷8 = halve three times.', '4 = 2², 8 = 2³.', function (r) {
      var k = pick(r, [4, 8]), q = ri(r, 23, 187), n = q * k;
      var chain = [n / 2, n / 4]; if (k === 8) chain.push(n / 8);
      return { q: fmt(n) + ' ÷ ' + k, answer: chain[chain.length - 1], expected: n / k, steps: ['Halve repeatedly: ' + fmt(n) + ' → ' + chain.map(fmt).join(' → ') + '.', 'Answer: ' + fmt(q) + '.'] };
    }),
    T('qt-div-rules', 'Quick division', 'Divisibility rules 2–11', '2: even. 3/9: digit sum. 4: last two digits. 5: ends 0/5. 6: 2 and 3. 8: last three. 10: ends 0. 11: alternating digit sum.', 'Place-value remainders make these tests exact.', function (r) {
      var d = pick(r, [3, 4, 6, 9, 11]), q = ri(r, 24, 160), n = q * d;
      return { q: 'Is ' + fmt(n) + ' divisible by ' + d + '? If yes, ' + fmt(n) + ' ÷ ' + d + ' = ?', answer: q, expected: n / d, steps: ['Apply the rule for ' + d + ' to ' + fmt(n) + ' — it passes, so divide exactly.', 'Answer: yes, ' + fmt(q) + '.'] };
    }),
    T('qt-div-chunk', 'Quick division', 'Long division by chunking', 'Subtract easy multiples of the divisor (×100, ×10, ×5…) and add the chunks.', 'Division is repeated subtraction of groups; big chunks finish faster.', function (r) {
      var d = pick(r, [12, 15, 16, 18, 24, 25]), q = ri(r, 34, 96), n = d * q;
      var c1 = Math.floor(q / 10) * 10, c2 = q - c1;
      return { q: fmt(n) + ' ÷ ' + d, answer: c1 + c2, expected: n / d, steps: [c1 + ' groups of ' + d + ' = ' + fmt(c1 * d) + '; remainder ' + fmt(n - c1 * d) + '.', 'Remainder is ' + c2 + ' more groups. Total ' + c1 + ' + ' + c2 + '.', 'Answer: ' + q + '.'] };
    }),
    T('qt-div-simplify', 'Quick division', 'Simplify fractions fast', 'Divide top and bottom by common factors (2, 3, 5…) until none remain — the HCF in one go if you spot it.', 'Equal division keeps the fraction value unchanged.', function (r) {
      var a = ri(r, 3, 17), b = a + ri(r, 2, 14), k = pick(r, [6, 8, 9, 12, 15]);
      return { q: 'Simplify ' + (a * k) + '/' + (b * k) + ' — numerator of simplest form?', answer: a, expected: a, steps: ['Both divide by ' + k + ': ' + (a * k) + '÷' + k + ' = ' + a + ', ' + (b * k) + '÷' + k + ' = ' + b + '.', 'Simplest form: ' + a + '/' + b + '. Numerator: ' + a + '.'] };
    }),
    T('qt-div-percent', 'Quick division', 'What percent is it?', 'a out of b as a percent = a÷b × 100. Use friendly fractions: 1/4=25%, 1/8=12.5%, 3/4=75%.', 'Percent is the fraction scaled to denominator 100.', function (r) {
      var pair = pick(r, [[1, 4], [3, 4], [1, 8], [3, 8], [1, 5], [2, 5], [1, 20], [9, 20]]);
      var k = ri(r, 3, 24), a = pair[0] * k, b = pair[1] * k, ans = a / b * 100;
      return { q: a + ' out of ' + b + ' = what %?', answer: ans, expected: a / b * 100, steps: [a + '/' + b + ' simplifies to ' + pair[0] + '/' + pair[1] + ' = ' + fmt(ans) + '%.', 'Answer: ' + fmt(ans) + '%.'] };
    }),
    T('qt-div-remainder', 'Quick division', 'Remainder tricks', 'Remainder on ÷9 = digit sum mod 9. On ÷11 use alternating sum. On ÷2/5/10 read the last digit.', 'Same place-value remainder facts as divisibility rules.', function (r) {
      var n = ri(r, 213, 987), rem = n % 9;
      var ds = String(n).split('').reduce(function (s, c) { return s + Number(c); }, 0);
      return { q: 'Remainder when ' + n + ' is divided by 9?', answer: rem, expected: n % 9, steps: ['Digit sum of ' + n + ' = ' + ds + '. ' + ds + ' mod 9 = ' + rem + '.', 'Answer: remainder ' + rem + '.'] };
    }),
    T('qt-div-decimal', 'Quick division', 'Decimal division shift', 'Move both decimal points equally until the divisor is whole: 4.8 ÷ 0.6 = 48 ÷ 6.', 'Multiplying top and bottom by the same power of 10 keeps the quotient.', function (r) {
      var d = ri(r, 3, 9), q = ri(r, 6, 28), n = d * q;
      return { q: fmt(n / 10) + ' ÷ ' + fmt(d / 10), answer: q, expected: (n / 10) / (d / 10), steps: ['Shift both points one place: ' + n + ' ÷ ' + d + '.', 'Answer: ' + q + '.'] };
    }),
    T('qt-div-unitary', 'Quick division', 'Unitary method', 'Find the value of ONE first (divide), then scale up (multiply).', 'Proportional quantities scale through the unit value.', function (r) {
      var per = ri(r, 24, 96), count = pick(r, [4, 5, 6, 8, 10, 12]), want = count + ri(r, 2, 9);
      var total = per * count;
      return { q: count + ' items cost ₹' + fmt(total) + '. Cost of ' + want + ' items (₹)?', answer: per * want, expected: total / count * want, steps: ['One item: ₹' + fmt(total) + ' ÷ ' + count + ' = ₹' + per + '.', want + ' items: ₹' + per + ' × ' + want + '.', 'Answer: ₹' + fmt(per * want) + '.'] };
    }),
    T('qt-div-half-double', 'Quick division', 'Halve & double division', '÷15 = ÷3 ÷5. ÷12 = ÷3 ÷4. Split hard divisors into easy factors.', 'Dividing by a product equals dividing by each factor in turn.', function (r) {
      var pair = pick(r, [[12, 3, 4], [15, 3, 5], [18, 2, 9], [20, 2, 10], [24, 4, 6]]);
      var q = ri(r, 23, 87), n = pair[0] * q;
      return { q: fmt(n) + ' ÷ ' + pair[0], answer: (n / pair[1]) / pair[2], expected: n / pair[0], steps: ['÷' + pair[0] + ' = ÷' + pair[1] + ' then ÷' + pair[2] + ': ' + fmt(n) + ' → ' + fmt(n / pair[1]) + ' → ' + fmt(q) + '.', 'Answer: ' + q + '.'] };
    })
  ];
  function trickById(id) { for (var i = 0; i < TRICKS.length; i++) if (TRICKS[i].id === id) return TRICKS[i]; return null; }
  function levelById(id) { for (var i = 0; i < LEVELS.length; i++) if (LEVELS[i].id === id) return LEVELS[i]; return null; }
  function lessonById(id) {
    for (var i = 0; i < LEVELS.length; i++) for (var j = 0; j < LEVELS[i].lessons.length; j++)
      if (LEVELS[i].lessons[j].id === id) return { level: LEVELS[i], lesson: LEVELS[i].lessons[j] };
    return null;
  }

  /* ================= practice generation =================
     Item: {q, answer, mode:'input'|'sim'|'flash', why, ref}
     mode sim = set the number on the mini simulator;
     flash = anzan: number shows briefly, then type it. */
  function genPractice(levelId, count, seed) {
    var r = rng(seed), items = [], i, a, b;
    count = count || 10;
    for (i = 0; i < count; i++) {
      var item = null;
      switch (levelId) {
        case 'ab-l1': {
          a = pick(r, [ri(r, 12, 99), ri(r, 123, 987), ri(r, 1234, 9876), ri(r, 10203, 90807)]);
          item = { q: 'Set this number on the abacus: ' + fmt(a), answer: a, mode: 'sim',
            why: 'Read each digit onto its rod: heaven bead = 5, earth beads = 1 each.' };
          break;
        }
        case 'ab-l2': {
          if (r() < 0.5) { a = ri(r, 123, 654); b = ri(r, 111, 333); item = { q: a + ' + ' + b + ' = ?', answer: a + b, why: 'Direct moves rod by rod where beads are free.' }; }
          else { a = ri(r, 456, 987); b = ri(r, 123, 345); item = { q: a + ' − ' + b + ' = ?', answer: a - b, why: 'Remove beads rod by rod; check by adding back.' }; }
          break;
        }
        case 'ab-l3': {
          a = pick(r, [34, 43, 223, 332, 434, 243, 324]); b = pick(r, [43, 34, 121, 212, 143, 234]);
          if (r() < 0.4) { var t = a + b; item = { q: t + ' − ' + b + ' = ?', answer: a, why: 'Small friends: −4 = −5+1, −3 = −5+2.' }; }
          else item = { q: a + ' + ' + b + ' = ?', answer: a + b, why: 'Small friends: +4 = +5−1, +3 = +5−2, +2 = +5−3, +1 = +5−4.' };
          break;
        }
        case 'ab-l4': {
          a = ri(r, 46, 89); b = ri(r, 57, 98);
          if (r() < 0.4) item = { q: (a + b) + ' − ' + b + ' = ?', answer: a, why: 'Big friends: borrow 1, add the complement of 10.' };
          else item = { q: a + ' + ' + b + ' = ?', answer: a + b, why: 'Big friends: carry 1, subtract the complement of 10.' };
          break;
        }
        case 'ab-l5': {
          a = ri(r, 356, 789); b = ri(r, 267, 698);
          if (r() < 0.5) item = { q: a + ' + ' + b + ' = ?', answer: a + b, why: 'Combined friends where a carry also crosses the 5-bead.' };
          else item = { q: (a + b) + ' − ' + b + ' = ?', answer: a, why: 'Borrow, then add the complement — watch the 5-bead.' };
          break;
        }
        case 'ab-l6': {
          if (r() < 0.5) { a = ri(r, 23, 98); b = ri(r, 3, 9); }
          else { a = ri(r, 23, 67); b = ri(r, 12, 49); }
          item = { q: a + ' × ' + b + ' = ?', answer: a * b, why: 'Partial products by place, running total on the beads.' };
          break;
        }
        case 'ab-l7': {
          b = pick(r, [4, 6, 7, 8, 9, 12, 15, 24, 25]); a = b * ri(r, 24, 148);
          item = { q: fmt(a) + ' ÷ ' + b + ' = ?', answer: a / b, why: 'Build the quotient digit by digit; check quotient × divisor.' };
          break;
        }
        default: { /* ab-l8 decimals + anzan */
          if (r() < 0.5) {
            a = ri(r, 123, 987); b = ri(r, 111, 876);
            item = { q: fmt(a / 100) + ' + ' + fmt(b / 100) + ' = ?', answer: (a + b) / 100,
              why: 'Line up the units rod; hundredths add like ones.' };
          } else {
            a = pick(r, [ri(r, 23, 98), ri(r, 123, 987), ri(r, 1234, 9876)]);
            item = { q: 'Anzan flash — picture the beads, then type the number.', answer: a, mode: 'flash',
              why: 'Picture each digit as beads: heaven = 5, earth = 1s.' };
          }
        }
      }
      item.mode = item.mode || 'input';
      items.push(item);
    }
    return items;
  }
  function genTrickPractice(trickId, count, seed) {
    var t = trickById(trickId); if (!t) return [];
    var r = rng(seed), items = [];
    for (var i = 0; i < (count || 10); i++) {
      var g = t.gen(r);
      items.push({ q: g.q + ' = ?', answer: g.answer, mode: 'input',
        why: g.steps.join(' '), steps: g.steps });
    }
    return items;
  }

  /* ================= progress ================= */
  var KEY = 'ksri_abacus_v1';
  function progress() {
    try {
      var p = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (p && typeof p === 'object') {
        p.lessonsDone = p.lessonsDone || {}; p.levels = p.levels || {};
        p.tricksDone = p.tricksDone || {}; p.trickBest = p.trickBest || {};
        return p;
      }
    } catch (e) { /* fall through */ }
    return { lessonsDone: {}, levels: {}, tricksDone: {}, trickBest: {} };
  }
  var saveWarned = false;
  function saveProgress(p) {
    p.updatedAt = Date.now();
    try { localStorage.setItem(KEY, JSON.stringify(p)); saveWarned = false; return true; }
    catch (e) {
      if (!saveWarned) { saveWarned = true; toast('Abacus progress could not be saved on this phone (storage full or blocked) — it may be lost when you leave.'); }
      return false;
    }
  }
  function collectWrong(item, ref, entered) {
    if (!W.KsriMaths || !W.KsriMaths.addMistake) return;
    var correct = fmt(item.answer);
    var opts = [correct, fmt(entered), fmt(item.answer + 1), fmt(item.answer - 1)];
    var seen = {}, uniq = [];
    opts.forEach(function (o) { if (!seen[o]) { seen[o] = 1; uniq.push(o); } });
    var k = 2;
    while (uniq.length < 4) { var e = fmt(item.answer + k); if (!seen[e]) { seen[e] = 1; uniq.push(e); } k++; }
    W.KsriMaths.addMistake({
      q: item.q, options: uniq, answer: 0,
      why: (item.why || '') + ' Correct answer: ' + correct + '.',
      _ref: ref, _source: 'abacus'
    });
  }

  /* ================= state ================= */
  var view = { name: 'home' }, stack = [];
  var player = null;   /* {title, steps, i, playing, timer, speed, lessonId, bead} */
  var session = null;  /* practice/challenge session */
  var sim = digitsOf(0, SIM_RODS), simTarget = null, simDecimals = 0;
  var mini = digitsOf(0, LESSON_RODS);
  var searchQ = '';
  function stopTimers() {
    if (player && player.timer) { clearTimeout(player.timer); player.timer = null; player.playing = false; }
    if (session && session.timer) { clearInterval(session.timer); session.timer = null; }
    if (session && session.flashTimer) { clearTimeout(session.flashTimer); session.flashTimer = null; }
  }
  function go(v) { stopTimers(); stack.push(view); view = v; render(); }
  function head(title, sub) {
    return '<header class="learn-head"><button class="icon-btn" onclick="abacusBack()">' + ic('back') + '</button>' +
      '<div class="learn-head-info"><b>' + esc(title) + '</b>' + (sub ? '<span class="muted small">' + esc(sub) + '</span>' : '') + '</div></header>';
  }
  function row(name, sub, onclick, badge) {
    return '<div class="row" onclick="' + onclick + '"><div class="avatar maths-avatar">🧮</div>' +
      '<div class="body"><div class="top"><span class="name">' + esc(name) + '</span></div>' +
      '<div class="sub">' + esc(sub) + '</div></div>' +
      (badge ? '<span class="maths-chip">' + esc(badge) + '</span>' : '') + '<span>›</span></div>';
  }

  /* Soroban rendering. Beads are ellipses whose transform
     transitions, so step changes animate bead movement.
     Reduced-motion users get instant placement via CSS. */
  function sorobanSvg(digits, hi, label) {
    var rods = digits.length, w = Math.max(320, rods * 46 + 20), h = 190;
    var s = '<svg class="ab-svg" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label || 'abacus') + '">';
    s += '<rect x="4" y="6" width="' + (w - 8) + '" height="' + (h - 12) + '" rx="12" class="ab-frame"/>';
    s += '<rect x="4" y="72" width="' + (w - 8) + '" height="7" class="ab-reckbar"/>';
    for (var i = 0; i < rods; i++) {
      var x = 28 + i * 46, d = digits[i];
      if (i === hi) s += '<rect x="' + (x - 21) + '" y="10" width="42" height="' + (h - 20) + '" rx="10" class="ab-hi"/>';
      s += '<line x1="' + x + '" y1="12" x2="' + x + '" y2="' + (h - 12) + '" class="ab-rodline"/>';
      var hy = d >= 5 ? 58 : 34;
      s += '<ellipse class="ab-bead ab-heaven" cx="' + x + '" cy="34" rx="17" ry="11" style="transform:translateY(' + (hy - 34) + 'px)"/>';
      for (var b = 0; b < 4; b++) {
        var onY = 94 + b * 20, offY = 168 - (3 - b) * 20, y = b < d % 5 ? onY : offY;
        s += '<ellipse class="ab-bead ab-earth" cx="' + x + '" cy="' + offY + '" rx="17" ry="9" style="transform:translateY(' + (y - offY) + 'px)"/>';
      }
      s += '<text x="' + x + '" y="' + (h - 2) + '" class="ab-digit" text-anchor="middle">' + d + '</text>';
    }
    return s + '</svg>';
  }
  function beadButtons(digits, handler, decimals) {
    var rods = digits.length, h = '<div class="ab-sim" role="group" aria-label="abacus simulator">';
    for (var i = 0; i < rods; i++) {
      var d = digits[i], upper = d >= 5, lower = d % 5;
      var isUnits = decimals != null && i === rods - 1 - decimals;
      h += '<div class="ab-rod' + (isUnits ? ' ab-units' : '') + '">' +
        '<div class="ab-rod-name">' + esc(placeName(rods, i)) + (isUnits ? ' •' : '') + '</div>' +
        '<button class="ab-tapbead ab-tap-heaven' + (upper ? ' on' : '') + '" onclick="' + handler + '(' + i + ',5)" aria-label="' + esc(placeName(rods, i)) + ' heaven bead, worth 5">' + (upper ? '5' : '') + '</button>' +
        '<div class="ab-tapbar"></div>';
      for (var b = 1; b <= 4; b++)
        h += '<button class="ab-tapbead' + (b <= lower ? ' on' : '') + '" onclick="' + handler + '(' + i + ',' + b + ')" aria-label="' + esc(placeName(rods, i)) + ' earth bead ' + b + '"></button>';
      h += '<div class="ab-rod-digit">' + d + '</div></div>';
    }
    return h + '</div>';
  }
  function tapDigit(digits, rod, bead) {
    var d = digits[rod];
    if (bead === 5) digits[rod] = d >= 5 ? d - 5 : d + 5;
    else { var lower = d % 5; digits[rod] = (d - lower) + (lower >= bead ? bead - 1 : bead); }
  }

  /* ================= views ================= */
  function homeHtml() {
    var p = progress();
    var lessonsTotal = LEVELS.reduce(function (n, l) { return n + l.lessons.length; }, 0);
    var lessonsDone = Object.keys(p.lessonsDone).length;
    var h = head('Abacus & quick tricks', 'Complete course · animated bead lessons') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="t">Complete abacus, animated</div>' +
      '<div class="m">' + LEVELS.length + ' levels · ' + lessonsTotal + ' animated lessons (' + lessonsDone + ' done) · ' +
      TRICKS.length + ' quick multiplication &amp; division tricks. Authored for Ksri; near-base methods are labelled Vedic-style. Works offline.</div></div>';
    h += '<input class="ab-search" type="search" placeholder="Search lessons & tricks…" value="' + esc(searchQ) +
      '" oninput="abacusSearch(this.value)" aria-label="Search abacus lessons and tricks">';
    var q = searchQ.trim().toLowerCase();
    if (q) {
      h += '<div class="micro-label">Search results</div>';
      var found = 0;
      LEVELS.forEach(function (lv) {
        lv.lessons.forEach(function (ls) {
          if ((ls.title + ' ' + ls.goal + ' ' + lv.title).toLowerCase().indexOf(q) !== -1) {
            found++; h += row(ls.title, lv.title + ' · ' + ls.goal, "abacusOpenLesson('" + ls.id + "')");
          }
        });
      });
      TRICKS.forEach(function (t) {
        if ((t.title + ' ' + t.how + ' ' + t.cat).toLowerCase().indexOf(q) !== -1) {
          found++; h += row(t.title, t.cat, "abacusOpenTrick('" + t.id + "')");
        }
      });
      if (!found) h += '<div class="learn-entry"><div class="m">Nothing matches “' + esc(searchQ) + '”.</div></div>';
      return h + '</div>';
    }
    h += '<div class="micro-label">Abacus course — ' + LEVELS.length + ' levels</div>';
    h += LEVELS.map(function (lv) {
      var done = lv.lessons.filter(function (ls) { return p.lessonsDone[ls.id]; }).length;
      var best = p.levels[lv.id];
      return row('Level ' + lv.n + ': ' + lv.title,
        lv.blurb + ' · ' + done + '/' + lv.lessons.length + ' lessons' + (best ? ' · practice best ' + best.best + '/' + best.total : ''),
        "abacusOpenLevel('" + lv.id + "')", done === lv.lessons.length ? '✓ done' : '');
    }).join('');
    h += '<div class="micro-label">Simulator</div>';
    h += row('Abacus simulator — 13 rods', 'Soroban beads, set any number, challenges, decimals', "abacusOpenSim()");
    ['Quick multiplication', 'Quick division'].forEach(function (cat) {
      h += '<div class="micro-label">' + cat + ' tricks</div>';
      h += TRICKS.filter(function (t) { return t.cat === cat; }).map(function (t) {
        var best = p.trickBest[t.id];
        return row(t.title, t.how, "abacusOpenTrick('" + t.id + "')",
          p.tricksDone[t.id] ? '✓' + (best ? ' ' + best.best + '/' + best.total : '') : '');
      }).join('');
    });
    return h + '</div>';
  }
  function levelHtml(lv) {
    var p = progress(), best = p.levels[lv.id];
    var h = head('Level ' + lv.n + ': ' + lv.title, lv.blurb) + '<div class="learn-body">';
    h += lv.lessons.map(function (ls) {
      return row((p.lessonsDone[ls.id] ? '✓ ' : '') + ls.title, ls.goal, "abacusOpenLesson('" + ls.id + "')");
    }).join('');
    h += '<div class="micro-label">Practise this level</div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-primary" onclick="abacusStartPractice(\'' + lv.id + '\',false)">Practice (10)</button>' +
      '<button class="btn-outline" onclick="abacusStartPractice(\'' + lv.id + '\',true)">⏱ Timed challenge 60s</button></div>';
    if (best) h += '<div class="learn-entry"><div class="m">Practice best: ' + best.best + '/' + best.total + ' · attempts: ' + (best.attempts || 1) + '</div></div>';
    h += '<div class="maths-actions"><button class="btn-outline" onclick="abacusOpenSim()">Open simulator</button></div>';
    return h + '</div>';
  }
  function lessonHtml(found) {
    var ls = found.lesson, p = progress();
    var h = head(ls.title, 'Level ' + found.level.n + ': ' + found.level.title) + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="t">Goal</div><div class="m">' + esc(ls.goal) + '</div></div>';
    h += '<div class="ab-stage">' + sorobanSvg(lessonSteps(ls)[0].digits, -1, ls.title) + '</div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-primary" onclick="abacusPlayLesson(\'' + ls.id + '\')">▶ Animated lesson</button>' +
      '<button class="btn-outline" onclick="abacusListenLesson(\'' + ls.id + '\')">' + ic('volume') + ' Listen</button>' +
      '<button class="btn-outline" onclick="abacusStartPractice(\'' + found.level.id + '\',false)">Practice level</button>' +
      '<button class="btn-outline" onclick="abacusToggleLessonDone(\'' + ls.id + '\')">' +
      (p.lessonsDone[ls.id] ? '✓ Completed — undo' : 'Mark complete') + '</button></div>';
    return h + '</div>';
  }
  function playerHtml() {
    var step = player.steps[player.i], last = player.i >= player.steps.length - 1;
    var h = head(player.title, 'Step ' + (player.i + 1) + ' of ' + player.steps.length) + '<div class="learn-body">';
    if (player.bead) {
      h += '<div class="ab-stage">' + sorobanSvg(step.digits, step.hi, player.title) + '</div>';
      h += '<div class="maths-formula">Beads show: ' + fmt(digitsValue(step.digits)) + '</div>';
    } else {
      h += '<div class="ab-trickstage"><div class="ab-trickformula">' + esc(step.formula || player.title) + '</div></div>';
    }
    h += '<div class="learn-entry"><div class="m" style="font-size:16px">' + esc(step.cap) + '</div></div>';
    h += '<div class="ab-dots">' + player.steps.map(function (_, i) {
      return '<button class="ab-dot' + (i === player.i ? ' on' : '') + '" onclick="abacusPlayerGo(' + i + ')" aria-label="Step ' + (i + 1) + '"></button>';
    }).join('') + '</div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-outline" onclick="abacusPlayerStep(-1)">← Prev</button>' +
      '<button class="btn-primary" onclick="abacusPlayerToggle()">' + (player.playing ? '⏸ Pause' : (last ? '↻ Replay' : '▶ Play')) + '</button>' +
      '<button class="btn-outline" onclick="abacusPlayerStep(1)">Next →</button></div>';
    h += '<div class="maths-actions">' +
      [0.75, 1, 1.5].map(function (sp) {
        return '<button class="btn-outline' + (player.speed === sp ? ' maths-sel' : '') + '" onclick="abacusPlayerSpeed(' + sp + ')">' + sp + '×</button>';
      }).join('') +
      '<button class="btn-outline" onclick="abacusPlayerListen()">' + ic('volume') + ' Listen</button>' +
      '<button class="btn-outline" onclick="abacusPlayerRestart()">Restart</button></div>';
    if (last && player.lessonId)
      h += '<div class="maths-actions"><button class="btn-primary" onclick="abacusFinishLesson()">✓ Finish & mark complete</button></div>';
    return h + '</div>';
  }
  function simHtml() {
    var value = digitsValue(sim) / Math.pow(10, simDecimals);
    var h = head('Abacus simulator', '13 rods · soroban beads · tap to move') + '<div class="learn-body">';
    h += '<div class="learn-entry"><div class="m">Heaven bead (top) = 5, earth beads = 1 each. Beads count when they touch the bar. The • rod is units when decimals are on.</div></div>';
    h += '<div class="ab-simwrap">' + beadButtons(sim, 'abacusSimTap', simDecimals) + '</div>';
    h += '<div class="maths-formula">Number: ' + fmt(value) + '</div>';
    if (simTarget != null)
      h += '<div class="learn-entry"><div class="t">Challenge: make ' + fmt(simTarget) + '</div><div class="m">' +
        (value === simTarget ? '✓ Correct — well done!' : 'Keep tapping beads…') + '</div></div>';
    h += '<div class="ab-setrow"><input type="number" inputmode="decimal" step="any" id="ab-set-input" class="maths-guided-input" placeholder="Type a number to set" aria-label="Number to set on abacus">' +
      '<button class="btn-primary" onclick="abacusSimSet(document.getElementById(\'ab-set-input\').value)">Set number</button></div>';
    h += '<div class="micro-label">Decimal places</div><div class="maths-actions">' +
      [0, 1, 2, 3].map(function (d) {
        return '<button class="btn-outline' + (simDecimals === d ? ' maths-sel' : '') + '" onclick="abacusSimDecimals(' + d + ')">' + d + '</button>';
      }).join('') + '</div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-outline" onclick="abacusSimClear()">Clear</button>' +
      '<button class="btn-outline" onclick="abacusSimChallenge()">New challenge</button>' +
      '<button class="btn-outline" onclick="abacusSimListen()">' + ic('volume') + ' Read number</button></div>';
    return h + '</div>';
  }
  function trickHtml(t) {
    var p = progress(), best = p.trickBest[t.id];
    var example = t.gen(rng(4242));
    var h = head(t.title, t.cat) + '<div class="learn-body">';
    h += '<div class="micro-label">How it works</div><div class="learn-entry"><div class="m" style="font-size:15px">' + esc(t.how) + '</div></div>';
    h += '<div class="micro-label">Worked example</div><div class="maths-formula">' + esc(example.q) + ' = ' + fmt(example.answer) + '</div>';
    h += example.steps.map(function (s) { return '<div class="learn-entry"><div class="m">' + esc(s) + '</div></div>'; }).join('');
    h += '<div class="micro-label">Why it works</div><div class="learn-entry"><div class="m">' + esc(t.why) + '</div></div>';
    if (best) h += '<div class="learn-entry"><div class="m">Practice best: ' + best.best + '/' + best.total + '</div></div>';
    h += '<div class="maths-actions">' +
      '<button class="btn-primary" onclick="abacusPlayTrick(\'' + t.id + '\')">▶ Animated example</button>' +
      '<button class="btn-outline" onclick="abacusStartTrickPractice(\'' + t.id + '\',false)">Practice (10)</button>' +
      '<button class="btn-outline" onclick="abacusStartTrickPractice(\'' + t.id + '\',true)">⏱ Timed 60s</button>' +
      '<button class="btn-outline" onclick="abacusListenTrick(\'' + t.id + '\')">' + ic('volume') + ' Listen</button></div>';
    return h + '</div>';
  }
  function sessionHtml() {
    var s = session;
    var h = head(s.title, (s.timed ? '⏱ ' + Math.max(0, s.left) + 's · ' : '') +
      'Question ' + Math.min(s.i + 1, s.items.length) + ' of ' + s.items.length + ' · score ' + s.score) + '<div class="learn-body">';
    if (s.done) {
      h += '<div class="maths-formula">' + (s.timed && s.left <= 0 ? 'Time up! ' : 'Finished! ') +
        'Score: ' + s.score + '/' + s.items.length + '</div>';
      if (s.mistakes) h += '<div class="learn-entry"><div class="m">' + s.mistakes + ' wrong answer(s) saved to your Mistake Notebook to retry.</div></div>';
      h += '<div class="maths-actions"><button class="btn-primary" onclick="abacusSessionAgain()">Practice again</button>' +
        '<button class="btn-outline" onclick="abacusBack()">Back</button></div></div>';
      return h;
    }
    var item = s.items[s.i];
    if (item.mode === 'flash' && !s.flashHidden) {
      h += '<div class="ab-flash">' + fmt(item.answer) + '</div>' +
        '<div class="learn-entry"><div class="m">Picture these beads… it hides in a moment.</div></div>' +
        '<div class="maths-actions"><button class="btn-primary" onclick="abacusFlashHide()">Hide & answer</button></div></div>';
      return h;
    }
    h += '<div class="learn-entry"><div class="t" style="font-size:19px">' + esc(item.q) + '</div></div>';
    if (item.mode === 'sim') {
      h += '<div class="ab-simwrap">' + beadButtons(mini, 'abacusMiniTap', 0) + '</div>';
      h += '<div class="maths-formula">Beads show: ' + fmt(digitsValue(mini)) + '</div>';
    }
    if (s.feedback)
      h += '<div class="learn-entry ' + (s.feedbackRight ? 'maths-feedback-right' : 'maths-feedback-wrong') +
        '"><div class="m">' + esc(s.feedback) + '</div></div>';
    if (!s.answered) {
      if (item.mode === 'sim') {
        h += '<div class="maths-actions"><button class="btn-primary" onclick="abacusSessionCheckSim()">Check beads</button>' +
          '<button class="btn-outline" onclick="abacusMiniClear()">Clear beads</button></div>';
      } else {
        h += '<div class="ab-setrow"><input type="number" inputmode="decimal" step="any" id="ab-answer-input" class="maths-guided-input" placeholder="Your answer" aria-label="Your answer">' +
          '<button class="btn-primary" onclick="abacusSessionCheck(document.getElementById(\'ab-answer-input\').value)">Check</button></div>';
      }
    } else {
      h += '<div class="maths-actions"><button class="btn-primary" onclick="abacusSessionNext()">' +
        (s.i >= s.items.length - 1 ? 'See score' : 'Next question') + '</button></div>';
    }
    return h + '</div>';
  }

  function render() {
    var e = el(); if (!e) return;
    /* Speech-bar re-renders must not wipe typing mid-answer. */
    var ae = document.activeElement;
    if (ae && (ae.id === 'ab-answer-input' || ae.id === 'ab-set-input') && e.innerHTML) return;
    var h;
    switch (view.name) {
      case 'level': h = levelHtml(levelById(view.id)); break;
      case 'lesson': h = lessonHtml(lessonById(view.id)); break;
      case 'player': h = playerHtml(); break;
      case 'sim': h = simHtml(); break;
      case 'trick': h = trickHtml(trickById(view.id)); break;
      case 'session': h = sessionHtml(); break;
      default: h = homeHtml();
    }
    e.innerHTML = h;
    if (view.name === 'home' && searchQ) {
      var inp = e.querySelector ? e.querySelector('.ab-search') : null;
      if (inp && document.activeElement !== inp) { /* keep keyboard behaviour simple */ }
    }
  }

  /* ================= player / session logic ================= */
  function scheduleStep() {
    if (!player || !player.playing) return;
    if (player.timer) clearTimeout(player.timer);
    var cap = player.steps[player.i].cap || '';
    var ms = Math.max(1600, Math.min(5200, cap.length * 55)) / (player.speed || 1);
    player.timer = setTimeout(function () {
      if (!player || !player.playing) return;
      if (player.i >= player.steps.length - 1) { player.playing = false; render(); return; }
      player.i++; render(); scheduleStep();
    }, ms);
  }
  function startPlayer(title, steps, bead, lessonId, trickId) {
    stopTimers();
    player = { title: title, steps: steps, i: 0, playing: true, timer: null, speed: 1, bead: bead, lessonId: lessonId || null, trickId: trickId || null };
    go({ name: 'player' });
    player.playing = true; render(); scheduleStep();
  }
  function startSession(title, items, ref, kind, refId, timed) {
    stopTimers();
    session = { title: title, items: items, i: 0, score: 0, answered: false, feedback: '',
      feedbackRight: false, done: false, mistakes: 0, ref: ref, kind: kind, refId: refId,
      timed: !!timed, left: timed ? 60 : 0, timer: null, flashHidden: false, flashTimer: null };
    mini = digitsOf(0, LESSON_RODS);
    if (view.name === 'session') render(); else go({ name: 'session' });
    armFlash(); armTimer();
  }
  function armFlash() {
    if (!session || session.done) return;
    var item = session.items[session.i];
    if (item && item.mode === 'flash' && !session.flashHidden) {
      if (session.flashTimer) clearTimeout(session.flashTimer);
      session.flashTimer = setTimeout(function () {
        if (session && view.name === 'session') { session.flashHidden = true; render(); }
      }, 2600);
    }
  }
  function armTimer() {
    if (!session || !session.timed) return;
    if (session.timer) clearInterval(session.timer);
    session.timer = setInterval(function () {
      if (!session) return;
      session.left--;
      if (session.left <= 0) {
        clearInterval(session.timer); session.timer = null;
        if (!session.done) { session.done = true; finishSession(); }
      }
      if (view.name === 'session') render();
    }, 1000);
  }
  function finishSession() {
    var p = progress(), s = session;
    if (s.kind === 'level') {
      var cur = p.levels[s.refId] || { best: 0, total: s.items.length, attempts: 0 };
      cur.best = Math.max(cur.best || 0, s.score); cur.total = s.items.length;
      cur.attempts = (cur.attempts || 0) + 1; p.levels[s.refId] = cur;
    } else if (s.kind === 'trick') {
      var tb = p.trickBest[s.refId] || { best: 0, total: s.items.length, attempts: 0 };
      tb.best = Math.max(tb.best || 0, s.score); tb.total = s.items.length;
      tb.attempts = (tb.attempts || 0) + 1; p.trickBest[s.refId] = tb;
      p.tricksDone[s.refId] = true;
    }
    saveProgress(p);
  }
  function answerSession(entered) {
    var s = session; if (!s || s.done || s.answered) return;
    var item = s.items[s.i];
    s.answered = true;
    if (Math.abs(entered - item.answer) <= 0.011) {
      s.score++; s.feedbackRight = true;
      s.feedback = '✓ Correct — ' + fmt(item.answer) + '. ' + (item.why || '');
    } else {
      s.feedbackRight = false;
      s.feedback = '✗ Not quite — answer is ' + fmt(item.answer) + '. ' + (item.why || '') +
        ' Saved to your Mistake Notebook.';
      collectWrong(item, s.ref, entered); s.mistakes++;
    }
    render();
  }

  var api = {
    active: false,
    open: function (target) {
      api.active = true; stack = []; searchQ = '';
      view = target === 'sim' ? { name: 'sim' } : target === 'tricks' ? { name: 'home' } : { name: 'home' };
      render();
    },
    render: render,
    back: function () {
      stopTimers();
      if (W.stopLearningSpeech) { try { W.stopLearningSpeech(); } catch (e) { /* ignore */ } }
      if (stack.length) { view = stack.pop(); render(); armFlash(); return true; }
      api.active = false; return false;
    },
    /* Exposed for tests: exact counts + arithmetic engines. */
    _test: {
      LEVELS: LEVELS, TRICKS: TRICKS, lessonSteps: lessonSteps,
      addSteps: addSteps, subSteps: subSteps, mulSteps: mulSteps, divSteps: divSteps,
      digitsOf: digitsOf, digitsValue: digitsValue, tapDigit: tapDigit,
      genPractice: genPractice, genTrickPractice: genTrickPractice,
      sorobanSvg: sorobanSvg, progress: progress, saveProgress: saveProgress,
      state: function () { return { view: view, player: player, session: session, sim: sim }; }
    }
  };
  W.KsriAbacus = api;

  /* Inline handlers (global, like the rest of the app). */
  W.abacusBack = function () {
    if (!api.back() && W.KsriMaths) W.KsriMaths.render();
  };
  W.abacusSearch = function (v) {
    searchQ = String(v || '');
    var e = el(); if (!e) return;
    /* Re-render but restore focus + caret so typing continues. */
    render();
    var inp = e.querySelector ? e.querySelector('.ab-search') : null;
    if (inp && inp.focus) {
      inp.focus();
      try { inp.setSelectionRange(searchQ.length, searchQ.length); } catch (err) { /* ignore */ }
    }
  };
  W.abacusOpenLevel = function (id) { if (levelById(id)) go({ name: 'level', id: id }); };
  W.abacusOpenLesson = function (id) { if (lessonById(id)) go({ name: 'lesson', id: id }); };
  W.abacusOpenTrick = function (id) { if (trickById(id)) go({ name: 'trick', id: id }); };
  W.abacusOpenSim = function () { go({ name: 'sim' }); };
  W.abacusToggleLessonDone = function (id) {
    var p = progress();
    if (p.lessonsDone[id]) delete p.lessonsDone[id]; else p.lessonsDone[id] = true;
    saveProgress(p); render();
  };
  W.abacusPlayLesson = function (id) {
    var f = lessonById(id); if (!f) return;
    startPlayer(f.lesson.title, lessonSteps(f.lesson), true, id, null);
  };
  W.abacusListenLesson = function (id) {
    var f = lessonById(id); if (!f || !W.speakLearningText) return;
    W.speakLearningText(f.lesson.title + '. ' + f.lesson.goal + '. ' +
      lessonSteps(f.lesson).map(function (s) { return s.cap; }).join(' '));
  };
  W.abacusPlayTrick = function (id) {
    var t = trickById(id); if (!t) return;
    var g = t.gen(rng(Math.floor(Math.random() * 1e9)));
    var steps = [{ cap: t.title + '. ' + t.how, formula: t.title }];
    g.steps.forEach(function (s) { steps.push({ cap: s, formula: g.q + ' = ' + fmt(g.answer) }); });
    steps.push({ cap: 'Why it works: ' + t.why, formula: g.q + ' = ' + fmt(g.answer) });
    startPlayer(t.title, steps, false, null, id);
  };
  W.abacusListenTrick = function (id) {
    var t = trickById(id); if (!t || !W.speakLearningText) return;
    W.speakLearningText(t.title + '. ' + t.how + ' Why it works: ' + t.why);
  };
  W.abacusPlayerToggle = function () {
    if (!player) return;
    if (player.playing) { stopTimers(); render(); return; }
    if (player.i >= player.steps.length - 1) player.i = 0;
    player.playing = true; render(); scheduleStep();
  };
  W.abacusPlayerStep = function (d) {
    if (!player) return; stopTimers();
    player.i = Math.max(0, Math.min(player.steps.length - 1, player.i + d)); render();
  };
  W.abacusPlayerGo = function (i) {
    if (!player) return; stopTimers();
    player.i = Math.max(0, Math.min(player.steps.length - 1, i)); render();
  };
  W.abacusPlayerSpeed = function (sp) {
    if (!player) return;
    player.speed = sp; render();
    if (player.playing) scheduleStep();
  };
  W.abacusPlayerRestart = function () {
    if (!player) return; stopTimers();
    player.i = 0; player.playing = true; render(); scheduleStep();
  };
  W.abacusPlayerListen = function () {
    if (player && W.speakLearningText)
      W.speakLearningText(player.title + '. ' + player.steps.map(function (s) { return s.cap; }).join(' '));
  };
  W.abacusFinishLesson = function () {
    if (!player || !player.lessonId) return;
    var p = progress(); p.lessonsDone[player.lessonId] = true; saveProgress(p);
    toast('Lesson complete ✓');
    W.abacusBack();
  };
  /* Simulator */
  W.abacusSimTap = function (rod, bead) { tapDigit(sim, rod, bead); render(); };
  W.abacusSimClear = function () { sim = digitsOf(0, SIM_RODS); simTarget = null; render(); };
  W.abacusSimChallenge = function () {
    simDecimals = 0;
    simTarget = pick(rng(), [ri(rng(), 23, 98), ri(rng(), 123, 987), ri(rng(), 1234, 98765), ri(rng(), 123456, 9876543)]);
    sim = digitsOf(0, SIM_RODS); render();
  };
  W.abacusSimDecimals = function (d) { simDecimals = d; render(); };
  W.abacusSimSet = function (value) {
    var num = Number(String(value == null ? '' : value).replace(/[,₹\s]/g, ''));
    if (!isFinite(num) || num < 0) { toast('Type a number to set on the abacus'); return; }
    var scaled = Math.round(num * Math.pow(10, simDecimals));
    if (scaled >= Math.pow(10, SIM_RODS)) { toast('That number needs more than 13 rods'); return; }
    sim = digitsOf(scaled, SIM_RODS); render();
  };
  W.abacusSimListen = function () {
    if (W.speakLearningText)
      W.speakLearningText('The abacus shows ' + fmt(digitsValue(sim) / Math.pow(10, simDecimals)) + '.');
  };
  /* Practice sessions */
  W.abacusStartPractice = function (levelId, timed) {
    var lv = levelById(levelId); if (!lv) return;
    startSession('Level ' + lv.n + ' practice — ' + lv.title, genPractice(levelId, 10),
      { kind: 'abacus-level', id: levelId, title: 'Abacus Level ' + lv.n + ': ' + lv.title },
      'level', levelId, timed);
  };
  W.abacusStartTrickPractice = function (trickId, timed) {
    var t = trickById(trickId); if (!t) return;
    startSession(t.title + ' practice', genTrickPractice(trickId, 10),
      { kind: 'abacus-trick', id: trickId, title: t.title }, 'trick', trickId, timed);
  };
  W.abacusSessionAgain = function () {
    if (!session) return;
    if (session.kind === 'level') W.abacusStartPractice(session.refId, session.timed);
    else W.abacusStartTrickPractice(session.refId, session.timed);
  };
  W.abacusSessionCheck = function (value) {
    var num = Number(String(value == null ? '' : value).replace(/[,₹%\s]/g, ''));
    if (!isFinite(num) || String(value).trim() === '') { toast('Type your answer, then tap Check'); return; }
    answerSession(num);
  };
  W.abacusMiniTap = function (rod, bead) { tapDigit(mini, rod, bead); render(); };
  W.abacusMiniClear = function () { mini = digitsOf(0, LESSON_RODS); render(); };
  W.abacusSessionCheckSim = function () { answerSession(digitsValue(mini)); };
  W.abacusFlashHide = function () {
    if (session) { session.flashHidden = true; render(); }
  };
  W.abacusSessionNext = function () {
    if (!session) return;
    session.i++; session.answered = false; session.feedback = ''; session.flashHidden = false;
    mini = digitsOf(0, LESSON_RODS);
    if (session.i >= session.items.length) {
      session.done = true;
      if (session.timer) { clearInterval(session.timer); session.timer = null; }
      finishSession();
    }
    render(); armFlash();
  };
})();
