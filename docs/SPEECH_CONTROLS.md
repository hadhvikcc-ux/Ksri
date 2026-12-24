# Speech controls: Pause / Resume / Stop for every Listen

Hadhvik, 2026-12-22: "No pause or stop button for listening or
reading. Same as with learning as well."

## What shipped

- One global speech controller in `www/app.js`
  (`speakLearningText` / `toggleSpeechPause` / `stopLearningSpeech`)
  covers every Listen / read-aloud entry point, because they all
  already speak through `speakLearningText`: IELTS Dictionary
  Listen, Learning hub conversations, course lesson dialogues and
  stories, C2 Stories, practice Listen, daily word, Maths lesson
  Listen, dictation Listen, and elder-mode read-aloud.
- While speech is active or paused, a floating bar (`#speech-bar`
  in `www/index.html`, styles in `www/styles.css`) sits above the
  pill, safe-area aware, showing what is being read plus big
  **Pause/Resume** and **Stop** buttons (52px, 64px in elder
  mode, dark/light via theme variables, no animation).
- The native plugin (`@capacitor-community/text-to-speech` 8.0.2)
  exposes only `speak` + `stop` — there is no native pause. Text
  is therefore chunked into sentences (merged to ~200 chars, long
  sentences split on clause breaks): Pause stops the engine and
  remembers the chunk; Resume re-speaks the current sentence and
  continues. The bar states this plainly while paused:
  "Paused — Resume restarts this sentence".
- The WebView `speechSynthesis` fallback uses the engine's own
  true `pause()` / `resume()`; utterances are chunked the same way.
- Starting new speech stops current speech first — two voices
  never overlap. Tapping a Listen/Stop toggle while speaking
  (including paused) stops it, as before.
- Leaving the screen stops speech: hub close, Learning back,
  dictation/IELTS close, and tab switch all call
  `stopLearningSpeech()`. The bar hides on end, stop, or error.
- No engine available: the existing plain toast, no bar, no crash.

## Phone proof (pending)

Update in-app; open an IELTS word → Listen → Pause → Resume →
Stop; same in a Learning lesson dialogue and a C2 story; confirm
Resume restarts the current sentence on the native engine and
calls/chats are unchanged.

## Accessibility (caretaker 2026-12-24)
The bar preserves keyboard/switch focus across Pause/Resume
rebuilds (the focused button is re-focused after re-render),
the status note is an `aria-live="polite"` region, Pause
carries `aria-pressed`, and both buttons have explicit
`aria-label`s. The WebView `voiceschanged` listener is removed
whichever path (event or timeout) starts speech, so repeated
Listen taps no longer accumulate listeners.
