# Ksri — Screen sharing: what works, what does not, and why

## Short version

- **Desktop browser (and the web preview, where the browser allows
  it): real screen sharing works** in a live 1:1 video call. Tap 🖥️
  Share in the call — the other phone sees your screen; tap again
  (or stop from the browser bar) and your camera comes back.
- **Installed Android app: real screen sharing is built** via the
  local `KsriScreenShare` Capacitor plugin (MediaProjection) — see
  "Follow-up" below. It still needs a real phone test: the CI build
  compiling the Kotlin and live frames reaching the other side are
  not proven yet.
- **Demo share (everywhere):** a simulated shared-screen tile on
  this phone only, so the flow can be tried. It never sends the
  screen to the other side, and the app says so.

## Why Android cannot share (verified, not assumed)

`navigator.mediaDevices.getDisplayMedia()` is the web API for screen
capture. MDN's browser-compatibility data lists it as **"No support"
on WebView Android** — from Chrome Android 72 to 88 the function was
exposed but always failed with `NotAllowedError`, and it is absent
from the WebView entirely in current versions. Screen capture on
Android is an OS-level capability: an installed app captures the
screen through Android's **MediaProjection API** (system consent
dialog + a mediaProjection-typed foreground service), never through
the WebView. There is **no maintained npm Capacitor plugin** that
does this and feeds a live video track into a WebRTC call (searched
2026-11-28: `@capawesome/capacitor-screen-recorder` and similar
packages only record to a file; they cannot supply a live track).

## What is implemented (this repo)

**Web / desktop — real sharing in a live 1:1 video call**
(`www/app.js`: `startRealScreenShare` / `stopRealScreenShare` /
`toggleRealCallScreenShare`):

1. In a real video call, the call screen has a 🖥️ Share button.
2. Tapping it calls `getDisplayMedia({ video: true })`.
3. The screen track **replaces the camera track** on the peer
   connection's video sender (`sender.replaceTrack(screenTrack)`) —
   same connection, no re-negotiation, so the other phone sees the
   screen instead of the camera.
4. Stopping (button, or the browser's own sharing bar) calls
   `replaceTrack(cameraTrack)` again — the camera comes back.
5. Ending the call stops the screen tracks too, so the browser
   stops showing "sharing" after the call.
6. "Video call + share screen" from the Calls tab / chat header
   starts a real video call and begins sharing once it connects.
   A cancelled picker only toasts — the call continues as a normal
   video call.

Voice calls have no video sender to replace, so Share there says
plainly: "Start a video call to share your screen."

**Android / unsupported WebView — detected before the call**

`getShareSupport()` checks for `getDisplayMedia` up front. The
"Share screen" entry points (Calls tab, chat header, "Video call +
share screen") check it **before starting any call**. When it is
missing, the app shows one short plain sentence — on the installed
app: *"Real screen sharing is not available in this app on Android —
the Android WebView cannot capture the screen."* — with two buttons:
**Try demo share** (starts a simulated call with the fake tile) and
**Cancel**. The old behaviour (start a call, then fail mid-call with
a long technical error) is gone; `startCall` also guards
`opts.share` the same way as belt-and-braces.

## Follow-up: real sharing on Android — BUILT (needs a phone test)

The custom Capacitor plugin is built (this repo,
`plugins/ksri-screen-share/`; JS seam in `www/app.js`:
`getShareSupport` / `getScreenCaptureStream` /
`startNativeScreenCapture`):

- Native side (Kotlin): `KsriScreenSharePlugin` raises the system
  MediaProjection consent dialog, then starts
  `ScreenShareService` — a mediaProjection-typed foreground service
  — **before** `getMediaProjection()` (required on Android 14+).
  The service renders the capture into a `VirtualDisplay` →
  `ImageReader` and pushes downscaled JPEG frames (~12 fps, 640px
  wide) to the page as `screenFrame` events.
- JS side: the frames are painted onto an offscreen canvas and
  `canvas.captureStream(0)`'s track goes through the same
  `replaceTrack` path as the web flow (one frame per JPEG via
  `requestFrame()`). `getShareSupport()` reports `supported: true`
  on the installed app when the plugin is present, so Share is no
  longer blocked by the old "WebView cannot capture" message.
- Stopping the canvas track (Stop button, call end, hang-up)
  releases the native capture: plugin `stopCapture()` → service
  stops → MediaProjection released. A revoked projection fires
  `captureStopped` and the page stops its track. The capture keeps
  running while the app is backgrounded — that is the point of
  sharing (leave Ksri to show another app); the foreground service
  keeps it alive, and swiping the app away stops it.
- Manifest: the plugin's own `AndroidManifest.xml` declares
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PROJECTION` and
  the service; `.github/workflows/android.yml` also injects the two
  permissions (same pattern as CAMERA / RECORD_AUDIO) and triggers
  on `plugins/**`. **The updated android.yml must be pasted on
  GitHub by hand** — the assistant cannot push workflow files.
- 1:1 video calls only. Group calls have no Share button today,
  so the mesh path is not wired to this plugin.
- **Not yet proven on a phone:** no Android SDK exists in this
  environment, so the Kotlin was validated by structure (the CLI's
  plugin-class discovery regex, API signatures read from the
  Capacitor 8 sources) and by the JS-side harnesses. The CI build
  compiling it, the consent dialog appearing, and live frames
  reaching the other side still need a real phone test — do not
  claim screen sharing works on the phone until then.
