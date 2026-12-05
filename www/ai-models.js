/* Ksri on-device AI — SHARED MODEL MANAGER (www/ai-models.js).
   ==================================================================
   The ONE place any on-device model is registered, downloaded,
   checked and removed. Three workers share this file — the LLM
   worker (worker A) owns it, the Whisper worker and the translation
   worker REGISTER their models here and call the same download
   API. Do not duplicate this logic in app.js, ai-whisper.js or
   ai-translate.js.

   CONTRACT (stable — other workers depend on these exact names):
   ------------------------------------------------------------------
   window.KsriModels = {
     MODELS,                  // registry array (see below)
     registerModel(entry),    // add a model; validates the shape
     download(modelId, onProgress), // Promise<{status:'ready'|'paused'|'cancelled'}>
     pauseDownload(modelId),  // stops the in-flight download, keeps the partial file
     cancelDownload(modelId), // stops it and DELETES the partial file
     deleteModel(id),         // Promise — removes the file(s) + saved state
     getModelStatus(id),      // {status, downloadedBytes, totalBytes, percent, error}
     checkDevice(model),      // Promise<{ok, totalRamMB, availRamMB, freeStorageMB, reason?}>
     ensureModel(modelId, onProgress), // ready ? {ready:true} : download(...)
     getModelPath(id),        // Promise<file:// uri of the model's first file>
     getModelPaths(id),       // Promise<[file:// uri]> of every file, registry order
     getWifiOnly(), setWifiOnly(bool), // "Download on Wi-Fi only", default ON
   }

   Registry entry shape (pinned by tests/ksri.test.js):
     { id, label, kind: 'llm'|'whisper'|'translate',
       files: [{ name, url, sizeBytes }],   // url = Hugging Face resolve URL
       totalBytes, minRamMB, licence }

   HOW DOWNLOADS WORK
   - Files live in the app's private storage, namespaced per model
     id — `ksri-models/<id>/<file>` — under Directory.Data
     (@capacitor/filesystem). The namespace matters: several
     entries share basenames (every translate model has an
     encoder_model_quantized.onnx). Nothing is ever in the repo or
     the APK — no binary model files are committed.
   - Multi-file models download their files ONE AT A TIME, in
     registry order, with per-file resume and aggregate progress
     (onProgress reports the model's total). The model is 'ready'
     only after the LAST file finishes.
   - Chunked streaming: fetch() + ReadableStream, each chunk is
     base64'd and appended with Filesystem.appendFile (first chunk
     uses writeFile). A 2.6 GB model is never held in memory.
   - RESUME: the partial file is kept. A later attempt stats it
     and sends `Range: bytes=<have>-`; a 206 appends, a 200 (server
     ignored Range) restarts from zero, a 416 restarts from zero.
     Closing the app mid-download keeps the partial file, so the
     next attempt resumes instead of starting over.
   - WI-FI ONLY (default ON): the @capacitor/network plugin reports
     the connection type; cellular / none / unknown all refuse
     plainly while the toggle is on. navigator.connection is the
     fallback when the plugin is absent; the toggle lives in
     Settings → On-device AI models.
   - CHECKS BEFORE STARTING: the KsriAiLlm plugin's getDeviceInfo
     (ActivityManager MemoryInfo + StatFs) must report at least
     minRamMB total RAM and ~20% headroom over totalBytes free
     storage, or download() refuses plainly
     ("This phone needs at least 8 GB RAM for this model", …).
     Without the native plugin (web/preview) downloads refuse
     plainly — there is no runtime to load the model into.
   - STATUS is kept in localStorage (ksri_models_v1) so the
     Settings UI can show it after a restart: 'not-downloaded' |
     'downloading' | 'partial' | 'ready' | 'error'.

   MODELS REGISTERED HERE (worker A):
   - gemma-4-e2b — Gemma 4 E2B, the Ksri AI chat model. Repo
     litert-community/gemma-4-E2B-it-litert-lm (Hugging Face, not
     gated, no token), file gemma-4-E2B-it.litertlm, 2.59 GB,
     licence Apache-2.0 (repo metadata; Gemma weights under the
     Gemma Terms of Use). Runtime: MediaPipe tasks-genai 0.10.35
     (plugins/ksri-ai-llm). Why .litertlm and not the repo's .task:
     the only .task there is gemma-4-E2B-it-web.task (2 GB), the
     WebGPU variant for the browser runtime; the native Android
     bundle is the .litertlm, and MediaPipe 0.10.27+ loads it.
   ================================================================== */
