# Call recovery — stuck "You are already in a call"

Reported 2026-12-18: tapping the video-call button showed the toast
"You are already in a call" with no visible call, and force-stopping
the app did not help — the first tap after each launch stranded the
call again.

## Root causes found

No active-call state is persisted locally, and nothing re-adopts an
outgoing call doc at boot. The state was re-created on every launch
by setup paths that could hang invisibly:

- Outgoing 1:1 assigned `realCall` after media, then awaited the
  Firestore `addDoc` ack before showing any call screen, ring
  timeout, or listener. A stalled Firestore mutation queue (which
  survives force-stop in IndexedDB) hung setup forever, invisibly.
  A synchronous throw after assignment was also treated as media
  denial and stranded the call.
- Accept had the same shape: a throw after assignment stranded the
  call, and there was no connecting deadline if no offer arrived.
- No setup reservation: double-taps and cross-kind starts (1:1 over
  group and vice versa) could overwrite and orphan a call.
- A deleted group-call doc was ignored by the listener forever.
- ICE stuck at `disconnected` after media flowed was left up
  indefinitely, waiting for a `failed` that may never come.
- PiP poll error paths stopped polling but left `body.pip` on.
- Incoming calls were suppressed (1:1) or auto-declined (group)
  whenever local state claimed a call, stale or not.

## Fix

- Setup is reserved synchronously for every start/accept/join, with
  a deadline; the setup screen with a working End button shows from
  the first tap.
- Call/group docs use client-generated ids (`startCallDoc` /
  `startGroupCallDoc` in `www/firebase.js`); setup never awaits the
  write ack. A real write failure still ends the call plainly.
- A watchdog enforces setup/connecting/ringing deadlines and a
  bounded `disconnected` grace.
- Local state reconciles against the Firestore doc on call tap,
  foreground, boot, and incoming-call arrival. Ended/deleted/stale
  docs clear local state and the tapped call is placed.
- A genuinely live call offers **Return to call** / **End call &
  call** instead of a dead-end toast.
- Cleanup is identity-safe and finally-style; stale callbacks cannot
  kill a newer call. PiP failures always drop `body.pip`.
- Phantom-notification freshness gates are unchanged (90s 1:1,
  30min group, native gates untouched).

## Recovery on the affected phone

The fix recovers the phone as-is on update: no data clear, no
sign-out. If the Firestore mutation queue is still stalled, the
call screen now shows immediately and End always works; the call
itself rings once the queued write commits.

## Workaround on older builds

Force-stop does not help if setup hangs again on the first tap.
Open **Notes to Self**, tap the voice/video call icon (a simulated
call screen), then tap **End** — that clears the stuck state. Then
place the real call. If setup hangs again, repeat; the update is
the real fix.

## Call listener races its own doc creation (2026-12-19)

Report: tapping video call in a working DM showed "Call failed:
You do not have access to that chat yet." Messages in the same chat
were fine; the chat was never the problem.

Root cause: `startCallDoc` / `startGroupCallDoc` deliberately do
not await the Firestore write ack (stuck-call fix above), and the
call listener attaches immediately. On a slow or wedged connection
the listen can reach the server before the call doc exists there.
The read rules name the parties off `resource.data` (calls:
`from`/`to`; groupCalls: `participants`), and `resource` is null
for a doc that does not exist yet — the rule errors and Firestore
kills the listener with `permission-denied`. `plainError` then
mapped that to the chat-access sentence.

Fix (client-only, no rules change): `listenResilient` in
`www/firebase.js` re-attaches the 1:1 call, group call, and ICE
candidate listeners with backoff when they are denied within 30s of
attaching — once the write lands, the listener succeeds. A denial
that outlives the window is reported truthfully via `callErrorText`
in `www/app.js`, which names the real cause and carries a
`(Details: code)` suffix instead of blaming chat access. Early ICE
candidate writes race the same creation (their rules `get()` the
parent doc), so `sendCandidateResilient` retries a denied candidate
write a bounded number of times instead of losing the candidate.

Phone proof: video call Chandu from the DM; voice call; group call
host start. If a call still fails, the toast now shows the real
reason with a Details code — screenshot that.

## Build 143 regression (2026-12-19 19:35 IST) and fix

The sixth-wave connection-resilience sweep broke the fix above: it
tracked `gotSnapshot` to surface denials after a good snapshot, but
set it on ANY snapshot. For a just-written call doc the first
snapshot is the local cache copy (`fromCache`, pending write),
delivered before the server has the doc; the server listen then
denied as before, but with `gotSnapshot` already true the denial
surfaced instantly and call setup failed with permission-denied.
The 1,535-line rules were not the cause — the `calls` create rule
is byte-identical to the previous version, and the call doc shape
never changed.

Fix: only a server snapshot (`metadata.fromCache === false`) sets
`gotSnapshot`. Cache snapshots still reach the UI; they do not end
the 30s denial-retry window. A denial after a server snapshot is a
real access change and still surfaces at once. Call toasts no
longer suggest the other person blocked you — a permission-denied
alone is not evidence of a block. Regression tests pin the
local-snapshot-then-denial sequence, the server-snapshot denial,
and call/group/call-link/pinned write shapes against the rules.

Phone proof: update, video call hadhvikch from the DM, voice call,
group call host start, call-link join.
