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
does WebRTC itself. It watches messages the same way — a native
listener on the `chats` collection raises a **message
notification** (sender name + snippet) for a new message from
someone else while the app is closed — and it reports a call
that rang while backgrounded and ended unanswered as a **missed
call**. Still no server, no Blaze, no paid plan — the same free
Firebase (Spark) the app already uses.

## Location permissions live in this manifest too

Live location sharing uses the `@capacitor/geolocation` plugin,
but that plugin does **not** declare the location permissions
itself — its README says the app must. So this plugin's
`AndroidManifest.xml` declares `ACCESS_COARSE_LOCATION` and
`ACCESS_FINE_LOCATION`. Without them Ksri never appears in
Settings → Location at all, so the user cannot turn location on
for the app — that was the bug. The manifest merger carries them
into the app manifest at build time, exactly like the foreground
service declarations above, so no workflow change is needed.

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
   native listeners watch `calls` and `chats` instead: a new
   ringing call raises a full-screen incoming-call notification
   (caller's name when their profile can be read, otherwise
   "Incoming Ksri call"); a new message from someone else raises
   a message notification (sender name + snippet, one tray row
   per chat); a call that rang while backgrounded and then ended
   without being answered raises one "Missed call from \<name\>"
   notification. Tapping any of them opens the app and the page's
   listener takes over. No second notification fires while the app
   is already in the foreground — the page notifies there, and the
   native side skips. Answered and declined calls never produce a
   missed-call notification.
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
7. Settings → **Message / Call notifications** are separate
   switches, and the service honours them while closed too: the
   page mirrors both toggles into SharedPreferences
   (`syncNotifPrefsToNative` in www/app.js →
   `setNotifMessages` / `setNotifCalls` on the plugin), because
   the service cannot read the WebView's localStorage. Turning
   message notifications off silences closed-app message
   notifications; turning call notifications off silences both
   the closed-app incoming-call ring and missed-call
   notifications. The mirror also runs when the service starts,
   so a toggle flipped while the service was down still applies.
8. **Per-chat mute / tone / vibrate** are mirrored the same way:
   the page sends every real chat's
   `{ id, mutedUntil, tone, vibrate }` (`syncChatNotifPrefsToNative`
   → `setChatNotificationPrefs` on the plugin; `mutedUntil` is
   epoch ms, `0` = not muted, `-1` = muted always; tone is
   `default` / `chime` / `pop` / `silent`), the plugin persists
   the set as JSON in SharedPreferences, and the service honours
   it while closed: a muted chat raises **no** closed-app message
   notification (an expired mute notifies again; **calls still
   ring**), and each chat's messages post to the notification
   channel for its tone/vibrate choice. A channel's sound and
   vibration lock once it exists, so each combination has its own
   channel (`ksri-messages` for the original default/no-vibrate,
   otherwise `ksri-messages-<tone>-<vibrate|novibrate>`), created
   lazily only for combinations actually used. Chime/pop play two
   distinct built-in system notification sounds picked from the
   device's own list (no bundled audio files; the exact sounds
   vary by device/OEM, falling back to the default notification
   sound when the device offers nothing suitable); silent posts the tray row
   with no sound (and no heads-up peek). A chat with no mirrored
   pref keeps the original behaviour exactly.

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
  survive, and its native listeners are what notify for a call or
  message arriving while closed — tapping the notification
  reopens the app and the page takes over.
- **Per-chat mute/tone/vibrate apply while closed only after the
  page has mirrored them once** (`setChatNotificationPrefs` runs
  on every mute/tone change). A chat muted on a build from before
  this mirror existed notifies while closed until the app is
  opened once and the mirror runs. Channel settings the user
  changes in Android's per-app notification settings afterwards
  win over the tone/vibrate defaults, as with every channel.
- **No retro-notifications.** Every native listener treats its
  first snapshot as the baseline: a message or call that arrived
  while the service was down (force-stopped, battery-killed, not
  yet restarted after boot) never notifies later. A missed call
  is only reported if the service saw it ringing while
  backgrounded — a call that rings and ends between listener
  snapshots, or entirely while the service is down, leaves no
  missed-call notification (the in-app Calls list still logs it
  as Missed when the app is next opened and the page sees it).
- **Best-effort, like the rest of the service.** A message
  notification needs the service alive and listening; if Android
  kills the process and the service has not restarted yet, that
  message waits silently until the app is reopened — same as a
  call would. This is not FCM push: there is no server waking
  the phone, only the foreground service holding the process.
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
6. **Closed-app message:** swipe Ksri away, then send a message
   from chandu's phone. A message notification (chandu's name +
   the text) must appear in the tray; tapping it must open Ksri.
   Your own messages never notify, and a message sent while the
   app is open must not double-notify.
7. **Missed call:** swipe Ksri away, call from chandu's phone,
   let it ring out without answering. One "Missed call from
   \<name\>" notification must appear after the ringing stops.
   Answering the call, or declining it, must produce no missed
   notification.
8. **Toggles:** Settings → turn "Message notifications" off, swipe
   the app away, send a message from chandu's phone — nothing
   must appear. Turn it back on and repeat — the notification
   must appear. Same for "Call notifications" with a call (no
   ring, no missed-call notification while off).
8b. **Per-chat mute/tone:** mute chandu's chat (Always), swipe the
   app away, send a message from chandu's phone — nothing must
   appear; a call from chandu must still ring. Unmute, set the
   chat tone to Chime with vibrate on, swipe away, send a message
   — the chime must play and the phone vibrate. Set tone to
   Silent — the tray row must appear with no sound.
9. **Reboot:** restart the phone without opening Ksri, then call
   from chandu's phone — it must still ring (the service
   restarts at boot). This needs "Keep Ksri running" left on and
   the app opened at least once since install.
10. Settings → turn "Keep Ksri running" off — the notification
   must disappear; turn it back on — it must return.
11. Log out — the notification must disappear.

Phone-test note: if the closed-app call does not ring, check
battery optimization first (Settings › Battery › Battery
optimization › Ksri › Don't optimize) — OnePlus kills the
service otherwise. A force-stop also stops it until the app is
opened again.
