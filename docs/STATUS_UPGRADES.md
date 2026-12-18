# Status upgrades — text statuses, Close friends, view receipts

Three additions to Ksri statuses (24h, one Firestore doc each), built
within the settled constraints: free Spark plan, Google-only sign-in,
no Storage, no FCM, no on-device AI. Backend/module/docs only in this
change; `app.js` integration (composer, viewer, settings UI) is the
coordinator's.

| Piece | Where |
|---|---|
| Pure helpers + honest copy | `www/status-upgrades.js` (`window.KsriStatusUpgrades`, Node `require`) |
| Firestore writes/listeners | `www/firebase.js` (`postStatus`, `listenToStatuses`, `recordStatusView`, `listenToStatusViews`, `setCloseFriends`) |
| Enforcement | `firestore.rules` (`statuses` match + `statuses/{id}/views` match) |

## Data model

```
statuses/{statusId} {
  userId,                       // owner uid
  text,                         // ≤500 chars; the whole content of a text status
  dataUrl,                      // small inline photo ≤200 KB, or null (text status)
  statusKind: 'photo'|'text',
  bg, font,                     // allowlisted style ids for text, else null
  visibility: 'Everyone'|'My contacts'|'Close friends'|'Nobody',
  visibleTo: [uid, …],          // audience snapshot as of posting (cap 500)
  createdAt, expiresAt          // serverTimestamp; expiresAt = +24h
}
statuses/{statusId}/views/{viewerUid} { uid, name, at }   // recorded views
users/{uid}.closeFriends: [uid, …]                        // cap 500
users/{uid}.statusVisibility                              // may now be 'Close friends'
```

Older status docs have no `statusKind`/`bg`/`font`; readers infer
(photo if `dataUrl`, else text) via `KsriStatusUpgrades.statusKind`.
Older builds ignore the new fields; a text status on an old build
shows as a text-only status with no styling, and a Close friends
status simply never syncs to it (its listener has no such branch).

## Text statuses

- Style is two **ids**, never raw CSS: `bg` from
  `TEXT_STATUS_BACKGROUNDS` (10 named gradients/solids) and `font`
  from `TEXT_STATUS_FONTS` (4 system-font stacks, no downloads).
- The allowlist exists in three places that must agree:
  `status-upgrades.js`, inline in `firebase.js` `postStatus`, and
  `firestore.rules`. Unknown ids fall back to `teal`/`classic` on the
  client and are refused by the rules, so a hostile doc cannot inject
  CSS. `textStatusStyleAttr(styleOrStatus)` rebuilds the inline style
  from the tables only; the caller still escapes the status text.
- `postStatus(text, null, { style: { kind: 'text', bg, font }, … })`
  stores `statusKind:'text'`, `dataUrl:null`. A post with no photo is
  a text status even without a style (the old text-only flow), with
  default styling. Text is capped at 500 chars client-side and in the
  rules; an empty text status is refused by the new rules.
- Text statuses work under the **old and build-131 rules too** (extra
  fields were never forbidden there) — only Close friends and views
  wait for the publish below.

## Close friends

- A fourth `statusVisibility` value. The audience is **snapshotted
  into `visibleTo` at posting time**
  (`KsriStatusUpgrades.audienceFor(visibility, { contacts, closeFriends, myUid })`),
  exactly like My contacts: adding someone later does not show them
  older statuses; removing someone does not take back statuses
  already posted (they expire within 24h). The UI must say this
  (`STATUS_COPY.closeFriendsNote`).
- Reads are enforced by the rules from the doc alone
  (`visibility == 'Close friends' && uid in visibleTo`), and the
  listener runs a matching branch query. The poster must be in the
  `uids` list passed to `listenToStatuses` for the branch to return
  their status, as with every branch.
- The list itself is stored by `KsriFirebase.setCloseFriends(uids)`
  on the own profile doc (`users/{uid}.closeFriends`, deduped, self
  excluded, cap 500, resolves with the stored list). Ordinary profile
  syncs never wipe it: `upsertUserProfile` only writes the key when
  the caller passes it, with merge. It can also be restored from
  `getUserProfile`/`listenToUserProfile` on a new phone.
