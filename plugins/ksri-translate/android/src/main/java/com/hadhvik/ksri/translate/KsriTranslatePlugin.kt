package com.hadhvik.ksri.translate

import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONObject
import java.io.File
import java.nio.LongBuffer
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.math.min

/**
 * KsriTranslate — on-device message translation for Ksri.
 *
 * Runs Helsinki-NLP OPUS-MT (Marian) models in their Xenova ONNX form
 * (int8-quantised, ~110 MB per direction) with the prebuilt ONNX
 * Runtime Android AAR from Maven Central. No server, no cloud
 * inference, no NDK/CMake step in CI.
 *
 * MODEL FILES (downloaded at runtime by www/ai-models.js into the
 * app's data directory, one folder per registry entry — never bundled
 * in the repo): encoder_model_quantized.onnx,
 * decoder_model_quantized.onnx, tokenizer.json, config.json,
 * generation_config.json. Only the NON-merged decoder is used, on
 * purpose: it takes (input_ids, attention_mask, encoder_hidden_states,
 * encoder_attention_mask) and returns logits, so greedy decoding is a
 * plain loop with no KV-cache / past_key_values plumbing. The cost is
 * re-running the 6-layer decoder once per output token — for chat
 * messages (a few dozen tokens) that is a second or two on a phone
 * CPU, and it removes the most fragile part of the seq2seq wiring
 * (the merged decoder's use_cache_branch + past tensors).
 *
 * TOKENIZER: Marian models use SentencePiece Unigram. The .spm binary
 * is NOT parsed and no native SentencePiece library is used — the
 * Xenova tokenizer.json already carries the Unigram vocab + scores,
 * and [MarianUnigramTokenizer] implements the Viterbi segmentation
 * over it in pure Kotlin (see that file for the honest limits).
 *
 * MULTILINGUAL MODELS (opus-mt-en-mul / opus-mt-mul-en) need a
 * sentence-initial language tag ("<<tel>>"-style, 3-letter ISO code)
 * to pick the target/source language. The tag is NOT hard-coded per
 * language pair: at load time the plugin looks the tag up in the
 * loaded model's own vocab (tagIdFor), and translate() fails plainly
 * when the loaded model has no tag for the requested language.
 * Single-pair models have no tags and need none.
 *
 * THREADING: loading a model and translating both run on one
 * background thread ([executor]); PluginCalls resolve from there,
 * never on the main thread. Only one model is loaded at a time —
 * loading another pair unloads the first.
 *
 * JS API (see www/app.js, getTranslatePlugin / ensureTranslateModel):
 *   loadModel({files: [absolute paths], srcLang, tgtLang}) -> {loaded, src, tgt}
 *   translate({text, srcLang, tgtLang}) -> {text}
 *   unloadModel() -> {unloaded}
 *   getSupportedPairs() -> {pairs: [{src, tgt}]} (the loaded model)
 *
 * HONEST LIMITS — do not claim otherwise: the real model cannot run
 * in Node, so the wiring is pinned by fakes in tests/real-harness.js
 * and the Kotlin compiles only in CI (this sandbox has no JDK).
 * First load takes a few seconds (two ~55 MB sessions); a long
 * message is truncated to [MAX_INPUT_TOKENS] tokens and the output
 * is capped at [MAX_NEW_TOKENS] tokens. Quality is OPUS-MT quality:
 * good on short everyday chat text, weaker on the multilingual
 * model's Telugu→English direction (it sometimes transliterates
 * instead of translating — the app prefers the dedicated models
 * wherever they exist).
 */
@CapacitorPlugin(name = "KsriTranslate")
class KsriTranslatePlugin : Plugin() {

    companion object {
        /** Chat messages are short; longer input is truncated (EOS kept). */
        private const val MAX_INPUT_TOKENS = 128
        /** Greedy decode stops at EOS or after this many new tokens. */
        private const val MAX_NEW_TOKENS = 96
        /** 2-letter (app) -> 3-letter (OPUS-MT tag) ISO codes, for the
            languages the app offers. The tag is only used when the
            loaded model's vocab actually contains it. */
        private val CODE3 = mapOf(
            "en" to "eng", "hi" to "hin", "te" to "tel", "es" to "spa",
            "ta" to "tam", "kn" to "kan", "fr" to "fra", "de" to "deu",
            "pt" to "por", "it" to "ita", "ru" to "rus", "ar" to "ara",
            "zh" to "zho", "ja" to "jpn", "ko" to "kor"
        )
    }

