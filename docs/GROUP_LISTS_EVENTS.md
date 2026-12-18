# Shared group lists & events

A shared list ("Shopping") and a group event ("Family dinner, Sat
7 pm — RSVP") that live inside a chat. Everyone in the chat sees
the same card in the message stream; ticks and RSVPs update live
on every phone through the existing message listener. Works in
groups and in 1:1 chats (a shared shopping list with one person is
the same feature), and locally in Notes to Self.

Code: `www/group-lists.js` (loads before `app.js`, publishes
`window.KsriGroupLists` plus the inline-onclick globals). Pure
operations are exported for Node tests, like
`learning-practice.js`.

## Data model — special message types, no new collection

Modelled on polls. Each list/event is ONE message in
`chats/{id}/messages`:

```
type: 'groupList'
text: '📋 Shopping — shared list (3 items)'     <- summary, see below
groupList: {
  v: 1, title, closed, closedByUid/Name/At, createdByName,
  items: {                       <- MAP keyed by item id
    iabc123: { text, done, doneByUid, doneByName, doneAt,
               addedByUid, addedByName, addedAt,
               deleted, deletedByUid, deletedByName, deletedAt,
               updatedAt }
  },
  metaUpdatedAt, updatedAt, updatedByUid, updatedByName
}

type: 'groupEvent'
text: '📅 Family dinner — Sat 20 Dec 2026, 7:00 pm · Home'
groupEvent: {
  v: 1, title, startsAt (epoch ms), place, note,
  cancelled, cancelledByUid/Name/At, createdByName,
  rsvps: { uid: { status: 'yes'|'no'|'maybe'|'cleared', name, at } },
  metaUpdatedAt, updatedAt, updatedByUid, updatedByName
}
```

Caps: title 80 chars, item 200, 50 initial items, 200 items per
list, place 120, note 300 — a full list is a few tens of KB, far
under the 1 MB document limit. All incoming data is sanitised
(bounded lengths, `[A-Za-z0-9_]` map keys, finite timestamps)
before rendering or writing back.

## Rules analysis — no rules change, works old and new

* Create is a normal message create: participant-as-self, so the
  build-131 blocked-DM and only-admins restrictions apply exactly
  as for a poll. The client guard (`guardCanSend`) matches.
* Updates write ONLY the `groupList` / `groupEvent` field, which
  is not in the build-131 update denylist (`text`, `edited`,
  `deleted`, `type`, `senderId`, `createdAt`, `replyTo`, file
  fields, `viewOnce`, live-location/P2P ids, …). Non-senders may
  therefore tick/RSVP/edit, exactly as poll votes worked under
  the old rules. Nothing here needs the new rules published, and
  nothing breaks when they are.
* `deletedFor` / `deliveredBy` / `readBy` are never touched by
  this module, so delete-for-me, delete-for-everyone (renders
  "This message was deleted") and receipts behave as for any
  message. View-once never applies (the flag is never set).
* A member who leaves or is removed simply stops receiving the
  chat's messages — lists/events go with the chat, as with polls.

## Concurrency — per-entry dotted-path updates

Items and RSVPs are maps, and every change writes only the
touched entry via a dotted field path through the existing
`KsriFirebase.updateMessageFields`:

```
{ 'groupList.items.iabc123': { …whole item… },
  'groupList.updatedAt': …, 'groupList.updatedByUid': … }
{ 'groupEvent.rsvps.<uid>': { status, name, at }, … }
```

* Two people ticking **different** items at the same moment:
  both writes land; neither overwrites the other. There is no
  whole-list last-write-wins. Same for two different RSVPs, and
  for an add racing a tick.
* Two people changing the **same** item (or one person RSVPing
  from two phones) in the same moment: last server write wins
  for that one entry, and who/when come from the winning write.
  This is the honest limit without transactions — and
  transactions were rejected because they require a connection,
  while dotted-path updates queue offline under Firestore
  persistence.
* Deletes are tombstones (`deleted: true`, with who/when), and a
  cleared RSVP is a `status: 'cleared'` tombstone, so a delete
  racing a tick cannot resurrect the item on other phones.
  `mergeListData` / `mergeEventData` implement the same
  per-entry, tombstone-wins-ties merge for any local
  reconciliation and are unit-tested.
* Before writing, handlers re-read the message from
  `chat.messages`, which the live listener keeps current — so
  the patch is always computed from the latest known state.

Optimistic UI: the change renders immediately; if Firestore
later refuses the write (rules/membership), the change is undone
on this phone (only if nothing newer replaced it) and a plain
toast says so. Poll votes are best-effort silent; lists/events
are not, because a tick that silently vanishes looks like a lie.

## Who may do what

| Action | Who |
|---|---|
| Create list/event | Anyone who may send (`guardCanSend`): not in a blocked DM; in an only-admins group, admins only |
| Tick / untick, RSVP | Every participant — participation, like poll votes and reactions. Includes only-admins non-admins. Not in a blocked DM (mirrors reactions), not in a restored read-only copy, not on a closed list / cancelled or past event |
| Add item, delete item | Content, follows the send rule (only-admins: admins only). Delete is further limited to the item's adder, the list creator, or a group admin |
| Rename, close/reopen, clear completed | List creator or group admin (and the send rule) |
| Edit / cancel event | Event creator or group admin (and the send rule) |
| Set reminder | Anyone who can see the event — it is local to their phone |

The UI states the only-admins split where it applies ("Only
admins can add items in this group — everyone can tick them
off", "…everyone can still RSVP"). Note the rules themselves
cannot enforce the content/participation split for updates (any
participant may write `groupList`); the split is client-enforced,
like block enforcement in shared groups. A modified client could
add items in an only-admins group; it could equally vote, react,
or rewrite a poll today.

## Offline

Firestore is initialised with `persistentLocalCache`, so creates
and dotted-path updates queue on the phone and sync on reconnect.
When `navigator.onLine` is false the toast says "Saved on this
phone — will sync when you are back online" — never "synced".
There is no existing offline banner in the app to reuse; the
half-typed "add item" text is preserved across listener
re-renders so a sync echo cannot eat it.

## Old clients (build ≤132) and the summary text

Unknown types fall through `messageHtml` to the plain-text
branch, so `text` carries a human summary written at creation:
"📋 Shopping — shared list (3 items)", "📅 Family dinner — Sat
20 Dec 2026, 7:00 pm · Home". Chat-list previews, notifications
(`lastMessage`), in-chat search and backups all show it; backups
coerce unknown types to text, so a restored copy keeps the
summary line (the live card does not restore — acceptable, and
restored copies are read-only anyway).

The summary is **never rewritten**: only the sender may edit
`text`, and this module does not touch it even for the creator
(a rules refusal would fail the whole rename/edit). So after a
rename or a time change, old builds keep showing the original
summary while new builds show the live card. Stated honestly;
updating the other phone fixes it.

## Event reminders — this phone only

`@capacitor/local-notifications`, the scheduled-call-reminder /
daily-word pattern: permission check-then-request, nothing stored
unless scheduling succeeded, cancel-first with a fixed
notification id per event (band 760000; call reminders 740000,
daily word 750000) so re-setting replaces instead of stacking.
Lead times: at start / 15 min / 1 hour / 1 day before; if the
lead time already passed but the event has not, it reminds in
about a minute and says so. Entries persist in localStorage
(`ksri_group_event_reminders_v1`), separate from app state.

Wording everywhere: "Ksri reminds you, on this phone only —
nobody else is notified by your reminder. Each person sets their
own from the event card." There is no FCM/server send, as with
call reminders. If the event is edited or cancelled on another
phone, `refreshGroupEventRemindersForChat` (called from the
message-listener hook and when the overview opens) reschedules
or clears my reminder; a reminder whose message is outside the
loaded history window is left alone rather than guessed at.
Tapping the notification clears it and jumps to the event card.
`startsAt` is an epoch instant; each phone renders it in its own
local time.

## Integration hooks (coordinator)

All of these were applied to a scratch copy and verified (static
assertions + real-harness snippet, 9/9 new checks pass).

1. `www/index.html` — script tag before `app.js`, and a composer
   button after the Poll button:

```html
<script src="group-lists.js"></script>
<script src="app.js"></script>
```

```html
<button class="icon-btn" title="Lists and events" onclick="openGroupListsMenu()"><svg class="ic"><use href="#i-check-square"/></svg></button>
```

2. `www/app.js` — render hook in `messageHtml`, directly after
   the poll line:

```js
else if (m.type === 'poll') body = pollHtml(chat, m);
else if ((m.type === 'groupList' || m.type === 'groupEvent') && window.KsriGroupLists) body = window.KsriGroupLists.groupListsMessageHtml(chat, m);
```

3. `www/app.js` — `mapRealMessage`: carry the fields (after the
   `poll:` line). Without this the listener strips them:

```js
groupList: d.groupList || null, groupEvent: d.groupEvent || null,
```

4. `www/app.js` — chat-list preview in `chatRow` (after the poll
   preview line):

```js
else if ((lm.type === 'groupList' || lm.type === 'groupEvent') && window.KsriGroupLists) preview = window.KsriGroupLists.groupListsPreview(lm);
```

5. `www/app.js` — chat menu entry in `openChatMenuFor` (after
   "Add a task for this chat"):

```js
'<button class="menu-item" onclick="closeModal();openGroupListsOverview(\'' + id + '\')">' + ic('check-square') + ' Lists &amp; events</button>' +
```

6. `www/app.js` — group/contact info entry: extend `closeBtn`
   in `openChatInfoFor`:

```js
var closeBtn = chatMediaButtons(chat) +
  (chat.real ? '<button class="btn-outline" onclick="openGroupListsOverview(\'' + id + '\')">' + ic('check-square') + ' Lists &amp; events</button>' : '') +
  '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>';
```

7. `www/app.js` — notification tap route in
   `registerNotifTapListener` (after the daily-word line):

```js
else if (x && x.kind === 'group-event' && state.user && window.KsriGroupLists) window.KsriGroupLists.openGroupEventReminder(x);
```

8. `www/app.js` — reminder refresh in `startRealMessages`,
   right after `mergeChatMessages(chat, mapped);`:

```js
if (window.KsriGroupLists) window.KsriGroupLists.refreshGroupEventRemindersForChat(chat);
```

9. `www/app.js` — message menu: a list/event must not be
   text-edited (would desync the summary) or forwarded (would
   fork the shared state). In `openMessageMenu`, add
   `&& m.type !== 'groupList' && m.type !== 'groupEvent'` to the
   Edit condition, and wrap the Forward button in
   `(m.type !== 'groupList' && m.type !== 'groupEvent' ? … : '')`.

10. `www/firebase.js` — **required**: `sendChatMessage`
    whitelists `extra` fields, so without this the card data is
    silently dropped on create. After the `extra.poll` line:

```js
/* Shared lists & events: state lives in one custom field each,
   updated by participants via updateMessageFields dotted paths. */
if (extra && extra.groupList) data.groupList = extra.groupList;
if (extra && extra.groupEvent) data.groupEvent = extra.groupEvent;
```

    Optional but recommended (lets the creator's chosen reminder
    schedule immediately instead of "tap Remind me on the card"):
    return the new message id. Change the end of
    `sendChatMessage` from

```js
        updatedAt: fs.serverTimestamp()
      });
    });
```

    to

```js
        updatedAt: fs.serverTimestamp()
      }).then(function () { return ref && ref.id ? ref.id : null; });
    });
```

    Existing callers ignore the return value. No
    `lastMessage` label change is needed: the summary text is
    already the label. `updateMessageFields` already exists and
    is sufficient for every update; no other firebase.js change.

11. `www/styles.css` — append the `.gl-*` block (full text in
    the coordinator report; uses only existing theme variables,
    so dark mode follows).

12. Tests: `run('www/group-lists.js');` before
    `run('www/app.js');` in `tests/real-harness.js`, plus the
    snippets in `/tmp/ksri-snippets/lists-tests.js` (section A+B
    → `tests/ksri.test.js`, section C → `tests/real-harness.js`).

No `firestore.rules`, `package.json`, plugin, or workflow change.
`@capacitor/local-notifications` is already a dependency.

## Limitations / phone proof still needed

* Two-phone sync: create on one phone, tick/RSVP/add on the
  other, watch both cards update without reopening the chat.
* Concurrent tick: both phones tick different items at once
  (both must survive), then the same item (one winner, who/when
  consistent on both).
* Only-admins group, before and after the build-131 rules are
  published: member cannot create/add, can tick/RSVP; admin can
  do all. Also a blocked DM (no create, no tick/RSVP).
* Reminder firing with the app closed, permission denied path,
  event edited/cancelled on the other phone clearing my
  reminder, tap opens the chat on the card.
* Offline: tick in aeroplane mode (toast must say "will sync"),
  reconnect, other phone receives it.
* Old build (≤132) in the same group shows the summary bubble;
  after a rename its summary is stale (known, documented above).
* Overview only sees messages loaded on this phone (newest 100
  plus paged older); a list older than that is reachable by
  scrolling, not from the overview. The overview copy says so.
* Names on ticks/RSVPs are stored at write time; if someone
  renames themselves later, old ticks keep the old name.
