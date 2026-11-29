/* Own TURN relay (Metered, free 20 GB/month).
   The public relays are dead from this phone — proven by the in-app
   "Test call connection" (2026-11-29): direct path OK, OpenRelay
   and Matrix both give no relay address. So calls can only connect
   when both phones reach each other directly, which almost never
   happens on mobile data. Your own relay is the fix.
   1. Sign up free at https://dashboard.metered.ca and create an app.
   2. Put the app name (the <name> in <name>.metered.live) and the
      TURN API key (Dashboard -> your app -> API Keys) here.
   3. The app fetches fresh TURN credentials from Metered when it
      starts. The key is a client-side publishable key — Metered's
      own docs fetch it from the browser — the same as the Firebase
      web apiKey in firebase-config.js. Leave both fields empty and
      the app just uses the public relays as before. */
window.KSRI_METERED_TURN = { app: '', apiKey: '' };