    private val executor: ExecutorService = Executors.newSingleThreadExecutor()
    // Mutable load state is written on the executor thread and read
    // from the plugin-call thread (getSupportedPairs), so it is
    // volatile rather than relying on call ordering.
    @Volatile private var env: OrtEnvironment? = null
    @Volatile private var encoder: OrtSession? = null
    @Volatile private var decoder: OrtSession? = null
    @Volatile private var tokenizer: MarianUnigramTokenizer? = null
    @Volatile private var loadedSrc: String? = null
    @Volatile private var loadedTgt: String? = null
    /** Id of the language tag prepended to the encoder input, or null
        when the loaded model needs none. */
    @Volatile private var langTagId: Int? = null
    /** Decoder-start token id (Marian: <pad>, 65000) and EOS id,
        read from generation_config.json with Marian defaults. */
    @Volatile private var decoderStartId = 65000
    @Volatile private var eosId = 0

    @PluginMethod
    fun loadModel(call: PluginCall) {
        executor.execute {
            try {
                val files = call.getArray("files")
                    ?: throw IllegalArgumentException("loadModel needs files: [paths]")
                val src = call.getString("srcLang")
                    ?: throw IllegalArgumentException("loadModel needs srcLang")
                val tgt = call.getString("tgtLang")
                    ?: throw IllegalArgumentException("loadModel needs tgtLang")
                val byName = HashMap<String, File>()
                for (i in 0 until files.length()) {
                    val f = File(files.getString(i))
                    if (!f.exists()) throw IllegalArgumentException("model file missing: " + f.name)
                    byName[f.name] = f
                }
                val encoderFile = byName["encoder_model_quantized.onnx"]
                    ?: byName["encoder_model.onnx"]
                    ?: throw IllegalArgumentException("no encoder_model*.onnx in files")
                val decoderFile = byName["decoder_model_quantized.onnx"]
                    ?: byName["decoder_model.onnx"]
                    ?: throw IllegalArgumentException("no decoder_model*.onnx in files")
                val tokenizerFile = byName["tokenizer.json"]
                    ?: throw IllegalArgumentException("no tokenizer.json in files")
                val tok = MarianUnigramTokenizer(tokenizerFile.readText(Charsets.UTF_8))
                // generation_config.json wins for the special ids; the
                // Marian defaults (decoder start = <pad> 65000, EOS = 0)
                // cover exports that omit them.
                var startId = 65000
                var eos = tok.eosId
                val genFile = byName["generation_config.json"]
                if (genFile != null) {
                    val gen = JSONObject(genFile.readText(Charsets.UTF_8))
                    startId = gen.optInt("decoder_start_token_id", startId)
                    eos = gen.optInt("eos_token_id", eos)
                }
                val cfgFile = byName["config.json"]
                if (cfgFile != null) {
                    val cfg = JSONObject(cfgFile.readText(Charsets.UTF_8))
                    if (cfg.has("decoder_start_token_id")) startId = cfg.getInt("decoder_start_token_id")
                    if (cfg.has("eos_token_id")) eos = cfg.getInt("eos_token_id")
                }
                // Multilingual tag, discovered from THIS model's vocab:
                // en-mul models take a target tag, mul-en models take a
                // source tag, single-pair models take none.
                var tagId: Int? = null
                val tgt3 = CODE3[tgt]
                val src3 = CODE3[src]
                if (tgt3 != null) tagId = tok.tagIdFor(tgt3)
                if (tagId == null && src3 != null && tgt == "en") tagId = tok.tagIdFor(src3)

                val ortEnv = env ?: OrtEnvironment.getEnvironment().also { env = it }
                val opts = OrtSession.SessionOptions().apply {
                    setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
                    val cores = Runtime.getRuntime().availableProcessors().coerceAtLeast(1)
                    setIntraOpNumThreads(min(4, cores))
                }
                val encSession = ortEnv.createSession(encoderFile.absolutePath, opts)
                val decSession = try {
                    ortEnv.createSession(decoderFile.absolutePath, opts)
                } catch (e: Exception) {
                    encSession.close()
                    throw e
                }
                // New model works: drop the old one.
                unloadLocked()
                encoder = encSession
                decoder = decSession
                tokenizer = tok
                loadedSrc = src
                loadedTgt = tgt
                langTagId = tagId
                decoderStartId = startId
                eosId = eos
                call.resolve(
                    JSObject()
                        .put("loaded", true)
                        .put("src", src)
                        .put("tgt", tgt)
                )
            } catch (e: Exception) {
                call.reject("Could not load the translation model: " + plainMessage(e))
            }
        }
    }

