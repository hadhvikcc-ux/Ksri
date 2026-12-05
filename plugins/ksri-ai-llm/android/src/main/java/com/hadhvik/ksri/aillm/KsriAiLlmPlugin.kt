package com.hadhvik.ksri.aillm

import android.app.ActivityManager
import android.content.Context
import android.os.Environment
import android.os.StatFs
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
import java.io.File
import java.util.concurrent.Executors

/**
 * KsriAiLlm — on-device LLM for Ksri (Gemma 4 E2B, .litertlm).
 *
 * Runs a model the app downloaded into its own private storage
 * (www/ai-models.js, folder ksri-models/) through the MediaPipe
 * LLM Inference API — prebuilt tasks-genai AAR, no NDK, no cloud,
 * no paid plan. The model file is NEVER in the repo or the APK:
 * it downloads at runtime from Hugging Face on first use.
 *
 * Every MediaPipe call below was verified against the real
 * tasks-genai 0.10.35 AAR (method names + descriptors read from
 * its classes.jar): LlmInference.createFromOptions,
 * LlmInferenceOptions.Builder.setModelPath / setMaxTokens /
 * setPreferredBackend, LlmInferenceSession.createFromOptions,
 * LlmInferenceSessionOptions.Builder.setTemperature / setTopK /
 * setTopP, session.addQueryChunk / generateResponse / close,
 * LlmInference.close, Backend.CPU / GPU.
 *
 * Inference runs on ONE background thread (a single-thread
 * executor): model load takes seconds and generate() blocks while
 * it decodes, so neither may run on the bridge thread. Calls are
 * serialised — a second generate() waits for the first instead of
 * racing the session. PluginCall.resolve/reject from a background
 * thread is how Capacitor plugins normally answer.
 *
 * Sessions apply the model's own chat template: addQueryChunk
 * takes the user's turn and the session formats it (Gemma
 * <start_of_turn> markers) before decoding, so JS passes plain
 * user text, not template markup. One fresh session per generate
 * call — sessions are single-turn here (chat history is rebuilt
 * into the prompt by JS), and each session is closed in a finally
 * block.
 *
 * Backend is CPU on purpose: GPU (OpenCL/Vulkan) is faster on
 * some phones and crashes or falls back on others, and the
 * difference is not worth a first-run crash. If a phone proves
 * slow on CPU, a backend option can be added later.
 *
 * JS API (see www/app.js, getAiLlmPlugin / ensureAiLlmLoaded):
 *   loadModel({ path, maxTokens? }) -> Promise<{ loaded, alreadyLoaded? }>
 *   generate({ prompt, maxTokens? }) -> Promise<{ text }>
 *   unloadModel() -> Promise<{ unloaded }>
 *   isLoaded() -> Promise<{ loaded }>
 *   getDeviceInfo() -> Promise<{ totalRamMB, availRamMB, freeStorageMB }>
 *
 * HONEST LIMITS — do not claim otherwise:
 * - No streaming in v1: generate() returns the whole response.
 *   The runtime supports it (generateResponseAsync + a progress
 *   listener), but the whole-response path is the one verified
 *   against the AAR; streaming is a follow-up.
 * - No image input in v1, even though the model file carries a
 *   vision encoder: session.addImage() in 0.10.35 takes an
 *   MPImage (com.google.mediapipe.framework.image.MPImage), not a
 *   Bitmap — that class lives in a separate MediaPipe artifact,
 *   and pulling in the extra dep chain untested is not worth a
 *   red CI build. Ask-about-photo is a follow-up once that dep
 *   is verified the same way this one was.
 * - Loading a 2.6 GB model needs ~2 GB free RAM at load time on
 *   top of the OS: the JS side refuses phones under 8 GB total
 *   RAM before downloading (see www/ai-models.js), and loadModel
 *   still fails plainly here if the phone cannot hold it.
 * - Nothing here is proven until the user downloads the model on
 *   Wi-Fi and asks Ksri AI a question on the phone (a full local
 *   assembleDebug is not possible in this sandbox; CI is the
 *   end-to-end proof, and the Kotlin compiles against the real
 *   AAR's API surface as verified above).
 */
@CapacitorPlugin(name = "KsriAiLlm")
class KsriAiLlmPlugin : Plugin() {

