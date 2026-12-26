/* Ksri — Firebase: real accounts + real chats.
 *
 * Loaded as a plain <script> (no bundler). It dynamically imports the
 * Firebase modular SDK from the Google CDN, so it needs internet — if
 * the CDN cannot be reached, or firebase-config.js still has placeholder
 * values, KsriFirebase.ready stays false and the app shows a plain
 * connection error with a Retry button. There is no demo fallback.
 *
 * Firebase JS SDK version is pinned (see FIREBASE_SDK_VERSION) so a
 * future SDK change cannot silently break the app.
 *
 * HONEST CAVEATS (also in docs/FIREBASE.md):
 * - Sign-in is Google only. On the WEB it is a popup (signInWithPopup)
 *   and needs the page's domain on Authentication → Settings →
 *   Authorized domains. On the INSTALLED Android app (file://) popups
 *   cannot complete, so the app signs in with the native Google
 *   account picker (@capacitor-firebase/authentication) and bridges
 *   the ID token in with signInWithCredential — see
 *   signInWithGoogleCredential. That native path needs the Android
 *   app registered in the Firebase console (package com.hadhvik.ksri +
 *   the SHA-1 of the fixed debug keystore android-debug.keystore) and
 *   google-services.json copied to config/google-services.json (see
 *   docs/FIREBASE.md).
 * - Existing accounts that signed in by phone or email can no longer
 *   sign back in through the app after signing out — their data stays
 *   under their UID in Firestore. A signed-in session is unaffected.
 *
 * Firestore model:
 *   users/{uid}                  { uid, displayName, bio, avatarColor,
 *                                  avatarPhoto (small data URL, ≤200 KB),
 *                                  photoVisibility ('Everyone' | 'My contacts'
 *                                  | 'Nobody'), statusVisibility (same, plus
 *                                  'Close friends'), closeFriends ([uid],
 *                                  cap 500 — NOTE: profile docs are readable
 *                                  by any signed-in user, so this list is
 *                                  not private; see docs/STATUS_UPGRADES.md),
 *                                  phone, email, createdAt, lastSeen }
 *   chats/{chatId}               { participants: [uid, uid], type: 'dm' | 'group',
 *                                  name, createdAt, updatedAt, lastMessage,
 *                                  typing: { uid: true },
 *                                  pinned: [{ id, by, at, kind }] (max 3,
 *                                  pinned messages — docs/PINNED_MESSAGES.md) }
 *     DM chatId is deterministic: 'dm_' + sorted uids joined with '_',
 *     so two users always find the same chat.
 *   chats/{chatId}/messages/{id} { senderId, text, type, createdAt
 *                                  (serverTimestamp), status: 'sent' |
 *                                  'delivered' | 'read',
 *                                  deliveredBy: { uid: serverTimestamp },
 *                                  readBy: { uid: serverTimestamp },
 *                                  replyTo, reactions,
 *                                  edited, deleted, deletedFor: [uid] }
 *                                  (deliveredBy/readBy start with the
 *                                  sender; older messages may lack them)
 *   calls/{callId}               { from, to, type: 'voice'|'video',
 *                                  status: 'ringing'|'connected'|
 *                                  'declined'|'ended', offer, answer }
 *     WebRTC signalling only — the media is peer-to-peer, never
 *     stored. calls/{callId}/candidates/{id} carries ICE candidates.
 *   liveLocations/{chatId}_{uid} { chatId, userId, lat, lng,
 *                                  accuracy, updatedAt
 *                                  (serverTimestamp),
 *                                  expiresAt (client ms epoch) }
 *     One doc per (chat + user) while that user shares live
 *     location; deleted on Stop / expiry / logout.
 *   statuses/{statusId}          { userId, text, dataUrl (small inline
 *                                  photo ≤200 KB, never Storage; null for
 *                                  text statuses), statusKind ('photo' |
 *                                  'text'), bg, font (allowlisted style ids
 *                                  for text statuses, else null),
 *                                  visibility ('Everyone' | 'My contacts' |
 *                                  'Close friends' | 'Nobody'), visibleTo
 *                                  ([uid] snapshot as of posting),
 *                                  createdAt (serverTimestamp),
 *                                  expiresAt (createdAt + 24h) }
 *     One doc per status; a live listener shows other phones' fresh
 *     statuses without reopening. Visibility is denormalised onto
 *     the doc at posting and enforced in the rules.
 *   statuses/{statusId}/views/{viewerUid}
 *                                { uid, name, at (serverTimestamp) }
 *     One doc per recorded viewer (read receipts on only). Only the
 *     status owner can read the list; see docs/STATUS_UPGRADES.md.
 *   callLinks/{token}            { ownerUid, ownerName, groupChatId,
 *                                  groupName, type: 'voice'|'video',
 *                                  expiresAt (Timestamp|null), revoked,
 *                                  activeGroupCallId, createdAt, updatedAt }
 *     Shareable call link (docs/CALL_LINKS.md). The token IS the doc
 *     id (128-bit random); a signed-in holder joins the mesh call in
 *     activeGroupCallId, or starts it. groupCalls docs started from
 *     a link carry callLinkId = token and may start with the host
 *     alone (participants size 1) — joiners self-add under the rules.
 */
'use strict';

var FIREBASE_SDK_VERSION = '13.4.0';
var FIREBASE_CDN = 'https://www.gstatic.com/firebasejs/' + FIREBASE_SDK_VERSION + '/';

