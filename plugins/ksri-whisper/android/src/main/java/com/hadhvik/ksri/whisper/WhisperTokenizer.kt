package com.hadhvik.ksri.whisper

import org.json.JSONObject
import java.io.File

/**
 * Whisper detokenizer, pure Kotlin — no native tokenizer library.
 *
 * Whisper's tokenizer.json (Hugging Face `tokenizers` format, shipped
 * with the model download) carries the full BPE vocabulary. Decoding
 * only needs id -> token-string plus the GPT-2 byte-level alphabet:
 * each token string is written in byte-level unicode (e.g. "Ġhello"
 * where Ġ U+0120 stands for a space byte), so a token decodes by
 * mapping every char back to its byte and UTF-8-decoding the result.
 * The merge rules are never needed for decoding.
 *
 * Special tokens (<|startoftranscript|>, <|en|>, <|transcribe|>,
 * <|endoftext|>, timestamps, …) all have ids >= 50257 and are skipped
 * by the caller; decode() also drops any token whose text looks like
 * a special token, so a stray one can never leak into the transcript.
 *
 * The byte-level alphabet is the standard GPT-2 bytes_to_unicode
 * table (see openai/gpt-2 `encoder.py`): printable ASCII plus
 * ¡–¬ and ®–ÿ keep their own code points, and the remaining 68 byte
 * values map to U+0100 and up in order.
 */
class WhisperTokenizer private constructor(
    private val idToToken: Map<Int, String>
) {
    companion object {
        fun load(file: File): WhisperTokenizer {
            val json = JSONObject(file.readText(Charsets.UTF_8))
            val vocab = json.getJSONObject("model").getJSONObject("vocab")
            val map = HashMap<Int, String>(vocab.length())
            val keys = vocab.keys()
            while (keys.hasNext()) {
                val token = keys.next()
                map[vocab.getInt(token)] = token
            }
            return WhisperTokenizer(map)
        }

        /** GPT-2 byte-level alphabet: unicode char -> byte value. */
        private val BYTE_DECODER: Map<Char, Int> by lazy {
            val bs = ArrayList<Int>()
            for (b in 0x21..0x7E) bs.add(b) // '!'..'~'
            for (b in 0xA1..0xAC) bs.add(b) // '¡'..'¬'
            for (b in 0xAE..0xFF) bs.add(b) // '®'..'ÿ'
            val cs = ArrayList<Int>(bs)
            var n = 0
            for (b in 0..255) {
                if (!bs.contains(b)) {
                    bs.add(b)
                    cs.add(0x100 + n)
                    n++
                }
            }
            val out = HashMap<Char, Int>(256)
            for (i in bs.indices) out[cs[i].toChar()] = bs[i]
            out
        }
    }

    /** Decode generated token ids to plain text. */
    fun decode(ids: List<Int>): String {
        val bytes = ArrayList<Byte>(ids.size * 4)
        for (id in ids) {
            val token = idToToken[id] ?: continue
            if (token.startsWith("<|") && token.endsWith("|>")) continue
            for (ch in token) {
                val b = BYTE_DECODER[ch] ?: continue
                bytes.add(b.toByte())
            }
        }
        val arr = ByteArray(bytes.size) { bytes[it] }
        return String(arr, Charsets.UTF_8).trim()
    }
}
