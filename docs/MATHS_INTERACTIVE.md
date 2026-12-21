# Maths Interactive Classes

Requested by hadhvik on 2026-12-21: **"Maths classes must be
interactive"**. Classes 1–12 (72 topics) upgraded from read/watch to
hands-on. Everything lives in the already lazy-loaded `www/maths.js`
(plus styles in `www/styles.css`), so cold start is unaffected and
the app still works fully offline. Content, topic ids, progress key
(`ksri_maths_progress_v1`), Mistake Notebook, generated practice,
formula flashcards and tests are unchanged in behaviour.

## What every topic now has

1. **Concept explorer** (topic page, "Try it yourself"): sliders
   (drag) plus big − / + stepper buttons (tap) that redraw the SVG
   visual and the worked readout instantly — e.g. fraction
   numerator/denominator bar, number-line jump, percentage bar,
   ratio mixer, angle sweep with sin/cos, balance equation,
   place-value blocks, graph slope/intercept, parabola vertex,
   coordinate point, probability bar, HCF/LCM bars, clock hands,
   determinant, tangent slope, area-under-line, Venn sets, powers,
   choosing (nCr), measurement conversion, and more (32 concept
   kinds). Each topic seeds its own starting numbers from its id.
   Updating only the explorer's live region keeps the slider under
   the finger while dragging.
2. **Try-it-yourself checks in the animated lesson**: the player
   pauses at two check steps (one from the topic quiz after the
   formula, one generated with fresh numbers after the worked
   example). The learner taps an answer, gets instant right/wrong
   feedback with a hint, then continues. A wrong check is saved to
   the Mistake Notebook (source `lesson`). Trick lessons get one
   check from their quiz.
3. **Guided step-by-step practice** ("✏️ Guided practice"): one
   problem per session from the topic's concept kind with fresh
   numbers; the learner types each step of the working and every
   step is checked individually (small rounding tolerance), with a
   hint button per step and "Show this step". A step missed twice
   or revealed is saved to the Mistake Notebook (source `guided`)
   with the hint as its explanation. Finished sessions offer
   another problem.
4. **Tool links from relevant topics**: "Try it on the abacus"
   (place value, addition/subtraction, decimals), "Open the tables
   explorer" (multiplication, patterns, factors), finger
   calculations for array topics. Existing abacus/finger/tables
   tools get bigger touch targets (≥48px).

## Touch, elder mode, motion

- Stepper buttons 52px, sliders 52px tall with 34px thumbs, guided
  input 56px, options ≥56px — drag **or** tap alternatives
  everywhere.
- Elder mode enlarges steppers/sliders/inputs/options further
  (`body.elder-mode` rules in `www/styles.css`).
- Explorers have no animation of their own; the existing
  `prefers-reduced-motion` rules still disable lesson scene motion.

## Honest limits

- Explorers are **schematic templates** mapped by concept kind,
  with each topic's own starting numbers — not a unique bespoke
  simulation per topic. The topic page says this plainly.
- Guided practice checks typed numeric steps; there is **no handwriting
  input and no AI** (standing order), and no marking
  of free-form working beyond each step's number.
- Diagrams remain schematic teaching visuals, not to-scale
  constructions (e.g. tangent/integral scenes are illustrative,
  with exact readouts for the numbers shown).
- Lesson checks are tap-an-answer (multiple choice), reusing the
  topic quiz and the exact generated-practice engine.

## Verification

Static tests assert: all 72 topics render an explorer with slider +
steppers + guided button and a ≥2-step guided problem with computed
answers/hints; slider/stepper changes change the rendered visual
and readout (fraction, angle/trig, graph); a topic lesson pauses at
exactly 2 checks with instant feedback, no re-answering, and wrong
answers reaching the Mistake Notebook; guided practice checks steps
individually, shows hints, saves repeat misses to the notebook, and
completes. Phone proof still needed: open a class topic, move the
explorer, answer the lesson checks, finish a guided problem.
