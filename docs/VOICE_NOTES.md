# Voice notes

WhatsApp-style voice notes on the free Spark plan: the audio itself
travels inline in the Firestore message (small-file path, ~700k
base64-char guard), never Firebase Storage.

## Recording

- **Press and hold** the mic button to record; **release to send**.
  A plain tap (< 0.7 s) is discarded with a "Hold the mic…" toast —
  there is no tap-to-record mode.
- **Slide left** past 80 px: the recording bar turns red and reads
  "Release to cancel". Releasing discards the note (nothing is
  sent); sliding back disarms the cancel.
- **Slide up** past 80 px: recording **locks** hands-free. The bar
  shows the timer, live level bars, and explicit **Delete** /
  **Send** buttons.
- The bar shows a live timer and live level bars (WebAudio analyser
  RMS). If the analyser is unavailable the bars stay flat; the
  timer is always real.
- Notes are capped at **2:00** (auto-sent with a toast) so they fit
  the inline budget; recording uses 32 kbps where the WebView
  accepts a bitrate hint.
- The container type comes from `MediaRecorder.mimeType` (webm on
  Android Chrome, mp4 where that is what the device produces),
  not a hardcoded guess.
- Sending still goes through the central send guard
  (`guardCanSend` + restored-chat guard), checked at press **and**
  again at send time — a chat that becomes blocked / only-admins
  while recording does not receive the note.
- Switching or closing the chat while recording cancels it with a
  toast rather than sending into a chat you left. A system gesture
  interruption (pointer cancel) also discards.
- Permission denied shows the existing microphone guidance modal;
  nothing is recorded or sent.

## Waveform

Three honest paths, in order:

1. **Captured peaks**: while recording, analyser amplitude samples
   are downsampled to **48 values (0–100)** and stored on the
   message as `voicePeaks` — under ~200 bytes in the Firestore doc
   next to the audio. Receivers render the real shape immediately.
2. **Decoded peaks**: notes without `voicePeaks` (older notes,
   peers on old builds, analyser unavailable) are decoded with
   WebAudio (`decodeAudioData`) on first play/seek; derived peaks
   and the true duration are cached on this phone.
3. **Uniform bars**: if decoding is unsupported or fails, the
   bubble shows uniform bars as a progress/seek track. Ksri never
   invents a random waveform.

Peaks from other phones / backup files are validated (8–64 small
numbers, clamped 0–100) before rendering. `voiceSecs` (one decimal)
is still stored because MediaRecorder webm carries no usable
duration metadata.

## Playback

- One shared player: **only one note plays at a time**. Starting
  another note, switching/closing the chat, a call ringing or
  starting, or starting a recording pauses the current note and
  remembers its position.
- **Speed**: tap the pill on any bubble to cycle **1× → 1.5× → 2×**.
  It is a global, persisted preference (`audio.playbackRate`),
  applied immediately to the playing note and to later notes. The
  label is always visible.
- **Scrubbing**: tap or drag on the waveform to seek, paused or
  playing; played bars highlight. Progress is always repainted
  from the audio element's real `currentTime`, so if the WebView
  cannot seek inside the recording format the highlight shows
  where playback actually is instead of pretending.
- **Resume**: per-note position persists on this phone
  (`ksri_voice_prefs` in localStorage, separate from chat state)
  across pause, chat switch, backgrounding and app restart.
  Reaching the end resets the note to the start. The bubble shows
  elapsed / total (−remaining) while part-played, total otherwise.

## Needs phone proof

WebView behaviour that tests cannot prove: `playbackRate`
audibility at 1.5×/2×, seeking inside MediaRecorder webm,
`decodeAudioData` of webm/opus for old notes, slide gestures with
pointer capture on the device, analyser levels on the real mic,
and resume after a full app restart.
