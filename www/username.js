/* ============================================================
   Ksri username handles — www/username.js

   Claim a unique @username, change it (30-day cooldown), and
   find people by exact @username. Classic script, deferred after first
   render (docs/LAZY_MODULES.md): every app global (state, openModal, toast,
   startRealChatWith, isBlockedUid, ...) is read at call time
   via window.*, with small local fallbacks so a missing bridge
   degrades honestly instead of throwing. Firestore work lives
   in the delimited username section of www/firebase.js
   (KsriFirebase.getUsername / claimUsername / changeUsername /
   findUserByUsername); the rules contract is documented in
   docs/USERNAME.md.

   Format (client, firebase.js and firestore.rules must agree):
     3–20 characters, lowercase letters / digits / underscore,
     first character a letter, no trailing underscore, no
     consecutive underscores. Input is normalised (trim, one
     leading "@" stripped, lowercased) before validation, so
     "@Hadhvik" claims @hadhvik. Reserved words (below) and any
     handle starting with "ksri" cannot be claimed.

   Honesty rules honoured here:
   - A handle is only ever shown as yours after the server
     confirms the usernames/{handle} doc is yours. Nothing is
     stored locally as a claim, so a failed/offline/rules-denied
     attempt leaves no half-claimed handle on screen.
   - Until the updated Firestore rules are published, claiming
     and searching say so plainly instead of pretending.
   - Uniqueness only: a username is NOT a verified badge and
     does not prove who someone is. No badge is rendered.
   - Signing out does not release the handle (it is bound to
     the account). Ksri has no account-deletion option yet, so
     there is currently no way to release a handle except by
     changing to a different one (which frees the old one
     immediately — see docs/USERNAME.md).
   ============================================================ */
