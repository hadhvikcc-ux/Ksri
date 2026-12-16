# ksri-updater — in-app software updates for Ksri

Ksri checks for a newer build, downloads it, and hands it to the
Android system installer — no more downloading APKs from GitHub
Actions by hand.

## The honest Android limit

A regular app **cannot silently install its own update**. Android
always shows the system install confirmation, and Ksri needs the
one-time "install unknown apps" grant (Settings → Apps → Ksri →
Install unknown apps) before it may even ask. So the flow is:
Ksri notices a new build automatically → you tap **Download
update** → progress → Android asks "Update Ksri?" → one tap.
That confirmation tap is Android's, not Ksri's, and no code can
remove it.

## Where updates come from

The rolling GitHub Release tagged `latest` on the public
`hadhvikcc-ux/Ksri` repo. CI publishes each build's APK there as
`ksri.apk`, with the release named `Ksri build <run number>` and a
`Build: <run number>` line in the notes. The app reads
`https://api.github.com/repos/hadhvikcc-ux/Ksri/releases/latest`
(public, no sign-in; the API allows cross-origin reads, unlike
raw asset downloads). versionCode is the workflow run number and
versionName is `1.0.<run number>`, so "newer" is a plain number
comparison against the installed build. The fixed debug keystore
means the new APK installs over the old one, keeping data and
the signed-in session.

Until the release-publishing workflow is pasted on GitHub (see
`docs/android-workflow-with-releases.yml`, local only), no release
exists and the app says so plainly instead of failing.

## JS API (www/app.js)

- Settings → **Check for updates** shows the current build and
  the check state; tapping checks now.
- On entering the app, an automatic check runs at most once per
  6 hours (persisted); a newer build shows a banner, never an
  auto-download.
- `downloadUpdate` streams progress through the plugin's
  `downloadProgress` listener; the download is resumable and
  verified against the asset size and SHA-256 digest GitHub
  reports, when present.
- Missing install permission: the app explains, deep-links to
  the grant page, and continues to the installer when you return
  with it granted (the download is kept).
- After an update installs and Ksri reopens on the new build, a
  one-time "Updated to build N" toast confirms it.

## Native side

- `KsriUpdaterPlugin.kt` — `getInfo()` (installed
  versionCode/versionName + install-permission state),
  `openInstallSettings()`, `downloadUpdate({url, size, sha256})`
  (HTTPS, github.com / *.githubusercontent.com only; `.part`
  file + Range resume; size/SHA-256 verification),
  `installDownloaded()` (system installer via FileProvider).
- `AndroidManifest.xml` — `REQUEST_INSTALL_PACKAGES` plus our
  own FileProvider subclass (`KsriUpdaterFileProvider` — the
  manifest merger keys providers by class name, and Capacitor's
  template already declares the plain `FileProvider` class, so
  re-declaring that class fails the build; this broke Android
  #125–#127), authority
  `com.hadhvik.ksri.updater.fileprovider` (distinct from
  Capacitor's `${applicationId}.fileprovider`), paths limited to
  `cache/updates/`.
- Declares `androidx.core:core:1.17.0` itself for FileProvider;
  everything else is framework + Capacitor.

## Honest limits

- Unproven until it runs on the phone: the install-permission
  grant flow, download on a real connection, the installer
  handoff, and update-over-existing-app keeping data/session.
- GitHub API rate limits (60/hour per IP unauthenticated) can
  make a manual check say "try again later" — the 6-hour
  auto-check throttle keeps normal use far below that.
- The release APK is publicly downloadable by anyone, because
  the repo is public. That is the trade for a no-sign-in update
  URL.
