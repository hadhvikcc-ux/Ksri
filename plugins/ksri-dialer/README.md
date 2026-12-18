# ksri-dialer — retro dial pad phone calls

Places **real cellular phone calls** from Ksri's retro dial pad
(Calls tab → **Phone dial pad**), through the phone's SIM/carrier.
This is separate from Ksri's own internet (VoIP) calls, which are
unchanged.

## How it works

1. The user types a number on the retro pad (DTMF key tones are
   generated with WebAudio — no sound files) and taps the big green
   call button.
2. If the `CALL_PHONE` runtime permission is already granted, the
   plugin fires `ACTION_CALL` and the call starts immediately in
   the system phone app. Ksri stays in the back stack, so ending
   the call returns to Ksri with the dial pad as it was left.
3. If permission has not been granted, Ksri first explains why it
   is needed (in-app modal), then shows the system permission
   dialog. If the user denies it — or chooses "Open system dialer
   instead" — the plugin fires `ACTION_DIAL`: the system dialer
   opens with the number prefilled and the user taps Call there.
   That path needs no permission, so the call button is never a
   dead end.

Dual-SIM: Ksri does not pick a SIM. Android / the user's
default-SIM-for-calls setting decides (or the system shows its own
picker). Carrier charges may apply, as with any phone call; the
dial pad says so.

## JS API (www/app.js)

- `getDialerPlugin()` — plugin presence (never user-agent
  sniffing); absent on web/preview, where the dial pad explains
  that phone calls need the installed Android app.
- `checkCallPermission()` → `{ state: granted|prompt|denied, asked }`
- `requestCallPermission()` → same, after the system dialog.
- `placeCall({ number })` → `{ placed, mode: "call", reason? }`.
  Only dials when permission is granted; otherwise resolves
  `placed: false, reason: "permission"` for the JS fallback.
- `openDialer({ number })` → `{ opened, mode: "dial", reason? }`.

Numbers are validated in JS and again natively (optional leading
`+`, digits, `*`, `#`, 3–32 chars) before any `tel:` URI is built.
Recent dialled numbers are Ksri's own local list
(`ksri_dial_recents_v1` in localStorage, clearable in the UI).
The plugin deliberately does **not** declare `READ_CALL_LOG` or
`READ_CONTACTS`, and never reads the phone's call log or contacts
book. If a typed number matches a Ksri contact's profile phone,
the pad offers "Call on Ksri" (the existing VoIP call) alongside
the phone call.

## Native side

- `KsriDialerPlugin.kt` — one small plugin class, no androidx
  imports (framework `android.*` + Capacitor only), so no androidx
  dependency is declared. `getActivity()` is deliberately not
  used (its `AppCompatActivity` return type is not on this
  module's compile classpath); the plugin Context is the activity.
- `AndroidManifest.xml` — declares only the `CALL_PHONE`
  uses-permission. No components, so nothing for the manifest
  merger to clash with; no workflow change is needed (the
  workflow already triggers on `plugins/**`).

## Honest limits

- Unproven until a real call is placed on the phone: permission
  grant/deny paths, dual-SIM picker behaviour, DTMF audibility,
  and return-to-Ksri after the call. CI is the end-to-end compile
  proof; Kotlin is compile-checked standalone and the manifest
  merger is run locally before pushing.
- Android may refuse or redirect some MMI/USSD codes (`*#…#`)
  sent via `ACTION_CALL`; that resolves `placed: false` and JS
  offers the system dialer instead.
- The call itself is the system phone app's — Ksri cannot show
  in-call controls for it, and it does not appear in Ksri's call
  history (only in the dial pad's local recents).
