# ksri-screen-share — real screen capture for the installed Android app

The Android WebView has no `getDisplayMedia`, so the page cannot
capture the screen itself. This local Capacitor plugin does it
natively (MediaProjection) and pushes JPEG frames to the page, which
paints them onto a canvas and turns them into a video track for the
existing `replaceTrack` call path (`www/app.js`:
`startNativeScreenCapture`).

## How it works, end to end

1. The user taps 🖥️ Share in a live 1:1 video call.
   `getShareSupport()` now reports `supported: true` on the installed
   app when this plugin is present, so the call is not blocked by
   the old "WebView cannot capture" message.
2. `startCapture({ maxWidth: 640, quality: 60, fps: 12 })` raises
   the **system MediaProjection consent dialog** ("Start recording
   or casting with Ksri?"). If the user declines, the promise
   rejects with "Screen capture was cancelled." and nothing starts.
3. On consent, the plugin starts `ScreenShareService` as a
   **foreground service of type mediaProjection — before**
   `getMediaProjection()` is called (Android 14+ throws otherwise).
4. The service creates a `VirtualDisplay` backed by an `ImageReader`
   at the phone's aspect ratio downscaled to 640px wide, and pushes
   JPEG frames (~12 fps) to the plugin, which forwards them as
   `screenFrame` events (base64).
5. The page paints each frame onto an offscreen canvas and calls
   `requestFrame()` on `canvas.captureStream(0)`, so the track
   carries exactly one frame per JPEG. That track replaces the
   camera track on the peer connection — the other side sees the
   screen, on the same connection, with no re-negotiation.
6. A persistent notification ("Ksri is sharing your screen", tap
   to return to the call) is shown while sharing, as Android
   requires for foreground services.

## Stopping (every path releases the native capture)

The canvas track's `stop()` is wrapped: stopping the track stops
the plugin (`stopCapture()`), which stops the service, the
MediaProjection and the frame loop. That covers:

- the **Stop sharing** button (`stopRealScreenShare` / the demo
  path's `stopScreenShare` — both stop the screen tracks),
- **ending the call** (`endRealCall` stops `call.screenStream`
  tracks; the other side hanging up ends the call the same way),
- the **projection being revoked** from the system UI
  (`MediaProjection.Callback.onStop` → service stops → the plugin
  fires `captureStopped`, and the page stops its canvas track),
- the **app being swiped away** (`onTaskRemoved`) or the **WebView
  being destroyed** (`handleOnDestroy`).

The capture deliberately keeps running while the app is
backgrounded: sharing means leaving Ksri to show another app or
the home screen, and the foreground service is what keeps the
projection alive while backgrounded. Frames pause while the WebView
is suspended and resume on return (the reader uses
`acquireLatestImage`, so no stale queue builds up).

## Manifest wiring

- The plugin's own `android/src/main/AndroidManifest.xml` declares
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_MEDIA_PROJECTION` and
  the service (`foregroundServiceType="mediaProjection"`); the
  merger folds them into the app manifest.
- `.github/workflows/android.yml` also injects the two permissions
  into the generated app manifest (same pattern as CAMERA /
  RECORD_AUDIO) as belt-and-braces. The user must paste the updated
  workflow file on GitHub (the assistant cannot push workflow files).

## Limits (honest)

- ~12 fps at 640px wide — smooth enough to follow a screen, not
  full-motion video. That is the JorKonvo design this follows
  (measured 13–15 fps at phone resolution there).
- 1:1 video calls only. Group calls have no Share button today,
  so the mesh path is not wired to this plugin.
- The plugin is Android-only and inert on the web / preview (no
  Capacitor bridge there — the app behaves exactly as before).
- No Android SDK is available in this environment, so the Kotlin
  was validated by structure (plugin-class discovery regex, API
  signatures read from the Capacitor 8 sources in node_modules)
  and by the JS-side harnesses — **the CI build compiling it and a
  real phone showing the consent dialog + live frames still need a
  real test.**
