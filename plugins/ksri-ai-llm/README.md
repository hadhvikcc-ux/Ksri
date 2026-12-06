# ksri-ai-llm — on-device LLM for Ksri

Runs a Gemma model the user downloads into the app's private
storage, through the MediaPipe LLM Inference API (prebuilt
`tasks-genai` AAR). Fully offline once downloaded: no server, no
cloud inference, no paid plan.

## Model (verified, not guessed)

- **Repo:** `litert-community/gemma-4-E2B-it-litert-lm` (Hugging
  Face, not gated — no HF token, no licence click)
- **File:** `gemma-4-E2B-it.litertlm` — **2.59 GB**, CPU/GPU
  bundle for all ARM64 Android devices
- **Licence:** Apache-2.0 (repo metadata; Gemma weights under the
  Gemma Terms of Use)
- **Download URL:** `https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm`
- **Runtime:** `com.google.mediapipe:tasks-genai:0.10.35`
  (latest, 2026-04-27, Google Maven — not Maven Central).
  Gemma 4 support (`.task` and `.litertlm`) landed in 0.10.27.

Why the `.litertlm` and not the repo's `.task`: the only `.task`
in that repo is `gemma-4-E2B-it-web.task` (2 GB), the WebGPU
variant built for the browser JS runtime — text-only, tuned for
WebGPU. The native Android bundle is the `.litertlm`, and
MediaPipe 0.10.27+ loads it (Google's own LLM Inference guide:
`.litertlm` files are "ready to use with the LLM Inference API
for Android"). Fallback if this ever fails to load: Gemma 3 1B
`.task` (lighter, ~1 GB), then a LiteRT-compatible Qwen
(`.litertlm`, never GGUF — that would need llama.cpp/NDK).

## How the user gets there

1. Settings → **On-device AI models** → **Download** next to
   "Gemma 4 E2B" (Wi-Fi only by default; ~2.6 GB, resumable —
   closing the app keeps the partial file and the next attempt
   resumes it with an HTTP Range request).
2. The model needs a phone with **at least 8 GB RAM** and ~3 GB
   free storage. Weaker phones are refused plainly before the
   download starts ("This phone needs at least 8 GB RAM for this
   model").
3. Once Ready, Ksri AI answers from the local model, "Catch me
   up" summarises a chat, and smart replies are generated from
   the last messages. Without the model, the old keyword replies
   stay as the fallback.

## JS API (www/app.js)

- `getAiLlmPlugin()` — plugin presence seam (mirrors
  `getNativeBiometricPlugin`); null on web/preview.
- `ensureAiLlmLoaded()` — loads the downloaded model once per
  session via `loadModel({ path })`; the path comes from
  `KsriModels.getModelPath('gemma-4-e2b')`.
- `generateAiText(prompt, maxTokens, opts?)` —
  Promise<string|null>: null when the model/plugin is absent or
  the generation is too slow (callers fall back). `opts.onPartial
  (text, done)` receives the streamed answer (full text so far,
  `done` on the last piece); `opts.onStatus('loading' |
  'generating')` reports the load/generate transition. The
  promise settles exactly once on every path:
  - **Load watchdog** — the one-time model load may take up to
    `aiLoadMs()` (default 3 min, overridable via
    `window.KSRI_AI_LOAD_MS`); on timeout the in-flight load
    promise is cleared so a retry can re-attempt, and the caller
    settles null.
  - **First-token watchdog** — once generating, the first word
    must arrive within `aiFirstTokenMs()` (default 60 s,
    overridable via `window.KSRI_AI_FIRST_TOKEN_MS`); on timeout
    the native generation is cancelled (`cancelGenerate`) and the
    caller settles null. Without `addListener` (web/preview) the
    call falls back to the resolve-only path with no first-token
    watchdog — that path only exists where there is no real model.

## Native side

- `KsriAiLlmPlugin.kt` — `loadModel({path, maxTokens?})`,
  `generate({prompt, maxTokens?, generationId?})` (STREAMING: one
  fresh `LlmInferenceSession` per call — the session applies
  Gemma's chat template — via `generateResponseAsync` with a
  `ProgressListener`; each incremental chunk is accumulated and
  emitted as an `aiPartial` event `{generationId, text, done}`
  with the full text so far; the call resolves once with the full
  text when the future completes, or rejects on error),
  `cancelGenerate({generationId})` (stops the in-flight async
  generation via `session.cancelGenerateResponseAsync()`; resolves
  `{cancelled: true}` only when the id matches the active
  generation, else `{cancelled: false}`), `unloadModel()`,
  `isLoaded()`, `getDeviceInfo()` (ActivityManager MemoryInfo +
  StatFs). Inference runs on a single background thread; calls
  serialise — the executor task waits on a latch until the async
  generation settles (capped at 10 minutes, so a future that never
  settles cannot wedge the executor forever). The async surface
  was verified against the real 0.10.35 AAR with `javap`:
  `generateResponseAsync(ProgressListener<String>)` →
  `ListenableFuture<String>`, `ProgressListener.run(chunk, done)`
  receives incremental chunks (verified in the bytecode of
  `LlmInferenceSession$1`, which appends each chunk to a
  StringBuilder and hands the listener the new piece),
  `cancelGenerateResponseAsync()` cancels the native pending
  process.
- `android/build.gradle` — the tasks-genai dep only. The AAR
  (~42 MB) ships its own JNI libs: no NDK, no CMake, no workflow
  change. `google()` already resolves Google Maven.
- `AndroidManifest.xml` — empty (no permissions/services).

## Honest limits

- Streaming emits the full text so far on every partial, but the
  first token is still slow on CPU: loading a 2.6 GB model takes
  seconds to a minute, and the first generated token after that
  can take tens of seconds. The app shows a loading state and a
  first-token watchdog so a stuck generation falls back instead
  of spinning forever — the plugin never pretends to be fast.
- No image input in v1: `LlmInferenceSession.addImage()` in
  0.10.35 takes an `MPImage`
  (`com.google.mediapipe.framework.image.MPImage`), not a
  `Bitmap` — that class lives in a separate MediaPipe artifact,
  and pulling in the extra dep chain untested is not worth a red
  CI build. The model file itself carries a vision encoder, so
  ask-about-photo is a follow-up, not a runtime limitation.
- MediaPipe LLM Inference is in **maintenance-only mode**;
  Google recommends LiteRT-LM for new projects. This plugin
  deliberately stays on the maintained-but-stable tasks-genai
  AAR because it is a verified prebuilt AAR with no NDK — if
  LiteRT-LM ships a verified prebuilt Android AAR later, the
  plugin can swap runtimes behind the same JS seam.
- Nothing here is proven until the user downloads the model on
  Wi-Fi and asks Ksri AI a question on the phone (a full local
  `assembleDebug` is not possible in this sandbox; CI is the
  end-to-end proof, and the Kotlin was checked against the real
  0.10.35 AAR's API surface).
