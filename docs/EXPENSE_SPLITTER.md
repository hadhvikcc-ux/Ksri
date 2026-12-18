# Family expense splitter

A shared expense tracker ("Goa trip", "Home expenses") that lives
inside a chat. Everyone in the chat sees the same card in the
message stream; expenses, balances and settle-up suggestions update
live on every phone through the existing message listener. Works in
groups and in 1:1 chats, and locally in Notes to Self.

**Tracking only.** Ksri never moves money and has no payment
integration (no UPI, no bank, no wallet). People pay each other
outside the app — cash, UPI, bank transfer, their choice — and tap
**Mark settled** to record that it happened. Every screen that
records a settlement says this.

Code: `www/expenses.js` (loads before `app.js`, publishes
`window.KsriExpenses` plus the inline-onclick globals). Pure
operations are exported for Node tests, like `group-lists.js`.

## Data model — special message type, no new collection

Modelled on polls and shared lists. Each splitter is ONE message in
`chats/{id}/messages`:

```
type: 'expenseSplit'
text: '🧾 Goa trip — expense split (INR)'      <- summary, see below
expenseSplit: {
  v: 1, title, currency: 'INR'|'USD'|'EUR'|'GBP'|'AED',
  entries: {                        <- MAP keyed by entry id
    eabc123: {
      kind: 'expense'|'settlement',
      amountPaise,                  <- integer minor units, > 0
      paidByUid, paidByName,
      shares: { uid: paiseInt },    <- who owes what; sums to amount
      note, category, date,         <- date is 'YYYY-MM-DD'
      createdByUid/Name, createdAt,
      editedByUid/Name, editedAt,
      deleted, deletedByUid/Name, deletedAt,   <- tombstone
      updatedAt,
      history: [ { byUid, byName, at,
                   action: 'added'|'edited'|'deleted'|'settlement',
                   summary } ]      <- capped at 20, oldest dropped
    }
  },
  names: { uid: displayName },      <- snapshots, see below
  createdByUid/Name, createdAt,
  updatedAt, updatedByUid, updatedByName
}
```

`text` is a human-readable summary written once at creation, so old
builds, chat-list previews, notifications, search and backups show
something sane. Only the sender may edit `text` under the rules, and
this module never rewrites it, so the summary can go stale if the
splitter could be renamed (it cannot, in v1 — title and currency are
fixed at creation; start a new splitter for a new trip/currency).

All shared state sits in the ONE custom field `expenseSplit`,
updated by any participant through
`KsriFirebase.updateMessageFields`. No new Firestore collection and
**no rules change**: the message-update rule only protects a
denylist of fields (`text`, `type`, `senderId`, `createdAt`, …), so
`expenseSplit` is writable by non-senders exactly like `poll` votes
and `groupList` items. Works under both the old and the new rules,
including before the build-131 rules are published.

`names` snapshots the display name of everyone an entry touches
(written one dotted path per uid, `expenseSplit.names.<uid>`), so
balances can still name someone who only ever appears inside
`shares`, or who has since left the group. For people still in the
chat, the live profile name (`groupPeerName` / `realUserCache`)
wins over the snapshot at render time.

Caps (enforced in the pure layer and again in the sanitiser):
300 entries per splitter including tombstones, 64 participants per
entry, title 80 chars, note 120, category 30, amount at most
1,000,000,000 minor units (₹1 crore / $10M) per entry, history 20
per entry. A full splitter tells people to start a new one.

## Money maths — integer paise, always

No float ever touches a balance.

- **Parsing.** `parseAmountToPaise` turns what a person types
  (`1,200`, `1200.5`, `₹1,200.50`, `Rs. 500`) into integer paise by
  string arithmetic, never float multiplication. More than 2
  decimal places, negatives, zero and junk are refused, not rounded.
- **Formatting.** `formatMoney(paise, currency)` renders
  `₹1,200.50` (Indian digit grouping for INR, `₹12,34,567.89`;
  whole amounts drop the `.00`; negatives put the sign outside,
  `-₹250`).
- **Equal split.** `equalShares(amount, uids)`: everyone gets
  `floor(amount / n)`; the leftover paise (`amount % n`, always
  fewer than `n`) go one each to the first participants in
  **sorted-uid order**. Deterministic on every phone: ₹100 split
  3 ways is always 34/33/33 to the same people, and shares always
  sum to the amount exactly.
- **Custom shares** must be non-negative whole paise (zero is
  allowed — included but owes nothing) and must **sum to the amount
  exactly**, or the entry is refused with both totals shown. There
  is no silent rounding or "adjust the last person".
