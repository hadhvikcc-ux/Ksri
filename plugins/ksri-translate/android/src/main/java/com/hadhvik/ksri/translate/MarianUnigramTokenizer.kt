package com.hadhvik.ksri.translate

import org.json.JSONObject
import java.text.Normalizer

/**
 * MarianUnigramTokenizer — a pure-Kotlin SentencePiece/Unigram tokenizer
 * that reads the `tokenizer.json` shipped by the Xenova/onnx-community
 * OPUS-MT exports (the same file transformers.js uses). No native
 * SentencePiece library, no extra Maven dependency, no NDK.
 *
 * How it maps to the file (all of this is read at runtime, never
 * hard-coded to one model):
 *  - `model.type` is "Unigram"; `model.vocab` is a list of
 *    [piece, score] pairs and `model.unk_id` is the unknown id.
 *  - `pre_tokenizer` is "Metaspace" (replacement "▁", prepend "always"):
 *    spaces become "▁" and a leading "▁" is prepended, so word starts
 *    are visible to the segmenter.
 *  - `added_tokens` holds the special pieces (<pad>, </s>, <unk>) and,
 *    for the multilingual models, the ">>tel<<" style language tags.
 *  - `decoder` is "Metaspace": joining the pieces and turning "▁"
 *    back into spaces reproduces the text.
 *
 * Encoding is the standard Unigram Viterbi search: the best (highest
 * total log-score) segmentation of the normalised string into vocab
 * pieces. A character no vocab piece covers falls back to a single
 * <unk> token, so encoding can never fail on odd input.
 *
 * HONEST LIMITS — do not claim otherwise:
 *  - Normalisation is NFKC + whitespace collapsing via
 *    java.text.Normalizer. That is the SentencePiece default
 *    normaliser for these Marian models (add_dummy_prefix,
 *    remove_extra_whitespaces, escape_whitespaces) for ordinary
 *    chat text. The precompiled-charsmap form stored in the
 *    SentencePiece binary is NOT reimplemented, so exotic control
 *    characters may tokenise slightly differently than in Python —
 *    the model still translates, it just sees a different
 *    segmentation of that character.
 *  - Decoding joins pieces and replaces "▁" with a space. It does
 *    not reproduce byte-fallback pieces ("<0x..>"), which Marian
 *    models do not emit.
 *  - Long inputs are the caller's problem: the plugin truncates to
 *    [MAX_INPUT_TOKENS] before the encoder runs.
 */
class MarianUnigramTokenizer(tokenizerJson: String) {

    companion object {
        /** Score penalty for one unknown character. Real pieces always
            win over this (Unigram scores are log-probs, roughly -15..0),
            so <unk> only fires where no vocab piece matches. */
        private const val UNK_PENALTY = -20.0
    }

    /** piece -> id (from model.vocab order + added_tokens). */
    private val idOf = HashMap<String, Int>()
    /** piece -> Unigram log-score. */
    private val scoreOf = HashMap<String, Double>()
    /** id -> piece, for decoding. */
    private val pieceOfId = HashMap<Int, String>()
    /** Longest piece in the vocab, in UTF-16 units — bounds the
        Viterbi inner loop. */
    private var maxPieceLen = 1

    /** Id of "</s>" (end of sentence / EOS). */
    val eosId: Int
    /** Id of "<pad>" (also the Marian decoder-start token). */
    val padId: Int
    /** Id of "<unk>". */
    val unkId: Int

