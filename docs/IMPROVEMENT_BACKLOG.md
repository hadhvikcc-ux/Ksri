# Never-ending improvement backlog

Hadhvik, 2026-12-23: "Improve the app with no end."

The Ksri caretaker agent already runs daily at 07:00 IST
(`ksri-caretaker-daily`, full autonomy). This backlog is the
ranked queue it — and any extra improvement sprint — works
from, so improvement never runs out of next steps. Rules for
every item: fixes/performance first, verify all four test
suites (counts grow, never drop), no regression of existing
functionality, hard limits stand (Firebase Spark free only,
no on-device AI, Google-only sign-in, review-first photo
cleanup, any-subset group calls, no fake features). When an
item ships, move it to "Shipped" with build/commit and add a
new item at the bottom so the list never empties.

## Shipped in the 2026-12-23 sprint (expected build 157)

1. Outbox retry integrity — full text + reply context +
   client message id recorded; idempotent resend, draft
   protection, legacy-preview warning.
2. Android Back steps through Learning / PM course / IELTS /
   Maths / dictation instead of exiting the app.
3. Backup integrity — daily-plan streak store included,
   per-store size ceiling + nesting guard, partial-restore
   failures named honestly in the result.
4. Newsletter refresh race fixed (merge into current state),
   read-map pruning, stored-field caps, true daily refresh.
5. Cold-start/render performance — readiness, daily-plan and
   learning-record lazy-loaded (~68 KB), global-search input
   debounced, hidden archived list no longer rebuilt.

## Shipped by caretaker 2026-12-24 (with the pending
Reconnecting-banner fix, expected build 158)

1. Speech-bar accessibility — focus preserved across
   Pause/Resume rebuilds, `aria-live` status, `aria-pressed`,
   accumulating `voiceschanged` listener removed.
2. Keyboard/switch operability — elder-mode switch and PM
   diagram stages respond to Enter/Space (focus restored after
   re-render, visible focus rings, stage `aria-pressed`).
3. Elder-mode contrast — accent #8A4A2B light (~6.8:1 on
   white), #B95A38 dark (~4.6:1 against white and black);
   was ~3.9:1. Contrast ratios asserted in tests.

## Ranked next items

1. **PM course render churn** — interview timer updates only
   the clock node each second; search keeps caret position.
2. **Learning update batch 7** — +78 authored items
   (13 per list), version 7, via the Update button.
3. **Progress-save honesty** — PM/IELTS/daily-plan surface a
   plain message when a progress write fails (quota).
4. **IELTS polish** — daily word rolls at local midnight
   (not UTC 05:30 IST); chips get `aria-pressed`; search
   input gets an `aria-label`; bookmark state announced.
5. **learning-practice lazy-load** (~36 KB) — Learn-dot and
   widget streak read the progress key directly first.
6. **auto-backup deferred stub** (~48 KB) — tiny eager
   schedule check, full module on first backup/settings open.
7. **reminders deferred** (~36 KB) — due-reminder check
    stays at startup; picker/list UI lazy-loads.
8. **renderChats coalescing** — async sources (profile /
    chat / message snapshots) schedule a coalesced render;
    signature-skip unchanged rows; hidden Chats tab updates
    only the unread badge; precompute last-message once per
    render instead of per sort comparison.
9. **Profile listener scoping** — group participants
    subscribe when that chat/info opens, not all session
    (11 base + N profiles today); presence-only updates take
    a fast path instead of full renders.
10. **Channels lazy-load + listener defer** (~81 KB + 2
    listeners until Updates first opens; gate the section
    render on Status-tab visibility).
11. **Status listeners deferred** until Updates first opens
    (1 + 3 per 30 contacts today); render only the visible
    tab at boot.
12. **save() cost** — state serialisation on every change;
    coalesce bursts, measure with large histories, keep the
    view-once/pending-upload stripping guarantees.
13. **call-links + global-search lazy-load** (~58 KB; load search on first keystroke) and channel jump-to-post. — tapping a channel
    result opens the channel at that post, not just the top.
14. **Outbox media entries** — record photo/voice/file sends
    in the ledger (status only; bytes still not stored).
15. **Daily-plan undo** — a ticked step can be un-ticked;
    streak recomputes honestly.
16. **Newsletter same-source dedupe** — identical headlines
    across days collapse in search results.
17. **Expense splitter edit/rename** — rename a split, edit
    amounts before settling, with history kept.
18. **username + status-upgrades lazy-load** (~46 KB, small shims) and rules header tidy + emulator validation** — refresh the
    stale firestore.rules header comment; validate rules in
    an emulator before the next publish hadhvik makes.
19. **Phone-proof sweep** — work the pending on-phone test
    list build by build (calls first) and fix whatever it
    surfaces before adding new surface area.
20. **Speech-bar progress** — show "sentence X of Y" in the
   bar from the existing chunk index, announced politely.
21. **Focus-visible sweep** — remaining div/SVG controls
   (chips, rows, toggles) get the same visible focus ring the
   PM stages and elder switch now have.
22. **Selected-stage contrast (normal mode)** — PM
   selected stage is white on brand accent (~3.9:1) outside
   elder mode; darken the selected fill only.

## Standing big decisions (hadhvik's call, not autonomous)

True end-to-end encryption, Google Drive backup, web
companion, account deletion, private close-friends list,
async IndexedDB-primary storage. These stay suggestions
until hadhvik chooses one.
