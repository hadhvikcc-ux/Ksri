/* Ksri — Learning record-and-compare (docs/LEARNING_RECORD_BATCH6.md).
 *
 * In course lessons (dialogue lines + story), conversations
 * (each line) and C2 Stories, tap Record, speak the line, then
 * play your voice back beside the Listen voice and compare
 * yourself. That is all it does:
 *
 * - NO scoring, NO pronunciation judgement, NO AI, NO speech
 *   recognition. The copy in the UI says self-comparison only.
 * - Recordings live ONLY on this phone, in IndexedDB
 *   ('ksri-learning-record'), one recording per line/story key —
 *   re-recording replaces the old take. They are never uploaded,
 *   never sent, and are not part of chat backup. Each recording
 *   can be deleted from its own controls.
 * - A take is capped at 60 seconds (auto-stop, stated in the
 *   UI). At the voice-note bitrate (32 kbps) that is roughly
 *   240 KB a take. If IndexedDB is unavailable on this device,
 *   takes are kept in memory for this session only and the UI
 *   says so plainly instead of pretending they are saved.
 * - Microphone permission reuses the voice-note path
 *   (window.requestMedia('audio') + showMediaDenied guidance);
 *   a denial shows the same honest Settings guidance.
 * - Course ids and progress (ksri_learning_progress) are never
 *   touched: recording keys are separate strings.
 *
 * Rendering is synchronous from an in-memory cache (the Learning
 * screen re-renders whole on every tap): the cache loads once
 * from IndexedDB, then re-renders the hub once if it is open.
 *
 * Load order: before app.js. App globals (esc/ic/toast/
 * requestMedia/renderLearningHub/stopLearningSpeech/…) are read
 * at call time via window.*.
 *
 * Browser:  window.KsriLearningRecord (+ window.learningRecord…)
 * Node:     const LR = require('./learning-record.js')  (pure)
 */
