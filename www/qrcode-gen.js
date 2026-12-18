/* ============================================================
   Ksri QR code generator — www/qrcode-gen.js

   An original, clean-room implementation of the QR Code model 2
   encoding rules (ISO/IEC 18004) written for Ksri: byte mode,
   versions 1-10, error-correction levels L/M/Q/H, Reed-Solomon
   over GF(256), mask selection by the four penalty rules.
   It is NOT a copy of qrcode-generator (Kazuhiko Arase, MIT) or
   of any other library; the constant tables below (error
   correction block layout, alignment centres, remainder bits)
   are the factual parameters of the QR standard itself.

   Licence: MIT, same as the Ksri project (package.json).
   No assets, no network, classic script (no bundler).

   API:
     window.KsriQrGen.encode(text, { ecLevel: 'Q' })
       -> { version, size, ecLevel, mask, modules }
          modules[y][x] is true for a dark module. The quiet
          zone is NOT included; renderers must add >= 4 modules.
       Throws Error('...too long...') when the text does not fit
       in version 10 at the requested level.
     window.KsriQrGen.toSvg(qr, { quiet: 4 })
       -> inline SVG string (white background, black modules).
     window.KsriQrGen.capacityBytes(ecLevel, version)
       -> max byte-mode payload bytes.
   In Node (tests) the same object is module.exports.
   ============================================================ */
