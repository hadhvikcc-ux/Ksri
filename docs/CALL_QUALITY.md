# Call quality — constraints, adaptive bitrate, poor-connection fallback

`www/call-quality.js` (`window.KsriCallQuality`, Node: `require('./call-quality.js')`)
is a self-contained module in the style of `www/data-saver.js` / `www/connection.js`:
no dependencies, no app state, no Firestore access, loads before `app.js`, reads
`window.esc` / `window.ic` only at badge-render time (with fallbacks).

**It changes nothing by itself.** The coordinator wires it into `app.js` /
`index.html` (hook points below). No Firestore call-doc shape or flow changes:
signalling, offers/answers, ICE, group mesh and call links are untouched. Every
effect is local to this phone — constraints on this phone's camera/mic, caps on
this phone's senders, and this phone pausing its own video.

## What it does

### 1. Media constraints with tiers

`mediaConstraints({ video, audio, dataSaver, networkHint, tier, facingMode })`

- Mic always requests `echoCancellation`, `noiseSuppression`, `autoGainControl`
  (all `true`) plus `channelCount: { ideal: 1 }`.
- Video is capped by tier (`width`/`height`/`frameRate`, each `{ ideal, max }`):

  | Tier | Start when | Video cap | Sender cap (see §3) |
  |---|---|---|---|
  | `normal` | default | 1280×720 @ 30 | 1.5 Mbps, scale ×1 |
  | `fair` | hint `fair` / `3g`, downlink < 1.5 Mbps, rtt ≥ 350 ms | 640×360 @ 24 | 600 kbps, scale ×2 |
  | `data-saver` | Data Saver on, or OS `saveData` | 320×180 @ 15 | 250 kbps, scale ×4 |
  | `poor` | hint `poor`/`offline`/`2g`/`slow-2g`, downlink < 0.4 Mbps, rtt ≥ 600 ms | 320×180 @ 12 | 150 kbps, scale ×4 |

- `dataSaver` accepts a boolean or a Data Saver settings object
  (`dataSaverSettings()` in app.js). `networkHint` accepts `'wifi' | 'mobile' |
  'unknown' | 'offline'`, a quality word, an `effectiveType` string, or a
  `navigator.connection`-shaped object. `networkHintFromNavigator()` builds one.
- `'unknown'` / `'mobile'` hints deliberately do **not** lower the tier: Android
  WebView usually cannot report the bearer (see `docs/DATA_SAVER_THEMES.md`), so
  degrading every call on a guess would make normal calls worse. The stats
  monitor (§3) is what reacts to a genuinely bad link once media flows.

### 2. Honest getUserMedia fallback

`getUserMediaWithFallback(navigatorLike, opts)` walks `constraintLadder(opts)`:

1. full tier constraints (ideal + max caps, processed audio),
2. caps dropped to ideal-only,
3. frame-rate + audio processing dropped, resolution ideal kept,
4. bare `{ audio: true, video: <bool> }` — exactly what app.js requests today.

Only `OverconstrainedError` (or the legacy `ConstraintNotSatisfiedError`) moves
down the ladder. Permission-denied / device-busy / not-found reject immediately
with the original error, so `mediaDeniedMessage()` guidance is unchanged. If
every step overconstrains, the last error rejects (still named
`OverconstrainedError`, which app.js already maps to "No … was found").

### 3. Adaptive bitrate from getStats

`attachStatsMonitor(pc, { onQuality, intervalMs, video, dataSaver,
adjustSenders, adjustAudio })` → returns `stop()` (idempotent; also
`stop.pollNow()`, `stop.currentQuality()`; self-stops if the pc closes).

- Polls `pc.getStats()` every 3 s (default). `extractStats(report, prevSnapshot)`
  reduces inbound-rtp / outbound-rtp / remote-inbound-rtp / candidate-pair to
  loss ratio (counter deltas, worst direction), jitter, RTT and
  `availableOutgoingBitrate`.
- `classifyQuality(metrics, { video })` → `good | fair | poor | unknown`,
  worst signal wins: poor at loss ≥ 8%, RTT ≥ 600 ms, jitter ≥ 80 ms, or
  available outgoing < 150 kbps; fair at loss ≥ 3%, RTT ≥ 350 ms, jitter ≥ 40 ms,
  or < 500 kbps. No usable signal = `unknown`, never guessed as good. Voice
  calls (`video: false`) ignore the bitrate signal — 150 kbps is plenty for audio.
