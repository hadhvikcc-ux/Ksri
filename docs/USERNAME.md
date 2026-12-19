# Username handles

Claim a unique `@username`, change it (30-day cooldown), and find
people by exact `@username` in New chat — no phone number or email
needed. Uniqueness only: a username is **not a verified badge** and
does not prove who someone is. No badge is rendered anywhere.

## Files

| File | What |
| --- | --- |
| `www/username.js` | Format/reserved validation, cooldown maths, claim/change screen, availability check, exact-search rendering. Publishes `openUsernameSettings`, `usernameInputChanged`, `usernameSubmitClaim`, `usernameOpenResult`, `usernameUnblockAndChat` on `window`; `window.KsriUsername` for tests/app.js |
| `www/firebase.js` | Delimited `USERNAME-HANDLES` section: `getUsername`, `claimUsername`, `changeUsername`, `findUserByUsername` (transactions) |
| `www/qr-add.js` | Payload compat only: optional `&u=<handle>` (see QR below) |
| `www/app.js` | Delimited hooks: Settings row, Edit-profile entry, settings-header `@handle`, contact-info Username row, `@` branch in find-people, profile `username` carried at sign-in |

`username.js` loads before `app.js` and reads app globals (`state`,
`openModal`, `toast`, `startRealChatWith`, `isBlockedUid`,
`unblockUser`, …) at call time, like `qr-add.js`.

## Format

- 3–20 characters: lowercase letters, digits, underscore.
- First character must be a letter; no trailing underscore; no
  consecutive underscores. Regex: `/^[a-z][a-z0-9_]{2,19}$/` plus the
  two underscore rules.
- Input is normalised before validation: trimmed, one leading `@`
  stripped, lowercased — `@Hadhvik` claims `@hadhvik`. Spaces, dots
  and hyphens are rejected with a plain sentence, never silently
  rewritten.
- Reserved (cannot be claimed): `admin`, `administrator`, `ksri`,
  `support`, `help`, `official`, `verified`, `system`, `root`,
  `moderator`, `mod`, `staff`, `team`, `security`, `abuse`,
  `postmaster`, `webmaster`, `info`, `contact`, `everyone`, `all`,
  `me`, `you`, `user`, `users`, `username`, `null`, `undefined`,
  `anonymous`, `guest`, `channel`, `channels`, `group`, `groups`,
  `status`, `settings`, `profile`, `login`, `signup`, `signin`,
  `logout`, `delete`, `account`, `billing`, `payments`, `privacy`,
  `terms`, `legal`, `copyright`, `dmca`, `police`, `emergency`,
  `owner` — plus **any handle starting with `ksri`**
  (`ksri_support`, `ksrihelp`, …), so app-sounding names cannot be
  impersonated.

The format rules must agree in three places: `www/username.js`,
the `USERNAME-HANDLES` section of `www/firebase.js`, and
`firestore.rules` (`validUsernameHandle()` enforces format,
reserved words and the `ksri*` prefix server-side too).

## Data model / rules contract

```
usernames/{handle}   { uid, createdAt (serverTimestamp) }
users/{uid}          { …, username: '<handle>' }
```

Client code matches this contract exactly: signed-in read of
`usernames/{handle}`; create only if absent with `uid == auth.uid`;
delete own only; never update a username doc; `username` written
only on the own profile doc. `upsertUserProfile` merge-writes
without a `username` key, so ordinary profile saves never wipe it.

## Claim, availability, race

- Availability check (debounced while typing) reads
  `usernames/{handle}` and reports only **available / taken /
  already yours** — the owner's uid is never rendered.
  "Available" is not a reservation; the screen says so.
- Claiming is one Firestore transaction: read
  `usernames/{handle}` (must be absent), read own profile (must
  exist — a claim never mints an identity-less profile doc), then
  create `usernames/{handle} {uid, createdAt}` and set
  `users/{me}.username` together.
