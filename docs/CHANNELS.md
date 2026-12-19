# Real Channels

WhatsApp-style broadcast channels, backed by Cloud Firestore. This is the
replacement for the fake local Channels removed on 2026-12-17 (they had
invented followers). **Nothing here is seeded, simulated, or counted
locally.** A channel exists only as a Firestore document, a follower only
as a follower document, and every count shown comes from those documents.

Code: `www/channels.js` (UI + pure helpers), the delimited CHANNELS
section in `www/firebase.js` (Firestore layer), and the `channels` match
in `firestore.rules`. The same rules publish also covers username
handles (`docs/USERNAME.md`) — one paste, one Publish.

## Placement

A **Channels section on the Status (Updates) tab**, below the status
lists — the same place WhatsApp puts channels. The floating pill nav is
unchanged (the Learn button just landed there; it is not crowded
further). Opening a channel or Discover uses a full-screen overlay in
the learning-screen pattern. The section renders from a hook at the end
of `renderStatus()` in `www/app.js`; listeners start lazily the first
time the Updates tab renders, so no Firestore quota is spent for people
who never open it.

## What it does

- **Create** a channel: name, description, colour + initials or an icon
  photo (small inline data URL, ≤150k stored chars), **public** (listed
  in Discover, anyone signed in can follow) or **private** (invite link
  only), and a **follower-list visibility** choice.
- **Admins post**: text, photo, voice note, or poll. Only admins can
  post — enforced in the rules, not just hidden in the UI. The owner
  can promote followers to co-admins and demote them again; admins can
  edit the channel and delete posts; only the owner can delete the
  channel.
- **Follow / unfollow**, with a real follower count (below).
- **Reactions** (❤️ 👍 😂 😮 😢 🙏) and **poll votes** for followers and
  admins. Each is stored under the voter's own uid on the post
  document, and the rules only let you change your own entry, so one
  person = one reaction / one vote and the counts are real. Tapping
  again removes yours.
- **Discovery**: browse/search public channels (client-side search over
  the newest 50 public channels — Firestore has no substring search),
  or join a private channel by pasting its invite link.
- **Mute** a channel: local to the phone (marked, sorted last, no
  new-post dot). Ksri has no push notifications for channels, so the UI
  says muting only affects this list — it does not pretend otherwise.
- **Blocked users**: if the channel owner has blocked you, the rules
  refuse your follow, reactions, votes, and post reads (even if you
  followed before the block). Channels whose owner *you* blocked are
  hidden on your phone.

### Deliberately not included

- **No view counts.** Counting views truthfully would mean recording
  every viewer — a per-viewer receipts/privacy choice like status
  seen-by — and a number that silently misses people (receipts off,
  offline) would be a fake metric. Omitted rather than faked.
- **No large media.** Photos and voice notes are stored inline in the
  post document under the same ~900k stored-character budget as chat
  photos (~675 KB decoded). There is no Firebase Storage on the free
  Spark plan, and P2P transfer needs one online peer, which a broadcast
  audience is not. Oversized media is refused with a plain sentence.
- **No post editing** (delete and repost), **no admin approval** for
  private channels (anyone holding the current invite token follows at
  once; reset/revoke kills old links), **no follower removal** by
  admins (blocking stops interaction; the follow itself stays counted,
  because it really happened).

## Data model

```
channels/{id}
  { name, description, icon (data URL ≤150k chars | null), color,
    visibility: 'public' | 'private',
    ownerUid, admins: [uid, ...] (owner included),
    followers: [uid, ...],            <- mirror, see below
    followerListVisible: bool,
    lastPostPreview, lastPostAt, createdAt, updatedAt }
channels/{id}/followers/{uid}   { uid, displayName, joinedAt }
channels/{id}/posts/{postId}
  { authorUid, authorName, type: 'text'|'photo'|'voice'|'poll',
    text (≤2000), dataUrl (inline ≤900k chars | null), voiceSecs,
    poll: { question, options: [{text}] } | null,
    pollVotes: { uid: optionIndex }, reactions: { uid: emoji },
    createdAt }
channels/{id}/private/invite    { token, updatedBy, updatedAt }
channels/{id}/joinRequests/{uid} { uid, token, displayName,
                                   status: 'pending', createdAt }
```

### The follower count, exactly