- **Balances.** For each live (non-deleted) entry:
  `net[paidBy] += amount`, `net[shareUid] -= share`. Positive =
  the group owes them, negative = they owe the group. Because every
  entry's shares sum to its amount, **balances always sum to
  exactly zero**. Everyone who appears in any entry is listed, even
  at zero, so "all settled" is visible. Sorted biggest creditor
  first, then name, then uid.
- **Settlements use the same formula.** A settlement entry is
  `paidBy = payer-back`, `shares = { receiver: amount }`. Applying
  the balance formula moves the payer's net up by the amount (debt
  shrinks) and the receiver's net down (credit shrinks) — exactly a
  payback. **Mark settled** simply adds a settlement entry; nothing
  is deleted or rewritten. Deleting a settlement (tombstone) is how
  a mistaken Mark settled is undone.
- **Settle-up minimisation.** `settleUp` greedily matches the
  largest debtor with the largest creditor for
  `min(|debt|, credit)`, ties broken by uid. Each suggested payment
  zeroes at least one person, so `n` people with non-zero balances
  need at most `n − 1` payments, and every phone suggests the same
  payments. (Greedy is not guaranteed globally optimal in exotic
  cases; it is the standard, predictable choice and always within
  the `n − 1` bound.)

Worked example: Asha pays ₹900 dinner split Asha/Bala/Chandu
equally, Bala pays ₹100 cab with custom shares Asha ₹70 / Bala ₹0 /
Chandu ₹30. Nets: Asha `+900 − 300 − 70 = +₹530`, Bala
`+100 − 300 − 0 = −₹200`, Chandu `−300 − 30 = −₹330`. Sum zero.
Settle-up suggests 2 payments: Chandu → Asha ₹330, Bala → Asha ₹200.

## Editing, deleting, history

- **Edit** (expenses only): amount, paid-by, participants, shares,
  note, category and date can change. Changing only the amount
  re-splits equally among the existing share holders; supplying
  participants re-splits equally among them; supplying custom
  shares validates the exact sum. `editedByUid/Name/At` is stamped
  and a history entry records `Edited: <before> → <after>`.
- **Settlements cannot be edited** — delete and re-record, so the
  payback history stays truthful.
- **Delete** is a tombstone (`deleted: true` plus who/when and a
  history entry), for either kind. The entry stays in the map so a
  racing edit cannot resurrect it; balances stop counting it.
- Every add/edit/delete/settlement appends to the entry's
  `history` (capped at 20). The overview shows who added/edited an
  entry and how many changes are recorded.

## Concurrency

Entries are a map and every write is a dotted-path patch touching
only what changed:

```
{ 'expenseSplit.entries.<id>': {…entry…},
  'expenseSplit.names.<uid>': 'Name',          (only if changed)
  'expenseSplit.updatedAt': …, 'expenseSplit.updatedByUid': …,
  'expenseSplit.updatedByName': … }
```

- Two people **adding** expenses at the same moment both survive —
  disjoint entry paths, no whole-splitter last-write-wins.
- Two people editing/deleting the **same** entry in the same moment
  resolve last-write-wins for that one entry; its history array
  travels with the winning write, so a lost concurrent edit also
  loses its history line (accepted, same as list items).
- A delete racing an edit cannot resurrect the entry on other
  phones (tombstone; `mergeExpenseSplit` also lets a tombstone win
  ties when reconciling a stale local copy).
- Dotted-path updates queue offline under Firestore persistence,
  unlike transactions. The UI toasts "Saved on this phone — will
  sync when you are back online", never claiming it has synced.
- If the server refuses a write (rules, membership), the optimistic
  local change is undone on that phone (only if nothing newer has
  replaced it) and said plainly — same `commit` pattern as lists.

Untrusted data: everything from other phones (or backup files)
passes `sanitizeExpenseSplit` before rendering or writing back —
bounded lengths, safe map keys (`[A-Za-z0-9_]` only, so dotted paths
stay valid), integer money, and shares that sum exactly. An entry
that fails is **dropped, not repaired**: inventing numbers would
corrupt balances. (Consequence: a corrupt entry silently vanishes
from balances rather than showing wrong totals.)

## Permissions — only-admins, blocked, restored

Unlike list ticks / RSVPs, there is no "participation" tier here:
recording money changes is content, not a vote.

