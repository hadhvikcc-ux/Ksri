# ksri-video-export

Media3 Transformer MP4 export for the Ksri AI video editor. It renders a
storyboard built by `www/video-editor.js` from the user's own photos and
clips into a real MP4 on the device — no server, no cloud video generation
— and saves it to **Documents/Ksri**, from where the JS side offers
"Send to chat".

## How it works

1. JS calls `export({ storyboard, outputName })` on the `KsriVideoExport`
   plugin (Capacitor bridge). The call is held open with
   `setKeepAlive(true)` until the export finishes — Transformer is
   asynchronous, so the promise resolves only on completion.
2. Native builds one `EditedMediaItem` per shot, in storyboard order,
   inside a single `EditedMediaItemSequence` (via
   `EditedMediaItemSequence.withAudioAndVideoFrom`), wrapped in a
   `Composition`. Photos become still-image items with an explicit
   duration (`setDurationUs`) and frame rate (30 fps); videos are
   trimmed with `MediaItem.ClippingConfiguration` when the storyboard
   carries `trimStartMs` / `trimEndMs`.
3. Background music, when present, is a second, looping audio-only
   sequence (`EditedMediaItemSequence.withAudioFrom(...).setIsLooping(true)`),
   which Transformer mixes under the video sequence. This is the
   Composition API's documented way to add a background track.
4. `Transformer` (H.264 video, AAC audio) writes to a temp file in the
   app cache (it needs a plain file path), then on success the file is
   published to MediaStore at `Documents/Ksri/<outputName>.mp4` and the
   temp file is deleted. On failure the temp file is deleted and the
   call rejects with a plain message — never a stack trace.

## Media3 version

**1.11.1** for `media3-transformer`, `media3-common` and `media3-effect`
(all three declared explicitly, exactly as the official Transformer
getting-started guide lists them). 1.11.1 is the current **stable**
release — Android Developers Jetpack Media3 release page, latest update
25 November 2026, and the Transformer getting-started page uses 1.11.1
in its dependency snippet. 1.12.0 exists only as beta/rc and is not used.
(1.5.1 / 1.6.1 are real but old; 1.11.1 is newer and confirmed.)

## Effect degradation table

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
| `move: "static"` / unknown | No move effect. |
| `transition: "cross-dissolve"` | **Hard cut.** The official Composition docs list "Crossfading video or audio tracks" under *current limitations* — Transformer cannot crossfade at all. |
| `transition: "whip-pan"` | **Hard cut.** No whip-pan / motion-blur transition exists in Transformer. |
| `transition: "fade"` | **Hard cut.** No fade transition between sequence items exists in Transformer. |
| `transition: "cut"` / unknown | Hard cut (as requested / as-is). |
| `caption` (any `textStyle`) | Real: white bold text, bottom-centre, on a dark rounded scrim, drawn onto a full-frame transparent bitmap and overlaid via `OverlayEffect` + `BitmapOverlay.createStaticBitmapOverlay`. `textStyle` variants are not distinguished — every caption renders in this one style. |
| `music: { src }` | Real: mixed under the video via a looping audio-only sequence. If the music file cannot be opened, the export continues **video-only** and reports `musicIncluded: false` — it never fails for missing music. |
| `aspect: "W:H"` | Real: every shot gets `Presentation.createForAspectRatio(ratio, LAYOUT_SCALE_TO_FIT_WITH_CROP)` — full-bleed crop into the storyboard aspect, matching the preview. |

## Progress polling contract

Capacitor `PluginCall` has no push/progress channel, so there is no
progress event. While an export runs, JS polls:

```js
const { progress, state } = await KsriVideoExport.progress();
```

- `progress`: `0..1` (from `Transformer.getProgress(ProgressHolder)` —
  `PROGRESS_STATE_AVAILABLE` → `holder.progress / 100`).
- `state`: `"idle"` (nothing ever exported) | `"running"` | `"done"` |
  `"error"`. After an error, `progress()` also returns `error` with the
  plain failure message.
- Poll about every 500 ms and stop when `state` is `"done"` or `"error"`.
  A failed poll never rejects — progress is best-effort and a poll
  failure does not affect the running export.
- Only one export runs at a time: calling `export()` while one is
  `"running"` rejects with "An export is already running — wait for it
  to finish."

## Where the MP4 lands

- **Path:** `Documents/Ksri/<outputName>.mp4` on shared storage
  (returned as `path`; `uri` is the MediaStore content URI, or a
  `file://` URI on API 26–28).
- **No storage permission** is declared or needed: the file is published
  through MediaStore (`RELATIVE_PATH Documents/Ksri`, `IS_PENDING` while
  copying) on API 29+, and on API 26–28 it is written to the public
  Documents dir directly with a media-scanner notification.
- `outputName` is sanitised (anything outside `[A-Za-z0-9._-]` becomes
  `_`) and `.mp4` is appended if missing. Default:
  `Ksri-<storyboard id>.mp4`.

## "Send to chat" handoff (JS side, not native)

