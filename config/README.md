# config/ — files the CI build needs but that cannot be generated

## `google-services.json` — put the real file here

Native Google Sign-In on Android needs this file. Get it from the
Firebase console (see docs/FIREBASE.md, "Sign in with Google"):

1. Firebase console → Project settings → Your apps → the **Android**
   app `com.hadhvik.ksri` → download **`google-services.json`**.
2. Put the downloaded file here, at **`config/google-services.json`**.
3. Push it with the rest of the repo (it only holds public client
   identifiers — the same values already in `www/firebase-config.js` —
   not a secret).

The Android CI workflow copies this file into `android/app/` before
building. **If the file is missing, the APK still builds**, but the
native "Continue with Google" button will fail on the phone (the
plugin cannot initialise without it) — the web popup path is
unaffected. CI prints a clear warning when the file is absent.
