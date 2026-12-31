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

## Shipped by caretaker 2026-12-25 (expected build 160)

1. PM course render churn — interview timer updates only
   the clock button each second (no full re-render/focus
   steal); search keeps its caret position and focus when
   cleared.
2. Progress-save honesty — PM/IELTS warn once per failure
   streak when a progress write fails (storage full/blocked);
   daily-plan tick warns via app toast; challenge self-score
   no longer claims "saved" when the write failed.
3. IELTS polish — daily word rolls at local midnight (was
   UTC, 05:30 IST); chips get `aria-pressed`; search input
   gets an `aria-label`; bookmark state announced on the
   detail button and bookmarked rows.

## Shipped by caretaker 2026-12-26 (expected build 162)

1. Save honesty, round 2 — Maths, Abacus, Learning progress
   and practice (flashcard/bookmark) writes warn once per
   failure streak when storage is full/blocked, same pattern
   as PM/IELTS in build 160; all practice saves route through
   the one honest path.

## Shipped by caretaker 2026-12-27 (expected build 164)

1. learning-practice lazy-load (~36 KB off cold start) —
   engine rides along with the learning data
   (failure-tolerant, Practice Retry, bookmark/IELTS taps
   load-then-apply); Learn dot + widget streak read
   `ksri_learning_practice_v1` directly via
   `practiceStreakSummary()`, equivalence with the engine's
   `streakInfo` pinned in tests; widget keeps its cached
   word if the engine has not loaded.

## Ranked next items

1. **Learning update batch 7** — +78 authored items
   (13 per list), version 7, via the Update button.
2. **auto-backup deferred stub** (~48 KB) — tiny eager
   schedule check, full module on first backup/settings open.
3. **reminders deferred** (~36 KB) — due-reminder check
    stays at startup; picker/list UI lazy-loads.
4. **renderChats coalescing** — async sources (profile /
    chat / message snapshots) schedule a coalesced render;
    signature-skip unchanged rows; hidden Chats tab updates
    only the unread badge; precompute last-message once per
    render instead of per sort comparison.
5. **Profile listener scoping** — group participants
    subscribe when that chat/info opens, not all session
    (11 base + N profiles today). (Presence-only fast path
    shipped by caretaker 2026-12-31, expected build 180: a
    heartbeat changing only online/lastSeen no longer loops
    all chats/messages or re-renders status/messages/chat
    list; lastMsg scans backwards instead of filtering the
    whole history per row/sort comparison. Listener scoping
    itself remains.)
6. **Channels lazy-load + listener defer** (~81 KB + 2
    listeners until Updates first opens; gate the section
    render on Status-tab visibility).
7. **Status listeners deferred** until Updates first opens
    (1 + 3 per 30 contacts today); render only the visible
    tab at boot.
8. **save() cost** — state serialisation on every change;
    coalesce bursts, measure with large histories, keep the
    view-once/pending-upload stripping guarantees.
9. **call-links + global-search lazy-load** (~58 KB; load search on first keystroke) and channel jump-to-post. — tapping a channel
    result opens the channel at that post, not just the top.
10. **Outbox media entries** — record photo/voice/file sends
    in the ledger (status only; bytes still not stored).
11. **Daily-plan undo** — a ticked step can be un-ticked;
    streak recomputes honestly.
12. **Newsletter same-source dedupe** — identical headlines
    across days collapse in search results.
13. **Expense splitter edit/rename** — rename a split, edit
    amounts before settling, with history kept.
14. **username + status-upgrades lazy-load** (~46 KB, small shims) and rules header tidy + emulator validation** — refresh the
    stale firestore.rules header comment; validate rules in
    an emulator before the next publish hadhvik makes.
15. **Phone-proof sweep** — work the pending on-phone test
    list build by build (calls first) and fix whatever it
    surfaces before adding new surface area.
16. **Speech-bar progress** — show "sentence X of Y" in the
   bar from the existing chunk index, announced politely.
17. **Focus-visible sweep** — remaining div/SVG controls
   (chips, rows, toggles) get the same visible focus ring the
   PM stages and elder switch now have.
18. **Selected-stage contrast (normal mode)** — PM
    selected stage is white on brand accent (~3.9:1) outside
    elder mode; darken the selected fill only.
19. **Timer accessibility** — PM interview timer announces
    start/stop and time-up politely without per-second
    announcements; IELTS quiz timer (if added) same rule.
20. **Search-input sweep** — remaining module search boxes
    (Maths, Newsletter, global search) keep caret/focus the
    way PM search now does.

21. **Dictation/writing save honesty** — check the remaining
    learning-dictation and guided-writing writes for the same
    silent-quota pattern and warn once per streak.

22. **Practice-engine load failure surface** — if the engine
    fails to load, the hub daily-word card silently drops
    today's word; show the same honest retry note there as
    the Practice screen now has.

## Standing big decisions (hadhvik's call, not autonomous)

True end-to-end encryption, Google Drive backup, web
companion, account deletion, private close-friends list,
async IndexedDB-primary storage. These stay suggestions
until hadhvik chooses one.
