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
4. Settings → **"Keep Ksri running"** turns it off (the service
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

- **Swiping the app away destroys the WebView, so the page's
  Firestore listeners stop.** The service and its notification
  survive, and tapping the notification reopens the app (listening
  resumes) — but a call that arrives while the app is swiped away
  will NOT ring until the app is reopened. Receiving a call while
  the app is **fully closed** needs FCM push, which needs the Blaze
  plan. This plugin deliberately does not do that.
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
5. Settings → turn "Keep Ksri running" off — the notification
   must disappear; turn it back on — it must return.
6. Log out — the notification must disappear.
