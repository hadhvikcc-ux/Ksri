# Real group calls (voice + video conference)

Real multi-person calls over the same WebRTC machinery as the 1:1 calls
(Firestore signalling in `www/firebase.js`, `newPeerConnection` with
STUN + OpenRelay TURN in `www/app.js`). Up to **5 participants**
including you. Demo groups (no real members) keep the existing
simulated group call — nothing changes there.

## Signalling model (Firestore)

```
groupCalls/{groupCallId}
  hostUid, groupChatId, groupName, type: 'voice' | 'video',
  status: 'ringing' | 'ended',
  participants: [uids],            # incl. the host, max 5
  members: { uid: 'ringing' | 'joined' | 'declined' | 'left' },
  hands: { uid: true | false },               # raise hand
  micStates: { uid: 'muted' | 'on' },         # mic icon per tile
  reactions: { uid: { emoji, at, seq } },     # last reaction per user
  muteRequests: { uid: { by, at, seq } },     # host asks, user chooses
  muteResponses: { uid: { seq, status, at } },
  createdAt, endedAt

groupCalls/{id}/pairs/{pairId}     # pairId = 'pair_<a>_<b>', uids sorted
  from, to, offer, answer, attempt, createdAt

groupCalls/{id}/pairs/{pairId}/candidates/{candId}
  from, candidate, createdAt
```

`attempt` numbers the handshake (1 for the first offer). A failed
pair gets exactly one retry from the offerer: a fresh peer
connection and a fresh offer on the same pair doc with a bumped
`attempt` (and the old answer cleared). The answerer watches the
attempt and re-answers a new one; the offerer applies only answers
stamped with the attempt of its current offer. Same pairId, same
candidate subcollection, no glare — only the larger uid ever offers.

## How a call works

1. **Start** — from a real group chat header (👥 button, voice/video
   choice), the header 📞/🎥 buttons, or the Calls tab (real groups are
   listed with a 👥 button). The host's app gets mic/camera first, then
   creates the `groupCalls` doc (status `ringing`, host `joined`,
   everyone else `ringing`) and rings back for up to 45s. The sound
   stops after 45s, but the call stays open until the host taps End:
   one member joining is enough, and anyone can join late — there is
   no "no answer" end for group calls.
2. **Join** — every other member gets an incoming group-call prompt via
   `listenForIncomingGroupCalls` (same pattern as the 1:1 listener).
   **Join** marks them `joined` and they enter the mesh; **Decline**
   marks them `declined` and the call carries on without them.
   The prompt stays up until the host ends the call or the member
   taps Decline — there is no 45s auto-decline. After 45s only the
   ringtone stops; Join stays live. One member joining is enough:
   the call never waits for everyone.
   If the host hangs up first, the prompt dismisses and logs Missed.
3. **Mesh** — one peer connection per pair, so everyone hears/sees
   everyone. **Offerer rule:** for a pair, the member with the
   lexicographically larger uid creates the offer, once both members
   are `joined`; the other side answers any offer addressed to it.
   The non-offerer creates its peer connection as soon as the other
   member is `joined` (before the offer arrives), so a joined member
   always has a peer — and a media timeout — even while the pair is
   being set up. Each pair gets exactly one offer, no race.
4. **Media** — same ICE config as 1:1 (Google STUN + free OpenRelay
   TURN relay), but a **30s media-connect timeout per peer**
   (overridable via `window.KSRI_GROUP_MEDIA_TIMEOUT_MS`) — a group
   call runs several peer connections at once, and a pair that would
   connect at 20–30s must not be failed at the 1:1 mark of 15s.
   A peer that fails (timeout, ICE `failed`, or a `disconnected`
   that survives a 5s grace with an ICE restart attempt,
   `window.KSRI_GROUP_ICE_GRACE_MS`) gets **exactly one automatic
   retry** from the offerer: a fresh peer connection and a fresh
   offer (see the `attempt` field above). A second failure stays
   failed, honestly. A late connection clears the failure — the
   tile shows the video, not "Couldn't connect". Unlike a 1:1
   call, one dead peer does not end the call: its tile shows
   "Couldn't connect" and the rest carry on, and the "N of M in
   the call" count excludes failed peers. If no peer connects at
   all, one plain toast says so. Remote streams are attached per
   tile and explicitly played (`playRemoteMedia`).
5. **Leave / end** — a member leaving marks themselves `left`, closes
   their peer connections, and their tile disappears; the rest
   continue. The host's **End** sets status `ended`, which ends the
   call for everyone. Missed group calls are logged in Calls history
   as Missed; answered ones as Outgoing (host) / Incoming (member).

## In-call upgrades

- **Raise hand** — any participant toggles ✋; it shows on their tile
  and in the People list for everyone. The host can lower anyone's
  hand. A hand clears when its owner leaves/declines and dies with
  the call when the host ends it. Rapid toggles coalesce into one
  write at a time.