- Race: two phones claiming the same handle — one transaction
  commits, the other re-reads, sees the doc, and aborts with
  "was just taken by someone else". No overwrite is possible
  (create-if-absent in the rules is the backstop).
- A retry after a lost acknowledgement finds the doc already mine
  and repairs the profile pointer instead of erroring.
- If the profile already owns a different confirmed handle, claim
  aborts (`username/already-has`) rather than owning two handles;
  the screen re-reads and shows the confirmed current handle.
- Nothing is stored locally as a claim. The local
  `state.user.username` is written only after a server-confirmed
  claim/change, or read back from the Firestore profile at
  sign-in. A failed, offline or rules-denied attempt leaves the
  previous state on screen — never a half-claimed handle.
- The claim screen only shows a handle as "yours" after verifying
  `usernames/{handle}.uid == me`. If the profile names a handle
  the server does not confirm (stale/manual state), it is shown
  as unconfirmed with a claim offer, not as a real username.

## Change, cooldown, release

- **Cooldown: one change every 30 days**, measured from the
  current handle's `usernames/{handle}.createdAt` (so no extra
  profile field is needed). The first claim has no cooldown;
  each successful change restarts the clock. The screen shows
  the exact date a change becomes possible. A missing/unreadable
  `createdAt` allows the change — the cooldown is anti-churn,
  not a security boundary (docs created by Ksri always carry it).
- **Old handle is released immediately** when a change commits —
  no grace period. The screen warns that anyone could claim the
  old name straight away. Change is one transaction (create new
  doc + move profile pointer + delete old doc), so any failure —
  new name taken in a race, cooldown, offline, denied — leaves
  the old handle fully intact.
- There is deliberately no "release username" button: it would
  bypass the cooldown (release, then claim a new name).

## Find people by @username

- In New chat, input starting with `@` runs an **exact** username
  search (an email contains `@` but never starts with it, so
  phone/email search is unchanged). No prefix/partial search.
- Lookup is `usernames/{handle}` → uid → profile, verified both
  ways: if the profile no longer names that handle, the result
  is "no user found", never a person presented under a handle
  they no longer hold.
- Result shows display name + `@handle` only (not phone/email).
  Tapping it opens the existing `startRealChatWith` flow.
  Searching your own handle says "That is you".
- Block respect: a blocked person's result says so plainly and
  offers **Unblock and chat** as a separate deliberate tap;
  nothing is added silently. Block state is re-checked at tap
  time (same as QR add).

## QR payload compatibility

```
Add-me:  ksri://add/v1/<uid>?n=<display name>[&u=<username>][&c=<contact>]
```

- `u=` carries the handle without `@`, only when the owner has
  claimed one. My QR code shows `@handle` under the name.
- Old codes (no `u=`) parse exactly as before — the `username`
  key is absent, not empty.
- New codes on old builds: the old parser collects all query
  params and reads only `n`/`c`, so the unknown `u=` is ignored
  and the code still adds by uid (verified by reading the
  pre-change `parseParams`/`parseAnyPayload`).
- An invalid `u=` is ignored, never fatal and never trusted:
  on scan, the re-fetched profile's `username` replaces the
  code's hint, so a printed code cannot present someone under a
  handle they do not hold. If the profile cannot be verified,
  the confirm screen labels the handle "(from the code, not
  verified)".

## Sign-out and account deletion

- Signing out does **not** release the handle; it stays bound to
  the account and is still yours at next sign-in. The claim
  screen says so.
- **Ksri has no account-deletion option yet**, so there is
  currently no deletion path that releases a handle. The claim
  screen and this doc state that plainly. If account deletion
  is built later, it must delete `usernames/{handle}` (own-doc
  delete is already in the rules contract) and clear
  `users/{uid}.username` as part of deletion.

## Until the rules are published

