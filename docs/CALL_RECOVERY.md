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
