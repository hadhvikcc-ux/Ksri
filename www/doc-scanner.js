/* ============================================================
   Ksri document scanner — www/doc-scanner.js

   Scan paper pages with the camera (or import gallery photos),
   straighten them, enhance them, and produce a multi-page PDF.
   Everything is pure code written for Ksri: NO AI/ML model, NO
   OCR, no vendored library. Edge finding is a deterministic
   heuristic (Otsu segmentation + Sobel edges + largest
   quadrilateral) on a downscaled grayscale frame; when it
   cannot find convincing edges it says so and starts from
   full-frame corners the user drags into place. The PDF is a
   minimal PDF 1.4 written by hand here (one JPEG XObject per
   page, correct xref table) — pages are photos, so the text
   in the PDF is NOT searchable and cannot be copied.

   Classic script, loads BEFORE app.js (like qr-add.js /
   group-lists.js): every app global (esc, ic, toast,
   toastError, mediaDeniedMessage, ...) is read at call time
   via window.*, with small local fallbacks so a missing
   bridge degrades honestly instead of throwing. Inline
   onclick handlers are published on window at the bottom.

   Coordinator contract (see docs/DOC_SCANNER.md):
     var p = openDocScanner({ chatId: chatId });   // or
     KsriDocScanner.open({ chatId: chatId })
     p resolves to null on cancel, or to:
       { fileName, mimeType: 'application/pdf',
         bytes: Uint8Array, base64, dataUrl,
         pageCount, sizeBytes, chatId }
     If window.KsriDocScannerResult is a function it is also
     called with that result on Send/Done. The in-scanner
     "Save PDF" button calls window.saveScannedPdf(result)
     when the coordinator provides it, else falls back to a
     browser download. Sending/saving to Documents/Ksri is
     the coordinator's job (existing file paths); this module
     never sends anything itself.

   Camera tracks are stopped on capture, cancel, finish,
   switching to gallery/crop, page hide, and if the overlay
   leaves the DOM, so no stream can leak.
   ============================================================ */
