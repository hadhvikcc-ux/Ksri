# Daily Plan — "Today's 10 minutes"

`www/daily-plan.js` (`window.KsriDailyPlan`) builds a short, rule-based
checklist for the Learning hub from what is **already waiting** in the
existing on-phone progress stores. It generates no content, calls no AI,
and invents no numbers: every count is read from a real store (or passed
in by the caller), and the time is labelled an estimate everywhere it
appears.

## The plan

`buildPlan(deps?)` returns steps in this fixed order, each capped so the
whole plan stays around ten minutes. Anything over a cap stays due for
tomorrow, and the step detail says so ("12 are waiting in total — the
rest stay due for tomorrow").

| # | kind | Source | Cap | Estimate |
|---|------|--------|-----|----------|
| 1 | `flashcards` | `ksri_learning_practice_v1` `.cards` with `dueAt <= now` | 8 | 0.4 min each |
| 2 | `maths-mistakes` | `ksri_maths_progress_v1` `.mistakes`, valid and not `mastered` | 5 | 0.5 min each |
| 3 | `formula-cards` | `ksri_maths_progress_v1` `.cards` with `dueAt <= now` | 6 | 0.33 min each |
| 4 | `dictation` | marker step — one sentence | 1 | 1.5 min |
| 5 | `daily-word` | marker step — today's word | 1 | 0.8 min |

At full caps the estimate totals exactly 10.0 minutes. Zero-count review
steps are omitted; the two marker steps are always present unless the
caller omits them, so a quiet day still gets a short honest plan (e.g.
dictation + daily word ≈ "About 2 min (estimate)") instead of a fake
10-minute one. Never-reviewed items have no SM-2 card and are **not**
counted as due — the flashcard/formula steps are reviews that are due,
labelled as such. A dictation sentence's text is never put in the plan
(it is the hidden exercise); only an optional `source` label is shown.
The daily word's term may be shown, its meaning is not.

### Return shape

```js
{
  date: '2026-12-21',            // local date key
  title: 'Today’s 10 minutes',
  steps: [{
    kind, label, detail,         // display strings (escape before HTML)
    action,                      // 'open-flashcards' | 'open-maths-mistakes' |
                                 // 'open-formula-cards' | 'open-dictation' |
                                 // 'open-daily-word'
    count,                       // planned today (after cap)
    total,                       // actually waiting (before cap)
    estimatedMinutes,            // this step's allowance
    done                         // ticked done today?
  }],
  estimatedMinutes,              // sum of step allowances (estimate!)
  estimateNote,                  // 'About 10 min (estimate)'
  doneCount, allDone
}
```

### deps (all optional)

- `now` / `date` / `today` — clock: `Date`, epoch ms, or `'YYYY-MM-DD'`.
- `storage` — `{getItem, setItem}` stub (tests); defaults to `localStorage`.
- `dueCards` — English due count, or item array (elements with a future
  numeric `dueAt` are excluded; `term`/`title` of the first few are named
  in the detail). Aliases: `flashcardsDue`, `dueCount`.
- `mathsMistakes` — count or mistake array (`ref.title` values are named
  in the detail). Aliases: `mistakes`, `mistakeCount`.
- `formulaDue` — count or array. Aliases: `formulaCards`, `formulaCount`.
  Count-like objects (`{count}`, `{due}`, `{total}`, `{items}`) also work.
- `dailyWord` — `{term}` or `'term'` to name today's word; `false` to omit.
- `dictation` — `{source}` to label the sentence's origin; `false` to omit.
- `include` — e.g. `{dictation: false, 'daily-word': false}`.
- `caps` — per-kind cap overrides, e.g. `{flashcards: 5}`.
- `state` / `doneSteps` — tick-state overrides (tests).

Anything not supplied is read from storage. All reads are guarded:
corrupt JSON, missing keys, or unavailable storage produce a shorter
plan, never a throw.

## Streak and ticks

Own storage key `ksri_daily_plan_v1` (the practice/maths stores are
read-only here):

```js
{ version: 1, lastDoneDate: 'YYYY-MM-DD' | null, streak: 4,
  doneSteps: { '2026-12-21': ['flashcards', 'dictation'] } }
```

- `markStepDone(kind, deps?)` records today's tick (de-duplicated),
  advances the streak on the **first tick of the day only**, prunes tick
  history older than 90 days, persists, and returns
  `{kind, date, doneSteps, streak, alreadyDone, saved}`.
- A day counts towards the streak when at least one step is ticked.
  Ticking is **self-reported** — this module cannot see inside the
  flashcard/maths/dictation screens — and the card copy says so.
- `streakInfo(deps?)` returns `{streak, current, lastDoneDate, doneToday,
  doneStepsToday, atRisk}` (`streak` === `current`). Today/yesterday
  logic: the streak stays current while the last done day is today or
  yesterday (one-day grace, `atRisk: true` in the yesterday case); after
  a full missed day `current` is 0. If the counter was lost but per-day
  ticks survive, the live run is re-derived from `doneSteps`.
- Pure helpers: `_todayKey(input?)` (local `YYYY-MM-DD`, never throws —
  unusable/impossible dates fall back to today), `_nextStreak(state,
  todayKey)` (today → unchanged, yesterday → +1, older/never → 1, future
  last-done date → unchanged so a backwards clock never punishes the
  streak), plus `_addDays` / `_isDateKey`.
- `loadState` / `saveState` / `normalizeState` / `emptyState` are exported
  for the parent and tests. `saveState` returns `false` instead of
  throwing when storage is full/blocked.

## Rendering and wiring (parent / app.js)

`render(deps?)` returns an HTML string for the hub card (same deps as
`buildPlan`, plus optional prebuilt `plan`, `streak`, `title`). It uses
existing hub classes (`micro-label`, `learn-entry`, `t`/`m`/`s`,
`btn-outline`) — no new CSS — escapes every dynamic string, and emits
**no inline handlers**. Buttons carry data attributes for the parent to
wire (one delegated listener on the learning screen, or a small
`onclick` wrapper per action in app.js):

- `data-action="daily-plan-open" data-kind="…" data-step-action="open-…"`
- `data-action="daily-plan-done" data-kind="…"` (the "✓ Mark done" tick;
  shown only while the step is not done — done steps show ✓ and
  "Open again")

Suggested mapping to existing screens:

| step action | existing entry point |
|-------------|----------------------|
| `open-flashcards` | `startPracticeFlashcards()` |
| `open-maths-mistakes` | load maths (as `openMathsHub()` does), then `window.mathsOpenNotebook()` |
| `open-formula-cards` | load maths, then `window.mathsOpenCards(0)` |
| `open-dictation` | `openDictation()` |
| `open-daily-word` | `openDailyWord({})` (or `openLearningPractice('daily-word')`) |

Note the maths entry points only exist after `maths.js` lazy-loads, so
the parent needs its load-then-open path for those two actions
(`openMathsHub()` alone lands on the maths home, not the notebook/cards).

On `daily-plan-done`: call `KsriDailyPlan.markStepDone(kind)` and
re-render the hub. The parent may also auto-tick a step when the learner
returns from its screen, but that would claim completion the app did not
verify — the manual tick is the honest default.

### Where the card goes

In `renderLearningHub()`'s hub-home branch (`!cat`), at the top of
`courseHtml`, before the existing "Practice" micro-label and the
Flashcards row — it is the first thing on the hub, above
`dailyWordCardHtml()` (the daily-word notification settings card stays
where it is; the plan's daily-word step is a different thing).

The module itself is small and dependency-free, so it can load eagerly
next to `learning-practice.js` in `index.html`, or be script-injected on
first hub open like `learning-dictation.js`. Nothing is read or computed
at load time either way. `render()` only reads localStorage counts, so
the card can render before the lazy Learning data arrives — but note the
hub currently shows its loading screen until `learningDataReady()`, so
placing the card above that gate is a parent decision.

Optionally pass `dailyWord: dailyWordForDate(new Date())` once learning
data is ready so the step names today's word; without it the step is a
generic "See today's word" marker. Likewise `dueCards` can be
`practiceEngine().dueItems(practiceItems(), practiceState(), Date.now())`
if the parent wants the first terms named; the storage-count default
needs neither.

## Honest limits

- Times are fixed allowances, not measurements; copy always says
  "About … (estimate)".
- Counts are only as fresh as the stores: due counts include cards that
  came due minutes ago (e.g. an "again" grade), which is correct.
- The streak measures ticked days, not verified study, and the UI says so.
- No new content, no AI, no network; works fully offline.
- If a tick cannot be saved (storage full/blocked), the app now
  says so plainly instead of letting the streak silently lose
  the day (caretaker 2026-12-25).
