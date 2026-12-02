# ksri-keep-alive — keep Ksri listening while backgrounded

Ksri's notifications are **local only**: they fire while the app
process is alive. Pressing home or switching apps backgrounds the
process, and Android may suspend or kill it — then calls and
messages stop arriving until the app is opened again. This local
Capacitor plugin starts a **foreground service** (`KeepAliveService`,
type `remoteMessaging`) that holds the process at foreground
priority, so the page's Firestore listeners, local notifications
and ringtone keep working while the app is backgrounded — without
FCM push and without the Blaze plan.

It also watches for incoming calls **itself**: a native Firestore
listener on the `calls` collection (the same query as the page:
addressed to me, still ringing) lives in the service process, so
it survives the WebView being destroyed when the app is swiped
away or closed. A call arriving then raises a **full-screen
incoming-call notification** that opens the app, and the page's
own listener takes the call over from there. The service never
does WebRTC itself. Still no server, no Blaze, no paid plan — the
same free Firebase (Spark) the app already uses.

## How it works, end to end

1. The user signs in (or reopens the app with a saved session).
   `enterApp()` calls `maybeStartKeepAlive()`, which starts the
   service when the setting is on (default **on**) and the plugin
   is present (installed app only).
2. The service shows a persistent notification — **"Ksri is
   running · Listening for calls and messages — tap to open"** —
   as Android requires for foreground services. Tapping it reopens
   the app.
3. While backgrounded, the page's Firestore listeners keep running
   in the live process: a new message or an incoming call raises
   the same local notification / ringtone as in the foreground.
4. While the app is **closed** (swiped away), the service's own
   native listener watches `calls` instead: a new ringing call
   raises a full-screen incoming-call notification (caller's name
   when their profile can be read, otherwise "Incoming Ksri
   call"). Tapping it opens the app and the page's listener takes
   over. No second notification fires while the app is already in
   the foreground — the page rings there.
5. After a **reboot**, `BootReceiver` restarts the service before
   the app is opened — but only if "Keep Ksri running" was left
   on (the plugin mirrors the setting into SharedPreferences,
   because the WebView does not exist at boot time). The app must
   have been opened once since install for the setting to be
   recorded.
6. Settings → **"Keep Ksri running"** turns it off (the service
   stops and its notification goes away) or back on. Logging out
   stops the service too — a signed-out account must not keep
   listening.

## Stopping (every path releases the service)

- the **Settings toggle** (`toggleKeepAlive` → `stopKeepAlive`),
- **logging out** (`logout` → `stopKeepAlive`),
- the **system killing the process** — the service restarts itself
  (`START_STICKY`) and the notification returns; the page starts
  it again on the next `enterApp()`.

## Manifest wiring

- The plugin's own `android/src/main/AndroidManifest.xml` declares
  `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_REMOTE_MESSAGING` and
  the service (`foregroundServiceType="remoteMessaging"`); the
  merger folds them into the app manifest. No workflow change is
  needed — the workflow already triggers on `plugins/**`.
- The plugin's `android/build.gradle` declares its own
  `androidx.core:core` dependency. Capacitor declares androidx.core
  as `implementation` (not `api`), so `NotificationCompat` is
  invisible to this module without it — the exact mistake that
  broke the screen-share build twice.

## Limits (honest — do not claim otherwise)

- **A force-stop kills the service and Android will NOT restart
  it until the app is opened again** (Settings › Apps › Ksri ›
  Force stop). No code can bypass that — it applies to every app.
- **Aggressive battery optimization can kill the service.**
  OnePlus especially: Settings › Battery › Battery optimization ›
  Ksri › Don't optimize, or calls may not wake the phone. The
  Settings row in the app says this too.
- **Swiping the app away destroys the WebView, so the page's
  Firestore listeners stop.** The service and its notification
  survive, and its native call listener is what rings a call that
  arrives while closed — tapping the call notification reopens
  the app and the page takes over. Message notifications while
  closed are NOT covered by the native listener (it watches calls
  only); a message arriving while closed shows when the app is
  reopened.
- The persistent notification is always visible while the service
  runs — that is Android's rule for foreground services, and the
  price of staying alive.
- The service keeps the process at foreground priority, so it uses
  more battery than a fully suspended app. Turning the setting off
  removes the cost (and the listening).
- The plugin is Android-only and inert on the web / preview (no
  Capacitor bridge there — the app behaves exactly as before).

## How to test on the phone

1. Install the APK with this build, sign in.
2. Press home — a **"Ksri is running"** notification must appear
   in the tray and stay there.
3. From chandu's phone, send a message and then call — the
   message notification and the incoming-call ring must arrive
   without opening Ksri.
4. Tap the "Ksri is running" notification — Ksri must open.
5. **Closed-app call (the new part):** swipe Ksri away from
   recents (do NOT force-stop it), wait a few seconds, then call
   from chandu's phone. The phone must ring with a full-screen
   incoming-call notification showing the caller's name; tapping
   it must open Ksri on the incoming-call prompt. Decline or let
   it ring out, then repeat — the second call must ring too (no
   one-shot dedupe bug).
6. **Reboot:** restart the phone without opening Ksri, then call
   from chandu's phone — it must still ring (the service
   restarts at boot). This needs "Keep Ksri running" left on and
   the app opened at least once since install.
7. Settings → turn "Keep Ksri running" off — the notification
   must disappear; turn it back on — it must return.
8. Log out — the notification must disappear.

Phone-test note: if the closed-app call does not ring, check
battery optimization first (Settings › Battery › Battery
optimization › Ksri › Don't optimize) — OnePlus kills the
service otherwise. A force-stop also stops it until the app is
opened again.