'use strict';
(function () {
  var MODEL_DIR = 'ksri-models';
  var STATE_KEY = 'ksri_models_v1';
  var WIFI_KEY = 'ksri_models_wifi_only';
  var STORAGE_HEADROOM = 1.2; /* free storage must exceed size x 1.2 */

  /* ---------- tiny plugin lookup (no app.js dependency) ---------- */
  function getPlugin(name) {
    try {
      var cap = (typeof window !== 'undefined') ? window.Capacitor : null;
      if (!cap) return null;
      if (cap.Plugins && cap.Plugins[name]) return cap.Plugins[name];
      if (cap.registerPlugin) return cap.registerPlugin(name);
    } catch (e) { /* no bridge */ }
    return null;
  }
  function fsPlugin() { return getPlugin('Filesystem'); }
  function networkPlugin() { return getPlugin('Network'); }
  function llmPlugin() { return getPlugin('KsriAiLlm'); }
  function whisperPlugin() { return getPlugin('KsriWhisper'); }
  function translatePlugin() { return getPlugin('KsriTranslate'); }

  /* ---------- registry ---------- */
  var MODELS = [
    {
      id: 'gemma-4-e2b',
      label: 'Gemma 4 E2B — Ksri AI chat',
      kind: 'llm',
      files: [{
        name: 'gemma-4-E2B-it.litertlm',
        url: 'https://huggingface.co/litert-community/gemma-4-E2B-it-litert-lm/resolve/main/gemma-4-E2B-it.litertlm',
        sizeBytes: 2590000000 /* published rounded size (2.59 GB); the
          downloader trusts the response Content-Length over this */
      }],
      totalBytes: 2590000000,
      minRamMB: 8192, /* a 2.6 GB model needs a high-end phone; the
        MediaPipe guide targets Pixel 8 / S23-class devices */
      licence: 'Apache-2.0 (litert-community packaging; Gemma weights under the Gemma Terms of Use — no gated acceptance, no HF token needed)'
    }
  ];

  function findModel(id) {
    for (var i = 0; i < MODELS.length; i++) if (MODELS[i].id === id) return MODELS[i];
    return null;
  }

  /* Other workers (Whisper, translation) register here. The shape
     is validated strictly so a typo in another worker's entry fails
     loudly at registration, not silently at download time. */
  function registerModel(entry) {
    if (!entry || typeof entry.id !== 'string' || !entry.id) throw new Error('registerModel: entry needs an id');
    if (findModel(entry.id)) throw new Error('registerModel: model already registered: ' + entry.id);
    if (typeof entry.label !== 'string' || !entry.label) throw new Error('registerModel: entry needs a label');
    if (entry.kind !== 'llm' && entry.kind !== 'whisper' && entry.kind !== 'translate') throw new Error('registerModel: kind must be llm, whisper or translate');
    if (!Array.isArray(entry.files) || !entry.files.length) throw new Error('registerModel: entry needs at least one file');
    entry.files.forEach(function (f) {
      if (!f || typeof f.name !== 'string' || !f.name) throw new Error('registerModel: every file needs a name');
      if (typeof f.url !== 'string' || f.url.indexOf('https://') !== 0) throw new Error('registerModel: every file needs an https url');
      if (typeof f.sizeBytes !== 'number' || f.sizeBytes <= 0) throw new Error('registerModel: every file needs a positive sizeBytes');
    });
    if (typeof entry.totalBytes !== 'number' || entry.totalBytes <= 0) throw new Error('registerModel: entry needs a positive totalBytes');
    if (typeof entry.minRamMB !== 'number' || entry.minRamMB <= 0) throw new Error('registerModel: entry needs a positive minRamMB');
    if (typeof entry.licence !== 'string' || !entry.licence) throw new Error('registerModel: entry needs a licence string');
    MODELS.push(entry);
    return entry;
  }

  /* ---------- translation models (worker C) ----------
     Helsinki-NLP OPUS-MT (Marian) in ONNX form, Xenova exports,
     int8-quantised, ~115–120 MB per direction. One model file-set
     per direction — a single small model cannot cover 200 languages.
     Each entry downloads 5 files: encoder_model_quantized.onnx +
     decoder_model_quantized.onnx + tokenizer.json + config.json +
     generation_config.json. Sizes below were read from the Hugging
     Face API tree listings (2026-12-06), not estimated.
     Licence: Apache-2.0 (upstream Helsinki-NLP declaration).
     `pairs` is worker C's extra field: the directions this entry
     covers for the in-chat picker (www/app.js translateEntryFor).
     FIXED by worker A (2026-12-06): download() now loops over ALL
     files in registry order (per-file resume, aggregate progress,
     model-level ready only after the last file), and modelPath()
     namespaces per model id (ksri-models/<id>/<file> — the layout
     www/app.js already assumes in getTranslateModelPaths), so the
     six entries no longer overwrite each other's same-named files. */
  registerModel({
    id: 'ksri-translate-en-hi',
    label: 'English → Hindi (on-device)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-hi/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 51337630 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-hi/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 58267786 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-en-hi/resolve/main/tokenizer.json', sizeBytes: 6679560 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-hi/resolve/main/config.json', sizeBytes: 1389 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-hi/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 116286658,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'en', tgt: 'hi' }]
  });
  registerModel({
    id: 'ksri-translate-hi-en',
    label: 'Hindi → English (on-device)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-hi-en/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 50916254 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-hi-en/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 57843118 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-hi-en/resolve/main/tokenizer.json', sizeBytes: 6578153 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-hi-en/resolve/main/config.json', sizeBytes: 1376 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-hi-en/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 115339194,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'hi', tgt: 'en' }]
  });
  registerModel({
    id: 'ksri-translate-en-es',
    label: 'English → Spanish (on-device)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-es/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 52899742 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-es/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 59842102 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-en-es/resolve/main/tokenizer.json', sizeBytes: 6262682 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-es/resolve/main/config.json', sizeBytes: 1468 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-es/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 119006287,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'en', tgt: 'es' }]
  });
  registerModel({
    id: 'ksri-translate-es-en',
    label: 'Spanish → English (on-device)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-es-en/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 52899742 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-es-en/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 59842102 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-es-en/resolve/main/tokenizer.json', sizeBytes: 6262682 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-es-en/resolve/main/config.json', sizeBytes: 1433 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-es-en/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 119006252,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'es', tgt: 'en' }]
  });
  registerModel({
    id: 'ksri-translate-en-mul',
    label: 'English → Telugu (on-device, multilingual model)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-mul/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 52443550 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-en-mul/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 59382346 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-en-mul/resolve/main/tokenizer.json', sizeBytes: 6081943 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-mul/resolve/main/config.json', sizeBytes: 1390 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-en-mul/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 117909522,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'en', tgt: 'te' }],
    coversNote: 'Same download also covers English → Tamil, Kannada and 100+ other languages; the picker only offers Telugu today.'
  });
  registerModel({
    id: 'ksri-translate-mul-en',
    label: 'Telugu → English (on-device, multilingual model)',
    kind: 'translate',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-mul-en/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 52475294 },
      { name: 'decoder_model_quantized.onnx', url: 'https://huggingface.co/Xenova/opus-mt-mul-en/resolve/main/onnx/decoder_model_quantized.onnx', sizeBytes: 59414338 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/Xenova/opus-mt-mul-en/resolve/main/tokenizer.json', sizeBytes: 6089424 },
      { name: 'config.json', url: 'https://huggingface.co/Xenova/opus-mt-mul-en/resolve/main/config.json', sizeBytes: 1390 },
      { name: 'generation_config.json', url: 'https://huggingface.co/Xenova/opus-mt-mul-en/resolve/main/generation_config.json', sizeBytes: 293 }
    ],
    totalBytes: 117980739,
    minRamMB: 512,
    licence: 'Apache-2.0',
    pairs: [{ src: 'te', tgt: 'en' }],
    coversNote: 'Same download also covers Hindi, Spanish, Tamil, Kannada and 200+ other languages → English; the picker only offers Telugu today. Note: this many-to-one model is weaker on Telugu → English (it sometimes transliterates instead of translating).'
  });

  /* ---------- voice transcription model (worker B) ----------
     Whisper tiny, int8 ONNX (pdnhan/whisper-tiny-mobile, Apache-2.0),
     6 files, ~41.3 MB total. Registered here by the coordinator
     (worker B kept its entry in plugins/ksri-whisper/models.json and
     the manager is the single registry). The plugin loads the files
     by the namespaced paths getModelPaths() returns — never bare
     names, which would resolve to the wrong folder. */
  registerModel({
    id: 'whisper-tiny',
    label: 'Whisper tiny — voice transcription (on-device)',
    kind: 'whisper',
    files: [
      { name: 'encoder_model_quantized.onnx', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/onnx/encoder_model_quantized.onnx', sizeBytes: 10124670 },
      { name: 'decoder_model_merged_quantized.onnx', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/onnx/decoder_model_merged_quantized.onnx', sizeBytes: 30724969 },
      { name: 'tokenizer.json', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/tokenizer.json', sizeBytes: 2480466 },
      { name: 'config.json', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/config.json', sizeBytes: 2248 },
      { name: 'generation_config.json', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/generation_config.json', sizeBytes: 3716 },
      { name: 'preprocessor_config.json', url: 'https://huggingface.co/pdnhan/whisper-tiny-mobile/resolve/main/preprocessor_config.json', sizeBytes: 339 }
    ],
    totalBytes: 43336408,
    minRamMB: 1024,
    licence: 'Apache-2.0'
  });

  /* ---------- persisted state ---------- */
  var memState = {};
  function loadState() {
    try {
      if (typeof localStorage === 'undefined') return memState;
      var raw = localStorage.getItem(STATE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (e) { return memState; }
  }
  function saveState(s) {
    memState = s || {};
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(STATE_KEY, JSON.stringify(memState));
    } catch (e) { /* storage full/blocked: in-memory only */ }
  }
  function setStatus(id, patch) {
    var s = loadState();
    s[id] = Object.assign({}, s[id] || {}, patch);
    saveState(s);
    return s[id];
  }

  /* ---------- Wi-Fi-only preference (default ON) ---------- */
  function getWifiOnly() {
    try {
      if (typeof localStorage !== 'undefined') {
        var v = localStorage.getItem(WIFI_KEY);
        if (v === '0') return false;
        if (v === '1') return true;
      }
    } catch (e) { /* fall through to the default */ }
    return true;
  }
  function setWifiOnly(on) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(WIFI_KEY, on ? '1' : '0');
    } catch (e) { /* ignored */ }
    return !!on;
  }

  /* ---------- helpers ---------- */
  function formatBytes(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(n % 1024 === 0 ? 0 : 1) + ' KB';
    if (n < 1024 * 1024 * 1024) return (n / (1024 * 1024)).toFixed(1) + ' MB';
    return (n / (1024 * 1024 * 1024)).toFixed(2) + ' GB';
  }
  function bytesToBase64(bytes) {
    /* btoa on the phone; Buffer in the Node test harness. */
    if (typeof Buffer !== 'undefined' && Buffer.from) return Buffer.from(bytes).toString('base64');
    var bin = '';
    var CHUNK = 8192;
    for (var i = 0; i < bytes.length; i += CHUNK) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK));
    }
    return btoa(bin);
  }
  /* Files are namespaced per model id: ksri-models/<id>/<file>.
     Several entries share basenames (every translate model has an
     encoder_model_quantized.onnx), so a flat layout would let them
     overwrite each other. app.js getTranslateModelPaths already
     assumes this layout. */
  function modelPath(entry, file) { return MODEL_DIR + '/' + entry.id + '/' + file.name; }

  /* ---------- status ---------- */
  function getModelStatus(id) {
    var entry = findModel(id);
    var total = entry ? entry.totalBytes : 0;
    var st = loadState()[id] || {};
    var downloaded = Number(st.downloadedBytes) || 0;
    var status = st.status || 'not-downloaded';
    if (status === 'ready' && downloaded <= 0) downloaded = total;
    return {
      status: status,
      downloadedBytes: downloaded,
      totalBytes: total,
      percent: total > 0 ? Math.min(100, Math.floor(downloaded / total * 100)) : 0,
      error: st.error || null
    };
  }

  /* ---------- device checks ---------- */
  function checkDevice(model) {
    var entry = typeof model === 'string' ? findModel(model) : model;
    if (!entry) return Promise.resolve({ ok: false, totalRamMB: 0, availRamMB: 0, freeStorageMB: 0, reason: 'Unknown model.' });
    var plugin = llmPlugin();
    if (!plugin || !plugin.getDeviceInfo) {
      return Promise.resolve({ ok: false, totalRamMB: 0, availRamMB: 0, freeStorageMB: 0, reason: 'Model downloads need the installed app — open Ksri on your phone, not the web preview.' });
    }
    return plugin.getDeviceInfo().then(function (info) {
      info = info || {};
      var totalRamMB = Number(info.totalRamMB) || 0;
      var availRamMB = Number(info.availRamMB) || 0;
      var freeStorageMB = Number(info.freeStorageMB) || 0;
      if (!totalRamMB) return { ok: false, totalRamMB: totalRamMB, availRamMB: availRamMB, freeStorageMB: freeStorageMB, reason: 'Could not read this phone’s memory — try again.' };
      var needRamGB = Math.ceil(entry.minRamMB / 1024);
      if (totalRamMB < entry.minRamMB) {
        return { ok: false, totalRamMB: totalRamMB, availRamMB: availRamMB, freeStorageMB: freeStorageMB, reason: 'This phone needs at least ' + needRamGB + ' GB RAM for this model — this phone has ' + (totalRamMB / 1024).toFixed(totalRamMB % 1024 === 0 ? 0 : 1) + ' GB.' };
      }
      var needMB = Math.ceil(entry.totalBytes * STORAGE_HEADROOM / (1024 * 1024));
      if (freeStorageMB < needMB) {
        return { ok: false, totalRamMB: totalRamMB, availRamMB: availRamMB, freeStorageMB: freeStorageMB, reason: 'Not enough free storage — this model needs about ' + formatBytes(entry.totalBytes * STORAGE_HEADROOM) + ' free (' + formatBytes(freeStorageMB * 1024 * 1024) + ' free now).' };
      }
      return { ok: true, totalRamMB: totalRamMB, availRamMB: availRamMB, freeStorageMB: freeStorageMB };
    }).catch(function () {
      return { ok: false, totalRamMB: 0, availRamMB: 0, freeStorageMB: 0, reason: 'Could not read this phone’s memory — try again.' };
    });
  }

  /* ---------- connection type ---------- */
  function getConnectionType() {
    var plugin = networkPlugin();
    if (plugin && plugin.getStatus) {
      return plugin.getStatus().then(function (s) {
        return (s && s.connectionType) || 'unknown';
      }).catch(function () { return 'unknown'; });
    }
    try {
      var conn = (typeof navigator !== 'undefined') ? (navigator.connection || navigator.mozConnection || navigator.webkitConnection) : null;
      if (conn && conn.type) return Promise.resolve(String(conn.type));
    } catch (e) { /* fall through */ }
    return Promise.resolve('unknown');
  }

  /* ---------- downloads ---------- */
  var active = {}; /* modelId -> { paused, cancelled } */

  function download(modelId, onProgress) {
    var entry = findModel(modelId);
    if (!entry) return Promise.reject(new Error('Unknown model: ' + modelId));
    if (active[modelId]) return Promise.reject(new Error('This model is already downloading.'));
    var status = getModelStatus(modelId);
    if (status.status === 'ready') return Promise.resolve({ status: 'ready' });
    var fs = fsPlugin();
    if (!fs || !fs.writeFile || !fs.appendFile || !fs.stat) {
      return Promise.reject(new Error('Model downloads need the installed app — open Ksri on your phone, not the web preview.'));
    }
    var ctrl = { paused: false, cancelled: false };
    active[modelId] = ctrl;

    function fail(err) {
      delete active[modelId];
      setStatus(modelId, { status: 'error', error: String(err && err.message ? err.message : err) });
      return Promise.reject(err instanceof Error ? err : new Error(String(err)));
    }

    /* One file of a (possibly multi-file) model. baseBytes is how
       much of the MODEL is already complete, so progress stays
       aggregate across files. Resolves {status, downloadedBytes}
       where downloadedBytes is THIS file's final byte count; the
       model-level 'ready' is set by the outer loop only after the
       LAST file finishes — a single finished file must never mark
       a 5-file model ready. */
    function downloadOneFile(file, baseBytes) {
      var path = modelPath(entry, file);
      var total = entry.totalBytes;
      /* Resume point: how much of THIS file is already on disk. */
      return fs.stat({ path: path, directory: 'DATA' }).then(function (st) {
        return Number(st && st.size) || 0;
      }).catch(function () { return 0; }).then(function (have) {
        if (have >= file.sizeBytes && file.sizeBytes > 0) {
          if (onProgress) onProgress({ downloadedBytes: baseBytes + have, totalBytes: total, percent: Math.min(100, Math.floor((baseBytes + have) / total * 100)) });
          return { status: 'ready', downloadedBytes: have };
        }
        var headers = {};
        if (have > 0) headers.Range = 'bytes=' + have + '-';
        setStatus(modelId, { status: 'downloading', downloadedBytes: baseBytes + have, error: null });
        return fetch(file.url, { headers: headers }).then(function (res) {
          /* 416 = our Range starts past the end of the file: the
             partial file is already complete (the registry size is
             a rounded published figure) — this file is done. */
          if (res && res.status === 416) {
            if (onProgress) onProgress({ downloadedBytes: baseBytes + have, totalBytes: total, percent: Math.min(100, Math.floor((baseBytes + have) / total * 100)) });
            return { status: 'ready', downloadedBytes: have };
          }
          if (!res || (res.status !== 200 && res.status !== 206)) {
            throw new Error('Download failed (HTTP ' + (res ? res.status : 'no response') + ') — your progress is saved, try again to resume.');
          }
          /* The server ignored our Range (200 to a Range request):
             restart from zero rather than appending a second copy. */
          var resuming = res.status === 206 && have > 0;
          if (!resuming) have = 0;
          /* The registry size is the published ROUNDED size (2.59 GB
             for Gemma): the response Content-Length is authoritative.
             For a 206 it is the REMAINING bytes; for a 200 the whole
             file. */
          var lengthHeader = res.headers && res.headers.get ? res.headers.get('Content-Length') : null;
          var trueTotal = lengthHeader ? (resuming ? have + Number(lengthHeader) : Number(lengthHeader)) : file.sizeBytes;
          if (!res.body || !res.body.getReader) throw new Error('This browser cannot stream downloads — try the installed app.');
          var reader = res.body.getReader();
          var downloaded = have;
          var firstWrite = !resuming;
          var lastPersistedPercent = -1;
          /* Pause / cancel can land while a read is in flight: check
             the flags BOTH at the top of pump() and after each read
             resolves, or the chunk that was already in the air would
             still be written after the user hit Pause. On cancel the
             current partial file is deleted; files already finished
             stay, so the next attempt resumes them. */
          function stopped() {
            if (ctrl.cancelled) {
              return fs.deleteFile({ path: path, directory: 'DATA' }).catch(function () {}).then(function () {
                delete active[modelId];
                if (baseBytes > 0) setStatus(modelId, { status: 'partial', downloadedBytes: baseBytes, error: null });
                else setStatus(modelId, { status: 'not-downloaded', downloadedBytes: 0, error: null });
                return { status: 'cancelled', downloadedBytes: baseBytes };
              });
            }
            if (ctrl.paused) {
              delete active[modelId];
              setStatus(modelId, { status: 'partial', downloadedBytes: baseBytes + downloaded, error: null });
              return Promise.resolve({ status: 'paused', downloadedBytes: baseBytes + downloaded });
            }
            return null;
          }
          function report() {
            var aggregate = baseBytes + downloaded;
            var percent = total > 0 ? Math.min(100, Math.floor(aggregate / total * 100)) : 0;
            if (onProgress) onProgress({ downloadedBytes: aggregate, totalBytes: total, percent: percent });
            /* Persisting state on EVERY chunk would rewrite
               localStorage ~40k times for a 2.6 GB file — persist
               only when the percent moves. */
            if (percent !== lastPersistedPercent) {
              lastPersistedPercent = percent;
              setStatus(modelId, { status: 'downloading', downloadedBytes: aggregate, error: null });
            }
          }
          function pump() {
            var s = stopped();
            if (s) return s;
            return reader.read().then(function (r) {
              var s2 = stopped();
              if (s2) return s2;
              if (r.done) {
                if (trueTotal > 0 && downloaded < trueTotal) {
                  delete active[modelId];
                  setStatus(modelId, { status: 'partial', downloadedBytes: baseBytes + downloaded, error: null });
                  throw new Error('Download stopped early at ' + formatBytes(baseBytes + downloaded) + ' of ' + formatBytes(total) + ' — try again to resume.');
                }
                return { status: 'ready', downloadedBytes: downloaded };
              }
              var chunk = r.value;
              if (!chunk || !chunk.length) return pump();
              var b64 = bytesToBase64(chunk);
              var op = firstWrite
                ? fs.writeFile({ path: path, data: b64, directory: 'DATA', recursive: true })
                : fs.appendFile({ path: path, data: b64, directory: 'DATA' });
              firstWrite = false;
              return op.then(function () {
                downloaded += chunk.length;
                report();
                return pump();
              });
            });
          }
          return pump();
        });
      });
    }

    return checkDevice(entry).then(function (check) {
      if (!check.ok) { delete active[modelId]; return Promise.reject(new Error(check.reason)); }
      if (!getWifiOnly()) return 'skip-wifi-check';
      return getConnectionType().then(function (type) {
        if (type === 'wifi') return 'ok';
        /* A pre-flight refusal is not a download error: do not
           mark the model 'error' (the outer catch only does that
           while a download is in flight). */
        delete active[modelId];
        if (type === 'cellular') throw new Error('This download is Wi-Fi only — connect to Wi-Fi, or turn “Download on Wi-Fi only” off in Settings › On-device AI models.');
        if (type === 'none') throw new Error('No connection — connect to Wi-Fi and try again.');
        throw new Error('Could not tell if this is Wi-Fi — connect to Wi-Fi and try again, or turn “Download on Wi-Fi only” off in Settings › On-device AI models.');
      });
    }).then(function () {
      /* Files download one at a time, in registry order. A pause or
         cancel stops the chain; the next attempt resumes at the
         first unfinished file (finished files are detected by the
         per-file stat above). */
      var completed = 0;
      var index = 0;
      function next() {
        if (index >= entry.files.length) {
          delete active[modelId];
          setStatus(modelId, { status: 'ready', downloadedBytes: entry.totalBytes, error: null });
          return { status: 'ready' };
        }
        var file = entry.files[index++];
        return downloadOneFile(file, completed).then(function (r) {
          if (r.status !== 'ready') return r;
          completed += r.downloadedBytes;
          return next();
        });
      }
      return next();
    }).catch(function (err) {
      if (active[modelId]) return fail(err);
      /* Already resolved as paused/cancelled above: pass the
         result through instead of turning it into an error. */
      if (err && err instanceof Error && /stopped early/.test(err.message)) return fail(err);
      throw err;
    });
  }
  function pauseDownload(modelId) {
    if (active[modelId]) { active[modelId].paused = true; return true; }
    return false;
  }
  function cancelDownload(modelId) {
    if (active[modelId]) { active[modelId].cancelled = true; return true; }
    /* Nothing in flight: delete any partial file so Cancel from the
       UI also works on a paused download. */
    var entry = findModel(modelId);
    var fs = fsPlugin();
    if (entry && fs && fs.deleteFile) {
      entry.files.forEach(function (f) {
        fs.deleteFile({ path: modelPath(entry, f), directory: 'DATA' }).catch(function () {});
      });
      setStatus(modelId, { status: 'not-downloaded', downloadedBytes: 0, error: null });
      return true;
    }
    return false;
  }

  function deleteModel(id) {
    var entry = findModel(id);
    if (!entry) return Promise.reject(new Error('Unknown model: ' + id));
    var fs = fsPlugin();
    if (!fs || !fs.deleteFile) return Promise.reject(new Error('Model downloads need the installed app.'));
    /* Unload the plugin that owns this model kind — deleting a
       translate/whisper model used to unload only the LLM plugin,
       leaving its ORT sessions in memory. */
    var plugin = entry.kind === 'whisper' ? whisperPlugin() : entry.kind === 'translate' ? translatePlugin() : llmPlugin();
    var unload = (plugin && plugin.unloadModel) ? plugin.unloadModel().catch(function () {}) : Promise.resolve();
    var removals = entry.files.map(function (f) {
      return fs.deleteFile({ path: modelPath(entry, f), directory: 'DATA' }).catch(function () {});
    });
    return Promise.all([unload].concat(removals)).then(function () {
      setStatus(id, { status: 'not-downloaded', downloadedBytes: 0, error: null });
      return { deleted: true };
    });
  }

  function getModelPath(id) {
    /* First file's URI — what the single-file LLM plugin needs. */
    var entry = findModel(id);
    if (!entry) return Promise.reject(new Error('Unknown model: ' + id));
    var fs = fsPlugin();
    if (!fs || !fs.getUri) return Promise.reject(new Error('Model downloads need the installed app.'));
    return fs.getUri({ path: modelPath(entry, entry.files[0]), directory: 'DATA' }).then(function (r) {
      return (r && r.uri) || '';
    });
  }

  function getModelPaths(id) {
    /* Every file's URI, in registry order — what multi-file
       consumers (translation) need. */
    var entry = findModel(id);
    if (!entry) return Promise.reject(new Error('Unknown model: ' + id));
    var fs = fsPlugin();
    if (!fs || !fs.getUri) return Promise.reject(new Error('Model downloads need the installed app.'));
    var jobs = entry.files.map(function (f) {
      return fs.getUri({ path: modelPath(entry, f), directory: 'DATA' }).then(function (r) {
        return (r && r.uri) || '';
      });
    });
    return Promise.all(jobs);
  }

  function ensureModel(modelId, onProgress) {
    var status = getModelStatus(modelId);
    if (status.status === 'ready') return Promise.resolve({ ready: true });
    return download(modelId, onProgress).then(function (r) {
      return { ready: r.status === 'ready', status: r.status };
    });
  }

  if (typeof window !== 'undefined') {
    window.KsriModels = {
      MODELS: MODELS,
      registerModel: registerModel,
      download: download,
      pauseDownload: pauseDownload,
      cancelDownload: cancelDownload,
      deleteModel: deleteModel,
      getModelStatus: getModelStatus,
      checkDevice: checkDevice,
      ensureModel: ensureModel,
      getModelPath: getModelPath,
      getModelPaths: getModelPaths,
      getWifiOnly: getWifiOnly,
      setWifiOnly: setWifiOnly,
      formatBytes: formatBytes
    };
  }
})();
