# Ksri — Real mode with Firebase (free tier)

Ksri signs in with **Google only** ("Continue with Google") and chats
over Cloud Firestore — real accounts and real chats that reach another
phone live. There is no demo mode: if Firebase is not configured or
cannot be reached, the app shows a plain connection error with a Retry
button instead of fake chats.

You do this **once**, in the Firebase console (a website — no coding).
After that, anyone who installs the app signs in for real.

**Cost: free.** Everything below fits in Firebase's free (Spark) tier
for normal personal use.

---

## Step 1 — Create the Firebase project

1. Go to [console.firebase.google.com](https://console.firebase.google.com)
   and sign in with your Google account.
2. Click **Add project** (or **Create a project**).
3. Project name: `Ksri`. Click Continue.
4. Google Analytics: **leave it OFF** (not needed) → Create project →
   wait → Continue.

## Step 2 — Turn on sign-in methods

1. In the left menu: **Build → Authentication** → **Get started**.
2. Go to the **Sign-in method** tab and enable **Google** → Enable →
   Save. ("Continue with Google" — Gmail sign-in with no password.
   See "Sign in with Google" below for the extra Android setup:
   registering the app + SHA-1 + google-services.json.) Sign-in is
   Google only — do **not** enable Phone, Email/Password or Email
   link: the app has no phone or email sign-in screens. (Existing
   accounts that signed in by phone or email can no longer sign back
   in through the app after signing out; their data stays under their
   UID in Firestore.)
3. Still in Authentication → **Settings → Authorized domains**: leave
   the defaults. If you later use a custom web domain for Ksri, add it
   here.

## Step 3 — Create the Firestore database

1. Left menu: **Build → Firestore Database** → **Create database**.
2. Location: pick the closest one (e.g. `asia-south1` for India).
3. Security rules: choose **Start in production mode** → Create.
   (The app's own rules in `firestore.rules` replace these in Step 4.)
4. Wait for the database to be created.

## Step 4 — Paste the security rules

1. In Firestore Database, open the **Rules** tab.
2. Delete everything in the editor and paste the entire contents of
   the file **`firestore.rules`** from this repo.
3. Click **Publish**.
4. **File attachments need a second rules file — but only on the
   Blaze plan.** Firebase Storage is NOT available on the free Spark
   plan: on Spark, Build → Storage shows only "upgrade your project's
   pricing plan" and there is no Rules tab at all (verified in the
   console 2026-11-29). If you upgrade the project to Blaze
   (pay-as-you-go), open **Build → Storage** (create the default
   bucket first if it asks — it uses the project's `storageBucket`
   from `www/firebase-config.js`), open the **Rules** tab, and paste
   the entire contents of **`storage.rules`** from this repo →
   **Publish**. Until this is published, sending a file bigger than
   ~900 KB fails with one plain sentence ("file storage is not set
   up yet") — small files still send inline, inside the message.

What the rules do, in plain words: anyone signed in can see user
profiles (so you can find people), but a chat can only be read by the
people in it, and nobody can add themselves to someone else's chat.
One gotcha the app already handles: a chat that does not exist yet has
no participants, so reading it to check whether it exists is denied
("Missing or insufficient permissions") — `ensureDM` treats that denial
as "does not exist" and creates the chat instead of showing an error.

## Step 5 — Copy the web app config into Ksri

1. Left menu (gear icon) → **Project settings**.
2. Scroll to **Your apps** → click the **`</>` (Web)** icon.
3. App nickname: `Ksri Web` → **Register app**. (Do **not** tick
   "Also set up Firebase Hosting".)
4. Firebase shows you a `firebaseConfig` object. Copy the values.
5. In this repo, open **`www/firebase-config.js`** and replace the
   six `PASTE_YOUR_…` values with your real ones (same keys, just the
   values). Save the file.
6. The app now detects the real config automatically — the sign-in
   screen shows the Google button. If the config is wrong or Firebase
   cannot be reached, the app shows a connection error instead of
   signing in.

> **Is the apiKey a secret?** No. A Firebase *web* apiKey is a public
> client identifier — it is safe to ship in the app. Your data is
> protected by the security rules (Step 4) and by Firebase Auth, not by
> hiding the apiKey. Never paste a *service account* / private key
> anywhere in this app.

## Step 6 — Rebuild and install

The config is part of the app files, so rebuild after Step 5:

- **Android:** push the updated files to GitHub (or wait for the next
  push) — Actions builds a new APK (`ksri-debug-apk`). Install it on
  the phone. (Same workflow as before; `www/firebase-config.js` is a
  normal app file, not a workflow file.)
- **Windows:** the Windows workflow builds a new `.exe` installer.
- **Browser test:** just open `www/index.html` — real mode works in a
  browser too (internet required).

## Step 7 — Test with two phones

1. **Phone A:** open Ksri, tap **Continue with Google**, pick your
   Google account, set your name, and you are in.
   **Signing in again later:** if you already have a Ksri profile,
   you go straight into your chats — profile setup is only the very
   first time.
2. **Phone B:** do the same with a *different* Google account.
   **Important:** each phone needs its own account — two phones
   signed in as the same account cannot message each other.
3. **Phone A → New chat →** search for Phone B's name or email →
   tap the person → send "Hello from A".
4. **Phone B** should see the chat appear and the message arrive live,
   with a double tick on Phone A once it is read. Reply from B — it
   appears on A.
5. **Group test:** Phone A → New group → pick Phone B → send a
   message; B sees it in the group.

If anything fails, the app shows one plain sentence on the screen
(for example "Couldn't reach Ksri — check your connection and try
again"). Note the exact wording — it tells you what to fix.

---

## Free-tier limits (Spark plan, as of late 2026)

- **Firestore:** 1 GiB stored, 50,000 reads/day, 20,000 writes/day,
  20,000 deletes/day free — far more than a few friends chatting.
- **Authentication:** Google sign-in is free and unlimited on the
  free tier.
- If you outgrow the free tier, Firebase will tell you in the console
  — nothing silently breaks, and you can upgrade (Blaze, pay-as-you-go)
  when you choose to.

## Honest caveats

- **Sessions stay signed in until you sign off.** The app sets
  Firebase local persistence explicitly and waits for Auth to
  restore the saved session at boot (a "Signing you in…" screen)
  before deciding which screen to show — so a returning user is
  never flashed the sign-in screen and never looks logged out.
  Nothing in the app signs you out except the Log out button.
- **Login errors are one plain sentence.** A failed Google sign-in
  shows e.g. "Google sign-in was closed before it finished. Try
  again." — never a raw code like `auth/popup-closed-by-user` and
  never a technical SDK message. Error toasts wrap to fit the screen
  and stay visible for 6 seconds.
- **Mic / camera permissions (installed app).** Calls, voice notes
  and video need the Android permissions `CAMERA`, `RECORD_AUDIO`
  and `MODIFY_AUDIO_SETTINGS`, which the CI build injects into
  `AndroidManifest.xml` (see `.github/workflows/android.yml`). If a
  permission is denied, the app tells you exactly which setting to
  open (Android Settings → Apps → Ksri → Permissions) instead of
  failing silently. If you installed an older APK, install the
  newest build — it declares the permissions.
- **Real 1:1 calls (voice/video).** Calls between two signed-in
  phones are real WebRTC: Firestore only carries the invite
  (offer/answer) and ICE candidates in the `calls` collection (see
  `firestore.rules`); the audio/video is peer-to-peer via public
  STUN servers, so both phones need internet. Group calls are real
  too (mesh WebRTC — one connection per pair). Calls need the
  mic/camera permissions above.
- **Photos / voice notes in real chats** are stored inside the
  message (Firestore limit ~1 MB per message). Photos are now
  compressed on the phone first (downscaled to 1280px, JPEG quality
  stepped down) so most photos fit; if one still does not fit, the
  app says so plainly instead of failing silently. Bigger files go
  through Firebase Storage — see "File attachments" below.
- **Saving a photo someone sent:** tap a photo (or long-press →
  Save photo). On the installed app it is written to the cache and
  the system share sheet opens — pick Photos or Files to save it to
  the gallery. On the web it downloads directly. Other attachments
  (videos, PDF, documents, ZIP) save straight to Documents/Ksri on
  the phone — see "File attachments" below.
- **Status, Channels, Ksri AI, translations and voice transcripts**
  are local — AI replies, translations and voice transcripts run on
  this device; status and channels are local. Only accounts, chats
  and calls are real.
- **Notifications:** there is no push-notification server yet, so a
  message on a phone that is not open in the app will not buzz. In-app
  reminders and the 1-day-before planner reminders still work.
- **Deleting the app / clearing data** signs you out locally; your
  account and chats stay in Firebase and come back when you sign in
  again on any device.

## Sign in with Google ("Continue with Google", no password)

The sign-in screen has a **"Continue with Google"** button. It signs
you in with your Gmail account — the Google account picker appears,
you pick the account, and you are in. No password is typed, and a new
Google user is asked for a display name once (prefilled from the
Google account); a returning Google user goes straight into chats.

How it works under the hood:

- **Web / preview:** a Firebase popup (`signInWithPopup`). The page's
  domain must be on **Authentication → Settings → Authorized
  domains** — the preview's hosted domain is NOT on that list, so
  Google sign-in from the preview fails with a plain "this web
  address is not allowed" message until the domain is added there.
- **Installed Android app:** popups cannot complete from a `file://`
  page, so the app uses the **native** Google account picker
  (`@capacitor-firebase/authentication` v8.6.0, Capacitor 8) and
  bridges the returned ID token into the JS SDK with
  `signInWithCredential`. The rest of the app (session, chats, calls)
  then works exactly as for any other sign-in.

**One-time console setup for Android** (do this once; the web popup
needs nothing beyond enabling Google above):

1. **Register the Android app.** Firebase console → gear icon →
   Project settings → Your apps → **Add app → Android**. Package
   name: **`com.hadhvik.ksri`**. App nickname: `Ksri Android` →
   Register app.
2. **Add the SHA-1 fingerprint.** On the same page, under "SHA
   certificate fingerprints", click **Add fingerprint** and paste:
   **`12:B6:52:C3:1B:05:EC:24:8B:AF:57:4D:1E:5A:3F:68:B5:FB:3E:18`**
   (SHA-256, if asked: `D9:69:EF:55:81:C9:00:A0:4D:89:39:B4:81:6F:7E:2C:F7:FF:27:57:EA:A6:87:5C:25:39:DA:0B:85:03:1C:A4`).
   This is the fingerprint of the **fixed debug keystore**
   `android-debug.keystore` at the repo root — every CI debug APK is
   signed with it, so the fingerprint never changes (the old CI
   builds used a fresh runner keystore each time, whose SHA-1 changed
   on every build — Google sign-in would have failed on the next
   build). The keystore is debug-only; its password is `ksri-debug`
   (documented here and in the CI workflow). Never use it for a
   release build, and never commit a release keystore.
3. **Download `google-services.json`.** Still on that page, download
   the file and put it at **`config/google-services.json`** in the
   repo (see `config/README.md`), then push it. The Android CI
   workflow copies it into `android/app/` before building. **Until
   this file is in the repo, the APK still builds, but the native
   Google button fails on the phone** (CI prints a warning).
4. **Replace `.github/workflows/android.yml`** with the latest version
   from the repo (it now injects the Google plugin config
   `rgcfaIncludeGoogle`, copies `google-services.json`, and signs the
   debug APK with the fixed keystore). Then push — the next Android
   build includes Google sign-in.

If Firebase has not initialised (no internet, or a placeholder
config), the Google button says so plainly — "Couldn't reach Ksri —
check your connection and try again." — instead of failing silently.
There is no demo account.

## File attachments (photos, videos, PDF, Word, Excel, ZIP…)

Tap 📎 in a chat to attach any file. How each file travels:

- **Photos** are compressed first (downscaled to 1280px, JPEG
  quality stepped down) and sent inside the message, as before.
- **Small files** (the message stays under the Firestore ~1 MB
  limit — about 650 KB of raw file) also travel inside the message
  as a data URL, and play/show straight in the chat. Small videos
  play with a video player.
- **Bigger files (up to 500 MB)** in a 1:1 chat are sent **direct
  phone-to-phone** — see "Direct (P2P) file transfer" below. No
  server storage, no paid plan; both phones must be online.
  (The Firebase Storage upload path still exists in the code —
  resumable upload with a live progress bar, files at
  `chat-files/{chatId}/{messageId}/{filename}` — but the UI no
  longer routes big files to it. It stays dormant for a possible
  future Blaze decision, when it would give offline delivery.
  **It needs the Blaze plan:** Firebase Storage is not available
  on the free Spark plan, so turning it on would need the two
  console steps below, done by you (the project owner) — nobody
  else can do them for you:
  1. **Billing → upgrade `ksri-8974b` to Blaze** (pay-as-you-go,
     card on file).
  2. **Build → Storage** — create the default bucket if it asks —
     then the **Rules** tab → paste the entire contents of
     `storage.rules` from this repo → **Publish**.
  Cost is roughly **$0.026 per GB stored per month** and **$0.12 per
  GB downloaded**, with Firebase's free allowances still applying
  first — a few large videos a month costs a few rupees. The Storage
  path stays dormant until the upgrade and the rules publish are
  both done; big files do not need it — they go direct (see below).
**Auto-save on the phone (installed app):** every photo, video or
file you *receive* in a real chat is quietly saved into the
**Documents/Ksri** folder, so it shows up in the phone's Files app
under Documents → Ksri. Each file is saved once (tracked by message
id) — reopening the chat never saves it twice, and there is no toast
per file, just a small "✓ Saved" mark on the message and at most one
short toast per chat ("Saved 3 attachments to the Ksri folder").
Turn it off in **Settings → Auto-save attachments** (manual 💾 Save
on any file always stays). If Android refuses the direct save to
Documents, the file is saved to the app's private cache instead, and
the manual Save button still works. On the web there is no silent
auto-save — browsers forbid silent downloads — so use the 💾 Save
button on the file. Direct-transfer files are saved the same way on
receipt (Documents/Ksri, deduped by message id).

**Storage rules (must be published):** the rules in
`storage.rules` allow only signed-in users, cap each file at 500 MB,
and allow only images, videos, audio, PDF, Word, Excel, PowerPoint,
plain text and ZIP (including RAR and 7z archives). Publish them as in Step 4 above.

## Direct (P2P) file transfer — no paid plan

Big files (over ~675 KB, up to **500 MB**) in a **1:1 real chat**
travel **directly phone-to-phone over a WebRTC data channel** — the
same peer connection as a call, but carrying file bytes instead of
voice/video. **No server storage, no Blaze plan, no cost.** The file
is sent in 16 KB chunks with a live progress bar on both phones; the
receiver's copy is saved to **Documents/Ksri** when it arrives, and
the file plays in the chat from the received copy.

**Groups fan out:** a big file in a real group chat starts one
direct transfer per **online** member (same engine per member) and
writes **one message** for the whole send, with a per-member
progress bubble ("Sending to 2 of 4…" plus the overall %). A member
who is offline is skipped with a plain toast naming them ("Reenuu
is offline — they'll miss this file"); a member who declines just
doesn't get it and the others are unaffected.

Honest limits — these are by design, not bugs:

- **Both phones must be online at the same time.** A file has
  nowhere to wait for an offline peer: if the other person is
  offline, the app says so plainly ("…is offline — direct transfer
  needs them online") instead of pretending to send. The receiver
  gets an Accept / Decline prompt; no answer in 60 seconds expires
  the transfer.
- **No offline delivery.** Unlike Storage, there is no "send now,
  they download later". If you need that, the Blaze Storage path
  (above) is the way — its code stays in the app, dormant, for a
  future decision.
- **If the connection needs the Metered relay**, the relayed bytes
  count toward Metered's free 500 MB/month (direct phone-to-phone
  uses none). A relayed transfer of a very large file can eat that
  allowance — the call-connection test (Settings → Test call
  connection) shows whether the direct path works.
- **A transfer that breaks mid-way resumes, it does not restart:**
  the receiver keeps the bytes it already has for this session, and
  a re-send of the same file to the same peer picks up from there
  (the receiver reports how far it got on the transfer doc, and the
  sender seeks to that byte). Restarting the app loses the partial,
  so a re-send after a restart starts from the beginning.

**Rules:** the `transfers` branch of `firestore.rules` (same shape
as the `calls` branch — only the two parties can read or update a
transfer) must be published with the rest of that file (Step 4)
before transfers work.

## Screen sharing

Real screen sharing works in a **desktop browser** (getDisplayMedia)
inside a live 1:1 video call: tap 🖥️ Share in the call and the other
phone sees your screen; stopping restores your camera. See
`docs/SCREEN_SHARING.md` for the full status, including why the
installed Android app cannot share for real yet (Android WebView has
no screen capture) and what the app does instead (a short plain
message before the call starts, plus a preview share).

## Files involved

| File | What it is |
| --- | --- |
| `www/firebase-config.js` | Your Firebase project values (placeholder until Step 5). |
| `www/firebase.js` | Real auth + Firestore code (CDN SDK v13.4.0, no bundler). |
| `firestore.rules` | Security rules — paste into the console (Step 4). |
| `storage.rules` | Storage rules for file attachments — paste into Storage → Rules (Step 4). |
| `www/app.js` | The app — Google sign-in, chats, calls, settings. |
| `docs/FIREBASE.md` | This guide. |
