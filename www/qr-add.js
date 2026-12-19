/* ============================================================
   Ksri QR add-contact — www/qr-add.js

   My QR code, scan-to-add, paste-a-code, decode-from-image and
   group-invite QR, built on www/qrcode-gen.js (encoder) and
   www/jsqr.js (decoder, Ksri's own implementation — see its
   header). Classic script, loads BEFORE app.js: every app
   global (state, openModal, toast, startRealChatWith, ...) is
   read at call time via window.*, with small local fallbacks so
   a missing bridge degrades honestly instead of throwing.

   Payload formats (compact, versioned, plain text so paste and
   share-sheet flows keep working):
     Add-me:  ksri://add/v1/<uid>?n=<display name>[&u=<username>][&c=<contact>]
              uid + display name, plus the owner's @username when
              they have claimed one (u=, no "@"). Phone/email are
              included ONLY when the owner turns the toggle on
              (default off). Name and username are hints for the
              confirm screen; the profile is re-fetched before
              adding, so a forged name/handle in a printed code
              cannot impersonate. Back-compatible both ways: old
              codes (no u=) parse as before, and old builds ignore
              the unknown u= param (their parseParams collects all
              params and reads only n/c).
     Invite:  the existing ksri://join/<chatId>/<token> link,
              unchanged — scanning it routes into the existing
              joinGroupWithLink() invite/approval flow, including
              its honest "rules not published yet" degradation.

   Safety rules honoured here:
   - Nothing is added/joined without a confirm screen.
   - A blocked person's code says so plainly; unblocking is a
     separate, deliberate tap, never silent.
   - Own code, foreign QR (URL/Wi-Fi/text), unsupported future
     versions and malformed payloads each get an honest message;
     the scanner keeps running after a foreign code.
   - Camera tracks are stopped on close, cancel, success, page
     hide, and whenever the modal leaves the DOM (backdrop tap /
     Android Back), so no stream can leak.
   ============================================================ */
