/* Own TURN relay (Metered, free 20 GB/month).
   The public relays are dead from this phone — proven by the in-app
   "Test call connection" (2026-11-29): direct path OK, OpenRelay
   and Matrix both give no relay address. So calls can only connect
   when both phones reach each other directly, which almost never
   happens on mobile data. Your own relay is the fix.
   App name: ksri (https://ksri.metered.live).
   Two ways to use the credential (Dashboard -> TURN Server ->
   Credentials, on the credential's row):
   1. apiKey — "Get credential -> Show API Key". The app fetches
      fresh TURN credentials from Metered when it starts. This is
      the preferred path (credentials are time-limited and refresh).
   2. username + password — used directly as ICE servers, no fetch.
      This is what is filled in below (the credential's own
      username/password, designed by Metered for frontend use, the
      same as the Firebase web apiKey in firebase-config.js).
   Leave a path empty and it is skipped. With neither filled in, the
   app just uses the public relays as before. */
window.KSRI_METERED_TURN = {
  app: 'ksri',
  apiKey: '14f0f024072ee318b32c9776c5c69ff9583f',
  username: 'f56b2afa5cbca87e728464da',
  password: 'TxqqVsTNzxRt22dD'
};