This plugin only exports the file. `www/video-editor.js` owns the rest:
on `export()` success it shows the finished video and offers
"Send to chat", which attaches the returned `uri`/`path` as a video
message in the current chat (the app's existing attachment path). The
native side knows nothing about chats.

## Input contract (for `www/video-editor.js`)

```js
await KsriVideoExport.export({
  storyboard: {
    id, title, aspect /* "9:16" | "16:9" | "1:1" */, mood,
    music: { name, src } | null,
    shots: [{
      id, mediaId, kind /* 'photo' | 'video' */, src,
      durationMs, move, transition, caption, textStyle,
      trimStartMs?, trimEndMs?
    }],
    totalMs
  },
  outputName: "Ksri-my-video.mp4"
});
// -> { fileName, path, uri, durationMs, musicIncluded, fileSizeBytes }
```

- `src` must be a `file://`, `content://` or `http(s)://` URI, an
  absolute file path, or a Capacitor `_capacitor_file_/` URI. A `data:`
  URI cannot be opened by Media3 — that shot is skipped.
- Every shot is **pre-validated before `Transformer.start`**: the
  file must exist and be non-empty, and a photo must decode (bounds
  check only — pixels are never decoded here). A bad shot is skipped
  with a plain reason instead of failing the whole export, and the
  success payload reports it as `skippedShots: [{ index, kind,
  reason }]` so the editor can say what was left out. If no shot
  survives, the export rejects with the specific reason for the
  first bad shot (e.g. "The photo could not be read — it may be
  damaged or in a format this phone cannot decode. Try a different
  photo."). No shots at all rejects with "Add at least one photo
  or clip first."
- The MIME type of every shot is set explicitly (extension map,
  ContentResolver type as a fallback for `content://` URIs) so a
  photo is never decoded with the wrong decoder — a PNG staged
  as `.jpg` used to fail in the asset loader exactly this way.
- Error messages are one plain sentence starting "Export failed: ",
  with the underlying cause appended (one level, no class names)
  when it adds information; a bare Media3 "Asset loader error"
  never goes out alone — it gets a plain clarification. The JS
  side never adds the prefix a second time.
- `durationMs` is required for photos (fallback 3000 ms if missing);
  for videos it is informational — the clip's own length (after trim)
  governs, and `totalMs` is echoed back as `durationMs` when present.

## Honest scope

Auto-edit of the user's own media, on-device, free — not cloud video
generation. The export is unproven until CI builds it and a real
storyboard is exported on the phone; Transformer behaviour (still-image
durations, mixed portrait/landscape inputs, encoder quirks) varies by
device, and every transition is a hard cut (see table above).

## Files

- `package.json` — `ksri-video-export` 1.0.0, MIT, `capacitor.android.src: android`
- `index.js` — `getPlugin()` → `window.Capacitor.registerPlugin('KsriVideoExport')`
- `android/build.gradle` — mirrors `plugins/ksri-keep-alive` (Kotlin
  2.2.20, compileSdk 35 fallback, minSdk 26, targetSdk 35, Java 21);
  declares its own `androidx.media3:media3-{transformer,common,effect}:1.11.1`
  because Capacitor's `implementation` deps are invisible at compile time
- `android/src/main/AndroidManifest.xml` — package only, no permissions
- `android/src/main/java/com/hadhvik/ksri/videoexport/KsriVideoExportPlugin.kt`
  — the plugin (`export`, `progress`); no `getActivity()` (see the class
  comment for why), nullable intents/URIs null-guarded throughout

## Video compressor (Clean up photos)

`compress({ id, maxShortSide, videoBitrate })` re-encodes one
MediaStore video (id from ksri-media-cleaner's `listBiggestVideos`)
with Transformer: `Presentation.createForShortSide(maxShortSide)`
only when the source short side is larger (never upscales, aspect
preserved), H.264/AAC, and the target video bitrate via
`DefaultEncoderFactory.setRequestedVideoEncoderSettings(
VideoEncoderSettings.setBitrate(...))` with encoder fallback on.
The storyboard `export()` above exposes no resolution cap or
bitrate, which is why this is a separate method with its own
state; export and compression never run at once.

Safety contract: the live MediaStore row is re-queried and
anything already in `Pictures/KsriDelete` is refused. Transformer
writes a cache temp file; the copy is verified before publishing
(exists, non-empty, decodes via `MediaMetadataRetriever`, duration
within max(1.5s, 2%) of the original). Any failure deletes only
the temp file and rejects with a plain message — the original is
never touched by this method. The verified copy is published as
`<base> (compressed).mp4` in the original's own folder when
Android allows it (direct file write with All-files access,
MediaStore `RELATIVE_PATH` insert without it), collisions
auto-renaming; if that folder refuses, it falls back to
`Movies/KsriCompressed`. The result reports the exact
`name`/`path`, sizes, `smaller`, and durations, so the UI can show
before/after honestly. Moving the original to
`Pictures/KsriDelete` is a separate explicit user tap handled by
ksri-media-cleaner. `compressProgress()` polls like `progress()`
(state `idle|running|done|error|cancelled`);
`cancelCompress()` cancels and settles the call as cancelled
(a watchdog covers encoders that swallow the cancel callback).
Requires Android 10+; refuses up front when free cache space is
below the estimated output size. HDR/10-bit and unusual audio
codecs may fail or tone-map depending on the device encoder —
reported as a plain per-video failure, original untouched.