(function (global) {
  'use strict';

  /* ---------- format contract ---------- */
  var MIN_LENGTH = 3;
  var MAX_LENGTH = 20;
  var HANDLE_RE = /^[a-z][a-z0-9_]{2,19}$/;
  var CHANGE_COOLDOWN_MS = 30 * 24 * 60 * 60 * 1000; /* 30 days */

  /* Reserved words: app/official-sounding handles nobody may
     claim, so @support can never be a stranger. Any handle
     starting with "ksri" is reserved too (checked separately).
     This list is enforced in the client; docs/USERNAME.md asks
     for the same list in firestore.rules so a modified client
     cannot claim one either. */
  var RESERVED = [
    'admin', 'administrator', 'ksri', 'support', 'help', 'official',
    'verified', 'system', 'root', 'moderator', 'mod', 'staff', 'team',
    'security', 'abuse', 'postmaster', 'webmaster', 'info', 'contact',
    'everyone', 'all', 'me', 'you', 'user', 'users', 'username',
    'null', 'undefined', 'anonymous', 'guest', 'channel', 'channels',
    'group', 'groups', 'status', 'settings', 'profile', 'login',
    'signup', 'signin', 'logout', 'delete', 'account', 'billing',
    'payments', 'privacy', 'terms', 'legal', 'copyright', 'dmca',
    'police', 'emergency', 'owner'
  ];

  function normalizeUsername(raw) {
    var s = String(raw == null ? '' : raw).trim();
    if (s.charAt(0) === '@') s = s.slice(1).trim();
    return s.toLowerCase();
  }
  function isReserved(handle) {
    return RESERVED.indexOf(handle) !== -1 || handle.indexOf('ksri') === 0;
  }
  /* Validate a raw input. Returns { ok, handle } or
     { ok:false, handle, reason, message } where message is the
     exact sentence shown to the user. */
  function validateUsername(raw) {
    var handle = normalizeUsername(raw);
    function fail(reason, message) {
      return { ok: false, handle: handle, reason: reason, message: message };
    }
    if (!handle) return fail('empty', 'Type a username first.');
    if (handle.length < MIN_LENGTH) {
      return fail('too-short',
        'Usernames are at least ' + MIN_LENGTH + ' characters.');
    }
    if (handle.length > MAX_LENGTH) {
      return fail('too-long',
        'Usernames are at most ' + MAX_LENGTH + ' characters.');
    }
    if (/[^a-z0-9_]/.test(handle)) {
      return fail('bad-chars',
        'Use only lowercase letters, numbers and underscores — no spaces, dots or hyphens.');
    }
    if (!/^[a-z]/.test(handle)) {
      return fail('bad-start', 'A username must start with a letter.');
    }
    if (/_$/.test(handle)) {
      return fail('trailing-underscore',
        'A username cannot end with an underscore.');
    }
    if (/__/.test(handle)) {
      return fail('double-underscore',
        'A username cannot have two underscores in a row.');
    }
    if (!HANDLE_RE.test(handle)) {
      return fail('bad-format',
        'Use 3–20 lowercase letters, numbers and underscores, starting with a letter.');
    }
    if (isReserved(handle)) {
      return fail('reserved',
        '@' + handle + ' is reserved and cannot be claimed. Try another name.');
    }
    return { ok: true, handle: handle };
  }
  function isValidHandle(handle) {
    return typeof handle === 'string' && validateUsername(handle).ok &&
      normalizeUsername(handle) === handle;
  }
  function formatHandle(handle) {
    return isValidHandle(handle) ? '@' + handle : '';
  }

  /* Cooldown: a change is allowed once the CURRENT handle is
     at least 30 days old (its usernames/{handle}.createdAt).
     A missing/unreadable createdAt allows the change — the
     cooldown is anti-churn, not a security boundary, and docs
     created by Ksri always carry createdAt. */
  function cooldownState(createdAtMs, nowMs) {
    var now = typeof nowMs === 'number' ? nowMs : Date.now();
    if (!createdAtMs || typeof createdAtMs !== 'number' ||
        !isFinite(createdAtMs) || createdAtMs <= 0) {
      return { canChange: true, untilMs: 0, daysLeft: 0 };
    }
    var until = createdAtMs + CHANGE_COOLDOWN_MS;
    if (now >= until) return { canChange: true, untilMs: until, daysLeft: 0 };
    return {
      canChange: false,
      untilMs: until,
      daysLeft: Math.ceil((until - now) / (24 * 60 * 60 * 1000))
    };
  }
  function dateLabel(ms) {
    try {
      return new Date(ms).toLocaleDateString(undefined,
        { day: 'numeric', month: 'short', year: 'numeric' });
    } catch (e) { return new Date(ms).toDateString(); }
  }

  var COPY = {
    rulesNeeded: 'Usernames are not available yet. This needs the updated ' +
      'Firestore rules published first (Firebase console → Firestore ' +
      'Database → Rules → paste firestore.rules → Publish). Nothing was claimed.',
    searchRulesNeeded: 'Searching by username is not available yet. This ' +
      'needs the updated Firestore rules published first (Firebase console ' +
      '→ Firestore Database → Rules → paste firestore.rules → Publish).',
    uniquenessOnly: 'A username only means nobody else can claim the same ' +
      '@name. It is not a verified badge and does not prove who someone is.',
    signOutKeeps: 'Signing out does not release your username — it stays ' +
      'with your account. Ksri has no account-deletion option yet, so ' +
      'changing to a different username is the only way to free this one.',
    changeFreesOld: 'Changing frees your old username immediately — ' +
      'anyone else could claim it straight away. There is no grace period.',
    cooldownNote: 'You can change your username once every 30 days.'
  };

  /* ---------- app-global accessors (call time only) ---------- */
  function appState() { return global.state || null; }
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
  function toast(msg) {
    if (typeof global.toast === 'function') global.toast(msg);
  }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }
  function openModal(html) {
    if (typeof global.openModal === 'function') { global.openModal(html); return; }
    var card = global.document && global.document.getElementById('modal-card');
    var modal = global.document && global.document.getElementById('modal');
    if (card && modal) {
      card.innerHTML = html;
      modal.classList.remove('hidden');
    }
  }
  function closeModal() {
    if (typeof global.closeModal === 'function') { global.closeModal(); return; }
    var modal = global.document && global.document.getElementById('modal');
    if (modal) modal.classList.add('hidden');
  }
  function myUid() {
    if (typeof global.myUid === 'function') {
      var uid = global.myUid();
      if (uid) return uid;
    }
    if (global.KsriFirebase && global.KsriFirebase.user) {
      return global.KsriFirebase.user.uid || null;
    }
    var st = appState();
    return (st && st.user && st.user.uid) || null;
  }
  /* The handle cached on the local profile. Only ever written
     after a server-confirmed claim/change or read back from the
     Firestore profile at sign-in — never from typed input. */
  function myHandle() {
    var st = appState();
    var h = st && st.user && st.user.username;
    return isValidHandle(h) ? h : '';
  }
  function settingsValue() {
    var h = myHandle();
    return h ? '@' + h : 'Claim a unique @username';
  }
  function isBlocked(uid) {
    if (typeof global.isBlockedUid === 'function') return !!global.isBlockedUid(uid);
    var st = appState();
    if (st && Array.isArray(st.blockedUsers)) {
      return st.blockedUsers.some(function (b) {
        return b && b.uid === uid && !b.deleted;
      });
    }
    return false;
  }
  function isPermissionDenied(err) {
    if (typeof global.isPermissionDenied === 'function') {
      return !!global.isPermissionDenied(err);
    }
    var s = String((err && (err.code || err.message)) || err || '');
    return /permission-denied|missing or insufficient permissions/i.test(s);
  }
  /* Truthful error classification. A rules denial must never
     masquerade as a connection problem, and a transport failure
     must never claim "nothing was claimed" when a queued write
     may still land (username/unconfirmed). Every message carries
     the real error code in a details line so a screenshot is
     diagnosable. Kinds: denied | offline | conflict | quota |
     auth | precondition | unconfirmed | unknown. */
  function classifyUsernameError(err) {
    var code = String((err && err.code) || '');
    var bare = code.replace(/^firestore\//, '');
    var details = code ? 'Details: ' + code : '';
    if (bare === 'username/unconfirmed' || bare === 'ksri/unconfirmed') {
      return { kind: 'unconfirmed', code: code, details: details,
        message: 'That was not confirmed yet — Ksri could not reach its ' +
          'server to finish. It may still go through: reopen Username ' +
          'in a minute, or tap Claim again. If it landed, Ksri will ' +
          'recognise the name as yours. Nothing is shown as yours ' +
          'until the server confirms it.' };
    }
    if (bare === 'username/unconfirmed-pointer') {
      return { kind: 'unconfirmed', code: code, details: details,
        message: 'The name is reserved for you, but finishing your ' +
          'profile did not complete. Tap Claim again with the same ' +
          'name to finish — nobody else can take it meanwhile.' };
    }
    if (isPermissionDenied(err)) {
      return { kind: 'denied', code: code, details: details,
        message: COPY.rulesNeeded };
    }
    if (bare === 'unavailable' || bare === 'deadline-exceeded') {
      return { kind: 'offline', code: code, details: details,
        message: 'Ksri could not reach its server just now, even ' +
          'though the phone looks connected. Wait a moment and try ' +
          'again.' };
    }
    if (bare === 'aborted') {
      return { kind: 'conflict', code: code, details: details,
        message: 'That clashed with another update and was rolled ' +
          'back. Try again.' };
    }
    if (bare === 'resource-exhausted') {
      return { kind: 'quota', code: code, details: details,
        message: 'Ksri has hit today\'s free server limit, so this ' +
          'cannot go through right now. Try again later today.' };
    }
    if (bare === 'unauthenticated' || bare.indexOf('auth/') === 0) {
      return { kind: 'auth', code: code, details: details,
        message: 'Your sign-in needs refreshing. Sign out and back ' +
          'in, then try again.' };
    }
    if (bare === 'failed-precondition') {
      return { kind: 'precondition', code: code, details: details,
        message: 'Ksri\'s local storage is in a bad state for this. ' +
          'Fully close Ksri, reopen it, and try again.' };
    }
    return { kind: 'unknown', code: code, details: details,
      message: 'Something unexpected went wrong' +
        (err && err.message ? ': ' + String(err.message).slice(0, 120) : '') +
        '. Try again.' };
  }
  function withDetails(message, classified) {
    return classified && classified.details
      ? message + ' (' + classified.details + ')'
      : message;
  }
  function fb() { return global.KsriFirebase || null; }

  /* ---------- claim / change screen ---------- */
  /* view.mode: loading | none | current | stale | denied | error
     'none'    — no handle yet, claim form.
     'current' — server confirms usernames/{handle} is mine.
     'stale'   — profile names a handle the server does not
                 confirm as mine; shown as unconfirmed, never
                 as a real claim, and claiming is offered.
     'denied'  — rules not published yet. */
  var view = { mode: 'loading', current: '', createdAtMs: 0, busy: false };
  var availability = { handle: '', state: 'idle', message: '' };
  var checkToken = 0;
  var checkTimer = null;

  function openUsernameSettings() {
    view = { mode: 'loading', current: '', createdAtMs: 0, busy: false };
    availability = { handle: '', state: 'idle', message: '' };
    renderUsernameSettings();
    loadOwnUsername();
  }
  function loadOwnUsername() {
    var F = fb();
    var uid = myUid();
    if (!F || !F.user || !uid || !F.getUserProfile || !F.getUsername) {
      view.mode = 'error';
      view.message = 'Sign in to Ksri first — a username belongs to your account.';
      renderUsernameSettings();
      return Promise.resolve(view);
    }
    return F.getUserProfile(uid).then(function (profile) {
      var claimed = profile && isValidHandle(profile.username)
        ? profile.username : '';
      if (!claimed) {
        view.mode = 'none'; view.current = ''; view.createdAtMs = 0;
        renderUsernameSettings();
        return view;
      }
      return F.getUsername(claimed).then(function (doc) {
        if (doc && doc.uid === uid) {
          view.mode = 'current';
          view.current = claimed;
          view.createdAtMs = doc.createdAtMs || 0;
          syncLocalHandle(claimed);
        } else {
          view.mode = 'stale';
          view.current = claimed;
          view.createdAtMs = 0;
        }
        renderUsernameSettings();
        return view;
      });
    }).catch(function (err) {
      if (isPermissionDenied(err)) {
        view.mode = 'denied';
      } else {
        view.mode = 'error';
        view.message = withDetails(
          'Could not check your username. ' +
          classifyUsernameError(err).message +
          ' Nothing was changed.',
          classifyUsernameError(err));
      }
      renderUsernameSettings();
      return view;
    });
  }
  function syncLocalHandle(handle) {
    var st = appState();
    if (st && st.user && st.user.username !== handle) {
      st.user.username = handle;
      if (typeof global.save === 'function') global.save();
    }
    if (typeof global.renderSettings === 'function') {
      try { global.renderSettings(); } catch (e) { /* settings not up */ }
    }
    if (typeof global.updateMyAvatar === 'function') {
      try { global.updateMyAvatar(); } catch (e) { /* header not up */ }
    }
  }

  function availabilityHtml() {
    if (!availability.message) return '';
    var cls = availability.state === 'free' || availability.state === 'yours'
      ? 'muted small' : 'error';
    return '<p class="' + cls + '" id="username-availability">' +
      esc(availability.message) + '</p>';
  }
  function renderUsernameSettings() {
    var head = '<h3>' + ic('user') + ' Username</h3>';
    var close = '<button class="btn-outline" style="width:100%" ' +
      'onclick="closeModal()">Close</button>';
    if (view.mode === 'loading') {
      openModal(head + '<p class="muted small">Checking your username…</p>' + close);
      return;
    }
    if (view.mode === 'denied') {
      openModal(head +
        '<p class="error">' + esc(COPY.rulesNeeded) + '</p>' +
        '<p class="muted small">' + esc(COPY.uniquenessOnly) + '</p>' + close);
      return;
    }
    if (view.mode === 'error') {
      openModal(head +
        '<p class="error">' + esc(view.message || 'Something went wrong.') + '</p>' +
        '<button class="btn-primary" onclick="openUsernameSettings()">Try again</button>' +
        close);
      return;
    }
    var currentBlock = '';
    var cooldown = cooldownState(view.createdAtMs);
    if (view.mode === 'current') {
      currentBlock =
        '<p class="small">Your username is <b>@' + esc(view.current) + '</b>' +
        (view.createdAtMs
          ? ' <span class="muted">(claimed ' + esc(dateLabel(view.createdAtMs)) + ')</span>'
          : '') + '.</p>' +
        '<p class="muted small">People can find you in New chat by typing ' +
        '<b>@' + esc(view.current) + '</b> exactly.</p>';
    } else if (view.mode === 'stale') {
      currentBlock =
        '<p class="error">Your profile mentions @' + esc(view.current) +
        ', but Ksri could not confirm that name is claimed by your ' +
        'account, so it is not shown as your username. Claim it below ' +
        'if it is free, or pick another.</p>';
    } else {
      currentBlock =
        '<p class="small">Claim a unique @username so people can find ' +
        'you without your phone number or email.</p>';
    }
    var canSubmit = !view.busy &&
      (view.mode !== 'current' || cooldown.canChange);
    var form =
      '<label>' + (view.mode === 'current' ? 'Change to' : 'Username') + '</label>' +
      '<input id="username-input" type="text" autocomplete="off" ' +
      'autocapitalize="none" spellcheck="false" maxlength="24" ' +
      'placeholder="@yourname" oninput="usernameInputChanged()">' +
      '<div id="username-availability-wrap">' + availabilityHtml() + '</div>' +
      '<p class="muted small">3–20 characters: lowercase letters, numbers ' +
      'and underscores, starting with a letter. No trailing or double ' +
      'underscores. Reserved names like @admin and @support cannot be claimed.</p>' +
      (view.mode === 'current' && !cooldown.canChange
        ? '<p class="error">You claimed @' + esc(view.current) + ' recently. ' +
          esc(COPY.cooldownNote) + ' You can change it from ' +
          esc(dateLabel(cooldown.untilMs)) + ' (' + cooldown.daysLeft +
          (cooldown.daysLeft === 1 ? ' day' : ' days') + ' to go).</p>'
        : '') +
      '<button class="btn-primary" id="username-claim-btn"' +
      (canSubmit ? '' : ' disabled') +
      ' onclick="usernameSubmitClaim()">' +
      (view.busy ? 'Working…'
        : view.mode === 'current' ? 'Change username' : 'Claim username') +
      '</button>';
    openModal(head + currentBlock + form +
      '<p class="muted small">' + esc(COPY.cooldownNote) + ' ' +
      esc(COPY.changeFreesOld) + '</p>' +
      '<p class="muted small">' + esc(COPY.uniquenessOnly) + '</p>' +
      '<p class="muted small">' + esc(COPY.signOutKeeps) + '</p>' + close);
  }

  function setAvailability(handle, state, message) {
    availability = { handle: handle, state: state, message: message };
    var wrap = global.document &&
      global.document.getElementById('username-availability-wrap');
    if (wrap) wrap.innerHTML = availabilityHtml();
  }
  function usernameInputChanged() {
    var input = global.document &&
      global.document.getElementById('username-input');
    var raw = input ? input.value : '';
    var v = validateUsername(raw);
    if (checkTimer) { global.clearTimeout(checkTimer); checkTimer = null; }
    if (!normalizeUsername(raw)) {
      setAvailability('', 'idle', '');
      return;
    }
    if (!v.ok) {
      setAvailability(v.handle, 'invalid', v.message);
      return;
    }
    if (view.mode === 'current' && v.handle === view.current) {
      setAvailability(v.handle, 'yours', '@' + v.handle + ' is already yours.');
      return;
    }
    setAvailability(v.handle, 'checking', 'Checking @' + v.handle + '…');
    var token = ++checkToken;
    checkTimer = global.setTimeout(function () {
      checkAvailability(v.handle, token);
    }, 450);
  }
  /* Availability leaks nothing beyond taken/free: the owner uid
     from the doc is never rendered here. */
  function checkAvailability(handle, token) {
    var F = fb();
    if (!F || !F.getUsername) {
      setAvailability(handle, 'error',
        'Sign in to Ksri to check a username.');
      return Promise.resolve(availability);
    }
    return F.getUsername(handle).then(function (doc) {
      if (token !== undefined && token !== checkToken) return availability;
      if (!doc) {
        setAvailability(handle, 'free',
          '@' + handle + ' is available. Claiming is what reserves it — ' +
          'someone else could take it first.');
      } else if (doc.uid === myUid()) {
        setAvailability(handle, 'yours', '@' + handle + ' is already yours.');
      } else {
        setAvailability(handle, 'taken',
          '@' + handle + ' is taken. Try another name.');
      }
      return availability;
    }).catch(function (err) {
      if (token !== undefined && token !== checkToken) return availability;
      if (isPermissionDenied(err)) {
        setAvailability(handle, 'denied', COPY.rulesNeeded);
      } else {
        var classified = classifyUsernameError(err);
        setAvailability(handle, 'error',
          withDetails('Could not check @' + handle + '. ' +
            classified.message, classified));
      }
      return availability;
    });
  }

  function usernameSubmitClaim() {
    var input = global.document &&
      global.document.getElementById('username-input');
    var v = validateUsername(input ? input.value : '');
    if (!v.ok) {
      setAvailability(v.handle, 'invalid', v.message);
      toastError(v.message);
      return Promise.resolve(false);
    }
    if (view.mode === 'current' && v.handle === view.current) {
      setAvailability(v.handle, 'yours', '@' + v.handle + ' is already yours.');
      return Promise.resolve(false);
    }
    if (view.mode === 'current') {
      var cooldown = cooldownState(view.createdAtMs);
      if (!cooldown.canChange) {
        var msg = 'You can change your username from ' +
          dateLabel(cooldown.untilMs) + ' — once every 30 days.';
        setAvailability(v.handle, 'cooldown', msg);
        toastError(msg);
        return Promise.resolve(false);
      }
    }
    var F = fb();
    if (!F || !F.user || !F.claimUsername) {
      toastError('Sign in to Ksri first — a username belongs to your account.');
      return Promise.resolve(false);
    }
    view.busy = true;
    renderUsernameSettings();
    var typed = v.handle;
    var action = view.mode === 'current' && F.changeUsername
      ? F.changeUsername(view.current, typed)
      : F.claimUsername(typed);
    return Promise.resolve(action).then(function () {
      view.busy = false;
      syncLocalHandle(typed);
      toast('Your username is now @' + typed);
      /* Re-read from the server so the screen shows the confirmed
         claim (and its real claimed date), not local optimism. */
      view = { mode: 'loading', current: '', createdAtMs: 0, busy: false };
      availability = { handle: '', state: 'idle', message: '' };
      renderUsernameSettings();
      return loadOwnUsername().then(function () { return true; });
    }).catch(function (err) {
      view.busy = false;
      var code = err && err.code;
      if (code === 'username/taken') {
        /* Lost the race (or it was taken all along): the old
           handle, if any, is untouched — the transaction aborted. */
        renderUsernameSettings();
        setAvailability(typed, 'taken',
          '@' + typed + ' was just taken by someone else. Try another name.' +
          (view.mode === 'current'
            ? ' Your current username @' + view.current + ' is unchanged.' : ''));
        toastError('@' + typed + ' is taken.');
      } else if (code === 'username/cooldown') {
        renderUsernameSettings();
        setAvailability(typed, 'cooldown',
          'You can change your username from ' +
          dateLabel(err.untilMs || cooldownState(view.createdAtMs).untilMs) +
          ' — once every 30 days.');
      } else if (code === 'username/already-has' ||
                 code === 'username/already-yours' ||
                 code === 'username/not-yours') {
        /* Server state moved under this screen (another phone, a
           retry): re-read and show the confirmed truth. */
        toastError('Your username state changed — showing the current one.');
        view = { mode: 'loading', current: '', createdAtMs: 0, busy: false };
        renderUsernameSettings();
        loadOwnUsername();
      } else if (isPermissionDenied(err)) {
        view.mode = 'denied';
        renderUsernameSettings();
      } else if (code === 'username/profile-missing') {
        renderUsernameSettings();
        setAvailability(typed, 'error',
          'Finish setting up your Ksri profile first, then claim a username.');
      } else {
        var classified = classifyUsernameError(err);
        renderUsernameSettings();
        setAvailability(typed, 'error',
          withDetails('Could not claim @' + typed + '. ' +
            classified.message +
            (classified.kind === 'unconfirmed' ? ''
              : ' Nothing was claimed' +
                (view.mode === 'current'
                  ? ' and @' + view.current + ' is still yours.' : '.')),
            classified));
      }
      return false;
    });
  }

  /* ---------- find people by exact @username ---------- */
  var pendingResult = null; /* {uid, name, handle} */
  var searchToken = 0;

  /* Called from the existing find-people flow (openRealNewChat /
     searchRealUser in app.js) when the input starts with "@".
     Renders into the same results box; exact match only. */
  function searchUsernameExact(raw, boxId) {
    var box = global.document &&
      global.document.getElementById(boxId || 'real-search-results');
    var v = validateUsername(raw);
    pendingResult = null;
    if (!v.ok) {
      if (box) {
        box.innerHTML = '<p class="error">' + esc(v.message) +
          ' Usernames are exact — check the spelling.</p>';
      }
      return Promise.resolve(null);
    }
    var handle = v.handle;
    if (box) box.innerHTML = '<p class="muted small">Searching @' + esc(handle) + '…</p>';
    var F = fb();
    if (!F || !F.findUserByUsername) {
      if (box) {
        box.innerHTML = '<p class="error">Sign in to Ksri to search by username.</p>';
      }
      return Promise.resolve(null);
    }
    var token = ++searchToken;
    return F.findUserByUsername(handle).then(function (profile) {
      if (token !== searchToken) return null;
      if (!profile || !profile.uid) {
        if (box) {
          box.innerHTML = '<p class="muted">No Ksri user found for <b>@' +
            esc(handle) + '</b>. Usernames are exact — check the spelling, ' +
            'or ask them to claim that name first.</p>';
        }
        return null;
      }
      var name = profile.displayName || '@' + handle;
      pendingResult = { uid: profile.uid, name: name, handle: handle };
      if (box) box.innerHTML = usernameResultHtml(profile, handle);
      return profile;
    }).catch(function (err) {
      if (token !== searchToken) return null;
      if (box) {
        var classified = classifyUsernameError(err);
        box.innerHTML = '<p class="error">' + esc(isPermissionDenied(err)
          ? COPY.searchRulesNeeded
          : withDetails('Search failed. ' + classified.message,
              classified)) + '</p>';
      }
      return null;
    });
  }
  function usernameResultHtml(profile, handle) {
    var name = profile.displayName || '@' + handle;
    if (profile.uid === myUid()) {
      return '<p class="muted small">That is you (@' + esc(handle) + ') 🙂</p>';
    }
    if (isBlocked(profile.uid)) {
      /* Block respect: no silent add/chat; unblocking is its own
         deliberate tap, same as the QR confirm screen. */
      return '<div class="username-result">' +
        '<p class="error">You blocked ' + esc(name) + ' (@' + esc(handle) +
        '). Chatting with them would unblock them, so Ksri will not do it silently.</p>' +
        '<div class="modal-actions">' +
        '<button class="btn-outline" onclick="closeModal()">Keep blocked</button>' +
        '<button class="btn-primary" onclick="usernameUnblockAndChat()">Unblock and chat</button>' +
        '</div></div>';
    }
    return '<button class="menu-item username-result" ' +
      'onclick="usernameOpenResult()">' + ic('user') + ' ' + esc(name) +
      ' <span class="muted small">@' + esc(handle) + '</span></button>' +
      '<p class="muted small">' + esc(COPY.uniquenessOnly) + '</p>';
  }
  function usernameOpenResult() {
    if (!pendingResult) return;
    if (isBlocked(pendingResult.uid)) {
      /* Block state changed while the result was on screen. */
      var box = global.document &&
        global.document.getElementById('real-search-results');
      if (box) {
        box.innerHTML = usernameResultHtml(
          { uid: pendingResult.uid, displayName: pendingResult.name },
          pendingResult.handle);
      }
      return;
    }
    var uid = pendingResult.uid;
    var name = pendingResult.name;
    pendingResult = null;
    if (typeof global.startRealChatWith === 'function') {
      global.startRealChatWith(uid, name);
    } else {
      toastError('Sign in to Ksri to add people.');
    }
  }
  function usernameUnblockAndChat() {
    if (!pendingResult) return;
    var uid = pendingResult.uid;
    var name = pendingResult.name;
    if (typeof global.unblockUser !== 'function') {
      toastError('Unblock them in Settings → Blocked people first, then search again.');
      return;
    }
    Promise.resolve(global.unblockUser(uid, name)).then(function () {
      if (pendingResult && pendingResult.uid === uid) usernameOpenResult();
    }).catch(function () {
      if (pendingResult && pendingResult.uid === uid) usernameOpenResult();
    });
  }

  /* ---------- publish handlers for inline onclick ---------- */
  global.openUsernameSettings = openUsernameSettings;
  global.usernameInputChanged = usernameInputChanged;
  global.usernameSubmitClaim = usernameSubmitClaim;
  global.usernameOpenResult = usernameOpenResult;
  global.usernameUnblockAndChat = usernameUnblockAndChat;

  global.KsriUsername = {
    MIN_LENGTH: MIN_LENGTH,
    MAX_LENGTH: MAX_LENGTH,
    CHANGE_COOLDOWN_MS: CHANGE_COOLDOWN_MS,
    RESERVED: RESERVED.slice(),
    COPY: COPY,
    normalizeUsername: normalizeUsername,
    validateUsername: validateUsername,
    isValidHandle: isValidHandle,
    isReserved: isReserved,
    formatHandle: formatHandle,
    cooldownState: cooldownState,
    classifyUsernameError: classifyUsernameError,
    myHandle: myHandle,
    settingsValue: settingsValue,
    openUsernameSettings: openUsernameSettings,
    searchUsernameExact: searchUsernameExact,
    checkAvailability: checkAvailability,
    _internals: {
      renderUsernameSettings: renderUsernameSettings,
      loadOwnUsername: loadOwnUsername,
      usernameResultHtml: usernameResultHtml,
      getView: function () { return view; },
      getAvailability: function () { return availability; },
      getPendingResult: function () { return pendingResult; },
      setView: function (v) { view = v; }
    }
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.KsriUsername;
  }
})(typeof window !== 'undefined' ? window : globalThis);
