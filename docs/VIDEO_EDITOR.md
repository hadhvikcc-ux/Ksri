# Ksri AI Video Editor

## Honest scope first

**Auto-edit from your photos and clips — not AI video generation.**

This feature takes photos and video clips the user already has, picks an
order, a pace, camera moves, transitions and captions from a short
instruction ("Happy birthday to Chandu!"), previews the result, and — on
the installed Android app — exports a real MP4 that can be sent in a
chat. It does not invent footage. True text-to-video generation (type a
sentence, get a brand-new video of something that was never filmed) is
closed cloud software behind paid APIs; it cannot run on a phone for
free, and Ksri does not pretend otherwise. There is no cloud render, no
paid API key, and no footage leaves the phone: the storyboard is built
on-device, and the export is rendered on-device by the native plugin.

What the user gets, concretely:

1. **Auto-story from an instruction** — mood detection + an optional
   on-device AI plan turn "birthday photos" into a timed storyboard.
2. **Preview** — the storyboard plays in-app (CSS moves/transitions)
   before anything is exported.
3. **Manual editor** — trim a clip, reorder shots, change duration,
   move, transition or caption, pick music and aspect.
4. **Export + send** — the native plugin renders an MP4; the result
   goes straight into the chat as a video message.

## Architecture

Three layers, each independently testable:

| Layer | File | Job |
|---|---|---|
| Storyboard engine (pure JS) | `www/video-editor.js` | Mood detection, template storyboard, AI-plan parsing, keyframes, manual editor, validation, export seam. No DOM, no network, no Capacitor required. Exposed as `window.KsriVideoEditor` in the app and as `module.exports` in Node (see `tests/video-editor.test.js`). |
| Native export plugin | `plugins/ksri-video-export/` (worker B) | Capacitor plugin. Receives a storyboard, renders an MP4 on-device (Media3 Transformer), returns `{ fileName, path, uri, durationMs }`. |
| App integration | `www/app.js` + `www/index.html` (parent — not yet landed) | Script include, chat ⋮ menu entry, handler export. Exact hook lines are listed below. |

Design rules:

- **The JS engine never depends on the plugin or on AI.** With no
  Capacitor and no AI engine present, everything except the final MP4
  render works: template storyboards, preview, manual editing. Export
  on the web rejects with code `no-plugin` and the plain message
  "Video export needs the installed app — preview only on the web."
- **The storyboard is the contract between layers.** The JS engine
  produces plain JSON; the plugin consumes plain JSON. Neither side
  needs to know how the other works. This is the same shape as
  Vedit's `edl.json` (see Design references): every edit is a plain
  JSON edit-decision-list, not an opaque binary project.
- **AI is a seam, not a dependency.** `buildStoryboardAsync` tries an
  engine if one is supplied and falls back to the template on any
  failure, timeout, or bad JSON — never rejecting for a missing or bad
  engine (it rejects only on empty media). See "AI-engine seam".
- **Export is Media3 Transformer on Android.** The plugin renders the
  storyboard with Android's Media3 stack (the supported path for
  trimming, scaling, Ken Burns-style transforms and crossfades on
  modern Android). Effect-for-effect fidelity between the in-app
  preview and the exported file is a plugin concern — see the
  degradation table.

## Storyboard data model

```js
{
  id: 'sb-…',                 // storyboard id
  title: 'Happy Birthday!',   // derived from the instruction
  aspect: '9:16',             // one of ASPECTS: '9:16' | '16:9' | '1:1'
  mood: 'birthday',           // one of the MOODS keys (see below)
  music: null,                // { name, src } | null (object form — see setMusic)
  shots: [
    {
      id: 'shot-…',
      mediaId: 'p1',          // id of the source photo/clip
      kind: 'photo',          // 'photo' | 'video'
      src: 'p1.jpg',          // source path / data URL
      durationMs: 3000,       // photos: the mood defaultShotMs;
                              // videos: trimmed to at most 2x defaultShotMs
      move: 'zoom-in',        // one of MOVES
      transition: 'cut',      // one of TRANSITIONS; first shot is always 'cut'
      caption: '…',           // instruction-derived caption (max 120 chars in the editor)
      textStyle: '…'          // caption style for the mood
    }
  ],
  totalMs: 9000,              // sum of shot durations, recomputed on every edit
  aiUsed: true,               // async path only: an AI plan was applied
  fallbackUsed: true          // async path only: template was used instead
}
```