The **owner is an admin, never a follower document**, so the follower
count is exactly the number of documents in
`channels/{id}/followers`. The channel screen counts those documents
from the live listener.

The `followers` array on the channel document is a **mirror** of that
subcollection, written in the **same Firestore batch** as each
follow/unfollow, so the two can never half-land. It exists because the
read rule and the "my channels" / discovery queries must prove their
branch from `resource.data` alone — a rule that `get()`s a per-row
follower document makes list queries unprovable (the statuses lesson).
List rows show the mirror's length; the channel screen counts the
documents themselves. One exception: when the admin set the follower
list **private** and you are not an admin, the rules will not let you
list the follower documents, so the count shown is the mirror length
and the UI says the list is private. There is no stored counter field
anywhere — nothing increments a number that could drift.

Scale note: the mirror array lives in the channel document (1 MB cap),
so a channel tops out around tens of thousands of followers. That is
far beyond Ksri's family scale; if it ever mattered, the mirror would
move to a sharded design.

## Rules summary (`firestore.rules`, `channels` match)

- **Read channel**: public → any signed-in user; private → admins and
  followers only. The rule reads only `resource.data`, so
  `where('visibility','==','public')` (discovery) and
  `where('admins'/'followers','array-contains', me)` (my channels)
  each prove their branch — no composite index needed.
- **Create**: as yourself, `admins == [you]`, `followers == []`, all
  fields shape-checked (name/description/icon/colour allowlist/
  visibility), no extra fields.
- **Update** is five narrow branches: admin settings edit; owner-only
  admin changes (owner always stays, non-owner admins must be current
  followers — nobody is made admin sight-unseen); self-follow (add
  only yourself, only when eligible); self-unfollow (remove only
  yourself, always allowed); admin last-post preview. Nobody can add
  or remove anyone else, so followers cannot be invented.
- **Delete channel**: owner only. Subcollections are orphaned, not
  cascaded (Firestore never cascades); their rules `get()` the parent,
  so orphaned posts/followers become unreadable. They are not erased —
  the same honest caveat as status view receipts.
- **Followers**: create/update only your own doc, only when eligible
  (public channel, or private with a valid invite proof; never when
  the owner blocked you). Read: admins, yourself, and — only if the
  admin left the list visible — anyone who can read the channel.
  Delete: your own only.
- **Posts**: read exactly as the channel reads (parent fixed by path,
  so the list query is evaluable), except someone the owner blocked
  cannot read posts. Create: admins only, as yourself, media
  type/size/regex-checked, poll shape-checked, reactions/votes start
  empty. Update: followers/admins only, only `reactions`/`pollVotes`,
  and only your own key in each map (allowlisted emoji / in-range
  option index, or removal). Content can never be rewritten. Delete:
  admins.
- **Private invite**: token (128-bit, hex) in
  `channels/{id}/private/invite`, admins only — never on the
  channel document. Joining writes `joinRequests/{myUid}` carrying the
  token; creating it validates the token against the private doc, and
  the follow branches re-check it against the *current* token, so
  resetting/revoking kills old links. A non-follower cannot read a
  private channel's name before joining — the rules do not allow it,
  and the UI does not pretend to show it.
- **Blocking**: `blockedBy(ownerUid, actor)` gates follow, follower-doc
  creation, post creation (a blocked co-admin), post reads, reactions
  and votes. Unfollowing is always allowed.

The same file also adds the **username rules** (owned here for this
build; UI in `www/username.js`): `usernames/{handle} { uid, createdAt }`,
signed-in read, create only while unclaimed and only as yourself with
the handle format + reserved words validated in the rules
(`validUsernameHandle`, matching `www/username.js`: 3–20 chars,
`^[a-z][a-z0-9_]{2,19}$`, no trailing/doubled underscore, nothing
starting with `ksri`), delete your own only, update denied (change =
delete + create), and `createdAt` pinned to `request.time` so the
30-day handle-change cooldown measured from it cannot be backdated. The profile `username` field on `users/{uid}` is
validated with the same function (null/absent always allowed, so
existing profiles and profile edits keep working).

All previously live rules content is unchanged apart from the header
comment, the added summary bullets, the `validUsernameHandle` helper,
and the additive `username` check on profile writes. Existing chats,
calls, statuses and groups work under the live rules and the new file
alike.