    @PluginMethod
    fun translate(call: PluginCall) {
        executor.execute {
            try {
                val text = call.getString("text") ?: ""
                val src = call.getString("srcLang") ?: loadedSrc
                val tgt = call.getString("tgtLang") ?: loadedTgt
                val tok = tokenizer
                val enc = encoder
                val dec = decoder
                if (tok == null || enc == null || dec == null || loadedSrc == null || loadedTgt == null) {
                    throw IllegalStateException("no translation model loaded — loadModel first")
                }
                if (src != loadedSrc || tgt != loadedTgt) {
                    throw IllegalStateException("loaded model is $loadedSrc->$loadedTgt, not $src->$tgt")
                }
                if (text.isBlank()) {
                    call.resolve(JSObject().put("text", ""))
                    return@execute
                }
                val out = translateLocked(tok, enc, dec, text)
                call.resolve(JSObject().put("text", out))
            } catch (e: Exception) {
                call.reject("Translation failed: " + plainMessage(e))
            }
        }
    }

    @PluginMethod
    fun unloadModel(call: PluginCall) {
        executor.execute {
            unloadLocked()
            call.resolve(JSObject().put("unloaded", true))
        }
    }

    @PluginMethod
    fun getSupportedPairs(call: PluginCall) {
        val pairs = JSArray()
        val src = loadedSrc
        val tgt = loadedTgt
        if (src != null && tgt != null) {
            pairs.put(JSObject().put("src", src).put("tgt", tgt))
        }
        call.resolve(JSObject().put("pairs", pairs))
    }

    /** Greedy Marian decode. Encoder runs once; the non-merged decoder
        runs once per output token over the growing prefix (no KV cache
        — see the class comment for why). All ORT calls happen on the
        plugin's single background thread. */
    private fun translateLocked(
        tok: MarianUnigramTokenizer,
        enc: OrtSession,
        dec: OrtSession,
        text: String
    ): String {
        var ids = tok.encode(text)
        if (ids.size > MAX_INPUT_TOKENS) {
            // Keep the head and the EOS terminator.
            ids = ids.copyOf(MAX_INPUT_TOKENS - 1) + tok.eosId
        }
        val tag = langTagId
        val encoderIds: LongArray
        if (tag != null) {
            encoderIds = LongArray(ids.size + 1)
            encoderIds[0] = tag.toLong()
            for (i in ids.indices) encoderIds[i + 1] = ids[i].toLong()
        } else {
            encoderIds = LongArray(ids.size) { ids[it].toLong() }
        }
        val n = encoderIds.size
        val encoderMask = LongArray(n) { 1L }
        val envLocal = env ?: throw IllegalStateException("ORT environment is gone")

        var hidden: Array<Array<FloatArray>>
        val encoderInputs: Map<String, OnnxTensor> = mapOf(
            "input_ids" to OnnxTensor.createTensor(envLocal, LongBuffer.wrap(encoderIds), longArrayOf(1, n.toLong())),
            "attention_mask" to OnnxTensor.createTensor(envLocal, LongBuffer.wrap(encoderMask), longArrayOf(1, n.toLong()))
        )
        try {
            val encOut = enc.run(encoderInputs)
            try {
                hidden = firstFloat3D(encOut, "last_hidden_state")
            } finally {
                encOut.close()
            }
        } finally {
            encoderInputs.values.forEach { it.close() }
        }

        val generated = ArrayList<Int>()
        generated.add(decoderStartId)
        val ortEnv = envLocal
        while (generated.size - 1 < MAX_NEW_TOKENS) {
            val t = generated.size
            val decIds = LongArray(t) { generated[it].toLong() }
            val decMask = LongArray(t) { 1L }
            val decoderInputs: Map<String, OnnxTensor> = mapOf(
                "input_ids" to OnnxTensor.createTensor(ortEnv, LongBuffer.wrap(decIds), longArrayOf(1, t.toLong())),
                "attention_mask" to OnnxTensor.createTensor(ortEnv, LongBuffer.wrap(decMask), longArrayOf(1, t.toLong())),
                "encoder_hidden_states" to OnnxTensor.createTensor(ortEnv, hidden),
                "encoder_attention_mask" to OnnxTensor.createTensor(ortEnv, LongBuffer.wrap(encoderMask), longArrayOf(1, n.toLong()))
            )
            val next: Int
            try {
                val decOut = dec.run(decoderInputs)
                try {
                    next = argmaxLast(decOut, "logits", t)
                } finally {
                    decOut.close()
                }
            } finally {
                decoderInputs.values.forEach { it.close() }
            }
            if (next == eosId) break
            generated.add(next)
        }
        val outIds = IntArray(generated.size - 1) { generated[it + 1] }
        return tok.decode(outIds)
    }