(function (global) {
  'use strict';

  var DB_NAME = 'ksri-learning-record';
  var STORE = 'recordings';
  var MAX_SECS = 60;
  var MIN_MS = 400; /* shorter than this is a mis-tap, discarded */

  var COPY = {
    note: 'Record yourself and compare with the Listen voice. ' +
      'Self-comparison only — Ksri does not score or judge ' +
      'your pronunciation. Recordings stay on this phone and ' +
      'are never uploaded.',
    cap: 'Up to ' + MAX_SECS + ' seconds a take.',
    memoryOnly: 'This device could not open on-phone storage ' +
      'for recordings, so takes are kept only until Ksri ' +
      'closes.',
    deniedTitle: 'Microphone permission needed'
  };

  /* ---------------- app-global accessors (call time) ---------------- */
  function esc(s) {
    if (typeof global.esc === 'function') return global.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function ic(name) {
    if (typeof global.ic === 'function') return global.ic(name);
    return '';
  }
  function toast(msg) { if (typeof global.toast === 'function') global.toast(msg); }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }
  function rerender() {
    if (typeof global.renderLearningHub === 'function') {
      try { global.renderLearningHub(); } catch (e) { /* screen closed */ }
    }
  }

  /* ---------------- pure helpers ---------------- */

  /* Keys are stable across app updates because they are built
     from the existing lesson/conversation/story ids, which are
     preserved. Line index is part of the key: if content ever
     reorders lines, an old take simply stays under its old key
     (deletable there) rather than attaching to a wrong line. */
  function lessonLineKey(stageId, lessonId, lineIndex) {
    return 'lesson:' + stageId + ':' + lessonId + ':line:' + lineIndex;
  }
  function lessonStoryKey(stageId, lessonId) {
    return 'lesson:' + stageId + ':' + lessonId + ':story';
  }
  function convoLineKey(convoId, lineIndex) {
    return 'convo:' + convoId + ':line:' + lineIndex;
  }
  function c2StoryKey(storyId) { return 'c2:' + storyId; }
  function validKey(key) {
    return typeof key === 'string' && key.length > 0 &&
      key.length <= 200 && /^[A-Za-z0-9:_-]+$/.test(key);
  }
  function secsLabel(secs) {
    var s = Math.max(0, Math.round(Number(secs) || 0));
    return Math.floor(s / 60) + ':' + ('0' + (s % 60)).slice(-2);
  }
  /* What the controls for one key should show. Pure so the
     states are testable without a microphone. */
  function controlsState(key, cache, rec, playingKey) {
    if (rec && rec.key === key) {
      return { mode: rec.phase === 'starting' ? 'starting' : 'recording' };
    }
    var has = !!(cache && cache[key]);
    if (playingKey === key) return { mode: 'playing', has: has };
    return { mode: has ? 'saved' : 'empty', has: has };
  }

  /* ---------------- storage (IndexedDB, memory fallback) ---------------- */

  var cache = {};          /* key -> { secs, at, bytes } */
  var cacheLoaded = false;
  var cacheLoading = null;
  var memoryOnly = false;
  var memoryBlobs = {};    /* key -> Blob (fallback / session) */
  var objectUrls = {};     /* key -> blob: URL for playback */

  function idb() {
    try {
      return (typeof global.indexedDB !== 'undefined' &&
        global.indexedDB) || null;
    } catch (e) { return null; }
  }
  function openDb() {
    return new Promise(function (resolve, reject) {
      var factory = idb();
      if (!factory) { reject(new Error('no indexedDB')); return; }
      var req = factory.open(DB_NAME, 1);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (!db.objectStoreNames.contains(STORE)) {
          db.createObjectStore(STORE, { keyPath: 'key' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  function idbOp(mode, run) {
    return openDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(STORE, mode);
        var store = tx.objectStore(STORE);
        var req = run(store);
        tx.oncomplete = function () {
          try { db.close(); } catch (e) { /* ignore */ }
          resolve(req && req.result);
        };
        tx.onerror = function () {
          try { db.close(); } catch (e) { /* ignore */ }
          reject(tx.error);
        };
      });
    });
  }
  function ensureCache() {
    if (cacheLoaded) return Promise.resolve(cache);
    if (cacheLoading) return cacheLoading;
    cacheLoading = idbOp('readonly', function (store) {
      return store.getAll();
    }).then(function (rows) {
      (rows || []).forEach(function (r) {
        if (r && validKey(r.key)) {
          cache[r.key] = {
            secs: r.secs || 0, at: r.at || 0,
            bytes: (r.blob && r.blob.size) || r.bytes || 0
          };
          /* Blob stays in IndexedDB until Play (loadBlob), so
             opening Learning never loads every take into memory. */
        }
      });
      cacheLoaded = true;
      rerender();
      return cache;
    }).catch(function () {
      /* No IndexedDB (or it refused): session-only takes, and
         the panel copy says so. Never pretend persistence. */
      memoryOnly = true;
      cacheLoaded = true;
      rerender();
      return cache;
    });
    return cacheLoading;
  }
  function saveRecording(key, blob, secs) {
    cache[key] = { secs: secs, at: Date.now(), bytes: blob.size || 0 };
    memoryBlobs[key] = blob;
    if (objectUrls[key]) {
      try { URL.revokeObjectURL(objectUrls[key]); } catch (e) { /* ignore */ }
      delete objectUrls[key];
    }
    if (memoryOnly || !idb()) {
      memoryOnly = true;
      return Promise.resolve({ saved: false, memoryOnly: true });
    }
    return idbOp('readwrite', function (store) {
      return store.put({
        key: key, blob: blob, mime: blob.type || '',
        secs: secs, at: cache[key].at, bytes: blob.size || 0
      });
    }).then(function () { return { saved: true, memoryOnly: false }; })
      .catch(function () {
        memoryOnly = true;
        return { saved: false, memoryOnly: true };
      });
  }
  function deleteRecording(key) {
    delete cache[key];
    delete memoryBlobs[key];
    if (objectUrls[key]) {
      try { URL.revokeObjectURL(objectUrls[key]); } catch (e) { /* ignore */ }
      delete objectUrls[key];
    }
    if (playingKey === key) stopPlayback();
    if (memoryOnly || !idb()) return Promise.resolve(true);
    return idbOp('readwrite', function (store) {
      return store.delete(key);
    }).then(function () { return true; })
      .catch(function () { return false; });
  }
  function loadBlob(key) {
    if (memoryBlobs[key]) return Promise.resolve(memoryBlobs[key]);
    if (memoryOnly || !idb()) return Promise.resolve(null);
    return idbOp('readonly', function (store) {
      return store.get(key);
    }).then(function (row) {
      if (row && row.blob) memoryBlobs[key] = row.blob;
      return memoryBlobs[key] || null;
    }).catch(function () { return null; });
  }
  function recordingUrl(key) {
    if (objectUrls[key]) return objectUrls[key];
    var blob = memoryBlobs[key];
    if (!blob || typeof URL === 'undefined' || !URL.createObjectURL) {
      return null;
    }
    objectUrls[key] = URL.createObjectURL(blob);
    return objectUrls[key];
  }

  /* ---------------- recording ---------------- */

  var rec = null; /* { key, phase, stream, recorder, chunks, startedAt, timer } */
  var playingKey = null;
  var player = null; /* shared <audio> so one take plays at a time */

  function stopTracks(stream) {
    if (!stream || !stream.getTracks) return;
    stream.getTracks().forEach(function (t) {
      try { t.stop(); } catch (e) { /* ignore */ }
    });
  }
  function requestMic() {
    if (typeof global.requestMedia === 'function') {
      return global.requestMedia('audio');
    }
    var md = global.navigator && global.navigator.mediaDevices;
    if (!md || !md.getUserMedia) {
      return Promise.reject(new Error(
        'Microphone is not available here — use the installed app.'));
    }
    return md.getUserMedia({ audio: true });
  }
  function showDenied(err) {
    var msg = (err && err.message) || 'Microphone unavailable.';
    if (typeof global.showMediaDenied === 'function') {
      global.showMediaDenied('audio', msg);
    } else if (typeof global.openModal === 'function') {
      global.openModal('<h3>' + ic('mic') + ' ' + COPY.deniedTitle +
        '</h3><p>' + esc(msg) + '</p>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="closeModal()">OK</button>');
    } else toastError(msg);
  }

  function startRecording(key) {
    if (!validKey(key)) return Promise.resolve(false);
    if (rec) {
      if (rec.key === key) return stopRecording();
      toast('Finish the current recording first.');
      return Promise.resolve(false);
    }
    if (typeof global.MediaRecorder === 'undefined') {
      toastError('Recording is not available on this device — ' +
        'use the installed app.');
      return Promise.resolve(false);
    }
    stopPlayback();
    if (typeof global.stopLearningSpeech === 'function') {
      try { global.stopLearningSpeech(); } catch (e) { /* ignore */ }
    }
    rec = { key: key, phase: 'starting', stream: null,
      recorder: null, chunks: [], startedAt: 0, timer: null,
      cancelled: false };
    rerender();
    return requestMic().then(function (stream) {
      if (!rec || rec.key !== key || rec.cancelled) {
        stopTracks(stream);
        return false;
      }
      rec.stream = stream;
      rec.phase = 'recording';
      var recorder;
      try {
        recorder = new global.MediaRecorder(stream,
          { audioBitsPerSecond: 32000 });
      } catch (e) {
        recorder = new global.MediaRecorder(stream);
      }
      rec.recorder = recorder;
      /* Capture the session: finishRecording nulls `rec` before
         the recorder fires its final dataavailable + stop. */
      var session = rec;
      recorder.ondataavailable = function (e) {
        if (e.data && e.data.size) session.chunks.push(e.data);
      };
      recorder.onerror = function () {
        toastError('Recording failed on this device — ' +
          'nothing was saved.');
        finishRecording(true);
      };
      try { recorder.start(250); } catch (e) { recorder.start(); }
      rec.startedAt = Date.now();
      rec.timer = setInterval(function () {
        if (!rec || rec.key !== key) return;
        var elapsed = (Date.now() - rec.startedAt) / 1000;
        var el = global.document &&
          global.document.getElementById('learn-rec-time-' + key);
        if (el) el.textContent = secsLabel(elapsed);
        if (elapsed >= MAX_SECS) {
          toast('Recording stopped at ' + MAX_SECS +
            ' seconds — the longest a take can be.');
          stopRecording();
        }
      }, 250);
      rerender();
      return true;
    }).catch(function (err) {
      if (rec && rec.key === key) rec = null;
      rerender();
      showDenied(err);
      return false;
    });
  }

  function finishRecording(discard) {
    var current = rec;
    rec = null;
    if (!current) return Promise.resolve(false);
    if (current.timer) clearInterval(current.timer);
    var secs = current.startedAt
      ? (Date.now() - current.startedAt) / 1000 : 0;
    var settle = function () {
      stopTracks(current.stream);
      if (discard || secs * 1000 < MIN_MS || !current.chunks.length) {
        if (!discard && current.startedAt) {
          toast('That was too short — tap Record and speak the line.');
        }
        rerender();
        return false;
      }
      var type = (current.recorder && current.recorder.mimeType) ||
        'audio/webm';
      var blob = new Blob(current.chunks, { type: type });
      return saveRecording(current.key, blob, Math.round(secs))
        .then(function (res) {
          toast(res.saved
            ? 'Saved on this phone — tap Play mine to compare.'
            : 'Kept for this session only — ' + COPY.memoryOnly);
          rerender();
          return true;
        });
    };
    if (current.recorder && current.recorder.state !== 'inactive') {
      return new Promise(function (resolve) {
        current.recorder.onstop = function () { resolve(settle()); };
        try { current.recorder.stop(); }
        catch (e) { resolve(settle()); }
      });
    }
    return Promise.resolve(settle());
  }
  function stopRecording() { return finishRecording(false); }
  function cancelRecording() {
    if (rec) rec.cancelled = true;
    return finishRecording(true);
  }

  /* ---------------- playback ---------------- */

  function stopPlayback() {
    if (player) {
      try { player.pause(); } catch (e) { /* ignore */ }
    }
    if (playingKey) { playingKey = null; rerender(); }
  }
  function playRecording(key) {
    if (playingKey === key) { stopPlayback(); return Promise.resolve(false); }
    if (rec) { toast('Finish the current recording first.'); return Promise.resolve(false); }
    return ensureCache().then(function () {
      return loadBlob(key);
    }).then(function () {
      var url = recordingUrl(key);
      if (!url) {
        toastError('That recording could not be played on this device.');
        return false;
      }
      if (typeof global.stopLearningSpeech === 'function') {
        try { global.stopLearningSpeech(); } catch (e) { /* ignore */ }
      }
      if (!player) {
        player = (typeof global.Audio !== 'undefined')
          ? new global.Audio() : null;
        if (!player) {
          toastError('Audio playback is not available on this device.');
          return false;
        }
        player.onended = function () { stopPlayback(); };
        player.onerror = function () {
          toastError('That recording could not be played on this device.');
          stopPlayback();
        };
      }
      player.src = url;
      playingKey = key;
      rerender();
      var played = player.play();
      if (played && typeof played.catch === 'function') {
        return played.then(function () { return true; })
          .catch(function () {
            toastError('That recording could not be played on this device.');
            stopPlayback();
            return false;
          });
      }
      return true;
    });
  }
  function deleteRecordingUi(key) {
    return deleteRecording(key).then(function () {
      toast('Recording deleted from this phone');
      rerender();
      return true;
    });
  }

  /* ---------------- rendered controls ---------------- */

  function controlsHtml(key) {
    if (!validKey(key)) return '';
    ensureCache();
    var st = controlsState(key, cache, rec, playingKey);
    var btn = 'class="btn-outline learn-rec-btn" style="margin:0"';
    var html = '<span class="learn-rec" data-rec-key="' + esc(key) + '">';
    if (st.mode === 'starting') {
      html += '<button ' + btn + ' disabled>' + ic('mic') +
        ' Starting mic…</button>';
    } else if (st.mode === 'recording') {
      html += '<button ' + btn + ' onclick="learningRecordStop()">' +
        ic('mic') + ' Stop · <span id="learn-rec-time-' + esc(key) +
        '">0:00</span></button>' +
        '<button ' + btn + ' onclick="learningRecordCancel()">' +
        'Cancel</button>';
    } else {
      html += '<button ' + btn + ' onclick="learningRecordStart(\'' +
        esc(key) + '\')">' + ic('mic') + ' ' +
        (st.has ? 'Re-record' : 'Record') + '</button>';
      if (st.has) {
        html += '<button ' + btn + ' onclick="learningRecordPlay(\'' +
          esc(key) + '\')">' + ic(st.mode === 'playing' ? 'pause' : 'play') +
          ' ' + (st.mode === 'playing' ? 'Stop mine' : 'Play mine') +
          (cache[key] && cache[key].secs
            ? ' ' + secsLabel(cache[key].secs) : '') + '</button>' +
          '<button ' + btn + ' onclick="learningRecordDelete(\'' +
          esc(key) + '\')">' + ic('trash') + ' Delete</button>';
      }
    }
    return html + '</span>';
  }
  /* Compact per-line controls (dialogue / conversation lines). */
  function lineControlsHtml(key) {
    return '<div class="learn-rec-row">' + controlsHtml(key) + '</div>';
  }
  /* Full panel for a story (lesson story / C2 story): controls
     beside the Listen button, with the honest copy once. */
  function panelHtml(key) {
    return '<div class="learn-rec-panel">' +
      '<div class="micro-label">Record &amp; compare</div>' +
      '<div class="learn-rec-row">' + controlsHtml(key) + '</div>' +
      '<p class="muted small">' + esc(COPY.note) + ' ' +
      esc(COPY.cap) +
      (memoryOnly ? ' ' + esc(COPY.memoryOnly) : '') + '</p></div>';
  }
  function noteHtml() {
    return '<p class="muted small learn-rec-note">' + esc(COPY.note) +
      ' ' + esc(COPY.cap) +
      (memoryOnly ? ' ' + esc(COPY.memoryOnly) : '') + '</p>';
  }

  var api = {
    COPY: COPY,
    MAX_SECS: MAX_SECS,
    DB_NAME: DB_NAME,
    lessonLineKey: lessonLineKey,
    lessonStoryKey: lessonStoryKey,
    convoLineKey: convoLineKey,
    c2StoryKey: c2StoryKey,
    validKey: validKey,
    secsLabel: secsLabel,
    controlsState: controlsState,
    controlsHtml: controlsHtml,
    lineControlsHtml: lineControlsHtml,
    panelHtml: panelHtml,
    noteHtml: noteHtml,
    ensureCache: ensureCache,
    startRecording: startRecording,
    stopRecording: stopRecording,
    cancelRecording: cancelRecording,
    playRecording: playRecording,
    stopPlayback: stopPlayback,
    deleteRecording: deleteRecordingUi,
    _cacheForTest: function () { return cache; },
    _setCacheForTest: function (c, memOnly) {
      cache = c || {};
      cacheLoaded = true;
      memoryOnly = !!memOnly;
    },
    _stateForTest: function () {
      return { recording: rec ? rec.key : null, playing: playingKey,
        memoryOnly: memoryOnly };
    }
  };
  global.KsriLearningRecord = api;
  global.learningRecordStart = startRecording;
  global.learningRecordStop = stopRecording;
  global.learningRecordCancel = cancelRecording;
  global.learningRecordPlay = playRecording;
  global.learningRecordDelete = deleteRecordingUi;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
