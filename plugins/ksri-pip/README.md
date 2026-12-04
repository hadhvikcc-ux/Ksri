# ksri-pip — picture-in-picture for Ksri video calls

Floats a video call over the home screen or another app on Android 8
(API 26) or later, through the native `enterPictureInPictureMode`.

## How the user gets there

1. During a call, tap the **Float** button (top-right of the call
   screen). The call shrinks into the small in-app floating window
   (`#call-float`, top-right) and keeps going while the user browses
   Ksri.
2. On the floated call, tap the **pop-out** button (the PiP icon in
   the float's header). The whole activity shrinks to a system
   picture-in-picture window; the WebView keeps running, so the call
   and its media keep going over whatever app the user opens next.
   The page adds a `body.pip` class, which hides the dock, the
   header, the float button and the local preview card, so only the
   remote video fills the PiP window.
3. Tapping the PiP window's system expand control brings the full
   app back. The page polls `isInPip()` once a second while in PiP
   and removes `body.pip` when it sees PiP end (Capacitor has no PiP
   lifecycle hook, so polling is the only way).

## Why two steps

The Float button goes to the in-app float first on purpose: the
user asked for a floating window both "inside the app" and "over
other apps", and a single button cannot do both. PiP is the step
for other apps; the in-app float is the step for browsing Ksri.

There is no auto-enter on Home: `android:autoEnterPictureInPicture`
would float the whole app on every Home press, even outside a call.

## JS API (www/app.js)

- `getPipPlugin()` / `pipAvailable()` — plugin presence (never
  user-agent sniffing); `maybeCheckPipSupport()` probes
  `isSupported()` at `enterApp()` and shows the pop-out button
  once it answers.
- `enterPipFromFloat()` — enters PiP; on failure it toasts plainly
  and stays in the in-app float.
- `startPipPoll()` / `stopPipPoll()` / `exitPipMode()` — the
  once-a-second exit watch, stopped when the call ends or the user
  signs out.

## Native side

- `KsriPipPlugin.kt` — `isSupported()` (API 26+), `isInPip()`,
  `enterPip()` (16:9 params). It reaches the Activity through a
  safe cast of the plugin's `Context` — `Plugin.getActivity()` is
  deliberately not used, because it returns `BridgeActivity`, whose
  `AppCompatActivity` supertype chain is not on this module's
  compile classpath (the same reason the screen-share plugin
  avoids it).
- `AndroidManifest.xml` — merges `android:supportsPictureInPicture`
  onto the app's `MainActivity`. No workflow change is needed.
  The Capacitor template already declares the `configChanges` PiP
  needs (`screenSize`, `smallestScreenSize`, `screenLayout`,
  `orientation`).

## Honest limits

- PiP is unproven until the user taps the pop-out button on a real
  call on the phone (a full local `assembleDebug` is not possible
  in this sandbox; CI is the end-to-end proof, and the Kotlin
  compile is proven with kotlinc).
- Closing the PiP window with its system X button finishes the
  activity, which ends the call — standard Android PiP behaviour.
- Pressing Home without entering PiP backgrounds the app as before;
  PiP is the only way a call survives over other apps.
- Voice calls can also pop out (the PiP window shows the avatar
  and name), and demo calls pop out the demo screen.
