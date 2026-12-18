/* ============================================================
   Ksri QR code decoder — www/jsqr.js

   IMPORTANT PROVENANCE NOTE: despite the file name (kept short
   for the script tag), this is NOT the jsQR library and contains
   no jsQR code. It is an original, clean-room implementation of
   the QR Code model 2 decoding rules (ISO/IEC 18004) written
   for Ksri, because reproducing the ~4,000-line jsQR source
   from memory could not be done faithfully. The constant tables
   (error-correction block layout, alignment centres) are the
   factual parameters of the QR standard itself.

   Licence: MIT, same as the Ksri project (package.json).

   What it does:
   - decodeImageData(data, width, height): RGBA pixels (canvas
     ImageData.data) -> { text, version, ecLevel, mask } | null.
     Pipeline: grayscale -> binarise (Otsu, then adaptive local
     threshold, then both inverted) -> finder-pattern detection
     (1:1:3:1:1 run ratios with vertical cross-check) ->
     perspective sampling via homography refined by the
     alignment pattern -> format-information BCH decode ->
     unmask -> de-interleave -> Reed-Solomon error correction
     (Berlekamp-Massey / Chien / Forney) -> segment parsing
     (numeric / alphanumeric / byte / ECI).
   - decodeMatrix(modules): same from a sampled module matrix
     (modules[y][x] truthy = dark), used by the Node tests.

   Scope, honestly: versions 1-10 (Ksri's own codes are at most
   version 10; see qrcode-gen.js), all EC levels L/M/Q/H.
   A denser foreign code (version 11+) returns null rather than
   a wrong answer. Kanji mode is not decoded. Mirrored codes
   (e.g. a selfie-camera photo of a code) are tried as a
   fallback. No assets, no network, classic script.
   ============================================================ */