- **Reactions** — ❤️ 👍 👏 😂 🎉 float on the sender's tile on every
  screen for ~3s. One per 2s per user; `seq` (send time in ms)
  dedupes, and stale reactions are never replayed to a late joiner.
- **Pin / spotlight** — purely local: the pinned tile spans the top
  row on your screen only, no signalling. Unpin returns to the grid;
  a pinned participant leaving unpins automatically.
- **Request-mute** — host-only, and only ever a request: the
  participant gets a prompt and chooses Mute or Keep mic on. Nobody
  is force-muted. Mic state (🔇) shows on tiles and in People.
- **Add someone mid-call** — host-only. Candidates are group members
  not in the call (blocked people are never offered; contacts
  outside the group are not offered, as the rules require invitees
  to belong to the group chat). Re-inviting someone who declined or
  left flips them back to `ringing` and works under either ruleset.
  Adding a brand-new participant appends them (or swaps out someone
  who already left/declined, so the array never exceeds the mesh
  cap of 5) and needs the updated `firestore.rules`; until those are
  published the app says so plainly instead of pretending the invite
  went out. The invitee gets the normal incoming prompt; decline and
  no-answer (45s, invite stays open) are reported to the host.
  Existing peer connections are never restarted.
- **Scheduled call reminder** — Settings → Scheduled call reminders
  (or the group chat menu): pick a group, date/time, optional note.
  It is a local notification on your phone only — other members are
  not notified by the reminder. Tapping opens the group with a
  one-tap Start button. Permission denied means nothing is
  scheduled, and the UI says so.

All in-call signals ride the existing `groupCalls` doc as tiny
dotted-key patches, so they work under the live rules and the
prepared rules alike, need no new listener, and old clients ignore
the unknown fields. Only the mid-call add of a brand-new participant
changes `participants` and needs the rules publish (host-only, cap
5, group membership, blocked check, and a joined/ringing member can
never be swapped out).

## Screen

A tile per participant on the `#call-screen` overlay: remote video
tiles for video calls, avatar + name for voice calls, local preview,
mute / video-off / Hand / React / People / Add (host) / Chat / End
controls, and a "N of M in the call" count.
Tiles show who is ringing, who declined, who is connecting, and who
couldn't connect. A joined member whose pair is not set up yet shows
Connecting… — never a blank tile. Re-rendering re-attaches every live
remote stream with an explicit play.

## Firestore rules

`firestore.rules` has a `groupCalls` block mirroring the `calls`
rules: only participants can read/update, only the host can create,
`hostUid`/`groupChatId`/`participants` immutable; pair docs and
candidates readable/creatable only by the two parties of that pair.

The pairs rule and the pairs query must MATCH: the pair doc carries
a `parties` list `[from, to]` (written by `createGroupPair`), the
rule authorises with `request.auth.uid in resource.data.parties`,
and the listener queries `where('parties','array-contains', me)` —
the same shape as the groupCalls invites query (rule `uid in
participants` + array-contains query), which is what makes the
listen provable. A bare collection listen against an OR rule on
`from`/`to` is rejected by Firestore even when the only pair in the
collection is the user's own: the earlier `resource.data` from/to
rule fixed the read but left the bare query, so offers were still
written, answers never arrived, and no group video ever connected
(11 pairs, 0 answers, Dec 2026 — the newest call's pair, attempt 2,
offer present, answer null, 48 candidates all from the offerer).
The create rule pins `parties` to exactly `[from, to]` (size 2,
contains both), and the update rule keeps `parties` immutable. The
candidates below a pair may still `get()` the parent pair doc —
that doc is fixed by the query path. A pairs listener error is
toasted plainly ("Group call setup failed: …") instead of failing
silently. Pair docs written before this change have no `parties`
field and are unreadable under the new rule; they belong to ended
calls, so nothing live is affected.

**Publish required:** the rules must be published in the Firebase
console (Build → Firestore Database → Rules → paste `firestore.rules`
→ Publish) before real group calls work on the phones. Until then the
app gets "Missing or insufficient permissions" on group calls.

## Limits / honest notes

- Mesh means each phone sends one stream per other member: fine for
  2–5 people, not for large conferences.
- OpenRelay is a free shared TURN relay — it may be slower or
  occasionally unavailable; for production, swap it for your own
  TURN credentials (same place as the 1:1 calls, `newPeerConnection`).
  The retry above only helps a slow or flaky pair: if the relay
  itself is unreachable from a phone, pairs still cannot connect —
  check Settings → Test call connection on both phones.
- No push notifications: a member only sees the incoming prompt while
  the app is open (same as 1:1 calls).
- A real multi-phone group call has not been tested on real networks
  yet — it needs the APK on 3 phones and the published rules.
