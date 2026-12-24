# Maths Learning

Requested by hadhvik on 2026-12-20: maths from Class 1 to 12 with smart
tricks, abacus learning, speed maths, finger calculations, shortcuts for
tables/multiplication/division, visual representation and explanation,
short videos of the purpose of formulas and real-time use, infographics
for practical understanding, and tests.

## Interpretation of "short videos"

In-app **animated visual lessons**: pure code/SVG step-by-step animations
with play/pause/restart, captions, and Listen narration through the
existing native-TTS path. No video files and no external hosting, so they
work fully offline and fit the text-only push route. The UI says this
plainly ("Animated visual lesson made in the app").

## What shipped

- Entry: Learning hub → **Maths Learning — Class 1 to 12** row.
- `www/maths-content.js` (authored content, ~142 KB) and `www/maths.js`
  (engine/UI) are **lazy-loaded on first open** — cold start never parses
  them, preserving the build-145 lazy-load pattern. English hub, course
  and progress are untouched; maths progress uses its own key
  `ksri_maths_progress_v1`.
- **Classes 1–12**, 6 topics each (72 topics), aligned to Indian school
  (NCERT) topic names. Content is authored for Ksri, not copied textbook
  text. Each topic: concept, SVG visual diagram, formula/key-rule card
  with **why the formula exists** and **real-life use**, worked example
  step-by-step, common mistake, animated lesson, Listen, 3-question mini
  test, mark complete.
- **Smart tricks** (14): 9s finger table, finger multiplication 6–10,
  table patterns 9/11, multiply by 11, near-100 multiplication
  (labelled Vedic-style), squaring ending in 5 / near 50, division by
  5/25, percentage swap, doubling/halving, abacus bead values and
  complements, abacus addition/subtraction methods, left-to-right speed
  addition. Each with example, why-it-works, animated lesson and a quiz
  question.
- **Interactive tools**: abacus simulator (4 rods, tap beads, target
  challenges), finger calculations (9s + 6–10 multiplication), tables
  explorer 2–20 with pattern notes.
- **Abacus complete course + quick tricks** (2026-12-24,
  `www/abacus-tricks.js`, lazy-loaded from Maths home,
  docs/ABACUS_TRICKS.md): 8 levels / 32 animated bead lessons
  (foundations → small/big/combined friends → multiplication,
  division, decimals, anzan), 13-rod simulator, level practice +
  60s challenges, and 32 quick multiplication/division tricks
  with animated examples and generated practice. Progress in
  `ksri_abacus_v1` (complete-backup stores); wrong answers go to
  the Mistake Notebook.
- **Infographics** (8): percentages in shopping, trigonometry heights,
  geometry at home, fractions in cooking, interest in banking,
  probability, reading graphs, measurement — SVG cards with practical
  points.
- **Tests**: per-class test (18 questions, instant feedback with
  explanations, best score saved), per-topic mini tests, trick questions,
  and a 60-second speed-maths challenge with freshly generated questions
  whose answers are computed exactly. No fake scoring.

## Honest limits

- Six topics per class cover the core chapters, not every NCERT chapter
  or exercise; depth is concept + one worked example per topic.
- Animated lessons are step animations with captions/narration, not
  filmed/animated video files.