(function (global) {
  'use strict';

  var ADD_PREFIX = 'ksri://add/';
  var UID_RE = /^[A-Za-z0-9_-]{4,64}$/;
  var CONTACT_TOGGLE_KEY = 'ksri_qr_include_contact';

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
  function qrIcon() {
    /* Use a dedicated QR symbol if the coordinator adds #i-qr to
       index.html; otherwise fall back to the existing target icon
       so the buttons never render blank. */
    try {
      if (global.document && global.document.querySelector &&
          global.document.querySelector('#i-qr')) return ic('qr');
    } catch (e) { /* fall through */ }
    return ic('target');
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
    qrStopCamera();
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
  function myName() {
    var st = appState();
    if (st && st.user && st.user.name) return st.user.name;
    var user = global.KsriFirebase && global.KsriFirebase.user;
    return (user && (user.displayName || user.email)) || 'Ksri user';
  }
  function myContact() {
    var st = appState();
    if (st && st.user && st.user.value) return st.user.value;
    var user = global.KsriFirebase && global.KsriFirebase.user;
    return (user && (user.phoneNumber || user.email)) || '';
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
  function initialsOf(name) {
    var parts = String(name || 'K').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return 'K';
    return parts.slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase();
  }
  function avatarHtml(name, photo) {
    if (typeof global.avatarHtml === 'function') {
      return global.avatarHtml('#BC6C4A', name, photo || null, 'lg');
    }
    if (photo) return '<div class="avatar lg"><img src="' + esc(photo) + '" alt=""></div>';
    return '<div class="avatar lg">' + esc(initialsOf(name)) + '</div>';
  }

  /* ---------- payload build / parse ---------- */
  /* Username handle shape (www/username.js owns the full rules;
     duplicated here so a malformed handle can never enter a code
     or be trusted from one). */
  var USERNAME_RE = /^[a-z][a-z0-9_]{2,19}$/;
  /* Core reserved words (full list in www/username.js): a code
     must never present @admin/@support as someone's handle. */
  var USERNAME_RESERVED = ['admin', 'administrator', 'support', 'help',
    'official', 'verified', 'system', 'root', 'moderator', 'staff',
    'team', 'security', 'abuse', 'owner'];
  function cleanUsername(u) {
    var h = String(u == null ? '' : u).trim().replace(/^@/, '').toLowerCase();
    if (!USERNAME_RE.test(h) || /_$/.test(h) || /__/.test(h)) return '';
    if (h.indexOf('ksri') === 0 || USERNAME_RESERVED.indexOf(h) !== -1) return '';
    return h;
  }
  function buildAddPayload(uid, name, contact, username) {
    if (!uid || !UID_RE.test(uid)) return null;
    var cleanName = String(name || '').trim().slice(0, 60);
    /* The name is only a hint (the profile is re-fetched on scan),
       so shrink it to keep the whole payload in a comfortably
       scannable QR version instead of failing on long or
       non-Latin names, whose percent-encoding is bulky. */
    var handle = cleanUsername(username);
    function assemble(nm) {
      var payload = ADD_PREFIX + 'v1/' + uid;
      var params = [];
      if (nm) params.push('n=' + encodeURIComponent(nm));
      if (handle) params.push('u=' + handle);
      if (contact) params.push('c=' + encodeURIComponent(String(contact).slice(0, 80)));
      if (params.length) payload += '?' + params.join('&');
      return payload;
    }
    var payload = assemble(cleanName);
    while (payload.length > 132 && cleanName.length > 1) {
      cleanName = cleanName.slice(0, -1).trim();
      payload = assemble(cleanName);
    }
    return payload;
  }
  function parseParams(query) {
    var out = {};
    String(query || '').split('&').forEach(function (pair) {
      if (!pair) return;
      var eq = pair.indexOf('=');
      var key = eq === -1 ? pair : pair.slice(0, eq);
      var value = eq === -1 ? '' : pair.slice(eq + 1);
      try { out[key] = decodeURIComponent(value.replace(/\+/g, ' ')); }
      catch (e) { out[key] = value; }
    });
    return out;
  }
  /* Parse any scanned/pasted text. Returns one of:
       { kind: 'add', uid, name, contact[, username] }
         (username key present only when a valid u= was carried,
          so pre-username payloads parse exactly as before;
          unknown params are ignored, never fatal)
       { kind: 'add-unsupported', version }
       { kind: 'invite', chatId, token, link }
       { kind: 'foreign' }                                  */
  function parseAnyPayload(text) {
    var raw = String(text == null ? '' : text).trim();
    if (!raw) return { kind: 'foreign' };
    var addMatch = raw.match(/ksri:\/\/add\/v(\d+)\/([A-Za-z0-9_-]+)(?:\?([^\s]*))?/i);
    if (addMatch) {
      var version = parseInt(addMatch[1], 10);
      if (version !== 1) return { kind: 'add-unsupported', version: version };
      var uid = addMatch[2];
      /* Strict uid shape; an over-long token must not be silently
         truncated into somebody else's id. */
      if (!UID_RE.test(uid)) return { kind: 'foreign' };
      var params = parseParams(addMatch[3] || '');
      var parsed = {
        kind: 'add',
        uid: uid,
        name: String(params.n || '').slice(0, 60),
        contact: String(params.c || '').slice(0, 80)
      };
      var handle = cleanUsername(params.u || '');
      if (handle) parsed.username = handle;
      return parsed;
    }
    if (/ksri:\/\/add\//i.test(raw)) return { kind: 'foreign' };
    var invite = null;
    if (typeof global.parseGroupInviteLink === 'function') {
      invite = global.parseGroupInviteLink(raw);
    } else {
      var m = raw.match(/(?:ksri:\/\/join\/|https?:\/\/[^\s]*?\/join\/)([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]{16,128})/i);
      if (m) invite = { chatId: m[1], token: m[2] };
    }
    if (invite && invite.chatId && invite.token) {
      return {
        kind: 'invite',
        chatId: invite.chatId,
        token: invite.token,
        link: 'ksri://join/' + encodeURIComponent(invite.chatId) + '/' +
              encodeURIComponent(invite.token)
      };
    }
    return { kind: 'foreign' };
  }

  /* Encode at level Q (good screen/print robustness); fall back
     to M, then L, only if the payload is unusually long. */
  function encodeQrSvg(text) {
    if (!global.KsriQrGen) return null;
    var levels = ['Q', 'M', 'L'];
    for (var i = 0; i < levels.length; i++) {
      try {
        var qr = global.KsriQrGen.encode(text, { ecLevel: levels[i] });
        return { svg: global.KsriQrGen.toSvg(qr, { quiet: 4 }), qr: qr };
      } catch (e) { /* try the next level down */ }
    }
    return null;
  }

  /* ---------- self-contained styles (identical to the CSS the
     coordinator may add to styles.css; injected so the feature
     still lays out correctly if that step is skipped). ---------- */
  var stylesInjected = false;
  function ensureStyles() {
    if (stylesInjected) return;
    stylesInjected = true;
    try {
      if (!global.document || !global.document.createElement) return;
      if (global.document.getElementById('ksri-qr-styles')) return;
      var style = global.document.createElement('style');
      style.id = 'ksri-qr-styles';
      style.textContent =
        '.qr-card{background:#fff;border-radius:16px;padding:12px;max-width:280px;margin:12px auto}' +
        '.qr-card svg{display:block;width:100%;height:auto}' +
        '.qr-payload{word-break:break-all;text-align:center}' +
        '.qr-video-wrap{position:relative;border-radius:16px;overflow:hidden;background:#000;max-width:340px;margin:12px auto;aspect-ratio:1}' +
        '.qr-video{width:100%;height:100%;object-fit:cover;display:block}' +
        '.qr-frame{position:absolute;inset:12%;border:3px solid rgba(255,255,255,.9);border-radius:16px;pointer-events:none}' +
        '.qr-confirm-head{display:flex;gap:14px;align-items:center;margin:8px 0}';
      (global.document.head || global.document.documentElement).appendChild(style);
    } catch (e) { /* provided CSS in styles.css still applies */ }
  }

  /* ---------- hub ---------- */
  function openQrAdd() {
    ensureStyles();
    openModal('<h3>' + qrIcon() + ' QR code</h3>' +
      '<p class="muted small">Add people without typing a phone number or email.</p>' +
      '<button class="menu-item" onclick="openMyQr()">' + ic('user') + ' My QR code</button>' +
      '<button class="menu-item" onclick="openQrScanner(\'add\')">' + ic('camera') + ' Scan a code</button>' +
      '<button class="menu-item" onclick="openQrPaste(\'add\')">' + ic('edit') + ' Paste a code</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Cancel</button>');
  }

  /* ---------- my QR code ---------- */
  function includeContact() {
    try {
      return global.localStorage &&
        global.localStorage.getItem(CONTACT_TOGGLE_KEY) === '1';
    } catch (e) { return false; }
  }
  function myUsername() {
    if (global.KsriUsername && global.KsriUsername.myHandle) {
      return cleanUsername(global.KsriUsername.myHandle());
    }
    var st = appState();
    return cleanUsername(st && st.user && st.user.username);
  }
  function myPayload() {
    return buildAddPayload(myUid(), myName(),
      includeContact() ? myContact() : '', myUsername());
  }
  function openMyQr() {
    ensureStyles();
    var uid = myUid();
    if (!uid) {
      openModal('<h3>' + qrIcon() + ' My QR code</h3>' +
        '<p class="error">Sign in to Ksri first — your QR code carries your Ksri user id.</p>' +
        '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
      return;
    }
    var payload = myPayload();
    var encoded = payload && encodeQrSvg(payload);
    if (!encoded) {
      toastError('Could not create your QR code on this device.');
      return;
    }
    var contact = myContact();
    var sharing = includeContact() && !!contact;
    openModal('<h3>' + qrIcon() + ' My QR code</h3>' +
      '<div class="qr-confirm-head">' +
      avatarHtml(myName(), (appState() && appState().user && appState().user.photo) || null) +
      '<div><div class="lbl"><b>' + esc(myName()) + '</b></div>' +
      (myUsername()
        ? '<div class="val muted small">@' + esc(myUsername()) + '</div>' : '') +
      '<div class="val muted small">Let someone scan this in Ksri to start a chat with you.</div></div></div>' +
      '<div class="qr-card">' + encoded.svg + '</div>' +
      '<p class="muted small qr-payload">' + esc(payload) + '</p>' +
      '<div class="settings-row" style="padding-left:0;padding-right:0"><div>' +
      '<div class="lbl">Include my phone/email</div>' +
      '<div class="val">' + (contact
        ? (sharing
            ? 'Anyone who scans also sees ' + esc(contact)
            : 'Off — the code contains only your name' +
              (myUsername() ? ', @username' : '') + ' and Ksri id')
        : 'No phone/email on this profile to include') + '</div></div>' +
      (contact
        ? '<div class="toggle' + (sharing ? ' on' : '') + '" onclick="qrToggleIncludeContact()"></div>'
        : '') +
      '</div>' +
      '<button class="btn-primary" onclick="qrShareMyCode()">' + ic('forward') + ' Share my code</button>' +
      '<button class="btn-outline" style="width:100%" onclick="qrCopyMyCode()">' + ic('copy') + ' Copy code text</button>' +
      '<button class="btn-outline" style="width:100%" onclick="openQrAdd()">Back</button>');
  }
  function qrToggleIncludeContact() {
    try {
      if (global.localStorage) {
        global.localStorage.setItem(CONTACT_TOGGLE_KEY, includeContact() ? '0' : '1');
      }
    } catch (e) { /* toggle still re-renders for this view */ }
    openMyQr();
  }
  function qrCopyMyCode() {
    var payload = myPayload();
    if (!payload) { toastError('Sign in to Ksri first.'); return; }
    if (global.navigator && global.navigator.clipboard &&
        global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(payload).then(function () {
        toast('Your Ksri code copied — paste it to someone to add you');
      }).catch(function () { toast('Your code: ' + payload); });
    } else {
      toast('Your code: ' + payload);
    }
  }
  function qrShareMyCode() {
    var payload = myPayload();
    if (!payload) { toastError('Sign in to Ksri first.'); return; }
    var text = 'Add me on Ksri — open Ksri → New chat → QR code → Paste a code, ' +
      'and paste this:\n' + payload;
    if (global.navigator && global.navigator.share) {
      global.navigator.share({ text: text }).catch(function () { /* cancelled */ });
    } else {
      qrCopyMyCode();
    }
  }

  /* ---------- group invite QR ---------- */
  function openGroupInviteQr(chatId) {
    ensureStyles();
    var chat = typeof global.getChat === 'function' ? global.getChat(chatId) : null;
    var groupName = chat ? chat.name : 'Group';
    if (chat && typeof global.isGroupAdmin === 'function' && !global.isGroupAdmin(chat)) {
      toastError('Only admins can manage the invite link.');
      return;
    }
    if (!global.KsriFirebase || !global.KsriFirebase.getGroupInvite) {
      toastError('Sign in to manage the invite link.');
      return;
    }
    openModal('<h3>' + qrIcon() + ' Group invite QR</h3><p class="muted small">Loading…</p>');
    global.KsriFirebase.getGroupInvite(chatId).then(function (invite) {
      var token = invite && invite.token;
      if (!token) {
        openModal('<h3>' + qrIcon() + ' Group invite QR — ' + esc(groupName) + '</h3>' +
          '<p class="small">No invite link yet. Create one first, then its QR code will appear here.</p>' +
          '<button class="btn-primary" onclick="openGroupInvite(\'' + esc(chatId).replace(/'/g, "\\'") + '\')">Create invite link</button>' +
          '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
        return;
      }
      var link = typeof global.groupInviteLink === 'function'
        ? global.groupInviteLink(chatId, token)
        : 'ksri://join/' + encodeURIComponent(chatId) + '/' + encodeURIComponent(token);
      var encoded = encodeQrSvg(link);
      if (!encoded) {
        toastError('This invite link is too long to show as a QR code — copy the link instead.');
        return;
      }
      qrInviteLinkText = link;
      openModal('<h3>' + qrIcon() + ' Join ' + esc(groupName) + '</h3>' +
        '<p class="small">Scan this in Ksri (New chat → QR code → Scan a code) to ' +
        (invite.approvalRequired
          ? 'ask to join — an admin approves each request.'
          : 'join this group straight away.') + '</p>' +
        '<div class="qr-card">' + encoded.svg + '</div>' +
        '<p class="muted small qr-payload">' + esc(link) + '</p>' +
        '<button class="btn-outline" style="width:100%" onclick="qrCopyInviteLink()">' + ic('copy') + ' Copy invite link</button>' +
        '<button class="btn-outline" style="width:100%" onclick="openGroupInvite(\'' + esc(chatId).replace(/'/g, "\\'") + '\')">Back to invite link</button>');
    }).catch(function (err) {
      var denied = typeof global.isPermissionDenied === 'function' &&
        global.isPermissionDenied(err);
      var hint = typeof global.rulesPublishHint === 'function'
        ? global.rulesPublishHint()
        : 'This needs the updated Firestore rules published first.';
      openModal('<h3>' + qrIcon() + ' Group invite QR — ' + esc(groupName) + '</h3>' +
        '<p class="error">' + (denied
          ? 'Invite links are not available yet. ' + esc(hint)
          : 'Could not load the invite link. Check your connection and try again.') + '</p>' +
        '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
    });
  }
  var qrInviteLinkText = '';
  function qrCopyInviteLink() {
    if (!qrInviteLinkText) { toast('Create an invite link first'); return; }
    if (global.navigator && global.navigator.clipboard &&
        global.navigator.clipboard.writeText) {
      global.navigator.clipboard.writeText(qrInviteLinkText).then(function () {
        toast('Invite link copied');
      }).catch(function () { toast('Invite link: ' + qrInviteLinkText); });
    } else {
      toast('Invite link: ' + qrInviteLinkText);
    }
  }

  /* ---------- routing scanned / pasted / picked text ---------- */
  var pendingAdd = null;      /* {uid, name, contact, username} on confirm */
  var confirmToken = 0;       /* guards late profile fetches */

  function handleScannedText(text, context) {
    var parsed = parseAnyPayload(text);
    if (parsed.kind === 'add') {
      if (parsed.uid === myUid()) {
        openModal('<h3>' + qrIcon() + ' That is your own code</h3>' +
          '<p class="small">Show it to someone else so they can add you — ' +
          'you cannot add yourself.</p>' +
          '<button class="btn-primary" onclick="openMyQr()">Show my QR code</button>' +
          '<button class="btn-outline" style="width:100%" onclick="openQrScanner(\'' +
            (context === 'join' ? 'join' : 'add') + '\')">Scan again</button>' +
          '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
        return parsed;
      }
      showConfirmAdd(parsed, context === 'join'
        ? 'That code adds a person, not a group — here they are:'
        : '');
      return parsed;
    }
    if (parsed.kind === 'invite') {
      showConfirmJoin(parsed, context === 'join'
        ? ''
        : 'That is a group invite code, not a person:');
      return parsed;
    }
    if (parsed.kind === 'add-unsupported') {
      openModal('<h3>' + qrIcon() + ' Update Ksri to use this code</h3>' +
        '<p class="small">This Ksri code uses a newer format (v' + parsed.version +
        ') than this version of Ksri understands. Update Ksri, then scan again.</p>' +
        '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
      return parsed;
    }
    openModal('<h3>' + qrIcon() + ' Not a Ksri code</h3>' +
      '<p class="small">That code is not a Ksri add-me or group invite code, ' +
      'so Ksri will not act on it. Scan a code shown by Ksri on the other phone.</p>' +
      '<button class="btn-primary" onclick="openQrScanner(\'' +
        (context === 'join' ? 'join' : 'add') + '\')">Scan again</button>' +
      '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
    return parsed;
  }

  function existingDmWith(uid) {
    var st = appState();
    if (!st || !Array.isArray(st.chats)) return null;
    return st.chats.find(function (c) {
      return c && c.real && !c.isGroup && c.otherUid === uid;
    }) || null;
  }

  function showConfirmAdd(parsed, note) {
    ensureStyles();
    qrStopCamera();
    pendingAdd = { uid: parsed.uid, name: parsed.name || '',
      contact: parsed.contact || '', username: parsed.username || '' };
    var token = ++confirmToken;
    renderConfirmAdd(note, 'checking');
    /* Re-fetch the real profile: the name inside a printed code
       is only a hint and must not impersonate anyone. */
    if (global.KsriFirebase && global.KsriFirebase.getUserProfile) {
      global.KsriFirebase.getUserProfile(parsed.uid).then(function (profile) {
        if (token !== confirmToken || !pendingAdd || pendingAdd.uid !== parsed.uid) return;
        if (profile && (profile.displayName || profile.phone || profile.email)) {
          pendingAdd.name = profile.displayName || profile.phone || profile.email;
          pendingAdd.photo = profile.avatarPhoto || null;
          /* The profile's handle wins over the code's hint: a
             printed code must not present someone under a handle
             they do not (or no longer) hold. */
          pendingAdd.username = cleanUsername(profile.username || '');
          renderConfirmAdd(note, 'verified');
        } else {
          renderConfirmAdd(note, 'not-found');
        }
      }).catch(function () {
        if (token !== confirmToken || !pendingAdd || pendingAdd.uid !== parsed.uid) return;
        renderConfirmAdd(note, 'unverified');
      });
    } else {
      renderConfirmAdd(note, 'unverified');
    }
  }
  function renderConfirmAdd(note, profileState) {
    if (!pendingAdd) return;
    var name = pendingAdd.name || 'Ksri user';
    var blocked = isBlocked(pendingAdd.uid);
    var existing = existingDmWith(pendingAdd.uid);
    var statusLine = '';
    if (profileState === 'checking') {
      statusLine = '<p class="muted small">Checking this code with Ksri…</p>';
    } else if (profileState === 'unverified') {
      statusLine = '<p class="muted small">Ksri could not verify this profile ' +
        '(check your connection) — the name below is the one inside the code.</p>';
    } else if (profileState === 'not-found') {
      statusLine = '<p class="error">No Ksri profile was found for this code. ' +
        'It may be an old or mistyped code, so Ksri will not add it.</p>';
    }
    var actions;
    if (profileState === 'not-found') {
      actions = '<button class="btn-outline" style="width:100%" onclick="qrAddCancel()">Close</button>';
    } else if (blocked) {
      actions =
        '<p class="error">You blocked ' + esc(name) + '. Adding them would ' +
        'unblock them, so Ksri will not do it silently.</p>' +
        '<div class="modal-actions"><button class="btn-outline" onclick="qrAddCancel()">Keep blocked</button>' +
        '<button class="btn-primary" onclick="qrAddUnblockAndAdd()">Unblock and add</button></div>';
    } else {
      actions =
        '<div class="modal-actions"><button class="btn-outline" onclick="qrAddCancel()">Cancel</button>' +
        '<button class="btn-primary" onclick="qrAddConfirm()">' +
        (existing ? 'Open chat' : 'Add and chat') + '</button></div>';
    }
    openModal('<h3>' + qrIcon() + ' Add on Ksri?</h3>' +
      (note ? '<p class="muted small">' + esc(note) + '</p>' : '') +
      '<div class="qr-confirm-head">' + avatarHtml(name, pendingAdd.photo) +
      '<div><div class="lbl"><b>' + esc(name) + '</b></div>' +
      (pendingAdd.username
        ? '<div class="val muted small">@' + esc(pendingAdd.username) +
          (profileState === 'verified' ? '' : ' (from the code, not verified)') +
          '</div>'
        : '') +
      (pendingAdd.contact
        ? '<div class="val muted small">' + esc(pendingAdd.contact) + '</div>'
        : '') +
      (existing ? '<div class="val muted small">You already have a chat with them.</div>' : '') +
      '</div></div>' + statusLine + actions);
  }
  function qrAddCancel() {
    pendingAdd = null;
    confirmToken++;
    closeModal();
  }
  function startChatWithPending() {
    if (!pendingAdd) return;
    var uid = pendingAdd.uid;
    var name = pendingAdd.name || 'Ksri user';
    pendingAdd = null;
    confirmToken++;
    if (typeof global.startRealChatWith === 'function') {
      /* Existing flow: blocked check + ensureDM + open chat. */
      global.startRealChatWith(uid, name);
      return;
    }
    if (global.KsriFirebase && global.KsriFirebase.ensureDM) {
      global.KsriFirebase.ensureDM(uid).then(function (chatId) {
        closeModal();
        if (typeof global.openChat === 'function') global.openChat(chatId);
        toast('Chat with ' + name + ' is ready');
      }).catch(function () {
        toastError('Could not start the chat. Check your connection and try again.');
      });
      return;
    }
    toastError('Sign in to Ksri to add people.');
  }
  function qrAddConfirm() {
    if (!pendingAdd) return;
    if (isBlocked(pendingAdd.uid)) {
      /* Block state changed while the confirm screen was open:
         re-render so unblocking stays a deliberate tap. */
      renderConfirmAdd('', 'verified');
      return;
    }
    startChatWithPending();
  }
  function qrAddUnblockAndAdd() {
    if (!pendingAdd) return;
    var uid = pendingAdd.uid;
    var name = pendingAdd.name || 'Ksri user';
    if (typeof global.unblockUser !== 'function') {
      toastError('Unblock them in Settings → Blocked people first, then scan again.');
      return;
    }
    /* Deliberate tap: unblock first (existing flow syncs the
       block list), then open the chat. */
    Promise.resolve(global.unblockUser(uid, name)).then(function () {
      startChatWithPending();
    }).catch(function () {
      startChatWithPending();
    });
  }

  function showConfirmJoin(parsed, note) {
    ensureStyles();
    qrStopCamera();
    pendingAdd = null;
    var chat = typeof global.getChat === 'function' ? global.getChat(parsed.chatId) : null;
    var alreadyIn = chat && chat.isGroup && Array.isArray(chat.participants) &&
      chat.participants.indexOf(myUid()) !== -1;
    if (alreadyIn) {
      openModal('<h3>' + ic('users') + ' Already in this group</h3>' +
        '<p class="small">You are already a member of ' + esc(chat.name || 'this group') + '.</p>' +
        '<button class="btn-primary" onclick="closeModal();openChat(\'' +
          esc(parsed.chatId).replace(/'/g, "\\'") + '\')">Open group</button>' +
        '<button class="btn-outline" style="width:100%" onclick="closeModal()">Close</button>');
      return;
    }
    pendingInviteLink = parsed.link;
    openModal('<h3>' + ic('users') + ' Join this group?</h3>' +
      (note ? '<p class="muted small">' + esc(note) + '</p>' : '') +
      '<p class="small">You scanned a Ksri group invite. If the group needs ' +
      'admin approval, your request waits for an admin — Ksri cannot notify ' +
      'you about the decision.</p>' +
      '<p class="muted small qr-payload">' + esc(parsed.link) + '</p>' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="qrConfirmJoin()">Join group</button></div>');
  }
  var pendingInviteLink = '';
  function qrConfirmJoin() {
    var link = pendingInviteLink;
    pendingInviteLink = '';
    if (!link) { closeModal(); return; }
    if (typeof global.joinGroupWithLink === 'function') {
      /* Existing invite/approval flow, including its honest
         handling while the updated Firestore rules are not
         published yet. */
      global.joinGroupWithLink(link);
    } else if (typeof global.openJoinGroup === 'function') {
      global.openJoinGroup();
      toast('Paste the invite link to join: ' + link);
    } else {
      toastError('Sign in to Ksri to join a group.');
    }
  }

  /* ---------- paste-a-code ---------- */
  function openQrPaste(context) {
    ensureStyles();
    qrStopCamera();
    var join = context === 'join';
    openModal('<h3>' + qrIcon() + (join ? ' Paste a group invite' : ' Paste a Ksri code') + '</h3>' +
      '<p class="muted small">' + (join
        ? 'Paste a ksri://join/… invite link someone shared with you.'
        : 'Paste a ksri://add/… code someone shared with you, or a group invite link.') + '</p>' +
      '<label>Code</label><input id="qr-paste-input" type="text" placeholder="' +
        (join ? 'ksri://join/…' : 'ksri://add/v1/…') + '">' +
      '<div class="modal-actions"><button class="btn-outline" onclick="closeModal()">Cancel</button>' +
      '<button class="btn-primary" onclick="qrSubmitPaste(\'' + (join ? 'join' : 'add') + '\')">Continue</button></div>' +
      '<button class="menu-item" onclick="openQrScanner(\'' + (join ? 'join' : 'add') + '\')">' +
        ic('camera') + ' Scan with camera instead</button>');
  }
  function qrSubmitPaste(context) {
    var input = global.document && global.document.getElementById('qr-paste-input');
    var text = input ? String(input.value || '').trim() : '';
    if (!text) { toastError('Paste a Ksri code first.'); return; }
    handleScannedText(text, context);
  }

  /* ---------- decode from a picked image ---------- */
  function qrPickImage(input, context) {
    var file = input && input.files && input.files[0];
    if (!file) return;
    decodeImageFile(file).then(function (text) {
      if (text) handleScannedText(text, context);
      else {
        toastError('No Ksri QR code was found in that image. Try a clearer, ' +
          'straight-on photo of the whole code.');
      }
    }).catch(function () {
      toastError('That image could not be read. Try another photo of the code.');
    });
    if (input) input.value = '';
  }
  function decodeImageFile(file) {
    return new Promise(function (resolve, reject) {
      if (!global.document || !global.URL || !global.URL.createObjectURL) {
        reject(new Error('image decode unavailable'));
        return;
      }
      var url = global.URL.createObjectURL(file);
      var img = new global.Image();
      img.onload = function () {
        try {
          var maxSide = 1200;
          var scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
          var canvas = global.document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
          var ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          var imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
          global.URL.revokeObjectURL(url);
          resolve(decodePixels(imageData));
        } catch (e) {
          global.URL.revokeObjectURL(url);
          reject(e);
        }
      };
      img.onerror = function () {
        global.URL.revokeObjectURL(url);
        reject(new Error('image load failed'));
      };
      img.src = url;
    });
  }
  /* BarcodeDetector (when the WebView provides it) is tried by
     the camera loop; still images go through Ksri's decoder. */
  function decodePixels(imageData) {
    if (!global.KsriQrDecode || !imageData) return null;
    var decoded = global.KsriQrDecode.decodeImageData(
      imageData.data, imageData.width, imageData.height);
    return decoded ? decoded.text : null;
  }

  /* ---------- camera scanner ---------- */
  var scanState = null; /* {stream, timer, context, busy, pausedUntil, detector} */

  function qrStopCamera() {
    if (!scanState) return;
    var state = scanState;
    scanState = null;
    if (state.timer) global.clearInterval(state.timer);
    if (state.stream) {
      state.stream.getTracks().forEach(function (track) {
        try { track.stop(); } catch (e) { /* already stopped */ }
      });
    }
    var video = global.document && global.document.getElementById('qr-video');
    if (video) {
      try { video.pause(); } catch (e) { /* ignore */ }
      video.srcObject = null;
    }
  }
  function setScanStatus(text) {
    var el = global.document && global.document.getElementById('qr-scan-status');
    if (el) el.textContent = text;
  }
  function openQrScanner(context) {
    ensureStyles();
    qrStopCamera();
    var join = context === 'join';
    openModal('<h3>' + ic('camera') + (join ? ' Scan group invite' : ' Scan a Ksri code') + '</h3>' +
      '<p class="muted small">Point the camera at the QR code on the other phone. ' +
      'Ksri only reads the code — nothing is added until you confirm.</p>' +
      '<div class="qr-video-wrap"><video id="qr-video" class="qr-video" autoplay muted playsinline></video>' +
      '<div class="qr-frame"></div></div>' +
      '<p class="muted small" id="qr-scan-status">Starting camera…</p>' +
      '<button class="btn-outline hidden" style="width:100%" id="qr-torch-btn" onclick="qrToggleTorch()">' +
        ic('zap') + ' Torch</button>' +
      '<label class="menu-item" for="qr-image-input">' + ic('image') + ' Pick a photo of a code</label>' +
      '<input id="qr-image-input" type="file" accept="image/*" class="hidden" ' +
        'onchange="qrPickImage(this,\'' + (join ? 'join' : 'add') + '\')">' +
      '<button class="menu-item" onclick="openQrPaste(\'' + (join ? 'join' : 'add') + '\')">' +
        ic('edit') + ' Paste a code instead</button>' +
      '<button class="btn-outline" style="width:100%" onclick="qrCloseScanner()">Cancel</button>');
    startCamera(join ? 'join' : 'add');
  }
  function qrCloseScanner() {
    qrStopCamera();
    closeModal();
  }
  function startCamera(context) {
    var mediaDevices = global.navigator && global.navigator.mediaDevices;
    if (!mediaDevices || !mediaDevices.getUserMedia) {
      setScanStatus('Camera is not available here — use the installed app, ' +
        'paste a code, or pick a photo of one.');
      return;
    }
    /* CAMERA is already declared for calls (injected by the CI
       workflow) and Capacitor's bridge requests the runtime
       permission when the WebView asks — same path as video
       calls, no new permission needed. */
    var constraints = {
      audio: false,
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 }
      }
    };
    mediaDevices.getUserMedia(constraints).catch(function (err) {
      if (err && (err.name === 'OverconstrainedError' || err.name === 'NotFoundError')) {
        return mediaDevices.getUserMedia({ audio: false, video: true });
      }
      throw err;
    }).then(function (stream) {
      var video = global.document && global.document.getElementById('qr-video');
      if (!video) {
        /* Modal was closed while permission was pending. */
        stream.getTracks().forEach(function (t) { t.stop(); });
        return;
      }
      scanState = {
        stream: stream, context: context, busy: false,
        pausedUntil: 0, detector: makeBarcodeDetector(), torchOn: false
      };
      video.srcObject = stream;
      var playPromise = video.play && video.play();
      if (playPromise && playPromise.catch) playPromise.catch(function () { /* autoplay */ });
      setScanStatus('Looking for a Ksri code…');
      maybeShowTorchButton(stream);
      scanState.timer = global.setInterval(scanTick, 220);
    }).catch(function (err) {
      var message;
      if (typeof global.mediaDeniedMessage === 'function') {
        message = global.mediaDeniedMessage(err, 'video');
      } else if (err && (err.name === 'NotAllowedError' || err.name === 'SecurityError')) {
        message = 'Ksri could not use your camera — permission was denied. ' +
          'Allow it in Android Settings → Apps → Ksri → Permissions → Camera, then try again.';
      } else if (err && err.name === 'NotReadableError') {
        message = 'Your camera is busy in another app — close that app and try again.';
      } else {
        message = 'Could not start the camera.';
      }
      setScanStatus(message + ' You can still paste a code or pick a photo of one below.');
    });
  }
  function makeBarcodeDetector() {
    try {
      if (typeof global.BarcodeDetector === 'function') {
        return new global.BarcodeDetector({ formats: ['qr_code'] });
      }
    } catch (e) { /* fall back to Ksri's decoder */ }
    return null;
  }
  function maybeShowTorchButton(stream) {
    try {
      var track = stream.getVideoTracks()[0];
      var caps = track && track.getCapabilities && track.getCapabilities();
      if (caps && caps.torch) {
        var btn = global.document.getElementById('qr-torch-btn');
        if (btn) btn.classList.remove('hidden');
      }
    } catch (e) { /* torch is a bonus, never a requirement */ }
  }
  function qrToggleTorch() {
    if (!scanState || !scanState.stream) return;
    var track = scanState.stream.getVideoTracks()[0];
    if (!track || !track.applyConstraints) return;
    scanState.torchOn = !scanState.torchOn;
    track.applyConstraints({ advanced: [{ torch: scanState.torchOn }] })
      .catch(function () { toast('Torch is not available on this camera.'); });
  }
  function scanTick() {
    if (!scanState) return;
    var video = global.document && global.document.getElementById('qr-video');
    var modal = global.document && global.document.getElementById('modal');
    if (!video || (modal && modal.classList && modal.classList.contains('hidden'))) {
      /* Modal dismissed via backdrop/Back without our Cancel:
         never leave the camera running. */
      qrStopCamera();
      return;
    }
    if (scanState.busy || Date.now() < scanState.pausedUntil) return;
    if (!video.videoWidth || !video.videoHeight) return;
    scanState.busy = true;
    var state = scanState;
    grabFrameText(video).then(function (text) {
      if (scanState !== state) return; /* stopped meanwhile */
      state.busy = false;
      if (!text) return;
      var parsed = parseAnyPayload(text);
      if (parsed.kind === 'foreign') {
        /* Keep scanning: the user may just be pointing at the
           wrong code. Pause briefly so the message can be read. */
        state.pausedUntil = Date.now() + 2500;
        setScanStatus('That is not a Ksri code. Point the camera at a code ' +
          'shown by Ksri on the other phone.');
        return;
      }
      var context = state.context;
      qrStopCamera();
      handleScannedText(text, context);
    }).catch(function () {
      if (scanState === state) state.busy = false;
    });
  }
  function grabFrameText(video) {
    var maxSide = 640;
    var scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    var canvas = global.document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
    canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
    var ctx = canvas.getContext('2d');
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    if (scanState && scanState.detector) {
      return scanState.detector.detect(canvas).then(function (codes) {
        if (codes && codes.length && codes[0].rawValue) return codes[0].rawValue;
        return decodePixels(ctx.getImageData(0, 0, canvas.width, canvas.height));
      }).catch(function () {
        if (scanState) scanState.detector = null; /* stop retrying a broken detector */
        return decodePixels(ctx.getImageData(0, 0, canvas.width, canvas.height));
      });
    }
    return Promise.resolve(
      decodePixels(ctx.getImageData(0, 0, canvas.width, canvas.height)));
  }
  /* Page hidden (app switched away): release the camera. The
     modal stays; reopening the scanner restarts it. */
  try {
    if (global.document && global.document.addEventListener) {
      global.document.addEventListener('visibilitychange', function () {
        if (global.document.hidden && scanState) {
          qrStopCamera();
          setScanStatus('Camera stopped while Ksri was in the background. ' +
            'Tap Cancel and scan again, or paste a code.');
        }
      });
    }
  } catch (e) { /* ignore */ }

  /* ---------- publish handlers for inline onclick ---------- */
  global.openQrAdd = openQrAdd;
  global.openMyQr = openMyQr;
  global.qrToggleIncludeContact = qrToggleIncludeContact;
  global.qrCopyMyCode = qrCopyMyCode;
  global.qrShareMyCode = qrShareMyCode;
  global.openGroupInviteQr = openGroupInviteQr;
  global.qrCopyInviteLink = qrCopyInviteLink;
  global.openQrScanner = openQrScanner;
  global.qrCloseScanner = qrCloseScanner;
  global.qrToggleTorch = qrToggleTorch;
  global.openQrPaste = openQrPaste;
  global.qrSubmitPaste = qrSubmitPaste;
  global.qrPickImage = qrPickImage;
  global.qrAddConfirm = qrAddConfirm;
  global.qrAddUnblockAndAdd = qrAddUnblockAndAdd;
  global.qrAddCancel = qrAddCancel;
  global.qrConfirmJoin = qrConfirmJoin;
  global.qrStopCamera = qrStopCamera;

  global.KsriQrAdd = {
    buildAddPayload: buildAddPayload,
    parseAnyPayload: parseAnyPayload,
    handleScannedText: handleScannedText,
    openQrAdd: openQrAdd,
    openMyQr: openMyQr,
    openQrScanner: openQrScanner,
    openGroupInviteQr: openGroupInviteQr,
    _internals: {
      renderConfirmAdd: renderConfirmAdd,
      showConfirmAdd: showConfirmAdd,
      getPendingAdd: function () { return pendingAdd; },
      isScanning: function () { return !!scanState; }
    }
  };
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = global.KsriQrAdd;
  }
})(typeof window !== 'undefined' ? window : globalThis);
