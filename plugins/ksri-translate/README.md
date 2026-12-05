# ksri-translate — on-device translation for Ksri

Translates chat messages on the phone with Helsinki-NLP OPUS-MT
(Marian) models in ONNX form, run by ONNX Runtime. No server, no
cloud inference, no paid plan. Once a model is downloaded, translation
works fully offline.

## Models (all verified on Hugging Face, 2026-12-06)

One model file-set per direction — a single small model cannot cover
200 languages. Six registry entries (exact data in `models.json`,
which is the source the coordinator copies into `www/ai-models.js`):

| Entry | Repo | Direction | Download |
| --- | --- | --- | --- |
| `ksri-translate-en-hi` | `Xenova/opus-mt-en-hi` | en → hi | 116,286,658 B |
| `ksri-translate-hi-en` | `Xenova/opus-mt-hi-en` | hi → en | 115,339,194 B |
| `ksri-translate-en-es` | `Xenova/opus-mt-en-es` | en → es | 119,006,287 B |
| `ksri-translate-es-en` | `Xenova/opus-mt-es-en` | es → en | 119,006,252 B |
| `ksri-translate-en-mul` | `Xenova/opus-mt-en-mul` | en → te | 117,909,522 B |
| `ksri-translate-mul-en` | `Xenova/opus-mt-mul-en` | te → en | 117,980,739 B |

Each entry downloads 5 files: `onnx/encoder_model_quantized.onnx`
+ `onnx/decoder_model_quantized.onnx` (int8-quantised, ~110 MB
together) + `tokenizer.json` (~6.5 MB) + `config.json` +
`generation_config.json`. The `*_quantized.onnx` files are the ones
transformers.js loads by default; sizes above were read from the
Hugging Face API tree listings, not estimated.

Licence: **Apache-2.0** (the licence declared on the upstream
Helsinki-NLP repos; the Xenova exports inherit it). Note: one
redistributor (OptimaMT) describes the OPUS-MT weights as CC-BY-4.0 —
either way it is a permissive licence allowing commercial use, and
nothing here is non-commercial. NLLB (CC-BY-NC) was deliberately NOT
used.

Why these, and what was ruled out (in the order the brief asked):

- **(a) Bergamot Marian in ONNX form — no such thing.** Bergamot
  ships Marian intgemm binaries (`.intgemm8.bin`), not ONNX, and
  there is no verified ONNX export of a Bergamot model. Ruled out.
- **(b) Madlad-400 (T5) ONNX — exists, Apache-2.0, but 4.94 GB
  int8** (`TigreGotico/madlad400-3b-mt-onnx`: encoder 1.34 GB +
  decoder 1.87 GB + decoder-with-past 1.73 GB). Ruled out on size
  and RAM for a phone chat app.
- **(c) HY-MT 1.5 ONNX — exists** (`onnx-community/HY-MT1.5-1.8B-ONNX`,
  36 languages incl. hi/te/es) **but the q4 build is ~1.2 GB**, it is
  a prompt-based causal LLM (not a translation encoder-decoder), and
  its licence is the Tencent Hunyuan Community Licence, not a fully
  permissive one. Ruled out as the first choice.
- **(d) Helsinki-NLP opus-mt ONNX exports — chosen.** Small
  (~115–120 MB per direction), Apache-2.0, proven on-device by
  transformers.js and by Android apps (e.g. Hi Talk, which ships
  the same int8 opus-mt exports with ONNX Runtime).

There is **no dedicated Helsinki opus-mt-en-te / opus-mt-te-en**
pair model — Telugu is covered only through the multilingual
`opus-mt-en-mul` (en → many) and `opus-mt-mul-en` (many → en)
models. That is why Telugu uses the `*-mul` entries while Hindi and
Spanish get dedicated (better-quality) pair models. The multilingual
models also cover Tamil, Kannada and 100+ other languages in the
same download — adding another target language later is a registry
change (a new `pairs` entry pointing at the same model id) plus a
language name in the picker, not a new download.

Honest quality note: the multilingual `mul-en` model is weaker on
Telugu → English — it sometimes transliterates instead of
translating. That is why hi → en and es → en use dedicated models
instead of `mul-en`. If Telugu → English quality disappoints on the
phone, the fix is a better Telugu model, not more code here.

## How the user gets there

1. Settings → AI models → download a translation model (Wi-Fi only
   by default, progress / pause / cancel / resume — worker A's
   manager UI).