(function (global) {
  'use strict';

  /* ---- GF(256), primitive 0x11D, generator 2 (as encoder). ---- */
  var GF_EXP = new Array(512);
  var GF_LOG = new Array(256);
  (function initGf() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      GF_EXP[i] = x; GF_LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11D;
    }
    for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
  })();
  function gfMul(a, b) { return (a === 0 || b === 0) ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]]; }
  function gfDiv(a, b) { return a === 0 ? 0 : GF_EXP[(GF_LOG[a] - GF_LOG[b] + 255) % 255]; }
  function gfPow(a, p) { return a === 0 ? 0 : GF_EXP[((GF_LOG[a] * p) % 255 + 255) % 255]; }

  /* ---- QR standard tables, versions 1-10 (mirror of encoder). ---- */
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
  var EC_FROM_FORMAT_BITS = { 1: 'L', 0: 'M', 3: 'Q', 2: 'H' };
  var MAX_VERSION = 10;

  /* ================= Reed-Solomon correction ================= */
  function rsSyndromes(received, ecLen) {
    var out = [];
    for (var i = 0; i < ecLen; i++) {
      var x = GF_EXP[i], acc = 0;
      for (var j = 0; j < received.length; j++) acc = gfMul(acc, x) ^ received[j];
      out.push(acc);
    }
    return out;
  }
  /* Correct one block (data+EC). Returns corrected copy, or null
     when the damage exceeds the correction capacity. */
  function rsCorrect(received, ecLen) {
    var synd = rsSyndromes(received, ecLen);
    var clean = true;
    for (var i = 0; i < synd.length; i++) if (synd[i] !== 0) clean = false;
    if (clean) return received.slice();
    /* Berlekamp-Massey: error locator polynomial C (C[0] = 1). */
    var C = [1], B = [1], L = 0, m = 1, b = 1;
    for (var n = 0; n < ecLen; n++) {
      var d = synd[n];
      for (i = 1; i <= L; i++) d ^= gfMul(C[i] || 0, synd[n - i]);
      if (d === 0) { m++; continue; }
      var coef = gfDiv(d, b);
      var T = C.slice();
      while (C.length < B.length + m) C.push(0);
      for (i = 0; i < B.length; i++) C[i + m] ^= gfMul(coef, B[i]);
      if (2 * L <= n) { L = n + 1 - L; B = T; b = d; m = 1; }
      else m++;
    }
    if (L === 0 || L > Math.floor(ecLen / 2)) return null;
    /* Error evaluator Omega(x) = (S(x) * C(x)) mod x^ecLen. */
    var omega = new Array(ecLen).fill(0);
    for (i = 0; i < ecLen; i++) {
      for (var j = 0; j < C.length && i + j < ecLen; j++) {
        omega[i + j] ^= gfMul(synd[i], C[j]);
      }
    }
    function evalPoly(p, x) {
      var acc = 0;
      for (var k = p.length - 1; k >= 0; k--) acc = gfMul(acc, x) ^ (p[k] || 0);
      return acc;
    }
    var out = received.slice(), found = 0;
    for (var pos = 0; pos < received.length; pos++) {
      var exp = received.length - 1 - pos;
      var X = GF_EXP[exp % 255];
      var xInv = gfDiv(1, X);
      if (evalPoly(C, xInv) !== 0) continue;
      found++;
      /* Formal derivative in characteristic 2: odd powers only. */
      var deriv = 0;
      for (i = 1; i < C.length; i += 2) deriv ^= gfMul(C[i], gfPow(xInv, i - 1));
      if (deriv === 0) return null;
      out[pos] ^= gfMul(X, gfDiv(evalPoly(omega, xInv), deriv));
    }
    if (found !== L) return null;
    /* Never hand back a "correction" that does not verify. */
    var check = rsSyndromes(out, ecLen);
    for (i = 0; i < check.length; i++) if (check[i] !== 0) return null;
    return out;
  }

  /* ================= Matrix decoding ================= */
  function functionModuleMap(size, version) {
    var map = [];
    for (var y = 0; y < size; y++) map.push(new Array(size).fill(false));
    function mark(x, yy) {
      if (x >= 0 && x < size && yy >= 0 && yy < size) map[yy][x] = true;
    }
    var i, dx, dy;
    for (i = 0; i < size; i++) { mark(6, i); mark(i, 6); }
    function finder(cx, cy) {
      for (dy = -4; dy <= 4; dy++) for (dx = -4; dx <= 4; dx++) mark(cx + dx, cy + dy);
    }
    finder(3, 3); finder(size - 4, 3); finder(3, size - 4);
    var centres = ALIGNMENT_CENTRES[version];
    for (var a = 0; a < centres.length; a++) {
      for (var b2 = 0; b2 < centres.length; b2++) {
        var skip = (a === 0 && b2 === 0) ||
                   (a === 0 && b2 === centres.length - 1) ||
                   (a === centres.length - 1 && b2 === 0);
        if (skip) continue;
        for (dy = -2; dy <= 2; dy++) {
          for (dx = -2; dx <= 2; dx++) mark(centres[b2] + dx, centres[a] + dy);
        }
      }
    }
    /* Format information + dark module. */
    for (i = 0; i <= 5; i++) mark(8, i);
    mark(8, 7); mark(8, 8); mark(7, 8);
    for (i = 9; i < 15; i++) mark(14 - i, 8);
    for (i = 0; i < 8; i++) mark(size - 1 - i, 8);
    for (i = 8; i < 15; i++) mark(8, size - 15 + i);
    mark(8, size - 8);
    if (version >= 7) {
      for (i = 0; i < 18; i++) {
        mark(size - 11 + (i % 3), Math.floor(i / 3));
        mark(Math.floor(i / 3), size - 11 + (i % 3));
      }
    }
    return map;
  }
  function readFormatBits(modules) {
    var size = modules.length;
    function bit(x, y) { return modules[y][x] ? 1 : 0; }
    var first = 0, second = 0, i;
    for (i = 0; i <= 5; i++) first |= bit(8, i) << i;
    first |= bit(8, 7) << 6;
    first |= bit(8, 8) << 7;
    first |= bit(7, 8) << 8;
    for (i = 9; i < 15; i++) first |= bit(14 - i, 8) << i;
    for (i = 0; i < 8; i++) second |= bit(size - 1 - i, 8) << i;
    for (i = 8; i < 15; i++) second |= bit(8, size - 15 + i) << i;
    return [first, second];
  }
  /* Nearest valid format word within BCH correction distance 3. */
  function decodeFormatWord(word) {
    var best = null, bestDist = 16;
    for (var ecBits = 0; ecBits < 4; ecBits++) {
      for (var mask = 0; mask < 8; mask++) {
        var data = (ecBits << 3) | mask;
        var rem = data;
        for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
        var candidate = ((data << 10) | (rem & 0x3FF)) ^ 0x5412;
        var dist = 0, diff = candidate ^ word;
        while (diff) { dist += diff & 1; diff >>>= 1; }
        if (dist < bestDist) {
          bestDist = dist;
          best = { ecLevel: EC_FROM_FORMAT_BITS[ecBits], mask: mask, distance: dist };
        }
      }
    }
    return bestDist <= 3 ? best : null;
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
  function extractCodewords(modules, version, mask) {
    var size = modules.length;
    var isFn = functionModuleMap(size, version);
    var bits = [];
    var upward = true;
    for (var right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      for (var vert = 0; vert < size; vert++) {
        var y = upward ? size - 1 - vert : vert;
        for (var j = 0; j < 2; j++) {
          var x = right - j;
          if (isFn[y][x]) continue;
          var dark = !!modules[y][x];
          if (maskCondition(mask, x, y)) dark = !dark;
          bits.push(dark ? 1 : 0);
        }
      }
      upward = !upward;
    }
    var codewords = [];
    for (var i = 0; i + 8 <= bits.length; i += 8) {
      var byte = 0;
      for (var b = 0; b < 8; b++) byte = (byte << 1) | bits[i + b];
      codewords.push(byte);
    }
    return codewords;
  }
  function deinterleaveAndCorrect(codewords, version, ecLevel) {
    var spec = EC_TABLE[version][ecLevel];
    var ecLen = spec[0], groups = spec[1];
    var blockLengths = [];
    groups.forEach(function (g) {
      for (var i = 0; i < g[0]; i++) blockLengths.push(g[1]);
    });
    var totalData = blockLengths.reduce(function (a, b) { return a + b; }, 0);
    if (codewords.length < totalData + ecLen * blockLengths.length) return null;
    var blocks = blockLengths.map(function () { return []; });
    var idx = 0, i, n;
    var maxData = Math.max.apply(null, blockLengths);
    for (i = 0; i < maxData; i++) {
      for (n = 0; n < blocks.length; n++) {
        if (i < blockLengths[n]) blocks[n].push(codewords[idx++]);
      }
    }
    for (i = 0; i < ecLen; i++) {
      for (n = 0; n < blocks.length; n++) blocks[n].push(codewords[idx++]);
    }
    var data = [];
    for (n = 0; n < blocks.length; n++) {
      var corrected = rsCorrect(blocks[n], ecLen);
      if (!corrected) return null;
      data = data.concat(corrected.slice(0, blockLengths[n]));
    }
    return data;
  }
  var ALPHANUMERIC = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  function utf8Decode(bytes) {
    var out = '', i = 0;
    while (i < bytes.length) {
      var b0 = bytes[i];
      var cp, len;
      if (b0 < 0x80) { cp = b0; len = 1; }
      else if ((b0 & 0xE0) === 0xC0) { cp = b0 & 0x1F; len = 2; }
      else if ((b0 & 0xF0) === 0xE0) { cp = b0 & 0x0F; len = 3; }
      else if ((b0 & 0xF8) === 0xF0) { cp = b0 & 0x07; len = 4; }
      else return null;
      if (i + len > bytes.length) return null;
      for (var j = 1; j < len; j++) {
        if ((bytes[i + j] & 0xC0) !== 0x80) return null;
        cp = (cp << 6) | (bytes[i + j] & 0x3F);
      }
      if (cp > 0x10FFFF || (cp >= 0xD800 && cp <= 0xDFFF)) return null;
      out += String.fromCodePoint ? String.fromCodePoint(cp) : String.fromCharCode(cp);
      i += len;
    }
    return out;
  }
  function parseSegments(data, version) {
    var totalBits = data.length * 8;
    var pos = 0;
    function read(count) {
      if (pos + count > totalBits) return -1;
      var value = 0;
      for (var i = 0; i < count; i++) {
        value = (value << 1) | ((data[pos >>> 3] >>> (7 - (pos & 7))) & 1);
        pos++;
      }
      return value;
    }
    function countBitsFor(mode) {
      var group = version <= 9 ? 0 : 1; /* versions 1-9, then 10-26 */
      var table = { 1: [10, 12], 2: [9, 11], 4: [8, 16], 8: [8, 10] };
      return table[mode][group];
    }
    var text = '';
    while (totalBits - pos >= 4) {
      var mode = read(4);
      if (mode === 0) break; /* terminator */
      if (mode === 7) { /* ECI: skip the assignment number */
        var first = read(8);
        if (first < 0) return null;
        if ((first & 0x80) === 0) { /* one byte total */ }
        else if ((first & 0xC0) === 0x80) { if (read(8) < 0) return null; }
        else if ((first & 0xE0) === 0xC0) { if (read(16) < 0) return null; }
        else return null;
        continue;
      }
      if (mode === 3) { if (read(16) < 0) return null; continue; } /* structured append */
      if (mode === 5 || mode === 9) continue; /* FNC1: no payload bits here */
      if (mode !== 1 && mode !== 2 && mode !== 4) return null; /* kanji etc. */
      var count = read(countBitsFor(mode));
      if (count < 0) return null;
      var i, value;
      if (mode === 1) {
        while (count >= 3) {
          value = read(10);
          if (value < 0 || value > 999) return null;
          text += ('00' + value).slice(-3);
          count -= 3;
        }
        if (count === 2) {
          value = read(7);
          if (value < 0 || value > 99) return null;
          text += ('0' + value).slice(-2);
        } else if (count === 1) {
          value = read(4);
          if (value < 0 || value > 9) return null;
          text += String(value);
        }
      } else if (mode === 2) {
        while (count >= 2) {
          value = read(11);
          if (value < 0 || value >= 45 * 45) return null;
          text += ALPHANUMERIC[Math.floor(value / 45)] + ALPHANUMERIC[value % 45];
          count -= 2;
        }
        if (count === 1) {
          value = read(6);
          if (value < 0 || value >= 45) return null;
          text += ALPHANUMERIC[value];
        }
      } else {
        var bytes = [];
        for (i = 0; i < count; i++) {
          value = read(8);
          if (value < 0) return null;
          bytes.push(value);
        }
        var decoded = utf8Decode(bytes);
        if (decoded === null) {
          /* Some foreign generators emit Latin-1 bytes. Ksri codes
             are always UTF-8; for foreign codes, fall back rather
             than failing, but the caller still validates strictly. */
          decoded = bytes.map(function (b2) { return String.fromCharCode(b2); }).join('');
        }
        text += decoded;
      }
    }
    return text;
  }
  function decodeMatrix(modules) {
    if (!modules || !modules.length) return null;
    var size = modules.length;
    if ((size - 17) % 4 !== 0) return null;
    var version = (size - 17) / 4;
    if (version < 1 || version > MAX_VERSION) return null;
    var words = readFormatBits(modules);
    var fmt = decodeFormatWord(words[0]) || decodeFormatWord(words[1]);
    if (!fmt) return null;
    var codewords = extractCodewords(modules, version, fmt.mask);
    var data = deinterleaveAndCorrect(codewords, version, fmt.ecLevel);
    if (!data) return null;
    var text = parseSegments(data, version);
    if (text === null) return null;
    return { text: text, version: version, ecLevel: fmt.ecLevel, mask: fmt.mask };
  }

  /* ================= Image decoding ================= */
  function toGrayscale(data, width, height) {
    var gray = new Uint8Array(width * height);
    for (var i = 0, p = 0; i < gray.length; i++, p += 4) {
      /* Integer luma approximation. */
      gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
    }
    return gray;
  }
  function binariseOtsu(gray, invert) {
    var hist = new Array(256).fill(0), i;
    for (i = 0; i < gray.length; i++) hist[gray[i]]++;
    var total = gray.length, sum = 0;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, weightB = 0, bestVar = -1, threshold = 127;
    for (i = 0; i < 256; i++) {
      weightB += hist[i];
      if (weightB === 0) continue;
      var weightF = total - weightB;
      if (weightF === 0) break;
      sumB += i * hist[i];
      var meanB = sumB / weightB;
      var meanF = (sum - sumB) / weightF;
      var between = weightB * weightF * (meanB - meanF) * (meanB - meanF);
      if (between > bestVar) { bestVar = between; threshold = i; }
    }
    var out = new Uint8Array(gray.length);
    for (i = 0; i < gray.length; i++) {
      var dark = gray[i] <= threshold;
      out[i] = (invert ? !dark : dark) ? 1 : 0;
    }
    return out;
  }
  function binariseAdaptive(gray, width, height, invert) {
    /* Integral image; a pixel is dark when clearly below the mean
       of its neighbourhood. Window ~1/6 of the smaller side so a
       whole finder pattern cannot fill it. */
    var integral = new Float64Array((width + 1) * (height + 1));
    var x, y;
    for (y = 0; y < height; y++) {
      var rowSum = 0;
      for (x = 0; x < width; x++) {
        rowSum += gray[y * width + x];
        integral[(y + 1) * (width + 1) + x + 1] =
          integral[y * (width + 1) + x + 1] + rowSum;
      }
    }
    var radius = Math.max(12, Math.floor(Math.min(width, height) / 12));
    var out = new Uint8Array(width * height);
    for (y = 0; y < height; y++) {
      var y0 = Math.max(0, y - radius), y1 = Math.min(height, y + radius + 1);
      for (x = 0; x < width; x++) {
        var x0 = Math.max(0, x - radius), x1 = Math.min(width, x + radius + 1);
        var area = (x1 - x0) * (y1 - y0);
        var sum = integral[y1 * (width + 1) + x1] - integral[y0 * (width + 1) + x1] -
                  integral[y1 * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
        var mean = sum / area;
        var dark = gray[y * width + x] < mean * 0.88 - 4;
        out[y * width + x] = (invert ? !dark : dark) ? 1 : 0;
      }
    }
    return out;
  }
  /* 1:1:3:1:1 run-ratio test shared by row/column scans. */
  function ratioOk(runs) {
    var total = runs[0] + runs[1] + runs[2] + runs[3] + runs[4];
    if (total < 7) return 0;
    var moduleSize = total / 7;
    var tol = moduleSize * 0.6;
    if (Math.abs(runs[0] - moduleSize) > tol) return 0;
    if (Math.abs(runs[1] - moduleSize) > tol) return 0;
    if (Math.abs(runs[2] - 3 * moduleSize) > 3 * tol) return 0;
    if (Math.abs(runs[3] - moduleSize) > tol) return 0;
    if (Math.abs(runs[4] - moduleSize) > tol) return 0;
    return moduleSize;
  }
  /* Vertical cross-check through a candidate centre: count the
     five runs around (x, y) in the column and re-centre y. */
  function crossCheckY(binary, width, height, cx, cy) {
    var x = Math.round(cx), y = Math.round(cy);
    if (x < 0 || x >= width || y < 0 || y >= height) return null;
    if (!binary[y * width + x]) return null;
    var runs = [0, 0, 0, 0, 0];
    var yy = y;
    while (yy >= 0 && binary[yy * width + x]) { runs[2]++; yy--; }
    if (yy < 0) return null;
    while (yy >= 0 && !binary[yy * width + x]) { runs[1]++; yy--; }
    if (yy < 0) return null;
    while (yy >= 0 && binary[yy * width + x]) { runs[0]++; yy--; }
    yy = y + 1;
    while (yy < height && binary[yy * width + x]) { runs[2]++; yy++; }
    if (yy >= height) return null;
    while (yy < height && !binary[yy * width + x]) { runs[3]++; yy++; }
    if (yy >= height) return null;
    while (yy < height && binary[yy * width + x]) { runs[4]++; yy++; }
    var moduleSize = ratioOk(runs);
    if (!moduleSize) return null;
    var endY = yy; /* one past the last dark pixel of run 4 */
    var centreY = endY - runs[4] - runs[3] - runs[2] / 2;
    return { y: centreY, moduleSize: moduleSize };
  }
  function findFinderCandidates(binary, width, height) {
    var candidates = [];
    for (var y = 0; y < height; y++) {
      var runs = [0, 0, 0, 0, 0];
      var state = 0; /* which run we are counting, dark first */
      for (var x = 0; x < width; x++) {
        var dark = binary[y * width + x] === 1;
        if (state % 2 === 0) { /* counting a dark run */
          if (dark) runs[state]++;
          else if (state === 4) {
            /* Pattern complete; test it, then shift by two runs. */
            var moduleSize = ratioOk(runs);
            if (moduleSize) {
              var centreX = x - runs[4] - runs[3] - runs[2] / 2;
              var cross = crossCheckY(binary, width, height, centreX, y);
              if (cross) {
                addCandidate(candidates, centreX, cross.y,
                             (moduleSize + cross.moduleSize) / 2);
              }
            }
            runs = [runs[2], runs[3], runs[4], 1, 0];
            state = 3;
          } else { state++; runs[state] = 1; }
        } else { /* counting a light run */
          if (!dark) runs[state]++;
          else { state++; runs[state] = 1; }
        }
      }
      /* A pattern ending exactly at the row edge. */
      if (state === 4) {
        var ms2 = ratioOk(runs);
        if (ms2) {
          var cx2 = width - runs[4] - runs[3] - runs[2] / 2;
          var cross2 = crossCheckY(binary, width, height, cx2, y);
          if (cross2) addCandidate(candidates, cx2, cross2.y, (ms2 + cross2.moduleSize) / 2);
        }
      }
    }
    candidates.sort(function (a, b) { return b.count - a.count; });
    return candidates.slice(0, 14);
  }
  function addCandidate(list, x, y, moduleSize) {
    for (var i = 0; i < list.length; i++) {
      var c = list[i];
      var dx = c.x - x, dy = c.y - y;
      var mergeDist = Math.max(c.moduleSize, moduleSize) * 1.6;
      if (dx * dx + dy * dy < mergeDist * mergeDist) {
        var total = c.count + 1;
        c.x = (c.x * c.count + x) / total;
        c.y = (c.y * c.count + y) / total;
        c.moduleSize = (c.moduleSize * c.count + moduleSize) / total;
        c.count = total;
        return;
      }
    }
    list.push({ x: x, y: y, moduleSize: moduleSize, count: 1 });
  }
  /* Homography from 4 point correspondences (module coords ->
     image coords), solved by Gaussian elimination. */
  function computeHomography(src, dst) {
    var a = [];
    for (var i = 0; i < 4; i++) {
      var sx = src[i].x, sy = src[i].y, dx = dst[i].x, dy = dst[i].y;
      a.push([sx, sy, 1, 0, 0, 0, -sx * dx, -sy * dx, dx]);
      a.push([0, 0, 0, sx, sy, 1, -sx * dy, -sy * dy, dy]);
    }
    for (var col = 0; col < 8; col++) {
      var pivot = col;
      for (var r = col + 1; r < 8; r++) {
        if (Math.abs(a[r][col]) > Math.abs(a[pivot][col])) pivot = r;
      }
      if (Math.abs(a[pivot][col]) < 1e-12) return null;
      var tmp = a[col]; a[col] = a[pivot]; a[pivot] = tmp;
      for (r = 0; r < 8; r++) {
        if (r === col) continue;
        var factor = a[r][col] / a[col][col];
        for (var c = col; c < 9; c++) a[r][c] -= factor * a[col][c];
      }
    }
    var h = [];
    for (i = 0; i < 8; i++) h.push(a[i][8] / a[i][i]);
    h.push(1);
    return h;
  }
  function project(h, x, y) {
    var w = h[6] * x + h[7] * y + h[8];
    return {
      x: (h[0] * x + h[1] * y + h[2]) / w,
      y: (h[3] * x + h[4] * y + h[5]) / w
    };
  }
  /* Search near the predicted alignment-pattern centre for the
     real one: dark centre, light ring at 1 module, dark ring at
     2 modules. Returns image coords or null. */
  function findAlignment(binary, width, height, predicted, moduleSize) {
    var radius = moduleSize * 3;
    var best = null, bestScore = 0, bestEffective = -Infinity;
    var step = Math.max(0.5, moduleSize / 4);
    for (var cy = predicted.y - radius; cy <= predicted.y + radius; cy += step) {
      for (var cx = predicted.x - radius; cx <= predicted.x + radius; cx += step) {
        var score = 0, samples = 0;
        for (var dy = -2; dy <= 2; dy++) {
          for (var dx = -2; dx <= 2; dx++) {
            var px = Math.round(cx + dx * moduleSize);
            var py = Math.round(cy + dy * moduleSize);
            if (px < 0 || px >= width || py < 0 || py >= height) continue;
            var expectDark = Math.max(Math.abs(dx), Math.abs(dy)) !== 1;
            var isDark = binary[py * width + px] === 1;
            samples++;
            if (isDark === expectDark) score++;
          }
        }
        /* A half-module-off centre can score just as well (the
           sample points still land inside the same modules), so
           break ties toward the predicted position: raw score
           dominates, distance only decides between equals. */
        var distModules = Math.hypot(cx - predicted.x, cy - predicted.y) / moduleSize;
        var effective = score * 10 - distModules;
        if (samples >= 20 && effective > bestEffective) {
          bestEffective = effective;
          bestScore = score;
          best = { x: cx, y: cy, score: score, samples: samples };
        }
      }
    }
    /* Demand a convincing pattern, else keep the estimate. */
    if (best && best.score >= best.samples * 0.8) return best;
    return null;
  }
  function sampleMatrix(binary, width, height, tl, tr, bl, dimension) {
    var version = (dimension - 17) / 4;
    var src = [
      { x: 3.5, y: 3.5 },
      { x: dimension - 3.5, y: 3.5 },
      { x: 3.5, y: dimension - 3.5 },
      { x: dimension - 3.5, y: dimension - 3.5 }
    ];
    var dst = [tl, tr, bl, { x: tr.x + bl.x - tl.x, y: tr.y + bl.y - tl.y }];
    var h = computeHomography(src, dst);
    if (!h) return null;
    if (version >= 2) {
      var centres = ALIGNMENT_CENTRES[version];
      var alignModule = centres[centres.length - 1] + 0.5;
      var predicted = project(h, alignModule, alignModule);
      var moduleSize = Math.hypot(tr.x - tl.x, tr.y - tl.y) / (dimension - 7);
      var found = findAlignment(binary, width, height, predicted, moduleSize);
      if (found) {
        src[3] = { x: alignModule, y: alignModule };
        dst[3] = found;
        var refined = computeHomography(src, dst);
        if (refined) h = refined;
      }
    }
    var modules = [];
    for (var y = 0; y < dimension; y++) {
      var row = [];
      for (var x = 0; x < dimension; x++) {
        var p = project(h, x + 0.5, y + 0.5);
        var px = Math.round(p.x), py = Math.round(p.y);
        row.push(px >= 0 && px < width && py >= 0 && py < height &&
                 binary[py * width + px] === 1);
      }
      modules.push(row);
    }
    return modules;
  }
  function dist2(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return dx * dx + dy * dy;
  }
  /* Try finder triples (best geometry first) until one decodes. */
  function tryDecodeBinary(binary, width, height) {
    var candidates = findFinderCandidates(binary, width, height)
      .filter(function (c) { return c.count >= 2; });
    if (candidates.length < 3) {
      candidates = findFinderCandidates(binary, width, height);
    }
    var triples = [];
    for (var i = 0; i < candidates.length; i++) {
      for (var j = i + 1; j < candidates.length; j++) {
        for (var k = j + 1; k < candidates.length; k++) {
          var pts = [candidates[i], candidates[j], candidates[k]];
          var d = [dist2(pts[0], pts[1]), dist2(pts[1], pts[2]), dist2(pts[0], pts[2])];
          var order = [0, 1, 2].sort(function (a, b) { return d[a] - d[b]; });
          var legA = d[order[0]], legB = d[order[1]], hyp = d[order[2]];
          if (legA === 0) continue;
          /* Right isosceles: legs similar, hyp ~= legA + legB. */
          if (legB / legA > 1.9) continue;
          if (Math.abs(hyp - (legA + legB)) / hyp > 0.35) continue;
          var ms = pts.map(function (p) { return p.moduleSize; });
          if (Math.max.apply(null, ms) / Math.min.apply(null, ms) > 1.8) continue;
          triples.push({ pts: pts, score: Math.abs(hyp - (legA + legB)) / hyp +
                        Math.abs(legB / legA - 1) -
                        (pts[0].count + pts[1].count + pts[2].count) * 0.01 });
        }
      }
    }
    triples.sort(function (a, b) { return a.score - b.score; });
    for (var t = 0; t < Math.min(triples.length, 10); t++) {
      var p = triples[t].pts;
      /* The right-angle corner is top-left; the hypotenuse ends
         are top-right and bottom-left (order by cross product). */
      var d01 = dist2(p[0], p[1]), d12 = dist2(p[1], p[2]), d02 = dist2(p[0], p[2]);
      var tl, a, b;
      if (d01 >= d12 && d01 >= d02) { tl = p[2]; a = p[0]; b = p[1]; }
      else if (d12 >= d01 && d12 >= d02) { tl = p[0]; a = p[1]; b = p[2]; }
      else { tl = p[1]; a = p[0]; b = p[2]; }
      var cross = (a.x - tl.x) * (b.y - tl.y) - (a.y - tl.y) * (b.x - tl.x);
      var tr = cross > 0 ? a : b;
      var bl = cross > 0 ? b : a;
      var moduleSize = (tl.moduleSize + tr.moduleSize + bl.moduleSize) / 3;
      var span = (Math.sqrt(dist2(tl, tr)) + Math.sqrt(dist2(tl, bl))) / 2;
      var estimated = span / moduleSize + 7;
      var dimension = Math.round((estimated - 17) / 4) * 4 + 17;
      var dimensions = [dimension, dimension - 4, dimension + 4];
      for (var di = 0; di < dimensions.length; di++) {
        var dim = dimensions[di];
        if (dim < 21 || dim > MAX_VERSION * 4 + 17) continue;
        var modules = sampleMatrix(binary, width, height, tl, tr, bl, dim);
        if (!modules) continue;
        var decoded = decodeMatrix(modules);
        if (decoded) return decoded;
        /* Mirrored code (selfie photo): transpose and retry. */
        var transposed = modules[0].map(function (_, colIdx) {
          return modules.map(function (row) { return row[colIdx]; });
        });
        decoded = decodeMatrix(transposed);
        if (decoded) return decoded;
      }
    }
    return null;
  }
  function decodeImageData(data, width, height) {
    if (!data || !width || !height || data.length < width * height * 4) return null;
    var gray = toGrayscale(data, width, height);
    var attempts = [
      function () { return binariseOtsu(gray, false); },
      function () { return binariseAdaptive(gray, width, height, false); },
      function () { return binariseOtsu(gray, true); },
      function () { return binariseAdaptive(gray, width, height, true); }
    ];
    for (var i = 0; i < attempts.length; i++) {
      var decoded = tryDecodeBinary(attempts[i](), width, height);
      if (decoded) return decoded;
    }
    return null;
  }

  var api = {
    decodeImageData: decodeImageData,
    decodeMatrix: decodeMatrix,
    maxVersion: MAX_VERSION,
    /* Exposed for the Node verification tests only. */
    _internals: {
      rsCorrect: rsCorrect, rsSyndromes: rsSyndromes,
      binariseOtsu: binariseOtsu, findFinderCandidates: findFinderCandidates,
      sampleMatrix: sampleMatrix, findAlignment: findAlignment,
      computeHomography: computeHomography, project: project
    }
  };
  global.KsriQrDecode = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
