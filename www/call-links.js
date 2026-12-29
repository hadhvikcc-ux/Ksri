/* Ksri — Call links (docs/CALL_LINKS.md).
 *
 * A shareable link anyone signed in to Ksri can use to join a
 * group-call mesh (max 5, any subset — one joiner is enough),
 * WhatsApp call-link style. The link is ksri://call/<token>;
 * the token (128-bit random) is the callLinks/{token} doc id in
 * Firestore, so knowing the link is the capability. The owner
 * can reset it (new token, old revoked), revoke it, delete it,
 * and set an expiry the rules enforce. Whoever taps Start/Join
 * first hosts that session; later holders self-add to the same
 * groupCalls doc under the rules (cap, revoked, expiry and
 * blocked-host checks all re-checked server-side).
 *
 * Honest limits, stated in the UI copy too:
 * - No guest or web join. Joiners need the Ksri app signed in
 *   with Google; the link alone opens nothing in a browser.
 * - No deep-link handling exists in the app (no appUrlOpen /
 *   intent filter), so the link is pasted in Ksri under
 *   Calls → Call link → Join with a link. Sharing uses the
 *   system share sheet / clipboard, so it travels fine through
 *   WhatsApp etc. as text.
 * - Joining a call never joins a group chat, even for a link
 *   created from a group.
 * - Until the updated firestore.rules are published there is no
 *   callLinks match and every read/write is permission-denied.
 *   The UI then shows one honest needs-rules state and invents
 *   no link, list or success.
 *
 * Load order: deferred after first render
 * (docs/LAZY_MODULES.md); app.js shims cover early taps. No app globals
 * are touched at load time; esc/ic/toast/openModal/myUid/… are
 * read at call time via window.*. The call itself is started /
 * joined through app.js (startCallLinkSession / joinGroupCall)
 * so media, setup reservation and mesh wiring stay in one place.
 *
 * Browser:  window.KsriCallLinks (+ window.openCallLinks …)
 * Node:     const CL = require('./call-links.js')  (pure fns)
 */