    @Volatile
    private var llmInference: LlmInference? = null
    @Volatile
    private var loadedPath: String? = null
    private val executor = Executors.newSingleThreadExecutor()

    @PluginMethod
    fun loadModel(call: PluginCall) {
        val rawPath = call.getString("path")
        if (rawPath.isNullOrBlank()) {
            call.reject("No model path given.")
            return
        }
        // Filesystem.getUri hands JS a file:// URI; MediaPipe wants
        // a plain filesystem path.
        val path = rawPath.removePrefix("file://")
        val file = File(path)
        if (!file.exists()) {
            call.reject("Model file not found. Download it again in Settings › On-device AI models.")
            return
        }
        if (loadedPath == path && llmInference != null) {
            call.resolve(JSObject().put("loaded", true).put("alreadyLoaded", true))
            return
        }
        val maxTokens = call.getInt("maxTokens") ?: 1024
        executor.execute {
            try {
                closeQuietly()
                val options = LlmInference.LlmInferenceOptions.builder()
                    .setModelPath(path)
                    .setMaxTokens(maxTokens)
                    .setPreferredBackend(LlmInference.Backend.CPU)
                    .build()
                llmInference = LlmInference.createFromOptions(context, options)
                loadedPath = path
                call.resolve(JSObject().put("loaded", true))
            } catch (e: Exception) {
                loadedPath = null
                llmInference = null
                call.reject("Could not load the AI model: " + (e.message ?: "unknown error"))
            }
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val prompt = call.getString("prompt")
        if (prompt.isNullOrBlank()) {
            call.reject("No prompt given.")
            return
        }
        val inference = llmInference
        if (inference == null) {
            call.reject("AI model is not loaded — download it first in Settings › On-device AI models.")
            return
        }
        val maxTokens = call.getInt("maxTokens") ?: 256
        executor.execute {
            try {
                val sessionOptions = LlmInferenceSession.LlmInferenceSessionOptions.builder()
                    .setTemperature(0.7f)
                    .setTopK(40)
                    .setTopP(0.9f)
                    .build()
                val session = LlmInferenceSession.createFromOptions(inference, sessionOptions)
                try {
                    session.addQueryChunk(prompt)
                    val text = session.generateResponse() ?: ""
                    call.resolve(JSObject().put("text", text).put("maxTokens", maxTokens))
                } finally {
                    try { session.close() } catch (ignored: Exception) { /* already closed */ }
                }
            } catch (e: Exception) {
                call.reject("The on-device AI could not answer: " + (e.message ?: "unknown error"))
            }
        }
    }

    @PluginMethod
    fun unloadModel(call: PluginCall) {
        executor.execute {
            closeQuietly()
            call.resolve(JSObject().put("unloaded", true))
        }
    }

    @PluginMethod
    fun isLoaded(call: PluginCall) {
        call.resolve(JSObject().put("loaded", llmInference != null))
    }

    @PluginMethod
    fun getDeviceInfo(call: PluginCall) {
        // RAM: ActivityManager.MemoryInfo (totalMem = the phone's
        // installed RAM, availMem = free right now). Storage: the
        // data partition, where the app's private files (and the
        // downloaded model) live — not the SD card.
        var totalRamMB = 0L
        var availRamMB = 0L
        try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            if (am != null) {
                val info = ActivityManager.MemoryInfo()
                am.getMemoryInfo(info)
                totalRamMB = info.totalMem / (1024L * 1024L)
                availRamMB = info.availMem / (1024L * 1024L)
            }
        } catch (e: Exception) { /* report 0s; JS refuses plainly */ }
        var freeStorageMB = 0L
        try {
            val stat = StatFs(Environment.getDataDirectory().path)
            freeStorageMB = stat.availableBytes / (1024L * 1024L)
        } catch (e: Exception) { /* report 0; JS refuses plainly */ }
        call.resolve(
            JSObject()
                .put("totalRamMB", totalRamMB)
                .put("availRamMB", availRamMB)
                .put("freeStorageMB", freeStorageMB)
        )
    }

    private fun closeQuietly() {
        try { llmInference?.close() } catch (ignored: Exception) { /* already closed */ }
        llmInference = null
        loadedPath = null
    }
}
