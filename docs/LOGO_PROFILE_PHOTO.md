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
- Android launcher icon: adaptive icon (vector foreground
  `ksri_logo_foreground.xml` on charcoal) plus a pre-API-26 fallback,
  carried by the ksri-widget plugin resources; its manifest replaces
  `android:icon`/`android:roundIcon` via `tools:replace`, because
  `android/` is generated in CI and the Capacitor template icon would
  otherwise win. Resources compile/link verified locally with aapt2
  (minSdk 24); the merged result is proven by the CI build + his phone.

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
header and as the launcher icon.
