# Connection resilience + health indicator

Client-only. No Firestore rules change, no native code, no new
service, nothing that needs the Blaze plan. This systematises the
point fixes of 2026-12-19 (username claim, channel create/post/
delete, call listeners) across every remaining Firestore write,
read and listener in `www/firebase.js`, and adds a visible
connection indicator (`www/connection.js`).

## The bug family

A Firestore write promise only settles when the server
acknowledges it. On a wedged connection (seen repeatedly on the
user's phone: stuck mutation queue surviving force-stop, username
claim, channel create, call setup) a bare awaited write hangs
silently forever — the button looks dead, no error ever shows,
and repeated taps can queue duplicates. A listener attached to a
doc this phone just created can also die permanently with
`permission-denied`, because the listen reached the server before
the doc existed there and the read rule names parties off
`resource.data`, which is null for a missing doc.

## The pattern (every path)

Implemented once in `www/firebase.js` (`resilientWrite`,
`resilientRead`, `resilientBestEffort`, `listenResilient`,
`trackedTimeout`) and applied to all paths below:

- **Timeout.** Every awaited write/read races a 15s timeout (the
  existing channel/username pattern). Call/group-call doc creation
  uses 45s, matching the ring timeout, because setup itself never
  awaits that promise. `getUserProfile` keeps its 10s sign-in
  timeout. The chat-backup export in `www/app.js` already had a
  30s read timeout and keeps it.
- **One transport retry.** `unavailable` / `aborted` /
  `deadline-exceeded` retry once. Permission, quota
  (`resource-exhausted`) and auth answers are final and surface
  immediately — retrying them would only muddy the truth.
- **Idempotency.** Creates use client-generated ids with `setDoc`
  — `addDoc` is gone from `firebase.js` entirely. The retry first
  checks whether the doc already landed as mine
  (`alreadyLanded`) and resolves without rewriting, so a retry
  can never duplicate a message/group/status/transfer/candidate
  and never turns a landed create into a rules-denied update.
  `sendChatMessage` also accepts `extra.clientMessageId` so a
  caller can pin the id and make its own resend idempotent.
  Same-doc patch writes (reactions, edits, membership, settings…)
  are naturally idempotent under the same patch.
- **Truthful classified errors.** A write timeout rejects as
  `ksri/unconfirmed`: "…was not confirmed yet. It is saved on this
  phone and may still go through — it will sync when the
  connection returns. (Details: ksri/unconfirmed)". It never
  claims nothing was sent, because the queued mutation may still
  land. Channel writes keep their `channel/unconfirmed` family,
  username writes keep `username/unconfirmed*`; all classifiers
  (`plainError` in app.js, `classifyChannelError`,
  `classifyUsernameError`) recognise all three. Transport, quota,
  auth and permission errors each get their own sentence plus
  `(Details: <code>)`.
- **Listeners never die on a transient.** `listenResilient`
  re-attaches with backoff when (a) an early `permission-denied`
  arrives before any snapshot, inside a 30s window (the
  just-created-doc race), or (b) a terminal transport error
  (`unavailable`/`aborted`/`deadline-exceeded`/`internal`) kills
  the listener, up to 5 re-attaches. A denial **after** a good
  snapshot is a real access change (removed from the group,
  blocked, rules) and surfaces immediately. Structural query
  listeners whose denial is a rules answer rather than a race use
  a shorter 5s window (blocked list, my chats, incoming
  calls/transfers/group calls, statuses branches, my/public
  channels), and two use 0 because the denial is expected and
  handled (statuses close-friends branch under old rules, private
  channel follower list). Their transport re-attach still applies.
