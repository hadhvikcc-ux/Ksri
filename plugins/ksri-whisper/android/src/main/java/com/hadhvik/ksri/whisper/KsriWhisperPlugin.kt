package com.hadhvik.ksri.whisper

import android.util.Base64
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.concurrent.Executors

/**
 * KsriWhisper — on-device Whisper tiny transcription for Ksri.
 *
 * The model files are NOT in the repo and NOT in the APK: they
 * download at runtime from Hugging Face into the app's filesDir /
 * ksri-models/ (see www/ai-models.js, registry entry
 * 'whisper-tiny'). This plugin only reads them from there.
 *
 * JS API (see www/app.js, getWhisperPlugin / transcribeVoice):
 *   isLoaded() -> Promise<{ loaded }>
 *   loadModel({ files: [names] }) -> Promise<{ loaded }>
 *     names are file names under filesDir/ksri-models/ (a name
 *     containing '/' is a sub-path there; an absolute path is used
 *     as-is). Needs encoder_model_quantized.onnx,
 *     decoder_model_merged_quantized.onnx and tokenizer.json.
 *   transcribe({ audioBase64, language }) -> Promise<{ text }>
 *     audioBase64 is a base64 webm/opus voice note (what
 *     MediaRecorder produces) or a base64 WAV; decoded with the
 *     platform MediaCodec, no NDK.
 *   transcribePcm({ pcmBase64, sampleRate, language })
 *     -> Promise<{ text }>
 *     pcmBase64 is base64 little-endian int16 mono PCM (what the
 *     live-captions tap produces); sampleRate is its rate.
 *   unloadModel() -> Promise<{ unloaded }>
 *
 * Inference runs on a single background thread: session creation
 * and a transcription both take seconds, and must never block the
 * WebView. PluginCall.resolve/reject are safe from any thread.
 *
 * HONEST LIMITS — do not claim otherwise:
 * - Nothing here has run against the real model files in this
 *   sandbox (no model file, no Android runtime here). The wiring
 *   is pinned by tests with fakes; CI proves the Kotlin compiles
 *   and the plugin loads; the first real transcription on the
 *   phone is the proof. A failure surfaces the ORT error text
 *   verbatim (see WhisperEngine) instead of a silent empty result.
 * - Live captions (transcribePcm on 8 s windows) lag the speaker
 *   by several seconds: Whisper tiny needs a whole window plus a
 *   greedy decode loop per chunk. They are delayed captions, not
 *   real-time ones.
 * - Voice notes longer than 30 s are truncated to the first 30 s
 *   (Whisper's fixed window); the transcript is still returned.
 */
@CapacitorPlugin(name = "KsriWhisper")
class KsriWhisperPlugin : Plugin() {

    private val executor = Executors.newSingleThreadExecutor()
    @Volatile
    private var engine: WhisperEngine? = null
    @Volatile
    private var loadedFiles: List<String> = emptyList()

    @PluginMethod
    fun isLoaded(call: PluginCall) {
        call.resolve(JSObject().put("loaded", engine != null))
    }

    @PluginMethod
    fun loadModel(call: PluginCall) {
        val files = call.getArray("files", JSArray())
        if (files == null || files.length() == 0) {
            call.reject("loadModel needs a files array.")
            return
        }
        val names = ArrayList<String>()
        for (i in 0 until files.length()) {
            val name = files.optString(i, "")
            if (name.isNotEmpty()) names.add(name)
        }
        executor.execute {
            try {
                val resolved = names.map { resolveModelFile(it) }
                val encoder = resolved.firstOrNull { it.name.contains("encoder") }
                    ?: throw IllegalArgumentException("No encoder model file in files.")
                val decoder = resolved.firstOrNull { it.name.contains("decoder") }
                    ?: throw IllegalArgumentException("No decoder model file in files.")
                val tokenizer = resolved.firstOrNull { it.name == "tokenizer.json" }
                    ?: throw IllegalArgumentException("No tokenizer.json in files.")
                for (f in listOf(encoder, decoder, tokenizer)) {
                    if (!f.exists()) throw IllegalArgumentException("Model file not downloaded yet: " + f.name)
                }
                val old = engine
                val fresh = WhisperEngine(encoder, decoder, tokenizer)
                engine = fresh
                loadedFiles = names
                try { old?.close() } catch (e: Exception) { /* ignore */ }
                call.resolve(JSObject().put("loaded", true))
            } catch (e: Exception) {
                call.reject("Could not load the Whisper model: " + (e.message ?: e.toString()))
            }
        }
    }

    @PluginMethod
    fun transcribe(call: PluginCall) {
        val base64 = call.getString("audioBase64")
        if (base64.isNullOrEmpty()) {
            call.reject("transcribe needs audioBase64.")
            return
        }
        val language = call.getString("language", "en") ?: "en"
        runTranscription(call) {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val cacheDir = context.cacheDir ?: context.filesDir
            val pcm = WhisperAudio.decodeToPcm16k(bytes, cacheDir)
            if (pcm.isEmpty()) throw IllegalArgumentException("The recording has no audio in it.")
            requireEngine().transcribe(pcm, language)
        }
    }

    @PluginMethod
    fun transcribePcm(call: PluginCall) {
        val base64 = call.getString("pcmBase64")
        if (base64.isNullOrEmpty()) {
            call.reject("transcribePcm needs pcmBase64.")
            return
        }
        val sampleRate = call.getInt("sampleRate", WhisperAudio.SAMPLE_RATE) ?: WhisperAudio.SAMPLE_RATE
        val language = call.getString("language", "en") ?: "en"
        runTranscription(call) {
            val bytes = Base64.decode(base64, Base64.DEFAULT)
            val pcm = WhisperAudio.pcm16BytesToFloat(bytes, sampleRate)
            if (pcm.isEmpty()) throw IllegalArgumentException("No audio in this chunk.")
            requireEngine().transcribe(pcm, language)
        }
    }

    @PluginMethod
    fun unloadModel(call: PluginCall) {
        executor.execute {
            try {
                val old = engine
                engine = null
                loadedFiles = emptyList()
                try { old?.close() } catch (e: Exception) { /* ignore */ }
                call.resolve(JSObject().put("unloaded", true))
            } catch (e: Exception) {
                call.reject("Could not unload the Whisper model: " + (e.message ?: e.toString()))
            }
        }
    }

    private fun runTranscription(call: PluginCall, work: () -> String) {
        executor.execute {
            try {
                val text = work()
                call.resolve(JSObject().put("text", text))
            } catch (e: Exception) {
                call.reject("Transcription failed: " + (e.message ?: e.toString()))
            }
        }
    }

    private fun requireEngine(): WhisperEngine {
        return engine ?: throw IllegalStateException(
            "Whisper model is not loaded yet — download it in Settings → AI models first."
        )
    }

    /** A relative name lives under filesDir/ksri-models/ (the
        download folder in the shared contract); an absolute path is
        used as-is. */
    private fun resolveModelFile(name: String): File {
        val f = File(name)
        if (f.isAbsolute) return f
        return File(File(context.filesDir, "ksri-models"), name)
    }
}
