# C2 Stories — Learning hub category

100 short stories in the Learning hub, under **Browse by topic → C2 Stories**
(the row shows the live count, `100 stories`). Each story is 120–200 words and
teaches 6–10 C2-level words/phrases that appear verbatim in its text.

> Authored reference material written for Ksri — not taken from publications.
> Levels are approximate. The hub list and every story screen say this plainly.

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
  `{ id: 'c2s-001'…'c2s-100', title, theme, text, vocab: [{ term, meaning }] }`.
  It is loaded in `www/index.html` alongside the other learning scripts
  (`learning-content.js`, `learning-course.js`, `learning-practice.js`), so it
  works fully offline with no Firebase involvement.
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
  case-insensitively, and never inside a larger word), the vocabulary list
  with meanings below, and Previous/Next story navigation through the full
  100-story order.
- **Listen:** the Listen button narrates the story through the shared
  `speakLearningText` core (native TTS plugin first, WebView speech second,
  plain toast if neither can speak) — the same path as conversations and
  course dialogues. Tapping again while speaking stops it.
- **Bookmarks / reading progress:** deliberately none. The practice engine's
  bookmarks only resolve against its own item pool, so a story bookmark would
  be an invisible orphan there; rather than build a parallel state system,
  stories carry no saved state. Existing practice bookmarks, streak, and
  course progress are unaffected.

## Phone proof still needed

- Hub rendering: the C2 Stories row, theme chips, search, and story list on a
  real phone (light and dark).
- Listen narration of a full story through the native TTS plugin, and Stop.
- Highlight readability in the story text (gold mark, light and dark).
