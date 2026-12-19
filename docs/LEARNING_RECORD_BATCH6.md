# Learning record-and-compare + content batch 6

Built 2026-12-19. No Firestore rules change, no native change,
no new permission (microphone permission already exists for
voice notes and calls).

## Record-and-compare (`www/learning-record.js`)

Where: every dialogue line in course lessons, every line in
conversations, the story in story lessons, and every C2 Story —
**Record** beside the line/story, next to the existing **Listen**
voice. Tap Record, speak the line, tap Stop, then **Play mine**
and compare with Listen yourself. **Re-record** replaces the
take; **Delete** removes it.

Honest limits, stated in the UI copy:

- **Self-comparison only.** No scoring, no pronunciation
  judgement, no speech recognition, no AI of any kind.
- **On-phone only.** Takes are stored in IndexedDB
  (`ksri-learning-record`, one take per line/story key), never
  uploaded, never sent, and not part of chat backup. Deleting
  is per take, from its own controls.
- A take is capped at **60 seconds** (auto-stop, stated in the
  UI). At the voice-note bitrate (32 kbps) that is roughly
  240 KB a take. One take per key, so storage is bounded by
  the lines actually practised.
- If IndexedDB is unavailable on the device, takes live in
  memory for the session only and the panel says so plainly
  instead of pretending they are saved.
- Microphone permission reuses the voice-note path
  (`requestMedia('audio')`); a denial shows the same
  "Microphone permission needed" guidance with the Android
  Settings path. A mis-tap under 0.4s is discarded with a toast.
- Course ids and progress (`ksri_learning_progress`) are never
  touched; recording keys are separate strings built from the
  existing lesson/conversation/story ids plus line index.

## Content batch 6 (`content/learning-updates.json`)

Version **5 → 6**, `updated` 2026-12-19. Appended 78 items in
the same composition as batches 2–5:

- 12 phrases, 12 idioms, 12 words, 12 expressions
  (`title` + `meaning` + `example`, no `source` label —
  authored reference material, levels approximate)
- 15 Telugu practice words, 15 Hindi practice words
  (`letter` + `name: "Practice word"` + `roman` + `hint` +
  `example`, example = syllable breakdown). Telugu and Hindi
  cover the same 15 everyday meanings (sun, water, curd,
  coffee, bread, residence, room, notebook, paper, morning,
  night, week, year, child, ground).

File totals are now 70 in each English list and 90 Telugu /
90 Hindi — **460 items** in total (was 382).

### Duplicate-freedom

Batch 6 was checked mechanically (normalised: lowercase,
accents folded, punctuation/ellipsis stripped, leading "to "
stripped) against:

- bundled English lists, Vocabulary Upgrade ladders (515 rows),
  course item terms, C2 Stories target vocabulary
- batches 1–5 (232 English items) and bundled Telugu/Hindi
  letters/words plus batches 1–5 script words
- internally within batch 6 (including across the four
  English lists)

Checks: exact normalised equality; token-sequence containment
in either direction for multi-word terms; single-word
candidates appearing as a token in any existing title/term.
Existing pool checked: 4,080 English entries. Result:
**0 collisions** in English, Telugu and Hindi. (25 first-draft
candidates collided and were replaced before merging.)

### Merge behaviour (real `learningMergeUpdates` from `www/app.js`)

- Phone that already fetched batches 1–5 (382 items, version
  5): tapping Update adds exactly **78** ("Added 78 new items
  to your lists."), stored version rises to 6; a repeat tap
  adds 0 ("Already up to date — no new items.").
- Fresh phone: adds all **460**, stored version 6; repeat
  adds 0.

Pushing `content/learning-updates.json` makes batch 6 fetchable
via the Update button immediately, before the app update with
record-and-compare lands — same as earlier batches.

## Phone proof steps

1. Learning → a course lesson with a dialogue: each line shows
   **Record**; the note says self-comparison only, on-phone,
   never uploaded, 60-second cap. Record a line, **Play mine**,
   then **Listen** — compare. **Re-record**, then **Delete**:
   controls return to plain Record.
2. Conversations → open one: same per-line Record/Play/Delete.
3. C2 Stories → open a story: Record & compare panel under the
   story; record, play back, delete.
4. Deny microphone permission (Android Settings → Apps → Ksri
   → Permissions) and tap Record: the permission guidance
   shows, nothing records, no fake take appears. Re-allow and
   record again.
5. Close and reopen Ksri: a saved take still shows **Play
   mine** (IndexedDB persistence).
6. Learning hub → **Update** on a batch-5 phone: "Added 78 new
   items to your lists." Tap again: "Already up to date — no
   new items." New items appear under "New from updates" /
   "More Practice".