(function (global) {
  'use strict';

  /* ---- GF(256), primitive polynomial x^8+x^4+x^3+x^2+1 (0x11D),
         generator 2. Standard QR field. ---- */
  var GF_EXP = new Array(512);
  var GF_LOG = new Array(256);
  (function initGf() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x;
      GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();
  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return GF_EXP[GF_LOG[a] + GF_LOG[b]];
  }

  /* Reed-Solomon generator polynomial of the given degree,
     coefficients highest-degree first, leading 1 omitted in use. */
  /* Divisor coefficients for the generator polynomial
     prod_{i=0}^{degree-1} (x - alpha^i), in the order the
     synthetic-division remainder loop below consumes them
     (highest-degree coefficient first, leading 1 omitted). */
  function rsGenerator(degree) {
    var result = new Array(degree - 1).fill(0);
    result.push(1);
    var root = 1;
    for (var i = 0; i < degree; i++) {
      for (var j = 0; j < result.length; j++) {
        result[j] = gfMul(result[j], root);
        if (j + 1 < result.length) result[j] ^= result[j + 1];
      }
      root = gfMul(root, 0x02);
    }
    return result;
  }
  function rsRemainder(data, degree) {
    var gen = rsGenerator(degree);
    var result = new Array(degree).fill(0);
    for (var i = 0; i < data.length; i++) {
      var factor = data[i] ^ result.shift();
      result.push(0);
      for (var j = 0; j < degree; j++) {
        result[j] ^= gfMul(gen[j], factor);
      }
    }
    return result;
  }

  /* ---- QR standard tables, versions 1-10 ----
     EC_TABLE[version][level] = [ecCodewordsPerBlock,
       [[blocksInGroup1, dataCodewordsPerBlockGroup1],
        [blocksInGroup2, dataCodewordsPerBlockGroup2]?]]        */
  var EC_TABLE = {
    1:  { L: [7,  [[1, 19]]],            M: [10, [[1, 16]]],            Q: [13, [[1, 13]]],            H: [17, [[1, 9]]] },
    2:  { L: [10, [[1, 34]]],            M: [16, [[1, 28]]],            Q: [22, [[1, 22]]],            H: [28, [[1, 16]]] },
    3:  { L: [15, [[1, 55]]],            M: [26, [[1, 44]]],            Q: [18, [[2, 17]]],            H: [22, [[2, 13]]] },
    4:  { L: [20, [[1, 80]]],            M: [18, [[2, 32]]],            Q: [26, [[2, 24]]],            H: [16, [[4, 9]]] },
    5:  { L: [26, [[1, 108]]],           M: [24, [[2, 43]]],            Q: [18, [[2, 15], [2, 16]]],   H: [22, [[2, 11], [2, 12]]] },
    6:  { L: [18, [[2, 68]]],            M: [16, [[4, 27]]],            Q: [24, [[4, 19]]],            H: [28, [[4, 15]]] },
    7:  { L: [20, [[2, 78]]],            M: [18, [[4, 31]]],            Q: [18, [[2, 14], [4, 15]]],   H: [26, [[4, 13], [1, 14]]] },
    8:  { L: [24, [[2, 97]]],            M: [22, [[2, 38], [2, 39]]],   Q: [22, [[4, 18], [2, 19]]],   H: [26, [[4, 14], [2, 15]]] },
    9:  { L: [30, [[2, 116]]],           M: [22, [[3, 36], [2, 37]]],   Q: [20, [[4, 16], [4, 17]]],   H: [24, [[4, 12], [4, 13]]] },
    10: { L: [18, [[2, 68], [2, 69]]],   M: [26, [[4, 43], [1, 44]]],   Q: [24, [[6, 19], [2, 20]]],   H: [28, [[6, 15], [2, 16]]] }
  };
  var ALIGNMENT_CENTRES = {
    1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30],
    6: [6, 34], 7: [6, 22, 38], 8: [6, 24, 42], 9: [6, 26, 46],
    10: [6, 28, 50]
  };
  var REMAINDER_BITS = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7, 6: 7, 7: 0, 8: 0, 9: 0, 10: 0 };
  /* Format-information EC level indicator bits. */
  var EC_FORMAT_BITS = { L: 1, M: 0, Q: 3, H: 2 };
  var MAX_VERSION = 10;

  function dataCodewordCount(version, ecLevel) {
    var groups = EC_TABLE[version][ecLevel][1];
    var total = 0;
    for (var i = 0; i < groups.length; i++) total += groups[i][0] * groups[i][1];
    return total;
  }
  function countBits(version) { return version <= 9 ? 8 : 16; }
  function capacityBytes(ecLevel, version) {
    var bits = dataCodewordCount(version, ecLevel) * 8;
    return Math.floor((bits - 4 - countBits(version)) / 8);
  }

  /* UTF-8 encode without depending on TextEncoder (older WebViews). */
  function utf8Bytes(text) {
    var out = [];
    for (var i = 0; i < text.length; i++) {
      var cp = text.codePointAt ? text.codePointAt(i) : text.charCodeAt(i);
      if (cp > 0xFFFF) i++; /* consumed a surrogate pair */
      if (cp < 0x80) out.push(cp);
      else if (cp < 0x800) out.push(0xC0 | (cp >> 6), 0x80 | (cp & 0x3F));
      else if (cp < 0x10000) out.push(0xE0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
      else out.push(0xF0 | (cp >> 18), 0x80 | ((cp >> 12) & 0x3F), 0x80 | ((cp >> 6) & 0x3F), 0x80 | (cp & 0x3F));
    }
    return out;
  }

  function BitBuffer() { this.bits = []; }
  BitBuffer.prototype.push = function (value, length) {
    for (var i = length - 1; i >= 0; i--) this.bits.push((value >>> i) & 1);
  };

  /* Build the interleaved codeword stream (data blocks interleaved,
     then EC blocks interleaved) for a chosen version/level. */
  function buildCodewords(bytes, version, ecLevel) {
    var dataTotal = dataCodewordCount(version, ecLevel);
    var bb = new BitBuffer();
    bb.push(0x4, 4); /* byte mode */
    bb.push(bytes.length, countBits(version));
    for (var i = 0; i < bytes.length; i++) bb.push(bytes[i], 8);
    /* Terminator + byte alignment + pad bytes 0xEC/0x11. */
    var capacityBits = dataTotal * 8;
    bb.push(0, Math.min(4, capacityBits - bb.bits.length));
    while (bb.bits.length % 8 !== 0) bb.bits.push(0);
    for (var pad = 0xEC; bb.bits.length < capacityBits; pad ^= 0xEC ^ 0x11) {
      bb.push(pad, 8);
    }
    var data = [];
    for (var k = 0; k < bb.bits.length; k += 8) {
      var byte = 0;
      for (var b = 0; b < 8; b++) byte = (byte << 1) | bb.bits[k + b];
      data.push(byte);
    }
    /* Split into blocks, compute each block's EC, interleave. */
    var spec = EC_TABLE[version][ecLevel];
    var ecLen = spec[0], groups = spec[1];
    var blocks = [], offset = 0, g, n;
    for (g = 0; g < groups.length; g++) {
      for (n = 0; n < groups[g][0]; n++) {
        var blockData = data.slice(offset, offset + groups[g][1]);
        offset += groups[g][1];
        blocks.push({ data: blockData, ec: rsRemainder(blockData, ecLen) });
      }
    }
    var out = [];
    var maxData = Math.max.apply(null, blocks.map(function (b2) { return b2.data.length; }));
    for (i = 0; i < maxData; i++) {
      for (n = 0; n < blocks.length; n++) {
        if (i < blocks[n].data.length) out.push(blocks[n].data[i]);
      }
    }
    for (i = 0; i < ecLen; i++) {
      for (n = 0; n < blocks.length; n++) out.push(blocks[n].ec[i]);
    }
    return out;
  }

  /* ---- Matrix construction ---- */
  function makeMatrix(size) {
    var modules = [], isFunction = [];
    for (var y = 0; y < size; y++) {
      modules.push(new Array(size).fill(false));
      isFunction.push(new Array(size).fill(false));
    }
    return { size: size, modules: modules, isFunction: isFunction };
  }
  function setFn(m, x, y, dark) {
    if (x < 0 || x >= m.size || y < 0 || y >= m.size) return;
    m.modules[y][x] = !!dark;
    m.isFunction[y][x] = true;
  }
  function drawFunctionPatterns(m, version) {
    var size = m.size, i, x, y;
    /* Timing patterns. */
    for (i = 0; i < size; i++) {
      setFn(m, 6, i, i % 2 === 0);
      setFn(m, i, 6, i % 2 === 0);
    }
    /* Finder patterns with separators (centres at the 3 corners). */
    function finder(cx, cy) {
      for (var dy = -4; dy <= 4; dy++) {
        for (var dx = -4; dx <= 4; dx++) {
          var dist = Math.max(Math.abs(dx), Math.abs(dy));
          setFn(m, cx + dx, cy + dy, dist !== 2 && dist !== 4);
        }
      }
    }
    finder(3, 3);
    finder(size - 4, 3);
    finder(3, size - 4);
    /* Alignment patterns (skip the three finder corners). */
    var centres = ALIGNMENT_CENTRES[version];
    for (var a = 0; a < centres.length; a++) {
      for (var b = 0; b < centres.length; b++) {
        var skip = (a === 0 && b === 0) ||
                   (a === 0 && b === centres.length - 1) ||
                   (a === centres.length - 1 && b === 0);
        if (skip) continue;
        for (var dy2 = -2; dy2 <= 2; dy2++) {
          for (var dx2 = -2; dx2 <= 2; dx2++) {
            setFn(m, centres[b] + dx2, centres[a] + dy2,
                  Math.max(Math.abs(dx2), Math.abs(dy2)) !== 1);
          }
        }
      }
    }
    /* Reserve format information areas (drawn for real per mask);
       dummy light values for now, plus the always-dark module. */
    drawFormatBits(m, 0, 'M');
    if (version >= 7) drawVersionBits(m, version);
  }
  function getBit(value, i) { return ((value >>> i) & 1) !== 0; }
  function drawFormatBits(m, mask, ecLevel) {
    var size = m.size;
    var data = (EC_FORMAT_BITS[ecLevel] << 3) | mask;
    var rem = data;
    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    var bits = ((data << 10) | (rem & 0x3FF)) ^ 0x5412;
    /* First copy. */
    for (i = 0; i <= 5; i++) setFn(m, 8, i, getBit(bits, i));
    setFn(m, 8, 7, getBit(bits, 6));
    setFn(m, 8, 8, getBit(bits, 7));
    setFn(m, 7, 8, getBit(bits, 8));
    for (i = 9; i < 15; i++) setFn(m, 14 - i, 8, getBit(bits, i));
    /* Second copy. */
    for (i = 0; i < 8; i++) setFn(m, size - 1 - i, 8, getBit(bits, i));
    for (i = 8; i < 15; i++) setFn(m, 8, size - 15 + i, getBit(bits, i));
    setFn(m, 8, size - 8, true); /* dark module */
  }
  function drawVersionBits(m, version) {
    var size = m.size;
    var rem = version;
    for (var i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1F25);
    var bits = (version << 12) | (rem & 0xFFF);
    for (i = 0; i < 18; i++) {
      var dark = getBit(bits, i);
      setFn(m, size - 11 + (i % 3), Math.floor(i / 3), dark);
      setFn(m, Math.floor(i / 3), size - 11 + (i % 3), dark);
    }
  }
  function placeData(m, codewords, version) {
    var size = m.size;
    var totalBits = codewords.length * 8 + REMAINDER_BITS[version];
    var bitIndex = 0;
    function nextBit() {
      if (bitIndex >= codewords.length * 8) return false; /* remainder */
      var bit = getBit(codewords[bitIndex >>> 3], 7 - (bitIndex & 7));
      bitIndex++;
      return bit;
    }
    /* Zigzag in 2-column strips from the bottom right, skipping
       the vertical timing column (x = 6); first strip goes up. */
    var upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        var y = upward ? size - 1 - vert : vert;
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          if (!m.isFunction[y][x] && bitIndex < totalBits) {
            m.modules[y][x] = nextBit();
          }
        }
      }
      upward = !upward;
    }
  }
  function maskCondition(mask, x, y) {
    switch (mask) {
      case 0: return (x + y) % 2 === 0;
      case 1: return y % 2 === 0;
      case 2: return x % 3 === 0;
      case 3: return (x + y) % 3 === 0;
      case 4: return (Math.floor(y / 2) + Math.floor(x / 3)) % 2 === 0;
      case 5: return ((x * y) % 2 + (x * y) % 3) === 0;
      case 6: return (((x * y) % 2 + (x * y) % 3) % 2) === 0;
      case 7: return (((x + y) % 2 + (x * y) % 3) % 2) === 0;
    }
    return false;
  }
  function applyMask(m, mask) {
    for (var y = 0; y < m.size; y++) {
      for (var x = 0; x < m.size; x++) {
        if (!m.isFunction[y][x] && maskCondition(mask, x, y)) {
          m.modules[y][x] = !m.modules[y][x];
        }
      }
    }
  }
  function cloneMatrix(m) {
    return {
      size: m.size,
      modules: m.modules.map(function (row) { return row.slice(); }),
      isFunction: m.isFunction
    };
  }
  /* The four ISO penalty rules (lower is better). */
  function penaltyScore(m) {
    var size = m.size, score = 0, x, y;
    function runPenalty(line) {
      var s = 0, runColor = line[0], runLen = 1;
      for (var i = 1; i <= line.length; i++) {
        if (i < line.length && line[i] === runColor) { runLen++; continue; }
        if (runLen >= 5) s += 3 + (runLen - 5);
        if (i < line.length) { runColor = line[i]; runLen = 1; }
      }
      return s;
    }
    for (y = 0; y < size; y++) {
      score += runPenalty(m.modules[y]);
      var col = [];
      for (x = 0; x < size; x++) col.push(m.modules[x][y]);
      score += runPenalty(col);
    }
    for (y = 0; y < size - 1; y++) {
      for (x = 0; x < size - 1; x++) {
        var c = m.modules[y][x];
        if (c === m.modules[y][x + 1] && c === m.modules[y + 1][x] &&
            c === m.modules[y + 1][x + 1]) score += 3;
      }
    }
    /* Finder-like 1:1:3:1:1 pattern with a 4-module light run on
       either side, in rows and columns. */
    var patA = [1, 0, 1, 1, 1, 0, 1, 0, 0, 0, 0];
    var patB = [0, 0, 0, 0, 1, 0, 1, 1, 1, 0, 1];
    function patternPenalty(line) {
      var s = 0;
      for (var i = 0; i + 11 <= line.length; i++) {
        var a = true, b = true;
        for (var j = 0; j < 11; j++) {
          var v = line[i + j] ? 1 : 0;
          if (v !== patA[j]) a = false;
          if (v !== patB[j]) b = false;
        }
        if (a || b) s += 40;
      }
      return s;
    }
    for (y = 0; y < size; y++) {
      score += patternPenalty(m.modules[y]);
      var col2 = [];
      for (x = 0; x < size; x++) col2.push(m.modules[x][y]);
      score += patternPenalty(col2);
    }
    var dark = 0;
    for (y = 0; y < size; y++) for (x = 0; x < size; x++) if (m.modules[y][x]) dark++;
    var total = size * size;
    var k = Math.ceil(Math.abs(dark * 20 - total * 10) / total) - 1;
    if (k > 0) score += k * 10;
    return score;
  }

  function encode(text, opts) {
    opts = opts || {};
    var ecLevel = opts.ecLevel || 'Q';
    if (!EC_FORMAT_BITS.hasOwnProperty(ecLevel)) {
      throw new Error('Unknown QR error-correction level: ' + ecLevel);
    }
    var bytes = utf8Bytes(String(text == null ? '' : text));
    var minVersion = Math.max(1, opts.minVersion || 1);
    var maxVersion = Math.min(MAX_VERSION, opts.maxVersion || MAX_VERSION);
    var version = 0;
    for (var v = minVersion; v <= maxVersion; v++) {
      if (bytes.length <= capacityBytes(ecLevel, v)) { version = v; break; }
    }
    if (!version) {
      throw new Error('Text is too long for a QR code (max ' +
        capacityBytes(ecLevel, MAX_VERSION) + ' bytes at level ' + ecLevel + ').');
    }
    var size = version * 4 + 17;
    var codewords = buildCodewords(bytes, version, ecLevel);
    var base = makeMatrix(size);
    drawFunctionPatterns(base, version);
    placeData(base, codewords, version);
    var best = null, bestScore = Infinity, bestMask = 0;
    for (var mask = 0; mask < 8; mask++) {
      var candidate = cloneMatrix(base);
      applyMask(candidate, mask);
      drawFormatBits(candidate, mask, ecLevel);
      var score = penaltyScore(candidate);
      if (score < bestScore) { bestScore = score; best = candidate; bestMask = mask; }
    }
    return {
      version: version, size: size, ecLevel: ecLevel, mask: bestMask,
      modules: best.modules
    };
  }

  /* Inline SVG with a proper quiet zone. One path of unit squares
     (merged horizontally per run) keeps the string small. */
  function toSvg(qr, opts) {
    opts = opts || {};
    var quiet = opts.quiet == null ? 4 : opts.quiet;
    var dim = qr.size + quiet * 2;
    var d = '';
    for (var y = 0; y < qr.size; y++) {
      var x = 0;
      while (x < qr.size) {
        if (!qr.modules[y][x]) { x++; continue; }
        var start = x;
        while (x < qr.size && qr.modules[y][x]) x++;
        d += 'M' + (start + quiet) + ' ' + (y + quiet) +
             'h' + (x - start) + 'v1h-' + (x - start) + 'z';
      }
    }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + dim + ' ' + dim +
      '" role="img" aria-label="QR code" shape-rendering="crispEdges">' +
      '<rect width="' + dim + '" height="' + dim + '" fill="#ffffff"/>' +
      '<path d="' + d + '" fill="#000000"/></svg>';
  }

  var api = {
    encode: encode,
    toSvg: toSvg,
    capacityBytes: capacityBytes,
    maxVersion: MAX_VERSION,
    /* Exposed for the Node verification tests only. */
    _internals: {
      utf8Bytes: utf8Bytes, rsRemainder: rsRemainder,
      buildCodewords: buildCodewords, EC_TABLE: EC_TABLE,
      dataCodewordCount: dataCodewordCount
    }
  };
  global.KsriQrGen = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
