# Learning Module 11 + Content Batch 5

Built 2026-12-19. Authored reference material throughout — no source
labels, no copied text. Levels are approximate (advanced writing
bridging B2→C1/C2 register control; batch words are general advanced
vocabulary). Nothing here needs a Firestore rules change, a native
change, or a new permission.

## Module 11 — Advanced Writing (`www/learning-course.js`)

New final stage `c1-advanced-writing`, subtitle "Emails, reports &
formal writing", appended after Module 10 (Daily Conversation). The
course is now **11 modules / 100 lessons**. The original 90 lesson ids
and their order are unchanged (verified programmatically against a
pre-edit capture), so `ksri_learning_progress` on existing phones
carries over untouched; the new lessons simply start incomplete.

Hub counts are dynamic: `learningTotalLessons()` in `www/app.js` sums
`stage.lessons.length`, and the hub renders `done + ' of ' + total +
' lessons complete'`, so a fresh phone shows "0 of 100 lessons
complete" with no app.js change. (The only stale count text is the
comment block above the learning hub in `www/app.js`, lines ~7499 and
~7511: "ten modules" / "0 of 90" — comment only, coordinator to
refresh.)

Each lesson follows the standard shape: intro, exactly 6 items
(term + meaning + spoken example), an 8-line model dialogue with title
and scene (Listen/TTS reads it via the existing shared
`speakLearningText` path), a practice task with 3 tips (write, then
read aloud), and a takeaway.

| Lesson id | Title |
|---|---|
| `c1-write-email-structure` | Professional Email Structure |
| `c1-write-formal-requests` | Formal Requests |
| `c1-write-reports` | Writing Reports |
| `c1-write-proposals` | Writing Proposals |
| `c1-write-complaints` | Writing Complaints |
| `c1-write-meeting-follow-ups` | Meeting Follow-Ups |
| `c1-write-cv-cover-letter` | CV & Cover Letter |
| `c1-write-academic-tone` | Academic Tone |
| `c1-write-concise-writing` | Concise Writing |
| `c1-write-editing` | Editing Your Own Writing |

The 60 new item terms were checked duplicate-free (normalised exact +
token-sequence containment) against the bundled lists, the Vocabulary
Upgrade ladders, all earlier course terms, and batches 1–4, so the
practice engine does not gain near-identical cards.

## Content batch 5 (`content/learning-updates.json`)

Version **4 → 5**, `updated` 2026-12-19. Appended 78 items in the same
composition as batches 2–4:

- 12 phrases, 12 idioms, 12 words, 12 expressions
  (`title` + `meaning` + `example`, no `source` label)
- 15 Telugu practice words, 15 Hindi practice words
  (`letter` + `name: "Practice word"` + `roman` + `hint` + `example`,
  example = syllable breakdown, e.g. `అ + న్నం = అన్నం`)

File totals are now 58 in each English list and 75 Telugu / 75 Hindi —
**382 items** in total (was 304). Telugu and Hindi batches cover the
same 15 everyday meanings (rice, salt, vegetables, fruit, egg, pen,
key, window, clock, money, shirt, footwear, spectacles, phone,
path/road).

### Duplicate-freedom

Batch 5 was checked against every existing source, with normalised
comparison (lowercase, accents folded, punctuation/ellipsis stripped,
leading "to " stripped):

- bundled English lists: 628 items (171 phrases, 136 idioms, 281
  words, 40 expressions)
- Vocabulary Upgrade: 515 ladders, 2,575 cells
- course item terms: 600 (540 original + 60 Module 11)
- batches 1–4: 184 English items, 60 Telugu, 60 Hindi
- bundled Telugu/Hindi letters: 93 / 83 entries
- internally within batch 5 (including across the four English lists)

Checks: exact normalised equality; token-sequence containment in
either direction for multi-word terms; and, for single-word
candidates, the word appearing as a token in any existing title/term.
Result: **0 collisions** in English, Telugu, and Hindi.

### Merge behaviour (real `learningMergeUpdates` from `www/app.js`)

- Phone that already fetched batches 1–4 (304 items, version 4):
  tapping Update adds exactly **78** ("Added 78 new items to your
  lists."), stored version rises to 5; a repeat tap adds 0
  ("Already up to date — no new items.").
- Fresh phone: adds all **382**, stored version 5; repeat adds 0.

Pushing `content/learning-updates.json` makes batch 5 fetchable via
the Update button immediately, before the app update with Module 11
lands — same as batches 3 and 4.

## Verification

Standalone Node verification (course parse by evaluating
`learning-course.js` with `window.` rewritten to a local object, id
preservation against a pre-edit capture of the 90 ids, lesson shape,
JSON counts, duplicate checks above, real merge through app.js in a
VM, hub render) plus the pinned test blocks
(`MODULE11-BATCH5` markers in `tests/ksri.test.js` and
`tests/real-harness.js`):

- `node --check www/learning-course.js` — syntax OK
- course: 11 modules, 100 lessons, original 90 ids/order preserved,
  Module 11 = 10 lessons, dialogue lines 8,8,8,8,8,8,8,8,8,8
- updates: version 5, counts 58/58/58/58/75/75, total 382
- duplicates: 0 collisions (existing English term pool checked:
  3,995 entries including Module 11 terms)
- merge: batch-4 phone +78 then +0; fresh phone +382 then +0
- hub: renders "0 of 100 lessons complete", Module 11 listed after
  Module 10, a Module 11 lesson renders items + dialogue + Listen +
  Speaking practice + Mark complete

## Still needs phone proof

- Module 11 rendering and progress on a real phone (mark complete,
  Continue flow reaching the new lessons).
- Listen/TTS reading a Module 11 dialogue on the OnePlus WebView.
- Update button on a batch-4 phone showing "Added 78 new items",
  then "Already up to date" on a repeat tap; new items appearing in
  the "New from updates" / "More Practice" sections and in practice
  flashcards/search.