| Action | Who |
|---|---|
| View card, balances, settle-up, entries | Anyone who can see the chat |
| Create splitter | Send rule (`guardCanSend`) |
| Add / edit / delete expense | Send rule (`guardCanSend`) |
| Mark settled / delete settlement | Send rule (`guardCanSend`) |

So in an **only-admins group**, non-admins can view balances but
only admins can create or change entries; the card and overview say
so. In a **blocked DM**, writes are refused by the same guard;
viewing still works. **Restored** read-only chats refuse writes via
`restoredChatGuard` and remain viewable. There is deliberately no
per-entry ownership restriction (anyone who may send may fix a
family member's typo); the history records who changed what.

## UI

- **Card** in the message stream (`expenseMessageHtml`): title,
  currency chip, total spent, expense/settlement counts, *your*
  balance line ("You are owed ₹530" / "You owe ₹200" / "You are all
  settled up"), the next settle-up suggestion, and **View balances**
  / **Add expense** buttons (Add only when writes are allowed).
- **Overview modal** (`openExpenseSplit(chatId, msgId)`): balances
  list (owed = green, owes = red, settled = muted), settle-up
  suggestions each with a **Mark settled** button (confirmation
  first, stating no money moves in Ksri), entries list newest first
  with paid-by/split detail, add/edit attribution, edit (expenses)
  and delete buttons, and an Add expense button.
- **Add/edit form** (`addExpensePrompt` / `editExpensePrompt`):
  amount, paid-by select (chat members), equal/custom toggle,
  participant checkboxes with per-person share inputs in custom
  mode, note, category select (Food, Travel, Home, Bills, Shopping,
  Health, Fun, Other), date (defaults today). People already on an
  entry being edited stay selectable even if they left the group.
- **Creator** (`openExpenseSplitCreator(chatId?)`): name + currency
  select (INR default), tracking-only copy, only-admins note.
- Chat-list preview (`expensePreview`): `🧾 Goa trip · ₹1,000 spent`.
- Reuses the `gl-*` card classes from group lists; no new CSS is
  required (a coordinator may add `ex-*` polish later).

Members come from the real chat shapes: group = `chat.participants`
uids with names via `groupPeerName`/`realUserCache`; DM = me +
`chat.otherUid`; local/demo chats = me plus demo member names
slugged to safe local uids, so Notes to Self and demo groups work
offline.

## Integration points (coordinator)

1. `www/index.html`: load `expenses.js` before `app.js` (next to
   `group-lists.js`); add a composer button
   `onclick="openExpenseSplitCreator()"` (icon `i-chart` is reused
   by the module; a dedicated icon is optional).
2. `www/firebase.js` `sendChatMessage`: copy the field through —
   `if (extra && extra.expenseSplit) data.expenseSplit = extra.expenseSplit;`
   (without this the splitter posts as summary text only).
3. `www/app.js` `mapRealMessage`: `expenseSplit: d.expenseSplit || null`.
4. `www/app.js` `messageHtml`: branch like lists —
   `else if (m.type === 'expenseSplit' && window.KsriExpenses) body = window.KsriExpenses.expenseMessageHtml(chat, m);`
5. `www/app.js` `chatRow`: preview branch —
   `else if (lm.type === 'expenseSplit' && window.KsriExpenses) preview = window.KsriExpenses.expensePreview(lm);`
6. Optional, mirroring lists: exclude `expenseSplit` from Forward /
   Edit-message in the message menu; carry `expenseSplit` through
   backup export/import sanitising (the module's
   `sanitizeExpenseSplit` is the validator).
7. No `firestore.rules` change. No new permissions, plugins or
   packages.

## Phone proof still needed

- Two phones, group: create splitter on one, card + balances appear
  live on the other; add equal and custom expenses from both phones
  (including at the same moment) — both entries survive, balances
  match and sum to zero on both.
- Remainder case on a real split (e.g. ₹100 among 3) shows
  34/33/33 and settles to exactly zero.
- Mark settled from the suggestion, confirm balances move and the
  other phone sees the settlement; delete the settlement and
  confirm balances revert.
- Edit an expense on one phone (amount and custom shares), confirm
  history/attribution and new balances on the other.
- Only-admins group: non-admin sees balances, no Add/Mark-settled
  buttons, and the explanation copy; admin can still add.
- DM splitter between two phones; Notes to Self splitter offline.
- Airplane mode: add an expense, see the "will sync" toast, go back
  online and confirm it lands on the other phone.
- Old build (pre-splitter) shows the `🧾 …` summary text sanely.