    /** The encoder's (single) float [1, seq, hidden] output — found by
        name when the graph names it, else the first float output.
        The value is checked structurally (Array of Array of
        FloatArray) rather than via TensorInfo, so the code does not
        depend on one ORT minor version's info API. */
    private fun firstFloat3D(results: OrtSession.Result, preferName: String): Array<Array<FloatArray>> {
        var fallback: Array<Array<FloatArray>>? = null
        for (entry in results) {
            val arr = asFloat3D(entry.value) ?: continue
            if (entry.key == preferName) return arr
            if (fallback == null) fallback = arr
        }
        return fallback ?: throw IllegalStateException("encoder returned no float output")
    }

    /** Argmax over the vocabulary at the LAST position of the decoder's
        logits [1, seq, vocab] output. */
    private fun argmaxLast(results: OrtSession.Result, preferName: String, seqLen: Int): Int {
        var fallback: Array<Array<FloatArray>>? = null
        for (entry in results) {
            val arr = asFloat3D(entry.value) ?: continue
            if (entry.key == preferName) return argmax(arr[0][seqLen - 1])
            if (fallback == null) fallback = arr
        }
        val logits = fallback ?: throw IllegalStateException("decoder returned no logits")
        return argmax(logits[0][seqLen - 1])
    }

    /** Structural check: is this ORT value a float [1, seq, hidden]
        tensor materialised as nested Java arrays? */
    private fun asFloat3D(value: ai.onnxruntime.OnnxValue?): Array<Array<FloatArray>>? {
        val v = (value as? OnnxTensor)?.value as? Array<*> ?: return null
        if (v.isEmpty()) return null
        val row = v[0] as? Array<*> ?: return null
        if (row.isEmpty() || row[0] !is FloatArray) return null
        @Suppress("UNCHECKED_CAST")
        return v as Array<Array<FloatArray>>
    }

    private fun argmax(row: FloatArray): Int {
        var best = 0
        var bestVal = row[0]
        for (i in 1 until row.size) {
            if (row[i] > bestVal) {
                bestVal = row[i]
                best = i
            }
        }
        return best
    }

    private fun unloadLocked() {
        try { encoder?.close() } catch (e: Exception) { /* already closed */ }
        try { decoder?.close() } catch (e: Exception) { /* already closed */ }
        encoder = null
        decoder = null
        tokenizer = null
        loadedSrc = null
        loadedTgt = null
        langTagId = null
    }

    private fun plainMessage(e: Exception): String {
        val m = e.message
        return if (m.isNullOrBlank()) e.javaClass.simpleName else m.take(200)
    }
}
