package com.hadhvik.ksri.whisper

import ai.onnxruntime.OnnxJavaType
import ai.onnxruntime.OnnxTensor
import ai.onnxruntime.OrtEnvironment
import ai.onnxruntime.OrtSession
import java.io.File
import java.nio.ByteBuffer
import java.nio.FloatBuffer
import java.nio.LongBuffer

/**
 * Whisper tiny inference on ONNX Runtime Android (prebuilt AAR,
 * no NDK). Drives the two int8 graphs from
 * pdnhan/whisper-tiny-mobile (made from Xenova/whisper-tiny):
 *
 *  Encoder  onnx/encoder_model_quantized.onnx
 *    in:  input_features  float32 [1, 80, 3000] (log-mel, 30 s)
 *    out: last_hidden_state        [1, 1500, 384]
 *  Decoder  onnx/decoder_model_merged_quantized.onnx
 *    in:  input_ids (int64), encoder_hidden_states,
 *         use_cache_branch (bool), past_key_values.{0..3}.{key,value}
 *    out: logits, present.{0..3}.{key,value}
 *
 * The session input/output names are discovered at runtime (any
 * name containing "encoder" / starting with "past_key_values" /
 * "present" / exactly "logits"), so a re-export with renamed nodes
 * still works as long as the shapes match.
 *
 * Decode is the transformers.js merged-decoder protocol: the first
 * step feeds the full prompt with use_cache_branch=false and empty
 * past tensors (sequence length 0); later steps feed one token with
 * use_cache_branch=true and the previous step's present.* tensors
 * as past. Greedy argmax, stop at <|endoftext|> (50257), max 224
 * generated tokens. The first generated token suppresses token 220
 * (a lone space) and 50257, and every step suppresses the
 * generation_config suppress_tokens list, as Whisper does.
 *
 * UNPROVEN ON A PHONE (stated plainly, not hidden): the merged
 * decoder's cache protocol (empty past of shape [1, 6, 0, 64] on
 * step one, present.* fed back as past) is the transformers.js
 * protocol, but it has not been run against the real model files
 * in this sandbox — there is no model file and no Android runtime
 * here. If the phone reports a transcription failure, the first
 * thing to check is the ORT error text: a shape error on the
 * past tensors means this protocol needs the plain (non-merged)
 * decoder instead. The engine surfaces the ORT message verbatim
 * so the failure is diagnosable, never a silent empty transcript.
 */
