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
- No handwriting input, no step-marking of the learner's own working,
  no AI (removed by hadhvik's standing order).
- Diagrams are schematic SVG teaching visuals, not to-scale geometry
  constructions.