    init {
        val root = JSONObject(tokenizerJson)
        val model = root.getJSONObject("model")
        if (model.optString("type") != "Unigram") {
            throw IllegalArgumentException("tokenizer.json model is not Unigram: " + model.optString("type"))
        }
        val vocab = model.getJSONArray("vocab")
        for (i in 0 until vocab.length()) {
            val entry = vocab.getJSONArray(i)
            val piece = entry.getString(0)
            val score = entry.getDouble(1)
            idOf[piece] = i
            scoreOf[piece] = score
            pieceOfId[i] = piece
            if (piece.length > maxPieceLen) maxPieceLen = piece.length
        }
        var unk = model.optInt("unk_id", -1)
        // Special pieces live in added_tokens; they may or may not
        // also be in model.vocab, so merge them in (id wins).
        val added = root.optJSONArray("added_tokens")
        if (added != null) {
            for (i in 0 until added.length()) {
                val tok = added.getJSONObject(i)
                val content = tok.getString("content")
                val id = tok.getInt("id")
                idOf[content] = id
                pieceOfId[id] = content
                if (content.length > maxPieceLen) maxPieceLen = content.length
            }
        }
        unkId = if (unk >= 0) unk else (idOf["<unk>"] ?: 0)
        eosId = idOf["</s>"] ?: 0
        padId = idOf["<pad>"] ?: 65000
        if (idOf.isEmpty()) throw IllegalArgumentException("tokenizer.json has an empty vocabulary")
    }

    /** Id of a multilingual language tag such as ">>tel<<" (3-letter
        ISO code), or null when this model's vocab has no such tag
        (single-pair models have none and need no tag). */
    fun tagIdFor(code3: String): Int? = idOf[">>$code3<<"]

    /**
     * Encode text to token ids, Marian-style: normalise, Metaspace the
     * surface string, Viterbi-segment into vocab pieces, append EOS.
     * Never throws for odd input — uncovered characters become <unk>.
     */
    fun encode(text: String): IntArray {
        // SentencePiece default normaliser: NFKC, collapse whitespace.
        val norm = Normalizer.normalize(text, Normalizer.Form.NFKC)
            .replace(Regex("\\s+"), " ")
            .trim()
        // Metaspace, prepend "always": every word starts with "▁".
        val surface = "▁" + norm.replace(' ', '▁')
        val n = surface.length
        val best = DoubleArray(n + 1) { Double.NEGATIVE_INFINITY }
        val prev = IntArray(n + 1) { -1 }
        best[0] = 0.0
        for (i in 0 until n) {
            if (best[i] == Double.NEGATIVE_INFINITY) continue
            val end = minOf(n, i + maxPieceLen)
            for (j in i + 1..end) {
                val piece = surface.substring(i, j)
                val score = scoreOf[piece] ?: continue
                val cand = best[i] + score
                if (cand > best[j]) {
                    best[j] = cand
                    prev[j] = i
                }
            }
            // The <unk> step is always offered alongside real pieces
            // (a very rare piece can score below the penalty), so the
            // lattice can never strand a position.
            run {
                val cand = best[i] + UNK_PENALTY
                if (cand > best[i + 1]) {
                    best[i + 1] = cand
                    prev[i + 1] = i
                }
            }
        }
        // Walk back from the end. If the lattice broke (it cannot —
        // the <unk> fallback covers every position), fall back to
        // one <unk> per character.
        val pieces = ArrayList<String>()
        var pos = n
        var guard = 0
        while (pos > 0 && guard <= n + 1) {
            val p = prev[pos]
            if (p < 0) break
            pieces.add(surface.substring(p, pos))
            pos = p
            guard++
        }
        if (pos != 0) {
            pieces.clear()
            for (c in surface) pieces.add(c.toString())
        }
        pieces.reverse()
        val ids = IntArray(pieces.size + 1)
        for (i in pieces.indices) ids[i] = idOf[pieces[i]] ?: unkId
        ids[pieces.size] = eosId
        return ids
    }

    /** Decode token ids back to text (Metaspace decoder): skip the
        special pieces, join, turn "▁" back into spaces. */
    fun decode(ids: IntArray): String {
        val sb = StringBuilder()
        for (id in ids) {
            if (id == eosId || id == padId || id == unkId) continue
            val piece = pieceOfId[id] ?: continue
            sb.append(piece)
        }
        var out = sb.toString().replace('▁', ' ')
        // The prepended "▁" becomes one leading space; drop it, and
        // collapse any double space the join produced.
        out = out.trim()
        return out.replace(Regex(" {2,}"), " ")
    }
}