(function (global) {
  'use strict';

  var MAX_PARTICIPANTS = 5;
  var EXPIRY_OPTIONS = [
    { key: 'never', label: 'Never expires', ms: 0 },
    { key: '1h', label: 'Expires in 1 hour', ms: 3600000 },
    { key: '24h', label: 'Expires in 24 hours', ms: 86400000 },
    { key: '7d', label: 'Expires in 7 days', ms: 604800000 }
  ];

  var COPY = {
    signIn: 'Sign in with Google to use call links.',
    needsRules: 'Call links are not available yet. This needs the ' +
      'updated Firestore rules published first (Firebase console → ' +
      'Firestore Database → Rules → paste firestore.rules → Publish).',
    noGuest: 'Anyone with this link can join the call from Ksri ' +
      'signed in with Google. There is no guest or web join — ' +
      'the link does not open a call in a browser.',
    pasteHint: 'Open Ksri → Calls → Call link → Join with a link, ' +
      'and paste this link:',
    maxPeople: 'Up to 5 people can be in the call at once.',
    groupNote: 'Joining with this link joins the call only — it ' +
      'does not add anyone to this group chat.',
    revoked: 'This call link has been revoked. Ask for a new link.',
    expired: 'This call link has expired. Ask for a new link.',
    notFound: 'That call link was not found. It may have been ' +
      'reset or deleted — ask for a new link.',
    full: 'This call already has 5 people — the most a Ksri ' +
      'group call can hold. Try again when someone leaves.',
    badLink: 'That does not look like a Ksri call link. Paste ' +
      'the whole ksri://call/… link.'
  };

  /* ---------------- pure helpers ---------------- */

  function callLinkUrl(token) {
    return 'ksri://call/' + encodeURIComponent(String(token || ''));
  }
  /* Parse a call link out of pasted text (the share message wraps
     it in instructions). Accepts ksri://call/<token> and the
     same path on an https link, in case one is ever hosted.
     Deliberately does not match ksri://join/… group invites. */
  function parseCallLink(text) {
    var m = String(text || '').match(
      /(?:ksri:\/\/call\/|https?:\/\/[^\s]*?\/call\/)([A-Za-z0-9_-]{32,64})/i);
    if (!m) return null;
    try { return { token: decodeURIComponent(m[1]) }; }
    catch (e) { return { token: m[1] }; }
  }
  function isValidToken(token) {
    return /^[A-Za-z0-9_-]{32,64}$/.test(String(token || ''));
  }
  /* 128-bit random token, hex. crypto.getRandomValues or
     nothing — a Math.random token would be guessable, so the
     caller refuses plainly when this returns null. */
  function generateToken() {
    var c = (typeof crypto !== 'undefined' && crypto) ||
      (global && global.crypto);
    if (!c || !c.getRandomValues) return null;
    var bytes = new Uint8Array(16);
    c.getRandomValues(bytes);
    var out = '';
    for (var i = 0; i < bytes.length; i++) {
      out += ('0' + bytes[i].toString(16)).slice(-2);
    }
    return out;
  }
  function linkState(link, now) {
    if (!link) return 'missing';
    if (link.revoked) return 'revoked';
    var exp = link.expiresAtMs || 0;
    if (exp && exp <= (now || Date.now())) return 'expired';
    return 'live';
  }
  function expiryLabel(link) {
    if (!link || !link.expiresAtMs) return 'Never expires';
    return 'Expires ' + new Date(link.expiresAtMs).toLocaleString();
  }
  function shareText(link) {
    if (!link || !link.token) return '';
    var kind = link.type === 'video' ? 'video' : 'voice';
    var text = 'Join my Ksri ' + kind + ' call "' +
      (link.groupName || 'Ksri call') + '": ' + COPY.pasteHint +
      '\n' + callLinkUrl(link.token) +
      '\nYou need the Ksri app signed in with Google — there is ' +
      'no guest or web join. ' + COPY.maxPeople;
    if (link.expiresAtMs) {
      text += '\nThis link ' + expiryLabel(link).toLowerCase() + '.';
    }
    return text;
  }
  /* Joined + ringing members are the mesh load; declined/left
     are not (same count as groupCallActiveCount in app.js). */
  function activeCallCount(doc) {
    if (!doc) return 0;
    var members = doc.members || {};
    return (doc.participants || []).filter(function (u) {
      return members[u] === 'joined' || members[u] === 'ringing';
    }).length;
  }
  /* The participants list after I join, or why I cannot:
     { already:true } when I am already a participant (rejoin),
     { full:true } at the cap with no left/declined slot to swap
     into, else { participants:[…] } with me appended — or
     swapped in for someone who already left/declined, so the
     array itself never exceeds the mesh cap of 5. A non-host
     slot is swapped first; the host's own left slot is last. */
  function joinParticipants(doc, me) {
    var participants = ((doc && doc.participants) || []).slice();
    var members = (doc && doc.members) || {};
    if (!me) return { full: true };
    if (participants.indexOf(me) !== -1) {
      return { already: true, participants: participants };
    }
    if (activeCallCount(doc) >= MAX_PARTICIPANTS) return { full: true };
    if (participants.length < MAX_PARTICIPANTS) {
      return { participants: participants.concat([me]) };
    }
    var swap = null;
    participants.forEach(function (u) {
      if (swap) return;
      if (u !== (doc && doc.hostUid) &&
          (members[u] === 'left' || members[u] === 'declined')) swap = u;
    });
    if (!swap) {
      participants.forEach(function (u) {
        if (swap) return;
        if (members[u] === 'left' || members[u] === 'declined') swap = u;
      });
    }
    if (!swap) return { full: true };
    return {
      participants: participants.map(function (u) {
        return u === swap ? me : u;
      }),
      replacedUid: swap
    };
  }
  function expiryMsForKey(key, now) {
    for (var i = 0; i < EXPIRY_OPTIONS.length; i++) {
      if (EXPIRY_OPTIONS[i].key === key && EXPIRY_OPTIONS[i].ms) {
        return (now || Date.now()) + EXPIRY_OPTIONS[i].ms;
      }
    }
    return null;
  }

  /* ---------------- app-global accessors ---------------- */

  function esc(s) {
    if (typeof global.esc === 'function') return global.esc(s);
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function ic(name) {
    return (typeof global.ic === 'function') ? global.ic(name) : '';
  }
  function toast(msg) {
    if (typeof global.toast === 'function') global.toast(msg);
  }
  function toastError(msg) {
    if (typeof global.toastError === 'function') global.toastError(msg);
    else toast(msg);
  }
  function openModal(html) {
    if (typeof global.openModal === 'function') global.openModal(html);
  }
  function closeModal() {
    if (typeof global.closeModal === 'function') global.closeModal();
  }
  function myUid() {
    return (typeof global.myUid === 'function') ? global.myUid() : null;
  }
  function fb() { return global.KsriFirebase || null; }
  function isPermissionDenied(err) {
    if (typeof global.isPermissionDenied === 'function') {
      return global.isPermissionDenied(err);
    }
    return /permission-denied|missing or insufficient permissions/i
      .test(String((err && (err.code || err.message)) || err || ''));
  }
  function plainError(err) {
    if (typeof global.plainError === 'function') return global.plainError(err);
    var code = err && err.code ? String(err.code) : '';
    var msg = (err && err.message) ? String(err.message) : 'Something went wrong.';
    return code && msg.indexOf('Details:') === -1
      ? msg + ' (Details: ' + code + ')' : msg;
  }
  /* One honest sentence per failure family, Details code kept.
     Permission-denied on callLinks means the updated rules are
     not published yet (or the link state forbids it, which the
     join path classifies separately after re-reading). */
  function errorText(err, what) {
    if (isPermissionDenied(err)) {
      return COPY.needsRules + ' (Details: ' +
        ((err && err.code) || 'permission-denied') + ')';
    }
    return 'Could not ' + what + ': ' + plainError(err);
  }
  function classifiedError(code, message) {
    var e = new Error(message);
    e.code = code;
    return e;
  }

  /* ---------------- UI state ---------------- */

  var myLinks = null;      /* null = not loaded yet */
  var linksError = null;   /* last list-load error */
  var contextChatId = null; /* group the modal was opened from */
  var detailToken = null;
  var createDraft = null;  /* { type, expiryKey } while creating */
  var busy = false;

  function contextChat() {
    if (!contextChatId || typeof global.getChat !== 'function') return null;
    return global.getChat(contextChatId);
  }
  function visibleLinks() {
    var list = myLinks || [];
    if (!contextChatId) return list;
    return list.filter(function (l) { return l.groupChatId === contextChatId; });
  }
  function findLink(token) {
    var list = myLinks || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].token === token) return list[i];
    }
    return null;
  }
  function stateLine(link) {
    var st = linkState(link);
    if (st === 'revoked') return 'Revoked — this link no longer works';
    if (st === 'expired') return 'Expired — this link no longer works';
    return (link.type === 'video' ? 'Video call' : 'Voice call') +
      ' · ' + expiryLabel(link);
  }

  /* ---------------- list / create / detail / join views ---------------- */

  function openCallLinks(chatId) {
    contextChatId = chatId || null;
    detailToken = null;
    createDraft = null;
    if (!myUid() || !fb() || !fb().listMyCallLinks) {
      openModal('<h3>' + ic('link') + ' Call links</h3>' +
        '<p class="muted small">' + esc(COPY.signIn) + '</p>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="closeModal()">Close</button>');
      return Promise.resolve(false);
    }
    renderList(true);
    return loadMyLinks();
  }
  function loadMyLinks() {
    return fb().listMyCallLinks().then(function (links) {
      myLinks = links || [];
      linksError = null;
      if (!detailToken && !createDraft) renderList(false);
      return true;
    }).catch(function (err) {
      linksError = err;
      if (!detailToken && !createDraft) renderList(false);
      return false;
    });
  }
  function renderList(loading) {
    var chat = contextChat();
    var title = chat
      ? 'Call link — ' + esc(chat.name)
      : 'Call links';
    var html = '<h3>' + ic('link') + ' ' + title + '</h3>';
    if (chat) {
      html += '<p class="muted small">' + esc(COPY.groupNote) + '</p>';
    }
    if (loading && !myLinks) {
      html += '<p class="muted small">Loading your call links…</p>';
    } else if (linksError) {
      html += '<p class="error">' +
        esc(errorText(linksError, 'load your call links')) + '</p>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="retryCallLinks()">Retry</button>';
    } else {
      var list = visibleLinks();
      if (!list.length) {
        html += '<p class="muted small">No call links yet. Create ' +
          'one and share it — anyone with the link can join the ' +
          'call from Ksri. ' + esc(COPY.noGuest) + '</p>';
      } else {
        html += list.map(function (l) {
          return '<div class="settings-row"><div style="flex:1;min-width:0">' +
            '<div class="lbl">' + esc(l.groupName || 'Ksri call') + '</div>' +
            '<div class="val">' + esc(stateLine(l)) + '</div></div>' +
            '<button class="btn-link" style="width:auto;margin:0" ' +
            'onclick="openCallLinkDetail(\'' + esc(l.token) + '\')">Open</button></div>';
        }).join('');
      }
    }
    html += '<button class="btn-primary" onclick="openCallLinkCreate()">' +
      ic('plus') + ' Create call link</button>' +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="openJoinCallLink()">' + ic('link') +
      ' Join with a link</button>' +
      '<p class="muted small">' + esc(COPY.noGuest) + ' ' +
      esc(COPY.maxPeople) + '</p>' +
      (chat
        ? '<button class="btn-outline" style="width:100%" ' +
          'onclick="openChatInfoFor(\'' + esc(chat.id) + '\')">Back</button>'
        : '<button class="btn-outline" style="width:100%" ' +
          'onclick="closeModal()">Close</button>');
    openModal(html);
  }
  function retryCallLinks() {
    linksError = null;
    renderList(true);
    return loadMyLinks();
  }

  function openCallLinkCreate() {
    var chat = contextChat();
    createDraft = { type: 'voice', expiryKey: 'never' };
    detailToken = null;
    renderCreate();
  }
  function renderCreate() {
    var chat = contextChat();
    var myName = (global.state && global.state.user &&
      global.state.user.name) || '';
    var defaultName = chat ? chat.name
      : (myName ? myName + "'s call" : 'Ksri call');
    var d = createDraft || { type: 'voice', expiryKey: 'never' };
    openModal('<h3>' + ic('link') + ' Create call link</h3>' +
      '<label>Call name</label>' +
      '<input id="call-link-name" type="text" maxlength="100" value="' +
      esc(defaultName) + '">' +
      '<label>Call type</label><div class="call-link-type-row">' +
      '<button class="btn-outline call-link-type' +
      (d.type === 'voice' ? ' active' : '') +
      '" onclick="setCallLinkType(\'voice\')">' + ic('phone') +
      ' Voice</button>' +
      '<button class="btn-outline call-link-type' +
      (d.type === 'video' ? ' active' : '') +
      '" onclick="setCallLinkType(\'video\')">' + ic('video') +
      ' Video</button></div>' +
      '<label>Link expiry</label>' +
      '<select id="call-link-expiry">' +
      EXPIRY_OPTIONS.map(function (o) {
        return '<option value="' + o.key + '"' +
          (d.expiryKey === o.key ? ' selected' : '') + '>' +
          esc(o.label) + '</option>';
      }).join('') + '</select>' +
      '<p class="muted small">' + esc(COPY.noGuest) + ' ' +
      esc(COPY.maxPeople) +
      (chat ? ' ' + esc(COPY.groupNote) : '') + '</p>' +
      '<button class="btn-primary" onclick="createCallLinkUi()">' +
      'Create link</button>' +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="backToCallLinks()">Back</button>');
  }
  function setCallLinkType(type) {
    if (!createDraft) createDraft = { type: 'voice', expiryKey: 'never' };
    var nameEl = global.document &&
      global.document.getElementById('call-link-name');
    var expEl = global.document &&
      global.document.getElementById('call-link-expiry');
    if (expEl) createDraft.expiryKey = expEl.value;
    createDraft.type = type === 'video' ? 'video' : 'voice';
    renderCreate();
    var nameEl2 = global.document &&
      global.document.getElementById('call-link-name');
    if (nameEl && nameEl2) nameEl2.value = nameEl.value;
  }
  function backToCallLinks() {
    createDraft = null;
    detailToken = null;
    renderList(false);
    return loadMyLinks();
  }
  function createCallLinkUi() {
    if (busy) return Promise.resolve(false);
    var nameEl = global.document &&
      global.document.getElementById('call-link-name');
    var expEl = global.document &&
      global.document.getElementById('call-link-expiry');
    var chat = contextChat();
    var d = createDraft || { type: 'voice', expiryKey: 'never' };
    var name = String((nameEl && nameEl.value) || '').trim().slice(0, 100) ||
      (chat ? chat.name : 'Ksri call');
    var token = generateToken();
    if (!token) {
      toastError('This device cannot create a secure call link.');
      return Promise.resolve(false);
    }
    busy = true;
    return fb().createCallLink(token, {
      ownerName: (global.state && global.state.user &&
        global.state.user.name) || '',
      groupChatId: chat ? chat.id : null,
      groupName: name,
      type: d.type,
      expiresAtMs: expiryMsForKey(expEl ? expEl.value : d.expiryKey)
    }).then(function (link) {
      busy = false;
      createDraft = null;
      myLinks = [link].concat(myLinks || []);
      toast('Call link created');
      openCallLinkDetail(token);
      return true;
    }).catch(function (err) {
      busy = false;
      toastError(errorText(err, 'create the call link'));
      return false;
    });
  }

  function openCallLinkDetail(token) {
    detailToken = token;
    createDraft = null;
    var link = findLink(token);
    if (link) { renderDetail(link); return Promise.resolve(true); }
    openModal('<h3>' + ic('link') + ' Call link</h3>' +
      '<p class="muted small">Loading…</p>');
    return fb().getCallLink(token).then(function (loaded) {
      if (!loaded) {
        openModal('<h3>' + ic('link') + ' Call link</h3>' +
          '<p class="error">' + esc(COPY.notFound) + '</p>' +
          '<button class="btn-outline" style="width:100%" ' +
          'onclick="backToCallLinks()">Back</button>');
        return false;
      }
      myLinks = [loaded].concat((myLinks || []).filter(function (l) {
        return l.token !== token;
      }));
      renderDetail(loaded);
      return true;
    }).catch(function (err) {
      openModal('<h3>' + ic('link') + ' Call link</h3>' +
        '<p class="error">' + esc(errorText(err, 'load the call link')) +
        '</p><button class="btn-outline" style="width:100%" ' +
        'onclick="backToCallLinks()">Back</button>');
      return false;
    });
  }
  function renderDetail(link) {
    var st = linkState(link);
    var live = st === 'live';
    var html = '<h3>' + ic('link') + ' ' +
      esc(link.groupName || 'Ksri call') + '</h3>' +
      '<p class="small">' + esc(stateLine(link)) + '</p>';
    if (live) {
      html += '<p class="small" style="word-break:break-all"><b>' +
        esc(callLinkUrl(link.token)) + '</b></p>' +
        '<button class="btn-primary call-link-start" ' +
        'onclick="startOrJoinCallLink(\'' + esc(link.token) + '\')">' +
        ic(link.type === 'video' ? 'video' : 'phone') +
        ' Start or join call</button>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="copyCallLink(\'' + esc(link.token) + '\')">' +
        'Copy link</button>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="shareCallLink(\'' + esc(link.token) + '\')">' +
        'Share link</button>' +
        '<label>Link expiry</label>' +
        '<select id="call-link-expiry-edit">' +
        EXPIRY_OPTIONS.map(function (o) {
          return '<option value="' + o.key + '">' + esc(o.label) +
            '</option>';
        }).join('') + '</select>' +
        '<button class="btn-outline" style="width:100%" ' +
        'onclick="saveCallLinkExpiry(\'' + esc(link.token) + '\')">' +
        'Save expiry</button>' +
        '<p class="muted small">Saving an expiry replaces the ' +
        'current one (' + esc(expiryLabel(link).toLowerCase()) +
        '). Whoever starts first hosts that call; everyone else ' +
        'with the link joins the same call.</p>';
    } else {
      html += '<p class="muted small">' +
        esc(st === 'revoked' ? COPY.revoked : COPY.expired) + '</p>';
    }
    html += '<button class="btn-outline" style="width:100%" ' +
      'onclick="resetCallLink(\'' + esc(link.token) + '\')">' +
      'Reset link (old link stops working)</button>' +
      (live
        ? '<button class="btn-danger-outline" ' +
          'onclick="revokeCallLink(\'' + esc(link.token) + '\')">' +
          'Revoke link</button>'
        : '') +
      '<button class="btn-danger-outline" ' +
      'onclick="deleteCallLinkUi(\'' + esc(link.token) + '\')">' +
      'Delete link</button>' +
      '<p class="muted small">Revoking or resetting stops new ' +
      'people joining with the old link. Anyone already in a ' +
      'call stays in it.</p>' +
      '<button class="btn-outline" style="width:100%" ' +
      'onclick="backToCallLinks()">Back</button>';
    openModal(html);
  }
  function refreshDetail(token) {
    return fb().getCallLink(token).then(function (link) {
      if (link) {
        myLinks = (myLinks || []).map(function (l) {
          return l.token === token ? link : l;
        });
        if (detailToken === token) renderDetail(link);
      }
      return link;
    }).catch(function () { return null; });
  }
  function saveCallLinkExpiry(token) {
    var expEl = global.document &&
      global.document.getElementById('call-link-expiry-edit');
    var expiresAtMs = expiryMsForKey(expEl ? expEl.value : 'never');
    return fb().updateCallLink(token, { expiresAtMs: expiresAtMs })
      .then(function () {
        toast(expiresAtMs ? 'Link expiry saved' : 'Link now never expires');
        return refreshDetail(token).then(function () { return true; });
      }).catch(function (err) {
        toastError(errorText(err, 'save the expiry'));
        return false;
      });
  }
  function resetCallLink(token) {
    var old = findLink(token);
    if (!old || busy) return Promise.resolve(false);
    var doReset = function () {
      var newToken = generateToken();
      if (!newToken) {
        toastError('This device cannot create a secure call link.');
        return Promise.resolve(false);
      }
      busy = true;
      var keepExpiry = (old.expiresAtMs && old.expiresAtMs > Date.now())
        ? old.expiresAtMs : null;
      return fb().createCallLink(newToken, {
        ownerName: old.ownerName || '',
        groupChatId: old.groupChatId || null,
        groupName: old.groupName || 'Ksri call',
        type: old.type || 'voice',
        expiresAtMs: keepExpiry
      }).then(function (link) {
        myLinks = [link].concat((myLinks || []).filter(function (l) {
          return l.token !== newToken;
        }));
        /* Revoke the old token; if that half fails, say so
           plainly — the old link may still work. */
        return fb().updateCallLink(token, { revoked: true })
          .then(function () {
            busy = false;
            myLinks = (myLinks || []).map(function (l) {
              if (l.token === token) l.revoked = true;
              return l;
            });
            toast('Call link reset — the old link no longer works');
            openCallLinkDetail(newToken);
            return true;
          }).catch(function (err) {
            busy = false;
            toastError('New link created, but the old link could ' +
              'not be revoked and may still work: ' + plainError(err));
            openCallLinkDetail(newToken);
            return true;
          });
      }).catch(function (err) {
        busy = false;
        toastError(errorText(err, 'reset the call link'));
        return false;
      });
    };
    if (typeof global.confirmModal === 'function') {
      global.confirmModal(
        'Reset this call link? The old link stops working for ' +
        'anyone who has it.', doReset);
      return Promise.resolve(true);
    }
    return doReset();
  }
  function revokeCallLink(token) {
    var doRevoke = function () {
      return fb().updateCallLink(token, { revoked: true })
        .then(function () {
          toast('Call link revoked');
          return refreshDetail(token).then(function () { return true; });
        }).catch(function (err) {
          toastError(errorText(err, 'revoke the call link'));
          return false;
        });
    };
    if (typeof global.confirmModal === 'function') {
      global.confirmModal(
        'Revoke this call link? Nobody new can join with it. ' +
        'Anyone already in a call stays in it.', doRevoke);
      return Promise.resolve(true);
    }
    return doRevoke();
  }
  function deleteCallLinkUi(token) {
    var doDelete = function () {
      return fb().deleteCallLink(token).then(function () {
        myLinks = (myLinks || []).filter(function (l) {
          return l.token !== token;
        });
        detailToken = null;
        toast('Call link deleted');
        renderList(false);
        return true;
      }).catch(function (err) {
        toastError(errorText(err, 'delete the call link'));
        return false;
      });
    };
    if (typeof global.confirmModal === 'function') {
      global.confirmModal(
        'Delete this call link? The link stops working for ' +
        'everyone. This cannot be undone.', doDelete);
      return Promise.resolve(true);
    }
    return doDelete();
  }
  function copyCallLink(token) {
    var link = findLink(token);
    var text = link ? shareText(link) : callLinkUrl(token);
    var nav = global.navigator;
    if (nav && nav.clipboard && nav.clipboard.writeText) {
      nav.clipboard.writeText(text).then(function () {
        toast('Call link copied');
      }).catch(function () { toast('Call link: ' + text); });
    } else toast('Call link: ' + text);
  }
  function shareCallLink(token) {
    var link = findLink(token);
    if (!link) { copyCallLink(token); return; }
    var nav = global.navigator;
    if (nav && nav.share) {
      nav.share({ text: shareText(link) })
        .catch(function () { /* user cancelled */ });
    } else copyCallLink(token);
  }
  /* In-call Share button (app.js): the participant may not own
     the link, so fetch its name/type by token first; sharing
     still works with a generic label if that read fails. */
  function shareLinkByToken(token) {
    if (!token || !fb() || !fb().getCallLink) return Promise.resolve(false);
    return fb().getCallLink(token).then(function (link) {
      var text = link ? shareText(link)
        : 'Join my Ksri call: ' + COPY.pasteHint + '\n' +
          callLinkUrl(token);
      var nav = global.navigator;
      if (nav && nav.share) {
        return nav.share({ text: text }).then(function () { return true; })
          .catch(function () { return false; });
      }
      if (nav && nav.clipboard && nav.clipboard.writeText) {
        return nav.clipboard.writeText(text).then(function () {
          toast('Call link copied');
          return true;
        });
      }
      toast('Call link: ' + text);
      return true;
    }).catch(function (err) {
      toastError(errorText(err, 'load the call link'));
      return false;
    });
  }

  /* ---------------- join / start ---------------- */

  function openJoinCallLink() {
    detailToken = null;
    createDraft = null;
    openModal('<h3>' + ic('link') + ' Join with a call link</h3>' +
      '<p class="muted small">Paste a Ksri call link someone ' +
      'shared with you. ' + esc(COPY.noGuest) + ' ' +
      esc(COPY.maxPeople) + '</p>' +
      '<label>Call link</label>' +
      '<input id="join-call-link" type="text" ' +
      'placeholder="ksri://call/…">' +
      '<div class="modal-actions">' +
      '<button class="btn-outline" onclick="backToCallLinks()">' +
      'Back</button>' +
      '<button class="btn-primary" onclick="submitJoinCallLink()">' +
      'Join call</button></div>');
  }
  function submitJoinCallLink() {
    var el = global.document &&
      global.document.getElementById('join-call-link');
    return joinCallLinkWithText(el ? el.value : '');
  }
  function joinCallLinkWithText(text) {
    var parsed = parseCallLink(text);
    if (!parsed) {
      toastError(COPY.badLink);
      return Promise.resolve(false);
    }
    return startOrJoinCallLink(parsed.token);
  }
  /* The one entry for Start/Join, from the detail view, the
     paste view, or a group. Reads the link fresh (revoked /
     expired / reset are server truth, never the cached list),
     then joins the live session or starts a new one. */
  function startOrJoinCallLink(token) {
    if (!myUid() || !fb() || !fb().getCallLink) {
      toastError(COPY.signIn);
      return Promise.resolve(false);
    }
    if (busy) return Promise.resolve(false);
    busy = true;
    return fb().getCallLink(token).then(function (link) {
      busy = false;
      if (!link) { toastError(COPY.notFound); return false; }
      var st = linkState(link);
      if (st === 'revoked') { toastError(COPY.revoked); return false; }
      if (st === 'expired') { toastError(COPY.expired); return false; }
      if (link.ownerUid && link.ownerUid !== myUid() &&
          typeof global.isBlockedUid === 'function' &&
          global.isBlockedUid(link.ownerUid)) {
        toastError('You blocked the owner of this call link — ' +
          'unblock them to join.');
        return false;
      }
      if (!link.activeGroupCallId) return startSession(token, link);
      return fb().getGroupCallDoc(link.activeGroupCallId)
        .then(function (doc) {
          if (doc && doc.status === 'ringing') {
            return joinExisting(token, link, doc);
          }
          /* Pointer to an ended/missing session: start fresh.
             The rules only let the pointer move when the old
             session is ended, so this cannot hijack a live one. */
          return startSession(token, link);
        }).catch(function (err) {
          if (isPermissionDenied(err)) {
            /* The session doc is unreadable: the link may have
               been revoked/expired since the read above, or the
               pointer names a call this link does not own.
               Re-read the link and classify from server truth. */
            return fb().getCallLink(token).then(function (fresh) {
              var fst = linkState(fresh);
              if (!fresh) { toastError(COPY.notFound); return false; }
              if (fst === 'revoked') { toastError(COPY.revoked); return false; }
              if (fst === 'expired') { toastError(COPY.expired); return false; }
              toastError(errorText(err, 'join the call'));
              return false;
            }).catch(function () {
              toastError(errorText(err, 'join the call'));
              return false;
            });
          }
          toastError(errorText(err, 'join the call'));
          return false;
        });
    }).catch(function (err) {
      busy = false;
      toastError(errorText(err, 'load the call link'));
      return false;
    });
  }
  function startSession(token, link) {
    if (typeof global.startCallLinkSession !== 'function') {
      toastError('Calling is not available yet — Ksri is still ' +
        'starting. Try again in a moment.');
      return Promise.resolve(false);
    }
    closeModal();
    return Promise.resolve(global.startCallLinkSession(token, link))
      .then(function (ok) { return !!ok; });
  }
  /* Join the live session. Media is granted first (inside
     joinGroupCall); only then does beforeJoinedWrite self-add
     me as 'joined', so a denied camera leaves no ghost slot and
     my own phone never sees an incoming prompt for a call I
     chose to join. A permission denial there is classified by
     re-reading link + call: revoked/expired/full are named, a
     participants race retries once, anything else is the honest
     needs-rules state. */
  function joinExisting(token, link, doc) {
    var me = myUid();
    var plan = joinParticipants(doc, me);
    if (plan.full) { toastError(COPY.full); return Promise.resolve(false); }
    if (typeof global.joinGroupCall !== 'function') {
      toastError('Calling is not available yet — Ksri is still ' +
        'starting. Try again in a moment.');
      return Promise.resolve(false);
    }
    var joinDoc = {};
    Object.keys(doc).forEach(function (k) { joinDoc[k] = doc[k]; });
    joinDoc.participants = plan.participants;
    joinDoc.members = {};
    Object.keys(doc.members || {}).forEach(function (u) {
      joinDoc.members[u] = doc.members[u];
    });
    joinDoc.members[me] = 'joined';
    joinDoc.callLinkId = token;
    closeModal();
    global.joinGroupCall(joinDoc, {
      beforeJoinedWrite: plan.already ? null : function () {
        return selfAdd(token, doc._id, plan.participants, false);
      }
    });
    return Promise.resolve(true);
  }
  function selfAdd(token, groupCallId, participants, isRetry) {
    return fb().joinGroupCallWithLink(groupCallId, participants)
      .catch(function (err) {
        if (!isPermissionDenied(err)) throw err;
        return Promise.all([
          fb().getCallLink(token).catch(function () { return null; }),
          fb().getGroupCallDoc(groupCallId).catch(function () { return null; })
        ]).then(function (res) {
          var freshLink = res[0], freshDoc = res[1];
          var st = linkState(freshLink);
          if (freshLink && st === 'revoked') {
            throw classifiedError('call-link/revoked', COPY.revoked);
          }
          if (freshLink && st === 'expired') {
            throw classifiedError('call-link/expired', COPY.expired);
          }
          if (freshDoc && freshDoc.status !== 'ringing') {
            throw classifiedError('call-link/ended',
              'That call has ended. Tap the link again to start ' +
              'a new one.');
          }
          if (freshDoc) {
            var plan = joinParticipants(freshDoc, myUid());
            if (plan.full) {
              throw classifiedError('call-link/full', COPY.full);
            }
            if (plan.already) return undefined; /* my write landed */
            if (!isRetry) {
              /* Someone else joined in the same moment and my
                 participants list went stale — one retry on the
                 fresh list. */
              return selfAdd(token, groupCallId, plan.participants, true);
            }
          }
          throw classifiedError('call-link/needs-rules',
            COPY.needsRules);
        });
      });
  }

  var api = {
    COPY: COPY,
    EXPIRY_OPTIONS: EXPIRY_OPTIONS,
    MAX_PARTICIPANTS: MAX_PARTICIPANTS,
    callLinkUrl: callLinkUrl,
    parseCallLink: parseCallLink,
    isValidToken: isValidToken,
    generateToken: generateToken,
    linkState: linkState,
    expiryLabel: expiryLabel,
    shareText: shareText,
    activeCallCount: activeCallCount,
    joinParticipants: joinParticipants,
    expiryMsForKey: expiryMsForKey,
    openCallLinks: openCallLinks,
    openJoinCallLink: openJoinCallLink,
    joinCallLinkWithText: joinCallLinkWithText,
    startOrJoinCallLink: startOrJoinCallLink,
    shareLinkByToken: shareLinkByToken,
    _setMyLinksForTest: function (links) { myLinks = links; },
    _renderListForTest: renderList,
    _renderDetailForTest: renderDetail
  };
  global.KsriCallLinks = api;
  global.openCallLinks = openCallLinks;
  global.retryCallLinks = retryCallLinks;
  global.openCallLinkCreate = openCallLinkCreate;
  global.setCallLinkType = setCallLinkType;
  global.createCallLinkUi = createCallLinkUi;
  global.openCallLinkDetail = openCallLinkDetail;
  global.saveCallLinkExpiry = saveCallLinkExpiry;
  global.resetCallLink = resetCallLink;
  global.revokeCallLink = revokeCallLink;
  global.deleteCallLinkUi = deleteCallLinkUi;
  global.copyCallLink = copyCallLink;
  global.shareCallLink = shareCallLink;
  global.openJoinCallLink = openJoinCallLink;
  global.submitJoinCallLink = submitJoinCallLink;
  global.startOrJoinCallLink = startOrJoinCallLink;
  global.backToCallLinks = backToCallLinks;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
