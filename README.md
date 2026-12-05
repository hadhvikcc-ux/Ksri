# Ksri

**Ksri** is a WhatsApp-style messenger for Android, Windows and iOS — sign
in with your **Google account**, and chat over Cloud Firestore. And it goes
beyond WhatsApp with scheduled messages, an AI assistant, translation, polls,
chat lock, channels and more.

Built with [Capacitor 8](https://capacitorjs.com/): a native Android / iOS shell
that loads a standalone web app from `www/`. On Windows the same app runs in
an [Electron](https://www.electronjs.org/) window. Chats sync live over
Firestore and keep working offline (offline persistence); local data
(settings, notes, todos, events, reminders) lives on the device in
`localStorage` (key `ksri_v1`).

## Firebase — real accounts + real chats

Ksri signs in with **Google only** ("Continue with Google") and chats
over Cloud Firestore. Set it up once — follow
**[`docs/FIREBASE.md`](docs/FIREBASE.md)** (free tier, about 15 minutes
in the Firebase console, no coding):

1. Create a Firebase project called `Ksri`.
2. Enable **Google** sign-in (only Google — the app has no phone or
   email sign-in screens).
3. Create a Firestore database (production mode).
4. Paste `firestore.rules` into the console's Rules tab and publish.
5. Copy the web app config into `www/firebase-config.js`.
6. Rebuild / reinstall — the sign-in screen shows the Google button
   and your real chats load.

Chats sync live over Firestore, work offline and sync later, and only
chat participants can read a chat. If Firebase is not configured or
cannot be reached, the app shows a plain connection error with a Retry
button instead of fake chats — there is no demo mode.

- App ID: `com.hadhvik.ksri`
- App name: `Ksri`
- Web directory: `www/`

## Features

### WhatsApp core (all working)
- **Google sign-in** — "Continue with Google", no password (web popup,
  or the native Google account picker on Android). Then set up your
  profile once (name, bio, avatar colour, optional photo). Log out /
  switch account. A signed-in session stays signed in until you sign
  off.
- **Chats** — real chats from Firestore (DMs + groups), avatars, last
  message, time, unread badges, double-tick read receipts, online /
  typing indicators. Search chats, archive, mute, pin, delete, mark as
  read. Ksri AI and Notes to Self are local spaces that start empty.
- **Chat view** — send text, emoji picker, attach photos (stored as data
  URLs), voice notes (MediaRecorder, with playback), reply, react
  (❤️👍😂😮😢🙏), edit your own messages, delete for me / for everyone,
  forward, star, copy. Ticks go sent → delivered → read. Disappearing
  messages (24h / 7d / off) and a per-chat wallpaper.
- **Groups** — create a group (pick members, name), sender names, admin
  badge, add / remove members, group info.
- **Status** — post text/photo status (24 h expiry label), view others'
  status rings, reply to a status.
- **Calls** — voice/video call screen with timer, mute / speaker / end,
  call history, group call, simulated incoming call.
- **Settings** — profile, privacy (last seen, read receipts, profile
  photo), notifications, dark/light theme, font size, chat backup
  export/import (JSON).

### Beyond WhatsApp (all working)
1. **Google sign-in** (above).
2. **Scheduled messages** — schedule a message for a time, list + cancel;
   it auto-sends when the time arrives (checked on load and every 20 s).
3. **AI Smart Replies** — 3 suggested replies under the input, tap to send;
   plus a **Ksri AI** chat that answers questions with smart canned replies.
4. **Message translation** — long-press any message → Translate → Hindi,
   Telugu or Spanish (built-in dictionary, with an honest fallback note).
5. **Chat folders** — All / Unread / Personal / Work / Groups filter chips.
6. **Chat Lock** — lock a chat with a 4-digit PIN; locked chats hide in a
   separate section until unlocked.
7. **Polls** — create a poll in any chat/group, vote, live result bars.
8. **Notes to Self + Reminders** — personal notes chat, notes panel, and
   "Remind me about this" on any message.
9. **Custom themes & wallpapers** — dark/light theme, font size, 6 chat
   wallpapers per chat.
10. **Voice transcription** — a Transcribe button on voice notes shows a
    sample transcript (on-device).
11. **Broadcast lists + Channels** — create broadcast lists; follow
    channels, discover new ones, create your own.
12. **More** — starred-messages view, in-chat search, larger file sharing
    (photos as data URLs), disappearing messages.

## Try it in a browser

```bash
# just open www/index.html in any browser — no build step needed
# or serve it:
npx serve www
```

On first run, sign in with your Google account — the app shows the
Google button. Without Firebase configured or reachable, it shows a
connection error with a Retry button instead.

## Build the Android APK

The APK is built on **GitHub Actions**, not locally (no Java / Android SDK
needed on your machine). See [`docs/ANDROID.md`](docs/ANDROID.md).

```bash
npm install
npm test          # checks www files exist and key features are present
npm run android:sync   # after: npx cap add android (CI does this)
```

## Windows

Ksri runs on Windows as a desktop app (Electron, same offline `www/` app).
See [`docs/WINDOWS_IOS.md`](docs/WINDOWS_IOS.md).

```bash
npm install
npm run windows:dev    # open Ksri in a desktop window for testing
npm run windows:build  # build dist/Ksri-Setup-1.0.0.exe (NSIS installer)
```

The installer is built on GitHub Actions too (`.github/workflows/windows.yml`,
`windows-latest`): download the **`ksri-windows-installer`** artifact from
the latest Windows run. It is **unsigned**, so Windows SmartScreen may warn
on first run — click More info → Run anyway.

## iOS

Ksri runs on iOS via Capacitor (same offline `www/` app). See
[`docs/WINDOWS_IOS.md`](docs/WINDOWS_IOS.md) — **read the signing note first.**

```bash
npm install
npx cap add ios        # generates ios/ (CI does this; never committed)
npm run ios:sync       # npx cap sync ios
npx cap open ios       # opens the project in Xcode (Mac only)
```

The iOS workflow (`.github/workflows/ios.yml`, `macos-latest`) builds an
**unsigned** `.app` and uploads it as **`ksri-ios-app`** (a simulator build
you can run on a Mac, plus an unsigned device build). It is **not** a signed
`.ipa` — installing on a real iPhone needs Apple Developer signing (paid
account, certificate + provisioning profile), which is not set up here.
Open the generated project in Xcode with your own Apple ID to get a
signed, installable build, or use TestFlight when you are ready.

## Project layout

```
capacitor.config.json   App ID com.hadhvik.ksri, webDir www
package.json            Capacitor 8.6.3, Electron, scripts: test,
                        android:sync, ios:sync, windows:dev, windows:build
electron/
  main.js               Windows desktop entry point (loads www/index.html)
www/
  index.html            App shell (auth, tabs, chat view, overlays)
  styles.css            WhatsApp-green theme, light + dark
  app.js                All features, localStorage key ksri_v1; Google sign-in, chats, calls, settings
  firebase-config.js    Firebase project values (real ksri-8974b values)
  firebase.js           Real auth + Firestore (CDN SDK, no bundler)
firestore.rules         Firestore security rules (paste into Firebase console)
docs/FIREBASE.md        Real-mode setup guide (free Firebase project)
tests/                  Node tests: static pins + no-connection harness + real-mode harness
.github/workflows/
  ci.yml                Node 24, npm ci, npm test
  android.yml           JDK 21, v5 actions, builds the debug APK
  windows.yml           windows-latest, electron-builder --win, .exe installer
  ios.yml               macos-latest, xcodebuild, unsigned .app (see docs)
docs/ANDROID.md         How the Android build works
docs/WINDOWS_IOS.md     How the Windows + iOS builds work (incl. signing)
```

## Notes / limitations

- Sign-in is Google only — there is no phone or email sign-in. Existing
  accounts that signed in by phone or email can no longer sign back in
  through the app after signing out (their data stays under their UID
  in Firestore); a signed-in session is unaffected. See
  [`docs/FIREBASE.md`](docs/FIREBASE.md) for setup.
- AI answers, translations and voice transcripts run on this device
  with built-in data. Status and channels are local. Chats and calls
  are real (voice/video over WebRTC).
- Voice notes and photos are stored as data URLs in localStorage, so very
  large media can fill browser storage; export a backup regularly. In
  real chats, photos/voice notes must fit Firestore's ~1 MB per-message
  limit.
