# Ksri logo + profile-photo persistence (2026-12-30)

Request: "Cretae a logo of this app. Profile picture removed everytime I update the app. Fix it"

## Logo

Matte-finish mark: a bold **K inside a chat bubble** with a muted-clay
signal dot — flat charcoal `#2B2B28`, paper `#F4EFE6`, clay `#B96A44`.
No gradient, gloss or shadow; readable at small sizes.

- In-app: inline SVG symbol `#i-ksri-logo` in `www/index.html`, shown in
  the app header, boot/signing-in and connection-error screens, the
  sign-in hero, About Ksri and the app-lock screen (`ksriLogoHtml()`).
- File: `www/ksri-logo.svg` (same artwork). A 1024×1024 PNG is delivered
  to hadhvik separately (binary files cannot go through the text push).
- Android launcher icon: NOT yet changed. Build 176 tried replacing
  `android:icon`/`android:roundIcon` from the ksri-widget library
  manifest with `tools:replace`; Android assembleDebug failed
  (1m42s, CI green) because a library manifest cannot override the
  app manifest — `tools:replace` must live in the app manifest,
  which CI generates from the Capacitor template. The icon
  resources themselves compile/link cleanly with aapt2 (minSdk 26,
  verified locally 2026-12-30), so the merger conflict is the
  confident root cause, not the artwork. Fix-forward build removes
  the library override; in-app logo + photo fix ship, launcher
  keeps the template icon for now. To finish the launcher icon,
  the Android workflow (hadhvik pastes workflow files) needs a
  step after `npx cap add android` copying this plugin's
  `res/mipmap-anydpi*` + `res/drawable/ksri_logo*.xml` +
  `res/values/ksri_logo_colors.xml` into
  `android/app/src/main/res/` and pointing the generated manifest
  icon at `@mipmap/ksri_launcher`. Prepared on request; not
  blocking the photo fix.

## Profile picture removed on update — root cause and fix

Root cause: both boot paths (`afterFirebaseAuth`, `enterAfterSignIn`)
rebuilt `state.user` from the Firestore profile **without**
`avatarPhoto`, then `save()` overwrote `ksri_v1` — so the photo
disappeared on every cold start/update. The next profile or privacy
save then wrote `avatarPhoto: null` over the server copy too, making
the loss permanent. Save failures were also swallowed silently.

Fix (three layers):

1. Server profile is the source of truth: `restoreOwnProfilePhoto()`
   merges `p.avatarPhoto` into the rebuilt user on every boot/sign-in,
   before first render.
2. A dedicated cache `ksri_profile_photo_v1` (keyed by uid) survives
   version changes and state rewrites; it restores the photo when the
   server copy is missing, and is included in the complete backup.
   Another account never inherits it; only an explicit Remove clears it.
3. If only the local copy exists, it is re-uploaded so the server
   heals. Profile/privacy save failures now show a visible error with
   a Details code instead of failing silently.

Phone test: set a profile photo, update the app, confirm the photo is
still there (Settings + status avatar) and the new logo shows in the
header. Launcher icon unchanged until the workflow step above.
