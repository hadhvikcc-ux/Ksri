# IELTS Dictionary — C1/C2

Learning hub → **IELTS Dictionary — C1/C2** (added 2026-12-22 at
hadhvik's request: "Add dictionary with IELTS words of C1/C2", then
"Add 3000 words").

## What it is

- **3,000 words** across ten IELTS topics: Education, Environment,
  Technology, Health, Society, Economy, Work, Crime & Law, Culture,
  Science (about 300 per topic, C1 and C2 roughly balanced).
- Every entry: word, part of speech, CEFR level (C1 or C2), simple
  meaning, an IELTS-style example sentence, synonyms, a common
  collocation / IELTS phrase, and word family where useful.
- **Authored for Ksri in plain words.** Nothing is copied from a
  dictionary or publication. It is **not an official IELTS list** and
  the C1/C2 levels are **approximate** — the dictionary screen says
  so plainly.

## Using it

- **Search** instantly by word or meaning; browse **A–Z**; filter by
  **C1 / C2**, by **topic**, or show **★ Bookmarks** only.
- Tap a word for its detail card: meaning, example, "Use it like
  this" collocation, similar words, word family.
- **Listen** speaks the word and example through the same
  native-TTS-first path as the rest of Learning (native plugin →
  WebView speech → plain toast if no audio).
- **☆ Bookmark** saves the word. **Add to practice** puts it into
  the existing SM-2 practice engine (Practice → Bookmarks, and the
  flashcard pool) as a snapshot, so it stays in practice even
  without opening the dictionary again.
- **IELTS word of the day** — one word per day, same all day.
- **IELTS word quiz** — 10 multiple-choice questions alternating
  word→meaning and meaning→word, distractors preferring the same
  topic. Score is kept; words answered wrong are automatically
  bookmarked and added to practice. No AI judgement — plain
  right/wrong checking.

## Storage and backup

Bookmarks, added-to-practice snapshots and quiz totals live under
`ksri_ielts_dictionary_v1` (its own key; course progress and
practice state are not touched directly). The key is in the
complete-backup store list (`www/backup-complete.js`), so backups
carry it and restore merges it (bookmarks union, quiz best never
lowered).

## Loading / size

`www/ielts-dictionary.js` (module) and
`www/ielts-dictionary-data.js` (compact array rows) lazy-load only
when the dictionary is first opened — cold start is unaffected and
everything works offline after install. Data file is 656 KB (672,006 bytes) for 3,000 words —
large, which is exactly why it lazy-loads; rows are compact arrays
`[word, pos, level, topicIndex, meaning, example, synonyms,
collocation, wordFamily]` to keep it as small as a 3,000-word
dictionary reasonably gets.

## Honest limits

- Levels are approximate and the list is authored reference
  material, not an official IELTS/Cambridge list; a word's level
  can differ between published lists.
- Meanings are deliberately simple one-line glosses, not full
  dictionary definitions with every sense.
- Listen quality depends on the phone's TTS engine, as elsewhere
  in Learning.
- Added-to-practice words join the practice pool as bookmarks;
  they are not forced to the front of the flashcard queue.

## Phone proof (pending)

Update in-app → Learn → IELTS Dictionary — C1/C2: search a word,
open its detail, Listen, bookmark it, Add to practice (check
Practice → Bookmarks), play the quiz and miss one on purpose
(check it lands in bookmarks), filter C2 + a topic, browse a
letter. Confirm calls/English/Maths unchanged.

## Daily word + accessibility + save honesty (caretaker 2026-12-25)
The word of the day rolls at local midnight (previously UTC,
05:30 IST). Filter chips carry `aria-pressed`, the search box
has an `aria-label`, and bookmark state is announced on the
detail button and bookmarked rows. A failed progress write
(storage full/blocked) warns once per failure streak.
