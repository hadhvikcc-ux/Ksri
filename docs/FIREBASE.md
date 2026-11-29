# Ksri — Real mode with Firebase (free tier)

By default Ksri runs in **demo mode**: no backend, the OTP is always
`123456`, and chats are simulated on one phone only. This guide switches
it to **real mode**: real accounts (SMS code / email link / email +
password) and real chats that reach another phone live.

You do this **once**, in the Firebase console (a website — no coding).
After that, anyone who installs the app signs in for real.

**Cost: free.** Everything below fits in Firebase's free (Spark) tier
for normal personal use. Phone SMS is the only metered part: 10 free
SMS verifications per day on the Spark plan (and 50/day if you add a
billing card — you are only charged if you go beyond the free quota;
see "Free-tier limits" at the end).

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
2. Go to the **Sign-in method** tab and enable these three:
   - **Phone** → Enable → Save. (This sends real SMS codes.)
   - **Email/Password** → Enable → Save. (Email + password sign-in.)
   - **Email link (passwordless sign-in)** → Enable → Save. (Tap-a-link
     sign-in. Firebase does **not** send 6-digit codes by email — email
     sign-in is by link or by password. There is no fake email OTP.)
   - **Google** → Enable → Save. ("Continue with Google" — Gmail
     sign-in with no password. See "Sign in with Google" below for the
     extra Android setup: registering the app + SHA-1 + google-services.json.)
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
6. The app now detects the real config automatically — the sign-up
   screen will say **"Real mode — Firebase connected"** (green badge)
   instead of "Demo mode".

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

1. **Phone A:** open Ksri, choose **Phone**, enter your real number,
   tap **Send OTP**. A real SMS arrives — enter the code, set your
   name, and you are in. The badge says "Real mode".
   **Typing the number:** just type your 10-digit number (e.g.
   `98765 43210`) — the app adds `+91` for you. Or type the full
   number with the country code (`+91 98765 43210`). Both work.
   **Signing in again later:** if you already have a Ksri profile,
   you go straight into your chats — profile setup is only the very
   first time. (If an SMS does not arrive, tap **Resend** — it sends
   a fresh real SMS. Do not use 123456 in real mode; that is demo only.)
2. **Phone B:** do the same with a *different* number (or an email
   account). **Important:** each phone needs its own account — two
   phones signed in as the same account cannot message each other.
3. **Phone A → New chat →** search for Phone B's number (or email) →
   tap the person → send "Hello from A".
4. **Phone B** should see the chat appear and the message arrive live,
   with a double tick on Phone A once it is read. Reply from B — it
   appears on A.
5. **Group test:** Phone A → New group → pick Phone B → send a
   message; B sees it in the group.

If anything fails, the app shows the real Firebase error text on the
screen (for example "SMS quota exceeded" or "reCAPTCHA check failed").
Note the exact wording — it tells you what to fix.

---

## Free-tier limits (Spark plan, as of late 2026)

- **Phone Auth:** 10 SMS verifications/day free. (Adding a billing
  card raises this; you only pay beyond the free quota.)
- **Firestore:** 1 GiB stored, 50,000 reads/day, 20,000 writes/day,
  20,000 deletes/day free — far more than a few friends chatting.
- **Authentication:** unlimited email/password and email-link sign-ins
  on the free tier.
- If you outgrow the free tier, Firebase will tell you in the console
  — nothing silently breaks, and you can upgrade (Blaze, pay-as-you-go)
  when you choose to.

## Honest caveats

- **Phone SMS in the installed Android app:** Firebase Phone Auth uses
  an invisible reCAPTCHA in the WebView. It works on most devices, but
  on some it can fail ("captcha-check-failed"). If SMS fails on a
  phone, try the browser version of the app, or use email sign-in.
  The robust native fix is the `@capacitor-firebase/authentication`
  plugin (no reCAPTCHA) — a future step, not in this build.
- **Email is link-or-password, never a 6-digit code.** Firebase simply
  does not send email OTP codes. The app never fakes one.
- **Email-link sign-in only works on the WEB (https).** In the installed
  Android app the link opens in a browser and can never return to the
  app, so the link button is hidden there — **on Android, use email +
  password** (that is the primary email path on the app). On the web,
  the link works, but open it on the **same browser/device that
  requested it**; if the email was not saved there, the app asks you to
  type the email and finishes sign-in with it instead of failing.
- **Sessions stay signed in until you sign off.** The app sets
  Firebase local persistence explicitly and waits for Auth to
  restore the saved session at boot (a "Signing you in…" screen)
  before deciding which screen to show — so a returning user is
  never flashed the sign-in screen and never looks logged out.
  Nothing in the app signs you out except the Log out button.
- **Login errors are one plain sentence.** A failed sign-in shows
  e.g. "Wrong email or password." — never a raw code like
  `auth/invalid-credential` and never a technical SDK message. Error
  toasts wrap to fit the screen and stay visible for 6 seconds.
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
  STUN servers, so both phones need internet. Group calls are still
  simulated. Calls need the mic/camera permissions above.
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
  are still demo data in real mode — only accounts, 1:1/group chats
  and 1:1 calls are real.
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

In **demo mode** (no Firebase) the Google button does not fake an
account: it explains that Google sign-in needs the real app with
internet and offers the demo account instead.

## File attachments (photos, videos, PDF, Word, Excel, ZIP…)

Tap 📎 in a chat to attach any file. How each file travels:

- **Photos** are compressed first (downscaled to 1280px, JPEG
  quality stepped down) and sent inside the message, as before.
- **Small files** (the message stays under the Firestore ~1 MB
  limit — about 650 KB of raw file) also travel inside the message
  as a data URL, and play/show straight in the chat. Small videos
  play with a video player.
- **Bigger files (up to 25 MB)** upload to Firebase Storage at
  `chat-files/{chatId}/{messageId}/{filename}` and only the download
  link + name/size/type travel in the message. The other phone opens
  or downloads it from that link. **This needs the Blaze plan:**
  Firebase Storage is not available on the free Spark plan, so on
  Spark a file too big to fit inline is refused with one plain
  sentence instead of uploading.
- **Demo mode has no Storage:** a file too big to fit inline is
  refused with one plain sentence instead of a faked upload.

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
the manual Save button still works. On the web / in demo mode there
is no silent auto-save — browsers forbid silent downloads — so use
the 💾 Save button on the file.

**Storage rules (must be published):** the rules in
`storage.rules` allow only signed-in users, cap each file at 25 MB,
and allow only images, videos, audio, PDF, Word, Excel, PowerPoint,
plain text and ZIP. Publish them as in Step 4 above.

## Screen sharing

Real screen sharing works in a **desktop browser** (getDisplayMedia)
inside a live 1:1 video call: tap 🖥️ Share in the call and the other
phone sees your screen; stopping restores your camera. See
`docs/SCREEN_SHARING.md` for the full status, including why the
installed Android app cannot share for real yet (Android WebView has
no screen capture) and what the app does instead (a short plain
message before the call starts, plus the demo preview).

## Files involved

| File | What it is |
| --- | --- |
| `www/firebase-config.js` | Your Firebase project values (placeholder until Step 5). |
| `www/firebase.js` | Real auth + Firestore code (CDN SDK v13.4.0, no bundler). |
| `firestore.rules` | Security rules — paste into the console (Step 4). |
| `storage.rules` | Storage rules for file attachments — paste into Storage → Rules (Step 4). |
| `www/app.js` | Switches between demo mode and real mode automatically. |
| `docs/FIREBASE.md` | This guide. |
