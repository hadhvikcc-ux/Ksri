# Ksri — Screen sharing: what works, what does not, and why

## Short version

- **Desktop browser (and the web preview, where the browser allows
  it): real screen sharing works** in a live 1:1 video call. Tap 🖥️
  Share in the call — the other phone sees your screen; tap again
  (or stop from the browser bar) and your camera comes back.
- **Installed Android app: real screen sharing is NOT possible yet.**
  The Android WebView cannot capture the screen at all — this is a
  platform limit, not a Ksri bug. The app detects this **before** a
  call starts and says so in one plain sentence, offering the demo
  preview instead of failing mid-call.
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

## Follow-up: real sharing on Android (not built yet)

The proven design (used by JorKonvo, verified live on a physical
phone in Sep 2026) is a **custom Capacitor plugin** in the repo:

- Native side (Java/Kotlin): a plugin that raises the system
  MediaProjection consent dialog, starts a mediaProjection-typed
  foreground service **before** `getMediaProjection()` (required on
  Android 14+), renders the capture into a `VirtualDisplay` →
  `ImageReader`, and pushes downscaled JPEG frames to the page.
- JS side: a `getDisplayMedia` replacement that paints the frames
  onto an offscreen canvas and returns
  `canvas.captureStream(0)`'s track — which then goes through the
  same `replaceTrack` path as the web flow. Measured there: ~13–15
  fps at phone resolution, all stop paths working.
- Manifest (injected by CI like the mic/camera permissions):
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PROJECTION`,
  and the foreground-service declaration.

Why it is not in this pass: it is ~400 lines of native code plus
manifest/service wiring that **cannot be verified here** (no Android
SDK/device in this environment), and an uncompilable native plugin
would break the Android CI build for everyone. It is a real,
well-understood follow-up — not a fake — and the JS seam is ready:
any future `getDisplayMedia` replacement only needs to return a
`MediaStream` with a video track, and the existing `startRealScreenShare`
consumes it unchanged.