The live rules predate usernames, so `usernames/*` reads/writes
are denied. Claim, availability and search then show the honest
needs-rules message ("Usernames are not available yet. This
needs the updated Firestore rules published first… Nothing was
claimed.") and render no local-only handle as real. The Settings
row still opens the screen so the explanation is discoverable.
Once the rules publish, the same build works with no update.

## Rules requests (beyond the agreed contract)

The client works with the contract as stated. Verified against
the rules as drafted: format + reserved list + `ksri*` prefix
are enforced in `validUsernameHandle()` for both
`usernames/{handle}` and the profile `username` field, create
is `hasOnly(['uid','createdAt'])` with `uid == auth.uid`, update
denied, delete own only. Remaining hardening, neither blocking:

1. **`createdAt == request.time`.** The draft checks only
   `createdAt is timestamp`, so a modified client could backdate
   `createdAt` and bypass the 30-day cooldown (the client sends
   `serverTimestamp()`, which equals `request.time`). Pinning it
   closes that.
2. **Cooldown in rules** would need the old doc's `createdAt`
   compared at delete/create time, which rules cannot do across
   two docs in one transaction easily. Client enforcement is
   accepted: a modified client changing handles often only
   churns its own names; uniqueness and ownership still hold.
   Likewise a modified client can write a profile `username`
   without holding the claim doc; search ignores that (it
   verifies the claim doc), only display surfaces would show it.

## Honest limitations

- Availability/search need internet. Claim/change try a
  transaction first (does not queue offline), then a sequential
  fallback whose writes do queue — an offline claim is reported
  as not confirmed yet, never as claimed or as nothing claimed
  (see Claim resilience below).
- Handles are public identifiers: anyone signed in who knows or
  guesses a handle can find the profile (same exposure as
  find-by-email today). Blocking still applies.
- Changing handles does not redirect old `@name` searches or
  printed QR codes' `u=` hint; QR codes still work by uid.
- One handle per account; no aliases.

## Phone test checklist

1. Settings → Username: claim `@yourname` — availability flips
   taken/free as you type; reserved (`@admin`) and bad formats
   are refused with the exact reason.
2. Second phone: New chat → type `@yourname` → your name +
   handle → tap → DM opens. A wrong spelling finds nobody.
3. Second phone claims the same handle: "taken", nothing
   half-claimed; race both phones at once — exactly one wins.
4. Change handle inside 30 days: refused with the exact date.
   (After 30 days, or with a backdated test doc: change works,
   old handle immediately claimable by the second phone.)
5. My QR code shows `@handle`; scan it from the second phone —
   confirm shows name + `@handle`; scan a pre-username QR code
   and a new code on an old build — both still add by uid.
6. Block the other person, search their `@handle`: blocked
   message, no silent chat; Unblock and chat is a separate tap.
7. Sign out and back in: handle still yours. Before the rules
   publish: claim/search show the needs-rules message.

## Claim resilience (2026-12-19)

Claiming @kishor on build 137 failed with a generic "check your
connection" message even though the rules were published and the
app showed Connected. Audit result: the claim write shape matches
the published rules exactly ({uid, createdAt: serverTimestamp()}
+ profile username, handle valid, createdAt == request.time), and
the error shown was the client's generic fallback — i.e. a
non-permission Firestore error (unavailable/aborted family:
transactions need a live server round-trip and fail when the
Firestore connection is wedged, while cached reads still work).
Fix, client-only, no rules change:

- Errors are classified truthfully (denied / offline / conflict /
  quota / auth / precondition / unconfirmed / unknown) with the
  real error code in a Details line. A denial never masquerades
  as a connection problem.
- Claim/change retry the transaction once on aborted/unavailable,
  then fall back to sequential writes the rules still make safe
  (setDoc on usernames/{handle} is create-if-absent because update
  is denied; a race loser is refused, never overwritten).
  Sequential writes queue offline, so each is timeout-wrapped: a
  timeout reports "not confirmed yet — may still go through",
  never "nothing was claimed". A later claim of the same handle
  recognises a landed claim as yours and repairs the profile
  pointer.
