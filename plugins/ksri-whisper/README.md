# ksri-whisper — on-device Whisper transcription for Ksri

Transcribes voice notes on the phone itself with Whisper tiny
(ONNX), through the prebuilt ONNX Runtime Android AAR. No server,
no cloud inference, no paid plan, no NDK, no model file in the repo.

## Model (verified 2026-12-06, Hugging Face API + repo tree)

Repo: **`pdnhan/whisper-tiny-mobile`** — Apache-2.0. An int8 ONNX
copy of OpenAI's multilingual Whisper tiny, made from
`Xenova/whisper-tiny` (commit
`5332fcc35e32a33b86612b9a57a89be7906102b1`) by stripping the
attention-map graph outputs, which ONNX Runtime otherwise keeps in
memory. The author measured 345 MB peak memory for one tiny
transcription (ORT 1.31.1, 4 threads) vs 513 MB for Xenova's files,
and identical tokens to the original on test clips. Whisper itself
is Apache-2.0 on Hugging Face (the code/weights in openai/whisper
are MIT).

Files downloaded at runtime (first use, Wi-Fi-only by default —
see `www/ai-models.js`, registry entry `whisper-tiny`) into the
app's `filesDir/ksri-models/`:

| File | Size | URL path under the repo |
| --- | --- | --- |
| `encoder_model_quantized.onnx` | 10,124,670 B | `onnx/encoder_model_quantized.onnx` |
| `decoder_model_merged_quantized.onnx` | 30,724,969 B | `onnx/decoder_model_merged_quantized.onnx` |
| `tokenizer.json` | 2,480,466 B | `tokenizer.json` |
| `config.json` | 2,248 B | `config.json` |
| `generation_config.json` | 3,716 B | `generation_config.json` |
| `preprocessor_config.json` | 339 B | `preprocessor_config.json` |

Total **43,336,408 B (~41.3 MiB)**. The registry entry uses flat
file names (`encoder_model_quantized.onnx`, …); the plugin resolves
them under `filesDir/ksri-models/`.

## Runtime

`com.microsoft.onnxruntime:onnxruntime-android:1.32.0` (Maven
Central, published 2026-11-14, MIT licence) — prebuilt AAR, no
NDK/CMake in CI. `onnxruntime-extensions-android` (0.13.0) was
checked and is **not** needed: the tokenizer and the mel front-end
are implemented in pure Kotlin below, so the only native code in
the APK is ONNX Runtime itself.

## How it works (native side)

- `KsriWhisperPlugin.kt` — Capacitor bridge: `isLoaded`,
  `loadModel({files})`, `transcribe({audioBase64, language})`,
  `transcribePcm({pcmBase64, sampleRate, language})`,
  `unloadModel`. Inference runs on a single background thread.
- `WhisperAudio.kt` — audio front-end, pure Kotlin:
  - Voice notes are webm/opus (MediaRecorder), decoded with the
    platform `MediaExtractor` + `MediaCodec` (Opus supported since
    API 21); plain WAV is parsed directly. Resampled to 16 kHz
    mono by linear interpolation.
  - Log-mel exactly as Whisper was trained: n_fft 400, hop 160,
    reflect-pad 200, periodic Hann window, 80 Slaney mel filters
    (0–8 kHz, area-normalised), log10 floored 8 below the peak,
    then `(x + 4) / 4`, 3000 frames (30 s, right-padded).
  - One deliberate deviation: a 512-point FFT (window zero-padded)
    instead of a 400-point DFT — the next power of two, as
    transformers.js does — so the filter bank is built for 257 bins
    instead of 201. The filters are defined in Hz, so the mel
    energies match up to triangle sampling.
- `WhisperEngine.kt` — ORT sessions + greedy decode. Encoder takes
  `input_features` [1, 80, 3000], outputs `last_hidden_state`.
  The merged decoder follows the transformers.js protocol: first
  step feeds the full prompt `[50258, <lang>, 50359, 50363]` with
  `use_cache_branch=false` and empty past tensors `[1, 6, 0, 64]`;
  later steps feed one token with `use_cache_branch=true` and the
  previous `present.*` as past. Greedy argmax, stop at
  `<|endoftext|>` (50257), max 224 tokens, with the
  `generation_config.json` suppress list. Session input/output
  names are discovered at runtime, so a re-export with renamed
  nodes still works.
- `WhisperTokenizer.kt` — detokenizer, pure Kotlin: reads the
  `vocab` out of `tokenizer.json` and decodes ids through the
  GPT-2 byte-level alphabet (UTF-8). Special tokens are dropped.

## JS API (www/app.js)

- `getWhisperPlugin()` / `whisperAvailable()` — plugin presence
  (same seam as the PiP plugin; never user-agent sniffing).
- `transcribeVoice(mid)` — voice-note Transcribe button: if
  `window.KsriModels` is absent it toasts plainly ("AI models are
  still setting up — try again"); otherwise it ensures the model
  is downloaded (`KsriModels.ensureModel('whisper-tiny')`), loads
  it into the plugin, and transcribes the note's webm data URL.
  While transcribing the message shows "Transcribing
  on-device…". On failure it toasts plainly and keeps the old
  transcript (if any). Works offline once the model is downloaded.
  The old path generated a random canned sentence — it was a fake
  transcript, so it is gone, not kept as a fallback.
- Live captions: `toggleLiveCaptions(btn)` on both call screens
  (1:1 `showRealCallScreen`, group `showGroupCallScreen`), a `CC`
  button next to Mute. When on, the remote stream is tapped with
  an `AudioContext` + `ScriptProcessorNode` (through a zero-gain
  node, so the call audio is not doubled), PCM is resampled to
  16 kHz, and every 8 s window goes to `transcribePcm`. The
  captions line (`#call-captions`) shows the latest real
  transcription, or "Listening…" while the first window fills.

## Honest limits

- **Unproven on a phone.** Nothing here has run against the real
  model files in this sandbox (no model file, no Android runtime).
  The wiring is pinned by tests with fakes; CI proves the Kotlin
  compiles and the plugin loads; the first real transcription on
  the phone is the proof. The two riskiest unverified pieces are
  the merged-decoder cache protocol (empty past tensors on step
  one) and the WebView audio tap for live captions — both surface
  their real error text instead of failing silently, so the phone
  test can diagnose them.
- **Live captions lag.** Whisper tiny needs a whole 8 s window
  plus a greedy decode per chunk, so captions trail the speaker
  by several seconds. They are delayed captions, not real-time.
  In a group call the tap attaches to every peer stream present
  when captions are turned on; a peer who joins later is not
  tapped until captions are toggled off and on again.
- **30 s cap.** A voice note longer than 30 s is transcribed from
  its first 30 s only (Whisper's fixed window).
- **Kotlin compile not proven in this sandbox** (no kotlinc
  here); CI is the compile proof, as for the other ksri-* plugins.