Constants (`window.KsriVideoEditor`):

- `VERSION = '1.0.0'`
- `MOVES = ['none', 'zoom-in', 'zoom-out', 'pan-left', 'pan-right', 'dolly']`
- `TRANSITIONS = ['cut', 'fade', 'slide', 'zoom', 'whip-pan', 'cross-dissolve']`
- `ASPECTS = ['9:16', '16:9', '1:1']`
- `MOODS` — `birthday`, `romantic`, `travel`, `celebration`, `calm`,
  `fast`. Each mood is
  `{ label, pace, defaultShotMs, moves, transitions, captionStyle, musicMood }`.

### Mood detection — `detectMood(instruction)`

Keyword families, case-insensitive, first match wins in this order of
families (birthday → romantic → travel → celebration → calm → fast is
the documented precedence; anything else, empty, or null → `'calm'`):

| Instruction contains | Mood |
|---|---|
| birthday | `birthday` |
| anniversary, romantic, love, wedding | `romantic` |
| travel, trip, vacation, journey | `travel` |
| party, celebrat…, congrats | `celebration` |
| calm, peaceful, slow, relax | `calm` |
| fast, energetic, quick, pump | `fast` |
| anything else / empty / null | `calm` |

### Template storyboard — `buildStoryboard(media, instruction, opts)`

Synchronous, never throws for bad input. Empty (or null) media returns
`{ ok: false, error: 'Add at least one photo or clip first.' }` instead
of throwing. Photos get the mood's `defaultShotMs`; videos are trimmed
to at most `2 × defaultShotMs`; the first shot's transition is `'cut'`;
`opts.aspect` is validated against `ASPECTS` (anything else → `'9:16'`);
`opts.music` passes through, default `null`; `totalMs` is the sum of
shot durations.

### Keyframes — `moveKeyframes(shot, t)`

Pure function, `t` clamped to `[0, 1]`, returns
`{ scale, translateX, translateY }`. Used by the in-app preview (CSS
transforms) and documented for the plugin so preview and export agree:

| Move | t = 0 | t = 1 |
|---|---|---|
| `zoom-in` | scale 1.0 | scale 1.25 |
| `zoom-out` | scale 1.25 | scale 1.0 |
| `pan-left` | translateX +0.06, scale 1.15 | translateX −0.06, scale 1.15 |
| `pan-right` | translateX −0.06, scale 1.15 | translateX +0.06, scale 1.15 |
| `dolly` | scale 1.0, translateY 0 | scale 1.4, translateY −0.03 |
| `none` / unknown | `{ scale: 1, translateX: 0, translateY: 0 }` | same |

### Manual editor — `createEditor(storyboard)`

Returns an editor object. `getStoryboard()` returns a deep copy with
`totalMs` recomputed. Every mutator returns `true`/`false` and never
throws:

| Method | Behaviour |
|---|---|
| `trimShot(id, startMs, endMs)` | Videos only (photos → `false`). Duration clamped to 300–10000 ms; stores `trimStartMs` / `trimEndMs`. |
| `moveShot(id, newIndex)` | Reorders; index clamped into range. |
| `setShotDuration(id, ms)` | Clamped to 500–10000 ms. |
| `setShotTransition(id, t)` | Validated against `TRANSITIONS`; invalid → `false`, unchanged. |
| `setShotCaption(id, text)` | Truncated at 120 chars. |
| `setShotMove(id, move)` | Validated against `MOVES`; invalid → `false`, unchanged. |
| `setMusic(music \| null)` | Music is a `{ name, src }` object (the native plugin's input contract) or `null` to clear. A bare string returns `false`. |
| `setAspect(aspect)` | Validated against `ASPECTS`; invalid → `false`, unchanged. |
| `removeShot(id)` | `false` if it would leave 0 shots. |

`validateStoryboard(sb)` returns `{ ok, errors[] }` — `ok: true` with
an empty `errors` array for a well-formed storyboard.

### Export seam

- `getVideoExportPlugin()` — the native plugin object, or a falsy
  value when absent.
- `videoExportAvailable()` — `true` only when running in the native
  Capacitor app **and** the plugin with an `export` function exists.
- `exportStoryboard(sb, opts)` — Promise. An invalid storyboard
  rejects with a plain message. With no plugin it rejects with
  `{ message: 'Video export needs the installed app — preview only on the web.', code: 'no-plugin' }`.
  Plugin success resolves `{ fileName, path, uri, durationMs }`;
  plugin failure rejects with a plain message.
- `prepareSendToChat(exportResult)` — maps an export result to
  `{ fileName, filePath, mimeType: 'video/mp4' }`, or `null` for an
  empty result. The chat-send path then attaches it as a video message.
- `previewStoryboard(sb, containerEl)` — with a DOM, returns a
  controller `{ play(), pause(), stop() }`; without a DOM returns
  `null` and never throws.

## AI-engine seam contract

The editor works with **zero AI present** — the template path is the
default, not a degraded mode. AI only ever improves the plan; it can
never break the build.

`buildStoryboardAsync(media, instruction, opts)` resolves the engine in
this order:

1. `opts.aiEngine` — an object with `generateText(prompt)` (used by the
   tests and by any caller that already holds an engine).
2. `opts.getAiPlugin()` — a function returning such an engine. This is
   the hook for the parallel on-device AI build: its `getAiPlugin` /
   `AiEngine` plugs in here, and the editor calls its `generateText`
   with a prompt describing the media and the instruction.
3. `window.KsriAi.generateText` — the global, if the on-device AI build
   publishes itself there.

The engine is expected to return a JSON string describing a plan, e.g.
`{ shots: [{ mediaId, durationMs, move, transition, caption }, …] }`.
The editor parses it defensively: on AI success the plan's
moves/transitions/captions are applied (durations clamped, invalid
moves/transitions replaced with valid ones) and the result carries
`aiUsed: true`. On **any** engine failure — throw, timeout
(`opts.aiTimeoutMs`, default 8000 ms), bad JSON, or a plan that does
not parse — it falls back to `buildStoryboard()` and the result carries
`fallbackUsed: true`. It never rejects for a missing or bad engine; it
rejects only on empty media (same error as the template path).

The on-device AI build does not need to change for this seam: it only
has to expose `generateText` (directly, via `getAiPlugin()`, or as
`window.KsriAi`). No network call, no API key, and no new permission is
involved on the editor side.

## Export effect degradation table

Taken from worker B's native plugin README
(`plugins/ksri-video-export/README.md`, Media3 Transformer **1.11.1**).
Media3 Transformer does **not** support every cinematic effect the JS
preview shows. The export degrades to the closest supported effect and
never fails because of an effect. The JS preview still shows the full
effect; the exported MP4 shows the degraded one.

| Requested (storyboard) | What the export actually does |
|---|---|
| `move: "zoom-in"` | Static zoom: `ScaleAndRotateTransformation` scale 1.15×. Transformer has no built-in *animated* zoom (that needs a time-varying `MatrixTransformation`, not shipped here). |
| `move: "dolly"` | Static zoom: `ScaleAndRotateTransformation` scale 1.25× (closest static equivalent of pushing in). |
| `move: "zoom-out"` | Static full frame (no effect). Scaling below 1.0 would shrink the frame into letterbox bars. |
| `move: "pan-left"` / `"pan-right"` | Static off-centre `Crop`: a 1.6-wide NDC window (80% of the frame) — the right 80% for pan-left, the left 80% for pan-right, i.e. the end frame of the pan. No animated pan exists in stock Transformer. |
| `move: "none"` / unknown (the plugin README also lists `"static"`, which is not a JS `MOVES` value — treated as unknown) | No move effect. |
| `transition: "cross-dissolve"` | **Hard cut.** The official Composition docs list "Crossfading video or audio tracks" under *current limitations* — Transformer cannot crossfade at all. |
| `transition: "whip-pan"` | **Hard cut.** No whip-pan / motion-blur transition exists in Transformer. |
| `transition: "fade"` | **Hard cut.** No fade transition between sequence items exists in Transformer. |
| `transition: "cut"` / unknown | Hard cut (as requested / as-is). |
| `transition: "slide"` / `"zoom"` | **Hard cut.** No slide or zoom transition between sequence items exists in Transformer (not listed separately in the plugin README — same limitation as `fade`/`whip-pan`). |
| `caption` (any `textStyle`) | Real: white bold text, bottom-centre, on a dark rounded scrim, drawn onto a full-frame transparent bitmap and overlaid via `OverlayEffect` + `BitmapOverlay.createStaticBitmapOverlay`. `textStyle` variants are not distinguished — every caption renders in this one style. |
| `music: { name, src }` | Real: mixed under the video via a looping audio-only sequence. If the music file cannot be opened, the export continues **video-only** and reports `musicIncluded: false` — it never fails for missing music. |
| `aspect: "W:H"` | Real: every shot gets `Presentation.createForAspectRatio(ratio, LAYOUT_SCALE_TO_FIT_WITH_CROP)` — full-bleed crop into the storyboard aspect, matching the preview. |

Rule for the parent: do not ship a "preview matches export" claim —
at least one real export must be compared side-by-side with its
preview on a phone, and this table updated with what is actually
seen. The export is unproven until CI builds the plugin and a real
storyboard is exported on a phone; Transformer behaviour (still-image
durations, mixed portrait/landscape inputs, encoder quirks) varies by
device.

### Contract deviations found in worker A's module (quoted exactly)

Two places where `www/video-editor.js` is stricter than the loose
contract wording — both are consistent with the plugin README, so the
tests pin the module's behaviour rather than the loose reading:

1. **`setMusic` takes an object, not a bare value.** Contract:
   "`setMusic(music|null)`". Module:
   ```js
   setMusic: function (music) {
     if (music === null) { sb.music = null; return true; }
     if (!music || typeof music.name !== 'string') return false;
     sb.music = { name: music.name, src: music.src || '' };
     return true;
   },
   ```
   So `setMusic('song-9')` returns `false`; `setMusic({ name, src })`
   is the only non-null form. This matches the plugin input contract
   (`music: { name, src } | null`).
2. **An AI plan's first-shot transition is overridden to `'cut'`.**
   Contract: "the plan's moves/transitions/captions applied".
   Module (`applyAiPlan`):
   ```js
   // The first shot is always a hard cut.
   if (sb.shots.length) sb.shots[0].transition = 'cut';
   ```
   So a plan asking for `fade` on shot 0 exports as `cut`; the plan's
   transitions survive on shots 1+. This matches the template rule
   ("first shot transition 'cut'"), applied to AI plans too.

## Design references

None of these projects drops into a Capacitor Android app directly.
Nothing below is embedded in Ksri. They are design references only —
approaches borrowed, with the borrowing recorded here.

| Project | Licence | What shaped Ksri's design |
|---|---|---|
| **Vedit** — github.com/OpenOrbitLabs/Vedit | (see repo) | CLI editor: smart cuts, jump-cut masking, platform presets, music ducking. **Key idea adopted:** every edit is stored as a plain JSON edit-decision-list (`edl.json`). Our storyboard JSON already follows this — the storyboard *is* the edit-decision-list, passed unchanged from the JS engine to the native plugin. |
| **FireRed-OpenStoryline** — github.com/FireRedTeam/FireRed-OpenStoryline | Apache 2.0 | "Describe the edit, it assembles it": an editing agent turning a text instruction into an assembled edit. Closest match to capability 1 (auto-story from instructions). **Design model for the instruction→storyboard mapping** — mood detection + AI plan parsing in `www/video-editor.js`. |
| **FunClip** — github.com/modelscope/FunClip | MIT | Pick a sentence from the transcript, get the clip. **Design influence, and a documented future improvement for capability 1:** our current version selects by mood keywords + AI plan, **not** by transcript. Transcript-based clip selection does not exist in this build. |
| **auto-editor** | MIT | Silence removal + motion-based cutting. **Documented future improvement for capability 3 (manual editor trim).** Dead-air removal does **not** exist — worker A's module does not implement it, and no test claims it. |
| **HyperFrames** — github.com/heygen-com/hyperframes | Apache 2.0 | AI agent writes, voices and renders whole videos; HTML→video framework. Not usable on a phone (needs a Node render), but its agent-driven pipeline is a design reference. **Caution:** its own guide ranks it first and is published by its maker HeyGen — treat that ranking with caution. |
| **CutWire Drift** — cutwire.org | (standalone app) | A real editor with an **Android build**, local Whisper transcription in 99 languages, edit-by-transcript, AI cutout, beat detection. A whole standalone app, not a library — do not embed it. Cited as **proof that local Whisper + transcript editing works on Android**, and as a feature checklist (transcript editing, beat detection) for future work. |
| **OpenCut AI** | MIT | AI-native editor with local Whisper, voice cloning, background removal. Reference for on-device AI editing features. |
| **Concat** | AGPL-3.0 | AI-native editor, same feature family as OpenCut. **Licence flag — see below.** |

### Licence note

**AGPL (Concat) requires publishing changes when the work is offered
over a network — prefer MIT/Apache-licensed ideas (HyperFrames,
OpenCut, Vedit, FireRed) for anything adapted closely.** Concretely:
borrow approaches from Concat only at the idea level, never copy its
code into Ksri, and do not build a Ksri feature by adapting Concat
closely. MIT/Apache-2.0 references above are the safe pool for close
adaptation. (Ksri itself is not offered over a network as a service,
but the rule stands: keep AGPL material at arm's length.)

### What shaped the design, in short

- **Vedit** shaped the data model: the storyboard is a plain-JSON
  edit-decision-list.
- **FireRed-OpenStoryline** shaped capability 1: instruction →
  storyboard via mood detection + AI plan parsing.
- **FunClip** shaped the roadmap for capability 1: transcript-based
  clip selection is the documented next step, not a current feature.
- **auto-editor** shaped the roadmap for capability 3: silence /
  dead-air removal is the documented next step for trim, not a current
  feature.
- **HyperFrames** shaped the agent-pipeline thinking (with the
  HeyGen-ranking caution noted above).
- **CutWire Drift** is the existence proof that local Whisper +
  transcript editing works on Android, and the feature checklist.
- **OpenCut AI / Concat** are the feature references for on-device AI
  editing, with the AGPL licence flag on Concat.

## Integration hooks (for the parent — read, do not edit yet)

These are the exact anchor lines. Nothing in this section has been
applied; the parent (or a follow-up worker) makes these edits.

### 1. Script include — `www/index.html:371`

Anchor (line 371):

```html
<script src="app.js"></script>
```

Add **before** it, so `KsriVideoEditor` exists before `app.js` runs:

```html
<script src="video-editor.js"></script>
<script src="app.js"></script>
```

### 2. Chat ⋮ menu entry — `www/app.js:2487`

Anchor (line 2487):

```js
function openChatMenuFor(id) {
```

Inside that function the menu is built as an HTML string of
`<button class="menu-item" …>` rows (e.g. the floating-window row:
`'<button class="menu-item" onclick="closeModal();openFloatingChat(\'' + id + '\')">' + ic('window') + ' Open as floating window</button>'`).
Add a row after the existing rows, e.g. after the floating-window row:

```js
'<button class="menu-item" onclick="closeModal();openVideoEditor(\'' + id + '\')">' + ic('video') + ' Create video from photos</button>' +
```

Note: `openVideoEditor` **does not exist yet** — it is a function the
parent must add (in `www/app.js`): it should gather the chat's photos /
clips, open the editor UI backed by `KsriVideoEditor`, and wire Export
→ `exportStoryboard` → `prepareSendToChat` → send as a video message.
Confirm the icon name exists in the SVG sprite before using
`ic('video')`; fall back to plain text if it does not.

### 3. Handler export — `www/app.js:8377`

Anchor (line 8377):

```js
  var KSRI_HANDLERS = {
```

This object publishes every `onclick="…"` handler onto `window` (see
the comment above it: each tap threw `"<fn> is not defined"` until
handlers were published explicitly). Add the new handler in the `open*`
run, between `openWallpaperPicker: openWallpaperPicker,` and
`openViewOnce: openViewOnce,`:

```js
    openVideoEditor: openVideoEditor,
```

This only works once `openVideoEditor` is a real function in `app.js`
scope (see hook 2) — adding the export without the function would
throw at load, so add both together.

## Phone-test steps

**Blocked until the integration hooks above land** — there is no UI
entry point to the editor until the script include, the menu row, and
the `openVideoEditor` function exist. Once they do:

1. Install the build containing `www/video-editor.js` and the
   `ksri-video-export` plugin on the test phone.
2. Open a chat with Chandu, tap ⋮ → **Create video from photos**.
3. Pick 3 photos. Type `Happy birthday Chandu!` and build.
   Expect: mood birthday, 3 shots, first transition a hard cut,
   captions present, total time = 3 × the birthday shot length.
4. Tap preview and watch it play; check the zoom/pan moves are visible
   and the captions are legible in both light and dark mode.
5. Open the manual editor: trim the middle shot, reorder two shots,
   change one transition to `fade`, edit a caption. Check the total
   time updates.
6. Export. Expect a real MP4 (check duration matches the storyboard
   total). Compare it side-by-side with the preview and note any effect
   that degraded (see the degradation table — update the table with
   what you actually see).
7. Send the exported video to the chat. On Chandu's phone, check it
   arrives and plays as a normal video message.
8. Repeat step 3 with a travel instruction (`Our trip to the hills`)
   and with no instruction (expect the calm mood), and with a single
   video clip longer than twice the shot length (expect it trimmed).
9. On the web preview (no installed app), confirm export says plainly
   "Video export needs the installed app — preview only on the web."
   instead of failing silently.

## Tests

`tests/video-editor.test.js` — run with:

```sh
node --test tests/video-editor.test.js
```

Covers: module surface + constants, mood detection (all keyword
families, case-insensitivity, empty/null → calm), template storyboard
(birthday 3-photo build, video trim to 2× default, empty media error,
aspect/music passthrough), the AI path (valid plan, throwing engine,
never-resolving engine + timeout, bad JSON, no engine, `getAiPlugin`,
empty-media rejection), keyframes (all moves, exact values, clamping),
the manual editor (trim video/photo, reorder, duration clamp,
invalid transition/move/aspect, caption truncation, last-shot removal,
deep-copy `getStoryboard`, music), validation, the export seam
(native success, plugin failure, no Capacitor, Capacitor without the
plugin, invalid storyboard), `prepareSendToChat`, and preview with no
DOM. See the final report for the test count and result.
