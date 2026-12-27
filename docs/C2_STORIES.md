# C2 Stories — Learning hub category

100 stories in the Learning hub, under **Browse by topic → C2 Stories**
(the row shows the live count, `100 stories`).

**Upgraded 2026-12-27** after hadhvik judged the originals "just
B2/C1 level": every story was rewritten to genuine C2 — 190–222
words (was 120–159), rich subordination and participial clauses,
inversion and clefting, concession and hedging, precise
low-frequency vocabulary, idioms and collocations, US spelling
throughout. Story ids, order, titles, themes and plots are
unchanged, so nothing a learner recognizes moved.

> Authored reference material written for Ksri — not taken from publications.
> Levels are approximate (designed C2). The hub list and every story
> screen say this plainly.

## Themes

| Theme | Stories |
| --- | --- |
| Business Meetings | 10 |
| Negotiation | 10 |
| Socializing | 10 |
| Networking | 10 |
| Stage & Conference | 10 |
| Public Speaking | 10 |
| Presentations | 10 |
| Interviews | 10 |
| Leadership | 7 |
| Customer Conversations | 7 |
| Workplace Small Talk | 6 |
| **Total** | **100** |

## How it works

- **Data:** `www/c2-stories.js` defines `window.KSRI_C2_STORIES` — an array of
  `{ id: 'c2s-001'…'c2s-100', title, theme, text,
  vocab: [{ term, meaning, example }],
  questions: [{ q, options[4], answer, why }] }`.
  968 target-vocabulary items in total (9–10 per story, each appearing
  verbatim in its text) and 300 inference questions (3 per story).
  It lazy-loads with the other learning data on first Learn open, so
  cold start is unaffected and it works fully offline.
- **Registration:** the category is registered app.js-side in a delimited
  `C2 STORIES` block in `www/app.js`, so the nine bundled categories in
  `learning-content.js`, the C1 & C2 course, and learner progress
  (`ksri_learning_progress`) are untouched. The open story rides
  `learningView.convo`, so the existing back button steps story → list → hub.
- **List:** stories are grouped under theme section headers, with theme filter
  chips (All + each theme with its count) and a search box matching title,
  theme, or any target-vocabulary term.
- **Story screen:** title, theme label and position (`Story N of 100`), the
  story text with target vocabulary highlighted (`<mark class="c2-vocab">` —
  HTML is escaped first, terms match longest-first in a single pass,
  case-insensitively, and never inside a larger word), the glossary with
  meaning and a fresh example sentence per term, three inference questions
  (one attempt each; the correct answer and a one-line explanation appear
  after answering — answers are session-only, nothing is saved), and
  Previous/Next story navigation through the full 100-story order.
- **Listen:** the Listen button narrates the story through the shared
  `speakLearningText` core (native TTS plugin first, WebView speech second,
  plain toast if neither can speak), with the global Pause/Resume + Stop bar.
  Tapping again while speaking stops it.
- **Bookmarks / reading progress:** deliberately none, as before; question
  answers are session-only. Existing practice bookmarks, streak, and course
  progress are unaffected.

## Phone proof still needed

- Hub rendering: the C2 Stories row, theme chips, search, and story list on a
  real phone (light and dark).
- A rewritten story's level verdict from hadhvik (the reason for the upgrade).
- Glossary examples, question answering and explanations on the phone.
- Listen narration of a full story through the native TTS plugin, pause/stop.
- Highlight readability in the story text (gold mark, light and dark).