- On a quality change, video senders are capped via
  `RTCRtpSender.setParameters()` (`maxBitrate` / `scaleResolutionDownBy` /
  `maxFramerate` from the tier table; Data Saver caps even a good link at the
  data-saver tier). Every step is guarded: missing APIs, empty `encodings`, or a
  rejected `setParameters` count as skipped, never throw. `adjustAudio: true`
  also caps the audio sender (64/48/32 kbps). `applyQualityToSenders(pcOrPcs,
  quality, opts)` is exported for direct/group use.
- Hysteresis: dropping to `poor` is immediate; any other change needs 2
  consecutive agreeing samples, so caps and the badge do not flap. `unknown`
  samples are ignored. `onQuality(quality, { previous, metrics, applied, at })`
  fires only on change (including the first known quality).

### 4. Poor-connection badge + audio-only fallback

Pure HTML-string renderers; the coordinator renders them and wires clicks by
`data-action` (`KsriCallQuality.ACTIONS`):

| `data-action` | Meaning |
|---|---|
| `call-quality-audio-only` | switch to audio only |
| `call-quality-video-on` | restore video |
| `call-quality-dismiss` | hide the banner for this call |

- `qualityBadgeHtml(quality, { audioOnly, showAudioOnlyButton, alwaysShow, label })`
  — compact pill; `''` for good/unknown with video on. Poor shows
  "Poor connection" + a *Switch to audio only* button; fair shows
  "Connection is fair — video quality reduced"; audio-only shows
  "Audio only — video paused for a poor connection" + *Turn video back on*.
- `poorConnectionHtml(quality, opts)` — wider banner variant (poor/audio-only
  only) with a Dismiss button.
- `audioOnlyButtonHtml({ audioOnly })` — a `.call-ctrl` toggle for the controls row.
- Inline styles keep these readable over video with no `styles.css` change;
  classes `cq-badge` / `cq-banner` / `cq-audio-only-btn` are there to restyle.

`applyAudioOnly(pcOrPcs, localStream, { mode })` / `restoreVideo(pcOrPcs,
localStream)` / `setAudioOnly(enabled, …)`:

- Default `mode: 'track'`: video tracks `enabled = false` — the same mechanism
  as the existing camera-off toggle, so flip/share/video-toggle keep working and
  the peer sees frozen/black video. No renegotiation, no signalling.
- `mode: 'sender'`: additionally `replaceTrack(null)` on each video sender —
  no video RTP at all, maximum saving. While detached `sender.track` is null, so
  app.js flip/share lookups (which find the sender by track kind) will not find
  it; keep those controls disabled until restored.
- Reversible and honest about prior state: restore re-enables only tracks this
  module disabled that were enabled before — a camera the user had already
  switched off stays off. Group calls pass an array of every peer pc; the shared
  local stream is toggled once.
- Idempotent; returns counts of what actually changed.

## Limits — what this cannot promise

- **Constraints are requests.** Android WebView may ignore
  echoCancellation/noiseSuppression/autoGainControl, deliver a different
  resolution than asked, or expose no usable stats. Nothing here can prove the
  phone honoured a constraint, so UI copy says quality was "reduced", never a
  specific resolution/bitrate. Phone proof is the only proof.
- **`setParameters` may be missing or reject** in old WebViews; failure only
  means the sender keeps its previous parameters. The badge still reflects the
  measured link.
- **Track-mode audio-only may still emit black frames** at the capped bitrate;
  sender mode stops video RTP entirely (with the flip/share caveat above).
- **Adaptation is one-sided:** it caps what *this* phone sends. The other
  phone's video improves only if that phone also runs this (or its own
  congestion control reacts, which WebRTC's does to some extent).
- Stats thresholds are heuristics for phone-to-phone calls, not measurements of
  perceived quality; a `fair`/`poor` badge means the link metrics crossed the
  table above, nothing stronger.
- Group mesh: each peer pc gets its own monitor/sender caps, so a 5-person call
  can send 4 differently-capped copies — that is inherent to the mesh.

## Integration hook points (coordinator)

1. **Script order** (`www/index.html`): add
   `<script src="call-quality.js"></script>` before `app.js` (e.g. after
   `data-saver.js`).
