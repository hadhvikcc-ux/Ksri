# Learning dictation + guided writing (www/learning-dictation.js)

Two self-contained Learning exercises: **dictation** (listen,
type, exact word-by-word diff) and **guided writing** (~24
authored prompts across the Module 11 Advanced Writing
themes, with structure, self-check checklist and on-phone
drafts). Progress and drafts live in localStorage under
`ksri_dictation_v1` only — course progress
(`ksri_learning_progress`), record-and-compare keys and app
state are never touched.

Honesty rules, stated in the UI (`COPY`):

- Dictation checking is plain string comparison. No AI, no
  speech recognition, no pronunciation/grammar judgement —
  same rule as `learning-record.js`.
- Guided writing has **no AI marking**: Ksri counts words,
  saves the draft on this phone, and the checklist is the
  learner checking their own work.

## Dictation

Flow: pick a sentence → text hidden (source label + word
count shown) → **Listen** speaks it via an injected `speak`
function → learner types → **Check** shows the sentence, a
word-by-word diff and a score → **Retry** / **Next** /
**Skip**. **Hint** shows first letters; **Reveal** shows the
sentence (a revealed attempt still diffs honestly but does
not update the best score).

- Scoring: `diffWords(expected, typed)` aligns words by
  longest-common-subsequence, so one missing word does not
  mark every later word wrong. Statuses: `correct`,
  `wrong` (substitution), `missing`, `extra`.
  Score = correct / max(expected words, typed words) — extra
  words count against the score too.
- Normalisation, stated in the UI (`COPY.normalizeNote`):
  case and punctuation are ignored, apostrophes and hyphens
  included (`don't` = `dont`, `it's` = `its`,
  `well-known` = `well known`). Spelling and word choice
  must match exactly. Trade-off of ignoring punctuation:
  `its`/`it's` are conflated — stated, not hidden.
- Sentences are filtered to 3–35 words (shorter is trivial,
  longer is a memory test), de-duplicated, shuffled into a
  round; the next round reshuffles without immediately
  repeating the last sentence.
- Progress recorded per Check (re-checking unchanged text
  does not double-record): attempts, total correct/words,
  best score per sentence id (unrevealed only), completed
  counts, last score.

### Where sentences come from

The coordinator passes sentences; `collectSentences` builds
them from the real Learning shapes:

```js
var sentences = KsriDictation.collectSentences({
  course: window.KSRI_LEARNING_COURSE,     // dialogue lines, item examples, story sentences
  content: window.KSRI_LEARNING_CONTENT,   // conversation lines
  stories: window.KSRI_C2_STORIES          // story sentences
}, { limit: 1000 });
```

Any subset may be passed; `conversations: [...]` may replace
`content`. Sentence ids are stable (`lesson:<lessonId>:line:<n>`,
`convo:<id>:line:<n>`, `c2:<storyId>:<n>`), so best scores
survive content updates that preserve lesson ids. Collection
round-robins across sources (each module, conversations, C2
Stories) before applying the cap, so the limit trims every
source evenly instead of dropping Module 11/conversations/
stories (the course alone fills 1000). Verified against the
real data 2026-12-20: 2,327 candidate sentences uncapped,
1,000 at the default cap with every source represented.
Plain strings or `{id, text, source, who}` are also accepted
by `mount`/`normalizeSentences`/`pickSentence`.

Learning data is lazy-loaded (`docs/LEARNING_LAZY_LOAD.md`):
call `ensureLearningData()` first, or the pool is empty and
the home screen says so plainly (`COPY.noSentences`) with
dictation disabled. Guided writing needs no Learning data.

## Guided writing

24 authored prompts, 2–3 per Module 11 lesson theme
(professional email, formal requests, reports, proposals,
complaints, meeting follow-ups, CV & cover letter, academic
essay, concise writing, editing). Each prompt carries
`{id, theme, lessonId, title, prompt, audience,
targetWords: [min, max], structure: [...]}` — `lessonId`
ties it back to its course lesson (`c1-write-*`) if the
coordinator wants a "revise the lesson" link.

Writing screen: prompt + audience + target length, numbered
structure to follow, textarea with live word count vs
target, 9-item self-check checklist (purpose, structure,
linking words, tense, sentences, punctuation, spelling,
closing, read-aloud), mark-done toggle, clear draft
(two-tap confirm). Drafts + checklist ticks auto-save on
every keystroke/tick to `ksri_dictation_v1`; a failed save
(storage full) is reported in the save note, never faked.
Draft cap 20,000 characters per prompt.

## API — `window.KsriDictation` (Node: `require`)

```js
var controller = KsriDictation.mount(container, {
  sentences: sentences,          // from collectSentences or plain list
  speak: speakLearningText,      // injected; defaults to window.speakLearningText
  stopSpeak: stopLearningSpeech, // injected; defaults to window.stopLearningSpeech
  initialView: 'home',           // 'home' | 'dictation' | 'writing'
  autoFocus: true,
  onProgress: function (progress) {} // optional hook after each save
});
controller.show('dictation' | 'writing' | 'home');
controller.setSentences(list);   // e.g. after lazy data arrives
controller.attach(el);           // re-render same state into a new element
controller.refresh();            // reload progress from storage, re-render
controller.getState();           // {view, sentence, typed, result, revealed, promptId, progress, summary}
controller.destroy();            // remove listeners, stop speech, clear container
```

