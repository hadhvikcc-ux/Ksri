# QR add-contact

My QR code, scan-to-add, paste-a-code, decode-from-photo, and group
invite QR. Pure JS, no assets, no new permission, no Firestore rules
change — it works whether or not the build-131 rules are published
(invite join keeps its existing honest degradation).

## Files

| File | What |
| --- | --- |
| `www/qrcode-gen.js` | QR encoder (byte mode, versions 1–10, EC levels L/M/Q/H, mask penalty scoring). `window.KsriQrGen.encode(text,{ecLevel})`, `.toSvg(qr)` |
| `www/jsqr.js` | QR decoder. **Not** the jsQR library — see provenance below. `window.KsriQrDecode.decodeImageData(data,w,h)`, `.decodeMatrix(modules)` |
| `www/qr-add.js` | UI + routing. Publishes `openQrAdd`, `openMyQr`, `openQrScanner`, `openQrPaste`, `openGroupInviteQr` and click handlers on `window`; `window.KsriQrAdd` for tests |

All three load **before** `app.js` and read app globals (`state`,
`openModal`, `toast`, `startRealChatWith`, `joinGroupWithLink`,
`isBlockedUid`, `unblockUser`, `parseGroupInviteLink`, …) at call
time via `window.*`, with local fallbacks for `esc`/`ic`/`openModal`/
`state` so a missing bridge degrades instead of throwing.

## Provenance / licence

Both codec files are original clean-room implementations of the QR
Code model 2 rules (ISO/IEC 18004) written for Ksri. They are **not**
copies of qrcode-generator (Kazuhiko Arase, MIT) or of jsQR
(Apache-2.0): reproducing either faithfully from memory was not
possible, so the algorithms were implemented from the standard
(GF(256) Reed–Solomon, format/version BCH, finder detection,
homography sampling, Berlekamp–Massey/Chien/Forney correction). The
constant tables are the factual parameters of the QR standard. Both
files carry MIT headers matching the project licence. The decoder
file is named `jsqr.js` only to keep the script tag short; its header
states plainly that it contains no jsQR code.

Verified in Node (see test snippets): encode → render pixels →
decode round-trips for add-me and invite payloads at all EC levels,
rotations 90/180/270°, perspective warp, noise, lighting gradient,
blur, low contrast, inverted codes, offset-in-frame, and a damaged
5×5 module patch recovered by Reed–Solomon. The RS generator
coefficients match the standard table (degree 7:
α^87, α^229, α^146, α^149, α^238, α^102, α^21), so other scanners
can read Ksri's codes.

## Payload formats

```
Add-me:  ksri://add/v1/<uid>?n=<display name>[&c=<contact>]
Invite:  ksri://join/<chatId>/<token>        (existing link, unchanged)
```

- Compact, versioned, plain text — the same string works in a QR,
  pasted, or shared as text. A typical add-me payload is ~52 chars,
  which encodes at version 5 / EC level Q (37×37 modules): large
  modules, easy to scan off a phone screen. Encoder tries Q, then
  M, then L only for unusually long payloads.
- The code contains **uid + display name only**. Phone/email are
  added (`c=`) only when the owner turns on "Include my
  phone/email" (default off; the choice is remembered on the phone
  in `ksri_qr_include_contact`).
- The name is a hint for the confirm screen and is truncated to
  keep the payload scannable. Before adding, the real profile is
  re-fetched with `KsriFirebase.getUserProfile(uid)`, so a forged
  name in a printed code cannot impersonate anyone. If no profile
  exists for the uid, adding is refused with a plain message; if
  the fetch fails (offline), the confirm screen says it could not
  verify and shows the name from the code.
- Strict validation: prefix, version, uid shape
  (`[A-Za-z0-9_-]{4,64}`). A future `v2` code gets "update Ksri",
  a foreign QR (URL, Wi-Fi, text) gets "not a Ksri code" and the
  scanner keeps running, own code gets "that is your own code".
- An invite code scanned in the add scanner routes to a join
  confirm, then the existing `joinGroupWithLink()` flow
  (approval + rules-not-published handling included). An add-me
  code scanned in the join scanner routes to the add confirm with
  an explanatory note.

## Behaviour / safety

- Nothing is added or joined without a confirm screen.
- Blocked person: the confirm screen says "You blocked …" and
  offers **Unblock and add** as a separate deliberate tap
  (`unblockUser()` then `startRealChatWith()`); never silent.
  Block state is re-checked at tap time.
- Adding uses the existing `startRealChatWith(uid, name)` flow
  (blocked check + `ensureDM` + open chat); existing DM shows
  "Open chat".
- Camera: `getUserMedia` rear camera (`facingMode: ideal
  environment`), frames downscaled to ≤640px, decoded every
  220 ms. `BarcodeDetector` is used when the WebView provides it,
  with Ksri's decoder as fallback per frame. Torch toggle appears
  only when the track reports torch capability.
- Camera tracks stop on cancel, success, paste/photo switch, page
  hide, and whenever the modal leaves the DOM (backdrop tap /
  Android Back is caught by the scan loop checking the modal).
- Permission denial shows the existing `mediaDeniedMessage`
  guidance (Settings → Apps → Ksri → Permissions → Camera) and
  keeps paste-a-code / pick-a-photo available in the same modal.
- A photo of a code can be picked from the scanner modal and is
  decoded locally; nothing is uploaded.

## Integration hooks (coordinator)

