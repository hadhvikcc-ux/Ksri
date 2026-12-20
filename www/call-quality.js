/* Ksri — Call quality (media constraints, adaptive bitrate,
 * poor-connection UI helpers, audio-only fallback).
 *
 * Pure module, no dependencies, no app state of its own, no
 * Firestore access. It loads BEFORE app.js (like data-saver.js /
 * connection.js) and must not touch app globals at load time; the
 * only app globals it reads are window.esc / window.ic at
 * badge-render time, with local fallbacks so it also works in
 * Node tests.
 *
 *   Browser:  window.KsriCallQuality
 *   Node:     const CQ = require('./call-quality.js')
 *
 * WHAT THIS MODULE DOES
 *  - mediaConstraints(): getUserMedia constraints with echo
 *    cancellation / noise suppression / auto gain always requested
 *    for the mic, and video resolution + frame-rate caps by tier
 *    (normal 720p-ish, fair, data-saver low, poor lowest).
 *  - getUserMediaWithFallback(): if the WebView rejects with
 *    OverconstrainedError, retry progressively simpler constraint
 *    sets, ending at bare { audio:true, video:<bool> }. Any other
 *    error (permission denied, device busy, …) is rethrown at once
 *    so app.js mediaDeniedMessage() keeps telling the truth.
 *  - attachStatsMonitor(): polls pc.getStats(), classifies the
 *    link good / fair / poor from packet loss, jitter, round-trip
 *    time and available outgoing bitrate, and caps the video
 *    sender (maxBitrate / scaleResolutionDownBy / maxFramerate)
 *    via RTCRtpSender.setParameters(), fully guarded.
 *  - qualityBadgeHtml() / poorConnectionHtml() /
 *    audioOnlyButtonHtml(): pure HTML-string renderers carrying
 *    data-action attributes; the coordinator wires the events.
 *  - applyAudioOnly() / restoreVideo(): reversible local
 *    audio-only switch (video tracks disabled, optionally video
 *    senders detached). Local only — no signalling, no Firestore
 *    call-doc change; the other side just stops receiving video
 *    frames, exactly like the existing camera-off toggle.
 *
 * HONESTY / LIMITS (see docs/CALL_QUALITY.md)
 *  - Constraints are requests. Android WebView may ignore
 *    echoCancellation/noiseSuppression/autoGainControl, pick a
 *    different resolution than asked, or report no usable stats.
 *    Nothing here can prove the phone honoured a constraint; the
 *    badge copy therefore says quality was "reduced", never that
 *    a specific resolution/bitrate is in force.
 *  - setParameters() may be missing or reject in old WebViews;
 *    every call is try/catch-guarded and failure only means the
 *    sender keeps its previous parameters.
 *  - Disabling a video track (default audio-only mode) stops real
 *    frames but the sender may still emit black frames at the
 *    capped bitrate; mode:'sender' detaches the track entirely
 *    for maximum saving, at the cost of sender.track becoming
 *    null while audio-only (app.js flip/share look the sender up
 *    by track kind, so those must stay disabled until restored).
 */