window.KsriFirebase = (function () {
  var F = {
    ready: false,
    configured: !!(window.KSRI_FIREBASE_CONFIGURED),
    user: null,          /* Firebase Auth user (or null) */
    error: null,
    _app: null, _auth: null, _db: null, _fns: null,
    _storage: null,      /* Firebase Storage (or null when unavailable) */
    _storagePromise: null, /* resolves once the storage SDK has loaded */
    storageReady: false,
    _unsubs: [],         /* active onSnapshot unsubscribers */
    _listeners: [],
    _writeTimeoutMs: 0,  /* test-only override; 0 = 15s default */
    _readTimeoutMs: 0    /* test-only override; 0 = 15s default */
  };

  function dispatchReady() {
    window.__ksriFirebaseSettled = true;
    try {
      window.dispatchEvent(new CustomEvent('ksri-firebase-ready', {
        detail: { ready: F.ready, configured: F.configured, error: F.error ? String(F.error) : null }
      }));
    } catch (e) { /* very old WebView without CustomEvent detail — ignore */ }
  }
  function dispatchAuth() {
    try {
      window.dispatchEvent(new CustomEvent('ksri-firebase-auth', {
        detail: { uid: F.user ? F.user.uid : null }
      }));
    } catch (e) { /* ignore */ }
  }

  /* ---------- init ---------- */
  F.init = function () {
    if (!F.configured) { F.ready = false; dispatchReady(); return Promise.resolve(false); }
    return Promise.all([
      import(FIREBASE_CDN + 'firebase-app.js'),
      import(FIREBASE_CDN + 'firebase-auth.js'),
      import(FIREBASE_CDN + 'firebase-firestore.js')
    ]).then(function (mods) {
      var appMod = mods[0], authMod = mods[1], fsMod = mods[2];
      F._fns = { app: appMod, auth: authMod, fs: fsMod };
      F._app = appMod.initializeApp(window.KSRI_FIREBASE_CONFIG);
      F._auth = authMod.getAuth(F._app);
      /* Stay signed in until the user signs out: persist the session
         in local storage explicitly. (The SDK default is local
         persistence, but on a Capacitor WebView / file:// origin it
         must not be left to chance — a session that silently failed
         to restore looked like an "auto log-off".) Best effort: a
         failure here must not block init. */
      try {
        if (authMod.setPersistence && authMod.browserLocalPersistence) {
          authMod.setPersistence(F._auth, authMod.browserLocalPersistence).catch(function () { /* best effort */ });
        }
      } catch (e) { /* best effort */ }
      /* Offline persistence: chats keep working offline and sync later. */
      try {
        F._db = fsMod.initializeFirestore(F._app, {
          localCache: fsMod.persistentLocalCache({
            tabManager: fsMod.persistentSingleTabManager({})
          })
        });
      } catch (e) {
        F._db = fsMod.getFirestore(F._app); /* persistence unavailable — still works online */
      }
      /* File attachments use Firebase Storage — loaded separately and
         NON-BLOCKING: if the storage SDK cannot load, auth + Firestore
         must still work, and uploads fail later with one plain sentence
         ("file storage is not set up yet") instead of breaking sign-in.
         F._storagePromise always resolves, so uploadChatFile can wait
         for it without ever hanging. */
      F._storagePromise = import(FIREBASE_CDN + 'firebase-storage.js').then(function (stMod) {
        F._fns.storage = stMod;
        try { F._storage = stMod.getStorage(F._app); F.storageReady = true; } catch (e) { /* storage unavailable */ }
      }).catch(function () { /* storage unavailable — uploads fail plainly */ });
      authMod.onAuthStateChanged(F._auth, function (u) {
        F.user = u || null;
        if (u) F.updateLastSeen();
        dispatchAuth();
      });
      F.ready = true;
      dispatchReady();
      return true;
    }).catch(function (err) {
      /* CDN unreachable / SDK failed to load: not ready — the app shows a connection error. */
      F.ready = false;
      F.error = err && err.message ? err.message : String(err);
      dispatchReady();
      return false;
    });
  };

  /* ---------- auth ---------- */
  function friendlyAuthError(err) {
    var code = (err && err.code) || '';
    var map = {
      'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
      'auth/network-request-failed': 'No internet connection. Check your connection and try again.',
      /* Google sign-in (popup on web, native account picker on Android). */
      'auth/popup-closed-by-user': 'Google sign-in was closed before it finished. Try again.',
      'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this page and try again.',
      'auth/cancelled-popup-request': 'Google sign-in was cancelled. Try again.',
      'auth/unauthorized-domain': 'This web address is not allowed for Google sign-in yet. Add it in Firebase console → Authentication → Settings → Authorized domains.',
      'auth/operation-not-supported-in-this-environment': 'Google sign-in cannot open a pop-up here — use the installed app instead.',
      'auth/account-exists-with-different-credential': 'That Google account is already registered with a different sign-in method. Sign in with that method first.',
      'auth/credential-already-in-use': 'That Google account is already linked to another Ksri account.'
    };
    if (map[code]) return map[code];
    return friendlyAuthFallback(err, code);    return friendlyAuthFallback(err, code);
  }
  /* Fallback for error codes with no specific sentence: NEVER surface
     a raw SDK message. SDK messages read like
     "Firebase: Error (auth/invalid-credential)." — technical jargon
     that renders as "something message unreadable" on the phone.
     Strip the wrapper; unknown auth codes get one plain sentence
     PLUS the raw code in parentheses, so a failed sign-in names its
     own cause instead of hiding it. Anything else is trimmed to one
     short line. */
  function friendlyAuthFallback(err, code) {
    var msg = '';
    if (typeof err === 'string') msg = err;
    else if (err && err.message) msg = String(err.message);
    msg = msg.replace(/^Firebase:\s*Error\s*\([^)]*\)\.?\s*/i, '').trim();
    if (code && code.indexOf('auth/') === 0) return 'Sign-in failed. Check your details and try again. (' + code + ')';
    if (!msg || msg === '[object Object]') return 'Sign-in failed. Please try again.';
    if (msg.length > 140) msg = msg.slice(0, 137) + '…';
    return msg;
  }
  F.friendlyAuthError = friendlyAuthError;

  /* Every adapter method below must REJECT (never throw synchronously)
     when Firebase has not initialised yet. F._fns is null until init()
     finishes, and a sync TypeError escapes the callers' .catch handlers
     (which only see rejected promises) — so the button that called it
     looks dead with no error shown. */
  function notInitialised() {
    return Promise.reject(new Error('Firebase is not ready yet — check your connection and try again.'));
  }
  /* Race a promise against a timeout so a stalled Auth call cannot
     freeze sign-in forever (same pattern as getUserProfile's 10s
     timeout below). F._authTimeoutMs is test-only; default is 15s. */
  function withTimeout(promise, message) {
    var ms = F._authTimeoutMs || 15000;
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        reject(new Error(message));
      }, ms);
      promise.then(function (v) {
        if (done) return; done = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (done) return; done = true; clearTimeout(timer); reject(e);
      });
    });
  }

  /* ============================================================
     CONNECTION RESILIENCE (docs/CONNECTION_RESILIENCE.md)
     One systematised pattern for every Firestore write, read and
     listener, generalising the point fixes that came first
     (username claim, channel create/post/delete, call listeners):

     - Every awaited write/read races a 15s timeout. A Firestore
       promise only settles on server ack, so on a wedged
       connection a bare await hangs silently forever (the
       2026-12-19 username / channel / call reports). A write
       timeout rejects as ksri/unconfirmed — truthful, because
       the queued mutation may still land when connectivity
       returns; it never claims "nothing was sent".
     - One retry on transport failures only (unavailable /
       aborted / deadline-exceeded). Permission, quota and auth
       answers are final and surface at once.
     - Creates use client-generated ids (setDoc, never addDoc),
       and the retry first checks whether the doc already landed
       as mine, so a retry can never duplicate a message, group,
       status, transfer or candidate — and never rewrites a
       landed doc into a rules-denied update.
     - Listeners re-attach instead of dying: an early
       permission-denied (the listen raced its own doc's
       creation, so resource.data was still null server-side)
       retries inside a 30s window, and a terminal transport
       error re-attaches with backoff a bounded number of times.
       A denial AFTER a good snapshot is a real access change
       and surfaces immediately.
     - Connection health is tracked from real evidence only:
       navigator.onLine, snapshot metadata (fromCache /
       hasPendingWrites), write acks and transport failures.
       Firestore has no public "connected" flag, so the state is
       derived, never invented: offline (device says so),
       reconnecting (a listener is re-attaching, a write timed
       out, or a manual reconnect is running), connected (a
       server snapshot or write ack landed and nothing since
       contradicted it), unknown (no evidence yet).
     ============================================================ */
  var conn = {
    pending: 0,            /* logical writes issued, not yet acked */
    snapshotPending: {},   /* listenerKey -> seenAt (hasPendingWrites) */
    lastServerAt: 0,       /* last non-cache snapshot / server read */
    lastAckAt: 0,          /* last write ack */
    lastProblemAt: 0,      /* last transport failure / timeout */
    lastErrorCode: '',
    reconnecting: false,   /* manual reconnect in flight */
    listenerRetries: 0,    /* listeners currently re-attaching */
    listeners: [],         /* onConnectionChange callbacks */
    reconnectPromise: null,
    expiryTimer: null,     /* re-emit when a problem/pending expires */
    probeTimer: null,      /* auto-probe after a transport problem */
    probeAttempts: 0,      /* auto-probes this problem episode */
    problemSince: 0,       /* first problem of this episode (cap) */
    listenerRetrySince: 0, /* when listenerRetries went 0 -> 1 */
    autoResetAt: 0,        /* last automatic network reset */
    lastRejected: null     /* {what, code, at} server-refused write */
  };
  /* How long one transport problem (or one hasPendingWrites
     snapshot) may keep the banner up without fresh evidence.
     Firestore does not deliver metadata-only snapshot changes
     (includeMetadataChanges defaults off), so a write can ack
     without any listener ever reporting hasPendingWrites=false,
     and a healthy connection with no data changes produces no
     new server snapshot to clear an old problem. Without expiry
     both stuck forever (2026-12-23 screenshot: "Reconnecting…
     — 1 change waiting" on a working connection). Expiry does
     not claim the write synced: tracked writes still count
     until they settle, and the next real failure re-raises the
     banner immediately. */
  function connProblemFreshMs() {
    return F._connProblemFreshMs || 45000;
  }
  /* Hard cap on one banner episode (2026-12-26 recurrence: the
     banner was back on a working connection despite the 45s
     expiry). Background re-dating — auto-probe failures, listener
     re-attach loops, presence heartbeat timeouts — kept moving
     lastProblemAt forward, so "fresh" never lapsed. Now only a
     user-action failure may start/restart an episode, background
     failures never extend it, and no episode keeps the banner up
     past this cap whatever re-dates it. After the cap the state
     falls back to the last proved one and the queued-write count
     is shown separately; a genuinely new user failure re-raises. */
  function connProblemCapMs() {
    return F._connProblemCapMs || connProblemFreshMs() * 2;
  }
  function connEvidenceAt() {
    return Math.max(conn.lastServerAt, conn.lastAckAt);
  }
  function pruneSnapshotPending(now) {
    var freshMs = connProblemFreshMs();
    Object.keys(conn.snapshotPending).forEach(function (key) {
      if (now - conn.snapshotPending[key] >= freshMs) {
        delete conn.snapshotPending[key];
      }
    });
  }
  /* Banner must clear itself at expiry even if nothing else
     happens — schedule one re-emit for the earliest expiry. */
  function scheduleConnExpiry() {
    if (conn.expiryTimer) {
      clearTimeout(conn.expiryTimer);
      conn.expiryTimer = null;
    }
    var now = Date.now(), freshMs = connProblemFreshMs(), due = 0;
    if (conn.lastProblemAt > connEvidenceAt()) {
      due = conn.lastProblemAt + freshMs;
      if (conn.problemSince) {
        due = Math.min(due, conn.problemSince + connProblemCapMs());
      }
    }
    if (conn.listenerRetries > 0 && conn.listenerRetrySince) {
      var retryDue = conn.listenerRetrySince + freshMs;
      if (!due || retryDue < due) due = retryDue;
    }
    Object.keys(conn.snapshotPending).forEach(function (key) {
      var at = conn.snapshotPending[key] + freshMs;
      if (!due || at < due) due = at;
    });
    if (!due) return;
    conn.expiryTimer = setTimeout(function () {
      conn.expiryTimer = null;
      pruneSnapshotPending(Date.now());
      /* Episode over: the next problem gets fresh probes instead
         of inheriting an exhausted attempt count forever. */
      if (conn.problemSince &&
          Date.now() - conn.problemSince >= connProblemCapMs()) {
        conn.problemSince = 0;
        conn.probeAttempts = 0;
      }
      emitConnection();
      scheduleConnExpiry();
    }, Math.max(0, due - now) + 25);
    if (conn.expiryTimer && conn.expiryTimer.unref) {
      conn.expiryTimer.unref();
    }
  }
  function connOnline() {
    try {
      return !(window.navigator && window.navigator.onLine === false);
    } catch (e) { return true; }
  }
  function connPendingCount() {
    pruneSnapshotPending(Date.now());
    var snap = Object.keys(conn.snapshotPending).length;
    /* hasPendingWrites is a boolean per snapshot, not a count, so
       it can only floor the tracked logical-write count at 1
       (e.g. a mutation queued by a previous session) — and only
       while that snapshot is fresh (see expiry note above). */
    return Math.max(conn.pending, snap ? 1 : 0);
  }
  function connState() {
    var pending = connPendingCount();
    var state;
    var evidenceAt = connEvidenceAt();
    /* A problem only means "reconnecting" while it is fresh.
       Server evidence after it clears it outright; with no new
       evidence either way it expires instead of sticking, and
       the state falls back to the last proved one (connected
       if the server ever answered this session, else unknown).
       A still-pending write keeps counting separately — it does
       not by itself mean Ksri cannot reach its server. */
    var nowMs = Date.now();
    var problemFresh = conn.lastProblemAt > evidenceAt &&
      nowMs - conn.lastProblemAt < connProblemFreshMs() &&
      (!conn.problemSince ||
        nowMs - conn.problemSince < connProblemCapMs());
    /* A listener re-attach only means "reconnecting" briefly; a
       retry flag that somehow never clears must not pin the
       banner up forever (it had no expiry at all before). */
    var listenerRetrying = conn.listenerRetries > 0 &&
      (!conn.listenerRetrySince ||
        nowMs - conn.listenerRetrySince < connProblemFreshMs());
    if (!connOnline()) state = 'offline';
    else if (conn.reconnecting || listenerRetrying ||
        problemFresh) {
      state = 'reconnecting';
    } else if (evidenceAt) state = 'connected';
    else state = 'unknown';
    return {
      state: state,
      online: connOnline(),
      pendingWrites: pending,
      hasPendingWrites: pending > 0,
      lastServerAt: conn.lastServerAt || null,
      lastAckAt: conn.lastAckAt || null,
      lastErrorCode: conn.lastErrorCode || null,
      lastRejected: conn.lastRejected || null
    };
  }
  function emitConnection() {
    var s = connState();
    conn.listeners.slice().forEach(function (cb) {
      try { cb(s); } catch (e) { /* a UI listener must not break writes */ }
    });
    try {
      window.dispatchEvent(new CustomEvent('ksri-connection', { detail: s }));
    } catch (e) { /* very old WebView — callbacks above still fired */ }
    return s;
  }
  F.connectionState = function () { return connState(); };
  F.onConnectionChange = function (cb) {
    if (typeof cb !== 'function') return function () {};
    conn.listeners.push(cb);
    return function () {
      var i = conn.listeners.indexOf(cb);
      if (i !== -1) conn.listeners.splice(i, 1);
    };
  };
  function noteServerEvidence() {
    conn.lastServerAt = Date.now();
    /* The server just answered: any earlier problem is over,
       even if a queued write is still pending. */
    conn.lastProblemAt = 0;
    conn.problemSince = 0;
    conn.probeAttempts = 0;
    if (conn.probeTimer) {
      clearTimeout(conn.probeTimer);
      conn.probeTimer = null;
    }
    emitConnection();
    scheduleConnExpiry();
  }
  function noteWriteAck() {
    conn.lastAckAt = Date.now();
    conn.lastProblemAt = 0;
    conn.problemSince = 0;
    conn.lastRejected = null;
    conn.probeAttempts = 0;
    if (conn.probeTimer) {
      clearTimeout(conn.probeTimer);
      conn.probeTimer = null;
    }
    emitConnection();
    scheduleConnExpiry();
  }
  /* Bounded Firestore network reset (disableNetwork +
     enableNetwork), shared by manual Reconnect and the automatic
     wedged-connection recovery below. The mutation queue is kept,
     not discarded; a wedged disable must not block the enable,
     and a timed-out enable is retried once so the network is
     never left disabled. */
  function resetFirestoreNetwork() {
    var fs = F._fns.fs;
    function step(promise, capMs) {
      return raceTimeout(Promise.resolve(promise),
        Math.min(F._writeTimeoutMs || 15000, capMs || 6000),
        function () { return readTimeoutError('Reconnecting'); });
    }
    var chain = Promise.resolve();
    if (typeof fs.disableNetwork === 'function') {
      chain = chain.then(function () {
        return step(fs.disableNetwork(F._db)).catch(function () {});
      });
    }
    if (typeof fs.enableNetwork === 'function') {
      chain = chain.then(function () {
        return step(fs.enableNetwork(F._db)).catch(function () {
          return step(fs.enableNetwork(F._db)).catch(function () {
            return null;
          });
        });
      });
    }
    return chain;
  }
  function probeServerOnce() {
    var fs = F._fns.fs;
    var ref = fs.doc(F._db, 'users', F.user.uid);
    return raceTimeout(fs.getDocFromServer(ref),
      Math.min(F._readTimeoutMs || 15000, 8000),
      function () { return readTimeoutError('Checking connection'); });
  }
  /* Auto-recovery: after a transport problem, prove reachability
     with one server read instead of waiting for a data change
     that may never come. Bounded backoff (10s/25s/60s, three
     probes per episode, one read each); success clears the
     banner. A failed probe does NOT re-date the problem (that
     re-arming is what kept the banner up on 2026-12-26): instead
     it triggers one automatic network reset — the documented
     cure for a wedged Firestore connection, which is what a
     failing server read on a working network means — then
     re-probes. Cooldown-bounded so it cannot churn. */
  function scheduleAutoProbe() {
    if (conn.probeTimer || conn.reconnecting) return;
    if (!F._fns || !F._db || !F.user || !connOnline()) return;
    var fs = F._fns.fs;
    if (typeof fs.getDocFromServer !== 'function') return;
    if (conn.probeAttempts >= 3) return;
    var base = F._connProbeDelayMs || 10000;
    var delay = base * [1, 2.5, 6][conn.probeAttempts];
    conn.probeTimer = setTimeout(function () {
      conn.probeTimer = null;
      if (conn.reconnecting || !connOnline() ||
          !conn.lastProblemAt) return;
      conn.probeAttempts++;
      probeServerOnce().then(function () { noteServerEvidence(); },
        function (err) {
          conn.lastErrorCode = errCode(err) || conn.lastErrorCode;
          emitConnection();
          scheduleConnExpiry();
          var cooldown = F._connAutoResetCooldownMs || 180000;
          if (Date.now() - conn.autoResetAt < cooldown ||
              conn.reconnecting || !connOnline()) {
            scheduleAutoProbe();
            return;
          }
          conn.autoResetAt = Date.now();
          resetFirestoreNetwork()
            .then(function () { return probeServerOnce(); })
            .then(function () { noteServerEvidence(); },
              function (err2) {
                conn.lastErrorCode =
                  errCode(err2) || conn.lastErrorCode;
                emitConnection();
                scheduleConnExpiry();
                scheduleAutoProbe();
              });
        });
    }, delay);
    if (conn.probeTimer && conn.probeTimer.unref) {
      conn.probeTimer.unref();
    }
  }
  /* opts.userAction: a failure of something the user just did
     (send, save, load) may start/restart a banner episode.
     Background failures (listener re-attach, probe) only start
     an episode if none is running and never extend one — the
     episode cap in connState is the unconditional watchdog. */
  function noteTransportProblem(err, opts) {
    var now = Date.now();
    var userAction = !!(opts && opts.userAction);
    if (!conn.problemSince ||
        (userAction &&
          now - conn.problemSince >= connProblemCapMs())) {
      conn.problemSince = now;
      conn.probeAttempts = 0;
    }
    if (userAction || conn.lastProblemAt < conn.problemSince) {
      conn.lastProblemAt = now;
    }
    conn.lastErrorCode = errCode(err) || conn.lastErrorCode;
    emitConnection();
    scheduleConnExpiry();
    scheduleAutoProbe();
  }
  /* A write the server refused outright (permission, quota,
     invalid): Firestore drops it from the queue, so it will
     never sync and must not masquerade as "waiting" forever.
     Recorded for the Connection modal; cleared on the next ack. */
  function noteRejectedWrite(what, err) {
    conn.lastRejected = {
      what: String(what || 'A change'),
      code: errCode(err) || 'rejected',
      at: Date.now()
    };
    emitConnection();
  }
  /* Snapshot metadata is the only per-listener health signal
     Firestore exposes: fromCache=false proves a server round
     trip; hasPendingWrites says this listener's docs include
     unacked local writes. Cache snapshots alone prove nothing
     either way (the first snapshot is usually cache), so they
     never downgrade the state by themselves. */
  function noteSnapshotMetadata(snap, key) {
    var meta = snap && snap.metadata;
    if (!meta) return;
    var changed = false;
    if (meta.fromCache === false) {
      conn.lastServerAt = Date.now();
      conn.lastProblemAt = 0;
      conn.problemSince = 0;
      conn.probeAttempts = 0;
      changed = true;
    }
    if (key) {
      if (meta.hasPendingWrites) {
        /* First-seen stamp only, never refreshed: repeated
           snapshots carrying the same unacked write (presence
           heartbeat touching the profile doc every 5 minutes)
           re-armed the floor forever. The floor expires 45s
           after first seen; tracked writes still count until
           they settle, and a server snapshot reporting no
           pending writes clears it at once. */
        if (!conn.snapshotPending[key]) {
          conn.snapshotPending[key] = Date.now();
          changed = true;
        }
      } else if (conn.snapshotPending[key]) {
        delete conn.snapshotPending[key]; changed = true;
      }
    }
    if (changed) emitConnection();
    scheduleConnExpiry();
  }
  if (window.addEventListener) {
    window.addEventListener('online', function () { emitConnection(); });
    window.addEventListener('offline', function () { emitConnection(); });
  }

  function errCode(err) {
    return String((err && err.code) || '').replace(/^firestore\//, '');
  }
  function isTransportErr(err) {
    var c = errCode(err);
    return c === 'unavailable' || c === 'aborted' ||
      c === 'deadline-exceeded';
  }
  F._isTransportErr = isTransportErr;
  function unconfirmedError(what, id) {
    var e = new Error(what + ' was not confirmed yet. It is saved ' +
      'on this phone and may still go through — it will sync when ' +
      'the connection returns. (Details: ksri/unconfirmed)');
    e.code = 'ksri/unconfirmed';
    if (id) e.docId = id;
    return e;
  }
  function readTimeoutError(what) {
    var e = new Error(what + ' timed out — Ksri could not reach ' +
      'its server just now. (Details: deadline-exceeded)');
    e.code = 'deadline-exceeded';
    return e;
  }
  /* Client-generated doc id (same shape addDoc would mint), so a
     create is addressable before its ack and a retry reuses the
     SAME id instead of duplicating. */
  function newDocId(collectionRef) {
    var fs = F._fns.fs;
    try {
      var ref = fs.doc(collectionRef);
      if (ref && ref.id) return ref.id;
    } catch (e) { /* fall through to random */ }
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    var id = '';
    for (var i = 0; i < 20; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  }
  F.newDocId = newDocId;
  /* Retry pre-check for client-id creates: did the first attempt
     actually land (ack lost) as mine? Resolves true only when the
     doc exists and `mine(data)` agrees; any read failure resolves
     false and the write is re-issued under the same id. */
  function alreadyLanded(ref, mine) {
    var fs = F._fns.fs;
    return raceTimeout(fs.getDoc(ref), F._readTimeoutMs || 15000,
      function () { return readTimeoutError('Checking'); })
      .then(function (snap) {
        if (!snap || !(typeof snap.exists === 'function'
            ? snap.exists() : snap.data)) return false;
        var data = (typeof snap.data === 'function') ? snap.data() : null;
        return !mine || !!mine(data || {});
      }).catch(function () { return false; });
  }
  function raceTimeout(promise, ms, makeError) {
    return new Promise(function (resolve, reject) {
      var done = false;
      var timer = setTimeout(function () {
        if (done) return; done = true;
        reject(makeError());
      }, ms);
      Promise.resolve(promise).then(function (v) {
        if (done) return; done = true; clearTimeout(timer); resolve(v);
      }, function (e) {
        if (done) return; done = true; clearTimeout(timer); reject(e);
      });
    });
  }
  /* Timeout + pending tracking for the older username/channel
     wrappers, so their writes count toward "changes waiting"
     exactly like resilientWrite's. track=false for read
     pre-checks riding the same wrapper. */
  function trackedTimeout(promise, ms, makeError, track) {
    var finished = false, timedOut = false;
    if (track) { conn.pending++; emitConnection(); }
    function finish() {
      if (finished) return;
      finished = true;
      if (track) {
        conn.pending = Math.max(0, conn.pending - 1);
        emitConnection();
      }
    }
    var underlying = Promise.resolve(promise);
    underlying.then(function () {
      if (track) noteWriteAck();
      finish();
    }, function () {
      if (timedOut) finish();
    });
    return raceTimeout(underlying, ms, function () {
      timedOut = true;
      return makeError();
    }).then(function (v) {
      finish();
      return v;
    }, function (err) {
      var code = errCode(err);
      if (code.indexOf('unconfirmed') !== -1 || isTransportErr(err)) {
        noteTransportProblem(err, { userAction: true });
        if (code.indexOf('unconfirmed') === -1) finish();
      } else {
        if (track) noteRejectedWrite('A change', err);
        finish();
      }
      throw err;
    });
  }
  /* The systematised write. makePromise() must issue ONE write
     (idempotent: same doc id / same patch on every call).
     opts: { id, alreadyLanded: fn()->Promise<bool>,
             landedValue: value to resolve when already landed }.
     Pending tracking counts the logical write until its ack (or
     a final failure); after a timeout the entry stays counted
     until the underlying mutation actually settles, because it
     is still waiting to sync. */
  function resilientWrite(what, makePromise, opts) {
    opts = opts || {};
    var entry = { finished: false };
    /* High-frequency signalling (ICE candidates, typing,
       presence) opts out of the waiting count: "48 changes
       waiting" for one call's candidates would be noise, and
       snapshot hasPendingWrites still floors the count at 1. */
    var track = opts.trackPending !== false;
    if (track) { conn.pending++; emitConnection(); }
    function finish() {
      if (entry.finished) return;
      entry.finished = true;
      if (track) {
        conn.pending = Math.max(0, conn.pending - 1);
        emitConnection();
      }
    }
    function attempt(isRetry) {
      var pre = (isRetry && opts.alreadyLanded)
        ? Promise.resolve().then(opts.alreadyLanded)
            .catch(function () { return false; })
        : Promise.resolve(false);
      return pre.then(function (landed) {
        if (landed) {
          noteWriteAck();
          finish();
          return opts.landedValue;
        }
        var underlying;
        try {
          underlying = Promise.resolve(makePromise());
        } catch (e) {
          underlying = Promise.reject(e);
        }
        var timedOut = false;
        underlying.then(function () {
          noteWriteAck();
          finish();
        }, function () {
          /* After a timeout the caller was already told
             "unconfirmed"; the mutation settling (either way)
             is what clears the waiting count. A transport
             failure that will be retried keeps the entry open. */
          if (timedOut) finish();
        });
        return raceTimeout(underlying,
          opts.timeoutMs || F._writeTimeoutMs || 15000,
          function () {
            timedOut = true;
            return unconfirmedError(what, opts.id);
          }).then(function (v) {
          finish();
          return v;
        }, function (err) {
          /* Background best-effort writes (presence heartbeat,
             typing, receipts) never raise the banner: their
             timeout on a wedged queue re-raised "Reconnecting…"
             every 5 minutes (2026-12-26). A user-action failure
             still does, immediately. */
          var quiet = opts.quietProblem === true;
          if (!isRetry && isTransportErr(err)) {
            if (!quiet) {
              noteTransportProblem(err, { userAction: true });
            }
            return attempt(true);
          }
          if (errCode(err) === 'ksri/unconfirmed' ||
              isTransportErr(err)) {
            if (!quiet) {
              noteTransportProblem(err, { userAction: true });
            }
            /* Unconfirmed: entry stays pending until the
               underlying mutation settles (handler above). */
            if (errCode(err) !== 'ksri/unconfirmed') finish();
          } else {
            /* Server refused it outright: it leaves the queue
               and will never sync — say so, don't count it as
               waiting. Quiet background writes stay quiet. */
            if (!quiet) noteRejectedWrite(what, err);
            finish();
          }
          throw err;
        });
      });
    }
    return attempt(false);
  }
  F._resilientWrite = resilientWrite;
  /* Reads get the same timeout + one transport retry; a read
     timeout is deadline-exceeded (nothing is queued, so
     "unconfirmed" would be a lie). */
  function resilientRead(what, makePromise) {
    function attempt(isRetry) {
      var underlying;
      try {
        underlying = Promise.resolve(makePromise());
      } catch (e) {
        underlying = Promise.reject(e);
      }
      return raceTimeout(underlying, F._readTimeoutMs || 15000,
        function () { return readTimeoutError(what); })
        .then(function (v) {
          /* Only a non-cache result proves the server answered;
             an offline cache read must not claim "connected". */
          if (v && v.metadata && v.metadata.fromCache === false) {
            noteServerEvidence();
          }
          return v;
        }, function (err) {
          if (!isRetry && isTransportErr(err)) {
            noteTransportProblem(err, { userAction: true });
            return attempt(true);
          }
          if (isTransportErr(err)) {
            noteTransportProblem(err, { userAction: true });
          }
          throw err;
        });
    }
    return attempt(false);
  }
  F._resilientRead = resilientRead;
  /* Best-effort writes (presence, typing, receipts, last-seen):
     still timeout-bounded and pending-tracked, but they resolve
     quietly instead of surfacing — the next heartbeat supersedes
     them, and a toast for a typing flag would be noise. The
     waiting count and banner still tell the truth. */
  function resilientBestEffort(what, makePromise, opts) {
    var merged = {};
    Object.keys(opts || {}).forEach(function (k) {
      merged[k] = opts[k];
    });
    if (merged.quietProblem === undefined) merged.quietProblem = true;
    return resilientWrite(what, makePromise, merged).catch(function () {
      return undefined;
    });
  }
  /* Manual reconnect: reset the Firestore network connection
     (disableNetwork + enableNetwork — the documented way to
     force a fresh connection), then PROVE reachability with a
     server read of the own profile doc instead of claiming
     success. Resolves the resulting connection state either
     way; rejects only when Firebase is not initialised at all.
     Queued writes are not discarded by this — Firestore keeps
     the mutation queue across a network reset and flushes it
     when the connection returns. */
  F.reconnect = function () {
    if (!F._fns || !F._db) return notInitialised();
    if (conn.reconnectPromise) return conn.reconnectPromise;
    var fs = F._fns.fs;
    conn.reconnecting = true;
    if (conn.probeTimer) {
      clearTimeout(conn.probeTimer);
      conn.probeTimer = null;
    }
    emitConnection();
    /* Each step is short-bounded so the button can never sit on
       "Reconnecting…" for a minute: worst case the whole attempt
       settles in ~28s and the UI watchdog frees the button at
       32s regardless. */
    function step(promise, capMs) {
      return raceTimeout(Promise.resolve(promise),
        Math.min(F._writeTimeoutMs || 15000, capMs || 6000),
        function () { return readTimeoutError('Reconnecting'); });
    }
    var chain = Promise.resolve();
    if (typeof fs.disableNetwork === 'function') {
      chain = chain.then(function () {
        return step(fs.disableNetwork(F._db)).catch(function () {
          /* A wedged disable must not block the enable. */
        });
      });
    }
    if (typeof fs.enableNetwork === 'function') {
      chain = chain.then(function () {
        return step(fs.enableNetwork(F._db)).catch(function () {
          /* Never leave the network disabled because the enable
             timed out: try once more, then let the probe judge. */
          return step(fs.enableNetwork(F._db)).catch(function () {
            return null;
          });
        });
      });
    }
    chain = chain.then(function () {
      /* Server probe: one read, only on a manual tap. A missing
         profile doc still proves the server answered. */
      if (!F.user) return null;
      var ref = fs.doc(F._db, 'users', F.user.uid);
      var probe = (typeof fs.getDocFromServer === 'function')
        ? fs.getDocFromServer(ref) : fs.getDoc(ref);
      return step(probe, 8000);
    }).then(function () {
      /* Reachability is proved: the banner clears even if an
         old queued write is still pending — that count is shown
         separately, not as "trying to reach its server". */
      noteServerEvidence();
      if (typeof fs.waitForPendingWrites === 'function' &&
          connPendingCount() > 0) {
        return step(fs.waitForPendingWrites(F._db), 4000)
          .then(function () { noteWriteAck(); })
          .catch(function () { /* still waiting — state says so */ });
      }
      return null;
    }).then(function () {
      conn.reconnecting = false;
      conn.reconnectPromise = null;
      return emitConnection();
    }, function (err) {
      conn.reconnecting = false;
      conn.reconnectPromise = null;
      /* Fresh problem: banner shows, auto-probe + expiry own
         clearing it from here. */
      noteTransportProblem(err, { userAction: true });
      return emitConnection();
    });
    conn.reconnectPromise = chain;
    return chain;
  };

  /* Sign in with Google (Gmail), no password.
     WEB: a popup with the Google account picker. The Google provider
     must be enabled in the Firebase console, and the page's domain
     must be on Authentication → Settings → Authorized domains. */
  F.signInWithGoogle = function () {
    if (!F._fns) return notInitialised();
    var auth = F._fns.auth;
    var provider;
    try {
      provider = new auth.GoogleAuthProvider();
    } catch (e) { return Promise.reject(e); }
    return withTimeout(auth.signInWithPopup(F._auth, provider).then(function (cred) {
      F.user = cred.user;
      return cred.user;
    }), 'Google sign-in timed out — check your connection and try again.');
  };
  /* Bridge a NATIVE Google sign-in into the JS SDK. The installed app
     (file://) cannot do a popup/redirect, so it signs in with the
     native account picker (@capacitor-firebase/authentication) and
     hands the ID token here; GoogleAuthProvider.credential(idToken)
     signs the SAME user into the JS SDK, so the existing
     onAuthStateChanged / F.user / enterAfterSignIn flow works
     unchanged. This is the plugin's own documented pattern
     (capawesome-team/capacitor-firebase, docs/firebase-js-sdk.md). */
  F.signInWithGoogleCredential = function (idToken) {
    if (!F._fns) return notInitialised();
    if (!idToken) return Promise.reject(new Error('Google sign-in did not return an ID token.'));
    var auth = F._fns.auth;
    var credential;
    try {
      credential = auth.GoogleAuthProvider.credential(idToken);
    } catch (e) { return Promise.reject(e); }
    return withTimeout(auth.signInWithCredential(F._auth, credential).then(function (cred) {
      F.user = cred.user;
      return cred.user;
    }), 'Google sign-in timed out — check your connection and try again.');
  };

  F.signOut = function () {
    F.stopAllListeners();
    if (!F._fns) { F.user = null; return Promise.resolve(); }
    return withTimeout(F._fns.auth.signOut(F._auth),
      'Sign-out timed out — check your connection and try again.')
      .then(function () { F.user = null; });
  };

  /* ---------- users ---------- */
  F.upsertUserProfile = function (profile) {
    if (!F.user) return Promise.resolve();
    var fs = F._fns.fs;
    var data = {
      uid: F.user.uid,
      displayName: profile.displayName || profile.name || '',
      bio: profile.bio || '',
      avatarColor: profile.avatarColor || profile.color || '#25D366',
      phone: profile.phone || F.user.phoneNumber || '',
      email: profile.email || F.user.email || '',
      lastSeen: fs.serverTimestamp()
    };
    /* Profile photo (small compressed data URL, NOT Storage — the
       project is on the free Spark plan) and its visibility. Only
       include a key when the caller set it: Firestore rejects
       undefined field values, and an edit that only changes the
       name must not wipe the photo. A null avatarPhoto means the
       photo was removed. Status visibility rides the same way. */
    if (profile.avatarPhoto !== undefined) data.avatarPhoto = profile.avatarPhoto;
    if (profile.photoVisibility !== undefined) data.photoVisibility = profile.photoVisibility;
    if (profile.statusVisibility !== undefined) data.statusVisibility = profile.statusVisibility;
    /* Close-friends list rides the same way: only written when the
       caller passes it, so an ordinary profile sync (merge: true,
       key absent) can never wipe it. Sanitised to a deduped uid
       list, self excluded, cap 500 (the rules cap it too). */
    if (profile.closeFriends !== undefined) {
      data.closeFriends = sanitizeUidList(profile.closeFriends, 500, F.user.uid);
    }
    if (!data.displayName) data.displayName = data.phone || data.email || 'Ksri user';
    return resilientWrite('Saving your profile', function () {
      return fs.setDoc(fs.doc(F._db, 'users', F.user.uid), data, { merge: true });
    });
  };
  /* Deduped list of non-empty uid strings, capped, `excludeUid`
     dropped. Shared by profile closeFriends and status visibleTo. */
  function sanitizeUidList(raw, cap, excludeUid) {
    var out = [];
    (Array.isArray(raw) ? raw : []).forEach(function (u) {
      if (typeof u === 'string' && u && u !== excludeUid &&
          out.indexOf(u) === -1 && out.length < cap) out.push(u);
    });
    return out;
  }
  /* Save the close-friends list on the own profile doc. updateDoc,
     NOT upsertUserProfile/setDoc-merge: a bare { closeFriends }
     write must never CREATE an identity-less profile doc (the
     updateLastSeen lesson — an empty doc counts as "profile done"
     and setup never shows), and upsert would rewrite name/bio
     from whatever partial profile the caller holds. Resolves with
     the sanitised list actually stored; rejects when signed out
     or when no profile doc exists yet. Works under old, build-131
     and new rules (own-profile write was always allowed) — but
     note the list sits on a doc any signed-in user can read, so
     it is not private (docs/STATUS_UPGRADES.md). */
  F.setCloseFriends = function (uids) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to set close friends.'));
    var fs = F._fns.fs;
    var list = sanitizeUidList(uids, 500, F.user.uid);
    return resilientWrite('Saving close friends', function () {
      return fs.updateDoc(fs.doc(F._db, 'users', F.user.uid), { closeFriends: list });
    }).then(function () { return list; });
  };
  F.getUserProfile = function (uid) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    /* A Firestore read that never settles must not freeze sign-in
       forever: Auth can succeed (the console proves it) while this
       read stalls in a sandboxed webview, leaving the user stuck on
       the sign-in screen with no error. Time out and reject instead —
       enterAfterSignIn() already catches a failed lookup and either
       enters the app from the saved local user or shows profile
       setup, so a stalled lookup degrades instead of hanging. */
    var timeoutMs = F._profileLookupTimeoutMs || 10000;
    function attempt(isRetry) {
      return raceTimeout(fs.getDoc(fs.doc(F._db, 'users', uid)),
        timeoutMs, function () {
          var te = new Error('Profile lookup timed out');
          te.code = 'deadline-exceeded';
          return te;
        }).then(function (snap) {
          return snap.exists() ? snap.data() : null;
        }).catch(function (e) {
          /* One retry on a transport answer (not on timeout —
             sign-in must degrade promptly, as before). */
          if (!isRetry && isTransportErr(e) &&
              errCode(e) !== 'deadline-exceeded') return attempt(true);
          throw e;
        });
    }
    return attempt(false);
  };
  /* Live profile listener: a one-time getUserProfile can never show a
     rename, because the cached name is used forever after. onSnapshot
     fires immediately with the current profile and again on every
     change, so names sync automatically. Same read permission as
     getUserProfile — no rules change needed. */
  F.listenToUserProfile = function (uid, cb) {
    if (!F._fns) return function () {};
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.doc(F._db, 'users', uid);
    }, function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, cb, null);
  };
  F.updateLastSeen = function () {
    if (!F.user || !F._fns) return;
    var fs = F._fns.fs;
    /* updateDoc, NOT setDoc-merge: a lastSeen touch must never CREATE
       the profile doc. setDoc here used to mint an identity-less doc
       the moment auth reported a user — before profile setup ran —
       and that empty doc then counted as "profile done", so setup
       never showed and the name stayed generic forever. updateDoc
       fails silently when there is no doc yet; setup writes it. */
    resilientBestEffort('Updating last seen', function () {
      return fs.updateDoc(fs.doc(F._db, 'users', F.user.uid), { lastSeen: fs.serverTimestamp() });
    }, { trackPending: false }); /* no doc yet — setup writes it; failure stays silent */
  };
  /* Find a real user by exact phone (+digits) or email. */
  F.findUserByContact = function (value) {
    var fs = F._fns.fs;
    var v = String(value || '').trim();
    var field = v.indexOf('@') !== -1 ? 'email' : 'phone';
    if (field === 'email') v = v.toLowerCase();
    return resilientRead('Finding that person', function () {
      return fs.getDocs(fs.query(fs.collection(F._db, 'users'), fs.where(field, '==', v), fs.limit(5)));
    }).then(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push(d.data()); });
      return out;
    });
  };
  /* Small directory for the group picker (rules allow any signed-in
     user to read user profiles — needed to find people). */
  F.listUsers = function (limitN) {
    var fs = F._fns.fs;
    return resilientRead('Loading people', function () {
      return fs.getDocs(fs.query(fs.collection(F._db, 'users'), fs.orderBy('lastSeen', 'desc'), fs.limit(limitN || 20)));
    }).then(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push(d.data()); });
      return out;
    }).catch(function () { return []; });
  };

  /* ---------- chats ---------- */
  function dmChatId(a, b) { return 'dm_' + [a, b].sort().join('_'); }
  F.dmChatId = dmChatId;

  F.ensureDM = function (otherUid) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    var id = dmChatId(F.user.uid, otherUid);
    var ref = fs.doc(F._db, 'chats', id);
    function create() {
      return resilientWrite('Starting the chat', function () {
        return fs.setDoc(ref, {
        participants: [F.user.uid, otherUid],
        type: 'dm',
        name: '',
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
          lastMessage: '',
          typing: {}
        });
      }, { id: id,
        alreadyLanded: function () {
          return alreadyLanded(ref, function (d) {
            return Array.isArray(d.participants) &&
              d.participants.indexOf(F.user.uid) !== -1;
          });
        },
        landedValue: undefined }).then(function () { return id; });
    }
    /* The rules only let participants READ a chat, and a chat that does
       not exist yet has no participants — so getDoc() on a brand-new DM
       is denied with "Missing or insufficient permissions". That denial
       does NOT mean the chat cannot be created (the create rule only
       needs the creator in `participants`), so fall through to create.
       An existing chat reads fine and is returned untouched, so opening
       it never wipes lastMessage/typing. */
    return resilientRead('Opening the chat', function () {
      return fs.getDoc(ref);
    }).then(function (snap) {
      if (snap.exists()) return id;
      return create();
    }).catch(function (err) {
      /* Only the not-exists denial falls through to create. A
         transport failure must NOT overwrite an existing chat's
         lastMessage/typing with a fresh doc — surface it. */
      if (errCode(err) === 'permission-denied' ||
          /missing or insufficient permissions/i.test(
            String((err && err.message) || ''))) return create();
      throw err;
    });
  };
  F.createGroup = function (name, memberUids) {
    var fs = F._fns.fs;
    var participants = [F.user.uid];
    memberUids.forEach(function (u) { if (participants.indexOf(u) === -1) participants.push(u); });
    var groupId = newDocId(fs.collection(F._db, 'chats'));
    var groupRef = fs.doc(F._db, 'chats', groupId);
    var groupData = {
      participants: participants,
      type: 'group',
      name: name,
      /* `admin` is the legacy creator field older builds read;
         ownerUid + admins carry owner/co-admin roles for new
         builds. All three are kept in step on every role change. */
      admin: F.user.uid,
      ownerUid: F.user.uid,
      admins: [F.user.uid],
      description: '',
      icon: null,
      onlyAdminsCanMessage: false,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
      lastMessage: 'Group created 🎉',
      typing: {}
    };
    return resilientWrite('Creating the group', function () {
      return fs.setDoc(groupRef, groupData);
    }, { id: groupId,
      alreadyLanded: function () {
        return alreadyLanded(groupRef, function (d) {
          return d.ownerUid === F.user.uid || d.admin === F.user.uid;
        });
      },
      landedValue: undefined }).then(function () { return groupId; });
  };
  /* Group membership (real groups): add or remove one participant.
     The rules allow a CURRENT participant to change ONLY the
     participants list of a GROUP chat (see firestore.rules) — an
     outsider can never add themselves, and a 1:1 chat's list stays
     immutable. The app posts an "Added/Removed …" message after. */
  F.addGroupMember = function (chatId, uid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Adding the member', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        participants: fs.arrayUnion(uid),
        updatedAt: fs.serverTimestamp()
      });
    });
  };
  F.removeGroupMember = function (chatId, uid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var ref = fs.doc(F._db, 'chats', chatId);
    /* Also drop them from `admins` in the same write, so a removed
       co-admin keeps no role. Under the OLD rules (still live until
       the updated firestore.rules is published) a participants
       change may touch only participants+updatedAt, so the combined
       write is denied there — fall back to participants-only. The
       stale admins entry is harmless: role checks always require
       current participation too. */
    return resilientWrite('Removing the member', function () {
      return fs.updateDoc(ref, {
        participants: fs.arrayRemove(uid),
        admins: fs.arrayRemove(uid),
        updatedAt: fs.serverTimestamp()
      });
    }).catch(function (err) {
      if (!/permission/i.test(String((err && (err.code || err.message)) || ''))) throw err;
      return resilientWrite('Removing the member', function () {
        return fs.updateDoc(ref, {
          participants: fs.arrayRemove(uid),
          updatedAt: fs.serverTimestamp()
        });
      });
    });
  };
  /* Leave a group: remove only myself (same old-rules fallback as
     removeGroupMember for the admins cleanup). */
  F.leaveGroup = function (chatId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var ref = fs.doc(F._db, 'chats', chatId);
    return resilientWrite('Leaving the group', function () {
      return fs.updateDoc(ref, {
        participants: fs.arrayRemove(F.user.uid),
        admins: fs.arrayRemove(F.user.uid),
        updatedAt: fs.serverTimestamp()
      });
    }).catch(function (err) {
      if (!/permission/i.test(String((err && (err.code || err.message)) || ''))) throw err;
      return resilientWrite('Leaving the group', function () {
        return fs.updateDoc(ref, {
          participants: fs.arrayRemove(F.user.uid),
          updatedAt: fs.serverTimestamp()
        });
      });
    });
  };
  /* Group settings an admin edits (name / description / icon /
     only-admins-can-message). Whitelisted here so no caller can
     smuggle participants or role fields through this path; the
     rules enforce admin-only once published (under the old rules
     any participant could write these — the app only offers the
     controls to admins). */
  F.updateGroupSettings = function (chatId, patch) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var data = { updatedAt: fs.serverTimestamp() };
    ['name', 'description', 'icon', 'onlyAdminsCanMessage'].forEach(function (k) {
      if (patch && patch[k] !== undefined) data[k] = patch[k];
    });
    return resilientWrite('Saving group settings', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), data);
    });
  };
  /* Owner/co-admin roles. `admin` mirrors the owner for older
     builds that read it as "the group admin". Only the current
     owner may call this successfully once the new rules are live. */
  F.setGroupAdmins = function (chatId, admins, ownerUid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Saving group admins', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        admins: admins,
      ownerUid: ownerUid,
        admin: ownerUid,
        updatedAt: fs.serverTimestamp()
      });
    });
  };
  /* ---------- pinned messages (docs/PINNED_MESSAGES.md) ----------
     chats/{chatId}.pinned is a list of at most 3 entries
     { id, by, at, kind }: the message id, who pinned it, when
     (client ms), and a kind snapshot for the banner label while
     the message itself loads. No text preview is stored — the
     banner resolves the live message, so a message deleted for
     everyone shows as unavailable instead of leaking its old
     text from a snapshot. Any chat member may pin/unpin; the
     rules shape-check the list (max 3, entry keys/types, unique
     ids) and ordinary participant updates may not touch the
     field, so the shape check cannot be bypassed. Until the
     updated rules publish, the live ordinary-update branch does
     not name `pinned`, so a pin write may already succeed there
     (client-capped at 3, just not server shape-checked); if it is
     denied instead, app.js says pinning needs the updated rules
     and never fakes success. */
  var PINNED_KINDS = ['text', 'image', 'video', 'voice', 'file',
    'poll', 'groupList', 'groupEvent', 'expenseSplit',
    'live-location', 'sticker'];
  var PINNED_MAX = 3;
  function sanitizePinnedEntries(entries) {
    var out = [];
    var seen = {};
    (Array.isArray(entries) ? entries : []).forEach(function (e) {
      if (!e || out.length >= PINNED_MAX) return;
      var id = String(e.id || '').slice(0, 128);
      if (!id || seen[id]) return;
      seen[id] = true;
      out.push({
        id: id,
        by: String(e.by || '').slice(0, 128),
        at: (typeof e.at === 'number' && e.at > 0) ? Math.floor(e.at) : Date.now(),
        kind: PINNED_KINDS.indexOf(e.kind) !== -1 ? e.kind : 'text'
      });
    });
    return out;
  }
  F.sanitizePinnedEntries = sanitizePinnedEntries;
  F.PINNED_MAX = PINNED_MAX;
  /* One-shot chat doc read (fresh pinned list before a pin write,
     so two members pinning at once clobber as little as possible;
     the chat listener remains the live source). */
  F.getChatDoc = function (chatId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading the chat', function () {
      return fs.getDoc(fs.doc(F._db, 'chats', chatId));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data(); data._id = snap.id; return data;
    });
  };
  F.setPinnedMessages = function (chatId, entries) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var pinned = sanitizePinnedEntries(entries);
    return resilientWrite('Saving pinned messages', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        pinned: pinned,
        updatedAt: fs.serverTimestamp()
      });
    }).then(function () { return pinned; });
  };
  /* One message by id — resolves a pinned banner entry whose
     message is outside the loaded history window, so the banner
     can show its live text or the deleted placeholder. */
  F.getChatMessage = function (chatId, msgId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading the pinned message', function () {
      return fs.getDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data(); data._id = snap.id; return data;
    });
  };
  /* ---------- blocking (private per-user subcollection) ----------
     users/{me}/blocks/{blockedUid} — readable/writable ONLY by me
     under the new rules, so the blocked person cannot see the list
     (a field on the public profile doc would be readable by every
     signed-in user). The rules consult this doc to refuse DM
     messages, calls, transfers and group-call invites from the
     blocked person. Under the OLD rules this subcollection has no
     match and every write is denied; the app keeps a local copy
     and retries the sync, so blocking still works on-phone and
     starts enforcing server-side the moment the rules publish. */
  F.setBlockedUser = function (uid, name, blocked) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var ref = fs.doc(F._db, 'users', F.user.uid, 'blocks', uid);
    if (!blocked) {
      return resilientWrite('Unblocking', function () {
        return fs.deleteDoc(ref);
      });
    }
    return resilientWrite('Blocking', function () {
      return fs.setDoc(ref, {
        blockedUid: uid,
        name: String(name || '').slice(0, 100),
        createdAt: fs.serverTimestamp()
      });
    });
  };
  F.listenBlockedUsers = function (cb) {
    if (!F._fns || !F.user) { cb([], new Error('Sign in first.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.collection(F._db, 'users', F.user.uid, 'blocks');
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data.uid = d.id; docs.push(data); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  /* ---------- group invite links + join requests ----------
     The invite token lives in chats/{id}/private/invite, readable
     and writable only by group admins — never on the chat doc,
     which every member can read. A joiner proves the token by
     writing chats/{id}/joinRequests/{myUid} carrying it; the rules
     compare it against the private doc. Direct join (approval
     off) is then a participants self-add the rules authorise from
     that request doc; with approval on, an admin adds the person
     (or deletes the request to decline). Resetting/revoking the
     token kills old links because their request docs no longer
     match. All of this needs the updated rules; under the old
     rules these subcollections are denied and the app says so. */
  F.getGroupInvite = function (chatId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading the invite link', function () {
      return fs.getDoc(fs.doc(F._db, 'chats', chatId, 'private', 'invite'));
    }).then(function (snap) {
      return snap.exists() ? snap.data() : null;
    });
  };
  F.setGroupInvite = function (chatId, invite) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Saving the invite link', function () {
      return fs.setDoc(fs.doc(F._db, 'chats', chatId, 'private', 'invite'), {
            token: invite && invite.token ? String(invite.token) : null,
            approvalRequired: !!(invite && invite.approvalRequired),
        updatedBy: F.user.uid,
        updatedAt: fs.serverTimestamp()
          });
    });
  };
  F.requestGroupJoin = function (chatId, token, displayName) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Requesting to join', function () {
      return fs.setDoc(fs.doc(F._db, 'chats', chatId, 'joinRequests', F.user.uid), {
        uid: F.user.uid,
            token: String(token || ''),
        displayName: String(displayName || '').slice(0, 100),
        status: 'pending',
        createdAt: fs.serverTimestamp()
          });
    });
  };
  F.joinGroupWithInvite = function (chatId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Joining the group', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        participants: fs.arrayUnion(F.user.uid),
        updatedAt: fs.serverTimestamp()
      });
    });
  };
  F.listJoinRequests = function (chatId) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading join requests', function () {
      return fs.getDocs(fs.collection(F._db, 'chats', chatId, 'joinRequests'));
    }).then(function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      return docs;
    });
  };
  F.deleteJoinRequest = function (chatId, uid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Removing the join request', function () {
      return fs.deleteDoc(fs.doc(F._db, 'chats', chatId, 'joinRequests', uid));
    });
  };
  /* Online presence: the app writes online:true + a fresh lastSeen
     on a heartbeat while it is open, and online:false when it goes
     away. Readers treat "online" as true only while lastSeen is
     fresh (see isProfileOnline in app.js) — a phone swiped away
     cannot write online:false, so a stale heartbeat means gone. */
  F.setPresence = function (online) {
    if (!F.user || !F._fns) return Promise.resolve();
    var fs = F._fns.fs;
    /* updateDoc, NOT setDoc-merge — same reason as updateLastSeen:
       the heartbeat must not mint an identity-less profile doc. */
    return resilientBestEffort('Updating presence', function () {
      return fs.updateDoc(fs.doc(F._db, 'users', F.user.uid),
        { online: !!online, lastSeen: fs.serverTimestamp() });
    }, { trackPending: false }); /* no doc yet — setup writes it; failure stays silent */
  };

  /* Milliseconds for a Firestore Timestamp (or 0 when missing/pending).
     A serverTimestamp() that has not been acknowledged yet reads as null,
     so those chats sort last instead of crashing the sort. */
  function tsMillis(v) {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    if (typeof v === 'number') return v;
    return 0;
  }

  F.listenToMyChats = function (cb) {
    var fs = F._fns.fs;
    /* Single-field array-contains query ONLY — deliberately no
       orderBy('updatedAt'). array-contains + orderBy on another field
       needs a composite Firestore index, and this project has none, so
       that combination failed with "Could not load real chats"
       (failed-precondition) on the phone. Newest-first ordering is done
       client-side below instead. */
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'chats'),
        fs.where('participants', 'array-contains', F.user.uid));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      docs.sort(function (a, b) { return tsMillis(b.updatedAt) - tsMillis(a.updatedAt); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  /* ---------- message history: paging, media, search ----------
     Cursor choice (loadOlderMessages / loadMessageContext / the
     resume cursors of loadChatMedia + searchChatMessages):
     whenever the cursor carries a message id, the message document
     itself is fetched (one extra read) and its SNAPSHOT is used as
     the query cursor (endBefore/startAfter). A snapshot cursor is
     a position in the orderBy('createdAt') ordering, so Firestore
     breaks same-timestamp ties by document id internally — a page
     boundary inside a cluster of messages sharing one createdAt
     neither repeats nor skips any of them, and no composite index
     is needed (single-field orderBy only; deliberately NO
     where(type)+orderBy anywhere below, for the same reason).
     Only when the cursor document no longer exists (deleted) or
     the caller passed a bare time does this fall back to a value
     cursor endBefore/startAfter(timestamp): that excludes every
     message sharing the exact cursor timestamp, so same-timestamp
     neighbours on the far side of a deleted cursor can be skipped
     — the one unavoidable loss, and only in that fallback.
     A cursor may be { id, time }, a message doc as returned here
     ({ _id, createdAt, … }), or a Firestore snapshot. `time` may
     be epoch ms, a Date, an ISO string, or a Timestamp; the
     nextBefore cursors returned below carry { id, time: epoch ms,
     createdAt: the original Timestamp } so full sub-ms precision
     survives in memory (createdAt wins over time when both are
     present) while `time` stays a plain number for storage.
     Every doc returned carries _id plus all stored fields,
     including deliveredBy/readBy when present. */
  function clampInt(v, def, min, max) {
    var n = parseInt(v, 10);
    if (!isFinite(n)) n = def;
    if (n < min) n = min;
    if (n > max) n = max;
    return n;
  }
  function messagesCol(fs, chatId) {
    return fs.collection(F._db, 'chats', chatId, 'messages');
  }
  function snapEntries(snap) {
    var out = [];
    if (!snap) return out;
    var push = function (d) {
      var data = (d && typeof d.data === 'function') ? d.data() : null;
      data = data || {};
      data._id = d.id;
      out.push({ snap: d, data: data });
    };
    if (typeof snap.forEach === 'function') snap.forEach(push);
    else if (snap.docs) snap.docs.forEach(push);
    return out;
  }
  /* Full-precision timestamp parts { sec, nano } or null. */
  function tsParts(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') {
      if (!isFinite(v)) return null;
      var sec = Math.floor(v / 1000);
      var nano = Math.round((v - sec * 1000) * 1000000);
      if (nano >= 1000000000) { sec += 1; nano -= 1000000000; }
      return { sec: sec, nano: nano };
    }
    if (v instanceof Date) return tsParts(v.getTime());
    if (typeof v.seconds === 'number')
      return { sec: v.seconds, nano: (typeof v.nanoseconds === 'number') ? v.nanoseconds : 0 };
    if (typeof v.toMillis === 'function') return tsParts(v.toMillis());
    if (typeof v === 'string') {
      var ms = Date.parse(v);
      return isFinite(ms) ? tsParts(ms) : null;
    }
    return null;
  }
  function partsMillis(p) { return p.sec * 1000 + Math.floor(p.nano / 1000000); }
  function compareParts(a, b) {
    if (a.sec !== b.sec) return a.sec < b.sec ? -1 : 1;
    if (a.nano !== b.nano) return a.nano < b.nano ? -1 : 1;
    return 0;
  }
  /* Is message `data` strictly older (-1) / newer (1) than the
     cursor tuple (createdAt, id)? 0 = the cursor message itself,
     null = cannot tell (pending serverTimestamp). Client-side
     belt-and-braces on top of the query cursor, so a resumed page
     can never repeat the cursor message. */
  function compareToCursor(data, cur) {
    var p = tsParts(data && data.createdAt);
    if (!p || !cur || !cur.parts) return null;
    var c = compareParts(p, cur.parts);
    if (c !== 0) return c;
    var id = String((data && data._id) || '');
    var cid = String(cur.id || '');
    if (id === cid) return 0;
    return id < cid ? -1 : 1;
  }
  function cursorValue(fs, cur) {
    if (cur.raw && (typeof cur.raw.toMillis === 'function' || cur.raw instanceof Date)) return cur.raw;
    if (cur.parts && fs.Timestamp) {
      try { return new fs.Timestamp(cur.parts.sec, cur.parts.nano); } catch (e) { /* fall through */ }
      if (fs.Timestamp.fromMillis) {
        try { return fs.Timestamp.fromMillis(partsMillis(cur.parts)); } catch (e) { /* fall through */ }
      }
    }
    return new Date(cur.parts ? partsMillis(cur.parts) : 0);
  }
  function normalizeCursor(before) {
    if (!before) return null;
    var data = null;
    if (typeof before.data === 'function') {
      try { data = before.data() || {}; } catch (e) { data = {}; }
    }
    var raw;
    if (data && data.createdAt !== undefined) raw = data.createdAt;
    else if (before.createdAt !== undefined) raw = before.createdAt;
    else if (before.time !== undefined) raw = before.time;
    else if (before.timestamp !== undefined) raw = before.timestamp;
    else if (before.createdAtMs !== undefined) raw = before.createdAtMs;
    return {
      id: before.id || before._id || before.messageId || (data && data._id) || null,
      raw: raw,
      parts: tsParts(raw),
      snapshot: (data && before.id) ? before : null
    };
  }
  /* Resolve a caller cursor to { id, parts, raw, snapshot }. The
     snapshot (when the doc still exists) is what makes the cursor
     exact at same-timestamp boundaries; see the block comment. */
  function resolveCursor(fs, chatId, before) {
    var cur = normalizeCursor(before);
    if (!cur || (!cur.id && !cur.parts))
      return Promise.reject(new Error('A message cursor ({ id, time }) is needed to page from.'));
    if (cur.snapshot && cur.parts) return Promise.resolve(cur);
    if (!cur.id || typeof fs.getDoc !== 'function') return Promise.resolve(cur);
    return resilientRead('Loading messages', function () {
      return fs.getDoc(fs.doc(F._db, 'chats', chatId, 'messages', cur.id));
    }).then(function (snap) {
      var exists = snap && (typeof snap.exists === 'function' ? snap.exists() : !!snap.data);
      if (exists) {
        cur.snapshot = snap;
        var d = (typeof snap.data === 'function') ? snap.data() : null;
        if (d && d.createdAt !== null && d.createdAt !== undefined) {
          cur.raw = d.createdAt;
          cur.parts = tsParts(d.createdAt);
        }
      } else if (!cur.parts) {
        throw new Error('That message no longer exists, so there is no position to page from.');
      }
      return cur;
    }).catch(function (err) {
      if (cur.parts && !cur.snapshot) return cur; /* bare-time fallback */
      throw err;
    });
  }
  function cursorForDoc(data) {
    var p = tsParts(data && data.createdAt);
    return {
      id: (data && data._id) || null,
      time: p ? partsMillis(p) : null,
      createdAt: (data && data.createdAt !== undefined) ? data.createdAt : null
    };
  }
  function isDeletedForMe(data) {
    if (!data) return true;
    if (data.deleted === true) return true;
    return !!(F.user && Array.isArray(data.deletedFor) &&
      data.deletedFor.indexOf(F.user.uid) !== -1);
  }

  /* Live newest page. orderBy asc + limitToLast(pageSize + 1):
     the extra doc only answers hasMoreOlder and is dropped, so
     cb receives at most pageSize docs, ascending (oldest of the
     page first), plus meta { hasMoreOlder } as third argument.
     cb(docs, null, meta) on success, cb([], err, { hasMoreOlder:
     false }) on error — existing cb(docs, err) callers keep
     working unchanged. opts: { pageSize } (or { limit }, or a
     bare number); default 100, clamped 1–500. As new messages
     arrive the window slides forward; older history is fetched
     with loadOlderMessages, not by growing this listener. */
  F.listenToMessages = function (chatId, cb, opts) {
    if (!F._fns) {
      cb([], new Error('Firebase is not ready yet.'), { hasMoreOlder: false });
      return function () {};
    }
    var fs = F._fns.fs;
    var pageSize = clampInt(
      (typeof opts === 'number') ? opts : (opts && (opts.pageSize !== undefined ? opts.pageSize : opts.limit)),
      100, 1, 500);
    return listenResilient(function () {
      return fs.query(messagesCol(fs, chatId),
        fs.orderBy('createdAt', 'asc'), fs.limitToLast(pageSize + 1));
    }, function (snap) {
      var docs = snapEntries(snap).map(function (e) { return e.data; });
      var hasMoreOlder = docs.length > pageSize;
      if (hasMoreOlder) docs = docs.slice(docs.length - pageSize);
      cb(docs, null, { hasMoreOlder: hasMoreOlder });
    }, function (docs, err) {
      cb(docs || [], err, { hasMoreOlder: false });
    }, []);
  };

  /* One page strictly older than `before`, ascending. Fetches
     limit + 1 so hasMoreOlder is exact, then drops the oldest
     probe doc. No duplicates: the cursor message itself is
     excluded by the query and again client-side. */
  F.loadOlderMessages = function (chatId, before, limit) {
    if (!F._fns) return notInitialised();
    if (!chatId) return Promise.reject(new Error('Which chat?'));
    var fs = F._fns.fs;
    var pageLimit = clampInt(limit, 100, 1, 500);
    return resolveCursor(fs, chatId, before).then(function (cur) {
      var q = fs.query(messagesCol(fs, chatId),
        fs.orderBy('createdAt', 'asc'),
        cur.snapshot ? fs.endBefore(cur.snapshot) : fs.endBefore(cursorValue(fs, cur)),
        fs.limitToLast(pageLimit + 1));
      return resilientRead('Loading older messages', function () {
        return fs.getDocs(q);
      }).then(function (snap) {
        var seen = {};
        var docs = [];
        snapEntries(snap).forEach(function (e) {
          if (seen[e.data._id]) return;
          if (compareToCursor(e.data, cur) !== -1) return;
          seen[e.data._id] = true;
          docs.push(e.data);
        });
        var hasMoreOlder = docs.length > pageLimit;
        if (hasMoreOlder) docs = docs.slice(docs.length - pageLimit);
        return { docs: docs, hasMoreOlder: hasMoreOlder };
      });
    });
  };

  /* The target message with up to beforeCount older and
     afterCount newer neighbours, ascending, target included.
     hasMoreOlder/hasMoreNewer are exact (one probe doc each
     side, even when a count is 0). found:false (docs empty)
     when the message does not exist. A target whose
     serverTimestamp is still pending has no position in the
     ordering yet, so it is returned alone. */
  F.loadMessageContext = function (chatId, messageId, beforeCount, afterCount) {
    if (!F._fns) return notInitialised();
    if (!chatId || !messageId) return Promise.reject(new Error('Which message?'));
    var fs = F._fns.fs;
    var nBefore = clampInt(beforeCount, 40, 0, 200);
    var nAfter = clampInt(afterCount, 40, 0, 200);
    return resilientRead('Opening that message', function () {
      return fs.getDoc(fs.doc(F._db, 'chats', chatId, 'messages', messageId));
    }).then(function (snap) {
      var exists = snap && (typeof snap.exists === 'function' ? snap.exists() : !!snap.data);
      if (!exists) return { docs: [], found: false, hasMoreOlder: false, hasMoreNewer: false };
      var target = snapEntries({ forEach: function (fn) { fn(snap); } })[0].data;
      if (target.createdAt === null || target.createdAt === undefined)
        return { docs: [target], found: true, hasMoreOlder: false, hasMoreNewer: false };
      var cur = { id: messageId, parts: tsParts(target.createdAt), raw: target.createdAt, snapshot: snap };
      var olderQ = fs.query(messagesCol(fs, chatId),
        fs.orderBy('createdAt', 'asc'), fs.endBefore(snap), fs.limitToLast(nBefore + 1));
      var newerQ = fs.query(messagesCol(fs, chatId),
        fs.orderBy('createdAt', 'asc'), fs.startAfter(snap), fs.limit(nAfter + 1));
      return Promise.all([
        resilientRead('Opening that message', function () { return fs.getDocs(olderQ); }),
        resilientRead('Opening that message', function () { return fs.getDocs(newerQ); })
      ]).then(function (snaps) {
        var seen = {};
        seen[target._id] = true;
        var older = [];
        snapEntries(snaps[0]).forEach(function (e) {
          if (seen[e.data._id] || compareToCursor(e.data, cur) !== -1) return;
          seen[e.data._id] = true;
          older.push(e.data);
        });
        var newer = [];
        snapEntries(snaps[1]).forEach(function (e) {
          if (seen[e.data._id] || compareToCursor(e.data, cur) !== 1) return;
          seen[e.data._id] = true;
          newer.push(e.data);
        });
        var hasMoreOlder = older.length > nBefore;
        if (hasMoreOlder) older = older.slice(older.length - nBefore);
        var hasMoreNewer = newer.length > nAfter;
        if (hasMoreNewer) newer = newer.slice(0, nAfter);
        return {
          docs: older.concat([target], newer),
          found: true,
          hasMoreOlder: hasMoreOlder,
          hasMoreNewer: hasMoreNewer
        };
      });
    });
  };

  /* Shared bounded newest-first scan behind loadChatMedia and
     searchChatMessages. Pages orderBy('createdAt','desc') in
     batches of at most 100 (snapshot cursor between batches, so
     same-timestamp ties are exact), collecting predicate matches
     until `want` are found or `scanLimit` messages have been
     examined — never an unbounded walk, and no where+orderBy
     composite index. Docs come back DESCENDING (newest first).
     scanned counts messages actually examined; hasMore means a
     resume cursor is worthwhile (unexamined messages remain, or
     the last batch was full so more may exist — a resumed call
     can legitimately return empty with hasMore:false when the
     scan stopped exactly at the end of the chat). nextBefore
     resumes strictly after the last returned doc (or after the
     last scanned doc when the scan budget ran out first), so
     resuming never repeats or skips a match. Quota: each batch
     reads up to 100 docs even if the wanted match is early in
     it, and a resumed call re-reads the unexamined tail of that
     batch — bounded, but not free on the Spark read quota. */
  function scanNewest(chatId, before, want, scanLimit, predicate) {
    var fs = F._fns.fs;
    var matched = [];
    var seen = {};
    var scanned = 0;
    var startPromise = before ? resolveCursor(fs, chatId, before) : Promise.resolve(null);
    return startPromise.then(function (startCur) {
      var batchCursorSnap = null;
      function nextBatch() {
        var batchSize = Math.min(100, scanLimit - scanned);
        var constraints = [fs.orderBy('createdAt', 'desc')];
        if (batchCursorSnap) constraints.push(fs.startAfter(batchCursorSnap));
        else if (startCur)
          constraints.push(fs.startAfter(startCur.snapshot || cursorValue(fs, startCur)));
        constraints.push(fs.limit(batchSize));
        var q = fs.query.apply(null, [messagesCol(fs, chatId)].concat(constraints));
        return resilientRead('Searching messages', function () {
          return fs.getDocs(q);
        }).then(function (snap) {
          var entries = snapEntries(snap);
          if (!entries.length)
            return { docs: matched, scanned: scanned, hasMore: false, nextBefore: null };
          for (var i = 0; i < entries.length; i++) {
            var data = entries[i].data;
            scanned++;
            var isMatch = false;
            if (!seen[data._id]) {
              seen[data._id] = true;
              /* On a resumed scan, never re-include the cursor
                 message or anything newer than it. */
              if (!startCur || compareToCursor(data, startCur) === -1)
                isMatch = !!predicate(data);
            }
            if (isMatch) matched.push(data);
            if (matched.length >= want || scanned >= scanLimit) {
              var hasMore = (i < entries.length - 1) || (entries.length === batchSize);
              return {
                docs: matched,
                scanned: scanned,
                hasMore: hasMore,
                nextBefore: hasMore ? cursorForDoc(data) : null
              };
            }
          }
          if (entries.length < batchSize)
            return { docs: matched, scanned: scanned, hasMore: false, nextBefore: null };
          batchCursorSnap = entries[entries.length - 1].snap;
          return nextBatch();
        });
      }
      return nextBatch();
    });
  }

  /* Chat media gallery page, newest first (descending).
     kind: 'photos' (type image) | 'videos' (type video) |
     'docs' (type file — voice notes are type voice and never
     appear) | 'links' (text containing http://, https:// or
     www.). Deleted messages and messages deleted-for-me are
     excluded; view-once media is NOT filtered here (the flag
     rides on the doc — the UI decides). Filtering is client-side
     over a bounded scan (see scanNewest): one call examines at
     most scanLimit messages (default max(300, limit*10), capped
     1000; opts.scanLimit overrides, clamped 1–5000), so a sparse
     kind can return fewer than `limit` docs with hasMore:true —
     call again with nextBefore to continue. `before` is a
     nextBefore cursor (or any cursor shape above); pass
     null/undefined for the newest page. */
  F.loadChatMedia = function (chatId, kind, before, limit, opts) {
    if (!F._fns) return notInitialised();
    if (!chatId) return Promise.reject(new Error('Which chat?'));
    var kinds = { photos: 'photos', photo: 'photos', images: 'photos', videos: 'videos', video: 'videos', docs: 'docs', documents: 'docs', files: 'docs', links: 'links', link: 'links' };
    var k = kinds[String(kind || '').toLowerCase()];
    if (!k) return Promise.reject(new Error('Unknown media kind: ' + kind));
    if (limit && typeof limit === 'object') { opts = limit; limit = opts.limit; }
    var pageLimit = clampInt(limit, 60, 1, 200);
    var scanLimit = clampInt(opts && opts.scanLimit,
      Math.min(1000, Math.max(300, pageLimit * 10)), 1, 5000);
    var linkRe = /(https?:\/\/|www\.)/i;
    var predicate = function (m) {
      if (isDeletedForMe(m)) return false;
      if (k === 'photos') return m.type === 'image';
      if (k === 'videos') return m.type === 'video';
      if (k === 'docs') return m.type === 'file';
      return linkRe.test(String(m.text || ''));
    };
    return scanNewest(chatId, before || null, pageLimit, scanLimit, predicate)
      .then(function (r) {
        return { docs: r.docs, hasMore: r.hasMore, nextBefore: r.nextBefore, scanned: r.scanned };
      });
  };

  /* In-chat search: case-insensitive SUBSTRING match over text
     and fileName, newest first (descending). This is a bounded
     client-side scan, NOT full-text search: one call examines
     at most scanLimit newest messages (default 1000, clamped
     1–5000) and returns at most `limit` matches (default 50);
     resume with nextBefore (opts.before) to search deeper.
     Deleted / deleted-for-me messages never match. An empty
     query matches nothing and reads nothing. */
  F.searchChatMessages = function (chatId, query, opts) {
    if (!F._fns) return notInitialised();
    if (!chatId) return Promise.reject(new Error('Which chat?'));
    var needle = String(query || '').trim().toLowerCase();
    if (!needle)
      return Promise.resolve({ docs: [], scanned: 0, hasMore: false, nextBefore: null });
    if (typeof opts === 'number') opts = { limit: opts };
    opts = opts || {};
    var pageLimit = clampInt(opts.limit, 50, 1, 200);
    var scanLimit = clampInt(opts.scanLimit, 1000, 1, 5000);
    var predicate = function (m) {
      if (isDeletedForMe(m)) return false;
      return String(m.text || '').toLowerCase().indexOf(needle) !== -1 ||
        String(m.fileName || '').toLowerCase().indexOf(needle) !== -1;
    };
    return scanNewest(chatId, opts.before || null, pageLimit, scanLimit, predicate)
      .then(function (r) {
        return { docs: r.docs, scanned: r.scanned, hasMore: r.hasMore, nextBefore: r.nextBefore };
      });
  };
  F.stopAllListeners = function () {
    F._unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
    F._unsubs = [];
  };

  /* ---------- file attachments (Firebase Storage) ----------
     Small files travel inside the Firestore message as a data URL
     (same ~1 MB budget as photos). Anything bigger is uploaded here
     to `chat-files/{chatId}/{fileId}/{filename}` and only the
     download URL + file details go in the message. If Storage never
     loaded (no internet, SDK blocked, rules unpublished), this
     rejects with ONE plain sentence — never a raw SDK error, and
     never a silent failure. Uploads are RESUMABLE (a dropped
     connection resumes instead of restarting) and report live
     progress through the optional onProgress callback (0–100). */
  /* Android's file picker often reports an empty file.type — but the
     Storage rules check request.resource.contentType, so an empty
     type is rejected even for an allowed file. Derive the MIME from
     the extension when the picker gives us nothing; a real type
     from the picker always wins. */
  var EXT_MIME = {
    mp4: 'video/mp4', mov: 'video/quicktime', mkv: 'video/x-matroska', webm: 'video/webm', avi: 'video/x-msvideo',
    mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', flac: 'audio/flac',
    pdf: 'application/pdf',
    doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip', rar: 'application/x-rar-compressed', '7z': 'application/x-7z-compressed',
    txt: 'text/plain',
    jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', heic: 'image/heic', bmp: 'image/bmp'
  };
  function mimeForFile(file) {
    if (file && file.type) return file.type;
    var name = String((file && file.name) || '').toLowerCase();
    var ext = name.indexOf('.') !== -1 ? name.split('.').pop() : '';
    return EXT_MIME[ext] || 'application/octet-stream';
  }
  F.uploadChatFile = function (chatId, file, fileId, onProgress) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to send a file.'));
    var attempt = function () {
      if (!F._fns.storage || !F._storage)
        return Promise.reject(new Error('Could not send this file — file storage is not set up yet'));
      var st = F._fns.storage;
      var ref = st.ref(F._storage, 'chat-files/' + chatId + '/' + fileId + '/' + (file.name || 'file'));
      var task = st.uploadBytesResumable(ref, file, { contentType: mimeForFile(file) });
      return new Promise(function (resolve, reject) {
        task.on('state_changed',
          function (snap) {
            if (typeof onProgress === 'function') {
              var total = (snap && snap.totalBytes) || 0;
              var done = (snap && snap.bytesTransferred) || 0;
              onProgress(total > 0 ? Math.round(done / total * 100) : 0);
            }
          },
          function (err) { reject(err); },
          function () { st.getDownloadURL(ref).then(resolve, reject); });
      });
    };
    /* Wait for the storage SDK to settle first: attaching a file in
       the first second after boot must not fail just because the
       separate storage import had not finished yet. */
    return (F._storagePromise || Promise.resolve()).then(attempt, attempt);
  };
  F.sendChatMessage = function (chatId, text, extra) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to send a message.'));
    var fs = F._fns.fs;
    /* Per-user receipts start with the sender: the sender has by
       definition received and seen their own message. Nested
       serverTimestamp sentinels inside a map are supported by
       Firestore; until the write is acknowledged they read as
       null locally, like createdAt. Other participants stamp
       their own uid via markChatDelivered / markChatRead. */
    var deliveredBy = {};
    deliveredBy[F.user.uid] = fs.serverTimestamp();
    var readBy = {};
    readBy[F.user.uid] = fs.serverTimestamp();
    var data = {
      senderId: F.user.uid,
      text: text,
      type: (extra && extra.type) || 'text',
      createdAt: fs.serverTimestamp(),
      status: 'sent',
      deliveredBy: deliveredBy,
      readBy: readBy,
      replyTo: (extra && extra.replyTo) || null,
      reactions: {},
      edited: false,
      deleted: false,
      deletedFor: []
    };
    if (extra && extra.dataUrl) data.dataUrl = extra.dataUrl;
    if (extra && extra.poll) data.poll = extra.poll;
    /* Shared group lists & events: state lives in one custom field,
       updated by participants via updateMessageFields dotted paths
       (not in the rules denylist, works under old and new rules). */
    if (extra && extra.groupList) data.groupList = extra.groupList;
    if (extra && extra.groupEvent) data.groupEvent = extra.groupEvent;
    /* Family expense splitter: same one-custom-field pattern. */
    if (extra && extra.expenseSplit) data.expenseSplit = extra.expenseSplit;
    /* File attachments: name/size/type/kind, and either an inline
       data URL (small files) or a Storage download URL (big files). */
    if (extra && extra.fileName) data.fileName = extra.fileName;
    if (extra && extra.fileSize) data.fileSize = extra.fileSize;
    if (extra && extra.fileType) data.fileType = extra.fileType;
    if (extra && extra.fileKind) data.fileKind = extra.fileKind;
    if (extra && extra.fileUrl) data.fileUrl = extra.fileUrl;
    /* View-once photo/video: the flag + its state travel with the
       message so both phones render the placeholder and flip to
       "Viewed once" together (see markViewOnceViewed). */
    if (extra && extra.viewOnce) data.viewOnce = true;
    /* Sticker: an image message flagged sticker:true. Old builds
       ignore the flag and render a photo captioned "Sticker". */
    if (extra && extra.sticker) data.sticker = true;
    if (extra && extra.viewOnceState) data.viewOnceState = extra.viewOnceState;
    /* Direct (P2P) transfer: the message carries the transfer id +
       its live status so both phones can find the message from the
       transfer doc (progress, delivered mark) and render it. */
    if (extra && extra.p2pTransferId) data.p2pTransferId = extra.p2pTransferId;
    if (extra && extra.p2pStatus) data.p2pStatus = extra.p2pStatus;
    /* Group fan-out: one message for the whole send, tagged with
       the group id so every member's progress stamps onto it. */
    if (extra && extra.p2pGroupId) data.p2pGroupId = extra.p2pGroupId;
    /* Live location: the message carries who is sharing and until
       when; the moving map comes from the liveLocations doc. */
    if (extra && extra.liveLocationUid) data.liveLocationUid = extra.liveLocationUid;
    if (extra && extra.liveLocationUntil) data.liveLocationUntil = extra.liveLocationUntil;
    /* Voice-note length in seconds (the audio file itself carries no
       usable duration — MediaRecorder webm shows 00:00 — so the
       sender stores it and the player shows it). */
    if (extra && extra.voiceSecs) data.voiceSecs = extra.voiceSecs;
    /* Voice-note waveform peaks captured while recording: 48 ints
       0-100, under ~200 bytes in the doc. Validated again here so a
       malformed caller can never bloat a message doc. */
    if (extra && Array.isArray(extra.voicePeaks) && extra.voicePeaks.length >= 8 && extra.voicePeaks.length <= 64) {
      data.voicePeaks = extra.voicePeaks.map(function (n) {
        var v = Number(n);
        return isFinite(v) ? Math.max(0, Math.min(100, Math.round(v))) : 0;
      });
    }
    /* Client-generated message id: a transport retry reuses it
       (with an already-landed check) instead of duplicating the
       message, and a timeout can name the exact doc that is
       still waiting to sync. A caller may pin the id via
       extra.clientMessageId to make its own resend idempotent. */
    var messageId = (extra && typeof extra.clientMessageId === 'string' &&
        /^[A-Za-z0-9_-]{8,128}$/.test(extra.clientMessageId))
      ? extra.clientMessageId
      : newDocId(fs.collection(F._db, 'chats', chatId, 'messages'));
    var messageRef = fs.doc(F._db, 'chats', chatId, 'messages', messageId);
    return resilientWrite('Sending the message', function () {
      return fs.setDoc(messageRef, data);
    }, { id: messageId,
      alreadyLanded: function () {
        return alreadyLanded(messageRef, function (d) {
          return d.senderId === F.user.uid;
        });
      },
      landedValue: undefined }).then(function () {
      var label = text;
      if (data.type === 'poll') label = '📊 Poll';
      else if (data.type === 'image') label = data.sticker ? 'Sticker' : '📷 Photo';
      else if (data.type === 'video') label = '🎥 Video';
      else if (data.type === 'voice') label = '🎙️ Voice message';
      else if (data.type === 'live-location') label = '📍 Live location';
      else if (data.type === 'file') label = '📎 ' + (data.fileName || 'File');
      var stamp = function () {
        return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        lastMessage: label,
        /* Who sent it + which message — the other phones watch the
           chat list and notify on a NEW lastMessageId from someone
           else (see maybeNotifyChatMessage in app.js). The chat
           update rule only guards the participants list, so no
           rules change is needed for these two fields. */
        lastMessageBy: F.user.uid,
          lastMessageId: messageId,
          updatedAt: fs.serverTimestamp()
        });
      };
      /* The message itself is already confirmed above; the
         last-message stamp is a list/notification convenience.
         Its failure must not report the send as failed. */
      return resilientBestEffort('Updating the chat list', stamp).then(function () { return messageId; });
    });
  };
  /* ---------- real 1:1 calls (WebRTC signalling over Firestore) ----------
     The media itself is peer-to-peer (RTCPeerConnection + public STUN
     servers, wired up in app.js); Firestore only carries the call
     invite (offer/answer) and ICE candidates. No media ever touches
     Firestore. Signalling model:
       calls/{callId}            { from, to, type: 'voice'|'video',
                                  status: 'ringing' | 'connected' |
                                  'declined' | 'ended', offer, answer,
                                  createdAt, answeredAt, endedAt }
       calls/{callId}/candidates/{id} { from, candidate, createdAt } */
  /* Client-generated id + fire-and-observe write. addDoc's promise
     only resolves on server commit, so a stalled Firestore mutation
     queue (which survives force-stop and app updates in IndexedDB)
     used to hang call setup invisibly on every launch — the stuck
     "You are already in a call" report. With the id known locally,
     app.js attaches listeners and shows the call screen at once;
     `written` still rejects on a real failure (e.g. blocked) so the
     caller can end the call plainly. */

  /* Listener for a doc this phone may have JUST created with a
     client-generated id (startCallDoc / startGroupCallDoc): the
     write ack is deliberately not awaited, so on a slow or wedged
     Firestore connection the listen can reach the server BEFORE the
     doc exists there. The read rules name the parties off
     resource.data (calls: from/to; groupCalls: participants), and
     resource is null for a doc that does not exist yet — the rule
     errors and Firestore kills the listener with permission-denied.
     That is the 2026-12-19 "Call failed: You do not have access to
     that chat yet" report: the call doc was fine, the listener raced
     its own creation and lost. A permission-denied within the retry
     window is therefore retried with backoff instead of reported;
     once the write lands the re-attached listener succeeds. A
     denial that outlives the window is reported truthfully. The
     same applies to candidates collections under a not-yet-created
     call/pair doc (their rules get() the parent). */
  function isPermissionDeniedErr(err) {
    return !!(err && (err.code === 'permission-denied'
      || /missing or insufficient permissions/i.test(String(err.message || ''))));
  }
  var listenerSeq = 0;
  function listenResilient(makeRef, onSnap, cb, errValue, opts) {
    var fs = F._fns.fs;
    var stopped = false, timer = null, unsub = null;
    var startedAt = Date.now(), delay = 500;
    var gotSnapshot = false, transportRetries = 0, retrying = false;
    /* Default 30s early-denial window (call-doc race). Structural
       query listeners whose denial is a rules answer, not a race,
       pass a shorter window so the honest error is not delayed. */
    var RETRY_MS = (opts && typeof opts.permissionRetryMs === 'number')
      ? opts.permissionRetryMs : 30000;
    var key = 'listener-' + (++listenerSeq);
    function setRetrying(on) {
      if (retrying === on) return;
      retrying = on;
      if (on && conn.listenerRetries === 0) {
        conn.listenerRetrySince = Date.now();
      }
      conn.listenerRetries = Math.max(0,
        conn.listenerRetries + (on ? 1 : -1));
      if (conn.listenerRetries === 0) conn.listenerRetrySince = 0;
      emitConnection();
      scheduleConnExpiry();
    }
    function schedule() {
      setRetrying(true);
      timer = setTimeout(function () {
        timer = null;
        setRetrying(false);
        attach();
      }, delay);
      delay = Math.min(delay * 2, 4000);
    }
    function attach() {
      if (stopped) return;
      unsub = fs.onSnapshot(makeRef(), function (snap) {
        /* Only a SERVER snapshot proves the read rule accepted
           this listener. The first snapshot for a doc this phone
           just wrote is the local cache copy (fromCache, pending
           write) and arrives before the server has the doc at
           all — counting it as proof (build 143 regression) made
           the server's early permission-denied surface instantly
           and killed 1:1 call setup. Cache snapshots still go to
           onSnap; they just do not end the denial-retry window. */
        if (snap && snap.metadata && snap.metadata.fromCache === false) {
          gotSnapshot = true;
          /* Only a SERVER snapshot resets the transport budget:
             resetting on cache snapshots let a listener loop
             cache-snapshot -> transport-error -> re-attach
             forever, re-dating the connection problem each cycle
             (2026-12-26 banner recurrence). */
          transportRetries = 0;
          delay = 500;
        }
        noteSnapshotMetadata(snap, key);
        onSnap(snap);
      }, function (err) {
        if (stopped) return;
        /* Early denial: the listen raced its own doc's creation
           (resource.data still null server-side). Retry inside
           the window; a denial after a SERVER snapshot is a real
           access change and surfaces at once. */
        if (isPermissionDeniedErr(err) && !gotSnapshot &&
            Date.now() - startedAt < RETRY_MS) {
          schedule();
          return;
        }
        /* Terminal transport error: Firestore normally reconnects
           listeners itself, so an error here means this listener
           is dead. Re-attach with backoff, bounded — never die
           permanently on a transient, never loop forever. */
        if ((isTransportErr(err) || errCode(err) === 'internal') &&
            transportRetries < 5) {
          transportRetries++;
          noteTransportProblem(err);
          schedule();
          return;
        }
        if (isTransportErr(err)) noteTransportProblem(err);
        cb(errValue, err);
      });
    }
    attach();
    var stop = function () {
      stopped = true;
      setRetrying(false);
      if (conn.snapshotPending[key]) {
        delete conn.snapshotPending[key];
        emitConnection();
      }
      if (timer) { clearTimeout(timer); timer = null; }
      if (unsub) { try { unsub(); } catch (e) { /* already gone */ } unsub = null; }
    };
    F._unsubs.push(stop);
    return stop;
  }
  /* ICE candidate writes race the same creation: a candidate sent
     before the call/pair doc lands is denied by the parent get() in
     the rules and would be lost forever (best-effort catch in
     app.js). Retry permission-denied a bounded number of times so
     early candidates survive a slow call-doc write. */
  function sendCandidateResilient(writeFn, candidateRef) {
    var attempt = 0;
    function go() {
      return resilientWrite('Sending the call signal', writeFn, {
        trackPending: false,
        id: candidateRef ? candidateRef.id : null,
        alreadyLanded: candidateRef ? function () {
          return alreadyLanded(candidateRef, function (d) {
            return d.from === (F.user && F.user.uid);
          });
        } : null,
        landedValue: undefined
      }).catch(function (err) {
        attempt++;
        if (isPermissionDeniedErr(err) && attempt <= 6) {
          return new Promise(function (resolve) { setTimeout(resolve, Math.min(500 * attempt, 3000)); }).then(go);
        }
        throw err;
      });
    }
    return go();
  }

  F.startCallDoc = function (peerUid, type, offer) {
    if (!F._fns) return { callId: null, written: notInitialised() };
    if (!F.user) return { callId: null, written: Promise.reject(new Error('Sign in first to call someone.')) };
    var fs = F._fns.fs;
    var ref = fs.doc(fs.collection(F._db, 'calls'));
    var callData = {
      from: F.user.uid, to: peerUid, type: type || 'voice',
      status: 'ringing', offer: offer || null, answer: null,
      createdAt: fs.serverTimestamp()
    };
    /* 45s, matching the ring timeout: setup itself never awaits
       this, but the promise must not hang silently either. */
    var written = resilientWrite('Starting the call', function () {
      return fs.setDoc(ref, callData);
    }, { id: ref.id, timeoutMs: 45000,
      alreadyLanded: function () {
        return alreadyLanded(ref, function (d) {
          return d.from === F.user.uid;
        });
      },
      landedValue: undefined });
    return { callId: ref.id, written: written };
  };
  F.createCall = function (peerUid, type, offer) {
    var started = F.startCallDoc(peerUid, type, offer);
    return started.written.then(function () { return started.callId; });
  };
  F.answerCall = function (callId, answer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Answering the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'calls', callId), {
            answer: answer || null, status: 'connected', answeredAt: fs.serverTimestamp()
          });
    });
  };
  /* ICE-restart renegotiation: after a mid-call ICE failure (e.g.
     the app was backgrounded for the screen-share consent UI and
     ICE starved), the restarting side sends a FRESH offer / answer
     through the same call doc. The rules allow it — from/to are
     immutable and the writer is a party to the call. */
  F.updateCallOffer = function (callId, offer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Updating the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'calls', callId), { offer: offer || null });
    });
  };
  F.updateCallAnswer = function (callId, answer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Updating the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'calls', callId), { answer: answer || null });
    });
  };
  F.declineCall = function (callId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Declining the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'calls', callId), { status: 'declined' });
    });
  };
  F.endCall = function (callId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Ending the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'calls', callId), { status: 'ended', endedAt: fs.serverTimestamp() });
    });
  };
  F.listenToCall = function (callId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () { return fs.doc(F._db, 'calls', callId); }, function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, cb, null);
  };
  /* One-shot read for call-state reconciliation in app.js: when the
     local call state and the visible UI disagree (the stuck "You
     are already in a call" report), the doc decides — ended/gone
     means the local state must yield. Resolves the doc data with
     _id, or null when the doc does not exist. */
  F.getCallDoc = function (callId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientRead('Checking the call', function () {
      return fs.getDoc(fs.doc(F._db, 'calls', callId));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data(); data._id = snap.id; return data;
    });
  };
  F.listenForIncomingCalls = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'calls'),
        fs.where('to', '==', F.user.uid),
        fs.where('status', '==', 'ringing'));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  F.sendIceCandidate = function (callId, candidate) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    var c = (candidate && candidate.toJSON) ? candidate.toJSON() : candidate;
    var candRef = fs.doc(fs.collection(F._db, 'calls', callId, 'candidates'));
    return sendCandidateResilient(function () {
      return fs.setDoc(candRef, {
        from: F.user.uid, candidate: c, createdAt: fs.serverTimestamp()
      });
    }, candRef).then(function () { return true; });
  };
  F.listenToIceCandidates = function (callId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () { return fs.collection(F._db, 'calls', callId, 'candidates'); }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, []);
  };
  /* ---------- direct (P2P) file transfers (WebRTC data channel) ----
     Big files travel phone-to-phone over a data channel — no server
     storage, no paid plan. Firestore only carries the transfer invite
     (offer/answer) and ICE candidates, exactly like the 1:1 calls.
     The file itself never touches Firestore. Signalling model:
       transfers/{transferId}     { from, to, chatId,
                                   fileName, fileSize, fileType, fileKind,
                                   groupId,   // group fan-out: one
                                     transfer per online member, all
                                     tagged with the same group id
                                   resumeFrom, // set by the receiver's
                                     answer when it already holds the
                                     first bytes (see below)
                                   status: 'offered' | 'accepted' |
                                     'declined' | 'done' | 'failed' |
                                     'expired',
                                   offer, answer, createdAt, answeredAt,
                                   endedAt }
       transfers/{transferId}/candidates/{id}
                                   { from, candidate, createdAt }
     The chat message is written FIRST (app.js: the message carries
     p2pTransferId + p2pStatus 'sending'), then the offer is created
     and attached with updateTransferOffer — so the chat shows the
     file immediately instead of waiting for the handshake. A group
     send writes ONE message (tagged p2pGroupId) and one transfer per
     online member; a re-send resumes from the receiver's
     resumeFrom instead of starting over. */
  F.createTransfer = function (toUid, chatId, meta) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to send a file.'));
    var fs = F._fns.fs;
    var transferId = newDocId(fs.collection(F._db, 'transfers'));
    var transferRef = fs.doc(F._db, 'transfers', transferId);
    var transferData = {
      from: F.user.uid, to: toUid, chatId: chatId || null,
      fileName: (meta && meta.fileName) || 'file',
      fileSize: (meta && meta.fileSize) || 0,
      fileType: (meta && meta.fileType) || '',
      fileKind: (meta && meta.fileKind) || 'other',
      groupId: (meta && meta.groupId) || null,
      /* View-once video: the receiver's Accept prompt says so, and
         the receiver never saves it (see finishP2pReceive). */
      viewOnce: !!(meta && meta.viewOnce),
      status: 'offered', offer: null, answer: null,
      createdAt: fs.serverTimestamp()
    };
    return resilientWrite('Starting the transfer', function () {
      return fs.setDoc(transferRef, transferData);
    }, { id: transferId,
      alreadyLanded: function () {
        return alreadyLanded(transferRef, function (d) {
          return d.from === F.user.uid;
        });
      },
      landedValue: undefined }).then(function () { return transferId; });
  };
  F.updateTransferOffer = function (transferId, offer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Updating the transfer', function () {
      return fs.updateDoc(fs.doc(F._db, 'transfers', transferId), { offer: offer || null });
    });
  };
  F.answerTransfer = function (transferId, answer, resumeFrom) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    var patch = {
      answer: answer || null, status: 'accepted', answeredAt: fs.serverTimestamp()
    };
    /* Resume: the receiver already holds the first resumeFrom bytes
       of this file (same sender, name and size) — the sender seeks
       there instead of starting over. Only written when > 0, so a
       fresh 1:1 answer is byte-identical to v1. */
    if (typeof resumeFrom === 'number' && resumeFrom > 0) patch.resumeFrom = resumeFrom;
    return resilientWrite('Accepting the transfer', function () {
      return fs.updateDoc(fs.doc(F._db, 'transfers', transferId), patch);
    });
  };
  F.declineTransfer = function (transferId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Declining the transfer', function () {
      return fs.updateDoc(fs.doc(F._db, 'transfers', transferId), { status: 'declined' });
    });
  };
  F.endTransfer = function (transferId, status) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Ending the transfer', function () {
      return fs.updateDoc(fs.doc(F._db, 'transfers', transferId), { status: status || 'done', endedAt: fs.serverTimestamp() });
    });
  };
  F.listenToTransfer = function (transferId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.doc(F._db, 'transfers', transferId);
    }, function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, cb, null);
  };
  F.listenForIncomingTransfers = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'transfers'),
        fs.where('to', '==', F.user.uid),
        fs.where('status', '==', 'offered'));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  F.sendTransferCandidate = function (transferId, candidate) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to send a file.'));
    var fs = F._fns.fs;
    var c = (candidate && candidate.toJSON) ? candidate.toJSON() : candidate;
    var candRef = fs.doc(fs.collection(F._db, 'transfers', transferId, 'candidates'));
    return sendCandidateResilient(function () {
      return fs.setDoc(candRef, {
        from: F.user.uid, candidate: c, createdAt: fs.serverTimestamp()
      });
    }, candRef).then(function () { return true; });
  };
  F.listenToTransferCandidates = function (transferId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.collection(F._db, 'transfers', transferId, 'candidates');
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, []);
  };
  /* ---------- live location sharing ----------
     One doc per (chat + user) in `liveLocations`:
       liveLocations/{chatId}_{userId}  { chatId, userId, lat, lng,
                                         accuracy, updatedAt
                                         (serverTimestamp),
                                         expiresAt (client ms epoch) }
     The doc id is deterministic so a re-share overwrites instead of
     duplicating. expiresAt is a plain number (not a server
     Timestamp) so the app and the rules can compare it with
     Date.now() directly. No Storage, no paid service — the map is a
     free static image rendered by the app, not stored here. */
  F.liveLocationDocId = function (chatId) {
    if (!F.user) return null;
    return (chatId || '') + '_' + F.user.uid;
  };
  F.startLiveLocation = function (chatId, pos, durationMs) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to share your location.'));
    var fs = F._fns.fs;
    var expiresAt = Date.now() + (durationMs || 15 * 60000);
    var docId = F.liveLocationDocId(chatId);
    return resilientWrite('Sharing live location', function () {
      return fs.setDoc(fs.doc(F._db, 'liveLocations', docId), {
      chatId: chatId, userId: F.user.uid,
      lat: (pos && typeof pos.lat === 'number') ? pos.lat : 0,
      lng: (pos && typeof pos.lng === 'number') ? pos.lng : 0,
      accuracy: (pos && typeof pos.accuracy === 'number') ? pos.accuracy : null,
        updatedAt: fs.serverTimestamp(), expiresAt: expiresAt
      });
    }).then(function () { return { docId: docId, expiresAt: expiresAt }; });
  };
  F.updateLiveLocation = function (chatId, pos) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to share your location.'));
    var fs = F._fns.fs;
    return resilientBestEffort('Updating live location', function () {
      return fs.updateDoc(fs.doc(F._db, 'liveLocations', F.liveLocationDocId(chatId)), {
      lat: (pos && typeof pos.lat === 'number') ? pos.lat : 0,
      lng: (pos && typeof pos.lng === 'number') ? pos.lng : 0,
        accuracy: (pos && typeof pos.accuracy === 'number') ? pos.accuracy : null,
        updatedAt: fs.serverTimestamp()
      });
    }, { trackPending: false });
  };
  F.stopLiveLocation = function (chatId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.resolve();
    var fs = F._fns.fs;
    return resilientBestEffort('Stopping live location', function () {
      return fs.deleteDoc(fs.doc(F._db, 'liveLocations', F.liveLocationDocId(chatId)));
    }); /* already gone is fine — failure stays silent */
  };
  F.listenToLiveLocations = function (chatId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    /* Single-field equality query only — no orderBy, so no composite
       index is needed (see listenToMyChats). */
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'liveLocations'),
        fs.where('chatId', '==', chatId));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  /* ---------- real statuses (24h, synced) ----------
     Status used to be local-only — the other phone never saw it.
     Now one Firestore doc per status, and a live listener (one per
     30-uid chunk — the `in` query caps at 30) delivers other
     people's fresh statuses without reopening. Only text + a small
     inline photo (same 200 KB compressor as the profile photo) in
     v1 — no Storage, which is blocked on the free Spark plan.
     Signalling model:
       statuses/{statusId}  { userId, text, dataUrl, statusKind,
                              bg, font, visibility, visibleTo,
                              createdAt (serverTimestamp),
                              expiresAt (createdAt + 24h) }
       statuses/{statusId}/views/{viewerUid}  { uid, name, at }
     Visibility (Everyone / My contacts / Close friends / Nobody)
     is denormalised onto the doc at write time (from the
     profile's statusVisibility, with visibleTo = the DM contacts
     — or the close-friends list — as of posting) — the rules may
     only use resource.data, because a list query cannot be
     evaluated against a rule that get()s a document which varies
     per row. The listener runs one query per rule branch (own /
     Everyone / My contacts / Close friends), each carrying
     filters that prove its branch — a single where('userId','in',
     …) query proved no branch and other people's statuses never
     synced. Expiry is enforced client-side (the app callback drops
     expired docs, pruneStatuses drops them from state): a time
     comparison is a range filter and would need a composite index.
     canSeeStatus in app.js is the client-side half of the same rule.
     Text statuses (statusKind 'text', dataUrl null, bg/font style
     ids) and view receipts are in docs/STATUS_UPGRADES.md. Until
     the new rules are published, 'Close friends' posts are refused
     by the old create rule and view writes/reads are denied —
     callers must surface that honestly, never as success. */
  var STATUS_TTL_MS = 24 * 60 * 60 * 1000;
  /* Text-status style allowlists. These ids MUST match
     www/status-upgrades.js (TEXT_STATUS_BACKGROUNDS /
     TEXT_STATUS_FONTS) and firestore.rules; validated inline here
     so postStatus never depends on script load order. */
  var STATUS_BG_IDS = ['teal', 'sunset', 'violet', 'rose', 'ocean',
    'forest', 'amber', 'crimson', 'slate', 'midnight'];
  var STATUS_FONT_IDS = ['classic', 'serif', 'rounded', 'mono'];
  /* opts: { visibility, visibleTo,
             style: { kind: 'text', bg, font } } — or the flat
     { statusKind: 'text', bg, font }. A text status stores
     dataUrl null whatever photo was passed; anything else is a
     photo status (bg/font null). Resolves with the status id. */
  F.postStatus = function (text, dataUrl, opts) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to post a status.'));
    var fs = F._fns.fs;
    /* Denormalised visibility (see the comment above): the caller
       passes the current profile setting plus the audience as of
       posting (KsriStatusUpgrades.audienceFor). Sanitised here so
       a bad value can never widen a status — unknown visibility
       falls back to Everyone (the long-standing behaviour), and
       visibleTo is a deduped list of uids (cap 500, self dropped). */
    var o = opts || {};
    var visibility = (o.visibility === 'My contacts' ||
      o.visibility === 'Close friends' || o.visibility === 'Nobody')
      ? o.visibility : 'Everyone';
    var visibleTo = sanitizeUidList(o.visibleTo, 500, F.user.uid);
    var style = (o.style && typeof o.style === 'object') ? o.style : {};
    /* No photo means a text status (the old text-only flow passes
       no style at all) — it gets the default style rather than a
       photo doc with nothing to show. */
    var kind = (style.kind === 'text' || o.statusKind === 'text' || !dataUrl)
      ? 'text' : 'photo';
    var bg = null, font = null;
    if (kind === 'text') {
      var rawBg = style.bg || o.bg;
      var rawFont = style.font || o.font;
      bg = STATUS_BG_IDS.indexOf(rawBg) !== -1 ? rawBg : 'teal';
      font = STATUS_FONT_IDS.indexOf(rawFont) !== -1 ? rawFont : 'classic';
    }
    var statusId = newDocId(fs.collection(F._db, 'statuses'));
    var statusRef = fs.doc(F._db, 'statuses', statusId);
    var statusData = {
      userId: F.user.uid,
      text: String(text == null ? '' : text).slice(0, 500),
      dataUrl: kind === 'text' ? null : (dataUrl || null),
      statusKind: kind,
      bg: bg,
      font: font,
      visibility: visibility,
      visibleTo: visibleTo,
      createdAt: fs.serverTimestamp(),
      expiresAt: fs.Timestamp.fromMillis(Date.now() + STATUS_TTL_MS)
    };
    return resilientWrite('Posting the status', function () {
      return fs.setDoc(statusRef, statusData);
    }, { id: statusId,
      alreadyLanded: function () {
        return alreadyLanded(statusRef, function (d) {
          return d.userId === F.user.uid;
        });
      },
      landedValue: undefined }).then(function () { return statusId; });
  };
  F.listenToStatuses = function (uids, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to see statuses.')); return function () {}; }
    var fs = F._fns.fs;
    var me = F.user.uid;
    var list = (uids || []).filter(function (u, i, a) { return u && a.indexOf(u) === i; });
    if (!list.length) { cb([]); return function () {}; }
    /* Branch-matching queries (see the rules comment above the
       statuses block): a list query is only allowed when its
       filters prove the rule branch for every document it can
       return, so one query per branch — the old single
       where('userId','in', …) query proved no visibility branch
       and other people's statuses never synced (posting worked;
       sync did not). All are equality filters only
       (== / in / array-contains), so no composite index is needed:
       Firestore merges the single-field indexes, the same shape
       as the working groupCalls invites query. Expiry is enforced
       client-side (the app callback drops expired docs and
       pruneStatuses drops them from state): a time comparison is
       a range filter, and a range filter plus any other filter
       would need a composite index. Own statuses are one query;
       the rest are chunked (the `in` query caps at 30 values) and
       merged, so a long contact list still syncs. */
    var others = list.filter(function (u) { return u !== me; });
    var chunks = [];
    for (var i = 0; i < others.length; i += 30) chunks.push(others.slice(i, i + 30));
    /* Each query is tagged with its rule branch. The Close friends
       branch only exists in the new rules: under old/build-131
       rules its query is denied, and that denial must degrade to
       "no close-friends statuses yet" — never wipe the statuses
       the other branches delivered. (Posting one is likewise
       refused until the rules are published; the caller says so.)
       Note the poster must be in `uids` for any branch to return
       their status, close friends included. */
    var queries = [{ kind: 'own',
      q: fs.query(fs.collection(F._db, 'statuses'), fs.where('userId', '==', me)) }];
    chunks.forEach(function (chunk) {
      queries.push({ kind: 'everyone', q: fs.query(fs.collection(F._db, 'statuses'),
        fs.where('userId', 'in', chunk), fs.where('visibility', '==', 'Everyone')) });
      queries.push({ kind: 'contacts', q: fs.query(fs.collection(F._db, 'statuses'),
        fs.where('userId', 'in', chunk), fs.where('visibility', '==', 'My contacts'),
        fs.where('visibleTo', 'array-contains', me)) });
      queries.push({ kind: 'closeFriends', q: fs.query(fs.collection(F._db, 'statuses'),
        fs.where('userId', 'in', chunk), fs.where('visibility', '==', 'Close friends'),
        fs.where('visibleTo', 'array-contains', me)) });
    });
    var latest = {};
    var unsubs = [];
    function emit() {
      var all = [];
      queries.forEach(function (entry, idx) {
        (latest[idx] || []).forEach(function (d) { all.push(d); });
      });
      cb(all);
    }
    queries.forEach(function (entry, idx) {
      var unsub = listenResilient(function () { return entry.q; },
        function (snap) {
          var docs = [];
          snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
          latest[idx] = docs;
          emit();
        }, function (docs, err) {
          if (entry.kind === 'closeFriends') { latest[idx] = []; emit(); return; }
          cb([], err);
        }, [], { permissionRetryMs: entry.kind === 'closeFriends' ? 0 : 5000 });
      unsubs.push(unsub);
    });
    var stop = function () { unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } }); };
    F._unsubs.push(stop);
    return stop;
  };
  F.deleteStatus = function (statusId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to delete a status.'));
    var fs = F._fns.fs;
    /* Firestore deletes do not cascade: recorded views under
       statuses/{id}/views are orphaned. They stay unreadable —
       the views read rule get()s the (now missing) parent to find
       its owner and denies when it cannot — but they are not
       erased. See docs/STATUS_UPGRADES.md. */
    return resilientWrite('Deleting the status', function () {
      return fs.deleteDoc(fs.doc(F._db, 'statuses', statusId));
    });
  };
  /* Record that I viewed a status: one doc per viewer at
     statuses/{statusId}/views/{myUid}, merged so re-viewing just
     refreshes `at`. The CALLER decides whether a view may be
     recorded at all (KsriStatusUpgrades.canRecordView: never my
     own status, never with read receipts off) — this only writes.
     Rejects on failure and never swallows it: under old/build-131
     rules there is no views match, so the write is denied until
     the new rules are published; the caller catches and stays
     silent (a failed receipt must never block viewing). */
  F.recordStatusView = function (statusId, viewerName) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to record a status view.'));
    if (!statusId || typeof statusId !== 'string') {
      return Promise.reject(new Error('No status to record a view for.'));
    }
    var fs = F._fns.fs;
    var name = String(viewerName || F.user.displayName || F.user.email || 'Ksri user')
      .replace(/\s+/g, ' ').trim().slice(0, 100) || 'Ksri user';
    return resilientWrite('Recording the status view', function () {
      return fs.setDoc(fs.doc(F._db, 'statuses', statusId, 'views', F.user.uid), {
        uid: F.user.uid,
        name: name,
        at: fs.serverTimestamp()
      }, { merge: true });
    }, { trackPending: false });
  };
  /* Live recorded-viewers list for MY status. cb(docs) with
     { _id, uid, name, at } rows (feed them to
     KsriStatusUpgrades.sanitizeViewers for display order);
     cb([], err) on failure — under old/build-131 rules the read
     is denied, which the caller shows as "not available yet",
     never as "nobody viewed". Returns an unsubscribe function. */
  F.listenToStatusViews = function (statusId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to see status views.')); return function () {}; }
    if (!statusId || typeof statusId !== 'string') {
      cb([], new Error('No status to listen to views for.'));
      return function () {};
    }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.collection(F._db, 'statuses', statusId, 'views');
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, []);
  };
  /* ---------- real group calls (mesh WebRTC over Firestore) ----------
     Same idea as the 1:1 calls, but one peer connection per pair of
     members (mesh) so everyone hears/sees everyone. Signalling model:
       groupCalls/{id}            { hostUid, groupChatId, groupName,
                                   type: 'voice'|'video',
                                   status: 'ringing' | 'ended',
                                   participants: [uids],
                                   members: { uid: 'ringing'|'joined'|
                                     'declined'|'left' },
                                   hands: { uid: true|false },
                                   micStates: { uid: 'muted'|'on' },
                                   reactions: { uid: { emoji, at, seq } },
                                   muteRequests: { uid: { by, at, seq } },
                                   muteResponses: { uid: { seq, status, at } },
                                   createdAt, endedAt }
       groupCalls/{id}/pairs/{pairId}  pairId = 'pair_<a>_<b>' with the
                                   two uids sorted; { from, to,
                                   parties: [from, to], offer,
                                   answer, createdAt }
       groupCalls/{id}/pairs/{pairId}/candidates/{candId}
                                   { from, candidate, createdAt }
     `parties` is the pair's two uids as a list: the pairs listener
     queries where('parties','array-contains', me) and the rules
     authorise from that list — a bare collection listen against an
     OR rule on from/to is rejected by Firestore, so without the
     filter no answerer ever sees an offer (11 pairs, 0 answers,
     Dec 2026). The offerer rule (app.js) is unchanged: for a pair,
     the member with the lexicographically larger uid creates the
     offer, once both are 'joined'. The other side answers any offer
     addressed to it. That gives each pair exactly one offer with
     no race. */
  /* Same client-id pattern as startCallDoc: group setup must not
     hang invisibly on a stalled write ack. */
  F.startGroupCallDoc = function (opts) {
    if (!F._fns) return { groupCallId: null, written: notInitialised() };
    if (!F.user) return { groupCallId: null, written: Promise.reject(new Error('Sign in first to call someone.')) };
    var fs = F._fns.fs;
    var participants = (opts && opts.participants) || [F.user.uid];
    var members = {};
    participants.forEach(function (u) { members[u] = (u === F.user.uid) ? 'joined' : 'ringing'; });
    var ref = fs.doc(fs.collection(F._db, 'groupCalls'));
    var groupCallData = {
      hostUid: F.user.uid,
      groupChatId: (opts && opts.groupChatId) || null,
      groupName: (opts && opts.groupName) || 'Group',
      type: (opts && opts.type) || 'voice',
      status: 'ringing',
      participants: participants,
      members: members,
      createdAt: fs.serverTimestamp()
    };
    /* Call-link session (docs/CALL_LINKS.md): the doc names its
       link token, may start with the host alone, and signed-in
       link holders self-add under the rules (cap 5 preserved).
       groupChatId stays null for link calls — joining the call
       never joins a group chat. */
    if (opts && opts.callLinkId) groupCallData.callLinkId = String(opts.callLinkId);
    var written = resilientWrite('Starting the group call', function () {
      return fs.setDoc(ref, groupCallData);
    }, { id: ref.id, timeoutMs: 45000,
      alreadyLanded: function () {
        return alreadyLanded(ref, function (d) {
          return d.hostUid === F.user.uid;
        });
      },
      landedValue: undefined });
    return { groupCallId: ref.id, written: written };
  };
  F.createGroupCall = function (opts) {
    var started = F.startGroupCallDoc(opts);
    return started.written.then(function () { return started.groupCallId; });
  };
  F.updateGroupCallMember = function (groupCallId, uid, state) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    var patch = {};
    patch['members.' + uid] = state;
    return resilientWrite('Updating the group call', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), patch);
    });
  };
  /* In-call signals (raise hand, mic state, reactions, request-mute)
     ride the SAME groupCalls doc as tiny dotted-key patches, e.g.
     { 'hands.<uid>': true } or { 'reactions.<uid>': { emoji, at,
     seq } }. The rules already let any participant update the doc
     while hostUid/groupChatId/participants stay unchanged (true
     under both the live rules and the prepared ones), so no new
     collection, listener or rules publish is needed for these, and
     old clients simply ignore the unknown fields. One small write
     per signal; app.js throttles reactions and dedupes by seq. */
  F.updateGroupCallSignal = function (groupCallId, patch) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Sending the group call signal', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), patch || {});
    });
  };
  /* Host adds a participant mid-call: participants grows (or swaps
     out a member who already left/declined, keeping the mesh cap of
     5 in the array itself) and the new member starts 'ringing', so
     their phone gets the normal incoming group-call prompt. This is
     the ONE group-call write that changes `participants`, so it
     needs the updated firestore.rules (host-only, cap, group
     membership and blocked checks) — under the older rules it is
     denied and app.js says so honestly instead of pretending the
     invite went out. Re-inviting someone already in participants
     (declined/left) only flips members.<uid> back to 'ringing' via
     updateGroupCallMember and works under either ruleset. */
  F.addGroupCallParticipant = function (groupCallId, participants, uid, replacedUid) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    var patch = { participants: participants, lastInviteAt: Date.now() };
    patch['members.' + uid] = 'ringing';
    patch['hands.' + uid] = false;
    if (replacedUid && replacedUid !== uid) {
      /* The swapped-out member is gone from participants; clear
         their per-member signal slots so a stale hand/mic entry
         cannot linger in the doc. */
      if (fs.deleteField) {
        patch['members.' + replacedUid] = fs.deleteField();
        patch['hands.' + replacedUid] = fs.deleteField();
        patch['micStates.' + replacedUid] = fs.deleteField();
      } else {
        patch['members.' + replacedUid] = 'left';
        patch['hands.' + replacedUid] = false;
      }
    }
    return resilientWrite('Inviting to the group call', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), patch);
    });
  };
  F.endGroupCall = function (groupCallId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientWrite('Ending the group call', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), { status: 'ended', endedAt: fs.serverTimestamp() });
    });
  };
  F.listenToGroupCall = function (groupCallId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () { return fs.doc(F._db, 'groupCalls', groupCallId); }, function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, cb, null);
  };
  /* One-shot read for group-call reconciliation (see getCallDoc).
     A deleted group-call doc used to be ignored by the listener
     path, leaving the local call alive forever. */
  F.getGroupCallDoc = function (groupCallId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientRead('Checking the group call', function () {
      return fs.getDoc(fs.doc(F._db, 'groupCalls', groupCallId));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data(); data._id = snap.id; return data;
    });
  };
  F.listenForIncomingGroupCalls = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'groupCalls'),
        fs.where('participants', 'array-contains', F.user.uid),
        fs.where('status', '==', 'ringing'));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, [], { permissionRetryMs: 5000 });
  };
  F.createGroupPair = function (groupCallId, pairId, fromUid, toUid, offer, attempt) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    /* `attempt` numbers the handshake: 1 for the first offer, bumped
       on a retry (see retryGroupPeer in app.js). The retry writes the
       new offer on the SAME pair doc and clears the old answer, so
       the answerer can tell a fresh offer from a duplicate delivery.
       from/to stay immutable (see firestore.rules). `parties` is the
       pair's two uids as a list: the pairs listener queries
       where('parties','array-contains', me), and the rules authorise
       from that list — a bare collection listen plus an OR rule on
       from/to is rejected by Firestore, so the filter is what makes
       the listener work at all (see the rules comment). */
    return resilientWrite('Connecting the group call', function () {
      return fs.setDoc(fs.doc(F._db, 'groupCalls', groupCallId, 'pairs', pairId), {
      from: fromUid, to: toUid, parties: [fromUid, toUid],
      offer: offer || null, answer: null,
        attempt: attempt || 1,
        createdAt: fs.serverTimestamp()
      }, { merge: true });
    });
  };
  F.answerGroupPair = function (groupCallId, pairId, answer, attempt) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    /* `answerAttempt` stamps which offer this answer belongs to, so
       the offerer never applies an answer to an old attempt after a
       retry overwrote the pair doc. */
    return resilientWrite('Answering the group call', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId, 'pairs', pairId), {
            answer: answer || null, answerAttempt: attempt || 1, answeredAt: fs.serverTimestamp()
          });
    });
  };
  F.listenToGroupPairs = function (groupCallId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to call someone.')); return function () {}; }
    var fs = F._fns.fs;
    /* The filter is the fix, not an optimisation (see the rules
       comment): a bare collection listen against an OR rule on
       from/to is rejected by Firestore even when the only pair in
       the collection is mine, so no answerer ever saw an offer and
       no group video ever connected (11 pairs, 0 answers, Dec 2026).
       where('parties','array-contains', me) proves the rule —
       uid in resource.data.parties — for every returned document,
       the same shape as the working groupCalls invites query. */
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'groupCalls', groupCallId, 'pairs'),
        fs.where('parties', 'array-contains', F.user.uid));
    }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, []);
  };
  F.sendGroupPairCandidate = function (groupCallId, pairId, candidate) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    var c = (candidate && candidate.toJSON) ? candidate.toJSON() : candidate;
    var candRef = fs.doc(fs.collection(F._db, 'groupCalls', groupCallId, 'pairs', pairId, 'candidates'));
    return sendCandidateResilient(function () {
      return fs.setDoc(candRef, {
        from: F.user.uid, candidate: c, createdAt: fs.serverTimestamp()
      });
    }, candRef).then(function () { return true; });
  };
  F.listenToGroupPairCandidates = function (groupCallId, pairId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () { return fs.collection(F._db, 'groupCalls', groupCallId, 'pairs', pairId, 'candidates'); }, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, cb, []);
  };
  /* ---------- call links (docs/CALL_LINKS.md) ----------
     callLinks/{token}: the token (128-bit random, generated in
     www/call-links.js) IS the doc id, so knowing the link is the
     capability — the rules allow a signed-in `get` by token but
     only the owner may `list` (their own links), create, update
     (revoke / expiry / reset is create-new + revoke-old) or
     delete. The one non-owner write is the session pointer: a
     signed-in holder who starts the call may set
     activeGroupCallId to a ringing groupCalls doc they host that
     names this token, and only while no live session is pointed
     at — so two people tapping Join at once cannot split the
     call; the loser is denied, re-reads, and joins the winner.
     Expiry is a Firestore Timestamp (or null = never) so the
     rules can enforce it against request.time. Until the updated
     rules publish there is no callLinks match and every call
     here is permission-denied; the UI says so and invents no
     link. No guest/web join exists: joiners need Ksri signed in
     with Google. */
  function callLinkExpiresValue(fs, expiresAtMs) {
    if (!expiresAtMs) return null;
    if (fs.Timestamp && fs.Timestamp.fromMillis) {
      return fs.Timestamp.fromMillis(expiresAtMs);
    }
    return expiresAtMs;
  }
  function normalizeCallLink(data, token) {
    var out = data || {};
    out._id = token;
    out.token = token;
    out.expiresAtMs = out.expiresAt ? tsMillis(out.expiresAt) : null;
    out.createdAtMs = tsMillis(out.createdAt) || 0;
    return out;
  }
  F.createCallLink = function (token, input) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var ref = fs.doc(F._db, 'callLinks', token);
    var data = {
      ownerUid: F.user.uid,
      ownerName: String((input && input.ownerName) || '').slice(0, 100),
      groupChatId: (input && input.groupChatId) || null,
      groupName: String((input && input.groupName) || 'Ksri call').slice(0, 100),
      type: (input && input.type) === 'video' ? 'video' : 'voice',
      expiresAt: callLinkExpiresValue(fs, input && input.expiresAtMs),
      revoked: false,
      activeGroupCallId: null,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp()
    };
    return resilientWrite('Creating the call link', function () {
      return fs.setDoc(ref, data);
    }, { id: token,
      alreadyLanded: function () {
        return alreadyLanded(ref, function (d) {
          return d.ownerUid === F.user.uid;
        });
      },
      landedValue: undefined }).then(function () {
        return normalizeCallLink({
          ownerUid: data.ownerUid, ownerName: data.ownerName,
          groupChatId: data.groupChatId, groupName: data.groupName,
          type: data.type, revoked: false, activeGroupCallId: null,
          expiresAt: (input && input.expiresAtMs) || null,
          createdAt: Date.now()
        }, token);
      });
  };
  F.getCallLink = function (token) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading the call link', function () {
      return fs.getDoc(fs.doc(F._db, 'callLinks', token));
    }).then(function (snap) {
      return snap.exists() ? normalizeCallLink(snap.data(), token) : null;
    });
  };
  F.listMyCallLinks = function () {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientRead('Loading your call links', function () {
      return fs.getDocs(fs.query(fs.collection(F._db, 'callLinks'),
        fs.where('ownerUid', '==', F.user.uid)));
    }).then(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push(normalizeCallLink(d.data(), d.id)); });
      out.sort(function (a, b) { return b.createdAtMs - a.createdAtMs; });
      return out;
    });
  };
  /* Owner edits (revoke, expiry, name, type) and the session
     pointer share one whitelisted patch path; the rules decide
     which of those a non-owner starter may touch (pointer only). */
  F.updateCallLink = function (token, patch) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var data = { updatedAt: fs.serverTimestamp() };
    if (patch && patch.revoked !== undefined) data.revoked = !!patch.revoked;
    if (patch && patch.type !== undefined) {
      data.type = patch.type === 'video' ? 'video' : 'voice';
    }
    if (patch && patch.groupName !== undefined) {
      data.groupName = String(patch.groupName || 'Ksri call').slice(0, 100);
    }
    if (patch && patch.ownerName !== undefined) {
      data.ownerName = String(patch.ownerName || '').slice(0, 100);
    }
    if (patch && patch.expiresAtMs !== undefined) {
      data.expiresAt = callLinkExpiresValue(fs, patch.expiresAtMs);
    }
    if (patch && patch.activeGroupCallId !== undefined) {
      data.activeGroupCallId = patch.activeGroupCallId || null;
    }
    return resilientWrite('Saving the call link', function () {
      return fs.updateDoc(fs.doc(F._db, 'callLinks', token), data);
    });
  };
  F.deleteCallLink = function (token) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return resilientWrite('Deleting the call link', function () {
      return fs.deleteDoc(fs.doc(F._db, 'callLinks', token));
    });
  };
  /* A link holder joins the live session: participants becomes
     the caller-computed list (me appended, or swapped in for a
     member who already left/declined so the array never exceeds
     the mesh cap of 5) and my member state flips straight to
     'joined' — media is already granted by then (app.js
     joinGroupCall beforeJoinedWrite), so no ghost 'ringing'
     slot and no incoming prompt on my own phone. The rules
     re-check everything: link live (not revoked/expired),
     pointer matches this call, only I am added, anyone removed
     had left/declined, cap holds, host has not blocked me. A
     denial is classified by the caller after re-reading the
     link and call (full / revoked / expired / needs-rules). */
  F.joinGroupCallWithLink = function (groupCallId, participants) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    var patch = { participants: participants };
    patch['members.' + F.user.uid] = 'joined';
    return resilientWrite('Joining the call', function () {
      return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), patch);
    });
  };
  /* Receipts. Both markers examine the newest 50 messages of
     the chat (one bounded read window — the same window the old
     status-only markChatRead used) and stamp the INCOMING ones
     among them, so at most 50 writes in a single batch. Older
     incoming messages beyond that window keep whatever receipt
     state they have; ticks/seen-by are driven by the recent
     messages, and scanning deeper on every chat open would burn
     Spark read quota for no visible gain. Only missing receipt
     fields are written, so an original delivered time is never
     overwritten by a later read. Best effort: resolves the
     number of messages stamped, 0 on any failure (callers do
     not await or catch). The existing rules already let a chat
     participant update messages, so no rules change is needed. */
  function markReceipts(chatId, mode) {
    if (!F._fns || !F.user || !chatId) return Promise.resolve(0);
    var fs = F._fns.fs;
    var me = F.user.uid;
    var q = fs.query(messagesCol(fs, chatId),
      fs.orderBy('createdAt', 'desc'), fs.limit(50));
    return resilientRead('Updating message receipts', function () {
      return fs.getDocs(q);
    }).then(function (snap) {
      var updates = [];
      snapEntries(snap).forEach(function (e) {
        var m = e.data;
        if (!m.senderId || m.senderId === me) return; /* incoming only */
        var hasDelivered = !!(m.deliveredBy && m.deliveredBy[me]);
        var hasRead = !!(m.readBy && m.readBy[me]);
        var patch = {};
        if (mode === 'read') {
          if (hasRead && hasDelivered && m.status === 'read') return;
          if (!hasDelivered) patch['deliveredBy.' + me] = fs.serverTimestamp();
          if (!hasRead) patch['readBy.' + me] = fs.serverTimestamp();
          patch.status = 'read';
        } else { /* delivered */
          if (hasDelivered) return;
          patch['deliveredBy.' + me] = fs.serverTimestamp();
          /* Only ever move sent -> delivered; never downgrade a
             message already read (legacy status, or read on
             another device before this stamp landed). */
          if (m.status === 'sent') patch.status = 'delivered';
        }
        updates.push({ ref: e.snap.ref || fs.doc(F._db, 'chats', chatId, 'messages', m._id), patch: patch });
      });
      if (!updates.length) return 0;
      if (typeof fs.writeBatch === 'function') {
        return resilientBestEffort('Updating message receipts', function () {
          var batch = fs.writeBatch(F._db);
          updates.forEach(function (u) { batch.update(u.ref, u.patch); });
          return batch.commit();
        }, { trackPending: false }).then(function () { return updates.length; });
      }
      return Promise.all(updates.map(function (u) {
        return resilientBestEffort('Updating message receipts', function () {
          return fs.updateDoc(u.ref, u.patch);
        }, { trackPending: false });
      })).then(function () { return updates.length; });
    }).catch(function () { return 0; /* best effort */ });
  }
  /* Stamp readBy.<me> (and deliveredBy.<me> where still missing)
     with server timestamps + status 'read' on the incoming
     messages in the newest-50 window that lack a full read
     receipt. */
  F.markChatRead = function (chatId) { return markReceipts(chatId, 'read'); };
  /* Stamp deliveredBy.<me> with a server timestamp on the
     incoming messages in the newest-50 window that lack it;
     status moves sent -> delivered only, never downgrading
     'read'. Safe to call when a chat list / notification shows
     the message arrived, before the chat is opened. */
  F.markChatDelivered = function (chatId) { return markReceipts(chatId, 'delivered'); };
  F.setTyping = function (chatId, typing) {
    if (!F.user || !F._fns) return;
    var fs = F._fns.fs;
    var patch = {};
    patch['typing.' + F.user.uid] = !!typing;
    resilientBestEffort('Updating typing', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), patch);
    }, { trackPending: false }); /* best effort */
  };
  F.reactToMessage = function (chatId, msgId, emoji, on) {
    var fs = F._fns.fs;
    var patch = {};
    patch['reactions.' + emoji] = !!on;
    return resilientWrite('Saving the reaction', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), patch);
    });
  };
  F.editMessage = function (chatId, msgId, text) {
    var fs = F._fns.fs;
    return resilientWrite('Saving the edit', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), { text: text, edited: true });
    });
  };
  F.deleteMessageForEveryone = function (chatId, msgId) {
    var fs = F._fns.fs;
    return resilientWrite('Deleting the message', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), { deleted: true, text: '' });
    });
  };
  F.deleteMessageForMe = function (chatId, msgId) {
    var fs = F._fns.fs;
    return resilientWrite('Deleting the message', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), {
            deletedFor: fs.arrayUnion(F.user.uid)
          });
    });
  };
  /* Generic field update (used for real-mode poll votes). */
  F.updateMessageFields = function (chatId, msgId, patch) {
    var fs = F._fns.fs;
    return resilientWrite('Saving the change', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), patch);
    });
  };
  /* View-once viewed: flip the state AND remove the media from the
     document, so the photo/video cannot be re-read from Firestore
     afterwards — by either phone, or after a reinstall. deleteField
     drops the fields entirely; without it (very old SDK) they are
     nulled and rendering treats a viewed message as a placeholder. */
  F.markViewOnceViewed = function (chatId, msgId) {
    var fs = F._fns.fs;
    var patch = { viewOnceState: 'viewed' };
    if (fs.deleteField) {
      patch.dataUrl = fs.deleteField();
      patch.fileUrl = fs.deleteField();
    } else {
      patch.dataUrl = null;
      patch.fileUrl = null;
    }
    return resilientWrite('Marking as viewed', function () {
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), patch);
    });
  };

  /* ===== USERNAME-HANDLES BEGIN (www/username.js, docs/USERNAME.md) =====
     Unique @username handles. Rules contract (firestore.rules,
     published separately): usernames/{handle} { uid, createdAt },
     signed-in read, create only if absent + uid == auth.uid +
     format check, delete own only, update denied; `username`
     field allowed on the own profile doc. Until those rules are
     published every call below rejects permission-denied and the
     UI says so — nothing is claimed locally.
     Format (must match www/username.js and the rules): 3–20
     chars, /^[a-z][a-z0-9_]{2,19}$/, no trailing underscore, no
     consecutive underscores. Reserved words are enforced in
     username.js (and requested in the rules — see the doc).
     Claim/change are single transactions (create-if-absent +
     profile username, change also deletes the old doc), so a
     race loser, an offline phone or a denied write leaves the
     previous state untouched: no half-claimed handle, and the
     old handle is freed only when the change commits (immediately,
     no grace period). The 30-day change cooldown is measured
     from the current handle doc's createdAt, so no extra profile
     field is needed. There is deliberately no release function:
     signing out keeps the handle, Ksri has no account deletion
     yet, and a release-then-claim path would bypass the cooldown. */
  var USERNAME_HANDLE_RE = /^[a-z][a-z0-9_]{2,19}$/;
  var USERNAME_CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000;
  function usernameFormatOk(handle) {
    return typeof handle === 'string' && USERNAME_HANDLE_RE.test(handle) &&
      !/_$/.test(handle) && !/__/.test(handle);
  }
  function usernameError(code, message, extra) {
    var err = new Error(message);
    err.code = code;
    if (extra) Object.keys(extra).forEach(function (k) { err[k] = extra[k]; });
    return err;
  }
  function usernameTimestampMs(v) {
    if (!v) return 0;
    if (typeof v.toMillis === 'function') return v.toMillis() || 0;
    if (typeof v.seconds === 'number') return v.seconds * 1000;
    if (typeof v === 'number') return v;
    return 0;
  }
  /* Claim/change resilience (2026-12-19 phone report: claiming
     @kishor failed with a non-permission Firestore error while
     the app showed Connected — the write shape matches the
     published rules exactly, so the failure was transport-level:
     transactions need a live server round-trip and fail
     unavailable/aborted when the Firestore connection is wedged,
     even though cached reads still work). Strategy: transaction
     first (atomic), one retry on aborted/unavailable, then a
     sequential fallback that the rules still make safe —
     setDoc on usernames/{handle} is create-if-absent because
     update is denied, so a race loser is refused, never
     overwritten. Sequential writes queue offline instead of
     failing, so each is timeout-wrapped: a timeout is reported
     as username/unconfirmed (it may still land; a later claim of
     the same handle recognises it as yours and repairs the
     profile pointer), never as "nothing was claimed". */
  function usernameErrCode(err) {
    return String((err && err.code) || '').replace(/^firestore\//, '');
  }
  function usernameWriteTimeout(promise, code, message) {
    return trackedTimeout(promise, F._writeTimeoutMs || 15000,
      function () { return usernameError(code, message); }, true);
  }
  function usernameServerGet(ref) {
    var fs = F._fns.fs;
    return resilientRead('Checking the username', function () {
      if (typeof fs.getDocFromServer === 'function') {
        return fs.getDocFromServer(ref);
      }
      return fs.getDoc(ref);
    });
  }
  /* Create the claim doc, or resolve if it turns out to be mine
     already (a queued write that landed, or a race I won). A
     permission-denied with the doc still absent is a genuine
     rules denial and propagates as such. */
  function usernameCreateClaimDoc(handleRef, handle, me) {
    var fs = F._fns.fs;
    return usernameWriteTimeout(
      fs.setDoc(handleRef, { uid: me, createdAt: fs.serverTimestamp() }),
      'username/unconfirmed',
      'Claiming @' + handle + ' was not confirmed yet.').catch(function (err) {
      if (usernameErrCode(err) !== 'permission-denied') throw err;
      return usernameServerGet(handleRef).then(function (snap) {
        if (snap.exists() && (snap.data() || {}).uid !== me) {
          throw usernameError('username/taken', '@' + handle + ' is taken.');
        }
        if (snap.exists()) return null; /* mine already */
        throw err;
      });
    });
  }
  function usernamePointProfile(profileRef, handle) {
    var fs = F._fns.fs;
    return usernameWriteTimeout(
      fs.updateDoc(profileRef, { username: handle }),
      'username/unconfirmed-pointer',
      '@' + handle + ' is reserved for you, but finishing your profile ' +
      'was not confirmed yet.').catch(function (err) {
      if (err && err.code === 'username/unconfirmed-pointer') throw err;
      /* The claim doc landed; only the pointer failed. Say so —
         tapping Claim again repairs it via the already-mine path. */
      throw usernameError('username/unconfirmed-pointer',
        '@' + handle + ' is reserved for you, but finishing your profile ' +
        'did not complete.', { causeCode: usernameErrCode(err) });
    });
  }
  function claimUsernameSequential(handle) {
    var fs = F._fns.fs;
    var me = F.user.uid;
    var handleRef = fs.doc(F._db, 'usernames', handle);
    var profileRef = fs.doc(F._db, 'users', me);
    return usernameServerGet(handleRef).then(function (handleSnap) {
      if (handleSnap.exists()) {
        if ((handleSnap.data() || {}).uid !== me) {
          throw usernameError('username/taken', '@' + handle + ' is taken.');
        }
        return usernamePointProfile(profileRef, handle)
          .then(function () { return { handle: handle, alreadyYours: true }; });
      }
      return usernameServerGet(profileRef).then(function (profileSnap) {
        var profile = profileSnap.exists() ? (profileSnap.data() || {}) : null;
        if (!profile) {
          throw usernameError('username/profile-missing',
            'Finish setting up your Ksri profile first.');
        }
        var current = usernameFormatOk(profile.username) ? profile.username : '';
        var checkCurrent = (current && current !== handle)
          ? usernameServerGet(fs.doc(F._db, 'usernames', current))
          : Promise.resolve(null);
        return checkCurrent.then(function (currentSnap) {
          if (currentSnap && currentSnap.exists() &&
              (currentSnap.data() || {}).uid === me) {
            throw usernameError('username/already-has',
              'You already have @' + current + '.', { current: current });
          }
          return usernameCreateClaimDoc(handleRef, handle, me)
            .then(function () { return usernamePointProfile(profileRef, handle); })
            .then(function () { return { handle: handle }; });
        });
      });
    });
  }
  function changeUsernameSequential(oldHandle, newHandle) {
    var fs = F._fns.fs;
    var me = F.user.uid;
    var newRef = fs.doc(F._db, 'usernames', newHandle);
    var oldRef = fs.doc(F._db, 'usernames', oldHandle);
    var profileRef = fs.doc(F._db, 'users', me);
    return usernameServerGet(newRef).then(function (newSnap) {
      if (newSnap.exists()) {
        if ((newSnap.data() || {}).uid === me) {
          throw usernameError('username/already-yours',
            '@' + newHandle + ' is already yours.');
        }
        throw usernameError('username/taken', '@' + newHandle + ' is taken.');
      }
      return usernameServerGet(oldRef).then(function (oldSnap) {
        if (!oldSnap.exists() || (oldSnap.data() || {}).uid !== me) {
          throw usernameError('username/not-yours',
            '@' + oldHandle + ' is not confirmed as yours.');
        }
        var createdAtMs = usernameTimestampMs((oldSnap.data() || {}).createdAt);
        var untilMs = createdAtMs
          ? createdAtMs + USERNAME_CHANGE_COOLDOWN_MS : 0;
        if (untilMs && Date.now() < untilMs) {
          throw usernameError('username/cooldown',
            'You can change your username once every 30 days.',
            { untilMs: untilMs });
        }
        return usernameServerGet(profileRef).then(function (profileSnap) {
          var profile = profileSnap.exists() ? (profileSnap.data() || {}) : null;
          if (!profile) {
            throw usernameError('username/profile-missing',
              'Finish setting up your Ksri profile first.');
          }
          if (profile.username !== oldHandle) {
            throw usernameError('username/not-yours',
              'Your profile username has changed — reopen Username settings.');
          }
          return usernameCreateClaimDoc(newRef, newHandle, me)
            .then(function () {
              return usernamePointProfile(profileRef, newHandle);
            })
            .then(function () {
              /* Releasing the old handle is last: if it fails or
                 times out the change still stands and the old doc
                 is an orphan owned by me (claiming it again would
                 repair the pointer back). Report it, don't hide it. */
              return usernameWriteTimeout(fs.deleteDoc(oldRef),
                'username/unconfirmed',
                'Releasing @' + oldHandle + ' was not confirmed yet.')
                .then(function () {
                  return { handle: newHandle, released: oldHandle };
                }, function () {
                  return { handle: newHandle, released: oldHandle,
                    releasePending: true };
                });
            });
        });
      });
    });
  }
  /* Transaction first, sequential fallback for transport-level
     failures only. Coded username/* outcomes, permission-denied,
     unauthenticated and resource-exhausted are final answers —
     retrying them through another path would only muddy them. */
  function runUsernameWrite(txFn, seqFn) {
    function attempt(n) {
      return usernameWriteTimeout(txFn(), 'username/unconfirmed',
        'That was not confirmed yet.').catch(function (err) {
        var code = usernameErrCode(err);
        if (code.indexOf('username/') === 0 ||
            code === 'permission-denied' ||
            code === 'unauthenticated' ||
            code === 'resource-exhausted') throw err;
        if ((code === 'aborted' || code === 'unavailable' ||
             code === 'deadline-exceeded') && n < 1) {
          return new Promise(function (resolve) {
            setTimeout(resolve, 700);
          }).then(function () { return attempt(n + 1); });
        }
        return seqFn();
      });
    }
    return attempt(0);
  }
  /* One usernames/{handle} doc, or null. Permission-denied (rules
     not published yet) propagates so the UI can say so honestly. */
  F.getUsername = function (handle) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to use usernames.'));
    if (!usernameFormatOk(handle)) return Promise.resolve(null);
    var fs = F._fns.fs;
    return resilientRead('Checking the username', function () {
      return fs.getDoc(fs.doc(F._db, 'usernames', handle));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data() || {};
      return {
        handle: handle,
        uid: data.uid || null,
        createdAtMs: usernameTimestampMs(data.createdAt)
      };
    });
  };
  /* Claim a handle nobody owns yet. Resolves { handle } (with
     alreadyYours when a retry finds the claim already landed).
     Rejects username/taken (race loser included — the transaction
     re-reads and aborts), username/already-has (profile already
     owns a different confirmed handle), username/profile-missing,
     or the raw Firestore error (permission-denied until the rules
     are published, unavailable offline). */
  function claimUsernameTx(handle) {
    var fs = F._fns.fs;
    var me = F.user.uid;
    return fs.runTransaction(F._db, function (tx) {
      var handleRef = fs.doc(F._db, 'usernames', handle);
      var profileRef = fs.doc(F._db, 'users', me);
      return tx.get(handleRef).then(function (handleSnap) {
        return tx.get(profileRef).then(function (profileSnap) {
          var profile = profileSnap.exists() ? (profileSnap.data() || {}) : null;
          var current = profile && usernameFormatOk(profile.username)
            ? profile.username : '';
          var checkCurrent = (current && current !== handle)
            ? tx.get(fs.doc(F._db, 'usernames', current))
            : Promise.resolve(null);
          return checkCurrent.then(function (currentSnap) {
            if (handleSnap.exists()) {
              var owner = (handleSnap.data() || {}).uid;
              if (owner !== me) {
                throw usernameError('username/taken',
                  '@' + handle + ' is taken.');
              }
              /* Already mine (e.g. a retry after a lost ack): repair
                 the profile pointer if needed, claim nothing new. */
              if (profile && profile.username !== handle) {
                tx.update(profileRef, { username: handle });
              }
              return { handle: handle, alreadyYours: true };
            }
            if (!profile) {
              /* Never mint an identity-less profile doc (the
                 updateLastSeen lesson): setup must run first. */
              throw usernameError('username/profile-missing',
                'Finish setting up your Ksri profile first.');
            }
            if (currentSnap && currentSnap.exists() &&
                (currentSnap.data() || {}).uid === me) {
              throw usernameError('username/already-has',
                'You already have @' + current + '.',
                { current: current });
            }
            tx.set(handleRef, { uid: me, createdAt: fs.serverTimestamp() });
            tx.update(profileRef, { username: handle });
            return { handle: handle };
          });
        });
      });
    });
  }
  F.claimUsername = function (handle) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to claim a username.'));
    if (!usernameFormatOk(handle)) {
      return Promise.reject(usernameError('username/invalid',
        'That username format is not allowed.'));
    }
    if (typeof F._fns.fs.runTransaction !== 'function') {
      return claimUsernameSequential(handle);
    }
    return runUsernameWrite(
      function () { return claimUsernameTx(handle); },
      function () { return claimUsernameSequential(handle); });
  };
  /* Change handles atomically: create the new doc, move the
     profile pointer, delete the old doc — one transaction, so
     the old handle is freed immediately on commit and kept on
     any failure. Cooldown: the current handle must be at least
     30 days old (its createdAt); a missing createdAt allows the
     change (anti-churn, not a security boundary). */
  function changeUsernameTx(oldHandle, newHandle) {
    var fs = F._fns.fs;
    var me = F.user.uid;
    return fs.runTransaction(F._db, function (tx) {
      var newRef = fs.doc(F._db, 'usernames', newHandle);
      var oldRef = fs.doc(F._db, 'usernames', oldHandle);
      var profileRef = fs.doc(F._db, 'users', me);
      return tx.get(newRef).then(function (newSnap) {
        return tx.get(oldRef).then(function (oldSnap) {
          return tx.get(profileRef).then(function (profileSnap) {
            if (newSnap.exists()) {
              if ((newSnap.data() || {}).uid === me) {
                throw usernameError('username/already-yours',
                  '@' + newHandle + ' is already yours.');
              }
              throw usernameError('username/taken',
                '@' + newHandle + ' is taken.');
            }
            if (!oldSnap.exists() || (oldSnap.data() || {}).uid !== me) {
              throw usernameError('username/not-yours',
                '@' + oldHandle + ' is not confirmed as yours.');
            }
            var profile = profileSnap.exists() ? (profileSnap.data() || {}) : null;
            if (!profile) {
              throw usernameError('username/profile-missing',
                'Finish setting up your Ksri profile first.');
            }
            if (profile.username !== oldHandle) {
              throw usernameError('username/not-yours',
                'Your profile username has changed — reopen Username settings.');
            }
            var createdAtMs = usernameTimestampMs((oldSnap.data() || {}).createdAt);
            var untilMs = createdAtMs
              ? createdAtMs + USERNAME_CHANGE_COOLDOWN_MS : 0;
            if (untilMs && Date.now() < untilMs) {
              throw usernameError('username/cooldown',
                'You can change your username once every 30 days.',
                { untilMs: untilMs });
            }
            tx.set(newRef, { uid: me, createdAt: fs.serverTimestamp() });
            tx.update(profileRef, { username: newHandle });
            tx.delete(oldRef);
            return { handle: newHandle, released: oldHandle };
          });
        });
      });
    });
  }
  F.changeUsername = function (oldHandle, newHandle) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to change your username.'));
    if (!usernameFormatOk(oldHandle) || !usernameFormatOk(newHandle)) {
      return Promise.reject(usernameError('username/invalid',
        'That username format is not allowed.'));
    }
    if (oldHandle === newHandle) {
      return Promise.resolve({ handle: newHandle, alreadyYours: true });
    }
    if (typeof F._fns.fs.runTransaction !== 'function') {
      return changeUsernameSequential(oldHandle, newHandle);
    }
    return runUsernameWrite(
      function () { return changeUsernameTx(oldHandle, newHandle); },
      function () { return changeUsernameSequential(oldHandle, newHandle); });
  };
  /* Exact lookup for find-people: usernames/{handle} -> uid ->
     profile, verified both ways. A claim doc whose profile no
     longer names that handle (stale/manual state) returns null
     rather than presenting a person under a handle they no
     longer hold. Resolves the profile (uid + username set) or
     null; permission-denied propagates (rules not published). */
  F.findUserByUsername = function (handle) {
    if (!usernameFormatOk(handle)) return Promise.resolve(null);
    return F.getUsername(handle).then(function (doc) {
      if (!doc || !doc.uid) return null;
      return F.getUserProfile(doc.uid).then(function (profile) {
        if (!profile || profile.username !== handle) return null;
        profile.uid = profile.uid || doc.uid;
        profile.username = handle;
        return profile;
      });
    });
  };
  /* ===== USERNAME-HANDLES END ===== */

  /* ===== CHANNELS BEGIN (www/channels.js, docs/CHANNELS.md) =====
     Real broadcast channels. Model:
       channels/{id}            { name, description, icon (small
                                  data URL or null), color,
                                  visibility ('public'|'private'),
                                  ownerUid, admins [uids incl.
                                  owner], followers [uids],
                                  followerListVisible (bool),
                                  lastPostPreview, lastPostAt,
                                  createdAt, updatedAt }
       channels/{id}/followers/{uid} { uid, displayName, joinedAt }
       channels/{id}/posts/{id} { authorUid, authorName, type
                                  ('text'|'photo'|'voice'|'poll'),
                                  text, dataUrl (inline, <=900k
                                  stored chars), voiceSecs, poll
                                  {question, options[{text}]},
                                  pollVotes {uid: optionIndex},
                                  reactions {uid: emoji},
                                  createdAt }
       channels/{id}/private/invite { token, updatedBy, updatedAt }
       channels/{id}/joinRequests/{uid} { uid, token, displayName,
                                  status:'pending', createdAt }
     The owner is an admin, never a follower doc, so the follower
     count is exactly the followers subcollection. The `followers`
     array on the channel doc is a mirror written in the SAME
     batch as the follower doc: the read rule and the my-channels
     queries need a resource.data field to prove (chat
     participants shape), and a get() on a per-row follower doc
     would make list queries unprovable (the statuses lesson).
     Only admins create posts; followers/admins react and vote by
     writing only their own reactions.<uid> / pollVotes.<uid> key.
     Until the updated firestore.rules are published every call
     below rejects permission-denied and channels.js shows the
     honest rules-pending state — nothing is faked locally. */
  var CHANNEL_COLORS = ['#BC6C4A', '#128C7E', '#7C4DFF', '#FF7043',
    '#29B6F6', '#EC407A', '#FFA000', '#00ACC1'];
  function channelText(v, max) {
    var s = String(v == null ? '' : v).replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function channelBody(v, max) {
    var s = String(v == null ? '' : v).trim();
    return s.length > max ? s.slice(0, max).trim() : s;
  }
  function channelIcon(v) {
    return (typeof v === 'string' && v.length <= 150000 &&
      /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(v)) ? v : null;
  }
  function channelSettingsData(input) {
    var o = input || {};
    return {
      name: channelText(o.name, 100),
      description: channelBody(o.description, 500),
      icon: channelIcon(o.icon),
      color: CHANNEL_COLORS.indexOf(o.color) !== -1 ? o.color : CHANNEL_COLORS[0],
      visibility: o.visibility === 'private' ? 'private' : 'public',
      followerListVisible: o.followerListVisible !== false
    };
  }
  function channelDocs(snap) {
    var docs = [];
    snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
    return docs;
  }

  /* Channel write resilience (2026-12-19 phone report: creating
     "AI Updates" appeared to do nothing). The create write shape
     matches the published rules exactly; the failure is
     transport-level — addDoc/setDoc promises resolve only on
     server commit, so on a wedged Firestore connection (known
     on his phone: stuck-call queue, username claim) the promise
     hangs indefinitely and the modal sits silent. Fix, mirroring
     the username claim: client-generated ids so retries are
     idempotent (a retry reuses the same id and first checks
     whether the doc already landed as mine), a 15s timeout
     reported truthfully as channel/unconfirmed (it may still
     land; never "nothing was created"), and one retry on
     aborted/unavailable/deadline-exceeded. */
  function channelErrCode(err) {
    return String((err && err.code) || '').replace(/^firestore\//, '');
  }
  function channelUnconfirmed(what, id) {
    var e = new Error(what + ' was not confirmed yet.');
    e.code = 'channel/unconfirmed';
    if (id) e.channelId = id;
    return e;
  }
  function channelWriteTimeout(promise, what, id, track) {
    return trackedTimeout(promise,
      F._channelWriteTimeoutMs || F._writeTimeoutMs || 15000,
      function () { return channelUnconfirmed(what, id); },
      track !== false);
  }
  function channelNewId(collectionRef) {
    var fs = F._fns.fs;
    try {
      var ref = fs.doc(collectionRef);
      if (ref && ref.id) return ref.id;
    } catch (e) { /* fall through to random */ }
    var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    var id = '';
    for (var i = 0; i < 20; i++) {
      id += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return id;
  }
  function channelTransportRetryable(err) {
    var c = channelErrCode(err);
    return c === 'unavailable' || c === 'aborted' ||
      c === 'deadline-exceeded';
  }
  /* The remaining channel writes (settings, admins, invite,
     join request, reactions, votes, post delete) get the same
     timeout + one transport retry, keeping the channel/
     unconfirmed error family the UI already classifies. All are
     idempotent same-doc writes, so the retry cannot duplicate. */
  function channelResilientWrite(what, id, makePromise) {
    function attempt(isRetry) {
      return channelWriteTimeout(
        Promise.resolve().then(makePromise), what, id)
        .catch(function (err) {
          if (!isRetry && channelTransportRetryable(err)) {
            return attempt(true);
          }
          throw err;
        });
    }
    return attempt(false);
  }
  /* Optional channelId: the UI keeps one id per create attempt
     (including across an unconfirmed timeout) so retrying can
     never create a duplicate channel. */
  F.createChannel = function (input, channelId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to create a channel.'));
    var fs = F._fns.fs;
    var data = channelSettingsData(input);
    if (!data.name) return Promise.reject(new Error('Give the channel a name.'));
    var me = F.user.uid;
    data.ownerUid = me;
    data.admins = [me];
    data.followers = [];
    data.lastPostPreview = '';
    data.lastPostAt = null;
    data.createdAt = fs.serverTimestamp();
    data.updatedAt = fs.serverTimestamp();
    var id = (typeof channelId === 'string' && channelId)
      ? channelId : channelNewId(fs.collection(F._db, 'channels'));
    var ref = fs.doc(F._db, 'channels', id);
    function attempt(isRetry) {
      /* On a retry, the first write may have landed after its
         ack was lost: recognise my own channel instead of
         rewriting it (a full setDoc would be an update the
         rules rightly deny). */
      var preCheck = isRetry
        ? channelWriteTimeout(fs.getDoc(ref), 'Creating the channel', id, false)
            .then(function (snap) {
              if (snap.exists()) {
                if ((snap.data() || {}).ownerUid === me) return id;
                var taken = new Error('That channel id is already in use.');
                taken.code = 'channel/id-taken';
                throw taken;
              }
              return null;
            })
        : Promise.resolve(null);
      return preCheck.then(function (already) {
        if (already) return already;
        return channelWriteTimeout(fs.setDoc(ref, data),
          'Creating the channel', id).then(function () { return id; });
      }).catch(function (err) {
        if (!isRetry && channelTransportRetryable(err)) return attempt(true);
        if (err && !err.channelId) err.channelId = id;
        throw err;
      });
    }
    return attempt(false);
  };
  F.updateChannelSettings = function (channelId, input) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to edit a channel.'));
    var fs = F._fns.fs;
    var data = channelSettingsData(input);
    if (!data.name) return Promise.reject(new Error('Give the channel a name.'));
    data.updatedAt = fs.serverTimestamp();
    return channelResilientWrite('Saving the channel', channelId, function () {
      return fs.updateDoc(fs.doc(F._db, 'channels', channelId), data);
    });
  };
  F.setChannelAdmins = function (channelId, admins) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to change admins.'));
    var fs = F._fns.fs;
    var list = [];
    (Array.isArray(admins) ? admins : []).forEach(function (u) {
      if (typeof u === 'string' && u && list.indexOf(u) === -1) list.push(u);
    });
    return channelResilientWrite('Saving channel admins', channelId, function () {
      return fs.updateDoc(fs.doc(F._db, 'channels', channelId), {
        admins: list, updatedAt: fs.serverTimestamp()
      });
    });
  };
  /* Deleting the channel doc orphans its subcollections (Firestore
     never cascades); the posts/followers rules get() the parent,
     so orphaned docs become unreadable. See docs/CHANNELS.md. */
  /* Delete is timeout-wrapped + one transport retry, like
     create/post: a bare deleteDoc ack hangs forever on a wedged
     connection (2026-12-19 duplicate cleanup stuck on the first
     of 18 sequential deletes, no feedback, in-flight never
     reset). Deleting an already-gone doc succeeds in Firestore,
     so retrying is idempotent; a timeout reports
     channel/unconfirmed, never silence. */
  F.deleteChannel = function (channelId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to delete a channel.'));
    var fs = F._fns.fs;
    function attempt(isRetry) {
      return channelWriteTimeout(
        fs.deleteDoc(fs.doc(F._db, 'channels', channelId)),
        'Deleting the channel', channelId).catch(function (err) {
        if (!isRetry && channelTransportRetryable(err)) return attempt(true);
        throw err;
      });
    }
    return attempt(false);
  };
  F.getChannel = function (channelId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientRead('Loading the channel', function () {
      return fs.getDoc(fs.doc(F._db, 'channels', channelId));
    }).then(function (snap) {
      if (!snap.exists()) return null;
      var data = snap.data(); data._id = snap.id; return data;
    });
  };
  F.listenToChannel = function (channelId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.doc(F._db, 'channels', channelId);
    }, function (snap) {
      if (!snap.exists()) { cb(null); return; }
      var data = snap.data(); data._id = snap.id; cb(data);
    }, cb, null);
  };
  /* My channels: two branch-proving queries (admins / followers
     array-contains me), merged — the read rule is public OR admin
     OR follower, and each query proves its branch. Equality
     filters only, no orderBy, so no composite index. */
  F.listenToMyChannels = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to see channels.')); return function () {}; }
    var fs = F._fns.fs;
    var me = F.user.uid;
    var queries = [
      fs.query(fs.collection(F._db, 'channels'),
        fs.where('admins', 'array-contains', me)),
      fs.query(fs.collection(F._db, 'channels'),
        fs.where('followers', 'array-contains', me))
    ];
    var latest = [null, null];
    var failed = false;
    function emit() {
      if (failed) return;
      var byId = {};
      latest.forEach(function (docs) {
        (docs || []).forEach(function (d) { byId[d._id] = d; });
      });
      cb(Object.keys(byId).map(function (id) { return byId[id]; }));
    }
    var unsubs = queries.map(function (q, idx) {
      return listenResilient(function () { return q; },
        function (snap) {
          latest[idx] = channelDocs(snap);
          emit();
        }, function (docs, err) {
          if (!failed) { failed = true; cb([], err); }
        }, [], { permissionRetryMs: 5000 });
    });
    var stop = function () {
      unsubs.forEach(function (u) { try { u(); } catch (e) { /* ignore */ } });
    };
    F._unsubs.push(stop);
    return stop;
  };
  /* Discovery: public channels only — the where proves the public
     branch of the read rule. Bounded at 50 reads; search filters
     client-side (Firestore has no substring search). */
  F.listenToPublicChannels = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to discover channels.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'channels'),
        fs.where('visibility', '==', 'public'), fs.limit(50));
    }, function (snap) {
      cb(channelDocs(snap));
    }, cb, [], { permissionRetryMs: 5000 });
  };
  /* Follow = follower doc + followers-array mirror in ONE batch,
     so the count and the mirror can never half-land. Each write
     is independently authorised by the rules (public, or a valid
     invite join-request for private), so no getAfter cross-check
     is needed. */
  F.followChannel = function (channelId, displayName) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to follow a channel.'));
    var fs = F._fns.fs;
    var me = F.user.uid;
    var channelRef = fs.doc(F._db, 'channels', channelId);
    var followerRef = fs.doc(F._db, 'channels', channelId, 'followers', me);
    var followerData = {
      uid: me,
      displayName: channelText(displayName || F.user.displayName || 'Ksri user', 100) || 'Ksri user',
      joinedAt: fs.serverTimestamp()
    };
    var patch = {
      followers: fs.arrayUnion(me),
      updatedAt: fs.serverTimestamp()
    };
    /* Re-follow trap: if the mirror already lists me (follower doc
       lost, or a double-tap after a lost ack), arrayUnion changes
       nothing and the rules' self-follow branch — which requires
       the mirror to grow by exactly me — denies the whole batch
       as permission-denied. Check first; when already mirrored,
       only the follower doc needs (re)writing. */
    function attempt(isRetry) {
      return resilientRead('Loading the channel', function () {
        return fs.getDoc(channelRef);
      }).then(function (snap) {
      var data = snap.exists() ? (snap.data() || {}) : null;
      if (data && Array.isArray(data.followers) &&
          data.followers.indexOf(me) !== -1) {
        return channelWriteTimeout(fs.setDoc(followerRef, followerData),
          'Following the channel', channelId);
      }
      if (typeof fs.writeBatch === 'function') {
        var batch = fs.writeBatch(F._db);
        batch.update(channelRef, patch);
        batch.set(followerRef, followerData);
        return channelWriteTimeout(batch.commit(),
          'Following the channel', channelId);
      }
      return channelWriteTimeout(fs.updateDoc(channelRef, patch)
        .then(function () { return fs.setDoc(followerRef, followerData); }),
        'Following the channel', channelId);
      }).catch(function (err) {
        if (!isRetry && channelTransportRetryable(err)) {
          return attempt(true);
        }
        throw err;
      });
    }
    return attempt(false);
  };
  F.unfollowChannel = function (channelId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to unfollow a channel.'));
    var fs = F._fns.fs;
    var me = F.user.uid;
    var channelRef = fs.doc(F._db, 'channels', channelId);
    var followerRef = fs.doc(F._db, 'channels', channelId, 'followers', me);
    var patch = {
      followers: fs.arrayRemove(me),
      updatedAt: fs.serverTimestamp()
    };
    /* Mirror-image trap: if the mirror no longer lists me,
       arrayRemove changes nothing and the self-unfollow branch
       denies the batch. Then only the follower doc needs
       deleting. */
    function attempt(isRetry) {
      return resilientRead('Loading the channel', function () {
        return fs.getDoc(channelRef);
      }).then(function (snap) {
      var data = snap.exists() ? (snap.data() || {}) : null;
      if (!data || !Array.isArray(data.followers) ||
          data.followers.indexOf(me) === -1) {
        return channelWriteTimeout(fs.deleteDoc(followerRef),
          'Unfollowing the channel', channelId);
      }
      if (typeof fs.writeBatch === 'function') {
        var batch = fs.writeBatch(F._db);
        batch.update(channelRef, patch);
        batch.delete(followerRef);
        return channelWriteTimeout(batch.commit(),
          'Unfollowing the channel', channelId);
      }
      return channelWriteTimeout(fs.deleteDoc(followerRef)
        .then(function () { return fs.updateDoc(channelRef, patch); }),
        'Unfollowing the channel', channelId);
      }).catch(function (err) {
        if (!isRetry && channelTransportRetryable(err)) {
          return attempt(true);
        }
        throw err;
      });
    }
    return attempt(false);
  };
  F.listenToChannelFollowers = function (channelId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to see followers.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.collection(F._db, 'channels', channelId, 'followers');
    }, function (snap) { cb(channelDocs(snap)); },
    cb, [], { permissionRetryMs: 0 });
  };
  F.getChannelInvite = function (channelId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return resilientRead('Loading the invite link', function () {
      return fs.getDoc(fs.doc(F._db, 'channels', channelId, 'private', 'invite'));
    }).then(function (snap) { return snap.exists() ? snap.data() : null; });
  };
  F.setChannelInvite = function (channelId, invite) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to manage the invite link.'));
    var fs = F._fns.fs;
    return channelResilientWrite('Saving the invite link', channelId, function () {
      return fs.setDoc(fs.doc(F._db, 'channels', channelId, 'private', 'invite'), {
            token: (invite && invite.token) || null,
        updatedBy: F.user.uid,
        updatedAt: fs.serverTimestamp()
      });
    });
  };
  /* Token proof for a private channel, exactly like group joins:
     creating this doc validates the token against the private
     invite doc in the rules; the follow batch re-checks it. */
  F.requestChannelJoin = function (channelId, token, displayName) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to join a channel.'));
    var fs = F._fns.fs;
    return channelResilientWrite('Requesting to join', channelId, function () {
      return fs.setDoc(fs.doc(F._db, 'channels', channelId, 'joinRequests', F.user.uid), {
        uid: F.user.uid,
            token: String(token || ''),
        displayName: channelText(displayName || 'Ksri user', 100),
        status: 'pending',
        createdAt: fs.serverTimestamp()
          });
    });
  };
  F.listenToChannelPosts = function (channelId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    if (!F.user) { cb([], new Error('Sign in first to see channel posts.')); return function () {}; }
    var fs = F._fns.fs;
    return listenResilient(function () {
      return fs.query(fs.collection(F._db, 'channels', channelId, 'posts'),
        fs.orderBy('createdAt', 'desc'), fs.limit(50));
    }, function (snap) {
      cb(channelDocs(snap));
    }, cb, []);
  };
  F.createChannelPost = function (channelId, input) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to post.'));
    var fs = F._fns.fs;
    var o = input || {};
    var type = ['text', 'photo', 'voice', 'poll'].indexOf(o.type) !== -1 ? o.type : 'text';
    var poll = null;
    if (type === 'poll' && o.poll) {
      poll = {
        question: channelText(o.poll.question, 300),
        options: (Array.isArray(o.poll.options) ? o.poll.options : [])
          .slice(0, 6).map(function (opt) {
            return { text: channelText(opt && opt.text, 120) };
          }).filter(function (opt) { return opt.text; })
      };
      /* The rules require a 1-300 char question and 2-6 options;
         refuse here with a plain sentence instead of letting the
         write die as an unexplained permission-denied. */
      if (!poll.question || poll.options.length < 2) {
        return Promise.reject(new Error(
          'A poll needs a question and at least two options.'));
      }
    } else if (type === 'poll') {
      return Promise.reject(new Error(
        'A poll needs a question and at least two options.'));
    }
    var data = {
      authorUid: F.user.uid,
      authorName: channelText(o.authorName || F.user.displayName || 'Admin', 100) || 'Admin',
      type: type,
      text: channelBody(o.text, 2000),
      dataUrl: (type === 'photo' || type === 'voice') ? (o.dataUrl || null) : null,
      voiceSecs: type === 'voice'
        ? Math.max(0, Math.min(600, Math.round(Number(o.voiceSecs) || 0))) : null,
      poll: poll,
      pollVotes: {},
      reactions: {},
      createdAt: fs.serverTimestamp()
    };
    var postId = (typeof o.postId === 'string' && o.postId) ? o.postId
      : channelNewId(fs.collection(F._db, 'channels', channelId, 'posts'));
    var postRef = fs.doc(F._db, 'channels', channelId, 'posts', postId);
    function postAttempt(isRetry) {
      var preCheck = isRetry
        ? channelWriteTimeout(fs.getDoc(postRef), 'Posting', channelId, false)
            .then(function (snap) {
              return snap.exists() ? postId : null;
            })
        : Promise.resolve(null);
      return preCheck.then(function (already) {
        if (already) return already;
        return channelWriteTimeout(fs.setDoc(postRef, data),
          'Posting', channelId).then(function () { return postId; });
      }).catch(function (err) {
        if (!isRetry && channelTransportRetryable(err)) {
          return postAttempt(true);
        }
        if (err && !err.postId) err.postId = postId;
        throw err;
      });
    }
    return postAttempt(false)
      .then(function (refId) { var ref = { id: refId };
        var preview = type === 'photo' ? (data.text || 'Photo')
          : type === 'voice' ? (data.text || 'Voice note')
          : type === 'poll' ? (poll ? poll.question : 'Poll')
          : data.text;
        /* Preview is a convenience copy for list rows; if this
           second write fails the post still exists and the next
           post refreshes the preview. */
        return resilientBestEffort('Updating the channel preview', function () {
          return fs.updateDoc(fs.doc(F._db, 'channels', channelId), {
            lastPostPreview: channelText(preview, 160),
            lastPostAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp()
          });
        }).then(function () { return ref.id; }); /* preview only */
      });
  };
  F.deleteChannelPost = function (channelId, postId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to delete a post.'));
    var fs = F._fns.fs;
    return channelResilientWrite('Deleting the post', postId, function () {
      return fs.deleteDoc(fs.doc(F._db, 'channels', channelId, 'posts', postId));
    });
  };
  /* Reactions/votes write only my own dotted key; null removes it.
     The rules diff the map and refuse any other key changing. */
  F.reactToChannelPost = function (channelId, postId, emoji) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to react.'));
    var fs = F._fns.fs;
    var patch = {};
    patch['reactions.' + F.user.uid] =
      emoji ? String(emoji) : (fs.deleteField ? fs.deleteField() : null);
    return channelResilientWrite('Saving the reaction', channelId, function () {
      return fs.updateDoc(fs.doc(F._db, 'channels', channelId, 'posts', postId), patch);
    });
  };
  F.voteChannelPoll = function (channelId, postId, optionIndex) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to vote.'));
    var fs = F._fns.fs;
    var patch = {};
    /* Rules require an int option index; a fractional number
       would be denied as permission-denied. */
    patch['pollVotes.' + F.user.uid] =
      (typeof optionIndex === 'number' && isFinite(optionIndex))
        ? Math.floor(optionIndex)
        : (fs.deleteField ? fs.deleteField() : null);
    return channelResilientWrite('Saving the vote', channelId, function () {
      return fs.updateDoc(fs.doc(F._db, 'channels', channelId, 'posts', postId), patch);
    });
  };
  /* ===== CHANNELS END ===== */

  /* Start init as soon as this file loads (it is included before app.js,
     so the ready event / settled flag is available when app.js boots). */
  try { F.init(); } catch (e) { F.ready = false; F.error = e; dispatchReady(); }
  return F;
})();