2. Long-press a message → Translate → pick a language. A language
   whose model is downloaded is marked "(on-device)" and translates
   with the model; anything else uses the built-in dictionary, as
   before. While the model works the picker shows
   "Translating on-device…"; a failure toasts plainly and falls back
   to the dictionary.

## Runtime

- `com.microsoft.onnxruntime:onnxruntime-android:1.32.0` — the
  prebuilt AAR from Maven Central (latest stable, 2026-11-14). No
  worker had pinned a version, so this plugin pins its own. The AAR
  bundles the native runtime for all ABIs; at integration the app
  can add `ndk { abiFilters 'arm64-v8a' }` to keep the APK small.
- No NDK, no CMake, no extra native library. The only native code
  is inside the ONNX Runtime AAR.

## Tokenizer — how it runs on-device

Marian models use a SentencePiece **Unigram** tokenizer. There is
no JVM SentencePiece library on Maven that fits this app, so the
tokenizer is implemented in pure Kotlin
(`MarianUnigramTokenizer.kt`) over the `tokenizer.json` every Xenova
export already ships:

- `model.vocab` gives [piece, score] pairs; encoding is the standard
  Unigram Viterbi search for the highest-scoring segmentation.
- `pre_tokenizer` is Metaspace ("▁", prepend always) and the decoder
  is Metaspace — both implemented in the same file.
- Special ids (`<pad>`, `</s>`, `<unk>`) come from `added_tokens`;
  decoder-start / EOS come from `generation_config.json` (Marian
  defaults 65000 / 0 when absent).
- Multilingual models need a sentence-initial language tag
  (`>>tel<<` for Telugu, `>>hin<<`, `>>spa<<`, …). The tag is
  looked up in the loaded model's own vocab at load time — never
  hard-coded per pair — and translation fails plainly if the loaded
  model has no tag for the requested language.

Limits (see the file header): normalisation is NFKC + whitespace
collapsing, which matches the SentencePiece default normaliser for
ordinary chat text; the precompiled-charsmap form is not
reimplemented, so exotic control characters may segment slightly
differently. Decoding drops special tokens, as transformers does
with `skip_special_tokens`.

## Inference — why the non-merged decoder

The plugin loads `decoder_model_quantized.onnx` (not
`decoder_model_merged_quantized.onnx`): it takes
`(input_ids, attention_mask, encoder_hidden_states,
encoder_attention_mask)` and returns `logits`, so greedy decoding
is a plain loop — encode once, then run the decoder once per output
token and take the argmax of the last position until EOS (or 96
tokens). No KV-cache / `past_key_values` / `use_cache_branch`
plumbing, which is the most fragile part of seq2seq ONNX wiring.
The price is re-running the 6-layer decoder per token: for chat
messages (a few dozen tokens) that is about a second or two on a
phone CPU. Inputs over 128 tokens are truncated (EOS kept).

## JS API (www/app.js)

- `getTranslatePlugin()` / `ensureTranslateModel(entry, src, tgt)` —
  plugin presence, model loading (cached per pair; switching pairs
  unloads the old model first), `window.KsriModels` absent-guard
  ("AI models are still setting up — try again").
- `translateWithModel(mid, lang, src)` / `dictionaryTranslate(mid, lang)`
  — model path, then the dictionary as the permanent fallback.
- `detectMessageLang(text)` — Devanagari → hi, Telugu script → te,
  Spanish diacritics → es, else en; the picker only offers targets
  that differ from the detected source.

## Native API

- `loadModel({files: [absolute paths], srcLang, tgtLang})` →
  `{loaded, src, tgt}`. Files are matched by basename; the quantised
  graphs are preferred, fp32 accepted as a fallback.
- `translate({text, srcLang, tgtLang})` → `{text}`. Rejects when no
  model is loaded or the loaded pair differs.
- `unloadModel()` → `{unloaded}`.
- `getSupportedPairs()` → `{pairs: [{src, tgt}]}` for the loaded model.

## Honest limits

- The real model cannot run in Node: the wiring is pinned by fakes
  in `tests/real-harness.js`; a live inference is only proven by
  the phone test below. The Kotlin compiles in CI (this sandbox has
  no JDK, so no local Kotlin compile was possible).
- First load takes a few seconds (two ~55 MB sessions). Keep-alive
  is per pair: translating into another language reloads the model.
- `minRamMB` 512 in the registry is a floor for `checkDevice`, not a
  measurement: weights are ~110 MB and ORT holds them plus
  activations, so low-RAM phones may still struggle.
- Model files are ~115–120 MB per direction; the user downloads
  only the pairs they need.
