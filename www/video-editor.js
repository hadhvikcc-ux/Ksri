// KsriVideoEditor — auto-editing of the user's own photos and clips.
//
// HONEST SCOPE: this module auto-edits photos/clips the user already has,
// from a short text instruction (mood, pace, moves, transitions, captions).
// It is NOT text-to-video generation — no video is generated from nothing.
//   'Auto-edit from your photos and clips — not AI video generation.'
//
// The storyboard is built synchronously from a template (buildStoryboard).
// buildStoryboardAsync optionally asks an on-device AI engine for a shot
// plan, but ANY failure there falls back silently to the template path, so
// editing always works offline with no engine at all.
//
// Style: plain ES5-ish JS (var/function, no modules, no dependencies), so
// this file loads in the Capacitor webview and in Node for tests. Every
// window/document/Capacitor access is guarded, so requiring this file in
// Node with no DOM never throws. Every failure toasts plainly instead of
// failing silently (via window.KsriVideoEditorToast, else window.toast).

(function () {
  'use strict';

  var HONEST_NOTE = 'Auto-edit from your photos and clips — not AI video generation.';

  var MOVES = ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'dolly'];
  var TRANSITIONS = ['cut', 'fade', 'slide', 'zoom', 'whip-pan', 'cross-dissolve'];
  var ASPECTS = ['9:16', '16:9', '1:1'];

  // Mood presets: pace + default shot length + allowed moves/transitions
  // + caption style + the kind of music that fits. Every move/transition
  // listed here must be a member of MOVES / TRANSITIONS above.
  var MOODS = {
    birthday: {
      label: 'Birthday', pace: 'fast', defaultShotMs: 2000,
      moves: ['zoom-in', 'pan-left', 'pan-right', 'dolly'],
      transitions: ['cut', 'zoom', 'whip-pan', 'cross-dissolve'],
      captionStyle: 'bold', musicMood: 'cheerful',
      defaultCaption: 'Happy Birthday!'
    },
    romantic: {
      label: 'Romantic', pace: 'slow', defaultShotMs: 3000,
      moves: ['zoom-in', 'pan-left', 'dolly'],
      transitions: ['fade', 'cross-dissolve', 'cut'],
      captionStyle: 'soft', musicMood: 'romantic',
      defaultCaption: 'With all my love'
    },
    travel: {
      label: 'Travel', pace: 'medium', defaultShotMs: 2500,
      moves: ['pan-left', 'pan-right', 'zoom-out', 'dolly'],
      transitions: ['slide', 'fade', 'cut'],
      captionStyle: 'minimal', musicMood: 'adventurous',
      defaultCaption: 'On the road'
    },
    celebration: {
      label: 'Celebration', pace: 'fast', defaultShotMs: 1800,
      moves: ['zoom-in', 'dolly', 'pan-right'],
      transitions: ['whip-pan', 'zoom', 'cut', 'fade'],
      captionStyle: 'bold', musicMood: 'upbeat',
      defaultCaption: "Let's celebrate!"
    },
    calm: {
      label: 'Calm', pace: 'slow', defaultShotMs: 3500,
      moves: ['zoom-out', 'pan-left', 'none'],
      transitions: ['fade', 'cross-dissolve', 'cut'],
      captionStyle: 'minimal', musicMood: 'peaceful',
      defaultCaption: 'A quiet moment'
    },
    fast: {
      label: 'Fast', pace: 'fast', defaultShotMs: 1500,
      moves: ['zoom-in', 'zoom-out', 'dolly', 'pan-left'],
      transitions: ['whip-pan', 'cut', 'zoom', 'slide'],
      captionStyle: 'bold', musicMood: 'energetic',
      defaultCaption: 'Feel the energy'
    }
  };

  var EMPTY_MEDIA_ERROR = 'Add at least one photo or clip first.';
  var MIN_SHOT_MS = 300;
  var MAX_SHOT_MS = 10000;
  var MIN_AI_SHOT_MS = 500;

  // ---------------------------------------------------------------- helpers

  function clamp(n, lo, hi) {
    if (typeof n !== 'number' || isNaN(n)) return lo;
    if (n < lo) return lo;
    if (n > hi) return hi;
    return n;
  }

  function isIn(list, value) {
    return list.indexOf(value) !== -1;
  }

  function showToast(msg) {
    try {
      if (typeof window === 'undefined') return;
      if (typeof window.KsriVideoEditorToast === 'function') {
        window.KsriVideoEditorToast(msg);
      } else if (typeof window.toast === 'function') {
        window.toast(msg);
      }
    } catch (e) { /* toast must never break editing */ }
  }

  function deepCopy(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function plainReason(err) {
    if (!err) return 'unknown error';
    if (typeof err === 'string') return err;
    if (typeof err.message === 'string' && err.message) return err.message;
    try {
      var s = String(err);
      if (s && s !== '[object Object]') return s;
    } catch (e) { /* fall through */ }
    return 'unknown error';
  }

  // The native plugin already prefixes its own rejections with
  // "Export failed: " — never add it a second time, or the toast
  // reads "Export failed: Export failed: …".
  function withExportPrefix(msg) {
    var m = String(msg || 'unknown error');
    return m.indexOf('Export failed:') === 0 ? m : 'Export failed: ' + m;
  }

  function wordsOf(instruction) {
    if (typeof instruction !== 'string') return [];
    var trimmed = instruction.replace(/^\s+|\s+$/g, '');
    if (!trimmed) return [];
    return trimmed.split(/\s+/);
  }

  // Same plugin-seam pattern as www/app.js getCapacitorPlugin: never crash
  // when Capacitor (or the plugin) is missing, e.g. on the web or in Node.
  function getCapacitorPlugin(name) {
    try {
      var cap = (typeof window !== 'undefined') ? window.Capacitor : null;
      if (!cap) return null;
      if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
      if (cap.registerPlugin) return cap.registerPlugin(name);
    } catch (e) { /* no plugin — caller treats null as unavailable */ }
    return null;
  }

  function isNativePlatform() {
    try {
      var cap = (typeof window !== 'undefined') ? window.Capacitor : null;
      if (!cap) return false;
      if (typeof cap.getPlatform === 'function') return cap.getPlatform() !== 'web';
      if (typeof cap.isNativePlatform !== 'undefined') return !!cap.isNativePlatform;
    } catch (e) { /* not native */ }
    return false;
  }

  function nowStamp() {
    return Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
  }

  // ------------------------------------------------------------- mood detect

  function detectMood(instruction) {
    if (typeof instruction !== 'string' || !instruction) return 'calm';
    var s = instruction.toLowerCase();
    if (s.indexOf('birthday') !== -1 || s.indexOf('happy birthday') !== -1 ||
        s.indexOf('bday') !== -1) return 'birthday';
    if (s.indexOf('anniversary') !== -1 || s.indexOf('romantic') !== -1 ||
        s.indexOf('love') !== -1 || s.indexOf('wedding') !== -1) return 'romantic';
    if (s.indexOf('travel') !== -1 || s.indexOf('trip') !== -1 ||
        s.indexOf('vacation') !== -1 || s.indexOf('journey') !== -1) return 'travel';
    if (s.indexOf('party') !== -1 || s.indexOf('celebrat') !== -1 ||
        s.indexOf('congrats') !== -1) return 'celebration';
    if (s.indexOf('calm') !== -1 || s.indexOf('peaceful') !== -1 ||
        s.indexOf('slow') !== -1 || s.indexOf('relax') !== -1) return 'calm';
    if (s.indexOf('fast') !== -1 || s.indexOf('energetic') !== -1 ||
        s.indexOf('quick') !== -1 || s.indexOf('pump') !== -1) return 'fast';
    return 'calm';
  }

  // ---------------------------------------------------------- storyboard sync

  // Caption for shot i: a 3-word phrase cycling through the instruction's
  // words (so every shot gets different words), or the mood's default
  // caption when the instruction has no usable words.
  function captionForShot(words, mood, index) {
    if (words.length === 0) return MOODS[mood].defaultCaption;
    if (words.length <= 3) return words.join(' ');
    var start = (index * 3) % words.length;
    var phrase = [];
    var j;
    for (j = 0; j < 3; j++) phrase.push(words[(start + j) % words.length]);
    return phrase.join(' ');
  }

  function buildStoryboard(media, instruction, opts) {
    opts = opts || {};
    if (!media || !media.length) {
      return { ok: false, error: EMPTY_MEDIA_ERROR };
    }
    var mood = detectMood(instruction);
    var preset = MOODS[mood];
    var aspect = isIn(ASPECTS, opts.aspect) ? opts.aspect : '9:16';
    var words = wordsOf(instruction);
    var title;
    if (typeof instruction === 'string' && instruction.replace(/^\s+|\s+$/g, '')) {
      title = instruction.replace(/^\s+|\s+$/g, '').slice(0, 40);
    } else {
      title = preset.label;
    }

    var shots = [];
    var totalMs = 0;
    var i, item, durationMs;
    for (i = 0; i < media.length; i++) {
      item = media[i] || {};
      if (item.kind === 'video') {
        // Clips are trimmed to at most 2x the mood's default shot length.
        durationMs = typeof item.durationMs === 'number' ? item.durationMs : preset.defaultShotMs;
        durationMs = Math.min(durationMs, 2 * preset.defaultShotMs);
      } else {
        durationMs = preset.defaultShotMs;
      }
      durationMs = clamp(durationMs, MIN_SHOT_MS, MAX_SHOT_MS);
      shots.push({
        id: 'shot_' + (i + 1),
        mediaId: item.id,
        kind: item.kind === 'video' ? 'video' : 'photo',
        src: item.src,
        durationMs: durationMs,
        // Moves alternate through the mood's move list.
        move: preset.moves[i % preset.moves.length],
        // Transitions cycle through the mood's list; the first shot is
        // always a hard cut so the video starts cleanly.
        transition: i === 0 ? 'cut' : preset.transitions[(i - 1) % preset.transitions.length],
        caption: captionForShot(words, mood, i),
        textStyle: preset.captionStyle
      });
      totalMs += durationMs;
    }

    return {
      id: 'sb_' + nowStamp(),
      title: title,
      aspect: aspect,
      mood: mood,
      music: opts.music || null,
      shots: shots,
      totalMs: totalMs
    };
  }

  // ---------------------------------------------------------- storyboard async

  // Resolve the on-device AI engine, if one is present. Accepts an explicit
  // engine (opts.aiEngine), a factory (opts.getAiPlugin), the generic
  // KsriAi text engine, or a dedicated video-editor AI object. Returns an
  // object with a generateText function, or null.
  function resolveAiEngine(opts) {
    try {
      if (opts && opts.aiEngine && typeof opts.aiEngine.generateText === 'function') {
        return opts.aiEngine;
      }
      if (opts && typeof opts.getAiPlugin === 'function') {
        var fromFactory = opts.getAiPlugin();
        if (fromFactory && typeof fromFactory.generateText === 'function') return fromFactory;
      }
      if (typeof window !== 'undefined') {
        if (window.KsriAi && typeof window.KsriAi.generateText === 'function') {
          return window.KsriAi;
        }
        if (window.KsriVideoEditorAi && typeof window.KsriVideoEditorAi.generateText === 'function') {
          return window.KsriVideoEditorAi;
        }
      }
    } catch (e) { /* no engine — template fallback below */ }
    return null;
  }

  function aiStoryboardPrompt(media, instruction) {
    var ids = [];
    var i;
    for (i = 0; i < media.length; i++) ids.push(String((media[i] || {}).id));
    return 'Plan a short auto-edited video from these photos and clips. ' +
      'Instruction: "' + (instruction || '') + '". ' +
      'Media ids in order: ' + ids.join(', ') + '. ' +
      'Reply with ONLY a JSON object like ' +
      '{"shots":[{"mediaId":"' + ids[0] + '","move":"zoom-in",' +
      '"transition":"cut","caption":"Happy Birthday!","durationMs":2000}]}. ' +
      'Use only these moves: none, zoom-in, zoom-out, pan-left, pan-right, dolly. ' +
      'Use only these transitions: cut, fade, slide, zoom, whip-pan, cross-dissolve. ' +
      'Keep each durationMs between 500 and 10000. ' +
      'Do not invent media ids. This is auto-editing of existing photos and ' +
      'clips, not video generation.';
  }

  // Pull a JSON object out of an engine reply that may be wrapped in
  // markdown fences or extra prose. Returns the parsed object or null.
  function parseAiPlan(raw) {
    try {
      var text = null;
      if (typeof raw === 'string') text = raw;
      else if (raw && typeof raw.text === 'string') text = raw.text;
      else if (raw && typeof raw === 'object') return raw;
      if (!text) return null;
      var start = text.indexOf('{');
      var end = text.lastIndexOf('}');
      if (start === -1 || end === -1 || end <= start) return null;
      return JSON.parse(text.slice(start, end + 1));
    } catch (e) {
      return null;
    }
  }

  // Apply a parsed AI plan onto the template storyboard: reorder shots to
  // the AI's order and override move/transition/caption/duration per shot.
  // Anything invalid is ignored (the template value stays). Returns true
  // when at least one AI shot matched a real media id.
  function applyAiPlan(sb, plan) {
    if (!plan || !plan.shots || !plan.shots.length) return false;
    var byMediaId = {};
    var i, shot;
    for (i = 0; i < sb.shots.length; i++) byMediaId[String(sb.shots[i].mediaId)] = sb.shots[i];

    var ordered = [];
    var matched = 0;
    for (i = 0; i < plan.shots.length; i++) {
      var ai = plan.shots[i] || {};
      shot = byMediaId[String(ai.mediaId)];
      if (!shot) continue; // ignore unknown media ids
      matched++;
      if (isIn(MOVES, ai.move)) shot.move = ai.move;
      if (isIn(TRANSITIONS, ai.transition)) shot.transition = ai.transition;
      if (typeof ai.caption === 'string' && ai.caption) {
        shot.caption = ai.caption.slice(0, 120);
      }
      if (typeof ai.durationMs === 'number') {
        shot.durationMs = clamp(ai.durationMs, MIN_AI_SHOT_MS, MAX_SHOT_MS);
      }
      ordered.push(shot);
    }
    if (matched === 0) return false;
    // Keep any media the AI plan did not mention, in original order.
    for (i = 0; i < sb.shots.length; i++) {
      if (ordered.indexOf(sb.shots[i]) === -1) ordered.push(sb.shots[i]);
    }
    sb.shots = ordered;
    // The first shot is always a hard cut.
    if (sb.shots.length) sb.shots[0].transition = 'cut';
    var total = 0;
    for (i = 0; i < sb.shots.length; i++) total += sb.shots[i].durationMs;
    sb.totalMs = total;
    return true;
  }

  function buildStoryboardAsync(media, instruction, opts) {
    opts = opts || {};
    // Truly empty media is the only rejection: same error shape as the
    // synchronous path.
    if (!media || !media.length) {
      return Promise.reject({ ok: false, error: EMPTY_MEDIA_ERROR });
    }
    var base = buildStoryboard(media, instruction, opts);
    var engine = resolveAiEngine(opts);
    if (!engine) {
      base.fallbackUsed = true;
      return Promise.resolve(base);
    }

    var timeoutMs = opts.aiTimeoutMs || 8000;
    var timer = null;
    var timeoutPromise = new Promise(function (resolve, reject) {
      timer = setTimeout(function () {
        reject(new Error('AI storyboard timed out'));
      }, timeoutMs);
    });

    var enginePromise;
    try {
      enginePromise = Promise.resolve(engine.generateText(aiStoryboardPrompt(media, instruction)));
    } catch (e) {
      base.fallbackUsed = true;
      return Promise.resolve(base);
    }

    return Promise.race([enginePromise, timeoutPromise]).then(function (raw) {
      if (timer) clearTimeout(timer);
      var plan = parseAiPlan(raw);
      if (plan && applyAiPlan(base, plan)) {
        base.aiUsed = true;
        return base;
      }
      base.fallbackUsed = true;
      return base;
    }, function () {
      // Timeout, bad JSON, missing fields — any engine failure falls back
      // silently to the template storyboard.
      if (timer) clearTimeout(timer);
      base.fallbackUsed = true;
      return base;
    });
  }

  // --------------------------------------------------------------- keyframes

  // Pure function: camera move at time t (0..1) within a shot. Scale and
  // translations are fractions of the frame, for CSS transforms.
  function moveKeyframes(shot, t) {
    t = clamp(typeof t === 'number' ? t : 0, 0, 1);
    var move = shot && shot.move;
    if (move === 'zoom-in') return { scale: 1 + 0.25 * t, translateX: 0, translateY: 0 };
    if (move === 'zoom-out') return { scale: 1.25 - 0.25 * t, translateX: 0, translateY: 0 };
    if (move === 'pan-left') return { scale: 1.15, translateX: 0.06 - 0.12 * t, translateY: 0 };
    if (move === 'pan-right') return { scale: 1.15, translateX: -0.06 + 0.12 * t, translateY: 0 };
    if (move === 'dolly') return { scale: 1 + 0.4 * t, translateX: 0, translateY: -0.03 * t };
    return { scale: 1, translateX: 0, translateY: 0 }; // 'none' + unknown
  }

  // ------------------------------------------------------------------- editor

  function createEditor(storyboard) {
    var sb = deepCopy(storyboard || { shots: [] });
    if (!sb.shots) sb.shots = [];

    function findShot(id) {
      var i;
      for (i = 0; i < sb.shots.length; i++) {
        if (sb.shots[i].id === id) return sb.shots[i];
      }
      return null;
    }

    function recomputeTotal() {
      var total = 0;
      var i;
      for (i = 0; i < sb.shots.length; i++) total += sb.shots[i].durationMs || 0;
      sb.totalMs = total;
    }

    return {
      getStoryboard: function () {
        recomputeTotal();
        return deepCopy(sb);
      },
      // Videos only: trim to [startMs, endMs]; photos have no timeline
      // to trim, so this is a no-op returning false for them.
      trimShot: function (id, startMs, endMs) {
        var shot = findShot(id);
        if (!shot || shot.kind !== 'video') return false;
        if (typeof startMs !== 'number' || typeof endMs !== 'number') return false;
        if (!(endMs > startMs)) return false;
        shot.durationMs = clamp(endMs - startMs, MIN_SHOT_MS, MAX_SHOT_MS);
        shot.trimStartMs = startMs;
        shot.trimEndMs = endMs;
        return true;
      },
      moveShot: function (id, newIndex) {
        var i, shot = null, from = -1;
        for (i = 0; i < sb.shots.length; i++) {
          if (sb.shots[i].id === id) { shot = sb.shots[i]; from = i; break; }
        }
        if (!shot || typeof newIndex !== 'number') return false;
        var to = clamp(Math.round(newIndex), 0, sb.shots.length - 1);
        sb.shots.splice(from, 1);
        sb.shots.splice(to, 0, shot);
        return true;
      },
      setShotDuration: function (id, ms) {
        var shot = findShot(id);
        if (!shot || typeof ms !== 'number' || isNaN(ms)) return false;
        shot.durationMs = clamp(ms, MIN_AI_SHOT_MS, MAX_SHOT_MS);
        return true;
      },
      setShotTransition: function (id, t) {
        var shot = findShot(id);
        if (!shot || !isIn(TRANSITIONS, t)) return false;
        shot.transition = t;
        return true;
      },
      setShotCaption: function (id, text) {
        var shot = findShot(id);
        if (!shot || typeof text !== 'string') return false;
        shot.caption = text.slice(0, 120); // captions are at most 120 chars
        return true;
      },
      setShotMove: function (id, move) {
        var shot = findShot(id);
        if (!shot || !isIn(MOVES, move)) return false;
        shot.move = move;
        return true;
      },
      setMusic: function (music) {
        if (music === null) { sb.music = null; return true; }
        if (!music || typeof music.name !== 'string') return false;
        sb.music = { name: music.name, src: music.src || '' };
        return true;
      },
      setAspect: function (aspect) {
        if (!isIn(ASPECTS, aspect)) return false;
        sb.aspect = aspect;
        return true;
      },
      // Refuse to remove the last shot: a storyboard needs at least one.
      removeShot: function (id) {
        if (sb.shots.length <= 1) return false;
        var i;
        for (i = 0; i < sb.shots.length; i++) {
          if (sb.shots[i].id === id) {
            sb.shots.splice(i, 1);
            return true;
          }
        }
        return false;
      }
    };
  }

  // -------------------------------------------------------------- validation

  function validateStoryboard(sb) {
    var errors = [];
    if (!sb || typeof sb !== 'object') {
      return { ok: false, errors: ['Storyboard is missing.'] };
    }
    if (!sb.shots || !sb.shots.length) {
      errors.push('Add at least one shot.');
    } else {
      var i, shot;
      for (i = 0; i < sb.shots.length; i++) {
        shot = sb.shots[i] || {};
        if (!shot.id) errors.push('Shot ' + (i + 1) + ' is missing an id.');
        if (!shot.mediaId) errors.push('Shot ' + (i + 1) + ' is missing a mediaId.');
        if (!shot.kind) errors.push('Shot ' + (i + 1) + ' is missing a kind.');
        if (!shot.src) errors.push('Shot ' + (i + 1) + ' is missing a src.');
        if (typeof shot.durationMs !== 'number' ||
            shot.durationMs < MIN_SHOT_MS || shot.durationMs > MAX_SHOT_MS) {
          errors.push('Shot ' + (i + 1) + ' duration must be ' + MIN_SHOT_MS +
            '-' + MAX_SHOT_MS + ' ms.');
        }
        if (!isIn(MOVES, shot.move)) {
          errors.push('Shot ' + (i + 1) + ' has an unknown move: ' + shot.move + '.');
        }
        if (!isIn(TRANSITIONS, shot.transition)) {
          errors.push('Shot ' + (i + 1) + ' has an unknown transition: ' + shot.transition + '.');
        }
      }
    }
    if (!isIn(ASPECTS, sb.aspect)) {
      errors.push('Invalid aspect: ' + sb.aspect + '.');
    }
    return { ok: errors.length === 0, errors: errors };
  }

  // ------------------------------------------------------------------ export

  function getVideoExportPlugin() {
    return getCapacitorPlugin('KsriVideoExport');
  }

  // True only in the installed native app, with the plugin present and
  // exposing export(). On the web (or in Node) this is always false, so
  // the user only ever gets a preview there.
  function videoExportAvailable() {
    try {
      if (!isNativePlatform()) return false;
      var plugin = getVideoExportPlugin();
      return !!(plugin && typeof plugin.export === 'function');
    } catch (e) {
      return false;
    }
  }

  function mapExportResult(result, outputName, sb) {
    return {
      fileName: (result && result.fileName) || outputName,
      path: (result && result.path) || null,
      uri: (result && result.uri) || null,
      durationMs: (result && typeof result.durationMs === 'number')
        ? result.durationMs
        : (sb ? sb.totalMs : 0),
      // Shots the native side skipped during pre-validation
      // (unreadable photo/clip) — the editor reports them plainly
      // instead of failing the whole export.
      skippedShots: (result && Array.isArray(result.skippedShots)) ? result.skippedShots : []
    };
  }

  function exportStoryboard(sb, opts) {
    opts = opts || {};
    var v = validateStoryboard(sb);
    if (!v.ok) {
      var msg = 'Invalid storyboard: ' + v.errors.join(' ');
      showToast(msg);
      return Promise.reject({ message: msg });
    }
    if (!videoExportAvailable()) {
      return Promise.reject({
        message: 'Video export needs the installed app — preview only on the web.',
        code: 'no-plugin'
      });
    }

    var outputName = opts.outputName || ('ksri-story-' + Date.now() + '.mp4');
    var plugin = getVideoExportPlugin();
    var args = { storyboard: sb, outputName: outputName };
    if (typeof opts.onProgress === 'function') args.onProgress = opts.onProgress;

    var result;
    try {
      result = plugin.export(args);
    } catch (e) {
      var errMsg = withExportPrefix(plainReason(e));
      showToast(errMsg);
      return Promise.reject({ message: errMsg });
    }

    function fail(err) {
      var m = withExportPrefix(plainReason(err));
      showToast(m);
      throw { message: m };
    }

    // Plain Promise shape (the usual Capacitor plugin result).
    if (result && typeof result.then === 'function') {
      // Some plugins also emit progress events; forward those when offered.
      if (typeof opts.onProgress === 'function' && typeof result.on === 'function') {
        try { result.on('progress', opts.onProgress); } catch (e) { /* ignore */ }
      }
      return result.then(function (r) {
        return mapExportResult(r, outputName, sb);
      }, fail);
    }

    // Event-emitter shape: progress events plus a completion/error event.
    if (result && typeof result.on === 'function') {
      return new Promise(function (resolve, reject) {
        var done = false;
        function finish(ok, value) {
          if (done) return;
          done = true;
          if (ok) resolve(mapExportResult(value, outputName, sb));
          else reject({ message: withExportPrefix(plainReason(value)) });
        }
        try {
          if (typeof opts.onProgress === 'function') result.on('progress', opts.onProgress);
          result.on('complete', function (r) { finish(true, r); });
          result.on('success', function (r) { finish(true, r); });
          result.on('done', function (r) { finish(true, r); });
          result.on('error', function (e) { finish(false, e); });
        } catch (e) {
          finish(false, e);
        }
      });
    }

    // Synchronous plain-object result.
    if (result && typeof result === 'object') {
      return Promise.resolve(mapExportResult(result, outputName, sb));
    }

    return Promise.reject({ message: withExportPrefix('unexpected export result.') });
  }

  // Seam for the parent: turn an export result into what the existing
  // file-send path needs. This never calls any app.js function itself.
  function prepareSendToChat(exportResult) {
    if (!exportResult) return null;
    var filePath = exportResult.path || exportResult.uri;
    if (!exportResult.fileName && !filePath) return null;
    var fileName = exportResult.fileName;
    if (!fileName && filePath) {
      var parts = String(filePath).split('/');
      fileName = parts[parts.length - 1] || 'ksri-story.mp4';
    }
    return { fileName: fileName, filePath: filePath, mimeType: 'video/mp4' };
  }

  // ----------------------------------------------------------------- preview

  // Renders a playable preview into containerEl when a DOM exists. Shots
  // are absolutely-positioned layers; the active layer's media element is
  // transformed each frame from moveKeyframes(). Returns a controller
  // { play(), pause(), stop() }, or null when there is no DOM (Node) or
  // anything about the DOM is missing. Never throws.
  function previewStoryboard(sb, containerEl) {
    try {
      if (typeof document === 'undefined' || !document.createElement) return null;
      if (!containerEl || typeof containerEl.appendChild !== 'function') return null;
      if (!sb || !sb.shots || !sb.shots.length) return null;

      var raf = (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function')
        ? function (cb) { return window.requestAnimationFrame(cb); }
        : function (cb) { return setTimeout(function () { cb(Date.now()); }, 33); };
      var cancelRaf = (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function')
        ? function (id) { window.cancelAnimationFrame(id); }
        : function (id) { clearTimeout(id); };
      var nowFn = (typeof window !== 'undefined' && window.performance &&
          typeof window.performance.now === 'function')
        ? function () { return window.performance.now(); }
        : function () { return Date.now(); };

      containerEl.innerHTML = '';
      containerEl.style.position = 'relative';
      containerEl.style.overflow = 'hidden';
      containerEl.style.background = '#000';
      containerEl.style.width = '100%';
      var aspectParts = String(sb.aspect || '9:16').split(':');
      if (aspectParts.length === 2) {
        containerEl.style.aspectRatio = aspectParts[0] + ' / ' + aspectParts[1];
      }

      var layers = [];
      var i, shot, layer, mediaEl, captionEl;
      for (i = 0; i < sb.shots.length; i++) {
        shot = sb.shots[i];
        layer = document.createElement('div');
        layer.style.position = 'absolute';
        layer.style.top = '0';
        layer.style.left = '0';
        layer.style.width = '100%';
        layer.style.height = '100%';
        layer.style.display = i === 0 ? 'block' : 'none';
        layer.style.overflow = 'hidden';

        if (shot.kind === 'video') {
          mediaEl = document.createElement('video');
          mediaEl.muted = true;
          mediaEl.playsInline = true;
          mediaEl.loop = true;
        } else {
          mediaEl = document.createElement('img');
        }
        mediaEl.src = shot.src || '';
        mediaEl.style.width = '100%';
        mediaEl.style.height = '100%';
        mediaEl.style.objectFit = 'cover';
        mediaEl.style.willChange = 'transform';
        layer.appendChild(mediaEl);

        captionEl = document.createElement('div');
        captionEl.textContent = shot.caption || '';
        captionEl.style.position = 'absolute';
        captionEl.style.left = '0';
        captionEl.style.right = '0';
        captionEl.style.bottom = '12%';
        captionEl.style.textAlign = 'center';
        captionEl.style.color = '#fff';
        captionEl.style.padding = '0 16px';
        captionEl.style.fontSize = '20px';
        captionEl.style.fontWeight = shot.textStyle === 'bold' ? '700' : '400';
        captionEl.style.textShadow = '0 1px 6px rgba(0,0,0,0.8)';
        captionEl.style.pointerEvents = 'none';
        layer.appendChild(captionEl);

        containerEl.appendChild(layer);
        layers.push({ layer: layer, mediaEl: mediaEl, shot: shot });
      }

      // Honest-scope note, so the preview never looks like generated video.
      var noteEl = document.createElement('div');
      noteEl.textContent = HONEST_NOTE;
      noteEl.style.position = 'absolute';
      noteEl.style.top = '6px';
      noteEl.style.left = '0';
      noteEl.style.right = '0';
      noteEl.style.textAlign = 'center';
      noteEl.style.color = 'rgba(255,255,255,0.75)';
      noteEl.style.fontSize = '10px';
      noteEl.style.pointerEvents = 'none';
      containerEl.appendChild(noteEl);

      var currentIndex = 0;
      var playing = false;
      var rafId = null;
      var shotStart = 0;
      var pausedElapsed = 0;

      function mediaOf(entry) { return entry.mediaEl; }

      function showShot(index) {
        var j, entry;
        for (j = 0; j < layers.length; j++) {
          entry = layers[j];
          entry.layer.style.display = j === index ? 'block' : 'none';
          try {
            if (entry.shot.kind === 'video' && entry.mediaEl.pause) {
              if (j === index) {
                entry.mediaEl.currentTime = 0;
                if (playing && entry.mediaEl.play) entry.mediaEl.play();
              } else {
                entry.mediaEl.pause();
              }
            }
          } catch (e) { /* a clip failing to play must not kill the preview */ }
        }
        currentIndex = index;
      }

      function tick(now) {
        if (!playing) return;
        var entry = layers[currentIndex];
        var elapsed = now - shotStart;
        var duration = entry.shot.durationMs || 2000;
        var t = clamp(elapsed / duration, 0, 1);
        var kf = moveKeyframes(entry.shot, t);
        mediaOf(entry).style.transform =
          'translate(' + (kf.translateX * 100) + '%, ' + (kf.translateY * 100) + '%)' +
          ' scale(' + kf.scale + ')';
        if (elapsed >= duration) {
          if (currentIndex + 1 < layers.length) {
            showShot(currentIndex + 1);
            shotStart = now;
            pausedElapsed = 0;
          } else {
            playing = false;
            rafId = null;
            return;
          }
        }
        rafId = raf(tick);
      }

      function play() {
        if (playing) return;
        playing = true;
        shotStart = nowFn() - pausedElapsed;
        if (layers[currentIndex].shot.kind === 'video') {
          try { layers[currentIndex].mediaEl.play(); } catch (e) { /* ignore */ }
        }
        rafId = raf(tick);
      }

      function pause() {
        if (!playing) return;
        playing = false;
        pausedElapsed = nowFn() - shotStart;
        if (rafId !== null) cancelRaf(rafId);
        rafId = null;
        if (layers[currentIndex].shot.kind === 'video') {
          try { layers[currentIndex].mediaEl.pause(); } catch (e) { /* ignore */ }
        }
      }

      function stop() {
        pause();
        pausedElapsed = 0;
        showShot(0);
        var entry = layers[0];
        mediaOf(entry).style.transform = 'translate(0%, 0%) scale(1)';
      }

      showShot(0);
      return { play: play, pause: pause, stop: stop };
    } catch (e) {
      return null;
    }
  }

  // ------------------------------------------------------------- public API

  var KsriVideoEditor = {
    VERSION: '1.0.0',
    HONEST_NOTE: HONEST_NOTE,
    MOVES: MOVES,
    TRANSITIONS: TRANSITIONS,
    ASPECTS: ASPECTS,
    MOODS: MOODS,
    detectMood: detectMood,
    buildStoryboard: buildStoryboard,
    buildStoryboardAsync: buildStoryboardAsync,
    moveKeyframes: moveKeyframes,
    createEditor: createEditor,
    validateStoryboard: validateStoryboard,
    getVideoExportPlugin: getVideoExportPlugin,
    videoExportAvailable: videoExportAvailable,
    exportStoryboard: exportStoryboard,
    prepareSendToChat: prepareSendToChat,
    previewStoryboard: previewStoryboard
  };

  if (typeof window !== 'undefined') window.KsriVideoEditor = KsriVideoEditor;
  if (typeof module !== 'undefined' && module.exports) module.exports = KsriVideoEditor;
})();
