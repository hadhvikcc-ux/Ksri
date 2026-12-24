# Abacus complete course + quick multiplication/division tricks

Added 2026-12-24 at hadhvik's request: "Provide complete abacus
with animated earning [learning]. Also quick multiplication,
division tricks".

## Where it lives
- Maths Learning home rows: "Abacus — complete course" and
  "Quick multiplication & division tricks".
- `www/abacus-tricks.js` lazy-loads on first tap from Maths;
  cold start and the Maths home never parse it until opened.
  While active it owns the learning screen; back/render
  delegate through `www/maths.js`. The original 4-rod
  simulator tool is unchanged (topic links keep working).

## Abacus course (8 levels, 32 animated lessons)
1. Foundations — parts, bead values 0–9, reading, writing /
   place value.
2. Direct addition & subtraction.
3. Small friends (complements of 5).
4. Big friends (complements of 10).
5. Combined friends & speed (incl. money sums).
6. Multiplication on the abacus (partial products).
7. Division on the abacus (quotient digits, remainders).
8. Decimals & mental abacus (anzan) visualisation.

Every lesson is animated: soroban beads (1 heaven bead worth 5
+ 4 earth beads worth 1 per rod) move step by step with
captions, running bead value, highlighted rod, play/pause,
prev/next, step dots, 0.75×/1×/1.5× speed and Listen via the
shared speech bar (Pause/Resume/Stop). Reduced-motion places
beads instantly. Bead states are computed by exact engines
(direct / small friend / big friend / combined, carries and
borrows cascade); tests verify final values on random sums.

Each level has Practice (10 generated questions; Level 1 sets
numbers on a mini simulator, Level 8 mixes decimals with anzan
flash numbers) and a 60-second timed challenge. Wrong answers
go to the Maths Mistake Notebook. Progress per lesson/level
persists in `ksri_abacus_v1`, included in complete-backup
stores (merge unions progress, best scores never lowered).

## Simulator
13 rods (up to ten-kharab), tap beads (big targets, elder-mode
larger), live value in Indian grouping, type-to-set a number,
clear, make-the-number challenges, decimal places 0–3 with the
units rod marked, and Read number aloud.

## Quick tricks (32: 18 multiplication, 14 division)
Multiplication: ×11, ×9/99/999, ×5, ×25, ×125, ×15, ×12–19,
near-100 and near-1000 (labelled Vedic-style), squaring ending
in 5, squaring near a base (Vedic-style), doubling & halving,
cross-multiply 2-digit×2-digit, ×101, percentages fast, ×4/×8,
3-digit ×11, difference of squares.
Division: ÷5, ÷25, ÷50, ÷125, ÷9 digit sums, ÷4/÷8,
divisibility rules 2–11, chunking, simplify fractions, what
percent, remainder tricks, decimal shift, unitary method,
split-divisor (÷12 = ÷3÷4 …).

Each trick: how it works, worked example, why it works,
animated example player, Listen, Practice (10 generated) and
60-second timed challenge. Generators compute the answer by
the trick method and by direct arithmetic; tests assert they
agree across seeds. Authored in own words; near-base methods
are labelled Vedic-style in the UI. Search covers lessons and
tricks from the course home.

## Honest limits
- Animated lessons show bead states per teaching step; finger
  technique (pinch/flick) is described, not tracked.
- Anzan flash timing is fixed (~2.6s) in practice.
- Daily plan does not yet include abacus steps.
