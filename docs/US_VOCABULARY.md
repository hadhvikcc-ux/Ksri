# US Vocabulary — Learning hub collection

600 authored American English words and phrases in the Learning hub
(**Practice → US Vocabulary**), across six categories of 100:
Daily Life, Business & Work, Technology, Emotions & Character,
Academic C2, and Idioms & Phrasal Verbs.

> Authored reference material written for Ksri — not taken from any
> dictionary or publication. American spelling and usage throughout;
> levels are approximate. The hub screen says this plainly.

## Entry shape

Each entry in `www/us-vocabulary-data.js`
(`window.KSRI_US_VOCABULARY`) carries: `word`, `pos`, `pron`
(US respelling, stressed syllable in capitals), `meaning`, `example`,
`synonyms` (2–3), `collocation`, `category`, and `register`
(formal / neutral / informal / slang — labelled honestly, so slang
is never presented as formal English).

## How it works

- **Lazy load:** `www/us-vocabulary.js` + `www/us-vocabulary-data.js`
  load only on first open, like the IELTS Dictionary, so cold start
  is unaffected and everything works offline after install.
- **Browse:** instant search (word, meaning, synonyms), category
  chips with counts, A–Z letter filter, bookmarks-only filter,
  paged list (60 at a time).
- **Detail:** pronunciation respelling, meaning, example, synonyms,
  collocation, category and register, with Listen (shared
  `speakLearningText`, native TTS first, pause/stop bar), Bookmark,
  and Add to practice.
- **Daily word:** a US word of the day, rotating by local date.
- **Flashcards:** tap-to-reveal cards over the current filters,
  with Listen.
- **Quiz:** 10 multiple-choice questions (word → meaning); wrong
  answers are bookmarked and added to practice automatically.
- **Practice integration:** Add to practice stores a snapshot in
  `ksri_us_vocabulary_v1` and bookmarks it in the SM-2 practice
  engine, exactly like IELTS Dictionary words, so flashcards and
  the daily quiz include them without loading this data.
- **Progress:** bookmarks, practice snapshots and quiz totals live
  in `ksri_us_vocabulary_v1`, which is in the complete-backup
  store list. A failed save warns once per failure streak instead
  of claiming success.

## Phone proof still needed

- Hub row, category chips, A–Z filter, search and detail on a real
  phone (light and dark, elder mode).
- Listen pronunciation through the native TTS plugin, pause/stop.
- Flashcards, quiz wrong-answer bookmarking, Add to practice
  appearing in Practice, daily word.