- No handwriting input and no AI (removed by hadhvik's standing order).
  Since 2026-12-21 guided practice checks typed numeric steps
  individually (see MATHS_INTERACTIVE.md); free-form working is
  still not marked.
- Diagrams are schematic SVG teaching visuals, not to-scale geometry
  constructions.

## Animated lessons v2 (2026-12-20, hadhvik feedback: "does not look good")

The first player was a flat static diagram with opacity dimming cycling
every three steps, fixed 3.2-second steps and a plain caption. v2
redesigns the player and scenes; content, ids and progress keys are
unchanged:

- **Stage card**: soft gradient (light and dark theme), rounded,
  shadowed; a colour-coded kind chip per step (Idea / Formula / Why it
  exists / Real life / Example / Working / Watch out / How it works),
  step counter, large caption, and a dashed formula banner on the
  formula step.
- **Scene illustrations**: gradient fills, rounded shapes, label pills,
  bigger numbers; per-concept motion — number-line hop marker moves
  with lesson progress, bars grow, fraction parts pop in sequence,
  graph curve draws on with a travelling point, balance beam tilts
  and settles, clock minute hand sweeps, angle arm sweeps open, grid
  cells pop diagonally, place-value cards stagger in. Topic and
  infographic pages get the same richer illustrations (static).
- **Trick scenes**: finger tricks show ten fingers with the folded
  finger highlighted, abacus tricks show a bead frame, percentage
  shows a pie, division a fraction bar, doubling bars, speed addition
  a number line — no longer one generic grid for every trick.
- **Controls**: big round play/pause, previous/next, restart, Listen,
  clickable progress dots plus bar, and 0.75×/1×/1.5× speed. Step time
  follows caption length instead of a fixed interval.
- Eye-friendly palette (no neon/flashing), portrait phone-first,
  `prefers-reduced-motion` disables scene animation. Still offline,
  lazy-loaded, no video files, no AI.

## Maths depth: Mistake Notebook, generated practice, formula flashcards (2026-12-20)

All in `www/maths.js` only (content, animated lessons, lazy-load and
existing ids/progress unchanged; no new CSS — existing classes reused).
Progress extends `ksri_maths_progress_v1` compatibly: old progress
(`{done, tests, speedBest}`) loads unchanged and the new keys are only
written when a feature is first used.

- **Mistake Notebook** (Maths hub → "Mistake Notebook", with a
  "N to retry" count badge): a wrong answer in a topic mini test,
  class test, trick quiz or generated practice is auto-collected
  with the question, options, correct answer, explanation,
  topic/trick reference, source, timestamp, retry count and wrong
  count (`progress.mistakes[]`, capped at 200, oldest mastered
  dropped first; the same question wrong again updates its entry
  instead of duplicating). The result screen says how many were
  saved and links to the notebook. Retry (all or per item) re-asks
  with options reshuffled; a correct answer marks the mistake
  mastered and removes it from the retry list, a wrong answer
  re-queues it in the same session (retry-until-right; Back exits
  with progress saved). Entries can be removed manually or opened
  back to their topic/trick. Honest empty state explains the
  auto-collection. The 60-second speed challenge does not collect
  (timed, no explanations).
- **Generated practice** (topic page → "Generated practice (10)"):
  10-question sessions from per-topic class/level patterns for 69 of
  72 topics (arithmetic, fractions, percentages, interest, ratio,
  algebra, geometry/mensuration, trigonometry, AP, probability,
  sets, permutations/combinations, binomial, limits/derivatives,
  statistics, matrices, integrals, Bayes, …). Answers are computed
  exactly in code from the generated numbers — never hardcoded —
  with instant feedback and a worked explanation per question.
  A seeded RNG makes a session reproducible for a given seed
  (`KsriMaths.generatePractice(topicId, count, seed)`); each new
  session uses a fresh seed. The last 2 questions of every session
  are formula-recall. Three topics whose core is a proof/condition
  rather than a computable pattern — Triangles and Congruence,
  Continuity and Differentiability, Differential Equations — get a
  clearly labelled **"Formula drill (10)"** instead, generated from
  the topic's own authored formula, purpose, real-life use, common
  mistake, worked example and concept, with same-class distractors.
  Both are labelled honestly in the session header; no fake
  questions. Wrong practice answers also land in the Mistake
  Notebook.
- **Formula flashcards** (Maths hub → "Formula flashcards" with a
  due-count badge; also per class from each class page): all 72
  topics' formula/key rule as cards — front is class + topic title
  ("recall the formula"), flip reveals the formula, why it exists
  and its real-life use. Scheduling mirrors the SM-2 variant in
  `www/learning-practice.js` (ease starts 2.5, clamped 1.3–2.8;
  Again = due in 10 minutes, ease −0.20, repetitions reset, lapse
  counted; Hard 1d/3d/×1.2; Good 1d/6d/×ease; Easy 4d/10d/×ease×1.3)
  but is stored maths-locally (`progress.cards[topicId]`, same card
  shape), so English practice scheduling is untouched. Grade
  buttons show the resulting interval. Sessions are up to 20 cards,
  due first (most overdue first) then new; Again also relearns
  in-session (capped at 2 re-queues per card so sessions end).
  Deck overview shows due/new/reviewed counts, per-class breakdown
  (or per-card status in a class deck), next due date, and an
  honest "review ahead anyway" when nothing is due.

Limits: generated practice is multiple-choice pattern practice, not
free-form working or step-marking; small pattern spaces (e.g. shape
sides) can repeat a question type within a session; flashcard
grading is self-reported recall, as with English flashcards.

## Interactive classes (2026-12-21, hadhvik: "Maths classes must be interactive")

Every one of the 72 topics now has a slider/stepper concept
explorer on its page, two try-it-yourself checks that pause its
animated lesson, and guided step-by-step practice checked per step
with hints; wrong checks/steps feed the Mistake Notebook. Tool
links (abacus/tables/fingers) appear on relevant topics. Full
detail and honest limits (schematic templates by concept kind, no
handwriting/AI) in `docs/MATHS_INTERACTIVE.md`.