(function (global) {
  'use strict';

  var MAX_PAGES = 20;
  var MAX_OUTPUT_EDGE = 1600;   /* warped page long edge cap (px) */
  var MAX_SOURCE_EDGE = 2048;   /* captured/imported photo cap (px) */
  var DETECT_EDGE = 360;        /* edge detection frame long edge */
  var PREVIEW_EDGE = 1000;      /* enhance preview long edge */
  var JPEG_QUALITY = 0.82;
  /* Inline Firestore file budget is ~900 KB as a data URL
     (app.js PHOTO_MAX_BYTES), i.e. roughly 675 KB of PDF bytes;
     bigger PDFs must travel by direct transfer. Used only for
     the honest size hint in the UI. */
  var INLINE_PDF_BYTES = 675 * 1024;

  /* ---------- app-global accessors (call time only) ---------- */
  function esc(s) {
    if (typeof global.esc === 'function') return global.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function ic(name) {
    if (typeof global.ic === 'function') return global.ic(name);
    return '';
  }
  function toast(msg) {
    if (typeof global.toast === 'function') global.toast(msg);
  }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }

  /* ==========================================================
     PURE CORE — no DOM, no app globals. Plain-object images:
     { data: Uint8ClampedArray (RGBA), width, height }.
     Corners are [{x,y} x4] ordered TL, TR, BR, BL.
     ========================================================== */

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function toPoint(p) {
    if (Array.isArray(p)) return { x: Number(p[0]), y: Number(p[1]) };
    if (p && typeof p === 'object') return { x: Number(p.x), y: Number(p.y) };
    return { x: NaN, y: NaN };
  }
  function dist(a, b) {
    var dx = a.x - b.x, dy = a.y - b.y;
    return Math.sqrt(dx * dx + dy * dy);
  }
  /* Signed shoelace area x2. Positive for TL,TR,BR,BL in
     screen coordinates (y down). */
  function signedArea2(pts) {
    var s = 0;
    for (var i = 0; i < pts.length; i++) {
      var a = pts[i], b = pts[(i + 1) % pts.length];
      s += a.x * b.y - b.x * a.y;
    }
    return s;
  }
  function quadArea(pts) { return Math.abs(signedArea2(pts)) / 2; }

  /* Order 4 points as [top-left, top-right, bottom-right,
     bottom-left]. Sorts by angle around the centroid (robust
     for rotated pages where sum/difference tricks swap
     corners), then rotates the list so it starts at the
     corner nearest the top-left. Returns null for anything
     that is not 4 finite, non-degenerate points. */
  function orderCorners(points) {
    if (!Array.isArray(points) || points.length !== 4) return null;
    var pts = points.map(toPoint);
    for (var i = 0; i < 4; i++) {
      if (!isNum(pts[i].x) || !isNum(pts[i].y)) return null;
    }
    var cx = 0, cy = 0;
    pts.forEach(function (p) { cx += p.x; cy += p.y; });
    cx /= 4; cy /= 4;
    var sorted = pts.slice().sort(function (a, b) {
      return Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx);
    });
    var start = 0;
    for (i = 1; i < 4; i++) {
      var s = sorted[i].x + sorted[i].y;
      var best = sorted[start].x + sorted[start].y;
      if (s < best || (s === best && sorted[i].x < sorted[start].x)) start = i;
    }
    var ordered = sorted.slice(start).concat(sorted.slice(0, start));
    if (signedArea2(ordered) < 0) {
      ordered = [ordered[0], ordered[3], ordered[2], ordered[1]];
    }
    if (quadArea(ordered) === 0) return null;
    return ordered;
  }

  /* Full-frame corners with a small inset — the honest
     fallback when no page edges are found. */
  function fullFrameCorners(width, height, insetFraction) {
    var f = isNum(insetFraction) ? clamp(insetFraction, 0, 0.45) : 0.03;
    var ix = width * f, iy = height * f;
    return [
      { x: ix, y: iy },
      { x: width - 1 - ix, y: iy },
      { x: width - 1 - ix, y: height - 1 - iy },
      { x: ix, y: height - 1 - iy }
    ];
  }

  /* A usable page quad: ordered, convex (no bow-tie / dent),
     covers a sane fraction of the frame, no sliver sides. */
  function isValidQuad(corners, width, height) {
    var pts = orderCorners(corners);
    if (!pts) return false;
    var area = quadArea(pts);
    if (width > 0 && height > 0) {
      var frac = area / (width * height);
      if (frac < 0.02 || frac > 1.02) return false;
    }
    var sign = 0;
    for (var i = 0; i < 4; i++) {
      var a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
      var cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (cross === 0) return false;
      var s = cross > 0 ? 1 : -1;
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
      if (dist(a, b) < 4) return false;
    }
    return true;
  }

  /* RGBA plain image -> grayscale {data:Uint8ClampedArray,w,h}
     (one byte per pixel, Rec. 601 luma). */
  function toGrayscale(img) {
    if (!img || !img.data || !img.width || !img.height) return null;
    var w = img.width, h = img.height;
    var out = new Uint8ClampedArray(w * h);
    var d = img.data;
    for (var i = 0, j = 0; i < w * h; i++, j += 4) {
      out[i] = 0.299 * d[j] + 0.587 * d[j + 1] + 0.114 * d[j + 2];
    }
    return { data: out, width: w, height: h };
  }

  /* Accept gray as: Uint8 array of w*h, RGBA array of w*h*4,
     or {data,width,height} (either depth). Returns
     {data,width,height} one byte per pixel, or null. */
  function normalizeGray(gray, width, height) {
    var data = gray, w = width, h = height;
    if (gray && typeof gray === 'object' && gray.data &&
        gray.width && gray.height && !Array.isArray(gray) &&
        typeof gray.length !== 'number') {
      data = gray.data; w = gray.width; h = gray.height;
    }
    w = Math.floor(Number(w)); h = Math.floor(Number(h));
    if (!data || typeof data.length !== 'number' || w < 8 || h < 8) return null;
    if (data.length === w * h) {
      var copy = new Uint8ClampedArray(w * h);
      for (var i = 0; i < w * h; i++) copy[i] = data[i];
      return { data: copy, width: w, height: h };
    }
    if (data.length >= w * h * 4) {
      return toGrayscale({ data: data, width: w, height: h });
    }
    return null;
  }

  function blurGray(g, w, h) {
    var out = new Uint8ClampedArray(w * h);
    for (var y = 0; y < h; y++) {
      var y0 = y > 0 ? y - 1 : 0, y1 = y < h - 1 ? y + 1 : h - 1;
      for (var x = 0; x < w; x++) {
        var x0 = x > 0 ? x - 1 : 0, x1 = x < w - 1 ? x + 1 : w - 1;
        var sum = 0, n = 0;
        for (var yy = y0; yy <= y1; yy++) {
          for (var xx = x0; xx <= x1; xx++) { sum += g[yy * w + xx]; n++; }
        }
        out[y * w + x] = sum / n;
      }
    }
    return out;
  }

  /* Sobel gradient magnitude (0..~1440) per pixel. */
  function sobelMagnitude(g, w, h) {
    var mag = new Float32Array(w * h);
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        var i = y * w + x;
        var gx = -g[i - w - 1] - 2 * g[i - 1] - g[i + w - 1]
                 + g[i - w + 1] + 2 * g[i + 1] + g[i + w + 1];
        var gy = -g[i - w - 1] - 2 * g[i - w] - g[i - w + 1]
                 + g[i + w - 1] + 2 * g[i + w] + g[i + w + 1];
        mag[i] = Math.sqrt(gx * gx + gy * gy);
      }
    }
    return mag;
  }

  /* Otsu threshold, or -1 when the frame is effectively
     uniform (no foreground/background split exists). */
  function otsuThreshold(g) {
    var hist = new Array(256).fill(0);
    var i;
    for (i = 0; i < g.length; i++) hist[g[i]]++;
    var total = g.length, sum = 0;
    for (i = 0; i < 256; i++) sum += i * hist[i];
    var sumB = 0, wB = 0, best = 0, threshold = -1;
    for (i = 0; i < 256; i++) {
      wB += hist[i];
      if (wB === 0) continue;
      var wF = total - wB;
      if (wF === 0) break;
      sumB += i * hist[i];
      var mB = sumB / wB, mF = (sum - sumB) / wF;
      var between = wB * wF * (mB - mF) * (mB - mF);
      if (between > best) { best = between; threshold = i; }
    }
    return best > 0 ? threshold : -1;
  }

  /* Largest 4-connected component of a 0/1 mask. Returns
     {size, boundary:[{x,y}]} where boundary is the component
     pixels touching non-mask or the frame edge. */
  function largestComponent(mask, w, h) {
    var visited = new Uint8Array(w * h);
    var stack = new Int32Array(w * h);
    var best = { size: 0, boundary: [] };
    for (var start = 0; start < w * h; start++) {
      if (!mask[start] || visited[start]) continue;
      var sp = 0, size = 0, boundary = [];
      stack[sp++] = start; visited[start] = 1;
      while (sp > 0) {
        var idx = stack[--sp];
        size++;
        var x = idx % w, y = (idx - x) / w;
        var isBoundary = false;
        var neighbours = [
          x > 0 ? idx - 1 : -1,
          x < w - 1 ? idx + 1 : -1,
          y > 0 ? idx - w : -1,
          y < h - 1 ? idx + w : -1
        ];
        for (var k = 0; k < 4; k++) {
          var nb = neighbours[k];
          if (nb === -1 || !mask[nb]) { isBoundary = true; continue; }
          if (!visited[nb]) { visited[nb] = 1; stack[sp++] = nb; }
        }
        if (isBoundary) boundary.push({ x: x, y: y });
      }
      if (size > best.size) best = { size: size, boundary: boundary };
    }
    return best;
  }

  /* Monotone-chain convex hull, points in boundary order
     (clockwise on screen), no duplicated closing point. */
  function convexHull(points) {
    var pts = points.slice().sort(function (a, b) {
      return a.x - b.x || a.y - b.y;
    });
    var dedup = [];
    pts.forEach(function (p) {
      var last = dedup[dedup.length - 1];
      if (!last || last.x !== p.x || last.y !== p.y) dedup.push(p);
    });
    if (dedup.length < 3) return dedup;
    function cross(o, a, b) {
      return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
    }
    var lower = [], upper = [], i, p;
    for (i = 0; i < dedup.length; i++) {
      p = dedup[i];
      while (lower.length >= 2 &&
             cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
        lower.pop();
      }
      lower.push(p);
    }
    for (i = dedup.length - 1; i >= 0; i--) {
      p = dedup[i];
      while (upper.length >= 2 &&
             cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
        upper.pop();
      }
      upper.push(p);
    }
    lower.pop(); upper.pop();
    return lower.concat(upper);
  }

  /* Largest-area quadrilateral whose vertices are hull points
     (kept in hull order). Hulls are subsampled to <=56 points
     first, so the C(56,4) scan stays cheap and deterministic. */
  function maxAreaQuad(hull) {
    if (!hull || hull.length < 4) return null;
    var pts = hull;
    if (pts.length > 56) {
      var sampled = [];
      for (var s = 0; s < 56; s++) {
        sampled.push(pts[Math.floor(s * pts.length / 56)]);
      }
      pts = sampled;
    }
    var best = null, bestArea = -1, n = pts.length;
    for (var i = 0; i < n - 3; i++) {
      for (var j = i + 1; j < n - 2; j++) {
        for (var k = j + 1; k < n - 1; k++) {
          for (var l = k + 1; l < n; l++) {
            var quad = [pts[i], pts[j], pts[k], pts[l]];
            var area = quadArea(quad);
            if (area > bestArea) { bestArea = area; best = quad; }
          }
        }
      }
    }
    return best;
  }

  /* Fraction of sampled points along the quad perimeter that
     sit on (or next to) a real gradient edge. This is what
     separates a page outline from an arbitrary blob. */
  function edgeSupport(corners, mag, w, h, threshold) {
    var supported = 0, total = 0;
    for (var e = 0; e < 4; e++) {
      var a = corners[e], b = corners[(e + 1) % 4];
      var len = dist(a, b);
      var steps = Math.max(2, Math.round(len / 2));
      for (var s = 0; s <= steps; s++) {
        var x = Math.round(a.x + (b.x - a.x) * s / steps);
        var y = Math.round(a.y + (b.y - a.y) * s / steps);
        var hit = false;
        for (var dy = -1; dy <= 1 && !hit; dy++) {
          for (var dx = -1; dx <= 1; dx++) {
            var xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= w || yy >= h) continue;
            if (mag[yy * w + xx] > threshold) { hit = true; break; }
          }
        }
        total++;
        if (hit) supported++;
      }
    }
    return total ? supported / total : 0;
  }

  function scoreCandidate(rawCorners, mag, w, h, method) {
    var corners = orderCorners(rawCorners);
    if (!corners) return null;
    var frac = quadArea(corners) / (w * h);
    if (frac < 0.10 || frac > 0.94) return null;
    var minSide = Infinity;
    for (var i = 0; i < 4; i++) {
      minSide = Math.min(minSide, dist(corners[i], corners[(i + 1) % 4]));
      var a = corners[(i + 3) % 4], b = corners[i], c = corners[(i + 1) % 4];
      var v1 = { x: a.x - b.x, y: a.y - b.y };
      var v2 = { x: c.x - b.x, y: c.y - b.y };
      var denom = Math.sqrt((v1.x * v1.x + v1.y * v1.y) *
                            (v2.x * v2.x + v2.y * v2.y));
      if (!denom) return null;
      var cos = clamp((v1.x * v2.x + v1.y * v2.y) / denom, -1, 1);
      var angle = Math.acos(cos) * 180 / Math.PI;
      if (angle < 20 || angle > 160) return null;
    }
    if (minSide < 0.07 * Math.max(w, h)) return null;
    var support = edgeSupport(corners, mag, w, h, 32);
    var score = 0.65 * support + 0.35 * Math.min(frac / 0.75, 1);
    return {
      corners: corners, found: true, method: method,
      confidence: Math.round(score * 100) / 100,
      edgeSupport: Math.round(support * 100) / 100,
      areaFraction: Math.round(frac * 1000) / 1000,
      score: score
    };
  }

  /* detectCorners(gray, width, height)
     gray: one-byte-per-pixel array (w*h), RGBA array (w*h*4),
     or {data,width,height}. Deterministic heuristic:
       1. blur, Sobel magnitude;
       2. Otsu split — largest bright AND largest dark
          component, convex hull, largest inscribed quad;
       3. strong-edge points hull quad as a second opinion;
       4. score by perimeter edge support + area; accept only
          a convincing quad.
     Returns { corners:[TL,TR,BR,BL] in input pixel coords,
               found:boolean, confidence:0..1,
               method:'segment'|'edges'|'full-frame',
               edgeSupport, areaFraction }.
     found:false means "couldn't find edges" — corners are
     the full frame (3% inset) for the user to drag. Works
     best for a page on a plain contrasting background; busy
     backgrounds, same-colour surfaces and glare can fool it,
     which is exactly why the corners stay draggable. */
  function detectCorners(gray, width, height) {
    var norm = normalizeGray(gray, width, height);
    if (!norm) {
      var w0 = Math.max(8, Math.floor(Number(width)) || 8);
      var h0 = Math.max(8, Math.floor(Number(height)) || 8);
      return {
        corners: fullFrameCorners(w0, h0), found: false,
        confidence: 0, method: 'full-frame', edgeSupport: 0,
        areaFraction: 0.94
      };
    }
    var w = norm.width, h = norm.height;
    var blurred = blurGray(norm.data, w, h);
    var mag = sobelMagnitude(blurred, w, h);
    var candidates = [];

    var threshold = otsuThreshold(blurred);
    if (threshold >= 0) {
      [true, false].forEach(function (bright) {
        var mask = new Uint8Array(w * h);
        for (var i = 0; i < w * h; i++) {
          mask[i] = bright ? (blurred[i] > threshold ? 1 : 0)
                           : (blurred[i] <= threshold ? 1 : 0);
        }
        var comp = largestComponent(mask, w, h);
        var frac = comp.size / (w * h);
        if (frac < 0.08 || frac > 0.96 || comp.boundary.length < 4) return;
        var boundary = comp.boundary;
        if (boundary.length > 3000) {
          var stride = boundary.length / 3000, sampled = [];
          for (var s = 0; s < 3000; s++) {
            sampled.push(boundary[Math.floor(s * stride)]);
          }
          boundary = sampled;
        }
        var quad = maxAreaQuad(convexHull(boundary));
        var scored = quad && scoreCandidate(quad, mag, w, h, 'segment');
        if (scored) candidates.push(scored);
      });
    }

    /* Edge-point candidate: hull of strong Sobel points. */
    var sortedMag = Array.prototype.slice.call(mag).sort(function (a, b) {
      return a - b;
    });
    var p90 = sortedMag[Math.floor(sortedMag.length * 0.9)] || 0;
    var edgeThreshold = clamp(Math.max(45, p90), 45, 220);
    var edgePoints = [];
    for (var y = 1; y < h - 1; y++) {
      for (var x = 1; x < w - 1; x++) {
        if (mag[y * w + x] > edgeThreshold) edgePoints.push({ x: x, y: y });
      }
    }
    if (edgePoints.length >= 40 && edgePoints.length < w * h * 0.6) {
      var pts = edgePoints;
      if (pts.length > 4000) {
        var st = pts.length / 4000, sub = [];
        for (var q = 0; q < 4000; q++) sub.push(pts[Math.floor(q * st)]);
        pts = sub;
      }
      var edgeQuad = maxAreaQuad(convexHull(pts));
      var edgeScored = edgeQuad && scoreCandidate(edgeQuad, mag, w, h, 'edges');
      if (edgeScored) candidates.push(edgeScored);
    }

    candidates.sort(function (a, b) { return b.score - a.score; });
    var best = candidates[0];
    if (best && best.edgeSupport >= 0.35 && best.score >= 0.45) {
      delete best.score;
      return best;
    }
    return {
      corners: fullFrameCorners(w, h), found: false, confidence: 0,
      method: 'full-frame',
      edgeSupport: best ? best.edgeSupport : 0,
      areaFraction: 0.94
    };
  }

  /* ---------- perspective warp ---------- */

  /* Homography mapping src[4] -> dst[4] (both TL,TR,BR,BL),
     solved as an 8x8 linear system with partial pivoting.
     Returns [a,b,c,d,e,f,g,h] with
       u = (a x + b y + c) / (g x + h y + 1)
       v = (d x + e y + f) / (g x + h y + 1)
     or null when the quad is degenerate. */
  function computeHomography(src, dst) {
    var s = src.map(toPoint), d = dst.map(toPoint);
    var rows = [];
    for (var i = 0; i < 4; i++) {
      var x = s[i].x, y = s[i].y, u = d[i].x, v = d[i].y;
      if (!isNum(x) || !isNum(y) || !isNum(u) || !isNum(v)) return null;
      rows.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
      rows.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
    }
    for (var col = 0; col < 8; col++) {
      var pivot = col;
      for (var r = col + 1; r < 8; r++) {
        if (Math.abs(rows[r][col]) > Math.abs(rows[pivot][col])) pivot = r;
      }
      if (Math.abs(rows[pivot][col]) < 1e-12) return null;
      if (pivot !== col) {
        var tmp = rows[col]; rows[col] = rows[pivot]; rows[pivot] = tmp;
      }
      var div = rows[col][col];
      for (var c = col; c < 9; c++) rows[col][c] /= div;
      for (r = 0; r < 8; r++) {
        if (r === col) continue;
        var factor = rows[r][col];
        if (factor === 0) continue;
        for (c = col; c < 9; c++) rows[r][c] -= factor * rows[col][c];
      }
    }
    var out = [];
    for (i = 0; i < 8; i++) out.push(rows[i][8]);
    return out;
  }
  function applyHomography(H, x, y) {
    var den = H[6] * x + H[7] * y + 1;
    if (den === 0) return null;
    return {
      x: (H[0] * x + H[1] * y + H[2]) / den,
      y: (H[3] * x + H[4] * y + H[5]) / den
    };
  }

  /* Output size for a page quad: average opposite side
     lengths, long edge capped (default 1600 px), never
     upscaled beyond the quad's own size by more than the
     cap allows. */
  function outputSizeForCorners(corners, maxEdge) {
    var pts = orderCorners(corners);
    if (!pts) return null;
    var cap = isNum(maxEdge) && maxEdge > 0 ? maxEdge : MAX_OUTPUT_EDGE;
    var w = (dist(pts[0], pts[1]) + dist(pts[3], pts[2])) / 2;
    var h = (dist(pts[0], pts[3]) + dist(pts[1], pts[2])) / 2;
    var scale = Math.min(1, cap / Math.max(w, h, 1));
    return {
      width: Math.max(8, Math.round(w * scale)),
      height: Math.max(8, Math.round(h * scale))
    };
  }

  /* warpPerspective(srcImage, corners, outW, outH)
     Straightens the quad (source pixel coords, TL,TR,BR,BL)
     into an outW x outH rectangle. Inverse homography +
     bilinear sampling; samples landing outside the source
     become white (paper colour) instead of smearing edge
     pixels. srcImage/out are plain {data,width,height}
     RGBA objects, so this runs identically in Node tests
     and the WebView (wrap out.data in ImageData there). */
  function warpPerspective(src, corners, outW, outH) {
    if (!src || !src.data || !src.width || !src.height) {
      throw new Error('warpPerspective: source image is missing');
    }
    outW = Math.floor(Number(outW)); outH = Math.floor(Number(outH));
    if (!(outW > 0) || !(outH > 0) || outW > 6000 || outH > 6000) {
      throw new Error('warpPerspective: bad output size');
    }
    var pts = orderCorners(corners);
    if (!pts) throw new Error('warpPerspective: bad corners');
    var dstRect = [
      { x: 0, y: 0 }, { x: outW - 1, y: 0 },
      { x: outW - 1, y: outH - 1 }, { x: 0, y: outH - 1 }
    ];
    var H = computeHomography(dstRect, pts);
    if (!H) throw new Error('warpPerspective: degenerate corners');
    var sw = src.width, sh = src.height, sd = src.data;
    var out = new Uint8ClampedArray(outW * outH * 4);
    for (var y = 0; y < outH; y++) {
      for (var x = 0; x < outW; x++) {
        var o = (y * outW + x) * 4;
        var p = applyHomography(H, x, y);
        if (!p || p.x < -0.5 || p.y < -0.5 ||
            p.x > sw - 0.5 || p.y > sh - 0.5) {
          out[o] = 255; out[o + 1] = 255; out[o + 2] = 255; out[o + 3] = 255;
          continue;
        }
        var sx = clamp(p.x, 0, sw - 1), sy = clamp(p.y, 0, sh - 1);
        var x0 = Math.floor(sx), y0 = Math.floor(sy);
        var x1 = Math.min(x0 + 1, sw - 1), y1 = Math.min(y0 + 1, sh - 1);
        var fx = sx - x0, fy = sy - y0;
        var i00 = (y0 * sw + x0) * 4, i10 = (y0 * sw + x1) * 4;
        var i01 = (y1 * sw + x0) * 4, i11 = (y1 * sw + x1) * 4;
        for (var ch = 0; ch < 4; ch++) {
          var top = sd[i00 + ch] * (1 - fx) + sd[i10 + ch] * fx;
          var bottom = sd[i01 + ch] * (1 - fx) + sd[i11 + ch] * fx;
          out[o + ch] = top * (1 - fy) + bottom * fy;
        }
      }
    }
    return { data: out, width: outW, height: outH };
  }

  /* Rotate a plain RGBA image by quarter turns clockwise. */
  function rotateImageData(img, quarterTurns) {
    if (!img || !img.data || !img.width || !img.height) {
      throw new Error('rotateImageData: image is missing');
    }
    var turns = ((Math.floor(Number(quarterTurns)) || 0) % 4 + 4) % 4;
    var w = img.width, h = img.height, d = img.data;
    if (turns === 0) {
      return { data: new Uint8ClampedArray(d), width: w, height: h };
    }
    var ow = turns % 2 ? h : w, oh = turns % 2 ? w : h;
    var out = new Uint8ClampedArray(ow * oh * 4);
    for (var y = 0; y < h; y++) {
      for (var x = 0; x < w; x++) {
        var dx, dy;
        if (turns === 1) { dx = h - 1 - y; dy = x; }
        else if (turns === 2) { dx = w - 1 - x; dy = h - 1 - y; }
        else { dx = y; dy = w - 1 - x; }
        var si = (y * w + x) * 4, di = (dy * ow + dx) * 4;
        out[di] = d[si]; out[di + 1] = d[si + 1];
        out[di + 2] = d[si + 2]; out[di + 3] = d[si + 3];
      }
    }
    return { data: out, width: ow, height: oh };
  }

  /* ---------- enhance ---------- */

  function normalizeMode(mode) {
    var m = String(mode || 'colour').toLowerCase();
    if (m === 'color' || m === 'colour') return 'colour';
    if (m === 'gray' || m === 'grey' || m === 'grayscale' ||
        m === 'greyscale') return 'gray';
    if (m === 'bw' || m === 'b&w' || m === 'blackwhite' ||
        m === 'black-white' || m === 'mono') return 'bw';
    return 'colour';
  }

  /* enhanceImageData(img, mode, contrast)
     mode: 'colour' | 'gray' | 'bw' (aliases accepted).
     contrast: -100..100, default 0 (colour/gray apply it
     around mid-gray; bw shifts the adaptive threshold).
     Also accepts enhanceImageData(img, {mode, contrast}).
     Returns a NEW plain image; the input is never mutated.
     'bw' is an adaptive (local-mean) threshold via an
     integral image, so uneven lighting/shadows across the
     page still separate ink from paper; very dark pixels
     stay black even inside large dark areas. Output pixels
     are exactly 0 or 255. No OCR or text recognition of
     any kind happens here. */
  function enhanceImageData(img, mode, contrast) {
    if (!img || !img.data || !img.width || !img.height) {
      throw new Error('enhanceImageData: image is missing');
    }
    if (mode && typeof mode === 'object') {
      contrast = mode.contrast;
      mode = mode.mode;
    }
    mode = normalizeMode(mode);
    var c = clamp(isNum(Number(contrast)) ? Number(contrast) : 0, -100, 100);
    var w = img.width, h = img.height, d = img.data;
    var out = new Uint8ClampedArray(w * h * 4);
    var factor = 1 + c / 100;              /* 0 .. 2 */
    var i, j, r, g, b, lum;
    if (mode === 'colour') {
      var saturation = 1 + Math.max(0, c) / 200;
      for (i = 0, j = 0; i < w * h; i++, j += 4) {
        r = d[j]; g = d[j + 1]; b = d[j + 2];
        lum = 0.299 * r + 0.587 * g + 0.114 * b;
        out[j]     = (lum + (r - lum) * saturation - 128) * factor + 128;
        out[j + 1] = (lum + (g - lum) * saturation - 128) * factor + 128;
        out[j + 2] = (lum + (b - lum) * saturation - 128) * factor + 128;
        out[j + 3] = d[j + 3];
      }
      return { data: out, width: w, height: h };
    }
    var gray = toGrayscale(img).data;
    if (mode === 'gray') {
      for (i = 0, j = 0; i < w * h; i++, j += 4) {
        var v = (gray[i] - 128) * factor + 128;
        out[j] = v; out[j + 1] = v; out[j + 2] = v; out[j + 3] = d[j + 3];
      }
      return { data: out, width: w, height: h };
    }
    /* bw: adaptive threshold with integral image. */
    var integral = new Float64Array((w + 1) * (h + 1));
    var x, y;
    for (y = 0; y < h; y++) {
      var rowSum = 0;
      for (x = 0; x < w; x++) {
        rowSum += gray[y * w + x];
        integral[(y + 1) * (w + 1) + x + 1] =
          integral[y * (w + 1) + x + 1] + rowSum;
      }
    }
    var radius = clamp(Math.round(Math.min(w, h) / 24), 8, 40);
    var offset = 10 + c * 0.12;
    for (y = 0; y < h; y++) {
      var y0 = Math.max(0, y - radius), y1 = Math.min(h - 1, y + radius);
      for (x = 0; x < w; x++) {
        var x0 = Math.max(0, x - radius), x1 = Math.min(w - 1, x + radius);
        var sum = integral[(y1 + 1) * (w + 1) + x1 + 1]
                - integral[y0 * (w + 1) + x1 + 1]
                - integral[(y1 + 1) * (w + 1) + x0]
                + integral[y0 * (w + 1) + x0];
        var mean = sum / ((x1 - x0 + 1) * (y1 - y0 + 1));
        var gv = gray[y * w + x];
        var black = gv < mean - offset || gv < 70;
        var o = (y * w + x) * 4;
        out[o] = out[o + 1] = out[o + 2] = black ? 0 : 255;
        out[o + 3] = d[o + 3];
      }
    }
    return { data: out, width: w, height: h };
  }

  /* ---------- bytes / base64 (no Buffer, no btoa needed) ---------- */

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  function bytesToBase64(bytes) {
    var out = '';
    var len = bytes.length;
    for (var i = 0; i < len; i += 3) {
      var b0 = bytes[i];
      var b1 = i + 1 < len ? bytes[i + 1] : 0;
      var b2 = i + 2 < len ? bytes[i + 2] : 0;
      out += B64[b0 >> 2];
      out += B64[((b0 & 3) << 4) | (b1 >> 4)];
      out += i + 1 < len ? B64[((b1 & 15) << 2) | (b2 >> 6)] : '=';
      out += i + 2 < len ? B64[b2 & 63] : '=';
    }
    return out;
  }
  function base64ToBytes(base64) {
    var clean = String(base64 || '').replace(/[^A-Za-z0-9+/=]/g, '');
    var lookup = {};
    for (var i = 0; i < 64; i++) lookup[B64[i]] = i;
    var out = [];
    for (i = 0; i + 3 < clean.length + 3 && i < clean.length; i += 4) {
      var c0 = lookup[clean[i]], c1 = lookup[clean[i + 1]];
      if (c0 === undefined || c1 === undefined) break;
      out.push(((c0 << 2) | (c1 >> 4)) & 255);
      if (clean[i + 2] && clean[i + 2] !== '=') {
        var c2 = lookup[clean[i + 2]];
        if (c2 === undefined) break;
        out.push((((c1 & 15) << 4) | (c2 >> 2)) & 255);
        if (clean[i + 3] && clean[i + 3] !== '=') {
          var c3 = lookup[clean[i + 3]];
          if (c3 === undefined) break;
          out.push((((c2 & 3) << 6) | c3) & 255);
        }
      }
    }
    return new Uint8Array(out);
  }
  function toBytes(value) {
    if (!value) return null;
    if (typeof value === 'string') {
      var comma = value.indexOf(',');
      var b64 = value.slice(0, 5) === 'data:' && comma !== -1
        ? value.slice(comma + 1) : value;
      return base64ToBytes(b64);
    }
    if (value instanceof Uint8Array) return value;
    if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) {
      return new Uint8Array(value);
    }
    if (Array.isArray(value)) return new Uint8Array(value);
    if (value.bytes) return toBytes(value.bytes);
    if (value.jpeg) return toBytes(value.jpeg);
    if (value.dataUrl) return toBytes(value.dataUrl);
    if (value.base64) return toBytes(value.base64);
    return null;
  }
  function asciiBytes(text) {
    var out = new Uint8Array(text.length);
    for (var i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 255;
    return out;
  }
  function bytesToLatin1(bytes) {
    var out = '';
    var chunk = 8192;
    for (var i = 0; i < bytes.length; i += chunk) {
      out += String.fromCharCode.apply(null,
        Array.prototype.slice.call(bytes.subarray(i, i + chunk)));
    }
    return out;
  }

  /* Parse a JPEG's frame header: {width, height, components}
     or null. Lets buildPdf fill the image XObject dictionary
     without the caller tracking pixel sizes. */
  function jpegSize(bytes) {
    var b = toBytes(bytes);
    if (!b || b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
    var i = 2;
    while (i + 3 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      var marker = b[i + 1];
      if (marker === 0xD9 || marker === 0xDA) break;      /* EOI / SOS */
      if (marker >= 0xD0 && marker <= 0xD7) { i += 2; continue; }
      var length = (b[i + 2] << 8) | b[i + 3];
      if (length < 2) return null;
      var isSof = marker >= 0xC0 && marker <= 0xCF &&
                  marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC;
      if (isSof) {
        if (i + 2 + length > b.length || length < 8) return null;
        return {
          height: (b[i + 5] << 8) | b[i + 6],
          width: (b[i + 7] << 8) | b[i + 8],
          components: b[i + 9]
        };
      }
      i += 2 + length;
    }
    return null;
  }

  /* ---------- minimal PDF 1.4 writer ----------
     One JPEG (DCTDecode) XObject per page, full-bleed.
     Page box keeps the image aspect ratio with the long
     edge at A4 length (841.89 pt), so pages print sensibly
     in either orientation with no distortion or cropping. */

  function pdfNumber(n) {
    return String(Math.round(n * 100) / 100);
  }

  /* buildPdf(pages, pageDims) -> Uint8Array
     pages: array of JPEG bytes (Uint8Array / ArrayBuffer /
       base64 / data URL) or page objects
       {jpeg|bytes|dataUrl|base64, width, height,
        pageWidthPt, pageHeightPt}.
     pageDims: optional parallel array (or single object) of
       {width, height} image pixels and/or
       {pageWidthPt, pageHeightPt}; pixel size is read from
       the JPEG frame header when not supplied.
     Throws on no pages, empty page bytes, or a page whose
     pixel size can be determined neither way. */
  function buildPdf(pages, pageDims) {
    if (!Array.isArray(pages) || pages.length === 0) {
      throw new Error('buildPdf: at least one page is required');
    }
    var dimsList = Array.isArray(pageDims) ? pageDims
      : (pageDims ? pages.map(function () { return pageDims; }) : []);
    var pageInfos = pages.map(function (page, index) {
      var bytes = toBytes(page);
      if (!bytes || bytes.length === 0) {
        throw new Error('buildPdf: page ' + (index + 1) + ' has no image bytes');
      }
      var dims = dimsList[index] || {};
      var fromJpeg = jpegSize(bytes);
      var width = Math.round(Number(
        dims.width || (page && page.width) || (fromJpeg && fromJpeg.width)));
      var height = Math.round(Number(
        dims.height || (page && page.height) || (fromJpeg && fromJpeg.height)));
      if (!(width > 0) || !(height > 0)) {
        throw new Error('buildPdf: page ' + (index + 1) +
          ' image size is unknown (not a readable JPEG and no dims given)');
      }
      var components = (fromJpeg && fromJpeg.components) ||
        Number(dims.components || (page && page.components)) || 3;
      var pageW = Number(dims.pageWidthPt || (page && page.pageWidthPt));
      var pageH = Number(dims.pageHeightPt || (page && page.pageHeightPt));
      if (!(pageW > 0) || !(pageH > 0)) {
        var longEdgePt = 841.89; /* A4 long edge */
        if (width >= height) {
          pageW = longEdgePt;
          pageH = longEdgePt * height / width;
        } else {
          pageH = longEdgePt;
          pageW = longEdgePt * width / height;
        }
      }
      return {
        bytes: bytes, width: width, height: height,
        components: components, pageW: pageW, pageH: pageH
      };
    });

    /* Object layout: 1 Catalog, 2 Pages, then per page
       Page / Contents / Image. */
    var objects = [];   /* index 0 = object 1; Uint8Array bodies */
    var kids = pageInfos.map(function (_, i) {
      return (3 + i * 3) + ' 0 R';
    }).join(' ');
    objects.push(asciiBytes('<< /Type /Catalog /Pages 2 0 R >>'));
    objects.push(asciiBytes('<< /Type /Pages /Kids [' + kids +
      '] /Count ' + pageInfos.length + ' >>'));
    pageInfos.forEach(function (info, i) {
      var pageObj = 3 + i * 3;
      var contentObj = pageObj + 1;
      var imageObj = pageObj + 2;
      var w = pdfNumber(info.pageW), h = pdfNumber(info.pageH);
      objects.push(asciiBytes(
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + w + ' ' + h + '] ' +
        '/Resources << /XObject << /Im0 ' + imageObj + ' 0 R >> >> ' +
        '/Contents ' + contentObj + ' 0 R >>'));
      var content = 'q\n' + w + ' 0 0 ' + h + ' 0 0 cm\n/Im0 Do\nQ\n';
      objects.push(asciiBytes(
        '<< /Length ' + content.length + ' >>\nstream\n' + content +
        'endstream'));
      var colorSpace = info.components === 1 ? '/DeviceGray'
        : info.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
      var decode = info.components === 4
        ? ' /Decode [1 0 1 0 1 0 1 0]' : '';
      var dict = '<< /Type /XObject /Subtype /Image /Width ' + info.width +
        ' /Height ' + info.height + ' /ColorSpace ' + colorSpace +
        ' /BitsPerComponent 8 /Filter /DCTDecode' + decode +
        ' /Length ' + info.bytes.length + ' >>\nstream\n';
      var imageObject = new Uint8Array(
        dict.length + info.bytes.length + '\nendstream'.length);
      imageObject.set(asciiBytes(dict), 0);
      imageObject.set(info.bytes, dict.length);
      imageObject.set(asciiBytes('\nendstream'), dict.length + info.bytes.length);
      objects.push(imageObject);
    });

    var chunks = [];
    var offset = 0;
    function push(bytes) { chunks.push(bytes); offset += bytes.length; }
    /* Header + binary comment so tools treat the file as binary. */
    push(asciiBytes('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
    var offsets = [];
    objects.forEach(function (body, i) {
      offsets.push(offset);
      push(asciiBytes((i + 1) + ' 0 obj\n'));
      push(body);
      push(asciiBytes('\nendobj\n'));
    });
    var xrefOffset = offset;
    var xref = 'xref\n0 ' + (objects.length + 1) + '\n' +
      '0000000000 65535 f \n';
    offsets.forEach(function (off) {
      var padded = String(off);
      while (padded.length < 10) padded = '0' + padded;
      xref += padded + ' 00000 n \n';
    });
    xref += 'trailer\n<< /Size ' + (objects.length + 1) +
      ' /Root 1 0 R >>\nstartxref\n' + xrefOffset + '\n%%EOF\n';
    push(asciiBytes(xref));

    var pdf = new Uint8Array(offset);
    var at = 0;
    chunks.forEach(function (chunk) { pdf.set(chunk, at); at += chunk.length; });
    return pdf;
  }

  function pdfPageCount(bytes) {
    var b = toBytes(bytes);
    if (!b || b.length === 0) return 0;
    var text = bytesToLatin1(b);
    var pagesMatch = text.match(/\/Type\s*\/Pages\b[\s\S]*?\/Count\s+(\d+)/);
    if (pagesMatch) return parseInt(pagesMatch[1], 10) || 0;
    var pageMatches = text.match(/\/Type\s*\/Page(?![A-Za-z])/g);
    return pageMatches ? pageMatches.length : 0;
  }

  /* Structural check used by tests (and available to the
     coordinator): header, EOF marker, startxref pointing at
     the xref table, every in-use xref offset landing exactly
     on its "N 0 obj", and a page count. This validates the
     container, not that a viewer likes the JPEG streams. */
  function validatePdf(bytes) {
    var errors = [];
    var b = toBytes(bytes);
    if (!b || b.length === 0) {
      return { ok: false, pageCount: 0, objectCount: 0,
               errors: ['empty input'] };
    }
    var text = bytesToLatin1(b);
    if (text.slice(0, 5) !== '%PDF-') errors.push('missing %PDF- header');
    if (text.slice(-32).indexOf('%%EOF') === -1) {
      errors.push('missing %%EOF at end of file');
    }
    var objectCount = 0;
    var startxref = text.match(/startxref\s+(\d+)\s+%%EOF/);
    if (!startxref) {
      errors.push('missing startxref');
    } else {
      var xrefAt = parseInt(startxref[1], 10);
      if (text.slice(xrefAt, xrefAt + 4) !== 'xref') {
        errors.push('startxref does not point at the xref table');
      } else {
        var section = text.slice(xrefAt).match(/^xref\s+0\s+(\d+)\s+/);
        if (!section) {
          errors.push('unreadable xref section header');
        } else {
          var count = parseInt(section[1], 10);
          objectCount = count - 1;
          var entriesAt = xrefAt + section[0].length;
          for (var i = 0; i < count; i++) {
            var entry = text.slice(entriesAt + i * 20, entriesAt + i * 20 + 20);
            var parsed = entry.match(/^(\d{10}) (\d{5}) ([nf])/);
            if (!parsed) {
              errors.push('xref entry ' + i + ' is malformed');
              continue;
            }
            if (parsed[3] === 'n') {
              var off = parseInt(parsed[1], 10);
              var expect = i + ' 0 obj';
              if (text.slice(off, off + expect.length) !== expect) {
                errors.push('xref offset for object ' + i +
                  ' does not point at "' + expect + '"');
              }
            }
          }
        }
      }
    }
    var pageCount = pdfPageCount(b);
    if (pageCount < 1) errors.push('no pages found');
    return {
      ok: errors.length === 0, pageCount: pageCount,
      objectCount: objectCount, errors: errors
    };
  }

  function makeScanFileName(date) {
    var d = date instanceof Date ? date : new Date();
    function pad(n) { return (n < 10 ? '0' : '') + n; }
    return 'Ksri-scan-' + d.getFullYear() + pad(d.getMonth() + 1) +
      pad(d.getDate()) + '-' + pad(d.getHours()) + pad(d.getMinutes()) +
      pad(d.getSeconds()) + '.pdf';
  }
  function sanitizePdfFileName(name) {
    var clean = String(name || '')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/^\.+/, '')
      .trim()
      .slice(0, 100);
    if (!clean) clean = makeScanFileName();
    if (!/\.pdf$/i.test(clean)) clean += '.pdf';
    return clean;
  }
  function formatBytes(n) {
    var bytes = Number(n) || 0;
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MB';
  }

  /* ==========================================================
     UI — full-screen overlay (own DOM, not the bottom-sheet
     modal: corner dragging needs the whole screen). Styles
     are injected once, prefixed ds-, so no styles.css change
     is required for the feature to lay out correctly.
     ========================================================== */

  var stylesInjected = false;
  function ensureStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    try {
      if (!global.document || !global.document.createElement) return;
      if (global.document.getElementById('ksri-doc-scanner-styles')) return;
      var style = global.document.createElement('style');
      style.id = 'ksri-doc-scanner-styles';
      style.textContent = [
        '#ksri-doc-scanner{position:fixed;inset:0;z-index:90;background:#14100e;color:#f5efe9;display:flex;flex-direction:column;font-family:inherit}',
        '#ksri-doc-scanner .ds-head{display:flex;align-items:center;gap:10px;padding:14px 16px 8px}',
        '#ksri-doc-scanner .ds-title{font-size:17px;font-weight:700;flex:1}',
        '#ksri-doc-scanner .ds-body{flex:1;overflow-y:auto;padding:8px 16px 20px}',
        '#ksri-doc-scanner .ds-note{font-size:13px;line-height:1.5;color:#cfc4b8;margin:8px 0}',
        '#ksri-doc-scanner .ds-status{font-size:13px;line-height:1.5;color:#ffd9a8;margin:10px 0;min-height:18px}',
        '#ksri-doc-scanner .ds-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;padding:13px 14px;margin:8px 0;border-radius:24px;border:1px solid rgba(245,239,233,.35);background:transparent;color:#f5efe9;font-size:15px;font-weight:600;cursor:pointer}',
        '#ksri-doc-scanner .ds-btn.primary{background:#bc6c4a;border-color:#bc6c4a;color:#fff}',
        '#ksri-doc-scanner .ds-btn:disabled{opacity:.45}',
        '#ksri-doc-scanner .ds-row{display:flex;gap:8px}',
        '#ksri-doc-scanner .ds-row .ds-btn{flex:1}',
        '#ksri-doc-scanner .ds-video-wrap{position:relative;border-radius:16px;overflow:hidden;background:#000;aspect-ratio:3/4;max-height:62dvh;margin:8px auto;width:100%}',
        '#ksri-doc-scanner .ds-video{width:100%;height:100%;object-fit:cover;display:block}',
        '#ksri-doc-scanner .ds-guide{position:absolute;inset:7% 9%;border:2px dashed rgba(255,255,255,.75);border-radius:10px;pointer-events:none}',
        '#ksri-doc-scanner .ds-capture{width:72px;height:72px;border-radius:50%;border:4px solid #fff;background:#bc6c4a;margin:14px auto 4px;display:block;cursor:pointer}',
        '#ksri-doc-scanner .ds-stage-wrap{text-align:center}',
        '#ksri-doc-scanner .ds-stage{position:relative;display:inline-block;line-height:0;max-width:100%;touch-action:none}',
        '#ksri-doc-scanner .ds-stage img{max-width:100%;max-height:56dvh;border-radius:8px}',
        '#ksri-doc-scanner .ds-stage svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none}',
        '#ksri-doc-scanner .ds-handle{position:absolute;width:44px;height:44px;margin:-22px 0 0 -22px;border-radius:50%;border:3px solid #fff;background:rgba(188,108,74,.85);cursor:grab;touch-action:none;padding:0}',
        '#ksri-doc-scanner .ds-preview{text-align:center}',
        '#ksri-doc-scanner .ds-preview img{max-width:100%;max-height:52dvh;border-radius:8px;background:#fff}',
        '#ksri-doc-scanner .ds-seg{display:flex;gap:6px;margin:12px 0}',
        '#ksri-doc-scanner .ds-seg button{flex:1;padding:10px 4px;border-radius:18px;border:1px solid rgba(245,239,233,.35);background:transparent;color:#f5efe9;font-size:14px;font-weight:600;cursor:pointer}',
        '#ksri-doc-scanner .ds-seg button.on{background:#bc6c4a;border-color:#bc6c4a;color:#fff}',
        '#ksri-doc-scanner .ds-slider{width:100%;margin:6px 0 2px}',
        '#ksri-doc-scanner .ds-pages{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}',
        '#ksri-doc-scanner .ds-page{width:96px;text-align:center}',
        '#ksri-doc-scanner .ds-page img{width:96px;height:124px;object-fit:cover;border-radius:8px;background:#fff;display:block}',
        '#ksri-doc-scanner .ds-page .ds-pnum{font-size:12px;color:#cfc4b8;margin:4px 0}',
        '#ksri-doc-scanner .ds-page .ds-pbtns{display:flex;gap:4px;justify-content:center}',
        '#ksri-doc-scanner .ds-page .ds-pbtns button{flex:1;padding:5px 0;border-radius:10px;border:1px solid rgba(245,239,233,.35);background:transparent;color:#f5efe9;font-size:12px;cursor:pointer}',
        '#ksri-doc-scanner .ds-page .ds-pbtns button:disabled{opacity:.35}',
        '#ksri-doc-scanner .ds-name{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid rgba(245,239,233,.35);background:rgba(255,255,255,.06);color:#f5efe9;font-size:15px;margin:6px 0}',
        '#ksri-doc-scanner .ds-hidden{display:none !important}'
      ].join('\n');
      (global.document.head || global.document.documentElement)
        .appendChild(style);
    } catch (e) { /* inline layout still usable without styles */ }
  }

  var session = null;
  /* session: { options, chatId, pages:[], screen, stream,
       watchdog, current, editingIndex, fileName, version,
       prepared, preparedVersion, busy, resolve, promise }
     page:    { sourceDataUrl, srcW, srcH, corners (normalised
       0..1, TL/TR/BR/BL), mode, contrast, thumbDataUrl }
     current: page-shaped working copy + { detected, note,
       warpedRaw, previewDataUrl }                        */

  function overlayEl() {
    return global.document &&
      global.document.getElementById('ksri-doc-scanner');
  }
  function render(html) {
    var el = overlayEl();
    if (el) el.innerHTML = html;
  }
  function headHtml(title) {
    return '<div class="ds-head"><div class="ds-title">' +
      ic('file-text') + ' ' + esc(title) + '</div>' +
      '<button type="button" class="ds-btn" style="width:auto;margin:0;padding:8px 14px" ' +
      'aria-label="Close scanner" onclick="docScannerCancel()">' +
      ic('x') + ' Close</button></div>';
  }
  var LIMITS_COPY =
    'Edge finding is plain code — no AI and no OCR. It works best ' +
    'with the page flat on a plain background that contrasts with ' +
    'the paper; busy backgrounds, shadows and glare can fool it, ' +
    'so you can drag the corners yourself. The PDF holds a photo ' +
    'of each page: the text is not searchable or copyable.';

  function openDocScanner(options) {
    ensureStyles();
    if (!global.document || !global.document.body) {
      return Promise.resolve(null);
    }
    if (session) {
      toast('The document scanner is already open');
      return session.promise;
    }
    var opts = options && typeof options === 'object' ? options : {};
    session = {
      options: opts,
      chatId: opts.chatId || null,
      pages: [],
      screen: 'source',
      stream: null,
      watchdog: null,
      current: null,
      editingIndex: -1,
      fileName: sanitizePdfFileName(opts.fileName || makeScanFileName()),
      version: 0,
      prepared: null,
      preparedVersion: -1,
      busy: false,
      resolve: null,
      promise: null
    };
    session.promise = new Promise(function (resolve) {
      session.resolve = resolve;
    });
    var el = global.document.createElement('div');
    el.id = 'ksri-doc-scanner';
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-label', 'Document scanner');
    global.document.body.appendChild(el);
    renderSource();
    return session.promise;
  }

  function closeSession(result) {
    if (!session) return;
    var resolve = session.resolve;
    stopCamera();
    var el = overlayEl();
    if (el && el.parentNode) el.parentNode.removeChild(el);
    session = null;
    if (resolve) resolve(result || null);
  }

  function docScannerCancel() {
    if (!session) return;
    if (session.pages.length > 0 && session.screen !== 'discard') {
      stopCamera();
      session.screen = 'discard';
      render(headHtml('Discard scan?') +
        '<div class="ds-body"><p class="ds-note">You have scanned ' +
        session.pages.length + (session.pages.length === 1 ? ' page' : ' pages') +
        ' and have not sent or saved the PDF yet. Discard them?</p>' +
        '<button type="button" class="ds-btn primary" onclick="docScannerKeepScanning()">Keep scanning</button>' +
        '<button type="button" class="ds-btn" onclick="docScannerDiscard()">Discard pages</button>' +
        '</div>');
      return;
    }
    closeSession(null);
  }
  function docScannerDiscard() { closeSession(null); }
  function docScannerKeepScanning() {
    if (!session) return;
    if (session.pages.length) renderPages();
    else renderSource();
  }

  /* ---------- source screen ---------- */
  function renderSource() {
    if (!session) return;
    stopCamera();
    session.screen = 'source';
    session.current = null;
    var hasPages = session.pages.length > 0;
    render(headHtml(hasPages ? 'Add a page' : 'Scan document') +
      '<div class="ds-body">' +
      '<p class="ds-note">' + LIMITS_COPY + '</p>' +
      (hasPages
        ? '<p class="ds-note">' + session.pages.length + ' of ' + MAX_PAGES +
          ' pages scanned so far.</p>'
        : '') +
      '<button type="button" class="ds-btn primary" onclick="docScannerOpenCamera()">' +
        ic('camera') + ' Take photo</button>' +
      '<label class="ds-btn" for="ds-gallery-input">' + ic('image') +
        ' Choose from gallery</label>' +
      '<input id="ds-gallery-input" type="file" accept="image/*" multiple ' +
        'class="ds-hidden" onchange="docScannerPickGallery(this)">' +
      (hasPages
        ? '<button type="button" class="ds-btn" onclick="docScannerBackToPages()">' +
          ic('check') + ' Done adding — review pages</button>'
        : '') +
      '<p class="ds-note">Tip: fill the frame with the page, keep the ' +
      'phone straight above it, and avoid shadows across the paper.</p>' +
      '</div>');
  }

  /* ---------- camera ---------- */
  function stopCamera() {
    if (!session) return;
    if (session.watchdog) {
      global.clearInterval(session.watchdog);
      session.watchdog = null;
    }
    if (session.stream) {
      session.stream.getTracks().forEach(function (track) {
        try { track.stop(); } catch (e) { /* already stopped */ }
      });
      session.stream = null;
    }
    var video = global.document &&
      global.document.getElementById('ds-video');
    if (video) {
      try { video.pause(); } catch (e) { /* ignore */ }
      video.srcObject = null;
    }
  }
  function setCameraStatus(text, showStart) {
    var el = global.document &&
      global.document.getElementById('ds-camera-status');
    if (el) el.textContent = text;
    var startBtn = global.document &&
      global.document.getElementById('ds-camera-start');
    if (startBtn) startBtn.classList.toggle('ds-hidden', !showStart);
    var captureBtn = global.document &&
      global.document.getElementById('ds-capture-btn');
    if (captureBtn) captureBtn.disabled = !!showStart;
  }

  function docScannerOpenCamera() {
    if (!session) return;
    if (session.pages.length >= MAX_PAGES && session.editingIndex < 0) {
      toastError('That is the ' + MAX_PAGES +
        '-page limit for one scan. Send or save this PDF first.');
      return;
    }
    session.screen = 'camera';
    render(headHtml(session.editingIndex >= 0 ? 'Retake page' : 'Scan page') +
      '<div class="ds-body">' +
      '<div class="ds-video-wrap">' +
      '<video id="ds-video" class="ds-video" autoplay muted playsinline></video>' +
      '<div class="ds-guide"></div></div>' +
      '<p class="ds-status" id="ds-camera-status">Starting camera…</p>' +
      '<button type="button" id="ds-capture-btn" class="ds-capture" ' +
        'aria-label="Capture page" onclick="docScannerCapture()"></button>' +
      '<button type="button" id="ds-camera-start" class="ds-btn primary ds-hidden" ' +
        'onclick="docScannerStartCamera()">' + ic('camera') +
        ' Start camera</button>' +
      '<button type="button" id="ds-torch-btn" class="ds-btn ds-hidden" ' +
        'onclick="docScannerTorch()">' + ic('zap') + ' Torch</button>' +
      '<label class="ds-btn" for="ds-gallery-input">' + ic('image') +
        ' Choose from gallery instead</label>' +
      '<input id="ds-gallery-input" type="file" accept="image/*" multiple ' +
        'class="ds-hidden" onchange="docScannerPickGallery(this)">' +
      '<button type="button" class="ds-btn" onclick="docScannerBackFromCamera()">' +
        ic('back') + ' Back</button>' +
      '</div>');
    startCamera();
  }
  function docScannerBackFromCamera() {
    if (!session) return;
    stopCamera();
    session.editingIndex = -1;
    if (session.pages.length) renderPages();
    else renderSource();
  }
  function docScannerStartCamera() { startCamera(); }

  function startCamera() {
    if (!session) return;
    stopCamera();
    var mediaDevices = global.navigator && global.navigator.mediaDevices;
    if (!mediaDevices || !mediaDevices.getUserMedia) {
      setCameraStatus('Camera is not available here — use the installed ' +
        'app, or choose a photo from the gallery below.', true);
      return;
    }
    setCameraStatus('Starting camera…', false);
    /* CAMERA is already declared for calls and Capacitor's
       bridge requests the runtime permission when the WebView
       asks — same path as video calls / QR scanning. */
    var constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1920 },
        height: { ideal: 1440 }
      }
    };
    mediaDevices.getUserMedia(constraints).catch(function (err) {
      if (err && (err.name === 'OverconstrainedError' ||
                  err.name === 'NotFoundError')) {
        return mediaDevices.getUserMedia({ audio: false, video: true });
      }
      throw err;
    }).then(function (stream) {
      var video = global.document &&
        global.document.getElementById('ds-video');
      if (!session || session.screen !== 'camera' || !video) {
        /* Scanner closed/moved on while permission was pending. */
        stream.getTracks().forEach(function (t) { t.stop(); });
        return;
      }
      session.stream = stream;
      session.torchOn = false;
      video.srcObject = stream;
      var playPromise = video.play && video.play();
      if (playPromise && playPromise.catch) {
        playPromise.catch(function () { /* autoplay */ });
      }
      setCameraStatus('Line the page up inside the frame, then tap ' +
        'the round button.', false);
      try {
        var track = stream.getVideoTracks()[0];
        var caps = track && track.getCapabilities && track.getCapabilities();
        if (caps && caps.torch) {
          var btn = global.document.getElementById('ds-torch-btn');
          if (btn) btn.classList.remove('ds-hidden');
        }
      } catch (e) { /* torch is a bonus, never a requirement */ }
      /* If the overlay is torn down some other way (app
         navigation, coordinator cleanup), never leak the
         camera. */
      session.watchdog = global.setInterval(function () {
        if (!session || !overlayEl()) {
          stopCamera();
          if (session && !overlayEl()) closeSession(null);
        }
      }, 600);
    }).catch(function (err) {
      var message;
      if (typeof global.mediaDeniedMessage === 'function') {
        message = global.mediaDeniedMessage(err, 'video');
      } else if (err && (err.name === 'NotAllowedError' ||
                         err.name === 'SecurityError')) {
        message = 'Ksri could not use your camera — permission was ' +
          'denied. Allow it in Android Settings → Apps → Ksri → ' +
          'Permissions → Camera, then try again.';
      } else if (err && err.name === 'NotReadableError') {
        message = 'Your camera is busy in another app — close that ' +
          'app and try again.';
      } else {
        message = 'Could not start the camera.';
      }
      setCameraStatus(message +
        ' You can still choose a photo from the gallery below.', true);
    });
  }
  function docScannerTorch() {
    if (!session || !session.stream) return;
    var track = session.stream.getVideoTracks()[0];
    if (!track || !track.applyConstraints) return;
    session.torchOn = !session.torchOn;
    track.applyConstraints({ advanced: [{ torch: session.torchOn }] })
      .catch(function () { toast('Torch is not available on this camera.'); });
  }
  /* App switched away: release the camera; the overlay stays
     and offers Start camera when the user returns. */
  try {
    if (global.document && global.document.addEventListener) {
      global.document.addEventListener('visibilitychange', function () {
        if (global.document.hidden && session && session.stream) {
          stopCamera();
          if (session && session.screen === 'camera') {
            setCameraStatus('Camera stopped while Ksri was in the ' +
              'background. Tap Start camera, or choose from the ' +
              'gallery.', true);
          }
        }
      });
    }
  } catch (e) { /* ignore */ }

  function canvasFromSource(source, srcW, srcH, maxEdge) {
    var scale = Math.min(1, maxEdge / Math.max(srcW, srcH));
    var canvas = global.document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(srcW * scale));
    canvas.height = Math.max(1, Math.round(srcH * scale));
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return canvas;
  }

  function docScannerCapture() {
    if (!session || session.busy) return;
    var video = global.document &&
      global.document.getElementById('ds-video');
    if (!video || !video.videoWidth || !video.videoHeight) {
      toastError('The camera is not ready yet — wait a moment and try again.');
      return;
    }
    var canvas = canvasFromSource(
      video, video.videoWidth, video.videoHeight, MAX_SOURCE_EDGE);
    stopCamera();
    beginCrop(canvas);
  }

  /* ---------- gallery import ---------- */
  function decodeFileToCanvas(file) {
    return new Promise(function (resolve, reject) {
      function fromBitmap(bitmap) {
        try {
          var canvas = canvasFromSource(
            bitmap, bitmap.width, bitmap.height, MAX_SOURCE_EDGE);
          if (bitmap.close) bitmap.close();
          resolve(canvas);
        } catch (e) { reject(e); }
      }
      function fromImage() {
        if (!global.URL || !global.URL.createObjectURL) {
          reject(new Error('image import unavailable'));
          return;
        }
        var url = global.URL.createObjectURL(file);
        var img = new global.Image();
        img.onload = function () {
          try {
            var canvas = canvasFromSource(
              img, img.naturalWidth, img.naturalHeight, MAX_SOURCE_EDGE);
            global.URL.revokeObjectURL(url);
            resolve(canvas);
          } catch (e) {
            global.URL.revokeObjectURL(url);
            reject(e);
          }
        };
        img.onerror = function () {
          global.URL.revokeObjectURL(url);
          reject(new Error('image load failed'));
        };
        img.src = url;
      }
      /* imageOrientation:'from-image' honours EXIF rotation
         where the WebView supports it; the Image fallback may
         show a sideways photo, which Rotate then fixes. */
      if (typeof global.createImageBitmap === 'function') {
        global.createImageBitmap(file, { imageOrientation: 'from-image' })
          .then(fromBitmap)
          .catch(function () {
            global.createImageBitmap(file).then(fromBitmap).catch(fromImage);
          });
      } else {
        fromImage();
      }
    });
  }

  function docScannerPickGallery(input) {
    if (!session || !input || !input.files || !input.files.length) return;
    var files = Array.prototype.slice.call(input.files);
    input.value = '';
    stopCamera();
    if (files.length === 1) {
      decodeFileToCanvas(files[0]).then(function (canvas) {
        if (session) beginCrop(canvas);
      }).catch(function () {
        toastError('That image could not be read. Try another photo.');
        if (session && session.screen === 'camera') docScannerOpenCamera();
      });
      return;
    }
    /* Several photos at once: auto-corner each and add them
       straight to the page list (each stays editable). */
    if (session.busy) return;
    session.busy = true;
    session.editingIndex = -1;
    toast('Adding ' + files.length + ' photos as pages…');
    var chain = Promise.resolve();
    var added = 0, skipped = 0;
    files.forEach(function (file) {
      chain = chain.then(function () {
        if (!session || session.pages.length >= MAX_PAGES) {
          skipped++;
          return null;
        }
        return decodeFileToCanvas(file).then(function (canvas) {
          if (!session) return;
          var page = pageFromCanvas(canvas);
          return refreshThumb(page).then(function () {
            if (!session) return;
            session.pages.push(page);
            session.version++;
            added++;
          });
        }).catch(function () { skipped++; });
      });
    });
    chain.then(function () {
      if (!session) return;
      session.busy = false;
      if (added) {
        toast(added + (added === 1 ? ' page' : ' pages') + ' added' +
          (skipped ? ' — ' + skipped + ' skipped (unreadable or over the ' +
            MAX_PAGES + '-page limit)' : ''));
        renderPages();
      } else {
        toastError('None of those images could be read as pages.');
        renderSource();
      }
    });
  }

  /* ---------- crop (corner adjustment) ---------- */

  /* Detect corners on a downscaled grayscale copy; returns
     normalised corners + whether detection actually found
     edges (for the honest note on the crop screen). */
  function detectOnCanvas(canvas) {
    try {
      var small = canvasFromSource(
        canvas, canvas.width, canvas.height, DETECT_EDGE);
      var ctx = small.getContext('2d');
      var imageData = ctx.getImageData(0, 0, small.width, small.height);
      var gray = toGrayscale({
        data: imageData.data, width: small.width, height: small.height
      });
      var result = detectCorners(gray.data, small.width, small.height);
      return {
        found: result.found,
        corners: result.corners.map(function (p) {
          return {
            x: clamp(p.x / Math.max(1, small.width - 1), 0, 1),
            y: clamp(p.y / Math.max(1, small.height - 1), 0, 1)
          };
        })
      };
    } catch (e) {
      return {
        found: false,
        corners: fullFrameCorners(100, 100).map(function (p) {
          return { x: p.x / 99, y: p.y / 99 };
        })
      };
    }
  }

  function pageFromCanvas(canvas) {
    var detected = detectOnCanvas(canvas);
    return {
      sourceDataUrl: canvas.toDataURL('image/jpeg', 0.92),
      srcW: canvas.width,
      srcH: canvas.height,
      corners: detected.corners,
      detected: detected.found,
      mode: 'colour',
      contrast: 10,
      thumbDataUrl: null
    };
  }

  function beginCrop(canvas) {
    if (!session) return;
    var page = pageFromCanvas(canvas);
    if (session.editingIndex >= 0 && session.pages[session.editingIndex]) {
      /* Retake: keep the page's enhance settings. */
      page.mode = session.pages[session.editingIndex].mode;
      page.contrast = session.pages[session.editingIndex].contrast;
    }
    session.current = page;
    renderCrop();
  }

  function cornersNote() {
    var cur = session.current;
    if (!cur) return '';
    return cur.detected
      ? 'Edges found — drag any corner to fine-tune, then tap Use page.'
      : 'Couldn’t find the page edges — drag the four corners to ' +
        'the corners of the paper, then tap Use page.';
  }

  function renderCrop() {
    if (!session || !session.current) return;
    session.screen = 'crop';
    var cur = session.current;
    var points = cur.corners.map(function (p) {
      return (p.x * 100) + ',' + (p.y * 100);
    }).join(' ');
    var handles = cur.corners.map(function (p, i) {
      return '<button type="button" class="ds-handle" data-corner="' + i +
        '" aria-label="Corner ' + (i + 1) + '" style="left:' +
        (p.x * 100) + '%;top:' + (p.y * 100) + '%"></button>';
    }).join('');
    render(headHtml('Adjust corners') +
      '<div class="ds-body">' +
      '<p class="ds-note" id="ds-crop-note">' + esc(cornersNote()) + '</p>' +
      '<div class="ds-stage-wrap"><div class="ds-stage" id="ds-stage">' +
      '<img src="' + cur.sourceDataUrl + '" alt="Scanned page photo">' +
      '<svg viewBox="0 0 100 100" preserveAspectRatio="none">' +
      '<polygon id="ds-quad" points="' + points + '" fill="rgba(188,108,74,.18)" ' +
      'stroke="#ffb37a" stroke-width="2" vector-effect="non-scaling-stroke"/>' +
      '</svg>' + handles + '</div></div>' +
      '<div class="ds-row">' +
      '<button type="button" class="ds-btn" onclick="docScannerResetCorners()">' +
        ic('target') + ' Auto-detect</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerFullFrame()">' +
        ic('screen') + ' Full frame</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerRotate()">' +
        ic('flip') + ' Rotate</button>' +
      '</div>' +
      '<button type="button" class="ds-btn primary" onclick="docScannerUseCorners()">' +
        ic('check') + ' Use page</button>' +
      '<div class="ds-row">' +
      '<button type="button" class="ds-btn" onclick="docScannerRetake()">' +
        ic('camera') + ' Retake</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerCancelCurrent()">' +
        ic('x') + ' Cancel page</button>' +
      '</div></div>');
    bindCornerDrag();
  }

  function updateQuadDom() {
    if (!session || !session.current) return;
    var cur = session.current;
    var polygon = global.document.getElementById('ds-quad');
    if (polygon) {
      polygon.setAttribute('points', cur.corners.map(function (p) {
        return (p.x * 100) + ',' + (p.y * 100);
      }).join(' '));
    }
    var handles = global.document.querySelectorAll('.ds-handle');
    Array.prototype.forEach.call(handles, function (handle) {
      var i = Number(handle.getAttribute('data-corner'));
      handle.style.left = (cur.corners[i].x * 100) + '%';
      handle.style.top = (cur.corners[i].y * 100) + '%';
    });
  }

  /* Pointer events cover touch + mouse in the WebView; each
     handle captures its pointer so fast drags stay tracked. */
  function bindCornerDrag() {
    var stage = global.document.getElementById('ds-stage');
    if (!stage || !session || !session.current) return;
    var handles = stage.querySelectorAll('.ds-handle');
    Array.prototype.forEach.call(handles, function (handle) {
      handle.addEventListener('pointerdown', function (ev) {
        ev.preventDefault();
        var index = Number(handle.getAttribute('data-corner'));
        try { handle.setPointerCapture(ev.pointerId); } catch (e) { /* ok */ }
        function move(moveEv) {
          if (!session || !session.current) return;
          var rect = stage.getBoundingClientRect();
          if (!rect.width || !rect.height) return;
          session.current.corners[index] = {
            x: clamp((moveEv.clientX - rect.left) / rect.width, 0, 1),
            y: clamp((moveEv.clientY - rect.top) / rect.height, 0, 1)
          };
          session.current.detected = true; /* user-placed now */
          updateQuadDom();
        }
        function up() {
          handle.removeEventListener('pointermove', move);
          handle.removeEventListener('pointerup', up);
          handle.removeEventListener('pointercancel', up);
        }
        handle.addEventListener('pointermove', move);
        handle.addEventListener('pointerup', up);
        handle.addEventListener('pointercancel', up);
      });
    });
  }

  function loadCanvasFromDataUrl(dataUrl) {
    return new Promise(function (resolve, reject) {
      var img = new global.Image();
      img.onload = function () {
        try {
          resolve(canvasFromSource(
            img, img.naturalWidth, img.naturalHeight, MAX_SOURCE_EDGE));
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error('image load failed')); };
      img.src = dataUrl;
    });
  }

  function docScannerResetCorners() {
    if (!session || !session.current || session.busy) return;
    session.busy = true;
    loadCanvasFromDataUrl(session.current.sourceDataUrl)
      .then(function (canvas) {
        if (!session || !session.current) return;
        var detected = detectOnCanvas(canvas);
        session.current.corners = detected.corners;
        session.current.detected = detected.found;
        session.busy = false;
        renderCrop();
        if (!detected.found) {
          toast('Still couldn’t find the edges — drag the corners ' +
            'to the paper corners.');
        }
      })
      .catch(function () {
        if (session) session.busy = false;
        toastError('Could not re-check that photo.');
      });
  }
  function docScannerFullFrame() {
    if (!session || !session.current) return;
    session.current.corners = fullFrameCorners(100, 100).map(function (p) {
      return { x: p.x / 99, y: p.y / 99 };
    });
    session.current.detected = true;
    updateQuadDom();
    var note = global.document.getElementById('ds-crop-note');
    if (note) {
      note.textContent = 'Corners reset to the full frame — drag any ' +
        'corner to fine-tune, then tap Use page.';
    }
  }

  /* Rotate the working photo 90° clockwise. On the crop
     screen corners are re-detected; on the enhance screen
     the existing corners rotate with the photo. */
  function docScannerRotate() {
    if (!session || !session.current || session.busy) return;
    var screen = session.screen;
    session.busy = true;
    loadCanvasFromDataUrl(session.current.sourceDataUrl)
      .then(function (canvas) {
        if (!session || !session.current) return;
        var rotated = global.document.createElement('canvas');
        rotated.width = canvas.height;
        rotated.height = canvas.width;
        var ctx = rotated.getContext('2d');
        ctx.translate(rotated.width / 2, rotated.height / 2);
        ctx.rotate(Math.PI / 2);
        ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
        var cur = session.current;
        cur.sourceDataUrl = rotated.toDataURL('image/jpeg', 0.92);
        cur.srcW = rotated.width;
        cur.srcH = rotated.height;
        if (screen === 'enhance') {
          cur.corners = orderCorners(cur.corners.map(function (p) {
            return { x: 1 - p.y, y: p.x };
          })) || cur.corners;
          session.busy = false;
          renderEnhance();
        } else {
          var detected = detectOnCanvas(rotated);
          cur.corners = detected.corners;
          cur.detected = detected.found;
          session.busy = false;
          renderCrop();
        }
      })
      .catch(function () {
        if (session) session.busy = false;
        toastError('Could not rotate that photo.');
      });
  }

  function docScannerRetake() {
    if (!session) return;
    docScannerOpenCamera();
  }
  function docScannerCancelCurrent() {
    if (!session) return;
    session.current = null;
    session.editingIndex = -1;
    if (session.pages.length) renderPages();
    else renderSource();
  }

  function currentCornersPx(page) {
    return page.corners.map(function (p) {
      return { x: p.x * (page.srcW - 1), y: p.y * (page.srcH - 1) };
    });
  }

  function docScannerUseCorners() {
    if (!session || !session.current) return;
    var cur = session.current;
    if (!isValidQuad(currentCornersPx(cur), cur.srcW, cur.srcH)) {
      toastError('Those corners cross over each other or cover too ' +
        'little of the photo — drag each corner to its paper corner.');
      return;
    }
    cur.corners = orderCorners(cur.corners) || cur.corners;
    renderEnhance();
  }

  /* ---------- enhance ---------- */

  /* Warp + enhance a page at a given long-edge cap and
     return {canvas, width, height}. The heavy lifting is
     the pure warpPerspective/enhanceImageData above. */
  function putPixels(canvas, plain) {
    var ctx = canvas.getContext('2d');
    try {
      ctx.putImageData(
        new global.ImageData(plain.data, plain.width, plain.height), 0, 0);
    } catch (e) {
      var imageData = ctx.createImageData(plain.width, plain.height);
      imageData.data.set(plain.data);
      ctx.putImageData(imageData, 0, 0);
    }
  }

  function renderPageCanvas(page, maxEdge) {
    return loadCanvasFromDataUrl(page.sourceDataUrl).then(function (canvas) {
      var ctx = canvas.getContext('2d');
      var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      var cornersPx = page.corners.map(function (p) {
        return {
          x: p.x * (canvas.width - 1),
          y: p.y * (canvas.height - 1)
        };
      });
      var size = outputSizeForCorners(cornersPx, maxEdge);
      if (!size) throw new Error('bad page corners');
      var warped = warpPerspective(
        { data: imageData.data, width: canvas.width, height: canvas.height },
        cornersPx, size.width, size.height);
      var enhanced = enhanceImageData(warped, page.mode, page.contrast);
      var out = global.document.createElement('canvas');
      out.width = size.width;
      out.height = size.height;
      putPixels(out, enhanced);
      return { canvas: out, width: size.width, height: size.height,
               warpedRaw: warped };
    });
  }

  function refreshThumb(page) {
    return renderPageCanvas(page, 360).then(function (rendered) {
      page.thumbDataUrl = rendered.canvas.toDataURL('image/jpeg', 0.72);
      return page;
    }).catch(function () {
      page.thumbDataUrl = page.sourceDataUrl;
      return page;
    });
  }

  var contrastTimer = null;
  function renderEnhance() {
    if (!session || !session.current) return;
    session.screen = 'enhance';
    var cur = session.current;
    function segButton(mode, label) {
      return '<button type="button" class="' +
        (cur.mode === mode ? 'on' : '') +
        '" onclick="docScannerSetMode(\'' + mode + '\')">' + label +
        '</button>';
    }
    render(headHtml(session.editingIndex >= 0 ? 'Edit page' : 'Enhance page') +
      '<div class="ds-body">' +
      '<div class="ds-preview"><img id="ds-preview-img" alt="Straightened page preview"' +
      (cur.previewDataUrl ? ' src="' + cur.previewDataUrl + '"' : '') +
      '></div>' +
      '<p class="ds-status" id="ds-enhance-status">Straightening page…</p>' +
      '<div class="ds-seg">' +
      segButton('colour', 'Colour') +
      segButton('gray', 'Grayscale') +
      segButton('bw', 'B&amp;W') +
      '</div>' +
      '<p class="ds-note">Contrast <span id="ds-contrast-val">' +
        cur.contrast + '</span></p>' +
      '<input type="range" class="ds-slider" min="-60" max="80" step="1" ' +
        'value="' + cur.contrast + '" aria-label="Contrast" ' +
        'oninput="docScannerContrast(this)">' +
      '<div class="ds-row">' +
      '<button type="button" class="ds-btn" onclick="docScannerBackToCrop()">' +
        ic('edit') + ' Corners</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerRotate()">' +
        ic('flip') + ' Rotate</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerRetake()">' +
        ic('camera') + ' Retake</button>' +
      '</div>' +
      '<button type="button" class="ds-btn primary" onclick="docScannerConfirmPage()">' +
        ic('check') + (session.editingIndex >= 0 ? ' Save page' : ' Add page') +
        '</button>' +
      '<button type="button" class="ds-btn" onclick="docScannerCancelCurrent()">' +
        ic('x') + ' Cancel page</button>' +
      '</div>');
    refreshPreview();
  }

  function refreshPreview() {
    if (!session || !session.current) return;
    var cur = session.current;
    renderPageCanvas(cur, PREVIEW_EDGE).then(function (rendered) {
      if (!session || session.current !== cur ||
          session.screen !== 'enhance') return;
      cur.warpedRaw = rendered.warpedRaw;
      cur.previewDataUrl = rendered.canvas.toDataURL('image/jpeg', 0.8);
      var img = global.document.getElementById('ds-preview-img');
      if (img) img.src = cur.previewDataUrl;
      var status = global.document.getElementById('ds-enhance-status');
      if (status) {
        status.textContent = 'Straightened to ' + rendered.width + '×' +
          rendered.height + ' in preview (final page up to ' +
          MAX_OUTPUT_EDGE + ' px).';
      }
    }).catch(function () {
      var status = global.document &&
        global.document.getElementById('ds-enhance-status');
      if (status) {
        status.textContent = 'Could not straighten that page — go back ' +
          'to Corners and check the four corners.';
      }
    });
  }

  /* Mode/contrast changes re-enhance the cached warped
     pixels instead of re-warping the whole photo. */
  function reEnhancePreview() {
    if (!session || !session.current || !session.current.warpedRaw) {
      refreshPreview();
      return;
    }
    var cur = session.current;
    try {
      var enhanced = enhanceImageData(cur.warpedRaw, cur.mode, cur.contrast);
      var canvas = global.document.createElement('canvas');
      canvas.width = enhanced.width;
      canvas.height = enhanced.height;
      putPixels(canvas, enhanced);
      cur.previewDataUrl = canvas.toDataURL('image/jpeg', 0.8);
      var img = global.document.getElementById('ds-preview-img');
      if (img) img.src = cur.previewDataUrl;
    } catch (e) { refreshPreview(); }
  }
  function docScannerSetMode(mode) {
    if (!session || !session.current) return;
    session.current.mode = normalizeMode(mode);
    var buttons = global.document.querySelectorAll('.ds-seg button');
    var modes = ['colour', 'gray', 'bw'];
    Array.prototype.forEach.call(buttons, function (btn, i) {
      btn.classList.toggle('on', modes[i] === session.current.mode);
    });
    reEnhancePreview();
  }
  function docScannerContrast(input) {
    if (!session || !session.current || !input) return;
    session.current.contrast = clamp(Math.round(Number(input.value) || 0),
      -100, 100);
    var label = global.document.getElementById('ds-contrast-val');
    if (label) label.textContent = String(session.current.contrast);
    if (contrastTimer) global.clearTimeout(contrastTimer);
    contrastTimer = global.setTimeout(reEnhancePreview, 180);
  }
  function docScannerBackToCrop() {
    if (!session || !session.current) return;
    renderCrop();
  }

  function docScannerConfirmPage() {
    if (!session || !session.current || session.busy) return;
    var cur = session.current;
    var page = {
      sourceDataUrl: cur.sourceDataUrl,
      srcW: cur.srcW, srcH: cur.srcH,
      corners: cur.corners,
      detected: cur.detected,
      mode: cur.mode,
      contrast: cur.contrast,
      thumbDataUrl: null
    };
    session.busy = true;
    refreshThumb(page).then(function () {
      if (!session) return;
      session.busy = false;
      if (session.editingIndex >= 0 &&
          session.pages[session.editingIndex]) {
        session.pages[session.editingIndex] = page;
      } else {
        session.pages.push(page);
      }
      session.editingIndex = -1;
      session.current = null;
      session.version++;
      renderPages();
    });
  }

  /* ---------- pages list ---------- */
  function renderPages() {
    if (!session) return;
    stopCamera();
    session.screen = 'pages';
    session.current = null;
    var count = session.pages.length;
    var thumbs = session.pages.map(function (page, i) {
      return '<div class="ds-page">' +
        '<img src="' + (page.thumbDataUrl || page.sourceDataUrl) +
          '" alt="Page ' + (i + 1) + '">' +
        '<div class="ds-pnum">Page ' + (i + 1) + ' · ' +
          esc(page.mode === 'bw' ? 'B&W' : page.mode) + '</div>' +
        '<div class="ds-pbtns">' +
        '<button type="button" aria-label="Move page ' + (i + 1) +
          ' earlier" ' + (i === 0 ? 'disabled' : '') +
          ' onclick="docScannerMovePage(' + i + ',-1)">←</button>' +
        '<button type="button" aria-label="Move page ' + (i + 1) +
          ' later" ' + (i === count - 1 ? 'disabled' : '') +
          ' onclick="docScannerMovePage(' + i + ',1)">→</button>' +
        '</div><div class="ds-pbtns" style="margin-top:4px">' +
        '<button type="button" onclick="docScannerEditPage(' + i +
          ')">Edit</button>' +
        '<button type="button" onclick="docScannerRetakePage(' + i +
          ')">Retake</button>' +
        '<button type="button" aria-label="Delete page ' + (i + 1) +
          '" onclick="docScannerDeletePage(' + i + ')">Delete</button>' +
        '</div></div>';
    }).join('');
    var prepared = session.prepared &&
      session.preparedVersion === session.version ? session.prepared : null;
    render(headHtml('Scanned pages') +
      '<div class="ds-body">' +
      '<p class="ds-note">' + count + (count === 1 ? ' page' : ' pages') +
        ' · PDF of page photos (no OCR — text is not searchable).</p>' +
      '<div class="ds-pages">' + thumbs + '</div>' +
      '<label class="ds-note" for="ds-file-name">File name</label>' +
      '<input id="ds-file-name" class="ds-name" type="text" value="' +
        esc(session.fileName) + '" oninput="docScannerFileName(this)">' +
      '<p class="ds-status" id="ds-size">' +
        (prepared ? sizeLine(prepared) : 'Preparing PDF…') + '</p>' +
      (count < MAX_PAGES
        ? '<button type="button" class="ds-btn" onclick="docScannerAddPage()">' +
          ic('plus') + ' Add another page</button>'
        : '<p class="ds-note">Page limit reached (' + MAX_PAGES +
          '). Send or save this PDF to scan more.</p>') +
      '<button type="button" class="ds-btn primary" id="ds-finish-btn" ' +
        'onclick="docScannerFinish()">' + ic('send') + ' ' +
        (session.chatId ? 'Send PDF' : 'Done') + '</button>' +
      '<button type="button" class="ds-btn" id="ds-save-btn" ' +
        'onclick="docScannerSave()">' + ic('download') + ' Save PDF</button>' +
      '</div>');
    if (!prepared && count > 0) {
      prepareResult().then(function (result) {
        if (!session || session.screen !== 'pages') return;
        var el = global.document.getElementById('ds-size');
        if (el && result && result.pageCount === session.pages.length) {
          el.textContent = sizeLine(result);
        }
      }).catch(function () {
        var el = global.document &&
          global.document.getElementById('ds-size');
        if (el) el.textContent = 'Could not prepare the PDF — check the pages and try again.';
      });
    }
  }
  function sizeLine(result) {
    var line = 'PDF ready: ' + result.pageCount +
      (result.pageCount === 1 ? ' page' : ' pages') + ', ' +
      formatBytes(result.sizeBytes) + '.';
    if (result.sizeBytes > INLINE_PDF_BYTES && session && session.chatId) {
      line += ' That is over the inline size limit, so sending needs ' +
        'both phones online at the same time (direct transfer).';
    }
    return line;
  }
  function docScannerBackToPages() {
    if (session) renderPages();
  }
  function docScannerAddPage() {
    if (!session) return;
    session.editingIndex = -1;
    renderSource();
  }
  function docScannerEditPage(index) {
    if (!session || !session.pages[index]) return;
    session.editingIndex = index;
    var page = session.pages[index];
    session.current = {
      sourceDataUrl: page.sourceDataUrl,
      srcW: page.srcW, srcH: page.srcH,
      corners: page.corners.map(function (p) { return { x: p.x, y: p.y }; }),
      detected: page.detected,
      mode: page.mode,
      contrast: page.contrast,
      previewDataUrl: page.thumbDataUrl,
      warpedRaw: null
    };
    renderEnhance();
  }
  function docScannerRetakePage(index) {
    if (!session || !session.pages[index]) return;
    session.editingIndex = index;
    docScannerOpenCamera();
  }
  function docScannerDeletePage(index) {
    if (!session || !session.pages[index]) return;
    session.pages.splice(index, 1);
    session.version++;
    toast('Page ' + (index + 1) + ' deleted');
    if (session.pages.length) renderPages();
    else renderSource();
  }
  function docScannerMovePage(index, direction) {
    if (!session) return;
    var target = index + direction;
    if (!session.pages[index] || !session.pages[target]) return;
    var tmp = session.pages[index];
    session.pages[index] = session.pages[target];
    session.pages[target] = tmp;
    session.version++;
    renderPages();
  }
  function docScannerFileName(input) {
    if (!session || !input) return;
    session.fileName = input.value;
    /* No version bump: prepareResult re-stamps the name on
       the cached result instead of re-encoding every page
       for a rename. */
  }

  /* ---------- build result / finish / save ---------- */

  /* Encode every page (warp cap 1600px, enhance, JPEG) and
     assemble the PDF. Cached per session.version so Save
     then Send does not re-encode. */
  function prepareResult() {
    if (!session) return Promise.reject(new Error('scanner closed'));
    if (session.prepared &&
        session.preparedVersion === session.version) {
      session.prepared.fileName = sanitizePdfFileName(session.fileName);
      return Promise.resolve(session.prepared);
    }
    var version = session.version;
    var pages = session.pages.slice();
    var fileName = sanitizePdfFileName(session.fileName);
    var chatId = session.chatId;
    var jpegs = [], dims = [];
    var chain = Promise.resolve();
    pages.forEach(function (page) {
      chain = chain.then(function () {
        return renderPageCanvas(page, MAX_OUTPUT_EDGE)
          .then(function (rendered) {
            var dataUrl = rendered.canvas.toDataURL(
              'image/jpeg', JPEG_QUALITY);
            jpegs.push(base64ToBytes(dataUrl.split(',')[1] || ''));
            dims.push({ width: rendered.width, height: rendered.height });
          });
      });
    });
    return chain.then(function () {
      var bytes = buildPdf(jpegs, dims);
      var base64 = bytesToBase64(bytes);
      var result = {
        fileName: fileName,
        mimeType: 'application/pdf',
        bytes: bytes,
        base64: base64,
        dataUrl: 'data:application/pdf;base64,' + base64,
        pageCount: pages.length,
        sizeBytes: bytes.length,
        chatId: chatId
      };
      if (session && session.version === version) {
        session.prepared = result;
        session.preparedVersion = version;
        session.fileName = fileName;
      }
      return result;
    });
  }

  function setBusyButtons(busy, label) {
    ['ds-finish-btn', 'ds-save-btn'].forEach(function (id) {
      var btn = global.document && global.document.getElementById(id);
      if (btn) {
        btn.disabled = busy;
        if (busy && label && id === 'ds-finish-btn') btn.textContent = label;
      }
    });
  }

  /* Send/Done: hand the result to the coordinator (promise +
     callbacks) and close. This module never sends itself. */
  function docScannerFinish() {
    if (!session || session.busy) return;
    if (!session.pages.length) {
      toastError('Scan at least one page first.');
      return;
    }
    session.busy = true;
    setBusyButtons(true, 'Preparing PDF…');
    var onResult = session.options && session.options.onResult;
    var versionAtStart = session.version;
    prepareResult().then(function (result) {
      if (session && session.version !== versionAtStart) {
        /* Pages changed while encoding: never send a stale
           snapshot the user no longer sees. */
        session.busy = false;
        renderPages();
        toast('Pages changed — review them, then send again.');
        return;
      }
      var callback = typeof global.KsriDocScannerResult === 'function'
        ? global.KsriDocScannerResult : null;
      closeSession(result);
      if (typeof onResult === 'function') {
        try { onResult(result); } catch (e) { /* coordinator error */ }
      }
      if (callback) {
        try { callback(result); } catch (e) { /* coordinator error */ }
      }
    }).catch(function () {
      if (session) {
        session.busy = false;
        setBusyButtons(false);
        renderPages();
      }
      toastError('Could not build the PDF from those pages — ' +
        'check each page and try again.');
    });
  }

  /* Save PDF: coordinator's window.saveScannedPdf(result)
     when provided (it writes Documents/Ksri), otherwise a
     plain browser download. Saving does not close the
     scanner or resolve the promise — the user can still
     send afterwards. */
  function docScannerSave() {
    if (!session || session.busy) return;
    if (!session.pages.length) {
      toastError('Scan at least one page first.');
      return;
    }
    session.busy = true;
    setBusyButtons(true, 'Preparing PDF…');
    var versionAtStart = session.version;
    prepareResult().then(function (result) {
      if (session && session.version !== versionAtStart) {
        toast('Pages changed — review them, then save again.');
        return null;
      }
      if (typeof global.saveScannedPdf === 'function') {
        return Promise.resolve(global.saveScannedPdf(result))
          .then(function (saved) {
            if (saved === false) {
              toastError('Could not save the PDF on this phone.');
            } else {
              toast('Saved ' + result.fileName);
            }
          });
      }
      downloadResult(result);
      toast('PDF downloaded — check your Downloads folder.');
      return null;
    }).catch(function () {
      toastError('Could not save the PDF — try again.');
    }).then(function () {
      if (session) {
        session.busy = false;
        setBusyButtons(false);
        if (session.screen === 'pages') renderPages();
      }
    });
  }
  function downloadResult(result) {
    var url = null;
    try {
      if (typeof global.Blob === 'function' && global.URL &&
          global.URL.createObjectURL) {
        url = global.URL.createObjectURL(
          new global.Blob([result.bytes], { type: 'application/pdf' }));
      }
    } catch (e) { url = null; }
    var a = global.document.createElement('a');
    a.href = url || result.dataUrl;
    a.download = result.fileName;
    if (global.document.body && global.document.body.appendChild) {
      global.document.body.appendChild(a);
      a.click();
      global.document.body.removeChild(a);
    } else if (a.click) {
      a.click();
    }
    if (url && global.URL.revokeObjectURL) {
      global.setTimeout(function () {
        global.URL.revokeObjectURL(url);
      }, 4000);
    }
  }

  /* ---------- publish handlers for inline onclick ---------- */
  global.openDocScanner = openDocScanner;
  global.docScannerCancel = docScannerCancel;
  global.docScannerDiscard = docScannerDiscard;
  global.docScannerKeepScanning = docScannerKeepScanning;
  global.docScannerOpenCamera = docScannerOpenCamera;
  global.docScannerStartCamera = docScannerStartCamera;
  global.docScannerBackFromCamera = docScannerBackFromCamera;
  global.docScannerCapture = docScannerCapture;
  global.docScannerTorch = docScannerTorch;
  global.docScannerPickGallery = docScannerPickGallery;
  global.docScannerResetCorners = docScannerResetCorners;
  global.docScannerFullFrame = docScannerFullFrame;
  global.docScannerRotate = docScannerRotate;
  global.docScannerRetake = docScannerRetake;
  global.docScannerCancelCurrent = docScannerCancelCurrent;
  global.docScannerUseCorners = docScannerUseCorners;
  global.docScannerSetMode = docScannerSetMode;
  global.docScannerContrast = docScannerContrast;
  global.docScannerBackToCrop = docScannerBackToCrop;
  global.docScannerConfirmPage = docScannerConfirmPage;
  global.docScannerBackToPages = docScannerBackToPages;
  global.docScannerAddPage = docScannerAddPage;
  global.docScannerEditPage = docScannerEditPage;
  global.docScannerRetakePage = docScannerRetakePage;
  global.docScannerDeletePage = docScannerDeletePage;
  global.docScannerMovePage = docScannerMovePage;
  global.docScannerFileName = docScannerFileName;
  global.docScannerFinish = docScannerFinish;
  global.docScannerSave = docScannerSave;
  /* Belt-and-braces hook for app.js closeModal(), like
     qrStopCamera: stops the stream without closing the
     scanner session. */
  global.docScannerStopCamera = stopCamera;

  global.KsriDocScanner = {
    open: openDocScanner,
    openDocScanner: openDocScanner,
    isOpen: function () { return !!session; },
    close: function () { closeSession(null); },
    stopCamera: stopCamera,
    /* pure core */
    detectCorners: detectCorners,
    orderCorners: orderCorners,
    fullFrameCorners: fullFrameCorners,
    isValidQuad: isValidQuad,
    toGrayscale: toGrayscale,
    computeHomography: computeHomography,
    applyHomography: applyHomography,
    outputSizeForCorners: outputSizeForCorners,
    warpPerspective: warpPerspective,
    rotateImageData: rotateImageData,
    enhanceImageData: enhanceImageData,
    normalizeMode: normalizeMode,
    jpegSize: jpegSize,
    buildPdf: buildPdf,
    validatePdf: validatePdf,
    pdfPageCount: pdfPageCount,
    bytesToBase64: bytesToBase64,
    base64ToBytes: base64ToBytes,
    makeScanFileName: makeScanFileName,
    sanitizePdfFileName: sanitizePdfFileName,
    formatBytes: formatBytes,
    MAX_PAGES: MAX_PAGES,
    MAX_OUTPUT_EDGE: MAX_OUTPUT_EDGE,
    _internals: {
      getSessionSummary: function () {
        if (!session) return null;
        return {
          screen: session.screen,
          pageCount: session.pages.length,
          chatId: session.chatId,
          cameraOn: !!session.stream,
          editingIndex: session.editingIndex
        };
      },
      otsuThreshold: otsuThreshold,
      convexHull: convexHull,
      maxAreaQuad: maxAreaQuad,
      edgeSupport: edgeSupport
    }
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.KsriDocScanner;
  }
})(typeof window !== 'undefined' ? window : globalThis);