## Degradation until the rules are published

The live rules have no `channels` or `usernames` match, so every
channel read/write is denied. The Channels section then shows one
honest state — *"Channels need the latest Firestore rules published
before they work. Nothing is shown until then — Ksri does not invent
channels or followers."* — with a Retry button. Create/Discover lead
to the same message. No channel, follower, post, or count is faked to
fill the gap, and nothing else in the app is affected.

After hadhvik publishes the updated `firestore.rules` once (Firebase
console → Firestore Database → Rules → paste → Publish), Channels and
usernames both start working; Retry (or reopening Updates) picks it up.

## Verification and limits

- No Firestore emulator is available in this environment, so the rules
  were **balance-checked and read line by line**, not executed. The
  query shapes deliberately copy proven patterns from this codebase
  (chat `participants` array-contains, status branch queries,
  parent-`get()` subcollection reads, group invite proof).
- Unit/harness tests pin the pure logic and rendered handlers
  (create/post/follow/unfollow/react/vote, real counts, private invite
  parsing, admin-only posting, rules-pending rendering).
- **Phone proof still needed** (two phones, after the rules publish):
  create a public channel on phone A, post text/photo/voice/poll;
  discover + follow from phone B, check the follower count on both;
  react and vote from B and see counts on A; unfollow; create a
  private channel, share the invite link, join from B, reset the link
  and confirm the old one fails; block B and confirm follow/react are
  refused; mute; delete a post and the channel.

## Write-path audit (2026-12-19)

Client writes audited field-by-field against the published rules
(create/post/follow/unfollow/react/vote/invite/join-request).
Fixes, client-only, no rules change:

- Voice posts: Android WebView MediaRecorder mime
  (audio/webm;codecs=opus) produced data URLs neither the client
  check nor the rules regex accepts — every voice post would be
  refused. MIME parameters are now stripped before validation.
- Re-follow/re-unfollow: if the followers mirror already (or no
  longer) lists me, arrayUnion/arrayRemove changes nothing and
  the rules' self-follow branches deny the whole batch as
  permission-denied. Follow/unfollow now pre-check the mirror
  and write only the follower doc when already in that state.
- Poll create refuses client-side when question/options would
  fail the rules, instead of dying as permission-denied; vote
  index is floored to the int the rules require.
- Write errors are classified truthfully (denied / offline /
  conflict / quota / auth / precondition / unknown) with the
  real error code in a Details suffix.

## Create/post resilience (2026-12-19)

Creating "AI Updates" on build 137 appeared to do nothing: the
create write shape matched the published rules exactly, but
`addDoc` resolves only on server commit, so on a wedged
Firestore connection the promise hung with no feedback, and
repeated taps could queue duplicate channels. Channel create
and post now use client-generated ids (one id per attempt, kept
across retries so a retry can never duplicate), a 15s timeout
reported truthfully as `channel/unconfirmed` ("may still go
through — trying again will not duplicate it"), one retry on
aborted/unavailable/deadline-exceeded with an already-landed
check, and double-tap guards with "Creating the channel…" /
"Posting…" feedback. Follow/unfollow writes are timeout-wrapped
the same way. No rules change.

Duplicate cleanup: channels created by repeated taps before
idempotent create can be removed from the Channels section —
when owned duplicates (same name/description/visibility) with
no posts and no followers exist, a banner offers one-tap
deletion keeping the oldest copy, after a confirmation naming
the count. Duplicates with posts or followers are skipped by
the helper and deleted manually from channel info (owner-only
Delete channel).


## Duplicate-delete hang fix (2026-12-19)

`F.deleteChannel` was a bare `deleteDoc`: on a wedged Firestore
connection its ack never resolves, so the sequential duplicate
cleanup stuck on the first of 18 deletes with no feedback and
the in-flight guard never reset ("Unable to delete"). Rules
already allow owner delete of the channel doc; subcollections
orphan unreadably. Fix: delete (and post delete) timeout-wrapped
with one transport retry, `channel/unconfirmed` on timeout;
duplicate cleanup runs independent concurrent deletes with
progress, per-channel success/unconfirmed/failed counts and a
classified Details code; banner updates as copies drop; oldest
copy always kept. Manual channel delete shares the path.
