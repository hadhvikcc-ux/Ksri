/* Ksri — Firebase (REAL mode): real accounts + real chats.
 *
 * Loaded as a plain <script> (no bundler). It dynamically imports the
 * Firebase modular SDK from the Google CDN, so it needs internet — if
 * the CDN cannot be reached, or firebase-config.js still has placeholder
 * values, KsriFirebase.ready stays false and the app runs in DEMO MODE
 * (offline, simulated chats) exactly as before. Nothing here can break
 * demo mode: every failure ends in a graceful fallback to demo.
 *
 * Firebase JS SDK version is pinned (see FIREBASE_SDK_VERSION) so a
 * future SDK change cannot silently break the app.
 *
 * HONEST CAVEATS (also in docs/FIREBASE.md):
 * - Phone SMS uses Firebase Phone Auth with an invisible reCAPTCHA.
 *   In a Capacitor WebView (file:// origin) reCAPTCHA / app verification
 *   can fail on some devices — if it does, the real Firebase error text
 *   is shown to the user. On Android the robust fix is the
 *   @capacitor-firebase/authentication plugin (native, no reCAPTCHA);
 *   that is a future step, not done here.
 * - Firebase does NOT send 6-digit codes by email. Email sign-in is by
 *   sign-in LINK (tap the link in your inbox) or by email + password.
 *   There is deliberately no fake "email OTP" anywhere in this file.
 * - Google sign-in: on the WEB it is a popup (signInWithPopup) and
 *   needs the page's domain on Authentication → Settings → Authorized
 *   domains. On the INSTALLED Android app (file://) popups cannot
 *   complete, so the app signs in with the native Google account
 *   picker (@capacitor-firebase/authentication) and bridges the ID
 *   token in with signInWithCredential — see signInWithGoogleCredential.
 *   That native path needs the Android app registered in the Firebase
 *   console (package com.hadhvik.ksri + the SHA-1 of the fixed debug
 *   keystore android-debug.keystore) and google-services.json copied
 *   to config/google-services.json (see docs/FIREBASE.md).
 * - Email-link sign-in only works on the WEB (https). The installed
 *   Android app loads from a file:// URL, and a Firebase email link
 *   cannot complete back into a file:// page — the link opens in a
 *   browser and sign-in never finishes. sendEmailLink() therefore
 *   refuses file:// outright; on Android use email + password instead.
 *   On the web the link must also be opened on the same browser/device
 *   that requested it (the email is saved in localStorage); if it was
 *   not saved, completeEmailLink() fails with code 'ksri-need-email'
 *   so the app can ask the user to type the email and retry.
 *
 * Firestore model:
 *   users/{uid}                  { uid, displayName, bio, avatarColor,
 *                                  avatarPhoto (small data URL, ≤200 KB),
 *                                  photoVisibility ('Everyone' | 'My contacts'
 *                                  | 'Nobody'), phone, email, createdAt, lastSeen }
 *   chats/{chatId}               { participants: [uid, uid], type: 'dm' | 'group',
 *                                  name, createdAt, updatedAt, lastMessage,
 *                                  typing: { uid: true } }
 *     DM chatId is deterministic: 'dm_' + sorted uids joined with '_',
 *     so two users always find the same chat.
 *   chats/{chatId}/messages/{id} { senderId, text, type, createdAt
 *                                  (serverTimestamp), status: 'sent' |
 *                                  'delivered' | 'read', replyTo, reactions,
 *                                  edited, deleted, deletedFor: [uid] }
 *   calls/{callId}               { from, to, type: 'voice'|'video',
 *                                  status: 'ringing'|'connected'|
 *                                  'declined'|'ended', offer, answer }
 *     WebRTC signalling only — the media is peer-to-peer, never
 *     stored. calls/{callId}/candidates/{id} carries ICE candidates.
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
    _confirmation: null, /* pending phone-code confirmation */
    _recaptcha: null,
    _unsubs: [],         /* active onSnapshot unsubscribers */
    _listeners: []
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
      /* CDN unreachable / SDK failed to load: stay in demo mode. */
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
      'auth/invalid-phone-number': 'That phone number looks invalid. Use full international format, e.g. +91 98765 43210.',
      'auth/missing-phone-number': 'Enter a phone number first.',
      'auth/quota-exceeded': 'SMS quota exceeded for this project (free tier limit). Try again tomorrow.',
      'auth/captcha-check-failed': 'reCAPTCHA check failed. In the installed Android app this can happen — try the browser version, or use email sign-in instead.',
      'auth/invalid-verification-code': 'Wrong code — check the SMS and try again.',
      'auth/code-expired': 'That code expired. Ask for a new one.',
      'auth/too-many-requests': 'Too many attempts. Wait a few minutes and try again.',
      'auth/user-not-found': 'No account with that email. Create one with a password first.',
      'auth/wrong-password': 'Wrong password for that email.',
      /* Firebase SDK 13 returns auth/invalid-credential for BOTH a
         wrong password and an unknown email. It was missing from this
         map, so sign-in showed the raw SDK string
         "Firebase: Error (auth/invalid-credential)." — jargon the user
         cannot read. */
      'auth/invalid-credential': 'Wrong email or password. Please try again — or create an account if you are new here.',
      'auth/invalid-email': 'That email address looks invalid.',
      'auth/email-already-in-use': 'An account with that email already exists — sign in with your password instead.',
      'auth/weak-password': 'Password must be at least 6 characters.',
      'auth/invalid-verification-id': 'Verification expired — ask for a new SMS code.',
      'auth/network-request-failed': 'No internet connection. Real sign-in needs internet; demo mode works offline.',
      'ksri-need-email': 'We need the email address you used for the link — it was not saved on this device. Enter it and try again.',
      /* Google sign-in (popup on web, native account picker on Android). */
      'auth/popup-closed-by-user': 'Google sign-in was closed before it finished. Try again.',
      'auth/popup-blocked': 'Your browser blocked the Google sign-in window. Allow pop-ups for this page and try again.',
      'auth/cancelled-popup-request': 'Google sign-in was cancelled. Try again.',
      'auth/unauthorized-domain': 'This web address is not allowed for Google sign-in yet. Add it in Firebase console → Authentication → Settings → Authorized domains.',
      'auth/operation-not-supported-in-this-environment': 'Google sign-in cannot open a pop-up here — use the installed app instead.',
      'auth/account-exists-with-different-credential': 'That Google account is already registered with a different sign-in method. Sign in with that method first.',
      'auth/credential-already-in-use': 'That Google account is already linked to another Ksri account.'
    };
    /* Codes that keep their raw code in parentheses after the plain
       sentence: these are the ones a failed phone-SMS send can hit,
       and the code IS the diagnosis (e.g. auth/invalid-app-credential
       means the WebView reCAPTCHA check was rejected by Firebase).
       Everything in `map` above returns its sentence exactly as
       written; only the codes listed here get the suffix. */
    var diagMap = {
      'auth/invalid-app-credential': 'The phone check did not pass in this app — the app could not prove itself to Firebase.',
      'auth/web-storage-unsupported': 'This device cannot store the sign-in session, so phone sign-in cannot start here.',
      'auth/app-not-authorized': 'This app is not authorised to sign in with this project — check the app registration in the Firebase console.',
      'auth/internal-error': 'Something went wrong on Firebase\u2019s side. Try again in a moment.'
    };
    if (map[code]) return map[code];
    if (diagMap[code]) return diagMap[code] + ' (' + code + ')';
    return friendlyAuthFallback(err, code);
  }
  /* Fallback for error codes with no specific sentence: NEVER surface
     a raw SDK message. SDK messages read like
     "Firebase: Error (auth/invalid-credential)." — technical jargon
     that renders as "something message unreadable" on the phone.
     Strip the wrapper; unknown auth codes get one plain sentence
     PLUS the raw code in parentheses, so the next failed send names
     its own cause on the OTP screen instead of hiding it. Anything
     else is trimmed to one short line. */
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
    return Promise.reject(new Error('Firebase is not ready yet — check your connection and try again, or use demo mode.'));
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

  /* Real SMS code. Needs a #recaptcha-container element in the page. */
  F.sendPhoneCode = function (phone) {
    if (!F._fns) return notInitialised();
    var auth = F._fns.auth;
    var container = document.getElementById('recaptcha-container');
    if (!container) return Promise.reject(new Error('reCAPTCHA container missing from the page.'));
    if (!F._recaptcha) {
      try {
        F._recaptcha = new auth.RecaptchaVerifier(F._auth, 'recaptcha-container', { size: 'invisible' });
      } catch (e) {
        return Promise.reject(e);
      }
    }
    return withTimeout(auth.signInWithPhoneNumber(F._auth, phone, F._recaptcha).then(function (confirmation) {
      F._confirmation = confirmation;
      return true;
    }).catch(function (err) {
      /* A stale verifier can poison the next attempt — drop it so the
         user can retry cleanly. */
      try { if (F._recaptcha) { F._recaptcha.clear(); } } catch (e) { /* ignore */ }
      F._recaptcha = null;
      throw err;
    }), 'SMS code request timed out — check your connection and try again.');
  };
  F.hasPendingPhoneCode = function () { return !!F._confirmation; };
  F.confirmPhoneCode = function (code) {
    if (!F._fns) return notInitialised();
    if (!F._confirmation) return Promise.reject(new Error('No SMS code was requested — tap "Send OTP" first.'));
    return F._confirmation.confirm(code).then(function (cred) {
      F.user = cred.user;
      F._confirmation = null;
      return cred.user;
    });
  };

  /* Email sign-in LINK (Firebase has no email OTP codes — this is the
     real email path). Only works on the WEB (https): the installed app
     loads from file:// and a Firebase email link can never complete
     back into a file:// page — the link opens in a browser and sign-in
     never finishes. Refuse file:// outright instead of sending a link
     that can never work. On Android use email + password instead. */
  F.sendEmailLink = function (email) {
    if (!F._fns) return notInitialised();
    var auth = F._fns.auth;
    if ((window.location.protocol || '') === 'file:' ||
        (window.location.href || '').indexOf('file://') === 0) {
      return Promise.reject(new Error('Email links need a web address — use a password on the installed app instead.'));
    }
    try { localStorage.setItem('ksri_email_for_signin', email); } catch (e) { /* ignore */ }
    return auth.sendSignInLinkToEmail(F._auth, email, {
      url: window.location.href.split('#')[0],
      handleCodeInApp: true
    });
  };
  F.isEmailLink = function () {
    if (!F._fns) return false;
    try { return F._fns.auth.isSignInWithEmailLink(F._auth, window.location.href); } catch (e) { return false; }
  };
  /* Complete a sign-in link with an EXPLICIT email (used when the email
     was not saved on this device — e.g. the link was clicked on a
     different browser than the one that requested it). */
  F.completeEmailLinkWith = function (email) {
    if (!F._fns) return notInitialised();
    var auth = F._fns.auth;
    return withTimeout(auth.signInWithEmailLink(F._auth, email, window.location.href).then(function (cred) {
      F.user = cred.user;
      try { localStorage.setItem('ksri_email_for_signin', email); } catch (e) { /* ignore */ }
      return cred.user;
    }), 'Sign-in link timed out — check your connection and try again.');
  };
  F.completeEmailLink = function () {
    var email = null;
    try { email = localStorage.getItem('ksri_email_for_signin'); } catch (e) { /* ignore */ }
    if (!email) {
      /* Do NOT fail outright: the caller (boot) asks the user to type
         the email they used and retries via completeEmailLinkWith. */
      var err = new Error('We need the email address you used — it was not saved on this device. Enter it again and request a new link.');
      err.code = 'ksri-need-email';
      return Promise.reject(err);
    }
    return F.completeEmailLinkWith(email);
  };

  /* Email + password (the Android-friendly email path). */
  F.createEmailAccount = function (email, password) {
    if (!F._fns) return notInitialised();
    return withTimeout(F._fns.auth.createUserWithEmailAndPassword(F._auth, email, password).then(function (cred) {
      F.user = cred.user;
      return cred.user;
    }), 'Account creation timed out — check your connection and try again.');
  };
  F.signInEmailPassword = function (email, password) {
    if (!F._fns) return notInitialised();
    return withTimeout(F._fns.auth.signInWithEmailAndPassword(F._auth, email, password).then(function (cred) {
      F.user = cred.user;
      return cred.user;
    }), 'Sign-in timed out — check your connection and try again.');
  };

  /* Sign in with Google (Gmail), no password.
     WEB / PREVIEW: a popup with the Google account picker. The Google
     provider must be enabled in the Firebase console, and the page's
     domain must be on Authentication → Settings → Authorized domains
     (the preview's hosted domain is NOT, so a popup there fails with
     auth/unauthorized-domain — the installed app uses the native path
     below instead, which has no domain check). */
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
    F._confirmation = null;
    if (!F._fns) { F.user = null; return Promise.resolve(); }
    return F._fns.auth.signOut(F._auth).then(function () { F.user = null; });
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
       photo was removed. */
    if (profile.avatarPhoto !== undefined) data.avatarPhoto = profile.avatarPhoto;
    if (profile.photoVisibility !== undefined) data.photoVisibility = profile.photoVisibility;
    if (!data.displayName) data.displayName = data.phone || data.email || 'Ksri user';
    return fs.setDoc(fs.doc(F._db, 'users', F.user.uid), data, { merge: true });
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
    var done = false;
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () {
        if (done) return; done = true;
        reject(new Error('Profile lookup timed out'));
      }, timeoutMs);
      fs.getDoc(fs.doc(F._db, 'users', uid)).then(function (snap) {
        if (done) return; done = true; clearTimeout(timer);
        resolve(snap.exists() ? snap.data() : null);
      }).catch(function (e) {
        if (done) return; done = true; clearTimeout(timer);
        reject(e);
      });
    });
  };
  /* Live profile listener: a one-time getUserProfile can never show a
     rename, because the cached name is used forever after. onSnapshot
     fires immediately with the current profile and again on every
     change, so names sync automatically. Same read permission as
     getUserProfile — no rules change needed. */
  F.listenToUserProfile = function (uid, cb) {
    if (!F._fns) return function () {};
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.doc(F._db, 'users', uid), function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, function (err) { cb(null, err); });
    F._unsubs.push(unsub);
    return unsub;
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
    fs.updateDoc(fs.doc(F._db, 'users', F.user.uid), { lastSeen: fs.serverTimestamp() }).catch(function () { /* no doc yet — setup writes it */ });
  };
  /* Find a real user by exact phone (+digits) or email. */
  F.findUserByContact = function (value) {
    var fs = F._fns.fs;
    var v = String(value || '').trim();
    var field = v.indexOf('@') !== -1 ? 'email' : 'phone';
    if (field === 'email') v = v.toLowerCase();
    return fs.getDocs(fs.query(fs.collection(F._db, 'users'), fs.where(field, '==', v), fs.limit(5))).then(function (snap) {
      var out = [];
      snap.forEach(function (d) { out.push(d.data()); });
      return out;
    });
  };
  /* Small directory for the group picker (rules allow any signed-in
     user to read user profiles — needed to find people). */
  F.listUsers = function (limitN) {
    var fs = F._fns.fs;
    return fs.getDocs(fs.query(fs.collection(F._db, 'users'), fs.orderBy('lastSeen', 'desc'), fs.limit(limitN || 20))).then(function (snap) {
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
      return fs.setDoc(ref, {
        participants: [F.user.uid, otherUid],
        type: 'dm',
        name: '',
        createdAt: fs.serverTimestamp(),
        updatedAt: fs.serverTimestamp(),
        lastMessage: '',
        typing: {}
      }).then(function () { return id; });
    }
    /* The rules only let participants READ a chat, and a chat that does
       not exist yet has no participants — so getDoc() on a brand-new DM
       is denied with "Missing or insufficient permissions". That denial
       does NOT mean the chat cannot be created (the create rule only
       needs the creator in `participants`), so fall through to create.
       An existing chat reads fine and is returned untouched, so opening
       it never wipes lastMessage/typing. */
    return fs.getDoc(ref).then(function (snap) {
      if (snap.exists()) return id;
      return create();
    }).catch(function () { return create(); });
  };
  F.createGroup = function (name, memberUids) {
    var fs = F._fns.fs;
    var participants = [F.user.uid];
    memberUids.forEach(function (u) { if (participants.indexOf(u) === -1) participants.push(u); });
    return fs.addDoc(fs.collection(F._db, 'chats'), {
      participants: participants,
      type: 'group',
      name: name,
      admin: F.user.uid,
      createdAt: fs.serverTimestamp(),
      updatedAt: fs.serverTimestamp(),
      lastMessage: 'Group created 🎉',
      typing: {}
    }).then(function (ref) { return ref.id; });
  };
  /* Group membership (real groups): add or remove one participant.
     The rules allow a CURRENT participant to change ONLY the
     participants list of a GROUP chat (see firestore.rules) — an
     outsider can never add themselves, and a 1:1 chat's list stays
     immutable. The app posts an "Added/Removed …" message after. */
  F.addGroupMember = function (chatId, uid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
      participants: fs.arrayUnion(uid),
      updatedAt: fs.serverTimestamp()
    });
  };
  F.removeGroupMember = function (chatId, uid) {
    if (!F._fns || !F.user) return Promise.reject(new Error('Sign in first.'));
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
      participants: fs.arrayRemove(uid),
      updatedAt: fs.serverTimestamp()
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
    return fs.updateDoc(fs.doc(F._db, 'users', F.user.uid),
      { online: !!online, lastSeen: fs.serverTimestamp() }).catch(function () { /* no doc yet — setup writes it */ });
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
    var q = fs.query(fs.collection(F._db, 'chats'),
      fs.where('participants', 'array-contains', F.user.uid));
    var unsub = fs.onSnapshot(q, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      docs.sort(function (a, b) { return tsMillis(b.updatedAt) - tsMillis(a.updatedAt); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.listenToMessages = function (chatId, cb) {
    var fs = F._fns.fs;
    var q = fs.query(fs.collection(F._db, 'chats', chatId, 'messages'),
      fs.orderBy('createdAt', 'asc'), fs.limit(500));
    var unsub = fs.onSnapshot(q, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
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
     never a silent failure. */
  F.uploadChatFile = function (chatId, file, fileId) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to send a file.'));
    var attempt = function () {
      if (!F._fns.storage || !F._storage)
        return Promise.reject(new Error('Could not send this file — file storage is not set up yet'));
      var st = F._fns.storage;
      var ref = st.ref(F._storage, 'chat-files/' + chatId + '/' + fileId + '/' + (file.name || 'file'));
      return st.uploadBytes(ref, file).then(function () { return st.getDownloadURL(ref); });
    };
    /* Wait for the storage SDK to settle first: attaching a file in
       the first second after boot must not fail just because the
       separate storage import had not finished yet. */
    return (F._storagePromise || Promise.resolve()).then(attempt, attempt);
  };
  F.sendChatMessage = function (chatId, text, extra) {
    var fs = F._fns.fs;
    var data = {
      senderId: F.user.uid,
      text: text,
      type: (extra && extra.type) || 'text',
      createdAt: fs.serverTimestamp(),
      status: 'sent',
      replyTo: (extra && extra.replyTo) || null,
      reactions: {},
      edited: false,
      deleted: false,
      deletedFor: []
    };
    if (extra && extra.dataUrl) data.dataUrl = extra.dataUrl;
    if (extra && extra.poll) data.poll = extra.poll;
    /* File attachments: name/size/type/kind, and either an inline
       data URL (small files) or a Storage download URL (big files). */
    if (extra && extra.fileName) data.fileName = extra.fileName;
    if (extra && extra.fileSize) data.fileSize = extra.fileSize;
    if (extra && extra.fileType) data.fileType = extra.fileType;
    if (extra && extra.fileKind) data.fileKind = extra.fileKind;
    if (extra && extra.fileUrl) data.fileUrl = extra.fileUrl;
    /* Voice-note length in seconds (the audio file itself carries no
       usable duration — MediaRecorder webm shows 00:00 — so the
       sender stores it and the player shows it). */
    if (extra && extra.voiceSecs) data.voiceSecs = extra.voiceSecs;
    return fs.addDoc(fs.collection(F._db, 'chats', chatId, 'messages'), data).then(function (ref) {
      var label = text;
      if (data.type === 'poll') label = '📊 Poll';
      else if (data.type === 'image') label = '📷 Photo';
      else if (data.type === 'video') label = '🎥 Video';
      else if (data.type === 'voice') label = '🎙️ Voice message';
      else if (data.type === 'file') label = '📎 ' + (data.fileName || 'File');
      return fs.updateDoc(fs.doc(F._db, 'chats', chatId), {
        lastMessage: label,
        /* Who sent it + which message — the other phones watch the
           chat list and notify on a NEW lastMessageId from someone
           else (see maybeNotifyChatMessage in app.js). The chat
           update rule only guards the participants list, so no
           rules change is needed for these two fields. */
        lastMessageBy: F.user.uid,
        lastMessageId: ref && ref.id ? ref.id : null,
        updatedAt: fs.serverTimestamp()
      });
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
  F.createCall = function (peerUid, type, offer) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    return fs.addDoc(fs.collection(F._db, 'calls'), {
      from: F.user.uid, to: peerUid, type: type || 'voice',
      status: 'ringing', offer: offer || null, answer: null,
      createdAt: fs.serverTimestamp()
    }).then(function (ref) { return ref.id; });
  };
  F.answerCall = function (callId, answer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'calls', callId), {
      answer: answer || null, status: 'connected', answeredAt: fs.serverTimestamp()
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
    return fs.updateDoc(fs.doc(F._db, 'calls', callId), { offer: offer || null });
  };
  F.updateCallAnswer = function (callId, answer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'calls', callId), { answer: answer || null });
  };
  F.declineCall = function (callId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'calls', callId), { status: 'declined' });
  };
  F.endCall = function (callId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'calls', callId), { status: 'ended', endedAt: fs.serverTimestamp() });
  };
  F.listenToCall = function (callId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.doc(F._db, 'calls', callId), function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, function (err) { cb(null, err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.listenForIncomingCalls = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var q = fs.query(fs.collection(F._db, 'calls'),
      fs.where('to', '==', F.user.uid),
      fs.where('status', '==', 'ringing'));
    var unsub = fs.onSnapshot(q, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.sendIceCandidate = function (callId, candidate) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    var c = (candidate && candidate.toJSON) ? candidate.toJSON() : candidate;
    return fs.addDoc(fs.collection(F._db, 'calls', callId, 'candidates'), {
      from: F.user.uid, candidate: c, createdAt: fs.serverTimestamp()
    }).then(function () { return true; });
  };
  F.listenToIceCandidates = function (callId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.collection(F._db, 'calls', callId, 'candidates'), function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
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
                                   createdAt, endedAt }
       groupCalls/{id}/pairs/{pairId}  pairId = 'pair_<a>_<b>' with the
                                   two uids sorted; { from, to, offer,
                                   answer, createdAt }
       groupCalls/{id}/pairs/{pairId}/candidates/{candId}
                                   { from, candidate, createdAt }
     Offerer rule (app.js): for a pair, the member with the
     lexicographically larger uid creates the offer, once both are
     'joined'. The other side answers any offer addressed to it. That
     gives each pair exactly one offer with no race. */
  F.createGroupCall = function (opts) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    var participants = (opts && opts.participants) || [F.user.uid];
    var members = {};
    participants.forEach(function (u) { members[u] = (u === F.user.uid) ? 'joined' : 'ringing'; });
    return fs.addDoc(fs.collection(F._db, 'groupCalls'), {
      hostUid: F.user.uid,
      groupChatId: (opts && opts.groupChatId) || null,
      groupName: (opts && opts.groupName) || 'Group',
      type: (opts && opts.type) || 'voice',
      status: 'ringing',
      participants: participants,
      members: members,
      createdAt: fs.serverTimestamp()
    }).then(function (ref) { return ref.id; });
  };
  F.updateGroupCallMember = function (groupCallId, uid, state) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    var patch = {};
    patch['members.' + uid] = state;
    return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), patch);
  };
  F.endGroupCall = function (groupCallId) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId), { status: 'ended', endedAt: fs.serverTimestamp() });
  };
  F.listenToGroupCall = function (groupCallId, cb) {
    if (!F._fns) { cb(null, new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.doc(F._db, 'groupCalls', groupCallId), function (snap) {
      cb(snap.exists() ? snap.data() : null);
    }, function (err) { cb(null, err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.listenForIncomingGroupCalls = function (cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var q = fs.query(fs.collection(F._db, 'groupCalls'),
      fs.where('participants', 'array-contains', F.user.uid),
      fs.where('status', '==', 'ringing'));
    var unsub = fs.onSnapshot(q, function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.createGroupPair = function (groupCallId, pairId, fromUid, toUid, offer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.setDoc(fs.doc(F._db, 'groupCalls', groupCallId, 'pairs', pairId), {
      from: fromUid, to: toUid, offer: offer || null, answer: null,
      createdAt: fs.serverTimestamp()
    }, { merge: true });
  };
  F.answerGroupPair = function (groupCallId, pairId, answer) {
    if (!F._fns) return notInitialised();
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'groupCalls', groupCallId, 'pairs', pairId), {
      answer: answer || null, answeredAt: fs.serverTimestamp()
    });
  };
  F.listenToGroupPairs = function (groupCallId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.collection(F._db, 'groupCalls', groupCallId, 'pairs'), function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.sendGroupPairCandidate = function (groupCallId, pairId, candidate) {
    if (!F._fns) return notInitialised();
    if (!F.user) return Promise.reject(new Error('Sign in first to call someone.'));
    var fs = F._fns.fs;
    var c = (candidate && candidate.toJSON) ? candidate.toJSON() : candidate;
    return fs.addDoc(fs.collection(F._db, 'groupCalls', groupCallId, 'pairs', pairId, 'candidates'), {
      from: F.user.uid, candidate: c, createdAt: fs.serverTimestamp()
    }).then(function () { return true; });
  };
  F.listenToGroupPairCandidates = function (groupCallId, pairId, cb) {
    if (!F._fns) { cb([], new Error('Firebase is not ready yet.')); return function () {}; }
    var fs = F._fns.fs;
    var unsub = fs.onSnapshot(fs.collection(F._db, 'groupCalls', groupCallId, 'pairs', pairId, 'candidates'), function (snap) {
      var docs = [];
      snap.forEach(function (d) { var data = d.data(); data._id = d.id; docs.push(data); });
      cb(docs);
    }, function (err) { cb([], err); });
    F._unsubs.push(unsub);
    return unsub;
  };
  F.markChatRead = function (chatId) {
    var fs = F._fns.fs;
    var q = fs.query(fs.collection(F._db, 'chats', chatId, 'messages'),
      fs.orderBy('createdAt', 'desc'), fs.limit(50));
    return fs.getDocs(q).then(function (snap) {
      var batch = fs.writeBatch(F._db);
      var n = 0;
      snap.forEach(function (d) {
        var m = d.data();
        if (m.senderId !== F.user.uid && m.status !== 'read') {
          batch.update(d.ref, { status: 'read' });
          n++;
        }
      });
      return n ? batch.commit() : Promise.resolve();
    }).catch(function () { /* best effort */ });
  };
  F.setTyping = function (chatId, typing) {
    if (!F.user || !F._fns) return;
    var fs = F._fns.fs;
    var patch = {};
    patch['typing.' + F.user.uid] = !!typing;
    fs.updateDoc(fs.doc(F._db, 'chats', chatId), patch).catch(function () { /* best effort */ });
  };
  F.reactToMessage = function (chatId, msgId, emoji, on) {
    var fs = F._fns.fs;
    var patch = {};
    patch['reactions.' + emoji] = !!on;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), patch);
  };
  F.editMessage = function (chatId, msgId, text) {
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), { text: text, edited: true });
  };
  F.deleteMessageForEveryone = function (chatId, msgId) {
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), { deleted: true, text: '' });
  };
  F.deleteMessageForMe = function (chatId, msgId) {
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), {
      deletedFor: fs.arrayUnion(F.user.uid)
    });
  };
  /* Generic field update (used for real-mode poll votes). */
  F.updateMessageFields = function (chatId, msgId, patch) {
    var fs = F._fns.fs;
    return fs.updateDoc(fs.doc(F._db, 'chats', chatId, 'messages', msgId), patch);
  };

  /* Start init as soon as this file loads (it is included before app.js,
     so the ready event / settled flag is available when app.js boots). */
  try { F.init(); } catch (e) { F.ready = false; F.error = e; dispatchReady(); }
  return F;
})();