class WhisperEngine(
    encoderFile: File,
    decoderFile: File,
    tokenizerFile: File
) : AutoCloseable {

    companion object {
        const val START_OF_TRANSCRIPT = 50258
        const val END_OF_TEXT = 50257
        const val TRANSCRIBE_TASK = 50359
        const val NO_TIMESTAMPS = 50363
        const val MAX_NEW_TOKENS = 224
        const val NUM_LAYERS = 4
        const val NUM_HEADS = 6
        const val HEAD_DIM = 64

        // Language token ids from generation_config.json (lang_to_id).
        private val LANG_IDS = mapOf(
            "en" to 50259, "hi" to 50276, "de" to 50261, "fr" to 50265,
            "es" to 50262, "it" to 50274, "pt" to 50267, "nl" to 50271,
            "ru" to 50263, "ja" to 50266, "ko" to 50264, "zh" to 50260,
            "ar" to 50272, "bn" to 50302, "ta" to 50287, "te" to 50299,
            "mr" to 50320, "gu" to 50333, "pa" to 50321, "ur" to 50290,
            "tr" to 50268, "pl" to 50269, "uk" to 50280, "vi" to 50278,
            "id" to 50275, "ms" to 50282, "th" to 50289, "sv" to 50273,
            "da" to 50285, "fi" to 50277, "no" to 50288, "nb" to 50288
        )

        // generation_config.json suppress_tokens (first-token rule
        // uses only 220 + 50257; the rest apply on every step).
        private val SUPPRESS_TOKENS = intArrayOf(
            1, 2, 7, 8, 9, 10, 14, 25, 26, 27, 28, 29, 31, 58, 59, 60,
            61, 62, 63, 90, 91, 92, 93, 359, 503, 522, 542, 873, 893,
            902, 918, 922, 931, 1350, 1853, 1982, 2460, 2627, 3246,
            3253, 3268, 3536, 3846, 3961, 4183, 4667, 6585, 6647,
            7273, 9061, 9383, 10428, 10929, 11938, 12033, 12331,
            12562, 13793, 14157, 14635, 15265, 15618, 16553, 16604,
            18362, 18956, 20075, 21675, 22520, 26130, 26161, 26435,
            28279, 29464, 31650, 32302, 32470, 36865, 42863, 47425,
            49870, 50254, 50258, 50358, 50359, 50360, 50361, 50362
        )
    }

    private val env: OrtEnvironment = OrtEnvironment.getEnvironment()
    private val tokenizer: WhisperTokenizer = WhisperTokenizer.load(tokenizerFile)
    private val encoderSession: OrtSession
    private val decoderSession: OrtSession

    init {
        val opts = OrtSession.SessionOptions().apply {
            setIntraOpNumThreads(4)
            setOptimizationLevel(OrtSession.SessionOptions.OptLevel.ALL_OPT)
        }
        encoderSession = env.createSession(encoderFile.absolutePath, opts)
        decoderSession = env.createSession(decoderFile.absolutePath, opts)
    }

    /** Transcribe 16 kHz mono PCM (any length; padded to 30 s). */
    fun transcribe(pcm16k: FloatArray, language: String): String {
        val mel = WhisperAudio.logMel(pcm16k)
        val encoderOut = runEncoder(mel)
        try {
            val langId = LANG_IDS[language.lowercase()] ?: 50259
            val prompt = intArrayOf(START_OF_TRANSCRIPT, langId, TRANSCRIBE_TASK, NO_TIMESTAMPS)
            val generated = greedyDecode(encoderOut, prompt)
            return tokenizer.decode(generated)
        } finally {
            encoderOut.close()
        }
    }

    private fun runEncoder(mel: FloatArray): OnnxTensor {
        val input = OnnxTensor.createTensor(
            env, FloatBuffer.wrap(mel), longArrayOf(1, WhisperAudio.N_MELS.toLong(), WhisperAudio.MAX_FRAMES.toLong())
        )
        val inputName = encoderSession.inputNames.firstOrNull { it.contains("input_features") }
            ?: encoderSession.inputNames.first()
        val outputs = encoderSession.run(mapOf(inputName to input))
        input.close()
        val outName = encoderSession.outputNames.firstOrNull { it.contains("last_hidden_state") }
            ?: encoderSession.outputNames.first()
        return outputs.get(outName) as OnnxTensor
    }

    private fun greedyDecode(encoderHidden: OnnxTensor, prompt: IntArray): List<Int> {
        val inputNames = decoderSession.inputNames
        val outputNames = decoderSession.outputNames
        val inputIdsName = inputNames.firstOrNull { it == "input_ids" } ?: inputNames.first()
        val encoderStatesName = inputNames.firstOrNull { it.contains("encoder") }
            ?: throw IllegalStateException("Decoder has no encoder_hidden_states input.")
        val cacheBranchName = inputNames.firstOrNull { it.contains("use_cache_branch") }
        val pastNames = inputNames.filter { it.startsWith("past_key_values") }.sorted()
        val logitsName = outputNames.firstOrNull { it == "logits" } ?: outputNames.first()
        val presentNames = outputNames.filter { it.startsWith("present") }.sorted()

        val generated = ArrayList<Int>()
        var pastTensors: List<OnnxTensor> = emptyPastTensors()
        var inputIds = prompt.map { it.toLong() }.toLongArray()
        var useCache = false
        try {
            for (step in 0 until MAX_NEW_TOKENS) {
                val feeds = HashMap<String, OnnxTensor>()
                feeds[inputIdsName] = OnnxTensor.createTensor(env, LongBuffer.wrap(inputIds), longArrayOf(1, inputIds.size.toLong()))
                feeds[encoderStatesName] = encoderHidden
                if (cacheBranchName != null) {
                    // No boolean[] overload exists: a 1-byte-per-bool
                    // direct buffer with an explicit BOOL type.
                    val boolBuf = ByteBuffer.allocateDirect(1)
                    boolBuf.put(if (useCache) 1.toByte() else 0.toByte())
                    boolBuf.rewind()
                    feeds[cacheBranchName] = OnnxTensor.createTensor(env, boolBuf, longArrayOf(1), OnnxJavaType.BOOL)
                }
                for (i in pastNames.indices) feeds[pastNames[i]] = pastTensors[i]
                val outputs = decoderSession.run(feeds)
                // The fresh per-step input tensors are owned here and
                // closed after the run. The past tensors are NOT closed
                // here: they are closed exactly once below, when the
                // new present.* tensors replace them (closing them
                // twice would be a double free). The shared encoder
                // hidden state is closed by transcribe(), not here.
                feeds[inputIdsName]?.close()
                if (cacheBranchName != null) feeds[cacheBranchName]?.close()
                val logits = outputs.get(logitsName) as OnnxTensor
                val next = argmaxLastPosition(logits, step == 0)
                logits.close()
                val newPast = ArrayList<OnnxTensor>(presentNames.size)
                for (name in presentNames) newPast.add(outputs.get(name) as OnnxTensor)
                // The Result wrapper itself is dropped: it holds no
                // native memory beyond the tensors above, which are
                // all closed individually (logits now, present.* when
                // replaced, past below). Never call outputs.close()
                // while present.* tensors are still live — Result
                // closes everything it holds.
                for (t in pastTensors) t.close()
                pastTensors = newPast
                if (next == END_OF_TEXT) break
                generated.add(next)
                inputIds = longArrayOf(next.toLong())
                useCache = true
            }
        } finally {
            for (t in pastTensors) {
                try { t.close() } catch (e: Exception) { /* ignore */ }
            }
        }
        return generated
    }

    /** Empty past: one [1, 6, 0, 64] tensor per layer, key + value. */
    private fun emptyPastTensors(): List<OnnxTensor> {
        val list = ArrayList<OnnxTensor>(NUM_LAYERS * 2)
        for (i in 0 until NUM_LAYERS * 2) {
            list.add(
                OnnxTensor.createTensor(
                    env, FloatBuffer.allocate(0),
                    longArrayOf(1, NUM_HEADS.toLong(), 0, HEAD_DIM.toLong())
                )
            )
        }
        return list
    }

    /** Argmax over the last position's logits, with suppression. */
    private fun argmaxLastPosition(logits: OnnxTensor, firstStep: Boolean): Int {
        val value = logits.value
        val lastRow: FloatArray = when (value) {
            is Array<*> -> {
                // Shape [1, seq, vocab]: take the last sequence row.
                val batch = value[0] as Array<*>
                batch[batch.size - 1] as FloatArray
            }
            else -> throw IllegalStateException("Unexpected logits shape.")
        }
        var best = -1
        var bestVal = Float.NEGATIVE_INFINITY
        for (i in lastRow.indices) {
            if (firstStep && (i == 220 || i == END_OF_TEXT)) continue
            if (SUPPRESS_TOKENS.contains(i)) continue
            val v = lastRow[i]
            if (v > bestVal) {
                bestVal = v
                best = i
            }
        }
        return best
    }

    override fun close() {
        try { encoderSession.close() } catch (e: Exception) { /* ignore */ }
        try { decoderSession.close() } catch (e: Exception) { /* ignore */ }
    }
}