(function (global) {
  'use strict';

  /* ---------------- small pure helpers ---------------- */

  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function freeze(o) { return Object.freeze ? Object.freeze(o) : o; }
  function escHtml(s) {
    var esc = global && typeof global.esc === 'function' ? global.esc : null;
    if (esc) return esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    }).replace(/'/g, '&#39;');
  }
  function icon(name) {
    var ic = global && typeof global.ic === 'function' ? global.ic : null;
    if (!ic) return '';
    try { return ic(name) || ''; } catch (e) { return ''; }
  }
  function num(v) {
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  /* ============================================================
   * Tiers + media constraints
   * ============================================================ */

  /* Video caps per tier. width/height are the landscape figures
   * getUserMedia expects; a portrait phone camera typically
   * delivers the transposed size, which is fine — the cap is on
   * pixel count either way. maxBitrate/scaleResolutionDownBy are
   * the sender caps attachStatsMonitor applies for the matching
   * quality (good≈normal, fair, poor); data-saver caps apply
   * whenever Data Saver is on, even on a good link. */
  var TIERS = freeze({
    normal: freeze({
      id: 'normal', width: 1280, height: 720, frameRate: 30,
      maxBitrate: 1500000, scaleResolutionDownBy: 1
    }),
    fair: freeze({
      id: 'fair', width: 640, height: 360, frameRate: 24,
      maxBitrate: 600000, scaleResolutionDownBy: 2
    }),
    'data-saver': freeze({
      id: 'data-saver', width: 320, height: 180, frameRate: 15,
      maxBitrate: 250000, scaleResolutionDownBy: 4
    }),
    poor: freeze({
      id: 'poor', width: 320, height: 180, frameRate: 12,
      maxBitrate: 150000, scaleResolutionDownBy: 4
    })
  });

  var QUALITY = freeze({ GOOD: 'good', FAIR: 'fair', POOR: 'poor', UNKNOWN: 'unknown' });
  /* Quality rank for hysteresis: higher is worse. */
  var QUALITY_RANK = { unknown: -1, good: 0, fair: 1, poor: 2 };

  var ACTIONS = freeze({
    audioOnly: 'call-quality-audio-only',
    videoOn: 'call-quality-video-on',
    dismiss: 'call-quality-dismiss'
  });

  /* Is Data Saver on? Accepts a boolean, a KsriDataSaver settings
   * object ({ dataSaver:true, autoDownload:{…} }), a whole
   * state.settings carrying .dataSaver, or the nested
   * { dataSaverSettings:{…} } shape sanitizeDataSaverSettings
   * accepts. Only a literal true counts — anything else is off,
   * matching data-saver.js. */
  function dataSaverOn(v) {
    if (v === true) return true;
    if (!isObj(v)) return false;
    if (isObj(v.dataSaverSettings)) return v.dataSaverSettings.dataSaver === true;
    if (isObj(v.dataSaver)) return v.dataSaver.dataSaver === true;
    return v.dataSaver === true;
  }

  /* Normalise a network hint to { kind, effectiveType, saveData,
   * downlinkMbps, rttMs }. Accepted inputs:
   *   'wifi'|'mobile'|'unknown'|'offline'   (data-saver.js network)
   *   'good'|'fair'|'poor'                  (a quality word)
   *   'slow-2g'|'2g'|'3g'|'4g'              (effectiveType)
   *   { network, effectiveType, saveData, downlink, rtt }
   *     (navigator.connection-shaped; downlink Mbps, rtt ms)
   *   null/undefined                        (no hint)
   * 'unknown'/'mobile' deliberately do NOT lower the tier: Android
   * WebView usually cannot report the bearer (data-saver.js treats
   * unknown as mobile for downloads), and degrading every call on
   * a guess would make normal calls worse. The stats monitor is
   * what reacts to a genuinely bad link once media flows. */
  function normalizeNetworkHint(hint) {
    var out = { kind: '', effectiveType: '', saveData: false, downlinkMbps: null, rttMs: null };
    if (typeof hint === 'string') {
      var s = hint.toLowerCase();
      if (s === 'slow-2g' || s === '2g' || s === '3g' || s === '4g') out.effectiveType = s;
      else out.kind = s;
      return out;
    }
    if (isObj(hint)) {
      out.kind = String(hint.network || hint.kind || hint.quality || '').toLowerCase();
      out.effectiveType = String(hint.effectiveType || '').toLowerCase();
      out.saveData = hint.saveData === true;
      out.downlinkMbps = num(hint.downlink != null ? hint.downlink : hint.downlinkMbps);
      out.rttMs = num(hint.rtt != null ? hint.rtt : hint.rttMs);
    }
    return out;
  }

  /* Best-effort hint straight from a navigator(-like) object.
   * Mirrors data-saver.js networkInfoFromNavigator's caution:
   * effectiveType is a speed estimate, not the bearer. */
  function networkHintFromNavigator(nav) {
    var n = nav;
    if (n === undefined) n = (typeof navigator !== 'undefined') ? navigator : null;
    if (!n || typeof n !== 'object') return normalizeNetworkHint(null);
    var conn = n.connection || n.mozConnection || n.webkitConnection || null;
    var hint = { network: '', effectiveType: '', saveData: false, downlink: null, rtt: null };
    if (n.onLine === false) hint.network = 'offline';
    if (conn && typeof conn === 'object') {
      var type = String(conn.type || '').toLowerCase();
      if (type === 'none') hint.network = 'offline';
      else if (type === 'wifi' || type === 'ethernet' || type === 'wimax') hint.network = 'wifi';
      else if (type === 'cellular') hint.network = 'mobile';
      hint.effectiveType = String(conn.effectiveType || '').toLowerCase();
      hint.saveData = conn.saveData === true;
      hint.downlink = num(conn.downlink);
      hint.rtt = num(conn.rtt);
    }
    return normalizeNetworkHint(hint);
  }

  /* Which tier a call should START at. opts:
   *   dataSaver    boolean | settings object (see dataSaverOn)
   *   networkHint  see normalizeNetworkHint
   *   tier         explicit tier id — wins over everything
   * Precedence: explicit tier > poor hint > data-saver (incl. the
   * OS saveData flag) > fair hint (3g / slow downlink / high rtt)
   * > normal. */
  function tierFor(opts) {
    opts = isObj(opts) ? opts : {};
    if (opts.tier && TIERS[opts.tier]) return opts.tier;
    var hint = normalizeNetworkHint(opts.networkHint);
    if (hint.kind === 'poor' || hint.kind === 'offline' ||
        hint.effectiveType === 'slow-2g' || hint.effectiveType === '2g' ||
        (hint.downlinkMbps != null && hint.downlinkMbps > 0 && hint.downlinkMbps < 0.4) ||
        (hint.rttMs != null && hint.rttMs >= 600)) {
      return 'poor';
    }
    if (dataSaverOn(opts.dataSaver) || hint.saveData) return 'data-saver';
    if (hint.kind === 'fair' || hint.effectiveType === '3g' ||
        (hint.downlinkMbps != null && hint.downlinkMbps > 0 && hint.downlinkMbps < 1.5) ||
        (hint.rttMs != null && hint.rttMs >= 350)) {
      return 'fair';
    }
    return 'normal';
  }

  function audioConstraints() {
    /* Voice processing always requested for calls. channelCount
     * ideal (never exact) so it cannot overconstrain. */
    return {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: { ideal: 1 }
    };
  }

  /* getUserMedia constraints for a call. opts:
   *   video        true for a video call (default false)
   *   audio        default true; pass false only for a camera-only
   *                request (e.g. a future flip-camera reuse)
   *   dataSaver    boolean | settings object
   *   networkHint  string | object (see normalizeNetworkHint)
   *   tier         explicit tier id
   *   facingMode   'user' | 'environment' (ideal, not exact —
   *                exact facing stays requestCamera's job, where
   *                "only one camera" is a real answer)
   * Returns a fresh object the caller may mutate. */
  function mediaConstraints(opts) {
    opts = isObj(opts) ? opts : {};
    var wantAudio = opts.audio !== false;
    var wantVideo = opts.video === true;
    var out = { audio: wantAudio ? audioConstraints() : false, video: false };
    if (wantVideo) {
      var t = TIERS[tierFor(opts)];
      out.video = {
        width: { ideal: t.width, max: t.width },
        height: { ideal: t.height, max: t.height },
        frameRate: { ideal: t.frameRate, max: t.frameRate }
      };
      if (opts.facingMode === 'user' || opts.facingMode === 'environment') {
        out.video.facingMode = { ideal: opts.facingMode };
      }
    }
    return out;
  }

  /* The fallback ladder: progressively simpler constraint sets,
   * most-preferred first, always ending at the bare shape app.js
   * uses today ({ audio:true, video:<bool> } / audio-only /
   * video-only). Steps:
   *   1. full tier constraints (ideal + max caps, processed audio)
   *   2. caps dropped to ideal-only (ideal can never overconstrain
   *      on resolution; a WebView that chokes on max still gets
   *      the tier as a target)
   *   3. frame-rate + audio processing dropped, resolution ideal
   *      kept (some WebViews reject processing flags outright)
   *   4. bare { audio:true, video:<bool> }
   * Duplicate steps are removed (audio-only calls get 2 steps). */
  function constraintLadder(opts) {
    opts = isObj(opts) ? opts : {};
    var wantAudio = opts.audio !== false;
    var wantVideo = opts.video === true;
    var t = TIERS[tierFor(opts)];
    var facing = (opts.facingMode === 'user' || opts.facingMode === 'environment')
      ? { ideal: opts.facingMode } : null;
    var steps = [];
    function push(c) {
      var key = JSON.stringify(c);
      for (var i = 0; i < steps.length; i++) {
        if (JSON.stringify(steps[i]) === key) return;
      }
      steps.push(c);
    }
    push(mediaConstraints(opts));
    if (wantVideo) {
      var idealOnly = {
        width: { ideal: t.width },
        height: { ideal: t.height },
        frameRate: { ideal: t.frameRate }
      };
      if (facing) idealOnly.facingMode = facing;
      push({ audio: wantAudio ? audioConstraints() : false, video: idealOnly });
      var resOnly = { width: { ideal: t.width }, height: { ideal: t.height } };
      if (facing) resOnly.facingMode = facing;
      push({ audio: wantAudio ? true : false, video: resOnly });
    }
    push({ audio: wantAudio ? true : false, video: wantVideo ? true : false });
    return steps;
  }

  function isOverconstrained(err) {
    return !!err && (err.name === 'OverconstrainedError' ||
      err.name === 'ConstraintNotSatisfiedError'); /* legacy name */
  }

  function resolveGetUserMedia(navigatorLike) {
    if (typeof navigatorLike === 'function') return navigatorLike;
    var nav = navigatorLike;
    if (nav === undefined || nav === null) {
      nav = (typeof navigator !== 'undefined') ? navigator : null;
    }
    if (nav && nav.mediaDevices && typeof nav.mediaDevices.getUserMedia === 'function') {
      var md = nav.mediaDevices;
      return function (c) { return md.getUserMedia(c); };
    }
    if (nav && typeof nav.getUserMedia === 'function') {
      return function (c) { return nav.getUserMedia(c); };
    }
    return null;
  }

  /* Acquire call media with the constraint ladder.
   *   navigatorLike  navigator, { mediaDevices:{getUserMedia} },
   *                  a bare getUserMedia function (tests), or
   *                  null/undefined for the global navigator.
   *   opts           mediaConstraints opts, plus:
   *     onAttempt(index, constraints, errorOrNull)
   *                  called after each failed attempt with its
   *                  error, and once with (index, constraints,
   *                  null) on success. Purely observational;
   *                  exceptions in it are swallowed.
   * Only OverconstrainedError walks down the ladder. Permission /
   * busy / not-found errors reject immediately with the original
   * error object, so existing denial handling is unchanged. If
   * every step overconstrains, the LAST error rejects (its name is
   * still OverconstrainedError, which mediaDeniedMessage already
   * maps to "No camera was found"). */
  function getUserMediaWithFallback(navigatorLike, opts) {
    opts = isObj(opts) ? opts : {};
    var gum = resolveGetUserMedia(navigatorLike);
    if (!gum) {
      var err = new Error('Microphone/camera are not available here — use the installed app.');
      err.name = 'NotSupportedError';
      return Promise.reject(err);
    }
    var ladder = constraintLadder(opts);
    var onAttempt = typeof opts.onAttempt === 'function' ? opts.onAttempt : null;
    function note(i, c, e) {
      if (!onAttempt) return;
      try { onAttempt(i, c, e); } catch (ignore) { /* observer only */ }
    }
    function attempt(i) {
      var constraints = ladder[i];
      var result;
      try {
        result = gum(constraints);
      } catch (syncErr) {
        result = Promise.reject(syncErr);
      }
      return Promise.resolve(result).then(function (stream) {
        note(i, constraints, null);
        return stream;
      }, function (err) {
        note(i, constraints, err);
        if (isOverconstrained(err) && i + 1 < ladder.length) return attempt(i + 1);
        throw err;
      });
    }
    return attempt(0);
  }

  /* ============================================================
   * Stats: extract, classify, adapt
   * ============================================================ */

  function statKind(s) {
    return String((s && (s.kind || s.mediaType)) || '').toLowerCase();
  }

  /* Reduce an RTCStatsReport (Map-like with forEach, an array, or
   * a plain object of stat dicts — tests use all three) to the
   * metrics classification needs, computing packet-loss RATIO from
   * counter deltas against prevSnapshot (the snapshot returned by
   * the previous call; pass null first time).
   *
   * Returns {
   *   lossRatio,        0..1 or null (worst of in/out directions)
   *   jitterMs,         number|null (worst reported)
   *   rttMs,            number|null (candidate-pair, else remote-inbound)
   *   availableOutgoingBitrate,  bps|null
   *   inbound:  { packetsLost, packetsReceived, jitterMs },
   *   outbound: { packetsLost, packetsSent, jitterMs },
   *   snapshot          pass back in as prevSnapshot next poll
   * }
   * Counters that go backwards (pc restart / new SSRC) reset that
   * direction's delta instead of producing a negative loss. */
  function extractStats(report, prevSnapshot) {
    var inbound = { packetsLost: 0, packetsReceived: 0, jitterMs: null, seen: false };
    var outbound = { packetsLost: 0, packetsSent: 0, jitterMs: null, seen: false };
    var rttMs = null;
    var availBps = null;
    function consider(s) {
      if (!s || typeof s !== 'object') return;
      var type = String(s.type || '');
      if (type === 'inbound-rtp') {
        inbound.seen = true;
        inbound.packetsLost += num(s.packetsLost) || 0;
        inbound.packetsReceived += num(s.packetsReceived) || 0;
        var j = num(s.jitter);
        if (j != null) inbound.jitterMs = Math.max(inbound.jitterMs || 0, j * 1000);
      } else if (type === 'outbound-rtp') {
        outbound.seen = true;
        outbound.packetsSent += num(s.packetsSent) || 0;
      } else if (type === 'remote-inbound-rtp') {
        /* The peer's view of what WE sent: loss + jitter + RTT for
         * the outbound direction. */
        outbound.seen = true;
        outbound.packetsLost += num(s.packetsLost) || 0;
        var rj = num(s.jitter);
        if (rj != null) outbound.jitterMs = Math.max(outbound.jitterMs || 0, rj * 1000);
        var rr = num(s.roundTripTime);
        if (rr != null) rttMs = Math.max(rttMs || 0, rr * 1000);
        var fl = num(s.fractionLost);
        if (fl != null && fl >= 0 && fl <= 1) {
          outbound.fractionLost = Math.max(outbound.fractionLost || 0, fl);
        }
      } else if (type === 'candidate-pair') {
        var state = String(s.state || '').toLowerCase();
        var nominated = s.nominated === true || s.selected === true;
        if (nominated || state === 'succeeded' || state === 'in-progress') {
          var cr = num(s.currentRoundTripTime);
          if (cr != null) rttMs = Math.max(rttMs || 0, cr * 1000);
          var ab = num(s.availableOutgoingBitrate);
          if (ab != null && ab > 0) availBps = availBps == null ? ab : Math.min(availBps, ab);
        }
      }
    }
    try {
      if (report && typeof report.forEach === 'function') {
        report.forEach(function (s) { consider(s); });
      } else if (Array.isArray(report)) {
        report.forEach(consider);
      } else if (isObj(report)) {
        Object.keys(report).forEach(function (k) { consider(report[k]); });
      }
    } catch (e) { /* a malformed report classifies as unknown */ }

    function lossRatio(cur, prev, lostKey, totalKey) {
      if (!cur.seen || !prev) return null;
      var dLost = cur[lostKey] - (prev[lostKey] || 0);
      var dTotal = cur[totalKey] - (prev[totalKey] || 0);
      if (dLost < 0 || dTotal < 0) return null; /* counters reset */
      var denom = dTotal + dLost;
      if (denom <= 0) return null; /* nothing flowed this interval */
      return Math.min(1, Math.max(0, dLost / denom));
    }
    var prev = isObj(prevSnapshot) ? prevSnapshot : null;
    var inLoss = lossRatio(inbound, prev && prev.inbound, 'packetsLost', 'packetsReceived');
    var outLoss = lossRatio(outbound, prev && prev.outbound, 'packetsLost', 'packetsSent');
    if (outLoss == null && outbound.fractionLost != null) outLoss = outbound.fractionLost;
    var loss = null;
    if (inLoss != null) loss = inLoss;
    if (outLoss != null) loss = loss == null ? outLoss : Math.max(loss, outLoss);
    var jitterMs = null;
    if (inbound.jitterMs != null) jitterMs = inbound.jitterMs;
    if (outbound.jitterMs != null) {
      jitterMs = jitterMs == null ? outbound.jitterMs : Math.max(jitterMs, outbound.jitterMs);
    }
    return {
      lossRatio: loss,
      jitterMs: jitterMs,
      rttMs: rttMs,
      availableOutgoingBitrate: availBps,
      inbound: {
        packetsLost: inbound.packetsLost,
        packetsReceived: inbound.packetsReceived,
        jitterMs: inbound.jitterMs
      },
      outbound: {
        packetsLost: outbound.packetsLost,
        packetsSent: outbound.packetsSent,
        jitterMs: outbound.jitterMs
      },
      snapshot: {
        inbound: { packetsLost: inbound.packetsLost, packetsReceived: inbound.packetsReceived },
        outbound: { packetsLost: outbound.packetsLost, packetsSent: outbound.packetsSent }
      }
    };
  }

  /* Classify one metrics sample (extractStats output, or any
   * object with lossRatio / jitterMs|jitter / rttMs|roundTripTime
   * / availableOutgoingBitrate; jitter and roundTripTime in
   * SECONDS as RTCStats reports them, *Ms fields in ms).
   * Thresholds (worst signal wins):
   *            loss      rtt       jitter    avail. outgoing
   *   poor     >= 8%     >= 600ms  >= 80ms   < 150 kbps
   *   fair     >= 3%     >= 350ms  >= 40ms   < 500 kbps
   *   good     below all fair thresholds, with >= 1 signal present
   *   unknown  no usable signal at all (never guessed as good)
   * opts.video === false (voice call) ignores availableOutgoing-
   * Bitrate: 150 kbps is plenty for audio, so it must not mark a
   * healthy voice call poor. */
  function classifyQuality(metrics, opts) {
    opts = isObj(opts) ? opts : {};
    var m = isObj(metrics) ? metrics : {};
    var loss = num(m.lossRatio);
    var jitterMs = num(m.jitterMs);
    if (jitterMs == null && num(m.jitter) != null) jitterMs = num(m.jitter) * 1000;
    var rttMs = num(m.rttMs);
    if (rttMs == null && num(m.roundTripTime) != null) rttMs = num(m.roundTripTime) * 1000;
    var avail = num(m.availableOutgoingBitrate);
    var haveSignal = loss != null || jitterMs != null || rttMs != null ||
      (avail != null && opts.video !== false);
    if (!haveSignal) return QUALITY.UNKNOWN;
    var poor = (loss != null && loss >= 0.08) ||
      (rttMs != null && rttMs >= 600) ||
      (jitterMs != null && jitterMs >= 80) ||
      (opts.video !== false && avail != null && avail > 0 && avail < 150000);
    if (poor) return QUALITY.POOR;
    var fair = (loss != null && loss >= 0.03) ||
      (rttMs != null && rttMs >= 350) ||
      (jitterMs != null && jitterMs >= 40) ||
      (opts.video !== false && avail != null && avail > 0 && avail < 500000);
    if (fair) return QUALITY.FAIR;
    return QUALITY.GOOD;
  }

  /* Sender caps for a quality. Data Saver caps even a good link
   * at the data-saver tier; fair/poor map to their tiers; unknown
   * changes nothing (null) — no evidence, no adjustment. */
  function senderParamsForQuality(quality, opts) {
    opts = isObj(opts) ? opts : {};
    var tier = null;
    if (quality === QUALITY.POOR) tier = TIERS.poor;
    else if (quality === QUALITY.FAIR) tier = TIERS.fair;
    else if (quality === QUALITY.GOOD) tier = dataSaverOn(opts.dataSaver) ? TIERS['data-saver'] : TIERS.normal;
    else return null;
    if (quality === QUALITY.FAIR && dataSaverOn(opts.dataSaver)) tier = TIERS['data-saver'];
    return {
      tier: tier.id,
      maxBitrate: tier.maxBitrate,
      scaleResolutionDownBy: tier.scaleResolutionDownBy,
      maxFramerate: tier.frameRate
    };
  }

  /* Apply caps to every video sender on a pc (or array of pcs —
   * group mesh). Audio senders are left alone unless
   * opts.adjustAudio, in which case they get a modest Opus cap
   * (64/48/32 kbps by quality). Every step is guarded: a sender
   * without getParameters/setParameters, an empty encodings list
   * the WebView refuses to extend, or a rejected setParameters
   * counts as skipped, never throws. Resolves
   * { applied, skipped, params } — params null when quality is
   * unknown (nothing attempted). */
  function applyQualityToSenders(pcOrPcs, quality, opts) {
    opts = isObj(opts) ? opts : {};
    var params = senderParamsForQuality(quality, opts);
    var result = { applied: 0, skipped: 0, params: params };
    if (!params) return Promise.resolve(result);
    var pcs = Array.isArray(pcOrPcs) ? pcOrPcs : [pcOrPcs];
    var jobs = [];
    pcs.forEach(function (pc) {
      var senders = [];
      try {
        senders = (pc && typeof pc.getSenders === 'function') ? (pc.getSenders() || []) : [];
      } catch (e) { senders = []; }
      senders.forEach(function (sender) {
        var kind = sender && sender.track ? String(sender.track.kind || '') : '';
        /* A detached sender (audio-only sender mode) has no track;
         * there is nothing to cap until video is restored. */
        if (kind !== 'video' && !(kind === 'audio' && opts.adjustAudio)) return;
        jobs.push(applyToSender(sender, kind, quality, params).then(function (ok) {
          if (ok) result.applied++; else result.skipped++;
        }));
      });
    });
    return Promise.all(jobs).then(function () { return result; });
  }

  function applyToSender(sender, kind, quality, params) {
    try {
      if (!sender || typeof sender.getParameters !== 'function' ||
          typeof sender.setParameters !== 'function') {
        return Promise.resolve(false);
      }
      var p = sender.getParameters() || {};
      if (!Array.isArray(p.encodings) || !p.encodings.length) p.encodings = [{}];
      var enc = p.encodings[0] || (p.encodings[0] = {});
      if (kind === 'audio') {
        enc.maxBitrate = quality === QUALITY.POOR ? 32000
          : quality === QUALITY.FAIR ? 48000 : 64000;
      } else {
        enc.maxBitrate = params.maxBitrate;
        enc.scaleResolutionDownBy = params.scaleResolutionDownBy;
        enc.maxFramerate = params.maxFramerate;
      }
      /* Spec: setParameters must receive the object getParameters
       * returned (some WebViews check transactionId) — p is it. */
      return Promise.resolve(sender.setParameters(p)).then(
        function () { return true; },
        function () { return false; }
      );
    } catch (e) {
      return Promise.resolve(false);
    }
  }

  /* Poll a pc's stats and adapt. opts:
   *   onQuality(quality, detail)  called on every quality CHANGE
   *     (including the first known quality; never for unknown).
   *     detail: { previous, metrics, applied:{applied,skipped,params}, at }
   *   intervalMs     poll period, default 3000, min 500
   *   video          false for voice calls (bitrate signal off)
   *   dataSaver      boolean | settings object
   *   adjustSenders  default true; false = observe/badge only
   *   adjustAudio    also cap the audio sender (see above)
   *   timers         { setInterval, clearInterval } for tests
   *   now            clock fn for tests
   * Hysteresis so the badge/caps do not flap: dropping to poor is
   * immediate (protect the call), any other change needs 2
   * consecutive samples agreeing. Unknown samples are ignored
   * (a stats hiccup must not reset a poor badge).
   * Returns stop(): idempotent, clears the timer, and carries
   * stop.pollNow() (one immediate poll, resolves quality) and
   * stop.currentQuality(). The monitor also stops itself if the
   * pc closes. Safe with a null/stats-less pc: polls classify
   * unknown and onQuality never fires. */
  function attachStatsMonitor(pc, opts) {
    opts = isObj(opts) ? opts : {};
    var onQuality = typeof opts.onQuality === 'function' ? opts.onQuality : null;
    var intervalMs = Math.max(500, num(opts.intervalMs) || 3000);
    var timers = isObj(opts.timers) ? opts.timers : {};
    var setInt = typeof timers.setInterval === 'function' ? timers.setInterval
      : (typeof setInterval !== 'undefined' ? setInterval : null);
    var clearInt = typeof timers.clearInterval === 'function' ? timers.clearInterval
      : (typeof clearInterval !== 'undefined' ? clearInterval : null);
    var now = typeof opts.now === 'function' ? opts.now : function () { return Date.now(); };

    var stopped = false;
    var polling = false;
    var timer = null;
    var snapshot = null;
    var current = QUALITY.UNKNOWN;
    var pendingQuality = null;
    var pendingCount = 0;

    function pcClosed() {
      try {
        return !!pc && (pc.connectionState === 'closed' || pc.signalingState === 'closed');
      } catch (e) { return false; }
    }

    function commit(next, metrics) {
      var previous = current;
      current = next;
      pendingQuality = null;
      pendingCount = 0;
      var appliedPromise = opts.adjustSenders === false
        ? Promise.resolve({ applied: 0, skipped: 0, params: senderParamsForQuality(next, opts) })
        : applyQualityToSenders(pc, next, opts);
      return appliedPromise.then(function (applied) {
        if (onQuality && !stopped) {
          try {
            onQuality(next, {
              previous: previous, metrics: metrics, applied: applied, at: now()
            });
          } catch (e) { /* a UI callback must not kill the monitor */ }
        }
        return next;
      });
    }

    function consider(sampled, metrics) {
      if (sampled === QUALITY.UNKNOWN || sampled === current) {
        if (sampled === current) { pendingQuality = null; pendingCount = 0; }
        return Promise.resolve(current);
      }
      var immediate = sampled === QUALITY.POOR || current === QUALITY.UNKNOWN;
      if (!immediate) {
        if (pendingQuality === sampled) pendingCount++;
        else { pendingQuality = sampled; pendingCount = 1; }
        if (pendingCount < 2) return Promise.resolve(current);
      }
      return commit(sampled, metrics);
    }

    function pollNow() {
      if (stopped || polling) return Promise.resolve(current);
      if (pcClosed()) { stop(); return Promise.resolve(current); }
      if (!pc || typeof pc.getStats !== 'function') return Promise.resolve(current);
      polling = true;
      var statsPromise;
      try {
        statsPromise = Promise.resolve(pc.getStats());
      } catch (e) {
        statsPromise = Promise.reject(e);
      }
      return statsPromise.then(function (report) {
        polling = false;
        if (stopped) return current;
        var metrics = extractStats(report, snapshot);
        snapshot = metrics.snapshot;
        return consider(classifyQuality(metrics, opts), metrics);
      }, function () {
        polling = false;
        return current; /* stats failure = no evidence, keep state */
      });
    }

    function stop() {
      if (stopped) return;
      stopped = true;
      if (timer != null && clearInt) {
        try { clearInt(timer); } catch (e) { /* ignore */ }
      }
      timer = null;
    }
    stop.pollNow = pollNow;
    stop.currentQuality = function () { return current; };
    stop.stop = stop;

    if (setInt) {
      try { timer = setInt(function () { pollNow(); }, intervalMs); } catch (e) { timer = null; }
      /* In Node tests an unref'd timer never holds the process. */
      if (timer && typeof timer.unref === 'function') {
        try { timer.unref(); } catch (e) { /* ignore */ }
      }
    }
    return stop;
  }

  /* ============================================================
   * Poor-connection badge / audio-only UI (pure HTML strings)
   *
   * The coordinator renders these into a slot on the call screen
   * and wires clicks by data-action (event delegation or inline
   * handlers it owns):
   *   call-quality-audio-only  -> applyAudioOnly(...) + re-render
   *   call-quality-video-on    -> restoreVideo(...) + re-render
   *   call-quality-dismiss     -> hide the banner for this call
   * Inline styles keep the badge readable over video without
   * waiting on styles.css; classes (cq-badge, cq-badge--poor, …)
   * are there for the coordinator to restyle.
   * ============================================================ */

  var BADGE_STYLE = 'display:inline-flex;align-items:center;gap:8px;' +
    'background:rgba(20,16,12,.78);color:#FFF7F0;border-radius:999px;' +
    'padding:6px 12px;font-size:13px;line-height:1.35;max-width:92vw;';
  var BADGE_BTN_STYLE = 'background:#BC6C4A;color:#FFF7F0;border:none;' +
    'border-radius:999px;padding:5px 12px;font-size:13px;cursor:pointer;white-space:nowrap;';
  var BADGE_GHOST_BTN_STYLE = 'background:transparent;color:#F2D3B8;' +
    'border:1px solid rgba(242,211,184,.6);border-radius:999px;' +
    'padding:5px 12px;font-size:13px;cursor:pointer;white-space:nowrap;';

  /* Compact in-call badge. Returns '' when there is nothing
   * honest to show: good/unknown quality and video on (unless
   * opts.alwaysShow). opts:
   *   audioOnly            audio-only fallback is active
   *   showAudioOnlyButton  default true on poor (video calls);
   *                        pass false for voice calls
   *   label                override text (escaped)
   * Copy never claims a resolution/bitrate — only what was done. */
  function qualityBadgeHtml(quality, opts) {
    opts = isObj(opts) ? opts : {};
    var q = QUALITY_RANK[quality] != null ? quality : QUALITY.UNKNOWN;
    var audioOnly = opts.audioOnly === true;
    if (!audioOnly && q !== QUALITY.POOR && q !== QUALITY.FAIR && !opts.alwaysShow) return '';
    var text;
    var action = '';
    if (audioOnly) {
      text = opts.label || 'Audio only — video paused for a poor connection';
      action = '<button type="button" class="cq-badge-btn" style="' + BADGE_BTN_STYLE +
        '" data-action="' + ACTIONS.videoOn + '">Turn video back on</button>';
    } else if (q === QUALITY.POOR) {
      text = opts.label || 'Poor connection';
      if (opts.showAudioOnlyButton !== false) {
        action = '<button type="button" class="cq-badge-btn" style="' + BADGE_BTN_STYLE +
          '" data-action="' + ACTIONS.audioOnly + '">Switch to audio only</button>';
      }
    } else if (q === QUALITY.FAIR) {
      text = opts.label || 'Connection is fair — video quality reduced';
    } else {
      text = opts.label || 'Connection is good';
    }
    var iconName = audioOnly ? 'video-off' : 'wifi';
    return '<div class="cq-badge cq-badge--' + (audioOnly ? 'audio-only' : q) +
      '" role="status" aria-live="polite" data-quality="' + q +
      '" style="' + BADGE_STYLE + '">' +
      icon(iconName) +
      '<span class="cq-badge-text">' + escHtml(text) + '</span>' + action + '</div>';
  }

  /* Wider banner variant for the top of the call screen: same
   * actions plus a dismiss (data-action="call-quality-dismiss")
   * so the user can wave it away for this call. Only poor /
   * audio-only states render; fair stays badge-only. */
  function poorConnectionHtml(quality, opts) {
    opts = isObj(opts) ? opts : {};
    var q = QUALITY_RANK[quality] != null ? quality : QUALITY.UNKNOWN;
    var audioOnly = opts.audioOnly === true;
    if (!audioOnly && q !== QUALITY.POOR) return '';
    var text = opts.label || (audioOnly
      ? 'You are audio only. Your video is paused so the call can keep going on this connection.'
      : 'Poor connection. Video quality has been reduced — switching to audio only may help the call stay clear.');
    var primary = audioOnly
      ? '<button type="button" class="cq-banner-btn" style="' + BADGE_BTN_STYLE +
        '" data-action="' + ACTIONS.videoOn + '">Turn video back on</button>'
      : (opts.showAudioOnlyButton !== false
        ? '<button type="button" class="cq-banner-btn" style="' + BADGE_BTN_STYLE +
          '" data-action="' + ACTIONS.audioOnly + '">Switch to audio only</button>'
        : '');
    var dismiss = opts.dismissible === false ? ''
      : '<button type="button" class="cq-banner-btn cq-banner-dismiss" style="' +
        BADGE_GHOST_BTN_STYLE + '" data-action="' + ACTIONS.dismiss + '">Dismiss</button>';
    return '<div class="cq-banner cq-banner--' + (audioOnly ? 'audio-only' : 'poor') +
      '" role="status" aria-live="polite" data-quality="' + q +
      '" style="display:flex;flex-wrap:wrap;align-items:center;gap:8px;' +
      'background:rgba(20,16,12,.85);color:#FFF7F0;border-radius:14px;' +
      'padding:10px 14px;font-size:13px;line-height:1.4;max-width:94vw;">' +
      icon(audioOnly ? 'video-off' : 'wifi') +
      '<span class="cq-banner-text" style="flex:1 1 180px">' + escHtml(text) + '</span>' +
      primary + dismiss + '</div>';
  }

  /* A call-controls-row toggle button (coordinator styles it with
   * the other .call-ctrl buttons; no inline style here). */
  function audioOnlyButtonHtml(opts) {
    opts = isObj(opts) ? opts : {};
    var audioOnly = opts.audioOnly === true;
    var label = opts.label || (audioOnly ? 'Video on' : 'Audio only');
    return '<button type="button" class="call-ctrl cq-audio-only-btn' +
      (audioOnly ? ' active' : '') + '" data-action="' +
      (audioOnly ? ACTIONS.videoOn : ACTIONS.audioOnly) +
      '" aria-pressed="' + (audioOnly ? 'true' : 'false') + '">' +
      icon(audioOnly ? 'video' : 'video-off') +
      '<small>' + escHtml(label) + '</small></button>';
  }

  /* ============================================================
   * Audio-only fallback (reversible, local only)
   * ============================================================ */

  /* What we changed, so restore only undoes OUR change: a camera
   * the user had already switched off stays off. WeakMaps keyed
   * by track / pc; array fallbacks for very old WebViews. */
  var trackState = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
  var senderState = (typeof WeakMap !== 'undefined') ? new WeakMap() : null;
  var trackStateList = [];
  var senderStateList = [];
  function remember(map, list, key, value) {
    if (map) { try { map.set(key, value); return; } catch (e) { /* fall through */ } }
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) { list[i].value = value; return; }
    }
    list.push({ key: key, value: value });
  }
  function recall(map, list, key) {
    if (map) { try { return map.get(key); } catch (e) { /* fall through */ } }
    for (var i = 0; i < list.length; i++) {
      if (list[i].key === key) return list[i].value;
    }
    return undefined;
  }
  function forget(map, list, key) {
    if (map) { try { map.delete(key); } catch (e) { /* ignore */ } }
    for (var i = list.length - 1; i >= 0; i--) {
      if (list[i].key === key) list.splice(i, 1);
    }
  }

  function videoTracksOf(stream) {
    try {
      if (stream && typeof stream.getVideoTracks === 'function') {
        return stream.getVideoTracks() || [];
      }
      if (stream && typeof stream.getTracks === 'function') {
        return (stream.getTracks() || []).filter(function (t) {
          return t && t.kind === 'video';
        });
      }
    } catch (e) { /* ignore */ }
    return [];
  }
  function videoSendersOf(pc) {
    var out = [];
    try {
      var senders = (pc && typeof pc.getSenders === 'function') ? (pc.getSenders() || []) : [];
      senders.forEach(function (s) {
        if (s && s.track && s.track.kind === 'video') out.push(s);
      });
    } catch (e) { /* ignore */ }
    return out;
  }

  /* Switch to audio only. pcOrPcs: one pc, an array of pcs (group
   * mesh — pass every peer pc), or null. localStream: the shared
   * local stream (may be null if only senders should detach).
   * opts.mode:
   *   'track'  (default) video tracks enabled=false. Sender and
   *            track identity survive, so app.js flip/share/video
   *            toggle keep working; the peer sees the same frozen/
   *            black video as the existing camera-off toggle.
   *   'sender' additionally replaceTrack(null) on each video
   *            sender: no video RTP at all, maximum saving. While
   *            detached, sender.track is null — flip/share lookups
   *            by track kind will not find it, so the coordinator
   *            must keep those disabled until restoreVideo().
   * Returns { audioOnly:true, mode, tracksDisabled,
   * sendersDetached } — counts of what actually changed.
   * Idempotent: a second call changes nothing further. */
  function applyAudioOnly(pcOrPcs, localStream, opts) {
    opts = isObj(opts) ? opts : {};
    var mode = opts.mode === 'sender' ? 'sender' : 'track';
    var result = { audioOnly: true, mode: mode, tracksDisabled: 0, sendersDetached: 0 };
    videoTracksOf(localStream).forEach(function (track) {
      if (!track) return;
      if (recall(trackState, trackStateList, track) === undefined) {
        remember(trackState, trackStateList, track, { wasEnabled: track.enabled !== false });
      }
      if (track.enabled !== false) {
        try { track.enabled = false; result.tracksDisabled++; } catch (e) { /* ignore */ }
      }
    });
    if (mode === 'sender') {
      var pcs = Array.isArray(pcOrPcs) ? pcOrPcs : (pcOrPcs ? [pcOrPcs] : []);
      pcs.forEach(function (pc) {
        videoSendersOf(pc).forEach(function (sender) {
          if (typeof sender.replaceTrack !== 'function') return;
          var detached = recall(senderState, senderStateList, pc) || [];
          var already = detached.some(function (d) { return d.sender === sender; });
          if (already) return;
          var track = sender.track;
          try {
            var p = sender.replaceTrack(null);
            if (p && typeof p.catch === 'function') p.catch(function () { /* best effort */ });
          } catch (e) { return; }
          detached.push({ sender: sender, track: track });
          remember(senderState, senderStateList, pc, detached);
          result.sendersDetached++;
        });
      });
    }
    return result;
  }

  /* Undo applyAudioOnly: re-attach detached senders (with the
   * exact track that was detached, unless that track has ended —
   * e.g. the camera was flipped meanwhile — in which case the
   * local stream's current video track is used) and re-enable
   * only the tracks applyAudioOnly disabled that were enabled
   * before. A camera the user had off stays off.
   * Returns { audioOnly:false, tracksEnabled, sendersRestored }. */
  function restoreVideo(pcOrPcs, localStream) {
    var result = { audioOnly: false, tracksEnabled: 0, sendersRestored: 0 };
    var pcs = Array.isArray(pcOrPcs) ? pcOrPcs : (pcOrPcs ? [pcOrPcs] : []);
    var currentTrack = videoTracksOf(localStream)[0] || null;
    pcs.forEach(function (pc) {
      var detached = recall(senderState, senderStateList, pc) || [];
      detached.forEach(function (d) {
        if (!d.sender || typeof d.sender.replaceTrack !== 'function') return;
        var track = d.track;
        if (!track || track.readyState === 'ended') track = currentTrack;
        if (!track) return;
        try {
          var p = d.sender.replaceTrack(track);
          if (p && typeof p.catch === 'function') p.catch(function () { /* best effort */ });
          result.sendersRestored++;
        } catch (e) { /* ignore */ }
      });
      forget(senderState, senderStateList, pc);
    });
    videoTracksOf(localStream).forEach(function (track) {
      if (!track) return;
      var prior = recall(trackState, trackStateList, track);
      forget(trackState, trackStateList, track);
      if (prior && prior.wasEnabled && track.enabled === false) {
        try { track.enabled = true; result.tracksEnabled++; } catch (e) { /* ignore */ }
      }
    });
    return result;
  }

  /* Unified toggle for coordinator event wiring:
   * setAudioOnly(true|false, pcOrPcs, localStream, opts). */
  function setAudioOnly(enabled, pcOrPcs, localStream, opts) {
    return enabled
      ? applyAudioOnly(pcOrPcs, localStream, opts)
      : restoreVideo(pcOrPcs, localStream);
  }

  /* ---------------- export ---------------- */

  var api = {
    TIERS: TIERS,
    QUALITY: QUALITY,
    ACTIONS: ACTIONS,
    dataSaverOn: dataSaverOn,
    normalizeNetworkHint: normalizeNetworkHint,
    networkHintFromNavigator: networkHintFromNavigator,
    tierFor: tierFor,
    mediaConstraints: mediaConstraints,
    constraintLadder: constraintLadder,
    isOverconstrained: isOverconstrained,
    getUserMediaWithFallback: getUserMediaWithFallback,
    extractStats: extractStats,
    classifyQuality: classifyQuality,
    senderParamsForQuality: senderParamsForQuality,
    applyQualityToSenders: applyQualityToSenders,
    attachStatsMonitor: attachStatsMonitor,
    qualityBadgeHtml: qualityBadgeHtml,
    poorConnectionHtml: poorConnectionHtml,
    audioOnlyButtonHtml: audioOnlyButtonHtml,
    applyAudioOnly: applyAudioOnly,
    restoreVideo: restoreVideo,
    setAudioOnly: setAudioOnly
  };

  if (global) global.KsriCallQuality = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
