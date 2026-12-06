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
import com.google.common.util.concurrent.FutureCallback
import com.google.common.util.concurrent.Futures
import com.google.common.util.concurrent.MoreExecutors
import com.google.mediapipe.tasks.genai.llminference.LlmInference
import com.google.mediapipe.tasks.genai.llminference.LlmInferenceSession
import com.google.mediapipe.tasks.genai.llminference.ProgressListener
import java.io.File
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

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
 * racing the session: the executor task waits on a latch until the
 * async generation settles (capped at 10 minutes, so a future that
 * never settles cannot wedge the executor forever).
 *
 * Streaming (this version): generate() uses
 * session.generateResponseAsync(ProgressListener) — verified in the
 * real 0.10.35 AAR: generateResponseAsync(ProgressListener<String>)
 * returns ListenableFuture<String>; the listener's run(chunk, done)
 * receives INCREMENTAL chunks (the session's own consumer appends
 * each chunk to a StringBuilder and hands the listener the new
 * piece, not the accumulated text — verified in the bytecode of
 * LlmInferenceSession$1), with done=true on the final piece, and
 * the future resolves with the full accumulated text. This plugin
 * accumulates the chunks itself and emits the full text so far on
 * every piece via notifyListeners("aiPartial", {generationId,
 * text, done}); the PluginCall resolves once with the full text
 * when the future completes, or rejects on error. Each generation
 * carries the generationId JS passed in, so a stale generation's
 * partials can never corrupt a newer answer. cancelGenerate
 * ({generationId}) calls session.cancelGenerateResponseAsync()
 * (also verified in the AAR — it cancels the native pending
 * process) from the bridge thread, so a generation JS has
 * abandoned stops instead of running on in the background.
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
 *   generate({ prompt, maxTokens?, generationId? }) -> Promise<{ text }>
 *     + aiPartial events { generationId, text, done } while it streams
 *   cancelGenerate({ generationId }) -> Promise<{ cancelled }>
 *   unloadModel() -> Promise<{ unloaded }>
 *   isLoaded() -> Promise<{ loaded }>
 *   getDeviceInfo() -> Promise<{ totalRamMB, availRamMB, freeStorageMB }>
 *
 * HONEST LIMITS — do not claim otherwise:
 * - Streaming emits the full text so far on every partial, but the
 *   first token still takes a while on CPU: loading a 2.6 GB model
 *   takes seconds to a minute, and the first generated token after
 *   that can take tens of seconds. JS shows a loading state and a
 *   first-token watchdog (see www/app.js, generateAiText) so a
 *   stuck generation falls back instead of spinning forever — the
 *   plugin itself never pretends to be fast.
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
    /* The generation currently streaming, so cancelGenerate() (bridge
       thread) can stop it while the executor task waits on its latch. */
    @Volatile
    private var activeSession: LlmInferenceSession? = null
    @Volatile
    private var activeGenerationId: String? = null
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
        val generationId = call.getString("generationId") ?: ("gen_" + System.currentTimeMillis())
        executor.execute {
            val settled = AtomicBoolean(false)
            var session: LlmInferenceSession? = null
            try {
                val sessionOptions = LlmInferenceSession.LlmInferenceSessionOptions.builder()
                    .setTemperature(0.7f)
                    .setTopK(40)
                    .setTopP(0.9f)
                    .build()
                session = LlmInferenceSession.createFromOptions(inference, sessionOptions)
                activeSession = session
                activeGenerationId = generationId
                session.addQueryChunk(prompt)
                /* Chunks arrive INCREMENTAL (see the header note) —
                   accumulate here so every event carries the full
                   text so far, and the final resolve matches it. */
                val accumulated = StringBuilder()
                val latch = CountDownLatch(1)
                val future = session.generateResponseAsync(ProgressListener<String> { chunk, done ->
                    if (chunk != null) accumulated.append(chunk)
                    val ev = JSObject()
                        .put("generationId", generationId)
                        .put("text", accumulated.toString())
                        .put("done", done)
                    notifyListeners("aiPartial", ev)
                })
                Futures.addCallback(future, object : FutureCallback<String> {
                    override fun onSuccess(result: String?) {
                        if (settled.compareAndSet(false, true)) {
                            call.resolve(JSObject().put("text", result ?: accumulated.toString()).put("maxTokens", maxTokens))
                        }
                        latch.countDown()
                    }

                    override fun onFailure(t: Throwable) {
                        if (settled.compareAndSet(false, true)) {
                            call.reject("The on-device AI could not answer: " + (t.message ?: "unknown error"))
                        }
                        latch.countDown()
                    }
                }, MoreExecutors.directExecutor())
                /* Serialise generations on this executor: wait until
                   this one settles (or is cancelled), so a second
                   generate() never races the session. The cap is a
                   backstop only — a cancelled or failed generation
                   releases the latch through its future callback. */
                latch.await(10, TimeUnit.MINUTES)
                if (settled.compareAndSet(false, true)) {
                    call.reject("The on-device AI stopped responding — try again.")
                }
            } catch (e: Exception) {
                if (settled.compareAndSet(false, true)) {
                    call.reject("The on-device AI could not answer: " + (e.message ?: "unknown error"))
                }
            } finally {
                if (activeGenerationId == generationId) {
                    activeSession = null
                    activeGenerationId = null
                }
                try { session?.close() } catch (ignored: Exception) { /* already closed */ }
            }
        }
    }

    @PluginMethod
    fun cancelGenerate(call: PluginCall) {
        /* Runs on the bridge thread on purpose: the executor task is
           waiting on its latch, so cancelling through the executor
           would queue behind the very generation it must stop. */
        val id = call.getString("generationId")
        val session = activeSession
        if (id != null && session != null && activeGenerationId == id) {
            try { session.cancelGenerateResponseAsync() } catch (ignored: Exception) { /* already finished */ }
            call.resolve(JSObject().put("cancelled", true))
        } else {
            call.resolve(JSObject().put("cancelled", false))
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
