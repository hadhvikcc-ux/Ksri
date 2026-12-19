# Call links

A shareable link anyone signed in to Ksri can use to join a
group-call mesh, WhatsApp call-link style. Create one from the
**Calls tab → Call link** or from a **group's info → Call link**,
share it as text (WhatsApp, SMS, anywhere), and whoever taps
Start/Join first hosts that session; later holders join the same
call. Any subset works — one joiner is enough, late joins are fine
while the host keeps the call open, and the mesh cap of **5 people**
is preserved in the client and re-checked in the rules.

## Honest limits (also stated in the UI)

- **No guest or web join.** Joiners need the Ksri app signed in with
  Google. The link opens nothing in a browser.
- **No deep-link handling exists in the app** (no `appUrlOpen`
  listener, no Android intent filter for `ksri://`), so tapping the
  link in another app does not open Ksri. The share text tells the
  recipient to open Ksri → Calls → Call link → Join with a link and
  paste it. Sharing itself uses the system share sheet / clipboard.
- Joining a call **never joins a group chat**, even for a link
  created from a group. The group name is only the call's label.
- Revoking or resetting a link stops **new** joiners; anyone already
  in a call stays in it. The link pointer may still name an ended
  session afterwards — the next Start/Join simply starts a fresh
  session, which the rules only allow once the old one has ended.
- A session whose host vanished without ending (app killed, phone
  off) stays `ringing` with its members marked left/joined as they
  were. A link holder joining it swaps into a left/declined slot
  when the array is full; if nobody is actually there, they wait in
  an empty call and can leave — Ksri does not invent participants.
- Whoever starts a session hosts it (End ends it for everyone),
  even if they do not own the link. The link owner controls the
  link, not a session someone else started.

## Data model

```text
callLinks/{token}   { ownerUid, ownerName, groupChatId (or null),
                      groupName, type: 'voice' | 'video',
                      expiresAt (Timestamp | null = never),
                      revoked, activeGroupCallId (or null),
                      createdAt, updatedAt }
groupCalls/{id}     …existing mesh doc, plus callLinkId = token
                      for link sessions (groupChatId stays null)
```

The token is 128-bit random hex (`crypto.getRandomValues` or the
create is refused — never `Math.random`) and **is** the doc id, so
knowing the link `ksri://call/<token>` is the capability. It is
visible to call participants on the session doc (`callLinkId`), so
anyone in the call can re-share the link from the in-call
**Share link** button — the same as WhatsApp. Reset/revoke is the
owner's kill switch.

Expiry is chosen at create (never / 1 hour / 24 hours / 7 days) and
can be changed later; it is stored as a Firestore `Timestamp` so the
rules enforce it against `request.time` (capped at 90 days out).

## Join/start flow

1. Start/Join re-reads the link fresh: missing → "not found",
   revoked/expired are named, a link whose owner you blocked is
   refused until you unblock them.
2. If the link points at a `ringing` session, the holder reads that
   session doc (the rules allow exactly that one read for a live
   link), checks the cap, grants microphone/camera **first**, then
   self-adds as `joined` (`joinGroupCallWithLink`, via
   `joinGroupCall`'s `beforeJoinedWrite`). Media-first means a
   denied camera leaves no ghost slot, and joining as `joined`
   directly means your own phone never sees an incoming prompt for a
   call you chose to join. The mesh then pairs you with everyone
   already joined, exactly like a group call.
3. If there is no live session, the holder starts one
   (`startCallLinkSession`): host alone in `participants`, then the
   link's `activeGroupCallId` pointer is moved to it. The pointer
   write is the race arbiter — the rules only let it move while no
   live session is pointed at, so two people tapping Join at once
   cannot split the call: the loser is denied, ends their empty
   session, and joins the winner's.
4. A denied self-add is classified by re-reading link + session:
   revoked / expired / full (5 active, no left slot) / ended are
   named; a participants race retries once on the fresh list;
   anything else is the honest needs-rules state. Every error keeps
   its Details code.

Reset creates a new token with the same settings (keeping a
still-future expiry instant) and then revokes the old one; if the
revoke half fails, the UI says the old link may still work instead
of claiming otherwise.

## Rules (firestore.rules)

- `callLinks/{token}`: token shape checked; signed-in `get` by
  token, owner-only `list` (query `ownerUid == me` proves it, so
  links cannot be enumerated); owner-only create/update/delete with
  field shape checks (name/type/expiry caps, `revoked` starts false,
  pointer starts null, timestamps pinned to `request.time`, a named
  group must be one the creator belongs to). The one non-owner write
  is the session pointer, only to a ringing session the writer hosts
  that names this token, only while no live session is pointed at,
  and only on a live (not revoked/expired) link.
- `groupCalls` create: a link session may start with the host alone
  when it names a live link, keeps `groupChatId` null, and matches
  the link's call type. Normal group calls still need host + at
  least one invitee.
- `groupCalls` read: participants, plus a holder reading the one
  live session their link points at.
- `groupCalls` update: the existing participant branch (now also
  pinning `callLinkId` immutable), plus `linkJoinUpdate` — a
  non-participant holder adds **only themselves** as
  `ringing`/`joined`, only left/declined participants may drop out
  (slot swap), array stays within the cap of 5 and distinct,
  host/group/type/link/status untouched, link live and pointing at
  this call, host has not blocked the joiner.
- Host mid-call adds now require only the **added** people to be
  group members (previously the whole array), so a link joiner who
  is not in the group cannot break a later host add.

## Before the updated rules are published

The live rules have no `callLinks` match and no link branches on
`groupCalls`, so every call-link read/write is permission-denied.
The UI shows one honest state — "Call links are not available yet.
This needs the updated Firestore rules published first…" with the
Details code and a Retry button — and invents no link, list or
success. Chats, calls and groups are untouched. Publishing this
repo's `firestore.rules` (one paste, covering call links + pinned
messages together) turns the feature on; no app update is needed
after that.

## Phone proof steps

After publishing the updated rules and updating both phones:

1. Phone A: Calls → **Call link** → Create (voice, expires in
   24 hours). Copy/Share the link to phone B over WhatsApp.
2. Phone B: copy the link text, Ksri → Calls → Call link → Join
   with a link → paste → **Join call**. B starts the session and
   waits; A taps **Start or join call** on the link and joins B's
   session (whoever starts first hosts). Audio connects both ways;
   repeat with a video link and check tiles.
3. While in the call, use **Share link** to send it to a third
   phone; they join the same mesh. Fill to 5 people; a 6th holder
   gets the "already has 5 people" message, and can join after
   someone leaves.
4. Owner revokes the link mid-call: people in the call stay; a new
   holder pasting the link gets "revoked". Reset instead: old link
   stops working, new link joins/starts normally.
5. Create a link expiring in 1 hour (or save a short expiry on an
   existing link and wait / use a test link): after expiry, Join
   says the link has expired, even though the text still parses.
6. Create a link from a group (Group info → Call link) and have a
   non-member join the call: they are in the call but **not** added
   to the group chat.
7. Before publishing the rules (or on a build against the old
   rules): Calls → Call link shows the needs-rules state with
   Retry, and creating/joining invents nothing.