1. Lazy-loaded since 2026-12-23 (docs/LAZY_MODULES.md): no
   script tags in `www/index.html`; `ensureQrModules()` in
   `www/app.js` loads `qrcode-gen.js`, `jsqr.js` and
   `qr-add.js` in parallel on first QR open, with shims for
   `openQrAdd`, `openMyQr`, `openGroupInviteQr` and
   `openQrScanner`. Share contact card preloads the trio so
   the card keeps its QR code.
2. Optional QR icon symbol in `index.html` (the module detects
   `#i-qr` and uses it; otherwise it falls back to `i-target`):
   ```html
   <symbol id="i-qr" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM21 14v.01M14 21v.01M18 18h3v3h-3z"/></symbol>
   ```
3. Entry point in `openRealNewChat()` (app.js), after the
   "Join a group with invite link" menu item:
   ```js
   '<button class="menu-item" onclick="openQrAdd()">' + ic('target') + ' QR code — add by scanning</button>' +
   ```
   (Use `ic('qr')` instead of `ic('target')` if hook 2 is added.)
4. Settings row in `renderSettings()`, after the Profile row:
   ```js
   row(ic('target') + ' QR code', 'My code, scan to add people', 'openQrAdd()') +
   ```
5. Group invite QR button in `renderGroupInvite()`, after the
   "Share invite link" button:
   ```js
   '<button class="btn-outline" style="width:100%" onclick="openGroupInviteQr(\'' + chatId + '\')">' + ic('target') + ' Show invite QR code</button>' +
   ```
6. Scan entry in `openJoinGroup()`, before the modal-actions div:
   ```js
   '<button class="menu-item" onclick="openQrScanner(\'join\')">' + ic('camera') + ' Scan invite QR code</button>' +
   ```
7. Optional belt-and-braces in `closeModal()` (first line):
   ```js
   if (window.qrStopCamera) qrStopCamera();
   ```
   The module already stops the camera when the modal is
   dismissed; this makes it immediate.
8. Optional `KSRI_HANDLERS` additions for the sandboxed-iframe
   serving mode: `openModal`, `esc`, `ic`, `myUid`. Do **not**
   add bare references to the QR handlers there — `qr-add.js`
   publishes its own handlers on `window`, and a bare reference
   would throw (and take down the whole handlers block) if the
   script tag were ever missing. (Since the 2026-12-23 lazy
   load, `app.js` defines shims for the four entry names, so
   those four are safe to reference; the rest still are not.)
   The module's fallbacks cover
   these four, so this hook is robustness, not a requirement.
9. CSS: the module injects identical styles itself
   (`#ksri-qr-styles`), so this is optional; add to `styles.css`
   if preferred:
   ```css
   .qr-card{background:#fff;border-radius:16px;padding:12px;max-width:280px;margin:12px auto}
   .qr-card svg{display:block;width:100%;height:auto}
   .qr-payload{word-break:break-all;text-align:center}
   .qr-video-wrap{position:relative;border-radius:16px;overflow:hidden;background:#000;max-width:340px;margin:12px auto;aspect-ratio:1}
   .qr-video{width:100%;height:100%;object-fit:cover;display:block}
   .qr-frame{position:absolute;inset:12%;border:3px solid rgba(255,255,255,.9);border-radius:16px;pointer-events:none}
   .qr-confirm-head{display:flex;gap:14px;align-items:center;margin:8px 0}
   ```
10. **Manifest / permissions: none.** `CAMERA` is already
    declared for calls (injected by `.github/workflows/android.yml`)
    and Capacitor's bridge requests the runtime permission when
    the WebView calls `getUserMedia` — the same path video calls
    use. No plugin, no `package.json` change, no workflow change.

## Honest limitations

- Decoder scope: QR versions 1–10 (Ksri's own codes max out at
  version 10), all EC levels, numeric/alphanumeric/byte/ECI
  segments. Denser foreign codes (version 11+) and kanji mode
  return "not a Ksri code" rather than a wrong answer.
- WebView `getUserMedia` rear-camera behaviour, `BarcodeDetector`
  availability, torch, and low-light/glare scanning still need
  on-phone proof (checklist below). Paste and photo decode work
  regardless.
- A screenshot of My QR code can be shared onward by anyone who
  receives it; there is no expiry or revocation because the uid
  is permanent. It grants nothing beyond starting a DM — the same
  as finding someone by email today — and blocking still applies.
  The same applies to a group invite QR photo: anyone with it can
  join/request until the admin resets or revokes the link.
- Decode of a no-code 800×600 frame took ~110 ms in Node; the
  scanner downscales to 640px and throttles to one attempt per
  220 ms, skipping while busy, so it should not jank the UI.

## Phone test checklist

1. New chat → QR code → My QR code renders; contact toggle off by
   default, payload shows no phone/email; toggle on adds it.
2. Second phone: Scan a code → camera permission prompt → scan →
   confirm shows the real name → Add and chat opens the DM.
3. Scan own code, a website QR, and a group invite QR in the add
   scanner: three honest messages / join confirm, no wrong adds.
4. Block the other person, scan their code: blocked message, no
   silent unblock; Unblock and add works as a separate tap.
5. Deny camera permission: guidance + paste/photo still work.
6. Cancel scanner / tap backdrop / press Back: camera light off.
7. Group admin: Invite link → Show invite QR code; member scans
   and joins (and, with approval on, request waits for admin).
8. Pick a screenshot photo of a code from the scanner modal.