2. **Media acquisition** (`www/app.js` `requestMedia`, ~line 4069): the single
   funnel for all call media — 1:1 outgoing `startRealCall`, 1:1 answer
   `acceptRealCall`, group host `startRealGroupCall`, group join, and call-link
   host all call `requestMedia(type === 'video' ? 'both' : 'audio')`. For call
   kinds, replace the bare `getUserMedia(constraints)` with:

   ```js
   var CQ = window.KsriCallQuality;
   var gum = CQ ? CQ.getUserMediaWithFallback(navigator, {
     video: kind !== 'audio',
     dataSaver: dataSaverSettings(),
     networkHint: CQ.networkHintFromNavigator(navigator)
   }) : navigator.mediaDevices.getUserMedia(constraints);
   ```

   Keep the existing `.catch` → `mediaDeniedMessage` wrapping. Note
   `requestMedia('audio')` is also used for voice notes (~line 4724); processed
   audio constraints there are harmless-to-helpful, but if voice-note behaviour
   must not change at all, gate the new path to call sites only (e.g. a
   `requestCallMedia(type)` wrapper) and leave voice notes on the bare request.
   `requestCamera` (flip, exact `facingMode`) stays as-is.
3. **Stats monitor**: attach after `pc.addTrack(...)` / `wirePeerConnection(call)`
   in `startRealCall` and `acceptRealCall`, and per peer in `ensureGroupPeer`
   (group). Store the stop fn on the call/peer object (e.g. `call.qualityStop`)
   and call it in `cleanupRealCallObject` / `closeGroupPeer` /
   `cleanupGroupCallObject`. `onQuality` updates call state
   (`call.quality = q`) and re-renders only the badge slot (below) — do not
   rebuild the whole call screen per poll (it would reset video elements).
4. **Badge slot**: add an empty slot div in `showRealCallScreen` (under
   `.call-top` head / above `.call-controls`) and in `showGroupCallScreen`
   (under `#group-call-count`), e.g. `<div id="call-quality-slot"></div>`, and
   set its `innerHTML = CQ.qualityBadgeHtml(call.quality, { audioOnly:
   call.audioOnly, showAudioOnlyButton: call.type === 'video' })` on quality
   change. `renderGroupCallScreen` rebuilds tiles only, so a slot outside
   `#group-tiles` survives re-renders.
5. **Actions**: one delegated click handler (or inline `onclick` wrappers the
   coordinator owns) for the three `data-action` values:
   - audio-only → `CQ.applyAudioOnly(call.pc /* or group peer pcs array */,
     call.localStream)`, set `call.audioOnly = true`, re-render badge + sync
     the existing video-toggle button state, toast plainly.
   - video-on → `CQ.restoreVideo(...)`, `call.audioOnly = false`, re-render.
   - dismiss → hide banner for this call (coordinator-owned flag).
   Decide the interaction with the existing Video toggle
   (`toggleRealCallVideo` / `toggleGroupCallVideo`): simplest honest model is
   audio-only *is* camera-off plus the badge state, and tapping Video while
   audio-only restores via `restoreVideo` so prior-state bookkeeping stays true.
   Screen share while audio-only: block with a toast (like flip during share)
   or restore video first.
6. **Tests**: add Node tests beside the existing suites using fakes (the module
   is require-able): constraint tiers, ladder order + Overconstrained-only
   retry, classification thresholds, stats deltas, sender-cap application with
   rejecting `setParameters`, monitor hysteresis with injected timers,
   badge HTML/actions, audio-only reversibility incl. prior camera-off.

## Phone-proof checklist (after integration)

- Video call on Wi-Fi: picture ≈720p, no badge; voice call: no badge.
- Data Saver on → video call starts visibly lower-res; badge still only on
  measured fair/poor.
- Throttled/weak network (or walk away from Wi-Fi): fair badge appears, then
  poor badge with *Switch to audio only*; tapping it freezes/blacks my video on
  the other phone and audio stays; *Turn video back on* restores picture.
- Camera off first, then audio-only, then restore: camera stays off.
- Group call (3+): badge + audio-only affect all peers; leaving/ending stops
  monitors (no badge leaking into the next call).
- Flip camera and screen share still work after an audio-only round-trip
  (track mode); call still ends cleanly from every state.