- **Best-effort writes stay quiet but bounded.** Presence,
  last-seen, typing, receipts, live-location updates and
  last-message/preview stamps resolve quietly on failure (the
  next heartbeat supersedes them; a toast for a typing flag would
  be noise) — but they are still timeout-bounded, retried once on
  transport failure, and counted in the health state where
  meaningful. High-frequency signalling (ICE candidates, typing,
  presence, receipts, status views, live-location updates) opts
  out of the "changes waiting" count so one call does not report
  "48 changes waiting"; snapshot `hasPendingWrites` still floors
  the count at 1.

Two behaviour corrections fell out of the sweep:

- `ensureDM` used to fall through to creating (overwriting) the
  DM doc on **any** read error. Now only the not-exists
  `permission-denied` creates; a transport failure surfaces
  instead of wiping an existing chat's `lastMessage`/`typing`.
- `sendChatMessage`'s last-message stamp is best-effort: the
  message itself is confirmed first, so a stamp failure no longer
  reports a sent message as "could not send".

## Swept vs already safe

Fixed in this pass (timeout + retry + idempotency + classified
errors, listeners via `listenResilient`):

- Profile: `upsertUserProfile`, `setCloseFriends`,
  `listenToUserProfile`, `updateLastSeen`, `findUserByContact`,
  `listUsers`, `getUserProfile` (transport retry added).
- Chats/groups: `ensureDM`, `createGroup` (client id),
  `addGroupMember`, `removeGroupMember`, `leaveGroup`,
  `updateGroupSettings`, `setGroupAdmins`, `setBlockedUser`,
  `listenBlockedUsers`, group invite/join-request
  get/set/request/list/delete, `joinGroupWithInvite`,
  `setPresence`, `listenToMyChats`.
- Messages: `listenToMessages`, `loadOlderMessages`,
  `loadMessageContext`, `loadChatMedia`/`searchChatMessages`
  (shared scan), cursor resolution, `sendChatMessage` (client
  id), `markChatRead`/`markChatDelivered` (bounded batch),
  `setTyping`, `reactToMessage`, `editMessage`,
  `deleteMessageForEveryone`, `deleteMessageForMe`,
  `updateMessageFields`, `markViewOnceViewed`.
- Calls: `startCallDoc`/`createCall`, `answerCall`,
  `updateCallOffer`, `updateCallAnswer`, `declineCall`,
  `endCall`, `getCallDoc`, `listenForIncomingCalls`,
  `sendIceCandidate` (client id).
- Transfers: `createTransfer` (client id), offer/answer/decline/
  end, `listenToTransfer`, `listenForIncomingTransfers`,
  `sendTransferCandidate` (client id + permission retry it never
  had), `listenToTransferCandidates`.
- Live location: start/update/stop + listener.
- Statuses: `postStatus` (client id), `listenToStatuses` (every
  branch), `deleteStatus`, `recordStatusView`,
  `listenToStatusViews`.
- Group calls: `startGroupCallDoc`/`createGroupCall`, member/
  signal/invite/end writes, `getGroupCallDoc`,
  `listenForIncomingGroupCalls`, `createGroupPair`,
  `answerGroupPair`, `listenToGroupPairs`,
  `sendGroupPairCandidate` (client id).
- Channels: `updateChannelSettings`, `setChannelAdmins`,
  `getChannel`, all five listeners, `followChannel`/
  `unfollowChannel` (bounded read + whole-attempt transport retry
  so the mirror pre-check re-runs), invite get/set, join request,
  post preview stamp, `deleteChannelPost` (retry added),
  `reactToChannelPost`, `voteChannelPoll`.
- Username: server reads (`usernameServerGet`, `getUsername`)
  bounded + retried; the transaction itself is now
  timeout-bounded as `username/unconfirmed` instead of hanging.
- Auth: `signOut` timeout-bounded (sign-in already was).

Already safe before this pass (kept, now also pending-tracked so
the indicator counts them): username claim/change
(transaction + sequential fallback + unconfirmed), channel
create/post/delete (client ids + already-landed + unconfirmed),
channel follow/unfollow mirror pre-checks, call/group-call/
candidate listeners (the original `listenResilient`), Google
sign-in timeouts, chat-backup export read timeout.