- **Privacy limit, stated plainly:** profile docs are readable by any
  signed-in Ksri user (that is how people are found by phone/email),
  so the close-friends list is **not private** — anyone signed in who
  reads the profile can see who is on it. The app must show
  `STATUS_COPY.closeFriendsPrivacyNote` where the list is edited. The
  statuses themselves are still only readable by the snapshot
  audience; it is the list membership that is visible. (A private
  subcollection like `users/{uid}/blocks` would fix this; it was not
  part of this change.)
- An empty list means a Close friends status is visible to nobody
  else (`STATUS_COPY.closeFriendsEmpty` — warn before posting).

## View receipts ("seen by")

- When someone views a status, the app may record
  `statuses/{id}/views/{viewerUid} { uid, name, at }` via
  `KsriFirebase.recordStatusView(statusId, viewerName)` (merge write;
  re-viewing refreshes `at`).
- **Whether to record is the viewer's choice**, decided by
  `KsriStatusUpgrades.canRecordView({ mine, readReceipts })`: never
  for your own status, and **read receipts off ⇒ the view is not
  recorded** (the same switch as blue ticks). The rules cannot see
  that setting, so this half is client-enforced by design.
- The rules enforce the rest: a viewer can only write their own view
  doc, only on a status they could actually read (visibility +
  `visibleTo` checked against the parent doc, which is fixed by the
  path so the `get()` is evaluable), never on their own status, and
  not after expiry. Only the status owner can read the list
  (`KsriFirebase.listenToStatusViews(statusId, cb)`); the owner or
  the viewer can delete a view doc.
- **The owner's list is recorded views, not everyone who saw it.**
  Receipts-off viewers, offline views that never synced, views from
  old builds, and views recorded before the rules publish are all
  absent. The UI must say so (`STATUS_COPY.ownerViewsNote`,
  `viewerSummary()` labels the count "Seen by N").
- A failed receipt write must never block viewing: `recordStatusView`
  rejects and the caller catches silently. Likewise a failed views
  read shows "not available yet" (`STATUS_COPY.viewsUnavailable`),
  never "nobody viewed".
- Deleting a status does not cascade (Firestore): orphaned view docs
  become unreadable (the owner check `get()`s the missing parent and
  denies) but are not erased.

## Rules publish (one step covers build 131 + status)

The single `firestore.rules` in the repo contains both the build-131
controls (blocking, group roles/invites, only-admins messaging) and
these status rules. **One publish covers both:**

1. Firebase console → project `ksri-8974b` → Build → Firestore
   Database → **Rules**.
2. Replace the whole text with the repo's `firestore.rules`.
3. **Publish**, and watch for a compile error (the rules have not
   been emulator-validated — none is available here; they were
   checked by reading and brace balance only). If Publish reports an
   error, nothing changes: the previous rules stay live and the app
   keeps degrading as below. Report the exact error line.

### Degradation until published

| Feature | Old rules | Build-131 rules | New rules |
|---|---|---|---|
| Everyone / My contacts / Nobody statuses | works | works | works |
| Text statuses (style ids stored) | works | works | works |
| Posting a Close friends status | refused (create rule) — app must say so, not claim success | refused | works |
| Receiving Close friends statuses | branch query denied → treated as none, other statuses unaffected | same | works |
| Recording a view | denied, caller stays silent | denied | works |
| Owner's viewer list | read denied → "not available yet" | denied | works |
| Saving the close-friends list | works (own-profile write) | works | works |

## Phone proof (after the build + rules publish)

Needs two phones (owner + viewer), both on the new build, rules
published:

1. Post a text status in each background/font; it renders styled on
   both phones; a photo status still posts and renders as before.
2. Set status privacy to Close friends with only phone B on the
   list; post; B sees it, a third account (or B removed from the
   list before posting a second one) does not. Remove B after
   posting: B still sees that status until expiry (snapshot), and
   does not see the next one.
3. B views the status with read receipts **on** → owner sees B in
   "Seen by" with the time. B turns receipts **off**, views a fresh
   status → owner does not see B for it. Owner viewing their own
   status adds nothing.
4. Before publishing the rules (or on an old-rules project): posting
   Close friends shows an honest refusal, Everyone statuses still
   sync, and the viewer list says not available yet — never a fake
   success or a fake empty list.
5. Sign out/in (or second device): the close-friends list is still
   there; editing name/bio does not clear it.