`mount` renders into the coordinator-owned container and
wires its own delegated `click`/`input`/`change` listeners
**inside that container** (`data-action` attributes; no
inline `onclick`). Typing never triggers a re-render (caret
is preserved); word-count/save-note/checklist-count update
in place. `init` is an alias for `mount`.

Pure helpers exported for tests/coordinator use:
`collectSentences`, `normalizeSentences`, `pickSentence`,
`splitSentences`, `diffWords`, `tokenize`, `normalizeWord`,
`wordCount`, `promptById`, `PROMPTS`, `CHECKLIST`,
`loadProgress`, `saveProgress`, `emptyProgress`,
`recordAttempt`, `progressSummary`, `draftFor`, `COPY`,
`STORAGE_KEY`, and render helpers `homeHtml`, `dictationHtml`,
`diffHtml`, `writingListHtml`, `writingHtml` (HTML strings,
existing app classes: `learn-body`, `learn-entry`, `row`,
`micro-label`, `btn-primary`, `btn-outline`, `muted`…; all
user text escaped; the dictation sentence is not rendered
at all before Check/Reveal). Storage is injectable
(`opts.storage`, `_setStorageForTest`) for Node tests.

Storage shape (`ksri_dictation_v1`):

```js
{ version: 1,
  dictation: { attempts, totalCorrect, totalWords,
               bestById: {}, completedById: {},
               lastScorePct, updatedAt },
  writing:   { drafts: { promptId: {text, checks: {}, updatedAt} },
               doneById: {} } }
```

Corrupt/missing storage loads as empty progress; saves that
fail return `false` and are surfaced in the writing UI.

## Integration hooks needed (coordinator)

1. **Script tag** in `index.html` before `app.js` (like
   `learning-record.js`, ~57 KB eager) or inject on first
   open like `maths.js`. Either works; it touches no app
   globals at load time.
2. **⚠ Mount outside `#learning-screen`, or re-attach.**
   `speakLearningText()` calls `renderLearningHub()` when
   speech starts and ends. If dictation is mounted inside
   `#learning-screen`, that re-render replaces the container
   and wipes the typed attempt. Options, in order of
   preference:
   a. Mount in its own overlay/screen element (the
      `channels.js` overlay pattern) with its own back
      handling; pass `speak: speakLearningText`,
      `stopSpeak: stopLearningSpeech`. Hub re-renders then
      happen behind the overlay and cannot touch it.
   b. Keep the controller and call `controller.attach(el)`
      after every hub render — state (including typed text)
      is preserved and re-rendered into the new element.
   c. Pass a `speak` wrapper that calls the native TTS
      plugin / WebView directly without `renderLearningHub`.
      (Duplicates the fallback order `speakLearningText`
      exists to pin down — avoid unless necessary.)
   Also call `controller.destroy()` (or at least the stop
   path) when leaving, so speech does not continue over
   another screen — mirroring `closeLearningHub` calling
   `stopLearningSpeech()`.
3. **Hub entry point**: a row in `renderLearningHub` (e.g.
   under Practice: "Dictation & guided writing") that opens
   the overlay, `ensureLearningData()`s, then mounts (or
   `setSentences(collectSentences(...))` on an existing
   controller). Back behaviour: `learningBack` equivalent
   for the overlay; the module's own Done/Back buttons only
   navigate within itself (home ↔ dictation ↔ writing).
4. **Tests** to add (coordinator): `diffWords` statuses and
   score (missing/extra/substitution, normalisation),
   `collectSentences` filtering/cap/round-robin, progress
   round-trip + revealed-best rule, prompt/checklist shape
   (24 prompts, unique ids, lessonIds exist in Module 11),
   sentence not present in pre-check HTML, XSS escaping in
   typed text/drafts. Node-requireable, fake storage/DOM
   suffice (mount needs only `addEventListener`,
   `innerHTML`, `querySelector`).

## Limits (state these, do not paper over them)

- Dictation quality is bounded by TTS: homophones
  (their/there) are genuinely ambiguous by ear, and the
  diff will mark the other spelling wrong. The hint/reveal
  path is the escape hatch; there is no homophone allowance.
- Normalisation conflates `its`/`it's` etc. (above).
- Sentence splitting for stories is regex-based; abbreviations
  like "Mr." can split a sentence early. Filtered lengths
  keep the damage small, and dialogue/example lines (the
  majority) are unaffected.
- No slow-playback: `speakLearningText(text)` has no rate
  parameter, so Listen-again is the only replay. Do not add
  a fake "slow" button without a real rate path.
- Drafts/progress are on-phone only, not in chat backup,
  and are lost if app data is cleared. The UI says drafts
  are saved on this phone.
- Guided writing gives structure and a checklist only — no
  grammar/spelling checking of any kind is performed.

## Phone proof needed

Open dictation from the hub → Listen speaks (native TTS) →
type the sentence with one word wrong → Check shows diff +
score → Retry clears, Next advances. Reveal path: best
score unchanged. Kill/reopen Ksri → attempts/drafts still
there. Guided writing: open a prompt, type, leave, return →
draft + checklist ticks restored, word count correct.
Confirm hub re-render during speech does not wipe the typed
attempt (the mount-placement check in hook 2).