Out of scope, honestly: `uploadChatFile` (Firebase Storage, not
Firestore; resumable with progress, and Storage is blocked on the
free Spark plan anyway) and the app-level incoming-call/transfer
listener retries in `app.js` (kept — they now sit behind the
listener-level re-attach, so total recovery attempts are bounded
but longer).

## Connection indicator

State is tracked in `firebase.js` from real evidence only —
Firestore has no public "connected" flag, so nothing is invented:

- `offline` — the device reports no network
  (`navigator.onLine === false`).
- `reconnecting` — a listener is re-attaching, a write/read timed
  out or hit a transport failure **recently** (freshness window
  45s) since the last server evidence, or a manual reconnect is
  running.
- `connected` — a non-cache snapshot (`metadata.fromCache ===
  false`), a server read, or a write ack landed. Server evidence
  clears any earlier problem outright, even if a queued write is
  still pending. Cache snapshots alone never claim connected
  (the first snapshot is usually cache) and never downgrade by
  themselves.
- `unknown` — no evidence yet this session. Rendered as
  "Checking connection…", never a guessed "Connected".

Nothing sticks (2026-12-23 fix, screenshot "Reconnecting… — 1
change waiting" on a working connection): Firestore does not
deliver metadata-only snapshot changes, so a write can ack
without any listener reporting `hasPendingWrites=false`, and a
healthy connection with no data changes produces no new server
snapshot to clear an old problem. So (a) a transport problem
only means `reconnecting` while fresh — after 45s with no new
evidence either way the state falls back to the last proved one
and a timer re-emits so the banner clears itself; (b) the
`hasPendingWrites` floor likewise expires after 45s unless a
listener keeps reporting it on new data; (c) after a transport
problem Ksri auto-probes reachability (one server read of the
own profile doc, backoff 10s/25s/60s, max three per episode) —
success clears the banner with no tap and no data change
needed. Expiry never claims a queued write synced: tracked
writes keep counting until they settle, shown separately as
`Connected — N changes waiting`, and the next real failure
re-raises the banner immediately.

Pending writes: tracked logical writes that have been issued and
not yet acked, including unconfirmed ones until their underlying
mutation actually settles. Snapshot `metadata.hasPendingWrites`
is a boolean, not a count, so it only floors the tracked count
at 1 (e.g. a mutation queued by a previous session), and only
while fresh. The label is
`Connected` / `Reconnecting… — N changes waiting` /
`Offline — N changes waiting`, with copy stating changes are
saved on this phone and will sync when the connection returns.

Placement: a small banner under the app header shown **only**
while reconnecting/offline (no permanent strip while connected,
no boot flash while unknown), the Settings → Connection row
(always visible, live-updated), and the Connection modal. Banner
and modal both render a one-tap **Reconnect** button
(`onclick="ksriReconnect()"`).

Reconnect (`KsriFirebase.reconnect`): `disableNetwork` +
`enableNetwork` (the documented Firestore connection reset; the
mutation queue is kept, not discarded), then a **server probe**
— one `getDocFromServer` read of the own profile doc — so success
is proved, not claimed. A proved probe clears the banner even if
an old queued write is still pending (the count is shown
separately). If writes are still pending it also waits briefly
(4s cap) for `waitForPendingWrites`, but never blocks the result
on a stuck queue. It resolves the resulting state either way;
the toast reports what actually happened: connected / connected
with N still waiting / still offline / still reconnecting. Each
step is short-bounded (6–8s, whole attempt ~28s worst case), a
wedged `disableNetwork` does not block the enable, a timed-out
enable is retried once so the network is never left disabled,
and a 32s UI watchdog frees the button with a truthful toast
even if an attempt somehow never settles.

## Honest limits

- This cannot fix a dead network, a wedged mutation queue that
  never flushes, quota exhaustion, or a rules denial. It makes
  each of those visible, bounded and correctly named instead of
  silent.
- A timed-out write may still land later. The UI says so; the
  waiting count keeps counting it until it settles. Resending the
  same message manually after an unconfirmed timeout can still
  duplicate it (the original may land too) — the banner/modal
  copy tells the user to wait for sync.
- "Connected" means the last evidence was good, not a live
  guarantee; a connection that dies silently is only detected on
  the next write, read, listener error or offline event.
- The reconnect probe costs one Firestore read per manual tap.
  The auto-probe after a transport problem costs at most three
  reads per problem episode. Nothing polls continuously.
- Freshness expiry can under-report a previous session's queued
  mutation in the waiting count after 45s if no listener keeps
  reporting it; the mutation itself is still queued in Firestore
  and still flushes when the connection returns, and tracked
  writes from this session always count until they settle.
- Listener re-attach is bounded (30s early-denial window, 5
  transport re-attaches). A permanent denial still surfaces —
  as it should.

## Phone proof steps

1. Update to the build with this change; open Ksri signed in.
   Settings → Connection shows "Connected" (after chats load),
   no banner.
2. Turn on aeroplane mode. Within a moment the banner appears:
   "Offline", Settings row agrees. Send a message: after ~15s a
   truthful unconfirmed toast (saved on this phone, will sync,
   Details: ksri/unconfirmed), banner shows "1 change waiting".
3. Turn aeroplane mode off. The message lands once (not twice),
   the waiting count clears, banner disappears.
4. While offline, tap Reconnect: toast says still offline, never
   "Connected". Back online, tap Reconnect: toast says connected
   only after the server answers.
5. Create a group, post a status, and start a 1:1 video call on
   the usual slow connection: each either completes or names its
   failure with a Details code — nothing hangs silently, no
   duplicates after a retry.
6. Username claim and channel create still behave as in the
   previous fixes (unconfirmed copy, no duplicates).
7. Stuck-banner regression (2026-12-23): if "Reconnecting… — 1
   change waiting" ever appears on a working connection, it now
   clears itself (auto-probe within ~10s, expiry by 45s) and the
   Reconnect button is tappable again within 32s at the latest,
   with a toast saying what actually happened.

## Recurrence fix (2026-12-26, screenshot "Something broken")

The 158 expiry did not clear the banner on the phone: background
events kept re-dating the problem so "fresh" never lapsed —
auto-probe failures re-dated `lastProblemAt`, repeated
`hasPendingWrites` snapshots refreshed the pending floor (the
5-minute presence heartbeat touching the profile doc), a
listener could loop cache-snapshot → transport-error → re-attach
(cache snapshots reset its transport budget), the listener-retry
flag had no expiry at all, and presence/best-effort timeouts
raised the banner like user failures. The "1 change waiting" was
most likely that presence/profile write flooring the count via
snapshot metadata, not a lost user change.

Fixes: (a) banner episodes are capped (90s) — only a user-action
failure starts/restarts an episode, background failures never
extend one, expiry is an unconditional watchdog; (b) best-effort
background writes (presence, typing, receipts, stamps) never
raise the banner; (c) snapshot-pending floor is first-seen only,
never refreshed; (d) listener transport budget resets only on a
server snapshot, and the retry flag expires; (e) a failed
auto-probe no longer re-dates the problem — it triggers one
cooldown-bounded automatic network reset (disable/enable, queue
kept) and re-probes, curing a wedged Firestore connection
without a tap; probe success clears the banner even with a
queued write, shown separately; (f) a server-refused write
(permission/quota) is recorded and named in the Connection modal
("will not sync, not waiting — try that action again") instead
of counting as waiting forever; cleared on the next ack.
Regression tests reproduce repeated pending snapshots, quiet
presence, the listener loop bound, probe-failure auto-reset and
the refused-write surface.
