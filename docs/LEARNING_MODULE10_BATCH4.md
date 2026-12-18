# Learning Module 10 + Content Batch 4

Built 2026-12-18. Authored reference material throughout — no source
labels, no copied text. Levels are practical spoken English bridging
B2→C1 naturalness (polite softeners, natural phrasing); batch words are
general advanced vocabulary. Nothing here needs a Firestore rules
change, a native change, or a new permission.

## Module 10 — Daily Conversation (`www/learning-course.js`)

New final stage `c1-daily-conversation`, subtitle "Everyday talk,
naturally", appended after Module 9 (Interview Speaking). The course is
now **10 modules / 90 lessons**. The original 80 lesson ids and their
order are unchanged, so `ksri_learning_progress` on existing phones
carries over untouched; the new lessons simply start incomplete.

Hub counts are dynamic: `learningTotalLessons()` in `www/app.js` sums
`stage.lessons.length`, and the hub renders `done + ' of ' + total +
' lessons complete'`, so a fresh phone shows "0 of 90 lessons
complete" with no app.js change. (The only stale count text is the
comment block above the learning hub in `www/app.js`, lines ~6822 and
~6833: "nine modules" / "0 of 80" — comment only, coordinator to
refresh.)

Each lesson follows the standard shape: intro, exactly 6 items
(term + meaning + spoken example), an 8-line model dialogue with title
and scene (Listen/TTS reads it via the existing
`speakLearningLessonDialogue`), a practice task with 3 tips, and a
takeaway.

| Lesson id | Title |
|---|---|
| `c1-daily-greetings` | Greetings & Introductions |
| `c1-daily-shopping` | Shopping & Bargaining |
| `c1-daily-travel-directions` | Travel & Directions |
| `c1-daily-doctor` | At the Doctor |
| `c1-daily-office-small-talk` | Office Small Talk |
| `c1-daily-phone-calls` | Phone Calls |
| `c1-daily-restaurants` | Restaurants |
| `c1-daily-weather-plans` | Weather & Plans |
| `c1-daily-family-home` | Family & Home |
| `c1-daily-emergencies` | Emergencies & Help |

The 60 new item terms were checked duplicate-free (normalised exact +
token-sequence containment) against the bundled lists, the Vocabulary
Upgrade ladders, all earlier course terms, and batches 1–3, so the
practice engine does not gain near-identical cards.

## Content batch 4 (`content/learning-updates.json`)

Version **3 → 4**, `updated` 2026-12-18. Appended 78 items in the same
composition as batches 2 and 3:

- 12 phrases, 12 idioms, 12 words, 12 expressions
  (`title` + `meaning` + `example`, no `source` label)
- 15 Telugu practice words, 15 Hindi practice words
  (`letter` + `name: "Practice word"` + `roman` + `hint` + `example`,
  example = syllable breakdown, e.g. `కు + ర్చీ = కుర్చీ`)

File totals are now 46 in each English list and 60 Telugu / 60 Hindi —
**304 items** in total (was 226). Telugu and Hindi batches cover the
same 15 everyday meanings (chair, table, door, kitchen, medicine, bus,
car, aeroplane, bicycle, umbrella, bag, mirror, lamp, bed, sugar).

### Duplicate-freedom

Batch 4 was checked against every existing source, with normalised
comparison (lowercase, accents folded, punctuation/ellipsis stripped,
leading "to " stripped):

- bundled English lists: 628 items (171 phrases, 136 idioms, 281
  words, 40 expressions)
- Vocabulary Upgrade: 515 ladders, 2,575 cells
- course item terms: 540 (480 original + 60 Module 10)
- batches 1–3: 136 English items, 45 Telugu, 45 Hindi
- bundled Telugu/Hindi letters: 93 / 83 entries
- internally within batch 4

Checks: exact normalised equality; token-sequence containment in
either direction for multi-word terms (near-duplicates such as a
candidate containing an existing phrase); and, for single-word
candidates, the word appearing as a token in any existing title/term.
Result: **0 collisions** in English, Telugu, and Hindi.

### Merge behaviour (real `learningMergeUpdates` from `www/app.js`)

- Phone that already fetched batches 1–3 (226 items, version 3):
  tapping Update adds exactly **78** ("Added 78 new items to your
  lists."), stored version rises to 4; a repeat tap adds 0
  ("Already up to date — no new items.").
- Fresh phone: adds all **304**, stored version 4; repeat adds 0.

Pushing `content/learning-updates.json` makes batch 4 fetchable via
the Update button immediately, before the app update with Module 10
lands — same as batch 3.

## Verification

Standalone Node verification (course parse, id preservation against a
pre-edit capture of the 80 ids, lesson shape, JSON counts, duplicate
checks above, real merge through app.js in a VM, hub render):

- `node --check www/learning-course.js` — syntax OK
- course: 10 modules, 90 lessons, original 80 ids/order preserved,
  Module 10 = 10 lessons, dialogue lines 8,8,8,8,8,8,8,8,8,8
- updates: version 4, counts 46/46/46/46/60/60, total 304
- duplicates: 0 collisions (existing English term pool checked:
  3,879 entries)
- merge: batch-3 phone +78 then +0; fresh phone +304 then +0
- hub: renders "0 of 90 lessons complete", Module 10 listed after
  Module 9, a Module 10 lesson renders items + dialogue + Listen +
  Speaking practice + Mark complete

## Still needs phone proof

- Module 10 rendering and progress on a real phone (mark complete,
  Continue flow reaching the new lessons).
- Listen/TTS reading a Module 10 dialogue on the OnePlus WebView.
- Update button on a batch-3 phone showing "Added 78 new items",
  then "Already up to date" on a repeat tap; new items appearing in
  the "New from updates" / "More Practice" sections and in practice
  flashcards/search.
